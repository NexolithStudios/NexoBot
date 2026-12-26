import { z } from "zod";

export const newsKinds = {
  push: "Commits",
  build: "Builds",
  pull: "Pull requests",
  issue: "Issues",
  release: "Releases",
} as const;

export type NewsKind = keyof typeof newsKinds;
export type BuildState = "running" | "passed" | "failed" | "stopped";
export type NewsState = BuildState | "draft" | "open" | "merged" | "closed" | "published";

/** A repository on GitHub. Its number stays the same when it gets another name. */
export interface RepositoryName {
  readonly githubId: string;
  readonly fullName: string;
}

/** The latest commits of a push, as they are saved. */
export const commitList = z.array(z.object({ id: z.string(), title: z.string(), url: z.string() }));

/** One thing that happened on GitHub, the way it is now. */
export interface News {
  readonly kind: NewsKind;
  /** Tells two of the same kind apart. Later news about the same thing has the same key. */
  readonly key: string;
  readonly title: string;
  readonly url: string;
  readonly author: string;
  readonly happenedAt: Date;
  readonly state?: NewsState;
  readonly branch?: string | null;
  /** The commit that a push or a build is about. */
  readonly commit?: string;
  readonly commits?: z.infer<typeof commitList>;
  /** What a reviewer said about a pull request. */
  readonly review?: string;
}
