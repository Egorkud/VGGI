'use strict';

// =========================================================================
// Texture coordinate transformation: scaling around a user point
// (task "Operations on texture coordinates", variant 9 -- odd -> scaling)
// =========================================================================
//
// The user point p = (pu, pv) lives in TEXTURE space, both coordinates in
// [0, 1]. Every texture coordinate uv of the surface is transformed as
//
//      uv' = p + (uv - p) / k
//
// k > 1 -> the texture looks k times BIGGER (zoom in around p),
// k < 1 -> the texture looks smaller and repeats (wrap mode REPEAT).
// The point p itself is a fixed point: uv = p  ->  uv' = p.
//
// The scaling is uniform (same factor along s and t), so the direction of
// the texture axes on the surface does not change and the tangent frame
// (T, B, N) used for normal mapping stays valid without any changes.

const TEX_SCALE_MIN = 0.2;
const TEX_SCALE_MAX = 5.0;

const TEX_TRANSFORM_DEFAULTS = { pu: 0.5, pv: 0.5, k: 1.0 };

/** Current state: user point (pu, pv) and scale factor k. */
const texTransform = Object.assign({}, TEX_TRANSFORM_DEFAULTS);

/** Callbacks run after every change of texTransform (UI labels, slider). */
const texTransformListeners = [];

function clamp(x, lo, hi) {
    return Math.min(hi, Math.max(lo, x));
}

/**
 * Changes some fields of texTransform, clamps them to their ranges
 * (pu, pv in [0,1]; k in [TEX_SCALE_MIN, TEX_SCALE_MAX]) and notifies
 * the listeners. Fields that are not given keep their values.
 */
function setTexTransform(changes) {
    const next = Object.assign({}, texTransform, changes);
    texTransform.pu = clamp(next.pu, 0, 1);
    texTransform.pv = clamp(next.pv, 0, 1);
    texTransform.k = clamp(next.k, TEX_SCALE_MIN, TEX_SCALE_MAX);
    for (const fn of texTransformListeners) fn(texTransform);
}

/**
 * 3x3 homogeneous matrix of the scaling around p in 2D:
 *
 *     M = Translate(p) * Scale(s) * Translate(-p),   s = 1/k
 *
 *         | s  0  pu*(1-s) |
 *     M = | 0  s  pv*(1-s) |      uv' = M * (u, v, 1)^T
 *         | 0  0  1        |
 *
 * WebGL expects matrices in COLUMN-MAJOR order (and uniformMatrix3fv
 * requires transpose = false in WebGL1), so the array lists column 0,
 * then column 1, then column 2 (the translation column).
 */
function texScaleAroundPointMatrix(pu, pv, k) {
    const s = 1 / k;
    return new Float32Array([
        s, 0, 0,                        // column 0
        0, s, 0,                        // column 1
        pu * (1 - s), pv * (1 - s), 1,  // column 2: translation
    ]);
}

/**
 * Position of the user point on the surface (world coordinates).
 * Inverse of the texture mapping texU = u/2PI, texV = (v+PI)/2PI:
 *     u = pu * 2PI,   v = -PI + pv * 2PI
 * and then the Snail surface formulas (snailPoint from model.js).
 */
function texPointOnSurface() {
    const u = U_MIN + texTransform.pu * (U_MAX - U_MIN);
    const v = V_MIN + texTransform.pv * (V_MAX - V_MIN);
    return snailPoint(u, v);
}
