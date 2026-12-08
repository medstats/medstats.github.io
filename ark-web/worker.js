importScripts("../fundus-app/vendor/ort.min.js");
importScripts("model-cache.js");
importScripts("preprocess.js");
importScripts("heads.js");

ort.env.wasm.wasmPaths = new URL("../fundus-app/vendor/", self.location.href).href;
ort.env.wasm.numThreads =
  (typeof crossOriginIsolated !== "undefined" && crossOriginIsolated)
    ? Math.min(4, navigator.hardwareConcurrency || 4)
    : 1;

var ARK_REVISION = "27c617e6787255a57b6326e7d0a40fe1092d3482";
var ARK_MODEL_URL =
  "https://huggingface.co/AnupamK/ark-plus-onnx/resolve/" +
  ARK_REVISION +
  "/Ark6-Swin-Large-768-fp32.onnx";
var ARK_MODEL_BYTES = 842671258;

var session = null;
var activeBackend = null;
var lastLoadStats = null;

function report(message) {
  self.postMessage({ type: "status", message: message });
}

function progress(value, label) {
  self.postMessage({ type: "progress", value: value, label: label });
}

async function hasWebGPUAdapter() {
  if (typeof navigator === "undefined" || !navigator.gpu || typeof navigator.gpu.requestAdapter !== "function") {
    return { available: false, reason: "navigator.gpu is not available in this browser/worker" };
  }
  try {
    var adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      return { available: false, reason: "No WebGPU adapter returned by browser" };
    }
    return { available: true, reason: null };
  } catch (err) {
    return { available: false, reason: err && err.message ? err.message : String(err) };
  }
}

async function createSessionWithBackend(bytes, requestedBackend) {
  var fallbackNote = null;
  var providersToTry = [];

  if (requestedBackend === "webgpu") {
    var gpuCheck = await hasWebGPUAdapter();
    if (!gpuCheck.available) {
      throw new Error("WebGPU unavailable: " + gpuCheck.reason);
    }
    providersToTry = ["webgpu"];
  } else if (requestedBackend === "wasm") {
    providersToTry = ["wasm"];
  } else {
    var autoGpu = await hasWebGPUAdapter();
    if (autoGpu.available) {
      providersToTry = ["webgpu", "wasm"];
    } else {
      providersToTry = ["wasm"];
      fallbackNote = "WebGPU unavailable (" + autoGpu.reason + "); using WASM.";
    }
  }

  var lastErr = null;
  for (var i = 0; i < providersToTry.length; i++) {
    var ep = providersToTry[i];
    report("Initializing ONNX Runtime Web session (" + ep.toUpperCase() + ")…");
    var t0 = performance.now();
    try {
      var s = await ort.InferenceSession.create(bytes, { executionProviders: [ep] });
      var initMs = performance.now() - t0;
      return { session: s, backend: ep, initMs: initMs, fallbackNote: fallbackNote };
    } catch (err) {
      lastErr = err;
      var msg = err && err.message ? err.message : String(err);
      if (ep === "webgpu" && i + 1 < providersToTry.length) {
        fallbackNote = "WebGPU session init failed (" + msg + "); fell back to WASM.";
        report(fallbackNote);
      } else {
        throw new Error("Session init failed on " + ep.toUpperCase() + ": " + msg);
      }
    }
  }
  throw lastErr || new Error("No execution provider succeeded.");
}

async function ensureSession(requestedBackend, customUrl) {
  var url = customUrl || ARK_MODEL_URL;
  if (session && (!requestedBackend || requestedBackend === "auto" || requestedBackend === activeBackend)) {
    return session;
  }
  if (session) {
    try { await session.release(); } catch (_) {}
    session = null;
    activeBackend = null;
  }

  var got = await loadCachedModel(url, report, customUrl ? null : ARK_MODEL_BYTES, progress);
  var created;
  try {
    created = await createSessionWithBackend(got.bytes, requestedBackend || "auto");
  } finally {
    // Release the ~804 MiB JS buffer immediately so mobile tabs do not hold duplicate copies.
    got.bytes = null;
  }

  session = created.session;
  activeBackend = created.backend;
  lastLoadStats = {
    backend: activeBackend,
    source: got.source,
    saved: got.saved,
    cacheError: got.cacheError,
    fetchMs: got.fetchMs,
    cacheReadMs: got.cacheReadMs,
    initMs: created.initMs,
    fallbackNote: created.fallbackNote
  };
  self.postMessage({ type: "ready", stats: lastLoadStats });
  return session;
}

function validateAndFormatLogits(outputTensor) {
  if (!outputTensor || !outputTensor.dims || !outputTensor.data) {
    throw new Error("Missing `logits` output tensor.");
  }
  var dims = outputTensor.dims;
  if (dims.length !== 2 || dims[0] !== 1 || dims[1] !== ARK_TOTAL_LOGITS) {
    throw new Error("Unexpected `logits` shape [" + dims.join(",") + "], expected [1,52].");
  }
  var raw = outputTensor.data;
  if (raw.length !== ARK_TOTAL_LOGITS) {
    throw new Error("Unexpected `logits` length " + raw.length + ", expected 52.");
  }
  var logits = new Array(ARK_TOTAL_LOGITS);
  var probs = new Array(ARK_TOTAL_LOGITS);
  for (var i = 0; i < ARK_TOTAL_LOGITS; i++) {
    var v = Number(raw[i]);
    if (!Number.isFinite(v)) {
      throw new Error("Non-finite logit at index " + i + ": " + raw[i]);
    }
    logits[i] = v;
    probs[i] = sigmoid(v);
  }
  return { logits: logits, probs: probs };
}

async function runImage(m) {
  var s = await ensureSession(m.backend, m.modelUrl);
  report("Running Ark+ inference (" + activeBackend.toUpperCase() + ")…");
  progress(0.5, "Running inference…");
  var t0 = performance.now();
  var inputTensorData = m.tensor instanceof Float32Array
    ? m.tensor
    : rgbaToArkTensor(m.rgba, m.w, m.h);
  var feeds = {
    normalized_rgb: new ort.Tensor("float32", inputTensorData, [1, ARK_SIZE, ARK_SIZE, 3])
  };
  var outputs = await s.run(feeds);
  var inferMs = performance.now() - t0;
  var parsed = validateAndFormatLogits(outputs.logits);
  progress(1, "Inference complete");
  self.postMessage({
    type: "result",
    logits: parsed.logits,
    probs: parsed.probs,
    inferMs: inferMs,
    backend: activeBackend,
    loadStats: lastLoadStats
  });
}

self.onmessage = async function (ev) {
  var m = ev.data || {};
  try {
    if (m.type === "check_cache") {
      var cached = await isModelCached(m.modelUrl || ARK_MODEL_URL);
      self.postMessage({ type: "cache_status", cached: cached });
      return;
    }
    if (m.type === "clear_cache") {
      var deleted = await clearCachedModel(m.modelUrl || ARK_MODEL_URL);
      if (session) {
        try { await session.release(); } catch (_) {}
        session = null;
        activeBackend = null;
      }
      self.postMessage({ type: "cache_cleared", deleted: deleted });
      return;
    }
    if (m.type === "init") {
      await ensureSession(m.backend, m.modelUrl);
      return;
    }
    if (m.type === "run") {
      await runImage(m);
      return;
    }
  } catch (e) {
    self.postMessage({
      type: "error",
      message: String((e && e.message) || e),
      stack: e && e.stack ? String(e.stack) : ""
    });
  }
};
