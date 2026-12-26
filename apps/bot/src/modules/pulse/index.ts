import { z } from "zod";
import type { GithubConfig } from "../../config/loadConfig.ts";
import { defineJob } from "../../platform/jobs/defineJob.ts";
import type { Logger } from "../../platform/logging/createLogger.ts";
import type { Core, CoreOptions } from "../core/index.ts";
import { createGitHub } from "./github/createGitHub.ts";
import { createRepoFeature } from "./discord/createRepoFeature.ts";
import { createRepositories } from "./services/createRepositories.ts";
import { newsCard } from "./discord/newsCard.ts";
import { readEvent } from "./domain/readEvent.ts";
import { createNewsFeed, postNews } from "./services/createNewsFeed.ts";
import { createDeliveries, readDelivery } from "./services/createDeliveries.ts";

const CATCH_UP_MS = 5 * 60_000;
const catchUp = defineJob("pulse.catchUp", z.object({}));

/** The same building blocks as Core, and Core itself. */
export interface PulseOptions extends CoreOptions {
  readonly core: Core;
  readonly logger: Logger;
}

/** Everything about GitHub: which repositories count, and what happens in them. */
export function createPulse(config: GithubConfig, options: PulseOptions) {
  const { client, queue, worker, publisher, core, logger } = options;
  const github = createGitHub(config);
  const repositories = createRepositories(options, core, github);
  const newsFeed = createNewsFeed(client, queue);
  const deliveries = createDeliveries(client, queue, github);

  worker.handle(readDelivery, async ({ event, payload }) => {
    const found = readEvent(event, payload);
    if (found) await newsFeed.save(found.repository, found.news);
  });

  worker.handle(postNews, async ({ id }, job) => {
    const load = async () => {
      const news = await newsFeed.load(id);
      return news && { channelId: news.channelId, panel: newsCard(news) };
    };
    await publisher.show(`news:${id}`, load, job.id);
  });

  worker.handle(catchUp, () => deliveries.catchUp());
  worker.every(CATCH_UP_MS, catchUp, {});

  return {
    features: [createRepoFeature(core.projects, repositories, github)],

    /** Check the key, so nobody has to wait for a push to find out. */
    async start(): Promise<void> {
      try {
        logger.info({ app: await github.appName() }, "connected to GitHub");
        await deliveries.catchUp();
      } catch (error) {
        logger.error({ err: error }, "could not reach GitHub");
      }
    },
  };
}
