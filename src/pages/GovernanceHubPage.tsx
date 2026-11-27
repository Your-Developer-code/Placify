import { ClipboardList, Scale, ShieldAlert, UserCog } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext.tsx';
import { ErrorState } from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';
import { AuditLogsPage } from './AuditLogsPage.tsx';
import { PolicyStudioPage } from './PolicyStudioPage.tsx';
import { PrivacyPage } from './PrivacyPage.tsx';
import { UserGovernancePage } from './UserGovernancePage.tsx';

type GovernanceTab = 'users' | 'policy' | 'deletions' | 'audit';

const GOVERNANCE_TABS: readonly { id: GovernanceTab; label: string }[] = [
  { id: 'users', label: 'User Approvals' },
  { id: 'policy', label: 'Policy & Waivers' },
  { id: 'deletions', label: 'Privacy Deletions' },
  { id: 'audit', label: 'Audit Logs' },
];

export function GovernanceHubPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  if (user?.role !== 'admin') {
    return (
      <ErrorState
        title="Administrator Governance Required"
        message="Only Placement Deans / Platform Administrators can manage user approvals, campus policies, erasure queues, and audit logs."
      />
    );
  }

  const rawTab = searchParams.get('tab');
  const activeTab: GovernanceTab =
    rawTab === 'policy' || rawTab === 'deletions' || rawTab === 'audit' ? rawTab : 'users';

  const handleTabChange = (nextTab: GovernanceTab): void => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Institutional Governance"
        title={
          <>
            Campus <span className="grad">Governance Hub</span>
          </>
        }
        subtitle="Approve faculty verifiers and recruiters, enforce Dream & Super-Dream tier rules, process privacy erasures, and inspect append-only audits."
        action={
          <div role="tablist" aria-label="Governance sections" className="seg max-w-full overflow-x-auto">
            {GOVERNANCE_TABS.map((tab) => {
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
                  {tab.id === 'users' && <UserCog className="h-3.5 w-3.5" aria-hidden="true" />}
                  {tab.id === 'policy' && <Scale className="h-3.5 w-3.5" aria-hidden="true" />}
                  {tab.id === 'deletions' && (
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {tab.id === 'audit' && (
                    <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {activeTab === 'users' && <UserGovernancePage embedded />}
      {activeTab === 'policy' && <PolicyStudioPage embedded />}
      {activeTab === 'deletions' && <PrivacyPage embedded />}
      {activeTab === 'audit' && <AuditLogsPage embedded />}
    </div>
  );
}
