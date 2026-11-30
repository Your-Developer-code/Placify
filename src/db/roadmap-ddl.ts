export const ROADMAP_DDL_STATEMENTS: readonly string[] = [
  `DO $$ BEGIN CREATE TYPE roadmap_status AS ENUM ('active', 'archived'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN CREATE TYPE roadmap_generator AS ENUM ('rules', 'ai'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN CREATE TYPE milestone_phase AS ENUM ('foundations', 'build', 'prove', 'apply'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN CREATE TYPE milestone_status AS ENUM ('not_started', 'in_progress', 'done', 'blocked', 'skipped'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN CREATE TYPE milestone_source_type AS ENUM ('skill_gap', 'drive_requirement', 'feedback_tag', 'event'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN CREATE TYPE milestone_evidence_kind AS ENUM ('link', 'certificate', 'note'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN CREATE TYPE milestone_evidence_trust AS ENUM ('self_claimed', 'pending_verification', 'verified', 'unverified'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,

  `CREATE TABLE IF NOT EXISTS roadmaps (
    id SERIAL PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    target_label TEXT NOT NULL,
    target_role TEXT NOT NULL DEFAULT 'full_stack',
    practice_level TEXT NOT NULL DEFAULT 'intermediate',
    profile_snapshot_summary TEXT,
    target_drive_id INTEGER REFERENCES drives(id) ON DELETE SET NULL,
    hours_per_week INTEGER NOT NULL DEFAULT 10,
    status roadmap_status NOT NULL DEFAULT 'active',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS target_role TEXT NOT NULL DEFAULT 'full_stack';`,
  `ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS practice_level TEXT NOT NULL DEFAULT 'intermediate';`,
  `ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS profile_snapshot_summary TEXT;`,
  `CREATE INDEX IF NOT EXISTS roadmaps_student_idx ON roadmaps (student_id);`,
  `CREATE INDEX IF NOT EXISTS roadmaps_status_idx ON roadmaps (status);`,

  `CREATE TABLE IF NOT EXISTS roadmap_versions (
    id SERIAL PRIMARY KEY,
    roadmap_id INTEGER NOT NULL REFERENCES roadmaps(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    generated_by roadmap_generator NOT NULL DEFAULT 'rules',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    summary TEXT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS roadmap_versions_roadmap_version_uidx ON roadmap_versions (roadmap_id, version);`,
  `CREATE INDEX IF NOT EXISTS roadmap_versions_roadmap_idx ON roadmap_versions (roadmap_id);`,

  `CREATE TABLE IF NOT EXISTS milestones (
    id SERIAL PRIMARY KEY,
    roadmap_version_id INTEGER NOT NULL REFERENCES roadmap_versions(id) ON DELETE CASCADE,
    phase milestone_phase NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    effort_hours INTEGER NOT NULL,
    due_date TIMESTAMP NOT NULL,
    status milestone_status NOT NULL DEFAULT 'not_started',
    completed_at TIMESTAMP,
    position INTEGER NOT NULL
  );`,
  `ALTER TABLE milestones ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP;`,
  `CREATE INDEX IF NOT EXISTS milestones_version_idx ON milestones (roadmap_version_id);`,
  `CREATE INDEX IF NOT EXISTS milestones_position_idx ON milestones (roadmap_version_id, position);`,

  `CREATE TABLE IF NOT EXISTS milestone_tasks (
    id SERIAL PRIMARY KEY,
    milestone_id INTEGER NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    done BOOLEAN NOT NULL DEFAULT FALSE,
    completed_at TIMESTAMP
  );`,
  `ALTER TABLE milestone_tasks ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP;`,
  `CREATE INDEX IF NOT EXISTS milestone_tasks_milestone_idx ON milestone_tasks (milestone_id);`,

  `CREATE TABLE IF NOT EXISTS milestone_sources (
    id SERIAL PRIMARY KEY,
    milestone_id INTEGER NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
    source_type milestone_source_type NOT NULL,
    source_ref TEXT NOT NULL,
    label TEXT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS milestone_sources_milestone_idx ON milestone_sources (milestone_id);`,

  `CREATE TABLE IF NOT EXISTS milestone_evidence (
    id SERIAL PRIMARY KEY,
    milestone_id INTEGER NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
    kind milestone_evidence_kind NOT NULL,
    url_or_text TEXT NOT NULL,
    trust milestone_evidence_trust NOT NULL DEFAULT 'self_claimed',
    verified_by_user_id INTEGER REFERENCES users(id),
    verified_by_name TEXT,
    verification_note TEXT,
    verified_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE milestone_evidence ADD COLUMN IF NOT EXISTS verified_by_user_id INTEGER REFERENCES users(id);`,
  `ALTER TABLE milestone_evidence ADD COLUMN IF NOT EXISTS verified_by_name TEXT;`,
  `ALTER TABLE milestone_evidence ADD COLUMN IF NOT EXISTS verification_note TEXT;`,
  `ALTER TABLE milestone_evidence ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP;`,
  `CREATE INDEX IF NOT EXISTS milestone_evidence_milestone_idx ON milestone_evidence (milestone_id);`,

  `CREATE TABLE IF NOT EXISTS milestone_resources (
    id SERIAL PRIMARY KEY,
    milestone_id INTEGER NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    url TEXT NOT NULL,
    resource_type TEXT NOT NULL DEFAULT 'youtube_course',
    review_highlight TEXT NOT NULL,
    origin TEXT NOT NULL DEFAULT 'curated',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS milestone_resources_milestone_idx ON milestone_resources (milestone_id);`,

  `CREATE TABLE IF NOT EXISTS roadmap_activity_logs (
    id SERIAL PRIMARY KEY,
    roadmap_id INTEGER NOT NULL REFERENCES roadmaps(id) ON DELETE CASCADE,
    milestone_id INTEGER REFERENCES milestones(id) ON DELETE SET NULL,
    milestone_title TEXT NOT NULL,
    task_id INTEGER,
    event_type TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS roadmap_activity_logs_roadmap_idx ON roadmap_activity_logs (roadmap_id);`,
  `CREATE INDEX IF NOT EXISTS roadmap_activity_logs_created_idx ON roadmap_activity_logs (created_at);`,
];
