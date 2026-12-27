(() => {
  "use strict";

  const BANNER_HEIGHT = 200;
  // Exact pixel boundary in Firefox between #TabsToolbar (y = 0..43) and #nav-bar (y = 44..85).
  const HORIZON_Y = 44;

  const DEFAULT_PREFS = Object.freeze({
    enabled: true,
    timeMode: "auto",      // "auto" | "manual"
    manualMinutes: 1090,   // 18:10 (Golden Sunset)
    showClouds: true
  });

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(c1, c2, t) {
    const k = clamp(t, 0, 1);
    return [
      Math.round(lerp(c1[0], c2[0], k)),
      Math.round(lerp(c1[1], c2[1], k)),
      Math.round(lerp(c1[2], c2[2], k))
    ];
  }

  function rgbCss(rgb, alpha = 1) {
    if (alpha >= 1) {
      return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
  }

  function rgbHex(rgb) {
    const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
    return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
  }

  function normalizePrefs(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const enabled = typeof src.enabled === "boolean" ? src.enabled : DEFAULT_PREFS.enabled;
    const timeMode = src.timeMode === "manual" ? "manual" : "auto";
    const parsedMin = Number(src.manualMinutes);
    const manualMinutes = Number.isFinite(parsedMin)
      ? clamp(Math.round(parsedMin), 0, 1439)
      : DEFAULT_PREFS.manualMinutes;
    const showClouds = typeof src.showClouds === "boolean" ? src.showClouds : DEFAULT_PREFS.showClouds;

    return { enabled, timeMode, manualMinutes, showClouds };
  }

  function getEffectiveMinutes(prefsInput) {
    const prefs = normalizePrefs(prefsInput);
    if (prefs.timeMode === "manual") {
      return prefs.manualMinutes;
    }
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }

  function formatTimeLabel(minutesOfDay) {
    const total = ((Math.round(minutesOfDay) % 1440) + 1440) % 1440;
    const h24 = Math.floor(total / 60);
    const m = total % 60;
    const period = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${String(m).padStart(2, "0")} ${period}`;
  }

  // Solar sky & optical light color keyframes across 24 hours (in minutes)
  const PALETTE_STOPS = [
    {
      min: 0,
      skyTop: [4, 6, 13],
      skyMid: [7, 11, 24],
      skyHorizon: [11, 21, 46],
      halo: [160, 212, 255],
      glintCore: [224, 244, 255],
      glintWarm: [96, 182, 255],
      accent: [82, 174, 255],
      starAlpha: 1.0,
      seaTintAlpha: 0.0
    },
    {
      min: 280, // 04:40 starry dark night
      skyTop: [4, 6, 13],
      skyMid: [7, 11, 24],
      skyHorizon: [11, 21, 46],
      halo: [160, 212, 255],
      glintCore: [224, 244, 255],
      glintWarm: [96, 182, 255],
      accent: [82, 174, 255],
      starAlpha: 1.0,
      seaTintAlpha: 0.0
    },
    {
      min: 310, // 05:10 pre-dawn transition
      skyTop: [14, 18, 46],
      skyMid: [46, 26, 58],
      skyHorizon: [122, 46, 48],
      halo: [248, 156, 98],
      glintCore: [255, 228, 202],
      glintWarm: [232, 138, 86],
      accent: [235, 130, 82],
      starAlpha: 0.42,
      seaTintAlpha: 0.08
    },
    {
      min: 345, // 05:45 sunrise
      skyTop: [168, 34, 14],
      skyMid: [236, 78, 20],
      skyHorizon: [255, 148, 56],
      halo: [255, 196, 108],
      glintCore: [255, 248, 224],
      glintWarm: [255, 156, 62],
      accent: [255, 168, 76],
      starAlpha: 0,
      seaTintAlpha: 0.12
    },
    {
      min: 540, // 09:00 morning
      skyTop: [214, 54, 9],
      skyMid: [242, 84, 14],
      skyHorizon: [255, 138, 36],
      halo: [255, 212, 124],
      glintCore: [255, 252, 236],
      glintWarm: [255, 186, 96],
      accent: [255, 196, 98],
      starAlpha: 0,
      seaTintAlpha: 0.06
    },
    {
      min: 750, // 12:30 midday / afternoon
      skyTop: [217, 56, 8],
      skyMid: [244, 86, 14],
      skyHorizon: [255, 130, 30],
      halo: [255, 222, 138],
      glintCore: [255, 253, 244],
      glintWarm: [255, 202, 114],
      accent: [255, 218, 128],
      starAlpha: 0,
      seaTintAlpha: 0.04
    },
    {
      min: 960, // 16:00 late afternoon
      skyTop: [208, 46, 8],
      skyMid: [238, 74, 12],
      skyHorizon: [255, 118, 24],
      halo: [255, 196, 102],
      glintCore: [255, 248, 224],
      glintWarm: [255, 162, 72],
      accent: [255, 174, 86],
      starAlpha: 0,
      seaTintAlpha: 0.08
    },
    {
      min: 1090, // 18:10 golden sunset
      skyTop: [184, 34, 6],
      skyMid: [232, 61, 9],
      skyHorizon: [255, 104, 16],
      halo: [255, 186, 94],
      glintCore: [255, 244, 212],
      glintWarm: [255, 142, 52],
      accent: [255, 196, 112],
      starAlpha: 0,
      seaTintAlpha: 0.14
    },
    {
      min: 1140, // 19:00 dusk bridge
      skyTop: [16, 22, 54],
      skyMid: [66, 28, 56],
      skyHorizon: [146, 52, 34],
      halo: [224, 134, 92],
      glintCore: [238, 232, 255],
      glintWarm: [166, 182, 255],
      accent: [120, 178, 255],
      starAlpha: 0.45,
      seaTintAlpha: 0.08
    },
    {
      min: 1180, // 19:40 starry dark night
      skyTop: [4, 6, 13],
      skyMid: [7, 11, 24],
      skyHorizon: [11, 21, 46],
      halo: [160, 212, 255],
      glintCore: [224, 244, 255],
      glintWarm: [96, 182, 255],
      accent: [82, 174, 255],
      starAlpha: 1.0,
      seaTintAlpha: 0.0
    },
    {
      min: 1440,
      skyTop: [4, 6, 13],
      skyMid: [7, 11, 24],
      skyHorizon: [11, 21, 46],
      halo: [160, 212, 255],
      glintCore: [224, 244, 255],
      glintWarm: [96, 182, 255],
      accent: [82, 174, 255],
      starAlpha: 1.0,
      seaTintAlpha: 0.0
    }
  ];

  function samplePalette(minutesOfDay) {
    const m = ((minutesOfDay % 1440) + 1440) % 1440;
    let a = PALETTE_STOPS[0];
    let b = PALETTE_STOPS[PALETTE_STOPS.length - 1];
    for (let i = 0; i < PALETTE_STOPS.length - 1; i++) {
      if (m >= PALETTE_STOPS[i].min && m <= PALETTE_STOPS[i + 1].min) {
        a = PALETTE_STOPS[i];
        b = PALETTE_STOPS[i + 1];
        break;
      }
    }
    const span = Math.max(1, b.min - a.min);
    const t = clamp((m - a.min) / span, 0, 1);

    return {
      skyTop: lerpRgb(a.skyTop, b.skyTop, t),
      skyMid: lerpRgb(a.skyMid, b.skyMid, t),
      skyHorizon: lerpRgb(a.skyHorizon, b.skyHorizon, t),
      halo: lerpRgb(a.halo, b.halo, t),
      glintCore: lerpRgb(a.glintCore, b.glintCore, t),
      glintWarm: lerpRgb(a.glintWarm, b.glintWarm, t),
      accent: lerpRgb(a.accent, b.accent, t),
      starAlpha: lerp(a.starAlpha, b.starAlpha, t),
      seaTintAlpha: lerp(a.seaTintAlpha, b.seaTintAlpha, t)
    };
  }

  function getPhaseLabel(minutesOfDay) {
    const m = ((minutesOfDay % 1440) + 1440) % 1440;
    if (m >= 315 && m < 450) return "Sunrise";
    if (m >= 450 && m < 690) return "Morning";
    if (m >= 690 && m < 870) return "Midday";
    if (m >= 870 && m < 1020) return "Afternoon";
    if (m >= 1020 && m < 1140) return "Golden Sunset";
    if (m >= 1140 && m < 1185) return "Dusk";
    return "Starry Night";
  }

  /**
   * Computes celestial position (Sun by day, Moon by night) aligned with the
   * Firefox Search Bar (#urlbar) horizontal span (18%..75% of window width)
   * and exact #TabsToolbar / #nav-bar divider (HORIZON_Y = 44).
   */
  function computeSolarState(minutesOfDay, rawViewportWidth = 1600) {
    const minutes = ((minutesOfDay % 1440) + 1440) % 1440;
    const viewportWidth = clamp(Math.round(rawViewportWidth || 1600), 800, 2600);
    const bannerWidth = clamp(Math.max(1920, viewportWidth), 1920, 2800);
    const visibleLeft = bannerWidth - viewportWidth;
    const visibleRight = bannerWidth;

    const palette = samplePalette(minutes);
    const phaseLabel = getPhaseLabel(minutes);

    const DAY_START = 320;  // 05:20
    const DAY_END = 1135;   // 18:55
    const isDay = minutes >= DAY_START && minutes <= DAY_END;
    const bodyType = isDay ? "sun" : "none";

    let bodyX;
    let bodyY;
    let bodyRadius;
    let elevation;

    if (isDay) {
      const t = (minutes - DAY_START) / (DAY_END - DAY_START); // 0..1 East -> West
      elevation = Math.sin(Math.PI * t);
      // 18%..75% aligns directly with the Search Bar (#urlbar) width
      bodyX = visibleLeft + viewportWidth * (0.18 + 0.57 * t);
      // Rises smoothly through y=44 horizon at 06:05, peaks at y=16 midday, sets through y=44 at 18:10
      bodyY = 71 - 55 * Math.pow(elevation, 0.46);
      bodyRadius = 21 + 4 * (1 - elevation);
    } else {
      // Night: no moon — only blinking stars (rendered inside ocean-night-*.png)
      elevation = 0;
      bodyX = visibleLeft + viewportWidth * 0.5;
      bodyY = 90;
      bodyRadius = 0;
    }

    const oceanAsset = isDay ? "assets/ocean-day.png" : "assets/ocean-night.png";
    const cloudAsset = isDay ? "assets/clouds-day.png" : "assets/clouds-night.png";

    const themeColors = isDay
      ? {
          frame: "#081e4c",
          frame_inactive: "#06163a",
          tab_background_text: "#fff7f0",
          tab_text: "#ffffff",
          tab_selected: "rgba(8, 22, 54, 0.72)",
          tab_background_separator: "rgba(255, 255, 255, 0.24)",
          tab_line: rgbHex(palette.accent),
          tab_loading: rgbHex(palette.accent),
          // Transparent toolbar so the real photographic ocean fills 100% of #nav-bar cleanly at y=44
          toolbar: "rgba(0, 0, 0, 0)",
          toolbar_top_separator: "rgba(255, 214, 170, 0.0)",
          toolbar_text: "#ffffff",
          toolbar_bottom_separator: "rgba(255, 255, 255, 0.14)",
          // Translucent glass search bar so the setting sun glow shines right through it
          toolbar_field: "rgba(6, 20, 56, 0.38)",
          toolbar_field_text: "#ffffff",
          toolbar_field_border: rgbCss(palette.accent, 0.28),
          toolbar_field_focus: "rgba(6, 18, 52, 0.78)",
          toolbar_field_text_focus: "#ffffff",
          toolbar_field_border_focus: rgbHex(palette.accent),
          toolbar_field_highlight: rgbCss(palette.accent, 0.42),
          toolbar_field_highlight_text: "#ffffff",
          icons: "#fff8f3",
          icons_attention: rgbHex(palette.accent),
          popup: "#0b2048",
          popup_text: "#f4f7ff",
          popup_border: "rgba(255, 255, 255, 0.16)",
          popup_highlight: rgbCss(palette.accent, 0.32),
          popup_highlight_text: "#ffffff",
          sidebar: "#081e4c",
          sidebar_text: "#eef4ff",
          sidebar_border: "rgba(255, 255, 255, 0.12)",
          sidebar_highlight: rgbCss(palette.accent, 0.30),
          sidebar_highlight_text: "#ffffff",
          ntp_background: "#0b214a",
          ntp_text: "#f5f8ff"
        }
      : {
          frame: "#040b1d",
          frame_inactive: "#030816",
          tab_background_text: "#c8d4ea",
          tab_text: "#ffffff",
          tab_selected: "rgba(18, 36, 72, 0.86)",
          tab_background_separator: "rgba(140, 185, 255, 0.18)",
          tab_line: "#52aeff",
          tab_loading: "#52aeff",
          toolbar: "rgba(0, 0, 0, 0)",
          toolbar_top_separator: "rgba(130, 205, 255, 0.0)",
          toolbar_text: "#f4f8ff",
          toolbar_bottom_separator: "rgba(70, 115, 175, 0.16)",
          // Dark obsidian-glass search bar blending naturally into the dark night sea
          toolbar_field: "rgba(3, 7, 16, 0.64)",
          toolbar_field_text: "#ffffff",
          toolbar_field_border: "rgba(82, 138, 210, 0.24)",
          toolbar_field_focus: "rgba(4, 10, 24, 0.88)",
          toolbar_field_text_focus: "#ffffff",
          toolbar_field_border_focus: "#5cb3ff",
          toolbar_field_highlight: "rgba(82, 174, 255, 0.42)",
          toolbar_field_highlight_text: "#ffffff",
          icons: "#eef5ff",
          icons_attention: "#5cb3ff",
          popup: "#070c1a",
          popup_text: "#eef4ff",
          popup_border: "rgba(110, 175, 255, 0.22)",
          popup_highlight: "rgba(64, 152, 255, 0.28)",
          popup_highlight_text: "#ffffff",
          sidebar: "#040b1d",
          sidebar_text: "#dde8fb",
          sidebar_border: "rgba(110, 175, 255, 0.14)",
          sidebar_highlight: "rgba(64, 152, 255, 0.28)",
          sidebar_highlight_text: "#ffffff",
          ntp_background: "#050811",
          ntp_text: "#eef4ff"
        };

    return {
      minutes,
      timeLabel: formatTimeLabel(minutes),
      phaseLabel,
      isDay,
      bodyType,
      hasSun: isDay,
      hasMoon: false,
      elevation,
      bannerWidth,
      bannerHeight: BANNER_HEIGHT,
      horizonY: HORIZON_Y,
      viewportWidth,
      visibleLeft,
      visibleRight,
      bodyX,
      bodyY,
      bodyRadius,
      sunX: bodyX,
      sunY: bodyY,
      sunRadius: isDay ? bodyRadius : 0,
      moonX: bodyX,
      moonY: bodyY,
      moonRadius: 0,
      oceanAsset,
      cloudAsset,
      palette,
      themeColors
    };
  }

  // Deterministic pseudo-random generator
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const STAR_TINTS = [
    [255, 255, 255],
    [207, 231, 255],
    [255, 241, 214]
  ];

  const NIGHT_STARS = (() => {
    const rand = mulberry32(2026);
    const list = [];
    for (let i = 0; i < 120; i++) {
      list.push({
        u: rand(),
        v: rand(),
        r: 0.55 + rand() * 0.9,
        baseAlpha: 0.48 + rand() * 0.52,
        cross: i < 7,
        tint: STAR_TINTS[i % STAR_TINTS.length]
      });
    }
    return list;
  })();

  // Deterministic broken-water reflection wavelets anchored dynamically under the Sun / Moon
  const REFRACTION_WAVELETS = (() => {
    const rand = mulberry32(5150);
    const list = [];
    for (let i = 0; i < 135; i++) {
      list.push({
        depth: Math.pow(rand(), 1.35),
        uOffset: rand() + rand() - 1, // triangular distribution weighted toward center
        widthNorm: 0.35 + rand() * 0.95,
        intensity: 0.45 + rand() * 0.55
      });
    }
    list.sort((a, b) => a.depth - b.depth);
    return list;
  })();

  /**
   * Paints the top sky + live Sun/Moon layer (`y = 0..44`) and ONLY soft,
   * transparent optical water bloom below `y = 44` so the packaged photographic
   * ocean APNG (`additional_backgrounds[0]`) rolls seamlessly underneath.
   */
  function paintSkyAndWaterGlow(ctx, state, options = {}) {
    const W = state.bannerWidth;
    const H = state.bannerHeight;
    const HY = state.horizonY;
    const p = state.palette;
    const scaleX = options.scaleX || 1;
    const scaleY = options.scaleY || 1;
    const isLowBody = state.elevation < 0.45;
    const bodyVisibility = state.bodyRadius > 0
      ? clamp((HY + state.bodyRadius * 1.15 - state.bodyY) / (state.bodyRadius * 1.1), 0, 1)
      : 0;
    // At full night the starry sky (with a few scintillating stars) lives inside ocean-night.png (y = 0..43)
    const nightSkyFromAsset = !state.isDay && p.starAlpha >= 0.99;
    const skyAlpha = state.isDay ? 1 : clamp(1 - p.starAlpha * 0.88, 0, 1);

    ctx.save();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.scale(scaleX, scaleY);

    // Optional preview ocean image (used only inside the popup mini <canvas>)
    if (options.previewOceanImg && options.previewOceanImg.complete && options.previewOceanImg.naturalWidth > 0) {
      const img = options.previewOceanImg;
      const tileW = img.naturalWidth;
      const cropH = Math.min(H, img.naturalHeight);
      for (let tx = 0; tx < W; tx += tileW) {
        ctx.drawImage(img, 0, 0, tileW, cropH, tx, 0, tileW, cropH);
      }
    }

    // 1. Opaque Sky Gradient (`y = 0..44`) — skipped at full night so animated stars show through
    if (!nightSkyFromAsset) {
      ctx.save();
      ctx.globalAlpha = skyAlpha;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, HY);
      skyGrad.addColorStop(0, rgbCss(p.skyTop));
      skyGrad.addColorStop(0.58, rgbCss(p.skyMid));
      skyGrad.addColorStop(1, rgbCss(p.skyHorizon));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, HY);
      ctx.restore();
    }

    // 2. Faint transition stars in the dawn/dusk day window (night stars come from the APNG)
    if (state.isDay && p.starAlpha > 0.02) {
      for (let i = 0; i < NIGHT_STARS.length; i++) {
        const s = NIGHT_STARS[i];
        const sx = s.u * W;
        const sy = 3 + s.v * (HY - 6);

        // Hide stars sitting behind the crescent moon disc
        if (state.bodyType === "moon") {
          const dx = sx - state.bodyX;
          const dy = sy - state.bodyY;
          if (dx * dx + dy * dy < (state.bodyRadius + 4) * (state.bodyRadius + 4)) {
            continue;
          }
        }

        const alpha = clamp(p.starAlpha * s.baseAlpha, 0, 1);
        ctx.fillStyle = rgbCss(s.tint, alpha);
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();

        if (s.cross) {
          const arm = s.r * 3.4;
          ctx.strokeStyle = rgbCss(s.tint, alpha * 0.52);
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.moveTo(sx - arm, sy);
          ctx.lineTo(sx + arm, sy);
          ctx.moveTo(sx, sy - arm);
          ctx.lineTo(sx, sy + arm);
          ctx.stroke();
        }
      }
    }

    // 3. Soft Atmospheric Corona & Sun / Crescent Moon (clipped sharply at y = 44)
    if (bodyVisibility > 0.01) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, HY);
      ctx.clip();

      const haloR = state.bodyRadius * (state.isDay ? (isLowBody ? 4.4 : 3.6) : 3.2);
      const haloGrad = ctx.createRadialGradient(
        state.bodyX, state.bodyY, state.bodyRadius * 0.28,
        state.bodyX, state.bodyY, haloR
      );
      haloGrad.addColorStop(0, rgbCss(p.halo, (state.isDay ? 0.62 : 0.36) * bodyVisibility));
      haloGrad.addColorStop(0.45, rgbCss(p.halo, (state.isDay ? 0.22 : 0.12) * bodyVisibility));
      haloGrad.addColorStop(1, rgbCss(p.skyHorizon, 0));
      ctx.fillStyle = haloGrad;
      ctx.fillRect(state.bodyX - haloR, 0, haloR * 2, HY);

      if (state.bodyType === "sun") {
        const sunGrad = ctx.createRadialGradient(
          state.bodyX, state.bodyY - state.bodyRadius * 0.18, state.bodyRadius * 0.1,
          state.bodyX, state.bodyY, state.bodyRadius
        );
        sunGrad.addColorStop(0, "#ffffff");
        sunGrad.addColorStop(0.76, rgbCss(p.glintCore));
        sunGrad.addColorStop(1, rgbCss(p.halo));
        ctx.fillStyle = sunGrad;
        ctx.beginPath();
        ctx.arc(state.bodyX, state.bodyY, state.bodyRadius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Ivory crescent moon matching the dark sky behind it
        ctx.fillStyle = "#eef6ff";
        ctx.beginPath();
        ctx.arc(state.bodyX, state.bodyY, state.bodyRadius, 0, Math.PI * 2);
        ctx.fill();

        const cutoutGrad = ctx.createLinearGradient(0, 0, 0, HY);
        cutoutGrad.addColorStop(0, rgbCss(p.skyTop));
        cutoutGrad.addColorStop(0.58, rgbCss(p.skyMid));
        cutoutGrad.addColorStop(1, rgbCss(p.skyHorizon));
        ctx.fillStyle = cutoutGrad;
        ctx.beginPath();
        ctx.arc(
          state.bodyX + state.bodyRadius * 0.38,
          state.bodyY - state.bodyRadius * 0.18,
          state.bodyRadius * 0.86,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Below y = 44: Leave water TRANSPARENT so the still photographic ocean shows underneath!
    //    Paint only ultra-soft optical atmosphere + elliptical subsurface solar/lunar glow.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HY, W, H - HY);
    ctx.clip();

    if (p.seaTintAlpha > 0.01) {
      const seaTint = ctx.createLinearGradient(0, HY, 0, HY + 22);
      seaTint.addColorStop(0, rgbCss(p.skyHorizon, p.seaTintAlpha));
      seaTint.addColorStop(1, rgbCss(p.skyHorizon, 0));
      ctx.fillStyle = seaTint;
      ctx.fillRect(0, HY, W, 22);
    }

    if (bodyVisibility > 0.02) {
      // Subtle ambient subsurface warmth right below the horizon (keeps real wave texture vivid)
      const spreadX = state.isDay ? (isLowBody ? 2.4 : 1.75) : 1.45;
      const glowRadius = 52;
      ctx.save();
      ctx.translate(state.bodyX, HY + 2);
      ctx.scale(spreadX, 1);
      const waterGlow = ctx.createRadialGradient(0, 0, 3, 0, 0, glowRadius);
      if (state.isDay) {
        waterGlow.addColorStop(0, `rgba(255, 224, 152, ${(0.22 * bodyVisibility).toFixed(3)})`);
        waterGlow.addColorStop(0.45, `rgba(255, 134, 38, ${(0.10 * bodyVisibility).toFixed(3)})`);
        waterGlow.addColorStop(1, "rgba(255, 110, 20, 0)");
      } else {
        waterGlow.addColorStop(0, `rgba(145, 195, 245, ${(0.10 * bodyVisibility).toFixed(3)})`);
        waterGlow.addColorStop(0.50, `rgba(60, 115, 190, ${(0.04 * bodyVisibility).toFixed(3)})`);
        waterGlow.addColorStop(1, "rgba(60, 115, 190, 0)");
      }
      ctx.fillStyle = waterGlow;
      ctx.beginPath();
      ctx.arc(0, 0, glowRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Wave-crest-aligned golden shimmer ribbons matching ocean-day.png swell math
      const K1 = (2 * Math.PI * 2) / 800;
      const K2 = (2 * Math.PI * 5) / 800;
      if (state.isDay) {
        const ribbonRows = 14;
        const ribbonSpread = isLowBody ? 96 : 62;
        for (let r = 0; r < ribbonRows; r++) {
          const d = r / (ribbonRows - 1);
          const dy = 1.5 + 52.5 * Math.pow(d, 1.45);
          const wy = HY + dy;
          const halfCone = state.bodyRadius * 0.72 + d * ribbonSpread;
          const perspY = 15 * Math.log(1 + dy * 0.16);
          const segCount = 12;
          const segSpan = (halfCone * 2) / segCount;

          for (let s = 0; s < segCount; s++) {
            const u = -1 + ((s + 0.5) / segCount) * 2;
            const wx = state.bodyX + u * halfCone;
            const wp = 0.9 * Math.sin(wx * K1) + 0.6 * Math.sin(wx * K2 + 1.7);
            const crestWave = Math.max(0, Math.sin(perspY - wp));
            const crestFactor = 0.35 + 0.65 * Math.pow(crestWave, 1.5);
            const radialFalloff = Math.max(0, 1 - Math.abs(u) * 0.92) * (1 - d * 0.72);
            const alpha = clamp(0.34 * bodyVisibility * radialFalloff * crestFactor, 0, 0.42);
            if (alpha < 0.025) {
              continue;
            }
            const yWave = wy + Math.sin(wx * K1) * (0.4 + d * 1.1);
            const segHalf = segSpan * 0.72;
            const color = Math.abs(u) < 0.36 ? p.glintCore : p.glintWarm;
            const rGrad = ctx.createLinearGradient(wx - segHalf, yWave, wx + segHalf, yWave);
            rGrad.addColorStop(0, rgbCss(color, 0));
            rGrad.addColorStop(0.5, rgbCss(color, alpha));
            rGrad.addColorStop(1, rgbCss(color, 0));
            ctx.fillStyle = rGrad;
            ctx.fillRect(wx - segHalf, yWave, segHalf * 2, 1.15 + d * 1.25);
          }
        }
      }

      // Natural broken-water sun refraction wavelets modulated by wave crests
      const maxDepthPx = state.isDay ? 54 : 40;
      const fanSpread = state.isDay ? (isLowBody ? 86 : 54) : 38;
      const waveletCount = state.isDay ? REFRACTION_WAVELETS.length : 65;

      for (let i = 0; i < waveletCount; i++) {
        const w = REFRACTION_WAVELETS[i];
        const dy = 1.2 + w.depth * maxDepthPx;
        const wy = HY + dy;
        const halfCone = state.bodyRadius * 0.55 + w.depth * fanSpread;
        const wx = state.bodyX + w.uOffset * halfCone;
        const wp = 0.9 * Math.sin(wx * K1) + 0.6 * Math.sin(wx * K2 + 1.7);
        const crestWave = Math.max(0, Math.sin(15 * Math.log(1 + dy * 0.16) - wp));
        const crestFactor = 0.35 + 0.65 * Math.pow(crestWave, 1.5);
        const radialFalloff = Math.max(0, 1 - Math.abs(w.uOffset) * 0.88) * (1 - w.depth * 0.72);
        const ww = (2.5 + w.depth * (state.isDay ? 14 : 9)) * w.widthNorm * (0.55 + 0.45 * radialFalloff);
        const wh = 0.85 + w.depth * 0.95;
        const alpha = clamp(
          (state.isDay ? 0.42 : 0.24) * bodyVisibility * radialFalloff * w.intensity * crestFactor,
          0,
          0.42
        );
        if (alpha < 0.03 || ww < 1.2) {
          continue;
        }

        const color = Math.abs(w.uOffset) < 0.38 ? p.glintCore : p.glintWarm;
        const glintGrad = ctx.createLinearGradient(wx - ww, wy, wx + ww, wy);
        glintGrad.addColorStop(0, rgbCss(color, 0));
        glintGrad.addColorStop(0.5, rgbCss(color, alpha));
        glintGrad.addColorStop(1, rgbCss(color, 0));
        ctx.fillStyle = glintGrad;
        ctx.fillRect(wx - ww, wy, ww * 2, wh);
      }
    }
    ctx.restore();

    // 5. Crisp 1px Illuminated Horizon Rim aligned with Search Bar divider (y = 44)
    const rimGrad = ctx.createLinearGradient(0, HY, W, HY);
    const bodyU = clamp(state.bodyX / W, 0.08, 0.92);
    if (state.isDay) {
      rimGrad.addColorStop(0, rgbCss(p.halo, 0.24));
      rimGrad.addColorStop(Math.max(0, bodyU - 0.14), rgbCss(p.halo, 0.48));
      rimGrad.addColorStop(bodyU, `rgba(255, 244, 214, ${(0.42 + 0.46 * bodyVisibility).toFixed(3)})`);
      rimGrad.addColorStop(Math.min(1, bodyU + 0.14), rgbCss(p.halo, 0.48));
      rimGrad.addColorStop(1, rgbCss(p.halo, 0.24));
    } else {
      rimGrad.addColorStop(0, "rgba(72, 118, 182, 0.28)");
      rimGrad.addColorStop(1, "rgba(72, 118, 182, 0.28)");
    }
    ctx.fillStyle = rimGrad;
    ctx.fillRect(0, HY - 0.5, W, 1.5);

    // 6. Subtle left-edge feather into frame color for ultrawide displays
    if (scaleX === 1 && !nightSkyFromAsset) {
      const feather = ctx.createLinearGradient(0, 0, 120, 0);
      feather.addColorStop(0, rgbCss(p.skyTop, skyAlpha));
      feather.addColorStop(1, rgbCss(p.skyTop, 0));
      ctx.fillStyle = feather;
      ctx.fillRect(0, 0, 120, HY);
    }

    ctx.restore();
  }

  /**
   * Renders a lightweight (~20 KB) single-frame sky/sun/moon/glow overlay PNG data URL
   * and stacks it cleanly over the packaged photographic ocean APNG (`additional_backgrounds`).
   */
  async function renderSolarThemeData(prefsInput, viewportWidth) {
    const prefs = normalizePrefs(prefsInput);
    const minutes = getEffectiveMinutes(prefs);
    const state = computeSolarState(minutes, viewportWidth);

    const canvas = document.createElement("canvas");
    canvas.width = state.bannerWidth;
    canvas.height = state.bannerHeight;
    const ctx = canvas.getContext("2d");

    paintSkyAndWaterGlow(ctx, state);

    const overlayDataUrl = canvas.toDataURL("image/png");

    // When clouds are enabled, place the packaged APNG clouds in theme_frame (top layer)
    // so they drift realistically IN FRONT of the live sun / stars.
    if (prefs.showClouds) {
      return {
        state,
        theme: {
          images: {
            theme_frame: state.cloudAsset,
            additional_backgrounds: [overlayDataUrl, state.oceanAsset]
          },
          colors: state.themeColors,
          properties: {
            additional_backgrounds_alignment: ["right top", "left top"],
            additional_backgrounds_tiling: ["no-repeat", "repeat-x"],
            color_scheme: "dark",
            content_color_scheme: "system"
          }
        }
      };
    }

    return {
      state,
      theme: {
        images: {
          theme_frame: overlayDataUrl,
          additional_backgrounds: [state.oceanAsset]
        },
        colors: state.themeColors,
        properties: {
          additional_backgrounds_alignment: ["left top"],
          additional_backgrounds_tiling: ["repeat-x"],
          color_scheme: "dark",
          content_color_scheme: "system"
        }
      }
    };
  }

  globalThis.SolarEngine = {
    BANNER_HEIGHT,
    HORIZON_Y,
    DEFAULT_PREFS,
    normalizePrefs,
    getEffectiveMinutes,
    formatTimeLabel,
    computeSolarState,
    paintSkyAndWaterGlow,
    renderSolarThemeData
  };
})();
