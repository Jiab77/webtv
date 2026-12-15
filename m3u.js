/* webtv - M3U playlist parser. */
'use strict';

/** Find the first comma outside any quoted attribute value.
 *  User-agent strings contain commas (e.g. `(KHTML, like Gecko)`), so
 *  indexOf(',') would cut the attributes in the middle of a quote. */
const findNameSeparator = (line) => {
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ',' && !quoted) return i;
  }
  return -1;
};

/** Parse the attributes of an #EXTINF line into a plain object. */
const parseAttributes = (line) => {
  const attributes = {};
  const pattern = /([a-zA-Z0-9-]+)="([^"]*)"/g;
  for (const match of line.matchAll(pattern)) {
    attributes[match[1]] = match[2];
  }
  return attributes;
};

/**
 * Parse an IPTV M3U playlist into channel objects.
 *
 * @param {string} text Raw playlist content.
 * @returns {Array<{name: string, logo: string|null, group: string|null, url: string,
 *                  geoBlocked: boolean, not247: boolean}>}
 */
export const parseM3U = (text) => {
  const channels = [];
  const lines = text.split(/\r?\n/);
  let pending = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const comma = findNameSeparator(line);
      const attributes = parseAttributes(line.slice(0, comma === -1 ? undefined : comma));
      let name = comma === -1 ? '' : line.slice(comma + 1).trim();

      const geoBlocked = /\[Geo-blocked\]/i.test(name);
      const not247 = /\[Not 24\/7\]/i.test(name);
      name = name.replace(/\s*\[(?:Geo-blocked|Not 24\/7)\]\s*/gi, '').trim();

      pending = {
        name,
        logo: attributes['tvg-logo'] || null,
        group: attributes['group-title'] || null,
        url: null,
        geoBlocked,
        not247,
      };
      continue;
    }

    if (line.startsWith('#')) continue;

    if (pending) {
      channels.push({ ...pending, url: line });
      pending = null;
    }
  }

  return channels;
};

/**
 * Load and parse a playlist URL.
 *
 * @param {string} url Playlist URL.
 * @param {AbortSignal} [signal] Optional abort signal.
 * @returns {Promise<Array>} Parsed channels.
 */
export const loadPlaylist = async (url, signal) => {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Playlist request failed: ${response.status} ${response.statusText}`);
  }
  return parseM3U(await response.text());
};
