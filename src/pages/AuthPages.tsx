import { useQuery } from '@tanstack/react-query';
import { KeyRound, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { useState } from 'react';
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
import { ROLE_LABELS, useToast } from '../components/composites/index.ts';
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

interface CampusAccountPreset {
  label: string;
  roleLabel: string;
  email: string;
  password: string;
}

const CAMPUS_ACCOUNT_PRESETS: readonly CampusAccountPreset[] = [
  {
    label: 'Aarav Deshmukh',
    roleLabel: 'Student · SYN27CSE001 (CSE)',
    email: 'aarav.deshmukh@demo.placify.local',
    password: 'Student@2027',
  },
  {
    label: 'Neha Sharma',
    roleLabel: 'Recruiter · Infosys',
    email: 'neha.sharma@demo.placify.local',
    password: 'Infosys@2027',
  },
  {
    label: 'Kavita Hegde',
    roleLabel: 'Training & Placement Officer',
    email: 'kavita.hegde@demo.placify.local',
    password: 'Officer@2027',
  },
  {
    label: 'Prof. Suresh Kamath',
    roleLabel: 'Faculty Placement Officer (CSE)',
    email: 'suresh.kamath@demo.placify.local',
    password: 'Coordinator@2027',
  },
  {
    label: 'Dr. Arvind Deshpande',
    roleLabel: 'Placement Officer · Admin',
    email: 'arvind.deshpande@demo.placify.local',
    password: 'Admin@2027',
  },
  {
    label: 'Vikram Nair',
    roleLabel: 'Recruiter · Texas Instruments',
    email: 'vikram.nair@demo.placify.local',
    password: 'Texas@2027',
  },
  {
    label: 'Meera Kulkarni',
    roleLabel: 'Student · SYN27ECE002 (ECE)',
    email: 'meera.kulkarni@demo.placify.local',
    password: 'Student@2027',
  },
  {
    label: 'Rohan Joshi',
    roleLabel: 'Student · SYN27MEC003 (Mech · 1 Backlog)',
    email: 'rohan.joshi@demo.placify.local',
    password: 'Student@2027',
  },
];

export function LoginPage() {
  const { user, loginWithPassword, signInWithGoogle, logout, isSubmitting, error, clearError } =
    useAuth();
  const navigate = useNavigate();
  const { announce } = useLiveAnnouncer();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState(false);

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
  };

  const activeError = validationError ?? error;

  return (
    <AuthLoginTemplate
      heroImage={
        <div className="flex h-full flex-col justify-between gap-6">
          <div className="space-y-4">
            {!bannerError ? (
              <div className="overflow-hidden rounded-[20px] border border-[var(--border-strong)] bg-[#040a18] shadow-[0_14px_34px_rgba(5,9,20,0.28)]">
                <img
                  src="/assets/aistudio/image_0b45e7f0.png"
                  alt="Placify — Plan, Verify, Get Placed"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setBannerError(true)}
                  className="aspect-[16/9] w-full object-cover"
                />
              </div>
            ) : (
              <div className="flex aspect-[16/9] w-full items-center justify-center rounded-[20px] border border-[var(--border-strong)] bg-[#040a18] p-6">
                <PlacifyLogo size="lg" campusEdition />
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
                KLE Technological University · Vidyanagar, Hubballi
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--foreground)]">
                Placify <span className="grad">Placement Command</span>
              </h2>
              <p className="text-sm text-[var(--muted-foreground)] max-w-[46ch]">
                Grounded in verified 2019–2027 KLE Tech placement disclosures — uniting 84 campus drives, 3,740 tracked selections, NIRF UG-4 ₹7.00 LPA median benchmarks, and VIKAS readiness workflows.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass2)] p-3">
                <p className="font-mono text-sm font-bold text-[var(--foreground)] tabular-nums">
                  ₹7.00L
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">NIRF Median CTC</p>
              </div>
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass2)] p-3">
                <p className="font-mono text-sm font-bold text-[var(--foreground)] tabular-nums">
                  ₹46.38L
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">Peak Campus Offer</p>
              </div>
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass2)] p-3">
                <p className="font-mono text-sm font-bold text-[var(--foreground)] tabular-nums">
                  84 Drives
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">48 Partner Firms</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 border-t border-[var(--border)] pt-4 text-xs">
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass2)] p-2.5">
                <p className="font-semibold text-[var(--foreground)]">Synthetic Cohort</p>
                <p className="text-[11px] text-[var(--muted-foreground)]">@demo.placify.local Sign-In</p>
              </div>
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass2)] p-2.5">
                <p className="font-semibold text-[var(--foreground)]">VIKAS &amp; Ladder</p>
                <p className="text-[11px] text-[var(--muted-foreground)]">10 B.E. Branches</p>
              </div>
              <div className="rounded-[12px] border border-[var(--border)] bg-[var(--glass2)] p-2.5">
                <p className="font-semibold text-[var(--foreground)]">Public Provenance</p>
                <p className="text-[11px] text-[var(--muted-foreground)]">2019–2027 Archive</p>
              </div>
            </div>
          </div>
        </div>
      }
      cardContent={
        <div className="space-y-5">
          <div className="space-y-3">
            <PlacifyLogo size="lg" campusEdition />
            <div>
              <Heading level={1}>
                Sign in to <span className="grad">Placify</span>
              </Heading>
              <Text muted className="mt-1">
                Students sign in with synthetic USN or @demo.placify.local mail (e.g. SYN27CSE001). Placement officers &amp; recruiters use their @demo.placify.local email.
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

          <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-4" noValidate>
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

          <Divider />

          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              Directory Accounts (Click to Prefill Login Form)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CAMPUS_ACCOUNT_PRESETS.map((preset) => (
                <button
                  key={preset.email}
                  type="button"
                  onClick={() => handleFillPreset(preset)}
                  className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--surface-muted)] px-3 py-2.5 text-left transition-colors hover:border-[var(--primary)] hover:bg-[var(--accent-surface)]/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] cursor-pointer"
                >
                  <p className="text-xs font-semibold text-[var(--foreground)]">{preset.label}</p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">{preset.roleLabel}</p>
                  <p className="mt-1 font-mono text-[10px] text-[var(--muted-foreground)] truncate">
                    {preset.email}
                  </p>
                  <p className="font-mono text-[10px] text-[var(--primary)]">
                    Pass: {preset.password}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)] pt-1">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
              Per-User Password & HMAC Session
            </span>
            <Link to="/register" className="font-medium text-[var(--primary)] hover:underline">
              Create account
            </Link>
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
