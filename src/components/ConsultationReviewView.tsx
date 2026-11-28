import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FileDown,
  FileText,
  Info,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type {
  ConsultationRecord,
  MissingInfoFlag,
  PatientQuestion,
  RiskMention,
  SpeakerRole,
  TranscriptSegment,
  TranscriptionStatusResponse,
} from '../types/clinical';
import {
  CONSULTATION_TYPE_LABELS,
  LANGUAGE_LABELS,
} from '../types/clinical';
import {
  fetchTranscriptionStatus,
  generateSummaryFromVerifiedTranscript,
  loadDemoTranscriptOnRecord,
  updateConsultation,
} from '../services/api';
import {
  countUnresolvedFlags,
  downloadClinicalRecordText,
  formatBytes,
  formatClinicalDateTime,
  formatDuration,
} from '../utils/format';
import { exportClinicalRecordPdf } from '../utils/pdfExport';
import { StatusIndicator } from './StatusIndicator';

interface ConsultationReviewViewProps {
  record: ConsultationRecord;
  onBack: () => void;
  onRecordUpdated: (updated: ConsultationRecord) => void;
}

type TranscriptViewMode = 'panels' | 'both' | 'original' | 'english';

function buildFullOriginalText(record: ConsultationRecord): string {
  if (record.verbatimOriginalText && record.verbatimOriginalText.trim()) {
    return record.verbatimOriginalText;
  }
  return record.transcript
    .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.originalText}`)
    .join('\n');
}

function buildFullEnglishText(record: ConsultationRecord): string {
  if (record.englishTranslationText && record.englishTranslationText.trim()) {
    return record.englishTranslationText;
  }
  return record.transcript
    .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.englishTranslation}`)
    .join('\n');
}

export function ConsultationReviewView({
  record,
  onBack,
  onRecordUpdated,
}: ConsultationReviewViewProps) {
  const [viewMode, setViewMode] = useState<TranscriptViewMode>(
    record.transcriptSource === 'gemini_audio_transcription' ? 'panels' : 'both'
  );
  const [editMode, setEditMode] = useState(record.reviewStatus !== 'approved');

  // Editable transcript state (both segment-level and separate full editable panels)
  const [transcript, setTranscript] = useState<TranscriptSegment[]>(
    record.transcript
  );
  const [fullOriginalText, setFullOriginalText] = useState(() =>
    buildFullOriginalText(record)
  );
  const [fullEnglishText, setFullEnglishText] = useState(() =>
    buildFullEnglishText(record)
  );
  const [transcriptVerifiedForSummary, setTranscriptVerifiedForSummary] =
    useState(false);

  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [addingSegment, setAddingSegment] = useState(false);
  const [newSegSpeaker, setNewSegSpeaker] = useState<SpeakerRole>('Doctor');
  const [newSegTimestamp, setNewSegTimestamp] = useState('00:00');
  const [newSegOriginal, setNewSegOriginal] = useState('');
  const [newSegEnglish, setNewSegEnglish] = useState('');

  // Editable 6-section clinical analysis state
  const [procedureDiscussed, setProcedureDiscussed] = useState(
    record.analysis.procedureOrConditionDiscussed
  );
  const [treatmentPlan, setTreatmentPlan] = useState(
    record.analysis.treatmentPlanExplained
  );
  const [summaryText, setSummaryText] = useState(
    record.analysis.doctorExplanationSummary
  );
  const [risks, setRisks] = useState<RiskMention[]>(
    record.analysis.risksAndComplications
  );
  const [questions, setQuestions] = useState<PatientQuestion[]>(
    record.analysis.patientAndRelativeQuestions
  );
  const [notCapturedItems, setNotCapturedItems] = useState<MissingInfoFlag[]>(
    record.analysis.importantInfoNotCaptured
  );
  const [newRiskText, setNewRiskText] = useState('');

  // Doctor review & approval fields
  const [reviewedBy, setReviewedBy] = useState(
    record.review.reviewedBy || record.doctorName
  );
  const [clinicianNotes, setClinicianNotes] = useState(
    record.review.clinicianNotes
  );
  const [attestation, setAttestation] = useState(
    record.review.clinicianAttestationConfirmed
  );

  // Action states
  const [transcriptionStatus, setTranscriptionStatus] =
    useState<TranscriptionStatusResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchTranscriptionStatus()
      .then((status) => {
        if (!cancelled) setTranscriptionStatus(status);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setTranscript(record.transcript);
    setFullOriginalText(buildFullOriginalText(record));
    setFullEnglishText(buildFullEnglishText(record));
    setProcedureDiscussed(record.analysis.procedureOrConditionDiscussed);
    setTreatmentPlan(record.analysis.treatmentPlanExplained);
    setSummaryText(record.analysis.doctorExplanationSummary);
    setRisks(record.analysis.risksAndComplications);
    setQuestions(record.analysis.patientAndRelativeQuestions);
    setNotCapturedItems(record.analysis.importantInfoNotCaptured);
    setReviewedBy(record.review.reviewedBy || record.doctorName);
    setClinicianNotes(record.review.clinicianNotes);
    setAttestation(record.review.clinicianAttestationConfirmed);
    setEditMode(record.reviewStatus !== 'approved');
    setViewMode(
      record.transcriptSource === 'gemini_audio_transcription' ? 'panels' : 'both'
    );
    setEditingSegmentId(null);
    setAddingSegment(false);
    setTranscriptVerifiedForSummary(false);
    setFeedback(null);
  }, [record.id, record.transcriptSource, record.analysis.generatedAt]);

  const liveRecordSnapshot: ConsultationRecord = {
    ...record,
    transcript,
    verbatimOriginalText: fullOriginalText,
    englishTranslationText: fullEnglishText,
    analysis: {
      ...record.analysis,
      procedureOrConditionDiscussed: procedureDiscussed,
      treatmentPlanExplained: treatmentPlan,
      doctorExplanationSummary: summaryText,
      risksAndComplications: risks,
      patientAndRelativeQuestions: questions,
      importantInfoNotCaptured: notCapturedItems,
    },
    review: {
      ...record.review,
      reviewedBy,
      clinicianNotes,
      clinicianAttestationConfirmed: attestation,
    },
  };

  const hasUnsavedChanges = useMemo(() => {
    const savedOrig = buildFullOriginalText(record);
    const savedEng = buildFullEnglishText(record);
    return (
      fullOriginalText !== savedOrig ||
      fullEnglishText !== savedEng ||
      procedureDiscussed !== record.analysis.procedureOrConditionDiscussed ||
      treatmentPlan !== record.analysis.treatmentPlanExplained ||
      summaryText !== record.analysis.doctorExplanationSummary ||
      reviewedBy !== (record.review.reviewedBy || record.doctorName) ||
      clinicianNotes !== record.review.clinicianNotes ||
      attestation !== record.review.clinicianAttestationConfirmed ||
      JSON.stringify(transcript) !== JSON.stringify(record.transcript) ||
      JSON.stringify(risks) !== JSON.stringify(record.analysis.risksAndComplications) ||
      JSON.stringify(questions) !==
        JSON.stringify(record.analysis.patientAndRelativeQuestions) ||
      JSON.stringify(notCapturedItems) !==
        JSON.stringify(record.analysis.importantInfoNotCaptured)
    );
  }, [
    record,
    fullOriginalText,
    fullEnglishText,
    procedureDiscussed,
    treatmentPlan,
    summaryText,
    reviewedBy,
    clinicianNotes,
    attestation,
    transcript,
    risks,
    questions,
    notCapturedItems,
  ]);

  const handleExportText = () => {
    downloadClinicalRecordText(record);
    setFeedback({
      type: 'success',
      message: hasUnsavedChanges
        ? `Exported text summary for the last saved record (${record.encounterId}). Click Save Draft Changes or Approve Consultation Record first to include unsaved edits.`
        : `Downloaded text summary for ${record.encounterId}.`,
    });
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportClinicalRecordPdf(record);
      setFeedback({
        type: 'success',
        message: hasUnsavedChanges
          ? `Exported PDF for the last saved record (${record.encounterId}). Click Save Draft Changes or Approve Consultation Record first to include unsaved edits in a new PDF.`
          : `Downloaded hospital-grade PDF documentation for ${record.encounterId}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? `Unable to generate PDF export: ${err.message}`
            : 'Unable to generate PDF export. Please try again.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const openFlags = countUnresolvedFlags(liveRecordSnapshot);
  const unclearPassages = useMemo(
    () => transcript.filter((seg) => seg.uncertain),
    [transcript]
  );

  const verificationCounts = useMemo(() => {
    const total =
      risks.length +
      questions.length +
      unclearPassages.length +
      notCapturedItems.length;
    const verified =
      risks.filter((r) => r.verified).length +
      questions.filter((q) => q.verified).length +
      unclearPassages.filter((u) => u.verifiedByDoctor).length +
      notCapturedItems.filter((m) => m.resolved).length;
    return { verified, total };
  }, [risks, questions, unclearPassages, notCapturedItems]);

  const handleSegmentUpdate = (
    segId: string,
    patch: Partial<TranscriptSegment>
  ) => {
    setTranscript((prev) => {
      const next = prev.map((seg) =>
        seg.id === segId ? { ...seg, ...patch } : seg
      );
      setFullOriginalText(
        next
          .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.originalText}`)
          .join('\n')
      );
      setFullEnglishText(
        next
          .map(
            (s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.englishTranslation}`
          )
          .join('\n')
      );
      return next;
    });
  };

  const handleAddManualSegment = () => {
    const orig = newSegOriginal.trim();
    if (!orig) return;
    const eng = newSegEnglish.trim() || orig;
    const speakerLabel =
      newSegSpeaker === 'Doctor'
        ? record.doctorName
        : newSegSpeaker === 'Relative'
        ? 'Relative / Representative'
        : newSegSpeaker;

    const nextSeg: TranscriptSegment = {
      id: `seg-manual-${Date.now()}`,
      timestamp: newSegTimestamp.trim() || '00:00',
      speaker: newSegSpeaker,
      speakerLabel,
      originalText: orig,
      englishTranslation: eng,
      uncertain: false,
      verifiedByDoctor: true,
    };

    setTranscript((prev) => {
      const next = [...prev, nextSeg];
      setFullOriginalText(
        next
          .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.originalText}`)
          .join('\n')
      );
      setFullEnglishText(
        next
          .map(
            (s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.englishTranslation}`
          )
          .join('\n')
      );
      return next;
    });
    setNewSegOriginal('');
    setNewSegEnglish('');
    setAddingSegment(false);
  };

  const handleGenerateSummaryFromVerified = async () => {
    if (!transcriptVerifiedForSummary) {
      setFeedback({
        type: 'error',
        message:
          'Confirm that you have reviewed and edited the transcript and translation before generating structured clinical documentation.',
      });
      return;
    }

    setGeneratingSummary(true);
    setFeedback(null);
    try {
      const updated = await generateSummaryFromVerifiedTranscript(record.id, {
        verifiedTranscriptConfirmed: true,
        verbatimOriginalText: fullOriginalText,
        englishTranslationText: fullEnglishText,
        transcript,
      });
      onRecordUpdated(updated);
      setFeedback({
        type: 'success',
        message:
          'Structured clinical documentation generated strictly from your verified transcript. Review and verify each item before approval.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to generate clinical summary from verified transcript.',
      });
    } finally {
      setGeneratingSummary(false);
    }
  };

  const handleAddRisk = () => {
    const trimmed = newRiskText.trim();
    if (!trimmed) return;
    setRisks((prev) => [
      ...prev,
      {
        id: `r-manual-${Date.now()}`,
        risk: trimmed,
        sourceTimestamp: 'Doctor Note',
        sourceQuote: 'Added explicitly by reviewing clinician during review.',
        verified: true,
      },
    ]);
    setNewRiskText('');
  };

  const handleToggleRiskVerified = (riskId: string) => {
    setRisks((prev) =>
      prev.map((r) => (r.id === riskId ? { ...r, verified: !r.verified } : r))
    );
  };

  const handleRemoveRisk = (riskId: string) => {
    setRisks((prev) => prev.filter((r) => r.id !== riskId));
  };

  const handleToggleQuestionAddressed = (questionId: string) => {
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId ? { ...q, addressed: !q.addressed } : q
      )
    );
  };

  const handleToggleQuestionVerified = (questionId: string) => {
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId ? { ...q, verified: !q.verified } : q
      )
    );
  };

  const handleUpdateNotCaptured = (
    itemId: string,
    patch: Partial<MissingInfoFlag>
  ) => {
    setNotCapturedItems((prev) =>
      prev.map((m) => (m.id === itemId ? { ...m, ...patch } : m))
    );
  };

  const handleLoadDemoTranscript = async () => {
    setLoadingDemo(true);
    setFeedback(null);
    try {
      const updated = await loadDemoTranscriptOnRecord(record.id);
      onRecordUpdated(updated);
      setFeedback({
        type: 'success',
        message:
          'Loaded clearly labelled simulated demonstration transcript for testing. This content is synthetic and separate from browser microphone audio.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to load demonstration transcript.',
      });
    } finally {
      setLoadingDemo(false);
    }
  };

  const handlePersist = async (targetStatus: 'in_review' | 'approved') => {
    if (targetStatus === 'approved') {
      if (!reviewedBy.trim()) {
        setFeedback({
          type: 'error',
          message: 'Enter the reviewing clinician name before approving.',
        });
        return;
      }
      if (!attestation) {
        setFeedback({
          type: 'error',
          message:
            'Please confirm the explicit clinician attestation checkbox before approving this consultation record.',
        });
        return;
      }
    }

    setSaving(true);
    setFeedback(null);

    try {
      const nextSource =
        record.transcriptSource === 'untranscribed_mic_audio' &&
        (transcript.length > 0 || fullOriginalText.trim().length > 0)
          ? 'manual_entry'
          : record.transcriptSource;

      const updated = await updateConsultation(record.id, {
        reviewStatus: targetStatus,
        transcriptSource: nextSource,
        transcript,
        verbatimOriginalText: fullOriginalText,
        englishTranslationText: fullEnglishText,
        procedureOrConditionDiscussed: procedureDiscussed,
        treatmentPlanExplained: treatmentPlan,
        doctorExplanationSummary: summaryText,
        risksAndComplications: risks,
        patientAndRelativeQuestions: questions,
        importantInfoNotCaptured: notCapturedItems,
        reviewedBy: reviewedBy.trim() || record.doctorName,
        clinicianNotes,
        clinicianAttestationConfirmed: attestation,
      });

      onRecordUpdated(updated);
      if (targetStatus === 'approved') {
        setEditMode(false);
      }
      setFeedback({
        type: 'success',
        message:
          targetStatus === 'approved'
            ? `Consultation record ${updated.encounterId} approved and signed off by ${updated.review.reviewedBy}.`
            : `Draft changes saved locally for ${updated.encounterId}. Status set to In Review.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to save consultation review updates.',
      });
    } finally {
      setSaving(false);
    }
  };

  const isUntranscribedMic =
    record.transcriptSource === 'untranscribed_mic_audio';
  const hasAnyTranscriptText =
    transcript.length > 0 ||
    fullOriginalText.trim().length > 0 ||
    fullEnglishText.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* Top Action & Encounter Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0F2942] no-print"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Consultation Records</span>
          </button>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[#0F2942] font-mono tabular-nums">
              {record.encounterId}
            </h1>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="text-base font-medium text-[#0F2942]">
              {CONSULTATION_TYPE_LABELS[record.consultationType]}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <StatusIndicator status={record.reviewStatus} />
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
            <span className="font-mono tabular-nums font-medium text-[#0F2942]">
              {record.syntheticPatientId}
            </span>
            <span aria-hidden="true">·</span>
            <span>{record.patientAgeSex}</span>
            <span aria-hidden="true">·</span>
            <span>{record.wardBed}</span>
            <span aria-hidden="true">·</span>
            <span>
              {record.doctorName} ({record.department})
            </span>
            <span aria-hidden="true">·</span>
            <span>{LANGUAGE_LABELS[record.language]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatClinicalDateTime(record.createdAt)} (
              {formatDuration(record.durationSeconds)})
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0 no-print">
          <button
            type="button"
            onClick={handleExportText}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F2942] bg-white hover:bg-slate-50 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Text Summary</span>
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#183B5C] disabled:bg-slate-300 disabled:text-slate-500 rounded-md transition-colors whitespace-nowrap"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{exportingPdf ? 'Generating PDF...' : 'Export PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F2942] bg-white hover:bg-slate-50 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print View</span>
          </button>
        </div>
      </div>

      {/* Consent Verification, Provenance & Clinical Safety Strip */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-start gap-2.5 text-slate-700">
            <CheckCircle2
              className="w-4 h-4 text-teal-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <span className="font-semibold text-[#0F2942]">
                Explicit Verbal Consent Confirmed ({record.consent.consentGivenBy})
              </span>{' '}
              · Recorded by {record.consent.confirmedBy} (
              {formatClinicalDateTime(record.consent.confirmedAt)}) ·
              Participants: {record.consent.participantsPresent.join(', ')}
              {record.consent.consentNote && (
                <p className="text-slate-500 mt-0.5">
                  {record.consent.consentNote}
                </p>
              )}
            </div>
          </div>

          <span className="font-mono text-[11px] text-slate-600 whitespace-nowrap shrink-0">
            {record.transcriptSource === 'gemini_audio_transcription'
              ? `Real Audio Transcribed (${record.audioMeta?.transcriptionModel || 'Gemini'})`
              : record.transcriptSource === 'untranscribed_mic_audio'
              ? `Browser Mic Audio (${formatBytes(record.audioMeta?.sizeBytes)}) · Untranscribed`
              : record.transcriptSource === 'manual_entry'
              ? 'Source: Clinician Manual Entry'
              : 'Source: Simulated Demo Transcript'}
          </span>
        </div>

        <div className="px-5 py-3 bg-amber-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-700">
          <div className="flex items-start gap-2.5">
            <ShieldAlert
              className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              <strong className="font-semibold text-[#0F2942]">
                Clinical Safety Notice:
              </strong>{' '}
              {record.analysis.clinicianSafetyNotice}
            </p>
          </div>
          <span className="font-mono tabular-nums text-[11px] font-semibold text-[#0F2942] whitespace-nowrap shrink-0">
            Verified {verificationCounts.verified} / {verificationCounts.total} items
            {openFlags.total > 0 ? ` · ${openFlags.total} open` : ''}
          </span>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline text-xs shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Split-Pane Clinical Review Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT PANE: Consultation Transcript (Supports Separate Editable Panels & Segment Verification) */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0F2942]">
                {record.transcriptSource === 'gemini_audio_transcription'
                  ? 'Real Audio Transcript & Translation'
                  : isUntranscribedMic
                  ? 'Consultation Audio & Manual Transcript'
                  : record.transcriptSource === 'simulated_demonstration'
                  ? 'Simulated Demonstration Transcript'
                  : 'Clinician Consultation Transcript'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {record.transcriptSource === 'gemini_audio_transcription'
                  ? 'Transcribed from recorded browser audio · Edit verbatim & English translation independently'
                  : isUntranscribedMic
                  ? 'Microphone audio captured locally — not yet transcribed'
                  : record.transcriptSource === 'simulated_demonstration'
                  ? 'Clearly labelled synthetic Tamil / English test dialogue — separate from live microphone audio'
                  : 'Manually documented statements verified by attending clinician'}
              </p>
            </div>

            {hasAnyTranscriptText && (
              <div
                role="group"
                aria-label="Transcript display mode"
                className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start sm:self-auto no-print"
              >
                {(
                  [
                    { id: 'panels', label: 'Editable Panels' },
                    { id: 'both', label: 'Segments' },
                    { id: 'original', label: 'Original' },
                    { id: 'english', label: 'English' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id)}
                    className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      viewMode === mode.id
                        ? 'bg-white text-[#0F2942] shadow-xs'
                        : 'text-slate-600 hover:text-[#0F2942]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Untranscribed Microphone Empty State (Honest Disclosure) */}
          {!hasAnyTranscriptText ? (
            <div className="p-6 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs text-slate-700">
                <div className="flex items-start gap-2.5">
                  <Info
                    className="w-4 h-4 text-[#0F2942] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="font-semibold text-[#0F2942]">
                      Microphone audio recorded — no transcript generated yet
                    </p>
                    <p className="leading-relaxed text-slate-600">
                      This encounter was saved without transcribing the browser MediaRecorder clip ({formatDuration(record.durationSeconds)}). VoiceBridge never fabricates transcript text for untranscribed audio. Enter statements manually below or load the clearly labelled simulated demonstration transcript strictly for testing.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 no-print">
                <button
                  type="button"
                  onClick={() => setAddingSegment(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#183B5C] rounded-md transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Manual Transcript Entry</span>
                </button>

                <button
                  type="button"
                  disabled={loadingDemo}
                  onClick={() => void handleLoadDemoTranscript()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F2942] bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap"
                >
                  {loadingDemo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Load Simulated Demo Transcript (Testing Only)</span>
                </button>
              </div>
            </div>
          ) : viewMode === 'panels' ? (
            /* TWO SEPARATE EDITABLE PANELS: Original Verbatim + English Clinical Translation */
            <div className="p-5 space-y-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="review-original-panel"
                  className="block text-xs font-semibold text-[#0F2942]"
                >
                  Original-Language Verbatim Transcript ({LANGUAGE_LABELS[record.language]})
                </label>
                <textarea
                  id="review-original-panel"
                  rows={8}
                  value={fullOriginalText}
                  onChange={(e) => {
                    setFullOriginalText(e.target.value);
                    setTranscriptVerifiedForSummary(false);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-[#F7F9FC] focus:bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                />
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-200">
                <label
                  htmlFor="review-english-panel"
                  className="block text-xs font-semibold text-[#0F2942]"
                >
                  English Clinical Translation
                </label>
                <textarea
                  id="review-english-panel"
                  rows={8}
                  value={fullEnglishText}
                  onChange={(e) => {
                    setFullEnglishText(e.target.value);
                    setTranscriptVerifiedForSummary(false);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-[#F7F9FC] focus:bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                />
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {transcript.map((seg) => {
                const isUncertainUnverified =
                  seg.uncertain && !seg.verifiedByDoctor;
                const isEditingThis = editingSegmentId === seg.id;

                return (
                  <div
                    key={seg.id}
                    className={`p-5 space-y-2.5 ${
                      isUncertainUnverified ? 'bg-amber-50/55' : 'bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono tabular-nums font-medium text-slate-500">
                          {seg.timestamp}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={`font-semibold ${
                            seg.speaker === 'Doctor'
                              ? 'text-[#0F2942]'
                              : seg.speaker === 'Nurse'
                              ? 'text-teal-800'
                              : 'text-slate-800'
                          }`}
                        >
                          {seg.speakerLabel}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 no-print">
                        {isUncertainUnverified && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                            <AlertTriangle
                              className="w-3.5 h-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Uncertain — verify</span>
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            handleSegmentUpdate(seg.id, {
                              verifiedByDoctor: !seg.verifiedByDoctor,
                            })
                          }
                          className={`inline-flex items-center gap-1 text-xs font-medium transition-colors ${
                            seg.verifiedByDoctor
                              ? 'text-emerald-700 hover:text-emerald-900'
                              : 'text-slate-500 hover:text-[#0F2942]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {seg.verifiedByDoctor ? 'Verified' : 'Mark Verified'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setEditingSegmentId(isEditingThis ? null : seg.id)
                          }
                          className="text-xs font-medium text-teal-700 hover:text-teal-900"
                        >
                          {isEditingThis ? 'Close' : 'Edit'}
                        </button>
                      </div>
                    </div>

                    {isEditingThis ? (
                      <div className="space-y-3 pt-1">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Original Language ({LANGUAGE_LABELS[record.language]})
                          </label>
                          <textarea
                            rows={2}
                            value={seg.originalText}
                            onChange={(e) =>
                              handleSegmentUpdate(seg.id, {
                                originalText: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            English Translation
                          </label>
                          <textarea
                            rows={2}
                            value={seg.englishTranslation}
                            onChange={(e) =>
                              handleSegmentUpdate(seg.id, {
                                englishTranslation: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(seg.verifiedByDoctor)}
                              onChange={(e) =>
                                handleSegmentUpdate(seg.id, {
                                  verifiedByDoctor: e.target.checked,
                                })
                              }
                              className="w-4 h-4 rounded border-slate-300 text-teal-700"
                            />
                            <span>Verified accurate by reviewing clinician</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setEditingSegmentId(null)}
                            className="px-3 py-1 text-xs font-medium bg-[#0F2942] text-white rounded-md"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(viewMode === 'both' || viewMode === 'original') && (
                          <div>
                            {viewMode === 'both' && record.language !== 'en' && (
                              <p className="text-[11px] font-medium text-slate-500 mb-0.5">
                                Original ({LANGUAGE_LABELS[record.language]})
                              </p>
                            )}
                            <p className="text-sm leading-relaxed text-[#0F2942]">
                              {seg.originalText}
                            </p>
                          </div>
                        )}

                        {(viewMode === 'english' ||
                          (viewMode === 'both' && record.language !== 'en')) && (
                          <div
                            className={
                              viewMode === 'both'
                                ? 'pt-1.5 border-t border-slate-100'
                                : ''
                            }
                          >
                            {viewMode === 'both' && (
                              <p className="text-[11px] font-medium text-slate-500 mb-0.5">
                                English Translation
                              </p>
                            )}
                            <p className="text-sm leading-relaxed text-slate-700">
                              {seg.englishTranslation}
                            </p>
                          </div>
                        )}

                        {isUncertainUnverified && seg.uncertaintyReason && (
                          <p className="text-xs text-amber-800 pt-1">
                            Audio note: {seg.uncertaintyReason}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Verified-Transcript Summary Generation Bar */}
          {hasAnyTranscriptText && (
            <div className="px-5 py-4 border-t border-slate-200 bg-[#F7F9FC] space-y-3 no-print">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={transcriptVerifiedForSummary}
                  onChange={(e) =>
                    setTranscriptVerifiedForSummary(e.target.checked)
                  }
                  className="mt-0.5 w-4 h-4 rounded border-slate-400 text-teal-700 focus:ring-teal-600 shrink-0"
                />
                <span className="text-xs leading-relaxed text-[#0F2942]">
                  I have reviewed and edited the transcript & translation above and want to generate structured clinical documentation strictly from this verified text.
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {transcriptionStatus && !transcriptionStatus.configured ? (
                  <span className="text-[11px] text-amber-800">
                    Server <span className="font-mono">GEMINI_API_KEY</span> is not configured — summary generation unavailable.
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Generates risks & summary only from statements present above.
                  </span>
                )}

                <button
                  type="button"
                  disabled={
                    !transcriptVerifiedForSummary ||
                    generatingSummary ||
                    (transcriptionStatus !== null &&
                      !transcriptionStatus.configured)
                  }
                  onClick={() => void handleGenerateSummaryFromVerified()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F2942] hover:bg-[#183B5C] disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
                >
                  {generatingSummary ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Generating Summary...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Generate Summary from Verified Transcript</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Manual Transcript Entry Drawer */}
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/50 no-print">
            {addingSegment ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Speaker
                    </label>
                    <select
                      value={newSegSpeaker}
                      onChange={(e) =>
                        setNewSegSpeaker(e.target.value as SpeakerRole)
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      <option value="Doctor">Doctor</option>
                      <option value="Patient">Patient</option>
                      <option value="Relative">Relative</option>
                      <option value="Nurse">Nurse</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Timestamp (MM:SS)
                    </label>
                    <input
                      type="text"
                      value={newSegTimestamp}
                      onChange={(e) => setNewSegTimestamp(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={newSegOriginal}
                  onChange={(e) => setNewSegOriginal(e.target.value)}
                  placeholder="Enter spoken statement (original language)..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
                <textarea
                  rows={2}
                  value={newSegEnglish}
                  onChange={(e) => setNewSegEnglish(e.target.value)}
                  placeholder="English translation (optional if already in English)..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingSegment(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 hover:text-[#0F2942]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleAddManualSegment}
                    className="px-3 py-1.5 text-xs font-medium bg-[#0F2942] text-white rounded-md"
                  >
                    Add Statement
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAddingSegment(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add clinician-documented transcript statement</span>
              </button>
            )}
          </div>
        </section>

        {/* RIGHT PANE: Structured 6-Section Clinical Analysis & Clinician Approval */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {/* Header */}
          <div className="px-5 py-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F2942]">
                Structured Clinical Analysis & Review
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Edit summary fields and mark individual items verified before approval
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditMode((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2942] bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap no-print"
            >
              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{editMode ? 'Preview Mode' : 'Edit Fields'}</span>
            </button>
          </div>

          {/* 1. Procedure or Clinical Condition Discussed */}
          <div className="p-5 space-y-2">
            <h3 className="text-xs font-semibold text-[#0F2942]">
              1. Procedure or Clinical Condition Discussed
            </h3>
            {editMode ? (
              <textarea
                rows={2}
                value={procedureDiscussed}
                onChange={(e) => setProcedureDiscussed(e.target.value)}
                aria-label="Procedure or clinical condition discussed"
                className="w-full px-3 py-2 text-sm leading-relaxed bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            ) : (
              <p className="text-sm leading-relaxed text-slate-700">
                {procedureDiscussed}
              </p>
            )}
          </div>

          {/* 2. Risks and Complications Explicitly Mentioned */}
          <div className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#0F2942]">
                2. Risks and Complications Explicitly Mentioned
              </h3>
              <span className="text-[11px] text-slate-500">
                Transcript-supported only · Never inferred
              </span>
            </div>

            {risks.length === 0 ? (
              <p className="text-xs text-slate-500">
                No procedural risks or complications are currently documented from transcript evidence.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {risks.map((risk) => (
                  <li
                    key={risk.id}
                    className="flex items-start justify-between gap-3 text-sm pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm text-[#0F2942]">{risk.risk}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono tabular-nums">
                          {risk.sourceTimestamp}
                        </span>
                        {' · '}
                        <span>“{risk.sourceQuote}”</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 no-print">
                      <button
                        type="button"
                        onClick={() => handleToggleRiskVerified(risk.id)}
                        className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${
                          risk.verified
                            ? 'text-emerald-700'
                            : 'text-slate-500 hover:text-[#0F2942]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{risk.verified ? 'Verified' : 'Verify'}</span>
                      </button>
                      {editMode && (
                        <button
                          type="button"
                          onClick={() => handleRemoveRisk(risk.id)}
                          className="p-1 text-slate-400 hover:text-red-700"
                          aria-label={`Remove risk ${risk.risk}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {editMode && (
              <div className="flex gap-2 pt-1 no-print">
                <input
                  type="text"
                  value={newRiskText}
                  onChange={(e) => setNewRiskText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddRisk();
                    }
                  }}
                  placeholder="Add clinician-verified risk explicitly explained..."
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:bg-white focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={handleAddRisk}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#0F2942] bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
            )}
          </div>

          {/* 3. Treatment Plan Explained (+ Doctor Explanation Overview) */}
          <div className="p-5 space-y-3">
            <h3 className="text-xs font-semibold text-[#0F2942]">
              3. Treatment Plan Explained
            </h3>
            {editMode ? (
              <textarea
                rows={3}
                value={treatmentPlan}
                onChange={(e) => setTreatmentPlan(e.target.value)}
                aria-label="Treatment plan explained"
                className="w-full px-3 py-2 text-sm leading-relaxed bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            ) : (
              <p className="text-sm leading-relaxed text-slate-700">
                {treatmentPlan}
              </p>
            )}

            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <h4 className="text-[11px] font-medium text-slate-500">
                Overall Clinician Explanation Summary
              </h4>
              {editMode ? (
                <textarea
                  rows={2}
                  value={summaryText}
                  onChange={(e) => setSummaryText(e.target.value)}
                  aria-label="Overall clinician explanation summary"
                  className="w-full px-3 py-2 text-xs leading-relaxed bg-slate-50 border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:bg-white focus:border-teal-600"
                />
              ) : (
                <p className="text-xs leading-relaxed text-slate-600">
                  {summaryText}
                </p>
              )}
            </div>
          </div>

          {/* 4. Questions Raised by Patient or Relatives */}
          <div className="p-5 space-y-3">
            <h3 className="text-xs font-semibold text-[#0F2942]">
              4. Questions Raised by Patient or Relatives
            </h3>

            {questions.length === 0 ? (
              <p className="text-xs text-slate-500">
                No patient or family questions captured in the current transcript.
              </p>
            ) : (
              <div className="space-y-3">
                {questions.map((q) => (
                  <div
                    key={q.id}
                    className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-600">
                        {q.askedBy} ·{' '}
                        <span className="font-mono tabular-nums">
                          {q.sourceTimestamp}
                        </span>
                      </span>
                      <div className="flex items-center gap-3 no-print">
                        <button
                          type="button"
                          onClick={() => handleToggleQuestionAddressed(q.id)}
                          className={`text-xs font-medium ${
                            q.addressed ? 'text-teal-700' : 'text-amber-700'
                          }`}
                        >
                          {q.addressed ? 'Addressed' : 'Needs Follow-up'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleQuestionVerified(q.id)}
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            q.verified
                              ? 'text-emerald-700'
                              : 'text-slate-500 hover:text-[#0F2942]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{q.verified ? 'Verified' : 'Verify'}</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-sm font-medium text-[#0F2942]">
                      {q.question}
                    </p>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Captured reply: {q.doctorResponseSummary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5. Unclear Passages Requiring Verification */}
          <div className="p-5 space-y-3 bg-amber-50/30">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#0F2942]">
                5. Unclear Passages Requiring Verification
              </h3>
              <span className="font-mono tabular-nums text-xs text-amber-800">
                {unclearPassages.filter((u) => !u.verifiedByDoctor).length} unverified
              </span>
            </div>

            {unclearPassages.length === 0 ? (
              <p className="text-xs text-slate-600">
                No acoustically uncertain passages flagged in the transcript.
              </p>
            ) : (
              <div className="space-y-2.5">
                {unclearPassages.map((seg) => (
                  <div
                    key={seg.id}
                    className="p-3 bg-white border border-amber-200 rounded-md space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#0F2942]">
                        <span className="font-mono tabular-nums text-slate-500">
                          {seg.timestamp}
                        </span>{' '}
                        · {seg.speakerLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleSegmentUpdate(seg.id, {
                            verifiedByDoctor: !seg.verifiedByDoctor,
                          })
                        }
                        className={`inline-flex items-center gap-1 text-xs font-medium no-print ${
                          seg.verifiedByDoctor
                            ? 'text-emerald-700'
                            : 'text-amber-800 hover:text-[#0F2942]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {seg.verifiedByDoctor ? 'Passage Verified' : 'Mark Verified'}
                        </span>
                      </button>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      “{seg.englishTranslation}”
                    </p>
                    {seg.uncertaintyReason && (
                      <p className="text-[11px] text-amber-800">
                        Reason: {seg.uncertaintyReason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 6. Important Information Not Captured */}
          <div className="p-5 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#0F2942]">
                  6. Important Information Not Captured
                </h3>
                <span className="font-mono tabular-nums text-xs text-slate-600">
                  {notCapturedItems.filter((m) => !m.resolved).length} open
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                Missing documentation in this transcript does not prove that an explanation was not given verbally outside the recorded segment.
              </p>
            </div>

            {notCapturedItems.length === 0 ? (
              <p className="text-xs text-slate-600">
                No missing documentation items flagged.
              </p>
            ) : (
              <div className="space-y-3">
                {notCapturedItems.map((item) => (
                  <div
                    key={item.id}
                    className={`p-3 rounded-md border ${
                      item.resolved
                        ? 'bg-slate-50/70 border-slate-200'
                        : 'bg-white border-amber-200'
                    } space-y-2`}
                  >
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.resolved}
                        onChange={(e) =>
                          handleUpdateNotCaptured(item.id, {
                            resolved: e.target.checked,
                          })
                        }
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 shrink-0"
                      />
                      <div className="space-y-0.5 min-w-0">
                        <span className="block text-[11px] font-semibold text-slate-500">
                          {item.category} ·{' '}
                          {item.resolved
                            ? 'Verified / Addressed'
                            : 'Not Captured in Recording'}
                        </span>
                        <span
                          className={`block text-xs leading-relaxed ${
                            item.resolved
                              ? 'text-slate-500 line-through'
                              : 'text-[#0F2942]'
                          }`}
                        >
                          {item.description}
                        </span>
                      </div>
                    </label>

                    <input
                      type="text"
                      value={item.resolutionNote ?? ''}
                      onChange={(e) =>
                        handleUpdateNotCaptured(item.id, {
                          resolutionNote: e.target.value,
                        })
                      }
                      placeholder="Add clinician verification note (e.g., explained verbally prior to recording)..."
                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded text-[#0F2942] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-600"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Explicit Clinician Approval Panel */}
          <div className="p-5 space-y-4 bg-slate-50/70">
            <h3 className="text-sm font-semibold text-[#0F2942]">
              Clinician Sign-Off & Record Approval
            </h3>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label
                  htmlFor="reviewing-doctor"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Reviewing Clinician Name
                </label>
                <input
                  id="reviewing-doctor"
                  type="text"
                  value={reviewedBy}
                  onChange={(e) => setReviewedBy(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="clinician-notes"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Clinician Verification Notes
                </label>
                <textarea
                  id="clinician-notes"
                  rows={3}
                  value={clinicianNotes}
                  onChange={(e) => setClinicianNotes(e.target.value)}
                  placeholder="Document clarifications, verified risks, or scheduled family follow-up..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-[#0F2942] placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={attestation}
                onChange={(e) => setAttestation(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-400 text-teal-700 focus:ring-teal-600 shrink-0"
              />
              <span className="text-xs leading-relaxed text-[#0F2942]">
                I have reviewed and edited this transcript and structured clinical summary. I acknowledge this tool supports clinical communication documentation only and does not automatically certify informed consent or replace formal hospital procedures.
              </span>
            </label>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2 no-print">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handlePersist('in_review')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-[#0F2942] text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Save Draft Changes</span>
              </button>

              <button
                type="button"
                disabled={saving || !attestation}
                onClick={() => void handlePersist('approved')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F766E] hover:bg-[#0D655E] disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Approve Consultation Record</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
