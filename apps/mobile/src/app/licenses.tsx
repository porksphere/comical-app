/**
 * Licenses — the work of others this copy of the app is built on, each with the licence it comes
 * under. Reached from About. Most of those licences ask for their text to be kept with every copy;
 * this screen is where the app keeps it.
 */
import { Suspense, use } from 'react';
import { StyleSheet } from 'react-native';

import type { SettingsField, SettingsFormSection } from '@/components/settings/settings-form';
import { SettingsList } from '@/components/settings/settings-list';
import { ThemedView } from '@/components/themed-view';
import { TopBar } from '@/components/top-bar';
import { entriesOn, loadNotices } from '@/data/licenses';
import { surfacesHere } from '@/data/licenses/here';
import { useRouter } from '@/lib/nav';
import { testId } from '@/lib/test-id';

export default function LicensesScreen() {
  return (
    <ThemedView style={styles.container}>
      <TopBar title="Open-source licenses" />
      <Suspense fallback={null}>
        <LicenseList />
      </Suspense>
    </ThemedView>
  );
}

function LicenseList() {
  const notices = use(loadNotices());
  const router = useRouter();

  const sections: SettingsFormSection[] = [
    {
      unbounded: true,
      fields: entriesOn(notices, surfacesHere()).map(
        (entry): SettingsField => ({
          kind: 'link',
          key: entry.name,
          testID: testId('licenses.entry', entry.name),
          label: entry.name,
          description: entry.via ? `In ${entry.via}` : undefined,
          value: entry.license,
          onPress: () => router.push({ pathname: '/license-text', params: { name: entry.name } }),
        }),
      ),
    },
  ];

  return <SettingsList sections={sections} />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
