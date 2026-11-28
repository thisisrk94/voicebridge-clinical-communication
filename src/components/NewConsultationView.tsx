import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileAudio,
  FileText,
  Info,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  ShieldCheck,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AudioTranscriptionResponse,
  ConsentProvider,
  ConsultationRecord,
  ConsultationType,
  PatientGender,
  SpokenLanguage,
  TranscriptSegment,
  TranscriptionStatusResponse,
} from '../types/clinical';
import {
  CONSULTATION_TYPE_LABELS,
  LANGUAGE_LABELS,
} from '../types/clinical';
import {
  createConsultation,
  fetchDemoTranscriptPreview,
  fetchTranscriptionStatus,
  transcribeRecordedAudio,
} from '../services/api';
import {
  formatBytes,
  formatDuration,
  generateSyntheticPatientId,
} from '../utils/format';

interface NewConsultationViewProps {
  initialType?: ConsultationType;
  onCancel: () => void;
  onConsultationCreated: (record: ConsultationRecord) => void;
}

const DEPARTMENTS = [
  'General Surgery',
  'Critical Care & ICU',
  'Internal Medicine',
  'Cardiology',
  'Orthopaedics',
  'Neurosurgery',
];

const PARTICIPANT_OPTIONS = [
  'Patient',
  'Patient’s Spouse',
  'Patient’s Son / Daughter',
  'Duty Nurse',
  'Anaesthetist',
];

type MicCaptureState = 'idle' | 'recording' | 'captured';

export function NewConsultationView({
  initialType = 'surgical_consent',
  onCancel,
  onConsultationCreated,
}: NewConsultationViewProps) {
  // 1. Encounter details (strictly synthetic — separate Age and Gender inputs)
  const [syntheticPatientId, setSyntheticPatientId] = useState(() =>
    generateSyntheticPatientId()
  );
  const [patientAge, setPatientAge] = useState('56');
  const [patientGender, setPatientGender] = useState<PatientGender>('Male');
  const [wardBed, setWardBed] = useState('Surgical Ward 4B · Bed 08');
  const [doctorName, setDoctorName] = useState('Dr. Karthik Subramanian');
  const [department, setDepartment] = useState(
    initialType === 'icu_assessment'
      ? 'Critical Care & ICU'
      : initialType === 'general_inpatient'
      ? 'Internal Medicine'
      : 'General Surgery'
  );
  const [consultationType, setConsultationType] =
    useState<ConsultationType>(initialType);
  const [language, setLanguage] = useState<SpokenLanguage>('ta-en');
  const [participants, setParticipants] = useState<string[]>([
    'Patient',
    'Patient’s Son / Daughter',
    'Duty Nurse',
  ]);

  // 2. Explicit Recording Consent (never auto-records)
  const [consentGivenBy, setConsentGivenBy] =
    useState<ConsentProvider>('Patient & Family');
  const [explicitConsent, setExplicitConsent] = useState(false);
  const [consentNote, setConsentNote] = useState(
    'Patient / authorised representative informed in their preferred language; explicit verbal consent confirmed prior to audio documentation.'
  );

  // 3. Actual Browser Microphone Capture (MediaRecorder API — preserved intact)
  const [micState, setMicState] = useState<MicCaptureState>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [capturedAudioBlob, setCapturedAudioBlob] = useState<Blob | null>(null);
  const [capturedAudioUrl, setCapturedAudioUrl] = useState<string | null>(null);
  const [capturedAudioMeta, setCapturedAudioMeta] = useState<{
    mimeType: string;
    sizeBytes: number;
  } | null>(null);

  // 4. Real Audio-to-Text Transcription State (Gemini server-side)
  const [transcriptionStatus, setTranscriptionStatus] =
    useState<TranscriptionStatusResponse | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(
    null
  );
  const [transcriptionResult, setTranscriptionResult] =
    useState<AudioTranscriptionResponse | null>(null);
  const [editedOriginalTranscript, setEditedOriginalTranscript] = useState('');
  const [editedEnglishTranslation, setEditedEnglishTranslation] = useState('');
  const [transcriptVerifiedByClinician, setTranscriptVerifiedByClinician] =
    useState(false);

  // 5. Separate Simulated Demonstration Transcript Preview (Testing Only)
  const [showDemoPreview, setShowDemoPreview] = useState(false);
  const [demoPreviewSegments, setDemoPreviewSegments] = useState<
    TranscriptSegment[]
  >([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Form submission state
  const [submittingMode, setSubmittingMode] = useState<
    | null
    | 'browser_microphone'
    | 'browser_microphone_transcribed_summary'
    | 'browser_microphone_transcribed_manual'
    | 'simulated_demo_transcript'
  >(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // MediaRecorder / Web Audio / Abort refs
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const transcribeAbortRef = useRef<AbortController | null>(null);
  const transcriptPanelsRef = useRef<HTMLElement | null>(null);

  const isBrowserMediaSupported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  // Fetch server-side transcription availability (app loads fine without API key)
  useEffect(() => {
    let cancelled = false;
    fetchTranscriptionStatus()
      .then((status) => {
        if (!cancelled) setTranscriptionStatus(status);
      })
      .catch(() => {
        // Non-blocking: transcription call will surface error cleanly if attempted
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (consultationType === 'icu_assessment') {
      setDepartment('Critical Care & ICU');
      setWardBed('Medical ICU · Bed ICU-05');
      setConsentGivenBy('Authorised Representative');
    } else if (consultationType === 'surgical_consent') {
      setDepartment('General Surgery');
      setWardBed('Surgical Ward 4B · Bed 08');
      setConsentGivenBy('Patient & Family');
    } else {
      setDepartment('Internal Medicine');
      setWardBed('General Medicine Ward 2A · Bed 14');
      setConsentGivenBy('Patient');
    }
  }, [consultationType]);

  // Refresh demo preview automatically if panel is open and type/language changes
  useEffect(() => {
    if (!showDemoPreview) return;
    let cancelled = false;
    setLoadingPreview(true);
    fetchDemoTranscriptPreview(consultationType, language)
      .then((res) => {
        if (!cancelled) {
          setDemoPreviewSegments(res.transcript);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDemoPreviewSegments([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showDemoPreview, consultationType, language]);

  const stopMediaResources = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close();
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    setAudioLevel(0);
  };

  useEffect(() => {
    return () => {
      stopMediaResources();
      if (transcribeAbortRef.current) {
        transcribeAbortRef.current.abort();
      }
      if (capturedAudioUrl) {
        URL.revokeObjectURL(capturedAudioUrl);
      }
    };
  }, [capturedAudioUrl]);

  const toggleParticipant = (label: string) => {
    setParticipants((prev) =>
      prev.includes(label)
        ? prev.filter((item) => item !== label)
        : [...prev, label]
    );
  };

  const clearCapturedAudio = () => {
    if (transcribeAbortRef.current) {
      transcribeAbortRef.current.abort();
      transcribeAbortRef.current = null;
    }
    if (capturedAudioUrl) {
      URL.revokeObjectURL(capturedAudioUrl);
      setCapturedAudioUrl(null);
    }
    setCapturedAudioBlob(null);
    setCapturedAudioMeta(null);
    setTranscriptionResult(null);
    setTranscriptionError(null);
    setEditedOriginalTranscript('');
    setEditedEnglishTranslation('');
    setTranscriptVerifiedByClinician(false);
    audioChunksRef.current = [];
    setElapsedSeconds(0);
    setMicError(null);
    setSubmitError(null);
  };

  const handleStartMicrophoneRecording = async () => {
    if (!explicitConsent) return;
    clearCapturedAudio();

    if (!isBrowserMediaSupported) {
      setMicError(
        'This browser does not support MediaRecorder audio capture. You can test the consultation workflow below using the clearly labelled Simulated Demonstration Transcript.'
      );
      return;
    }

    try {
      // Permission is requested ONLY here, after explicit clinician click
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (audioChunksRef.current.length > 0) {
          const mimeType = recorder.mimeType || 'audio/webm';
          const blob = new Blob(audioChunksRef.current, { type: mimeType });
          const objectUrl = URL.createObjectURL(blob);
          setCapturedAudioBlob(blob);
          setCapturedAudioUrl(objectUrl);
          setCapturedAudioMeta({
            mimeType,
            sizeBytes: blob.size,
          });
        }
      };

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        audioContextRef.current = ctx;
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const tickMeter = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteTimeDomainData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i += 1) {
            const centered = (dataArray[i] - 128) / 128;
            sum += centered * centered;
          }
          const rms = Math.sqrt(sum / dataArray.length);
          setAudioLevel(Math.min(100, Math.round(rms * 280)));
          rafRef.current = window.requestAnimationFrame(tickMeter);
        };
        rafRef.current = window.requestAnimationFrame(tickMeter);
      }

      recorder.start(500);
      setMicState('recording');
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      stopMediaResources();
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setMicError(
          'Microphone permission was denied by the browser. Allow microphone access in browser settings to record live audio, or load the separate Simulated Demonstration Transcript below for testing.'
        );
      } else if (err instanceof DOMException && err.name === 'NotFoundError') {
        setMicError(
          'No microphone input device was found on this device. You can still test the review workflow using the separate Simulated Demonstration Transcript below.'
        );
      } else {
        setMicError(
          'Unable to start browser microphone recording in this environment. Use the separate Simulated Demonstration Transcript below to evaluate the review workflow.'
        );
      }
    }
  };

  const handleStopMicrophoneRecording = () => {
    stopMediaResources();
    setMicState('captured');
  };

  const handleTranscribeRecordedAudio = async () => {
    if (!capturedAudioBlob || capturedAudioBlob.size === 0) {
      setTranscriptionError(
        'No recorded audio file is available yet. Record audio and press Stop Recording first.'
      );
      return;
    }

    const maxBytes = transcriptionStatus?.maxFileSizeBytes ?? 15 * 1024 * 1024;
    if (capturedAudioBlob.size > maxBytes) {
      setTranscriptionError(
        `Recorded audio (${formatBytes(capturedAudioBlob.size)}) exceeds the ${formatBytes(maxBytes)} upload limit. Please record a shorter segment.`
      );
      return;
    }

    setTranscribing(true);
    setTranscriptionError(null);
    setSubmitError(null);

    const controller = new AbortController();
    transcribeAbortRef.current = controller;

    try {
      const result = await transcribeRecordedAudio({
        audioBlob: capturedAudioBlob,
        language,
        consultationType,
        signal: controller.signal,
      });

      setTranscriptionResult(result);
      setEditedOriginalTranscript(result.verbatimTranscript);
      setEditedEnglishTranslation(result.englishTranslation);
      setTranscriptVerifiedByClinician(false);

      window.setTimeout(() => {
        transcriptPanelsRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 100);
    } catch (err) {
      setTranscriptionError(
        err instanceof Error
          ? err.message
          : 'Unable to transcribe the recorded audio file.'
      );
    } finally {
      transcribeAbortRef.current = null;
      setTranscribing(false);
    }
  };

  const handleCancelTranscription = () => {
    if (transcribeAbortRef.current) {
      transcribeAbortRef.current.abort();
      transcribeAbortRef.current = null;
    }
  };

  const handleCreateEncounter = async (
    action:
      | 'browser_microphone'
      | 'browser_microphone_transcribed_summary'
      | 'browser_microphone_transcribed_manual'
      | 'simulated_demo_transcript'
  ) => {
    if (!explicitConsent) {
      setSubmitError(
        'Explicit patient or authorised representative consent must be confirmed first.'
      );
      return;
    }

    const parsedAge = Number(patientAge);
    if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 120) {
      setSubmitError('Enter a valid synthetic patient age between 0 and 120.');
      return;
    }

    if (!syntheticPatientId.trim() || !doctorName.trim()) {
      setSubmitError('Synthetic Patient ID and Attending Doctor are required.');
      return;
    }

    if (
      action === 'browser_microphone_transcribed_summary' &&
      !transcriptVerifiedByClinician
    ) {
      setSubmitError(
        'Please review and edit the verbatim transcript and English translation and confirm the verification checkbox before generating structured clinical documentation.'
      );
      return;
    }

    setSubmittingMode(action);
    setSubmitError(null);

    try {
      const isTranscribedAction =
        action === 'browser_microphone_transcribed_summary' ||
        action === 'browser_microphone_transcribed_manual';

      const audioCaptureMode =
        action === 'simulated_demo_transcript'
          ? 'simulated_demo_transcript'
          : isTranscribedAction
          ? 'browser_microphone_transcribed'
          : 'browser_microphone';

      const created = await createConsultation({
        syntheticPatientId: syntheticPatientId.trim(),
        patientAge: Math.round(parsedAge),
        patientGender,
        wardBed: wardBed.trim() || 'Inpatient Ward',
        doctorName: doctorName.trim(),
        department,
        consultationType,
        language,
        explicitPatientConsentConfirmed: true,
        consentGivenBy,
        consentNote: consentNote.trim(),
        participantsPresent:
          participants.length > 0 ? participants : ['Patient'],
        durationSeconds:
          action === 'simulated_demo_transcript'
            ? 145
            : Math.max(elapsedSeconds, 1),
        audioCaptureMode,
        audioMeta:
          action === 'simulated_demo_transcript'
            ? { capturedLocally: false, transcribed: false }
            : {
                capturedLocally: true,
                mimeType:
                  transcriptionResult?.mimeType ??
                  capturedAudioMeta?.mimeType ??
                  'audio/webm',
                sizeBytes:
                  transcriptionResult?.sizeBytes ??
                  capturedAudioMeta?.sizeBytes,
                transcribed: isTranscribedAction,
                transcriptionModel: isTranscribedAction
                  ? transcriptionResult?.model
                  : undefined,
                transcribedAt: isTranscribedAction
                  ? transcriptionResult?.transcribedAt
                  : undefined,
              },
        transcribedPayload: isTranscribedAction
          ? {
              verbatimOriginalText: editedOriginalTranscript.trim(),
              englishTranslationText: editedEnglishTranslation.trim(),
              segments: transcriptionResult?.segments ?? [],
              verifiedByClinician: transcriptVerifiedByClinician,
              generateSummaryFromVerifiedTranscript:
                action === 'browser_microphone_transcribed_summary',
              transcriptionModel: transcriptionResult?.model,
              transcribedAt: transcriptionResult?.transcribedAt,
            }
          : undefined,
      });

      onConsultationCreated(created);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to save consultation encounter.'
      );
    } finally {
      setSubmittingMode(null);
    }
  };

  const isRecording = micState === 'recording';
  const meterBars = Array.from({ length: 16 }, (_, idx) => {
    const threshold = (idx + 1) * 6;
    return isRecording && audioLevel >= threshold;
  });

  const isServerTranscriptionUnconfigured =
    transcriptionStatus !== null && !transcriptionStatus.configured;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-1">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0F2942] mb-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Overview</span>
        </button>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F2942]">
          New Inpatient Consultation
        </h1>
        <p className="text-sm text-slate-600">
          Enter synthetic encounter details, confirm explicit verbal consent, record consultation audio via browser microphone, and transcribe recorded speech into separate editable verbatim and English panels.
        </p>
      </div>

      {submitError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-xs font-medium text-red-800"
        >
          {submitError}
        </div>
      )}

      {/* Main 2-Column Clinical Workflow */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols): Encounter Form & Mandatory Consent */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {/* 1. Synthetic Patient & Clinician Details */}
          <div className="p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F2942]">
                1. Synthetic Encounter & Clinician Details
              </h2>
              <span className="text-xs text-slate-500">
                Synthetic demo identifiers only · Do not enter real patient names
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
              <div className="sm:col-span-3">
                <label
                  htmlFor="synthetic-patient-id"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Synthetic Patient ID
                </label>
                <div className="flex gap-2">
                  <input
                    id="synthetic-patient-id"
                    type="text"
                    value={syntheticPatientId}
                    onChange={(e) => setSyntheticPatientId(e.target.value)}
                    disabled={isRecording || transcribing}
                    className="flex-1 min-w-0 px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 disabled:bg-slate-50"
                  />
                  <button
                    type="button"
                    disabled={isRecording || transcribing}
                    onClick={() =>
                      setSyntheticPatientId(generateSyntheticPatientId())
                    }
                    className="px-2.5 py-2 border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    title="Generate synthetic patient ID"
                    aria-label="Generate new synthetic patient ID"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="sm:col-span-1">
                <label
                  htmlFor="patient-age"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Age (Yrs)
                </label>
                <input
                  id="patient-age"
                  type="number"
                  min={0}
                  max={120}
                  value={patientAge}
                  onChange={(e) => setPatientAge(e.target.value)}
                  disabled={isRecording || transcribing}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 disabled:bg-slate-50"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="patient-gender"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Gender
                </label>
                <select
                  id="patient-gender"
                  value={patientGender}
                  onChange={(e) =>
                    setPatientGender(e.target.value as PatientGender)
                  }
                  disabled={isRecording || transcribing}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 disabled:bg-slate-50"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other / Unspecified">Other / Unspecified</option>
                </select>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="doctor-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Attending Doctor
                </label>
                <input
                  id="doctor-name"
                  type="text"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  disabled={isRecording || transcribing}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 disabled:bg-slate-50"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="department"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Department
                </label>
                <select
                  id="department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  disabled={isRecording || transcribing}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 disabled:bg-slate-50"
                >
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-6">
                <label
                  htmlFor="ward-bed"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Inpatient Ward & Bed Location
                </label>
                <input
                  id="ward-bed"
                  type="text"
                  value={wardBed}
                  onChange={(e) => setWardBed(e.target.value)}
                  disabled={isRecording || transcribing}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 disabled:bg-slate-50"
                />
              </div>
            </div>
          </div>

          {/* 2. Consultation Type & Language */}
          <div className="p-6 space-y-5">
            <h2 className="text-sm font-semibold text-[#0F2942]">
              2. Consultation Type, Language & Participants
            </h2>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Consultation Type
              </span>
              <div
                role="group"
                aria-label="Consultation type"
                className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-md"
              >
                {(
                  [
                    'surgical_consent',
                    'icu_assessment',
                    'general_inpatient',
                  ] as ConsultationType[]
                ).map((type) => (
                  <button
                    key={type}
                    type="button"
                    disabled={isRecording || transcribing}
                    onClick={() => setConsultationType(type)}
                    className={`px-2.5 py-2 text-xs font-medium rounded transition-colors truncate ${
                      consultationType === type
                        ? 'bg-white text-[#0F2942] shadow-xs'
                        : 'text-slate-600 hover:text-[#0F2942]'
                    } disabled:opacity-60`}
                    title={CONSULTATION_TYPE_LABELS[type]}
                  >
                    {CONSULTATION_TYPE_LABELS[type]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Spoken Language
              </span>
              <div
                role="group"
                aria-label="Spoken language"
                className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-md"
              >
                {(['ta', 'en', 'ta-en'] as SpokenLanguage[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    disabled={isRecording || transcribing}
                    onClick={() => setLanguage(lang)}
                    className={`px-3 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      language === lang
                        ? 'bg-white text-[#0F2942] shadow-xs'
                        : 'text-slate-600 hover:text-[#0F2942]'
                    } disabled:opacity-60`}
                  >
                    {LANGUAGE_LABELS[lang]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Participants Present
              </span>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {PARTICIPANT_OPTIONS.map((person) => (
                  <label
                    key={person}
                    className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={participants.includes(person)}
                      onChange={() => toggleParticipant(person)}
                      disabled={isRecording || transcribing}
                      className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span>{person}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Mandatory Explicit Consent Gate */}
          <div className="p-6 space-y-4 bg-slate-50/60">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className="w-4 h-4 text-teal-700 shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-[#0F2942]">
                3. Explicit Recording Consent Confirmation
              </h2>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Consent Provided By
              </span>
              <div
                role="group"
                aria-label="Consent provided by"
                className="inline-flex flex-wrap gap-1.5 p-1 bg-slate-200/70 rounded-md"
              >
                {(
                  [
                    'Patient',
                    'Authorised Representative',
                    'Patient & Family',
                  ] as ConsentProvider[]
                ).map((provider) => (
                  <button
                    key={provider}
                    type="button"
                    disabled={isRecording || transcribing}
                    onClick={() => setConsentGivenBy(provider)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      consentGivenBy === provider
                        ? 'bg-white text-[#0F2942] shadow-xs'
                        : 'text-slate-600 hover:text-[#0F2942]'
                    }`}
                  >
                    {provider}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-3 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={explicitConsent}
                onChange={(e) => setExplicitConsent(e.target.checked)}
                disabled={isRecording || transcribing}
                className="mt-0.5 w-4 h-4 rounded border-slate-400 text-teal-700 focus:ring-teal-600 shrink-0"
              />
              <span className="text-xs leading-relaxed text-[#0F2942]">
                I confirm that the{' '}
                <strong>{consentGivenBy.toLowerCase()}</strong> has been explicitly
                informed before recording begins and has granted verbal consent for
                audio communication documentation. Recording will never start
                automatically and this check does not replace formal written hospital
                consent.
              </span>
            </label>

            <div>
              <label
                htmlFor="consent-note"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Consent Documentation Note
              </label>
              <input
                id="consent-note"
                type="text"
                value={consentNote}
                onChange={(e) => setConsentNote(e.target.value)}
                disabled={isRecording || transcribing}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (5 cols): Panel A (Real Mic + Transcribe) & Panel B (Separate Demo Mode) */}
        <div className="lg:col-span-5 space-y-6">
          {/* PANEL A: Real Browser Microphone Capture (MediaRecorder) + Real Transcription */}
          <section className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="p-6 space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-[#0F2942]">
                  Browser Microphone Audio Capture
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Records real audio with browser MediaRecorder. Permission is requested only when you click Start Recording.
                </p>
              </div>

              {/* Status & Elapsed Timer Box */}
              <div className="bg-[#F7F9FC] border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600">
                    Recording Status
                  </span>
                  {micState === 'recording' ? (
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-red-700">
                      <span
                        className="w-2 h-2 rounded-full bg-red-600 animate-pulse"
                        aria-hidden="true"
                      />
                      <span>Recording Active</span>
                    </span>
                  ) : transcribing ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Transcribing Audio...</span>
                    </span>
                  ) : transcriptionResult ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Audio Transcribed · Review Below</span>
                    </span>
                  ) : micState === 'captured' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2942]">
                      <FileAudio className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                      <span>Audio Recorded · Not Yet Transcribed</span>
                    </span>
                  ) : !explicitConsent ? (
                    <span className="text-xs font-medium text-amber-700">
                      Locked · Consent Required
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-teal-700">
                      Ready to Record
                    </span>
                  )}
                </div>

                <div className="text-center py-1">
                  <div
                    aria-live="polite"
                    className="text-4xl font-semibold font-mono tabular-nums tracking-tight text-[#0F2942]"
                  >
                    {formatDuration(elapsedSeconds)}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {CONSULTATION_TYPE_LABELS[consultationType]} ·{' '}
                    {LANGUAGE_LABELS[language]}
                  </p>
                </div>

                {/* Live Audio Input Meter */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Microphone Input Level</span>
                    </span>
                    <span className="font-mono tabular-nums">
                      {isRecording ? `${audioLevel}%` : 'Inactive'}
                    </span>
                  </div>
                  <div className="grid grid-cols-16 gap-1 h-2.5" aria-hidden="true">
                    {meterBars.map((active, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xs transition-colors duration-100 ${
                          active
                            ? idx >= 13
                              ? 'bg-amber-500'
                              : 'bg-teal-600'
                            : 'bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {isServerTranscriptionUnconfigured && micState !== 'captured' && (
                <div className="bg-amber-50 border border-amber-200 rounded-md p-3 flex items-start gap-2 text-xs text-amber-900">
                  <AlertTriangle
                    className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p className="leading-relaxed">
                    <strong className="font-semibold">
                      Live audio transcription not configured:
                    </strong>{' '}
                    Set <span className="font-mono">GEMINI_API_KEY</span> in the server environment to enable Gemini speech-to-text. Microphone recording, manual documentation, simulated demos, and PDF/text exports remain fully available.
                  </p>
                </div>
              )}

              {!isBrowserMediaSupported && (
                <div className="bg-amber-50 border border-amber-200 rounded-md p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                  <MicOff
                    className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p className="leading-relaxed">
                    MediaRecorder audio capture is not available in this browser. Use the separate Simulated Demonstration Transcript panel below to test the workflow.
                  </p>
                </div>
              )}

              {micError && (
                <div
                  role="alert"
                  className="bg-amber-50 border border-amber-200 rounded-md p-3.5 flex items-start gap-2.5 text-xs text-amber-900"
                >
                  <MicOff
                    className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p className="leading-relaxed">{micError}</p>
                </div>
              )}

              {/* Start / Stop Recording Controls */}
              <div>
                {!isRecording ? (
                  <button
                    type="button"
                    disabled={
                      !explicitConsent || transcribing || submittingMode !== null
                    }
                    onClick={handleStartMicrophoneRecording}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-[#0F766E] hover:bg-[#0D655E] disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium rounded-md transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {micState === 'captured'
                        ? 'Record Again (Microphone)'
                        : 'Start Recording'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStopMicrophoneRecording}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white text-sm font-medium rounded-md transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Square
                      className="w-4 h-4 fill-current shrink-0"
                      aria-hidden="true"
                    />
                    <span>Stop Recording</span>
                  </button>
                )}

                {!explicitConsent && (
                  <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-2.5">
                    <AlertTriangle
                      className="w-3.5 h-3.5 text-amber-600 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Confirm explicit consent before starting recording.</span>
                  </p>
                )}
              </div>

              {/* Captured Local Audio Playback + Real "Transcribe Audio" Action */}
              {micState === 'captured' && (
                <div className="space-y-3.5 pt-2 border-t border-slate-200">
                  {capturedAudioUrl && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span className="font-medium text-[#0F2942]">
                          Recorded Audio File
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-500">
                          {capturedAudioMeta?.mimeType || 'audio/webm'} ·{' '}
                          {formatBytes(capturedAudioMeta?.sizeBytes)}
                        </span>
                      </div>
                      <audio controls src={capturedAudioUrl} className="w-full h-10" />
                    </div>
                  )}

                  {/* Clear Server Configuration Notice if GEMINI_API_KEY is not set */}
                  {isServerTranscriptionUnconfigured && (
                    <div className="bg-amber-50 border border-amber-200 rounded-md p-3 flex items-start gap-2 text-xs text-amber-900">
                      <AlertTriangle
                        className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <p className="leading-relaxed">
                        <strong className="font-semibold">
                          Transcription service not configured:
                        </strong>{' '}
                        Set <span className="font-mono">GEMINI_API_KEY</span> in the server environment to enable real audio-to-text transcription. You may still save this recorded encounter without transcription or test with the separate simulated demo transcript below.
                      </p>
                    </div>
                  )}

                  {/* Transcription API / Format / Size / Network Error */}
                  {transcriptionError && (
                    <div
                      role="alert"
                      className="bg-red-50 border border-red-200 rounded-md p-3 space-y-1.5 text-xs text-red-900"
                    >
                      <p className="font-semibold">Audio Transcription Error</p>
                      <p className="leading-relaxed">{transcriptionError}</p>
                    </div>
                  )}

                  {/* Primary "Transcribe Audio" Button */}
                  <div className="space-y-2">
                    {!transcribing ? (
                      <button
                        type="button"
                        disabled={
                          !capturedAudioBlob ||
                          isServerTranscriptionUnconfigured ||
                          submittingMode !== null
                        }
                        onClick={() => void handleTranscribeRecordedAudio()}
                        className="w-full min-h-[44px] px-4 py-2.5 bg-[#0F2942] hover:bg-[#183B5C] disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium rounded-md transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <FileAudio className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          {transcriptionResult
                            ? 'Re-transcribe Recorded Audio'
                            : 'Transcribe Audio'}
                        </span>
                      </button>
                    ) : (
                      <div className="flex gap-2">
                        <div className="flex-1 min-h-[44px] px-4 py-2.5 bg-[#0F2942] text-white text-xs font-medium rounded-md inline-flex items-center justify-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                          <span>Sending recorded audio for transcription...</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleCancelTranscription}
                          className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Cancel</span>
                        </button>
                      </div>
                    )}

                    {/* Keep honest untranscribed save path when audio has NOT been transcribed */}
                    {!transcriptionResult && (
                      <>
                        <div className="bg-slate-50 border border-slate-200 rounded-md p-3 flex items-start gap-2 text-xs text-slate-600">
                          <Info
                            className="w-4 h-4 text-[#0F2942] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <p className="leading-relaxed">
                            Recorded audio is not marked as transcribed until you click{' '}
                            <strong>Transcribe Audio</strong> and processing succeeds.
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={
                            !explicitConsent ||
                            transcribing ||
                            submittingMode !== null
                          }
                          onClick={() =>
                            void handleCreateEncounter('browser_microphone')
                          }
                          className="w-full min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 disabled:opacity-50 text-[#0F2942] border border-slate-300 text-xs font-medium rounded-md transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          {submittingMode === 'browser_microphone' ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              <span>Saving Untranscribed Encounter...</span>
                            </>
                          ) : (
                            <span>Save Without Transcribing (Untranscribed Audio)</span>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* PANEL B: Clearly Separated Simulated Demonstration Transcript (Testing Only) */}
          <section className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="p-6 space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#0F2942]">
                    Simulated Demonstration Transcript
                  </h2>
                  <span className="text-[11px] font-medium text-teal-800">
                    Testing Mode · Separate from Mic
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  For offline testing without microphone audio, load a clearly labelled synthetic{' '}
                  <strong>{LANGUAGE_LABELS[language]}</strong> transcript for{' '}
                  <strong>{CONSULTATION_TYPE_LABELS[consultationType]}</strong>.
                  Simulated content is never used as real recorded audio.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={isRecording || transcribing}
                  onClick={() => setShowDemoPreview((prev) => !prev)}
                  className="flex-1 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-[#0F2942] text-xs font-medium rounded-md transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {showDemoPreview
                      ? 'Hide Sample Transcript'
                      : 'Preview Sample Transcript'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={
                    !explicitConsent ||
                    isRecording ||
                    transcribing ||
                    submittingMode !== null
                  }
                  onClick={() =>
                    void handleCreateEncounter('simulated_demo_transcript')
                  }
                  className="flex-1 px-3.5 py-2 bg-white hover:bg-teal-50 disabled:bg-slate-100 disabled:text-slate-400 text-[#0F2942] border border-slate-300 hover:border-teal-400 text-xs font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {submittingMode === 'simulated_demo_transcript' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Loading Demo...</span>
                    </>
                  ) : (
                    <span>Load Demo Transcript & Review</span>
                  )}
                </button>
              </div>

              {showDemoPreview && (
                <div className="border border-slate-200 rounded-md bg-[#F7F9FC] p-3.5 space-y-2.5 max-h-64 overflow-y-auto">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 border-b border-slate-200 pb-2">
                    <span className="font-semibold text-[#0F2942]">
                      Simulated Transcript Preview ({LANGUAGE_LABELS[language]})
                    </span>
                    <span>Synthetic demo content only</span>
                  </div>

                  {loadingPreview ? (
                    <p className="text-xs text-slate-500 py-2">
                      Loading demonstration dialogue...
                    </p>
                  ) : (
                    demoPreviewSegments.map((seg) => (
                      <div
                        key={seg.id}
                        className="text-xs space-y-0.5 pb-2 border-b border-slate-200/70 last:border-b-0 last:pb-0"
                      >
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="font-mono tabular-nums">
                            {seg.timestamp}
                          </span>
                          <span>·</span>
                          <span className="font-semibold text-[#0F2942]">
                            {seg.speakerLabel}
                          </span>
                          {seg.uncertain && (
                            <>
                              <span>·</span>
                              <span className="text-amber-700 font-medium">
                                Uncertain audio
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-[#0F2942] leading-relaxed">
                          {seg.originalText}
                        </p>
                        {language !== 'en' && (
                          <p className="text-slate-600 leading-relaxed">
                            EN: {seg.englishTranslation}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* FULL-WIDTH DUAL EDITABLE TRANSCRIPT PANELS (Appears ONLY after real audio transcription succeeds) */}
      {transcriptionResult && (
        <section
          ref={transcriptPanelsRef}
          aria-label="Editable Real Audio Transcript and English Translation"
          className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200"
        >
          <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#0F2942]">
                4. Review & Edit Real Audio Transcript Before Generating Clinical Documentation
              </h2>
              <p className="text-xs text-slate-600">
                Verify drug names, dosages, anatomical terms, and any{' '}
                <span className="font-mono">[unclear]</span> or{' '}
                <span className="font-mono">[unintelligible]</span> passages below.
                Structured clinical summaries and risks will be generated strictly from your verified text.
              </p>
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums shrink-0">
              {transcriptionResult.model} · {transcriptionResult.mimeType} ·{' '}
              {formatBytes(transcriptionResult.sizeBytes)}
            </div>
          </div>

          {/* Two Separate Editable Panels Side-by-Side */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Panel 1: Original-Language Verbatim Transcript */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="verbatim-original-panel"
                  className="text-xs font-semibold text-[#0F2942]"
                >
                  Original-Language Verbatim Transcript ({LANGUAGE_LABELS[language]})
                </label>
                <span className="text-[11px] text-slate-500">
                  {transcriptionResult.detectedLanguageNote}
                </span>
              </div>
              <textarea
                id="verbatim-original-panel"
                rows={10}
                value={editedOriginalTranscript}
                onChange={(e) => {
                  setEditedOriginalTranscript(e.target.value);
                  setTranscriptVerifiedByClinician(false);
                }}
                className="w-full px-3.5 py-3 text-sm leading-relaxed bg-[#F7F9FC] focus:bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
              <p className="text-[11px] text-slate-500">
                Preserves spoken Tamil, English, Tamil-English code-switching, medical terminology, dosages, and uncertainty markers.
              </p>
            </div>

            {/* Panel 2: English Clinical Translation */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="english-translation-panel"
                  className="text-xs font-semibold text-[#0F2942]"
                >
                  English Clinical Translation
                </label>
                <span className="text-[11px] text-slate-500">
                  Preserves original clinical meaning
                </span>
              </div>
              <textarea
                id="english-translation-panel"
                rows={10}
                value={editedEnglishTranslation}
                onChange={(e) => {
                  setEditedEnglishTranslation(e.target.value);
                  setTranscriptVerifiedByClinician(false);
                }}
                className="w-full px-3.5 py-3 text-sm leading-relaxed bg-[#F7F9FC] focus:bg-white border border-slate-300 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
              <p className="text-[11px] text-slate-500">
                Edit any clinical wording above before generating structured risks, treatment plan, and patient questions.
              </p>
            </div>
          </div>

          {/* Flagged Uncertain / Unintelligible Passages */}
          {transcriptionResult.uncertainPassages.length > 0 && (
            <div className="px-6 py-4 bg-amber-50/45 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>
                  Uncertain or Unintelligible Audio Passages Flagged (
                  {transcriptionResult.uncertainPassages.length})
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {transcriptionResult.uncertainPassages.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 bg-white border border-amber-200 rounded-md text-xs space-y-1"
                  >
                    <div className="font-mono tabular-nums text-[11px] text-slate-500">
                      {item.timestamp}
                    </div>
                    <p className="font-medium text-[#0F2942]">“{item.excerpt}”</p>
                    <p className="text-amber-800">{item.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Clinician Transcript Verification Gate & Structured Summary Generation */}
          <div className="p-6 bg-slate-50/70 space-y-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={transcriptVerifiedByClinician}
                onChange={(e) =>
                  setTranscriptVerifiedByClinician(e.target.checked)
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-400 text-teal-700 focus:ring-teal-600 shrink-0"
              />
              <span className="text-xs leading-relaxed text-[#0F2942]">
                I have reviewed and edited both the original-language verbatim transcript and English clinical translation above, checked any uncertain medical terms or dosages, and confirm this verified transcript should be used to generate structured clinical documentation.
              </span>
            </label>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3">
              <button
                type="button"
                disabled={submittingMode !== null}
                onClick={() =>
                  void handleCreateEncounter(
                    'browser_microphone_transcribed_manual'
                  )
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-[#0F2942] text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
              >
                {submittingMode === 'browser_microphone_transcribed_manual' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Saving Transcript...</span>
                  </>
                ) : (
                  <span>Save Edited Transcript (Manual Summary)</span>
                )}
              </button>

              <button
                type="button"
                disabled={
                  !transcriptVerifiedByClinician || submittingMode !== null
                }
                onClick={() =>
                  void handleCreateEncounter(
                    'browser_microphone_transcribed_summary'
                  )
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F766E] hover:bg-[#0D655E] disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
              >
                {submittingMode === 'browser_microphone_transcribed_summary' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Generating Clinical Documentation...</span>
                  </>
                ) : (
                  <span>Generate Clinical Documentation & Open Review</span>
                )}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
