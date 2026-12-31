(() => {
  "use strict";

  const api = globalThis.browser ?? globalThis.chrome;
  const Engine = globalThis.SolarEngine;
  const CLOCK_ALARM_NAME = "solar-horizon-tick";
  // Firefox does not implement windows.onBoundsChanged; lightweight bounds check only re-renders when a window's width actually changes.
  const BOUNDS_ALARM_NAME = "solar-horizon-bounds";
  const AUTO_REFRESH_MS = 2 * 60 * 1000;
  const WIDTH_STEP_PX = 8;
  const RESIZE_THRESHOLD_PX = 12;

  let cachedPrefs = { ...Engine.DEFAULT_PREFS };
  let prefsLoaded = false;
  let lastClockAppliedAt = 0;
  const appliedWidthByWindow = new Map();
  let isRendering = false;
  let queuedJob = null;

  function quantizeWidth(width) {
    return Math.round(width / WIDTH_STEP_PX) * WIDTH_STEP_PX;
  }

  async function getTargetWindows() {
    try {
      const all = await api.windows.getAll();
      const filtered = all.filter(
        (w) => (!w.type || w.type === "normal" || w.type === "popup") &&
          typeof w.width === "number" &&
          w.width >= 300
      );
      if (filtered.length > 0) {
        return filtered;
      }
    } catch {
      // Fallback to getLastFocused.
    }
    try {
      const win = await api.windows.getLastFocused();
      if (win && typeof win.width === "number" && win.width >= 300) {
        return [win];
      }
    } catch {
      // Fallback to default width.
    }
    return [{ id: null, width: 1600, focused: true }];
  }

  async function loadCachedPrefs(forceReload = false) {
    if (prefsLoaded && !forceReload) {
      return cachedPrefs;
    }
    try {
      const stored = await api.storage.local.get(Engine.DEFAULT_PREFS);
      cachedPrefs = Engine.normalizePrefs(stored);
      prefsLoaded = true;
    } catch {
      // Keep previous cachedPrefs on transient storage failure.
    }
    return cachedPrefs;
  }

  async function runJob(job) {
    try {
      if (!prefsLoaded || job.reloadStorage) {
        await loadCachedPrefs(true);
      }
      const prefs = job.prefsOverride
        ? Engine.normalizePrefs(job.prefsOverride)
        : cachedPrefs;

      if (!prefs.enabled) {
        for (const winId of appliedWidthByWindow.keys()) {
          if (winId != null) {
            await api.theme.reset(winId).catch(() => {});
          }
        }
        await api.theme.reset();
        appliedWidthByWindow.clear();
        return;
      }

      const wins = await getTargetWindows();
      const primaryWin = wins.find((w) => w.focused) || wins[0];
      const themeCache = new Map();

      const getThemeForWidth = async (rawWidth) => {
        const qWidth = quantizeWidth(rawWidth);
        if (themeCache.has(qWidth)) {
          return themeCache.get(qWidth);
        }
        const { theme } = await Engine.renderSolarThemeData(prefs, qWidth);
        themeCache.set(qWidth, theme);
        return theme;
      };

      const primaryWidthQ = quantizeWidth(primaryWin.width);
      const primaryTheme = await getThemeForWidth(primaryWin.width);
      await api.theme.update(primaryTheme);

      const liveIds = new Set();
      for (const w of wins) {
        if (w.id != null) {
          liveIds.add(w.id);
          appliedWidthByWindow.set(w.id, w.width);
          if (quantizeWidth(w.width) !== primaryWidthQ) {
            const wTheme = await getThemeForWidth(w.width);
            await api.theme.update(w.id, wTheme);
          }
        }
      }

      for (const winId of appliedWidthByWindow.keys()) {
        if (!liveIds.has(winId)) {
          appliedWidthByWindow.delete(winId);
        }
      }

      lastClockAppliedAt = Date.now();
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

  async function checkBoundsAndRefresh() {
    try {
      const prefs = await loadCachedPrefs(false);
      if (!prefs.enabled) {
        return;
      }
      const wins = await getTargetWindows();
      let boundsChanged = false;
      for (const w of wins) {
        if (w.id != null) {
          const prevWidth = appliedWidthByWindow.get(w.id);
          if (prevWidth == null || Math.abs(w.width - prevWidth) > RESIZE_THRESHOLD_PX) {
            boundsChanged = true;
            break;
          }
        }
      }
      const clockStale =
        prefs.timeMode === "auto" && (Date.now() - lastClockAppliedAt >= AUTO_REFRESH_MS);
      if (boundsChanged || clockStale) {
        scheduleRender({});
      }
    } catch {
      // Ignore transient bounds errors.
    }
  }

  function ensureAlarms() {
    if (api.alarms && api.alarms.create) {
      api.alarms.create(CLOCK_ALARM_NAME, { periodInMinutes: 2 });
      api.alarms.create(BOUNDS_ALARM_NAME, { periodInMinutes: 0.025 });
    }
  }

  api.runtime.onInstalled.addListener(async (details) => {
    ensureAlarms();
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
    scheduleRender({ reloadStorage: true });
  });

  api.runtime.onStartup.addListener(() => {
    ensureAlarms();
    scheduleRender({ reloadStorage: true });
  });

  if (api.alarms && api.alarms.onAlarm) {
    api.alarms.onAlarm.addListener(async (alarm) => {
      if (!alarm) {
        return;
      }
      if (alarm.name === CLOCK_ALARM_NAME) {
        const prefs = await loadCachedPrefs(false);
        if (prefs.enabled && prefs.timeMode === "auto") {
          scheduleRender({});
        }
        return;
      }
      if (alarm.name === BOUNDS_ALARM_NAME) {
        await checkBoundsAndRefresh();
      }
    });
  }

  api.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }
    if (changes.enabled || changes.timeMode || changes.manualMinutes || changes.showClouds) {
      scheduleRender({ reloadStorage: true });
    }
  });

  if (api.windows && api.windows.onFocusChanged) {
    api.windows.onFocusChanged.addListener((windowId) => {
      if (windowId === api.windows.WINDOW_ID_NONE) {
        return;
      }
      checkBoundsAndRefresh();
    });
  }

  if (api.windows && api.windows.onCreated) {
    api.windows.onCreated.addListener(() => {
      checkBoundsAndRefresh();
    });
  }

  if (api.windows && api.windows.onRemoved) {
    api.windows.onRemoved.addListener((winId) => {
      appliedWidthByWindow.delete(winId);
    });
  }

  if (api.windows && api.windows.onBoundsChanged) {
    api.windows.onBoundsChanged.addListener(() => {
      checkBoundsAndRefresh();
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
    if (message.type === "SYNC_WINDOW_BOUNDS") {
      checkBoundsAndRefresh();
      return Promise.resolve({ ok: true });
    }
    return undefined;
  });

  ensureAlarms();
  scheduleRender({ reloadStorage: true });
})();
