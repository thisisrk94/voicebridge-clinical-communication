# VoiceBridge – Clinical Communication Assistant

An AI-assisted inpatient clinical communication documentation prototype designed for hospital workflows in India, focusing on high-risk surgical consent discussions, ICU family briefings, and inpatient ward consultations across Tamil, English, and Tamil-English mixed speech.

> **Educational Prototype Notice:** Educational prototype using synthetic demonstration data. Not a production hospital EMR. Does not certify legal consent or replace clinician judgement.

## Features

- **Clinical Overview Dashboard:** Displays total documented consultations, pending doctor reviews, approved records, unresolved safety flags, and recent inpatient encounters.
- **Consultation Recording & Real Audio Transcription:** Structured encounter setup with synthetic patient IDs, department selection, consultation type (Surgical Consent, ICU Assessment, General Inpatient), language selection (Tamil, English, Tamil-English Mixed), mandatory explicit verbal consent confirmation, live browser microphone capture (`MediaRecorder`), server-side Gemini audio-to-text transcription, and a clearly separated simulated demonstration transcript for testing.
- **Editable Verbatim Transcript & English Translation:** Separate editable panels and timestamped speaker segments for original-language Tamil/English speech and clinical English translation, preserving medical terminology and marking unclear audio explicitly.
- **Clinician-in-the-Loop Structured Summary & Approval:** Generates structured clinical documentation strictly from clinician-verified transcripts, never infers unmentioned risks, distinguishes missing documentation from proof of verbal omission, and requires explicit clinician attestation before approval.
- **Text & Hospital-Grade PDF Export:** Export saved clinician-reviewed records as plain text summaries or multi-page hospital-grade PDF documents with page numbers, disclaimers, and Tamil/English support without requiring any external API key.
- **Consultation History & Local Persistence:** Searchable, filterable consultation archive persisted locally for synthetic demonstration encounters across page refreshes.
- **Zero-Configuration Startup:** Starts and renders the full interface without requiring API keys; setting `GEMINI_API_KEY` on the server enables real audio transcription and verified-transcript summary generation.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

## Docker Deployment

```bash
docker compose up --build
```

Or build and run directly:

```bash
docker build -t voicebridge-clinical-assistant .
docker run -p 3000:3000 voicebridge-clinical-assistant
```
