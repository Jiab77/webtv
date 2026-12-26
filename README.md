<div align="center">
  <h1> 📺 WebTV</h1>
  <p>A lightweight IPTV player that needs no installation. It runs in the browser on desktop, tablet and phone, and can be added to the home screen like an app (it is a "<a href="https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps" target="_blank" rel="noreferrer">PWA</a>").</p>
</div>

It does not broadcast any channels of its own: it reads public playlist links. Channels and logos come from [iptv-org/iptv](https://github.com/iptv-org/iptv).

![WebTV Desktop View](images/webtv-desktop-view.png)

## ✨ Features

- Three ways to find a channel: by **category** (News, Sports, Kids...), by **language**, or by **area** (countries and regions).
- A **search box** to filter the channels on screen.
- A **player** with play/pause, volume, fullscreen, and a **"next stream"** button when a link does not work.
- A **TV mode** (TV button, top right) for navigating with the arrow keys of a keyboard or remote.
- Channels marked `[Geo-blocked]` or `[Not 24/7]` are greyed out with a warning.
- The layout adapts to large screens and to mobile (filters turn into a row of chips).

## ▶️ Use it

The easiest way is to open the <a href="https://jiab77.github.io/webtv/" target="_blank" rel="noreferrer">live app</a> — no store, no account, no install. It just runs in the browser, on desktop, tablet and phone. Any Chromium-based browser or Safari works; Firefox plays it fine but cannot install it as a standalone app.

You can also **install it like a native app** (no signature, no store review):

- **On a computer:** click the **install icon** at the right end of the address bar (Chrome, Edge, Brave, Vivaldi…), or use the browser menu →
**Install WebTV…**. It opens in its own window and its icon lands in your dock / taskbar.
- **On mobile:** **Add to Home screen** / **Install app** (Android: ⋮ menu — iPhone / iPad: **Share** → **Add to Home Screen**).

> [!NOTE]
> Installation only works on secure pages. The live app is served over HTTPS; when testing locally, `http://localhost` or `http://127.0.0.1` counts as secure too — no HTTPS setup needed.

## 🚀 Test / develop locally

If you want to work on the code or run it from a local copy, serve the folder with a local web server. For example, from this folder:

```sh
php -S 127.0.0.1:8000
```

Then open <http://127.0.0.1:8000> in your browser.

> [!TIP]
> Any local web server works instead of PHP if you prefer (for example `npx serve`, `python3 -m http.server`, etc.).

> [!NOTE]
> No dependencies to download, no build step. The video playback library ([hls.js](https://github.com/video-dev/hls.js)) is loaded from cdnjs when the first channel starts, and the browser checks its hash (SRI) before running it. `localhost` counts as a secure origin, so you can also test the install flow locally from there.

## 🗂️ Files

| File | Role |
|---|---|
| [`index.html`](index.html) | The page and the layout of the interface. |
| [`styles.css`](styles.css) | Appearance (dark theme, screen adaptation). |
| [`app.js`](app.js) | Logic: filters, search, channel list, keyboard navigation. |
| [`m3u.js`](m3u.js) | Reading channel playlists (M3U format). |
| [`player.js`](player.js) | Video and audio player: a `<video>` element fed by [hls.js](https://github.com/video-dev/hls.js), or by the browser itself when hls.js cannot play a channel. |
| [`data/manifest.json`](data/manifest.json) | The list of categories, languages and areas, with links to the playlists. |
| [`sw.js`](sw.js) | Service worker: caches the interface only, never the streams or playlists. |
| [`manifest.webmanifest`](manifest.webmanifest) + [`icons/`](icons/) | Icons and settings for installation as an app. |
| [`scripts/build-manifest.php`](scripts/build-manifest.php) | Small script that fetches [`docs/en/playlists.md`](https://github.com/iptv-org/iptv/blob/master/docs/en/playlists.md) and regenerates [`data/manifest.json`](data/manifest.json). |

## 🔄 Updating the channel list

The channel list does not change when you click a category: the app fetches the matching list from the iptv-org site. `data/manifest.json` only holds the links to those lists.

To regenerate it, just run the script — it downloads the source itself:

```sh
php scripts/build-manifest.php
```

The source URL is a single constant in the script. No argument, no local copy needed.

## ⚠️ Known limits

- Some channels cannot be played because of browser restrictions (links without cross-origin permission): the "next stream" button lets you try another link.
- A few channels, such as **RTS 1**, are broadcast without keyframes in their higher qualities, so they only play in their lowest one.

## 🌐 Sources

- Channel lists: [iptv-org/iptv](https://github.com/iptv-org/iptv) (CC0).
- Video playback: [hls.js](https://github.com/video-dev/hls.js) (Apache-2.0), loaded from [cdnjs](https://cdnjs.com/libraries/hls.js) with an integrity check.

## 👥 Credits

- **Lead Developer / Architect**: **Jiab77**
- **AI Sorcerer & Co-Creator**: **[Jarvis](https://github.com/jiab77/ai-pipeline)**
- **AI Mechanic (player & performance)**: **[Claude](https://claude.com/claude-code)**

## ⚖️ License

MIT License.
