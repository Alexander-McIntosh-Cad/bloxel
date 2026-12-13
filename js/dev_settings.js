// Block Tank Wars - Developer Console & Universal Game Balancer
// Allows live configuration of all tanks, weapons, upgrades, and game settings,
// with Local Testing & Global Server Sync for all players.

window.BTW = window.BTW || {};

(function () {
  const DEV_PASSCODES = new Set(['2036']);

  const DEFAULT_CONFIG = {
    version: 1,
    tankOverrides: {},
    gameplay: {
      playerSpeedScale: 1.0,
      bulletSpeedScale: 1.0,
      damageScale: 1.0,
      healthScale: 1.0,
      reloadSpeedScale: 1.0,
      coinMultiplier: 1.0
    },
    territoryWar: {
      tokenDropRate: 1.0,
      captureSpeedScale: 1.0,
      botHealthScale: 1.0,
      botDamageScale: 1.0,
      botTeammateCount: 2
    },
    upgrades: {
      hpPerTier: 0.18,
      dmgPerTier: 0.14,
      rofPerTier: 0.15,
      spdPerTier: 0.10,
      orderCostScale: 1.0
    }
  };

  class DevSettingsManager {
    constructor() {
      this.activeConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
      this.originalTanksSnapshot = {};
      this.authenticated = false;
      this.currentPasscode = '';
      this.syncStatus = 'default'; // 'default', 'server', 'local'
      this.selectedTankId = 'rookie';
      this.lastDeployedAt = null;
    }

    captureOriginals() {
      if (this.captured) return;
      const tanks = (window.BTW.Data && window.BTW.Data.TANKS) || [];
      for (const t of tanks) {
        this.originalTanksSnapshot[t.id] = {
          name: t.name,
          baseHp: t.baseHp,
          baseDamage: t.baseDamage,
          baseFireRate: t.baseFireRate,
          fireRateRating: t.fireRateRating,
          baseSpeed: t.baseSpeed,
          cost: t.cost,
          bounces: t.bounces || 0,
          secondaryDamage: t.secondaryDamage != null ? t.secondaryDamage : null,
          secondaryFireRate: t.secondaryFireRate != null ? t.secondaryFireRate : null
        };
      }
      this.captured = true;
    }

    async init() {
      this.captureOriginals();
      if (sessionStorage.getItem('btw_dev_auth') === 'true') {
        this.authenticated = true;
        this.currentPasscode = sessionStorage.getItem('btw_dev_passcode') || '';
      }

      // 1. Try loading from Server (Global for ALL players)
      let serverLoaded = false;
      try {
        const res = await fetch('/api/game-config', { cache: 'no-cache' });
        if (res.ok) {
          const data = await res.json();
          if (data && data.success && data.config) {
            this.activeConfig = this.sanitizeConfig(data.config);
            this.syncStatus = 'server';
            this.lastDeployedAt = data.config.deployedAt || null;
            serverLoaded = true;
            console.log('[BTW DevSettings] Global Server Configuration loaded successfully for all players!');
          }
        }
      } catch (e) {
        console.warn('[BTW DevSettings] Could not reach server config API, checking local storage...', e);
      }

      // 2. Fall back to Local Override if not found on server
      if (!serverLoaded) {
        try {
          const local = localStorage.getItem('btw_dev_config');
          if (local) {
            const parsed = JSON.parse(local);
            this.activeConfig = this.sanitizeConfig(parsed);
            this.syncStatus = 'local';
            console.log('[BTW DevSettings] Local Test Override configuration loaded.');
          } else {
            this.syncStatus = 'default';
          }
        } catch (e) {
          this.syncStatus = 'default';
        }
      }

      // Apply to game data
      this.applyToGame(this.activeConfig);
      this.bindUI();
    }

    sanitizeConfig(cfg) {
      if (!cfg || typeof cfg !== 'object') return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
      return {
        version: cfg.version || 1,
        tankOverrides: (cfg.tankOverrides && typeof cfg.tankOverrides === 'object') ? cfg.tankOverrides : {},
        gameplay: Object.assign({}, DEFAULT_CONFIG.gameplay, cfg.gameplay || {}),
        territoryWar: Object.assign({}, DEFAULT_CONFIG.territoryWar, cfg.territoryWar || {}),
        upgrades: Object.assign({}, DEFAULT_CONFIG.upgrades, cfg.upgrades || {})
      };
    }

    applyToGame(config) {
      this.captureOriginals();
      const tanks = (window.BTW.Data && window.BTW.Data.TANKS) || [];

      // Apply tank overrides
      const overrides = config.tankOverrides || {};
      for (const t of tanks) {
        const orig = this.originalTanksSnapshot[t.id];
        const custom = overrides[t.id];
        if (orig) {
          t.baseHp = custom && custom.baseHp != null ? custom.baseHp : orig.baseHp;
          t.baseDamage = custom && custom.baseDamage != null ? custom.baseDamage : orig.baseDamage;
          t.baseFireRate = custom && custom.baseFireRate != null ? custom.baseFireRate : orig.baseFireRate;
          t.fireRateRating = custom && custom.fireRateRating != null ? custom.fireRateRating : orig.fireRateRating;
          t.baseSpeed = custom && custom.baseSpeed != null ? custom.baseSpeed : orig.baseSpeed;
          t.cost = custom && custom.cost != null ? custom.cost : orig.cost;
          t.bounces = custom && custom.bounces != null ? custom.bounces : orig.bounces;
          if (orig.secondaryDamage != null) {
            t.secondaryDamage = custom && custom.secondaryDamage != null ? custom.secondaryDamage : orig.secondaryDamage;
          }
          if (orig.secondaryFireRate != null) {
            t.secondaryFireRate = custom && custom.secondaryFireRate != null ? custom.secondaryFireRate : orig.secondaryFireRate;
          }
        }
      }

      // Global GameConfig export
      window.BTW.GameConfig = {
        gameplay: Object.assign({}, config.gameplay),
        territoryWar: Object.assign({}, config.territoryWar),
        upgrades: Object.assign({}, config.upgrades)
      };

      // Refresh game UI if game is active
      if (window.game) {
        if (typeof window.game.renderHangarUI === 'function') {
          window.game.renderHangarUI();
        }
        if (typeof window.game.updateTopCurrencyUI === 'function') {
          window.game.updateTopCurrencyUI();
        }
      }
    }

    verifyPasscode(code) {
      if (!code) return false;
      const clean = code.trim();
      return DEV_PASSCODES.has(clean);
    }

    login(passcode) {
      if (this.verifyPasscode(passcode)) {
        this.authenticated = true;
        this.currentPasscode = passcode.trim();
        sessionStorage.setItem('btw_dev_auth', 'true');
        sessionStorage.setItem('btw_dev_passcode', this.currentPasscode);
        this.renderConsoleUI();
        return true;
      }
      return false;
    }

    logout() {
      this.authenticated = false;
      this.currentPasscode = '';
      sessionStorage.removeItem('btw_dev_auth');
      sessionStorage.removeItem('btw_dev_passcode');
      this.renderConsoleUI();
    }

    open() {
      const modal = document.getElementById('modal-dev-settings');
      if (!modal) return;
      modal.classList.add('active');
      modal.style.display = 'flex';
      this.renderConsoleUI();
    }

    close() {
      const modal = document.getElementById('modal-dev-settings');
      if (!modal) return;
      modal.classList.remove('active');
      modal.style.display = 'none';
    }

    saveLocal() {
      this.applyToGame(this.activeConfig);
      localStorage.setItem('btw_dev_config', JSON.stringify(this.activeConfig));
      this.syncStatus = 'local';
      this.showFeedback('🧪 Saved & Applied Locally! Active in this browser only.', '#33ff88');
      this.updateStatusBadge();
    }

    async deployServer() {
      const passcode = this.currentPasscode || '';
      this.showFeedback('⏳ Deploying changes to server for ALL players...', '#ffcc33');

      try {
        const res = await fetch('/api/dev/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            passcode: passcode,
            config: this.activeConfig
          })
        });

        const data = await res.json();
        if (res.ok && data.success) {
          this.applyToGame(this.activeConfig);
          localStorage.removeItem('btw_dev_config'); // Clear local override so server is source of truth
          this.syncStatus = 'server';
          this.lastDeployedAt = data.deployedAt || new Date().toISOString();
          this.showFeedback('🚀 DEPLOYED TO ALL PLAYERS! Server game_config.json updated.', '#33ff88');
          this.updateStatusBadge();
        } else {
          this.showFeedback('❌ Deployment failed: ' + (data.error || 'Server error'), '#ff5555');
        }
      } catch (err) {
        // If server is not responding to API, fallback to local
        this.saveLocal();
        this.showFeedback('⚠️ Server API unreachable. Changes applied locally instead.', '#ffaa33');
      }
    }

    async resetFactory() {
      const passcode = this.currentPasscode || '';
      this.showFeedback('⏳ Resetting all tanks and variables to factory defaults...', '#ffcc33');

      try {
        await fetch('/api/dev/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: passcode })
        });
      } catch (e) {
        // Ignore network errors for reset
      }

      localStorage.removeItem('btw_dev_config');
      this.activeConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
      this.syncStatus = 'default';
      this.applyToGame(this.activeConfig);
      this.showFeedback('↺ All tank variables and game settings reset to FACTORY DEFAULTS!', '#33ff88');
      this.updateStatusBadge();
      this.renderTankForm();
      this.renderGlobalForm();
      this.renderTerritoryForm();
      this.renderUpgradesForm();
    }

    // UI Rendering
    bindUI() {
      // Passcode form submit
      const btnUnlock = document.getElementById('dev-btn-unlock');
      if (btnUnlock) {
        btnUnlock.addEventListener('click', () => {
          const input = document.getElementById('dev-input-passcode');
          if (!input) return;
          if (this.login(input.value)) {
            input.value = '';
          } else {
            const err = document.getElementById('dev-auth-error');
            if (err) {
              err.textContent = '❌ Invalid Passcode. Access Denied.';
              err.style.display = 'block';
            }
          }
        });
      }

      const inputAuth = document.getElementById('dev-input-passcode');
      if (inputAuth) {
        inputAuth.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            const btn = document.getElementById('dev-btn-unlock');
            if (btn) btn.click();
          }
        });
      }

      // Close & Logout buttons
      const btnClose = document.getElementById('dev-btn-close');
      if (btnClose) btnClose.addEventListener('click', () => this.close());

      const btnLogout = document.getElementById('dev-btn-logout');
      if (btnLogout) btnLogout.addEventListener('click', () => this.logout());

      // Tab buttons inside Developer Console
      const tabs = document.querySelectorAll('.dev-nav-tab');
      tabs.forEach(tab => {
        tab.addEventListener('click', () => {
          tabs.forEach(t => t.classList.remove('active'));
          tab.classList.add('active');
          const target = tab.dataset.target;
          document.querySelectorAll('.dev-tab-pane').forEach(p => p.classList.remove('active'));
          const pane = document.getElementById(target);
          if (pane) pane.classList.add('active');
        });
      });

      // Action buttons
      const btnDeploy = document.getElementById('dev-btn-deploy-server');
      if (btnDeploy) btnDeploy.addEventListener('click', () => this.deployServer());

      const btnSaveLocal = document.getElementById('dev-btn-save-local');
      if (btnSaveLocal) btnSaveLocal.addEventListener('click', () => this.saveLocal());

      const btnReset = document.getElementById('dev-btn-reset-factory');
      if (btnReset) {
        btnReset.addEventListener('click', () => {
          if (confirm('Reset ALL tank variables, weapons, multipliers and settings back to original factory defaults?')) {
            this.resetFactory();
          }
        });
      }

      // Export & Import
      const btnExport = document.getElementById('dev-btn-export-json');
      if (btnExport) {
        btnExport.addEventListener('click', () => {
          const area = document.getElementById('dev-json-area');
          if (area) {
            area.value = JSON.stringify(this.activeConfig, null, 2);
            this.showFeedback('📋 Configuration exported to JSON below.', '#33ff88');
          }
        });
      }

      const btnImport = document.getElementById('dev-btn-import-json');
      if (btnImport) {
        btnImport.addEventListener('click', () => {
          const area = document.getElementById('dev-json-area');
          if (!area || !area.value.trim()) return;
          try {
            const parsed = JSON.parse(area.value.trim());
            this.activeConfig = this.sanitizeConfig(parsed);
            this.saveLocal();
            this.renderTankForm();
            this.renderGlobalForm();
            this.renderTerritoryForm();
            this.renderUpgradesForm();
            this.showFeedback('📥 JSON configuration imported and applied successfully!', '#33ff88');
          } catch (e) {
            this.showFeedback('❌ Invalid JSON: ' + e.message, '#ff5555');
          }
        });
      }

      // Tank selector
      const tankSelect = document.getElementById('dev-select-tank');
      if (tankSelect) {
        tankSelect.addEventListener('change', (e) => {
          this.selectedTankId = e.target.value;
          this.renderTankForm();
        });
      }
    }

    renderConsoleUI() {
      const authBox = document.getElementById('dev-auth-gate');
      const consoleBox = document.getElementById('dev-console-body');
      const logoutBtn = document.getElementById('dev-btn-logout');

      if (!this.authenticated) {
        if (authBox) authBox.style.display = 'block';
        if (consoleBox) consoleBox.style.display = 'none';
        if (logoutBtn) logoutBtn.style.display = 'none';
        const err = document.getElementById('dev-auth-error');
        if (err) err.style.display = 'none';
        return;
      }

      if (authBox) authBox.style.display = 'none';
      if (consoleBox) consoleBox.style.display = 'block';
      if (logoutBtn) logoutBtn.style.display = 'inline-block';

      this.populateTankSelect();
      this.renderTankForm();
      this.renderGlobalForm();
      this.renderTerritoryForm();
      this.renderUpgradesForm();
      this.updateStatusBadge();
    }

    populateTankSelect() {
      const select = document.getElementById('dev-select-tank');
      if (!select || typeof document.createElement !== 'function') return;
      select.innerHTML = '';
      const tanks = (window.BTW.Data && window.BTW.Data.TANKS) || [];
      tanks.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t.id;
        const modified = this.activeConfig.tankOverrides[t.id] ? ' *' : '';
        opt.textContent = `${t.name} (${t.weaponLabel})${modified}`;
        select.appendChild(opt);
      });
      select.value = this.selectedTankId || 'rookie';
    }

    renderTankForm() {
      const tankId = this.selectedTankId || 'rookie';
      const orig = this.originalTanksSnapshot[tankId];
      if (!orig) return;

      const custom = this.activeConfig.tankOverrides[tankId] || {};
      const curHp = custom.baseHp != null ? custom.baseHp : orig.baseHp;
      const curDmg = custom.baseDamage != null ? custom.baseDamage : orig.baseDamage;
      const curRof = custom.baseFireRate != null ? custom.baseFireRate : orig.baseFireRate;
      const curRating = custom.fireRateRating != null ? custom.fireRateRating : orig.fireRateRating;
      const curSpd = custom.baseSpeed != null ? custom.baseSpeed : orig.baseSpeed;
      const curCost = custom.cost != null ? custom.cost : orig.cost;
      const curBounces = custom.bounces != null ? custom.bounces : orig.bounces;

      const container = document.getElementById('dev-tank-fields');
      if (!container) return;

      const formatDiff = (curr, defaultVal) => {
        if (curr === defaultVal) return `<span class="dev-diff-neutral">Default: ${defaultVal}</span>`;
        const pct = Math.round(((curr - defaultVal) / defaultVal) * 100);
        const sign = pct > 0 ? '+' : '';
        const colorClass = pct > 0 ? 'dev-diff-buff' : 'dev-diff-nerf';
        return `<span class="${colorClass}">${sign}${pct}% (Def: ${defaultVal})</span>`;
      };

      container.innerHTML = `
        <div class="dev-field-row">
          <div class="dev-label-col">
            <label>HEALTH (HP):</label>
            <div class="dev-diff-badge">${formatDiff(curHp, orig.baseHp)}</div>
          </div>
          <div class="dev-input-col">
            <input type="number" id="dev-tank-hp" value="${curHp}" step="5" min="10" max="5000" class="dev-input" />
            <div class="dev-btn-group">
              <button class="dev-btn-chip" onclick="window.BTW.DevSettings.adjustTankStat('baseHp', 1.1)">+10%</button>
              <button class="dev-btn-chip" onclick="window.BTW.DevSettings.adjustTankStat('baseHp', 0.9)">-10%</button>
            </div>
          </div>
        </div>

        <div class="dev-field-row">
          <div class="dev-label-col">
            <label>DAMAGE (DMG):</label>
            <div class="dev-diff-badge">${formatDiff(curDmg, orig.baseDamage)}</div>
          </div>
          <div class="dev-input-col">
            <input type="number" id="dev-tank-dmg" value="${curDmg}" step="1" min="1" max="1000" class="dev-input" />
            <div class="dev-btn-group">
              <button class="dev-btn-chip" onclick="window.BTW.DevSettings.adjustTankStat('baseDamage', 1.1)">+10%</button>
              <button class="dev-btn-chip" onclick="window.BTW.DevSettings.adjustTankStat('baseDamage', 0.9)">-10%</button>
            </div>
          </div>
        </div>

        <div class="dev-field-row">
          <div class="dev-label-col">
            <label>FIRE RATE (SHOTS/SEC):</label>
            <div class="dev-diff-badge">${formatDiff(curRof, orig.baseFireRate)}</div>
          </div>
          <div class="dev-input-col">
            <input type="number" id="dev-tank-rof" value="${curRof}" step="0.05" min="0.1" max="20" class="dev-input" />
            <div class="dev-btn-group">
              <button class="dev-btn-chip" onclick="window.BTW.DevSettings.adjustTankStat('baseFireRate', 1.1)">+10%</button>
              <button class="dev-btn-chip" onclick="window.BTW.DevSettings.adjustTankStat('baseFireRate', 0.9)">-10%</button>
            </div>
          </div>
        </div>

        <div class="dev-field-row">
          <div class="dev-label-col">
            <label>FIRE RATE RATING (1-10):</label>
            <div class="dev-diff-badge">${formatDiff(curRating, orig.fireRateRating)}</div>
          </div>
          <div class="dev-input-col">
            <input type="number" id="dev-tank-rating" value="${curRating}" step="1" min="1" max="10" class="dev-input" />
          </div>
        </div>

        <div class="dev-field-row">
          <div class="dev-label-col">
            <label>MOVEMENT SPEED:</label>
            <div class="dev-diff-badge">${formatDiff(curSpd, orig.baseSpeed)}</div>
          </div>
          <div class="dev-input-col">
            <input type="number" id="dev-tank-spd" value="${curSpd}" step="0.05" min="0.5" max="10" class="dev-input" />
            <div class="dev-btn-group">
              <button class="dev-btn-chip" onclick="window.BTW.DevSettings.adjustTankStat('baseSpeed', 1.1)">+10%</button>
              <button class="dev-btn-chip" onclick="window.BTW.DevSettings.adjustTankStat('baseSpeed', 0.9)">-10%</button>
            </div>
          </div>
        </div>

        <div class="dev-field-row">
          <div class="dev-label-col">
            <label>UNLOCK COST (🪙):</label>
            <div class="dev-diff-badge">${formatDiff(curCost, orig.cost)}</div>
          </div>
          <div class="dev-input-col">
            <input type="number" id="dev-tank-cost" value="${curCost}" step="50" min="0" max="999999" class="dev-input" />
          </div>
        </div>

        <div class="dev-field-row">
          <div class="dev-label-col">
            <label>WALL BOUNCES:</label>
            <div class="dev-diff-badge">Default: ${orig.bounces}</div>
          </div>
          <div class="dev-input-col">
            <input type="number" id="dev-tank-bounces" value="${curBounces}" step="1" min="0" max="10" class="dev-input" />
          </div>
        </div>

        <div style="display:flex; gap:10px; margin-top:14px;">
          <button class="btn btn-green btn-sm" style="flex:1;" onclick="window.BTW.DevSettings.saveCurrentTank()">SAVE THIS TANK</button>
          <button class="btn btn-red btn-sm" style="flex:1;" onclick="window.BTW.DevSettings.resetCurrentTank()">RESET THIS TANK</button>
        </div>
      `;
    }

    adjustTankStat(key, multiplier) {
      const tankId = this.selectedTankId || 'rookie';
      const orig = this.originalTanksSnapshot[tankId];
      if (!orig) return;
      if (!this.activeConfig.tankOverrides[tankId]) {
        this.activeConfig.tankOverrides[tankId] = {};
      }
      const cur = this.activeConfig.tankOverrides[tankId][key] != null ? this.activeConfig.tankOverrides[tankId][key] : orig[key];
      const next = +(cur * multiplier).toFixed(2);
      this.activeConfig.tankOverrides[tankId][key] = next;
      this.renderTankForm();
      this.applyToGame(this.activeConfig);
    }

    saveCurrentTank() {
      const tankId = this.selectedTankId || 'rookie';
      const orig = this.originalTanksSnapshot[tankId];
      if (!orig) return;

      const hpInput = document.getElementById('dev-tank-hp');
      const dmgInput = document.getElementById('dev-tank-dmg');
      const rofInput = document.getElementById('dev-tank-rof');
      const ratingInput = document.getElementById('dev-tank-rating');
      const spdInput = document.getElementById('dev-tank-spd');
      const costInput = document.getElementById('dev-tank-cost');
      const bouncesInput = document.getElementById('dev-tank-bounces');

      if (!this.activeConfig.tankOverrides[tankId]) {
        this.activeConfig.tankOverrides[tankId] = {};
      }

      const o = this.activeConfig.tankOverrides[tankId];
      if (hpInput) o.baseHp = Math.round(parseFloat(hpInput.value) || orig.baseHp);
      if (dmgInput) o.baseDamage = parseFloat(dmgInput.value) || orig.baseDamage;
      if (rofInput) o.baseFireRate = +(parseFloat(rofInput.value) || orig.baseFireRate).toFixed(2);
      if (ratingInput) o.fireRateRating = Math.round(parseFloat(ratingInput.value) || orig.fireRateRating);
      if (spdInput) o.baseSpeed = +(parseFloat(spdInput.value) || orig.baseSpeed).toFixed(2);
      if (costInput) o.cost = Math.round(parseFloat(costInput.value) || 0);
      if (bouncesInput) o.bounces = Math.round(parseFloat(bouncesInput.value) || 0);

      this.saveLocal();
      this.renderTankForm();
      this.populateTankSelect();
      this.showFeedback(`✅ ${orig.name} stats saved and updated!`, '#33ff88');
    }

    resetCurrentTank() {
      const tankId = this.selectedTankId || 'rookie';
      if (this.activeConfig.tankOverrides[tankId]) {
        delete this.activeConfig.tankOverrides[tankId];
      }
      this.saveLocal();
      this.renderTankForm();
      this.populateTankSelect();
      this.showFeedback(`↺ ${this.originalTanksSnapshot[tankId].name} reset to original factory stats.`, '#ffaa33');
    }

    renderGlobalForm() {
      const gp = this.activeConfig.gameplay;
      const bindSlider = (id, key, val, step, min, max) => {
        const slider = document.getElementById(`dev-slider-${id}`);
        const input = document.getElementById(`dev-num-${id}`);
        if (!slider || !input) return;
        slider.value = val;
        input.value = val;
        slider.oninput = (e) => {
          input.value = e.target.value;
          gp[key] = parseFloat(e.target.value);
          this.applyToGame(this.activeConfig);
        };
        input.onchange = (e) => {
          slider.value = e.target.value;
          gp[key] = parseFloat(e.target.value);
          this.applyToGame(this.activeConfig);
        };
      };

      bindSlider('spd-scale', 'playerSpeedScale', gp.playerSpeedScale, 0.05, 0.2, 3.0);
      bindSlider('bullet-scale', 'bulletSpeedScale', gp.bulletSpeedScale, 0.05, 0.2, 3.0);
      bindSlider('dmg-scale', 'damageScale', gp.damageScale, 0.05, 0.2, 4.0);
      bindSlider('hp-scale', 'healthScale', gp.healthScale, 0.05, 0.2, 4.0);
      bindSlider('rof-scale', 'reloadSpeedScale', gp.reloadSpeedScale, 0.05, 0.2, 4.0);
      bindSlider('coin-scale', 'coinMultiplier', gp.coinMultiplier, 0.5, 0.5, 20.0);
    }

    renderTerritoryForm() {
      const tw = this.activeConfig.territoryWar;
      const bind = (id, key, val) => {
        const input = document.getElementById(`dev-tw-${id}`);
        if (!input) return;
        input.value = val;
        input.onchange = (e) => {
          tw[key] = parseFloat(e.target.value);
          this.applyToGame(this.activeConfig);
        };
      };

      bind('token-rate', 'tokenDropRate', tw.tokenDropRate);
      bind('cap-speed', 'captureSpeedScale', tw.captureSpeedScale);
      bind('bot-hp', 'botHealthScale', tw.botHealthScale);
      bind('bot-dmg', 'botDamageScale', tw.botDamageScale);
      bind('bot-count', 'botTeammateCount', tw.botTeammateCount);
    }

    renderUpgradesForm() {
      const up = this.activeConfig.upgrades;
      const bind = (id, key, val) => {
        const input = document.getElementById(`dev-up-${id}`);
        if (!input) return;
        input.value = val;
        input.onchange = (e) => {
          up[key] = parseFloat(e.target.value);
          this.applyToGame(this.activeConfig);
        };
      };

      bind('hp-tier', 'hpPerTier', up.hpPerTier);
      bind('dmg-tier', 'dmgPerTier', up.dmgPerTier);
      bind('rof-tier', 'rofPerTier', up.rofPerTier);
      bind('spd-tier', 'spdPerTier', up.spdPerTier);
      bind('cost-scale', 'orderCostScale', up.orderCostScale);
    }

    updateStatusBadge() {
      const badge = document.getElementById('dev-sync-status-badge');
      if (!badge) return;
      if (this.syncStatus === 'server') {
        const timeStr = this.lastDeployedAt ? new Date(this.lastDeployedAt).toLocaleTimeString() : 'Live';
        badge.innerHTML = `🟢 <b>SERVER LIVE (ALL PLAYERS)</b> · Synced at ${timeStr}`;
        badge.style.color = '#33ff88';
        badge.style.borderColor = '#33ff88';
      } else if (this.syncStatus === 'local') {
        badge.innerHTML = `🟡 <b>LOCAL TEST OVERRIDE</b> · Active in this browser only`;
        badge.style.color = '#ffcc33';
        badge.style.borderColor = '#ffcc33';
      } else {
        badge.innerHTML = `⚪ <b>FACTORY DEFAULTS</b> · Vanilla game balance active`;
        badge.style.color = '#9aaec9';
        badge.style.borderColor = '#3d4e6b';
      }
    }

    showFeedback(msg, color = '#33ff88') {
      const el = document.getElementById('dev-feedback-banner');
      if (!el) return;
      el.textContent = msg;
      el.style.color = color;
      el.style.display = 'block';
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = setTimeout(() => {
        el.style.display = 'none';
      }, 5000);
    }
  }

  window.BTW.DevSettings = new DevSettingsManager();
  window.BTW.GameConfig = DEFAULT_CONFIG;

  // Initialize once DOM is ready or BTW is initialized
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.BTW.DevSettings.init());
  } else {
    window.BTW.DevSettings.init();
  }
})();
