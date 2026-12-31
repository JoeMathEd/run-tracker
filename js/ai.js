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
