import { Award, CalendarClock, FileSpreadsheet } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { isCampusPlacementOfficer } from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { PageHeader } from '../components/templates/index.ts';
import { ErrorState } from '../components/primitives/index.ts';
import { ApplicationsPage } from './ApplicationsPage.tsx';
import { InterviewsPage } from './InterviewsPage.tsx';
import { OffersPage } from './OffersPage.tsx';

type PipelineTab = 'applications' | 'interviews' | 'offers';

const PIPELINE_TABS: readonly { id: PipelineTab; label: string }[] = [
  { id: 'applications', label: 'Applications' },
  { id: 'interviews', label: 'Interviews & Scorecards' },
  { id: 'offers', label: 'Offers & Letters' },
];

export function PipelineHubPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isOfficer = isCampusPlacementOfficer(user);

  if (user && user.role !== 'student' && user.role !== 'recruiter' && !isOfficer) {
    return (
      <ErrorState
        title="Hiring Pipeline Restricted"
        message="The Applications, Interviews, and Offers hub is available to Students, Company Recruiters, and Campus Placement Officers."
      />
    );
  }

  const rawTab = searchParams.get('tab');
  const activeTab: PipelineTab =
    rawTab === 'interviews' || rawTab === 'offers' ? rawTab : 'applications';

  const handleTabChange = (nextTab: PipelineTab): void => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const isRecruiter = user?.role === 'recruiter';
  const isOperator = isRecruiter || isOfficer;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          isOfficer
            ? 'Campus Placement Cell · End-to-End Drive Pipeline'
            : isRecruiter
              ? 'Recruiter Hiring Workflow'
              : 'Student Application Tracker'
        }
        title={
          isOperator ? (
            <>
              Hiring <span className="grad">Pipeline</span>
            </>
          ) : (
            <>
              My <span className="grad">Placement Pipeline</span>
            </>
          )
        }
        subtitle={
          isOfficer
            ? 'Oversee campus applications, coordinate interview rounds, review recruiter scorecards, and track formal INR placement offers across all partner drives.'
            : isRecruiter
              ? `Advance ${user?.companyName ?? 'company'} candidates from initial application triage through interviews, scorecards, and formal offers.`
              : 'Track your drive applications, confirm interview round slots, and review formal INR placement offers in one place.'
        }
        action={
          <div role="tablist" aria-label="Pipeline stages" className="seg">
            {PIPELINE_TABS.map((tab) => {
              const isSelected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleTabChange(tab.id)}
                  className="inline-flex items-center gap-1.5"
                  style={
                    isSelected
                      ? { background: 'var(--acc)', color: 'var(--on)', fontWeight: 600 }
                      : undefined
                  }
                >
                  {tab.id === 'applications' && (
                    <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {tab.id === 'interviews' && (
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {tab.id === 'offers' && (
                    <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {activeTab === 'applications' && <ApplicationsPage embedded />}
      {activeTab === 'interviews' && <InterviewsPage embedded />}
      {activeTab === 'offers' && <OffersPage embedded />}
    </div>
  );
}
