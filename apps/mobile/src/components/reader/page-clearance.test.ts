import { describe, expect, test } from 'bun:test';

import { clearOf } from '@/components/reader/page-clearance';

const ROWS = { vertical: false, fontSize: 17, lineHeight: 28 } as const;
// A folded screen standing upright, and the camera in its corner as the system reports it.
const FOLDED = { width: 466, height: 678, marginX: 45, marginTop: 60, marginBottom: 78 } as const;
const CAMERA = { x: 399.67, y: 29.33, width: 37, height: 37 } as const;

describe('clearOf', () => {
  test('leaves a page nothing covers as it was', () => {
    expect(clearOf(FOLDED, [], ROWS)).toEqual({ marginX: 45, marginTop: 60, marginBottom: 78, headLift: 0, footDrop: 0, headInset: 0, footInset: 0 });
  });

  test('moves the edge that clears a camera by least, and by no more than clears the type', () => {
    // The first line's type starts half its leading (5.5) under the margin: 0.83 short of clear.
    expect(clearOf(FOLDED, [CAMERA], ROWS)).toMatchObject({ marginX: 45, marginTop: 61, marginBottom: 78 });
    // Set tight, less of the line is leading, and the type starts higher.
    expect(clearOf(FOLDED, [CAMERA], { ...ROWS, lineHeight: 22 })).toMatchObject({ marginX: 45, marginTop: 64 });
  });

  test('leaves type that is already clear where it is', () => {
    expect(clearOf({ ...FOLDED, marginTop: 70 }, [CAMERA], ROWS)).toMatchObject({ marginX: 45, marginTop: 70 });
    expect(clearOf({ ...FOLDED, marginX: 70 }, [CAMERA], ROWS)).toMatchObject({ marginX: 70, marginTop: 60 });
  });

  test('comes up from the bottom for a camera in a lower corner', () => {
    const across = { width: 678, height: 466, marginX: 60, marginTop: 60, marginBottom: 59 };
    const low = { x: 611.67, y: 399.67, width: 37, height: 37 };
    // The last line's type ends at 401.5, 1.83 under the camera's top; the number under it, centred, is 7 short of clear.
    expect(clearOf(across, [low], ROWS)).toEqual({ marginX: 60, marginTop: 60, marginBottom: 61, headLift: 0, footDrop: 2, headInset: 0, footInset: 7 });
  });

  test('comes in from the side where that is less', () => {
    const beside = { x: 0, y: 300, width: 50, height: 37 };
    expect(clearOf(FOLDED, [beside], ROWS)).toMatchObject({ marginX: 50, marginTop: 60, marginBottom: 78 });
  });

  test('columns of vertical text have their leading at the sides', () => {
    const columns = { vertical: true, fontSize: 17, lineHeight: 32 };
    // 421 less 7.5 of leading is 413.5: under the camera by 13.83 from the side, 6.33 from above.
    expect(clearOf(FOLDED, [CAMERA], columns)).toMatchObject({ marginX: 45, marginTop: 67 });
  });

  test('a head in the band a camera lies in gives up that much at each side, and stays where it was set', () => {
    const cleared = clearOf(FOLDED, [CAMERA], { ...ROWS, lineHeight: 22 });
    // The head runs to 421 and the camera starts at 399.67.
    expect(cleared.headInset).toBe(22);
    expect(cleared.footInset).toBe(0);
    // The rows went down four points; the head is drawn that much over where they now start.
    expect(cleared.headLift).toBe(4);
    expect(cleared.footDrop).toBe(0);
  });
});
