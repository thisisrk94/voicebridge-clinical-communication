import { GoogleGenAI, Type } from '@google/genai';
import type {
  AudioTranscriptionResponse,
  ConsultationType,
  SpokenLanguage,
  StructuredClinicalAnalysis,
  TranscriptSegment,
  UncertainPassageSummary,
} from '../../src/types/clinical.ts';

export const TRANSCRIPTION_MODEL = 'gemini-3.5-transcribe';
export const CLINICAL_ANALYSIS_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_MULTIMODAL_MODEL = 'gemini-3.1-flash-lite';
export const MAX_AUDIO_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

export const SUPPORTED_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/aac',
  'audio/x-m4a',
] as const;

const ALLOWED_MIME_SET = new Set<string>(SUPPORTED_AUDIO_MIME_TYPES);

// Cached per-process if gemini-3.5-transcribe is not provisioned on the current API version
let transcribeModelNotProvisioned = false;

export function getActiveTranscriptionModel(): string {
  return transcribeModelNotProvisioned
    ? CLINICAL_ANALYSIS_MODEL
    : TRANSCRIPTION_MODEL;
}

export class TranscriptionServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'TranscriptionServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isGeminiApiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function normalizeAudioMimeType(rawMime?: string): string | null {
  if (!rawMime || typeof rawMime !== 'string') return null;
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME_SET.has(base)) return null;
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/mp3') return 'audio/mpeg';
  return base;
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new TranscriptionServiceError(
      'Real audio transcription is unavailable because GEMINI_API_KEY is not configured in the server environment.',
      503,
      'API_KEY_NOT_CONFIGURED'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isModelNotFoundError(error: unknown): boolean {
  const rawMsg = error instanceof Error ? error.message : String(error);
  const lower = rawMsg.toLowerCase();
  return (
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('is not found') ||
    lower.includes('not supported for generatecontent')
  );
}

function isTransientUnavailableError(error: unknown): boolean {
  const rawMsg = error instanceof Error ? error.message : String(error);
  const lower = rawMsg.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  );
}

function mapGeminiError(
  error: unknown,
  fallbackMessage: string
): TranscriptionServiceError {
  if (error instanceof TranscriptionServiceError) return error;

  const rawMsg = error instanceof Error ? error.message : String(error);
  console.error('[VoiceBridge Gemini upstream error]', rawMsg.slice(0, 400));
  const lower = rawMsg.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('401')
  ) {
    return new TranscriptionServiceError(
      'The server Gemini API credentials were rejected. Verify the server-side GEMINI_API_KEY environment configuration.',
      502,
      'GEMINI_AUTH_ERROR'
    );
  }

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota')
  ) {
    return new TranscriptionServiceError(
      'Gemini transcription quota or rate limit was reached. Please wait briefly and try again.',
      429,
      'GEMINI_QUOTA_EXCEEDED'
    );
  }

  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return new TranscriptionServiceError(
      'The Gemini transcription service is temporarily experiencing high demand. Your local audio recording is preserved—please wait a few seconds and click Transcribe Audio again.',
      503,
      'GEMINI_TEMPORARILY_UNAVAILABLE'
    );
  }

  if (isModelNotFoundError(error)) {
    return new TranscriptionServiceError(
      'The configured Gemini audio transcription model is unavailable on this API endpoint.',
      502,
      'GEMINI_MODEL_NOT_FOUND'
    );
  }

  if (
    lower.includes('unsupported') ||
    lower.includes('mime') ||
    lower.includes('invalid argument') ||
    lower.includes('corrupt')
  ) {
    return new TranscriptionServiceError(
      'The recorded audio format could not be decoded by the transcription service. Try recording again in a supported browser format (WebM, WAV, MP4, or OGG).',
      415,
      'UNSUPPORTED_AUDIO_FORMAT'
    );
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound')
  ) {
    return new TranscriptionServiceError(
      'Network interruption while contacting the Gemini transcription service. Your local audio recording is preserved—please retry.',
      504,
      'NETWORK_INTERRUPTION'
    );
  }

  return new TranscriptionServiceError(
    fallbackMessage,
    502,
    'TRANSCRIPTION_UPSTREAM_ERROR'
  );
}

async function withTransientRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 2
): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientUnavailableError(err) || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 800 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
  throw lastError;
}

function getLanguageHint(language: SpokenLanguage): string {
  if (language === 'ta') {
    return 'Tamil (with possible English medical terminology)';
  }
  if (language === 'en') {
    return 'English (Indian clinical accent and medical terminology)';
  }
  return 'Naturally mixed Tamil-English (code-switched Tanglish medical conversation, using Tamil script for Tamil words and English for English/medical words)';
}

function getConsultationContext(type: ConsultationType): string {
  if (type === 'surgical_consent') return 'Surgical Consent Discussion';
  if (type === 'icu_assessment') return 'ICU Family Assessment';
  return 'General Inpatient Ward Round';
}

const STRUCTURED_TRANSCRIPTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    verbatimTranscript: {
      type: Type.STRING,
      description:
        'Full original-language verbatim transcript preserving Tamil, English, Tamil-English code-switching, drug names, dosages, anatomical terms, and [unclear]/[unintelligible] markers. If audio contains only silence, tones, or no discernible speech, output "[no discernible speech]".',
    },
    englishTranslation: {
      type: Type.STRING,
      description:
        'Full English clinical translation preserving exact clinical meaning, drug names, dosages, investigations, anatomical terms, and any [unclear]/[unintelligible] markers. If no speech is discernible, output "[no discernible speech]".',
    },
    detectedLanguageNote: {
      type: Type.STRING,
      description:
        'Short note describing the language(s) observed in the recording.',
    },
    segments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          timestamp: { type: Type.STRING },
          speaker: { type: Type.STRING },
          speakerLabel: { type: Type.STRING },
          originalText: { type: Type.STRING },
          englishTranslation: { type: Type.STRING },
          uncertain: { type: Type.BOOLEAN },
          uncertaintyReason: { type: Type.STRING },
        },
        required: [
          'id',
          'timestamp',
          'speaker',
          'speakerLabel',
          'originalText',
          'englishTranslation',
          'uncertain',
        ],
      },
    },
    uncertainPassages: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          timestamp: { type: Type.STRING },
          excerpt: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ['id', 'timestamp', 'excerpt', 'reason'],
      },
    },
  },
  required: [
    'verbatimTranscript',
    'englishTranslation',
    'detectedLanguageNote',
    'segments',
    'uncertainPassages',
  ],
};

interface StructuredTranscriptionPayload {
  verbatimTranscript?: string;
  englishTranslation?: string;
  detectedLanguageNote?: string;
  segments?: Array<Partial<TranscriptSegment>>;
  uncertainPassages?: Array<Partial<UncertainPassageSummary>>;
}

function normalizeStructuredTranscription(
  parsed: StructuredTranscriptionPayload,
  fallbackVerbatim: string,
  meta: {
    model: string;
    mimeType: string;
    sizeBytes: number;
    languageHint: string;
  }
): AudioTranscriptionResponse {
  const verbatimTranscript =
    parsed.verbatimTranscript?.trim() || fallbackVerbatim;
  const englishTranslation =
    parsed.englishTranslation?.trim() || verbatimTranscript;

  const hasUnclearMarker = (text: string): boolean => {
    const lower = text.toLowerCase();
    return (
      lower.includes('[unclear') ||
      lower.includes('[unintelligible') ||
      lower.includes('[uncertain') ||
      lower.includes('[no discernible speech')
    );
  };

  const normalizedSegments: TranscriptSegment[] =
    Array.isArray(parsed.segments) && parsed.segments.length > 0
      ? parsed.segments.slice(0, 200).map((seg, idx) => ({
          id: (seg.id && seg.id.trim()) || `seg-tx-${idx + 1}`,
          timestamp: (seg.timestamp && seg.timestamp.trim()) || '00:00',
          speaker:
            seg.speaker === 'Doctor' ||
            seg.speaker === 'Patient' ||
            seg.speaker === 'Relative' ||
            seg.speaker === 'Nurse'
              ? seg.speaker
              : 'Doctor',
          speakerLabel:
            (seg.speakerLabel && seg.speakerLabel.trim()) || 'Speaker',
          originalText: (seg.originalText && seg.originalText.trim()) || '',
          englishTranslation:
            (seg.englishTranslation && seg.englishTranslation.trim()) || '',
          uncertain: Boolean(
            seg.uncertain || hasUnclearMarker(seg.originalText ?? '')
          ),
          uncertaintyReason: seg.uncertaintyReason?.trim() || undefined,
          verifiedByDoctor: false,
        }))
      : [
          {
            id: 'seg-tx-1',
            timestamp: '00:00',
            speaker: 'Doctor',
            speakerLabel: 'Recorded Speaker',
            originalText: verbatimTranscript,
            englishTranslation,
            uncertain: hasUnclearMarker(verbatimTranscript),
            uncertaintyReason: hasUnclearMarker(verbatimTranscript)
              ? 'Contains passages marked unclear, unintelligible, or without discernible speech.'
              : undefined,
            verifiedByDoctor: false,
          },
        ];

  const uncertainPassages: UncertainPassageSummary[] = Array.isArray(
    parsed.uncertainPassages
  )
    ? parsed.uncertainPassages
        .filter((item) => item.excerpt && item.excerpt.trim().length > 0)
        .slice(0, 50)
        .map((item, idx) => ({
          id: item.id?.trim() || `unc-${idx + 1}`,
          timestamp: item.timestamp?.trim() || '00:00',
          excerpt: item.excerpt!.trim(),
          reason:
            item.reason?.trim() ||
            'Uncertain audio or medical terminology requiring clinician verification.',
        }))
    : [];

  return {
    model: meta.model,
    mimeType: meta.mimeType,
    sizeBytes: meta.sizeBytes,
    transcribedAt: new Date().toISOString(),
    verbatimTranscript,
    englishTranslation,
    segments: normalizedSegments,
    uncertainPassages,
    detectedLanguageNote:
      parsed.detectedLanguageNote?.trim() ||
      `Transcribed (${meta.languageHint})`,
  };
}

/**
 * Runs a text/multimodal structured Gemini call on CLINICAL_ANALYSIS_MODEL,
 * falling back to FALLBACK_MULTIMODAL_MODEL only if the primary model is
 * experiencing a 503 high-demand outage after retries.
 */
async function callWithHighDemandFallback<T>(
  runner: (modelName: string) => Promise<T>
): Promise<{ result: T; modelUsed: string }> {
  try {
    const result = await withTransientRetry(
      () => runner(CLINICAL_ANALYSIS_MODEL),
      1
    );
    return { result, modelUsed: CLINICAL_ANALYSIS_MODEL };
  } catch (primaryErr) {
    if (
      !isTransientUnavailableError(primaryErr) &&
      !isModelNotFoundError(primaryErr)
    ) {
      throw primaryErr;
    }
    const result = await withTransientRetry(
      () => runner(FALLBACK_MULTIMODAL_MODEL),
      2
    );
    return { result, modelUsed: FALLBACK_MULTIMODAL_MODEL };
  }
}

/**
 * Real server-side audio transcription pipeline:
 * - Attempts dedicated audio transcription model (gemini-3.5-transcribe) when provisioned.
 * - If gemini-3.5-transcribe is unavailable on the active API endpoint (404), performs
 *   direct multimodal audio transcription & clinical English translation using Gemini 4
 *   (gemini-4-hydrogen, with gemini-3.1-flash-lite failover on 503 demand spikes).
 * - Never fabricates dialogue or silently corrects uncertain medical terms.
 */
export async function transcribeClinicalAudio(params: {
  audioBuffer: Buffer;
  mimeType: string;
  language: SpokenLanguage;
  consultationType: ConsultationType;
}): Promise<AudioTranscriptionResponse> {
  if (!params.audioBuffer || params.audioBuffer.length === 0) {
    throw new TranscriptionServiceError(
      'Recorded audio file is empty. Please record audio before transcribing.',
      400,
      'EMPTY_AUDIO'
    );
  }

  if (params.audioBuffer.length > MAX_AUDIO_FILE_BYTES) {
    throw new TranscriptionServiceError(
      'Recorded audio exceeds the 15 MB upload limit. Please record a shorter segment.',
      413,
      'AUDIO_TOO_LARGE'
    );
  }

  const normalizedMime = normalizeAudioMimeType(params.mimeType);
  if (!normalizedMime) {
    throw new TranscriptionServiceError(
      `Unsupported audio format "${params.mimeType}". Supported formats include WebM, OGG, MP4, MP3, WAV, FLAC, and AAC.`,
      415,
      'UNSUPPORTED_AUDIO_FORMAT'
    );
  }

  const ai = createGeminiClient();
  const base64Audio = params.audioBuffer.toString('base64');
  const languageHint = getLanguageHint(params.language);
  const clinicalContext = getConsultationContext(params.consultationType);

  const audioPart = {
    inlineData: {
      mimeType: normalizedMime,
      data: base64Audio,
    },
  };

  // Path A: Try dedicated gemini-3.5-transcribe if not already known unprovisioned on this endpoint
  if (!transcribeModelNotProvisioned) {
    try {
      const stage1Response = await withTransientRetry(
        () =>
          ai.models.generateContent({
            model: TRANSCRIPTION_MODEL,
            contents: {
              parts: [
                audioPart,
                {
                  text: [
                    `Transcribe this inpatient hospital consultation audio (${clinicalContext}) verbatim.`,
                    `Expected language: ${languageHint}.`,
                    'Preserve exact Tamil, English, and Tamil-English code-switched speech, medical terminology, drug names, dosages, investigations, and anatomical terms.',
                    'Mark unclear or muffled audio explicitly as [unclear] or [unintelligible]. Never guess or fabricate dialogue. If there is no discernible speech, output only "[no discernible speech]".',
                  ].join('\n'),
                },
              ],
            },
          }),
        1
      );

      const rawVerbatim = (stage1Response.text ?? '').trim();
      if (!rawVerbatim) {
        throw new TranscriptionServiceError(
          'No transcription output was returned from the audio file. Verify your microphone captured audible speech and try again.',
          422,
          'EMPTY_TRANSCRIPT_OUTPUT'
        );
      }

      // Stage 2: Clinical English translation & uncertainty structuring strictly grounded in Stage 1 verbatim output
      const { result: stage2Response } = await callWithHighDemandFallback(
        (modelName) =>
          ai.models.generateContent({
            model: modelName,
            contents: [
              `Clinical encounter type: ${clinicalContext}`,
              `Expected language: ${languageHint}`,
              '',
              'VERBATIM AUDIO TRANSCRIPT FROM STAGE 1 (GROUND TRUTH):',
              rawVerbatim,
            ].join('\n'),
            config: {
              systemInstruction: [
                'You are a clinical medical transcription structurer and translator for hospitals in India.',
                'STRICT RULES:',
                '1. Preserve the Stage 1 verbatim transcript faithfully in original-language text — do NOT invent dialogue, do NOT silently correct uncertain medical terms, drug names, dosages, investigations, or anatomical terms.',
                '2. Provide a faithful clinical English translation preserving original clinical meaning, exact drug names, dosages, investigations, anatomical terms, and any [unclear] or [unintelligible] markers.',
                '3. Split into clean chronological segments with speaker role ("Doctor", "Patient", "Relative", or "Nurse" — default to "Doctor" with speakerLabel "Speaker" if speaker role cannot be determined from the transcript).',
                '4. Flag any segment containing [unclear], [unintelligible], [uncertain:...], [no discernible speech], or ambiguous clinical/drug wording with uncertain=true and a concise uncertaintyReason.',
                '5. Also list those uncertain passages in uncertainPassages so the clinician can verify them before clinical documentation is generated.',
              ].join('\n'),
              responseMimeType: 'application/json',
              responseSchema: STRUCTURED_TRANSCRIPTION_SCHEMA,
            },
          })
      );

      const parsed = JSON.parse(
        (stage2Response.text ?? '{}').trim()
      ) as StructuredTranscriptionPayload;

      return normalizeStructuredTranscription(parsed, rawVerbatim, {
        model: TRANSCRIPTION_MODEL,
        mimeType: normalizedMime,
        sizeBytes: params.audioBuffer.length,
        languageHint,
      });
    } catch (err) {
      if (isModelNotFoundError(err)) {
        transcribeModelNotProvisioned = true;
      } else {
        throw mapGeminiError(
          err,
          'Failed to transcribe recorded audio with Gemini audio transcription service.'
        );
      }
    }
  }

  // Path B: Direct audio-grounded multimodal transcription + clinical English translation
  try {
    const { result: response, modelUsed } = await callWithHighDemandFallback(
      (modelName) =>
        ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [
              audioPart,
              {
                text: [
                  `Listen carefully to this inpatient hospital consultation audio (${clinicalContext}) and return the structured JSON transcription and English clinical translation.`,
                  `Expected spoken language: ${languageHint}.`,
                  'NON-NEGOTIABLE CLINICAL TRANSCRIPTION RULES:',
                  '1. verbatimTranscript: Transcribe strictly what is actually spoken in the audio in the original spoken language(s). For Tamil or Tamil-English mixed speech, keep Tamil words in Tamil script and English/medical words in English as spoken — do NOT translate Tamil into English inside verbatimTranscript.',
                  '2. englishTranslation: Provide a faithful English clinical translation preserving exact clinical meaning, drug names, dosages, units, investigations, and anatomical terms.',
                  '3. NEVER silently correct, normalize, or guess uncertain medical words, drug names, dosages, or anatomical terms.',
                  '4. Whenever any word or phrase in the audio is muffled, overlapping, noisy, or unclear, mark it explicitly in square brackets such as [unclear], [unintelligible], or [uncertain: phonetic guess?] in BOTH verbatimTranscript and englishTranslation, set uncertain=true on that segment, and add it to uncertainPassages.',
                  '5. CRITICAL HONESTY CHECK: If the audio contains only silence, background noise, beeps, tones, or no discernible human speech, output "[no discernible speech]" for both verbatimTranscript and englishTranslation, include one segment marked uncertain=true, and NEVER invent or hallucinate any medical conversation.',
                  '6. For speaker roles in segments, use "Doctor", "Patient", "Relative", or "Nurse" (default to "Doctor" with speakerLabel "Speaker" if role is not evident from the audio).',
                ].join('\n'),
              },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: STRUCTURED_TRANSCRIPTION_SCHEMA,
          },
        })
    );

    const rawJson = (response.text ?? '').trim();
    if (!rawJson) {
      throw new TranscriptionServiceError(
        'No transcription output was returned from the audio file. Verify your microphone captured audible speech and try again.',
        422,
        'EMPTY_TRANSCRIPT_OUTPUT'
      );
    }

    const parsed = JSON.parse(rawJson) as StructuredTranscriptionPayload;
    if (!parsed.verbatimTranscript?.trim() && !parsed.englishTranslation?.trim()) {
      throw new TranscriptionServiceError(
        'No discernible speech was returned from the audio file.',
        422,
        'EMPTY_TRANSCRIPT_OUTPUT'
      );
    }

    return normalizeStructuredTranscription(
      parsed,
      parsed.verbatimTranscript?.trim() || '[no discernible speech]',
      {
        model: modelUsed,
        mimeType: normalizedMime,
        sizeBytes: params.audioBuffer.length,
        languageHint,
      }
    );
  } catch (error) {
    throw mapGeminiError(
      error,
      'Failed to transcribe recorded audio with Gemini audio transcription service.'
    );
  }
}

/**
 * Generates structured 6-section clinical documentation STRICTLY from the
 * clinician-verified verbatim transcript and English translation.
 * Never infers complications absent from the transcript.
 */
export async function generateSummaryFromVerifiedTranscript(params: {
  consultationType: ConsultationType;
  language: SpokenLanguage;
  verbatimOriginalText: string;
  englishTranslationText: string;
  segments?: TranscriptSegment[];
}): Promise<StructuredClinicalAnalysis> {
  const original = params.verbatimOriginalText.trim();
  const english = params.englishTranslationText.trim();

  if (!original && !english) {
    throw new TranscriptionServiceError(
      'Cannot generate structured clinical documentation from an empty transcript.',
      400,
      'EMPTY_TRANSCRIPT'
    );
  }

  const ai = createGeminiClient();
  const clinicalContext = getConsultationContext(params.consultationType);

  const segmentContext =
    params.segments && params.segments.length > 0
      ? params.segments
          .map(
            (s) =>
              `[${s.timestamp}] ${s.speakerLabel}: ${s.originalText} | EN: ${s.englishTranslation}${
                s.uncertain && !s.verifiedByDoctor ? ' [UNCERTAIN]' : ''
              }`
          )
          .join('\n')
      : '';

  try {
    const { result: response } = await callWithHighDemandFallback((modelName) =>
      ai.models.generateContent({
        model: modelName,
        contents: [
          `Consultation Type: ${clinicalContext}`,
          `Language: ${getLanguageHint(params.language)}`,
          '',
          'CLINICIAN-VERIFIED VERBATIM TRANSCRIPT (ORIGINAL LANGUAGE):',
          original || '(not provided)',
          '',
          'CLINICIAN-VERIFIED ENGLISH TRANSLATION:',
          english || '(not provided)',
          segmentContext ? `\nSEGMENTED TIMELINE:\n${segmentContext}` : '',
        ].join('\n'),
        config: {
          systemInstruction: [
            'You are a hospital clinical documentation assistant in India generating structured inpatient notes strictly from a clinician-verified transcript.',
            'NON-NEGOTIABLE CLINICAL SAFETY RULES:',
            '1. ONLY include clinical conditions, procedures, treatment plans, risks, complications, and patient/family questions that are EXPLICITLY present in the verified transcript above.',
            '2. NEVER infer, assume, or add any complication, risk, drug dosage, or clinical explanation that is absent from the transcript. If no risks were mentioned in the transcript, return an empty risksAndComplications array.',
            '3. Every item in risksAndComplications and patientAndRelativeQuestions MUST cite an exact supporting sourceQuote from the transcript and a timestamp (or "Transcript" if unsegmented).',
            '4. Preserve exact drug names, dosages, investigations, and anatomical terms verbatim from the verified transcript.',
            '5. In importantInfoNotCaptured, note clinically relevant documentation items not captured in this transcript (such as anaesthesia plan, fasting instructions, alternatives, or follow-up timing if relevant to the consultation type and absent from the transcript), AND phrase them neutrally without claiming the doctor failed to explain them verbally.',
            '6. Never claim legal consent certification or clinical validation.',
          ].join('\n'),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              procedureOrConditionDiscussed: { type: Type.STRING },
              treatmentPlanExplained: { type: Type.STRING },
              doctorExplanationSummary: { type: Type.STRING },
              risksAndComplications: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    risk: { type: Type.STRING },
                    sourceTimestamp: { type: Type.STRING },
                    sourceQuote: { type: Type.STRING },
                  },
                  required: ['id', 'risk', 'sourceTimestamp', 'sourceQuote'],
                },
              },
              patientAndRelativeQuestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    askedBy: { type: Type.STRING },
                    question: { type: Type.STRING },
                    doctorResponseSummary: { type: Type.STRING },
                    sourceTimestamp: { type: Type.STRING },
                    addressed: { type: Type.BOOLEAN },
                  },
                  required: [
                    'id',
                    'askedBy',
                    'question',
                    'doctorResponseSummary',
                    'sourceTimestamp',
                    'addressed',
                  ],
                },
              },
              importantInfoNotCaptured: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    category: { type: Type.STRING },
                    description: { type: Type.STRING },
                    resolved: { type: Type.BOOLEAN },
                  },
                  required: ['id', 'category', 'description', 'resolved'],
                },
              },
            },
            required: [
              'procedureOrConditionDiscussed',
              'treatmentPlanExplained',
              'doctorExplanationSummary',
              'risksAndComplications',
              'patientAndRelativeQuestions',
              'importantInfoNotCaptured',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<
      Omit<
        StructuredClinicalAnalysis,
        'generatedBy' | 'generatedAt' | 'clinicianSafetyNotice'
      >
    >;

    return {
      generatedBy: 'gemini_api',
      generatedAt: new Date().toISOString(),
      procedureOrConditionDiscussed:
        parsed.procedureOrConditionDiscussed?.trim() ||
        'Not clearly specified in the verified transcript.',
      treatmentPlanExplained:
        parsed.treatmentPlanExplained?.trim() ||
        'Not clearly specified in the verified transcript.',
      doctorExplanationSummary:
        parsed.doctorExplanationSummary?.trim() ||
        'Generated from clinician-verified audio transcript.',
      risksAndComplications: Array.isArray(parsed.risksAndComplications)
        ? parsed.risksAndComplications.slice(0, 50).map((r, idx) => ({
            id: r.id?.trim() || `r-ai-${idx + 1}`,
            risk: r.risk?.trim() || '',
            sourceTimestamp: r.sourceTimestamp?.trim() || 'Transcript',
            sourceQuote: r.sourceQuote?.trim() || '',
            verified: false,
          }))
        : [],
      patientAndRelativeQuestions: Array.isArray(
        parsed.patientAndRelativeQuestions
      )
        ? parsed.patientAndRelativeQuestions.slice(0, 50).map((q, idx) => ({
            id: q.id?.trim() || `q-ai-${idx + 1}`,
            askedBy: q.askedBy === 'Relative' ? 'Relative' : 'Patient',
            question: q.question?.trim() || '',
            doctorResponseSummary: q.doctorResponseSummary?.trim() || '',
            sourceTimestamp: q.sourceTimestamp?.trim() || 'Transcript',
            addressed: Boolean(q.addressed),
            verified: false,
          }))
        : [],
      importantInfoNotCaptured: Array.isArray(parsed.importantInfoNotCaptured)
        ? parsed.importantInfoNotCaptured.slice(0, 50).map((m, idx) => ({
            id: m.id?.trim() || `m-ai-${idx + 1}`,
            category:
              m.category === 'Clinical Detail' ||
              m.category === 'Consent Clarity' ||
              m.category === 'Audio Uncertainty' ||
              m.category === 'Follow-up Required'
                ? m.category
                : 'Clinical Detail',
            description: m.description?.trim() || '',
            resolved: false,
          }))
        : [],
      clinicianSafetyNotice:
        'Structured documentation generated strictly from the clinician-verified audio transcript. Risks are never inferred beyond transcript evidence; missing documentation does not prove an explanation was omitted verbally. Clinician verification and explicit approval remain mandatory.',
    };
  } catch (error) {
    throw mapGeminiError(
      error,
      'Failed to generate structured clinical summary from the verified transcript.'
    );
  }
}
