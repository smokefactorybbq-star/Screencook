// Shared by the kitchen and courier boards. The order poll controls only visibility.
(function () {
  "use strict";
  var first = "cGxt4JqzrNw";
  // Cooking videos taken from the public related-video list of the starting video.
  var backup = ["9emFp9pVOh4", "6Qk-ErtGwxw", "GpNEcYL9j7E", "qCKFjMoO5Ow",
    "tfYS_bcGv0k", "yW2ZFHzHh8A", "T9RqTAPHOys", "DpRUYCI785Y", "9ota_Gq-LIQ",
    "wJP3sUbRNaE", "aoBrCkinq88", "UZxdMY9mb3o", first];
  var host = document.getElementById("idle-video");
  var id = first, seconds = 0, recent = [first], related = [];
  var visible = false, player = null, frame = null, sdkScript = null, request = null;
  var sdkTimer = 0, nextTimer = 0, errors = 0, nativePlaylist = false;

  function remember(next) {
    if (next === id) return;
    id = next;
    seconds = 0;
    recent.push(id);
    if (recent.length > 9) recent.shift();
  }

  function requestNext() {
    if (request) request.abort();
    related = [];
    var forId = id;
    var xhr = new XMLHttpRequest();
    request = xhr;
    xhr.open("GET", "/api/idle-video/next/" + forId, true);
    xhr.timeout = 8000;
    xhr.onload = function () {
      if (!visible || id !== forId || request !== xhr || xhr.status !== 200) return;
      try {
        var list = JSON.parse(xhr.responseText);
        if (Array.isArray(list)) related = list.filter(function (v) {
          return typeof v === "string" && /^[A-Za-z0-9_-]{11}$/.test(v);
        });
      } catch (_) {}
    };
    xhr.send();
  }

  function advance() {
    if (!visible || !player) return;
    clearTimeout(nextTimer);
    nextTimer = 0;
    var choices = related.concat(backup);
    var next = choices.filter(function (v) { return recent.indexOf(v) === -1; })[0];
    remember(next);
    requestNext();
    player.loadVideoById(id);
  }

  function src(nativeQueue) {
    var options = "autoplay=1&mute=1&playsinline=1&fs=0&enablejsapi=1&origin=" +
      encodeURIComponent(location.origin) + "&start=" + Math.floor(seconds);
    if (nativeQueue) options += "&loop=1&playlist=" + backup.filter(function (v) { return v !== id; }).join(",");
    return "https://www.youtube.com/embed/" + id + "?" + options;
  }

  function attachPlayer() {
    if (!visible || player || nativePlaylist || !window.YT || !window.YT.Player) return;
    clearTimeout(sdkTimer);
    player = new window.YT.Player(frame, { events: {
      onReady: function (e) {
        if (!visible || e.target !== player) return;
        e.target.mute();
        e.target.playVideo();
      },
      onStateChange: function (e) {
        if (!visible || e.target !== player) return;
        if (e.data === 1) {
          errors = 0;
          clearTimeout(nextTimer);
          nextTimer = 0;
        } else if (e.data === 0 && !nextTimer) advance();
      },
      onError: function (e) {
        if (!visible || e.target !== player || nextTimer) return;
        errors++;
        nextTimer = setTimeout(advance, Math.min(30000, 700 * errors));
      }
    } });
  }

  function ensureSdk() {
    if (window.YT && window.YT.Player) { attachPlayer(); return; }
    if (!sdkScript) {
      sdkScript = document.createElement("script");
      sdkScript.src = "https://www.youtube.com/iframe_api";
      sdkScript.onerror = function () { this.remove(); sdkScript = null; };
      document.head.appendChild(sdkScript);
    }
    // An ordinary iframe can still autoplay a multi-video playlist if the SDK is blocked.
    sdkTimer = setTimeout(function () {
      if (visible && !player && frame) { nativePlaylist = true; frame.src = src(true); }
    }, 8000);
  }

  window.onYouTubeIframeAPIReady = attachPlayer;
  window.setIdleVideo = function (show) {
    if (show === visible) return;
    visible = show;
    if (show) {
      nativePlaylist = false;
      frame = document.createElement("iframe");
      frame.title = "YouTube";
      frame.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;border:0;background:#000;z-index:10000";
      frame.setAttribute("allow", "autoplay; encrypted-media");
      frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      frame.src = src(false);
      host.appendChild(frame);
      requestNext();
      ensureSdk();
    } else {
      clearTimeout(sdkTimer);
      clearTimeout(nextTimer);
      nextTimer = 0;
      if (request) { request.abort(); request = null; }
      var old = player;
      player = null;
      if (old) {
        try {
          var time = old.getCurrentTime();
          if (time > 0 && old.getVideoData().video_id === id) seconds = time;
        } catch (_) {}
        try { old.destroy(); } catch (_) {}
      } else if (nativePlaylist) {
        remember(backup[(backup.indexOf(id) + 1) % backup.length]);
      }
      frame = null;
      host.textContent = "";
    }
  };
})();
