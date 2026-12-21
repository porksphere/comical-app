/** One entry of the Licenses screen: its licence in full, and where the work comes from. */
import { openBrowserAsync } from 'expo-web-browser';
import { Suspense, use } from 'react';
import { StyleSheet } from 'react-native';

import { fields, type SettingsFormSection } from '@/components/settings/settings-form';
import { SettingsList } from '@/components/settings/settings-list';
import { ThemedView } from '@/components/themed-view';
import { TopBar } from '@/components/top-bar';
import { loadNotices, unwrapped } from '@/data/licenses';
import { useLocalSearchParams } from '@/lib/nav';

export default function LicenseTextScreen() {
  const { name } = useLocalSearchParams<{ name?: string }>();
  return (
    <ThemedView style={styles.container}>
      <TopBar title={name ?? 'License'} />
      <Suspense fallback={null}>
        <LicenseText name={name} />
      </Suspense>
    </ThemedView>
  );
}

function LicenseText({ name }: { name?: string }) {
  const notices = use(loadNotices());
  const entry = notices.packages.find((candidate) => candidate.name === name);
  if (!entry) return null;
  const { url, via } = entry;

  const sections: SettingsFormSection[] = [
    {
      fields: fields(
        !!via && { kind: 'value', label: 'Included in', value: via },
        !!url && { kind: 'action', testID: 'license.website', label: 'Website', description: url, verb: 'Open', onPress: () => void openBrowserAsync(url) },
      ),
    },
    {
      fields: [{ kind: 'note', testID: 'license.text', title: entry.license, text: unwrapped(notices.texts[entry.text] ?? ''), selectable: true }],
    },
  ];

  return <SettingsList sections={sections} />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
