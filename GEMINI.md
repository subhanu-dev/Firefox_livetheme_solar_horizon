# Firefox Add-ons Store (AMO) Compliance Guidelines

This file defines mandatory standards for all future development in `c:\web-dev\browser extension`. Every change MUST remain admissible to **addons.mozilla.org (AMO)** and pass `addons-linter` cleanly.

## 1. Static vs. Dynamic Theme Separation
- **Never** combine a static `"theme"` manifest key with extension scripts, popups, or `"permissions"`.
- Dynamic themes (like **Solar Horizon Live Theme**) must use `manifest_version: 3`, `"permissions": ["theme", ...]`, and `browser.theme.update()` / `browser.theme.reset()`.

## 2. Required `manifest.json` Metadata (Firefox 140+ / MV3)
- `manifest_version`: `3`
- `name`: clear, unique, **≤ 45 characters** (no keyword stuffing).
- `description`: accurate summary matching actual behavior, **≤ 132 characters**.
- `version`: semantic version (`X.Y.Z`) incremented on every release.
- `author`: declared explicitly.
- `browser_specific_settings.gecko`:
  - `id`: permanent lowercase email-style add-on ID (`solar-horizon-theme@chamaka.dev`).
  - `strict_min_version`: `"140.0"` (required for Firefox's built-in `data_collection_permissions` consent support).
  - `data_collection_permissions`: mandatory explicit declaration:
    ```json
    "data_collection_permissions": {
      "required": ["none"]
    }
    ```
    If any data collection is ever added later, update this key accurately and provide a public privacy policy.
- `content_security_policy`:
  ```json
  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'none';"
  }
  ```
- `icons` and `action.default_icon`: provide crisp `48×48`, `96×96`, and `128×128` PNG icons.

## 3. Least-Privilege Permissions
- Request **only** the minimal permissions required by implemented features (currently `["theme", "storage", "alarms"]`).
- Do **not** add `<all_urls>`, `"tabs"`, `"activeTab"`, or `content_scripts` unless strictly necessary for a user-requested feature and clearly disclosed in the listing.

## 4. Security, Privacy & Code Reviewability
- **No remote code execution**: All scripts, styles, and assets must be bundled locally inside the extension package (no CDNs, external fonts, remote scripts, or analytics beacons).
- **No dynamic code evaluation**: Never use `eval()`, `new Function()`, string-based `setTimeout`/`setInterval`, inline `<script>` tags, or inline HTML event handlers (`onclick="..."`).
- **Safe DOM manipulation**: Never assign dynamic strings to `.innerHTML`, `.outerHTML`, or `document.write()` (triggers `addons-linter` `UNSAFE_VAR_ASSIGNMENT`). Always use `document.createElement()` and `.textContent`.
- **Readable source code**: Keep JS/CSS/HTML unminified and unobfuscated so AMO human reviewers can audit every line directly. (If a bundler is ever introduced later, a clean source-code archive and reproducible build instructions must accompany AMO submission.)
- **MV3 event-page hygiene**: Register all `browser.*` listeners synchronously at top level and use `browser.alarms` instead of long-running background `setInterval` timers.
- **No unexpected behavior**: Any feature or preference change must directly match what is described in the popup UI and AMO listing.

## 5. Packaging Rules for AMO `.zip` Submission (Windows)
- **Do NOT build or regenerate `.zip` archives during iterative development and testing.** Only run `scripts/build-amo-package.ps1` when explicitly requested by the user for AMO submission.
- `manifest.json` must sit at the **root** of the `.zip` archive (not inside a parent folder).
- **POSIX forward slashes only**: Every ZIP entry path MUST use `/` (e.g., `popup/popup.html`, `assets/icon-128.png`), never Windows backslashes `\`. Avoid PowerShell's `Compress-Archive` directly — always use `scripts/build-amo-package.ps1` (or `web-ext build`).
- **Strict whitelist**: Bundle only runtime extension files (`manifest.json`, `LICENSE`, `solar-engine.js`, `background.js`, `popup/*`, `assets/icon-*.png`). Never include workspace reference or scratch folders (`inspo_img/`, `webextensions-examples/`, `borderify-ext/`, `test-ext/`, `GEMINI.md`, `README.md`, `scripts/`, `dist/`).

## 6. Pre-Submission Checklist (Only When Packaging for AMO)
1. Run `node --check` on every `.js` file.
2. When the user requests a `.zip` build, run `pwsh -File scripts/build-amo-package.ps1` to produce the clean `.zip`.
3. Optionally run `npx web-ext lint` (if Node/network available) before uploading to `addons.mozilla.org`.
4. Test the exact build in Firefox via `about:debugging#/runtime/this-firefox`.
