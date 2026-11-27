import type {
  ConsultationType,
  SpokenLanguage,
  StructuredClinicalAnalysis,
  TranscriptSegment,
} from '../../src/types/clinical.ts';

export interface SimulatedScenarioTemplate {
  transcript: TranscriptSegment[];
  analysis: Omit<StructuredClinicalAnalysis, 'generatedAt' | 'generatedBy'>;
}

const SAFETY_NOTICE =
  'Simulated demonstration analysis — separate from live microphone audio. Only complications explicitly supported by the transcript are listed. Items marked "Not captured" reflect missing documentation in this recording and do not prove an explanation was omitted verbally.';

export function createUntranscribedAnalysis(
  consultationType: ConsultationType
): StructuredClinicalAnalysis {
  const label =
    consultationType === 'surgical_consent'
      ? 'Surgical Consent Discussion'
      : consultationType === 'icu_assessment'
      ? 'ICU Family Assessment'
      : 'General Inpatient Ward Round';

  return {
    generatedBy: 'pending_transcription',
    generatedAt: new Date().toISOString(),
    procedureOrConditionDiscussed:
      `Audio recorded via browser microphone for ${label}. Automated speech-to-text transcription is not connected in this prototype stage; enter clinical details manually below.`,
    treatmentPlanExplained:
      'Pending clinician manual entry or future automated transcription.',
    doctorExplanationSummary:
      'No automated transcript or AI summary has been generated from this browser microphone recording. Clinician may document key discussion points manually or load the clearly labelled simulated demonstration transcript separately for testing.',
    risksAndComplications: [],
    patientAndRelativeQuestions: [],
    importantInfoNotCaptured: [
      {
        id: 'm-untranscribed-1',
        category: 'Clinical Detail',
        description:
          'Automated transcription was not performed on the live microphone audio. Absence of structured entries here reflects pending transcription, not omission during the verbal discussion.',
        resolved: false,
      },
    ],
    clinicianSafetyNotice:
      'Live browser microphone audio was captured locally and has NOT been transcribed automatically. VoiceBridge never fabricates transcripts or infers risks from untranscribed audio.',
  };
}

export function getSimulatedScenario(
  consultationType: ConsultationType,
  language: SpokenLanguage
): SimulatedScenarioTemplate {
  if (consultationType === 'surgical_consent') {
    if (language === 'ta') {
      return {
        transcript: [
          {
            id: 'seg-1',
            timestamp: '00:08',
            speaker: 'Doctor',
            speakerLabel: 'Attending Surgeon',
            originalText:
              'வணக்கம் அம்மா. உங்கள் பித்தப்பையில் கற்கள் இருப்பதால், லேப்ராஸ்கோபிக் முறையில் பித்தப்பையை அகற்றும் அறுவை சிகிச்சையை பரிந்துரைக்கிறோம்.',
            englishTranslation:
              'Hello Madam. Because there are stones in your gallbladder, we recommend laparoscopic surgery to remove the gallbladder.',
            uncertain: false,
          },
          {
            id: 'seg-2',
            timestamp: '00:31',
            speaker: 'Doctor',
            speakerLabel: 'Attending Surgeon',
            originalText:
              'வயிற்றில் நான்கு சிறிய துளைகள் மூலம் சிகிச்சை செய்யப்படும். ஆனால் உள்ளே வீக்கம் அதிகமாக இருந்தால், பாதுகாப்பிற்காக திறந்த அறுவை சிகிச்சையாக மாற்ற வேண்டியிருக்கும்.',
            englishTranslation:
              'The procedure will be done through four small incisions in the abdomen. However, if internal inflammation is severe, for safety we may need to convert to open surgery.',
            uncertain: false,
          },
          {
            id: 'seg-3',
            timestamp: '00:58',
            speaker: 'Doctor',
            speakerLabel: 'Attending Surgeon',
            originalText:
              'எந்த அறுவை சிகிச்சையிலும் இருப்பது போல், இரத்தப்போக்கு, காயத்தில் தொற்று, மற்றும் அரிதாக [பித்த நாளத்தில் காயம்?] ஏற்படும் வாய்ப்பு உள்ளது.',
            englishTranslation:
              'As with any surgery, there is a possibility of bleeding, wound infection, and rarely [bile duct injury?].',
            uncertain: true,
            uncertaintyReason:
              'Momentary overlap with corridor trolley noise during anatomical term.',
          },
          {
            id: 'seg-4',
            timestamp: '01:24',
            speaker: 'Relative',
            speakerLabel: 'Patient’s Daughter',
            originalText:
              'டாக்டர், அறுவை சிகிச்சை முடிந்த பிறகு எத்தனை நாள் மருத்துவமனையில் இருக்க வேண்டும்? சர்க்கரை மாத்திரை எப்போது நிறுத்த வேண்டும்?',
            englishTranslation:
              'Doctor, how many days will she need to stay in the hospital after surgery? When should we stop her diabetes tablets?',
            uncertain: false,
          },
          {
            id: 'seg-5',
            timestamp: '01:46',
            speaker: 'Doctor',
            speakerLabel: 'Attending Surgeon',
            originalText:
              'சாதாரணமாக இரண்டு நாட்கள் போதும். திறந்த அறுவை சிகிச்சையாக மாறினால் ஐந்து நாட்கள் வரை ஆகலாம். சர்க்கரை மாத்திரை குறித்து மயக்க மருந்து நிபுணர் இன்று மாலை உறுதி செய்வார்.',
            englishTranslation:
              'Normally two days is sufficient. If converted to open surgery, it may take up to five days. Regarding the diabetes tablets, the anaesthetist will confirm this evening.',
            uncertain: false,
          },
          {
            id: 'seg-6',
            timestamp: '02:15',
            speaker: 'Patient',
            speakerLabel: 'Patient',
            originalText:
              'சரி டாக்டர், வலி அதிகம் இருக்காதா? [முழு மயக்கம்] கொடுப்பீங்களா?',
            englishTranslation:
              'Okay Doctor, will there be severe pain? Will you give [general anaesthesia]?',
            uncertain: true,
            uncertaintyReason: 'Low microphone volume from patient bedside.',
          },
        ],
        analysis: {
          procedureOrConditionDiscussed:
            'Symptomatic gallstones (cholelithiasis) — recommended Laparoscopic Cholecystectomy via four small abdominal incisions.',
          treatmentPlanExplained:
            'Four-port laparoscopic removal of the gallbladder, with conditional conversion to open abdominal surgery if severe inflammation is encountered. Estimated inpatient stay is 2 days (up to 5 days if converted to open). Evening pre-anaesthetic review scheduled for diabetes medication guidance.',
          doctorExplanationSummary:
            'The attending surgeon explained the indication for laparoscopic cholecystectomy, described the four-port approach and conversion contingency, outlined core surgical risks, and provided expected length-of-stay guidance.',
          risksAndComplications: [
            {
              id: 'r-1',
              risk: 'Conversion from laparoscopic to open abdominal surgery due to severe inflammation',
              sourceTimestamp: '00:31',
              sourceQuote:
                'If internal inflammation is severe, for safety we may need to convert to open surgery.',
              verified: false,
            },
            {
              id: 'r-2',
              risk: 'Intraoperative or postoperative bleeding',
              sourceTimestamp: '00:58',
              sourceQuote: 'There is a possibility of bleeding, wound infection...',
              verified: false,
            },
            {
              id: 'r-3',
              risk: 'Surgical site / wound infection',
              sourceTimestamp: '00:58',
              sourceQuote: 'There is a possibility of bleeding, wound infection...',
              verified: false,
            },
            {
              id: 'r-4',
              risk: 'Rare risk of bile duct injury (uncertain audio segment — verify wording)',
              sourceTimestamp: '00:58',
              sourceQuote: 'Rarely [bile duct injury?]...',
              verified: false,
            },
          ],
          patientAndRelativeQuestions: [
            {
              id: 'q-1',
              askedBy: 'Relative',
              question: 'How many days of hospitalisation are expected after surgery?',
              doctorResponseSummary:
                'Estimated 2 days for standard laparoscopic recovery, or up to 5 days if converted to open surgery.',
              sourceTimestamp: '01:24',
              addressed: true,
              verified: false,
            },
            {
              id: 'q-2',
              askedBy: 'Relative',
              question: 'When should diabetes tablets be stopped prior to surgery?',
              doctorResponseSummary:
                'Deferred to pre-anaesthetic review scheduled for the same evening.',
              sourceTimestamp: '01:24',
              addressed: false,
              verified: false,
            },
            {
              id: 'q-3',
              askedBy: 'Patient',
              question: 'Will there be severe postoperative pain and will general anaesthesia be used?',
              doctorResponseSummary:
                'Clinician response was not captured before this simulated segment ended.',
              sourceTimestamp: '02:15',
              addressed: false,
              verified: false,
            },
          ],
          importantInfoNotCaptured: [
            {
              id: 'm-1',
              category: 'Consent Clarity',
              description:
                'Postoperative pain management plan and anaesthesia confirmation (following patient question at 02:15) were not captured in this transcript.',
              resolved: false,
            },
            {
              id: 'm-2',
              category: 'Clinical Detail',
              description:
                'Pre-operative nil-by-mouth (fasting) window and non-surgical alternatives were not captured in this recorded segment.',
              resolved: false,
            },
          ],
          clinicianSafetyNotice: SAFETY_NOTICE,
        },
      };
    }

    if (language === 'en') {
      return {
        transcript: [
          {
            id: 'seg-1',
            timestamp: '00:06',
            speaker: 'Doctor',
            speakerLabel: 'Consultant Surgeon',
            originalText:
              'Good morning. Based on the imaging and persistent symptoms, we recommend an elective laparoscopic inguinal hernia repair with synthetic mesh reinforcement.',
            englishTranslation:
              'Good morning. Based on the imaging and persistent symptoms, we recommend an elective laparoscopic inguinal hernia repair with synthetic mesh reinforcement.',
            uncertain: false,
          },
          {
            id: 'seg-2',
            timestamp: '00:34',
            speaker: 'Doctor',
            speakerLabel: 'Consultant Surgeon',
            originalText:
              'The key risks we discuss with every patient include wound infection, local hematoma, chronic groin discomfort, hernia recurrence, and a small risk of [injury to adjacent vessels or nerves?].',
            englishTranslation:
              'The key risks we discuss with every patient include wound infection, local hematoma, chronic groin discomfort, hernia recurrence, and a small risk of [injury to adjacent vessels or nerves?].',
            uncertain: true,
            uncertaintyReason: 'Fast delivery while reviewing consent checklist.',
          },
          {
            id: 'seg-3',
            timestamp: '01:02',
            speaker: 'Patient',
            speakerLabel: 'Patient',
            originalText:
              'Doctor, I work in a warehouse and sometimes lift heavy boxes. How long before I can safely return to work?',
            englishTranslation:
              'Doctor, I work in a warehouse and sometimes lift heavy boxes. How long before I can safely return to work?',
            uncertain: false,
          },
          {
            id: 'seg-4',
            timestamp: '01:21',
            speaker: 'Doctor',
            speakerLabel: 'Consultant Surgeon',
            originalText:
              'Light walking is encouraged the very next day, desk activities within a week, but please avoid lifting anything heavier than five kilograms for at least four to six weeks.',
            englishTranslation:
              'Light walking is encouraged the very next day, desk activities within a week, but please avoid lifting anything heavier than five kilograms for at least four to six weeks.',
            uncertain: false,
          },
          {
            id: 'seg-5',
            timestamp: '01:52',
            speaker: 'Relative',
            speakerLabel: 'Patient’s Spouse',
            originalText:
              'Is there any non-surgical option if we wait a few more months?',
            englishTranslation:
              'Is there any non-surgical option if we wait a few more months?',
            uncertain: false,
          },
          {
            id: 'seg-6',
            timestamp: '02:05',
            speaker: 'Doctor',
            speakerLabel: 'Consultant Surgeon',
            originalText:
              'Watchful waiting is an alternative if symptoms are mild, though hernias do not heal on their own and carry a small risk of obstruction or strangulation requiring emergency surgery.',
            englishTranslation:
              'Watchful waiting is an alternative if symptoms are mild, though hernias do not heal on their own and carry a small risk of obstruction or strangulation requiring emergency surgery.',
            uncertain: false,
          },
        ],
        analysis: {
          procedureOrConditionDiscussed:
            'Symptomatic inguinal hernia — elective Laparoscopic Inguinal Hernia Repair with synthetic mesh reinforcement.',
          treatmentPlanExplained:
            'Elective laparoscopic mesh repair with early ambulation (light walking next day), desk activities within 1 week, and strict avoidance of lifting >5 kg for 4–6 weeks. Watchful waiting discussed as a non-surgical alternative if symptoms remain mild.',
          doctorExplanationSummary:
            'The consultant surgeon recommended elective laparoscopic inguinal hernia repair with mesh, reviewed procedural risks, outlined lifting restrictions for recovery, and discussed watchful waiting along with the risk of obstruction or strangulation.',
          risksAndComplications: [
            {
              id: 'r-1',
              risk: 'Wound infection and local hematoma',
              sourceTimestamp: '00:34',
              sourceQuote:
                'The key risks we discuss with every patient include wound infection, local hematoma...',
              verified: false,
            },
            {
              id: 'r-2',
              risk: 'Chronic groin discomfort and hernia recurrence',
              sourceTimestamp: '00:34',
              sourceQuote: '...chronic groin discomfort, hernia recurrence...',
              verified: false,
            },
            {
              id: 'r-3',
              risk: 'Potential injury to adjacent vessels or nerves (uncertain transcription — verify)',
              sourceTimestamp: '00:34',
              sourceQuote: '...a small risk of [injury to adjacent vessels or nerves?].',
              verified: false,
            },
            {
              id: 'r-4',
              risk: 'Risk of bowel obstruction or strangulation if deferring surgery (watchful waiting)',
              sourceTimestamp: '02:05',
              sourceQuote:
                'Carry a small risk of obstruction or strangulation requiring emergency surgery.',
              verified: false,
            },
          ],
          patientAndRelativeQuestions: [
            {
              id: 'q-1',
              askedBy: 'Patient',
              question: 'When can the patient safely resume heavy lifting at warehouse work?',
              doctorResponseSummary:
                'Light walking next day; avoid lifting over 5 kg for at least 4–6 weeks.',
              sourceTimestamp: '01:02',
              addressed: true,
              verified: false,
            },
            {
              id: 'q-2',
              askedBy: 'Relative',
              question: 'Are there non-surgical alternatives if surgery is delayed?',
              doctorResponseSummary:
                'Watchful waiting was explained as an alternative, noting hernias do not resolve spontaneously and carry a small risk of emergency obstruction/strangulation.',
              sourceTimestamp: '01:52',
              addressed: true,
              verified: false,
            },
          ],
          importantInfoNotCaptured: [
            {
              id: 'm-1',
              category: 'Consent Clarity',
              description:
                'Anaesthesia modality (general vs spinal) and pre-operative anticoagulation status were not captured in this recorded segment.',
              resolved: false,
            },
            {
              id: 'm-2',
              category: 'Follow-up Required',
              description:
                'Post-discharge red-flag symptoms (fever, worsening swelling, severe pain) were not captured in this transcript.',
              resolved: false,
            },
          ],
          clinicianSafetyNotice: SAFETY_NOTICE,
        },
      };
    }

    // Tamil-English Mixed (Tanglish) — flagship surgical consent demonstration
    return {
      transcript: [
        {
          id: 'seg-1',
          timestamp: '00:07',
          speaker: 'Doctor',
          speakerLabel: 'Senior Surgical Consultant',
          originalText:
            'சார், உங்க scan report பாத்தோம். Gallbladder-ல multiple stones இருக்கு, wall inflammation-ம் start ஆயிருக்கு. So laparoscopic cholecystectomy பண்றது தான் safe option.',
          englishTranslation:
            'Sir, we reviewed your scan report. There are multiple stones in the gallbladder and wall inflammation has started. So performing a laparoscopic cholecystectomy is the safest option.',
          uncertain: false,
        },
        {
          id: 'seg-2',
          timestamp: '00:34',
          speaker: 'Doctor',
          speakerLabel: 'Senior Surgical Consultant',
          originalText:
            'Keyhole surgery தான் plan பண்றோம். ஆனா உள்ள adhesion அதிகமா இருந்தா, safety-க்காக open surgery-ஆ convert பண்ண வேண்டிய situation வரலாம்.',
          englishTranslation:
            'We are planning keyhole surgery. However, if internal adhesions are extensive, for safety we may face a situation requiring conversion to open surgery.',
          uncertain: false,
        },
        {
          id: 'seg-3',
          timestamp: '01:03',
          speaker: 'Doctor',
          speakerLabel: 'Senior Surgical Consultant',
          originalText:
            'Common risks பார்த்தீங்கன்னா bleeding, infection, anaesthesia-related risks, மற்றும் very rare-ஆ [common bile duct injury?] இருக்கலாம்.',
          englishTranslation:
            'Looking at common risks: bleeding, infection, anaesthesia-related risks, and very rarely [common bile duct injury?] can occur.',
          uncertain: true,
          uncertaintyReason: 'Mixed Tamil-English clinical phrase spoken quickly.',
        },
        {
          id: 'seg-4',
          timestamp: '01:28',
          speaker: 'Relative',
          speakerLabel: 'Patient’s Son',
          originalText:
            'Doctor, அப்பாக்கு BP-க்கு Ecosprin மாத்திரை போடுறோம். Surgery-க்கு முன்னாடி அதை எப்போ stop பண்ணணும்?',
          englishTranslation:
            'Doctor, Dad takes Ecosprin tablets for blood pressure/cardiac prophylaxis. When should we stop that before surgery?',
          uncertain: false,
        },
        {
          id: 'seg-5',
          timestamp: '01:49',
          speaker: 'Doctor',
          speakerLabel: 'Senior Surgical Consultant',
          originalText:
            'நல்ல கேள்வி கேட்டீங்க. Cardiology clearance-ஓட confirm பண்ணிட்டு, nurse உங்களுக்கு exact hold schedule எழுதி கொடுப்பாங்க.',
          englishTranslation:
            'That is a very good question. After confirming with cardiology clearance, the duty nurse will write down the exact hold schedule for you.',
          uncertain: false,
        },
        {
          id: 'seg-6',
          timestamp: '02:14',
          speaker: 'Patient',
          speakerLabel: 'Patient',
          originalText:
            'Operation முடிஞ்ச பிறகு normal food எப்போ சாப்பிடலாம் டாக்டர்?',
          englishTranslation:
            'After the operation is completed, when can I eat normal food, Doctor?',
          uncertain: false,
        },
        {
          id: 'seg-7',
          timestamp: '02:27',
          speaker: 'Doctor',
          speakerLabel: 'Senior Surgical Consultant',
          originalText:
            'அடுத்த நாள் காலைல soft liquids start பண்ணுவோம், comfortable-ஆ இருந்தா evening-ல இருந்து soft diet சாப்பிடலாம். Oily food மட்டும் ஒரு மாசம் avoid பண்ணணும்.',
          englishTranslation:
            'We will start soft liquids the next morning, and if comfortable you can have a soft diet by evening. Only oily food should be avoided for one month.',
          uncertain: false,
        },
      ],
      analysis: {
        procedureOrConditionDiscussed:
          'Multiple gallstones with early gallbladder wall inflammation — proposed Laparoscopic Cholecystectomy (keyhole surgery).',
        treatmentPlanExplained:
          'Planned laparoscopic (keyhole) gallbladder removal with contingency for conversion to open surgery if dense adhesions are found. Cardiology clearance to determine Ecosprin hold schedule (written instructions to be provided by duty nurse). Postoperative diet progresses from soft liquids next morning to soft diet by evening; oily foods avoided for 1 month.',
        doctorExplanationSummary:
          'The senior surgical consultant explained the scan findings and recommended laparoscopic cholecystectomy, noted the possibility of open conversion due to adhesions, listed key procedural risks, addressed antiplatelet hold coordination with cardiology, and outlined postoperative dietary progression.',
        risksAndComplications: [
          {
            id: 'r-1',
            risk: 'Conversion from laparoscopic (keyhole) to open surgery due to extensive adhesions',
            sourceTimestamp: '00:34',
            sourceQuote:
              'If internal adhesions are extensive, for safety we may need conversion to open surgery.',
            verified: false,
          },
          {
            id: 'r-2',
            risk: 'Bleeding and surgical site infection',
            sourceTimestamp: '01:03',
            sourceQuote: 'Common risks: bleeding, infection...',
            verified: false,
          },
          {
            id: 'r-3',
            risk: 'Anaesthesia-related risks',
            sourceTimestamp: '01:03',
            sourceQuote: '...anaesthesia-related risks...',
            verified: false,
          },
          {
            id: 'r-4',
            risk: 'Rare risk of common bile duct injury (uncertain audio segment — verify)',
            sourceTimestamp: '01:03',
            sourceQuote: '...and very rarely [common bile duct injury?] can occur.',
            verified: false,
          },
        ],
        patientAndRelativeQuestions: [
          {
            id: 'q-1',
            askedBy: 'Relative',
            question: 'When should Ecosprin (antiplatelet medication) be stopped before surgery?',
            doctorResponseSummary:
              'Pending cardiology clearance; duty nurse will provide the written hold schedule once confirmed.',
            sourceTimestamp: '01:28',
            addressed: false,
            verified: false,
          },
          {
            id: 'q-2',
            askedBy: 'Patient',
            question: 'When can normal food be resumed after surgery?',
            doctorResponseSummary:
              'Soft liquids next morning, soft diet by evening if comfortable; avoid oily foods for 1 month.',
            sourceTimestamp: '02:14',
            addressed: true,
            verified: false,
          },
        ],
        importantInfoNotCaptured: [
          {
            id: 'm-1',
            category: 'Follow-up Required',
            description:
              'Final Ecosprin discontinuation timeline was deferred pending cardiology clearance and was not yet captured.',
            resolved: false,
          },
          {
            id: 'm-2',
            category: 'Consent Clarity',
            description:
              'Non-surgical alternatives and expected hospital discharge timeline were not captured in this recorded segment.',
            resolved: false,
          },
        ],
        clinicianSafetyNotice: SAFETY_NOTICE,
      },
    };
  }

  if (consultationType === 'icu_assessment') {
    if (language === 'ta') {
      return {
        transcript: [
          {
            id: 'seg-1',
            timestamp: '00:09',
            speaker: 'Doctor',
            speakerLabel: 'ICU Intensivist',
            originalText:
              'வணக்கம். உங்கள் தந்தையின் இன்றைய ஐ.சி.யூ நிலவரத்தை தெளிவாக விளக்க விரும்புகிறேன். நுரையீரல் தொற்றால் இரத்த அழுத்தம் குறைந்திருந்தது.',
            englishTranslation:
              'Hello. I would like to clearly explain your father’s ICU status today. His blood pressure had dropped due to the lung infection.',
            uncertain: false,
          },
          {
            id: 'seg-2',
            timestamp: '00:36',
            speaker: 'Doctor',
            speakerLabel: 'ICU Intensivist',
            originalText:
              'தற்போது இரத்த அழுத்தத்தை நிலைநிறுத்த [நார்அட்ரினலின்?] மருந்தும், சுவாசத்திற்கு வென்டிலேட்டர் உதவியும் வழங்கப்படுகிறது. நேற்றை விட ஆக்சிஜன் தேவை சற்று குறைந்துள்ளது.',
            englishTranslation:
              'Currently [noradrenaline?] medication to stabilise blood pressure and ventilator support for breathing are being provided. Oxygen requirement has decreased slightly compared to yesterday.',
            uncertain: true,
            uncertaintyReason: 'ICU infusion pump alarm sounded over medication name.',
          },
          {
            id: 'seg-3',
            timestamp: '01:08',
            speaker: 'Relative',
            speakerLabel: 'Patient’s Son',
            originalText:
              'டாக்டர், அவர் எப்போது சுயநினைவுக்கு வருவார்? வென்டிலேட்டரை எப்போது எடுக்க முடியும்?',
            englishTranslation:
              'Doctor, when will he regain full consciousness? When can the ventilator be removed?',
            uncertain: false,
          },
          {
            id: 'seg-4',
            timestamp: '01:29',
            speaker: 'Doctor',
            speakerLabel: 'ICU Intensivist',
            originalText:
              'தற்போது அவருக்கு வலி மற்றும் சிரமம் இல்லாமல் இருக்க மயக்க மருந்து கொடுக்கப்படுகிறது. தொற்று கட்டுப்பட்டு இரத்த அழுத்த மருந்து குறைந்த பிறகு தான் வென்டிலேட்டரை மெதுவாக குறைத்து பரிசோதிக்க முடியும். அடுத்த 48 மணி நேரம் மிக முக்கியம்.',
            englishTranslation:
              'Currently sedation is being given so he does not experience pain or distress. Only after the infection comes under control and blood pressure support is reduced can we gradually wean and test off the ventilator. The next 48 hours are critical.',
            uncertain: false,
          },
          {
            id: 'seg-5',
            timestamp: '02:02',
            speaker: 'Doctor',
            speakerLabel: 'ICU Intensivist',
            originalText:
              'நிலைமை இன்னும் ஆபத்தான கட்டத்தில் தான் உள்ளது; சிறுநீரக செயல்பாட்டை தொடர்ந்து கண்காணித்து வருகிறோம்.',
            englishTranslation:
              'His condition remains in a critical phase; we are continuously monitoring kidney function.',
            uncertain: false,
          },
        ],
        analysis: {
          procedureOrConditionDiscussed:
            'Critical ICU illness — severe lung infection with hypotension (sepsis-associated hypotension) requiring vasopressor and invasive ventilator support.',
          treatmentPlanExplained:
            'Continued vasopressor infusion to stabilise blood pressure, mechanical ventilation with sedation for comfort, infection control, and continuous renal monitoring. Gradual ventilator weaning trial will only be attempted once infection and vasopressor needs improve over the critical next 48 hours.',
          doctorExplanationSummary:
            'The ICU intensivist updated the family on the patient’s critical status, explained current vasopressor and ventilator support under sedation, noted slightly reduced oxygen requirements compared to the prior day, and highlighted that the next 48 hours remain critical.',
          risksAndComplications: [
            {
              id: 'r-1',
              risk: 'Ongoing critical illness with hemodynamic instability (hypotension requiring vasopressor support)',
              sourceTimestamp: '00:09',
              sourceQuote:
                'His blood pressure had dropped due to the lung infection... remains in a critical phase.',
              verified: false,
            },
            {
              id: 'r-2',
              risk: 'Potential renal function deterioration (under continuous monitoring)',
              sourceTimestamp: '02:02',
              sourceQuote: 'We are continuously monitoring kidney function.',
              verified: false,
            },
          ],
          patientAndRelativeQuestions: [
            {
              id: 'q-1',
              askedBy: 'Relative',
              question: 'When will the patient wake up and when can the ventilator be removed?',
              doctorResponseSummary:
                'Patient is intentionally sedated for comfort; weaning trials depend on infection control and vasopressor reduction over the next 48 hours.',
              sourceTimestamp: '01:08',
              addressed: true,
              verified: false,
            },
          ],
          importantInfoNotCaptured: [
            {
              id: 'm-1',
              category: 'Clinical Detail',
              description:
                'Specific antibiotic regimen and renal replacement contingency thresholds were not captured in this recorded briefing.',
              resolved: false,
            },
            {
              id: 'm-2',
              category: 'Follow-up Required',
              description:
                'Time of the next scheduled family counselling update and designated family point-of-contact were not captured.',
              resolved: false,
            },
          ],
          clinicianSafetyNotice: SAFETY_NOTICE,
        },
      };
    }

    const isEnglish = language === 'en';
    return {
      transcript: [
        {
          id: 'seg-1',
          timestamp: '00:05',
          speaker: 'Doctor',
          speakerLabel: 'ICU Consultant',
          originalText: isEnglish
            ? 'Thank you for meeting with us. Your mother remains in the Medical ICU following acute respiratory distress. She is currently on non-invasive ventilation and intravenous antibiotics.'
            : 'வணக்கம், counselling-க்கு வந்ததுக்கு நன்றி. அம்மா இப்போ Medical ICU-ல non-invasive ventilation (BiPAP) மற்றும் IV antibiotics-ல இருக்காங்க.',
          englishTranslation:
            'Thank you for coming for the counselling update. Your mother is currently in the Medical ICU on non-invasive ventilation (BiPAP) and intravenous antibiotics.',
          uncertain: false,
        },
        {
          id: 'seg-2',
          timestamp: '00:38',
          speaker: 'Doctor',
          speakerLabel: 'ICU Consultant',
          originalText: isEnglish
            ? 'Her oxygen saturation has stabilised at ninety-four percent, however if her breathing effort worsens or carbon dioxide rises, we may need to place a breathing tube for invasive mechanical ventilation.'
            : 'இப்போ oxygen saturation 94% stable-ஆ இருக்கு. ஆனா breathing strain அதிகமானா இல்ல [CO2 retention?] கூடினா, intubation பண்ணி ventilator support கொடுக்க வேண்டியிருக்கும்.',
          englishTranslation:
            'Currently oxygen saturation is stable at 94%. However, if breathing strain increases or [CO2 retention?] worsens, we may need to intubate and provide mechanical ventilator support.',
          uncertain: true,
          uncertaintyReason: 'Background bedside monitor beep overlapped technical term.',
        },
        {
          id: 'seg-3',
          timestamp: '01:12',
          speaker: 'Relative',
          speakerLabel: 'Patient’s Daughter',
          originalText: isEnglish
            ? 'Doctor, she feels very anxious with the tight mask. Can someone from our family stay near her for ten minutes?'
            : 'Doctor, அந்த tight mask போட்டுருக்கறதால அம்மா ரொம்ப பயப்படுறாங்க. யாராவது பத்து நிமிஷம் பக்கத்துல இருக்கலாமா?',
          englishTranslation:
            'Doctor, because of the tight mask, Mom feels very anxious. Can someone from the family stay beside her for ten minutes?',
          uncertain: false,
        },
        {
          id: 'seg-4',
          timestamp: '01:33',
          speaker: 'Nurse',
          speakerLabel: 'Senior ICU Nurse',
          originalText: isEnglish
            ? 'Yes, one family member wearing a mask can sit with her during visiting hours, and we have also readjusted the strap cushion to reduce pressure on the bridge of her nose.'
            : 'ஆமா, ஒருத்தர் mask போட்டு visiting time-ல பக்கத்துல இருக்கலாம். Nose bridge-ல அழுத்தம் குறைய strap cushion-உம் adjust பண்ணிருக்கோம்.',
          englishTranslation:
            'Yes, one family member wearing a mask can sit beside her during visiting hours. We have also adjusted the strap cushion to reduce pressure on the bridge of her nose.',
          uncertain: false,
        },
      ],
      analysis: {
        procedureOrConditionDiscussed:
          'Acute respiratory distress managed in Medical ICU with Non-Invasive Ventilation (BiPAP) and potential escalation to endotracheal intubation.',
        treatmentPlanExplained:
          'Continue BiPAP non-invasive ventilation and IV antibiotics with close oxygenation/work-of-breathing monitoring (current SpO2 94%). Escalate to endotracheal intubation and invasive ventilation if breathing strain worsens. One masked family member permitted during visiting hours; mask cushion adjusted for comfort.',
        doctorExplanationSummary:
          'The ICU consultant updated the daughter that oxygenation is stable at 94% on BiPAP and IV antibiotics, explained criteria for potential escalation to intubation, and the senior ICU nurse addressed BiPAP mask anxiety and nasal bridge comfort.',
        risksAndComplications: [
          {
            id: 'r-1',
            risk: 'Potential respiratory deterioration requiring endotracheal intubation and invasive ventilation',
            sourceTimestamp: '00:38',
            sourceQuote:
              'If breathing strain increases or CO2 retention worsens, we may need to intubate.',
            verified: false,
          },
          {
            id: 'r-2',
            risk: 'BiPAP mask anxiety and nasal bridge pressure discomfort',
            sourceTimestamp: '01:33',
            sourceQuote:
              'Adjusted the strap cushion to reduce pressure on the bridge of her nose.',
            verified: false,
          },
        ],
        patientAndRelativeQuestions: [
          {
            id: 'q-1',
            askedBy: 'Relative',
            question:
              'Can a family member stay beside the patient briefly to reduce anxiety with the BiPAP mask?',
            doctorResponseSummary:
              'Senior ICU nurse confirmed one masked family member may visit during visiting hours and noted mask straps were cushioned for comfort.',
            sourceTimestamp: '01:12',
            addressed: true,
            verified: false,
          },
        ],
        importantInfoNotCaptured: [
          {
            id: 'm-1',
            category: 'Consent Clarity',
            description:
              'Family verbal understanding and escalation preferences regarding potential emergency intubation were not captured in this recorded segment.',
            resolved: false,
          },
          {
            id: 'm-2',
            category: 'Clinical Detail',
            description:
              'Specific risks of invasive mechanical ventilation (if required) were not captured in this brief update.',
            resolved: false,
          },
        ],
        clinicianSafetyNotice: SAFETY_NOTICE,
      },
    };
  }

  // General Inpatient Ward Round
  const isTamil = language === 'ta';
  const isEnglish = language === 'en';
  return {
    transcript: [
      {
        id: 'seg-1',
        timestamp: '00:08',
        speaker: 'Doctor',
        speakerLabel: 'Internal Medicine Physician',
        originalText: isEnglish
          ? 'Your blood glucose readings have stabilised over the last two days on the adjusted insulin regimen, and the foot cellulitis redness is visibly reducing.'
          : isTamil
          ? 'கடந்த இரண்டு நாட்களாக உங்கள் இரத்த சர்க்கரை அளவு சீராகி வருகிறது. காலில் இருந்த வீக்கமும் சிவப்பும் குறைந்துள்ளது.'
          : 'Last two days-ஆ உங்க blood sugar levels stable-ஆ இருக்கு, கால்ல இருந்த cellulitis redness-உம் நல்லா குறைஞ்சிருக்கு.',
        englishTranslation:
          'Over the last two days your blood glucose levels have stabilised, and the redness and swelling from the foot cellulitis are visibly reducing.',
        uncertain: false,
      },
      {
        id: 'seg-2',
        timestamp: '00:35',
        speaker: 'Doctor',
        speakerLabel: 'Internal Medicine Physician',
        originalText: isEnglish
          ? 'We plan to transition from IV antibiotics to oral tablets tomorrow morning and observe you for twenty-four hours before planning discharge.'
          : isTamil
          ? 'நாளை காலை முதல் ஊசி மருந்திலிருந்து மாத்திரைக்கு மாற்றி, 24 மணி நேரம் கண்காணித்த பிறகு வீட்டிற்கு அனுப்ப திட்டமிட்டுள்ளோம்.'
          : 'நாளைக்கு காலைல IV antibiotics-ல இருந்து oral tablets-க்கு switch பண்ணி, 24 hours observe பண்ணிட்டு discharge plan பண்ணலாம்.',
        englishTranslation:
          'Tomorrow morning we plan to transition from IV antibiotics to oral tablets and observe for 24 hours before planning discharge.',
        uncertain: false,
      },
      {
        id: 'seg-3',
        timestamp: '01:04',
        speaker: 'Patient',
        speakerLabel: 'Patient',
        originalText: isEnglish
          ? 'Doctor, I sometimes feel dizzy in the evening after taking the new [insulin dose?]. Should I eat earlier?'
          : isTamil
          ? 'டாக்டர், மாலையில் புதிய [இன்சுலின் அளவு?] போட்ட பிறகு லேசாக தலைசுற்றல் வருகிறது. சீக்கிரம் சாப்பிட வேண்டுமா?'
          : 'டாக்டர், evening new [insulin dose?] எடுத்த பிறகு லேசா giddiness வருது. Dinner சீக்கிரம் சாப்பிடணுமா?',
        englishTranslation:
          'Doctor, I feel mild dizziness in the evening after taking the new [insulin dose?]. Should I eat dinner earlier?',
        uncertain: true,
        uncertaintyReason: 'Patient spoke softly while seated away from the desk microphone.',
      },
      {
        id: 'seg-4',
        timestamp: '01:28',
        speaker: 'Doctor',
        speakerLabel: 'Internal Medicine Physician',
        originalText: isEnglish
          ? 'Thank you for telling us. Never skip or delay dinner after rapid-acting insulin, and we will check your pre-dinner capillary blood glucose today and review the evening dose to prevent hypoglycaemia.'
          : isTamil
          ? 'இதை சொன்னது மிகவும் நல்லது. இன்சுலின் போட்ட பிறகு உணவை தாமதிக்க வேண்டாம். இன்று மாலை இரத்த சர்க்கரை பரிசோதித்து, குறைந்த சர்க்கரை ஏற்படாமல் அளவை சரிசெய்வோம்.'
          : 'சொன்னது ரொம்ப நல்லது. Insulin எடுத்த பிறகு dinner delay பண்ணக் கூடாது. இன்னைக்கு pre-dinner sugar check பண்ணி, hypoglycaemia வராம evening dose adjust பண்றோம்.',
        englishTranslation:
          'Thank you for telling us. Do not delay dinner after insulin. Today we will check pre-dinner blood glucose and adjust the evening dose to prevent hypoglycaemia.',
        uncertain: false,
      },
    ],
    analysis: {
      procedureOrConditionDiscussed:
        'Inpatient management of foot cellulitis and glycaemic control on insulin therapy.',
      treatmentPlanExplained:
        'Step down from IV to oral antibiotics tomorrow morning followed by 24-hour inpatient observation prior to discharge planning. Check pre-dinner capillary blood glucose today and adjust evening insulin dose; patient advised never to delay dinner after insulin.',
      doctorExplanationSummary:
        'The attending physician noted stabilising blood glucose and improving foot cellulitis, outlined the step-down to oral antibiotics with 24-hour observation, and addressed the patient’s report of mild evening dizziness by scheduling pre-dinner glucose review and evening insulin dose adjustment.',
      risksAndComplications: [
        {
          id: 'r-1',
          risk: 'Evening hypoglycaemia (dizziness) if meal timing is delayed after insulin administration',
          sourceTimestamp: '01:28',
          sourceQuote:
            'Do not delay dinner after insulin... adjust the evening dose to prevent hypoglycaemia.',
          verified: false,
        },
      ],
      patientAndRelativeQuestions: [
        {
          id: 'q-1',
          askedBy: 'Patient',
          question: 'Should dinner be taken earlier due to mild evening dizziness after insulin?',
          doctorResponseSummary:
            'Advised not to delay dinner after insulin; physician will verify pre-dinner blood glucose and adjust evening dose.',
          sourceTimestamp: '01:04',
          addressed: true,
          verified: false,
        },
      ],
      importantInfoNotCaptured: [
        {
          id: 'm-1',
          category: 'Follow-up Required',
          description:
            'Wound dressing care instructions, outpatient follow-up date, and discharge red-flag warning signs were not captured in this ward round segment.',
          resolved: false,
        },
      ],
      clinicianSafetyNotice: SAFETY_NOTICE,
    },
  };
}
