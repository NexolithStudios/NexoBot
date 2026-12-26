/** Tasks and reports of a project share one row of numbers, so FC-12 is only ever one thing. */
export function itemKey(project: { readonly code: string }, number: number): string {
  return `${project.code}-${number}`;
}

export function readItemKey(text: string): { code: string; number: number } | undefined {
  const [, code, number] = /^\s*([a-z][a-z0-9]*)-(\d{1,9})\s*$/i.exec(text) ?? [];
  return code && number ? { code: code.toUpperCase(), number: Number(number) } : undefined;
}
