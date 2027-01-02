let currentRaceStatus = "completed";
let currentRaceFilter = "all";
let upcomingRacesExpanded = false;
let pastRacesExpanded = false;
let currentRaceSummaryFilter = "all";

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
  upcomingRacesExpanded = false;
  pastRacesExpanded = false;
  document.querySelectorAll("#raceFilterRow .filter-chip").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.filter === filter);
  });
  renderRaces();
}

function toggleUpcomingRacesExpand() {
  upcomingRacesExpanded = !upcomingRacesExpanded;
  renderRaces();
}

function togglePastRacesExpand() {
  pastRacesExpanded = !pastRacesExpanded;
  renderRaces();
}

function setRaceSummaryFilter(filter) {
  currentRaceSummaryFilter = filter;
  document.querySelectorAll("#raceSummaryFilterRow .filter-chip").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.filter === filter);
  });
  renderRaceSummary();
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
  const filtered = currentRaceFilter === "all"
    ? appState.races
    : appState.races.filter(r => r.category === currentRaceFilter);

  const completed = filtered
    .filter(r => r.status === "completed")
    .sort((a, b) => b.date.localeCompare(a.date));

  const upcoming = filtered
    .filter(r => r.status === "planned")
    .sort((a, b) => a.date.localeCompare(b.date));

  // Dynamic top 3-stat strip reacting to the active distance filter
  const statCategory = currentRaceFilter === "all" ? "half" : currentRaceFilter;
  const statMeta = RACE_DEFAULTS[statCategory] || RACE_DEFAULTS.other;
  const statTimed = allCompleted.filter(r => r.category === statCategory && r.resultMin > 0);

  const countLabelEl = document.getElementById("raceCountStatLabel");
  const prLabelEl = document.getElementById("hmPrStatLabel");
  const avgLabelEl = document.getElementById("hmAvgStatLabel");

  document.getElementById("raceCountStat").textContent = currentRaceFilter === "all"
    ? allCompleted.length
    : completed.length;

  if (countLabelEl) {
    countLabelEl.textContent = currentRaceFilter === "all" ? "Completed" : `${statMeta.short} Done`;
  }
  if (prLabelEl) {
    prLabelEl.textContent = statCategory === "half" ? "HM PR (13.1)" : `${statMeta.label} PR`;
  }
  if (avgLabelEl) {
    avgLabelEl.textContent = statCategory === "half" ? "HM Avg" : `${statMeta.label} Avg`;
  }

  if (statTimed.length > 0) {
    const best = Math.min(...statTimed.map(r => r.resultMin));
    const avg = statTimed.reduce((s, r) => s + r.resultMin, 0) / statTimed.length;
    document.getElementById("hmPrStat").textContent = formatRaceTime(best);
    document.getElementById("hmAvgStat").textContent = formatRaceTime(avg);
  } else {
    document.getElementById("hmPrStat").textContent = "—";
    document.getElementById("hmAvgStat").textContent = "—";
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const oneYearAhead = new Date(today);
  oneYearAhead.setFullYear(today.getFullYear() + 1);

  const fiveYearsAgo = new Date(today);
  fiveYearsAgo.setFullYear(today.getFullYear() - 5);

  // Upcoming Races: default within 12 months, capped at 5
  const upcomingWithinYear = upcoming.filter(r => fromDateKey(r.date) <= oneYearAhead);
  const defaultUpcomingPool = upcomingWithinYear.length > 0 ? upcomingWithinYear : upcoming;
  const visibleUpcoming = upcomingRacesExpanded ? upcoming : defaultUpcomingPool.slice(0, 5);
  const hasMoreUpcoming = upcoming.length > visibleUpcoming.length || upcomingRacesExpanded && upcoming.length > Math.min(defaultUpcomingPool.length, 5);

  const upcomingSub = document.getElementById("upcomingRacesSubtitle");
  if (upcomingSub) {
    if (upcoming.length === 0) {
      upcomingSub.textContent = "Next 12 months";
    } else if (!upcomingRacesExpanded && visibleUpcoming.length < upcoming.length) {
      upcomingSub.textContent = `Showing ${visibleUpcoming.length} of ${upcoming.length} · Next 12 mo`;
    } else {
      upcomingSub.textContent = `${upcoming.length} upcoming`;
    }
  }

  const upcomingEl = document.getElementById("upcomingRacesList");
  upcomingEl.innerHTML = visibleUpcoming.length
    ? visibleUpcoming.map(r => {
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

  const upcomingFooter = document.getElementById("upcomingRacesFooter");
  const upcomingExpandBtn = document.getElementById("upcomingRacesExpandBtn");
  if (upcomingFooter && upcomingExpandBtn) {
    if (hasMoreUpcoming) {
      upcomingFooter.style.display = "block";
      upcomingExpandBtn.textContent = upcomingRacesExpanded
        ? "Show next 5"
        : `Show all (${upcoming.length} upcoming)`;
    } else {
      upcomingFooter.style.display = "none";
    }
  }

  // Past Results: default within 5 years, capped at 5 (fallback to latest 5 if all older)
  const pastWithin5Y = completed.filter(r => fromDateKey(r.date) >= fiveYearsAgo);
  const defaultPastPool = pastWithin5Y.length > 0 ? pastWithin5Y : completed;
  const visiblePast = pastRacesExpanded ? completed : defaultPastPool.slice(0, 5);
  const hasMorePast = completed.length > visiblePast.length || (pastRacesExpanded && completed.length > Math.min(defaultPastPool.length, 5));

  const pastSub = document.getElementById("pastRacesSubtitle");
  if (pastSub) {
    if (completed.length === 0) {
      pastSub.textContent = "Last 5 years";
    } else if (!pastRacesExpanded && visiblePast.length < completed.length) {
      pastSub.textContent = `Showing ${visiblePast.length} of ${completed.length} · Last 5 yrs`;
    } else {
      pastSub.textContent = `${completed.length} completed`;
    }
  }

  const pastEl = document.getElementById("pastRacesList");
  pastEl.innerHTML = visiblePast.length
    ? visiblePast.map(r => {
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

  const pastFooter = document.getElementById("pastRacesFooter");
  const pastExpandBtn = document.getElementById("pastRacesExpandBtn");
  if (pastFooter && pastExpandBtn) {
    if (hasMorePast) {
      pastFooter.style.display = "block";
      pastExpandBtn.textContent = pastRacesExpanded
        ? "Show recent 5"
        : `Show all (${completed.length} past)`;
    } else {
      pastFooter.style.display = "none";
    }
  }

  renderRaceSummary();
}

function renderRaceSummary() {
  const statsEl = document.getElementById("raceSummaryStats");
  const contentEl = document.getElementById("raceSummaryContent");
  const subtitleEl = document.getElementById("raceSummarySubtitle");
  if (!statsEl || !contentEl) return;

  const allCompleted = (appState.races || []).filter(r => r.status === "completed");

  if (currentRaceSummaryFilter === "all") {
    const totalRaces = allCompleted.length;
    const totalMiles = allCompleted.reduce((s, r) => s + Number(r.distance || 0), 0);

    const byYear = {};
    for (const r of allCompleted) {
      if (!r.date || !/^\d{4}/.test(r.date)) continue;
      const yr = r.date.slice(0, 4);
      if (!byYear[yr]) byYear[yr] = { year: yr, races: [], miles: 0 };
      byYear[yr].races.push(r);
      byYear[yr].miles += Number(r.distance || 0);
    }

    const years = Object.values(byYear).sort((a, b) => b.year.localeCompare(a.year));

    if (subtitleEl) {
      subtitleEl.textContent = years.length
        ? `${years.length} active year${years.length === 1 ? "" : "s"} · Sorted by distance`
        : "Completed races by year";
    }

    statsEl.innerHTML = `
      <div class="summary-stat stat-race">
        <span class="stat-value">${totalRaces}</span>
        <span class="stat-label">Total Races</span>
      </div>
      <div class="summary-stat stat-race">
        <span class="stat-value">${formatMiles(totalMiles)}</span>
        <span class="stat-label">Race Miles</span>
      </div>
      <div class="summary-stat stat-race">
        <span class="stat-value">${years.length}</span>
        <span class="stat-label">Active Years</span>
      </div>
    `;

    if (years.length === 0) {
      contentEl.innerHTML = `<div class="empty-state">No completed races logged yet.</div>`;
      return;
    }

    contentEl.innerHTML = years.map(y => {
      // Sort squares longest distance first so biggest races anchor the left
      const sortedRaces = [...y.races].sort((a, b) => Number(b.distance || 0) - Number(a.distance || 0));
      const squares = sortedRaces.map(r => {
        const cat = RACE_DEFAULTS[r.category] ? r.category : "other";
        const meta = RACE_DEFAULTS[cat];
        const tip = `${r.name} (${meta.label}${r.resultMin ? " · " + formatRaceTime(r.resultMin) : ""})`;
        return `<span class="race-sq cat-${cat}" title="${escapeHtml(tip)}"></span>`;
      }).join("");

      const countTxt = `${y.races.length} ${y.races.length === 1 ? "race" : "races"}`;
      return `
        <div class="race-year-row">
          <div class="monthly-row-top">
            <span class="monthly-month-label">${y.year}</span>
            <div class="monthly-metrics">
              <span class="monthly-primary">${countTxt}</span>
              <span class="monthly-secondary">${formatMiles(y.miles)} mi</span>
            </div>
          </div>
          <div class="monthly-squares-row" aria-label="${countTxt} in ${y.year}">${squares}</div>
        </div>
      `;
    }).join("");
    return;
  }

  // Individual distance summary & finish-time progression
  const meta = RACE_DEFAULTS[currentRaceSummaryFilter] || RACE_DEFAULTS.other;
  const distRaces = allCompleted
    .filter(r => r.category === currentRaceSummaryFilter)
    .sort((a, b) => b.date.localeCompare(a.date));
  const timed = distRaces.filter(r => r.resultMin > 0);

  const bestMin = timed.length > 0 ? Math.min(...timed.map(r => r.resultMin)) : null;
  const slowMin = timed.length > 0 ? Math.max(...timed.map(r => r.resultMin)) : null;
  const avgMin = timed.length > 0 ? timed.reduce((s, r) => s + r.resultMin, 0) / timed.length : null;
  const totalTimedMi = timed.reduce((s, r) => s + Number(r.distance || 0), 0);
  const avgPaceStr = timed.length > 0 && totalTimedMi > 0
    ? formatPace(timed.reduce((s, r) => s + r.resultMin, 0) / totalTimedMi)
    : "—";

  if (subtitleEl) {
    subtitleEl.textContent = timed.length > 0
      ? `${meta.label} progression · Avg pace ${avgPaceStr}`
      : `${meta.label} results`;
  }

  statsEl.innerHTML = `
    <div class="summary-stat stat-race">
      <span class="stat-value">${distRaces.length}</span>
      <span class="stat-label">Completed</span>
    </div>
    <div class="summary-stat stat-race">
      <span class="stat-value">${bestMin ? formatRaceTime(bestMin) : "—"}</span>
      <span class="stat-label">PR</span>
    </div>
    <div class="summary-stat stat-race">
      <span class="stat-value">${avgMin ? formatRaceTime(avgMin) : "—"}</span>
      <span class="stat-label">Avg Time</span>
    </div>
  `;

  if (distRaces.length === 0) {
    contentEl.innerHTML = `<div class="empty-state">No completed ${meta.label} races logged yet.</div>`;
    return;
  }

  const span = slowMin && bestMin ? Math.max(slowMin - bestMin, 1) : 1;

  contentEl.innerHTML = distRaces.map(r => {
    const isPr = bestMin !== null && r.resultMin === bestMin;
    const timeStr = r.resultMin ? formatRaceTime(r.resultMin) : "No time";
    const paceStr = r.resultMin && r.distance ? formatPace(r.resultMin / r.distance) : "";

    // Faster time = longer bar (65% to 100% range so all timed races look crisp)
    let barPct = 0;
    if (r.resultMin > 0) {
      barPct = slowMin === bestMin
        ? 100
        : Math.round(55 + ((slowMin - r.resultMin) / span) * 45);
    }

    return `
      <div class="race-perf-row ${isPr ? "is-pr" : ""}">
        <div class="monthly-row-top">
          <div class="race-perf-title-wrap">
            <span class="race-perf-name">${escapeHtml(r.name)}</span>
            ${isPr ? `<span class="race-pr-pill">PR</span>` : ""}
          </div>
          <div class="monthly-metrics">
            <span class="monthly-primary">${timeStr}</span>
            ${paceStr ? `<span class="monthly-pace-pill race-pace-pill">${paceStr}</span>` : ""}
          </div>
        </div>
        <div class="race-perf-meta">${r.date}${r.location ? " · " + escapeHtml(r.location) : ""}</div>
        ${barPct > 0 ? `
          <div class="monthly-bar-track">
            <div class="monthly-bar-fill race-perf-fill ${isPr ? "is-pr" : ""}" style="width: ${barPct}%;"></div>
          </div>
        ` : ""}
      </div>
    `;
  }).join("");
}
