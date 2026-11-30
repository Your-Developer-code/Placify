import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Bookmark,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  MailCheck,
  Pencil,
  PhoneCall,
  Plus,
  Rocket,
  Send,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CompaniesPage } from './CompaniesPage.tsx';
import {
  DRIVE_STATUSES,
  OUTREACH_STAGES,
  convertOutreachToDriveSchema,
  createApplicationSchema,
  createCompanyOutreachSchema,
  createDriveSchema,
  departmentMatches,
  isCampusPlacementOfficer,
  updateCompanyOutreachSchema,
  updateDriveSchema,
  type ApplicationRecord,
  type CandidateInviteRecord,
  type CompanyOutreachRecord,
  type DriveBookmarkResponse,
  type DriveDossier,
  type DriveStatus,
  type OutreachStage,
  type PaginatedResponse,
  type PlacementDrive,
  type StudentProfile,
  type WorkMode,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import {
  apiRequest,
  convertOutreachToDrive,
  createCompanyOutreach,
  listCompanyOutreach,
  updateCompanyOutreach,
} from '../lib/api-client.ts';
import { formatDriveCompensation, formatInr, formatLpa } from '../lib/format-inr.ts';
import { formatCleanCompanyOverview } from '../lib/format-provenance.ts';
import {
  CompensationTierBadge,
  DriveHrRosterModal,
  HubTabBar,
  ModalDialog,
  SlideOverDrawer,
  Tabs,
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
  ProgressBar,
  Select,
  Skeleton,
  SurfaceCard,
  Switch,
  Text,
  Textarea,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

export function DrivesPage() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();
  const queryClient = useQueryClient();

  const isOfficer = isCampusPlacementOfficer(user);
  const canBrowseCompaniesTab = user?.role === 'recruiter' || isOfficer;
  const canBrowseOutreachTab = isOfficer && can('outreach:read');
  const rawTab = searchParams.get('tab');
  const activeTab: 'drives' | 'companies' | 'outreach' =
    canBrowseOutreachTab && rawTab === 'outreach'
      ? 'outreach'
      : canBrowseCompaniesTab && rawTab === 'companies'
        ? 'companies'
        : 'drives';
  const handleTabChange = (tab: 'drives' | 'companies' | 'outreach') => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const [search, setSearch] = useState('');
  const [cycleFilter, setCycleFilter] = useState<'batch2027' | 'historical' | 'all'>('batch2027');
  const [workModeFilter, setWorkModeFilter] = useState('all');
  const [industryFilter, setIndustryFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);

  useEffect(() => {
    const driveIdParam = searchParams.get('driveId');
    if (driveIdParam) {
      const parsedId = Number(driveIdParam);
      if (Number.isInteger(parsedId) && parsedId > 0) {
        setDossierDriveId(parsedId);
      }
    }

    const cycleParam = searchParams.get('cycle');
    if (cycleParam === 'batch2027' || cycleParam === 'historical' || cycleParam === 'all') {
      setCycleFilter(cycleParam);
    }

    const eligibleParam = searchParams.get('eligible');
    if (eligibleParam === '1' || eligibleParam === 'true') {
      setEligibleOnly(true);
    } else if (eligibleParam === '0' || eligibleParam === 'false') {
      setEligibleOnly(false);
    }

    const savedParam = searchParams.get('saved');
    if (savedParam === '1' || savedParam === 'true') {
      setSavedOnly(true);
    } else if (savedParam === '0' || savedParam === 'false') {
      setSavedOnly(false);
    }

    const tierParam = searchParams.get('tier');
    if (
      tierParam === 'standard' ||
      tierParam === 'dream' ||
      tierParam === 'super_dream' ||
      tierParam === 'all'
    ) {
      setTierFilter(tierParam);
    }

    const deptParam = searchParams.get('department');
    if (deptParam) {
      setDepartmentFilter(deptParam);
    }

    const searchParam = searchParams.get('search');
    if (searchParam !== null) {
      if (rawTab === 'outreach') {
        setOutreachSearch(searchParam);
      } else {
        setSearch(searchParam);
      }
    }
  }, [searchParams, rawTab]);

  const [applyDrive, setApplyDrive] = useState<PlacementDrive | null>(null);
  const [coverNote, setCoverNote] = useState('');
  const [applyError, setApplyError] = useState<string | null>(null);

  const [dossierDriveId, setDossierDriveId] = useState<number | null>(null);
  const [hrRosterDriveId, setHrRosterDriveId] = useState<number | null>(null);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingDrive, setEditingDrive] = useState<PlacementDrive | null>(null);
  const [driveForm, setDriveForm] = useState({
    companyName: user?.role === 'recruiter' && user.companyName ? user.companyName : '',
    roleTitle: '',
    location: 'Bengaluru, Karnataka',
    workMode: 'hybrid' as WorkMode,
    status: 'open' as DriveStatus,
    packageMin: '1200000',
    packageMax: '1800000',
    minCgpa: '7.5',
    minTenthPercent: '60',
    minTwelfthPercent: '60',
    maxBacklogs: '0',
    minVerifiedProjects: '0',
    allowedGraduationYears: '2027',
    departments: 'CSE, ECE',
    requiredSkills: 'TypeScript, SQL, Data Structures',
    preferredSkills: 'PostgreSQL, Docker',
    backlogPolicy: 'Zero active backlogs',
    bondDetails: 'No service bond',
    deadline: '2027-12-30',
    description: '',
  });
  const [driveFormError, setDriveFormError] = useState<string | null>(null);

  // Corporate Outreach CRM state (Placement Officers)
  const [outreachSearch, setOutreachSearch] = useState('');
  const [outreachStageFilter, setOutreachStageFilter] = useState<'all' | OutreachStage>('all');
  const [outreachModalOpen, setOutreachModalOpen] = useState(false);
  const [editingOutreach, setEditingOutreach] = useState<CompanyOutreachRecord | null>(null);
  const [outreachForm, setOutreachForm] = useState({
    companyName: '',
    industry: 'Enterprise Software',
    hrContactName: '',
    hrEmail: '',
    hrPhone: '',
    stage: 'prospecting' as OutreachStage,
    targetRoles: 'Software Engineer',
    expectedCtcMinInr: '800000',
    expectedCtcMaxInr: '1400000',
    nextFollowUpDate: '2027-02-15',
    notes: '',
  });
  const [outreachError, setOutreachError] = useState<string | null>(null);

  const [convertTarget, setConvertTarget] = useState<CompanyOutreachRecord | null>(null);
  const [convertForm, setConvertForm] = useState({
    roleTitle: '',
    location: 'Bengaluru, Karnataka',
    workMode: 'hybrid' as WorkMode,
    packageMin: '800000',
    packageMax: '1400000',
    minCgpa: '7.0',
    eligibleDepartments: 'CSE, CSE (AI), ECE',
    deadline: '2027-08-30',
    requiredSkills: 'Data Structures, SQL, Problem Solving',
    preferredSkills: 'TypeScript, Docker',
    backlogPolicy: 'Zero active backlogs',
    bondDetails: 'No service bond',
    description: '',
  });
  const [convertError, setConvertError] = useState<string | null>(null);

  const drivesQuery = useQuery({
    queryKey: ['drives', user?.uid],
    queryFn: () => apiRequest<{ items: PlacementDrive[] }>('/api/drives'),
  });

  const outreachQuery = useQuery({
    queryKey: ['outreach', user?.uid],
    queryFn: listCompanyOutreach,
    enabled: canBrowseOutreachTab,
  });

  const myPortfolioQuery = useQuery({
    queryKey: ['student-portfolio', user?.uid],
    queryFn: () => apiRequest<{ profile: StudentProfile }>('/api/students/me/portfolio'),
    enabled: user?.role === 'student',
  });

  const invitesQuery = useQuery({
    queryKey: ['candidate-invites', user?.uid],
    queryFn: () => apiRequest<{ items: CandidateInviteRecord[] }>('/api/invites'),
    enabled: user?.role === 'student',
  });

  const myAppsQuery = useQuery({
    queryKey: ['applications', 'mine-ids'],
    queryFn: () =>
      apiRequest<PaginatedResponse<ApplicationRecord>>('/api/students/me/applications?pageSize=100'),
    enabled: user?.role === 'student',
  });

  const dossierQuery = useQuery({
    queryKey: ['drive-dossier', dossierDriveId, user?.uid],
    queryFn: () => apiRequest<DriveDossier>(`/api/drives/${dossierDriveId}/dossier`),
    enabled: dossierDriveId !== null,
  });

  const applyMutation = useMutation({
    mutationFn: (payload: { driveId: number; coverNote: string }) =>
      apiRequest<ApplicationRecord>('/api/applications', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['applications'] });
      await queryClient.invalidateQueries({ queryKey: ['drives'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setApplyDrive(null);
      setCoverNote('');
      setApplyError(null);
      announce(`Application submitted to ${created.companyName}`);
      pushToast({
        tone: 'success',
        title: 'Application Submitted',
        description: `Applied for ${created.roleTitle} at ${created.companyName}.`,
      });
    },
    onError: (err: unknown) => {
      setApplyError(err instanceof Error ? err.message : 'Unable to submit application');
    },
  });

  const createDriveMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<PlacementDrive>('/api/drives', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['drives'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setCreateModalOpen(false);
      setDriveFormError(null);
      announce(`Created placement drive for ${created.companyName}`);
      pushToast({
        tone: 'success',
        title: 'Placement Drive Published',
        description: `${created.companyName} — ${created.roleTitle} is now open.`,
      });
    },
    onError: (err: unknown) => {
      setDriveFormError(err instanceof Error ? err.message : 'Unable to create drive');
    },
  });

  const updateDriveMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: unknown }) =>
      apiRequest<PlacementDrive>(`/api/drives/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ['drives'] });
      await queryClient.invalidateQueries({ queryKey: ['drive-dossier', updated.id] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setEditingDrive(null);
      setCreateModalOpen(false);
      setDriveFormError(null);
      announce(`Updated placement drive for ${updated.companyName}`);
      pushToast({
        tone: 'success',
        title: 'Placement Drive Updated',
        description: `${updated.companyName} — ${updated.roleTitle} (${updated.status}) saved.`,
      });
    },
    onError: (err: unknown) => {
      setDriveFormError(err instanceof Error ? err.message : 'Unable to update drive');
    },
  });

  const respondInviteMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: 'accepted' | 'declined' }) =>
      apiRequest<CandidateInviteRecord>(`/api/invites/${id}`, {
        method: 'PATCH',
        body: { status },
      }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ['candidate-invites'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      pushToast({
        tone: updated.status === 'accepted' ? 'success' : 'info',
        title: updated.status === 'accepted' ? 'Invitation Accepted' : 'Invitation Declined',
        description: `${updated.companyName} — ${updated.driveRoleTitle}`,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Invite Response Failed',
        description: err instanceof Error ? err.message : 'Unable to respond to invitation',
      });
    },
  });

  const bookmarkMutation = useMutation({
    mutationFn: (payload: { driveId: number; nextBookmarked: boolean }) =>
      apiRequest<DriveBookmarkResponse>(`/api/drives/${payload.driveId}/bookmark`, {
        method: payload.nextBookmarked ? 'POST' : 'DELETE',
      }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['drives'] });
      await queryClient.invalidateQueries({ queryKey: ['drive-dossier', res.driveId] });
      announce(res.bookmarked ? 'Drive saved to shortlist' : 'Drive removed from shortlist');
      pushToast({
        tone: 'info',
        title: res.bookmarked ? 'Drive Saved' : 'Bookmark Removed',
        description: res.bookmarked
          ? 'Added to your saved placement drives shortlist.'
          : 'Removed from your saved placement drives.',
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Bookmark Update Failed',
        description: err instanceof Error ? err.message : 'Could not update saved state.',
      });
    },
  });

  const saveOutreachMutation = useMutation({
    mutationFn: (payload: { id?: number; data: unknown }) =>
      payload.id
        ? updateCompanyOutreach(payload.id, updateCompanyOutreachSchema.parse(payload.data))
        : createCompanyOutreach(createCompanyOutreachSchema.parse(payload.data)),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['outreach'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setOutreachModalOpen(false);
      setEditingOutreach(null);
      setOutreachError(null);
      announce(`Saved outreach record for ${saved.companyName}`);
      pushToast({
        tone: 'success',
        title: editingOutreach ? 'Outreach Lead Updated' : 'Company Outreach Logged',
        description: `${saved.companyName} (${saved.stage.replace(/_/g, ' ')}) saved.`,
      });
    },
    onError: (err: unknown) => {
      setOutreachError(err instanceof Error ? err.message : 'Unable to save outreach lead');
    },
  });

  const convertOutreachMutation = useMutation({
    mutationFn: (payload: { id: number; data: unknown }) =>
      convertOutreachToDrive(payload.id, convertOutreachToDriveSchema.parse(payload.data)),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['outreach'] }),
        queryClient.invalidateQueries({ queryKey: ['drives'] }),
        queryClient.invalidateQueries({ queryKey: ['companies'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setConvertTarget(null);
      setConvertError(null);
      announce(`Launched placement drive for ${res.drive.companyName}`);
      pushToast({
        tone: 'success',
        title: 'Drive Launched from Outreach',
        description: `${res.drive.companyName} — ${res.drive.roleTitle} is now open for student applications.`,
      });
    },
    onError: (err: unknown) => {
      setConvertError(err instanceof Error ? err.message : 'Unable to convert outreach into drive');
    },
  });

  const openDiscrepancyCount =
    user?.role === 'student' ? (myPortfolioQuery.data?.profile.openDiscrepancyCount ?? 0) : 0;
  const studentBlockedByLedger = user?.role === 'student' && openDiscrepancyCount > 0;

  const filteredOutreach = useMemo(() => {
    const items = outreachQuery.data?.items ?? [];
    const q = outreachSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (outreachStageFilter !== 'all' && item.stage !== outreachStageFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.companyName.toLowerCase().includes(q) ||
        item.industry.toLowerCase().includes(q) ||
        item.hrContactName.toLowerCase().includes(q) ||
        item.targetRoles.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [outreachQuery.data, outreachSearch, outreachStageFilter]);

  const appliedDriveIds = useMemo(() => {
    const items = myAppsQuery.data?.items ?? [];
    return new Set(items.filter((a) => a.status !== 'withdrawn').map((a) => a.driveId));
  }, [myAppsQuery.data]);

  const industryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of drivesQuery.data?.items ?? []) {
      if (d.industry) set.add(d.industry);
    }
    return [
      { value: 'all', label: 'All Industries' },
      ...Array.from(set)
        .sort()
        .map((ind) => ({ value: ind, label: ind })),
    ];
  }, [drivesQuery.data]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of drivesQuery.data?.items ?? []) {
      for (const dept of d.eligibleDepartments) {
        set.add(dept);
      }
    }
    return [
      { value: 'all', label: 'All Departments' },
      ...Array.from(set)
        .sort()
        .map((dept) => ({ value: dept, label: dept })),
    ];
  }, [drivesQuery.data]);

  const filteredDrives = useMemo(() => {
    const items = drivesQuery.data?.items ?? [];
    const needle = search.trim().toLowerCase();
    return items.filter((d) => {
      const years = d.eligibilityRules?.allowedGraduationYears ?? [];
      const isBatch2027OrOpen = d.status !== 'closed' || years.includes(2027);
      const matchesCycle =
        cycleFilter === 'all' ||
        (cycleFilter === 'batch2027' ? isBatch2027OrOpen : !isBatch2027OrOpen);
      const matchesMode = workModeFilter === 'all' || d.workMode === workModeFilter;
      const matchesIndustry = industryFilter === 'all' || d.industry === industryFilter;
      const matchesDept =
        departmentFilter === 'all' ||
        departmentMatches(departmentFilter, d.eligibleDepartments);
      const matchesTier = tierFilter === 'all' || d.compensationTier === tierFilter;
      const matchesEligibility =
        !eligibleOnly ||
        (d.studentEvaluation?.eligible !== false && d.policyCheck?.allowed !== false);
      const matchesSaved = !savedOnly || Boolean(d.isBookmarked);
      const matchesSearch =
        needle.length === 0 ||
        d.companyName.toLowerCase().includes(needle) ||
        d.roleTitle.toLowerCase().includes(needle) ||
        d.location.toLowerCase().includes(needle) ||
        d.requiredSkills.some((s) => s.toLowerCase().includes(needle));
      return (
        matchesCycle &&
        matchesMode &&
        matchesIndustry &&
        matchesDept &&
        matchesTier &&
        matchesEligibility &&
        matchesSaved &&
        matchesSearch
      );
    });
  }, [
    drivesQuery.data,
    cycleFilter,
    search,
    workModeFilter,
    industryFilter,
    departmentFilter,
    tierFilter,
    eligibleOnly,
    savedOnly,
  ]);

  const handleSubmitApplication = (): void => {
    if (!applyDrive) return;
    const parsed = createApplicationSchema.safeParse({
      driveId: applyDrive.id,
      coverNote: coverNote.trim(),
    });
    if (!parsed.success) {
      setApplyError(parsed.error.issues[0]?.message ?? 'Please enter a valid cover note');
      return;
    }
    applyMutation.mutate(parsed.data);
  };

  const openCreateDriveModal = (): void => {
    setEditingDrive(null);
    setDriveFormError(null);
    setDriveForm({
      companyName: user?.role === 'recruiter' && user.companyName ? user.companyName : '',
      roleTitle: '',
      location: 'Bengaluru, Karnataka',
      workMode: 'hybrid',
      status: 'open',
      packageMin: '1200000',
      packageMax: '1800000',
      minCgpa: '7.5',
      minTenthPercent: '60',
      minTwelfthPercent: '60',
      maxBacklogs: '0',
      minVerifiedProjects: '0',
      allowedGraduationYears: '2027',
      departments: 'CSE, ECE',
      requiredSkills: 'TypeScript, SQL, Data Structures',
      preferredSkills: 'PostgreSQL, Docker',
      backlogPolicy: 'Zero active backlogs',
      bondDetails: 'No service bond',
      deadline: '2027-12-30',
      description: '',
    });
    setCreateModalOpen(true);
  };

  const openEditDriveModal = (drive: PlacementDrive): void => {
    setEditingDrive(drive);
    setDriveFormError(null);
    setDriveForm({
      companyName: drive.companyName,
      roleTitle: drive.roleTitle,
      location: drive.location,
      workMode: drive.workMode,
      status: drive.status,
      packageMin: String(drive.packageMin),
      packageMax: String(drive.packageMax),
      minCgpa: String(drive.minCgpa),
      minTenthPercent: String(drive.eligibilityRules?.minTenthPercent ?? 60),
      minTwelfthPercent: String(drive.eligibilityRules?.minTwelfthPercent ?? 60),
      maxBacklogs: String(drive.eligibilityRules?.maxBacklogs ?? 0),
      minVerifiedProjects: String(drive.eligibilityRules?.minVerifiedProjects ?? 0),
      allowedGraduationYears: (drive.eligibilityRules?.allowedGraduationYears ?? [2027]).join(', '),
      departments: drive.eligibleDepartments.join(', '),
      requiredSkills: drive.requiredSkills.join(', '),
      preferredSkills: drive.preferredSkills.join(', '),
      backlogPolicy: drive.backlogPolicy,
      bondDetails: drive.bondDetails,
      deadline: drive.deadline.slice(0, 10),
      description: drive.description,
    });
    setCreateModalOpen(true);
  };

  const handleSaveDrive = (): void => {
    const allowedDepts = driveForm.departments
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const requiredSkills = driveForm.requiredSkills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const preferredSkills = driveForm.preferredSkills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const allowedGraduationYears = driveForm.allowedGraduationYears
      .split(',')
      .map((y) => Number(y.trim()))
      .filter((y) => Number.isInteger(y) && y >= 2019 && y <= 2032);

    const rulesPayload = {
      minCgpa: Number(driveForm.minCgpa),
      minTenthPercent: Number(driveForm.minTenthPercent) || 0,
      minTwelfthPercent: Number(driveForm.minTwelfthPercent) || 0,
      maxBacklogs: Math.max(0, Number(driveForm.maxBacklogs) || 0),
      allowedDepartments: allowedDepts,
      allowedGraduationYears:
        allowedGraduationYears.length > 0 ? allowedGraduationYears : [2027],
      minVerifiedProjects: Math.max(0, Number(driveForm.minVerifiedProjects) || 0),
      requiredSkills,
    };

    if (editingDrive) {
      const parsed = updateDriveSchema.safeParse({
        roleTitle: driveForm.roleTitle.trim(),
        location: driveForm.location.trim(),
        workMode: driveForm.workMode,
        status: driveForm.status,
        packageMin: Number(driveForm.packageMin),
        packageMax: Number(driveForm.packageMax),
        minCgpa: Number(driveForm.minCgpa),
        eligibleDepartments: allowedDepts,
        requiredSkills,
        preferredSkills,
        eligibilityRules: rulesPayload,
        backlogPolicy: driveForm.backlogPolicy.trim() || 'No active backlogs',
        bondDetails: driveForm.bondDetails.trim() || 'No service bond',
        deadline: new Date(driveForm.deadline).toISOString(),
        description: driveForm.description.trim(),
      });
      if (!parsed.success) {
        setDriveFormError(parsed.error.issues[0]?.message ?? 'Review drive fields');
        return;
      }
      updateDriveMutation.mutate({ id: editingDrive.id, payload: parsed.data });
      return;
    }

    const parsed = createDriveSchema.safeParse({
      companyName: driveForm.companyName.trim(),
      roleTitle: driveForm.roleTitle.trim(),
      location: driveForm.location.trim(),
      workMode: driveForm.workMode,
      packageMin: Number(driveForm.packageMin),
      packageMax: Number(driveForm.packageMax),
      currency: 'INR',
      minCgpa: Number(driveForm.minCgpa),
      eligibleDepartments: allowedDepts,
      requiredSkills,
      preferredSkills,
      eligibilityRules: rulesPayload,
      backlogPolicy: driveForm.backlogPolicy.trim() || 'No active backlogs',
      bondDetails: driveForm.bondDetails.trim() || 'No service bond',
      deadline: new Date(driveForm.deadline).toISOString(),
      description: driveForm.description.trim(),
    });
    if (!parsed.success) {
      setDriveFormError(parsed.error.issues[0]?.message ?? 'Review drive fields');
      return;
    }
    createDriveMutation.mutate(parsed.data);
  };

  const openCreateOutreachModal = (): void => {
    setEditingOutreach(null);
    setOutreachError(null);
    setOutreachForm({
      companyName: '',
      industry: 'Enterprise Software',
      hrContactName: '',
      hrEmail: '',
      hrPhone: '',
      stage: 'prospecting',
      targetRoles: 'Software Engineer',
      expectedCtcMinInr: '800000',
      expectedCtcMaxInr: '1400000',
      nextFollowUpDate: '2027-02-15',
      notes: '',
    });
    setOutreachModalOpen(true);
  };

  const openEditOutreachModal = (item: CompanyOutreachRecord): void => {
    setEditingOutreach(item);
    setOutreachError(null);
    setOutreachForm({
      companyName: item.companyName,
      industry: item.industry,
      hrContactName: item.hrContactName,
      hrEmail: item.hrEmail ?? '',
      hrPhone: item.hrPhone ?? '',
      stage: item.stage,
      targetRoles: item.targetRoles.join(', '),
      expectedCtcMinInr: item.expectedCtcMinInr !== null ? String(item.expectedCtcMinInr) : '',
      expectedCtcMaxInr: item.expectedCtcMaxInr !== null ? String(item.expectedCtcMaxInr) : '',
      nextFollowUpDate: item.nextFollowUpDate ?? '',
      notes: item.notes,
    });
    setOutreachModalOpen(true);
  };

  const openConvertOutreachModal = (item: CompanyOutreachRecord): void => {
    setConvertTarget(item);
    setConvertError(null);
    setConvertForm({
      roleTitle: item.targetRoles[0] ?? 'Graduate Engineer',
      location: 'Bengaluru, Karnataka',
      workMode: 'hybrid',
      packageMin: String(item.expectedCtcMinInr ?? 800000),
      packageMax: String(item.expectedCtcMaxInr ?? item.expectedCtcMinInr ?? 1200000),
      minCgpa: '7.0',
      eligibleDepartments: 'CSE, CSE (AI), ECE',
      deadline: '2027-08-30',
      requiredSkills: 'Data Structures, SQL, Problem Solving',
      preferredSkills: 'TypeScript, Docker',
      backlogPolicy: 'Zero active backlogs',
      bondDetails: 'No service bond',
      description: `Campus recruitment drive for ${item.companyName} (${item.industry}) coordinated by KLE Tech Placement Cell.`,
    });
  };

  const handleSaveOutreach = (): void => {
    setOutreachError(null);
    const roles = outreachForm.targetRoles
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsed = createCompanyOutreachSchema.safeParse({
      companyName: outreachForm.companyName.trim(),
      industry: outreachForm.industry.trim(),
      hrContactName: outreachForm.hrContactName.trim(),
      hrEmail: outreachForm.hrEmail.trim() || null,
      hrPhone: outreachForm.hrPhone.trim() || null,
      stage: outreachForm.stage,
      targetRoles: roles,
      expectedCtcMinInr: outreachForm.expectedCtcMinInr.trim()
        ? Number(outreachForm.expectedCtcMinInr)
        : null,
      expectedCtcMaxInr: outreachForm.expectedCtcMaxInr.trim()
        ? Number(outreachForm.expectedCtcMaxInr)
        : null,
      nextFollowUpDate: outreachForm.nextFollowUpDate.trim() || null,
      notes: outreachForm.notes.trim(),
    });
    if (!parsed.success) {
      setOutreachError(parsed.error.issues[0]?.message ?? 'Review corporate outreach fields');
      return;
    }
    saveOutreachMutation.mutate({ id: editingOutreach?.id, data: parsed.data });
  };

  const handleConvertOutreach = (): void => {
    if (!convertTarget) return;
    setConvertError(null);
    const parsed = convertOutreachToDriveSchema.safeParse({
      roleTitle: convertForm.roleTitle.trim(),
      location: convertForm.location.trim(),
      workMode: convertForm.workMode,
      packageMin: Number(convertForm.packageMin),
      packageMax: Number(convertForm.packageMax),
      minCgpa: Number(convertForm.minCgpa),
      eligibleDepartments: convertForm.eligibleDepartments
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      deadline: new Date(convertForm.deadline).toISOString(),
      description: convertForm.description.trim(),
      requiredSkills: convertForm.requiredSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      preferredSkills: convertForm.preferredSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      backlogPolicy: convertForm.backlogPolicy.trim() || 'No active backlogs',
      bondDetails: convertForm.bondDetails.trim() || 'No service bond',
    });
    if (!parsed.success) {
      setConvertError(parsed.error.issues[0]?.message ?? 'Review drive conversion details');
      return;
    }
    convertOutreachMutation.mutate({ id: convertTarget.id, data: parsed.data });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Campus Recruiting"
        title={
          user?.role === 'recruiter'
            ? 'My Drives & Company Profile'
            : isOfficer
              ? 'Drives, Corporate Outreach & Partners'
              : 'Campus Placement Drives'
        }
        subtitle={
          user?.role === 'recruiter'
            ? `Manage active placement roles for ${user.companyName ?? 'your organization'} and maintain your employer HR profile.`
            : isOfficer
              ? 'Bring companies onto campus via the Corporate Outreach Tracker, convert received JDs into live placement drives, and manage hiring partners.'
              : user?.role === 'staff'
                ? 'Read-only campus recruitment calendar to help advise your department cohort.'
                : 'Scannable role cards with eligibility rules matching, INR CTC breakdowns, round blueprints, and live drive updates.'
        }
        action={
          activeTab === 'drives' && can('drive:write') ? (
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={openCreateDriveModal}
            >
              Publish Drive
            </Button>
          ) : activeTab === 'outreach' && can('outreach:manage') ? (
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={openCreateOutreachModal}
            >
              Log Company Outreach
            </Button>
          ) : undefined
        }
        tabs={
          canBrowseCompaniesTab || canBrowseOutreachTab ? (
            <HubTabBar
              ariaLabel="Drives, outreach, and partners"
              activeId={activeTab}
              onChange={handleTabChange}
              tabs={[
                { id: 'drives', label: 'Active Drives' },
                ...(canBrowseOutreachTab
                  ? [
                      {
                        id: 'outreach' as const,
                        label: 'Corporate Outreach',
                        icon: <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />,
                      },
                    ]
                  : []),
                ...(canBrowseCompaniesTab
                  ? [
                      {
                        id: 'companies' as const,
                        label: user?.role === 'recruiter' ? 'Company Profile' : 'Partner Companies',
                        icon: <Building2 className="h-3.5 w-3.5" aria-hidden="true" />,
                      },
                    ]
                  : []),
              ]}
            />
          ) : undefined
        }
      />

      {activeTab === 'companies' ? (
        <CompaniesPage embedded />
      ) : activeTab === 'outreach' ? (
        <div className="space-y-5">
          {/* Outreach Pipeline Stage KPI Strip */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="grid grid-cols-2 divide-y divide-[var(--border)] sm:grid-cols-6 sm:divide-y-0 sm:divide-x">
              {OUTREACH_STAGES.map((stage) => {
                const count = (outreachQuery.data?.items ?? []).filter(
                  (i) => i.stage === stage,
                ).length;
                return (
                  <button
                    key={stage}
                    type="button"
                    onClick={() =>
                      setOutreachStageFilter((prev) => (prev === stage ? 'all' : stage))
                    }
                    className={`p-3.5 text-left transition-colors hover:bg-[var(--surface-muted)]/60 ${
                      outreachStageFilter === stage ? 'bg-[var(--accent-surface)]/30' : ''
                    }`}
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">
                      {stage.replace(/_/g, ' ')}
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--foreground)]">
                      {count}
                    </p>
                  </button>
                );
              })}
            </div>
          </SurfaceCard>

          <SurfaceCard padding="sm">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
              <div className="md:col-span-8">
                <Input
                  label="Search Outreach Leads"
                  value={outreachSearch}
                  onChange={(e) => setOutreachSearch(e.target.value)}
                  placeholder="Company, HR contact, target role, or sector..."
                />
              </div>
              <div className="md:col-span-4">
                <Select
                  label="Pipeline Stage"
                  value={outreachStageFilter}
                  onChange={(e) =>
                    setOutreachStageFilter(e.target.value as 'all' | OutreachStage)
                  }
                  options={[
                    { value: 'all', label: 'All Stages' },
                    ...OUTREACH_STAGES.map((s) => ({
                      value: s,
                      label: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
                    })),
                  ]}
                />
              </div>
            </div>
          </SurfaceCard>

          {outreachQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Skeleton className="h-44" />
              <Skeleton className="h-44" />
            </div>
          ) : outreachQuery.isError ? (
            <ErrorState
              message={
                outreachQuery.error instanceof Error
                  ? outreachQuery.error.message
                  : 'Unable to load corporate outreach leads'
              }
              onRetry={() => void outreachQuery.refetch()}
            />
          ) : filteredOutreach.length === 0 ? (
            <EmptyState
              title="No corporate outreach leads match"
              description="Log a prospective employer or reset your stage filters to view campus recruiting leads."
              actionLabel={can('outreach:manage') ? 'Log Company Outreach' : undefined}
              onAction={can('outreach:manage') ? openCreateOutreachModal : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredOutreach.map((lead, idx) => (
                <SurfaceCard
                  key={lead.id}
                  tilt
                  staggerMs={Math.min(idx * 45, 320)}
                  className="flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-[var(--foreground)]">
                            {lead.companyName}
                          </h2>
                          {lead.isSyntheticEstimate && (
                            <span className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--muted-foreground)]">
                              Synthetic Estimate
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          {lead.industry} · Owner: {lead.assignedOfficerName}
                        </p>
                      </div>
                      <Badge
                        tone={
                          lead.stage === 'onboarded' || lead.stage === 'drive_scheduled'
                            ? 'success'
                            : lead.stage === 'jd_received'
                              ? 'info'
                              : lead.stage === 'deferred'
                                ? 'neutral'
                                : 'warning'
                        }
                        label={lead.stage.replace(/_/g, ' ')}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-[var(--border)] py-2 text-xs text-[var(--muted-foreground)]">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--foreground)]">
                        <PhoneCall className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                        {lead.hrContactName}
                      </span>
                      {lead.hrEmail && <span className="font-mono">{lead.hrEmail}</span>}
                      {lead.expectedCtcMinInr !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                            {formatLpa(lead.expectedCtcMinInr)}
                            {lead.expectedCtcMaxInr && lead.expectedCtcMaxInr > lead.expectedCtcMinInr
                              ? `–${formatLpa(lead.expectedCtcMaxInr)}`
                              : ''}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {lead.targetRoles.map((role) => (
                        <Chip key={role} label={role} />
                      ))}
                    </div>

                    <p className="text-xs text-[var(--muted-foreground)]">{lead.notes}</p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                    <span className="font-mono text-xs text-[var(--muted-foreground)]">
                      {lead.nextFollowUpDate
                        ? `Next follow-up: ${lead.nextFollowUpDate}`
                        : 'No pending follow-up'}
                    </span>
                    <div className="flex items-center gap-2">
                      {can('outreach:manage') && (
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => openEditOutreachModal(lead)}
                        >
                          Edit
                        </Button>
                      )}
                      {lead.driveId ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => setDossierDriveId(lead.driveId)}
                        >
                          View Drive
                        </Button>
                      ) : (
                        can('outreach:manage') && (
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<Rocket className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => openConvertOutreachModal(lead)}
                          >
                            Launch Drive
                          </Button>
                        )
                      )}
                    </div>
                  </div>
                </SurfaceCard>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
      {studentBlockedByLedger && (
        <Alert
          tone="error"
          title={`Campus Drive Applications Blocked (${openDiscrepancyCount} Unresolved College Ledger Mismatch)`}
          description="Your dossier academics differ from official KLE Tech records. Applications cannot proceed until mismatches are reconciled in My Dossier."
          action={
            <Button size="sm" variant="primary" onClick={() => navigate('/profile')}>
              Resolve in My Dossier
            </Button>
          }
        />
      )}
      {/* Student Direct Company Invitations */}
      {user?.role === 'student' && (invitesQuery.data?.items ?? []).length > 0 && (
        <SurfaceCard className="space-y-3 border-[var(--primary)]/40 bg-[var(--accent-surface)]/25">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MailCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Direct Recruiter &amp; Placement Invitations
              </h2>
            </div>
            <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
              {(invitesQuery.data?.items ?? []).filter((i) => i.status === 'pending').length} pending
            </span>
          </div>
          <div className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
            {(invitesQuery.data?.items ?? []).map((inv) => {
              const matchedDrive = (drivesQuery.data?.items ?? []).find((d) => d.id === inv.driveId);
              const alreadyApplied = appliedDriveIds.has(inv.driveId);
              return (
                <div
                  key={inv.id}
                  className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-semibold text-[var(--foreground)]">
                      {inv.companyName} —{' '}
                      {inv.driveRoleTitle === 'UNPUBLISHED'
                        ? 'Role title unpublished'
                        : inv.driveRoleTitle}{' '}
                      <span className="font-mono text-xs font-medium text-[var(--primary)]">
                        (
                        {inv.drivePackageMax > 0
                          ? `Up to ${formatLpa(inv.drivePackageMax)}`
                          : 'Stipend / Unpublished'}
                        )
                      </span>
                    </p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      From {inv.recruiterName} · &ldquo;{inv.message}&rdquo;
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {inv.status === 'pending' ? (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={studentBlockedByLedger}
                          disabledReason={
                            studentBlockedByLedger
                              ? 'Applications blocked: resolve college ledger discrepancies in My Dossier first'
                              : undefined
                          }
                          isLoading={respondInviteMutation.isPending}
                          onClick={async () => {
                            await respondInviteMutation.mutateAsync({
                              id: inv.id,
                              status: 'accepted',
                            });
                            if (matchedDrive && !alreadyApplied) {
                              setApplyError(null);
                              setApplyDrive(matchedDrive);
                            }
                          }}
                        >
                          Accept &amp; Apply
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          isLoading={respondInviteMutation.isPending}
                          onClick={() =>
                            respondInviteMutation.mutate({ id: inv.id, status: 'declined' })
                          }
                        >
                          Decline
                        </Button>
                      </>
                    ) : (
                      <span className="font-mono text-xs font-medium capitalize text-[var(--muted-foreground)]">
                        {inv.status}
                        {inv.status === 'accepted' && matchedDrive && !alreadyApplied && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="ml-3"
                            onClick={() => {
                              setApplyError(null);
                              setApplyDrive(matchedDrive);
                            }}
                          >
                            Apply Now
                          </Button>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </SurfaceCard>
      )}

      {/* Structured Filter Bar */}
      <SurfaceCard staggerMs={60} className="space-y-4">
        <HubTabBar
          ariaLabel="Placement drive cycle"
          size="sm"
          activeId={cycleFilter}
          onChange={setCycleFilter}
          tabs={[
            { id: 'batch2027', label: 'Batch 2027 Open Cycle' },
            { id: 'historical', label: 'Historical Archive (2019–2026)' },
            { id: 'all', label: 'All Drives' },
          ]}
          rightSlot={
            <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
              {cycleFilter === 'batch2027'
                ? 'Active & Batch 2027 campus drives'
                : cycleFilter === 'historical'
                  ? 'Closed campus drives from 2019–2026'
                  : 'Complete campus recruitment archive'}
            </span>
          }
        />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <Input
              label="Search Roles & Skills"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Company, role title, city, or skill..."
            />
          </div>
          <div className="md:col-span-2">
            <Select
              label="Industry"
              value={industryFilter}
              onChange={(e) => setIndustryFilter(e.target.value)}
              options={industryOptions}
            />
          </div>
          <div className="md:col-span-2">
            <Select
              label="Department"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              options={departmentOptions}
            />
          </div>
          <div className="md:col-span-2">
            <Select
              label="Compensation Tier"
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Tiers' },
                { value: 'standard', label: 'Standard' },
                { value: 'dream', label: 'Dream' },
                { value: 'super_dream', label: 'Super-Dream' },
              ]}
            />
          </div>
          <div className="md:col-span-2">
            <Select
              label="Work Mode"
              value={workModeFilter}
              onChange={(e) => setWorkModeFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Modes' },
                { value: 'hybrid', label: 'Hybrid' },
                { value: 'onsite', label: 'Onsite' },
                { value: 'remote', label: 'Remote' },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
          <span aria-live="polite" className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            Showing {filteredDrives.length} of {drivesQuery.data?.items.length ?? 0} drives
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <Switch
              label="Saved drives only"
              checked={savedOnly}
              onChange={setSavedOnly}
            />
            {user?.role === 'student' && (
              <Switch
                label="Eligible roles only"
                checked={eligibleOnly}
                onChange={setEligibleOnly}
              />
            )}
            {(search ||
              workModeFilter !== 'all' ||
              industryFilter !== 'all' ||
              departmentFilter !== 'all' ||
              tierFilter !== 'all' ||
              eligibleOnly ||
              savedOnly ||
              cycleFilter !== 'batch2027') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setCycleFilter('batch2027');
                  setSearch('');
                  setWorkModeFilter('all');
                  setIndustryFilter('all');
                  setDepartmentFilter('all');
                  setTierFilter('all');
                  setEligibleOnly(false);
                  setSavedOnly(false);
                  const next = new URLSearchParams(searchParams);
                  for (const key of [
                    'search',
                    'cycle',
                    'eligible',
                    'saved',
                    'tier',
                    'department',
                  ]) {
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

      {drivesQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      ) : drivesQuery.isError ? (
        <ErrorState
          message={drivesQuery.error instanceof Error ? drivesQuery.error.message : 'Unable to load drives'}
          onRetry={() => void drivesQuery.refetch()}
        />
      ) : filteredDrives.length === 0 ? (
        <EmptyState
          title="No placement drives match your filters"
          description="Clear search terms or switch the cycle filter to browse historical or active drives."
          actionLabel="Reset Filters"
          onAction={() => {
            setCycleFilter('batch2027');
            setSearch('');
            setWorkModeFilter('all');
            setIndustryFilter('all');
            setDepartmentFilter('all');
            setTierFilter('all');
            setEligibleOnly(false);
            setSavedOnly(false);
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredDrives.map((drive, idx) => {
            const alreadyApplied = appliedDriveIds.has(drive.id);
            const evaluation = drive.studentEvaluation;
            const isEligible = evaluation ? evaluation.eligible : true;
            const policyCheck = drive.policyCheck ?? null;
            const policyBlocked = Boolean(policyCheck && !policyCheck.allowed);

            let disabledReason: string | undefined;
            if (user?.role !== 'student') {
              disabledReason = 'Sign in with a student account to submit an application';
            } else if (alreadyApplied) {
              disabledReason = 'You already have an active application for this drive';
            } else if (studentBlockedByLedger) {
              disabledReason =
                'Applications blocked: resolve college ledger discrepancies in My Dossier first';
            } else if (!isEligible && evaluation?.failedRules[0]) {
              disabledReason = evaluation.failedRules[0];
            } else if (policyBlocked && policyCheck?.reasons[0]) {
              disabledReason = policyCheck.reasons[0];
            }

            const canEditThisDrive =
              can('drive:write') &&
              (user?.role !== 'recruiter' ||
                drive.companyName.toLowerCase() === (user.companyName ?? '').toLowerCase());

            return (
              <SurfaceCard
                key={drive.id}
                tilt
                staggerMs={Math.min(idx * 50, 350)}
                className="flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  {/* Row 1: Employer metadata + Tier + Status */}
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs text-[var(--muted-foreground)] truncate">
                      <span className="font-semibold text-[var(--foreground)]">{drive.companyName}</span>
                      {drive.industry ? ` · ${drive.industry}` : ''} ·{' '}
                      <span className="capitalize">{drive.workMode}</span>
                    </p>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {drive.isSyntheticEstimate && (
                        <span className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--muted-foreground)]">
                          Synthetic Estimate
                        </span>
                      )}
                      {drive.compensationTier && (
                        <button
                          type="button"
                          title="Filter drives by this compensation tier"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTierFilter((prev) =>
                              prev === drive.compensationTier ? 'all' : drive.compensationTier!,
                            );
                          }}
                          className="cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
                        >
                          <CompensationTierBadge tier={drive.compensationTier} />
                        </button>
                      )}
                      <Badge
                        tone={
                          drive.status === 'closing_soon'
                            ? 'warning'
                            : drive.status === 'closed' || drive.status === 'archived'
                              ? 'neutral'
                              : 'success'
                        }
                        label={
                          drive.status === 'closing_soon'
                            ? 'Closing Soon'
                            : drive.status.charAt(0).toUpperCase() + drive.status.slice(1)
                        }
                      />
                    </div>
                  </div>

                  {/* Row 2: Role Title */}
                  <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
                    {drive.roleTitle === 'UNPUBLISHED' ? 'Role title unpublished' : drive.roleTitle}
                  </h2>

                  {/* Row 3: Unboxed Hairline Spec Strip (INR + CGPA + City + Match) */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-[var(--border)] py-2 text-xs text-[var(--muted-foreground)]">
                    <span className="font-mono tabular-nums font-semibold text-[var(--foreground)]">
                      {formatDriveCompensation(drive)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {drive.minCgpa > 0
                        ? `Min ${drive.minCgpa.toFixed(2)} CGPA`
                        : 'CGPA Cutoff: Unpublished'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {drive.location === 'UNPUBLISHED' ? 'Location unpublished' : drive.location}
                    </span>
                    {evaluation && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            evaluation.eligible
                              ? 'font-mono tabular-nums font-semibold text-[var(--primary)]'
                              : 'font-mono tabular-nums font-semibold text-[var(--error)]'
                          }
                        >
                          {evaluation.matchScore}% match ({evaluation.eligible ? 'Eligible' : 'Restricted'})
                        </span>
                      </>
                    )}
                  </div>

                  {/* Concise 2-line cohort / summary */}
                  <p className="text-xs text-[var(--muted-foreground)] line-clamp-2">
                    {drive.description}
                  </p>

                  {policyBlocked && policyCheck && !alreadyApplied && (
                    <p className="text-xs font-medium text-[var(--warning)]">
                      Policy lock: {policyCheck.reasons[0]}
                    </p>
                  )}
                </div>

                {/* Row 4: Deadline + Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                    Due {format(new Date(drive.deadline), 'dd MMM yyyy')}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {canEditThisDrive && (
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => openEditDriveModal(drive)}
                      >
                        Edit
                      </Button>
                    )}
                    {can('roster:signoff') && (
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => setHrRosterDriveId(drive.id)}
                      >
                        HR Roster
                      </Button>
                    )}
                    {can('application:read_all') && (
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<Users className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => navigate(`/applications?driveId=${drive.id}`)}
                      >
                        Applicants ({drive.applicationCount ?? 0})
                      </Button>
                    )}
                    <Button
                      variant={drive.isBookmarked ? 'secondary' : 'outline'}
                      size="sm"
                      aria-pressed={Boolean(drive.isBookmarked)}
                      isLoading={
                        bookmarkMutation.isPending &&
                        bookmarkMutation.variables?.driveId === drive.id
                      }
                      leftIcon={
                        <Bookmark
                          className={drive.isBookmarked ? 'h-3.5 w-3.5 fill-current' : 'h-3.5 w-3.5'}
                          aria-hidden="true"
                        />
                      }
                      onClick={() =>
                        bookmarkMutation.mutate({
                          driveId: drive.id,
                          nextBookmarked: !drive.isBookmarked,
                        })
                      }
                    >
                      {drive.isBookmarked ? 'Saved' : 'Save'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => setDossierDriveId(drive.id)}
                    >
                      View Dossier
                    </Button>
                    {user?.role === 'student' && (
                      <Button
                        variant={alreadyApplied ? 'outline' : 'primary'}
                        size="sm"
                        disabled={Boolean(disabledReason)}
                        disabledReason={disabledReason}
                        leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => {
                          setApplyError(null);
                          setApplyDrive(drive);
                        }}
                      >
                        {alreadyApplied ? 'Applied' : 'Apply'}
                      </Button>
                    )}
                  </div>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Rich Company & Job Dossier Drawer */}
      <SlideOverDrawer
        isOpen={dossierDriveId !== null}
        onClose={() => {
          setDossierDriveId(null);
          if (searchParams.has('driveId')) {
            const next = new URLSearchParams(searchParams);
            next.delete('driveId');
            setSearchParams(next, { replace: true });
          }
        }}
        title={
          dossierQuery.data
            ? `${dossierQuery.data.drive.companyName} — ${
                dossierQuery.data.drive.roleTitle === 'UNPUBLISHED'
                  ? 'Role title unpublished'
                  : dossierQuery.data.drive.roleTitle
              }`
            : 'Loading Drive Dossier...'
        }
        subtitle={
          dossierQuery.data?.company
            ? `${dossierQuery.data.company.industry} · ${dossierQuery.data.company.headquarters}`
            : undefined
        }
        footer={
          dossierQuery.data ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant={dossierQuery.data.drive.isBookmarked ? 'secondary' : 'outline'}
                size="sm"
                aria-pressed={Boolean(dossierQuery.data.drive.isBookmarked)}
                leftIcon={
                  <Bookmark
                    className={
                      dossierQuery.data.drive.isBookmarked
                        ? 'h-3.5 w-3.5 fill-current'
                        : 'h-3.5 w-3.5'
                    }
                    aria-hidden="true"
                  />
                }
                onClick={() =>
                  bookmarkMutation.mutate({
                    driveId: dossierQuery.data.drive.id,
                    nextBookmarked: !dossierQuery.data.drive.isBookmarked,
                  })
                }
              >
                {dossierQuery.data.drive.isBookmarked ? 'Saved Drive' : 'Save Drive'}
              </Button>
              {user?.role === 'student' && (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={
                    appliedDriveIds.has(dossierQuery.data.drive.id) ||
                    studentBlockedByLedger ||
                    dossierQuery.data.skillGap?.overallEligible === false ||
                    dossierQuery.data.drive.policyCheck?.allowed === false
                  }
                  disabledReason={
                    studentBlockedByLedger
                      ? 'Applications blocked: resolve college ledger discrepancies in My Dossier first'
                      : dossierQuery.data.skillGap?.overallEligible === false
                        ? dossierQuery.data.skillGap.failedRules[0]
                        : dossierQuery.data.drive.policyCheck?.allowed === false
                          ? dossierQuery.data.drive.policyCheck.reasons[0]
                          : undefined
                  }
                  onClick={() => {
                    setApplyError(null);
                    setApplyDrive(dossierQuery.data.drive);
                  }}
                >
                  {appliedDriveIds.has(dossierQuery.data.drive.id)
                    ? 'Already Applied'
                    : 'Apply to This Drive'}
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {dossierQuery.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-24" />
            <Skeleton className="h-44" />
          </div>
        ) : dossierQuery.isError || !dossierQuery.data ? (
          <ErrorState
            message={
              dossierQuery.error instanceof Error
                ? dossierQuery.error.message
                : 'Unable to load drive dossier'
            }
            onRetry={() => void dossierQuery.refetch()}
          />
        ) : (
          <Tabs
            key={dossierQuery.data.drive.id}
            defaultTabId="role"
            tabs={[
              {
                id: 'role',
                label: 'Role & CTC',
                content: (
                  <div className="space-y-4">
                    {dossierQuery.data.drive.policyCheck && !dossierQuery.data.drive.policyCheck.allowed && (
                      <Alert
                        tone="warning"
                        title="Campus Placement Policy Restriction"
                        description={dossierQuery.data.drive.policyCheck.reasons.join(' ')}
                      />
                    )}
                    {dossierQuery.data.company && (
                      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">
                              {dossierQuery.data.company.tier}
                            </span>
                            {dossierQuery.data.drive.compensationTier && (
                              <CompensationTierBadge
                                tier={dossierQuery.data.drive.compensationTier}
                              />
                            )}
                          </div>
                          {dossierQuery.data.company.website && (
                            <a
                              href={dossierQuery.data.company.website}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-medium text-[var(--primary)] hover:underline"
                            >
                              Company Site
                            </a>
                          )}
                        </div>
                        <p className="text-sm text-[var(--foreground)]">
                          {formatCleanCompanyOverview(
                            dossierQuery.data.company.overview,
                            dossierQuery.data.company,
                          )}
                        </p>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          <span className="font-semibold text-[var(--foreground)]">Culture:</span>{' '}
                          {dossierQuery.data.company.engineeringCulture}
                        </p>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          <span className="font-semibold text-[var(--foreground)]">Benefits:</span>{' '}
                          {dossierQuery.data.company.benefitsSummary}
                        </p>
                      </div>
                    )}

                    {dossierQuery.data.drive.ctcBreakdown && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                            Compensation &amp; INR CTC Breakdown
                          </h3>
                          <span className="font-mono text-xs font-semibold text-[var(--primary)]">
                            {formatDriveCompensation(dossierQuery.data.drive)}
                          </span>
                        </div>
                        <div className="rounded-[var(--radius-md)] border border-[var(--border)] divide-y divide-[var(--border)] text-sm">
                          <div className="flex justify-between px-3.5 py-2.5">
                            <span className="text-[var(--muted-foreground)]">Fixed Base Salary</span>
                            <span className="font-mono font-semibold tabular-nums">
                              {formatInr(dossierQuery.data.drive.ctcBreakdown.baseInr)}
                            </span>
                          </div>
                          <div className="flex justify-between px-3.5 py-2.5">
                            <span className="text-[var(--muted-foreground)]">Performance Variable</span>
                            <span className="font-mono tabular-nums">
                              {dossierQuery.data.drive.ctcBreakdown.variableInr > 0
                                ? formatInr(dossierQuery.data.drive.ctcBreakdown.variableInr)
                                : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between px-3.5 py-2.5">
                            <span className="text-[var(--muted-foreground)]">Joining Bonus</span>
                            <span className="font-mono tabular-nums">
                              {dossierQuery.data.drive.ctcBreakdown.joiningBonusInr > 0
                                ? formatInr(dossierQuery.data.drive.ctcBreakdown.joiningBonusInr)
                                : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between px-3.5 py-2.5">
                            <span className="text-[var(--muted-foreground)]">ESOP / RSU Grant</span>
                            <span className="font-mono tabular-nums">
                              {dossierQuery.data.drive.ctcBreakdown.equityOrEsopInr > 0
                                ? formatInr(dossierQuery.data.drive.ctcBreakdown.equityOrEsopInr)
                                : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between px-3.5 py-2.5">
                            <span className="text-[var(--muted-foreground)]">Relocation Assistance</span>
                            <span className="font-mono tabular-nums">
                              {dossierQuery.data.drive.ctcBreakdown.relocationInr > 0
                                ? formatInr(dossierQuery.data.drive.ctcBreakdown.relocationInr)
                                : '—'}
                            </span>
                          </div>
                        </div>
                        {dossierQuery.data.drive.ctcBreakdown.notes && (
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {dossierQuery.data.drive.ctcBreakdown.notes}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3.5 space-y-1.5 text-xs">
                      <p>
                        <span className="font-semibold text-[var(--foreground)]">Eligible Cohorts:</span>{' '}
                        <span className="text-[var(--muted-foreground)]">
                          {dossierQuery.data.drive.eligibleDepartments.length > 0
                            ? dossierQuery.data.drive.eligibleDepartments.join(', ')
                            : 'All B.E. Branches (Departments unpublished)'}
                        </span>
                      </p>
                      <p>
                        <span className="font-semibold text-[var(--foreground)]">Backlog Policy:</span>{' '}
                        <span className="text-[var(--muted-foreground)]">
                          {dossierQuery.data.drive.backlogPolicy}
                        </span>
                      </p>
                      <p>
                        <span className="font-semibold text-[var(--foreground)]">Service Bond:</span>{' '}
                        <span className="text-[var(--muted-foreground)]">
                          {dossierQuery.data.drive.bondDetails}
                        </span>
                      </p>
                    </div>
                  </div>
                ),
              },
              {
                id: 'skills',
                label: 'Eligibility & Skills',
                content: (
                  <div className="space-y-4">
                    {dossierQuery.data.skillGap ? (
                      <>
                        <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-[var(--foreground)]">
                              Role Readiness Match
                            </span>
                            <span className="font-mono text-lg font-bold tabular-nums text-[var(--primary)]">
                              {dossierQuery.data.skillGap.readinessPercent}%
                            </span>
                          </div>
                          <ProgressBar
                            label="Required Skills & Verified Proof Alignment"
                            value={dossierQuery.data.skillGap.readinessPercent}
                            max={100}
                          />
                        <div className="space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                            Eligibility Rules Breakdown
                          </h3>
                          <div className="rounded-[var(--radius-md)] border border-[var(--border)] divide-y divide-[var(--border)] text-xs bg-[var(--surface)]">
                            {[
                              {
                                label: 'Minimum CGPA Cutoff',
                                requirement:
                                  (dossierQuery.data.drive.eligibilityRules?.minCgpa ??
                                    dossierQuery.data.drive.minCgpa) > 0
                                    ? `>= ${(dossierQuery.data.drive.eligibilityRules?.minCgpa ?? dossierQuery.data.drive.minCgpa).toFixed(2)} CGPA`
                                    : 'Unpublished',
                                passed: dossierQuery.data.skillGap.cgpaEligible,
                                detail: `Delta ${dossierQuery.data.skillGap.cgpaDelta >= 0 ? '+' : ''}${dossierQuery.data.skillGap.cgpaDelta.toFixed(2)}`,
                              },
                              {
                                label: '10th Board Percentage Cutoff',
                                requirement: `>= ${(dossierQuery.data.drive.eligibilityRules?.minTenthPercent ?? 60).toFixed(1)}%`,
                                passed: dossierQuery.data.skillGap.tenthEligible,
                                detail: dossierQuery.data.skillGap.tenthEligible ? 'Met' : 'Below cutoff',
                              },
                              {
                                label: '12th / Diploma Cutoff',
                                requirement: `>= ${(dossierQuery.data.drive.eligibilityRules?.minTwelfthPercent ?? 60).toFixed(1)}%`,
                                passed: dossierQuery.data.skillGap.twelfthEligible,
                                detail: dossierQuery.data.skillGap.twelfthEligible ? 'Met' : 'Below cutoff',
                              },
                              {
                                label: 'Active Backlogs Cap',
                                requirement: `Max ${dossierQuery.data.drive.eligibilityRules?.maxBacklogs ?? 0} backlogs`,
                                passed: dossierQuery.data.skillGap.backlogsEligible,
                                detail: dossierQuery.data.drive.backlogPolicy,
                              },
                              {
                                label: 'Eligible Academic Cohort',
                                requirement:
                                  (
                                    dossierQuery.data.drive.eligibilityRules?.allowedDepartments ??
                                    dossierQuery.data.drive.eligibleDepartments
                                  ).length > 0
                                    ? (
                                        dossierQuery.data.drive.eligibilityRules?.allowedDepartments ??
                                        dossierQuery.data.drive.eligibleDepartments
                                      ).join(', ')
                                    : 'All B.E. Branches (Unpublished)',
                                passed: dossierQuery.data.skillGap.departmentEligible,
                                detail: dossierQuery.data.skillGap.departmentEligible ? 'Included' : 'Outside cohort',
                              },
                              {
                                label: 'Graduating Batch',
                                requirement: (
                                  dossierQuery.data.drive.eligibilityRules?.allowedGraduationYears ?? [2027]
                                ).join(', '),
                                passed: dossierQuery.data.skillGap.graduationYearEligible,
                                detail: dossierQuery.data.skillGap.graduationYearEligible ? 'Matched' : 'Batch mismatch',
                              },
                              {
                                label: 'Verified Portfolio Projects',
                                requirement: `Min ${dossierQuery.data.drive.eligibilityRules?.minVerifiedProjects ?? 0} verified`,
                                passed: dossierQuery.data.skillGap.verifiedProjectsEligible,
                                detail: `${dossierQuery.data.skillGap.verifiedProjectsCount} verified`,
                              },
                            ].map((rule) => (
                              <div key={rule.label} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                                <div className="flex items-start gap-2 min-w-0">
                                  {rule.passed ? (
                                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
                                  ) : (
                                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--error)]" aria-hidden="true" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="font-medium text-[var(--foreground)]">{rule.label}</p>
                                    <p className="text-[11px] text-[var(--muted-foreground)] truncate">
                                      {rule.requirement}
                                    </p>
                                  </div>
                                </div>
                                <span
                                  className={
                                    rule.passed
                                      ? 'shrink-0 font-mono font-medium text-[var(--success)] tabular-nums'
                                      : 'shrink-0 font-mono font-medium text-[var(--error)] tabular-nums'
                                  }
                                >
                                  {rule.detail}
                                </span>
                              </div>
                            ))}
                          </div>
                          {dossierQuery.data.skillGap.failedRules.length > 0 && (
                            <Alert
                              tone="error"
                              title="Eligibility Rules Not Met"
                              description={dossierQuery.data.skillGap.failedRules.join(' · ')}
                            />
                          )}
                        </div>
                        </div>

                        <div className="space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                            Core Required Skills
                          </h3>
                          <div className="flex flex-wrap gap-1.5">
                            {dossierQuery.data.skillGap.matchedRequiredSkills.map((s) => (
                              <Badge key={s} tone="success" label={`Matched: ${s}`} />
                            ))}
                            {dossierQuery.data.skillGap.missingRequiredSkills.map((s) => (
                              <Badge key={s} tone="error" label={`Gap: ${s}`} />
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                            Preferred Skills
                          </h3>
                          <div className="flex flex-wrap gap-1.5">
                            {dossierQuery.data.skillGap.matchedPreferredSkills.map((s) => (
                              <Badge key={s} tone="info" label={`Bonus: ${s}`} />
                            ))}
                            {dossierQuery.data.skillGap.missingPreferredSkills.map((s) => (
                              <Chip key={s} label={s} />
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                            Actionable Prep Steps
                          </h3>
                          <ul className="space-y-1.5 text-xs text-[var(--muted-foreground)] list-disc pl-4">
                            {dossierQuery.data.skillGap.recommendations.map((rec, i) => (
                              <li key={i}>{rec}</li>
                            ))}
                          </ul>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-3">
                        <Alert
                          tone="info"
                          title="Eligibility Rules Engine"
                          description="Personalized match scoring and rule checks are displayed when signed in as a student."
                        />
                        <div>
                          <p className="mb-1.5 text-xs font-semibold text-[var(--foreground)]">
                            Required Skills
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {dossierQuery.data.drive.requiredSkills.map((s) => (
                              <Chip key={s} label={s} />
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ),
              },
              {
                id: 'rounds',
                label: 'Interview Rounds',
                content: (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
                      <ClipboardList className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                      <span>
                        Official {dossierQuery.data.drive.selectionRounds.length}-stage evaluation plan
                      </span>
                    </div>
                    {dossierQuery.data.drive.selectionRounds.map((round) => (
                      <div
                        key={round.roundNumber}
                        className="rounded-[var(--radius-md)] border border-[var(--border)] p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[var(--foreground)]">
                            Round {round.roundNumber}: {round.title}
                          </p>
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--muted-foreground)]">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {round.durationMinutes} min
                          </span>
                        </div>
                        <p className="text-xs font-medium text-[var(--primary)]">{round.format}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {round.topics.map((topic) => (
                            <Chip key={topic} label={topic} />
                          ))}
                        </div>
                        {round.eliminationNote && (
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {round.eliminationNote}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ),
              },
              {
                id: 'alumni',
                label: 'Past & Alumni',
                content: (
                  <div className="space-y-5">
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        Past Campus Hiring History
                      </h3>
                      {dossierQuery.data.historicalHires.length === 0 ? (
                        <Text muted size="xs">No historical hiring records logged yet for this partner.</Text>
                      ) : (
                        <div className="rounded-[var(--radius-md)] border border-[var(--border)] divide-y divide-[var(--border)] text-xs">
                          {dossierQuery.data.historicalHires.map((h) => (
                            <div key={h.id} className="flex items-center justify-between px-3 py-2">
                              <div>
                                <p className="font-semibold text-[var(--foreground)]">
                                  Batch {h.academicYear} · {h.department}
                                </p>
                                <p className="text-[var(--muted-foreground)]">
                                  {h.minCgpaCutoff > 0
                                    ? `Cutoff ${h.minCgpaCutoff.toFixed(2)} CGPA`
                                    : 'CGPA Cutoff Unpublished'}
                                </p>
                              </div>
                              <div className="text-right font-mono tabular-nums">
                                <p className="font-semibold text-[var(--foreground)]">{h.hiresCount} hires</p>
                                <p className="text-[var(--muted-foreground)]">
                                  {h.avgCtcInr > 0 ? `Avg ${formatLpa(h.avgCtcInr)}` : 'CTC Unpublished'}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                        Alumni Interview Experiences
                      </h3>
                      {dossierQuery.data.interviewExperiences.length === 0 ? (
                        <Text muted size="xs">No alumni interview reports shared yet.</Text>
                      ) : (
                        dossierQuery.data.interviewExperiences.map((exp) => (
                          <div
                            key={exp.id}
                            className="rounded-[var(--radius-md)] border border-[var(--border)] p-3.5 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-[var(--foreground)]">
                                {exp.alumniName} (Batch {exp.graduationYear}) · {exp.outcome}
                              </p>
                              <Badge
                                tone={
                                  exp.difficulty === 'hard'
                                    ? 'error'
                                    : exp.difficulty === 'medium'
                                      ? 'warning'
                                      : 'success'
                                }
                                label={exp.difficulty}
                              />
                            </div>
                            <p className="text-xs text-[var(--muted-foreground)]">{exp.roundsSummary}</p>
                            <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--foreground)]">
                              {exp.questionsAsked.map((q, idx) => (
                                <li key={idx}>{q}</li>
                              ))}
                            </ul>
                            <p className="rounded bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs text-[var(--muted-foreground)]">
                              <span className="font-semibold text-[var(--foreground)]">Prep Tip:</span>{' '}
                              {exp.prepTips}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ),
              },
            ]}
          />
        )}
      </SlideOverDrawer>

      {/* Apply Modal */}
      <ModalDialog
        isOpen={applyDrive !== null}
        onClose={() => setApplyDrive(null)}
        title={applyDrive ? `Apply to ${applyDrive.companyName}` : 'Submit Application'}
        description={applyDrive ? applyDrive.roleTitle : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setApplyDrive(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={applyMutation.isPending}
              onClick={handleSubmitApplication}
            >
              Submit Application
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Textarea
            label="Statement of Interest"
            required
            value={coverNote}
            onChange={(e) => setCoverNote(e.target.value)}
            placeholder="Summarize relevant engineering projects, coursework, or internships..."
            error={applyError ?? undefined}
            hint="Your verified academic CGPA, skills, and portfolio URL will be attached automatically."
          />
        </div>
      </ModalDialog>

      {/* Publish / Edit Drive Modal */}
      <ModalDialog
        isOpen={createModalOpen}
        onClose={() => {
          setCreateModalOpen(false);
          setEditingDrive(null);
        }}
        title={
          editingDrive
            ? `Edit Drive — ${editingDrive.companyName}`
            : 'Publish Campus Placement Drive'
        }
        description="Configure INR compensation, academic cutoffs (CGPA, 10th, 12th), and drive lifecycle status."
        size="lg"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setCreateModalOpen(false);
                setEditingDrive(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={createDriveMutation.isPending || updateDriveMutation.isPending}
              onClick={handleSaveDrive}
            >
              {editingDrive ? 'Save Drive Updates' : 'Publish Drive'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Company Name"
            required
            disabled={Boolean(editingDrive) || user?.role === 'recruiter'}
            value={driveForm.companyName}
            onChange={(e) => setDriveForm((p) => ({ ...p, companyName: e.target.value }))}
            placeholder="Infosys Finacle"
          />
          <Input
            label="Role Title"
            required
            value={driveForm.roleTitle}
            onChange={(e) => setDriveForm((p) => ({ ...p, roleTitle: e.target.value }))}
            placeholder="Software Engineer — Core Banking"
          />
          <Input
            label="Location"
            required
            value={driveForm.location}
            onChange={(e) => setDriveForm((p) => ({ ...p, location: e.target.value }))}
            placeholder="Bengaluru, Karnataka"
          />
          <Select
            label="Work Mode"
            value={driveForm.workMode}
            onChange={(e) => setDriveForm((p) => ({ ...p, workMode: e.target.value as WorkMode }))}
            options={[
              { value: 'hybrid', label: 'Hybrid' },
              { value: 'onsite', label: 'Onsite' },
              { value: 'remote', label: 'Remote' },
            ]}
          />
          {editingDrive && (
            <Select
              label="Drive Lifecycle Status"
              value={driveForm.status}
              onChange={(e) => setDriveForm((p) => ({ ...p, status: e.target.value as DriveStatus }))}
              options={DRIVE_STATUSES.map((st) => ({
                value: st,
                label: st.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
              }))}
            />
          )}
          <Input
            label="Min Annual CTC (INR)"
            type="number"
            required
            value={driveForm.packageMin}
            onChange={(e) => setDriveForm((p) => ({ ...p, packageMin: e.target.value }))}
          />
          <Input
            label="Max Annual CTC (INR)"
            type="number"
            required
            value={driveForm.packageMax}
            onChange={(e) => setDriveForm((p) => ({ ...p, packageMax: e.target.value }))}
          />
          <Input
            label="Minimum CGPA Cutoff"
            type="number"
            step="0.1"
            required
            value={driveForm.minCgpa}
            onChange={(e) => setDriveForm((p) => ({ ...p, minCgpa: e.target.value }))}
          />
          <Input
            label="10th Board Cutoff (%)"
            type="number"
            step="0.5"
            min="0"
            max="100"
            value={driveForm.minTenthPercent}
            onChange={(e) => setDriveForm((p) => ({ ...p, minTenthPercent: e.target.value }))}
          />
          <Input
            label="12th / Diploma Cutoff (%)"
            type="number"
            step="0.5"
            min="0"
            max="100"
            value={driveForm.minTwelfthPercent}
            onChange={(e) => setDriveForm((p) => ({ ...p, minTwelfthPercent: e.target.value }))}
          />
          <Input
            label="Max Allowed Active Backlogs"
            type="number"
            min="0"
            value={driveForm.maxBacklogs}
            onChange={(e) => setDriveForm((p) => ({ ...p, maxBacklogs: e.target.value }))}
          />
          <Input
            label="Min Verified Projects Required"
            type="number"
            min="0"
            value={driveForm.minVerifiedProjects}
            onChange={(e) => setDriveForm((p) => ({ ...p, minVerifiedProjects: e.target.value }))}
          />
          <Input
            label="Application Deadline"
            type="date"
            required
            value={driveForm.deadline}
            onChange={(e) => setDriveForm((p) => ({ ...p, deadline: e.target.value }))}
          />
          <Input
            label="Required Skills (comma-separated)"
            value={driveForm.requiredSkills}
            onChange={(e) => setDriveForm((p) => ({ ...p, requiredSkills: e.target.value }))}
          />
          <Input
            label="Preferred Skills (comma-separated)"
            value={driveForm.preferredSkills}
            onChange={(e) => setDriveForm((p) => ({ ...p, preferredSkills: e.target.value }))}
          />
          <div className="sm:col-span-2">
            <Input
              label="Eligible Departments (comma-separated, leave blank if open to all)"
              value={driveForm.departments}
              onChange={(e) => setDriveForm((p) => ({ ...p, departments: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Role Description"
              required
              value={driveForm.description}
              onChange={(e) => setDriveForm((p) => ({ ...p, description: e.target.value }))}
              error={driveFormError ?? undefined}
            />
          </div>
        </div>
      </ModalDialog>

      <DriveHrRosterModal
        driveId={hrRosterDriveId}
        onClose={() => setHrRosterDriveId(null)}
      />

      {/* Log / Edit Corporate Outreach Lead Modal */}
      <ModalDialog
        isOpen={outreachModalOpen}
        onClose={() => {
          setOutreachModalOpen(false);
          setEditingOutreach(null);
        }}
        title={
          editingOutreach
            ? `Update Outreach — ${editingOutreach.companyName}`
            : 'Log Corporate Outreach Lead'
        }
        description="Track campus employer outreach, HR contacts, target roles, expected CTC, and next follow-up."
        size="lg"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setOutreachModalOpen(false);
                setEditingOutreach(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={saveOutreachMutation.isPending}
              onClick={handleSaveOutreach}
            >
              {editingOutreach ? 'Save Lead Updates' : 'Log Outreach'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Company Name"
            required
            value={outreachForm.companyName}
            onChange={(e) => setOutreachForm((p) => ({ ...p, companyName: e.target.value }))}
            placeholder="KPIT Technologies"
          />
          <Input
            label="Industry Sector"
            required
            value={outreachForm.industry}
            onChange={(e) => setOutreachForm((p) => ({ ...p, industry: e.target.value }))}
            placeholder="Automotive Software & Embedded"
          />
          <Input
            label="HR Contact Name"
            required
            value={outreachForm.hrContactName}
            onChange={(e) => setOutreachForm((p) => ({ ...p, hrContactName: e.target.value }))}
            placeholder="Siddharth Kulkarni"
          />
          <Select
            label="Outreach Stage"
            value={outreachForm.stage}
            onChange={(e) =>
              setOutreachForm((p) => ({ ...p, stage: e.target.value as OutreachStage }))
            }
            options={OUTREACH_STAGES.map((s) => ({
              value: s,
              label: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            }))}
          />
          <Input
            label="HR Email (Optional)"
            type="email"
            value={outreachForm.hrEmail}
            onChange={(e) => setOutreachForm((p) => ({ ...p, hrEmail: e.target.value }))}
            placeholder="campus@company.com"
          />
          <Input
            label="HR Phone (Optional)"
            value={outreachForm.hrPhone}
            onChange={(e) => setOutreachForm((p) => ({ ...p, hrPhone: e.target.value }))}
            placeholder="+91 98450 11223"
          />
          <Input
            label="Expected Min CTC (INR)"
            type="number"
            value={outreachForm.expectedCtcMinInr}
            onChange={(e) => setOutreachForm((p) => ({ ...p, expectedCtcMinInr: e.target.value }))}
          />
          <Input
            label="Expected Max CTC (INR)"
            type="number"
            value={outreachForm.expectedCtcMaxInr}
            onChange={(e) => setOutreachForm((p) => ({ ...p, expectedCtcMaxInr: e.target.value }))}
          />
          <Input
            label="Target Roles (comma-separated)"
            required
            value={outreachForm.targetRoles}
            onChange={(e) => setOutreachForm((p) => ({ ...p, targetRoles: e.target.value }))}
          />
          <Input
            label="Next Follow-Up Date"
            type="date"
            value={outreachForm.nextFollowUpDate}
            onChange={(e) => setOutreachForm((p) => ({ ...p, nextFollowUpDate: e.target.value }))}
          />
          <div className="sm:col-span-2">
            <Textarea
              label="Outreach Discussion Notes"
              required
              value={outreachForm.notes}
              onChange={(e) => setOutreachForm((p) => ({ ...p, notes: e.target.value }))}
              error={outreachError ?? undefined}
              placeholder="Summarize JD requirements, tentative visit window, and campus slot preference..."
            />
          </div>
        </div>
      </ModalDialog>

      {/* Convert Outreach Lead to Live Campus Drive Modal */}
      <ModalDialog
        isOpen={convertTarget !== null}
        onClose={() => setConvertTarget(null)}
        title={
          convertTarget
            ? `Launch Campus Drive — ${convertTarget.companyName}`
            : 'Launch Campus Drive'
        }
        description="Convert this confirmed corporate outreach lead into an active KLE Tech placement drive and partner company record."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setConvertTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={convertOutreachMutation.isPending}
              leftIcon={<Rocket className="h-4 w-4" aria-hidden="true" />}
              onClick={handleConvertOutreach}
            >
              Launch Live Drive
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Role Title"
            required
            value={convertForm.roleTitle}
            onChange={(e) => setConvertForm((p) => ({ ...p, roleTitle: e.target.value }))}
          />
          <Input
            label="Location"
            required
            value={convertForm.location}
            onChange={(e) => setConvertForm((p) => ({ ...p, location: e.target.value }))}
          />
          <Select
            label="Work Mode"
            value={convertForm.workMode}
            onChange={(e) => setConvertForm((p) => ({ ...p, workMode: e.target.value as WorkMode }))}
            options={[
              { value: 'hybrid', label: 'Hybrid' },
              { value: 'onsite', label: 'Onsite' },
              { value: 'remote', label: 'Remote' },
            ]}
          />
          <Input
            label="Application Deadline"
            type="date"
            required
            value={convertForm.deadline}
            onChange={(e) => setConvertForm((p) => ({ ...p, deadline: e.target.value }))}
          />
          <Input
            label="Min Annual CTC (INR)"
            type="number"
            required
            value={convertForm.packageMin}
            onChange={(e) => setConvertForm((p) => ({ ...p, packageMin: e.target.value }))}
          />
          <Input
            label="Max Annual CTC (INR)"
            type="number"
            required
            value={convertForm.packageMax}
            onChange={(e) => setConvertForm((p) => ({ ...p, packageMax: e.target.value }))}
          />
          <Input
            label="Min CGPA Cutoff"
            type="number"
            step="0.1"
            value={convertForm.minCgpa}
            onChange={(e) => setConvertForm((p) => ({ ...p, minCgpa: e.target.value }))}
          />
          <Input
            label="Eligible Departments (comma-separated)"
            value={convertForm.eligibleDepartments}
            onChange={(e) => setConvertForm((p) => ({ ...p, eligibleDepartments: e.target.value }))}
          />
          <div className="sm:col-span-2">
            <Input
              label="Required Skills (comma-separated)"
              value={convertForm.requiredSkills}
              onChange={(e) => setConvertForm((p) => ({ ...p, requiredSkills: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Drive Description"
              required
              value={convertForm.description}
              onChange={(e) => setConvertForm((p) => ({ ...p, description: e.target.value }))}
              error={convertError ?? undefined}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
