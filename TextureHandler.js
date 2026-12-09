'use strict';

// =========================================================================
// Texture loading: diffuse, specular and normal maps
// =========================================================================
//
// Every map is bound to its own texture unit, and the fragment shader reads
// it through a sampler2D uniform that stores the unit number:
//
//   unit 0 -> diffuseMap   (surface color)
//   unit 1 -> specularMap  (how shiny each texel is)
//   unit 2 -> normalMap    (tangent-space normals for the relief)

const TEXTURE_FILES = {
    diffuse:  'textures/diffuse.png',
    specular: 'textures/specular.png',
    normal:   'textures/normal.png',
};

function isPowerOf2(value) {
    return (value & (value - 1)) === 0;
}

/**
 * Loads one image and makes a WebGL texture from it.
 * Returns a Promise that resolves to the texture once the image is uploaded.
 *
 * WebGL 1 rule: REPEAT wrapping and mipmaps work only for power-of-two
 * sizes. Other sizes get CLAMP_TO_EDGE + LINEAR (no mipmaps).
 */
function loadTexture(url) {
    return new Promise((resolve, reject) => {
        const image = new Image();

        image.onload = () => {
            const texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, texture);

            // Images are stored top row first, but texture coordinate t = 0
            // is the BOTTOM of a texture -> flip rows while uploading.
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

            if (isPowerOf2(image.width) && isPowerOf2(image.height)) {
                gl.generateMipmap(gl.TEXTURE_2D);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            } else {
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            }
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

            resolve(texture);
        };
        image.onerror = () => reject(new Error('Cannot load texture ' + url +
            ' (open the page through a local web server, not file://)'));

        image.src = url;
    });
}

/**
 * Loads all three maps in parallel. Resolves to
 * { diffuse, specular, normal } when ALL of them are ready.
 */
function loadAllTextures() {
    return Promise.all([
        loadTexture(TEXTURE_FILES.diffuse),
        loadTexture(TEXTURE_FILES.specular),
        loadTexture(TEXTURE_FILES.normal),
    ]).then(([diffuse, specular, normal]) => ({ diffuse, specular, normal }));
}

/** Binds the three textures to units 0, 1, 2 (called before every draw). */
function bindTextures(textures) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures.diffuse);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textures.specular);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, textures.normal);
}
