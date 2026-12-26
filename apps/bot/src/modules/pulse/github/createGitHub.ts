import { App, Octokit } from "octokit";
import type { GithubConfig } from "../../../config/loadConfig.ts";

export type GitHub = ReturnType<typeof createGitHub>;

/** Falls right away. Jobs are tried again anyway, and people shouldn't have to wait. */
const Impatient = Octokit.defaults({ retry: { enabled: false } });

/** Everything the bot asks GitHub, signed in as the studios's own GitHub App. */
export function createGitHub({ appId, privateKey, webhookSecret }: GithubConfig) {
  const webhooks = { secret: webhookSecret };
  const app = new App({ appId, privateKey, webhooks, Octokit: Impatient });
  const { rest } = app.octokit;

  return {
    /** The name of the app. Fails when the key or the number is wrong. */
    async appName(): Promise<string> {
      const { data } = await rest.apps.getAuthenticated();
      return data?.name ?? "GitHub App";
    },
  };
}
