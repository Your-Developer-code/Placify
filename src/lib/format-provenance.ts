/**
 * Pure presentation-layer cleaners that turn internal dataset provenance strings
 * (e.g., `source=synthetic`, `source=public_data; batches=...`) into polished,
 * institutional copy without altering underlying database records.
 */

export function formatCleanStaffTitle(
  rawTitle?: string | null,
  fallbackRoleLabel = 'Placement Cell',
): string {
  if (!rawTitle) {
    return fallbackRoleLabel;
  }
  const cleaned = rawTitle
    .replace(/\s*·?\s*\bsource\s*=\s*[a-z0-9_,-]+/gi, '')
    .replace(/\s*·\s*$/g, '')
    .trim();
  return cleaned.length > 0 ? cleaned : fallbackRoleLabel;
}

export function formatCleanDesignation(
  rawDesignation?: string | null,
  companyName?: string | null,
): string {
  if (!rawDesignation) {
    return companyName ? `${companyName} Campus Talent Partner` : 'Campus Talent Partner';
  }
  if (/synthetic\s+recruiter\s+account/i.test(rawDesignation) || /\bsource\s*=\s*synthetic\b/i.test(rawDesignation)) {
    return companyName ? `${companyName} Campus Talent Partner` : 'Campus Talent Partner';
  }
  const cleaned = rawDesignation
    .replace(/\(\s*source\s*=\s*[^)]+\)/gi, '')
    .replace(/\bsource\s*=\s*[a-z0-9_,-]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned.length > 0
    ? cleaned
    : companyName
      ? `${companyName} Campus Talent Partner`
      : 'Campus Talent Partner';
}

export function formatCleanCompanyOverview(
  rawOverview?: string | null,
  company?: {
    name?: string | null;
    industry?: string | null;
    tier?: string | null;
    headquarters?: string | null;
  },
): string {
  if (!rawOverview) {
    return company?.name
      ? `${company.name} recruits engineering and technology graduates across KLE Technological University placement cycles.`
      : 'Verified campus recruiting partner participating in KLE Tech placement cycles.';
  }

  const trimmed = rawOverview.trim();
  if (/^source\s*=/i.test(trimmed)) {
    const batchesMatch = trimmed.match(/batches=([0-9,]+)/i);
    const offersMatch = trimmed.match(/total_seeded_offers=(\d+)/i);
    const batchesRaw = batchesMatch?.[1]
      ? batchesMatch[1].split(',').filter(Boolean)
      : [];
    const batchLabel =
      batchesRaw.length > 1
        ? `${batchesRaw[0]}–${batchesRaw[batchesRaw.length - 1]} campus cycles`
        : batchesRaw.length === 1
          ? `Batch ${batchesRaw[0]} campus cycle`
          : 'campus placement cycles';
    const offerCount = offersMatch ? Number(offersMatch[1]) : null;
    const prefix = company?.name
      ? `${company.name}${company.industry ? ` (${company.industry})` : ''}`
      : 'Verified campus partner';
    if (offerCount && offerCount > 0) {
      return `${prefix} has tracked ${offerCount} campus offer${offerCount === 1 ? '' : 's'} across ${batchLabel}.`;
    }
    return `${prefix} participates across ${batchLabel}.`;
  }

  return trimmed
    .replace(/\s*\bsource\s*=\s*[a-z0-9_,-]+(?:\s*\([^)]+\))?\.?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function formatCleanNotes(
  rawText?: string | null,
  fallback = '',
): string {
  if (!rawText) {
    return fallback;
  }
  const cleaned = rawText
    .replace(/\bsource\s*=\s*[a-z0-9_,-]+\s*;\s*/gi, '')
    .replace(/\(\s*source\s*=\s*[^)]+\)/gi, '')
    .replace(/;\s*source\s*=\s*[a-z0-9_,-]+/gi, '')
    .replace(/\bsource\s*=\s*[a-z0-9_,-]+(?:\s*\([^)]+\))?\.?/gi, '')
    .replace(/\bsynthetic\s+cohort\s+application\s+for\s+/gi, 'Campus drive application for ')
    .replace(/\(synthetic cohort\)/gi, '(Unpublished)')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

export function formatCleanProfileBio(rawBio?: string | null): string {
  if (!rawBio) {
    return '';
  }
  const trimmed = rawBio.trim();
  if (/^source\s*=\s*synthetic\s*;\s*batch=/i.test(trimmed)) {
    const batchMatch = trimmed.match(/batch=(\d+)/i);
    const deptMatch = trimmed.match(/department=([a-z0-9 ()/-]+)/i);
    const batch = batchMatch?.[1];
    const dept = deptMatch?.[1]?.trim();
    if (batch && dept) {
      return `Undergraduate candidate in ${dept} · Graduating Batch ${batch}, KLE Technological University.`;
    }
  }
  return formatCleanNotes(trimmed);
}

export function formatCleanDriveDescription(
  rawDescription?: string | null,
  drive?: {
    companyName?: string | null;
    roleTitle?: string | null;
    workMode?: string | null;
    batchYear?: number | null;
  },
): string {
  if (!rawDescription) {
    return drive?.companyName
      ? `Campus placement opportunity at ${drive.companyName}.`
      : 'Campus placement opportunity.';
  }
  const trimmed = rawDescription.trim();
  if (/^source\s*=/i.test(trimmed) || /\bdrive_id\s*=/i.test(trimmed)) {
    const typeMatch = trimmed.match(/type=([a-z_]+)/i);
    const batchMatch = trimmed.match(/batch=(\d{4})/i);
    const roleType =
      typeMatch?.[1]?.toLowerCase() === 'internship'
        ? 'Internship'
        : typeMatch?.[1]?.toLowerCase() === 'full_time'
          ? 'Full-time'
          : 'Campus';
    const batchText = batchMatch?.[1]
      ? `Batch ${batchMatch[1]}`
      : drive?.batchYear
        ? `Batch ${drive.batchYear}`
        : 'eligible graduates';
    const company = drive?.companyName ? ` with ${drive.companyName}` : '';
    const role =
      drive?.roleTitle && drive.roleTitle !== 'UNPUBLISHED'
        ? ` (${drive.roleTitle})`
        : '';
    return `${roleType} campus opportunity${company}${role} for ${batchText}.`;
  }
  return formatCleanNotes(trimmed);
}
