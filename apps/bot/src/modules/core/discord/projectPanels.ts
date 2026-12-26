import {
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  ContainerBuilder,
  RoleSelectMenuBuilder,
  UserSelectMenuBuilder,
} from "discord.js";
import { teamRoles } from "../../../platform/access/teamRoles.ts";
import { form, peopleField, pickField, textField } from "../../../platform/discord/form.ts";
import { button, picker, row, shorten, text } from "../../../platform/discord/panel.ts";
import {
  channelPurposes,
  optionsOf,
  postKinds,
  projectStatuses,
  type ChannelPurpose,
} from "../domain/labels.ts";
import type { Milestone } from "../services/createMilestones.ts";
import type { Post } from "../services/createPosts.ts";
import type { Project } from "../services/createProjects.ts";
import type { Teams } from "../services/createTeams.ts";
import { ago, day, facts, lines, links, progressBar } from "./format.ts";

type Member = Awaited<ReturnType<Teams["members"]>>[number];

/** With these limits, every panel fits in one message, which has room for 4,000 characters. */
const LISTED = 10;
const MAX_ABOUT = 1_000;
const MAX_LINKS = 500;
const SHOWN_MEMBERS = 12;
const SHOWN_MILESTONES = 5;

const back = (project: Project) => row(button(`project.open:${project.id}`, "Back to the project"));

function describeMilestone({ title, done, total, dueOn, closedAt }: Milestone): string {
  if (closedAt) return `- ~~${title}~~, reached ${ago(closedAt)}`;
  const due = dueOn ? `, due ${day(dueOn)}` : "";
  return `- ${progressBar(done, total)} **${title}**: ${done} of ${total} tasks${due}`;
}

function describeMember({ userId, role, title }: Member): string {
  return `<@${userId}> (${title ?? teamRoles[role]})`;
}

/** What everyone gets to see: the studio itself, and what it is working on. */
export function projectList(
  projects: readonly Project[],
  view: { readonly introduction: string; readonly canCreate: boolean },
): ContainerBuilder {
  const panel = new ContainerBuilder().addTextDisplayComponents(text(view.introduction));
  if (projects.length === 0) {
    const hint = view.canCreate ? " `/project create` adds the first one." : "";
    return panel.addTextDisplayComponents(text(`There are no projects to show yet.${hint}`));
  }
  const entries = projects.slice(0, LISTED).map(({ name, status, version, about }) => {
    const state = [projectStatuses[status], version].filter(Boolean).join(", ");
    return `**${name}** · ${state}\n${shorten(about.replaceAll("\n", " "), 100)}`;
  });
  if (projects.length > LISTED) entries.push("-# The menu has the others.");
  return panel.addTextDisplayComponents(text(entries.join("\n\n"))).addActionRowComponents(
    row(
      picker(
        "project.pick",
        "Open a project",
        projects.map(({ id, name }) => ({ value: id, label: name })),
      ),
    ),
  );
}

export function projectPanel(
  project: Project,
  view: {
    readonly members: readonly Member[];
    readonly milestones: readonly Milestone[];
    readonly canManage: boolean;
  },
): ContainerBuilder {
  const { id, name, code, about, status, version, announced, archivedAt } = project;
  const open = view.milestones.filter(({ closedAt }) => !closedAt);
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(
      lines(
        `## ${name}`,
        about,
        "",
        facts({ Status: projectStatuses[status], Version: version, "Short code": code }),
        facts({ Links: links(project.links) }),
        facts({ Team: view.members.slice(0, SHOWN_MEMBERS).map(describeMember).join(", ") }),
        open.length > 0 &&
          `**Milestones:**\n${open.slice(0, SHOWN_MILESTONES).map(describeMilestone).join("\n")}`,
        !announced && "-# Only the team can see this project.",
        archivedAt && "-# This project is archived.",
      ),
    ),
  );
  const updates = button(`project.updates:${id}`, "Latest updates", ButtonStyle.Primary);
  if (!view.canManage) return panel.addActionRowComponents(row(updates));

  const visibility = [
    { value: "yes", label: "Everyone can see it" },
    { value: "no", label: "Only the team can see it" },
  ];
  return panel
    .addSeparatorComponents((separator) => separator)
    .addActionRowComponents(
      row(updates, button(`project.edit:${id}`, "Edit"), button(`project.team:${id}`, "Team")),
      row(
        button(`project.channels:${id}`, "Channels"),
        button(`project.milestones:${id}`, "Milestones"),
        archivedAt
          ? button(`project.archive:${id}:no`, "Bring back")
          : button(`project.archive:${id}:yes`, "Archive", ButtonStyle.Danger),
      ),
      row(picker(`project.status:${id}`, "Status", optionsOf(projectStatuses), status)),
      row(picker(`project.visible:${id}`, "Who sees it", visibility, announced ? "yes" : "no")),
    );
}

export function updatesPanel(
  project: Project,
  posts: readonly Omit<Post, "project">[],
  addresses: ReadonlyMap<string, string>,
): ContainerBuilder {
  const entries = posts.map(({ id, kind, title, publishedAt }) => {
    const address = addresses.get(id);
    const name = address ? `[${title}](${address})` : title;
    return `- ${postKinds[kind]}: ${name}${publishedAt ? `, ${ago(publishedAt)}` : ""}`;
  });
  return new ContainerBuilder()
    .addTextDisplayComponents(
      text(`## ${project.name}: latest updates\n${entries.join("\n") || "Nothing yet."}`),
    )
    .addActionRowComponents(back(project));
}

export function channelsPanel(
  project: Project,
  channels: ReadonlyMap<ChannelPurpose, string>,
): ContainerBuilder {
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(`## ${project.name}: channels\nChoose where each kind of message goes. Empty means off.`),
  );
  for (const [purpose, label] of Object.entries(channelPurposes)) {
    const chosen = channels.get(purpose as ChannelPurpose);
    const menu = new ChannelSelectMenuBuilder()
      .setCustomId(`project.channel:${project.id}:${purpose}`)
      .setPlaceholder("Off")
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setMinValues(0);
    if (chosen) menu.setDefaultChannels(chosen);
    panel.addTextDisplayComponents(text(`**${label}**`)).addActionRowComponents(row(menu));
  }
  const pingRole = new RoleSelectMenuBuilder()
    .setCustomId(`project.ping:${project.id}`)
    .setPlaceholder("Nobody")
    .setMinValues(0);
  if (project.pingRoleId) pingRole.setDefaultRoles(project.pingRoleId);
  return panel
    .addTextDisplayComponents(text("**Who gets a ping for devlogs, announcements and releases**"))
    .addActionRowComponents(row(pingRole), back(project));
}

export function teamPanel(project: Project, members: readonly Member[]): ContainerBuilder {
  const entries = members.map(({ userId, role, title }) => {
    return `- <@${userId}>: ${teamRoles[role]}${title ? `, ${title}` : ""}`;
  });
  const leave = new UserSelectMenuBuilder()
    .setCustomId(`project.removeMember:${project.id}`)
    .setPlaceholder("Take someone off the team");
  return new ContainerBuilder()
    .addTextDisplayComponents(
      text(
        lines(
          `## ${project.name}: team`,
          entries.slice(0, 40).join("\n") || "Nobody is on the team yet.",
          "",
          "-# Leads manage the project. Developers handle tasks, reports and updates. Testers give feedback.",
        ),
      ),
    )
    .addActionRowComponents(
      row(leave),
      row(
        button(`project.addMember:${project.id}`, "Add or change someone", ButtonStyle.Primary),
        button(`project.open:${project.id}`, "Back to the project"),
      ),
    );
}

export function milestonesPanel(
  project: Project,
  milestones: readonly Milestone[],
): ContainerBuilder {
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(
      `## ${project.name}: milestones\n${
        milestones.slice(0, 25).map(describeMilestone).join("\n") || "There are none yet."
      }`,
    ),
  );
  if (milestones.length > 0) {
    const options = milestones.map(({ id, title }) => ({ value: id, label: title }));
    panel.addActionRowComponents(
      row(picker(`project.milestone:${project.id}`, "Change a milestone", options)),
    );
  }
  return panel.addActionRowComponents(
    row(
      button(`project.addMilestone:${project.id}`, "Add a milestone", ButtonStyle.Primary),
      button(`project.open:${project.id}`, "Back to the project"),
    ),
  );
}

export function projectForm(project?: Project) {
  return form(
    project ? `project.edit:${project.id}` : "project.create",
    project ? `Edit ${project.name}` : "New project",
    textField("name", "Name", { max: 50, value: project?.name }),
    textField("code", "Short code", {
      max: 6,
      value: project?.code,
      hint: "Goes in front of numbers. FC makes FC-12.",
    }),
    textField("about", "Description", { max: MAX_ABOUT, long: true, value: project?.about }),
    textField("links", "Links", {
      max: MAX_LINKS,
      long: true,
      optional: true,
      value: project?.links,
      hint: "One per line, like this: GitHub https://github.com/...",
    }),
    textField("version", "Current version", { max: 30, optional: true, value: project?.version }),
  );
}

export function memberForm(project: Project) {
  return form(
    `project.member:${project.id}`,
    `Team of ${project.name}`,
    peopleField("who", "Who", 1),
    pickField("role", "Role", optionsOf(teamRoles), "developer"),
    textField("title", "What they do", { max: 50, optional: true, hint: "Such as 3D artist." }),
  );
}

export function milestoneForm(project: Project, milestone?: Milestone) {
  const states = [
    { value: "open", label: "Still working on it" },
    { value: "closed", label: "Reached" },
    ...(milestone ? [{ value: "gone", label: "Delete it. Its tasks stay." }] : []),
  ];
  return form(
    `project.milestone:${project.id}${milestone ? `:${milestone.id}` : ""}`,
    milestone ? "Change a milestone" : "New milestone",
    textField("title", "Title", { max: 80, value: milestone?.title }),
    textField("due", "Due date", {
      max: 10,
      optional: true,
      value: milestone?.dueOn,
      hint: "Year, month and day, like 2027-01-31.",
    }),
    pickField("state", "State", states, milestone?.closedAt ? "closed" : "open"),
  );
}
