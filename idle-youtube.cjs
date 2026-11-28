"use strict";
const path = require("node:path");
const validId = /^[A-Za-z0-9_-]{11}$/;

function recommendedIds(html, current) {
  // The public watch page puts its autoplay choice and related videos in this JSON.
  const marker = /(?:var\s+ytInitialData|window\["ytInitialData"\])\s*=\s*/.exec(html);
  if (!marker) return [];
  const start = marker.index + marker[0].length;
  const end = html.indexOf("</script>", start);
  if (end === -1) return [];
  const data = JSON.parse(html.slice(start, end).trim().replace(/;$/, ""));
  const watch = data.contents?.twoColumnWatchNextResults;
  if (!watch) return [];
  const ids = new Set();
  function add(id) {
    if (typeof id === "string" && validId.test(id) && id !== current) ids.add(id);
  }
  for (const set of watch.autoplay?.autoplay?.sets || []) {
    if (!set.mode || set.mode === "NORMAL") add(set.autoplayVideo?.watchEndpoint?.videoId);
  }
  function readCards(entries) {
    for (const entry of entries) {
      if (entry.itemSectionRenderer) readCards(entry.itemSectionRenderer.contents || []);
      add(entry.compactVideoRenderer?.videoId);
      const card = entry.lockupViewModel;
      if (card?.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") add(card.contentId);
    }
  }
  readCards(watch.secondaryResults?.secondaryResults?.results || []);
  return Array.from(ids).slice(0, 20);
}

module.exports = function installIdleVideo(app) {
  const cache = new Map();
  const pending = new Map();
  let windowStart = 0;
  let requests = 0;

  async function lookup(id) {
    const hit = cache.get(id);
    const now = Date.now();
    if (hit && hit.until > now) return hit.ids;
    if (pending.has(id)) return pending.get(id);
    if (now - windowStart >= 60000) { windowStart = now; requests = 0; }
    if (requests >= 12 || pending.size >= 3) return [];
    requests++;
    const task = (async () => {
      let ids = [];
      try {
        const response = await fetch("https://www.youtube.com/watch?v=" + id, {
          signal: AbortSignal.timeout(6000),
          headers: { Accept: "text/html", "Accept-Language": "en" }
        });
        if (response.ok) ids = recommendedIds(await response.text(), id);
      } catch { /* Consent pages, unavailable videos or a layout change use the player's backup queue. */ }
      cache.delete(id);
      if (cache.size >= 128) cache.delete(cache.keys().next().value);
      cache.set(id, { ids, until: Date.now() + (ids.length ? 3600000 : 60000) });
      return ids;
    })();
    pending.set(id, task);
    try { return await task; } finally { pending.delete(id); }
  }

  app.get("/idle-youtube.js", (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(__dirname, "idle-youtube.js"));
  });
  app.get("/api/idle-video/next/:id", async (req, res) => {
    if (!validId.test(req.params.id)) return res.status(400).json([]);
    const ids = await lookup(req.params.id);
    res.setHeader("Cache-Control", ids.length ? "public, max-age=900" : "no-store");
    res.json(ids);
  });
};
