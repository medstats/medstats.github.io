// Ark+ preprocessing and postprocessing helpers.
// Input tensor `normalized_rgb`: FP32 NHWC [1, 768, 768, 3].
// Normalization: pixel / 255, subtract [0.485, 0.456, 0.406], divide by [0.229, 0.224, 0.225].

var ARK_SIZE = 768;
var ARK_MEAN = [0.485, 0.456, 0.406];
var ARK_STD = [0.229, 0.224, 0.225];

function rgbaToArkTensor(rgba, width, height) {
  var expected = ARK_SIZE * ARK_SIZE * 4;
  if (!rgba || width !== ARK_SIZE || height !== ARK_SIZE || rgba.length !== expected) {
    throw new Error("Expected 768x768 RGBA buffer, got " + width + "x" + height);
  }
  var out = new Float32Array(ARK_SIZE * ARK_SIZE * 3);
  var inv255 = 1 / 255;
  var m0 = ARK_MEAN[0], m1 = ARK_MEAN[1], m2 = ARK_MEAN[2];
  var s0 = ARK_STD[0], s1 = ARK_STD[1], s2 = ARK_STD[2];
  var pixels = ARK_SIZE * ARK_SIZE;
  for (var i = 0, si = 0, di = 0; i < pixels; i++, si += 4, di += 3) {
    out[di] = (rgba[si] * inv255 - m0) / s0;
    out[di + 1] = (rgba[si + 1] * inv255 - m1) / s1;
    out[di + 2] = (rgba[si + 2] * inv255 - m2) / s2;
  }
  return out;
}

function sigmoid(x) {
  if (x >= 0) {
    var z = Math.exp(-x);
    return 1 / (1 + z);
  }
  var e = Math.exp(x);
  return e / (1 + e);
}
