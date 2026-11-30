import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  FolderGit2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PrivacyPage } from './PrivacyPage.tsx';
import {
  ACHIEVEMENT_AFFILIATIONS,
  ACHIEVEMENT_CATEGORIES,
  CAMPUS_DEPARTMENTS,
  KLE_TECH_AFFILIATION_BODIES,
  createStudentAchievementSchema,
  createStudentProjectSchema,
  studentDiscrepancyResponseSchema,
  updateStudentProfileSchema,
  uploadStudentDocumentSchema,
  type AchievementAffiliation,
  type AchievementCategory,
  type DocumentType,
  type StudentAchievementRecord,
  type StudentDashboardSummary,
  type StudentDocumentMeta,
  type StudentProfile,
  type StudentProjectRecord,
  type VerificationDiscrepancyRecord,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import {
  apiRequest,
  fetchProtectedBlobUrl,
  getAchievementProofUrl,
} from '../lib/api-client.ts';
import { formatCleanProfileBio } from '../lib/format-provenance.ts';
import {
  ConfirmationModal,
  HubTabBar,
  ModalDialog,
  VerificationBadge,
  useToast,
} from '../components/composites/index.ts';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Heading,
  Input,
  ProgressBar,
  Select,
  Skeleton,
  SurfaceCard,
  Text,
  Textarea,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

interface PortfolioPayload {
  profile: StudentProfile;
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
}

type ProfileTab = 'overview' | 'documents' | 'portfolio' | 'privacy';

export function ProfilePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const rawTab = searchParams.get('tab');
  const rawFocus = searchParams.get('focus');
  const activeTab: ProfileTab =
    rawTab === 'privacy'
      ? 'privacy'
      : rawTab === 'portfolio'
        ? 'portfolio'
        : rawTab === 'documents' || rawFocus === 'discrepancies'
          ? 'documents'
          : 'overview';

  const handleTabChange = (tab: ProfileTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    next.delete('focus');
    setSearchParams(next, { replace: true });
  };
  const { announce } = useLiveAnnouncer();

  const portfolioQuery = useQuery({
    queryKey: ['student-portfolio', user?.uid],
    queryFn: () => apiRequest<PortfolioPayload>('/api/students/me/portfolio'),
    enabled: user?.role === 'student',
  });

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', 'student'],
    queryFn: () => apiRequest<StudentDashboardSummary>('/api/dashboard/student'),
    enabled: user?.role === 'student',
  });

  const discrepanciesQuery = useQuery({
    queryKey: ['student-discrepancies', user?.uid],
    queryFn: () =>
      apiRequest<{ items: VerificationDiscrepancyRecord[] }>('/api/students/me/discrepancies'),
    enabled: user?.role === 'student',
  });

  const [correctionTarget, setCorrectionTarget] = useState<VerificationDiscrepancyRecord | null>(
    null,
  );
  const [correctedValue, setCorrectedValue] = useState('');
  const [correctionExplanation, setCorrectionExplanation] = useState('');
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  // Profile modal & form state
  const [editProfileModalOpen, setEditProfileModalOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('');
  const [cgpa, setCgpa] = useState('');
  const [tenthPercentage, setTenthPercentage] = useState('85');
  const [twelfthPercentage, setTwelfthPercentage] = useState('84');
  const [activeBacklogs, setActiveBacklogs] = useState('0');
  const [phone, setPhone] = useState('');
  const [resumeUrl, setResumeUrl] = useState('');
  const [transcriptUrl, setTranscriptUrl] = useState('');
  const [skillsInput, setSkillsInput] = useState('');
  const [bio, setBio] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('open') === 'edit') {
      setEditProfileModalOpen(true);
    }
  }, [searchParams]);

  const closeEditProfileModal = () => {
    setEditProfileModalOpen(false);
    setFormError(null);
    if (searchParams.has('open')) {
      const next = new URLSearchParams(searchParams);
      next.delete('open');
      setSearchParams(next, { replace: true });
    }
  };

  // Document upload & preview state
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const transcriptInputRef = useRef<HTMLInputElement>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    meta: StudentDocumentMeta;
    blobUrl: string;
  } | null>(null);
  const [loadingDocType, setLoadingDocType] = useState<DocumentType | null>(null);

  // Project modal state
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<StudentProjectRecord | null>(null);
  const [projectForm, setProjectForm] = useState({
    title: '',
    role: '',
    techStack: '',
    summary: '',
    impactMetric: '',
    repoUrl: '',
    liveUrl: '',
  });
  const [projectError, setProjectError] = useState<string | null>(null);
  const [deleteProjectTarget, setDeleteProjectTarget] = useState<StudentProjectRecord | null>(null);

  // Achievement modal & proof state
  const achievementProofInputRef = useRef<HTMLInputElement>(null);
  const [achievementModalOpen, setAchievementModalOpen] = useState(false);
  const [editingAchievement, setEditingAchievement] = useState<StudentAchievementRecord | null>(null);
  const [achievementForm, setAchievementForm] = useState({
    title: '',
    category: 'certification' as AchievementCategory,
    issuer: '',
    issuerAffiliation: 'external' as AchievementAffiliation,
    affiliationBody: KLE_TECH_AFFILIATION_BODIES[0] as string,
    credentialId: '',
    achievedDate: '',
    credentialUrl: '',
    proofFileName: null as string | null,
    proofMimeType: null as 'application/pdf' | 'image/png' | 'image/jpeg' | null,
    proofContentBase64: null as string | null,
    description: '',
  });
  const [achievementError, setAchievementError] = useState<string | null>(null);
  const [deleteAchievementTarget, setDeleteAchievementTarget] =
    useState<StudentAchievementRecord | null>(null);
  const [previewProof, setPreviewProof] = useState<{
    ach: StudentAchievementRecord;
    blobUrl: string;
  } | null>(null);
  const [loadingProofId, setLoadingProofId] = useState<number | null>(null);

  useEffect(() => {
    const p = portfolioQuery.data?.profile;
    if (!p) return;
    setFullName(p.fullName);
    setDepartment(p.department);
    setCgpa(p.cgpa.toFixed(2));
    setTenthPercentage(String(p.tenthPercentage ?? 85));
    setTwelfthPercentage(String(p.twelfthPercentage ?? 84));
    setActiveBacklogs(String(p.activeBacklogs ?? 0));
    setPhone(p.phone ?? '');
    setResumeUrl(p.resumeUrl ?? '');
    setTranscriptUrl(p.transcriptUrl ?? '');
    setSkillsInput(p.skills.join(', '));
    setBio(p.bio ?? '');
  }, [portfolioQuery.data?.profile]);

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

  const invalidateAll = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: ['student-portfolio'] });
    await queryClient.invalidateQueries({ queryKey: ['student-profile'] });
    await queryClient.invalidateQueries({ queryKey: ['student-discrepancies'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard', 'student'] });
    await queryClient.invalidateQueries({ queryKey: ['drives'] });
  };

  const respondDiscrepancyMutation = useMutation({
    mutationFn: (payload: {
      id: number;
      action: 'accept_ledger' | 'submit_correction';
      correctedValue?: string;
      explanation?: string;
    }) =>
      apiRequest<VerificationDiscrepancyRecord>(
        `/api/students/me/discrepancies/${payload.id}/respond`,
        {
          method: 'POST',
          body: {
            action: payload.action,
            correctedValue: payload.correctedValue,
            explanation: payload.explanation,
          },
        },
      ),
    onSuccess: async (updated, vars) => {
      await invalidateAll();
      setCorrectionTarget(null);
      setCorrectedValue('');
      setCorrectionExplanation('');
      setCorrectionError(null);
      announce(
        vars.action === 'accept_ledger'
          ? 'Accepted official college ledger value'
          : 'Submitted academic correction for officer review',
      );
      pushToast({
        tone: 'success',
        title:
          vars.action === 'accept_ledger'
            ? 'Synced to College Ledger'
            : 'Correction Submitted for Review',
        description:
          vars.action === 'accept_ledger'
            ? `Your ${updated.fieldName.replace(/_/g, ' ')} now matches the official college record (${updated.ledgerOfficialValue}).`
            : 'The Placement Officer has received your updated value and explanation.',
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unable to submit response';
      if (correctionTarget) {
        setCorrectionError(msg);
      } else {
        pushToast({ tone: 'error', title: 'Action Failed', description: msg });
      }
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<StudentProfile>('/api/students/me/profile', {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: async () => {
      await invalidateAll();
      closeEditProfileModal();
      announce('Student profile saved');
      pushToast({
        tone: 'success',
        title: 'Academic Profile Updated',
        description: 'Your CGPA, 10th/12th scores, backlogs, documents, and skills have been updated.',
      });
    },
    onError: (err: unknown) => {
      setFormError(err instanceof Error ? err.message : 'Unable to save profile');
    },
  });

  const uploadDocumentMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<StudentDocumentMeta>('/api/students/me/documents', {
        method: 'PUT',
        body: payload,
      }),
    onSuccess: async (doc) => {
      await invalidateAll();
      pushToast({
        tone: 'success',
        title: `${doc.docType === 'resume' ? 'Resume' : 'Academic Transcript'} Uploaded`,
        description: `${doc.fileName} (${Math.max(1, Math.round(doc.sizeBytes / 1024))} KB) saved.`,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Document Upload Failed',
        description: err instanceof Error ? err.message : 'Unable to upload PDF document',
      });
    },
  });

  const deleteDocumentMutation = useMutation({
    mutationFn: (docType: DocumentType) =>
      apiRequest<{ deleted: boolean }>(`/api/students/me/documents/${docType}`, {
        method: 'DELETE',
      }),
    onSuccess: async (_data, docType) => {
      await invalidateAll();
      pushToast({
        tone: 'info',
        title: 'Document Removed',
        description: `Deleted uploaded ${docType} PDF.`,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Remove Failed',
        description: err instanceof Error ? err.message : 'Unable to delete document',
      });
    },
  });

  const saveProjectMutation = useMutation({
    mutationFn: (payload: { id?: number; body: unknown }) =>
      apiRequest<StudentProjectRecord>(
        payload.id ? `/api/students/me/projects/${payload.id}` : '/api/students/me/projects',
        {
          method: payload.id ? 'PATCH' : 'POST',
          body: payload.body,
        },
      ),
    onSuccess: async () => {
      await invalidateAll();
      setProjectModalOpen(false);
      setEditingProject(null);
      setProjectError(null);
      pushToast({
        tone: 'success',
        title: 'Project Saved for Verification',
        description: 'Submitted to the Placement Cell verification queue.',
      });
    },
    onError: (err: unknown) => {
      setProjectError(err instanceof Error ? err.message : 'Unable to save project');
    },
  });

  const deleteProjectMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest<{ deleted: boolean }>(`/api/students/me/projects/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await invalidateAll();
      setDeleteProjectTarget(null);
      pushToast({ tone: 'info', title: 'Project Removed' });
    },
  });

  const saveAchievementMutation = useMutation({
    mutationFn: (payload: { id?: number; body: unknown }) =>
      apiRequest<StudentAchievementRecord>(
        payload.id
          ? `/api/students/me/achievements/${payload.id}`
          : '/api/students/me/achievements',
        {
          method: payload.id ? 'PATCH' : 'POST',
          body: payload.body,
        },
      ),
    onSuccess: async () => {
      await invalidateAll();
      setAchievementModalOpen(false);
      setEditingAchievement(null);
      setAchievementError(null);
      pushToast({
        tone: 'success',
        title: 'Achievement Saved for Verification',
        description: 'Submitted to the Placement Cell verification queue.',
      });
    },
    onError: (err: unknown) => {
      setAchievementError(err instanceof Error ? err.message : 'Unable to save achievement');
    },
  });

  const deleteAchievementMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest<{ deleted: boolean }>(`/api/students/me/achievements/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: async () => {
      await invalidateAll();
      setDeleteAchievementTarget(null);
      pushToast({ tone: 'info', title: 'Achievement Removed' });
    },
  });

  if (user?.role !== 'student') {
    return (
      <ErrorState
        title="Student Account Required"
        message="This view is only available for student accounts. Use Verified Talent or Verify Portfolios to inspect student records."
      />
    );
  }

  if (portfolioQuery.isLoading) {
    return <Skeleton className="h-96" />;
  }

  if (portfolioQuery.isError || !portfolioQuery.data) {
    return (
      <ErrorState
        message={
          portfolioQuery.error instanceof Error ? portfolioQuery.error.message : 'Portfolio unavailable'
        }
        onRetry={() => void portfolioQuery.refetch()}
      />
    );
  }

  const { profile, projects, achievements } = portfolioQuery.data;
  const completion = dashboardQuery.data?.profileCompletion;

  const handleSaveProfile = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const skills = skillsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed = updateStudentProfileSchema.safeParse({
      fullName: fullName.trim(),
      department: department.trim(),
      cgpa: Number(cgpa),
      tenthPercentage: Number(tenthPercentage),
      twelfthPercentage: Number(twelfthPercentage),
      activeBacklogs: Math.max(0, Number(activeBacklogs) || 0),
      phone: phone.trim() || null,
      resumeUrl: resumeUrl.trim() || null,
      transcriptUrl: transcriptUrl.trim() || null,
      skills,
      bio: bio.trim() || null,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please review profile fields');
      return;
    }

    updateProfileMutation.mutate(parsed.data);
  };

  const handleFileSelected = (docType: DocumentType, file: File | undefined): void => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      pushToast({
        tone: 'error',
        title: 'Invalid File Type',
        description: 'Only PDF files (.pdf) are supported for resume and transcript uploads.',
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      pushToast({
        tone: 'error',
        title: 'File Too Large',
        description: 'Maximum supported PDF size is 5 MB.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] ?? '' : result;
      const parsed = uploadStudentDocumentSchema.safeParse({
        docType,
        fileName: file.name,
        mimeType: 'application/pdf',
        contentBase64: base64,
      });
      if (!parsed.success) {
        pushToast({
          tone: 'error',
          title: 'Invalid PDF Document',
          description: parsed.error.issues[0]?.message ?? 'Unable to read PDF payload',
        });
        return;
      }
      uploadDocumentMutation.mutate(parsed.data);
    };
    reader.readAsDataURL(file);
  };

  const handlePreviewDocument = async (meta: StudentDocumentMeta): Promise<void> => {
    setLoadingDocType(meta.docType);
    try {
      const blobUrl = await fetchProtectedBlobUrl(meta.downloadUrl);
      if (previewDoc?.blobUrl) {
        URL.revokeObjectURL(previewDoc.blobUrl);
      }
      setPreviewDoc({ meta, blobUrl });
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'Preview Failed',
        description: err instanceof Error ? err.message : 'Unable to load PDF preview',
      });
    } finally {
      setLoadingDocType(null);
    }
  };

  const openAddProject = (): void => {
    setEditingProject(null);
    setProjectForm({
      title: '',
      role: '',
      techStack: '',
      summary: '',
      impactMetric: '',
      repoUrl: '',
      liveUrl: '',
    });
    setProjectError(null);
    setProjectModalOpen(true);
  };

  const openEditProject = (proj: StudentProjectRecord): void => {
    setEditingProject(proj);
    setProjectForm({
      title: proj.title,
      role: proj.role,
      techStack: proj.techStack.join(', '),
      summary: proj.summary,
      impactMetric: proj.impactMetric ?? '',
      repoUrl: proj.repoUrl ?? '',
      liveUrl: proj.liveUrl ?? '',
    });
    setProjectError(null);
    setProjectModalOpen(true);
  };

  const handleSubmitProject = (): void => {
    const parsed = createStudentProjectSchema.safeParse({
      title: projectForm.title.trim(),
      role: projectForm.role.trim(),
      techStack: projectForm.techStack
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      summary: projectForm.summary.trim(),
      impactMetric: projectForm.impactMetric.trim() || null,
      repoUrl: projectForm.repoUrl.trim() || null,
      liveUrl: projectForm.liveUrl.trim() || null,
    });
    if (!parsed.success) {
      setProjectError(parsed.error.issues[0]?.message ?? 'Please review project fields');
      return;
    }
    saveProjectMutation.mutate({ id: editingProject?.id, body: parsed.data });
  };

  const openAddAchievement = (): void => {
    setEditingAchievement(null);
    setAchievementForm({
      title: '',
      category: 'certification',
      issuer: '',
      issuerAffiliation: 'external',
      affiliationBody: KLE_TECH_AFFILIATION_BODIES[0],
      credentialId: '',
      achievedDate: '',
      credentialUrl: '',
      proofFileName: null,
      proofMimeType: null,
      proofContentBase64: null,
      description: '',
    });
    setAchievementError(null);
    setAchievementModalOpen(true);
  };

  const openEditAchievement = (ach: StudentAchievementRecord): void => {
    setEditingAchievement(ach);
    setAchievementForm({
      title: ach.title,
      category: ach.category,
      issuer: ach.issuer,
      issuerAffiliation: ach.issuerAffiliation ?? 'external',
      affiliationBody: ach.affiliationBody ?? KLE_TECH_AFFILIATION_BODIES[0],
      credentialId: ach.credentialId ?? '',
      achievedDate: ach.achievedDate,
      credentialUrl: ach.credentialUrl ?? '',
      proofFileName: ach.proofFileName ?? null,
      proofMimeType:
        ach.proofMimeType === 'application/pdf' ||
        ach.proofMimeType === 'image/png' ||
        ach.proofMimeType === 'image/jpeg'
          ? ach.proofMimeType
          : null,
      proofContentBase64: null,
      description: ach.description,
    });
    setAchievementError(null);
    setAchievementModalOpen(true);
  };

  const handleAchievementProofSelected = (file: File | undefined): void => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    let mime: 'application/pdf' | 'image/png' | 'image/jpeg' | null = null;
    if (file.type === 'application/pdf' || lowerName.endsWith('.pdf')) {
      mime = 'application/pdf';
    } else if (file.type === 'image/png' || lowerName.endsWith('.png')) {
      mime = 'image/png';
    } else if (
      file.type === 'image/jpeg' ||
      file.type === 'image/jpg' ||
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg')
    ) {
      mime = 'image/jpeg';
    }
    if (!mime) {
      setAchievementError('Only PDF, PNG, or JPEG certificate proofs are supported.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAchievementError('Maximum supported certificate proof size is 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] ?? '' : result;
      setAchievementError(null);
      setAchievementForm((prev) => ({
        ...prev,
        proofFileName: file.name,
        proofMimeType: mime,
        proofContentBase64: base64,
      }));
    };
    reader.readAsDataURL(file);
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
        description: err instanceof Error ? err.message : 'Unable to fetch certificate proof',
      });
    } finally {
      setLoadingProofId(null);
    }
  };

  const handleSubmitAchievement = (): void => {
    const parsed = createStudentAchievementSchema.safeParse({
      title: achievementForm.title.trim(),
      category: achievementForm.category,
      issuer: achievementForm.issuer.trim(),
      issuerAffiliation: achievementForm.issuerAffiliation,
      affiliationBody:
        achievementForm.issuerAffiliation === 'kle_tech_affiliated'
          ? achievementForm.affiliationBody.trim() || KLE_TECH_AFFILIATION_BODIES[0]
          : null,
      credentialId: achievementForm.credentialId.trim() || null,
      achievedDate: achievementForm.achievedDate.trim(),
      credentialUrl: achievementForm.credentialUrl.trim() || null,
      proofFileName: achievementForm.proofContentBase64 ? achievementForm.proofFileName : undefined,
      proofMimeType: achievementForm.proofContentBase64 ? achievementForm.proofMimeType : undefined,
      proofContentBase64: achievementForm.proofContentBase64 ?? undefined,
      description: achievementForm.description.trim(),
    });
    if (!parsed.success) {
      setAchievementError(parsed.error.issues[0]?.message ?? 'Please review achievement fields');
      return;
    }
    saveAchievementMutation.mutate({ id: editingAchievement?.id, body: parsed.data });
  };

  const unresolvedDiscrepancies = (discrepanciesQuery.data?.items ?? []).filter(
    (d) => d.status === 'open' || d.status === 'student_submitted_fix',
  );
  const uploadedDocsCount =
    (profile.resumeDocument ? 1 : 0) + (profile.transcriptDocument ? 1 : 0);

  const openChecklistAction = (itemId: string) => {
    const lower = itemId.toLowerCase();
    if (lower.includes('resume') || lower.includes('transcript') || lower.includes('doc')) {
      handleTabChange('documents');
      return;
    }
    if (lower.includes('project') || lower.includes('achievement') || lower.includes('award')) {
      handleTabChange('portfolio');
      return;
    }
    if (lower.includes('consent') || lower.includes('privacy')) {
      handleTabChange('privacy');
      return;
    }
    setEditProfileModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Verified Dossier"
        title="My Dossier & Privacy"
        subtitle="Build your verified placement dossier, upload PDF resumes & transcripts for faculty validation, and manage data consent."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/profile/print')}
            >
              Print / Save Resume PDF
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Pencil className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setEditProfileModalOpen(true)}
            >
              Edit Academics &amp; Skills
            </Button>
          </div>
        }
        tabs={
          <HubTabBar
            ariaLabel="Dossier sections"
            activeId={activeTab}
            onChange={handleTabChange}
            tabs={[
              { id: 'overview', label: 'Academic Dossier' },
              {
                id: 'documents',
                label: 'Documents & Ledger',
                count:
                  unresolvedDiscrepancies.length > 0
                    ? unresolvedDiscrepancies.length
                    : uploadedDocsCount,
              },
              {
                id: 'portfolio',
                label: 'Projects & Awards',
                count: projects.length + achievements.length,
              },
              {
                id: 'privacy',
                label: 'Privacy & Data',
                icon: <Shield className="h-3.5 w-3.5" aria-hidden="true" />,
              },
            ]}
          />
        }
      />

      {activeTab === 'privacy' ? (
        <PrivacyPage embedded />
      ) : activeTab === 'overview' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-4 space-y-4">
            <SurfaceCard staggerMs={40} className="space-y-4">
              <div className="flex items-center gap-3.5">
                <Avatar name={profile.fullName} src={profile.avatarUrl} size="lg" />
                <div>
                  <h2 className="text-base font-semibold text-[var(--foreground)]">{profile.fullName}</h2>
                  <p className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                    {profile.rollNumber} · CGPA {profile.cgpa.toFixed(2)} · {profile.activeBacklogs} backlogs
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
                <span className="text-[var(--muted-foreground)]">Placement Eligibility</span>
                <Badge
                  tone={profile.isEligible ? 'success' : 'error'}
                  label={profile.isEligible ? 'Eligible' : 'Restricted'}
                />
              </div>

              {profile.verificationSource === 'college_ledger' && (
                <button
                  type="button"
                  onClick={() => handleTabChange('documents')}
                  className="flex w-full items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-left hover:text-[var(--primary)] cursor-pointer"
                >
                  <span className="text-[var(--muted-foreground)]">College Ledger Sync</span>
                  <span className="font-mono text-[11px] font-medium text-[var(--foreground)]">
                    {(profile.openDiscrepancyCount ?? 0) === 0
                      ? 'Reconciled'
                      : `${profile.openDiscrepancyCount} Mismatch(es) →`}
                  </span>
                </button>
              )}

              {completion && (
                <div className="space-y-3 border-t border-[var(--border)] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--foreground)]">
                      Profile Completion
                    </span>
                    <span className="font-mono text-xs font-bold tabular-nums text-[var(--primary)]">
                      {completion.percentage}%
                    </span>
                  </div>
                  <ProgressBar
                    label={`${completion.completedCount}/${completion.totalCount} dossier checks`}
                    value={completion.percentage}
                    max={100}
                  />
                  <ul className="space-y-1">
                    {completion.checklist.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => openChecklistAction(item.id)}
                          className="flex w-full items-start gap-2 rounded-[var(--radius-sm)] px-1.5 py-1 -mx-1.5 text-left text-xs transition-colors hover:bg-[var(--surface-muted)] cursor-pointer"
                        >
                          <CheckCircle2
                            className={
                              item.completed
                                ? 'mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]'
                                : 'mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]/40'
                            }
                            aria-hidden="true"
                          />
                          <span
                            className={
                              item.completed ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'
                            }
                          >
                            {item.label}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="border-t border-[var(--border)] pt-3">
                <p className="mb-2 text-xs font-medium text-[var(--muted-foreground)]">Declared Skills</p>
                <div className="flex flex-wrap gap-1.5">
                  {profile.skills.map((skill) => (
                    <Chip key={skill} label={skill} />
                  ))}
                </div>
              </div>
            </SurfaceCard>
          </div>

          <div className="lg:col-span-8 space-y-5">
            {(profile.openDiscrepancyCount ?? 0) > 0 && (
              <Alert
                tone="error"
                title={`Placement Drive Applications Blocked (${profile.openDiscrepancyCount} Unresolved Ledger Mismatch)`}
                description="Your dossier details do not match official KLE Tech college records. Resolve them in Documents & Ledger before applying."
                action={
                  <Button size="sm" variant="primary" onClick={() => handleTabChange('documents')}>
                    Resolve Mismatches
                  </Button>
                }
              />
            )}

            <SurfaceCard staggerMs={60} className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Heading level={2}>Academic Credentials &amp; Standing</Heading>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    Faculty-attested university scores used automatically for campus eligibility filtering.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <VerificationBadge status={profile.academicVerificationStatus} />
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => setEditProfileModalOpen(true)}
                  >
                    Edit
                  </Button>
                </div>
              </div>

              {profile.academicVerificationNote && (
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
                  <span className="font-semibold text-[var(--foreground)]">
                    {profile.academicVerifiedByName ?? 'Faculty Verifier'}:
                  </span>{' '}
                  {profile.academicVerificationNote}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5">
                  <p className="text-[11px] text-[var(--muted-foreground)]">Department</p>
                  <p className="mt-0.5 text-sm font-semibold text-[var(--foreground)]">
                    {profile.department}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5">
                  <p className="text-[11px] text-[var(--muted-foreground)]">Current CGPA</p>
                  <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[var(--primary)]">
                    {profile.cgpa.toFixed(2)} / 10
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5">
                  <p className="text-[11px] text-[var(--muted-foreground)]">Active Backlogs</p>
                  <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
                    {profile.activeBacklogs ?? 0}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5">
                  <p className="text-[11px] text-[var(--muted-foreground)]">10th Percentage</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
                    {profile.tenthPercentage !== null && profile.tenthPercentage !== undefined
                      ? `${profile.tenthPercentage}%`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5">
                  <p className="text-[11px] text-[var(--muted-foreground)]">12th / Diploma %</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
                    {profile.twelfthPercentage !== null && profile.twelfthPercentage !== undefined
                      ? `${profile.twelfthPercentage}%`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5">
                  <p className="text-[11px] text-[var(--muted-foreground)]">Contact Phone</p>
                  <p className="mt-0.5 font-mono text-xs font-medium tabular-nums text-[var(--foreground)]">
                    {profile.phone || 'Not added'}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
                <p className="text-xs font-semibold text-[var(--muted-foreground)]">Career Summary</p>
                <p className="text-sm text-[var(--foreground)]">
                  {formatCleanProfileBio(profile.bio) ||
                    'No career summary written yet. Add one in Edit Academics & Skills.'}
                </p>
              </div>
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleTabChange('documents')}
                className="glass-card rise flex items-center justify-between gap-3 p-4 text-left transition-colors hover:border-[var(--primary)]/50 cursor-pointer"
              >
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[var(--muted-foreground)]">
                    Documents &amp; Ledger
                  </p>
                  <p className="font-mono text-lg font-bold tabular-nums text-[var(--foreground)]">
                    {uploadedDocsCount}/2 PDFs Uploaded
                  </p>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {unresolvedDiscrepancies.length > 0
                      ? `${unresolvedDiscrepancies.length} ledger mismatch awaiting action`
                      : 'Resume & transcript PDFs ready for review'}
                  </p>
                </div>
                <FileText className="h-5 w-5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('portfolio')}
                className="glass-card rise flex items-center justify-between gap-3 p-4 text-left transition-colors hover:border-[var(--primary)]/50 cursor-pointer"
              >
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[var(--muted-foreground)]">
                    Verified Portfolio Claims
                  </p>
                  <p className="font-mono text-lg font-bold tabular-nums text-[var(--foreground)]">
                    {projects.length} Projects · {achievements.length} Awards
                  </p>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Manage capstone repos, hackathons &amp; proof certificates
                  </p>
                </div>
                <FolderGit2 className="h-5 w-5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : activeTab === 'documents' ? (
        <div className="space-y-6">
          {(profile.openDiscrepancyCount ?? 0) > 0 && (
            <Alert
              tone="error"
              title={`Placement Drive Applications Blocked (${profile.openDiscrepancyCount} Unresolved Ledger Mismatch)`}
              description="Your dossier details do not match official KLE Tech college records. Campus drive applications cannot proceed until you accept the official record or receive a placement officer override below."
            />
          )}

          {unresolvedDiscrepancies.length > 0 ? (
            <SurfaceCard staggerMs={50} className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
                  <div>
                    <Heading level={2}>College Ledger Mismatch Notice</Heading>
                    <Text muted size="sm" className="mt-0.5">
                      Resolve flagged differences against university exam records before HR shortlist sign-off.
                    </Text>
                  </div>
                </div>
                <Badge tone="warning" label="Action Required" />
              </div>

              <div className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
                {unresolvedDiscrepancies.map((disc) => (
                  <div
                    key={disc.id}
                    className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold uppercase tracking-wide text-[var(--foreground)]">
                          {disc.fieldName.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                          {disc.reasonCode}
                        </span>
                        {disc.status === 'student_submitted_fix' && (
                          <Badge tone="info" label="Fix Submitted · Under Review" />
                        )}
                      </div>
                      <p className="font-mono tabular-nums text-[var(--muted-foreground)]">
                        Your Dossier:{' '}
                        <span className="font-semibold text-[var(--error)]">
                          {disc.studentClaimedValue}
                        </span>{' '}
                        · Official College Ledger:{' '}
                        <span className="font-semibold text-[var(--success)]">
                          {disc.ledgerOfficialValue}
                        </span>
                      </p>
                      {disc.studentExplanation && (
                        <p className="text-[var(--muted-foreground)]">
                          Submitted note: {disc.studentExplanation}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="primary"
                        isLoading={
                          respondDiscrepancyMutation.isPending &&
                          respondDiscrepancyMutation.variables?.id === disc.id
                        }
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() =>
                          respondDiscrepancyMutation.mutate({
                            id: disc.id,
                            action: 'accept_ledger',
                          })
                        }
                      >
                        Accept College Record
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setCorrectedValue(disc.studentClaimedValue);
                          setCorrectionExplanation(disc.studentExplanation ?? '');
                          setCorrectionError(null);
                          setCorrectionTarget(disc);
                        }}
                      >
                        Submit Correction + Note
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          ) : (
            <Alert
              tone="success"
              title="College Ledger & Academic Scores Reconciled"
              description="No active discrepancies exist between your declared academic credentials and official KLE Tech university records."
            />
          )}

          {/* Uploaded PDF Documents Vault */}
          <SurfaceCard staggerMs={90} className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Heading level={2}>PDF Document Uploads</Heading>
                <Text muted size="sm" className="mt-1">
                  Upload PDF copies (max 5 MB each) for direct recruiter and placement officer review inside Placify.
                </Text>
              </div>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => setEditProfileModalOpen(true)}
              >
                External Document Links
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {([
                {
                  docType: 'resume' as const,
                  title: 'Official Resume PDF',
                  meta: profile.resumeDocument ?? null,
                  inputRef: resumeInputRef,
                },
                {
                  docType: 'transcript' as const,
                  title: 'Academic Transcript PDF',
                  meta: profile.transcriptDocument ?? null,
                  inputRef: transcriptInputRef,
                },
              ]).map((slot) => (
                <div
                  key={slot.docType}
                  className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                        <p className="text-sm font-semibold text-[var(--foreground)]">{slot.title}</p>
                      </div>
                      {slot.meta && <VerificationBadge status={slot.meta.verificationStatus} />}
                    </div>
                    {slot.meta ? (
                      <>
                        <p className="font-mono text-xs text-[var(--muted-foreground)] tabular-nums">
                          {slot.meta.fileName} · {Math.max(1, Math.round(slot.meta.sizeBytes / 1024))} KB
                        </p>
                        {slot.meta.verificationNote && (
                          <p className="text-xs text-[var(--muted-foreground)]">
                            <span className="font-semibold text-[var(--foreground)]">
                              {slot.meta.verifiedByName ?? 'Faculty Verifier'}:
                            </span>{' '}
                            {slot.meta.verificationNote}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-[var(--muted-foreground)]">
                        No PDF uploaded yet.
                      </p>
                    )}
                  </div>

                  <input
                    ref={slot.inputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      handleFileSelected(slot.docType, e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={
                        uploadDocumentMutation.isPending &&
                        (uploadDocumentMutation.variables as { docType?: DocumentType } | undefined)
                          ?.docType === slot.docType
                      }
                      leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => slot.inputRef.current?.click()}
                    >
                      {slot.meta ? 'Replace PDF' : 'Upload PDF'}
                    </Button>
                    {slot.meta && (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          isLoading={loadingDocType === slot.docType}
                          leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => void handlePreviewDocument(slot.meta!)}
                        >
                          Preview
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          isLoading={deleteDocumentMutation.isPending}
                          leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => deleteDocumentMutation.mutate(slot.docType)}
                        >
                          Remove
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </SurfaceCard>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Engineering Projects Section */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Heading level={2}>Engineering Projects</Heading>
                <Text muted size="sm">
                  Submit capstones and live repositories for Placement Cell endorsement. Editing an existing project triggers re-verification.
                </Text>
              </div>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={openAddProject}
              >
                Add Project
              </Button>
            </div>

            {projects.length === 0 ? (
              <EmptyState
                title="No engineering projects added yet"
                description="Showcase real-world architecture, benchmarks, and GitHub repositories for recruiter evaluation."
                actionLabel="Add First Project"
                onAction={openAddProject}
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {projects.map((proj, idx) => (
                  <SurfaceCard
                    key={proj.id}
                    tilt
                    staggerMs={40 + Math.min(idx, 6) * 45}
                    className="flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                            <FolderGit2 className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                            <span>{proj.role}</span>
                          </div>
                          <h3 className="mt-1 text-base font-semibold text-[var(--foreground)]">
                            {proj.title}
                          </h3>
                        </div>
                        <VerificationBadge status={proj.verificationStatus} />
                      </div>

                      <p className="text-sm text-[var(--muted-foreground)]">{proj.summary}</p>

                      {proj.impactMetric && (
                        <p className="font-mono text-xs font-medium text-[var(--foreground)]">
                          Outcome: {proj.impactMetric}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        {proj.techStack.map((tech) => (
                          <Chip key={tech} label={tech} />
                        ))}
                      </div>

                      {proj.verificationNote && (
                        <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
                          <span className="font-semibold text-[var(--foreground)]">
                            {proj.verifiedByName ?? 'Placement Officer'}:
                          </span>{' '}
                          {proj.verificationNote}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                      <div className="flex items-center gap-3 text-xs">
                        {proj.repoUrl && (
                          <a
                            href={proj.repoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline"
                          >
                            Repo <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                        {proj.liveUrl && (
                          <a
                            href={proj.liveUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline"
                          >
                            Demo <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => openEditProject(proj)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => setDeleteProjectTarget(proj)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </SurfaceCard>
                ))}
              </div>
            )}
          </section>

          {/* Achievements & Certifications Section */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Heading level={2}>Achievements &amp; Certifications</Heading>
                <Text muted size="sm">
                  Hackathon rankings, cloud certifications, publications, and student leadership credentials.
                </Text>
              </div>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={openAddAchievement}
              >
                Add Achievement
              </Button>
            </div>

            {achievements.length === 0 ? (
              <EmptyState
                title="No achievements or certifications added yet"
                description="Record national hackathon placements, cloud certifications, or publications for Placement Cell verification."
                actionLabel="Add Achievement"
                onAction={openAddAchievement}
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {achievements.map((ach, idx) => (
                  <SurfaceCard
                    key={ach.id}
                    tilt
                    staggerMs={40 + Math.min(idx, 6) * 45}
                    className="flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                            <Award className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                            <span className="capitalize">{ach.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{ach.achievedDate}</span>
                            {ach.issuerAffiliation === 'kle_tech_affiliated' && (
                              <Badge tone="info" label="KLE Tech Affiliated" />
                            )}
                          </div>
                          <h3 className="mt-1 text-base font-semibold text-[var(--foreground)]">
                            {ach.title}
                          </h3>
                          <p className="text-xs font-medium text-[var(--muted-foreground)]">
                            Issued by {ach.issuer}
                          </p>
                          {(ach.affiliationBody || ach.credentialId) && (
                            <p className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                              {ach.affiliationBody ?? ''}
                              {ach.affiliationBody && ach.credentialId ? ' · ' : ''}
                              {ach.credentialId ? `ID: ${ach.credentialId}` : ''}
                            </p>
                          )}
                        </div>
                        <VerificationBadge status={ach.verificationStatus} />
                      </div>

                      <p className="text-sm text-[var(--muted-foreground)]">{ach.description}</p>

                      {ach.verificationNote && (
                        <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
                          <span className="font-semibold text-[var(--foreground)]">
                            {ach.verifiedByName ?? 'Placement Officer'}:
                          </span>{' '}
                          {ach.verificationNote}
                        </div>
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
                            Credential Link <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => openEditAchievement(ach)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => setDeleteAchievementTarget(ach)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </SurfaceCard>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Edit Academics & Skills Modal */}
      <ModalDialog
        isOpen={editProfileModalOpen}
        onClose={closeEditProfileModal}
        title="Edit Academic Credentials & Skills"
        description="Updating CGPA, 10th/12th marks, or backlogs resets academic verification to Pending Review."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={closeEditProfileModal}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="student-academic-profile-form"
              variant="primary"
              isLoading={updateProfileMutation.isPending}
              leftIcon={<Save className="h-4 w-4" aria-hidden="true" />}
            >
              Save Academic Profile
            </Button>
          </>
        }
      >
        <form
          id="student-academic-profile-form"
          onSubmit={handleSaveProfile}
          className="space-y-4"
          noValidate
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Full Name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <Input
              label="University Roll Number"
              value={profile.rollNumber}
              disabled
              disabledReason="Roll numbers are locked by the university registrar"
            />
            <Select
              label="Department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              options={Array.from(
                new Set([...CAMPUS_DEPARTMENTS, department].filter(Boolean)),
              ).map((dept) => ({ value: dept, label: dept }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="CGPA (Out of 10)"
                type="number"
                step="0.01"
                required
                value={cgpa}
                onChange={(e) => setCgpa(e.target.value)}
              />
              <Input
                label="Active Backlogs"
                type="number"
                min="0"
                max="15"
                required
                value={activeBacklogs}
                onChange={(e) => setActiveBacklogs(e.target.value)}
              />
            </div>
            <Input
              label="10th Percentage (%)"
              type="number"
              step="0.1"
              min="0"
              max="100"
              required
              value={tenthPercentage}
              onChange={(e) => setTenthPercentage(e.target.value)}
            />
            <Input
              label="12th / Diploma Percentage (%)"
              type="number"
              step="0.1"
              min="0"
              max="100"
              required
              value={twelfthPercentage}
              onChange={(e) => setTwelfthPercentage(e.target.value)}
            />
            <Input
              label="Phone Number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98204 51230"
            />
            <Input
              label="External Resume URL (Optional)"
              type="url"
              value={resumeUrl}
              onChange={(e) => setResumeUrl(e.target.value)}
              placeholder="https://portfolio.placify.edu.in/student-cv.pdf"
            />
            <div className="sm:col-span-2">
              <Input
                label="External Transcript URL (Optional)"
                type="url"
                value={transcriptUrl}
                onChange={(e) => setTranscriptUrl(e.target.value)}
                placeholder="https://records.placify.edu.in/transcripts/..."
              />
            </div>
          </div>

          <Input
            label="Technical Skills (comma-separated)"
            value={skillsInput}
            onChange={(e) => setSkillsInput(e.target.value)}
            hint="Matched automatically against drive eligibility & skill-gap checklists."
          />

          <Textarea
            label="Career Summary"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            error={formError ?? undefined}
          />
        </form>
      </ModalDialog>

      {/* Project Modal */}
      <ModalDialog
        isOpen={projectModalOpen}
        onClose={() => setProjectModalOpen(false)}
        title={editingProject ? 'Edit Engineering Project' : 'Add Engineering Project'}
        description="Submitted projects are queued for Placement Cell verification."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setProjectModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={saveProjectMutation.isPending}
              onClick={handleSubmitProject}
            >
              {editingProject ? 'Save Changes' : 'Submit Project'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Project Title"
            required
            value={projectForm.title}
            onChange={(e) => setProjectForm((p) => ({ ...p, title: e.target.value }))}
            placeholder="PayMesh — UPI Ledger Simulator"
          />
          <Input
            label="Your Role"
            required
            value={projectForm.role}
            onChange={(e) => setProjectForm((p) => ({ ...p, role: e.target.value }))}
            placeholder="Lead Backend Architect"
          />
          <div className="sm:col-span-2">
            <Input
              label="Tech Stack (comma-separated)"
              required
              value={projectForm.techStack}
              onChange={(e) => setProjectForm((p) => ({ ...p, techStack: e.target.value }))}
              placeholder="TypeScript, PostgreSQL, Redis, Docker"
            />
          </div>
          <div className="sm:col-span-2">
            <Input
              label="Measurable Impact Metric (Optional)"
              value={projectForm.impactMetric}
              onChange={(e) => setProjectForm((p) => ({ ...p, impactMetric: e.target.value }))}
              placeholder="4,200 TPS benchmark · Zero double-spend anomalies"
            />
          </div>
          <Input
            label="Repository URL (Optional)"
            type="url"
            value={projectForm.repoUrl}
            onChange={(e) => setProjectForm((p) => ({ ...p, repoUrl: e.target.value }))}
            placeholder="https://github.com/..."
          />
          <Input
            label="Live Demo URL (Optional)"
            type="url"
            value={projectForm.liveUrl}
            onChange={(e) => setProjectForm((p) => ({ ...p, liveUrl: e.target.value }))}
            placeholder="https://..."
          />
          <div className="sm:col-span-2">
            <Textarea
              label="Architecture & Outcome Summary"
              required
              value={projectForm.summary}
              onChange={(e) => setProjectForm((p) => ({ ...p, summary: e.target.value }))}
              error={projectError ?? undefined}
            />
          </div>
        </div>
      </ModalDialog>

      {/* Achievement Modal */}
      <ModalDialog
        isOpen={achievementModalOpen}
        onClose={() => setAchievementModalOpen(false)}
        title={editingAchievement ? 'Edit Achievement' : 'Add Achievement or Certification'}
        description="Provide verifiable details so the Placement Cell can stamp this credential."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setAchievementModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={saveAchievementMutation.isPending}
              onClick={handleSubmitAchievement}
            >
              {editingAchievement ? 'Save Changes' : 'Submit Credential'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input
              label="Achievement / Credential Title"
              required
              value={achievementForm.title}
              onChange={(e) => setAchievementForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Smart India Hackathon — National Finalist"
            />
          </div>
          <Select
            label="Category"
            value={achievementForm.category}
            onChange={(e) =>
              setAchievementForm((p) => ({
                ...p,
                category: e.target.value as AchievementCategory,
              }))
            }
            options={ACHIEVEMENT_CATEGORIES.map((c) => ({
              value: c,
              label: c.charAt(0).toUpperCase() + c.slice(1),
            }))}
          />
          <Input
            label="Issuing Organization"
            required
            value={achievementForm.issuer}
            onChange={(e) => setAchievementForm((p) => ({ ...p, issuer: e.target.value }))}
            placeholder="Ministry of Education / AWS"
          />
          <Select
            label="Issuer Affiliation"
            value={achievementForm.issuerAffiliation}
            onChange={(e) => {
              const nextAff = e.target.value as AchievementAffiliation;
              setAchievementForm((p) => ({
                ...p,
                issuerAffiliation: nextAff,
                issuer:
                  nextAff === 'kle_tech_affiliated' && !p.issuer.trim()
                    ? 'KLE Technological University'
                    : p.issuer,
              }));
            }}
            options={ACHIEVEMENT_AFFILIATIONS.map((aff) => ({
              value: aff,
              label:
                aff === 'kle_tech_affiliated'
                  ? 'KLE Tech Affiliated (VIKAS / CTIE / IEEE / NPTEL)'
                  : 'External Organization',
            }))}
          />
          {achievementForm.issuerAffiliation === 'kle_tech_affiliated' && (
            <Select
              label="KLE Tech Affiliation Body"
              value={achievementForm.affiliationBody}
              onChange={(e) =>
                setAchievementForm((p) => ({ ...p, affiliationBody: e.target.value }))
              }
              options={KLE_TECH_AFFILIATION_BODIES.map((body) => ({
                value: body,
                label: body,
              }))}
            />
          )}
          <Input
            label="Credential / Certificate ID (Optional)"
            value={achievementForm.credentialId}
            onChange={(e) => setAchievementForm((p) => ({ ...p, credentialId: e.target.value }))}
            placeholder="KLE-VIKAS-2026-0419"
          />
          <Input
            label="Date Achieved"
            required
            value={achievementForm.achievedDate}
            onChange={(e) => setAchievementForm((p) => ({ ...p, achievedDate: e.target.value }))}
            placeholder="Feb 2026"
          />
          <div className="sm:col-span-2">
            <Input
              label="Verification / Certificate URL (Optional)"
              type="url"
              value={achievementForm.credentialUrl}
              onChange={(e) => setAchievementForm((p) => ({ ...p, credentialUrl: e.target.value }))}
              placeholder="https://..."
            />
          </div>
          <div className="sm:col-span-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs">
              <p className="font-semibold text-[var(--foreground)]">
                Certificate Proof Upload (PDF, PNG, or JPEG · Max 5 MB)
              </p>
              <p className="text-[var(--muted-foreground)] font-mono">
                {achievementForm.proofFileName
                  ? `Attached: ${achievementForm.proofFileName}`
                  : 'Attach official certificate PDF/image for inline verifier inspection.'}
              </p>
            </div>
            <div>
              <input
                ref={achievementProofInputRef}
                type="file"
                accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
                className="hidden"
                onChange={(e) => {
                  handleAchievementProofSelected(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => achievementProofInputRef.current?.click()}
              >
                {achievementForm.proofFileName ? 'Replace Proof' : 'Attach Proof'}
              </Button>
            </div>
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Details & Verification Context"
              required
              value={achievementForm.description}
              onChange={(e) => setAchievementForm((p) => ({ ...p, description: e.target.value }))}
              error={achievementError ?? undefined}
            />
          </div>
        </div>
      </ModalDialog>

      <ConfirmationModal
        isOpen={deleteProjectTarget !== null}
        onClose={() => setDeleteProjectTarget(null)}
        onConfirm={() => {
          if (deleteProjectTarget) {
            deleteProjectMutation.mutate(deleteProjectTarget.id);
          }
        }}
        title="Delete Portfolio Project"
        message={
          deleteProjectTarget
            ? `Remove "${deleteProjectTarget.title}" from your student portfolio?`
            : ''
        }
        confirmLabel="Delete Project"
        tone="danger"
        isConfirming={deleteProjectMutation.isPending}
      />

      <ConfirmationModal
        isOpen={deleteAchievementTarget !== null}
        onClose={() => setDeleteAchievementTarget(null)}
        onConfirm={() => {
          if (deleteAchievementTarget) {
            deleteAchievementMutation.mutate(deleteAchievementTarget.id);
          }
        }}
        title="Delete Achievement"
        message={
          deleteAchievementTarget
            ? `Remove "${deleteAchievementTarget.title}" from your student portfolio?`
            : ''
        }
        confirmLabel="Delete Achievement"
        tone="danger"
        isConfirming={deleteAchievementMutation.isPending}
      />

      {/* In-App PDF Document Preview Modal */}
      <ModalDialog
        isOpen={previewDoc !== null}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.meta.fileName ?? 'Document Preview'}
        description="Authenticated PDF preview stored in Placify Campus Document Vault."
        size="lg"
        footer={
          previewDoc ? (
            <>
              <a
                href={previewDoc.blobUrl}
                download={previewDoc.meta.fileName}
                className="inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-muted)] transition-colors"
              >
                Download PDF
              </a>
              <Button variant="primary" onClick={() => setPreviewDoc(null)}>
                Close Preview
              </Button>
            </>
          ) : undefined
        }
      >
        {previewDoc && (
          <iframe
            src={previewDoc.blobUrl}
            title={previewDoc.meta.fileName}
            className="h-[65vh] w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-white"
          />
        )}
      </ModalDialog>

      {/* Student Discrepancy Correction Modal */}
      <ModalDialog
        isOpen={correctionTarget !== null}
        onClose={() => setCorrectionTarget(null)}
        title="Submit Academic Correction for Officer Review"
        description={
          correctionTarget
            ? `${correctionTarget.fieldName.replace(/_/g, ' ').toUpperCase()} · College Ledger shows ${correctionTarget.ledgerOfficialValue}`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setCorrectionTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={respondDiscrepancyMutation.isPending}
              onClick={() => {
                if (!correctionTarget) return;
                const parsed = studentDiscrepancyResponseSchema.safeParse({
                  action: 'submit_correction',
                  correctedValue: correctedValue.trim(),
                  explanation: correctionExplanation.trim(),
                });
                if (!parsed.success) {
                  setCorrectionError(
                    parsed.error.issues[0]?.message ?? 'Review correction fields',
                  );
                  return;
                }
                respondDiscrepancyMutation.mutate({
                  id: correctionTarget.id,
                  action: 'submit_correction',
                  correctedValue: parsed.data.correctedValue,
                  explanation: parsed.data.explanation,
                });
              }}
            >
              Submit to Placement Officer
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Alert
            tone="info"
            title="Re-Verification Required for Custom Values"
            description="If your latest university revaluation or grade card differs from the synced ERP snapshot, provide the exact value and grade-card reference below."
          />
          <Input
            label="Corrected Value"
            required
            value={correctedValue}
            onChange={(e) => setCorrectedValue(e.target.value)}
          />
          <Textarea
            label="Explanation / Grade-Card Reference"
            required
            value={correctionExplanation}
            onChange={(e) => setCorrectionExplanation(e.target.value)}
            error={correctionError ?? undefined}
            placeholder="e.g., Sem-6 revaluation memo #KLE-REV-2027-118 updated SGPA to 8.42..."
          />
        </div>
      </ModalDialog>
      {/* Achievement Proof Preview Modal */}
      <ModalDialog
        isOpen={previewProof !== null}
        onClose={() => {
          if (previewProof?.blobUrl) {
            URL.revokeObjectURL(previewProof.blobUrl);
          }
          setPreviewProof(null);
        }}
        title={previewProof?.ach.proofFileName ?? 'Certificate Proof Preview'}
        description={previewProof?.ach.title}
        size="lg"
        footer={
          previewProof ? (
            <>
              <a
                href={previewProof.blobUrl}
                download={previewProof.ach.proofFileName ?? 'certificate-proof'}
                className="inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-muted)] transition-colors"
              >
                Download Proof
              </a>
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
            </>
          ) : undefined
        }
      >
        {previewProof &&
          (previewProof.ach.proofMimeType?.startsWith('image/') ? (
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
              src={previewProof.blobUrl}
              title={previewProof.ach.title}
              className="h-[65vh] w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-white"
            />
          ))}
      </ModalDialog>
    </div>
  );
}
