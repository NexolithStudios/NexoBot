#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/267bde6b2ac1d5e4d75ed738385efb162d82eb432bee7ab718f9e8260bffd87e/contract';
import endContract from '../../snapshots/267bde6b2ac1d5e4d75ed738385efb162d82eb432bee7ab718f9e8260bffd87e/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/7d9baa7d045d4de858bd0bda20730f4fe67eede43c19aa29dc20f8191b50f3ae/contract';
import startContract from '../../snapshots/7d9baa7d045d4de858bd0bda20730f4fe67eede43c19aa29dc20f8191b50f3ae/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  primaryKey,
  rawSql,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'platform',
        table: 'audit_log',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actorId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('after', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('before', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('serverId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('summary', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'platform',
        table: 'permission_overrides',
        columns: [
          col('allowed', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('permission', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('serverId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('subjectId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('subjectType', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'permission_overrides_subjectType_check_9353046f',
            sql`"subjectType" IN ('member', 'role')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'platform',
        table: 'role_bindings',
        columns: [
          col('discordRoleId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('serverId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('studioRole', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'role_bindings_studioRole_check_21d31549',
            sql`"studioRole" IN ('owner', 'administrator', 'developer', 'moderator', 'tester')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'platform',
        table: 'servers',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('staffLogChannelId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'platform',
        table: 'permission_overrides',
        constraint: 'permission_overrides_serverId_subjectId_permission_key',
        columns: ['serverId', 'subjectId', 'permission'],
      }),
      this.addUnique({
        schema: 'platform',
        table: 'role_bindings',
        constraint: 'role_bindings_serverId_studioRole_discordRoleId_key',
        columns: ['serverId', 'studioRole', 'discordRoleId'],
      }),
      this.createIndex({
        schema: 'platform',
        table: 'audit_log',
        index: 'audit_log_serverId_createdAt_idx_d83c80b8',
        columns: ['serverId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'platform',
        table: 'permission_overrides',
        index: 'permission_overrides_serverId_idx_cfc44675',
        columns: ['serverId'],
      }),
      this.createIndex({
        schema: 'platform',
        table: 'role_bindings',
        index: 'role_bindings_serverId_idx_cfc44675',
        columns: ['serverId'],
      }),
      this.addForeignKey({
        schema: 'platform',
        table: 'permission_overrides',
        foreignKey: {
          name: 'permission_overrides_serverId_fkey',
          columns: ['serverId'],
          references: { schema: 'platform', table: 'servers', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'platform',
        table: 'role_bindings',
        foreignKey: {
          name: 'role_bindings_serverId_fkey',
          columns: ['serverId'],
          references: { schema: 'platform', table: 'servers', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
            rawSql({
        id: 'audit_log.add_only',
        label: 'Refuse changes to the audit log',
        operationClass: 'additive',
        target: { id: 'postgres' },
        precheck: [],
        execute: [
          {
            description: 'create the function',
            sql: `CREATE FUNCTION platform.refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
              BEGIN RAISE EXCEPTION 'The audit log can only be added to'; END $$`,
          },
          {
            description: 'create the trigger',
            sql: `CREATE TRIGGER audit_log_add_only
              BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.audit_log
              FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_change()`,
          },
        ],
        postcheck: [],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
