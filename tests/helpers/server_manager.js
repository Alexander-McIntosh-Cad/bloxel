'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const DEFAULT_BASE_URL = 'http://localhost:8080';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function isBtwServerRunning(baseUrl = DEFAULT_BASE_URL, timeoutMs = 1000) {
  const normalized = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  try {
    const res = await fetch(`${normalized}/`, {
      signal: AbortSignal.timeout(timeoutMs)
    });
    const text = await res.text();
    const isBtw = res.ok && text.includes('<title>Block Tank Wars</title>');
    return {
      running: true,
      isBtw,
      status: res.status
    };
  } catch (err) {
    return {
      running: false,
      isBtw: false,
      error: err && err.message ? err.message : String(err)
    };
  }
}

function startFallbackStaticServer(rootDir, listenPort = 0) {
  return new Promise((resolve, reject) => {
    const resolvedRoot = path.resolve(rootDir);
    const server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-cache');

      let urlPath = '/';
      try {
        urlPath = decodeURIComponent(String(req.url || '/').split('?')[0]);
      } catch (_) {
        res.statusCode = 400;
        return res.end('Bad Request');
      }
      if (urlPath === '/' || !urlPath) urlPath = '/index.html';

      const safePath = path.normalize(path.join(resolvedRoot, urlPath.replace(/^\/+/, '')));
      if (!safePath.startsWith(resolvedRoot)) {
        res.statusCode = 403;
        return res.end('Forbidden');
      }

      fs.stat(safePath, (err, stats) => {
        if (err || !stats.isFile()) {
          res.statusCode = 404;
          return res.end('Not Found');
        }
        const ext = path.extname(safePath).toLowerCase();
        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
        fs.createReadStream(safePath).pipe(res);
      });
    });

    server.once('error', reject);
    server.listen(listenPort, '127.0.0.1', () => {
      const addr = server.address();
      const port = addr && typeof addr === 'object' ? addr.port : listenPort;
      let stopped = false;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        port,
        ownsServer: true,
        fallback: true,
        stop: async () => {
          if (stopped) return;
          stopped = true;
          await new Promise((resClose) => {
            try {
              server.close(() => resClose());
            } catch (_) {
              resClose();
            }
          });
        }
      });
    });
  });
}

function spawnBtwServer(rootDir, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const serverScript = path.join(rootDir, 'server.js');
    const proc = spawn(process.execPath, [serverScript], {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';
    let settled = false;
    let exited = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { proc.kill(); } catch (_) {}
      reject(new Error(`Timed out waiting for server.js ready (${timeoutMs}ms). stderr=${stderr}`));
    }, timeoutMs);

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      if (!settled && stdout.includes('BLOCK_TANK_WARS_SERVER_READY')) {
        settled = true;
        clearTimeout(timer);
        let stopped = false;
        resolve({
          baseUrl: `http://localhost:${port}`,
          port,
          ownsServer: true,
          fallback: false,
          stop: async () => {
            if (stopped || exited) {
              stopped = true;
              return;
            }
            stopped = true;
            await new Promise((resStop) => {
              const killTimer = setTimeout(() => {
                try { proc.kill('SIGKILL'); } catch (_) {}
                resStop();
              }, 1500);
              proc.once('exit', () => {
                clearTimeout(killTimer);
                resStop();
              });
              try {
                proc.kill();
              } catch (_) {
                clearTimeout(killTimer);
                resStop();
              }
            });
          }
        });
      }
    });

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    proc.once('error', (err) => {
      finishError(err);
    });

    proc.once('exit', (code, signal) => {
      exited = true;
      if (!settled) {
        const err = new Error(`server.js exited prematurely (code=${code}, signal=${signal}): ${stderr.trim()}`);
        err.code = stderr.includes('EADDRINUSE') ? 'EADDRINUSE' : stderr.includes('EACCES') ? 'EACCES' : 'EXIT';
        err.stderr = stderr;
        finishError(err);
      }
    });
  });
}

async function ensureServer(options = {}) {
  const rootDir = options.rootDir || path.resolve(__dirname, '../..');
  const port = options.port !== undefined ? options.port : 8080;
  const timeoutMs = options.timeoutMs || 8000;
  const allowFallbackPort = !!options.allowFallbackPort;

  if (process.env.BTW_BASE_URL && options.port === undefined) {
    const envUrl = process.env.BTW_BASE_URL.replace(/\/+$/, '');
    const envProbe = await isBtwServerRunning(envUrl, 1500);
    if (envProbe.running && envProbe.isBtw) {
      let parsedPort = port;
      try {
        const u = new URL(envUrl);
        parsedPort = u.port ? Number(u.port) : (u.protocol === 'https:' ? 443 : 80);
      } catch (_) {}
      return {
        baseUrl: envUrl,
        port: parsedPort,
        ownsServer: false,
        fallback: false,
        stop: async () => {}
      };
    }
  }

  if (port !== 0) {
    const targetUrl = `http://localhost:${port}`;
    const probe = await isBtwServerRunning(targetUrl, 1500);
    if (probe.running) {
      if (probe.isBtw) {
        return {
          baseUrl: targetUrl,
          port,
          ownsServer: false,
          fallback: false,
          stop: async () => {}
        };
      }
      if (!allowFallbackPort) {
        throw new Error(`Port ${port} is occupied by a non-Block-Tank-Wars service (HTTP ${probe.status})`);
      }
      return startFallbackStaticServer(rootDir, 0);
    }
  }

  if (port !== 8080) {
    if (!allowFallbackPort) {
      throw new Error(
        `Cannot start server.js on custom port ${port}: server.js only binds port 8080 unless allowFallbackPort: true is set.`
      );
    }
    return startFallbackStaticServer(rootDir, port);
  }

  const targetUrl = `http://localhost:${port}`;
  try {
    return await spawnBtwServer(rootDir, port, timeoutMs);
  } catch (err) {
    if (err && err.code === 'EADDRINUSE') {
      for (let i = 0; i < 4; i++) {
        await sleep(150);
        const reProbe = await isBtwServerRunning(targetUrl, 800);
        if (reProbe.running && reProbe.isBtw) {
          return {
            baseUrl: targetUrl,
            port,
            ownsServer: false,
            fallback: false,
            stop: async () => {}
          };
        }
      }
    }
    if (allowFallbackPort && (err.code === 'EACCES' || err.code === 'EADDRINUSE')) {
      return startFallbackStaticServer(rootDir, 0);
    }
    throw err;
  }
}

module.exports = {
  DEFAULT_BASE_URL,
  isBtwServerRunning,
  ensureServer
};
