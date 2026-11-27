import type { ConsultationRecord } from '../types/clinical';
import {
  CONSULTATION_TYPE_LABELS,
  LANGUAGE_LABELS,
  REVIEW_STATUS_LABELS,
} from '../types/clinical';

export function formatClinicalDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const day = date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const time = date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${day} · ${time}`;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function generateSyntheticPatientId(): string {
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  return `SYN-PT-${randomDigits}`;
}

export function countUnresolvedFlags(record: ConsultationRecord): {
  uncertainCount: number;
  missingCount: number;
  total: number;
} {
  const uncertainCount = record.transcript.filter(
    (seg) => seg.uncertain && !seg.verifiedByDoctor
  ).length;
  const missingCount = record.analysis.importantInfoNotCaptured.filter(
    (item) => !item.resolved
  ).length;
  return {
    uncertainCount,
    missingCount,
    total: uncertainCount + missingCount,
  };
}

export function downloadClinicalRecordText(record: ConsultationRecord): void {
  const sourceLabel =
    record.transcriptSource === 'gemini_audio_transcription'
      ? `Real Audio Transcription (${record.audioMeta?.transcriptionModel || 'Gemini Audio'})`
      : record.transcriptSource === 'untranscribed_mic_audio'
      ? 'Browser Microphone Audio (Not Transcribed Automatically)'
      : record.transcriptSource === 'manual_entry'
      ? 'Clinician Manual Documentation'
      : 'Simulated Demonstration Transcript (Synthetic Testing Content)';

  const reconstructedOriginal = record.transcript
    .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.originalText}`)
    .join('\n')
    .trim();
  const reconstructedEnglish = record.transcript
    .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.englishTranslation}`)
    .join('\n')
    .trim();
  const savedOriginalPanel = (record.verbatimOriginalText ?? '').trim();
  const savedEnglishPanel = (record.englishTranslationText ?? '').trim();
  const hasEditedPanels =
    (savedOriginalPanel.length > 0 && savedOriginalPanel !== reconstructedOriginal) ||
    (savedEnglishPanel.length > 0 && savedEnglishPanel !== reconstructedEnglish);

  const lines: string[] = [
    'VOICEBRIDGE – CLINICAL COMMUNICATION DOCUMENTATION SUMMARY',
    '============================================================',
    'DISCLAIMER: Educational prototype using synthetic demonstration data. Not a production hospital EMR. Does not certify legal consent or replace clinician judgement.',
    '',
    `Encounter ID:         ${record.encounterId}`,
    `Synthetic Patient ID: ${record.syntheticPatientId} (${record.patientAgeSex})`,
    `Ward / Bed:           ${record.wardBed}`,
    `Attending Clinician:  ${record.doctorName} (${record.department})`,
    `Consultation Type:    ${CONSULTATION_TYPE_LABELS[record.consultationType]}`,
    `Spoken Language:      ${LANGUAGE_LABELS[record.language]}`,
    `Transcript Source:    ${sourceLabel}`,
    `Recorded At:          ${formatClinicalDateTime(record.createdAt)}`,
    `Duration:             ${formatDuration(record.durationSeconds)}`,
    `Review Status:        ${REVIEW_STATUS_LABELS[record.reviewStatus]}`,
    `Verbal Consent:       ${
      record.consent.explicitPatientConsentConfirmed ? 'Explicitly Confirmed' : 'Not Confirmed'
    } — Provided by ${record.consent.consentGivenBy} (Recorded by ${record.consent.confirmedBy})`,
    `Participants:         ${record.consent.participantsPresent.join(', ')}`,
    '',
    '1. STRUCTURED CLINICAL ANALYSIS (CLINICIAN VERIFICATION REQUIRED)',
    '------------------------------------------------------------',
    `Procedure or Clinical Condition Discussed:`,
    record.analysis.procedureOrConditionDiscussed,
    '',
    `Treatment Plan Explained:`,
    record.analysis.treatmentPlanExplained,
    '',
    `Doctor Explanation Summary:`,
    record.analysis.doctorExplanationSummary,
    '',
    `Risks & Complications Explicitly Mentioned (Transcript-Supported Only):`,
    ...(record.analysis.risksAndComplications.length > 0
      ? record.analysis.risksAndComplications.map(
          (r, i) =>
            `  ${i + 1}. [${r.verified ? 'VERIFIED' : 'UNVERIFIED'}] ${r.risk} [${r.sourceTimestamp}]`
        )
      : ['  None recorded.']),
    '',
    `Questions Raised by Patient / Relatives:`,
    ...(record.analysis.patientAndRelativeQuestions.length > 0
      ? record.analysis.patientAndRelativeQuestions.map(
          (q, i) =>
            `  ${i + 1}. [${q.verified ? 'VERIFIED' : 'UNVERIFIED'}] (${q.askedBy} @ ${q.sourceTimestamp}) ${q.question}\n     Response: ${q.doctorResponseSummary}`
        )
      : ['  None recorded.']),
    '',
    `Important Information Not Captured (Absence of documentation does not prove omission):`,
    ...(record.analysis.importantInfoNotCaptured.length > 0
      ? record.analysis.importantInfoNotCaptured.map(
          (m, i) =>
            `  ${i + 1}. [${m.resolved ? 'VERIFIED/RESOLVED' : 'OPEN'} - ${m.category}] ${m.description}${
              m.resolutionNote ? ` (Note: ${m.resolutionNote})` : ''
            }`
        )
      : ['  None flagged.']),
    '',
    '2. CAPTURED CONVERSATION TRANSCRIPT',
    '------------------------------------------------------------',
    ...(hasEditedPanels || record.transcript.length === 0
      ? [
          ...(savedOriginalPanel
            ? [
                `Original-Language Transcript (${LANGUAGE_LABELS[record.language]}):`,
                savedOriginalPanel,
                '',
              ]
            : []),
          ...(savedEnglishPanel
            ? ['English Translation:', savedEnglishPanel, '']
            : []),
        ]
      : []),
    ...(record.transcript.length > 0
      ? record.transcript.map(
          (seg) =>
            `[${seg.timestamp}] ${seg.speakerLabel}${
              seg.verifiedByDoctor
                ? ' [VERIFIED]'
                : seg.uncertain
                ? ' [UNCERTAIN AUDIO]'
                : ''
            }\n` +
            `  Original: ${seg.originalText}\n` +
            `  English:  ${seg.englishTranslation}`
        )
      : !savedOriginalPanel && !savedEnglishPanel
      ? ['  No transcript segments available (audio not automatically transcribed).']
      : []),
    '',
    '3. CLINICIAN REVIEW & APPROVAL',
    '------------------------------------------------------------',
    `Reviewed By:          ${record.review.reviewedBy || 'Pending'}`,
    `Clinician Attested:   ${record.review.clinicianAttestationConfirmed ? 'Yes' : 'No'}`,
    `Clinician Notes:      ${record.review.clinicianNotes || 'None recorded'}`,
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${record.encounterId}_VoiceBridge_Summary.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
