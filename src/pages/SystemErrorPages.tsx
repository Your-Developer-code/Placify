import { Home, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/primitives/index.ts';
import { SystemStatusErrorTemplate } from '../components/templates/index.ts';

export function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <SystemStatusErrorTemplate
      code="404"
      title="Page not found"
      description="The placement route you requested does not exist or may have moved."
      actions={
        <Button
          variant="primary"
          leftIcon={<Home className="h-4 w-4" aria-hidden="true" />}
          onClick={() => navigate('/')}
        >
          Return to Overview
        </Button>
      }
    />
  );
}

export function ServerErrorPage() {
  const navigate = useNavigate();

  return (
    <SystemStatusErrorTemplate
      code="500"
      title="Unexpected service interruption"
      description="An unexpected condition prevented completing this request. Your session remains intact."
      actions={
        <>
          <Button
            variant="primary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => window.location.reload()}
          >
            Reload Page
          </Button>
          <Button variant="outline" onClick={() => navigate('/')}>
            Overview Home
          </Button>
        </>
      }
    />
  );
}
