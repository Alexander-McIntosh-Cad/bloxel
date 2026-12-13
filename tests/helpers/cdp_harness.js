'use strict';

const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');

const KEY_CODES = {
  KeyW: { code: 'KeyW', key: 'w', keyCode: 87 },
  w: { code: 'KeyW', key: 'w', keyCode: 87 },
  KeyA: { code: 'KeyA', key: 'a', keyCode: 65 },
  a: { code: 'KeyA', key: 'a', keyCode: 65 },
  KeyS: { code: 'KeyS', key: 's', keyCode: 83 },
  s: { code: 'KeyS', key: 's', keyCode: 83 },
  KeyD: { code: 'KeyD', key: 'd', keyCode: 68 },
  d: { code: 'KeyD', key: 'd', keyCode: 68 },
  ArrowUp: { code: 'ArrowUp', key: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', key: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { code: 'ArrowLeft', key: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', key: 'ArrowRight', keyCode: 39 },
  Space: { code: 'Space', key: ' ', keyCode: 32 },
  ' ': { code: 'Space', key: ' ', keyCode: 32 },
  KeyQ: { code: 'KeyQ', key: 'q', keyCode: 81 },
  q: { code: 'KeyQ', key: 'q', keyCode: 81 },
  KeyE: { code: 'KeyE', key: 'e', keyCode: 69 },
  e: { code: 'KeyE', key: 'e', keyCode: 69 },
  KeyR: { code: 'KeyR', key: 'r', keyCode: 82 },
  r: { code: 'KeyR', key: 'r', keyCode: 82 },
  KeyP: { code: 'KeyP', key: 'p', keyCode: 80 },
  p: { code: 'KeyP', key: 'p', keyCode: 80 },
  Escape: { code: 'Escape', key: 'Escape', keyCode: 27 }
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findChromePath(overridePath) {
  const candidates = [
    overridePath,
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);

  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) {}
  }
  throw new Error('Could not locate Chrome/Edge binary. Set CHROME_PATH or pass chromePath.');
}

function getEphemeralPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function fetchJson(url, timeoutMs = 1500) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function formatRemoteObject(arg) {
  if (!arg) return '';
  if (arg.value !== undefined) return String(arg.value);
  if (arg.description) return String(arg.description);
  if (arg.type) return `[${arg.type}]`;
  return '';
}

function buildBroadcastChannelPeerMockSource() {
  return `
    (function installBroadcastChannelPeerMock() {
      if (window.__btwBroadcastChannelPeerInstalled) return;
      window.__btwBroadcastChannelPeerInstalled = true;

      class BCDataConnection {
        constructor(peer, remotePeerId, connId) {
          this._peer = peer;
          this.peer = remotePeerId;
          this._connId = connId;
          this.open = false;
          this.reliable = true;
          this._closed = false;
          this._listeners = new Map();
        }
        on(ev, fn) {
          if (!this._listeners.has(ev)) this._listeners.set(ev, []);
          this._listeners.get(ev).push(fn);
          return this;
        }
        _emit(ev, ...args) {
          const list = this._listeners.get(ev);
          if (!list) return;
          for (const fn of list.slice()) fn(...args);
        }
        send(payload) {
          if (!this.open || this._closed) return;
          const cloned = payload === undefined ? undefined : JSON.parse(JSON.stringify(payload));
          this._peer._bc.postMessage({
            kind: 'data',
            fromPeerId: this._peer.id,
            toPeerId: this.peer,
            connId: this._connId,
            payload: cloned
          });
        }
        close() {
          if (this._closed) return;
          this._closed = true;
          const wasOpen = this.open;
          this.open = false;
          try {
            this._peer._bc.postMessage({
              kind: 'close',
              fromPeerId: this._peer.id,
              toPeerId: this.peer,
              connId: this._connId
            });
          } catch (_) {}
          if (wasOpen) this._emit('close');
        }
      }

      class BCPeer {
        constructor(idOrOpts, maybeOpts) {
          if (typeof idOrOpts === 'string') {
            this.id = idOrOpts;
            this.options = maybeOpts || {};
          } else {
            this.options = idOrOpts || {};
            this.id = this.options.id || ('cdp_guest_' + Math.random().toString(36).slice(2, 9));
          }
          this.open = false;
          this.destroyed = false;
          this._listeners = new Map();
          this._conns = new Map();
          this._bc = new BroadcastChannel('btw_cdp_peerjs');
          this._bc.onmessage = (evt) => this._onMessage(evt.data);

          setTimeout(() => {
            if (this.destroyed) return;
            this.open = true;
            this._emit('open', this.id);
          }, 10);
        }
        on(ev, fn) {
          if (!this._listeners.has(ev)) this._listeners.set(ev, []);
          this._listeners.get(ev).push(fn);
          return this;
        }
        _emit(ev, ...args) {
          const list = this._listeners.get(ev);
          if (!list) return;
          for (const fn of list.slice()) fn(...args);
        }
        _onMessage(msg) {
          if (!msg || this.destroyed || msg.toPeerId !== this.id) return;
          if (msg.kind === 'connect_req') {
            const conn = new BCDataConnection(this, msg.fromPeerId, msg.connId);
            this._conns.set(msg.connId, conn);
            this._emit('connection', conn);
            setTimeout(() => {
              if (this.destroyed || conn._closed) return;
              conn.open = true;
              conn._emit('open');
              this._bc.postMessage({
                kind: 'connect_ack',
                fromPeerId: this.id,
                toPeerId: msg.fromPeerId,
                connId: msg.connId
              });
            }, 10);
          } else if (msg.kind === 'connect_ack') {
            const conn = this._conns.get(msg.connId);
            if (conn && !conn._closed && !conn.open) {
              conn.open = true;
              conn._emit('open');
            }
          } else if (msg.kind === 'data') {
            const conn = this._conns.get(msg.connId);
            if (conn && conn.open && !conn._closed) {
              conn._emit('data', msg.payload);
            }
          } else if (msg.kind === 'close') {
            const conn = this._conns.get(msg.connId);
            if (conn && !conn._closed) {
              conn._closed = true;
              const wasOpen = conn.open;
              conn.open = false;
              if (wasOpen) conn._emit('close');
            }
          }
        }
        connect(targetPeerId, _opts) {
          const connId = 'c_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now();
          const conn = new BCDataConnection(this, targetPeerId, connId);
          this._conns.set(connId, conn);
          this._bc.postMessage({
            kind: 'connect_req',
            fromPeerId: this.id,
            toPeerId: targetPeerId,
            connId
          });
          return conn;
        }
        destroy() {
          if (this.destroyed) return;
          this.destroyed = true;
          this.open = false;
          for (const conn of this._conns.values()) {
            conn.close();
          }
          this._conns.clear();
          try { this._bc.close(); } catch (_) {}
        }
      }

      window.Peer = BCPeer;
    })();
  `;
}

class CdpSession {
  constructor({ wsUrl, targetId, debugPort, proc = null, userDataDir = null, isRootSession = false }) {
    if (typeof WebSocket !== 'function') {
      throw new Error('WebSocket global is required. Run Node with --experimental-websocket');
    }
    this.wsUrl = wsUrl;
    this.targetId = targetId || null;
    this.debugPort = debugPort;
    this._proc = proc;
    this._userDataDir = userDataDir;
    this._isRootSession = isRootSession;
    this._childTabs = [];
    this._ws = null;
    this._nextId = 1;
    this._pending = new Map();
    this._eventListeners = new Map();
    this._closed = false;

    this._consoleMessages = [];
    this._consoleErrors = [];
    this._exceptions = [];
    this._logErrors = [];
    this._dialogs = [];
  }

  async _connect() {
    this._ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onErr = (err) => {
        cleanup();
        reject(new Error(`CDP WebSocket connection failed: ${err && err.message ? err.message : String(err)}`));
      };
      const cleanup = () => {
        this._ws.removeEventListener('open', onOpen);
        this._ws.removeEventListener('error', onErr);
      };
      this._ws.addEventListener('open', onOpen);
      this._ws.addEventListener('error', onErr);
    });

    this._ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
      } catch (_) {
        return;
      }
      if (msg.id !== undefined) {
        const entry = this._pending.get(msg.id);
        if (entry) {
          this._pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) {
            entry.reject(new Error(`CDP ${entry.method} error (${msg.error.code}): ${msg.error.message}`));
          } else {
            entry.resolve(msg.result || {});
          }
        }
        return;
      }
      if (msg.method) {
        this._handleCdpEvent(msg.method, msg.params || {});
      }
    });

    this._ws.addEventListener('close', () => {
      for (const [id, entry] of this._pending.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new Error(`CDP WebSocket closed while awaiting ${entry.method}`));
        this._pending.delete(id);
      }
    });

    await this.send('Runtime.enable');
    await this.send('Page.enable');
    await this.send('Log.enable');
  }

  _handleCdpEvent(method, params) {
    if (method === 'Runtime.consoleAPICalled') {
      const text = (params.args || []).map(formatRemoteObject).join(' ');
      const record = { type: params.type, text, timestamp: params.timestamp };
      this._consoleMessages.push(record);
      if (params.type === 'error') {
        this._consoleErrors.push(record);
      }
    } else if (method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails || {};
      const exText = details.exception && details.exception.description
        ? details.exception.description
        : (details.text || 'Uncaught exception');
      this._exceptions.push({
        text: exText,
        lineNumber: details.lineNumber,
        columnNumber: details.columnNumber,
        url: details.url
      });
    } else if (method === 'Log.entryAdded') {
      const entry = params.entry || {};
      if (entry.level === 'error') {
        this._logErrors.push({
          source: entry.source,
          level: entry.level,
          text: entry.text,
          url: entry.url
        });
      }
    } else if (method === 'Page.javascriptDialogOpening') {
      this._dialogs.push({
        type: params.type,
        message: params.message,
        url: params.url
      });
      this.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
    }

    const listeners = this._eventListeners.get(method);
    if (listeners && listeners.length > 0) {
      for (const fn of listeners.slice()) {
        try {
          fn(params);
        } catch (_) {}
      }
    }
  }

  onEvent(eventName, handler) {
    if (typeof handler !== 'function') return () => {};
    if (!this._eventListeners.has(eventName)) {
      this._eventListeners.set(eventName, []);
    }
    this._eventListeners.get(eventName).push(handler);
    return () => {
      const list = this._eventListeners.get(eventName);
      if (!list) return;
      const idx = list.indexOf(handler);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  send(method, params = {}, timeoutMs = 10000) {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP WebSocket is not open (cannot send ${method})`));
    }
    const id = this._nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this._pending.has(id)) {
          this._pending.delete(id);
          reject(new Error(`CDP command timed out after ${timeoutMs}ms: ${method}`));
        }
      }, timeoutMs);
      this._pending.set(id, { method, resolve, reject, timer });
      this._ws.send(JSON.stringify({ id, method, params }));
    });
  }

  _waitForLoadEvent(timeoutMs) {
    return new Promise((resolve, reject) => {
      let done = false;
      let off = () => {};
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        off();
        reject(new Error(`Timed out waiting for Page.loadEventFired (${timeoutMs}ms)`));
      }, timeoutMs);
      off = this.onEvent('Page.loadEventFired', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        off();
        resolve();
      });
    });
  }

  async navigate(url, { timeoutMs = 15000, settleMs = 250 } = {}) {
    const loadPromise = this._waitForLoadEvent(timeoutMs);
    await this.send('Page.navigate', { url }, timeoutMs);
    await loadPromise;
    if (settleMs > 0) await sleep(settleMs);
  }

  async reload({ ignoreCache = false, timeoutMs = 15000, settleMs = 250 } = {}) {
    const loadPromise = this._waitForLoadEvent(timeoutMs);
    await this.send('Page.reload', { ignoreCache }, timeoutMs);
    await loadPromise;
    if (settleMs > 0) await sleep(settleMs);
  }

  async evaluate(exprOrFn, ...args) {
    let expression;
    if (typeof exprOrFn === 'function') {
      const serializedArgs = args.map((a) => JSON.stringify(a)).join(', ');
      expression = `(${exprOrFn.toString()})(${serializedArgs})`;
    } else {
      expression = String(exprOrFn);
    }
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      const ex = res.exceptionDetails.exception;
      const msg = (ex && ex.description) || res.exceptionDetails.text || 'Evaluation threw an error';
      throw new Error(`Browser evaluate failed: ${msg}`);
    }
    return res.result ? res.result.value : undefined;
  }

  async waitFor(exprOrFn, { timeoutMs = 10000, intervalMs = 100 } = {}) {
    const deadline = Date.now() + timeoutMs;
    let lastErr = null;
    while (Date.now() < deadline) {
      try {
        const val = await this.evaluate(exprOrFn);
        if (val) return val;
        lastErr = null;
      } catch (err) {
        lastErr = err;
      }
      await sleep(intervalMs);
    }
    throw new Error(
      `waitFor timed out after ${timeoutMs}ms` + (lastErr ? `: ${lastErr.message}` : '')
    );
  }

  async mouseMove(x, y) {
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: Math.round(x),
      y: Math.round(y),
      button: 'none'
    });
  }

  async mouseDown(x, y, button = 'left') {
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: Math.round(x),
      y: Math.round(y),
      button,
      clickCount: 1
    });
  }

  async mouseUp(x, y, button = 'left') {
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: Math.round(x),
      y: Math.round(y),
      button,
      clickCount: 1
    });
  }

  async clickAt(x, y, button = 'left') {
    await this.mouseMove(x, y);
    await this.mouseDown(x, y, button);
    await this.mouseUp(x, y, button);
  }

  async clickSelector(selector, button = 'left') {
    const rect = await this.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { found: false, reason: 'missing' };
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        return { found: true, visible: false, width: r.width, height: r.height };
      }
      return {
        found: true,
        visible: true,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2
      };
    }, selector);

    if (!rect || !rect.found) {
      throw new Error(`clickSelector: element not found for "${selector}"`);
    }
    if (!rect.visible) {
      throw new Error(`clickSelector: element "${selector}" has zero size (${rect.width}x${rect.height})`);
    }
    await this.clickAt(rect.x, rect.y, button);
  }

  _resolveKey(codeOrKey) {
    if (KEY_CODES[codeOrKey]) return KEY_CODES[codeOrKey];
    const str = String(codeOrKey || '');
    if (str.length === 1) {
      const upper = str.toUpperCase();
      return { code: 'Key' + upper, key: str, keyCode: upper.charCodeAt(0) };
    }
    return { code: str, key: str, keyCode: 0 };
  }

  async keyDown(codeOrKey) {
    const k = this._resolveKey(codeOrKey);
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      code: k.code,
      key: k.key,
      windowsVirtualKeyCode: k.keyCode,
      nativeVirtualKeyCode: k.keyCode
    });
  }

  async keyUp(codeOrKey) {
    const k = this._resolveKey(codeOrKey);
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      code: k.code,
      key: k.key,
      windowsVirtualKeyCode: k.keyCode,
      nativeVirtualKeyCode: k.keyCode
    });
  }

  async pressKey(codeOrKey, holdMs = 100) {
    await this.keyDown(codeOrKey);
    if (holdMs > 0) await sleep(holdMs);
    await this.keyUp(codeOrKey);
  }

  getConsoleMessages() {
    return this._consoleMessages.slice();
  }

  getErrors() {
    return {
      consoleErrors: this._consoleErrors.slice(),
      exceptions: this._exceptions.slice(),
      logErrors: this._logErrors.slice(),
      dialogs: this._dialogs.slice()
    };
  }

  clearErrors() {
    this._consoleErrors = [];
    this._exceptions = [];
    this._logErrors = [];
    this._dialogs = [];
  }

  assertNoErrors(label = 'Browser check', options = {}) {
    const ignoreFavicon404 = options && options.ignoreFavicon404 !== undefined
      ? Boolean(options.ignoreFavicon404)
      : true;
    const errs = this.getErrors();
    const logErrors = ignoreFavicon404
      ? errs.logErrors.filter((e) => !(e.url && e.url.endsWith('/favicon.ico') && String(e.text || '').includes('404')))
      : errs.logErrors;
    const parts = [];
    if (errs.consoleErrors.length > 0) {
      parts.push(`console.error(${errs.consoleErrors.length}): ${errs.consoleErrors.map((e) => e.text).join(' | ')}`);
    }
    if (errs.exceptions.length > 0) {
      parts.push(`exceptions(${errs.exceptions.length}): ${errs.exceptions.map((e) => e.text).join(' | ')}`);
    }
    if (logErrors.length > 0) {
      parts.push(`log.error(${logErrors.length}): ${logErrors.map((e) => `${e.text}${e.url ? ` (${e.url})` : ''}`).join(' | ')}`);
    }
    if (errs.dialogs.length > 0) {
      parts.push(`dialogs(${errs.dialogs.length}): ${errs.dialogs.map((d) => `${d.type}:${d.message}`).join(' | ')}`);
    }
    if (parts.length > 0) {
      throw new Error(`${label} encountered browser errors — ${parts.join('; ')}`);
    }
  }

  async verifyWebGLFrame({ sampleStep = 6, minNonBgPixels = 50, minUniqueColors = 4 } = {}) {
    const result = await this.evaluate((opts) => {
      return new Promise((resolve) => {
        requestAnimationFrame(() => {
          const BTW = window.BTW;
          const R = BTW && BTW.Renderer3D;
          const G = BTW && BTW.Game;
          const gl = R && R.gl;
          if (!R || !gl) {
            return resolve({ ok: false, reason: 'Renderer3D.gl is missing' });
          }
          if (gl.isContextLost()) {
            return resolve({ ok: false, reason: 'WebGL context is lost' });
          }

          // Re-render current scene synchronously in this rAF turn before presentation clears buffer
          if (G) {
            if (G.state === 'playing' || G.state === 'paused' || G.state === 'result') {
              G.renderBattlefield3D(performance.now() * 0.001);
            } else {
              G.renderHangar3D(0.016);
            }
          }

          const linkStatus = R.program ? gl.getProgramParameter(R.program, gl.LINK_STATUS) : false;
          const attached = R.program ? (gl.getAttachedShaders(R.program) || []) : [];
          const compileStatuses = attached.map((sh) => gl.getShaderParameter(sh, gl.COMPILE_STATUS));
          const glError = gl.getError();
          const textureCount = R.textures ? Object.keys(R.textures).length : 0;

          const w = gl.drawingBufferWidth || R.canvas.width || 0;
          const h = gl.drawingBufferHeight || R.canvas.height || 0;
          if (w <= 0 || h <= 0) {
            return resolve({ ok: false, reason: `Invalid drawingBuffer size ${w}x${h}` });
          }

          const pixels = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

          // Sample corner pixel as background reference
          const bgR = pixels[0];
          const bgG = pixels[1];
          const bgB = pixels[2];
          let nonBgPixels = 0;
          const unique = new Set();
          const step = Math.max(1, opts.sampleStep || 6);
          for (let y = 0; y < h; y += step) {
            for (let x = 0; x < w; x += step) {
              const idx = (y * w + x) * 4;
              const r = pixels[idx];
              const g = pixels[idx + 1];
              const b = pixels[idx + 2];
              unique.add(`${r >> 2},${g >> 2},${b >> 2}`);
              if (Math.abs(r - bgR) > 8 || Math.abs(g - bgG) > 8 || Math.abs(b - bgB) > 8) {
                nonBgPixels++;
              }
            }
          }

          resolve({
            ok: Boolean(
              linkStatus &&
              compileStatuses.length >= 2 &&
              compileStatuses.every(Boolean) &&
              glError === gl.NO_ERROR &&
              nonBgPixels >= opts.minNonBgPixels &&
              unique.size >= opts.minUniqueColors
            ),
            width: w,
            height: h,
            linkStatus,
            compileStatuses,
            glError,
            textureCount,
            nonBgPixels,
            uniqueColors: unique.size
          });
        });
      });
    }, { sampleStep, minNonBgPixels, minUniqueColors });

    if (!result || !result.ok) {
      throw new Error(`WebGL frame check failed: ${JSON.stringify(result)}`);
    }
    return result;
  }

  async captureScreenshot({ format = 'png' } = {}) {
    const res = await this.send('Page.captureScreenshot', { format });
    return Buffer.from(res.data || '', 'base64');
  }

  async injectBroadcastChannelPeerMock({ persistOnReload = true } = {}) {
    const src = buildBroadcastChannelPeerMockSource();
    if (persistOnReload) {
      await this.send('Page.addScriptToEvaluateOnNewDocument', { source: src });
    }
    await this.evaluate(src);
  }

  async openTab(url = 'about:blank', { timeoutMs = 15000, settleMs = 250 } = {}) {
    const created = await this.send('Target.createTarget', { url: 'about:blank' });
    const targetId = created.targetId;
    if (!targetId) {
      throw new Error('Target.createTarget did not return targetId');
    }

    const deadline = Date.now() + timeoutMs;
    let wsUrl = null;
    while (Date.now() < deadline) {
      try {
        const list = await fetchJson(`http://127.0.0.1:${this.debugPort}/json/list`, 1000);
        const match = Array.isArray(list) ? list.find((t) => t.id === targetId && t.webSocketDebuggerUrl) : null;
        if (match) {
          wsUrl = match.webSocketDebuggerUrl;
          break;
        }
      } catch (_) {}
      await sleep(50);
    }

    if (!wsUrl) {
      throw new Error(`Timed out waiting for CDP target ${targetId} WebSocket URL`);
    }

    const tab = new CdpSession({
      wsUrl,
      targetId,
      debugPort: this.debugPort,
      isRootSession: false
    });
    await tab._connect();
    this._childTabs.push(tab);

    if (url && url !== 'about:blank') {
      await tab.navigate(url, { timeoutMs, settleMs });
    }
    return tab;
  }

  async close() {
    if (this._closed) return;
    this._closed = true;

    if (!this._isRootSession) {
      try {
        if (this.targetId && this._ws && this._ws.readyState === WebSocket.OPEN) {
          await Promise.race([
            this.send('Target.closeTarget', { targetId: this.targetId }, 1000),
            sleep(500)
          ]).catch(() => {});
        }
      } catch (_) {}
      try {
        if (this._ws) this._ws.close();
      } catch (_) {}
      return;
    }

    for (const child of this._childTabs) {
      await child.close().catch(() => {});
    }
    this._childTabs = [];

    try {
      if (this._ws && this._ws.readyState === WebSocket.OPEN) {
        await Promise.race([
          this.send('Browser.close', {}, 1000),
          sleep(1000)
        ]).catch(() => {});
      }
    } catch (_) {}

    try {
      if (this._ws) this._ws.close();
    } catch (_) {}

    if (this._proc) {
      try {
        if (this._proc.exitCode === null) {
          this._proc.kill();
        }
      } catch (_) {}
      await new Promise((resolve) => {
        if (!this._proc || this._proc.exitCode !== null) return resolve();
        const t = setTimeout(resolve, 1000);
        this._proc.once('exit', () => {
          clearTimeout(t);
          resolve();
        });
      });
    }

    if (this._userDataDir) {
      for (let i = 0; i < 15; i++) {
        try {
          fs.rmSync(this._userDataDir, { recursive: true, force: true });
          if (!fs.existsSync(this._userDataDir)) break;
        } catch (_) {}
        await sleep(150);
      }
    }
  }
}

async function launchBrowser(options = {}) {
  if (typeof WebSocket !== 'function') {
    throw new Error('WebSocket global is required. Run Node with --experimental-websocket');
  }

  const chromePath = findChromePath(options.chromePath);
  const headless = options.headless !== undefined
    ? Boolean(options.headless)
    : (process.env.BTW_HEADLESS !== 'false');
  const noSandbox = Boolean(options.noSandbox);
  const viewport = options.viewport || { width: 1280, height: 720 };
  const timeoutMs = options.timeoutMs || 15000;
  const extraArgs = Array.isArray(options.extraArgs) ? options.extraArgs : [];

  const debugPort = await getEphemeralPort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'btw-cdp-'));

  const args = [
    ...(headless ? ['--headless'] : []),
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    `--window-size=${viewport.width},${viewport.height}`,
    ...(noSandbox ? ['--no-sandbox', '--disable-gpu-sandbox'] : []),
    ...extraArgs,
    'about:blank'
  ];

  const proc = spawn(chromePath, args, {
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stderr = '';
  proc.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
    if (stderr.length > 4096) stderr = stderr.slice(-4096);
  });

  const cleanupOnBootFail = async () => {
    try { if (proc.exitCode === null) proc.kill(); } catch (_) {}
    for (let i = 0; i < 10; i++) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
        if (!fs.existsSync(userDataDir)) break;
      } catch (_) {}
      await sleep(100);
    }
  };

  try {
    const deadline = Date.now() + timeoutMs;
    let pageTarget = null;

    while (Date.now() < deadline) {
      if (proc.exitCode !== null) {
        throw new Error(`Chrome exited prematurely (code=${proc.exitCode}): ${stderr.trim()}`);
      }
      try {
        await fetchJson(`http://127.0.0.1:${debugPort}/json/version`, 800);
        const targets = await fetchJson(`http://127.0.0.1:${debugPort}/json/list`, 800);
        if (Array.isArray(targets)) {
          pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
          if (pageTarget) break;
        }
      } catch (_) {}
      await sleep(100);
    }

    if (!pageTarget) {
      throw new Error(`Timed out waiting for Chrome DevTools target (${timeoutMs}ms). stderr=${stderr.trim()}`);
    }

    const session = new CdpSession({
      wsUrl: pageTarget.webSocketDebuggerUrl,
      targetId: pageTarget.id,
      debugPort,
      proc,
      userDataDir,
      isRootSession: true
    });
    await session._connect();
    return session;
  } catch (err) {
    await cleanupOnBootFail();
    throw err;
  }
}

module.exports = {
  KEY_CODES,
  findChromePath,
  launchBrowser,
  CdpSession
};
