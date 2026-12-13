'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { MockNetworkHub } = require('./net_mock');

const DEFAULT_ROOT_DIR = path.resolve(__dirname, '../..');

const GAME_SCRIPTS = [
  'js/audio.js',
  'js/textures.js',
  'js/renderer3d.js',
  'js/data.js',
  'js/entities.js',
  'js/network.js',
  'js/simulator.js',
  'js/game.js'
];

const VOID_TAGS = new Set([
  'AREA', 'BASE', 'BR', 'COL', 'EMBED', 'HR', 'IMG', 'INPUT', 'LINK', 'META', 'PARAM', 'SOURCE', 'TRACK', 'WBR'
]);

function parseTagAttributes(attrStr) {
  const attrs = {};
  if (!attrStr) return attrs;
  const re = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
    attrs[key] = val;
  }
  return attrs;
}

function matchesSimpleSelector(el, part) {
  if (!el || !part) return false;
  let rem = part.trim();
  if (!rem) return false;

  // Extract :not(...) pseudo-classes
  const notSelectors = [];
  rem = rem.replace(/:not\(([^)]+)\)/g, (_m, inner) => {
    notSelectors.push(inner.trim());
    return '';
  });

  // Extract attribute checks like [disabled]
  const attrChecks = [];
  rem = rem.replace(/\[([^\]]+)\]/g, (_m, inner) => {
    attrChecks.push(inner.trim());
    return '';
  });

  // Extract #id
  const idMatch = rem.match(/#([a-zA-Z0-9_-]+)/);
  if (idMatch) {
    if (el.id !== idMatch[1]) return false;
    rem = rem.replace(idMatch[0], '');
  }

  // Extract .class tokens
  const classMatches = [...rem.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
  for (const cm of classMatches) {
    if (!el.classList.contains(cm[1])) return false;
  }
  rem = rem.replace(/\.[a-zA-Z0-9_-]+/g, '');

  // Remaining tag name
  const tagPart = rem.trim();
  if (tagPart && tagPart !== '*') {
    if (el.tagName !== tagPart.toUpperCase()) return false;
  }

  for (const attr of attrChecks) {
    const eqIdx = attr.indexOf('=');
    if (eqIdx === -1) {
      const k = attr.toLowerCase();
      if (k === 'disabled') {
        if (!el.disabled) return false;
      } else if (!el._attrs.has(k)) {
        return false;
      }
    } else {
      const k = attr.slice(0, eqIdx).trim().toLowerCase();
      const v = attr.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (String(el.getAttribute(k) || '') !== v) return false;
    }
  }

  for (const ns of notSelectors) {
    if (matchesSimpleSelector(el, ns)) return false;
  }

  return true;
}

function matchesSelectorChain(el, chain) {
  const parts = chain.trim().split(/\s+/);
  if (parts.length === 0) return false;
  if (!matchesSimpleSelector(el, parts[parts.length - 1])) return false;
  let cur = el.parentNode;
  for (let i = parts.length - 2; i >= 0; i--) {
    while (cur && !matchesSimpleSelector(cur, parts[i])) {
      cur = cur.parentNode;
    }
    if (!cur) return false;
    cur = cur.parentNode;
  }
  return true;
}

function matchesSelector(el, selector) {
  const groups = String(selector || '').split(',');
  for (const g of groups) {
    const trimmed = g.trim();
    if (trimmed && matchesSelectorChain(el, trimmed)) return true;
  }
  return false;
}

function createWebGLProxy() {
  const fnCache = new Map();
  const base = {
    VERTEX_SHADER: 0x8B31,
    FRAGMENT_SHADER: 0x8B30,
    COMPILE_STATUS: 0x8B81,
    LINK_STATUS: 0x8B82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88E4,
    TEXTURE_2D: 0x0DE1,
    TEXTURE0: 0x84C0,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    NEAREST: 0x2600,
    LINEAR: 0x2601,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    REPEAT: 0x2901,
    CLAMP_TO_EDGE: 0x812F,
    DEPTH_TEST: 0x0B71,
    CULL_FACE: 0x0B44,
    BACK: 0x0405,
    BLEND: 0x0BE2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    TRIANGLES: 0x0004,
    FLOAT: 0x1406,
    NO_ERROR: 0,
    RENDERER: 0x1F01,
    VENDOR: 0x1F00,
    VERSION: 0x1F02,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getAttachedShaders: () => [{}, {}],
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getError: () => 0,
    isContextLost: () => false,
    getUniformLocation: (_prog, name) => ({ name }),
    getAttribLocation: (_prog, name) => (name === 'aPos' ? 0 : name === 'aNormal' ? 1 : 2),
    createBuffer: () => ({}),
    createProgram: () => ({}),
    createShader: () => ({}),
    createTexture: () => ({}),
    getParameter: (param) => (param === 0x1F01 ? 'Mock WebGL' : 1),
    readPixels: (_x, _y, _w, _h, _fmt, _type, buf) => buf
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol') return undefined;
      if (!fnCache.has(prop)) {
        fnCache.set(prop, () => {});
      }
      return fnCache.get(prop);
    }
  });
}

function create2DProxy() {
  const fnCache = new Map();
  const base = {
    imageSmoothingEnabled: true,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    measureText: (txt) => ({ width: String(txt || '').length * 7 }),
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(1, w * h * 4)) }),
    getImageData: (_x, _y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(1, w * h * 4)) })
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol') return undefined;
      if (!fnCache.has(prop)) {
        fnCache.set(prop, () => {});
      }
      return fnCache.get(prop);
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    }
  });
}

class MockElement {
  constructor(tagName = 'DIV', id = '', ownerDocument = null) {
    this.tagName = String(tagName || 'DIV').toUpperCase();
    this.id = id || '';
    this._ownerDocument = ownerDocument;
    this._classes = new Set();
    this._attrs = new Map();
    this._listeners = new Map();
    this._innerHTML = '';
    this._textContent = '';
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.dataset = {};
    this.value = '';
    this.disabled = false;
    this.checked = false;
    this.width = 0;
    this.height = 0;

    if (this.id) {
      this._attrs.set('id', this.id);
    }

    const self = this;
    this.classList = {
      add(...tokens) {
        for (const t of tokens) {
          for (const part of String(t).split(/\s+/)) {
            if (part) self._classes.add(part);
          }
        }
      },
      remove(...tokens) {
        for (const t of tokens) {
          for (const part of String(t).split(/\s+/)) {
            if (part) self._classes.delete(part);
          }
        }
      },
      toggle(token, force) {
        const cls = String(token || '').trim();
        if (!cls) return false;
        if (force === true) {
          self._classes.add(cls);
          return true;
        }
        if (force === false) {
          self._classes.delete(cls);
          return false;
        }
        if (self._classes.has(cls)) {
          self._classes.delete(cls);
          return false;
        }
        self._classes.add(cls);
        return true;
      },
      contains(token) {
        return self._classes.has(String(token || '').trim());
      }
    };
  }

  get className() {
    return Array.from(this._classes).join(' ');
  }

  set className(val) {
    this._classes.clear();
    for (const part of String(val || '').split(/\s+/)) {
      if (part) this._classes.add(part);
    }
  }

  get textContent() {
    if (this.children.length === 0) return this._textContent;
    let acc = this._textContent;
    for (const ch of this.children) {
      acc += ch.textContent;
    }
    return acc;
  }

  set textContent(val) {
    this.children = [];
    this._innerHTML = '';
    this._textContent = val == null ? '' : String(val);
  }

  get innerText() {
    return this.textContent;
  }

  set innerText(val) {
    this.textContent = val;
  }

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(val) {
    const html = val == null ? '' : String(val);
    this._innerHTML = html;
    this._textContent = '';
    this.children = [];
    if (!html) return;
    this._parseHtmlIntoChildren(html);
  }

  _parseHtmlIntoChildren(html) {
    const stack = [this];
    const tokenRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>|([^<]+)/g;
    let m;
    while ((m = tokenRe.exec(html)) !== null) {
      const parent = stack[stack.length - 1] || this;
      if (m[4] !== undefined) {
        const txt = m[4].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        if (txt) {
          parent._textContent += txt;
        }
        continue;
      }
      const isClose = m[1] === '/';
      const tag = m[2].toUpperCase();
      const rawAttrs = m[3] || '';
      const selfClosing = rawAttrs.trim().endsWith('/') || VOID_TAGS.has(tag);

      if (isClose) {
        for (let i = stack.length - 1; i >= 1; i--) {
          if (stack[i].tagName === tag) {
            stack.length = i;
            break;
          }
        }
        continue;
      }

      const attrs = parseTagAttributes(rawAttrs.replace(/\/$/, ''));
      const child = new MockElement(tag, attrs.id || '', this._ownerDocument);
      for (const [k, v] of Object.entries(attrs)) {
        child.setAttribute(k, v);
      }
      if (attrs.class) child.className = attrs.class;
      if ('disabled' in attrs) child.disabled = true;
      if ('value' in attrs) child.value = attrs.value;
      if (attrs.id && this._ownerDocument) {
        this._ownerDocument._registerElement(child);
      }
      parent.appendChild(child);
      if (!selfClosing) {
        stack.push(child);
      }
    }
  }

  appendChild(child) {
    if (!child) return child;
    child.parentNode = this;
    this.children.push(child);
    if (child.id && this._ownerDocument) {
      this._ownerDocument._registerElement(child);
    }
    return child;
  }

  removeChild(child) {
    const idx = this.children.indexOf(child);
    if (idx !== -1) {
      this.children.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  setAttribute(k, v) {
    const key = String(k).toLowerCase();
    const strVal = String(v);
    this._attrs.set(key, strVal);
    if (key === 'id') {
      this.id = strVal;
      if (this._ownerDocument) this._ownerDocument._registerElement(this);
    } else if (key === 'class') {
      this.className = strVal;
    } else if (key === 'disabled') {
      this.disabled = true;
    } else if (key === 'value') {
      this.value = strVal;
    }
  }

  getAttribute(k) {
    const key = String(k).toLowerCase();
    if (key === 'class') return this.className;
    if (key === 'id') return this.id;
    return this._attrs.has(key) ? this._attrs.get(key) : null;
  }

  removeAttribute(k) {
    const key = String(k).toLowerCase();
    this._attrs.delete(key);
    if (key === 'disabled') this.disabled = false;
  }

  addEventListener(type, fn, opts) {
    if (typeof fn !== 'function') return;
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push({ fn, once: !!(opts && opts.once) });
  }

  removeEventListener(type, fn) {
    const list = this._listeners.get(type);
    if (!list) return;
    this._listeners.set(type, list.filter((entry) => entry.fn !== fn));
  }

  dispatchEvent(evt) {
    const eventObj = evt && typeof evt === 'object'
      ? evt
      : { type: String(evt), target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} };
    if (!eventObj.target) eventObj.target = this;
    eventObj.currentTarget = this;
    const list = this._listeners.get(eventObj.type);
    if (!list || list.length === 0) return true;
    const snapshot = list.slice();
    for (const entry of snapshot) {
      if (entry.once) {
        this.removeEventListener(eventObj.type, entry.fn);
      }
      entry.fn.call(this, eventObj);
    }
    return true;
  }

  click() {
    if (this.disabled) return;
    this.dispatchEvent({
      type: 'click',
      button: 0,
      target: this,
      currentTarget: this,
      preventDefault() {},
      stopPropagation() {}
    });
  }

  focus() {}
  blur() {}
  select() {}

  getBoundingClientRect() {
    const w = this.width || 1280;
    const h = this.height || 720;
    return { left: 0, top: 0, right: w, bottom: h, width: w, height: h };
  }

  getContext(kind) {
    if (kind === 'webgl' || kind === 'webgl2' || kind === 'experimental-webgl') {
      if (!this._glCtx) this._glCtx = createWebGLProxy();
      return this._glCtx;
    }
    if (kind === '2d') {
      if (!this._2dCtx) this._2dCtx = create2DProxy();
      return this._2dCtx;
    }
    return null;
  }

  querySelectorAll(selector) {
    const results = [];
    const visit = (node) => {
      for (const ch of node.children) {
        if (matchesSelector(ch, selector)) results.push(ch);
        visit(ch);
      }
    };
    visit(this);
    return results;
  }

  querySelector(selector) {
    const visit = (node) => {
      for (const ch of node.children) {
        if (matchesSelector(ch, selector)) return ch;
        const nested = visit(ch);
        if (nested) return nested;
      }
      return null;
    };
    const found = visit(this);
    if (found) return found;
    // Defensive fallback if raw innerHTML contains <button> without standard close tag
    if (String(selector).trim().toLowerCase() === 'button' && /<button\b/i.test(this._innerHTML)) {
      const btn = new MockElement('BUTTON', '', this._ownerDocument);
      this.appendChild(btn);
      return btn;
    }
    return null;
  }
}

class MockDocument {
  constructor() {
    this.elements = new Map();
    this.body = new MockElement('BODY', 'body', this);
    this.documentElement = new MockElement('HTML', '', this);
    this._listeners = new Map();

    // Pre-seed required canvases with realistic viewport sizes
    const glCanvas = this.createElement('canvas');
    glCanvas.id = 'gl-canvas';
    glCanvas.width = 1280;
    glCanvas.height = 720;
    this._registerElement(glCanvas);

    const fxCanvas = this.createElement('canvas');
    fxCanvas.id = 'fx-canvas';
    fxCanvas.width = 1280;
    fxCanvas.height = 720;
    this._registerElement(fxCanvas);

    const minimapCanvas = this.createElement('canvas');
    minimapCanvas.id = 'minimap-canvas';
    minimapCanvas.width = 168;
    minimapCanvas.height = 108;
    this._registerElement(minimapCanvas);
  }

  _registerElement(el) {
    if (el && el.id) {
      this.elements.set(el.id, el);
    }
  }

  createElement(tag) {
    return new MockElement(String(tag || 'DIV').toUpperCase(), '', this);
  }

  getElementById(id) {
    const key = String(id || '');
    if (this.elements.has(key)) return this.elements.get(key);
    const el = new MockElement('DIV', key, this);
    this.elements.set(key, el);
    this.body.appendChild(el);
    return el;
  }

  querySelector(selector) {
    const s = String(selector || '').trim();
    if (s.startsWith('#') && !/[\s.,:\[]/.test(s.slice(1))) {
      return this.getElementById(s.slice(1));
    }
    for (const el of this.elements.values()) {
      if (matchesSelector(el, s)) return el;
    }
    return this.body.querySelector(s);
  }

  querySelectorAll(selector) {
    const seen = new Set();
    const out = [];
    for (const el of this.elements.values()) {
      if (matchesSelector(el, selector) && !seen.has(el)) {
        seen.add(el);
        out.push(el);
      }
      for (const desc of el.querySelectorAll(selector)) {
        if (!seen.has(desc)) {
          seen.add(desc);
          out.push(desc);
        }
      }
    }
    return out;
  }

  addEventListener(type, fn, opts) {
    if (typeof fn !== 'function') return;
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push({ fn, once: !!(opts && opts.once) });
  }

  removeEventListener(type, fn) {
    const list = this._listeners.get(type);
    if (!list) return;
    this._listeners.set(type, list.filter((entry) => entry.fn !== fn));
  }
}

function createSeededRandom(seed) {
  let s = (Number(seed) >>> 0) || 1;
  return function mulberry32() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedStorageMap(map, seedObj) {
  if (!seedObj) return;
  if (seedObj instanceof Map) {
    for (const [k, v] of seedObj.entries()) {
      map.set(String(k), typeof v === 'string' ? v : JSON.stringify(v));
    }
    return;
  }
  for (const [k, v] of Object.entries(seedObj)) {
    if (v === null || v === undefined) {
      map.delete(String(k));
    } else {
      map.set(String(k), typeof v === 'string' ? v : JSON.stringify(v));
    }
  }
}

function createVmHarness(options = {}) {
  const rootDir = options.rootDir || DEFAULT_ROOT_DIR;
  const storageMap = options.storageMap instanceof Map ? options.storageMap : new Map();
  if (options.localStorageSeed) {
    seedStorageMap(storageMap, options.localStorageSeed);
  }
  const hub = options.networkHub || new MockNetworkHub({ autoFlush: false });
  const peerClass = options.peerClass || hub.createPeerClass();

  let state = null;

  function buildContext(opts = {}) {
    let nowMs = typeof opts.initialNowMs === 'number' ? opts.initialNowMs : 1000;
    let rafSeq = 0;
    let rafQueue = [];
    const activeTimeouts = new Set();
    const activeIntervals = new Set();
    const windowListeners = new Map();
    const alerts = [];
    const mockDocument = new MockDocument();

    const localStorageShim = {
      getItem(k) {
        const key = String(k);
        return storageMap.has(key) ? storageMap.get(key) : null;
      },
      setItem(k, v) {
        storageMap.set(String(k), String(v));
      },
      removeItem(k) {
        storageMap.delete(String(k));
      },
      clear() {
        storageMap.clear();
      },
      key(idx) {
        const keys = Array.from(storageMap.keys());
        return idx >= 0 && idx < keys.length ? keys[idx] : null;
      },
      get length() {
        return storageMap.size;
      }
    };

    class MockAudioContext {
      constructor() {
        this.state = 'running';
        this.sampleRate = 44100;
        this.destination = {};
      }
      get currentTime() {
        return nowMs / 1000;
      }
      resume() {
        this.state = 'running';
        return Promise.resolve();
      }
      close() {
        this.state = 'closed';
        return Promise.resolve();
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: {
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
            linearRampToValueAtTime() {}
          },
          connect() {},
          start() {},
          stop() {}
        };
      }
      createGain() {
        return {
          gain: {
            value: 1,
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
            linearRampToValueAtTime() {}
          },
          connect() {}
        };
      }
      createBiquadFilter() {
        return {
          type: 'lowpass',
          frequency: { setValueAtTime() {} },
          Q: { value: 1 },
          connect() {}
        };
      }
      createBuffer(channels, length, sampleRate) {
        const ch = Math.max(1, channels || 1);
        const len = Math.max(1, length || 1);
        const data = new Float32Array(len);
        return {
          numberOfChannels: ch,
          length: len,
          sampleRate: sampleRate || 44100,
          getChannelData: () => data
        };
      }
      createBufferSource() {
        return {
          buffer: null,
          connect() {},
          start() {},
          stop() {}
        };
      }
    }

    const vmMath = {};
    for (const key of Object.getOwnPropertyNames(Math)) {
      vmMath[key] = Math[key];
    }
    if (opts.seed !== undefined && opts.seed !== null) {
      vmMath.random = createSeededRandom(opts.seed);
    }

    const windowObj = {
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 1,
      location: { href: 'http://localhost:8080/', origin: 'http://localhost:8080', protocol: 'http:' },
      document: mockDocument,
      localStorage: localStorageShim,
      performance: {
        now: () => nowMs
      },
      navigator: {
        userAgent: 'MockNodeVM',
        clipboard: {
          writeText: () => Promise.resolve()
        }
      },
      AudioContext: MockAudioContext,
      webkitAudioContext: MockAudioContext,
      Peer: peerClass,
      alert(msg) {
        alerts.push(String(msg));
      },
      confirm() {
        return true;
      },
      prompt(_msg, defVal) {
        return defVal || '';
      },
      addEventListener(type, fn, listenerOpts) {
        if (typeof fn !== 'function') return;
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push({ fn, once: !!(listenerOpts && listenerOpts.once) });
      },
      removeEventListener(type, fn) {
        const list = windowListeners.get(type);
        if (!list) return;
        windowListeners.set(type, list.filter((e) => e.fn !== fn));
      },
      dispatchEvent(evt) {
        const eventObj = evt && typeof evt === 'object' ? evt : { type: String(evt), preventDefault() {} };
        const list = windowListeners.get(eventObj.type);
        if (!list) return true;
        for (const entry of list.slice()) {
          if (entry.once) windowObj.removeEventListener(eventObj.type, entry.fn);
          entry.fn.call(windowObj, eventObj);
        }
        return true;
      },
      requestAnimationFrame(cb) {
        const id = ++rafSeq;
        rafQueue.push({ id, cb });
        return id;
      },
      cancelAnimationFrame(id) {
        rafQueue = rafQueue.filter((item) => item.id !== id);
      },
      setTimeout(fn, delay, ...args) {
        const id = setTimeout(() => {
          activeTimeouts.delete(id);
          if (typeof fn === 'function') fn(...args);
        }, delay);
        activeTimeouts.add(id);
        return id;
      },
      clearTimeout(id) {
        activeTimeouts.delete(id);
        clearTimeout(id);
      },
      setInterval(fn, delay, ...args) {
        const id = setInterval(() => {
          if (typeof fn === 'function') fn(...args);
        }, delay);
        activeIntervals.add(id);
        return id;
      },
      clearInterval(id) {
        activeIntervals.delete(id);
        clearInterval(id);
      }
    };

    const sandbox = {
      window: windowObj,
      self: windowObj,
      document: mockDocument,
      localStorage: localStorageShim,
      performance: windowObj.performance,
      navigator: windowObj.navigator,
      AudioContext: MockAudioContext,
      webkitAudioContext: MockAudioContext,
      Peer: peerClass,
      alert: windowObj.alert,
      confirm: windowObj.confirm,
      prompt: windowObj.prompt,
      requestAnimationFrame: windowObj.requestAnimationFrame,
      cancelAnimationFrame: windowObj.cancelAnimationFrame,
      setTimeout: windowObj.setTimeout,
      clearTimeout: windowObj.clearTimeout,
      setInterval: windowObj.setInterval,
      clearInterval: windowObj.clearInterval,
      addEventListener: windowObj.addEventListener,
      removeEventListener: windowObj.removeEventListener,
      Math: vmMath,
      Float32Array,
      Uint8Array,
      Uint8ClampedArray,
      Int32Array,
      Array,
      Object,
      Map,
      Set,
      Promise,
      Date,
      JSON,
      Number,
      String,
      Boolean,
      RegExp,
      Error,
      TypeError,
      RangeError,
      console: opts.console || console
    };
    windowObj.window = windowObj;
    windowObj.self = windowObj;
    sandbox.globalThis = windowObj;

    const context = vm.createContext(sandbox);

    for (const relPath of GAME_SCRIPTS) {
      const absPath = path.join(rootDir, relPath);
      const code = fs.readFileSync(absPath, 'utf8');
      vm.runInContext(code, context, { filename: absPath });
    }

    return {
      context,
      window: windowObj,
      document: mockDocument,
      localStorage: localStorageShim,
      vmMath,
      alerts,
      windowListeners,
      getNowMs: () => nowMs,
      setNowMs: (v) => { nowMs = v; },
      advanceNowMs: (delta) => { nowMs += delta; },
      drainRaf: () => {
        const batch = rafQueue;
        rafQueue = [];
        for (const item of batch) {
          item.cb(nowMs);
        }
        return batch.length;
      },
      clearAllTimers: () => {
        try {
          if (windowObj.BTW && windowObj.BTW.Audio && typeof windowObj.BTW.Audio.stopMusic === 'function') {
            windowObj.BTW.Audio.stopMusic();
          }
        } catch (_) {}
        try {
          if (windowObj.BTW && windowObj.BTW.Game && windowObj.BTW.Game.net && typeof windowObj.BTW.Game.net.cleanup === 'function') {
            windowObj.BTW.Game.net.cleanup();
          }
        } catch (_) {}
        for (const id of activeTimeouts) clearTimeout(id);
        for (const id of activeIntervals) clearInterval(id);
        activeTimeouts.clear();
        activeIntervals.clear();
        rafQueue = [];
      }
    };
  }

  state = buildContext(options);
  let booted = false;
  let disposed = false;

  const harness = {
    storageMap,
    networkHub: hub,
    get context() { return state.context; },
    get window() { return state.window; },
    get document() { return state.document; },
    get localStorage() { return state.localStorage; },
    get alerts() { return state.alerts; },
    get BTW() { return state.window.BTW; },
    get Data() { return state.window.BTW && state.window.BTW.Data; },
    get Game() { return state.window.BTW && state.window.BTW.Game; },
    get WorldSim() { return state.window.BTW && state.window.BTW.WorldSim; },
    get Renderer3D() { return state.window.BTW && state.window.BTW.Renderer3D; },
    get NetplayManager() { return state.window.BTW && state.window.BTW.NetplayManager; },
    get Audio() { return state.window.BTW && state.window.BTW.Audio; },
    get sim() { return state.window.BTW && state.window.BTW.Game && state.window.BTW.Game.sim; },
    get net() { return state.window.BTW && state.window.BTW.Game && state.window.BTW.Game.net; },
    get nowMs() { return state.getNowMs(); },

    setSeed(seed) {
      if (seed === null || seed === undefined) {
        state.vmMath.random = Math.random;
      } else {
        state.vmMath.random = createSeededRandom(seed);
      }
    },

    boot() {
      if (booted) return harness;
      booted = true;
      state.window.dispatchEvent({ type: 'DOMContentLoaded', target: state.document, preventDefault() {} });
      return harness;
    },

    reload(reloadOpts = {}) {
      if (state) {
        state.clearAllTimers();
      }
      if (reloadOpts.localStorageSeed) {
        seedStorageMap(storageMap, reloadOpts.localStorageSeed);
      }
      booted = false;
      disposed = false;
      state = buildContext({
        ...options,
        ...reloadOpts
      });
      if (reloadOpts.autoBoot !== false) {
        harness.boot();
      }
      return harness;
    },

    stepFrame(dtSec = 1 / 60) {
      state.advanceNowMs(dtSec * 1000);
      return state.drainRaf();
    },

    stepSim(totalSec, dt = 1 / 60, inputOrFn = null) {
      const sim = harness.sim;
      if (!sim) throw new Error('WorldSim is not initialized; call boot() first');
      const net = harness.net;
      let remaining = Math.max(0, Number(totalSec) || 0);
      let stepIdx = 0;
      let elapsed = 0;
      const defaultInput = {
        moveX: 0,
        moveZ: 0,
        aimWorldX: sim.player ? sim.player.x + 5 : 5,
        aimWorldZ: sim.player ? sim.player.z : 0,
        aimActive: false,
        firing: false,
        fireJustPressed: false
      };

      while (remaining > 1e-9) {
        const stepDt = Math.min(dt, remaining);
        state.advanceNowMs(stepDt * 1000);
        let input;
        if (typeof inputOrFn === 'function') {
          input = Object.assign({}, defaultInput, inputOrFn(elapsed, stepIdx, sim) || {});
        } else if (inputOrFn && typeof inputOrFn === 'object') {
          input = Object.assign({}, defaultInput, inputOrFn);
        } else {
          input = Object.assign({}, defaultInput);
        }
        sim.update(stepDt, input);
        if (net && (net.inParty || net.connected) && typeof net.update === 'function') {
          net.update(stepDt);
        }
        remaining -= stepDt;
        elapsed += stepDt;
        stepIdx++;
      }
      return stepIdx;
    },

    equipTank(tankDefOrId, equipOpts = {}) {
      const G = harness.Game;
      const Data = harness.Data;
      if (!G || !Data) throw new Error('Game not booted');
      const id = typeof tankDefOrId === 'string'
        ? tankDefOrId
        : (tankDefOrId && tankDefOrId.id) || Data.TANKS[0].id;
      if (!G.saveData.unlockedTanks.includes(id)) {
        G.saveData.unlockedTanks.push(id);
      }
      G.saveData.selectedTank = id;
      G.previewTankId = id;
      if (equipOpts.upgrades) {
        G.saveData.upgrades[id] = Object.assign(
          { hp: 0, damage: 0, fireRate: 0, speed: 0 },
          G.saveData.upgrades[id] || {},
          equipOpts.upgrades
        );
      }
      if (typeof equipOpts.coins === 'number') {
        G.saveData.coins = equipOpts.coins;
      }
      G.save();
      G.renderHangarUI();
      return G.getTankDef(id);
    },

    spawnTestArena(arenaOpts = {}) {
      const G = harness.Game;
      const sim = harness.sim;
      if (!G || !sim) throw new Error('Game not booted');

      if (arenaOpts.tank) {
        harness.equipTank(arenaOpts.tank);
      }

      const cols = arenaOpts.cols || 21;
      const rows = arenaOpts.rows || 15;
      const biome = arenaOpts.biome || 'city';
      const grid = [];
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) {
          if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
            row.push('#');
          } else {
            row.push('.');
          }
        }
        grid.push(row);
      }

      const typeMap = {
        steel: '#',
        brick: '=',
        crate: 'C',
        barrel: 'X',
        water: '~',
        gate: 'G',
        key: 'K',
        mine: 'M',
        empty: '.'
      };

      if (Array.isArray(arenaOpts.walls)) {
        for (const w of arenaOpts.walls) {
          const r = w.r !== undefined ? w.r : Math.floor(w.z);
          const c = w.c !== undefined ? w.c : Math.floor(w.x);
          if (r > 0 && r < rows - 1 && c > 0 && c < cols - 1) {
            const ch = typeMap[w.type] || (typeof w.type === 'string' && w.type.length === 1 ? w.type : '#');
            grid[r][c] = ch;
          }
        }
      }

      let pr = Math.floor(rows / 2);
      let pc = 3;
      if (arenaOpts.playerPos) {
        if (arenaOpts.playerPos.r !== undefined) pr = arenaOpts.playerPos.r;
        else if (arenaOpts.playerPos.z !== undefined) pr = Math.floor(arenaOpts.playerPos.z);
        if (arenaOpts.playerPos.c !== undefined) pc = arenaOpts.playerPos.c;
        else if (arenaOpts.playerPos.x !== undefined) pc = Math.floor(arenaOpts.playerPos.x);
      }
      grid[pr][pc] = 'P';

      const mapLines = grid.map((row) => row.join(''));
      G.currentLevel = {
        id: arenaOpts.levelId || 99,
        name: arenaOpts.name || 'Test Arena',
        biome,
        map: mapLines
      };
      G.state = 'playing';
      sim.loadMap(
        mapLines,
        biome,
        !!arenaOpts.isSurvival,
        !!arenaOpts.isDuel,
        !!arenaOpts.isCoop,
        arenaOpts.mapDef || null,
        arenaOpts.partyData || null
      );

      if (arenaOpts.playerPos && arenaOpts.playerPos.x !== undefined && arenaOpts.playerPos.z !== undefined && sim.player) {
        sim.player.x = arenaOpts.playerPos.x;
        sim.player.z = arenaOpts.playerPos.z;
      }

      if (Array.isArray(arenaOpts.enemies)) {
        const enemyEntries = Object.entries(harness.Data.ENEMIES || {});
        for (const en of arenaOpts.enemies) {
          let code = en.code || en.type || '1';
          if (!harness.Data.ENEMIES[code]) {
            const byType = enemyEntries.find(([, v]) => v && v.type === code);
            code = byType ? byType[0] : '1';
          }
          const ex = en.x !== undefined ? en.x : ((en.c !== undefined ? en.c : cols - 4) + 0.5);
          const ez = en.z !== undefined ? en.z : ((en.r !== undefined ? en.r : pr) + 0.5);
          const spawned = sim.spawnEnemy(code, ex, ez, en.scaleMult || 1.0);
          if (spawned && typeof en.hp === 'number') {
            spawned.hp = en.hp;
            spawned.maxHp = Math.max(spawned.maxHp, en.hp);
          }
          if (spawned && en.stationary !== undefined) {
            spawned.isStationary = !!en.stationary;
          }
        }
      }

      return sim;
    },

    getNewTanks() {
      const Data = harness.Data;
      return Data && Array.isArray(Data.TANKS) ? Data.TANKS.slice(4, 9) : [];
    },

    captureTankGeometry(tankDefOrId, geomOpts = {}) {
      const R = harness.Renderer3D;
      const Data = harness.Data;
      if (!R || !Data) throw new Error('Renderer3D/Data not initialized');
      const def = typeof tankDefOrId === 'string'
        ? Data.TANKS.find((t) => t.id === tankDefOrId)
        : tankDefOrId;
      if (!def) throw new Error(`Unknown tank definition: ${tankDefOrId}`);

      const captured = { boxes: [], parts: [], quads: [] };
      const origDrawBox = R.drawBox;
      const origDrawPart = R.drawPart;
      const origDrawQuad = R.drawQuad;

      R.drawBox = function wrappedDrawBox(wx, wy, wz, sx, sy, sz, angle, texName, colorHex, alpha, emissive) {
        captured.boxes.push({ wx, wy, wz, sx, sy, sz, angle, texName, colorHex, alpha, emissive });
        return origDrawBox.apply(this, arguments);
      };
      R.drawPart = function wrappedDrawPart(px, py, pz, angle, ox, oy, oz, sx, sy, sz, texName, colorHex, emissive, alpha) {
        captured.parts.push({ px, py, pz, angle, ox, oy, oz, sx, sy, sz, texName, colorHex, emissive, alpha });
        return origDrawPart.apply(this, arguments);
      };
      R.drawQuad = function wrappedDrawQuad(wx, wy, wz, sx, sz, angle, texName, colorHex, alpha, emissive, uvs) {
        captured.quads.push({ wx, wy, wz, sx, sz, angle, texName, colorHex, alpha, emissive, uvs });
        return origDrawQuad.apply(this, arguments);
      };

      try {
        R.drawTank({
          ...def,
          x: 0,
          z: 0,
          bodyAngle: geomOpts.bodyAngle !== undefined ? geomOpts.bodyAngle : 0,
          turretAngle: geomOpts.turretAngle !== undefined ? geomOpts.turretAngle : 0,
          recoil: geomOpts.recoil !== undefined ? geomOpts.recoil : 0,
          trackScroll: geomOpts.trackScroll !== undefined ? geomOpts.trackScroll : 0,
          scale: geomOpts.scale !== undefined ? geomOpts.scale : 1.0,
          flash: geomOpts.flash !== undefined ? geomOpts.flash : 0,
          shield: geomOpts.shield !== undefined ? geomOpts.shield : 0,
          isStationary: !!geomOpts.isStationary
        });
      } finally {
        R.drawBox = origDrawBox;
        R.drawPart = origDrawPart;
        R.drawQuad = origDrawQuad;
      }

      return captured;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (state) {
        state.clearAllTimers();
      }
    }
  };

  if (options.autoBoot !== false) {
    harness.boot();
  }

  return harness;
}

module.exports = {
  GAME_SCRIPTS,
  MockElement,
  MockDocument,
  createSeededRandom,
  createVmHarness
};
