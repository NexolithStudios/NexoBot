import { z } from "zod";
import type { DatabaseClient } from "../../../platform/database/createDatabase.ts";
import type { JobQueue } from "../../../platform/jobs/createJobQueue.ts";
import { defineJob } from "../../../platform/jobs/defineJob.ts";
import type { News, NewsKind, RepositoryName } from "../domain/news.ts";

/** Posts news in Discord, or brings its message up to date. */
export const postNews = defineJob("pulse.postNews", z.object({ id: z.string() }));

export type NewsFeed = ReturnType<typeof createNewsFeed>;
export type SavedNews = NonNullable<Awaited<ReturnType<NewsFeed["load"]>>>;

/** The same news in the same repository is one row, however many events it brings. */
const ONE_ROW = { onConflict: "skip", conflictOn: ["repositoryId", "kind", "key"] } as const;

export function createNewsFeed(client: DatabaseClient, queue: JobQueue) {
  return {
    /** Saves news for every project that uses the repository. */
    async save({ githubId, fullName }: RepositoryName, news: News): Promise<void> {
      const { kind, key, commit, branch, happenedAt } = news;
      const linked = await client.orm.pulse.Repository.where({ githubId }).all();
      for (const { id: repositoryId } of linked) {
        await client.transaction(async (tx) => {
          const { Repository, News: table } = tx.orm.pulse;
          await Repository.where({ id: repositoryId }).updateFirst({ fullName });
          await table.createAndCount([{ repositoryId, ...news }], ONE_ROW);
          const known = await table.where({ repositoryId, kind, key }).forUpdate().first();
          // GitHub doesn't promise any order. Older news never replaces newer news.
          if (!known || known.happenedAt > happenedAt) return;
          await table.where({ id: known.id }).updateFirst(news);
          await queue.enqueue(tx, postNews, { id: known.id });

          // The message about a push also says how its build is doing.
          if (kind !== "build" || !commit || !branch) return;
          const push = await table.first({ repositoryId, kind: "push", commit, branch });
          if (push) await queue.enqueue(tx, postNews, { id: push.id });
        });
      }
    },

    /** One piece of news, with everything that its message shows, and where that goes. */
    async load(id: string) {
      const table = client.orm.pulse.News;
      const found = await table
        .where({ id })
        .include("repository", (repository) => repository.include("feeds").include("project"))
        .first();
      if (!found?.repository) return undefined;
      const { repositoryId, kind, commit, branch, repository } = found;
      const feeds = repository.project.archivedAt ? [] : repository.feeds;
      const channelOf = (wanted: NewsKind) =>
        feeds.find((feed) => feed.kind === wanted)?.channelId ?? null;

      // A push and its builds are about the same commit on the same branch.
      const related = commit
        ? await table
            .where({ repositoryId, commit, branch })
            .orderBy((other) => other.key.asc())
            .all()
        : [];
      const builds = kind === "push" ? related.filter((other) => other.kind === "build") : [];
      // One push makes one message, so a build that the push already shows gets none of its own.
      const isShown =
        kind === "build" && channelOf("push") && related.some((other) => other.kind === "push");
      return { ...found, repository, builds, channelId: isShown ? null : channelOf(kind) };
    },
  };
}
