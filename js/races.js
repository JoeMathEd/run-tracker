let currentRaceStatus = "completed";
let currentRaceFilter = "all";

const RACE_DEFAULTS = {
  "5k": { label: "5K", short: "5K", miles: 3.1, badgeClass: "badge-5k" },
  "10k": { label: "10K", short: "10K", miles: 6.2, badgeClass: "badge-10k" },
  "half": { label: "Half Marathon", short: "13.1", miles: 13.1, badgeClass: "badge-half" },
  "marathon": { label: "Marathon", short: "26.2", miles: 26.2, badgeClass: "badge-marathon" },
  "other": { label: "Other", short: "RACE", miles: "", badgeClass: "badge-other" }
};

function getShortRaceLabel(race) {
  const meta = RACE_DEFAULTS[race.category] || RACE_DEFAULTS.other;
  return race.category === "other" && race.distance ? `${formatMiles(race.distance)}` : meta.short;
}

function renderRaceBadge(category) {
  const meta = RACE_DEFAULTS[category] || RACE_DEFAULTS.other;
  return `<span class="race-badge ${meta.badgeClass}">${meta.label}</span>`;
}

function setRaceFilter(filter) {
  currentRaceFilter = filter;
  document.querySelectorAll("#raceFilterRow .filter-chip").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.filter === filter);
  });
  renderRaces();
}

function handleRaceCategoryChange() {
  const cat = document.getElementById("raceCategoryInput").value;
  const distInput = document.getElementById("raceDistanceInput");
  if (RACE_DEFAULTS[cat] && RACE_DEFAULTS[cat].miles !== "") {
    distInput.value = RACE_DEFAULTS[cat].miles;
  }
}

function toggleRaceForm(forceShow) {
  const form = document.getElementById("raceForm");
  const isVisible = form.style.display !== "none";
  const show = typeof forceShow === "boolean" ? forceShow : !isVisible;
  form.style.display = show ? "block" : "none";
  if (!show) resetRaceForm();
}

function setRaceStatus(status) {
  currentRaceStatus = status;
  document.getElementById("raceStatusCompletedBtn").classList.toggle("active", status === "completed");
  document.getElementById("raceStatusPlannedBtn").classList.toggle("active", status === "planned");
}

function resetRaceForm() {
  document.getElementById("editingRaceId").value = "";
  document.getElementById("raceNameInput").value = "";
  document.getElementById("raceDateInput").value = "";
  document.getElementById("raceStartTimeInput").value = "";
  document.getElementById("raceCategoryInput").value = "half";
  document.getElementById("raceDistanceInput").value = "13.1";
  document.getElementById("raceLocationInput").value = "";
  document.getElementById("raceUrlInput").value = "";
  document.getElementById("raceResultInput").value = "";
  document.getElementById("raceNotesInput").value = "";
  document.getElementById("saveRaceBtn").textContent = "Save Race";
  setRaceStatus("completed");
}

function editRace(raceId) {
  const race = appState.races.find(r => r.id === raceId);
  if (!race) return;
  document.getElementById("editingRaceId").value = race.id;
  document.getElementById("raceNameInput").value = race.name || "";
  document.getElementById("raceDateInput").value = race.date || "";
  document.getElementById("raceStartTimeInput").value = race.startTime || "";
  document.getElementById("raceCategoryInput").value = race.category || "half";
  document.getElementById("raceDistanceInput").value = race.distance || "";
  document.getElementById("raceLocationInput").value = race.location || "";
  document.getElementById("raceUrlInput").value = race.url || "";
  document.getElementById("raceResultInput").value = race.resultRaw || (race.resultMin ? formatRaceTime(race.resultMin) : "");
  document.getElementById("raceNotesInput").value = race.notes || "";
  setRaceStatus(race.status || "completed");
  document.getElementById("saveRaceBtn").textContent = "Update Race";
  toggleRaceForm(true);
}

function parseTimeToMinutes(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (trimmed.includes(":")) {
    const parts = trimmed.split(":").map(Number);
    if (parts.some(isNaN)) return null;
    if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / 60;
    if (parts.length === 2) return parts[0] + parts[1] / 60;
  }
  const num = parseFloat(trimmed);
  return isFinite(num) && num > 0 ? num : null;
}

function saveRace(event) {
  event.preventDefault();
  const id = document.getElementById("editingRaceId").value;
  const name = document.getElementById("raceNameInput").value.trim();
  const date = document.getElementById("raceDateInput").value;
  const startTime = document.getElementById("raceStartTimeInput").value;
  const category = document.getElementById("raceCategoryInput").value;
  const distance = parseFloat(document.getElementById("raceDistanceInput").value);
  const location = document.getElementById("raceLocationInput").value.trim();
  const url = document.getElementById("raceUrlInput").value.trim();
  const resultRaw = document.getElementById("raceResultInput").value.trim();
  const resultMin = parseTimeToMinutes(resultRaw);
  const notes = document.getElementById("raceNotesInput").value.trim();

  if (!name || !date || !(distance > 0)) {
    showToast("Race name, date, and distance are required");
    return;
  }

  const existingRace = id ? appState.races.find(r => r.id === id) : null;
  const record = {
    id: id || `race_${Date.now()}`,
    name,
    date,
    startTime,
    category,
    distance,
    location,
    url,
    resultRaw: resultRaw || "",
    resultMin,
    status: resultMin && currentRaceStatus === "planned" ? "completed" : currentRaceStatus,
    notes,
    ...(existingRace && existingRace.gcalEventId ? { gcalEventId: existingRace.gcalEventId } : {})
  };

  if (id) {
    const idx = appState.races.findIndex(r => r.id === id);
    if (idx !== -1) appState.races[idx] = record;
    showToast("Race updated");
  } else {
    appState.races.push(record);
    showToast("Race saved");
  }

  toggleRaceForm(false);
  persistAndRender();
}

function deleteRace(raceId) {
  appState.races = appState.races.filter(r => r.id !== raceId);
  persistAndRender();
  showToast("Race deleted");
}

function renderRaces() {
  const allCompleted = appState.races.filter(r => r.status === "completed");
  const hmTimed = allCompleted.filter(r => r.category === "half" && r.resultMin > 0);

  document.getElementById("raceCountStat").textContent = allCompleted.length;
  if (hmTimed.length > 0) {
    const best = Math.min(...hmTimed.map(r => r.resultMin));
    const avg = hmTimed.reduce((s, r) => s + r.resultMin, 0) / hmTimed.length;
    document.getElementById("hmPrStat").textContent = formatRaceTime(best);
    document.getElementById("hmAvgStat").textContent = formatRaceTime(avg);
  } else {
    document.getElementById("hmPrStat").textContent = "—";
    document.getElementById("hmAvgStat").textContent = "—";
  }

  const filtered = currentRaceFilter === "all"
    ? appState.races
    : appState.races.filter(r => r.category === currentRaceFilter);

  const completed = filtered
    .filter(r => r.status === "completed")
    .sort((a, b) => b.date.localeCompare(a.date));

  const upcoming = filtered
    .filter(r => r.status === "planned")
    .sort((a, b) => a.date.localeCompare(b.date));

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const upcomingEl = document.getElementById("upcomingRacesList");
  upcomingEl.innerHTML = upcoming.length
    ? upcoming.map(r => {
        const diffDays = Math.ceil((fromDateKey(r.date) - today) / 86400000);
        const countdown = diffDays > 0 ? `${diffDays}d away` : diffDays === 0 ? "Today!" : "Past due";
        const details = [
          `${r.date}${r.startTime ? " @ " + r.startTime : ""}`,
          `${formatMiles(r.distance)} mi`,
          countdown,
          r.location ? escapeHtml(r.location) : "",
          r.notes ? escapeHtml(r.notes) : ""
        ].filter(Boolean).join(" · ");
        const linkHtml = r.url
          ? ` · <a class="race-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">Link ↗</a>`
          : "";
        return `
          <div class="entry-item race-item planned-item">
            <div>
              <div class="entry-main">${renderRaceBadge(r.category)}${escapeHtml(r.name)}</div>
              <div class="entry-sub">${details}${linkHtml}</div>
            </div>
            <div class="entry-actions">
              <button type="button" class="icon-btn cal-push-btn ${r.gcalEventId ? "synced" : ""}" onclick="pushRaceToGoogleCalendar('${r.id}', this)" title="${r.gcalEventId ? "Update in Google Calendar" : "Push to Google Calendar"}">${r.gcalEventId ? "📅✓" : "📅"}</button>
              <button type="button" class="icon-btn" onclick="editRace('${r.id}')">Edit</button>
              <button type="button" class="icon-btn danger" onclick="deleteRace('${r.id}')">✕</button>
            </div>
          </div>
        `;
      }).join("")
    : `<div class="empty-state">No upcoming races match this filter.</div>`;

  const pastEl = document.getElementById("pastRacesList");
  pastEl.innerHTML = completed.length
    ? completed.map(r => {
        const timeStr = r.resultMin ? formatRaceTime(r.resultMin) : "No result";
        const paceStr = r.resultMin && r.distance ? formatPace(r.resultMin / r.distance) : "";
        const details = [
          r.date,
          `${formatMiles(r.distance)} mi`,
          timeStr,
          paceStr,
          r.location ? escapeHtml(r.location) : "",
          r.notes ? escapeHtml(r.notes) : ""
        ].filter(Boolean).join(" · ");
        const linkHtml = r.url
          ? ` · <a class="race-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">Link ↗</a>`
          : "";
        return `
          <div class="entry-item race-item">
            <div>
              <div class="entry-main">${renderRaceBadge(r.category)}${escapeHtml(r.name)}</div>
              <div class="entry-sub">${details}${linkHtml}</div>
            </div>
            <div class="entry-actions">
              <button type="button" class="icon-btn cal-push-btn ${r.gcalEventId ? "synced" : ""}" onclick="pushRaceToGoogleCalendar('${r.id}', this)" title="${r.gcalEventId ? "Update in Google Calendar" : "Push to Google Calendar"}">${r.gcalEventId ? "📅✓" : "📅"}</button>
              <button type="button" class="icon-btn" onclick="editRace('${r.id}')">Edit</button>
              <button type="button" class="icon-btn danger" onclick="deleteRace('${r.id}')">✕</button>
            </div>
          </div>
        `;
      }).join("")
    : `<div class="empty-state">No completed races match this filter.</div>`;
}
