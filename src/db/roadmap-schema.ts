import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { drives, students, users } from './schema.ts';

export const roadmapStatusEnum = pgEnum('roadmap_status', ['active', 'archived']);
export const roadmapGeneratorEnum = pgEnum('roadmap_generator', ['rules', 'ai']);
export const milestonePhaseEnum = pgEnum('milestone_phase', [
  'foundations',
  'build',
  'prove',
  'apply',
]);
export const milestoneStatusEnum = pgEnum('milestone_status', [
  'not_started',
  'in_progress',
  'done',
  'blocked',
  'skipped',
]);
export const milestoneSourceTypeEnum = pgEnum('milestone_source_type', [
  'skill_gap',
  'drive_requirement',
  'feedback_tag',
  'event',
]);
export const milestoneEvidenceKindEnum = pgEnum('milestone_evidence_kind', [
  'link',
  'certificate',
  'note',
]);
export const milestoneEvidenceTrustEnum = pgEnum('milestone_evidence_trust', [
  'self_claimed',
  'pending_verification',
  'verified',
  'unverified',
]);

export const roadmaps = pgTable(
  'roadmaps',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    targetLabel: text('target_label').notNull(),
    targetRole: text('target_role').notNull().default('full_stack'),
    practiceLevel: text('practice_level').notNull().default('intermediate'),
    profileSnapshotSummary: text('profile_snapshot_summary'),
    targetDriveId: integer('target_drive_id').references(() => drives.id, {
      onDelete: 'set null',
    }),
    hoursPerWeek: integer('hours_per_week').notNull().default(10),
    status: roadmapStatusEnum('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('roadmaps_student_idx').on(table.studentId),
    index('roadmaps_status_idx').on(table.status),
  ],
);

export const roadmapVersions = pgTable(
  'roadmap_versions',
  {
    id: serial('id').primaryKey(),
    roadmapId: integer('roadmap_id')
      .references(() => roadmaps.id, { onDelete: 'cascade' })
      .notNull(),
    version: integer('version').notNull(),
    generatedBy: roadmapGeneratorEnum('generated_by').notNull().default('rules'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    summary: text('summary').notNull(),
  },
  (table) => [
    uniqueIndex('roadmap_versions_roadmap_version_uidx').on(table.roadmapId, table.version),
    index('roadmap_versions_roadmap_idx').on(table.roadmapId),
  ],
);

export const milestones = pgTable(
  'milestones',
  {
    id: serial('id').primaryKey(),
    roadmapVersionId: integer('roadmap_version_id')
      .references(() => roadmapVersions.id, { onDelete: 'cascade' })
      .notNull(),
    phase: milestonePhaseEnum('phase').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    effortHours: integer('effort_hours').notNull(),
    dueDate: timestamp('due_date').notNull(),
    status: milestoneStatusEnum('status').notNull().default('not_started'),
    completedAt: timestamp('completed_at'),
    position: integer('position').notNull(),
  },
  (table) => [
    index('milestones_version_idx').on(table.roadmapVersionId),
    index('milestones_position_idx').on(table.roadmapVersionId, table.position),
  ],
);

export const milestoneTasks = pgTable(
  'milestone_tasks',
  {
    id: serial('id').primaryKey(),
    milestoneId: integer('milestone_id')
      .references(() => milestones.id, { onDelete: 'cascade' })
      .notNull(),
    text: text('text').notNull(),
    done: boolean('done').notNull().default(false),
    completedAt: timestamp('completed_at'),
  },
  (table) => [index('milestone_tasks_milestone_idx').on(table.milestoneId)],
);

export const milestoneSources = pgTable(
  'milestone_sources',
  {
    id: serial('id').primaryKey(),
    milestoneId: integer('milestone_id')
      .references(() => milestones.id, { onDelete: 'cascade' })
      .notNull(),
    sourceType: milestoneSourceTypeEnum('source_type').notNull(),
    sourceRef: text('source_ref').notNull(),
    label: text('label').notNull(),
  },
  (table) => [index('milestone_sources_milestone_idx').on(table.milestoneId)],
);

export const milestoneEvidence = pgTable(
  'milestone_evidence',
  {
    id: serial('id').primaryKey(),
    milestoneId: integer('milestone_id')
      .references(() => milestones.id, { onDelete: 'cascade' })
      .notNull(),
    kind: milestoneEvidenceKindEnum('kind').notNull(),
    urlOrText: text('url_or_text').notNull(),
    trust: milestoneEvidenceTrustEnum('trust').notNull().default('self_claimed'),
    verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
    verifiedByName: text('verified_by_name'),
    verificationNote: text('verification_note'),
    verifiedAt: timestamp('verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('milestone_evidence_milestone_idx').on(table.milestoneId)],
);

export const milestoneResources = pgTable(
  'milestone_resources',
  {
    id: serial('id').primaryKey(),
    milestoneId: integer('milestone_id')
      .references(() => milestones.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    channelName: text('channel_name').notNull(),
    url: text('url').notNull(),
    resourceType: text('resource_type').notNull().default('youtube_course'),
    reviewHighlight: text('review_highlight').notNull(),
    origin: text('origin').notNull().default('curated'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('milestone_resources_milestone_idx').on(table.milestoneId)],
);

export const roadmapActivityLogs = pgTable(
  'roadmap_activity_logs',
  {
    id: serial('id').primaryKey(),
    roadmapId: integer('roadmap_id')
      .references(() => roadmaps.id, { onDelete: 'cascade' })
      .notNull(),
    milestoneId: integer('milestone_id').references(() => milestones.id, { onDelete: 'set null' }),
    milestoneTitle: text('milestone_title').notNull(),
    taskId: integer('task_id'),
    eventType: text('event_type').notNull(),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('roadmap_activity_logs_roadmap_idx').on(table.roadmapId),
    index('roadmap_activity_logs_created_idx').on(table.createdAt),
  ],
);

export const roadmapsRelations = relations(roadmaps, ({ one, many }) => ({
  student: one(students, {
    fields: [roadmaps.studentId],
    references: [students.id],
  }),
  targetDrive: one(drives, {
    fields: [roadmaps.targetDriveId],
    references: [drives.id],
  }),
  versions: many(roadmapVersions),
  activityLogs: many(roadmapActivityLogs),
}));

export const roadmapVersionsRelations = relations(roadmapVersions, ({ one, many }) => ({
  roadmap: one(roadmaps, {
    fields: [roadmapVersions.roadmapId],
    references: [roadmaps.id],
  }),
  milestones: many(milestones),
}));

export const milestonesRelations = relations(milestones, ({ one, many }) => ({
  version: one(roadmapVersions, {
    fields: [milestones.roadmapVersionId],
    references: [roadmapVersions.id],
  }),
  tasks: many(milestoneTasks),
  sources: many(milestoneSources),
  evidence: many(milestoneEvidence),
  resources: many(milestoneResources),
}));

export const milestoneTasksRelations = relations(milestoneTasks, ({ one }) => ({
  milestone: one(milestones, {
    fields: [milestoneTasks.milestoneId],
    references: [milestones.id],
  }),
}));

export const milestoneSourcesRelations = relations(milestoneSources, ({ one }) => ({
  milestone: one(milestones, {
    fields: [milestoneSources.milestoneId],
    references: [milestones.id],
  }),
}));

export const milestoneEvidenceRelations = relations(milestoneEvidence, ({ one }) => ({
  milestone: one(milestones, {
    fields: [milestoneEvidence.milestoneId],
    references: [milestones.id],
  }),
}));

export const milestoneResourcesRelations = relations(milestoneResources, ({ one }) => ({
  milestone: one(milestones, {
    fields: [milestoneResources.milestoneId],
    references: [milestones.id],
  }),
}));

export const roadmapActivityLogsRelations = relations(roadmapActivityLogs, ({ one }) => ({
  roadmap: one(roadmaps, {
    fields: [roadmapActivityLogs.roadmapId],
    references: [roadmaps.id],
  }),
  milestone: one(milestones, {
    fields: [roadmapActivityLogs.milestoneId],
    references: [milestones.id],
  }),
}));
