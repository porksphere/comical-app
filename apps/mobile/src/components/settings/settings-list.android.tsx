import {
  Badge,
  BadgedBox,
  Checkbox,
  CircularProgressIndicator,
  Column,
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon,
  IconButton,
  ListItem,
  RNHostView,
  Row,
  Slider,
  Switch,
  Text,
  TextField,
  useNativeState,
} from '@expo/ui/jetpack-compose';
import {
  alpha,
  background,
  clickable,
  clip,
  combinedClickable,
  fillMaxWidth,
  onGloballyPositioned,
  padding,
  paddingAll,
  size,
  testID as testTag,
  toggleable,
  weight,
  width as widthOf,
  type BuiltinShape,
  type ModifierConfig,
} from '@expo/ui/jetpack-compose/modifiers';
import { Fragment, use, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { ChipRow } from '@/components/chip';
import { materialSymbol } from '@/components/icons/material-symbols';
import { MaterialHost } from '@/components/material-host';
import { ScreenScrollView } from '@/components/screen-scroll-marker';
import { AppSettingsList } from '@/components/settings/app-settings-list';
import { MaterialChecklistDialog, MaterialChoiceDialog } from '@/components/settings/material-choice-dialog';
import { multiSummary } from '@/components/settings/multi-select-row';
import { RefreshableScrollView } from '@/components/settings/refreshable-scroll';
import { RowIcon } from '@/components/settings/row-icon';
import {
  fieldKey,
  fieldTestID,
  type SettingsField,
  type SettingsFormSection,
  type SettingsListProps,
  type SettingsRowAction,
  type SettingsTone,
} from '@/components/settings/settings-form';
import { FOCUS_WASH, FocusRowContext, useFocusRow, washHex } from '@/components/settings/use-focus-row';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, SettingsCardRadius, Spacing } from '@/constants/theme';
import { useReselectScrollToTop } from '@/hooks/use-scroll-to-top-on-reselect';
import { useSettingsScrollPadding } from '@/hooks/use-settings-scroll-padding';
import { useTheme } from '@/hooks/use-theme';
import { hapticImpactLight, hapticSelection } from '@/lib/haptics';
import { scrollbarInset } from '@/lib/scrollbar-inset';
import { testId } from '@/lib/test-id';

import { MaterialReorderColumn } from '../../../modules/material-reorder';

/** Expressive's segmented list: a group's rows are surfaces of their own, 2dp apart, the group's
 *  outer corners large and the corners between its rows small, as Android's own Settings draws. */
const SEGMENT_GAP = 2;
const INNER_CORNER = 4;
const SECTION_GAP = 24;
const ROW_INSET = 16;
const DISABLED = 0.38;
const SLIDER_WIDTH = 160;
/** Material's leading avatar (`RowIcon`), hosted at its own size: a hosted React Native root
 *  stretches to whatever it is offered. */
const TILE = 40;
const TRANSPARENT = '#00000000';

const MORE = require('@/assets/material-symbols/more_vert.xml');
const CHECK = materialSymbol('checkmark');
const EXCLUDED = materialSymbol('xmark.circle');
const REVEAL = materialSymbol('eye');
const CONCEAL = materialSymbol('eye.slash');

type Ask = (field: Extract<SettingsField, { kind: 'select' | 'multi' }>) => void;

/**
 * Android: a settings screen's sections (`settings-form.ts`) as Material 3 Expressive's list, drawn
 * by Jetpack Compose — the system's list items, switches, sliders, text fields, badges and chips,
 * a choice asked in Material's dialog — in ONE Compose island sized to its content inside the
 * screen's scroll view. The scroller stays React Native's, so the bar's tone, the pull, a tab's
 * reselect and a focused row are the scroller's as on every other screen.
 *
 * A list of things takes Android's list gestures, not iOS's: rows held and dragged into order (the
 * `material-reorder` module: Compose has no reorderable list yet), a row's actions behind its ⋮
 * where iOS swipes, and the select mode's checkboxes. A screen with an `unbounded` section — a
 * series' chapters, by the thousand — is still the app's own recycled list (`AppSettingsList`): an
 * island holds every row it draws. What a screen draws itself (`custom`), a row's picture and
 * selectable text are React Native, hosted in their rows.
 */
export function SettingsList(props: SettingsListProps) {
  return props.sections.some((s) => s.unbounded && s.fields.length > 0) ? <AppSettingsList {...props} /> : <MaterialSettingsList {...props} />;
}

function MaterialSettingsList({ sections, column = MaxContentWidth, reselectRoute, refresh, focus }: SettingsListProps) {
  const padding = useSettingsScrollPadding(column);
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const focused = useRef<{ y: number; height: number } | null>(null);
  useReselectScrollToTop(reselectRoute, () => ref.current?.scrollTo({ y: 0, animated: true }));
  const marked = useFocusRow(focus, sections, () => {
    const list = ref.current;
    const row = focused.current;
    if (!list || !row) return;
    list.measureInWindow((_x, ly, _w, lh) => {
      list.scrollTo({ y: Math.max(0, offset.current + row.y - ly - (lh - row.height) / 2), animated: true });
    });
  });
  // A choice is asked by the list, beside its island: a dialog is an island of its own. Looked up
  // by id each render, so a checklist follows the value it changes.
  const [asking, setAsking] = useState<string | null>(null);
  const askingField = asking ? findChoice(sections, asking) : undefined;
  const visible = sections.filter((s) => s.fields.length > 0);
  const content = (
    <FocusRowContext value={{ focus, marked, hold: undefined }}>
      <MaterialHost matchContents={{ vertical: true }} ignoreSafeAreaKeyboardInsets style={styles.host}>
        <Column verticalArrangement={{ spacedBy: SECTION_GAP }} modifiers={[fillMaxWidth()]}>
          {visible.map((section, i) => (
            <Section
              key={section.title ?? i}
              section={section}
              ask={(field) => {
                hapticImpactLight();
                setAsking(fieldTestID(field));
              }}
              onFocusLayout={(layout) => (focused.current = layout)}
              edges={{ top: padding.paddingTop, bottom: padding.paddingBottom }}
            />
          ))}
        </Column>
      </MaterialHost>
      {askingField?.kind === 'select' && (
        <MaterialChoiceDialog
          title={askingField.label}
          options={askingField.options}
          value={askingField.value}
          onPick={(v) => {
            hapticSelection();
            setAsking(null);
            askingField.onChange(v);
          }}
          onDismiss={() => setAsking(null)}
          testID={fieldTestID(askingField)}
        />
      )}
      {askingField?.kind === 'multi' && (
        <MaterialChecklistDialog
          title={askingField.label}
          options={askingField.options}
          value={askingField.value}
          onToggle={(v) => {
            hapticSelection();
            const value = askingField.value;
            askingField.onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
          }}
          onDismiss={() => setAsking(null)}
          testID={fieldTestID(askingField)}
        />
      )}
    </FocusRowContext>
  );
  if (refresh) {
    return (
      <RefreshableScrollView
        refresh={refresh}
        style={scrollbarInset(padding.paddingTop)}
        contentContainerStyle={padding}
        contentStyle={[styles.content, { maxWidth: column }]}>
        {content}
      </RefreshableScrollView>
    );
  }
  return (
    <ScreenScrollView
      ref={ref}
      onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      style={scrollbarInset(padding.paddingTop)}
      contentContainerStyle={[styles.content, { maxWidth: column }, padding, reselectRoute ? styles.fill : null]}>
      {content}
    </ScreenScrollView>
  );
}

function findChoice(sections: readonly SettingsFormSection[], id: string) {
  for (const section of sections) {
    for (const field of section.fields) {
      if ((field.kind === 'select' || field.kind === 'multi') && fieldTestID(field) === id) return field;
    }
  }
  return undefined;
}

function Section({
  section,
  ask,
  onFocusLayout,
  edges,
}: {
  section: SettingsFormSection;
  ask: Ask;
  onFocusLayout: (layout: { y: number; height: number }) => void;
  /** How far the bars reach over the scroller, top and bottom: where a carried row scrolls it. */
  edges: { top: number; bottom: number };
}) {
  const theme = useTheme();
  const count = section.fields.length;
  const onReorder = section.onReorder;
  return (
    <Column modifiers={[fillMaxWidth()]}>
      {section.title ? (
        <Text color={theme.accent} style={{ typography: 'titleSmall' }} modifiers={[padding(ROW_INSET, 0, ROW_INSET, 8)]}>
          {section.title}
        </Text>
      ) : null}
      {onReorder ? (
        // The column cuts the rows to their places itself, by where each stands while one is carried.
        <MaterialReorderColumn
          keys={section.fields.map(fieldKey)}
          dragEnabled={!section.selection?.selecting}
          gap={SEGMENT_GAP}
          outerCorner={SettingsCardRadius}
          innerCorner={INNER_CORNER}
          edgeTop={edges.top}
          edgeBottom={edges.bottom}
          onReorder={(e) => onReorder(e.nativeEvent.keys)}>
          {section.fields.map((field) => (
            <Field key={fieldKey(field)} field={field} section={section} ask={ask} onFocusLayout={onFocusLayout} />
          ))}
        </MaterialReorderColumn>
      ) : (
        <Column verticalArrangement={{ spacedBy: SEGMENT_GAP }} modifiers={[fillMaxWidth()]}>
          {section.fields.map((field, i) => (
            <Field
              key={fieldTestID(field)}
              field={field}
              section={section}
              shape={segmentShape(i, count)}
              ask={ask}
              onFocusLayout={onFocusLayout}
            />
          ))}
        </Column>
      )}
      {section.footer ? (
        <Text color={theme.textSecondary} style={{ typography: 'bodyMedium' }} modifiers={[padding(ROW_INSET, 8, ROW_INSET, 0)]}>
          {section.footer}
        </Text>
      ) : null}
    </Column>
  );
}

function cut(shape: BuiltinShape | undefined): ModifierConfig[] {
  return shape ? [clip(shape)] : [];
}

function segmentShape(index: number, count: number): BuiltinShape {
  const top = index === 0 ? SettingsCardRadius : INNER_CORNER;
  const bottom = index === count - 1 ? SettingsCardRadius : INNER_CORNER;
  return { type: 'roundedCorner', topStart: top, topEnd: top, bottomStart: bottom, bottomEnd: bottom };
}

type FieldProps = {
  field: SettingsField;
  section: SettingsFormSection;
  /** The row's cut, by its place in the group; none where its column cuts it. */
  shape?: BuiltinShape;
  ask: Ask;
  onFocusLayout: (layout: { y: number; height: number }) => void;
};

function Field({ field, section, shape, ask, onFocusLayout }: FieldProps) {
  const theme = useTheme();
  const id = fieldTestID(field);
  switch (field.kind) {
    case 'toggle': {
      const enabled = !field.disabled;
      const flip = () => {
        hapticSelection();
        field.onChange(!field.value);
      };
      return (
        <Item
          id={id}
          shape={shape}
          disabled={!enabled}
          press={enabled ? { toggle: field.value, onPress: flip } : undefined}
          headline={field.label}
          supporting={field.description}
          trailing={<Switch value={field.value} enabled={enabled} />}
        />
      );
    }
    case 'select': {
      const current = field.options.find((o) => o.value === field.value);
      return (
        <Item
          id={id}
          shape={shape}
          press={{ onPress: () => ask(field) }}
          headline={field.label}
          supporting={current?.label ?? (field.value || field.placeholder || '')}
        />
      );
    }
    case 'multi':
      return (
        <Item
          id={id}
          shape={shape}
          press={{ onPress: () => ask(field) }}
          headline={field.label}
          supporting={multiSummary(field.value, field.options)}
        />
      );
    case 'text':
      return <TextRow field={field} id={id} shape={shape} />;
    case 'stepper':
      return (
        <Item
          id={id}
          shape={shape}
          headline={field.label}
          supporting={field.description}
          trailing={
            <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: 8 }}>
              <Text color={theme.text} style={{ typography: 'labelLarge' }} modifiers={[testTag(testId(id, 'value'))]}>
                {String(field.value)}
              </Text>
              <Slider
                value={field.value}
                min={field.min}
                max={field.max}
                // Material counts the stops BETWEEN the ends.
                steps={Math.max(0, field.max - field.min - 1)}
                modifiers={[widthOf(SLIDER_WIDTH)]}
                onValueChange={(v) => field.onChange(Math.round(v))}
              />
            </Row>
          }
        />
      );
    case 'check': {
      // Always mounted, tinted away while unmarked: a trailing slot added once the row has
      // composed is never drawn.
      const tint = field.mark === 'checked' ? theme.accent : field.mark === 'excluded' ? theme.danger : TRANSPARENT;
      const source = field.mark === 'excluded' ? EXCLUDED : CHECK;
      return (
        <Item
          id={id}
          shape={shape}
          press={{
            onPress: () => {
              hapticSelection();
              field.onPress();
            },
          }}
          headline={field.label}
          supporting={field.description}
          trailing={source ? <Icon source={source} size={24} tint={tint} /> : undefined}
        />
      );
    }
    case 'link':
      return <LinkRow field={field} section={section} id={id} shape={shape} onFocusLayout={onFocusLayout} />;
    case 'action': {
      const tint = field.role === 'destructive' ? theme.danger : theme.accent;
      const enabled = !field.disabled;
      return (
        <Item
          id={id}
          shape={shape}
          disabled={!enabled}
          press={enabled ? { onPress: field.onPress } : undefined}
          headline={field.label}
          headlineColor={field.verb === undefined ? tint : undefined}
          supporting={field.description}
          tone={field.tone}
          leading={field.marked ? <Badge containerColor={theme.accent} /> : undefined}
          trailing={
            field.busy ? (
              <Spinner />
            ) : field.verb !== undefined ? (
              <Text color={tint} style={{ typography: 'labelLarge' }}>
                {field.verb}
              </Text>
            ) : field.detail !== undefined ? (
              <Text color={theme.textSecondary} style={{ typography: 'bodyMedium' }} maxLines={1}>
                {field.detail}
              </Text>
            ) : undefined
          }
        />
      );
    }
    case 'value': {
      // Android's Settings set a fact under its name, as About phone does, rather than beside it.
      const lines = [field.value, field.description].filter((line): line is string => !!line);
      return (
        <Item
          id={id}
          shape={shape}
          headline={field.label}
          supporting={lines.length > 0 ? lines.join('\n') : undefined}
          tone={field.value === undefined ? field.tone : undefined}
          selectable={field.selectable}
        />
      );
    }
    case 'note':
      return (
        <Segment id={id} shape={shape}>
          <Column verticalArrangement={{ spacedBy: 4 }} modifiers={[fillMaxWidth(), paddingAll(ROW_INSET)]}>
            <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: 8 }} modifiers={[fillMaxWidth()]}>
              <Text color={theme.text} style={{ typography: 'titleSmall' }} modifiers={[weight(1)]}>
                {field.title}
              </Text>
              {field.caption ? (
                <Text color={theme.textSecondary} style={{ typography: 'bodySmall' }}>
                  {field.caption}
                </Text>
              ) : null}
            </Row>
            {field.text ? <Paragraph text={field.text} selectable={field.selectable} /> : null}
            {field.lines?.map((line, i) => (
              <Row key={`${i}-${line}`} horizontalArrangement={{ spacedBy: 8 }} modifiers={[fillMaxWidth()]}>
                <Text color={theme.textSecondary} style={{ typography: 'bodyMedium' }}>
                  •
                </Text>
                <Column modifiers={[weight(1)]}>
                  <Paragraph text={line} selectable={field.selectable} />
                </Column>
              </Row>
            ))}
          </Column>
        </Segment>
      );
    case 'chips':
      // The app's own chips, hosted, as the iOS form does: one chip, drawn once, everywhere.
      return (
        <Segment id={id} shape={shape}>
          <Hosted>
            <View style={styles.chips}>
              <ChipRow labels={[...field.items]} accent />
            </View>
          </Hosted>
        </Segment>
      );
    case 'custom':
      return (
        <Segment id={id} shape={shape}>
          <Hosted>{field.render()}</Hosted>
        </Segment>
      );
    default: {
      const unhandled: never = field;
      return unhandled;
    }
  }
}

/**
 * One row of a group: Material's list item on the group's tone, cut to its place in the group,
 * the whole row the target — a toggle's row is the switch's, so the switch only shows its state.
 */
function Item({
  id,
  shape,
  press,
  disabled,
  headline,
  headlineColor,
  supporting,
  tone,
  selectable,
  leading,
  trailing,
  wash,
  extra = [],
}: {
  id: string;
  shape?: BuiltinShape;
  press?: { onPress: () => void; toggle?: boolean; onLongPress?: () => void };
  disabled?: boolean;
  headline: string;
  headlineColor?: string;
  supporting?: string;
  tone?: SettingsTone;
  selectable?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  wash?: boolean;
  extra?: ModifierConfig[];
}) {
  const theme = useTheme();
  const target = press
    ? press.toggle !== undefined
      ? [toggleable(press.toggle, press.onPress, { role: 'switch' })]
      : press.onLongPress
        ? [combinedClickable({ onClick: press.onPress, onLongClick: press.onLongPress })]
        : [clickable(press.onPress)]
    : [];
  return (
    <ListItem
      // Built again when a slot comes or goes (a badge appearing, a spinner while busy): a slot an
      // item gains once it has composed is not drawn.
      key={`${supporting ? 's' : ''}${leading ? 'l' : ''}${trailing ? 't' : ''}`}
      colors={{ containerColor: wash ? washHex(theme.accent, theme.backgroundElement, FOCUS_WASH) : theme.backgroundElement }}
      modifiers={[fillMaxWidth(), ...cut(shape), ...target, ...extra, testTag(id), ...(disabled ? [alpha(DISABLED)] : [])]}>
      <ListItem.HeadlineContent>
        <Text color={headlineColor ?? theme.text} style={{ typography: 'bodyLarge' }}>
          {headline}
        </Text>
      </ListItem.HeadlineContent>
      {supporting ? (
        <ListItem.SupportingContent>
          {selectable ? (
            <Hosted>
              <ThemedText selectable style={[styles.supporting, { color: toneColor(theme, tone) ?? theme.textSecondary }]}>
                {supporting}
              </ThemedText>
            </Hosted>
          ) : (
            <Text color={toneColor(theme, tone) ?? theme.textSecondary} style={{ typography: 'bodyMedium' }}>
              {supporting}
            </Text>
          )}
        </ListItem.SupportingContent>
      ) : null}
      {leading ? <ListItem.LeadingContent>{leading}</ListItem.LeadingContent> : null}
      {trailing ? <ListItem.TrailingContent>{trailing}</ListItem.TrailingContent> : null}
    </ListItem>
  );
}

/** A group's surface for what is not a list item: a note, chips, a field, a screen's own block,
 *  each insetting itself (a screen's block keeps the inset it draws with elsewhere). */
function Segment({ id, shape, children }: { id: string; shape?: BuiltinShape; children: ReactNode }) {
  const theme = useTheme();
  return <Column modifiers={[fillMaxWidth(), ...cut(shape), background(theme.backgroundElement), testTag(id)]}>{children}</Column>;
}

/**
 * A link row, with a list's additions: the picture leading (a bridge's icon, a category's glyph),
 * its count or dot on it as Material's badge, and the value trailing, Material's trailing
 * supporting text (a count, a version). What iOS reveals by a swipe is behind the row's ⋮, and the screen's select mode leads the row
 * with a checkbox, a tap toggling it and a hold filling the range to it. The row is built again
 * as the mode comes and goes (`key`): a slot an item gains once it has composed is not drawn.
 */
function LinkRow({
  field,
  section,
  id,
  shape,
  onFocusLayout,
}: {
  field: Extract<SettingsField, { kind: 'link' }>;
  section: SettingsFormSection;
  id: string;
  shape?: BuiltinShape;
  onFocusLayout: (layout: { y: number; height: number }) => void;
}) {
  const theme = useTheme();
  const { focus, marked } = use(FocusRowContext);
  const key = fieldKey(field);
  const isFocus = focus === key;
  const selection = section.selection;
  const selecting = !!selection?.selecting;
  const selectable = selecting && !!field.key && (!selection!.selectable || selection!.selectable.has(key));
  const selected = selectable && selection!.selected.has(key);
  const badge =
    field.badge !== undefined && field.badge > 0 ? (
      <Badge containerColor={theme.accent} contentColor={theme.accentOn}>
        <Text style={{ typography: 'labelSmall' }} color={theme.accentOn}>
          {field.badge > 9 ? '9+' : String(field.badge)}
        </Text>
      </Badge>
    ) : field.marked ? (
      <Badge containerColor={theme.accent} />
    ) : null;
  const tile = field.icon ? (
    <RNHostView modifiers={[size(TILE, TILE)]}>
      <View style={styles.tile}>
        <RowIcon uri={field.icon.uri} fallback={field.icon.glyph} bare={field.icon.bare} tint={field.icon.tint} />
      </View>
    </RNHostView>
  ) : null;
  const picture =
    tile && badge ? (
      <BadgedBox>
        <BadgedBox.Badge>{badge}</BadgedBox.Badge>
        {tile}
      </BadgedBox>
    ) : (
      tile
    );
  // A row that can't be chosen keeps the checkbox's room, so the labels stay in one column.
  const check = selecting ? (
    <Checkbox value={selected} modifiers={selectable ? [testTag(testId(id, 'check'))] : [alpha(0)]} />
  ) : null;
  const leading =
    check && picture ? (
      <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: ROW_INSET }}>
        {check}
        {picture}
      </Row>
    ) : (
      (check ?? picture)
    );
  const trailing: ReactNode[] = [];
  if (field.value !== undefined) {
    trailing.push(
      <Text key="value" color={theme.textSecondary} style={{ typography: 'bodyMedium' }} maxLines={1}>
        {field.value}
      </Text>,
    );
  }
  if (field.progress !== undefined) {
    trailing.push(<CircularProgressIndicator key="progress" progress={field.progress} modifiers={[size(24, 24)]} />);
  }
  if (field.busy) trailing.push(<Spinner key="busy" />);
  if (!tile && badge) trailing.push(<Fragment key="badge">{badge}</Fragment>);
  // Put away while selecting, as the swipe is parked: the mode's verbs act on the rows then.
  if (field.actions?.length && !selecting) {
    trailing.push(<RowActions key="actions" actions={field.actions} name={field.label} id={id} />);
  }
  const press = selecting
    ? selectable
      ? {
          onPress: () => {
            hapticSelection();
            selection!.toggle(key);
          },
          onLongPress: selection!.rangeFill
            ? () => {
                hapticSelection();
                selection!.rangeFill!(key);
              }
            : undefined,
        }
      : undefined
    : field.onPress
      ? { onPress: field.onPress }
      : undefined;
  return (
    <Item
      key={selecting ? 'selecting' : 'idle'}
      id={id}
      shape={shape}
      press={press}
      headline={field.label}
      supporting={field.description}
      tone={field.tone}
      leading={leading ?? undefined}
      trailing={
        trailing.length > 0 ? (
          <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: 8 }}>
            {trailing}
          </Row>
        ) : undefined
      }
      wash={isFocus && marked}
      extra={isFocus ? [onGloballyPositioned(({ y, height }) => onFocusLayout({ y, height }))] : []}
    />
  );
}

/**
 * A row's actions behind its ⋮, Material's dropdown, each item the Material Symbol paired with
 * the action's SF Symbol, the destructive ones last and set apart. Each carries the id its swipe
 * pill has on iOS (`swipe-action.<row>.<action>`), so a test names the action once.
 */
function RowActions({ actions, name, id }: { actions: readonly SettingsRowAction[]; name: string; id: string }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  let tail = actions.length;
  while (tail > 0 && actions[tail - 1]?.destructive) tail--;
  const groups = [actions.slice(0, tail), actions.slice(tail)].filter((g) => g.length > 0);
  return (
    <DropdownMenu expanded={open} onDismissRequest={() => setOpen(false)}>
      <DropdownMenu.Trigger>
        <IconButton
          onClick={() => {
            hapticImpactLight();
            setOpen(true);
          }}
          modifiers={[testTag(testId(id, 'actions'))]}>
          <Icon source={MORE} size={24} tint={theme.textSecondary} contentDescription={`More for ${name}`} />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Items>
        {groups.map((group, g) => (
          <Fragment key={group[0]?.key ?? group[0]?.label ?? g}>
            {g > 0 && <HorizontalDivider />}
            {group.map((action) => {
              const icon = materialSymbol(action.symbol);
              return (
                <DropdownMenuItem
                  key={action.key ?? action.label}
                  elementColors={action.destructive ? { textColor: theme.danger, leadingIconColor: theme.danger } : undefined}
                  modifiers={[testTag(testId('swipe-action', name, action.key ?? action.label))]}
                  onClick={() => {
                    setOpen(false);
                    action.onPress();
                  }}>
                  {icon && (
                    <DropdownMenuItem.LeadingIcon>
                      <Icon source={icon} size={24} />
                    </DropdownMenuItem.LeadingIcon>
                  )}
                  <DropdownMenuItem.Text>
                    <Text>{action.label}</Text>
                  </DropdownMenuItem.Text>
                </DropdownMenuItem>
              );
            })}
          </Fragment>
        ))}
      </DropdownMenu.Items>
    </DropdownMenu>
  );
}

/** A line of text typed in its row: Material's filled field on the row's own tone, labelled by
 *  the setting, its note under it. It starts from the value and reports every keystroke. */
function TextRow({ field, id, shape }: { field: Extract<SettingsField, { kind: 'text' }>; id: string; shape?: BuiltinShape }) {
  const theme = useTheme();
  const text = useNativeState(field.value);
  const [revealed, setRevealed] = useState(false);
  const toggle = revealed ? CONCEAL : REVEAL;
  return (
    <Segment id={id} shape={shape}>
      <TextField
        value={text}
        onValueChange={field.onChange}
        singleLine
        visualTransformation={field.secure && !revealed ? 'password' : 'none'}
        keyboardOptions={{
          capitalization: 'none',
          autoCorrectEnabled: false,
          keyboardType: field.secure ? 'password' : field.keyboard === 'url' ? 'uri' : field.keyboard === 'numeric' ? 'number' : 'text',
        }}
        colors={{
          focusedContainerColor: TRANSPARENT,
          unfocusedContainerColor: TRANSPARENT,
          disabledContainerColor: TRANSPARENT,
          focusedLabelColor: theme.accent,
          cursorColor: theme.accent,
          focusedIndicatorColor: theme.accent,
        }}
        modifiers={[fillMaxWidth(), testTag(testId(id, 'input'))]}>
        <TextField.Label>
          <Text>{field.label}</Text>
        </TextField.Label>
        {field.placeholder ? (
          <TextField.Placeholder>
            <Text color={theme.textSecondary}>{field.placeholder}</Text>
          </TextField.Placeholder>
        ) : null}
        {field.description ? (
          <TextField.SupportingText>
            <Text color={theme.textSecondary}>{field.description}</Text>
          </TextField.SupportingText>
        ) : null}
        {field.secure && toggle ? (
          <TextField.TrailingIcon>
            <IconButton onClick={() => setRevealed((r) => !r)} modifiers={[testTag(testId(id, 'reveal'))]}>
              <Icon source={toggle} size={24} tint={theme.textSecondary} />
            </IconButton>
          </TextField.TrailingIcon>
        ) : null}
      </TextField>
    </Segment>
  );
}

function Paragraph({ text, selectable }: { text: string; selectable?: boolean }) {
  const theme = useTheme();
  if (selectable) {
    return (
      <Hosted>
        <ThemedText selectable style={[styles.supporting, { color: theme.text }]}>
          {text}
        </ThemedText>
      </Hosted>
    );
  }
  return (
    <Text color={theme.text} style={{ typography: 'bodyMedium' }}>
      {text}
    </Text>
  );
}

function Spinner() {
  const theme = useTheme();
  return <CircularProgressIndicator color={theme.accent} strokeWidth={3} modifiers={[size(24, 24)]} />;
}

/**
 * React Native hosted in a row: what Compose has no part for here — a screen's own block or
 * selectable text. The host takes its width from the row, but React Native's layout inside it is
 * never told, so the width it reports is handed back to the block.
 */
function Hosted({ children }: { children: ReactNode }) {
  const [width, setWidth] = useState<number>();
  return (
    <RNHostView matchContents={{ vertical: true }} modifiers={[fillMaxWidth()]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={width ? { width } : undefined}>{children}</View>
    </RNHostView>
  );
}

/** A note's colour for its tone; none without one. */
function toneColor(theme: ReturnType<typeof useTheme>, tone: SettingsTone | undefined): string | undefined {
  switch (tone) {
    case 'info':
      return theme.badgeInfo;
    case 'warn':
      return theme.badgeWarn;
    case 'danger':
      return theme.danger;
    default:
      return undefined;
  }
}

const styles = StyleSheet.create({
  host: {
    alignSelf: 'stretch',
  },
  tile: {
    width: TILE,
    height: TILE,
  },
  chips: {
    paddingVertical: Spacing.three,
    paddingHorizontal: ROW_INSET,
  },
  content: {
    width: '100%',
    alignSelf: 'center',
  },
  fill: {
    flexGrow: 1,
  },
  // Material's body medium, which a Compose row's summary is set in.
  supporting: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
  },
});
