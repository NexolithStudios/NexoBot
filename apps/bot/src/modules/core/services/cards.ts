import { z } from "zod";
import { defineJob } from "../../../platform/jobs/defineJob.ts";

const cardKinds = ["task", "report", "post", "session"] as const;
export type CardKind = (typeof cardKinds)[number];

/** Brings the message about something in line with what is saved. Safe to run at any time. */
export const updateCard = defineJob(
  "core.updateCard",
  z.object({ kind: z.enum(cardKinds), id: z.string() }),
);

/** Deletes the message about something that no longer exists. */
export const removeCard = defineJob("core.removeCard", z.object({ key: z.string() }));

export const cardKey = (kind: CardKind, id: string) => `${kind}:${id}`;

/** Tells people that a task is theirs now. */
export const announceAssignment = defineJob(
  "core.announceAssignment",
  z.object({ taskId: z.string(), userIds: z.array(z.string()) }),
);
