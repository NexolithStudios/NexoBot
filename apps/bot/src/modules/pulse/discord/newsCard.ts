import { escapeMarkdown, type ContainerBuilder } from "discord.js";
import { note, shorten } from "../../../platform/discord/panel.ts";
import { facts, lines, link } from "../../core/index.ts";
import { commitList, type NewsState } from "../domain/news.ts";
import type { SavedNews } from "../services/createNewsFeed.ts";

const COLORS: Readonly<Record<NewsState, number>> = {
  running: 0xbf8700,
  passed: 0x1a7f37,
  failed: 0xcf222e,
  stopped: 0x6e7781,
  draft: 0x6e7781,
  open: 0x1a7f37,
  merged: 0x8250df,
  closed: 0xcf222e,
  published: 0x0969da,
};

/** With several builds, the first of these that one of them is in decides the color. */
const URGENCY = ["failed", "running", "stopped", "passed"] as const;

/** Words from GitHub can hold anything. This way they can't pass for links or change the layout. */
export const safe = (words: string) =>
  escapeMarkdown(shorten(words, 100)).replace(/[[\]]/g, (bracket) => `\\${bracket}`);

/** One message per push, build, pull request, issue or release. It changes along with it. */
export function newsCard(news: SavedNews): ContainerBuilder {
  const { repository, title, url, author, branch, state, review, builds } = news;
  const name = repository.fullName.split("/")[1] ?? "";
  const commits = commitList.parse(news.commits ?? []);

  const content = lines(
    `**${safe(name)}** · ${link(safe(title), url)}`,
    ...commits.map(
      (commit) => `- ${link(commit.id.slice(0, 7), commit.url)} ${safe(commit.title)}`,
    ),
    facts({
      Branch: branch && safe(branch),
      By: safe(author),
      State: state,
      Review: review && safe(review),
    }),
    ...builds.map((build) => `-# ${link(safe(build.title), build.url)} ${build.state}`),
  );
  const panel = note(shorten(content, 4_000));
  const mood = state ?? URGENCY.find((wanted) => builds.some((build) => build.state === wanted));
  return mood ? panel.setAccentColor(COLORS[mood]) : panel;
}
