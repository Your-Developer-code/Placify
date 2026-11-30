import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary, ToastProvider } from './components/composites/index.ts';
import { Alert, Button, Skeleton, SurfaceCard } from './components/primitives/index.ts';
import { WorkspaceShellTemplate } from './components/templates/index.ts';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { LiveAnnouncerProvider } from './contexts/LiveAnnouncerContext.tsx';
import { PlatformProvider } from './contexts/PlatformContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { isCampusPlacementOfficer, type UserRole } from './contracts/index.ts';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage.tsx').then((m) => ({ default: m.DashboardPage })),
);
const DrivesPage = lazy(() =>
  import('./pages/DrivesPage.tsx').then((m) => ({ default: m.DrivesPage })),
);
const PipelineHubPage = lazy(() =>
  import('./pages/PipelineHubPage.tsx').then((m) => ({ default: m.PipelineHubPage })),
);
const AnalyticsPrepPage = lazy(() =>
  import('./pages/AnalyticsPrepPage.tsx').then((m) => ({ default: m.AnalyticsPrepPage })),
);
const PlacementRosterPage = lazy(() =>
  import('./pages/PlacementRosterPage.tsx').then((m) => ({ default: m.PlacementRosterPage })),
);
const GovernanceHubPage = lazy(() =>
  import('./pages/GovernanceHubPage.tsx').then((m) => ({ default: m.GovernanceHubPage })),
);
const PlatformStudioPage = lazy(() =>
  import('./pages/PlatformStudioPage.tsx').then((m) => ({ default: m.PlatformStudioPage })),
);
const OfferLetterPage = lazy(() =>
  import('./pages/OfferLetterPage.tsx').then((m) => ({ default: m.OfferLetterPage })),
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage.tsx').then((m) => ({ default: m.NotificationsPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.tsx').then((m) => ({ default: m.ProfilePage })),
);
const PortfolioPrintPage = lazy(() =>
  import('./pages/PortfolioPrintPage.tsx').then((m) => ({ default: m.PortfolioPrintPage })),
);
const RoadmapPage = lazy(() =>
  import('./pages/RoadmapPage.tsx').then((m) => ({ default: m.RoadmapPage })),
);
const TalentDirectoryPage = lazy(() =>
  import('./pages/TalentDirectoryPage.tsx').then((m) => ({ default: m.TalentDirectoryPage })),
);
const VerificationsPage = lazy(() =>
  import('./pages/VerificationsPage.tsx').then((m) => ({ default: m.VerificationsPage })),
);
const LoginPage = lazy(() =>
  import('./pages/AuthPages.tsx').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('./pages/AuthPages.tsx').then((m) => ({ default: m.RegisterPage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/SystemErrorPages.tsx').then((m) => ({ default: m.NotFoundPage })),
);
const ServerErrorPage = lazy(() =>
  import('./pages/SystemErrorPages.tsx').then((m) => ({ default: m.ServerErrorPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function ProtectedRoute({
  children,
  allowedRoles,
  allowPlacementOfficer = false,
}: {
  children: ReactNode;
  allowedRoles?: readonly UserRole[];
  allowPlacementOfficer?: boolean;
}) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <RouteFallback />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  const permitted =
    !allowedRoles ||
    allowedRoles.includes(user.role) ||
    (allowPlacementOfficer && isCampusPlacementOfficer(user));

  if (!permitted) {
    return (
      <SurfaceCard className="mx-auto max-w-xl space-y-4">
        <Alert
          tone="warning"
          title="Workspace Section Restricted"
          description={`This module is outside the ${user.role} workspace scope in Placify.`}
        />
        <div className="flex justify-end">
          <Button variant="primary" size="sm" onClick={() => window.location.assign('/')}>
            Return to Overview
          </Button>
        </div>
      </SurfaceCard>
    );
  }

  return <>{children}</>;
}

function LegacyOffersRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <RouteFallback />;
  if (!user) return <Navigate to="/login" replace />;
  if (isCampusPlacementOfficer(user)) return <Navigate to="/roster?tab=offers" replace />;
  if (user.role === 'staff') return <Navigate to="/" replace />;
  return <Navigate to="/pipeline?tab=offers" replace />;
}

function LegacyPrivacyRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <RouteFallback />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'admin') return <Navigate to="/governance?tab=deletions" replace />;
  if (user.role === 'student') return <Navigate to="/profile?tab=privacy" replace />;
  return <Navigate to="/" replace />;
}

function ApplicationsRouteView() {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <RouteFallback />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.role === 'staff' && !isCampusPlacementOfficer(user)) {
    return <Navigate to="/roster" replace />;
  }
  return <Navigate to={`/pipeline?tab=applications${location.search ? `&${location.search.slice(1)}` : ''}`} replace />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <LiveAnnouncerProvider>
          <ToastProvider>
            <AuthProvider>
              <BrowserRouter>
                <ErrorBoundary>
                  <PlatformProvider>
                    <WorkspaceShellTemplate>
                      <Suspense fallback={<RouteFallback />}>
                        <Routes>
                          <Route
                            path="/"
                            element={
                              <ProtectedRoute>
                                <DashboardPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/drives"
                            element={
                              <ProtectedRoute allowedRoles={['student', 'recruiter', 'staff', 'admin']}>
                                <DrivesPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/pipeline"
                            element={
                              <ProtectedRoute
                                allowedRoles={['student', 'recruiter', 'admin']}
                                allowPlacementOfficer
                              >
                                <PipelineHubPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/analytics"
                            element={
                              <ProtectedRoute
                                allowedRoles={['student', 'recruiter', 'admin']}
                                allowPlacementOfficer
                              >
                                <AnalyticsPrepPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/roster"
                            element={
                              <ProtectedRoute allowedRoles={['staff', 'admin']}>
                                <PlacementRosterPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/governance"
                            element={
                              <ProtectedRoute allowedRoles={['admin']}>
                                <GovernanceHubPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/platform"
                            element={
                              <ProtectedRoute allowedRoles={['admin']}>
                                <PlatformStudioPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/offers/:id/letter"
                            element={
                              <ProtectedRoute
                                allowedRoles={['student', 'recruiter', 'admin']}
                                allowPlacementOfficer
                              >
                                <OfferLetterPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/profile"
                            element={
                              <ProtectedRoute allowedRoles={['student']}>
                                <ProfilePage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/profile/print"
                            element={
                              <ProtectedRoute allowedRoles={['student']}>
                                <PortfolioPrintPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/roadmap"
                            element={
                              <ProtectedRoute allowedRoles={['student']}>
                                <RoadmapPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/talent"
                            element={
                              <ProtectedRoute
                                allowedRoles={['recruiter', 'admin']}
                                allowPlacementOfficer
                              >
                                <TalentDirectoryPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/verifications"
                            element={
                              <ProtectedRoute allowedRoles={['staff', 'admin']}>
                                <VerificationsPage />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/notifications"
                            element={
                              <ProtectedRoute allowedRoles={['student', 'recruiter', 'staff', 'admin']}>
                                <NotificationsPage />
                              </ProtectedRoute>
                            }
                          />

                          {/* Backward-compatible redirects for legacy routes & notification deep links */}
                          <Route path="/dashboard" element={<Navigate to="/" replace />} />
                          <Route path="/applications" element={<ApplicationsRouteView />} />
                          <Route path="/interviews" element={<Navigate to="/pipeline?tab=interviews" replace />} />
                          <Route path="/offers" element={<LegacyOffersRedirect />} />
                          <Route path="/companies" element={<Navigate to="/drives?tab=companies" replace />} />
                          <Route path="/guidance" element={<Navigate to="/analytics?tab=mentor" replace />} />
                          <Route path="/privacy" element={<LegacyPrivacyRedirect />} />
                          <Route path="/users" element={<Navigate to="/governance?tab=users" replace />} />
                          <Route path="/policy" element={<Navigate to="/governance?tab=policy" replace />} />
                          <Route path="/audit-logs" element={<Navigate to="/governance?tab=audit" replace />} />

                          <Route path="/login" element={<LoginPage />} />
                          <Route path="/register" element={<RegisterPage />} />
                          <Route path="/500" element={<ServerErrorPage />} />
                          <Route path="*" element={<NotFoundPage />} />
                        </Routes>
                      </Suspense>
                    </WorkspaceShellTemplate>
                  </PlatformProvider>
                </ErrorBoundary>
              </BrowserRouter>
            </AuthProvider>
          </ToastProvider>
        </LiveAnnouncerProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
