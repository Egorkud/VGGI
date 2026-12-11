'use strict';

let gl;                         // The webgl context.
let surface;                    // A surface model
let lightMarker;                // Light point + orbit
let texPointMarker;             // User point p of the texture transform
let shProgram;                  // Phong shader program (surface)
let markerProgram;              // Flat-color program (light marker)
let spaceball;                  // A SimpleRotator object that lets the user rotate the view by mouse.
let extUintIndex = null;        // OES_element_index_uint (32-bit indices), if available
let textures = null;            // { diffuse, specular, normal }; null until all are loaded

// Point light moving on a circle (world coordinates):
//   lightPos = (R*cos(t), R*sin(t), h),  t = angle changing with time
const light = {
    R: 2.2,          // orbit radius
    h: 0.8,          // orbit height (z)
    speed: 0.8,      // angular speed, rad/s
    animate: true,
    angle: 0,
};

function deg2rad(angle) {
    return angle * Math.PI / 180;
}


// Constructor
function ShaderProgram(name, program) {

    this.name = name;
    this.prog = program;

    this.Use = function() {
        gl.useProgram(this.prog);
    }
}


/** Current light position in world (model) coordinates. */
function lightPositionWorld() {
    return [light.R * Math.cos(light.angle), light.R * Math.sin(light.angle), light.h];
}

/** Normal matrix = upper-left 3x3 of transpose(inverse(ModelView)). */
function normalMatrixFrom(modelView) {
    const m = m4.transpose(m4.inverse(modelView));
    return [m[0], m[1], m[2],
            m[4], m[5], m[6],
            m[8], m[9], m[10]];
}


/* Draws the shaded surface and the light marker. */
function draw() {
    if (!textures) return;      // draw only after all three textures are loaded

    gl.clearColor(0.3,0.3,0.3,1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    /* Perspective projection. Camera is 10 units away; the field of view
       shows about +-2.7 units, enough for the surface and the light orbit. */
    let projection = m4.perspective(Math.PI/6, 1, 5, 15);

    /* Get the view matrix from the SimpleRotator object.*/
    let modelView = spaceball.getViewMatrix();

    let rotateToPointZero = m4.axisRotation([0.707,0.707,0], 0.7);
    let translateToPointZero = m4.translation(0,0,-10);

    let matAccum0 = m4.multiply(rotateToPointZero, modelView );
    let matAccum1 = m4.multiply(translateToPointZero, matAccum0 );   // final ModelView

    // ---- Surface: Phong shading ----
    shProgram.Use();
    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, matAccum1);
    gl.uniformMatrix4fv(shProgram.iProjectionMatrix, false, projection);
    gl.uniformMatrix3fv(shProgram.iNormalMatrix, false, normalMatrixFrom(matAccum1));

    // Light position: world -> eye space (multiply by ModelView), then uniform.
    const lightWorld = lightPositionWorld();
    const lightEye = m4.transformPoint(matAccum1, lightWorld);
    gl.uniform3fv(shProgram.iLightPosEye, lightEye);

    // Textures: units 0,1,2 -> samplers diffuseMap, specularMap, normalMap
    bindTextures(textures);
    gl.uniform1i(shProgram.iDiffuseMap, 0);
    gl.uniform1i(shProgram.iSpecularMap, 1);
    gl.uniform1i(shProgram.iNormalMap, 2);

    // Texture transform: scaling around the user point p (TextureTransform.js).
    // transpose MUST be false in WebGL1; the matrix is already column-major.
    gl.uniformMatrix3fv(shProgram.iTexMatrix, false,
        texScaleAroundPointMatrix(texTransform.pu, texTransform.pv, texTransform.k));

    surface.Draw();

    // ---- Light marker (flat color) ----
    markerProgram.Use();
    gl.uniformMatrix4fv(markerProgram.iModelViewProjectionMatrix, false,
                        m4.multiply(projection, matAccum1));
    lightMarker.Draw(lightWorld);

    // ---- User point p on the surface (same flat-color program) ----
    texPointMarker.Draw(texPointOnSurface());
}


/* Animation loop: the light angle changes with time. */
let lastTime = null;
function tick(time) {
    if (lastTime !== null && light.animate) {
        light.angle += light.speed * (time - lastTime) / 1000;
    }
    lastTime = time;
    draw();
    requestAnimationFrame(tick);
}


/* Initialize the WebGL context. Called from init() */
function initGL() {
    // 32-bit indices for very dense meshes (optional, see Model.BufferData).
    extUintIndex = gl.getExtension('OES_element_index_uint');

    // Phong program for the surface
    let prog = createProgram( gl, vertexShaderSource, fragmentShaderSource );
    shProgram = new ShaderProgram('Phong', prog);
    shProgram.iAttribVertex     = gl.getAttribLocation(prog, "vertex");
    shProgram.iAttribNormal     = gl.getAttribLocation(prog, "normal");
    shProgram.iAttribTexCoord   = gl.getAttribLocation(prog, "texCoord");
    shProgram.iAttribTangent    = gl.getAttribLocation(prog, "tangent");
    shProgram.iModelViewMatrix  = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iProjectionMatrix = gl.getUniformLocation(prog, "ProjectionMatrix");
    shProgram.iNormalMatrix     = gl.getUniformLocation(prog, "NormalMatrix");
    shProgram.iLightPosEye      = gl.getUniformLocation(prog, "lightPosEye");
    shProgram.iDiffuseMap       = gl.getUniformLocation(prog, "diffuseMap");
    shProgram.iSpecularMap      = gl.getUniformLocation(prog, "specularMap");
    shProgram.iNormalMap        = gl.getUniformLocation(prog, "normalMap");
    shProgram.iTexMatrix        = gl.getUniformLocation(prog, "uTexMatrix");

    // Flat-color program for the light marker
    let mprog = createProgram( gl, markerVertexShaderSource, markerFragmentShaderSource );
    markerProgram = new ShaderProgram('Marker', mprog);
    markerProgram.iAttribVertex              = gl.getAttribLocation(mprog, "vertex");
    markerProgram.iModelViewProjectionMatrix = gl.getUniformLocation(mprog, "ModelViewProjectionMatrix");
    markerProgram.iColor                     = gl.getUniformLocation(mprog, "color");
    markerProgram.iPointSize                 = gl.getUniformLocation(mprog, "pointSize");

    surface = new Model('Surface');
    surface.BufferData();

    lightMarker = new LightMarker();
    lightMarker.SetOrbit(light.R, light.h);

    texPointMarker = new TexPointMarker();

    gl.enable(gl.DEPTH_TEST);
}


/* Creates a program for use in the WebGL context gl, and returns the
 * identifier for that program.  If an error occurs while compiling or
 * linking the program, an exception of type Error is thrown.  The error
 * string contains the compilation or linking error.  If no error occurs,
 * the program identifier is the return value of the function.
 * The second and third parameters are strings that contain the
 * source code for the vertex shader and for the fragment shader.
 */
function createProgram(gl, vShader, fShader) {
    let vsh = gl.createShader( gl.VERTEX_SHADER );
    gl.shaderSource(vsh,vShader);
    gl.compileShader(vsh);
    if ( ! gl.getShaderParameter(vsh, gl.COMPILE_STATUS) ) {
        throw new Error("Error in vertex shader:  " + gl.getShaderInfoLog(vsh));
     }
    let fsh = gl.createShader( gl.FRAGMENT_SHADER );
    gl.shaderSource(fsh, fShader);
    gl.compileShader(fsh);
    if ( ! gl.getShaderParameter(fsh, gl.COMPILE_STATUS) ) {
       throw new Error("Error in fragment shader:  " + gl.getShaderInfoLog(fsh));
    }
    let prog = gl.createProgram();
    gl.attachShader(prog,vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    if ( ! gl.getProgramParameter( prog, gl.LINK_STATUS) ) {
       throw new Error("Link error in program:  " + gl.getProgramInfoLog(prog));
    }
    return prog;
}


/**
 * initialization function that will be called when the page has loaded
 */
function init() {
    let canvas;
    try {
        canvas = document.getElementById("webglcanvas");
        gl = canvas.getContext("webgl");
        if ( ! gl ) {
            throw "Browser does not support WebGL";
        }
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not get a WebGL graphics context.</p>";
        return;
    }
    try {
        initGL();  // initialize the WebGL graphics context
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not initialize the WebGL graphics context: " + e + "</p>";
        return;
    }

    spaceball = new TrackballRotator(canvas, draw, 0);
    initControls();
    initKeyboard();

    // Start rendering only when ALL three textures are ready.
    loadAllTextures()
        .then((loaded) => {
            textures = loaded;
            requestAnimationFrame(tick);   // start the light animation
        })
        .catch((e) => {
            document.getElementById("canvas-holder").innerHTML = "<p>" + e.message + "</p>";
        });
}
