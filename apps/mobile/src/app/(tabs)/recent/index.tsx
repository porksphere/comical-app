import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { RecentFeed } from '@/components/recent/recent-feed';
import { useDeferredMount } from '@/hooks/use-deferred-mount';
import { parseRecentView, setRecentView, useRecentView } from '@/hooks/use-recent-view';
import { useRouter } from '@/lib/nav';

/** The Recent tab: History or New chapters, whichever view is chosen (see `use-recent-view`). */
export default function RecentScreen() {
  const view = useRecentView();
  // The tab's first mount waits a beat for the rows; a switch between the views never does, or each
  // switch flashed Loading.
  const ready = useDeferredMount();
  const router = useRouter();
  // A link can name the view (a new-chapters notification opens `/recent?view=new`); it is applied
  // once and dropped from the route, so the switch is free to move afterwards.
  const { view: linked } = useLocalSearchParams<{ view?: string }>();
  useEffect(() => {
    const target = parseRecentView(linked);
    if (!target) return;
    setRecentView(target);
    router.setParams({ view: undefined });
  }, [linked, router]);
  return <RecentFeed view={view} ready={ready} />;
}
