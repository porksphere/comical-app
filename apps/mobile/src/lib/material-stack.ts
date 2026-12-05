import { createContext, use, useLayoutEffect } from 'react';
import type { StackHeaderConfigProps } from 'react-native-screens';

/** The small app bar's height under the status bar: Material's 64dp. */
export const MATERIAL_BAR_HEIGHT = 64;

/** What a screen hands the Material app bar over it (`material-stack`). */
export type MaterialHeader = Omit<StackHeaderConfigProps, 'ref' | 'ios'>;

export type MaterialBar = {
  setHeader: (header: MaterialHeader) => void;
  /** Brings the bar back from wherever its scroll left it. */
  expand: () => void;
};

/**
 * Set by a screen of an Android tab's native stack (`material-stack.tsx`), null everywhere else.
 * The bar is the stack's, drawn natively above the screen rather than over it, so the screen hands
 * it what to show and keeps nothing of its own at the top.
 */
export const MaterialBarContext = createContext<MaterialBar | null>(null);

/** True under a native Material app bar: the screen starts below it, not behind it. */
export function useUnderMaterialBar(): boolean {
  return use(MaterialBarContext) !== null;
}

/**
 * Hands the bar over this screen its title, its subviews and the rest, on every render, before
 * paint. Its subviews are rendered by the stack, outside this screen's tree: only app-wide context
 * reaches them.
 */
export function useMaterialHeader(header: MaterialHeader | null) {
  const bar = use(MaterialBarContext);
  useLayoutEffect(() => {
    if (bar && header) bar.setHeader(header);
  });
}
