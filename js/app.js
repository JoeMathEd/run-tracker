let appState = {
  runs: {},
  races: []
};

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DATA);
    if (raw) {
      const parsed = JSON.parse(raw);
      appState = {
        runs: parsed.runs || {},
        races: Array.isArray(parsed.races)
          ? parsed.races
          : Array.isArray(parsed.halfMarathons)
          ? parsed.halfMarathons
          : []
      };
    }
  } catch (err) {
    console.warn("Could not load local state:", err);
  }
}

function saveLocalState() {
  localStorage.setItem(STORAGE_KEY_DATA, JSON.stringify(appState));
}

function persistAndRender() {
  saveLocalState();
  renderAll();
  pushToCloud();
}

function switchTab(tab) {
  const isCal = tab === "calendar";
  document.getElementById("tabBtnCalendar").classList.toggle("active", isCal);
  document.getElementById("tabBtnRaces").classList.toggle("active", !isCal);
  document.getElementById("calendarTab").classList.toggle("active", isCal);
  document.getElementById("racesTab").classList.toggle("active", !isCal);
  document.body.classList.toggle("mode-calendar", isCal);
  document.body.classList.toggle("mode-races", !isCal);
}

function renderSummaryStrip() {
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  let weekMiles = 0;
  let monthMiles = 0;

  for (const [dateKey, list] of Object.entries(appState.runs)) {
    const d = fromDateKey(dateKey);
    for (const run of list) {
      if (run.status === "planned") continue;
      const mi = Number(run.distance || 0);
      if (d >= weekStart && d <= now) weekMiles += mi;
      if (dateKey.startsWith(monthPrefix)) monthMiles += mi;
    }
  }

  document.getElementById("weekMilesStat").textContent = formatMiles(weekMiles);
  document.getElementById("monthMilesStat").textContent = formatMiles(monthMiles);

  const nextRace = appState.races
    .filter(r => r.status === "planned" && fromDateKey(r.date) >= now)
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  if (nextRace) {
    const days = Math.ceil((fromDateKey(nextRace.date) - now) / 86400000);
    document.getElementById("nextRaceStat").textContent = days === 0 ? "Today!" : `${days}d`;
  } else {
    document.getElementById("nextRaceStat").textContent = "—";
  }
}

function renderAll() {
  renderSummaryStrip();
  renderCalendar();
  renderDayEditor();
  renderRunsFeed();
  if (typeof renderMonthlySummary === "function") {
    renderMonthlySummary();
  }
  renderRaces();
  if (typeof populateAiPlanRaceOptions === "function") {
    populateAiPlanRaceOptions();
  }
}

function exportDataJson() {
  const blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `run-tracker-backup-${toDateKey(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importDataJson(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      appState = {
        runs: parsed.runs || {},
        races: Array.isArray(parsed.races)
          ? parsed.races
          : Array.isArray(parsed.halfMarathons)
          ? parsed.halfMarathons
          : []
      };
      persistAndRender();
      showToast("Data imported");
    } catch (_) {
      showToast("Invalid JSON file");
    }
  };
  reader.readAsText(file);
  event.target.value = "";
}

function toDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fromDateKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatMiles(n) {
  const num = Number(n || 0);
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

function formatNumber(n) {
  const num = Number(n || 0);
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

function formatPace(minPerMile) {
  if (!isFinite(minPerMile) || minPerMile <= 0) return "—";
  const totalSec = Math.round(minPerMile * 60);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")} /mi`;
}

function formatRaceTime(durationMin) {
  const totalSec = Math.round(durationMin * 60);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let toastTimer;
function showToast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

selectedDateKey = toDateKey(new Date());
loadLocalState();
loadSyncSettings();
renderAll();
if (isCloudConfigured()) {
  manualSyncNow();
}
