'use strict';

// ---- Snail surface parameters -------------------------------------------
// x = a*u*sin(u)*cos(v),  y = b*u*cos(u)*cos(v),  z = -c*u*sin(v)
// u in [0, 2*PI], v in [-PI, PI]
// Adjustable parameters (changed live by the sliders in controls.js).
const SNAIL_DEFAULTS = {
    a: 1, b: 1, c: 1,   // surface constants
    nU: 60,             // number of grid cells along U  -> nU + 1 vertices
    nV: 40,             // number of grid cells along V  -> nV + 1 vertices
};
const snail = Object.assign({}, SNAIL_DEFAULTS);

const U_MIN = 0, U_MAX = 2 * Math.PI;
const V_MIN = -Math.PI, V_MAX = Math.PI;

// Max radius of the surface is 2*PI*max(a,b,c), so it is scaled to fit the
// view volume (camera sees about +-2.6 units around the origin).
const TARGET_RADIUS = 1.8;

/** Returns scaled point [x, y, z] of the Snail surface for parameters (u, v). */
function snailPoint(u, v) {
    const scale = TARGET_RADIUS / (U_MAX * Math.max(snail.a, snail.b, snail.c));
    return [
        scale * snail.a * u * Math.sin(u) * Math.cos(v),
        scale * snail.b * u * Math.cos(u) * Math.cos(v),
        -scale * snail.c * u * Math.sin(v),
    ];
}


// =========================================================================
// 0. Tangent vector: analytic partial derivative dP/du (normalized)
// =========================================================================

/**
 *   dx/du = a*cos(v)*(sin(u) + u*cos(u))
 *   dy/du = b*cos(v)*(cos(u) - u*sin(u))
 *   dz/du = -c*sin(v)
 * The common scale factor of snailPoint() is dropped: it does not change
 * the direction, and the vector is normalized anyway.
 *
 * The tangent points in the direction where texU grows, so it is the T axis
 * of the TBN frame used for normal mapping. If the length is ~0 (degenerate
 * point), a fallback unit vector is returned instead of NaN.
 */
function snailTangent(u, v) {
    const tx = snail.a * Math.cos(v) * (Math.sin(u) + u * Math.cos(u));
    const ty = snail.b * Math.cos(v) * (Math.cos(u) - u * Math.sin(u));
    const tz = -snail.c * Math.sin(v);
    const len = Math.hypot(tx, ty, tz);
    if (len < 1e-8) return [1, 0, 0];   // fallback: no NaN in the shader
    return [tx / len, ty / len, tz / len];
}


// =========================================================================
// 1. Mesh generation: (nU+1) x (nV+1) grid of vertices, 2 triangles per cell
// =========================================================================

/**
 * Vertex (i, j) corresponds to u_i = U_MIN + i*du, v_j = V_MIN + j*dv and
 * lives at index  i*(nV+1) + j  in the vertex array.
 *
 * Every grid cell is split into two triangles with the same winding:
 *
 *   (i, j+1) o-----o (i+1, j+1)
 *            | \ 2 |
 *            | 1 \ |
 *     (i, j) o-----o (i+1, j)
 *
 *   triangle 1: (i,j) (i+1,j)   (i+1,j+1)
 *   triangle 2: (i,j) (i+1,j+1) (i,j+1)
 *
 * Texture coordinates map the (u, v) domain onto [0,1] x [0,1]:
 *   texU = u / (2*PI),   texV = (v + PI) / (2*PI)
 * The seam vertices v = -PI and v = PI are separate vertices, so they get
 * texV = 0 and texV = 1 -> the texture wraps around exactly once.
 *
 * Returns { positions, texCoords, tangents: Float32Array, indices: number[] }.
 */
function createSurfaceMesh(nU, nV) {
    const cols = nV + 1;
    const positions = new Float32Array((nU + 1) * cols * 3);
    const texCoords = new Float32Array((nU + 1) * cols * 2);
    const tangents  = new Float32Array((nU + 1) * cols * 3);

    for (let i = 0; i <= nU; i++) {
        const u = U_MIN + (U_MAX - U_MIN) * i / nU;
        for (let j = 0; j <= nV; j++) {
            const v = V_MIN + (V_MAX - V_MIN) * j / nV;
            const k = i * cols + j;
            positions.set(snailPoint(u, v), k * 3);
            texCoords.set([u / (2 * Math.PI), (v + Math.PI) / (2 * Math.PI)], k * 2);
            tangents.set(snailTangent(u, v), k * 3);
        }
    }

    const indices = [];
    for (let i = 0; i < nU; i++) {
        for (let j = 0; j < nV; j++) {
            const v00 = i * cols + j;         // (i,   j)
            const v10 = (i + 1) * cols + j;   // (i+1, j)
            const v11 = v10 + 1;              // (i+1, j+1)
            const v01 = v00 + 1;              // (i,   j+1)
            indices.push(v00, v10, v11);
            indices.push(v00, v11, v01);
        }
    }

    return { positions, texCoords, tangents, indices };
}


// =========================================================================
// 2. Vertex normals: Facet Area Weighted Average
// =========================================================================

/**
 * For every triangle (p0, p1, p2):
 *   n = cross(p1 - p0, p2 - p0)       -- NOT normalized!
 * |n| = 2 * triangle area, so adding n to the normals of all three
 * vertices automatically weights every facet by its area.
 * At the end the sum of each vertex is normalized.
 *
 * Degenerate triangles (e.g. at u = 0 the whole row collapses into the
 * origin) have n = 0 and simply add nothing.
 */
function computeVertexNormals(positions, indices, nU, nV) {
    const normals = new Float32Array(positions.length);   // zero-filled

    for (let t = 0; t < indices.length; t += 3) {
        const i0 = indices[t] * 3, i1 = indices[t + 1] * 3, i2 = indices[t + 2] * 3;

        // Edges e1 = p1 - p0, e2 = p2 - p0
        const e1x = positions[i1] - positions[i0];
        const e1y = positions[i1 + 1] - positions[i0 + 1];
        const e1z = positions[i1 + 2] - positions[i0 + 2];
        const e2x = positions[i2] - positions[i0];
        const e2y = positions[i2 + 1] - positions[i0 + 1];
        const e2z = positions[i2 + 2] - positions[i0 + 2];

        // n = e1 x e2  (length = 2 * area -> area weighting for free)
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;

        for (const k of [i0, i1, i2]) {
            normals[k] += nx;
            normals[k + 1] += ny;
            normals[k + 2] += nz;
        }
    }

    // Seam: v = -PI (j = 0) and v = PI (j = nV) are the same points of the
    // surface, but two different vertices. Each copy only "sees" triangles on
    // its own side, so we add both sums together and give the result to both
    // copies -> identical normals, no visible line along the seam.
    const cols = nV + 1;
    for (let i = 0; i <= nU; i++) {
        const a = (i * cols) * 3;            // (i, 0)
        const b = (i * cols + nV) * 3;       // (i, nV)
        for (let c = 0; c < 3; c++) {
            const sum = normals[a + c] + normals[b + c];
            normals[a + c] = sum;
            normals[b + c] = sum;
        }
    }

    // Normalize every vertex normal; guard against zero length.
    for (let k = 0; k < normals.length; k += 3) {
        const len = Math.hypot(normals[k], normals[k + 1], normals[k + 2]);
        if (len > 1e-12) {
            normals[k] /= len;
            normals[k + 1] /= len;
            normals[k + 2] /= len;
        } else {
            normals[k] = 0; normals[k + 1] = 0; normals[k + 2] = 1;   // fallback
        }
    }

    return normals;
}


// =========================================================================
// 3. GPU model: VBOs for positions, normals, texcoords, tangents + indices
// =========================================================================

function Model(name) {
    this.name = name;
    this.iVertexBuffer = gl.createBuffer();   // ARRAY_BUFFER: positions
    this.iNormalBuffer = gl.createBuffer();   // ARRAY_BUFFER: normals
    this.iTexCoordBuffer = gl.createBuffer(); // ARRAY_BUFFER: texture coords (u,v)
    this.iTangentBuffer = gl.createBuffer();  // ARRAY_BUFFER: tangents dP/du
    this.iIndexBuffer = gl.createBuffer();    // ELEMENT_ARRAY_BUFFER: indices
    this.count = 0;                           // number of indices to draw
    this.indexType = gl.UNSIGNED_SHORT;

    // Regenerate vertices, normals, indices and re-upload all buffers.
    this.BufferData = function () {
        const mesh = createSurfaceMesh(snail.nU, snail.nV);
        const normals = computeVertexNormals(mesh.positions, mesh.indices, snail.nU, snail.nV);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTexCoordBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.texCoords, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTangentBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.tangents, gl.STATIC_DRAW);

        // 16-bit indices are enough for <= 65536 vertices (sliders give at most
        // 101*101). Bigger meshes need 32-bit indices: OES_element_index_uint.
        const vertexCount = mesh.positions.length / 3;
        let indexArray;
        if (vertexCount <= 65536) {
            indexArray = new Uint16Array(mesh.indices);
            this.indexType = gl.UNSIGNED_SHORT;
        } else if (extUintIndex) {
            indexArray = new Uint32Array(mesh.indices);
            this.indexType = gl.UNSIGNED_INT;
        } else {
            throw new Error('Too many vertices and OES_element_index_uint is not supported');
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indexArray, gl.STATIC_DRAW);

        this.count = indexArray.length;
    };

    this.Draw = function () {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(shProgram.iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribVertex);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.vertexAttribPointer(shProgram.iAttribNormal, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribNormal);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTexCoordBuffer);
        gl.vertexAttribPointer(shProgram.iAttribTexCoord, 2, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribTexCoord);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTangentBuffer);
        gl.vertexAttribPointer(shProgram.iAttribTangent, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(shProgram.iAttribTangent);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.drawElements(gl.TRIANGLES, this.count, this.indexType, 0);

        // The marker program uses only `vertex`: switch the others off again.
        gl.disableVertexAttribArray(shProgram.iAttribNormal);
        gl.disableVertexAttribArray(shProgram.iAttribTexCoord);
        gl.disableVertexAttribArray(shProgram.iAttribTangent);
    };
}


// =========================================================================
// 4. Light marker: a point at the light position + its circular orbit
// =========================================================================

const ORBIT_SEGMENTS = 96;

function LightMarker() {
    this.iPointBuffer = gl.createBuffer();
    this.iOrbitBuffer = gl.createBuffer();

    // Orbit = circle of radius R at height h (world coords), drawn as LINE_LOOP.
    this.SetOrbit = function (R, h) {
        const data = new Float32Array(ORBIT_SEGMENTS * 3);
        for (let k = 0; k < ORBIT_SEGMENTS; k++) {
            const t = 2 * Math.PI * k / ORBIT_SEGMENTS;
            data.set([R * Math.cos(t), R * Math.sin(t), h], k * 3);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iOrbitBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    };

    this.Draw = function (lightPosWorld) {
        const a = markerProgram.iAttribVertex;

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iOrbitBuffer);
        gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(a);
        gl.uniform4fv(markerProgram.iColor, [0.75, 0.65, 0.3, 1.0]);
        gl.uniform1f(markerProgram.iPointSize, 1.0);
        gl.drawArrays(gl.LINE_LOOP, 0, ORBIT_SEGMENTS);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iPointBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lightPosWorld), gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0);
        gl.uniform4fv(markerProgram.iColor, [1.0, 1.0, 0.6, 1.0]);
        gl.uniform1f(markerProgram.iPointSize, 14.0);
        gl.drawArrays(gl.POINTS, 0, 1);
    };
}


// =========================================================================
// 5. Texture point marker: the user point p = (pu, pv) shown on the surface
// =========================================================================

/**
 * A single big round point (gl.POINTS, drawn with the flat marker program)
 * at the surface position of the texture point p (texPointOnSurface()).
 * It shows around which point the texture is scaled.
 *
 * The snail has several overlapping whorls, so the point is often hidden
 * behind another part of the surface. Two passes make this visible:
 *   1) depth test OFF: a small dim dot  -> always seen, "behind" marker;
 *   2) depth test ON:  dark ring + bright cyan core -> covers the dim dot
 *      only where the point is really visible.
 * In pass 2 gl.depthRange(0, 0.995) pulls the point slightly towards the
 * camera, so it does not z-fight with the triangles it lies on.
 */
function TexPointMarker() {
    this.iPointBuffer = gl.createBuffer();

    this.Draw = function (pointWorld) {
        const a = markerProgram.iAttribVertex;

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iPointBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pointWorld), gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(a);

        // Pass 1: hidden part (no depth test)
        gl.disable(gl.DEPTH_TEST);
        gl.uniform4fv(markerProgram.iColor, [0.45, 0.6, 0.65, 1.0]);   // dim dot
        gl.uniform1f(markerProgram.iPointSize, 9.0);
        gl.drawArrays(gl.POINTS, 0, 1);
        gl.enable(gl.DEPTH_TEST);

        // Pass 2: visible part (depth test, small bias towards the camera)
        gl.depthRange(0.0, 0.995);
        gl.uniform4fv(markerProgram.iColor, [0.05, 0.2, 0.35, 1.0]);   // ring
        gl.uniform1f(markerProgram.iPointSize, 16.0);
        gl.drawArrays(gl.POINTS, 0, 1);
        gl.depthFunc(gl.LEQUAL);            // core on top of its own ring
        gl.uniform4fv(markerProgram.iColor, [0.2, 0.95, 1.0, 1.0]);    // core
        gl.uniform1f(markerProgram.iPointSize, 10.0);
        gl.drawArrays(gl.POINTS, 0, 1);
        gl.depthFunc(gl.LESS);
        gl.depthRange(0.0, 1.0);
    };
}
