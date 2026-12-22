import { BridgeThumb } from '@/components/bridge-thumb';
import { MATERIAL_MARK, MaterialMark, materialMarkStyles } from '@/components/material-mark';
import type { MaterialOptionSection } from '@/components/overlay/material-option-menu';
import type { PageOption } from '@/data/browse-page';
import { isComicalBridge } from '@/data/selected-bridge';
import type { Bridge } from '@/data/types';
import { testId } from '@/lib/test-id';

/** Browse's mark on Android (`MaterialMark`): the bridge's picture, opening the bridges and then the pages. */
export function BrowseBridgeMark({
  bridges,
  thumbnails,
  bridgeId,
  onSelectBridge,
  withBridges,
  pages,
  page,
  onSelectPage,
}: {
  bridges: Bridge[];
  thumbnails: Record<string, string>;
  bridgeId: string | undefined;
  onSelectBridge: (id: string) => void;
  withBridges: boolean;
  pages: PageOption[];
  page: string;
  onSelectPage: (key: string) => void;
}) {
  const current = bridges.find((b) => b.id === bridgeId);
  const sections: MaterialOptionSection[] = [];
  if (withBridges) {
    sections.push({
      label: 'Bridge',
      rows: bridges.map((b) => ({
        testID: testId('browse.bridge-selector', 'option', b.id),
        label: b.name,
        selected: b.id === bridgeId,
        onPress: () => onSelectBridge(b.id),
      })),
    });
  }
  sections.push({
    label: 'Page',
    rows: pages.map((option) => ({
      testID: testId('browse.page-selector', 'option', option.key),
      label: option.label,
      selected: option.key === page,
      onPress: () => onSelectPage(option.key),
    })),
  });
  return (
    <MaterialMark
      testID="browse.bridge-selector"
      accessibilityLabel={current ? `${current.name}, bridge and page` : 'Bridge and page'}
      sections={sections}>
      <BridgeThumb
        uri={bridgeId ? thumbnails[bridgeId] : undefined}
        label={current?.name ?? ''}
        all={isComicalBridge(bridgeId)}
        size={MATERIAL_MARK}
        style={materialMarkStyles.picture}
      />
    </MaterialMark>
  );
}
