import { and, desc, eq, gte, inArray, isNull } from 'drizzle-orm';
import type {
  AdminPolicyOverviewResponse,
  CreateStudentWaiverInput,
  DrivePolicyCheck,
  OfferUpgradeDelta,
  PlacementPolicyConfig,
  PlacementTier,
  StudentPlacementTier,
  StudentPolicySnapshot,
  StudentPolicyWaiverRecord,
  TalentPlacementFlag,
  UpdatePlacementPolicyInput,
  UserSummary,
} from '../../contracts/index.ts';
import { db } from '../../db/index.ts';
import {
  applications,
  offers,
  placementPolicies,
  studentPolicyWaivers,
  students,
  users,
} from '../../db/schema.ts';
import { CACHE_KEYS, serverCache } from '../cache.ts';
import { InternalServerError, NotFoundError } from '../errors.ts';
import { logger } from '../logger.ts';
import { recordAuditLog } from '../repositories/operations-repository.ts';

export const DEFAULT_PLACEMENT_POLICY: Omit<PlacementPolicyConfig, 'id' | 'updatedAt'> = {
  standardMaxInr: 999_999,
  dreamMinInr: 1_000_000,
  superDreamMinInr: 2_000_000,
  maxActiveApplications: 5,
  upgradeMultiplier: 1.4,
  allowDreamUpgradeFromStandard: true,
  allowSuperDreamUpgradeFromDream: true,
  lockOnSuperDream: true,
  updatedByName: 'Training & Placement Cell',
};

const INACTIVE_APPLICATION_STATUSES = new Set(['rejected', 'withdrawn']);

export function isActiveApplicationStatus(status: string): boolean {
  return !INACTIVE_APPLICATION_STATUSES.has(status);
}

export function formatTierLabel(tier: PlacementTier | StudentPlacementTier): string {
  switch (tier) {
    case 'super_dream':
      return 'Super-Dream';
    case 'dream':
      return 'Dream';
    case 'standard':
      return 'Standard';
    default:
      return 'Unplaced';
  }
}

export function classifyCompensationTier(
  ctcInr: number,
  policy: Pick<PlacementPolicyConfig, 'dreamMinInr' | 'superDreamMinInr'>,
): PlacementTier {
  if (ctcInr >= policy.superDreamMinInr) {
    return 'super_dream';
  }
  if (ctcInr >= policy.dreamMinInr) {
    return 'dream';
  }
  return 'standard';
}

export interface AcceptedOfferBaseline {
  offerId: number;
  companyName: string;
  packageAmount: number;
}

export interface WaiverSummary {
  extraApplicationsAllowed: number;
  allowUpgradeBypass: boolean;
  reason: string;
}

export function computeStudentPolicySnapshot(params: {
  policy: PlacementPolicyConfig;
  acceptedOffer: AcceptedOfferBaseline | null;
  activeApplicationsCount: number;
  activeWaivers: WaiverSummary[];
}): StudentPolicySnapshot {
  const { policy, acceptedOffer, activeApplicationsCount, activeWaivers } = params;

  const extraWaiverSlots = activeWaivers.reduce(
    (sum, w) => sum + Math.max(0, w.extraApplicationsAllowed),
    0,
  );
  const hasUpgradeBypassWaiver = activeWaivers.some((w) => w.allowUpgradeBypass);
  const activeWaiverReason = activeWaivers[0]?.reason ?? null;

  const baseApplicationCap = policy.maxActiveApplications;
  const effectiveApplicationCap = baseApplicationCap + extraWaiverSlots;
  const remainingApplicationSlots = Math.max(0, effectiveApplicationCap - activeApplicationsCount);

  const currentTier: StudentPlacementTier = acceptedOffer
    ? classifyCompensationTier(acceptedOffer.packageAmount, policy)
    : 'unplaced';

  const isLockedBySuperDream =
    currentTier === 'super_dream' && policy.lockOnSuperDream && !hasUpgradeBypassWaiver;

  let eligibleTargetTiers: PlacementTier[] = [];
  if (hasUpgradeBypassWaiver) {
    eligibleTargetTiers = ['standard', 'dream', 'super_dream'];
  } else if (currentTier === 'unplaced') {
    eligibleTargetTiers = ['standard', 'dream', 'super_dream'];
  } else if (currentTier === 'standard') {
    eligibleTargetTiers = [
      ...(policy.allowDreamUpgradeFromStandard ? (['dream'] as const) : []),
      'super_dream',
    ];
  } else if (currentTier === 'dream') {
    eligibleTargetTiers = policy.allowSuperDreamUpgradeFromDream ? ['super_dream'] : [];
  } else if (currentTier === 'super_dream') {
    eligibleTargetTiers = policy.lockOnSuperDream ? [] : ['super_dream'];
  }

  const requiredMinCtcForUpgrade =
    acceptedOffer && !hasUpgradeBypassWaiver && !isLockedBySuperDream
      ? Math.ceil(acceptedOffer.packageAmount * policy.upgradeMultiplier)
      : null;

  let policySummaryText = '';
  if (isLockedBySuperDream && acceptedOffer) {
    const lpa = (acceptedOffer.packageAmount / 100_000).toFixed(2);
    policySummaryText = `Locked on ${acceptedOffer.companyName} (₹${lpa} LPA · Super-Dream). Campus applications concluded.`;
  } else if (hasUpgradeBypassWaiver && activeWaiverReason) {
    policySummaryText = `Placement Cell waiver active (${effectiveApplicationCap} max slots · upgrade bypass granted).`;
  } else if (currentTier === 'unplaced') {
    policySummaryText = `Unplaced cohort · ${remainingApplicationSlots} of ${effectiveApplicationCap} active application slots remaining across all tiers.`;
  } else if (acceptedOffer) {
    const minLpa =
      requiredMinCtcForUpgrade !== null
        ? (requiredMinCtcForUpgrade / 100_000).toFixed(2)
        : null;
    const tierTargets =
      eligibleTargetTiers.length > 0
        ? eligibleTargetTiers.map(formatTierLabel).join(' or ')
        : 'none';
    policySummaryText =
      minLpa !== null
        ? `${formatTierLabel(currentTier)} offer accepted · Eligible for ${tierTargets} upgrades (≥ ₹${minLpa} LPA · ${policy.upgradeMultiplier.toFixed(2)}x rule).`
        : `${formatTierLabel(currentTier)} offer accepted · Eligible tiers: ${tierTargets}.`;
  }

  return {
    currentTier,
    acceptedOfferCompany: acceptedOffer?.companyName ?? null,
    acceptedOfferPackageInr: acceptedOffer?.packageAmount ?? null,
    activeApplicationsCount,
    baseApplicationCap,
    extraWaiverSlots,
    effectiveApplicationCap,
    remainingApplicationSlots,
    eligibleTargetTiers,
    requiredMinCtcForUpgrade,
    isLockedBySuperDream,
    hasUpgradeBypassWaiver,
    activeWaiverReason,
    policySummaryText,
  };
}

export function evaluateDrivePolicyEligibility(params: {
  policy: PlacementPolicyConfig;
  snapshot: StudentPolicySnapshot;
  drivePackageMax: number;
}): DrivePolicyCheck {
  const { policy, snapshot, drivePackageMax } = params;
  const driveTier = classifyCompensationTier(drivePackageMax, policy);
  const reasons: string[] = [];

  if (snapshot.activeApplicationsCount >= snapshot.effectiveApplicationCap) {
    reasons.push(
      `Active application cap reached (${snapshot.activeApplicationsCount}/${snapshot.effectiveApplicationCap}). Withdraw an inactive slot or request a Placement Cell waiver.`,
    );
  }

  if (snapshot.isLockedBySuperDream) {
    const lpa = snapshot.acceptedOfferPackageInr
      ? (snapshot.acceptedOfferPackageInr / 100_000).toFixed(2)
      : '—';
    reasons.push(
      `Super-Dream lock active after accepting ${snapshot.acceptedOfferCompany ?? 'offer'} (₹${lpa} LPA).`,
    );
  } else if (
    snapshot.currentTier !== 'unplaced' &&
    !snapshot.hasUpgradeBypassWaiver &&
    drivePackageMax > 0
  ) {
    if (!snapshot.eligibleTargetTiers.includes(driveTier)) {
      const targetText =
        snapshot.eligibleTargetTiers.length > 0
          ? snapshot.eligibleTargetTiers.map(formatTierLabel).join(' / ')
          : 'no further';
      reasons.push(
        `Placed in ${formatTierLabel(snapshot.currentTier)} tier; policy restricts upgrades to ${targetText} drives (${formatTierLabel(driveTier)} blocked).`,
      );
    } else if (
      snapshot.requiredMinCtcForUpgrade !== null &&
      drivePackageMax < snapshot.requiredMinCtcForUpgrade
    ) {
      const reqLpa = (snapshot.requiredMinCtcForUpgrade / 100_000).toFixed(2);
      reasons.push(
        `Drive CTC ceiling is below the ${policy.upgradeMultiplier.toFixed(2)}x upgrade floor (requires ≥ ₹${reqLpa} LPA).`,
      );
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    driveTier,
    activeApplicationsCount: snapshot.activeApplicationsCount,
    effectiveApplicationCap: snapshot.effectiveApplicationCap,
    acceptedCtcInr: snapshot.acceptedOfferPackageInr,
    requiredMinCtcForUpgrade: snapshot.requiredMinCtcForUpgrade,
    hasActiveWaiver: snapshot.extraWaiverSlots > 0 || snapshot.hasUpgradeBypassWaiver,
  };
}

export function computeOfferUpgradeDelta(params: {
  policy: PlacementPolicyConfig;
  offerId: number;
  offerPackageAmount: number;
  acceptedOffer: AcceptedOfferBaseline | null;
  hasUpgradeBypassWaiver: boolean;
}): OfferUpgradeDelta | null {
  const { policy, offerId, offerPackageAmount, acceptedOffer, hasUpgradeBypassWaiver } = params;
  if (!acceptedOffer || acceptedOffer.offerId === offerId) {
    return null;
  }

  const deltaInr = offerPackageAmount - acceptedOffer.packageAmount;
  const multiplier =
    acceptedOffer.packageAmount > 0
      ? Number((offerPackageAmount / acceptedOffer.packageAmount).toFixed(2))
      : 1;

  const currentTier = classifyCompensationTier(acceptedOffer.packageAmount, policy);
  const newTier = classifyCompensationTier(offerPackageAmount, policy);

  let tierTransitionAllowed = true;
  if (!hasUpgradeBypassWaiver) {
    if (currentTier === 'super_dream' && policy.lockOnSuperDream) {
      tierTransitionAllowed = false;
    } else if (currentTier === 'dream') {
      tierTransitionAllowed = policy.allowSuperDreamUpgradeFromDream && newTier === 'super_dream';
    } else if (currentTier === 'standard') {
      tierTransitionAllowed =
        newTier === 'super_dream' ||
        (policy.allowDreamUpgradeFromStandard && newTier === 'dream');
    }
  }

  const multiplierAllowed =
    hasUpgradeBypassWaiver || multiplier >= policy.upgradeMultiplier;

  return {
    existingAcceptedCompany: acceptedOffer.companyName,
    existingAcceptedInr: acceptedOffer.packageAmount,
    deltaInr,
    multiplier,
    meetsUpgradeRule: tierTransitionAllowed && multiplierAllowed,
    blocksFutureApplications: newTier === 'super_dream' && policy.lockOnSuperDream,
  };
}

export function computeTalentEligibilityFlag(params: {
  policy: PlacementPolicyConfig;
  snapshot: StudentPolicySnapshot;
}): TalentPlacementFlag {
  const { snapshot } = params;

  if (snapshot.isLockedBySuperDream) {
    return {
      tierStatus: 'capped',
      eligibleForUpgrade: false,
      label: 'Super-Dream Locked',
    };
  }

  if (snapshot.activeApplicationsCount >= snapshot.effectiveApplicationCap) {
    return {
      tierStatus: 'capped',
      eligibleForUpgrade: false,
      label: `App Cap Reached (${snapshot.activeApplicationsCount}/${snapshot.effectiveApplicationCap})`,
    };
  }

  if (snapshot.currentTier === 'unplaced') {
    return {
      tierStatus: 'unplaced',
      eligibleForUpgrade: true,
      label: 'Unplaced · Open to Offers',
    };
  }

  if (snapshot.currentTier === 'standard') {
    const canUpgrade = snapshot.eligibleTargetTiers.length > 0;
    return {
      tierStatus: 'standard_placed',
      eligibleForUpgrade: canUpgrade,
      label: canUpgrade ? 'Standard Placed · Dream Eligible' : 'Standard Placed',
    };
  }

  if (snapshot.currentTier === 'dream') {
    const canUpgrade = snapshot.eligibleTargetTiers.includes('super_dream');
    return {
      tierStatus: 'dream_placed',
      eligibleForUpgrade: canUpgrade,
      label: canUpgrade ? 'Dream Placed · Super-Dream Eligible' : 'Dream Placed',
    };
  }

  return {
    tierStatus: 'capped',
    eligibleForUpgrade: false,
    label: 'Super-Dream Placed',
  };
}

function toPolicyConfig(row: typeof placementPolicies.$inferSelect): PlacementPolicyConfig {
  return {
    id: row.id,
    standardMaxInr: row.standardMaxInr,
    dreamMinInr: row.dreamMinInr,
    superDreamMinInr: row.superDreamMinInr,
    maxActiveApplications: row.maxActiveApplications,
    upgradeMultiplier: Number(row.upgradeMultiplier),
    allowDreamUpgradeFromStandard: row.allowDreamUpgradeFromStandard,
    allowSuperDreamUpgradeFromDream: row.allowSuperDreamUpgradeFromDream,
    lockOnSuperDream: row.lockOnSuperDream,
    updatedByName: row.updatedByName ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getActivePlacementPolicy(): Promise<PlacementPolicyConfig> {
  return serverCache.getOrLoad(
    CACHE_KEYS.ACTIVE_POLICY,
    async () => {
      try {
        const existing = await db
          .select()
          .from(placementPolicies)
          .orderBy(desc(placementPolicies.id))
          .limit(1);

        if (existing[0]) {
          return toPolicyConfig(existing[0]);
        }

        const inserted = await db
          .insert(placementPolicies)
          .values({
            standardMaxInr: DEFAULT_PLACEMENT_POLICY.standardMaxInr,
            dreamMinInr: DEFAULT_PLACEMENT_POLICY.dreamMinInr,
            superDreamMinInr: DEFAULT_PLACEMENT_POLICY.superDreamMinInr,
            maxActiveApplications: DEFAULT_PLACEMENT_POLICY.maxActiveApplications,
            upgradeMultiplier: DEFAULT_PLACEMENT_POLICY.upgradeMultiplier.toFixed(2),
            allowDreamUpgradeFromStandard: DEFAULT_PLACEMENT_POLICY.allowDreamUpgradeFromStandard,
            allowSuperDreamUpgradeFromDream: DEFAULT_PLACEMENT_POLICY.allowSuperDreamUpgradeFromDream,
            lockOnSuperDream: DEFAULT_PLACEMENT_POLICY.lockOnSuperDream,
            updatedByName: DEFAULT_PLACEMENT_POLICY.updatedByName,
          })
          .returning();

        const row = inserted[0];
        if (!row) {
          throw new InternalServerError('Unable to initialize default placement policy');
        }
        return toPolicyConfig(row);
      } catch (err: unknown) {
        if (err instanceof InternalServerError) throw err;
        logger.error({ err }, 'Database query failed in getActivePlacementPolicy');
        throw new InternalServerError('Unable to load placement policy configuration', { cause: err });
      }
    },
    30_000,
  );
}

export async function updatePlacementPolicyRecord(
  actor: UserSummary,
  input: UpdatePlacementPolicyInput,
): Promise<PlacementPolicyConfig> {
  try {
    const current = await getActivePlacementPolicy();
    const updated = await db
      .update(placementPolicies)
      .set({
        standardMaxInr: input.standardMaxInr,
        dreamMinInr: input.dreamMinInr,
        superDreamMinInr: input.superDreamMinInr,
        maxActiveApplications: input.maxActiveApplications,
        upgradeMultiplier: input.upgradeMultiplier.toFixed(2),
        allowDreamUpgradeFromStandard: input.allowDreamUpgradeFromStandard,
        allowSuperDreamUpgradeFromDream: input.allowSuperDreamUpgradeFromDream,
        lockOnSuperDream: input.lockOnSuperDream,
        updatedByUserId: actor.id,
        updatedByName: actor.fullName,
        updatedAt: new Date(),
      })
      .where(eq(placementPolicies.id, current.id))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new InternalServerError('Policy update returned empty row');
    }

    const config = toPolicyConfig(row);
    serverCache.set(CACHE_KEYS.ACTIVE_POLICY, config, 30_000);

    await recordAuditLog({
      actor,
      action: 'PLACEMENT_POLICY_UPDATED',
      entityType: 'placement_policy',
      entityId: config.id,
      summary: `Updated campus policy: Standard ≤ ₹${(config.standardMaxInr / 100_000).toFixed(2)}L, Dream ≥ ₹${(config.dreamMinInr / 100_000).toFixed(2)}L, Super-Dream ≥ ₹${(config.superDreamMinInr / 100_000).toFixed(2)}L, Max Active Apps ${config.maxActiveApplications}, Upgrade ${config.upgradeMultiplier.toFixed(2)}x.`,
    });

    return config;
  } catch (err: unknown) {
    if (err instanceof InternalServerError) throw err;
    logger.error({ err }, 'Database query failed in updatePlacementPolicyRecord');
    throw new InternalServerError('Unable to update placement policy', { cause: err });
  }
}

export async function listStudentWaivers(): Promise<StudentPolicyWaiverRecord[]> {
  try {
    const rows = await db
      .select({
        waiver: studentPolicyWaivers,
        student: students,
        user: users,
      })
      .from(studentPolicyWaivers)
      .innerJoin(students, eq(studentPolicyWaivers.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .orderBy(desc(studentPolicyWaivers.createdAt));

    return rows.map((row) => ({
      id: row.waiver.id,
      studentId: row.waiver.studentId,
      studentName: row.user.fullName,
      studentRollNumber: row.student.rollNumber,
      studentDepartment: row.student.department,
      extraApplicationsAllowed: row.waiver.extraApplicationsAllowed,
      allowUpgradeBypass: row.waiver.allowUpgradeBypass,
      reason: row.waiver.reason,
      grantedByName: row.waiver.grantedByName,
      isActive: row.waiver.isActive,
      createdAt: row.waiver.createdAt.toISOString(),
      revokedAt: row.waiver.revokedAt ? row.waiver.revokedAt.toISOString() : null,
    }));
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in listStudentWaivers');
    throw new InternalServerError('Unable to load student policy waivers', { cause: err });
  }
}

export async function createStudentWaiverRecord(
  actor: UserSummary,
  input: CreateStudentWaiverInput,
): Promise<StudentPolicyWaiverRecord> {
  try {
    const studentRows = await db
      .select({
        student: students,
        user: users,
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .where(and(eq(students.id, input.studentId), isNull(users.deletedAt)))
      .limit(1);

    const target = studentRows[0];
    if (!target) {
      throw new NotFoundError('Referenced student profile not found');
    }

    const inserted = await db
      .insert(studentPolicyWaivers)
      .values({
        studentId: input.studentId,
        extraApplicationsAllowed: input.extraApplicationsAllowed,
        allowUpgradeBypass: input.allowUpgradeBypass,
        reason: input.reason.trim(),
        grantedByUserId: actor.id,
        grantedByName: actor.fullName,
        isActive: true,
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new InternalServerError('Failed to create student policy waiver');
    }

    await recordAuditLog({
      actor,
      action: 'POLICY_WAIVER_GRANTED',
      entityType: 'student_policy_waiver',
      entityId: row.id,
      summary: `Granted policy waiver to ${target.user.fullName} (${target.student.rollNumber}): +${row.extraApplicationsAllowed} active slots${row.allowUpgradeBypass ? ', upgrade bypass enabled' : ''} — "${row.reason}".`,
    });

    return {
      id: row.id,
      studentId: row.studentId,
      studentName: target.user.fullName,
      studentRollNumber: target.student.rollNumber,
      studentDepartment: target.student.department,
      extraApplicationsAllowed: row.extraApplicationsAllowed,
      allowUpgradeBypass: row.allowUpgradeBypass,
      reason: row.reason,
      grantedByName: row.grantedByName,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      revokedAt: null,
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError || err instanceof InternalServerError) throw err;
    logger.error({ err, input }, 'Database query failed in createStudentWaiverRecord');
    throw new InternalServerError('Unable to grant student policy waiver', { cause: err });
  }
}

export async function revokeStudentWaiverRecord(
  actor: UserSummary,
  waiverId: number,
): Promise<StudentPolicyWaiverRecord> {
  try {
    const updated = await db
      .update(studentPolicyWaivers)
      .set({
        isActive: false,
        revokedAt: new Date(),
      })
      .where(eq(studentPolicyWaivers.id, waiverId))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Policy waiver record not found');
    }

    const studentRows = await db
      .select({
        student: students,
        user: users,
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .where(eq(students.id, row.studentId))
      .limit(1);

    const target = studentRows[0];

    await recordAuditLog({
      actor,
      action: 'POLICY_WAIVER_REVOKED',
      entityType: 'student_policy_waiver',
      entityId: row.id,
      summary: `Revoked policy waiver #${row.id} for ${target?.user.fullName ?? `Student #${row.studentId}`}.`,
    });

    return {
      id: row.id,
      studentId: row.studentId,
      studentName: target?.user.fullName ?? 'Student',
      studentRollNumber: target?.student.rollNumber ?? '',
      studentDepartment: target?.student.department ?? '',
      extraApplicationsAllowed: row.extraApplicationsAllowed,
      allowUpgradeBypass: row.allowUpgradeBypass,
      reason: row.reason,
      grantedByName: row.grantedByName,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    };
  } catch (err: unknown) {
    if (err instanceof NotFoundError) throw err;
    logger.error({ err, waiverId }, 'Database query failed in revokeStudentWaiverRecord');
    throw new InternalServerError('Unable to revoke policy waiver', { cause: err });
  }
}

export interface StudentPolicyDataBundle {
  acceptedOffer: AcceptedOfferBaseline | null;
  activeApplicationsCount: number;
  activeWaivers: WaiverSummary[];
  snapshot: StudentPolicySnapshot;
}

export async function getStudentPolicyContextMap(
  policy: PlacementPolicyConfig,
  restrictStudentIds?: number[],
): Promise<Map<number, StudentPolicyDataBundle>> {
  if (restrictStudentIds && restrictStudentIds.length === 0) {
    return new Map();
  }

  const [appRows, offerRows, waiverRows] = await Promise.all([
    restrictStudentIds && restrictStudentIds.length > 0
      ? db
          .select({
            studentId: applications.studentId,
            status: applications.status,
          })
          .from(applications)
          .where(
            and(
              inArray(applications.studentId, restrictStudentIds),
              isNull(applications.deletedAt),
            ),
          )
      : db
          .select({
            studentId: applications.studentId,
            status: applications.status,
          })
          .from(applications)
          .where(isNull(applications.deletedAt)),
    restrictStudentIds && restrictStudentIds.length > 0
      ? db
          .select({
            id: offers.id,
            studentId: offers.studentId,
            companyName: offers.companyName,
            packageAmount: offers.packageAmount,
            status: offers.status,
            letterReference: offers.letterReference,
          })
          .from(offers)
          .where(
            and(
              inArray(offers.studentId, restrictStudentIds),
              eq(offers.status, 'accepted'),
            ),
          )
      : db
          .select({
            id: offers.id,
            studentId: offers.studentId,
            companyName: offers.companyName,
            packageAmount: offers.packageAmount,
            status: offers.status,
            letterReference: offers.letterReference,
          })
          .from(offers)
          .where(eq(offers.status, 'accepted')),
    restrictStudentIds && restrictStudentIds.length > 0
      ? db
          .select()
          .from(studentPolicyWaivers)
          .where(
            and(
              inArray(studentPolicyWaivers.studentId, restrictStudentIds),
              eq(studentPolicyWaivers.isActive, true),
            ),
          )
      : db
          .select()
          .from(studentPolicyWaivers)
          .where(eq(studentPolicyWaivers.isActive, true)),
  ]);

  const activeCountMap = new Map<number, number>();
  for (const app of appRows) {
    if (isActiveApplicationStatus(app.status)) {
      activeCountMap.set(app.studentId, (activeCountMap.get(app.studentId) ?? 0) + 1);
    }
  }

  const bestOfferMap = new Map<number, AcceptedOfferBaseline>();
  for (const offer of offerRows) {
    if (offer.packageAmount <= 0 || /type=internship/i.test(offer.letterReference ?? '')) {
      continue;
    }
    const existing = bestOfferMap.get(offer.studentId);
    if (!existing || offer.packageAmount > existing.packageAmount) {
      bestOfferMap.set(offer.studentId, {
        offerId: offer.id,
        companyName: offer.companyName,
        packageAmount: offer.packageAmount,
      });
    }
  }

  const waiversMap = new Map<number, WaiverSummary[]>();
  for (const w of waiverRows) {
    const list = waiversMap.get(w.studentId) ?? [];
    list.push({
      extraApplicationsAllowed: w.extraApplicationsAllowed,
      allowUpgradeBypass: w.allowUpgradeBypass,
      reason: w.reason,
    });
    waiversMap.set(w.studentId, list);
  }

  const allIds = new Set<number>(restrictStudentIds ?? []);
  for (const k of activeCountMap.keys()) allIds.add(k);
  for (const k of bestOfferMap.keys()) allIds.add(k);
  for (const k of waiversMap.keys()) allIds.add(k);

  const result = new Map<number, StudentPolicyDataBundle>();
  for (const studentId of allIds) {
    const acceptedOffer = bestOfferMap.get(studentId) ?? null;
    const activeApplicationsCount = activeCountMap.get(studentId) ?? 0;
    const activeWaivers = waiversMap.get(studentId) ?? [];
    const snapshot = computeStudentPolicySnapshot({
      policy,
      acceptedOffer,
      activeApplicationsCount,
      activeWaivers,
    });
    result.set(studentId, {
      acceptedOffer,
      activeApplicationsCount,
      activeWaivers,
      snapshot,
    });
  }

  return result;
}

export async function getStudentPolicySnapshotByStudentId(
  studentId: number,
  policyOverride?: PlacementPolicyConfig,
): Promise<StudentPolicySnapshot> {
  const policy = policyOverride ?? (await getActivePlacementPolicy());
  const map = await getStudentPolicyContextMap(policy, [studentId]);
  const bundle = map.get(studentId);
  if (bundle) {
    return bundle.snapshot;
  }
  return computeStudentPolicySnapshot({
    policy,
    acceptedOffer: null,
    activeApplicationsCount: 0,
    activeWaivers: [],
  });
}

export async function getAdminPolicyOverview(): Promise<AdminPolicyOverviewResponse> {
  try {
    const policy = await getActivePlacementPolicy();
    const [waivers, studentRows] = await Promise.all([
      listStudentWaivers(),
      db
        .select({
          student: students,
          user: users,
        })
        .from(students)
        .innerJoin(users, eq(students.userId, users.id))
        .where(and(isNull(users.deletedAt), gte(students.graduationYear, 2027))),
    ]);
    const studentIds = studentRows.map((row) => row.student.id);
    const contextMap = await getStudentPolicyContextMap(policy, studentIds);

    let unplacedCount = 0;
    let standardPlacedCount = 0;
    let dreamPlacedCount = 0;
    let superDreamPlacedCount = 0;
    let upgradeEligibleCount = 0;
    let applicationCappedCount = 0;

    const studentItems = studentRows
      .map((row) => {
        const bundle = contextMap.get(row.student.id);
        const snapshot =
          bundle?.snapshot ??
          computeStudentPolicySnapshot({
            policy,
            acceptedOffer: null,
            activeApplicationsCount: 0,
            activeWaivers: [],
          });

        if (snapshot.currentTier === 'unplaced') unplacedCount += 1;
        else if (snapshot.currentTier === 'standard') standardPlacedCount += 1;
        else if (snapshot.currentTier === 'dream') dreamPlacedCount += 1;
        else if (snapshot.currentTier === 'super_dream') superDreamPlacedCount += 1;

        if (
          snapshot.currentTier !== 'unplaced' &&
          !snapshot.isLockedBySuperDream &&
          snapshot.eligibleTargetTiers.length > 0
        ) {
          upgradeEligibleCount += 1;
        }
        if (snapshot.activeApplicationsCount >= snapshot.effectiveApplicationCap) {
          applicationCappedCount += 1;
        }

        return {
          id: row.student.id,
          rollNumber: row.student.rollNumber,
          fullName: row.user.fullName,
          department: row.student.department,
          cgpa: Number(row.student.cgpa),
          currentTier: snapshot.currentTier,
          activeApplicationsCount: snapshot.activeApplicationsCount,
          acceptedCtcInr: snapshot.acceptedOfferPackageInr,
        };
      })
      .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));

    return {
      policy,
      waivers,
      impactStats: {
        totalStudents: studentRows.length,
        unplacedCount,
        standardPlacedCount,
        dreamPlacedCount,
        superDreamPlacedCount,
        upgradeEligibleCount,
        applicationCappedCount,
        activeWaiversCount: waivers.filter((w) => w.isActive).length,
      },
      students: studentItems,
    };
  } catch (err: unknown) {
    logger.error({ err }, 'Database query failed in getAdminPolicyOverview');
    throw new InternalServerError('Unable to compute placement policy overview', { cause: err });
  }
}
