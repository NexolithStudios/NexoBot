import type { GithubConfig } from "../../config/loadConfig.ts";
import type { Logger } from "../../platform/logging/createLogger.ts";
import type { Core, CoreOptions } from "../core/index.ts";
import { createGitHub } from "./github/createGitHub.ts";

/** The same building blocks as Core, and Core itself. */
export interface PulseOptions extends CoreOptions {
  readonly core: Core;
  readonly logger: Logger;
}

/** Everything about GitHub: which repositories count, and what happens in them. */
export function createPulse(config: GithubConfig, options: PulseOptions) {
  const { logger } = options;
  const github = createGitHub(config);

  return {
    /** Check the key, so nobody has to wait for a push to find out. */
    async start(): Promise<void> {
      try {
        logger.info({ app: await github.appName() }, "connected to GitHub");
      } catch (error) {
        logger.error({ err: error }, "could not reach GitHub");
      }
    },
  };
}
