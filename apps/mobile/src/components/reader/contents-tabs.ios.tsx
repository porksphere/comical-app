import { Host, Picker, Text } from '@expo/ui/swift-ui';
import { accessibilityIdentifier, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import { StyleSheet } from 'react-native';

import type { ContentsTab } from '@/components/reader/contents-tabs';
import { useActiveColorScheme } from '@/hooks/use-theme';

/** iOS: the system's segmented control, hosted from SwiftUI. See `contents-tabs`. */
export function ContentsTabs({ tabs, active, onChange }: { tabs: readonly ContentsTab[]; active: string; onChange: (id: string) => void }) {
  const scheme = useActiveColorScheme();
  return (
    <Host colorScheme={scheme} style={styles.host}>
      <Picker
        selection={active}
        onSelectionChange={(id) => onChange(String(id))}
        modifiers={[pickerStyle('segmented'), accessibilityIdentifier('reader-contents.tabs')]}>
        {tabs.map((tab) => (
          <Text key={tab.id} modifiers={[tag(tab.id), accessibilityIdentifier(`reader-contents.tab.${tab.id}`)]}>
            {tab.name}
          </Text>
        ))}
      </Picker>
    </Host>
  );
}

// A UISegmentedControl is 32pt tall on every iOS.
const styles = StyleSheet.create({
  host: { height: 32 },
});
