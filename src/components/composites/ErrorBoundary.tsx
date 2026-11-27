import { AlertTriangle, Home, Mail, RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, SurfaceCard } from '../primitives/index.ts';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  reported: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    reported: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering issue occurred.',
    };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      process.stderr?.write?.(`${error.message}\n${info.componentStack ?? ''}\n`);
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '', reported: false });
    this.props.onReset?.();
  };

  private handleGoHome = (): void => {
    this.setState({ hasError: false, errorMessage: '', reported: false });
    window.location.assign('/');
  };

  private handleReport = (): void => {
    this.setState({ reported: true });
  };

  public override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <SurfaceCard className="max-w-lg text-center" padding="lg">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--error-surface)] text-[var(--error)]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-[var(--foreground)]">
            We encountered a display interruption
          </h1>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">
            Your workspace session is safe. Try reloading this view, return to the overview, or notify support.
          </p>
          <p className="mt-3 rounded-[var(--radius-md)] bg-[var(--surface-muted)] px-3 py-2 font-mono text-xs text-[var(--muted-foreground)]">
            {this.state.errorMessage}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="primary"
              leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
              onClick={this.handleRetry}
            >
              Retry View
            </Button>
            <Button
              variant="outline"
              leftIcon={<Home className="h-4 w-4" aria-hidden="true" />}
              onClick={this.handleGoHome}
            >
              Overview Home
            </Button>
            <Button
              variant="ghost"
              disabled={this.state.reported}
              disabledReason="Diagnostic report has already been logged"
              leftIcon={<Mail className="h-4 w-4" aria-hidden="true" />}
              onClick={this.handleReport}
            >
              {this.state.reported ? 'Issue Reported' : 'Report Issue'}
            </Button>
          </div>
        </SurfaceCard>
      </div>
    );
  }
}
