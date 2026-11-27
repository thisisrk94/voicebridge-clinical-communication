import type {
  AudioTranscriptionResponse,
  ConsultationRecord,
  ConsultationType,
  CreateConsultationPayload,
  DashboardSummary,
  SpokenLanguage,
  StructuredClinicalAnalysis,
  TranscriptSegment,
  TranscriptionStatusResponse,
  UpdateConsultationPayload,
} from '../types/clinical';

const LOCAL_CACHE_KEY = 'voicebridge_synthetic_records_v2';

function cacheRecordsLocally(records: ConsultationRecord[]): void {
  try {
    window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota or restricted iframe storage errors
  }
}

export function readCachedRecords(): ConsultationRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ConsultationRecord[]) : [];
  } catch {
    return [];
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;

  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return data;
}

export async function fetchTranscriptionStatus(): Promise<TranscriptionStatusResponse> {
  return requestJson<TranscriptionStatusResponse>('/api/transcription/status');
}

export async function transcribeRecordedAudio(params: {
  audioBlob: Blob;
  language: SpokenLanguage;
  consultationType: ConsultationType;
  signal?: AbortSignal;
}): Promise<AudioTranscriptionResponse> {
  const rawType = params.audioBlob.type || 'audio/webm';
  const cleanMime = rawType.split(';')[0].trim().toLowerCase() || 'audio/webm';

  const query = new URLSearchParams({
    language: params.language,
    type: params.consultationType,
  });

  let response: Response;
  try {
    response = await fetch(`/api/transcribe?${query.toString()}`, {
      method: 'POST',
      headers: {
        'Content-Type': cleanMime,
      },
      body: params.audioBlob,
      signal: params.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Audio transcription request was cancelled.');
    }
    throw new Error(
      'Network interruption while uploading recorded audio. Your local recording is preserved—please check connectivity and retry.'
    );
  }

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  } & AudioTranscriptionResponse;

  if (!response.ok) {
    throw new Error(
      data.error || `Audio transcription failed with status ${response.status}.`
    );
  }

  return data;
}

export async function generateSummaryFromVerifiedTranscript(
  id: string,
  payload: {
    verifiedTranscriptConfirmed: boolean;
    verbatimOriginalText: string;
    englishTranslationText: string;
    transcript: TranscriptSegment[];
  }
): Promise<ConsultationRecord> {
  const data = await requestJson<{ record: ConsultationRecord }>(
    `/api/consultations/${encodeURIComponent(id)}/generate-summary`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return data.record;
}

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  return requestJson<DashboardSummary>('/api/dashboard');
}

export async function fetchConsultations(filters?: {
  status?: string;
  type?: string;
  language?: string;
  search?: string;
}): Promise<ConsultationRecord[]> {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.type && filters.type !== 'all') params.set('type', filters.type);
  if (filters?.language && filters.language !== 'all') params.set('language', filters.language);
  if (filters?.search && filters.search.trim()) params.set('search', filters.search.trim());

  const query = params.toString();
  const data = await requestJson<{ records: ConsultationRecord[] }>(
    `/api/consultations${query ? `?${query}` : ''}`
  );
  if (!query) {
    cacheRecordsLocally(data.records);
  }
  return data.records;
}

export async function fetchConsultationById(id: string): Promise<ConsultationRecord> {
  const data = await requestJson<{ record: ConsultationRecord }>(
    `/api/consultations/${encodeURIComponent(id)}`
  );
  return data.record;
}

export async function createConsultation(
  payload: CreateConsultationPayload
): Promise<ConsultationRecord> {
  const data = await requestJson<{ record: ConsultationRecord }>('/api/consultations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.record;
}

export async function updateConsultation(
  id: string,
  payload: UpdateConsultationPayload
): Promise<ConsultationRecord> {
  const data = await requestJson<{ record: ConsultationRecord }>(
    `/api/consultations/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.record;
}

export async function fetchDemoTranscriptPreview(
  type: ConsultationType,
  language: SpokenLanguage
): Promise<{
  isSimulated: boolean;
  transcript: TranscriptSegment[];
  analysis: StructuredClinicalAnalysis;
}> {
  const params = new URLSearchParams({ type, language });
  return requestJson(`/api/demo-transcript?${params.toString()}`);
}

export async function loadDemoTranscriptOnRecord(id: string): Promise<ConsultationRecord> {
  const data = await requestJson<{ record: ConsultationRecord }>(
    `/api/consultations/${encodeURIComponent(id)}/load-demo-transcript`,
    { method: 'POST' }
  );
  return data.record;
}

export async function resetDemoRecords(): Promise<ConsultationRecord[]> {
  const data = await requestJson<{ records: ConsultationRecord[] }>(
    '/api/consultations/reset-demo',
    { method: 'POST' }
  );
  cacheRecordsLocally(data.records);
  return data.records;
}
