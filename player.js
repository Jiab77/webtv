/* webtv - mediabunny-backed player. All UI strings stay in English. */
'use strict';

const MEDIABUNNY_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/+esm';
let mediabunnyPromise = null;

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

const ensureMediabunny = () => {
  if (!mediabunnyPromise) {
    dbg('mb:import:start', { url: MEDIABUNNY_URL });
    mediabunnyPromise = import(/* @vite-ignore */ MEDIABUNNY_URL).then((mod) => {
      dbg('mb:import:ok', { exports: Object.keys(mod).length });
      return mod;
    }).catch((error) => {
      mediabunnyPromise = null;
      dbg('mb:import:fail', { error: String(error) });
      throw error;
    });
  }
  return mediabunnyPromise;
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
    canvas,
    onTime = () => {},
    onState = () => {},
    onError = () => {},
    onLive = () => {},
    onReady = () => {},
  } = options;

  const context = canvas.getContext('2d');
  let mb = null;
  let input = null;
  let tracks = [];
  let videoSink = null;
  let audioSink = null;
  let audioContext = null;
  let gainNode = null;
  let videoFrameIterator = null;
  let audioBufferIterator = null;
  let nextFrame = null;
  const queuedAudioNodes = new Set();

  let firstTimestamp = 0;
  let endTimestamp = 0;
  let playbackTimeAtStart = 0;
  let audioContextStartTime = 0;
  let playing = false;
  let loaded = false;
  let asyncId = 0;
  let liveRefreshId = -1;
  let live = false;
  let liveInterval = 0;
  let volume = 0.7;
  let muted = false;
  let lastStatusLog = 0;
  let lastPauseReason = null;

  const getPlaybackTime = () => {
    if (playing && audioContext) {
      return audioContext.currentTime - audioContextStartTime + playbackTimeAtStart;
    }
    return playbackTimeAtStart;
  };

  const drawFrame = (frame) => {
    if (!frame || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(frame.canvas, 0, 0);
  };

  const startVideoIterator = async () => {
    if (!videoSink) return;
    const id = ++asyncId;
    dbg('video:iter:restart', { id, at: +getPlaybackTime().toFixed(3) });
    await videoFrameIterator?.return();
    videoFrameIterator = videoSink.canvases(getPlaybackTime());
    const first = (await videoFrameIterator.next()).value ?? null;
    const second = (await videoFrameIterator.next()).value ?? null;
    if (id !== asyncId) return;
    nextFrame = second;
    dbg('video:iter:primed', {
      id,
      first: first?.timestamp ?? null,
      second: second?.timestamp ?? null,
      now: +getPlaybackTime().toFixed(3),
    });
    drawFrame(first);
  };

  const updateNextFrame = async () => {
    const id = asyncId;
    while (true) {
      const step = await videoFrameIterator?.next();
      const frame = step?.value ?? null;
      if (!frame || id !== asyncId) {
        dbg('video:iter:exhausted', { id, done: !frame, stale: id !== asyncId, now: +getPlaybackTime().toFixed(3) });
        break;
      }
      if (frame.timestamp <= getPlaybackTime()) drawFrame(frame);
      else { nextFrame = frame; break; }
    }
  };

  const pause = (reason = 'external') => {
    if (!playing) return;
    lastPauseReason = reason;
    dbg('PAUSE', {
      reason,
      now: +getPlaybackTime().toFixed(3),
      end: +endTimestamp.toFixed(3),
      live,
      stack: (new Error().stack || '').split('\n').slice(2, 5).join(' | '),
    });
    playbackTimeAtStart = getPlaybackTime();
    playing = false;
    onState(false);
    void audioBufferIterator?.return();
    audioBufferIterator = null;
    for (const node of queuedAudioNodes) { try { node.stop(); } catch { /* already stopped */ } }
    queuedAudioNodes.clear();
  };

  const render = (requestFrame = true) => {
    if (loaded) {
      const time = getPlaybackTime();
      // A live stream has no end: endTimestamp is only the current playlist
      // edge. Never auto-stop a live stream here — that is what killed it.
      if (playing && !live && time >= endTimestamp) {
        dbg('AUTO-STOP-TRIGGER', {
          now: +time.toFixed(3),
          end: +endTimestamp.toFixed(3),
          margin: +(time - endTimestamp).toFixed(3),
        });
        pause('auto:end');
        playbackTimeAtStart = endTimestamp;
      }
      if (nextFrame && nextFrame.timestamp <= getPlaybackTime()) {
        drawFrame(nextFrame);
        nextFrame = null;
        void updateNextFrame();
      }
      onTime(getPlaybackTime(), endTimestamp);
      const now = performance.now();
      if (now - lastStatusLog > 4000) {
        lastStatusLog = now;
        dbg('tick', {
          now: +getPlaybackTime().toFixed(2),
          end: +endTimestamp.toFixed(2),
          playing, live,
          nextFrame: nextFrame?.timestamp ?? null,
          audioIter: !!audioBufferIterator,
        });
      }
    }
    if (requestFrame) requestAnimationFrame(() => render());
  };

  const runAudioIterator = async () => {
    if (!audioSink || !audioContext || !audioBufferIterator) return;
    const id = asyncId;
    dbg('audio:iter:start', { id, at: +getPlaybackTime().toFixed(3) });
    for await (const { buffer, timestamp } of audioBufferIterator) {
      if (id !== asyncId) break;
      const node = audioContext.createBufferSource();
      node.buffer = buffer;
      node.connect(gainNode);
      let start = audioContextStartTime + timestamp - playbackTimeAtStart;
      start = Math.round(audioContext.sampleRate * start) / audioContext.sampleRate;
      if (start >= audioContext.currentTime) node.start(start);
      else node.start(audioContext.currentTime, audioContext.currentTime - start);
      queuedAudioNodes.add(node);
      node.onended = () => queuedAudioNodes.delete(node);
      if (timestamp - getPlaybackTime() >= 1) {
        await new Promise((resolve) => {
          const timer = setInterval(() => {
            if (timestamp - getPlaybackTime() < 1) { clearInterval(timer); resolve(); }
          }, 100);
        });
      }
    }
    dbg('audio:iter:end', { id, stale: id !== asyncId, now: +getPlaybackTime().toFixed(3) });
  };

  const play = async () => {
    if (!loaded || playing) return;
    dbg('PLAY', { now: +getPlaybackTime().toFixed(3), end: +endTimestamp.toFixed(3), live });
    try {
      if (audioContext?.state === 'suspended') {
        dbg('audio:resume', { state: audioContext.state });
        // Do NOT await: autoplay policy can leave resume() pending without a
        // user gesture, stalling play() before playing=true is set.
        void audioContext.resume();
      }
      if (getPlaybackTime() >= endTimestamp) {
        // For live, seek back inside the sliding window instead of to firstTimestamp
        // (which is hours old for a 24/7 channel).
        const target = live
          ? Math.max(firstTimestamp, endTimestamp - 1.5 * liveInterval)
          : firstTimestamp;
        dbg('PLAY:rewind', { from: +getPlaybackTime().toFixed(3), target: +target.toFixed(3), live });
        playbackTimeAtStart = target;
        await startVideoIterator();
      }
      audioContextStartTime = audioContext ? audioContext.currentTime : 0;
      playing = true;
      onState(true);
      if (audioSink) {
        await audioBufferIterator?.return();
        audioBufferIterator = audioSink.buffers(getPlaybackTime());
        void runAudioIterator();
      }
      dbg('PLAY:ok', { playing, now: +getPlaybackTime().toFixed(3) });
    } catch (error) {
      dbg('PLAY:error', { error: String(error) });
      onError(error instanceof Error ? error.message : String(error));
    }
  };

  const toggle = () => { if (playing) pause('toggle'); else void play(); };

  const seek = async (seconds) => {
    if (!loaded) return;
    const target = Math.max(firstTimestamp, Math.min(seconds, endTimestamp));
    const wasPlaying = playing;
    pause('seek');
    playbackTimeAtStart = target;
    await startVideoIterator();
    if (wasPlaying && target < endTimestamp) await play();
  };

  const applyVolume = () => {
    if (gainNode) gainNode.gain.value = (muted ? 0 : volume) ** 2;
  };
  const setVolume = (value) => { volume = Math.max(0, Math.min(1, value)); muted = false; applyVolume(); };
  const toggleMute = () => { muted = !muted; applyVolume(); return muted; };

  const load = async (url) => {
    dbg('LOAD:start', { url });
    pause('load');
    ++asyncId;
    const id = asyncId;
    loaded = false;
    live = false;
    liveInterval = 0;
    clearTimeout(liveRefreshId);
    await videoFrameIterator?.return();
    await audioBufferIterator?.return();
    videoFrameIterator = null;
    audioBufferIterator = null;
    nextFrame = null;
    videoSink = null;
    audioSink = null;
    input = null;
    tracks = [];
    onLive(false);
    onReady({ url, state: 'loading' });

    try {
      mb ??= await ensureMediabunny();
      if (id !== asyncId) return;

      dbg('LOAD:input', { id });
      input = new mb.Input({ source: new mb.UrlSource(url), formats: mb.ALL_FORMATS });
      let videoTrack = await input.getPrimaryVideoTrack();
      let audioTrack = await input.getPrimaryAudioTrack();
      tracks = [videoTrack, audioTrack].filter(Boolean);
      dbg('LOAD:tracks', { video: !!videoTrack, audio: !!audioTrack, count: tracks.length });
      if (!tracks.length) throw new Error('No audio or video track found');

      firstTimestamp = Math.max(await input.getFirstTimestamp(tracks), 0);
      endTimestamp = await input.getDurationFromMetadata(tracks, { skipLiveWait: true })
        ?? await input.computeDuration(tracks, { skipLiveWait: true });
      endTimestamp = Math.max(firstTimestamp, endTimestamp);
      playbackTimeAtStart = firstTimestamp;
      dbg('LOAD:timestamps', { first: +firstTimestamp.toFixed(3), end: +endTimestamp.toFixed(3) });

      const problems = [];
      if (videoTrack) {
        if ((await videoTrack.getCodec()) === null || !(await videoTrack.canDecode())) {
          problems.push('Unsupported video codec');
          videoTrack = null;
        }
      }
      if (audioTrack) {
        if ((await audioTrack.getCodec()) === null || !(await audioTrack.canDecode())) {
          problems.push('Unsupported audio codec');
          audioTrack = null;
        }
      }
      if (!videoTrack && !audioTrack) throw new Error(problems.join('. ') || 'Unable to decode this stream');
      dbg('LOAD:decode', { problems, video: !!videoTrack, audio: !!audioTrack });

      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      audioContext = new AudioContextCtor({ sampleRate: await audioTrack?.getSampleRate() });
      gainNode = audioContext.createGain();
      gainNode.connect(audioContext.destination);
      applyVolume();

      videoSink = videoTrack && new mb.CanvasSink(videoTrack, { poolSize: 2, fit: 'contain' });
      audioSink = audioTrack && new mb.AudioBufferSink(audioTrack);

      if (videoTrack) {
        canvas.style.display = '';
        canvas.width = await videoTrack.getDisplayWidth() || 1280;
        canvas.height = await videoTrack.getDisplayHeight() || 720;
        canvas.closest('.player')?.classList.add('has-video');
      } else {
        canvas.style.display = 'none';
      }

      const refreshIntervals = await Promise.all(tracks.map((track) => track.getLiveRefreshInterval()));
      const interval = refreshIntervals.filter((v) => v !== null).sort((a, b) => a - b)[0] ?? null;
      dbg('LOAD:live-check', { intervals: refreshIntervals, interval });
      if (interval !== null) {
        live = true;
        liveInterval = interval;
        playbackTimeAtStart = Math.max(firstTimestamp, endTimestamp - 1.5 * interval);
        dbg('LOAD:live', {
          interval,
          end: +endTimestamp.toFixed(3),
          start: +playbackTimeAtStart.toFixed(3),
          lag: +(endTimestamp - playbackTimeAtStart).toFixed(3),
        });
        onLive(true);
        const schedule = () => {
          liveRefreshId = window.setTimeout(async () => {
            if (id !== asyncId) return;
            const before = endTimestamp;
            endTimestamp = await input.getDurationFromMetadata(tracks, { skipLiveWait: true })
              ?? await input.computeDuration(tracks, { skipLiveWait: true });
            endTimestamp = Math.max(firstTimestamp, endTimestamp);
            const states = await Promise.all(tracks.map((track) => track.isLive()));
            dbg('LIVE:refresh', {
              before: +before.toFixed(3), after: +endTimestamp.toFixed(3),
              delta: +(endTimestamp - before).toFixed(3),
              now: +getPlaybackTime().toFixed(3),
              gap: +(endTimestamp - getPlaybackTime()).toFixed(3),
              states,
            });
            if (states.every((v) => !v)) { live = false; onLive(false); return; }
            schedule();
          }, interval * 1000);
        };
        schedule();
      }

      loaded = true;
      await startVideoIterator();
      dbg('LOAD:ready', {
        live, end: +endTimestamp.toFixed(3),
        start: +playbackTimeAtStart.toFixed(3), problems,
      });
      onReady({ url, state: 'ready', duration: endTimestamp, problems });
      await play();
    } catch (error) {
      if (id !== asyncId) return;
      const message = error instanceof Error ? error.message : String(error);
      dbg('LOAD:error', { error: message, stack: (new Error().stack || '').split('\n').slice(2, 5).join(' | ') });
      onError(message);
      onReady({ url, state: 'error', error: message });
    }
  };

  const dispose = () => {
    pause('dispose');
    ++asyncId;
    clearTimeout(liveRefreshId);
    void videoFrameIterator?.return();
    void audioBufferIterator?.return();
    videoFrameIterator = null;
    audioBufferIterator = null;
    input = null;
    loaded = false;
  };

  requestAnimationFrame(() => render());
  setInterval(() => render(false), 500);

  const api = {
    load, play, pause, toggle, seek, setVolume, toggleMute, dispose,
    get isPlaying() { return playing; },
    get isLoaded() { return loaded; },
    get isLive() { return live; },
    get volume() { return muted ? 0 : volume; },
    get currentTime() { return getPlaybackTime(); },
    get duration() { return endTimestamp; },
    get debug() { return { lastPauseReason, playing, loaded, live, first: firstTimestamp, end: endTimestamp }; },
  };
  if (typeof window !== 'undefined') window.__webtvPlayer = api;
  return api;
};

