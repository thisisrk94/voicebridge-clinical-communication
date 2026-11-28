# VoiceBridge – Clinical Communication Assistant

An AI-assisted inpatient clinical communication documentation prototype designed for hospital workflows in India, focusing on high-risk surgical consent discussions, ICU family briefings, and inpatient ward consultations across Tamil, English, and Tamil-English mixed speech.

> **Educational Prototype Notice:** Educational prototype using synthetic demonstration data. Not a production hospital EMR. Does not certify legal consent or replace clinician judgement.

## Key Capabilities

- **Clinical Overview Dashboard:** Displays total documented consultations, pending doctor reviews, approved records, unresolved safety flags, and recent inpatient encounters.
- **Consultation Recording & Real Audio Transcription:** Structured encounter setup with synthetic patient IDs, department selection, consultation type (Surgical Consent, ICU Assessment, General Inpatient), language selection (Tamil, English, Tamil-English Mixed), mandatory explicit verbal consent confirmation, live browser microphone capture (`MediaRecorder`), server-side Gemini audio-to-text transcription, and a clearly separated simulated demonstration transcript for testing.
- **Editable Verbatim Transcript & English Translation:** Separate editable panels and timestamped speaker segments for original-language Tamil/English speech and clinical English translation, preserving medical terminology and marking unclear audio explicitly.
- **Clinician-in-the-Loop Structured Summary & Approval:** Generates structured clinical documentation strictly from clinician-verified transcripts, never infers unmentioned risks, distinguishes missing documentation from proof of verbal omission, and requires explicit clinician attestation before approval.
- **Text & Hospital-Grade PDF Export:** Export saved clinician-reviewed records as plain text summaries or multi-page hospital-grade PDF documents with page numbers, disclaimers, and Tamil/English support without requiring any external API key.
- **Consultation History & Local Persistence:** Searchable, filterable consultation archive persisted locally for synthetic demonstration encounters across page refreshes.
- **Zero-Configuration Startup:** Starts and renders the full interface without requiring API keys; setting `GEMINI_API_KEY` on the server enables real audio transcription and verified-transcript summary generation.

## Prerequisites

- **Docker option (recommended for reviewers):** Docker Engine with Docker Compose v2 (`docker compose`).
- **Local Node.js option:** Node.js `>= 22.18` and `npm`.

## Quick Start with Docker Compose (One Command)

Start the full application without configuring any API key:

```bash
docker compose up --build
```

Then open `http://localhost:3000` in your browser.

To enable live server-side Gemini audio transcription and verified-transcript clinical summary generation, pass `GEMINI_API_KEY` via your host environment or a local `.env` file (excluded from Git):

```bash
GEMINI_API_KEY="your_server_key_here" docker compose up --build
```

Or build and run the container directly:

```bash
docker build -t voicebridge-clinical-assistant .
docker run -p 3000:3000 voicebridge-clinical-assistant
```

## Local Development Installation

1. Clone the repository and install dependencies:

```bash
npm install
```

2. **(Optional) Configure server-side Gemini transcription:**

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` if you want to test real microphone audio transcription. **Do not commit `.env` to Git** (it is already excluded by `.gitignore`).

```bash
cp .env.example .env
```

If `GEMINI_API_KEY` is omitted, VoiceBridge still starts normally and displays a clear configuration notice wherever live Gemini transcription is unavailable.

3. Start the development server:

```bash
npm run dev
```

4. Open `http://localhost:3000` in your browser.

### Production Build Check (Local Node.js)

```bash
npm run build
NODE_ENV=production npm start
```

## Environment Variables

| Variable | Required | Scope | Description |
| --- | --- | --- | --- |
| `PORT` | No (default `3000`) | Server | HTTP port for the Express + frontend server. |
| `GEMINI_API_KEY` | No | Server only | Enables real server-side Gemini audio transcription (`POST /api/transcribe`) and verified-transcript summary generation. Never exposed to the browser. |
| `NODE_ENV` | No | Server | Set to `production` to serve the compiled `dist/` bundle directly. |

## Verification Checklist for Reviewers

1. **Zero-key startup:** Run `docker compose up --build` without `GEMINI_API_KEY`, open `http://localhost:3000`, and verify the dashboard loads with synthetic encounters and a clear notice on the New Consultation screen explaining that `GEMINI_API_KEY` is required for live transcription.
2. **Simulated consultation & review workflow:** Click **Start New Consultation**, confirm explicit verbal consent, load a **Simulated Demonstration Transcript**, edit transcript/summary fields, toggle verification flags, save/approve with clinician attestation, refresh the browser, and confirm persistence.
3. **Text & PDF export:** Open any saved consultation record and test both **Export Text Summary** and **Export PDF** (including Tamil-English encounters) without needing any API key.
4. **Live microphone recording & real transcription (with `GEMINI_API_KEY`):** Grant browser microphone permission after clicking **Start Recording**, speak in Tamil, English, or Tamil-English, stop recording, click **Transcribe Audio**, edit the separate original-language and English translation panels, verify, and generate structured clinical documentation.
