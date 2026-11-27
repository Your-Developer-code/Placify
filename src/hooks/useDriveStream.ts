import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../components/composites/index.ts';
import type { PlacementDrive } from '../contracts/index.ts';
import { formatLpaRange } from '../lib/format-inr.ts';

interface DriveSsePayload {
  type: 'drive:created' | 'drive:updated';
  drive: PlacementDrive;
  timestamp: string;
}

export function useDriveStream(enabled: boolean): void {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') {
      return;
    }

    const source = new EventSource('/api/events/drives', { withCredentials: true });

    const handleDriveEvent = (rawEvent: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(rawEvent.data) as DriveSsePayload;
        if (!payload?.drive) return;

        void queryClient.invalidateQueries({ queryKey: ['drives'] });
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] });

        if (payload.type === 'drive:created') {
          pushToast({
            tone: 'info',
            title: `New Placement Drive: ${payload.drive.companyName}`,
            description: `${payload.drive.roleTitle} (${formatLpaRange(payload.drive.packageMin, payload.drive.packageMax)})`,
            actionLabel: 'View Drive',
            onAction: () => navigate('/drives'),
          });
        }
      } catch {
        // Ignore malformed SSE frames cleanly
      }
    };

    source.addEventListener('drive:created', handleDriveEvent as EventListener);
    source.addEventListener('drive:updated', handleDriveEvent as EventListener);

    return () => {
      source.removeEventListener('drive:created', handleDriveEvent as EventListener);
      source.removeEventListener('drive:updated', handleDriveEvent as EventListener);
      source.close();
    };
  }, [enabled, navigate, pushToast, queryClient]);
}
