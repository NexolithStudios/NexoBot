#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/5d194d2ddbab3027c732c1f7907e9e40eb94d6c9d3b6e0a05efa7620e3499c89/contract';
import endContract from '../../snapshots/5d194d2ddbab3027c732c1f7907e9e40eb94d6c9d3b6e0a05efa7620e3499c89/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c0c1199b8c13fc89090050ca351fe8106529145cea44d97f51fe3487d322c701/contract';
import startContract from '../../snapshots/c0c1199b8c13fc89090050ca351fe8106529145cea44d97f51fe3487d322c701/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'pulse' }),
      this.createTable({
        schema: 'pulse',
        table: 'feeds',
        columns: [
          col('channelId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('repositoryId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'feeds_kind_check_10d29c37',
            sql`"kind" IN ('push', 'build', 'pull', 'issue', 'release')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'pulse',
        table: 'news',
        columns: [
          col('author', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('branch', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('commit', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('commits', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('happenedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('repositoryId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('review', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('state', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('url', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'news_kind_check_10d29c37',
            sql`"kind" IN ('push', 'build', 'pull', 'issue', 'release')`,
          ),
          checkExpression(
            'news_state_check_c3095b8f',
            sql`"state" IN ('running', 'passed', 'failed', 'stopped', 'draft', 'open', 'merged', 'closed', 'published')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'pulse',
        table: 'repositories',
        columns: [
          col('fullName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('githubId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('projectId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('version', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'pulse',
        table: 'feeds',
        constraint: 'feeds_repositoryId_kind_key',
        columns: ['repositoryId', 'kind'],
      }),
      this.addUnique({
        schema: 'pulse',
        table: 'news',
        constraint: 'news_repositoryId_kind_key_key',
        columns: ['repositoryId', 'kind', 'key'],
      }),
      this.addUnique({
        schema: 'pulse',
        table: 'repositories',
        constraint: 'repositories_projectId_githubId_key',
        columns: ['projectId', 'githubId'],
      }),
      this.createIndex({
        schema: 'pulse',
        table: 'feeds',
        index: 'feeds_repositoryId_idx_dce7a8ba',
        columns: ['repositoryId'],
      }),
      this.createIndex({
        schema: 'pulse',
        table: 'news',
        index: 'news_repositoryId_commit_idx_d805434d',
        columns: ['repositoryId', 'commit'],
      }),
      this.createIndex({
        schema: 'pulse',
        table: 'news',
        index: 'news_repositoryId_happenedAt_idx_94e6e9d7',
        columns: ['repositoryId', 'happenedAt'],
      }),
      this.createIndex({
        schema: 'pulse',
        table: 'news',
        index: 'news_repositoryId_idx_dce7a8ba',
        columns: ['repositoryId'],
      }),
      this.createIndex({
        schema: 'pulse',
        table: 'repositories',
        index: 'repositories_githubId_idx_5b4dc849',
        columns: ['githubId'],
      }),
      this.createIndex({
        schema: 'pulse',
        table: 'repositories',
        index: 'repositories_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.addForeignKey({
        schema: 'pulse',
        table: 'feeds',
        foreignKey: {
          name: 'feeds_repositoryId_fkey',
          columns: ['repositoryId'],
          references: { schema: 'pulse', table: 'repositories', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'pulse',
        table: 'news',
        foreignKey: {
          name: 'news_repositoryId_fkey',
          columns: ['repositoryId'],
          references: { schema: 'pulse', table: 'repositories', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'pulse',
        table: 'repositories',
        foreignKey: {
          name: 'repositories_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'core', table: 'projects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
