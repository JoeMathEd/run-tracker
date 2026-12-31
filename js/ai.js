const GEMINI_RACE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen"
];

let aiCandidateRaces = [];
let aiSearchInProgress = false;

function toggleAiRaceFinder(forceShow) {
  const panel = document.getElementById("aiRaceFinderPanel");
  if (!panel) return;
  const isVisible = panel.style.display !== "none";
  const show = typeof forceShow === "boolean" ? forceShow : !isVisible;
  panel.style.display = show ? "block" : "none";

  if (show) {
    const locInput = document.getElementById("aiLocationInput");
    if (locInput && !locInput.value.trim()) {
      locInput.value = syncSettings.defaultLocation || "Boise, ID";
    }
    // Close manual race form if open so the tab stays clean
    const raceForm = document.getElementById("raceForm");
    if (raceForm && raceForm.style.display !== "none") {
      toggleRaceForm(false);
    }
  }
}

function normalizeRaceCategory(cat, distanceMi) {
  const c = String(cat || "").toLowerCase().trim();
  if (["5k", "10k", "half", "marathon", "other"].includes(c)) return c;
  if (c.includes("half") || Math.abs(distanceMi - 13.1) <= 0.3) return "half";
  if (c.includes("marathon") || Math.abs(distanceMi - 26.2) <= 0.4) return "marathon";
  if (c.includes("10k") || Math.abs(distanceMi - 6.2) <= 0.25) return "10k";
  if (c.includes("5k") || Math.abs(distanceMi - 3.1) <= 0.2) return "5k";
  return "other";
}

function isRaceAlreadySaved(candidate) {
  const cName = String(candidate.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return appState.races.some(r => {
    if (r.date !== candidate.date) return false;
    const rName = String(r.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    return rName === cName || rName.includes(cName) || cName.includes(rName);
  });
}

async function callGeminiRaceSearch(apiKey, prompt) {
  const responseSchema = {
    type: "OBJECT",
    properties: {
      races: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            date: { type: "STRING", description: "YYYY-MM-DD format" },
            startTime: { type: "STRING", description: "24-hour HH:MM if known, else empty string" },
            category: { type: "STRING", enum: ["5k", "10k", "half", "marathon", "other"] },
            distance: { type: "NUMBER", description: "Distance in miles (e.g. 3.1, 6.2, 13.1, 26.2)" },
            location: { type: "STRING", description: "City, State" },
            url: { type: "STRING", description: "Official race or registration URL" },
            notes: { type: "STRING", description: "Short 1-line note on course or terrain" }
          },
          required: ["name", "date", "category", "distance", "location"]
        }
      }
    },
    required: ["races"]
  };

  const payload = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema
    }
  };

  let lastError = null;
  for (const model of GEMINI_RACE_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      const data = await res.json();
      return { data, model };
    }

    const errText = await res.text().catch(() => "");
    lastError = new Error(`Gemini (${model}) error ${res.status}: ${errText.slice(0, 140)}`);

    // Stop retrying on bad API key / auth errors
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw lastError;
    }
  }

  throw lastError || new Error("Gemini request failed");
}

function extractJsonFromGeminiResponse(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const rawText = parts.map(p => p.text || "").join("\n").trim();
  if (!rawText) throw new Error("Empty response from Gemini");

  // Strip accidental markdown fences if present
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  return JSON.parse(cleaned);
}

function extractGroundingSources(data) {
  const chunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const seen = new Set();
  const sources = [];
  for (const ch of chunks) {
    const uri = ch?.web?.uri;
    const title = ch?.web?.title;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ uri, title: title || uri });
    }
  }
  return sources.slice(0, 5);
}

async function searchRacesWithGemini(event) {
  event.preventDefault();
  if (aiSearchInProgress) return;

  const apiKey = (syncSettings.geminiApiKey || "").trim();
  if (!apiKey) {
    const drawer = document.getElementById("settingsDrawer");
    if (drawer && !drawer.classList.contains("open")) {
      toggleSettingsDrawer();
    }
    showToast("Add your Gemini API Key in Settings first");
    return;
  }

  const location = document.getElementById("aiLocationInput").value.trim() || syncSettings.defaultLocation || "Boise, ID";
  const radius = document.getElementById("aiRadiusInput").value;
  const distanceChoice = document.getElementById("aiDistanceInput").value;
  const monthsAhead = Number(document.getElementById("aiTimeframeInput").value || 6);
  const extraPrompt = document.getElementById("aiPromptInput").value.trim();

  const today = new Date();
  const todayStr = toDateKey(today);
  const endDate = new Date(today);
  endDate.setMonth(endDate.getMonth() + monthsAhead);
  const endStr = toDateKey(endDate);

  const distLabelMap = {
    any: "any common running race distance (5K, 10K, Half Marathon, Marathon, or trail race)",
    "5k": "5K (3.1 miles)",
    "10k": "10K (6.2 miles)",
    half: "Half Marathon (13.1 miles)",
    marathon: "Marathon (26.2 miles)",
    other: "trail or specialty running race"
  };

  const prompt = [
    `Use Google Search to find up to 8 real, confirmed upcoming running races near ${location} (within approximately ${radius} miles) occurring between ${todayStr} and ${endStr}.`,
    `Target distance: ${distLabelMap[distanceChoice] || distLabelMap.any}.`,
    extraPrompt ? `Additional user preferences: ${extraPrompt}.` : "",
    `Rules:`,
    `- Only include real races with confirmed dates between ${todayStr} and ${endStr}. Do NOT invent races or return past dates.`,
    `- Return exact YYYY-MM-DD dates and official race or registration URLs when available.`,
    `- Set startTime in 24-hour HH:MM format if found, otherwise empty string "".`,
    `- Keep notes concise (under 60 characters, e.g., course type or organizer).`,
    `- Sort results chronologically by date.`
  ].filter(Boolean).join("\n");

  const searchBtn = document.getElementById("aiSearchBtn");
  const statusEl = document.getElementById("aiRaceResultsStatus");
  const listEl = document.getElementById("aiRaceResultsList");
  const sourcesEl = document.getElementById("aiRaceSources");

  aiSearchInProgress = true;
  if (searchBtn) {
    searchBtn.disabled = true;
    searchBtn.textContent = "✨ Searching web...";
  }
  statusEl.textContent = `Searching upcoming races near ${location}...`;
  listEl.innerHTML = "";
  sourcesEl.innerHTML = "";

  try {
    const { data, model } = await callGeminiRaceSearch(apiKey, prompt);
    const parsed = extractJsonFromGeminiResponse(data);
    const rawRaces = Array.isArray(parsed.races) ? parsed.races : [];

    aiCandidateRaces = rawRaces
      .filter(r => r && r.name && r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date >= todayStr)
      .map((r, idx) => {
        const distNum = Number(r.distance) > 0 ? Number(r.distance) : (RACE_DEFAULTS[r.category]?.miles || 13.1);
        const category = normalizeRaceCategory(r.category, distNum);
        return {
          tempIdx: idx,
          name: String(r.name).trim(),
          date: String(r.date).trim(),
          startTime: /^\d{2}:\d{2}$/.test(String(r.startTime || "").trim()) ? String(r.startTime).trim() : "",
          category,
          distance: Math.round(distNum * 100) / 100,
          location: String(r.location || location).trim(),
          url: String(r.url || "").trim(),
          notes: String(r.notes || "").trim()
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    statusEl.textContent = aiCandidateRaces.length
      ? `Found ${aiCandidateRaces.length} upcoming race${aiCandidateRaces.length === 1 ? "" : "s"} (${model})`
      : "No confirmed upcoming races found for those filters. Try widening the radius or timeframe.";

    renderAiCandidateRaces();

    const sources = extractGroundingSources(data);
    if (sources.length > 0) {
      sourcesEl.innerHTML = `<span>Sources:</span> ` + sources
        .map(s => `<a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener">${escapeHtml(s.title)} ↗</a>`)
        .join(" · ");
    }
  } catch (err) {
    console.warn("Gemini race search failed:", err);
    statusEl.textContent = err.message || "Search failed. Check your Gemini API key and try again.";
    showToast("Race search failed");
  } finally {
    aiSearchInProgress = false;
    if (searchBtn) {
      searchBtn.disabled = false;
      searchBtn.textContent = "✨ Search Races";
    }
  }
}

function renderAiCandidateRaces() {
  const listEl = document.getElementById("aiRaceResultsList");
  if (!listEl) return;

  if (aiCandidateRaces.length === 0) {
    listEl.innerHTML = "";
    return;
  }

  listEl.innerHTML = aiCandidateRaces.map((r, idx) => {
    const alreadySaved = isRaceAlreadySaved(r);
    const details = [
      `${r.date}${r.startTime ? " @ " + r.startTime : ""}`,
      `${formatMiles(r.distance)} mi`,
      r.location ? escapeHtml(r.location) : "",
      r.notes ? escapeHtml(r.notes) : ""
    ].filter(Boolean).join(" · ");
    const linkHtml = r.url
      ? ` · <a class="race-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">Site ↗</a>`
      : "";

    return `
      <div class="entry-item ai-candidate-item">
        <div>
          <div class="entry-main">${renderRaceBadge(r.category)}${escapeHtml(r.name)}</div>
          <div class="entry-sub">${details}${linkHtml}</div>
        </div>
        <div class="entry-actions">
          <button type="button" class="icon-btn ai-add-btn ${alreadySaved ? "added" : ""}" ${alreadySaved ? "disabled" : ""} onclick="addAiCandidateRace(${idx})">
            ${alreadySaved ? "✓ Added" : "+ Add"}
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function addAiCandidateRace(idx) {
  const candidate = aiCandidateRaces[idx];
  if (!candidate || isRaceAlreadySaved(candidate)) return;

  appState.races.push({
    id: `race_${Date.now()}_${idx}`,
    name: candidate.name,
    date: candidate.date,
    startTime: candidate.startTime,
    category: candidate.category,
    distance: candidate.distance,
    location: candidate.location,
    url: candidate.url,
    resultRaw: "",
    resultMin: null,
    status: "planned",
    notes: candidate.notes
  });

  persistAndRender();
  renderAiCandidateRaces();
  showToast(`Added ${candidate.name}`);
}
/* =========================================================
 * AI Plan Runs (Calendar Tab)
 * ========================================================= */
let aiPlannedRuns = [];
let aiPlanInProgress = false;

function toggleAiPlanRuns(forceShow) {
  const panel = document.getElementById("aiPlanRunsPanel");
  if (!panel) return;
  const isVisible = panel.style.display !== "none";
  const show = typeof forceShow === "boolean" ? forceShow : !isVisible;
  panel.style.display = show ? "block" : "none";

  if (show) {
    populateAiPlanRaceOptions();
  }
}

function populateAiPlanRaceOptions() {
  const select = document.getElementById("aiPlanRaceSelect");
  const hint = document.getElementById("aiPlanRaceHint");
  if (!select) return;

  const prevVal = select.value;
  const todayStr = toDateKey(new Date());
  const upcomingRaces = (appState.races || [])
    .filter(r => r.status === "planned" && r.date && r.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date));

  const options = ['<option value="">None — use my prompt above</option>'];
  for (const r of upcomingRaces) {
    const label = `${r.name} (${r.date} · ${formatMiles(r.distance)} mi)`;
    options.push(`<option value="${escapeHtml(r.id)}">${escapeHtml(label)}</option>`);
  }
  select.innerHTML = options.join("");

  if (prevVal && upcomingRaces.some(r => r.id === prevVal)) {
    select.value = prevVal;
  }

  if (hint) {
    hint.textContent = upcomingRaces.length > 0
      ? "Pick an upcoming race to build a schedule leading up to race day, or leave blank to use your prompt."
      : "No upcoming races saved yet — add one in the Races tab to select it here, or just type your plan above.";
  }
}

function handleAiPlanRaceChange() {
  const select = document.getElementById("aiPlanRaceSelect");
  const promptEl = document.getElementById("aiPlanPromptInput");
  if (!select || !promptEl) return;

  if (select.value) {
    promptEl.placeholder = "Optional preferences (e.g. 3 runs/week, long runs on Saturdays, taper last week)";
  } else {
    promptEl.placeholder = "e.g. Schedule 4 mi Tue, 5 mi Thu, 10 mi Sat — or build a 4-week plan running 3x/week";
  }
}

function buildRecentTrainingSummary() {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const ninetyDaysAgo = new Date(now);
  ninetyDaysAgo.setDate(now.getDate() - 90);

  const recent = [];
  for (const [dateKey, list] of Object.entries(appState.runs || {})) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const d = fromDateKey(dateKey);
    for (const run of list) {
      if (run.status === "planned") continue;
      if (d <= now && d >= ninetyDaysAgo && run.distance > 0 && run.durationMin > 0) {
        recent.push({ date: dateKey, distance: Number(run.distance), durationMin: Number(run.durationMin) });
      }
    }
  }

  recent.sort((a, b) => b.date.localeCompare(a.date));

  if (recent.length === 0) {
    return "No recent completed runs logged in the last 90 days (assume a comfortable ~10:30/mi easy pace if estimating durations).";
  }

  const totalMi = recent.reduce((s, r) => s + r.distance, 0);
  const totalMin = recent.reduce((s, r) => s + r.durationMin, 0);
  const avgPace = formatPace(totalMin / totalMi);
  const avgWeeklyMi = (totalMi / (90 / 7)).toFixed(1);
  const sample = recent.slice(0, 12).map(r => `${r.date}: ${formatMiles(r.distance)}mi in ${formatNumber(r.durationMin)}m`).join("; ");

  return `Last 90 days: ${recent.length} runs, ~${avgWeeklyMi} mi/week avg, avg pace ${avgPace}. Most recent runs: ${sample}.`;
}

function buildUpcomingCalendarAnchor(days = 14) {
  const lines = [];
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  for (let i = 0; i <= days; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const wd = d.toLocaleDateString(undefined, { weekday: "short" });
    lines.push(`${wd} ${toDateKey(d)}`);
  }
  return lines.join(", ");
}

async function callGeminiPlanRuns(apiKey, prompt) {
  const responseSchema = {
    type: "OBJECT",
    properties: {
      summary: { type: "STRING", description: "1 concise sentence summarizing the generated plan" },
      runs: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            date: { type: "STRING", description: "YYYY-MM-DD format" },
            distance: { type: "NUMBER", description: "Distance in miles (e.g. 4.0)" },
            durationMin: { type: "NUMBER", description: "Estimated duration in decimal minutes" },
            note: { type: "STRING", description: "Short workout label (e.g. Easy run, Tempo, Long run)" }
          },
          required: ["date", "distance", "durationMin"]
        }
      }
    },
    required: ["summary", "runs"]
  };

  const payload = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.3,
      responseMimeType: "application/json",
      responseSchema
    }
  };

  let lastError = null;
  for (const model of GEMINI_RACE_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      const data = await res.json();
      return { data, model };
    }

    const errText = await res.text().catch(() => "");
    lastError = new Error(`Gemini (${model}) error ${res.status}: ${errText.slice(0, 140)}`);

    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw lastError;
    }
  }

  throw lastError || new Error("Gemini request failed");
}

async function planRunsWithGemini(event) {
  event.preventDefault();
  if (aiPlanInProgress) return;

  const apiKey = (syncSettings.geminiApiKey || "").trim();
  if (!apiKey) {
    const drawer = document.getElementById("settingsDrawer");
    if (drawer && !drawer.classList.contains("open")) {
      toggleSettingsDrawer();
    }
    showToast("Add your Gemini API Key in Settings first");
    return;
  }

  const userPrompt = document.getElementById("aiPlanPromptInput").value.trim();
  const raceId = document.getElementById("aiPlanRaceSelect").value;
  const selectedRace = raceId ? (appState.races || []).find(r => r.id === raceId) : null;

  if (!userPrompt && !selectedRace) {
    showToast("Enter a planning prompt or pick an upcoming race");
    return;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStr = toDateKey(today);
  const todayWeekday = today.toLocaleDateString(undefined, { weekday: "long" });

  const recentSummary = buildRecentTrainingSummary();
  const calendarAnchor = buildUpcomingCalendarAnchor(14);

  const upcomingRaceDates = (appState.races || [])
    .filter(r => r.status === "planned" && r.date >= todayStr)
    .map(r => `${r.date}: ${r.name} (${formatMiles(r.distance)} mi)`)
    .join("; ");

  const promptParts = [
    `You are a practical running coach creating a schedule of planned runs for a personal Run Tracker calendar.`,
    `Today is ${todayWeekday}, ${todayStr}.`,
    `Upcoming calendar reference: ${calendarAnchor}.`,
    `Runner's recent training history: ${recentSummary}`,
    upcomingRaceDates ? `Upcoming races already on calendar: ${upcomingRaceDates}.` : ""
  ];

  if (selectedRace) {
    const daysOut = Math.ceil((fromDateKey(selectedRace.date) - today) / 86400000);
    promptParts.push(
      `TARGET RACE: ${selectedRace.name} on ${selectedRace.date} (${daysOut} days from today, ${formatMiles(selectedRace.distance)} miles${selectedRace.location ? ", " + selectedRace.location : ""}).`,
      `Build a sensible, progressive training schedule of planned runs leading up to ${selectedRace.date} (do NOT schedule a training run on the race date itself; include a light taper in the final week if the race is at least 3 weeks away).`,
      `If the race is more than 8 weeks away, generate the next 6 weeks of training runs starting from today so the schedule stays practical.`
    );
  }

  if (userPrompt) {
    promptParts.push(`USER REQUEST: ${userPrompt}`);
  }

  promptParts.push(
    `Rules:`,
    `- Schedule at most 1 run per calendar date (YYYY-MM-DD), on or after ${todayStr}.`,
    `- Keep distances in miles (rounded to 0.1) and durationMin in decimal minutes estimated realistically from the runner's recent pace (or any pace/duration the user specifies).`,
    `- Keep each workout note very short (2 to 5 words, e.g. "Easy run", "Tempo", "Long run").`,
    `- Sort runs chronologically by date.`
  );

  const prompt = promptParts.filter(Boolean).join("\n");

  const submitBtn = document.getElementById("aiPlanSubmitBtn");
  const statusEl = document.getElementById("aiPlanStatus");
  const listEl = document.getElementById("aiPlanResultsList");
  const bulkEl = document.getElementById("aiPlanBulkActions");

  aiPlanInProgress = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "✨ Planning...";
  }
  statusEl.textContent = selectedRace
    ? `Building plan for ${selectedRace.name}...`
    : "Generating run schedule...";
  listEl.innerHTML = "";
  if (bulkEl) bulkEl.style.display = "none";

  try {
    const { data, model } = await callGeminiPlanRuns(apiKey, prompt);
    const parsed = extractJsonFromGeminiResponse(data);
    const rawRuns = Array.isArray(parsed.runs) ? parsed.runs : [];

    // Deduplicate by date (0 or 1 run/day) and validate
    const byDate = {};
    for (const r of rawRuns) {
      if (!r || !r.date || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date < todayStr) continue;
      const dist = Number(r.distance);
      const dur = Number(r.durationMin);
      if (!(dist > 0) || !(dur > 0)) continue;
      byDate[r.date] = {
        date: r.date,
        distance: Math.round(dist * 100) / 100,
        durationMin: Math.round(dur * 10) / 10,
        note: String(r.note || "").trim()
      };
    }

    aiPlannedRuns = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));

    const summaryText = parsed.summary ? String(parsed.summary).trim() : "";
    statusEl.textContent = aiPlannedRuns.length
      ? `${summaryText ? summaryText + " · " : ""}${aiPlannedRuns.length} run${aiPlannedRuns.length === 1 ? "" : "s"} (${model})`
      : "No upcoming runs were generated. Try being a bit more specific (e.g., days of the week and distances).";

    renderAiPlannedRuns();
  } catch (err) {
    console.warn("Gemini plan runs failed:", err);
    statusEl.textContent = err.message || "Could not generate plan. Check your Gemini API key and try again.";
    showToast("Run planning failed");
  } finally {
    aiPlanInProgress = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "✨ Generate Plan";
    }
  }
}

function getPlannedRunState(candidate) {
  const existing = (appState.runs[candidate.date] || [])[0];
  if (!existing) return "new";
  if (existing.status !== "planned") return "completed_exists";
  if (existing.distance === candidate.distance && existing.durationMin === candidate.durationMin) {
    return "added";
  }
  return "replaces_planned";
}

function renderAiPlannedRuns() {
  const listEl = document.getElementById("aiPlanResultsList");
  const bulkEl = document.getElementById("aiPlanBulkActions");
  const addAllBtn = document.getElementById("aiAddAllRunsBtn");
  if (!listEl) return;

  if (aiPlannedRuns.length === 0) {
    listEl.innerHTML = "";
    if (bulkEl) bulkEl.style.display = "none";
    return;
  }

  const addableCount = aiPlannedRuns.filter(r => {
    const st = getPlannedRunState(r);
    return st === "new" || st === "replaces_planned";
  }).length;

  if (bulkEl) bulkEl.style.display = "flex";
  if (addAllBtn) {
    addAllBtn.disabled = addableCount === 0;
    addAllBtn.textContent = addableCount > 0
      ? `+ Add All (${addableCount}) to Calendar`
      : "✓ All Added";
  }

  listEl.innerHTML = aiPlannedRuns.map((r, idx) => {
    const st = getPlannedRunState(r);
    const dObj = fromDateKey(r.date);
    const dateLabel = dObj.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    const paceStr = formatPace(r.durationMin / r.distance);

    let tagHtml = "";
    let btnLabel = "+ Add";
    let btnClass = "icon-btn ai-add-btn";
    let disabledAttr = "";

    if (st === "added") {
      btnLabel = "✓ Added";
      btnClass += " added";
      disabledAttr = "disabled";
    } else if (st === "completed_exists") {
      tagHtml = `<span class="ai-plan-tag tag-done">Completed run exists</span>`;
      btnLabel = "Skipped";
      btnClass += " added";
      disabledAttr = "disabled";
    } else if (st === "replaces_planned") {
      tagHtml = `<span class="ai-plan-tag tag-replace">Replaces planned</span>`;
      btnLabel = "Replace";
    }

    const subText = [
      `${formatNumber(r.durationMin)} min`,
      paceStr,
      r.note ? escapeHtml(r.note) : ""
    ].filter(Boolean).join(" · ");

    return `
      <div class="entry-item ai-plan-item ${st === "completed_exists" ? "conflict-done" : ""}">
        <div>
          <div class="entry-main">${dateLabel} · ${formatMiles(r.distance)} mi${tagHtml}</div>
          <div class="entry-sub">${subText}</div>
        </div>
        <div class="entry-actions">
          <button type="button" class="${btnClass}" ${disabledAttr} onclick="addSinglePlannedRun(${idx})">
            ${btnLabel}
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function addSinglePlannedRun(idx) {
  const candidate = aiPlannedRuns[idx];
  if (!candidate) return;
  const st = getPlannedRunState(candidate);
  if (st === "completed_exists" || st === "added") return;

  appState.runs[candidate.date] = [{
    id: `plan_${Date.now()}_${idx}`,
    date: candidate.date,
    distance: candidate.distance,
    durationMin: candidate.durationMin,
    status: "planned"
  }];

  persistAndRender();
  renderAiPlannedRuns();
  showToast(`Planned ${formatMiles(candidate.distance)} mi on ${candidate.date}`);
}

function addAllPlannedRuns() {
  let added = 0;
  const nowTs = Date.now();

  aiPlannedRuns.forEach((candidate, idx) => {
    const st = getPlannedRunState(candidate);
    if (st === "new" || st === "replaces_planned") {
      appState.runs[candidate.date] = [{
        id: `plan_${nowTs}_${idx}`,
        date: candidate.date,
        distance: candidate.distance,
        durationMin: candidate.durationMin,
        status: "planned"
      }];
      added += 1;
    }
  });

  if (added > 0) {
    persistAndRender();
    renderAiPlannedRuns();
    showToast(`Added ${added} planned run${added === 1 ? "" : "s"} to calendar`);
  }
}

function clearAiPlanResults() {
  aiPlannedRuns = [];
  const statusEl = document.getElementById("aiPlanStatus");
  if (statusEl) statusEl.textContent = "";
  renderAiPlannedRuns();
}
