#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/7d9baa7d045d4de858bd0bda20730f4fe67eede43c19aa29dc20f8191b50f3ae/contract';
import endContract from '../../snapshots/7d9baa7d045d4de858bd0bda20730f4fe67eede43c19aa29dc20f8191b50f3ae/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'platform' }),
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'platform',
        table: 'jobs',
        columns: [
          col('attempts', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('dedupeKey', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('finishedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lastError', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('leasedUntil', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('payload', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('runAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('pending'),
            codecRef: { codecId: 'pg/text@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('jobs_attempts_not_negative_b3d879c1', sql`attempts >= 0`),
          checkExpression(
            'jobs_status_check_e4a759b9',
            sql`"status" IN ('pending', 'done', 'failed')`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'platform',
        table: 'jobs',
        constraint: 'jobs_dedupeKey_key',
        columns: ['dedupeKey'],
      }),
      this.createIndex({
        schema: 'platform',
        table: 'jobs',
        index: 'jobs_finished_c68a25c1',
        columns: ['finishedAt'],
        extras: { where: sql`"finishedAt" IS NOT NULL` },
      }),
      this.createIndex({
        schema: 'platform',
        table: 'jobs',
        index: 'jobs_pending_0a61a415',
        columns: ['runAt'],
        extras: { where: sql`status = 'pending'` },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
