-- Migration 0002: Performance Indexes for Queried Columns
CREATE INDEX IF NOT EXISTS users_role_idx ON users (role);
CREATE INDEX IF NOT EXISTS students_department_idx ON students (department);
CREATE INDEX IF NOT EXISTS drives_status_idx ON drives (status);
CREATE INDEX IF NOT EXISTS applications_student_idx ON applications (student_id);
CREATE INDEX IF NOT EXISTS applications_drive_idx ON applications (drive_id);
CREATE INDEX IF NOT EXISTS applications_status_idx ON applications (status);
CREATE INDEX IF NOT EXISTS offers_student_idx ON offers (student_id);
CREATE INDEX IF NOT EXISTS offers_status_idx ON offers (status);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id);
