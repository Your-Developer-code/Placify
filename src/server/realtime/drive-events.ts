import type { Response } from 'express';
import type { PlacementDrive } from '../../contracts/index.ts';

export type DriveStreamEvent =
  | { type: 'drive:created'; drive: PlacementDrive; timestamp: string }
  | { type: 'drive:updated'; drive: PlacementDrive; timestamp: string };

const MAX_SSE_CLIENTS = 2000;
const sseClients = new Set<Response>();

export function registerDriveSseClient(res: Response): () => void {
  if (sseClients.size >= MAX_SSE_CLIENTS) {
    const oldest = sseClients.values().next().value;
    if (oldest) {
      sseClients.delete(oldest);
      try {
        if (!oldest.writableEnded) {
          oldest.end();
        }
      } catch {
        // Ignore cleanup errors on stale sockets
      }
    }
  }
  sseClients.add(res);
  return () => {
    sseClients.delete(res);
  };
}

export function getConnectedSseClientCount(): number {
  return sseClients.size;
}

export function broadcastDriveEvent(event: DriveStreamEvent): void {
  const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of sseClients) {
    if (client.writableEnded || client.destroyed) {
      sseClients.delete(client);
      continue;
    }
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}
