import { ButtonStyle, ContainerBuilder } from "discord.js";
import { form, textField } from "../../../platform/discord/form.ts";
import { button, row, text } from "../../../platform/discord/panel.ts";
import { postKinds, type PostKind } from "../domain/labels.ts";
import { MAX_BODY, type Post } from "../services/createPosts.ts";
import type { Project } from "../services/createProjects.ts";
import { ago } from "./format.ts";

/** What everyone sees once it is published. */
export function publicPost(post: Post, pingRoleId: string | null = null): ContainerBuilder {
  const { title, body, image, kind, project, authorId } = post;
  const panel = new ContainerBuilder();
  if (pingRoleId) panel.addTextDisplayComponents(text(`<@&${pingRoleId}>`));
  panel.addTextDisplayComponents(text(`## ${title}\n${body}`));
  if (image) {
    panel.addMediaGalleryComponents((gallery) => gallery.addItems((item) => item.setURL(image)));
  }
  return panel.addTextDisplayComponents(
    text(`-# ${postKinds[kind]} of ${project.name} by <@${authorId}>`),
  );
}

/** The same post as its author sees it, with what they can do. */
export function postPanel(post: Post): ContainerBuilder {
  const { id, kind, publishedAt } = post;
  const state = publishedAt
    ? `Published ${ago(publishedAt)}. An edit changes the message in the channel.`
    : "This is a draft. Only the team sees it until you publish it.";
  const buttons = [
    ...(publishedAt ? [] : [button(`post.publish:${id}`, "Publish", ButtonStyle.Success)]),
    button(`post.edit:${id}`, "Edit"),
    ...(kind === "release" && !publishedAt
      ? [button(`post.refresh:${id}`, "Add newly finished work")]
      : []),
    button(`post.askDelete:${id}`, "Delete", ButtonStyle.Danger),
  ];
  return publicPost(post)
    .addSeparatorComponents((separator) => separator)
    .addTextDisplayComponents(text(`-# ${state}`))
    .addActionRowComponents(row(...buttons));
}

interface Written {
  readonly title?: string;
  readonly body?: string;
  readonly image?: string | null;
}

function fields(written: Written = {}) {
  return [
    textField("title", "Title", { max: 100, value: written.title }),
    textField("body", "Text", { max: MAX_BODY, long: true, value: written.body }),
    textField("image", "Link to an image", { max: 400, optional: true, value: written.image }),
  ];
}

export const newPostForm = (project: Project, kind: PostKind) =>
  form(`post.write:${project.id}:${kind}`, `${postKinds[kind]} for ${project.name}`, ...fields());

export const editPostForm = (post: Post) =>
  form(`post.edit:${post.id}`, `Edit ${post.title}`, ...fields(post));
