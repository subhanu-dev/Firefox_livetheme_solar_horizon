# Solar Horizon Live Theme (Firefox MV3)

A live Firefox theme built to **Mozilla Add-ons Store (AMO)** standards. It styles only Firefox's native tab strip, URL/search bar, and sidebar via `browser.theme.update()` with a layered design:

- **Ocean layer (`assets/ocean-day.png`, `assets/ocean-night.png`)**: a perfectly **still** full-height (`800×1800`) photographic ocean spanning the search bar and vertical sidebar (`repeat-x`).
- **Sky & Sun layer**: a lightweight live-rendered sky with the **Sun**, whose position follows the time of day, plus wave-crest-aligned golden refraction on the water beneath it.
- **Optional Moving clouds layer (`assets/clouds-day.png`, `assets/clouds-night.png`)**: slow, realistic, multi-directional cloud formations of varied sizes and shapes that drift across the sky and softly veil the sun (and stars at night). Toggle it anytime from the toolbar popup.

## Behaviour

- The horizon sits at **`y = 44px`**, the exact divider between the tab strip and the search bar.
- **Day (05:20 – 18:55):** the sun travels from 18% (left) → high midday → 75% (right) across the search bar width, rising and setting through the translucent search bar.
- **Night:** no moon. A dark-mode sky (`#04060d`) with a sparse, realistic field of 46 stars (mostly faint, a few bright, dimmer near the horizon). Nine of them scintillate briefly now and then. The sea is a dark, still midnight navy.
- **Toolbar popup:** crisp HiDPI 1:1 horizon preview with an undistorted circular sun, dashed solar arc path, time presets, custom day-to-night slider, and a **Moving clouds** toggle.
- There are no water-motion modes: the sea is always still.

## Reload in Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Reload** next to **Solar Horizon Live Theme**.
3. Use the toolbar popup to pick **Auto**, **Sunrise**, **Afternoon**, **Sunset** or **Night**, or scrub the time slider.

## AMO packaging

Only run when you want a submission build (see `GEMINI.md`):

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File "c:\web-dev\browser extension\scripts\build-amo-package.ps1"
```
