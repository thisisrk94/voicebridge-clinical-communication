import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ConsultationRecord,
  ConsultationType,
  DashboardSummary,
  ReviewStatus,
  SpokenLanguage,
} from '../../src/types/clinical.ts';
import { getSimulatedScenario } from './scenarios.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_PERSISTENCE_PATH = path.resolve(__dirname, 'local-demo-records.json');

function buildInitialSeedRecords(): ConsultationRecord[] {
  return [
    (() => {
      const scenario = getSimulatedScenario('surgical_consent', 'ta-en');
      return {
        id: 'cons-4108',
        encounterId: 'ENC-2026-4108',
        syntheticPatientId: 'SYN-PT-7824',
        patientAge: 58,
        patientGender: 'Male' as const,
        patientAgeSex: '58Y / Male',
        wardBed: 'Surgical Ward 4B · Bed 12',
        doctorName: 'Dr. Karthik Subramanian',
        department: 'General Surgery',
        consultationType: 'surgical_consent' as ConsultationType,
        language: 'ta-en' as SpokenLanguage,
        createdAt: '2026-11-26T16:40:00.000Z',
        durationSeconds: 158,
        audioCaptureMode: 'simulated_demo_transcript' as const,
        transcriptSource: 'simulated_demonstration' as const,
        consent: {
          explicitPatientConsentConfirmed: true,
          consentGivenBy: 'Patient & Family' as const,
          confirmedBy: 'Dr. Karthik Subramanian',
          confirmedAt: '2026-11-26T16:39:15.000Z',
          consentNote:
            'Verbal consent obtained from patient and son in Tamil before initiating demonstration documentation.',
          participantsPresent: ['Patient', 'Patient’s Son', 'Duty Nurse'],
        },
        reviewStatus: 'pending_review' as ReviewStatus,
        transcript: scenario.transcript,
        analysis: {
          ...scenario.analysis,
          generatedBy: 'simulated_prototype_engine' as const,
          generatedAt: '2026-11-26T16:43:00.000Z',
        },
        review: {
          clinicianNotes: '',
          clinicianAttestationConfirmed: false,
        },
      };
    })(),
    (() => {
      const scenario = getSimulatedScenario('icu_assessment', 'ta');
      return {
        id: 'cons-4105',
        encounterId: 'ENC-2026-4105',
        syntheticPatientId: 'SYN-PT-6519',
        patientAge: 67,
        patientGender: 'Male' as const,
        patientAgeSex: '67Y / Male',
        wardBed: 'Medical ICU · Bed ICU-07',
        doctorName: 'Dr. Anitha Venkataraman',
        department: 'Critical Care & ICU',
        consultationType: 'icu_assessment' as ConsultationType,
        language: 'ta' as SpokenLanguage,
        createdAt: '2026-11-26T14:15:00.000Z',
        durationSeconds: 134,
        audioCaptureMode: 'simulated_demo_transcript' as const,
        transcriptSource: 'simulated_demonstration' as const,
        consent: {
          explicitPatientConsentConfirmed: true,
          consentGivenBy: 'Authorised Representative' as const,
          confirmedBy: 'Dr. Anitha Venkataraman',
          confirmedAt: '2026-11-26T14:14:20.000Z',
          consentNote:
            'Patient sedated on ventilator; explicit verbal consent obtained from patient’s son as authorised representative.',
          participantsPresent: ['Patient’s Son', 'ICU Intensivist', 'Senior ICU Nurse'],
        },
        reviewStatus: 'pending_review' as ReviewStatus,
        transcript: scenario.transcript,
        analysis: {
          ...scenario.analysis,
          generatedBy: 'simulated_prototype_engine' as const,
          generatedAt: '2026-11-26T14:18:10.000Z',
        },
        review: {
          clinicianNotes: '',
          clinicianAttestationConfirmed: false,
        },
      };
    })(),
    (() => {
      const scenario = getSimulatedScenario('icu_assessment', 'ta-en');
      return {
        id: 'cons-4103',
        encounterId: 'ENC-2026-4103',
        syntheticPatientId: 'SYN-PT-5902',
        patientAge: 62,
        patientGender: 'Female' as const,
        patientAgeSex: '62Y / Female',
        wardBed: 'Medical ICU · Bed ICU-03',
        doctorName: 'Dr. Kavitha Rajendran',
        department: 'Critical Care & ICU',
        consultationType: 'icu_assessment' as ConsultationType,
        language: 'ta-en' as SpokenLanguage,
        createdAt: '2026-11-26T11:20:00.000Z',
        durationSeconds: 109,
        audioCaptureMode: 'simulated_demo_transcript' as const,
        transcriptSource: 'simulated_demonstration' as const,
        consent: {
          explicitPatientConsentConfirmed: true,
          consentGivenBy: 'Authorised Representative' as const,
          confirmedBy: 'Dr. Kavitha Rajendran',
          confirmedAt: '2026-11-26T11:19:10.000Z',
          consentNote:
            'Daughter verbally consented to documentation during morning ICU family briefing.',
          participantsPresent: ['Patient’s Daughter', 'Senior ICU Nurse'],
        },
        reviewStatus: 'in_review' as ReviewStatus,
        transcript: scenario.transcript,
        analysis: {
          ...scenario.analysis,
          generatedBy: 'simulated_prototype_engine' as const,
          generatedAt: '2026-11-26T11:22:30.000Z',
        },
        review: {
          reviewedBy: 'Dr. Kavitha Rajendran',
          clinicianNotes:
            'Verified BiPAP settings and nasal cushion adjustment. Pending follow-up discussion on intubation thresholds at 18:00 briefing.',
          clinicianAttestationConfirmed: false,
          lastEditedAt: '2026-11-26T12:05:00.000Z',
        },
      };
    })(),
    (() => {
      const scenario = getSimulatedScenario('surgical_consent', 'en');
      const verifiedTranscript = scenario.transcript.map((seg) => ({
        ...seg,
        verifiedByDoctor: true,
      }));
      const verifiedRisks = scenario.analysis.risksAndComplications.map((r) => ({
        ...r,
        verified: true,
      }));
      const verifiedQuestions = scenario.analysis.patientAndRelativeQuestions.map((q) => ({
        ...q,
        verified: true,
      }));
      const resolvedMissing = scenario.analysis.importantInfoNotCaptured.map((item) => ({
        ...item,
        resolved: true,
        resolutionNote: 'Verified and documented in pre-operative surgical consent note.',
      }));
      return {
        id: 'cons-4102',
        encounterId: 'ENC-2026-4102',
        syntheticPatientId: 'SYN-PT-4410',
        patientAge: 44,
        patientGender: 'Male' as const,
        patientAgeSex: '44Y / Male',
        wardBed: 'Surgical Ward 3A · Bed 04',
        doctorName: 'Dr. Meenakshi Sundaram',
        department: 'General Surgery',
        consultationType: 'surgical_consent' as ConsultationType,
        language: 'en' as SpokenLanguage,
        createdAt: '2026-11-25T15:50:00.000Z',
        durationSeconds: 142,
        audioCaptureMode: 'simulated_demo_transcript' as const,
        transcriptSource: 'simulated_demonstration' as const,
        consent: {
          explicitPatientConsentConfirmed: true,
          consentGivenBy: 'Patient & Family' as const,
          confirmedBy: 'Dr. Meenakshi Sundaram',
          confirmedAt: '2026-11-25T15:49:00.000Z',
          consentNote: 'Explicit verbal consent confirmed with patient and spouse.',
          participantsPresent: ['Patient', 'Patient’s Spouse'],
        },
        reviewStatus: 'approved' as ReviewStatus,
        transcript: verifiedTranscript,
        analysis: {
          ...scenario.analysis,
          risksAndComplications: verifiedRisks,
          patientAndRelativeQuestions: verifiedQuestions,
          importantInfoNotCaptured: resolvedMissing,
          generatedBy: 'simulated_prototype_engine' as const,
          generatedAt: '2026-11-25T15:53:00.000Z',
        },
        review: {
          reviewedBy: 'Dr. Meenakshi Sundaram',
          reviewedAt: '2026-11-25T16:18:00.000Z',
          clinicianNotes:
            'Reviewed verbatim transcript and verified vascular/nerve injury wording. General anaesthesia confirmed during PAC visit.',
          clinicianAttestationConfirmed: true,
          lastEditedAt: '2026-11-25T16:18:00.000Z',
        },
      };
    })(),
    (() => {
      const scenario = getSimulatedScenario('general_inpatient', 'ta-en');
      const verifiedTranscript = scenario.transcript.map((seg) => ({
        ...seg,
        verifiedByDoctor: true,
      }));
      const verifiedRisks = scenario.analysis.risksAndComplications.map((r) => ({
        ...r,
        verified: true,
      }));
      const verifiedQuestions = scenario.analysis.patientAndRelativeQuestions.map((q) => ({
        ...q,
        verified: true,
      }));
      const resolvedMissing = scenario.analysis.importantInfoNotCaptured.map((item) => ({
        ...item,
        resolved: true,
        resolutionNote: 'Confirmed insulin dose and provided written foot-care discharge leaflet.',
      }));
      return {
        id: 'cons-4099',
        encounterId: 'ENC-2026-4099',
        syntheticPatientId: 'SYN-PT-3198',
        patientAge: 53,
        patientGender: 'Female' as const,
        patientAgeSex: '53Y / Female',
        wardBed: 'Internal Medicine Ward 2C · Bed 09',
        doctorName: 'Dr. Arvind Krishnan',
        department: 'Internal Medicine',
        consultationType: 'general_inpatient' as ConsultationType,
        language: 'ta-en' as SpokenLanguage,
        createdAt: '2026-11-25T09:30:00.000Z',
        durationSeconds: 102,
        audioCaptureMode: 'simulated_demo_transcript' as const,
        transcriptSource: 'simulated_demonstration' as const,
        consent: {
          explicitPatientConsentConfirmed: true,
          consentGivenBy: 'Patient' as const,
          confirmedBy: 'Dr. Arvind Krishnan',
          confirmedAt: '2026-11-25T09:29:15.000Z',
          consentNote: 'Patient verbally agreed to morning ward round documentation.',
          participantsPresent: ['Patient', 'Ward Nurse'],
        },
        reviewStatus: 'approved' as ReviewStatus,
        transcript: verifiedTranscript,
        analysis: {
          ...scenario.analysis,
          risksAndComplications: verifiedRisks,
          patientAndRelativeQuestions: verifiedQuestions,
          importantInfoNotCaptured: resolvedMissing,
          generatedBy: 'simulated_prototype_engine' as const,
          generatedAt: '2026-11-25T09:32:10.000Z',
        },
        review: {
          reviewedBy: 'Dr. Arvind Krishnan',
          reviewedAt: '2026-11-25T10:04:00.000Z',
          clinicianNotes:
            'Evening Mixtard dose reduced by 2 units after pre-dinner CBG review. Discharge plan verified with patient.',
          clinicianAttestationConfirmed: true,
          lastEditedAt: '2026-11-25T10:04:00.000Z',
        },
      };
    })(),
  ];
}

interface PersistedPayload {
  schemaVersion: number;
  sequence: number;
  records: ConsultationRecord[];
}

const CURRENT_SCHEMA_VERSION = 2;

class ConsultationStore {
  private records: ConsultationRecord[];
  private sequence = 4109;

  constructor() {
    const loaded = this.loadFromDisk();
    if (loaded) {
      this.records = loaded.records;
      this.sequence = loaded.sequence;
    } else {
      this.records = buildInitialSeedRecords();
      this.sequence = 4109;
      this.saveToDisk();
    }
  }

  private loadFromDisk(): PersistedPayload | null {
    try {
      if (!fs.existsSync(LOCAL_PERSISTENCE_PATH)) return null;
      const raw = fs.readFileSync(LOCAL_PERSISTENCE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedPayload>;
      if (
        parsed.schemaVersion === CURRENT_SCHEMA_VERSION &&
        Array.isArray(parsed.records) &&
        typeof parsed.sequence === 'number'
      ) {
        return {
          schemaVersion: CURRENT_SCHEMA_VERSION,
          sequence: parsed.sequence,
          records: parsed.records,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private saveToDisk(): void {
    try {
      const payload: PersistedPayload = {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        sequence: this.sequence,
        records: this.records,
      };
      fs.writeFileSync(LOCAL_PERSISTENCE_PATH, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Gracefully continue in-memory if running on a read-only filesystem
    }
  }

  resetDemoData(): ConsultationRecord[] {
    this.records = buildInitialSeedRecords();
    this.sequence = 4109;
    this.saveToDisk();
    return this.list();
  }

  list(filters?: {
    status?: string;
    type?: string;
    language?: string;
    search?: string;
  }): ConsultationRecord[] {
    let result = [...this.records].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    if (filters?.status && filters.status !== 'all') {
      result = result.filter((r) => r.reviewStatus === filters.status);
    }
    if (filters?.type && filters.type !== 'all') {
      result = result.filter((r) => r.consultationType === filters.type);
    }
    if (filters?.language && filters.language !== 'all') {
      result = result.filter((r) => r.language === filters.language);
    }
    if (filters?.search && filters.search.trim().length > 0) {
      const q = filters.search.trim().toLowerCase();
      result = result.filter(
        (r) =>
          r.encounterId.toLowerCase().includes(q) ||
          r.syntheticPatientId.toLowerCase().includes(q) ||
          r.doctorName.toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q) ||
          r.wardBed.toLowerCase().includes(q) ||
          r.analysis.procedureOrConditionDiscussed.toLowerCase().includes(q)
      );
    }

    return result;
  }

  getById(id: string): ConsultationRecord | undefined {
    return this.records.find((r) => r.id === id);
  }

  nextEncounterNumber(): { id: string; encounterId: string } {
    const seq = this.sequence++;
    return {
      id: `cons-${seq}`,
      encounterId: `ENC-2026-${seq}`,
    };
  }

  create(record: ConsultationRecord): ConsultationRecord {
    this.records.unshift(record);
    this.saveToDisk();
    return record;
  }

  update(
    id: string,
    updater: (current: ConsultationRecord) => ConsultationRecord
  ): ConsultationRecord | undefined {
    const idx = this.records.findIndex((r) => r.id === id);
    if (idx === -1) return undefined;
    const updated = updater(this.records[idx]);
    this.records[idx] = updated;
    this.saveToDisk();
    return updated;
  }

  getDashboardSummary(): DashboardSummary {
    const sorted = this.list();
    const pendingDoctorReviews = sorted.filter(
      (r) => r.reviewStatus === 'pending_review'
    ).length;
    const inReviewCount = sorted.filter((r) => r.reviewStatus === 'in_review').length;
    const completedRecords = sorted.filter((r) => r.reviewStatus === 'approved').length;

    const unresolvedSafetyFlags = sorted.reduce((acc, rec) => {
      const unresolvedMissing = rec.analysis.importantInfoNotCaptured.filter(
        (m) => !m.resolved
      ).length;
      const unverifiedUncertain = rec.transcript.filter(
        (t) => t.uncertain && !t.verifiedByDoctor
      ).length;
      return acc + unresolvedMissing + unverifiedUncertain;
    }, 0);

    return {
      totalConsultations: sorted.length,
      pendingDoctorReviews,
      inReviewCount,
      completedRecords,
      unresolvedSafetyFlags,
      recentEncounters: sorted.slice(0, 6),
    };
  }
}

export const consultationStore = new ConsultationStore();
