import type { Radii } from '@/components/reader/page-curl-geometry';
import { planTextTurn, stepGoesLeft, type TextTurn } from '@/components/reader/text-curl-plan';

/**
 * What the page curl over a chapter of text knows and decides off the UI thread: which pictures
 * it has, which turns they allow, and where the page being read has been sent.
 *
 * The curl turns pictures. A page of text is a web view, and the only picture a web view gives is
 * of what it shows, so the page turned TO has to be shown somewhere to be pictured. It is shown in
 * a second copy of the chapter, out of sight (`picture`), ahead of the turn: the page being read,
 * the one after and the one before are pictured whenever the reader comes to rest, and a turn is
 * drawn from its first frame. The page being read is left alone until a turn is certain; then it
 * is put at the new page under the curl (`show`), and the curl goes once it is drawn there.
 *
 * A turn whose pictures are not in is not held up for them: it slides, as the document turns its
 * own pages (`slide`). So does every turn where no picture can be taken at all.
 *
 * Nothing here is React or the UI thread: `attach` gives it what it says to the UI thread and asks
 * of the pages, and the calls in from the UI thread are `dragBegan`, `dragCommitted`, `settled`
 * and `unplanned`.
 */
export type TextCurlConfig = {
  on: boolean;
  width: number;
  height: number;
  double: boolean;
  rtl: boolean;
  corners: Radii;
  /** Whatever the pages were laid out under: pictures taken under another are of other pages. */
  layoutKey: string;
};

export type TextCurlUi<P> = {
  /** The pictures on hand, by key. */
  stage: (pictures: { key: string; image: P }[]) => void;
  /** The turns a drag to the left and to the right starts, or null. */
  plans: (left: TextTurn | null, right: TextTurn | null) => void;
  /** Turn by itself, as for a tap, ending any turn still in flight where it was going. */
  tap: (plan: TextTurn) => void;
  /** The page being read is drawn at `page`: a curl held over it until then can go. */
  drawn: (page: number) => void;
  /** Drop any turn and whatever is drawn over the page. */
  reset: () => void;
};

export type TextCurlHost<P> = {
  /** A picture of `page`, or null where none could be taken. */
  picture: (page: number) => Promise<P | null>;
  /** Put the page being read at `page`, with no slide; resolved once it is drawn there. */
  show: (page: number) => Promise<void>;
  /** Turn the page being read by the document's own slide. */
  slide: (step: 1 | -1) => void;
  onEdge: (step: 1 | -1) => void;
};

/** How long a tap waits for its pictures before it slides instead. */
export const PICTURE_WAIT_MS = 250;
/** How long after a tap's turn is armed the page under it is moved: the curl is drawn over it by then. */
export const COVER_MS = 34;
/** How long a slide is given to be reported before the page is taken to be wherever it is. */
export const SLIDE_WAIT_MS = 900;
/** A picture dropped is kept this long: a frame being drawn may still hold it. */
export const DISPOSE_MS = 1000;
/** Pictures that fail one after another before no more are asked for under this layout. */
export const MAX_FAILURES = 3;

type Later = (fn: () => void, ms: number) => void;
/** A line for the trace of a turn (`lib/gesture-trace`, tag `turn`): what happened, and with what. */
export type TextCurlTrace = (event: string, data?: Record<string, number | boolean>) => void;

export class TextCurlMachine<P extends { dispose: () => void }> {
  private config: TextCurlConfig | null = null;
  /** Where the reader is as far as the curl goes: the page last landed on or committed to. */
  private page = -1;
  /** Where the page being read last said it was. */
  private real = -1;
  private pages = 0;
  private generation = 0;
  private readonly pictures = new Map<number, P>();
  private failures = 0;
  private pumping = false;
  private forward: TextTurn | null = null;
  private back: TextTurn | null = null;
  /** Turns the UI thread has begun and not yet reported settled. */
  private flights = 0;
  /** Where the page being read has been sent and is not yet known to be. */
  private expecting: number | null = null;
  private sliding = false;
  private sends = 0;
  private queued: 1 | -1 | null = null;
  private asks = 0;
  private impatient = false;
  private readingOn = true;
  private stopped = true;

  private ui: TextCurlUi<P> = { stage: () => {}, plans: () => {}, tap: () => {}, drawn: () => {}, reset: () => {} };
  private host: TextCurlHost<P> = {
    picture: () => Promise.resolve(null),
    show: () => Promise.resolve(),
    slide: () => {},
    onEdge: () => {},
  };

  constructor(private readonly later: Later = (fn, ms) => void setTimeout(fn, ms)) {}

  private trace: TextCurlTrace = () => {};

  /** What draws the curl, and what the pages are: given before `start`, and again as either changes. */
  attach(ui: TextCurlUi<P>, host: TextCurlHost<P>, trace: TextCurlTrace = () => {}): void {
    this.ui = ui;
    this.host = host;
    this.trace = trace;
  }

  start(): void {
    this.stopped = false;
  }

  stop(): void {
    this.stopped = true;
    this.forget();
  }

  configure(next: TextCurlConfig): void {
    const was = this.config;
    this.config = next;
    const relaid =
      !was ||
      was.on !== next.on ||
      was.layoutKey !== next.layoutKey ||
      was.width !== next.width ||
      was.height !== next.height ||
      was.double !== next.double ||
      was.rtl !== next.rtl;
    if (relaid) this.forget();
    this.replan();
    void this.pump();
  }

  /** The page being read says where it is: on opening, after a turn, laid out anew. */
  at(at: { page: number; pages: number }): void {
    const relaid = this.pages !== 0 && at.pages !== this.pages;
    this.pages = at.pages;
    this.real = at.page;
    this.trace('at', { page: at.page, pages: at.pages, was: this.page, expecting: this.expecting ?? -1, sliding: this.sliding, relaid });
    if (relaid) this.forget();
    if (this.expecting !== null) {
      // Sent there under the curl: `show` says when it is drawn. A slide is over when it reports.
      if (!this.sliding || at.page !== this.expecting) return;
      this.arrived();
    }
    this.page = at.page;
    this.ui.drawn(at.page);
    this.trim();
    this.replan();
    void this.pump();
    this.drain();
  }

  /** A page on or back, as a tap at the side or a key asks. */
  turn(step: 1 | -1): void {
    if (this.page < 0) return;
    const target = this.page + step;
    if (target < 0 || target >= this.pages) {
      this.host.onEdge(step);
      return;
    }
    this.trace('ask', { step, page: this.page, held: this.pictures.size, flights: this.flights });
    this.queued = step;
    this.impatient = false;
    const ask = ++this.asks;
    this.later(() => {
      if (ask !== this.asks || this.queued !== step) return;
      this.impatient = true;
      this.drain();
    }, PICTURE_WAIT_MS);
    this.drain();
  }

  /** The page being read is about to be moved by other means (a scrub): nothing is drawn over it. */
  jump(): void {
    this.trace('jump', { page: this.page });
    this.queued = null;
    this.flights = 0;
    this.arrived();
    this.ui.reset();
  }

  /** A drag that found no turn to start, by which way it went. */
  unplanned(goesLeft: boolean): void {
    if (!this.config) return;
    this.turn(goesLeft === stepGoesLeft(1, this.config.rtl) ? 1 : -1);
  }

  dragBegan(): void {
    this.flights += 1;
    this.trace('drag.began', { page: this.page, flights: this.flights });
  }

  /** A drag was let go far enough over: the turn will land on `target`. */
  dragCommitted(target: number): void {
    this.trace('drag.committed', { target, page: this.page });
    this.commit(target, 0);
  }

  /** A turn has landed or fallen back. */
  settled(): void {
    this.flights = Math.max(0, this.flights - 1);
    this.trace('settled', { page: this.page, real: this.real, flights: this.flights, expecting: this.expecting ?? -1 });
    this.drain();
  }

  private key = (page: number): string => `${this.generation}:${page}`;

  private forget(): void {
    this.generation += 1;
    this.trace('forget', { generation: this.generation, held: this.pictures.size, page: this.page });
    for (const image of this.pictures.values()) this.drop(image);
    this.pictures.clear();
    this.failures = 0;
    this.flights = 0;
    this.queued = null;
    this.arrived();
    this.forward = this.back = null;
    this.ui.stage([]);
    this.ui.plans(null, null);
    this.ui.reset();
  }

  private arrived(): void {
    this.expecting = null;
    this.sliding = false;
    this.sends += 1;
  }

  private drop(image: P): void {
    this.later(() => image.dispose(), DISPOSE_MS);
  }

  private stage(): void {
    this.ui.stage([...this.pictures].map(([page, image]) => ({ key: this.key(page), image })));
  }

  /** Only the page read and the one either side are kept: a picture is a screen of pixels. */
  private trim(): void {
    let dropped = false;
    for (const [page, image] of this.pictures) {
      if (Math.abs(page - this.page) <= 1) continue;
      this.pictures.delete(page);
      this.drop(image);
      dropped = true;
    }
    if (dropped) this.stage();
  }

  private replan(): void {
    const o = this.config;
    const plan = (step: 1 | -1): TextTurn | null => {
      if (!o?.on || this.page < 0) return null;
      const turn = planTextTurn(o, this.page, this.pages, step, this.key);
      return turn && this.pictures.has(this.page) && this.pictures.has(turn.target) ? turn : null;
    };
    this.forward = plan(1);
    this.back = plan(-1);
    const forwardGoesLeft = stepGoesLeft(1, o?.rtl ?? false);
    this.ui.plans(forwardGoesLeft ? this.forward : this.back, forwardGoesLeft ? this.back : this.forward);
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      for (;;) {
        if (this.stopped || !this.config?.on || this.page < 0 || this.failures >= MAX_FAILURES) break;
        const generation = this.generation;
        const ahead = this.readingOn ? 1 : -1;
        const next = [this.page, this.page + ahead, this.page - ahead].find(
          (page) => page >= 0 && page < this.pages && !this.pictures.has(page),
        );
        if (next === undefined) break;
        const began = Date.now();
        const image = await this.host.picture(next).catch(() => null);
        const took = Date.now() - began;
        if (this.stopped || generation !== this.generation) {
          this.trace('picture.late', { page: next, ms: took, got: !!image });
          image?.dispose();
          continue;
        }
        if (!image) {
          this.failures += 1;
          this.trace('picture.none', { page: next, ms: took, failures: this.failures });
          continue;
        }
        this.failures = 0;
        if (Math.abs(next - this.page) > 1) {
          this.trace('picture.far', { page: next, ms: took, reader: this.page });
          image.dispose();
          continue;
        }
        this.trace('picture.in', { page: next, ms: took, reader: this.page, generation });
        this.pictures.set(next, image);
        this.stage();
        this.replan();
        this.drain();
      }
    } finally {
      this.pumping = false;
    }
    this.drain();
  }

  /** The turn asked for and not yet begun: by the curl once its pictures are in, by a slide where
   *  they are not coming, and not while another turn is still being put away. */
  private drain(): void {
    const step = this.queued;
    if (step === null) return;
    const target = this.page + step;
    if (target < 0 || target >= this.pages) {
      this.queued = null;
      return;
    }
    const plan = step > 0 ? this.forward : this.back;
    if (plan) {
      this.trace('tap', { from: this.page, target: plan.target, real: this.real, flights: this.flights });
      this.queued = null;
      this.flights += 1;
      this.ui.tap(plan);
      this.commit(plan.target, COVER_MS);
      return;
    }
    if (this.flights > 0 || this.expecting !== null) return;
    if (this.pumping && !this.impatient) return;
    // No pictures for it: the document turns its own page.
    this.trace('plain', { from: this.page, target, held: this.pictures.size, impatient: this.impatient, failures: this.failures });
    this.queued = null;
    this.expecting = target;
    this.sliding = true;
    const send = ++this.sends;
    this.host.slide(step);
    this.later(() => {
      if (send !== this.sends) return;
      this.trace('plain.lost', { target, real: this.real });
      this.arrived();
      this.resync();
    }, SLIDE_WAIT_MS);
  }

  /** A turn is certain: the reader is on `target` from here, and the page under the curl follows. */
  private commit(target: number, after: number): void {
    this.readingOn = target > this.page;
    this.page = target;
    this.trim();
    this.replan();
    void this.pump();
    this.expecting = target;
    this.sliding = false;
    const send = ++this.sends;
    this.trace('commit', { target, real: this.real, after });
    const go = () => {
      if (send !== this.sends || this.stopped) return;
      const began = Date.now();
      this.trace('show', { target, real: this.real });
      void this.host.show(target).then(() => {
        this.trace('shown', { target, real: this.real, ms: Date.now() - began, stale: send !== this.sends });
        if (send !== this.sends || this.stopped) return;
        this.arrived();
        this.ui.drawn(target);
        this.resync();
        this.drain();
      });
    };
    if (after > 0) this.later(go, after);
    else go();
  }

  /** The page being read is not where it was sent (a slide never reported, a page laid out anew
   *  meanwhile): the curl goes by where it is. */
  private resync(): void {
    if (this.real < 0 || this.real === this.page) return;
    this.trace('resync', { page: this.page, real: this.real });
    this.page = this.real;
    this.ui.drawn(this.page);
    this.trim();
    this.replan();
    void this.pump();
  }
}
