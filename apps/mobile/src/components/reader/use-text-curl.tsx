import type { SkImage } from '@shopify/react-native-skia';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import {
  Easing,
  cancelAnimation,
  runOnJS,
  runOnUI,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { PageCurl, turnId, type LandedTurn, type StagedPicture } from '@/components/reader/page-curl';
import {
  FLAT,
  TAP_GRAB,
  curlFrame,
  dragGrabY,
  dragPull,
  dragTravel,
  turnProgress,
  turnPull,
  type Leaf,
  type Radii,
} from '@/components/reader/page-curl-geometry';
import { PageSlide } from '@/components/reader/page-slide-view';
import { SLIDE_MS, slideDrag, slideProgress, slidePull, slideSettle } from '@/components/reader/page-slide';
import { TextCurlMachine, type TextCurlHost } from '@/components/reader/text-curl-machine';
import type { TextTurn } from '@/components/reader/text-curl-plan';
import type { TextPageTurn } from '@/hooks/use-reader-settings';
import { projectRelease } from '@/lib/gesture-release';
import { trace, traceJS } from '@/lib/gesture-trace';

/** Travel that decides a touch, and how far over a released drag must be headed to turn: the
 *  image reader's curl's own (`use-page-curl`). */
const ACTIVATE_PX = 10;
const COMMIT_PROGRESS = 0.25;
const TAP_TURN_MS = 520;

type Options = {
  /** Curl mode. Out of it there is no drag here at all, and no pictures are taken. */
  on: boolean;
  /** How a turn is drawn: the curl, the curl toned down, or the page sliding away as a flat sheet. */
  style: TextPageTurn;
  /** And nothing in the way of a turn: a selection's handles are dragged, not the page. */
  enabled: boolean;
  width: number;
  height: number;
  double: boolean;
  rtl: boolean;
  corners: Radii;
  /** Where the page being read says it is. */
  at: { page: number; pages: number } | null;
  /** Whatever the pages were laid out under. */
  layoutKey: string;
} & TextCurlHost<SkImage>;

/**
 * The page curl over a chapter of text: the image reader's curl (`PageCurl`, its geometry and its
 * drag), turning pictures of the chapter's pages, with soft shadows in place of screentone. Which
 * pictures, and when the page under the curl is moved, is `TextCurlMachine`'s; this is the UI
 * thread's half — the drag, the turn finishing by itself, and the turn held where it landed until
 * the page under it is drawn there.
 *
 * The slide (`style: 'slide'`) is the same turn drawn another way (`page-slide`): the page leaves
 * flat, one for one with the finger, the whole screen as one sheet however many pages it holds.
 */
export function useTextCurl(options: Options): {
  pan: ReturnType<typeof Gesture.Pan>;
  turn: (step: 1 | -1) => void;
  /** The page is about to be moved by other means: nothing stays drawn over it. */
  jump: () => void;
  overlay: ReactNode;
} {
  const { on, enabled, width, height, double, rtl, corners, at, layoutKey, style } = options;
  const slides = style === 'slide';
  /** Where the free edge is `t` of the way through the turn, and how far through a pull is. */
  const pullAt = useCallback(
    (leaf: Leaf, grab: number, t: number) => {
      'worklet';
      return slides ? slidePull(leaf, grab, t) : turnPull(leaf, grab, t);
    },
    [slides],
  );
  const progressAt = useCallback(
    (leaf: Leaf, x: number) => {
      'worklet';
      return slides ? slideProgress(leaf, x) : turnProgress(leaf, x);
    },
    [slides],
  );

  const allowed = useSharedValue(enabled);
  const planLeft = useSharedValue<TextTurn | null>(null);
  const planRight = useSharedValue<TextTurn | null>(null);
  const staged = useSharedValue<StagedPicture[]>([]);
  const turnLeaf = useSharedValue<Leaf | null>(null);
  const armedTurn = useSharedValue('');
  const armedFromKey = useSharedValue('');
  const armedToKey = useSharedValue('');
  // The page the armed turn lands on, and the one it falls back to.
  const armedTarget = useSharedValue(-1);
  const armedOrigin = useSharedValue(-1);
  const armSeq = useSharedValue(0);
  const mirroredSV = useSharedValue(false);
  const grabY = useSharedValue(0);
  const startT = useSharedValue(0);
  const endT = useSharedValue(1);
  const pullX = useSharedValue(0);
  const pullY = useSharedValue(0);
  const dragFromX = useSharedValue(0);
  // A turn at rest, still drawn: the page under it is not yet known to be drawn where it came to.
  const landed = useSharedValue<LandedTurn | null>(null);
  const landedPage = useSharedValue(-1);
  // The page the web view under the curl is known to be showing, or -1 while it is being moved.
  const drawnPage = useSharedValue(-1);
  // A turn finishing by itself: along the turn's own arc (a tap) or straight to where it ends.
  const pathT = useSharedValue(-1);
  const running = useSharedValue(false);
  const pathArc = useSharedValue(false);
  const pathCommitted = useSharedValue(false);
  const pathFromX = useSharedValue(0);
  const pathFromY = useSharedValue(0);
  const pathToX = useSharedValue(0);
  const pathToY = useSharedValue(0);
  const downX = useSharedValue(0);
  const downY = useSharedValue(0);
  const decided = useSharedValue(false);
  const decidedLeft = useSharedValue(false);
  const verdictDx = useSharedValue(0);
  const verdictDy = useSharedValue(0);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const dragging = useSharedValue(false);

  const frame = useDerivedValue(() => {
    const leaf = turnLeaf.value;
    return leaf ? curlFrame(leaf, grabY.value, pullX.value, pullY.value) : FLAT;
  });
  const slideT = useDerivedValue(() => {
    const leaf = turnLeaf.value;
    return leaf ? slideProgress(leaf, pullX.value) : 0;
  });

  useAnimatedReaction(
    () => pathT.value,
    (t) => {
      const leaf = turnLeaf.value;
      if (t < 0 || !leaf) return;
      if (pathArc.value) {
        const p = pullAt(leaf, grabY.value, startT.value + (endT.value - startT.value) * t);
        pullX.set(p.x);
        pullY.set(p.y);
      } else {
        pullX.set(pathFromX.value + (pathToX.value - pathFromX.value) * t);
        pullY.set(pathFromY.value + (pathToY.value - pathFromY.value) * t);
      }
    },
  );

  const [machine] = useState(() => new TextCurlMachine<SkImage>());
  const dragBegan = useCallback(() => machine.dragBegan(), [machine]);
  const dragCommitted = useCallback((target: number) => machine.dragCommitted(target), [machine]);
  const settled = useCallback(() => machine.settled(), [machine]);
  const unplanned = useCallback((left: boolean) => machine.unplanned(left), [machine]);

  const arm = useCallback(
    (plan: TextTurn, y: number) => {
      'worklet';
      const { box } = plan.leaf;
      const grab = Math.min(box.y + box.height, Math.max(box.y, y));
      const start = pullAt(plan.leaf, grab, plan.startT);
      mirroredSV.set(plan.mirrored);
      grabY.set(grab);
      startT.set(plan.startT);
      endT.set(plan.endT);
      pullX.set(start.x);
      pullY.set(start.y);
      dragFromX.set(start.x);
      pathT.set(-1);
      turnLeaf.set(plan.leaf);
      armedFromKey.set(plan.fromKey);
      armedToKey.set(plan.toKey);
      armedTarget.set(plan.target);
      armedOrigin.set(plan.target - plan.step);
      armedTurn.set(turnId(plan));
      armSeq.set(armSeq.value + 1);
      let from = false;
      let to = false;
      for (const p of staged.value) {
        if (p.key === plan.fromKey) from = true;
        if (p.key === plan.toKey) to = true;
      }
      trace('turn', 'arm', { target: plan.target, step: plan.step, seq: armSeq.value, from, to, drawn: drawnPage.value, held: !!landed.value });
      // The turn before, held where it landed, ends on the page this one starts from: the same
      // picture, flat, so this one takes over from it with nothing to see.
      landed.set(null);
    },
    [
      staged,
      drawnPage,
      pullAt,
      mirroredSV,
      grabY,
      startT,
      endT,
      pullX,
      pullY,
      dragFromX,
      pathT,
      turnLeaf,
      armedFromKey,
      armedToKey,
      armedTarget,
      armedOrigin,
      armedTurn,
      armSeq,
      landed,
    ],
  );

  /** The turn has come to rest, turned or fallen back. It goes on being drawn there, flat, unless
   *  the page under it is already drawn at the page it rests on. */
  const finishPath = useCallback(() => {
    'worklet';
    if (!running.value) return;
    running.set(false);
    const leaf = turnLeaf.value;
    const rest = pathCommitted.value ? armedTarget.value : armedOrigin.value;
    // `held`: the turn stays drawn where it came to rest, the page under it not yet known drawn there.
    trace('turn', 'rest', { turned: pathCommitted.value, page: rest, drawn: drawnPage.value, held: !!leaf && drawnPage.value !== rest, seq: armSeq.value });
    if (leaf && drawnPage.value !== rest) {
      // From the path's end, not `frame`: cut short under a finger, the frame is a step behind.
      const end = pathArc.value
        ? pullAt(leaf, grabY.value, pathCommitted.value ? endT.value : startT.value)
        : { x: pathToX.value, y: pathToY.value };
      landed.set({
        id: armedTurn.value,
        leaf,
        mirrored: mirroredSV.value,
        fromKey: armedFromKey.value,
        toKey: armedToKey.value,
        frame: curlFrame(leaf, grabY.value, end.x, end.y),
        t: slideProgress(leaf, end.x),
        seq: armSeq.value,
      });
      landedPage.set(rest);
    }
    armedTurn.set('');
    runOnJS(settled)();
  }, [
    running,
    turnLeaf,
    pathCommitted,
    armedTarget,
    armedOrigin,
    drawnPage,
    pathArc,
    grabY,
    endT,
    startT,
    pathToX,
    pathToY,
    landed,
    armedTurn,
    mirroredSV,
    armedFromKey,
    armedToKey,
    armSeq,
    landedPage,
    settled,
    pullAt,
  ]);

  const tapTurn = useCallback(
    (plan: TextTurn) => {
      'worklet';
      // One still in flight lands at once, and this one goes on from the page it was headed for.
      if (running.value) {
        cancelAnimation(pathT);
        finishPath();
      } else if (dragging.value) {
        runOnJS(settled)();
      }
      dragging.set(false);
      arm(plan, plan.leaf.box.y + plan.leaf.box.height * TAP_GRAB);
      planLeft.set(null);
      planRight.set(null);
      drawnPage.set(-1);
      pathArc.set(true);
      pathCommitted.set(true);
      running.set(true);
      pathT.set(0);
      pathT.set(
        withTiming(
          1,
          slides
            ? { duration: SLIDE_MS, easing: slideSettle(0) }
            : { duration: TAP_TURN_MS, easing: Easing.inOut(Easing.cubic) },
          (done) => {
            'worklet';
            if (done) finishPath();
          },
        ),
      );
    },
    [slides, running, pathT, finishPath, dragging, settled, arm, planLeft, planRight, drawnPage, pathArc, pathCommitted],
  );

  const pageDrawn = useCallback(
    (page: number) => {
      'worklet';
      trace('turn', 'drawn', { page, held: !!landed.value, heldAt: landedPage.value, freed: !!landed.value && landedPage.value === page });
      drawnPage.set(page);
      if (landed.value && landedPage.value === page) landed.set(null);
    },
    [drawnPage, landed, landedPage],
  );

  const resetCurl = useCallback(() => {
    'worklet';
    trace('turn', 'reset', { held: !!landed.value, running: running.value });
    cancelAnimation(pathT);
    running.set(false);
    dragging.set(false);
    armedTurn.set('');
    landed.set(null);
    drawnPage.set(-1);
  }, [pathT, running, dragging, armedTurn, landed, drawnPage]);

  const { picture, show, slide, onEdge } = options;
  useLayoutEffect(() => {
    machine.attach(
      {
        stage: (pictures) => staged.set(pictures),
        plans: (left, right) => {
          planLeft.set(left);
          planRight.set(right);
        },
        tap: (plan) => runOnUI(tapTurn)(plan),
        drawn: (page) => runOnUI(pageDrawn)(page),
        reset: () => runOnUI(resetCurl)(),
      },
      { picture, show, slide, onEdge },
      (event, data) => traceJS('turn', event, data),
    );
  }, [machine, staged, planLeft, planRight, tapTurn, pageDrawn, resetCurl, picture, show, slide, onEdge]);

  useEffect(() => {
    machine.start();
    return () => machine.stop();
  }, [machine]);

  useEffect(() => {
    allowed.set(enabled);
  }, [allowed, enabled]);

  const [c0, c1, c2, c3] = corners;
  useEffect(() => {
    // A slide takes the whole screen as one sheet, two pages on it or one.
    machine.configure({ on, width, height, double: double && !slides, rtl, corners: [c0, c1, c2, c3], layoutKey });
  }, [machine, on, width, height, double, slides, rtl, c0, c1, c2, c3, layoutKey]);

  const page = at?.page;
  const pages = at?.pages;
  useEffect(() => {
    if (page !== undefined && pages !== undefined) machine.at({ page, pages });
  }, [machine, page, pages]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(on)
        .maxPointers(1)
        .manualActivation(true)
        .onTouchesDown((e) => {
          'worklet';
          const t = e.allTouches[0];
          if (!t || e.numberOfTouches !== 1) return;
          downX.set(t.x);
          downY.set(t.y);
          decided.set(false);
          // A turn still finishing lands under the finger at once: a run of turns goes as fast as
          // the finger does.
          if (!dragging.value && running.value) {
            cancelAnimation(pathT);
            finishPath();
          }
        })
        .onTouchesMove((e, state) => {
          'worklet';
          if (decided.value) return;
          const t = e.allTouches[0];
          if (!t) return;
          const dx = t.x - downX.value;
          const dy = t.y - downY.value;
          if (Math.hypot(dx, dy) < ACTIVATE_PX) return;
          decided.set(true);
          // Mostly up or down is not a turn: the screen's own swipe takes it.
          if (!allowed.value || Math.abs(dx) < Math.abs(dy)) {
            state.fail();
            return;
          }
          decidedLeft.set(dx < 0);
          verdictDx.set(dx);
          verdictDy.set(dy);
          if (dx < 0 ? planLeft.value : planRight.value) {
            state.activate();
            return;
          }
          // No pictures for it, or no page that way: the machine turns it another way, or says so.
          state.fail();
          runOnJS(unplanned)(dx < 0);
        })
        .onStart((e) => {
          'worklet';
          const plan = decidedLeft.value ? planLeft.value : planRight.value;
          if (!plan) return;
          // From where the finger came down, not where the drag activated ten points in.
          originX.set(e.translationX - verdictDx.value);
          originY.set(e.translationY - verdictDy.value);
          arm(plan, dragGrabY(plan.leaf, e.y));
          dragging.set(true);
          runOnJS(dragBegan)();
        })
        .onUpdate((e) => {
          'worklet';
          const leaf = turnLeaf.value;
          if (!dragging.value || !leaf) return;
          const raw = (mirroredSV.value ? -1 : 1) * (e.translationX - originX.value);
          // The way the turn goes from where it starts: over (left, in turn space), or back.
          const way = startT.value === 0 ? -1 : 1;
          const tx = way * dragTravel(way * raw);
          const pull = slides
            ? slideDrag(leaf, grabY.value, dragFromX.value, tx)
            : dragPull(leaf, grabY.value, dragFromX.value, tx, e.translationY - originY.value);
          pullX.set(pull.x);
          pullY.set(pull.y);
        })
        .onEnd((e, success) => {
          'worklet';
          const leaf = turnLeaf.value;
          if (!dragging.value || !leaf) return;
          dragging.set(false);
          const vx = mirroredSV.value ? -e.velocityX : e.velocityX;
          const headed = progressAt(leaf, pullX.value + projectRelease(vx));
          const committed = success && (endT.value === 1 ? headed > COMMIT_PROGRESS : headed < 1 - COMMIT_PROGRESS);
          const to = pullAt(leaf, grabY.value, committed ? endT.value : startT.value);
          const distance = Math.hypot(to.x - pullX.value, to.y - pullY.value);
          if (committed) {
            // The turns planned were from the page being left: none until they are planned anew.
            planLeft.set(null);
            planRight.set(null);
            drawnPage.set(-1);
            runOnJS(dragCommitted)(armedTarget.value);
          }
          pathArc.set(false);
          pathFromX.set(pullX.value);
          pathFromY.set(pullY.value);
          pathToX.set(to.x);
          pathToY.set(to.y);
          pathCommitted.set(committed);
          running.set(true);
          pathT.set(0);
          pathT.set(
            withTiming(
              1,
              slides
                ? {
                    duration: SLIDE_MS,
                    // Carried on at the pace the finger left it at, where that was toward its end.
                    easing: slideSettle((Math.sign(to.x - pullX.value) * vx * (SLIDE_MS / 1000)) / Math.max(1, distance)),
                  }
                : { duration: 140 + (220 * distance) / Math.max(1, leaf.box.width * 2), easing: Easing.out(Easing.cubic) },
              (done) => {
                'worklet';
                if (done) finishPath();
              },
            ),
          );
        }),
    [
      on,
      slides,
      pullAt,
      progressAt,
      downX,
      downY,
      decided,
      dragging,
      running,
      pathT,
      finishPath,
      allowed,
      decidedLeft,
      verdictDx,
      verdictDy,
      planLeft,
      planRight,
      unplanned,
      originX,
      originY,
      arm,
      dragBegan,
      turnLeaf,
      mirroredSV,
      startT,
      grabY,
      dragFromX,
      pullX,
      pullY,
      endT,
      drawnPage,
      dragCommitted,
      armedTarget,
      pathArc,
      pathFromX,
      pathFromY,
      pathToX,
      pathToY,
      pathCommitted,
    ],
  );

  const turn = useCallback((step: 1 | -1) => machine.turn(step), [machine]);
  const jump = useCallback(() => machine.jump(), [machine]);

  const overlay = !on ? null : slides ? (
    <PageSlide
      pictures={staged}
      armed={armedTurn}
      armedFromKey={armedFromKey}
      armedToKey={armedToKey}
      leaf={turnLeaf}
      mirrored={mirroredSV}
      t={slideT}
      landed={landed}
      width={width}
      height={height}
    />
  ) : (
    <PageCurl
      pictures={staged}
      armed={armedTurn}
      armedFromKey={armedFromKey}
      armedToKey={armedToKey}
      leaf={turnLeaf}
      mirrored={mirroredSV}
      frame={frame}
      landed={landed}
      width={width}
      height={height}
      screentone={false}
      soft={style === 'soft'}
    />
  );
  return { pan, turn, jump, overlay };
}
