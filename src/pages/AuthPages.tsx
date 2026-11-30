import { useQuery } from '@tanstack/react-query';
import { KeyRound, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CAMPUS_DEPARTMENTS,
  loginRequestSchema,
  registerRequestSchema,
  type UserRole,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import { usePlatform } from '../contexts/PlatformContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import { isFirebaseConfigured } from '../lib/firebase.ts';
import { parseStudentUsn } from '../lib/usn.ts';
import { ROLE_LABELS, UserRoleBadge, useToast } from '../components/composites/index.ts';
import {
  Alert,
  Button,
  Divider,
  Heading,
  Input,
  PlacifyLogo,
  Select,
  Text,
} from '../components/primitives/index.ts';
import { AuthLoginTemplate, AuthRegisterTemplate } from '../components/templates/index.ts';

type DirectoryCategory = 'all' | 'student' | 'recruiter' | 'staff_admin';

interface CampusAccountPreset {
  label: string;
  role: UserRole;
  category: Exclude<DirectoryCategory, 'all'>;
  roleLabel: string;
  scopeSummary: string;
  showcaseHighlight: string;
  email: string;
  password: string;
}

const DIRECTORY_FILTERS: ReadonlyArray<{ id: DirectoryCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'student', label: 'Students' },
  { id: 'recruiter', label: 'Recruiters' },
  { id: 'staff_admin', label: 'Officers & Admin' },
];

const CAMPUS_ACCOUNT_PRESETS: readonly CampusAccountPreset[] = [
  {
    label: 'Aarav Deshmukh',
    role: 'student',
    category: 'student',
    roleLabel: 'Student · SYN27CSE001 (CSE)',
    scopeSummary: 'CSE · Batch 2027 · 8.85 CGPA · 0 Backlogs',
    showcaseHighlight:
      'Active Infosys SP Round 2 interview, released feedback tags, 4-phase prep roadmap & verified CTIE dossier.',
    email: 'aarav.deshmukh@demo.placify.local',
    password: 'Student@2027',
  },
  {
    label: 'Meera Kulkarni',
    role: 'student',
    category: 'student',
    roleLabel: 'Student · SYN27ECE002 (ECE)',
    scopeSummary: 'ECE · Batch 2027 · 8.42 CGPA · 0 Backlogs',
    showcaseHighlight:
      'Shortlisted for Texas Instruments Layout Intern, verified VLSI project & active Embedded Systems roadmap.',
    email: 'meera.kulkarni@demo.placify.local',
    password: 'Student@2027',
  },
  {
    label: 'Rohan Joshi',
    role: 'student',
    category: 'student',
    roleLabel: 'Student · SYN27MEC003 (Mech · 1 Backlog)',
    scopeSummary: 'Mechanical · Batch 2027 · 7.55 CGPA · 1 Backlog',
    showcaseHighlight:
      'Demonstrates backlog eligibility gating, open ERP ledger discrepancy & Mechanical prep roadmap.',
    email: 'rohan.joshi@demo.placify.local',
    password: 'Student@2027',
  },
  {
    label: 'Neha Sharma',
    role: 'recruiter',
    category: 'recruiter',
    roleLabel: 'Recruiter · Infosys',
    scopeSummary: 'Company Scope: Infosys (3.6 / 7.0 / 11.0 LPA drives)',
    showcaseHighlight:
      'Screen opted-in talent, manage Round 2 SP interviews, scorecards, direct invites & hiring funnel.',
    email: 'neha.sharma@demo.placify.local',
    password: 'Infosys@2027',
  },
  {
    label: 'Vikram Nair',
    role: 'recruiter',
    category: 'recruiter',
    roleLabel: 'Recruiter · Texas Instruments',
    scopeSummary: 'Company Scope: Texas Instruments (Analog & Layout)',
    showcaseHighlight:
      'Review shortlisted ECE/EEE interns, schedule panels, release rubric feedback & inspect company analytics.',
    email: 'vikram.nair@demo.placify.local',
    password: 'Texas@2027',
  },
  {
    label: 'Kavita Hegde',
    role: 'staff',
    category: 'staff_admin',
    roleLabel: 'Training & Placement Officer',
    scopeSummary: 'All B.E. Departments · Campus Outreach & Roster Sign-Off',
    showcaseHighlight:
      'Corporate outreach CRM, ERP ledger sync, milestone proof queue, HR shortlist lock & cohort readiness.',
    email: 'kavita.hegde@demo.placify.local',
    password: 'Officer@2027',
  },
  {
    label: 'Prof. Suresh Kamath',
    role: 'staff',
    category: 'staff_admin',
    roleLabel: 'Faculty Placement Officer (CSE)',
    scopeSummary: 'Scoped Dept: CSE · Portfolio & Ledger Verifier',
    showcaseHighlight:
      'Department-scoped verification desk for CSE resumes, CTIE/VIKAS proofs, discrepancies & readiness.',
    email: 'suresh.kamath@demo.placify.local',
    password: 'Coordinator@2027',
  },
  {
    label: 'Dr. Pramod Bhat',
    role: 'staff',
    category: 'staff_admin',
    roleLabel: 'Placement Coordinator · Campus Operations',
    scopeSummary: 'All Departments · SAP Outreach & Technical Track Verifier',
    showcaseHighlight:
      'Monitor SAP outreach, review cross-branch milestone proofs & coordinate cohort verification queues.',
    email: 'pramod.bhat@demo.placify.local',
    password: 'Faculty@2027',
  },
  {
    label: 'Dr. Arvind Deshpande',
    role: 'admin',
    category: 'staff_admin',
    roleLabel: 'Placement Officer · Admin',
    scopeSummary: 'University-Wide Governance · Policy, Approvals & Studio',
    showcaseHighlight:
      'Approve pending staff/recruiters, configure Dream tiers & waivers, triage UX feedback & audit logs.',
    email: 'arvind.deshpande@demo.placify.local',
    password: 'Admin@2027',
  },
];

export function LoginPage() {
  const { user, loginWithPassword, signInWithGoogle, logout, isSubmitting, error, clearError } =
    useAuth();
  const navigate = useNavigate();
  const { announce } = useLiveAnnouncer();
  const authCardRef = useRef<HTMLDivElement | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState(false);
  const [directoryCategory, setDirectoryCategory] = useState<DirectoryCategory>('all');
  const [showDemoCredentials, setShowDemoCredentials] = useState(false);
  const [signingInEmail, setSigningInEmail] = useState<string | null>(null);

  const healthQuery = useQuery({
    queryKey: ['health-auth'],
    queryFn: () =>
      apiRequest<{
        auth?: { localPasswordEnabled?: boolean; googleSignInConfigured?: boolean };
      }>('/api/health'),
    staleTime: 60_000,
    retry: false,
  });

  const parsedLoginUsn = parseStudentUsn(email);
  const googleSignInAvailable =
    isFirebaseConfigured && (healthQuery.data?.auth?.googleSignInConfigured ?? true);

  const handlePasswordSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setValidationError(null);
    clearError();

    const parsed = loginRequestSchema.safeParse({
      email: email.trim(),
      password,
    });
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ?? 'Enter a valid synthetic USN or email and password',
      );
      return;
    }

    const ok = await loginWithPassword(email.trim(), password);
    if (ok) {
      navigate('/');
    }
  };

  const handleGoogleLogin = async (): Promise<void> => {
    setValidationError(null);
    const ok = await signInWithGoogle();
    if (ok) {
      navigate('/');
    }
  };

  const handleFillPreset = (preset: CampusAccountPreset): void => {
    clearError();
    setValidationError(null);
    setEmail(preset.email);
    setPassword(preset.password);
    announce(`Filled credentials for ${preset.label}. Submit Sign In to authenticate.`);
    if (typeof authCardRef.current?.scrollIntoView === 'function') {
      authCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleInstantLogin = async (preset: CampusAccountPreset): Promise<void> => {
    clearError();
    setValidationError(null);
    setEmail(preset.email);
    setPassword(preset.password);
    setSigningInEmail(preset.email);
    try {
      const ok = await loginWithPassword(preset.email, preset.password);
      if (ok) {
        announce(`Signed in as ${preset.label}. Redirecting to workspace.`);
        navigate('/');
      }
    } finally {
      setSigningInEmail(null);
    }
  };

  const filteredPresets =
    directoryCategory === 'all'
      ? CAMPUS_ACCOUNT_PRESETS
      : CAMPUS_ACCOUNT_PRESETS.filter((p) => p.category === directoryCategory);

  const activeError = validationError ?? error;

  return (
    <AuthLoginTemplate
      heroImage={
        <div className="flex h-full flex-col justify-between gap-4">
          <div className="space-y-3.5">
            {!bannerError ? (
              <div className="overflow-hidden rounded-[18px] border border-[var(--border-strong)] bg-[#040a18] shadow-[0_12px_28px_rgba(5,9,20,0.24)]">
                <img
                  src="/assets/aistudio/image_0b45e7f0.png"
                  alt="Placify — Plan, Verify, Get Placed"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setBannerError(true)}
                  className="aspect-[16/9] max-h-[245px] w-full object-contain bg-[#040a18]"
                />
              </div>
            ) : (
              <div className="flex h-[220px] w-full items-center justify-center rounded-[18px] border border-[var(--border-strong)] bg-[#040a18] p-6">
                <PlacifyLogo size="lg" campusEdition />
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
                KLE Technological University · Vidyanagar, Hubballi
              </p>
              <h2 className="font-display text-2xl xl:text-3xl font-bold tracking-tight text-[var(--foreground)]">
                Placify <span className="grad">Placement Command</span>
              </h2>
              <p className="text-sm leading-relaxed text-[var(--muted-foreground)] max-w-[58ch]">
                Grounded in verified 2019–2027 KLE Tech placement disclosures — uniting 84 campus drives, 3,740 tracked selections, NIRF UG-4 ₹7.00 LPA median benchmarks, and VIKAS readiness workflows.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass2)] p-3">
                <p className="font-mono text-base font-bold text-[var(--foreground)] tabular-nums">
                  ₹7.00L
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">NIRF Median CTC</p>
              </div>
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass2)] p-3">
                <p className="font-mono text-base font-bold text-[var(--foreground)] tabular-nums">
                  ₹46.38L
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">Peak Campus Offer</p>
              </div>
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass2)] p-3">
                <p className="font-mono text-base font-bold text-[var(--foreground)] tabular-nums">
                  84 Drives
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">48 Partner Firms</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted-foreground)]">
              <span>
                <strong className="font-semibold text-[var(--foreground)]">Eligibility &amp; VIKAS</strong> · 10-branch skill ladder
              </span>
              <span>
                <strong className="font-semibold text-[var(--foreground)]">Interview Desk</strong> · Rounds &amp; scorecards
              </span>
              <span>
                <strong className="font-semibold text-[var(--foreground)]">Verified Ledger</strong> · 2019–2027 audit trail
              </span>
            </div>
          </div>
        </div>
      }
      cardContent={
        <div ref={authCardRef} className="flex h-full flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="space-y-2.5">
              <PlacifyLogo size="md" campusEdition />
              <div>
                <Heading level={1}>
                  Sign in to <span className="grad">Placify</span>
                </Heading>
                <Text muted className="mt-1 text-sm">
                  Use your synthetic USN (e.g. SYN27CSE001) or @demo.placify.local credentials, or pick any curated role below.
                </Text>
              </div>
            </div>

            {user && (
              <Alert
                tone="info"
                title={`Active session: ${user.fullName} (${ROLE_LABELS[user.role]})`}
                description="Continue to your dashboard or sign out before logging into another account."
                action={
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="primary" onClick={() => navigate('/')}>
                      Open Dashboard
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void logout()}>
                      Sign Out
                    </Button>
                  </div>
                }
              />
            )}

            {activeError && (
              <Alert tone="error" title="Authentication failed" description={activeError} />
            )}

            <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-3.5" noValidate>
              <Input
                label="Synthetic USN or Email"
                type="text"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="SYN27CSE001 or aarav.deshmukh@demo.placify.local"
                hint={
                  parsedLoginUsn
                    ? `Resolved USN ${parsedLoginUsn.usn} · ${parsedLoginUsn.department ?? parsedLoginUsn.branchCode} · Batch ${parsedLoginUsn.graduationYear} (${parsedLoginUsn.email})`
                    : 'Accepts bare USN (SYN27CSE001) or @demo.placify.local officer/recruiter email.'
                }
              />
              <Input
                label="Password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your account password"
              />
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                isLoading={isSubmitting}
                leftIcon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
              >
                Sign In with Password
              </Button>
            </form>

            <Divider />

            <Button
              type="button"
              variant="outline"
              size="md"
              className="w-full"
              isLoading={isSubmitting}
              disabled={!googleSignInAvailable}
              disabledReason="Google Sign-In is disabled in local password-only mode"
              leftIcon={<LogIn className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleGoogleLogin()}
            >
              Continue with Google Sign-In
            </Button>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--muted-foreground)]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
              Per-User Password &amp; HMAC Session
            </span>
            <Link to="/register" className="font-semibold text-[var(--primary)] hover:underline">
              Create account
            </Link>
          </div>
        </div>
      }
      directorySection={
        <div className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2.5">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--foreground)]">
                  Directory Accounts (Click to Prefill Login Form)
                </p>
                <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                  {filteredPresets.length} accounts
                </span>
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                Launch an instant one-click role session or prefill credentials into the sign-in panel above.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Filter directory accounts by role"
                className="flex flex-wrap gap-1.5"
              >
                {DIRECTORY_FILTERS.map((filter) => {
                  const isSelected = directoryCategory === filter.id;
                  const count =
                    filter.id === 'all'
                      ? CAMPUS_ACCOUNT_PRESETS.length
                      : CAMPUS_ACCOUNT_PRESETS.filter((p) => p.category === filter.id).length;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setDirectoryCategory(filter.id)}
                      className={`rounded-[var(--radius-md)] border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[var(--primary)] bg-[var(--accent-surface)] text-[var(--primary)]'
                          : 'border-[var(--border)] bg-[var(--surface-muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {filter.label}{' '}
                      <span className="font-mono tabular-nums text-[10px] opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setShowDemoCredentials((prev) => !prev)}
                className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
              >
                {showDemoCredentials ? 'Hide credentials' : 'Show credentials'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filteredPresets.map((preset) => {
              const isCardBusy = signingInEmail === preset.email;
              return (
                <div
                  key={preset.email}
                  onClick={() => handleFillPreset(preset)}
                  className="flex flex-col justify-between gap-2.5 rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--surface-muted)] p-3.5 text-left transition-colors hover:border-[var(--primary)]/70 hover:bg-[var(--accent-surface)]/30 cursor-pointer"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--foreground)]">
                          {preset.label}
                        </p>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          {preset.roleLabel}
                        </p>
                      </div>
                      <UserRoleBadge role={preset.role} />
                    </div>
                    <p className="font-mono text-[10px] tabular-nums text-[var(--foreground)]/85">
                      {preset.scopeSummary}
                    </p>
                    <p className="text-[11px] leading-snug text-[var(--muted-foreground)]">
                      {preset.showcaseHighlight}
                    </p>
                    {showDemoCredentials && (
                      <p className="font-mono text-[10px] text-[var(--muted-foreground)] truncate">
                        {preset.email} · {preset.password}
                      </p>
                    )}
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      Click card to prefill
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      isLoading={isCardBusy}
                      disabled={isSubmitting && !isCardBusy}
                      leftIcon={<LogIn className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => void handleInstantLogin(preset)}
                    >
                      Sign In
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      }
    />
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { registerWithPassword, isSubmitting, error, clearError } = useAuth();
  const { config } = usePlatform();
  const { pushToast } = useToast();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('CSE');
  const [rollNumber, setRollNumber] = useState('');
  const [companyName, setCompanyName] = useState('Infosys');
  const [designation, setDesignation] = useState('Campus Talent Partner');
  const [role, setRole] = useState<UserRole>('student');
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<{
    email: string;
    roleLabel: string;
    message: string;
  } | null>(null);

  const detectedUsn = role === 'student' ? parseStudentUsn(email) : null;

  const handleIdentifierChange = (value: string) => {
    setEmail(value);
    if (role === 'student') {
      const parsed = parseStudentUsn(value);
      if (parsed) {
        setRollNumber(parsed.usn);
        if (parsed.department) {
          setDepartment(parsed.department);
        }
      }
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    clearError();
    setFormError(null);

    if (role === 'student' && !config.enableStudentSelfSignup) {
      setFormError(
        'Student self-signup is currently paused by the Placement Admin. Contact your department coordinator.',
      );
      return;
    }

    const parsed = registerRequestSchema.safeParse({
      fullName: fullName.trim(),
      email: email.trim(),
      password,
      department: department.trim(),
      role,
      rollNumber: role === 'student' ? rollNumber.trim() || undefined : undefined,
      companyName: role === 'recruiter' ? companyName.trim() || undefined : undefined,
      designation: role === 'recruiter' ? designation.trim() || undefined : undefined,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please review your registration details');
      return;
    }

    const result = await registerWithPassword(parsed.data);
    if (result.ok && result.pendingApproval) {
      setPendingNotice({
        email: parsed.data.email,
        roleLabel: ROLE_LABELS[parsed.data.role],
        message:
          result.message ??
          'Your account has been submitted and is awaiting Placement Office approval.',
      });
      pushToast({
        tone: 'info',
        title: 'Submitted for Approval',
        description: 'An administrator will review and activate your account before sign-in.',
      });
      return;
    }

    if (result.ok) {
      pushToast({
        tone: 'success',
        title: 'Account Created',
        description: `Welcome to Placify, ${parsed.data.fullName}.`,
      });
      navigate('/');
    }
  };

  const displayError = formError ?? error;

  return (
    <AuthRegisterTemplate
      cardContent={
        pendingNotice ? (
          <div className="space-y-5">
            <div className="space-y-3">
              <PlacifyLogo size="md" campusEdition />
              <Heading level={1}>Account Pending Admin Approval</Heading>
            </div>
            <Alert
              tone="info"
              title={`${pendingNotice.roleLabel} request received`}
              description={pendingNotice.message}
            />
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-xs text-[var(--muted-foreground)] space-y-1">
              <p>
                Registered Identifier:{' '}
                <span className="font-mono font-medium text-[var(--foreground)]">
                  {pendingNotice.email}
                </span>
              </p>
              <p>
                Once approved by the Placement Officer Admin on the Governance queue, you can sign in immediately with your chosen password.
              </p>
            </div>
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  setPendingNotice(null);
                  setPassword('');
                }}
              >
                Register Another Account
              </Button>
              <Link
                to="/login"
                className="btn-gradient inline-flex min-h-[44px] items-center justify-center rounded-[14px] px-5 py-2 text-sm transition-all"
              >
                Back to Sign In
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
            <div className="space-y-3">
              <PlacifyLogo size="md" campusEdition />
              <div>
                <Heading level={1}>
                  Create <span className="grad">Placify Account</span>
                </Heading>
                <Text muted className="mt-1">
                  Students receive instant access with synthetic USN / @demo.placify.local mail. Recruiter &amp; Placement Officer accounts require Admin approval.
                </Text>
              </div>
            </div>

            {displayError && (
              <Alert tone="error" title="Registration error" description={displayError} />
            )}

            <Input
              label="Full Name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Aarav Deshpande"
            />
            <Input
              label={
                role === 'student'
                  ? 'Synthetic USN or @demo.placify.local Mail'
                  : 'Institutional or Corporate Email'
              }
              type="text"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => handleIdentifierChange(e.target.value)}
              placeholder={
                role === 'student'
                  ? 'SYN27CSE301 or syn27cse301@demo.placify.local'
                  : 'coordinator@demo.placify.local'
              }
              hint={
                detectedUsn
                  ? `Detected USN ${detectedUsn.usn} · Batch ${detectedUsn.graduationYear} · ${detectedUsn.department ?? detectedUsn.branchCode} (${detectedUsn.email})`
                  : role === 'student'
                    ? 'Synthetic format: SYN + YY (batch) + Branch (CSE/ECE/MEC/EEE/CIV/BIO/CHM/AAR/VLS/CAI) + 3-digit Roll.'
                    : undefined
              }
            />
            <Input
              label="Password"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              hint="Use at least 8 characters with letters and numbers."
            />
            <Select
              label="Account Role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              options={[
                { value: 'student', label: 'Graduating Student (Instant Access)' },
                { value: 'recruiter', label: 'Company Recruiter (Admin Approval)' },
                { value: 'staff', label: 'Placement Officer / Coordinator (Admin Approval)' },
              ]}
            />

            {role === 'student' && !config.enableStudentSelfSignup && (
              <Alert
                tone="warning"
                title="Student Self-Signup Paused"
                description="Self-service student registration is temporarily paused by the Placement Admin. Recruiter and Faculty Verifier approval requests remain open."
              />
            )}

            {(role === 'recruiter' || role === 'staff') && (
              <Alert
                tone="info"
                title="Placement Admin Verification Required"
                description="Placement Officer and Recruiter signups are queued for admin verification before workspace login is enabled."
              />
            )}

            {role === 'recruiter' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Partner Company Name"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Infosys"
                />
                <Input
                  label="Designation"
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Campus Talent Partner"
                />
              </div>
            ) : (
              <Select
                label="Academic Department"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                options={CAMPUS_DEPARTMENTS.map((dept) => ({ value: dept, label: dept }))}
              />
            )}

            {role === 'student' && (
              <Input
                label="Synthetic USN / Roll Number"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="SYN27CSE301"
                hint="Auto-filled when entering a valid synthetic USN or @demo.placify.local email."
              />
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <Link to="/login" className="text-xs font-medium text-[var(--primary)] hover:underline">
                Back to Sign In
              </Link>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                disabled={role === 'student' && !config.enableStudentSelfSignup}
                disabledReason="Student self-signup is currently paused by Platform Admin"
                leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
              >
                {role === 'student' ? 'Register Account' : 'Request Approval'}
              </Button>
            </div>
          </form>
        )
      }
    />
  );
}
