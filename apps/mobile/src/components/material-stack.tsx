import { withLayoutContext } from 'expo-router';
import {
  createNavigatorFactory,
  type DefaultNavigatorOptions,
  type EventMapBase,
  type ParamListBase,
  StackActions,
  type StackActionHelpers,
  type StackNavigationState,
  StackRouter,
  type StackRouterOptions,
  useNavigationBuilder,
} from 'expo-router/react-navigation';
import { useMemo, useState, type JSX } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack } from 'react-native-screens';

import { useActiveColorScheme, useTheme } from '@/hooks/use-theme';
import { type MaterialBar, MaterialBarContext, type MaterialHeader } from '@/lib/material-stack';

const EXPAND_HOLD_MS = 500;

type State = StackNavigationState<ParamListBase>;
type Props = DefaultNavigatorOptions<ParamListBase, string | undefined, State, object, EventMapBase, unknown> &
  StackRouterOptions;

/**
 * An Android tab's stack, drawn by react-native-screens' Stack v5: each screen under Material's own
 * top app bar, a native `MaterialToolbar` in an `AppBarLayout`, which scrolls away with the screen's
 * list and back as it comes back, and takes its container tone once content is under it. The
 * screen hands the bar its contents (`useMaterialHeader`); the colours and the scroll are the
 * stack's, the same for every screen. Only Android renders it (`tab-stack.android`).
 *
 * expo-router's `ExperimentalStack` renders the same stack but hands the bar only a title, so the
 * navigator is ours, built from expo-router's public navigator API.
 */
function MaterialStackNavigator({ id, initialRouteName, children, screenOptions }: Props) {
  const { state, descriptors, navigation, NavigationContent } = useNavigationBuilder<
    State,
    StackRouterOptions,
    StackActionHelpers<ParamListBase>,
    object,
    EventMapBase
  >(StackRouter, { id, initialRouteName, children, screenOptions });
  const scheme = useActiveColorScheme();
  return (
    <NavigationContent>
      <View style={styles.fill}>
        <Stack.Host colorScheme={scheme}>
          {state.routes.map((route) => (
            <MaterialStackScreen
              key={route.key}
              routeKey={route.key}
              descriptor={descriptors[route.key]!}
              onNativeDismiss={() =>
                navigation.dispatch({ ...StackActions.pop(), source: route.key, target: state.key })
              }
            />
          ))}
        </Stack.Host>
      </View>
    </NavigationContent>
  );
}

function MaterialStackScreen({
  routeKey,
  descriptor,
  onNativeDismiss,
}: {
  routeKey: string;
  descriptor: { render(): JSX.Element | null };
  onNativeDismiss: () => void;
}) {
  const theme = useTheme();
  const [header, setHeader] = useState<MaterialHeader>({});
  const [expanding, setExpanding] = useState(false);
  const bar = useMemo<MaterialBar>(
    () => ({
      setHeader,
      // The bar follows the list only through a scroll a finger makes: a list sent to its top in
      // code leaves it out of sight. Taking its scroll away is what brings it back, and held for
      // less than the list's own scroll to the top it is undone in the same render, or collapses
      // again over a list still scrolled.
      expand: () => {
        setExpanding(true);
        setTimeout(() => setExpanding(false), EXPAND_HOLD_MS);
      },
    }),
    [],
  );
  // The screen hands the bar its contents on every render, which renders this again; the scene,
  // held apart, does not render with it.
  const scene = useMemo(() => descriptor.render(), [descriptor]);
  return (
    <Stack.Screen activityMode="attached" screenKey={routeKey} onNativeDismiss={onNativeDismiss}>
      <View style={styles.fill}>
        <MaterialBarContext value={bar}>{scene}</MaterialBarContext>
      </View>
      {/* Last: on Android the screen reads its bar from its last child. */}
      <Stack.HeaderConfig
        {...header}
        android={{
          type: 'small',
          // Away with a scroll down, back with any scroll up, and never left halfway: the custom
          // bars committed on release (`lib/scroll-release`), and so does this.
          scrollFlagScroll: !expanding,
          scrollFlagEnterAlways: true,
          scrollFlagSnap: true,
          liftOnScroll: true,
          backgroundColor: theme.background,
          scrolledBackgroundColor: theme.backgroundElement,
          titleColor: theme.text,
          backButtonTintColorNormal: theme.text,
          overflowIconTintColorNormal: theme.textSecondary,
          ...header.android,
        }}
      />
    </Stack.Screen>
  );
}

export const MaterialStack = withLayoutContext(createNavigatorFactory(MaterialStackNavigator)().Navigator);

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
