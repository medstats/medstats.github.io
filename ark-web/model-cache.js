// Cache only public Ark+ model weights. Chest X-ray images and scores never leave the device.
// Streams download into a single buffer to avoid duplicate 804 MiB allocations on mobile browsers.

var ARK_CACHE_NAME = "ark-plus-models-v1";

async function isModelCached(url) {
  try {
    if (typeof caches === "undefined") return false;
    var cache = await caches.open(ARK_CACHE_NAME);
    var match = await cache.match(url);
    return !!match;
  } catch (_) {
    return false;
  }
}

async function clearCachedModel(url) {
  try {
    if (typeof caches === "undefined") return false;
    var cache = await caches.open(ARK_CACHE_NAME);
    return await cache.delete(url);
  } catch (_) {
    return false;
  }
}

async function loadCachedModel(url, report, expectedBytes, onProgress) {
  var cache = null;
  var response = null;
  var saved = false;
  var cacheError = null;
  var mb = expectedBytes ? (expectedBytes / (1024 * 1024)).toFixed(1) : null;

  try {
    if (typeof caches !== "undefined") {
      cache = await caches.open(ARK_CACHE_NAME);
      response = await cache.match(url);
    }
  } catch (err) {
    cacheError = "Cache storage unavailable (" + (err && err.message ? err.message : err) + ")";
  }

  if (response) {
    var tCache0 = performance.now();
    report("Loading cached Ark+ model from this device…");
    if (onProgress) onProgress(0.15, "Reading cached model…");
    var cachedBuf = await response.arrayBuffer();
    if (expectedBytes && Math.abs(cachedBuf.byteLength - expectedBytes) > 1024) {
      // Corrupt or incomplete cache entry: delete and re-fetch.
      try { await cache.delete(url); } catch (_) {}
      cachedBuf = null;
    } else {
      var readMs = performance.now() - tCache0;
      if (onProgress) onProgress(1, "Loaded from device cache");
      return {
        bytes: new Uint8Array(cachedBuf),
        saved: true,
        source: "cache",
        fetchMs: 0,
        cacheReadMs: readMs,
        cacheError: null
      };
    }
  }

  report("Downloading Ark+ ONNX model" + (mb ? " (" + mb + " MiB)" : "") + ". It will be cached locally if storage allows…");
  var tFetch0 = performance.now();
  var fetchResp;
  try {
    fetchResp = await fetch(url, { mode: "cors", credentials: "omit" });
  } catch (err) {
    throw new Error("Network error while downloading model: " + (err && err.message ? err.message : err));
  }
  if (!fetchResp.ok) {
    throw new Error("Model download failed: HTTP " + fetchResp.status + " " + (fetchResp.statusText || ""));
  }

  var cl = Number(fetchResp.headers.get("content-length") || 0);
  var total = cl > 0 ? cl : (expectedBytes || 0);
  var bytes = null;

  if (fetchResp.body && typeof fetchResp.body.getReader === "function") {
    var reader = fetchResp.body.getReader();
    if (total > 0) {
      bytes = new Uint8Array(total);
      var offset = 0;
      var lastReport = 0;
      while (true) {
        var step = await reader.read();
        if (step.done) break;
        var chunk = step.value;
        if (offset + chunk.byteLength > bytes.byteLength) {
          var grown = new Uint8Array(offset + chunk.byteLength);
          grown.set(bytes.subarray(0, offset), 0);
          bytes = grown;
        }
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
        var now = performance.now();
        if (onProgress && (now - lastReport > 150 || offset === total)) {
          lastReport = now;
          var pct = Math.min(1, offset / total);
          var gotMb = (offset / (1024 * 1024)).toFixed(1);
          var totMb = (total / (1024 * 1024)).toFixed(1);
          onProgress(pct, "Downloading " + gotMb + " / " + totMb + " MiB");
        }
      }
      if (offset !== bytes.byteLength) {
        bytes = bytes.slice(0, offset);
      }
    } else {
      var parts = [];
      var sum = 0;
      while (true) {
        var step2 = await reader.read();
        if (step2.done) break;
        parts.push(step2.value);
        sum += step2.value.byteLength;
      }
      bytes = new Uint8Array(sum);
      var pos = 0;
      for (var i = 0; i < parts.length; i++) {
        bytes.set(parts[i], pos);
        pos += parts[i].byteLength;
        parts[i] = null;
      }
    }
  } else {
    var buf = await fetchResp.arrayBuffer();
    bytes = new Uint8Array(buf);
  }

  var fetchMs = performance.now() - tFetch0;
  if (!bytes || !bytes.byteLength) {
    throw new Error("Downloaded model is empty.");
  }
  if (expectedBytes && Math.abs(bytes.byteLength - expectedBytes) > 1024) {
    throw new Error("Model size mismatch: got " + bytes.byteLength + " bytes, expected " + expectedBytes + " bytes.");
  }

  if (cache) {
    report("Saving model to device cache…");
    try {
      await cache.put(
        url,
        new Response(bytes, {
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Length": String(bytes.byteLength)
          }
        })
      );
      saved = true;
    } catch (err) {
      var msg = err && err.message ? err.message : String(err);
      if (err && err.name === "QuotaExceededError") {
        cacheError = "Origin storage quota exceeded (~804 MiB required); model is loaded for this session only.";
      } else {
        cacheError = "Could not persist to cache (" + msg + "); model is loaded for this session only.";
      }
    }
  } else if (!cacheError) {
    cacheError = "Cache Storage API unavailable in this browser context; model is loaded for this session only.";
  }

  return {
    bytes: bytes,
    saved: saved,
    source: "network",
    fetchMs: fetchMs,
    cacheReadMs: 0,
    cacheError: cacheError
  };
}
