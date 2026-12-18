# Daily News Reader

An Android-friendly Progressive Web App (PWA) that collects daily news from trusted RSS/Atom sources, generates concise AI summaries with the Gemini API, reads articles aloud piece by piece, and remembers your Saved items and Reading History.

---

## Features

- **Trusted Daily Collection**: Fetches only from the approved feeds listed in `config/sources.yaml`, strips untrusted HTML, caps at 20 items per source per IST day, deduplicates identical links or near-identical headlines, and retains 30 days of daily JSON files.
- **360px-First Android UI**: Single-column layout, bottom navigation (`Today`, `Saved`, `History`, `Settings`), ≥48px touch targets, ≥16px text, no sideways scrolling, and Light / Dark / System themes.
- **Combined Filtering**: Filter simultaneously by **Date** (IST), **Newspaper / Source**, and **Domain** (`India`, `World`, `Politics`, `Finance`, `Sports`, `Technology`, `Science`, `Health`, `Environment`, `Documentaries`).
- **Read Aloud**: Uses the browser's `speechSynthesis` engine to read headlines and excerpts in short pieces so long passages aren't cut off on Android. Supports Play, Pause (cancels speech and resumes from the tracked piece), Stop, voice selection, and reading speed (`0.75x`–`2.0x`), plus **Listen to all** and **Listen** for selected items.
- **AI Summaries**: `collector/summarise.py` batches 10–20 items per Gemini API call (with retries and structured JSON matched by `id`) using only the headline and feed excerpt. View individual **Summary** or **Summarise selected** in the app.
- **Saved & Reading History**:
  - **Local by default**: Stored in browser **IndexedDB** (`site/storage.js`) with JSON export/import backup in **Settings**.
  - **Optional Supabase Cloud Sync**: Connect your own Supabase project (`supabase/schema.sql` + **Settings → Supabase Cloud Sync**) to store Saved items and History in Postgres with Row Level Security.
- **PWA & Offline Support**: Installable on Android home screens (`site/manifest.json`) with a service worker (`site/sw.js`) that caches the app shell and fetches news JSON network-first.

---

## Approved News Sources (`config/sources.yaml`)

- **Newspapers**: The Hindu (India & World), Indian Express (India)
- **News Channels**: BBC News (World), Al Jazeera
- **Reports**: PIB, UN News, RBI Press Releases
- **Documentaries**: DW Documentary (official YouTube channel feed)

---

## Project Structure

```text
├── .github/workflows/daily.yml   # Daily 6:00 AM IST cron + manual GitHub Pages deploy
├── AGENTS.md                     # Project rules
├── SPEC.md                       # Full application specification
├── config/sources.yaml           # Approved RSS/Atom feed list
├── collector/
│   ├── clean.py                  # HTML stripping, domain tagging, deduplication
│   ├── fetch.py                  # Daily feed collector & 30-day retention
│   ├── summarise.py              # Gemini API batch summariser
│   └── requirements.txt          # Python dependencies
├── data/                         # Generated daily JSON files + index.json
├── site/
│   ├── index.html                # App shell & screens
│   ├── styles.css                # 360px-first responsive light/dark styles
│   ├── app.js                    # Main UI controller
│   ├── filters.js                # Date, source, and domain filter helpers
│   ├── speech.js                 # Piece-by-piece Web Speech API player
│   ├── storage.js                # IndexedDB + Supabase storage router
│   ├── supabase.js               # Plain-JS Supabase Auth & REST client
│   ├── supabase-config.example.js# Template for optional local Supabase config
│   ├── manifest.json             # PWA manifest
│   ├── sw.js                     # Service worker (network-first for data/*.json)
│   └── icon.svg                  # App icon
├── supabase/
│   └── schema.sql                # Postgres tables + RLS policies for Supabase
└── tests/
    ├── test_collector.py         # Collector & cleaner unit tests
    └── test_summarise.py         # Summariser unit tests
```

---

## Setup & Deployment (GitHub Actions + GitHub Pages)

1. **Push this repository** to GitHub on the `main` branch.
2. **Add your Gemini API key secret**:
   - Go to **Settings → Secrets and variables → Actions → New repository secret**.
   - Name: `GEMINI_API_KEY`
   - Value: your Gemini API key.
3. **Set GitHub Pages source to GitHub Actions**:
   - Go to **Settings → Pages**.
   - Under **Build and deployment → Source**, select **GitHub Actions**.
4. **Run the workflow manually**:
   - Go to **Actions → Daily News Collect, Summarise & Deploy → Run workflow**.
   - Once complete, your site will be live at `https://<your-username>.github.io/<your-repo-name>/`.
   - Automatic runs are scheduled daily at `30 0 * * *` UTC (6:00 AM IST).
5. **Install on Android**:
   - Open your GitHub Pages URL in Chrome on Android and tap **Add to Home screen**.

---

## Optional: Supabase Cloud Sync Setup

1. In your [Supabase Dashboard](https://supabase.com/dashboard), open **SQL Editor**, paste [supabase/schema.sql](supabase/schema.sql), and click **Run**.
2. Open **Project Settings → API Keys** and copy your **Project URL** and **Publishable / Anon Key** (never use `service_role`).
3. In the web app, go to **Settings → Supabase Cloud Sync**, paste your URL and key, tap **Save keys**, and **Sign up / Sign in** with your email and password.
   - *(For local testing, you can also copy `site/supabase-config.example.js` to `site/supabase-config.js`, which is gitignored.)*

---

## Local Development & Testing

Requires **Python 3.10+**:

```powershell
pip install -r collector/requirements.txt
pytest -v
python collector/fetch.py
$env:GEMINI_API_KEY="your-gemini-key"
python collector/summarise.py
python -m http.server 8000
```

Then open `http://localhost:8000/site/` in your browser.
