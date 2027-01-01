import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';

import { useKeyboardAvoidingInput, useOverlay } from '@/components/overlay/overlay';
import { PASSAGE_NOTE_MAX } from '@/components/reader/text-marks';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * The note kept with a marked passage: the passage's own words above, the reader's under them.
 * Saved empty, the note is taken away and the passage stays marked.
 */
export function PassageNoteForm({
  quote,
  note,
  onSave,
}: {
  quote: string;
  note: string;
  onSave: (note: string) => void;
}) {
  const theme = useTheme();
  const { closeTop } = useOverlay();
  const keyboardAvoiding = useKeyboardAvoidingInput();
  const input = useRef<TextInputInstance>(null);
  const [value, setValue] = useState(note);
  const changed = value.trim() !== note.trim();

  return (
    <View style={styles.body}>
      <ThemedText type="subtitle">{note ? 'Note' : 'Add note'}</ThemedText>
      <View style={[styles.quote, { borderColor: theme.backgroundSelected }]}>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={4}>
          {quote}
        </ThemedText>
      </View>
      <TextInput
        testID="passage-note.input"
        ref={input}
        value={value}
        onChangeText={setValue}
        onFocus={() => keyboardAvoiding.onFocus(input.current)}
        onBlur={keyboardAvoiding.onBlur}
        placeholder="What this passage brings to mind"
        placeholderTextColor={theme.textSecondary}
        autoFocus
        multiline
        maxLength={PASSAGE_NOTE_MAX}
        textAlignVertical="top"
        style={[styles.input, { color: theme.text, borderColor: theme.backgroundSelected }]}
      />
      <Pressable
        testID="passage-note.save"
        accessibilityRole="button"
        disabled={!changed}
        onPress={() => {
          onSave(value);
          closeTop();
        }}>
        <ThemedView style={[styles.save, { backgroundColor: theme.accent }, !changed && styles.saveDisabled]}>
          <ThemedText type="smallBold" style={{ color: theme.accentOn }}>
            {note && !value.trim() ? 'Remove note' : 'Save'}
          </ThemedText>
        </ThemedView>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.three },
  quote: { borderLeftWidth: 3, paddingLeft: Spacing.three },
  input: {
    borderWidth: 1,
    borderRadius: Spacing.three,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
    minHeight: 120,
  },
  save: { alignItems: 'center', paddingVertical: Spacing.three, borderRadius: Spacing.three },
  saveDisabled: { opacity: 0.6 },
});
