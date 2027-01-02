# Run Tracker

This is a lightweight, mobile-first web application for logging past and future runs, analyzing training builds, and tracking races. It's built with vanilla HTML/CSS/JavaScript.

Features include a training calendar, monthly summaries, a dedicated multi-distance **Races** tab with per-race training prep and pace projections, one-tap **Google Health** workout syncing, **Google Calendar** event pushing, **Gemini AI** run planning and local race discovery, and real-time cross-device cloud sync via Firebase Realtime Database.

---

## Preview

<p align="center">
  <img src="run-tracker.gif" alt="Run Tracker App preview" width="320">
</p>

Live app: [joemathed.github.io/run-tracker](https://joemathed.github.io/run-tracker/)

---


## Features

* **Two-Tab Mobile-First UI:** Separate **Calendar** and **Races** views with current and upcoming runs, summary statistics, and visualization.

* **5-Tier Distance-Depth Training Calendar:** Displays a month grid of run days, where styling distinguishes status and shading depth indicates distance:

  * **Distance-Depth Heatmap (Completed Runs):** Steps through 5 distance tiers using forgiving cutoffs—**`<5K`** (`< 3 mi`), **`5K+`** (`3–5.4 mi`), **`10K+`** (`5.5–10.9 mi`), **`HM+`** (`11–22.9 mi`), and **`M+`** (`23+ mi`)—accented with a 3px bottom bar on every active day.

  * **Dashed Outline (Planned Runs):** Upcoming scheduled runs with distance-scaled 3px bottom bars.

  * **Race Days:** Highlights race dates with their distance badge (`5K`, `10K`, `13.1`, `26.2`).

  * Tapping any date opens an inline editor with quick-distance presets (`3.1`, `4`, `5`, `6.2`, `10`, `13.1`), duration in minutes, `Completed` / `Planned` toggle, and live calculated pace (`/mi`).

* **Upcoming & Recent Runs Feeds:** Compact one-per-row lists of **Upcoming Runs** (next 7 days) and **Recent Runs** (last 90 days), each capped at **10 entries** with distance-depth left stripes, subtle tier tags, and tap-to-jump navigation.

* **Monthly Summary Card:** Aggregates completed runs by month (most recent first, capped at 12 months with a **Show all** toggle; tap any month to jump the calendar there):

  * **Days View (Default):** Renders a packed horizontal pictogram of rounded squares—one per run day, sorted longest-distance first and shaded by the 5-tier distance scale—alongside secondary mileage and distance-weighted average pace.

  * **Miles View:** Toggles to a continuous horizontal bar scaled to your highest-mileage month.

* **Dedicated Races Tab & Race Summary:**

  * **Filtered & Capped Feeds:** Filter **Upcoming Races** (next 12 months, max 5 with expand) and **Past Results** (last 5 years, max 5 with expand) by distance badge (`All`, `5K`, `10K`, `Half`, `Marathon`, `Other`). Tracks race name, date, start time, distance, location, URL, notes, status, and finish time (`H:MM:SS`, `MM:SS`, or decimal minutes).

  * **Per-Race `📊 Prep` Drawer:** Every upcoming and past race includes a collapsible training summary looking back **4 weeks** (5K), **6 weeks** (10K), **8 weeks** (Half), or **12 weeks** (Marathon). Displays total runs, weekly mileage, longest run (`%` of race distance), average training pace, a chronological row of build squares, and a **hybrid projected pace** (blending overall and fastest-quartile training pace with weekly volume, run frequency, and long-run coverage, plus a `Low / Medium / High` confidence pill and **Projected vs. Actual** comparison on completed races).

  * **Race Summary Card:** Independent `All` / individual-distance filter showing a yearly distance-coded square pictogram and totals for `All`, or **Completed / PR / Avg Time** stats with finish-time progression bars and a **`PR`** badge for individual distances.

* **Google Health Sync (`↻ Health` & Full History Backfill):** Connects directly to the **Google Health API** (`health.googleapis.com/v4`) from the browser using Google Identity Services with isolated OAuth scopes (`include_granted_scopes: false`):

  * Tap **`↻ Health`** in the header to pull running workouts from the last 30 days.

  * Tap **`📥 Import Full Run History from Google Health`** in **Settings** to backfill your entire run archive.

  * Automatically replaces `"planned"` runs on the same date with your completed workout while preserving manual entries and races.

* **Google Calendar Push (`📅`):** Every run and race includes a **`📅`** button that pushes directly to your primary Google Calendar (defaulting to **8:00 AM** local time for runs and untimed races, or using the race's saved start time). Synced items show **`📅✓`** and update in place if edited; if the Calendar API isn't configured on a device, it falls back to opening a pre-filled Google Calendar event link.

* **Gemini AI Assistant (`✨ Plan Runs` & `✨ Find Races`):** Uses Google's Gemini API (`gemini-3.5-flash-lite` with automatic fallback to `gemini-4-hydrogen`):

  * **✨ Plan Runs (Calendar Tab):** Accepts a natural-language prompt (e.g., *"Schedule 4 mi Tue, 5 mi Thu, 10 mi Sat"*) and/or an optional target upcoming race, calibrates durations to your last 90 days of training pace and mileage, and lets you preview and bulk-add planned runs to your calendar (automatically skipping dates with completed runs).

  * **✨ Find Races (Races Tab):** Uses **Google Search Grounding + Structured JSON Output** to find real upcoming races by location, radius, distance, timeframe, and optional preferences, complete with source links and one-tap **`+ Add`**.

* **Cloud Sync, Offline Resilience & JSON Backups:** Saves locally to `localStorage` first and syncs automatically to Firebase Realtime Database across your phone and PC. Includes one-tap **⬇ Export JSON** and **⬆ Import JSON** in **Settings**.

## Project Structure

```
├── index.html             # Main two-tab app shell & cache-busted asset links (?v=18)
├── css/
│   └── styles.css         # Mobile-first styling, distance heatmap, pictograms & themes
├── js/
│   ├── sync.js            # Firebase Realtime DB sync & Settings drawer logic
│   ├── health.js          # Google Health API v4 OAuth & workout sync/backfill
│   ├── gcal.js            # Google Calendar API push/update (8:00 AM default) & fallback
│   ├── ai.js              # Gemini AI ✨ Plan Runs & ✨ Find Races
│   ├── calendar.js        # Month grid, 5-tier scale, day editor, feeds & Monthly Summary
│   ├── races.js           # Distance filters, capped feeds, 📊 Prep drawer & Race Summary
│   └── app.js             # Core state, tab switching, summary strip & JSON I/O
├── manifest.json          # PWA manifest
├── icon-512.png           # High-res PWA icon
├── icon-192.png           # Android/header icon
├── apple-touch-icon.png   # iOS home screen icon
├── favicon-32x32.png      # Browser favicon (32×32)
├── favicon-16x16.png      # Browser favicon (16×16)
└── favicon.ico            # Multi-size favicon
```

## Hosting & Installation

1. **GitHub Pages Hosting:**

   * Keep `index.html`, `css/`, `js/`, `manifest.json`, and the icon files in the root of your GitHub repository (`https://github.com/JoeMathEd/run-tracker`).

   * Enable **Settings > Pages > Deploy from branch (`main` / root)** to publish at `https://joemathed.github.io/run-tracker/`.

   * Bump the query string version tag (e.g., `?v=18` → `?v=19`) in `index.html` after editing CSS/JS files so mobile browsers fetch updates immediately instead of serving cached files.

   * Never hardcode API keys, OAuth Client IDs, Firebase URLs, or sync passcodes into the repository—all credentials are entered via the in-app **Settings** drawer and stored strictly in your browser's `localStorage`.

2. **Android Home Screen Shortcut:**

   * Open `https://joemathed.github.io/run-tracker/` in **Chrome** on your Android phone.

   * Tap the **three-dot menu (⋮) > Add to Home screen / Install app** to install it as a standalone app with the custom geometric runner icon.

## Setting Up Firebase Cloud Sync

Using Firebase's free **Spark Plan** keeps your runs, races, and Google Calendar event links backed up and synchronized in real time between your phone and PC.

1. **Create a Firebase Project & Database:**

   * Go to the [Firebase Console](https://console.firebase.google.com) and create a project (e.g., `run-tracker`).

   * Navigate to **Build > Realtime Database**, click **Create Database**, choose **Start in locked mode**, and click **Enable**.

   * Copy your **Database URL** from the top of the **Data** tab (formatted like `https://your-project-default-rtdb.firebaseio.com`).

2. **Configure Your Private Sync Rule:**

   * Open the **Rules** tab in Realtime Database and replace the default rules with the snippet below, substituting your own private passphrase for `YOUR_SECRET_SYNC_CODE`:

   ```json
   {
     "rules": {
       "users": {
         "YOUR_SECRET_SYNC_CODE": {
           ".read": true,
           ".write": true
         }
       }
     }
   }
   ```

   * Click **Publish**.

3. **Connect Your Devices:**

   * Open **⚙ Settings** in Run Tracker, enter your **Firebase Realtime DB URL** and **Private Sync Passcode**, and tap **Save & Sync Settings**.

   * Repeat on any additional device (phone or PC) to keep logs synced automatically.

## Setting Up Google Health Sync & Google Calendar Push

Both **↻ Health** (reading runs from Google Health) and **`📅`** (pushing runs/races to Google Calendar) share a single **Google Cloud Web OAuth Client ID**.

1. **Enable the APIs:**

   * In [Google Cloud Console](https://console.cloud.google.com), create or select your project.

   * Search for and **Enable** both **Google Health API** (`health.googleapis.com`) and **Google Calendar API**.

2. **Configure Audience (Testing Mode — Personal Use):**

   * Go to **Google Auth Platform > Audience** (or **APIs & Services > OAuth consent screen**).

   * Set User type to **External**, keep Publishing status in **Testing** (no Google verification or security audit required for personal use), and add your Gmail address under **Test users**.

3. **Add Scopes:**

   * Go to **Google Auth Platform > Data Access** (or **Scopes**) and add:

     * `https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly`

     * `https://www.googleapis.com/auth/calendar.events`

4. **Create a Web OAuth Client ID:**

   * Go to **Google Auth Platform > Clients > Create client** and select **Web application**.

   * Under **Authorized JavaScript origins**, add:

     ```
     https://joemathed.github.io
     ```

   * Copy the **Client ID** (ends in `.apps.googleusercontent.com`), paste it into **Settings > Google Health OAuth Client ID**, and tap **Save & Sync Settings**.

## Setting Up Gemini AI (`✨ Plan Runs` & `✨ Find Races`)

1. **Generate an API Key:**

   * Go to [Google AI Studio API Keys](https://aistudio.google.com/apikey), sign in, and click **Create API key**.

2. **Connect in the App:**

   * Open **⚙ Settings**, paste your key into **Gemini API Key**, set your **Default Race Search Location** (e.g., `Boise, ID`), and tap **Save & Sync Settings**.

   * The top-right pill will update to **`⚙ Settings · AI`**.

## Disaster Recovery & Data Portability

* **If Browser Site Data Is Cleared or You Switch Devices:**

  * Your runs and races remain safe in Firebase. Reopen `https://joemathed.github.io/run-tracker/`, open **⚙ Settings**, and re-enter your four local credentials:

    1. **Firebase Realtime DB URL** — from **Firebase Console > Realtime Database > Data**.

    2. **Private Sync Passcode** — from **Firebase Console > Realtime Database > Rules**.

    3. **Google Health OAuth Client ID** — from **Google Cloud Console > Google Auth Platform > Clients**.

    4. **Gemini API Key** — from [Google AI Studio API Keys](https://aistudio.google.com/apikey).

* **Exporting & Importing Data:**

  * Use **Settings > ⬇ Export JSON** at any time to download a complete local backup of `runs` and `races`, or **⬆ Import JSON** to restore or bulk-load data.