import { Canvas, Fill, Group, ImageShader, Shader, Skia } from '@shopify/react-native-skia';
import { PixelRatio, StyleSheet } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import type { LandedTurn, StagedPicture } from '@/components/reader/page-curl';
import type { Leaf } from '@/components/reader/page-curl-geometry';
import { SLIDE_SKSL, slideUniforms } from '@/components/reader/page-slide-shader';

const EFFECT = Skia.RuntimeEffect.Make(SLIDE_SKSL);
// As the curl's: the effect takes two pictures, and a shader short of one is a black fill.
const BLANK = Skia.Surface.Make(1, 1)?.makeImageSnapshot() ?? null;

/**
 * The slide drawn over the pager for the length of a turn, as `PageCurl` draws the curl and from
 * the same things: the turn armed on the UI thread, the pictures staged by key, the turn that has
 * landed. `t` is how far through the armed turn is (`slideProgress`). Takes no touches.
 */
export function PageSlide({
  pictures,
  armed,
  armedFromKey,
  armedToKey,
  leaf,
  mirrored,
  t,
  landed,
  width,
  height,
}: {
  pictures: SharedValue<StagedPicture[]>;
  armed: SharedValue<string>;
  armedFromKey: SharedValue<string>;
  armedToKey: SharedValue<string>;
  leaf: SharedValue<Leaf | null>;
  mirrored: SharedValue<boolean>;
  t: SharedValue<number>;
  landed: SharedValue<LandedTurn | null>;
  width: number;
  height: number;
}) {
  const density = PixelRatio.get();
  // Looked up inline, for the reason `PageCurl` gives.
  const from = useDerivedValue(() => {
    const key = landed.value?.fromKey ?? armedFromKey.value;
    for (const p of pictures.value) if (p.key === key) return p.image;
    return null;
  });
  const to = useDerivedValue(() => {
    const key = landed.value?.toKey ?? armedToKey.value;
    for (const p of pictures.value) if (p.key === key) return p.image;
    return null;
  });
  const fromImage = useDerivedValue(() => from.value ?? BLANK);
  const toImage = useDerivedValue(() => to.value ?? BLANK);
  const uniforms = useDerivedValue(() => {
    const l = landed.value;
    const shape = l ? l.leaf : leaf.value;
    const flat = { x: 0, y: 0, width, height };
    return slideUniforms(
      { width, height },
      l ? l.mirrored : mirrored.value,
      shape ?? { box: flat, radii: [0, 0, 0, 0], spine: 0, dual: false },
      l ? (l.t ?? 0) : shape ? t.value : 0,
      density,
    );
  });
  const shown = useDerivedValue(() => ((landed.value || armed.value !== '') && from.value && to.value ? 1 : 0));
  if (!EFFECT || !BLANK) return null;
  const rect = { x: 0, y: 0, width, height };
  return (
    <Canvas style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
      <Group opacity={shown}>
        <Fill>
          <Shader source={EFFECT} uniforms={uniforms}>
            <ImageShader image={fromImage} fit="fill" rect={rect} tx="clamp" ty="clamp" />
            <ImageShader image={toImage} fit="fill" rect={rect} tx="clamp" ty="clamp" />
          </Shader>
        </Fill>
      </Group>
    </Canvas>
  );
}
