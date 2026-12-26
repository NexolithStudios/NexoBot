interface Named {
  readonly name: string;
  readonly code: string;
}

/** The projects whose name or short code contains what someone typed so far. */
export function matching<Project extends Named>(
  projects: readonly Project[],
  typed: string,
): Project[] {
  const wanted = typed.trim().toLowerCase();
  return projects.filter(({ name, code }) => `${code} ${name}`.toLowerCase().includes(wanted));
}
