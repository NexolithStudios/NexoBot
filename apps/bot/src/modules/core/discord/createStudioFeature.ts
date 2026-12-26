import type { Access } from "../../../platform/access/createAccess.ts";
import { actorOf } from "../../../platform/discord/actorOf.ts";
import { answer, save } from "../../../platform/discord/answer.ts";
import type { Feature } from "../../../platform/discord/feature.ts";
import type { Studio } from "../services/createStudio.ts";
import { command } from "./options.ts";
import { studioForm, studioPanel } from "./studioPanels.ts";

export function createStudioFeature({
  access,
  studio,
}: {
  readonly access: Access;
  readonly studio: Studio;
}): Feature {
  return {
    commands: [
      {
        data: command("studio", "team", "See how all projects are doing"),
        async execute(interaction) {
          const { member, guild } = interaction;
          await answer(interaction, async () =>
            studioPanel(await studio.view(actorOf(member)), guild.name),
          );
        },
      },
    ],
    components: [
      {
        id: "studio.edit",
        async execute(interaction) {
          const actor = actorOf(interaction.member);
          await access.demand(actor, "settings.manage");
          const info = await studio.info(actor.serverId);
          await interaction.showModal(studioForm(info, interaction.guild.name));
        },
      },
    ],
    forms: [
      {
        id: "studio.edit",
        async execute(interaction) {
          const { fields, member, guild } = interaction;
          const actor = actorOf(member);
          const input = {
            name: fields.getTextInputValue("name"),
            about: fields.getTextInputValue("about"),
            links: fields.getTextInputValue("links"),
          };
          await save(
            interaction,
            () => studio.edit(actor, input),
            async () => studioPanel(await studio.view(actor), guild.name),
          );
        },
      },
    ],
  };
}
