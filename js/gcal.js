const GCAL_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const GCAL_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const DEFAULT_START_HOUR = 8; // 8:00 AM local time

let gcalAccessToken = "";
let gcalTokenExpiresAt = 0;

function requestGoogleCalendarToken() {
  return new Promise((resolve, reject) => {
    const clientId = (syncSettings.googleClientId || "").trim();
    if (!clientId) {
      reject(new Error("NO_CLIENT_ID"));
      return;
    }

    if (gcalAccessToken && Date.now() < gcalTokenExpiresAt - 60000) {
      resolve(gcalAccessToken);
      return;
    }

    if (!window.google || !google.accounts || !google.accounts.oauth2) {
      reject(new Error("GIS_NOT_READY"));
      return;
    }

    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GCAL_SCOPE,
      include_granted_scopes: false,
      callback: (resp) => {
        if (resp.error) {
          reject(new Error(resp.error_description || resp.error));
          return;
        }
        gcalAccessToken = resp.access_token;
        const expiresInSec = Number(resp.expires_in || 3600);
        gcalTokenExpiresAt = Date.now() + expiresInSec * 1000;
        resolve(gcalAccessToken);
      },
      error_callback: (err) => {
        reject(new Error(err?.message || "Google sign-in popup was closed or blocked."));
      }
    });

    tokenClient.requestAccessToken({ prompt: "", include_granted_scopes: false });
  });
}

function formatLocalDateTimeISO(dateObj) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}:${pad(dateObj.getSeconds())}`;
}

function buildTimedWindow(dateKey, startTimeStr, durationMinutes) {
  let hh = DEFAULT_START_HOUR;
  let mm = 0;
  if (startTimeStr && /^\d{2}:\d{2}$/.test(startTimeStr)) {
    [hh, mm] = startTimeStr.split(":").map(Number);
  }

  const startDt = fromDateKey(dateKey);
  startDt.setHours(hh, mm, 0, 0);

  const safeMin = Math.max(15, Math.ceil(Number(durationMinutes) || 30));
  const endDt = new Date(startDt.getTime() + safeMin * 60000);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Boise";

  return {
    start: { dateTime: formatLocalDateTimeISO(startDt), timeZone: tz },
    end: { dateTime: formatLocalDateTimeISO(endDt), timeZone: tz }
  };
}

function buildRunCalendarEvent(dateKey, run) {
  const distStr = formatMiles(run.distance);
  const durStr = formatNumber(run.durationMin);
  const paceStr = formatPace(run.durationMin / run.distance);
  const isPlanned = run.status === "planned";

  const summary = isPlanned
    ? `🏃 Planned Run: ${distStr} mi (${durStr} min)`
    : `🏃 Run: ${distStr} mi (${durStr} min)`;

  const description = [
    `Distance: ${distStr} mi`,
    `Duration: ${durStr} min`,
    `Pace: ${paceStr}`,
    `Status: ${isPlanned ? "Planned" : "Completed"}`,
    `Synced from Run Tracker`
  ].join("\n");

  const { start, end } = buildTimedWindow(dateKey, "", run.durationMin);

  return {
    summary,
    description,
    start,
    end
  };
}

function buildRaceCalendarEvent(race) {
  const distStr = formatMiles(race.distance);
  const meta = RACE_DEFAULTS[race.category] || RACE_DEFAULTS.other;
  const summary = `🏁 ${race.name} (${distStr} mi)`;

  const lines = [
    `Race: ${race.name}`,
    `Distance: ${distStr} mi (${meta.label})`,
    `Status: ${race.status === "completed" ? "Completed" : "Upcoming"}`
  ];
  if (race.resultMin) {
    lines.push(`Finish Time: ${formatRaceTime(race.resultMin)} (${formatPace(race.resultMin / race.distance)})`);
  }
  if (race.notes) lines.push(`Notes: ${race.notes}`);
  if (race.url) lines.push(`URL: ${race.url}`);
  lines.push("Synced from Run Tracker");

  const estMinutes = race.resultMin
    ? Math.max(30, Math.ceil(race.resultMin))
    : Math.max(45, Math.round((Number(race.distance) || 13.1) * 11));

  const { start, end } = buildTimedWindow(race.date, race.startTime, estMinutes);

  return {
    summary,
    location: race.location || "",
    description: lines.join("\n"),
    start,
    end
  };
}

function buildGoogleCalendarTemplateUrl(eventObj) {
  const params = new URLSearchParams();
  params.set("action", "TEMPLATE");
  params.set("text", eventObj.summary || "Run");
  if (eventObj.description) params.set("details", eventObj.description);
  if (eventObj.location) params.set("location", eventObj.location);

  if (eventObj.start?.date && eventObj.end?.date) {
    const s = eventObj.start.date.replace(/-/g, "");
    const e = eventObj.end.date.replace(/-/g, "");
    params.set("dates", `${s}/${e}`);
  } else if (eventObj.start?.dateTime && eventObj.end?.dateTime) {
    const fmt = (iso) => iso.replace(/[-:]/g, "");
    params.set("dates", `${fmt(eventObj.start.dateTime)}/${fmt(eventObj.end.dateTime)}`);
    if (eventObj.start.timeZone) params.set("ctz", eventObj.start.timeZone);
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

async function upsertGoogleCalendarEvent(accessToken, eventObj, existingEventId) {
  if (existingEventId) {
    // Use PUT so previously all-day events cleanly convert to timed (8:00 AM) events
    const putRes = await fetch(`${GCAL_EVENTS_URL}/${encodeURIComponent(existingEventId)}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(eventObj)
    });

    if (putRes.ok) {
      const data = await putRes.json();
      return { id: data.id, action: "updated" };
    }
    if (putRes.status === 401) {
      gcalAccessToken = "";
      gcalTokenExpiresAt = 0;
      throw new Error("AUTH_EXPIRED");
    }
    // If deleted in Google Calendar (404/410), fall through and create a new event
    if (putRes.status !== 404 && putRes.status !== 410) {
      const errText = await putRes.text().catch(() => "");
      throw new Error(`GCAL_API_${putRes.status}: ${errText.slice(0, 120)}`);
    }
  }

  const postRes = await fetch(GCAL_EVENTS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(eventObj)
  });

  if (postRes.status === 401) {
    gcalAccessToken = "";
    gcalTokenExpiresAt = 0;
    throw new Error("AUTH_EXPIRED");
  }
  if (!postRes.ok) {
    const errText = await postRes.text().catch(() => "");
    throw new Error(`GCAL_API_${postRes.status}: ${errText.slice(0, 120)}`);
  }

  const data = await postRes.json();
  return { id: data.id, action: "created" };
}

async function pushEventWithFallback(eventObj, existingEventId, btnEl) {
  if (btnEl) btnEl.classList.add("is-pushing");
  try {
    const token = await requestGoogleCalendarToken();
    const result = await upsertGoogleCalendarEvent(token, eventObj, existingEventId);
    return result;
  } catch (err) {
    console.warn("Google Calendar API push failed, falling back to template link:", err);
    const msg = String(err?.message || "");
    if (msg === "AUTH_EXPIRED") {
      showToast("Session expired — tap 📅 again to sign in");
      return null;
    }
    const url = buildGoogleCalendarTemplateUrl(eventObj);
    window.open(url, "_blank", "noopener");
    if (msg === "NO_CLIENT_ID") {
      showToast("Opened in Google Calendar (add Client ID in Settings for 1-tap push)");
    } else if (msg.startsWith("GCAL_API_403")) {
      showToast("Enable Google Calendar API in Cloud Console for 1-tap push (opened link)");
    } else {
      showToast("Opened pre-filled event in Google Calendar");
    }
    return null;
  } finally {
    if (btnEl) btnEl.classList.remove("is-pushing");
  }
}

async function pushRunToGoogleCalendar(dateKey, runId, btnEl) {
  const list = appState.runs[dateKey] || [];
  const run = list.find(r => r.id === runId) || list[0];
  if (!run) return;

  const eventObj = buildRunCalendarEvent(dateKey, run);
  const result = await pushEventWithFallback(eventObj, run.gcalEventId, btnEl);
  if (result && result.id) {
    run.gcalEventId = result.id;
    persistAndRender();
    showToast(result.action === "updated" ? "Updated run in Google Calendar" : "Added run to Google Calendar");
  }
}

async function pushRaceToGoogleCalendar(raceId, btnEl) {
  const race = (appState.races || []).find(r => r.id === raceId);
  if (!race) return;

  const eventObj = buildRaceCalendarEvent(race);
  const result = await pushEventWithFallback(eventObj, race.gcalEventId, btnEl);
  if (result && result.id) {
    race.gcalEventId = result.id;
    persistAndRender();
    showToast(result.action === "updated" ? "Updated race in Google Calendar" : "Added race to Google Calendar");
  }
}
