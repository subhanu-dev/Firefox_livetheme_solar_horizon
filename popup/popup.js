(() => {
  "use strict";

  const api = globalThis.browser ?? globalThis.chrome;
  const Engine = globalThis.SolarEngine;

  const popupRoot = document.querySelector(".popup");
  const phaseSubtitle = document.getElementById("phase-subtitle");
  const timeBadge = document.getElementById("time-badge");
  const previewCanvas = document.getElementById("solar-preview");
  const previewCtx = previewCanvas.getContext("2d");
  const timeSlider = document.getElementById("time-slider");
  const cloudsToggle = document.getElementById("clouds-toggle");
  const enabledToggle = document.getElementById("enabled-toggle");
  const pillButtons = Array.from(document.querySelectorAll(".pill-btn"));

  const PREVIEW_CSS_W = 304;
  const PREVIEW_CSS_H = 88;
  const PREVIEW_HORIZON_Y = 44;

  // Setup crisp HiDPI canvas matching exact CSS dimensions (uniform 1:1 coordinates = round sun!)
  function setupHiDpiCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    previewCanvas.width = Math.round(PREVIEW_CSS_W * dpr);
    previewCanvas.height = Math.round(PREVIEW_CSS_H * dpr);
    previewCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  setupHiDpiCanvas();

  // Preload seamless photographic ocean strips (800px wide covers the 304px preview with zero tiling seam)
  const dayOceanImg = new Image();
  dayOceanImg.src = "../assets/ocean-day.png";
  const nightOceanImg = new Image();
  nightOceanImg.src = "../assets/ocean-night.png";

  // Preload realistic moving cloud strips and snapshot frame 0 into seamless static
  // offscreen canvases so the popup glides smoothly at 60fps with zero APNG tick conflict.
  const dayCloudImg = new Image();
  dayCloudImg.src = "../assets/clouds-day.png";
  const nightCloudImg = new Image();
  nightCloudImg.src = "../assets/clouds-night.png";
  let dayCloudStrip = null;
  let nightCloudStrip = null;

  function buildSeamlessPreviewStrip(img) {
    const TILE_W = 1200;
    const FADE_W = 160;
    const SRC_X = 200;
    const H = PREVIEW_HORIZON_Y;
    if (!img.complete || img.naturalWidth < SRC_X + TILE_W + FADE_W) {
      return null;
    }
    const temp = document.createElement("canvas");
    temp.width = TILE_W + FADE_W;
    temp.height = H;
    const tCtx = temp.getContext("2d");
    tCtx.drawImage(img, SRC_X, 0, TILE_W + FADE_W, H, 0, 0, TILE_W + FADE_W, H);
    const fullData = tCtx.getImageData(0, 0, TILE_W + FADE_W, H).data;

    const strip = document.createElement("canvas");
    strip.width = TILE_W;
    strip.height = H;
    const sCtx = strip.getContext("2d");
    const out = sCtx.createImageData(TILE_W, H);
    const dst = out.data;
    const fullStride = (TILE_W + FADE_W) * 4;
    const dstStride = TILE_W * 4;

    for (let y = 0; y < H; y++) {
      const fRow = y * fullStride;
      const dRow = y * dstStride;
      for (let x = 0; x < TILE_W; x++) {
        const di = dRow + x * 4;
        const si = fRow + x * 4;
        if (x < FADE_W) {
          const ti = fRow + (TILE_W + x) * 4;
          const t = x / FADE_W;
          dst[di + 0] = Math.round(fullData[ti + 0] * (1 - t) + fullData[si + 0] * t);
          dst[di + 1] = Math.round(fullData[ti + 1] * (1 - t) + fullData[si + 1] * t);
          dst[di + 2] = Math.round(fullData[ti + 2] * (1 - t) + fullData[si + 2] * t);
          dst[di + 3] = Math.round(fullData[ti + 3] * (1 - t) + fullData[si + 3] * t);
        } else {
          dst[di + 0] = fullData[si + 0];
          dst[di + 1] = fullData[si + 1];
          dst[di + 2] = fullData[si + 2];
          dst[di + 3] = fullData[si + 3];
        }
      }
    }
    sCtx.putImageData(out, 0, 0);
    return strip;
  }

  let prefs = { ...Engine.DEFAULT_PREFS };
  let lastFastSend = 0;
  let commitTimer = null;
  let previewStart = performance.now();

  function rgbCss(rgb, alpha = 1) {
    if (alpha >= 1) {
      return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
  }

  function updateUI() {
    const minutes = Engine.getEffectiveMinutes(prefs);
    const state = Engine.computeSolarState(minutes, 1600);

    popupRoot.dataset.period = state.isDay ? "day" : "night";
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

    cloudsToggle.checked = prefs.showClouds;
    enabledToggle.checked = prefs.enabled;
  }

  /**
   * Renders the popup mini preview in uniform 1:1 CSS pixels so the sun is always
   * a crisp, undistorted circle and the ocean texture has zero tiling seams.
   */
  function drawPopupPreview() {
    const minutes = Engine.getEffectiveMinutes(prefs);
    const state = Engine.computeSolarState(minutes, 1600);
    const p = state.palette;
    const W = PREVIEW_CSS_W;
    const H = PREVIEW_CSS_H;
    const HY = PREVIEW_HORIZON_Y;

    previewCtx.clearRect(0, 0, W, H);

    // 1. Ocean strip (centered source crop from 800px wide ocean PNG => zero vertical seams)
    const oceanImg = state.isDay ? dayOceanImg : nightOceanImg;
    if (oceanImg.complete && oceanImg.naturalWidth > 0) {
      const srcW = Math.min(oceanImg.naturalWidth, 560);
      const srcX = Math.round((oceanImg.naturalWidth - srcW) * 0.5);
      const srcSeaY = Engine.HORIZON_Y;
      const srcSeaH = Math.round((H - HY) * (srcW / W));
      previewCtx.drawImage(oceanImg, srcX, srcSeaY, srcW, srcSeaH, 0, HY, W, H - HY);
    } else {
      const fallbackSea = previewCtx.createLinearGradient(0, HY, 0, H);
      fallbackSea.addColorStop(0, state.isDay ? "#1852ad" : "#0a1c42");
      fallbackSea.addColorStop(1, state.isDay ? "#081e4c" : "#040b1d");
      previewCtx.fillStyle = fallbackSea;
      previewCtx.fillRect(0, HY, W, H - HY);
    }

    // 2. Sky gradient above horizon
    const skyGrad = previewCtx.createLinearGradient(0, 0, 0, HY);
    skyGrad.addColorStop(0, rgbCss(p.skyTop));
    skyGrad.addColorStop(0.58, rgbCss(p.skyMid));
    skyGrad.addColorStop(1, rgbCss(p.skyHorizon));
    previewCtx.fillStyle = skyGrad;
    previewCtx.fillRect(0, 0, W, HY);

    // 3. Stars at night (sparse & crisp matching the theme sky)
    if (!state.isDay && oceanImg.complete && oceanImg.naturalWidth > 0) {
      previewCtx.drawImage(oceanImg, 120, 0, W, Engine.HORIZON_Y, 0, 0, W, HY);
    }

    // 4. Subtle dashed solar arc path during daytime
    if (state.isDay) {
      previewCtx.save();
      previewCtx.beginPath();
      previewCtx.rect(0, 0, W, HY);
      previewCtx.clip();
      previewCtx.setLineDash([2.5, 3.5]);
      previewCtx.strokeStyle = "rgba(255, 240, 210, 0.24)";
      previewCtx.lineWidth = 1;
      previewCtx.beginPath();
      for (let i = 0; i <= 32; i++) {
        const u = i / 32;
        const elev = Math.sin(Math.PI * u);
        const ax = W * (0.14 + 0.72 * u);
        const ay = (HY + 14) - 41 * Math.pow(elev, 0.56);
        if (i === 0) previewCtx.moveTo(ax, ay);
        else previewCtx.lineTo(ax, ay);
      }
      previewCtx.stroke();
      previewCtx.restore();
    }

    // 5. Perfectly round sun with atmospheric corona & wave-matched golden water reflection
    if (state.isDay && state.bodyRadius > 0) {
      const t = (state.bodyX - state.visibleLeft - state.viewportWidth * 0.18) / (state.viewportWidth * 0.57);
      const tClamped = Math.max(0, Math.min(1, t));
      const elev = Math.sin(Math.PI * tClamped);
      const sunX = W * (0.14 + 0.72 * tClamped);
      const sunY = (HY + 14) - 41 * Math.pow(elev, 0.56);
      const sunR = 11.5 + 2 * (1 - elev);
      const visibility = Math.max(0, Math.min(1, (HY + sunR * 1.15 - sunY) / (sunR * 1.1)));

      if (visibility > 0.01) {
        // Sky glow + crisp round sun disc clipped at the horizon
        previewCtx.save();
        previewCtx.beginPath();
        previewCtx.rect(0, 0, W, HY);
        previewCtx.clip();

        const haloR = sunR * (elev < 0.45 ? 3.8 : 3.2);
        const haloGrad = previewCtx.createRadialGradient(sunX, sunY, sunR * 0.25, sunX, sunY, haloR);
        haloGrad.addColorStop(0, rgbCss(p.halo, 0.65 * visibility));
        haloGrad.addColorStop(0.45, rgbCss(p.halo, 0.22 * visibility));
        haloGrad.addColorStop(1, rgbCss(p.skyHorizon, 0));
        previewCtx.fillStyle = haloGrad;
        previewCtx.beginPath();
        previewCtx.arc(sunX, sunY, haloR, 0, Math.PI * 2);
        previewCtx.fill();

        const sunGrad = previewCtx.createRadialGradient(
          sunX, sunY - sunR * 0.18, sunR * 0.12,
          sunX, sunY, sunR
        );
        sunGrad.addColorStop(0, "#ffffff");
        sunGrad.addColorStop(0.75, rgbCss(p.glintCore));
        sunGrad.addColorStop(1, rgbCss(p.halo));
        previewCtx.fillStyle = sunGrad;
        previewCtx.beginPath();
        previewCtx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
        previewCtx.fill();
        previewCtx.restore();

        // Warm golden reflection shimmer on the water directly beneath the sun
        previewCtx.save();
        previewCtx.beginPath();
        previewCtx.rect(0, HY, W, H - HY);
        previewCtx.clip();

        previewCtx.save();
        previewCtx.translate(sunX, HY + 1);
        previewCtx.scale(2.1, 1);
        const glow = previewCtx.createRadialGradient(0, 0, 2, 0, 0, 32);
        glow.addColorStop(0, `rgba(255, 224, 152, ${(0.28 * visibility).toFixed(3)})`);
        glow.addColorStop(0.45, `rgba(255, 134, 38, ${(0.12 * visibility).toFixed(3)})`);
        glow.addColorStop(1, "rgba(255, 110, 20, 0)");
        previewCtx.fillStyle = glow;
        previewCtx.beginPath();
        previewCtx.arc(0, 0, 32, 0, Math.PI * 2);
        previewCtx.fill();
        previewCtx.restore();

        // Crisp broken-water golden glint lines
        const rows = 10;
        for (let r = 0; r < rows; r++) {
          const d = r / (rows - 1);
          const ry = HY + 2 + d * 34;
          const halfW = (sunR * 0.95) * (1 - d * 0.45) + d * 14 * (elev < 0.45 ? 1.2 : 0.85);
          const alpha = 0.52 * visibility * (1 - d * 0.72);
          const g = previewCtx.createLinearGradient(sunX - halfW, ry, sunX + halfW, ry);
          const col = r < 4 ? p.glintCore : p.glintWarm;
          g.addColorStop(0, rgbCss(col, 0));
          g.addColorStop(0.5, rgbCss(col, alpha));
          g.addColorStop(1, rgbCss(col, 0));
          previewCtx.fillStyle = g;
          previewCtx.fillRect(sunX - halfW, ry, halfW * 2, 1.0 + d * 0.8);
        }
        previewCtx.restore();
      }
    }

    // 5b. Realistic drifting clouds in front of the sun / stars when enabled
    if (prefs.showClouds) {
      const strip = state.isDay ? dayCloudStrip : nightCloudStrip;
      const fallbackImg = state.isDay ? dayCloudImg : nightCloudImg;
      const cloudSource = strip || (fallbackImg.complete && fallbackImg.naturalWidth > 0 ? fallbackImg : null);
      if (cloudSource) {
        const cw = cloudSource.width || cloudSource.naturalWidth;
        const elapsedSec = (performance.now() - previewStart) / 1000;
        const driftX = -(((elapsedSec * 4.5) + 180) % cw);
        previewCtx.save();
        previewCtx.beginPath();
        previewCtx.rect(0, 0, W, HY);
        previewCtx.clip();
        for (let tx = driftX; tx < W; tx += cw) {
          previewCtx.drawImage(cloudSource, tx, 0, cw, HY);
        }
        previewCtx.restore();
      }
    }

    // 6. Crisp horizon highlight line
    const rim = previewCtx.createLinearGradient(0, HY, W, HY);
    if (state.isDay) {
      const t = Math.max(0, Math.min(1, (state.bodyX - state.visibleLeft - state.viewportWidth * 0.18) / (state.viewportWidth * 0.57)));
      const u = Math.max(0.08, Math.min(0.92, 0.14 + 0.72 * t));
      rim.addColorStop(0, rgbCss(p.halo, 0.25));
      rim.addColorStop(Math.max(0, u - 0.16), rgbCss(p.halo, 0.5));
      rim.addColorStop(u, "rgba(255, 248, 224, 0.92)");
      rim.addColorStop(Math.min(1, u + 0.16), rgbCss(p.halo, 0.5));
      rim.addColorStop(1, rgbCss(p.halo, 0.25));
    } else {
      rim.addColorStop(0, "rgba(72, 118, 182, 0.34)");
      rim.addColorStop(1, "rgba(72, 118, 182, 0.34)");
    }
    previewCtx.fillStyle = rim;
    previewCtx.fillRect(0, HY - 0.5, W, 1.2);
  }

  function renderPreviewLoop() {
    drawPopupPreview();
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

  cloudsToggle.addEventListener("change", () => {
    saveAndApplyFull({ showClouds: cloudsToggle.checked });
  });

  enabledToggle.addEventListener("change", () => {
    saveAndApplyFull({ enabled: enabledToggle.checked });
  });

  dayOceanImg.addEventListener("load", drawPopupPreview);
  nightOceanImg.addEventListener("load", drawPopupPreview);
  dayCloudImg.addEventListener("load", () => {
    dayCloudStrip = buildSeamlessPreviewStrip(dayCloudImg);
    drawPopupPreview();
  });
  nightCloudImg.addEventListener("load", () => {
    nightCloudStrip = buildSeamlessPreviewStrip(nightCloudImg);
    drawPopupPreview();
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
