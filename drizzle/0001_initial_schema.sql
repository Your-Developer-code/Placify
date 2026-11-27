-- Migration 0001: Initial CareerForge Placement Platform Schema
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('student', 'staff', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE application_status AS ENUM (
    'submitted', 'under_review', 'shortlisted', 'interviewing',
    'offer_extended', 'accepted', 'rejected', 'withdrawn'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE offer_status AS ENUM ('pending', 'accepted', 'declined', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE drive_status AS ENUM ('open', 'closing_soon', 'closed', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE work_mode AS ENUM ('onsite', 'hybrid', 'remote');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE notification_category AS ENUM ('application', 'offer', 'drive', 'privacy', 'system');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE deletion_request_status AS ENUM ('pending', 'in_review', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'student',
  avatar_url TEXT,
  deleted_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS students (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
  roll_number TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL,
  graduation_year INTEGER NOT NULL,
  cgpa NUMERIC(4, 2) NOT NULL,
  skills TEXT[] NOT NULL DEFAULT '{}',
  resume_url TEXT,
  is_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  phone TEXT,
  bio TEXT,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drives (
  id SERIAL PRIMARY KEY,
  company_name TEXT NOT NULL,
  role_title TEXT NOT NULL,
  location TEXT NOT NULL,
  work_mode work_mode NOT NULL DEFAULT 'hybrid',
  package_min INTEGER NOT NULL,
  package_max INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  min_cgpa NUMERIC(4, 2) NOT NULL,
  eligible_departments TEXT[] NOT NULL DEFAULT '{}',
  deadline TIMESTAMP NOT NULL,
  status drive_status NOT NULL DEFAULT 'open',
  description TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS applications (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  drive_id INTEGER NOT NULL REFERENCES drives(id),
  status application_status NOT NULL DEFAULT 'submitted',
  cover_note TEXT,
  resume_snapshot TEXT,
  staff_notes TEXT,
  applied_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS offers (
  id SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL UNIQUE REFERENCES applications(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  company_name TEXT NOT NULL,
  role_title TEXT NOT NULL,
  package_amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  joining_date TIMESTAMP NOT NULL,
  location TEXT NOT NULL,
  status offer_status NOT NULL DEFAULT 'pending',
  issued_at TIMESTAMP NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  category notification_category NOT NULL DEFAULT 'system',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  action_url TEXT,
  read_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS privacy_consents (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
  analytics_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  employer_sharing_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  communications_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  policy_version TEXT NOT NULL DEFAULT '2026.1',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS deletion_requests (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status deletion_request_status NOT NULL DEFAULT 'pending',
  requested_at TIMESTAMP NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMP
);
