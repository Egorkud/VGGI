'use strict';

// Sliders for the Snail surface constants (a, b, c) and wireframe density.
// Changing a slider updates the `snail` parameters, rebuilds the polylines
// (surface.BufferData) and redraws the scene. Presets match Fig. 1-3 of the handbook.
function initControls() {
    const keys = ['a', 'b', 'c', 'uLines', 'vLines', 'pointsPerLine'];

    function refreshLabels() {
        for (const k of keys) {
            document.getElementById('val-' + k).textContent = snail[k];
        }
        for (const k of ['a', 'b', 'c']) {
            document.getElementById('cap-' + k).textContent = snail[k];
        }
    }

    function rebuild() {
        refreshLabels();
        surface.BufferData();
        draw();
    }

    function setParams(values) {
        for (const k of keys) {
            snail[k] = values[k];
            document.getElementById(k).value = values[k];
        }
        rebuild();
    }

    for (const k of keys) {
        const input = document.getElementById(k);
        input.value = snail[k];
        input.addEventListener('input', () => {
            snail[k] = parseFloat(input.value);
            rebuild();
        });
    }

    for (const btn of document.querySelectorAll('button[data-preset]')) {
        btn.addEventListener('click', () => {
            const [a, b, c] = btn.dataset.preset.split(',').map(parseFloat);
            setParams(Object.assign({}, snail, { a, b, c }));
        });
    }
    document.getElementById('reset').addEventListener('click', () => setParams(SNAIL_DEFAULTS));

    refreshLabels();
}
