import { expect, test } from "vitest";
import { describeError, hideSecrets } from "./describeError.ts";

test("hides interaction tokens, database passwords and bot tokens", () => {
  expect(hideSecrets("PATCH /webhooks/123/aW50ZXJhY3Rpb24/messages/@original")).toBe(
    "PATCH /webhooks/123/[hidden]/messages/@original",
  );
  expect(hideSecrets("postgres://lithos:hunter2@db:5432/lithos")).toBe(
    "postgres://lithos:[hidden]@db:5432/lithos",
  );
  const botToken = `${"M".repeat(24)}.${"a".repeat(6)}.${"b".repeat(38)}`;
  expect(hideSecrets(`token ${botToken} is wrong`)).toBe("token [hidden] is wrong");
});

test("keeps known fields and drops everything else a library attached", () => {
  const error = Object.assign(new Error("Missing Access"), {
    code: 50001,
    status: 403,
    requestBody: { json: { content: "private" } },
  });
  const details = describeError(error);

  expect(details).toMatchObject({ type: "Error", message: "Missing Access", code: 50001 });
  expect(JSON.stringify(details)).not.toContain("private");
});

test("follows causes, even when they go in a circle", () => {
  const error = new Error("outer");
  error.cause = new Error("inner", { cause: error });
  expect(describeError(error)).toMatchObject({ message: "outer", cause: { message: "inner" } });
});
