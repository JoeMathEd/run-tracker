const GOOGLE_HEALTH_SCOPE = "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly";
const GOOGLE_HEALTH_EXERCISES_URL = "https://health.googleapis.com/v4/users/me/dataTypes/exercise/dataPoints";
const MM_PER_MILE = 1609344;

let healthAccessToken = "";
let healthTokenExpiresAt = 0;
let healthSyncInProgress = false;

function requestGoogleHealthToken() {
  return new Promise((resolve, reject) => {
    const clientId = (syncSettings.googleClientId || "").trim();
    if (!clientId) {
      reject(new Error("NO_CLIENT_ID"));
      return;
    }

    // Reuse cached session token if still valid (with 60s buffer)
    if (healthAccessToken && Date.now() < healthTokenExpiresAt - 60000) {
      resolve(healthAccessToken);
      return;
    }

    if (!window.google || !google.accounts || !google.accounts.oauth2) {
      reject(new Error("Google Identity Services script has not loaded yet. Try again in a moment."));
      return;
    }

    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_HEALTH_SCOPE,
      include_granted_scopes: false,
      callback: (resp) => {
        if (resp.error) {
          reject(new Error(resp.error_description || resp.error));
          return;
        }
        healthAccessToken = resp.access_token;
        const expiresInSec = Number(resp.expires_in || 3600);
        healthTokenExpiresAt = Date.now() + expiresInSec * 1000;
        resolve(healthAccessToken);
      },
      error_callback: (err) => {
        reject(new Error(err?.message || "Google sign-in popup was closed or blocked."));
      }
    });

    tokenClient.requestAccessToken({ prompt: "", include_granted_scopes: false });
  });
}

function isRunningExercise(exercise) {
  const type = String(exercise?.exerciseType || "").toUpperCase();
  if (!type) return false;
  if (type === "TREADMILL_WALK") return false;
  return type.includes("RUN") || type === "TREADMILL" || type === "JOGGING";
}

function extractExerciseDateKey(interval) {
  if (!interval) return "";
  const civil = interval.civilStartTime;
  if (typeof civil === "string" && civil.length >= 10) {
    return civil.slice(0, 10);
  }
  if (civil && typeof civil === "object" && civil.year && civil.month && civil.day) {
    return `${civil.year}-${String(civil.month).padStart(2, "0")}-${String(civil.day).padStart(2, "0")}`;
  }
  if (interval.startTime) {
    const d = new Date(interval.startTime);
    if (!isNaN(d.getTime())) return toDateKey(d);
  }
  return "";
}

function parseActiveDurationMinutes(exercise) {
  const raw = exercise?.activeDuration;
  if (typeof raw === "string" && raw.endsWith("s")) {
    const sec = parseFloat(raw.slice(0, -1));
    if (isFinite(sec) && sec > 0) return sec / 60;
  }
  const start = exercise?.interval?.startTime;
  const end = exercise?.interval?.endTime;
  if (start && end) {
    const diffMs = new Date(end) - new Date(start);
    if (isFinite(diffMs) && diffMs > 0) return diffMs / 60000;
  }
  return 0;
}

function setHealthButtonsBusy(busy, label) {
  const btn = document.getElementById("healthSyncBtn");
  const backfillBtn = document.getElementById("healthBackfillBtn");
  if (btn) {
    btn.classList.toggle("is-syncing", busy);
    btn.textContent = busy ? (label || "↻ Syncing...") : "↻ Health";
  }
  if (backfillBtn) {
    backfillBtn.disabled = busy;
    backfillBtn.textContent = busy
      ? (label || "Importing from Google Health...")
      : "📥 Import Full Run History from Google Health";
  }
}

async function fetchGoogleHealthRuns(accessToken, mode) {
  const paramsBase = new URLSearchParams();
  paramsBase.set("pageSize", "25");

  if (mode === "recent") {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    const cutoffStr = toDateKey(cutoff);
    paramsBase.set("filter", `exercise.interval.civil_start_time >= "${cutoffStr}"`);
  }

  let pageToken = "";
  let totalScanned = 0;
  const bestRunByDate = {};

  while (true) {
    const params = new URLSearchParams(paramsBase);
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(`${GOOGLE_HEALTH_EXERCISES_URL}?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    if (res.status === 401) {
      healthAccessToken = "";
      healthTokenExpiresAt = 0;
      throw new Error("Session expired. Tap Sync Health again to sign in.");
    }
    if (res.status === 403) {
      healthAccessToken = "";
      healthTokenExpiresAt = 0;
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Google Health API error (${res.status}): ${errText.slice(0, 140)}`);
    }

    const data = await res.json();
    const points = Array.isArray(data.dataPoints) ? data.dataPoints : [];
    totalScanned += points.length;

    if (mode === "full") {
      setHealthButtonsBusy(true, `Scanning... (${totalScanned})`);
    }

    for (const dp of points) {
      const ex = dp.exercise;
      if (!ex || !isRunningExercise(ex)) continue;

      const dateKey = extractExerciseDateKey(ex.interval);
      const distMm = Number(ex.metricsSummary?.distanceMillimeters || 0);
      const durationMin = parseActiveDurationMinutes(ex);

      if (!dateKey || !(distMm > 0) || !(durationMin > 0)) continue;

      const distanceMi = Math.round((distMm / MM_PER_MILE) * 100) / 100;
      const roundedMin = Math.round(durationMin * 10) / 10;

      // Enforce 0 or 1 run per day: keep the longest run if multiple exist on one date
      const existing = bestRunByDate[dateKey];
      if (!existing || distanceMi > existing.distance) {
        bestRunByDate[dateKey] = {
          id: `gh_${dateKey}`,
          date: dateKey,
          distance: distanceMi,
          durationMin: roundedMin,
          status: "completed",
          source: "google_health",
          googleHealthId: dp.name || ""
        };
      }
    }

    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return bestRunByDate;
}

async function syncGoogleHealth(mode = "recent") {
  if (healthSyncInProgress) return;

  if (!syncSettings.googleClientId) {
    const drawer = document.getElementById("settingsDrawer");
    if (drawer && !drawer.classList.contains("open")) {
      toggleSettingsDrawer();
    }
    showToast("Paste your Google Health OAuth Client ID in Settings first");
    return;
  }

  healthSyncInProgress = true;
  setHealthButtonsBusy(true, mode === "full" ? "Authorizing..." : "↻ Syncing...");

  try {
    const token = await requestGoogleHealthToken();
    setHealthButtonsBusy(true, mode === "full" ? "Fetching history..." : "↻ Fetching...");

    const fetchedByDate = await fetchGoogleHealthRuns(token, mode);
    const dates = Object.keys(fetchedByDate);

    let added = 0;
    let updated = 0;
    let skipped = 0;

    for (const dateKey of dates) {
      const incoming = fetchedByDate[dateKey];
      const existingList = appState.runs[dateKey] || [];
      const existing = existingList[0];

      if (!existing) {
        appState.runs[dateKey] = [incoming];
        added += 1;
      } else if (existing.status === "planned") {
        // Automatically replace a planned run with the completed Google Health run
        appState.runs[dateKey] = [incoming];
        updated += 1;
      } else if (existing.source === "google_health") {
        // Keep Google Health entries fresh if distance/duration changed
        if (existing.distance !== incoming.distance || existing.durationMin !== incoming.durationMin) {
          appState.runs[dateKey] = [incoming];
          updated += 1;
        } else {
          skipped += 1;
        }
      } else {
        // Preserve manually entered completed runs
        skipped += 1;
      }
    }

    if (added > 0 || updated > 0) {
      persistAndRender();
      showToast(`Google Health: ${added} added, ${updated} updated`);
    } else if (dates.length === 0) {
      showToast(mode === "recent" ? "No runs found in last 30 days" : "No running workouts found");
    } else {
      showToast(`Already up to date (${skipped} synced)`);
    }
  } catch (err) {
    console.warn("Google Health sync failed:", err);
    if (err.message === "NO_CLIENT_ID") {
      showToast("Add Google Health Client ID in Settings");
    } else {
      showToast(err.message || "Google Health sync failed");
    }
  } finally {
    healthSyncInProgress = false;
    setHealthButtonsBusy(false);
  }
}
