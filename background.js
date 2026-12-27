(() => {
  "use strict";

  const api = globalThis.browser ?? globalThis.chrome;
  const Engine = globalThis.SolarEngine;
  const ALARM_NAME = "solar-horizon-tick";
  const AUTO_REFRESH_MS = 2 * 60 * 1000;

  let lastViewportWidth = 1600;
  let lastAppliedAt = 0;
  let isRendering = false;
  let queuedJob = null;

  async function getViewportWidth() {
    try {
      const win = await api.windows.getLastFocused();
      if (win && typeof win.width === "number" && win.width >= 800) {
        return Math.round(win.width);
      }
    } catch {
      // Fallback to last known width.
    }
    return lastViewportWidth || 1600;
  }

  async function runJob(job) {
    try {
      const stored = await api.storage.local.get(Engine.DEFAULT_PREFS);
      const prefs = Engine.normalizePrefs(job.prefsOverride || stored);

      if (!prefs.enabled) {
        await api.theme.reset();
        return;
      }

      const width = await getViewportWidth();
      lastViewportWidth = width;

      const { theme } = await Engine.renderSolarThemeData(prefs, width);
      await api.theme.update(theme);
      lastAppliedAt = Date.now();
    } catch {
      // Ignore transient startup/focus errors.
    }
  }

  function scheduleRender(job = {}) {
    queuedJob = job;
    if (isRendering) {
      return;
    }

    isRendering = true;
    (async () => {
      while (queuedJob) {
        const next = queuedJob;
        queuedJob = null;
        await runJob(next);
      }
      isRendering = false;
    })();
  }

  function ensureAlarm() {
    if (api.alarms && api.alarms.create) {
      api.alarms.create(ALARM_NAME, { periodInMinutes: 2 });
    }
  }

  api.runtime.onInstalled.addListener(async (details) => {
    ensureAlarm();
    // On update, make sure live auto tracking is active and drop the removed water-motion setting
    if (details && details.reason === "update") {
      try {
        await api.storage.local.set({
          enabled: true,
          timeMode: "auto"
        });
        await api.storage.local.remove("waterMotion");
      } catch {
        // Ignore storage errors during update.
      }
    }
    scheduleRender({});
  });

  api.runtime.onStartup.addListener(() => {
    ensureAlarm();
    scheduleRender({});
  });

  if (api.alarms && api.alarms.onAlarm) {
    api.alarms.onAlarm.addListener(async (alarm) => {
      if (!alarm || alarm.name !== ALARM_NAME) {
        return;
      }
      const stored = await api.storage.local.get(Engine.DEFAULT_PREFS);
      const prefs = Engine.normalizePrefs(stored);
      if (prefs.enabled && prefs.timeMode === "auto") {
        scheduleRender({});
      }
    });
  }

  api.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }
    if (changes.enabled || changes.timeMode || changes.manualMinutes || changes.showClouds) {
      scheduleRender({});
    }
  });

  if (api.windows && api.windows.onFocusChanged) {
    api.windows.onFocusChanged.addListener(async (windowId) => {
      if (windowId === api.windows.WINDOW_ID_NONE) {
        return;
      }
      const width = await getViewportWidth();
      const widthChanged = Math.abs(width - lastViewportWidth) > 60;
      const clockStale = Date.now() - lastAppliedAt > AUTO_REFRESH_MS;
      if (widthChanged || clockStale) {
        scheduleRender({});
      }
    });
  }

  api.runtime.onMessage.addListener((message) => {
    if (!message || typeof message !== "object") {
      return undefined;
    }
    if (message.type === "PREVIEW_SOLAR_FAST" || message.type === "APPLY_SOLAR_FULL") {
      scheduleRender({ prefsOverride: message.prefs });
      return Promise.resolve({ ok: true });
    }
    return undefined;
  });

  ensureAlarm();
  scheduleRender({});
})();
