import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  type MessageActionRowComponentBuilder,
} from "discord.js";

/** Discord allows this many entries in a menu. */
export const MAX_OPTIONS = 25;

/** Small pieces that every panel is made of. */
export const text = (content: string) => new TextDisplayBuilder().setContent(content);

export const row = (...parts: MessageActionRowComponentBuilder[]) =>
  new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(parts);

export const button = (id: string, label: string, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);

export interface Option {
  readonly label: string;
  readonly value: string;
  readonly description?: string;
}

/** A menu to pick one entry from. It must not be empty. */
export const picker = (
  id: string,
  placeholder: string,
  options: readonly Option[],
  chosen?: string,
) =>
  new StringSelectMenuBuilder()
    .setCustomId(id)
    .setPlaceholder(placeholder)
    .addOptions(
      options.slice(0, MAX_OPTIONS).map(({ label, value, description }) => ({
        label: shorten(label, 100),
        value,
        default: value === chosen,
        ...(description ? { description: shorten(description, 100) } : {}),
      })),
    );

export function shorten(content: string, length: number): string {
  return content.length <= length ? content : `${content.slice(0, length - 1).trimEnd()}…`;
}

/** A panel with nothing but text. */
export const note = (content: string) =>
  new ContainerBuilder().addTextDisplayComponents(text(content));

export const asMessage = (panel: ContainerBuilder) =>
  ({ components: [panel], flags: MessageFlags.IsComponentsV2 }) as const;
