import { describe, expect, test } from 'bun:test';

import { SQUARE } from '@/components/reader/page-curl-geometry';
import {
  COVER_MS,
  DISPOSE_MS,
  PICTURE_WAIT_MS,
  SLIDE_WAIT_MS,
  TextCurlMachine,
  type TextCurlConfig,
} from '@/components/reader/text-curl-machine';
import type { TextTurn } from '@/components/reader/text-curl-plan';

type Picture = { page: number; disposed: boolean; dispose: () => void };

const CONFIG: TextCurlConfig = { on: true, width: 400, height: 800, double: false, rtl: false, corners: SQUARE, layoutKey: 'a' };

/** A machine with everything around it written down: what it said to the UI thread and asked of
 *  the host, a clock turned by hand, and pictures that come when the test says so. */
function rig({ pictures = true }: { pictures?: boolean } = {}) {
  const log: string[] = [];
  const traced: string[] = [];
  const timers: { at: number; fn: () => void }[] = [];
  let now = 0;
  const taken: Picture[] = [];
  const asked: { page: number; give: (picture: Picture | null) => void }[] = [];
  const shows: { page: number; done: () => void }[] = [];
  let staged: string[] = [];
  let plans: { left: TextTurn | null; right: TextTurn | null } = { left: null, right: null };
  const machine = new TextCurlMachine<Picture>((fn, ms) => void timers.push({ at: now + ms, fn }));
  machine.attach(
    {
      stage: (list) => (staged = list.map((p) => p.key)),
      plans: (left, right) => (plans = { left, right }),
      tap: (plan) => log.push(`tap ${plan.fromKey}>${plan.toKey}`),
      drawn: (page) => log.push(`drawn ${page}`),
      reset: () => log.push('reset'),
    },
    {
      picture: (page) =>
        new Promise((resolve) => {
          if (!pictures) return resolve(null);
          asked.push({
            page,
            give: (picture) => resolve(picture),
          });
        }),
      show: (page) => new Promise((resolve) => shows.push({ page, done: resolve })),
      slide: (step) => log.push(`slide ${step}`),
      onEdge: (step) => log.push(`edge ${step}`),
    },
    (event, data) => traced.push(data?.target !== undefined ? `${event} ${data.target}` : event),
  );
  const settle = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  return {
    machine,
    log,
    traced,
    asked,
    shows,
    taken,
    staged: () => staged,
    plans: () => plans,
    settle,
    /** Every picture asked for so far arrives. */
    develop: async () => {
      for (let i = 0; i < 6 && asked.length; i++) {
        const { page, give } = asked.shift()!;
        const picture: Picture = { page, disposed: false, dispose: () => (picture.disposed = true) };
        taken.push(picture);
        give(picture);
        await settle();
      }
    },
    advance: async (ms: number) => {
      now += ms;
      for (const timer of timers.filter((t) => t.at <= now)) {
        timers.splice(timers.indexOf(timer), 1);
        timer.fn();
      }
      await settle();
    },
  };
}

async function opened(at = { page: 2, pages: 6 }, config = CONFIG) {
  const r = rig();
  r.machine.start();
  r.machine.configure(config);
  r.machine.at(at);
  await r.develop();
  return r;
}

describe('pictures', () => {
  test('the page read is pictured first, then the one ahead, then the one behind', async () => {
    const r = rig();
    r.machine.start();
    r.machine.configure(CONFIG);
    r.machine.at({ page: 2, pages: 6 });
    await r.settle();
    await r.develop();
    expect(r.taken.map((p) => p.page)).toEqual([2, 3, 1]);
    expect(r.staged()).toHaveLength(3);
  });

  test('a turn is planned only once both its pictures are in', async () => {
    const r = rig();
    r.machine.start();
    r.machine.configure(CONFIG);
    r.machine.at({ page: 0, pages: 3 });
    await r.settle();
    expect(r.plans().left).toBeNull();
    await r.develop();
    // Rows of text: the page ahead comes from the right, so the finger goes left. None behind.
    expect(r.plans().left).toMatchObject({ target: 1 });
    expect(r.plans().right).toBeNull();
  });

  test('columns of text go on with a drag to the right', async () => {
    const r = await opened({ page: 1, pages: 3 }, { ...CONFIG, rtl: true });
    expect(r.plans().right).toMatchObject({ target: 2 });
    expect(r.plans().left).toMatchObject({ target: 0 });
  });

  test('pages laid out anew are pictured anew, and the old pictures let go', async () => {
    const r = await opened();
    const before = [...r.taken];
    r.machine.configure({ ...CONFIG, layoutKey: 'b' });
    expect(r.plans().left).toBeNull();
    expect(r.staged()).toEqual([]);
    expect(before.every((p) => !p.disposed)).toBe(true);
    await r.advance(DISPOSE_MS);
    expect(before.every((p) => p.disposed)).toBe(true);
    await r.develop();
    expect(r.plans().left).not.toBeNull();
  });

  test('a picture two pages off is dropped as the reader moves on', async () => {
    const r = await opened();
    r.machine.turn(1);
    await r.develop();
    await r.advance(DISPOSE_MS);
    expect(r.taken.find((p) => p.page === 1)!.disposed).toBe(true);
    expect(r.taken.find((p) => p.page === 4)!.disposed).toBe(false);
  });
});

describe('a tap', () => {
  test('turns by the curl, and the page under it follows once the curl is over it', async () => {
    const r = await opened();
    r.machine.turn(1);
    expect(r.log).toContain('tap 1:2>1:3');
    expect(r.shows).toHaveLength(0);
    await r.advance(COVER_MS);
    expect(r.shows.map((s) => s.page)).toEqual([3]);
    // The document says where it is as it gets there, and that it is drawn two frames on.
    r.machine.at({ page: 3, pages: 6 });
    expect(r.log.at(-1)).not.toBe('drawn 3');
    r.shows[0]!.done();
    await r.settle();
    expect(r.log.at(-1)).toBe('drawn 3');
  });

  test('a page that never got where it was sent is taken to be where it says it is', async () => {
    const r = await opened();
    r.machine.turn(1);
    await r.advance(COVER_MS);
    r.shows[0]!.done();
    await r.settle();
    expect(r.log.at(-1)).toBe('drawn 2');
    await r.develop();
    expect(r.plans().left).toMatchObject({ target: 3 });
  });

  test('back is the page before coming back over this one', async () => {
    const r = await opened();
    r.machine.turn(-1);
    expect(r.log).toContain('tap 1:1>1:2');
  });

  test('past either end is reported, not turned', async () => {
    const r = await opened({ page: 0, pages: 1 });
    r.machine.turn(1);
    r.machine.turn(-1);
    expect(r.log.filter((l) => l.startsWith('edge'))).toEqual(['edge 1', 'edge -1']);
  });

  test('a second tap before the next picture is in waits for it, then turns', async () => {
    const r = await opened();
    r.machine.turn(1);
    r.machine.turn(1);
    expect(r.log.filter((l) => l.startsWith('tap'))).toHaveLength(1);
    await r.develop();
    expect(r.log.filter((l) => l.startsWith('tap'))).toEqual(['tap 1:2>1:3', 'tap 1:3>1:4']);
  });

  test('with no pictures to be had, it slides', async () => {
    const r = rig({ pictures: false });
    r.machine.start();
    r.machine.configure(CONFIG);
    r.machine.at({ page: 2, pages: 6 });
    await r.settle();
    r.machine.turn(1);
    expect(r.log).toContain('slide 1');
    // The document reports where the slide ended, and the next turn goes from there.
    r.machine.at({ page: 3, pages: 6 });
    r.machine.turn(1);
    expect(r.log.filter((l) => l.startsWith('slide'))).toHaveLength(2);
  });

  test('a picture slow to come is not waited for long', async () => {
    const r = rig();
    r.machine.start();
    r.machine.configure(CONFIG);
    r.machine.at({ page: 2, pages: 6 });
    await r.settle();
    r.machine.turn(1);
    expect(r.log).not.toContain('slide 1');
    await r.advance(PICTURE_WAIT_MS);
    expect(r.log).toContain('slide 1');
  });

  test('a slide that never reports is given up on, and the reader is wherever the page is', async () => {
    const r = rig({ pictures: false });
    r.machine.start();
    r.machine.configure(CONFIG);
    r.machine.at({ page: 2, pages: 6 });
    await r.settle();
    r.machine.turn(1);
    r.machine.turn(1);
    expect(r.log.filter((l) => l.startsWith('slide'))).toHaveLength(1);
    await r.advance(SLIDE_WAIT_MS);
    r.machine.turn(1);
    expect(r.log.filter((l) => l.startsWith('slide'))).toHaveLength(2);
  });
});

describe('a drag', () => {
  test('let go far enough over, the page under the curl is moved at once', async () => {
    const r = await opened();
    r.machine.dragBegan();
    r.machine.dragCommitted(3);
    expect(r.shows.map((s) => s.page)).toEqual([3]);
    r.machine.settled();
    r.machine.at({ page: 3, pages: 6 });
    r.shows[0]!.done();
    await r.settle();
    expect(r.log.at(-1)).toBe('drawn 3');
    await r.develop();
    expect(r.plans().left).toMatchObject({ target: 4, fromKey: '1:3' });
  });

  test('that found nothing to turn takes the step another way', async () => {
    const r = await opened({ page: 0, pages: 3 });
    r.machine.unplanned(false);
    expect(r.log).toContain('edge -1');
  });
});

describe('the page moved by other means', () => {
  test('a scrub clears whatever is drawn over the page, and the curl goes on from where it lands', async () => {
    const r = await opened();
    r.machine.jump();
    expect(r.log).toContain('reset');
    r.machine.at({ page: 5, pages: 6 });
    await r.develop();
    expect(r.plans().right).toMatchObject({ target: 4 });
    expect(r.plans().left).toBeNull();
  });
});

describe('the trace', () => {
  test('a tap is traced from the asking to the page drawn under it', async () => {
    const r = await opened();
    r.traced.length = 0;
    r.machine.turn(1);
    await r.advance(COVER_MS);
    // The page says where it has been put, then that it is drawn there.
    r.machine.at({ page: 3, pages: 6 });
    r.shows.shift()!.done();
    await r.settle();
    const turn = r.traced.filter((line) => !line.startsWith('picture'));
    expect(turn).toEqual(['ask', 'tap 3', 'commit 3', 'show 3', 'at', 'shown 3']);
  });

  test('a turn with no pictures says it went the plain way', async () => {
    const r = rig({ pictures: false });
    r.machine.start();
    r.machine.configure(CONFIG);
    r.machine.at({ page: 2, pages: 6 });
    await r.settle();
    r.traced.length = 0;
    r.machine.turn(1);
    await r.settle();
    expect(r.traced).toContain('plain 3');
  });
});
