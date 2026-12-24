(() => {
  "use strict";

  const api = globalThis.browser ?? globalThis.chrome;
  const Engine = globalThis.SolarEngine;

  const phaseSubtitle = document.getElementById("phase-subtitle");
  const timeBadge = document.getElementById("time-badge");
  const previewCanvas = document.getElementById("solar-preview");
  const previewCtx = previewCanvas.getContext("2d");
  const timeSlider = document.getElementById("time-slider");
  const enabledToggle = document.getElementById("enabled-toggle");
  const pillButtons = Array.from(document.querySelectorAll(".pill-btn"));

  // Preload photographic ocean images for the live popup preview canvas
  const dayOceanImg = new Image();
  dayOceanImg.src = "../assets/ocean-day.png";
  const nightOceanImg = new Image();
  nightOceanImg.src = "../assets/ocean-night.png";

  let prefs = { ...Engine.DEFAULT_PREFS };
  let lastFastSend = 0;
  let commitTimer = null;

  function updateUI() {
    const minutes = Engine.getEffectiveMinutes(prefs);
    const state = Engine.computeSolarState(minutes, 1600);

    timeSlider.value = String(minutes);
    timeBadge.textContent = state.timeLabel;

    if (!prefs.enabled) {
      phaseSubtitle.textContent = "Theme paused · default Firefox";
    } else if (prefs.timeMode === "auto") {
      phaseSubtitle.textContent = `${state.phaseLabel} · Live clock`;
    } else {
      phaseSubtitle.textContent = `${state.phaseLabel} · Manual preview`;
    }

    pillButtons.forEach((btn) => {
      if (btn.dataset.mode === "auto") {
        btn.setAttribute("aria-pressed", String(prefs.timeMode === "auto"));
      } else {
        const target = Number(btn.dataset.minutes);
        btn.setAttribute(
          "aria-pressed",
          String(prefs.timeMode === "manual" && Math.abs(prefs.manualMinutes - target) <= 15)
        );
      }
    });

    enabledToggle.checked = prefs.enabled;
  }

  function renderPreviewLoop() {
    const minutes = Engine.getEffectiveMinutes(prefs);
    const state = Engine.computeSolarState(minutes, 1600);

    const previewW = previewCanvas.width;
    const previewH = previewCanvas.height;
    const scaleX = previewW / state.viewportWidth;
    const scaleY = previewH / 108;

    previewCtx.clearRect(0, 0, previewW, previewH);
    previewCtx.save();
    previewCtx.translate(-state.visibleLeft * scaleX, 0);
    Engine.paintSkyAndWaterGlow(previewCtx, state, {
      scaleX,
      scaleY,
      previewOceanImg: state.isDay ? dayOceanImg : nightOceanImg
    });
    previewCtx.restore();

    window.requestAnimationFrame(renderPreviewLoop);
  }

  async function saveAndApplyFull(partial) {
    prefs = Engine.normalizePrefs({ ...prefs, ...partial });
    updateUI();
    try {
      await api.storage.local.set(partial);
      await api.runtime.sendMessage({ type: "APPLY_SOLAR_FULL", prefs });
    } catch {
      // Background event page also observes storage.onChanged.
    }
  }

  function sendThrottledFastPreview() {
    const now = performance.now();
    if (now - lastFastSend < 45) {
      return;
    }
    lastFastSend = now;
    api.runtime.sendMessage({ type: "PREVIEW_SOLAR_FAST", prefs }).catch(() => {});
  }

  pillButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (commitTimer) {
        clearTimeout(commitTimer);
        commitTimer = null;
      }
      if (btn.dataset.mode === "auto") {
        saveAndApplyFull({ timeMode: "auto", enabled: true });
      } else {
        const minutes = Number(btn.dataset.minutes);
        saveAndApplyFull({ timeMode: "manual", manualMinutes: minutes, enabled: true });
      }
    });
  });

  timeSlider.addEventListener("input", () => {
    const minutes = Number(timeSlider.value);
    prefs = Engine.normalizePrefs({
      ...prefs,
      enabled: true,
      timeMode: "manual",
      manualMinutes: minutes
    });
    updateUI();
    sendThrottledFastPreview();

    if (commitTimer) {
      clearTimeout(commitTimer);
    }
    commitTimer = setTimeout(() => {
      commitTimer = null;
      saveAndApplyFull({
        enabled: true,
        timeMode: "manual",
        manualMinutes: prefs.manualMinutes
      });
    }, 180);
  });

  enabledToggle.addEventListener("change", () => {
    saveAndApplyFull({ enabled: enabledToggle.checked });
  });

  async function init() {
    try {
      const stored = await api.storage.local.get(Engine.DEFAULT_PREFS);
      prefs = Engine.normalizePrefs(stored);
    } catch {
      prefs = { ...Engine.DEFAULT_PREFS };
    }
    updateUI();
    window.requestAnimationFrame(renderPreviewLoop);
  }

  init();
})();
