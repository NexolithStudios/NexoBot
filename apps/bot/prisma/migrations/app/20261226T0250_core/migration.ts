#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/267bde6b2ac1d5e4d75ed738385efb162d82eb432bee7ab718f9e8260bffd87e/contract';
import startContract from '../../snapshots/267bde6b2ac1d5e4d75ed738385efb162d82eb432bee7ab718f9e8260bffd87e/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c0c1199b8c13fc89090050ca351fe8106529145cea44d97f51fe3487d322c701/contract';
import endContract from '../../snapshots/c0c1199b8c13fc89090050ca351fe8106529145cea44d97f51fe3487d322c701/contract.json' with { type: 'json' };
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

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'core' }),
      this.dropConstraint({
        schema: 'platform',
        table: 'permission_overrides',
        constraint: 'permission_overrides_serverId_subjectId_permission_key',
      }),
      this.createTable({
        schema: 'core',
        table: 'document_revisions',
        columns: [
          col('body', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('documentId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('editorId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'core',
        table: 'documents',
        columns: [
          col('body', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('editedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('editorId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('projectId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('serverId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'core',
        table: 'milestones',
        columns: [
          col('closedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('dueOn', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('projectId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'core',
        table: 'posts',
        columns: [
          col('authorId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('body', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('image', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('projectId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('publishedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('version', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'posts_kind_check_1b9f4ead',
            sql`"kind" IN ('devlog', 'announcement', 'release')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'core',
        table: 'project_channels',
        columns: [
          col('channelId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('projectId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('purpose', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'project_channels_purpose_check_490b520d',
            sql`"purpose" IN ('reports', 'suggestions', 'tasks', 'testing', 'devlogs', 'announcements', 'releases')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'core',
        table: 'project_members',
        columns: [
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('joinedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('projectId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('role', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'project_members_role_check_d15f9288',
            sql`"role" IN ('lead', 'developer', 'tester')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'core',
        table: 'projects',
        columns: [
          col('about', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('announced', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('archivedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('code', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('lastNumber', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('links', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('pingRoleId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('serverId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('planning'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('version', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'projects_status_check_4b60df88',
            sql`"status" IN ('planning', 'development', 'testing', 'released', 'paused')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'core',
        table: 'report_votes',
        columns: [
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('reportId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'core',
        table: 'reports',
        columns: [
          col('answer', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('closedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('details', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('evidence', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('number', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('projectId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('releaseId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('reporterId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('severity', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('new'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('version', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('reports_kind_check_4e5ff795', sql`"kind" IN ('bug', 'idea')`),
          checkExpression(
            'reports_severity_check_a5701bc5',
            sql`"severity" IN ('crash', 'major', 'minor', 'cosmetic')`,
          ),
          checkExpression(
            'reports_status_check_86996ba5',
            sql`"status" IN ('new', 'accepted', 'done', 'duplicate', 'declined')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'core',
        table: 'studios',
        columns: [
          col('about', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('links', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('serverId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['serverId'])],
      }),
      this.createTable({
        schema: 'core',
        table: 'task_assignees',
        columns: [
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('taskId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'core',
        table: 'tasks',
        columns: [
          col('closedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('details', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('dueOn', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('milestoneId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('number', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('priority', 'text', {
            notNull: true,
            default: lit('normal'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('projectId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('releaseId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('reportId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('todo'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'tasks_priority_check_f8340615',
            sql`"priority" IN ('low', 'normal', 'high', 'urgent')`,
          ),
          checkExpression(
            'tasks_status_check_739c0e5a',
            sql`"status" IN ('todo', 'doing', 'done', 'dropped')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'core',
        table: 'test_feedback',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('notes', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('rating', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('sessionId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('test_feedback_rating_5123b83d', sql`rating BETWEEN 1 AND 5`),
        ],
      }),
      this.createTable({
        schema: 'core',
        table: 'test_sessions',
        columns: [
          col('authorId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('closedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('goals', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('projectId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('version', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'platform',
        table: 'published_messages',
        columns: [
          col('channelId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('messageId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'platform',
        table: 'permission_overrides',
        column: col('projectId', 'text', {
          notNull: true,
          default: lit(''),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addUnique({
        schema: 'core',
        table: 'milestones',
        constraint: 'milestones_projectId_title_key',
        columns: ['projectId', 'title'],
      }),
      this.addUnique({
        schema: 'core',
        table: 'project_channels',
        constraint: 'project_channels_projectId_purpose_key',
        columns: ['projectId', 'purpose'],
      }),
      this.addUnique({
        schema: 'core',
        table: 'project_members',
        constraint: 'project_members_projectId_userId_key',
        columns: ['projectId', 'userId'],
      }),
      this.addUnique({
        schema: 'core',
        table: 'projects',
        constraint: 'projects_serverId_code_key',
        columns: ['serverId', 'code'],
      }),
      this.addUnique({
        schema: 'core',
        table: 'projects',
        constraint: 'projects_serverId_name_key',
        columns: ['serverId', 'name'],
      }),
      this.addUnique({
        schema: 'core',
        table: 'report_votes',
        constraint: 'report_votes_reportId_userId_key',
        columns: ['reportId', 'userId'],
      }),
      this.addUnique({
        schema: 'core',
        table: 'reports',
        constraint: 'reports_projectId_number_key',
        columns: ['projectId', 'number'],
      }),
      this.addUnique({
        schema: 'core',
        table: 'task_assignees',
        constraint: 'task_assignees_taskId_userId_key',
        columns: ['taskId', 'userId'],
      }),
      this.addUnique({
        schema: 'core',
        table: 'tasks',
        constraint: 'tasks_projectId_number_key',
        columns: ['projectId', 'number'],
      }),
      this.addUnique({
        schema: 'core',
        table: 'test_feedback',
        constraint: 'test_feedback_sessionId_userId_key',
        columns: ['sessionId', 'userId'],
      }),
      this.addUnique({
        schema: 'platform',
        table: 'permission_overrides',
        constraint: 'permission_overrides_serverId_projectId_subjectId_permission_ke',
        columns: ['serverId', 'projectId', 'subjectId', 'permission'],
      }),
      this.addUnique({
        schema: 'platform',
        table: 'published_messages',
        constraint: 'published_messages_key_key',
        columns: ['key'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'document_revisions',
        index: 'document_revisions_documentId_idx_825ef746',
        columns: ['documentId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'documents',
        index: 'documents_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'documents',
        index: 'documents_serverId_idx_cfc44675',
        columns: ['serverId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'milestones',
        index: 'milestones_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'posts',
        index: 'posts_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'posts',
        index: 'posts_projectId_kind_publishedAt_idx_b7b9bb55',
        columns: ['projectId', 'kind', 'publishedAt'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'project_channels',
        index: 'project_channels_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'project_members',
        index: 'project_members_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'project_members',
        index: 'project_members_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'projects',
        index: 'projects_serverId_idx_cfc44675',
        columns: ['serverId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'report_votes',
        index: 'report_votes_reportId_idx_d163019e',
        columns: ['reportId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'reports',
        index: 'reports_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'reports',
        index: 'reports_projectId_status_idx_57a5993e',
        columns: ['projectId', 'status'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'reports',
        index: 'reports_releaseId_idx_3f7afade',
        columns: ['releaseId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'reports',
        index: 'reports_reporterId_createdAt_idx_468b5f4f',
        columns: ['reporterId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'task_assignees',
        index: 'task_assignees_taskId_idx_4965c936',
        columns: ['taskId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'tasks',
        index: 'tasks_milestoneId_idx_f1dac854',
        columns: ['milestoneId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'tasks',
        index: 'tasks_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'tasks',
        index: 'tasks_projectId_status_idx_57a5993e',
        columns: ['projectId', 'status'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'tasks',
        index: 'tasks_releaseId_idx_3f7afade',
        columns: ['releaseId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'tasks',
        index: 'tasks_reportId_idx_d163019e',
        columns: ['reportId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'test_feedback',
        index: 'test_feedback_sessionId_idx_29f415d4',
        columns: ['sessionId'],
      }),
      this.createIndex({
        schema: 'core',
        table: 'test_sessions',
        index: 'test_sessions_projectId_idx_a96e4d92',
        columns: ['projectId'],
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'document_revisions',
        foreignKey: {
          name: 'document_revisions_documentId_fkey',
          columns: ['documentId'],
          references: { schema: 'core', table: 'documents', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'documents',
        foreignKey: {
          name: 'documents_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'core', table: 'projects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'documents',
        foreignKey: {
          name: 'documents_serverId_fkey',
          columns: ['serverId'],
          references: { schema: 'platform', table: 'servers', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'milestones',
        foreignKey: {
          name: 'milestones_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'core', table: 'projects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'posts',
        foreignKey: {
          name: 'posts_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'core', table: 'projects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'project_channels',
        foreignKey: {
          name: 'project_channels_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'core', table: 'projects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'project_members',
        foreignKey: {
          name: 'project_members_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'core', table: 'projects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'projects',
        foreignKey: {
          name: 'projects_serverId_fkey',
          columns: ['serverId'],
          references: { schema: 'platform', table: 'servers', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'report_votes',
        foreignKey: {
          name: 'report_votes_reportId_fkey',
          columns: ['reportId'],
          references: { schema: 'core', table: 'reports', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'reports',
        foreignKey: {
          name: 'reports_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'core', table: 'projects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'reports',
        foreignKey: {
          name: 'reports_releaseId_fkey',
          columns: ['releaseId'],
          references: { schema: 'core', table: 'posts', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'studios',
        foreignKey: {
          name: 'studios_serverId_fkey',
          columns: ['serverId'],
          references: { schema: 'platform', table: 'servers', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'task_assignees',
        foreignKey: {
          name: 'task_assignees_taskId_fkey',
          columns: ['taskId'],
          references: { schema: 'core', table: 'tasks', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'tasks',
        foreignKey: {
          name: 'tasks_milestoneId_fkey',
          columns: ['milestoneId'],
          references: { schema: 'core', table: 'milestones', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'tasks',
        foreignKey: {
          name: 'tasks_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'core', table: 'projects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'tasks',
        foreignKey: {
          name: 'tasks_releaseId_fkey',
          columns: ['releaseId'],
          references: { schema: 'core', table: 'posts', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'tasks',
        foreignKey: {
          name: 'tasks_reportId_fkey',
          columns: ['reportId'],
          references: { schema: 'core', table: 'reports', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'test_feedback',
        foreignKey: {
          name: 'test_feedback_sessionId_fkey',
          columns: ['sessionId'],
          references: { schema: 'core', table: 'test_sessions', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'core',
        table: 'test_sessions',
        foreignKey: {
          name: 'test_sessions_projectId_fkey',
          columns: ['projectId'],
          references: { schema: 'core', table: 'projects', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
