import {
  apiErrorSchema,
  type ApiErrorResponse,
  type CompanyOutreachRecord,
  type ConvertOutreachToDriveInput,
  type CreateCompanyOutreachInput,
  type MassDiscrepancyNotifyInput,
  type MassDiscrepancyNotifyResult,
  type MassDiscrepancyPreviewResponse,
  type PlacementDrive,
  type UpdateCompanyOutreachInput,
} from '../contracts/index.ts';

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly errorLabel: string;
  public readonly path: string;
  public readonly details?: Record<string, unknown>;

  constructor(envelope: ApiErrorResponse, details?: Record<string, unknown>) {
    super(envelope.message);
    this.name = 'ApiClientError';
    this.statusCode = envelope.statusCode;
    this.errorLabel = envelope.error;
    this.path = envelope.path;
    this.details = details;
  }
}

let inMemoryIdToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryIdToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryIdToken;
}

export async function apiRequest<TResponse>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    signal?: AbortSignal;
  },
): Promise<TResponse> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (inMemoryIdToken) {
    headers.Authorization = `Bearer ${inMemoryIdToken}`;
  }

  const response = await fetch(path, {
    method: options?.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options?.signal,
  });

  if (!response.ok) {
    let rawBody: unknown = null;
    try {
      rawBody = await response.json();
    } catch {
      throw new ApiClientError({
        statusCode: response.status,
        message: response.statusText || 'Request failed',
        error: 'HttpError',
        timestamp: new Date().toISOString(),
        path,
      });
    }

    const parsed = apiErrorSchema.safeParse(rawBody);
    const details =
      rawBody &&
      typeof rawBody === 'object' &&
      'details' in rawBody &&
      rawBody.details &&
      typeof rawBody.details === 'object'
        ? (rawBody.details as Record<string, unknown>)
        : undefined;
    if (parsed.success) {
      throw new ApiClientError(parsed.data, details);
    }

    throw new ApiClientError({
      statusCode: response.status,
      message: 'An unexpected server error occurred',
      error: 'HttpError',
      timestamp: new Date().toISOString(),
      path,
    });
  }

  return (await response.json()) as TResponse;
}

export async function fetchProtectedBlobUrl(path: string): Promise<string> {
  const headers: Record<string, string> = {
    Accept: 'application/pdf,image/png,image/jpeg,image/webp,application/octet-stream,*/*',
  };
  if (inMemoryIdToken) {
    headers.Authorization = `Bearer ${inMemoryIdToken}`;
  }

  const response = await fetch(path, {
    method: 'GET',
    headers,
    credentials: 'include',
  });

  if (!response.ok) {
    let message = response.statusText || 'Unable to load document';
    try {
      const json = (await response.json()) as { message?: string };
      if (json.message) {
        message = json.message;
      }
    } catch {
      // Ignore parse errors on binary failure responses
    }
    throw new ApiClientError({
      statusCode: response.status,
      message,
      error: 'DocumentFetchError',
      timestamp: new Date().toISOString(),
      path,
    });
  }

  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export async function streamGuidanceChat<TDonePayload>(
  body: unknown,
  handlers: {
    onChunk: (text: string) => void;
    signal?: AbortSignal;
  },
): Promise<TDonePayload> {
  const headers: Record<string, string> = {
    Accept: 'text/event-stream',
    'Content-Type': 'application/json',
  };

  if (inMemoryIdToken) {
    headers.Authorization = `Bearer ${inMemoryIdToken}`;
  }

  const response = await fetch('/api/guidance/chat/stream', {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(body),
    signal: handlers.signal,
  });

  if (!response.ok) {
    let rawBody: unknown = null;
    try {
      rawBody = await response.json();
    } catch {
      throw new ApiClientError({
        statusCode: response.status,
        message: response.statusText || 'Guidance request failed',
        error: 'HttpError',
        timestamp: new Date().toISOString(),
        path: '/api/guidance/chat/stream',
      });
    }
    const parsed = apiErrorSchema.safeParse(rawBody);
    if (parsed.success) {
      throw new ApiClientError(parsed.data);
    }
    throw new ApiClientError({
      statusCode: response.status,
      message: 'Guidance service could not process this request',
      error: 'HttpError',
      timestamp: new Date().toISOString(),
      path: '/api/guidance/chat/stream',
    });
  }

  if (!response.body) {
    throw new Error('Streaming response body unavailable');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let donePayload: TDonePayload | null = null;

  const processFrame = (frame: string): void => {
    const lines = frame.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    const parsedData = JSON.parse(rawData) as Record<string, unknown>;

    if (eventName === 'chunk' && typeof parsedData.text === 'string') {
      handlers.onChunk(parsedData.text);
    } else if (eventName === 'done') {
      donePayload = parsedData as TDonePayload;
    } else if (eventName === 'error') {
      const msg =
        typeof parsedData.message === 'string' ? parsedData.message : 'Guidance stream error';
      throw new Error(msg);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let separatorIdx = buffer.indexOf('\n\n');
    while (separatorIdx !== -1) {
      const frame = buffer.slice(0, separatorIdx).trim();
      buffer = buffer.slice(separatorIdx + 2);
      if (frame) {
        processFrame(frame);
      }
      separatorIdx = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    processFrame(buffer.trim());
  }

  if (!donePayload) {
    throw new Error('Guidance stream ended before completing response');
  }

  return donePayload;
}

export function previewMassDiscrepancyNotifications(
  includeStudentFixSubmitted = true,
): Promise<MassDiscrepancyPreviewResponse> {
  const qs = new URLSearchParams({
    includeStudentFixSubmitted: String(includeStudentFixSubmitted),
  });
  return apiRequest<MassDiscrepancyPreviewResponse>(
    `/api/verifications/discrepancies/mass-preview?${qs.toString()}`,
  );
}

export function sendMassDiscrepancyNotifications(
  input: MassDiscrepancyNotifyInput,
): Promise<MassDiscrepancyNotifyResult> {
  return apiRequest<MassDiscrepancyNotifyResult>('/api/verifications/discrepancies/mass-notify', {
    method: 'POST',
    body: input,
  });
}

export function getAchievementProofUrl(achievementId: number): string {
  return `/api/verifications/achievements/${achievementId}/proof`;
}

export function listCompanyOutreach(): Promise<{ items: CompanyOutreachRecord[] }> {
  return apiRequest<{ items: CompanyOutreachRecord[] }>('/api/outreach');
}

export function createCompanyOutreach(
  input: CreateCompanyOutreachInput,
): Promise<CompanyOutreachRecord> {
  return apiRequest<CompanyOutreachRecord>('/api/outreach', {
    method: 'POST',
    body: input,
  });
}

export function updateCompanyOutreach(
  id: number,
  input: UpdateCompanyOutreachInput,
): Promise<CompanyOutreachRecord> {
  return apiRequest<CompanyOutreachRecord>(`/api/outreach/${id}`, {
    method: 'PATCH',
    body: input,
  });
}

export function convertOutreachToDrive(
  id: number,
  input: ConvertOutreachToDriveInput,
): Promise<{ outreach: CompanyOutreachRecord; drive: PlacementDrive }> {
  return apiRequest<{ outreach: CompanyOutreachRecord; drive: PlacementDrive }>(
    `/api/outreach/${id}/convert-to-drive`,
    {
      method: 'POST',
      body: input,
    },
  );
}


