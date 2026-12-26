# Lithos

The Discord bot that runs Nexolith Studios. One application, four modules on a shared platform:

| Module   | Looks after                               | Status  |
| -------- | ----------------------------------------- | ------- |
| Core     | Projects, tasks, reports, releases        | Planned |
| Pulse    | GitHub activity, builds, version tracking | Planned |
| Nexus    | XP, achievements, quests                  | Planned |
| Sentinel | Moderation, raid and spam protection      | Planned |

The platform is in place: configuration, logging, database, job queue, health checks, permissions, an
audit log, and the commands `/about`, `/settings` and `/permissions`.

## Getting started

You need a Discord application and a private test server.

1. In the [Developer Portal](https://discord.com/developers/applications), create an application.
   Under **Bot**, reset the token and copy it. No privileged intents are needed yet.
2. Under **Installation**, add the scopes `bot` and `applications.commands` to the server install,
   then open the install link and pick your test server.
3. Add two Codespaces secrets for this repository: `DISCORD_TOKEN`, and `DISCORD_DEV_SERVER_ID` with
   the ID of your test server. Outside Codespaces, copy `apps/bot/.env.example` to `apps/bot/.env`.
4. Open the repository in a Codespace. It installs everything, starts PostgreSQL and creates the
   tables.
5. Run `pnpm dev`, then use `/about` in your test server.

Use a separate Discord application for the live bot, so testing never touches it. Without
`DISCORD_DEV_SERVER_ID`, commands are registered in every server the bot is in.

## Who may do what

`/settings` chooses which Discord roles count as Owner, Administrator, Developer, Moderator or Tester.
`/permissions` makes exceptions. The first of these rules that gives an answer wins:

1. Owners can do everything. The person who owns the Discord server is always one.
2. An exception for the member.
3. An exception for one of the member's roles. When roles disagree, the one that denies wins.
4. What the member's studio role can do. The list is in `src/platform/access/permissions.ts`.
5. Otherwise, the answer is no.

The bot checks this on every action. Every change is saved in an audit log that the database refuses
to change, and posted in the staff log channel if you choose one.

Discord shows `/settings` and `/permissions` only to people with its Manage Server permission. You can
change that in Server Settings, under Integrations. It decides who sees a command, not who may use it.

## Commands

| Command           | What it does                                                 |
| ----------------- | ------------------------------------------------------------ |
| `pnpm dev`        | Runs the bot, restarts it on changes, prints readable logs   |
| `pnpm start`      | Runs the bot as in production, with one JSON object per line |
| `pnpm check`      | Types, lint, formatting and module boundaries                |
| `pnpm test`       | All tests. Needs PostgreSQL, and empties `lithos_test`       |
| `pnpm test:unit`  | Only the tests that need no database                         |
| `pnpm format`     | Formats every file                                           |
| `pnpm db:plan`    | Writes a migration for your change to the database contract  |
| `pnpm db:migrate` | Applies migrations that haven't run yet                      |

## Changing the database

1. Edit the files in `apps/bot/prisma/contract`.
2. Run `pnpm db:plan --name what-changed` and read the SQL it prints.
3. Run `pnpm db:migrate`.
4. Commit the contract, the migration and the generated files together. CI fails if one is missing.

## How it is organized

```text
apps/bot/
  prisma/contract/     what the database looks like
  prisma/migrations/   how it got there
  src/main.ts          start-up and shutdown
  src/config/          environment variables
  src/platform/        shared by every module
  test/                tests that need PostgreSQL
```

Modules will live in `src/modules`, one folder each. `pnpm boundaries` keeps them apart: a module can
only be used through its `index.ts`, and the platform can't depend on any of them.

Node runs the TypeScript files directly, so there is no build step. That rules out enums and
parameter properties, and the compiler reports them.

## Health checks

- `GET /live` answers 200 while the process runs. Point your host's restart check here.
- `GET /health` also checks Discord and the database, and answers 503 when one of them is down.
