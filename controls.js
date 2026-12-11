'use strict';

// UI: sliders for the surface (a, b, c, U/V detail) and for the light.
//  - surface sliders change `snail` and rebuild the mesh: vertices, normals,
//    indices are regenerated and re-uploaded (surface.BufferData);
//  - light sliders change `light`; the animation loop picks them up.
// Presets match Fig. 1-3 of the handbook.
// Texture scaling: slider for k and labels for pu, pv, k.
function initControls() {
    const surfaceKeys = ['a', 'b', 'c', 'nU', 'nV'];
    const lightKeys = ['R', 'h', 'speed'];

    function refreshLabels() {
        for (const k of surfaceKeys) {
            document.getElementById('val-' + k).textContent = snail[k];
        }
        for (const k of ['a', 'b', 'c']) {
            document.getElementById('cap-' + k).textContent = snail[k];
        }
        for (const k of lightKeys) {
            document.getElementById('val-' + k).textContent = light[k];
        }
        const n = snail.nU, m = snail.nV;
        document.getElementById('mesh-info').textContent =
            `${(n + 1) * (m + 1)} vertices, ${2 * n * m} triangles`;
    }

    function rebuildSurface() {
        refreshLabels();
        surface.BufferData();
        draw();
    }

    function setParams(values) {
        for (const k of surfaceKeys) {
            snail[k] = values[k];
            document.getElementById(k).value = values[k];
        }
        rebuildSurface();
    }

    // Surface sliders -> regenerate mesh
    for (const k of surfaceKeys) {
        const input = document.getElementById(k);
        input.value = snail[k];
        input.addEventListener('input', () => {
            snail[k] = parseFloat(input.value);
            rebuildSurface();
        });
    }

    // Light sliders -> new orbit (marker circle), no mesh rebuild
    for (const k of lightKeys) {
        const input = document.getElementById(k);
        input.value = light[k];
        input.addEventListener('input', () => {
            light[k] = parseFloat(input.value);
            lightMarker.SetOrbit(light.R, light.h);
            refreshLabels();
            draw();
        });
    }

    const animate = document.getElementById('animate');
    animate.checked = light.animate;
    animate.addEventListener('change', () => { light.animate = animate.checked; });

    for (const btn of document.querySelectorAll('button[data-preset]')) {
        btn.addEventListener('click', () => {
            const [a, b, c] = btn.dataset.preset.split(',').map(parseFloat);
            setParams(Object.assign({}, snail, { a, b, c }));
        });
    }
    document.getElementById('reset').addEventListener('click', () => setParams(SNAIL_DEFAULTS));

    // Texture scaling: slider for k + readout of pu, pv, k. The keyboard
    // (keyboard.js) changes the same state, so the labels and the slider are
    // refreshed from a texTransform listener, not from the slider itself.
    const texScale = document.getElementById('texScale');
    function refreshTexLabels(t) {
        document.getElementById('val-pu').textContent = t.pu.toFixed(2);
        document.getElementById('val-pv').textContent = t.pv.toFixed(2);
        document.getElementById('val-k').textContent = t.k.toFixed(2);
        texScale.value = t.k;
    }
    texTransformListeners.push(refreshTexLabels);
    texScale.addEventListener('input', () => setTexTransform({ k: parseFloat(texScale.value) }));
    document.getElementById('texReset').addEventListener('click',
        () => setTexTransform(TEX_TRANSFORM_DEFAULTS));
    refreshTexLabels(texTransform);

    refreshLabels();
}
