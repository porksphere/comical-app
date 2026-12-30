import { StyleSheet } from 'react-native';

import { TextPageTest } from '@/components/reader/text-page-test';
import { ScreenScrollView } from '@/components/screen-scroll-marker';
import { ThemedView } from '@/components/themed-view';
import { TopBar } from '@/components/top-bar';
import { MaxContentWidth } from '@/constants/theme';
import { useSettingsScrollPadding } from '@/hooks/use-settings-scroll-padding';

/** Dev-build-only, reached from the Developer settings: see `TextPageTest`. */
export default function TextPageTestScreen() {
  const contentPadding = useSettingsScrollPadding(MaxContentWidth);
  return (
    <ThemedView style={styles.container}>
      <TopBar title="Text page test" />
      <ScreenScrollView contentContainerStyle={[styles.content, contentPadding]}>
        <TextPageTest />
      </ScreenScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
});
