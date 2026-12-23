// Block Tank Wars - Custom WebGL 3D Voxel & Articulated Tank Engine
window.BTW = window.BTW || {};

(function () {
  // Column-major 4x4 matrix utilities
  function mat4Identity() {
    const m = new Float32Array(16);
    m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
    return m;
  }

  function mat4Multiply(out, a, b) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

    let b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
    out[0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    b0 = b[4]; b1 = b[5]; b2 = b[6]; b3 = b[7];
    out[4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[5] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[6] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[7] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    b0 = b[8]; b1 = b[9]; b2 = b[10]; b3 = b[11];
    out[8] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[9] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[10] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[11] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    b0 = b[12]; b1 = b[13]; b2 = b[14]; b3 = b[15];
    out[12] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[13] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[14] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[15] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    return out;
  }

  function mat4Perspective(out, fovy, aspect, near, far) {
    const f = 1.0 / Math.tan(fovy / 2);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
    return out;
  }

  function mat4LookAt(out, eye, center, up) {
    let zx = eye[0] - center[0];
    let zy = eye[1] - center[1];
    let zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }

  function mat4Invert(out, a) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return null;
    det = 1.0 / det;

    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out;
  }

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const n = parseInt(clean, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  const VS_SRC = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec2 aUV;

    uniform mat4 uViewProj;
    uniform mat4 uModel;
    uniform vec2 uUVOffset;
    uniform vec2 uUVScale;

    varying vec3 vNormal;
    varying vec2 vUV;
    varying vec3 vWorldPos;

    void main() {
      vec4 world = uModel * vec4(aPos, 1.0);
      vWorldPos = world.xyz;
      // Extract upper-left 3x3 for normal transform (handles non-uniform scale reasonably via normalize)
      vNormal = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNormal);
      vUV = aUV * uUVScale + uUVOffset;
      gl_Position = uViewProj * world;
    }
  `;

  const FS_SRC = `
    precision mediump float;
    varying vec3 vNormal;
    varying vec2 vUV;
    varying vec3 vWorldPos;

    uniform sampler2D uTex;
    uniform vec4 uColor;
    uniform float uEmissive;
    uniform vec3 uLightDir;
    uniform vec3 uAmbientTop;
    uniform vec3 uAmbientBot;
    uniform vec3 uPointLightPos;
    uniform vec3 uPointLightColor;
    uniform float uPointLightRadius;

    void main() {
      vec4 texel = texture2D(uTex, vUV);
      vec3 base = texel.rgb * uColor.rgb;

      vec3 N = normalize(vNormal);
      float ndotl = max(dot(N, uLightDir), 0.0);
      vec3 hemi = mix(uAmbientBot, uAmbientTop, N.y * 0.5 + 0.5);
      vec3 lit = base * (hemi + vec3(0.72, 0.70, 0.65) * ndotl);

      if (uPointLightRadius > 0.01) {
        vec3 toLight = uPointLightPos - vWorldPos;
        float dist = length(toLight);
        if (dist < uPointLightRadius) {
          float att = (1.0 - dist / uPointLightRadius);
          att = att * att;
          float pNdotL = max(dot(N, toLight / max(dist, 0.001)), 0.25);
          lit += base * uPointLightColor * att * pNdotL * 1.35;
        }
      }

      vec3 finalRgb = mix(lit, base * 1.25, uEmissive);
      gl_FragColor = vec4(finalRgb, texel.a * uColor.a);
    }
  `;

  // Unit cube centered at (0, 0, 0) from -0.5 to +0.5 (36 vertices: pos3, norm3, uv2)
  function createUnitCubeData() {
    // prettier-ignore
    return new Float32Array([
      // Top (+Y)
      -0.5, 0.5, -0.5,  0, 1, 0,  0, 0,
      -0.5, 0.5,  0.5,  0, 1, 0,  0, 1,
       0.5, 0.5,  0.5,  0, 1, 0,  1, 1,
      -0.5, 0.5, -0.5,  0, 1, 0,  0, 0,
       0.5, 0.5,  0.5,  0, 1, 0,  1, 1,
       0.5, 0.5, -0.5,  0, 1, 0,  1, 0,
      // Bottom (-Y)
      -0.5,-0.5,  0.5,  0,-1, 0,  0, 0,
      -0.5,-0.5, -0.5,  0,-1, 0,  0, 1,
       0.5,-0.5, -0.5,  0,-1, 0,  1, 1,
      -0.5,-0.5,  0.5,  0,-1, 0,  0, 0,
       0.5,-0.5, -0.5,  0,-1, 0,  1, 1,
       0.5,-0.5,  0.5,  0,-1, 0,  1, 0,
      // Front (+Z)
      -0.5, 0.5,  0.5,  0, 0, 1,  0, 0,
      -0.5,-0.5,  0.5,  0, 0, 1,  0, 1,
       0.5,-0.5,  0.5,  0, 0, 1,  1, 1,
      -0.5, 0.5,  0.5,  0, 0, 1,  0, 0,
       0.5,-0.5,  0.5,  0, 0, 1,  1, 1,
       0.5, 0.5,  0.5,  0, 0, 1,  1, 0,
      // Back (-Z)
       0.5, 0.5, -0.5,  0, 0,-1,  0, 0,
       0.5,-0.5, -0.5,  0, 0,-1,  0, 1,
      -0.5,-0.5, -0.5,  0, 0,-1,  1, 1,
       0.5, 0.5, -0.5,  0, 0,-1,  0, 0,
      -0.5,-0.5, -0.5,  0, 0,-1,  1, 1,
      -0.5, 0.5, -0.5,  0, 0,-1,  1, 0,
      // Right (+X)
       0.5, 0.5,  0.5,  1, 0, 0,  0, 0,
       0.5,-0.5,  0.5,  1, 0, 0,  0, 1,
       0.5,-0.5, -0.5,  1, 0, 0,  1, 1,
       0.5, 0.5,  0.5,  1, 0, 0,  0, 0,
       0.5,-0.5, -0.5,  1, 0, 0,  1, 1,
       0.5, 0.5, -0.5,  1, 0, 0,  1, 0,
      // Left (-X)
      -0.5, 0.5, -0.5, -1, 0, 0,  0, 0,
      -0.5,-0.5, -0.5, -1, 0, 0,  0, 1,
      -0.5,-0.5,  0.5, -1, 0, 0,  1, 1,
      -0.5, 0.5, -0.5, -1, 0, 0,  0, 0,
      -0.5,-0.5,  0.5, -1, 0, 0,  1, 1,
      -0.5, 0.5,  0.5, -1, 0, 0,  1, 0
    ]);
  }

  // Flat quad on Y=0 from -0.5 to +0.5 (6 vertices) for floors, shadows, scorch marks
  function createQuadData() {
    // prettier-ignore
    return new Float32Array([
      -0.5, 0, -0.5,  0, 1, 0,  0, 0,
      -0.5, 0,  0.5,  0, 1, 0,  0, 1,
       0.5, 0,  0.5,  0, 1, 0,  1, 1,
      -0.5, 0, -0.5,  0, 1, 0,  0, 0,
       0.5, 0,  0.5,  0, 1, 0,  1, 1,
       0.5, 0, -0.5,  0, 1, 0,  1, 0
    ]);
  }

  const Renderer3D = {
    gl: null,
    canvas: null,
    program: null,
    locs: {},
    textures: {},
    cubeBuf: null,
    quadBuf: null,
    currentGeom: null,
    currentTex: null,

    projMat: mat4Identity(),
    viewMat: mat4Identity(),
    viewProjMat: mat4Identity(),
    invViewProjMat: mat4Identity(),
    modelMat: new Float32Array(16),
    camEye: [0, 12, 8],
    camTarget: [0, 0, 0],
    width: 1,
    height: 1,
    colorCache: {},

    init(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
      if (!gl) {
        alert('WebGL is required to run Bloxel.');
        return false;
      }
      this.gl = gl;

      const vs = this.compileShader(gl.VERTEX_SHADER, VS_SRC);
      const fs = this.compileShader(gl.FRAGMENT_SHADER, FS_SRC);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.useProgram(prog);
      this.program = prog;

      this.locs = {
        aPos: gl.getAttribLocation(prog, 'aPos'),
        aNormal: gl.getAttribLocation(prog, 'aNormal'),
        aUV: gl.getAttribLocation(prog, 'aUV'),
        uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
        uModel: gl.getUniformLocation(prog, 'uModel'),
        uUVOffset: gl.getUniformLocation(prog, 'uUVOffset'),
        uUVScale: gl.getUniformLocation(prog, 'uUVScale'),
        uTex: gl.getUniformLocation(prog, 'uTex'),
        uColor: gl.getUniformLocation(prog, 'uColor'),
        uEmissive: gl.getUniformLocation(prog, 'uEmissive'),
        uLightDir: gl.getUniformLocation(prog, 'uLightDir'),
        uAmbientTop: gl.getUniformLocation(prog, 'uAmbientTop'),
        uAmbientBot: gl.getUniformLocation(prog, 'uAmbientBot'),
        uPointLightPos: gl.getUniformLocation(prog, 'uPointLightPos'),
        uPointLightColor: gl.getUniformLocation(prog, 'uPointLightColor'),
        uPointLightRadius: gl.getUniformLocation(prog, 'uPointLightRadius')
      };

      this.cubeBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeBuf);
      gl.bufferData(gl.ARRAY_BUFFER, createUnitCubeData(), gl.STATIC_DRAW);

      this.quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, createQuadData(), gl.STATIC_DRAW);

      gl.enableVertexAttribArray(this.locs.aPos);
      gl.enableVertexAttribArray(this.locs.aNormal);
      gl.enableVertexAttribArray(this.locs.aUV);

      // Upload procedural pixel textures
      window.BTW.Textures.buildAll();
      const canvases = window.BTW.Textures.canvases;
      for (const key in canvases) {
        this.textures[key] = this.uploadTexture(canvases[key]);
      }

      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      // Default sun direction
      const lx = 0.42, ly = 0.82, lz = 0.38;
      const llen = Math.hypot(lx, ly, lz);
      gl.uniform3f(this.locs.uLightDir, lx / llen, ly / llen, lz / llen);
      gl.uniform1i(this.locs.uTex, 0);

      this.resize();
      return true;
    },

    compileShader(type, src) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error('Shader error:', gl.getShaderInfoLog(sh));
      }
      return sh;
    },

    uploadTexture(canvas) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      return tex;
    },

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.width = w;
      this.height = h;
      this.gl.viewport(0, 0, w, h);
    },

    rgb(hex) {
      if (!hex) return [1, 1, 1];
      if (Array.isArray(hex)) return hex;
      if (!this.colorCache[hex]) {
        this.colorCache[hex] = hexToRgb(hex);
      }
      return this.colorCache[hex];
    },

    beginFrame(eye, target, fovDeg, biome, dynLight) {
      this.resize();
      const gl = this.gl;

      if (biome === 'ice') {
        gl.clearColor(0.08, 0.14, 0.22, 1.0);
        gl.uniform3f(this.locs.uAmbientTop, 0.62, 0.72, 0.85);
        gl.uniform3f(this.locs.uAmbientBot, 0.25, 0.32, 0.44);
      } else if (biome === 'desert') {
        gl.clearColor(0.18, 0.14, 0.09, 1.0);
        gl.uniform3f(this.locs.uAmbientTop, 0.74, 0.65, 0.48);
        gl.uniform3f(this.locs.uAmbientBot, 0.30, 0.24, 0.16);
      } else if (biome === 'volcano') {
        gl.clearColor(0.12, 0.05, 0.06, 1.0);
        gl.uniform3f(this.locs.uAmbientTop, 0.68, 0.38, 0.32);
        gl.uniform3f(this.locs.uAmbientBot, 0.28, 0.12, 0.10);
      } else if (biome === 'cyber') {
        gl.clearColor(0.03, 0.05, 0.09, 1.0);
        gl.uniform3f(this.locs.uAmbientTop, 0.45, 0.70, 0.95);
        gl.uniform3f(this.locs.uAmbientBot, 0.15, 0.10, 0.30);
      } else if (biome === 'hangar') {
        gl.clearColor(0.275, 0.333, 0.416, 1.0);
        gl.uniform3f(this.locs.uAmbientTop, 0.68, 0.73, 0.84);
        gl.uniform3f(this.locs.uAmbientBot, 0.26, 0.30, 0.40);
      } else {
        gl.clearColor(0.07, 0.09, 0.13, 1.0);
        gl.uniform3f(this.locs.uAmbientTop, 0.56, 0.58, 0.64);
        gl.uniform3f(this.locs.uAmbientBot, 0.22, 0.24, 0.30);
      }

      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      this.camEye = eye;
      this.camTarget = target;
      const aspect = this.width / this.height;
      const camDist = eye && target
        ? Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2])
        : 20.0;
      const farPlane = Math.max(800.0, camDist * 8.0);
      mat4Perspective(this.projMat, (fovDeg * Math.PI) / 180, aspect, 0.5, farPlane);
      mat4LookAt(this.viewMat, eye, target, [0, 1, 0]);
      mat4Multiply(this.viewProjMat, this.projMat, this.viewMat);
      mat4Invert(this.invViewProjMat, this.viewProjMat);

      gl.uniformMatrix4fv(this.locs.uViewProj, false, this.viewProjMat);
      gl.uniform2f(this.locs.uUVOffset, 0, 0);
      gl.uniform2f(this.locs.uUVScale, 1, 1);

      if (dynLight && dynLight.radius > 0.05) {
        gl.uniform3f(this.locs.uPointLightPos, dynLight.x, dynLight.y, dynLight.z);
        gl.uniform3f(this.locs.uPointLightColor, dynLight.r, dynLight.g, dynLight.b);
        gl.uniform1f(this.locs.uPointLightRadius, dynLight.radius);
      } else {
        gl.uniform1f(this.locs.uPointLightRadius, 0.0);
      }

      this.currentGeom = null;
      this.currentTex = null;
    },

    bindGeom(type) {
      if (this.currentGeom === type) return;
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, type === 'quad' ? this.quadBuf : this.cubeBuf);
      const stride = 8 * 4;
      gl.vertexAttribPointer(this.locs.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(this.locs.aNormal, 3, gl.FLOAT, false, stride, 12);
      gl.vertexAttribPointer(this.locs.aUV, 2, gl.FLOAT, false, stride, 24);
      this.currentGeom = type;
    },

    bindTex(texName) {
      const name = this.textures[texName] ? texName : 'white';
      if (this.currentTex === name) return;
      this.gl.bindTexture(this.gl.TEXTURE_2D, this.textures[name]);
      this.currentTex = name;
    },

    // Compose world model matrix for a box with Y rotation and optional pitch:
    setModel(wx, wy, wz, sx, sy, sz, angle, pitch = 0) {
      const c = angle ? Math.cos(angle) : 1;
      const s = angle ? Math.sin(angle) : 0;
      const m = this.modelMat;
      if (!pitch) {
        m[0] = c * sx;   m[1] = 0;   m[2] = s * sx;   m[3] = 0;
        m[4] = 0;        m[5] = sy;  m[6] = 0;        m[7] = 0;
        m[8] = -s * sz;  m[9] = 0;   m[10] = c * sz;  m[11] = 0;
      } else {
        const cP = Math.cos(pitch);
        const sP = Math.sin(pitch);
        m[0] = c * cP * sx;  m[1] = -sP * sx;  m[2] = s * cP * sx;  m[3] = 0;
        m[4] = c * sP * sy;  m[5] =  cP * sy;  m[6] = s * sP * sy;  m[7] = 0;
        m[8] = -s * sz;      m[9] = 0;         m[10] = c * sz;      m[11] = 0;
      }
      m[12] = wx;      m[13] = wy; m[14] = wz;      m[15] = 1;
      this.gl.uniformMatrix4fv(this.locs.uModel, false, m);
    },

    drawBox(wx, wy, wz, sx, sy, sz, angle, texName, colorHex, alpha = 1.0, emissive = 0.0, pitch = 0) {
      const effAlpha = alpha * (this._tankAlpha !== undefined ? this._tankAlpha : 1.0);
      const effTex = (this.solidColors && this._inDrawTank) ? 'white' : texName;
      this.gl.depthMask(effAlpha >= 0.99);
      this.bindGeom('cube');
      this.bindTex(effTex);
      this.setModel(wx, wy, wz, sx, sy, sz, angle || 0, pitch || 0);
      const c = this.rgb(colorHex);
      this.gl.uniform4f(this.locs.uColor, c[0], c[1], c[2], effAlpha);
      this.gl.uniform1f(this.locs.uEmissive, emissive);
      this.gl.drawArrays(this.gl.TRIANGLES, 0, 36);
    },

    drawQuad(wx, wy, wz, sx, sz, angle, texName, colorHex, alpha = 1.0, emissive = 0.0, uvScale = 1) {
      this.gl.depthMask(alpha >= 0.99);
      this.bindGeom('quad');
      this.bindTex(texName);
      this.setModel(wx, wy, wz, sx, 1, sz, angle || 0);
      const c = this.rgb(colorHex);
      this.gl.uniform4f(this.locs.uColor, c[0], c[1], c[2], alpha);
      this.gl.uniform1f(this.locs.uEmissive, emissive);
      if (uvScale !== 1) {
        this.gl.uniform2f(this.locs.uUVScale, uvScale, uvScale);
      }
      this.gl.drawArrays(this.gl.TRIANGLES, 0, 6);
      if (uvScale !== 1) {
        this.gl.uniform2f(this.locs.uUVScale, 1, 1);
      }
    },

    // Helper: draw a box positioned in local frame (ox, oy, oz) rotated around (px, py, pz) by angle
    drawPart(px, py, pz, angle, ox, oy, oz, sx, sy, sz, texName, colorHex, emissive = 0.0, alpha = 1.0) {
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const wx = px + ox * c - oz * s;
      const wy = py + oy;
      const wz = pz + ox * s + oz * c;
      this.drawBox(wx, wy, wz, sx, sy, sz, angle, texName, colorHex, alpha, emissive);
    },

    // Articulated 3D Voxel Tank Model (shared by Hangar, Player, Enemies & Bosses!)
    drawTank(opts) {
      const {
        x,
        z,
        bodyAngle = 0,
        turretAngle = 0,
        recoil = 0,
        trackScroll = 0,
        hullColor = '#4e8c45',
        trimColor = '#34612e',
        turretColor = '#5fa654',
        weaponType = 'cannon',
        hullStyle = 'standard',
        fixedHull = false,
        fixedHullPrimary = false,
        bladeRaised = false,
        scale = 1.0,
        flash = 0,
        shield = 0,
        netStuck = false,
        isStationary = false,
        useCamo = false,
        isSieged = false,
        siegeProgress = 0,
        equippedParts = null,
        gunPart = null,
        turretPart = null,
        repairCore = false,
        commanderColor = null,
        isCommander = false,
        frontShieldHp = 0,
        alpha = 1.0
      } = opts;
      const prevTankAlpha = this._tankAlpha;
      const prevInDrawTank = this._inDrawTank;
      this._tankAlpha = alpha;
      this._inDrawTank = true;
      try {
      const effTurretAngle = fixedHull ? bodyAngle : turretAngle;
      const effGunPart = gunPart || (equippedParts && equippedParts.gun) || (weaponType === 'vulcan' ? 'gun_vulcan' : (weaponType === 'howitzer' ? 'gun_howitzer' : (weaponType === 'stalker' ? 'gun_stalker' : 'gun_standard')));
      const effTurretPart = turretPart || (equippedParts && equippedParts.turret) || 'turret_standard';
      const effEnginePart = (equippedParts && equippedParts.engine) || 'engine_standard';

      const armorTex = useCamo ? 'camo' : 'armor';
      const hc = flash > 0 ? '#ffffff' : hullColor;
      const tc = flash > 0 ? '#ffffff' : trimColor;
      const turC = flash > 0 ? '#ffffff' : turretColor;
      const em = flash > 0 ? 0.75 : 0.0;

      const is2x1Hull = !isStationary && (
        hullStyle === '2x1' ||
        weaponType === 'twin_mg_missile' ||
        weaponType === 'side_artillery' ||
        weaponType === 'quad_homing' ||
        weaponType === 'side_heavy_mg'
      );
      const isHeavyCannonHull = !isStationary && (
        hullStyle === 'heavy_cannon' ||
        weaponType === 'detonator_cannon'
      );
      const isBulldozer = !isStationary && (
        hullStyle === 'bulldozer' ||
        weaponType === 'bulldozer_blade'
      );
      const isTiger = !isStationary && (
        hullStyle === 'tiger' ||
        weaponType === 'tiger_cannon'
      );
      const isT34 = !isStationary && (
        hullStyle === 't34' ||
        weaponType === 't34_cannon'
      );
      const isSiegeTank = !isStationary && (
        hullStyle === 'siege_tank' ||
        weaponType === 'crucio_siege'
      );
      const S = scale * (isSiegeTank ? 2.0 : 1.0);

      const curSiegeProgress = isSiegeTank ? (siegeProgress !== undefined ? siegeProgress : (isSieged ? 1.0 : 0.0)) : 0.0;
      // 5-Phase Transformation Sequencing:
      // Phase 1 (0.00 -> 0.20): Corner tracks extend forward/back 3 inches (0.0762 m)
      const pExtend = Math.max(0.0, Math.min(1.0, curSiegeProgress / 0.20));
      const fExtend = pExtend * 0.0762 * S;

      // Phase 2 (0.20 -> 0.40): Mid tracks push into body flush (3 inches / 0.0762 m)
      const pMid = Math.max(0.0, Math.min(1.0, (curSiegeProgress - 0.20) / 0.20));
      const midPushOffset = pMid * 0.0762 * S;

      // Phase 3 (0.40 -> 0.60): Corner tracks pivot 30 deg outward, turret side pods move out 1.8 in
      const pPivot = Math.max(0.0, Math.min(1.0, (curSiegeProgress - 0.40) / 0.20));
      const pivotAngleRad = pPivot * (30 * Math.PI / 180);
      const turretShift = pPivot * 0.04572 * S;

      // Phase 4 (0.60 -> 0.80): Gun extends 3 in, corner tracks tilt 30 deg to ground, tank lifts
      const pPhase4 = Math.max(0.0, Math.min(1.0, (curSiegeProgress - 0.60) / 0.20));
      const gunExtend = pPhase4 * 0.0762 * S;
      const pitchAngleRad = pPhase4 * (30 * Math.PI / 180);
      const tankLift = pPhase4 * 0.054 * S;

      // Phase 5 (0.80 -> 1.00): Whole gun angles 25 deg up from turret pivot
      const pPhase5 = Math.max(0.0, Math.min(1.0, (curSiegeProgress - 0.80) / 0.20));
      const gunElevAngleRad = pPhase5 * (25 * Math.PI / 180);

      // Ground drop shadow
      if (is2x1Hull) {
        this.drawQuad(x + 0.06 * S, 0.015, z + 0.08 * S, 1.18 * S, 0.68 * S, bodyAngle, 'white', '#000000', 0.42);
      } else if (isHeavyCannonHull) {
        this.drawQuad(x + 0.06 * S, 0.015, z + 0.08 * S, 1.18 * S, 1.08 * S, bodyAngle, 'white', '#000000', 0.44);
      } else if (isBulldozer) {
        this.drawQuad(x + 0.08 * S, 0.015, z + 0.08 * S, 1.28 * S, 1.05 * S, bodyAngle, 'white', '#000000', 0.45);
      } else if (isTiger) {
        this.drawQuad(x + 0.06 * S, 0.015, z + 0.08 * S, 1.16 * S, 1.05 * S, bodyAngle, 'white', '#000000', 0.44);
      } else if (isT34) {
        this.drawQuad(x + 0.05 * S, 0.015, z + 0.08 * S, 1.12 * S, 0.96 * S, bodyAngle, 'white', '#000000', 0.42);
      } else if (isSiegeTank) {
        const sunX = 0.04 * S;
        const sunZ = 0.05 * S;
        const cBody = Math.cos(bodyAngle);
        const sBody = Math.sin(bodyAngle);
        const drawBodyShadowQuad = (ox, oz, sx, sz, al = 0.36, quadAngle = bodyAngle) => {
          const wx = x + sunX + ox * cBody - oz * sBody;
          const wz = z + sunZ + ox * sBody + oz * cBody;
          this.drawQuad(wx, 0.015, wz, sx, sz, quadAngle, 'white', '#000000', al);
        };
        const cTur = Math.cos(effTurretAngle);
        const sTur = Math.sin(effTurretAngle);
        const drawTurretShadowQuad = (ox, oz, sx, sz, al = 0.32) => {
          const wx = x + sunX + ox * cTur - oz * sTur;
          const wz = z + sunZ + ox * sTur + oz * cTur;
          this.drawQuad(wx, 0.016, wz, sx, sz, effTurretAngle, 'white', '#000000', al);
        };

        // 1. Central Chassis Hull Shadow (slightly softens as tank lifts)
        drawBodyShadowQuad(-0.01 * S, 0, 0.82 * S, 0.24 * S, 0.40 * (1.0 - pPhase4 * 0.15));

        // Helper for pivoting & tilting corner pod shadow
        const drawCornerPodShadow = (baseOx, baseOz, pivX, pivZ, rotAngle) => {
          const dx = baseOx - pivX;
          const dz = baseOz - pivZ;
          const cP = Math.cos(rotAngle);
          const sP = Math.sin(rotAngle);
          const rox = pivX + (dx * cP - dz * sP);
          const roz = pivZ + (dx * sP + dz * cP);
          const shadowLen = 0.30 * S * Math.cos(pitchAngleRad * 0.5);
          drawBodyShadowQuad(rox, roz, shadowLen, 0.12 * S, 0.42, bodyAngle + rotAngle);
        };

        // 2. Corner Track Pod Shadows (extend + pivot 30 degrees outward + tilt towards ground)
        drawCornerPodShadow( 0.26 * S + fExtend, -0.172 * S,  0.184 * S + fExtend, -0.0889 * S, -pivotAngleRad);
        drawCornerPodShadow( 0.26 * S + fExtend,  0.172 * S,  0.184 * S + fExtend,  0.0889 * S,  pivotAngleRad);
        drawCornerPodShadow(-0.26 * S - fExtend, -0.172 * S, -0.184 * S - fExtend, -0.0889 * S,  pivotAngleRad);
        drawCornerPodShadow(-0.26 * S - fExtend,  0.172 * S, -0.184 * S - fExtend,  0.0889 * S, -pivotAngleRad);

        // 3. Middle Flank Track Shadows (push inward 3 inches in Phase 2, soften as tank lifts in Phase 4)
        const midShadowAl = 0.42 * (1.0 - pPhase4 * 0.25);
        drawBodyShadowQuad(0.0, -(0.205 * S - midPushOffset), 0.26 * S, 0.10 * S, midShadowAl);
        drawBodyShadowQuad(0.0,  (0.205 * S - midPushOffset), 0.26 * S, 0.10 * S, midShadowAl);

        // 4. Turret Platform, Flanking Side Pods & Gun Shadows (gun extends 3 in Phase 4, angles 25 deg up in Phase 5)
        drawTurretShadowQuad(0.0, 0.0, 0.38 * S, 0.28 * S, 0.30);
        drawTurretShadowQuad(-0.02 * S, -(0.12 * S + turretShift), 0.20 * S, 0.08 * S, 0.28);
        drawTurretShadowQuad(-0.02 * S,  (0.12 * S + turretShift), 0.20 * S, 0.08 * S, 0.28);
        const gunShadowLen = (0.52 * S + gunExtend) * Math.cos(gunElevAngleRad);
        const gunShadowOx = 0.1789 * S + (0.32 * S + recoil * 0.3 + gunExtend * 0.5) * Math.cos(gunElevAngleRad);
        const gunShadowAl = 0.32 * (1.0 - pPhase5 * 0.20);
        drawTurretShadowQuad(gunShadowOx, 0.0, gunShadowLen, 0.13 * S, gunShadowAl);
      } else {
        this.drawQuad(x + 0.06 * S, 0.015, z + 0.08 * S, 1.05 * S, 0.98 * S, bodyAngle, 'white', '#000000', 0.42);
      }

      if (isStationary) {
        if (weaponType === 'heavy_siege_mortar') {
          // Colossal Destructible Heavy Backline Siege Mortar Battery Platform
          // Massive steel ground foundation base
          this.drawPart(x, 0, z, 0, 0, 0.14 * S, 0, 1.75 * S, 0.28 * S, 1.75 * S, 'steel', flash > 0 ? '#ffffff' : '#1c2430', em);
          // Reinforced armored pedestal rim
          this.drawPart(x, 0, z, 0, 0, 0.32 * S, 0, 1.45 * S, 0.16 * S, 1.45 * S, armorTex, tc, em);
          // Geared turntable bull-gear ring
          this.drawPart(x, 0, z, 0, 0, 0.42 * S, 0, 1.20 * S, 0.10 * S, 1.20 * S, 'steel', '#404c5d', em);
          // 4 Massive hydraulic diagonal brace outriggers
          for (const ox of [-0.78 * S, 0.78 * S]) {
            for (const oz of [-0.78 * S, 0.78 * S]) {
              this.drawPart(x, 0, z, 0, ox, 0.15 * S, oz, 0.35 * S, 0.30 * S, 0.35 * S, 'steel', '#161c24', em);
              this.drawPart(x, 0, z, 0, ox, 0.04 * S, oz, 0.44 * S, 0.08 * S, 0.44 * S, 'steel', '#4a5b73', em);
            }
          }
        } else if (weaponType === 'fortress_artillery') {
          // Massive Heavy Fortress Siege Artillery Foundation Platform
          // Heavy steel base slab
          this.drawPart(x, 0, z, 0, 0, 0.12 * S, 0, 1.48 * S, 0.24 * S, 1.48 * S, 'steel', flash > 0 ? '#ffffff' : '#28313d', em);
          // Octagonal beveled mid-step
          this.drawPart(x, 0, z, 0, 0, 0.26 * S, 0, 1.24 * S, 0.12 * S, 1.24 * S, armorTex, tc, em);
          // Geared turntable rotation race ring
          this.drawPart(x, 0, z, 0, 0, 0.34 * S, 0, 1.02 * S, 0.08 * S, 1.02 * S, 'steel', '#465366', em);
          // 4 Heavy hydraulic ground-anchor stabilizer outriggers with corner footpads
          for (const ox of [-0.62 * S, 0.62 * S]) {
            for (const oz of [-0.62 * S, 0.62 * S]) {
              this.drawPart(x, 0, z, 0, ox, 0.12 * S, oz, 0.26 * S, 0.22 * S, 0.26 * S, 'steel', '#1c222b', em);
              this.drawPart(x, 0, z, 0, ox, 0.03 * S, oz, 0.34 * S, 0.06 * S, 0.34 * S, 'steel', '#475669', em);
            }
          }
        } else {
          // High-Detail Reinforced Concrete Bunker Pillbox Base
          // Octagonal reinforced foundation platform
          this.drawPart(x, 0, z, 0, 0, 0.12 * S, 0, 1.26 * S, 0.24 * S, 1.26 * S, 'steel', flash > 0 ? '#ffffff' : '#323c4a', em);
          // Sloped armored bunker glacis collar
          this.drawPart(x, 0, z, 0, 0, 0.26 * S, 0, 1.02 * S, 0.14 * S, 1.02 * S, armorTex, tc, em);
          // Embrasured defense rim
          this.drawPart(x, 0, z, 0, 0, 0.35 * S, 0, 0.76 * S, 0.08 * S, 0.76 * S, 'steel', '#1e242d', em);
          // 4 Foundation corner rebar anchor brackets
          for (const cx of [-0.52 * S, 0.52 * S]) {
            for (const cz of [-0.52 * S, 0.52 * S]) {
              this.drawPart(x, 0, z, 0, cx, 0.14 * S, cz, 0.18 * S, 0.22 * S, 0.18 * S, 'steel', '#252d38', em);
            }
          }
        }
      } else if (is2x1Hull) {
        // 2x1 Blocky Hull (smaller front +X, larger rear -X, 2:1 length-to-width)
        const gl = this.gl;
        gl.uniform2f(this.locs.uUVOffset, 0, trackScroll % 1);
        this.drawPart(x, 0, z, bodyAngle, -0.02 * S, 0.11 * S, -0.20 * S, 0.96 * S, 0.20 * S, 0.11 * S, 'tread', '#ffffff', em);
        this.drawPart(x, 0, z, bodyAngle, -0.02 * S, 0.11 * S,  0.20 * S, 0.96 * S, 0.20 * S, 0.11 * S, 'tread', '#ffffff', em);
        gl.uniform2f(this.locs.uUVOffset, 0, 0);

        // Rear Section (-X: larger, wider, taller)
        this.drawPart(x, 0, z, bodyAngle, -0.22 * S, 0.225 * S, -0.24 * S, 0.54 * S, 0.07 * S, 0.07 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, -0.22 * S, 0.225 * S,  0.24 * S, 0.54 * S, 0.07 * S, 0.07 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, -0.2175 * S, 0.2125 * S, 0, 0.555 * S, 0.215 * S, 0.46 * S, armorTex, hc, em);
        this.drawPart(x, 0, z, bodyAngle, -0.24 * S, 0.355 * S, 0, 0.48 * S, 0.07 * S, 0.40 * S, armorTex, hc, em);
        this.drawPart(x, 0, z, bodyAngle, -0.34 * S, 0.395 * S, 0, 0.16 * S, 0.02 * S, 0.28 * S, 'tread', flash > 0 ? '#ffffff' : '#3a404d', em);
        this.drawPart(x, 0, z, bodyAngle, -0.49 * S, 0.24 * S, 0, 0.06 * S, 0.12 * S, 0.28 * S, 'tread', flash > 0 ? '#ffffff' : '#3a404d', em);
        this.drawPart(x, 0, z, bodyAngle, 0.015 * S, 0.3475 * S, 0, 0.04 * S, 0.045 * S, 0.22 * S, 'steel', flash > 0 ? '#ffffff' : '#222b38', em);

        // Front Section (+X: clearly smaller, narrower, lower)
        this.drawPart(x, 0, z, bodyAngle, 0.26 * S, 0.17 * S, 0, 0.42 * S, 0.14 * S, 0.32 * S, armorTex, hc, em);
        this.drawPart(x, 0, z, bodyAngle, 0.24 * S, 0.26 * S, 0, 0.32 * S, 0.04 * S, 0.26 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, 0.4825 * S, 0.15 * S, 0, 0.055 * S, 0.11 * S, 0.34 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, 0.47 * S, 0.215 * S, -0.11 * S, 0.04 * S, 0.04 * S, 0.06 * S, 'white', '#ffee88', 0.85);
        this.drawPart(x, 0, z, bodyAngle, 0.47 * S, 0.215 * S,  0.11 * S, 0.04 * S, 0.04 * S, 0.06 * S, 'white', '#ffee88', 0.85);
      } else if (isHeavyCannonHull) {
        // Heavy Reinforced Siege Hull (Tank 9)
        const gl = this.gl;
        gl.uniform2f(this.locs.uUVOffset, 0, trackScroll % 1);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.13 * S, -0.32 * S, 0.94 * S, 0.24 * S, 0.20 * S, 'tread', '#ffffff', em);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.13 * S,  0.32 * S, 0.94 * S, 0.24 * S, 0.20 * S, 'tread', '#ffffff', em);
        gl.uniform2f(this.locs.uUVOffset, 0, 0);

        // Heavy Side Skirts & 6 Reactive Armor Blocks
        this.drawPart(x, 0, z, bodyAngle, 0, 0.23 * S, -0.335 * S, 0.90 * S, 0.10 * S, 0.21 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.23 * S,  0.335 * S, 0.90 * S, 0.10 * S, 0.21 * S, armorTex, tc, em);
        for (const bx of [-0.28 * S, 0, 0.28 * S]) {
          this.drawPart(x, 0, z, bodyAngle, bx, 0.215 * S, -0.445 * S, 0.22 * S, 0.12 * S, 0.03 * S, armorTex, hc, em);
          this.drawPart(x, 0, z, bodyAngle, bx, 0.215 * S,  0.445 * S, 0.22 * S, 0.12 * S, 0.03 * S, armorTex, hc, em);
        }

        // Main Chassis & Upper Deck
        this.drawPart(x, 0, z, bodyAngle, -0.02 * S, 0.21 * S, 0, 0.84 * S, 0.24 * S, 0.50 * S, armorTex, hc, em);
        this.drawPart(x, 0, z, bodyAngle,  0.02 * S, 0.34 * S, 0, 0.66 * S, 0.08 * S, 0.46 * S, armorTex, hc, em);

        // Front Ramming Dozer Glacis & Headlights
        this.drawPart(x, 0, z, bodyAngle, 0.44 * S, 0.17 * S, 0, 0.10 * S, 0.15 * S, 0.54 * S, 'steel', flash > 0 ? '#ffffff' : '#3f4857', em);
        this.drawPart(x, 0, z, bodyAngle, 0.40 * S, 0.27 * S, 0, 0.10 * S, 0.08 * S, 0.44 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, 0.45 * S, 0.27 * S, -0.17 * S, 0.04 * S, 0.05 * S, 0.07 * S, 'white', '#ffee88', 0.85);
        this.drawPart(x, 0, z, bodyAngle, 0.45 * S, 0.27 * S,  0.17 * S, 0.04 * S, 0.05 * S, 0.07 * S, 'white', '#ffee88', 0.85);

        // Rear Counterweight & Twin Exhaust Stacks
        this.drawPart(x, 0, z, bodyAngle, -0.43 * S, 0.28 * S, 0, 0.12 * S, 0.18 * S, 0.46 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, -0.43 * S, 0.355 * S, -0.15 * S, 0.10 * S, 0.06 * S, 0.10 * S, 'tread', flash > 0 ? '#ffffff' : '#2e3440', em);
        this.drawPart(x, 0, z, bodyAngle, -0.43 * S, 0.355 * S,  0.15 * S, 0.10 * S, 0.06 * S, 0.10 * S, 'tread', flash > 0 ? '#ffffff' : '#2e3440', em);
      } else if (isBulldozer) {
        // High industrial crawler tracks
        const gl = this.gl;
        gl.uniform2f(this.locs.uUVOffset, 0, trackScroll % 1);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.14 * S, -0.36 * S, 1.04 * S, 0.26 * S, 0.22 * S, 'tread', '#ffffff', em);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.14 * S,  0.36 * S, 1.04 * S, 0.26 * S, 0.22 * S, 'tread', '#ffffff', em);
        gl.uniform2f(this.locs.uUVOffset, 0, 0);

        // Side track armor guards & steps
        this.drawPart(x, 0, z, bodyAngle, 0, 0.26 * S, -0.37 * S, 1.00 * S, 0.05 * S, 0.23 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.26 * S,  0.37 * S, 1.00 * S, 0.05 * S, 0.23 * S, armorTex, tc, em);

        // Main Bulldozer Engine Chassis & Lower Hull
        this.drawPart(x, 0, z, bodyAngle, -0.04 * S, 0.24 * S, 0, 0.88 * S, 0.24 * S, 0.52 * S, armorTex, hc, em);
        // Sloped Rear Engine Hood & Vents
        this.drawPart(x, 0, z, bodyAngle, -0.26 * S, 0.35 * S, 0, 0.44 * S, 0.12 * S, 0.46 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, -0.42 * S, 0.32 * S, 0, 0.12 * S, 0.08 * S, 0.38 * S, 'tread', '#2c323d', em);

        // Rear Heavy Ripper Shank & Tow Hitch
        this.drawPart(x, 0, z, bodyAngle, -0.48 * S, 0.18 * S, 0, 0.12 * S, 0.20 * S, 0.48 * S, 'steel', flash > 0 ? '#ffffff' : '#333b47', em);

        // Enclosed Armored Operator Cab (with hazard strobe on top)
        this.drawPart(x, 0, z, bodyAngle, 0.02 * S, 0.45 * S, 0, 0.38 * S, 0.24 * S, 0.42 * S, armorTex, hc, em);
        this.drawPart(x, 0, z, bodyAngle, 0.04 * S, 0.47 * S, 0, 0.36 * S, 0.16 * S, 0.435 * S, 'steel', flash > 0 ? '#ffffff' : '#1c2d3d', 0.65);
        this.drawPart(x, 0, z, bodyAngle, 0.02 * S, 0.58 * S, 0, 0.40 * S, 0.04 * S, 0.44 * S, armorTex, tc, em);
        // Safety Amber Strobe Beacon
        this.drawPart(x, 0, z, bodyAngle, 0.02 * S, 0.62 * S, 0, 0.08 * S, 0.08 * S, 0.08 * S, 'white', '#ffaa00', 0.95);

        // Vertical Diesel Exhaust Smoke Stack Pipe
        this.drawPart(x, 0, z, bodyAngle, -0.34 * S, 0.48 * S, -0.18 * S, 0.06 * S, 0.28 * S, 0.06 * S, 'tread', flash > 0 ? '#ffffff' : '#2b3038', em);
        this.drawPart(x, 0, z, bodyAngle, -0.34 * S, 0.63 * S, -0.18 * S, 0.09 * S, 0.03 * S, 0.09 * S, 'steel', flash > 0 ? '#ffffff' : '#556070', em);

        // Front Working Floodlights
        this.drawPart(x, 0, z, bodyAngle, 0.21 * S, 0.54 * S, -0.16 * S, 0.05 * S, 0.05 * S, 0.07 * S, 'white', '#ffee66', 0.90);
        this.drawPart(x, 0, z, bodyAngle, 0.21 * S, 0.54 * S,  0.16 * S, 0.05 * S, 0.05 * S, 0.07 * S, 'white', '#ffee66', 0.90);

        // ARTICULATED HYDRAULIC PLOW BLADE
        if (bladeRaised) {
          // === BLADE RAISED (HIGH SPEED 200% SPRINT MODE) ===
          for (const armZ of [-0.43 * S, 0.43 * S]) {
            this.drawPart(x, 0, z, bodyAngle, 0.12 * S, 0.38 * S, armZ, 0.68 * S, 0.09 * S, 0.07 * S, 'steel', flash > 0 ? '#ffffff' : '#3d4654', em);
            this.drawPart(x, 0, z, bodyAngle, 0.18 * S, 0.34 * S, armZ * 0.92, 0.34 * S, 0.06 * S, 0.06 * S, 'steel', '#e8f0fe', 0.5);
          }
          // Raised Blade (High at Y = 0.52S, tilted back)
          this.drawPart(x, 0, z, bodyAngle, 0.46 * S, 0.52 * S, 0, 0.14 * S, 0.34 * S, 0.96 * S, 'steel', flash > 0 ? '#ffffff' : '#455061', em);
          this.drawPart(x, 0, z, bodyAngle, 0.48 * S, 0.52 * S, 0, 0.12 * S, 0.30 * S, 0.92 * S, armorTex, hc, em);
          // Caution hazard stripes
          for (const hz of [-0.34 * S, -0.17 * S, 0, 0.17 * S, 0.34 * S]) {
            this.drawPart(x, 0, z, bodyAngle, 0.54 * S, 0.52 * S, hz, 0.02 * S, 0.26 * S, 0.07 * S, 'white', '#ffd000', 0.85);
          }
          // Heavy steel cutting scraper edge
          this.drawPart(x, 0, z, bodyAngle, 0.52 * S, 0.36 * S, 0, 0.10 * S, 0.07 * S, 0.98 * S, 'steel', '#dce7f5', 0.8);
        } else {
          // === BLADE DOWN (RAMMING & DEMOLITION 90% MODE) ===
          for (const armZ of [-0.43 * S, 0.43 * S]) {
            this.drawPart(x, 0, z, bodyAngle, 0.16 * S, 0.18 * S, armZ, 0.72 * S, 0.09 * S, 0.07 * S, 'steel', flash > 0 ? '#ffffff' : '#3d4654', em);
            this.drawPart(x, 0, z, bodyAngle, 0.16 * S, 0.24 * S, armZ * 0.92, 0.28 * S, 0.06 * S, 0.06 * S, 'steel', '#e8f0fe', 0.5);
          }
          // Lowered Heavy Steel Blade flush against ground
          this.drawPart(x, 0, z, bodyAngle, 0.54 * S, 0.18 * S, 0, 0.14 * S, 0.34 * S, 0.98 * S, 'steel', flash > 0 ? '#ffffff' : '#455061', em);
          this.drawPart(x, 0, z, bodyAngle, 0.56 * S, 0.18 * S, 0, 0.12 * S, 0.30 * S, 0.94 * S, armorTex, hc, em);
          // Caution hazard stripes
          for (const hz of [-0.34 * S, -0.17 * S, 0, 0.17 * S, 0.34 * S]) {
            this.drawPart(x, 0, z, bodyAngle, 0.62 * S, 0.18 * S, hz, 0.02 * S, 0.26 * S, 0.07 * S, 'white', '#ffd000', 0.85);
          }
          // Bottom cutting edge scraper
          this.drawPart(x, 0, z, bodyAngle, 0.60 * S, 0.05 * S, 0, 0.10 * S, 0.08 * S, 1.02 * S, 'steel', '#dce7f5', 0.8);
          // Top spill deflector lip
          this.drawPart(x, 0, z, bodyAngle, 0.50 * S, 0.34 * S, 0, 0.16 * S, 0.05 * S, 0.96 * S, armorTex, tc, em);
        }
      } else if (isTiger) {
        // Tiger I Hull (Part 4 from CAD STEP)
        const gl = this.gl;
        gl.uniform2f(this.locs.uUVOffset, 0, trackScroll % 1);
        // Wide Heavy Caterpillar Tracks (Left & Right)
        this.drawPart(x, 0, z, bodyAngle, 0, 0.12 * S, -0.34 * S, 0.96 * S, 0.23 * S, 0.22 * S, 'tread', '#ffffff', em);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.12 * S,  0.34 * S, 0.96 * S, 0.23 * S, 0.22 * S, 'tread', '#ffffff', em);
        gl.uniform2f(this.locs.uUVOffset, 0, 0);

        // Tiger I Overlapping Road Wheels (Schachtellaufwerk)
        for (const sideZ of [-0.34 * S, 0.34 * S]) {
          // Front drive sprocket & rear idler
          this.drawPart(x, 0, z, bodyAngle,  0.42 * S, 0.15 * S, sideZ, 0.14 * S, 0.14 * S, 0.23 * S, 'steel', '#4a4231', em);
          this.drawPart(x, 0, z, bodyAngle, -0.42 * S, 0.15 * S, sideZ, 0.13 * S, 0.13 * S, 0.23 * S, 'steel', '#4a4231', em);
          // 4 Overlapping road wheels along side
          for (const rx of [-0.27 * S, -0.09 * S, 0.09 * S, 0.27 * S]) {
            this.drawPart(x, 0, z, bodyAngle, rx, 0.11 * S, sideZ, 0.16 * S, 0.16 * S, 0.23 * S, armorTex, tc, em);
            this.drawPart(x, 0, z, bodyAngle, rx, 0.11 * S, sideZ * 1.05, 0.08 * S, 0.08 * S, 0.04 * S, 'steel', '#302b20', em);
          }
        }

        // Side Track Fenders / Mudguards with stepped front/rear
        this.drawPart(x, 0, z, bodyAngle,  0, 0.24 * S, -0.345 * S, 0.94 * S, 0.04 * S, 0.23 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle,  0, 0.24 * S,  0.345 * S, 0.94 * S, 0.04 * S, 0.23 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle,  0.47 * S, 0.21 * S, -0.345 * S, 0.10 * S, 0.06 * S, 0.23 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle,  0.47 * S, 0.21 * S,  0.345 * S, 0.10 * S, 0.06 * S, 0.23 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, -0.47 * S, 0.21 * S, -0.345 * S, 0.10 * S, 0.06 * S, 0.23 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, -0.47 * S, 0.21 * S,  0.345 * S, 0.10 * S, 0.06 * S, 0.23 * S, armorTex, tc, em);

        // Main Boxy Tiger I Hull Chassis
        this.drawPart(x, 0, z, bodyAngle, 0, 0.21 * S, 0, 0.88 * S, 0.22 * S, 0.50 * S, armorTex, hc, em);
        // Stepped Front Glacis Plate
        this.drawPart(x, 0, z, bodyAngle, 0.42 * S, 0.24 * S, 0, 0.08 * S, 0.18 * S, 0.50 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, 0.45 * S, 0.13 * S, 0, 0.08 * S, 0.10 * S, 0.48 * S, 'steel', '#4a4231', em);
        // Driver Visor (Fahrersehklappe) on front left & Hull Machine Gun on front right
        this.drawPart(x, 0, z, bodyAngle, 0.435 * S, 0.27 * S, -0.12 * S, 0.03 * S, 0.05 * S, 0.09 * S, 'steel', '#22221b', em);
        this.drawPart(x, 0, z, bodyAngle, 0.44 * S, 0.23 * S,  0.12 * S, 0.05 * S, 0.07 * S, 0.07 * S, 'steel', '#333126', em);
        this.drawPart(x, 0, z, bodyAngle, 0.47 * S, 0.23 * S,  0.12 * S, 0.05 * S, 0.02 * S, 0.02 * S, 'steel', '#111111', em);

        // Front Bosch Headlights
        this.drawPart(x, 0, z, bodyAngle, 0.41 * S, 0.33 * S, -0.21 * S, 0.05 * S, 0.05 * S, 0.06 * S, 'white', '#ffee88', 0.90);
        this.drawPart(x, 0, z, bodyAngle, 0.41 * S, 0.33 * S,  0.21 * S, 0.05 * S, 0.05 * S, 0.06 * S, 'white', '#ffee88', 0.90);

        // Top Hull Roof Deck with Crew Hatches
        this.drawPart(x, 0, z, bodyAngle, -0.01 * S, 0.33 * S, 0, 0.84 * S, 0.04 * S, 0.48 * S, armorTex, hc, em);
        this.drawPart(x, 0, z, bodyAngle,  0.25 * S, 0.355 * S, -0.13 * S, 0.12 * S, 0.02 * S, 0.12 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle,  0.25 * S, 0.355 * S,  0.13 * S, 0.12 * S, 0.02 * S, 0.12 * S, armorTex, tc, em);

        // Rear Engine Deck: 4 Cooling Vents & Radiator Fan Louvers
        this.drawPart(x, 0, z, bodyAngle, -0.22 * S, 0.355 * S, -0.13 * S, 0.22 * S, 0.025 * S, 0.17 * S, 'tread', '#2e291e', em);
        this.drawPart(x, 0, z, bodyAngle, -0.22 * S, 0.355 * S,  0.13 * S, 0.22 * S, 0.025 * S, 0.17 * S, 'tread', '#2e291e', em);

        // Rear Vertical Armor Plate & Characteristic Twin Exhaust Mufflers with Armored Shields
        this.drawPart(x, 0, z, bodyAngle, -0.44 * S, 0.21 * S, 0, 0.06 * S, 0.20 * S, 0.48 * S, armorTex, tc, em);
        for (const exhZ of [-0.14 * S, 0.14 * S]) {
          // Curved / boxy armored exhaust shroud shield
          this.drawPart(x, 0, z, bodyAngle, -0.47 * S, 0.24 * S, exhZ, 0.07 * S, 0.18 * S, 0.09 * S, 'steel', '#403829', em);
          // Vertical exhaust pipe
          this.drawPart(x, 0, z, bodyAngle, -0.465 * S, 0.34 * S, exhZ, 0.04 * S, 0.08 * S, 0.04 * S, 'tread', '#262219', em);
          // Curved top flame deflector cowl
          this.drawPart(x, 0, z, bodyAngle, -0.48 * S, 0.38 * S, exhZ, 0.05 * S, 0.03 * S, 0.05 * S, 'steel', '#544b37', em);
        }
      } else if (isT34) {
        // T-34-85 Hull (Part 14 from CAD STEP)
        const gl = this.gl;
        gl.uniform2f(this.locs.uUVOffset, 0, trackScroll % 1);
        // Tracks (Left & Right)
        this.drawPart(x, 0, z, bodyAngle, 0, 0.11 * S, -0.31 * S, 0.94 * S, 0.22 * S, 0.18 * S, 'tread', '#ffffff', em);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.11 * S,  0.31 * S, 0.94 * S, 0.22 * S, 0.18 * S, 'tread', '#ffffff', em);
        gl.uniform2f(this.locs.uUVOffset, 0, 0);

        // Christie Suspension: 5 Large Road Wheels per side + Front Idler & Rear Drive Sprocket
        for (const sideZ of [-0.31 * S, 0.31 * S]) {
          // Front idler (raised slightly) & Rear drive sprocket
          this.drawPart(x, 0, z, bodyAngle,  0.42 * S, 0.14 * S, sideZ, 0.12 * S, 0.12 * S, 0.19 * S, 'steel', '#3b4d36', em);
          this.drawPart(x, 0, z, bodyAngle, -0.42 * S, 0.13 * S, sideZ, 0.13 * S, 0.13 * S, 0.19 * S, 'steel', '#3b4d36', em);
          // 5 Large solid-dish road wheels
          for (const rx of [-0.32 * S, -0.16 * S, 0, 0.16 * S, 0.32 * S]) {
            this.drawPart(x, 0, z, bodyAngle, rx, 0.10 * S, sideZ, 0.15 * S, 0.15 * S, 0.19 * S, armorTex, tc, em);
            this.drawPart(x, 0, z, bodyAngle, rx, 0.10 * S, sideZ * 1.05, 0.07 * S, 0.07 * S, 0.03 * S, 'steel', '#222920', em);
          }
        }

        // Sloped Mudguards & Side Track Skirts
        this.drawPart(x, 0, z, bodyAngle,  0, 0.22 * S, -0.315 * S, 0.92 * S, 0.03 * S, 0.19 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle,  0, 0.22 * S,  0.315 * S, 0.92 * S, 0.03 * S, 0.19 * S, armorTex, tc, em);
        // Angled front mudguard flaps
        this.drawPart(x, 0, z, bodyAngle,  0.46 * S, 0.18 * S, -0.315 * S, 0.10 * S, 0.06 * S, 0.19 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle,  0.46 * S, 0.18 * S,  0.315 * S, 0.10 * S, 0.06 * S, 0.19 * S, armorTex, tc, em);

        // Main Hull Chassis with Sloped Side Sponsons
        this.drawPart(x, 0, z, bodyAngle, 0, 0.19 * S, 0, 0.86 * S, 0.20 * S, 0.44 * S, armorTex, hc, em);
        // Sloped Upper Hull Sponsons (wider top deck over tracks)
        this.drawPart(x, 0, z, bodyAngle, 0, 0.27 * S, 0, 0.82 * S, 0.08 * S, 0.48 * S, armorTex, hc, em);

        // Iconic Steep 60° Sloped Front Glacis Plate
        this.drawPart(x, 0, z, bodyAngle, 0.40 * S, 0.22 * S, 0, 0.12 * S, 0.18 * S, 0.46 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, 0.43 * S, 0.13 * S, 0, 0.08 * S, 0.10 * S, 0.42 * S, 'steel', '#3b4d36', em);

        // Driver's Hatch (center-left) & Bow Machine Gun Ball Mount (right)
        this.drawPart(x, 0, z, bodyAngle, 0.38 * S, 0.26 * S, -0.09 * S, 0.09 * S, 0.06 * S, 0.11 * S, 'steel', '#2a3626', em);
        this.drawPart(x, 0, z, bodyAngle, 0.40 * S, 0.22 * S,  0.11 * S, 0.05 * S, 0.06 * S, 0.06 * S, 'steel', '#2a3626', em);
        this.drawPart(x, 0, z, bodyAngle, 0.43 * S, 0.22 * S,  0.11 * S, 0.04 * S, 0.02 * S, 0.02 * S, 'steel', '#111111', em); // Bow MG barrel
        // Headlight on left front glacis
        this.drawPart(x, 0, z, bodyAngle, 0.42 * S, 0.28 * S, -0.19 * S, 0.04 * S, 0.05 * S, 0.05 * S, 'white', '#ffee88', 0.90);

        // Sloped Rear Engine Deck with Center Louver Vent & Radiator Mesh
        this.drawPart(x, 0, z, bodyAngle, -0.22 * S, 0.305 * S, 0, 0.26 * S, 0.025 * S, 0.28 * S, 'tread', '#232920', em);
        this.drawPart(x, 0, z, bodyAngle, -0.42 * S, 0.22 * S, 0, 0.08 * S, 0.16 * S, 0.44 * S, armorTex, tc, em);

        // Twin Rear Cylindrical Exhaust Outlets
        for (const exhZ of [-0.09 * S, 0.09 * S]) {
          this.drawPart(x, 0, z, bodyAngle, -0.45 * S, 0.24 * S, exhZ, 0.08 * S, 0.05 * S, 0.05 * S, 'tread', '#1a1f18', em);
          this.drawPart(x, 0, z, bodyAngle, -0.48 * S, 0.25 * S, exhZ, 0.03 * S, 0.04 * S, 0.04 * S, 'steel', '#3b4538', em);
        }

        // Cylindrical External Auxiliary Fuel Drums on Rear Fenders (Signature T-34 feature!)
        for (const drumZ of [-0.27 * S, 0.27 * S]) {
          this.drawPart(x, 0, z, bodyAngle, -0.24 * S, 0.30 * S, drumZ, 0.28 * S, 0.09 * S, 0.09 * S, armorTex, tc, em);
          this.drawPart(x, 0, z, bodyAngle, -0.24 * S, 0.30 * S, drumZ, 0.30 * S, 0.07 * S, 0.07 * S, 'steel', '#2d3b2a', em);
        }
        // Ditching Log / Stowage Beam on Left Fender
        this.drawPart(x, 0, z, bodyAngle, 0.08 * S, 0.25 * S, -0.26 * S, 0.38 * S, 0.045 * S, 0.045 * S, 'steel', '#54412a', em);
      } else if (isSiegeTank) {
        // === EXACT VOXELIZED CAD MODEL: CHASSIS & PODS (TIGHT CAD STANCE) ===
        const gl = this.gl;
        gl.uniform2f(this.locs.uUVOffset, 0, trackScroll % 1);
        const fx = fExtend;
        const rx = -fExtend;

        // Helper to draw corner pod boxes rigidly rotated in yaw & pitch towards ground, lifted with tank
        const drawPodPart = (pivX, pivZ, rotAngle, mxSign, ox, oy, oz, sx, sy, sz) => {
          const dx = ox - pivX;
          const dz = oz - pivZ;
          const dy = oy - 0.09 * S;

          const cY = Math.cos(rotAngle);
          const sY = Math.sin(rotAngle);
          const rox1 = dx * cY - dz * sY;
          const roz1 = dx * sY + dz * cY;
          const roy1 = dy;

          const s = mxSign * rox1;
          const cP = Math.cos(pitchAngleRad);
          const sP = Math.sin(pitchAngleRad);
          const sRot = s * cP + roy1 * sP;
          const royRot = -s * sP + roy1 * cP;

          const rox2 = mxSign * sRot;
          const roz2 = roz1;
          const roy2 = royRot;

          const rox = pivX + rox2;
          const roz = pivZ + roz2;
          const roy = (0.09 * S + tankLift) + roy2;

          const cB = Math.cos(bodyAngle);
          const sB = Math.sin(bodyAngle);
          const wx = x + rox * cB - roz * sB;
          const wy = roy;
          const wz = z + rox * sB + roz * cB;
          const boxPitch = mxSign * pitchAngleRad;
          this.drawBox(wx, wy, wz, sx, sy, sz, bodyAngle + rotAngle, 'tread', '#ffffff', 1.0, em, boxPitch);
        };

// Corner Pod: Front Left (mirrored, pointed end facing outside, pivots outward & tilts to ground: -pivotAngleRad)
        const flPivX = 0.184 * S + fx, flPivZ = -0.0889 * S, flAngle = -pivotAngleRad;
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.259 * S + fx, 0.058 * S, -0.172 * S, 0.27 * S, 0.135 * S, 0.108 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.286 * S + fx, 0.058 * S, -0.24 * S, 0.216 * S, 0.081 * S, 0.027 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.11 * S + fx, 0.085 * S, -0.172 * S, 0.027 * S, 0.135 * S, 0.108 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.407 * S + fx, 0.058 * S, -0.172 * S, 0.027 * S, 0.081 * S, 0.108 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.164 * S + fx, 0.112 * S, -0.24 * S, 0.027 * S, 0.135 * S, 0.027 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.407 * S + fx, 0.058 * S, -0.24 * S, 0.027 * S, 0.027 * S, 0.027 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.272 * S + fx, 0.112 * S, -0.24 * S, 0.189 * S, 0.027 * S, 0.027 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.205 * S + fx, 0.139 * S, -0.105 * S, 0.108 * S, 0.081 * S, 0.027 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.137 * S + fx, 0.139 * S, -0.186 * S, 0.027 * S, 0.027 * S, 0.135 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.259 * S + fx, 0.139 * S, -0.186 * S, 0.162 * S, 0.027 * S, 0.135 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.164 * S + fx, 0.153 * S, -0.172 * S, 0.027 * S, 0.054 * S, 0.108 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.353 * S + fx, 0.139 * S, -0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.299 * S + fx, 0.139 * S, -0.105 * S, 0.081 * S, 0.027 * S, 0.027 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.232 * S + fx, 0.166 * S, -0.186 * S, 0.108 * S, 0.027 * S, 0.135 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.137 * S + fx, 0.166 * S, -0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.299 * S + fx, 0.166 * S, -0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.272 * S + fx, 0.166 * S, -0.105 * S, 0.027 * S, 0.027 * S, 0.027 * S);
        drawPodPart(flPivX, flPivZ, flAngle, 1, 0.232 * S + fx, 0.193 * S, -0.172 * S, 0.108 * S, 0.027 * S, 0.054 * S);

        // Corner Pod: Front Right (mirrored, pointed end facing outside, pivots outward & tilts to ground: pivotAngleRad)
        const frPivX = 0.184 * S + fx, frPivZ = 0.0889 * S, frAngle = pivotAngleRad;
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.259 * S + fx, 0.058 * S, 0.172 * S, 0.27 * S, 0.135 * S, 0.108 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.286 * S + fx, 0.058 * S, 0.24 * S, 0.216 * S, 0.081 * S, 0.027 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.11 * S + fx, 0.085 * S, 0.172 * S, 0.027 * S, 0.135 * S, 0.108 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.407 * S + fx, 0.058 * S, 0.172 * S, 0.027 * S, 0.081 * S, 0.108 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.164 * S + fx, 0.112 * S, 0.24 * S, 0.027 * S, 0.135 * S, 0.027 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.407 * S + fx, 0.058 * S, 0.24 * S, 0.027 * S, 0.027 * S, 0.027 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.272 * S + fx, 0.112 * S, 0.24 * S, 0.189 * S, 0.027 * S, 0.027 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.205 * S + fx, 0.139 * S, 0.105 * S, 0.108 * S, 0.081 * S, 0.027 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.137 * S + fx, 0.139 * S, 0.186 * S, 0.027 * S, 0.027 * S, 0.135 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.259 * S + fx, 0.139 * S, 0.186 * S, 0.162 * S, 0.027 * S, 0.135 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.164 * S + fx, 0.153 * S, 0.172 * S, 0.027 * S, 0.054 * S, 0.108 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.353 * S + fx, 0.139 * S, 0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.299 * S + fx, 0.139 * S, 0.105 * S, 0.081 * S, 0.027 * S, 0.027 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.232 * S + fx, 0.166 * S, 0.186 * S, 0.108 * S, 0.027 * S, 0.135 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.137 * S + fx, 0.166 * S, 0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.299 * S + fx, 0.166 * S, 0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.272 * S + fx, 0.166 * S, 0.105 * S, 0.027 * S, 0.027 * S, 0.027 * S);
        drawPodPart(frPivX, frPivZ, frAngle, 1, 0.232 * S + fx, 0.193 * S, 0.172 * S, 0.108 * S, 0.027 * S, 0.054 * S);

        // Corner Pod: Rear Left (mirrored, pointed end facing outside, pivots outward & tilts to ground: pivotAngleRad)
        const rlPivX = -0.184 * S + rx, rlPivZ = -0.0889 * S, rlAngle = pivotAngleRad;
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.259 * S + rx, 0.058 * S, -0.172 * S, 0.27 * S, 0.135 * S, 0.108 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.286 * S + rx, 0.058 * S, -0.24 * S, 0.216 * S, 0.081 * S, 0.027 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.11 * S + rx, 0.085 * S, -0.172 * S, 0.027 * S, 0.135 * S, 0.108 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.407 * S + rx, 0.058 * S, -0.172 * S, 0.027 * S, 0.081 * S, 0.108 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.164 * S + rx, 0.112 * S, -0.24 * S, 0.027 * S, 0.135 * S, 0.027 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.407 * S + rx, 0.058 * S, -0.24 * S, 0.027 * S, 0.027 * S, 0.027 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.272 * S + rx, 0.112 * S, -0.24 * S, 0.189 * S, 0.027 * S, 0.027 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.205 * S + rx, 0.139 * S, -0.105 * S, 0.108 * S, 0.081 * S, 0.027 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.137 * S + rx, 0.139 * S, -0.186 * S, 0.027 * S, 0.027 * S, 0.135 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.259 * S + rx, 0.139 * S, -0.186 * S, 0.162 * S, 0.027 * S, 0.135 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.164 * S + rx, 0.153 * S, -0.172 * S, 0.027 * S, 0.054 * S, 0.108 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.353 * S + rx, 0.139 * S, -0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.299 * S + rx, 0.139 * S, -0.105 * S, 0.081 * S, 0.027 * S, 0.027 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.232 * S + rx, 0.166 * S, -0.186 * S, 0.108 * S, 0.027 * S, 0.135 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.137 * S + rx, 0.166 * S, -0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.299 * S + rx, 0.166 * S, -0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.272 * S + rx, 0.166 * S, -0.105 * S, 0.027 * S, 0.027 * S, 0.027 * S);
        drawPodPart(rlPivX, rlPivZ, rlAngle, -1, -0.232 * S + rx, 0.193 * S, -0.172 * S, 0.108 * S, 0.027 * S, 0.054 * S);

        // Corner Pod: Rear Right (mirrored, pointed end facing outside, pivots outward & tilts to ground: -pivotAngleRad)
        const rrPivX = -0.184 * S + rx, rrPivZ = 0.0889 * S, rrAngle = -pivotAngleRad;
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.259 * S + rx, 0.058 * S, 0.172 * S, 0.27 * S, 0.135 * S, 0.108 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.286 * S + rx, 0.058 * S, 0.24 * S, 0.216 * S, 0.081 * S, 0.027 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.11 * S + rx, 0.085 * S, 0.172 * S, 0.027 * S, 0.135 * S, 0.108 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.407 * S + rx, 0.058 * S, 0.172 * S, 0.027 * S, 0.081 * S, 0.108 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.164 * S + rx, 0.112 * S, 0.24 * S, 0.027 * S, 0.135 * S, 0.027 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.407 * S + rx, 0.058 * S, 0.24 * S, 0.027 * S, 0.027 * S, 0.027 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.272 * S + rx, 0.112 * S, 0.24 * S, 0.189 * S, 0.027 * S, 0.027 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.205 * S + rx, 0.139 * S, 0.105 * S, 0.108 * S, 0.081 * S, 0.027 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.137 * S + rx, 0.139 * S, 0.186 * S, 0.027 * S, 0.027 * S, 0.135 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.259 * S + rx, 0.139 * S, 0.186 * S, 0.162 * S, 0.027 * S, 0.135 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.164 * S + rx, 0.153 * S, 0.172 * S, 0.027 * S, 0.054 * S, 0.108 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.353 * S + rx, 0.139 * S, 0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.299 * S + rx, 0.139 * S, 0.105 * S, 0.081 * S, 0.027 * S, 0.027 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.232 * S + rx, 0.166 * S, 0.186 * S, 0.108 * S, 0.027 * S, 0.135 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.137 * S + rx, 0.166 * S, 0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.299 * S + rx, 0.166 * S, 0.172 * S, 0.027 * S, 0.027 * S, 0.108 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.272 * S + rx, 0.166 * S, 0.105 * S, 0.027 * S, 0.027 * S, 0.027 * S);
        drawPodPart(rrPivX, rrPivZ, rrAngle, -1, -0.232 * S + rx, 0.193 * S, 0.172 * S, 0.108 * S, 0.027 * S, 0.054 * S);
        // Mid Track Pod: Left
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.035 * S, -0.22 * S + midPushOffset, 0.25 * S, 0.05 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.048 * S, -0.158 * S + midPushOffset, 0.25 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.138 * S, 0.073 * S, -0.22 * S + midPushOffset, 0.025 * S, 0.075 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.138 * S, 0.073 * S, -0.22 * S + midPushOffset, 0.025 * S, 0.075 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.125 * S, 0.122 * S, -0.158 * S + midPushOffset, 0.05 * S, 0.125 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.125 * S, 0.122 * S, -0.158 * S + midPushOffset, 0.05 * S, 0.125 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.135 * S, -0.183 * S + midPushOffset, 0.25 * S, 0.15 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.1 * S, 0.122 * S, -0.245 * S + midPushOffset, 0.05 * S, 0.125 * S, 0.05 * S, 'steel', '#718096', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.025 * S, 0.122 * S, -0.258 * S + midPushOffset, 0.2 * S, 0.125 * S, 0.025 * S, 'steel', '#718096', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.163 * S, 0.122 * S, -0.22 * S + midPushOffset, 0.025 * S, 0.075 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.163 * S, 0.122 * S, -0.22 * S + midPushOffset, 0.025 * S, 0.075 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.05 * S, 0.147 * S, -0.233 * S + midPushOffset, 0.05 * S, 0.125 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.138 * S, 0.16 * S, -0.183 * S + midPushOffset, 0.025 * S, 0.1 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.138 * S, 0.16 * S, -0.183 * S + midPushOffset, 0.025 * S, 0.1 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.013 * S, 0.16 * S, -0.233 * S + midPushOffset, 0.025 * S, 0.1 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.138 * S, 0.147 * S, -0.245 * S + midPushOffset, 0.025 * S, 0.075 * S, 0.05 * S, 'steel', '#718096', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.138 * S, 0.16 * S, -0.258 * S + midPushOffset, 0.025 * S, 0.1 * S, 0.025 * S, 'steel', '#718096', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.163 * S, 0.147 * S, -0.158 * S + midPushOffset, 0.025 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.163 * S, 0.147 * S, -0.158 * S + midPushOffset, 0.025 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.138 * S, 0.172 * S, -0.22 * S + midPushOffset, 0.025 * S, 0.075 * S, 0.05 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.138 * S, 0.172 * S, -0.208 * S + midPushOffset, 0.025 * S, 0.075 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.025 * S, 0.172 * S, -0.233 * S + midPushOffset, 0.05 * S, 0.075 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.172 * S, -0.158 * S + midPushOffset, 0.2 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.185 * S, -0.208 * S + midPushOffset, 0.25 * S, 0.05 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.087 * S, 0.185 * S, -0.233 * S + midPushOffset, 0.075 * S, 0.05 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.113 * S, 0.198 * S, -0.233 * S + midPushOffset, 0.075 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        // Mid Track Pod: Right
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.035 * S, 0.22 * S - midPushOffset, 0.25 * S, 0.05 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.048 * S, 0.158 * S - midPushOffset, 0.25 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.138 * S, 0.073 * S, 0.22 * S - midPushOffset, 0.025 * S, 0.075 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.138 * S, 0.073 * S, 0.22 * S - midPushOffset, 0.025 * S, 0.075 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.125 * S, 0.122 * S, 0.158 * S - midPushOffset, 0.05 * S, 0.125 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.125 * S, 0.122 * S, 0.158 * S - midPushOffset, 0.05 * S, 0.125 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.135 * S, 0.183 * S - midPushOffset, 0.25 * S, 0.15 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.1 * S, 0.122 * S, 0.245 * S - midPushOffset, 0.05 * S, 0.125 * S, 0.05 * S, 'steel', '#718096', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.025 * S, 0.122 * S, 0.258 * S - midPushOffset, 0.2 * S, 0.125 * S, 0.025 * S, 'steel', '#718096', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.163 * S, 0.122 * S, 0.22 * S - midPushOffset, 0.025 * S, 0.075 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.163 * S, 0.122 * S, 0.22 * S - midPushOffset, 0.025 * S, 0.075 * S, 0.1 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.05 * S, 0.147 * S, 0.233 * S - midPushOffset, 0.05 * S, 0.125 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.138 * S, 0.16 * S, 0.183 * S - midPushOffset, 0.025 * S, 0.1 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.138 * S, 0.16 * S, 0.183 * S - midPushOffset, 0.025 * S, 0.1 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.013 * S, 0.16 * S, 0.233 * S - midPushOffset, 0.025 * S, 0.1 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.138 * S, 0.147 * S, 0.245 * S - midPushOffset, 0.025 * S, 0.075 * S, 0.05 * S, 'steel', '#718096', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.138 * S, 0.16 * S, 0.258 * S - midPushOffset, 0.025 * S, 0.1 * S, 0.025 * S, 'steel', '#718096', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.163 * S, 0.147 * S, 0.158 * S - midPushOffset, 0.025 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.163 * S, 0.147 * S, 0.158 * S - midPushOffset, 0.025 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.138 * S, 0.172 * S, 0.22 * S - midPushOffset, 0.025 * S, 0.075 * S, 0.05 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.138 * S, 0.172 * S, 0.208 * S - midPushOffset, 0.025 * S, 0.075 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.025 * S, 0.172 * S, 0.233 * S - midPushOffset, 0.05 * S, 0.075 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.172 * S, 0.158 * S - midPushOffset, 0.2 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.0 * S, 0.185 * S, 0.208 * S - midPushOffset, 0.25 * S, 0.05 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.087 * S, 0.185 * S, 0.233 * S - midPushOffset, 0.075 * S, 0.05 * S, 0.025 * S, 'tread', '#ffffff', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.113 * S, 0.198 * S, 0.233 * S - midPushOffset, 0.075 * S, 0.025 * S, 0.025 * S, 'tread', '#ffffff', em);
        gl.uniform2f(this.locs.uUVOffset, 0, 0);
        // Main Lower Chassis & Actuator Sleeves (Assembly_1_(1).step)
        this.drawPart(x, tankLift, z, bodyAngle, -0.006 * S, 0.055 * S, 0.011 * S, 0.775 * S, 0.025 * S, 0.2 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.007 * S, 0.105 * S, -0.076 * S, 0.8 * S, 0.075 * S, 0.025 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.382 * S, 0.08 * S, 0.024 * S, 0.05 * S, 0.025 * S, 0.175 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.381 * S, 0.105 * S, 0.024 * S, 0.025 * S, 0.075 * S, 0.175 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.006 * S, 0.105 * S, 0.099 * S, 0.725 * S, 0.075 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.405 * S, 0.117 * S, 0.011 * S, 0.025 * S, 0.05 * S, 0.2 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.395 * S, 0.117 * S, 0.024 * S, 0.025 * S, 0.05 * S, 0.175 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.369 * S, 0.117 * S, 0.099 * S, 0.025 * S, 0.05 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.357 * S, 0.13 * S, 0.011 * S, 0.05 * S, 0.025 * S, 0.15 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.343 * S, 0.13 * S, 0.011 * S, 0.05 * S, 0.025 * S, 0.15 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.319 * S, 0.142 * S, 0.011 * S, 0.025 * S, 0.05 * S, 0.1 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.007 * S, 0.155 * S, -0.076 * S, 0.7 * S, 0.025 * S, 0.025 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.319 * S, 0.155 * S, -0.051 * S, 0.125 * S, 0.025 * S, 0.025 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.318 * S, 0.155 * S, -0.001 * S, 0.1 * S, 0.025 * S, 0.125 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.357 * S, 0.155 * S, 0.011 * S, 0.05 * S, 0.025 * S, 0.1 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.282 * S, 0.155 * S, 0.036 * S, 0.05 * S, 0.025 * S, 0.15 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.256 * S, 0.167 * S, -0.001 * S, 0.025 * S, 0.05 * S, 0.075 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.332 * S, 0.155 * S, 0.086 * S, 0.05 * S, 0.025 * S, 0.05 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.305 * S, 0.155 * S, 0.086 * S, 0.075 * S, 0.025 * S, 0.05 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.006 * S, 0.167 * S, 0.099 * S, 0.525 * S, 0.05 * S, 0.025 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.006 * S, 0.18 * S, -0.076 * S, 0.575 * S, 0.025 * S, 0.025 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.244 * S, 0.18 * S, 0.011 * S, 0.075 * S, 0.025 * S, 0.15 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.256 * S, 0.18 * S, -0.051 * S, 0.075 * S, 0.025 * S, 0.025 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.231 * S, 0.192 * S, 0.024 * S, 0.025 * S, 0.05 * S, 0.125 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.28 * S, 0.18 * S, 0.036 * S, 0.025 * S, 0.025 * S, 0.15 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.256 * S, 0.18 * S, 0.061 * S, 0.025 * S, 0.025 * S, 0.05 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.27 * S, 0.18 * S, 0.099 * S, 0.025 * S, 0.025 * S, 0.025 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.006 * S, 0.205 * S, -0.064 * S, 0.475 * S, 0.025 * S, 0.05 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.007 * S, 0.205 * S, 0.036 * S, 0.45 * S, 0.025 * S, 0.15 * S, armorTex, hc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.231 * S, 0.205 * S, 0.099 * S, 0.025 * S, 0.025 * S, 0.025 * S, armorTex, hc, em);
        // Superstructure & Neck Collar (body_-_Part_3.step) scaled tight over tracks
        this.drawPart(x, tankLift, z, bodyAngle, -0.013 * S, 0.212 * S, 0.001 * S, 0.12 * S, 0.03 * S, 0.396 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.062 * S, 0.227 * S, 0.001 * S, 0.03 * S, 0.06 * S, 0.33 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.122 * S, 0.212 * S, 0.001 * S, 0.09 * S, 0.03 * S, 0.297 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.118 * S, 0.227 * S, 0.001 * S, 0.09 * S, 0.06 * S, 0.297 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.178 * S, 0.212 * S, -0.032 * S, 0.03 * S, 0.03 * S, 0.165 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.208 * S, 0.212 * S, -0.016 * S, 0.03 * S, 0.03 * S, 0.132 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.197 * S, 0.212 * S, -0.041 * S, 0.06 * S, 0.03 * S, 0.05 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.182 * S, 0.212 * S, 0.025 * S, 0.03 * S, 0.03 * S, 0.05 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.212 * S, 0.212 * S, 0.034 * S, 0.03 * S, 0.03 * S, 0.033 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.002 * S, 0.242 * S, 0.001 * S, 0.09 * S, 0.03 * S, 0.396 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.058 * S, 0.242 * S, 0.001 * S, 0.03 * S, 0.03 * S, 0.33 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.122 * S, 0.242 * S, -0.09 * S, 0.09 * S, 0.03 * S, 0.116 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.107 * S, 0.242 * S, 0.058 * S, 0.06 * S, 0.03 * S, 0.182 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.152 * S, 0.242 * S, 0.083 * S, 0.03 * S, 0.03 * S, 0.132 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.013 * S, 0.272 * S, -0.09 * S, 0.12 * S, 0.03 * S, 0.116 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.107 * S, 0.272 * S, -0.074 * S, 0.12 * S, 0.03 * S, 0.05 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.118 * S, 0.272 * S, -0.074 * S, 0.09 * S, 0.03 * S, 0.05 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.002 * S, 0.272 * S, 0.058 * S, 0.09 * S, 0.03 * S, 0.182 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.058 * S, 0.272 * S, 0.075 * S, 0.03 * S, 0.03 * S, 0.149 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.062 * S, 0.272 * S, 0.058 * S, 0.03 * S, 0.03 * S, 0.083 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, 0.122 * S, 0.272 * S, 0.075 * S, 0.09 * S, 0.03 * S, 0.05 * S, armorTex, tc, em);
        this.drawPart(x, tankLift, z, bodyAngle, -0.118 * S, 0.272 * S, 0.075 * S, 0.09 * S, 0.03 * S, 0.05 * S, armorTex, tc, em);
      } else {
        // === MODULAR CAD M1 CHASSIS, TREADS & ENGINE DECK ===
        const gl = this.gl;

        // --- 1. Left & Right Tracks (M1_tread_1, M1_tread_3, M1_tread_4) ---
        gl.uniform2f(this.locs.uUVOffset, 0, trackScroll % 1);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.12 * S, -0.32 * S, 0.88 * S, 0.22 * S, 0.20 * S, 'tread', '#ffffff', em);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.12 * S,  0.32 * S, 0.88 * S, 0.22 * S, 0.20 * S, 'tread', '#ffffff', em);
        gl.uniform2f(this.locs.uUVOffset, 0, 0);

        // Angled return track idler slopes (from M1_tread_1 CAD: rises from ground at Y[-8..-7] and Y[7..8])
        this.drawPart(x, 0, z, bodyAngle,  0.44 * S, 0.16 * S, -0.32 * S, 0.08 * S, 0.14 * S, 0.19 * S, 'tread', '#282f38', em);
        this.drawPart(x, 0, z, bodyAngle,  0.44 * S, 0.16 * S,  0.32 * S, 0.08 * S, 0.14 * S, 0.19 * S, 'tread', '#282f38', em);
        this.drawPart(x, 0, z, bodyAngle, -0.44 * S, 0.16 * S, -0.32 * S, 0.08 * S, 0.14 * S, 0.19 * S, 'tread', '#282f38', em);
        this.drawPart(x, 0, z, bodyAngle, -0.44 * S, 0.16 * S,  0.32 * S, 0.08 * S, 0.14 * S, 0.19 * S, 'tread', '#282f38', em);

        // Track Fenders / Mudguards (Z: 5 in tall = 0.3125 units)
        this.drawPart(x, 0, z, bodyAngle, 0, 0.235 * S, -0.32 * S, 0.94 * S, 0.03 * S, 0.21 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, 0, 0.235 * S,  0.32 * S, 0.94 * S, 0.03 * S, 0.21 * S, armorTex, tc, em);

        if (effEnginePart === 'engine_armored') {
          // === M1_tread_4: Reinforced Armored Powertrain (4-Segment Ballistic Side Skirts) ===
          // Mounted OUTSIDE the 0.42 track edge (at oz = ±0.445 * S)
          for (const s of [-0.445 * S, 0.445 * S]) {
            // Segment 1 (Front heavy ballistic slab): Y[3.5..7.0] in CAD
            this.drawPart(x, 0, z, bodyAngle,  0.328 * S, 0.188 * S, s, 0.219 * S, 0.250 * S, 0.045 * S, armorTex, tc, em);
            // Segment 2 (Mid-front): Y[0.25..3.0]
            this.drawPart(x, 0, z, bodyAngle,  0.102 * S, 0.188 * S, s, 0.172 * S, 0.250 * S, 0.045 * S, armorTex, tc, em);
            // Segment 3 (Mid-rear): Y[-3.0..-0.25]
            this.drawPart(x, 0, z, bodyAngle, -0.102 * S, 0.188 * S, s, 0.172 * S, 0.250 * S, 0.045 * S, armorTex, tc, em);
            // Segment 4 (Rear heavy ballistic slab): Y[-7.0..-3.5]
            this.drawPart(x, 0, z, bodyAngle, -0.328 * S, 0.188 * S, s, 0.219 * S, 0.250 * S, 0.045 * S, armorTex, tc, em);
            // Top mounting rail bracket
            this.drawPart(x, 0, z, bodyAngle, 0, 0.295 * S, s, 0.875 * S, 0.031 * S, 0.035 * S, 'steel', '#384352', em);
          }
        } else if (effEnginePart === 'engine_electric') {
          // === M1_tread_3: High-Torque Dual Electric Drive (Road Wheel Bogies & Drive Hubs) ===
          // Mounted on OUTSIDE track face (at oz = ±0.43 * S) so they are clearly visible
          for (const s of [-0.43 * S, 0.43 * S]) {
            for (const ox of [-0.36 * S, -0.24 * S, -0.12 * S, 0, 0.12 * S, 0.24 * S, 0.36 * S]) {
              this.drawPart(x, 0, z, bodyAngle, ox, 0.095 * S, s, 0.08 * S, 0.08 * S, 0.035 * S, 'steel', '#526073', em);
              this.drawPart(x, 0, z, bodyAngle, ox, 0.095 * S, s + (s > 0 ? 0.015 : -0.015) * S, 0.04 * S, 0.04 * S, 0.015 * S, 'steel', '#1e2630', em);
            }
            // Drive housing rail along upper track sponson
            this.drawPart(x, 0, z, bodyAngle, 0, 0.21 * S, s, 0.84 * S, 0.04 * S, 0.03 * S, armorTex, tc, em);
          }
        } else {
          // === M1_tread_1: Standard Service Caterpillar Side Skirts ===
          // Outer edge of track is 0.42, so skirt sits along top edge at ±0.33 and protrudes slightly at ±0.43
          this.drawPart(x, 0, z, bodyAngle, 0, 0.22 * S, -0.33 * S, 0.86 * S, 0.08 * S, 0.22 * S, armorTex, tc, em);
          this.drawPart(x, 0, z, bodyAngle, 0, 0.22 * S,  0.33 * S, 0.86 * S, 0.08 * S, 0.22 * S, armorTex, tc, em);
        }

        // --- 2. Main Central Hull Body ---
        // Lower Hull Chassis: 0.78S long x 0.22S tall x 0.48S wide
        this.drawPart(x, 0, z, bodyAngle, 0, 0.20 * S, 0, 0.78 * S, 0.22 * S, 0.48 * S, armorTex, hc, em);
        // Upper Hull Deck & Front Glacis Plate
        this.drawPart(x, 0, z, bodyAngle, 0.04 * S, 0.32 * S, 0, 0.62 * S, 0.08 * S, 0.44 * S, armorTex, hc, em);
        this.drawPart(x, 0, z, bodyAngle, 0.39 * S, 0.19 * S, 0, 0.10 * S, 0.14 * S, 0.46 * S, armorTex, tc, em);

        // Headlights on front upper hull
        this.drawPart(x, 0, z, bodyAngle, 0.40 * S, 0.27 * S, -0.16 * S, 0.05 * S, 0.05 * S, 0.07 * S, 'white', '#ffee88', 0.85);
        this.drawPart(x, 0, z, bodyAngle, 0.40 * S, 0.27 * S,  0.16 * S, 0.05 * S, 0.05 * S, 0.07 * S, 'white', '#ffee88', 0.85);

        // --- 3. Engine Deck Assembly (M1_engine_1 & M1_engine_2) ---
        // M1_engine_1: 6.5 in wide x 3.5 in long x 0.5 in tall (0.406 x 0.219 x 0.031) base engine deck
        this.drawPart(x, 0, z, bodyAngle, -0.24 * S, 0.365 * S, 0, 0.22 * S, 0.03 * S, 0.41 * S, armorTex, tc, em);
        // Twin radiator louver vents on engine deck
        this.drawPart(x, 0, z, bodyAngle, -0.24 * S, 0.375 * S, -0.11 * S, 0.16 * S, 0.02 * S, 0.14 * S, 'tread', '#232b36', em);
        this.drawPart(x, 0, z, bodyAngle, -0.24 * S, 0.375 * S,  0.11 * S, 0.16 * S, 0.02 * S, 0.14 * S, 'tread', '#232b36', em);
        // Rear exhaust housing
        this.drawPart(x, 0, z, bodyAngle, -0.38 * S, 0.27 * S, 0, 0.06 * S, 0.12 * S, 0.36 * S, 'tread', '#2b313a', em);

        if (effEnginePart === 'engine_turbo') {
          // === M1_engine_2: Dual Exhaust Stacks (from M1_engine_2.step) ===
          // Left vertical exhaust stack: 2 in wide (0.125) x 4 in tall (0.250), at oz = -2.5 in (-0.156)
          this.drawPart(x, 0, z, bodyAngle, -0.41 * S, 0.31 * S, -0.156 * S, 0.06 * S, 0.250 * S, 0.125 * S, 'steel', '#4a5568', em);
          // Right vertical exhaust stack: 2 in wide (0.125) x 4 in tall (0.250), at oz = +2.5 in (+0.156)
          this.drawPart(x, 0, z, bodyAngle, -0.41 * S, 0.31 * S,  0.156 * S, 0.06 * S, 0.250 * S, 0.125 * S, 'steel', '#4a5568', em);
          // Lower connecting exhaust manifold bridge: 3 in wide (0.188) x 1 in tall (0.063)
          this.drawPart(x, 0, z, bodyAngle, -0.41 * S, 0.215 * S, 0, 0.06 * S, 0.063 * S, 0.188 * S, 'steel', '#323a45', em);
          // Dark exhaust openings on top of both stacks
          this.drawPart(x, 0, z, bodyAngle, -0.41 * S, 0.440 * S, -0.156 * S, 0.04 * S, 0.015 * S, 0.09 * S, 'white', '#0f141c', 0.95);
          this.drawPart(x, 0, z, bodyAngle, -0.41 * S, 0.440 * S,  0.156 * S, 0.04 * S, 0.015 * S, 0.09 * S, 'white', '#0f141c', 0.95);
        } else {
          // Standard twin rear exhaust mufflers
          this.drawPart(x, 0, z, bodyAngle, -0.42 * S, 0.25 * S, -0.12 * S, 0.06 * S, 0.04 * S, 0.04 * S, 'steel', '#1c222b', em);
          this.drawPart(x, 0, z, bodyAngle, -0.42 * S, 0.25 * S,  0.12 * S, 0.06 * S, 0.04 * S, 0.04 * S, 'steel', '#1c222b', em);
        }
      }

      // Turret Base Height & Recoil
      const ty = (isHeavyCannonHull ? 0.38 : 0.36) * S;
      const rec = -recoil * (weaponType === 'detonator_cannon' ? 0.18 : 0.16) * S;

      if (commanderColor) {
        const gCol = flash > 0 ? '#ffffff' : commanderColor;
        // Rear engine deck grill / vents colored to Commander's squad color
        this.drawPart(x, 0, z, bodyAngle, -0.24 * S, 0.388 * S, -0.11 * S, 0.17 * S, 0.03 * S, 0.15 * S, 'armor', gCol, Math.max(em, 0.25));
        this.drawPart(x, 0, z, bodyAngle, -0.24 * S, 0.388 * S,  0.11 * S, 0.17 * S, 0.03 * S, 0.15 * S, 'armor', gCol, Math.max(em, 0.25));
        // Front hull grill bar
        this.drawPart(x, 0, z, bodyAngle,  0.41 * S, 0.20 * S, 0, 0.04 * S, 0.09 * S, 0.26 * S, 'armor', gCol, Math.max(em, 0.25));
      }

      if (isBulldozer) {
        // Bulldozer weapon is the articulated front hydraulic plow blade
      } else if (weaponType === 'artillery') {
        // Tall blocky SPG / Howitzer Artillery Casemate + Heavy Single Barrel & Muzzle Brake
        this.drawPart(x, ty, z, turretAngle, -0.05 * S + rec * 0.35, 0.13 * S, 0, 0.50 * S, 0.25 * S, 0.46 * S, armorTex, turC, em);
        // Rear counterweight bustle & top rangefinder hatch
        this.drawPart(x, ty, z, turretAngle, -0.30 * S + rec * 0.35, 0.14 * S, 0, 0.12 * S, 0.18 * S, 0.36 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, turretAngle, -0.08 * S + rec * 0.35, 0.28 * S, -0.10 * S, 0.16 * S, 0.06 * S, 0.16 * S, armorTex, tc, em);
        // Lower hydraulic recoil cylinder
        this.drawPart(x, ty, z, turretAngle, 0.25 * S + rec * 0.6, 0.07 * S, 0, 0.28 * S, 0.07 * S, 0.14 * S, 'steel', '#6e7b8f', em);
        // Heavy single howitzer barrel + wide slotted muzzle brake
        this.drawPart(x, ty, z, turretAngle, 0.40 * S + rec, 0.16 * S, 0, 0.54 * S, 0.13 * S, 0.13 * S, 'steel', '#aebbd0', em);
        this.drawPart(x, ty, z, turretAngle, 0.65 * S + rec, 0.16 * S, 0, 0.14 * S, 0.18 * S, 0.19 * S, armorTex, tc, em);
      } else if (weaponType === 'calliope_artillery') {
        // T34 Calliope: Sherman Turret with 75mm Main Gun + Overhead 20-Tube Multi-Rocket Artillery Rack
        // Cast Sherman Turret Base
        this.drawPart(x, ty, z, turretAngle, -0.02 * S + rec * 0.25, 0.12 * S, 0, 0.50 * S, 0.22 * S, 0.46 * S, armorTex, turC, em);
        // Rear radio bustle overhang
        this.drawPart(x, ty, z, turretAngle, -0.24 * S + rec * 0.25, 0.14 * S, 0, 0.16 * S, 0.16 * S, 0.36 * S, armorTex, tc, em);
        // Commander's cupola hatch
        this.drawPart(x, ty, z, turretAngle, -0.06 * S + rec * 0.25, 0.25 * S, -0.12 * S, 0.16 * S, 0.06 * S, 0.16 * S, armorTex, tc, em);
        // 75mm Main Gun mantlet & barrel
        this.drawPart(x, ty, z, turretAngle, 0.24 * S + rec * 0.3, 0.11 * S, 0, 0.14 * S, 0.16 * S, 0.22 * S, 'steel', '#3b4735', em);
        this.drawPart(x, ty, z, turretAngle, 0.44 * S + rec * 0.6, 0.11 * S, 0, 0.44 * S, 0.075 * S, 0.075 * S, 'steel', '#8a9b7f', em);

        // Heavy vertical tubular support struts on left and right sides
        this.drawPart(x, ty, z, turretAngle, 0.02 * S, 0.28 * S, -0.26 * S, 0.10 * S, 0.26 * S, 0.06 * S, 'steel', '#2a3324', em);
        this.drawPart(x, ty, z, turretAngle, 0.02 * S, 0.28 * S,  0.26 * S, 0.10 * S, 0.26 * S, 0.06 * S, 'steel', '#2a3324', em);
        // Horizontal cross-brace / pivot cradle
        this.drawPart(x, ty, z, turretAngle, 0.02 * S, 0.40 * S, 0, 0.14 * S, 0.06 * S, 0.58 * S, 'steel', '#384232', em);

        // Main Calliope 20-Tube Overhead Rocket Rack Housing
        this.drawPart(x, ty, z, turretAngle, 0.06 * S + rec * 0.4, 0.48 * S, 0, 0.48 * S, 0.16 * S, 0.60 * S, armorTex, turC, em);
        this.drawPart(x, ty, z, turretAngle, -0.18 * S + rec * 0.4, 0.48 * S, 0, 0.06 * S, 0.15 * S, 0.58 * S, 'steel', '#252e20', em);

        // 20 Rocket Tubes (2 rows of 10 tubes across the rack)
        for (let r = 0; r < 2; r++) {
          const yOff = (0.435 + r * 0.075) * S;
          for (let c = 0; c < 10; c++) {
            const zOff = ((c / 9) - 0.5) * (0.50 * S);
            // Steel tube barrel
            this.drawPart(x, ty, z, turretAngle, 0.31 * S + rec * 0.4, yOff, zOff, 0.06 * S, 0.055 * S, 0.05 * S, 'steel', '#8a9b7f', em);
            // Hollow dark tube muzzle
            this.drawPart(x, ty, z, turretAngle, 0.33 * S + rec * 0.4, yOff, zOff, 0.02 * S, 0.04 * S, 0.038 * S, 'white', '#111510', 0.95);
            // Tiny rocket warhead tip inside tube
            this.drawPart(x, ty, z, turretAngle, 0.335 * S + rec * 0.4, yOff, zOff, 0.02 * S, 0.022 * S, 0.022 * S, 'white', '#ff6622', 0.85);
          }
        }
      } else if (weaponType === 'net_gun') {
        // Net Trapper Turret: Low-profile angular turret with wide pneumatic net launcher canister & 4 corner grapnels
        this.drawPart(x, ty, z, turretAngle, -0.04 * S + rec * 0.35, 0.12 * S, 0, 0.50 * S, 0.20 * S, 0.52 * S, armorTex, turC, em);
        this.drawPart(x, ty, z, turretAngle, -0.22 * S + rec * 0.35, 0.14 * S, 0, 0.18 * S, 0.16 * S, 0.42 * S, armorTex, tc, em);
        // Pressurized pneumatic nitrogen tanks on turret flanks
        this.drawPart(x, ty, z, turretAngle, -0.04 * S + rec * 0.35, 0.14 * S, -0.26 * S, 0.34 * S, 0.12 * S, 0.10 * S, 'steel', '#2a5c54', em);
        this.drawPart(x, ty, z, turretAngle, -0.04 * S + rec * 0.35, 0.14 * S,  0.26 * S, 0.34 * S, 0.12 * S, 0.10 * S, 'steel', '#2a5c54', em);
        // Wide net canister barrel housing
        this.drawPart(x, ty, z, turretAngle, 0.26 * S + rec * 0.5, 0.12 * S, 0, 0.26 * S, 0.16 * S, 0.44 * S, 'steel', '#1c3330', em);
        this.drawPart(x, ty, z, turretAngle, 0.40 * S + rec * 0.7, 0.12 * S, 0, 0.08 * S, 0.18 * S, 0.48 * S, armorTex, tc, em);
        // Central net muzzle aperture
        this.drawPart(x, ty, z, turretAngle, 0.42 * S + rec * 0.7, 0.12 * S, 0, 0.04 * S, 0.10 * S, 0.22 * S, 'white', '#4df0ff', 0.85);
        // 4 Corner Grapnel Launcher tubes
        const grapnelOffsets = [[-0.17, -0.055], [-0.17, 0.055], [0.17, -0.055], [0.17, 0.055]];
        for (const gp of grapnelOffsets) {
          this.drawPart(x, ty, z, turretAngle, 0.45 * S + rec * 0.7, (0.12 + gp[1]) * S, gp[0] * S, 0.08 * S, 0.05 * S, 0.05 * S, 'steel', '#73d2ff', em);
          this.drawPart(x, ty, z, turretAngle, 0.48 * S + rec * 0.7, (0.12 + gp[1]) * S, gp[0] * S, 0.02 * S, 0.035 * S, 0.035 * S, 'white', '#000000', 0.95);
        }
      } else if (weaponType === 'triple_cannon') {
        // Broad Armored Turret Mantlet + 3 Parallel Long Barrels with Muzzle Brakes
        this.drawPart(x, ty, z, turretAngle, -0.04 * S + rec * 0.32, 0.12 * S, 0, 0.52 * S, 0.22 * S, 0.58 * S, armorTex, turC, em);
        this.drawPart(x, ty, z, turretAngle, -0.12 * S + rec * 0.32, 0.25 * S, 0, 0.26 * S, 0.06 * S, 0.32 * S, armorTex, tc, em);
        // Front reinforced gun mantlet
        this.drawPart(x, ty, z, turretAngle, 0.22 * S + rec * 0.32, 0.12 * S, 0, 0.14 * S, 0.18 * S, 0.54 * S, 'steel', '#33485c', em);
        // 3 Synchronized Barrels: Left (-0.16), Center (0.0), Right (+0.16)
        for (const bZ of [-0.17 * S, 0, 0.17 * S]) {
          this.drawPart(x, ty, z, turretAngle, 0.42 * S + rec, 0.12 * S, bZ, 0.52 * S, 0.08 * S, 0.08 * S, 'steel', '#b4c8db', em);
          this.drawPart(x, ty, z, turretAngle, 0.66 * S + rec, 0.12 * S, bZ, 0.08 * S, 0.11 * S, 0.11 * S, armorTex, tc, em);
        }
        if (isCommander) {
          this.drawPart(x, ty, z, turretAngle, -0.16 * S, 0.32 * S, 0.12 * S, 0.06 * S, 0.18 * S, 0.06 * S, 'white', '#fbbf24', 0.95);
        }
      } else if (weaponType === 'siege_cannon') {
        // Massive Heavy Turret with Extended Reinforced Single Siege Barrel + Multi-Baffle Muzzle Brake
        this.drawPart(x, ty, z, turretAngle, -0.06 * S + rec * 0.4, 0.13 * S, 0, 0.54 * S, 0.24 * S, 0.48 * S, armorTex, turC, em);
        this.drawPart(x, ty, z, turretAngle, -0.22 * S + rec * 0.4, 0.24 * S, 0, 0.22 * S, 0.08 * S, 0.30 * S, armorTex, tc, em);
        // Heavy reinforced gun collar mantlet
        this.drawPart(x, ty, z, turretAngle, 0.24 * S + rec * 0.4, 0.13 * S, 0, 0.16 * S, 0.20 * S, 0.34 * S, 'steel', '#2e2620', em);
        // Giant single high-caliber siege barrel
        this.drawPart(x, ty, z, turretAngle, 0.48 * S + rec, 0.13 * S, 0, 0.62 * S, 0.15 * S, 0.15 * S, 'steel', '#d1c7bd', em);
        // Reinforced thermal sleeve & multi-baffle muzzle brake
        this.drawPart(x, ty, z, turretAngle, 0.36 * S + rec, 0.13 * S, 0, 0.22 * S, 0.18 * S, 0.18 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, turretAngle, 0.76 * S + rec, 0.13 * S, 0, 0.14 * S, 0.21 * S, 0.21 * S, 'steel', '#3b322a', em);
      } else if (weaponType === 'heavy_siege_mortar') {
        // Colossal 420mm Heavy Siege Mortar Turret Carriage
        // Reinforced side cheek armor bulkheads
        this.drawPart(x, ty, z, turretAngle, -0.08 * S + rec * 0.28, 0.22 * S, 0, 0.95 * S, 0.42 * S, 0.92 * S, armorTex, turC, em);
        // Heavy sloped counterweight mantlet housing
        this.drawPart(x, ty, z, turretAngle, -0.42 * S + rec * 0.28, 0.24 * S, 0, 0.38 * S, 0.34 * S, 0.70 * S, 'steel', '#18202a', em);
        // Twin high-pressure pneumatic buffer cylinders
        this.drawPart(x, ty, z, turretAngle, 0.22 * S + rec * 0.6, 0.30 * S, -0.28 * S, 0.52 * S, 0.16 * S, 0.16 * S, 'steel', '#92a3b8', em);
        this.drawPart(x, ty, z, turretAngle, 0.22 * S + rec * 0.6, 0.30 * S,  0.28 * S, 0.52 * S, 0.16 * S, 0.16 * S, 'steel', '#92a3b8', em);
        // Heavy elevated mortar cradle mount
        this.drawPart(x, ty, z, turretAngle, 0.12 * S + rec * 0.4, 0.26 * S, 0, 0.45 * S, 0.30 * S, 0.46 * S, 'steel', '#283342', em);
        // Giant 420mm Siege Mortar Barrel (Colossal bore diameter, angled high)
        this.drawPart(x, ty, z, turretAngle, 0.38 * S + rec * 0.8, 0.34 * S, 0, 0.42 * S, 0.38 * S, 0.38 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, turretAngle, 0.62 * S + rec, 0.34 * S, 0, 0.38 * S, 0.34 * S, 0.34 * S, 'steel', '#58677c', em);
        this.drawPart(x, ty, z, turretAngle, 0.88 * S + rec, 0.34 * S, 0, 0.22 * S, 0.42 * S, 0.42 * S, 'steel', '#222b37', em);
        this.drawPart(x, ty, z, turretAngle, 0.98 * S + rec, 0.34 * S, 0, 0.04 * S, 0.28 * S, 0.28 * S, 'white', '#000000', 0.95);
        // Status indicator light: green when ready, orange when recharging or shell in flight
        const isReady = opts.isReady !== undefined ? opts.isReady : true;
        const beaconCol = isReady ? '#00ff66' : '#ffaa00';
        this.drawPart(x, ty, z, turretAngle, -0.35 * S + rec * 0.28, 0.48 * S, -0.28 * S, 0.10 * S, 0.12 * S, 0.10 * S, 'white', beaconCol, 1.0);
      } else if (weaponType === 'fortress_artillery') {
        // Heavy Fortress Siege Artillery: Massive Gun Carriage + 305mm Long-Range Siege Howitzer Barrel
        // Gun carriage side plates & pivot mount
        this.drawPart(x, ty, z, turretAngle, -0.06 * S + rec * 0.25, 0.18 * S, 0, 0.82 * S, 0.32 * S, 0.74 * S, armorTex, turC, em);
        // Sloped overhead ballistic splinter shield
        this.drawPart(x, ty, z, turretAngle, -0.02 * S + rec * 0.25, 0.38 * S, 0, 0.88 * S, 0.08 * S, 0.68 * S, armorTex, tc, em);
        // Twin heavy chrome hydraulic recoil dampener cylinders
        this.drawPart(x, ty, z, turretAngle, 0.18 * S + rec * 0.5, 0.22 * S, -0.22 * S, 0.44 * S, 0.12 * S, 0.12 * S, 'steel', '#8596ac', em);
        this.drawPart(x, ty, z, turretAngle, 0.18 * S + rec * 0.5, 0.22 * S,  0.22 * S, 0.44 * S, 0.12 * S, 0.12 * S, 'steel', '#8596ac', em);
        // Rear heavy counterweight breech bustle & shell hoist
        this.drawPart(x, ty, z, turretAngle, -0.38 * S + rec * 0.25, 0.20 * S, 0, 0.28 * S, 0.24 * S, 0.52 * S, 'steel', '#1c222b', em);
        // Target optical rangefinder & telemetry radar dish
        this.drawPart(x, ty, z, turretAngle, -0.16 * S + rec * 0.25, 0.46 * S, -0.20 * S, 0.14 * S, 0.14 * S, 0.14 * S, 'white', '#00f0ff', 0.95);
        this.drawPart(x, ty, z, turretAngle, -0.16 * S + rec * 0.25, 0.55 * S, -0.20 * S, 0.04 * S, 0.12 * S, 0.04 * S, 'steel', '#9aa9bd', em);
        // Massive 305mm Siege Howitzer Barrel (extends 1.15 * S forward!)
        // Heavy breech collar
        this.drawPart(x, ty, z, turretAngle, 0.36 * S + rec * 0.7, 0.20 * S, 0, 0.36 * S, 0.22 * S, 0.22 * S, armorTex, tc, em);
        // Mid-barrel bore evacuator sleeve
        this.drawPart(x, ty, z, turretAngle, 0.68 * S + rec, 0.20 * S, 0, 0.32 * S, 0.18 * S, 0.18 * S, 'steel', '#6e7b8f', em);
        // Long heavy rifled cannon barrel
        this.drawPart(x, ty, z, turretAngle, 0.88 * S + rec, 0.20 * S, 0, 0.56 * S, 0.14 * S, 0.14 * S, 'steel', '#b0c0d6', em);
        // Massive triple-slotted muzzle brake
        this.drawPart(x, ty, z, turretAngle, 1.16 * S + rec, 0.20 * S, 0, 0.22 * S, 0.24 * S, 0.24 * S, 'steel', '#28313d', em);
        this.drawPart(x, ty, z, turretAngle, 1.25 * S + rec, 0.20 * S, 0, 0.04 * S, 0.14 * S, 0.14 * S, 'white', '#000000', 0.95);
      } else if (weaponType === 'autocannon') {
        if (isStationary) {
          // Upgraded Reinforced Bunker Pillbox Turret
          // Rotating beveled steel dome cupola
          this.drawPart(x, ty, z, turretAngle, rec * 0.35, 0.12 * S, 0, 0.56 * S, 0.22 * S, 0.54 * S, armorTex, turC, em);
          // Angled frontal gun mantlet
          this.drawPart(x, ty, z, turretAngle, 0.22 * S + rec * 0.35, 0.12 * S, 0, 0.18 * S, 0.18 * S, 0.44 * S, 'steel', '#262f3b', em);
          // Top periscope commander hatch
          this.drawPart(x, ty, z, turretAngle, -0.06 * S + rec * 0.35, 0.26 * S, 0, 0.18 * S, 0.08 * S, 0.18 * S, armorTex, tc, em);
          // Glowing optical scanner visor slit
          const visorGlow = (turC === '#ba3c3c' || turC.includes('red') || tc.includes('red')) ? '#ff3344' : '#33f0ff';
          this.drawPart(x, ty, z, turretAngle, 0.30 * S + rec * 0.35, 0.14 * S, 0, 0.04 * S, 0.04 * S, 0.24 * S, 'white', visorGlow, 0.95);
          // Flank ammo drum canisters & armored feed conduits
          this.drawPart(x, ty, z, turretAngle, rec * 0.35 - 0.05 * S, 0.12 * S, -0.28 * S, 0.28 * S, 0.18 * S, 0.14 * S, 'steel', '#2d3542', em);
          this.drawPart(x, ty, z, turretAngle, rec * 0.35 - 0.05 * S, 0.12 * S,  0.28 * S, 0.28 * S, 0.18 * S, 0.14 * S, 'steel', '#2d3542', em);
          // Twin heavy-gauge autocannon barrels with perforated heat shroud jackets
          for (const bZ of [-0.10 * S, 0.10 * S]) {
            // Perforated heat shroud sleeve
            this.drawPart(x, ty, z, turretAngle, 0.36 * S + rec * 0.6, 0.10 * S, bZ, 0.28 * S, 0.10 * S, 0.10 * S, armorTex, tc, em);
            // Long steel barrel
            this.drawPart(x, ty, z, turretAngle, 0.54 * S + rec, 0.10 * S, bZ, 0.48 * S, 0.075 * S, 0.075 * S, 'steel', '#d4dfed', em);
            // Slotted muzzle brake
            this.drawPart(x, ty, z, turretAngle, 0.76 * S + rec, 0.10 * S, bZ, 0.08 * S, 0.10 * S, 0.10 * S, 'steel', '#1e242d', em);
          }
        } else {
          this.drawPart(x, ty, z, turretAngle, rec * 0.35, 0.10 * S, 0, 0.42 * S, 0.18 * S, 0.40 * S, armorTex, turC, em);
          // Side ammo boxes
          this.drawPart(x, ty, z, turretAngle, rec * 0.35 - 0.04 * S, 0.10 * S, -0.24 * S, 0.24 * S, 0.13 * S, 0.10 * S, armorTex, tc, em);
          this.drawPart(x, ty, z, turretAngle, rec * 0.35 - 0.04 * S, 0.10 * S,  0.24 * S, 0.24 * S, 0.13 * S, 0.10 * S, armorTex, tc, em);
          // Twin rapid barrels
          this.drawPart(x, ty, z, turretAngle, 0.36 * S + rec, 0.10 * S, -0.09 * S, 0.46 * S, 0.07 * S, 0.07 * S, 'steel', '#cfd8e6', em);
          this.drawPart(x, ty, z, turretAngle, 0.36 * S + rec, 0.10 * S,  0.09 * S, 0.46 * S, 0.07 * S, 0.07 * S, 'steel', '#cfd8e6', em);
        }
      } else if (weaponType === 'heavy_dual') {
        this.drawPart(x, ty, z, turretAngle, rec * 0.3, 0.12 * S, 0, 0.52 * S, 0.22 * S, 0.48 * S, armorTex, turC, em);
        this.drawPart(x, ty, z, turretAngle, -0.10 * S + rec * 0.3, 0.25 * S, 0.10 * S, 0.16 * S, 0.06 * S, 0.16 * S, armorTex, tc, em);
        // Dual heavy cannons + muzzle brakes
        this.drawPart(x, ty, z, turretAngle, 0.38 * S + rec, 0.12 * S, -0.11 * S, 0.48 * S, 0.10 * S, 0.10 * S, 'steel', '#9aa9bd', em);
        this.drawPart(x, ty, z, turretAngle, 0.38 * S + rec, 0.12 * S,  0.11 * S, 0.48 * S, 0.10 * S, 0.10 * S, 'steel', '#9aa9bd', em);
        this.drawPart(x, ty, z, turretAngle, 0.60 * S + rec, 0.12 * S, -0.11 * S, 0.10 * S, 0.13 * S, 0.13 * S, 'steel', tc, em);
        this.drawPart(x, ty, z, turretAngle, 0.60 * S + rec, 0.12 * S,  0.11 * S, 0.10 * S, 0.13 * S, 0.13 * S, 'steel', tc, em);
      } else if (weaponType === 'plasma') {
        this.drawPart(x, ty, z, turretAngle, rec * 0.35, 0.11 * S, 0, 0.46 * S, 0.20 * S, 0.44 * S, armorTex, turC, em);
        this.drawPart(x, ty, z, turretAngle, 0.35 * S + rec, 0.11 * S, 0, 0.44 * S, 0.12 * S, 0.16 * S, 'steel', '#555e6e', em);
        this.drawPart(x, ty, z, turretAngle, 0.38 * S + rec, 0.18 * S, 0, 0.32 * S, 0.05 * S, 0.08 * S, 'white', '#ff7722', 0.9);
      } else if (weaponType === 'rocket') {
        // Elevated MLRS Rocket Pod!
        this.drawPart(x, ty, z, turretAngle, 0, 0.07 * S, 0, 0.38 * S, 0.12 * S, 0.38 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, turretAngle, -0.02 * S + rec * 0.4, 0.23 * S, 0, 0.46 * S, 0.22 * S, 0.48 * S, armorTex, turC, em);
        // Visible red warhead tips
        for (let rz of [-0.14, 0, 0.14]) {
          this.drawPart(x, ty, z, turretAngle, 0.22 * S + rec * 0.4, 0.26 * S, rz * S, 0.07 * S, 0.06 * S, 0.06 * S, 'white', '#ff4040', 0.65);
          this.drawPart(x, ty, z, turretAngle, 0.22 * S + rec * 0.4, 0.18 * S, rz * S, 0.07 * S, 0.06 * S, 0.06 * S, 'white', '#ff4040', 0.65);
        }
      } else if (weaponType === 'railgun') {
        this.drawPart(x, ty, z, turretAngle, rec * 0.35, 0.11 * S, 0, 0.50 * S, 0.19 * S, 0.42 * S, armorTex, turC, em);
        // Dual railgun prongs + glowing cyan core
        this.drawPart(x, ty, z, turretAngle, 0.44 * S + rec, 0.12 * S, -0.09 * S, 0.58 * S, 0.08 * S, 0.06 * S, 'steel', '#d4e6ff', em);
        this.drawPart(x, ty, z, turretAngle, 0.44 * S + rec, 0.12 * S,  0.09 * S, 0.58 * S, 0.08 * S, 0.06 * S, 'steel', '#d4e6ff', em);
        this.drawPart(x, ty, z, turretAngle, 0.38 * S + rec, 0.12 * S, 0, 0.44 * S, 0.05 * S, 0.08 * S, 'white', '#33f0ff', 0.95);
      } else if (weaponType === 'laser') {
        this.drawPart(x, ty, z, turretAngle, 0, 0.12 * S, 0, 0.46 * S, 0.21 * S, 0.46 * S, armorTex, turC, em);
        // Tesla coils + glowing emitter crystal
        this.drawPart(x, ty, z, turretAngle, -0.06 * S, 0.27 * S, 0, 0.18 * S, 0.10 * S, 0.28 * S, 'white', '#ffee44', 0.85);
        this.drawPart(x, ty, z, turretAngle, 0.36 * S, 0.12 * S, 0, 0.40 * S, 0.11 * S, 0.13 * S, 'steel', '#6985b5', em);
        this.drawPart(x, ty, z, turretAngle, 0.57 * S, 0.12 * S, 0, 0.08 * S, 0.13 * S, 0.15 * S, 'white', '#33e8ff', 0.95);
      } else if (weaponType === 'mammoth' || weaponType === 'boss') {
        this.drawPart(x, ty, z, turretAngle, rec * 0.25, 0.13 * S, 0, 0.56 * S, 0.24 * S, 0.52 * S, armorTex, turC, em);
        // Top Auxiliary Rocket Rack
        this.drawPart(x, ty, z, turretAngle, -0.06 * S, 0.31 * S, 0, 0.28 * S, 0.12 * S, 0.34 * S, armorTex, '#ffcc33', em);
        // Twin Mammoth Cannons
        this.drawPart(x, ty, z, turretAngle, 0.42 * S + rec, 0.12 * S, -0.13 * S, 0.54 * S, 0.11 * S, 0.11 * S, 'steel', '#cbd5e6', em);
        this.drawPart(x, ty, z, turretAngle, 0.42 * S + rec, 0.12 * S,  0.13 * S, 0.54 * S, 0.11 * S, 0.11 * S, 'steel', '#cbd5e6', em);
        this.drawPart(x, ty, z, turretAngle, 0.66 * S + rec, 0.12 * S, -0.13 * S, 0.10 * S, 0.14 * S, 0.14 * S, armorTex, '#ffcc33', em);
        this.drawPart(x, ty, z, turretAngle, 0.66 * S + rec, 0.12 * S,  0.13 * S, 0.10 * S, 0.14 * S, 0.14 * S, armorTex, '#ffcc33', em);
      } else if (weaponType === 'twin_mg_missile') {
        // Tank 5: 2 fixed front MGs on smaller front hull + 2 side-mounted turreted missile launchers
        for (const mz of [-0.08 * S, 0.08 * S]) {
          this.drawPart(x, 0, z, bodyAngle, 0.34 * S, 0.295 * S, mz, 0.16 * S, 0.06 * S, 0.06 * S, armorTex, tc, em);
          this.drawPart(x, 0, z, bodyAngle, 0.51 * S, 0.295 * S, mz, 0.24 * S, 0.045 * S, 0.045 * S, 'steel', flash > 0 ? '#ffffff' : '#cfd8e6', em);
          this.drawPart(x, 0, z, bodyAngle, 0.63 * S, 0.295 * S, mz, 0.04 * S, 0.055 * S, 0.055 * S, 'tread', flash > 0 ? '#ffffff' : '#2a303b', em);
        }
        const cB = Math.cos(bodyAngle);
        const sB = Math.sin(bodyAngle);
        for (const szSign of [-1, 1]) {
          this.drawPart(x, 0, z, bodyAngle, -0.08 * S, 0.32 * S, szSign * 0.27 * S, 0.16 * S, 0.14 * S, 0.14 * S, armorTex, tc, em);
          this.drawPart(x, 0, z, bodyAngle, -0.08 * S, 0.40 * S, szSign * 0.32 * S, 0.10 * S, 0.04 * S, 0.10 * S, 'steel', flash > 0 ? '#ffffff' : '#556275', em);
          const pivOx = -0.08 * S;
          const pivOz = szSign * 0.32 * S;
          const px = x + pivOx * cB - pivOz * sB;
          const pz = z + pivOx * sB + pivOz * cB;
          const py = 0.435 * S;
          this.drawPart(px, py, pz, effTurretAngle, rec * 0.4, 0.05 * S, 0, 0.28 * S, 0.13 * S, 0.13 * S, armorTex, turC, em);
          this.drawPart(px, py, pz, effTurretAngle, -0.02 * S + rec * 0.4, 0.125 * S, 0, 0.22 * S, 0.03 * S, 0.11 * S, armorTex, tc, em);
          this.drawPart(px, py, pz, effTurretAngle, 0.15 * S + rec * 0.4, 0.05 * S, 0, 0.07 * S, 0.08 * S, 0.08 * S, 'white', '#ff4838', 0.75);
          this.drawPart(px, py, pz, effTurretAngle, -0.15 * S + rec * 0.4, 0.05 * S, 0, 0.04 * S, 0.09 * S, 0.09 * S, 'tread', flash > 0 ? '#ffffff' : '#2c323d', em);
        }
      } else if (weaponType === 'side_artillery') {
        // Tank 6: Commander rangefinder hatch + 2 fixed-forward side-mounted artillery barrels
        this.drawPart(x, 0, z, bodyAngle, -0.14 * S, 0.415 * S, 0, 0.18 * S, 0.05 * S, 0.20 * S, armorTex, tc, em);
        for (const szSide of [-0.29 * S, 0.29 * S]) {
          this.drawPart(x, 0, z, bodyAngle, -0.145 * S, 0.27 * S, szSide, 0.40 * S, 0.17 * S, 0.14 * S, armorTex, turC, em);
          this.drawPart(x, 0, z, bodyAngle, -0.20 * S, 0.37 * S, szSide, 0.28 * S, 0.05 * S, 0.12 * S, armorTex, tc, em);
          this.drawPart(x, 0, z, bodyAngle, 0.16 * S + rec * 0.6, 0.225 * S, szSide, 0.26 * S, 0.06 * S, 0.08 * S, 'steel', flash > 0 ? '#ffffff' : '#6e7b8f', em);
          this.drawPart(x, 0, z, bodyAngle, 0.26 * S + rec, 0.29 * S, szSide, 0.44 * S, 0.11 * S, 0.11 * S, 'steel', flash > 0 ? '#ffffff' : '#b8c5d9', em);
          this.drawPart(x, 0, z, bodyAngle, 0.48 * S + rec, 0.29 * S, szSide, 0.11 * S, 0.15 * S, 0.15 * S, armorTex, tc, em);
        }
      } else if (weaponType === 'quad_homing') {
        // Tank 7: Top homing tracker dome + 4 side-mounted missile launcher tubes (2 per side)
        this.drawPart(x, 0, z, bodyAngle, -0.18 * S, 0.415 * S, 0, 0.16 * S, 0.06 * S, 0.16 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, bodyAngle, -0.10 * S, 0.420 * S, 0, 0.04 * S, 0.04 * S, 0.10 * S, 'white', '#33e8ff', 0.85);
        const cB = Math.cos(bodyAngle);
        const sB = Math.sin(bodyAngle);
        for (const szSign of [-1, 1]) {
          this.drawPart(x, 0, z, bodyAngle, -0.10 * S, 0.31 * S, szSign * 0.275 * S, 0.18 * S, 0.15 * S, 0.15 * S, armorTex, tc, em);
          this.drawPart(x, 0, z, bodyAngle, -0.10 * S, 0.395 * S, szSign * 0.32 * S, 0.14 * S, 0.03 * S, 0.14 * S, 'steel', flash > 0 ? '#ffffff' : '#5b677a', em);
          const pivOx = -0.10 * S;
          const pivOz = szSign * 0.32 * S;
          const px = x + pivOx * cB - pivOz * sB;
          const pz = z + pivOx * sB + pivOz * cB;
          const py = 0.41 * S;
          this.drawPart(px, py, pz, effTurretAngle, rec * 0.35, 0.025 * S, 0, 0.22 * S, 0.05 * S, 0.19 * S, armorTex, tc, em);
          for (const tz of [-0.052 * S, 0.052 * S]) {
            this.drawPart(px, py, pz, effTurretAngle, rec * 0.35, 0.08 * S, tz, 0.28 * S, 0.075 * S, 0.075 * S, armorTex, turC, em);
            this.drawPart(px, py, pz, effTurretAngle, -0.15 * S + rec * 0.35, 0.08 * S, tz, 0.03 * S, 0.065 * S, 0.065 * S, 'tread', flash > 0 ? '#ffffff' : '#2c323d', em);
            this.drawPart(px, py, pz, effTurretAngle, 0.16 * S + rec * 0.35, 0.08 * S, tz, 0.06 * S, 0.055 * S, 0.055 * S, 'white', '#ff5522', 0.85);
          }
        }
      } else if (weaponType === 'side_heavy_mg') {
        // Tank 8: Twin feed rails + 2 large fixed-forward side-mounted machine guns
        for (const rz of [-0.10 * S, 0.10 * S]) {
          this.drawPart(x, 0, z, bodyAngle, -0.16 * S, 0.415 * S, rz, 0.24 * S, 0.05 * S, 0.10 * S, armorTex, tc, em);
        }
        for (const szSign of [-1, 1]) {
          const szSide = szSign * 0.29 * S;
          this.drawPart(x, 0, z, bodyAngle, -0.10 * S, 0.275 * S, szSide, 0.36 * S, 0.16 * S, 0.14 * S, armorTex, turC, em);
          this.drawPart(x, 0, z, bodyAngle, -0.16 * S, 0.28 * S, szSign * 0.36 * S, 0.20 * S, 0.12 * S, 0.06 * S, 'tread', flash > 0 ? '#ffffff' : '#3a404d', em);
          this.drawPart(x, 0, z, bodyAngle, 0.16 * S + rec * 0.5, 0.29 * S, szSide, 0.28 * S, 0.11 * S, 0.11 * S, 'steel', flash > 0 ? '#ffffff' : '#586578', em);
          this.drawPart(x, 0, z, bodyAngle, 0.38 * S + rec, 0.29 * S, szSide, 0.48 * S, 0.075 * S, 0.075 * S, 'steel', flash > 0 ? '#ffffff' : '#cfd8e6', em);
          this.drawPart(x, 0, z, bodyAngle, 0.58 * S + rec, 0.29 * S, szSide, 0.10 * S, 0.095 * S, 0.095 * S, armorTex, tc, em);
        }
      } else if (weaponType === 'octo_cannon') {
        // 8-Way Radial Turret: Stepped octagonal hub (no Z-fighting) + 8 short radial barrels
        this.drawPart(x, 0, z, effTurretAngle, 0, 0.42 * S, 0, 0.36 * S, 0.13 * S, 0.36 * S, armorTex, turC, em);
        this.drawPart(x, 0, z, effTurretAngle + Math.PI / 4, 0, 0.42 * S, 0, 0.34 * S, 0.11 * S, 0.34 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, effTurretAngle, 0, 0.51 * S, 0, 0.20 * S, 0.05 * S, 0.20 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, effTurretAngle, 0, 0.545 * S, 0, 0.09 * S, 0.025 * S, 0.09 * S, 'white', '#2dd4bf', 0.85);
        for (let i = 0; i < 8; i++) {
          const bAng = effTurretAngle + i * (Math.PI / 4);
          this.drawPart(x, 0, z, bAng, 0.20 * S + rec * 0.4, 0.42 * S, 0, 0.09 * S, 0.08 * S, 0.08 * S, armorTex, tc, em);
          this.drawPart(x, 0, z, bAng, 0.31 * S + rec, 0.42 * S, 0, 0.18 * S, 0.06 * S, 0.06 * S, 'steel', flash > 0 ? '#ffffff' : '#b8c5d9', em);
          this.drawPart(x, 0, z, bAng, 0.41 * S + rec, 0.42 * S, 0, 0.05 * S, 0.075 * S, 0.075 * S, armorTex, tc, em);
        }
      } else if (weaponType === 'kamikaze_bomb') {
        // Nitro Bomber: Hazard-striped warhead core + twin rear nitro thrusters
        this.drawPart(x, 0, z, bodyAngle, -0.02 * S, 0.42 * S, 0, 0.34 * S, 0.14 * S, 0.30 * S, armorTex, turC, em);
        this.drawPart(x, 0, z, bodyAngle, 0.02 * S, 0.52 * S, 0, 0.22 * S, 0.10 * S, 0.22 * S, 'white', '#ff5500', 0.9);
        this.drawPart(x, 0, z, bodyAngle, 0.02 * S, 0.58 * S, 0, 0.12 * S, 0.05 * S, 0.12 * S, 'white', '#fde047', 1.0);
        for (const sz of [-0.14 * S, 0.14 * S]) {
          this.drawPart(x, 0, z, bodyAngle, -0.34 * S, 0.34 * S, sz, 0.14 * S, 0.10 * S, 0.09 * S, 'steel', '#475569', em);
          this.drawPart(x, 0, z, bodyAngle, -0.42 * S, 0.34 * S, sz, 0.06 * S, 0.07 * S, 0.07 * S, 'white', '#38bdf8', 0.9);
        }
      } else if (weaponType === 'shield_projector') {
        // Aegis Shielder: Blue emitter turret + twin projector prongs + central pulse barrel
        this.drawPart(x, 0, z, effTurretAngle, -0.04 * S, 0.43 * S, 0, 0.34 * S, 0.14 * S, 0.34 * S, armorTex, turC, em);
        this.drawPart(x, 0, z, effTurretAngle, 0.02 * S, 0.52 * S, 0, 0.18 * S, 0.05 * S, 0.18 * S, 'white', '#60a5fa', 0.85);
        this.drawPart(x, 0, z, effTurretAngle, 0.32 * S + rec, 0.43 * S, 0, 0.34 * S, 0.08 * S, 0.08 * S, 'steel', flash > 0 ? '#ffffff' : '#93c5fd', em);
        for (const sz of [-0.20 * S, 0.20 * S]) {
          this.drawPart(x, 0, z, bodyAngle, 0.38 * S, 0.30 * S, sz, 0.22 * S, 0.10 * S, 0.07 * S, armorTex, tc, em);
          this.drawPart(x, 0, z, bodyAngle, 0.50 * S, 0.30 * S, sz, 0.05 * S, 0.08 * S, 0.06 * S, 'white', '#38bdf8', 0.95);
        }
      } else if (weaponType === 'flamethrower') {
        // Pyro Flamethrower: Fuel canister pack + wide nozzle shroud + glowing pilot igniter
        this.drawPart(x, 0, z, effTurretAngle, -0.02 * S, 0.43 * S, 0, 0.34 * S, 0.14 * S, 0.30 * S, armorTex, turC, em);
        for (const sz of [-0.10 * S, 0.10 * S]) {
          this.drawPart(x, 0, z, effTurretAngle, -0.24 * S, 0.44 * S, sz, 0.16 * S, 0.12 * S, 0.11 * S, 'white', '#dc2626', 0.25);
        }
        this.drawPart(x, 0, z, effTurretAngle, 0.30 * S + rec, 0.43 * S, 0, 0.30 * S, 0.09 * S, 0.11 * S, 'steel', flash > 0 ? '#ffffff' : '#64748b', em);
        this.drawPart(x, 0, z, effTurretAngle, 0.48 * S + rec, 0.43 * S, 0, 0.10 * S, 0.13 * S, 0.15 * S, armorTex, tc, em);
        this.drawPart(x, 0, z, effTurretAngle, 0.55 * S + rec, 0.43 * S, 0, 0.05 * S, 0.08 * S, 0.09 * S, 'white', '#ff6600', 0.95);
      }
      if (frontShieldHp > 0) {
        // 3-wide front energy barrier: 3 hits = blue, 2 = purple-red, 1 = red
        const shieldCol = frontShieldHp >= 3 ? '#38bdf8' : (frontShieldHp === 2 ? '#c026d3' : '#ef4444');
        const prevA = this._tankAlpha;
        this._tankAlpha = 0.42;
        this.drawPart(x, 0, z, bodyAngle, 0.72 * S, 0.42 * S, 0, 0.12 * S, 0.72 * S, 3.0 * S, 'white', shieldCol, 0.95);
        this._tankAlpha = 0.85;
        this.drawPart(x, 0, z, bodyAngle, 0.72 * S, 0.79 * S, 0, 0.08 * S, 0.06 * S, 3.02 * S, 'white', shieldCol, 1.0);
        this.drawPart(x, 0, z, bodyAngle, 0.72 * S, 0.06 * S, 0, 0.08 * S, 0.06 * S, 3.02 * S, 'white', shieldCol, 1.0);
        this._tankAlpha = prevA;
      } else if (weaponType === 'detonator_cannon') {
        // Tank 9: Oversized Heavy Cannon Turret with breech jacket, 0.18S barrel, slotted brake & glowing bore
        this.drawPart(x, ty, z, effTurretAngle, -0.06 * S + rec * 0.35, 0.14 * S, 0, 0.60 * S, 0.26 * S, 0.56 * S, armorTex, turC, em);
        this.drawPart(x, ty, z, effTurretAngle, -0.38 * S + rec * 0.35, 0.15 * S, 0, 0.18 * S, 0.20 * S, 0.44 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, effTurretAngle, -0.14 * S + rec * 0.35, 0.295 * S, -0.12 * S, 0.20 * S, 0.06 * S, 0.20 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, effTurretAngle, -0.04 * S + rec * 0.35, 0.15 * S, -0.30 * S, 0.34 * S, 0.14 * S, 0.06 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, effTurretAngle, -0.04 * S + rec * 0.35, 0.15 * S,  0.30 * S, 0.34 * S, 0.14 * S, 0.06 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, effTurretAngle,  0.02 * S + rec * 0.35, 0.28 * S,  0.16 * S, 0.22 * S, 0.04 * S, 0.07 * S, 'white', '#ff7b29', 0.85);
        this.drawPart(x, ty, z, effTurretAngle,  0.26 * S + rec * 0.35, 0.14 * S, 0, 0.18 * S, 0.22 * S, 0.40 * S, 'steel', flash > 0 ? '#ffffff' : '#38404d', em);
        this.drawPart(x, ty, z, effTurretAngle,  0.44 * S + rec, 0.14 * S, 0, 0.26 * S, 0.21 * S, 0.22 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, effTurretAngle,  0.62 * S + rec, 0.14 * S, 0, 0.48 * S, 0.18 * S, 0.18 * S, 'steel', flash > 0 ? '#ffffff' : '#c7d1e0', em);
        this.drawPart(x, ty, z, effTurretAngle,  0.86 * S + rec, 0.14 * S, 0, 0.15 * S, 0.24 * S, 0.26 * S, 'steel', flash > 0 ? '#ffffff' : '#353d4a', em);
        this.drawPart(x, ty, z, effTurretAngle,  0.94 * S + rec, 0.14 * S, 0, 0.03 * S, 0.11 * S, 0.11 * S, 'white', '#ff6622', 0.90);
      } else if (isTiger || weaponType === 'tiger_cannon') {
        // Tiger I Turret (Part 1 from CAD STEP) + 8.8 cm KwK 36 L/56 Cannon
        // Horseshoe Turret Body
        this.drawPart(x, ty, z, effTurretAngle, -0.02 * S + rec * 0.28, 0.12 * S, 0, 0.48 * S, 0.21 * S, 0.46 * S, armorTex, turC, em);
        // Curved Rear Bustle
        this.drawPart(x, ty, z, effTurretAngle, -0.19 * S + rec * 0.28, 0.12 * S, 0, 0.22 * S, 0.20 * S, 0.40 * S, armorTex, turC, em);
        // Rear Turret Stowage Bin (Rommelkiste)
        this.drawPart(x, ty, z, effTurretAngle, -0.31 * S + rec * 0.28, 0.10 * S, 0, 0.14 * S, 0.15 * S, 0.34 * S, armorTex, tc, em);

        // Commander's Cupola on Left Roof (with vision periscope ring)
        this.drawPart(x, ty, z, effTurretAngle, -0.06 * S + rec * 0.28, 0.25 * S, -0.13 * S, 0.16 * S, 0.07 * S, 0.16 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, effTurretAngle, -0.06 * S + rec * 0.28, 0.255 * S, -0.13 * S, 0.18 * S, 0.025 * S, 0.18 * S, 'steel', '#22221b', em);
        // Loader's Round Roof Hatch (Right side)
        this.drawPart(x, ty, z, effTurretAngle, -0.04 * S + rec * 0.28, 0.235 * S, 0.13 * S, 0.13 * S, 0.035 * S, 0.13 * S, armorTex, tc, em);

        // Gun Mantlet (Walzenblende)
        this.drawPart(x, ty, z, effTurretAngle, 0.22 * S + rec * 0.35, 0.11 * S, 0, 0.14 * S, 0.18 * S, 0.38 * S, 'steel', '#3d3725', em);
        this.drawPart(x, ty, z, effTurretAngle, 0.26 * S + rec * 0.35, 0.13 * S, -0.11 * S, 0.03 * S, 0.04 * S, 0.04 * S, 'white', '#000000', 0.95); // Gunner sight
        this.drawPart(x, ty, z, effTurretAngle, 0.26 * S + rec * 0.35, 0.11 * S,  0.11 * S, 0.04 * S, 0.03 * S, 0.03 * S, 'steel', '#111111', 0.95); // Coaxial MG port

        // 8.8 cm KwK 36 Cannon Barrel (Barrel Base Sleeve -> Main Long Tube -> Stepped Tip -> Muzzle Brake)
        this.drawPart(x, ty, z, effTurretAngle, 0.33 * S + rec * 0.65, 0.11 * S, 0, 0.12 * S, 0.10 * S, 0.10 * S, 'steel', '#6e6245', em);
        this.drawPart(x, ty, z, effTurretAngle, 0.58 * S + rec * 0.85, 0.11 * S, 0, 0.42 * S, 0.075 * S, 0.075 * S, 'steel', '#8a7d5b', em);
        this.drawPart(x, ty, z, effTurretAngle, 0.78 * S + rec, 0.11 * S, 0, 0.14 * S, 0.07 * S, 0.07 * S, 'steel', '#8a7d5b', em);

        // Signature Tiger I Double-Baffle Muzzle Brake (Zweikammer-Mündungsbremse)
        this.drawPart(x, ty, z, effTurretAngle, 0.89 * S + rec, 0.11 * S, 0, 0.11 * S, 0.11 * S, 0.12 * S, 'steel', '#383222', em);
        this.drawPart(x, ty, z, effTurretAngle, 0.89 * S + rec, 0.11 * S, -0.065 * S, 0.08 * S, 0.07 * S, 0.03 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, effTurretAngle, 0.89 * S + rec, 0.11 * S,  0.065 * S, 0.08 * S, 0.07 * S, 0.03 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, effTurretAngle, 0.95 * S + rec, 0.11 * S, 0, 0.02 * S, 0.05 * S, 0.05 * S, 'white', '#0a0a08', 0.95);
      } else if (isT34 || weaponType === 't34_cannon') {
        // T-34-85 Turret (Part 15 from CAD STEP) + 85mm ZiS-S-53 Cannon
        // Rounded Cast Soviet Turret Body (Cheek armor & rounded rear)
        this.drawPart(x, ty, z, effTurretAngle, -0.02 * S + rec * 0.28, 0.12 * S, 0, 0.52 * S, 0.21 * S, 0.44 * S, armorTex, turC, em);
        this.drawPart(x, ty, z, effTurretAngle,  0.08 * S + rec * 0.28, 0.11 * S, 0, 0.36 * S, 0.19 * S, 0.40 * S, armorTex, turC, em);
        this.drawPart(x, ty, z, effTurretAngle, -0.18 * S + rec * 0.28, 0.11 * S, 0, 0.24 * S, 0.18 * S, 0.38 * S, armorTex, turC, em);

        // Commander's Cupola with All-Round Vision Slits (Top Rear Left)
        this.drawPart(x, ty, z, effTurretAngle, -0.10 * S + rec * 0.28, 0.25 * S, -0.11 * S, 0.15 * S, 0.07 * S, 0.15 * S, armorTex, tc, em);
        this.drawPart(x, ty, z, effTurretAngle, -0.10 * S + rec * 0.28, 0.26 * S, -0.11 * S, 0.17 * S, 0.02 * S, 0.17 * S, 'steel', '#1a2418', em);
        // Loader's Round Roof Hatch (Top Right)
        this.drawPart(x, ty, z, effTurretAngle, -0.04 * S + rec * 0.28, 0.24 * S, 0.11 * S, 0.13 * S, 0.03 * S, 0.13 * S, armorTex, tc, em);

        // Dual Ventilator Domes on Turret Rear Roof (Mushroom Vents)
        for (const ventZ of [-0.07 * S, 0.07 * S]) {
          this.drawPart(x, ty, z, effTurretAngle, -0.22 * S + rec * 0.28, 0.24 * S, ventZ, 0.07 * S, 0.04 * S, 0.07 * S, armorTex, tc, em);
        }

        // Turret Handrails for Infantry Tank Riders (Left & Right)
        for (const railZ of [-0.23 * S, 0.23 * S]) {
          this.drawPart(x, ty, z, effTurretAngle, -0.02 * S + rec * 0.28, 0.14 * S, railZ, 0.32 * S, 0.02 * S, 0.02 * S, 'steel', '#20291e', em);
        }

        // Rounded Cast Gun Mantlet Collar
        this.drawPart(x, ty, z, effTurretAngle, 0.24 * S + rec * 0.35, 0.11 * S, 0, 0.14 * S, 0.17 * S, 0.32 * S, 'steel', '#2a3b26', em);
        this.drawPart(x, ty, z, effTurretAngle, 0.28 * S + rec * 0.35, 0.11 * S, -0.09 * S, 0.03 * S, 0.04 * S, 0.04 * S, 'white', '#000000', 0.95); // Gun sight
        this.drawPart(x, ty, z, effTurretAngle, 0.28 * S + rec * 0.35, 0.11 * S,  0.08 * S, 0.03 * S, 0.03 * S, 0.03 * S, 'steel', '#111111', 0.95); // Coaxial DT MG

        // 85mm ZiS-S-53 Main Cannon Barrel (Base Collar -> Long Tapered Barrel -> Clean Flared Muzzle)
        this.drawPart(x, ty, z, effTurretAngle, 0.34 * S + rec * 0.60, 0.11 * S, 0, 0.12 * S, 0.09 * S, 0.09 * S, 'steel', '#475742', em);
        this.drawPart(x, ty, z, effTurretAngle, 0.62 * S + rec * 0.85, 0.11 * S, 0, 0.46 * S, 0.07 * S, 0.07 * S, 'steel', '#5c6e56', em);
        this.drawPart(x, ty, z, effTurretAngle, 0.84 * S + rec, 0.11 * S, 0, 0.06 * S, 0.075 * S, 0.075 * S, 'steel', '#2a3b26', em); // Flared muzzle collar
        this.drawPart(x, ty, z, effTurretAngle, 0.87 * S + rec, 0.11 * S, 0, 0.02 * S, 0.05 * S, 0.05 * S, 'white', '#0c120a', 0.95); // Dark barrel bore
      } else if (isSiegeTank || weaponType === 'crucio_siege') {
        // === EXACT VOXELIZED CAD MODEL: TURRET ASSEMBLY ===
        const effTy = ty + tankLift;
        const backTy = effTy - 0.078 * S;
        // Turret Back Platform (turret_back_-_Part_2.step)
        this.drawPart(x, backTy, z, effTurretAngle, 0.037 * S, 0.055 * S, 0.0 * S, 0.175 * S, 0.1 * S, 0.25 * S, armorTex, turC, em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.063 * S, 0.055 * S, 0.0 * S, 0.025 * S, 0.1 * S, 0.2 * S, armorTex, turC, em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.087 * S, 0.055 * S, 0.0 * S, 0.025 * S, 0.1 * S, 0.15 * S, armorTex, turC, em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.075 * S, 0.068 * S, -0.138 * S, 0.2 * S, 0.075 * S, 0.025 * S, armorTex, turC, em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.15 * S, 0.068 * S, 0.013 * S, 0.05 * S, 0.075 * S, 0.275 * S, armorTex, turC, em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.05 * S, 0.068 * S, 0.138 * S, 0.15 * S, 0.075 * S, 0.025 * S, armorTex, turC, em);
        // Turret Central Rear Overhang (turret_back_-_Part_3.step)
        this.drawPart(x, backTy, z, effTurretAngle, -0.1 * S, 0.08 * S, 0.0 * S, 0.05 * S, 0.1 * S, 0.05 * S, armorTex, tc, em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.037 * S, 0.105 * S, -0.037 * S, 0.075 * S, 0.1 * S, 0.025 * S, armorTex, tc, em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.063 * S, 0.105 * S, 0.0 * S, 0.025 * S, 0.1 * S, 0.05 * S, armorTex, tc, em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.063 * S, 0.105 * S, 0.0 * S, 0.125 * S, 0.05 * S, 0.15 * S, armorTex, tc, em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.138 * S, 0.105 * S, 0.0 * S, 0.025 * S, 0.05 * S, 0.1 * S, armorTex, tc, em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.025 * S, 0.117 * S, 0.013 * S, 0.05 * S, 0.075 * S, 0.075 * S, armorTex, tc, em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.063 * S, 0.117 * S, 0.037 * S, 0.025 * S, 0.075 * S, 0.025 * S, armorTex, tc, em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.013 * S, 0.092 * S, 0.063 * S, 0.025 * S, 0.025 * S, 0.025 * S, armorTex, tc, em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.013 * S, 0.143 * S, 0.0 * S, 0.025 * S, 0.025 * S, 0.05 * S, armorTex, tc, em);
        // Turret Side Equipment Pods (Assembly_1.step) - Left & Right Pods
        // Phase 3: Both move out to their respective sides by 1.8 inches (0.04572 m)
        // Right Side Pod
        this.drawPart(x, backTy, z, effTurretAngle, -0.1 * S, 0.08 * S, 0.087 * S + turretShift, 0.05 * S, 0.1 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.075 * S, 0.08 * S, 0.113 * S + turretShift, 0.05 * S, 0.1 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.037 * S, 0.105 * S, 0.138 * S + turretShift, 0.175 * S, 0.1 * S, 0.075 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.075 * S, 0.105 * S, 0.05 * S + turretShift, 0.1 * S, 0.05 * S, 0.05 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.013 * S, 0.117 * S, 0.075 * S + turretShift, 0.025 * S, 0.075 * S, 0.05 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.063 * S, 0.117 * S, 0.087 * S + turretShift, 0.125 * S, 0.075 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.05 * S, 0.117 * S, 0.087 * S + turretShift, 0.05 * S, 0.075 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.063 * S, 0.105 * S, 0.138 * S + turretShift, 0.025 * S, 0.05 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.013 * S, 0.105 * S, 0.188 * S + turretShift, 0.025 * S, 0.05 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.025 * S, 0.117 * S, 0.063 * S + turretShift, 0.05 * S, 0.025 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.063 * S, 0.143 * S, 0.05 * S + turretShift, 0.075 * S, 0.025 * S, 0.05 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.013 * S, 0.143 * S, 0.063 * S + turretShift, 0.025 * S, 0.025 * S, 0.025 * S, 'steel', '#4a5568', em);
        // Left Side Pod (mirrored across Z=0)
        this.drawPart(x, backTy, z, effTurretAngle, -0.1 * S, 0.08 * S, -0.087 * S - turretShift, 0.05 * S, 0.1 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.075 * S, 0.08 * S, -0.113 * S - turretShift, 0.05 * S, 0.1 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.037 * S, 0.105 * S, -0.138 * S - turretShift, 0.175 * S, 0.1 * S, 0.075 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.075 * S, 0.105 * S, -0.05 * S - turretShift, 0.1 * S, 0.05 * S, 0.05 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.013 * S, 0.117 * S, -0.075 * S - turretShift, 0.025 * S, 0.075 * S, 0.05 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.063 * S, 0.117 * S, -0.087 * S - turretShift, 0.125 * S, 0.075 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.05 * S, 0.117 * S, -0.087 * S - turretShift, 0.05 * S, 0.075 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.063 * S, 0.105 * S, -0.138 * S - turretShift, 0.025 * S, 0.05 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.013 * S, 0.105 * S, -0.188 * S - turretShift, 0.025 * S, 0.05 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.025 * S, 0.117 * S, -0.063 * S - turretShift, 0.05 * S, 0.025 * S, 0.025 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, -0.063 * S, 0.143 * S, -0.05 * S - turretShift, 0.075 * S, 0.025 * S, 0.05 * S, 'steel', '#4a5568', em);
        this.drawPart(x, backTy, z, effTurretAngle, 0.013 * S, 0.143 * S, -0.063 * S - turretShift, 0.025 * S, 0.025 * S, 0.025 * S, 'steel', '#4a5568', em);
        // Helper to draw gun boxes (cradle & recoil carriage) angled up 25 deg around the pivot:
        const gunPivX = 0.1789 * S;
        const gunPivY = 0.1257 * S;
        const cGunP = Math.cos(gunElevAngleRad);
        const sGunP = Math.sin(gunElevAngleRad);
        const cT = Math.cos(effTurretAngle);
        const sT = Math.sin(effTurretAngle);

        const drawGunPart = (ox, oy, oz, sx, sy, sz, texName, colorHex, emissive = em) => {
          const dx = ox - gunPivX;
          const dy = oy - gunPivY;
          const rox = gunPivX + dx * cGunP - dy * sGunP;
          const roy = gunPivY + dx * sGunP + dy * cGunP;
          const roz = oz;

          const wx = x + rox * cT - roz * sT;
          const wy = effTy + roy;
          const wz = z + rox * sT + roz * cT;
          this.drawBox(wx, wy, wz, sx, sy, sz, effTurretAngle, texName, colorHex, 1.0, emissive, -gunElevAngleRad);
        };

        // Turret Front Pivoting Cradle / Mantlet (turret_back_-_Part_4.step)
        drawGunPart(0.25 * S, 0.068 * S, -0.113 * S, 0.2 * S, 0.075 * S, 0.075 * S, armorTex, turC, em);
        drawGunPart(0.362 * S, 0.068 * S, -0.1 * S, 0.025 * S, 0.075 * S, 0.05 * S, armorTex, turC, em);
        drawGunPart(0.2 * S, 0.08 * S, 0.037 * S, 0.1 * S, 0.1 * S, 0.225 * S, armorTex, turC, em);
        drawGunPart(0.313 * S, 0.068 * S, 0.1 * S, 0.125 * S, 0.075 * S, 0.05 * S, armorTex, turC, em);
        drawGunPart(0.3 * S, 0.068 * S, 0.138 * S, 0.1 * S, 0.075 * S, 0.025 * S, armorTex, turC, em);
        drawGunPart(0.3 * S, 0.08 * S, -0.163 * S, 0.1 * S, 0.05 * S, 0.025 * S, armorTex, turC, em);
        drawGunPart(0.425 * S, 0.08 * S, -0.138 * S, 0.15 * S, 0.05 * S, 0.025 * S, armorTex, turC, em);
        drawGunPart(0.438 * S, 0.08 * S, 0.013 * S, 0.125 * S, 0.05 * S, 0.275 * S, armorTex, turC, em);
        drawGunPart(0.512 * S, 0.08 * S, 0.0 * S, 0.025 * S, 0.05 * S, 0.15 * S, armorTex, turC, em);
        drawGunPart(0.313 * S, 0.08 * S, 0.0 * S, 0.125 * S, 0.05 * S, 0.15 * S, armorTex, turC, em);
        drawGunPart(0.55 * S, 0.08 * S, 0.0 * S, 0.05 * S, 0.05 * S, 0.05 * S, armorTex, turC, em);
        drawGunPart(0.362 * S, 0.08 * S, 0.138 * S, 0.025 * S, 0.05 * S, 0.025 * S, armorTex, turC, em);
        drawGunPart(0.3 * S, 0.08 * S, 0.163 * S, 0.1 * S, 0.05 * S, 0.025 * S, armorTex, turC, em);
        drawGunPart(0.2 * S, 0.117 * S, -0.113 * S, 0.1 * S, 0.025 * S, 0.075 * S, armorTex, turC, em);
        drawGunPart(0.3 * S, 0.117 * S, -0.087 * S, 0.1 * S, 0.025 * S, 0.025 * S, armorTex, turC, em);
        drawGunPart(0.3 * S, 0.117 * S, 0.087 * S, 0.1 * S, 0.025 * S, 0.025 * S, armorTex, turC, em);
        // Turret Recoil Slide Carriage (turret_back_-_Part_8.step) - slides with rec & extends 3 in!
        drawGunPart(0.388 * S + rec * 0.45 + gunExtend, 0.068 * S, -0.075 * S, 0.325 * S, 0.075 * S, 0.05 * S, 'steel', '#2d3748', em);
        drawGunPart(0.35 * S + rec * 0.45 + gunExtend, 0.043 * S, 0.025 * S, 0.25 * S, 0.025 * S, 0.15 * S, 'steel', '#2d3748', em);
        drawGunPart(0.512 * S + rec * 0.45 + gunExtend, 0.068 * S, 0.075 * S, 0.075 * S, 0.075 * S, 0.05 * S, 'steel', '#2d3748', em);
        drawGunPart(0.237 * S + rec * 0.45 + gunExtend, 0.08 * S, 0.025 * S, 0.025 * S, 0.05 * S, 0.15 * S, 'steel', '#2d3748', em);
        drawGunPart(0.35 * S + rec * 0.45 + gunExtend, 0.08 * S, 0.063 * S, 0.2 * S, 0.05 * S, 0.075 * S, 'steel', '#2d3748', em);
        drawGunPart(0.463 * S + rec * 0.45 + gunExtend, 0.08 * S, 0.075 * S, 0.025 * S, 0.05 * S, 0.05 * S, 'steel', '#2d3748', em);
        drawGunPart(0.362 * S + rec * 0.45 + gunExtend, 0.092 * S, -0.013 * S, 0.225 * S, 0.025 * S, 0.075 * S, 'steel', '#2d3748', em);
        drawGunPart(0.463 * S + rec * 0.45 + gunExtend, 0.092 * S, 0.037 * S, 0.025 * S, 0.025 * S, 0.025 * S, 'steel', '#2d3748', em);
      } else {
        // === MODULAR CAD M1 UPGRADED TURRETS & GUNS ===
        const turRec = rec * 0.25;
        const turType = effTurretPart || 'turret_standard';

        // --- 1. Turret Assembly (from Onshape STEP models) ---
        if (turType === 'turret_titan') {
          // === M1_turret_2: Titan Chobham Heavy Plating ===
          // Core Turret Casemate: 6 x 6 x 3 in (0.375 x 0.375 x 0.188)
          this.drawPart(x, ty, z, effTurretAngle, turRec, 0.094 * S, 0, 0.375 * S, 0.188 * S, 0.375 * S, armorTex, turC, em);
          // Commander's Armored Cupola (Rear-left roof)
          this.drawPart(x, ty, z, effTurretAngle, -0.094 * S + turRec, 0.203 * S, -0.094 * S, 0.125 * S, 0.031 * S, 0.125 * S, armorTex, tc, em);
          // Heavy Left Chobham Applique Sponson Armor (X[-3.75..-3.0])
          this.drawPart(x, ty, z, effTurretAngle, -0.016 * S + turRec, 0.094 * S, -0.211 * S, 0.453 * S, 0.234 * S, 0.047 * S, 'steel', tc, em);
          // Heavy Right Chobham Applique Sponson Armor (X[3.0..3.75])
          this.drawPart(x, ty, z, effTurretAngle, -0.016 * S + turRec, 0.094 * S,  0.211 * S, 0.453 * S, 0.234 * S, 0.047 * S, 'steel', tc, em);
          // Fortified Rear Bustle Counter-weight Armor
          this.drawPart(x, ty, z, effTurretAngle, -0.246 * S + turRec, 0.094 * S, 0, 0.118 * S, 0.234 * S, 0.313 * S, armorTex, tc, em);
        } else if (turType === 'turret_recon') {
          // === M1_turret_3: Recon Light Alloy Mantlet ===
          // Low-profile sleek rear body (Z: 2.0 in = 0.125 units tall)
          this.drawPart(x, ty, z, effTurretAngle, -0.063 * S + turRec, 0.063 * S, 0, 0.250 * S, 0.125 * S, 0.375 * S, armorTex, turC, em);
          // Faceted front nose section (narrowed to 4 in for deflection)
          this.drawPart(x, ty, z, effTurretAngle,  0.125 * S + turRec, 0.063 * S, 0, 0.125 * S, 0.125 * S, 0.250 * S, armorTex, turC, em);
          // Angled side cheek deflectors (Chamfered front corners)
          this.drawPart(x, ty, z, effTurretAngle,  0.094 * S + turRec, 0.063 * S, -0.156 * S, 0.063 * S, 0.125 * S, 0.063 * S, 'steel', tc, em);
          this.drawPart(x, ty, z, effTurretAngle,  0.094 * S + turRec, 0.063 * S,  0.156 * S, 0.063 * S, 0.125 * S, 0.063 * S, 'steel', tc, em);
          // Low-profile Commander Cupola
          this.drawPart(x, ty, z, effTurretAngle, -0.094 * S + turRec, 0.141 * S, -0.094 * S, 0.125 * S, 0.031 * S, 0.125 * S, armorTex, tc, em);
        } else if (turType === 'turret_aegis') {
          // === M1_turret_4: Aegis Kinetic Barrier Generator ===
          // Main Turret Casemate
          this.drawPart(x, ty, z, effTurretAngle, turRec, 0.094 * S, 0, 0.375 * S, 0.188 * S, 0.375 * S, armorTex, turC, em);
          // Commander Cupola
          this.drawPart(x, ty, z, effTurretAngle, -0.094 * S + turRec, 0.203 * S, -0.094 * S, 0.125 * S, 0.031 * S, 0.125 * S, armorTex, tc, em);
          // Rear Stepped Capacitor Conduit Neck
          this.drawPart(x, ty, z, effTurretAngle, -0.203 * S + turRec, 0.094 * S, 0, 0.031 * S, 0.156 * S, 0.344 * S, 'steel', '#2a3a4c', em);
          // Rear Shield Generator Power Block
          this.drawPart(x, ty, z, effTurretAngle, -0.234 * S + turRec, 0.094 * S, 0, 0.031 * S, 0.188 * S, 0.375 * S, armorTex, tc, em);
          // Glowing Cyan Kinetic Deflector Emitter Core
          this.drawPart(x, ty, z, effTurretAngle, -0.252 * S + turRec, 0.094 * S, 0, 0.012 * S, 0.100 * S, 0.220 * S, 'white', '#33f0ff', 0.85);
        } else {
          // === M1_turret_1: Standard Cast Turret & Hull ===
          // Main Turret Body: 6 in wide x 6 in long x 3 in tall (0.375 x 0.375 x 0.188)
          this.drawPart(x, ty, z, effTurretAngle, turRec, 0.094 * S, 0, 0.375 * S, 0.188 * S, 0.375 * S, armorTex, turC, em);
          // Commander's Cupola: 2 in x 2 in x 0.5 in tall (0.125 x 0.125 x 0.031) on rear-left roof
          this.drawPart(x, ty, z, effTurretAngle, -0.094 * S + turRec, 0.203 * S, -0.094 * S, 0.125 * S, 0.031 * S, 0.125 * S, armorTex, tc, em);
        }

        if (repairCore) {
          // Dorsal Field-Repair Core module on turret roof
          this.drawPart(x, ty, z, effTurretAngle, -0.10 * S + turRec, 0.210 * S, 0.09 * S, 0.11 * S, 0.045 * S, 0.11 * S, 'steel', '#22303c', em);
          this.drawPart(x, ty, z, effTurretAngle, -0.10 * S + turRec, 0.238 * S, 0.09 * S, 0.065 * S, 0.022 * S, 0.065 * S, 'white', '#38ef7d', 0.85);
        }

        // --- 2. Gun Assembly (from Onshape STEP models) ---
        const gunY = (turType === 'turret_recon' ? 0.063 : 0.094) * S;
        const gunType = effGunPart || 'gun_standard';

        // Shared Mantlet Mount Plate (from the CAD STEP files: 3 in wide x 2 in tall x 0.5 in thick)
        this.drawPart(x, ty, z, effTurretAngle, 0.203 * S + rec * 0.6, gunY, 0, 0.031 * S, 0.125 * S, 0.188 * S, 'steel', tc, em);

        if (gunType === 'gun_vulcan') {
          // === M1_2: Vulcan Rotary Autocannon ===
          // 6.0 in shaft, 1.0 in x 1.0 in bore
          this.drawPart(x, ty, z, effTurretAngle, 0.406 * S + rec, gunY, 0, 0.375 * S, 0.063 * S, 0.063 * S, 'steel', '#8ba0bd', em);
          // Heat shroud cooling sleeve
          this.drawPart(x, ty, z, effTurretAngle, 0.310 * S + rec, gunY, 0, 0.150 * S, 0.082 * S, 0.082 * S, 'steel', '#2a3442', em);
          // Compact 1.5 in rapid-fire muzzle brake (1.25 in x 1.25 in)
          this.drawPart(x, ty, z, effTurretAngle, 0.641 * S + rec, gunY, 0, 0.094 * S, 0.078 * S, 0.078 * S, armorTex, tc, em);
          // Darkened bore tip
          this.drawPart(x, ty, z, effTurretAngle, 0.689 * S + rec, gunY, 0, 0.015 * S, 0.038 * S, 0.038 * S, 'white', '#0c1015', 0.95);
        } else if (gunType === 'gun_howitzer') {
          // === M1_3: Howitzer Heavy Siege Gun ===
          // 2.5 in short heavy shaft, 1.75 in x 1.75 in massive bore
          this.drawPart(x, ty, z, effTurretAngle, 0.297 * S + rec, gunY, 0, 0.156 * S, 0.109 * S, 0.109 * S, 'steel', '#718096', em);
          // 1.0 in wide bell flare muzzle collar (2.25 in x 2.25 in)
          this.drawPart(x, ty, z, effTurretAngle, 0.406 * S + rec, gunY, 0, 0.063 * S, 0.141 * S, 0.141 * S, armorTex, tc, em);
          // Colossal dark explosive bore
          this.drawPart(x, ty, z, effTurretAngle, 0.439 * S + rec, gunY, 0, 0.015 * S, 0.080 * S, 0.080 * S, 'white', '#0a0d12', 0.95);
        } else if (gunType === 'gun_stalker') {
          // === M1_4: Stalker Precision Long-Bore ===
          // 6.5 in long sniper barrel, 0.75 in x 0.75 in slim high-velocity tube
          this.drawPart(x, ty, z, effTurretAngle, 0.422 * S + rec, gunY, 0, 0.406 * S, 0.047 * S, 0.047 * S, 'steel', '#a0aec0', em);
          // Stepped mid-barrel stabilizer sleeve
          this.drawPart(x, ty, z, effTurretAngle, 0.340 * S + rec, gunY, 0, 0.120 * S, 0.065 * S, 0.065 * S, 'steel', '#3b4758', em);
          // 2.0 in stepped sniper muzzle brake (1.0 in x 1.0 in)
          this.drawPart(x, ty, z, effTurretAngle, 0.688 * S + rec, gunY, 0, 0.125 * S, 0.063 * S, 0.063 * S, armorTex, tc, em);
          // Darkened precision rifled crown
          this.drawPart(x, ty, z, effTurretAngle, 0.752 * S + rec, gunY, 0, 0.015 * S, 0.028 * S, 0.028 * S, 'white', '#0b0f14', 0.95);
        } else {
          // === M1_1: Standard Service Cannon ===
          // 5.5 in main shaft, 1.5 in x 1.5 in bore
          this.drawPart(x, ty, z, effTurretAngle, 0.391 * S + rec, gunY, 0, 0.344 * S, 0.094 * S, 0.094 * S, 'steel', '#b8c4d6', em);
          // 2.0 in flared muzzle brake collar (2.0 in x 2.0 in)
          this.drawPart(x, ty, z, effTurretAngle, 0.625 * S + rec, gunY, 0, 0.125 * S, 0.125 * S, 0.125 * S, armorTex, tc, em);
          // Darkened bore opening
          this.drawPart(x, ty, z, effTurretAngle, 0.689 * S + rec, gunY, 0, 0.015 * S, 0.050 * S, 0.050 * S, 'white', '#0f141c', 0.95);
        }
      }

      // Active Energy Shield Voxel Forcefield Cube!
      if (shield > 0) {
        const pulse = 1.0 + Math.sin(performance.now() * 0.012) * 0.04;
        this.drawBox(x, 0.42 * S, z, 1.16 * S * pulse, 0.86 * S * pulse, 1.16 * S * pulse, bodyAngle, 'white', '#33f0ff', 0.30, 0.85);
      }

      // Entangled Capture Net visual effect on immobilized tanks
      if (netStuck) {
        this.drawPart(x, ty, z, turretAngle, 0, 0.16 * S, 0, 0.78 * S, 0.04 * S, 0.78 * S, 'white', '#73d2ff', 0.85);
        this.drawPart(x, ty, z, turretAngle + 0.785, 0, 0.18 * S, 0, 0.82 * S, 0.03 * S, 0.82 * S, 'white', '#a6e5ff', 0.85);
        for (const oz of [-0.34 * S, 0.34 * S]) {
          this.drawPart(x, ty, z, turretAngle, -0.32 * S, 0.06 * S, oz, 0.09 * S, 0.09 * S, 0.09 * S, 'steel', '#2a3a4c', 0.9);
          this.drawPart(x, ty, z, turretAngle,  0.32 * S, 0.06 * S, oz, 0.09 * S, 0.09 * S, 0.09 * S, 'steel', '#2a3a4c', 0.9);
        }
      }
      } finally {
        this._tankAlpha = prevTankAlpha !== undefined ? prevTankAlpha : 1.0;
        this._inDrawTank = !!prevInDrawTank;
      }
    },

    // Unproject client screen pixel onto horizontal world plane Y = planeY
    screenToWorldPlane(clientX, clientY, planeY = 0.45) {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        return { x: this.camTarget[0], z: this.camTarget[2] };
      }
      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;

      const near = this.unprojectPoint(ndcX, ndcY, -1);
      const far = this.unprojectPoint(ndcX, ndcY, 1);
      const dy = far[1] - near[1];
      if (Math.abs(dy) < 1e-5) return { x: this.camTarget[0], z: this.camTarget[2] };
      const t = (planeY - near[1]) / dy;
      return {
        x: near[0] + (far[0] - near[0]) * t,
        z: near[2] + (far[2] - near[2]) * t
      };
    },

    unprojectPoint(nx, ny, nz) {
      const m = this.invViewProjMat;
      const x = m[0] * nx + m[4] * ny + m[8] * nz + m[12];
      const y = m[1] * nx + m[5] * ny + m[9] * nz + m[13];
      const z = m[2] * nx + m[6] * ny + m[10] * nz + m[14];
      const w = m[3] * nx + m[7] * ny + m[11] * nz + m[15] || 1;
      return [x / w, y / w, z / w];
    },

    // Project 3D world point to CSS screen coordinates (for floating numbers & enemy HP bars)
    worldToScreen(wx, wy, wz) {
      const m = this.viewProjMat;
      const cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
      const cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
      const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
      if (cw <= 0.05) return null;
      const ndcX = cx / cw;
      const ndcY = cy / cw;
      const rect = this.canvas.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return null;
      return {
        x: (ndcX * 0.5 + 0.5) * rect.width,
        y: (0.5 - ndcY * 0.5) * rect.height
      };
    }
  };

  window.BTW.Renderer3D = Renderer3D;
})();
