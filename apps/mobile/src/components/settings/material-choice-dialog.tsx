export type ChoiceDialogOption = { value: string; label: string; description?: string };

export type ChoiceDialogProps = {
  title: string;
  options: readonly ChoiceDialogOption[];
  value: string;
  /** A pick closes the dialog: the caller sets the value and unmounts it. */
  onPick: (value: string) => void;
  onDismiss: () => void;
  /** The row's id; each option is `<id>.option.<value>`. */
  testID: string;
};

export type ChecklistDialogProps = {
  title: string;
  options: readonly ChoiceDialogOption[];
  value: readonly string[];
  /** Live, as each box is ticked; the dialog stays up until it is dismissed. */
  onToggle: (value: string) => void;
  onDismiss: () => void;
  testID: string;
};

/** Whether a settings choice opens Material's dialog (Android) rather than the overlay's picker. */
export const MATERIAL_CHOICE_DIALOGS: boolean = false;

/**
 * Android's renderers of a settings choice: Material's list-preference dialog, radio buttons for
 * one of a set and checkboxes for several, as Android's own Settings asks. Mounted only while the
 * dialog is up. Nothing elsewhere, where the overlay draws the picker.
 */
export function MaterialChoiceDialog(_: ChoiceDialogProps) {
  return null;
}

export function MaterialChecklistDialog(_: ChecklistDialogProps) {
  return null;
}
