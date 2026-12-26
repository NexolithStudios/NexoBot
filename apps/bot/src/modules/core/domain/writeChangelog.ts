export interface FinishedWork {
  readonly title: string;
  readonly kind: "task" | "bug" | "idea";
}

const HEADINGS = { task: "New and improved", idea: "Suggested by you", bug: "Fixed" } as const;

function writeSections(work: readonly FinishedWork[]): string[] {
  return (["task", "idea", "bug"] as const).flatMap((kind) => {
    const lines = work.filter((item) => item.kind === kind).map(({ title }) => `- ${title}`);
    return lines.length > 0 ? [`### ${HEADINGS[kind]}\n${lines.join("\n")}`] : [];
  });
}

/**
 * A first version of the release notes, at most `room` characters long. Someone always reads and
 * edits it before it goes out. Empty when not even a hint at the work fits.
 */
export function writeChangelog(work: readonly FinishedWork[], room: number): string {
  for (let shown = work.length; shown >= 0; shown -= 1) {
    const hidden = work.length - shown;
    const more = hidden > 0 ? [`And ${hidden} more.`] : [];
    const text = [...writeSections(work.slice(0, shown)), ...more].join("\n\n");
    if (text.length <= room) return text;
  }
  return "";
}
