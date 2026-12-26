import { z } from "zod";
import type { BuildState, News } from "./news.ts";

const SHOWN_COMMITS = 10;

const text = z.string();
const time = z.coerce.date();
/** Empty when the account doesn't exist anymore. */
const person = z
  .object({ login: text })
  .nullish()
  .transform((found) => found?.login ?? "someone");

const push = z
  .object({
    ref: text,
    after: text,
    compare: text,
    pusher: z.object({ name: text }),
    head_commit: z.object({ timestamp: time }).nullable(),
    commits: z.array(z.object({ id: text, message: text, url: text })),
  })
  .transform(({ ref, after, compare, pusher, head_commit, commits }): News | undefined => {
    const branch = /^refs\/heads\/(.+)$/.exec(ref)?.[1];
    // Tags, and branches that were only created or deleted, bring no commits.
    if (!branch || !head_commit || commits.length === 0) return undefined;
    return {
      kind: "push",
      key: `${branch}:${after}`,
      title: commits.length === 1 ? "1 commit" : `${commits.length} commits`,
      url: compare,
      author: pusher.name,
      happenedAt: head_commit.timestamp,
      branch,
      commit: after,
      commits: commits
        .slice(-SHOWN_COMMITS)
        .map(({ id, message, url }) => ({ id, url, title: message.split("\n")[0] ?? "" })),
    };
  });

/** How GitHub says that a build didn't fail. */
const CONCLUSIONS: Readonly<Record<string, BuildState>> = {
  success: "passed",
  neutral: "passed",
  cancelled: "stopped",
  skipped: "stopped",
  stale: "stopped",
  action_required: "stopped",
};

const build = z
  .object({
    workflow_run: z.object({
      id: z.number(),
      name: text.nullish(),
      run_number: z.number(),
      html_url: text,
      head_branch: text.nullable(),
      head_sha: text,
      conclusion: text.nullable(),
      updated_at: time,
      actor: person,
    }),
  })
  .transform(({ workflow_run: run }): News => ({
    kind: "build",
    key: String(run.id),
    title: `${run.name ?? "Build"} #${run.run_number}`,
    url: run.html_url,
    author: run.actor,
    happenedAt: run.updated_at,
    state: run.conclusion === null ? "running" : (CONCLUSIONS[run.conclusion] ?? "failed"),
    branch: run.head_branch,
    commit: run.head_sha,
  }));

/** Turns each event that can bring news into news. */
const readers = new Map<string, z.ZodType<News | undefined>>([
  ["push", push],
  ["workflow_run", build],
]);

const source = z.object({
  repository: z.object({
    id: z.number(),
    full_name: text,
    private: z.boolean(),
    default_branch: text,
  }),
});

export const bringsNews = (event: string) => readers.has(event);

/** Puts an event in our own words. Nothing comes back when it isn't news, or has to stay private. */
export function readEvent(event: string, payload: unknown) {
  const news = readers.get(event)?.parse(payload);
  if (!news) return undefined;
  const { repository } = source.parse(payload);
  if (repository.private) return undefined;
  return {
    news,
    repository: { githubId: String(repository.id), fullName: repository.full_name },
    onMain: news.kind === "push" && news.branch === repository.default_branch,
  };
}
