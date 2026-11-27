-- Migration 0003: Add password_hash to users and set INR currency defaults
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE drives ALTER COLUMN currency SET DEFAULT 'INR';
ALTER TABLE offers ALTER COLUMN currency SET DEFAULT 'INR';
