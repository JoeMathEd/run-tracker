let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth();
let selectedDateKey = "";
let currentRunStatus = "completed";

function changeMonth(delta) {
  calMonth += delta;
  if (calMonth < 0) {
    calMonth = 11;
    calYear -= 1;
  } else if (calMonth > 11) {
    calMonth = 0;
    calYear += 1;
  }
  renderCalendar();
}

function jumpToToday() {
  const now = new Date();
  calYear = now.getFullYear();
  calMonth = now.getMonth();
  selectedDateKey = toDateKey(now);
  resetRunForm();
  renderCalendar();
  renderDayEditor();
}

function selectDate(dateKey) {
  selectedDateKey = dateKey;
  const [y, m] = dateKey.split("-").map(Number);
  if (y !== calYear || m - 1 !== calMonth) {
    calYear = y;
    calMonth = m - 1;
  }
  resetRunForm();
  renderCalendar();
  renderDayEditor();
}

function jumpToRunDate(dateKey) {
  selectDate(dateKey);
  const editor = document.getElementById("dayEditorCard");
  if (editor) {
    editor.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderCalendar() {
  const monthLabel = document.getElementById("calMonthLabel");
  const grid = document.getElementById("calGrid");
  const firstOfMonth = new Date(calYear, calMonth, 1);
  monthLabel.textContent = firstOfMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric"
  });

  const startDay = firstOfMonth.getDay();
  const gridStart = new Date(calYear, calMonth, 1 - startDay);
  const todayKey = toDateKey(new Date());

  const racesByDate = {};
  for (const r of appState.races) {
    racesByDate[r.date] = r;
  }

  let html = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    const key = toDateKey(d);
    const isOther = d.getMonth() !== calMonth;
    const isToday = key === todayKey;
    const isSelected = key === selectedDateKey;
    const race = racesByDate[key];
    const dayRuns = appState.runs[key] || [];
    const run = dayRuns.length > 0 ? dayRuns[0] : null;
    const miles = run ? Number(run.distance || 0) : 0;
    const isPlanned = run && run.status === "planned";

    const classes = ["cal-cell"];
    if (isOther) classes.push("other-month");
    if (isToday) classes.push("today");
    if (isSelected) classes.push("selected");

    if (race) {
      classes.push("has-race");
    } else if (miles > 0) {
      classes.push(isPlanned ? "has-planned-run" : "has-completed-run");
    }

    let badge = "";
    if (race) {
      const lbl = getShortRaceLabel(race);
      badge = `<span class="cal-miles race">${lbl}</span>`;
    } else if (miles > 0) {
      badge = `<span class="cal-miles ${isPlanned ? "planned" : ""}">${formatMiles(miles)}</span>`;
    }

    html += `
      <button type="button" class="${classes.join(" ")}" onclick="selectDate('${key}')">
        <span class="cal-day-num">${d.getDate()}</span>
        ${badge}
      </button>
    `;
  }
  grid.innerHTML = html;
}

function renderDayEditor() {
  const dateObj = fromDateKey(selectedDateKey);
  document.getElementById("selectedDateLabel").textContent = dateObj.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  const dayRuns = appState.runs[selectedDateKey] || [];
  const dayRaces = appState.races.filter(r => r.date === selectedDateKey);
  const totalMi = dayRuns.reduce((s, r) => s + Number(r.distance || 0), 0);
  document.getElementById("selectedDateSummary").textContent =
    totalMi > 0 ? `${formatMiles(totalMi)} mi logged` : "";

  const list = document.getElementById("dayEntriesList");
  const items = [];

  for (const race of dayRaces) {
    const badge = renderRaceBadge(race.category);
    const timeStr = race.resultMin ? formatRaceTime(race.resultMin) : (race.startTime || "Upcoming");
    const paceStr = race.resultMin && race.distance ? ` · ${formatPace(race.resultMin / race.distance)}` : "";
    items.push(`
      <div class="entry-item race-item">
        <div>
          <div class="entry-main">${badge}${escapeHtml(race.name)}</div>
          <div class="entry-sub">${formatMiles(race.distance)} mi · ${timeStr}${paceStr}</div>
        </div>
        <div class="entry-actions">
          <button type="button" class="icon-btn cal-push-btn ${race.gcalEventId ? "synced" : ""}" onclick="pushRaceToGoogleCalendar('${race.id}', this)" title="${race.gcalEventId ? "Update in Google Calendar" : "Push to Google Calendar"}">${race.gcalEventId ? "📅✓" : "📅"}</button>
          <button type="button" class="icon-btn" onclick="switchTab('races')">View</button>
        </div>
      </div>
    `);
  }

  for (const run of dayRuns) {
    const paceStr = formatPace(run.durationMin / run.distance);
    items.push(`
      <div class="entry-item ${run.status === "planned" ? "planned-item" : "completed-item"}">
        <div>
          <div class="entry-main">${formatMiles(run.distance)} mi · ${formatNumber(run.durationMin)} min</div>
          <div class="entry-sub">${run.status === "planned" ? "Planned" : "Completed"} · ${paceStr}</div>
        </div>
        <div class="entry-actions">
          <button type="button" class="icon-btn cal-push-btn ${run.gcalEventId ? "synced" : ""}" onclick="pushRunToGoogleCalendar('${selectedDateKey}', '${run.id}', this)" title="${run.gcalEventId ? "Update in Google Calendar" : "Push to Google Calendar"}">${run.gcalEventId ? "📅✓" : "📅"}</button>
          <button type="button" class="icon-btn" onclick="editRun('${selectedDateKey}', '${run.id}')">Edit</button>
          <button type="button" class="icon-btn danger" onclick="deleteRun('${selectedDateKey}', '${run.id}')">✕</button>
        </div>
      </div>
    `);
  }

  list.innerHTML = items.length
    ? items.join("")
    : `<div class="empty-state">No run logged for this day yet.</div>`;
}

function renderRunsFeed() {
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const nextWeek = new Date(now);
  nextWeek.setDate(now.getDate() + 7);

  const ninetyDaysAgo = new Date(now);
  ninetyDaysAgo.setDate(now.getDate() - 90);

  const upcoming = [];
  const recent = [];

  for (const [dateKey, list] of Object.entries(appState.runs)) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const d = fromDateKey(dateKey);
    for (const run of list) {
      const item = { ...run, date: dateKey, dateObj: d };
      const isFutureWithinWeek = d > now && d <= nextWeek;
      const isTodayPlanned = d.getTime() === now.getTime() && run.status === "planned";

      if (isFutureWithinWeek || isTodayPlanned) {
        upcoming.push(item);
      } else if (d <= now && d >= ninetyDaysAgo && run.status !== "planned") {
        recent.push(item);
      }
    }
  }

  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  recent.sort((a, b) => b.date.localeCompare(a.date));

  const formatShortDate = (d) =>
    d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

  const renderRow = (r, isPlanned) => {
    const pace = formatPace(r.durationMin / r.distance);
    return `
      <div class="run-row-item ${isPlanned ? "is-planned" : "is-completed"}">
        <button type="button" class="run-row-main" onclick="jumpToRunDate('${r.date}')">
          <div class="run-row-left">
            <span class="run-row-date">${formatShortDate(r.dateObj)}</span>
            <span class="run-row-dist">${formatMiles(r.distance)} mi</span>
          </div>
          <div class="run-row-right">
            <span class="run-row-dur">${formatNumber(r.durationMin)}m</span>
            <span class="run-row-pace">${pace}</span>
          </div>
        </button>
        <button type="button" class="icon-btn cal-push-btn ${r.gcalEventId ? "synced" : ""}" onclick="pushRunToGoogleCalendar('${r.date}', '${r.id}', this)" title="${r.gcalEventId ? "Update in Google Calendar" : "Push to Google Calendar"}">${r.gcalEventId ? "📅✓" : "📅"}</button>
      </div>
    `;
  };

  const upcomingEl = document.getElementById("upcomingRunsList");
  upcomingEl.innerHTML = upcoming.length
    ? upcoming.map(r => renderRow(r, true)).join("")
    : `<div class="empty-state">No upcoming runs scheduled in the next 7 days.</div>`;

  const recentEl = document.getElementById("recentRunsList");
  const recentSub = document.getElementById("recentRunsSubtitle");
  if (recentSub) {
    recentSub.textContent = recent.length
      ? `${recent.length} run${recent.length === 1 ? "" : "s"} · Last 90 days`
      : "Last 90 days";
  }
  recentEl.innerHTML = recent.length
    ? recent.map(r => renderRow(r, false)).join("")
    : `<div class="empty-state">No completed runs in the last 90 days.</div>`;
}

function setRunStatus(status) {
  currentRunStatus = status;
  document.getElementById("statusCompletedBtn").classList.toggle("active", status === "completed");
  document.getElementById("statusPlannedBtn").classList.toggle("active", status === "planned");
}

function setRunPreset(miles) {
  document.getElementById("runDistanceInput").value = miles;
  updateLivePace();
}

function updateLivePace() {
  const dist = parseFloat(document.getElementById("runDistanceInput").value);
  const dur = parseFloat(document.getElementById("runDurationInput").value);
  const pill = document.getElementById("livePacePill");
  if (dist > 0 && dur > 0) {
    pill.textContent = `Pace: ${formatPace(dur / dist)}`;
  } else {
    pill.textContent = "Pace: —";
  }
}

function resetRunForm() {
  document.getElementById("editingRunId").value = "";
  document.getElementById("runDistanceInput").value = "";
  document.getElementById("runDurationInput").value = "";
  document.getElementById("saveRunBtn").textContent = "Save Run";
  document.getElementById("cancelRunEditBtn").style.display = "none";

  const todayKey = toDateKey(new Date());
  setRunStatus(selectedDateKey > todayKey ? "planned" : "completed");
  updateLivePace();
}

function editRun(dateKey, runId) {
  const run = (appState.runs[dateKey] || []).find(r => r.id === runId);
  if (!run) return;
  document.getElementById("editingRunId").value = run.id;
  document.getElementById("runDistanceInput").value = run.distance;
  document.getElementById("runDurationInput").value = run.durationMin;
  setRunStatus(run.status || "completed");
  document.getElementById("saveRunBtn").textContent = "Update Run";
  document.getElementById("cancelRunEditBtn").style.display = "inline-block";
  updateLivePace();
}

function saveRun(event) {
  event.preventDefault();
  const distance = parseFloat(document.getElementById("runDistanceInput").value);
  const durationMin = parseFloat(document.getElementById("runDurationInput").value);
  const editingId = document.getElementById("editingRunId").value;

  if (!(distance > 0) || !(durationMin > 0)) {
    showToast("Enter valid distance and duration");
    return;
  }

  // Enforce 0 or 1 run per day cleanly while keeping array storage for sync compatibility
  const existingRun = (appState.runs[selectedDateKey] || [])[0];
  const record = {
    id: editingId || `r_${Date.now()}`,
    date: selectedDateKey,
    distance,
    durationMin,
    status: currentRunStatus,
    ...(existingRun && existingRun.gcalEventId ? { gcalEventId: existingRun.gcalEventId } : {})
  };

  appState.runs[selectedDateKey] = [record];
  showToast(editingId ? "Run updated" : "Run saved");

  persistAndRender();
  resetRunForm();
}

function deleteRun(dateKey, runId) {
  const list = appState.runs[dateKey] || [];
  appState.runs[dateKey] = list.filter(r => r.id !== runId);
  if (appState.runs[dateKey].length === 0) {
    delete appState.runs[dateKey];
  }
  persistAndRender();
  showToast("Run deleted");
}
