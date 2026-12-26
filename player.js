/* webtv - player: hls.js in a <video> element, with the browser's own playback
   as a fallback in the same element. All UI strings stay in English. */
'use strict';

const HLS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.7.5/hls.min.js';
const HLS_INTEGRITY = 'sha512-yIIZbz59vZiheRSv2bEhzee8GYuUbqBeb3zgmKDFwY0/MRQzalLo8B6TNR1reJtETDgCjamoz53GpmglnaqM4w==';
const START_TIMEOUT = 10000;
let hlsPromise = null;

/* ---- DEBUG (temporary, bounded) ------------------------------------------ */
const DEBUG_BUFFER = [];
const DEBUG_LIMIT = 400;
const dbg = (tag, data) => {
  const entry = { t: Math.round(performance.now()), tag, ...(data ?? {}) };
  DEBUG_BUFFER.push(entry);
  if (DEBUG_BUFFER.length > DEBUG_LIMIT) DEBUG_BUFFER.shift();
  try { console.log('[webtv]', tag, data ?? ''); } catch { /* console unavailable */ }
};
if (typeof window !== 'undefined') {
  window.__webtvDebug = DEBUG_BUFFER;
  window.__webtvDump = () => DEBUG_BUFFER.slice();
}
/* -------------------------------------------------------------------------- */

/** Load hls.js with the first channel. The browser rejects it if the hash differs. */
const ensureHls = () => {
  hlsPromise ??= new Promise((resolve, reject) => {
    dbg('hls:import:start', { url: HLS_URL });
    const script = document.createElement('script');
    script.src = HLS_URL;
    script.integrity = HLS_INTEGRITY;
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    script.onload = () => {
      dbg('hls:import:ok', { version: window.Hls.version });
      resolve(window.Hls);
    };
    script.onerror = () => {
      hlsPromise = null;
      script.remove();
      dbg('hls:import:fail');
      reject(new Error('hls.js could not be loaded'));
    };
    document.head.append(script);
  });
  return hlsPromise;
};

export const formatTime = (seconds) => {
  if (!Number.isFinite(seconds)) return '--:--';
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export const createPlayer = (options) => {
  const {
    video,
    onTime = () => {},
    onState = () => {},
    onError = () => {},
    onLive = () => {},
    onReady = () => {},
    onQuality = () => {},
  } = options;

  let engine = null; // 'hls.js', 'native', or null when nothing is loaded
  let hls = null;
  let hlsError = null; // why hls.js gave up, shown if the fallback fails too
  let url = null;
  let loadId = 0;
  let loaded = false;
  let startTimer = 0;
  let volume = 0.7;
  let muted = false;

  const isLive = () => video.duration === Infinity;
  /* A live stream has no end: use the edge of its seekable window, if it has one. */
  const getEnd = () => {
    if (Number.isFinite(video.duration)) return video.duration;
    return video.seekable.length ? video.seekable.end(video.seekable.length - 1) : 0;
  };

  const reset = () => {
    clearTimeout(startTimer);
    loaded = false;
    hls?.destroy();
    hls = null;
    video.removeAttribute('src');
    video.load();
  };

  const fail = (reason) => {
    if (!engine) return;
    dbg('LOAD:error', { engine, reason, url });
    engine = null;
    reset();
    onState(false);
    const message = `Unable to play this stream (${reason})`;
    onError(message);
    onReady({ url, state: 'error', error: message });
  };

  const markReady = () => {
    clearTimeout(startTimer);
    if (loaded) return;
    loaded = true;
    video.style.display = video.videoHeight ? '' : 'none'; // audio only: keep the artwork
    dbg('LOAD:ready', { engine, live: isLive(), size: `${video.videoWidth}x${video.videoHeight}` });
    onLive(isLive());
    onReady({ url, state: 'ready', duration: getEnd(), problems: [] });
  };

  const play = async () => {
    const id = loadId;
    try {
      await video.play();
    } catch (error) {
      dbg('PLAY:error', { error: String(error), stale: id !== loadId });
      // Autoplay policy: the stream is fine, it only waits for a user gesture.
      if (id === loadId && error?.name === 'NotAllowedError') markReady();
    }
  };

  /** Fallback: let the browser read the stream by itself, if it can. */
  const useNative = (reason) => {
    if (engine !== 'hls.js') return;
    dbg('FALLBACK', { reason, url });
    engine = 'native';
    hlsError = reason;
    reset();
    startTimer = setTimeout(() => fail(reason), START_TIMEOUT);
    video.src = url;
    void play();
  };

  /** Play the stream with hls.js, in every quality or only in the lowest one. */
  const useHls = (Hls, lowest = false) => {
    const id = loadId;
    hls = new Hls({ liveDurationInfinity: true, ...(lowest ? { startLevel: 0 } : {}) });
    hls.on(Hls.Events.ERROR, (event, { type, details, fatal }) => {
      dbg('hls:error', { type, details, fatal });
      if (fatal && id === loadId) useNative(details);
    });
    if (lowest) hls.on(Hls.Events.MANIFEST_PARSED, () => { hls.autoLevelCapping = 0; });
    else hls.on(Hls.Events.FRAG_PARSING_INIT_SEGMENT, (event, { id: part, frag, tracks }) => {
      // Some streams (RTS 1) have no keyframes in their higher qualities: hls.js
      // then finds only audio where the playlist announces a picture.
      if (part !== 'main' || tracks.video || tracks.audiovideo) return;
      if (!(frag.level > 0) || !hls.levels[frag.level]?.width) return;
      dbg('LOWEST', { level: frag.level, url });
      setTimeout(() => {
        if (id !== loadId || engine !== 'hls.js') return;
        reset();
        startTimer = setTimeout(() => useNative('timeout'), START_TIMEOUT);
        useHls(Hls, true);
      });
    });
    hls.loadSource(url);
    hls.attachMedia(video);
    void play();
  };

  const load = async (next) => {
    dbg('LOAD:start', { url: next });
    const id = ++loadId;
    engine = 'hls.js';
    reset();
    url = next;
    video.style.display = '';
    video.closest('.player')?.classList.add('has-video');
    onState(false);
    onLive(false);
    onQuality(0);
    onReady({ url, state: 'loading' });
    startTimer = setTimeout(() => useNative('timeout'), START_TIMEOUT);
    try {
      const Hls = await ensureHls();
      if (id !== loadId || engine !== 'hls.js') return;
      if (!Hls.isSupported()) { useNative('hls.js is not supported here'); return; }
      useHls(Hls);
    } catch (error) {
      if (id === loadId) useNative(error instanceof Error ? error.message : String(error));
    }
  };

  const pause = () => video.pause();
  const toggle = () => { if (video.paused) void play(); else pause(); };

  const seek = (seconds) => {
    const end = getEnd();
    if (!loaded || !end) return; // some live streams have no seekable window
    const start = video.seekable.length ? video.seekable.start(0) : 0;
    video.currentTime = Math.max(start, Math.min(seconds, end));
  };

  const applyVolume = () => { video.volume = volume ** 2; video.muted = muted; };
  const setVolume = (value) => { volume = Math.max(0, Math.min(1, value)); muted = false; applyVolume(); };
  const toggleMute = () => { muted = !muted; applyVolume(); return muted; };
  applyVolume();

  video.addEventListener('playing', () => {
    dbg('PLAY:ok', { engine, now: +video.currentTime.toFixed(3) });
    if (!engine) return;
    markReady();
    onState(true);
  });
  video.addEventListener('pause', () => {
    dbg('PAUSE', { now: +video.currentTime.toFixed(3), live: isLive() });
    if (loaded) onState(false);
  });
  video.addEventListener('waiting', () => dbg('WAITING', { now: +video.currentTime.toFixed(3) }));
  video.addEventListener('timeupdate', () => { if (loaded) onTime(video.currentTime, getEnd()); });
  video.addEventListener('durationchange', () => { if (loaded) onLive(isLive()); });
  video.addEventListener('resize', () => {
    dbg('QUALITY', { engine, size: `${video.videoWidth}x${video.videoHeight}` });
    onQuality(video.videoHeight);
  });
  video.addEventListener('error', () => {
    if (!video.error) return;
    const reason = video.error.message || `media error ${video.error.code}`;
    dbg('video:error', { engine, reason });
    if (engine === 'native') fail(hlsError);
    else useNative(reason);
  });

  const api = {
    load, play, pause, toggle, seek, setVolume, toggleMute,
    get isPlaying() { return loaded && !video.paused; },
    get isLoaded() { return loaded; },
    get isLive() { return isLive(); },
    get volume() { return muted ? 0 : volume; },
    get currentTime() { return video.currentTime; },
    get duration() { return getEnd(); },
    get debug() { return { engine, loaded, live: isLive(), url, end: getEnd() }; },
  };
  if (typeof window !== 'undefined') window.__webtvPlayer = api;
  return api;
};
