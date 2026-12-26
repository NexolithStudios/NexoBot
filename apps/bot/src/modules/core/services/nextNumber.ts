import type { Transaction } from "../../../platform/database/createDatabase.ts";

/** Takes the project's next number. Updating the row locks it, so two people never get the same. */
export async function nextNumber(tx: Transaction, projectId: string): Promise<number> {
  const project = await tx.orm.core.Project.where({ id: projectId }).updateFirst(
    ({ lastNumber }, { fns }) => ({
      lastNumber: fns.raw`${lastNumber} + 1`.returns("pg/int4@1"),
    }),
  );
  if (!project) throw new Error(`Project ${projectId} is gone`);
  return project.lastNumber;
}
