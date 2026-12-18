# Daily News Reader

An Android-friendly PWA that collects daily news from trusted RSS/Atom sources, generates short AI summaries via the Gemini API, reads articles aloud, and stores your Saved items and History locally in IndexedDB.

## Setup Steps (GitHub Actions + GitHub Pages)

1. **Create a GitHub repository** and push this project to `main`.
2. **Add your Gemini API key secret**:
   - Go to **Settings -> Secrets and variables -> Actions -> New repository secret**.
   - Name: `GEMINI_API_KEY`
   - Value: your Gemini API key (never commit any API key into code).
3. **Set GitHub Pages source to GitHub Actions**:
   - Go to **Settings -> Pages**.
   - Under **Build and deployment -> Source**, select **GitHub Actions**.
4. **Run the workflow manually once**:
   - Go to **Actions -> Daily News Collect, Summarise & Deploy -> Run workflow**.
   - Wait for it to collect feeds, summarise items, commit `data/`, and deploy `site/` to GitHub Pages.
   - Scheduled runs execute daily around `30 0 * * *` UTC (6:00 AM IST; GitHub Actions cron may start slightly later during peak load).
5. **Install on Android**:
   - Open your GitHub Pages URL in Chrome on Android and tap **Add to Home screen** / **Install app**.
