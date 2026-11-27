import type { Response } from 'express';
import type { PlacementDrive } from '../../contracts/index.ts';

export type DriveStreamEvent =
  | { type: 'drive:created'; drive: PlacementDrive; timestamp: string }
  | { type: 'drive:updated'; drive: PlacementDrive; timestamp: string };

const sseClients = new Set<Response>();

export function registerDriveSseClient(res: Response): () => void {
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
    if (!client.writableEnded) {
      client.write(payload);
    } else {
      sseClients.delete(client);
    }
  }
}
