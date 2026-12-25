import type { z } from "zod";

/** Names a kind of job and describes what it carries. */
export interface JobType<Payload> {
  readonly kind: string;
  readonly payload: z.ZodType<Payload>;
}

export function defineJob<Payload>(kind: string, payload: z.ZodType<Payload>): JobType<Payload> {
  return { kind, payload };
}
