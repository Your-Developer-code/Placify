-- Migration 0004: Add recruiter role, college-verified student portfolios, company dossiers, past hiring analytics & interview experiences
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'recruiter';

DO $$ BEGIN
  CREATE TYPE verification_status AS ENUM ('pending', 'verified', 'needs_revision');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE achievement_category AS ENUM ('hackathon', 'certification', 'publication', 'competition', 'leadership');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE difficulty_level AS ENUM ('easy', 'medium', 'hard');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS companies (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  industry TEXT NOT NULL,
  headquarters TEXT NOT NULL,
  website TEXT,
  tier TEXT NOT NULL DEFAULT 'Tier 1 Product',
  overview TEXT NOT NULL,
  engineering_culture TEXT NOT NULL,
  benefits_summary TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS recruiter_profiles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
  company_id INTEGER REFERENCES companies(id),
  company_name TEXT NOT NULL,
  designation TEXT NOT NULL,
  phone TEXT,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS student_projects (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  title TEXT NOT NULL,
  role TEXT NOT NULL,
  tech_stack TEXT[] NOT NULL DEFAULT '{}',
  summary TEXT NOT NULL,
  impact_metric TEXT,
  repo_url TEXT,
  live_url TEXT,
  verification_status verification_status NOT NULL DEFAULT 'pending',
  verified_by_user_id INTEGER REFERENCES users(id),
  verified_by_name TEXT,
  verification_note TEXT,
  verified_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS student_achievements (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  title TEXT NOT NULL,
  category achievement_category NOT NULL DEFAULT 'certification',
  issuer TEXT NOT NULL,
  achieved_date TEXT NOT NULL,
  credential_url TEXT,
  description TEXT NOT NULL,
  verification_status verification_status NOT NULL DEFAULT 'pending',
  verified_by_user_id INTEGER REFERENCES users(id),
  verified_by_name TEXT,
  verification_note TEXT,
  verified_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

ALTER TABLE drives ADD COLUMN IF NOT EXISTS company_id INTEGER REFERENCES companies(id);
ALTER TABLE drives ADD COLUMN IF NOT EXISTS ctc_breakdown JSONB;
ALTER TABLE drives ADD COLUMN IF NOT EXISTS required_skills TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE drives ADD COLUMN IF NOT EXISTS preferred_skills TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE drives ADD COLUMN IF NOT EXISTS selection_rounds JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE drives ADD COLUMN IF NOT EXISTS backlog_policy TEXT NOT NULL DEFAULT 'No active backlogs';
ALTER TABLE drives ADD COLUMN IF NOT EXISTS bond_details TEXT NOT NULL DEFAULT 'No service bond';

CREATE TABLE IF NOT EXISTS historical_hires (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  academic_year INTEGER NOT NULL,
  department TEXT NOT NULL,
  hires_count INTEGER NOT NULL,
  avg_ctc_inr INTEGER NOT NULL,
  highest_ctc_inr INTEGER NOT NULL,
  min_cgpa_cutoff NUMERIC(4,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS interview_experiences (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  alumni_name TEXT NOT NULL,
  graduation_year INTEGER NOT NULL,
  role_title TEXT NOT NULL,
  difficulty difficulty_level NOT NULL DEFAULT 'medium',
  outcome TEXT NOT NULL,
  rounds_summary TEXT NOT NULL,
  questions_asked TEXT[] NOT NULL DEFAULT '{}',
  prep_tips TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL
);
