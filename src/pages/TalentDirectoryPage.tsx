import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Bookmark,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderGit2,
  Send,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CAMPUS_DEPARTMENTS,
  createCandidateInviteSchema,
  type CandidateInviteRecord,
  type CandidateShortlistRecord,
  type CsvImportResult,
  type PlacementDrive,
  type VerifiedStudentDossier,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.ts';
import { apiRequest, fetchProtectedBlobUrl } from '../lib/api-client.ts';
import { formatCleanProfileBio } from '../lib/format-provenance.ts';
import {
  FilterToolbar,
  ModalDialog,
  SlideOverDrawer,
  VerificationBadge,
  useToast,
} from '../components/composites/index.ts';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Chip,
  Divider,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  SurfaceCard,
  Switch,
  Text,
  Textarea,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

const SAMPLE_CSV_TEMPLATE = `fullName,email,rollNumber,department,graduationYear,cgpa,activeBacklogs,skills
Rhea Verma,syn27cse099@demo.placify.local,SYN27CSE099,CSE,2027,8.65,0,TypeScript;PostgreSQL;React;Docker`;

export function TalentDirectoryPage() {
  const { user, can } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 220);
  const [department, setDepartment] = useState('all');
  const [minCgpa, setMinCgpa] = useState('0');
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [shortlistedOnly, setShortlistedOnly] = useState(false);
  const [eligibilityFilter, setEligibilityFilter] = useState<'all' | 'unplaced' | 'upgrade_eligible'>(
    'all',
  );
  const [selectedCandidate, setSelectedCandidate] = useState<VerifiedStudentDossier | null>(null);

  useEffect(() => {
    const searchParam = searchParams.get('search');
    if (searchParam !== null) {
      setSearch(searchParam);
    }
    const deptParam = searchParams.get('department');
    if (deptParam !== null) {
      setDepartment(deptParam);
    }
    const eligParam = searchParams.get('eligibility');
    if (eligParam === 'all' || eligParam === 'unplaced' || eligParam === 'upgrade_eligible') {
      setEligibilityFilter(eligParam);
    }
    const shortlistParam = searchParams.get('shortlisted');
    if (shortlistParam === '1' || shortlistParam === 'true') {
      setShortlistedOnly(true);
    } else if (shortlistParam === '0' || shortlistParam === 'false') {
      setShortlistedOnly(false);
    }
    const verifiedParam = searchParams.get('verified');
    if (verifiedParam === '1' || verifiedParam === 'true') {
      setVerifiedOnly(true);
    } else if (verifiedParam === '0' || verifiedParam === 'false') {
      setVerifiedOnly(false);
    }
  }, [searchParams]);

  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_CSV_TEMPLATE);
  const [csvResult, setCsvResult] = useState<CsvImportResult | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  const [inviteCandidate, setInviteCandidate] = useState<VerifiedStudentDossier | null>(null);
  const [inviteDriveId, setInviteDriveId] = useState<string>('');
  const [inviteMessage, setInviteMessage] = useState<string>(
    'We reviewed your verified engineering portfolio and would love to invite you to apply for this campus drive.',
  );
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [pdfPreview, setPdfPreview] = useState<{
    title: string;
    fileName: string;
    blobUrl: string;
  } | null>(null);
  const [loadingDocKey, setLoadingDocKey] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (pdfPreview?.blobUrl) {
        URL.revokeObjectURL(pdfPreview.blobUrl);
      }
    };
  }, [pdfPreview]);

  const closePdfPreview = (): void => {
    if (pdfPreview?.blobUrl) {
      URL.revokeObjectURL(pdfPreview.blobUrl);
    }
    setPdfPreview(null);
  };

  const params = new URLSearchParams();
  if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
  if (department !== 'all') params.set('department', department);
  if (Number(minCgpa) > 0) params.set('minCgpa', minCgpa);
  if (verifiedOnly) params.set('verifiedOnly', 'true');
  if (eligibilityFilter !== 'all') params.set('eligibilityFilter', eligibilityFilter);

  const talentQuery = useQuery({
    queryKey: [
      'talent',
      debouncedSearch,
      department,
      minCgpa,
      verifiedOnly,
      eligibilityFilter,
      user?.uid,
    ],
    queryFn: () =>
      apiRequest<{ items: VerifiedStudentDossier[] }>(`/api/talent?${params.toString()}`),
    enabled: can('talent:read'),
    placeholderData: keepPreviousData,
  });

  const shortlistsQuery = useQuery({
    queryKey: ['talent-shortlists', user?.uid],
    queryFn: () => apiRequest<{ items: CandidateShortlistRecord[] }>('/api/talent/shortlists'),
    enabled: can('talent:read'),
  });

  const drivesQuery = useQuery({
    queryKey: ['drives-for-invite', user?.uid],
    queryFn: () => apiRequest<{ items: PlacementDrive[] }>('/api/drives'),
    enabled: can('talent:read') && inviteCandidate !== null,
  });

  const toggleShortlistMutation = useMutation({
    mutationFn: (payload: { studentId: number; note?: string }) =>
      apiRequest<{ shortlisted: boolean; item: CandidateShortlistRecord | null }>(
        '/api/talent/shortlists/toggle',
        {
          method: 'POST',
          body: payload,
        },
      ),
    onSuccess: async (res, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['talent-shortlists'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      const student = (talentQuery.data?.items ?? []).find((d) => d.profile.id === vars.studentId);
      const name = student?.profile.fullName ?? 'Candidate';
      announce(`${name} ${res.shortlisted ? 'added to' : 'removed from'} shortlist`);
      pushToast({
        tone: res.shortlisted ? 'success' : 'info',
        title: res.shortlisted ? 'Candidate Shortlisted' : 'Removed from Shortlist',
        description: `${name} ${res.shortlisted ? 'saved to your talent shortlist.' : 'removed from shortlist.'}`,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Shortlist Update Failed',
        description: err instanceof Error ? err.message : 'Unable to update shortlist',
      });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: (payload: { studentId: number; driveId: number; message: string }) =>
      apiRequest<CandidateInviteRecord>('/api/invites', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (created) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['invites'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setInviteCandidate(null);
      setInviteError(null);
      announce(`Direct drive invitation sent to ${created.studentName}`);
      pushToast({
        tone: 'success',
        title: 'Drive Invitation Sent',
        description: `${created.studentName} notified for ${created.companyName} — ${created.driveRoleTitle}.`,
      });
    },
    onError: (err: unknown) => {
      setInviteError(err instanceof Error ? err.message : 'Unable to send drive invitation');
    },
  });

  const csvImportMutation = useMutation({
    mutationFn: (payload: { csvText: string }) =>
      apiRequest<CsvImportResult>('/api/students/import-csv', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (result) => {
      setCsvResult(result);
      setCsvError(null);
      await queryClient.invalidateQueries({ queryKey: ['talent'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
      pushToast({
        tone: result.importedCount > 0 ? 'success' : 'warning',
        title: 'CSV Cohort Processed',
        description: `${result.importedCount} student(s) imported, ${result.skippedCount} skipped.`,
      });
    },
    onError: (err: unknown) => {
      setCsvError(err instanceof Error ? err.message : 'Unable to import CSV');
    },
  });

  const shortlistedIds = useMemo(
    () => new Set((shortlistsQuery.data?.items ?? []).map((item) => item.studentId)),
    [shortlistsQuery.data],
  );

  const candidates = useMemo(() => {
    const raw = talentQuery.data?.items ?? [];
    if (!shortlistedOnly) return raw;
    return raw.filter((d) => shortlistedIds.has(d.profile.id));
  }, [talentQuery.data, shortlistedOnly, shortlistedIds]);

  const invitableDrives = useMemo(() => {
    const items = drivesQuery.data?.items ?? [];
    return items.filter((d) => {
      if (d.status === 'closed' || d.status === 'archived') return false;
      if (user?.role === 'recruiter' && user.companyName) {
        return d.companyName.toLowerCase() === user.companyName.toLowerCase();
      }
      return true;
    });
  }, [drivesQuery.data, user]);

  const openInviteModal = (candidate: VerifiedStudentDossier): void => {
    setInviteCandidate(candidate);
    setInviteDriveId('');
    setInviteMessage(
      `Hi ${candidate.profile.fullName.split(' ')[0]}, we reviewed your verified portfolio (${candidate.verifiedProjectCount} verified project(s)) and invite you to apply directly.`,
    );
    setInviteError(null);
  };

  const handleSendInvite = (): void => {
    if (!inviteCandidate) return;
    setInviteError(null);
    const parsed = createCandidateInviteSchema.safeParse({
      studentId: inviteCandidate.profile.id,
      driveId: Number(inviteDriveId),
      message: inviteMessage.trim(),
    });
    if (!parsed.success) {
      setInviteError(parsed.error.issues[0]?.message ?? 'Select a drive and enter an invitation message');
      return;
    }
    inviteMutation.mutate(parsed.data);
  };

  const handleOpenProtectedPdf = async (
    downloadUrl: string,
    title: string,
    fileName: string,
    mode: 'preview' | 'download',
  ): Promise<void> => {
    const key = `${downloadUrl}:${mode}`;
    setLoadingDocKey(key);
    try {
      const blobUrl = await fetchProtectedBlobUrl(downloadUrl);
      if (mode === 'download') {
        const anchor = document.createElement('a');
        anchor.href = blobUrl;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5_000);
      } else {
        if (pdfPreview?.blobUrl) {
          URL.revokeObjectURL(pdfPreview.blobUrl);
        }
        setPdfPreview({ title, fileName, blobUrl });
      }
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'Document Access Failed',
        description: err instanceof Error ? err.message : 'Unable to load candidate PDF document',
      });
    } finally {
      setLoadingDocKey(null);
    }
  };

  if (!can('talent:read')) {
    return (
      <ErrorState
        title="Recruiter or Placement Cell Access Required"
        message="Only Company Recruiters, Placement Officers, and Admins can inspect verified student talent dossiers."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Verified Candidates"
        title="Verified Student Talent Directory"
        subtitle={
          user?.assignedDepartment
            ? `Department-scoped view (${user.assignedDepartment}). Inspect verified projects, shortlist candidates, and bulk import cohorts.`
            : 'Inspect college-verified projects, resume PDFs, hackathon awards, and invite consenting candidates directly to active drives.'
        }
        action={
          can('csv:import') ? (
            <Button
              variant="primary"
              leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setCsvResult(null);
                setCsvError(null);
                setCsvModalOpen(true);
              }}
            >
              Bulk Import CSV
            </Button>
          ) : undefined
        }
      />

      <SurfaceCard staggerMs={40} className="space-y-4">
        <FilterToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by candidate name, skill (e.g., PostgreSQL, PyTorch), or project..."
          statusFilter={department}
          onStatusFilterChange={setDepartment}
          statusOptions={
            user?.assignedDepartment
              ? [{ value: 'all', label: `${user.assignedDepartment} (Scoped)` }]
              : [
                  { value: 'all', label: 'All Departments' },
                  ...CAMPUS_DEPARTMENTS.map((dept) => ({ value: dept, label: dept })),
                ]
          }
        />
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-[var(--border)] pt-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-48">
              <Select
                label="Minimum CGPA Cutoff"
                value={minCgpa}
                onChange={(e) => setMinCgpa(e.target.value)}
                options={[
                  { value: '0', label: 'Any CGPA' },
                  { value: '7.5', label: '7.50+ CGPA' },
                  { value: '8.0', label: '8.00+ CGPA' },
                  { value: '8.5', label: '8.50+ CGPA' },
                  { value: '9.0', label: '9.00+ CGPA' },
                ]}
              />
            </div>
            <div className="w-56">
              <Select
                label="Placement Eligibility"
                value={eligibilityFilter}
                onChange={(e) =>
                  setEligibilityFilter(
                    e.target.value as 'all' | 'unplaced' | 'upgrade_eligible',
                  )
                }
                options={[
                  { value: 'all', label: 'All Consenting Students' },
                  { value: 'unplaced', label: 'Unplaced Only' },
                  { value: 'upgrade_eligible', label: 'Upgrade Eligible Only' },
                ]}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Switch
              label={`Shortlisted only (${shortlistedIds.size})`}
              checked={shortlistedOnly}
              onChange={setShortlistedOnly}
            />
            <Switch
              label="Verified items only"
              checked={verifiedOnly}
              onChange={setVerifiedOnly}
            />
            {(search ||
              department !== 'all' ||
              minCgpa !== '0' ||
              !verifiedOnly ||
              shortlistedOnly ||
              eligibilityFilter !== 'all') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setDepartment('all');
                  setMinCgpa('0');
                  setVerifiedOnly(true);
                  setShortlistedOnly(false);
                  setEligibilityFilter('all');
                  const next = new URLSearchParams(searchParams);
                  for (const key of ['search', 'department', 'eligibility', 'shortlisted', 'verified']) {
                    next.delete(key);
                  }
                  setSearchParams(next, { replace: true });
                }}
              >
                Reset Filters
              </Button>
            )}
          </div>
        </div>
      </SurfaceCard>

      {talentQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-52" />
          <Skeleton className="h-52" />
        </div>
      ) : talentQuery.isError ? (
        <ErrorState
          message={
            talentQuery.error instanceof Error
              ? talentQuery.error.message
              : 'Unable to load talent directory'
          }
          onRetry={() => void talentQuery.refetch()}
        />
      ) : candidates.length === 0 ? (
        <EmptyState
          title="No candidates match these filters"
          description="Lower the CGPA filter, clear shortlist/verified toggles, or reset search keywords."
          actionLabel="Reset Filters"
          onAction={() => {
            setSearch('');
            setDepartment('all');
            setMinCgpa('0');
            setVerifiedOnly(false);
            setShortlistedOnly(false);
            setEligibilityFilter('all');
          }}
        />
      ) : (
        <div aria-live="polite" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {candidates.map((dossier, idx) => {
            const isShortlisted = shortlistedIds.has(dossier.profile.id);
            return (
              <SurfaceCard
                key={dossier.profile.id}
                tilt
                staggerMs={60 + Math.min(idx, 6) * 45}
                className="flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Avatar
                        name={dossier.profile.fullName}
                        src={dossier.profile.avatarUrl}
                        size="md"
                      />
                      <div>
                        <h2 className="text-base font-semibold text-[var(--foreground)]">
                          {dossier.profile.fullName}
                        </h2>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          {dossier.profile.department} · {dossier.profile.rollNumber}
                        </p>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-sm font-bold text-[var(--foreground)]">
                        {dossier.profile.cgpa.toFixed(2)} CGPA
                      </p>
                      <p className="text-[11px] text-[var(--muted-foreground)]">
                        {dossier.profileCompletion.percentage}% complete
                      </p>
                    </div>
                  </div>

                  {formatCleanProfileBio(dossier.profile.bio) && (
                    <Text muted size="xs">
                      {formatCleanProfileBio(dossier.profile.bio)}
                    </Text>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {dossier.profile.skills.slice(0, 6).map((skill) => (
                        <Chip key={skill} label={skill} />
                      ))}
                    </div>
                    {dossier.placementEligibilityFlag && (
                      <button
                        type="button"
                        title="Toggle talent eligibility filter"
                        onClick={() => {
                          const targetFilter =
                            dossier.placementEligibilityFlag!.tierStatus === 'unplaced'
                              ? 'unplaced'
                              : dossier.placementEligibilityFlag!.eligibleForUpgrade
                                ? 'upgrade_eligible'
                                : 'all';
                          if (targetFilter === 'all') return;
                          setEligibilityFilter((prev) =>
                            prev === targetFilter ? 'all' : targetFilter,
                          );
                        }}
                        className="cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
                      >
                        <Badge
                          tone={
                            dossier.placementEligibilityFlag.tierStatus === 'unplaced'
                              ? 'success'
                              : dossier.placementEligibilityFlag.eligibleForUpgrade
                                ? 'info'
                                : 'neutral'
                          }
                          label={dossier.placementEligibilityFlag.label}
                        />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                  <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
                    <ShieldCheck className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                    <span className="font-mono tabular-nums font-medium text-[var(--foreground)]">
                      {dossier.verifiedProjectCount} verified projects ·{' '}
                      {dossier.verifiedAchievementCount} verified awards
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant={isShortlisted ? 'secondary' : 'outline'}
                      size="sm"
                      leftIcon={
                        <Bookmark
                          className={isShortlisted ? 'h-3.5 w-3.5 fill-current' : 'h-3.5 w-3.5'}
                          aria-hidden="true"
                        />
                      }
                      onClick={() =>
                        toggleShortlistMutation.mutate({ studentId: dossier.profile.id })
                      }
                    >
                      {isShortlisted ? 'Shortlisted' : 'Shortlist'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => openInviteModal(dossier)}
                    >
                      Invite
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedCandidate(dossier)}
                    >
                      Dossier →
                    </Button>
                  </div>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      {/* Full Verified Candidate Dossier Drawer */}
      <SlideOverDrawer
        isOpen={selectedCandidate !== null}
        onClose={() => setSelectedCandidate(null)}
        title={selectedCandidate?.profile.fullName ?? 'Candidate Dossier'}
        subtitle={
          selectedCandidate
            ? `${selectedCandidate.profile.department} · ${selectedCandidate.profile.rollNumber} · CGPA ${selectedCandidate.profile.cgpa.toFixed(2)}`
            : undefined
        }
      >
        {selectedCandidate && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={shortlistedIds.has(selectedCandidate.profile.id) ? 'secondary' : 'outline'}
                size="sm"
                leftIcon={
                  <Bookmark
                    className={
                      shortlistedIds.has(selectedCandidate.profile.id)
                        ? 'h-3.5 w-3.5 fill-current'
                        : 'h-3.5 w-3.5'
                    }
                    aria-hidden="true"
                  />
                }
                onClick={() =>
                  toggleShortlistMutation.mutate({ studentId: selectedCandidate.profile.id })
                }
              >
                {shortlistedIds.has(selectedCandidate.profile.id)
                  ? 'Shortlisted'
                  : 'Save to Shortlist'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => openInviteModal(selectedCandidate)}
              >
                Invite to Drive
              </Button>
            </div>

            {(selectedCandidate.profile.resumeDocument ||
              selectedCandidate.profile.transcriptDocument ||
              selectedCandidate.profile.resumeUrl) && (
              <div className="space-y-2">
                {selectedCandidate.profile.resumeDocument && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="inline-flex items-center gap-1.5 font-medium text-[var(--foreground)]">
                        <FileText className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                        {selectedCandidate.profile.resumeDocument.fileName}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                        Resume PDF ·{' '}
                        {Math.max(
                          1,
                          Math.round(selectedCandidate.profile.resumeDocument.sizeBytes / 1024),
                        )}{' '}
                        KB
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        isLoading={
                          loadingDocKey ===
                          `${selectedCandidate.profile.resumeDocument.downloadUrl}:preview`
                        }
                        leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() =>
                          void handleOpenProtectedPdf(
                            selectedCandidate.profile.resumeDocument!.downloadUrl,
                            `${selectedCandidate.profile.fullName} — Resume`,
                            selectedCandidate.profile.resumeDocument!.fileName,
                            'preview',
                          )
                        }
                      >
                        Preview
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        isLoading={
                          loadingDocKey ===
                          `${selectedCandidate.profile.resumeDocument.downloadUrl}:download`
                        }
                        leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() =>
                          void handleOpenProtectedPdf(
                            selectedCandidate.profile.resumeDocument!.downloadUrl,
                            `${selectedCandidate.profile.fullName} — Resume`,
                            selectedCandidate.profile.resumeDocument!.fileName,
                            'download',
                          )
                        }
                      >
                        Download
                      </Button>
                    </div>
                  </div>
                )}

                {selectedCandidate.profile.transcriptDocument && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="inline-flex items-center gap-1.5 font-medium text-[var(--foreground)]">
                        <FileText className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                        {selectedCandidate.profile.transcriptDocument.fileName}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                        Official Transcript PDF ·{' '}
                        {Math.max(
                          1,
                          Math.round(selectedCandidate.profile.transcriptDocument.sizeBytes / 1024),
                        )}{' '}
                        KB
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        isLoading={
                          loadingDocKey ===
                          `${selectedCandidate.profile.transcriptDocument.downloadUrl}:preview`
                        }
                        leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() =>
                          void handleOpenProtectedPdf(
                            selectedCandidate.profile.transcriptDocument!.downloadUrl,
                            `${selectedCandidate.profile.fullName} — Transcript`,
                            selectedCandidate.profile.transcriptDocument!.fileName,
                            'preview',
                          )
                        }
                      >
                        Preview
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        isLoading={
                          loadingDocKey ===
                          `${selectedCandidate.profile.transcriptDocument.downloadUrl}:download`
                        }
                        leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() =>
                          void handleOpenProtectedPdf(
                            selectedCandidate.profile.transcriptDocument!.downloadUrl,
                            `${selectedCandidate.profile.fullName} — Transcript`,
                            selectedCandidate.profile.transcriptDocument!.fileName,
                            'download',
                          )
                        }
                      >
                        Download
                      </Button>
                    </div>
                  </div>
                )}

                {!selectedCandidate.profile.resumeDocument &&
                  selectedCandidate.profile.resumeUrl && (
                    <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-xs">
                      <span className="font-medium text-[var(--foreground)]">External Resume Link</span>
                      <a
                        href={selectedCandidate.profile.resumeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                      >
                        Open Link <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  )}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <FolderGit2 className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Engineering Projects ({selectedCandidate.projects.length})
                </h3>
              </div>
              {selectedCandidate.projects.length === 0 ? (
                <Text muted size="xs">No projects listed.</Text>
              ) : (
                selectedCandidate.projects.map((proj) => (
                  <div
                    key={proj.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border)] p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[var(--foreground)]">{proj.title}</p>
                        <p className="text-xs text-[var(--muted-foreground)]">{proj.role}</p>
                      </div>
                      <VerificationBadge status={proj.verificationStatus} />
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">{proj.summary}</p>
                    {proj.impactMetric && (
                      <p className="font-mono text-xs text-[var(--foreground)]">
                        Impact: {proj.impactMetric}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {proj.techStack.map((t) => (
                        <Chip key={t} label={t} />
                      ))}
                    </div>
                    {proj.verificationNote && (
                      <p className="text-[11px] text-[var(--muted-foreground)]">
                        Stamped by {proj.verifiedByName ?? 'Placement Cell'}: {proj.verificationNote}
                      </p>
                    )}
                    {proj.repoUrl && (
                      <a
                        href={proj.repoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline"
                      >
                        Source Repository <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>

            <Divider />

            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Achievements & Certifications ({selectedCandidate.achievements.length})
                </h3>
              </div>
              {selectedCandidate.achievements.length === 0 ? (
                <Text muted size="xs">No achievements listed.</Text>
              ) : (
                selectedCandidate.achievements.map((ach) => (
                  <div
                    key={ach.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border)] p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[var(--foreground)]">{ach.title}</p>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          {ach.issuer} · {ach.achievedDate}
                        </p>
                      </div>
                      <VerificationBadge status={ach.verificationStatus} />
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">{ach.description}</p>
                    {ach.credentialUrl && (
                      <a
                        href={ach.credentialUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline"
                      >
                        Inspect Credential <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>

            {selectedCandidate.verifiedPrepSkills &&
              selectedCandidate.verifiedPrepSkills.length > 0 && (
                <>
                  <Divider />
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        Verified Prep Skills ({selectedCandidate.verifiedPrepSkills.length})
                      </h3>
                    </div>
                    <div className="space-y-2">
                      {selectedCandidate.verifiedPrepSkills.map((item, idx) => (
                        <div
                          key={`${item.skill}-${idx}`}
                          className="rounded-[var(--radius-md)] border border-[var(--border)] p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[var(--foreground)]">
                              {item.skill}
                            </span>
                            <Badge tone="success" label="Verified Proof" />
                          </div>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {item.milestoneTitle} · {item.evidenceKind} · Verified{' '}
                            <span className="font-mono tabular-nums">
                              {new Date(item.verifiedAt).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                          </p>
                          {item.verificationNote && (
                            <p className="text-xs text-[var(--muted-foreground)]">
                              {item.verificationNote}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
          </div>
        )}
      </SlideOverDrawer>

      {/* Invite Candidate to Drive Modal */}
      <ModalDialog
        isOpen={inviteCandidate !== null}
        onClose={() => setInviteCandidate(null)}
        title={`Invite ${inviteCandidate?.profile.fullName ?? 'Candidate'} to Drive`}
        description="Send a direct campus placement invitation linking straight to the target role."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setInviteCandidate(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={inviteMutation.isPending}
              disabled={!inviteDriveId || invitableDrives.length === 0}
              onClick={handleSendInvite}
            >
              Send Invitation
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {inviteError && <Alert tone="error" title="Invitation Error" description={inviteError} />}
          {drivesQuery.isLoading ? (
            <Skeleton className="h-24" />
          ) : invitableDrives.length === 0 ? (
            <Alert
              tone="info"
              title="No active drives available"
              description="Open an active placement drive for your company before sending candidate invitations."
            />
          ) : (
            <>
              <Select
                label="Target Placement Drive"
                required
                value={inviteDriveId}
                onChange={(e) => setInviteDriveId(e.target.value)}
                options={[
                  { value: '', label: 'Select an active drive…' },
                  ...invitableDrives.map((d) => ({
                    value: String(d.id),
                    label: `${d.companyName} — ${d.roleTitle} (Min ${d.minCgpa.toFixed(1)} CGPA)`,
                  })),
                ]}
              />
              <Textarea
                label="Invitation Note"
                required
                rows={4}
                value={inviteMessage}
                onChange={(e) => setInviteMessage(e.target.value)}
                hint="Visible to the student on their Drives & Notifications center."
              />
            </>
          )}
        </div>
      </ModalDialog>

      {/* Authenticated PDF Preview Modal */}
      <ModalDialog
        isOpen={pdfPreview !== null}
        onClose={closePdfPreview}
        title={pdfPreview?.title ?? 'Document Preview'}
        description={pdfPreview?.fileName}
        size="lg"
        footer={
          <>
            {pdfPreview && (
              <a
                href={pdfPreview.blobUrl}
                download={pdfPreview.fileName}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-muted)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download PDF
              </a>
            )}
            <Button variant="primary" onClick={closePdfPreview}>
              Close
            </Button>
          </>
        }
      >
        {pdfPreview && (
          <iframe
            title={pdfPreview.title}
            src={pdfPreview.blobUrl}
            className="h-[68vh] w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)]"
          />
        )}
      </ModalDialog>

      {/* Bulk CSV Student Import Modal */}
      <ModalDialog
        isOpen={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        title="Bulk Import Graduating Students (CSV)"
        description={
          user?.assignedDepartment
            ? `Restricted to ${user.assignedDepartment} students only. Separate multiple skills with semicolons (;).`
            : 'Provide header row: fullName,email,rollNumber,department,graduationYear,cgpa,activeBacklogs,skills'
        }
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setCsvModalOpen(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              isLoading={csvImportMutation.isPending}
              onClick={() => csvImportMutation.mutate({ csvText })}
            >
              Import Cohort CSV
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs font-medium text-[var(--muted-foreground)]">
              Upload `.csv` file or paste rows below
            </label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void file.text().then((content) => setCsvText(content));
              }}
              className="text-xs text-[var(--foreground)]"
            />
          </div>

          <Textarea
            label="CSV Payload"
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            error={csvError ?? undefined}
          />

          {csvResult && (
            <div className="space-y-2">
              <Alert
                tone={csvResult.importedCount > 0 ? 'success' : 'warning'}
                title={`Imported ${csvResult.importedCount} student(s) · Skipped ${csvResult.skippedCount}`}
                description={
                  csvResult.importedCount > 0
                    ? 'Newly imported student accounts receive auto-generated temporary credentials; share reset instructions or use Dean Password Reset.'
                    : 'Review skipped row errors below.'
                }
              />
              {csvResult.errors.length > 0 && (
                <ul className="max-h-36 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] p-2.5 space-y-1 text-xs text-[var(--error)]">
                  {csvResult.errors.map((err, idx) => (
                    <li key={idx}>
                      Row {err.row} ({err.email}): {err.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </ModalDialog>
    </div>
  );
}
