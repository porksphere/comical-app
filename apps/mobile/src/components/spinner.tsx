import { ActivityIndicator, type ActivityIndicatorProps } from 'react-native';

export type SpinnerProps = ActivityIndicatorProps & {
  /** The wait of a whole screen, sheet or panel rather than of one control: on Android, Material's
   *  loading indicator. */
  page?: boolean;
};

/** The app's spinner. Android's draws from the palette (`spinner.android.tsx`). */
export function Spinner({ page: _page, ...props }: SpinnerProps) {
  return <ActivityIndicator {...props} />;
}
