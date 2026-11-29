import { Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { useBarScrolled, useManagesBar } from '@/components/bar-scrolled';
import { useHoldAction } from '@/components/hold-action-target';
import type { TabFilter } from '@/components/tab-filter';
import { HIDDEN_TOP_EDGE, useBarMaterial } from '@/lib/native-bar';
import { useTitleFont } from '@/lib/title-font';
import { VerticalBarEdgeReporter } from '@/lib/vertical-bar-edge';
import { NavBarFade } from '../../modules/nav-bar-fade';
import { NavBarHold } from '../../modules/nav-bar-hold';
import { NavBarLargeTitle } from '../../modules/nav-bar-large-title';

/**
 * The iOS native navigation bar for a tab screen, Photos' tab bar: the system large title on
 * the bar's own row at the leading edge, its items at the trailing edge, bare over the top of
 * the page and over the frosted material once content is under it. The whole bar slides away as
 * the list scrolls down and comes back, title and material together, as soon as it scrolls up
 * (iOS 27 bar minimization, `SLIDE_AWAY_BAR`). The material is switched as the pushed pages' is
 * (`bar-scrolled.tsx`): at the list's crossing on the way back up, crossfaded by `nav-bar-fade`.
 * UIKit's own switch, its scroll-edge appearance against the standard one, came on the moment the
 * list left the top, so the material popped in and then faded out with the slide. Rendered INSTEAD of
 * TabTitleBar when NATIVE_HEADER — it draws nothing itself, it only sets the screen's header
 * options and places two zero-size views.
 *
 * The title is UIKit's large title in its `inline` mode (the local `nav-bar-large-title` module;
 * react-native-screens only knows `always`, a row of its own under the items that collapses into
 * the inline title on scroll), so it never collapses and the bar keeps one height. The system's
 * own soft scroll edge is hidden: the material is the backing.
 *
 * The title is the screen's NSFW hold target as well: UIKit's text, with nothing of ours to take
 * the gesture, so the local `nav-bar-hold` module reads the bar's touches on it and reports the
 * press and its end to the same ramped hold the custom bars' marks run, and swells the title's
 * label with each of the ramp's beats, as the marks' pulse does.
 *
 * A tab's filter is the integrated-button placement: a magnifier among the trailing items that
 * expands into the field on tap (iOS 26; an inline field under the title before that). Cancel
 * clears the query, which is what closing the custom field does too. The `stacked` field under
 * the title, the pull-down filter, was tried and dropped: it hangs off the standard large title's
 * own row, and under the `inline` title the bar lost its title and the list jumped as it came
 * and went.
 */
export function NativeTabHeader({
  title,
  filter,
  placeholder,
  largeTitle = 'inline',
  barTitle,
}: {
  title: string;
  filter?: TabFilter;
  placeholder?: string;
  /** `always`, a row of its own under the items that collapses on scroll: the search tab's trial. */
  largeTitle?: 'inline' | 'always';
  /** Set for the search tab, whose large title is then set apart from the bar's small one, shown
   *  only while this is true: the large title scrolls with the page, and with the bar kept through
   *  a search the small title stood in the bar over it; nor is it wanted beside a side column. */
  barTitle?: boolean;
}) {
  // The tab's name in the title typeface (lib/title-font), once it has loaded.
  const titleFont = useTitleFont();
  const scrolled = useBarScrolled();
  useManagesBar();
  const material = useBarMaterial();
  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerBlurEffect: scrolled ? material : 'none',
          headerLargeTitleEnabled: true,
          headerLargeStyle: BARE_AT_TOP,
          scrollEdgeEffects: HIDDEN_TOP_EDGE,
          ...(titleFont && { headerLargeTitleStyle: { fontFamily: titleFont }, headerTitleStyle: { fontFamily: titleFont } }),
        }}
      />
      {filter ? (
        <Stack.SearchBar
          placeholder={placeholder}
          placement="integratedButton"
          onChangeText={(e) => filter.setQuery(e.nativeEvent.text)}
          onCancelButtonPress={filter.close}
        />
      ) : null}
      {NavBarLargeTitle ? (
        <NavBarLargeTitle
          mode={largeTitle}
          largeTitle={barTitle === undefined ? undefined : title}
          barTitle={barTitle ? title : ''}
          style={styles.pin}
          pointerEvents="none"
        />
      ) : null}
      {NavBarFade ? <NavBarFade style={styles.pin} pointerEvents="none" /> : null}
      {NavBarHold ? <TitleHold /> : null}
      <VerticalBarEdgeReporter />
    </>
  );
}

/**
 * The hold on the title, its beats handed back to the bar as a swell of the title's label: its
 * own component, so each beat's render stays off the screen options above it.
 */
function TitleHold() {
  const [pulse, setPulse] = useState({ seq: 0, amount: 0 });
  const hold = useHoldAction((amount) => setPulse((prev) => ({ seq: prev.seq + 1, amount })));
  if (!NavBarHold || !hold.enabled) return null;
  return (
    <NavBarHold
      style={styles.pin}
      pointerEvents="none"
      pulseSeq={pulse.seq}
      pulseAmount={pulse.amount}
      onHold={(e) => (e.nativeEvent.phase === 'begin' ? hold.onPressIn() : hold.onPressOut())}
    />
  );
}

// A transparent large-title background is the bar's scroll-edge appearance with no backing at
// all, bare at the top of the list; the standard appearance is bare too until `scrolled`.
const BARE_AT_TOP = { backgroundColor: 'transparent' } as const;

/** UIKit's inline navigation title: 17pt semibold in the system font, for a custom title view
 *  that is to be indistinguishable from the system's at rest. */
export const barTitleStyle = StyleSheet.create({
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
}).title;

const styles = StyleSheet.create({
  pin: { position: 'absolute', width: 0, height: 0 },
});
