import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Mic,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type {
  ConsultationRecord,
  ConsultationType,
  DashboardSummary,
  ReviewStatus,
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

interface DashboardViewProps {
  summary: DashboardSummary | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onStartConsultation: (presetType?: ConsultationType) => void;
  onOpenRecord: (id: string) => void;
  onViewAllHistory: () => void;
}

export function DashboardView({
  summary,
  loading,
  error,
  onRefresh,
  onStartConsultation,
  onOpenRecord,
  onViewAllHistory,
}: DashboardViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | ReviewStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredEncounters = useMemo(() => {
    const list = summary?.recentEncounters ?? [];
    return list.filter((rec) => {
      if (statusFilter !== 'all' && rec.reviewStatus !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          rec.encounterId.toLowerCase().includes(q) ||
          rec.syntheticPatientId.toLowerCase().includes(q) ||
          rec.doctorName.toLowerCase().includes(q) ||
          rec.department.toLowerCase().includes(q) ||
          CONSULTATION_TYPE_LABELS[rec.consultationType].toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [summary, statusFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Page Heading & Primary Workspace Action */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F2942]">
            Inpatient Communication Overview
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Document and review doctor–patient–family discussions across surgical consent, ICU updates, and inpatient ward rounds.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-md transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => onStartConsultation()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F2942] hover:bg-[#183B5C] text-white text-sm font-medium rounded-md transition-colors whitespace-nowrap"
          >
            <Mic className="w-4 h-4 text-teal-300" aria-hidden="true" />
            <span>Start New Consultation</span>
          </button>
        </div>
      </div>

      {/* Prototype & Clinical Safety Boundary Notice */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-start gap-3 text-xs text-slate-600">
        <ShieldAlert className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-[#0F2942]">Educational Prototype Environment:</strong>{' '}
          All encounters below use synthetic demonstration records only. VoiceBridge separates verbatim captured speech from AI-generated summaries and requires clinician verification prior to approval. It is not a hospital EMR and does not certify legal consent.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-center justify-between gap-4 text-sm text-red-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="text-xs font-semibold underline hover:text-red-900 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* 4-Column KPI Summary Strip (Single Elevation, Hairline Dividers) */}
      <section
        aria-label="Consultation Metrics"
        className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Documented Consultations</p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-[#0F2942]">
            {loading && !summary ? '—' : summary?.totalConsultations ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">Synthetic inpatient encounters</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Pending Doctor Reviews</p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-amber-700">
            {loading && !summary
              ? '—'
              : (summary?.pendingDoctorReviews ?? 0) + (summary?.inReviewCount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary
              ? `${summary.pendingDoctorReviews} awaiting start · ${summary.inReviewCount} in review`
              : 'Awaiting clinician verification'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Completed Consultation Records</p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-emerald-700">
            {loading && !summary ? '—' : summary?.completedRecords ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">Verified and approved by clinician</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Unresolved Safety & Audio Flags</p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-[#0F2942]">
            {loading && !summary ? '—' : summary?.unresolvedSafetyFlags ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">Uncertain passages or missing details</p>
        </div>
      </section>

      {/* Quick Start Clinical Scenarios Bar */}
      <section
        aria-label="Quick Start Consultation Workflows"
        className="bg-white border border-slate-200 rounded-lg p-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F2942]">
              Begin a Documented Inpatient Consultation
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Select a clinical encounter template to pre-configure consent confirmation and Tamil / English / mixed speech capture.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onStartConsultation('surgical_consent')}
              className="px-3.5 py-2 text-xs font-medium text-[#0F2942] bg-slate-50 hover:bg-teal-50 hover:text-teal-900 border border-slate-200 hover:border-teal-300 rounded-md transition-colors whitespace-nowrap"
            >
              Surgical Consent Discussion
            </button>
            <button
              type="button"
              onClick={() => onStartConsultation('icu_assessment')}
              className="px-3.5 py-2 text-xs font-medium text-[#0F2942] bg-slate-50 hover:bg-teal-50 hover:text-teal-900 border border-slate-200 hover:border-teal-300 rounded-md transition-colors whitespace-nowrap"
            >
              ICU Family Assessment
            </button>
            <button
              type="button"
              onClick={() => onStartConsultation('general_inpatient')}
              className="px-3.5 py-2 text-xs font-medium text-[#0F2942] bg-slate-50 hover:bg-teal-50 hover:text-teal-900 border border-slate-200 hover:border-teal-300 rounded-md transition-colors whitespace-nowrap"
            >
              General Inpatient Ward Round
            </button>
          </div>
        </div>
      </section>

      {/* Recent Patient Encounters Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F2942]">
              Recent Patient Encounters
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any encounter to inspect the verbatim transcript, English translation, and clinician review checklist.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            {/* Search Input */}
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, doctor, department..."
                aria-label="Search recent encounters"
                className="w-full sm:w-56 pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-[#0F2942] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>

            {/* Interactive Segmented Filter Control */}
            <div
              role="group"
              aria-label="Filter by review status"
              className="inline-flex items-center p-1 bg-slate-100 rounded-md"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'pending_review', label: 'Pending' },
                  { id: 'in_review', label: 'In Review' },
                  { id: 'approved', label: 'Approved' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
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
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Encounter / Patient</th>
                <th className="py-3 px-4">Consultation & Unit</th>
                <th className="py-3 px-4">Language</th>
                <th className="py-3 px-4">Recorded</th>
                <th className="py-3 px-4">Safety Flags</th>
                <th className="py-3 px-4">Review Status</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading && !summary ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-3.5 px-5">
                      <div className="h-4 w-28 bg-slate-200 rounded" />
                      <div className="h-3 w-20 bg-slate-100 rounded mt-1.5" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-4 w-32 bg-slate-200 rounded" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-4 w-24 bg-slate-100 rounded" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-4 w-28 bg-slate-100 rounded" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-4 w-24 bg-slate-100 rounded" />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="h-4 w-20 bg-slate-100 rounded" />
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="h-4 w-16 bg-slate-100 rounded ml-auto" />
                    </td>
                  </tr>
                ))
              ) : filteredEncounters.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-5 text-center">
                    <p className="text-sm font-medium text-[#0F2942]">
                      No matching consultations found
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Adjust your filter criteria or start a new clinical consultation encounter.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('all');
                        setSearchQuery('');
                      }}
                      className="mt-3 text-xs font-medium text-teal-700 hover:text-teal-800 underline"
                    >
                      Reset filters
                    </button>
                  </td>
                </tr>
              ) : (
                filteredEncounters.map((record: ConsultationRecord) => {
                  const flags = countUnresolvedFlags(record);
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
                        <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                          {record.syntheticPatientId} · {record.patientAgeSex}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div className="text-sm font-medium text-[#0F2942]">
                          {CONSULTATION_TYPE_LABELS[record.consultationType]}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {record.doctorName} · {record.department}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle text-xs text-slate-700 whitespace-nowrap">
                        {LANGUAGE_LABELS[record.language]}
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div className="font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {formatClinicalDateTime(record.createdAt)}
                        </div>
                        <div className="font-mono text-xs text-slate-500 tabular-nums mt-0.5">
                          Duration {formatDuration(record.durationSeconds)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle text-xs whitespace-nowrap">
                        {flags.total > 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="tabular-nums">
                              {flags.total} {flags.total === 1 ? 'item' : 'items'} to verify
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-500">All verified</span>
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
                          <span>{record.reviewStatus === 'approved' ? 'Open' : 'Review'}</span>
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

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Showing {filteredEncounters.length} of {summary?.totalConsultations ?? 0} documented encounters
          </span>
          <button
            type="button"
            onClick={onViewAllHistory}
            className="font-semibold text-[#0F2942] hover:text-teal-700 inline-flex items-center gap-1"
          >
            <span>View Full Consultation History</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}
