import type { MessageComponentInteraction, ModalBuilder } from "discord.js";
import type { Access } from "../../../platform/access/createAccess.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import type { TeamRole } from "../../../platform/access/teamRoles.ts";
import { actorOf } from "../../../platform/discord/actorOf.ts";
import { answer, save } from "../../../platform/discord/answer.ts";
import type { Component, Feature, Form } from "../../../platform/discord/feature.ts";
import { demandPinging, demandPosting } from "../../../platform/discord/ownPermissions.ts";
import { optionalText } from "../domain/input.ts";
import type { ChannelPurpose, ProjectStatus } from "../domain/labels.ts";
import { matching } from "../domain/matching.ts";
import { cardKey } from "../services/cards.ts";
import type { Milestones } from "../services/createMilestones.ts";
import type { Posts } from "../services/createPosts.ts";
import type { Project, Projects } from "../services/createProjects.ts";
import type { Studio } from "../services/createStudio.ts";
import type { Teams } from "../services/createTeams.ts";
import { choice, command, projectOption } from "./options.ts";
import * as panels from "./projectPanels.ts";
import { introduction } from "./studioPanels.ts";

interface Services {
  readonly access: Access;
  readonly projects: Projects;
  readonly teams: Teams;
  readonly milestones: Milestones;
  readonly posts: Posts;
  readonly studio: Studio;
  readonly linksTo: (serverId: string, keys: string[]) => Promise<Map<string, string>>;
}

type Page = "overview" | "channels" | "team" | "milestones" | "updates";
type Someone = Pick<MessageComponentInteraction<"cached">, "member" | "guild">;

/** What someone chose in a menu. After a button, `values` is empty. */
interface Picked {
  readonly interaction: MessageComponentInteraction<"cached">;
  readonly values: readonly string[];
}

export function createProjectsFeature(services: Services): Feature {
  const { access, projects, teams, milestones, posts, studio, linksTo } = services;

  /** `/project` opens the same pages as the buttons on the project's panel. */
  async function show(page: Page, { member, guild }: Someone, reference: string) {
    const actor = actorOf(member);
    const project = await projects.find(actor, reference);
    const { id } = project;
    if (page === "updates") {
      const published = await posts.published(id, 10);
      const keys = published.map((post) => cardKey("post", post.id));
      const found = await linksTo(actor.serverId, keys);
      const addresses = new Map(
        published.flatMap((post) => {
          const address = found.get(cardKey("post", post.id));
          return address ? [[post.id, address]] : [];
        }),
      );
      return panels.updatesPanel(project, published, addresses);
    }
    if (page === "overview") {
      const [members, goals, canManage] = await Promise.all([
        teams.members(id),
        milestones.list(id),
        access.can(actor, "projects.manage", id),
      ]);
      return panels.projectPanel(project, { members, milestones: goals, canManage });
    }

    await access.demand(actor, "projects.manage", id);
    switch (page) {
      case "channels": {
        // Channels and roles that were deleted in Discord can't be shown in a menu.
        const chosen = [...(await projects.channels(id))];
        const channels = new Map(chosen.filter(([, channel]) => guild.channels.cache.has(channel)));
        const pingRoleId = guild.roles.cache.get(project.pingRoleId ?? "")?.id ?? null;
        return panels.channelsPanel({ ...project, pingRoleId }, channels);
      }
      case "team":
        return panels.teamPanel(project, await teams.members(id));
      case "milestones":
        return panels.milestonesPanel(project, await milestones.list(id));
    }
  }

  const opens = (id: string, page: Page): Component => ({
    id,
    execute: (interaction, projectId = "") =>
      answer(interaction, () => show(page, interaction, projectId)),
  });

  /** A menu that changes something and shows the page it is on again. */
  const changes = (
    id: string,
    page: Page,
    change: (interaction: Picked, projectId: string, extra: string) => Promise<unknown>,
  ): Component => ({
    id,
    async execute(interaction, projectId = "", extra = "") {
      const values = interaction.isAnySelectMenu() ? interaction.values : [];
      await save(
        interaction,
        () => change({ interaction, values }, projectId, extra),
        () => show(page, interaction, projectId),
      );
    },
  });

  /** A button or menu that opens a form, for people who manage the project. */
  const asks = (
    id: string,
    open: (project: Project, picked: Picked) => Promise<ModalBuilder> | ModalBuilder,
  ): Component => ({
    id,
    async execute(interaction, projectId = "") {
      const actor = actorOf(interaction.member);
      const project = await projects.find(actor, projectId);
      await access.demand(actor, "projects.manage", project.id);
      const values = interaction.isAnySelectMenu() ? interaction.values : [];
      await interaction.showModal(await open(project, { interaction, values }));
    },
  });

  const components: Component[] = [
    {
      id: "project.pick",
      async execute(interaction) {
        const [projectId = ""] = interaction.isStringSelectMenu() ? interaction.values : [];
        await answer(interaction, () => show("overview", interaction, projectId));
      },
    },
    opens("project.open", "overview"),
    opens("project.updates", "updates"),
    opens("project.channels", "channels"),
    opens("project.team", "team"),
    opens("project.milestones", "milestones"),

    changes("project.status", "overview", ({ interaction, values: [status = ""] }, projectId) =>
      projects.setStatus(actorOf(interaction.member), projectId, status as ProjectStatus),
    ),
    changes("project.visible", "overview", ({ interaction, values: [visible] }, projectId) =>
      projects.setAnnounced(actorOf(interaction.member), projectId, visible === "yes"),
    ),
    changes("project.archive", "overview", ({ interaction }, projectId, archived) =>
      projects.setArchived(actorOf(interaction.member), projectId, archived === "yes"),
    ),
    changes(
      "project.channel",
      "channels",
      async ({ interaction, values: [channelId = null] }, projectId, purpose) => {
        if (channelId) demandPosting(interaction.guild, channelId);
        const actor = actorOf(interaction.member);
        await projects.setChannel(actor, projectId, purpose as ChannelPurpose, channelId);
      },
    ),
    changes("project.ping", "channels", async ({ interaction, values }, projectId) => {
      const [roleId = null] = values;
      if (roleId) demandPinging(interaction.guild, roleId);
      await projects.setPingRole(actorOf(interaction.member), projectId, roleId);
    }),
    changes("project.removeMember", "team", ({ interaction, values: [userId = ""] }, projectId) =>
      teams.removeMember(actorOf(interaction.member), projectId, userId),
    ),

    asks("project.edit", (project) => panels.projectForm(project)),
    asks("project.addMember", (project) => panels.memberForm(project)),
    asks("project.addMilestone", (project) => panels.milestoneForm(project)),
    asks("project.milestone", async (project, { values: [milestoneId] }) => {
      const milestone = (await milestones.list(project.id)).find(({ id }) => id === milestoneId);
      if (!milestone) throw new Refusal("That milestone doesn't exist anymore.");
      return panels.milestoneForm(project, milestone);
    }),
  ];

  const readProject = ({ fields }: Parameters<Form["execute"]>[0]) => ({
    name: fields.getTextInputValue("name"),
    code: fields.getTextInputValue("code"),
    about: fields.getTextInputValue("about"),
    links: fields.getTextInputValue("links"),
    version: fields.getTextInputValue("version"),
  });

  const forms: Form[] = [
    {
      id: "project.create",
      async execute(interaction) {
        await answer(interaction, async () => {
          const project = await projects.create(
            actorOf(interaction.member),
            readProject(interaction),
          );
          return show("overview", interaction, project.id);
        });
      },
    },
    {
      id: "project.edit",
      async execute(interaction, projectId = "") {
        await save(
          interaction,
          () => projects.edit(actorOf(interaction.member), projectId, readProject(interaction)),
          () => show("overview", interaction, projectId),
        );
      },
    },
    {
      id: "project.member",
      async execute(interaction, projectId = "") {
        const { fields, member } = interaction;
        await save(
          interaction,
          async () => {
            const userId = fields.getSelectedUsers("who")?.firstKey();
            if (!userId) throw new Refusal("Choose who this is about.");
            const [role = "developer"] = fields.getStringSelectValues("role");
            const title = optionalText(fields.getTextInputValue("title"));
            const values = { role: role as TeamRole, title };
            await teams.setMember(actorOf(member), projectId, userId, values);
          },
          () => show("team", interaction, projectId),
        );
      },
    },
    {
      id: "project.milestone",
      async execute(interaction, projectId = "", milestoneId) {
        const { fields, member } = interaction;
        const actor = actorOf(member);
        const [state] = fields.getStringSelectValues("state");
        const input = {
          title: fields.getTextInputValue("title"),
          dueOn: fields.getTextInputValue("due"),
          closed: state === "closed",
        };
        await save(
          interaction,
          () =>
            state === "gone" && milestoneId
              ? milestones.remove(actor, projectId, milestoneId)
              : milestones.save(actor, projectId, input, milestoneId),
          () => show("milestones", interaction, projectId),
        );
      },
    },
  ];

  const manage = command("project", "administrators", "Set up a project");
  manage.addSubcommand((sub) => sub.setName("create").setDescription("Add a project"));
  const pages = {
    edit: "Change its name, description, links or version",
    channels: "Choose where its messages go",
    team: "Choose who works on it",
    milestones: "Plan what comes next",
    archive: "Put it away, or bring it back",
  };
  for (const [name, description] of Object.entries(pages)) {
    manage.addSubcommand((sub) =>
      sub.setName(name).setDescription(description).addStringOption(projectOption),
    );
  }

  return {
    commands: [
      {
        data: command("projects", "everyone", "See what we are working on"),
        async execute(interaction) {
          const { member, guild } = interaction;
          await answer(interaction, async () => {
            const actor = actorOf(member);
            const [visible, info, canCreate] = await Promise.all([
              projects.list(actor),
              studio.info(guild.id),
              access.can(actor, "projects.manage"),
            ]);
            const view = { introduction: introduction(info, guild.name), canCreate };
            return panels.projectList(visible, view);
          });
        },
      },
      {
        data: manage,
        async autocomplete({ member, options }) {
          const found = await projects.visible(actorOf(member), "projects.manage");
          return matching(found, options.getFocused()).map(({ id, name, archivedAt }) =>
            choice(archivedAt ? `${name} (archived)` : name, id),
          );
        },
        async execute(interaction) {
          const actor = actorOf(interaction.member);
          const page = interaction.options.getSubcommand();
          if (page === "create") {
            await access.demand(actor, "projects.manage");
            await interaction.showModal(panels.projectForm());
            return;
          }
          const reference = interaction.options.getString("project", true);
          if (page === "edit") {
            const project = await projects.find(actor, reference);
            await access.demand(actor, "projects.manage", project.id);
            await interaction.showModal(panels.projectForm(project));
            return;
          }
          if (page === "archive") {
            await answer(interaction, async () => {
              const project = await projects.find(actor, reference);
              await projects.setArchived(actor, project.id, project.archivedAt === null);
              return show("overview", interaction, project.id);
            });
            return;
          }
          await answer(interaction, () => show(page as Page, interaction, reference));
        },
      },
    ],
    components,
    forms,
  };
}
