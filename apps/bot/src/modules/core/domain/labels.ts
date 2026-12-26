/** Everything that can be chosen in Core, with the words that people see. */
export const projectStatuses = {
  planning: "Planning",
  development: "In development",
  testing: "In testing",
  released: "Released",
  paused: "On hold",
} as const;

export const channelPurposes = {
  reports: "Bug reports",
  suggestions: "Suggestions",
  tasks: "Tasks, for the team",
  testing: "Test sessions",
  devlogs: "Devlogs",
  announcements: "Announcements",
  releases: "Releases",
} as const;

export const taskStatuses = {
  todo: "To do",
  doing: "In progress",
  done: "Done",
  dropped: "Dropped",
} as const;

export const taskPriorities = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
} as const;

export const severities = {
  crash: "Crash or lost progress",
  major: "Major",
  minor: "Minor",
  cosmetic: "Only looks wrong",
} as const;

export const postKinds = {
  devlog: "Devlog",
  announcement: "Announcement",
  release: "Release",
} as const;

export type ProjectStatus = keyof typeof projectStatuses;
export type ChannelPurpose = keyof typeof channelPurposes;
export type TaskStatus = keyof typeof taskStatuses;
export type TaskPriority = keyof typeof taskPriorities;
export type Severity = keyof typeof severities;
export type PostKind = keyof typeof postKinds;
export type ReportKind = "bug" | "idea";
export type ReportStatus = "new" | "accepted" | "done" | "duplicate" | "declined";

/** Turns a list of labels into the entries of a menu. */
export function optionsOf(labels: Readonly<Record<string, string>>) {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}
