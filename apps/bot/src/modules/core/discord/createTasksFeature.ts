import {
  ApplicationCommandType,
  ContextMenuCommandBuilder,
  InteractionContextType,
  PermissionFlagsBits,
  type ModalSubmitInteraction,
} from "discord.js";
import type { Actor } from "../../../platform/access/actor.ts";
import type { Access } from "../../../platform/access/createAccess.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import { actorOf } from "../../../platform/discord/actorOf.ts";
import { answer, save } from "../../../platform/discord/answer.ts";
import type { Component, Feature, Form } from "../../../platform/discord/feature.ts";
import { optionalDay } from "../domain/input.ts";
import type { TaskPriority, TaskStatus } from "../domain/labels.ts";
import type { Milestones } from "../services/createMilestones.ts";
import type { Projects } from "../services/createProjects.ts";
import type { TaskInput, Tasks } from "../services/createTasks.ts";
import { messageAddress, messageLink } from "./messageAddress.ts";
import {
  choice,
  command,
  optionalProjectOption,
  projectOption,
  suggestProjects,
} from "./options.ts";
import * as panels from "./taskPanels.ts";

interface Services {
  readonly access: Access;
  readonly projects: Projects;
  readonly milestones: Milestones;
  readonly tasks: Tasks;
}

/** Custom IDs can't hold an empty part, so this stands for "every project". */
const ALL = "all";

function readTask({ fields }: ModalSubmitInteraction<"cached">, dueOn: string): TaskInput {
  const has = (id: string) => fields.fields.has(id);
  return {
    title: fields.getTextInputValue("title"),
    details: fields.getTextInputValue("details"),
    priority: (fields.getStringSelectValues("priority")[0] ?? "normal") as TaskPriority,
    milestoneId: has("milestone") ? (fields.getStringSelectValues("milestone")[0] ?? null) : null,
    dueOn,
  };
}

const readPeople = ({ fields }: ModalSubmitInteraction<"cached">) => [
  ...(fields.getSelectedUsers("people")?.keys() ?? []),
];

export function createTasksFeature(services: Services): Feature {
  const { access, projects, milestones, tasks } = services;

  const card = async (actor: Actor, id: string) => panels.taskCard(await tasks.find(actor, id));

  async function list(actor: Actor, scope: string, whose: string, page: number) {
    const project = scope === ALL ? undefined : await projects.find(actor, scope);
    const mine = whose === "mine";
    const open = await tasks.open(actor, {
      projectId: project?.id,
      ...(mine ? { userId: actor.userId } : {}),
    });
    return panels.taskList(open, {
      title: `${mine ? "Your open tasks" : "Open tasks"}${project ? `: ${project.name}` : ""}`,
      page,
      pageId: (next) => `task.page:${scope}:${whose}:${next}`,
    });
  }

  /** A button on a card. It changes the task and draws the card again. */
  const moves = (
    id: string,
    change: (actor: Actor, taskId: string, extra: string) => Promise<unknown>,
  ): Component => ({
    id,
    async execute(interaction, taskId = "", extra = "") {
      const actor = actorOf(interaction.member);
      await save(
        interaction,
        () => change(actor, taskId, extra),
        () => card(actor, taskId),
      );
    },
  });

  const components: Component[] = [
    moves("task.take", (actor, id) => tasks.take(actor, id)),
    moves("task.move", (actor, id, status) => tasks.setStatus(actor, id, status as TaskStatus)),
    {
      id: "task.open",
      async execute(interaction) {
        const [id = ""] = interaction.isStringSelectMenu() ? interaction.values : [];
        await answer(interaction, () => card(actorOf(interaction.member), id));
      },
    },
    {
      id: "task.page",
      async execute(interaction, scope = ALL, whose = "", page = "0") {
        const actor = actorOf(interaction.member);
        await answer(interaction, () => list(actor, scope, whose, Number(page)));
      },
    },
    {
      id: "task.edit",
      async execute(interaction, id = "") {
        const actor = actorOf(interaction.member);
        const task = await tasks.find(actor, id);
        await access.demand(actor, "tasks.manage", task.projectId);
        const goals = await milestones.list(task.projectId);
        await interaction.showModal(panels.editTaskForm(task, goals));
      },
    },
    {
      id: "task.assign",
      async execute(interaction, id = "") {
        const actor = actorOf(interaction.member);
        const task = await tasks.find(actor, id);
        await access.demand(actor, "tasks.manage", task.projectId);
        await interaction.showModal(panels.assignForm(task));
      },
    },
  ];

  const forms: Form[] = [
    {
      id: "task.create",
      async execute(interaction, projectId = "", dueOn = "") {
        const actor = actorOf(interaction.member);
        await answer(interaction, async () => {
          const input = readTask(interaction, dueOn);
          return card(actor, await tasks.create(actor, projectId, input, readPeople(interaction)));
        });
      },
    },
    {
      id: "task.fromMessage",
      async execute(interaction, channelId = "", messageId = "") {
        const actor = actorOf(interaction.member);
        await answer(interaction, async () => {
          const [projectId = ""] = interaction.fields.getStringSelectValues("project");
          const input = readTask(interaction, "");
          const source = `From ${messageLink(actor.serverId, channelId, messageId)}`;
          const details = [input.details, source].filter(Boolean).join("\n\n");
          const people = readPeople(interaction);
          return card(actor, await tasks.create(actor, projectId, { ...input, details }, people));
        });
      },
    },
    {
      id: "task.edit",
      async execute(interaction, id = "") {
        const actor = actorOf(interaction.member);
        const input = readTask(interaction, interaction.fields.getTextInputValue("due"));
        await save(
          interaction,
          () => tasks.edit(actor, id, input),
          () => card(actor, id),
        );
      },
    },
    {
      id: "task.assign",
      async execute(interaction, id = "") {
        const actor = actorOf(interaction.member);
        await save(
          interaction,
          () => tasks.assignTo(actor, id, readPeople(interaction)),
          () => card(actor, id),
        );
      },
    },
  ];

  const data = command("task", "team", "Keep track of the work")
    .addSubcommand((sub) =>
      sub
        .setName("create")
        .setDescription("Add a task")
        .addStringOption(projectOption)
        .addStringOption((option) =>
          option
            .setName("due")
            .setDescription("When it should be done, like 2027-01-31")
            .setMaxLength(10),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("list")
        .setDescription("See the open tasks")
        .addStringOption(optionalProjectOption)
        .addBooleanOption((option) =>
          option.setName("mine").setDescription("Only the ones assigned to you"),
        ),
    );
  const single = {
    view: "Open one task",
    assign: "Give a task to someone",
    close: "Finish a task, or drop it",
  };
  for (const [name, description] of Object.entries(single)) {
    data.addSubcommand((sub) => {
      sub
        .setName(name)
        .setDescription(description)
        .addStringOption((option) =>
          option
            .setName("task")
            .setDescription("Its key, like FC-12")
            .setRequired(true)
            .setAutocomplete(true),
        );
      if (name === "assign") {
        sub.addUserOption((option) =>
          option.setName("member").setDescription("Who does it").setRequired(true),
        );
      }
      if (name === "close") {
        sub.addStringOption((option) =>
          option
            .setName("as")
            .setDescription("Done, unless you say otherwise")
            .addChoices({ name: "Done", value: "done" }, { name: "Dropped", value: "dropped" }),
        );
      }
      return sub;
    });
  }

  return {
    commands: [
      {
        data,

        async autocomplete(interaction) {
          const { name, value } = interaction.options.getFocused(true);
          if (name === "project") {
            const creating = interaction.options.getSubcommand() === "create";
            const permission = creating ? "tasks.manage" : "projects.view";
            return suggestProjects(projects, interaction, permission);
          }
          const wanted = value.trim().toLowerCase();
          return (await tasks.open(actorOf(interaction.member), {}))
            .map((task) => choice(`${panels.taskKey(task)} ${task.title}`, task.id))
            .filter((task) => task.name.toLowerCase().includes(wanted));
        },

        async execute(interaction) {
          const actor = actorOf(interaction.member);
          const { options } = interaction;
          switch (options.getSubcommand()) {
            case "create": {
              const due = optionalDay(options.getString("due") ?? "") ?? "";
              const project = await projects.findOpen(actor, options.getString("project", true));
              await access.demand(actor, "tasks.manage", project.id);
              const goals = await milestones.list(project.id);
              await interaction.showModal(panels.newTaskForm(project, goals, due));
              return;
            }
            case "list": {
              const scope = options.getString("project");
              const whose = options.getBoolean("mine") ? "mine" : "everyone";
              await answer(interaction, async () => {
                const project = scope ? await projects.find(actor, scope) : undefined;
                return list(actor, project?.id ?? ALL, whose, 0);
              });
              return;
            }
            case "view":
              await answer(interaction, () => card(actor, options.getString("task", true)));
              return;
            case "assign":
              await answer(interaction, async () => {
                const { id: userId } = options.getUser("member", true);
                return card(
                  actor,
                  await tasks.assign(actor, options.getString("task", true), userId),
                );
              });
              return;
            case "close":
              await answer(interaction, async () => {
                const { id } = await tasks.find(actor, options.getString("task", true));
                await tasks.setStatus(
                  actor,
                  id,
                  options.getString("as") === "dropped" ? "dropped" : "done",
                );
                return card(actor, id);
              });
              return;
          }
        },
      },
    ],

    messageCommands: [
      {
        data: new ContextMenuCommandBuilder()
          .setName("Create task")
          .setType(ApplicationCommandType.Message)
          .setContexts(InteractionContextType.Guild)
          .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
        async execute(interaction) {
          const actor = actorOf(interaction.member);
          const possible = await projects.list(actor, "tasks.manage");
          if (possible.length === 0) throw new Refusal("There is no project you can add tasks to.");
          const { targetMessage } = interaction;
          const address = messageAddress(targetMessage);
          const message = { address, content: targetMessage.content };
          await interaction.showModal(panels.taskFromMessageForm(possible, message));
        },
      },
    ],
    components,
    forms,
  };
}
