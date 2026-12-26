import type { Actor } from "./actor.ts";

export interface ProjectName {
  readonly id: string;
  readonly name: string;
}

/** What the platform needs to know about projects. The module that owns them provides this. */
export interface ProjectDirectory {
  /** Finds one by its ID, code or name. Throws a Refusal when there is none. */
  find(actor: Actor, reference: string): Promise<ProjectName>;
  /** Those that match what someone typed so far. */
  search(actor: Actor, typed: string): Promise<readonly ProjectName[]>;
  /** The names of all projects in a server, by ID. */
  names(serverId: string): Promise<ReadonlyMap<string, string>>;
}
