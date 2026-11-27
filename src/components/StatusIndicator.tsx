import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import type { ReviewStatus } from '../types/clinical';
import { REVIEW_STATUS_LABELS } from '../types/clinical';

interface StatusIndicatorProps {
  status: ReviewStatus;
}

export function StatusIndicator({ status }: StatusIndicatorProps) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{REVIEW_STATUS_LABELS[status]}</span>
      </span>
    );
  }

  if (status === 'in_review') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{REVIEW_STATUS_LABELS[status]}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{REVIEW_STATUS_LABELS[status]}</span>
    </span>
  );
}
