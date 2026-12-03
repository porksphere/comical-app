import { Pressable, StyleSheet, View } from 'react-native';

import { BridgeThumb } from '@/components/bridge-thumb';
import { CaretDownIcon } from '@/components/icons/ui-icons';
import { MENU_MAX_ROWS, OptionList, useAnchoredOverlay, useOverlay } from '@/components/overlay/overlay';
import { MATERIAL_OPTION_MENUS, MaterialOptionMenu } from '@/components/overlay/material-option-menu';
import { OptionMenu, OptionRow } from '@/components/overlay/option-menu';
import { ThemedText } from '@/components/themed-text';
import { ContinuousCorner, Spacing } from '@/constants/theme';
import { useGlassChrome } from '@/hooks/use-glass-chrome';
import { useHover } from '@/hooks/use-hover';
import { useMenuMount } from '@/hooks/use-menu-mount';
import { useRipple } from '@/hooks/use-ripple';
import { useCompactType, usePointerFine } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';
import { testId } from '@/lib/test-id';
import { fontMetrics, useTitleFontFor } from '@/lib/title-font';

/** Size of the bridge thumbnail shown in the dropdown rows — also reused by the
 *  browse top bar so the two read at the same size. */
export const BridgeThumbSize = 28;
/** That thumbnail's corner in a top bar. */
export const BridgeThumbRadius = 8;

/** Matches the rail's own thumbnail (`SidebarThumbSize` in app-sidebar), because on the
 *  popover those are two views of one list. The sheet's rows are 10pt taller, so they keep the full
 *  size — the thumb is sized to its row, not to the platform. */
const POINTER_THUMB_SIZE = 18;

type SelectorProps = {
  /** Menu heading, e.g. "Bridge" or "Page". */
  title: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  /** Optional thumbnail URLs keyed by option value, shown in the dropdown. */
  thumbnails?: Record<string, string>;
  /** The option that is everything at once (Comical among the bridges), drawn as the asterisk. */
  all?: string;
  /**
   * Optional display text keyed by option value. When an option's `value` is an opaque, unique key
   * (e.g. a bridge `id`) rather than something human-readable, this maps it to the label shown in the
   * trigger + menu — letting two options that share a display name still be distinct values. Falls
   * back to the value itself when absent.
   */
  labels?: Record<string, string>;
  /** Visual size of the trigger text. */
  size?: 'title' | 'subtitle' | 'small';
  /** The trigger as the chosen option's picture alone, for a bar with no room for a word: the search
   *  tab's source, beside its field. */
  thumbOnly?: boolean;
  /** Automation selector for the trigger; each option derives `${testID}.option.<value>` (see src/lib/test-id.ts). */
  testID: string;
};

/** The `subtitle` trigger's type for `text`: a bar's title, which these selectors are off iOS, so
 *  it is set in the title typeface where that can set it whole. `font` goes to `SelectorCaret`.
 *  In the desktop's glass capsule (`useGlassChrome`) it is a toolbar's title, not a page's. */
export function useSubtitleSelectorStyle(text: string) {
  const compact = useCompactType();
  const glass = useGlassChrome();
  const font = useTitleFontFor(text);
  const size = glass ? styles.subtitleGlass : compact ? styles.subtitleCompact : styles.subtitleWide;
  return {
    label: [size, font && { fontFamily: font, fontWeight: 'normal' as const }],
    font,
  };
}

/** The trigger's dropdown caret. Centred on the label's x-height rather than its line box, which
 *  sits nearer the cap height — so it lines up with a word that ends in lowercase. The line box
 *  centres the face's ascender-to-descender span, so the x-height's middle sits that far off it. */
export function SelectorCaret({ size = 'subtitle', font }: { size?: SelectorProps['size']; font?: string }) {
  const theme = useTheme();
  const compact = useCompactType();
  const glass = useGlassChrome();
  const px = size === 'title' ? 11 : size === 'subtitle' ? (compact || glass ? 9 : 10) : 8;
  const fontSize = size === 'title' ? 48 : size === 'subtitle' ? (glass ? 17 : compact ? 22.4 : 28) : 14;
  const { ascender, descender, xHeight } = fontMetrics(font);
  const drop = ((ascender - descender - xHeight) / 2) * fontSize;
  return (
    <View style={[styles.caret, { transform: [{ translateY: Math.round(drop) }] }]}>
      <CaretDownIcon color={theme.textSecondary} size={px} />
    </View>
  );
}

/** Tappable label that opens a single-select bottom-sheet menu (via the overlay system). */
export function Selector({ title, value, options, onChange, thumbnails, all, labels, size = 'title', thumbOnly, testID }: SelectorProps) {
  const { ref, openAt } = useAnchoredOverlay();
  const theme = useTheme();
  const { hovered, handlers } = useHover();
  const glass = useGlassChrome();
  const shown = labels?.[value] ?? value;
  const subtitle = useSubtitleSelectorStyle(shown);
  const font = size === 'subtitle' ? subtitle.font : undefined;
  const menu = useMenuMount();
  const ripple = useRipple(thumbOnly ? { borderless: true, radius: 20 } : undefined);
  const short = options.length <= MENU_MAX_ROWS;
  return (
    <Pressable
      testID={testID}
      ref={ref}
      {...handlers}
      accessibilityRole="button"
      accessibilityLabel={thumbOnly ? `${title}, ${shown}` : undefined}
      android_ripple={ripple}
      style={[styles.trigger, hovered && { backgroundColor: glass ? theme.glassHover : theme.backgroundSelected }]}
      onPress={() =>
        MATERIAL_OPTION_MENUS && short ? menu.show() :
        openAt(
          () => (
            <SelectMenu
              title={title}
              options={options}
              selected={value}
              onSelect={onChange}
              thumbnails={thumbnails}
              all={all}
              labels={labels}
              testID={testID}
            />
          ),
          // A short list opens as an anchored MENU on a phone too, not a bottom sheet — the shape
          // the platform reaches for when a bar control changes what it is set to. A long one
          // (plenty of installed bridges) stays a sheet, because a menu that scrolls is a list
          // wearing a menu's chrome.
          { popover: short },
        )
      }>
      {thumbOnly ? (
        <BridgeThumb
          uri={thumbnails?.[value]}
          label={shown}
          all={all !== undefined && value === all}
          size={BridgeThumbSize}
          style={styles.optionThumb}
        />
      ) : (
        <>
          <ThemedText
            type={size}
            numberOfLines={1}
            style={[styles.triggerLabel, size === 'subtitle' && subtitle.label]}>
            {shown}
          </ThemedText>
          <SelectorCaret size={size} font={font} />
        </>
      )}
      {menu.mounted && (
        <MaterialOptionMenu
          expanded={menu.expanded}
          onClose={menu.close}
          sections={[
            {
              rows: options.map((opt) => ({
                testID: testId(testID, 'option', opt),
                label: labels?.[opt] ?? opt,
                selected: opt === value,
                onPress: () => onChange(opt),
              })),
            },
          ]}
        />
      )}
    </Pressable>
  );
}

function SelectMenu({
  title,
  options,
  selected,
  onSelect,
  thumbnails,
  all,
  labels,
  testID,
}: {
  title: string;
  options: string[];
  selected: string;
  onSelect: (value: string) => void;
  thumbnails?: Record<string, string>;
  all?: string;
  labels?: Record<string, string>;
  testID: string;
}) {
  const { closeTop } = useOverlay();
  return (
    <OptionMenu title={title}>
      <OptionList>
        {options.map((opt) => (
          <OptionRow
            key={opt}
            testID={testId(testID, 'option', opt)}
            label={labels?.[opt] ?? opt}
            selected={opt === selected}
            titleFace
            leading={<OptionThumb label={labels?.[opt] ?? opt} thumbnail={thumbnails ? (thumbnails[opt] ?? null) : undefined} all={all !== undefined && opt === all} />}
            onPress={() => {
              onSelect(opt);
              closeTop();
            }}
          />
        ))}
      </OptionList>
    </OptionMenu>
  );
}

/**
 * The row's leading slot. Renders the slot even when this option has NO thumbnail (and nothing at
 * all when the menu has none at all), so a list mixing bridges with and without one keeps every
 * title starting at the same x — omitting the Image instead drops a child from the row and the
 * labels beside it shift.
 */
/** The size and corner of a row's leading thumbnail, for a menu that draws its own. */
export function useOptionThumbBox() {
  const pointer = usePointerFine();
  return pointer
    ? { size: POINTER_THUMB_SIZE, style: styles.pointerOptionThumb }
    : { size: BridgeThumbSize, style: styles.optionThumb };
}

function OptionThumb({
  label,
  thumbnail,
  all,
}: {
  label: string;
  /** `undefined` when the menu has no thumbnails at all; `null` for an option that just doesn't
   *  have one (still reserves the slot). */
  thumbnail?: string | null;
  all?: boolean;
}) {
  const box = useOptionThumbBox();
  if (thumbnail === undefined && !all) return null;
  return (
    <BridgeThumb
      key={thumbnail ?? label}
      all={all}
      uri={thumbnail ?? undefined}
      label={label}
      size={box.size}
      style={box.style}
    />
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: Spacing.one,
    flexShrink: 1,
    // Without this, flexbox's default `minWidth: auto` floors the shrink at
    // the trigger's untruncated content width, so the `numberOfLines={1}`
    // label never actually gets a chance to truncate against its sibling —
    // it just crowds the row instead (see `FilterButton.summary`, which
    // already sets this for the same reason).
    minWidth: 0,
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.half,
    ...ContinuousCorner,
    borderRadius: Spacing.two,
  },
  // React Native's `flexShrink` defaults to 0 (unlike web CSS's 1), so without
  // this the label won't actually shrink when the trigger does — it'll just
  // overflow instead of truncating via `numberOfLines`.
  triggerLabel: {
    flexShrink: 1,
    minWidth: 0,
  },
  // Bridge/page selectors mirror the reference's header title (`#app-title` h1,
  // which the page selector inherits via `font-weight: inherit`): 1.4rem mobile
  // / 1.75rem desktop (1rem = 16px), bold like the h1.
  subtitleCompact: {
    fontSize: 22.4,
    lineHeight: 28,
    fontWeight: '700',
  },
  subtitleWide: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
  },
  subtitleGlass: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
  },
  caret: {
    marginLeft: 2,
  },
  optionThumb: {
    borderRadius: 6,
  },
  // Same corner RATIO as the full-size thumb (6 on 28), so the smaller tile is the same shape
  // rather than a lozenge — the rule sidebar-bridges' own thumb follows.
  pointerOptionThumb: {
    borderRadius: 4,
  },
});
