import { App, Octokit } from "octokit";
import type { GithubConfig } from "../../../config/loadConfig.ts";
import type { RepositoryName } from "../domain/news.ts";

export type GitHub = ReturnType<typeof createGitHub>;

/** Falls right away. Jobs are tried again anyway, and people shouldn't have to wait. */
const Impatient = Octokit.defaults({ retry: { enabled: false } });

/** Everything the bot asks GitHub, signed in as the studios's own GitHub App. */
export function createGitHub({ appId, privateKey, webhookSecret }: GithubConfig) {
  const webhooks = { secret: webhookSecret };
  const app = new App({ appId, privateKey, webhooks, Octokit: Impatient });
  const { rest, paginate } = app.octokit;

  return {
    /** The name of the app. Fails when the key or the number is wrong. */
    async appName(): Promise<string> {
      const { data } = await rest.apps.getAuthenticated();
      return data?.name ?? "GitHub App";
    },

    /** The public repositories that the app installed on. */
    async repositories(): Promise<RepositoryName[]> {
      const found: RepositoryName[] = [];
      for await (const { repository } of app.eachRepository.iterator()) {
        const { id, full_name: fullName } = repository;
        if (!repository.private) found.push({ githubId: String(id), fullName });
      }
      return found;
    },

    /** What GitHub sent in the last three days, newest first, a hundred at a time. */
    async *sent() {
      const pages = paginate.iterator(rest.apps.listWebhookDeliveries, { per_page: 100 });
      for await (const { data } of pages) yield data;
    },

    async payloadOf(deliveryId: number | bigint): Promise<unknown> {
      // Very long numbers work here too. Only the types of the library don't say so.
      const { data } = await rest.apps.getWebhookDelivery({ delivery_id: deliveryId as number });
      return data.request.payload;
    },
  };
}
