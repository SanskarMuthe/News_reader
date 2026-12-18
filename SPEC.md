# Daily News Web App: Specification

## 1. What we are building

An Android-friendly web app that collects news every day from sources you trust, shows it with filters, reads it aloud, summarises it and remembers what you read and saved. It is a PWA (a website you can add to your phone's home screen).

Assumptions: one personal, non-commercial user; English first; free tools; no login.

## 2. Requirements checklist

| Your requirement | How it is met | Phase |
| --- | --- | --- |
| Daily news from newspapers, articles, channels, reports, documentaries | Scheduled script reads an approved source list | 1, 5 |
| Simple, Android-friendly | Single column, bottom navigation, PWA | 2 |
| Filter by date, newspaper, domain | Three filter controls that work together | 2 |
| Read aloud | Browser speech engine | 3 |
| Link under every news item | "Read in detail" link to the original | 2 |
| Summary button for one or selected items | Summaries prepared daily, shown on tap | 4 |
| Save dashboard | Saved tab stored on the phone | 3 |
| Daily reading history | History tab grouped by date | 3 |
| At least 2 weeks of old news | 30 days of daily files kept | 1 |
| New information every day | Runs at 6:00 AM IST | 5 |

## 3. Architecture

| Part | Choice | Job |
| --- | --- | --- |
| Collector | Python with feedparser | Fetch, clean, remove duplicates, tag domain |
| Summariser | Gemini API | Write short summaries during the daily run |
| Storage of news | One JSON file per day | Holds the last 30 days |
| Front end | HTML, CSS, plain JavaScript | Screens and filters |
| Personal data | IndexedDB in the browser | Saved items and history |
| Automation and hosting | GitHub Actions and GitHub Pages | Daily run and publishing |

Flow: approved sources -> collector -> summariser -> daily JSON -> website -> your phone.

No server is needed, and the API key never reaches the browser. The repository and site are public, but your saved items and history stay on your phone.

## 4. Folder structure

```
AGENTS.md
SPEC.md
config/sources.yaml
collector/
  fetch.py
  clean.py
  summarise.py
  requirements.txt
site/
  index.html
  styles.css
  app.js
  filters.js
  speech.js
  storage.js
  manifest.json
  sw.js
data/
  index.json
  YYYY-MM-DD.json
tests/
.github/workflows/daily.yml
```

## 5. Sources

Only sources listed in `config/sources.yaml` are used. That list is the definition of "verified and trusted".

| Type | Suggested starting points |
| --- | --- |
| Newspapers | The Hindu, Indian Express |
| News channels | BBC, Al Jazeera, DD News |
| Reports | PIB, UN News, RBI, WHO |
| Documentaries | Official YouTube channel feeds, such as DW Documentary |

Each feed address and its terms of use must be checked before adding it; some of these may not offer a suitable feed. Documentaries appear as title, description and link only, and not necessarily every day.

Domains: `India`, `World`, `Politics`, `Finance`, `Sports`, `Technology`, `Science`, `Health`, `Environment`, `Documentaries`.

Each feed entry in `config/sources.yaml` includes a `default_domain`. Topic-specific feeds use it directly. General feeds may use keyword matching, falling back to `default_domain` when nothing matches.

## 6. Data model

Each news item:

| Field | Meaning |
| --- | --- |
| `id` | Unique code made from the link |
| `title` | Headline |
| `source` | Publisher name |
| `type` | `newspaper`, `channel`, `report` or `documentary` |
| `domain` | One of the domains above |
| `published` | Date and time |
| `date` | Day in IST, used by the date filter |
| `excerpt` | Short text from the feed |
| `summary` | AI summary, may be empty |
| `url` | Original link |

On the phone: `saved` holds a full copy of each saved item with the time saved. `history` holds a copy of each item you opened, listened to or summarised, with the date. Copies mean they survive after the 30-day files are removed.

## 7. Screens

Bottom navigation: `Today`, `Saved`, `History`, `Settings`.

- **Today**: filter bar (date, newspaper, domain), then news cards. A "Listen to all" button reads the filtered list.
- **News card**: headline, source, domain, time, excerpt, buttons for Listen, Summary and Save, a checkbox for selecting, and the "Read in detail" link underneath.
- **Selection bar**: appears when items are ticked, with "Summarise selected" and "Listen".
- **Saved**: your saved dashboard, with the same filters and a remove button.
- **History**: what you read, grouped by day.
- **Settings**: voice, reading speed, export and import of saved data.

Android rules: design for 360 px width first, touch targets of at least 48 px, text at least 16 px, no sideways scrolling, light and dark themes.

## 8. Feature rules

- **Filters**: all three apply together. Show a clear message when nothing matches.
- **Read aloud**: play, pause, stop and speed. Read text in short pieces so long passages are not cut off. Track the current piece: Pause cancels speech and Play restarts from that piece, without relying on the browser's pause and resume. Test on a real Android phone.
- **Summary**: based only on the headline and feed excerpt, and labelled "AI summary". If missing, show the excerpt and say so. For selected items, list each summary together. Send 10–20 items in each Gemini API call and get structured JSON back, matched by item id. Keep at most 20 items per source per day.
- **Duplicates**: merge items with the same link or near-identical headlines.
- **Failures**: if one source fails, skip it and continue. If the whole run fails, keep the old data. Show "Last updated" on screen.
- **Backup**: clearing browser data erases Saved and History, so export now and then.

## 9. Build Phases

1. **Phase 1: Collector** — `config/sources.yaml`, `collector/fetch.py`, `collector/clean.py`, `collector/requirements.txt`, `data/index.json` + daily JSON files, `tests/`.
2. **Phase 2: Screens and filters** — `site/index.html`, `site/styles.css`, `site/app.js`, `site/filters.js`.
3. **Phase 3: Listen, Save, History** — `site/speech.js`, `site/storage.js`, Saved, History, Settings tabs.
4. **Phase 4: Summaries** — `collector/summarise.py`, Summary & Summarise selected UI.
5. **Phase 5: Automation and publishing** — `.github/workflows/daily.yml`, `site/manifest.json`, `site/sw.js`, GitHub Pages setup steps.
