import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  ConsultationRecord,
  ConsultationType,
  ReviewStatus,
  SpokenLanguage,
} from '../types/clinical';
import {
  CONSULTATION_TYPE_LABELS,
  LANGUAGE_LABELS,
} from '../types/clinical';
import {
  countUnresolvedFlags,
  formatClinicalDateTime,
  formatDuration,
} from '../utils/format';
import { StatusIndicator } from './StatusIndicator';

interface ConsultationHistoryViewProps {
  records: ConsultationRecord[];
  loading: boolean;
  onOpenRecord: (id: string) => void;
  onStartConsultation: () => void;
  onResetDemoData: () => Promise<void>;
}

export function ConsultationHistoryView({
  records,
  loading,
  onOpenRecord,
  onStartConsultation,
  onResetDemoData,
}: ConsultationHistoryViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReviewStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | ConsultationType>('all');
  const [languageFilter, setLanguageFilter] = useState<'all' | SpokenLanguage>('all');
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  const filtered = useMemo(() => {
    return records.filter((rec) => {
      if (statusFilter !== 'all' && rec.reviewStatus !== statusFilter) return false;
      if (typeFilter !== 'all' && rec.consultationType !== typeFilter) return false;
      if (languageFilter !== 'all' && rec.language !== languageFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          rec.encounterId.toLowerCase().includes(q) ||
          rec.syntheticPatientId.toLowerCase().includes(q) ||
          rec.doctorName.toLowerCase().includes(q) ||
          rec.department.toLowerCase().includes(q) ||
          rec.analysis.procedureOrConditionDiscussed.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [records, statusFilter, typeFilter, languageFilter, search]);

  const hasActiveFilters =
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    languageFilter !== 'all' ||
    search.trim().length > 0;

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await onResetDemoData();
      setConfirmingReset(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F2942]">
            Consultation Records
          </h1>
          <p className="text-sm text-slate-600">
            Synthetic inpatient encounters persisted locally across sessions. Review, edit, verify, and approve clinical communication records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {confirmingReset ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-md text-xs">
              <span className="text-amber-900 font-medium">Reset local demo records?</span>
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleConfirmReset()}
                className="font-semibold text-red-700 hover:text-red-900"
              >
                {resetting ? 'Resetting...' : 'Confirm'}
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmingReset(false)}
                className="text-slate-600 hover:text-[#0F2942]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Demo Data</span>
            </button>
          )}

          <button
            type="button"
            onClick={onStartConsultation}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Consultation</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search encounter ID, patient ID, doctor, procedure..."
                aria-label="Search consultation records"
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-[#0F2942] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as 'all' | ConsultationType)
              }
              aria-label="Filter by consultation type"
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600"
            >
              <option value="all">All Consultation Types</option>
              <option value="surgical_consent">Surgical Consent Discussion</option>
              <option value="icu_assessment">ICU Family Assessment</option>
              <option value="general_inpatient">General Inpatient Ward Round</option>
            </select>

            <select
              value={languageFilter}
              onChange={(e) =>
                setLanguageFilter(e.target.value as 'all' | SpokenLanguage)
              }
              aria-label="Filter by spoken language"
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-[#0F2942] focus:outline-none focus:border-teal-600"
            >
              <option value="all">All Languages</option>
              <option value="ta">Tamil</option>
              <option value="en">English</option>
              <option value="ta-en">Tamil-English Mixed</option>
            </select>
          </div>

          <div
            role="group"
            aria-label="Filter by review status"
            className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start xl:self-auto"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pending_review', label: 'Pending Review' },
                { id: 'in_review', label: 'In Review' },
                { id: 'approved', label: 'Approved' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-[#0F2942] shadow-xs'
                    : 'text-slate-600 hover:text-[#0F2942]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* High-Density Clinical Records Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Encounter ID</th>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Type & Clinical Topic</th>
                <th className="py-3 px-4">Clinician / Dept</th>
                <th className="py-3 px-4">Language / Source</th>
                <th className="py-3 px-4">Verification Flags</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Record</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading && records.length === 0 ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={8} className="py-4 px-5">
                      <div className="h-4 bg-slate-100 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-5 text-center">
                    <p className="text-sm font-medium text-[#0F2942]">
                      No consultation records match your current filters
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Try clearing your search filters or start a new inpatient consultation.
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setStatusFilter('all');
                          setTypeFilter('all');
                          setLanguageFilter('all');
                        }}
                        className="mt-3 text-xs font-semibold text-teal-700 hover:text-teal-900 underline"
                      >
                        Clear all filters
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((record) => {
                  const flags = countUnresolvedFlags(record);
                  const sourceText =
                    record.transcriptSource === 'gemini_audio_transcription'
                      ? 'Real audio transcript'
                      : record.transcriptSource === 'untranscribed_mic_audio'
                      ? 'Mic audio · Untranscribed'
                      : record.transcriptSource === 'manual_entry'
                      ? 'Manual notes'
                      : 'Simulated demo';

                  return (
                    <tr
                      key={record.id}
                      onClick={() => onOpenRecord(record.id)}
                      className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5 align-middle">
                        <div className="font-mono text-xs font-semibold text-[#0F2942] tabular-nums">
                          {record.encounterId}
                        </div>
                        <div className="font-mono text-xs text-slate-500 tabular-nums mt-0.5">
                          {record.syntheticPatientId} · {record.patientAgeSex}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <div className="font-mono text-xs text-slate-700 tabular-nums">
                          {formatClinicalDateTime(record.createdAt)}
                        </div>
                        <div className="font-mono text-xs text-slate-500 tabular-nums mt-0.5">
                          {formatDuration(record.durationSeconds)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle max-w-xs">
                        <div className="text-sm font-medium text-[#0F2942]">
                          {CONSULTATION_TYPE_LABELS[record.consultationType]}
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {record.analysis.procedureOrConditionDiscussed}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <div className="text-xs font-medium text-[#0F2942]">
                          {record.doctorName}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {record.department}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <div className="text-xs text-slate-700">
                          {LANGUAGE_LABELS[record.language]}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {sourceText}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle text-xs whitespace-nowrap">
                        {flags.total > 0 ? (
                          <div className="text-amber-700 font-medium inline-flex items-center gap-1.5">
                            <AlertTriangle
                              className="w-3.5 h-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="tabular-nums">
                              {flags.uncertainCount > 0
                                ? `${flags.uncertainCount} audio`
                                : ''}
                              {flags.uncertainCount > 0 && flags.missingCount > 0
                                ? ' · '
                                : ''}
                              {flags.missingCount > 0
                                ? `${flags.missingCount} review`
                                : ''}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500">Cleared</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <StatusIndicator status={record.reviewStatus} />
                      </td>
                      <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenRecord(record.id);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900"
                        >
                          <span>
                            {record.reviewStatus === 'approved'
                              ? 'View'
                              : 'Review & Edit'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/50 text-xs text-slate-500 tabular-nums">
          Displaying {filtered.length} of {records.length} synthetic consultation records · Saved locally for demonstration persistence
        </div>
      </section>
    </div>
  );
}
