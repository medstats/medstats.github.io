var worker = new Worker("worker.js?v=1");

var modelReady = false;
var hasImage = false;
var busy = false;
var currentRgba = null;

function el(id) {
  return document.getElementById(id);
}

function setStatus(text) {
  el("status").textContent = text;
}

function showError(msg) {
  el("errorText").textContent = msg;
  el("errorBox").style.display = "block";
}

function clearError() {
  el("errorBox").style.display = "none";
  el("errorText").textContent = "";
}

function showWarn(msg) {
  if (!msg) {
    el("warnBox").style.display = "none";
    el("warnBox").textContent = "";
    return;
  }
  el("warnBox").textContent = msg;
  el("warnBox").style.display = "block";
}

function fmtMs(ms) {
  if (ms === null || ms === undefined || isNaN(ms)) return "—";
  if (ms >= 1000) return (ms / 1000).toFixed(2) + " s";
  return Math.round(ms) + " ms";
}

function updateButtons() {
  el("loadBtn").disabled = busy;
  el("backendSelect").disabled = busy;
  el("runBtn").disabled = !(modelReady && hasImage) || busy;
}

function updateCacheBadge(cached, note) {
  var b = el("cacheBadge");
  if (cached) {
    b.textContent = "Cache: saved on device";
    b.className = "badge ok";
    el("clearCacheBtn").disabled = busy;
  } else {
    b.textContent = note || "Cache: not cached";
    b.className = "badge";
    el("clearCacheBtn").disabled = true;
  }
}

function updateBackendBadge(backend) {
  var b = el("backendBadge");
  if (!backend) {
    b.textContent = "Backend: not loaded";
    b.className = "badge";
  } else {
    b.textContent = "Backend: " + backend.toUpperCase();
    b.className = "badge ok";
  }
}

function renderLoadStats(stats) {
  if (!stats) return;
  updateBackendBadge(stats.backend);
  el("mBackend").textContent = stats.backend ? stats.backend.toUpperCase() : "—";
  if (stats.source === "cache") {
    el("mFetch").textContent = fmtMs(stats.cacheReadMs) + " (cache)";
  } else {
    el("mFetch").textContent = fmtMs(stats.fetchMs) + " (network)";
  }
  el("mInit").textContent = fmtMs(stats.initMs);
  updateCacheBadge(stats.saved, stats.saved ? null : "Cache: session only");

  var warnings = [];
  if (stats.cacheError) warnings.push(stats.cacheError);
  if (stats.fallbackNote) warnings.push(stats.fallbackNote);
  showWarn(warnings.join(" "));
}

worker.onmessage = function (ev) {
  var m = ev.data || {};
  if (m.type === "cache_status") {
    updateCacheBadge(m.cached);
    return;
  }
  if (m.type === "cache_cleared") {
    modelReady = false;
    updateBackendBadge(null);
    updateCacheBadge(false);
    el("mFetch").textContent = "—";
    el("mInit").textContent = "—";
    el("mInfer").textContent = "—";
    el("mBackend").textContent = "—";
    setStatus(m.deleted ? "Cached model removed from device storage." : "No cached model found.");
    busy = false;
    updateButtons();
    return;
  }
  if (m.type === "status") {
    setStatus(m.message);
    return;
  }
  if (m.type === "progress") {
    var pct = Math.max(0, Math.min(100, Math.round(100 * (m.value || 0))));
    el("bar").style.width = pct + "%";
    if (m.label) setStatus(m.label);
    return;
  }
  if (m.type === "ready") {
    modelReady = true;
    busy = false;
    el("bar").style.width = "100%";
    renderLoadStats(m.stats);
    setStatus(
      "Model ready (" +
        m.stats.backend.toUpperCase() +
        "). " +
        (hasImage ? "Click Run Ark+." : "Select a chest X-ray image.")
    );
    updateButtons();
    return;
  }
  if (m.type === "result") {
    busy = false;
    el("bar").style.width = "100%";
    el("mInfer").textContent = fmtMs(m.inferMs);
    if (m.loadStats) renderLoadStats(m.loadStats);
    renderResults(m);
    setStatus("Inference complete (" + m.backend.toUpperCase() + ", " + fmtMs(m.inferMs) + ").");
    updateButtons();
    if (window._arkTestResolve) {
      var res = window._arkTestResolve;
      window._arkTestResolve = null;
      window._arkTestReject = null;
      res(m);
    }
    return;
  }
  if (m.type === "error") {
    busy = false;
    el("bar").style.width = "0%";
    showError(m.message + (m.stack ? " | " + m.stack : ""));
    setStatus("Failed. See error details below and retry.");
    updateButtons();
    if (window._arkTestReject) {
      var rej = window._arkTestReject;
      window._arkTestResolve = null;
      window._arkTestReject = null;
      rej(new Error(m.message));
    }
  }
};

worker.onerror = function (e) {
  busy = false;
  showError("Worker error: " + (e.message || e));
  setStatus("Worker error.");
  updateButtons();
};

function startModelLoad(overrideBackend) {
  if (busy) return;
  clearError();
  showWarn("");
  busy = true;
  modelReady = false;
  el("bar").style.width = "0%";
  updateButtons();
  var backend = overrideBackend || el("backendSelect").value;
  if (overrideBackend) el("backendSelect").value = overrideBackend;
  setStatus("Starting model load (" + backend + ")…");
  worker.postMessage({ type: "init", backend: backend });
}

el("loadBtn").addEventListener("click", function () {
  startModelLoad();
});

el("retryBtn").addEventListener("click", function () {
  startModelLoad();
});

el("fallbackWasmBtn").addEventListener("click", function () {
  startModelLoad("wasm");
});

el("clearCacheBtn").addEventListener("click", function () {
  if (busy) return;
  clearError();
  showWarn("");
  busy = true;
  updateButtons();
  setStatus("Clearing cached model…");
  worker.postMessage({ type: "clear_cache" });
});

el("file").addEventListener("change", function (e) {
  var f = e.target.files && e.target.files[0];
  if (!f) return;
  clearError();
  var img = new Image();
  var objUrl = URL.createObjectURL(f);
  img.onload = function () {
    URL.revokeObjectURL(objUrl);
    var c = el("prev");
    c.width = 768;
    c.height = 768;
    var ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, 768, 768);
    currentRgba = ctx.getImageData(0, 0, 768, 768).data;
    hasImage = true;
    el("fileInfo").textContent = f.name + " (" + img.naturalWidth + "×" + img.naturalHeight + " → 768×768)";
    setStatus(modelReady ? "Image loaded. Click Run Ark+." : "Image loaded. Load model to run inference.");
    updateButtons();
  };
  img.onerror = function () {
    URL.revokeObjectURL(objUrl);
    hasImage = false;
    currentRgba = null;
    showError("Could not decode image file: " + f.name);
    updateButtons();
  };
  img.src = objUrl;
});

el("runBtn").addEventListener("click", function () {
  if (!modelReady || !hasImage || !currentRgba || busy) return;
  clearError();
  busy = true;
  el("bar").style.width = "10%";
  updateButtons();
  setStatus("Preprocessing and running inference…");
  // Send a copy of the RGBA buffer so the preview stays intact.
  var rgbaCopy = new Uint8ClampedArray(currentRgba);
  worker.postMessage(
    { type: "run", rgba: rgbaCopy, w: 768, h: 768, backend: el("backendSelect").value },
    [rgbaCopy.buffer]
  );
});

function renderResults(m) {
  var grid = el("headsGrid");
  grid.innerHTML = "";
  ARK_HEADS.forEach(function (head) {
    var card = document.createElement("div");
    card.className = "head-card";

    var h3 = document.createElement("h3");
    var titleSpan = document.createElement("span");
    titleSpan.textContent = head.name;
    var sliceSpan = document.createElement("span");
    sliceSpan.className = "head-slice";
    sliceSpan.textContent = "logits [" + head.offset + ":" + (head.offset + head.count) + "]";
    h3.appendChild(titleSpan);
    h3.appendChild(sliceSpan);
    card.appendChild(h3);

    var table = document.createElement("table");
    table.className = "res";
    var thead = document.createElement("thead");
    thead.innerHTML = "<tr><th>Finding</th><th>Sigmoid</th><th>Logit</th></tr>";
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    for (var i = 0; i < head.count; i++) {
      var idx = head.offset + i;
      var p = m.probs[idx];
      var logit = m.logits[idx];
      var pct = (p * 100).toFixed(1) + "%";

      var tr = document.createElement("tr");
      var tdName = document.createElement("td");
      tdName.textContent = head.labels[i];

      var tdProb = document.createElement("td");
      var barWrap = document.createElement("span");
      barWrap.className = "bar-wrap";
      var barFill = document.createElement("div");
      barFill.className = "bar-fill" + (p >= 0.7 ? " very-high" : p >= 0.4 ? " high" : "");
      barFill.style.width = Math.round(p * 100) + "%";
      barWrap.appendChild(barFill);
      var pctText = document.createTextNode(pct);
      tdProb.appendChild(barWrap);
      tdProb.appendChild(pctText);

      var tdLogit = document.createElement("td");
      tdLogit.className = "muted";
      tdLogit.textContent = logit.toFixed(4);

      tr.appendChild(tdName);
      tr.appendChild(tdProb);
      tr.appendChild(tdLogit);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    card.appendChild(table);
    grid.appendChild(card);
  });

  el("resultMeta").textContent =
    "Backend: " + m.backend.toUpperCase() + " · Inference: " + fmtMs(m.inferMs) + " · 52 finite logits verified.";
  el("resultsPanel").style.display = "block";
}

// Programmatic helper for headless browser verification against reference tensors.
window.__arkVerifyTensor = function (float32Array, backend, modelUrl) {
  return new Promise(function (resolve, reject) {
    if (busy) return reject(new Error("Worker is busy"));
    busy = true;
    window._arkTestResolve = resolve;
    window._arkTestReject = reject;
    var copy = new Float32Array(float32Array);
    worker.postMessage(
      { type: "run", tensor: copy, backend: backend || "auto", modelUrl: modelUrl || undefined },
      [copy.buffer]
    );
  });
};

// Check if the model is already cached on startup without downloading anything.
worker.postMessage({ type: "check_cache" });
updateButtons();
