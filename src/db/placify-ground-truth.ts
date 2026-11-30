import fs from 'node:fs';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { CAMPUS_DEPARTMENTS, normalizeDepartmentName } from '../contracts/index.ts';
import { DEPARTMENT_TO_SYNTHETIC_CODE, SYNTHETIC_MAIL_DOMAIN } from '../lib/usn.ts';
import { hashPassword } from '../server/password.ts';
import { db } from './index.ts';
import {
  announcements,
  applications,
  candidateInvites,
  candidateShortlists,
  companies,
  drives,
  historicalHires,
  notifications,
  offers,
  placementPolicies,
  platformSettings,
  privacyConsents,
  recruiterProfiles,
  studentAchievements,
  studentDocuments,
  studentProjects,
  students,
  users,
} from './schema.ts';

export const GROUND_TRUTH_MARKER_UID = 'placify-gt-admin-demo';
export const GROUND_TRUTH_TOTAL_DRIVES = 84;
export const GROUND_TRUTH_TOTAL_OFFERS = 3740;

export interface GroundTruthRoleEntry {
  role: string;
  package_lpa: number | null;
  students: number | null;
}

export interface GroundTruthDriveEntry {
  id: string;
  batch: number;
  company: string;
  type: 'full_time' | 'internship';
  count_to_seed: number;
  count_official_page: number | null;
  count_brochure: number | null;
  count_linkedin: number | null;
  package_lpa: number | null;
  roles: GroundTruthRoleEntry[];
  stipend_inr_per_month: number | null;
  departments_published: string[];
  sources: string[];
  status: string;
  linkedin_posted_relative: string | null;
  notes: string | null;
}

export interface GroundTruthSeedDataset {
  meta: {
    purpose: string;
    verified_on: string;
    source_keys: Record<string, string>;
    rule: string;
  };
  institution: {
    name: string;
    former_name: string;
    established: number;
    address: string;
    website: string;
    officers: Array<{ role: string; name: string }>;
    branches_be: string[];
    training: {
      VIKAS: string;
      project_ladder: string;
    };
  };
  nirf_ug4_academic_year: Array<{
    ay: string;
    placed: number;
    graduated?: number;
    median_lpa: number;
  }>;
  drives: GroundTruthDriveEntry[];
  known_conflicts: string[];
  not_published: string[];
}

let cachedDataset: GroundTruthSeedDataset | null = null;

export function getGroundTruthSeedDataset(): GroundTruthSeedDataset {
  if (cachedDataset) {
    return cachedDataset;
  }
  const filePath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/placify_seed_data_f1c7bda7.json',
  );
  const raw = fs.readFileSync(filePath, 'utf8');
  cachedDataset = JSON.parse(raw) as GroundTruthSeedDataset;
  return cachedDataset;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleTruncatedNormalCgpa(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  const raw = 7.6 + 0.9 * z;
  const clipped = Math.max(5.5, Math.min(9.7, raw));
  return Number(clipped.toFixed(2));
}

const SYNTHETIC_FIRST_NAMES = [
  'Aarav',
  'Aditi',
  'Akash',
  'Amogh',
  'Anirudh',
  'Anjali',
  'Arjun',
  'Aryan',
  'Ashwin',
  'Bhavana',
  'Chaitanya',
  'Darshan',
  'Deepak',
  'Devika',
  'Dhanush',
  'Divya',
  'Gaurav',
  'Harish',
  'Harshita',
  'Ishaan',
  'Janaki',
  'Karan',
  'Kartik',
  'Keerthi',
  'Kiran',
  'Komal',
  'Lakshmi',
  'Madhav',
  'Manasi',
  'Meghana',
  'Mihir',
  'Nandini',
  'Naveen',
  'Niharika',
  'Nikhil',
  'Nisha',
  'Omkar',
  'Pallavi',
  'Pavan',
  'Pooja',
  'Pranav',
  'Pratiksha',
  'Priyanka',
  'Rachana',
  'Raghav',
  'Rakesh',
  'Rakshita',
  'Rashmi',
  'Rishabh',
  'Rohan',
  'Roshni',
  'Sachin',
  'Sagar',
  'Sahana',
  'Samarth',
  'Sanjana',
  'Sanket',
  'Shreya',
  'Shruti',
  'Siddharth',
  'Sneha',
  'Sohan',
  'Spoorthi',
  'Suhas',
  'Sumit',
  'Tanvi',
  'Tarun',
  'Vaibhav',
  'Vaishnavi',
  'Varun',
  'Vedant',
  'Vidya',
  'Vikram',
  'Vinayak',
  'Vishal',
  'Yash',
  'Yogesh',
];

const SYNTHETIC_LAST_NAMES = [
  'Acharya',
  'Agarwal',
  'Bhat',
  'Bhosale',
  'Chavan',
  'Desai',
  'Deshpande',
  'Gokhale',
  'Hegde',
  'Hiremath',
  'Inamdar',
  'Jadhav',
  'Joshi',
  'Kamat',
  'Kulkarni',
  'Kurian',
  'Mahajan',
  'Malhotra',
  'Mehta',
  'Menon',
  'More',
  'Murthy',
  'Nadkarni',
  'Naik',
  'Nair',
  'Nambiar',
  'Pai',
  'Pandit',
  'Pawar',
  'Prabhu',
  'Puranik',
  'Rao',
  'Reddy',
  'Sane',
  'Sawant',
  'Shenoy',
  'Shetty',
  'Shinde',
  'Subramanian',
  'Tendulkar',
  'Upadhyay',
  'Verma',
];

const OFFICER_FORBIDDEN_FULL_NAMES = new Set([
  'dr. arvind deshpande',
  'arvind deshpande',
  'kavita hegde',
  'prof. suresh kamath',
  'suresh kamath',
  'dr. pramod bhat',
  'pramod bhat',
  'aarav deshmukh',
  'meera kulkarni',
  'rohan joshi',
]);

function generateSyntheticStudentName(index: number): string {
  const first = SYNTHETIC_FIRST_NAMES[index % SYNTHETIC_FIRST_NAMES.length]!;
  const last =
    SYNTHETIC_LAST_NAMES[
      Math.floor(index / SYNTHETIC_FIRST_NAMES.length) % SYNTHETIC_LAST_NAMES.length
    ]!;
  const fullName = `${first} ${last}`;
  if (OFFICER_FORBIDDEN_FULL_NAMES.has(fullName.toLowerCase())) {
    return `Candidate ${index + 1}`;
  }
  return fullName;
}

const BRANCH_WEIGHTS: ReadonlyArray<{ branch: (typeof CAMPUS_DEPARTMENTS)[number]; weight: number }> =
  [
    { branch: 'CSE', weight: 25 },
    { branch: 'CSE (AI)', weight: 9 },
    { branch: 'ECE', weight: 21 },
    { branch: 'Electronics (VLSI Design & Technology)', weight: 5 },
    { branch: 'EEE', weight: 9 },
    { branch: 'Mechanical', weight: 18 },
    { branch: 'Automation & Robotics', weight: 5 },
    { branch: 'Civil', weight: 4 },
    { branch: 'Biotechnology', weight: 2 },
    { branch: 'Architecture', weight: 2 },
  ];

function pickBranchForIndex(index: number): (typeof CAMPUS_DEPARTMENTS)[number] {
  const bucket = index % 100;
  let running = 0;
  for (const item of BRANCH_WEIGHTS) {
    running += item.weight;
    if (bucket < running) {
      return item.branch;
    }
  }
  return 'CSE';
}

const SKILL_BANK_BY_BRANCH: Record<string, string[]> = {
  CSE: ['TypeScript', 'PostgreSQL', 'Distributed Systems', 'React', 'Java', 'SQL'],
  'CSE (AI)': ['Python', 'PyTorch', 'SQL', 'Machine Learning', 'FastAPI', 'Kafka'],
  ECE: ['Embedded C', 'Verilog', 'RTOS', 'Signal Processing', 'C++', 'Python'],
  'Electronics (VLSI Design & Technology)': ['Verilog', 'SystemVerilog', 'RTL Design', 'Static Timing Analysis', 'SPICE', 'Python'],
  EEE: ['Power Systems', 'Embedded C++', 'MATLAB', 'PLC', 'Control Systems', 'Python'],
  Mechanical: ['CAD', 'ANSYS FEA', 'Thermal Modeling', 'MATLAB', 'Manufacturing Systems', 'Python'],
  'Automation & Robotics': ['ROS2', 'Embedded C++', 'Control Theory', 'Python', 'PLC', 'Kinematics'],
  Civil: ['AutoCAD', 'STAAD.Pro', 'Structural Analysis', 'BIM', 'Revit', 'Surveying'],
  Biotechnology: ['Bioprocess Engineering', 'Bioinformatics', 'PCR', 'Python', 'R', 'Chromatography'],
  Architecture: ['AutoCAD', 'Revit', 'BIM', 'SketchUp', 'Urban Design', '3D Modeling'],
};

function getBatchCohortSize(batch: number, batchOffersCount: number): number {
  if (batch === 2027) return 300;
  return Math.max(batchOffersCount + 24, 160);
}

function getDriveRoleTitle(drive: GroundTruthDriveEntry): string {
  if (drive.roles.length === 1) {
    return drive.roles[0]!.role;
  }
  if (drive.roles.length > 1) {
    return drive.roles
      .map((r) => `${r.role} (${r.package_lpa !== null ? `${r.package_lpa} LPA` : 'UNPUBLISHED'})`)
      .join(' / ');
  }
  return 'UNPUBLISHED';
}

function getDrivePackageRangeInr(drive: GroundTruthDriveEntry): { minInr: number; maxInr: number } {
  if (drive.package_lpa !== null) {
    const inr = Math.round(drive.package_lpa * 100_000);
    return { minInr: inr, maxInr: inr };
  }
  const rolePackages = drive.roles
    .map((r) => r.package_lpa)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  if (rolePackages.length > 0) {
    return {
      minInr: Math.round(Math.min(...rolePackages) * 100_000),
      maxInr: Math.round(Math.max(...rolePackages) * 100_000),
    };
  }
  return { minInr: 0, maxInr: 0 };
}

interface RoleAllocation {
  roleTitle: string;
  packageAmount: number;
  count: number;
  roleSplitSource: 'public_data' | 'synthetic' | 'unpublished';
}

function buildRoleAllocations(drive: GroundTruthDriveEntry): RoleAllocation[] {
  if (drive.roles.length === 0) {
    const pkgInr = drive.package_lpa !== null ? Math.round(drive.package_lpa * 100_000) : 0;
    return [
      {
        roleTitle: 'UNPUBLISHED',
        packageAmount: pkgInr,
        count: drive.count_to_seed,
        roleSplitSource: 'unpublished',
      },
    ];
  }

  const allHaveCounts = drive.roles.every(
    (r) => typeof r.students === 'number' && r.students !== null,
  );
  if (allHaveCounts) {
    const sum = drive.roles.reduce((acc, r) => acc + (r.students ?? 0), 0);
    if (sum === drive.count_to_seed) {
      return drive.roles.map((r) => ({
        roleTitle: r.role,
        packageAmount:
          r.package_lpa !== null
            ? Math.round(r.package_lpa * 100_000)
            : drive.package_lpa !== null
              ? Math.round(drive.package_lpa * 100_000)
              : 0,
        count: r.students ?? 0,
        roleSplitSource: 'public_data',
      }));
    }
  }

  // Per-role counts are null (e.g., TIEI = 7 across GET/GAT; Lam Research = 4 across 3 roles) -> synthetic split summing to count_to_seed
  const n = drive.roles.length;
  const base = Math.floor(drive.count_to_seed / n);
  let remainder = drive.count_to_seed % n;
  return drive.roles.map((r) => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    return {
      roleTitle: r.role,
      packageAmount:
        r.package_lpa !== null
          ? Math.round(r.package_lpa * 100_000)
          : drive.package_lpa !== null
            ? Math.round(drive.package_lpa * 100_000)
            : 0,
      count: base + extra,
      roleSplitSource: 'synthetic',
    };
  });
}

function buildDepartmentSlotsForDrive(drive: GroundTruthDriveEntry): Array<{
  allowedBranches: string[];
  deptSource: 'public_data' | 'synthetic';
  count: number;
}> {
  if (drive.id === '2022-ltts') {
    // Public data lists division labels rather than exact B.E. branch names:
    // "Embedded/Software division (92)" and "Mechanical division (78)"
    return [
      {
        allowedBranches: ['CSE', 'ECE', 'EEE'],
        deptSource: 'synthetic',
        count: 92,
      },
      {
        allowedBranches: ['Mechanical'],
        deptSource: 'synthetic',
        count: 78,
      },
    ];
  }

  if (drive.departments_published.length > 0) {
    const allowedBranches = drive.departments_published
      .map((published) => {
        const norm = normalizeDepartmentName(published);
        const match = CAMPUS_DEPARTMENTS.find(
          (b) => normalizeDepartmentName(b) === norm,
        );
        return match ?? published;
      })
      .filter((b) => (CAMPUS_DEPARTMENTS as readonly string[]).includes(b));

    if (allowedBranches.length > 0) {
      return [
        {
          allowedBranches,
          deptSource: 'public_data',
          count: drive.count_to_seed,
        },
      ];
    }
  }

  return [
    {
      allowedBranches: [...CAMPUS_DEPARTMENTS],
      deptSource: 'synthetic',
      count: drive.count_to_seed,
    },
  ];
}

function buildDriveMetadataString(drive: GroundTruthDriveEntry): string {
  const pkgLabel = drive.package_lpa !== null ? `${drive.package_lpa} LPA` : 'UNPUBLISHED';
  const stipendLabel =
    drive.stipend_inr_per_month !== null ? `INR ${drive.stipend_inr_per_month}/mo` : 'UNPUBLISHED';
  const deptSource = drive.departments_published.length > 0 && drive.id !== '2022-ltts'
    ? 'public_data'
    : 'synthetic';
  const roleSplitSource =
    drive.roles.length > 1 && drive.roles.some((r) => r.students === null)
      ? 'synthetic'
      : drive.roles.length > 0
        ? 'public_data'
        : 'unpublished';

  const parts = [
    `source=public_data`,
    `drive_id=${drive.id}`,
    `batch=${drive.batch}`,
    `type=${drive.type}`,
    `count_to_seed=${drive.count_to_seed}`,
    `package=${pkgLabel}`,
    `stipend=${stipendLabel}`,
    `sources=${drive.sources.join(',')}`,
    `report_status=${drive.status}`,
    `dept_source=${deptSource}`,
    `role_split_source=${roleSplitSource}`,
  ];
  if (drive.linkedin_posted_relative) {
    parts.push(`linkedin_posted=${drive.linkedin_posted_relative}`);
  }
  if (drive.notes) {
    parts.push(`notes=${drive.notes}`);
  }
  return parts.join('; ');
}

async function insertInChunks<T extends Record<string, unknown>>(
  table: Parameters<typeof db.insert>[0],
  rows: T[],
  chunkSize = 250,
): Promise<void> {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    if (chunk.length === 0) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await db.insert(table).values(chunk as any);
  }
}

export async function seedGroundTruthPlacifyDatabase(): Promise<void> {
  const dataset = getGroundTruthSeedDataset();
  const rng = mulberry32(20270515);

  const officerHashes = {
    admin: hashPassword('Admin@2027'),
    officer: hashPassword('Officer@2027'),
    coordinator: hashPassword('Coordinator@2027'),
    mcaOfficer: hashPassword('Faculty@2027'),
    infosysRecruiter: hashPassword('Infosys@2027'),
    tiRecruiter: hashPassword('Texas@2027'),
    sharedStudent: hashPassword('Student@2027'),
  };

  // 1. Seed 4 synthetic institution officers + 2 synthetic company recruiters for batch 2027
  const insertedStaffAndRecruiters = await db
    .insert(users)
    .values([
      {
        uid: GROUND_TRUTH_MARKER_UID,
        email: 'arvind.deshpande@demo.placify.local',
        fullName: 'Dr. Arvind Deshpande',
        passwordHash: officerHashes.admin,
        role: 'admin',
        accountStatus: 'active',
        assignedDepartment: null,
        staffTitle: 'Placement Officer · Admin · source=synthetic',
      },
      {
        uid: 'placify-gt-staff-officer',
        email: 'kavita.hegde@demo.placify.local',
        fullName: 'Kavita Hegde',
        passwordHash: officerHashes.officer,
        role: 'staff',
        accountStatus: 'active',
        assignedDepartment: null,
        staffTitle: 'Training & Placement Officer · source=synthetic',
      },
      {
        uid: 'placify-gt-staff-coordinator',
        email: 'suresh.kamath@demo.placify.local',
        fullName: 'Prof. Suresh Kamath',
        passwordHash: officerHashes.coordinator,
        role: 'staff',
        accountStatus: 'active',
        assignedDepartment: 'CSE',
        staffTitle: 'Faculty Placement Officer (CSE) · source=synthetic',
      },
      {
        uid: 'placify-gt-staff-mca',
        email: 'pramod.bhat@demo.placify.local',
        fullName: 'Dr. Pramod Bhat',
        passwordHash: officerHashes.mcaOfficer,
        role: 'staff',
        accountStatus: 'active',
        assignedDepartment: null,
        staffTitle: 'Placement Coordinator (BCA/MCA) · source=synthetic',
      },
      {
        uid: 'placify-gt-recruiter-infosys',
        email: 'neha.sharma@demo.placify.local',
        fullName: 'Neha Sharma',
        passwordHash: officerHashes.infosysRecruiter,
        role: 'recruiter',
        accountStatus: 'active',
      },
      {
        uid: 'placify-gt-recruiter-ti',
        email: 'vikram.nair@demo.placify.local',
        fullName: 'Vikram Nair',
        passwordHash: officerHashes.tiRecruiter,
        role: 'recruiter',
        accountStatus: 'active',
      },
    ])
    .returning();

  const staffByUid = new Map(insertedStaffAndRecruiters.map((u) => [u.uid, u]));
  const adminUser = staffByUid.get(GROUND_TRUTH_MARKER_UID)!;
  const officerUser = staffByUid.get('placify-gt-staff-officer')!;
  const infosysRecruiterUser = staffByUid.get('placify-gt-recruiter-infosys')!;
  const tiRecruiterUser = staffByUid.get('placify-gt-recruiter-ti')!;

  // 2. Seed 48 unique partner companies strictly from drives[]
  const companyMap = new Map<
    string,
    { batches: Set<number>; sources: Set<string>; totalOffers: number }
  >();
  for (const d of dataset.drives) {
    const entry = companyMap.get(d.company) ?? {
      batches: new Set<number>(),
      sources: new Set<string>(),
      totalOffers: 0,
    };
    entry.batches.add(d.batch);
    for (const s of d.sources) entry.sources.add(s);
    entry.totalOffers += d.count_to_seed;
    companyMap.set(d.company, entry);
  }

  const companySeedRows = Array.from(companyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, info]) => ({
      name,
      industry: 'UNPUBLISHED',
      headquarters: 'UNPUBLISHED',
      website: null,
      tier: 'UNPUBLISHED',
      overview: `source=public_data; batches=${Array.from(info.batches).sort().join(',')}; total_seeded_offers=${info.totalOffers}; sources=${Array.from(info.sources).join(',')}`,
      engineeringCulture: 'UNPUBLISHED',
      benefitsSummary: 'UNPUBLISHED',
      contactName: null,
      contactEmail: null,
      contactPhone: null,
    }));

  const insertedCompanies = await db
    .insert(companies)
    .values(companySeedRows)
    .returning();
  const companyIdByName = new Map(insertedCompanies.map((c) => [c.name, c.id]));

  await db.insert(recruiterProfiles).values([
    {
      userId: infosysRecruiterUser.id,
      companyId: companyIdByName.get('Infosys') ?? null,
      companyName: 'Infosys',
      designation: 'Synthetic Recruiter Account (source=synthetic)',
      phone: null,
    },
    {
      userId: tiRecruiterUser.id,
      companyId: companyIdByName.get('Texas Instruments') ?? null,
      companyName: 'Texas Instruments',
      designation: 'Synthetic Recruiter Account (source=synthetic)',
      phone: null,
    },
  ]);

  // 3. Seed 84 placement drives (exact 1:1 with placify_seed_data.json)
  const driveRowsToInsert = dataset.drives.map((d) => {
    const { minInr, maxInr } = getDrivePackageRangeInr(d);
    const metaString = buildDriveMetadataString(d);
    const isActiveBatch = d.batch >= 2027;
    const deadlineDate = isActiveBatch
      ? new Date('2027-06-30T18:29:00.000Z')
      : new Date(`${d.batch}-05-31T18:29:00.000Z`);
    const eligibleDeps = [...d.departments_published];

    return {
      companyId: companyIdByName.get(d.company) ?? null,
      companyName: d.company,
      roleTitle: getDriveRoleTitle(d),
      location: 'UNPUBLISHED',
      workMode: 'onsite' as const,
      packageMin: minInr,
      packageMax: maxInr,
      currency: 'INR',
      minCgpa: '0.00',
      eligibleDepartments: eligibleDeps,
      deadline: deadlineDate,
      status: isActiveBatch ? ('open' as const) : ('closed' as const),
      description: metaString,
      ctcBreakdown: {
        baseInr: maxInr,
        variableInr: 0,
        joiningBonusInr: 0,
        equityOrEsopInr: 0,
        relocationInr: 0,
        notes: metaString,
      },
      requiredSkills: [],
      preferredSkills: [],
      selectionRounds: [],
      eligibilityRules: {
        minCgpa: 0,
        minTenthPercent: 0,
        minTwelfthPercent: 0,
        maxBacklogs: 10,
        allowedDepartments: eligibleDeps,
        allowedGraduationYears: [d.batch],
        minVerifiedProjects: 0,
        requiredSkills: [],
      },
      backlogPolicy: 'UNPUBLISHED',
      bondDetails: 'UNPUBLISHED',
    };
  });

  const insertedDrives = await db.insert(drives).values(driveRowsToInsert).returning();
  const driveIdByJsonId = new Map<string, number>();
  for (let i = 0; i < dataset.drives.length; i += 1) {
    driveIdByJsonId.set(dataset.drives[i]!.id, insertedDrives[i]!.id);
  }

  // 4. Generate synthetic student cohorts across 2019..2027
  const batchesDesc = Array.from(new Set(dataset.drives.map((d) => d.batch))).sort((a, b) => a - b);
  const offersCountByBatch = new Map<number, number>();
  for (const d of dataset.drives) {
    offersCountByBatch.set(d.batch, (offersCountByBatch.get(d.batch) ?? 0) + d.count_to_seed);
  }

  interface StudentDraft {
    uid: string;
    email: string;
    fullName: string;
    rollNumber: string;
    department: (typeof CAMPUS_DEPARTMENTS)[number];
    graduationYear: number;
    cgpa: string;
    activeBacklogs: number;
    skills: string[];
    academicVerificationStatus: 'verified' | 'pending';
    academicVerifiedByUserId: number | null;
    academicVerifiedByName: string | null;
    academicVerificationNote: string | null;
    bio: string;
  }

  const allStudentDrafts: StudentDraft[] = [];
  let globalStudentCounter = 0;

  for (const batch of batchesDesc) {
    const cohortSize = getBatchCohortSize(batch, offersCountByBatch.get(batch) ?? 0);
    const yy = String(batch).slice(-2);
    const branchCounters = new Map<string, number>();

    for (let i = 0; i < cohortSize; i += 1) {
      const branch = pickBranchForIndex(i);
      const code = DEPARTMENT_TO_SYNTHETIC_CODE[branch] ?? 'GEN';
      const seq = (branchCounters.get(code) ?? 0) + 1;
      branchCounters.set(code, seq);

      const rollNumber = `SYN${yy}${code}${String(seq).padStart(3, '0')}`;
      const isDemoCse = rollNumber === 'SYN27CSE001';
      const isDemoEce = rollNumber === 'SYN27ECE002';
      const isDemoMec = rollNumber === 'SYN27MEC003';

      let email = `${rollNumber.toLowerCase()}@${SYNTHETIC_MAIL_DOMAIN}`;
      let fullName = generateSyntheticStudentName(globalStudentCounter);

      if (isDemoCse) {
        fullName = 'Aarav Deshmukh';
        email = `aarav.deshmukh@${SYNTHETIC_MAIL_DOMAIN}`;
      } else if (isDemoEce) {
        fullName = 'Meera Kulkarni';
        email = `meera.kulkarni@${SYNTHETIC_MAIL_DOMAIN}`;
      } else if (isDemoMec) {
        fullName = 'Rohan Joshi';
        email = `rohan.joshi@${SYNTHETIC_MAIL_DOMAIN}`;
      }

      const cgpaVal = isDemoCse
        ? 8.85
        : isDemoEce
          ? 8.42
          : isDemoMec
            ? 7.55
            : sampleTruncatedNormalCgpa(rng);

      const activeBacklogs = isDemoMec ? 1 : rng() < 0.06 ? 1 : 0;

      const isVerified =
        batch < 2027 || isDemoCse || isDemoEce || (!isDemoMec && i % 3 !== 2);

      allStudentDrafts.push({
        uid: `placify-syn-${rollNumber.toLowerCase()}`,
        email,
        fullName,
        rollNumber,
        department: branch,
        graduationYear: batch,
        cgpa: cgpaVal.toFixed(2),
        activeBacklogs,
        skills: SKILL_BANK_BY_BRANCH[branch] ?? ['Problem Solving', 'Engineering'],
        academicVerificationStatus: isDemoMec ? 'pending' : isVerified ? 'verified' : 'pending',
        academicVerifiedByUserId: isDemoMec ? null : isVerified ? officerUser.id : null,
        academicVerifiedByName: isDemoMec ? null : isVerified ? officerUser.fullName : null,
        academicVerificationNote: isDemoMec
          ? null
          : isVerified
            ? 'source=synthetic; verified cohort demo record'
            : null,
        bio: `source=synthetic; batch=${batch}; department=${branch}`,
      });
      globalStudentCounter += 1;
    }
  }

  // Insert users in chunks
  const userIdByUid = new Map<string, number>();
  for (let i = 0; i < allStudentDrafts.length; i += 250) {
    const chunk = allStudentDrafts.slice(i, i + 250);
    const inserted = await db
      .insert(users)
      .values(
        chunk.map((s) => ({
          uid: s.uid,
          email: s.email,
          fullName: s.fullName,
          passwordHash: officerHashes.sharedStudent,
          role: 'student' as const,
          accountStatus: 'active' as const,
        })),
      )
      .returning({ id: users.id, uid: users.uid });
    for (const row of inserted) {
      userIdByUid.set(row.uid, row.id);
    }
  }

  // Insert students in chunks
  interface PersistedStudent {
    id: number;
    userId: number;
    rollNumber: string;
    department: string;
    graduationYear: number;
    cgpa: string;
    email: string;
    fullName: string;
  }

  const persistedStudents: PersistedStudent[] = [];
  for (let i = 0; i < allStudentDrafts.length; i += 250) {
    const chunk = allStudentDrafts.slice(i, i + 250);
    const inserted = await db
      .insert(students)
      .values(
        chunk.map((s) => ({
          userId: userIdByUid.get(s.uid)!,
          rollNumber: s.rollNumber,
          department: s.department,
          graduationYear: s.graduationYear,
          cgpa: s.cgpa,
          tenthPercentage: '84.00',
          twelfthPercentage: '83.00',
          activeBacklogs: s.activeBacklogs,
          skills: s.skills,
          resumeUrl:
            s.graduationYear === 2027
              ? `https://${SYNTHETIC_MAIL_DOMAIN}/resumes/${s.rollNumber.toLowerCase()}.pdf`
              : null,
          transcriptUrl:
            s.graduationYear === 2027
              ? `https://${SYNTHETIC_MAIL_DOMAIN}/transcripts/${s.rollNumber.toLowerCase()}.pdf`
              : null,
          isEligible: true,
          phone: null,
          bio: s.bio,
          academicVerificationStatus: s.academicVerificationStatus,
          academicVerifiedByUserId: s.academicVerifiedByUserId,
          academicVerifiedByName: s.academicVerifiedByName,
          academicVerificationNote: s.academicVerificationNote,
          academicVerifiedAt:
            s.academicVerificationStatus === 'verified' ? new Date('2026-11-10T10:00:00Z') : null,
        })),
      )
      .returning({
        id: students.id,
        userId: students.userId,
        rollNumber: students.rollNumber,
        department: students.department,
        graduationYear: students.graduationYear,
        cgpa: students.cgpa,
      });

    for (let j = 0; j < inserted.length; j += 1) {
      const row = inserted[j]!;
      const draft = chunk[j]!;
      persistedStudents.push({
        ...row,
        email: draft.email,
        fullName: draft.fullName,
      });
    }
  }

  // Insert privacy consents for all active 2027 users + officers
  const consentUserIds = [
    ...insertedStaffAndRecruiters.map((u) => u.id),
    ...persistedStudents.filter((s) => s.graduationYear === 2027).map((s) => s.userId),
  ];
  await insertInChunks(
    privacyConsents,
    consentUserIds.map((userId) => ({
      userId,
      analyticsOptIn: true,
      employerSharingOptIn: true,
      communicationsOptIn: true,
      aiProcessingOptIn: true,
      policyVersion: '2027.1',
    })),
  );

  // 5. Seed applications & offers strictly matching count_to_seed per drive
  const studentsByBatch = new Map<number, PersistedStudent[]>();
  for (const s of persistedStudents) {
    const arr = studentsByBatch.get(s.graduationYear) ?? [];
    arr.push(s);
    studentsByBatch.set(s.graduationYear, arr);
  }

  const fullTimeAcceptedStudentIds = new Set<number>();
  const internshipAcceptedStudentIds = new Set<number>();

  // Reserve the 3 demo Batch 2027 accounts (SYN27CSE001, SYN27ECE002, SYN27MEC003) from automated 2027 offers
  // so interactive student users start unplaced and can apply/test policies freely.
  const reservedDemoRollNumbers = new Set(['SYN27CSE001', 'SYN27ECE002', 'SYN27MEC003']);

  interface ApplicationDraft {
    studentId: number;
    driveId: number;
    companyName: string;
    roleTitle: string;
    packageAmount: number;
    batch: number;
    type: 'full_time' | 'internship';
    stipendInrPerMonth: number | null;
    joiningDate: Date;
    coverNote: string;
    staffNotes: string;
    letterReference: string;
    ctcBreakdownNotes: string;
  }

  const allOfferDrafts: ApplicationDraft[] = [];

  // Process department-constrained drives BEFORE unconstrained drives per batch so constrained branches aren't exhausted early
  const orderedDrives = [...dataset.drives].sort((a, b) => {
    if (a.batch !== b.batch) return a.batch - b.batch;
    const aRestricted = a.departments_published.length > 0 ? 0 : 1;
    const bRestricted = b.departments_published.length > 0 ? 0 : 1;
    if (aRestricted !== bRestricted) return aRestricted - bRestricted;
    return b.count_to_seed - a.count_to_seed;
  });

  for (const drive of orderedDrives) {
    const dbDriveId = driveIdByJsonId.get(drive.id)!;
    const batchPool = studentsByBatch.get(drive.batch) ?? [];
    const deptSlots = buildDepartmentSlotsForDrive(drive);
    const roleAllocs = buildRoleAllocations(drive);

    // Flatten role assignments to match count_to_seed
    const roleQueue: RoleAllocation[] = [];
    for (const alloc of roleAllocs) {
      for (let k = 0; k < alloc.count; k += 1) {
        roleQueue.push(alloc);
      }
    }
    if (roleQueue.length !== drive.count_to_seed) {
      throw new Error(
        `Role allocation mismatch for ${drive.id}: got ${roleQueue.length}, expected ${drive.count_to_seed}`,
      );
    }

    let roleCursor = 0;
    const usedSet =
      drive.type === 'internship' ? internshipAcceptedStudentIds : fullTimeAcceptedStudentIds;

    for (const slot of deptSlots) {
      const allowedSet = new Set(slot.allowedBranches);
      const candidates = batchPool.filter(
        (s) =>
          allowedSet.has(s.department) &&
          !usedSet.has(s.id) &&
          !(drive.batch === 2027 && reservedDemoRollNumbers.has(s.rollNumber)),
      );

      if (candidates.length < slot.count) {
        throw new Error(
          `Insufficient synthetic students in batch ${drive.batch} (${slot.allowedBranches.join(',')}) for drive ${drive.id}: needed ${slot.count}, available ${candidates.length}`,
        );
      }

      for (let i = 0; i < slot.count; i += 1) {
        const student = candidates[i]!;
        usedSet.add(student.id);
        const roleAlloc = roleQueue[roleCursor]!;
        roleCursor += 1;

        const pkgText =
          roleAlloc.packageAmount > 0
            ? `${(roleAlloc.packageAmount / 100_000).toFixed(2)} LPA`
            : 'UNPUBLISHED';
        const stipendText =
          drive.stipend_inr_per_month !== null
            ? `INR ${drive.stipend_inr_per_month}/mo`
            : 'UNPUBLISHED';

        const provenance = [
          `source=public_data`,
          `student_source=synthetic`,
          `drive_id=${drive.id}`,
          `batch=${drive.batch}`,
          `type=${drive.type}`,
          `dept_source=${slot.deptSource}`,
          `role_split_source=${roleAlloc.roleSplitSource}`,
          `package=${pkgText}`,
          `stipend=${stipendText}`,
          `sources=${drive.sources.join(',')}`,
        ].join('; ');

        allOfferDrafts.push({
          studentId: student.id,
          driveId: dbDriveId,
          companyName: drive.company,
          roleTitle: roleAlloc.roleTitle,
          packageAmount: roleAlloc.packageAmount,
          batch: drive.batch,
          type: drive.type,
          stipendInrPerMonth: drive.stipend_inr_per_month,
          joiningDate: new Date(`${drive.batch}-07-01T00:00:00.000Z`),
          coverNote: `Synthetic cohort application for ${drive.company} (${drive.id}); source=synthetic`,
          staffNotes: provenance,
          letterReference: `GT-${drive.id.toUpperCase()}-${String(roleCursor).padStart(3, '0')} | ${provenance}`,
          ctcBreakdownNotes: provenance,
        });
      }
    }
  }

  // Insert all 3,740 applications and matching 3,740 offers in chunks
  for (let i = 0; i < allOfferDrafts.length; i += 250) {
    const chunk = allOfferDrafts.slice(i, i + 250);
    const insertedApps = await db
      .insert(applications)
      .values(
        chunk.map((item) => ({
          studentId: item.studentId,
          driveId: item.driveId,
          status: 'accepted' as const,
          coverNote: item.coverNote,
          staffNotes: item.staffNotes,
          appliedAt: new Date(`${item.batch - 1}-11-01T09:00:00.000Z`),
          updatedAt: new Date(`${item.batch - 1}-12-15T09:00:00.000Z`),
        })),
      )
      .returning({ id: applications.id });

    await db.insert(offers).values(
      chunk.map((item, idx) => ({
        applicationId: insertedApps[idx]!.id,
        studentId: item.studentId,
        companyName: item.companyName,
        roleTitle: item.roleTitle,
        packageAmount: item.packageAmount,
        currency: 'INR',
        joiningDate: item.joiningDate,
        location: 'UNPUBLISHED',
        status: 'accepted' as const,
        ctcBreakdownSnapshot: {
          baseInr: item.packageAmount,
          variableInr: 0,
          joiningBonusInr: 0,
          equityOrEsopInr: 0,
          relocationInr: 0,
          notes: item.ctcBreakdownNotes,
        },
        letterReference: item.letterReference,
        issuedAt: new Date(`${item.batch - 1}-12-10T09:00:00.000Z`),
        respondedAt: new Date(`${item.batch - 1}-12-15T09:00:00.000Z`),
      })),
    );
  }

  // 6. Seed historicalHires (84 rows, 1 per drive — 0 INR when package is unpublished)
  const historicalHireRows = dataset.drives.map((d) => {
    const { minInr, maxInr } = getDrivePackageRangeInr(d);
    const avgInr =
      d.package_lpa !== null
        ? Math.round(d.package_lpa * 100_000)
        : maxInr > 0
          ? Math.round((minInr + maxInr) / 2)
          : 0;
    const deptLabel =
      d.departments_published.length > 0
        ? d.departments_published.join(', ')
        : 'All B.E. Branches (synthetic)';

    return {
      companyId: companyIdByName.get(d.company)!,
      academicYear: d.batch,
      department: deptLabel,
      hiresCount: d.count_to_seed,
      avgCtcInr: avgInr,
      highestCtcInr: maxInr,
      minCgpaCutoff: '0.00',
    };
  });
  await insertInChunks(historicalHires, historicalHireRows);

  // 7. Demo portfolio projects, achievements, and documents on Batch 2027 interactive demo student SYN27CSE001
  const demoStudentCse = persistedStudents.find((s) => s.rollNumber === 'SYN27CSE001');
  const demoStudentEce = persistedStudents.find((s) => s.rollNumber === 'SYN27ECE002');
  if (demoStudentCse) {
    const samplePdfB64 = Buffer.from(
      '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n%%EOF\n',
      'utf8',
    ).toString('base64');

    await db.insert(studentProjects).values([
      {
        studentId: demoStudentCse.id,
        title: 'Campus Event Scheduler (Synthetic Demo)',
        role: 'Full-Stack Developer',
        techStack: ['TypeScript', 'PostgreSQL', 'React'],
        summary:
          'source=synthetic; academic capstone project demonstrating relational timetabling and REST APIs.',
        impactMetric: 'Synthetic capstone demo',
        repoUrl: `https://${SYNTHETIC_MAIL_DOMAIN}/projects/syn27cse001-scheduler`,
        liveUrl: null,
        verificationStatus: 'verified',
        verifiedByUserId: officerUser.id,
        verifiedByName: officerUser.fullName,
        verificationNote: 'Verified synthetic demo record',
        verifiedAt: new Date('2026-11-10T10:00:00Z'),
      },
      {
        studentId: demoStudentCse.id,
        title: 'Distributed Telemetry Collector (Synthetic Pending)',
        role: 'Backend Lead',
        techStack: ['Node.js', 'SQL', 'Docker'],
        summary:
          'source=synthetic; awaiting Faculty Verification Desk review for Batch 2027 placement cycle.',
        impactMetric: 'Pending verification',
        repoUrl: `https://${SYNTHETIC_MAIL_DOMAIN}/projects/syn27cse001-telemetry`,
        liveUrl: null,
        verificationStatus: 'pending',
      },
    ]);

    await db.insert(studentAchievements).values([
      {
        studentId: demoStudentCse.id,
        title: 'University Coding Challenge Finalist (Synthetic Demo)',
        category: 'competition',
        issuer: 'KLE Technological University (Synthetic Demo)',
        achievedDate: 'Oct 2026',
        credentialUrl: null,
        description: 'source=synthetic; pending faculty verifier credential check.',
        verificationStatus: 'pending',
      },
    ]);

    await db.insert(studentDocuments).values([
      {
        studentId: demoStudentCse.id,
        docType: 'resume',
        fileName: `${demoStudentCse.rollNumber}_Resume_2027.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: samplePdfB64.length,
        contentBase64: samplePdfB64,
        verificationStatus: 'verified',
        verifiedByUserId: officerUser.id,
        verifiedByName: officerUser.fullName,
        verificationNote: 'Verified synthetic demo resume PDF',
        verifiedAt: new Date('2026-11-10T10:00:00Z'),
      },
      {
        studentId: demoStudentCse.id,
        docType: 'transcript',
        fileName: `${demoStudentCse.rollNumber}_Transcript_2027.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: samplePdfB64.length,
        contentBase64: samplePdfB64,
        verificationStatus: 'pending',
      },
    ]);

    const infosysDriveId = driveIdByJsonId.get('2027-infosys');
    if (infosysDriveId) {
      await db.insert(candidateShortlists).values({
        recruiterUserId: infosysRecruiterUser.id,
        companyName: 'Infosys',
        studentId: demoStudentCse.id,
        note: 'source=synthetic; Batch 2027 Digital Engineer Specialist shortlist demo',
      });
      await db.insert(candidateInvites).values({
        recruiterUserId: infosysRecruiterUser.id,
        recruiterName: infosysRecruiterUser.fullName,
        companyName: 'Infosys',
        driveId: infosysDriveId,
        studentId: demoStudentCse.id,
        message: 'source=synthetic; Invited to apply for Infosys Digital Engineer Specialist (7 LPA).',
        status: 'pending',
      });
    }
  }

  if (demoStudentEce) {
    await db.insert(studentProjects).values({
      studentId: demoStudentEce.id,
      title: 'VLSI Timing Analyzer Lab (Synthetic Demo)',
      role: 'RTL Verification',
      techStack: ['Verilog', 'Python', 'Embedded C'],
      summary: 'source=synthetic; verified ECE project for Batch 2027 student showcase.',
      verificationStatus: 'verified',
      verifiedByUserId: officerUser.id,
      verifiedByName: officerUser.fullName,
      verificationNote: 'Verified synthetic demo record',
      verifiedAt: new Date('2026-11-10T10:00:00Z'),
    });
  }

  // 8. Placement Policy, Platform Settings, and Announcements strictly grounded in 2027 drives
  await db.insert(placementPolicies).values({
    standardMaxInr: 999_999,
    dreamMinInr: 1_000_000,
    superDreamMinInr: 2_000_000,
    maxActiveApplications: 5,
    upgradeMultiplier: '1.40',
    allowDreamUpgradeFromStandard: true,
    allowSuperDreamUpgradeFromDream: true,
    lockOnSuperDream: true,
    updatedByUserId: adminUser.id,
    updatedByName: adminUser.fullName,
  });

  await db.insert(platformSettings).values({
    enableGuidanceBot: true,
    enableStudentSelfSignup: true,
    enableRecruiterInvites: true,
    maintenanceBanner: null,
    updatedByUserId: adminUser.id,
    updatedByName: adminUser.fullName,
  });

  await db.insert(announcements).values([
    {
      authorUserId: officerUser.id,
      authorName: officerUser.fullName,
      authorRole: 'staff',
      companyName: 'Infosys',
      title: 'Batch 2027 Placement Update: Infosys Roles (3.6 / 7 / 11 LPA)',
      message:
        'Published selections: System Engineer (143 · 3.6 LPA), Digital Engineer Specialist (23 · 7 LPA), Specialist Programmer - L1 (20 · 11 LPA). source=public_data (linkedin_screenshot_user_supplied_2026-11-21).',
      priority: 'important',
      targetScope: 'all',
      targetDriveId: driveIdByJsonId.get('2027-infosys') ?? null,
      actionUrl: '/drives',
      pinned: true,
    },
    {
      authorUserId: adminUser.id,
      authorName: adminUser.fullName,
      authorRole: 'admin',
      companyName: 'Texas Instruments',
      title: 'Batch 2027 Internship Update: Texas Instruments Layout Intern',
      message:
        '15 students selected for Layout Intern (Stipend ₹45,000/month; internship selection only, full-time package unpublished). source=public_data (linkedin_screenshot_user_supplied_2026-11-21).',
      priority: 'normal',
      targetScope: 'all',
      targetDriveId: driveIdByJsonId.get('2027-texas-instruments') ?? null,
      actionUrl: '/drives',
      pinned: false,
    },
  ]);

  if (demoStudentCse) {
    await db.insert(notifications).values({
      userId: demoStudentCse.userId,
      category: 'announcement',
      title: '2027 Batch Placement Trends Published',
      message:
        'Explore verified 2019–2027 KLE Tech placement counts, NIRF UG-4 benchmarks, and open Batch 2027 drives on your Placify dashboard.',
      actionUrl: '/?tab=trends',
    });
  }
}

export interface GroundTruthVerificationReport {
  totalDrives: number;
  totalOffers: number;
  allMatched: boolean;
  verificationRows: Array<{
    driveId: string;
    batch: number;
    company: string;
    type: string;
    offersCreated: number;
    countToSeed: number;
    matched: boolean;
  }>;
  reconciliationRows: Array<{
    batch: number;
    drivesCount: number;
    sumCountToSeed: number;
  }>;
  officerNameReuseCount: number;
  studentsWithMultipleAcceptedFullTimeOffers: number;
  internshipFullTimeLeakCount: number;
}

export async function verifyGroundTruthSeedInDb(): Promise<GroundTruthVerificationReport> {
  const dataset = getGroundTruthSeedDataset();
  const driveRows = await db.select({ id: drives.id, description: drives.description }).from(drives);
  const offerCountByDriveRes = await db.execute<{
    drive_id: number;
    cnt: number;
  }>(sql`
    SELECT a.drive_id, count(*)::int AS cnt
    FROM offers o
    INNER JOIN applications a ON o.application_id = a.id
    GROUP BY a.drive_id
  `);

  const countByDbDriveId = new Map<number, number>();
  for (const r of offerCountByDriveRes.rows) {
    countByDbDriveId.set(Number(r.drive_id), Number(r.cnt));
  }

  const dbDriveIdByJsonId = new Map<string, number>();
  for (const row of driveRows) {
    const match = row.description.match(/drive_id=([^;]+)/);
    if (match?.[1]) {
      dbDriveIdByJsonId.set(match[1].trim(), row.id);
    }
  }

  const verificationRows = dataset.drives.map((d) => {
    const dbDriveId = dbDriveIdByJsonId.get(d.id);
    const offersCreated = dbDriveId !== undefined ? (countByDbDriveId.get(dbDriveId) ?? 0) : 0;
    return {
      driveId: d.id,
      batch: d.batch,
      company: d.company,
      type: d.type,
      offersCreated,
      countToSeed: d.count_to_seed,
      matched: offersCreated === d.count_to_seed,
    };
  });

  const batchMap = new Map<number, { drivesCount: number; sumCountToSeed: number }>();
  for (const d of dataset.drives) {
    const entry = batchMap.get(d.batch) ?? { drivesCount: 0, sumCountToSeed: 0 };
    entry.drivesCount += 1;
    entry.sumCountToSeed += d.count_to_seed;
    batchMap.set(d.batch, entry);
  }
  const reconciliationRows = Array.from(batchMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([batch, stat]) => ({ batch, ...stat }));

  const officerLeakRes = await db.execute<{ cnt: number }>(sql`
    SELECT count(*)::int AS cnt
    FROM students s
    INNER JOIN users u ON s.user_id = u.id
    WHERE lower(u.full_name) IN (
      'dr. arvind deshpande',
      'kavita hegde',
      'prof. suresh kamath',
      'dr. pramod bhat'
    )
  `);

  const multiFullTimeRes = await db.execute<{ cnt: number }>(sql`
    SELECT count(*)::int AS cnt FROM (
      SELECT student_id
      FROM offers
      WHERE status = 'accepted'
        AND COALESCE(letter_reference, '') NOT ILIKE '%type=internship%'
      GROUP BY student_id
      HAVING count(*) > 1
    ) t
  `);

  const internshipLeakRes = await db.execute<{ cnt: number }>(sql`
    SELECT count(*)::int AS cnt
    FROM offers o
    INNER JOIN applications a ON o.application_id = a.id
    INNER JOIN drives d ON a.drive_id = d.id
    WHERE d.description ILIKE '%type=internship%'
      AND COALESCE(o.letter_reference, '') NOT ILIKE '%type=internship%'
  `);

  const totalOffersRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(offers);

  return {
    totalDrives: driveRows.length,
    totalOffers: totalOffersRes[0]?.cnt ?? 0,
    allMatched:
      verificationRows.every((r) => r.matched) &&
      driveRows.length === GROUND_TRUTH_TOTAL_DRIVES &&
      (totalOffersRes[0]?.cnt ?? 0) === GROUND_TRUTH_TOTAL_OFFERS,
    verificationRows,
    reconciliationRows,
    officerNameReuseCount: Number(officerLeakRes.rows[0]?.cnt ?? 0),
    studentsWithMultipleAcceptedFullTimeOffers: Number(multiFullTimeRes.rows[0]?.cnt ?? 0),
    internshipFullTimeLeakCount: Number(internshipLeakRes.rows[0]?.cnt ?? 0),
  };
}

export async function isGroundTruthSeeded(): Promise<boolean> {
  const [marker, driveCountRes, offerCountRes] = await Promise.all([
    db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, GROUND_TRUTH_MARKER_UID))
      .limit(1),
    db.select({ cnt: sql<number>`count(*)::int` }).from(drives),
    db.select({ cnt: sql<number>`count(*)::int` }).from(offers),
  ]);
  return (
    marker.length > 0 &&
    (driveCountRes[0]?.cnt ?? 0) >= GROUND_TRUTH_TOTAL_DRIVES &&
    (offerCountRes[0]?.cnt ?? 0) >= GROUND_TRUTH_TOTAL_OFFERS
  );
}
