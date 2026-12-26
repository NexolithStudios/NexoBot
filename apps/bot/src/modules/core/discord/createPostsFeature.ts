import type { Guild, ModalSubmitInteraction } from "discord.js";
import type { Actor } from "../../../platform/access/actor.ts";
import type { Access } from "../../../platform/access/createAccess.ts";
import { actorOf } from "../../../platform/discord/actorOf.ts";
import { answer, save } from "../../../platform/discord/answer.ts";
import type { Command, Component, Feature, Form } from "../../../platform/discord/feature.ts";
import { demandPosting } from "../../../platform/discord/ownPermissions.ts";
import type { PostKind } from "../domain/labels.ts";
import { postChannels, type PostInput, type Posts } from "../services/createPosts.ts";
import type { Projects } from "../services/createProjects.ts";
import { confirmPanel } from "./confirmPanel.ts";
import { choice, command, projectOption, suggestProjects } from "./options.ts";
import * as panels from "./postPanels.ts";

interface Services {
  readonly access: Access;
  readonly projects: Projects;
  readonly posts: Posts;
}

const readPost = ({ fields }: ModalSubmitInteraction<"cached">): PostInput => ({
  title: fields.getTextInputValue("title"),
  body: fields.getTextInputValue("body"),
  image: fields.getTextInputValue("image"),
});

export function createPostsFeature({ access, projects, posts }: Services): Feature {
  const panel = async (actor: Actor, id: string) => panels.postPanel(await posts.find(actor, id));

  /** Says so when the message can't go out, instead of publishing something nobody sees. */
  async function publish(actor: Actor, id: string, guild: Guild): Promise<void> {
    const { project, kind } = await posts.find(actor, id);
    demandPosting(guild, await projects.requireChannel(project, postChannels[kind]));
    await posts.publish(actor, id);
  }

  const changes = (
    id: string,
    change: (actor: Actor, postId: string, guild: Guild) => Promise<unknown>,
  ) =>
    ({
      id,
      async execute(interaction, postId = "") {
        const actor = actorOf(interaction.member);
        await save(
          interaction,
          () => change(actor, postId, interaction.guild),
          () => panel(actor, postId),
        );
      },
    }) satisfies Component;

  const components: Component[] = [
    changes("post.publish", publish),
    changes("post.refresh", (actor, id) => posts.addFinishedWork(actor, id)),
    {
      id: "post.show",
      execute: (interaction, id = "") =>
        answer(interaction, () => panel(actorOf(interaction.member), id)),
    },
    {
      id: "post.open",
      async execute(interaction) {
        const [id = ""] = interaction.isStringSelectMenu() ? interaction.values : [];
        await answer(interaction, () => panel(actorOf(interaction.member), id));
      },
    },
    {
      id: "post.edit",
      async execute(interaction, id = "") {
        const post = await posts.find(actorOf(interaction.member), id);
        await interaction.showModal(panels.editPostForm(post));
      },
    },
    {
      id: "post.askDelete",
      async execute(interaction, id = "") {
        await answer(interaction, async () => {
          const { title, publishedAt } = await posts.find(actorOf(interaction.member), id);
          const extra = publishedAt ? " Its message disappears from the channel too." : "";
          const question = `Delete **${title}** for good?${extra}`;
          return confirmPanel(question, `post.delete:${id}`, `post.show:${id}`);
        });
      },
    },
    {
      id: "post.delete",
      async execute(interaction, id = "") {
        await answer(interaction, async () => {
          await posts.remove(actorOf(interaction.member), id);
          return "It's deleted.";
        });
      },
    },
  ];

  const forms: Form[] = [
    {
      id: "post.write",
      async execute(interaction, projectId = "", kind = "devlog") {
        const actor = actorOf(interaction.member);
        await answer(interaction, async () => {
          const input = readPost(interaction);
          const id = await posts.write(
            actor,
            projectId,
            kind === "announcement" ? kind : "devlog",
            input,
          );
          return panel(actor, id);
        });
      },
    },
    {
      id: "post.edit",
      async execute(interaction, id = "") {
        const actor = actorOf(interaction.member);
        await save(
          interaction,
          () => posts.edit(actor, id, readPost(interaction)),
          () => panel(actor, id),
        );
      },
    },
  ];

  function createCommand(
    name: string,
    kind: PostKind,
    words: { command: string; start: string; open: string },
  ): Command {
    const start = kind === "release" ? "draft" : "write";
    const data = command(name, "team", words.command)
      .addSubcommand((sub) => {
        sub.setName(start).setDescription(words.start).addStringOption(projectOption);
        if (kind === "release") {
          sub.addStringOption((option) =>
            option
              .setName("version")
              .setDescription("The version that comes out, like 2.1.0")
              .setRequired(true)
              .setMaxLength(30),
          );
        }
        return sub;
      })
      .addSubcommand((sub) =>
        sub
          .setName("open")
          .setDescription(words.open)
          .addStringOption((option) =>
            option
              .setName("post")
              .setDescription("Drafts come first")
              .setRequired(true)
              .setAutocomplete(true),
          ),
      );

    return {
      data,

      async autocomplete(interaction) {
        const focused = interaction.options.getFocused(true);
        if (focused.name === "project") {
          return suggestProjects(projects, interaction, "posts.publish");
        }
        const found = await posts.search(actorOf(interaction.member), focused.value, kind);
        return found.map(({ id, title, publishedAt }) =>
          choice(publishedAt ? title : `Draft: ${title}`, id),
        );
      },

      async execute(interaction) {
        const actor = actorOf(interaction.member);
        const { options } = interaction;
        if (options.getSubcommand() === "open") {
          await answer(interaction, () => panel(actor, options.getString("post", true)));
          return;
        }
        const reference = options.getString("project", true);
        if (kind === "release") {
          await answer(interaction, async () => {
            const version = options.getString("version", true);
            return panel(actor, await posts.draftRelease(actor, reference, version));
          });
          return;
        }
        const project = await projects.findOpen(actor, reference);
        await access.demand(actor, "posts.publish", project.id);
        await interaction.showModal(panels.newPostForm(project, kind));
      },
    };
  }

  return {
    commands: [
      createCommand("devlog", "devlog", {
        command: "Tell people what you have been working on",
        start: "Write a devlog. Nothing goes out until you publish it.",
        open: "Publish, edit or delete a devlog",
      }),
      createCommand("announcement", "announcement", {
        command: "Tell people something important about a project",
        start: "Write an announcement. Nothing goes out until you publish it.",
        open: "Publish, edit or delete an announcement",
      }),
      createCommand("release", "release", {
        command: "Prepare a new version and its changelog",
        start: "Start a release with notes made from finished tasks and reports",
        open: "Publish, edit or delete a release",
      }),
    ],
    components,
    forms,
  };
}
