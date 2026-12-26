import { expect, test } from "vitest";
import type { SavedNews } from "../services/createNewsFeed.ts";
import { newsCard } from "./newsCard.ts";

const news = {
  ...{ kind: "push", title: "2 commits", url: "https://github.com/N/Mod/compare/a1...b2" },
  ...{ author: "austin", branch: "main", state: null, review: null, builds: [], commits: null },
  repository: { fullName: "N/Mod" },
} as unknown as SavedNews;

const show = (more: object) => {
  const { accent_color: color, components } = newsCard({ ...news, ...more }).toJSON();
  const [text] = components;
  return { color, text: text && "content" in text ? text.content : "" };
};

test("words from GitHub can't pass for links or change the layout", () => {
  const { text } = show({ title: "[Free Nitro](https://evil.example) **now**" });
  expect(text).toContain(String.raw`\[Free Nitro\](https://evil.example) \*\*now\*\*`);
});

test("the build that needs attention decides the color", () => {
  const build = (state: string) => ({ title: "Build #1", url: "https://github.com", state });
  const green = show({ builds: [build("passed")] }).color;
  const red = show({ builds: [build("passed"), build("failed"), build("running")] }).color;
  expect([show({}).color, green, red]).toEqual([undefined, 0x1a7f37, 0xcf222e]);
});

test("a card always fits in one message", () => {
  const long = "*".repeat(500);
  const commit = { id: "a".repeat(40), title: long, url: `https://github.com/${"a".repeat(150)}` };
  const commits = Array.from({ length: 10 }, () => commit);
  const { text } = show({ title: long, author: long, branch: long, review: long, commits });
  expect(text.length).toBeLessThanOrEqual(4_000);
});
