import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Printer, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type {
  StudentAchievementRecord,
  StudentProfile,
  StudentProjectRecord,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import { formatCleanProfileBio } from '../lib/format-provenance.ts';
import { Button, ErrorState, PlacifyLogo, Skeleton } from '../components/primitives/index.ts';

interface PortfolioPayload {
  profile: StudentProfile;
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
}

export function PortfolioPrintPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [verifiedOnly, setVerifiedOnly] = useState(true);

  const portfolioQuery = useQuery({
    queryKey: ['student-portfolio', user?.uid],
    queryFn: () => apiRequest<PortfolioPayload>('/api/students/me/portfolio'),
    enabled: user?.role === 'student',
  });

  if (user?.role !== 'student') {
    return (
      <ErrorState
        title="Student Account Required"
        message="Printable verified resumes are only generated for student accounts."
      />
    );
  }

  if (portfolioQuery.isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 py-8">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-[680px] w-full" />
      </div>
    );
  }

  if (portfolioQuery.isError || !portfolioQuery.data) {
    return (
      <ErrorState
        message={
          portfolioQuery.error instanceof Error
            ? portfolioQuery.error.message
            : 'Unable to load printable portfolio'
        }
        onRetry={() => void portfolioQuery.refetch()}
      />
    );
  }

  const { profile, projects, achievements } = portfolioQuery.data;
  const verifiedProjects = projects.filter((p) => p.verificationStatus === 'verified');
  const verifiedAchievements = achievements.filter((a) => a.verificationStatus === 'verified');
  const displayProjects = verifiedOnly ? verifiedProjects : projects;
  const displayAchievements = verifiedOnly ? verifiedAchievements : achievements;

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      {/* Screen-only toolbar */}
      <div className="no-print glass-card rise flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/profile')}
          >
            Back to Portfolio
          </Button>
          <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            {verifiedProjects.length} Verified Projects · {verifiedAchievements.length} Verified
            Achievements
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Printable credential visibility" className="seg">
            <button
              type="button"
              data-active={verifiedOnly}
              aria-pressed={verifiedOnly}
              onClick={() => setVerifiedOnly(true)}
              className="min-h-[36px]"
            >
              Verified Only
            </button>
            <button
              type="button"
              data-active={!verifiedOnly}
              aria-pressed={!verifiedOnly}
              onClick={() => setVerifiedOnly(false)}
              className="min-h-[36px]"
            >
              Include Pending
            </button>
          </div>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
            onClick={() => window.print()}
          >
            Print / Save PDF
          </Button>
        </div>
      </div>

      {/* Crisp Print Resume Sheet */}
      <article className="sheet shadow-[var(--shadow-sm)] sm:p-10">
        {/* Institutional Header */}
        <header className="sheet-header flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-5">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {profile.fullName}
            </h1>
            <p className="text-sm font-medium text-slate-700">
              {profile.department} · Class of {profile.graduationYear}
            </p>
            <p className="font-mono text-xs text-slate-600 tabular-nums">
              USN {profile.rollNumber} · {profile.email}
              {profile.phone ? ` · ${profile.phone}` : ''}
            </p>
          </div>
          <div className="text-right space-y-1">
            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wide text-blue-700">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Placify Verified Dossier
            </div>
            <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
              CGPA {profile.cgpa.toFixed(2)} / 10.00
            </p>
            <p className="font-mono text-xs text-slate-600 tabular-nums">
              Active Backlogs: {profile.activeBacklogs} ·{' '}
              {profile.isEligible ? 'Placement Eligible' : 'Restricted'}
            </p>
          </div>
        </header>

        {/* Career Summary */}
        {formatCleanProfileBio(profile.bio) && (
          <section className="mt-5 space-y-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Career Summary
            </h2>
            <p className="text-sm leading-relaxed text-slate-800">
              {formatCleanProfileBio(profile.bio)}
            </p>
          </section>
        )}

        {/* Technical Skills */}
        <section className="mt-5 space-y-1.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Technical Skills
          </h2>
          <p className="text-sm leading-relaxed text-slate-800">
            {profile.skills.length > 0 ? profile.skills.join(' · ') : 'No skills declared'}
          </p>
        </section>

        {/* Engineering Projects */}
        <section className="mt-6 space-y-3">
          <div className="flex items-baseline justify-between border-b border-slate-200 pb-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Verified Engineering Projects
            </h2>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {verifiedProjects.length}/{projects.length} Stamped by T&amp;P Cell
            </span>
          </div>

          {displayProjects.length === 0 ? (
            <p className="text-xs text-slate-600">No engineering projects recorded.</p>
          ) : (
            <div className="space-y-4">
              {displayProjects.map((proj) => (
                <div key={proj.id} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {proj.title}{' '}
                        <span className="font-normal text-slate-600">· {proj.role}</span>
                      </h3>
                    </div>
                    {proj.verificationStatus === 'verified' ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Verified ({proj.verifiedByName ?? 'T&P Cell'})
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] text-slate-500 capitalize">
                        {proj.verificationStatus.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700">{proj.summary}</p>
                  {proj.impactMetric && (
                    <p className="font-mono text-xs font-medium text-slate-800">
                      Impact: {proj.impactMetric}
                    </p>
                  )}
                  <p className="font-mono text-[11px] text-slate-600">
                    Stack: {proj.techStack.join(' · ')}
                    {proj.repoUrl ? ` · ${proj.repoUrl}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Achievements & Certifications */}
        <section className="mt-6 space-y-3">
          <div className="flex items-baseline justify-between border-b border-slate-200 pb-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Achievements &amp; Certifications
            </h2>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {verifiedAchievements.length}/{achievements.length} Stamped by T&amp;P Cell
            </span>
          </div>

          {displayAchievements.length === 0 ? (
            <p className="text-xs text-slate-600">No achievements recorded.</p>
          ) : (
            <div className="space-y-2.5">
              {displayAchievements.map((ach) => (
                <div key={ach.id} className="space-y-0.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {ach.title}{' '}
                      <span className="font-normal text-slate-600">
                        · {ach.issuer} ({ach.achievedDate})
                      </span>
                    </p>
                    {ach.verificationStatus === 'verified' ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Verified ({ach.verifiedByName ?? 'T&P Cell'})
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] text-slate-500 capitalize">
                        {ach.verificationStatus.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-700">{ach.description}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Document Footer */}
        <footer className="mt-8 flex items-center justify-between border-t border-slate-200 pt-4 text-[11px] text-slate-500">
          <div className="flex items-center gap-2">
            <PlacifyLogo size="sm" campusEdition />
            <span>KLE Technological University, Hubballi · Training &amp; Placement Cell Record</span>
          </div>
          <span className="font-mono tabular-nums">
            Generated {new Date().toLocaleDateString('en-IN', { dateStyle: 'medium' })}
          </span>
        </footer>
      </article>
    </div>
  );
}
