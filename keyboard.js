'use strict';

// =========================================================================
// Keyboard control of the texture transformation
// =========================================================================
//
//   A / D  -> pu - / +   (move the point along the surface parameter u)
//   S / W  -> pv - / +   (move the point along the surface parameter v)
//   Q / E  -> k / STEP, k * STEP   (scale down / up, multiplicative)
//   - / +  -> same as Q / E
//
// event.code (physical key) is used instead of event.key, so the keys work
// with any keyboard layout (e.g. Ukrainian) and with Caps Lock on.

const TEX_POINT_STEP = 0.01;    // step of pu, pv per key press
const TEX_SCALE_STEP = 1.05;    // factor of k per key press

const TEX_KEY_ACTIONS = {
    KeyA:           () => setTexTransform({ pu: texTransform.pu - TEX_POINT_STEP }),
    KeyD:           () => setTexTransform({ pu: texTransform.pu + TEX_POINT_STEP }),
    KeyS:           () => setTexTransform({ pv: texTransform.pv - TEX_POINT_STEP }),
    KeyW:           () => setTexTransform({ pv: texTransform.pv + TEX_POINT_STEP }),
    KeyQ:           () => setTexTransform({ k: texTransform.k / TEX_SCALE_STEP }),
    KeyE:           () => setTexTransform({ k: texTransform.k * TEX_SCALE_STEP }),
    Minus:          () => setTexTransform({ k: texTransform.k / TEX_SCALE_STEP }),
    Equal:          () => setTexTransform({ k: texTransform.k * TEX_SCALE_STEP }),  // '+' key
    NumpadSubtract: () => setTexTransform({ k: texTransform.k / TEX_SCALE_STEP }),
    NumpadAdd:      () => setTexTransform({ k: texTransform.k * TEX_SCALE_STEP }),
};

/** Installs the keydown handler (called once from init()). */
function initKeyboard() {
    window.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.altKey || event.metaKey) return;  // keep browser shortcuts
        const action = TEX_KEY_ACTIONS[event.code];
        if (!action) return;
        action();               // holding a key auto-repeats -> smooth motion
        event.preventDefault();
    });
}
