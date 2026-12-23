// Block Tank Wars - Battle Simulator / Sandbox Arena Mode
// Allows placing any tanks (Player Tanks 1-9 & All AI Enemy Tanks) on Team Red vs Team Blue
// and simulates autonomous team-based combat with spectator camera & live scoreboard.

window.BTW = window.BTW || {};

(function () {
  'use strict';

  class BattleSimulator {
    constructor(game) {
      this.game = game;
      this.state = 'placement'; // 'placement' | 'simulating' | 'paused' | 'gameover'
      this.selectedTeam = 'red'; // 'red' | 'blue'
      this.selectedCategory = 'player'; // 'player' | 'enemy' | 'obstacle'
      this.selectedUnitKey = 'rookie';
      this.selectedVariantId = null;
      this.customVariants = this.loadCustomVariants();
      this.customizingUnit = null;
      
      this.placedUnits = []; // { id, key, category, team, x, z, bodyAngle, turretAngle, def }
      this.placedObstacles = new Map(); // key `${col},${row}` => { col, row, type, char, def }
      this.nextUnitId = 1;
      
      this.activeSim = null;
      this.simSpeed = 1.0;
      this.simTime = 0;
      this.simMode = 'standard'; // 'standard' | 'tactical' | 'squad'
      this.defenderStance = 'hold'; // 'hold' | 'patrol' (for defending team in Squad mode)
      this.selectedSquadNum = 1; // 1..10 (for attacking Red squads)
      this.rlPolicy = {
        redMoveAggro: 0.731,
        redFlankWeight: 0.526,
        redRetreatHpRatio: 0.366,
        redStackDist: 4.86,
        redSepRadius: 2.324,
        redSepForce: 4.383,
        redAimAggro: 0.147,
        redBreachDist: 2.905,
        blueCardinalWeight: 9.186,
        blueOpenWeight: 1.338,
        blueMateSpreadPenalty: 5.138,
        bluePatrolSpeed: 0.707,
        blueEngageFlank: 0.579,
        blueHoldHomeRange: 1.197,
        blueReevalInterval: 2.007
      };
      this.isDeleteMode = false;
      
      // Camera
      this.camTargetX = 47.5;
      this.camTargetZ = 27.5;
      this.camDist = 65.0;
      this.camPitch = 0.95; // radians from horizontal
      this.camYaw = 0;
      this.camMode = 'orbit'; // 'orbit' | 'topdown'
      
      // Mouse & Raycasting
      this.mouseWorld = { x: 47.5, z: 27.5, valid: false };
      this.isMouseDown = false;
      this.isDraggingCam = false;
      this.dragStartX = 0;
      this.dragStartY = 0;
      this.lastMouseX = 0;
      this.lastMouseY = 0;
      
      // Selected map - default to colossal_warzone if available, else first map
      const mpMaps = (window.BTW.Data && window.BTW.Data.MP_MAPS) || [];
      const colossal = mpMaps.find(m => m.id === 'colossal_warzone');
      this.currentMapDef = colossal || mpMaps[0] || null;
      
      // Keyboard pan
      this.keys = {};
      
      // Setup unit definitions list
      this.initUnitCatalog();
    }

    initUnitCatalog() {
      this.playerUnits = [];
      this.enemyUnits = [];
      this.obstacleUnits = [
        {
          key: 'steel',
          name: 'Steel Wall',
          category: 'obstacle',
          char: '#',
          icon: '🧱',
          weaponLabel: 'INDESTRUCTIBLE',
          hp: '∞',
          damage: 0,
          color: '#6c7a89',
          desc: 'Blocks tanks & bullets'
        },
        {
          key: 'brick',
          name: 'Brick Wall',
          category: 'obstacle',
          char: '=',
          icon: '🧱',
          weaponLabel: 'DESTRUCTIBLE',
          hp: 60,
          damage: 0,
          color: '#b35432',
          desc: 'Blocks shots, breaks after damage'
        },
        {
          key: 'crate',
          name: 'Supply Crate',
          category: 'obstacle',
          char: 'C',
          icon: '📦',
          weaponLabel: 'CRATE LOOT',
          hp: 35,
          damage: 0,
          color: '#9e7846',
          desc: 'Drops shield/health/boosts'
        },
        {
          key: 'barrel',
          name: 'Explosive Barrel',
          category: 'obstacle',
          char: 'X',
          icon: '🛢️',
          weaponLabel: 'EXPLOSIVE HAZARD',
          hp: 25,
          damage: 120,
          color: '#e63946',
          desc: 'Explodes & chains on hit'
        },
        {
          key: 'water',
          name: 'Water Trench',
          category: 'obstacle',
          char: '~',
          icon: '🌊',
          weaponLabel: 'TRENCH CANAL',
          hp: '∞',
          damage: 0,
          color: '#2a9d8f',
          desc: 'Blocks tanks, bullets fly over'
        },
        {
          key: 'bunker_slit',
          name: 'Bunker Port',
          category: 'obstacle',
          char: 'B',
          icon: '🛡️',
          weaponLabel: 'ONE-WAY SLIT',
          hp: 2500,
          damage: 0,
          color: '#fbbf24',
          desc: 'One-way firing hole block for selected team (60° arc)'
        },
        {
          key: 'bunker_structure',
          name: 'Full Bunker',
          category: 'obstacle',
          char: 'U',
          icon: '🏰',
          weaponLabel: 'BUNKER STRUCTURE',
          hp: 2500,
          damage: 0,
          color: '#d97706',
          desc: 'Places a complete bunker (firing port + armored side walls)'
        }
      ];

      const tanks = (window.BTW.Data && window.BTW.Data.TANKS) || [];
      tanks.forEach((t) => {
        this.playerUnits.push({
          key: t.id,
          name: t.name,
          category: 'player',
          weaponLabel: t.weaponLabel || 'Cannon',
          weaponType: t.weaponType || 'cannon',
          hullColor: t.hullColor,
          trimColor: t.trimColor,
          turretColor: t.turretColor,
          hp: t.baseHp || 120,
          damage: t.baseDamage || 28,
          fireRate: t.baseFireRate || 1.5,
          speed: t.baseSpeed || 3.8,
          scale: t.scale || 1.0,
          hullStyle: t.hullStyle || 'standard',
          def: t
        });
      });

      const enemies = (window.BTW.Data && window.BTW.Data.ENEMIES) || {};
      for (const code in enemies) {
        const e = enemies[code];
        this.enemyUnits.push({
          key: code,
          name: e.name,
          category: 'enemy',
          weaponLabel: e.weaponType ? e.weaponType.toUpperCase() : 'CANNON',
          weaponType: e.weaponType || 'cannon',
          hullColor: e.hullColor,
          trimColor: e.trimColor,
          turretColor: e.turretColor,
          hp: e.hp,
          damage: e.damage,
          fireRate: e.fireRate,
          speed: e.speed,
          scale: e.scale || 1.0,
          hullStyle: e.hullStyle || 'standard',
          isBoss: !!e.isBoss,
          def: e
        });
      }

      const sup = (window.BTW.Data && window.BTW.Data.SUPPORT_TANKS) || {};
      for (const sKey of ['bunker_builder', 'wall_builder']) {
        const b = sup[sKey];
        if (!b) continue;
        this.enemyUnits.push({
          key: b.id,
          name: b.name,
          category: 'enemy',
          role: b.role,
          weaponLabel: b.weaponLabel || 'COVER ENGINEER',
          weaponType: b.weaponType || 'cannon',
          hullColor: b.hullColor,
          trimColor: b.trimColor,
          turretColor: b.turretColor,
          hp: b.hp,
          damage: b.damage,
          fireRate: b.fireRate,
          speed: b.speed,
          scale: b.scale || 1.0,
          hullStyle: b.hullStyle || 'standard',
          isBoss: false,
          def: b
        });
      }
    }

    getUnitDef(category, key) {
      if (category === 'obstacle') {
        return this.obstacleUnits.find((u) => u.key === key) || this.obstacleUnits[0];
      }
      if (category === 'player') {
        return this.playerUnits.find((u) => u.key === key) || this.playerUnits[0];
      }
      return this.enemyUnits.find((u) => u.key === key) || this.enemyUnits[0];
    }

    loadCustomVariants() {
      try {
        const raw = localStorage.getItem('btw_sim_tank_variants_v1');
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        return [];
      }
    }

    saveCustomVariants() {
      try {
        localStorage.setItem('btw_sim_tank_variants_v1', JSON.stringify(this.customVariants || []));
      } catch (e) {}
    }

    getVariantsForUnit(category, key) {
      return (this.customVariants || []).filter((v) => v.category === category && v.baseKey === key);
    }

    computeVariantStats(baseDef, upgrades = {}) {
      const hpLv = Number(upgrades.hpLevel || 0);
      const dmgLv = Number(upgrades.dmgLevel || 0);
      const rofLv = Number(upgrades.rofLevel || 0);
      const spdLv = Number(upgrades.spdLevel || 0);
      const rngLv = Number(upgrades.rangeLevel || 0);
      const bncLv = Number(upgrades.bounceLevel || 0);

      const tt = window.BTW && window.BTW.TechTrees;
      const parts = upgrades.techParts || {};
      const gunNode = tt && parts.gun ? tt.NODE_MAP[parts.gun] : null;
      const armorNode = tt && parts.armor ? tt.NODE_MAP[parts.armor] : null;
      const turretNode = tt && parts.turret ? tt.NODE_MAP[parts.turret] : null;
      const engineNode = tt && parts.engine ? tt.NODE_MAP[parts.engine] : null;
      const treadNode = tt && parts.tread ? tt.NODE_MAP[parts.tread] : null;

      const gunS = (gunNode && gunNode.stats) || { damage: 25, shotSpeed: 1, fireRate: 1.5 };
      const armorS = (armorNode && armorNode.stats) || { health: 10, damageReduction: 0, reflectionChance: 0, speedPct: -10 };
      const turretS = (turretNode && turretNode.stats) || { damage: 10, critChance: 0.01, critDamage: 0.20, speedPct: 0 };
      const engineS = (engineNode && engineNode.stats) || { speed: 1.5, health: 10 };
      const treadS = (treadNode && treadNode.stats) || { speed: 0 };

      const effectsSet = new Set();
      [gunNode, armorNode, turretNode, engineNode, treadNode].forEach((node) => {
        if (node && node.expandedEffects) {
          node.expandedEffects.forEach((eff) => effectsSet.add(eff));
        } else if (node && node.effects && tt && tt.expandEffects) {
          tt.expandEffects(node.effects).forEach((eff) => effectsSet.add(eff));
        }
      });
      const effects = [...effectsSet];

      const bonusHp = Math.max(0, (armorS.health || 10) - 10) + Math.max(0, (engineS.health || 10) - 10);
      const bonusDmg = ((gunS.damage || 25) - 25) + ((turretS.damage || 10) - 10);
      const rofScale = (gunS.fireRate || 1.5) / 1.5;
      const pctSum = (turretS.speedPct != null ? turretS.speedPct : 0) + ((armorS.speedPct != null ? armorS.speedPct : -10) + 10);
      const spdScale = Math.max(0.5, 1 + ((treadS.speed || 0) + ((engineS.speed || 1.5) - 1.5) + pctSum) / 100);

      const hp = Math.round(((baseDef.hp || 100) + bonusHp) * (1 + hpLv * 0.15));
      const damage = Math.max(1, Math.round(((baseDef.damage || 25) + bonusDmg) * (1 + dmgLv * 0.15)));
      const fireRate = +((baseDef.fireRate || 1.2) * rofScale * (1 + rofLv * 0.12)).toFixed(2);
      const speed = +((baseDef.speed || 3.5) * spdScale * (1 + spdLv * 0.10)).toFixed(2);
      const baseRange = (baseDef.def && baseDef.def.range) || 9.5;
      const range = +(baseRange * (1 + rngLv * 0.10)).toFixed(1);
      const baseBounces = (baseDef.def && baseDef.def.bounces) || 0;
      const techBounces = effects.includes('Ricochet II') ? 3 : (effects.includes('Ricochet') ? 2 : 0);
      const bounces = baseBounces + bncLv + techBounces;

      return {
        hp,
        damage,
        fireRate,
        speed,
        range,
        bounces,
        bulletSpeedMult: gunS.shotSpeed || 1.0,
        damageReduction: armorS.damageReduction || 0,
        reflectionChance: armorS.reflectionChance || 0,
        critChance: turretS.critChance || 0,
        critDamage: 1.0 + (turretS.critDamage || 0.2),
        techParts: Object.assign({}, parts),
        effects
      };
    }

    getEffectiveUnitDef(category, key, variantId = null) {
      const baseDef = this.getUnitDef(category, key);
      if (!variantId || category === 'obstacle') return baseDef;
      const variant = (this.customVariants || []).find((v) => v.id === variantId && v.category === category && v.baseKey === key);
      if (!variant) return baseDef;

      const stats = this.computeVariantStats(baseDef, variant.upgrades);
      return Object.assign({}, baseDef, {
        name: variant.name || baseDef.name,
        hp: stats.hp,
        damage: stats.damage,
        fireRate: stats.fireRate,
        speed: stats.speed,
        variantId: variant.id,
        variantName: variant.name,
        techParts: stats.techParts,
        effects: stats.effects,
        damageReduction: stats.damageReduction,
        reflectionChance: stats.reflectionChance,
        critChance: stats.critChance,
        critDamage: stats.critDamage,
        bulletSpeedMult: stats.bulletSpeedMult,
        def: Object.assign({}, baseDef.def || {}, {
          range: stats.range,
          bounces: stats.bounces,
          effects: stats.effects,
          equippedParts: stats.techParts,
          damageReduction: stats.damageReduction,
          reflectionChance: stats.reflectionChance,
          critChance: stats.critChance,
          critDamage: stats.critDamage,
          bulletSpeedMult: stats.bulletSpeedMult
        })
      });
    }

    open() {
      this.state = 'placement';
      this.simSpeed = 1.0;
      this.simTime = 0;
      this.keys = {};
      this.isMouseDown = false;
      this.isDraggingCam = false;
      
      if (!this.currentMapDef && window.BTW.Data && window.BTW.Data.MP_MAPS) {
        const mpMaps = window.BTW.Data.MP_MAPS;
        this.currentMapDef = mpMaps.find(m => m.id === 'colossal_warzone') || mpMaps[0];
      }

      this.centerCameraOnMap();
      this.buildUI();
      this.bindInput();
      
      // Update screen
      this.game.showScreen('simulator');
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => this.positionSquadSelector());
      }
      window.BTW.Audio.uiClick();
    }

    centerCameraOnMap() {
      if (this.currentMapDef && this.currentMapDef.map) {
        const rows = this.currentMapDef.map.length;
        const cols = this.currentMapDef.map[0].length;
        this.camTargetX = cols * 0.5;
        this.camTargetZ = rows * 0.5;
        this.camDist = Math.max(rows, cols) * 0.95;
      } else {
        this.camTargetX = 47.5;
        this.camTargetZ = 27.5;
        this.camDist = 80.0;
      }
      this.camPitch = 0.95;
      this.camYaw = 0;
    }

    resetCamera() {
      this.centerCameraOnMap();
      if (this.camMode === 'topdown') {
        this.camPitch = 1.50;
      }
      if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.uiClick === 'function') {
        window.BTW.Audio.uiClick();
      }
    }

    buildUI() {
      let screen = document.getElementById('screen-simulator');
      if (!screen) {
        screen = document.createElement('div');
        screen.id = 'screen-simulator';
        screen.className = 'screen';
        document.getElementById('game-container').appendChild(screen);
      }
      screen.style.display = 'flex';

      const commanderName = (this.game && this.game.saveData && this.game.saveData.playerName) || 'COMMANDER';
      const lvlNum = (this.game && typeof this.game.getPlayerProgression === 'function')
        ? this.game.getPlayerProgression().level
        : 1;

      screen.innerHTML = `
        <div class="sim-top-stack">
        <div id="sim-top-bar" class="sim-top-bar">
          <div class="sim-top-left">
            <div class="sim-profile-pill" id="sim-profile-pill" title="Commander Profile">
              <span class="sim-profile-name">${commanderName}</span>
              <span class="sim-profile-lvl">LvL ${lvlNum}</span>
            </div>

            <div class="sim-counters" id="sim-unit-count">
              <div class="sim-team-counter team-red" id="counter-red">
                <span class="team-dot red-dot"></span>
                <b id="count-red-num">0</b>
                <span id="count-red-pct" class="sim-count-pct" style="display:none;">100%</span>
              </div>
              <div class="sim-vs-divider">VS</div>
              <div class="sim-team-counter team-blue" id="counter-blue">
                <span class="team-dot blue-dot"></span>
                <b id="count-blue-num">0</b>
                <span id="count-blue-pct" class="sim-count-pct" style="display:none;">100%</span>
              </div>
            </div>
          </div>

          <div class="sim-top-actions">
            <button id="sim-btn-mode" class="btn btn-sm sim-compact-btn ${this.simMode === 'squad' ? 'btn-green' : (this.simMode === 'tactical' ? 'btn-blue' : 'btn-dark')}" title="Toggle Simulator Mode: Standard vs Tactical Elite vs Squad CQB">${this.simMode === 'squad' ? '🎯 SQUAD' : (this.simMode === 'tactical' ? '⚡ ELITE' : '⚙️ STD')}</button>
            <button id="sim-btn-map" class="btn btn-dark btn-sm sim-icon-btn" title="Select Arena Map">🗺️</button>
            <button id="sim-btn-saves" class="btn btn-dark btn-sm sim-icon-btn" title="Save / Load Battle Setups (10 Slots)">💾</button>
            <button id="sim-btn-delete" class="btn btn-dark btn-sm sim-icon-btn" title="Selective Delete Mode (Click or Drag to Remove)">🧹</button>
            <button id="sim-btn-clear" class="btn btn-dark btn-sm sim-icon-btn" title="Clear all placed units">🗑️</button>
            <button id="sim-btn-reset-cam-top" class="btn btn-dark btn-sm sim-icon-btn" title="Reset Camera (R)">🎯</button>
            <button id="sim-btn-speed" class="btn btn-dark btn-sm sim-compact-btn" style="display:none;" title="Simulation Speed">⏩ 1X</button>
            <button id="sim-btn-play" class="btn btn-green btn-sm btn-pulse sim-play-btn" title="Start Battle">⚔️ FIGHT</button>
            <button id="sim-btn-reset" class="btn btn-gold btn-sm sim-compact-btn" style="display:none;" title="Return to Placement">✏️ EDIT</button>
            <button id="sim-btn-pause-top" class="btn btn-dark btn-sm sim-icon-btn" title="Pause / Menu">⏸️</button>
          </div>
        </div>
        </div>

        <!-- Map Selection Panel Modal -->
        <div id="sim-map-modal" class="sim-victory-modal" style="display:none;">
          <div class="sim-map-panel-card">
            <div class="sim-map-panel-header">
              <h3>🗺️ SELECT ARENA MAP</h3>
              <button id="sim-map-close" class="btn btn-dark btn-sm" title="Close">✕</button>
            </div>
            <div id="sim-map-grid" class="sim-map-grid"></div>
          </div>
        </div>

        <!-- 10-Slot Save / Load Battle Setup Modal -->
        <div id="sim-saves-modal" class="sim-victory-modal" style="display:none;">
          <div class="sim-map-panel-card" style="max-width:560px; width:94%;">
            <div class="sim-map-panel-header">
              <h3>💾 SIM SAVES (10 SLOTS)</h3>
              <button id="sim-saves-close" class="btn btn-dark btn-sm" title="Close">✕</button>
            </div>
            <div id="sim-saves-list" style="display:flex; flex-direction:column; gap:7px; max-height:62vh; overflow-y:auto; padding:4px 2px;"></div>
          </div>
        </div>

        <!-- Pause / Menu Modal -->
        <div id="sim-pause-modal" class="sim-victory-modal" style="display:none;">
          <div class="sim-pause-card">
            <h2>SIMULATOR PAUSED</h2>
            <p id="sim-pause-sub">Choose an action below.</p>
            <div class="sim-victory-actions">
              <button id="sim-pause-resume" class="btn btn-green">▶️ RESUME</button>
              <button id="sim-pause-edit" class="btn btn-gold" style="display:none;">✏️ EDIT PLACEMENT</button>
              <button id="sim-pause-menu" class="btn btn-red">🏠 RETURN TO MENU</button>
            </div>
          </div>
        </div>

        <!-- Victory Banner Overlay -->
        <div id="sim-victory-modal" class="sim-victory-modal" style="display:none;">
          <div class="sim-victory-card">
            <h1 id="sim-victory-title">TEAM RED VICTORIOUS!</h1>
            <p id="sim-victory-desc">The enemy army has been completely destroyed.</p>
            <div class="sim-victory-stats" id="sim-victory-stats"></div>
            <div class="sim-victory-actions">
              <button id="sim-vic-rematch" class="btn btn-green">🔄 REMATCH</button>
              <button id="sim-vic-edit" class="btn btn-gold">✏️ EDIT PLACEMENT</button>
              <button id="sim-vic-menu" class="btn btn-dark">MAIN MENU</button>
            </div>
          </div>
        </div>

        <!-- Large Tank Upgrade Customization Panel -->
        <div id="sim-customize-modal" class="sim-customize-modal" style="display:none;">
          <div class="sim-customize-card">
            <div class="sim-customize-header">
              <div class="sim-customize-title-wrap">
                <span class="sim-badge">TANK UPGRADE LAB</span>
                <h2 id="sim-cust-title">M1 ROOKIE</h2>
                <span id="sim-cust-weapon" class="sim-cust-weapon-tag">CANNON</span>
              </div>
              <button id="sim-cust-close" class="btn btn-dark btn-sm" title="Close">✕</button>
            </div>

            <div class="sim-customize-body">
              <div class="sim-cust-name-row">
                <label for="sim-cust-name">VARIANT NAME</label>
                <input id="sim-cust-name" type="text" maxlength="26" placeholder="e.g. Heavy Mk II" />
              </div>

              <div class="sim-cust-sliders">
                <div class="sim-cust-row">
                  <div class="sim-cust-label"><span>HULL PLATING (HP)</span><b id="sim-cust-val-hp">TIER 0</b></div>
                  <input id="sim-cust-hp" type="range" min="0" max="10" step="1" value="0" />
                </div>
                <div class="sim-cust-row">
                  <div class="sim-cust-label"><span>WEAPON OVERBORE (DMG)</span><b id="sim-cust-val-dmg">TIER 0</b></div>
                  <input id="sim-cust-dmg" type="range" min="0" max="10" step="1" value="0" />
                </div>
                <div class="sim-cust-row">
                  <div class="sim-cust-label"><span>AUTO-LOADER (FIRE RATE)</span><b id="sim-cust-val-rof">TIER 0</b></div>
                  <input id="sim-cust-rof" type="range" min="0" max="10" step="1" value="0" />
                </div>
                <div class="sim-cust-row">
                  <div class="sim-cust-label"><span>TURBO DRIVETRAIN (SPEED)</span><b id="sim-cust-val-spd">TIER 0</b></div>
                  <input id="sim-cust-spd" type="range" min="0" max="10" step="1" value="0" />
                </div>
                <div class="sim-cust-row">
                  <div class="sim-cust-label"><span>OPTICS & BARREL (RANGE)</span><b id="sim-cust-val-rng">TIER 0</b></div>
                  <input id="sim-cust-rng" type="range" min="0" max="5" step="1" value="0" />
                </div>
                <div class="sim-cust-row">
                  <div class="sim-cust-label"><span>RICOCHET SHELLS (BOUNCES)</span><b id="sim-cust-val-bnc">+0</b></div>
                  <input id="sim-cust-bnc" type="range" min="0" max="3" step="1" value="0" />
                </div>
              </div>

              <div id="sim-cust-tech-trees" class="sim-cust-tech-trees">
                <div class="sim-cust-tech-header">ITEM TECH TREES (5 SUBSYSTEMS)</div>
                <div class="sim-cust-tech-grid">
                  <div class="sim-cust-tech-slot">
                    <label for="sim-cust-tt-gun">GUN TREE</label>
                    <select id="sim-cust-tt-gun"></select>
                  </div>
                  <div class="sim-cust-tech-slot">
                    <label for="sim-cust-tt-armor">ARMOR TREE</label>
                    <select id="sim-cust-tt-armor"></select>
                  </div>
                  <div class="sim-cust-tech-slot">
                    <label for="sim-cust-tt-turret">TURRET TREE</label>
                    <select id="sim-cust-tt-turret"></select>
                  </div>
                  <div class="sim-cust-tech-slot">
                    <label for="sim-cust-tt-engine">ENGINE TREE</label>
                    <select id="sim-cust-tt-engine"></select>
                  </div>
                  <div class="sim-cust-tech-slot">
                    <label for="sim-cust-tt-tread">TREAD TREE</label>
                    <select id="sim-cust-tt-tread"></select>
                  </div>
                </div>
                <div id="sim-cust-tech-effects" class="sim-cust-tech-effects"></div>
              </div>

              <div id="sim-cust-preview" class="sim-cust-preview"></div>
            </div>

            <div class="sim-customize-footer">
              <button id="sim-cust-clear-all" class="btn btn-red">🗑️ CLEAR ALL VARIANTS (0)</button>
              <div class="sim-customize-footer-right">
                <button id="sim-cust-cancel" class="btn btn-dark">CANCEL</button>
                <button id="sim-cust-save" class="btn btn-green">💾 SAVE VARIANT</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Bottom Placement Drawer -->
        <div id="sim-drawer" class="sim-drawer">
          <div class="sim-drawer-header">
            <div class="sim-drawer-controls-row">
              <div class="team-toggle-group">
                <button id="tab-team-red" class="team-toggle-btn active-red">
                  <span class="team-dot red-dot"></span> RED
                </button>
                <button id="tab-team-blue" class="team-toggle-btn">
                  <span class="team-dot blue-dot"></span> BLUE
                </button>
              </div>

              <div class="category-toggle-group">
                <button id="tab-cat-player" class="cat-btn active-cat">MY TANKS</button>
                <button id="tab-cat-enemy" class="cat-btn">ENEMIES</button>
                <button id="tab-cat-obstacle" class="cat-btn">🧱 OBSTACLES</button>
              </div>

              <div class="sim-squad-toggle-group" id="sim-squad-toggle-group" style="display:${this.simMode === 'squad' && this.selectedTeam === 'red' ? 'flex' : 'none'};" title="Select Red Squad (First tank placed in each squad is Commander)">
                <div class="sim-squad-selector" id="sim-squad-selector">
                  <svg class="sim-sq-corner tl" viewBox="0 0 12 12" fill="none"><path d="M1 11 L1 4 L4 1 L11 1" stroke="#f87171" stroke-width="2" stroke-linecap="square"/></svg>
                  <svg class="sim-sq-corner tr" viewBox="0 0 12 12" fill="none"><path d="M1 1 L8 1 L11 4 L11 11" stroke="#f87171" stroke-width="2" stroke-linecap="square"/></svg>
                  <svg class="sim-sq-corner bl" viewBox="0 0 12 12" fill="none"><path d="M1 1 L1 8 L4 11 L11 11" stroke="#f87171" stroke-width="2" stroke-linecap="square"/></svg>
                  <svg class="sim-sq-corner br" viewBox="0 0 12 12" fill="none"><path d="M11 1 L11 8 L8 11 L1 11" stroke="#f87171" stroke-width="2" stroke-linecap="square"/></svg>
                </div>
                ${[1,2,3,4,5,6,7,8,9,10].map((n) => `<button type="button" class="sim-squad-btn ${(this.selectedSquadNum || 1) === n ? 'active-squad' : ''}" data-squad-num="${n}">${n}</button>`).join('')}
              </div>

              <div class="category-toggle-group" id="sim-stance-toggle-group" style="display:${this.simMode === 'squad' && this.selectedTeam === 'blue' ? 'flex' : 'none'};" title="Defender Behavior (Blue Team in Squad Mode)">
                <button id="tab-stance-hold" class="cat-btn ${this.defenderStance === 'hold' ? 'active-cat' : ''}">🛡️ HOLD</button>
                <button id="tab-stance-patrol" class="cat-btn ${this.defenderStance === 'patrol' ? 'active-cat' : ''}">🚶 PATROL</button>
              </div>
            </div>
          </div>

          <div id="sim-palette" class="sim-palette"></div>
        </div>
      `;

      this.renderPalette();
      this.updateCounts();
      this.attachUIEvents();
      this.updateStanceSwitchUI();
    }

    renderPalette() {
      const pal = document.getElementById('sim-palette');
      if (!pal) return;

      if (this.selectedCategory === 'obstacle') {
        pal.innerHTML = '';
        this.obstacleUnits.forEach((u) => {
          const card = document.createElement('div');
          const isSelected = u.key === this.selectedUnitKey;
          card.className = `sim-unit-card ${isSelected ? 'selected' : ''} category-obstacle`;
          card.dataset.key = u.key;
          card.dataset.cat = u.category;

          const colorSwatch = u.color || '#666';
          card.innerHTML = `
            <div class="unit-color-badge" style="background:${colorSwatch}; border-color:#fff; display:flex; align-items:center; justify-content:center; font-size:11px;">
              ${u.icon || '🧱'}
            </div>
            <div class="unit-card-info">
              <div class="unit-card-name">${u.name}</div>
              <div class="unit-card-stats">
                <span>HP: ${u.hp}</span> • <span>${u.weaponLabel}</span>
              </div>
            </div>
          `;

          card.addEventListener('click', () => {
            this.setDeleteMode(false);
            this.selectedUnitKey = u.key;
            this.selectedCategory = 'obstacle';
            window.BTW.Audio.uiClick();
            this.renderPalette();
          });

          pal.appendChild(card);
        });
        return;
      }

      const units = this.selectedCategory === 'player' ? this.playerUnits : this.enemyUnits;
      pal.innerHTML = '';

      units.forEach((u) => {
        const variants = this.getVariantsForUnit(u.category, u.key);
        const isBaseSelected = u.key === this.selectedUnitKey && !this.selectedVariantId;
        const isGroupExpanded = u.key === this.selectedUnitKey;

        const card = document.createElement('div');
        card.className = `sim-unit-card ${isBaseSelected ? 'selected' : ''} team-${this.selectedTeam}`;
        card.dataset.key = u.key;
        card.dataset.cat = u.category;

        const colorSwatch = u.hullColor || '#555';
        card.innerHTML = `
          <button class="sim-unit-settings-btn" title="Customize & Save Variants">⚙</button>
          <div class="unit-color-badge" style="background:${colorSwatch}; border-color:${u.turretColor || '#aaa'};"></div>
          <div class="unit-card-info">
            <div class="unit-card-name">${u.name}${variants.length > 0 ? ` <span class="sim-var-count">★${variants.length}</span>` : ''}</div>
            <div class="unit-card-stats">
              <span>HP: ${u.hp}</span> • <span>DMG: ${u.damage}</span> • <span>${u.weaponLabel}</span>
            </div>
          </div>
        `;

        const gearBtn = card.querySelector('.sim-unit-settings-btn');
        if (gearBtn) {
          gearBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            window.BTW.Audio.uiClick();
            this.openTankCustomizeModal(u);
          });
        }

        card.addEventListener('click', () => {
          this.setDeleteMode(false);
          this.selectedUnitKey = u.key;
          this.selectedCategory = u.category;
          this.selectedVariantId = null;
          window.BTW.Audio.uiClick();
          this.renderPalette();
        });

        pal.appendChild(card);

        // When this tank is clicked/selected, bring up all saved variants to the right side of the main tank button
        if (isGroupExpanded && variants.length > 0) {
          variants.forEach((v) => {
            const stats = this.computeVariantStats(u, v.upgrades);
            const vCard = document.createElement('div');
            const isVarSelected = this.selectedUnitKey === u.key && this.selectedVariantId === v.id;
            vCard.className = `sim-unit-card sim-variant-card ${isVarSelected ? 'selected' : ''} team-${this.selectedTeam}`;
            vCard.dataset.key = u.key;
            vCard.dataset.variantId = v.id;
            vCard.innerHTML = `
              <div class="unit-color-badge" style="background:${colorSwatch}; border-color:#ffd166;"></div>
              <div class="unit-card-info">
                <div class="unit-card-name">★ ${v.name}</div>
                <div class="unit-card-stats">
                  <span>HP: ${stats.hp}</span> • <span>DMG: ${stats.damage}</span> • <span>ROF: ${stats.fireRate}</span>
                </div>
              </div>
            `;
            vCard.addEventListener('click', () => {
              this.selectedUnitKey = u.key;
              this.selectedCategory = u.category;
              this.selectedVariantId = v.id;
              window.BTW.Audio.uiClick();
              this.renderPalette();
            });
            pal.appendChild(vCard);
          });
        }
      });
    }

    updateCounts() {
      const redCount = this.placedUnits.filter((u) => u.team === 'red').length;
      const blueCount = this.placedUnits.filter((u) => u.team === 'blue').length;
      
      const rNum = document.getElementById('count-red-num');
      const bNum = document.getElementById('count-blue-num');
      if (rNum) rNum.textContent = redCount;
      if (bNum) bNum.textContent = blueCount;
    }

    updateModeButtonUI() {
      const btnMode = document.getElementById('sim-btn-mode');
      if (btnMode) {
        const isTactical = this.simMode === 'tactical';
        const isSquad = this.simMode === 'squad';
        btnMode.textContent = isSquad ? '🎯 SQUAD' : (isTactical ? '⚡ ELITE' : '⚙️ STD');
        btnMode.classList.toggle('btn-green', isSquad);
        btnMode.classList.toggle('btn-blue', isTactical);
        btnMode.classList.toggle('btn-dark', !isTactical && !isSquad);
      }
      this.updateStanceSwitchUI();
    }

    positionSquadSelector() {
      const sqGrp = document.getElementById('sim-squad-toggle-group');
      const selBox = document.getElementById('sim-squad-selector');
      if (!sqGrp || !selBox || this.simMode !== 'squad' || this.selectedTeam !== 'red') return;
      const activeBtn = sqGrp.querySelector('.sim-squad-btn.active-squad') || sqGrp.querySelector('.sim-squad-btn');
      if (!activeBtn || activeBtn.offsetWidth <= 0) return;
      const pad = 4;
      selBox.style.width = `${activeBtn.offsetWidth + pad * 2}px`;
      selBox.style.height = `${activeBtn.offsetHeight + pad * 2}px`;
      selBox.style.transform = `translate3d(${activeBtn.offsetLeft - pad}px, ${activeBtn.offsetTop - pad}px, 0)`;
    }

    updateStanceSwitchUI() {
      const isSquadMode = this.simMode === 'squad';
      const grp = document.getElementById('sim-stance-toggle-group');
      if (grp) grp.style.display = (isSquadMode && this.selectedTeam === 'blue') ? 'flex' : 'none';
      const sqGrp = document.getElementById('sim-squad-toggle-group');
      if (sqGrp) {
        sqGrp.style.display = (isSquadMode && this.selectedTeam === 'red') ? 'flex' : 'none';
        sqGrp.querySelectorAll('.sim-squad-btn').forEach((b) => {
          const n = parseInt(b.dataset.squadNum, 10);
          b.classList.toggle('active-squad', n === (this.selectedSquadNum || 1));
        });
        this.positionSquadSelector();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => this.positionSquadSelector());
        }
      }
      const btnHold = document.getElementById('tab-stance-hold');
      const btnPatrol = document.getElementById('tab-stance-patrol');
      if (btnHold) btnHold.classList.toggle('active-cat', this.defenderStance === 'hold');
      if (btnPatrol) btnPatrol.classList.toggle('active-cat', this.defenderStance === 'patrol');
    }

    openTankCustomizeModal(u) {
      if (!u || u.category === 'obstacle') return;
      this.customizingUnit = u;
      const modal = document.getElementById('sim-customize-modal');
      if (!modal) return;

      const titleEl = document.getElementById('sim-cust-title');
      const weaponEl = document.getElementById('sim-cust-weapon');
      const nameInput = document.getElementById('sim-cust-name');
      const existingCount = this.getVariantsForUnit(u.category, u.key).length;

      if (titleEl) titleEl.textContent = u.name.toUpperCase();
      if (weaponEl) weaponEl.textContent = (u.weaponLabel || 'CANNON').toUpperCase();
      if (nameInput) nameInput.value = `${u.name} V${existingCount + 1}`;

      ['hp', 'dmg', 'rof', 'spd', 'rng', 'bnc'].forEach((id) => {
        const el = document.getElementById(`sim-cust-${id}`);
        if (el) el.value = '0';
      });

      this.populateCustomizeTechTrees();
      this.updateCustomizePreview();
      modal.style.display = 'flex';
    }

    populateCustomizeTechTrees() {
      const tt = window.BTW && window.BTW.TechTrees;
      if (!tt || !tt.IDS_BY_SUBSYSTEM || !tt.NODE_MAP) return;
      ['gun', 'armor', 'turret', 'engine', 'tread'].forEach((sub) => {
        const sel = document.getElementById(`sim-cust-tt-${sub}`);
        if (!sel) return;
        sel.innerHTML = '';
        const ids = tt.IDS_BY_SUBSYSTEM[sub] || [];
        ids.forEach((id) => {
          const node = tt.NODE_MAP[id];
          if (!node) return;
          const opt = document.createElement('option');
          opt.value = node.id;
          const effStr = (node.effects && node.effects.length > 0) ? ` (${node.effects.join(', ')})` : '';
          opt.textContent = `T${node.tier} · ${node.name} [${node.branch}]${effStr}`;
          sel.appendChild(opt);
        });
        if (ids.length > 0) sel.value = ids[0];
      });
    }

    closeTankCustomizeModal() {
      const modal = document.getElementById('sim-customize-modal');
      if (modal) modal.style.display = 'none';
      this.customizingUnit = null;
    }

    getCustomizeFormUpgrades() {
      const val = (id) => {
        const el = document.getElementById(`sim-cust-${id}`);
        return el ? Number(el.value || 0) : 0;
      };
      const selVal = (sub) => {
        const el = document.getElementById(`sim-cust-tt-${sub}`);
        return el ? el.value : null;
      };
      return {
        hpLevel: val('hp'),
        dmgLevel: val('dmg'),
        rofLevel: val('rof'),
        spdLevel: val('spd'),
        rangeLevel: val('rng'),
        bounceLevel: val('bnc'),
        techParts: {
          gun: selVal('gun'),
          armor: selVal('armor'),
          turret: selVal('turret'),
          engine: selVal('engine'),
          tread: selVal('tread')
        }
      };
    }

    updateCustomizePreview() {
      const u = this.customizingUnit;
      if (!u) return;
      const upg = this.getCustomizeFormUpgrades();
      const stats = this.computeVariantStats(u, upg);

      const setLbl = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
      };
      setLbl('sim-cust-val-hp', `TIER ${upg.hpLevel} (+${upg.hpLevel * 15}%)`);
      setLbl('sim-cust-val-dmg', `TIER ${upg.dmgLevel} (+${upg.dmgLevel * 15}%)`);
      setLbl('sim-cust-val-rof', `TIER ${upg.rofLevel} (+${upg.rofLevel * 12}%)`);
      setLbl('sim-cust-val-spd', `TIER ${upg.spdLevel} (+${upg.spdLevel * 10}%)`);
      setLbl('sim-cust-val-rng', `TIER ${upg.rangeLevel} (+${upg.rangeLevel * 10}%)`);
      setLbl('sim-cust-val-bnc', `+${upg.bounceLevel}`);

      const preview = document.getElementById('sim-cust-preview');
      if (preview) {
        preview.innerHTML = `
          <div class="sim-cust-stat"><span>HP</span><b>${u.hp} → ${stats.hp}</b></div>
          <div class="sim-cust-stat"><span>DAMAGE</span><b>${u.damage} → ${stats.damage}</b></div>
          <div class="sim-cust-stat"><span>FIRE RATE</span><b>${u.fireRate} → ${stats.fireRate}</b></div>
          <div class="sim-cust-stat"><span>SPEED</span><b>${u.speed} → ${stats.speed}</b></div>
          <div class="sim-cust-stat"><span>RANGE</span><b>${stats.range}m</b></div>
          <div class="sim-cust-stat"><span>BOUNCES</span><b>${stats.bounces}</b></div>
        `;
      }

      const techEffEl = document.getElementById('sim-cust-tech-effects');
      if (techEffEl) {
        const tt = window.BTW && window.BTW.TechTrees;
        if (stats.effects && stats.effects.length > 0) {
          techEffEl.innerHTML = stats.effects.map((eff) => {
            const desc = (tt && tt.EFFECT_DESCRIPTIONS && tt.EFFECT_DESCRIPTIONS[eff]) || '';
            return `<span class="sim-cust-eff-chip" title="${desc}">⚡ ${eff}${desc ? `: ${desc}` : ''}</span>`;
          }).join('');
        } else {
          techEffEl.innerHTML = `<span class="sim-cust-eff-empty">No special tech tree effects selected (Tier 1 base parts).</span>`;
        }
      }

      const clearBtn = document.getElementById('sim-cust-clear-all');
      if (clearBtn) {
        const totalVars = (this.customVariants || []).length;
        clearBtn.textContent = `🗑️ CLEAR ALL VARIANTS (${totalVars})`;
        clearBtn.disabled = totalVars === 0;
      }
    }

    saveCurrentVariant() {
      const u = this.customizingUnit;
      if (!u) return;
      const nameInput = document.getElementById('sim-cust-name');
      const existingCount = this.getVariantsForUnit(u.category, u.key).length;
      const rawName = nameInput ? nameInput.value.trim() : '';
      const name = rawName || `${u.name} V${existingCount + 1}`;
      const upgrades = this.getCustomizeFormUpgrades();

      const variant = {
        id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        baseKey: u.key,
        category: u.category,
        name,
        upgrades
      };

      this.customVariants.push(variant);
      this.saveCustomVariants();
      this.selectedCategory = u.category;
      this.selectedUnitKey = u.key;
      this.selectedVariantId = variant.id;
      this.closeTankCustomizeModal();
      this.renderPalette();
      window.BTW.Audio.uiClick();
    }

    clearAllVariants() {
      this.customVariants = [];
      this.selectedVariantId = null;
      this.saveCustomVariants();
      this.updateCustomizePreview();
      this.renderPalette();
      window.BTW.Audio.uiClick();
    }

    attachUIEvents() {
      // Team toggles
      const btnRed = document.getElementById('tab-team-red');
      const btnBlue = document.getElementById('tab-team-blue');
      if (btnRed) {
        btnRed.addEventListener('click', () => {
          this.selectedTeam = 'red';
          btnRed.classList.add('active-red');
          btnBlue.classList.remove('active-blue');
          this.updateStanceSwitchUI();
          window.BTW.Audio.uiClick();
          this.renderPalette();
        });
      }
      if (btnBlue) {
        btnBlue.addEventListener('click', () => {
          this.selectedTeam = 'blue';
          btnBlue.classList.add('active-blue');
          btnRed.classList.remove('active-red');
          this.updateStanceSwitchUI();
          window.BTW.Audio.uiClick();
          this.renderPalette();
        });
      }

      // Defender Stance switch (Hold Position vs Patrol)
      const btnStanceHold = document.getElementById('tab-stance-hold');
      const btnStancePatrol = document.getElementById('tab-stance-patrol');
      if (btnStanceHold) {
        btnStanceHold.addEventListener('click', () => {
          this.defenderStance = 'hold';
          this.updateStanceSwitchUI();
          window.BTW.Audio.uiClick();
        });
      }
      if (btnStancePatrol) {
        btnStancePatrol.addEventListener('click', () => {
          this.defenderStance = 'patrol';
          this.updateStanceSwitchUI();
          window.BTW.Audio.uiClick();
        });
      }
      const sqGrp = document.getElementById('sim-squad-toggle-group');
      if (sqGrp) {
        sqGrp.querySelectorAll('.sim-squad-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.selectedSquadNum = parseInt(btn.dataset.squadNum, 10) || 1;
            this.updateStanceSwitchUI();
            window.BTW.Audio.uiClick();
          });
        });
      }

      // Category toggles
      const tabPlayer = document.getElementById('tab-cat-player');
      const tabEnemy = document.getElementById('tab-cat-enemy');
      const tabObstacle = document.getElementById('tab-cat-obstacle');
      if (tabPlayer) {
        tabPlayer.addEventListener('click', () => {
          this.selectedCategory = 'player';
          this.selectedUnitKey = this.playerUnits[0] ? this.playerUnits[0].key : 'rookie';
          tabPlayer.classList.add('active-cat');
          if (tabEnemy) tabEnemy.classList.remove('active-cat');
          if (tabObstacle) tabObstacle.classList.remove('active-cat');
          window.BTW.Audio.uiClick();
          this.renderPalette();
        });
      }
      if (tabEnemy) {
        tabEnemy.addEventListener('click', () => {
          this.selectedCategory = 'enemy';
          this.selectedUnitKey = this.enemyUnits[0] ? this.enemyUnits[0].key : '1';
          tabEnemy.classList.add('active-cat');
          if (tabPlayer) tabPlayer.classList.remove('active-cat');
          if (tabObstacle) tabObstacle.classList.remove('active-cat');
          window.BTW.Audio.uiClick();
          this.renderPalette();
        });
      }
      if (tabObstacle) {
        tabObstacle.addEventListener('click', () => {
          this.selectedCategory = 'obstacle';
          this.selectedUnitKey = this.obstacleUnits[0] ? this.obstacleUnits[0].key : 'steel';
          tabObstacle.classList.add('active-cat');
          if (tabPlayer) tabPlayer.classList.remove('active-cat');
          if (tabEnemy) tabEnemy.classList.remove('active-cat');
          window.BTW.Audio.uiClick();
          this.renderPalette();
        });
      }

      // Map cycle button
      // Map selection modal
      const btnMap = document.getElementById('sim-btn-map');
      const mapModal = document.getElementById('sim-map-modal');
      const mapClose = document.getElementById('sim-map-close');
      if (btnMap) {
        btnMap.title = this.currentMapDef ? `Map: ${this.currentMapDef.name}` : 'Select Arena Map';
        btnMap.addEventListener('click', () => {
          this.openMapSelectionModal();
          window.BTW.Audio.uiClick();
        });
      }
      if (mapClose && mapModal) {
        mapClose.addEventListener('click', () => {
          mapModal.style.display = 'none';
          window.BTW.Audio.uiClick();
        });
      }
      if (mapModal) {
        mapModal.addEventListener('click', (e) => {
          if (e.target === mapModal) mapModal.style.display = 'none';
        });
      }

      // Mode toggle (Standard -> Tactical Elite -> Squad CQB)
      const btnMode = document.getElementById('sim-btn-mode');
      if (btnMode) {
        btnMode.addEventListener('click', () => {
          const order = ['standard', 'tactical', 'squad'];
          const idx = order.indexOf(this.simMode);
          this.simMode = order[(idx + 1) % order.length];
          this.updateModeButtonUI();
          window.BTW.Audio.uiClick();
          if (this.state === 'simulating' || this.state === 'paused') {
            this.startSimulation();
          }
        });
      }

      // Actions
      const btnPlay = document.getElementById('sim-btn-play');
      if (btnPlay) btnPlay.addEventListener('click', () => this.startSimulation());

      const btnReset = document.getElementById('sim-btn-reset');
      if (btnReset) btnReset.addEventListener('click', () => this.stopSimulation(true));

      const btnDelete = document.getElementById('sim-btn-delete');
      if (btnDelete) {
        btnDelete.addEventListener('click', () => {
          this.setDeleteMode(!this.isDeleteMode);
          window.BTW.Audio.uiClick();
        });
      }

      const btnClear = document.getElementById('sim-btn-clear');
      if (btnClear) {
        btnClear.addEventListener('click', () => {
          this.placedUnits = [];
          if (this.placedObstacles) {
            this.placedObstacles.clear();
          }
          this.updateCounts();
          window.BTW.Audio.uiClick();
        });
      }

      // Top-right Pause / Menu modal
      const btnPauseTop = document.getElementById('sim-btn-pause-top');
      const pauseModal = document.getElementById('sim-pause-modal');
      const pauseResume = document.getElementById('sim-pause-resume');
      const pauseEdit = document.getElementById('sim-pause-edit');
      const pauseMenu = document.getElementById('sim-pause-menu');

      const closePauseModal = (resumeSim = true) => {
        if (pauseModal) pauseModal.style.display = 'none';
        if (resumeSim && this.state === 'paused') {
          this.state = 'simulating';
        }
      };

      if (btnPauseTop) {
        btnPauseTop.addEventListener('click', () => {
          if (this.state === 'simulating') {
            this.state = 'paused';
          }
          if (pauseEdit) {
            pauseEdit.style.display = (this.state === 'paused' || this.state === 'gameover') ? 'inline-block' : 'none';
          }
          if (pauseModal) pauseModal.style.display = 'flex';
          window.BTW.Audio.uiClick();
        });
      }
      if (pauseResume) {
        pauseResume.addEventListener('click', () => {
          closePauseModal(true);
          window.BTW.Audio.uiClick();
        });
      }
      if (pauseEdit) {
        pauseEdit.addEventListener('click', () => {
          closePauseModal(false);
          this.stopSimulation(true);
          window.BTW.Audio.uiClick();
        });
      }
      if (pauseMenu) {
        pauseMenu.addEventListener('click', () => {
          closePauseModal(false);
          this.stopSimulation(false);
          const screen = document.getElementById('screen-simulator');
          if (screen) {
            screen.classList.remove('active');
            screen.style.display = 'none';
          }
          if (typeof this.game.selectMainMenuTab === 'function') {
            this.game.selectMainMenuTab('sim');
          } else {
            this.game.showScreen('menu');
          }
          window.BTW.Audio.uiClick();
        });
      }
      if (pauseModal) {
        pauseModal.addEventListener('click', (e) => {
          if (e.target === pauseModal) closePauseModal(true);
        });
      }

      const btnSpeed = document.getElementById('sim-btn-speed');
      if (btnSpeed) {
        btnSpeed.addEventListener('click', () => {
          if (this.simSpeed === 1.0) this.simSpeed = 2.0;
          else if (this.simSpeed === 2.0) this.simSpeed = 4.0;
          else this.simSpeed = 1.0;
          btnSpeed.textContent = `⏩ ${this.simSpeed}X`;
          window.BTW.Audio.uiClick();
        });
      }

      const btnResetCamTop = document.getElementById('sim-btn-reset-cam-top');
      if (btnResetCamTop) btnResetCamTop.addEventListener('click', () => this.resetCamera());

      const btnSaves = document.getElementById('sim-btn-saves');
      const savesModal = document.getElementById('sim-saves-modal');
      const savesClose = document.getElementById('sim-saves-close');
      if (btnSaves && savesModal) {
        btnSaves.addEventListener('click', () => {
          this.renderSaveSlotsModal();
          savesModal.style.display = 'flex';
          window.BTW.Audio.uiClick();
        });
      }
      if (savesClose && savesModal) {
        savesClose.addEventListener('click', () => {
          savesModal.style.display = 'none';
          window.BTW.Audio.uiClick();
        });
      }
      if (savesModal) {
        savesModal.addEventListener('click', (e) => {
          if (e.target === savesModal) savesModal.style.display = 'none';
        });
      }

      // Victory actions
      const vicRematch = document.getElementById('sim-vic-rematch');
      if (vicRematch) vicRematch.addEventListener('click', () => this.startSimulation());

      const vicEdit = document.getElementById('sim-vic-edit');
      if (vicEdit) vicEdit.addEventListener('click', () => this.stopSimulation(true));

      // Tank Upgrade Customization modal events
      ['hp', 'dmg', 'rof', 'spd', 'rng', 'bnc'].forEach((id) => {
        const slider = document.getElementById(`sim-cust-${id}`);
        if (slider) {
          slider.addEventListener('input', () => this.updateCustomizePreview());
        }
      });

      ['gun', 'armor', 'turret', 'engine', 'tread'].forEach((sub) => {
        const sel = document.getElementById(`sim-cust-tt-${sub}`);
        if (sel) {
          sel.addEventListener('change', () => this.updateCustomizePreview());
        }
      });

      const custClose = document.getElementById('sim-cust-close');
      if (custClose) custClose.addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.closeTankCustomizeModal();
      });

      const custCancel = document.getElementById('sim-cust-cancel');
      if (custCancel) custCancel.addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.closeTankCustomizeModal();
      });

      const custSave = document.getElementById('sim-cust-save');
      if (custSave) custSave.addEventListener('click', () => this.saveCurrentVariant());

      const custClearAll = document.getElementById('sim-cust-clear-all');
      if (custClearAll) custClearAll.addEventListener('click', () => this.clearAllVariants());

      const custModal = document.getElementById('sim-customize-modal');
      if (custModal) {
        custModal.addEventListener('click', (e) => {
          if (e.target === custModal) this.closeTankCustomizeModal();
        });
      }

      const vicMenu = document.getElementById('sim-vic-menu');
      if (vicMenu) {
        vicMenu.addEventListener('click', () => {
          this.stopSimulation(false);
          if (typeof this.game.selectMainMenuTab === 'function') {
            this.game.selectMainMenuTab('play');
          } else {
            this.game.showScreen('menu');
          }
          window.BTW.Audio.uiClick();
        });
      }
    }

    bindInput() {
      if (this._inputBound) return;
      const canvas = document.getElementById('gl-canvas');
      if (!canvas) return;
      this._inputBound = true;

      canvas.addEventListener('contextmenu', (e) => {
        if (this.game.state === 'simulator') {
          e.preventDefault();
        }
      });

      canvas.addEventListener('mousedown', (e) => {
        if (this.game.state !== 'simulator') return;
        this.isMouseDown = true;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.isDraggingCam = (e.button === 2 || e.button === 1 || e.shiftKey);
        this.updateMouseWorld(e);

        if (!this.isDraggingCam && e.button === 0 && this.state === 'placement') {
          this.isDragPlacing = true;
          this.lastPlacedCell = null;
          if (this.isDeleteMode) {
            this.handleDeleteClick();
          } else {
            this.handlePlacementClick();
          }
          if (this.mouseWorld && this.mouseWorld.valid) {
            this.lastPlacedCell = { col: Math.floor(this.mouseWorld.x), row: Math.floor(this.mouseWorld.z) };
          }
        } else if (e.button === 2 && this.state === 'placement') {
          this.handleDeleteClick();
        }
      });

      window.addEventListener('mouseup', (e) => {
        this.isMouseDown = false;
        this.isDraggingCam = false;
        this.isDragPlacing = false;
        this.lastPlacedCell = null;
      });

      window.addEventListener('mousemove', (e) => {
        if (this.game.state !== 'simulator') return;
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;

        if (this.isDraggingCam || (this.isMouseDown && (this.state === 'simulating' || this.state === 'paused'))) {
          this.camYaw += dx * 0.008;
          this.camPitch = Math.max(0.25, Math.min(1.52, this.camPitch + dy * 0.008));
        }

        // Raycast ground position
        this.updateMouseWorld(e);

        // Drag-place or drag-delete units/obstacles across cells while holding left mouse button in placement mode
        if (this.isMouseDown && this.isDragPlacing && !this.isDraggingCam && this.state === 'placement' && this.mouseWorld && this.mouseWorld.valid) {
          const targetCol = Math.floor(this.mouseWorld.x);
          const targetRow = Math.floor(this.mouseWorld.z);
          const applyAtCell = (c, r) => {
            if (this.isDeleteMode) {
              this.handleDeleteAt(c + 0.5, r + 0.5);
            } else {
              this.handlePlacementAt(c, r);
            }
          };
          if (!this.lastPlacedCell) {
            applyAtCell(targetCol, targetRow);
            this.lastPlacedCell = { col: targetCol, row: targetRow };
          } else if (targetCol !== this.lastPlacedCell.col || targetRow !== this.lastPlacedCell.row) {
            const dc = targetCol - this.lastPlacedCell.col;
            const dr = targetRow - this.lastPlacedCell.row;
            const steps = Math.max(Math.abs(dc), Math.abs(dr));
            for (let i = 1; i <= steps; i++) {
              const sc = Math.round(this.lastPlacedCell.col + (dc * i) / steps);
              const sr = Math.round(this.lastPlacedCell.row + (dr * i) / steps);
              applyAtCell(sc, sr);
            }
            this.lastPlacedCell = { col: targetCol, row: targetRow };
          }
        }
      });

      canvas.addEventListener('wheel', (e) => {
        if (this.game.state !== 'simulator') return;
        e.preventDefault();
        const zoomStep = Math.max(2.5, this.camDist * 0.055);
        this.camDist = Math.max(6.0, Math.min(220.0, this.camDist + (e.deltaY > 0 ? zoomStep : -zoomStep)));
      }, { passive: false });

      window.addEventListener('keydown', (e) => {
        if (this.game.state !== 'simulator') return;
        this.keys[e.key.toLowerCase()] = true;
        if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.altKey && !e.metaKey) {
          const tag = (e.target && e.target.tagName) || '';
          if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
            this.resetCamera();
          }
        }
      });

      window.addEventListener('keyup', (e) => {
        if (this.game.state !== 'simulator') return;
        this.keys[e.key.toLowerCase()] = false;
      });
    }

    updateMouseWorld(e) {
      const canvas = document.getElementById('gl-canvas');
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        this.mouseWorld.valid = false;
        return;
      }
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

      // Unproject using exact camera basis matching Renderer3D.beginFrame(eye, [camTargetX, 0.2, camTargetZ], 48)
      const eye = this.getCameraEye();
      const target = [this.camTargetX, 0.2, this.camTargetZ];

      const fovRad = (48 * Math.PI) / 180;
      const aspect = rect.width / rect.height;
      const tanFov = Math.tan(fovRad * 0.5);

      const fwd = [
        target[0] - eye[0],
        target[1] - eye[1],
        target[2] - eye[2]
      ];
      const fLen = Math.hypot(fwd[0], fwd[1], fwd[2]) || 1;
      fwd[0] /= fLen; fwd[1] /= fLen; fwd[2] /= fLen;

      // right = normalize(cross(fwd, worldUp))
      let rx = fwd[1] * 0 - fwd[2] * 1;
      let ry = fwd[2] * 0 - fwd[0] * 0;
      let rz = fwd[0] * 1 - fwd[1] * 0;
      let rAxisLen = Math.hypot(rx, ry, rz);
      if (rAxisLen < 1e-5) {
        rx = Math.cos(this.camYaw);
        ry = 0;
        rz = -Math.sin(this.camYaw);
        rAxisLen = Math.hypot(rx, ry, rz) || 1;
      }
      const right = [rx / rAxisLen, ry / rAxisLen, rz / rAxisLen];

      // up = cross(right, fwd) (orthogonal camera up vector)
      const up = [
        right[1] * fwd[2] - right[2] * fwd[1],
        right[2] * fwd[0] - right[0] * fwd[2],
        right[0] * fwd[1] - right[1] * fwd[0]
      ];

      const rayDir = [
        fwd[0] + right[0] * ndcX * tanFov * aspect + up[0] * ndcY * tanFov,
        fwd[1] + right[1] * ndcX * tanFov * aspect + up[1] * ndcY * tanFov,
        fwd[2] + right[2] * ndcX * tanFov * aspect + up[2] * ndcY * tanFov
      ];
      const rLen = Math.hypot(rayDir[0], rayDir[1], rayDir[2]) || 1;
      rayDir[0] /= rLen; rayDir[1] /= rLen; rayDir[2] /= rLen;

      // Plane intersection Y = 0
      if (Math.abs(rayDir[1]) > 0.0001) {
        const t = -eye[1] / rayDir[1];
        if (t > 0) {
          const wx = eye[0] + rayDir[0] * t;
          const wz = eye[2] + rayDir[2] * t;
          this.mouseWorld.x = wx;
          this.mouseWorld.z = wz;
          this.mouseWorld.valid = true;
          return;
        }
      }
      this.mouseWorld.valid = false;
    }

    handlePlacementClick() {
      if (!this.mouseWorld.valid) return;
      this.handlePlacementAt(Math.floor(this.mouseWorld.x), Math.floor(this.mouseWorld.z));
    }

    handlePlacementAt(col, row) {
      const gx = col + 0.5;
      const gz = row + 0.5;

      // Check within map bounds
      if (!this.currentMapDef || !this.currentMapDef.map) return;
      const rows = this.currentMapDef.map.length;
      const cols = this.currentMapDef.map[0].length;
      if (col < 0 || col >= cols || row < 0 || row >= rows) return;

      if (this.selectedCategory === 'obstacle') {
        const obsDef = this.obstacleUnits.find((o) => o.key === this.selectedUnitKey) || this.obstacleUnits[0];
        const simTeam = this.selectedTeam === 'red' ? 'player' : 'enemy';
        const dir = this.selectedTeam === 'red' ? 1 : -1;
        const setObstacleCell = (tc, tr, oType, oChar, extra = {}) => {
          if (tc < 0 || tc >= cols || tr < 0 || tr >= rows) return;
          const unitIdx = this.placedUnits.findIndex((u) => Math.floor(u.x) === tc && Math.floor(u.z) === tr);
          if (unitIdx !== -1) {
            this.placedUnits.splice(unitIdx, 1);
            this.updateCounts();
          }
          this.placedObstacles.set(`${tc},${tr}`, {
            col: tc,
            row: tr,
            type: oType,
            char: oChar,
            def: obsDef,
            ...extra
          });
        };

        if (obsDef.key === 'bunker_structure') {
          setObstacleCell(col + dir, row, 'slit_cover', 'B', { team: simTeam, dirX: dir });
          setObstacleCell(col, row - 1, 'bunker_brick', '=');
          setObstacleCell(col, row + 1, 'bunker_brick', '=');
        } else if (obsDef.key === 'bunker_slit') {
          setObstacleCell(col, row, 'slit_cover', 'B', { team: simTeam, dirX: dir });
        } else {
          setObstacleCell(col, row, obsDef.key, obsDef.char);
        }
        window.BTW.Audio.uiClick();
        return;
      }

      const char = this.currentMapDef.map[row][col];
      if (char === '#' || char === '=' || char === 'C' || char === 'X' || (this.placedObstacles && this.placedObstacles.has(`${col},${row}`))) {
        // Obstructed tile
        return;
      }

      // Check if tile already has a unit -> replace it
      const existingIdx = this.placedUnits.findIndex((u) => Math.hypot(u.x - gx, u.z - gz) < 0.7);
      if (existingIdx !== -1) {
        this.placedUnits.splice(existingIdx, 1);
      }

      const uDef = this.getEffectiveUnitDef(this.selectedCategory, this.selectedUnitKey, this.selectedVariantId);
      const facing = this.selectedTeam === 'red' ? 0 : Math.PI; // Red faces East, Blue faces West

      const sqNum = this.selectedTeam === 'red' ? (this.selectedSquadNum || 1) : null;
      const hasSquadCmd = sqNum != null && this.placedUnits.some((u) => u.team === 'red' && u.squadNum === sqNum);
      this.placedUnits.push({
        id: this.nextUnitId++,
        key: this.selectedUnitKey,
        category: this.selectedCategory,
        team: this.selectedTeam,
        variantId: this.selectedVariantId || null,
        stance: this.selectedTeam === 'blue' ? (this.defenderStance || 'hold') : 'squad',
        squadNum: sqNum,
        isSquadCommander: sqNum != null && !hasSquadCmd,
        x: gx,
        z: gz,
        bodyAngle: facing,
        turretAngle: facing,
        def: uDef
      });

      this.updateCounts();
      if (window.BTW.Audio && window.BTW.Audio.shootCannon) {
        window.BTW.Audio.uiClick();
      }
    }

    placeObstacle(col, row, type = 'steel') {
      const obsDef = this.obstacleUnits.find((o) => o.key === type) || this.obstacleUnits[0];
      const unitIdx = this.placedUnits.findIndex((u) => Math.floor(u.x) === col && Math.floor(u.z) === row);
      if (unitIdx !== -1) {
        this.placedUnits.splice(unitIdx, 1);
        this.updateCounts();
      }
      this.placedObstacles.set(`${col},${row}`, {
        col,
        row,
        type: obsDef.key,
        char: obsDef.char,
        def: obsDef
      });
    }

    placeUnit(x, z, team = 'red', category = 'player', key = 'rookie', variantId = null, stance = null, squadNum = null) {
      const uDef = this.getEffectiveUnitDef(category, key, variantId);
      const facing = team === 'red' ? 0 : Math.PI;
      const existingIdx = this.placedUnits.findIndex((u) => Math.hypot(u.x - x, u.z - z) < 0.7);
      if (existingIdx !== -1) {
        this.placedUnits.splice(existingIdx, 1);
      }
      const effSquad = team === 'red' ? (squadNum || this.selectedSquadNum || 1) : null;
      const hasSquadCmd = effSquad != null && this.placedUnits.some((u) => u.team === 'red' && u.squadNum === effSquad);
      this.placedUnits.push({
        id: this.nextUnitId++,
        key,
        category,
        team,
        variantId: variantId || null,
        stance: stance || (team === 'blue' ? (this.defenderStance || 'hold') : 'squad'),
        squadNum: effSquad,
        isSquadCommander: effSquad != null && !hasSquadCmd,
        x,
        z,
        bodyAngle: facing,
        turretAngle: facing,
        def: uDef
      });
      this.updateCounts();
    }

    setDeleteMode(active) {
      this.isDeleteMode = Boolean(active);
      const btnDelete = document.getElementById('sim-btn-delete');
      if (btnDelete) {
        btnDelete.classList.toggle('btn-red', this.isDeleteMode);
        btnDelete.classList.toggle('btn-dark', !this.isDeleteMode);
      }
    }

    handleDeleteClick() {
      if (!this.mouseWorld.valid) return;
      this.handleDeleteAt(this.mouseWorld.x, this.mouseWorld.z);
    }

    handleDeleteAt(gx, gz) {
      const col = Math.floor(gx);
      const row = Math.floor(gz);
      const obsKey = `${col},${row}`;
      if (this.placedObstacles && this.placedObstacles.has(obsKey)) {
        this.placedObstacles.delete(obsKey);
        window.BTW.Audio.uiClick();
        return;
      }
      const idx = this.placedUnits.findIndex((u) => Math.hypot(u.x - gx, u.z - gz) < 0.85);
      if (idx !== -1) {
        this.placedUnits.splice(idx, 1);
        this.updateCounts();
        window.BTW.Audio.uiClick();
      }
    }

    startSimulation() {
      this.setDeleteMode(false);
      const redUnits = this.placedUnits.filter((u) => u.team === 'red');
      const blueUnits = this.placedUnits.filter((u) => u.team === 'blue');

      if (redUnits.length === 0 || blueUnits.length === 0) {
        alert('Please place at least one unit on both Team Red and Team Blue to simulate battle!');
        return;
      }

      // Hide drawer, show speed button & unit health %
      const drawer = document.getElementById('sim-drawer');
      const btnSpeed = document.getElementById('sim-btn-speed');
      const btnDelete = document.getElementById('sim-btn-delete');
      this.setDeleteMode(false);
      if (btnDelete) btnDelete.style.display = 'none';

      const btnClear = document.getElementById('sim-btn-clear');
      const btnPlay = document.getElementById('sim-btn-play');
      const btnReset = document.getElementById('sim-btn-reset');
      const rPct = document.getElementById('count-red-pct');
      const bPct = document.getElementById('count-blue-pct');
      const vicModal = document.getElementById('sim-victory-modal');

      if (drawer) drawer.style.display = 'none';
      if (btnSpeed) btnSpeed.style.display = 'inline-block';
      if (btnClear) btnClear.style.display = 'none';
      if (btnPlay) btnPlay.style.display = 'none';
      if (btnReset) btnReset.style.display = 'inline-block';
      if (rPct) { rPct.style.display = 'inline'; rPct.textContent = '100%'; }
      if (bPct) { bPct.style.display = 'inline'; bPct.textContent = '100%'; }
      if (vicModal) vicModal.style.display = 'none';

      // Initialize Simulation Instance
      this.initBattleSimInstance();
      this.updateScoreboard();

      this.state = 'simulating';
      this.simTime = 0;
      window.BTW.Audio.startMusic();
    }

    stopSimulation(restorePlacement = true) {
      this.state = 'placement';
      this.activeSim = null;
      this.keys = {};
      this.isMouseDown = false;
      this.isDraggingCam = false;
      if (window.BTW.Audio && typeof window.BTW.Audio.stopMusic === 'function') {
        window.BTW.Audio.stopMusic();
      }

      const drawer = document.getElementById('sim-drawer');
      const btnSpeed = document.getElementById('sim-btn-speed');
      const btnDelete = document.getElementById('sim-btn-delete');
      if (btnDelete) btnDelete.style.display = 'inline-block';

      const btnClear = document.getElementById('sim-btn-clear');
      const btnPlay = document.getElementById('sim-btn-play');
      const btnReset = document.getElementById('sim-btn-reset');
      const rPct = document.getElementById('count-red-pct');
      const bPct = document.getElementById('count-blue-pct');
      const vicModal = document.getElementById('sim-victory-modal');
      const pauseModal = document.getElementById('sim-pause-modal');

      if (drawer) drawer.style.display = 'block';
      if (btnSpeed) btnSpeed.style.display = 'none';
      if (btnClear) btnClear.style.display = 'inline-block';
      if (btnPlay) btnPlay.style.display = 'inline-block';
      if (btnReset) btnReset.style.display = 'none';
      if (rPct) rPct.style.display = 'none';
      if (bPct) bPct.style.display = 'none';
      if (vicModal) vicModal.style.display = 'none';
      if (pauseModal) pauseModal.style.display = 'none';

      this.updateCounts();
    }

    initBattleSimInstance() {
      const sim = new window.BTW.WorldSim(this.game);
      sim.isSimulator = true;
      this._bfsCache = new Map();
      
      const biome = (this.currentMapDef && this.currentMapDef.biome) || 'city';
      sim.loadMap(this.currentMapDef.map, biome, false, false, false);

      // Merge custom placed obstacles into sim.grid
      if (this.placedObstacles && this.placedObstacles.size > 0) {
        this.placedObstacles.forEach((obs) => {
          const r = obs.row;
          const c = obs.col;
          if (r >= 0 && r < sim.rows && c >= 0 && c < sim.cols) {
            if (obs.type === 'steel') {
              sim.grid[r][c] = { type: 'steel', hp: 9999, maxHp: 9999 };
            } else if (obs.type === 'brick') {
              sim.grid[r][c] = { type: 'brick', hp: 60, maxHp: 60 };
            } else if (obs.type === 'crate') {
              sim.grid[r][c] = { type: 'crate', hp: 35, maxHp: 35 };
            } else if (obs.type === 'barrel') {
              sim.grid[r][c] = { type: 'barrel', hp: 25, maxHp: 25 };
            } else if (obs.type === 'water') {
              sim.grid[r][c] = { type: 'water', hp: 9999, maxHp: 9999 };
            } else if (obs.type === 'bunker_brick') {
              sim.grid[r][c] = { type: 'brick', hp: 2500, maxHp: 2500 };
            } else if (obs.type === 'slit_cover') {
              const dir = obs.dirX || 1;
              const oTeam = obs.team || 'player';
              sim.grid[r][c] = { type: 'slit_cover', hp: 2500, maxHp: 2500, team: oTeam, dirX: dir };
              if (!sim.coverSpots) sim.coverSpots = [];
              sim.coverSpots.push({
                id: `sim_cov_${c}_${r}`,
                team: oTeam,
                mode: 'slit',
                hideX: c - dir + 0.5,
                hideZ: r + 0.5,
                peekX: c - dir + 0.5,
                peekZ: r + 0.5,
                dirX: dir,
                wallTiles: [[c, r]],
                occupant: null
              });
            }
          }
        });
      }
      
      sim.player = null;
      sim.enemies = [];
      sim.tanks = [];

      this.simTanks = [];
      this.placedUnits.forEach((pUnit) => {
        const uDef = pUnit.def;
        const isHeavyRole = !!uDef.isBoss || uDef.hp >= 170 || uDef.hullStyle === 'heavy' || uDef.weaponType === 'bulldozer_blade';
        const isArtilleryRole = uDef.weaponType === 'artillery' || uDef.weaponType === 'calliope_artillery' || uDef.weaponType === 'sniper' || uDef.weaponType === 'sniper_rifle' || uDef.weaponType === 'siege' || uDef.weaponType === 'detonator_cannon' || uDef.weaponType === 'laser' || uDef.key === 'mortar' || uDef.hullStyle === 'siege_tank' || (uDef.def && uDef.def.hullStyle === 'siege_tank');
        const isScoutRole = uDef.key === 'Q' || uDef.role === 'scout' || (uDef.def && uDef.def.role === 'scout');
        const isSupportRole = !isScoutRole && (uDef.weaponType === 'heal_cannon' || uDef.weaponType === 'speed_buff' || uDef.weaponType === 'net_gun' || uDef.role === 'support_builder' || (uDef.def && uDef.def.role === 'support_builder'));
        const isFlankerRole = !isHeavyRole && !isArtilleryRole && !isScoutRole && !isSupportRole && (uDef.speed >= 3.7 || uDef.weaponType === 'rapid' || uDef.weaponType === 'twin_mg_missile' || uDef.weaponType === 'gatling');

        // Effective firing range in simulator (prevents firing across the megamap)
        let maxFiringRange = 14.0;
        if (isArtilleryRole) {
          maxFiringRange = 20.0;
        } else if (uDef.weaponType === 'rocket' || uDef.weaponType === 'quad_homing' || uDef.weaponType === 'laser' || uDef.weaponType === 'boss') {
          maxFiringRange = 17.5;
        } else if (uDef.def && uDef.def.range) {
          maxFiringRange = Math.min(19.0, Math.max(10.0, uDef.def.range * 1.35));
        }

        const tank = {
          id: pUnit.id,
          name: uDef.name,
          team: pUnit.team,
          category: pUnit.category,
          x: pUnit.x,
          z: pUnit.z,
          bodyAngle: pUnit.bodyAngle,
          turretAngle: pUnit.turretAngle,
          vx: 0,
          vz: 0,
          hp: uDef.hp,
          maxHp: uDef.hp,
          damage: uDef.damage,
          fireRate: uDef.fireRate,
          fireCooldown: Math.random() * 0.4,
          speed: uDef.speed,
          scale: uDef.scale || 1.0,
          radius: 0.40 * (uDef.scale || 1.0),
          hullColor: pUnit.team === 'red' ? '#c42525' : '#2269c4',
          trimColor: pUnit.team === 'red' ? '#781111' : '#113b78',
          turretColor: pUnit.team === 'red' ? '#e03a3a' : '#3d88e6',
          useCamo: !!(uDef.def && uDef.def.useCamo),
          hullStyle: uDef.hullStyle || 'standard',
          fixedHull: !!(uDef.def && uDef.def.fixedHull),
          fixedHullPrimary: !!(uDef.def && uDef.def.fixedHullPrimary),
          weaponType: uDef.weaponType,
          range: (uDef.def && uDef.def.range) || 9.5,
          baseRange: (uDef.def && uDef.def.range) || 9.5,
          maxFiringRange: maxFiringRange,
          bounces: (uDef.def && uDef.def.bounces) || 0,
          equippedParts: uDef.techParts || (uDef.def && uDef.def.equippedParts) || null,
          effects: new Set(uDef.effects || (uDef.def && uDef.def.effects) || []),
          damageReduction: uDef.damageReduction || (uDef.def && uDef.def.damageReduction) || 0,
          reflectionChance: uDef.reflectionChance || (uDef.def && uDef.def.reflectionChance) || 0,
          critChance: uDef.critChance || (uDef.def && uDef.def.critChance) || 0,
          critDamage: uDef.critDamage || (uDef.def && uDef.def.critDamage) || 1.2,
          bulletSpeedMult: uDef.bulletSpeedMult || (uDef.def && uDef.def.bulletSpeedMult) || 1.0,
          isBoss: !!uDef.isBoss,
          dead: false,
          downed: false,
          recoil: 0,
          flashTime: 0,
          flash: 0,
          secondaryCooldown: 0,
          volleyCount: 0,
          barrelToggle: 0,
          def: Object.assign({}, uDef.def || {}, { hullColor: pUnit.team === 'red' ? '#c42525' : '#2269c4' }),
          target: null,
          decisionTimer: Math.random() * 0.3,
          stuckTimer: 0,
          tacticalState: 'hunt',
          role: isScoutRole ? 'scout' : (isSupportRole ? 'support' : (isArtilleryRole ? 'artillery' : (isHeavyRole ? 'heavy' : (isFlankerRole ? 'flanker' : 'standard')))),
          fovDeg: (uDef.def && uDef.def.fovDeg) || uDef.fovDeg || (isScoutRole ? 120 : 60),
          coverPos: null,
          coverTimer: 0,
          flankDir: Math.random() < 0.5 ? 1 : -1,
          activeDetonatorBullet: null,
          bladeRaised: false,
          baseSpeed: uDef.speed || 3.8,
          ramCooldown: 0,
          isSieged: false,
          siegeProgress: 0,
          siegeDecisionTimer: 0.3 + Math.random() * 0.4,
          // Tactical Elite pure control & awareness state (no artificial buffs/abilities)
          jukePhase: Math.random() * Math.PI * 2,
          jukeFlipTimer: 0.4 + Math.random() * 0.5,
          jukeSign: Math.random() < 0.5 ? 1 : -1,
          tacticalCoverPos: null,
          tacticalCoverTimer: 0,
          pairAllyId: null,
          pincerSign: Math.random() < 0.5 ? 1 : -1,
          knownEnemies: new Map(),
          alertAngle: null,
          alertTimer: 0,
          lastHitAlertTimer: 0,
          lastHitAngle: null,
          scanDir: Math.random() < 0.5 ? 1 : -1,
          ammoShotsLeft: 10,
          ammoReloadTimer: 0,
          stance: pUnit.stance || (pUnit.team === 'blue' ? (this.defenderStance || 'hold') : 'squad'),
          squadNum: pUnit.team === 'red' ? (pUnit.squadNum || 1) : null,
          squadId: pUnit.team === 'red' ? `sq_${pUnit.squadNum || 1}` : null,
          isSquadCommander: !!pUnit.isSquadCommander,
          homeX: pUnit.x,
          homeZ: pUnit.z,
          homeAngle: pUnit.bodyAngle
        };

        if (tank.weaponType === 'bulldozer_blade') {
          tank.speed = tank.baseSpeed * 0.9;
        }

        this.simTanks.push(tank);
      });

      sim.tanks = this.simTanks;
      sim.enemies = this.simTanks;
      sim.simTanks = this.simTanks;
      this.squadRegistry = new Map();
      this.activeSim = sim;
    }

    update(dt) {
      if (this.game.state !== 'simulator') return;

      // Handle pan keys
      const panSpeed = (this.camDist * 0.7) * dt;
      if (this.keys['w'] || this.keys['arrowup']) {
        this.camTargetX += Math.sin(this.camYaw) * panSpeed;
        this.camTargetZ -= Math.cos(this.camYaw) * panSpeed;
      }
      if (this.keys['s'] || this.keys['arrowdown']) {
        this.camTargetX -= Math.sin(this.camYaw) * panSpeed;
        this.camTargetZ += Math.cos(this.camYaw) * panSpeed;
      }
      if (this.keys['a'] || this.keys['arrowleft']) {
        this.camTargetX -= Math.cos(this.camYaw) * panSpeed;
        this.camTargetZ -= Math.sin(this.camYaw) * panSpeed;
      }
      if (this.keys['d'] || this.keys['arrowright']) {
        this.camTargetX += Math.cos(this.camYaw) * panSpeed;
        this.camTargetZ += Math.sin(this.camYaw) * panSpeed;
      }

      // Simulation combat loop
      if (this.state === 'simulating' && this.activeSim) {
        const scaledDt = dt * this.simSpeed;
        this.simTime += scaledDt;
        this.updateCombatAI(scaledDt);
        this.activeSim.update(scaledDt, { moveX: 0, moveZ: 0, firing: false, aimActive: false });
        this.updateScoreboard();
        this.checkVictoryCondition();
      }
    }

    getBfsGridForTarget(sim, targetCol, targetRow, allowBreach = false) {
      if (!this._bfsCache) this._bfsCache = new Map();
      const key = `${targetCol},${targetRow},${allowBreach ? 1 : 0}`;
      const cached = this._bfsCache.get(key);
      const now = this.simTime || 0;
      if (cached && now - cached.time < 0.35) {
        return cached.dist;
      }

      const rows = sim.rows;
      const cols = sim.cols;
      const dist = Array.from({ length: rows }, () => new Int16Array(cols).fill(999));
      if (targetRow < 0 || targetRow >= rows || targetCol < 0 || targetCol >= cols) {
        return dist;
      }

      const q = [[targetRow, targetCol]];
      dist[targetRow][targetCol] = 0;
      let head = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

      while (head < q.length) {
        const [r, c] = q[head++];
        const curD = dist[r][c];
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const tile = sim.getTile(nc, nr);
          const tp = tile ? tile.type : 'steel';
          const isDestructible = tp === 'brick' || tp === 'crate' || tp === 'barrel';
          if (sim.isSolidForTank(tp) && !(allowBreach && isDestructible)) continue;
          const stepCost = isDestructible ? 3 : 1;
          const nextD = curD + stepCost;
          if (dist[nr][nc] > nextD) {
            dist[nr][nc] = nextD;
            q.push([nr, nc]);
          }
        }
      }

      this._bfsCache.set(key, { time: now, dist });
      if (this._bfsCache.size > 25) {
        const firstKey = this._bfsCache.keys().next().value;
        this._bfsCache.delete(firstKey);
      }
      return dist;
    }

    getHuntingMoveAngle(sim, tank, targetX, targetZ) {
      const tc = Math.max(0, Math.min(sim.cols - 1, Math.floor(targetX)));
      const tr = Math.max(0, Math.min(sim.rows - 1, Math.floor(targetZ)));
      const curC = Math.max(0, Math.min(sim.cols - 1, Math.floor(tank.x)));
      const curR = Math.max(0, Math.min(sim.rows - 1, Math.floor(tank.z)));

      let distGrid = this.getBfsGridForTarget(sim, tc, tr, false);
      const angleToTarget = Math.atan2(targetZ - tank.z, targetX - tank.x);
      const hasLOS = sim.hasLineOfSight(tank.x, tank.z, targetX, targetZ, false);

      if (hasLOS) {
        // Ensure immediate forward step has hull radius clearance without clipping corner
        const testX = tank.x + Math.cos(angleToTarget) * 0.65;
        const testZ = tank.z + Math.sin(angleToTarget) * 0.65;
        if (!sim.checkSolidCircle(testX, testZ, (tank.radius || 0.40) * 0.92)) {
          return angleToTarget;
        }
      }

      if (curC === tc && curR === tr) {
        return angleToTarget;
      }

      let allowBreachStep = false;
      let curDist = distGrid[curR][curC];
      if (curDist >= 999) {
        distGrid = this.getBfsGridForTarget(sim, tc, tr, true);
        curDist = distGrid[curR][curC];
        allowBreachStep = true;
      }
      let bestDist = curDist;
      let bestStep = null;

      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      for (const [dr, dc] of dirs) {
        const nr = curR + dr;
        const nc = curC + dc;
        if (nr < 0 || nr >= sim.rows || nc < 0 || nc >= sim.cols) continue;
        const tile = sim.getTile(nc, nr);
        const tp = tile ? tile.type : 'steel';
        const isDestructible = tp === 'brick' || tp === 'crate' || tp === 'barrel';
        if (sim.isSolidForTank(tp) && !(allowBreachStep && isDestructible)) continue;

        const dVal = distGrid[nr][nc];
        if (dVal < bestDist) {
          bestDist = dVal;
          bestStep = { x: nc + 0.5, z: nr + 0.5 };
        }
      }

      if (!bestStep) {
        const diags = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
        for (const [dr, dc] of diags) {
          const nr = curR + dr;
          const nc = curC + dc;
          if (nr < 0 || nr >= sim.rows || nc < 0 || nc >= sim.cols) continue;
          if (sim.isSolidForTank(sim.getTile(nc, nr).type)) continue;
          if (sim.isSolidForTank(sim.getTile(curC, nr).type) || sim.isSolidForTank(sim.getTile(nc, curR).type)) continue;
          const dVal = distGrid[nr][nc];
          if (dVal < bestDist) {
            bestDist = dVal;
            bestStep = { x: nc + 0.5, z: nr + 0.5 };
          }
        }
      }

      if (bestStep) {
        return Math.atan2(bestStep.z - tank.z, bestStep.x - tank.x);
      }
      return angleToTarget;
    }

    findCoverSpot(sim, tank, threat) {
      if (!sim || !threat) return null;
      const tc = Math.floor(tank.x);
      const tr = Math.floor(tank.z);

      let bestSpot = null;
      let bestScore = -9999;
      const scanRad = 4;
      const minR = Math.max(0, tr - scanRad);
      const maxR = Math.min(sim.rows - 1, tr + scanRad);
      const minC = Math.max(0, tc - scanRad);
      const maxC = Math.min(sim.cols - 1, tc + scanRad);

      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const tile = sim.getTile(c, r);
          if (sim.isSolidForTank(tile.type)) continue;

          const wx = c + 0.5;
          const wz = r + 0.5;

          if (sim.hasLineOfSight(wx, wz, threat.x, threat.z, false)) continue;

          let hasAdjWall = false;
          for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const adjTile = sim.getTile(c + dc, r + dr);
            if (sim.isSolidForTank(adjTile.type)) {
              hasAdjWall = true;
              break;
            }
          }
          if (!hasAdjWall) continue;

          const distToTank = Math.hypot(wx - tank.x, wz - tank.z);
          const distToThreat = Math.hypot(wx - threat.x, wz - threat.z);

          const score = distToThreat * 1.5 - distToTank * 2.2;
          if (score > bestScore) {
            bestScore = score;
            bestSpot = { x: wx, z: wz };
          }
        }
      }
      return bestSpot;
    }

    getGroupVector(tank, allies) {
      let vx = 0;
      let vz = 0;
      if (!allies || allies.length === 0) return { vx, vz, isIsolated: false };

      let closestAlly = null;
      let closestDist = 9999;
      let heavyAlly = null;
      let heavyDist = 9999;

      allies.forEach((ally) => {
        const d = Math.hypot(ally.x - tank.x, ally.z - tank.z);
        if (d < closestDist) {
          closestDist = d;
          closestAlly = ally;
        }
        if (ally.role === 'heavy' && d < heavyDist) {
          heavyDist = d;
          heavyAlly = ally;
        }

        const minComfortDist = (tank.radius || 0.45) + (ally.radius || 0.45) + 0.45;
        if (tank.role !== 'scout' && ally.role !== 'scout' && d > 0.001 && d < minComfortDist) {
          const push = (minComfortDist - d) / minComfortDist;
          vx += ((tank.x - ally.x) / d) * push * 2.4;
          vz += ((tank.z - ally.z) / d) * push * 2.4;
        }
      });

      const isIsolated = closestDist > 5.5;

      if (isIsolated && closestAlly) {
        const pull = Math.min(1.4, (closestDist - 4.2) * 0.35);
        vx += ((closestAlly.x - tank.x) / closestDist) * pull;
        vz += ((closestAlly.z - tank.z) / closestDist) * pull;
      }

      if (tank.role === 'artillery' && heavyAlly && heavyDist < 12.0) {
        const behindDist = 3.6;
        const targetX = heavyAlly.x - Math.cos(heavyAlly.bodyAngle) * behindDist;
        const targetZ = heavyAlly.z - Math.sin(heavyAlly.bodyAngle) * behindDist;
        const dHeavy = Math.hypot(targetX - tank.x, targetZ - tank.z);
        if (dHeavy > 1.2) {
          vx += ((targetX - tank.x) / dHeavy) * 0.85;
          vz += ((targetZ - tank.z) / dHeavy) * 0.85;
        }
      }

      return { vx, vz, isIsolated, closestDist };
    }

    updateCombatAI(dt) {
      if (this.activeSim && typeof this.activeSim.updateTankFrontShield === 'function') {
        for (const t of this.simTanks) {
          if (t && !t.dead) this.activeSim.updateTankFrontShield(t, dt);
        }
      }
      if (this.simMode === 'squad') {
        this.updateSquadTacticsAI(dt);
        return;
      }
      if (this.simMode === 'tactical') {
        this.updateTacticalEliteAI(dt);
        return;
      }
      const sim = this.activeSim;
      if (!sim) return;
      const aliveTanks = this.simTanks.filter((t) => !t.dead);
      const totalAlive = aliveTanks.length;
      this.standoffTimer = (this.standoffTimer || 0) + dt;

      aliveTanks.forEach((tank) => {
        if (tank.netStuckTimer > 0) tank.netStuckTimer = Math.max(0, tank.netStuckTimer - dt);
        if (tank.netSlowTimer > 0) tank.netSlowTimer = Math.max(0, tank.netSlowTimer - dt);
        const coolRate = (tank.netStuckTimer > 0 || tank.netSlowTimer > 0) ? 0.5 : 1.0;
        tank.fireCooldown -= dt * coolRate;
        tank.secondaryCooldown -= dt * coolRate;
        if (tank.ammoReloadTimer > 0) {
          tank.ammoReloadTimer = Math.max(0, tank.ammoReloadTimer - dt);
          if (tank.ammoReloadTimer <= 0) {
            tank.ammoShotsLeft = 10;
          }
        }
        tank.coverTimer = Math.max(0, (tank.coverTimer || 0) - dt);
        tank.flashTime = Math.max(0, (tank.flashTime || 0) - dt);
        tank.flash = tank.flashTime > 0 ? 1 : 0;
        tank.recoil = Math.max(0, tank.recoil - dt * 3.5);

        // Find enemies and allies
        const opponents = aliveTanks.filter((t) => t.team !== tank.team);
        if (opponents.length === 0) return;
        const allies = aliveTanks.filter((t) => t.team === tank.team && t !== tank);

        // Select optimal target: prioritize clear LOS, targets within firing range, low HP targets, or nearest threat
        const firingRange = tank.maxFiringRange || (tank.role === 'artillery' ? 20.0 : 14.0);
        let bestTarget = null;
        let bestScore = -99999;
        opponents.forEach((opp) => {
          const d = Math.hypot(opp.x - tank.x, opp.z - tank.z);
          const fTeam = (tank.team === 'red' || tank.team === 'player') ? 'player' : 'enemy';
          const los = sim.hasLineOfSight(tank.x, tank.z, opp.x, opp.z, false, fTeam);
          let s = -d;
          if (d <= firingRange) s += 40;
          if (los) s += 20;
          if (opp.hp < 45) s += 15;
          if (s > bestScore) {
            bestScore = s;
            bestTarget = opp;
          }
        });
        tank.target = bestTarget;
        if (!bestTarget) return;

        const dx = bestTarget.x - tank.x;
        const dz = bestTarget.z - tank.z;
        const angleToTarget = Math.atan2(dz, dx);
        const dist = Math.hypot(dx, dz);
        const fTeam = (tank.team === 'red' || tank.team === 'player') ? 'player' : 'enemy';
        const clearLOS = sim.hasLineOfSight(tank.x, tank.z, bestTarget.x, bestTarget.z, false, fTeam);

        // Turret lead aiming with projectile flight-time prediction
        const leadT = Math.min(0.42, dist / 11.0);
        const aimAngle = Math.atan2(
          bestTarget.z + (bestTarget.vz || 0) * leadT - tank.z,
          bestTarget.x + (bestTarget.vx || 0) * leadT - tank.x
        );
        tank.turretAngle = this.rotateToward(tank.turretAngle, aimAngle, 5.2 * dt);

        // Grouping & flocking forces with allies
        const group = this.getGroupVector(tank, allies);

        // Tactical State Determination
        const hpRatio = tank.hp / tank.maxHp;
        let tacticalState = 'engage';
        let moveAngle = angleToTarget;
        let moveSpeed = tank.speed;

        // Fallback duration tracking
        const isCriticalHp = hpRatio < 0.35;
        const isRushedSniper = tank.role === 'artillery' && dist < 3.8;
        tank.fallbackTimer = (tank.fallbackTimer || 0);
        if (isCriticalHp || isRushedSniper) {
          tank.fallbackTimer += dt;
        } else {
          tank.fallbackTimer = Math.max(0, tank.fallbackTimer - dt * 2.0);
        }
        const maxFallbackTime = totalAlive <= 4 ? 1.8 : 3.5;
        const canFallback = (isCriticalHp || isRushedSniper) && tank.fallbackTimer < maxFallbackTime;

        // Cover stay duration tracking
        tank.coverStayTimer = (tank.coverStayTimer || 0);
        if (tank.tacticalState === 'cover' || tank.tacticalState === 'peek') {
          tank.coverStayTimer += dt;
        } else {
          tank.coverStayTimer = Math.max(0, tank.coverStayTimer - dt * 2.0);
        }

        // Standoff Breaker Activation: when no damage has occurred for a while, force aggressive hunt
        const isStandoffBreakerActive = this.standoffTimer > 5.5;

        // 0B. TACTIC: CRUCIO SIEGE TANK TRANSFORMATION & LONG-RANGE ARTILLERY
        const isCrucio = tank.hullStyle === 'siege_tank' || (tank.def && tank.def.hullStyle === 'siege_tank');
        if (isCrucio) {
          tank.siegeDecisionTimer = Math.max(0, (tank.siegeDecisionTimer || 0) - dt);
          if (tank.siegeDecisionTimer <= 0) {
            if (!tank.isSieged) {
              // Deploy into Siege Mode when targets are within artillery range and outside rushed melee range
              if (dist >= 3.6 && dist <= firingRange) {
                if (sim.toggleSiegeMode) sim.toggleSiegeMode(tank);
                else tank.isSieged = true;
                tank.siegeDecisionTimer = 1.8;
              }
            } else {
              // Unsiege if rushed by close-range enemy (< 3.0m), or all targets out of range (> 18.5m), or standoff breaker active
              const isRushed = dist < 3.0;
              const isOutOfRange = dist > 18.5;
              const isStandoffHunt = isStandoffBreakerActive && !clearLOS && dist > 11.0;
              if (isRushed || isOutOfRange || isStandoffHunt) {
                if (sim.toggleSiegeMode) sim.toggleSiegeMode(tank);
                else tank.isSieged = false;
                tank.siegeDecisionTimer = 1.4;
              }
            }
          }
        }

        // 0. TACTIC: BULLDOZER DEMOLITION & CHARGE (Sprint when far, drop plow & ram when close)
        if (tank.weaponType === 'bulldozer_blade') {
          if (dist > 4.2) {
            tank.bladeRaised = true;
            tank.speed = (tank.baseSpeed || 3.8) * 2.0;
            tacticalState = 'sprint';
            if (clearLOS) {
              moveAngle = angleToTarget;
            } else {
              moveAngle = this.getHuntingMoveAngle(sim, tank, bestTarget.x, bestTarget.z);
            }
            moveSpeed = tank.speed;
          } else {
            tank.bladeRaised = false;
            tank.speed = (tank.baseSpeed || 3.8) * 0.9;
            tacticalState = 'ram';
            moveAngle = angleToTarget;
            moveSpeed = tank.speed;
          }
        }
        // Crucio Siege Mode: locked in place while anchored and transforming/bombarding
        else if (isCrucio && (tank.isSieged || (tank.siegeProgress || 0) > 0)) {
          tacticalState = 'siege_bombard';
          moveSpeed = 0;
          tank.vx = 0;
          tank.vz = 0;
        }
        // Standoff breaker: push directly to hunt target
        else if (isStandoffBreakerActive) {
          tacticalState = 'hunt';
          tank.coverPos = null;
          tank.coverTimer = 0;
          moveAngle = clearLOS ? angleToTarget : this.getHuntingMoveAngle(sim, tank, bestTarget.x, bestTarget.z);
          moveSpeed = tank.speed * 1.1;
        }
        // 1. TACTIC: FALL BACK (Critical HP or outmatched point-blank, with duration limit)
        else if (canFallback) {
          tacticalState = 'fallback';
          if (!tank.coverPos || tank.coverTimer <= 0) {
            tank.coverPos = this.findCoverSpot(sim, tank, bestTarget);
            tank.coverTimer = 2.0;
          }

          if (tank.coverPos && Math.hypot(tank.coverPos.x - tank.x, tank.coverPos.z - tank.z) > 0.4) {
            moveAngle = this.getHuntingMoveAngle(sim, tank, tank.coverPos.x, tank.coverPos.z);
            moveSpeed = tank.speed * 1.05;
          } else {
            moveAngle = angleToTarget + Math.PI;
            moveSpeed = tank.speed * 0.95;
          }
        }
        // 2. TACTIC: HIDE BEHIND COVER & PEEK (Reloading slow weapon, with duration limit)
        else if (tank.coverStayTimer < (totalAlive <= 4 ? 2.0 : 3.5) && tank.fireCooldown > 0.35 && (tank.role === 'artillery' || (tank.def && (tank.def.weaponType === 'detonator_cannon' || tank.def.weaponType === 'siege')))) {
          if (!tank.coverPos || tank.coverTimer <= 0) {
            tank.coverPos = this.findCoverSpot(sim, tank, bestTarget);
            tank.coverTimer = 2.2;
          }

          if (tank.coverPos && Math.hypot(tank.coverPos.x - tank.x, tank.coverPos.z - tank.z) > 0.35) {
            tacticalState = 'cover';
            moveAngle = this.getHuntingMoveAngle(sim, tank, tank.coverPos.x, tank.coverPos.z);
            moveSpeed = tank.speed * 0.9;
          } else {
            tacticalState = 'peek';
            moveAngle = angleToTarget;
            moveSpeed = tank.speed * 0.4;
          }
        }
        // 3. TACTIC: GROUP UP (Allied formation / Squad cohesion)
        else if (group.isIsolated && opponents.length >= 2 && !clearLOS) {
          tacticalState = 'group';
          const headingX = Math.cos(angleToTarget) * 0.4 + group.vx;
          const headingZ = Math.sin(angleToTarget) * 0.4 + group.vz;
          moveAngle = Math.atan2(headingZ, headingX);
          moveSpeed = tank.speed * 0.85;
        }
        // 4. TACTIC: FLANK (Scouts & rapid skirmishers)
        else if (tank.role === 'scout' && dist < tank.range * 1.15 && clearLOS) {
          tacticalState = 'flank';
          moveAngle = angleToTarget + (tank.flankDir || 1) * 1.35;
          moveSpeed = tank.speed * 1.1;
        }
        // 5. TACTIC: HUNT (Enemy behind walls/maze -> BFS Corridor Navigation)
        else if (!clearLOS) {
          tacticalState = 'hunt';
          moveAngle = this.getHuntingMoveAngle(sim, tank, bestTarget.x, bestTarget.z);
          moveSpeed = tank.speed;
        }
        // 6. TACTIC: DIRECT ENGAGE (Clear LOS, optimal standoff spacing with forward drive)
        else {
          tacticalState = 'engage';
          const idealDist = tank.role === 'heavy' ? Math.min(6.5, tank.range * 0.55)
            : (tank.role === 'artillery' ? Math.max(7.5, tank.range * 0.82)
            : tank.range * 0.68);

          if (dist < idealDist * 0.75) {
            const backAngle = angleToTarget + Math.PI;
            const testX = tank.x + Math.cos(backAngle) * 0.68;
            const testZ = tank.z + Math.sin(backAngle) * 0.68;
            if (sim.checkSolidCircle(testX, testZ, tank.radius || 0.4) || totalAlive <= 3) {
              // When few tanks remain or cornered, don't retreat indefinitely, flank-slide forward
              const flankAngle = angleToTarget + (tank.flankDir || 1) * 1.05;
              moveAngle = flankAngle;
              moveSpeed = tank.speed * 0.75;
            } else {
              moveAngle = backAngle;
              moveSpeed = tank.speed * 0.85;
            }
          } else if (dist > idealDist * 1.15) {
            const testX = tank.x + Math.cos(angleToTarget) * 0.68;
            const testZ = tank.z + Math.sin(angleToTarget) * 0.68;
            if (sim.checkSolidCircle(testX, testZ, tank.radius || 0.4)) {
              moveAngle = this.getHuntingMoveAngle(sim, tank, bestTarget.x, bestTarget.z);
              moveSpeed = tank.speed;
            } else {
              moveAngle = angleToTarget;
              moveSpeed = tank.speed;
            }
          } else {
            // Forward-closing spiral strafe (closing in rather than pure perpendicular)
            const forwardInwardBias = totalAlive <= 4 ? 0.95 : 1.12;
            const strafeAngle = angleToTarget + (tank.flankDir || 1) * forwardInwardBias;
            const testX = tank.x + Math.cos(strafeAngle) * 0.68;
            const testZ = tank.z + Math.sin(strafeAngle) * 0.68;
            if (sim.checkSolidCircle(testX, testZ, tank.radius || 0.4)) {
              tank.flankDir = -(tank.flankDir || 1);
              moveAngle = angleToTarget + (tank.flankDir || 1) * forwardInwardBias;
            } else {
              moveAngle = strafeAngle;
            }
            moveSpeed = tank.speed * (totalAlive <= 4 ? 0.72 : 0.60);
          }
        }

        tank.tacticalState = tacticalState;

        // Apply separation forces from allies to avoid overlapping
        let finalVx = Math.cos(moveAngle) * moveSpeed + group.vx;
        let finalVz = Math.sin(moveAngle) * moveSpeed + group.vz;

        // Forward Drive: intentional forward pressure towards target to prevent stalling out
        const forwardDriveWeight = totalAlive <= 3 ? 0.38 : (totalAlive <= 6 ? 0.24 : 0.15);
        finalVx += Math.cos(angleToTarget) * (tank.speed * forwardDriveWeight);
        finalVz += Math.sin(angleToTarget) * (tank.speed * forwardDriveWeight);

        const finalMoveAngle = Math.atan2(finalVz, finalVx);
        const finalSpeed = Math.min(tank.speed * 1.25, Math.hypot(finalVx, finalVz));

        // Smooth steering: fixed-hull / fixedHullPrimary tanks orient bodyAngle toward target when engaging with clear LOS
        const isFixedHull = !!(tank.fixedHull || tank.fixedHullPrimary);
        if (isFixedHull && clearLOS && dist <= tank.range * 1.15 && tacticalState !== 'hunt') {
          tank.bodyAngle = this.rotateToward(tank.bodyAngle, aimAngle, 5.2 * dt);
          const idealEngageDist = tank.range * 0.68;
          if (dist < idealEngageDist * 0.65 && totalAlive > 3) {
            tank.vx = -Math.cos(aimAngle) * tank.speed * 0.35 + group.vx * 0.5;
            tank.vz = -Math.sin(aimAngle) * tank.speed * 0.35 + group.vz * 0.5;
          } else if (dist > idealEngageDist * 1.05) {
            tank.vx = Math.cos(tank.bodyAngle) * Math.min(tank.speed, finalSpeed);
            tank.vz = Math.sin(tank.bodyAngle) * Math.min(tank.speed, finalSpeed);
          } else {
            // Forward creep to maintain pressure
            const creepSpeed = tank.speed * (totalAlive <= 4 ? 0.35 : 0.20);
            tank.vx = Math.cos(tank.bodyAngle) * creepSpeed + group.vx * 0.5;
            tank.vz = Math.sin(tank.bodyAngle) * creepSpeed + group.vz * 0.5;
          }
        } else if (tank.isSieged || (tank.siegeProgress || 0) > 0) {
          // Locked in place while in siege mode or transforming
          tank.vx = 0;
          tank.vz = 0;
        } else {
          tank.bodyAngle = this.rotateToward(tank.bodyAngle, finalMoveAngle, 4.5 * dt);
          tank.vx = Math.cos(tank.bodyAngle) * finalSpeed;
          tank.vz = Math.sin(tank.bodyAngle) * finalSpeed;
        }

        // Two-axis independent movement + collision resolution (enables smooth wall sliding)
        this.applySniperBunkerSlot(sim, tank, dt);
        if (tank.netStuckTimer > 0 || tank.isSieged || (tank.siegeProgress || 0) > 0) {
          tank.vx = 0;
          tank.vz = 0;
        }
        tank.radius = 0.40 * (tank.scale || 1.0);
        const startX = tank.x;
        const startZ = tank.z;

        // Try X movement
        tank.x += tank.vx * dt;
        sim.resolveTankGridCollision(tank);

        // Try Z movement
        tank.z += tank.vz * dt;
        sim.resolveTankGridCollision(tank);

        // Check if movement was blocked by a wall
        const actualDistMoved = Math.hypot(tank.x - startX, tank.z - startZ);
        const desiredDist = Math.hypot(tank.vx, tank.vz) * dt;
        if (desiredDist > 0.015 && actualDistMoved < desiredDist * 0.3) {
          tank.stuckTimer = (tank.stuckTimer || 0) + dt;
        } else {
          tank.stuckTimer = Math.max(0, (tank.stuckTimer || 0) - dt * 2.5);
        }

        // If stuck, unstick by flipping strafe direction and pushing away from adjacent wall
        if (tank.stuckTimer > 0.22) {
          tank.flankDir = -(tank.flankDir || 1);
          const tc = Math.floor(tank.x);
          const tr = Math.floor(tank.z);
          for (let r = tr - 1; r <= tr + 1; r++) {
            for (let c = tc - 1; c <= tc + 1; c++) {
              if (r < 0 || r >= sim.rows || c < 0 || c >= sim.cols) continue;
              if (sim.isSolidForTank(sim.getTile(c, r).type)) {
                const wx = c + 0.5;
                const wz = r + 0.5;
                const d = Math.hypot(tank.x - wx, tank.z - wz);
                if (d > 0.001 && d < 0.95) {
                  tank.x += ((tank.x - wx) / d) * 0.12;
                  tank.z += ((tank.z - wz) / d) * 0.12;
                  sim.resolveTankGridCollision(tank);
                }
              }
            }
          }
          if (tank.stuckTimer > 0.6) {
            tank.stuckTimer = 0;
            tank.coverPos = null;
            tank.coverTimer = 0;
            tank.tacticalState = 'hunt';
          }
        }

        // Weapon firing
        const primaryAimAngle = (tank.fixedHull || tank.fixedHullPrimary) ? tank.bodyAngle : tank.turretAngle;
        const primaryAimDiff = Math.abs(this.normalizeAngle(primaryAimAngle - aimAngle));
        const turretAimDiff = Math.abs(this.normalizeAngle(tank.turretAngle - aimAngle));
        const detonatorInFlight = tank.weaponType === 'detonator_cannon'
          && tank.activeDetonatorBullet
          && !tank.activeDetonatorBullet.detonated
          && tank.activeDetonatorBullet.life > 0
          && sim.bullets.includes(tank.activeDetonatorBullet);

        // Weapon firing: ONLY within tank.maxFiringRange (only for sim, prevents firing across the entire megamap)
        const inFiringRange = dist <= firingRange;
        const isCrucioSieged = (tank.hullStyle === 'siege_tank' || (tank.def && tank.def.hullStyle === 'siege_tank')) && (tank.isSieged || (tank.siegeProgress || 0) > 0);
        const canArcOver = isCrucioSieged || tank.weaponType === 'artillery' || tank.weaponType === 'calliope_artillery';
        const targetShootable = inFiringRange && (clearLOS || (canArcOver && dist >= 3.0));

        if (tank.weaponType === 'kamikaze_bomb' && dist <= 1.5) {
          sim.triggerExplosion(tank.x, tank.z, 2.2, tank.damage || 40, true, {
            shooterTank: tank,
            shooterId: tank.id,
            owner: tank.team
          });
          tank.hp = 0;
          tank.dead = true;
          return;
        }
        if (tank.weaponType !== 'bulldozer_blade' && tank.weaponType !== 'kamikaze_bomb' && targetShootable && primaryAimDiff < 0.28 && tank.fireCooldown <= 0 && !detonatorInFlight) {
          if (tank.weaponType === 'sniper_rifle') {
            this.fireSimSniper(sim, tank, bestTarget, bestTarget.x, bestTarget.z, dt);
          } else {
            let tRate = tank.fireRate;
            if (isCrucioSieged) {
              tRate = 1.11; // 3/10 shooting speed rating
            }
            const effRate = (tank.netStuckTimer > 0 || tank.netSlowTimer > 0) ? tRate * 0.5 : tRate;
            tank.fireCooldown = 1.0 / Math.max(0.15, effRate);

            sim.fireTankWeapon(tank, bestTarget.x, bestTarget.z, {
              slot: 'primary',
              projectileId: `sim_${tank.id}_${Date.now()}`
            });
          }
        }

        // Secondary weapon firing (turreted, e.g. Tank 5 side missiles)
        if (clearLOS && inFiringRange && turretAimDiff < 0.34 && (tank.weaponType === 'twin_mg_missile' || (tank.def && tank.def.secondaryWeapon)) && tank.secondaryCooldown <= 0) {
          tank.secondaryCooldown = 1.0 / Math.max(0.2, (tank.def && tank.def.secondaryFireRate) || 0.74);
          sim.fireTankWeapon(tank, bestTarget.x, bestTarget.z, { slot: 'secondary' });
        }

        // TACTIC: Remote Detonation for Tank 9 (detonator_cannon)
        if (tank.activeDetonatorBullet && sim.bullets.includes(tank.activeDetonatorBullet)) {
          const b = tank.activeDetonatorBullet;
          if (!b.detonated && b.life > 0) {
            const dOrb = Math.hypot(b.x - bestTarget.x, b.z - bestTarget.z);
            if (dOrb <= (b.splash || 2.4) * 0.9 || dOrb < 1.8 || b.life < 0.25) {
              sim.detonateBullet(b);
              tank.activeDetonatorBullet = null;
            }
          } else {
            tank.activeDetonatorBullet = null;
          }
        }
      });
    }

    isInTurretFOV(tank, tx, tz, halfFovRad = Math.PI / 6) {
      const ang = Math.atan2(tz - tank.z, tx - tank.x);
      return Math.abs(this.normalizeAngle(ang - tank.turretAngle)) <= halfFovRad;
    }

    updateTankVision(sim, tank, allOpponents, dt) {
      if (!tank.knownEnemies) tank.knownEnemies = new Map();
      const now = this.simTime || 0;
      const aliveIds = new Set();

      for (let i = 0; i < allOpponents.length; i++) {
        const opp = allOpponents[i];
        if (!opp || opp.dead) continue;
        aliveIds.add(opp.id);

        const halfFov = ((tank.fovDeg || 60) * Math.PI) / 360;
        const inFov = this.isInTurretFOV(tank, opp.x, opp.z, halfFov);
        const fTeam = (tank.team === 'red' || tank.team === 'player') ? 'player' : 'enemy';
        const hasLos = inFov && sim.hasLineOfSight(tank.x, tank.z, opp.x, opp.z, false, fTeam);

        if (hasLos) {
          tank.knownEnemies.set(opp.id, {
            id: opp.id,
            x: opp.x,
            z: opp.z,
            vx: opp.vx || 0,
            vz: opp.vz || 0,
            hp: opp.hp,
            maxHp: opp.maxHp,
            role: opp.role,
            isBoss: opp.isBoss,
            maxFiringRange: opp.maxFiringRange,
            turretAngle: opp.turretAngle,
            bodyAngle: opp.bodyAngle,
            fixedHull: opp.fixedHull,
            fixedHullPrimary: opp.fixedHullPrimary,
            lastSeenTime: now,
            visibleNow: true
          });
        } else if (tank.knownEnemies.has(opp.id)) {
          const mem = tank.knownEnemies.get(opp.id);
          const age = now - mem.lastSeenTime;
          if (age <= 3.0) {
            mem.visibleNow = false;
            // Remember only the exact last seen position (zero velocity so aim/pathing doesn't drift off-course)
            mem.vx = 0;
            mem.vz = 0;
          } else {
            tank.knownEnemies.delete(opp.id);
          }
        }
      }

      // Remove dead enemies from memory
      for (const id of tank.knownEnemies.keys()) {
        if (!aliveIds.has(id)) tank.knownEnemies.delete(id);
      }

      return Array.from(tank.knownEnemies.values());
    }

    getWeaponProjectileSpeed(tank) {
      const w = tank.weaponType || 'cannon';
      if (w === 'sniper' || w === 'railgun' || w === 'laser') return 19.0;
      if (w === 'rapid' || w === 'twin_mg_missile' || w === 'gatling') return 14.5;
      if (w === 'rocket' || w === 'quad_homing') return 11.5;
      if (w === 'artillery' || w === 'calliope_artillery' || w === 'siege') return 9.5;
      if (w === 'detonator_cannon') return 10.5;
      return 12.5;
    }

    predictTargetAim(sim, shooter, target) {
      const projSpeed = this.getWeaponProjectileSpeed(shooter);
      const dx = target.x - shooter.x;
      const dz = target.z - shooter.z;
      const dist = Math.hypot(dx, dz);
      const tvx = target.vx || 0;
      const tvz = target.vz || 0;

      // 2-pass iterative ballistic lead prediction
      const t1 = Math.min(0.85, dist / projSpeed);
      const p1x = target.x + tvx * t1;
      const p1z = target.z + tvz * t1;
      const t2 = Math.min(0.85, Math.hypot(p1x - shooter.x, p1z - shooter.z) / projSpeed);
      let predX = target.x + tvx * t2;
      let predZ = target.z + tvz * t2;

      // Clamp lead point if it falls inside a solid wall
      const pc = Math.floor(predX);
      const pr = Math.floor(predZ);
      if (pc < 0 || pc >= sim.cols || pr < 0 || pr >= sim.rows || sim.isSolidForTank(sim.getTile(pc, pr).type)) {
        predX = target.x + tvx * t2 * 0.35;
        predZ = target.z + tvz * t2 * 0.35;
      }

      return {
        x: predX,
        z: predZ,
        angle: Math.atan2(predZ - shooter.z, predX - shooter.x),
        leadTime: t2
      };
    }

    hasFriendlyFireRisk(tank, aimAngle, targetDist, allies) {
      const cosA = Math.cos(aimAngle);
      const sinA = Math.sin(aimAngle);
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        const rx = a.x - tank.x;
        const rz = a.z - tank.z;
        const proj = rx * cosA + rz * sinA;
        if (proj <= 0.3 || proj >= targetDist - 0.3) continue;
        const perp = Math.abs(-rx * sinA + rz * cosA);
        if (perp < (a.radius || 0.4) + 0.35) return true;
      }
      return false;
    }

    evaluateBulletThreats(sim, tank, opponents) {
      let dodgeX = 0;
      let dodgeZ = 0;
      let threatLevel = 0;
      let minTti = 99;

      const bullets = sim.bullets || [];
      const tankR = tank.radius || 0.4;

      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (!b || b.life <= 0) continue;
        if (b.kind === 'heal_orb' || b.kind === 'speed_dart') continue;
        if (b.shooterTank && b.shooterTank.team === tank.team) continue;
        // In Tactical Elite mode, tank only perceives bullets inside its 60-degree turret FOV
        if (!this.isInTurretFOV(tank, b.x, b.z, Math.PI / 6)) continue;

        // Arcing artillery shell splash check
        if (b.destX !== undefined && b.destZ !== undefined) {
          const ex = tank.x - b.destX;
          const ez = tank.z - b.destZ;
          const dBlast = Math.hypot(ex, ez);
          const dangerR = (b.splash || 2.3) + tankR + 0.65;
          if (dBlast < dangerR) {
            const awayX = dBlast > 0.01 ? ex / dBlast : Math.cos(tank.flankDir || 1);
            const awayZ = dBlast > 0.01 ? ez / dBlast : Math.sin(tank.flankDir || 1);
            const w = (1.0 - dBlast / dangerR) * 3.0;
            dodgeX += awayX * w;
            dodgeZ += awayZ * w;
            threatLevel += w;
            const tti = Math.max(0.05, b.life || 0.35);
            if (tti < minTti) minTti = tti;
          }
          continue;
        }

        // Linear / bouncing projectile Closest Point of Approach (CPA)
        const bvx = b.vx || 0;
        const bvz = b.vz || 0;
        const vSq = bvx * bvx + bvz * bvz;
        if (vSq < 0.05) continue;

        const rx = b.x - tank.x;
        const rz = b.z - tank.z;
        const tCpa = Math.max(0, Math.min(1.25, -(rx * bvx + rz * bvz) / vSq));
        const cx = rx + bvx * tCpa;
        const cz = rz + bvz * tCpa;
        const missDist = Math.hypot(cx, cz);
        const hitR = tankR + (b.size || 0.16) + 0.85;

        if (missDist < hitR) {
          const bSpeed = Math.sqrt(vSq);
          const nx = -bvz / bSpeed;
          const nz = bvx / bSpeed;

          // Pick perpendicular side away from bullet CPA and clear of walls
          const sideA = -(cx * nx + cz * nz) >= 0 ? 1 : -1;
          const ax = nx * sideA;
          const az = nz * sideA;
          const testBlocked = sim.checkSolidCircle(tank.x + ax * 0.9, tank.z + az * 0.9, tankR);
          const finalSide = testBlocked ? -sideA : sideA;

          const w = ((1.0 - missDist / hitR) * 2.2) / (tCpa + 0.12);
          dodgeX += nx * finalSide * w;
          dodgeZ += nz * finalSide * w;
          threatLevel += w;
          if (tCpa < minTti) minTti = tCpa;
        }
      }

      // Pre-dodge turret awareness: if an enemy in LOS is aimed at us, juke perpendicularly before they fire
      for (let i = 0; i < opponents.length; i++) {
        const opp = opponents[i];
        const dx = tank.x - opp.x;
        const dz = tank.z - opp.z;
        const d = Math.hypot(dx, dz);
        if (d > (opp.maxFiringRange || 14.5) * 3.0) continue;
        if (!sim.hasLineOfSight(opp.x, opp.z, tank.x, tank.z, false)) continue;

        const oppAim = (opp.fixedHull || opp.fixedHullPrimary) ? opp.bodyAngle : opp.turretAngle;
        const toUs = Math.atan2(dz, dx);
        const aimErr = Math.abs(this.normalizeAngle(oppAim - toUs));
        if (aimErr < 0.28) {
          const nx = -dz / Math.max(0.1, d);
          const nz = dx / Math.max(0.1, d);
          const side = tank.jukeSign || 1;
          const blocked = sim.checkSolidCircle(tank.x + nx * side * 0.9, tank.z + nz * side * 0.9, tankR);
          const finalSide = blocked ? -side : side;
          const w = (1.0 - aimErr / 0.28) * 0.85;
          dodgeX += nx * finalSide * w;
          dodgeZ += nz * finalSide * w;
          threatLevel += w * 0.5;
        }
      }

      const mag = Math.hypot(dodgeX, dodgeZ);
      return {
        dodgeX: mag > 0.001 ? dodgeX / mag : 0,
        dodgeZ: mag > 0.001 ? dodgeZ / mag : 0,
        threatLevel,
        minTti
      };
    }

    findTacticalCoverSpot(sim, tank, opponents, focusTarget, idealDist, pincerPos) {
      const tc = Math.floor(tank.x);
      const tr = Math.floor(tank.z);
      const searchR = 8;
      let bestSpot = null;
      let bestScore = -99999;

      const goalX = pincerPos ? pincerPos.x : (focusTarget ? focusTarget.x : tank.x);
      const goalZ = pincerPos ? pincerPos.z : (focusTarget ? focusTarget.z : tank.z);
      const curDistToGoal = Math.hypot(goalX - tank.x, goalZ - tank.z);

      for (let r = Math.max(1, tr - searchR); r <= Math.min(sim.rows - 2, tr + searchR); r++) {
        for (let c = Math.max(1, tc - searchR); c <= Math.min(sim.cols - 2, tc + searchR); c++) {
          if (sim.isSolidForTank(sim.getTile(c, r).type)) continue;
          const wx = c + 0.5;
          const wz = r + 0.5;
          if (sim.checkSolidCircle(wx, wz, tank.radius || 0.4)) continue;

          // Must be adjacent to hard cover (steel/brick) and NOT next to explosive barrels
          let hasHardCover = false;
          let nearBarrel = false;
          for (let nr = r - 1; nr <= r + 1; nr++) {
            for (let nc = c - 1; nc <= c + 1; nc++) {
              if (nr === r && nc === c) continue;
              const tType = sim.getTile(nc, nr).type;
              if (tType === 'steel' || tType === 'brick') hasHardCover = true;
              if (tType === 'barrel') nearBarrel = true;
            }
          }
          if (!hasHardCover || nearBarrel) continue;

          let exposedCount = 0;
          for (let i = 0; i < opponents.length; i++) {
            const opp = opponents[i];
            const od = Math.hypot(opp.x - wx, opp.z - wz);
            if (od <= (opp.maxFiringRange || 14.5) * 3.0 && sim.hasLineOfSight(wx, wz, opp.x, opp.z, false)) {
              exposedCount++;
            }
          }

          let sc = 0;
          if (exposedCount === 0) sc += 70;
          else if (exposedCount === 1) sc += 25;
          else sc -= exposedCount * 45;

          // Cover-to-cover advance: reward cover spots that move us closer to our flank/pincer position
          const spotDistToGoal = Math.hypot(goalX - wx, goalZ - wz);
          if (spotDistToGoal < curDistToGoal) {
            sc += Math.min(55, (curDistToGoal - spotDistToGoal) * 10);
          }

          // Reward cover spots that allow quick 1-tile corner-peeking onto focusTarget
          if (focusTarget) {
            const dT = Math.hypot(focusTarget.x - wx, focusTarget.z - wz);
            const firingRange = tank.maxFiringRange || 14.5;
            if (dT >= idealDist * 0.62 && dT <= firingRange * 0.94) {
              sc += 34;
            } else if (dT < idealDist * 0.62) {
              sc -= 26;
            }
            const toTAng = Math.atan2(focusTarget.z - wz, focusTarget.x - wx);
            const perpA = toTAng + Math.PI * 0.5;
            const perpB = toTAng - Math.PI * 0.5;
            const peekA = !sim.checkSolidCircle(wx + Math.cos(perpA) * 1.0, wz + Math.sin(perpA) * 1.0, 0.35)
              && sim.hasLineOfSight(wx + Math.cos(perpA) * 1.0, wz + Math.sin(perpA) * 1.0, focusTarget.x, focusTarget.z, false);
            const peekB = !sim.checkSolidCircle(wx + Math.cos(perpB) * 1.0, wz + Math.sin(perpB) * 1.0, 0.35)
              && sim.hasLineOfSight(wx + Math.cos(perpB) * 1.0, wz + Math.sin(perpB) * 1.0, focusTarget.x, focusTarget.z, false);
            if (peekA || peekB) sc += 44;
          }

          const distFromSelf = Math.hypot(wx - tank.x, wz - tank.z);
          sc -= distFromSelf * 3.2;

          if (sc > bestScore) {
            bestScore = sc;
            bestSpot = { x: wx, z: wz };
          }
        }
      }
      return bestSpot;
    }

    detectEncirclementAndRegroup(sim, tank, opponents, allies) {
      let threatSumX = 0;
      let threatSumZ = 0;
      let nearbyEnemies = 0;
      let exposedEnemies = 0;

      for (let i = 0; i < opponents.length; i++) {
        const opp = opponents[i];
        const dx = opp.x - tank.x;
        const dz = opp.z - tank.z;
        const d = Math.hypot(dx, dz);
        const oppRange = opp.maxFiringRange || 14.5;
        const hasLos = d <= oppRange * 3.0 && sim.hasLineOfSight(tank.x, tank.z, opp.x, opp.z, false);
        if (hasLos) exposedEnemies++;
        if (d < Math.max(10.5, oppRange * 0.95) || hasLos) {
          threatSumX += dx / Math.max(0.1, d);
          threatSumZ += dz / Math.max(0.1, d);
          nearbyEnemies++;
        }
      }

      // Count nearby supporting allies within 7.5m
      let nearbyAllies = 0;
      let bestAlly = null;
      let bestAllyScore = -99999;
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        const da = Math.hypot(a.x - tank.x, a.z - tank.z);
        if (da < 7.5) nearbyAllies++;
        const aHp = a.hp / Math.max(1, a.maxHp);
        const sc = aHp * 45 - da * 2.5;
        if (sc > bestAllyScore) {
          bestAllyScore = sc;
          bestAlly = a;
        }
      }

      // Encircled if 2+ nearby enemies have wide angular spread (|avgVec| < 0.68) OR exposed to 2+ enemies alone
      const avgVecMag = nearbyEnemies > 0 ? Math.hypot(threatSumX, threatSumZ) / nearbyEnemies : 1.0;
      const isPinched = nearbyEnemies >= 2 && avgVecMag < 0.68;
      const isOutnumberedHere = nearbyEnemies > nearbyAllies + 1 || (exposedEnemies >= 2 && nearbyAllies === 0);
      const isSurrounded = isPinched || (exposedEnemies >= 2 && (tank.hp / Math.max(1, tank.maxHp)) < 0.65);
      const needRegroup = isSurrounded || isOutnumberedHere || ((tank.hp / Math.max(1, tank.maxHp)) < 0.40 && exposedEnemies >= 1);

      // Compute largest-gap breakout vector: opposite threat centroid, biased toward nearest healthy ally
      let escX = nearbyEnemies > 0 ? -threatSumX : 0;
      let escZ = nearbyEnemies > 0 ? -threatSumZ : 0;
      if (bestAlly) {
        const ax = bestAlly.x - tank.x;
        const az = bestAlly.z - tank.z;
        const aLen = Math.hypot(ax, az) || 1;
        escX += (ax / aLen) * 1.35;
        escZ += (az / aLen) * 1.35;
      }
      const escMag = Math.hypot(escX, escZ);

      return {
        isSurrounded,
        needRegroup,
        exposedEnemies,
        nearbyEnemies,
        nearbyAllies,
        escapeX: escMag > 0.01 ? escX / escMag : 0,
        escapeZ: escMag > 0.01 ? escZ / escMag : 0,
        regroupPos: bestAlly ? { x: bestAlly.x, z: bestAlly.z } : null
      };
    }

    getConnectedAllyMap(sim, aliveTanks) {
      const connectedMap = new Map();
      ['red', 'blue'].forEach((team) => {
        const teamTanks = aliveTanks.filter((t) => t.team === team);
        const n = teamTanks.length;
        const adj = Array.from({ length: n }, () => []);
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const a = teamTanks[i];
            const b = teamTanks[j];
            const d = Math.hypot(a.x - b.x, a.z - b.z);
            const linkRadius = (a.role === 'scout' || b.role === 'scout') ? 20.0 : 5.0;
            if (d <= linkRadius || sim.hasLineOfSight(a.x, a.z, b.x, b.z, false)) {
              adj[i].push(j);
              adj[j].push(i);
            }
          }
        }
        const visited = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
          if (visited[i]) continue;
          const comp = [];
          const q = [i];
          visited[i] = 1;
          while (q.length > 0) {
            const cur = q.shift();
            comp.push(teamTanks[cur]);
            for (const nxt of adj[cur]) {
              if (!visited[nxt]) {
                visited[nxt] = 1;
                q.push(nxt);
              }
            }
          }
          for (const member of comp) {
            connectedMap.set(member.id, comp.filter((t) => t !== member));
          }
        }
      });
      return connectedMap;
    }

    buildTacticalAssignments(sim, aliveTanks, connectedAllyMap = null) {
      const assignments = new Map();
      const allyGraph = connectedAllyMap || this.getConnectedAllyMap(sim, aliveTanks);
      const assignedIds = new Set();
      ['red', 'blue'].forEach((team) => {
        const teamAllies = aliveTanks.filter((t) => t.team === team);
        const opponents = aliveTanks.filter((t) => t.team !== team);
        if (teamAllies.length === 0 || opponents.length === 0) return;

        // Precompute opponent priority base scores (strongly deprioritize scouts when other targets exist)
        const hasNonScout = opponents.some((opp) => opp.role !== 'scout');
        const oppBaseScore = new Map();
        opponents.forEach((opp) => {
          const hpMissing = 1.0 - (opp.hp / Math.max(1, opp.maxHp));
          let s = hpMissing * 52; // Finish low-HP targets first to reduce incoming enemy DPS
          if (opp.role === 'artillery' || opp.isBoss) s += 16;
          if (hasNonScout && opp.role === 'scout') s -= 140; // Ignore low-damage scouts while real threats exist
          let minAllyDist = 99;
          opponents.forEach((other) => {
            if (other !== opp) {
              const d = Math.hypot(other.x - opp.x, other.z - opp.z);
              if (d < minAllyDist) minAllyDist = d;
            }
          });
          if (minAllyDist > 4.5) s += 16; // Isolated enemy bonus
          oppBaseScore.set(opp.id, s);
        });

        // Pair teammates into strike duos only within their daisy-chained comms component
        const paired = new Set();
        teamAllies.forEach((tank) => {
          if (paired.has(tank.id) || assignedIds.has(tank.id)) return;
          const knownAllies = allyGraph.get(tank.id) || [];
          let partner = null;
          let bestPartnerDist = 999;
          knownAllies.forEach((cand) => {
            if (cand === tank || paired.has(cand.id)) return;
            const d = Math.hypot(cand.x - tank.x, cand.z - tank.z);
            if (d < bestPartnerDist) {
              bestPartnerDist = d;
              partner = cand;
            }
          });

          paired.add(tank.id);
          if (partner) paired.add(partner.id);

          const midX = partner ? (tank.x + partner.x) * 0.5 : tank.x;
          const midZ = partner ? (tank.z + partner.z) * 0.5 : tank.z;

          let focusTarget = opponents[0];
          let bestTargetScore = -99999;
          opponents.forEach((opp) => {
            const d = Math.hypot(opp.x - midX, opp.z - midZ);
            const losA = sim.hasLineOfSight(tank.x, tank.z, opp.x, opp.z, false);
            const losB = partner ? sim.hasLineOfSight(partner.x, partner.z, opp.x, opp.z, false) : false;
            let sc = (oppBaseScore.get(opp.id) || 0) - d * 1.3;
            if (losA) sc += 22;
            if (losB) sc += 14;
            if (sc > bestTargetScore) {
              bestTargetScore = sc;
              focusTarget = opp;
            }
          });

          const baseAng = Math.atan2(midZ - focusTarget.z, midX - focusTarget.x);
          const knownGroupSize = 1 + knownAllies.length;
          const outnumbered = knownGroupSize < opponents.length;
          const flankSpread = outnumbered ? 0.65 : 1.15; // Tighten formation when outnumbered so we don't get picked off
          if (partner) {
            const angA = Math.atan2(tank.z - focusTarget.z, tank.x - focusTarget.x);
            const angB = Math.atan2(partner.z - focusTarget.z, partner.x - focusTarget.x);
            const cross = this.normalizeAngle(angA - angB);
            const signA = cross >= 0 ? 1 : -1;
            assignments.set(tank.id, {
              target: focusTarget,
              partner,
              pincerAngle: baseAng + signA * flankSpread
            });
            assignments.set(partner.id, {
              target: focusTarget,
              partner: tank,
              pincerAngle: baseAng - signA * flankSpread
            });
          } else {
            assignments.set(tank.id, {
              target: focusTarget,
              partner: null,
              pincerAngle: baseAng + (tank.pincerSign || 1) * (outnumbered ? 0.45 : 0.8)
            });
          }
        });
      });
      return assignments;
    }

    getEliteNet(team) {
      if (this.teamEliteNets && team && this.teamEliteNets[team] !== undefined) {
        return this.teamEliteNets[team];
      }
      return this.eliteNet || null;
    }

    computeTankRLMod(net, sim, tank, opponents, allies, bestTarget, dist, clearLOS, threat, hpRatio, exposedNow, isReloading, encirclement) {
      if (!net) return null;
      const dAlly = allies.length > 0 ? Math.min(...allies.map((a) => Math.hypot(a.x - tank.x, a.z - tank.z))) : 15;
      const obs = [
        hpRatio * 2 - 1,
        isReloading ? 1 : -1,
        Math.min(1, exposedNow / 3) * 2 - 1,
        Math.min(1, threat.threatLevel / 2) * 2 - 1,
        clearLOS ? 1 : -1,
        Math.min(1, dist / 20) * 2 - 1,
        Math.min(1, allies.length / 4) * 2 - 1,
        Math.min(1, opponents.length / 4) * 2 - 1,
        Math.min(1, dAlly / 12) * 2 - 1,
        encirclement && encirclement.needRegroup ? 1 : -1,
        encirclement && encirclement.isSurrounded ? 1 : -1,
        Math.min(1, (this.standoffTimer || 0) / 8) * 2 - 1,
        tank.role === 'heavy' ? 1 : -1,
        tank.role === 'artillery' ? 1 : -1,
        bestTarget && bestTarget.visibleNow ? 1 : -1,
        bestTarget ? ((bestTarget.hp / Math.max(1, bestTarget.maxHp)) * 2 - 1) : 0
      ];
      // 16 -> 16 (tanh) -> 5 (exp-clamped multipliers in [0.35, 2.5])
      const hSize = net.h || 16;
      const hid = new Float64Array(hSize);
      for (let j = 0; j < hSize; j++) {
        let sum = net.b1[j];
        const base = j * 16;
        for (let i = 0; i < 16; i++) sum += obs[i] * net.w1[base + i];
        hid[j] = Math.tanh(sum);
      }
      const out = [1, 1, 1, 1, 1];
      for (let k = 0; k < 5; k++) {
        let sum = net.b2[k];
        const base = k * hSize;
        for (let j = 0; j < hSize; j++) sum += hid[j] * net.w2[base + j];
        out[k] = Math.max(0.35, Math.min(2.5, Math.exp(Math.max(-1.2, Math.min(1.0, sum)))));
      }
      return { agg: out[0], cover: out[1], dodge: out[2], flank: out[3], regroup: out[4] };
    }

    getEliteWeights(team) {
      if (this.teamEliteWeights && team && this.teamEliteWeights[team]) {
        return this.teamEliteWeights[team];
      }
      if (this.eliteWeights) return this.eliteWeights;
      return {
        exposedPenalty: 38.3,
        wantHideExposedPenalty: 76,
        crossfirePenalty: 38.1,
        coverBonus: 24,
        safeMinDistPenalty: 51.2,
        dodgeBase: 28.7,
        dodgeScale: 59.3,
        escapeWeight: 84.7,
        regroupWeight: 128,
        coverMoveWantHide: 63.1,
        coverMoveStandoff: 24.8,
        peekShotBonus: 88.2,
        pincerBase: 23.5,
        pincerStandoff: 48,
        allySpacingPenalty: 32.9
      };
    }

    scoreCandidateMove(sim, tank, cx, cz, opponents, allies, focusTarget, pincerPos, threat, isReloading, idealDist, wantHide, encirclement) {
      const ew = this.getEliteWeights(tank.team);
      const rl = tank._rlMod;
      const hpRatio = tank.hp / Math.max(1, tank.maxHp);
      const role = tank.role || 'standard';
      const mAgg = (rl ? rl.agg : 1.0) * (role === 'heavy' && hpRatio > 0.5 ? 1.25 : (role === 'artillery' ? 0.85 : 1.0));
      const mCov = (rl ? rl.cover : 1.0) * (role === 'heavy' && hpRatio > 0.55 ? 0.58 : (role === 'artillery' ? 1.38 : 1.0));
      const mDod = (rl ? rl.dodge : 1.0) * (role === 'flanker' ? 1.25 : (role === 'heavy' ? 0.75 : 1.0));
      const mFlk = (rl ? rl.flank : 1.0) * (role === 'flanker' ? 1.40 : (role === 'artillery' ? 0.55 : 1.0));
      const mReg = rl ? rl.regroup : 1.0;
      const tankR = tank.radius || 0.4;
      if (cx < tankR + 0.5 || cx > sim.cols - tankR - 0.5 || cz < tankR + 0.5 || cz > sim.rows - tankR - 0.5) {
        return -99999;
      }
      if (sim.checkSolidCircle(cx, cz, tankR)) {
        return -99999;
      }

      let score = 0;

      // 1. PRIMARY GOAL: Minimize Damage Taken (break LOS when reloading/hurt, avoid crossfire & open center)
      let exposedCount = 0;
      let minOppDist = 999;
      for (let i = 0; i < opponents.length; i++) {
        const opp = opponents[i];
        const d = Math.hypot(opp.x - cx, opp.z - cz);
        if (d < minOppDist) minOppDist = d;
        const oppRange = opp.maxFiringRange || 14.5;
        if (d <= oppRange * 3.0 && sim.hasLineOfSight(cx, cz, opp.x, opp.z, false)) {
          exposedCount++;
        }
      }

      // Heavy penalty for being in enemy LOS while reloading/hurt, or in multi-enemy crossfire
      score -= exposedCount * (wantHide ? ew.wantHideExposedPenalty * mCov : ew.exposedPenalty * mCov);
      if (exposedCount >= 2) {
        score -= (exposedCount - 1) * ew.crossfirePenalty * mCov;
      }

      // Check adjacent hard cover vs exposed open ground & avoid explosive barrels
      const tc = Math.floor(cx);
      const tr = Math.floor(cz);
      let nearHardCover = false;
      let nearBarrel = false;
      for (let r = Math.max(0, tr - 1); r <= Math.min(sim.rows - 1, tr + 1); r++) {
        for (let c = Math.max(0, tc - 1); c <= Math.min(sim.cols - 1, tc + 1); c++) {
          const tType = sim.getTile(c, r).type;
          if (tType === 'steel' || tType === 'brick') nearHardCover = true;
          if (tType === 'barrel') nearBarrel = true;
        }
      }
      if (nearHardCover && exposedCount <= 1) score += ew.coverBonus * mCov;
      if (nearBarrel) score -= 55;

      // Stay out of the open center killzone when multiple enemies can see us
      if (!nearHardCover && opponents.length >= 2 && exposedCount >= 2) {
        score -= 28;
      }

      // Safe standoff / kiting distance (high-HP heavies push in; artillery/snipers stay far back)
      const safeMinDist = tank.weaponType === 'bulldozer_blade' ? 0.8
        : (role === 'heavy' ? Math.max(2.6, idealDist * 0.55)
        : (role === 'artillery' ? Math.max(7.2, idealDist * 0.78)
        : Math.max(4.6, idealDist * 0.70)));
      if (minOppDist < safeMinDist) {
        const distPenMult = role === 'artillery' ? 1.45 : (role === 'heavy' ? 0.7 : 1.0);
        score -= (safeMinDist - minOppDist) * ew.safeMinDistPenalty * distPenMult;
      }

      // Active projectile evasion & pre-dodge alignment
      if (threat.threatLevel > 0.04) {
        const mx = cx - tank.x;
        const mz = cz - tank.z;
        const mLen = Math.hypot(mx, mz) || 1;
        const dot = (mx / mLen) * threat.dodgeX + (mz / mLen) * threat.dodgeZ;
        score += dot * Math.min(180, (ew.dodgeBase + threat.threatLevel * ew.dodgeScale) * mDod);
      }

      // Anti-encirclement breakout & fallback-to-teammates override
      if (encirclement && encirclement.needRegroup) {
        const mx = cx - tank.x;
        const mz = cz - tank.z;
        const mLen = Math.hypot(mx, mz);
        if (mLen < 0.05) {
          // Never sit still while surrounded or outnumbered!
          score -= encirclement.isSurrounded ? 130 : 65;
        } else {
          if (encirclement.escapeX !== 0 || encirclement.escapeZ !== 0) {
            const escDot = (mx / mLen) * encirclement.escapeX + (mz / mLen) * encirclement.escapeZ;
            score += escDot * (encirclement.isSurrounded ? ew.escapeWeight * 1.45 : ew.escapeWeight) * mReg;
          }
          if (encirclement.regroupPos) {
            const rx = encirclement.regroupPos.x - tank.x;
            const rz = encirclement.regroupPos.z - tank.z;
            const rLen = Math.hypot(rx, rz);
            if (rLen > 2.2) {
              const rDot = (mx / mLen) * (rx / rLen) + (mz / mLen) * (rz / rLen);
              score += rDot * ew.regroupWeight * mReg;
            }
          }
        }
      }

      // Retreat toward cover spot while reloading or low HP, OR bound cover-to-cover when breaking stalemate
      const coverMoveWeight = wantHide ? ew.coverMoveWantHide * mCov : (this.standoffTimer > 1.8 && exposedCount === 0 ? ew.coverMoveStandoff * mCov : 0);
      if (coverMoveWeight > 0 && tank.tacticalCoverPos) {
        const toCx = tank.tacticalCoverPos.x - tank.x;
        const toCz = tank.tacticalCoverPos.z - tank.z;
        const cLen = Math.hypot(toCx, toCz);
        if (cLen > 0.35) {
          const mx = cx - tank.x;
          const mz = cz - tank.z;
          const mLen = Math.hypot(mx, mz) || 1;
          score += ((mx / mLen) * (toCx / cLen) + (mz / mLen) * (toCz / cLen)) * coverMoveWeight;
        }
      }

      // 2. SECONDARY GOAL: Maximize Damage Dealt (slice-the-pie peek when ready + flank/enclose)
      if (focusTarget) {
        const dTarget = Math.hypot(focusTarget.x - cx, focusTarget.z - cz);
        const hasTargetLOS = sim.hasLineOfSight(cx, cz, focusTarget.x, focusTarget.z, false);
        const baseRange = tank.maxFiringRange || 14.5;
        const firingRange = hasTargetLOS ? baseRange * 3.0 : baseRange;

        if (!wantHide && !isReloading) {
          if (hasTargetLOS && dTarget <= firingRange * 0.96 && dTarget >= safeMinDist * 0.80) {
            // Reward 1v1 peek strongly so ready tanks actually step out to take the shot!
            score += (exposedCount <= 1 ? ew.peekShotBonus : 34) * mAgg;
          } else if (dTarget <= firingRange) {
            score += 18 * mAgg;
          }
        }

        // Coordinated flank / pincer advance (stronger when standoff drags on so teams enclose instead of camping)
        if (pincerPos && !wantHide) {
          const toPx = pincerPos.x - tank.x;
          const toPz = pincerPos.z - tank.z;
          const pLen = Math.hypot(toPx, toPz);
          if (pLen > 0.5) {
            const mx = cx - tank.x;
            const mz = cz - tank.z;
            const mLen = Math.hypot(mx, mz) || 1;
            const pDot = (mx / mLen) * (toPx / pLen) + (mz / mLen) * (toPz / pLen);
            const pincerWeight = (this.standoffTimer > 1.8 ? ew.pincerStandoff : ew.pincerBase) * mFlk;
            score += pDot * pincerWeight;
          }
        }
      }

      // Role-specific positioning:
      // Heavies anchor the frontline ahead of fragile allies; Support stays tucked near allies
      if (role === 'heavy' && focusTarget && allies.length > 0 && hpRatio > 0.4) {
        const fragileAlly = allies.find((a) => a.role === 'artillery' || a.role === 'support' || (a.hp / Math.max(1, a.maxHp)) < 0.45);
        if (fragileAlly) {
          const dCandToEnemy = Math.hypot(focusTarget.x - cx, focusTarget.z - cz);
          const dFragileToEnemy = Math.hypot(focusTarget.x - fragileAlly.x, focusTarget.z - fragileAlly.z);
          if (dCandToEnemy < dFragileToEnemy) score += 26;
        }
      } else if (role === 'support' && allies.length > 0) {
        let minAllyD = 999;
        for (let i = 0; i < allies.length; i++) {
          const da = Math.hypot(allies[i].x - cx, allies[i].z - cz);
          if (da < minAllyD) minAllyD = da;
        }
        if (minAllyD <= 4.2) score += 28;
        else if (minAllyD > 5.5) score -= (minAllyD - 5.5) * 18;
      }

      // Maintain clean spacing from allies (avoid crowding or blocking escape routes)
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        const da = Math.hypot(a.x - cx, a.z - cz);
        if (da < 2.0) {
          score -= (2.0 - da) * ew.allySpacingPenalty;
        }
      }

      return score;
    }

    measureSightDistance(sim, x, z, angle, maxDist = 10.0) {
      const step = 0.45;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      for (let d = step; d <= maxDist; d += step) {
        const px = x + cosA * d;
        const pz = z + sinA * d;
        const col = Math.floor(px);
        const row = Math.floor(pz);
        if (col < 0 || col >= sim.cols || row < 0 || row >= sim.rows) return d - step;
        const tile = sim.getTile(col, row);
        if (tile && (tile.type === 'steel' || tile.type === 'brick' || tile.type === 'crate' || tile.type === 'barrel' || tile.type === 'gate')) {
          return d - step;
        }
      }
      return maxDist;
    }

    choosePurposefulLookAngle(sim, tank, primaryAngle, biasAngle, dt) {
      if (tank.alertTimer > 0 && tank.alertAngle != null) {
        return tank.alertAngle;
      }
      tank.lookHoldTimer = Math.max(0, (tank.lookHoldTimer || 0) - dt);
      if (tank.lookHoldTimer > 0 && tank.purposefulLookAngle != null) {
        // Keep current purposeful glance unless a wall is now blocking it closely
        if (this.measureSightDistance(sim, tank.x, tank.z, tank.purposefulLookAngle, 3.0) >= 1.5) {
          return tank.purposefulLookAngle;
        }
      }

      const candidates = [primaryAngle];
      if (biasAngle != null) candidates.push(biasAngle);
      candidates.push(primaryAngle + 0.48, primaryAngle - 0.48);
      for (let i = 0; i < 8; i++) {
        candidates.push((i * Math.PI) / 4);
      }

      let bestAng = primaryAngle;
      let bestScore = -1e9;
      tank.lookSweepStep = ((tank.lookSweepStep || 0) + 1) % 3;

      for (let i = 0; i < candidates.length; i++) {
        const ang = this.normalizeAngle(candidates[i]);
        const openDist = this.measureSightDistance(sim, tank.x, tank.z, ang, 10.0);
        if (openDist < 1.5) continue; // Ignore directions staring straight into a wall

        let score = openDist * 1.4;
        const alignMove = Math.cos(this.normalizeAngle(ang - primaryAngle));
        score += alignMove * 3.8;
        if (biasAngle != null) {
          score += Math.cos(this.normalizeAngle(ang - biasAngle)) * 2.6;
        }
        // Periodically glance down intersecting side corridors instead of locking on only one hall
        if (tank.purposefulLookAngle != null && tank.lookSweepStep === 2) {
          const diffPrev = Math.abs(this.normalizeAngle(ang - tank.purposefulLookAngle));
          if (diffPrev > 0.7 && diffPrev < 2.5) score += 3.2;
        }
        if (score > bestScore) {
          bestScore = score;
          bestAng = ang;
        }
      }

      tank.purposefulLookAngle = bestAng;
      tank.lookHoldTimer = 0.65 + Math.random() * 0.45;
      return bestAng;
    }

    pickTacticalExploreWaypoint(sim, tank, allies, teamIndex, teamCount) {
      // Scouts always split off to sweep individually; other tanks group into buddy pairs when 3+ are alive
      const isScout = tank.role === 'scout';
      const groupSize = isScout ? 1 : (teamCount >= 3 ? 2 : 1);
      const groupIdx = isScout ? teamIndex : Math.floor(teamIndex / groupSize);
      const isLeader = isScout || (teamIndex % groupSize) === 0;
      const leader = isLeader ? tank : allies[teamIndex - 1] || tank;

      if (!isLeader && leader && !leader.dead && leader.exploreTarget) {
        const dLeader = Math.hypot(leader.x - tank.x, leader.z - tank.z);
        // Stay with buddy if trailing behind, otherwise share buddy's sector target
        tank.exploreTarget = dLeader > 4.2 ? { x: leader.x, z: leader.z } : leader.exploreTarget;
        return tank.exploreTarget;
      }

      if (tank.exploreTarget && tank.exploreTimer > 0 && Math.hypot(tank.x - tank.exploreTarget.x, tank.z - tank.exploreTarget.z) > 2.2) {
        return tank.exploreTarget;
      }

      // Divide sectors across groups so the team sweeps North, Center, South, and far enemy lanes
      const isRed = tank.team === 'red';
      const farX = isRed ? 0.78 : 0.22;
      const midX = 0.50;
      const sectorAnchors = [
        [farX, 0.22],
        [farX, 0.78],
        [farX, 0.50],
        [midX, 0.22],
        [midX, 0.78],
        [midX, 0.50]
      ];
      tank.exploreStep = (tank.exploreStep || 0) + 1;
      const sec = sectorAnchors[(groupIdx + tank.exploreStep - 1) % sectorAnchors.length];
      const baseC = Math.max(1, Math.min(sim.cols - 2, Math.floor(sim.cols * sec[0])));
      const baseR = Math.max(1, Math.min(sim.rows - 2, Math.floor(sim.rows * sec[1])));

      // Find nearest passable empty tile near the sector anchor
      let bestPt = { x: baseC + 0.5, z: baseR + 0.5 };
      let bestD = 9999;
      for (let r = Math.max(1, baseR - 3); r <= Math.min(sim.rows - 2, baseR + 3); r++) {
        for (let c = Math.max(1, baseC - 3); c <= Math.min(sim.cols - 2, baseC + 3); c++) {
          const t = sim.getTile(c, r);
          if (t && t.type === 'empty') {
            const d = Math.hypot(c - baseC, r - baseR);
            if (d < bestD) {
              bestD = d;
              bestPt = { x: c + 0.5, z: r + 0.5 };
            }
          }
        }
      }
      tank.exploreTarget = bestPt;
      tank.exploreTimer = 7.5 + Math.random() * 2.5;
      return bestPt;
    }

    updateTacticalEliteAI(dt) {
      const sim = this.activeSim;
      if (!sim) return;
      const aliveTanks = this.simTanks.filter((t) => !t.dead);
      this.standoffTimer = (this.standoffTimer || 0) + dt;

      const connectedAllyMap = this.getConnectedAllyMap(sim, aliveTanks);
      const assignments = this.buildTacticalAssignments(sim, aliveTanks, connectedAllyMap);

      aliveTanks.forEach((tank) => {
        if (tank.netStuckTimer > 0) tank.netStuckTimer = Math.max(0, tank.netStuckTimer - dt);
        if (tank.netSlowTimer > 0) tank.netSlowTimer = Math.max(0, tank.netSlowTimer - dt);

        const coolRate = (tank.netStuckTimer > 0 || tank.netSlowTimer > 0) ? 0.5 : 1.0;
        tank.fireCooldown -= dt * coolRate;
        tank.secondaryCooldown -= dt * coolRate;
        if (tank.ammoReloadTimer > 0) {
          tank.ammoReloadTimer = Math.max(0, tank.ammoReloadTimer - dt);
          if (tank.ammoReloadTimer <= 0) {
            tank.ammoShotsLeft = 10;
          }
        }
        tank.tacticalCoverTimer = Math.max(0, (tank.tacticalCoverTimer || 0) - dt);
        tank.flashTime = Math.max(0, (tank.flashTime || 0) - dt);
        tank.flash = tank.flashTime > 0 ? 1 : 0;
        tank.recoil = Math.max(0, tank.recoil - dt * 4.2);

        tank.jukeFlipTimer = (tank.jukeFlipTimer || 0.5) - dt;
        if (tank.jukeFlipTimer <= 0) {
          tank.jukeSign = -(tank.jukeSign || 1);
          tank.jukeFlipTimer = 0.42 + Math.random() * 0.45;
        }

        // Alertness from incoming hits: remember shot direction so tank can turn its turret and look
        if (tank.lastHitAlertTimer > 0 && tank.lastHitAngle != null) {
          tank.alertAngle = tank.lastHitAngle;
          tank.alertTimer = 2.4;
          tank.lastHitAlertTimer = 0;
        }
        tank.alertTimer = Math.max(0, (tank.alertTimer || 0) - dt);

        const allOpponents = aliveTanks.filter((t) => t.team !== tank.team);
        if (allOpponents.length === 0) return;
        // Teammate awareness: only teammates within 5 blocks or in LOS (daisy-chained)
        const allies = connectedAllyMap.get(tank.id) || [];

        // 60-degree (or 120-degree for Scout) Turret FOV + 3-second Object Permanence + Daisy-Chained Ally Intel
        let opponents = this.updateTankVision(sim, tank, allOpponents, dt);
        if (allies.length > 0) {
          const merged = new Map(opponents.map((o) => [o.id, o]));
          allies.forEach((ally) => {
            if (!ally.knownEnemies) return;
            ally.knownEnemies.forEach((mem, id) => {
              if (mem.visibleNow && !merged.has(id)) {
                merged.set(id, Object.assign({}, mem, { visibleNow: false }));
              }
            });
          });
          opponents = Array.from(merged.values());
        }

        // Scouts always keep scouting for more tanks (ignore shooting/damage-avoidance duels);
        // other tanks explore when no enemy is visible or remembered in 3s object permanence
        if (opponents.length === 0 || tank.role === 'scout') {
          tank.exploreTimer = Math.max(0, (tank.exploreTimer || 0) - dt);
          const teamUnits = [tank, ...allies].sort((a, b) => (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));
          const teamIdx = Math.max(0, teamUnits.indexOf(tank));
          const expPt = this.pickTacticalExploreWaypoint(sim, tank, teamUnits, teamIdx, teamUnits.length);
          const patrolAng = this.getHuntingMoveAngle(sim, tank, expPt.x, expPt.z);
          const lookAng = this.choosePurposefulLookAngle(sim, tank, patrolAng, null, dt);
          tank.turretAngle = this.rotateToward(tank.turretAngle, lookAng, 12.0 * dt);
          const moveSpeedMult = tank.role === 'scout' ? 1.0 : 0.85;
          if (!tank.isSieged && !(tank.siegeProgress > 0) && !(tank.netStuckTimer > 0)) {
            tank.bodyAngle = this.rotateToward(tank.bodyAngle, patrolAng, 9.0 * dt);
            tank.vx = Math.cos(patrolAng) * tank.speed * moveSpeedMult;
            tank.vz = Math.sin(patrolAng) * tank.speed * moveSpeedMult;
            tank.x += tank.vx * dt;
            sim.resolveTankGridCollision(tank);
            tank.z += tank.vz * dt;
            sim.resolveTankGridCollision(tank);
          } else {
            tank.vx = 0;
            tank.vz = 0;
          }
          return;
        }

        const assign = assignments.get(tank.id);
        let bestTarget = (assign && assign.target) ? opponents.find((o) => o.id === assign.target.id) : null;
        if (!bestTarget) {
          const hasNonScoutKnown = opponents.some((o) => o.role !== 'scout');
          bestTarget = opponents.slice().sort((a, b) => {
            if (hasNonScoutKnown && (a.role === 'scout') !== (b.role === 'scout')) {
              return a.role === 'scout' ? 1 : -1;
            }
            if (a.visibleNow !== b.visibleNow) return a.visibleNow ? -1 : 1;
            const da = Math.hypot(a.x - tank.x, a.z - tank.z);
            const db = Math.hypot(b.x - tank.x, b.z - tank.z);
            return da - db;
          })[0];
        }
        tank.target = bestTarget;

        const dx = bestTarget.x - tank.x;
        const dz = bestTarget.z - tank.z;
        const dist = Math.hypot(dx, dz);
        const fTeam = (tank.team === 'red' || tank.team === 'player') ? 'player' : 'enemy';
        const clearLOS = !!bestTarget.visibleNow && sim.hasLineOfSight(tank.x, tank.z, bestTarget.x, bestTarget.z, false, fTeam);
        const baseFiringRange = tank.maxFiringRange || (tank.role === 'artillery' ? 20.0 : 14.5);
        // In Tactical Elite mode, direct line of sight grants triple firing range
        const firingRange = clearLOS ? baseFiringRange * 3.0 : baseFiringRange;
        tank.range = clearLOS ? (tank.baseRange || 9.5) * 3.0 : (tank.baseRange || 9.5);

        // Pre-aimed ballistic lead prediction + snappy turret control (12 rad/s);
        // if target is only remembered behind a wall, look toward alert shot or open corner/hallway instead of staring into brick
        const aimInfo = this.predictTargetAim(sim, tank, bestTarget);
        const aimAngle = aimInfo.angle;
        let desiredLookAngle = aimAngle;
        if (!bestTarget.visibleNow) {
          if (tank.alertTimer > 0 && tank.alertAngle != null) {
            desiredLookAngle = tank.alertAngle;
          } else if (this.measureSightDistance(sim, tank.x, tank.z, aimAngle, 2.2) < 1.5) {
            const huntPeekAng = this.getHuntingMoveAngle(sim, tank, bestTarget.x, bestTarget.z);
            desiredLookAngle = this.choosePurposefulLookAngle(sim, tank, huntPeekAng, aimAngle, dt);
          }
        }
        tank.turretAngle = this.rotateToward(tank.turretAngle, desiredLookAngle, 12.0 * dt);

        // Threat & exposure assessment
        const threat = this.evaluateBulletThreats(sim, tank, opponents);
        const hpRatio = tank.hp / Math.max(1, tank.maxHp);

        let exposedNow = 0;
        opponents.forEach((opp) => {
          const od = Math.hypot(opp.x - tank.x, opp.z - tank.z);
          if (od <= (opp.maxFiringRange || 14.5) * 3.0 && sim.hasLineOfSight(tank.x, tank.z, opp.x, opp.z, false)) {
            exposedNow++;
          }
        });

        // Crucio Siege transformation logic (unsiege immediately if threatened or rushed)
        const isCrucio = tank.hullStyle === 'siege_tank' || (tank.def && tank.def.hullStyle === 'siege_tank');
        if (isCrucio) {
          tank.siegeDecisionTimer = Math.max(0, (tank.siegeDecisionTimer || 0) - dt);
          if (tank.siegeDecisionTimer <= 0) {
            if (!tank.isSieged && dist >= 5.2 && dist <= firingRange && exposedNow <= 1 && threat.threatLevel < 0.35) {
              if (sim.toggleSiegeMode) sim.toggleSiegeMode(tank);
              else tank.isSieged = true;
              tank.siegeDecisionTimer = 1.6;
            } else if (tank.isSieged && (dist < 4.0 || dist > 18.5 || threat.threatLevel > 0.6 || exposedNow >= 2 || (this.standoffTimer > 5.5 && !clearLOS))) {
              if (sim.toggleSiegeMode) sim.toggleSiegeMode(tank);
              else tank.isSieged = false;
              tank.siegeDecisionTimer = 1.2;
            }
          }
        }

        const idealDist = tank.weaponType === 'bulldozer_blade' ? 1.2
          : (tank.role === 'heavy' ? Math.min(5.2, firingRange * 0.48)
          : (tank.role === 'artillery' ? Math.max(10.5, firingRange * 0.90)
          : (tank.role === 'flanker' ? Math.max(5.5, firingRange * 0.65)
          : (tank.role === 'support' ? Math.max(7.8, firingRange * 0.78)
          : (tank.role === 'scout' ? Math.max(8.5, firingRange * 0.85)
          : Math.max(6.2, firingRange * 0.72))))));

        const isReloading = (tank.fireCooldown > 0.25 || (tank.ammoReloadTimer || 0) > 0) && tank.weaponType !== 'bulldozer_blade';
        const encirclement = this.detectEncirclementAndRegroup(sim, tank, opponents, allies);
        const lowHpThresh = tank.role === 'heavy' ? 0.28 : (tank.role === 'artillery' ? 0.55 : 0.42);
        const wantHide = (isReloading && exposedNow > 0) || (tank.ammoReloadTimer > 0) || (hpRatio < lowHpThresh && exposedNow > 0) || exposedNow >= (tank.role === 'heavy' && hpRatio > 0.6 ? 3 : 2) || encirclement.needRegroup;
        tank._rlMod = this.computeTankRLMod(this.getEliteNet(tank.team), sim, tank, opponents, allies, bestTarget, dist, clearLOS, threat, hpRatio, exposedNow, isReloading, encirclement);

        // If a nearby teammate is surrounded/retreating, counter-pinch the closest enemy threatening them!
        let effectiveTarget = bestTarget;
        if (!encirclement.needRegroup && allies.length > 0) {
          let distressedAlly = null;
          for (let i = 0; i < allies.length; i++) {
            const a = allies[i];
            if ((a.hp / Math.max(1, a.maxHp)) < 0.48 || a.flashTime > 0) {
              if (Math.hypot(a.x - tank.x, a.z - tank.z) < 12.0) {
                distressedAlly = a;
                break;
              }
            }
          }
          if (distressedAlly) {
            let closestThreatToAlly = null;
            let minTDist = 999;
            opponents.forEach((opp) => {
              const dToAlly = Math.hypot(opp.x - distressedAlly.x, opp.z - distressedAlly.z);
              if (dToAlly < minTDist && sim.hasLineOfSight(tank.x, tank.z, opp.x, opp.z, false)) {
                minTDist = dToAlly;
                closestThreatToAlly = opp;
              }
            });
            if (closestThreatToAlly) effectiveTarget = closestThreatToAlly;
          }
        }
        tank.target = effectiveTarget;

        let pincerPos = null;
        if (assign) {
          const pDist = Math.min(firingRange * 0.86, idealDist);
          pincerPos = {
            x: effectiveTarget.x + Math.cos(assign.pincerAngle) * pDist,
            z: effectiveTarget.z + Math.sin(assign.pincerAngle) * pDist
          };
        }

        // Refresh tactical cover spot near pillars/walls when hiding or advancing cover-to-cover
        if ((!tank.tacticalCoverPos || tank.tacticalCoverTimer <= 0) && (wantHide || !clearLOS || this.standoffTimer > 1.8)) {
          const coverGoal = encirclement.needRegroup && encirclement.regroupPos ? encirclement.regroupPos : pincerPos;
          tank.tacticalCoverPos = this.findTacticalCoverSpot(sim, tank, opponents, effectiveTarget, idealDist, coverGoal);
          tank.tacticalCoverTimer = 0.9;
        }

        // Sample 12 radial directions (30 deg steps) at 0.9m lookahead + current position
        let bestMoveScore = this.scoreCandidateMove(sim, tank, tank.x, tank.z, opponents, allies, effectiveTarget, pincerPos, threat, isReloading, idealDist, wantHide, encirclement);
        // Never allow sitting still when surrounded or under active fire
        if (encirclement.isSurrounded || exposedNow >= 1 || threat.threatLevel > 0.15) {
          bestMoveScore -= 45;
        }
        let bestDx = 0;
        let bestDz = 0;
        const stepSample = 0.9;

        for (let k = 0; k < 12; k++) {
          const ang = (k * Math.PI) / 6;
          const cx = tank.x + Math.cos(ang) * stepSample;
          const cz = tank.z + Math.sin(ang) * stepSample;
          const sc = this.scoreCandidateMove(sim, tank, cx, cz, opponents, allies, effectiveTarget, pincerPos, threat, isReloading, idealDist, wantHide, encirclement);
          if (sc > bestMoveScore) {
            bestMoveScore = sc;
            bestDx = Math.cos(ang);
            bestDz = Math.sin(ang);
          }
        }

        // If regrouping behind walls, also test BFS path directly toward teammate cluster
        if (encirclement.needRegroup && encirclement.regroupPos) {
          const regAng = this.getHuntingMoveAngle(sim, tank, encirclement.regroupPos.x, encirclement.regroupPos.z);
          const rx = tank.x + Math.cos(regAng) * stepSample;
          const rz = tank.z + Math.sin(regAng) * stepSample;
          const rSc = this.scoreCandidateMove(sim, tank, rx, rz, opponents, allies, effectiveTarget, pincerPos, threat, isReloading, idealDist, wantHide, encirclement) + 32;
          if (rSc > bestMoveScore) {
            bestMoveScore = rSc;
            bestDx = Math.cos(regAng);
            bestDz = Math.sin(regAng);
          }
        }

        // If target is behind walls and we are safe, test BFS flank/hunt path
        if (!clearLOS && !wantHide && threat.threatLevel < 0.3) {
          const huntAng = this.getHuntingMoveAngle(sim, tank, effectiveTarget.x, effectiveTarget.z);
          const hx = tank.x + Math.cos(huntAng) * stepSample;
          const hz = tank.z + Math.sin(huntAng) * stepSample;
          const hSc = this.scoreCandidateMove(sim, tank, hx, hz, opponents, allies, effectiveTarget, pincerPos, threat, isReloading, idealDist, wantHide, encirclement) + 22;
          if (hSc > bestMoveScore) {
            bestMoveScore = hSc;
            bestDx = Math.cos(huntAng);
            bestDz = Math.sin(huntAng);
          }
        }

        // High-responsiveness tank control: drive immediately along chosen vector (supports reverse-kiting!)
        if (tank.netStuckTimer > 0 || tank.isSieged || (tank.siegeProgress || 0) > 0) {
          tank.vx = 0;
          tank.vz = 0;
        } else {
          const moveMag = Math.hypot(bestDx, bestDz);
          if (moveMag > 0.05) {
            const desiredMoveAngle = Math.atan2(bestDz, bestDx);
            const effSpeed = tank.speed * (tank.netSlowTimer > 0 ? 0.5 : 1.0);
            const isFixedHull = !!(tank.fixedHull || tank.fixedHullPrimary);

            if (isFixedHull && clearLOS && dist <= firingRange) {
              tank.bodyAngle = this.rotateToward(tank.bodyAngle, aimAngle, 10.0 * dt);
            } else {
              // Real tank reverse-gear control: if moving backward is closer to current hull angle, reverse smoothly!
              const fwdDiff = Math.abs(this.normalizeAngle(desiredMoveAngle - tank.bodyAngle));
              const revDiff = Math.abs(this.normalizeAngle((desiredMoveAngle + Math.PI) - tank.bodyAngle));
              const targetHullAngle = revDiff < fwdDiff ? (desiredMoveAngle + Math.PI) : desiredMoveAngle;
              tank.bodyAngle = this.rotateToward(tank.bodyAngle, targetHullAngle, 10.0 * dt);
            }

            tank.vx = (bestDx / moveMag) * effSpeed;
            tank.vz = (bestDz / moveMag) * effSpeed;
          } else {
            tank.vx = 0;
            tank.vz = 0;
          }
        }

        // Bulldozer special blade control
        if (tank.weaponType === 'bulldozer_blade') {
          tank.bladeRaised = dist > 4.0;
          tank.speed = (tank.baseSpeed || 3.8) * (dist > 4.0 ? 2.0 : 1.0);
        }

        this.applySniperBunkerSlot(sim, tank, dt);

        // Two-axis movement + collision resolution
        tank.radius = 0.40 * (tank.scale || 1.0);
        const startX = tank.x;
        const startZ = tank.z;
        tank.x += tank.vx * dt;
        sim.resolveTankGridCollision(tank);
        tank.z += tank.vz * dt;
        sim.resolveTankGridCollision(tank);

        if (Math.hypot(tank.x - startX, tank.z - startZ) < Math.hypot(tank.vx, tank.vz) * dt * 0.25) {
          tank.stuckTimer = (tank.stuckTimer || 0) + dt;
          if (tank.stuckTimer > 0.22) {
            tank.flankDir = -(tank.flankDir || 1);
            tank.pincerSign = -(tank.pincerSign || 1);
            tank.jukeSign = -(tank.jukeSign || 1);
            tank.tacticalCoverPos = null;
            tank.stuckTimer = 0;
          }
        } else {
          tank.stuckTimer = Math.max(0, (tank.stuckTimer || 0) - dt * 2.5);
        }

        // Precision firing with friendly-fire & wall discipline
        const primaryAimAngle = (tank.fixedHull || tank.fixedHullPrimary) ? tank.bodyAngle : tank.turretAngle;
        const primaryAimDiff = Math.abs(this.normalizeAngle(primaryAimAngle - aimAngle));
        const turretAimDiff = Math.abs(this.normalizeAngle(tank.turretAngle - aimAngle));
        const inFiringRange = dist <= firingRange;
        const isCrucioSieged = isCrucio && (tank.isSieged || (tank.siegeProgress || 0) > 0);
        const canArcOver = isCrucioSieged || tank.weaponType === 'artillery' || tank.weaponType === 'calliope_artillery';
        const targetShootable = inFiringRange && ((clearLOS && !!bestTarget.visibleNow) || (canArcOver && dist >= 3.0 && opponents.length > 0));
        const ffBlocked = !canArcOver && this.hasFriendlyFireRisk(tank, primaryAimAngle, dist, allies);

        const detonatorInFlight = tank.weaponType === 'detonator_cannon'
          && tank.activeDetonatorBullet
          && !tank.activeDetonatorBullet.detonated
          && tank.activeDetonatorBullet.life > 0
          && sim.bullets.includes(tank.activeDetonatorBullet);

        const ammoReady = (tank.ammoReloadTimer || 0) <= 0 && (tank.ammoShotsLeft === undefined || tank.ammoShotsLeft > 0);
        if (tank.def && tank.def.role === 'support_builder' && typeof sim.buildTerritoryCover === 'function') {
          if (tank.buildCooldown === undefined) tank.buildCooldown = 2.0;
          tank.buildCooldown -= dt;
          if (tank.buildCooldown <= 0) {
            tank.buildCooldown = sim.buildTerritoryCover(tank) ? 5.5 : 1.5;
          }
        }
        if (tank.weaponType !== 'bulldozer_blade' && ammoReady && targetShootable && !ffBlocked && primaryAimDiff < 0.16 && tank.fireCooldown <= 0 && !detonatorInFlight) {
          if (tank.weaponType === 'sniper_rifle') {
            this.fireSimSniper(sim, tank, bestTarget, aimInfo.x, aimInfo.z, dt);
          } else {
            const tRate = isCrucioSieged ? 1.11 : tank.fireRate;
            const effRate = (tank.netStuckTimer > 0 || tank.netSlowTimer > 0) ? tRate * 0.5 : tRate;
            tank.fireCooldown = 1.0 / Math.max(0.15, effRate);

            sim.fireTankWeapon(tank, aimInfo.x, aimInfo.z, {
              slot: 'primary',
              projectileId: `sim_tac_${tank.id}_${Date.now()}`
            });
          }

          if (tank.ammoShotsLeft !== undefined) {
            tank.ammoShotsLeft = Math.max(0, tank.ammoShotsLeft - 1);
            if (tank.ammoShotsLeft <= 0) {
              tank.ammoReloadTimer = 60.0;
            }
          }
        }

        if (clearLOS && inFiringRange && !ffBlocked && turretAimDiff < 0.22 && (tank.weaponType === 'twin_mg_missile' || (tank.def && tank.def.secondaryWeapon)) && tank.secondaryCooldown <= 0) {
          const secRate = (tank.def && tank.def.secondaryFireRate) || 0.74;
          tank.secondaryCooldown = 1.0 / Math.max(0.2, secRate);
          sim.fireTankWeapon(tank, aimInfo.x, aimInfo.z, { slot: 'secondary' });
        }

        if (tank.activeDetonatorBullet && sim.bullets.includes(tank.activeDetonatorBullet)) {
          const b = tank.activeDetonatorBullet;
          if (!b.detonated && b.life > 0) {
            const dOrb = Math.hypot(b.x - bestTarget.x, b.z - bestTarget.z);
            if (dOrb <= (b.splash || 2.4) * 0.85 || dOrb < 1.6 || b.life < 0.22) {
              sim.detonateBullet(b);
              tank.activeDetonatorBullet = null;
            }
          } else {
            tank.activeDetonatorBullet = null;
          }
        }
      });
    }

    // ==================== SQUAD CQB TACTICS & CONE VISION AI ====================
    getTurnRatesForTank(tank) {
      const spd = tank.baseSpeed || tank.speed || 3.8;
      const spdRatio = Math.max(0.65, Math.min(1.4, spd / 3.8));
      const isHeavy = tank.role === 'heavy' || tank.maxHp >= 180;
      const bodyRate = (tank.fixedHull || tank.fixedHullPrimary)
        ? 3.7 * spdRatio
        : (isHeavy ? 2.5 : 3.2) * spdRatio;
      const turretRate = (isHeavy ? 3.8 : 4.9) * (0.85 + 0.15 * spdRatio);
      return { bodyRate, turretRate };
    }

    updateSquadVisionCone(sim, tank, allOpponents) {
      if (!tank.knownEnemies) tank.knownEnemies = new Map();
      const now = this.simTime || 0;
      const aliveIds = new Set();
      const isSniper = tank.weaponType === 'sniper_rifle';
      const isScout = tank.role === 'scout' || tank.role === 'flanker';
      const fovDeg = isScout ? 115 : (isSniper ? 75 : 95);
      const halfFov = (fovDeg * Math.PI) / 360;
      const maxSightRange = isSniper ? 22.0 : (isScout ? 17.0 : 15.0);
      const closeSenseRange = 2.2;
      const fTeam = (tank.team === 'red' || tank.team === 'player') ? 'player' : 'enemy';

      for (let i = 0; i < allOpponents.length; i++) {
        const opp = allOpponents[i];
        if (!opp || opp.dead) continue;
        aliveIds.add(opp.id);
        const dist = Math.hypot(opp.x - tank.x, opp.z - tank.z);
        const inRange = dist <= maxSightRange;
        const inCone = dist <= closeSenseRange || this.isInTurretFOV(tank, opp.x, opp.z, halfFov);
        const hasLos = inRange && inCone && sim.hasLineOfSight(tank.x, tank.z, opp.x, opp.z, false, fTeam);

        if (hasLos) {
          tank.knownEnemies.set(opp.id, {
            id: opp.id,
            x: opp.x,
            z: opp.z,
            vx: opp.vx || 0,
            vz: opp.vz || 0,
            hp: opp.hp,
            maxHp: opp.maxHp,
            role: opp.role,
            isBoss: opp.isBoss,
            maxFiringRange: opp.maxFiringRange,
            turretAngle: opp.turretAngle,
            bodyAngle: opp.bodyAngle,
            fixedHull: opp.fixedHull,
            fixedHullPrimary: opp.fixedHullPrimary,
            lastSeenTime: now,
            visibleNow: true
          });
        } else if (tank.knownEnemies.has(opp.id)) {
          const mem = tank.knownEnemies.get(opp.id);
          if (now - mem.lastSeenTime <= 4.0) {
            mem.visibleNow = false;
            mem.vx = 0;
            mem.vz = 0;
          } else {
            tank.knownEnemies.delete(opp.id);
          }
        }
      }

      for (const id of tank.knownEnemies.keys()) {
        if (!aliveIds.has(id)) tank.knownEnemies.delete(id);
      }
      return Array.from(tank.knownEnemies.values());
    }

    buildSquadGroups(aliveReds) {
      if (!this.squadRegistry) this.squadRegistry = new Map();
      const squads = new Map();
      aliveReds.forEach((t) => {
        const sqNum = t.squadNum || 1;
        t.squadNum = sqNum;
        const sid = `sq_${sqNum}`;
        t.squadId = sid;
        if (!squads.has(sid)) squads.set(sid, []);
        squads.get(sid).push(t);
      });

      const squadStates = new Map();
      const now = this.simTime || 0;
      const orderedIds = Array.from(squads.keys()).sort((a, b) => {
        return (parseInt(a.replace('sq_', ''), 10) || 1) - (parseInt(b.replace('sq_', ''), 10) || 1);
      });

      orderedIds.forEach((sid, sqOrderIdx) => {
        const members = squads.get(sid);
        members.sort((a, b) => a.id - b.id);
        let cmd = members.find((m) => m.isSquadCommander);
        if (!cmd && members.length > 0) {
          cmd = members[0];
          cmd.isSquadCommander = true;
        }

        let state = this.squadRegistry.get(sid);
        if (!state) {
          state = {
            id: sid,
            squadNum: cmd ? cmd.squadNum : 1,
            orderIdx: sqOrderIdx,
            phase: 'advance',
            lastContact: null,
            priorityTargetId: null
          };
          this.squadRegistry.set(sid, state);
        }
        state.orderIdx = sqOrderIdx;
        state.commander = cmd;

        let cx = 0, cz = 0;
        members.forEach((m) => { cx += m.x; cz += m.z; });
        cx /= members.length;
        cz /= members.length;
        state.cx = cmd ? (cmd.x * 0.45 + cx * 0.55) : cx;
        state.cz = cmd ? (cmd.z * 0.45 + cz * 0.55) : cz;
        state.members = members;

        let overwatchCount = 0;
        let flankerCount = 0;
        members.forEach((m, idx) => {
          if (m.isSquadCommander) {
            m.squadRole = 'commander';
            return;
          }
          const isLong = m.weaponType === 'sniper_rifle' || m.role === 'artillery';
          const isFast = m.role === 'scout' || m.role === 'flanker' || (m.baseSpeed || 3.8) >= 4.4;
          if (isLong || (members.length >= 3 && overwatchCount === 0 && idx === members.length - 1)) {
            m.squadRole = 'overwatch';
            overwatchCount++;
          } else if (members.length >= 3 && isFast && flankerCount === 0) {
            m.squadRole = 'flanker';
            flankerCount++;
          } else if (m.role === 'heavy' || idx % 2 === 0) {
            m.squadRole = 'breacher';
          } else {
            m.squadRole = 'support';
          }
        });

        if (state.lastContact && (now - state.lastContact.time > 6.0)) {
          state.lastContact = null;
          state.priorityTargetId = null;
        }
        squadStates.set(sid, state);
      });

      return squadStates;
    }

    isTileSolidForTank(sim, col, row) {
      if (!sim || col < 0 || row < 0 || row >= sim.rows || col >= sim.cols) return true;
      const tile = sim.getTile(col, row);
      return sim.isSolidForTank(tile ? tile.type : 'steel');
    }

    findDoorwayOrCornerAngle(sim, x, z, fallbackAng = 0) {
      let bestAng = fallbackAng;
      let bestDist = 0;
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        let clear = 0;
        for (let step = 1.0; step <= 11.0; step += 1.0) {
          const tx = Math.floor(x + dx * step);
          const tz = Math.floor(z + dz * step);
          if (this.isTileSolidForTank(sim, tx, tz)) break;
          clear = step;
        }
        if (clear > bestDist) {
          bestDist = clear;
          bestAng = ang;
        }
      }
      return bestAng;
    }

    findDestructibleBlockAhead(sim, tank, dirAng, goalX, goalZ) {
      // Check along current movement/aim ray (1..3.5 blocks) for brick/crate/barrel
      const checkAngles = [dirAng];
      if (goalX != null && goalZ != null) {
        checkAngles.push(Math.atan2(goalZ - tank.z, goalX - tank.x));
      }
      for (const ang of checkAngles) {
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        for (let step = 0.85; step <= 3.6; step += 0.55) {
          const c = Math.floor(tank.x + dx * step);
          const r = Math.floor(tank.z + dz * step);
          if (c <= 0 || r <= 0 || c >= sim.cols - 1 || r >= sim.rows - 1) break;
          const tile = sim.getTile(c, r);
          const tp = tile ? tile.type : 'empty';
          if (tp === 'brick' || tp === 'crate' || tp === 'barrel') {
            return { x: c + 0.5, z: r + 0.5, type: tp };
          }
          if (tp === 'steel' || tp === 'gate') break;
        }
      }
      // Scan immediate neighborhood if slowed/stuck or crowding near destructible blocks
      if ((tank.stuckTimer || 0) > 0.05 || (dirAng != null)) {
        const c0 = Math.floor(tank.x);
        const r0 = Math.floor(tank.z);
        let best = null;
        let bestD = 2.6;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const c = c0 + dc;
            const r = r0 + dr;
            if (c <= 0 || r <= 0 || c >= sim.cols - 1 || r >= sim.rows - 1) continue;
            const tile = sim.getTile(c, r);
            const tp = tile ? tile.type : 'empty';
            if (tp === 'brick' || tp === 'crate' || tp === 'barrel') {
              const d = Math.hypot(c + 0.5 - tank.x, r + 0.5 - tank.z);
              if (d < bestD && sim.hasLineOfSight(tank.x, tank.z, c + 0.5, r + 0.5, false, 'player')) {
                bestD = d;
                best = { x: c + 0.5, z: r + 0.5, type: tp };
              }
            }
          }
        }
        if (best) return best;
      }
      return null;
    }

    assignDefenderHoldAngles(sim, aliveBlues, aliveReds) {
      const cardDirs = [
        { key: 'E', angle: 0 },
        { key: 'S', angle: Math.PI * 0.5 },
        { key: 'W', angle: Math.PI },
        { key: 'N', angle: -Math.PI * 0.5 }
      ];
      const holdingBlues = aliveBlues.filter((b) => (b.stance || this.defenderStance || 'hold') === 'hold');
      const assignedAngles = []; // { x, z, angle }

      const pol = this.rlPolicy || {};
      const reevalInt = pol.blueReevalInterval || 2.0;
      const openW = pol.blueOpenWeight || 1.15;
      const cardW = pol.blueCardinalWeight || 7.5;
      const spreadPen = pol.blueMateSpreadPenalty || 6.5;

      holdingBlues.forEach((tank) => {
        if (tank.holdAngle != null && (tank.holdReevalTimer || 0) > 0) {
          assignedAngles.push({ x: tank.x, z: tank.z, angle: tank.holdAngle });
          return;
        }
        tank.holdReevalTimer = reevalInt;

        // Count enemies in each of the 4 cardinal directions relative to this tank
        const counts = { E: 0, S: 0, W: 0, N: 0 };
        for (const r of aliveReds) {
          const dx = r.x - tank.x;
          const dz = r.z - tank.z;
          if (Math.abs(dx) >= Math.abs(dz)) {
            if (dx >= 0) counts.E++; else counts.W++;
          } else {
            if (dz >= 0) counts.S++; else counts.N++;
          }
        }
        const totalReds = Math.max(1, aliveReds.length);

        let bestAng = tank.homeAngle != null ? tank.homeAngle : Math.PI;
        let bestScore = -1e9;
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2;
          const dx = Math.cos(ang);
          const dz = Math.sin(ang);
          let clear = 0;
          let doorwayBonus = 0;
          for (let step = 1.0; step <= 14.0; step += 1.0) {
            const wx = tank.x + dx * step;
            const wz = tank.z + dz * step;
            const tx = Math.floor(wx);
            const tz = Math.floor(wz);
            if (this.isTileSolidForTank(sim, tx, tz)) break;
            clear = step;
            if (step >= 2.0 && step <= 9.0) {
              const px = -dz;
              const pz = dx;
              const wL = this.isTileSolidForTank(sim, Math.floor(wx + px * 1.1), Math.floor(wz + pz * 1.1));
              const wR = this.isTileSolidForTank(sim, Math.floor(wx - px * 1.1), Math.floor(wz - pz * 1.1));
              if (wL && wR) doorwayBonus = Math.max(doorwayBonus, 5.0);
              else if (wL || wR) doorwayBonus = Math.max(doorwayBonus, 2.0);
            }
          }
          const openScore = clear < 1.5 ? -20 : (clear * openW + doorwayBonus);

          // Cardinal enemy direction weighting: more enemies in a cardinal direction weighs aim toward it
          let cardinalScore = 0;
          if (aliveReds.length > 0) {
            for (const cd of cardDirs) {
              const w = counts[cd.key] / totalReds;
              if (w > 0) {
                cardinalScore += w * Math.max(0, Math.cos(this.normalizeAngle(ang - cd.angle))) * cardW;
              }
            }
          } else {
            cardinalScore = Math.cos(this.normalizeAngle(ang - Math.PI)) * 3.0;
          }

          let score = openScore + cardinalScore;

          // Factor in locations of teammates & where they are aiming
          for (const other of assignedAngles) {
            const mateDist = Math.hypot(other.x - tank.x, other.z - tank.z);
            if (mateDist < 11.0) {
              const angDiff = Math.abs(this.normalizeAngle(ang - other.angle));
              if (angDiff < 0.70) {
                score -= spreadPen * (1 - angDiff / 0.70);
              }
              // Avoid aiming directly through a teammate standing right in front of that lane
              const toMateAng = Math.atan2(other.z - tank.z, other.x - tank.x);
              if (mateDist < 6.0 && Math.abs(this.normalizeAngle(ang - toMateAng)) < 0.35) {
                score -= 3.5;
              }
            }
          }

          if (score > bestScore) {
            bestScore = score;
            bestAng = ang;
          }
        }
        tank.holdAngle = bestAng;
        assignedAngles.push({ x: tank.x, z: tank.z, angle: bestAng });
      });
    }

    findNearestDoorwayAhead(sim, x, z, dirAng) {
      // Scan 2..7 blocks ahead for a narrow opening (walls on perpendicular sides)
      const fx = Math.cos(dirAng);
      const fz = Math.sin(dirAng);
      const px = -fz;
      const pz = fx;
      for (let d = 2.0; d <= 7.0; d += 1.0) {
        const cx = Math.floor(x + fx * d) + 0.5;
        const cz = Math.floor(z + fz * d) + 0.5;
        const col = Math.floor(cx);
        const row = Math.floor(cz);
        if (col <= 0 || row <= 0 || col >= sim.cols - 1 || row >= sim.rows - 1) continue;
        if (this.isTileSolidForTank(sim, col, row)) continue;
        const leftWall = this.isTileSolidForTank(sim, Math.floor(cx + px * 1.1), Math.floor(cz + pz * 1.1));
        const rightWall = this.isTileSolidForTank(sim, Math.floor(cx - px * 1.1), Math.floor(cz - pz * 1.1));
        if (leftWall || rightWall) {
          return { x: cx, z: cz, stackX: cx - fx * 1.5, stackZ: cz - fz * 1.5 };
        }
      }
      return null;
    }

    findSquadCoverSpot(sim, tank, threatX, threatZ) {
      const col0 = Math.floor(tank.x);
      const row0 = Math.floor(tank.z);
      let best = null;
      let bestScore = -1e9;
      for (let dr = -4; dr <= 4; dr++) {
        for (let dc = -4; dc <= 4; dc++) {
          const c = col0 + dc;
          const r = row0 + dr;
          if (c <= 0 || r <= 0 || c >= sim.cols - 1 || r >= sim.rows - 1) continue;
          if (this.isTileSolidForTank(sim, c, r)) continue;
          const wx = c + 0.5;
          const wz = r + 0.5;
          const hasLosToThreat = sim.hasLineOfSight(wx, wz, threatX, threatZ, false, 'player');
          if (hasLosToThreat) continue; // want cover from threat
          const distFromSelf = Math.hypot(wx - tank.x, wz - tank.z);
          const distFromThreat = Math.hypot(wx - threatX, wz - threatZ);
          const score = distFromThreat * 1.4 - distFromSelf * 1.6;
          if (score > bestScore) {
            bestScore = score;
            best = { x: wx, z: wz };
          }
        }
      }
      return best;
    }

    getPieAimAngle(sim, tank, moveAng) {
      // Cast 5 rays across the forward arc to find the deepest unseen opening (real corner pieing)
      const offsets = [-0.72, -0.36, 0, 0.36, 0.72];
      let bestAng = moveAng;
      let bestScore = -1;
      for (const off of offsets) {
        const ang = moveAng + off;
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        let clear = 0;
        for (let step = 1.0; step <= 9.0; step += 1.0) {
          const c = Math.floor(tank.x + dx * step);
          const r = Math.floor(tank.z + dz * step);
          if (this.isTileSolidForTank(sim, c, r)) break;
          clear = step;
        }
        // Favor deep openings slightly off-axis (around corners) over staring into a nearby wall
        const score = clear + Math.abs(off) * 0.6;
        if (score > bestScore) {
          bestScore = score;
          bestAng = ang;
        }
      }
      return bestAng;
    }

    findCoverNodeAhead(sim, tank, goalX, goalZ) {
      const dirAng = Math.atan2(goalZ - tank.z, goalX - tank.x);
      let best = null;
      let bestScore = -1e9;
      const c0 = Math.floor(tank.x);
      const r0 = Math.floor(tank.z);
      for (let dr = -5; dr <= 5; dr++) {
        for (let dc = -5; dc <= 5; dc++) {
          const c = c0 + dc;
          const r = r0 + dr;
          if (c <= 0 || r <= 0 || c >= sim.cols - 1 || r >= sim.rows - 1) continue;
          if (this.isTileSolidForTank(sim, c, r)) continue;
          const wx = c + 0.5;
          const wz = r + 0.5;
          const d = Math.hypot(wx - tank.x, wz - tank.z);
          if (d < 2.2 || d > 6.2) continue;
          // Prefer tiles adjacent to a wall/cover corner (hugging cover)
          let adjWall = false;
          for (const [ar, ac] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            if (this.isTileSolidForTank(sim, c + ac, r + ar)) { adjWall = true; break; }
          }
          if (!adjWall) continue;
          const prog = Math.cos(this.normalizeAngle(Math.atan2(wz - tank.z, wx - tank.x) - dirAng));
          if (prog < 0.25) continue;
          const score = prog * 5.0 - Math.abs(d - 4.0) * 0.6;
          if (score > bestScore) {
            bestScore = score;
            best = { x: wx, z: wz };
          }
        }
      }
      return best;
    }

    getFlankAvoidBfsAngle(sim, tank, targetX, targetZ, avoidX, avoidZ) {
      const tc = Math.max(0, Math.min(sim.cols - 1, Math.floor(targetX)));
      const tr = Math.max(0, Math.min(sim.rows - 1, Math.floor(targetZ)));
      const curC = Math.max(0, Math.min(sim.cols - 1, Math.floor(tank.x)));
      const curR = Math.max(0, Math.min(sim.rows - 1, Math.floor(tank.z)));
      if (curC === tc && curR === tr) return Math.atan2(targetZ - tank.z, targetX - tank.x);

      const rows = sim.rows;
      const cols = sim.cols;
      const dist = Array.from({ length: rows }, () => new Int16Array(cols).fill(9999));
      const q = [[tr, tc]];
      dist[tr][tc] = 0;
      let head = 0;
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      const lineDx = targetX - avoidX;
      const lineDz = targetZ - avoidZ;
      const lineLenSq = Math.max(0.1, lineDx * lineDx + lineDz * lineDz);

      while (head < q.length) {
        const [r, c] = q[head++];
        const curD = dist[r][c];
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const tile = sim.getTile(nc, nr);
          const tp = tile ? tile.type : 'steel';
          if (sim.isSolidForTank(tp)) continue;
          // Heavy penalty for tiles along the pinned sightline (forces alternate doorway/hallway)
          const wx = nc + 0.5;
          const wz = nr + 0.5;
          const proj = Math.max(0, Math.min(1, ((wx - avoidX) * lineDx + (wz - avoidZ) * lineDz) / lineLenSq));
          const px = avoidX + proj * lineDx;
          const pz = avoidZ + proj * lineDz;
          const lineDist = Math.hypot(wx - px, wz - pz);
          const stepCost = lineDist < 2.3 ? 10 : 1;
          const nextD = curD + stepCost;
          if (dist[nr][nc] > nextD) {
            dist[nr][nc] = nextD;
            q.push([nr, nc]);
          }
        }
      }

      let bestD = dist[curR][curC];
      let bestStep = null;
      for (const [dr, dc] of dirs) {
        const nr = curR + dr;
        const nc = curC + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        if (dist[nr][nc] < bestD) {
          bestD = dist[nr][nc];
          bestStep = { x: nc + 0.5, z: nr + 0.5 };
        }
      }
      if (bestStep) return Math.atan2(bestStep.z - tank.z, bestStep.x - tank.x);
      return this.getHuntingMoveAngle(sim, tank, targetX, targetZ);
    }

    pickPatrolWaypoint(sim, tank) {
      const col0 = Math.floor(tank.x);
      const row0 = Math.floor(tank.z);
      for (let attempt = 0; attempt < 18; attempt++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 5 + Math.random() * 9;
        const c = Math.max(1, Math.min(sim.cols - 2, Math.floor(col0 + Math.cos(ang) * dist)));
        const r = Math.max(1, Math.min(sim.rows - 2, Math.floor(row0 + Math.sin(ang) * dist)));
        if (!this.isTileSolidForTank(sim, c, r)) {
          return { x: c + 0.5, z: r + 0.5 };
        }
      }
      return { x: tank.homeX || tank.x, z: tank.homeZ || tank.z };
    }

    fireSquadWeapon(sim, tank, target, aimX, aimZ, dist, allies, dt) {
      const aimAngle = Math.atan2(aimZ - tank.z, aimX - tank.x);
      const primaryAimAngle = (tank.fixedHull || tank.fixedHullPrimary) ? tank.bodyAngle : tank.turretAngle;
      const primaryAimDiff = Math.abs(this.normalizeAngle(primaryAimAngle - aimAngle));
      const firingRange = tank.maxFiringRange || 14;
      const isCrucio = tank.weaponType === 'crucio_siege';
      const isCrucioSieged = isCrucio && (tank.isSieged || (tank.siegeProgress || 0) > 0);
      const canArcOver = isCrucioSieged || tank.weaponType === 'artillery' || tank.weaponType === 'calliope_artillery';
      const fTeam = (tank.team === 'red' || tank.team === 'player') ? 'player' : 'enemy';
      const clearLOS = sim.hasLineOfSight(tank.x, tank.z, target.x, target.z, false, fTeam);
      const targetShootable = dist <= firingRange && ((clearLOS && !!target.visibleNow) || (canArcOver && dist >= 3.0));
      const ffBlocked = !canArcOver && this.hasFriendlyFireRisk(tank, primaryAimAngle, dist, allies);
      const ammoReady = (tank.ammoReloadTimer || 0) <= 0 && (tank.ammoShotsLeft === undefined || tank.ammoShotsLeft > 0);

      if (tank.weaponType === 'kamikaze_bomb' && dist <= 1.5) {
        sim.triggerExplosion(tank.x, tank.z, 2.2, tank.damage || 40, true, {
          shooterTank: tank,
          shooterId: tank.id,
          owner: tank.team
        });
        tank.hp = 0;
        tank.dead = true;
        return;
      }
      const pol = this.rlPolicy || {};
      const fireTol = pol.redAimAggro || 0.15;
      if (tank.weaponType !== 'bulldozer_blade' && tank.weaponType !== 'kamikaze_bomb' && ammoReady && targetShootable && !ffBlocked && primaryAimDiff < fireTol && tank.fireCooldown <= 0) {
        if (tank.weaponType === 'sniper_rifle') {
          this.fireSimSniper(sim, tank, target, aimX, aimZ, dt);
        } else {
          const tRate = isCrucioSieged ? 1.11 : tank.fireRate;
          const effRate = (tank.netStuckTimer > 0 || tank.netSlowTimer > 0) ? tRate * 0.5 : tRate;
          tank.fireCooldown = 1.0 / Math.max(0.15, effRate);
          sim.fireTankWeapon(tank, aimX, aimZ, {
            slot: 'primary',
            projectileId: `sim_sq_${tank.id}_${Date.now()}`
          });
        }
      }
      if (tank.secondaryWeapon && tank.secondaryCooldown <= 0 && dist <= (tank.secondaryRange || 7.5) && clearLOS && !ffBlocked && primaryAimDiff < 0.25) {
        tank.secondaryCooldown = 1.0 / Math.max(0.2, tank.secondaryRate || 1.2);
        sim.fireTankWeapon(tank, aimX, aimZ, { slot: 'secondary' });
      }
    }

    updateSquadTacticsAI(dt) {
      const sim = this.activeSim;
      if (!sim) return;
      const aliveTanks = this.simTanks.filter((t) => !t.dead);
      const now = this.simTime || 0;

      const aliveReds = aliveTanks.filter((t) => t.team === 'red');
      const aliveBlues = aliveTanks.filter((t) => t.team === 'blue');
      const squadStates = this.buildSquadGroups(aliveReds);
      aliveBlues.forEach((b) => {
        if (b.holdReevalTimer > 0) b.holdReevalTimer = Math.max(0, b.holdReevalTimer - dt);
      });
      this.assignDefenderHoldAngles(sim, aliveBlues, aliveReds);

      // Update vision & shared squad comms first
      const tankVisibleMap = new Map();
      aliveTanks.forEach((tank) => {
        if (tank.netStuckTimer > 0) tank.netStuckTimer = Math.max(0, tank.netStuckTimer - dt);
        if (tank.netSlowTimer > 0) tank.netSlowTimer = Math.max(0, tank.netSlowTimer - dt);
        const coolRate = (tank.netStuckTimer > 0 || tank.netSlowTimer > 0) ? 0.5 : 1.0;
        tank.fireCooldown -= dt * coolRate;
        tank.secondaryCooldown -= dt * coolRate;
        if (tank.ammoReloadTimer > 0) {
          tank.ammoReloadTimer = Math.max(0, tank.ammoReloadTimer - dt);
          if (tank.ammoReloadTimer <= 0) tank.ammoShotsLeft = 10;
        }
        tank.flashTime = Math.max(0, (tank.flashTime || 0) - dt);
        tank.flash = tank.flashTime > 0 ? 1 : 0;
        tank.recoil = Math.max(0, tank.recoil - dt * 4.2);

        if (tank.lastHitAlertTimer > 0 && tank.lastHitAngle != null) {
          tank.alertAngle = tank.lastHitAngle;
          tank.alertTimer = 3.0;
          tank.lastHitAlertTimer = 0;
        }
        tank.alertTimer = Math.max(0, (tank.alertTimer || 0) - dt);

        const allOpps = tank.team === 'red' ? aliveBlues : aliveReds;
        const known = this.updateSquadVisionCone(sim, tank, allOpps);
        tankVisibleMap.set(tank.id, known);

        // Broadcast spotted enemy or hit alert to Red squad
        if (tank.team === 'red' && tank.squadId && squadStates.has(tank.squadId)) {
          const sq = squadStates.get(tank.squadId);
          const vis = known.find((k) => k.visibleNow);
          if (vis) {
            sq.lastContact = { x: vis.x, z: vis.z, targetId: vis.id, time: now };
            sq.priorityTargetId = vis.id;
            sq.phase = 'engage';
          } else if (tank.alertTimer > 2.5 && !sq.lastContact) {
            const estX = tank.x + Math.cos(tank.alertAngle || tank.turretAngle) * 6;
            const estZ = tank.z + Math.sin(tank.alertAngle || tank.turretAngle) * 6;
            sq.lastContact = { x: estX, z: estZ, targetId: null, time: now };
          }
        }
      });

      // Alert nearby patrol/hold defenders within 7 blocks when a defender spots an attacker or is hit
      aliveBlues.forEach((b) => {
        const bKnown = tankVisibleMap.get(b.id) || [];
        const bVis = bKnown.find((k) => k.visibleNow);
        if (bVis || b.alertTimer > 2.6) {
          aliveBlues.forEach((ally) => {
            if (ally.id === b.id) return;
            if (Math.hypot(ally.x - b.x, ally.z - b.z) <= 7.5) {
              ally.alertAngle = Math.atan2((bVis ? bVis.z : b.z) - ally.z, (bVis ? bVis.x : b.x) - ally.x);
              ally.alertTimer = Math.max(ally.alertTimer || 0, 2.2);
              if (bVis && ally.knownEnemies && !ally.knownEnemies.has(bVis.id)) {
                ally.knownEnemies.set(bVis.id, Object.assign({}, bVis, { visibleNow: false, lastSeenTime: now }));
              }
            }
          });
        }
      });

      // Execute behavior per tank
      aliveTanks.forEach((tank) => {
        const { bodyRate, turretRate } = this.getTurnRatesForTank(tank);
        const allies = aliveTanks.filter((t) => t.team === tank.team && t.id !== tank.id);
        let opponents = tankVisibleMap.get(tank.id) || [];

        if (tank.team === 'red') {
          // ==================== COHESIVE SQUAD AI ====================
          const sq = squadStates.get(tank.squadId);
          const squadMembers = sq ? sq.members : [tank];
          // Share visible enemies across squadmates
          const merged = new Map(opponents.map((o) => [o.id, o]));
          squadMembers.forEach((mate) => {
            if (mate.id === tank.id || !mate.knownEnemies) return;
            mate.knownEnemies.forEach((mem, id) => {
              if (mem.visibleNow && !merged.has(id)) {
                merged.set(id, Object.assign({}, mem, { visibleNow: false }));
              }
            });
          });
          opponents = Array.from(merged.values());

          // Pick target: prioritize squad priority target if visible/known, else nearest
          let target = opponents.find((o) => sq && o.id === sq.priorityTargetId) || null;
          if (!target && opponents.length > 0) {
            target = opponents.slice().sort((a, b) => {
              if (a.visibleNow !== b.visibleNow) return a.visibleNow ? -1 : 1;
              return Math.hypot(a.x - tank.x, a.z - tank.z) - Math.hypot(b.x - tank.x, b.z - tank.z);
            })[0];
          }

          const pol = this.rlPolicy || {};
          const hpRatio = tank.hp / Math.max(1, tank.maxHp);
          const isInjured = hpRatio < (pol.redRetreatHpRatio || 0.36) && squadMembers.length > 1;
          let moveAng = tank.bodyAngle;
          let moveSpeed = 0;
          let desiredLookAng = tank.turretAngle;
          let reverseMode = false;

          if (target) {
            const dist = Math.hypot(target.x - tank.x, target.z - tank.z);
            const aimInfo = this.predictTargetAim(sim, tank, target);
            const aimAng = Math.atan2(aimInfo.z - tank.z, aimInfo.x - tank.x);
            desiredLookAng = aimAng;

            if (isInjured) {
              // Tactical reverse into cover while keeping front armor & turret facing threat
              const cover = this.findSquadCoverSpot(sim, tank, target.x, target.z);
              if (cover && Math.hypot(cover.x - tank.x, cover.z - tank.z) > 0.7) {
                moveAng = this.getHuntingMoveAngle(sim, tank, cover.x, cover.z);
                moveSpeed = tank.speed * 0.92;
                reverseMode = true;
              }
            } else if (tank.squadRole === 'overwatch') {
              // Pinning element: holds doorway/angle steady and suppresses
              const idealMin = Math.min(8.5, (tank.maxFiringRange || 14) * 0.55);
              if (!target.visibleNow) {
                moveAng = this.getHuntingMoveAngle(sim, tank, target.x, target.z);
                moveSpeed = tank.speed * 0.7;
              } else if (dist < idealMin * 0.75) {
                moveAng = aimAng + Math.PI;
                moveSpeed = tank.speed * 0.55;
                reverseMode = true;
              } else {
                moveSpeed = 0; // Anchored overwatch stop
              }
            } else if (tank.squadRole === 'flanker') {
              // Alternate-doorway flank using sightline-avoiding BFS
              const cmd = sq && sq.commander ? sq.commander : tank;
              const perpAng = aimAng + (Math.PI * 0.52) * (tank.pincerSign || 1);
              const flankGoalX = Math.max(1.5, Math.min(sim.cols - 2.5, target.x + Math.cos(perpAng) * 4.5));
              const flankGoalZ = Math.max(1.5, Math.min(sim.rows - 2.5, target.z + Math.sin(perpAng) * 4.5));
              moveAng = this.getFlankAvoidBfsAngle(sim, tank, flankGoalX, flankGoalZ, cmd.x, cmd.z);
              moveSpeed = tank.speed * (dist > 4.5 ? 1.08 : 0.65);
            } else {
              // Breacher & Support: push room together, or reverse/pie if too close
              if (!target.visibleNow || dist > 5.5) {
                moveAng = this.getHuntingMoveAngle(sim, tank, target.x, target.z);
                moveSpeed = tank.speed * 0.95;
              } else if (dist < 3.0) {
                moveAng = aimAng + Math.PI;
                moveSpeed = tank.speed * 0.5;
                reverseMode = true;
              } else {
                const strafe = aimAng + (Math.PI * 0.38) * (tank.flankDir || 1);
                moveAng = strafe;
                moveSpeed = tank.speed * 0.55;
              }
            }

            // Fire if turret & hull are aligned within turn limits
            this.fireSquadWeapon(sim, tank, target, aimInfo.x, aimInfo.z, dist, allies, dt);
          } else {
            // No active target: Cover-to-Cover Bounding + Stack & Crisscross Breach + Real Corner Pieing
            let goalX = sq && sq.lastContact ? sq.lastContact.x : null;
            let goalZ = sq && sq.lastContact ? sq.lastContact.z : null;
            if (goalX == null && aliveBlues.length > 0) {
              const sortedBlues = aliveBlues.slice().sort((a, b) =>
                Math.hypot(a.x - sq.cx, a.z - sq.cz) - Math.hypot(b.x - sq.cx, b.z - sq.cz)
              );
              const pickIdx = sq && sortedBlues.length > 1 ? (sq.orderIdx % sortedBlues.length) : 0;
              const chosenBlue = sortedBlues[pickIdx];
              const flankSign = sq && sq.orderIdx > 0 ? (sq.orderIdx % 2 === 1 ? 1 : -1) : 0;
              if (flankSign !== 0) {
                const angToBlue = Math.atan2(chosenBlue.z - sq.cz, chosenBlue.x - sq.cx) + flankSign * (pol.redFlankWeight || 0.65);
                goalX = Math.max(1.5, Math.min(sim.cols - 2.5, chosenBlue.x - Math.cos(angToBlue) * 3.5));
                goalZ = Math.max(1.5, Math.min(sim.rows - 2.5, chosenBlue.z - Math.sin(angToBlue) * 3.5));
              } else {
                goalX = chosenBlue.x;
                goalZ = chosenBlue.z;
              }
            }

            if (goalX != null) {
              const pathAng = this.getHuntingMoveAngle(sim, tank, goalX, goalZ);
              const cmd = sq && sq.commander ? sq.commander : null;
              const anchorX = cmd ? cmd.x : sq.cx;
              const anchorZ = cmd ? cmd.z : sq.cz;
              const distFromAnchor = Math.hypot(tank.x - anchorX, tank.z - anchorZ);
              const maxMateDist = Math.max(...squadMembers.map((m) => Math.hypot(m.x - anchorX, m.z - anchorZ)));
              const doorway = this.findNearestDoorwayAhead(sim, tank.x, tank.z, pathAng);
              const pieAng = this.getPieAimAngle(sim, tank, pathAng);

              // Bounding phase alternates every 1.9s between odd/even squad members
              const boundPhase = Math.floor(now / 1.9) % 2;
              const myIdx = Math.max(0, squadMembers.indexOf(tank));
              const isBoundingTurn = squadMembers.length <= 1 || (myIdx % 2 === boundPhase);

              if (!tank.isSquadCommander && distFromAnchor > (pol.redStackDist || 3.6)) {
                // Sprint to rejoin squad commander
                moveAng = this.getHuntingMoveAngle(sim, tank, anchorX, anchorZ);
                moveSpeed = tank.speed * 1.10;
                desiredLookAng = pieAng;
              } else if (tank.squadRole === 'overwatch' && !isBoundingTurn) {
                // Anchored overwatch: zero-drift stop covering the doorway/lane while teammates bound
                moveSpeed = 0;
                desiredLookAng = this.findDoorwayOrCornerAngle(sim, tank.x, tank.z, pieAng);
              } else if (doorway && Math.hypot(tank.x - doorway.x, tank.z - doorway.z) < 2.9) {
                const dDoor = Math.hypot(tank.x - doorway.x, tank.z - doorway.z);
                if (maxMateDist > 3.2 && (tank.doorWaitTimer || 0) < 1.35) {
                  // Stack on left/right doorjambs and creep/pie the threshold
                  tank.doorWaitTimer = (tank.doorWaitTimer || 0) + dt;
                  const px = -Math.sin(pathAng);
                  const pz = Math.cos(pathAng);
                  const side = (myIdx % 2 === 0) ? 1 : -1;
                  const slotX = doorway.stackX + px * side * 0.85;
                  const slotZ = doorway.stackZ + pz * side * 0.85;
                  const slotDist = Math.hypot(tank.x - slotX, tank.z - slotZ);
                  moveAng = this.getHuntingMoveAngle(sim, tank, slotX, slotZ);
                  moveSpeed = slotDist > 0.55 ? tank.speed * 0.48 : 0; // Slow tactical stack
                  desiredLookAng = pieAng;
                } else {
                  // Synchronized crisscross/buttonhook breach sprint through doorway
                  const px = -Math.sin(pathAng);
                  const pz = Math.cos(pathAng);
                  const crossSide = (myIdx % 2 === 0) ? -1 : 1;
                  const entryX = doorway.x + Math.cos(pathAng) * 2.2 + px * crossSide * 1.4;
                  const entryZ = doorway.z + Math.sin(pathAng) * 2.2 + pz * crossSide * 1.4;
                  moveAng = this.getHuntingMoveAngle(sim, tank, entryX, entryZ);
                  moveSpeed = tank.speed * (dDoor < 1.3 ? 1.10 : 0.72); // Sprint through threshold
                  desiredLookAng = Math.atan2(entryZ - tank.z, entryX - tank.x);
                }
              } else {
                tank.doorWaitTimer = 0;
                if (!isBoundingTurn && squadMembers.length >= 2 && distFromAnchor < 3.4) {
                  // Overwatch teammate holds angle at 0 speed while buddy bounds cover-to-cover
                  moveSpeed = 0;
                  desiredLookAng = pieAng;
                } else {
                  // Bounding element sprints cover-node to cover-node
                  const coverNode = this.findCoverNodeAhead(sim, tank, goalX, goalZ);
                  if (coverNode) {
                    moveAng = this.getHuntingMoveAngle(sim, tank, coverNode.x, coverNode.z);
                    moveSpeed = tank.speed * 1.08;
                  } else {
                    moveAng = pathAng;
                    moveSpeed = tank.speed * (pol.redMoveAggro || 0.88);
                  }
                  desiredLookAng = tank.alertTimer > 0 && tank.alertAngle != null ? tank.alertAngle : pieAng;
                }
              }
            }

            // Any attacking tank destroys destructible blocks in its way
            const blockAhead = this.findDestructibleBlockAhead(sim, tank, moveAng, goalX, goalZ);
            if (blockAhead) {
              const blockAng = Math.atan2(blockAhead.z - tank.z, blockAhead.x - tank.x);
              const blockDist = Math.hypot(blockAhead.x - tank.x, blockAhead.z - tank.z);
              desiredLookAng = blockAng;
              if (blockDist <= (pol.redBreachDist || 2.4)) {
                moveSpeed = 0;
              }
              const primAng = (tank.fixedHull || tank.fixedHullPrimary) ? tank.bodyAngle : tank.turretAngle;
              if (Math.abs(this.normalizeAngle(primAng - blockAng)) < 0.28 && tank.fireCooldown <= 0 && !this.hasFriendlyFireRisk(tank, primAng, blockDist, allies)) {
                tank.fireCooldown = 1.0 / Math.max(0.25, tank.fireRate || 1.5);
                sim.fireTankWeapon(tank, blockAhead.x, blockAhead.z, { slot: 'primary', projectileId: `sim_brk_${tank.id}_${Date.now()}` });
              }
            }
          }

          // Smooth realistic hull & turret turning (supporting tactical reverse)
          if (moveSpeed > 0.05 && !(tank.netStuckTimer > 0)) {
            if (reverseMode) {
              const faceAng = desiredLookAng;
              tank.bodyAngle = this.rotateToward(tank.bodyAngle, faceAng, bodyRate * dt);
              tank.vx = Math.cos(moveAng) * moveSpeed;
              tank.vz = Math.sin(moveAng) * moveSpeed;
            } else {
              tank.bodyAngle = this.rotateToward(tank.bodyAngle, moveAng, bodyRate * dt);
              const moveAlign = Math.cos(this.normalizeAngle(tank.bodyAngle - moveAng));
              const effSpd = moveSpeed * Math.max(0.25, moveAlign);
              tank.vx = Math.cos(tank.bodyAngle) * effSpd;
              tank.vz = Math.sin(tank.bodyAngle) * effSpd;
            }
          } else {
            tank.vx = 0;
            tank.vz = 0;
          }
          const turretTarget = (tank.fixedHull || tank.fixedHullPrimary) ? tank.bodyAngle : desiredLookAng;
          tank.turretAngle = this.rotateToward(tank.turretAngle, turretTarget, turretRate * dt);
        } else {
          // ==================== DEFENDER TEAM (HOLD vs PATROL) ====================
          const pol = this.rlPolicy || {};
          const stance = tank.stance || this.defenderStance || 'hold';
          const target = opponents.slice().sort((a, b) => {
            if (a.visibleNow !== b.visibleNow) return a.visibleNow ? -1 : 1;
            return Math.hypot(a.x - tank.x, a.z - tank.z) - Math.hypot(b.x - tank.x, b.z - tank.z);
          })[0] || null;

          let moveAng = tank.bodyAngle;
          let moveSpeed = 0;
          let desiredLookAng = tank.turretAngle;

          if (target) {
            const dist = Math.hypot(target.x - tank.x, target.z - tank.z);
            const aimInfo = this.predictTargetAim(sim, tank, target);
            const aimAng = Math.atan2(aimInfo.z - tank.z, aimInfo.x - tank.x);
            desiredLookAng = aimAng;

            if (stance === 'hold') {
              // Hold Position: anchor near post, turn hull if fixedHull, slight jitter/dodge only
              const homeDist = Math.hypot(tank.x - (tank.homeX || tank.x), tank.z - (tank.homeZ || tank.z));
              if (homeDist > (pol.blueHoldHomeRange || 1.8)) {
                moveAng = this.getHuntingMoveAngle(sim, tank, tank.homeX, tank.homeZ);
                moveSpeed = tank.speed * 0.65;
              } else if (tank.fixedHull || tank.fixedHullPrimary) {
                moveAng = aimAng;
                moveSpeed = 0;
                tank.bodyAngle = this.rotateToward(tank.bodyAngle, aimAng, bodyRate * dt);
              }
            } else {
              // Patrol defender: engage tactically, advance if target lost behind corner
              if (!target.visibleNow || dist > (tank.maxFiringRange || 14) * 0.85) {
                moveAng = this.getHuntingMoveAngle(sim, tank, target.x, target.z);
                moveSpeed = tank.speed * 0.8;
              } else {
                moveAng = aimAng + Math.PI * (pol.blueEngageFlank || 0.45) * (tank.flankDir || 1);
                moveSpeed = tank.speed * 0.45;
              }
            }
            this.fireSquadWeapon(sim, tank, target, aimInfo.x, aimInfo.z, dist, allies, dt);
          } else if (stance === 'patrol') {
            // Walk multi-room patrol waypoints & sweep turret down hallways
            if (!tank.patrolWaypoint || Math.hypot(tank.x - tank.patrolWaypoint.x, tank.z - tank.patrolWaypoint.z) < 1.1 || (tank.stuckTimer || 0) > 0.4) {
              tank.patrolWaypoint = this.pickPatrolWaypoint(sim, tank);
              tank.stuckTimer = 0;
            }
            moveAng = this.getHuntingMoveAngle(sim, tank, tank.patrolWaypoint.x, tank.patrolWaypoint.z);
            moveSpeed = tank.speed * (pol.bluePatrolSpeed || 0.65);
            const scanSweep = Math.sin(now * 1.6 + tank.id * 1.3) * 0.72;
            desiredLookAng = (tank.alertTimer > 0 && tank.alertAngle != null) ? tank.alertAngle : (moveAng + scanSweep);
          } else {
            // Hold Position: stay at post and lock onto single coordinated angle (no swivel)
            if (tank.holdAngle == null) {
              tank.holdAngle = this.findDoorwayOrCornerAngle(sim, tank.x, tank.z, tank.homeAngle != null ? tank.homeAngle : Math.PI);
            }
            const homeDist = Math.hypot(tank.x - (tank.homeX || tank.x), tank.z - (tank.homeZ || tank.z));
            if (homeDist > 1.0) {
              moveAng = this.getHuntingMoveAngle(sim, tank, tank.homeX, tank.homeZ);
              moveSpeed = tank.speed * 0.6;
            }
            desiredLookAng = (tank.alertTimer > 0 && tank.alertAngle != null) ? tank.alertAngle : tank.holdAngle;
          }

          if (moveSpeed > 0.05 && !(tank.netStuckTimer > 0)) {
            tank.bodyAngle = this.rotateToward(tank.bodyAngle, moveAng, bodyRate * dt);
            const moveAlign = Math.cos(this.normalizeAngle(tank.bodyAngle - moveAng));
            const effSpd = moveSpeed * Math.max(0.25, moveAlign);
            tank.vx = Math.cos(tank.bodyAngle) * effSpd;
            tank.vz = Math.sin(tank.bodyAngle) * effSpd;
          } else {
            tank.vx = 0;
            tank.vz = 0;
          }
          const turretTarget = (tank.fixedHull || tank.fixedHullPrimary) ? tank.bodyAngle : desiredLookAng;
          tank.turretAngle = this.rotateToward(tank.turretAngle, turretTarget, turretRate * dt);
        }

        // Apply strong ally spacing, predictive avoidance, & collision resolution
        if (tank.team === 'red') {
          let sepX = 0;
          let sepZ = 0;
          const curSpeed = Math.hypot(tank.vx, tank.vz);
          const fwdX = curSpeed > 0.05 ? tank.vx / curSpeed : Math.cos(tank.bodyAngle || 0);
          const fwdZ = curSpeed > 0.05 ? tank.vz / curSpeed : Math.sin(tank.bodyAngle || 0);
          let forwardBrake = 1.0;

          const pol = this.rlPolicy || {};
          const desiredSpace = pol.redSepRadius || 2.15;
          const baseRepulse = pol.redSepForce || 3.4;
          allies.forEach((ally) => {
            const dx = tank.x - ally.x;
            const dz = tank.z - ally.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.001 && d < desiredSpace) {
              const nx = dx / d;
              const nz = dz / d;
              const strength = ((desiredSpace - d) / desiredSpace);
              const repulse = strength * (d < 1.35 ? baseRepulse * 1.9 : baseRepulse);
              sepX += nx * repulse;
              sepZ += nz * repulse;

              // If ally is ahead in our path, steer sideways around them and yield speed
              const toAllyDot = (-nx) * fwdX + (-nz) * fwdZ;
              if (toAllyDot > 0.35 && curSpeed > 0.05) {
                const sideSign = ((tank.id % 2 === 0) ? 1 : -1);
                sepX += (-fwdZ * sideSign) * strength * 2.6;
                sepZ += (fwdX * sideSign) * strength * 2.6;
                if (d < 1.75) {
                  forwardBrake = Math.min(forwardBrake, Math.max(0.15, (d - 0.95) / 0.8));
                }
              }
            } else if (d <= 0.001) {
              const ang = (tank.id * 1.7) % (Math.PI * 2);
              sepX += Math.cos(ang) * 2.5;
              sepZ += Math.sin(ang) * 2.5;
            }
          });

          tank.vx = tank.vx * forwardBrake + sepX;
          tank.vz = tank.vz * forwardBrake + sepZ;
          const maxSpd = (tank.speed || 3.8) * 1.12;
          const newSpd = Math.hypot(tank.vx, tank.vz);
          if (newSpd > maxSpd) {
            tank.vx = (tank.vx / newSpd) * maxSpd;
            tank.vz = (tank.vz / newSpd) * maxSpd;
          }
        } else if (tank.vx !== 0 || tank.vz !== 0) {
          allies.forEach((ally) => {
            const d = Math.hypot(ally.x - tank.x, ally.z - tank.z);
            const minSep = (tank.radius || 0.42) + (ally.radius || 0.42) + 0.35;
            if (d > 0.01 && d < minSep) {
              const push = ((minSep - d) / minSep) * 1.8;
              tank.vx += ((tank.x - ally.x) / d) * push;
              tank.vz += ((tank.z - ally.z) / d) * push;
            }
          });
        }

        if (tank.vx !== 0 || tank.vz !== 0) {
          const startX = tank.x;
          const startZ = tank.z;
          tank.radius = 0.40 * (tank.scale || 1.0);
          tank.x += tank.vx * dt;
          sim.resolveTankGridCollision(tank);
          tank.z += tank.vz * dt;
          sim.resolveTankGridCollision(tank);
          if (tank.team === 'red') {
            allies.forEach((ally) => {
              const dx = tank.x - ally.x;
              const dz = tank.z - ally.z;
              const d = Math.hypot(dx, dz);
              const hardMin = (tank.radius || 0.40) + (ally.radius || 0.40) + 0.28;
              if (d > 0.001 && d < hardMin) {
                const overlap = (hardMin - d) * 0.55;
                tank.x += (dx / d) * overlap;
                tank.z += (dz / d) * overlap;
                sim.resolveTankGridCollision(tank);
              }
            });
          }
          if (Math.hypot(tank.x - startX, tank.z - startZ) < Math.hypot(tank.vx, tank.vz) * dt * 0.2) {
            tank.stuckTimer = (tank.stuckTimer || 0) + dt;
            if (tank.stuckTimer > 0.35) {
              tank.flankDir = -(tank.flankDir || 1);
              tank.pincerSign = -(tank.pincerSign || 1);
            }
          } else {
            tank.stuckTimer = Math.max(0, (tank.stuckTimer || 0) - dt * 2.0);
          }
        }
      });
    }

    renderOverlay2D(ctx, R) {
      if (!ctx || !R || typeof R.worldToScreen !== 'function' || this.simMode !== 'squad') return;
      const list = this.state === 'placement' ? (this.placedUnits || []) : (this.simTanks || []);
      for (const u of list) {
        if (!u || u.dead || u.team !== 'red' || !u.squadNum) continue;
        const sp = R.worldToScreen(u.x, 1.05, u.z);
        if (!sp) continue;
        const label = u.isSquadCommander ? `★ ${u.squadNum}` : `${u.squadNum}`;
        ctx.save();
        ctx.font = '900 11px "Arial Black", Impact, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
        const w = u.isSquadCommander ? 28 : 18;
        ctx.fillRect(sp.x - w / 2, sp.y - 13, w, 15);
        ctx.strokeStyle = u.isSquadCommander ? '#fbbf24' : '#f87171';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(sp.x - w / 2, sp.y - 13, w, 15);
        ctx.fillStyle = u.isSquadCommander ? '#fbbf24' : '#ffffff';
        ctx.fillText(label, sp.x, sp.y - 2);
        ctx.restore();
      }
    }

    openMapSelectionModal() {
      const modal = document.getElementById('sim-map-modal');
      const grid = document.getElementById('sim-map-grid');
      if (!modal || !grid) return;
      const maps = (window.BTW.Data && window.BTW.Data.MP_MAPS) || [];
      grid.innerHTML = '';
      maps.forEach((m) => {
        const isCurrent = this.currentMapDef && this.currentMapDef.id === m.id;
        const rows = m.map ? m.map.length : 0;
        const cols = m.map && m.map[0] ? m.map[0].length : 0;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `sim-map-card ${isCurrent ? 'active' : ''}`;
        card.innerHTML = `
          <div class="sim-map-card-top">
            <span class="sim-map-card-name">${m.name}</span>
            <span class="sim-map-card-size">${cols}×${rows}</span>
          </div>
          <div class="sim-map-card-desc">${m.desc || ''}</div>
        `;
        card.addEventListener('click', () => {
          this.selectSimulatorMap(m);
          modal.style.display = 'none';
          window.BTW.Audio.uiClick();
        });
        grid.appendChild(card);
      });
      modal.style.display = 'flex';
    }

    selectSimulatorMap(mapDef) {
      if (!mapDef) return;
      this.currentMapDef = mapDef;
      const btnMap = document.getElementById('sim-btn-map');
      if (btnMap) btnMap.title = `Map: ${mapDef.name}`;
      const rows = mapDef.map ? mapDef.map.length : 0;
      const cols = mapDef.map && mapDef.map[0] ? mapDef.map[0].length : 0;
      if (rows > 0 && cols > 0) {
        this.placedUnits = this.placedUnits.filter((u) => {
          const col = Math.floor(u.x);
          const row = Math.floor(u.z);
          if (col < 0 || col >= cols || row < 0 || row >= rows) return false;
          const ch = mapDef.map[row][col];
          return ch !== '#' && ch !== '=' && ch !== 'C' && ch !== 'X' && ch !== '~';
        });
        if (this.placedObstacles) {
          for (const [k, obs] of this.placedObstacles.entries()) {
            if (obs.col < 0 || obs.col >= cols || obs.row < 0 || obs.row >= rows) {
              this.placedObstacles.delete(k);
            }
          }
        }
        this.updateCounts();
      }
      this.centerCameraOnMap();
    }

    updateScoreboard() {
      const redTanks = this.simTanks.filter((t) => t.team === 'red');
      const blueTanks = this.simTanks.filter((t) => t.team === 'blue');

      const redAlive = redTanks.filter((t) => !t.dead);
      const blueAlive = blueTanks.filter((t) => !t.dead);

      const redTotalHp = redTanks.reduce((s, t) => s + t.maxHp, 0) || 1;
      const blueTotalHp = blueTanks.reduce((s, t) => s + t.maxHp, 0) || 1;

      const redCurHp = redAlive.reduce((s, t) => s + Math.max(0, t.hp), 0);
      const blueCurHp = blueAlive.reduce((s, t) => s + Math.max(0, t.hp), 0);

      const redPct = Math.round((redCurHp / redTotalHp) * 100);
      const bluePct = Math.round((blueCurHp / blueTotalHp) * 100);

      const rNum = document.getElementById('count-red-num');
      const bNum = document.getElementById('count-blue-num');
      const rPct = document.getElementById('count-red-pct');
      const bPct = document.getElementById('count-blue-pct');

      if (rNum) rNum.textContent = redAlive.length;
      if (bNum) bNum.textContent = blueAlive.length;
      if (rPct) rPct.textContent = `${redPct}%`;
      if (bPct) bPct.textContent = `${bluePct}%`;
    }

    checkVictoryCondition() {
      if (this.state === 'gameover') return;
      const redAlive = this.simTanks.filter((t) => t.team === 'red' && !t.dead).length;
      const blueAlive = this.simTanks.filter((t) => t.team === 'blue' && !t.dead).length;

      if (redAlive === 0 || blueAlive === 0) {
        this.state = 'gameover';
        const vicModal = document.getElementById('sim-victory-modal');
        const vicTitle = document.getElementById('sim-victory-title');
        const vicDesc = document.getElementById('sim-victory-desc');
        const vicStats = document.getElementById('sim-victory-stats');

        if (vicModal) vicModal.style.display = 'flex';

        if (redAlive > 0 && blueAlive === 0) {
          if (vicTitle) {
            vicTitle.textContent = '🏆 CRIMSON BRIGADE (RED) VICTORIOUS!';
            vicTitle.style.color = '#ff3344';
          }
          if (vicDesc) vicDesc.textContent = `The Red Army wiped out all Blue units in ${this.simTime.toFixed(1)}s!`;
        } else if (blueAlive > 0 && redAlive === 0) {
          if (vicTitle) {
            vicTitle.textContent = '🏆 COBALT VANGUARD (BLUE) VICTORIOUS!';
            vicTitle.style.color = '#3388ff';
          }
          if (vicDesc) vicDesc.textContent = `The Blue Army wiped out all Red units in ${this.simTime.toFixed(1)}s!`;
        } else {
          if (vicTitle) {
            vicTitle.textContent = '⚔️ MUTUAL ANNIHILATION (DRAW)!';
            vicTitle.style.color = '#ffaa33';
          }
          if (vicDesc) vicDesc.textContent = 'Both armies were eliminated simultaneously!';
        }

        if (vicStats) {
          vicStats.innerHTML = `
            <div>Battle Duration: <b>${this.simTime.toFixed(1)}s</b></div>
            <div>Red Survivors: <b>${redAlive}</b> • Blue Survivors: <b>${blueAlive}</b></div>
          `;
        }

        if (window.BTW.Audio && window.BTW.Audio.victory) {
          window.BTW.Audio.victory();
        }
      }
    }

    applySniperBunkerSlot(sim, tank, dt) {
      if (!sim || !tank || tank.weaponType !== 'sniper_rifle' || !sim.coverSpots || sim.coverSpots.length === 0) return;
      const myNorm = (tank.team === 'red' || tank.team === 'player') ? 'player' : 'enemy';
      if (tank.assignedCoverSpot) {
        const cs = tank.assignedCoverSpot;
        const intact = cs.wallTiles && cs.wallTiles.some(([wc, wr]) => sim.getTile(wc, wr).type !== 'empty');
        if (!intact || cs.occupant !== tank) {
          if (cs.occupant === tank) cs.occupant = null;
          tank.assignedCoverSpot = null;
        }
      }
      if (!tank.assignedCoverSpot) {
        let bestCs = null;
        let bestCsD = Infinity;
        for (const cs of sim.coverSpots) {
          const csNorm = (cs.team === 'red' || cs.team === 'player') ? 'player' : 'enemy';
          if (cs.occupant || csNorm !== myNorm) continue;
          const intact = cs.wallTiles && cs.wallTiles.some(([wc, wr]) => sim.getTile(wc, wr).type !== 'empty');
          if (!intact) continue;
          const dCs = Math.hypot(cs.hideX - tank.x, cs.hideZ - tank.z);
          if (dCs < bestCsD) {
            bestCsD = dCs;
            bestCs = cs;
          }
        }
        if (bestCs) {
          bestCs.occupant = tank;
          tank.assignedCoverSpot = bestCs;
        }
      }
      if (tank.assignedCoverSpot) {
        const cs = tank.assignedCoverSpot;
        const dToSlit = Math.hypot(cs.hideX - tank.x, cs.hideZ - tank.z);
        if (dToSlit > 0.25) {
          const angSlit = dToSlit > 0.55
            ? this.getHuntingMoveAngle(sim, tank, cs.hideX, cs.hideZ)
            : Math.atan2(cs.hideZ - tank.z, cs.hideX - tank.x);
          tank.bodyAngle = this.rotateToward(tank.bodyAngle, angSlit, 10.0 * dt);
          tank.vx = Math.cos(angSlit) * (tank.speed || 3.4);
          tank.vz = Math.sin(angSlit) * (tank.speed || 3.4);
        } else {
          tank.vx = 0;
          tank.vz = 0;
          tank.inCoverBuff = true;
        }
      }
    }

    fireSimSniper(sim, tank, target, aimX, aimZ, dt) {
      const inCov = typeof sim.isTankInCover === 'function' ? sim.isTankInCover(tank) : false;
      if (inCov) {
        if (tank.sniperCoverShotsLeft === undefined) tank.sniperCoverShotsLeft = 15;
        if (tank.sniperTargetSwitches === undefined) tank.sniperTargetSwitches = 0;
        if (tank.sniperCoverShotsLeft <= 0) {
          tank.fireCooldown = 3.0;
          tank.sniperCoverShotsLeft = 15;
          tank.sniperTargetSwitches = 0;
          tank.sniperCoverTarget = null;
        } else {
          if (target && tank.sniperCoverTarget && target !== tank.sniperCoverTarget) {
            tank.sniperTargetSwitches++;
            if (tank.sniperTargetSwitches > 2) {
              tank.fireCooldown = 3.0;
              tank.sniperCoverShotsLeft = 15;
              tank.sniperTargetSwitches = 0;
              tank.sniperCoverTarget = null;
              return;
            }
          }
          tank.sniperCoverTarget = target || tank.sniperCoverTarget;
          tank.sniperCoverShotsLeft--;
          tank.fireCooldown = tank.sniperCoverShotsLeft > 0 ? 0.4 : 3.0;
          if (tank.sniperCoverShotsLeft <= 0) {
            tank.sniperTargetSwitches = 0;
            tank.sniperCoverTarget = null;
          }
          sim.fireTankWeapon(tank, aimX, aimZ, { slot: 'primary', sniperTarget: target });
        }
      } else {
        tank.sniperCoverShotsLeft = 15;
        tank.sniperTargetSwitches = 0;
        tank.sniperCoverTarget = null;
        tank.sniperCharge = (tank.sniperCharge || 0) + dt;
        if (tank.sniperCharge >= 3.0) {
          tank.sniperCharge = 0;
          tank.fireCooldown = 0.5;
          sim.fireTankWeapon(tank, aimX, aimZ, { slot: 'primary', sniperTarget: target });
        }
      }
    }

    loadSimSaves() {
      const empty = Array.from({ length: 10 }, () => null);
      try {
        const raw = localStorage.getItem('btw_sim_saves_v1');
        const parsed = raw ? JSON.parse(raw) : null;
        if (!Array.isArray(parsed)) return empty;
        for (let i = 0; i < 10; i++) {
          if (parsed[i] && typeof parsed[i] === 'object') empty[i] = parsed[i];
        }
      } catch (e) {}
      return empty;
    }

    writeSimSaves(slots) {
      try {
        localStorage.setItem('btw_sim_saves_v1', JSON.stringify(slots));
      } catch (e) {}
    }

    saveSimSlot(slotIdx) {
      if (slotIdx < 0 || slotIdx >= 10) return;
      const slots = this.loadSimSaves();
      const mapName = (this.currentMapDef && this.currentMapDef.name) || this.selectedMapId || 'Arena';
      const existing = slots[slotIdx];
      const defaultName = (existing && existing.name) || `${mapName} #${slotIdx + 1}`;
      const obsList = [];
      if (this.placedObstacles) {
        this.placedObstacles.forEach((o) => {
          obsList.push({
            col: o.col,
            row: o.row,
            type: o.type,
            char: o.char,
            team: o.team || null,
            dirX: o.dirX || null
          });
        });
      }
      slots[slotIdx] = {
        name: defaultName,
        savedAt: Date.now(),
        mapId: this.selectedMapId,
        mapName,
        simMode: this.simMode || 'standard',
        defenderStance: this.defenderStance || 'hold',
        units: (this.placedUnits || []).map((u) => ({
          key: u.key,
          category: u.category,
          team: u.team,
          variantId: u.variantId || null,
          stance: u.stance || (u.team === 'blue' ? (this.defenderStance || 'hold') : 'squad'),
          squadNum: u.team === 'red' ? (u.squadNum || 1) : null,
          x: +u.x.toFixed(2),
          z: +u.z.toFixed(2)
        })),
        obstacles: obsList
      };
      this.writeSimSaves(slots);
      this.renderSaveSlotsModal();
      window.BTW.Audio.uiClick();
    }

    loadSimSlot(slotIdx) {
      const slots = this.loadSimSaves();
      const data = slots[slotIdx];
      if (!data) return;
      if (this.state !== 'placement') {
        this.stopSimulation(true);
      }
      if (data.mapId) {
        this.selectMap(data.mapId);
      }
      if (data.defenderStance) {
        this.defenderStance = data.defenderStance;
      }
      if (data.simMode && data.simMode !== this.simMode) {
        this.simMode = data.simMode;
      }
      this.updateModeButtonUI();
      this.placedUnits = [];
      if (this.placedObstacles) this.placedObstacles.clear();
      for (const o of (data.obstacles || [])) {
        const obsDef = this.obstacleUnits.find((od) => od.key === o.type) || this.obstacleUnits[0];
        this.placedObstacles.set(`${o.col},${o.row}`, {
          col: o.col,
          row: o.row,
          type: o.type,
          char: o.char || obsDef.char,
          team: o.team || null,
          dirX: o.dirX || null,
          def: obsDef
        });
      }
      for (const u of (data.units || [])) {
        this.placeUnit(u.x, u.z, u.team, u.category, u.key, u.variantId || null, u.stance || null, u.squadNum || null);
      }
      this.updateCounts();
      const savesModal = document.getElementById('sim-saves-modal');
      if (savesModal) savesModal.style.display = 'none';
      window.BTW.Audio.uiClick();
    }

    deleteSimSlot(slotIdx) {
      if (slotIdx < 0 || slotIdx >= 10) return;
      const slots = this.loadSimSaves();
      slots[slotIdx] = null;
      this.writeSimSaves(slots);
      this.renderSaveSlotsModal();
      window.BTW.Audio.uiClick();
    }

    renderSaveSlotsModal() {
      const list = document.getElementById('sim-saves-list');
      if (!list) return;
      const slots = this.loadSimSaves();
      list.innerHTML = slots.map((s, idx) => {
        if (!s) {
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:#141d2b; border:1px solid #2b3c54; border-radius:6px; padding:8px 10px;">
              <div style="display:flex; flex-direction:column; gap:2px;">
                <div style="font-size:12px; font-weight:800; color:#8fa6bf;">SLOT ${idx + 1} — Empty</div>
                <div style="font-size:10.5px; color:#5b7191;">No battle setup saved</div>
              </div>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-sm btn-green" data-sim-save="${idx}">SAVE</button>
                <button type="button" class="btn btn-sm btn-dark" disabled>LOAD</button>
              </div>
            </div>
          `;
        }
        const redC = (s.units || []).filter((u) => u.team === 'red').length;
        const blueC = (s.units || []).filter((u) => u.team === 'blue').length;
        const obsC = (s.obstacles || []).length;
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:#182436; border:1px solid #3c5478; border-radius:6px; padding:8px 10px;">
            <div style="display:flex; flex-direction:column; gap:2px; min-width:0;">
              <div style="font-size:12px; font-weight:800; color:#f3f7fc; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">SLOT ${idx + 1}: ${s.name}</div>
              <div style="font-size:10.5px; color:#93c5fd;">${s.mapName || s.mapId} • ${(s.simMode || 'std').toUpperCase()} • Red ${redC} vs Blue ${blueC} • ${obsC} Blocks</div>
            </div>
            <div style="display:flex; gap:5px; flex-shrink:0;">
              <button type="button" class="btn btn-sm btn-green" data-sim-save="${idx}">SAVE</button>
              <button type="button" class="btn btn-sm btn-blue" data-sim-load="${idx}">LOAD</button>
              <button type="button" class="btn btn-sm btn-red" data-sim-del="${idx}" title="Clear Slot">✕</button>
            </div>
          </div>
        `;
      }).join('');

      list.querySelectorAll('[data-sim-save]').forEach((btn) => {
        btn.addEventListener('click', () => this.saveSimSlot(parseInt(btn.getAttribute('data-sim-save'), 10)));
      });
      list.querySelectorAll('[data-sim-load]').forEach((btn) => {
        btn.addEventListener('click', () => this.loadSimSlot(parseInt(btn.getAttribute('data-sim-load'), 10)));
      });
      list.querySelectorAll('[data-sim-del]').forEach((btn) => {
        btn.addEventListener('click', () => this.deleteSimSlot(parseInt(btn.getAttribute('data-sim-del'), 10)));
      });
    }

    getCameraEye() {
      const cy = Math.sin(this.camPitch) * this.camDist;
      const horizDist = Math.cos(this.camPitch) * this.camDist;
      const cx = this.camTargetX + Math.sin(this.camYaw) * horizDist;
      const cz = this.camTargetZ + Math.cos(this.camYaw) * horizDist;
      return [cx, cy, cz];
    }

    render3D(r) {
      if (this.game.state !== 'simulator') return;

      const eye = this.getCameraEye();
      const target = [this.camTargetX, 0.2, this.camTargetZ];
      const biome = (this.currentMapDef && this.currentMapDef.biome) || 'city';

      r.beginFrame(eye, target, 48, biome);

      // Draw map arena tiles
      if (this.currentMapDef && this.currentMapDef.map) {
        this.drawArenaMap(r, this.currentMapDef.map, biome);
      }

      if (this.state === 'placement') {
        // Draw placed units
        this.placedUnits.forEach((u) => {
          this.drawSimulatorTank(r, u, false);
        });

        // Draw placement hover ghost (or delete highlight)
        if (this.mouseWorld.valid) {
          if (this.isDeleteMode) {
            const col = Math.floor(this.mouseWorld.x);
            const row = Math.floor(this.mouseWorld.z);
            if (this.currentMapDef && this.currentMapDef.map) {
              const rows = this.currentMapDef.map.length;
              const cols = this.currentMapDef.map[0].length;
              if (col >= 0 && col < cols && row >= 0 && row < rows) {
                r.drawQuad(col + 0.5, 0.06, row + 0.5, 1.0, 1.0, 0, 'floor', '#ef4444', 0.6, 0.55);
              }
            }
          } else if (this.selectedCategory === 'obstacle') {
            const col = Math.floor(this.mouseWorld.x);
            const row = Math.floor(this.mouseWorld.z);
            if (this.currentMapDef && this.currentMapDef.map) {
              const rows = this.currentMapDef.map.length;
              const cols = this.currentMapDef.map[0].length;
              if (col >= 0 && col < cols && row >= 0 && row < rows) {
                const wx = col + 0.5;
                const wz = row + 0.5;
                const obsDef = this.obstacleUnits.find((o) => o.key === this.selectedUnitKey) || this.obstacleUnits[0];
                const steelTex = biome === 'ice' ? 'arcticSteel' : 'steel';
                const brickTex = biome === 'ice' ? 'iceWall' : 'brick';

                if (obsDef.key === 'water') {
                  r.drawQuad(wx, 0.05, wz, 1.0, 1.0, 0, 'water', '#33aaff', 0.65, 0.4);
                } else if (obsDef.key === 'barrel') {
                  r.drawBox(wx, 0.40, wz, 0.64, 0.80, 0.64, 0, 'barrel', '#ff6644', 0.65, 0.85);
                } else if (obsDef.key === 'crate') {
                  r.drawBox(wx, 0.42, wz, 0.86, 0.84, 0.86, 0, 'crate', '#ffbb55', 0.65, 0.85);
                } else if (obsDef.key === 'brick') {
                  r.drawBox(wx, 0.48, wz, 1.0, 0.96, 1.0, 0, brickTex, '#ffffff', 0.65, 0.85);
                } else if (obsDef.key === 'bunker_slit') {
                  const tCol = this.selectedTeam === 'red' ? '#f87171' : '#38bdf8';
                  r.drawBox(wx, 0.20, wz, 0.96, 0.40, 0.96, 0, steelTex, '#ffffff', 0.65, 0.85);
                  r.drawBox(wx, 0.56, wz - 0.34, 0.96, 0.32, 0.28, 0, steelTex, tCol, 0.65, 0.85);
                  r.drawBox(wx, 0.56, wz + 0.34, 0.96, 0.32, 0.28, 0, steelTex, tCol, 0.65, 0.85);
                  r.drawBox(wx, 0.86, wz, 0.96, 0.24, 0.96, 0, steelTex, '#ffffff', 0.65, 0.85);
                } else if (obsDef.key === 'bunker_structure') {
                  const dir = this.selectedTeam === 'red' ? 1 : -1;
                  const tCol = this.selectedTeam === 'red' ? '#f87171' : '#38bdf8';
                  r.drawBox(wx + dir, 0.20, wz, 0.96, 0.40, 0.96, 0, steelTex, '#ffffff', 0.65, 0.85);
                  r.drawBox(wx + dir, 0.56, wz - 0.34, 0.96, 0.32, 0.28, 0, steelTex, tCol, 0.65, 0.85);
                  r.drawBox(wx + dir, 0.56, wz + 0.34, 0.96, 0.32, 0.28, 0, steelTex, tCol, 0.65, 0.85);
                  r.drawBox(wx + dir, 0.86, wz, 0.96, 0.24, 0.96, 0, steelTex, '#ffffff', 0.65, 0.85);
                  r.drawBox(wx, 0.48, wz - 1.0, 1.0, 0.96, 1.0, 0, brickTex, '#ffffff', 0.65, 0.85);
                  r.drawBox(wx, 0.48, wz + 1.0, 1.0, 0.96, 1.0, 0, brickTex, '#ffffff', 0.65, 0.85);
                } else {
                  r.drawBox(wx, 0.52, wz, 1.0, 1.04, 1.0, 0, steelTex, '#ffffff', 0.65, 0.85);
                }
                r.drawQuad(wx, 0.015, wz, 1.0, 1.0, 0, 'white', '#ffaa33', 0.4, 0.85);
              }
            }
          } else {
            const gx = Math.floor(this.mouseWorld.x) + 0.5;
            const gz = Math.floor(this.mouseWorld.z) + 0.5;
            const uDef = this.getEffectiveUnitDef(this.selectedCategory, this.selectedUnitKey, this.selectedVariantId);
            const facing = this.selectedTeam === 'red' ? 0 : Math.PI;

            const ghostUnit = {
              x: gx,
              z: gz,
              bodyAngle: facing,
              turretAngle: facing,
              team: this.selectedTeam,
              def: uDef,
              scale: uDef.scale || 1.0,
              hullStyle: uDef.hullStyle || 'standard'
            };
            this.drawSimulatorTank(r, ghostUnit, true);
          }
        }
      } else if (this.activeSim) {
        // Draw live simulated tanks
        this.simTanks.forEach((tank) => {
          if (!tank.dead) {
            r.drawTank({
              x: tank.x,
              z: tank.z,
              bodyAngle: tank.bodyAngle,
              turretAngle: tank.turretAngle,
              recoil: tank.recoil || 0,
              trackScroll: 0,
              hullColor: tank.hullColor,
              trimColor: tank.trimColor,
              turretColor: tank.turretColor,
              weaponType: tank.weaponType,
              hullStyle: tank.hullStyle || 'standard',
              fixedHull: !!tank.fixedHull,
              fixedHullPrimary: !!tank.fixedHullPrimary,
              bladeRaised: !!tank.bladeRaised,
              useCamo: !!tank.useCamo,
              scale: tank.scale || 1.0,
              flash: tank.flash || 0,
              shield: 0,
              netStuck: !!(tank.netStuckTimer > 0),
              isSieged: !!tank.isSieged,
              siegeProgress: tank.siegeProgress || 0,
              frontShieldHp: tank.frontShield ? tank.frontShield.hp : 0
            });
            this.drawTankAura(r, tank.x, tank.z, tank.team, tank.scale || 1.0, 0.85);
            this.drawTankHealthBar(r, tank);
            if (tank.weaponType === 'sniper_rifle') {
              const inCov = this.activeSim && typeof this.activeSim.isTankInCover === 'function' ? this.activeSim.isTankInCover(tank) : false;
              const charge = tank.sniperCharge || 0;
              let showGlow = false;
              let isLocked = false;
              if (charge > 0) {
                showGlow = true;
                isLocked = charge >= 2.65;
              } else if (inCov && (tank.sniperCoverShotsLeft === undefined || tank.sniperCoverShotsLeft > 0)) {
                showGlow = true;
                isLocked = (tank.fireCooldown || 0) <= 0.35;
              }
              if (showGlow) {
                const sScale = tank.scale || 1.0;
                const muzDist = 0.72 * sScale;
                const gx = tank.x + Math.cos(tank.turretAngle) * muzDist;
                const gz = tank.z + Math.sin(tank.turretAngle) * muzDist;
                const gy = 0.46 * sScale;
                const col = isLocked ? '#ef4444' : '#22c55e';
                const tNow = this.simTime || 0;
                const pulse = 1.0 + Math.sin(tNow * (isLocked ? 18.0 : 10.0)) * 0.16;
                r.drawBox(gx, gy, gz, 0.16 * pulse, 0.16 * pulse, 0.16 * pulse, tNow * 5.0, 'white', col, 0.95, 1.0);
                r.drawBox(gx, gy, gz, 0.27 * pulse, 0.27 * pulse, 0.27 * pulse, -tNow * 3.5, 'white', col, 0.38, 1.0);
              }
            }
          }
        });

        // Draw mines
        if (this.activeSim.mines) {
          this.activeSim.mines.forEach((m) => {
            const blinkOn = Math.sin(m.blink || 0) > 0;
            r.drawBox(m.x, 0.08, m.z, 0.36, 0.14, 0.36, 0, 'steel', '#22222a', 1.0);
            r.drawBox(m.x, 0.17, m.z, 0.14, 0.06, 0.14, 0, 'white', blinkOn ? '#ff3344' : '#551111', 1.0, blinkOn ? 0.9 : 0.1);
          });
        }

        // Draw Burn II fire ground blocks
        if (this.activeSim.fireZones) {
          this.activeSim.fireZones.forEach((fz) => {
            const fade = Math.max(0.25, Math.min(1.0, fz.life / (fz.maxLife || 5.0)));
            const flicker = 0.78 + 0.22 * Math.sin((this.simTime || 0) * 14.0 + fz.col * 2.1 + fz.row);
            r.drawQuad(fz.x, 0.03, fz.z, 0.94, 0.94, 0, 'white', '#ff5511', 0.55 * fade, 0.9);
            r.drawBox(fz.x, 0.11, fz.z, 0.42 * flicker, 0.18 * flicker, 0.42 * flicker, 0, 'white', '#ffaa22', 0.72 * fade, 0.95);
          });
        }

        // Draw bullets
        this.activeSim.bullets.forEach((b) => {
          this.drawBullet(r, b);
        });

        // Particle effects disabled for simulator mode
      }
    }

    drawArenaMap(r, map, biome) {
      if (!map) return;
      const floorA = biome === 'ice' ? 'iceFloor' : 'cityFloor';
      const floorB = biome === 'ice' ? 'iceFloorAlt' : 'cityFloorAlt';
      const steelTex = biome === 'ice' ? 'arcticSteel' : 'steel';
      const brickTex = biome === 'ice' ? 'iceWall' : 'brick';
      const brickCrack = biome === 'ice' ? 'iceWallCracked' : 'brickCracked';

      const rows = map.length;
      const cols = map[0].length;
      const sim = this.activeSim;

      // View bounds: render the full map so no tiles are cut off when zoomed out
      const viewRadius = Math.max(cols, rows, Math.ceil(this.camDist * 2.5));
      const minCol = Math.max(0, Math.floor(this.camTargetX - viewRadius));
      const maxCol = Math.min(cols - 1, Math.ceil(this.camTargetX + viewRadius));
      const minRow = Math.max(0, Math.floor(this.camTargetZ - viewRadius));
      const maxRow = Math.min(rows - 1, Math.ceil(this.camTargetZ + viewRadius));

      for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
          const wx = col + 0.5;
          const wz = row + 0.5;

          // If active simulation is running, read live tile type so destroyed blocks disappear!
          let tileType = 'empty';
          let isCracked = false;
          let tileTeam = 'player';

          if (sim && sim.grid && sim.grid[row] && sim.grid[row][col]) {
            const tile = sim.grid[row][col];
            tileType = tile.type;
            tileTeam = tile.team || 'player';
            isCracked = tileType === 'brick' && tile.hp <= (tile.maxHp || 100) * 0.5;
          } else {
            const placedObs = this.placedObstacles && this.placedObstacles.get(`${col},${row}`);
            if (placedObs) {
              tileType = placedObs.type;
              tileTeam = placedObs.team || 'player';
            } else {
              const char = map[row][col];
              if (char === '#') tileType = 'steel';
              else if (char === '=') tileType = 'brick';
              else if (char === 'C') tileType = 'crate';
              else if (char === 'X') tileType = 'barrel';
              else if (char === '~') tileType = 'water';
            }
          }

          if (tileType === 'water') {
            r.drawQuad(wx, -0.14, wz, 1.0, 1.0, 0, 'water', '#ffffff', 1.0, 0.18);
            continue;
          }

          const floorTex = (row + col) % 2 === 0 ? floorA : floorB;
          r.drawQuad(wx, 0, wz, 1.0, 1.0, 0, floorTex, '#ffffff');

          if (tileType === 'steel') {
            r.drawBox(wx, 0.52, wz, 1.0, 1.04, 1.0, 0, steelTex, '#ffffff');
          } else if (tileType === 'brick' || tileType === 'bunker_brick') {
            r.drawBox(wx, 0.48, wz, 1.0, 0.96, 1.0, 0, isCracked ? brickCrack : brickTex, '#ffffff');
          } else if (tileType === 'slit_cover') {
            const teamCol = (tileTeam === 'red' || tileTeam === 'player') ? '#f87171' : '#38bdf8';
            r.drawBox(wx, 0.20, wz, 0.96, 0.40, 0.96, 0, steelTex, '#ffffff');
            r.drawBox(wx, 0.56, wz - 0.34, 0.96, 0.32, 0.28, 0, steelTex, teamCol);
            r.drawBox(wx, 0.56, wz + 0.34, 0.96, 0.32, 0.28, 0, steelTex, teamCol);
            r.drawBox(wx, 0.86, wz, 0.96, 0.24, 0.96, 0, steelTex, '#ffffff');
          } else if (tileType === 'crate') {
            r.drawBox(wx, 0.42, wz, 0.86, 0.84, 0.86, 0, 'crate', '#ffffff');
          } else if (tileType === 'barrel') {
            r.drawQuad(wx + 0.04, 0.012, wz + 0.05, 0.72, 0.72, 0, 'white', '#000000', 0.38);
            r.drawBox(wx, 0.40, wz, 0.64, 0.80, 0.64, 0, 'barrel', '#ffffff');
          }
        }
      }

      // Draw explosion scorch marks
      if (sim && sim.scorchMarks) {
        for (const sm of sim.scorchMarks) {
          r.drawQuad(sm.x, 0.01, sm.z, sm.size, sm.size, 0, 'white', '#111111', 0.48);
        }
      }
    }

    drawBullet(r, b) {
      const by = b.y !== undefined ? b.y : 0.45;
      const col = b.color || '#ffdd44';
      if (b.kind === 'net') {
        r.drawBox(b.x, by, b.z, 0.08, 0.04, 1.0, b.angle, 'steel', '#73d2ff', 0.95, 0.85);
        r.drawPart(b.x, by, b.z, b.angle, -0.22, 0, 0, 0.04, 0.03, 0.92, 'white', '#a6e5ff', 0.9, 0.7);
        r.drawPart(b.x, by, b.z, b.angle, -0.44, 0, 0, 0.04, 0.03, 0.84, 'white', '#73d2ff', 0.9, 0.7);
        for (const zOff of [-0.45, -0.22, 0, 0.22, 0.45]) {
          r.drawPart(b.x, by, b.z, b.angle, -0.22, 0, zOff, 0.48, 0.03, 0.03, 'white', '#d9f4ff', 0.95, 0.8);
        }
        for (const gx of [0, -0.44]) {
          for (const gz of [-0.46, 0.46]) {
            r.drawPart(b.x, by, b.z, b.angle, gx, 0, gz, 0.08, 0.08, 0.08, 'steel', '#2a3a4c', 0.95);
          }
        }
      } else if (b.kind === 'calliope_rocket') {
        r.drawBox(b.x, by, b.z, 0.14, 0.06, 0.06, b.angle, 'white', col, 1.0, 0.85);
        r.drawPart(b.x, by, b.z, b.angle, -0.06, 0, 0, 0.04, 0.04, 0.04, 'white', '#ffdd44', 1.0);
      } else if (b.kind === 'rocket' || b.kind === 'viper_missile' || b.kind === 'homing_missile') {
        r.drawBox(b.x, by, b.z, 0.36, 0.14, 0.14, b.angle, 'white', col, 1.0, 0.6);
        r.drawPart(b.x, by, b.z, b.angle, 0.16, 0, 0, 0.12, 0.15, 0.15, 'white', '#ff3b30', 0.95);
      } else if (b.kind === 'detonator_orb') {
        r.drawBox(b.x, by, b.z, 0.32, 0.32, 0.32, b.angle, 'white', '#ff6622', 1.0, 1.0);
      } else {
        r.drawBox(b.x, by, b.z, 0.24, 0.12, 0.12, b.angle, 'white', col, 1.0, 0.85);
      }
    }

    drawParticle(r, p) {
      const sz = p.size || 0.12;
      r.drawBox(p.x, p.y, p.z, sz, sz, sz, 0, 'white', p.color || '#ff8833', 1.0, 0.75);
    }

    drawSimulatorTank(r, unit, isGhost) {
      const uDef = unit.def;
      const teamColor = unit.team === 'red' ? '#c42525' : '#2269c4';
      const trimColor = unit.team === 'red' ? '#781111' : '#113b78';
      const turretColor = unit.team === 'red' ? '#e03a3a' : '#3d88e6';

      r.drawTank({
        x: unit.x,
        z: unit.z,
        bodyAngle: unit.bodyAngle,
        turretAngle: unit.turretAngle,
        recoil: 0,
        trackScroll: 0,
        hullColor: isGhost ? '#ffffff' : teamColor,
        trimColor: isGhost ? '#aaaaaa' : trimColor,
        turretColor: isGhost ? '#dddddd' : turretColor,
        weaponType: (uDef && uDef.weaponType) || 'cannon',
        hullStyle: (uDef && uDef.hullStyle) || 'standard',
        fixedHull: !!(uDef && uDef.def && uDef.def.fixedHull),
        fixedHullPrimary: !!(uDef && uDef.def && uDef.def.fixedHullPrimary),
        bladeRaised: !!unit.bladeRaised,
        useCamo: !isGhost && !!(uDef && uDef.def && uDef.def.useCamo),
        scale: unit.scale || (uDef && uDef.scale) || 1.0,
        flash: 0,
        shield: 0,
        frontShieldHp: (uDef && uDef.weaponType === 'shield_projector') ? 3 : 0
      });
      this.drawTankAura(r, unit.x, unit.z, unit.team, unit.scale || (uDef && uDef.scale) || 1.0, isGhost ? 0.35 : 0.85);
    }

    drawTankAura(r, x, z, team, scale = 1.0, alpha = 0.85) {
      const colorHex = team === 'red' ? '#ff3344' : '#3388ff';
      const size = 1.15 * scale;
      r.drawQuad(x, 0.015, z, size, size, 0, 'white', colorHex, alpha * 0.75, 0.85);
    }

    drawTankHealthBar(r, tank) {
      const S = tank.scale || 1.0;
      const y = 0.95 * S;
      const hpPct = Math.max(0, Math.min(1, tank.hp / tank.maxHp));
      const barW = 0.82 * S;
      const barH = 0.06;
      const barD = 0.10;

      // Dark background backing
      r.drawBox(tank.x, y, tank.z, barW + 0.04, barH + 0.02, barD + 0.02, 0, 'steel', '#101015', 0.9, 0.1);

      // Dynamic HP color based on percentage
      const hpColor = hpPct > 0.55 ? (tank.team === 'red' ? '#e63946' : '#3a86ff') : (hpPct > 0.25 ? '#ffb703' : '#e63946');

      if (hpPct > 0) {
        const fillW = barW * hpPct;
        const offsetX = -(barW - fillW) * 0.5;
        r.drawBox(tank.x + offsetX, y + 0.01, tank.z, fillW, barH, barD, 0, 'steel', hpColor, 0.95, 0.35);
      }
    }

    rotateToward(cur, target, maxStep) {
      const diff = this.normalizeAngle(target - cur);
      if (Math.abs(diff) <= maxStep) return target;
      return cur + Math.sign(diff) * maxStep;
    }

    normalizeAngle(ang) {
      while (ang > Math.PI) ang -= Math.PI * 2;
      while (ang < -Math.PI) ang += Math.PI * 2;
      return ang;
    }
  }

  window.BTW.BattleSimulator = BattleSimulator;
})();
