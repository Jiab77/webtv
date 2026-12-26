/* webtv - PWA logic: manifest-driven filters, M3U-backed lists, video player. */

import { loadPlaylist } from './m3u.js';
import { createPlayer, formatTime } from './player.js';

(() => {
  'use strict';
  const MANIFEST_URL = './data/manifest.json';

  /** All DOM references used by the app. */
  const el = {
    tabs: [...document.querySelectorAll('.tab')],
    rail: document.getElementById('rail'),
    railTitle: document.getElementById('railTitle'),
    railCount: document.getElementById('railCount'),
    railList: document.getElementById('railList'),
    mobileFilters: document.getElementById('mobileFilters'),
    channels: document.getElementById('channels'),
    resultsTitle: document.getElementById('resultsTitle'),
    resultsMeta: document.getElementById('resultsMeta'),
    search: document.getElementById('search'),
    tvToggle: document.getElementById('tvToggle'),
    player: document.getElementById('player'),
    screen: document.getElementById('screen'),
    playerTitle: document.getElementById('playerTitle'),
    playerQuality: document.getElementById('playerQuality'),
    playerStatus: document.getElementById('playerStatus'),
    bigPlay: document.getElementById('bigPlay'),
    playBtn: document.getElementById('playBtn'),
    ctrlTime: document.getElementById('ctrlTime'),
    progress: document.getElementById('progress'),
    progressFill: document.getElementById('progressFill'),
    volumeBtn: document.getElementById('volumeBtn'),
    nextStream: document.getElementById('nextStream'),
    fullscreenBtn: document.getElementById('fullscreenBtn'),
    chips: [...document.querySelectorAll('.chip.is-dormant')],
  };

  const state = {
    axis: 'category',
    filter: null,
    query: '',
    tvMode: false,
    selected: null,
    focusIndex: 0,
    channels: [],
    loading: false,
    loadError: null,
    loadToken: 0,
    streamIndex: 0,
  };

  /** Normalized axes: { category: {title, items}, language: {...}, area: {...} }. */
  let axes = {};

  /**
   * Normalize the manifest into three uniform axes.
   * Category and language expose `items` directly; area exposes `groups`.
   */
  const normalizeAxes = (manifest) => {
    const normalized = {};
    for (const key of ['category', 'language']) {
      const axis = manifest.axes[key];
      normalized[key] = {
        title: axis.title,
        items: axis.items.map((item) => ({
          name: item.name,
          count: item.count,
          url: item.url,
          icon: item.emoji || '',
        })),
      };
    }

    const area = manifest.axes.area;
    normalized.area = {
      title: area.title,
      items: Object.values(area.groups).flatMap((group) =>
        group.items.map((item) => ({
          name: item.flag ? item.name.slice(item.flag.length).trim() : item.name,
          count: null,
          url: item.url,
          icon: item.flag || '',
        })),
      ),
    };

    return normalized;
  };
  const currentAxis = () => axes[state.axis];

  const visibleFilterButtons = () => {
    const railIsVisible = getComputedStyle(el.rail).display !== 'none';
    return railIsVisible
      ? [...el.railList.querySelectorAll('.rail-item')]
      : [...el.mobileFilters.querySelectorAll('.mobile-filter')];
  };

  const focusables = () => [
    ...el.tabs,
    ...visibleFilterButtons(),
    ...el.channels.querySelectorAll('.channel'),
  ];

  const renderFilters = () => {
    const axis = currentAxis();
    el.railTitle.textContent = axis.title;
    el.railCount.textContent = String(axis.items.length);

    el.railList.replaceChildren(...axis.items.map((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rail-item' + (state.filter === item.name ? ' is-active' : '');
      button.setAttribute('aria-pressed', String(state.filter === item.name));

      const icon = document.createElement('span');
      icon.className = 'emoji';
      icon.textContent = item.icon;
      const text = document.createElement('span');
      text.className = 'label';
      text.textContent = item.name.replace(/^\p{Emoji_Presentation}\s*/u, '');
      const number = document.createElement('span');
      number.className = 'num';
      number.textContent = item.count === null ? '' : String(item.count);

      button.append(icon, text, number);
      button.addEventListener('click', () => selectFilter(item));
      return button;
    }));

    el.mobileFilters.replaceChildren(...axis.items.map((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mobile-filter' + (state.filter === item.name ? ' is-active' : '');
      const icon = document.createElement('span');
      icon.className = 'emoji';
      icon.textContent = item.icon;
      const text = document.createElement('span');
      text.className = 'label';
      text.textContent = item.name.replace(/^\p{Emoji_Presentation}\s*/u, '');
      button.append(icon, text);
      button.setAttribute('aria-pressed', String(state.filter === item.name));
      button.addEventListener('click', () => selectFilter(item));
      return button;
    }));
  };

  /** Load the playlist for a filter, guarding against out-of-order responses. */
  const loadChannels = async (item) => {
    const token = ++state.loadToken;
    state.loading = true;
    state.loadError = null;
    state.channels = [];
    renderChannels();

    try {
      const channels = await loadPlaylist(item.url);
      if (token !== state.loadToken) return; // A newer filter was selected meanwhile.
      state.channels = channels;
    } catch (error) {
      if (token !== state.loadToken) return;
      state.loadError = error instanceof Error ? error.message : String(error);
    } finally {
      if (token === state.loadToken) state.loading = false;
      renderChannels();
    }
  };

  const selectFilter = (item) => {
    state.filter = item.name;
    renderFilters();
    void loadChannels(item);
  };

  const renderChannels = () => {
    const query = state.query.trim().toLocaleLowerCase('en');

    const list = state.channels.filter((channel) => {
      if (!query) return true;
      return `${channel.name} ${channel.group || ''}`.toLocaleLowerCase('en').includes(query);
    });

    el.resultsTitle.textContent = state.filter || 'All channels';

    if (state.loading) {
      el.resultsMeta.textContent = 'Loading...';
    } else if (state.loadError) {
      el.resultsMeta.textContent = `Error: ${state.loadError}`;
    } else {
      el.resultsMeta.textContent =
        `${list.length} ${list.length === 1 ? 'channel' : 'channels'}`;
    }

    el.channels.replaceChildren(...list.map((channel) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'channel'
        + (state.selected === channel.url ? ' is-selected' : '')
        + (channel.geoBlocked || channel.not247 ? ' is-unavailable' : '');
      button.setAttribute('role', 'listitem');
      button.setAttribute('aria-label', `${channel.name}${channel.geoBlocked ? ', geo-blocked' : ''}${channel.not247 ? ', not 24/7' : ''}`);

      const logo = document.createElement('span');
      logo.className = 'logo';
      if (channel.logo) {
        const image = document.createElement('img');
        image.src = channel.logo;
        image.alt = '';
        image.referrerPolicy = 'no-referrer';
        image.loading = 'lazy';
        image.addEventListener('error', () => logo.textContent = channel.name.slice(0, 2).toUpperCase());
        logo.append(image);
      } else {
        logo.textContent = channel.name.slice(0, 2).toUpperCase();
      }

      const meta = document.createElement('span');
      meta.className = 'meta';
      const title = document.createElement('span');
      title.className = 'name';
      title.textContent = channel.name;
      const details = document.createElement('span');
      details.className = 'sub';
      details.textContent = channel.group || '';

      meta.append(title, details);
      button.append(logo, meta);
      button.addEventListener('click', () => select(channel));
      return button;
    }));

    const firstChannel = focusables().findIndex((node) => node.classList.contains('channel'));
    state.focusIndex = firstChannel === -1 ? 0 : firstChannel;
    applyFocus();
  };

  const setAxis = (axis) => {
    state.axis = axis;
    state.filter = null;
    state.channels = [];
    state.loadError = null;
    state.loadToken++;
    el.tabs.forEach((tab) => {
      const active = tab.dataset.axis === axis;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    renderFilters();
    renderChannels();
  };

  // TV mode: CSS renders the focus ring, JS only tracks which element holds it.
  const applyFocus = () => {
    const items = focusables();
    state.focusIndex = Math.min(state.focusIndex, Math.max(0, items.length - 1));
    items.forEach((node, index) => {
      node.classList.toggle('is-focused', state.tvMode && index === state.focusIndex);
    });
  };

  /** --- Player wiring --------------------------------------------------- */

  const setStatus = (message, tone = '') => {
    el.playerStatus.textContent = message || '';
    el.playerStatus.className = 'player-status' + (tone ? ` is-${tone}` : '');
  };

  let idleTimer = -1;
  const showControls = () => {
    el.player.classList.remove('is-idle');
    clearTimeout(idleTimer);
    if (player.isPlaying) {
      idleTimer = window.setTimeout(() => el.player.classList.add('is-idle'), 2500);
    }
  };
  ['pointermove', 'pointerdown', 'keydown'].forEach((type) => {
    el.player.addEventListener(type, showControls);
  });
  el.player.addEventListener('pointerleave', () => {
    clearTimeout(idleTimer);
    if (player.isPlaying) el.player.classList.add('is-idle');
  });

  const setPlayingUI = (playing) => {
    el.player.classList.toggle('is-playing', playing);
    el.bigPlay.style.opacity = playing ? '0' : '';
    el.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    if (playing) showControls();
    else el.player.classList.remove('is-idle');
  };

  const player = createPlayer({
    video: el.screen,
    onTime: (current, duration) => {
      el.ctrlTime.textContent = formatTime(current);
      const ratio = duration > 0 ? Math.max(0, Math.min(1, current / duration)) : 0;
      el.progressFill.style.width = `${ratio * 100}%`;
      el.progress.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    },
    onState: setPlayingUI,
    onLive: (isLive) => {
      el.chips.forEach((chip) => {
        if (chip.querySelector('.live-dot')) chip.classList.toggle('is-dormant', !isLive);
      });
    },
    onQuality: (height) => { el.playerQuality.textContent = height ? `${height}p` : '--'; },
    onError: (message) => setStatus(message, 'error'),
    onReady: ({ state: readyState, problems }) => {
      if (readyState === 'loading') {
        setStatus('Loading stream...');
      } else if (readyState === 'ready') {
        setStatus(problems?.length ? problems.join(' - ') : '');
      }
    },
  });

  /** Pick the next playable stream for the current channel. */
  const currentChannel = () => state.channels.find((channel) => channel.url === state.selected);

  const playChannel = (channel, startIndex = 0) => {
    const urls = channel?.urls?.length ? channel.urls : [channel?.url].filter(Boolean);
    if (!urls.length) {
      setStatus('No stream URL available', 'error');
      return;
    }
    state.streamIndex = startIndex % urls.length;
    state.selected = urls[state.streamIndex];
    el.playerTitle.textContent = channel.name;
    el.chips.forEach((chip) => chip.classList.remove('is-dormant'));
    el.progress.classList.remove('is-dormant');
    el.channels.querySelectorAll('.channel').forEach((node) => {
      node.classList.toggle('is-selected', node.querySelector('.name')?.textContent === channel.name);
    });
    void player.load(state.selected);
    applyFocus();
  };

  const select = (channel) => {
    if (channel.geoBlocked || channel.not247) {
      setStatus('Stream marked unavailable - try Next stream', 'warn');
    }
    playChannel(channel, 0);
    /* Bring the player back into view after a click low in the channel grid.
       'smooth' is skipped when the user prefers reduced motion. */
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.player.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const nextStream = () => {
    const channel = currentChannel();
    if (!channel) {
      setStatus('Select a channel first', 'warn');
      return;
    }
    playChannel(channel, state.streamIndex + 1);
  };

  const togglePlay = () => {
    if (!player.isLoaded) {
      setStatus('Select a channel first', 'warn');
      return;
    }
    player.toggle();
  };

  const channelColumns = () => {
    const columns = getComputedStyle(el.channels).gridTemplateColumns.split(' ').filter(Boolean).length;
    return Math.max(1, columns);
  };

  el.tabs.forEach((tab) => tab.addEventListener('click', () => setAxis(tab.dataset.axis)));
  el.search.addEventListener('input', (event) => {
    state.query = event.target.value;
    renderChannels();
  });
  /* Click anywhere on the player toggles playback; interactive children
     (controls, status, big play button) keep their own behaviour. */
  el.player.addEventListener('click', (event) => {
    if (event.target.closest('.player-controls, .player-status, .big-play')) return;
    togglePlay();
  });
  el.bigPlay.addEventListener('click', togglePlay);
  el.playBtn.addEventListener('click', togglePlay);
  el.nextStream.addEventListener('click', nextStream);
  el.volumeBtn.addEventListener('click', () => {
    const muted = player.toggleMute();
    el.volumeBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
    el.volumeBtn.classList.toggle('is-muted', muted);
  });
  el.fullscreenBtn.addEventListener('click', () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.player.requestFullscreen?.().catch((error) => setStatus(String(error), 'error'));
  });

  const seekFromPointer = (event) => {
    if (!player.isLoaded) return;
    const rect = el.progress.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    void player.seek(ratio * player.duration);
  };
  el.progress.addEventListener('pointerdown', (event) => {
    el.progress.setPointerCapture(event.pointerId);
    seekFromPointer(event);
  });
  el.progress.addEventListener('pointermove', (event) => {
    if (el.progress.hasPointerCapture(event.pointerId)) seekFromPointer(event);
  });
  el.progress.addEventListener('keydown', (event) => {
    if (!player.isLoaded) return;
    if (event.key === 'ArrowRight') void player.seek(player.currentTime + 5);
    else if (event.key === 'ArrowLeft') void player.seek(player.currentTime - 5);
    else return;
    event.preventDefault();
  });

  el.tvToggle.addEventListener('click', () => {
    state.tvMode = !state.tvMode;
    document.body.classList.toggle('tv-mode', state.tvMode);
    el.tvToggle.setAttribute('aria-pressed', String(state.tvMode));
    state.focusIndex = 0;
    applyFocus();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && document.activeElement !== el.search) {
      event.preventDefault();
      el.search.focus();
      return;
    }
    if (event.target === el.progress || event.target === el.search) return;
    /* Space toggles playback globally: a channel button left focused by a
       click would otherwise receive a synthetic click and reload the stream. */
    if (event.code === 'Space' && !state.tvMode) {
      event.preventDefault();
      togglePlay();
      return;
    }
    if (state.tvMode && player.isLoaded && event.target === document.body
        && (event.code === 'Space' || event.key === ' ')) {
      event.preventDefault();
      togglePlay();
      return;
    }
    if (!state.tvMode) return;

    const items = focusables();
    if (!items.length) return;
    const current = items[state.focusIndex];
    const inGrid = current && current.classList.contains('channel');
    let next = state.focusIndex;

    if (event.key === 'ArrowRight') next = Math.min(items.length - 1, next + 1);
    else if (event.key === 'ArrowLeft') next = Math.max(0, next - 1);
    else if (event.key === 'ArrowDown') next = Math.min(items.length - 1, next + (inGrid ? channelColumns() : 1));
    else if (event.key === 'ArrowUp') next = Math.max(0, next - (inGrid ? channelColumns() : 1));
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      current.click();
      return;
    } else if (event.key === 'Escape') {
      el.tvToggle.click();
      return;
    } else return;

    event.preventDefault();
    state.focusIndex = next;
    applyFocus();
    items[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  /* Register the app-shell service worker. Streams and playlists are never cached. */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((error) => {
        console.warn('[webtv] service worker registration failed:', error);
      });
    });
  }
  const init = async () => {
    try {
      const response = await fetch(MANIFEST_URL);
      if (!response.ok) {
        throw new Error(`Manifest request failed: ${response.status}`);
      }
      axes = normalizeAxes(await response.json());
      setAxis('category');
    } catch (error) {
      el.resultsMeta.textContent = `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
  };

  void init();
})();
