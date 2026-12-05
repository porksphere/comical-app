import { AlertDialog, Checkbox, Column, RadioButton, Row, Text, TextButton } from '@expo/ui/jetpack-compose';
import {
  defaultMinSize,
  fillMaxWidth,
  padding,
  selectable,
  selectableGroup,
  testID as testTag,
  toggleable,
  verticalScroll,
  weight,
} from '@expo/ui/jetpack-compose/modifiers';
import { StyleSheet } from 'react-native';

import { DialogTitle } from '@/components/material-dialog-title';
import { MaterialHost } from '@/components/material-host';
import type {
  ChecklistDialogProps,
  ChoiceDialogOption,
  ChoiceDialogProps,
} from '@/components/settings/material-choice-dialog';
import { useTheme } from '@/hooks/use-theme';
import { testId } from '@/lib/test-id';

export type { ChecklistDialogProps, ChoiceDialogProps } from '@/components/settings/material-choice-dialog';

export const MATERIAL_CHOICE_DIALOGS = true;

// Material's list item: 56dp for a one-line option, with the control 16dp from its text.
const ROW_MIN = 56;
const CONTROL_GAP = 16;

function OptionText({ option }: { option: ChoiceDialogOption }) {
  const theme = useTheme();
  return (
    <Column modifiers={[weight(1), padding(CONTROL_GAP, 8, 0, 8)]}>
      <Text style={{ typography: 'bodyLarge' }}>{option.label}</Text>
      {option.description ? (
        <Text color={theme.textSecondary} style={{ typography: 'bodyMedium' }}>
          {option.description}
        </Text>
      ) : null}
    </Column>
  );
}

/** One of a set: a pick closes the dialog, as Android's list preference does; Cancel leaves it. */
export function MaterialChoiceDialog({ title, options, value, onPick, onDismiss, testID }: ChoiceDialogProps) {
  return (
    <MaterialHost style={styles.host}>
      <AlertDialog onDismissRequest={onDismiss}>
        <AlertDialog.Title>
          <DialogTitle>{title}</DialogTitle>
        </AlertDialog.Title>
        <AlertDialog.Text>
          <Column modifiers={[selectableGroup(), verticalScroll()]}>
            {options.map((option) => (
              <Row
                key={option.value}
                verticalAlignment="center"
                modifiers={[
                  fillMaxWidth(),
                  defaultMinSize({ minHeight: ROW_MIN }),
                  selectable(option.value === value, () => onPick(option.value), 'radioButton'),
                  testTag(testId(testID, 'option', option.value)),
                ]}>
                <RadioButton selected={option.value === value} />
                <OptionText option={option} />
              </Row>
            ))}
          </Column>
        </AlertDialog.Text>
        <AlertDialog.DismissButton>
          <TextButton modifiers={[testTag(testId(testID, 'cancel'))]} onClick={onDismiss}>
            <Text>Cancel</Text>
          </TextButton>
        </AlertDialog.DismissButton>
      </AlertDialog>
    </MaterialHost>
  );
}

/** Several of a set: each box applies as it is ticked, and Done puts the dialog away. */
export function MaterialChecklistDialog({ title, options, value, onToggle, onDismiss, testID }: ChecklistDialogProps) {
  return (
    <MaterialHost style={styles.host}>
      <AlertDialog onDismissRequest={onDismiss}>
        <AlertDialog.Title>
          <DialogTitle>{title}</DialogTitle>
        </AlertDialog.Title>
        <AlertDialog.Text>
          <Column modifiers={[verticalScroll()]}>
            {options.map((option) => {
              const checked = value.includes(option.value);
              return (
                <Row
                  key={option.value}
                  verticalAlignment="center"
                  modifiers={[
                    fillMaxWidth(),
                    defaultMinSize({ minHeight: ROW_MIN }),
                    toggleable(checked, () => onToggle(option.value), { role: 'checkbox' }),
                    testTag(testId(testID, 'option', option.value)),
                  ]}>
                  <Checkbox value={checked} />
                  <OptionText option={option} />
                </Row>
              );
            })}
          </Column>
        </AlertDialog.Text>
        <AlertDialog.ConfirmButton>
          <TextButton modifiers={[testTag(testId(testID, 'done'))]} onClick={onDismiss}>
            <Text>Done</Text>
          </TextButton>
        </AlertDialog.ConfirmButton>
      </AlertDialog>
    </MaterialHost>
  );
}

// The dialog is a window of its own; its host is a point in the page that draws nothing.
const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    width: 1,
    height: 1,
  },
});
