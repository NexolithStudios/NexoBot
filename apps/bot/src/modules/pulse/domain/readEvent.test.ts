import { expect, test } from "vitest";
import { readEvent } from "./readEvent.ts";

const repository = { id: 7, full_name: "N/Mod", private: false, default_branch: "main" };
const user = { login: "grace" };
const push = {
  ...{ repository, ref: "refs/heads/main", after: "b2", pusher: { name: "austin" } },
  ...{ compare: "https://github.com", head_commit: { timestamp: "2026-12-26T12:00:00-05:00" } },
  commits: [
    { id: "a1", url: "https://github.com/1", message: "Add a boss\n\nHe is big." },
    { id: "b2", url: "https://github.com/2", message: "Fix the boss" },
  ],
};

test("a push names its branch and commits", () => {
  expect(readEvent("push", push)).toMatchObject({
    onMain: true,
    repository: { githubId: "7", fullName: "N/Mod" },
    news: {
      ...{ kind: "push", key: "main:b2", title: "2 commits", author: "austin", branch: "main" },
      happenedAt: new Date("2026-12-26T17:00:00Z"),
      commits: [{ title: "Add a boss" }, { title: "Fix the boss" }],
    },
  });
  const other = readEvent("push", { ...push, ref: "refs/heads/feature/pets" });
  expect(other).toMatchObject({ onMain: false, news: { branch: "feature/pets" } });
});

test("tags, deleted branches and private repositories are no news", () => {
  expect(readEvent("push", { ...push, ref: "refs/tags/v1" })).toBeUndefined();
  expect(readEvent("push", { ...push, head_commit: null, commits: [] })).toBeUndefined();
  const secret = { ...repository, private: true };
  expect(readEvent("push", { ...push, repository: secret })).toBeUndefined();
  expect(readEvent("star", { repository })).toBeUndefined();
});

test("a build says how it went", () => {
  const run = {
    ...{ id: 5, name: "Build", run_number: 12, html_url: "https://github.com/run", actor: user },
    ...{ head_branch: "main", head_sha: "b2", updated_at: "2026-12-26T17:01:00Z" },
  };
  const stateOf = (conclusion: string | null) =>
    readEvent("workflow_run", { repository, workflow_run: { ...run, conclusion } })?.news.state;
  expect(["success", "failure", "timed_out"].map(stateOf)).toEqual(["passed", "failed", "failed"]);
  expect([null, "cancelled"].map(stateOf)).toEqual(["running", "stopped"]);
});
