/** What people are on the team of one project. */
export const teamRoles = {
  lead: "Lead",
  developer: "Developer",
  tester: "Tester",
} as const;

export type TeamRole = keyof typeof teamRoles;
