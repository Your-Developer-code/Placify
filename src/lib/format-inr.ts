export function formatInr(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Unpublished';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatLpa(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Unpublished';
  }
  const lpa = amount / 100_000;
  return `₹${lpa.toFixed(2)} LPA`;
}

export function formatLpaRange(minAmount: number, maxAmount: number): string {
  if ((!Number.isFinite(minAmount) || minAmount <= 0) && (!Number.isFinite(maxAmount) || maxAmount <= 0)) {
    return 'Unpublished';
  }
  if (minAmount === maxAmount || minAmount <= 0) {
    return formatLpa(maxAmount);
  }
  const minLpa = (minAmount / 100_000).toFixed(1);
  const maxLpa = (maxAmount / 100_000).toFixed(1);
  return `₹${minLpa}–${maxLpa} LPA`;
}

export function formatMonthlyStipend(stipendInr: number): string {
  if (!Number.isFinite(stipendInr) || stipendInr <= 0) {
    return 'Unpublished';
  }
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(stipendInr);
  return `${formatted}/mo`;
}

export interface ParsedCompensationMeta {
  isInternship: boolean;
  stipendInrPerMonth: number | null;
  source: string | null;
}

export function parseCompensationMeta(text?: string | null): ParsedCompensationMeta {
  if (!text) {
    return { isInternship: false, stipendInrPerMonth: null, source: null };
  }
  const isInternship = /type=internship|\binternship\s+selection\s+only\b/i.test(text);
  const stipendMatch = text.match(/stipend_inr_per_month=(\d+)/i);
  const sourceMatch = text.match(/source=([a-z0-9_,-]+)/i);
  return {
    isInternship,
    stipendInrPerMonth: stipendMatch ? Number(stipendMatch[1]) : null,
    source: sourceMatch ? sourceMatch[1] : null,
  };
}

export function formatDriveCompensation(drive: {
  packageMin: number;
  packageMax: number;
  ctcBreakdown?: { notes?: string | null } | null;
  description?: string | null;
}): string {
  const meta = parseCompensationMeta(
    `${drive.ctcBreakdown?.notes ?? ''}\n${drive.description ?? ''}`,
  );
  if (meta.isInternship) {
    if (meta.stipendInrPerMonth && meta.stipendInrPerMonth > 0) {
      return `Internship · ${formatMonthlyStipend(meta.stipendInrPerMonth)}`;
    }
    return 'Internship · Stipend Unpublished';
  }
  const ctcLabel = formatLpaRange(drive.packageMin, drive.packageMax);
  if (meta.stipendInrPerMonth && meta.stipendInrPerMonth > 0) {
    return ctcLabel === 'Unpublished'
      ? `Intern ${formatMonthlyStipend(meta.stipendInrPerMonth)}`
      : `${ctcLabel} · ${formatMonthlyStipend(meta.stipendInrPerMonth)}`;
  }
  return ctcLabel;
}

export function formatOfferCompensation(offer: {
  packageAmount: number;
  letterReference?: string | null;
  ctcBreakdownSnapshot?: { notes?: string | null } | null;
}): string {
  const meta = parseCompensationMeta(
    `${offer.letterReference ?? ''}\n${offer.ctcBreakdownSnapshot?.notes ?? ''}`,
  );
  if (meta.isInternship) {
    return meta.stipendInrPerMonth && meta.stipendInrPerMonth > 0
      ? `Internship · ${formatMonthlyStipend(meta.stipendInrPerMonth)}`
      : 'Internship · Unpublished';
  }
  return formatLpa(offer.packageAmount);
}
