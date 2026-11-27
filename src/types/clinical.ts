export type ConsultationType =
  | 'surgical_consent'
  | 'icu_assessment'
  | 'general_inpatient';

export type SpokenLanguage = 'ta' | 'en' | 'ta-en';

export type ReviewStatus = 'pending_review' | 'in_review' | 'approved';

export type SpeakerRole = 'Doctor' | 'Patient' | 'Relative' | 'Nurse';

export type PatientGender = 'Male' | 'Female' | 'Other / Unspecified';

export type ConsentProvider =
  | 'Patient'
  | 'Authorised Representative'
  | 'Patient & Family';

export type TranscriptSource =
  | 'untranscribed_mic_audio'
  | 'gemini_audio_transcription'
  | 'simulated_demonstration'
  | 'manual_entry';

export interface TranscriptSegment {
  id: string;
  timestamp: string;
  speaker: SpeakerRole;
  speakerLabel: string;
  originalText: string;
  englishTranslation: string;
  uncertain: boolean;
  uncertaintyReason?: string;
  verifiedByDoctor?: boolean;
}

export interface UncertainPassageSummary {
  id: string;
  timestamp: string;
  excerpt: string;
  reason: string;
}

export interface TranscriptionStatusResponse {
  configured: boolean;
  maxFileSizeBytes: number;
  supportedMimeTypes: string[];
  transcriptionModel: string;
}

export interface AudioTranscriptionResponse {
  model: string;
  mimeType: string;
  sizeBytes: number;
  transcribedAt: string;
  verbatimTranscript: string;
  englishTranslation: string;
  segments: TranscriptSegment[];
  uncertainPassages: UncertainPassageSummary[];
  detectedLanguageNote: string;
}

export interface RiskMention {
  id: string;
  risk: string;
  sourceTimestamp: string;
  sourceQuote: string;
  verified?: boolean;
}

export interface PatientQuestion {
  id: string;
  askedBy: 'Patient' | 'Relative';
  question: string;
  doctorResponseSummary: string;
  sourceTimestamp: string;
  addressed: boolean;
  verified?: boolean;
}

export interface MissingInfoFlag {
  id: string;
  category:
    | 'Clinical Detail'
    | 'Consent Clarity'
    | 'Audio Uncertainty'
    | 'Follow-up Required';
  description: string;
  resolved: boolean;
  resolutionNote?: string;
}

export interface StructuredClinicalAnalysis {
  generatedBy:
    | 'simulated_prototype_engine'
    | 'gemini_api'
    | 'pending_transcription'
    | 'manual_clinician_entry';
  generatedAt: string;
  procedureOrConditionDiscussed: string;
  treatmentPlanExplained: string;
  doctorExplanationSummary: string;
  risksAndComplications: RiskMention[];
  patientAndRelativeQuestions: PatientQuestion[];
  importantInfoNotCaptured: MissingInfoFlag[];
  clinicianSafetyNotice: string;
}

export interface ConsentCaptureMetadata {
  explicitPatientConsentConfirmed: boolean;
  consentGivenBy: ConsentProvider;
  confirmedBy: string;
  confirmedAt: string;
  consentNote?: string;
  participantsPresent: string[];
}

export interface AudioRecordingMetadata {
  capturedLocally: boolean;
  mimeType?: string;
  sizeBytes?: number;
  transcribed: boolean;
  transcriptionModel?: string;
  transcribedAt?: string;
}

export interface DoctorReviewMetadata {
  reviewedBy?: string;
  reviewedAt?: string;
  clinicianNotes: string;
  clinicianAttestationConfirmed: boolean;
  lastEditedAt?: string;
}

export interface ConsultationRecord {
  id: string;
  encounterId: string;
  syntheticPatientId: string;
  patientAge: number;
  patientGender: PatientGender;
  patientAgeSex: string;
  wardBed: string;
  doctorName: string;
  department: string;
  consultationType: ConsultationType;
  language: SpokenLanguage;
  createdAt: string;
  durationSeconds: number;
  audioCaptureMode:
    | 'browser_microphone'
    | 'browser_microphone_transcribed'
    | 'simulated_demo_transcript';
  transcriptSource: TranscriptSource;
  audioMeta?: AudioRecordingMetadata;
  consent: ConsentCaptureMetadata;
  reviewStatus: ReviewStatus;
  transcript: TranscriptSegment[];
  verbatimOriginalText?: string;
  englishTranslationText?: string;
  analysis: StructuredClinicalAnalysis;
  review: DoctorReviewMetadata;
}

export interface DashboardSummary {
  totalConsultations: number;
  pendingDoctorReviews: number;
  inReviewCount: number;
  completedRecords: number;
  unresolvedSafetyFlags: number;
  recentEncounters: ConsultationRecord[];
}

export interface VerifiedTranscriptionInput {
  verbatimOriginalText: string;
  englishTranslationText: string;
  segments: TranscriptSegment[];
  verifiedByClinician: boolean;
  generateSummaryFromVerifiedTranscript: boolean;
  transcriptionModel?: string;
  transcribedAt?: string;
}

export interface CreateConsultationPayload {
  syntheticPatientId: string;
  patientAge: number;
  patientGender: PatientGender;
  wardBed: string;
  doctorName: string;
  department: string;
  consultationType: ConsultationType;
  language: SpokenLanguage;
  explicitPatientConsentConfirmed: boolean;
  consentGivenBy: ConsentProvider;
  consentNote?: string;
  participantsPresent: string[];
  durationSeconds: number;
  audioCaptureMode:
    | 'browser_microphone'
    | 'browser_microphone_transcribed'
    | 'simulated_demo_transcript';
  audioMeta?: AudioRecordingMetadata;
  transcribedPayload?: VerifiedTranscriptionInput;
}

export interface UpdateConsultationPayload {
  reviewStatus?: ReviewStatus;
  procedureOrConditionDiscussed?: string;
  treatmentPlanExplained?: string;
  doctorExplanationSummary?: string;
  risksAndComplications?: RiskMention[];
  patientAndRelativeQuestions?: PatientQuestion[];
  importantInfoNotCaptured?: MissingInfoFlag[];
  transcript?: TranscriptSegment[];
  verbatimOriginalText?: string;
  englishTranslationText?: string;
  transcriptSource?: TranscriptSource;
  clinicianNotes?: string;
  reviewedBy?: string;
  clinicianAttestationConfirmed?: boolean;
}

export const CONSULTATION_TYPE_LABELS: Record<ConsultationType, string> = {
  surgical_consent: 'Surgical Consent Discussion',
  icu_assessment: 'ICU Family Assessment',
  general_inpatient: 'General Inpatient Ward Round',
};

export const LANGUAGE_LABELS: Record<SpokenLanguage, string> = {
  ta: 'Tamil',
  en: 'English',
  'ta-en': 'Tamil-English Mixed',
};

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pending_review: 'Pending Review',
  in_review: 'In Review',
  approved: 'Approved',
};
