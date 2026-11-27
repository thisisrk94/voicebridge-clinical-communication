import { jsPDF } from 'jspdf';
import type { ConsultationRecord } from '../types/clinical';
import {
  CONSULTATION_TYPE_LABELS,
  LANGUAGE_LABELS,
  REVIEW_STATUS_LABELS,
} from '../types/clinical';
import {
  countUnresolvedFlags,
  formatBytes,
  formatClinicalDateTime,
  formatDuration,
} from './format';

const MANDATORY_DISCLAIMER =
  'Educational prototype using synthetic demonstration data. Not a production hospital EMR. Does not certify legal consent or replace clinician judgement.';

// Hospital navy-and-teal visual identity
const COLORS = {
  navy: [15, 41, 66] as const, // #0F2942
  teal: [15, 118, 110] as const, // #0F766E
  slateDark: [30, 41, 59] as const, // #1E293B
  slateBody: [51, 65, 85] as const, // #334155
  slateMuted: [100, 116, 139] as const, // #64748B
  border: [203, 213, 225] as const, // #CBD5E1
  borderLight: [226, 232, 240] as const, // #E2E8F0
  surfaceTint: [247, 249, 252] as const, // #F7F9FC
  amberBg: [255, 251, 235] as const, // #FFFBEB
  amberBorder: [252, 211, 77] as const, // #FCD34D
  amberText: [146, 64, 14] as const, // #92400E
  emeraldText: [4, 120, 87] as const, // #047857
  white: [255, 255, 255] as const,
};

const PAGE_WIDTH = 210; // A4 mm
const PAGE_HEIGHT = 297; // A4 mm
const MARGIN_X = 15;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 180 mm
const TOP_START_CONTINUATION = 22; // Leaves room for running header
const BOTTOM_LIMIT = PAGE_HEIGHT - 24; // Leaves room for disclaimer + page number

/**
 * Normalizes smart punctuation so WinAnsi vector text renders cleanly in jsPDF.
 */
function normalizeLatinPunctuation(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, ' | ')
    .replace(/\u00A0/g, ' ');
}

/**
 * Returns true if text contains non-Latin scripts (e.g. Tamil \u0B80-\u0BFF)
 * that require HarfBuzz/browser text shaping instead of PDF Type-1 WinAnsi fonts.
 */
function requiresUnicodeShaping(text: string): boolean {
  const normalized = normalizeLatinPunctuation(text);
  // Any character outside basic printable ASCII + common Latin-1 supplement
  return /[^\u0009\u000A\u000D\u0020-\u007E\u00A1-\u00FF]/.test(normalized);
}

interface TextStyle {
  fontSizePt: number;
  fontWeight?: 'normal' | 'bold';
  colorRgb?: readonly [number, number, number];
  lineHeightMultiplier?: number;
}

function rgbToCss(rgb: readonly [number, number, number]): string {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

/**
 * Wraps arbitrary Unicode (including Tamil and Tamil-English mixed clinical text)
 * using the browser's native Canvas text metrics and HarfBuzz shaping.
 */
function wrapTextOnCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidthPx: number
): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (paragraph.trim().length === 0) {
      lines.push('');
      continue;
    }

    const words = paragraph.split(/(\s+)/);
    let currentLine = '';

    for (const token of words) {
      if (!token) continue;
      const candidate = currentLine + token;
      if (ctx.measureText(candidate).width <= maxWidthPx) {
        currentLine = candidate;
        continue;
      }

      if (currentLine.trim().length > 0) {
        lines.push(currentLine.trimEnd());
        currentLine = token.trimStart();
      } else {
        currentLine = token;
      }

      // Hard-break single unusually long tokens (e.g., long URLs or unspaced strings)
      while (
        currentLine.length > 1 &&
        ctx.measureText(currentLine).width > maxWidthPx
      ) {
        let splitIdx = currentLine.length - 1;
        while (
          splitIdx > 1 &&
          ctx.measureText(currentLine.slice(0, splitIdx)).width > maxWidthPx
        ) {
          splitIdx -= 1;
        }
        lines.push(currentLine.slice(0, splitIdx));
        currentLine = currentLine.slice(splitIdx);
      }
    }

    if (currentLine.length > 0) {
      lines.push(currentLine.trimEnd());
    }
  }

  return lines.length > 0 ? lines : [''];
}

/**
 * Renders a pre-wrapped slice of Unicode lines (guaranteed to fit on one page)
 * into a crisp 3x HiDPI PNG data URL so Tamil vowels, ligatures, and English
 * medical terminology render identically to the browser UI with zero garbling.
 */
function renderUnicodeLinesSliceToPng(
  lines: string[],
  widthMm: number,
  lineHeightMm: number,
  style: TextStyle
): { dataUrl: string; heightMm: number } {
  const pxPerMm = 96 / 25.4;
  const dpiScale = 3; // ~288 DPI crisp print quality
  const fontPx = (style.fontSizePt * 96) / 72;
  const lineHeightPx = lineHeightMm * pxPerMm;
  const widthPx = Math.max(10, Math.ceil(widthMm * pxPerMm));
  const totalHeightMm = Math.max(lineHeightMm, lines.length * lineHeightMm);
  const heightPx = Math.max(10, Math.ceil(totalHeightMm * pxPerMm));

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(widthPx * dpiScale);
  canvas.height = Math.ceil(heightPx * dpiScale);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: '', heightMm: totalHeightMm };
  }

  ctx.scale(dpiScale, dpiScale);
  ctx.clearRect(0, 0, widthPx, heightPx);
  const weight = style.fontWeight === 'bold' ? '600' : '400';
  ctx.font = `${weight} ${fontPx}px "Public Sans", "Noto Sans Tamil", system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = rgbToCss(style.colorRgb ?? COLORS.slateDark);
  ctx.textBaseline = 'top';

  const topOffset = Math.max(0, (lineHeightPx - fontPx) * 0.25);
  lines.forEach((line, idx) => {
    if (line.length > 0) {
      ctx.fillText(line, 0, idx * lineHeightPx + topOffset);
    }
  });

  return {
    dataUrl: canvas.toDataURL('image/png'),
    heightMm: totalHeightMm,
  };
}

class ClinicalPdfBuilder {
  private readonly doc: jsPDF;
  private readonly record: ConsultationRecord;
  private y = 14;
  private measureCanvas: HTMLCanvasElement | null = null;

  constructor(record: ConsultationRecord) {
    this.doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    this.record = record;
  }

  private getMeasureContext(style: TextStyle): CanvasRenderingContext2D | null {
    if (typeof document === 'undefined') return null;
    if (!this.measureCanvas) {
      this.measureCanvas = document.createElement('canvas');
    }
    const ctx = this.measureCanvas.getContext('2d');
    if (!ctx) return null;
    const fontPx = (style.fontSizePt * 96) / 72;
    const weight = style.fontWeight === 'bold' ? '600' : '400';
    ctx.font = `${weight} ${fontPx}px "Public Sans", "Noto Sans Tamil", system-ui, -apple-system, sans-serif`;
    return ctx;
  }

  private addContinuationPage(): void {
    this.doc.addPage();
    this.drawContinuationHeader();
    this.y = TOP_START_CONTINUATION;
  }

  private drawContinuationHeader(): void {
    // Subtle navy accent strip on top of every continuation page
    this.doc.setFillColor(...COLORS.navy);
    this.doc.rect(0, 0, PAGE_WIDTH, 2.2, 'F');

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(...COLORS.navy);
    this.doc.text(
      'VoiceBridge - Clinical Communication Documentation',
      MARGIN_X,
      11
    );

    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8);
    this.doc.setTextColor(...COLORS.slateMuted);
    const rightMeta = `${this.record.encounterId}  |  ${this.record.syntheticPatientId}  |  ${REVIEW_STATUS_LABELS[this.record.reviewStatus]}`;
    this.doc.text(rightMeta, PAGE_WIDTH - MARGIN_X, 11, { align: 'right' });

    this.doc.setDrawColor(...COLORS.border);
    this.doc.setLineWidth(0.3);
    this.doc.line(MARGIN_X, 14.5, PAGE_WIDTH - MARGIN_X, 14.5);
  }

  ensureSpace(requiredHeightMm: number): void {
    if (this.y + requiredHeightMm > BOTTOM_LIMIT) {
      this.addContinuationPage();
    }
  }

  addGap(mm: number): void {
    this.y += mm;
  }

  /**
   * Writes arbitrarily long text (English, Tamil, or mixed Tamil-English)
   * with automatic pagination across pages and zero clipping.
   */
  writeParagraph(
    rawText: string,
    options: {
      x?: number;
      maxWidth?: number;
      fontSizePt?: number;
      fontWeight?: 'normal' | 'bold';
      colorRgb?: readonly [number, number, number];
      lineHeightMultiplier?: number;
      afterGapMm?: number;
    } = {}
  ): void {
    const text = (rawText ?? '').trim();
    if (!text) return;

    const x = options.x ?? MARGIN_X;
    const maxWidth = options.maxWidth ?? CONTENT_WIDTH - (x - MARGIN_X);
    const fontSizePt = options.fontSizePt ?? 9.2;
    const fontWeight = options.fontWeight ?? 'normal';
    const colorRgb = options.colorRgb ?? COLORS.slateBody;
    const lineHeightMultiplier = options.lineHeightMultiplier ?? 1.42;
    // Convert pt to mm (1 pt = 0.352778 mm)
    const lineHeightMm = Math.max(
      3.8,
      fontSizePt * 0.352778 * lineHeightMultiplier
    );

    const useCanvasUnicode =
      requiresUnicodeShaping(text) && typeof document !== 'undefined';

    if (useCanvasUnicode) {
      const style: TextStyle = {
        fontSizePt,
        fontWeight,
        colorRgb,
        lineHeightMultiplier,
      };
      const ctx = this.getMeasureContext(style);
      if (ctx) {
        const pxPerMm = 96 / 25.4;
        const wrappedLines = wrapTextOnCanvas(ctx, text, maxWidth * pxPerMm);

        let idx = 0;
        while (idx < wrappedLines.length) {
          const remainingMm = BOTTOM_LIMIT - this.y;
          let maxLinesHere = Math.floor(remainingMm / lineHeightMm);
          if (maxLinesHere < 1) {
            this.addContinuationPage();
            maxLinesHere = Math.max(
              1,
              Math.floor((BOTTOM_LIMIT - this.y) / lineHeightMm)
            );
          }

          const slice = wrappedLines.slice(idx, idx + maxLinesHere);
          const rendered = renderUnicodeLinesSliceToPng(
            slice,
            maxWidth,
            lineHeightMm,
            style
          );
          if (rendered.dataUrl) {
            this.doc.addImage(
              rendered.dataUrl,
              'PNG',
              x,
              this.y,
              maxWidth,
              rendered.heightMm,
              undefined,
              'FAST'
            );
          }
          this.y += rendered.heightMm;
          idx += slice.length;
        }

        if (options.afterGapMm) {
          this.y += options.afterGapMm;
        }
        return;
      }
    }

    // Vector Latin path (razor-sharp selectable text)
    const cleanText = normalizeLatinPunctuation(text);
    this.doc.setFont('helvetica', fontWeight);
    this.doc.setFontSize(fontSizePt);
    this.doc.setTextColor(...colorRgb);

    const paragraphs = cleanText.replace(/\r\n/g, '\n').split('\n');
    for (const para of paragraphs) {
      if (para.trim().length === 0) {
        this.ensureSpace(lineHeightMm * 0.7);
        this.y += lineHeightMm * 0.7;
        continue;
      }

      const lines = this.doc.splitTextToSize(para, maxWidth) as string[];
      for (const line of lines) {
        this.ensureSpace(lineHeightMm);
        // Baseline offset for clean alignment with top-down cursor
        this.doc.text(line, x, this.y + fontSizePt * 0.352778 * 0.88);
        this.y += lineHeightMm;
      }
    }

    if (options.afterGapMm) {
      this.y += options.afterGapMm;
    }
  }

  drawSectionHeader(title: string, subtitle?: string): void {
    const minBlockHeight = subtitle ? 16 : 12;
    this.ensureSpace(minBlockHeight);

    // Subtle navy-tinted header band with teal left indicator bar
    this.doc.setFillColor(...COLORS.surfaceTint);
    this.doc.rect(MARGIN_X, this.y, CONTENT_WIDTH, 7.5, 'F');
    this.doc.setFillColor(...COLORS.teal);
    this.doc.rect(MARGIN_X, this.y, 2.2, 7.5, 'F');
    this.doc.setDrawColor(...COLORS.borderLight);
    this.doc.setLineWidth(0.25);
    this.doc.line(
      MARGIN_X,
      this.y + 7.5,
      MARGIN_X + CONTENT_WIDTH,
      this.y + 7.5
    );

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(10);
    this.doc.setTextColor(...COLORS.navy);
    this.doc.text(
      normalizeLatinPunctuation(title),
      MARGIN_X + 5,
      this.y + 5.1
    );

    this.y += 9.5;

    if (subtitle) {
      this.writeParagraph(subtitle, {
        fontSizePt: 8,
        colorRgb: COLORS.slateMuted,
        afterGapMm: 2.5,
      });
    }
  }

  drawSubheading(label: string): void {
    this.ensureSpace(9);
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.8);
    this.doc.setTextColor(...COLORS.navy);
    this.doc.text(normalizeLatinPunctuation(label), MARGIN_X, this.y + 3.2);
    this.y += 5;
  }

  drawDocumentHeader(): void {
    const rec = this.record;

    // Top full-bleed hospital navy bar
    this.doc.setFillColor(...COLORS.navy);
    this.doc.rect(0, 0, PAGE_WIDTH, 4, 'F');
    this.doc.setFillColor(...COLORS.teal);
    this.doc.rect(0, 4, PAGE_WIDTH, 1, 'F');

    this.y = 13;

    // Left: Title & subtitle
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(14.5);
    this.doc.setTextColor(...COLORS.navy);
    this.doc.text('VoiceBridge', MARGIN_X, this.y);

    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(9.5);
    this.doc.setTextColor(...COLORS.teal);
    this.doc.text(
      'Clinical Communication Documentation Summary',
      MARGIN_X,
      this.y + 5.2
    );

    // Right: Encounter ID & Status
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(11.5);
    this.doc.setTextColor(...COLORS.navy);
    this.doc.text(rec.encounterId, PAGE_WIDTH - MARGIN_X, this.y, {
      align: 'right',
    });

    const statusLabel = REVIEW_STATUS_LABELS[rec.reviewStatus].toUpperCase();
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8);
    if (rec.reviewStatus === 'approved') {
      this.doc.setTextColor(...COLORS.emeraldText);
    } else {
      this.doc.setTextColor(...COLORS.amberText);
    }
    this.doc.text(
      `STATUS: ${statusLabel}`,
      PAGE_WIDTH - MARGIN_X,
      this.y + 5.2,
      { align: 'right' }
    );

    this.y += 9.5;

    // Mandatory prototype disclaimer notice banner
    const disclaimerLines = this.doc.splitTextToSize(
      MANDATORY_DISCLAIMER,
      CONTENT_WIDTH - 8
    ) as string[];
    const boxHeight = disclaimerLines.length * 3.8 + 4.5;

    this.doc.setFillColor(...COLORS.amberBg);
    this.doc.setDrawColor(...COLORS.amberBorder);
    this.doc.setLineWidth(0.3);
    this.doc.roundedRect(
      MARGIN_X,
      this.y,
      CONTENT_WIDTH,
      boxHeight,
      1.2,
      1.2,
      'FD'
    );

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(7.8);
    this.doc.setTextColor(...COLORS.amberText);
    disclaimerLines.forEach((line, idx) => {
      this.doc.text(line, MARGIN_X + 4, this.y + 4.3 + idx * 3.8);
    });

    this.y += boxHeight + 5;
  }

  drawMetadataGrid(): void {
    const rec = this.record;
    const sourceLabel =
      rec.transcriptSource === 'gemini_audio_transcription'
        ? `Real Audio Transcription (${rec.audioMeta?.transcriptionModel || 'Gemini Audio'})`
        : rec.transcriptSource === 'untranscribed_mic_audio'
        ? `Browser Mic Audio (${formatBytes(rec.audioMeta?.sizeBytes)}) - Untranscribed`
        : rec.transcriptSource === 'manual_entry'
        ? 'Clinician Manual Documentation'
        : 'Simulated Demonstration Transcript (Synthetic Testing)';

    const rows: Array<[string, string, string, string]> = [
      [
        'Encounter ID',
        rec.encounterId,
        'Synthetic Patient ID',
        `${rec.syntheticPatientId} (${rec.patientAgeSex})`,
      ],
      [
        'Consultation Type',
        CONSULTATION_TYPE_LABELS[rec.consultationType],
        'Ward / Bed',
        rec.wardBed,
      ],
      [
        'Attending Clinician',
        `${rec.doctorName} (${rec.department})`,
        'Spoken Language',
        LANGUAGE_LABELS[rec.language],
      ],
      [
        'Consultation Date',
        formatClinicalDateTime(rec.createdAt),
        'Recorded Duration',
        formatDuration(rec.durationSeconds),
      ],
      [
        'Transcript Source',
        sourceLabel,
        'Review Status',
        REVIEW_STATUS_LABELS[rec.reviewStatus],
      ],
    ];

    const colLabelW = 33;
    const colValW = CONTENT_WIDTH / 2 - colLabelW; // 57 mm
    const halfW = CONTENT_WIDTH / 2; // 90 mm

    this.doc.setDrawColor(...COLORS.borderLight);
    this.doc.setLineWidth(0.25);

    for (const [l1, v1, l2, v2] of rows) {
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8.2);
      const v1Lines = this.doc.splitTextToSize(
        normalizeLatinPunctuation(v1),
        colValW - 4
      ) as string[];
      const v2Lines = this.doc.splitTextToSize(
        normalizeLatinPunctuation(v2),
        colValW - 4
      ) as string[];
      const maxLines = Math.max(v1Lines.length, v2Lines.length, 1);
      const rowH = Math.max(7.2, maxLines * 3.8 + 3.2);

      this.ensureSpace(rowH);

      // Label cell backgrounds
      this.doc.setFillColor(...COLORS.surfaceTint);
      this.doc.rect(MARGIN_X, this.y, colLabelW, rowH, 'FD');
      this.doc.rect(MARGIN_X + halfW, this.y, colLabelW, rowH, 'FD');

      // Value cell backgrounds
      this.doc.setFillColor(...COLORS.white);
      this.doc.rect(MARGIN_X + colLabelW, this.y, colValW, rowH, 'FD');
      this.doc.rect(MARGIN_X + halfW + colLabelW, this.y, colValW, rowH, 'FD');

      // Labels
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(7.6);
      this.doc.setTextColor(...COLORS.slateMuted);
      this.doc.text(l1, MARGIN_X + 2.2, this.y + 4.4);
      this.doc.text(l2, MARGIN_X + halfW + 2.2, this.y + 4.4);

      // Values
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8.2);
      this.doc.setTextColor(...COLORS.navy);
      v1Lines.forEach((line, i) => {
        this.doc.text(line, MARGIN_X + colLabelW + 2.2, this.y + 4.4 + i * 3.8);
      });
      v2Lines.forEach((line, i) => {
        this.doc.text(
          line,
          MARGIN_X + halfW + colLabelW + 2.2,
          this.y + 4.4 + i * 3.8
        );
      });

      this.y += rowH;
    }

    this.y += 5;
  }

  drawConsentAndVerificationBanner(): void {
    const rec = this.record;
    const flags = countUnresolvedFlags(rec);
    const totalVerifiable =
      rec.analysis.risksAndComplications.length +
      rec.analysis.patientAndRelativeQuestions.length +
      rec.transcript.filter((s) => s.uncertain).length +
      rec.analysis.importantInfoNotCaptured.length;
    const verifiedCount =
      rec.analysis.risksAndComplications.filter((r) => r.verified).length +
      rec.analysis.patientAndRelativeQuestions.filter((q) => q.verified).length +
      rec.transcript.filter((s) => s.uncertain && s.verifiedByDoctor).length +
      rec.analysis.importantInfoNotCaptured.filter((m) => m.resolved).length;

    this.drawSectionHeader('Consent Confirmation & Verification Summary');

    const consentStatus = rec.consent.explicitPatientConsentConfirmed
      ? `Explicit Verbal Consent Confirmed (${rec.consent.consentGivenBy})`
      : 'Explicit Verbal Consent NOT Confirmed';

    this.writeParagraph(
      `${consentStatus} | Recorded by ${rec.consent.confirmedBy} on ${formatClinicalDateTime(rec.consent.confirmedAt)}`,
      {
        fontSizePt: 8.6,
        fontWeight: 'bold',
        colorRgb: rec.consent.explicitPatientConsentConfirmed
          ? COLORS.teal
          : COLORS.amberText,
        afterGapMm: 1,
      }
    );

    this.writeParagraph(
      `Participants Present: ${rec.consent.participantsPresent.join(', ') || 'Not specified'}`,
      { fontSizePt: 8.4, colorRgb: COLORS.slateBody, afterGapMm: 1 }
    );

    if (rec.consent.consentNote) {
      this.writeParagraph(`Consent Note: ${rec.consent.consentNote}`, {
        fontSizePt: 8.3,
        colorRgb: COLORS.slateMuted,
        afterGapMm: 1.5,
      });
    }

    const attestationSummary = rec.review.clinicianAttestationConfirmed
      ? `Clinician Attestation Confirmed by ${rec.review.reviewedBy || rec.doctorName}${
          rec.review.reviewedAt
            ? ` on ${formatClinicalDateTime(rec.review.reviewedAt)}`
            : ''
        }`
      : `Pending Explicit Clinician Attestation (${REVIEW_STATUS_LABELS[rec.reviewStatus]})`;

    this.writeParagraph(
      `${attestationSummary} | Checklist: ${verifiedCount} / ${totalVerifiable} items verified${
        flags.total > 0 ? ` (${flags.total} open safety flags)` : ''
      }`,
      {
        fontSizePt: 8.5,
        fontWeight: 'bold',
        colorRgb: rec.review.clinicianAttestationConfirmed
          ? COLORS.emeraldText
          : COLORS.amberText,
        afterGapMm: 2,
      }
    );

    if (rec.analysis.clinicianSafetyNotice) {
      this.writeParagraph(
        `Clinical Safety Notice: ${rec.analysis.clinicianSafetyNotice}`,
        {
          fontSizePt: 8,
          colorRgb: COLORS.slateMuted,
          afterGapMm: 4,
        }
      );
    }
  }

  drawStructuredClinicalAnalysis(): void {
    const { analysis } = this.record;

    this.drawSectionHeader(
      '1. Structured Clinical Analysis & Treatment Plan',
      'Derived strictly from documented consultation statements; clinician verification is required before clinical use.'
    );

    this.drawSubheading('Procedure or Clinical Condition Discussed');
    this.writeParagraph(
      analysis.procedureOrConditionDiscussed || 'Not documented.',
      { fontSizePt: 9, colorRgb: COLORS.slateDark, afterGapMm: 3 }
    );

    this.drawSubheading('Treatment Plan Explained');
    this.writeParagraph(analysis.treatmentPlanExplained || 'Not documented.', {
      fontSizePt: 9,
      colorRgb: COLORS.slateDark,
      afterGapMm: 3,
    });

    this.drawSubheading('Clinician Explanation Summary');
    this.writeParagraph(
      analysis.doctorExplanationSummary || 'Not documented.',
      { fontSizePt: 9, colorRgb: COLORS.slateBody, afterGapMm: 4.5 }
    );
  }

  drawRisksAndComplications(): void {
    const { risksAndComplications } = this.record.analysis;

    this.drawSectionHeader(
      '2. Risks & Complications Explicitly Mentioned',
      'Transcript-supported risks only. Risks absent from the transcript are never inferred.'
    );

    if (risksAndComplications.length === 0) {
      this.writeParagraph(
        'No procedural risks or complications are currently documented from transcript evidence.',
        { fontSizePt: 8.8, colorRgb: COLORS.slateMuted, afterGapMm: 4.5 }
      );
      return;
    }

    risksAndComplications.forEach((risk, idx) => {
      this.ensureSpace(12);
      const statusTag = risk.verified ? '[VERIFIED]' : '[UNVERIFIED]';
      this.writeParagraph(
        `${idx + 1}. ${statusTag} ${risk.risk}`,
        {
          fontSizePt: 9,
          fontWeight: 'bold',
          colorRgb: COLORS.navy,
          afterGapMm: 0.6,
        }
      );
      const evidenceLine = `Source [${risk.sourceTimestamp}]: "${risk.sourceQuote}"`;
      this.writeParagraph(evidenceLine, {
        x: MARGIN_X + 4,
        fontSizePt: 8.2,
        colorRgb: COLORS.slateMuted,
        afterGapMm: 2.4,
      });
    });

    this.addGap(2);
  }

  drawPatientQuestions(): void {
    const { patientAndRelativeQuestions } = this.record.analysis;

    this.drawSectionHeader('3. Questions Raised by Patient or Relatives');

    if (patientAndRelativeQuestions.length === 0) {
      this.writeParagraph(
        'No patient or relative questions are recorded in this consultation.',
        { fontSizePt: 8.8, colorRgb: COLORS.slateMuted, afterGapMm: 4.5 }
      );
      return;
    }

    patientAndRelativeQuestions.forEach((q, idx) => {
      this.ensureSpace(14);
      const verifiedTag = q.verified ? 'VERIFIED' : 'UNVERIFIED';
      const addressedTag = q.addressed ? 'Addressed' : 'Needs Follow-up';

      this.writeParagraph(
        `${idx + 1}. [${verifiedTag} | ${addressedTag}] ${q.askedBy} @ ${q.sourceTimestamp}`,
        {
          fontSizePt: 8.2,
          fontWeight: 'bold',
          colorRgb: COLORS.teal,
          afterGapMm: 0.6,
        }
      );
      this.writeParagraph(`Question: ${q.question}`, {
        x: MARGIN_X + 4,
        fontSizePt: 9,
        fontWeight: 'bold',
        colorRgb: COLORS.navy,
        afterGapMm: 0.6,
      });
      this.writeParagraph(`Captured Reply: ${q.doctorResponseSummary}`, {
        x: MARGIN_X + 4,
        fontSizePt: 8.5,
        colorRgb: COLORS.slateBody,
        afterGapMm: 2.8,
      });
    });

    this.addGap(2);
  }

  drawUnclearAndDocumentationGaps(): void {
    const unclearPassages = this.record.transcript.filter((s) => s.uncertain);
    const notCaptured = this.record.analysis.importantInfoNotCaptured;

    this.drawSectionHeader(
      '4. Unclear Passages & Documentation Gaps',
      'Missing documentation in this transcript does not prove that an explanation was not given verbally outside the recorded segment.'
    );

    this.drawSubheading('Unclear Audio Passages Requiring Verification');
    if (unclearPassages.length === 0) {
      this.writeParagraph('No acoustically uncertain passages flagged.', {
        fontSizePt: 8.5,
        colorRgb: COLORS.slateMuted,
        afterGapMm: 3,
      });
    } else {
      unclearPassages.forEach((seg, idx) => {
        this.ensureSpace(12);
        const tag = seg.verifiedByDoctor
          ? '[PASSAGE VERIFIED]'
          : '[UNVERIFIED - CHECK AUDIO]';
        this.writeParagraph(
          `${idx + 1}. [${seg.timestamp}] ${seg.speakerLabel} ${tag}`,
          {
            fontSizePt: 8.3,
            fontWeight: 'bold',
            colorRgb: seg.verifiedByDoctor
              ? COLORS.emeraldText
              : COLORS.amberText,
            afterGapMm: 0.5,
          }
        );
        this.writeParagraph(`"${seg.englishTranslation || seg.originalText}"`, {
          x: MARGIN_X + 4,
          fontSizePt: 8.4,
          colorRgb: COLORS.slateBody,
          afterGapMm: seg.uncertaintyReason ? 0.4 : 2.2,
        });
        if (seg.uncertaintyReason) {
          this.writeParagraph(`Note: ${seg.uncertaintyReason}`, {
            x: MARGIN_X + 4,
            fontSizePt: 8,
            colorRgb: COLORS.amberText,
            afterGapMm: 2.2,
          });
        }
      });
    }

    this.drawSubheading('Important Information Not Captured in Recording');
    if (notCaptured.length === 0) {
      this.writeParagraph('No documentation gaps flagged.', {
        fontSizePt: 8.5,
        colorRgb: COLORS.slateMuted,
        afterGapMm: 4,
      });
    } else {
      notCaptured.forEach((item, idx) => {
        this.ensureSpace(11);
        const statusTag = item.resolved ? 'VERIFIED / ADDRESSED' : 'OPEN';
        this.writeParagraph(
          `${idx + 1}. [${statusTag} - ${item.category}] ${item.description}`,
          {
            fontSizePt: 8.6,
            colorRgb: item.resolved ? COLORS.slateMuted : COLORS.navy,
            afterGapMm: item.resolutionNote ? 0.5 : 2.2,
          }
        );
        if (item.resolutionNote) {
          this.writeParagraph(`Clinician Note: ${item.resolutionNote}`, {
            x: MARGIN_X + 4,
            fontSizePt: 8.1,
            colorRgb: COLORS.teal,
            afterGapMm: 2.2,
          });
        }
      });
    }

    this.addGap(2.5);
  }

  drawTranscriptSection(): void {
    const rec = this.record;
    const provenanceNote =
      rec.transcriptSource === 'gemini_audio_transcription'
        ? `Transcribed from recorded browser audio (${rec.audioMeta?.transcriptionModel || 'Gemini Audio'}). Timestamps and speaker roles preserved where available.`
        : rec.transcriptSource === 'untranscribed_mic_audio'
        ? 'Browser microphone audio captured locally without automated transcription. VoiceBridge never fabricates transcript text.'
        : rec.transcriptSource === 'manual_entry'
        ? 'Manually entered consultation statements documented by the attending clinician.'
        : 'Clearly labelled simulated demonstration transcript for testing purposes (separate from live microphone recordings).';

    this.drawSectionHeader(
      '5. Conversation Transcript (Original Language & English Translation)',
      provenanceNote
    );

    const reconstructedOriginal = rec.transcript
      .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.originalText}`)
      .join('\n')
      .trim();
    const reconstructedEnglish = rec.transcript
      .map((s) => `[${s.timestamp}] ${s.speakerLabel}: ${s.englishTranslation}`)
      .join('\n')
      .trim();

    const savedOriginalPanel = (rec.verbatimOriginalText ?? '').trim();
    const savedEnglishPanel = (rec.englishTranslationText ?? '').trim();

    const hasEditedPanelsDivergingFromSegments =
      (savedOriginalPanel.length > 0 &&
        savedOriginalPanel !== reconstructedOriginal) ||
      (savedEnglishPanel.length > 0 &&
        savedEnglishPanel !== reconstructedEnglish);

    const hasSegments = rec.transcript.length > 0;

    if (!hasSegments && !savedOriginalPanel && !savedEnglishPanel) {
      this.writeParagraph(
        `No transcript text is available for this encounter (${formatDuration(rec.durationSeconds)} recorded).`,
        { fontSizePt: 8.8, colorRgb: COLORS.slateMuted, afterGapMm: 4.5 }
      );
      return;
    }

    // If the clinician edited the full Original / English panels directly (or saved unsegmented real audio text),
    // show those verified full-text panels prominently so zero clinician edits are omitted.
    if (hasEditedPanelsDivergingFromSegments || !hasSegments) {
      if (savedOriginalPanel) {
        this.drawSubheading(
          `Original-Language Verbatim Transcript (${LANGUAGE_LABELS[rec.language]})`
        );
        this.writeParagraph(savedOriginalPanel, {
          fontSizePt: 8.9,
          colorRgb: COLORS.navy,
          afterGapMm: 3.5,
        });
      }

      if (savedEnglishPanel) {
        this.drawSubheading('English Clinical Translation');
        this.writeParagraph(savedEnglishPanel, {
          fontSizePt: 8.9,
          colorRgb: COLORS.slateBody,
          afterGapMm: 4,
        });
      }
    }

    // Render timestamped speaker-identified turns whenever available
    if (hasSegments) {
      if (hasEditedPanelsDivergingFromSegments) {
        this.drawSubheading('Timestamped Speaker Segments');
      }

      rec.transcript.forEach((seg, idx) => {
        // Ensure speaker header + first line stay together (no orphaned header at bottom of page)
        this.ensureSpace(14);

        const marker = seg.verifiedByDoctor
          ? '  [VERIFIED]'
          : seg.uncertain
          ? '  [UNCERTAIN AUDIO]'
          : '';

        // Subtle left accent line and metadata header for each speaker turn
        const speakerColor: readonly [number, number, number] =
          seg.speaker === 'Doctor'
            ? COLORS.navy
            : seg.speaker === 'Nurse'
            ? COLORS.teal
            : COLORS.slateDark;

        this.doc.setFont('helvetica', 'bold');
        this.doc.setFontSize(8.2);
        this.doc.setTextColor(...COLORS.slateMuted);
        const tsText = `[${seg.timestamp}] `;
        this.doc.text(tsText, MARGIN_X, this.y + 3.2);
        const tsWidth = this.doc.getTextWidth(tsText);

        this.doc.setTextColor(speakerColor[0], speakerColor[1], speakerColor[2]);
        const spkText = normalizeLatinPunctuation(seg.speakerLabel);
        this.doc.text(spkText, MARGIN_X + tsWidth, this.y + 3.2);
        const spkWidth = this.doc.getTextWidth(spkText);

        if (marker) {
          this.doc.setFontSize(7.5);
          const markerColor: readonly [number, number, number] = seg.verifiedByDoctor
            ? COLORS.emeraldText
            : COLORS.amberText;
          this.doc.setTextColor(markerColor[0], markerColor[1], markerColor[2]);
          this.doc.text(marker, MARGIN_X + tsWidth + spkWidth, this.y + 3.2);
        }

        this.y += 4.8;

        // Original spoken language text
        const showDualLanguage =
          rec.language !== 'en' ||
          seg.originalText.trim() !== seg.englishTranslation.trim();

        if (showDualLanguage) {
          this.writeParagraph(`Original: ${seg.originalText}`, {
            x: MARGIN_X + 3,
            fontSizePt: 8.8,
            colorRgb: COLORS.navy,
            afterGapMm: 0.8,
          });
          this.writeParagraph(`English: ${seg.englishTranslation}`, {
            x: MARGIN_X + 3,
            fontSizePt: 8.6,
            colorRgb: COLORS.slateBody,
            afterGapMm: 0.8,
          });
        } else {
          this.writeParagraph(seg.originalText, {
            x: MARGIN_X + 3,
            fontSizePt: 8.8,
            colorRgb: COLORS.navy,
            afterGapMm: 0.8,
          });
        }

        if (seg.uncertain && seg.uncertaintyReason) {
          this.writeParagraph(`Audio uncertainty note: ${seg.uncertaintyReason}`, {
            x: MARGIN_X + 3,
            fontSizePt: 7.9,
            colorRgb: COLORS.amberText,
            afterGapMm: 0.8,
          });
        }

        // Light divider between speaker turns
        if (idx < rec.transcript.length - 1) {
          this.ensureSpace(3);
          this.doc.setDrawColor(...COLORS.borderLight);
          this.doc.setLineWidth(0.18);
          this.doc.line(
            MARGIN_X,
            this.y + 0.8,
            MARGIN_X + CONTENT_WIDTH,
            this.y + 0.8
          );
          this.y += 2.6;
        } else {
          this.y += 3.5;
        }
      });
    }
  }

  drawClinicianSignOffBlock(): void {
    const rec = this.record;
    this.drawSectionHeader('6. Clinician Review, Verification & Sign-Off');

    this.ensureSpace(26);

    const rows: Array<[string, string]> = [
      ['Review Status', REVIEW_STATUS_LABELS[rec.reviewStatus]],
      ['Reviewing Clinician', rec.review.reviewedBy || 'Pending Clinician Review'],
      [
        'Clinician Attestation',
        rec.review.clinicianAttestationConfirmed
          ? 'Confirmed - Clinician reviewed transcript and structured summary'
          : 'Not Yet Confirmed',
      ],
      [
        'Approved / Signed-Off At',
        rec.review.reviewedAt
          ? formatClinicalDateTime(rec.review.reviewedAt)
          : 'Pending Sign-Off',
      ],
      [
        'Last Edited At',
        rec.review.lastEditedAt
          ? formatClinicalDateTime(rec.review.lastEditedAt)
          : formatClinicalDateTime(rec.createdAt),
      ],
    ];

    rows.forEach(([label, val]) => {
      this.ensureSpace(6);
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(8.2);
      this.doc.setTextColor(...COLORS.slateMuted);
      this.doc.text(`${label}:`, MARGIN_X, this.y + 3.2);

      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(...COLORS.navy);
      this.doc.text(normalizeLatinPunctuation(val), MARGIN_X + 42, this.y + 3.2);
      this.y += 5.2;
    });

    this.y += 1.5;
    this.drawSubheading('Clinician Verification Notes');
    this.writeParagraph(
      rec.review.clinicianNotes?.trim() || 'No additional clinician notes recorded.',
      { fontSizePt: 8.8, colorRgb: COLORS.slateBody, afterGapMm: 4 }
    );
  }

  applyFootersAndPageNumbers(): void {
    const totalPages = this.doc.getNumberOfPages();
    const footerLineY = PAGE_HEIGHT - 19;

    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      this.doc.setPage(pageNum);

      this.doc.setDrawColor(...COLORS.border);
      this.doc.setLineWidth(0.25);
      this.doc.line(MARGIN_X, footerLineY, PAGE_WIDTH - MARGIN_X, footerLineY);

      // Left: Mandatory disclaimer on every page
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(7);
      this.doc.setTextColor(...COLORS.slateMuted);
      const disclaimerLines = this.doc.splitTextToSize(
        MANDATORY_DISCLAIMER,
        CONTENT_WIDTH - 28
      ) as string[];
      disclaimerLines.forEach((line, i) => {
        this.doc.text(line, MARGIN_X, footerLineY + 4 + i * 3.1);
      });

      // Right: Page X of Y
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(7.8);
      this.doc.setTextColor(...COLORS.navy);
      this.doc.text(
        `Page ${pageNum} of ${totalPages}`,
        PAGE_WIDTH - MARGIN_X,
        footerLineY + 4.4,
        { align: 'right' }
      );
    }
  }

  buildDocument(): jsPDF {
    this.drawDocumentHeader();
    this.drawMetadataGrid();
    this.drawConsentAndVerificationBanner();
    this.drawStructuredClinicalAnalysis();
    this.drawRisksAndComplications();
    this.drawPatientQuestions();
    this.drawUnclearAndDocumentationGaps();
    this.drawTranscriptSection();
    this.drawClinicianSignOffBlock();
    this.applyFootersAndPageNumbers();
    return this.doc;
  }
}

/**
 * Generates and triggers download of a hospital-grade multi-page PDF for the
 * saved consultation record without requiring any external API key.
 */
export async function exportClinicalRecordPdf(
  record: ConsultationRecord
): Promise<void> {
  // Ensure locally bundled Noto Sans Tamil & UI fonts are ready before measuring/drawing Unicode lines
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Continue safely with fallback fonts
    }
  }

  const builder = new ClinicalPdfBuilder(record);
  const doc = builder.buildDocument();
  const safeEncounterId = record.encounterId.replace(/[^A-Za-z0-9_-]/g, '_');
  const filename = `${safeEncounterId}_VoiceBridge_Clinical_Record.pdf`;

  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Release object URL after download starts
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates raw PDF ArrayBuffer (useful for automated verification of pagination & content).
 */
export function buildClinicalRecordPdfArrayBuffer(
  record: ConsultationRecord
): { buffer: ArrayBuffer; pageCount: number } {
  const builder = new ClinicalPdfBuilder(record);
  const doc = builder.buildDocument();
  return {
    buffer: doc.output('arraybuffer'),
    pageCount: doc.getNumberOfPages(),
  };
}
