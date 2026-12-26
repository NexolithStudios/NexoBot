import {
  LabelBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} from "discord.js";
import { MAX_OPTIONS, shorten, type Option } from "./panel.ts";

interface TextField {
  readonly max: number;
  readonly value?: string | null | undefined;
  readonly hint?: string;
  readonly long?: boolean;
  readonly optional?: boolean;
}

/** The fields of a form. Discord allows five of them. */
export function textField(id: string, label: string, options: TextField): LabelBuilder {
  const { max, value, hint, long = false, optional = false } = options;
  const input = new TextInputBuilder()
    .setCustomId(id)
    .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setMaxLength(max)
    .setRequired(!optional);
  if (value) input.setValue(value.slice(0, max));
  return describe(new LabelBuilder().setLabel(label).setTextInputComponent(input), hint);
}

export function pickField(
  id: string,
  label: string,
  options: readonly Option[],
  chosen?: string | null,
  optional = false,
): LabelBuilder {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(id)
    .setRequired(!optional)
    .addOptions(
      options.slice(0, MAX_OPTIONS).map(({ label: name, value }) => ({
        label: shorten(name, 100),
        value,
        default: value === chosen,
      })),
    );
  if (optional) menu.setMinValues(0);
  return new LabelBuilder().setLabel(label).setStringSelectMenuComponent(menu);
}

export function peopleField(id: string, label: string, max: number, chosen: string[] = []) {
  const menu = new UserSelectMenuBuilder()
    .setCustomId(id)
    .setRequired(false)
    .setMinValues(0)
    .setMaxValues(max);
  if (chosen.length > 0) menu.setDefaultUsers(chosen);
  return new LabelBuilder().setLabel(label).setUserSelectMenuComponent(menu);
}

function describe(label: LabelBuilder, hint: string | undefined): LabelBuilder {
  return hint ? label.setDescription(hint) : label;
}

export function form(id: string, title: string, ...fields: LabelBuilder[]): ModalBuilder {
  return new ModalBuilder().setCustomId(id).setTitle(shorten(title, 45)).addLabelComponents(fields);
}
