const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = 8080;
const CONFIG_FILE = path.join(ROOT, 'game_config.json');
const CUSTOM_MAPS_FILE = path.join(ROOT, 'custom_campaign_maps.json');
const VALID_PASSCODES = new Set(['2036']);
const lobbies = new Map();
const LOBBY_TTL_MS = 25000;

function pruneStaleLobbies() {
  const now = Date.now();
  for (const [code, entry] of lobbies.entries()) {
    if (!entry || (now - (entry.updatedAt || 0)) > LOBBY_TTL_MS) {
      lobbies.delete(code);
    }
  }
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml'
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) { // 5MB limit
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        const parsed = body ? JSON.parse(body) : {};
        resolve(parsed);
      } catch (e) {
        reject(new Error('Invalid JSON: ' + e.message));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-cache'
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  try {
    const urlParts = req.url.split('?');
    let urlPath = urlParts[0];

    // CORS pre-flight
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      });
      res.end();
      return;
    }

    // --- PUBLIC LOBBY DIRECTORY ENDPOINTS ---
    if (urlPath === '/api/lobbies' && req.method === 'GET') {
      pruneStaleLobbies();
      const qs = new URLSearchParams(urlParts[1] || '');
      const filterMode = (qs.get('mode') || '').trim().toLowerCase();
      let list = Array.from(lobbies.values());
      if (filterMode && filterMode !== 'all') {
        list = list.filter((l) => {
          const m = (l.mode || '').toLowerCase();
          if (filterMode === 'coop') return m.startsWith('coop');
          return m === filterMode;
        });
      }
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return sendJson(res, 200, { success: true, lobbies: list });
    }

    if (urlPath === '/api/lobbies/host' && req.method === 'POST') {
      pruneStaleLobbies();
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (!code) return sendJson(res, 400, { success: false, error: 'Missing room code' });
      const now = Date.now();
      const existing = lobbies.get(code);
      const entry = {
        code,
        lobbyName: String(body.lobbyName || `Room ${code}`).trim().slice(0, 32) || `Room ${code}`,
        mode: String(body.mode || 'coop').slice(0, 24),
        mapId: String(body.mapId || 'arena_classic').slice(0, 40),
        hostTank: String(body.hostTank || 'Tank').slice(0, 32),
        playerCount: Math.max(1, Math.min(10, Number(body.playerCount) || 1)),
        maxPlayers: Math.max(2, Math.min(10, Number(body.maxPlayers) || 10)),
        inMatch: !!body.inMatch,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      lobbies.set(code, entry);
      return sendJson(res, 200, { success: true, lobby: entry });
    }

    if (urlPath === '/api/lobbies/heartbeat' && req.method === 'POST') {
      pruneStaleLobbies();
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim().toUpperCase();
      const entry = lobbies.get(code);
      if (!entry) return sendJson(res, 404, { success: false, error: 'Lobby not found' });
      entry.updatedAt = Date.now();
      if (body.mode) entry.mode = String(body.mode).slice(0, 24);
      if (body.mapId) entry.mapId = String(body.mapId).slice(0, 40);
      if (body.hostTank) entry.hostTank = String(body.hostTank).slice(0, 32);
      if (typeof body.playerCount === 'number') entry.playerCount = Math.max(1, Math.min(8, body.playerCount));
      if (typeof body.inMatch === 'boolean') entry.inMatch = body.inMatch;
      return sendJson(res, 200, { success: true, lobby: entry });
    }

    if (urlPath === '/api/lobbies/leave' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim().toUpperCase();
      if (code) lobbies.delete(code);
      return sendJson(res, 200, { success: true });
    }

    // --- DEVELOPER API ENDPOINTS ---
    if (urlPath === '/api/game-config' && req.method === 'GET') {
      if (fs.existsSync(CONFIG_FILE)) {
        try {
          const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
          const config = JSON.parse(raw);
          return sendJson(res, 200, { success: true, config, source: 'server' });
        } catch (e) {
          return sendJson(res, 500, { success: false, error: 'Failed to read server game_config.json' });
        }
      } else {
        return sendJson(res, 200, { success: true, config: null, source: 'default' });
      }
    }

    if (urlPath === '/api/dev/verify' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = (body.passcode || '').trim();
      const valid = VALID_PASSCODES.has(code);
      return sendJson(res, 200, { success: true, valid });
    }

    if (urlPath === '/api/dev/config' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = (body.passcode || '').trim();
      if (!VALID_PASSCODES.has(code)) {
        return sendJson(res, 401, { success: false, error: 'Unauthorized: Invalid developer passcode' });
      }

      if (!body.config || typeof body.config !== 'object') {
        return sendJson(res, 400, { success: false, error: 'Missing config payload' });
      }

      const savePayload = {
        version: 1,
        deployedAt: new Date().toISOString(),
        deployedBy: code,
        ...body.config
      };

      fs.writeFileSync(CONFIG_FILE, JSON.stringify(savePayload, null, 2), 'utf8');
      console.log(`[DEV CONFIG] Game variables updated on server by passcode '${code}' at ${savePayload.deployedAt}`);
      return sendJson(res, 200, {
        success: true,
        message: 'Game variables successfully deployed to all players!',
        deployedAt: savePayload.deployedAt
      });
    }

    if (urlPath === '/api/dev/reset' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = (body.passcode || '').trim();
      if (!VALID_PASSCODES.has(code)) {
        return sendJson(res, 401, { success: false, error: 'Unauthorized: Invalid developer passcode' });
      }

      if (fs.existsSync(CONFIG_FILE)) {
        fs.unlinkSync(CONFIG_FILE);
      }
      console.log(`[DEV CONFIG] Server configuration reset to factory defaults by passcode '${code}'`);
      return sendJson(res, 200, { success: true, message: 'Server configuration reset to factory defaults.' });
    }

    // --- CUSTOM CAMPAIGN MAPS STORAGE ---
    if (urlPath === '/api/campaign-maps' && req.method === 'GET') {
      if (fs.existsSync(CUSTOM_MAPS_FILE)) {
        try {
          const raw = fs.readFileSync(CUSTOM_MAPS_FILE, 'utf8');
          const parsed = JSON.parse(raw);
          return sendJson(res, 200, { success: true, maps: Array.isArray(parsed) ? parsed : [] });
        } catch (e) {
          return sendJson(res, 500, { success: false, error: 'Failed to read custom_campaign_maps.json' });
        }
      }
      return sendJson(res, 200, { success: true, maps: [] });
    }

    if (urlPath === '/api/campaign-maps' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const maps = Array.isArray(body.maps) ? body.maps : [];
      fs.writeFileSync(CUSTOM_MAPS_FILE, JSON.stringify(maps, null, 2), 'utf8');
      return sendJson(res, 200, { success: true, count: maps.length });
    }

    // --- STATIC ASSET SERVING ---
    if (urlPath === '/' || urlPath === '') urlPath = '/index.html';
    const filePath = path.join(ROOT, decodeURIComponent(urlPath));

    if (filePath.startsWith(ROOT) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': mime[ext] || 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache'
      });
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    }
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server Error: ' + err.message);
  }
});

server.on('error', (err) => {
  console.error('Server error:', err);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`BLOCK TANK WARS Server live at http://localhost:${PORT}/`);
});
