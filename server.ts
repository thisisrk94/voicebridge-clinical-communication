import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ConsentProvider,
  ConsultationRecord,
  ConsultationType,
  CreateConsultationPayload,
  PatientGender,
  ReviewStatus,
  SpokenLanguage,
  StructuredClinicalAnalysis,
  TranscriptSegment,
  TranscriptSource,
  UpdateConsultationPayload,
} from './src/types/clinical.ts';
import { consultationStore } from './server/data/store.ts';
import { createUntranscribedAnalysis } from './server/data/scenarios.ts';
import {
  geminiClinicalProvider,
  simulatedClinicalProvider,
} from './server/services/analysisProvider.ts';
import {
  generateSummaryFromVerifiedTranscript,
  getActiveTranscriptionModel,
  isGeminiApiConfigured,
  MAX_AUDIO_FILE_BYTES,
  normalizeAudioMimeType,
  SUPPORTED_AUDIO_MIME_TYPES,
  transcribeClinicalAudio,
  TRANSCRIPTION_MODEL,
  TranscriptionServiceError,
} from './server/services/transcriptionService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_TYPES = new Set<ConsultationType>([
  'surgical_consent',
  'icu_assessment',
  'general_inpatient',
]);
const VALID_LANGUAGES = new Set<SpokenLanguage>(['ta', 'en', 'ta-en']);
const VALID_STATUSES = new Set<ReviewStatus>([
  'pending_review',
  'in_review',
  'approved',
]);
const VALID_GENDERS = new Set<PatientGender>([
  'Male',
  'Female',
  'Other / Unspecified',
]);
const VALID_CONSENT_PROVIDERS = new Set<ConsentProvider>([
  'Patient',
  'Authorised Representative',
  'Patient & Family',
]);
const VALID_TRANSCRIPT_SOURCES = new Set<TranscriptSource>([
  'untranscribed_mic_audio',
  'gemini_audio_transcription',
  'simulated_demonstration',
  'manual_entry',
]);

function sanitizeText(value: unknown, maxLength = 2000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function sanitizeSegments(raw: unknown): TranscriptSegment[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 200).map((seg, idx) => {
    const item = (seg ?? {}) as Partial<TranscriptSegment>;
    return {
      id: sanitizeText(item.id, 40) || `seg-${idx + 1}`,
      timestamp: sanitizeText(item.timestamp, 16) || '00:00',
      speaker:
        item.speaker === 'Doctor' ||
        item.speaker === 'Patient' ||
        item.speaker === 'Relative' ||
        item.speaker === 'Nurse'
          ? item.speaker
          : 'Doctor',
      speakerLabel: sanitizeText(item.speakerLabel, 60) || 'Speaker',
      originalText: sanitizeText(item.originalText, 3000),
      englishTranslation: sanitizeText(item.englishTranslation, 3000),
      uncertain: Boolean(item.uncertain),
      uncertaintyReason: item.uncertaintyReason
        ? sanitizeText(item.uncertaintyReason, 300)
        : undefined,
      verifiedByDoctor: Boolean(item.verifiedByDoctor),
    };
  });
}

function createManualSummaryShell(
  consultationType: ConsultationType
): StructuredClinicalAnalysis {
  const label =
    consultationType === 'surgical_consent'
      ? 'Surgical Consent Discussion'
      : consultationType === 'icu_assessment'
      ? 'ICU Family Assessment'
      : 'General Inpatient Ward Round';

  return {
    generatedBy: 'manual_clinician_entry',
    generatedAt: new Date().toISOString(),
    procedureOrConditionDiscussed: `${label} — verified transcript saved; clinician may enter clinical details or generate structured summary from the verified transcript.`,
    treatmentPlanExplained: 'Pending clinician documentation or verified-transcript summary generation.',
    doctorExplanationSummary:
      'Verified transcript and English translation saved without automated summary generation.',
    risksAndComplications: [],
    patientAndRelativeQuestions: [],
    importantInfoNotCaptured: [],
    clinicianSafetyNotice:
      'Real audio transcript verified by clinician. Structured summary has not been auto-generated yet; clinician may edit fields directly or trigger summary generation strictly from the verified transcript.',
  };
}

async function createApp() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');

  // Dedicated binary audio upload endpoint for real Gemini speech-to-text transcription
  // Mounted BEFORE express.json so raw audio Blobs are streamed directly as Buffer
  app.post(
    '/api/transcribe',
    (req: Request, res: Response, next: NextFunction) => {
      const rawParser = express.raw({
        type: () => true,
        limit: `${MAX_AUDIO_FILE_BYTES + 256 * 1024}b`,
      });
      rawParser(req, res, (err: unknown) => {
        if (err) {
          const errObj = err as { type?: string; status?: number };
          if (errObj.type === 'entity.too.large' || errObj.status === 413) {
            res.status(413).json({
              error:
                'Recorded audio exceeds the 15 MB upload limit. Please record a shorter audio clip.',
              code: 'AUDIO_TOO_LARGE',
            });
            return;
          }
          res.status(400).json({
            error: 'Unable to read uploaded audio stream.',
            code: 'AUDIO_STREAM_ERROR',
          });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      try {
        if (!isGeminiApiConfigured()) {
          res.status(503).json({
            error:
              'Real audio transcription is unavailable because GEMINI_API_KEY is not configured in the server environment.',
            code: 'API_KEY_NOT_CONFIGURED',
          });
          return;
        }

        const audioBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (audioBuffer.length === 0) {
          res.status(400).json({
            error: 'No audio data received. Please record audio before clicking Transcribe Audio.',
            code: 'EMPTY_AUDIO',
          });
          return;
        }

        if (audioBuffer.length > MAX_AUDIO_FILE_BYTES) {
          res.status(413).json({
            error: 'Recorded audio exceeds the 15 MB upload limit.',
            code: 'AUDIO_TOO_LARGE',
          });
          return;
        }

        const rawContentType =
          typeof req.headers['content-type'] === 'string'
            ? req.headers['content-type']
            : '';
        const normalizedMime = normalizeAudioMimeType(rawContentType);
        if (!normalizedMime) {
          res.status(415).json({
            error: `Unsupported audio format "${rawContentType || 'unknown'}". Supported audio formats: WebM, OGG, MP4, MP3, WAV, FLAC, AAC.`,
            code: 'UNSUPPORTED_AUDIO_FORMAT',
          });
          return;
        }

        const langParam =
          typeof req.query.language === 'string' ? req.query.language : 'ta-en';
        const typeParam =
          typeof req.query.type === 'string' ? req.query.type : 'surgical_consent';

        const language: SpokenLanguage = VALID_LANGUAGES.has(
          langParam as SpokenLanguage
        )
          ? (langParam as SpokenLanguage)
          : 'ta-en';
        const consultationType: ConsultationType = VALID_TYPES.has(
          typeParam as ConsultationType
        )
          ? (typeParam as ConsultationType)
          : 'surgical_consent';

        const result = await transcribeClinicalAudio({
          audioBuffer,
          mimeType: normalizedMime,
          language,
          consultationType,
        });

        res.json(result);
      } catch (error) {
        if (error instanceof TranscriptionServiceError) {
          res.status(error.statusCode).json({
            error: error.message,
            code: error.code,
          });
          return;
        }
        res.status(500).json({
          error: 'Unexpected error during audio transcription. Your local recording is still preserved.',
          code: 'TRANSCRIPTION_FAILED',
        });
      }
    }
  );

  app.use(express.json({ limit: '2mb' }));

  // Health check endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'voicebridge-clinical-assistant',
      mode: 'demonstration_prototype',
      timestamp: new Date().toISOString(),
    });
  });

  // Transcription capability status (never exposes API keys)
  app.get('/api/transcription/status', (_req: Request, res: Response) => {
    res.json({
      configured: isGeminiApiConfigured(),
      maxFileSizeBytes: MAX_AUDIO_FILE_BYTES,
      supportedMimeTypes: [...SUPPORTED_AUDIO_MIME_TYPES],
      transcriptionModel: getActiveTranscriptionModel(),
    });
  });

  // Dashboard metrics and recent encounters
  app.get('/api/dashboard', (_req: Request, res: Response) => {
    const summary = consultationStore.getDashboardSummary();
    res.json(summary);
  });

  // List consultations with optional filters
  app.get('/api/consultations', (req: Request, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const language = typeof req.query.language === 'string' ? req.query.language : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const records = consultationStore.list({ status, type, language, search });
    res.json({ records });
  });

  // Preview a clearly labelled simulated demonstration scenario without creating a record
  app.get('/api/demo-transcript', async (req: Request, res: Response) => {
    const typeParam = typeof req.query.type === 'string' ? req.query.type : 'surgical_consent';
    const langParam = typeof req.query.language === 'string' ? req.query.language : 'ta-en';

    const consultationType = VALID_TYPES.has(typeParam as ConsultationType)
      ? (typeParam as ConsultationType)
      : 'surgical_consent';
    const language = VALID_LANGUAGES.has(langParam as SpokenLanguage)
      ? (langParam as SpokenLanguage)
      : 'ta-en';

    const generated = await simulatedClinicalProvider.generateDocumentation({
      consultationType,
      language,
    });
    res.json({
      isSimulated: true,
      consultationType,
      language,
      transcript: generated.transcript,
      analysis: generated.analysis,
    });
  });

  // Reset local synthetic demonstration records to default seed state
  app.post('/api/consultations/reset-demo', (_req: Request, res: Response) => {
    const records = consultationStore.resetDemoData();
    res.json({ records });
  });

  // Fetch single consultation record
  app.get('/api/consultations/:id', (req: Request, res: Response) => {
    const id = sanitizeText(req.params.id, 64);
    const record = consultationStore.getById(id);
    if (!record) {
      res.status(404).json({ error: 'Consultation record not found.' });
      return;
    }
    res.json({ record });
  });

  // Create a new consultation encounter
  // Strictly separates untranscribed mic audio, real Gemini-transcribed audio, and simulated demo transcripts
  app.post('/api/consultations', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<CreateConsultationPayload>;

      const syntheticPatientId = sanitizeText(body.syntheticPatientId, 40);
      const rawAge = Number(body.patientAge);
      const patientAge =
        Number.isFinite(rawAge) && rawAge >= 0 && rawAge <= 120
          ? Math.round(rawAge)
          : 55;
      const patientGender: PatientGender =
        body.patientGender && VALID_GENDERS.has(body.patientGender)
          ? body.patientGender
          : 'Male';
      const patientAgeSex = `${patientAge}Y / ${patientGender}`;

      const wardBed = sanitizeText(body.wardBed, 80) || 'Inpatient Ward';
      const doctorName = sanitizeText(body.doctorName, 100);
      const department = sanitizeText(body.department, 80);
      const consultationType = body.consultationType;
      const language = body.language;
      const explicitConsent = body.explicitPatientConsentConfirmed === true;
      const consentGivenBy: ConsentProvider =
        body.consentGivenBy && VALID_CONSENT_PROVIDERS.has(body.consentGivenBy)
          ? body.consentGivenBy
          : 'Patient';
      const consentNote = sanitizeText(body.consentNote, 500);

      const audioCaptureMode: ConsultationRecord['audioCaptureMode'] =
        body.audioCaptureMode === 'browser_microphone'
          ? 'browser_microphone'
          : body.audioCaptureMode === 'browser_microphone_transcribed'
          ? 'browser_microphone_transcribed'
          : 'simulated_demo_transcript';

      const durationSeconds =
        typeof body.durationSeconds === 'number' &&
        Number.isFinite(body.durationSeconds) &&
        body.durationSeconds >= 0 &&
        body.durationSeconds <= 14400
          ? Math.round(body.durationSeconds)
          : 0;

      const participantsPresent = Array.isArray(body.participantsPresent)
        ? body.participantsPresent
            .map((p) => sanitizeText(p, 60))
            .filter((p) => p.length > 0)
            .slice(0, 10)
        : ['Patient'];

      if (!syntheticPatientId || !doctorName || !department) {
        res.status(400).json({
          error: 'Synthetic patient ID, doctor name, and department are required.',
        });
        return;
      }

      if (!consultationType || !VALID_TYPES.has(consultationType)) {
        res.status(400).json({ error: 'Invalid consultation type.' });
        return;
      }

      if (!language || !VALID_LANGUAGES.has(language)) {
        res.status(400).json({ error: 'Invalid spoken language selection.' });
        return;
      }

      if (!explicitConsent) {
        res.status(400).json({
          error:
            'Explicit consent from the patient or authorised representative is mandatory before documenting a consultation.',
        });
        return;
      }

      const { id, encounterId } = consultationStore.nextEncounterNumber();
      const now = new Date().toISOString();

      let transcript: TranscriptSegment[] = [];
      let verbatimOriginalText: string | undefined;
      let englishTranslationText: string | undefined;
      let analysis: StructuredClinicalAnalysis;
      let transcriptSource: TranscriptSource;
      let audioMeta: ConsultationRecord['audioMeta'];

      if (audioCaptureMode === 'browser_microphone') {
        // Honest untranscribed microphone audio — never fabricate transcript
        transcriptSource = 'untranscribed_mic_audio';
        transcript = [];
        analysis = createUntranscribedAnalysis(consultationType);
        audioMeta = {
          capturedLocally: true,
          mimeType: sanitizeText(body.audioMeta?.mimeType, 60) || 'audio/webm',
          sizeBytes:
            typeof body.audioMeta?.sizeBytes === 'number' &&
            Number.isFinite(body.audioMeta.sizeBytes) &&
            body.audioMeta.sizeBytes >= 0
              ? Math.round(body.audioMeta.sizeBytes)
              : undefined,
          transcribed: false,
        };
      } else if (audioCaptureMode === 'browser_microphone_transcribed') {
        const tx = body.transcribedPayload;
        const origText = sanitizeText(tx?.verbatimOriginalText, 25000);
        const engText = sanitizeText(tx?.englishTranslationText, 25000);

        if (!tx || (!origText && !engText)) {
          res.status(400).json({
            error:
              'Transcribed original-language text or English translation is required for a transcribed consultation.',
          });
          return;
        }

        if (tx.generateSummaryFromVerifiedTranscript && !tx.verifiedByClinician) {
          res.status(400).json({
            error:
              'Clinician review and verification of the transcript and translation is required before generating structured clinical documentation.',
          });
          return;
        }

        transcriptSource = 'gemini_audio_transcription';
        verbatimOriginalText = origText;
        englishTranslationText = engText;

        const cleanSegments = sanitizeSegments(tx.segments);
        transcript =
          cleanSegments.length > 0
            ? cleanSegments.map((seg) => ({
                ...seg,
                verifiedByDoctor: Boolean(tx.verifiedByClinician || seg.verifiedByDoctor),
              }))
            : [
                {
                  id: 'seg-tx-1',
                  timestamp: '00:00',
                  speaker: 'Doctor',
                  speakerLabel: doctorName,
                  originalText: origText,
                  englishTranslation: engText || origText,
                  uncertain:
                    origText.toLowerCase().includes('[unclear') ||
                    origText.toLowerCase().includes('[unintelligible'),
                  verifiedByDoctor: Boolean(tx.verifiedByClinician),
                },
              ];

        audioMeta = {
          capturedLocally: true,
          mimeType: sanitizeText(body.audioMeta?.mimeType, 60) || 'audio/webm',
          sizeBytes:
            typeof body.audioMeta?.sizeBytes === 'number' &&
            Number.isFinite(body.audioMeta.sizeBytes) &&
            body.audioMeta.sizeBytes >= 0
              ? Math.round(body.audioMeta.sizeBytes)
              : undefined,
          transcribed: true,
          transcriptionModel:
            sanitizeText(tx.transcriptionModel, 60) || TRANSCRIPTION_MODEL,
          transcribedAt: sanitizeText(tx.transcribedAt, 40) || now,
        };

        if (tx.generateSummaryFromVerifiedTranscript) {
          analysis = await generateSummaryFromVerifiedTranscript({
            consultationType,
            language,
            verbatimOriginalText: origText,
            englishTranslationText: engText,
            segments: transcript,
          });
        } else {
          analysis = createManualSummaryShell(consultationType);
        }
      } else {
        // Clearly separate simulated demonstration transcript
        transcriptSource = 'simulated_demonstration';
        const generated = await simulatedClinicalProvider.generateDocumentation({
          consultationType,
          language,
        });
        transcript = generated.transcript;
        verbatimOriginalText = generated.transcript
          .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.originalText}`)
          .join('\n');
        englishTranslationText = generated.transcript
          .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.englishTranslation}`)
          .join('\n');
        analysis = generated.analysis;
        audioMeta = {
          capturedLocally: false,
          transcribed: false,
        };
      }

      const newRecord: ConsultationRecord = {
        id,
        encounterId,
        syntheticPatientId,
        patientAge,
        patientGender,
        patientAgeSex,
        wardBed,
        doctorName,
        department,
        consultationType,
        language,
        createdAt: now,
        durationSeconds,
        audioCaptureMode,
        transcriptSource,
        audioMeta,
        consent: {
          explicitPatientConsentConfirmed: true,
          consentGivenBy,
          confirmedBy: doctorName,
          confirmedAt: now,
          consentNote:
            consentNote ||
            `Explicit verbal consent confirmed by ${consentGivenBy} prior to consultation documentation.`,
          participantsPresent:
            participantsPresent.length > 0 ? participantsPresent : ['Patient'],
        },
        reviewStatus: 'pending_review',
        transcript,
        verbatimOriginalText,
        englishTranslationText,
        analysis,
        review: {
          clinicianNotes: '',
          clinicianAttestationConfirmed: false,
        },
      };

      consultationStore.create(newRecord);
      res.status(201).json({ record: newRecord });
    } catch (error) {
      if (error instanceof TranscriptionServiceError) {
        res.status(error.statusCode).json({
          error: error.message,
          code: error.code,
        });
        return;
      }
      res.status(500).json({ error: 'Failed to create consultation record.' });
    }
  });

  // Generate structured clinical documentation STRICTLY from clinician-verified transcript & translation
  app.post('/api/consultations/:id/generate-summary', async (req: Request, res: Response) => {
    try {
      const id = sanitizeText(req.params.id, 64);
      const existing = consultationStore.getById(id);
      if (!existing) {
        res.status(404).json({ error: 'Consultation record not found.' });
        return;
      }

      const body = req.body as {
        verifiedTranscriptConfirmed?: boolean;
        verbatimOriginalText?: string;
        englishTranslationText?: string;
        transcript?: TranscriptSegment[];
      };

      if (body.verifiedTranscriptConfirmed !== true) {
        res.status(400).json({
          error:
            'Confirm that you have reviewed and edited the transcript before generating structured clinical documentation.',
        });
        return;
      }

      const nextSegments = Array.isArray(body.transcript)
        ? sanitizeSegments(body.transcript)
        : existing.transcript;

      const origText =
        typeof body.verbatimOriginalText === 'string' &&
        body.verbatimOriginalText.trim().length > 0
          ? sanitizeText(body.verbatimOriginalText, 25000)
          : nextSegments
              .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.originalText}`)
              .join('\n');

      const engText =
        typeof body.englishTranslationText === 'string' &&
        body.englishTranslationText.trim().length > 0
          ? sanitizeText(body.englishTranslationText, 25000)
          : nextSegments
              .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.englishTranslation}`)
              .join('\n');

      if (!origText && !engText) {
        res.status(400).json({
          error:
            'Cannot generate clinical summary without a verified transcript. Transcribe audio or enter statements first.',
        });
        return;
      }

      const generatedAnalysis = await generateSummaryFromVerifiedTranscript({
        consultationType: existing.consultationType,
        language: existing.language,
        verbatimOriginalText: origText,
        englishTranslationText: engText,
        segments: nextSegments,
      });

      const updated = consultationStore.update(id, (current) => ({
        ...current,
        transcript: nextSegments,
        verbatimOriginalText: origText,
        englishTranslationText: engText,
        analysis: generatedAnalysis,
        reviewStatus: 'in_review',
        review: {
          ...current.review,
          clinicianAttestationConfirmed: false,
          lastEditedAt: new Date().toISOString(),
        },
      }));

      res.json({ record: updated });
    } catch (error) {
      if (error instanceof TranscriptionServiceError) {
        res.status(error.statusCode).json({
          error: error.message,
          code: error.code,
        });
        return;
      }
      res.status(500).json({
        error: 'Unable to generate structured clinical summary from verified transcript.',
      });
    }
  });

  // Explicitly load clearly labelled simulated demonstration transcript onto an untranscribed encounter for testing
  app.post('/api/consultations/:id/load-demo-transcript', async (req: Request, res: Response) => {
    const id = sanitizeText(req.params.id, 64);
    const existing = consultationStore.getById(id);
    if (!existing) {
      res.status(404).json({ error: 'Consultation record not found.' });
      return;
    }

    const generated = await simulatedClinicalProvider.generateDocumentation({
      consultationType: existing.consultationType,
      language: existing.language,
    });

    const updated = consultationStore.update(id, (current) => ({
      ...current,
      transcriptSource: 'simulated_demonstration',
      transcript: generated.transcript,
      verbatimOriginalText: generated.transcript
        .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.originalText}`)
        .join('\n'),
      englishTranslationText: generated.transcript
        .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.englishTranslation}`)
        .join('\n'),
      analysis: generated.analysis,
      reviewStatus: 'in_review',
      review: {
        ...current.review,
        clinicianAttestationConfirmed: false,
        lastEditedAt: new Date().toISOString(),
      },
    }));

    res.json({ record: updated });
  });

  // Legacy Gemini re-analysis route (kept compatible)
  app.post('/api/consultations/:id/reanalyze-gemini', async (req: Request, res: Response) => {
    try {
      if (!isGeminiApiConfigured()) {
        res.status(503).json({
          error:
            'Gemini clinical analysis is unavailable because GEMINI_API_KEY is not configured in the server environment.',
          code: 'API_KEY_NOT_CONFIGURED',
        });
        return;
      }
      const id = sanitizeText(req.params.id, 64);
      const record = consultationStore.getById(id);
      if (!record) {
        res.status(404).json({ error: 'Consultation record not found.' });
        return;
      }

      const result = await geminiClinicalProvider.generateDocumentation({
        consultationType: record.consultationType,
        language: record.language,
        existingTranscript: record.transcript,
      });

      const updated = consultationStore.update(id, (current) => ({
        ...current,
        analysis: result.analysis,
        reviewStatus: 'in_review',
        review: {
          ...current.review,
          clinicianAttestationConfirmed: false,
          lastEditedAt: new Date().toISOString(),
        },
      }));

      res.json({ record: updated });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to run Gemini clinical analysis.';
      res.status(400).json({ error: message });
    }
  });

  // Doctor review, edit, verification, and approval endpoint
  app.patch('/api/consultations/:id', (req: Request, res: Response) => {
    const id = sanitizeText(req.params.id, 64);
    const existing = consultationStore.getById(id);
    if (!existing) {
      res.status(404).json({ error: 'Consultation record not found.' });
      return;
    }

    const body = req.body as Partial<UpdateConsultationPayload>;

    if (body.reviewStatus !== undefined && !VALID_STATUSES.has(body.reviewStatus)) {
      res.status(400).json({ error: 'Invalid review status.' });
      return;
    }

    const nextAttestation =
      typeof body.clinicianAttestationConfirmed === 'boolean'
        ? body.clinicianAttestationConfirmed
        : existing.review.clinicianAttestationConfirmed;

    if (body.reviewStatus === 'approved' && !nextAttestation) {
      res.status(400).json({
        error:
          'Explicit clinician attestation is required before approving a consultation record.',
      });
      return;
    }

    const now = new Date().toISOString();

    const updated = consultationStore.update(id, (current) => {
      const nextStatus: ReviewStatus = body.reviewStatus ?? current.reviewStatus;
      const nextReviewer =
        sanitizeText(body.reviewedBy, 100) ||
        current.review.reviewedBy ||
        current.doctorName;

      const nextTranscriptSource: TranscriptSource =
        body.transcriptSource && VALID_TRANSCRIPT_SOURCES.has(body.transcriptSource)
          ? body.transcriptSource
          : current.transcriptSource;

      return {
        ...current,
        reviewStatus: nextStatus,
        transcriptSource: nextTranscriptSource,
        verbatimOriginalText:
          typeof body.verbatimOriginalText === 'string'
            ? sanitizeText(body.verbatimOriginalText, 25000)
            : current.verbatimOriginalText,
        englishTranslationText:
          typeof body.englishTranslationText === 'string'
            ? sanitizeText(body.englishTranslationText, 25000)
            : current.englishTranslationText,
        transcript: Array.isArray(body.transcript)
          ? sanitizeSegments(body.transcript)
          : current.transcript,
        analysis: {
          ...current.analysis,
          procedureOrConditionDiscussed:
            typeof body.procedureOrConditionDiscussed === 'string'
              ? sanitizeText(body.procedureOrConditionDiscussed, 2000)
              : current.analysis.procedureOrConditionDiscussed,
          treatmentPlanExplained:
            typeof body.treatmentPlanExplained === 'string'
              ? sanitizeText(body.treatmentPlanExplained, 2500)
              : current.analysis.treatmentPlanExplained,
          doctorExplanationSummary:
            typeof body.doctorExplanationSummary === 'string'
              ? sanitizeText(body.doctorExplanationSummary, 3000)
              : current.analysis.doctorExplanationSummary,
          risksAndComplications: Array.isArray(body.risksAndComplications)
            ? body.risksAndComplications.slice(0, 50).map((r, idx) => ({
                id: sanitizeText(r.id, 40) || `r-${idx + 1}`,
                risk: sanitizeText(r.risk, 500),
                sourceTimestamp: sanitizeText(r.sourceTimestamp, 24) || '00:00',
                sourceQuote: sanitizeText(r.sourceQuote, 500),
                verified: Boolean(r.verified),
              }))
            : current.analysis.risksAndComplications,
          patientAndRelativeQuestions: Array.isArray(body.patientAndRelativeQuestions)
            ? body.patientAndRelativeQuestions.slice(0, 50).map((q, idx) => ({
                id: sanitizeText(q.id, 40) || `q-${idx + 1}`,
                askedBy: q.askedBy === 'Relative' ? 'Relative' : 'Patient',
                question: sanitizeText(q.question, 500),
                doctorResponseSummary: sanitizeText(q.doctorResponseSummary, 1000),
                sourceTimestamp: sanitizeText(q.sourceTimestamp, 24) || '00:00',
                addressed: Boolean(q.addressed),
                verified: Boolean(q.verified),
              }))
            : current.analysis.patientAndRelativeQuestions,
          importantInfoNotCaptured: Array.isArray(body.importantInfoNotCaptured)
            ? body.importantInfoNotCaptured.slice(0, 50).map((m, idx) => ({
                id: sanitizeText(m.id, 40) || `m-${idx + 1}`,
                category:
                  m.category === 'Clinical Detail' ||
                  m.category === 'Consent Clarity' ||
                  m.category === 'Audio Uncertainty' ||
                  m.category === 'Follow-up Required'
                    ? m.category
                    : 'Clinical Detail',
                description: sanitizeText(m.description, 600),
                resolved: Boolean(m.resolved),
                resolutionNote: m.resolutionNote
                  ? sanitizeText(m.resolutionNote, 400)
                  : undefined,
              }))
            : current.analysis.importantInfoNotCaptured,
        },
        review: {
          ...current.review,
          reviewedBy: nextReviewer,
          clinicianNotes:
            typeof body.clinicianNotes === 'string'
              ? sanitizeText(body.clinicianNotes, 2000)
              : current.review.clinicianNotes,
          clinicianAttestationConfirmed: nextAttestation,
          lastEditedAt: now,
          reviewedAt:
            nextStatus === 'approved' ? now : current.review.reviewedAt,
        },
      };
    });

    res.json({ record: updated });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`VoiceBridge server running at http://0.0.0.0:${port}`);
  });
}

createApp();
