const STORAGE_KEY_DATA = "runTrackerData_v1";
const STORAGE_KEY_SETTINGS = "runTrackerSettings_v1";

let syncSettings = {
  firebaseUrl: "",
  secretCode: "",
  googleClientId: "",
  geminiApiKey: "",
  defaultLocation: "Boise, ID"
};

function loadSyncSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (raw) syncSettings = { ...syncSettings, ...JSON.parse(raw) };
  } catch (_) {}

  document.getElementById("firebaseUrlInput").value = syncSettings.firebaseUrl || "";
  document.getElementById("firebaseSecretCodeInput").value = syncSettings.secretCode || "";
  const clientEl = document.getElementById("googleClientIdInput");
  if (clientEl) clientEl.value = syncSettings.googleClientId || "";
  const geminiEl = document.getElementById("geminiApiKeyInput");
  if (geminiEl) geminiEl.value = syncSettings.geminiApiKey || "";
  const locEl = document.getElementById("defaultLocationInput");
  if (locEl) locEl.value = syncSettings.defaultLocation || "Boise, ID";

  const aiLocEl = document.getElementById("aiLocationInput");
  if (aiLocEl && !aiLocEl.value) {
    aiLocEl.value = syncSettings.defaultLocation || "Boise, ID";
  }

  updateSyncStatusLabel();
  updateSettingsPillLabel();
}

function updateSettingsPillLabel() {
  const pill = document.getElementById("settingsPillButton");
  if (!pill) return;
  pill.textContent = syncSettings.geminiApiKey ? "⚙ Settings · AI" : "⚙ Settings";
}

function toggleSettingsDrawer() {
  document.getElementById("settingsDrawer").classList.toggle("open");
}

function saveSettings() {
  const url = document.getElementById("firebaseUrlInput").value.trim().replace(/\/+$/, "");
  const code = document.getElementById("firebaseSecretCodeInput").value.trim();
  const clientEl = document.getElementById("googleClientIdInput");
  const googleClientId = clientEl ? clientEl.value.trim() : "";
  const geminiEl = document.getElementById("geminiApiKeyInput");
  const geminiApiKey = geminiEl ? geminiEl.value.trim() : "";
  const locEl = document.getElementById("defaultLocationInput");
  const defaultLocation = (locEl ? locEl.value.trim() : "") || "Boise, ID";

  syncSettings = { firebaseUrl: url, secretCode: code, googleClientId, geminiApiKey, defaultLocation };
  localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(syncSettings));

  const aiLocEl = document.getElementById("aiLocationInput");
  if (aiLocEl) aiLocEl.value = defaultLocation;

  toggleSettingsDrawer();
  updateSyncStatusLabel();
  updateSettingsPillLabel();

  if (isCloudConfigured()) {
    manualSyncNow();
  } else {
    showToast("Settings saved locally");
  }
}

function isCloudConfigured() {
  return Boolean(syncSettings.firebaseUrl && syncSettings.secretCode);
}

function getCloudEndpoint() {
  return `${syncSettings.firebaseUrl}/users/${encodeURIComponent(syncSettings.secretCode)}/runTracker.json`;
}

function updateSyncStatusLabel(msg) {
  const el = document.getElementById("syncStatusLabel");
  if (!el) return;
  if (msg) {
    el.textContent = msg;
    return;
  }
  el.textContent = isCloudConfigured() ? "☁ Cloud sync ready" : "📴 Local storage only";
}

async function pushToCloud() {
  if (!isCloudConfigured()) return;
  try {
    updateSyncStatusLabel("↻ Syncing...");
    const res = await fetch(getCloudEndpoint(), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(appState)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    updateSyncStatusLabel("☁ Synced");
  } catch (err) {
    console.warn("Cloud push failed:", err);
    updateSyncStatusLabel("⚠ Sync failed (saved locally)");
  }
}

async function manualSyncNow() {
  if (!isCloudConfigured()) {
    showToast("Add Firebase URL & passcode in Settings");
    return;
  }
  try {
    updateSyncStatusLabel("↻ Refreshing...");
    const res = await fetch(getCloudEndpoint());
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const cloudData = await res.json();

    if (cloudData && (cloudData.runs || cloudData.races || cloudData.halfMarathons)) {
      appState = {
        runs: cloudData.runs || {},
        races: Array.isArray(cloudData.races)
          ? cloudData.races
          : Array.isArray(cloudData.halfMarathons)
          ? cloudData.halfMarathons
          : []
      };
      saveLocalState();
      renderAll();
      updateSyncStatusLabel("☁ Synced");
      showToast("Synced from cloud");
    } else {
      await pushToCloud();
      showToast("Uploaded local data to cloud");
    }
  } catch (err) {
    console.warn("Cloud pull failed:", err);
    updateSyncStatusLabel("⚠ Offline (using local copy)");
    showToast("Could not reach cloud");
  }
}
