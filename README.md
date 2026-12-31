# Run Tracker

A lightweight, mobile-first web app for logging past and future runs and tracking races (5K, 10K, Half Marathon, Marathon, Other). Built with vanilla HTML/CSS/JavaScript and designed for GitHub Pages with optional Firebase Realtime Database sync.

## Features

* **Calendar Tab:** Month grid showing completed runs, planned future runs, and race days at a glance. Tap any date to add, edit, or delete runs (date, distance in miles, duration in minutes, live calculated pace).
* **Races Tab:** Filterable by distance badge (`5K`, `10K`, `Half Marathon`, `Marathon`, `Other`). Tracks race name, date, start time, distance, location, notes, race URL, and finish time result (accepts `H:MM:SS`, `MM:SS`, or decimal minutes).
* **Cloud Sync & Backups:** Saves locally to `localStorage` first and optionally syncs in real time to Firebase Realtime Database. Includes one-tap **Export JSON** / **Import JSON** in **Settings**.

## Hosting on GitHub Pages

1. Extract these files into your `JoeMathEd/run-tracker` repository root.
2. Enable **Settings > Pages > Deploy from branch (`main` / root)**.
3. Your live app will be available at `https://joemathed.github.io/run-tracker/`.
