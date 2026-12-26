import type { Actor } from "../../../platform/access/actor.ts";
import type { Permission } from "../../../platform/access/permissions.ts";
import type { ProjectDirectory, ProjectName } from "../../../platform/access/projectDirectory.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import type { Transaction } from "../../../platform/database/createDatabase.ts";
import { optionalText, requireCode, requireText } from "../domain/input.ts";
import {
  channelPurposes,
  projectStatuses,
  type ChannelPurpose,
  type ProjectStatus,
} from "../domain/labels.ts";
import { requireLinks } from "../domain/links.ts";
import { matching } from "../domain/matching.ts";
import type { Dependencies } from "./dependencies.ts";

export interface ProjectInput {
  readonly name: string;
  readonly code: string;
  readonly about: string;
  readonly links: string;
  readonly version: string;
}

export type Projects = ReturnType<typeof createProjects>;
export type Project = Awaited<ReturnType<Projects["find"]>>;

interface Settings {
  readonly status: ProjectStatus;
  readonly announced: boolean;
  readonly archivedAt: Date | null;
  readonly pingRoleId: string | null;
}

/** What the audit log keeps of them. */
const settingsOf = ({ status, announced, archivedAt, pingRoleId }: Settings) => ({
  ...{ status, announced, pingRoleId },
  archived: archivedAt !== null,
});

function check(input: ProjectInput) {
  return {
    name: requireText("The name", input.name),
    code: requireCode(input.code),
    about: requireText("The description", input.about),
    links: requireLinks(input.links),
    version: optionalText(input.version),
  };
}

export function createProjects({ client, access, audit }: Dependencies) {
  /**
   * Every project the actor may see, by name, including archived ones. With a permission, only those
   * where the actor has it.
   */
  async function visible(actor: Actor, permission?: Permission) {
    const [projects, decide] = await Promise.all([
      client.orm.core.Project.where({ serverId: actor.serverId })
        .orderBy((project) => project.name.asc())
        .all(),
      access.decider(actor),
    ]);
    const may = (needed: Permission, id: string) => decide(needed, id).allowed;
    return projects
      .filter(({ id, announced }) => announced || may("projects.view", id))
      .filter(({ id }) => !permission || may(permission, id));
  }

  /** The same without archived ones. */
  async function list(actor: Actor, permission?: Permission) {
    return (await visible(actor, permission)).filter(({ archivedAt }) => archivedAt === null);
  }

  /** The projects whose work the actor may see. Refuses people who don't work on any. */
  async function mine(actor: Actor) {
    const found = await list(actor, "projects.view");
    if (found.length === 0) await access.demand(actor, "projects.view");
    return found;
  }

  /** Finds a project by its ID, short code or name. */
  async function find(actor: Actor, reference: string) {
    const wanted = reference.trim().toLowerCase();
    const project = (await visible(actor)).find(({ id, code, name }) =>
      [id, code.toLowerCase(), name.toLowerCase()].includes(wanted),
    );
    if (project) return project;
    throw new Refusal("I can't find that project. Pick one from the list while you type.");
  }

  /** The same, for adding something new to the project. */
  async function findOpen(actor: Actor, reference: string) {
    const project = await find(actor, reference);
    if (project.archivedAt) throw new Refusal(`${project.name} is archived.`);
    return project;
  }

  async function demandUnused(
    tx: Transaction,
    serverId: string,
    { name, code }: { name: string; code: string },
    ownId?: string,
  ) {
    const others = (await tx.orm.core.Project.where({ serverId }).all()).filter(
      ({ id }) => id !== ownId,
    );
    if (others.some((other) => other.name.toLowerCase() === name.toLowerCase())) {
      throw new Refusal(`There already is a project called ${name}.`);
    }
    const holder = others.find((other) => other.code === code);
    if (holder) throw new Refusal(`${holder.name} already uses the short code ${code}.`);
  }

  async function change(
    actor: Actor,
    id: string,
    settings: Partial<Settings>,
    describe: (name: string) => string,
  ): Promise<void> {
    const project = await find(actor, id);
    await access.demand(actor, "projects.manage", project.id);
    await audit.change(actor, async (tx, record) => {
      await tx.orm.core.Project.where({ id: project.id }).updateFirst(settings);
      record({
        action: "project.settings",
        summary: describe(project.name),
        before: settingsOf(project),
        after: settingsOf({ ...project, ...settings }),
      });
    });
  }

  /** Where a project posts what. */
  async function channels(projectId: string): Promise<ReadonlyMap<ChannelPurpose, string>> {
    const chosen = await client.orm.core.ProjectChannel.where({ projectId }).all();
    return new Map(chosen.map(({ purpose, channelId }) => [purpose, channelId]));
  }

  const directory: ProjectDirectory = {
    find,
    search: async (actor, typed) => matching(await list(actor), typed),
    async names(serverId) {
      const projects = await client.orm.core.Project.where({ serverId }).all();
      return new Map(projects.map(({ id, name }) => [id, name]));
    },
  };

  return {
    directory,
    visible,
    list,
    mine,
    find,
    findOpen,
    channels,

    /** The channel for something that has to be posted. Refuses when nobody chose one yet. */
    async requireChannel({ id, name }: ProjectName, purpose: ChannelPurpose): Promise<string> {
      const channelId = (await channels(id)).get(purpose);
      if (channelId) return channelId;
      const what = channelPurposes[purpose].toLowerCase();
      throw new Refusal(
        `${name} has no channel for ${what} yet. Choose one with \`/project channels\`.`,
      );
    },

    async create(actor: Actor, input: ProjectInput) {
      await access.demand(actor, "projects.manage");
      const values = check(input);
      return audit.change(actor, async (tx, record) => {
        await demandUnused(tx, actor.serverId, values);
        const { serverId } = actor;
        const project = await tx.orm.core.Project.create({ serverId, ...values });
        const summary = `created the project ${project.name}`;
        record({ action: "project.create", summary, before: null, after: values });
        return project;
      });
    },

    async edit(actor: Actor, id: string, input: ProjectInput): Promise<void> {
      const project = await find(actor, id);
      await access.demand(actor, "projects.manage", project.id);
      const values = check(input);
      await audit.change(actor, async (tx, record) => {
        await demandUnused(tx, actor.serverId, values, project.id);
        await tx.orm.core.Project.where({ id: project.id }).updateFirst(values);
        const { name, code, about, links, version } = project;
        record({
          action: "project.edit",
          summary: `edited the project ${values.name}`,
          before: { name, code, about, links, version },
          after: values,
        });
      });
    },

    setStatus: (actor: Actor, id: string, status: ProjectStatus) =>
      change(actor, id, { status }, (name) => `moved ${name} to ${projectStatuses[status]}`),

    setAnnounced: (actor: Actor, id: string, announced: boolean) =>
      change(
        actor,
        id,
        { announced },
        (name) => `made ${name} visible to ${announced ? "everyone" : "the team only"}`,
      ),

    setArchived: (actor: Actor, id: string, archived: boolean) =>
      change(actor, id, { archivedAt: archived ? new Date() : null }, (name) =>
        archived ? `archived ${name}` : `brought ${name} back from the archive`,
      ),

    setPingRole: (actor: Actor, id: string, pingRoleId: string | null) =>
      change(actor, id, { pingRoleId }, (name) =>
        pingRoleId
          ? `chose <@&${pingRoleId}> for pings about ${name}`
          : `switched off pings about ${name}`,
      ),

    async setChannel(
      actor: Actor,
      id: string,
      purpose: ChannelPurpose,
      channelId: string | null,
    ): Promise<void> {
      const project = await find(actor, id);
      await access.demand(actor, "projects.manage", project.id);
      const key = { projectId: project.id, purpose };
      await audit.change(actor, async (tx, record) => {
        const existing = tx.orm.core.ProjectChannel.where(key);
        const before = (await existing.first())?.channelId ?? null;
        await existing.deleteAll();
        if (channelId) await tx.orm.core.ProjectChannel.create({ ...key, channelId });
        const what = `${channelPurposes[purpose]} for ${project.name}`;
        record({
          action: "project.channel",
          summary: channelId ? `sent ${what} to <#${channelId}>` : `switched off ${what}`,
          before,
          after: channelId,
        });
      });
    },
  };
}
