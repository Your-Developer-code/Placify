import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, ExternalLink, Mail, MapPin, Pencil, Phone, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createCompanySchema,
  isCampusPlacementOfficer,
  updateCompanySchema,
  type CompanyProfile,
  type CreateCompanyInput,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import { formatCleanCompanyOverview } from '../lib/format-provenance.ts';
import { ModalDialog, SearchInput, useToast } from '../components/composites/index.ts';
import {
  Alert,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  SurfaceCard,
  Textarea,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

interface CompanyFormState {
  name: string;
  industry: string;
  headquarters: string;
  website: string;
  tier: string;
  overview: string;
  engineeringCulture: string;
  benefitsSummary: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
}

const EMPTY_FORM: CompanyFormState = {
  name: '',
  industry: 'Enterprise Software',
  headquarters: 'Bengaluru, Karnataka',
  website: 'https://',
  tier: 'Tier 1 Product',
  overview: '',
  engineeringCulture: '',
  benefitsSummary: '',
  contactName: '',
  contactEmail: '',
  contactPhone: '',
};

function toFormState(company: CompanyProfile): CompanyFormState {
  return {
    name: company.name,
    industry: company.industry,
    headquarters: company.headquarters,
    website: company.website ?? '',
    tier: company.tier,
    overview: company.overview,
    engineeringCulture: company.engineeringCulture,
    benefitsSummary: company.benefitsSummary,
    contactName: company.contactName ?? '',
    contactEmail: company.contactEmail ?? '',
    contactPhone: company.contactPhone ?? '',
  };
}

export function CompaniesPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();

  const canCreateCompany = isCampusPlacementOfficer(user) && can('company:manage');
  const canEditCompany = (company: CompanyProfile): boolean => {
    if (!can('company:manage')) return false;
    if (isCampusPlacementOfficer(user)) return true;
    if (user?.role === 'recruiter' && user.companyName) {
      return company.name.toLowerCase() === user.companyName.toLowerCase();
    }
    return false;
  };

  const [search, setSearch] = useState('');
  const [industryFilter, setIndustryFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<CompanyProfile | null>(null);
  const [form, setForm] = useState<CompanyFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const companiesQuery = useQuery({
    queryKey: ['companies'],
    queryFn: () => apiRequest<{ items: CompanyProfile[] }>('/api/companies'),
  });

  const industries = useMemo(() => {
    const items = companiesQuery.data?.items ?? [];
    const set = new Set<string>(items.map((c) => c.industry));
    return ['all', ...Array.from(set).sort()];
  }, [companiesQuery.data]);

  const filteredCompanies = useMemo(() => {
    const items = companiesQuery.data?.items ?? [];
    const q = search.trim().toLowerCase();
    return items.filter((company) => {
      if (industryFilter !== 'all' && company.industry !== industryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        company.name.toLowerCase().includes(q) ||
        company.industry.toLowerCase().includes(q) ||
        company.headquarters.toLowerCase().includes(q) ||
        (company.contactName ?? '').toLowerCase().includes(q) ||
        (company.contactEmail ?? '').toLowerCase().includes(q)
      );
    });
  }, [companiesQuery.data, search, industryFilter]);

  const saveCompanyMutation = useMutation({
    mutationFn: (payload: { id?: number; data: CreateCompanyInput }) => {
      if (payload.id) {
        const parsed = updateCompanySchema.parse(payload.data);
        return apiRequest<CompanyProfile>(`/api/companies/${payload.id}`, {
          method: 'PATCH',
          body: parsed,
        });
      }
      return apiRequest<CompanyProfile>('/api/companies', {
        method: 'POST',
        body: payload.data,
      });
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['companies'] });
      await queryClient.invalidateQueries({ queryKey: ['drives'] });
      setModalOpen(false);
      setEditingCompany(null);
      setFormError(null);
      announce(`${saved.name} partner profile saved.`);
      pushToast({
        tone: 'success',
        title: editingCompany ? 'Partner Updated' : 'Partner Added',
        description: `${saved.name} directory details saved.`,
      });
    },
    onError: (err: unknown) => {
      setFormError(err instanceof Error ? err.message : 'Unable to save partner company');
    },
  });

  const openCreateModal = (): void => {
    setEditingCompany(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (company: CompanyProfile): void => {
    setEditingCompany(company);
    setForm(toFormState(company));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = (): void => {
    setFormError(null);
    const parsed = createCompanySchema.safeParse({
      name: form.name.trim(),
      industry: form.industry.trim(),
      headquarters: form.headquarters.trim(),
      website: form.website.trim() || null,
      tier: form.tier.trim(),
      overview: form.overview.trim(),
      engineeringCulture: form.engineeringCulture.trim(),
      benefitsSummary: form.benefitsSummary.trim(),
      contactName: form.contactName.trim() || null,
      contactEmail: form.contactEmail.trim() || null,
      contactPhone: form.contactPhone.trim() || null,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please review all required company fields');
      return;
    }
    saveCompanyMutation.mutate({
      id: editingCompany?.id,
      data: parsed.data,
    });
  };

  return (
    <div className="space-y-6">
      {embedded ? (
        canCreateCompany ? (
          <div className="flex justify-end">
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={openCreateModal}
            >
              Add Partner
            </Button>
          </div>
        ) : null
      ) : (
        <PageHeader
          eyebrow="Employer Network"
          title="Partner Companies"
          subtitle={
            user?.role === 'recruiter'
              ? `Inspect campus hiring partners and maintain your ${user.companyName ?? 'employer'} HR profile, engineering culture, and contact desk.`
              : 'Verified campus hiring partners, engineering profiles, HR contacts, and active recruitment history.'
          }
          action={
            canCreateCompany ? (
              <Button
                variant="primary"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={openCreateModal}
              >
                Add Partner
              </Button>
            ) : undefined
          }
        />
      )}

      <SurfaceCard staggerMs={40} padding="sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
          <div className="md:col-span-8">
            <SearchInput
              value={search}
              onChange={setSearch}
              label="Search partner companies"
              placeholder="Search company name, city, industry, or HR coordinator..."
            />
          </div>
          <div className="md:col-span-4">
            <Select
              label="Industry Sector"
              value={industryFilter}
              onChange={(e) => setIndustryFilter(e.target.value)}
              options={industries.map((ind) => ({
                value: ind,
                label: ind === 'all' ? 'All Sectors' : ind,
              }))}
            />
          </div>
        </div>
      </SurfaceCard>

      {companiesQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-56 w-full" />
          ))}
        </div>
      ) : companiesQuery.isError ? (
        <ErrorState
          message={
            companiesQuery.error instanceof Error
              ? companiesQuery.error.message
              : 'Unable to load partner companies'
          }
          onRetry={() => void companiesQuery.refetch()}
        />
      ) : filteredCompanies.length === 0 ? (
        <EmptyState
          title="No partner companies match"
          description="Try clearing your search query or switching the industry filter."
          actionLabel={canCreateCompany ? 'Add Partner Company' : undefined}
          onAction={canCreateCompany ? openCreateModal : undefined}
        />
      ) : (
        <div aria-live="polite" className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {filteredCompanies.map((company, idx) => (
            <SurfaceCard
              key={company.id}
              tilt
              staggerMs={60 + Math.min(idx, 6) * 45}
              className="flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="h-4 w-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                      <h2 className="text-base font-semibold text-[var(--foreground)]">
                        {company.name}
                      </h2>
                      {company.isSyntheticEstimate && (
                        <span className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--muted-foreground)] shrink-0">
                          Synthetic Estimate
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                      {company.industry} · {company.tier}
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs tabular-nums">
                    <span className="font-semibold text-[var(--foreground)]">
                      {company.activeDriveCount ?? 0} active
                    </span>
                    <span className="block text-[11px] text-[var(--muted-foreground)]">
                      {company.driveCount ?? 0} total drives
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--muted-foreground)] border-y border-[var(--border)] py-2">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {company.headquarters}
                  </span>
                  {company.website && (
                    <a
                      href={company.website}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
                    >
                      Careers Portal
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>

                <p className="text-sm text-[var(--foreground)] leading-relaxed">
                  {formatCleanCompanyOverview(company.overview, company)}
                </p>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
                    <p className="font-semibold text-[var(--foreground)]">Engineering Culture</p>
                    <p className="mt-1 text-[var(--muted-foreground)] line-clamp-3">
                      {company.engineeringCulture}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
                    <p className="font-semibold text-[var(--foreground)]">Benefits & Perks</p>
                    <p className="mt-1 text-[var(--muted-foreground)] line-clamp-3">
                      {company.benefitsSummary}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                <div className="text-xs text-[var(--muted-foreground)] space-y-0.5">
                  <p className="font-medium text-[var(--foreground)]">
                    HR Desk: {company.contactName ?? 'Campus Recruiting Team'}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    {company.contactEmail && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                        <Mail className="h-3 w-3" aria-hidden="true" />
                        {company.contactEmail}
                      </span>
                    )}
                    {company.contactPhone && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums">
                        <Phone className="h-3 w-3" aria-hidden="true" />
                        {company.contactPhone}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {canEditCompany(company) && (
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => openEditModal(company)}
                    >
                      {user?.role === 'recruiter' ? 'Edit Profile' : 'Edit'}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => navigate('/drives')}>
                    Open Drives
                  </Button>
                </div>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      <ModalDialog
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingCompany ? `Edit ${editingCompany.name}` : 'Register Partner Company'}
        description="Maintain official campus employer profile and primary HR point of contact."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={saveCompanyMutation.isPending}
              onClick={handleSave}
            >
              {editingCompany ? 'Save Changes' : 'Add Partner'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && <Alert tone="error" title="Validation Error" description={formError} />}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Company Name"
              required
              disabled={user?.role === 'recruiter' && editingCompany !== null}
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Infosys"
            />
            <Input
              label="Industry Sector"
              required
              value={form.industry}
              onChange={(e) => setForm((p) => ({ ...p, industry: e.target.value }))}
              placeholder="Enterprise Collaboration SaaS"
            />
            <Input
              label="Headquarters"
              required
              value={form.headquarters}
              onChange={(e) => setForm((p) => ({ ...p, headquarters: e.target.value }))}
              placeholder="Bengaluru, Karnataka"
            />
            <Input
              label="Compensation Tier"
              required
              value={form.tier}
              onChange={(e) => setForm((p) => ({ ...p, tier: e.target.value }))}
              placeholder="Tier 1 Dream Product"
            />
            <Input
              label="Website URL"
              value={form.website}
              onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
              placeholder="https://www.company.com/careers"
            />
            <Input
              label="HR Contact Name"
              value={form.contactName}
              onChange={(e) => setForm((p) => ({ ...p, contactName: e.target.value }))}
              placeholder="Meera Krishnan"
            />
            <Input
              label="HR Contact Email"
              type="email"
              value={form.contactEmail}
              onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
              placeholder="campus@company.com"
            />
            <Input
              label="HR Contact Phone"
              value={form.contactPhone}
              onChange={(e) => setForm((p) => ({ ...p, contactPhone: e.target.value }))}
              placeholder="+91 80 4123 9000"
            />
          </div>
          <Textarea
            label="Company Overview"
            required
            value={form.overview}
            onChange={(e) => setForm((p) => ({ ...p, overview: e.target.value }))}
            placeholder="Summarize core products, scale, and campus hiring mandate..."
          />
          <Textarea
            label="Engineering Culture"
            required
            value={form.engineeringCulture}
            onChange={(e) => setForm((p) => ({ ...p, engineeringCulture: e.target.value }))}
            placeholder="Describe ownership, mentorship, and technical practices..."
          />
          <Textarea
            label="Benefits & Compensation Perks"
            required
            value={form.benefitsSummary}
            onChange={(e) => setForm((p) => ({ ...p, benefitsSummary: e.target.value }))}
            placeholder="Medical cover, relocation bonus, RSUs, learning stipend..."
          />
        </div>
      </ModalDialog>
    </div>
  );
}
