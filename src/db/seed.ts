import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { sql } from 'drizzle-orm';
import { db, ensureDatabaseSchemaReady } from './index.ts';
import { ensureSyntheticKletechEnrichment } from './kletech-enrichment.ts';
import {
  isGroundTruthSeeded,
  seedGroundTruthPlacifyDatabase,
} from './placify-ground-truth.ts';

let seedInFlightPromise: Promise<void> | null = null;
let seedCompleted = false;

export function resetSeedCompletionCache(): void {
  seedCompleted = false;
}

export async function ensureSeededDatabase(): Promise<void> {
  if (seedCompleted) {
    return;
  }
  if (!seedInFlightPromise) {
    seedInFlightPromise = runEnsureSeededDatabase()
      .then(() => {
        seedCompleted = true;
      })
      .finally(() => {
        seedInFlightPromise = null;
      });
  }
  await seedInFlightPromise;
}

async function runEnsureSeededDatabase(): Promise<void> {
  await ensureDatabaseSchemaReady();
  const alreadyGroundTruth = await isGroundTruthSeeded();
  if (alreadyGroundTruth) {
    await ensureSyntheticKletechEnrichment();
    return;
  }

  // Clear any legacy/incomplete seed state before loading strict KLE Tech ground-truth data
  await db.execute(sql`
    TRUNCATE TABLE
      roadmap_activity_logs,
      milestone_resources,
      milestone_evidence,
      milestone_sources,
      milestone_tasks,
      milestones,
      roadmap_versions,
      roadmaps,
      drive_roster_signoffs,
      verification_discrepancies,
      college_ledger_records,
      verification_sync_runs,
      company_outreach,
      ux_feedback,
      platform_settings,
      guidance_messages,
      guidance_sessions,
      candidate_invites,
      candidate_shortlists,
      announcements,
      notifications,
      interview_scorecards,
      interviews,
      offers,
      applications,
      drive_bookmarks,
      student_policy_waivers,
      placement_policies,
      student_documents,
      student_achievements,
      student_projects,
      interview_experiences,
      historical_hires,
      drives,
      recruiter_profiles,
      companies,
      students,
      deletion_requests,
      privacy_consents,
      audit_logs,
      users
    RESTART IDENTITY CASCADE
  `);

  await seedGroundTruthPlacifyDatabase();
  await ensureSyntheticKletechEnrichment();
}

async function main(): Promise<void> {
  await ensureSeededDatabase();
  console.log('Placify PostgreSQL database seeded with KLE Tech synthetic ground-truth dataset.');
}

const isCliEntry =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntry) {
  main()
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      console.error('Database seed failed:', err);
      process.exit(1);
    });
}
