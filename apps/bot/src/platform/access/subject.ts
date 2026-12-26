import type { Override } from "./decide.ts";

/** The member or role that an exception is about. */
export type Subject = Pick<Override, "subjectType" | "subjectId">;

/** Discord shows this as the name of the member or role. */
export function mention({ subjectType, subjectId }: Subject): string {
  return subjectType === "role" ? `<@&${subjectId}>` : `<@${subjectId}>`;
}
