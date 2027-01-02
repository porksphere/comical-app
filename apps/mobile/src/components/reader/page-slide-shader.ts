// The slide as a Skia runtime effect (SkSL), beside the curl's (`page-curl-shader`) and free of
// React Native for the same reason: a test compiles it with CanvasKit and checks what it draws
// (`page-slide-shader.test.ts`).
//
// Two pictures go in: the sheet, the page that slides (`cur`), and the page beneath it (`next`),
// both as the screen draws them. In TURN space the sheet leaves to the left, its trailing edge at
// `size.x * (1 - t)`; `mirrored` flips turn space onto the screen for a turn that runs the other
// way, and the pictures are sampled through the same flip.
//
// The figures are measured off the system's own book reader, frame by frame, on black paper:
//   - the page beneath lies set back toward where the sheet came from, by 0.146 of the sheet's
//     remaining cover and never more than 0.093 of the width, and draws level as the sheet goes;
//   - it is dimmed by 0.28 under a sheet just lifted, and at full strength 0.83 of the way through;
//   - the sheet's ground is lifted off black, from 0.034 as it starts to 0.122 from a little under
//     half way, with a hairline of light just inside its trailing edge;
//   - the trailing corners are round, as the display's are.
// Light paper has no black to lift off: there the sheet casts a soft shadow on the page beneath
// and its hairline is dark. Nothing of the lift, the hairline, the shadow or the round of the corners
// is drawn with the sheet at rest over the page, so the effect comes and goes over the page itself
// with nothing to see.

import type { Leaf } from '@/components/reader/page-curl-geometry';

/** The effect's uniforms, by name, for a slide `t` of the way through. */
export function slideUniforms(
  size: { width: number; height: number },
  mirrored: boolean,
  leaf: Leaf,
  t: number,
  density: number,
) {
  'worklet';
  return {
    size: [size.width, size.height],
    mirrored: mirrored ? 1 : 0,
    // The sheet's trailing corners, top and bottom: the leaf's outer ones, in turn space.
    corner: [leaf.radii[1], leaf.radii[2]],
    t: Math.min(1, Math.max(0, t)),
    density,
  };
}

/** The same, flat, in the order the effect declares them — what `makeShaderWithChildren` takes. */
export function slideUniformArray(uniforms: ReturnType<typeof slideUniforms>): number[] {
  const u = uniforms;
  return [...u.size, u.mirrored, ...u.corner, u.t, u.density];
}

export const SLIDE_SKSL = `
uniform shader cur;
uniform shader next;
uniform float2 size;
uniform float mirrored;
uniform float2 corner;
uniform float t;
uniform float density;

const float SET_BACK = 0.146;
const float SET_BACK_MOST = 0.093;
const float DIM = 0.28;
const float DIM_LIGHT = 0.08;
const float DIM_GONE = 0.83;
const float LIFT = 0.122;
const float LIFT_FROM = 0.28;
const float LIFT_RATE = 1.6;
const float RIM = 0.09;
const float RIM_LIGHT = 0.14;
const float SHADOW = 0.16;
const float SHADOW_REACH = 9.0;
// How far through the sheet's lift, hairline, shadow and corners are fully drawn.
const float ENGAGED = 0.03;

float lum(float3 c) { return dot(c, float3(0.2126, 0.7152, 0.0722)); }
float darkness(float3 c) { return 1.0 - smoothstep(0.12, 0.3, lum(c)); }
float2 screen(float2 q) { return mirrored > 0.5 ? float2(size.x - q.x, q.y) : q; }

half4 main(float2 at) {
  float2 p = screen(at);
  float edge = size.x * (1.0 - t);
  // The paper, read off the sheet's top margin: what is lifted, and which way a shade shows on it.
  float dark = darkness(cur.eval(screen(float2(size.x * 0.5, 2.0))).rgb);
  float engaged = smoothstep(0.0, ENGAGED, t);

  // How far past the sheet's trailing outline: its edge, or the round of a corner.
  // The corners round as the sheet leaves its place: square at rest, it is the page to the corner.
  float rad = (p.y < size.y * 0.5 ? corner.x : corner.y) * engaged;
  float2 q = float2(p.x - edge, abs(p.y - size.y * 0.5) - size.y * 0.5) + rad;
  float trail = (q.x > 0.0 && q.y > 0.0) ? length(q) - rad : p.x - edge;

  float setBack = min(size.x * SET_BACK_MOST, edge * SET_BACK);
  float3 col = next.eval(screen(float2(p.x - setBack, p.y))).rgb;
  col *= 1.0 - mix(DIM_LIGHT, DIM, dark) * (1.0 - clamp(t / DIM_GONE, 0.0, 1.0));
  col *= 1.0 - (1.0 - dark) * SHADOW * engaged * (1.0 - smoothstep(0.85, 1.0, t)) * exp(-max(trail, 0.0) / SHADOW_REACH);

  float3 sheet = cur.eval(screen(float2(p.x + size.x - edge, p.y))).rgb;
  sheet = min(sheet + dark * LIFT * min(1.0, LIFT_FROM + LIFT_RATE * t) * engaged, float3(1.0));
  float rim = clamp(1.0 - abs(trail + 0.5) * 1.5, 0.0, 1.0) * engaged;
  sheet = mix(sheet, float3(dark), mix(RIM_LIGHT, RIM, dark) * rim);

  col = mix(col, sheet, clamp(0.5 - trail * density, 0.0, 1.0));
  return half4(half3(col), 1.0);
}
`;
