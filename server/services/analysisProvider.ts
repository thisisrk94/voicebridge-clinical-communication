import { GoogleGenAI, Type } from '@google/genai';
import type {
  ConsultationType,
  SpokenLanguage,
  StructuredClinicalAnalysis,
  TranscriptSegment,
} from '../../src/types/clinical.ts';
import { getSimulatedScenario } from '../data/scenarios.ts';

export interface ClinicalAnalysisResult {
  transcript: TranscriptSegment[];
  analysis: StructuredClinicalAnalysis;
}

export interface ClinicalAnalysisProvider {
  readonly providerName: 'simulated_prototype_engine' | 'gemini_api';
  generateDocumentation(params: {
    consultationType: ConsultationType;
    language: SpokenLanguage;
    existingTranscript?: TranscriptSegment[];
  }): Promise<ClinicalAnalysisResult>;
}

/**
 * Default zero-configuration demonstration provider.
 * Clearly labelled as simulated content and strictly separate from live microphone audio.
 */
export class SimulatedClinicalProvider implements ClinicalAnalysisProvider {
  readonly providerName = 'simulated_prototype_engine' as const;

  async generateDocumentation(params: {
    consultationType: ConsultationType;
    language: SpokenLanguage;
  }): Promise<ClinicalAnalysisResult> {
    const scenario = getSimulatedScenario(params.consultationType, params.language);
    return {
      transcript: structuredClone(scenario.transcript),
      analysis: {
        ...structuredClone(scenario.analysis),
        generatedBy: this.providerName,
        generatedAt: new Date().toISOString(),
      },
    };
  }
}

/**
 * Server-side Gemini adapter ready for future live transcription & structured clinical analysis
 * when GEMINI_API_KEY is configured in the server environment.
 */
export class GeminiClinicalProvider implements ClinicalAnalysisProvider {
  readonly providerName = 'gemini_api' as const;

  async generateDocumentation(params: {
    consultationType: ConsultationType;
    language: SpokenLanguage;
    existingTranscript?: TranscriptSegment[];
  }): Promise<ClinicalAnalysisResult> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      throw new Error(
        'GEMINI_API_KEY is not configured on the server. Use demonstration simulation mode or configure the server environment secret.'
      );
    }

    const transcript = params.existingTranscript ?? [];
    if (transcript.length === 0) {
      throw new Error('Cannot run Gemini clinical analysis without transcript segments.');
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const formattedTranscript = transcript
      .map(
        (seg) =>
          `[${seg.timestamp}] ${seg.speaker} (${seg.speakerLabel}): ${seg.originalText} | EN: ${seg.englishTranslation}${
            seg.uncertain ? ' [UNCERTAIN AUDIO]' : ''
          }`
      )
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this inpatient clinical communication transcript (${params.consultationType}, language: ${params.language}).\n\nTranscript:\n${formattedTranscript}`,
      config: {
        systemInstruction:
          'You are a clinical documentation assistant for hospitals in India. STRICT CLINICAL SAFETY RULES: Never invent clinical details, diagnoses, or complications not explicitly present in the transcript. Ground every risk and question in a timestamp from the transcript. Clearly distinguish missing documentation in the transcript from proof an explanation was not given. Never certify legal consent.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            procedureOrConditionDiscussed: { type: Type.STRING },
            treatmentPlanExplained: { type: Type.STRING },
            doctorExplanationSummary: { type: Type.STRING },
            risksAndComplications: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  risk: { type: Type.STRING },
                  sourceTimestamp: { type: Type.STRING },
                  sourceQuote: { type: Type.STRING },
                },
                required: ['id', 'risk', 'sourceTimestamp', 'sourceQuote'],
              },
            },
            patientAndRelativeQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  askedBy: { type: Type.STRING },
                  question: { type: Type.STRING },
                  doctorResponseSummary: { type: Type.STRING },
                  sourceTimestamp: { type: Type.STRING },
                  addressed: { type: Type.BOOLEAN },
                },
                required: [
                  'id',
                  'askedBy',
                  'question',
                  'doctorResponseSummary',
                  'sourceTimestamp',
                  'addressed',
                ],
              },
            },
            importantInfoNotCaptured: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  category: { type: Type.STRING },
                  description: { type: Type.STRING },
                  resolved: { type: Type.BOOLEAN },
                },
                required: ['id', 'category', 'description', 'resolved'],
              },
            },
          },
          required: [
            'procedureOrConditionDiscussed',
            'treatmentPlanExplained',
            'doctorExplanationSummary',
            'risksAndComplications',
            'patientAndRelativeQuestions',
            'importantInfoNotCaptured',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<
      StructuredClinicalAnalysis,
      'generatedBy' | 'generatedAt' | 'clinicianSafetyNotice'
    >;

    return {
      transcript,
      analysis: {
        ...parsed,
        generatedBy: this.providerName,
        generatedAt: new Date().toISOString(),
        clinicianSafetyNotice:
          'AI-generated clinical summary draft via Gemini API. Clinician verification and edits are mandatory prior to approval.',
      },
    };
  }
}

export const simulatedClinicalProvider = new SimulatedClinicalProvider();
export const geminiClinicalProvider = new GeminiClinicalProvider();
