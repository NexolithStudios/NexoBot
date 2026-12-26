/** What people are in the studio. Everyone else is a community member. */
export const studioRoles = {
  owner: "Owner",
  administrator: "Administrator",
  developer: "Developer",
  moderator: "Moderator",
  tester: "Tester",
} as const;

export type StudioRole = keyof typeof studioRoles;
