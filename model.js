'use strict';

// ---- Snail surface parameters -------------------------------------------
// x = a*u*sin(u)*cos(v),  y = b*u*cos(u)*cos(v),  z = -c*u*sin(v)
// u in [0, 2*PI], v in [-PI, PI]
const SNAIL_A = 1;
const SNAIL_B = 1;
const SNAIL_C = 1;

const U_MIN = 0, U_MAX = 2 * Math.PI;
const V_MIN = -Math.PI, V_MAX = Math.PI;

// Wireframe density
const U_LINES = 16;          // number of U polylines (u fixed, v varies)
const V_LINES = 24;          // number of V polylines (v fixed, u varies)
const POINTS_PER_LINE = 60;  // number of points on every polyline

// Line colors (RGBA): U polylines and V polylines are drawn differently
// so the two sets are easy to tell apart.
const U_COLOR = [0.2, 0.9, 0.3, 1];   // green
const V_COLOR = [1.0, 0.6, 0.1, 1];   // orange

// The surface has max radius ~2*PI, so it is scaled to fit the view volume
// (camera sees about +-2 units around the origin).
const MAX_SURFACE_RADIUS = 2 * Math.PI;
const TARGET_RADIUS = 1.8;
const SURFACE_SCALE = TARGET_RADIUS / MAX_SURFACE_RADIUS;

/** Returns scaled point [x, y, z] of the Snail surface for parameters (u, v). */
function snailPoint(u, v) {
    return [
        SURFACE_SCALE * SNAIL_A * u * Math.sin(u) * Math.cos(v),
        SURFACE_SCALE * SNAIL_B * u * Math.cos(u) * Math.cos(v),
        -SURFACE_SCALE * SNAIL_C * u * Math.sin(v),
    ];
}

/**
 * Wireframe model.
 *
 * Data structure:
 *   uPolylines[i] - i-th polyline for a FIXED u, v runs from V_MIN to V_MAX
 *   vPolylines[j] - j-th polyline for a FIXED v, u runs from U_MIN to U_MAX
 * Every polyline is a separate array of POINTS_PER_LINE points [x, y, z].
 *
 * For the GPU all polylines are flattened into ONE Float32Array
 * (x,y,z,x,y,z,...) -> one vertex buffer. `ranges` remembers where each
 * polyline lives in it: { offset, count, color } (offset/count in vertices),
 * so every polyline is drawn by its own
 * gl.drawArrays(gl.LINE_STRIP, offset, count).
 */
function Model(name) {
    this.name = name;
    this.iVertexBuffer = gl.createBuffer();
    this.uPolylines = [];
    this.vPolylines = [];
    this.ranges = [];

    // Fill both polyline sets from the parametric equations.
    this.CreateSurfaceData = function () {
        this.uPolylines = [];
        this.vPolylines = [];

        for (let i = 0; i < U_LINES; i++) {
            const u = U_MIN + (U_MAX - U_MIN) * i / (U_LINES - 1);
            const line = [];
            for (let k = 0; k < POINTS_PER_LINE; k++) {
                const v = V_MIN + (V_MAX - V_MIN) * k / (POINTS_PER_LINE - 1);
                line.push(snailPoint(u, v));
            }
            this.uPolylines.push(line);
        }

        for (let j = 0; j < V_LINES; j++) {
            const v = V_MIN + (V_MAX - V_MIN) * j / (V_LINES - 1);
            const line = [];
            for (let k = 0; k < POINTS_PER_LINE; k++) {
                const u = U_MIN + (U_MAX - U_MIN) * k / (POINTS_PER_LINE - 1);
                line.push(snailPoint(u, v));
            }
            this.vPolylines.push(line);
        }
    };

    // Flatten all polylines into one Float32Array and upload it to the GPU.
    this.BufferData = function () {
        this.CreateSurfaceData();

        const data = [];
        this.ranges = [];
        const sets = [
            { lines: this.uPolylines, color: U_COLOR },
            { lines: this.vPolylines, color: V_COLOR },
        ];
        for (const set of sets) {
            for (const line of set.lines) {
                this.ranges.push({ offset: data.length / 3, count: line.length, color: set.color });
                for (const p of line) data.push(p[0], p[1], p[2]);
            }
        }

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    };

    this.Draw = function () {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);

        for (const r of this.ranges) {
            gl.uniform4fv(shProgram.iColor, r.color);
            gl.drawArrays(gl.LINE_STRIP, r.offset, r.count);
        }
    };
}
