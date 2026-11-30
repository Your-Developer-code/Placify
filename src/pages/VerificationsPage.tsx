import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Award,
  CheckCircle2,
  CheckSquare,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderGit2,
  GraduationCap,
  Mail,
  RefreshCw,
  ScanText,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  bulkResolveDiscrepanciesSchema,
  bulkVerifyPortfolioSchema,
  ledgerSyncRequestSchema,
  resolveDiscrepancySchema,
  verifyMilestoneEvidenceSchema,
  type AchievementAffiliation,
  type BulkOperationResult,
  type DocumentOcrExtractResponse,
  type MassDiscrepancyNotifyResult,
  type MassDiscrepancyPreviewResponse,
  type OfficerMilestoneEvidenceItem,
  type ResolveDiscrepancyInput,
  type StudentAchievementRecord,
  type StudentDocumentMeta,
  type VerificationDiscrepancyQueueResponse,
  type VerificationDiscrepancyRecord,
  type VerificationQueueResponse,
  type VerificationStatus,
  type VerificationSyncRunRecord,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.ts';
import {
  apiRequest,
  fetchProtectedBlobUrl,
  getAchievementProofUrl,
  listOfficerRoadmapVerifications,
  previewMassDiscrepancyNotifications,
  sendMassDiscrepancyNotifications,
  verifyMilestoneEvidence,
} from '../lib/api-client.ts';
import {
  FilterToolbar,
  FloatingSelectionDock,
  HubTabBar,
  ModalDialog,
  SearchInput,
  VerificationBadge,
  useToast,
} from '../components/composites/index.ts';
import {
  Alert,
  Badge,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
  SurfaceCard,
  Textarea,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

type ConsoleMode = 'ledger' | 'claims' | 'roadmap';
type VerificationCategory = 'all' | 'document' | 'academic' | 'project' | 'achievement';
type VerificationItemType = 'project' | 'achievement' | 'document' | 'academic';

interface ReviewTarget {
  itemType: VerificationItemType;
  id: number;
  title: string;
  studentName: string;
  targetStatus: VerificationStatus;
}

interface SelectedVerificationItem {
  itemType: VerificationItemType;
  itemId: number;
  title: string;
}

const DISCREPANCY_STATUS_LABELS: Record<string, { label: string; tone: 'warning' | 'info' | 'success' | 'neutral' }> = {
  open: { label: 'Open Mismatch', tone: 'warning' },
  student_submitted_fix: { label: 'Student Fix Pending', tone: 'info' },
  resolved_synced_to_ledger: { label: 'Synced to Ledger', tone: 'success' },
  resolved_officer_override: { label: 'Officer Override', tone: 'neutral' },
  dismissed: { label: 'Dismissed', tone: 'neutral' },
};

const FIELD_LABELS: Record<string, string> = {
  cgpa: 'CGPA',
  active_backlogs: 'Active Backlogs',
  tenth_percentage: '10th Marks (%)',
  twelfth_percentage: '12th Marks (%)',
  department: 'Department',
  graduation_year: 'Graduation Batch',
};

export function VerificationsPage() {
  const { user, can } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();

  const canVerify = can('portfolio:verify');
  const canLedgerSync = can('verification:ledger_sync');
  const canBulkVerify = can('portfolio:bulk_verify');
  const canRoadmapVerify = can('roadmap:verify');

  const rawTab = searchParams.get('tab');
  const consoleMode: ConsoleMode =
    rawTab === 'claims'
      ? 'claims'
      : rawTab === 'roadmap' && canRoadmapVerify
        ? 'roadmap'
        : 'ledger';

  const setConsoleMode = (nextMode: ConsoleMode): void => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextMode);
    setSearchParams(next, { replace: true });
  };
  const [ledgerStatusFilter, setLedgerStatusFilter] = useState<string>('active');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const debouncedLedgerSearch = useDebouncedValue(ledgerSearch, 220);
  const [selectedDiscrepancyIds, setSelectedDiscrepancyIds] = useState<Set<number>>(new Set());

  // Discrepancy override / resolution modal
  const [discrepancyModalTarget, setDiscrepancyModalTarget] = useState<{
    record: VerificationDiscrepancyRecord;
    action: ResolveDiscrepancyInput['action'];
  } | null>(null);
  const [discrepancyNote, setDiscrepancyNote] = useState('');
  const [discrepancyError, setDiscrepancyError] = useState<string | null>(null);

  // Registrar CSV upload & dry-run modal
  const [csvSyncModalOpen, setCsvSyncModalOpen] = useState(false);
  const [csvBatchYear, setCsvBatchYear] = useState('2027');
  const [csvText, setCsvText] = useState(
    'rollNumber,department,graduationYear,cgpa,tenthPercentage,twelfthPercentage,activeBacklogs\nSYN27ECE002,Electronics & Communication Engineering,2027,7.80,88.0,85.5,0',
  );
  const [csvDryRunPreview, setCsvDryRunPreview] = useState<VerificationSyncRunRecord | null>(null);
  const [csvSyncError, setCsvSyncError] = useState<string | null>(null);
  const csvFileInputRef = useRef<HTMLInputElement>(null);

  // PII-redacted OCR Assist modal
  const [ocrResult, setOcrResult] = useState<DocumentOcrExtractResponse | null>(null);
  const [ocrLoadingDocId, setOcrLoadingDocId] = useState<number | null>(null);

  const [category, setCategory] = useState<VerificationCategory>('all');
  const [achievementAffiliationFilter, setAchievementAffiliationFilter] = useState<
    'all' | AchievementAffiliation
  >('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const [roadmapSearch, setRoadmapSearch] = useState('');
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  useEffect(() => {
    const categoryParam = searchParams.get('category');
    if (
      categoryParam === 'all' ||
      categoryParam === 'document' ||
      categoryParam === 'academic' ||
      categoryParam === 'project' ||
      categoryParam === 'achievement'
    ) {
      setCategory(categoryParam);
    }

    const statusParam = searchParams.get('status');
    if (
      statusParam === 'pending' ||
      statusParam === 'verified' ||
      statusParam === 'needs_revision' ||
      statusParam === 'all'
    ) {
      setStatusFilter(statusParam);
    }

    const ledgerStatusParam = searchParams.get('ledgerStatus');
    if (
      ledgerStatusParam === 'active' ||
      ledgerStatusParam === 'open' ||
      ledgerStatusParam === 'student_submitted_fix' ||
      ledgerStatusParam === 'resolved_synced_to_ledger' ||
      ledgerStatusParam === 'resolved_officer_override' ||
      ledgerStatusParam === 'dismissed' ||
      ledgerStatusParam === 'all'
    ) {
      setLedgerStatusFilter(ledgerStatusParam);
    }

    const searchParam = searchParams.get('search');
    if (searchParam !== null) {
      if (consoleMode === 'claims') {
        setSearch(searchParam);
      } else if (consoleMode === 'roadmap') {
        setRoadmapSearch(searchParam);
      } else {
        setLedgerSearch(searchParam);
      }
    }
  }, [searchParams, consoleMode]);

  // Mass discrepancy notification & email digest composer
  const [massModalOpen, setMassModalOpen] = useState(false);
  const [massIncludeSubmitted, setMassIncludeSubmitted] = useState(true);
  const [massSubject, setMassSubject] = useState('');
  const [massMessage, setMassMessage] = useState('');
  const [massResult, setMassResult] = useState<MassDiscrepancyNotifyResult | null>(null);

  const [selectedMap, setSelectedMap] = useState<Map<string, SelectedVerificationItem>>(new Map());
  const [bulkStatusModal, setBulkStatusModal] = useState<VerificationStatus | null>(null);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [batchResult, setBatchResult] = useState<BulkOperationResult | null>(null);

  const [previewDoc, setPreviewDoc] = useState<{ meta: StudentDocumentMeta; blobUrl: string } | null>(
    null,
  );
  const [loadingDocId, setLoadingDocId] = useState<number | null>(null);

  const [previewProof, setPreviewProof] = useState<{
    ach: StudentAchievementRecord;
    blobUrl: string;
  } | null>(null);
  const [loadingProofId, setLoadingProofId] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (previewDoc?.blobUrl) {
        URL.revokeObjectURL(previewDoc.blobUrl);
      }
    };
  }, [previewDoc]);

  useEffect(() => {
    return () => {
      if (previewProof?.blobUrl) {
        URL.revokeObjectURL(previewProof.blobUrl);
      }
    };
  }, [previewProof]);

  const [roadmapProofTarget, setRoadmapProofTarget] = useState<{
    item: OfficerMilestoneEvidenceItem;
    trust: 'verified' | 'unverified';
  } | null>(null);
  const [roadmapProofNote, setRoadmapProofNote] = useState('');
  const [roadmapPromoteSkill, setRoadmapPromoteSkill] = useState('');
  const [roadmapProofError, setRoadmapProofError] = useState<string | null>(null);

  const discrepancyParams = new URLSearchParams();
  discrepancyParams.set('status', ledgerStatusFilter);
  if (debouncedLedgerSearch.trim()) {
    discrepancyParams.set('search', debouncedLedgerSearch.trim());
  }

  const discrepancyQuery = useQuery({
    queryKey: ['verification-discrepancies', ledgerStatusFilter, debouncedLedgerSearch, user?.uid],
    queryFn: () =>
      apiRequest<VerificationDiscrepancyQueueResponse>(
        `/api/verifications/discrepancies?${discrepancyParams.toString()}`,
      ),
    enabled: canVerify,
    placeholderData: keepPreviousData,
  });

  const queueQuery = useQuery({
    queryKey: ['verifications'],
    queryFn: () => apiRequest<VerificationQueueResponse>('/api/verifications'),
    enabled: canVerify,
  });

  const roadmapProofsQuery = useQuery({
    queryKey: ['officer-roadmap-verifications', user?.uid],
    queryFn: listOfficerRoadmapVerifications,
    enabled: canRoadmapVerify,
  });

  const massPreviewQuery = useQuery<MassDiscrepancyPreviewResponse>({
    queryKey: ['verification-mass-preview', massIncludeSubmitted, user?.uid],
    queryFn: () => previewMassDiscrepancyNotifications(massIncludeSubmitted),
    enabled: canVerify && massModalOpen,
  });

  useEffect(() => {
    if (massModalOpen && massPreviewQuery.data) {
      setMassSubject(massPreviewQuery.data.defaultSubject);
      setMassMessage(massPreviewQuery.data.defaultMessage);
    }
  }, [massModalOpen, massPreviewQuery.data]);

  const invalidateVerificationQueries = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['verification-discrepancies'] }),
      queryClient.invalidateQueries({ queryKey: ['verification-mass-preview'] }),
      queryClient.invalidateQueries({ queryKey: ['verifications'] }),
      queryClient.invalidateQueries({ queryKey: ['officer-roadmap-verifications'] }),
      queryClient.invalidateQueries({ queryKey: ['officer-cohort-readiness'] }),
      queryClient.invalidateQueries({ queryKey: ['talent'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['profile'] }),
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
    ]);
  };

  const verifyRoadmapProofMutation = useMutation({
    mutationFn: ({
      evidenceId,
      trust,
      verificationNote,
      promoteSkill,
    }: {
      evidenceId: number;
      trust: 'verified' | 'unverified';
      verificationNote?: string;
      promoteSkill?: string;
    }) =>
      verifyMilestoneEvidence(evidenceId, {
        trust,
        verificationNote: verificationNote || undefined,
        promoteSkill: promoteSkill || undefined,
      }),
    onSuccess: async (_updated, vars) => {
      await invalidateVerificationQueries();
      setRoadmapProofTarget(null);
      setRoadmapProofNote('');
      setRoadmapPromoteSkill('');
      setRoadmapProofError(null);
      announce(`Milestone evidence ${vars.trust}`);
      pushToast({
        tone: vars.trust === 'verified' ? 'success' : 'info',
        title: vars.trust === 'verified' ? 'Milestone Proof Verified' : 'Milestone Proof Flagged',
        description: vars.promoteSkill
          ? `Verified evidence and promoted "${vars.promoteSkill}" to student skills.`
          : 'Updated roadmap evidence verification status.',
      });
    },
    onError: (err: unknown) => {
      setRoadmapProofError(
        err instanceof Error ? err.message : 'Unable to update milestone evidence',
      );
    },
  });

  const massNotifyMutation = useMutation({
    mutationFn: sendMassDiscrepancyNotifications,
    onSuccess: async (res) => {
      setMassResult(res);
      await invalidateVerificationQueries();
      announce(res.summary);
      pushToast({
        tone: res.notifiedStudentsCount > 0 ? 'success' : 'info',
        title: 'Mass Discrepancy Alert Sent',
        description: res.summary,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Mass Notification Failed',
        description: err instanceof Error ? err.message : 'Unable to send mass mismatch alert',
      });
    },
  });

  const ledgerSyncMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<{ syncRun: VerificationSyncRunRecord; dryRun: boolean }>(
        '/api/verifications/ledger-sync',
        {
          method: 'POST',
          body: payload,
        },
      ),
    onSuccess: async (res) => {
      if (res.dryRun) {
        setCsvDryRunPreview(res.syncRun);
        setCsvSyncError(null);
        return;
      }
      setCsvSyncModalOpen(false);
      setCsvDryRunPreview(null);
      setCsvSyncError(null);
      setSelectedDiscrepancyIds(new Set());
      await invalidateVerificationQueries();
      announce(res.syncRun.summaryNote ?? 'College ledger sync finished');
      pushToast({
        tone: res.syncRun.discrepancyCount > 0 ? 'warning' : 'success',
        title: 'College Ledger Sync Completed',
        description: res.syncRun.summaryNote ?? `Processed ${res.syncRun.totalRecords} records.`,
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unable to sync college ledger';
      if (csvSyncModalOpen) {
        setCsvSyncError(msg);
      } else {
        pushToast({ tone: 'error', title: 'Ledger Sync Failed', description: msg });
      }
    },
  });

  const resolveDiscrepancyMutation = useMutation({
    mutationFn: (payload: {
      id: number;
      action: ResolveDiscrepancyInput['action'];
      resolutionNote?: string;
    }) =>
      apiRequest<VerificationDiscrepancyRecord>(`/api/verifications/discrepancies/${payload.id}`, {
        method: 'PATCH',
        body: {
          action: payload.action,
          resolutionNote: payload.resolutionNote,
        },
      }),
    onSuccess: async (updated) => {
      setDiscrepancyModalTarget(null);
      setDiscrepancyNote('');
      setDiscrepancyError(null);
      setSelectedDiscrepancyIds((prev) => {
        const next = new Set(prev);
        next.delete(updated.id);
        return next;
      });
      await invalidateVerificationQueries();
      announce(`Discrepancy for ${updated.studentRollNumber} updated`);
      pushToast({
        tone: 'success',
        title: 'Discrepancy Updated',
        description: `${updated.studentName} (${updated.studentRollNumber}) — ${FIELD_LABELS[updated.fieldName] ?? updated.fieldName} marked ${updated.status.replace(/_/g, ' ')}.`,
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unable to update discrepancy';
      if (discrepancyModalTarget) {
        setDiscrepancyError(msg);
      } else {
        pushToast({ tone: 'error', title: 'Update Failed', description: msg });
      }
    },
  });

  const bulkResolveMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<BulkOperationResult>('/api/verifications/discrepancies/bulk', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (res) => {
      setSelectedDiscrepancyIds(new Set());
      setBatchResult(res);
      await invalidateVerificationQueries();
      announce(res.summary);
      pushToast({
        tone: res.succeededCount > 0 ? 'success' : 'warning',
        title: 'Batch Discrepancy Update Complete',
        description: res.summary,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Batch Update Failed',
        description: err instanceof Error ? err.message : 'Unable to execute batch resolution',
      });
    },
  });

  const handleOcrAssist = async (doc: StudentDocumentMeta): Promise<void> => {
    setOcrLoadingDocId(doc.id);
    try {
      const res = await apiRequest<DocumentOcrExtractResponse>(
        `/api/verifications/documents/${doc.id}/ocr-assist`,
        { method: 'POST' },
      );
      setOcrResult(res);
      await queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    } catch (err: unknown) {
      pushToast({
        tone: 'warning',
        title: 'OCR Assist Unavailable',
        description:
          err instanceof Error
            ? err.message
            : 'Unable to extract transcript fields right now.',
      });
    } finally {
      setOcrLoadingDocId(null);
    }
  };

  const verifyMutation = useMutation({
    mutationFn: (payload: {
      itemType: VerificationItemType;
      id: number;
      verificationStatus: VerificationStatus;
      verificationNote?: string;
    }) =>
      apiRequest(`/api/verifications/${payload.itemType}/${payload.id}`, {
        method: 'PATCH',
        body: {
          verificationStatus: payload.verificationStatus,
          verificationNote: payload.verificationNote,
        },
      }),
    onSuccess: async (_res, vars) => {
      await invalidateVerificationQueries();
      setReviewTarget(null);
      setReviewNote('');
      announce(`Student claim marked ${vars.verificationStatus}`);
      pushToast({
        tone: vars.verificationStatus === 'verified' ? 'success' : 'info',
        title:
          vars.verificationStatus === 'verified'
            ? 'Authenticated by Faculty Verifier'
            : 'Revision Requested',
        description: 'The student has been notified of your verification decision.',
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Verification Failed',
        description: err instanceof Error ? err.message : 'Unable to save review decision',
      });
    },
  });

  const bulkVerifyMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<BulkOperationResult>('/api/verifications/bulk', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (res) => {
      setBulkStatusModal(null);
      setBulkNote('');
      setBulkError(null);
      setSelectedMap(new Map());
      setBatchResult(res);
      await invalidateVerificationQueries();
      announce(res.summary);
      pushToast({
        tone: res.succeededCount > 0 ? 'success' : 'warning',
        title: 'Batch Verification Complete',
        description: res.summary,
      });
    },
    onError: (err: unknown) => {
      setBulkError(err instanceof Error ? err.message : 'Unable to execute batch verification');
    },
  });

  const handlePreviewDocument = async (doc: StudentDocumentMeta): Promise<void> => {
    setLoadingDocId(doc.id);
    try {
      const blobUrl = await fetchProtectedBlobUrl(doc.downloadUrl);
      if (previewDoc?.blobUrl) {
        URL.revokeObjectURL(previewDoc.blobUrl);
      }
      setPreviewDoc({ meta: doc, blobUrl });
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'Document Preview Unavailable',
        description: err instanceof Error ? err.message : 'Unable to fetch uploaded PDF',
      });
    } finally {
      setLoadingDocId(null);
    }
  };

  const handlePreviewAchievementProof = async (ach: StudentAchievementRecord): Promise<void> => {
    setLoadingProofId(ach.id);
    try {
      const blobUrl = await fetchProtectedBlobUrl(getAchievementProofUrl(ach.id));
      if (previewProof?.blobUrl) {
        URL.revokeObjectURL(previewProof.blobUrl);
      }
      setPreviewProof({ ach, blobUrl });
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'Proof Preview Unavailable',
        description: err instanceof Error ? err.message : 'Unable to fetch credential proof',
      });
    } finally {
      setLoadingProofId(null);
    }
  };

  const needle = search.trim().toLowerCase();

  const filteredDocuments = useMemo(() => {
    const list = queueQuery.data?.documents ?? [];
    return list.filter((d) => {
      const matchStatus = statusFilter === 'all' || d.verificationStatus === statusFilter;
      const matchSearch =
        needle.length === 0 ||
        d.fileName.toLowerCase().includes(needle) ||
        d.docType.toLowerCase().includes(needle) ||
        (d.studentName ?? '').toLowerCase().includes(needle) ||
        (d.studentRollNumber ?? '').toLowerCase().includes(needle);
      return matchStatus && matchSearch;
    });
  }, [queueQuery.data, statusFilter, needle]);

  const filteredAcademicClaims = useMemo(() => {
    const list = queueQuery.data?.academicClaims ?? [];
    return list.filter((c) => {
      const matchStatus = statusFilter === 'all' || c.academicVerificationStatus === statusFilter;
      const matchSearch =
        needle.length === 0 ||
        c.studentName.toLowerCase().includes(needle) ||
        c.studentRollNumber.toLowerCase().includes(needle) ||
        c.studentDepartment.toLowerCase().includes(needle);
      return matchStatus && matchSearch;
    });
  }, [queueQuery.data, statusFilter, needle]);

  const filteredProjects = useMemo(() => {
    const list = queueQuery.data?.projects ?? [];
    return list.filter((p) => {
      const matchStatus = statusFilter === 'all' || p.verificationStatus === statusFilter;
      const matchSearch =
        needle.length === 0 ||
        p.title.toLowerCase().includes(needle) ||
        (p.studentName ?? '').toLowerCase().includes(needle) ||
        (p.studentRollNumber ?? '').toLowerCase().includes(needle);
      return matchStatus && matchSearch;
    });
  }, [queueQuery.data, statusFilter, needle]);

  const filteredAchievements = useMemo(() => {
    const list = queueQuery.data?.achievements ?? [];
    return list.filter((a) => {
      const matchStatus = statusFilter === 'all' || a.verificationStatus === statusFilter;
      const matchAffiliation =
        achievementAffiliationFilter === 'all' ||
        a.issuerAffiliation === achievementAffiliationFilter;
      const matchSearch =
        needle.length === 0 ||
        a.title.toLowerCase().includes(needle) ||
        a.issuer.toLowerCase().includes(needle) ||
        (a.affiliationBody ?? '').toLowerCase().includes(needle) ||
        (a.credentialId ?? '').toLowerCase().includes(needle) ||
        (a.studentName ?? '').toLowerCase().includes(needle) ||
        (a.studentRollNumber ?? '').toLowerCase().includes(needle);
      return matchStatus && matchAffiliation && matchSearch;
    });
  }, [queueQuery.data, statusFilter, achievementAffiliationFilter, needle]);

  const showDocuments = category === 'all' || category === 'document';
  const showAcademic = category === 'all' || category === 'academic';
  const showProjects = category === 'all' || category === 'project';
  const showAchievements = category === 'all' || category === 'achievement';

  const allVisibleItems = useMemo(() => {
    const list: Array<{ key: string; item: SelectedVerificationItem }> = [];
    if (showDocuments) {
      for (const d of filteredDocuments) {
        list.push({
          key: `document:${d.id}`,
          item: {
            itemType: 'document',
            itemId: d.id,
            title: `${d.studentName ?? 'Student'} (${d.docType})`,
          },
        });
      }
    }
    if (showAcademic) {
      for (const c of filteredAcademicClaims) {
        list.push({
          key: `academic:${c.studentId}`,
          item: {
            itemType: 'academic',
            itemId: c.studentId,
            title: `${c.studentName} Academic Marks`,
          },
        });
      }
    }
    if (showProjects) {
      for (const p of filteredProjects) {
        list.push({
          key: `project:${p.id}`,
          item: { itemType: 'project', itemId: p.id, title: p.title },
        });
      }
    }
    if (showAchievements) {
      for (const a of filteredAchievements) {
        list.push({
          key: `achievement:${a.id}`,
          item: { itemType: 'achievement', itemId: a.id, title: a.title },
        });
      }
    }
    return list;
  }, [
    showDocuments,
    showAcademic,
    showProjects,
    showAchievements,
    filteredDocuments,
    filteredAcademicClaims,
    filteredProjects,
    filteredAchievements,
  ]);

  const allVisibleSelected =
    allVisibleItems.length > 0 && allVisibleItems.every(({ key }) => selectedMap.has(key));

  const toggleItem = (key: string, item: SelectedVerificationItem): void => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.set(key, item);
      }
      return next;
    });
  };

  const toggleAllVisible = (): void => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (allVisibleSelected) {
        for (const { key } of allVisibleItems) next.delete(key);
      } else {
        for (const { key, item } of allVisibleItems) next.set(key, item);
      }
      return next;
    });
  };

  const handleBulkSubmit = (): void => {
    if (!bulkStatusModal) return;
    const parsed = bulkVerifyPortfolioSchema.safeParse({
      items: Array.from(selectedMap.values()).map((entry) => ({
        itemType: entry.itemType,
        itemId: entry.itemId,
      })),
      verificationStatus: bulkStatusModal,
      verificationNote: bulkNote.trim() || undefined,
    });
    if (!parsed.success) {
      setBulkError(parsed.error.issues[0]?.message ?? 'Select at least one verification item');
      return;
    }
    bulkVerifyMutation.mutate(parsed.data);
  };

  if (!canVerify) {
    return (
      <ErrorState
        title="Placement & Faculty Verifier Access Required"
        message="Only Placement Officers and Department Faculty Coordinators can reconcile college ledger records and authenticate student documents."
      />
    );
  }

  const discrepancies = discrepancyQuery.data?.discrepancies ?? [];
  const activeDiscrepancyIds = discrepancies
    .filter((d) => d.status === 'open' || d.status === 'student_submitted_fix')
    .map((d) => d.id);
  const allActiveDiscrepanciesSelected =
    activeDiscrepancyIds.length > 0 &&
    activeDiscrepancyIds.every((id) => selectedDiscrepancyIds.has(id));

  const toggleDiscrepancySelect = (id: number): void => {
    setSelectedDiscrepancyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllActiveDiscrepancies = (): void => {
    setSelectedDiscrepancyIds((prev) => {
      const next = new Set(prev);
      if (allActiveDiscrepanciesSelected) {
        for (const id of activeDiscrepancyIds) next.delete(id);
      } else {
        for (const id of activeDiscrepancyIds) next.add(id);
      }
      return next;
    });
  };

  const handleBulkDiscrepancyAction = (
    action: 'sync_to_ledger' | 'request_student_correction',
  ): void => {
    const parsed = bulkResolveDiscrepanciesSchema.safeParse({
      discrepancyIds: Array.from(selectedDiscrepancyIds),
      action,
      resolutionNote:
        action === 'sync_to_ledger'
          ? 'Bulk reconciled against KLE Tech college ledger.'
          : 'Please review the college ledger discrepancy in My Dossier.',
    });
    if (!parsed.success) {
      pushToast({
        tone: 'error',
        title: 'Selection Required',
        description: parsed.error.issues[0]?.message ?? 'Select at least one discrepancy.',
      });
      return;
    }
    bulkResolveMutation.mutate(parsed.data);
  };

  const handleCsvRun = (dryRun: boolean): void => {
    setCsvSyncError(null);
    const parsed = ledgerSyncRequestSchema.safeParse({
      adapter: 'registrar_csv',
      batchYear: Number(csvBatchYear) || 2027,
      csvText,
      dryRun,
    });
    if (!parsed.success) {
      setCsvSyncError(parsed.error.issues[0]?.message ?? 'Review CSV ledger fields');
      return;
    }
    ledgerSyncMutation.mutate(parsed.data);
  };

  const handleCsvFileUpload = (file: File | undefined): void => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setCsvDryRunPreview(null);
      }
    };
    reader.readAsText(file);
  };

  const handleSubmitDiscrepancyModal = (): void => {
    if (!discrepancyModalTarget) return;
    const parsed = resolveDiscrepancySchema.safeParse({
      action: discrepancyModalTarget.action,
      resolutionNote: discrepancyNote.trim() || undefined,
    });
    if (!parsed.success) {
      setDiscrepancyError(parsed.error.issues[0]?.message ?? 'Review resolution details');
      return;
    }
    resolveDiscrepancyMutation.mutate({
      id: discrepancyModalTarget.record.id,
      action: parsed.data.action,
      resolutionNote: parsed.data.resolutionNote,
    });
  };

  const visibleCount =
    (showDocuments ? filteredDocuments.length : 0) +
    (showAcademic ? filteredAcademicClaims.length : 0) +
    (showProjects ? filteredProjects.length : 0) +
    (showAchievements ? filteredAchievements.length : 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          user?.assignedDepartment
            ? `Verification & Ledger Desk · ${user.assignedDepartment}`
            : 'Automated College Ledger & Verification Desk'
        }
        title={
          <>
            College Ledger &amp; <span className="grad">Verification Console</span>
          </>
        }
        subtitle="Reconcile student-entered academics deterministically against university exam records, resolve flagged discrepancies, and audit transcript PDFs."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {consoleMode === 'ledger' && (discrepancyQuery.data?.summary.blockingStudentsCount ?? 0) > 0 && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Mail className="h-4 w-4" aria-hidden="true" />}
                onClick={() => {
                  setMassResult(null);
                  setMassModalOpen(true);
                }}
              >
                Mass Alert All ({discrepancyQuery.data?.summary.blockingStudentsCount ?? 0})
              </Button>
            )}
            {consoleMode === 'ledger' && canLedgerSync && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => {
                    setCsvDryRunPreview(null);
                    setCsvSyncError(null);
                    setCsvSyncModalOpen(true);
                  }}
                >
                  Upload Registrar CSV
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={ledgerSyncMutation.isPending && !csvSyncModalOpen}
                  leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    ledgerSyncMutation.mutate({
                      adapter: 'mock_erp',
                      batchYear: 2027,
                      dryRun: false,
                    })
                  }
                >
                  Sync Mock College ERP
                </Button>
              </>
            )}
            {consoleMode === 'claims' && canBulkVerify && allVisibleItems.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<CheckSquare className="h-4 w-4" aria-hidden="true" />}
                onClick={toggleAllVisible}
              >
                {allVisibleSelected
                  ? 'Deselect Visible'
                  : `Select All Visible (${allVisibleItems.length})`}
              </Button>
            )}
          </div>
        }
        tabs={
          <HubTabBar
            ariaLabel="Verification workspace mode"
            activeId={consoleMode}
            onChange={setConsoleMode}
            tabs={[
              {
                id: 'ledger',
                label: 'Ledger Discrepancies',
                count: discrepancyQuery.data?.summary.blockingStudentsCount ?? 0,
              },
              {
                id: 'claims',
                label: 'PDF & Portfolio Claims',
                count:
                  (queueQuery.data?.documents.filter((d) => d.verificationStatus === 'pending').length ?? 0) +
                  (queueQuery.data?.academicClaims.filter((a) => a.academicVerificationStatus === 'pending')
                    .length ?? 0) +
                  (queueQuery.data?.projects.filter((p) => p.verificationStatus === 'pending').length ?? 0) +
                  (queueQuery.data?.achievements.filter((a) => a.verificationStatus === 'pending').length ?? 0),
              },
              ...(canRoadmapVerify
                ? [
                    {
                      id: 'roadmap' as const,
                      label: 'Milestone Proofs',
                      count: (roadmapProofsQuery.data?.items ?? []).filter((e) => e.trust !== 'verified')
                        .length,
                    },
                  ]
                : []),
            ]}
          />
        }
      />

      {consoleMode === 'ledger' ? (
        <div className="space-y-5">
          {/* KPI Strip */}
          {discrepancyQuery.data && (
            <SurfaceCard padding="none" className="overflow-hidden">
              <div className="grid grid-cols-2 divide-y divide-[var(--border)] sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
                <button
                  type="button"
                  onClick={() => setLedgerStatusFilter('resolved_synced_to_ledger')}
                  className="p-4 text-left transition-colors hover:bg-[var(--surface-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-inset"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">
                    Auto-Verified Cohort
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--foreground)]">
                    {discrepancyQuery.data.summary.verifiedStudentsCount}
                    <span className="text-xs font-normal text-[var(--muted-foreground)]">
                      {' '}
                      / {discrepancyQuery.data.summary.totalCohortStudentsCount}
                    </span>
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerStatusFilter('open')}
                  className={`p-4 text-left transition-colors hover:bg-[var(--surface-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-inset ${
                    ledgerStatusFilter === 'open' ? 'bg-[var(--accent-surface)]/30' : ''
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">
                    Open Blocking Flags
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--warning)]">
                    {discrepancyQuery.data.summary.openCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerStatusFilter('student_submitted_fix')}
                  className={`p-4 text-left transition-colors hover:bg-[var(--surface-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-inset ${
                    ledgerStatusFilter === 'student_submitted_fix'
                      ? 'bg-[var(--accent-surface)]/30'
                      : ''
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">
                    Student Fixes Pending
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--primary)]">
                    {discrepancyQuery.data.summary.studentFixCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerStatusFilter('resolved_synced_to_ledger')}
                  className={`p-4 text-left transition-colors hover:bg-[var(--surface-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-inset ${
                    ledgerStatusFilter === 'resolved_synced_to_ledger'
                      ? 'bg-[var(--accent-surface)]/30'
                      : ''
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">
                    Resolved / Reconciled
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--success)]">
                    {discrepancyQuery.data.summary.resolvedCount}
                  </p>
                </button>
              </div>
            </SurfaceCard>
          )}

          {/* Latest Sync Run Telemetry */}
          {discrepancyQuery.data?.latestSyncRun ? (
            <SurfaceCard padding="sm" className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-[var(--foreground)]">
                    Last Ledger Sync ·{' '}
                    <span className="font-mono uppercase">
                      {discrepancyQuery.data.latestSyncRun.adapterType}
                    </span>{' '}
                    (Batch {discrepancyQuery.data.latestSyncRun.batchYear})
                  </p>
                  <p className="text-[var(--muted-foreground)]">
                    {discrepancyQuery.data.latestSyncRun.summaryNote}
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                {format(new Date(discrepancyQuery.data.latestSyncRun.createdAt), 'dd MMM yyyy · HH:mm')}
              </span>
            </SurfaceCard>
          ) : (
            <Alert
              tone="info"
              title="Ready for Automated College-Ledger Reconciliation"
              description='Click "Sync Mock College ERP" to compare all student-entered CGPA, 10th/12th marks, and backlogs against university records, or upload a Registrar CSV export.'
            />
          )}

          {/* Discrepancy Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <FilterToolbar
                search={ledgerSearch}
                onSearchChange={setLedgerSearch}
                searchPlaceholder="Filter by USN, student name, department, or reason code..."
                statusFilter={ledgerStatusFilter}
                onStatusFilterChange={(val) => {
                  setLedgerStatusFilter(val);
                  setSelectedDiscrepancyIds(new Set());
                }}
                statusOptions={[
                  { value: 'active', label: 'Active Blocking (Open + Student Fix)' },
                  { value: 'open', label: 'Open Mismatch' },
                  { value: 'student_submitted_fix', label: 'Student Fix Pending' },
                  { value: 'resolved_synced_to_ledger', label: 'Synced to Ledger' },
                  { value: 'resolved_officer_override', label: 'Officer Override' },
                  { value: 'dismissed', label: 'Dismissed' },
                  { value: 'all', label: 'All Discrepancies' },
                ]}
              />
            </div>
            {canBulkVerify && activeDiscrepancyIds.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<CheckSquare className="h-4 w-4" aria-hidden="true" />}
                onClick={toggleAllActiveDiscrepancies}
              >
                {allActiveDiscrepanciesSelected
                  ? 'Deselect Active'
                  : `Select Active (${activeDiscrepancyIds.length})`}
              </Button>
            )}
          </div>

          {discrepancyQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-32" />
              <Skeleton className="h-32" />
            </div>
          ) : discrepancyQuery.isError ? (
            <ErrorState
              message={
                discrepancyQuery.error instanceof Error
                  ? discrepancyQuery.error.message
                  : 'Unable to load discrepancy queue'
              }
              onRetry={() => void discrepancyQuery.refetch()}
            />
          ) : discrepancies.length === 0 ? (
            <EmptyState
              title="No academic discrepancies in this view"
              description={
                discrepancyQuery.data?.latestSyncRun
                  ? 'All matching student records are reconciled with the college ledger.'
                  : 'Run a Mock College ERP sync or upload a Registrar CSV to detect academic mismatches automatically.'
              }
              actionLabel={canLedgerSync ? 'Run College ERP Sync' : undefined}
              onAction={
                canLedgerSync
                  ? () =>
                      ledgerSyncMutation.mutate({
                        adapter: 'mock_erp',
                        batchYear: 2027,
                        dryRun: false,
                      })
                  : undefined
              }
            />
          ) : (
            <SurfaceCard padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">
                    <tr>
                      {canBulkVerify && <th className="w-10 px-4 py-3">Sel</th>}
                      <th className="px-4 py-3">Candidate &amp; USN</th>
                      <th className="px-4 py-3">Field &amp; Reason</th>
                      <th className="px-4 py-3">Student Claimed</th>
                      <th className="px-4 py-3">College Ledger</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Officer Resolution</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {discrepancies.map((disc) => {
                      const isActive =
                        disc.status === 'open' || disc.status === 'student_submitted_fix';
                      const isSelected = selectedDiscrepancyIds.has(disc.id);
                      const statusMeta = DISCREPANCY_STATUS_LABELS[disc.status] ?? {
                        label: disc.status,
                        tone: 'neutral' as const,
                      };
                      return (
                        <tr
                          key={disc.id}
                          className={`transition-colors hover:bg-[var(--surface-muted)]/50 ${
                            isSelected ? 'bg-[var(--accent-surface)]/25' : ''
                          }`}
                        >
                          {canBulkVerify && (
                            <td className="px-4 py-3 align-top">
                              {isActive && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleDiscrepancySelect(disc.id)}
                                  aria-label={`Select discrepancy for ${disc.studentRollNumber}`}
                                  className="mt-1 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)] cursor-pointer"
                                />
                              )}
                            </td>
                          )}
                          <td className="px-4 py-3 align-top">
                            <p className="font-semibold text-[var(--foreground)]">
                              {disc.studentName}
                            </p>
                            <p className="font-mono text-xs text-[var(--muted-foreground)]">
                              {disc.studentRollNumber} · {disc.studentDepartment}
                            </p>
                            {disc.studentExplanation && (
                              <p className="mt-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs text-[var(--foreground)]">
                                <span className="font-semibold">Student note:</span>{' '}
                                {disc.studentExplanation}
                              </p>
                            )}
                            {disc.resolutionNote && (
                              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                                <span className="font-semibold text-[var(--foreground)]">
                                  {disc.resolvedByName ?? 'Officer'}:
                                </span>{' '}
                                {disc.resolutionNote}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <p className="font-medium text-[var(--foreground)]">
                              {FIELD_LABELS[disc.fieldName] ?? disc.fieldName}
                            </p>
                            <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
                              {disc.reasonCode}
                            </p>
                          </td>
                          <td className="px-4 py-3 align-top font-mono text-xs font-semibold tabular-nums text-[var(--error)]">
                            {disc.studentClaimedValue}
                          </td>
                          <td className="px-4 py-3 align-top font-mono text-xs font-semibold tabular-nums text-[var(--success)]">
                            {disc.ledgerOfficialValue}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <Badge tone={statusMeta.tone} label={statusMeta.label} />
                          </td>
                          <td className="px-4 py-3 align-top text-right">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {isActive ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    isLoading={
                                      resolveDiscrepancyMutation.isPending &&
                                      resolveDiscrepancyMutation.variables?.id === disc.id
                                    }
                                    onClick={() =>
                                      resolveDiscrepancyMutation.mutate({
                                        id: disc.id,
                                        action: 'sync_to_ledger',
                                        resolutionNote:
                                          'Reconciled to official college ledger value.',
                                      })
                                    }
                                  >
                                    Sync to Ledger
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setDiscrepancyNote('');
                                      setDiscrepancyError(null);
                                      setDiscrepancyModalTarget({
                                        record: disc,
                                        action: 'approve_override',
                                      });
                                    }}
                                  >
                                    Override
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setDiscrepancyNote(
                                        'Please verify against your semester grade card and respond in My Dossier.',
                                      );
                                      setDiscrepancyError(null);
                                      setDiscrepancyModalTarget({
                                        record: disc,
                                        action: 'request_student_correction',
                                      });
                                    }}
                                  >
                                    Ask Student
                                  </Button>
                                </>
                              ) : (
                                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                                  {disc.resolvedAt
                                    ? format(new Date(disc.resolvedAt), 'dd MMM HH:mm')
                                    : 'Closed'}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </SurfaceCard>
          )}
        </div>
      ) : (
        <>
          {/* Category Filter Tabs */}
          <HubTabBar
            ariaLabel="Claim category filter"
            size="sm"
            activeId={category}
            onChange={setCategory}
            tabs={[
              {
                id: 'all',
                label: 'All',
                count:
                  filteredDocuments.length +
                  filteredAcademicClaims.length +
                  filteredProjects.length +
                  filteredAchievements.length,
              },
              { id: 'document', label: 'PDF Documents', count: filteredDocuments.length },
              { id: 'academic', label: 'Academic Marks', count: filteredAcademicClaims.length },
              { id: 'project', label: 'Projects', count: filteredProjects.length },
              { id: 'achievement', label: 'Achievements', count: filteredAchievements.length },
            ]}
          />

          <FilterToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter by student name, USN roll number, or claim title..."
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            statusOptions={[
              { value: 'pending', label: 'Pending Review' },
              { value: 'verified', label: 'Verified' },
              { value: 'needs_revision', label: 'Revision Requested' },
              { value: 'all', label: 'All Items' },
            ]}
          />

          {queueQuery.isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-44" />
              <Skeleton className="h-44" />
            </div>
          ) : queueQuery.isError ? (
            <ErrorState
              message={
                queueQuery.error instanceof Error
                  ? queueQuery.error.message
                  : 'Unable to fetch verification queue'
              }
              onRetry={() => void queueQuery.refetch()}
            />
          ) : visibleCount === 0 ? (
            <EmptyState
              title="No student claims match this filter"
              description="Switch status filters or claim categories to inspect verified or revision-requested submissions."
              actionLabel="View All Submissions"
              onAction={() => {
                setStatusFilter('all');
                setCategory('all');
              }}
            />
          ) : (
        <div aria-live="polite" className="space-y-8">
          {/* 1. Uploaded PDF Documents (Resume / Transcript) */}
          {showDocuments && filteredDocuments.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Uploaded Resume &amp; Transcript PDFs ({filteredDocuments.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredDocuments.map((doc, idx) => {
                  const key = `document:${doc.id}`;
                  const isSelected = selectedMap.has(key);
                  return (
                    <SurfaceCard
                      key={`doc-${doc.id}`}
                      tilt
                      staggerMs={40 + Math.min(idx, 6) * 45}
                      className={`flex flex-col justify-between gap-4 ${
                        isSelected ? 'border-[var(--primary)] bg-[var(--accent-surface)]/25' : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            {canBulkVerify && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  toggleItem(key, {
                                    itemType: 'document',
                                    itemId: doc.id,
                                    title: `${doc.studentName ?? 'Student'} (${doc.docType})`,
                                  })
                                }
                                aria-label={`Select document ${doc.fileName}`}
                                className="mt-1 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)] cursor-pointer shrink-0"
                              />
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                                <FileText
                                  className="h-3.5 w-3.5 text-[var(--primary)]"
                                  aria-hidden="true"
                                />
                                <span>
                                  {doc.studentName} ({doc.studentRollNumber})
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="capitalize">{doc.docType} PDF</span>
                              </div>
                              <h3 className="mt-1 text-base font-semibold text-[var(--foreground)]">
                                {doc.fileName}
                              </h3>
                              <p className="font-mono text-xs text-[var(--muted-foreground)] tabular-nums">
                                {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB · {doc.studentDepartment}
                              </p>
                            </div>
                          </div>
                          <VerificationBadge status={doc.verificationStatus} />
                        </div>

                        {doc.verificationNote && (
                          <p className="text-xs text-[var(--muted-foreground)]">
                            Last note: {doc.verificationNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            isLoading={loadingDocId === doc.id}
                            leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => void handlePreviewDocument(doc)}
                          >
                            Preview PDF
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            isLoading={ocrLoadingDocId === doc.id}
                            leftIcon={<ScanText className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => void handleOcrAssist(doc)}
                          >
                            PII-Redacted OCR
                          </Button>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => {
                              setReviewNote(doc.verificationNote ?? '');
                              setReviewTarget({
                                itemType: 'document',
                                id: doc.id,
                                title: `${doc.docType === 'transcript' ? 'Transcript' : 'Resume'} PDF — ${doc.fileName}`,
                                studentName: doc.studentName ?? 'Student',
                                targetStatus: 'needs_revision',
                              });
                            }}
                          >
                            Request Revision
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => {
                              setReviewNote(
                                doc.verificationNote ??
                                  'PDF document inspected and verified against student credentials.',
                              );
                              setReviewTarget({
                                itemType: 'document',
                                id: doc.id,
                                title: `${doc.docType === 'transcript' ? 'Transcript' : 'Resume'} PDF — ${doc.fileName}`,
                                studentName: doc.studentName ?? 'Student',
                                targetStatus: 'verified',
                              });
                            }}
                          >
                            Verify PDF
                          </Button>
                        </div>
                      </div>
                    </SurfaceCard>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. Academic Marks & Standing Claims */}
          {showAcademic && filteredAcademicClaims.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Academic Marks &amp; Transcript Claims ({filteredAcademicClaims.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredAcademicClaims.map((claim, idx) => {
                  const key = `academic:${claim.studentId}`;
                  const isSelected = selectedMap.has(key);
                  return (
                    <SurfaceCard
                      key={`acad-${claim.studentId}`}
                      tilt
                      staggerMs={40 + Math.min(idx, 6) * 45}
                      className={`flex flex-col justify-between gap-4 ${
                        isSelected ? 'border-[var(--primary)] bg-[var(--accent-surface)]/25' : ''
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            {canBulkVerify && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  toggleItem(key, {
                                    itemType: 'academic',
                                    itemId: claim.studentId,
                                    title: `${claim.studentName} Academic Marks`,
                                  })
                                }
                                aria-label={`Select academic claim for ${claim.studentName}`}
                                className="mt-1 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)] cursor-pointer shrink-0"
                              />
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                                <GraduationCap
                                  className="h-3.5 w-3.5 text-[var(--primary)]"
                                  aria-hidden="true"
                                />
                                <span className="font-mono">{claim.studentRollNumber}</span>
                                <span aria-hidden="true">·</span>
                                <span>{claim.studentDepartment}</span>
                              </div>
                              <h3 className="mt-1 text-base font-semibold text-[var(--foreground)]">
                                {claim.studentName} — Class of {claim.graduationYear}
                              </h3>
                            </div>
                          </div>
                          <VerificationBadge status={claim.academicVerificationStatus} />
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs sm:grid-cols-4">
                          <div>
                            <p className="text-[var(--muted-foreground)]">CGPA</p>
                            <p className="font-mono font-bold tabular-nums text-[var(--foreground)]">
                              {claim.cgpa.toFixed(2)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[var(--muted-foreground)]">10th %</p>
                            <p className="font-mono font-bold tabular-nums text-[var(--foreground)]">
                              {claim.tenthPercentage.toFixed(1)}%
                            </p>
                          </div>
                          <div>
                            <p className="text-[var(--muted-foreground)]">12th %</p>
                            <p className="font-mono font-bold tabular-nums text-[var(--foreground)]">
                              {claim.twelfthPercentage.toFixed(1)}%
                            </p>
                          </div>
                          <div>
                            <p className="text-[var(--muted-foreground)]">Backlogs</p>
                            <p className="font-mono font-bold tabular-nums text-[var(--foreground)]">
                              {claim.activeBacklogs}
                            </p>
                          </div>
                        </div>

                        {claim.academicVerificationNote && (
                          <p className="text-xs text-[var(--muted-foreground)]">
                            Last note: {claim.academicVerificationNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-3">
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => {
                            setReviewNote(claim.academicVerificationNote ?? '');
                            setReviewTarget({
                              itemType: 'academic',
                              id: claim.studentId,
                              title: `Academic Marks (CGPA ${claim.cgpa.toFixed(2)})`,
                              studentName: claim.studentName,
                              targetStatus: 'needs_revision',
                            });
                          }}
                        >
                          Request Revision
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => {
                            setReviewNote(
                              claim.academicVerificationNote ??
                                'CGPA, 10th, 12th, and backlog status verified against official university grade ledger.',
                            );
                            setReviewTarget({
                              itemType: 'academic',
                              id: claim.studentId,
                              title: `Academic Marks (CGPA ${claim.cgpa.toFixed(2)})`,
                              studentName: claim.studentName,
                              targetStatus: 'verified',
                            });
                          }}
                        >
                          Verify Marks
                        </Button>
                      </div>
                    </SurfaceCard>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Engineering Projects */}
          {showProjects && filteredProjects.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Submitted Projects ({filteredProjects.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredProjects.map((proj, idx) => {
                  const key = `project:${proj.id}`;
                  const isSelected = selectedMap.has(key);
                  return (
                    <SurfaceCard
                      key={`proj-${proj.id}`}
                      tilt
                      staggerMs={40 + Math.min(idx, 6) * 45}
                      className={`flex flex-col justify-between gap-4 ${
                        isSelected ? 'border-[var(--primary)] bg-[var(--accent-surface)]/25' : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            {canBulkVerify && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  toggleItem(key, {
                                    itemType: 'project',
                                    itemId: proj.id,
                                    title: proj.title,
                                  })
                                }
                                aria-label={`Select project ${proj.title}`}
                                className="mt-1 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)] cursor-pointer shrink-0"
                              />
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                                <FolderGit2
                                  className="h-3.5 w-3.5 text-[var(--primary)]"
                                  aria-hidden="true"
                                />
                                <span>
                                  {proj.studentName} ({proj.studentRollNumber})
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{proj.studentDepartment}</span>
                              </div>
                              <h3 className="mt-1 text-base font-semibold text-[var(--foreground)]">
                                {proj.title}
                              </h3>
                            </div>
                          </div>
                          <VerificationBadge status={proj.verificationStatus} />
                        </div>

                        <p className="text-sm text-[var(--muted-foreground)]">{proj.summary}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {proj.techStack.map((t) => (
                            <Chip key={t} label={t} />
                          ))}
                        </div>
                        {proj.verificationNote && (
                          <p className="text-xs text-[var(--muted-foreground)]">
                            Last note: {proj.verificationNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                        <div className="flex gap-3 text-xs">
                          {proj.repoUrl && (
                            <a
                              href={proj.repoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline"
                            >
                              Inspect Repo <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => {
                              setReviewNote(proj.verificationNote ?? '');
                              setReviewTarget({
                                itemType: 'project',
                                id: proj.id,
                                title: proj.title,
                                studentName: proj.studentName ?? 'Student',
                                targetStatus: 'needs_revision',
                              });
                            }}
                          >
                            Request Revision
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => {
                              setReviewNote(
                                proj.verificationNote ??
                                  'Verified against academic capstone & repository commits.',
                              );
                              setReviewTarget({
                                itemType: 'project',
                                id: proj.id,
                                title: proj.title,
                                studentName: proj.studentName ?? 'Student',
                                targetStatus: 'verified',
                              });
                            }}
                          >
                            Verify
                          </Button>
                        </div>
                      </div>
                    </SurfaceCard>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Achievements & Certifications */}
          {showAchievements && (filteredAchievements.length > 0 || achievementAffiliationFilter !== 'all') && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Submitted Achievements &amp; Certifications ({filteredAchievements.length})
                </h2>
                <HubTabBar
                  ariaLabel="Achievement issuer affiliation filter"
                  size="sm"
                  activeId={achievementAffiliationFilter}
                  onChange={setAchievementAffiliationFilter}
                  tabs={[
                    { id: 'all', label: 'All Issuers' },
                    { id: 'kle_tech_affiliated', label: 'KLE Tech Affiliated' },
                    { id: 'external', label: 'External' },
                  ]}
                />
              </div>
              {filteredAchievements.length === 0 ? (
                <EmptyState
                  title="No achievements match this affiliation filter"
                  description="Switch back to All Issuers to inspect external and KLE Tech credentials."
                />
              ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredAchievements.map((ach, idx) => {
                  const key = `achievement:${ach.id}`;
                  const isSelected = selectedMap.has(key);
                  const isKleAffiliated = ach.issuerAffiliation === 'kle_tech_affiliated';
                  return (
                    <SurfaceCard
                      key={`ach-${ach.id}`}
                      tilt
                      staggerMs={40 + Math.min(idx, 6) * 45}
                      className={`flex flex-col justify-between gap-4 ${
                        isSelected ? 'border-[var(--primary)] bg-[var(--accent-surface)]/25' : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            {canBulkVerify && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  toggleItem(key, {
                                    itemType: 'achievement',
                                    itemId: ach.id,
                                    title: ach.title,
                                  })
                                }
                                aria-label={`Select achievement ${ach.title}`}
                                className="mt-1 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)] cursor-pointer shrink-0"
                              />
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                                <Award
                                  className="h-3.5 w-3.5 text-[var(--primary)]"
                                  aria-hidden="true"
                                />
                                <span>
                                  {ach.studentName} ({ach.studentRollNumber})
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="capitalize">{ach.category}</span>
                                {isKleAffiliated && (
                                  <Badge tone="info" label="KLE Tech Affiliated" />
                                )}
                              </div>
                              <h3 className="mt-1 text-base font-semibold text-[var(--foreground)]">
                                {ach.title}
                              </h3>
                              <p className="text-xs text-[var(--muted-foreground)]">
                                {ach.issuer} · {ach.achievedDate}
                              </p>
                              {(ach.affiliationBody || ach.credentialId) && (
                                <p className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                                  {ach.affiliationBody ? `${ach.affiliationBody}` : ''}
                                  {ach.affiliationBody && ach.credentialId ? ' · ' : ''}
                                  {ach.credentialId ? `ID: ${ach.credentialId}` : ''}
                                </p>
                              )}
                            </div>
                          </div>
                          <VerificationBadge status={ach.verificationStatus} />
                        </div>
                        <p className="text-sm text-[var(--muted-foreground)]">{ach.description}</p>
                        {ach.verificationNote && (
                          <p className="text-xs text-[var(--muted-foreground)]">
                            Last note: {ach.verificationNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {ach.proofDownloadUrl && (
                            <Button
                              variant="outline"
                              size="sm"
                              isLoading={loadingProofId === ach.id}
                              leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() => void handlePreviewAchievementProof(ach)}
                            >
                              Preview Proof
                            </Button>
                          )}
                          {ach.credentialUrl && (
                            <a
                              href={ach.credentialUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline"
                            >
                              Verify Certificate <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => {
                              setReviewNote(ach.verificationNote ?? '');
                              setReviewTarget({
                                itemType: 'achievement',
                                id: ach.id,
                                title: ach.title,
                                studentName: ach.studentName ?? 'Student',
                                targetStatus: 'needs_revision',
                              });
                            }}
                          >
                            Request Revision
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => {
                              setReviewNote(
                                ach.verificationNote ??
                                  'Credential URL & issuer certificate verified by Faculty Verifier.',
                              );
                              setReviewTarget({
                                itemType: 'achievement',
                                id: ach.id,
                                title: ach.title,
                                studentName: ach.studentName ?? 'Student',
                                targetStatus: 'verified',
                              });
                            }}
                          >
                            Verify
                          </Button>
                        </div>
                      </div>
                    </SurfaceCard>
                  );
                })}
              </div>
              )}
            </div>
          )}
        </div>
          )}
        </>
      )}

      {consoleMode === 'roadmap' && canRoadmapVerify && (
        <div className="space-y-4">
          <SurfaceCard padding="sm" className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex-1 max-w-md">
              <SearchInput
                label="Search Milestone Proofs"
                value={roadmapSearch}
                onChange={setRoadmapSearch}
                placeholder="Student name, USN, skill topic, or phase..."
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {roadmapSearch && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRoadmapSearch('');
                    const next = new URLSearchParams(searchParams);
                    next.delete('search');
                    setSearchParams(next, { replace: true });
                  }}
                >
                  Reset Search
                </Button>
              )}
              <Link
                to="/roster?tab=readiness"
                className="inline-flex min-h-[32px] items-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--primary)]/50 hover:text-[var(--primary)]"
              >
                Cohort Readiness →
              </Link>
            </div>
          </SurfaceCard>
          {roadmapProofsQuery.isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-36" />
              <Skeleton className="h-36" />
            </div>
          ) : roadmapProofsQuery.isError ? (
            <ErrorState
              message={
                roadmapProofsQuery.error instanceof Error
                  ? roadmapProofsQuery.error.message
                  : 'Unable to load student roadmap proofs'
              }
              onRetry={() => void roadmapProofsQuery.refetch()}
            />
          ) : (() => {
            const q = roadmapSearch.trim().toLowerCase();
            const filteredProofs = (roadmapProofsQuery.data?.items ?? []).filter((item) => {
              if (!q) return true;
              return (
                item.studentName.toLowerCase().includes(q) ||
                item.studentRollNumber.toLowerCase().includes(q) ||
                item.studentDepartment.toLowerCase().includes(q) ||
                item.milestoneTitle.toLowerCase().includes(q) ||
                item.milestonePhase.toLowerCase().includes(q) ||
                item.urlOrText.toLowerCase().includes(q)
              );
            });
            if (filteredProofs.length === 0) {
              return (
                <EmptyState
                  title={
                    roadmapSearch
                      ? 'No milestone proofs match this search'
                      : 'No milestone proofs submitted yet'
                  }
                  description={
                    roadmapSearch
                      ? 'Clear the search filter to review all pending roadmap milestone evidence.'
                      : 'When students attach links, certificates, or reflection notes to their placement roadmap milestones, they will appear here for faculty sign-off.'
                  }
                  actionLabel={roadmapSearch ? 'Reset Search' : undefined}
                  onAction={roadmapSearch ? () => setRoadmapSearch('') : undefined}
                />
              );
            }
            return (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredProofs.map((item) => {
                const isUrl = item.urlOrText.startsWith('http://') || item.urlOrText.startsWith('https://');
                return (
                  <SurfaceCard key={item.evidenceId} className="flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-mono text-[var(--muted-foreground)]">
                            {item.studentName} ({item.studentRollNumber}) · {item.studentDepartment}
                          </p>
                          <h3 className="mt-0.5 text-base font-semibold text-[var(--foreground)]">
                            {item.milestoneTitle}
                          </h3>
                          <p className="text-xs text-[var(--muted-foreground)] capitalize">
                            Phase: {item.milestonePhase} · Proof type: {item.kind}
                          </p>
                        </div>
                        <Badge
                          tone={
                            item.trust === 'verified'
                              ? 'success'
                              : item.trust === 'unverified'
                                ? 'warning'
                                : 'info'
                          }
                          label={item.trust.replace(/_/g, ' ')}
                        />
                      </div>

                      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-2.5 text-xs">
                        {isUrl ? (
                          <a
                            href={item.urlOrText}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 break-all font-mono text-[var(--primary)] hover:underline"
                          >
                            {item.urlOrText}
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <p className="text-[var(--foreground)]">{item.urlOrText}</p>
                        )}
                      </div>

                      {item.verificationNote && (
                        <p className="text-xs text-[var(--muted-foreground)]">
                          Note: {item.verificationNote}
                          {item.verifiedByName ? ` — ${item.verifiedByName}` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => {
                          setRoadmapProofError(null);
                          setRoadmapProofNote(item.verificationNote ?? '');
                          setRoadmapPromoteSkill('');
                          setRoadmapProofTarget({ item, trust: 'unverified' });
                        }}
                      >
                        Mark Unverified
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => {
                          setRoadmapProofError(null);
                          setRoadmapProofNote(
                            item.verificationNote ?? 'Verified roadmap milestone submission.',
                          );
                          setRoadmapPromoteSkill('');
                          setRoadmapProofTarget({ item, trust: 'verified' });
                        }}
                      >
                        Verify &amp; Promote Skill
                      </Button>
                    </div>
                  </SurfaceCard>
                );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {consoleMode === 'ledger' && canBulkVerify && (
        <FloatingSelectionDock
          selectedCount={selectedDiscrepancyIds.size}
          itemLabel="discrepancy flag(s)"
          onClear={() => setSelectedDiscrepancyIds(new Set())}
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                isLoading={bulkResolveMutation.isPending}
                onClick={() => handleBulkDiscrepancyAction('request_student_correction')}
              >
                Ask Selected Students
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={bulkResolveMutation.isPending}
                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => handleBulkDiscrepancyAction('sync_to_ledger')}
              >
                Sync Selected to Ledger
              </Button>
            </>
          }
        />
      )}

      {consoleMode === 'claims' && canBulkVerify && (
        <FloatingSelectionDock
          selectedCount={selectedMap.size}
          itemLabel="student claim(s)"
          onClear={() => setSelectedMap(new Map())}
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  setBulkError(null);
                  setBulkNote('Please attach supporting faculty certificate / corrected record for audit.');
                  setBulkStatusModal('needs_revision');
                }}
              >
                Request Revision
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  setBulkError(null);
                  setBulkNote('Verified in department faculty audit.');
                  setBulkStatusModal('verified');
                }}
              >
                Verify Selected
              </Button>
            </>
          }
        />
      )}

      {/* Protected PDF Document Preview Modal */}
      <ModalDialog
        isOpen={previewDoc !== null}
        onClose={() => {
          if (previewDoc?.blobUrl) {
            URL.revokeObjectURL(previewDoc.blobUrl);
          }
          setPreviewDoc(null);
        }}
        title={previewDoc?.meta.fileName ?? 'Student PDF Preview'}
        description={
          previewDoc
            ? `${previewDoc.meta.studentName ?? 'Student'} (${previewDoc.meta.studentRollNumber ?? ''}) · ${previewDoc.meta.docType.toUpperCase()}`
            : undefined
        }
        size="lg"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            {previewDoc && (
              <a
                href={previewDoc.blobUrl}
                download={previewDoc.meta.fileName}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                Download Original PDF
              </a>
            )}
            <Button
              variant="primary"
              onClick={() => {
                if (previewDoc?.blobUrl) {
                  URL.revokeObjectURL(previewDoc.blobUrl);
                }
                setPreviewDoc(null);
              }}
            >
              Close Preview
            </Button>
          </div>
        }
      >
        {previewDoc && (
          <iframe
            title={`PDF preview for ${previewDoc.meta.fileName}`}
            src={previewDoc.blobUrl}
            className="h-[65vh] w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-white"
          />
        )}
      </ModalDialog>

      {/* Single Item Verification Modal */}
      <ModalDialog
        isOpen={reviewTarget !== null}
        onClose={() => setReviewTarget(null)}
        title={
          reviewTarget?.targetStatus === 'verified'
            ? 'Authenticate Student Claim as Verified'
            : 'Request Claim Revision'
        }
        description={
          reviewTarget ? `${reviewTarget.studentName} — ${reviewTarget.title}` : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={verifyMutation.isPending}
              onClick={() => {
                if (!reviewTarget) return;
                verifyMutation.mutate({
                  itemType: reviewTarget.itemType,
                  id: reviewTarget.id,
                  verificationStatus: reviewTarget.targetStatus,
                  verificationNote: reviewNote.trim() || undefined,
                });
              }}
            >
              {reviewTarget?.targetStatus === 'verified'
                ? 'Confirm Faculty Stamp'
                : 'Send Revision Request'}
            </Button>
          </>
        }
      >
        <Textarea
          label="Faculty Verifier Audit Note"
          value={reviewNote}
          onChange={(e) => setReviewNote(e.target.value)}
          placeholder="Record PDF inspection note, grade ledger cross-check, or what needs correction..."
        />
      </ModalDialog>

      {/* Batch Verification Modal */}
      <ModalDialog
        isOpen={bulkStatusModal !== null}
        onClose={() => setBulkStatusModal(null)}
        title={
          bulkStatusModal === 'verified'
            ? `Verify ${selectedMap.size} Selected Claim(s)`
            : `Request Revision for ${selectedMap.size} Claim(s)`
        }
        description="Applies a shared Faculty Verifier decision across selected documents, academic marks, projects, and achievements."
        footer={
          <>
            <Button variant="outline" onClick={() => setBulkStatusModal(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={bulkVerifyMutation.isPending}
              onClick={handleBulkSubmit}
            >
              {bulkStatusModal === 'verified' ? 'Confirm Batch Verify' : 'Send Revision Batch'}
            </Button>
          </>
        }
      >
        <Textarea
          label="Shared Verification Note"
          value={bulkNote}
          onChange={(e) => setBulkNote(e.target.value)}
          error={bulkError ?? undefined}
          placeholder="Record faculty audit note for this batch..."
        />
      </ModalDialog>

      {/* Batch Outcome Modal */}
      <ModalDialog
        isOpen={batchResult !== null}
        onClose={() => setBatchResult(null)}
        title="Batch Verification Result"
        description={batchResult?.summary}
        footer={
          <Button variant="primary" onClick={() => setBatchResult(null)}>
            Done
          </Button>
        }
      >
        {batchResult && (
          <div className="space-y-4">
            <Alert
              tone={batchResult.skippedCount === 0 ? 'success' : 'warning'}
              title={`Reviewed ${batchResult.succeededCount} of ${batchResult.totalRequested} claim(s)`}
              description={batchResult.summary}
            />
            {batchResult.skipped.length > 0 && (
              <ul className="max-h-48 overflow-y-auto divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)] text-xs">
                {batchResult.skipped.map((item) => (
                  <li key={`${item.id}-${item.label}`} className="px-3 py-2 space-y-0.5">
                    <p className="font-semibold text-[var(--foreground)]">{item.label}</p>
                    <p className="text-[var(--error)]">{item.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </ModalDialog>

      {/* Registrar CSV Upload & Dry-Run Preview Modal */}
      <ModalDialog
        isOpen={csvSyncModalOpen}
        onClose={() => setCsvSyncModalOpen(false)}
        title="Registrar CSV Ledger Sync & Dry-Run"
        description="Upload or paste an official university grade export (USN, Department, CGPA, 10th, 12th, Backlogs). Raw CSV is processed in memory and never retained."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setCsvSyncModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="outline"
              isLoading={ledgerSyncMutation.isPending}
              onClick={() => handleCsvRun(true)}
            >
              Dry-Run Diff Preview
            </Button>
            <Button
              variant="primary"
              isLoading={ledgerSyncMutation.isPending}
              onClick={() => handleCsvRun(false)}
            >
              Commit Ledger Sync
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="w-40">
              <Input
                label="Graduation Batch"
                type="number"
                value={csvBatchYear}
                onChange={(e) => setCsvBatchYear(e.target.value)}
              />
            </div>
            <div>
              <input
                ref={csvFileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  handleCsvFileUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <Button
                variant="outline"
                size="sm"
                leftIcon={<FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => csvFileInputRef.current?.click()}
              >
                Load .CSV File
              </Button>
            </div>
          </div>

          <Textarea
            label="Registrar CSV Content"
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setCsvDryRunPreview(null);
            }}
            rows={7}
            error={csvSyncError ?? undefined}
          />

          {csvDryRunPreview && (
            <Alert
              tone="info"
              title="Dry-Run Diff Preview Ready"
              description={csvDryRunPreview.summaryNote ?? ''}
            />
          )}
        </div>
      </ModalDialog>

      {/* Officer Override / Ask Student Modal */}
      <ModalDialog
        isOpen={discrepancyModalTarget !== null}
        onClose={() => setDiscrepancyModalTarget(null)}
        title={
          discrepancyModalTarget?.action === 'approve_override'
            ? 'Approve Officer Override'
            : 'Request Student Correction'
        }
        description={
          discrepancyModalTarget
            ? `${discrepancyModalTarget.record.studentName} (${discrepancyModalTarget.record.studentRollNumber}) — ${FIELD_LABELS[discrepancyModalTarget.record.fieldName] ?? discrepancyModalTarget.record.fieldName}: Student ${discrepancyModalTarget.record.studentClaimedValue} vs Ledger ${discrepancyModalTarget.record.ledgerOfficialValue}`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setDiscrepancyModalTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={resolveDiscrepancyMutation.isPending}
              onClick={handleSubmitDiscrepancyModal}
            >
              {discrepancyModalTarget?.action === 'approve_override'
                ? 'Confirm Audit Override'
                : 'Send Correction Notice'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {discrepancyModalTarget?.action === 'approve_override' && (
            <Alert
              tone="warning"
              title="Immutable Audit Reason Required"
              description="Overrides keep the student-entered value instead of the university ledger. Record a minimum 10-character justification (e.g., provisional grade revaluation)."
            />
          )}
          <Textarea
            label="Audit Note / Reason"
            value={discrepancyNote}
            onChange={(e) => setDiscrepancyNote(e.target.value)}
            error={discrepancyError ?? undefined}
            placeholder="Enter justification or instructions for the student..."
          />
        </div>
      </ModalDialog>

      {/* DPDP PII-Redacted OCR Assist Result Modal */}
      <ModalDialog
        isOpen={ocrResult !== null}
        onClose={() => setOcrResult(null)}
        title="DPDP PII-Redacted Transcript OCR Assist"
        description={
          ocrResult
            ? `${ocrResult.fileName} · ${ocrResult.piiRedactedCount} PII token(s) masked server-side before AI extraction`
            : undefined
        }
        size="lg"
        footer={
          <Button variant="primary" onClick={() => setOcrResult(null)}>
            Close
          </Button>
        }
      >
        {ocrResult && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--foreground)]">
              <ShieldCheck className="h-4 w-4 text-[var(--success)] shrink-0" aria-hidden="true" />
              <span>
                Names, USNs, emails, phone numbers, and IDs were redacted on the server before calling{' '}
                <span className="font-mono font-semibold">{ocrResult.model ?? 'Gemini'}</span>.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                <p className="text-[11px] text-[var(--muted-foreground)]">Extracted CGPA</p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums">
                  {ocrResult.extractedClaims.cgpa !== null
                    ? ocrResult.extractedClaims.cgpa.toFixed(2)
                    : 'Not found'}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                <p className="text-[11px] text-[var(--muted-foreground)]">10th %</p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums">
                  {ocrResult.extractedClaims.tenthPercentage !== null
                    ? `${ocrResult.extractedClaims.tenthPercentage.toFixed(1)}%`
                    : 'Not found'}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                <p className="text-[11px] text-[var(--muted-foreground)]">12th %</p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums">
                  {ocrResult.extractedClaims.twelfthPercentage !== null
                    ? `${ocrResult.extractedClaims.twelfthPercentage.toFixed(1)}%`
                    : 'Not found'}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                <p className="text-[11px] text-[var(--muted-foreground)]">Backlogs</p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums">
                  {ocrResult.extractedClaims.activeBacklogs !== null
                    ? ocrResult.extractedClaims.activeBacklogs
                    : 'Not found'}
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--muted-foreground)]">{ocrResult.extractedClaims.note}</p>

            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Redacted Excerpt Sent to Extractor
              </p>
              <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 font-mono text-[11px] text-[var(--foreground)]">
                {ocrResult.redactedPreview || 'No readable text layer extracted.'}
              </pre>
            </div>
          </div>
        )}
      </ModalDialog>
      {/* Mass Discrepancy Alert & Email Digest Composer Modal */}
      <ModalDialog
        isOpen={massModalOpen}
        onClose={() => setMassModalOpen(false)}
        title="Mass Discrepancy Alert & Email Digest"
        description="Notify all students with unresolved college-ledger mismatches in one click and generate a combined correction digest warning that placement applications cannot proceed until resolved."
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex flex-wrap items-center gap-2">
              {massPreviewQuery.data && massPreviewQuery.data.totalStudents > 0 && (
                <>
                  <a
                    href={massPreviewQuery.data.mailtoHref}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-muted)] transition-colors"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    Open Email Client
                  </a>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => {
                      const text = massResult?.digestText ?? massPreviewQuery.data?.digestText ?? '';
                      if (navigator.clipboard && text) {
                        void navigator.clipboard.writeText(text);
                        pushToast({
                          tone: 'info',
                          title: 'Digest Copied',
                          description: 'Student mismatch digest copied to clipboard.',
                        });
                      }
                    }}
                  >
                    Copy Digest
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => {
                      const text = massResult?.digestText ?? massPreviewQuery.data?.digestText ?? '';
                      if (!text) return;
                      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'kletech_ledger_mismatch_digest.txt';
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    Download .txt
                  </Button>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setMassModalOpen(false)}>
                Close
              </Button>
              <Button
                variant="primary"
                isLoading={massNotifyMutation.isPending}
                disabled={!massPreviewQuery.data || massPreviewQuery.data.totalStudents === 0}
                leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() =>
                  massNotifyMutation.mutate({
                    includeStudentFixSubmitted: massIncludeSubmitted,
                    subject: massSubject.trim() || undefined,
                    customMessage: massMessage.trim() || undefined,
                  })
                }
              >
                Dispatch Mass Alert
              </Button>
            </div>
          </div>
        }
      >
        {massPreviewQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-16" />
            <Skeleton className="h-44" />
          </div>
        ) : massPreviewQuery.isError || !massPreviewQuery.data ? (
          <ErrorState
            message={
              massPreviewQuery.error instanceof Error
                ? massPreviewQuery.error.message
                : 'Unable to load mismatched student list'
            }
            onRetry={() => void massPreviewQuery.refetch()}
          />
        ) : (
          <div className="space-y-4">
            {massResult && (
              <Alert
                tone="success"
                title={`Dispatched ${massResult.notifiedStudentsCount} Portal Notice(s)`}
                description={massResult.summary}
              />
            )}

            <Alert
              tone="warning"
              title={`${massPreviewQuery.data.totalStudents} Student(s) Currently Blocked (${massPreviewQuery.data.totalDiscrepancies} Mismatches)`}
              description="Students listed below are blocked from applying to campus placement drives until their academic records match the university ledger or receive an officer override."
            />

            <label className="flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
              <input
                type="checkbox"
                checked={massIncludeSubmitted}
                onChange={(e) => setMassIncludeSubmitted(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)]"
              />
              <span>Include students with pending fix explanations awaiting review</span>
            </label>

            {massPreviewQuery.data.students.length > 0 && (
              <div className="max-h-52 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] divide-y divide-[var(--border)] text-xs">
                {massPreviewQuery.data.students.map((st) => (
                  <div key={st.studentId} className="p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--foreground)]">
                        {st.studentName} · <span className="font-mono">{st.rollNumber}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                        {st.studentEmail}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
                      {st.fields.map((f, idx) => (
                        <span key={`${st.studentId}-${f.fieldName}-${idx}`} className="font-mono tabular-nums">
                          <span className="font-semibold text-[var(--foreground)]">
                            {FIELD_LABELS[f.fieldName] ?? f.fieldName}:
                          </span>{' '}
                          <span className="text-[var(--error)]">{f.claimedValue}</span> →{' '}
                          <span className="text-[var(--success)]">{f.officialValue}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <Input
              label="Notification & Email Subject"
              value={massSubject}
              onChange={(e) => setMassSubject(e.target.value)}
            />
            <Textarea
              label="Mass Warning Message (Sent to All Listed Students)"
              rows={4}
              value={massMessage}
              onChange={(e) => setMassMessage(e.target.value)}
              hint="Each student receives an individualized portal alert specifying their mismatched fields and application block."
            />
          </div>
        )}
      </ModalDialog>

      {/* Protected Achievement Certificate Proof Preview Modal */}
      <ModalDialog
        isOpen={previewProof !== null}
        onClose={() => {
          if (previewProof?.blobUrl) {
            URL.revokeObjectURL(previewProof.blobUrl);
          }
          setPreviewProof(null);
        }}
        title={previewProof?.ach.proofFileName ?? 'Credential Proof Preview'}
        description={
          previewProof
            ? `${previewProof.ach.studentName ?? 'Student'} (${previewProof.ach.studentRollNumber ?? ''}) · ${previewProof.ach.title}`
            : undefined
        }
        size="lg"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            {previewProof && (
              <a
                href={previewProof.blobUrl}
                download={previewProof.ach.proofFileName ?? 'credential-proof'}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                Download Original Proof
              </a>
            )}
            <Button
              variant="primary"
              onClick={() => {
                if (previewProof?.blobUrl) {
                  URL.revokeObjectURL(previewProof.blobUrl);
                }
                setPreviewProof(null);
              }}
            >
              Close Preview
            </Button>
          </div>
        }
      >
        {previewProof && (
          previewProof.ach.proofMimeType?.startsWith('image/') ? (
            <div className="flex justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
              <img
                src={previewProof.blobUrl}
                alt={`Certificate proof for ${previewProof.ach.title}`}
                referrerPolicy="no-referrer"
                className="max-h-[65vh] w-auto rounded object-contain"
              />
            </div>
          ) : (
            <iframe
              title={`Proof preview for ${previewProof.ach.title}`}
              src={previewProof.blobUrl}
              className="h-[65vh] w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-white"
            />
          )
        )}
      </ModalDialog>
      {/* Roadmap Milestone Evidence Verification Modal */}
      <ModalDialog
        isOpen={roadmapProofTarget !== null}
        onClose={() => setRoadmapProofTarget(null)}
        title={
          roadmapProofTarget?.trust === 'verified'
            ? 'Verify Milestone Proof & Promote Skill'
            : 'Mark Milestone Proof Unverified'
        }
        description={
          roadmapProofTarget
            ? `${roadmapProofTarget.item.studentName} (${roadmapProofTarget.item.studentRollNumber}) · ${roadmapProofTarget.item.milestoneTitle}`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setRoadmapProofTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={roadmapProofTarget?.trust === 'verified' ? 'primary' : 'outline'}
              isLoading={verifyRoadmapProofMutation.isPending}
              onClick={() => {
                if (!roadmapProofTarget) return;
                setRoadmapProofError(null);
                const parsed = verifyMilestoneEvidenceSchema.safeParse({
                  trust: roadmapProofTarget.trust,
                  verificationNote: roadmapProofNote.trim() || undefined,
                  promoteSkill:
                    roadmapProofTarget.trust === 'verified' && roadmapPromoteSkill.trim()
                      ? roadmapPromoteSkill.trim()
                      : undefined,
                });
                if (!parsed.success) {
                  setRoadmapProofError(
                    parsed.error.issues[0]?.message ?? 'Review verification note or skill name.',
                  );
                  return;
                }
                verifyRoadmapProofMutation.mutate({
                  evidenceId: roadmapProofTarget.item.evidenceId,
                  ...parsed.data,
                });
              }}
            >
              {roadmapProofTarget?.trust === 'verified' ? 'Confirm Verification' : 'Confirm Unverified'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {roadmapProofError && (
            <Alert tone="error" title="Validation Error" description={roadmapProofError} />
          )}
          {roadmapProofTarget?.trust === 'verified' && (
            <Input
              label="Optional Skill to Promote to Verified Portfolio"
              value={roadmapPromoteSkill}
              onChange={(e) => setRoadmapPromoteSkill(e.target.value)}
              placeholder="e.g. Docker, PostgreSQL, System Design"
              hint="Promoted skills become visible to recruiters under Verified Prep Skills."
            />
          )}
          <Textarea
            label="Faculty Verification Note"
            rows={3}
            value={roadmapProofNote}
            onChange={(e) => setRoadmapProofNote(e.target.value)}
            placeholder="Record credential audit remarks or revision guidance..."
          />
        </div>
      </ModalDialog>
    </div>
  );
}

