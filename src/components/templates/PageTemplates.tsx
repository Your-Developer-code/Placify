import type { ReactNode } from 'react';
import { Heading, SurfaceCard, Text } from '../primitives/index.ts';
import { Stepper, type StepItem } from '../composites/index.ts';

export interface PageHeaderProps {
  title: ReactNode;
  subtitle: string;
  eyebrow?: string;
  action?: ReactNode;
  tabs?: ReactNode;
}

export function PageHeader({ title, subtitle, eyebrow, action, tabs }: PageHeaderProps) {
  return (
    <div className="rise mb-6 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {eyebrow && (
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--primary)]">
              {eyebrow}
            </p>
          )}
          <Heading level={1}>{title}</Heading>
          <Text muted className="mt-1 max-w-2xl">
            {subtitle}
          </Text>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {tabs && <div className="border-t border-[var(--border)] pt-3">{tabs}</div>}
    </div>
  );
}

export function DashboardOverviewTemplate({
  title,
  subtitle,
  eyebrow,
  heroSlot,
  headerAction,
  tabs,
  kpiGrid,
  primarySection,
  secondarySection,
  balancedGrid = false,
}: {
  title?: ReactNode;
  subtitle?: string;
  eyebrow?: string;
  heroSlot?: ReactNode;
  headerAction?: ReactNode;
  tabs?: ReactNode;
  kpiGrid: ReactNode;
  primarySection: ReactNode;
  secondarySection?: ReactNode;
  balancedGrid?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-6">
      {heroSlot ?? (title && subtitle ? (
        <PageHeader title={title} subtitle={subtitle} eyebrow={eyebrow} action={headerAction} />
      ) : null)}
      <section aria-label="Key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiGrid}
      </section>
      {tabs}
      {secondarySection ? (
        balancedGrid ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
            <div className="min-w-0 space-y-6">{primarySection}</div>
            <div className="min-w-0 space-y-6">{secondarySection}</div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className="min-w-0 lg:col-span-8 space-y-6">{primarySection}</div>
            <div className="min-w-0 lg:col-span-4 space-y-6">{secondarySection}</div>
          </div>
        )
      ) : (
        <div className="min-w-0 space-y-6">{primarySection}</div>
      )}
    </div>
  );
}

export function DataTableDirectoryTemplate({
  title,
  subtitle,
  eyebrow,
  headerAction,
  toolbar,
  table,
  pagination,
  hideHeader = false,
}: {
  title: string;
  subtitle: string;
  eyebrow?: string;
  headerAction?: ReactNode;
  toolbar: ReactNode;
  table: ReactNode;
  pagination?: ReactNode;
  hideHeader?: boolean;
}) {
  return (
    <div className="space-y-5">
      {hideHeader ? (
        headerAction ? <div className="flex justify-end">{headerAction}</div> : null
      ) : (
        <PageHeader title={title} subtitle={subtitle} eyebrow={eyebrow} action={headerAction} />
      )}
      {toolbar}
      {table}
      {pagination}
    </div>
  );
}

export function SplitDetailTemplate({
  title,
  subtitle,
  leftPane,
  rightPane,
}: {
  title: string;
  subtitle: string;
  leftPane: ReactNode;
  rightPane: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} subtitle={subtitle} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-4">{leftPane}</div>
        <div className="lg:col-span-5 space-y-4">{rightPane}</div>
      </div>
    </div>
  );
}

export function MultiStepFormTemplate({
  title,
  subtitle,
  steps,
  activeStep,
  formContent,
}: {
  title: string;
  subtitle: string;
  steps: readonly StepItem[];
  activeStep: number;
  formContent: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={title} subtitle={subtitle} />
      <SurfaceCard staggerMs={40}>
        <Stepper steps={steps} activeStepIndex={activeStep} />
      </SurfaceCard>
      <SurfaceCard staggerMs={90}>{formContent}</SurfaceCard>
    </div>
  );
}

export function ProfileSettingsTemplate({
  title,
  subtitle,
  summaryCard,
  formCard,
}: {
  title: string;
  subtitle: string;
  summaryCard: ReactNode;
  formCard: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} subtitle={subtitle} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-4">{summaryCard}</div>
        <div className="lg:col-span-8">{formCard}</div>
      </div>
    </div>
  );
}

export function PrivacyComplianceTemplate({
  title,
  subtitle,
  consentPanel,
  exportPanel,
  deletionPanel,
  hideHeader = false,
}: {
  title: string;
  subtitle: string;
  consentPanel: ReactNode;
  exportPanel: ReactNode;
  deletionPanel: ReactNode;
  hideHeader?: boolean;
}) {
  return (
    <div className={hideHeader ? 'space-y-6' : 'mx-auto max-w-4xl space-y-6'}>
      {!hideHeader && <PageHeader title={title} subtitle={subtitle} />}
      {consentPanel}
      {exportPanel}
      {deletionPanel}
    </div>
  );
}

export function OfferManagementTemplate({
  title,
  subtitle,
  headerAction,
  summaryBanner,
  offersGrid,
  hideHeader = false,
}: {
  title: string;
  subtitle: string;
  headerAction?: ReactNode;
  summaryBanner?: ReactNode;
  offersGrid: ReactNode;
  hideHeader?: boolean;
}) {
  return (
    <div className="space-y-6">
      {hideHeader ? (
        headerAction ? <div className="flex justify-end">{headerAction}</div> : null
      ) : (
        <PageHeader title={title} subtitle={subtitle} action={headerAction} />
      )}
      {summaryBanner}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">{offersGrid}</div>
    </div>
  );
}

export function NotificationInboxTemplate({
  title,
  subtitle,
  inbox,
}: {
  title: string;
  subtitle: string;
  inbox: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title={title} subtitle={subtitle} />
      {inbox}
    </div>
  );
}

export function AuthLoginTemplate({
  heroImage,
  cardContent,
  directorySection,
}: {
  heroImage: ReactNode;
  cardContent: ReactNode;
  directorySection?: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
        <section
          aria-label="Placify security and architecture overview"
          className="panel rise hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden p-6 xl:p-7"
        >
          {heroImage}
        </section>
        <section className="glass-card rise lg:col-span-5 p-6 sm:p-7 flex flex-col justify-between">
          {cardContent}
        </section>
      </div>
      {directorySection && (
        <section
          aria-label="Campus demonstration account directory"
          className="glass-card rise p-5 sm:p-6"
        >
          {directorySection}
        </section>
      )}
    </div>
  );
}

export function AuthRegisterTemplate({
  cardContent,
}: {
  cardContent: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-xl py-4">
      <SurfaceCard staggerMs={40} padding="lg">
        {cardContent}
      </SurfaceCard>
    </div>
  );
}

export function DesignSystemCatalogTemplate({
  title,
  subtitle,
  tabsContent,
}: {
  title: string;
  subtitle: string;
  tabsContent: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} subtitle={subtitle} />
      {tabsContent}
    </div>
  );
}

export function OnboardingWizardTemplate({
  title,
  subtitle,
  progressCard,
  checklistItems,
}: {
  title: string;
  subtitle: string;
  progressCard: ReactNode;
  checklistItems: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={title} subtitle={subtitle} />
      {progressCard}
      {checklistItems}
    </div>
  );
}

export function AuditReportTemplate({
  title,
  subtitle,
  headerAction,
  metricsStrip,
  reportTable,
}: {
  title: string;
  subtitle: string;
  headerAction?: ReactNode;
  metricsStrip: ReactNode;
  reportTable: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} subtitle={subtitle} action={headerAction} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">{metricsStrip}</div>
      {reportTable}
    </div>
  );
}

export function SystemStatusErrorTemplate({
  code,
  title,
  description,
  actions,
}: {
  code: '404' | '500';
  title: string;
  description: string;
  actions: ReactNode;
}) {
  return (
    <div className="flex min-h-[65vh] items-center justify-center px-4">
      <SurfaceCard staggerMs={40} className="max-w-lg text-center" padding="lg">
        <p className="font-mono text-sm font-semibold text-[var(--primary)]">{code}</p>
        <Heading level={1} className="mt-2">
          {title}
        </Heading>
        <Text muted className="mt-2">
          {description}
        </Text>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {actions}
        </div>
      </SurfaceCard>
    </div>
  );
}
