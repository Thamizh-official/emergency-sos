# GuardianSOS — AI Emergency Response & Dispatcher Platform

![Node.js](https://img.shields.io/badge/Backend-Express%204.18-339933?logo=node.js&logoColor=white)
![Mobile](https://img.shields.io/badge/Mobile-PWA%20%2B%20Capacitor%20Android-3DDC84?logo=android&logoColor=white)
![AI](https://img.shields.io/badge/Multimodal%20AI-Gemini%201.5%20Flash-ef4444)
![Port](https://img.shields.io/badge/Port-3000%20(Auto--Fallback)-f59e0b)

**GuardianSOS** is a full-stack personal safety Progressive Web App (PWA) and **Capacitor Android** application paired with a real-time **Dispatcher Monitor Console** and multimodal AI emergency triage.

---

## Platform Capabilities

### Mobile / Web Citizen App (`index.html` + `app.js`)
- **One-Tap SOS Trigger**: Broadcasts user profile, emergency contacts, medical ID, and live GPS coordinates (`POST /api/alerts`) with visual pulse feedback and a dispatched ETA banner.
- **Live GPS & Interactive Map**: Acquires device geolocation and renders live positions using **Leaflet** (`tab-map`).
- **Medical ID & Emergency Contacts**: Store blood type, allergies, medical notes, and trusted contacts locally for instant responder visibility.
- **Multimodal AI Safety Responder (`tab-ai-assistant`)**:
  - **Text Triage (`POST /api/ai/chat`)** — Classifies emergencies (`category`, `severity`, `guidance[]`, `summary`) using Gemini 1.5 Flash, with keyword-based offline fallbacks for fire, security threats, medical emergencies, and panic attacks.
  - **Scene Photo Analysis (`POST /api/ai/vision`)** — Analyzes base64 incident photos for hazards.
  - **Ambient Audio Triage (`POST /api/ai/audio`)** — Evaluates short audio clips for distress signals, alarms, or crashes.
- **Safety Utilities**: Synthesized high-frequency audio siren, Lock Screen Demo & setup guide, and Calming Breathing Guide.

### Dispatcher Monitor Console (`dispatcher.html`)
- Live incident feed polling `GET /api/alerts` with Leaflet map pins, Medical ID inspection, status updates (`Broadcasting` → `Dispatched` → `Resolved` via `POST /api/alerts/:id/status`), and cleanup (`POST /api/alerts/cleanup`).

### PWA & Android Packaging
- Installable PWA via `manifest.json` (with `"Trigger Instant SOS"` app shortcut) and `sw.js` service worker, plus `/api/reset-cache` for clearing stale mobile caches.
- **Capacitor 8** integration (`capacitor.config.json`, `com.guardiansos.app`) with `sync-www.js` copying web assets into `www/` for Android Studio builds.

---

## Tech Stack

- **Server**: Node.js, Express (`^4.18.2`), Axios (`^1.6.0`), CORS (`^2.8.5`), Dotenv (`^16.3.1`)
- **AI**: Google Gemini 1.5 Flash REST API (with deterministic offline mock triage)
- **Frontend**: Vanilla HTML/CSS/JS, Leaflet 1.9.4, Font Awesome 6.4, Outfit & Space Grotesk fonts
- **Mobile**: PWA Service Worker + `@capacitor/core` & `@capacitor/android` (`^8.5.2`)

---

## Project Structure

```text
emergency-sos/
├── server.js                # Express backend, Gemini text/vision/audio proxies & alerts API
├── index.html               # 5-tab citizen safety app (Dashboard, Map, AI, Contacts, Medical)
├── dispatcher.html          # Standalone real-time Dispatcher Monitor Console
├── app.js                   # Geolocation, SOS state, audio siren & multimodal AI client
├── style.css                # Dark emergency UI theme & responsive layout
├── manifest.json            # PWA manifest & SOS quick shortcut
├── sw.js                    # Service worker for offline PWA caching
├── sync-www.js              # Copies web bundle & icons/ into www/ for Capacitor
├── capacitor.config.json    # Capacitor Android config (com.guardiansos.app)
├── android/                 # Native Android Gradle project
├── icons/                   # App icons (SVG, 192px, 512px)
├── .env                     # PORT & GEMINI_API_KEY configuration
├── run.bat                  # Windows launcher (sets PORT=3000)
└── package.json             # npm scripts (start, dev, sync:mobile, open:android)
```

---

## Environment Variables

Configure `.env` in the project root:

```env
PORT=3000
GEMINI_API_KEY=your_gemini_api_key_here
```

> If `GEMINI_API_KEY` is omitted, `server.js` automatically runs in **offline heuristic/demo mode** across chat, vision, and audio endpoints. If `PORT` is already occupied, the server automatically increments to the next available port.

---

## Setup & Commands

### Run the Web Server

```bash
npm install
npm start
```

Or double-click **`run.bat`** on Windows.

- **Citizen SOS App**: `http://localhost:3000`
- **Dispatcher Console**: `http://localhost:3000/dispatcher.html`

### Sync & Open Android Project (Capacitor)

```bash
npm run sync:mobile
npm run open:android
```
