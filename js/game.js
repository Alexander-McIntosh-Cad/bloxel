// Block Tank Wars - Main Game Controller, Hangar 3D Showcase, Input & HUD
window.BTW = window.BTW || {};

(function () {
  const SAVE_KEY = 'block_tank_wars_save_v3';
  const LEGACY_SAVE_KEYS = ['block_tank_wars_save_v1', 'block_tank_wars_save_v2'];

  function defaultSave() {
    const upgrades = {};
    for (const t of window.BTW.Data.TANKS) {
      upgrades[t.id] = { hp: 0, damage: 0, fireRate: 0, speed: 0 };
    }
    const coopLeaderboards = (window.BTW.Data && window.BTW.Data.getDefaultCoopLeaderboards)
      ? window.BTW.Data.getDefaultCoopLeaderboards()
      : {};
    const tankFragments = {};
    const premIds = (window.BTW.Data && window.BTW.Data.PREMIUM_TANK_IDS) || [
      'phantom_recon', 'crimson_vanguard', 'obsidian_colossus', 'apex_predator', 'tempest_striker'
    ];
    for (const pid of premIds) {
      tankFragments[pid] = 0;
    }
    const parts = {
      tankEquipped: {},
      owned: {
        gun_standard: { tier: 0 },
        turret_standard: { tier: 0 },
        engine_standard: { tier: 0 }
      }
    };
    for (const t of window.BTW.Data.TANKS) {
      parts.tankEquipped[t.id] = {
        gun: 'gun_standard',
        turret: 'turret_standard',
        engine: 'engine_standard'
      };
    }
    return {
      coins: 0,
      infiniteCoins: false,
      selectedTank: 'rookie',
      unlockedTanks: ['rookie', 'tiger', 't34_85', 'siege_tank'],
      upgrades,
      parts,
      supplies: { mine: 0, shield: 0, repair: 0 },
      levelStars: {}, // levelId -> 1..3
      unlockedLevel: 1,
      bestWave: 0,
      coopLeaderboards,
      tankFragments,
      missionsClaimed: {},
      missionShardsAwarded: {},
      totalKills: 0,
      enemyKillLog: {},
      ownedEffects: {},
      installedEffects: {},
      installedEffectsByNode: {},
      tankStatUpgrades: {},
      selectedAiVariants: {},
      aiTankUseKills: {},
      aiTankStats: {},
      claimedLevelCheckpoints: {},
      campaign2Stars: {},
      unlockedCampaign2Level: 1,
      unlockedCampaign2World2Level: 7,
      shootingMode: 'tap'
    };
  }

  const Game = {
    state: 'hangar', // 'hangar' | 'levels' | 'duel' | 'playing' | 'paused' | 'result'
    selectedWorldTab: 'city',
    selectedCampaign2World: 'tactical',
    selectedRosterCategory: 'standard', // 'standard' | 'premium'
    previewTankId: 'rookie',
    currentLevel: null,
    currentCoopMapId: 'fortress',
    activeLeaderboardMapId: 'fortress',
    shootTouchId: null,
    tapRipples: [],
    sim: null,
    saveData: null,
    net: null,

    // Camera tracking
    camX: 0,
    camZ: 0,
    hangarAngle: 0,

    // Input state
    keys: {},
    mouseX: 0,
    mouseY: 0,
    mouseDown: false,
    mouseMoved: false,
    prevFiring: false,
    _firePressedLatch: false,
    touchEnabled: false,
    leftStick: { active: false, id: null, dx: 0, dz: 0 },
    rightStick: { active: false, id: null, dx: 0, dz: 0 },

    fxCanvas: null,
    fxCtx: null,
    minimapCanvas: null,
    minimapCtx: null,
    lastTime: 0,

    init() {
      this.loadSave();
      this.previewTankId = this.saveData.selectedTank;

      const glCanvas = document.getElementById('gl-canvas');
      if (!window.BTW.Renderer3D.init(glCanvas)) return;

      this.fxCanvas = document.getElementById('fx-canvas');
      this.fxCtx = this.fxCanvas.getContext('2d');
      this.minimapCanvas = document.getElementById('minimap-canvas');
      this.minimapCtx = this.minimapCanvas.getContext('2d');

      this.sim = new window.BTW.WorldSim(this);
      this.net = new window.BTW.NetplayManager(this);

      this.bindEvents();
      this.resizeOverlay();
      window.addEventListener('resize', () => this.resizeOverlay());

      this.showScreen('menu');
      this.renderMainMenuUI();
      this.selectMainMenuTab('play', false);

      this.lastTime = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    },

    loadSave() {
      // Clear legacy saves (v1 and v2) and reset progress if any legacy save existed
      let hasLegacy = false;
      try {
        for (const legacyKey of LEGACY_SAVE_KEYS) {
          if (localStorage.getItem(legacyKey) !== null) {
            hasLegacy = true;
          }
          localStorage.removeItem(legacyKey);
        }
        if (hasLegacy) {
          localStorage.removeItem(SAVE_KEY);
        }
      } catch (e) {}

      try {
        const raw = hasLegacy ? null : localStorage.getItem(SAVE_KEY);
        const base = defaultSave();
        if (raw) {
          const parsed = JSON.parse(raw);
          const parsedObj = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
          const tanks = window.BTW.Data.TANKS;
          const starterId = tanks[0].id;
          const validTankIds = new Set(tanks.map((t) => t.id));
          const maxUpLevel = window.BTW.Data.UPGRADE_CONFIG.maxLevel;
          const maxLevelCount = window.BTW.Data.LEVELS.length;
          const validLevelIds = new Set(window.BTW.Data.LEVELS.map((l) => String(l.id)));

          const cleanInt = (v, min, max, fallback) => {
            if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
            return Math.max(min, Math.min(max, Math.floor(v)));
          };

          const unlockedSet = new Set([starterId]);
          for (const t of tanks) {
            if (t.cost === 0 && !t.isPremium && !t.unlockCampaignLevel) unlockedSet.add(t.id);
          }
          if (Array.isArray(parsedObj.unlockedTanks)) {
            for (const id of parsedObj.unlockedTanks) {
              if (typeof id === 'string' && validTankIds.has(id)) {
                unlockedSet.add(id);
              }
            }
          }
          const cleanUnlocked = Array.from(unlockedSet);

          const cleanSelected = (typeof parsedObj.selectedTank === 'string' &&
            validTankIds.has(parsedObj.selectedTank) &&
            unlockedSet.has(parsedObj.selectedTank))
            ? parsedObj.selectedTank
            : starterId;

          const parsedUpgrades = (parsedObj.upgrades && typeof parsedObj.upgrades === 'object' && !Array.isArray(parsedObj.upgrades))
            ? parsedObj.upgrades
            : {};
          const cleanUpgrades = {};
          for (const t of tanks) {
            const src = (parsedUpgrades[t.id] && typeof parsedUpgrades[t.id] === 'object' && !Array.isArray(parsedUpgrades[t.id]))
              ? parsedUpgrades[t.id]
              : {};
            cleanUpgrades[t.id] = {
              hp: cleanInt(src.hp, 0, maxUpLevel, 0),
              damage: cleanInt(src.damage, 0, maxUpLevel, 0),
              fireRate: cleanInt(src.fireRate, 0, maxUpLevel, 0),
              speed: cleanInt(src.speed, 0, maxUpLevel, 0)
            };
          }

          const parsedUnlockedUpgrades = (parsedObj.unlockedUpgrades && typeof parsedObj.unlockedUpgrades === 'object') ? parsedObj.unlockedUpgrades : {};
          const cleanUnlockedUpgrades = {};
          for (const t of tanks) {
            const src = (parsedUnlockedUpgrades[t.id] && typeof parsedUnlockedUpgrades[t.id] === 'object') ? parsedUnlockedUpgrades[t.id] : {};
            const act = cleanUpgrades[t.id];
            cleanUnlockedUpgrades[t.id] = {
              hp: Math.max(act.hp, cleanInt(src.hp, 0, maxUpLevel, act.hp)),
              damage: Math.max(act.damage, cleanInt(src.damage, 0, maxUpLevel, act.damage)),
              fireRate: Math.max(act.fireRate, cleanInt(src.fireRate, 0, maxUpLevel, act.fireRate)),
              speed: Math.max(act.speed, cleanInt(src.speed, 0, maxUpLevel, act.speed))
            };
          }

          const parsedSupplies = (parsedObj.supplies && typeof parsedObj.supplies === 'object' && !Array.isArray(parsedObj.supplies))
            ? parsedObj.supplies
            : {};
          const cleanSupplies = {};
          for (const sKey of ['mine', 'shield', 'repair']) {
            const maxSup = (window.BTW.Data.SUPPLIES[sKey] && window.BTW.Data.SUPPLIES[sKey].max) || 99;
            cleanSupplies[sKey] = cleanInt(parsedSupplies[sKey], 0, maxSup, 0);
          }

          const parsedStars = (parsedObj.levelStars && typeof parsedObj.levelStars === 'object' && !Array.isArray(parsedObj.levelStars))
            ? parsedObj.levelStars
            : {};
          const cleanLevelStars = {};
          for (const k of Object.keys(parsedStars)) {
            if (!validLevelIds.has(k)) continue;
            const st = cleanInt(parsedStars[k], 0, 3, 0);
            if (st > 0) cleanLevelStars[k] = st;
          }

          const defaultBoards = (window.BTW.Data && window.BTW.Data.getDefaultCoopLeaderboards)
            ? window.BTW.Data.getDefaultCoopLeaderboards()
            : {};
          const parsedBoards = (parsedObj.coopLeaderboards && typeof parsedObj.coopLeaderboards === 'object' && !Array.isArray(parsedObj.coopLeaderboards))
            ? parsedObj.coopLeaderboards
            : {};
          const cleanBoards = {};
          const mpMaps = (window.BTW.Data && window.BTW.Data.MP_MAPS) || [];
          for (const m of mpMaps) {
            if (Array.isArray(parsedBoards[m.id]) && parsedBoards[m.id].length > 0) {
              cleanBoards[m.id] = parsedBoards[m.id]
                .filter(rec => rec && !String(rec.id || '').startsWith('def_'))
                .map(rec => ({
                id: String(rec.id || 'rec_' + Math.random().toString(36).substr(2, 6)),
                squadName: String(rec.squadName || 'Squad'),
                members: Array.isArray(rec.members) ? rec.members.map(String) : ['Player'],
                tanks: Array.isArray(rec.tanks) ? rec.tanks.map(String) : ['Tank'],
                wave: typeof rec.wave === 'number' ? Math.max(1, Math.floor(rec.wave)) : 1,
                kills: typeof rec.kills === 'number' ? Math.max(0, Math.floor(rec.kills)) : 0,
                score: typeof rec.score === 'number' ? Math.max(0, Math.floor(rec.score)) : 0,
                date: String(rec.date || new Date().toISOString().split('T')[0]),
                isPlayerSquad: !!rec.isPlayerSquad
              }));
            } else {
              cleanBoards[m.id] = defaultBoards[m.id] ? defaultBoards[m.id] : [];
            }
          }

          const cleanFragments = {};
          const premList = (window.BTW.Data && window.BTW.Data.PREMIUM_TANK_IDS) || [
            'phantom_recon', 'crimson_vanguard', 'obsidian_colossus', 'apex_predator', 'tempest_striker'
          ];
          const srcFragments = (parsedObj.tankFragments && typeof parsedObj.tankFragments === 'object') ? parsedObj.tankFragments : {};
          for (const pid of premList) {
            cleanFragments[pid] = cleanInt(srcFragments[pid], 0, 999, 0);
          }

          const cleanMissionsClaimed = {};
          const srcMissions = (parsedObj.missionsClaimed && typeof parsedObj.missionsClaimed === 'object') ? parsedObj.missionsClaimed : {};
          for (const k of Object.keys(srcMissions)) {
            if (srcMissions[k]) cleanMissionsClaimed[k] = true;
          }
          const cleanMissionShardsAwarded = {};
          const srcShardsAwarded = (parsedObj.missionShardsAwarded && typeof parsedObj.missionShardsAwarded === 'object') ? parsedObj.missionShardsAwarded : {};
          for (const k of Object.keys(srcShardsAwarded)) {
            if (typeof srcShardsAwarded[k] === 'string') cleanMissionShardsAwarded[k] = srcShardsAwarded[k];
          }

          const cleanTotalKills = cleanInt(parsedObj.totalKills, 0, Number.MAX_SAFE_INTEGER, 0);
          const cleanEnemyKillLog = {};
          if (parsedObj.enemyKillLog && typeof parsedObj.enemyKillLog === 'object') {
            for (const [k, v] of Object.entries(parsedObj.enemyKillLog)) {
              const cnt = cleanInt(v, 0, Number.MAX_SAFE_INTEGER, 0);
              if (cnt > 0) cleanEnemyKillLog[String(k)] = cnt;
            }
          }
          const cleanOwnedEffects = {};
          if (parsedObj.ownedEffects && typeof parsedObj.ownedEffects === 'object') {
            for (const [k, v] of Object.entries(parsedObj.ownedEffects)) {
              if (v) cleanOwnedEffects[String(k)] = true;
            }
          }
          const cleanInstalledEffects = {};
          if (parsedObj.installedEffects && typeof parsedObj.installedEffects === 'object') {
            for (const [tid, slots] of Object.entries(parsedObj.installedEffects)) {
              if (slots && typeof slots === 'object') {
                cleanInstalledEffects[String(tid)] = {
                  gun: slots.gun || null,
                  armor: slots.armor || null,
                  turret: slots.turret || null,
                  engine: slots.engine || null,
                  tread: slots.tread || null
                };
              }
            }
          }
          const cleanInstalledByNode = {};
          if (parsedObj.installedEffectsByNode && typeof parsedObj.installedEffectsByNode === 'object') {
            for (const [k, v] of Object.entries(parsedObj.installedEffectsByNode)) {
              if (typeof v === 'string' && v) cleanInstalledByNode[String(k)] = v;
            }
          }

          const partsCatalog = (window.BTW.Data && window.BTW.Data.SPECIALIZED_PARTS) || {};
          const cleanParts = {
            tankEquipped: {},
            owned: {
              gun_standard: { tier: 0 },
              turret_standard: { tier: 0 },
              engine_standard: { tier: 0 }
            }
          };
          const srcParts = (parsedObj.parts && typeof parsedObj.parts === 'object' && !Array.isArray(parsedObj.parts)) ? parsedObj.parts : {};
          const srcOwned = (srcParts.owned && typeof srcParts.owned === 'object' && !Array.isArray(srcParts.owned)) ? srcParts.owned : {};
          for (const pid of Object.keys(srcOwned)) {
            if (partsCatalog[pid]) {
              const maxTier = (partsCatalog[pid].internalTiers ? partsCatalog[pid].internalTiers.length - 1 : 3);
              const tierVal = cleanInt(srcOwned[pid].tier, 0, maxTier, 0);
              cleanParts.owned[pid] = { tier: tierVal };
            }
          }
          const srcEquipped = (srcParts.tankEquipped && typeof srcParts.tankEquipped === 'object' && !Array.isArray(srcParts.tankEquipped)) ? srcParts.tankEquipped : {};
          for (const t of tanks) {
            const eq = srcEquipped[t.id] || {};
            const defP = t.defaultParts || {};
            const g = (eq.gun && partsCatalog[eq.gun] && partsCatalog[eq.gun].subsystem === 'gun') ? eq.gun : (defP.gun || 'gun_standard');
            const tr = (eq.turret && partsCatalog[eq.turret] && partsCatalog[eq.turret].subsystem === 'turret') ? eq.turret : (defP.turret || 'turret_standard');
            const e = (eq.engine && partsCatalog[eq.engine] && partsCatalog[eq.engine].subsystem === 'engine') ? eq.engine : (defP.engine || 'engine_standard');
            const ar = (eq.armor && partsCatalog[eq.armor] && partsCatalog[eq.armor].subsystem === 'armor') ? eq.armor : (defP.armor || 'armor_standard');
            const td = (eq.tread && partsCatalog[eq.tread] && partsCatalog[eq.tread].subsystem === 'tread') ? eq.tread : (defP.tread || 'tread_standard');
            cleanParts.tankEquipped[t.id] = { gun: g, turret: tr, engine: e, armor: ar, tread: td };
          }

          const cleanTankStatUpgrades = {};
          if (parsedObj.tankStatUpgrades && typeof parsedObj.tankStatUpgrades === 'object') {
            const statDefs = (window.BTW.Data && window.BTW.Data.TANK_STAT_UPGRADES) || [];
            const maxByKey = {};
            for (const sd of statDefs) maxByKey[sd.key] = sd.maxTier || 5;
            for (const [tid, obj] of Object.entries(parsedObj.tankStatUpgrades)) {
              if (!validTankIds.has(tid) || !obj || typeof obj !== 'object') continue;
              const entry = {};
              for (const [k, maxT] of Object.entries(maxByKey)) {
                entry[k] = cleanInt(obj[k], 0, maxT, 0);
              }
              cleanTankStatUpgrades[tid] = entry;
            }
          }

          const cleanSelectedAiVariants = {};
          if (parsedObj.selectedAiVariants && typeof parsedObj.selectedAiVariants === 'object') {
            const validVarKeys = new Set(['stock', 'chobham', 'deflector', 'overbore', 'rotary', 'siege_bore', 'recon_optics', 'turbo_drive', 'regen_core']);
            for (const [tid, vk] of Object.entries(parsedObj.selectedAiVariants)) {
              if (validTankIds.has(tid) && typeof vk === 'string' && validVarKeys.has(vk)) {
                cleanSelectedAiVariants[tid] = vk;
              }
            }
          }

          const cleanAiTankUseKills = {};
          if (parsedObj.aiTankUseKills && typeof parsedObj.aiTankUseKills === 'object') {
            for (const [tid, kVal] of Object.entries(parsedObj.aiTankUseKills)) {
              if (validTankIds.has(tid)) cleanAiTankUseKills[tid] = cleanInt(kVal, 0, 999999, 0);
            }
          }
          const cleanAiTankStats = {};
          const masteryKeys = ['damageDealt', 'kills', 'damageTaken', 'distanceDriven', 'shotsHit', 'critsLanded', 'damageReduced', 'shotsReflected'];
          if (parsedObj.aiTankStats && typeof parsedObj.aiTankStats === 'object') {
            for (const [tid, stObj] of Object.entries(parsedObj.aiTankStats)) {
              if (!validTankIds.has(tid) || !stObj || typeof stObj !== 'object') continue;
              const entry = {};
              for (const mk of masteryKeys) {
                entry[mk] = cleanInt(stObj[mk], 0, 99999999, 0);
              }
              cleanAiTankStats[tid] = entry;
            }
          }
          const cleanClaimedCheckpoints = {};
          if (parsedObj.claimedLevelCheckpoints && typeof parsedObj.claimedLevelCheckpoints === 'object') {
            for (const [lvlKey, val] of Object.entries(parsedObj.claimedLevelCheckpoints)) {
              if (val) cleanClaimedCheckpoints[String(cleanInt(lvlKey, 1, 999, 1))] = true;
            }
          }

          this.saveData = {
            coins: cleanInt(parsedObj.coins, 0, Number.MAX_SAFE_INTEGER, 0),
            infiniteCoins: !!parsedObj.infiniteCoins,
            selectedTank: cleanSelected,
            unlockedTanks: cleanUnlocked,
            upgrades: cleanUpgrades,
            unlockedUpgrades: cleanUnlockedUpgrades,
            parts: cleanParts,
            supplies: cleanSupplies,
            levelStars: cleanLevelStars,
            unlockedLevel: cleanInt(parsedObj.unlockedLevel, 1, maxLevelCount, 1),
            bestWave: cleanInt(parsedObj.bestWave, 0, Number.MAX_SAFE_INTEGER, 0),
            coopLeaderboards: cleanBoards,
            tankFragments: cleanFragments,
            missionsClaimed: cleanMissionsClaimed,
            missionShardsAwarded: cleanMissionShardsAwarded,
            totalKills: cleanTotalKills,
            enemyKillLog: cleanEnemyKillLog,
            ownedEffects: cleanOwnedEffects,
            installedEffects: cleanInstalledEffects,
            installedEffectsByNode: cleanInstalledByNode,
            tankStatUpgrades: cleanTankStatUpgrades,
            selectedAiVariants: cleanSelectedAiVariants,
            aiTankUseKills: cleanAiTankUseKills,
            aiTankStats: cleanAiTankStats,
            claimedLevelCheckpoints: cleanClaimedCheckpoints,
            campaign2Stars: (function() {
              const out = {};
              if (parsedObj.campaign2Stars && typeof parsedObj.campaign2Stars === 'object') {
                for (const [k, v] of Object.entries(parsedObj.campaign2Stars)) {
                  out[String(k)] = cleanInt(v, 0, 3, 0);
                }
              }
              return out;
            })(),
            unlockedCampaign2Level: cleanInt(parsedObj.unlockedCampaign2Level, 1, 99, 1),
            unlockedCampaign2World2Level: cleanInt(parsedObj.unlockedCampaign2World2Level, 7, 99, 7),
            shootingMode: (parsedObj.shootingMode === 'joystick') ? 'joystick' : 'tap'
          };
          this.save();
        } else {
          this.saveData = base;
          this.save();
        }
      } catch (e) {
        this.saveData = defaultSave();
        this.save();
      }
      if (!this.previewTankId || !window.BTW.Data.TANKS.some((t) => t.id === this.previewTankId) || hasLegacy) {
        this.previewTankId = this.saveData.selectedTank;
      }
      this.syncCampaignTankUnlocks(false);
    },

    resetAllProgress() {
      try {
        for (const legacyKey of LEGACY_SAVE_KEYS) {
          localStorage.removeItem(legacyKey);
        }
        localStorage.removeItem(SAVE_KEY);
      } catch (e) {}
      this.saveData = defaultSave();
      this.saveData.infiniteCoins = false;
      this.saveData.tankStatUpgrades = {};
      this.selectedRosterCategory = 'standard';
      this._lastEarnedShardInfo = null;
      this.previewTankId = 'rookie';
      this.save();
      this.renderHangarUI();
      this.renderMissionsUI();
      this.renderMainMenuUI();
      this.updateTopCurrencyUI();
      if (this.state === 'playing') {
        this.updateHUD();
      }
      if (this.net && this.net.inParty) {
        this.net.broadcastMyPartyUpdate();
      }
    },

    save() {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(this.saveData));
      } catch (e) {}
      this.updateTopCurrencyUI();
    },

    addCoins(amount) {
      if (this.saveData.infiniteCoins) {
        this.saveData.coins = 999999999;
        this.save();
        return;
      }
      const val = Number(amount);
      if (!Number.isFinite(val)) return;
      this.saveData.coins = Math.max(0, this.saveData.coins + val);
      this.save();
    },

    totalStars() {
      let sum = 0;
      for (const k in this.saveData.levelStars) {
        sum += this.saveData.levelStars[k] || 0;
      }
      return sum;
    },

    getTankDef(id) {
      return window.BTW.Data.TANKS.find((t) => t.id === id) || window.BTW.Data.TANKS[0];
    },

    getTankParts(tankId) {
      const defaults = (window.BTW.Data && window.BTW.Data.getDefaultPartsForTank)
        ? window.BTW.Data.getDefaultPartsForTank(tankId)
        : { gun: 'gun_standard', turret: 'turret_standard', engine: 'engine_standard' };
      if (!this.saveData) {
        return { ...defaults };
      }
      if (!this.saveData.parts) {
        this.saveData.parts = {
          tankEquipped: {},
          owned: {
            gun_standard: { tier: 0 },
            turret_standard: { tier: 0 },
            engine_standard: { tier: 0 }
          }
        };
      }
      if (!this.saveData.parts.tankEquipped) this.saveData.parts.tankEquipped = {};
      if (!this.saveData.parts.owned) this.saveData.parts.owned = {};

      const validIds = (window.BTW.Data && window.BTW.Data.getPartIdsForTank)
        ? window.BTW.Data.getPartIdsForTank(tankId)
        : null;

      if (!this.saveData.parts.tankEquipped[tankId]) {
        this.saveData.parts.tankEquipped[tankId] = { ...defaults };
      } else if (validIds) {
        const eq = this.saveData.parts.tankEquipped[tankId];
        if (!validIds.includes(eq.gun)) eq.gun = defaults.gun;
        if (!validIds.includes(eq.turret)) eq.turret = defaults.turret;
        if (!validIds.includes(eq.engine)) eq.engine = defaults.engine;
        if (defaults.tread && !validIds.includes(eq.tread)) eq.tread = defaults.tread;
        if (defaults.armor && !validIds.includes(eq.armor)) eq.armor = defaults.armor;
      }

      // Ensure this tank's default parts are owned at tier 0
      const defIds = [defaults.gun, defaults.turret, defaults.engine, defaults.tread, defaults.armor].filter(Boolean);
      for (const defId of defIds) {
        if (!this.saveData.parts.owned[defId]) {
          this.saveData.parts.owned[defId] = { tier: 0 };
        }
      }
      return this.saveData.parts.tankEquipped[tankId];
    },

    getTankStatUpgrades(tankId) {
      if (!this.saveData) return {};
      if (!this.saveData.tankStatUpgrades) this.saveData.tankStatUpgrades = {};
      if (!this.saveData.tankStatUpgrades[tankId]) {
        this.saveData.tankStatUpgrades[tankId] = {
          health: 0,
          damageMult: 0,
          fireRateMult: 0,
          speedMult: 0,
          shotSpeedMult: 0,
          critMult: 0,
          defense: 0
        };
      }
      return this.saveData.tankStatUpgrades[tankId];
    },

    buyTankStatUpgrade(tankId, upgradeKey) {
      if (!this.saveData || !this.saveData.unlockedTanks.includes(tankId)) return;
      const defs = (window.BTW.Data && window.BTW.Data.TANK_STAT_UPGRADES) || [];
      const uDef = defs.find(u => u.key === upgradeKey);
      if (!uDef) return;
      const up = this.getTankStatUpgrades(tankId);
      const curTier = up[upgradeKey] || 0;
      if (curTier >= uDef.maxTier) return;
      const cost = uDef.costs[curTier] || 0;
      if (!this.saveData.infiniteCoins && this.saveData.coins < cost) return;
      if (!this.saveData.infiniteCoins) {
        this.saveData.coins -= cost;
      }
      up[upgradeKey] = curTier + 1;
      window.BTW.Audio.upgrade();
      this.save();
      if (this.net && this.net.inParty) this.net.broadcastMyPartyUpdate();
      this.renderHangarUI();
      const ttModal = document.getElementById('modal-tech-tree');
      if (ttModal && ttModal.classList.contains('active')) this.renderTechTreeModal();
    },

    getTankComputedStats(tankId, overrideUpgrades) {
      const def = this.getTankDef(tankId);
      const catalog = (window.BTW.Data && window.BTW.Data.SPECIALIZED_PARTS) || {};
      const parts = this.getTankParts(def.id);
      const owned = (this.saveData && this.saveData.parts && this.saveData.parts.owned) || {};

      // === GOOGLE SHEET + TECH TREE TEST SYSTEM ===
      const sheetCfg = window.BTW.Data && window.BTW.Data.SHEET_TEST_CONFIG;
      if (sheetCfg && sheetCfg.enabled && sheetCfg.tankStats && sheetCfg.tankStats[def.id]) {
        const baseTs = sheetCfg.tankStats[def.id];
        const up = def.unlockKills
          ? this.getTankStatUpgrades(def.id)
          : { health: 0, damageMult: 0, fireRateMult: 0, speedMult: 0, shotSpeedMult: 0, critMult: 0, defense: 0 };
        const frags = (this.saveData && this.saveData.tankFragments && this.saveData.tankFragments[def.id]) || 0;
        const extraShards = def.isPremium ? Math.max(0, frags - 5) : 0;
        const shardMult = 1 + extraShards * 0.02;
        const ts = {
          ...baseTs,
          health: Math.round(((baseTs.health || 100) + (up.health || 0) * 20) * shardMult),
          damageMult: +(((baseTs.damageMult || 1) + (up.damageMult || 0) * 0.10) * shardMult).toFixed(4),
          shotSpeedMult: +((baseTs.shotSpeedMult || 1) + (up.shotSpeedMult || 0) * 0.10).toFixed(4),
          fireRateMult: +(((baseTs.fireRateMult || 1) + (up.fireRateMult || 0) * 0.08) * shardMult).toFixed(4),
          speedMult: +(((baseTs.speedMult || 1) + (up.speedMult || 0) * 0.06) * shardMult).toFixed(4),
          critChanceMult: +((baseTs.critChanceMult || 1) + (up.critMult || 0) * 0.20).toFixed(4),
          critDamageMult: +((baseTs.critDamageMult || 1) + (up.critMult || 0) * 0.15).toFixed(4),
          damageReduction: +((baseTs.damageReduction || 0) + (up.defense || 0) * 0.02).toFixed(4),
          reflectionChance: +((baseTs.reflectionChance || 0) + (up.defense || 0) * 0.02).toFixed(4)
        };
        const isAiTank = !!def.unlockKills;
        const tt = window.BTW.TechTrees;
        const gunNode = isAiTank ? null : ((tt && tt.NODE_MAP[parts.gun]) || catalog[parts.gun]);
        const armorNode = isAiTank ? null : ((tt && tt.NODE_MAP[parts.armor]) || catalog[parts.armor]);
        const turretNode = isAiTank ? null : ((tt && tt.NODE_MAP[parts.turret]) || catalog[parts.turret]);
        const engineNode = isAiTank ? null : ((tt && tt.NODE_MAP[parts.engine]) || catalog[parts.engine]);
        const treadNode = isAiTank ? null : ((tt && tt.NODE_MAP[parts.tread]) || catalog[parts.tread]);

        let damage, shotSpeedRaw, bulletSpeedMult, fireRate, speedRaw, speed, hp, critChance, critDamage, damageReduction, reflectionChance;
        if (isAiTank) {
          const mb = this.getAiTankMasteryBonuses(def.id);
          damage = +((def.baseDamage || 25) * ts.damageMult * mb.damageMult).toFixed(2);
          shotSpeedRaw = +((ts.shotSpeedMult || 1.0) * mb.shotSpeedMult).toFixed(2);
          bulletSpeedMult = +Math.min(4.5, Math.max(0.4, shotSpeedRaw)).toFixed(2);
          fireRate = +((def.baseFireRate || 1.5) * ts.fireRateMult * mb.fireRateMult).toFixed(2);
          speed = +Math.max(1.2, (def.baseSpeed || 3.2) * ts.speedMult * mb.speedMult).toFixed(2);
          speedRaw = +(speed / 0.038).toFixed(2);
          hp = Math.round((def.baseHp || 120) * (ts.health ? (ts.health / (baseTs.health || ts.health || 100)) : 1) * mb.hpMult);
          critChance = +Math.min(1.0, 0.02 * ts.critChanceMult + mb.critChanceAdd).toFixed(4);
          critDamage = +((1.25) * ts.critDamageMult + mb.critDamageAdd).toFixed(2);
          damageReduction = +Math.min(0.85, Math.max(0.03, ts.damageReduction || 0) + mb.damageReductionAdd).toFixed(4);
          reflectionChance = +Math.min(0.85, Math.max(0.03, ts.reflectionChance || 0) + mb.reflectionChanceAdd).toFixed(4);
        } else {
          const gunS = (gunNode && (gunNode.stats || gunNode.sheetStats)) || { damage: 25, shotSpeed: 1, fireRate: 1.5 };
          const armorS = (armorNode && (armorNode.stats || armorNode.sheetStats)) || { health: 10, damageReduction: 0, reflectionChance: 0, speedPct: -10 };
          const turretS = (turretNode && (turretNode.stats || turretNode.sheetStats)) || { damage: 10, critChance: 0.01, critDamage: 0.20, speedPct: 0 };
          const engineS = (engineNode && (engineNode.stats || engineNode.sheetStats)) || { speed: 1.5, health: 10 };
          const treadS = (treadNode && (treadNode.stats || treadNode.sheetStats)) || { speed: 0 };

          damage = +(((gunS.damage || 0) + (turretS.damage || 0)) * ts.damageMult).toFixed(2);
          shotSpeedRaw = +((gunS.shotSpeed || 1) * ts.shotSpeedMult).toFixed(2);
          bulletSpeedMult = +Math.min(4.5, Math.max(0.4, shotSpeedRaw)).toFixed(2);
          fireRate = +((gunS.fireRate || 1.5) * ts.fireRateMult).toFixed(2);
          const basePlusTread = 100 + (treadS.speed || 0) + (engineS.speed || 0);
          const pctSum = (turretS.speedPct != null ? turretS.speedPct : (turretS.speed || 0)) + (armorS.speedPct != null ? armorS.speedPct : (armorS.speed || 0));
          speedRaw = +(basePlusTread * (1 + pctSum / 100) * ts.speedMult).toFixed(2);
          speed = +Math.max(1.2, speedRaw * 0.038).toFixed(2);
          hp = Math.round((ts.health || 100) + (armorS.health || 0) + (engineS.health || 0));
          critChance = +Math.min(1.0, (turretS.critChance || 0) * ts.critChanceMult).toFixed(4);
          critDamage = +((1.0 + (turretS.critDamage || 0)) * ts.critDamageMult).toFixed(2);
          damageReduction = +Math.min(0.85, (armorS.damageReduction || 0) + (ts.damageReduction || 0)).toFixed(4);
          reflectionChance = +Math.min(0.85, (armorS.reflectionChance || 0) + (ts.reflectionChance || 0)).toFixed(4);
        }

        let effDamage = damage;
        let aiVariantKey = 'stock';
        let aiVariantMeta = null;
        let effParts = { ...parts };
        if (def.unlockKills && this.saveData && Array.isArray(this.saveData.unlockedTanks) && this.saveData.unlockedTanks.includes(def.id)) {
          aiVariantKey = this.getSelectedAiVariant(def);
          aiVariantMeta = this.getAiVariantMeta(aiVariantKey);
          if (aiVariantMeta) {
            effDamage = +(effDamage * (aiVariantMeta.dmgMult || 1)).toFixed(2);
            fireRate = +(fireRate * (aiVariantMeta.frMult || 1)).toFixed(2);
            speed = +(speed * (aiVariantMeta.spdMult || 1)).toFixed(2);
            bulletSpeedMult = +Math.min(4.5, bulletSpeedMult * (aiVariantMeta.shotSpdMult || 1)).toFixed(2);
            damageReduction = +Math.min(0.85, damageReduction + (aiVariantMeta.drAdd || 0)).toFixed(4);
            reflectionChance = +Math.min(0.85, reflectionChance + (aiVariantMeta.reflAdd || 0)).toFixed(4);
            if (aiVariantMeta.gunPart) effParts.gun = aiVariantMeta.gunPart;
            if (aiVariantMeta.turretPart) effParts.turret = aiVariantMeta.turretPart;
            if (aiVariantMeta.enginePart) effParts.engine = aiVariantMeta.enginePart;
          }
        }

        const effectsSet = new Set();
        if (!isAiTank) {
          for (const node of [gunNode, armorNode, turretNode, engineNode, treadNode]) {
            if (node && node.expandedEffects) {
              for (const eff of node.expandedEffects) effectsSet.add(eff);
            }
          }
          const installedByNode = (this.saveData && this.saveData.installedEffectsByNode) || {};
          const instCatalog = (tt && tt.INSTALLABLE_EFFECTS) || [];
          for (const node of [gunNode, armorNode, turretNode, engineNode, treadNode]) {
            if (!node) continue;
            const effId = installedByNode[node.id];
            if (!effId) continue;
            const eDef = instCatalog.find((x) => x.id === effId);
            if (eDef && eDef.effectName) {
              const expanded = (tt && tt.expandEffects) ? tt.expandEffects([eDef.effectName]) : [eDef.effectName];
              for (const eff of expanded) effectsSet.add(eff);
            }
          }
        }

        let specialUpgradeActive = null;
        if (isAiTank && def.specialUpgrade) {
          const useKills = this.getAiTankUseKills(def.id);
          if (useKills >= (def.specialUpgrade.reqKills || 25)) {
            specialUpgradeActive = def.specialUpgrade.id;
            if (def.specialUpgrade.name) effectsSet.add(def.specialUpgrade.name);
          }
        }

        return {
          def,
          upgrades: { hp: 0, damage: 0, fireRate: 0, speed: 0 },
          parts: effParts,
          aiVariantKey,
          aiVariantMeta,
          specialUpgradeActive,
          isSheetTest: true,
          effects: [...effectsSet],
          hp,
          damage: effDamage,
          fireRate,
          speed,
          speedRaw,
          shotSpeedRaw,
          turningSpeedRaw: 32,
          bulletSpeedMult,
          splashAdd: 0,
          shieldSecBonus: 0,
          turretTurnMult: 1.0,
          turnRateMult: ts.turnSpeedMult || 1.0,
          pierceAdd: 0,
          critChance,
          critDamage,
          damageReduction,
          reflectionChance,
          secondaryDamage: null,
          secondaryFireRate: null
        };
      }

      const gunPart = catalog[parts.gun] || catalog.gun_standard;
      const turretPart = catalog[parts.turret] || catalog.turret_standard;
      const enginePart = catalog[parts.engine] || catalog.engine_standard;

      const gunTier = (owned[parts.gun] && owned[parts.gun].tier) || 0;
      const turretTier = (owned[parts.turret] && owned[parts.turret].tier) || 0;
      const engineTier = (owned[parts.engine] && owned[parts.engine].tier) || 0;

      const gunBonus = (gunPart && gunPart.internalTiers && gunPart.internalTiers[gunTier] && gunPart.internalTiers[gunTier].bonuses) || {};
      const turretBonus = (turretPart && turretPart.internalTiers && turretPart.internalTiers[turretTier] && turretPart.internalTiers[turretTier].bonuses) || {};
      const engineBonus = (enginePart && enginePart.internalTiers && enginePart.internalTiers[engineTier] && enginePart.internalTiers[engineTier].bonuses) || {};

      // Baseline Part Multipliers
      let dmgMult = (gunPart && gunPart.stats && gunPart.stats.damageMult) || 1.0;
      let rofMult = (gunPart && gunPart.stats && gunPart.stats.fireRateMult) || 1.0;
      let hpMult  = ((turretPart && turretPart.stats && turretPart.stats.hpMult) || 1.0) * ((enginePart && enginePart.stats && enginePart.stats.hpMult) || 1.0);
      let spdMult = ((enginePart && enginePart.stats && enginePart.stats.speedMult) || 1.0) * ((turretPart && turretPart.stats && turretPart.stats.speedMult) || 1.0);

      // Internal Pure Benefits (Only Benefit, Never Worsen!)
      const addDmg = (gunBonus.damageAdd || 0) + (turretBonus.damageAdd || 0) + (engineBonus.damageAdd || 0);
      const addRof = (gunBonus.rofAdd || 0) + (turretBonus.rofAdd || 0) + (engineBonus.rofAdd || 0);
      const addHp  = (gunBonus.hpAdd || 0) + (turretBonus.hpAdd || 0) + (engineBonus.hpAdd || 0);
      const addSpd = (gunBonus.speedAdd || 0) + (turretBonus.speedAdd || 0) + (engineBonus.speedAdd || 0);

      dmgMult *= (1 + addDmg);
      rofMult *= (1 + addRof);
      hpMult  *= (1 + addHp);
      spdMult *= (1 + addSpd);

      // Global Developer Balancer Multipliers
      const cfg = (window.BTW && window.BTW.GameConfig) || {};
      const gp = cfg.gameplay || {};
      if (gp.damageScale) dmgMult *= gp.damageScale;
      if (gp.reloadSpeedScale) rofMult *= gp.reloadSpeedScale;
      if (gp.healthScale) hpMult *= gp.healthScale;
      if (gp.playerSpeedScale) spdMult *= gp.playerSpeedScale;

      const upConfig = cfg.upgrades || {};
      const hpTierRate = upConfig.hpPerTier != null ? upConfig.hpPerTier : 0.18;
      const dmgTierRate = upConfig.dmgPerTier != null ? upConfig.dmgPerTier : 0.14;
      const rofTierRate = upConfig.rofPerTier != null ? upConfig.rofPerTier : 0.15;
      const spdTierRate = upConfig.spdPerTier != null ? upConfig.spdPerTier : 0.10;

      // Legacy upgrade sliders & test harness overrides support
      const up = overrideUpgrades || (this.saveData && this.saveData.upgrades && this.saveData.upgrades[def.id]) || { hp: 0, damage: 0, fireRate: 0, speed: 0 };
      if (up.hp) hpMult *= (1 + up.hp * hpTierRate);
      if (up.damage) dmgMult *= (1 + up.damage * dmgTierRate);
      if (up.fireRate) rofMult *= (1 + up.fireRate * rofTierRate);
      if (up.speed) spdMult *= (1 + up.speed * spdTierRate);

      const dmgRaw = def.baseDamage * dmgMult;
      const damage = Number.isInteger(def.baseDamage) ? Math.round(dmgRaw) : +dmgRaw.toFixed(2);
      const secDmgBase = def.secondaryDamage != null ? def.secondaryDamage : def.secondaryBaseDamage;
      const secRateBase = def.secondaryFireRate != null ? def.secondaryFireRate : def.secondaryBaseFireRate;
      const secDmgRaw = secDmgBase != null ? secDmgBase * dmgMult : null;

      const bulletSpeedMult = ((gunPart && gunPart.stats && gunPart.stats.bulletSpeedMult) || 1.0) * (1 + (gunBonus.bulletSpeedAdd || 0));
      const splashAdd = ((gunPart && gunPart.stats && gunPart.stats.splashAdd) || 0) + (gunBonus.splashAdd || 0);
      const shieldSecBonus = ((turretPart && turretPart.stats && turretPart.stats.shieldSecBonus) || 0) + (turretBonus.shieldAdd || 0);
      const turretTurnMult = ((turretPart && turretPart.stats && turretPart.stats.turretTurnMult) || 1.0) * (1 + (turretBonus.turretTurnAdd || 0));
      const turnRateMult = ((enginePart && enginePart.stats && enginePart.stats.turnRateMult) || 1.0) * (1 + (engineBonus.turnRateAdd || 0));
      const pierceAdd = (gunBonus.pierceAdd || 0);

      return {
        def,
        upgrades: up,
        parts,
        hp: Math.round(def.baseHp * hpMult),
        damage,
        fireRate: +(def.baseFireRate * rofMult).toFixed(2),
        speed: +(def.baseSpeed * spdMult).toFixed(2),
        bulletSpeedMult: +bulletSpeedMult.toFixed(2),
        splashAdd: +splashAdd.toFixed(2),
        shieldSecBonus: +shieldSecBonus.toFixed(1),
        turretTurnMult: +turretTurnMult.toFixed(2),
        turnRateMult: +turnRateMult.toFixed(2),
        pierceAdd,
        secondaryDamage: secDmgRaw != null ? (Number.isInteger(secDmgBase) ? Math.round(secDmgRaw) : +secDmgRaw.toFixed(2)) : null,
        secondaryFireRate: secRateBase != null ? +(secRateBase * rofMult).toFixed(2) : null
      };
    },

    orderPart(partId) {
      const catalog = (window.BTW.Data && window.BTW.Data.SPECIALIZED_PARTS) || {};
      const part = catalog[partId];
      if (!part) return;
      if (!this.saveData.parts) this.getTankParts(this.previewTankId);
      if (!this.saveData.parts.owned) this.saveData.parts.owned = {};
      if (window.BTW.TechTrees && window.BTW.TechTrees.NODE_MAP[partId] && !window.BTW.TechTrees.isNodeUnlocked(partId, this.saveData.parts.owned)) {
        return;
      }

      const cost = part.orderCost || 0;
      const canAfford = this.saveData.infiniteCoins || this.saveData.coins >= cost;
      if (!canAfford) return;

      if (!this.saveData.infiniteCoins && cost > 0) {
        this.saveData.coins -= cost;
      }
      this.saveData.parts.owned[partId] = { tier: 0 };
      this.equipPart(partId);
      window.BTW.Audio.upgrade();
      this.save();
      this.renderHangarUI();
    },

    equipPart(partId) {
      const catalog = (window.BTW.Data && window.BTW.Data.SPECIALIZED_PARTS) || {};
      const part = catalog[partId];
      if (!part) return;
      const parts = this.getTankParts(this.previewTankId);
      parts[part.subsystem] = partId;
      window.BTW.Audio.uiClick();
      this.save();
      if (this.net && this.net.inParty) this.net.broadcastMyPartyUpdate();
      this.renderHangarUI();
    },

    upgradePartTier(partId) {
      const catalog = (window.BTW.Data && window.BTW.Data.SPECIALIZED_PARTS) || {};
      const part = catalog[partId];
      if (!part) return;
      if (!this.saveData.parts) this.getTankParts(this.previewTankId);
      if (!this.saveData.parts.owned) this.saveData.parts.owned = {};
      if (window.BTW.TechTrees && window.BTW.TechTrees.NODE_MAP[partId] && !window.BTW.TechTrees.isNodeUnlocked(partId, this.saveData.parts.owned)) {
        return;
      }
      const rec = this.saveData.parts.owned[partId];
      if (!rec) return;

      const curTier = rec.tier || 0;
      const nextTier = curTier + 1;
      const nextTierDef = part.internalTiers && part.internalTiers[nextTier];
      if (!nextTierDef) return;

      const cost = nextTierDef.cost || 0;
      const canAfford = this.saveData.infiniteCoins || this.saveData.coins >= cost;
      if (!canAfford) return;

      if (!this.saveData.infiniteCoins && cost > 0) {
        this.saveData.coins -= cost;
      }
      rec.tier = nextTier;

      // Sync legacy upgrades table for test suite compatibility
      if (!this.saveData.upgrades) this.saveData.upgrades = {};
      if (!this.saveData.upgrades[this.previewTankId]) {
        this.saveData.upgrades[this.previewTankId] = { hp: 0, damage: 0, fireRate: 0, speed: 0 };
      }
      if (part.subsystem === 'turret') {
        this.saveData.upgrades[this.previewTankId].hp = nextTier;
      } else if (part.subsystem === 'gun') {
        this.saveData.upgrades[this.previewTankId].damage = nextTier;
      } else if (part.subsystem === 'engine') {
        this.saveData.upgrades[this.previewTankId].speed = nextTier;
      }

      window.BTW.Audio.upgrade();
      this.save();
      if (this.net && this.net.inParty) this.net.broadcastMyPartyUpdate();
      this.renderHangarUI();
    },

    getTankUnlockedUpgrades(tankId) {
      if (!this.saveData.unlockedUpgrades) this.saveData.unlockedUpgrades = {};
      if (!this.saveData.unlockedUpgrades[tankId]) {
        const active = (this.saveData.upgrades && this.saveData.upgrades[tankId]) || { hp: 0, damage: 0, fireRate: 0, speed: 0 };
        this.saveData.unlockedUpgrades[tankId] = {
          hp: active.hp || 0,
          damage: active.damage || 0,
          fireRate: active.fireRate || 0,
          speed: active.speed || 0
        };
      }
      return this.saveData.unlockedUpgrades[tankId];
    },

    tuneUpgrade(tankId, key, delta) {
      const unlocked = this.getTankUnlockedUpgrades(tankId);
      const maxUnlocked = unlocked[key] || 0;
      if (!this.saveData.upgrades[tankId]) {
        this.saveData.upgrades[tankId] = { hp: 0, damage: 0, fireRate: 0, speed: 0 };
      }
      const cur = this.saveData.upgrades[tankId][key] || 0;
      const next = Math.max(0, Math.min(maxUnlocked, cur + delta));
      if (next !== cur) {
        this.saveData.upgrades[tankId][key] = next;
        window.BTW.Audio.uiClick();
        this.save();
        this.renderHangarUI();
      }
    },

    getSelectedTankComputedStats() {
      return this.getTankComputedStats(this.saveData.selectedTank);
    },

    resizeOverlay() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.fxCanvas.width = w;
      this.fxCanvas.height = h;
    },

    clearInputState() {
      this.mouseDown = false;
      this.prevFiring = false;
      this._firePressedLatch = false;
      if (this.keys) this.keys['Space'] = false;
      this.shootTouchId = null;
      if (this.tapRipples) this.tapRipples.length = 0;
      if (this.leftStick) {
        this.leftStick.active = false;
        this.leftStick.id = null;
        this.leftStick.dx = 0;
        this.leftStick.dz = 0;
      }
      if (this.rightStick) {
        this.rightStick.active = false;
        this.rightStick.id = null;
        this.rightStick.dx = 0;
        this.rightStick.dz = 0;
      }
      try {
        const nubLeft = document.getElementById('nub-left');
        if (nubLeft && nubLeft.style) nubLeft.style.transform = 'translate(0px, 0px)';
        const nubRight = document.getElementById('nub-right');
        if (nubRight && nubRight.style) nubRight.style.transform = 'translate(0px, 0px)';
      } catch (e) {}
    },

    blurFocusedControl() {
      try {
        const el = document.activeElement;
        if (el && typeof el.blur === 'function') {
          const tag = el.tagName ? el.tagName.toUpperCase() : '';
          if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
            el.blur();
          }
        }
      } catch (e) {}
    },

    bindEvents() {
      const unlockAudio = () => window.BTW.Audio.init();
      window.addEventListener('pointerdown', unlockAudio, { once: true });
      window.addEventListener('keydown', unlockAudio, { once: true });

      window.addEventListener('wheel', (e) => {
        if (this.state === 'playing' && this.sim && this.sim.isSpectator) {
          e.preventDefault();
          const cur = this.spectatorZoom || 1.4;
          const factor = e.deltaY > 0 ? 1.12 : (1 / 1.12);
          this.spectatorZoom = Math.max(0.7, Math.min(5.5, cur * factor));
        }
      }, { passive: false });

      window.addEventListener('keydown', (e) => {
        const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
        const isTextInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
        if (e.code === 'Space' && (this.state === 'playing' || this.state === 'paused') && !isTextInput) {
          if (typeof e.preventDefault === 'function') e.preventDefault();
        }
        if (e.code === 'Space' && e.repeat) return;
        this.keys[e.code] = true;
        if (this.state === 'playing') {
          if (e.code === 'Space' && !e.repeat) this._firePressedLatch = true;
          if (e.code === 'KeyQ') this.useSupply('mine');
          if (e.code === 'KeyE') this.useSupply('shield');
          if (e.code === 'KeyR') this.useSupply('repair');
          if (e.code === 'KeyU' && !e.repeat && this.sim && this.sim.isTerritory) {
            // Team upgrade points removed
          }
          if (e.code === 'KeyX' && !e.repeat && this.sim && this.sim.player && this.sim.player.def && this.sim.player.def.hullStyle === 'siege_tank') {
            this.sim.toggleSiegeMode(this.sim.player);
          }
          if (e.code === 'Escape' || e.code === 'KeyP') this.pauseGame();
        } else if (this.state === 'paused' && (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'KeyU')) {
          if (this.isTeamUpgradesOpen()) {
            this.closeTeamUpgradesModal();
          } else if (e.code !== 'KeyU') {
            this.resumeGame();
          }
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });

      window.addEventListener('blur', () => {
        this.keys = {};
        this.clearInputState();
      });

      const glCanvas = document.getElementById('gl-canvas');
      window.addEventListener('mousemove', (e) => {
        this.mouseX = e.clientX;
        this.mouseY = e.clientY;
        this.mouseMoved = true;
      });

      glCanvas.addEventListener('mousedown', (e) => {
        if (e.button === 0) {
          this.mouseDown = true;
          if (this.state === 'playing') this._firePressedLatch = true;
          this.mouseX = e.clientX;
          this.mouseY = e.clientY;
          this.mouseMoved = true;
        } else if (e.button === 2 && this.state === 'playing') {
          if (this.sim && this.sim.player && this.sim.player.def && this.sim.player.def.hullStyle === 'siege_tank') {
            this.sim.toggleSiegeMode(this.sim.player);
          } else {
            this.useSupply('mine');
          }
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.mouseDown = false;
      });

      window.addEventListener('contextmenu', (e) => {
        if (this.state === 'playing') e.preventDefault();
      });

      // Top bar buttons
      document.getElementById('btn-mute').addEventListener('click', () => {
        const isMuted = window.BTW.Audio.toggleMute();
        document.getElementById('btn-mute').textContent = isMuted ? 'SFX: OFF' : 'SFX: ON';
      });

      // Settings Modal
      const openSettings = () => {
        window.BTW.Audio.uiClick();
        const modal = document.getElementById('modal-settings');
        if (modal) {
          modal.classList.add('active');
          modal.style.display = 'flex';
          const sfxBtn = document.getElementById('btn-settings-sfx');
          if (sfxBtn) {
            const mutedNow = window.BTW.Audio && typeof window.BTW.Audio.isMuted === 'function' ? window.BTW.Audio.isMuted() : false;
            sfxBtn.textContent = mutedNow ? 'SFX: OFF' : 'SFX: ON';
            sfxBtn.className = mutedNow ? 'btn btn-red btn-sm' : 'btn btn-blue btn-sm';
          }
          this.applyShootingMode();
          this.applySolidColorsMode();
          const feedback = document.getElementById('settings-feedback');
          if (feedback) feedback.style.display = 'none';
        }
      };

      const btnSettingsSfx = document.getElementById('btn-settings-sfx');
      if (btnSettingsSfx) {
        btnSettingsSfx.addEventListener('click', () => {
          const isMuted = window.BTW.Audio.toggleMute();
          btnSettingsSfx.textContent = isMuted ? 'SFX: OFF' : 'SFX: ON';
          btnSettingsSfx.className = isMuted ? 'btn btn-red btn-sm' : 'btn btn-blue btn-sm';
          const topMute = document.getElementById('btn-mute');
          if (topMute) topMute.textContent = isMuted ? 'SFX: OFF' : 'SFX: ON';
          const mmMute = document.getElementById('mm-btn-mute');
          if (mmMute) mmMute.textContent = isMuted ? 'SFX: OFF' : 'SFX: ON';
        });
      }

      const btnSettingsShootMode = document.getElementById('btn-settings-shoot-mode');
      if (btnSettingsShootMode) {
        btnSettingsShootMode.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const cur = (this.saveData && this.saveData.shootingMode === 'joystick') ? 'joystick' : 'tap';
          const next = cur === 'joystick' ? 'tap' : 'joystick';
          if (this.saveData) this.saveData.shootingMode = next;
          this.save();
          this.applyShootingMode();
        });
      }

      const btnSettingsSolidColors = document.getElementById('btn-settings-solid-colors');
      if (btnSettingsSolidColors) {
        btnSettingsSolidColors.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          if (this.saveData) {
            this.saveData.solidColors = !this.saveData.solidColors;
            this.save();
          }
          this.applySolidColorsMode();
        });
      }

      const closeSettings = () => {
        window.BTW.Audio.uiClick();
        const modal = document.getElementById('modal-settings');
        if (modal) {
          modal.classList.remove('active');
          modal.style.display = 'none';
        }
      };

      const btnOpenDevMode = document.getElementById('btn-open-dev-mode');
      if (btnOpenDevMode) {
        btnOpenDevMode.addEventListener('click', () => {
          closeSettings();
          if (window.BTW && window.BTW.DevSettings && typeof window.BTW.DevSettings.open === 'function') {
            window.BTW.DevSettings.open();
          }
        });
      }

      const btnSettingsTerritorySpawns = document.getElementById('btn-settings-territory-spawns');
      if (btnSettingsTerritorySpawns) {
        btnSettingsTerritorySpawns.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          closeSettings();
          this.openTerritorySetupModal();
        });
      }

      const btnSubmitPasscode = document.getElementById('btn-submit-passcode');
      if (btnSubmitPasscode) {
        btnSubmitPasscode.addEventListener('click', () => {
          const input = document.getElementById('input-passcode');
          const fb = document.getElementById('passcode-feedback');
          const code = input ? input.value.trim() : '';
          if (code === '2036') {
            window.BTW.Audio.upgrade();
            this.saveData.infiniteCoins = true;
            this.save();
            this.updateTopCurrencyUI();
            if (typeof this.renderHangarUI === 'function') this.renderHangarUI();
            if (fb) {
              fb.style.display = 'block';
              fb.style.color = '#33ff88';
              fb.innerHTML = '🪙 <b>PASSCODE 2036 ACCEPTED!</b> Infinite Coins Granted! (∞)';
            }
          } else {
            window.BTW.Audio.uiClick();
            if (fb) {
              fb.style.display = 'block';
              fb.style.color = '#ff5555';
              fb.textContent = 'Invalid passcode.';
            }
          }
        });
      }

      const btnSettings = document.getElementById('btn-open-settings');
      if (btnSettings) btnSettings.addEventListener('click', openSettings);

      const pillCoins = document.getElementById('pill-coins');
      if (pillCoins) pillCoins.addEventListener('click', openSettings);

      const btnCloseSettings = document.getElementById('btn-close-settings');
      if (btnCloseSettings) btnCloseSettings.addEventListener('click', closeSettings);

      const btnResetAll = document.getElementById('btn-reset-all-progress');
      if (btnResetAll) {
        btnResetAll.addEventListener('click', () => {
          if (confirm('Are you sure you want to reset ALL progress and coins? This will reset all unlocked tanks, upgrades, campaign stars, and set coins to 0.')) {
            this.resetAllProgress();
            const feedback = document.getElementById('settings-feedback');
            if (feedback) {
              feedback.style.display = 'block';
              feedback.style.color = '#ffaa33';
              feedback.textContent = '🗑️ All progress and coins have been reset to zero.';
            }
            window.BTW.Audio.breakBlock();
          }
        });
      }



      // Main Menu interactive bindings (User's New Main Menu Design)
      const mmBtnPlay = document.getElementById('mm-btn-play');
      if (mmBtnPlay) {
        mmBtnPlay.addEventListener('click', () => {
          this.selectMainMenuTab('play');
        });
      }

      const mmBtnTanks = document.getElementById('mm-btn-tanks');
      if (mmBtnTanks) {
        mmBtnTanks.addEventListener('click', () => {
          this.selectMainMenuTab('tanks');
        });
      }

      const mmBtnSim = document.getElementById('mm-btn-sim');
      if (mmBtnSim) {
        mmBtnSim.addEventListener('click', () => {
          this.selectMainMenuTab('sim');
        });
      }

      const btnEnterSim = document.getElementById('btn-enter-simulator');
      if (btnEnterSim) {
        btnEnterSim.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const launcher = document.getElementById('sim-launcher-view');
          if (launcher) launcher.style.display = 'none';
          if (!this.simulator) this.simulator = new window.BTW.BattleSimulator(this);
          this.simulator.open();
        });
      }

      const mmBtnSettings = document.getElementById('mm-btn-settings');
      if (mmBtnSettings) {
        mmBtnSettings.addEventListener('click', () => openSettings());
      }

      const mmBtnTrophy = document.getElementById('mm-btn-trophy-banner');
      if (mmBtnTrophy) {
        mmBtnTrophy.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.openLeaderboard();
        });
      }

      const mmBtnMissions = document.getElementById('mm-btn-missions');
      if (mmBtnMissions) {
        mmBtnMissions.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.openMissionsModal();
        });
      }

      const mmActiveMissionBtn = document.getElementById('mm-btn-active-mission');
      if (mmActiveMissionBtn) {
        mmActiveMissionBtn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.openMissionsModal();
        });
      }

      const mmLevelBtn = document.getElementById('mm-profile-level-btn');
      if (mmLevelBtn) {
        mmLevelBtn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.openProgressionTimeline();
        });
      }
      const btnCloseProg = document.getElementById('btn-close-progression');
      if (btnCloseProg) {
        btnCloseProg.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const m = document.getElementById('modal-progression-timeline');
          if (m) m.classList.remove('active');
        });
      }

      const mmPillCoins = document.getElementById('mm-pill-coins');
      if (mmPillCoins) {
        mmPillCoins.addEventListener('click', () => openSettings());
      }

      const mmBtnMute = document.getElementById('mm-btn-mute');
      if (mmBtnMute) {
        mmBtnMute.addEventListener('click', () => {
          const isMuted = window.BTW.Audio.toggleMute();
          const text = isMuted ? 'SFX: OFF' : 'SFX: ON';
          mmBtnMute.textContent = text;
          const topMute = document.getElementById('btn-mute');
          if (topMute) topMute.textContent = text;
        });
      }

      const mmTankCard = document.getElementById('mm-tank-preview-card');
      if (mmTankCard) {
        mmTankCard.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.showScreen('hangar');
          this.renderHangarUI();
        });
      }

      const btnHangarBack = document.getElementById('btn-hangar-back-menu');
      if (btnHangarBack) {
        btnHangarBack.addEventListener('click', () => {
          this.selectMainMenuTab('play');
        });
      }

      const btnClosePlayModes = document.getElementById('btn-close-play-modes');
      if (btnClosePlayModes) {
        btnClosePlayModes.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          document.getElementById('modal-play-modes').classList.remove('active');
        });
      }

      // 1. Campaign Sector Cycler & Deployment
      const campSectors = (window.BTW.Data && window.BTW.Data.CAMPAIGN_WORLDS) || [
        { id: 'city', name: 'WORLD 1: CITY SECTOR', sub: 'Missions 1–6 • Urban Assault' },
        { id: 'ice', name: 'WORLD 2: ICE SECTOR', sub: 'Missions 7–12 • Subzero Combat' },
        { id: 'desert', name: 'WORLD 3: DESERT DUNES', sub: 'Missions 13–18 • Dune Bastion' },
        { id: 'volcano', name: 'WORLD 4: VOLCANO CORE', sub: 'Missions 19–24 • Magma Foundry' },
        { id: 'cyber', name: 'WORLD 5: CYBER MATRIX', sub: 'Missions 25–30 • Apex Citadel' }
      ];
      this.selectedCampaignSectorIdx = 0;
      const updateCampUI = () => {
        const sec = campSectors[this.selectedCampaignSectorIdx];
        const nameEl = document.getElementById('campaign-cycle-name');
        const subEl = document.getElementById('campaign-cycle-sub');
        if (nameEl) nameEl.textContent = sec.name;
        if (subEl) subEl.textContent = sec.sub;
        this.selectedWorldTab = sec.id;
      };
      updateCampUI();

      const btnCampPrev = document.getElementById('btn-campaign-prev');
      if (btnCampPrev) {
        btnCampPrev.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedCampaignSectorIdx = (this.selectedCampaignSectorIdx - 1 + campSectors.length) % campSectors.length;
          updateCampUI();
        });
      }
      const btnCampNext = document.getElementById('btn-campaign-next');
      if (btnCampNext) {
        btnCampNext.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedCampaignSectorIdx = (this.selectedCampaignSectorIdx + 1) % campSectors.length;
          updateCampUI();
        });
      }
      const campCycleBox = document.getElementById('campaign-cycle-box');
      if (campCycleBox) {
        campCycleBox.addEventListener('click', (e) => {
          if (e.target && e.target.closest('#btn-deploy-campaign')) return;
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedCampaignSectorIdx = (this.selectedCampaignSectorIdx + 1) % campSectors.length;
          updateCampUI();
        });
      }

      const openCampaignAction = () => {
        window.BTW.Audio.uiClick();
        document.getElementById('modal-play-modes').classList.remove('active');
        const sec = campSectors[this.selectedCampaignSectorIdx];
        this.selectedWorldTab = sec.id;
        this.showScreen('levels');
        this.renderLevelsUI();
      };

      const cardCampaign = document.getElementById('mode-card-campaign');
      if (cardCampaign) {
        cardCampaign.addEventListener('click', (e) => {
          if (e.target && (e.target.closest('#campaign-cycle-box') || e.target.closest('#btn-deploy-campaign'))) return;
          openCampaignAction();
        });
      }
      const btnDeployCamp = document.getElementById('btn-deploy-campaign');
      if (btnDeployCamp) {
        btnDeployCamp.addEventListener('click', (e) => {
          e.stopPropagation();
          openCampaignAction();
        });
      }

      // 2. Survival Map Cycler & Deployment
      const survMaps = [
        {
          id: 'survival_arena',
          name: 'SURVIVAL ARENA',
          sub: 'City Sector • Standard Arena',
          biome: 'city',
          map: window.BTW.Data.SURVIVAL_MAP,
          enemySpawns: window.BTW.Data.SURVIVAL_ENEMY_SPAWNS
        },
        {
          id: 'glacier_wasteland',
          name: 'GLACIER WASTELAND',
          sub: 'Ice Sector • Frozen Battlefield',
          biome: 'ice',
          map: window.BTW.Data.SURVIVAL_MAP,
          enemySpawns: window.BTW.Data.SURVIVAL_ENEMY_SPAWNS
        },
        {
          id: 'colossal_warzone',
          name: 'COLOSSAL WARZONE',
          sub: '10x Megamap • Multi-Sector',
          biome: 'city',
          map: window.BTW.Data.COLOSSAL_MAP,
          enemySpawns: [[84.5, 27.5], [82.5, 25.5], [82.5, 29.5], [86.5, 27.5]]
        },
        {
          id: 'grand_plains',
          name: 'GRAND PLAINS',
          sub: 'Open Terrain • Long Range Warfare',
          biome: 'city',
          map: (window.BTW.Data.MP_MAPS.find(m => m.id === 'grand_plains') || {}).map || window.BTW.Data.SURVIVAL_MAP,
          enemySpawns: (window.BTW.Data.MP_MAPS.find(m => m.id === 'grand_plains') || {}).enemySpawns
        },
        {
          id: 'fortress_outpost',
          name: 'FORTRESS OUTPOST',
          sub: 'Heavy Bunkers • Defensive Chokepoints',
          biome: 'city',
          map: (window.BTW.Data.MP_MAPS.find(m => m.id === 'fortress') || {}).map || window.BTW.Data.SURVIVAL_MAP,
          enemySpawns: (window.BTW.Data.MP_MAPS.find(m => m.id === 'fortress') || {}).enemySpawns
        },
        {
          id: 'shadow_labyrinth',
          name: 'SHADOW LABYRINTH',
          sub: '31x21 Maze • Blind Corners & Breachable Walls',
          biome: 'city',
          map: (window.BTW.Data.MP_MAPS.find(m => m.id === 'shadow_labyrinth') || {}).map || window.BTW.Data.SURVIVAL_MAP,
          enemySpawns: (window.BTW.Data.MP_MAPS.find(m => m.id === 'shadow_labyrinth') || {}).enemySpawns
        },
        {
          id: 'iron_catacombs',
          name: 'IRON CATACOMBS',
          sub: '31x21 Tight Maze • High Enclosure',
          biome: 'city',
          map: (window.BTW.Data.MP_MAPS.find(m => m.id === 'iron_catacombs') || {}).map || window.BTW.Data.SURVIVAL_MAP,
          enemySpawns: (window.BTW.Data.MP_MAPS.find(m => m.id === 'iron_catacombs') || {}).enemySpawns
        },
        {
          id: 'shattered_vault',
          name: 'SHATTERED VAULT',
          sub: '31x21 Medium Maze • Frozen Corridors',
          biome: 'ice',
          map: (window.BTW.Data.MP_MAPS.find(m => m.id === 'shattered_vault') || {}).map || window.BTW.Data.SURVIVAL_MAP,
          enemySpawns: (window.BTW.Data.MP_MAPS.find(m => m.id === 'shattered_vault') || {}).enemySpawns
        },
        {
          id: 'pillar_courtyard',
          name: 'PILLAR COURTYARD',
          sub: '31x21 Semi-Open Maze • Staggered Cover',
          biome: 'city',
          map: (window.BTW.Data.MP_MAPS.find(m => m.id === 'pillar_courtyard') || {}).map || window.BTW.Data.SURVIVAL_MAP,
          enemySpawns: (window.BTW.Data.MP_MAPS.find(m => m.id === 'pillar_courtyard') || {}).enemySpawns
        }
      ];
      this.survivalMapsList = survMaps;
      this.selectedSurvivalMapIdx = 0;
      const updateSurvUI = () => {
        const sm = survMaps[this.selectedSurvivalMapIdx];
        const nameEl = document.getElementById('survival-cycle-name');
        const subEl = document.getElementById('survival-cycle-sub');
        const btnDeploy = document.getElementById('btn-deploy-survival');
        if (nameEl) nameEl.textContent = sm.name;
        if (subEl) subEl.textContent = sm.sub;
        if (btnDeploy) {
          btnDeploy.textContent = 'START SURVIVAL ➔';
          btnDeploy.className = 'btn btn-blue mode-deploy-btn';
        }
      };
      updateSurvUI();

      const btnSurvPrev = document.getElementById('btn-survival-prev');
      if (btnSurvPrev) {
        btnSurvPrev.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedSurvivalMapIdx = (this.selectedSurvivalMapIdx - 1 + survMaps.length) % survMaps.length;
          this.pendingSurvivalMapDef = survMaps[this.selectedSurvivalMapIdx];
          updateSurvUI();
        });
      }
      const btnSurvNext = document.getElementById('btn-survival-next');
      if (btnSurvNext) {
        btnSurvNext.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedSurvivalMapIdx = (this.selectedSurvivalMapIdx + 1) % survMaps.length;
          this.pendingSurvivalMapDef = survMaps[this.selectedSurvivalMapIdx];
          updateSurvUI();
        });
      }
      const survCycleBox = document.getElementById('survival-cycle-box');
      if (survCycleBox) {
        survCycleBox.addEventListener('click', (e) => {
          if (e.target && (e.target.closest('#btn-survival-prev') || e.target.closest('#btn-survival-next'))) return;
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedSurvivalMapIdx = (this.selectedSurvivalMapIdx + 1) % survMaps.length;
          this.pendingSurvivalMapDef = survMaps[this.selectedSurvivalMapIdx];
          updateSurvUI();
        });
      }

      const openSurvivalChoiceAction = () => {
        window.BTW.Audio.uiClick();
        const sm = survMaps[this.selectedSurvivalMapIdx];
        this.pendingSurvivalMapDef = sm;
        updateSurvUI();
        document.getElementById('modal-play-modes').classList.remove('active');
        const survModal = document.getElementById('modal-survival-select');
        if (survModal) survModal.classList.add('active');
      };

      const cardSurvival = document.getElementById('mode-card-survival');
      if (cardSurvival) {
        cardSurvival.addEventListener('click', (e) => {
          if (e.target && (
            e.target.closest('#survival-cycle-box') ||
            e.target.closest('#territory-feature-box') ||
            e.target.closest('#btn-deploy-survival') ||
            e.target.closest('#btn-deploy-survival-coop') ||
            e.target.closest('#btn-deploy-territory-solo') ||
            e.target.closest('#btn-deploy-territory-coop')
          )) return;
          openSurvivalChoiceAction();
        });
      }
      const btnDeploySurv = document.getElementById('btn-deploy-survival');
      if (btnDeploySurv) {
        btnDeploySurv.addEventListener('click', (e) => {
          e.stopPropagation();
          openSurvivalChoiceAction();
        });
      }

      const btnSurvMapSelect = document.getElementById('btn-survival-map-select');
      if (btnSurvMapSelect) {
        btnSurvMapSelect.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          document.getElementById('modal-map-select').classList.add('active');
          this.renderMapSelectModal('survival');
        });
      }

      this.survivalFogEnabled = false;
      const btnSurvModeReg = document.getElementById('btn-survival-mode-regular');
      const btnSurvModeFog = document.getElementById('btn-survival-mode-fog');
      const syncSurvFogSwitch = () => {
        if (btnSurvModeReg) btnSurvModeReg.classList.toggle('active', !this.survivalFogEnabled);
        if (btnSurvModeFog) btnSurvModeFog.classList.toggle('active', !!this.survivalFogEnabled);
        const choiceGrid = document.getElementById('survival-choice-grid');
        if (choiceGrid) choiceGrid.classList.toggle('is-fog', !!this.survivalFogEnabled);
      };
      if (btnSurvModeReg) {
        btnSurvModeReg.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const btnSurvMapSelect = document.getElementById('btn-survival-map-select');
      if (btnSurvMapSelect) {
        btnSurvMapSelect.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          document.getElementById('modal-map-select').classList.add('active');
          this.renderMapSelectModal('survival');
        });
      }

      this.survivalFogEnabled = false;
          syncSurvFogSwitch();
        });
      }
      if (btnSurvModeFog) {
        btnSurvModeFog.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.survivalFogEnabled = true;
          syncSurvFogSwitch();
        });
      }
      syncSurvFogSwitch();

      const btnSurvClassic = document.getElementById('btn-survival-classic');
      if (btnSurvClassic) {
        btnSurvClassic.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const survModal = document.getElementById('modal-survival-select');
          if (survModal) survModal.classList.remove('active');
          const sm = this.pendingSurvivalMapDef || survMaps[this.selectedSurvivalMapIdx];
          this.startSurvival(sm, false, !!this.survivalFogEnabled);
        });
      }

      const btnSurvDraft = document.getElementById('btn-survival-draft');
      if (btnSurvDraft) {
        btnSurvDraft.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const survModal = document.getElementById('modal-survival-select');
          if (survModal) survModal.classList.remove('active');
          const sm = this.pendingSurvivalMapDef || survMaps[this.selectedSurvivalMapIdx];
          this.startSurvival(sm, true, !!this.survivalFogEnabled);
        });
      }

      const btnSurvTrials = document.getElementById('btn-survival-trials');
      if (btnSurvTrials) {
        btnSurvTrials.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const survModal = document.getElementById('modal-survival-select');
          if (survModal) survModal.classList.remove('active');
          this.openSurvivalTrialsModal();
        });
      }

      const btnSurvTrialsBack = document.getElementById('btn-survival-trials-back');
      if (btnSurvTrialsBack) {
        btnSurvTrialsBack.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const tModal = document.getElementById('modal-survival-trials');
          if (tModal) tModal.classList.remove('active');
          const survModal = document.getElementById('modal-survival-select');
          if (survModal) survModal.classList.add('active');
        });
      }

      const btnSurvBack = document.getElementById('btn-survival-select-back');
      if (btnSurvBack) {
        btnSurvBack.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const survModal = document.getElementById('modal-survival-select');
          if (survModal) survModal.classList.remove('active');
          document.getElementById('modal-play-modes').classList.add('active');
          this.updatePlayModesUI();
        });
      }

      // Territory War Mode Cycler & Card Deployment
      const territoryModes = [
        { id: 'solo', name: 'SOLO WAR' },
        { id: 'coop', name: 'CO-OP SQUAD' }
      ];
      this.selectedTerritoryModeIdx = 0;
      const updateTerritoryUI = () => {
        const tm = territoryModes[this.selectedTerritoryModeIdx];
        const nameEl = document.getElementById('territory-cycle-name');
        if (nameEl) nameEl.textContent = tm.name;
      };
      updateTerritoryUI();

      const btnTerrPrev = document.getElementById('btn-territory-prev');
      if (btnTerrPrev) {
        btnTerrPrev.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedTerritoryModeIdx = (this.selectedTerritoryModeIdx - 1 + territoryModes.length) % territoryModes.length;
          updateTerritoryUI();
        });
      }
      const btnTerrNext = document.getElementById('btn-territory-next');
      if (btnTerrNext) {
        btnTerrNext.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedTerritoryModeIdx = (this.selectedTerritoryModeIdx + 1) % territoryModes.length;
          updateTerritoryUI();
        });
      }
      const terrCycleBox = document.getElementById('territory-cycle-box');
      if (terrCycleBox) {
        terrCycleBox.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedTerritoryModeIdx = (this.selectedTerritoryModeIdx + 1) % territoryModes.length;
          updateTerritoryUI();
        });
      }

      const cardTerritory = document.getElementById('mode-card-territory');
      if (cardTerritory) {
        cardTerritory.addEventListener('click', (e) => {
          if (e.target && e.target.closest('#territory-cycle-box')) return;
          window.BTW.Audio.uiClick();
          document.getElementById('modal-play-modes').classList.remove('active');
          this.openTerritorySetupModal();
        });
      }

      this.initTerritorySetupModal();



      const btnDeploySurvCoop = document.getElementById('btn-deploy-survival-coop');
      if (btnDeploySurvCoop) {
        btnDeploySurvCoop.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          document.getElementById('modal-play-modes').classList.remove('active');
          if (this.net && this.net.inParty) {
            this.currentCoopMapId = 'territory_war';
            if (this.net) {
              this.net.selectedMapId = 'territory_war';
              if (this.net.isHost) {
                this.net.selectedMode = 'coop';
                this.net.broadcastMyPartyUpdate();
              }
            }
            this.showScreen('party');
            this.renderPartyLobby();
          } else {
            this.selectedMpMode = 'coop';
            this.currentCoopMapId = 'territory_war';
            if (this.net) this.net.selectedMapId = 'territory_war';
            this.showScreen('duel');
            this.renderMpLobby();
          }
        });
      }



      // 3. Duel Deployment
      const openDuelAction = () => {
        window.BTW.Audio.uiClick();
        document.getElementById('modal-play-modes').classList.remove('active');
        this.selectedMpMode = 'duel';
        this.showScreen('duel');
        this.renderMpLobby();
      };
      const cardDuel = document.getElementById('mode-card-duel');
      if (cardDuel) {
        cardDuel.addEventListener('click', openDuelAction);
      }
      const btnDeployDuel = document.getElementById('btn-deploy-duel');
      if (btnDeployDuel) {
        btnDeployDuel.addEventListener('click', (e) => {
          e.stopPropagation();
          openDuelAction();
        });
      }

      // 4. Co-Op Deployment (Leads to squad if in one, or matchmaking/host setup)
      const openCoopAction = () => {
        window.BTW.Audio.uiClick();
        document.getElementById('modal-play-modes').classList.remove('active');
        if (this.net && this.net.inParty) {
          this.showScreen('party');
          this.renderPartyLobby();
        } else {
          this.selectedMpMode = 'coop';
          this.showScreen('duel');
          this.renderMpLobby();
        }
      };
      const cardCoop = document.getElementById('mode-card-coop');
      if (cardCoop) {
        cardCoop.addEventListener('click', openCoopAction);
      }
      const btnDeployCoop = document.getElementById('btn-deploy-coop');
      if (btnDeployCoop) {
        btnDeployCoop.addEventListener('click', (e) => {
          e.stopPropagation();
          openCoopAction();
        });
      }

      // Team Command Doctrines & Upgrades Modal bindings
      const btnHudUpgrades = document.getElementById('btn-hud-team-upgrades');
      const badgeHudUpgrades = document.getElementById('hud-team-points-badge');
      if (btnHudUpgrades) {
        btnHudUpgrades.addEventListener('click', (e) => {
          e.stopPropagation();
          this.toggleTeamUpgradesModal();
        });
      }
      if (badgeHudUpgrades) {
        badgeHudUpgrades.addEventListener('click', (e) => {
          if (e.target && e.target.closest('#btn-hud-team-upgrades')) return;
          this.toggleTeamUpgradesModal();
        });
      }

      const btnCloseUpgrades = document.getElementById('btn-close-team-upgrades');
      if (btnCloseUpgrades) {
        btnCloseUpgrades.addEventListener('click', () => {
          this.closeTeamUpgradesModal();
        });
      }
      const btnResumeUpgrades = document.getElementById('btn-resume-from-team-upgrades');
      if (btnResumeUpgrades) {
        btnResumeUpgrades.addEventListener('click', () => {
          this.closeTeamUpgradesModal();
        });
      }

      // Tank Page (Armory & Upgrades) bindings
      const tpBtnMissions = document.getElementById('tp-btn-missions');
      if (tpBtnMissions) {
        tpBtnMissions.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.openMissionsModal();
        });
      }

      const tpPillCoins = document.getElementById('tp-pill-coins');
      if (tpPillCoins) {
        tpPillCoins.addEventListener('click', () => openSettings());
      }

      // Hangar buttons
      document.getElementById('btn-buy-tank').addEventListener('click', () => this.buyPreviewTank());
      const btnOpenTT = document.getElementById('btn-open-tech-tree');
      if (btnOpenTT) {
        btnOpenTT.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.openTechTreeModal();
        });
      }
      const btnCloseTT = document.getElementById('btn-close-tech-tree');
      if (btnCloseTT) {
        btnCloseTT.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.closeTechTreeModal();
        });
      }
      const modalTT = document.getElementById('modal-tech-tree');
      if (modalTT) {
        modalTT.addEventListener('click', (e) => {
          if (e.target === modalTT) {
            window.BTW.Audio.uiClick();
            this.closeTechTreeModal();
          }
        });
      }
      document.querySelectorAll('#tt-sub-tabs .tt-sub-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.selectedTechTreeSub = tab.getAttribute('data-sub') || 'gun';
          this.selectedTechTreeNodeId = null;
          this._ttUserPanned = false;
          this.renderTechTreeModal();
        });
      });
      const btnTTResetView = document.getElementById('btn-tt-reset-view');
      if (btnTTResetView) {
        btnTTResetView.addEventListener('pointerdown', (e) => e.stopPropagation());
        btnTTResetView.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.resetTechTreeView();
        });
      }
      const ttViewport = document.getElementById('tt-tree-viewport');
      if (ttViewport && !this._ttPanZoomBound) {
        this._ttPanZoomBound = true;
        this.ttZoom = 1;
        this.ttPanX = 0;
        this.ttPanY = 0;
        ttViewport.addEventListener('wheel', (e) => {
          if (e.target && e.target.closest && e.target.closest('#tt-inspector-panel')) return;
          e.preventDefault();
          const prevZoom = this.ttZoom || 1;
          const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
          const nextZoom = Math.max(0.55, Math.min(2.8, prevZoom * factor));
          if (Math.abs(nextZoom - prevZoom) < 1e-4) return;
          const rect = ttViewport.getBoundingClientRect();
          const cx = e.clientX - (rect.left + rect.width / 2);
          const cy = e.clientY - (rect.top + rect.height / 2);
          const ratio = nextZoom / prevZoom;
          this.ttPanX = cx - (cx - (this.ttPanX || 0)) * ratio;
          this.ttPanY = cy - (cy - (this.ttPanY || 0)) * ratio;
          this.ttZoom = nextZoom;
          this._ttUserPanned = true;
          const fitBoxEl = document.getElementById('tt-tree-fit-box');
          if (fitBoxEl) fitBoxEl.classList.add('no-transition');
          this.applyTechTreeTransform();
        }, { passive: false });

        let dragging = false;
        let moved = false;
        let startX = 0;
        let startY = 0;
        let basePanX = 0;
        let basePanY = 0;
        ttViewport.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          if (e.target && e.target.closest && (e.target.closest('#tt-inspector-panel') || e.target.closest('#btn-tt-reset-view'))) return;
          dragging = true;
          moved = false;
          startX = e.clientX;
          startY = e.clientY;
          basePanX = this.ttPanX || 0;
          basePanY = this.ttPanY || 0;
          ttViewport.classList.add('is-panning');
        });
        window.addEventListener('pointermove', (e) => {
          if (!dragging) return;
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;
          if (!moved && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
            moved = true;
          }
          if (moved) {
            this.ttPanX = basePanX + dx;
            this.ttPanY = basePanY + dy;
            this._ttUserPanned = true;
            this.applyTechTreeTransform();
          }
        });
        window.addEventListener('pointerup', () => {
          if (!dragging) return;
          dragging = false;
          ttViewport.classList.remove('is-panning');
          if (moved) {
            this._ttJustDragged = true;
            setTimeout(() => { this._ttJustDragged = false; }, 50);
          }
        });
      }
      if (!this._ttResizeBound) {
        this._ttResizeBound = true;
        window.addEventListener('resize', () => {
          const m = document.getElementById('modal-tech-tree');
          if (m && m.classList.contains('active')) this.renderTechTreeModal();
        });
      }
      document.getElementById('btn-open-campaign').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.showScreen('levels');
        this.renderLevelsUI();
      });
      document.getElementById('btn-start-survival').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.startSurvival();
      });
      this.selectedMpMode = 'duel'; // 'duel' or 'coop'

      document.getElementById('btn-open-duel').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.selectedMpMode = 'duel';
        this.showScreen('duel');
        this.renderMpLobby();
      });

      document.getElementById('btn-open-coop').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        if (this.net && this.net.inParty) {
          this.showScreen('party');
          this.renderPartyLobby();
        } else {
          this.selectedMpMode = 'coop';
          this.showScreen('duel');
          this.renderMpLobby();
        }
      });

      const btnSim = document.getElementById('btn-open-simulator');
      if (btnSim) {
        btnSim.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          if (!this.simulator) this.simulator = new window.BTW.BattleSimulator(this);
          this.simulator.open();
        });
      }

      const tabMpDuel = document.getElementById('tab-mp-duel');
      if (tabMpDuel) {
        tabMpDuel.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.selectedMpMode = 'duel';
          this.renderMpLobby();
        });
      }

      const tabMpCoop = document.getElementById('tab-mp-coop');
      if (tabMpCoop) {
        tabMpCoop.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          if (this.net && this.net.inParty) {
            this.showScreen('party');
            this.renderPartyLobby();
          } else {
            this.selectedMpMode = 'coop';
            this.renderMpLobby();
          }
        });
      }

      // Multiplayer Lobby buttons
      document.getElementById('btn-duel-back').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.stopLobbyBrowserPolling();
        if (this.net && !this.net.inParty) this.net.cleanup();
        this.selectMainMenuTab('play', false);
      });

      const btnCardCreate = document.getElementById('btn-card-create-room');
      const btnCardJoin = document.getElementById('btn-card-join-lobby');
      const btnCreateBack = document.getElementById('btn-mp-create-back');
      const btnJoinBack = document.getElementById('btn-mp-join-back');
      if (btnCardCreate) {
        btnCardCreate.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.setMpLobbyView('create');
        });
      }
      if (btnCardJoin) {
        btnCardJoin.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.setMpLobbyView('join');
          this.refreshLobbyBrowser();
        });
      }
      if (btnCreateBack) {
        btnCreateBack.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.setMpLobbyView('cards');
        });
      }
      if (btnJoinBack) {
        btnJoinBack.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.setMpLobbyView('cards');
        });
      }

      document.getElementById('btn-host-room').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        const hostBtn = document.getElementById('btn-host-room');
        const lobbyNameEl = document.getElementById('input-lobby-name');
        const lobbyName = lobbyNameEl ? lobbyNameEl.value.trim() : '';
        hostBtn.disabled = true;
        hostBtn.textContent = 'CREATING ROOM...';

        this.net.hostSquad(
          this.selectedMpMode,
          (code) => {
            hostBtn.disabled = false;
            hostBtn.textContent = 'CREATE ROOM';
            this.stopLobbyBrowserPolling();
            this.showScreen('party');
            this.renderPartyLobby();
          },
          (err) => {
            hostBtn.disabled = false;
            hostBtn.textContent = 'CREATE ROOM';
            alert('Could not create room: ' + (err.message || err));
          },
          lobbyName
        );
      });

      const btnRefreshLobbies = document.getElementById('btn-refresh-lobbies');
      if (btnRefreshLobbies) {
        btnRefreshLobbies.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.refreshLobbyBrowser();
        });
      }

      this.joinRoomByCode = (rawCode) => {
        const code = (rawCode || '').trim();
        const statusEl = document.getElementById('duel-status-join');
        if (!code || code.length < 4) {
          if (statusEl) {
            statusEl.style.display = 'block';
            statusEl.textContent = 'Invalid lobby code!';
          }
          return;
        }
        if (statusEl) {
          statusEl.style.display = 'block';
          statusEl.textContent = 'Connecting to lobby...';
        }

        this.net.joinSquad(
          code,
          () => {
            if (statusEl) {
              statusEl.textContent = '';
              statusEl.style.display = 'none';
            }
            this.stopLobbyBrowserPolling();
            this.showScreen('party');
            this.renderPartyLobby();
          },
          (err) => {
            if (statusEl) {
              statusEl.style.display = 'block';
              statusEl.textContent = 'Connection failed: ' + (err.message || err);
            }
          }
        );
      };

      const btnToggleCodeJoin = document.getElementById('btn-toggle-code-join');
      if (btnToggleCodeJoin) {
        btnToggleCodeJoin.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const row = document.getElementById('code-join-row');
          if (!row) return;
          const nextShow = row.style.display === 'none' || !row.style.display;
          row.style.display = nextShow ? 'flex' : 'none';
          if (nextShow) {
            const inp = document.getElementById('input-join-code');
            if (inp) inp.focus();
          }
        });
      }

      const btnJoinRoom = document.getElementById('btn-join-room');
      if (btnJoinRoom) {
        btnJoinRoom.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const input = document.getElementById('input-join-code');
          this.joinRoomByCode(input ? input.value : '');
        });
      }

      // Squad Battle Lobby buttons
      document.getElementById('btn-party-hangar').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.showScreen('hangar');
        this.renderHangarUI();
      });

      document.getElementById('btn-party-leave').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        if (this.net) this.net.cleanup();
        this.selectMainMenuTab('play', false);
      });

      const btnCopyCode = document.getElementById('btn-copy-code');
      if (btnCopyCode) {
        btnCopyCode.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          if (this.net && this.net.myRoomCode) {
            const code = this.net.myRoomCode;
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(code).then(() => {
                btnCopyCode.textContent = 'COPIED!';
                setTimeout(() => { btnCopyCode.textContent = `CODE: ${code}`; }, 1500);
              }).catch(() => {
                prompt('Squad Room Code:', code);
              });
            } else {
              prompt('Squad Room Code:', code);
            }
          }
        });
      }

      const selPartyMode = document.getElementById('sel-party-mode');
      if (selPartyMode) {
        selPartyMode.addEventListener('change', (e) => {
          if (!this.net || !this.net.isHost) return;
          window.BTW.Audio.uiClick();
          const nextMode = e.target.value || 'coop';
          const curMap = this.net.selectedMapId || 'fortress';
          let nextMap = null;
          if (nextMode === 'coop_territory') {
            nextMap = 'territory_war';
          } else if (nextMode === 'coop_campaign') {
            if (!String(curMap).startsWith('camp_')) nextMap = 'camp_1';
          } else if (String(curMap).startsWith('camp_') || curMap === 'territory_war') {
            nextMap = 'fortress';
          }
          this.net.updatePartySettings(nextMode, nextMap);
          this.renderPartyLobby();
        });
      }

      const openMissionsBtn = document.getElementById('btn-open-missions');
      if (openMissionsBtn) {
        openMissionsBtn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.openMissionsModal();
        });
      }

      const closeMissionsBtn = document.getElementById('btn-close-missions');
      if (closeMissionsBtn) {
        closeMissionsBtn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.closeMissionsModal();
        });
      }

      const tabStandard = document.getElementById('btn-tab-standard');
      const tabCampaign = document.getElementById('btn-tab-campaign');
      const tabAi = document.getElementById('btn-tab-ai');
      const tabPremium = document.getElementById('btn-tab-premium');
      if (tabStandard) {
        tabStandard.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.selectedRosterCategory = 'standard';
          this.renderHangarUI();
        });
      }
      if (tabCampaign) {
        tabCampaign.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.selectedRosterCategory = 'campaign';
          this.renderHangarUI();
        });
      }
      if (tabAi) {
        tabAi.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.selectedRosterCategory = 'ai';
          this.renderHangarUI();
        });
      }
      if (tabPremium) {
        tabPremium.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.selectedRosterCategory = 'premium';
          this.renderHangarUI();
        });
      }

      const openLbBtn = document.getElementById('btn-open-leaderboard');
      if (openLbBtn) {
        openLbBtn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const targetMap = this.currentCoopMapId || (this.net && this.net.selectedMapId) || 'fortress';
          this.openLeaderboard(targetMap);
        });
      }

      const partyMapRecordBtn = document.getElementById('btn-party-map-record');
      if (partyMapRecordBtn) {
        partyMapRecordBtn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const targetMap = (this.net && this.net.selectedMapId) || 'fortress';
          this.openLeaderboard(targetMap);
        });
      }

      const closeLbBtn = document.getElementById('btn-close-leaderboard');
      if (closeLbBtn) {
        closeLbBtn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.closeLeaderboard();
        });
      }

      const resultLbBtn = document.getElementById('btn-result-leaderboard');
      if (resultLbBtn) {
        resultLbBtn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          const targetMap = this.currentCoopMapId || (this.net && this.net.selectedMapId) || 'fortress';
          this.openLeaderboard(targetMap);
        });
      }

      document.getElementById('btn-open-map-select').addEventListener('click', () => {
        if (!this.net || !this.net.isHost) return;
        window.BTW.Audio.uiClick();
        document.getElementById('modal-map-select').classList.add('active');
        this.renderMapSelectModal();
      });

      document.getElementById('btn-close-map-select').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        document.getElementById('modal-map-select').classList.remove('active');
      });

      document.getElementById('btn-party-ready').addEventListener('click', () => {
        if (!this.net) return;
        window.BTW.Audio.uiClick();
        if (typeof this.net.setReady === 'function') {
          this.net.setReady(!this.net.isReady);
        } else {
          this.net.isReady = !this.net.isReady;
          if (typeof this.net.broadcastMyPartyUpdate === 'function') this.net.broadcastMyPartyUpdate();
        }
        this.renderPartyLobby();
      });

      document.getElementById('btn-party-launch').addEventListener('click', () => {
        if (!this.net || !this.net.isHost) return;
        window.BTW.Audio.uiClick();
        if (typeof this.net.launchParty === 'function') {
          this.net.launchParty();
        } else if (typeof this.net.launchBattle === 'function') {
          this.net.launchBattle();
        }
      });

      // Top-bar Ribbon buttons (visible in Hangar while in party)
      document.getElementById('btn-ribbon-lobby').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.showScreen('party');
        this.renderPartyLobby();
      });

      document.getElementById('btn-ribbon-ready').addEventListener('click', () => {
        if (!this.net) return;
        window.BTW.Audio.uiClick();
        if (typeof this.net.setReady === 'function') {
          this.net.setReady(!this.net.isReady);
        } else {
          this.net.isReady = !this.net.isReady;
          if (typeof this.net.broadcastMyPartyUpdate === 'function') this.net.broadcastMyPartyUpdate();
        }
        this.renderPartyRibbon();
      });

      // Level Select world arrow navigation
      const getWorldList = () => (window.BTW.Data && window.BTW.Data.CAMPAIGN_WORLDS) || [];
      const btnWorldPrev = document.getElementById('btn-world-prev');
      if (btnWorldPrev) {
        btnWorldPrev.addEventListener('click', () => {
          if (this.activeCampaignTab === 2) {
            const c2Worlds = (window.BTW.Data && window.BTW.Data.CAMPAIGN_2_WORLDS) || [];
            const idx = c2Worlds.findIndex((w) => w.id === this.selectedCampaign2World);
            if (idx > 0) {
              window.BTW.Audio.uiClick();
              this.selectedCampaign2World = c2Worlds[idx - 1].id;
              this.renderLevelsUI();
            }
            return;
          }
          const worlds = getWorldList();
          const idx = worlds.findIndex((w) => w.id === this.selectedWorldTab);
          if (idx > 0) {
            window.BTW.Audio.uiClick();
            this.selectedWorldTab = worlds[idx - 1].id;
            this.renderLevelsUI();
          }
        });
      }
      const btnWorldNext = document.getElementById('btn-world-next');
      if (btnWorldNext) {
        btnWorldNext.addEventListener('click', () => {
          if (this.activeCampaignTab === 2) {
            const c2Worlds = (window.BTW.Data && window.BTW.Data.CAMPAIGN_2_WORLDS) || [];
            const idx = c2Worlds.findIndex((w) => w.id === this.selectedCampaign2World);
            if (idx >= 0 && idx < c2Worlds.length - 1) {
              window.BTW.Audio.uiClick();
              this.selectedCampaign2World = c2Worlds[idx + 1].id;
              this.renderLevelsUI();
            }
            return;
          }
          const worlds = getWorldList();
          const idx = worlds.findIndex((w) => w.id === this.selectedWorldTab);
          if (idx >= 0 && idx < worlds.length - 1) {
            window.BTW.Audio.uiClick();
            this.selectedWorldTab = worlds[idx + 1].id;
            this.renderLevelsUI();
          }
        });
      }
      document.getElementById('btn-back-hangar').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.selectMainMenuTab('play', false);
      });

      const btnOpenTankLog = document.getElementById('btn-open-tank-log');
      if (btnOpenTankLog) {
        btnOpenTankLog.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.showScreen('tank-log');
          this.renderTankLogUI(this.tankLogFilter || 'all');
        });
      }
      const btnCloseTankLog = document.getElementById('btn-close-tank-log');
      if (btnCloseTankLog) {
        btnCloseTankLog.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.showScreen('levels');
          this.renderLevelsUI();
        });
      }
      document.querySelectorAll('.tank-log-filters button[data-log-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.tankLogFilter = btn.getAttribute('data-log-filter') || 'all';
          this.renderTankLogUI(this.tankLogFilter);
        });
      });

      // HUD buttons
      document.getElementById('btn-skill-mine').addEventListener('click', () => {
        this.useSupply('mine');
        this.blurFocusedControl();
      });
      document.getElementById('btn-skill-shield').addEventListener('click', () => {
        this.useSupply('shield');
        this.blurFocusedControl();
      });
      document.getElementById('btn-skill-repair').addEventListener('click', () => {
        this.useSupply('repair');
        this.blurFocusedControl();
      });
      document.getElementById('btn-pause').addEventListener('click', () => {
        this.pauseGame();
        this.blurFocusedControl();
      });
      const touchToggleBtn = document.getElementById('btn-toggle-touch');
      if (touchToggleBtn) {
        touchToggleBtn.addEventListener('click', () => {
          this.touchEnabled = !this.touchEnabled;
          const touchContainer = document.getElementById('touch-controls');
          if (touchContainer) touchContainer.classList.toggle('active', this.touchEnabled);
          touchToggleBtn.textContent = this.touchEnabled ? 'STICK: ON' : 'STICK: OFF';
          this.blurFocusedControl();
        });
      }

      const siegeBtn = document.getElementById('btn-skill-siege');
      if (siegeBtn) {
        siegeBtn.addEventListener('click', () => {
          if (this.state === 'playing' && this.sim && this.sim.player) {
            this.sim.toggleSiegeMode(this.sim.player);
            this.blurFocusedControl();
          }
        });
      }



      // Request landscape orientation lock on touch devices when supported
      const requestLandscape = () => {
        try {
          if (window.screen && window.screen.orientation && typeof window.screen.orientation.lock === 'function') {
            window.screen.orientation.lock('landscape').catch(() => {});
          }
        } catch (e) {}
      };
      window.addEventListener('touchstart', requestLandscape, { once: true, passive: true });
      window.addEventListener('click', requestLandscape, { once: true, passive: true });

      // Mobile Tap-to-Shoot Touch Controls
      this.shootTouchId = null;
      this.tapRipples = [];

      const isInteractiveTouch = (t) => {
        let el = null;
        try {
          el = (document.elementFromPoint && document.elementFromPoint(t.clientX, t.clientY)) || t.target;
        } catch (err) {
          el = t.target;
        }
        if (!el) return false;
        if (typeof el.closest === 'function') {
          return !!(
            el.closest('#stick-left') ||
            el.closest('#stick-right') ||
            el.closest('.interactive') ||
            el.closest('.skill-btn') ||
            el.closest('button') ||
            el.closest('.modal-backdrop.active') ||
            el.closest('.panel') ||
            el.closest('#top-bar')
          );
        }
        return false;
      };

      window.addEventListener('touchstart', (e) => {
        if (this.state !== 'playing') return;
        if (this.saveData && this.saveData.shootingMode === 'joystick') return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (isInteractiveTouch(t)) continue;

          this.touchEnabled = true;
          const touchContainer = document.getElementById('touch-controls');
          if (touchContainer) touchContainer.classList.add('active');

          this.shootTouchId = t.identifier;
          this.mouseX = t.clientX;
          this.mouseY = t.clientY;
          this.mouseMoved = true;
          this.mouseDown = true;
          this._firePressedLatch = true;

          this.spawnTapFeedback(t.clientX, t.clientY);
          if (e.cancelable) e.preventDefault();
          break;
        }
      }, { passive: false });

      window.addEventListener('touchmove', (e) => {
        if (this.state !== 'playing') return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.shootTouchId) {
            this.mouseX = t.clientX;
            this.mouseY = t.clientY;
            this.mouseMoved = true;
            this.mouseDown = true;
            if (e.cancelable) e.preventDefault();
            break;
          }
        }
      }, { passive: false });

      const handleTouchEnd = (e) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.shootTouchId) {
            this.shootTouchId = null;
            this.mouseDown = false;
            break;
          }
        }
      };

      window.addEventListener('touchend', handleTouchEnd, { passive: true });
      window.addEventListener('touchcancel', handleTouchEnd, { passive: true });

      this.setupVirtualStick('stick-left', 'nub-left', this.leftStick);
      if (document.getElementById('stick-right')) {
        this.setupVirtualStick('stick-right', 'nub-right', this.rightStick);
      }
      this.applyShootingMode();
      this.applySolidColorsMode();

      // Pause & Result Modals
      document.getElementById('btn-resume').addEventListener('click', () => this.resumeGame());
      document.getElementById('btn-restart-pause').addEventListener('click', () => {
        this.closeModals();
        if (this.net && this.net.inParty) {
          if (this.net.isHost && typeof this.net.endMatchToLobby === 'function') {
            this.net.endMatchToLobby();
          }
          this.showScreen('party');
          this.renderPartyLobby();
        } else {
          this.restartCurrentMatch();
        }
      });
      document.getElementById('btn-quit-pause').addEventListener('click', () => {
        this.closeModals();
        window.BTW.Audio.stopMusic();
        if (this.net && this.net.inParty) {
          if (this.net.isHost && typeof this.net.endMatchToLobby === 'function') {
            this.net.endMatchToLobby();
          }
          this.showScreen('party');
          this.renderPartyLobby();
        } else {
          this.selectMainMenuTab('play', true);
        }
      });

      document.getElementById('btn-next-level').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.closeModals();
        if (this.currentCampaign2Level) {
          const c2List = (window.BTW.Data && window.BTW.Data.CAMPAIGN_2_LEVELS) || [];
          const nextC2 = c2List.find((l) => (l.world || 'tactical') === (this.currentCampaign2Level.world || 'tactical') && l.num === this.currentCampaign2Level.num + 1);
          if (nextC2) {
            this.startCampaign2Level(nextC2.id);
            return;
          }
        } else if (this.currentLevel) {
          const next = window.BTW.Data.LEVELS.find((l) => l.id === this.currentLevel.id + 1);
          if (next) {
            this.startCampaignLevel(next.id);
            return;
          }
        }
        this.showScreen('levels');
        this.renderLevelsUI();
      });

      document.getElementById('btn-retry-level').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.closeModals();
        if (this.net && this.net.inParty) {
          this.showScreen('party');
          this.renderPartyLobby();
        } else {
          this.restartCurrentMatch();
        }
      });

      document.getElementById('btn-result-hangar').addEventListener('click', () => {
        window.BTW.Audio.uiClick();
        this.closeModals();
        if (this.net && this.net.inParty) {
          if (this.net.isHost && typeof this.net.endMatchToLobby === 'function') {
            this.net.endMatchToLobby();
          } else if (this.net.isHost && typeof this.net.broadcastToGuests === 'function') {
            this.net.broadcastToGuests({ type: 'party_return' });
          } else if (!this.net.isHost && typeof this.net.sendToHost === 'function') {
            this.net.sendToHost({ type: 'party_return' });
          }
          this.showScreen('party');
          this.renderPartyLobby();
        } else {
          this.selectMainMenuTab('play', false);
        }
      });

      this.initCustomCampaignSync();
    },

    async initCustomCampaignSync() {
      try {
        const resp = await fetch('/api/campaign-maps');
        if (resp.ok) {
          const data = await resp.json();
          if (data && Array.isArray(data.maps) && window.BTW && window.BTW.Data && window.BTW.Data.saveCustomCampaignMaps) {
            const localList = window.BTW.Data.loadCustomCampaignMaps ? window.BTW.Data.loadCustomCampaignMaps() : [];
            const byId = new Map();
            for (const m of localList) if (m && m.id) byId.set(m.id, m);
            for (const m of data.maps) if (m && m.id) byId.set(m.id, m);
            window.BTW.Data.saveCustomCampaignMaps(Array.from(byId.values()));
          }
        }
      } catch (e) {}

      try {
        const hashStr = window.location.hash || '';
        const hashPrefix = '#customMapData=';
        let hashMapRec = null;
        if (hashStr.startsWith(hashPrefix)) {
          const parsed = JSON.parse(decodeURIComponent(hashStr.slice(hashPrefix.length)));
          if (parsed && Array.isArray(parsed.map) && window.BTW && window.BTW.Data && window.BTW.Data.saveCustomCampaignMaps) {
            hashMapRec = parsed;
            const cur = window.BTW.Data.loadCustomCampaignMaps ? window.BTW.Data.loadCustomCampaignMaps() : [];
            const idx = cur.findIndex((m) => m && m.id === parsed.id);
            if (idx >= 0) cur[idx] = parsed;
            else cur.unshift(parsed);
            window.BTW.Data.saveCustomCampaignMaps(cur);
          }
        }
        const params = new URLSearchParams(window.location.search || '');
        const customId = params.get('playCustomMap');
        if (customId && window.BTW && window.BTW.Data && window.BTW.Data.loadCustomCampaignMaps) {
          const list = window.BTW.Data.loadCustomCampaignMaps();
          const found = hashMapRec || list.find((m) => m && m.id === customId) || list[0];
          if (found) {
            const lvlNum = Math.max(1, Math.min(210, parseInt(params.get('testLevel') || found.defaultLevelNum || '1', 10) || 1));
            this.startCustomCampaignMap(found, lvlNum);
          }
        }
      } catch (e) {}
    },

    applyShootingMode() {
      const isJoystick = !!(this.saveData && this.saveData.shootingMode === 'joystick');
      const stickRight = document.getElementById('stick-right');
      if (stickRight) {
        stickRight.style.display = isJoystick ? 'block' : 'none';
      }
      if (!isJoystick && this.rightStick) {
        this.rightStick.active = false;
        this.rightStick.id = null;
        this.rightStick.dx = 0;
        this.rightStick.dz = 0;
      }
      if (isJoystick) {
        this.shootTouchId = null;
        this.mouseDown = false;
      }
      const btn = document.getElementById('btn-settings-shoot-mode');
      if (btn) {
        btn.textContent = isJoystick ? 'SHOOTING: JOYSTICK' : 'SHOOTING: TAP';
        btn.className = isJoystick ? 'btn btn-gold btn-sm' : 'btn btn-blue btn-sm';
      }
    },

    applySolidColorsMode() {
      const enabled = !!(this.saveData && this.saveData.solidColors);
      if (window.BTW && window.BTW.Renderer3D) {
        window.BTW.Renderer3D.solidColors = enabled;
      }
      const btn = document.getElementById('btn-settings-solid-colors');
      if (btn) {
        btn.textContent = enabled ? 'SOLID COLORS: ON' : 'SOLID COLORS: OFF';
        btn.className = enabled ? 'btn btn-green btn-sm' : 'btn btn-blue btn-sm';
      }
    },

    setupVirtualStick(zoneId, nubId, stickObj) {
      const zone = document.getElementById(zoneId);
      const nub = document.getElementById(nubId);
      if (!zone || !nub) return;

      const updateFromPoint = (clientX, clientY) => {
        const rect = zone.getBoundingClientRect();
        const maxR = Math.max(26, (rect.width || 120) * 0.32);
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        nub.style.transform = `translate(${dx}px, ${dy}px)`;
        stickObj.dx = dx / maxR;
        stickObj.dz = dy / maxR;
      };

      const reset = () => {
        stickObj.active = false;
        stickObj.id = null;
        stickObj.dx = 0;
        stickObj.dz = 0;
        nub.style.transform = 'translate(0px, 0px)';
      };

      zone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        zone.setPointerCapture(e.pointerId);
        stickObj.active = true;
        stickObj.id = e.pointerId;
        updateFromPoint(e.clientX, e.clientY);
      });

      zone.addEventListener('pointermove', (e) => {
        if (stickObj.active && stickObj.id === e.pointerId) {
          updateFromPoint(e.clientX, e.clientY);
        }
      });

      zone.addEventListener('pointerup', (e) => {
        if (stickObj.id === e.pointerId) reset();
      });
      zone.addEventListener('pointercancel', reset);
    },

    showScreen(name) {
      this.previousScreen = this.currentScreen || 'menu';
      this.state = name;
      this.currentScreen = name;
      if (document.body) {
        document.body.classList.toggle('in-active-match', name === 'playing' || name === 'simulator');
      }
      this.clearInputState();
      const menuScreen = document.getElementById('screen-main-menu');
      if (menuScreen) {
        menuScreen.classList.toggle('active', name === 'menu');
      }
      document.getElementById('screen-hangar').classList.toggle('active', name === 'hangar');
      document.getElementById('screen-levels').classList.toggle('active', name === 'levels');
      const tankLogScreen = document.getElementById('screen-tank-log');
      if (tankLogScreen) tankLogScreen.classList.toggle('active', name === 'tank-log');
      document.getElementById('screen-duel').classList.toggle('active', name === 'duel');
      document.getElementById('screen-party').classList.toggle('active', name === 'party');
      const simScreen = document.getElementById('screen-simulator');
      if (simScreen) {
        simScreen.classList.toggle('active', name === 'simulator');
        simScreen.style.display = name === 'simulator' ? 'flex' : 'none';
      }
      document.getElementById('screen-hud').classList.toggle('active', name === 'playing');
      document.getElementById('top-bar').classList.toggle('hidden', name === 'playing' || name === 'simulator' || name === 'menu' || name === 'hangar' || name === 'tank-log');
      document.getElementById('touch-controls').classList.toggle('active', name === 'playing' && this.touchEnabled);
      const mmHeader = document.getElementById('mm-top-header') || document.querySelector('.mm-top-header-row');
      if (mmHeader) {
        mmHeader.style.display = (name === 'playing' || name === 'simulator' || name === 'tank-log') ? 'none' : 'flex';
      }
      if (name === 'playing') {
        this.blurFocusedControl();
      }
      this.updateTopCurrencyUI();
      if (name === 'menu') {
        this.renderMainMenuUI();
      } else if (name === 'hangar') {
        const btnPlay = document.getElementById('mm-btn-play');
        const btnTanks = document.getElementById('mm-btn-tanks');
        const btnSim = document.getElementById('mm-btn-sim');
        if (btnPlay) btnPlay.classList.remove('active');
        if (btnTanks) btnTanks.classList.add('active');
        if (btnSim) btnSim.classList.remove('active');
        const container = document.getElementById('game-container') || document.body;
        if (container && container.classList) {
          container.classList.remove('tab-selected-play', 'tab-selected-sim');
          container.classList.add('tab-selected-tanks');
        }
        if (this.updateTabGradientOrigin) this.updateTabGradientOrigin();
        const playModal = document.getElementById('modal-play-modes');
        if (playModal) playModal.classList.remove('active');
      }
      this.renderPartyRibbon();
      this.updatePlayModesUI();
    },

    renderPartyRibbon() {
      const ribbon = document.getElementById('party-top-ribbon');
      if (!ribbon) return;
      if (this.net && this.net.inParty && this.state !== 'playing') {
        ribbon.style.display = 'flex';
        const codeEl = document.getElementById('ribbon-code');
        if (codeEl) codeEl.textContent = this.net.myRoomCode || '----';
        const countEl = document.getElementById('ribbon-count');
        if (countEl) countEl.textContent = `${this.net.partyMembers.length}P`;
        const readyBtn = document.getElementById('btn-ribbon-ready');
        if (readyBtn) {
          if (this.net.isHost) {
            readyBtn.style.display = 'none';
          } else {
            readyBtn.style.display = 'inline-block';
            readyBtn.textContent = this.net.isReady ? 'READY' : 'NOT READY';
            readyBtn.className = this.net.isReady ? 'btn btn-sm btn-green' : 'btn btn-sm btn-gold';
          }
        }
      } else {
        ribbon.style.display = 'none';
      }
    },

    updatePlayModesUI() {
      const isSquad = Boolean(this.net && this.net.inParty);
      const btnCoop = document.getElementById('btn-deploy-coop');
      const badgeCoop = (typeof document.querySelector === 'function') ? document.querySelector('#mode-card-coop .card-mode-badge') : null;
      const descCoop = (typeof document.querySelector === 'function') ? document.querySelector('#mode-card-coop .card-mode-desc') : null;
      const btnSurvCoop = document.getElementById('btn-deploy-survival-coop');
      const btnTerrCoop = document.getElementById('btn-deploy-territory-coop');

      if (isSquad) {
        const count = (this.net.partyMembers && this.net.partyMembers.length) || 1;
        if (btnCoop) {
          btnCoop.textContent = `YOUR SQUAD (${count}P) ➔`;
          btnCoop.className = 'btn btn-green mode-deploy-btn';
        }
        if (badgeCoop) {
          badgeCoop.textContent = `IN SQUAD: ${this.net.myRoomCode || 'ONLINE'}`;
          badgeCoop.style.color = '#38d661';
          badgeCoop.style.borderColor = 'rgba(56,214,97,0.4)';
        }
        if (descCoop) {
          descCoop.textContent = `You are in Squad ${this.net.myRoomCode || ''} with ${count} player${count > 1 ? 's' : ''}. Click to return to your squad lobby.`;
        }
        if (btnSurvCoop) {
          btnSurvCoop.textContent = `SQUAD WAR (${count}P)`;
          btnSurvCoop.className = 'btn btn-green mode-deploy-btn';
        }
        if (btnTerrCoop) {
          btnTerrCoop.textContent = `SQUAD WAR (${count}P)`;
          btnTerrCoop.className = 'btn btn-green mode-deploy-btn';
        }
      } else {
        if (btnCoop) {
          btnCoop.textContent = 'CO-OP SQUAD ➔';
          btnCoop.className = 'btn btn-purple mode-deploy-btn';
        }
        if (badgeCoop) {
          badgeCoop.textContent = '2-PLAYER SQUAD';
          badgeCoop.style.color = '#c77dff';
          badgeCoop.style.borderColor = 'rgba(199,125,255,0.4)';
        }
        if (descCoop) {
          descCoop.textContent = 'Team up in 2P squad survival across 9 maps with persistent leaderboards.';
        }
        if (btnSurvCoop) {
          btnSurvCoop.textContent = 'CO-OP SQUAD';
          btnSurvCoop.className = 'btn btn-gold mode-deploy-btn';
        }
        if (btnTerrCoop) {
          btnTerrCoop.textContent = 'CO-OP SQUAD ➔';
          btnTerrCoop.className = 'btn btn-gold mode-deploy-btn';
        }
      }
    },

    onPartyUpdated() {
      this.updateTopCurrencyUI();
      this.renderPartyRibbon();
      this.updatePlayModesUI();
      if (this.state === 'party') {
        this.renderPartyLobby();
      }
    },

    renderPartyLobby() {
      if (!this.net) return;
      const net = this.net;
      const isHost = net.isHost;

      const codeBadge = document.getElementById('party-code-badge');
      if (codeBadge) codeBadge.textContent = net.myRoomCode || '----';
      const copyCodeBtn = document.getElementById('btn-copy-code');
      if (copyCodeBtn) copyCodeBtn.textContent = `CODE: ${net.myRoomCode || '----'}`;

      const modeSel = document.getElementById('sel-party-mode');
      const curMode = net.selectedMode || 'coop';
      if (modeSel) {
        modeSel.value = curMode;
        modeSel.disabled = !isHost;
        modeSel.style.cursor = isHost ? 'pointer' : 'default';
        modeSel.title = isHost ? 'Switch Co-Op / Multiplayer Mode' : 'Only Host can change game mode';
        if (curMode === 'coop_fog') modeSel.className = 'btn btn-sm btn-blue';
        else if (curMode === 'coop_campaign') modeSel.className = 'btn btn-sm btn-green';
        else if (curMode === 'coop_territory') modeSel.className = 'btn btn-sm btn-red';
        else if (curMode === 'duel') modeSel.className = 'btn btn-sm btn-gold';
        else modeSel.className = 'btn btn-sm btn-purple';
      }

      const mapNameEl = document.getElementById('party-selected-map-name');
      if (curMode === 'coop_campaign') {
        const lvlId = parseInt(String(net.selectedMapId || 'camp_1').replace('camp_', ''), 10) || 1;
        const LEVELS = (window.BTW.Data && window.BTW.Data.LEVELS) || [];
        const lvl = LEVELS.find((l) => l.id === lvlId) || LEVELS[0];
        if (mapNameEl) mapNameEl.textContent = lvl ? `L${lvl.id}: ${lvl.name}` : 'Campaign Mission 1';
      } else if (curMode === 'coop_territory') {
        const tDef = (window.BTW.Data && window.BTW.Data.TERRITORY_WAR_MAP_DEF) || window.BTW.Data.MP_MAPS.find((m) => m.id === 'territory_war');
        if (mapNameEl) mapNameEl.textContent = (tDef && tDef.name) || 'Territory War';
      } else {
        const mapDef = window.BTW.Data.MP_MAPS.find((m) => m.id === net.selectedMapId) || window.BTW.Data.MP_MAPS[0];
        if (mapNameEl) mapNameEl.textContent = mapDef.name;
      }

      const mapChangeBtn = document.getElementById('btn-open-map-select');
      if (mapChangeBtn) mapChangeBtn.style.display = (isHost && curMode !== 'coop_territory') ? 'inline-flex' : 'none';

      const countEl = document.getElementById('party-member-count');
      if (countEl) countEl.textContent = net.partyMembers.length;

      const membersGrid = document.getElementById('party-members-grid');
      if (membersGrid) {
        membersGrid.innerHTML = '';
        for (const m of net.partyMembers) {
          const isMe = m.id === net.myId || (isHost && m.id === 'host');
          const card = document.createElement('div');
          card.className = `party-member-card ${m.ready ? 'ready' : ''}`;
          const swatchCol = m.stats && m.stats.def ? m.stats.def.hullColor : '#4a5d78';
          const trimCol = m.stats && m.stats.def ? m.stats.def.trimColor : '#88a0c0';
          const tankName = m.stats && m.stats.def ? m.stats.def.name : 'Rookie Tank';

          let statusText = m.waiting ? 'WAITING' : 'NOT READY';
          let statusClass = 'not-ready';
          if (m.isHost) {
            statusText = net.inMatch ? 'IN MATCH' : 'HOST';
            statusClass = 'host';
          } else if (m.ready) {
            statusText = m.waiting ? 'READY (NEXT)' : 'READY';
            statusClass = 'ready';
          }

          card.innerHTML = `
            <div class="party-member-header">
              <span class="party-member-name">${isMe ? 'YOU' : m.name} ${m.isHost ? '★' : ''}</span>
              <span class="party-member-status ${statusClass}">${statusText}</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px; margin:4px 0;">
              <div style="width:16px; height:16px; border-radius:3px; background:${swatchCol}; border:2px solid ${trimCol};"></div>
              <span style="font-size:12px; font-weight:800; color:#fff;">${tankName}</span>
            </div>
          `;
          membersGrid.appendChild(card);
        }
      }

      const readyBtn = document.getElementById('btn-party-ready');
      const launchBtn = document.getElementById('btn-party-launch');
      const statusMsg = document.getElementById('party-status-msg');

      if (isHost) {
        if (readyBtn) readyBtn.style.display = 'none';
        if (launchBtn) {
          launchBtn.style.display = 'inline-flex';
          const guests = net.partyMembers.filter((m) => !m.isHost);
          const allGuestsReady = guests.length === 0 || guests.every((g) => g.ready);

          if (guests.length === 0) {
            if (statusMsg) {
              statusMsg.textContent = 'Lobby open for players to join. Deploy anytime to test.';
              statusMsg.style.color = 'var(--accent-gold)';
            }
            launchBtn.disabled = false;
            launchBtn.textContent = 'LAUNCH SQUAD';
          } else if (allGuestsReady) {
            if (statusMsg) {
              statusMsg.textContent = 'All squad members ready! Ready for deployment.';
              statusMsg.style.color = '#4cd964';
            }
            launchBtn.disabled = false;
            launchBtn.textContent = 'LAUNCH BATTLE';
          } else {
            if (statusMsg) {
              statusMsg.textContent = 'Waiting for squad members to ready up...';
              statusMsg.style.color = 'var(--accent-gold)';
            }
            launchBtn.disabled = true;
            launchBtn.textContent = 'WAITING FOR SQUAD...';
          }
        }
      } else {
        if (readyBtn) {
          readyBtn.style.display = 'inline-flex';
          readyBtn.textContent = net.isReady ? 'CANCEL READY' : 'READY UP';
          readyBtn.className = net.isReady ? 'btn btn-gold' : 'btn btn-green';
        }
        if (launchBtn) launchBtn.style.display = 'none';
        if (statusMsg) {
          if (net.inMatch) {
            statusMsg.textContent = net.isReady
              ? 'MATCH IN PROGRESS — You are READY! Waiting for host to finish...'
              : 'MATCH IN PROGRESS — Waiting in lobby until the current match ends...';
            statusMsg.style.color = '#fbbf24';
          } else {
            statusMsg.textContent = net.isReady
              ? 'You are READY! Waiting for Host to launch...'
              : 'Click READY UP when your tank is prepared.';
            statusMsg.style.color = net.isReady ? '#4cd964' : 'var(--accent-gold)';
          }
        }
      }

      this.renderPartyRibbon();
    },

    renderMapSelectModal(contextMode = null) {
      const grid = document.getElementById('maps-grid');
      if (!grid) return;
      grid.innerHTML = '';

      if (contextMode === 'survival') {
        const list = this.survivalMapsList || [];
        const curIdx = this.selectedSurvivalMapIdx || 0;
        list.forEach((sm, idx) => {
          const isSelected = idx === curIdx;
          const card = document.createElement('div');
          card.className = `map-card ${isSelected ? 'selected' : ''}`;
          card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
              <span class="map-card-name">${sm.name}</span>
              <span class="map-card-tag">${(sm.biome || 'city').toUpperCase()}</span>
            </div>
            <div class="map-card-desc">${sm.sub || ''}</div>
          `;
          card.addEventListener('click', () => {
            window.BTW.Audio.uiClick();
            this.selectedSurvivalMapIdx = idx;
            this.pendingSurvivalMapDef = sm;
            document.getElementById('modal-map-select').classList.remove('active');
          });
          grid.appendChild(card);
        });
        return;
      }

      const curMode = (this.net && this.net.selectedMode) || 'coop';
      const currentMapId = this.net ? this.net.selectedMapId : 'fortress';

      if (curMode === 'coop_campaign') {
        const LEVELS = (window.BTW.Data && window.BTW.Data.LEVELS) || [];
        for (const lvl of LEVELS) {
          const mapKey = `camp_${lvl.id}`;
          const isSelected = mapKey === currentMapId;
          const card = document.createElement('div');
          card.className = `map-card ${isSelected ? 'selected' : ''}`;
          const worldNum = Math.floor((lvl.id - 1) / 6) + 1;
          card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <span class="map-card-name">L${lvl.id}: ${lvl.name}</span>
              <span class="map-card-tag">W${worldNum} ${(lvl.world || '').toUpperCase()}</span>
            </div>
            <div class="map-card-desc">${lvl.isBoss ? 'BOSS BATTLE • ' : ''}${lvl.fogOfWar ? 'FOG OF WAR • ' : ''}Scale ${lvl.enemyScale || 1}x</div>
          `;
          card.addEventListener('click', () => {
            window.BTW.Audio.uiClick();
            if (this.net && this.net.isHost) {
              this.net.updatePartySettings(null, mapKey);
            }
            document.getElementById('modal-map-select').classList.remove('active');
            this.renderPartyLobby();
          });
          grid.appendChild(card);
        }
        return;
      }

      for (const m of window.BTW.Data.MP_MAPS) {
        const isSelected = m.id === currentMapId;
        const card = document.createElement('div');
        card.className = `map-card ${isSelected ? 'selected' : ''}`;

        card.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
            <span class="map-card-name">${m.name}</span>
            <span class="map-card-tag">${m.biome.toUpperCase()}</span>
          </div>
          <div class="map-card-desc">${m.desc}</div>
        `;
        card.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          if (this.net && this.net.isHost) {
            this.net.updatePartySettings(null, m.id);
          }
          document.getElementById('modal-map-select').classList.remove('active');
          this.renderPartyLobby();
        });
        grid.appendChild(card);
      }
    },

    launchBattleFromParty(launchData) {
      this.currentCustomCampaign = null;
      const mode = launchData.mode || 'coop';
      if (mode === 'coop_campaign') {
        const lvlId = parseInt(String(launchData.mapId || 'camp_1').replace('camp_', ''), 10) || 1;
        const LEVELS = (window.BTW.Data && window.BTW.Data.LEVELS) || [];
        const lvl = LEVELS.find((l) => l.id === lvlId) || LEVELS[0];
        const worldMeta = (window.BTW.Data && window.BTW.Data.CAMPAIGN_WORLDS)
          ? window.BTW.Data.CAMPAIGN_WORLDS.find((w) => w.id === lvl.world)
          : null;
        const biome = (worldMeta && worldMeta.visualBiome) || lvl.world;
        this.currentCampaign2Level = null;
        this.currentLevel = lvl;
        this.currentCoopMapId = `camp_${lvl.id}`;
        this.sim.enemyScaleMult = lvl.enemyScale || 1.0;
        this.sim.enemyCoinMult = lvl.coinScale || 1.0;
        this.sim.enemyAiTier = lvl.aiTier || 0;
        const isFog = !!lvl.fogOfWar;
        this.lastCoopFogOfWar = isFog;
        this.sim.fogOfWar = isFog;
        this.fogExplored = isFog ? new Set() : null;
        this.fogSeenEnemies = isFog ? new Map() : null;
        this.fogMinimapKey = null;
        this.sim.loadMap(lvl.map, biome, false, false, true, null, launchData);
        this.camX = this.sim.player.x;
        this.camZ = this.sim.player.z;
        this.showScreen('playing');
        window.BTW.Audio.startMusic();
        this.updateHUD();
        return;
      }

      this.currentCampaign2Level = null;
      this.currentLevel = null;
      let mapDef = (window.BTW.Data && window.BTW.Data.MP_MAPS && window.BTW.Data.MP_MAPS.find((m) => m.id === launchData.mapId)) || window.BTW.Data.MP_MAPS[0];
      const isTerritory = mode === 'coop_territory' || launchData.mapId === 'territory_war' || (mapDef && mapDef.isTerritory);
      if (isTerritory) {
        mapDef = (window.BTW.Data && window.BTW.Data.TERRITORY_WAR_MAP_DEF) || mapDef;
      }
      const isFog = mode === 'coop_fog';
      const isCoop = mode === 'coop' || isFog || isTerritory;
      const isDuel = mode === 'duel';

      this.currentCoopMapId = isTerritory ? 'territory_war' : (launchData.mapId || 'fortress');
      this.currentLevel = null;
      this.sim.enemyScaleMult = 1.0;
      this.sim.enemyCoinMult = 1.0;
      this.lastCoopFogOfWar = isFog;
      this.sim.fogOfWar = isFog;
      this.fogExplored = isFog ? new Set() : null;
      this.fogSeenEnemies = isFog ? new Map() : null;
      this.fogMinimapKey = null;
      this.sim.loadMap(mapDef.map, mapDef.biome, isCoop, isDuel, isCoop, isTerritory ? { ...mapDef, isTerritory: true } : mapDef, launchData);
      this.camX = this.sim.player.x;
      this.camZ = this.sim.player.z;
      this.showScreen('playing');
      window.BTW.Audio.startMusic();
      this.updateHUD();
    },

    renderMpLobby() {
      const isCoop = this.selectedMpMode === 'coop';
      const duelTab = document.getElementById('tab-mp-duel');
      const coopTab = document.getElementById('tab-mp-coop');
      const titleEl = document.getElementById('mp-lobby-title');
      const descEl = document.getElementById('mp-lobby-desc');

      if (duelTab) duelTab.className = isCoop ? 'btn' : 'btn btn-gold';
      if (coopTab) coopTab.className = isCoop ? 'btn btn-purple' : 'btn';

      if (isCoop) {
        if (titleEl) {
          titleEl.textContent = '2-Player Co-Op Survival';
          titleEl.style.color = '#b580ff';
        }
        if (descEl) descEl.textContent = 'Team up side-by-side with a friend to survive endless waves of enemy tanks, revive each other, and share battle loot!';
      } else {
        if (titleEl) {
          titleEl.textContent = '1v1 Multiplayer Duel';
          titleEl.style.color = 'var(--accent-gold)';
        }
        if (descEl) descEl.textContent = 'Battle against a friend in real time using your upgraded custom tanks! Works over Wi-Fi, LAN, or the internet.';
      }
      this.resetDuelUI();
      this.startLobbyBrowserPolling();
    },

    stopLobbyBrowserPolling() {
      if (this._lobbyPollTimer) {
        clearInterval(this._lobbyPollTimer);
        this._lobbyPollTimer = null;
      }
    },

    startLobbyBrowserPolling() {
      this.stopLobbyBrowserPolling();
      this.refreshLobbyBrowser();
      this._lobbyPollTimer = setInterval(() => {
        const duelScreen = document.getElementById('screen-duel');
        if (duelScreen && duelScreen.classList.contains('active')) {
          this.refreshLobbyBrowser();
        } else {
          this.stopLobbyBrowserPolling();
        }
      }, 3000);
    },

    async refreshLobbyBrowser() {
      const listEl = document.getElementById('mp-lobby-list');
      if (!listEl || !this.net || typeof this.net.fetchLobbies !== 'function') return;
      if (this._refreshingLobbies) return;
      this._refreshingLobbies = true;
      try {
        const modeFilter = this.selectedMpMode === 'coop' ? 'coop' : 'duel';
        const lobbies = await this.net.fetchLobbies(modeFilter);
        if (!lobbies.length) {
          const codeRow = document.getElementById('code-join-row');
          if (codeRow) codeRow.style.display = 'flex';
          listEl.innerHTML = `<div style="font-size:12px; color:#8fa6bf; padding:10px 4px; text-align:center;">No open ${modeFilter === 'coop' ? 'Co-Op' : 'Duel'} lobbies right now. Enter a 4-letter code above or create a room!</div>`;
          return;
        }
        const modeLabel = (m) => {
          if (m === 'coop_campaign') return 'CO-OP CAMPAIGN';
          if (m === 'duel') return '1V1 DUEL';
          return 'CO-OP';
        };
        listEl.innerHTML = lobbies.map((l) => {
          const isFull = l.playerCount >= l.maxPlayers;
          const disabled = isFull;
          const btnText = isFull ? 'FULL' : (l.inMatch ? 'JOIN (WAIT)' : 'JOIN');
          const btnClass = disabled ? '' : (l.inMatch ? 'btn-gold' : 'btn-green');
          const matchTag = l.inMatch ? ' • <span style="color:#fbbf24;">IN MATCH</span>' : '';
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; background:#192334; border:1px solid #2f425e; border-radius:5px; padding:8px 10px;">
              <div style="display:flex; flex-direction:column; gap:2px; min-width:0;">
                <div style="font-size:12.5px; font-weight:800; color:#f3f7fc; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${l.lobbyName} <span style="color:#ffd54f; font-size:11px;">[${l.code}]</span></div>
                <div style="font-size:11px; color:#8fa6bf;">${modeLabel(l.mode)} • Host: ${l.hostTank} • Players: ${l.playerCount}/${l.maxPlayers}${matchTag}</div>
              </div>
              <button type="button" class="btn btn-sm ${btnClass}" data-join-code="${l.code}" ${disabled ? 'disabled' : ''}>${btnText}</button>
            </div>
          `;
        }).join('');
        listEl.querySelectorAll('[data-join-code]').forEach((btn) => {
          btn.addEventListener('click', () => {
            window.BTW.Audio.uiClick();
            const code = btn.getAttribute('data-join-code');
            if (code && this.joinRoomByCode) this.joinRoomByCode(code);
          });
        });
      } finally {
        this._refreshingLobbies = false;
      }
    },

    setMpLobbyView(view = 'cards') {
      const grid = document.getElementById('mp-choice-grid');
      const createSub = document.getElementById('mp-create-subpanel');
      const joinSub = document.getElementById('mp-lobby-browser');
      if (grid) grid.style.display = view === 'cards' ? 'grid' : 'none';
      if (createSub) createSub.style.display = view === 'create' ? 'flex' : 'none';
      if (joinSub) joinSub.style.display = view === 'join' ? 'block' : 'none';
      if (view === 'join') {
        const codeRow = document.getElementById('code-join-row');
        if (codeRow) {
          codeRow.style.display = 'flex';
        }
      }
    },

    resetDuelUI() {
      this.setMpLobbyView('cards');
      const hostBtn = document.getElementById('btn-host-room');
      const hostDisplay = document.getElementById('host-code-display');
      const joinBtn = document.getElementById('btn-join-room');
      const joinInput = document.getElementById('input-join-code');
      const joinStatus = document.getElementById('duel-status-join');
      if (hostBtn) {
        hostBtn.style.display = 'inline-flex';
        hostBtn.disabled = false;
        hostBtn.textContent = 'CREATE ROOM';
      }
      if (hostDisplay) hostDisplay.style.display = 'none';
      if (joinBtn) {
        joinBtn.disabled = false;
        joinBtn.textContent = 'JOIN ROOM';
      }
      if (joinInput) joinInput.value = '';
      if (joinStatus) {
        joinStatus.textContent = '';
        joinStatus.style.display = 'none';
      }
    },

    closeModals() {
      document.getElementById('modal-pause').classList.remove('active');
      document.getElementById('modal-result').classList.remove('active');
      const lbModal = document.getElementById('modal-leaderboard');
      if (lbModal) lbModal.classList.remove('active');
      const missionsModal = document.getElementById('modal-missions');
      if (missionsModal) missionsModal.classList.remove('active');
      const playModal = document.getElementById('modal-play-modes');
      if (playModal) playModal.classList.remove('active');
      const survSelectModal = document.getElementById('modal-survival-select');
      if (survSelectModal) survSelectModal.classList.remove('active');
      const draftModal = document.getElementById('modal-draft-tank');
      if (draftModal) draftModal.classList.remove('active');
      const tuModal = document.getElementById('modal-team-upgrades');
      if (tuModal) tuModal.classList.remove('active');
      const simLauncher = document.getElementById('sim-launcher-view');
      if (simLauncher) simLauncher.style.display = 'none';
    },

    updateTopCurrencyUI() {
      const coinsEl = document.getElementById('ui-coins');
      const starsEl = document.getElementById('ui-stars');
      if (coinsEl) {
        coinsEl.textContent = (this.saveData.infiniteCoins || this.saveData.coins >= 999999999) ? '∞' : (this.saveData.coins || 0);
      }
      if (starsEl) starsEl.textContent = `${this.totalStars()} / ${window.BTW.Data.LEVELS.length * 3}`;

      const mmCoinsEl = document.getElementById('mm-ui-coins');
      const mmStarsEl = document.getElementById('mm-ui-stars');
      if (mmCoinsEl) {
        mmCoinsEl.textContent = (this.saveData.infiniteCoins || this.saveData.coins >= 999999999) ? '∞' : (this.saveData.coins || 0);
      }
      if (mmStarsEl) mmStarsEl.textContent = `${this.totalStars()} / ${window.BTW.Data.LEVELS.length * 3}`;

      const tpCoinsEl = document.getElementById('tp-ui-coins');
      const tpStarsEl = document.getElementById('tp-ui-stars');
      if (tpCoinsEl) {
        tpCoinsEl.textContent = (this.saveData.infiniteCoins || this.saveData.coins >= 999999999) ? '∞' : (this.saveData.coins || 0);
      }
      if (tpStarsEl) tpStarsEl.textContent = `${this.totalStars()} / ${window.BTW.Data.LEVELS.length * 3}`;

      const pmCoinsEl = document.getElementById('pm-ui-coins');
      const pmStarsEl = document.getElementById('pm-ui-stars');
      if (pmCoinsEl) {
        pmCoinsEl.textContent = (this.saveData.infiniteCoins || this.saveData.coins >= 999999999) ? '∞' : (this.saveData.coins || 0);
      }
      if (pmStarsEl) pmStarsEl.textContent = `${this.totalStars()} / ${window.BTW.Data.LEVELS.length * 3}`;
    },

    getClosestMission() {
      const missions = window.BTW.Data.MISSIONS || [];
      let best = null;
      let bestPct = -1;
      let bestRemaining = Infinity;

      for (const m of missions) {
        const isClaimed = !!(this.saveData.missionsClaimed && this.saveData.missionsClaimed[m.id]);
        if (isClaimed) continue;

        let currentVal = 0;
        if (m.targetType === 'kills') currentVal = this.saveData.totalKills || 0;
        else if (m.targetType === 'wave') currentVal = this.saveData.bestWave || 0;
        else if (m.targetType === 'stars') currentVal = this.totalStars();

        const pct = m.targetCount > 0 ? Math.min(1, currentVal / m.targetCount) : 0;
        const remaining = Math.max(0, m.targetCount - currentVal);

        // Prioritize completed (pct === 1), then highest pct, then lowest remaining
        if (pct > bestPct || (pct === bestPct && remaining < bestRemaining)) {
          bestPct = pct;
          bestRemaining = remaining;
          best = {
            mission: m,
            currentVal,
            targetCount: m.targetCount,
            pct,
            isComplete: currentVal >= m.targetCount
          };
        }
      }

      if (!best && missions.length > 0) {
        const last = missions[missions.length - 1];
        return {
          mission: { ...last, title: 'All Missions Claimed' },
          currentVal: last.targetCount,
          targetCount: last.targetCount,
          pct: 1,
          isComplete: false
        };
      }
      return best;
    },

    // ================= MAIN MENU UI (NEW USER DESIGN) =================
    getXpForNextLevel(lvl) {
      const n = Math.max(1, lvl);
      return 180 + (n - 1) * 90 + Math.floor(Math.pow(n - 1, 1.55) * 35);
    },

    getPlayerProgression() {
      const stars = this.totalStars();
      const kills = (this.saveData && this.saveData.totalKills) || 0;
      const unlockedCount = (this.saveData && this.saveData.unlockedTanks && this.saveData.unlockedTanks.length) || 1;
      const totalXP = stars * 10 + kills * 3 + Math.max(0, unlockedCount - 1) * 20;
      let level = 1;
      let remXP = totalXP;
      let neededXP = this.getXpForNextLevel(level);
      while (remXP >= neededXP && level < 200) {
        remXP -= neededXP;
        level++;
        neededXP = this.getXpForNextLevel(level);
      }
      const pct = Math.min(100, Math.max(4, Math.round((remXP / Math.max(1, neededXP)) * 100)));
      return { level, totalXP, currentXP: remXP, neededXP, pct };
    },

    getLevelCheckpoints() {
      return [
        { level: 5, coins: 250, supplies: { repair: 1 }, fragments: 0 },
        { level: 10, coins: 600, supplies: { shield: 2, mine: 2 }, fragments: 0 },
        { level: 15, coins: 950, supplies: {}, fragments: 1 },
        { level: 20, coins: 1500, supplies: { shield: 3 }, fragments: 2 },
        { level: 25, coins: 2200, supplies: { repair: 3 }, fragments: 0 },
        { level: 30, coins: 3500, supplies: { mine: 4 }, fragments: 3 },
        { level: 40, coins: 5500, supplies: { shield: 5 }, fragments: 4 },
        { level: 50, coins: 8500, supplies: { repair: 5 }, fragments: 5 },
        { level: 60, coins: 12000, supplies: { mine: 6 }, fragments: 5 },
        { level: 75, coins: 18000, supplies: { shield: 8 }, fragments: 6 },
        { level: 100, coins: 30000, supplies: { repair: 10 }, fragments: 10 }
      ];
    },

    claimLevelCheckpoint(lvl) {
      const cp = this.getLevelCheckpoints().find((c) => c.level === lvl);
      if (!cp || !this.saveData) return;
      const prog = this.getPlayerProgression();
      if (prog.level < cp.level) return;
      if (!this.saveData.claimedLevelCheckpoints || typeof this.saveData.claimedLevelCheckpoints !== 'object') {
        this.saveData.claimedLevelCheckpoints = {};
      }
      if (this.saveData.claimedLevelCheckpoints[String(cp.level)]) return;

      this.saveData.claimedLevelCheckpoints[String(cp.level)] = true;
      if (cp.coins) this.saveData.coins = (this.saveData.coins || 0) + cp.coins;
      if (cp.supplies) {
        if (!this.saveData.supplies) this.saveData.supplies = { mine: 0, shield: 0, repair: 0 };
        for (const [k, qty] of Object.entries(cp.supplies)) {
          this.saveData.supplies[k] = (this.saveData.supplies[k] || 0) + qty;
        }
      }
      if (cp.fragments > 0 && window.BTW && window.BTW.Data && Array.isArray(window.BTW.Data.PREMIUM_TANK_IDS)) {
        if (!this.saveData.tankFragments) this.saveData.tankFragments = {};
        const pIds = window.BTW.Data.PREMIUM_TANK_IDS;
        for (let i = 0; i < cp.fragments; i++) {
          const tid = pIds[Math.floor(Math.random() * pIds.length)];
          this.saveData.tankFragments[tid] = Math.min(5, (this.saveData.tankFragments[tid] || 0) + 1);
        }
      }
      window.BTW.Audio.upgrade();
      this.save();
      this.renderMainMenuUI();
      this.openProgressionTimeline();
    },

    openProgressionTimeline() {
      const modal = document.getElementById('modal-progression-timeline');
      if (!modal) return;
      const prog = this.getPlayerProgression();
      const subEl = document.getElementById('prog-modal-sub');
      const curEl = document.getElementById('prog-xp-cur-label');
      const numEl = document.getElementById('prog-xp-num-label');
      const nextEl = document.getElementById('prog-xp-next-label');
      const fillEl = document.getElementById('prog-xp-fill');
      const trackEl = document.getElementById('prog-timeline-track');

      if (subEl) subEl.textContent = `${(this.saveData && this.saveData.playerName) || 'COMMANDER'} • LEVEL ${prog.level} (${prog.totalXP.toLocaleString()} TOTAL XP)`;
      if (curEl) curEl.textContent = `LVL ${prog.level}`;
      if (numEl) numEl.textContent = `${prog.currentXP.toLocaleString()} / ${prog.neededXP.toLocaleString()} XP`;
      if (nextEl) nextEl.textContent = `LVL ${prog.level + 1}`;
      if (fillEl) fillEl.style.width = `${prog.pct}%`;

      if (trackEl) {
        trackEl.innerHTML = '';
        const claimedMap = (this.saveData && this.saveData.claimedLevelCheckpoints) || {};
        for (const cp of this.getLevelCheckpoints()) {
          const reached = prog.level >= cp.level;
          const claimed = !!claimedMap[String(cp.level)];
          const node = document.createElement('div');
          node.className = `prog-node${claimed ? ' claimed' : (reached ? ' reached' : '')}`;

          const rewardLines = [];
          if (cp.coins) rewardLines.push(`<span style="color:#ffd54f;">+${cp.coins.toLocaleString()} Coins</span>`);
          if (cp.supplies) {
            if (cp.supplies.repair) rewardLines.push(`+${cp.supplies.repair} Repair Kit${cp.supplies.repair > 1 ? 's' : ''}`);
            if (cp.supplies.shield) rewardLines.push(`+${cp.supplies.shield} Shield${cp.supplies.shield > 1 ? 's' : ''}`);
            if (cp.supplies.mine) rewardLines.push(`+${cp.supplies.mine} Mine${cp.supplies.mine > 1 ? 's' : ''}`);
          }
          if (cp.fragments) rewardLines.push(`<span style="color:#38bdf8;">+${cp.fragments} Tank Frag${cp.fragments > 1 ? 's' : ''}</span>`);

          node.innerHTML = `
            <div class="prog-node-lvl">LVL ${cp.level}</div>
            <div class="prog-node-rewards">${rewardLines.join('')}</div>
            <div class="prog-node-status">
              ${claimed
                ? '<span style="color:#4cd964;">✓ CLAIMED</span>'
                : (reached
                  ? `<button type="button" class="btn btn-sm btn-gold prog-claim-btn" data-cp-lvl="${cp.level}" style="width:100%;">CLAIM</button>`
                  : `<span style="color:#64748b;">LOCKED</span>`)}
            </div>
          `;
          const claimBtn = node.querySelector('.prog-claim-btn');
          if (claimBtn) {
            claimBtn.addEventListener('click', () => {
              this.claimLevelCheckpoint(cp.level);
            });
          }
          trackEl.appendChild(node);
        }
      }

      modal.classList.add('active');
    },

    renderMainMenuUI() {
      this.updateTopCurrencyUI();

      // 1. Update Selected Tank Badge
      const selectedId = this.saveData.selectedTank || 'rookie';
      const def = this.getTankDef(selectedId);
      const nameEl = document.getElementById('mm-tank-name');
      const weaponEl = document.getElementById('mm-tank-weapon');
      if (nameEl && def) nameEl.textContent = def.name;
      if (weaponEl && def) weaponEl.textContent = def.weaponLabel ? def.weaponLabel.toUpperCase() : 'STANDARD ARMAMENT';

      // 2. Update Player Level & Level Progress Fill Bar (Progressive Curve)
      const nameCardEl = document.getElementById('mm-profile-name');
      const levelEl = document.getElementById('mm-profile-level');
      const levelFillEl = document.getElementById('mm-level-fill');
      const mmLevelBtn = document.getElementById('mm-profile-level-btn');

      const prog = this.getPlayerProgression();
      const hasUnclaimed = this.getLevelCheckpoints().some(
        (cp) => prog.level >= cp.level && !(this.saveData.claimedLevelCheckpoints && this.saveData.claimedLevelCheckpoints[String(cp.level)])
      );

      if (nameCardEl) nameCardEl.textContent = this.saveData.playerName || 'COMMANDER';
      if (levelEl) {
        levelEl.textContent = hasUnclaimed ? `LvL ${prog.level} 🎁` : `LvL ${prog.level}`;
        levelEl.style.color = hasUnclaimed ? '#4cd964' : '';
      }
      if (levelFillEl) levelFillEl.style.width = `${prog.pct}%`;
      if (mmLevelBtn) mmLevelBtn.title = hasUnclaimed ? 'Progression Timeline (Unclaimed Reward Ready!)' : 'Open Commander Progression Timeline';

      // 3. Update Closest Mission to Completion (Yellow Progress Bar inside Mission Button)
      const closest = this.getClosestMission();
      const fillEl = document.getElementById('mm-progress-fill');
      const numEl = document.getElementById('mm-progress-num');
      const missionTitleEl = document.getElementById('mm-mission-title');
      const missionTagEl = document.getElementById('mm-mission-tag');
      const missionHintEl = document.getElementById('mm-mission-action-hint');

      if (closest) {
        const missionPct = Math.min(100, Math.max(0, Math.round(closest.pct * 100)));
        if (fillEl) fillEl.style.width = `${missionPct}%`;
        if (numEl) numEl.textContent = `${Math.min(closest.targetCount, closest.currentVal)}/${closest.targetCount}`;
        if (missionTitleEl) missionTitleEl.textContent = closest.mission.title;
        if (missionTagEl) {
          missionTagEl.textContent = closest.isComplete ? '🎁 READY!' : '📜 MISSION';
          missionTagEl.style.color = closest.isComplete ? '#4cd964' : '#ffcc33';
        }
        if (missionHintEl) {
          missionHintEl.textContent = closest.isComplete ? 'CLICK TO CLAIM ➔' : 'MISSION PAGE ➔';
          missionHintEl.style.color = closest.isComplete ? '#4cd964' : '#7f99b8';
        }
      }

      this.updateTabGradientOrigin();
    },

    updateTabGradientOrigin() {
      const activeTab = this.selectedMainMenuTab || 'play';
      const activeBtn = document.getElementById(`mm-btn-${activeTab}`);
      const container = document.getElementById('game-container') || document.body;
      if (activeBtn && typeof activeBtn.getBoundingClientRect === 'function' && container && container.style && typeof container.style.setProperty === 'function') {
        const rect = activeBtn.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        container.style.setProperty('--active-tab-x', `${centerX}px`);
        if (typeof document !== 'undefined' && document.documentElement && document.documentElement.style && typeof document.documentElement.style.setProperty === 'function') {
          document.documentElement.style.setProperty('--active-tab-x', `${centerX}px`);
        }
      }
    },

    selectMainMenuTab(tabName, shouldSound = true) {
      this.selectedMainMenuTab = tabName;
      if (shouldSound && window.BTW && window.BTW.Audio && typeof window.BTW.Audio.uiClick === 'function') {
        window.BTW.Audio.uiClick();
      }

      // 1. Update tab button states
      const btnPlay = document.getElementById('mm-btn-play');
      const btnTanks = document.getElementById('mm-btn-tanks');
      const btnSim = document.getElementById('mm-btn-sim');
      if (btnPlay) btnPlay.classList.toggle('active', tabName === 'play');
      if (btnTanks) btnTanks.classList.toggle('active', tabName === 'tanks');
      if (btnSim) btnSim.classList.toggle('active', tabName === 'sim');

      // 2. Set active tab gradient class on container
      const container = document.getElementById('game-container') || document.body;
      if (container && container.classList) {
        container.classList.remove('tab-selected-play', 'tab-selected-tanks', 'tab-selected-sim');
        container.classList.add(`tab-selected-${tabName}`);
      }
      if (typeof document !== 'undefined' && document.body && document.body.classList) {
        document.body.classList.remove('tab-selected-play', 'tab-selected-tanks', 'tab-selected-sim');
        document.body.classList.add(`tab-selected-${tabName}`);
      }

      // 3. Compute dynamic X position of active tab center for the radial gradient origin
      this.updateTabGradientOrigin();

      // 4. Update screens / views
      const modalPlay = document.getElementById('modal-play-modes');
      const screenHangar = document.getElementById('screen-hangar');
      const screenSim = document.getElementById('screen-simulator');
      const simLauncher = document.getElementById('sim-launcher-view');

      if (tabName === 'play') {
        if (this.simulator && this.simulator.state === 'running') this.simulator.stopSimulation(false);
        if (screenHangar) screenHangar.classList.remove('active');
        if (screenSim) {
          screenSim.classList.remove('active');
          screenSim.style.display = 'none';
        }
        if (simLauncher) simLauncher.style.display = 'none';
        this.showScreen('menu');
        this.updatePlayModesUI();
        if (modalPlay) modalPlay.classList.add('active');
      } else if (tabName === 'tanks') {
        if (this.simulator && this.simulator.state === 'running') this.simulator.stopSimulation(false);
        if (modalPlay) modalPlay.classList.remove('active');
        if (screenSim) {
          screenSim.classList.remove('active');
          screenSim.style.display = 'none';
        }
        if (simLauncher) simLauncher.style.display = 'none';
        this.showScreen('hangar');
        this.renderHangarUI();
      } else if (tabName === 'sim') {
        if (modalPlay) modalPlay.classList.remove('active');
        if (screenHangar) screenHangar.classList.remove('active');
        if (screenSim) {
          screenSim.classList.remove('active');
          screenSim.style.display = 'none';
        }
        this.showScreen('menu');
        if (simLauncher) simLauncher.style.display = 'flex';
      }
    },

    // ================= HANGAR UI =================
    renderHangarUI() {
      this.updateTopCurrencyUI();
      const allTanks = window.BTW.Data.TANKS || [];
      const isAvail = window.BTW.Data.isTankAvailable || (() => true);
      const isPremReadyOrOwned = (t) => {
        if (!t.isPremium) return true;
        const unlocked = this.saveData.unlockedTanks.includes(t.id);
        const frags = (this.saveData.tankFragments && this.saveData.tankFragments[t.id]) || 0;
        return unlocked || frags >= 5 || !!this.saveData.infiniteCoins;
      };
      const isAiUnlocked = (t) => {
        if (!t.unlockKills) return false;
        return this.saveData.unlockedTanks.includes(t.id) || this.isTankKillUnlocked(t);
      };
      const isCampaignTank = (t) => !!t.unlockCampaignLevel;
      const isStandardTank = (t) => !t.isPremium && !t.unlockKills && !t.unlockCampaignLevel;

      const stdCount = allTanks.filter(t => isAvail(t.id) && isStandardTank(t)).length;
      const campCount = allTanks.filter(t => isAvail(t.id) && isCampaignTank(t)).length;
      const readyAiCount = allTanks.filter(t => isAvail(t.id) && !!t.unlockKills && isAiUnlocked(t)).length;
      const readyPremCount = allTanks.filter(t => isAvail(t.id) && t.isPremium && isPremReadyOrOwned(t)).length;

      const tabStd = document.getElementById('btn-tab-standard');
      const tabCamp = document.getElementById('btn-tab-campaign');
      const tabAi = document.getElementById('btn-tab-ai');
      const tabPrem = document.getElementById('btn-tab-premium');

      let cat = this.selectedRosterCategory || 'standard';
      if (cat === 'premium' && readyPremCount <= 0) cat = 'standard';
      if (cat === 'ai' && readyAiCount <= 0) cat = 'standard';
      if (cat === 'campaign' && campCount <= 0) cat = 'standard';
      this.selectedRosterCategory = cat;

      if (tabStd) {
        tabStd.className = cat === 'standard' ? 'btn btn-sm btn-gold active' : 'btn btn-sm';
        tabStd.textContent = `STANDARD (${stdCount})`;
      }
      if (tabCamp) {
        tabCamp.style.display = campCount > 0 ? '' : 'none';
        tabCamp.className = cat === 'campaign' ? 'btn btn-sm btn-gold active' : 'btn btn-sm';
        tabCamp.textContent = `CAMPAIGN (${campCount})`;
      }
      if (tabAi) {
        tabAi.style.display = readyAiCount > 0 ? '' : 'none';
        tabAi.className = cat === 'ai' ? 'btn btn-sm btn-gold active' : 'btn btn-sm';
        tabAi.textContent = `AI TANKS (${readyAiCount})`;
      }
      if (tabPrem) {
        tabPrem.style.display = readyPremCount > 0 ? '' : 'none';
        tabPrem.className = cat === 'premium' ? 'btn btn-sm btn-gold active' : 'btn btn-sm';
        tabPrem.textContent = `⭐ PREMIUMS (${readyPremCount})`;
      }

      const titleEl = document.getElementById('hangar-roster-title');
      if (titleEl) {
        titleEl.textContent = cat === 'premium'
          ? '⭐ Premium Prototypes'
          : (cat === 'ai'
            ? 'Captured AI Tanks'
            : (cat === 'campaign' ? 'Campaign Boss Unlocks' : 'Standard Armory'));
      }

      const rosterEl = document.getElementById('tank-roster');
      rosterEl.innerHTML = '';

      const sheetCfg = window.BTW.Data.SHEET_TEST_CONFIG;
      if (sheetCfg && sheetCfg.enabled) {
        if (!isAvail(this.previewTankId)) this.previewTankId = 'rookie';
        if (this.saveData && !isAvail(this.saveData.selectedTank)) this.saveData.selectedTank = 'rookie';
      }
      const visibleTanks = allTanks.filter((t) => {
        if (!isAvail(t.id)) return false;
        if (cat === 'premium') return !!t.isPremium && isPremReadyOrOwned(t);
        if (cat === 'ai') return !!t.unlockKills && isAiUnlocked(t);
        if (cat === 'campaign') return isCampaignTank(t);
        return isStandardTank(t);
      });

      for (const t of visibleTanks) {
        const unlocked = this.saveData.unlockedTanks.includes(t.id);
        const equipped = this.saveData.selectedTank === t.id;
        const selected = this.previewTankId === t.id;
        const frags = (this.saveData.tankFragments && this.saveData.tankFragments[t.id]) || 0;
        const canAssemble = t.isPremium && !unlocked && (frags >= 5 || this.saveData.infiniteCoins);

        const card = document.createElement('div');
        let cardClass = `tank-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'} ${t.isPremium ? 'premium' : ''}`;
        if (canAssemble) cardClass += ' assemble-ready';
        card.className = cardClass;

        let tagText = '';
        if (equipped) {
          tagText = 'EQUIPPED';
        } else if (unlocked) {
          tagText = 'OWNED';
        } else if (t.isPremium) {
          tagText = canAssemble ? 'READY (5/5)' : `🧩 ${frags} / 5`;
        } else if (t.unlockCampaignLevel) {
          tagText = `W${t.unlockWorld || Math.ceil(t.unlockCampaignLevel / 6)} BOSS • LVL ${t.unlockCampaignLevel}`;
        } else if (t.unlockKills && !this.isTankKillUnlocked(t)) {
          tagText = `${this.getAiTankKills(t)}/${t.unlockKills} KILLS`;
        } else {
          tagText = t.cost + ' COINS';
        }

        card.innerHTML = `
          <div class="tp-carousel-card-top" style="display:flex; justify-content:space-between; align-items:center;">
            <span class="tank-card-name">${t.name}</span>
            ${!unlocked && !t.isPremium ? '<span class="tp-lock-icon" style="font-size:11px;">🔒</span>' : ''}
          </div>
          <div style="display:flex; align-items:center; gap:6px; margin:3px 0;">
            <div class="tank-swatch" style="background:${t.hullColor}; border-color:${t.trimColor}; width:16px; height:16px; border-radius:3px; flex-shrink:0;"></div>
            <span class="tank-card-weapon" style="font-size:10.5px; color:#8ea5c2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${t.weaponLabel}</span>
          </div>
          <div class="tank-card-tag ${canAssemble ? 'assemble-tag' : ''}">${tagText}</div>
        `;
        card.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.previewTankId = t.id;
          if (unlocked) {
            this.saveData.selectedTank = t.id;
            this.save();
            if (this.net && this.net.inParty) this.net.broadcastMyPartyUpdate();
          }
          this.renderHangarUI();
        });
        rosterEl.appendChild(card);
      }

      const stats = this.getTankComputedStats(this.previewTankId);
      const def = stats.def;
      const isUnlocked = this.saveData.unlockedTanks.includes(def.id);

      document.getElementById('preview-tank-name').textContent = def.name;
      document.getElementById('preview-tank-sub').textContent = def.weaponLabel.toUpperCase();
      const descEl = document.getElementById('preview-tank-desc');
      if (descEl) descEl.textContent = '';

      const fmtNum = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));
      const rateOutOf10 = +(stats.fireRate / 0.37).toFixed(1);
      const secRateOutOf10 = stats.secondaryFireRate != null ? +(stats.secondaryFireRate / 0.37).toFixed(1) : null;

      const specsEl = document.getElementById('preview-tank-specs');
      if (specsEl) {
        let modeLine = 'Standard Hull • Turreted Mount';
        if (def.fixedHull) {
          modeLine = '2x1 Hull • Fixed Forward Mount (Hull-Aimed)';
        } else if (def.fixedHullPrimary) {
          modeLine = '2x1 Hull • Fixed Front MG + Turreted Side Missiles';
        } else if (def.hullStyle === '2x1') {
          modeLine = '2x1 Hull • Turreted Mount';
        } else if (def.hullStyle === 'heavy_cannon') {
          modeLine = 'Heavy Cannon • Turreted Remote-Detonation AoE';
        } else if (def.hullStyle === 'tiger') {
          modeLine = 'Heavy Boxy Hull • Turreted 8.8 cm KwK 36 Cannon';
        } else if (def.hullStyle === 't34') {
          modeLine = 'Sloped Armor Hull • Turreted 85mm ZiS-S-53 Cannon';
        } else if (def.hullStyle === 'siege_tank') {
          modeLine = 'Terran Articulated Quad-Pod Hull • Twin 90mm Smoothbore Cannons';
        } else if (def.weaponType === 'bulldozer_blade' || def.hullStyle === 'bulldozer') {
          modeLine = 'Industrial Dozer Hull • Articulated Front Plow (Click to Toggle UP/DOWN)';
        }
        const detailLines = [
          `<div>Armor: <b>${fmtNum(stats.hp)} HP</b> • Speed: <b>${fmtNum(stats.speed)}</b></div>`
        ];
        if (stats.secondaryDamage != null && stats.secondaryFireRate != null) {
          detailLines.push(`<div>Front MG: <b>${fmtNum(stats.damage)}</b> dmg @ <b>${rateOutOf10}/10</b> (${stats.fireRate}/s)</div>`);
          detailLines.push(`<div>Side Missiles: <b>${fmtNum(stats.secondaryDamage)}</b> dmg @ <b>${secRateOutOf10}/10</b> (${stats.secondaryFireRate}/s)${def.missileStagger ? `, staggered ${def.missileStagger}s` : ''}</div>`);
        } else if (def.weaponType === 'side_artillery') {
          detailLines.push(`<div>Side Artillery: <b>2 x ${def.projectilesPerBarrel || 5}</b> spread rounds @ <b>${fmtNum(stats.damage)}</b> dmg each</div>`);
        } else if (def.weaponType === 'quad_homing') {
          detailLines.push(`<div>Homing Salvo: <b>${def.missileCount || 4}</b> tracking missiles @ <b>${fmtNum(stats.damage)}</b> dmg${def.missileStagger ? `, staggered ${def.missileStagger}s` : ''}</div>`);
        } else if (def.weaponType === 'side_heavy_mg') {
          detailLines.push(`<div>Twin Side Heavy MGs: <b>${fmtNum(stats.damage)}</b> dmg/bullet @ <b>${rateOutOf10}/10</b> (${stats.fireRate}/s)</div>`);
        } else if (def.weaponType === 'detonator_cannon') {
          detailLines.push(`<div>Detonator Charge: up to <b>${fmtNum(stats.damage)}</b> center AoE dmg (radius ${def.splashRadius || 2.4}, speed ${def.projectileSpeed || 5.8})</div>`);
        } else if (def.weaponType === 'bulldozer_blade') {
          detailLines.push(`<div>Ramming Plow: <b>${fmtNum(stats.damage)}</b> dmg + knockback • <b>50%</b> front reflect (DOWN)</div>`);
          detailLines.push(`<div>Speed Modes: <b>${fmtNum(+(stats.speed * 2.0).toFixed(2))}</b> (UP) / <b>${fmtNum(+(stats.speed * 0.9).toFixed(2))}</b> (DOWN)</div>`);
        } else {
          detailLines.push(`<div>Main Armament: <b>${fmtNum(stats.damage)}</b> dmg @ <b>${rateOutOf10}/10</b> (${stats.fireRate}/s)</div>`);
        }
        if (stats.isSheetTest) {
          detailLines.push(`<div>Shot Spd: <b>${stats.shotSpeedRaw}x</b> • Turn: <b>${stats.turningSpeedRaw}</b> • Crit: <b>${Math.round(stats.critChance * 100)}%</b> (<b>${stats.critDamage}x</b>)</div>`);
          detailLines.push(`<div>Damage Reduction: <b>${Math.round(stats.damageReduction * 100)}%</b> • Reflect: <b>${Math.round(stats.reflectionChance * 100)}%</b></div>`);
        }
        const btnOpenTT = document.getElementById('btn-open-tech-tree');
        if (btnOpenTT) btnOpenTT.style.setProperty('display', def.unlockKills ? 'none' : 'inline-flex', 'important');
        const infoCardEl = document.querySelector('#screen-hangar .tp-tank-info-card');
        if (infoCardEl) infoCardEl.classList.remove('top-center');
        const leftTechPanel = document.getElementById('tp-left-tech-panel');
        if (leftTechPanel) {
          leftTechPanel.style.display = def.unlockKills ? 'none' : 'flex';
          const eqListEl = document.getElementById('tp-equipped-list');
          if (eqListEl && !def.unlockKills) {
            eqListEl.innerHTML = '';
            const tt = window.BTW.TechTrees;
            const catalog = (window.BTW.Data && window.BTW.Data.UPGRADES) || {};
            const instCatalog = (tt && tt.INSTALLABLE_EFFECTS) || [];
            const installedByNode = (this.saveData && this.saveData.installedEffectsByNode) || {};
            const slots = [
              { sub: 'gun', label: 'GUN' },
              { sub: 'armor', label: 'ARMOR' },
              { sub: 'turret', label: 'TURRET' },
              { sub: 'engine', label: 'ENGINE' },
              { sub: 'tread', label: 'TREAD' }
            ];
            for (const sl of slots) {
              const partId = stats.parts && stats.parts[sl.sub];
              const node = (tt && tt.NODE_MAP && tt.NODE_MAP[partId]) || catalog[partId];
              const partName = (node && node.name) || partId || 'Standard';
              const ns = (node && (node.stats || node.sheetStats)) || {};
              const effId = installedByNode[partId];
              const effDef = effId ? instCatalog.find((e) => e.id === effId) : null;
              const statLines = [];
              if (sl.sub === 'gun') {
                if (ns.damage != null) statLines.push(`${ns.damage} DMG`);
                if (ns.fireRate != null) statLines.push(`${ns.fireRate}/s${ns.shotSpeed && ns.shotSpeed !== 1 ? ` • ${ns.shotSpeed}x` : ''}`);
              } else if (sl.sub === 'armor') {
                const line1 = [];
                if (ns.health) line1.push(`+${ns.health} HP`);
                if (ns.damageReduction) line1.push(`${Math.round(ns.damageReduction * 100)}% DR`);
                if (line1.length) statLines.push(line1.join(' • '));
                const line2 = [];
                if (ns.reflectionChance) line2.push(`${Math.round(ns.reflectionChance * 100)}% REFL`);
                if (ns.speedPct) line2.push(`${ns.speedPct > 0 ? '+' : ''}${ns.speedPct}% SPD`);
                if (line2.length) statLines.push(line2.join(' • '));
              } else if (sl.sub === 'turret') {
                const line1 = [];
                if (ns.damage) line1.push(`+${ns.damage} DMG`);
                if (ns.critChance) line1.push(`${Math.round(ns.critChance * 100)}% CRIT`);
                if (line1.length) statLines.push(line1.join(' • '));
                if (ns.critDamage) statLines.push(`+${Math.round(ns.critDamage * 100)}% CD`);
              } else if (sl.sub === 'engine') {
                if (ns.speed != null) statLines.push(`+${ns.speed} SPD`);
                if (ns.health) statLines.push(`+${ns.health} HP`);
              } else if (sl.sub === 'tread') {
                if (ns.speed != null) statLines.push(`+${ns.speed} SPD`);
              }
              if (effDef) statLines.push(`<span style="color:#4cd964;">★ ${effDef.name}</span>`);
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'tp-equipped-item';
              btn.title = `Open ${sl.label} Tech Tree`;
              btn.innerHTML = `
                <div class="tp-equipped-left">
                  <span class="tp-equipped-slot">${sl.label}</span>
                  <span class="tp-equipped-name">${partName}</span>
                </div>
                <div class="tp-equipped-stats">${statLines.map((l) => `<span>${l}</span>`).join('')}</div>
              `;
              btn.addEventListener('click', () => {
                window.BTW.Audio.uiClick();
                this.openTechTreeModal(sl.sub);
              });
              eqListEl.appendChild(btn);
            }
          }
        }
        if (def.unlockKills) {
          const reqKills = def.unlockKills || 500;
          const gotUnlockKills = this.getAiTankKills(def);
          const unlockPct = Math.max(0, Math.min(100, Math.round((gotUnlockKills / reqKills) * 100)));
          const useKills = this.getAiTankUseKills(def.id);
          detailLines.push(
            `<div style="margin-top:6px; padding-top:6px; border-top:1px solid #334155;">` +
              `<div style="display:flex; justify-content:space-between; font-size:10.5px; font-weight:800; color:${isUnlocked ? '#4cd964' : '#ffd54f'};">` +
                `<span>UNLOCK REQ</span><span>${gotUnlockKills} / ${reqKills} KILLS</span>` +
              `</div>` +
              `<div style="width:100%; height:5px; background:#0f172a; border-radius:4px; overflow:hidden; margin:3px 0 6px 0;">` +
                `<div style="width:${unlockPct}%; height:100%; background:${isUnlocked ? '#4cd964' : '#ffd54f'};"></div>` +
              `</div>` +
              (def.specialUpgrade
                ? (() => {
                    const sp = def.specialUpgrade;
                    const spReq = sp.reqKills || 25;
                    const spGot = Math.min(spReq, useKills);
                    const spUnlocked = useKills >= spReq;
                    return `<div style="margin-top:6px; padding:5px 7px; border-radius:5px; background:rgba(15,23,42,0.75); border:1px solid ${spUnlocked ? '#4cd964' : '#334155'};">` +
                      `<div style="display:flex; justify-content:space-between; font-size:10px; font-weight:800; color:${spUnlocked ? '#4cd964' : '#fbbf24'};">` +
                        `<span>★ ${sp.name}</span><span>${spUnlocked ? 'UNLOCKED ✓' : `${spGot}/${spReq} KILLS`}</span>` +
                      `</div>` +
                      `<div style="font-size:9.5px; color:#cbd5e1; margin-top:2px;">${sp.desc}</div>` +
                    `</div>`;
                  })()
                : '') +
            `</div>`
          );
        }
        specsEl.innerHTML = `<div class="spec-mode">${modeLine}</div>${detailLines.join('')}`;
        if (def.unlockKills) {
          const curVar = this.getSelectedAiVariant(def);
          const vKeys = ['stock', 'chobham', 'deflector', 'overbore', 'rotary', 'siege_bore', 'recon_optics', 'turbo_drive', 'regen_core'];
          const varWrap = document.createElement('div');
          varWrap.style.cssText = 'margin-top:8px; padding-top:6px; border-top:1px solid #334155;';
          varWrap.innerHTML = '<div style="font-size:10px; font-weight:800; color:#ffd54f; margin-bottom:5px; letter-spacing:0.5px;">AI VARIANTS (6 KILLS EACH)</div><div style="display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:6px;"></div>';
          const gridEl = varWrap.querySelector('div:last-child');
          for (const vk of vKeys) {
            const vm = this.getAiVariantMeta(vk);
            const vUnlocked = this.isAiVariantUnlocked(def, vk);
            const kills = Math.min(6, this.getAiVariantKills(def, vk));
            const pct = Math.max(0, Math.min(100, Math.round((kills / 6) * 100)));
            const thumbUrl = this.getEnemyTankThumbnail(`ai_var_${def.id}_${vk}`, def, vk, vm);
            const isActive = isUnlocked && curVar === vk;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.disabled = !isUnlocked || !vUnlocked;
            btn.title = `${vm.label} (${kills}/6 kills)${vm.effect ? ' — ' + vm.effect : ''}`;
            btn.style.cssText = `position:relative; width:100%; aspect-ratio:16 / 10; padding:0; border-radius:5px; overflow:hidden; background:#0b1220; border:2px solid ${vUnlocked ? '#4cd964' : '#334155'}; ${isActive ? 'box-shadow:0 0 8px rgba(76,217,100,0.85);' : ''} cursor:${isUnlocked && vUnlocked ? 'pointer' : 'default'};`;
            btn.innerHTML = `
              ${thumbUrl ? `<img src="${thumbUrl}" alt="${vm.label}" style="width:100%; height:100%; object-fit:cover; display:block; ${vUnlocked ? '' : 'filter:grayscale(0.55) brightness(0.75);'} pointer-events:none;">` : ''}
              <div style="position:absolute; bottom:0; left:0; right:0; height:${pct}%; background:rgba(76, 217, 100, 0.36); border-top:${pct > 0 && pct < 100 ? '1px solid #4cd964' : 'none'}; pointer-events:none;"></div>
              <div style="position:absolute; bottom:1px; left:2px; right:2px; font-size:8.5px; font-weight:800; color:#f8fafc; text-shadow:0 1px 3px #000; text-align:center; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; pointer-events:none;">${vm.label}</div>
            `;
            if (isUnlocked && vUnlocked) {
              btn.addEventListener('click', () => {
                window.BTW.Audio.uiClick();
                this.setSelectedAiVariant(def.id, vk);
              });
            }
            gridEl.appendChild(btn);
          }
          specsEl.appendChild(varWrap);
        }
      }

      const buyBtn = document.getElementById('btn-buy-tank');
      const playRow = document.getElementById('play-buttons-row');
      if (def.unlockCampaignLevel && !this.isCampaignTankUnlocked(def) && !this.saveData.infiniteCoins) return;
      if (!this.isTankKillUnlocked(def)) return;
      const canAffordTank = this.saveData.infiniteCoins || this.saveData.coins >= def.cost;
      if (isUnlocked) {
        buyBtn.style.display = 'none';
        if (playRow) playRow.style.display = 'none';
      } else if (def.isPremium) {
        buyBtn.style.display = 'inline-flex';
        if (playRow) playRow.style.display = 'none';
        const frags = (this.saveData.tankFragments && this.saveData.tankFragments[def.id]) || 0;
        const canBuild = frags >= 5 || this.saveData.infiniteCoins;
        if (canBuild) {
          buyBtn.textContent = '⭐ ASSEMBLE TANK (5/5 FRAGMENTS)';
          buyBtn.className = 'btn btn-gold tp-unlock-btn';
          buyBtn.disabled = false;
        } else {
          buyBtn.textContent = `LOCKED (${frags}/5 FRAGMENTS)`;
          buyBtn.className = 'btn tp-unlock-btn';
          buyBtn.disabled = true;
        }
      } else {
        buyBtn.style.display = 'inline-flex';
        if (playRow) playRow.style.display = 'none';
        if (def.unlockCampaignLevel) {
          const bossCleared = this.isCampaignTankUnlocked(def);
          if (!bossCleared && !this.saveData.infiniteCoins) {
            buyBtn.textContent = `LOCKED (WORLD ${def.unlockWorld || Math.ceil(def.unlockCampaignLevel / 6)} BOSS • LVL ${def.unlockCampaignLevel})`;
            buyBtn.className = 'btn tp-unlock-btn';
            buyBtn.disabled = true;
          } else {
            buyBtn.className = 'btn btn-gold tp-unlock-btn';
            buyBtn.textContent = 'UNLOCK TANK (FREE)';
            buyBtn.disabled = false;
          }
        } else if (def.unlockKills && !this.isTankKillUnlocked(def)) {
          const kills = this.getAiTankKills(def);
          buyBtn.textContent = `LOCKED (${kills}/${def.unlockKills} KILLS)`;
          buyBtn.className = 'btn tp-unlock-btn';
          buyBtn.disabled = true;
        } else {
          buyBtn.className = 'btn btn-gold tp-unlock-btn';
          buyBtn.textContent = `ORDER TANK (${def.cost} COINS)`;
          buyBtn.disabled = !canAffordTank;
        }
      }

      const upListEl = document.getElementById('upgrade-list');
      const upSectionEl = document.querySelector('#screen-hangar .tp-upgrades-section');
      const upHeaderEl = document.querySelector('#screen-hangar .tp-upgrades-header');
      const upCardBoxEl = document.querySelector('#screen-hangar .tp-upgrades-card-box');
      if (upSectionEl) upSectionEl.classList.toggle('compact-upgrades', !def.unlockKills);
      const upTitleEl = document.querySelector('#screen-hangar .tp-upgrades-title');
      if (upTitleEl) upTitleEl.textContent = def.unlockKills ? 'COMBAT MASTERY' : 'UPGRADES';

      // AI Tanks: Stat-driven progress bars on right panel; Non-AI Tanks: Tech Tree & Equipped Parts on right panel (no per-tank upgrades)
      if (def.unlockKills) {
        if (upHeaderEl) upHeaderEl.style.display = 'flex';
        if (upCardBoxEl) upCardBoxEl.style.display = 'flex';
        if (upListEl) upListEl.style.display = 'flex';
        const sidePanelEl = document.getElementById('tp-upgrade-side-panel');
        if (sidePanelEl) {
          sidePanelEl.style.display = 'none';
          sidePanelEl.innerHTML = '';
        }
        if (upListEl) {
          upListEl.innerHTML = '';
          const masteryDefs = (window.BTW.Data && window.BTW.Data.AI_TANK_MASTERY_UPGRADES) || [];
          const statRec = this.getAiTankStatsRecord(def.id);
          for (const mDef of masteryDefs) {
            const val = Number(statRec[mDef.statKey]) || 0;
            const prog = this.getAiTankMasteryTier(val, mDef.thresholds);
            const item = document.createElement('div');
            item.className = 'upgrade-row tp-part-card';
            item.style.cssText = 'display:flex; flex-direction:column; gap:6px; cursor:default;';
            item.innerHTML = `
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; width:100%;">
                <div>
                  <div class="tp-part-name">${mDef.name}</div>
                  <div class="tp-archetype-tag" style="color:${mDef.color};">${mDef.statLabel.toUpperCase()} → ${mDef.upgradeLabel.toUpperCase()}</div>
                </div>
                <div style="text-align:right;">
                  <div class="tp-archetype-tag">${prog.maxed ? '<span class="tp-maxed-badge">MAXED ✓</span>' : `TIER ${prog.tier} / ${mDef.thresholds.length}`}</div>
                  <div style="font-size:11px; font-weight:800; color:#e2e8f0; margin-top:2px;">
                    ${mDef.formatBonus(prog.tier)}${!prog.maxed ? ` <span style="color:#4cd964; font-size:10px;">(Next ${mDef.formatStep()})</span>` : ''}
                  </div>
                </div>
              </div>
              <div style="width:100%;">
                <div style="display:flex; justify-content:space-between; font-size:10px; font-weight:700; color:#94a3b8; margin-bottom:3px;">
                  <span>${mDef.statLabel}</span>
                  <span style="color:#f8fafc;">${prog.maxed ? `${val.toLocaleString()} (MAX)` : `${val.toLocaleString()} / ${prog.nextThreshold.toLocaleString()}`}</span>
                </div>
                <div style="width:100%; height:7px; background:#0f172a; border:1px solid #334155; border-radius:4px; overflow:hidden;">
                  <div style="width:${prog.pct}%; height:100%; background:${mDef.color}; transition:width 0.25s ease;"></div>
                </div>
              </div>
            `;
            upListEl.appendChild(item);
          }
        }
      } else {
        if (upHeaderEl) upHeaderEl.style.display = 'none';
        if (upCardBoxEl) upCardBoxEl.style.display = 'none';
        if (upListEl) {
          upListEl.style.display = 'none';
          upListEl.innerHTML = '';
        }
        const sp = document.getElementById('tp-upgrade-side-panel');
        if (sp) sp.style.display = 'none';
      }
    },

    buyPreviewTank() {
      const def = this.getTankDef(this.previewTankId);
      if (!def) return;
      if (this.saveData.unlockedTanks.includes(def.id)) return;

      if (def.isPremium) {
        const frags = (this.saveData.tankFragments && this.saveData.tankFragments[def.id]) || 0;
        if (frags >= 5 || this.saveData.infiniteCoins) {
          this.assemblePremiumTank(def.id);
        }
        return;
      }

      if (def.unlockCampaignLevel && !this.isCampaignTankUnlocked(def) && !this.saveData.infiniteCoins) return;
      if (!this.isTankKillUnlocked(def)) return;
      const canAffordTank = this.saveData.infiniteCoins || this.saveData.coins >= def.cost;
      if (!canAffordTank) return;
      if (!this.saveData.infiniteCoins) {
        this.saveData.coins -= def.cost;
      }
      this.saveData.unlockedTanks.push(def.id);
      this.saveData.selectedTank = def.id;
      window.BTW.Audio.upgrade();
      this.save();
      if (this.net && this.net.inParty) this.net.broadcastMyPartyUpdate();
      this.renderHangarUI();
    },

    assemblePremiumTank(tankId) {
      const def = this.getTankDef(tankId);
      if (!def || !def.isPremium) return;
      if (this.saveData.unlockedTanks.includes(def.id)) return;

      this.saveData.unlockedTanks.push(def.id);
      this.saveData.selectedTank = def.id;
      this.previewTankId = def.id;
      window.BTW.Audio.victory();
      this.save();
      if (this.net && this.net.inParty) this.net.broadcastMyPartyUpdate();
      this.renderHangarUI();
    },

    resetTechTreeView() {
      this._ttUserPanned = false;
      const fitBoxEl = document.getElementById('tt-tree-fit-box');
      if (fitBoxEl) fitBoxEl.classList.remove('no-transition');
      if (this._ttFocusState) {
        this.ttZoom = this._ttFocusState.zoom;
        this.ttPanX = this._ttFocusState.panX;
        this.ttPanY = this._ttFocusState.panY;
      } else {
        this.ttZoom = 1;
        this.ttPanX = 0;
        this.ttPanY = 0;
      }
      this.applyTechTreeTransform();
    },

    computeTechTreeFocusView(sub, parts, owned, layout, posPx, totalW, fullH, baseScale, vpEl, CARD_W, CARD_H, HEADER_H) {
      const tt = window.BTW && window.BTW.TechTrees;
      if (!tt || !vpEl || !posPx) return { zoom: 1, panX: 0, panY: 0 };
      const subNodes = (tt.IDS_BY_SUBSYSTEM[sub] || []).map(id => tt.NODE_MAP[id]).filter(Boolean);
      if (!subNodes.length) return { zoom: 1, panX: 0, panY: 0 };

      const selId = this.selectedTechTreeNodeId;
      const selNode = selId && tt.NODE_MAP[selId] && tt.NODE_MAP[selId].subsystem === sub ? tt.NODE_MAP[selId] : null;
      const eqId = parts[sub];
      const eqNode = eqId && tt.NODE_MAP[eqId] && tt.NODE_MAP[eqId].subsystem === sub ? tt.NODE_MAP[eqId] : null;

      const focusIds = new Set();
      if (selNode) {
        focusIds.add(selNode.id);
        for (const reqId of (selNode.requires || [])) {
          if (posPx[reqId]) focusIds.add(reqId);
        }
        for (const n of subNodes) {
          if (Array.isArray(n.requires) && n.requires.includes(selNode.id)) {
            focusIds.add(n.id);
          }
        }
      } else {
        if (eqNode) {
          focusIds.add(eqNode.id);
          for (const n of subNodes) {
            if (Array.isArray(n.requires) && n.requires.includes(eqNode.id)) {
              focusIds.add(n.id);
            }
          }
        }
        for (const n of subNodes) {
          const isOwned = !!owned[n.id] || n.isDefault;
          if (!isOwned && tt.isNodeUnlocked(n.id, owned)) {
            focusIds.add(n.id);
            for (const reqId of (n.requires || [])) {
              if (posPx[reqId]) focusIds.add(reqId);
            }
          }
        }
        if (focusIds.size === 0 && subNodes[0]) {
          focusIds.add(subNodes[0].id);
        }
      }

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const id of focusIds) {
        const p = posPx[id];
        if (!p) continue;
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y + HEADER_H);
        maxX = Math.max(maxX, p.x + CARD_W);
        maxY = Math.max(maxY, p.y + HEADER_H + CARD_H);
      }
      if (!Number.isFinite(minX)) return { zoom: 1, panX: 0, panY: 0 };

      const pad = 28;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(totalW, maxX + pad);
      maxY = Math.min(fullH, maxY + pad);

      const boxW = Math.max(CARD_W + pad * 2, maxX - minX);
      const boxH = Math.max(CARD_H + pad * 2, maxY - minY);

      const inspVisible = !!(selNode);
      const inspReserve = (inspVisible && vpEl.clientWidth > 620) ? 285 : 0;
      const availFocusW = Math.max(220, vpEl.clientWidth - inspReserve - 24);
      const availFocusH = Math.max(180, vpEl.clientHeight - 24);

      const targetRawScale = Math.min(1.05, Math.max(baseScale, Math.min(availFocusW / boxW, availFocusH / boxH)));
      const zoom = Math.max(1, Math.min(2.8, +(targetRawScale / Math.max(0.05, baseScale)).toFixed(3)));

      const W0 = Math.floor(totalW * baseScale);
      const H0 = Math.floor(fullH * baseScale);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;

      const targetCenterOffsetX = -inspReserve / 2;
      const panX = +(targetCenterOffsetX - zoom * (cx * baseScale - W0 / 2)).toFixed(1);
      const panY = +(-(zoom * (cy * baseScale - H0 / 2))).toFixed(1);
      return { zoom, panX, panY };
    },

    applyTechTreeTransform() {
      const fitBoxEl = document.getElementById('tt-tree-fit-box');
      if (!fitBoxEl) return;
      const z = this.ttZoom || 1;
      const px = this.ttPanX || 0;
      const py = this.ttPanY || 0;
      fitBoxEl.style.transformOrigin = 'center center';
      fitBoxEl.style.transform = `translate(${px}px, ${py}px) scale(${z})`;
    },

    openTechTreeModal(subsystem) {
      const curDef = this.getTankDef(this.previewTankId || (this.saveData && this.saveData.selectedTank));
      if (curDef && curDef.unlockKills) return;
      const validSubs = ['gun', 'armor', 'turret', 'engine', 'tread', 'effects'];
      const curSub = subsystem || this.selectedSubsystemTab || 'gun';
      this.selectedTechTreeSub = validSubs.includes(curSub) ? curSub : 'gun';
      this.selectedTechTreeNodeId = null;
      this._ttUserPanned = true;
      this.ttZoom = 1;
      this.ttPanX = 0;
      this.ttPanY = 0;
      const fitBoxEl = document.getElementById('tt-tree-fit-box');
      if (fitBoxEl) fitBoxEl.classList.add('no-transition');
      const modal = document.getElementById('modal-tech-tree');
      if (modal) modal.classList.add('active');
      const vp = document.getElementById('tt-tree-viewport');
      if (vp) { vp.scrollLeft = 0; vp.scrollTop = 0; }
      this.renderTechTreeModal();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          this.resetTechTreeView();
        });
      });
    },

    renderTechTreeEffectsTab(tankId) {
      const container = document.getElementById('tt-effects-view');
      const tt = window.BTW && window.BTW.TechTrees;
      if (!container || !tt) return;

      const catalog = tt.INSTALLABLE_EFFECTS || [];
      const effDesc = tt.EFFECT_DESCRIPTIONS || {};
      const ownedEffects = (this.saveData && this.saveData.ownedEffects) || {};
      if (!this.saveData.installedEffectsByNode) this.saveData.installedEffectsByNode = {};
      const installedByNode = this.saveData.installedEffectsByNode;
      const parts = this.getTankParts(tankId);
      const ownedParts = (this.saveData && this.saveData.parts && this.saveData.parts.owned) || {};
      const allNodes = Object.values(tt.NODE_MAP || {});

      const activeSlot = this.selectedEffectSlot || 'gun';
      this.selectedEffectSlot = activeSlot;

      const ownedNodes = allNodes
        .filter((n) => n && n.subsystem === activeSlot && (n.isDefault || n.tier === 1 || !!ownedParts[n.id]))
        .sort((a, b) => (a.tier || 0) - (b.tier || 0) || String(a.name).localeCompare(String(b.name)));

      let targetNodeId = this.selectedEffectTargetNodeId;
      if (!targetNodeId || !ownedNodes.some((n) => n.id === targetNodeId)) {
        targetNodeId = (parts[activeSlot] && ownedNodes.some((n) => n.id === parts[activeSlot]))
          ? parts[activeSlot]
          : (ownedNodes[0] ? ownedNodes[0].id : null);
      }
      this.selectedEffectTargetNodeId = targetNodeId;

      const coins = (this.saveData && this.saveData.coins) || 0;
      const infCoins = !!(this.saveData && this.saveData.infiniteCoins);

      const slotButtonsHtml = ['gun', 'armor', 'turret', 'engine', 'tread'].map((s) => {
        const eqId = parts[s];
        const instId = eqId ? installedByNode[eqId] : null;
        const instDef = instId ? catalog.find((x) => x.id === instId) : null;
        const badge = instDef ? ` (${instDef.effectName})` : ' (Empty)';
        return `<button type="button" class="tt-effect-slot-btn${s === activeSlot ? ' active' : ''}" data-eff-slot="${s}">${s.toUpperCase()}${badge}</button>`;
      }).join('');

      const targetOptionsHtml = ownedNodes.map((n) => {
        const eqTag = (parts[activeSlot] === n.id) ? ' [Equipped]' : '';
        const nEffId = installedByNode[n.id];
        const nEff = nEffId ? catalog.find((x) => x.id === nEffId) : null;
        const effTag = nEff ? ` (${nEff.effectName})` : ' (Empty)';
        return `<option value="${n.id}"${n.id === targetNodeId ? ' selected' : ''}>${n.name}${eqTag}${effTag}</option>`;
      }).join('');

      const matching = catalog.filter((e) => e.subsystems.includes(activeSlot));
      const installedId = targetNodeId ? (installedByNode[targetNodeId] || null) : null;

      const cardsHtml = matching.map((ef) => {
        const isOwned = !!ownedEffects[ef.id];
        const isInstalledHere = installedId === ef.id;
        const desc = effDesc[ef.effectName] || '';
        const fitsLabel = `FITS: ${ef.subsystems.map((x) => x.toUpperCase()).join(', ')}`;

        let actionBtn = '';
        if (!isOwned) {
          const canBuy = infCoins || coins >= ef.buyCost;
          actionBtn = `<button type="button" class="btn btn-sm btn-gold" data-eff-buy="${ef.id}" ${canBuy ? '' : 'disabled'}>BUY (${ef.buyCost.toLocaleString()} COINS)</button>`;
        } else if (!targetNodeId) {
          actionBtn = `<button type="button" class="btn btn-sm" disabled>NO OWNED ITEM</button>`;
        } else if (isInstalledHere) {
          const canRemove = infCoins || coins >= ef.removeCost;
          actionBtn = `<button type="button" class="btn btn-sm btn-red" data-eff-remove="${ef.id}" ${canRemove ? '' : 'disabled'}>REMOVE (${ef.removeCost.toLocaleString()} COINS)</button>`;
        } else if (installedId) {
          actionBtn = `<button type="button" class="btn btn-sm" disabled title="Remove current effect from this item first">ITEM OCCUPIED</button>`;
        } else {
          actionBtn = `<button type="button" class="btn btn-sm btn-green" data-eff-install="${ef.id}">INSTALL (FREE)</button>`;
        }

        return (
          `<div class="tt-effect-card${isInstalledHere ? ' installed' : ''}">` +
            `<div class="tt-effect-card-title"><span>${ef.effectName}</span><span class="tt-effect-fit-tag">${fitsLabel}</span></div>` +
            `<div class="tt-effect-desc">${desc}</div>` +
            `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:4px;">` +
              `<span style="font-size:10px; font-weight:700; color:${isInstalledHere ? '#38ef7d' : (isOwned ? '#7dd3fc' : '#8fa6bf')};">${isInstalledHere ? 'INSTALLED' : (isOwned ? 'OWNED' : 'LOCKED')}</span>` +
              actionBtn +
            `</div>` +
          `</div>`
        );
      }).join('');

      container.innerHTML =
        `<div class="tt-effects-slots">` +
          `<span style="font-size:11px; font-weight:800; color:#8fa6bf; margin-right:4px;">ITEM TYPE:</span>` +
          slotButtonsHtml +
        `</div>` +
        `<div class="tt-effects-slots" style="padding-top:2px;">` +
          `<label for="tt-eff-target-node" style="font-size:11px; font-weight:800; color:#8fa6bf; margin-right:6px;">INSTALL ON ${activeSlot.toUpperCase()}:</label>` +
          `<select id="tt-eff-target-node" style="background:#0f1722; color:#eaf4ff; border:1px solid #304760; border-radius:4px; padding:4px 8px; font-size:12px; font-weight:700; min-width:220px;">${targetOptionsHtml}</select>` +
        `</div>` +
        `<div class="tt-effects-grid">${cardsHtml || '<div style="grid-column:1/-1; padding:18px; color:#8fa6bf; font-size:12px;">No installable effects fit this item type.</div>'}</div>`;

      container.querySelectorAll('[data-eff-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          this.selectedEffectSlot = btn.getAttribute('data-eff-slot') || 'gun';
          this.selectedEffectTargetNodeId = null;
          this.renderTechTreeModal();
        });
      });

      const targetSelect = container.querySelector('#tt-eff-target-node');
      if (targetSelect) {
        targetSelect.addEventListener('change', () => {
          window.BTW.Audio.uiClick();
          this.selectedEffectTargetNodeId = targetSelect.value || null;
          this.renderTechTreeModal();
        });
      }

      container.querySelectorAll('[data-eff-buy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const efId = btn.getAttribute('data-eff-buy');
          const ef = catalog.find((x) => x.id === efId);
          if (!ef) return;
          if (!infCoins && (this.saveData.coins || 0) < ef.buyCost) return;
          if (!infCoins) this.saveData.coins -= ef.buyCost;
          if (!this.saveData.ownedEffects) this.saveData.ownedEffects = {};
          this.saveData.ownedEffects[ef.id] = true;
          window.BTW.Audio.upgrade();
          this.save();
          this.renderHangarUI();
          this.renderTechTreeModal();
        });
      });

      container.querySelectorAll('[data-eff-install]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const efId = btn.getAttribute('data-eff-install');
          const ef = catalog.find((x) => x.id === efId);
          if (!ef || !targetNodeId || !this.saveData.ownedEffects || !this.saveData.ownedEffects[ef.id]) return;
          if (!ef.subsystems.includes(activeSlot)) return;
          if (installedByNode[targetNodeId]) return; // Must remove existing effect from this item first
          installedByNode[targetNodeId] = ef.id;
          window.BTW.Audio.uiClick();
          this.save();
          if (this.net && this.net.inParty) this.net.broadcastMyPartyUpdate();
          this.renderHangarUI();
          this.renderTechTreeModal();
        });
      });

      container.querySelectorAll('[data-eff-remove]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const efId = btn.getAttribute('data-eff-remove');
          const ef = catalog.find((x) => x.id === efId);
          if (!ef || !targetNodeId || installedByNode[targetNodeId] !== ef.id) return;
          if (!infCoins && (this.saveData.coins || 0) < ef.removeCost) return;
          if (!infCoins) this.saveData.coins -= ef.removeCost;
          delete installedByNode[targetNodeId];
          window.BTW.Audio.uiClick();
          this.save();
          if (this.net && this.net.inParty) this.net.broadcastMyPartyUpdate();
          this.renderHangarUI();
          this.renderTechTreeModal();
        });
      });
    },

    closeTechTreeModal() {
      const modal = document.getElementById('modal-tech-tree');
      if (modal) modal.classList.remove('active');
    },

    computeNodeTheoreticalDps(tankId, node) {
      if (!node || (node.subsystem !== 'gun' && node.subsystem !== 'turret')) return null;
      const tt = window.BTW && window.BTW.TechTrees;
      const sheetCfg = window.BTW && window.BTW.Data && window.BTW.Data.SHEET_TEST_CONFIG;
      const baseTs = (sheetCfg && sheetCfg.tankStats && sheetCfg.tankStats[tankId]) || {
        damageMult: 1.0,
        fireRateMult: 1.0,
        critChanceMult: 1.0,
        critDamageMult: 1.0
      };
      const up = this.getTankStatUpgrades(tankId);
      const tDef = this.getTankDef(tankId);
      const frags = (this.saveData && this.saveData.tankFragments && this.saveData.tankFragments[tankId]) || 0;
      const extraShards = (tDef && tDef.isPremium) ? Math.max(0, frags - 5) : 0;
      const shardMult = 1 + extraShards * 0.02;
      const ts = {
        damageMult: ((baseTs.damageMult || 1.0) + (up.damageMult || 0) * 0.10) * shardMult,
        fireRateMult: ((baseTs.fireRateMult || 1.0) + (up.fireRateMult || 0) * 0.08) * shardMult,
        critChanceMult: (baseTs.critChanceMult || 1.0) + (up.critMult || 0) * 0.20,
        critDamageMult: (baseTs.critDamageMult || 1.0) + (up.critMult || 0) * 0.15
      };
      const parts = this.getTankParts(tankId);
      let gunNode = node.subsystem === 'gun' ? node : (tt && tt.NODE_MAP[parts.gun]);
      let turretNode = node.subsystem === 'turret' ? node : (tt && tt.NODE_MAP[parts.turret]);
      const gunS = (gunNode && gunNode.stats) || { damage: 25, fireRate: 1.5 };
      const turretS = (turretNode && turretNode.stats) || { damage: 10, critChance: 0.01, critDamage: 0.20 };

      const damage = ((gunS.damage || 0) + (turretS.damage || 0)) * (ts.damageMult || 1.0);
      const fireRate = (gunS.fireRate || 1.5) * (ts.fireRateMult || 1.0);
      const critChance = Math.min(1.0, (turretS.critChance || 0) * (ts.critChanceMult || 1.0));
      const critDamage = (1.0 + (turretS.critDamage || 0)) * (ts.critDamageMult || 1.0);
      const expectedMult = 1.0 + critChance * (critDamage - 1.0);
      const dps = damage * fireRate * expectedMult;
      return {
        dps: +dps.toFixed(1),
        pairedName: node.subsystem === 'gun' ? (turretNode ? turretNode.name : 'Standard Turret') : (gunNode ? gunNode.name : 'Standard Gun')
      };
    },

    getTechNodeHighlightStats(node) {
      if (!node || !node.id) return [];
      const id = node.id;
      // Gun: Heavy/Pierce/T8 -> damage; Rapid/Ricochet -> fireRate; Assault/Elemental -> medium (none)
      if (id.startsWith('tt_gun_h_') || id.startsWith('tt_gun_p_') || id === 'tt_gun_t8') return ['damage'];
      if (id.startsWith('tt_gun_r_') || id.startsWith('tt_gun_ric_')) return ['fireRate'];
      // Armor: Overage -> health; Hardened -> damageReduction + reflectionChance; Makeshift -> speedPct; Regen -> medium (none)
      if (id.startsWith('tt_armor_ov_')) return ['health'];
      if (id.startsWith('tt_armor_hd_')) return ['damageReduction', 'reflectionChance'];
      if (id.startsWith('tt_armor_mk_')) return ['speedPct'];
      // Turret: Field/Streak -> damage; Crit/Randomizer -> critChance + critDamage; CritDmg -> critDamage; CritChance -> critChance; Stim -> medium (none)
      if (id.startsWith('tt_turret_fs_')) return ['damage'];
      if (id.startsWith('tt_turret_cr_') || id.startsWith('tt_turret_rnd_')) return ['critChance', 'critDamage'];
      if (id.startsWith('tt_turret_cd_')) return ['critDamage'];
      if (id.startsWith('tt_turret_cc_')) return ['critChance'];
      // Engine: Agility/Syphon/Evasion -> speed; Reactor/Overburner/Alloy -> health
      if (id.startsWith('tt_engine_ag_') || id.startsWith('tt_engine_sy_') || id.startsWith('tt_engine_ev_')) return ['speed'];
      if (id.startsWith('tt_engine_hv_') || id.startsWith('tt_engine_ob_') || id.startsWith('tt_engine_al_')) return ['health'];
      // Tread: Lightweight -> speed; Sidewall/Core -> medium (none)
      if (id.startsWith('tt_tread_lw_')) return ['speed'];
      return [];
    },

    formatTechNodeStats(node) {
      const s = (node && node.stats) || {};
      const hi = new Set(this.getTechNodeHighlightStats(node));
      const items = [];
      if (s.damage != null) items.push({ label: 'DMG', value: `${s.damage}`, highlight: hi.has('damage') });
      if (s.fireRate != null) items.push({ label: 'ROF', value: `${s.fireRate}/s`, highlight: hi.has('fireRate') });
      if (s.shotSpeed != null) items.push({ label: 'SHOT SPD', value: `${Math.round(s.shotSpeed * 100)}%`, highlight: hi.has('shotSpeed') });
      if (s.health != null) items.push({ label: 'HP', value: `${s.health}`, highlight: hi.has('health') });
      if (s.damageReduction != null) items.push({ label: 'DMG RED', value: `${Math.round(s.damageReduction * 100)}%`, highlight: hi.has('damageReduction') });
      if (s.reflectionChance != null) items.push({ label: 'REFLECT', value: `${+(s.reflectionChance * 100).toFixed(1)}%`, highlight: hi.has('reflectionChance') });
      if (s.critChance != null) items.push({ label: 'CRIT', value: `${Math.round(s.critChance * 100)}%`, highlight: hi.has('critChance') });
      if (s.critDamage != null) items.push({ label: 'C.DMG', value: `+${Math.round(s.critDamage * 100)}%`, highlight: hi.has('critDamage') });
      if (s.speed != null) items.push({ label: 'SPD', value: `+${s.speed}`, highlight: hi.has('speed') });
      if (s.speedPct != null && s.speedPct !== 0) items.push({ label: 'SPD', value: `${s.speedPct > 0 ? '+' : ''}${s.speedPct}%`, highlight: hi.has('speedPct') });
      return items;
    },

    renderTechTreeModal() {
      const tt = window.BTW && window.BTW.TechTrees;
      if (!tt || !tt.TREE_LAYOUT) return;

      const sub = this.selectedTechTreeSub || 'gun';
      const tankId = this.previewTankId || (this.saveData && this.saveData.selectedTank) || 'rookie';
      const def = this.getTankDef(tankId);
      const coins = (this.saveData && this.saveData.coins) || 0;
      const infCoins = !!(this.saveData && this.saveData.infiniteCoins);

      document.querySelectorAll('#tt-sub-tabs .tt-sub-tab').forEach(tab => {
        tab.classList.toggle('active', tab.getAttribute('data-sub') === sub);
      });

      const coinsEl = document.getElementById('tt-ui-coins');
      if (coinsEl) coinsEl.textContent = infCoins ? '∞' : coins.toLocaleString();

      const vpEl = document.getElementById('tt-tree-viewport');
      const inspEl = document.getElementById('tt-inspector-panel');
      const legEl = document.querySelector('#modal-tech-tree .tt-legend');
      const effEl = document.getElementById('tt-effects-view');

      if (sub === 'effects') {
        const titleEl = document.getElementById('tt-modal-title');
        if (titleEl) titleEl.textContent = `EFFECTS WORKSHOP — ${(def && def.name) || tankId.toUpperCase()}`;
        const dpsRefEl = document.getElementById('tt-dps-ref');
        if (dpsRefEl) dpsRefEl.textContent = 'Buy effects with coins, install onto compatible item slots for FREE, and pay coins to remove.';
        if (vpEl) vpEl.style.display = 'none';
        if (inspEl) inspEl.style.display = 'none';
        if (legEl) legEl.style.display = 'none';
        if (effEl) {
          effEl.style.display = 'flex';
          this.renderTechTreeEffectsTab(tankId);
        }
        return;
      }

      if (vpEl) vpEl.style.display = '';
      if (legEl) legEl.style.display = '';
      if (effEl) effEl.style.display = 'none';

      const layout = tt.TREE_LAYOUT[sub];
      if (!layout) return;

      const parts = this.getTankParts(tankId);
      const owned = (this.saveData && this.saveData.parts && this.saveData.parts.owned) || {};

      const titleEl = document.getElementById('tt-modal-title');
      if (titleEl) titleEl.textContent = `${sub.toUpperCase()} TECH TREE — ${(def && def.name) || tankId.toUpperCase()}`;

      const dpsRefEl = document.getElementById('tt-dps-ref');
      if (dpsRefEl) {
        if (sub === 'gun') {
          const eqTurret = tt.NODE_MAP[parts.turret];
          dpsRefEl.textContent = `Theoretical DPS paired with equipped Turret: ${eqTurret ? eqTurret.name : 'Standard Turret'}`;
        } else if (sub === 'turret') {
          const eqGun = tt.NODE_MAP[parts.gun];
          dpsRefEl.textContent = `Theoretical DPS paired with equipped Gun: ${eqGun ? eqGun.name : 'Standard Gun'}`;
        } else {
          dpsRefEl.textContent = 'Select any unlocked node to unlock or equip it for this tank.';
        }
      }

      document.querySelectorAll('#tt-sub-tabs .tt-sub-tab').forEach(tab => {
        tab.classList.toggle('active', tab.getAttribute('data-sub') === sub);
      });

      this.renderTechTreeInspector(tankId, sub, parts, owned, coins, infCoins);

      const CARD_W = 258;
      const CARD_H = 94;
      const COL_GAP = 44;
      const ROW_GAP = 16;
      const PAD_X = 12;
      const PAD_Y = 10;

      const totalW = PAD_X * 2 + layout.cols * CARD_W + (layout.cols - 1) * COL_GAP;
      const totalH = PAD_Y * 2 + layout.rows * CARD_H + (layout.rows - 1) * ROW_GAP;
      const HEADER_H = 26;
      const fullH = totalH + HEADER_H;

      const fitBoxEl = document.getElementById('tt-tree-fit-box');
      const scalerEl = document.getElementById('tt-tree-scaler');
      let baseScale = 1;
      if (vpEl && fitBoxEl && scalerEl) {
        const availW = Math.max(200, vpEl.clientWidth - 14);
        const availH = Math.max(160, vpEl.clientHeight - 14);
        baseScale = Math.min(1, availW / totalW, availH / fullH);
        scalerEl.style.width = `${totalW}px`;
        scalerEl.style.height = `${fullH}px`;
        scalerEl.style.transform = `scale(${baseScale})`;
        fitBoxEl.style.width = `${Math.floor(totalW * baseScale)}px`;
        fitBoxEl.style.height = `${Math.floor(fullH * baseScale)}px`;
      }

      const headersEl = document.getElementById('tt-tier-headers');
      if (headersEl) {
        headersEl.style.width = `${totalW}px`;
        headersEl.innerHTML = '';
        for (let c = 0; c < layout.cols; c++) {
          const lbl = document.createElement('div');
          lbl.className = 'tt-tier-col-label';
          lbl.style.left = `${PAD_X + c * (CARD_W + COL_GAP)}px`;
          lbl.style.width = `${CARD_W}px`;
          lbl.textContent = `TIER ${c + 1}`;
          headersEl.appendChild(lbl);
        }
      }

      const canvasEl = document.getElementById('tt-tree-canvas');
      const svgEl = document.getElementById('tt-tree-svg');
      const nodesEl = document.getElementById('tt-tree-nodes');
      if (!canvasEl || !svgEl || !nodesEl) return;

      canvasEl.style.width = `${totalW}px`;
      canvasEl.style.height = `${totalH}px`;
      svgEl.setAttribute('width', String(totalW));
      svgEl.setAttribute('height', String(totalH));
      svgEl.setAttribute('viewBox', `0 0 ${totalW} ${totalH}`);
      svgEl.innerHTML = '';
      nodesEl.innerHTML = '';

      const subNodes = (tt.IDS_BY_SUBSYSTEM[sub] || []).map(id => tt.NODE_MAP[id]).filter(Boolean);
      const equippedId = parts[sub];
      const posPx = {};

      for (const node of subNodes) {
        const coord = layout.positions[node.id] || { col: (node.tier || 1) - 1, row: 0 };
        const x = PAD_X + coord.col * (CARD_W + COL_GAP);
        const y = PAD_Y + coord.row * (CARD_H + ROW_GAP);
        posPx[node.id] = { x, y, cx: x + CARD_W / 2, cy: y + CARD_H / 2, col: coord.col, row: coord.row };
      }

      this._ttFocusState = this.computeTechTreeFocusView(sub, parts, owned, layout, posPx, totalW, fullH, baseScale, vpEl, CARD_W, CARD_H, HEADER_H);
      if (!this._ttUserPanned) {
        this.ttZoom = this._ttFocusState.zoom;
        this.ttPanX = this._ttFocusState.panX;
        this.ttPanY = this._ttFocusState.panY;
      }
      this.applyTechTreeTransform();

      // Draw SVG left-to-right connectors with arrowheads and selected-lineage highlighting
      const SVG_NS = 'http://www.w3.org/2000/svg';
      const selNodeId = this.selectedTechTreeNodeId;
      const hasSelection = !!(selNodeId && posPx[selNodeId]);

      const defsEl = document.createElementNS(SVG_NS, 'defs');
      const markerColors = [
        { id: 'tt-arr-locked', color: '#52627a' },
        { id: 'tt-arr-avail', color: '#38bdf8' },
        { id: 'tt-arr-owned', color: '#22c55e' },
        { id: 'tt-arr-sel-in', color: '#ffcc33' },
        { id: 'tt-arr-sel-out', color: '#38bdf8' }
      ];
      for (const mc of markerColors) {
        const marker = document.createElementNS(SVG_NS, 'marker');
        marker.setAttribute('id', mc.id);
        marker.setAttribute('viewBox', '0 0 10 10');
        marker.setAttribute('refX', '8');
        marker.setAttribute('refY', '5');
        marker.setAttribute('markerWidth', '5.5');
        marker.setAttribute('markerHeight', '5.5');
        marker.setAttribute('orient', 'auto');
        const poly = document.createElementNS(SVG_NS, 'polygon');
        poly.setAttribute('points', '0,1.5 9,5 0,8.5');
        poly.setAttribute('fill', mc.color);
        marker.appendChild(poly);
        defsEl.appendChild(marker);
      }
      svgEl.appendChild(defsEl);

      for (const node of subNodes) {
        const dst = posPx[node.id];
        if (!dst || !node.requires || node.requires.length === 0) continue;
        const isNodeOwned = !!owned[node.id] || node.isDefault;
        const isNodeEquipped = equippedId === node.id;
        const isUnlocked = tt.isNodeUnlocked(node.id, owned);

        for (const reqId of node.requires) {
          const src = posPx[reqId];
          if (!src) continue;
          const x1 = src.x + CARD_W;
          const y1 = src.cy;
          const x2 = dst.x - 2;
          const y2 = dst.cy;
          const midX = (x1 + x2) / 2;

          const isIncomingToSel = hasSelection && node.id === selNodeId;
          const isOutgoingFromSel = hasSelection && reqId === selNodeId;

          const path = document.createElementNS(SVG_NS, 'path');
          if (dst.col - src.col > 1) {
            const laneY = src.y - ROW_GAP * 0.5;
            const c1x = x1 + COL_GAP * 0.5;
            const c2x = x2 - COL_GAP * 0.5;
            path.setAttribute('d', `M ${x1} ${y1} C ${c1x} ${y1}, ${x1 + 12} ${laneY}, ${c1x} ${laneY} L ${c2x} ${laneY} C ${x2 - 12} ${laneY}, ${c2x} ${y2}, ${x2} ${y2}`);
          } else {
            path.setAttribute('d', `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`);
          }
          path.setAttribute('fill', 'none');
          let stroke = '#52627a';
          let strokeWidth = '2.2';
          let markerId = 'tt-arr-locked';
          let opacity = hasSelection ? '0.35' : '0.9';

          if (isIncomingToSel) {
            stroke = '#ffcc33';
            strokeWidth = '3.6';
            markerId = 'tt-arr-sel-in';
            opacity = '1';
          } else if (isOutgoingFromSel) {
            stroke = '#38bdf8';
            strokeWidth = '3.2';
            markerId = 'tt-arr-sel-out';
            opacity = '1';
          } else if (isNodeEquipped) {
            stroke = '#22c55e';
            strokeWidth = '3.0';
            markerId = 'tt-arr-owned';
          } else if (isNodeOwned) {
            stroke = '#2b8a57';
            strokeWidth = '2.6';
            markerId = 'tt-arr-owned';
          } else if (isUnlocked) {
            stroke = '#38bdf8';
            strokeWidth = '2.4';
            markerId = 'tt-arr-avail';
          }
          path.setAttribute('stroke', stroke);
          path.setAttribute('stroke-width', strokeWidth);
          path.setAttribute('stroke-opacity', opacity);
          path.setAttribute('marker-end', `url(#${markerId})`);
          if (!isUnlocked && !isNodeOwned && !isIncomingToSel && !isOutgoingFromSel) {
            path.setAttribute('stroke-dasharray', '6 4');
          }
          svgEl.appendChild(path);
        }
      }

      // Render Node Cards
      for (const node of subNodes) {
        const pos = posPx[node.id];
        if (!pos) continue;
        const isOwned = !!owned[node.id] || node.isDefault;
        const isEquipped = equippedId === node.id;
        const isUnlocked = tt.isNodeUnlocked(node.id, owned);
        const cost = node.cost || 0;
        const canAfford = infCoins || coins >= cost;

        let stateClass = 'locked';
        let statusText = 'LOCKED';
        if (isEquipped) {
          stateClass = 'equipped';
          statusText = 'EQUIPPED';
        } else if (isOwned) {
          stateClass = 'owned';
          statusText = '';
        } else if (isUnlocked) {
          stateClass = 'available';
          statusText = `${cost} C`;
        }

        const card = document.createElement('div');
        const isInspecting = this.selectedTechTreeNodeId === node.id;
        card.className = `tt-node ${stateClass}${isInspecting ? ' inspecting' : ''}`;
        card.style.left = `${pos.x}px`;
        card.style.top = `${pos.y}px`;
        card.style.width = `${CARD_W}px`;
        card.style.height = `${CARD_H}px`;
        if (node.desc) card.title = node.desc;

        const statsItems = this.formatTechNodeStats(node);
        const dpsInfo = this.computeNodeTheoreticalDps(tankId, node);
        const dpsTopHtml = dpsInfo ? `<span class="tt-node-dps-top" title="Theoretical DPS: ${dpsInfo.dps}">DPS ${dpsInfo.dps}</span>` : '';
        const statsHtml = statsItems.map((st, idx) =>
          `<div class="tt-stat-item${idx % 2 === 1 ? ' right' : ''}${st.highlight ? ' highlight' : ''}" title="${st.label}: ${st.value}">${st.value}</div>`
        ).join('');
        const statusHtml = statusText ? `<span class="tt-node-status">${statusText}</span>` : '';
        const effectsHtml = (node.effects && node.effects.length > 0)
          ? node.effects.map(e => `<span class="tt-effect-pill" title="${(tt.EFFECT_DESCRIPTIONS[e] || '').replace(/"/g, '&quot;')}"><span class="tt-effect-dot"></span>${e}</span>`).join('')
          : '';

        card.innerHTML = `
          <div class="tt-node-top">
            <span class="tt-node-tier">T${node.tier}</span>
            ${dpsTopHtml}
          </div>
          <div class="tt-node-name" title="${node.name}">${node.name}</div>
          <div class="tt-node-stats">${statsHtml}</div>
          <div class="tt-node-footer">
            <div class="tt-node-effects">${effectsHtml}</div>
            ${statusHtml}
          </div>
        `;

        card.addEventListener('click', () => {
          if (this._ttJustDragged) {
            this._ttJustDragged = false;
            return;
          }
          if (this.selectedTechTreeNodeId !== node.id) {
            window.BTW.Audio.uiClick();
            this.selectedTechTreeNodeId = node.id;
            this._ttUserPanned = false;
            const fitBoxEl = document.getElementById('tt-tree-fit-box');
            if (fitBoxEl) fitBoxEl.classList.remove('no-transition');
            this.renderTechTreeModal();
            return;
          }
          if (isOwned && !isEquipped) {
            window.BTW.Audio.uiClick();
            this.equipPart(node.id);
            this.renderTechTreeModal();
            return;
          }
          if (isUnlocked && !isOwned) {
            if (!canAfford) {
              window.BTW.Audio.uiClick();
              return;
            }
            this.orderPart(node.id);
            this.renderTechTreeModal();
            return;
          }
          window.BTW.Audio.uiClick();
          this.selectedTechTreeNodeId = null;
          this.renderTechTreeModal();
        });

        nodesEl.appendChild(card);
      }
    },

    renderTechTreeInspector(tankId, sub, parts, owned, coins, infCoins) {
      const panel = document.getElementById('tt-inspector-panel');
      if (!panel) return;
      const tt = window.BTW && window.BTW.TechTrees;
      const selId = this.selectedTechTreeNodeId;
      const node = selId && tt && tt.NODE_MAP[selId];
      if (!node || node.subsystem !== sub) {
        panel.style.display = 'none';
        panel.innerHTML = '';
        return;
      }

      const eqId = parts[sub];
      const eqNode = (tt && tt.NODE_MAP[eqId]) || node;
      const isOwned = !!owned[node.id] || node.isDefault;
      const isEquipped = eqId === node.id;
      const isUnlocked = tt.isNodeUnlocked(node.id, owned);
      const cost = node.cost || 0;
      const canAfford = infCoins || coins >= cost;

      const s = node.stats || {};
      const es = eqNode.stats || {};
      const fmtDelta = (d, suffix = '', decimals = 1) => {
        const rounded = +d.toFixed(decimals);
        if (Math.abs(rounded) < 1e-6) return { text: `(0${suffix})`, cls: 'zero' };
        return { text: `(${rounded > 0 ? '+' : ''}${rounded}${suffix})`, cls: rounded > 0 ? 'pos' : 'neg' };
      };

      const rows = [];
      if (s.damage != null) rows.push({ lbl: 'DMG', val: `${s.damage}`, d: fmtDelta((s.damage || 0) - (es.damage || 0), '', 2) });
      if (s.fireRate != null) rows.push({ lbl: 'ROF', val: `${s.fireRate}/s`, d: fmtDelta((s.fireRate || 0) - (es.fireRate || 0), '/s', 2) });
      if (s.shotSpeed != null) rows.push({ lbl: 'SHOT SPD', val: `${Math.round(s.shotSpeed * 100)}%`, d: fmtDelta(Math.round(((s.shotSpeed || 0) - (es.shotSpeed || 0)) * 100), '%', 0) });
      if (s.health != null) rows.push({ lbl: 'HP', val: `${s.health}`, d: fmtDelta((s.health || 0) - (es.health || 0), '', 0) });
      if (s.damageReduction != null) rows.push({ lbl: 'DMG RED', val: `${Math.round(s.damageReduction * 100)}%`, d: fmtDelta(Math.round(((s.damageReduction || 0) - (es.damageReduction || 0)) * 100), '%', 0) });
      if (s.reflectionChance != null) rows.push({ lbl: 'REFLECT', val: `${+(s.reflectionChance * 100).toFixed(1)}%`, d: fmtDelta(+(((s.reflectionChance || 0) - (es.reflectionChance || 0)) * 100).toFixed(1), '%', 1) });
      if (s.critChance != null) rows.push({ lbl: 'CRIT', val: `${Math.round(s.critChance * 100)}%`, d: fmtDelta(Math.round(((s.critChance || 0) - (es.critChance || 0)) * 100), '%', 0) });
      if (s.critDamage != null) rows.push({ lbl: 'CRIT DMG', val: `+${Math.round(s.critDamage * 100)}%`, d: fmtDelta(Math.round(((s.critDamage || 0) - (es.critDamage || 0)) * 100), '%', 0) });
      if (s.speed != null) rows.push({ lbl: 'SPD', val: `+${s.speed}`, d: fmtDelta((s.speed || 0) - (es.speed || 0), '', 2) });
      if (s.speedPct != null) rows.push({ lbl: 'SPD%', val: `${s.speedPct > 0 ? '+' : ''}${s.speedPct}%`, d: fmtDelta((s.speedPct || 0) - (es.speedPct || 0), '%', 1) });

      const selDps = this.computeNodeTheoreticalDps(tankId, node);
      const eqDps = this.computeNodeTheoreticalDps(tankId, eqNode);
      if (selDps && eqDps) {
        rows.push({ lbl: 'DPS', val: `${selDps.dps}`, d: fmtDelta(selDps.dps - eqDps.dps, '', 1) });
      }

      const statsHtml = rows.map(r => `
        <div class="tt-insp-stat">
          <span class="tt-insp-lbl">${r.lbl}:</span>
          <span class="tt-insp-val">${r.val}</span>
          <span class="tt-insp-delta ${r.d.cls}">${r.d.text}</span>
        </div>
      `).join('');

      const effectsHtml = (node.effects && node.effects.length > 0)
        ? `<div class="tt-insp-effects">${node.effects.map(e => `${e}: ${tt.EFFECT_DESCRIPTIONS[e] || ''}`).join(' • ')}</div>`
        : '';

      let actionHtml = '';
      if (isEquipped) {
        actionHtml = `<span class="btn btn-sm btn-green" style="pointer-events:none;">EQUIPPED</span>`;
      } else if (isOwned) {
        actionHtml = `<button id="btn-tt-confirm-action" class="btn btn-sm btn-green">EQUIP</button>`;
      } else if (isUnlocked) {
        actionHtml = `<button id="btn-tt-confirm-action" class="btn btn-sm ${canAfford ? 'btn-gold' : ''}" ${canAfford ? '' : 'disabled style="opacity:0.5;cursor:not-allowed;"'}>${canAfford ? `CONFIRM UNLOCK (${cost} C)` : `NEED ${cost} C`}</button>`;
      } else {
        const reqNames = (node.requires || []).map(r => (tt.NODE_MAP[r] && tt.NODE_MAP[r].name) || r).join(node.reqMode === 'ANY' ? ' or ' : ' + ');
        actionHtml = `<span class="tt-insp-sub" style="color:#f87171;">Requires: ${reqNames}</span>`;
      }

      panel.style.display = 'flex';
      panel.innerHTML = `
        <div class="tt-insp-head">
          <div class="tt-insp-title-row">
            <span class="tt-node-tier">T${node.tier}</span>
            <span class="tt-insp-name">${node.name}</span>
          </div>
          <button type="button" class="tp-side-panel-close" id="btn-tt-close-inspector" title="Close">✕</button>
        </div>
        <div class="tt-insp-sub">vs Equipped: ${eqNode.name}</div>
        <div class="tt-insp-stats">${statsHtml}</div>
        ${effectsHtml}
        <div class="tt-insp-actions">${actionHtml}</div>
      `;

      const closeInspBtn = document.getElementById('btn-tt-close-inspector');
      if (closeInspBtn) {
        closeInspBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.BTW.Audio.uiClick();
          this.selectedTechTreeNodeId = null;
          this.renderTechTreeModal();
        });
      }
      const actionBtn = document.getElementById('btn-tt-confirm-action');
      if (actionBtn) {
        actionBtn.addEventListener('click', () => {
          if (isOwned && !isEquipped) {
            window.BTW.Audio.uiClick();
            this.equipPart(node.id);
            this.renderTechTreeModal();
          } else if (isUnlocked && !isOwned && canAfford) {
            this.orderPart(node.id);
            this.renderTechTreeModal();
          }
        });
      }
    },

    addTankFragment(tankId, count = 1) {
      if (!this.saveData) return 0;
      if (!this.saveData.tankFragments) {
        this.saveData.tankFragments = {};
      }
      const cur = this.saveData.tankFragments[tankId] || 0;
      const next = Math.min(999, cur + count);
      this.saveData.tankFragments[tankId] = next;
      this.save();
      return next;
    },

    getAiVariantMeta(vKey) {
      const MAP = {
        stock:        { label: 'STOCK',        effect: 'Standard Issue', dmgMult: 1.00, frMult: 1.00, spdMult: 1.00, shotSpdMult: 1.00, drAdd: 0,    reflAdd: 0,    bounceAdd: 0, splashAdd: 0,    repairCore: false },
        chobham:      { label: 'CHOBHAM',      effect: '+14% Armor DR',  dmgMult: 1.00, frMult: 1.00, spdMult: 1.00, shotSpdMult: 1.00, drAdd: 0.14, reflAdd: 0,    bounceAdd: 0, splashAdd: 0,    repairCore: false, turretPart: 'turret_titan', enginePart: 'engine_armored' },
        deflector:    { label: 'DEFLECTOR',    effect: '+14% Deflect & +1 Bounce', dmgMult: 1.00, frMult: 1.00, spdMult: 1.00, shotSpdMult: 1.00, drAdd: 0, reflAdd: 0.14, bounceAdd: 1, splashAdd: 0, repairCore: false, turretPart: 'turret_aegis' },
        overbore:     { label: 'OVERBORE',     effect: '+6% DMG, +32% Shot Spd', dmgMult: 1.06, frMult: 1.00, spdMult: 1.00, shotSpdMult: 1.32, drAdd: 0, reflAdd: 0, bounceAdd: 0, splashAdd: 0, repairCore: false, gunPart: 'gun_stalker' },
        rotary:       { label: 'ROTARY',       effect: '+24% Fire Rate, -12% DMG', dmgMult: 0.88, frMult: 1.24, spdMult: 1.00, shotSpdMult: 1.00, drAdd: 0, reflAdd: 0, bounceAdd: 0, splashAdd: 0, repairCore: false, gunPart: 'gun_vulcan' },
        siege_bore:   { label: 'SIEGE BORE',   effect: '+8% DMG, 1.35 AoE Splash', dmgMult: 1.08, frMult: 0.85, spdMult: 1.00, shotSpdMult: 1.00, drAdd: 0, reflAdd: 0, bounceAdd: 0, splashAdd: 1.35, repairCore: false, gunPart: 'gun_howitzer' },
        recon_optics: { label: 'RECON OPTICS', effect: '+10% Move Spd',  dmgMult: 1.00, frMult: 1.00, spdMult: 1.10, shotSpdMult: 1.00, drAdd: 0,    reflAdd: 0,    bounceAdd: 0, splashAdd: 0,    repairCore: false, turretPart: 'turret_recon' },
        turbo_drive:  { label: 'TURBO DRIVE',  effect: '+20% Move Spd',  dmgMult: 1.00, frMult: 1.00, spdMult: 1.20, shotSpdMult: 1.00, drAdd: 0,    reflAdd: 0,    bounceAdd: 0, splashAdd: 0,    repairCore: false, enginePart: 'engine_turbo' },
        regen_core:   { label: 'REPAIR CORE',  effect: '2.5%/s Field Regen', dmgMult: 1.00, frMult: 1.00, spdMult: 1.00, shotSpdMult: 1.00, drAdd: 0, reflAdd: 0,    bounceAdd: 0, splashAdd: 0,    repairCore: true }
      };
      return MAP[vKey] || MAP.stock;
    },

    getAiVariantKills(def, vKey) {
      if (!def || !Array.isArray(def.unlockEnemyCodes)) return 0;
      const killLog = (this.saveData && this.saveData.enemyKillLog) || {};
      let sum = 0;
      for (const code of def.unlockEnemyCodes) {
        sum += (Number(killLog[`${code}__${vKey}`]) || 0);
      }
      return sum;
    },

    isAiVariantUnlocked(def, vKey) {
      if (!def || !def.unlockKills) return false;
      if (!this.saveData || !Array.isArray(this.saveData.unlockedTanks) || !this.saveData.unlockedTanks.includes(def.id)) return false;
      if (vKey === 'stock' || this.saveData.infiniteCoins) return true;
      return this.getAiVariantKills(def, vKey) >= 6;
    },

    getSelectedAiVariant(def) {
      if (!def || !def.unlockKills) return 'stock';
      const saved = (this.saveData && this.saveData.selectedAiVariants && this.saveData.selectedAiVariants[def.id]) || 'stock';
      return this.isAiVariantUnlocked(def, saved) ? saved : 'stock';
    },

    setSelectedAiVariant(tankId, vKey) {
      const def = this.getTankDef(tankId);
      if (!def || !this.isAiVariantUnlocked(def, vKey)) return;
      if (!this.saveData.selectedAiVariants) this.saveData.selectedAiVariants = {};
      this.saveData.selectedAiVariants[tankId] = vKey;
      this.save();
      if (this.net && this.net.inParty) this.net.broadcastMyPartyUpdate();
      this.renderHangarUI();
    },

    getAiTankUseKills(tankId) {
      if (!tankId || !this.saveData || !this.saveData.aiTankUseKills) return 0;
      return Number(this.saveData.aiTankUseKills[tankId]) || 0;
    },

    getAiTankStatsRecord(tankId) {
      if (!this.saveData) return {};
      if (!this.saveData.aiTankStats || typeof this.saveData.aiTankStats !== 'object') {
        this.saveData.aiTankStats = {};
      }
      if (!this.saveData.aiTankStats[tankId]) {
        this.saveData.aiTankStats[tankId] = {
          damageDealt: 0,
          kills: this.getAiTankUseKills(tankId) || 0,
          damageTaken: 0,
          distanceDriven: 0,
          shotsHit: 0,
          critsLanded: 0,
          damageReduced: 0,
          shotsReflected: 0
        };
      }
      return this.saveData.aiTankStats[tankId];
    },

    getAiTankMasteryTier(val, thresholds) {
      const list = Array.isArray(thresholds) ? thresholds : [10, 25, 50, 90, 150];
      let tier = 0;
      for (let i = 0; i < list.length; i++) {
        if (val >= list[i]) tier = i + 1;
      }
      const maxed = tier >= list.length;
      const prevThreshold = tier > 0 ? list[tier - 1] : 0;
      const nextThreshold = maxed ? list[list.length - 1] : list[tier];
      const span = Math.max(1, nextThreshold - prevThreshold);
      const pct = maxed ? 100 : Math.max(0, Math.min(100, Math.round(((val - prevThreshold) / span) * 100)));
      return { tier, current: val, prevThreshold, nextThreshold, pct, maxed };
    },

    getAiTankMasteryBonuses(tankId) {
      const out = {
        damageMult: 1.0,
        fireRateMult: 1.0,
        hpMult: 1.0,
        speedMult: 1.0,
        shotSpeedMult: 1.0,
        critChanceAdd: 0,
        critDamageAdd: 0,
        damageReductionAdd: 0,
        reflectionChanceAdd: 0
      };
      const defs = (window.BTW.Data && window.BTW.Data.AI_TANK_MASTERY_UPGRADES) || [];
      const rec = this.getAiTankStatsRecord(tankId);
      for (const m of defs) {
        const val = Number(rec[m.statKey]) || 0;
        const { tier } = this.getAiTankMasteryTier(val, m.thresholds);
        if (tier <= 0) continue;
        if (m.upgradeStat === 'damageMult') out.damageMult += tier * m.perTier;
        else if (m.upgradeStat === 'fireRateMult') out.fireRateMult += tier * m.perTier;
        else if (m.upgradeStat === 'hpMult') out.hpMult += tier * m.perTier;
        else if (m.upgradeStat === 'speedMult') out.speedMult += tier * m.perTier;
        else if (m.upgradeStat === 'shotSpeedMult') out.shotSpeedMult += tier * m.perTier;
        else if (m.upgradeStat === 'critMult') {
          out.critChanceAdd += tier * 0.02;
          out.critDamageAdd += tier * 0.15;
        } else if (m.upgradeStat === 'damageReduction') out.damageReductionAdd += tier * m.perTier;
        else if (m.upgradeStat === 'reflectionChance') out.reflectionChanceAdd += tier * m.perTier;
      }
      return out;
    },

    showAiUpgradePopup(title, subtitle, accentColor = '#4cd964') {
      const tab = document.getElementById('hud-ai-upgrade-tab');
      if (!tab) return;
      const accentEl = document.getElementById('hud-ai-upgrade-accent');
      const titleEl = document.getElementById('hud-ai-upgrade-title');
      const subEl = document.getElementById('hud-ai-upgrade-sub');
      const kickerEl = tab.querySelector('.hud-ai-upgrade-kicker');
      if (accentEl) accentEl.style.background = accentColor;
      if (kickerEl) kickerEl.style.color = accentColor;
      if (titleEl) titleEl.textContent = title;
      if (subEl) subEl.textContent = subtitle;
      tab.classList.add('visible');
      if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.upgrade === 'function') {
        window.BTW.Audio.upgrade();
      }
      if (this._aiUpgradePopupTimer) clearTimeout(this._aiUpgradePopupTimer);
      this._aiUpgradePopupTimer = setTimeout(() => {
        tab.classList.remove('visible');
      }, 3800);
    },

    recordAiTankStat(statKey, amount = 1, shouldSave = false) {
      if (!this.saveData || !this.sim || this.sim.isSimulator) return;
      const p = this.sim.player;
      if (!p || !p.def || !p.def.unlockKills) return;
      const add = Math.round(Number(amount) || 0);
      if (add <= 0) return;
      const rec = this.getAiTankStatsRecord(p.def.id);
      const prevVal = Number(rec[statKey]) || 0;
      const newVal = prevVal + add;
      rec[statKey] = newVal;

      const masteryDefs = (window.BTW.Data && window.BTW.Data.AI_TANK_MASTERY_UPGRADES) || [];
      const mDef = masteryDefs.find((m) => m.statKey === statKey);
      if (mDef) {
        const prevTier = this.getAiTankMasteryTier(prevVal, mDef.thresholds).tier;
        const newTier = this.getAiTankMasteryTier(newVal, mDef.thresholds).tier;
        if (newTier > prevTier) {
          this.showAiUpgradePopup(
            `${mDef.name} • TIER ${newTier}`,
            `${mDef.formatBonus(newTier)} (${mDef.upgradeLabel})`,
            mDef.color || '#4cd964'
          );
        }
      }

      if (shouldSave) {
        this.save();
      } else {
        const now = Date.now();
        if (!this._lastAiStatSaveMs || now - this._lastAiStatSaveMs > 4000) {
          this._lastAiStatSaveMs = now;
          this.save();
        }
      }
    },

    getAiTankKills(def) {
      if (!def || !Array.isArray(def.unlockEnemyCodes) || def.unlockEnemyCodes.length === 0) return 0;
      const killLog = (this.saveData && this.saveData.enemyKillLog) || {};
      let total = 0;
      for (const code of def.unlockEnemyCodes) {
        if (typeof killLog[code] === 'number' && Number.isFinite(killLog[code])) {
          total += killLog[code];
        } else {
          const prefix = `${code}__`;
          for (const [k, v] of Object.entries(killLog)) {
            if (k.startsWith(prefix)) total += (Number(v) || 0);
          }
        }
      }
      return total;
    },

    isCampaignTankUnlocked(def) {
      if (!def || !def.unlockCampaignLevel) return true;
      const lvl = def.unlockCampaignLevel;
      const stars = (this.saveData && this.saveData.levelStars && this.saveData.levelStars[lvl]) || 0;
      const unlockedLvl = (this.saveData && this.saveData.unlockedLevel) || 1;
      return stars > 0 || unlockedLvl > lvl;
    },

    syncCampaignTankUnlocks(shouldSave = true) {
      if (!this.saveData || !window.BTW || !window.BTW.Data || !Array.isArray(window.BTW.Data.TANKS)) return [];
      if (!Array.isArray(this.saveData.unlockedTanks)) this.saveData.unlockedTanks = ['rookie'];
      const newlyUnlocked = [];
      for (const t of window.BTW.Data.TANKS) {
        if (!t.unlockCampaignLevel) continue;
        if (this.saveData.unlockedTanks.includes(t.id)) continue;
        if (this.isCampaignTankUnlocked(t)) {
          this.saveData.unlockedTanks.push(t.id);
          newlyUnlocked.push(t);
        }
      }
      if (newlyUnlocked.length > 0 && shouldSave) this.save();
      return newlyUnlocked;
    },

    isTankKillUnlocked(def) {
      if (!def || !def.unlockKills) return true;
      if (this.saveData && this.saveData.infiniteCoins) return true;
      return this.getAiTankKills(def) >= def.unlockKills;
    },

    addLifetimeKill(tank) {
      if (!this.saveData) return;
      this.saveData.totalKills = (this.saveData.totalKills || 0) + 1;
      if (tank && tank.code && window.BTW && window.BTW.Data && window.BTW.Data.ENEMIES && window.BTW.Data.ENEMIES[tank.code]) {
        if (!this.saveData.enemyKillLog || typeof this.saveData.enemyKillLog !== 'object') {
          this.saveData.enemyKillLog = {};
        }
        if (this.saveData.enemyKillLog[tank.code] === undefined) {
          let legacySum = 0;
          const prefix = `${tank.code}__`;
          for (const [k, v] of Object.entries(this.saveData.enemyKillLog)) {
            if (k.startsWith(prefix)) legacySum += (Number(v) || 0);
          }
          this.saveData.enemyKillLog[tank.code] = legacySum;
        }
        this.saveData.enemyKillLog[tank.code] = (this.saveData.enemyKillLog[tank.code] || 0) + 1;
        const tags = (Array.isArray(tank.upgradeTags) && tank.upgradeTags.length > 0) ? tank.upgradeTags : ['stock'];
        for (const tag of tags) {
          const key = `${tank.code}__${tag}`;
          this.saveData.enemyKillLog[key] = (this.saveData.enemyKillLog[key] || 0) + 1;
        }
      }
      if (this.sim && this.sim.player && this.sim.player.def && this.sim.player.def.unlockKills) {
        const pDef = this.sim.player.def;
        const pid = pDef.id;
        if (!this.saveData.aiTankUseKills || typeof this.saveData.aiTankUseKills !== 'object') {
          this.saveData.aiTankUseKills = {};
        }
        const prevUseKills = this.saveData.aiTankUseKills[pid] || 0;
        const newUseKills = prevUseKills + 1;
        this.saveData.aiTankUseKills[pid] = newUseKills;
        if (pDef.specialUpgrade && newUseKills === (pDef.specialUpgrade.reqKills || 25)) {
          this.showAiUpgradePopup(pDef.specialUpgrade.name, 'Special Upgrade Ready!', '#fbbf24');
        }
        this.recordAiTankStat('kills', 1, true);
      }
      this.save();
      if (this.sim && this.sim.trialTank) {
        this.updateHUD();
      }
    },

    openSurvivalTrialsModal() {
      const modal = document.getElementById('modal-survival-trials');
      const grid = document.getElementById('survival-trials-grid');
      if (!modal || !grid) return;

      const aiTanks = ((window.BTW.Data && window.BTW.Data.TANKS) || []).filter(
        (t) => t && t.unlockKills && Array.isArray(t.unlockEnemyCodes) && t.unlockEnemyCodes.length > 0
      );
      grid.innerHTML = '';

      for (const t of aiTanks) {
        const kills = this.getAiTankKills(t);
        const req = t.unlockKills || 500;
        const pct = Math.max(0, Math.min(100, Math.round((kills / req) * 100)));
        const unlocked = this.isTankKillUnlocked(t);
        const thumbUrl = this.getPlayerTankThumbnail(t);

        const card = document.createElement('button');
        card.type = 'button';
        card.style.cssText = 'position:relative; width:100%; aspect-ratio:1 / 1; padding:0; margin:0; border:none; border-radius:0; box-shadow:none; overflow:hidden; background:#0f172a; cursor:pointer; display:block;';
        card.innerHTML = `
          ${thumbUrl ? `<img src="${thumbUrl}" alt="${t.name}" style="width:100%; height:100%; object-fit:cover; transform:scale(1.28); display:block; pointer-events:none;">` : ''}
          <div style="position:absolute; top:0; left:0; right:0; padding:6px 8px 12px 8px; background:linear-gradient(180deg, rgba(15,23,42,0.88) 45%, rgba(15,23,42,0) 100%); font-size:13px; font-weight:800; line-height:1.2; color:#f8fafc; text-align:center; white-space:normal; word-break:normal; overflow-wrap:normal; pointer-events:none;">${t.name}</div>
          <div style="position:absolute; bottom:0; left:0; right:0; height:8px; background:rgba(15,23,42,0.85); pointer-events:none;">
            <div style="width:${pct}%; height:100%; background:${unlocked ? '#4cd964' : '#ffd54f'};"></div>
          </div>
        `;
        card.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          modal.classList.remove('active');
          this.startTrialSurvival(t);
        });
        grid.appendChild(card);
      }
      modal.classList.add('active');
    },

    startTrialSurvival(tankDef) {
      if (!tankDef || !Array.isArray(tankDef.unlockEnemyCodes) || tankDef.unlockEnemyCodes.length === 0) return;
      const baseDef = (window.BTW.Data && window.BTW.Data.TRIAL_MAP_DEF)
        || (window.BTW.Data && window.BTW.Data.SURVIVAL_MAP_DEF)
        || { enemySpawns: window.BTW.Data.SURVIVAL_ENEMY_SPAWNS };
      const trialDef = {
        ...baseDef,
        trialEnemyCode: tankDef.unlockEnemyCodes[0],
        trialTank: tankDef
      };
      this.startSurvival(trialDef, false, !!this.survivalFogEnabled);
    },

    getPlayerTankThumbnail(def) {
      if (!def || !def.id) return '';
      return this.getEnemyTankThumbnail(`player_${def.id}`, def, 'stock', {});
    },

    getEnemyTankThumbnail(logKey, def, vKey, vm) {
      this._tankLogThumbCache = this._tankLogThumbCache || {};
      if (this._tankLogThumbCache[logKey]) return this._tankLogThumbCache[logKey];
      const R = window.BTW && window.BTW.Renderer3D;
      if (!R || !R.gl || !R.canvas) return '';
      const W = 220, H = 124;
      const origResize = R.resize;
      const origW = R.width;
      const origH = R.height;
      try {
        R.resize = () => {
          R.width = W;
          R.height = H;
          R.gl.viewport(0, 0, W, H);
        };
        const isStdHull = !def.hullStyle || def.hullStyle === 'standard';
        R.gl.enable(R.gl.SCISSOR_TEST);
        R.gl.scissor(0, 0, W, H);
        R.beginFrame([1.65, 1.32, 1.72], [0, 0.24, 0], 36, 'hangar', null);
        R.drawTank({
          x: 0,
          z: 0,
          bodyAngle: 0.45,
          turretAngle: def.fixedHull ? 0.45 : 0.65,
          recoil: 0,
          trackScroll: 0,
          hullColor: def.hullColor || '#ba3c3c',
          trimColor: def.trimColor || '#5c1b1b',
          turretColor: def.turretColor || '#ba3c3c',
          weaponType: def.weaponType || 'cannon',
          hullStyle: def.hullStyle || 'standard',
          fixedHull: !!def.fixedHull,
          useCamo: !!def.useCamo,
          isStationary: !!def.isStationary,
          scale: def.isBoss ? 0.78 : 1.15,
          gunPart: isStdHull ? (vm.gunPart || null) : null,
          turretPart: isStdHull ? (vm.turretPart || null) : null,
          equippedParts: (isStdHull && vm.enginePart) ? { engine: vm.enginePart } : null,
          repairCore: !!vm.repairCore
        });
        R.gl.finish();
        R.gl.disable(R.gl.SCISSOR_TEST);

        const off = document.createElement('canvas');
        off.width = W;
        off.height = H;
        const ctx = off.getContext('2d');
        ctx.drawImage(R.canvas, 0, R.canvas.height - H, W, H, 0, 0, W, H);
        const url = off.toDataURL('image/png');
        this._tankLogThumbCache[logKey] = url;
        return url;
      } catch (err) {
        console.warn('TankLog thumb error:', err);
        return '';
      } finally {
        try { R.gl.disable(R.gl.SCISSOR_TEST); } catch (e) {}
        R.resize = origResize;
        R.width = origW;
        R.height = origH;
        origResize.call(R);
      }
    },

    renderTankLogUI(filterMode = 'all') {
      const strip = document.getElementById('tank-log-cards');
      const summaryEl = document.getElementById('tank-log-summary');
      if (!strip) return;
      this.tankLogFilter = filterMode;

      document.querySelectorAll('.tank-log-filters button[data-log-filter]').forEach((b) => {
        const active = b.getAttribute('data-log-filter') === filterMode;
        b.classList.toggle('btn-gold', active);
      });

      const ENEMIES = (window.BTW && window.BTW.Data && window.BTW.Data.ENEMIES) || {};
      const killLog = (this.saveData && this.saveData.enemyKillLog) || {};

      const VARIANTS = {
        stock: { label: 'STOCK', badge: '#9fb3c8', dmgMult: 1, frMult: 1, spdMult: 1, rngAdd: 0, effect: 'Standard Issue' },
        chobham: { label: 'CHOBHAM', badge: '#7dd3fc', dmgMult: 1, frMult: 1, spdMult: 1, rngAdd: 0, turretPart: 'turret_titan', enginePart: 'engine_armored', effect: '16-22% Armor DR' },
        deflector: { label: 'DEFLECTOR', badge: '#38bdf8', dmgMult: 1, frMult: 1, spdMult: 1, rngAdd: 0, turretPart: 'turret_aegis', effect: '16% Deflect + Bounce' },
        overbore: { label: 'OVERBORE', badge: '#fbbf24', dmgMult: 1.06, frMult: 1, spdMult: 1, rngAdd: 2.0, gunPart: 'gun_stalker', effect: '+32% Shot Speed' },
        rotary: { label: 'ROTARY', badge: '#fb923c', dmgMult: 0.88, frMult: 1.24, spdMult: 1, rngAdd: 0, gunPart: 'gun_vulcan', effect: '+24% Fire Rate' },
        siege_bore: { label: 'SIEGE BORE', badge: '#f87171', dmgMult: 1.08, frMult: 0.85, spdMult: 1, rngAdd: 0, gunPart: 'gun_howitzer', effect: '1.35 AoE Splash' },
        recon_optics: { label: 'RECON OPTICS', badge: '#a78bfa', dmgMult: 1, frMult: 1, spdMult: 1.10, rngAdd: 0, turretPart: 'turret_recon', effect: 'Lead Aim + Optics' },
        turbo_drive: { label: 'TURBO DRIVE', badge: '#34d399', dmgMult: 1, frMult: 1, spdMult: 1.20, rngAdd: 0, enginePart: 'engine_turbo', effect: '+20% Move Speed' },
        regen_core: { label: 'REPAIR CORE', badge: '#4ade80', dmgMult: 1, frMult: 1, spdMult: 1, rngAdd: 0, repairCore: true, effect: '2.5%/s Field Regen' }
      };

      const cards = [];
      let totalEntries = 0;
      let discoveredEntries = 0;

      for (const [code, def] of Object.entries(ENEMIES)) {
        const variantKeys = def.isStationary
          ? ['stock']
          : (def.isBoss
            ? ['stock', 'chobham', 'deflector', 'regen_core']
            : ['stock', 'chobham', 'deflector', 'overbore', 'rotary', 'siege_bore', 'recon_optics', 'turbo_drive', 'regen_core']);

        for (const vKey of variantKeys) {
          totalEntries++;
          const logKey = `${code}__${vKey}`;
          const kills = killLog[logKey] || 0;
          if (kills <= 0) continue;
          discoveredEntries++;

          if (filterMode === 'stock' && vKey !== 'stock') continue;
          if (filterMode === 'upgraded' && vKey === 'stock') continue;

          const vm = VARIANTS[vKey];
          const dmgVal = Math.round((def.damage || 0) * vm.dmgMult);
          const frVal = +((def.fireRate || 0) * vm.frMult).toFixed(2);
          const spdVal = +((def.speed || 0) * vm.spdMult).toFixed(2);
          const rngVal = +((def.range || 9.0) + vm.rngAdd).toFixed(1);

          const statsList = [
            { label: 'HP', val: `${def.hp}` },
            { label: 'DMG', val: `${dmgVal}` },
            { label: 'RATE', val: `${frVal}/s` },
            { label: 'SPEED', val: `${spdVal}` },
            { label: 'RANGE', val: `${rngVal}` },
            { label: 'EFFECT', val: vm.effect }
          ];

          const revealedCount = Math.min(statsList.length, kills);
          const rowsHtml = statsList.map((st, idx) => {
            const unlocked = kills >= (idx + 1);
            return `<div class="tank-log-stat-row${unlocked ? '' : ' stat-locked'}"><span>${st.label}</span><span>${unlocked ? st.val : '???'}</span></div>`;
          }).join('');

          const titleText = kills > 0 ? def.name : 'UNDISCOVERED TANK';
          const swatchColor = kills > 0 ? (def.hullColor || '#ba3c3c') : '#1f2937';
          const trimCol = kills > 0 ? (def.trimColor || '#5c1b1b') : '#334155';
          const thumbUrl = this.getEnemyTankThumbnail(logKey, def, vKey, vm);
          const modelHtml = thumbUrl
            ? `<div class="tank-log-model-box"><img class="tank-log-model-img" src="${thumbUrl}" alt="${titleText}" /></div>`
            : `<div class="tank-log-model-box"></div>`;

          cards.push(
            `<div class="tank-log-card${kills === 0 ? ' locked' : ''}${revealedCount >= 6 ? ' complete' : ''}">` +
              modelHtml +
              `<div class="tank-log-card-head">` +
                `<div class="tank-log-swatch" style="background:${swatchColor}; border-color:${trimCol};"></div>` +
                `<div>` +
                  `<div class="tank-log-name">${titleText}</div>` +
                  `<span class="tank-log-badge" style="color:${vm.badge};">${vm.label}</span>` +
                `</div>` +
              `</div>` +
              `<div class="tank-log-kills"><span>KILLS: ${kills}</span><span>${revealedCount}/6 STATS</span></div>` +
              `<div class="tank-log-stats">${rowsHtml}</div>` +
            `</div>`
          );
        }
      }

      if (summaryEl) {
        summaryEl.textContent = `Discovered ${discoveredEntries} / ${totalEntries} enemy variants — 1 stat revealed per kill (6 kills for full intel).`;
      }
      strip.innerHTML = cards.length > 0
        ? cards.join('')
        : '<div style="padding:18px; color:#8fa6bf; font-size:13px;">No matching enemy variants recorded yet.</div>';
    },

    openMissionsModal() {
      this.renderMissionsUI();
      const modal = document.getElementById('modal-missions');
      if (modal) modal.classList.add('active');
    },

    closeMissionsModal() {
      const modal = document.getElementById('modal-missions');
      if (modal) modal.classList.remove('active');
    },

    openTeamUpgradesModal() {
      if (!this.sim || !this.sim.isTerritory) return;
      window.BTW.Audio.uiClick();
      const modal = document.getElementById('modal-team-upgrades');
      if (modal) {
        modal.classList.add('active');
        if (!this.net || !this.net.inParty) {
          this.pausedBeforeUpgrades = this.state === 'paused';
          this.state = 'paused';
        }
        this.renderTeamUpgradesModal(true);
      }
    },

    closeTeamUpgradesModal() {
      window.BTW.Audio.uiClick();
      const modal = document.getElementById('modal-team-upgrades');
      if (modal) {
        modal.classList.remove('active');
        if (!this.net || !this.net.inParty) {
          if (!this.pausedBeforeUpgrades) {
            this.state = 'playing';
            this.lastTime = performance.now();
          }
        }
      }
    },

    toggleTeamUpgradesModal() {
      if (this.isTeamUpgradesOpen()) {
        this.closeTeamUpgradesModal();
      } else {
        this.openTeamUpgradesModal();
      }
    },

    isTeamUpgradesOpen() {
      const modal = document.getElementById('modal-team-upgrades');
      return Boolean(modal && modal.classList.contains('active'));
    },

    renderTeamUpgradesModal(fullRebuild = true) {
      if (!this.sim || !this.sim.teamPoints) return;
      const myTeamKey = (this.sim.territorySide === 'red') ? 'enemy' : 'player';
      const pts = Math.floor(this.sim.teamPoints[myTeamKey] || 0);
      const rate = ((this.sim.teamPointsRate && this.sim.teamPointsRate[myTeamKey]) || 0).toFixed(1);

      const elPts = document.getElementById('tu-points-display');
      if (elPts) elPts.textContent = `⭐ ${pts}`;
      const elRate = document.getElementById('tu-rate-display');
      if (elRate) elRate.textContent = `(+${rate}/s)`;

      const elHeld = document.getElementById('tu-held-display');
      if (elHeld) {
        if (this.sim.territoryHexes && this.sim.territoryHexes.length > 0) {
          const held = myTeamKey === 'enemy' ? (this.sim.redHexCount || 0) : (this.sim.blueHexCount || 0);
          elHeld.textContent = `${held} / ${this.sim.totalHexCount || this.sim.territoryHexes.length} HEXES`;
        } else if (this.sim.strongpoints) {
          let held = 0;
          for (const sp of this.sim.strongpoints) {
            if (myTeamKey === 'enemy' ? sp.owner === 'enemy' : (sp.owner === 'player' || sp.owner === 'allied')) held++;
          }
          elHeld.textContent = `${held} / ${this.sim.strongpoints.length}`;
        }
      }

      const grid = document.getElementById('team-upgrades-grid');
      if (!grid) return;

      const facSec = document.getElementById('tu-factories-section');
      if (facSec && this.sim.territoryHexes) {
        const ownedFactories = this.sim.territoryHexes.filter((h) => h.isIndustrial && h.owner === myTeamKey);
        const crRate = ((this.sim.spawnCreditRate && this.sim.spawnCreditRate[myTeamKey]) || 0).toFixed(2);
        const curCredits = Math.floor((this.sim.spawnCredits && this.sim.spawnCredits[myTeamKey]) || 0);
        if (ownedFactories.length === 0) {
          facSec.innerHTML = `<div style="background:rgba(127,29,29,0.35); border:1px solid #ef4444; border-radius:6px; padding:8px 12px; font-size:12px; color:#fca5a5;">🏭 NO INDUSTRIAL HEXES OWNED — Capture a Factory Hex to spawn tanks!</div>`;
        } else {
          let rowsHtml = ownedFactories.map((h) => {
            const lvl = h.factoryLevel || 1;
            const isMax = lvl >= 3;
            const upCost = lvl === 1 ? 45 : 90;
            const canBuy = !isMax && pts >= upCost;
            const mult = (1 + 0.6 * (lvl - 1)).toFixed(1);
            return `
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; background:rgba(15,23,42,0.85); border:1px solid rgba(251,191,36,0.35); border-radius:5px; padding:6px 10px;">
                <div style="min-width:0;">
                  <div style="font-size:11.5px; font-weight:800; color:#fef3c7;">🏭 ${h.name || 'Industrial Hex'} <span style="color:#fbbf24;">LV.${lvl}/3</span></div>
                  <div style="font-size:10px; color:#94a3b8;">Spawn Output: ${mult}× (${mult} cr/s)</div>
                </div>
                <button type="button" class="btn btn-sm btn-tu-factory ${canBuy ? 'btn-blue' : 'btn-disabled'}" data-fac-id="${h.id}" ${canBuy ? '' : 'disabled'}>
                  ${isMax ? 'MAX LV.3' : `UPGRADE ⭐${upCost}`}
                </button>
              </div>
            `;
          }).join('');
          facSec.innerHTML = `
            <div style="font-size:11px; font-weight:800; color:#fbbf24; margin-bottom:6px; letter-spacing:0.6px;">
              🏭 INDUSTRIAL FACTORIES (${ownedFactories.length} OWNED • SPAWN CREDITS: ${curCredits} • +${crRate}/s)
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:6px; max-height:132px; overflow-y:auto;">
              ${rowsHtml}
            </div>
          `;
          facSec.querySelectorAll('.btn-tu-factory').forEach((btn) => {
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              const fid = btn.getAttribute('data-fac-id');
              if (this.sim.upgradeIndustrialHex(myTeamKey, fid)) {
                if (window.BTW.Audio && window.BTW.Audio.upgradePart) window.BTW.Audio.upgradePart();
                this.renderTeamUpgradesModal(true);
                this.updateHUD();
              }
            });
          });
        }
      }

      const doctrines = window.BTW.Data.TEAM_UPGRADES;
      if (!doctrines) return;

      const playerUpgrades = (this.sim.teamUpgrades && this.sim.teamUpgrades[myTeamKey]) || {};

      if (fullRebuild || !grid.children.length) {
        grid.innerHTML = '';
        for (const [key, doc] of Object.entries(doctrines)) {
          const currentTier = playerUpgrades[key] || 0;
          const isMax = currentTier >= doc.maxTier;
          const cost = isMax ? null : doc.costs[currentTier];
          const canAfford = !isMax && pts >= cost;

          const card = document.createElement('div');
          card.className = `team-upgrade-card ${isMax ? 'tu-maxed' : ''}`;
          card.id = `tu-card-${key}`;

          let tierPills = '';
          for (let i = 1; i <= doc.maxTier; i++) {
            const active = i <= currentTier ? 'active' : '';
            tierPills += `<span class="tu-tier-pip ${active}">${i}</span>`;
          }

          const curBenefit = currentTier > 0 ? doc.getStatPreview(currentTier) : 'None';
          const nextBenefit = isMax ? 'MAX DOCTRINE REACHED' : doc.getNextPreview(currentTier);

          card.innerHTML = `
            <div class="tu-card-header">
              <div class="tu-card-title-group">
                <span class="tu-card-icon">${doc.icon}</span>
                <span class="tu-card-title">${doc.name.toUpperCase()}</span>
              </div>
              <div class="tu-tier-pill">TIER ${currentTier}/${doc.maxTier}</div>
            </div>
            <div class="tu-tier-pips-row">${tierPills}</div>
            <div class="tu-card-desc">${doc.desc}</div>
            <div class="tu-card-benefit">
              <div class="tu-stat-row">
                <span class="tu-stat-lbl">CURRENT:</span>
                <span class="tu-stat-val cur">${curBenefit}</span>
              </div>
              <div class="tu-stat-row">
                <span class="tu-stat-lbl">NEXT TIER:</span>
                <span class="tu-stat-val next">${nextBenefit}</span>
              </div>
            </div>
            <div class="tu-card-footer">
              <div class="tu-cost-tag">${isMax ? 'MAX' : `⭐ ${cost}`}</div>
              <button class="btn btn-sm btn-tu-buy ${canAfford ? 'btn-blue' : 'btn-disabled'}" data-upgrade="${key}" ${canAfford ? '' : 'disabled'}>
                ${isMax ? 'MAXED' : 'UPGRADE'}
              </button>
            </div>
          `;

          const buyBtn = card.querySelector('.btn-tu-buy');
          if (buyBtn && !isMax) {
            buyBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              const upKey = buyBtn.getAttribute('data-upgrade');
              if (this.sim.buyTeamUpgrade(myTeamKey, upKey)) {
                if (window.BTW.Audio && window.BTW.Audio.upgradePart) {
                  window.BTW.Audio.upgradePart();
                } else if (window.BTW.Audio && window.BTW.Audio.uiClick) {
                  window.BTW.Audio.uiClick();
                }
                this.renderTeamUpgradesModal(true);
                this.updateHUD();
              }
            });
          }

          grid.appendChild(card);
        }
      } else {
        // Fast dynamic refresh of prices, tier pips, and affordability
        for (const [key, doc] of Object.entries(doctrines)) {
          const card = document.getElementById(`tu-card-${key}`);
          if (!card) continue;
          const currentTier = playerUpgrades[key] || 0;
          const isMax = currentTier >= doc.maxTier;
          const cost = isMax ? null : doc.costs[currentTier];
          const canAfford = !isMax && pts >= cost;

          const tierPill = card.querySelector('.tu-tier-pill');
          if (tierPill) tierPill.textContent = `TIER ${currentTier}/${doc.maxTier}`;

          const pips = card.querySelectorAll('.tu-tier-pip');
          pips.forEach((p, idx) => {
            p.classList.toggle('active', idx < currentTier);
          });

          const curVal = card.querySelector('.tu-stat-val.cur');
          if (curVal) curVal.textContent = currentTier > 0 ? doc.getStatPreview(currentTier) : 'None';

          const nextVal = card.querySelector('.tu-stat-val.next');
          if (nextVal) nextVal.textContent = isMax ? 'MAX DOCTRINE REACHED' : doc.getNextPreview(currentTier);

          const costTag = card.querySelector('.tu-cost-tag');
          if (costTag) costTag.textContent = isMax ? 'MAX' : `⭐ ${cost}`;

          const buyBtn = card.querySelector('.btn-tu-buy');
          if (buyBtn) {
            buyBtn.disabled = !canAfford;
            buyBtn.className = `btn btn-sm btn-tu-buy ${canAfford ? 'btn-blue' : 'btn-disabled'}`;
            buyBtn.textContent = isMax ? 'MAXED' : 'UPGRADE';
          }
        }
      }
    },

    renderMissionsUI() {
      // 1. Premium Tanks Shard Summary Overview + Last Earned Banner
      const summaryEl = document.getElementById('missions-fragments-summary');
      if (summaryEl) {
        summaryEl.innerHTML = '';
        if (this._lastEarnedShardInfo) {
          const info = this._lastEarnedShardInfo;
          const banner = document.createElement('div');
          banner.style.cssText = 'width:100%; background:rgba(255,204,51,0.14); border:2px solid #ffcc33; border-radius:6px; padding:8px 12px; margin-bottom:6px; font-size:12px; font-weight:800; color:#ffe082; display:flex; justify-content:space-between; align-items:center; gap:8px;';
          banner.innerHTML = `<span>🧩 SHARD COLLECTED: <b style="color:#fff;">${info.tankName}</b> (${info.count}/5)</span>${info.count >= 5 ? '<span style="color:#4cd964;">★ READY IN PREMIUMS!</span>' : ''}`;
          summaryEl.appendChild(banner);
        }
        const premTanks = (window.BTW.Data.TANKS || []).filter(t => t.isPremium);
        for (const pt of premTanks) {
          const frags = (this.saveData && this.saveData.tankFragments && this.saveData.tankFragments[pt.id]) || 0;
          const extra = Math.max(0, frags - 5);
          const isOwned = this.saveData && this.saveData.unlockedTanks && this.saveData.unlockedTanks.includes(pt.id);
          const chip = document.createElement('div');
          chip.className = 'premium-chip';
          let statusText = `🧩 <b>${frags}/5</b> Shards`;
          let statusColor = '#ffcc33';
          if (isOwned) {
            statusText = extra > 0
              ? `<span style="color:#4cd964; font-weight:800;">✓ UNLOCKED (${frags}/5 • +${extra * 2}% Stats)</span>`
              : '<span style="color:#4cd964; font-weight:800;">✓ UNLOCKED (5/5)</span>';
            statusColor = '#4cd964';
          } else if (frags >= 5) {
            statusText = extra > 0
              ? `<span style="color:#4cd964; font-weight:900;">⭐ ${frags}/5 READY (+${extra * 2}% Stats)</span>`
              : '<span style="color:#4cd964; font-weight:900;">⭐ 5/5 READY TO BUILD!</span>';
            statusColor = '#4cd964';
          }
          chip.innerHTML = `
            <div style="display:flex; align-items:center; gap:6px;">
              <span style="width:10px; height:10px; border-radius:2px; background:${pt.hullColor}; border:1px solid ${pt.trimColor}; display:inline-block;"></span>
              <span style="font-size:11.5px; font-weight:800; color:#fff;">${pt.name}</span>
            </div>
            <div style="font-size:10.5px; color:${statusColor}; margin-top:3px;">${statusText}</div>
          `;
          summaryEl.appendChild(chip);
        }
      }

      // 2. Missions List
      const listEl = document.getElementById('missions-list');
      if (listEl) {
        listEl.innerHTML = '';
        const missions = window.BTW.Data.MISSIONS || [];
        for (const m of missions) {
          const claimed = !!(this.saveData && this.saveData.missionsClaimed && this.saveData.missionsClaimed[m.id]);
          let currentVal = 0;
          if (m.targetType === 'kills') {
            currentVal = (this.saveData && this.saveData.totalKills) || 0;
          } else if (m.targetType === 'wave') {
            currentVal = (this.saveData && this.saveData.bestWave) || 0;
          } else if (m.targetType === 'stars') {
            currentVal = this.totalStars();
          }

          const completed = currentVal >= m.targetCount;
          const canClaim = completed && !claimed;
          const pct = Math.min(100, Math.floor((currentVal / m.targetCount) * 100));

          const claimedTankId = this.saveData && this.saveData.missionShardsAwarded && this.saveData.missionShardsAwarded[m.id];
          const claimedTank = claimedTankId ? (window.BTW.Data.TANKS || []).find(t => t.id === claimedTankId) : null;
          const rewardShardLabel = claimed && claimedTank
            ? `🧩 +1 ${claimedTank.name} Shard (${Math.min(5, (this.saveData.tankFragments && this.saveData.tankFragments[claimedTank.id]) || 0)}/5)`
            : '🧩 +1 Random Tank Shard';

          const card = document.createElement('div');
          card.className = `mission-card ${completed ? 'completed' : ''} ${claimed ? 'claimed' : ''}`;

          let btnHtml = '';
          if (claimed) {
            btnHtml = '<button class="btn btn-sm" disabled style="opacity:0.6; padding:6px 14px; font-size:11px;">CLAIMED ✓</button>';
          } else if (canClaim) {
            btnHtml = `<button class="btn btn-sm mission-claim-btn can-claim" data-mission-id="${m.id}" style="padding:7px 16px; font-size:11.5px;">CLAIM REWARD</button>`;
          } else {
            btnHtml = `<button class="btn btn-sm" disabled style="opacity:0.5; padding:6px 14px; font-size:11px;">${currentVal} / ${m.targetCount}</button>`;
          }

          card.innerHTML = `
            <div style="flex:1;">
              <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
                <span class="mission-tag ${m.tag.toLowerCase()}">${m.tag}</span>
                <span style="font-weight:800; font-size:13.5px; color:#fff;">${m.title}</span>
              </div>
              <div style="font-size:11.5px; color:#9ab2d4; margin-bottom:6px;">${m.desc}</div>
              <div style="display:flex; justify-content:space-between; font-size:10.5px; color:#7894ba; font-weight:700;">
                <span>Progress: ${Math.min(currentVal, m.targetCount)} / ${m.targetCount}</span>
                <span>${pct}%</span>
              </div>
              <div class="mission-bar-bg">
                <div class="mission-bar-fill" style="width:${pct}%;"></div>
              </div>
              <div style="margin-top:6px; display:flex; gap:10px; font-size:11px; font-weight:800;">
                <span style="color:#ffcc33;">${rewardShardLabel}</span>
                <span style="color:#4cd964;">🪙 +${m.rewardCoins} Coins</span>
              </div>
            </div>
            <div style="margin-left:12px;">
              ${btnHtml}
            </div>
          `;

          const claimBtn = card.querySelector('.mission-claim-btn');
          if (claimBtn) {
            claimBtn.addEventListener('click', () => {
              window.BTW.Audio.uiClick();
              this.claimMission(m.id);
            });
          }

          listEl.appendChild(card);
        }
      }
    },

    claimMission(missionId) {
      if (!this.saveData) return;
      const missions = window.BTW.Data.MISSIONS || [];
      const m = missions.find(x => x.id === missionId);
      if (!m) return;
      if (this.saveData.missionsClaimed && this.saveData.missionsClaimed[missionId]) return;

      let currentVal = 0;
      if (m.targetType === 'kills') currentVal = this.saveData.totalKills || 0;
      else if (m.targetType === 'wave') currentVal = this.saveData.bestWave || 0;
      else if (m.targetType === 'stars') currentVal = this.totalStars();

      if (currentVal < m.targetCount) return;

      if (!this.saveData.missionsClaimed) this.saveData.missionsClaimed = {};
      this.saveData.missionsClaimed[missionId] = true;

      this.addCoins(m.rewardCoins);
      const premIds = (window.BTW.Data && window.BTW.Data.PREMIUM_TANK_IDS) || [
        'phantom_recon', 'crimson_vanguard', 'obsidian_colossus', 'apex_predator', 'tempest_striker'
      ];
      const unlockedList = this.saveData.unlockedTanks || [];
      const fragsMap = this.saveData.tankFragments || {};
      const incomplete = premIds.filter(id => !unlockedList.includes(id) && (fragsMap[id] || 0) < 5);
      const pool = incomplete.length > 0 ? incomplete : premIds;
      const pickedId = pool[Math.floor(Math.random() * pool.length)];
      const newCount = this.addTankFragment(pickedId, m.rewardFragments || 1);

      if (!this.saveData.missionShardsAwarded) this.saveData.missionShardsAwarded = {};
      this.saveData.missionShardsAwarded[missionId] = pickedId;

      const pickedDef = (window.BTW.Data.TANKS || []).find(t => t.id === pickedId);
      const pickedName = pickedDef ? pickedDef.name : pickedId;
      this._lastEarnedShardInfo = { tankId: pickedId, tankName: pickedName, count: newCount };

      window.BTW.Audio.victory();
      this.save();
      this.renderMissionsUI();
      this.renderHangarUI();
      this.renderMainMenuUI();
    },

    // ================= LEVEL SELECT UI =================
    isCampaign2Unlocked() {
      if (!this.saveData) return false;
      if (this.saveData.infiniteCoins) return true;
      const stars = this.saveData.levelStars || {};
      return (stars[6] || 0) > 0 || (this.saveData.unlockedLevel || 1) > 6;
    },

    renderLevelsUI() {
      const c2Unlocked = this.isCampaign2Unlocked();
      if (!this.activeCampaignTab) this.activeCampaignTab = 1;
      if (this.activeCampaignTab === 2 && !c2Unlocked) this.activeCampaignTab = 1;

      const tab1Btn = document.getElementById('btn-camp-tab-1');
      const tab2Btn = document.getElementById('btn-camp-tab-2');
      const tabCustomBtn = document.getElementById('btn-camp-tab-custom');
      if (tab1Btn) {
        tab1Btn.className = this.activeCampaignTab === 1 ? 'btn btn-sm btn-gold' : 'btn btn-sm';
        if (!tab1Btn._wired) {
          tab1Btn._wired = true;
          tab1Btn.addEventListener('click', () => {
            window.BTW.Audio.uiClick();
            this.activeCampaignTab = 1;
            this.renderLevelsUI();
          });
        }
      }
      if (tab2Btn) {
        tab2Btn.className = this.activeCampaignTab === 2 ? 'btn btn-sm btn-gold' : 'btn btn-sm';
        tab2Btn.textContent = c2Unlocked ? 'CAMPAIGN II' : '🔒 CAMPAIGN II (Beat M6)';
        tab2Btn.title = c2Unlocked ? 'Switch to Campaign II' : 'Beat World 1 (Mission 6) to unlock Campaign II';
        tab2Btn.disabled = !c2Unlocked;
        if (!tab2Btn._wired) {
          tab2Btn._wired = true;
          tab2Btn.addEventListener('click', () => {
            if (!this.isCampaign2Unlocked()) return;
            window.BTW.Audio.uiClick();
            this.activeCampaignTab = 2;
            this.renderLevelsUI();
          });
        }
      }
      if (tabCustomBtn) {
        tabCustomBtn.className = this.activeCampaignTab === 'custom' ? 'btn btn-sm btn-gold' : 'btn btn-sm';
        if (!tabCustomBtn._wired) {
          tabCustomBtn._wired = true;
          tabCustomBtn.addEventListener('click', () => {
            window.BTW.Audio.uiClick();
            this.activeCampaignTab = 'custom';
            this.renderLevelsUI();
          });
        }
      }

      const btnPrev = document.getElementById('btn-world-prev');
      const btnNext = document.getElementById('btn-world-next');
      const bannerEl = document.getElementById('selected-world-banner');
      const subEl = document.getElementById('selected-world-sub');
      const grid = document.getElementById('levels-grid');
      if (!grid) return;

      if (this.activeCampaignTab === 'custom') {
        if (bannerEl) bannerEl.textContent = 'CUSTOM CAMPAIGN MAPS';
        if (subEl) subEl.textContent = 'User-created arenas with dynamic spawn locations & enclosed patrols';
        if (btnPrev) btnPrev.disabled = true;
        if (btnNext) btnNext.disabled = true;
        grid.innerHTML = '';
        const list = (window.BTW.Data && window.BTW.Data.loadCustomCampaignMaps) ? window.BTW.Data.loadCustomCampaignMaps() : [];
        for (const cmap of list) {
          const card = document.createElement('div');
          card.className = 'level-card next-level';
          card.style.gridColumn = 'span 2';
          const spawnCount = (cmap.map || []).join('').split('*').length - 1;
          const defLvl = cmap.defaultLevelNum || 1;
          card.innerHTML = `
            <div style="font-size:12px; font-weight:700; color:#ffd54f;">${cmap.name}</div>
            <div style="font-size:10px; color:#7dd3fc; margin-top:2px;">${(cmap.biome || 'city').toUpperCase()} • ${cmap.cols || (cmap.map[0] && cmap.map[0].length)}×${cmap.rows || cmap.map.length} • ${spawnCount} SPAWNS</div>
            <div style="font-size:10px; color:#cbd5e1; margin-top:4px;">Tier: Lvl ${defLvl} ${cmap.fogOfWar ? '• FOG' : '• 360° LOS'}</div>
          `;
          card.addEventListener('click', () => {
            window.BTW.Audio.uiClick();
            this.startCustomCampaignMap(cmap, defLvl);
          });
          grid.appendChild(card);
        }
        const createCard = document.createElement('a');
        createCard.href = 'campaign-map-editor.html';
        createCard.className = 'level-card';
        createCard.style.gridColumn = 'span 2';
        createCard.style.textDecoration = 'none';
        createCard.innerHTML = `
          <div style="font-size:14px; font-weight:700; color:#38bdf8;">+ CREATE NEW MAP</div>
          <div style="font-size:10px; color:#94a3b8; margin-top:4px;">Open Campaign Map Creator</div>
        `;
        grid.appendChild(createCard);
        return;
      }

      if (this.activeCampaignTab === 2) {
        const c2Worlds = (window.BTW.Data && window.BTW.Data.CAMPAIGN_2_WORLDS) || [
          { id: 'tactical', name: 'WORLD 1: BLACK OPS', sub: 'Missions 1–6 • Tactical Stealth', playstyle: 'STEALTH' }
        ];
        let c2Idx = c2Worlds.findIndex((w) => w.id === this.selectedCampaign2World);
        if (c2Idx < 0) {
          c2Idx = 0;
          this.selectedCampaign2World = c2Worlds[0].id;
        }
        const activeC2World = c2Worlds[c2Idx];
        if (bannerEl) bannerEl.textContent = activeC2World.name;
        if (subEl) subEl.textContent = activeC2World.sub;
        if (btnPrev) btnPrev.disabled = c2Idx <= 0;
        if (btnNext) btnNext.disabled = c2Idx >= c2Worlds.length - 1;
        grid.innerHTML = '';
        const c2All = (window.BTW.Data && window.BTW.Data.CAMPAIGN_2_LEVELS) || [];
        const c2List = c2All.filter((l) => (l.world || 'tactical') === activeC2World.id);
        for (const lvl of c2List) {
          const unlockCap = activeC2World.id === 'generators'
            ? ((this.saveData && this.saveData.unlockedCampaign2World2Level) || 7)
            : ((this.saveData && this.saveData.unlockedCampaign2Level) || 1);
          const unlocked = !!(this.saveData && this.saveData.infiniteCoins) || lvl.num <= unlockCap;
          const stars = (this.saveData && this.saveData.campaign2Stars && this.saveData.campaign2Stars[lvl.id]) || 0;
          const isBeaten = stars > 0;
          let dotsHtml = '';
          if (isBeaten) {
            for (let s = 1; s <= 3; s++) dotsHtml += `<span class="level-star-dot${s <= stars ? ' earned' : ''}"></span>`;
          }
          const card = document.createElement('div');
          card.className = `level-card${unlocked ? '' : ' locked'}${unlocked && !isBeaten ? ' next-level' : ''}`;
          card.style.gridColumn = 'span 2';
          const tagText = lvl.isGeneratorSiege ? 'GENERATOR SIEGE • WAVES' : 'STEALTH • 5–10 MIN';
          card.innerHTML = `
            <div class="level-star-dots">${dotsHtml}</div>
            <div class="level-num"><span>${lvl.num}</span></div>
            <div style="font-size:11px; font-weight:700; color:#cbd5e1; margin-top:2px;">${lvl.name}</div>
            <div style="font-size:9.5px; color:#7dd3fc;">${tagText}</div>
          `;
          card.addEventListener('click', () => {
            if (!unlocked) return;
            window.BTW.Audio.uiClick();
            this.startCampaign2Level(lvl.id);
          });
          grid.appendChild(card);
        }
        return;
      }

      const worldMetaList = (window.BTW.Data && window.BTW.Data.CAMPAIGN_WORLDS) || [
        { id: 'city', name: 'WORLD 1: CITY SECTOR', sub: 'Missions 1-6' }
      ];
      let activeIdx = worldMetaList.findIndex((w) => w.id === this.selectedWorldTab);
      if (activeIdx < 0) {
        activeIdx = 0;
        this.selectedWorldTab = worldMetaList[0].id;
      }
      const activeWorld = worldMetaList[activeIdx];

      if (bannerEl) {
        bannerEl.textContent = activeWorld ? activeWorld.name : '';
      }
      if (subEl) {
        subEl.textContent = (activeWorld && activeWorld.sub) ? activeWorld.sub : '';
      }

      if (btnPrev) btnPrev.disabled = activeIdx <= 0;
      if (btnNext) btnNext.disabled = activeIdx >= worldMetaList.length - 1;

      grid.innerHTML = '';
      const levels = window.BTW.Data.LEVELS.filter((l) => l.world === this.selectedWorldTab).slice(0, 6);

      for (const lvl of levels) {
        const unlocked = !!(this.saveData && this.saveData.infiniteCoins) || lvl.id <= this.saveData.unlockedLevel;
        const isNext = lvl.id === this.saveData.unlockedLevel;
        const stars = this.saveData.levelStars[lvl.id] || 0;
        const isBeaten = stars > 0 || lvl.id < this.saveData.unlockedLevel;

        let dotsHtml = '';
        if (isBeaten) {
          for (let s = 1; s <= 3; s++) {
            dotsHtml += `<span class="level-star-dot${s <= stars ? ' earned' : ''}"></span>`;
          }
        }

        const card = document.createElement('div');
        card.className = `level-card${unlocked ? '' : ' locked'}${isNext ? ' next-level' : ''}${lvl.isBoss ? ' boss-level' : ''}`;
        let bossThumbHtml = '';
        if (lvl.isBoss) {
          const rewardTank = (window.BTW.Data.TANKS || []).find((t) => t.unlockCampaignLevel === lvl.id);
          const thumbUrl = rewardTank ? this.getPlayerTankThumbnail(rewardTank) : '';
          if (thumbUrl) {
            bossThumbHtml = `<img class="boss-tank-thumb" src="${thumbUrl}" alt="${rewardTank.name}">`;
          }
        }
        card.innerHTML = `
          <div class="level-star-dots">${dotsHtml}</div>
          <div class="level-num">
            <span>${lvl.id}</span>
            ${lvl.isBoss ? '<span class="boss-tag">BOSS</span>' : ''}
          </div>
          ${bossThumbHtml ? `<div class="boss-thumb-wrap">${bossThumbHtml}</div>` : '<div style="min-height:10px;"></div>'}
        `;
        card.addEventListener('click', () => {
          if (!unlocked) return;
          window.BTW.Audio.uiClick();
          this.startCampaignLevel(lvl.id);
        });
        grid.appendChild(card);
      }
    },

    startCampaign2Level(lvlId) {
      const list = (window.BTW.Data && window.BTW.Data.CAMPAIGN_2_LEVELS) || [];
      const lvl = list.find((l) => l.id === lvlId);
      if (!lvl) return;
      this.currentCustomCampaign = null;
      this.currentLevel = null;
      this.currentCampaign2Level = lvl;
      this.currentCoopMapId = null;
      this.sim.enemyScaleMult = lvl.enemyScale || 1.05;
      this.sim.enemyAiTier = 0.45;
      this.sim.enemyCoinMult = 1.25;
      this.sim.fogOfWar = !!lvl.fogOfWar;
      this.fogExplored = lvl.fogOfWar ? new Set() : null;
      this.fogSeenEnemies = lvl.fogOfWar ? new Map() : null;
      this.fogMinimapKey = null;
      this.sim.loadMap(lvl.map, lvl.biome || 'cyber', false, false, false, lvl);
      this.camX = this.sim.player.x;
      this.camZ = this.sim.player.z;
      this.showScreen('playing');
      window.BTW.Audio.startMusic();
      this.updateHUD();
    },

    // ================= MATCH LIFECYCLE =================
    startCustomCampaignMap(mapRec, levelNum = 1) {
      if (!mapRec || !Array.isArray(mapRec.map)) return;
      const meta = (window.BTW.Data && window.BTW.Data.getLevelDifficultyMeta)
        ? window.BTW.Data.getLevelDifficultyMeta(levelNum)
        : { levelNum: 1, enemyScale: 0.45, coinScale: 1.1, aiTier: 0.05, reward: 140, parTime: 95, isFogWorld: false };
      const resolved = (window.BTW.Data && window.BTW.Data.populateSpawnLocationsForLevel)
        ? window.BTW.Data.populateSpawnLocationsForLevel(mapRec.map, meta.levelNum)
        : { map: mapRec.map };
      const lvlObj = {
        id: meta.levelNum,
        name: `${mapRec.name} (Tier ${meta.levelNum})`,
        world: mapRec.biome || 'city',
        fogOfWar: !!mapRec.fogOfWar,
        enemyScale: meta.enemyScale,
        coinScale: meta.coinScale,
        aiTier: meta.aiTier,
        reward: meta.reward,
        parTime: meta.parTime,
        isCustomCampaign: true,
        customMapRec: mapRec,
        map: resolved.map
      };
      this.currentCampaign2Level = null;
      this.currentCustomCampaign = { mapRec, levelNum: meta.levelNum };
      this.currentLevel = lvlObj;
      this.sim.enemyScaleMult = lvlObj.enemyScale;
      this.sim.enemyCoinMult = lvlObj.coinScale;
      this.sim.enemyAiTier = lvlObj.aiTier;
      this.sim.fogOfWar = !!lvlObj.fogOfWar;
      this.fogExplored = lvlObj.fogOfWar ? new Set() : null;
      this.fogSeenEnemies = lvlObj.fogOfWar ? new Map() : null;
      this.fogMinimapKey = null;
      this.sim.loadMap(lvlObj.map, lvlObj.world, false, false, false, lvlObj);
      this.camX = this.sim.player.x;
      this.camZ = this.sim.player.z;
      this.showScreen('playing');
      window.BTW.Audio.startMusic();
      this.updateHUD();
    },

    startCampaignLevel(levelId) {
      const lvl = window.BTW.Data.LEVELS.find((l) => l.id === levelId);
      if (!lvl) return;
      this.currentCustomCampaign = null;
      this.currentCampaign2Level = null;
      this.currentLevel = lvl;
      const worldMeta = (window.BTW.Data.CAMPAIGN_WORLDS || []).find((w) => w.id === lvl.world);
      const biome = (worldMeta && worldMeta.visualBiome) || lvl.world;
      this.sim.enemyScaleMult = lvl.enemyScale || 1.0;
      this.sim.enemyCoinMult = lvl.coinScale || 1.0;
      this.sim.enemyAiTier = lvl.aiTier || 0;
      this.sim.fogOfWar = !!lvl.fogOfWar;
      this.fogExplored = lvl.fogOfWar ? new Set() : null;
      this.fogSeenEnemies = lvl.fogOfWar ? new Map() : null;
      this.fogMinimapKey = null;
      this.sim.loadMap(lvl.map, biome, false);
      this.camX = this.sim.player.x;
      this.camZ = this.sim.player.z;
      this.showScreen('playing');
      window.BTW.Audio.startMusic();
      this.updateHUD();
    },

    startSurvival(mapDef, isDraft = false, isFogOfWar = false) {
      this.currentCustomCampaign = null;
      this.currentCampaign2Level = null;
      this.currentLevel = null;
      this.lastSurvivalMapDef = mapDef || null;
      this.lastSurvivalDraft = !!isDraft;
      this.lastSurvivalFogOfWar = !!isFogOfWar;
      const sMap = (mapDef && mapDef.map) || window.BTW.Data.SURVIVAL_MAP;
      const sBiome = (mapDef && mapDef.biome) || 'city';
      const baseDef = mapDef || window.BTW.Data.SURVIVAL_MAP_DEF || { enemySpawns: window.BTW.Data.SURVIVAL_ENEMY_SPAWNS };
      const sDef = { ...baseDef, isSurvivalDraft: !!isDraft, isFogOfWar: !!isFogOfWar };
      this.sim.fogOfWar = !!isFogOfWar;
      this.sim.enemyCoinMult = 2.0;
      this.fogExplored = isFogOfWar ? new Set() : null;
      this.fogSeenEnemies = isFogOfWar ? new Map() : null;
      this.fogMinimapKey = null;
      this.sim.loadMap(sMap, sBiome, true, false, false, sDef);
      this.sim.isSurvivalDraft = !!isDraft;
      this.camX = this.sim.player.x;
      this.camZ = this.sim.player.z;
      this.showScreen('playing');
      window.BTW.Audio.startMusic();
      this.updateHUD();
    },

    openSurvivalDraftModal(clearedWave) {
      if (!this.sim || !this.sim.isSurvivalDraft || this.state !== 'playing') return;
      const modal = document.getElementById('modal-draft-tank');
      const grid = document.getElementById('draft-cards-grid');
      if (!modal || !grid) return;

      this.state = 'drafting';
      this.clearInputState();

      const choices = window.BTW.Data.getBalancedDraftChoices(clearedWave);
      const nextWave = clearedWave + 1;
      const activeAllies = (this.sim.allies || []).filter((a) => a && !a.dead).length;

      const titleEl = document.getElementById('draft-modal-title');
      const subEl = document.getElementById('draft-modal-sub');
      const tierEl = document.getElementById('draft-tier-label');
      const squadEl = document.getElementById('draft-squad-status');

      if (titleEl) titleEl.textContent = `ROUND ${clearedWave} CLEARED`;
      if (subEl) subEl.textContent = `DRAFT 1 OF 3 ALLIED TANKS FOR WAVE ${nextWave}`;
      if (tierEl) tierEl.textContent = (choices[0] && choices[0].tierLabel) || 'TIER I - LIGHT DIVISION';
      if (squadEl) squadEl.textContent = `ACTIVE ALLIES: ${activeAllies} • NO RESPAWN ON DEATH`;

      grid.innerHTML = '';
      for (const opt of choices) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'draft-tank-card';
        card.style.setProperty('--draft-accent', opt.hullColor || '#38bdf8');

        const isMedic = opt.role === 'support_heal' || opt.weaponType === 'heal_cannon';
        const isBoost = opt.role === 'support_speed' || opt.weaponType === 'speed_pulse';
        const dmgLabel = isMedic ? 'HEAL' : (isBoost ? 'BOOST' : 'DMG');
        const dmgVal = isMedic
          ? `+${opt.healAmount}`
          : (isBoost ? `${opt.buffDuration}s` : `${opt.damage}`);

        card.innerHTML = `
          <div>
            <div class="draft-card-top">
              <span class="draft-role-badge">${opt.roleTag || 'ALLY'}</span>
              <span class="draft-power-badge">PWR ${opt.powerRating}</span>
            </div>
            <div class="draft-tank-name">${opt.name.toUpperCase()}</div>
            <div class="draft-weapon-label">${(opt.weaponLabel || 'STANDARD CANNON').toUpperCase()}</div>
          </div>
          <div class="draft-stats-grid">
            <div class="draft-stat-cell"><span class="draft-stat-k">HP</span><span class="draft-stat-v">${opt.hp}</span></div>
            <div class="draft-stat-cell"><span class="draft-stat-k">${dmgLabel}</span><span class="draft-stat-v">${dmgVal}</span></div>
            <div class="draft-stat-cell"><span class="draft-stat-k">ROF</span><span class="draft-stat-v">${opt.fireRate}/s</span></div>
            <div class="draft-stat-cell"><span class="draft-stat-k">SPD</span><span class="draft-stat-v">${opt.speed}</span></div>
          </div>
          <div class="draft-pick-footer">SELECT ALLY</div>
        `;
        card.addEventListener('click', () => {
          this.selectSurvivalDraftOption(opt);
        });
        grid.appendChild(card);
      }

      modal.classList.add('active');
    },

    selectSurvivalDraftOption(opt) {
      if (!this.sim || this.state !== 'drafting') return;
      if (window.BTW && window.BTW.Audio) window.BTW.Audio.uiClick();
      const modal = document.getElementById('modal-draft-tank');
      if (modal) modal.classList.remove('active');

      this.sim.spawnDraftAlly(opt);
      this.sim.awaitingDraft = false;
      this.sim.waveCooldown = 0.45;
      this.clearInputState();
      this.blurFocusedControl();
      this.state = 'playing';
      this.lastTime = performance.now();
      this.updateHUD();
    },

    startDuelMatch(isHost) {
      this.currentCustomCampaign = null;
      this.currentCampaign2Level = null;
      this.currentLevel = null;
      this.sim.loadMap(window.BTW.Data.DUEL_MAP, 'city', false, true, false);
      this.camX = this.sim.player.x;
      this.camZ = this.sim.player.z;
      this.showScreen('playing');
      window.BTW.Audio.startMusic();
      this.updateHUD();
    },

    startCoopMatch(isHost) {
      this.currentCustomCampaign = null;
      this.currentCampaign2Level = null;
      this.currentLevel = null;
      this.currentCoopMapId = (this.net && this.net.selectedMapId) || 'fortress';
      if (this.net && !this.net.inParty && isHost !== undefined) {
        this.net.isHost = !!isHost;
      }
      const fortressDef = window.BTW.Data.MP_MAPS.find((m) => m.id === (this.currentCoopMapId || 'fortress')) || null;
      const isFog = !!this.lastCoopFogOfWar;
      this.sim.fogOfWar = isFog;
      this.fogExplored = isFog ? new Set() : null;
      this.fogSeenEnemies = isFog ? new Map() : null;
      this.fogMinimapKey = null;
      this.sim.loadMap((fortressDef && fortressDef.map) || window.BTW.Data.COOP_MAP, (fortressDef && fortressDef.biome) || 'city', true, false, true, fortressDef);
      this.camX = this.sim.player.x;
      this.camZ = this.sim.player.z;
      this.showScreen('playing');
      window.BTW.Audio.startMusic();
      this.updateHUD();
    },

    getDefaultTerritoryUnitCounts() {
      return {
        t34: 5,
        sniper: 5,
        tiger_assault: 3,
        titan_heavy: 2,
        bunker_builder: 3,
        wall_builder: 2,
        heal: 2,
        speed: 1,
        net: 1
      };
    },

    getDefaultTerritorySetup() {
      const savedCounts = (this.saveData && this.saveData.territoryUnitCounts) || {};
      return {
        side: 'blue',
        spawnRate: 1.0,
        mapScale: 1.0,
        coreHp: 8000,
        outposts: 'balanced',
        builders: 'normal',
        breakthroughWaves: true,
        unitCounts: { ...this.getDefaultTerritoryUnitCounts(), ...savedCounts }
      };
    },

    initTerritorySetupModal() {
      if (!this.territorySetupConfig) {
        this.territorySetupConfig = this.getDefaultTerritorySetup();
      }
      if (!this.territorySetupConfig.unitCounts) {
        this.territorySetupConfig.unitCounts = this.getDefaultTerritoryUnitCounts();
      }
      const modal = document.getElementById('modal-territory-setup');
      if (!modal) return;

      const unitCatalog = [
        { key: 't34', name: 'T-34-85 Vanguard', tier: 'MEDIUM • 190 HP' },
        { key: 'sniper', name: 'Sniper Tank', tier: 'RAIL • 135 HP' },
        { key: 'tiger_assault', name: 'Tiger I Assault', tier: 'HEAVY • 240 HP' },
        { key: 'titan_heavy', name: 'Titan Heavy', tier: 'ELITE • 260 HP' },
        { key: 'bunker_builder', name: 'Bunker Engineer', tier: 'BUILD • 175 HP' },
        { key: 'wall_builder', name: 'Wall Engineer', tier: 'BUILD • 190 HP' },
        { key: 'heal', name: 'Field Medic', tier: 'HEAL • 140 HP' },
        { key: 'speed', name: 'Overdrive Booster', tier: 'BUFF • 130 HP' },
        { key: 'net', name: 'Net Enforcer', tier: 'SNARE • 150 HP' }
      ];

      const renderUnitCounts = () => {
        const grid = document.getElementById('tw-unit-counts-grid');
        if (!grid) return;
        const counts = this.territorySetupConfig.unitCounts || this.getDefaultTerritoryUnitCounts();
        grid.innerHTML = '';
        for (const u of unitCatalog) {
          const val = Math.max(0, Math.min(12, Number(counts[u.key] ?? 0)));
          const row = document.createElement('div');
          row.className = 'tw-unit-row';
          row.innerHTML = `
            <div class="tw-unit-meta">
              <div class="tw-unit-name">${u.name}</div>
              <div class="tw-unit-tier">${u.tier}</div>
            </div>
            <div class="tw-unit-stepper">
              <button type="button" class="tw-step-btn" data-tw-unit="${u.key}" data-delta="-1">-</button>
              <span class="tw-step-val">${val}</span>
              <button type="button" class="tw-step-btn" data-tw-unit="${u.key}" data-delta="1">+</button>
            </div>
          `;
          row.querySelectorAll('.tw-step-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
              const key = btn.dataset.twUnit;
              const delta = parseInt(btn.dataset.delta, 10) || 0;
              const cur = Math.max(0, Math.min(12, Number(this.territorySetupConfig.unitCounts[key] ?? 0)));
              const next = Math.max(0, Math.min(12, cur + delta));
              this.territorySetupConfig.unitCounts[key] = next;
              if (this.saveData) {
                this.saveData.territoryUnitCounts = { ...this.territorySetupConfig.unitCounts };
                this.save();
              }
              window.BTW.Audio.uiClick();
              renderUnitCounts();
            });
          });
          grid.appendChild(row);
        }
      };

      const syncUI = () => {
        const cfg = this.territorySetupConfig;
        modal.querySelectorAll('[data-tw-side]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.twSide === cfg.side);
        });
        const slider = document.getElementById('tw-spawn-rate-slider');
        if (slider) slider.value = String(cfg.spawnRate);
        const rateVal = document.getElementById('tw-spawn-rate-val');
        if (rateVal) {
          const intervalSec = (14.0 / Math.max(0.25, cfg.spawnRate)).toFixed(1);
          rateVal.textContent = `${Number(cfg.spawnRate).toFixed(2)}× (${intervalSec}s)`;
        }
        modal.querySelectorAll('#tw-spawn-rate-presets [data-rate]').forEach((btn) => {
          btn.classList.toggle('active', Math.abs(parseFloat(btn.dataset.rate) - cfg.spawnRate) < 0.01);
        });
        const coreVal = document.getElementById('tw-core-hp-val');
        if (coreVal) coreVal.textContent = `${Number(cfg.coreHp).toLocaleString()} HP`;
        modal.querySelectorAll('#tw-core-hp-presets [data-hp]').forEach((btn) => {
          btn.classList.toggle('active', parseInt(btn.dataset.hp, 10) === cfg.coreHp);
        });
        const mapScale = Math.max(0.5, Math.min(1.5, Number(cfg.mapScale) || 1.0));
        const mapSlider = document.getElementById('tw-map-scale-slider');
        if (mapSlider) mapSlider.value = String(mapScale);
        const mapVal = document.getElementById('tw-map-scale-val');
        if (mapVal) {
          mapVal.textContent = `${mapScale.toFixed(2)}× (${Math.round(250 * mapScale)}×${Math.round(120 * mapScale)})`;
        }
        modal.querySelectorAll('#tw-map-scale-presets [data-scale]').forEach((btn) => {
          btn.classList.toggle('active', Math.abs(parseFloat(btn.dataset.scale) - mapScale) < 0.01);
        });
        modal.querySelectorAll('#tw-outpost-presets [data-outposts]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.outposts === cfg.outposts);
        });
        modal.querySelectorAll('#tw-builder-presets [data-builders]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.builders === cfg.builders);
        });
        const btBtn = document.getElementById('tw-breakthrough-toggle');
        if (btBtn) {
          btBtn.classList.toggle('active', !!cfg.breakthroughWaves);
          btBtn.textContent = cfg.breakthroughWaves ? 'BREAKTHROUGH: ON' : 'BREAKTHROUGH: OFF';
        }
        renderUnitCounts();
      };

      const resetCountsBtn = document.getElementById('tw-reset-unit-counts');
      if (resetCountsBtn) {
        resetCountsBtn.addEventListener('click', () => {
          this.territorySetupConfig.unitCounts = this.getDefaultTerritoryUnitCounts();
          if (this.saveData) {
            this.saveData.territoryUnitCounts = { ...this.territorySetupConfig.unitCounts };
            this.save();
          }
          window.BTW.Audio.uiClick();
          renderUnitCounts();
        });
      }

      this._syncTerritorySetupUI = syncUI;

      modal.querySelectorAll('[data-tw-side]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.territorySetupConfig.side = btn.dataset.twSide || 'blue';
          window.BTW.Audio.uiClick();
          syncUI();
        });
      });

      const slider = document.getElementById('tw-spawn-rate-slider');
      if (slider) {
        slider.addEventListener('input', () => {
          this.territorySetupConfig.spawnRate = Math.max(0.5, Math.min(3.0, parseFloat(slider.value) || 1.0));
          syncUI();
        });
      }

      modal.querySelectorAll('#tw-spawn-rate-presets [data-rate]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.territorySetupConfig.spawnRate = parseFloat(btn.dataset.rate) || 1.0;
          window.BTW.Audio.uiClick();
          syncUI();
        });
      });

      modal.querySelectorAll('#tw-core-hp-presets [data-hp]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.territorySetupConfig.coreHp = parseInt(btn.dataset.hp, 10) || 8000;
          window.BTW.Audio.uiClick();
          syncUI();
        });
      });

      const mapScaleSlider = document.getElementById('tw-map-scale-slider');
      if (mapScaleSlider) {
        mapScaleSlider.addEventListener('input', () => {
          this.territorySetupConfig.mapScale = Math.max(0.5, Math.min(1.5, parseFloat(mapScaleSlider.value) || 1.0));
          syncUI();
        });
      }

      modal.querySelectorAll('#tw-map-scale-presets [data-scale]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.territorySetupConfig.mapScale = parseFloat(btn.dataset.scale) || 1.0;
          window.BTW.Audio.uiClick();
          syncUI();
        });
      });

      modal.querySelectorAll('#tw-outpost-presets [data-outposts]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.territorySetupConfig.outposts = btn.dataset.outposts || 'balanced';
          window.BTW.Audio.uiClick();
          syncUI();
        });
      });

      modal.querySelectorAll('#tw-builder-presets [data-builders]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.territorySetupConfig.builders = btn.dataset.builders || 'normal';
          window.BTW.Audio.uiClick();
          syncUI();
        });
      });

      const btBtn = document.getElementById('tw-breakthrough-toggle');
      if (btBtn) {
        btBtn.addEventListener('click', () => {
          this.territorySetupConfig.breakthroughWaves = !this.territorySetupConfig.breakthroughWaves;
          window.BTW.Audio.uiClick();
          syncUI();
        });
      }

      const btnBack = document.getElementById('btn-territory-setup-back');
      if (btnBack) {
        btnBack.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          modal.classList.remove('active');
          const pm = document.getElementById('modal-play-modes');
          if (pm) pm.classList.add('active');
        });
      }

      const btnCoop = document.getElementById('btn-territory-setup-coop');
      if (btnCoop) {
        btnCoop.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          modal.classList.remove('active');
          if (this.net && this.net.inParty) {
            this.currentCoopMapId = 'territory_war';
            this.net.selectedMapId = 'territory_war';
            if (this.net.isHost && typeof this.net.updatePartySettings === 'function') {
              this.net.updatePartySettings('coop_territory', 'territory_war');
            }
            this.showScreen('party');
            this.renderPartyLobby();
          } else {
            this.selectedMpMode = 'coop';
            this.currentCoopMapId = 'territory_war';
            if (this.net) this.net.selectedMapId = 'territory_war';
            this.showScreen('duel');
            this.renderMpLobby();
          }
        });
      }

      const btnDeploy = document.getElementById('btn-territory-setup-deploy');
      if (btnDeploy) {
        btnDeploy.addEventListener('click', () => {
          window.BTW.Audio.uiClick();
          modal.classList.remove('active');
          this.startTerritoryWar(false, this.territorySetupConfig);
        });
      }

      syncUI();
    },

    openTerritorySetupModal() {
      if (!this.territorySetupConfig) {
        this.territorySetupConfig = this.getDefaultTerritorySetup();
      }
      if (typeof this._syncTerritorySetupUI === 'function') {
        this._syncTerritorySetupUI();
      }
      const modal = document.getElementById('modal-territory-setup');
      if (modal) modal.classList.add('active');
    },

    startTerritoryWar(isCoop = false, setupConfig = null) {
      this.currentCustomCampaign = null;
      this.currentCampaign2Level = null;
      this.currentLevel = null;
      this.currentCoopMapId = 'territory_war';
      const cfg = setupConfig || this.territorySetupConfig || this.getDefaultTerritorySetup();
      this.territorySetupConfig = { ...cfg };
      const mapScale = Math.max(0.5, Math.min(1.5, Number(cfg.mapScale) || 1.0));
      const def = (window.BTW.Data && typeof window.BTW.Data.buildTerritoryWarMapDef === 'function')
        ? window.BTW.Data.buildTerritoryWarMapDef(mapScale)
        : ((window.BTW.Data && window.BTW.Data.TERRITORY_WAR_MAP_DEF)
          || (window.BTW.Data && window.BTW.Data.MP_MAPS && window.BTW.Data.MP_MAPS.find((m) => m.id === 'territory_war')));
      const mapGrid = (def && def.map) || (window.BTW.Data && window.BTW.Data.buildTerritoryWarMap && window.BTW.Data.buildTerritoryWarMap(mapScale));
      if (isCoop && this.net && !this.net.inParty) {
        this.net.isHost = true;
      }
      this.sim.territorySetupConfig = { ...cfg };
      this.sim.loadMap(mapGrid, 'city', true, false, !!isCoop, def);
      if (this.sim.isSpectator) {
        this.camX = (this.sim.cols || 250) * 0.5;
        this.camZ = (this.sim.rows || 120) * 0.5;
        this.spectatorZoom = 1.4;
      } else {
        this.camX = this.sim.player.x;
        this.camZ = this.sim.player.z;
        this.spectatorZoom = 1.0;
      }
      this.showScreen('playing');
      window.BTW.Audio.startMusic();
      this.updateHUD();
    },

    restartCurrentMatch() {
      if (this.currentCustomCampaign) {
        this.startCustomCampaignMap(this.currentCustomCampaign.mapRec, this.currentCustomCampaign.levelNum);
      } else if (this.currentCampaign2Level) {
        this.startCampaign2Level(this.currentCampaign2Level.id);
      } else if (this.currentLevel) {
        this.startCampaignLevel(this.currentLevel.id);
      } else if (this.sim.isTerritory) {
        this.startTerritoryWar(this.sim.isCoop);
      } else if (this.sim.isCoop) {
        this.startCoopMatch(this.net ? this.net.isHost : true);
      } else if (this.sim.isDuel) {
        this.startDuelMatch(this.net ? this.net.isHost : true);
      } else {
        this.startSurvival(this.lastSurvivalMapDef, this.lastSurvivalDraft, this.lastSurvivalFogOfWar);
      }
    },

    pauseGame() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.clearInputState();
      document.getElementById('modal-pause').classList.add('active');
    },

    resumeGame() {
      if (this.state !== 'paused') return;
      this.closeModals();
      this.clearInputState();
      this.blurFocusedControl();
      this.state = 'playing';
      this.lastTime = performance.now();
    },

    useSupply(type) {
      if (this.state !== 'playing') return;
      const p = this.sim.player;
      if (!p || p.dead || p.downed) return;
      if ((this.saveData.supplies[type] || 0) <= 0) return;

      if (type === 'mine') {
        if (this.sim.placePlayerMine()) {
          this.saveData.supplies.mine--;
          this.save();
        }
      } else if (type === 'shield') {
        if (p.shieldTimer > 1.5) return;
        p.shieldTimer = 7.5;
        this.saveData.supplies.shield--;
        window.BTW.Audio.powerup();
        this.sim.addTextPopup(p.x, p.z, 'SHIELD ACTIVE!', '#33f0ff');
        this.save();
      } else if (type === 'repair') {
        if (p.hp >= p.maxHp) return;
        const heal = Math.round(p.maxHp * 0.55);
        p.hp = Math.min(p.maxHp, +(p.hp + heal).toFixed(4));
        this.saveData.supplies.repair--;
        window.BTW.Audio.powerup();
        this.sim.addTextPopup(p.x, p.z, `+${heal} REPAIRED`, '#4cd964');
        this.save();
      }
      this.updateHUD();
    },

    checkMatchOutcome() {
      const p = this.sim.player;
      if (!p) return;

      if (this.sim.isTerritory) {
        const enemyDown = this.sim.enemyCore && this.sim.enemyCore.hp <= 0;
        const alliedDown = this.sim.alliedCore && this.sim.alliedCore.hp <= 0;
        if (enemyDown || alliedDown) {
          window.BTW.Audio.stopMusic();
          this.state = 'result';
          this.mouseDown = false;
          const blueHeld = (this.sim.territoryHexes && this.sim.territoryHexes.length > 0)
            ? (this.sim.blueHexCount || 0)
            : (this.sim.strongpoints || []).filter((s) => s.owner === 'player' || s.owner === 'allied').length;
          const redHeld = (this.sim.territoryHexes && this.sim.territoryHexes.length > 0)
            ? (this.sim.redHexCount || 0)
            : (this.sim.strongpoints || []).filter((s) => s.owner === 'enemy').length;
          const totalZones = (this.sim.territoryHexes && this.sim.territoryHexes.length > 0)
            ? (this.sim.totalHexCount || this.sim.territoryHexes.length)
            : (this.sim.strongpoints || []).length;
          const zoneLabel = (this.sim.territoryHexes && this.sim.territoryHexes.length > 0) ? 'Hexes' : 'Strongpoints';
          if (this.sim.isSpectator) {
            window.BTW.Audio.victory();
            const winnerLabel = enemyDown ? 'BLUE ALLIANCE VICTORY!' : 'RED EMPIRE VICTORY!';
            const summaryLines = [
              winnerLabel,
              enemyDown ? 'Red Empire Citadel Core destroyed!' : 'Blue Alliance Citadel Core destroyed!',
              `${zoneLabel} — Blue: ${blueHeld} | Red: ${redHeld}`,
              `Wave Count: ${this.sim.territoryWaveCount || 0}`
            ];
            this.showResultModal(true, 3, summaryLines);
            return;
          }
          const isRedSide = this.sim.territorySide === 'red';
          const playerWon = isRedSide ? alliedDown : enemyDown;
          if (playerWon) {
            window.BTW.Audio.victory();
            const citadelBonus = 500;
            this.addCoins(citadelBonus);
            const strongholdsHeld = isRedSide ? redHeld : blueHeld;
            const summaryLines = [
              isRedSide ? 'RED EMPIRE VICTORY!' : 'FRONTLINE VICTORY!',
              isRedSide ? 'Allied Citadel Core successfully destroyed!' : 'Enemy Citadel Core successfully destroyed!',
              `${zoneLabel} Controlled: ${strongholdsHeld}/${totalZones}`,
              `Hostiles Crushed: ${this.sim.kills}`,
              `Conquest Bounty: +${citadelBonus} Coins`
            ];
            if (this.sim.isCoop) {
              this.recordCoopRun('territory_war', Math.max(1, this.sim.wave || 1), this.sim.kills, this.sim.coinsEarned + citadelBonus);
            }
            this.showResultModal(true, 3, summaryLines);
            return;
          } else {
            window.BTW.Audio.defeat();
            const strongholdsHeld = isRedSide ? redHeld : blueHeld;
            const summaryLines = [
              'FRONTLINE DEFEAT!',
              isRedSide ? 'Red Empire Citadel Core was annihilated!' : 'Allied Citadel Core was annihilated!',
              `${zoneLabel} Controlled: ${strongholdsHeld}/${totalZones}`,
              `Hostiles Neutralized: ${this.sim.kills}`,
              `Salvaged Coins: +${this.sim.coinsEarned}`
            ];
            if (this.sim.isCoop) {
              this.recordCoopRun('territory_war', Math.max(1, this.sim.wave || 1), this.sim.kills, this.sim.coinsEarned);
            }
            this.showResultModal(false, 0, summaryLines);
            return;
          }
        }
      }

      if (this.sim.isCoop && !this.sim.isTerritory) {
        const myDown = p.dead || p.downed;
        let anyAllyAlive = false;
        if (this.sim.remotePlayers && this.sim.remotePlayers.size > 0) {
          for (const rp of this.sim.remotePlayers.values()) {
            if (!rp.dead && !rp.downed) {
              anyAllyAlive = true;
              break;
            }
          }
        } else if (this.sim.teammate) {
          anyAllyAlive = !this.sim.teammate.dead && !this.sim.teammate.downed;
        }

        if (myDown && !anyAllyAlive) {
          const reached = Math.max(1, this.sim.wave - 1);
          const currentMap = this.currentCoopMapId || (this.net && this.net.selectedMapId) || 'fortress';
          if (this.net && typeof this.net.send === 'function') {
            this.net.send({
              type: 'match_end',
              mode: 'coop',
              reason: 'squad_wiped',
              mapId: currentMap,
              wave: reached,
              kills: this.sim.kills,
              coins: this.sim.coinsEarned
            });
          }
          this.handleMatchEnd({
            mode: 'coop',
            reason: 'squad_wiped',
            mapId: currentMap,
            wave: reached,
            kills: this.sim.kills,
            coins: this.sim.coinsEarned
          });
          return;
        }
        if (this.sim.isSurvival) return;
      }

      const genLost = !!(this.sim.isGeneratorSiege && this.sim.playerGenerator && this.sim.playerGenerator.hp <= 0);
      if (p.dead || genLost) {
        if (this.sim.isDuel) {
          const myId = (this.net && this.net.myId) || (p && p.id) || 'local';
          let oppId = null;
          if (this.sim.remotePlayers && this.sim.remotePlayers.size > 0) {
            for (const rp of this.sim.remotePlayers.values()) {
              if (rp && rp.id && rp.id !== myId) {
                oppId = rp.id;
                break;
              }
            }
          }
          if (!oppId) {
            oppId = (this.net && this.net.isHost) ? 'guest_2' : 'host';
          }
          if (this.net && typeof this.net.send === 'function') {
            this.net.send({
              type: 'match_end',
              mode: 'duel',
              winnerId: oppId,
              loserId: (this.net && this.net.myId) || 'local'
            });
            this.net.send({
              type: 'tank_sync',
              id: this.net.myId,
              x: +p.x.toFixed(2),
              z: +p.z.toFixed(2),
              bodyAngle: +p.bodyAngle.toFixed(4),
              turretAngle: +p.turretAngle.toFixed(4),
              hp: 0,
              maxHp: p.maxHp,
              dead: true
            });
          }
          this.handleMatchEnd({
            mode: 'duel',
            winnerId: oppId,
            loserId: (this.net && this.net.myId) || 'local'
          });
          return;
        }

        if (this.sim.isTerritory) {
          // In Territory War, player continuously respawns at Allied outposts until Citadel Cores fall!
          return;
        }

        window.BTW.Audio.stopMusic();
        window.BTW.Audio.defeat();
        this.state = 'result';
        this.mouseDown = false;

        if (this.sim.isSurvival) {
          const reached = Math.max(1, this.sim.wave - 1);
          if (reached > this.saveData.bestWave) {
            this.saveData.bestWave = reached;
            this.save();
          }
          const lines = [
            `Waves Cleared: ${reached - 1}`,
            `Tanks Destroyed: ${this.sim.kills}`,
            `Coins Collected: +${this.sim.coinsEarned}`
          ];
          if (this.sim.isSurvivalDraft) {
            const aliveAllies = (this.sim.allies || []).filter((a) => a && !a.dead).length;
            lines.push(`Surviving Allies: ${aliveAllies}`);
          }
          this.showResultModal(false, 0, lines);
        } else {
          const activeCampLvl = this.currentCampaign2Level || this.currentLevel;
          const failLine = genLost
            ? 'Home Generator Destroyed!'
            : `Mission Failed: ${activeCampLvl ? activeCampLvl.name : 'Mission'}`;
          this.showResultModal(false, 0, [
            failLine,
            `Tanks Destroyed: ${this.sim.kills}`,
            `Coins Kept: +${this.sim.coinsEarned}`
          ]);
        }
        return;
      }

      const objWon = !!(this.sim.objectivePoint && !p.dead && Math.hypot(p.x - this.sim.objectivePoint.x, p.z - this.sim.objectivePoint.z) <= (this.sim.objectivePoint.radius || 1.5));
      const genWon = !!(this.sim.isGeneratorSiege && this.sim.generators && this.sim.generators.length > 0 && this.sim.generators.every((g) => g.owner === 'player'));
      if (!this.sim.isSurvival && (objWon || genWon || (!this.sim.objectivePoint && !this.sim.isGeneratorSiege && !this.sim.hasRemainingCombatEnemies()))) {
        if (this.sim.isDuel) {
          if (!this.sim.remotePlayers || this.sim.remotePlayers.size === 0) {
            return;
          }
          const opp = this.sim.remotePlayers.values().next().value;
          const myId = (this.net && this.net.myId) || 'local';
          if (this.net && typeof this.net.send === 'function') {
            this.net.send({
              type: 'match_end',
              mode: 'duel',
              winnerId: myId,
              loserId: opp ? opp.id : null
            });
          }
          this.handleMatchEnd({
            mode: 'duel',
            winnerId: myId,
            loserId: opp ? opp.id : null
          });
          return;
        }

        window.BTW.Audio.stopMusic();
        window.BTW.Audio.victory();
        this.state = 'result';
        this.mouseDown = false;

        const activeCampLvl = this.currentCampaign2Level || this.currentLevel;
        const hpRatio = p.hp / p.maxHp;
        let stars = 1;
        if (hpRatio >= 0.45 || this.sim.elapsed <= activeCampLvl.parTime) stars = 2;
        if (hpRatio >= 0.65 && this.sim.elapsed <= activeCampLvl.parTime) stars = 3;

        if (this.currentCampaign2Level) {
          if (!this.saveData.campaign2Stars) this.saveData.campaign2Stars = {};
          const prevC2 = this.saveData.campaign2Stars[this.currentCampaign2Level.id] || 0;
          if (stars > prevC2) this.saveData.campaign2Stars[this.currentCampaign2Level.id] = stars;
          if (this.currentCampaign2Level.world === 'generators') {
            if (this.currentCampaign2Level.num >= (this.saveData.unlockedCampaign2World2Level || 7)) {
              this.saveData.unlockedCampaign2World2Level = this.currentCampaign2Level.num + 1;
            }
          } else if (this.currentCampaign2Level.num >= (this.saveData.unlockedCampaign2Level || 1)) {
            this.saveData.unlockedCampaign2Level = this.currentCampaign2Level.num + 1;
          }
          this.save();
        } else if (this.currentLevel && !this.currentLevel.isCustomCampaign) {
          const prevStars = this.saveData.levelStars[this.currentLevel.id] || 0;
          if (stars > prevStars) {
            this.saveData.levelStars[this.currentLevel.id] = stars;
          }
          if (this.currentLevel.id >= this.saveData.unlockedLevel) {
            this.saveData.unlockedLevel = Math.min(window.BTW.Data.LEVELS.length, this.currentLevel.id + 1);
          }
        }

        const missionBonus = Math.max(1, Math.round(activeCampLvl.reward * 0.5));
        this.addCoins(missionBonus);
        const newlyUnlockedCampaignTanks = (this.currentLevel && !this.currentLevel.isCustomCampaign) ? this.syncCampaignTankUnlocks(true) : [];

        const resultLines = [
          `Mission Complete: ${activeCampLvl.name}`,
          `Mission Reward: +${missionBonus} Coins`,
          `Battle Loot: +${this.sim.coinsEarned} Coins`,
          `Clear Time: ${this.sim.elapsed.toFixed(1)}s`
        ];
        for (const unlockedTank of newlyUnlockedCampaignTanks) {
          resultLines.push(`🎉 TANK UNLOCKED: ${unlockedTank.name}!`);
        }

        this.showResultModal(true, stars, resultLines);
      }
    },

    showResultModal(victory, stars, lines) {
      this.state = 'result';
      this.mouseDown = false;
      this.clearInputState();
      const modal = document.getElementById('modal-result');
      const card = modal ? modal.querySelector('.modal-card') : null;
      const title = document.getElementById('result-title');
      const starsEl = document.getElementById('result-stars');
      const sumEl = document.getElementById('result-summary');
      const nextBtn = document.getElementById('btn-next-level');
      const retryBtn = document.getElementById('btn-retry-level');
      const lbBtn = document.getElementById('btn-result-leaderboard');
      const hangarBtn = document.getElementById('btn-result-hangar');

      if (this._resultAnimCancel) {
        this._resultAnimCancel();
        this._resultAnimCancel = null;
      }
      if (card) {
        card.classList.toggle('death-screen', !victory);
      }

      title.textContent = victory ? 'VICTORY!' : (this.sim.isSurvivalDraft ? 'SQUAD DRAFT OVER' : (this.sim.isSurvival ? 'SURVIVAL OVER' : 'TANK DESTROYED'));
      title.style.color = victory ? '#4cd964' : '#ff4d4d';

      if (victory) {
        starsEl.style.display = 'block';
        starsEl.innerHTML = [1, 2, 3]
          .map((s) => `<span class="${s <= stars ? 'earned' : ''}">&#9733;</span>`)
          .join('');
      } else {
        starsEl.style.display = 'none';
      }

      if (retryBtn) {
        retryBtn.textContent = victory ? 'REPLAY' : 'RETRY';
        retryBtn.className = victory ? 'btn btn-blue' : 'btn btn-red';
      }

      if (lines.length > 1) {
        const parsedRows = lines.map((l, idx) => {
          if (idx === 0) return { html: `<div>${l}</div>`, animate: false };
          const numMatch = l.match(/^(.*?)(\d+(?:\.\d+)?)(.*)$/);
          if (numMatch) {
            const prefix = numMatch[1];
            const target = parseFloat(numMatch[2]);
            const decimals = numMatch[2].includes('.') ? numMatch[2].split('.')[1].length : 0;
            const suffix = numMatch[3];
            return {
              animate: true,
              target,
              decimals,
              rowId: `res-anim-row-${idx}`,
              numId: `res-anim-num-${idx}`,
              html: `<div id="res-anim-row-${idx}" style="opacity:0; transform:translateX(36px); transition:opacity 0.24s ease-out, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);">${prefix}<span id="res-anim-num-${idx}">${decimals > 0 ? (0).toFixed(decimals) : '0'}</span>${suffix}</div>`
            };
          }
          return {
            animate: true,
            target: null,
            decimals: 0,
            rowId: `res-anim-row-${idx}`,
            numId: null,
            html: `<div id="res-anim-row-${idx}" style="opacity:0; transform:translateX(36px); transition:opacity 0.24s ease-out, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);">${l}</div>`
          };
        });

        sumEl.innerHTML = parsedRows.map((r) => r.html).join('');

        let cancelled = false;
        const rafIds = [];
        const timers = [];
        this._resultAnimCancel = () => {
          cancelled = true;
          for (const id of rafIds) cancelAnimationFrame(id);
          for (const t of timers) clearTimeout(t);
        };

        const animateVal = (el, target, decimals, durationMs, done) => {
          if (!el || cancelled) return;
          if (target === null || target <= 0) {
            if (target !== null) el.textContent = decimals > 0 ? target.toFixed(decimals) : '0';
            if (done) done();
            return;
          }
          const t0 = performance.now();
          const tick = (now) => {
            if (cancelled) return;
            const p = Math.min(1, (now - t0) / durationMs);
            const eased = 1 - Math.pow(1 - p, 2);
            const cur = target * eased;
            el.textContent = decimals > 0 ? cur.toFixed(decimals) : String(Math.round(cur));
            if (p < 1) {
              rafIds.push(requestAnimationFrame(tick));
            } else {
              el.textContent = decimals > 0 ? target.toFixed(decimals) : String(target);
              if (done) done();
            }
          };
          rafIds.push(requestAnimationFrame(tick));
        };

        const animQueue = parsedRows.filter((r) => r.animate);
        const runStep = (stepIdx) => {
          if (cancelled || stepIdx >= animQueue.length) return;
          const item = animQueue[stepIdx];
          timers.push(setTimeout(() => {
            if (cancelled) return;
            const rowEl = document.getElementById(item.rowId);
            const numEl = item.numId ? document.getElementById(item.numId) : null;
            if (rowEl) {
              rowEl.style.opacity = '1';
              rowEl.style.transform = 'translateX(0)';
            }
            animateVal(numEl, item.target, item.decimals, 460, () => runStep(stepIdx + 1));
          }, 140));
        };
        runStep(0);
      } else {
        sumEl.innerHTML = lines.map((l) => `<div>${l}</div>`).join('');
      }

      if (this.net && this.net.inParty) {
        nextBtn.style.display = 'none';
        if (retryBtn) retryBtn.style.display = 'none';
        if (lbBtn) lbBtn.style.display = 'none';
        if (hangarBtn) hangarBtn.textContent = 'RETURN TO SQUAD';
      } else {
        const c2List = (window.BTW.Data && window.BTW.Data.CAMPAIGN_2_LEVELS) || [];
        const hasNextC2 = !!(this.currentCampaign2Level && c2List.some((l) => (l.world || 'tactical') === (this.currentCampaign2Level.world || 'tactical') && l.num === this.currentCampaign2Level.num + 1));
        const hasNextC1 = !!(this.currentLevel && !this.currentLevel.isCustomCampaign && this.currentLevel.id < window.BTW.Data.LEVELS.length);
        const hasNext = victory && (hasNextC2 || hasNextC1);
        nextBtn.style.display = hasNext ? 'inline-flex' : 'none';
        if (retryBtn) retryBtn.style.display = 'inline-flex';
        if (lbBtn) {
          const isCampaignResult = !this.sim.isSurvival && !this.sim.isDuel && !this.sim.isTerritory;
          lbBtn.style.display = isCampaignResult ? 'none' : 'inline-flex';
        }
        if (hangarBtn) hangarBtn.textContent = 'PLAY MENU';
      }
      modal.classList.add('active');
    },

    handleMatchEnd(data) {
      if (this.state === 'result') return;

      if (data.mode === 'duel') {
        const myId = (this.net && this.net.myId) || 'local';
        const iAmWinner = data.winnerId === myId || (data.loserId && data.loserId !== myId);
        window.BTW.Audio.stopMusic();
        if (iAmWinner) {
          window.BTW.Audio.victory();
          this.state = 'result';
          this.mouseDown = false;
          this.addCoins(100);
          this.showResultModal(true, 3, [
            'Match Result: VICTORY!',
            'Opponent tank destroyed in 1v1 duel.',
            'Prize: +100 Coins'
          ]);
        } else {
          window.BTW.Audio.defeat();
          this.state = 'result';
          this.mouseDown = false;
          this.showResultModal(false, 0, [
            'Match Result: DEFEAT',
            'Your tank was destroyed in the 1v1 duel.',
            'Better luck next round!'
          ]);
        }
      } else if (data.mode === 'coop') {
        window.BTW.Audio.stopMusic();
        window.BTW.Audio.defeat();
        this.state = 'result';
        this.mouseDown = false;
        const reached = data.wave || (this.sim ? Math.max(1, this.sim.wave - 1) : 1);
        if (reached > this.saveData.bestWave) {
          this.saveData.bestWave = reached;
          this.save();
        }
        const mapId = data.mapId || this.currentCoopMapId || (this.net && this.net.selectedMapId) || 'fortress';
        const kills = data.kills !== undefined ? data.kills : (this.sim ? this.sim.kills : 0);
        const coins = data.coins !== undefined ? data.coins : (this.sim ? this.sim.coinsEarned : 0);
        const mapDef = (window.BTW.Data && window.BTW.Data.MP_MAPS.find((m) => m.id === mapId)) || null;

        const recordResult = this.recordCoopRun(mapId, reached, kills, coins);

        const summaryLines = [
          'Co-Op Squad Destroyed!',
          `Battlefield: ${mapDef ? mapDef.name : mapId}`,
          `Waves Cleared: ${Math.max(0, reached - 1)}`,
          `Tanks Destroyed: ${kills}`,
          `Coins Collected: +${coins}`
        ];
        if (recordResult && recordResult.rank <= 10) {
          if (recordResult.isNewBest) {
            summaryLines.push(`🏆 NEW MAP RECORD! Rank #1 (${mapDef ? mapDef.name : ''})`);
          } else {
            summaryLines.push(`🏆 Leaderboard Rank: #${recordResult.rank} on Map`);
          }
        }
        this.showResultModal(false, 0, summaryLines);
      }
    },

    recordCoopRun(mapId, wave, kills, coins) {
      if (!this.saveData) return null;
      if (!this.saveData.coopLeaderboards) {
        this.saveData.coopLeaderboards = (window.BTW.Data && window.BTW.Data.getDefaultCoopLeaderboards)
          ? window.BTW.Data.getDefaultCoopLeaderboards()
          : {};
      }
      if (!this.saveData.coopLeaderboards[mapId]) {
        this.saveData.coopLeaderboards[mapId] = [];
      }

      const list = this.saveData.coopLeaderboards[mapId];

      // Determine squad members and tanks
      let memberNames = [];
      let tankNames = [];

      if (this.net && this.net.inParty && this.net.partyMembers && this.net.partyMembers.length > 0) {
        memberNames = this.net.partyMembers.map(m => m.name || (m.isHost ? 'Host' : 'Guest'));
        for (const m of this.net.partyMembers) {
          tankNames.push(m.stats && m.stats.def ? m.stats.def.name : 'Voxel Tank');
        }
      } else {
        const myName = (this.net && this.net.playerName) || 'Player 1';
        memberNames.push(myName);
        if (this.sim && this.sim.player && this.sim.player.def) {
          tankNames.push(this.sim.player.def.name);
        } else if (this.previewTankId) {
          const tDef = window.BTW.Data.TANKS.find(t => t.id === this.previewTankId);
          tankNames.push(tDef ? tDef.name : 'Rookie Tank');
        } else {
          tankNames.push('Rookie Tank');
        }

        if (this.sim && this.sim.remotePlayers && this.sim.remotePlayers.size > 0) {
          for (const rp of this.sim.remotePlayers.values()) {
            memberNames.push(rp.name || rp.id || 'Ally');
            tankNames.push(rp.def ? rp.def.name : 'Ally Tank');
          }
        } else if (this.sim && this.sim.teammate) {
          memberNames.push('AI Teammate');
          tankNames.push(this.sim.teammate.def ? this.sim.teammate.def.name : 'Paladin');
        }
      }

      const squadName = memberNames.length > 1
        ? `${memberNames[0]} & Squad`
        : `${memberNames[0]}'s Squad`;

      const score = Math.floor(coins + (wave * 250) + (kills * 50));
      const newRecord = {
        id: 'rec_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 4),
        squadName,
        members: memberNames,
        tanks: tankNames,
        wave: Math.max(1, Math.floor(wave)),
        kills: Math.max(0, Math.floor(kills)),
        score,
        date: new Date().toISOString().split('T')[0],
        isPlayerSquad: true
      };

      list.push(newRecord);

      // Sort by wave desc, kills desc, score desc
      list.sort((a, b) => {
        if (b.wave !== a.wave) return b.wave - a.wave;
        if (b.kills !== a.kills) return b.kills - a.kills;
        return b.score - a.score;
      });

      // Keep top 10
      if (list.length > 10) {
        list.length = 10;
      }

      this.save();

      const rank = list.findIndex(r => r.id === newRecord.id) + 1;
      return {
        rank: rank > 0 ? rank : 99,
        isNewBest: rank === 1,
        mapId,
        wave,
        kills,
        score
      };
    },

    openLeaderboard(mapId) {
      const targetMapId = mapId || this.currentCoopMapId || (this.net && this.net.selectedMapId) || 'fortress';
      this.activeLeaderboardMapId = targetMapId;
      this.renderLeaderboard(targetMapId);
      const modal = document.getElementById('modal-leaderboard');
      if (modal) modal.classList.add('active');
    },

    closeLeaderboard() {
      const modal = document.getElementById('modal-leaderboard');
      if (modal) modal.classList.remove('active');
    },

    renderLeaderboard(mapId) {
      const targetMapId = mapId || this.activeLeaderboardMapId || 'fortress';
      this.activeLeaderboardMapId = targetMapId;
      const maps = window.BTW.Data.MP_MAPS || [];
      const mapDef = maps.find(m => m.id === targetMapId) || maps[0];

      // Render Map Tabs
      const tabsContainer = document.getElementById('leaderboard-map-tabs');
      if (tabsContainer) {
        tabsContainer.innerHTML = '';
        for (const m of maps) {
          const btn = document.createElement('button');
          btn.className = `lb-tab-btn ${m.id === targetMapId ? 'active' : ''}`;
          btn.textContent = m.name.split(' (')[0];
          btn.title = m.name;
          btn.addEventListener('click', () => {
            window.BTW.Audio.uiClick();
            this.renderLeaderboard(m.id);
          });
          tabsContainer.appendChild(btn);
        }
      }

      // Fetch records for this map
      const boards = (this.saveData && this.saveData.coopLeaderboards) || {};
      const records = boards[targetMapId] || [];

      // Render Table Body
      const tbody = document.getElementById('leaderboard-table-body');
      if (tbody) {
        tbody.innerHTML = '';
        if (records.length === 0) {
          tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#6b82a6;">No survival squad records recorded for this battlefield yet.</td></tr>';
          return;
        }

        records.forEach((rec, idx) => {
          const rank = idx + 1;
          const tr = document.createElement('tr');
          if (rec.isPlayerSquad) tr.className = 'player-squad-row';

          let rankBadge = '';
          if (rank === 1) rankBadge = '<span class="rank-badge rank-1">🥇 #1</span>';
          else if (rank === 2) rankBadge = '<span class="rank-badge rank-2">🥈 #2</span>';
          else if (rank === 3) rankBadge = '<span class="rank-badge rank-3">🥉 #3</span>';
          else rankBadge = `<span class="rank-badge rank-other">#${rank}</span>`;

          const tanksHtml = (rec.tanks && rec.tanks.length > 0)
            ? rec.tanks.map(t => `<span class="tank-tag">${t}</span>`).join('')
            : '<span style="color:#667a99;">Unknown</span>';

          const squadDisplay = `
            <div style="font-weight:700; color:#fff; display:flex; align-items:center;">
              ${rec.squadName}
              ${rec.isPlayerSquad ? '<span class="player-badge">YOUR SQUAD</span>' : ''}
            </div>
            <div style="font-size:11px; color:#88a0c0; margin-top:2px;">
              ${rec.members ? rec.members.join(', ') : ''} • <span style="color:#637996;">${rec.date || ''}</span>
            </div>
          `;

          tr.innerHTML = `
            <td style="text-align:center;">${rankBadge}</td>
            <td>${squadDisplay}</td>
            <td>${tanksHtml}</td>
            <td style="text-align:center; font-weight:800; color:#ffcc33; font-size:14px;">${rec.wave}</td>
            <td style="text-align:center; font-weight:700; color:#ff7788;">${rec.kills}</td>
            <td style="text-align:right; font-weight:800; color:#49b6eb; font-family:monospace; font-size:13px;">${(rec.score || 0).toLocaleString()}</td>
          `;
          tbody.appendChild(tr);
        });
      }
    },

    handlePartyReturn() {
      if (this.net) {
        this.net.inMatch = false;
        if (Array.isArray(this.net.partyMembers)) {
          for (const m of this.net.partyMembers) m.waiting = false;
        }
      }
      this.closeModals();
      this.showScreen('party');
      this.renderPartyLobby();
    },

    // ================= HUD & MINIMAP =================
    updateHUD() {
      const p = this.sim.player;
      if (!p) return;

      const tpChargeEl = document.getElementById('teleporter-charge-hud');
      if (tpChargeEl) {
        const hasTpCharge = !!(p.activeTeleporterGhost && p.activeTeleporterGhost.life > 0);
        tpChargeEl.classList.toggle('hidden', !hasTpCharge);
      }

      const fmtHp = (v) => (v <= 0 ? 0 : Math.ceil(v));
      const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
      const elHpText = document.getElementById('hud-hp-text');
      if (elHpText) {
        elHpText.innerHTML = p.downed ? 'DOWNED!' : `${fmtHp(p.hp)}<span class="hud-hp-slash">/</span>${fmtHp(p.maxHp)}`;
      }
      document.getElementById('hud-hp-fill').style.width = p.downed ? '0%' : `${hpPct}%`;
      const hpLagEl = document.getElementById('hud-hp-lag');
      if (hpLagEl) hpLagEl.style.width = p.downed ? '0%' : `${hpPct}%`;
      document.getElementById('hud-shield-fill').style.width = p.shieldTimer > 0 ? `${Math.min(100, (p.shieldTimer / 7.5) * 100)}%` : '0%';

      const allyWrap = document.getElementById('hud-ally-wrap');
      const hudEl = document.getElementById('screen-hud');
      const ml = document.getElementById('hud-mission-label');
      const elEnemies = document.getElementById('hud-enemies-left');
      const waveBadge = document.getElementById('hud-wave-badge');
      if (waveBadge) {
        if (this.sim.isSurvival && !this.sim.isTerritory && !this.sim.isDuel) {
          const wNum = Math.max(1, (this.sim.wave || 1) - 1);
          const rem = (this.sim.enemies || []).length;
          waveBadge.style.display = 'block';
          waveBadge.textContent = `WAVE ${wNum} • ${rem} LEFT`;
        } else {
          waveBadge.style.display = 'none';
        }
      }
      if (this.sim.isTerritory) {
        if (hudEl) hudEl.classList.remove('coop-mode');
        if (allyWrap) allyWrap.style.display = 'none';
        if (this.sim.isSpectator) {
          if (ml) ml.textContent = 'SPECTATOR • WASD PAN • SCROLL / - + ZOOM • SPACE CENTER';
          if (elEnemies) elEnemies.textContent = `BLUE: ${(this.sim.allies || []).length} | RED: ${this.sim.enemies.length}`;
        } else if (this.sim.territorySide === 'red') {
          if (ml) ml.textContent = 'RED EMPIRE • TERRITORY WAR';
          if (elEnemies) elEnemies.textContent = `RED ALLIES: ${this.sim.enemies.length} | BLUE HOSTILES: ${(this.sim.allies || []).length}`;
        } else {
          if (ml) ml.textContent = 'FRONTLINE BASTION • TERRITORY WAR';
          if (elEnemies) elEnemies.textContent = `ALLIES: ${(this.sim.allies || []).length} | HOSTILES: ${this.sim.enemies.length}`;
        }
      } else if (this.sim.isCoop) {
        if (hudEl) hudEl.classList.add('coop-mode');
        if (ml) ml.textContent = `CO-OP SURVIVAL - WAVE ${Math.max(1, this.sim.wave - 1)}`;
        if (elEnemies) elEnemies.textContent = `HOSTILES: ${this.sim.enemies.length} | KILLS: ${this.sim.kills}`;
        if (allyWrap) {
          allyWrap.style.display = 'block';
          let tm = null;
          if (this.sim.remotePlayers && this.sim.remotePlayers.size > 0) {
            for (const rp of this.sim.remotePlayers.values()) {
              if (rp.downed) { tm = rp; break; }
              if (!tm) tm = rp;
            }
          } else {
            tm = this.sim.teammate;
          }

          if (tm) {
            const count = this.sim.remotePlayers ? this.sim.remotePlayers.size : 1;
            const extra = count > 1 ? ` (+${count - 1})` : '';
            const allyNameEl = document.getElementById('hud-ally-name');
            if (allyNameEl) allyNameEl.textContent = `ALLY: ${tm.name.toUpperCase()}${extra}`;
            const allyHpText = document.getElementById('hud-ally-hp-text');
            if (allyHpText) allyHpText.innerHTML = tm.downed ? 'DOWNED!' : `${fmtHp(tm.hp)}<span class="hud-hp-slash">/</span>${fmtHp(tm.maxHp)}`;
            const tmPct = Math.max(0, Math.min(100, (tm.hp / tm.maxHp) * 100));
            const allyHpFill = document.getElementById('hud-ally-hp-fill');
            if (allyHpFill) allyHpFill.style.width = tm.downed ? '0%' : `${tmPct}%`;
          }
        }
      } else {
        if (hudEl) hudEl.classList.remove('coop-mode');
        if (allyWrap) allyWrap.style.display = 'none';
        if (this.sim.isDuel) {
          if (ml) ml.textContent = '1V1 MULTIPLAYER DUEL';
          let opp = null;
          if (this.sim.remotePlayers && this.sim.remotePlayers.size > 0) {
            opp = this.sim.remotePlayers.values().next().value;
          }
          if (!opp && this.net) opp = this.net.opponentTank;
          const oppHp = opp ? `${fmtHp(opp.hp)} / ${fmtHp(opp.maxHp)} HP` : 'WAITING';
          if (elEnemies) elEnemies.textContent = `OPPONENT: ${oppHp}`;
        } else if (this.sim.isSurvival) {
          if (this.sim.isSurvivalDraft) {
            if (ml) ml.textContent = `SQUAD DRAFT - WAVE ${Math.max(1, this.sim.wave - 1)}`;
            const aliveAllies = (this.sim.allies || []).filter((a) => a && !a.dead).length;
            if (elEnemies) elEnemies.textContent = `ALLIES: ${aliveAllies} | HOSTILES: ${this.sim.enemies.length} | KILLS: ${this.sim.kills}`;
          } else {
            if (ml) ml.textContent = `SURVIVAL - WAVE ${Math.max(1, this.sim.wave - 1)}`;
            if (elEnemies) elEnemies.textContent = `HOSTILES: ${this.sim.enemies.length} | KILLS: ${this.sim.kills}`;
          }
        } else if (this.currentLevel) {
          if (ml) ml.textContent = `LVL ${this.currentLevel.id}: ${this.currentLevel.name.toUpperCase()}`;
          const keyTxt = this.sim.keysRemaining > 0 ? ` | KEYS: ${this.sim.keysRemaining}` : '';
          if (elEnemies) elEnemies.textContent = `ENEMIES: ${this.sim.enemies.length}${keyTxt}`;
        }
      }
      const elCoins = document.getElementById('hud-coins');
      if (elCoins) {
        const isInf = (this.saveData.infiniteCoins || this.saveData.coins >= 999999999);
        elCoins.innerHTML = isInf ? '<span class="hud-inf-symbol">∞</span>' : `${this.saveData.coins}`;
      }

      const tokensBadge = document.getElementById('hud-tokens-badge');
      if (tokensBadge) {
        if (this.sim && this.sim.isTerritory && !this.sim.isSpectator) {
          const tCount = (this.sim.spawnTokens || (this.sim.player && this.sim.player.spawnTokens)) || 0;
          tokensBadge.style.display = 'inline-flex';
          const readyBots = Math.floor(tCount / 5);
          const readyText = readyBots > 0 ? ` (+${readyBots} BOT)` : '';
          const redVoxelTokenSvg = `<svg class="voxel-pickup-icon" width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="3" y="13" width="11" height="2" fill="#660d0d"/><rect x="13" y="3" width="2" height="11" fill="#8f1515"/><rect x="13" y="13" width="2" height="2" fill="#4d0909"/><rect x="1" y="1" width="12" height="12" fill="#e74c3c"/><rect x="2" y="2" width="10" height="10" fill="#ff7675"/><rect x="4" y="4" width="6" height="6" fill="#c0392b"/><rect x="5" y="4" width="3" height="4" fill="#ffffff"/></svg>`;
          tokensBadge.innerHTML = `${redVoxelTokenSvg}<span class="hud-num-group"><span id="hud-tokens">${tCount}</span><span class="hud-denom">/5</span></span>${readyText}`;
        } else {
          tokensBadge.style.display = 'none';
        }
      }

      // Team Command Points badge removed
      const teamBadge = document.getElementById('hud-team-points-badge');
      if (teamBadge) {
        teamBadge.style.display = 'none';
      }

      // Stealth, Trial Unlock & Generator Siege HUD Bar
      const stealthBar = document.getElementById('hud-stealth-bar');
      if (stealthBar) {
        if (this.sim.trialTank) {
          stealthBar.style.display = 'flex';
          const t = this.sim.trialTank;
          const kills = this.getAiTankKills(t);
          const req = t.unlockKills || 500;
          const pct = Math.max(0, Math.min(100, Math.round((kills / req) * 100)));
          const unlocked = kills >= req;
          const lbl = document.getElementById('hud-stealth-label');
          const fill = document.getElementById('hud-stealth-fill');
          if (lbl) {
            lbl.textContent = unlocked
              ? `TRIAL: ${t.name.toUpperCase()} — UNLOCKED! (${kills} KILLS)`
              : `TRIAL: ${t.name.toUpperCase()} — ${kills} / ${req} KILLS (${pct}%)`;
            lbl.style.color = unlocked ? '#4cd964' : '#ffd54f';
          }
          if (fill) {
            fill.style.width = `${pct}%`;
            fill.style.background = unlocked ? '#4cd964' : '#ffd54f';
          }
        } else if (this.sim.isGeneratorSiege) {
          stealthBar.style.display = 'flex';
          const pg = this.sim.playerGenerator;
          const hp = pg ? Math.max(0, Math.ceil(pg.hp)) : 0;
          const maxHp = pg ? pg.maxHp : 1500;
          const pct = Math.max(0, Math.min(100, Math.round((hp / Math.max(1, maxHp)) * 100)));
          const gens = this.sim.generators || [];
          const cap = gens.filter((g) => g.owner === 'player').length;
          const wave = this.sim.genWaveNumber || 0;
          const nextSec = Math.max(0, Math.ceil(this.sim.genWaveTimer || 0));
          const lbl = document.getElementById('hud-stealth-label');
          const fill = document.getElementById('hud-stealth-fill');
          if (lbl) {
            lbl.textContent = `HOME GEN ${hp}/${maxHp} • GENS ${cap}/${gens.length} • WAVE ${wave} (${nextSec}s)`;
            lbl.style.color = pct <= 30 ? '#ff5555' : (pct <= 60 ? '#fbbf24' : '#38bdf8');
          }
          if (fill) {
            fill.style.width = `${pct}%`;
            fill.style.background = pct <= 30 ? '#ff3333' : (pct <= 60 ? '#f59e0b' : '#38bdf8');
          }
        } else if (this.sim.isStealthMission) {
          stealthBar.style.display = 'flex';
          const cnt = this.sim.stealthSpottedCount || 0;
          const pct = Math.min(100, Math.round((cnt / 5) * 100));
          const lbl = document.getElementById('hud-stealth-label');
          const fill = document.getElementById('hud-stealth-fill');
          if (lbl) {
            lbl.textContent = cnt >= 5
              ? `ALERT! REINFORCEMENTS (${cnt} / 5)`
              : (cnt > 0 ? `SPOTTED BY ${cnt} / 5` : 'STEALTH: UNDETECTED (0 / 5)');
            lbl.style.color = cnt >= 5 ? '#ff5555' : (cnt >= 3 ? '#fbbf24' : (cnt > 0 ? '#fde047' : '#cbd5e1'));
          }
          if (fill) {
            fill.style.width = `${pct}%`;
            fill.style.background = cnt >= 5 ? '#ff3333' : (cnt >= 3 ? '#f59e0b' : (cnt > 0 ? '#eab308' : '#38ef7d'));
          }
        } else {
          stealthBar.style.display = 'none';
        }
      }

      const terrBar = document.getElementById('hud-territory-bar');
      if (terrBar) {
        if (this.sim.isTerritory) {
          terrBar.style.display = 'flex';
          const alliedHp = this.sim.alliedCore ? Math.max(0, Math.ceil(this.sim.alliedCore.hp)) : 0;
          const alliedMax = this.sim.alliedCore ? this.sim.alliedCore.maxHp : 8000;
          const alliedPct = Math.max(0, Math.min(100, (alliedHp / alliedMax) * 100));

          const enemyHp = this.sim.enemyCore ? Math.max(0, Math.ceil(this.sim.enemyCore.hp)) : 0;
          const enemyMax = this.sim.enemyCore ? this.sim.enemyCore.maxHp : 8000;
          const enemyPct = Math.max(0, Math.min(100, (enemyHp / enemyMax) * 100));

          const elAlliedHp = document.getElementById('hud-allied-core-num') || document.getElementById('hud-allied-core-hp');
          const elAlliedFill = document.getElementById('hud-allied-core-fill');
          if (elAlliedHp) elAlliedHp.textContent = `${alliedHp}`;
          if (elAlliedFill) elAlliedFill.style.width = `${alliedPct}%`;

          const elEnemyHp = document.getElementById('hud-enemy-core-num') || document.getElementById('hud-enemy-core-hp');
          const elEnemyFill = document.getElementById('hud-enemy-core-fill');
          if (elEnemyHp) elEnemyHp.textContent = `${enemyHp}`;
          if (elEnemyFill) elEnemyFill.style.width = `${enemyPct}%`;

          // Hex Grid or Fortresses territory control balance
          if (this.sim.territoryHexes && this.sim.territoryHexes.length > 0) {
            const bHex = this.sim.blueHexCount || 0;
            const nHex = this.sim.neutralHexCount || 0;
            const rHex = this.sim.redHexCount || 0;
            const setHexPill = (elId, cls, txt) => {
              const bEl = document.getElementById(elId);
              if (!bEl) return;
              bEl.classList.remove('allied', 'enemy', 'neutral');
              bEl.classList.add(cls);
              const span = bEl.querySelector('span');
              if (span) span.textContent = txt;
            };
            setHexPill('tp-alpha', 'allied', `⬡ BLUE: ${bHex}`);
            setHexPill('tp-bastion', 'neutral', `⬡ NEUTRAL: ${nHex}`);
            setHexPill('tp-omega', 'enemy', `⬡ RED: ${rHex}`);
          } else {
          let alliedForts = 0;
          let enemyForts = 0;
          let neutralForts = 0;
          const allSP = this.sim.strongpoints || [];
          for (const sp of allSP) {
            if (sp.owner === 'player' || sp.owner === 'allied') alliedForts++;
            else if (sp.owner === 'enemy') enemyForts++;
            else neutralForts++;
          }

          // Key strategic fortress beacons
          const spAlpha = allSP.find((s) => s.id === 'sp_tiger' || s.id === 'tiger_redoubt' || s.id === 'riverhead_west' || s.id === 'alpha');
          const spBastion = allSP.find((s) => s.id === 'sp_central_citadel' || s.id === 'central_citadel' || s.id === 'bastion');
          const spOmega = allSP.find((s) => s.id === 'sp_falcon' || s.id === 'falcon_gate' || s.id === 'iron_bridge' || s.id === 'omega');

          const updateBeacon = (elId, sp, fallbackTag) => {
            const bEl = document.getElementById(elId);
            if (!bEl) return;
            bEl.classList.remove('allied', 'enemy', 'neutral');
            const isAllied = sp ? (sp.owner === 'player' || sp.owner === 'allied') : false;
            const isEnemy = sp ? (sp.owner === 'enemy') : false;
            bEl.classList.add(isAllied ? 'allied' : (isEnemy ? 'enemy' : 'neutral'));
            const stateText = isAllied ? 'ALLIED' : (isEnemy ? 'HOSTILE' : 'NEUTRAL');
            const rawPct = sp ? (sp.capturePct !== undefined ? sp.capturePct : (sp.progress || 0)) : 0;
            const pct = isNaN(rawPct) ? 0 : Math.round(Math.abs(rawPct));
            const name = sp ? sp.name : fallbackTag;
            bEl.title = `${name}: ${stateText} (${pct}%) • [ALLIED FORTS: ${alliedForts}/9 | ENEMY FORTS: ${enemyForts}/9]`;
            const span = bEl.querySelector('span');
            if (span && sp) {
              const short = sp.id.includes('tiger') ? 'TIGER' : (sp.id.includes('citadel') ? 'CITADEL' : (sp.id.includes('falcon') ? 'FALCON' : 'BASTION'));
              span.textContent = `⚑ ${short} (${pct}%)`;
            }
          };
          updateBeacon('tp-alpha', spAlpha, 'Tiger Redoubt');
          updateBeacon('tp-bastion', spBastion, 'Central Citadel');
          updateBeacon('tp-omega', spOmega, 'Falcon Gate');
          }

          // Wave Timer
          const elWaveTimer = document.getElementById('hud-territory-wave-timer') || document.getElementById('hud-territory-timer');
          if (elWaveTimer) {
            const waveSec = Math.max(0, Math.ceil(this.sim.territoryWaveTimer || 0));
            elWaveTimer.textContent = `WAVE IN: ${waveSec}s`;
          }
        } else {
          terrBar.style.display = 'none';
        }
      }

      // Boss HUD
      const boss = this.sim.enemies.find((e) => e.isBoss && !e.dead);
      const bossHud = document.getElementById('boss-hud');
      if (boss) {
        bossHud.classList.add('active');
        document.getElementById('boss-name').textContent = boss.name;
        document.getElementById('boss-hp-fill').style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
      } else {
        bossHud.classList.remove('active');
      }

      // Siege Tank Mode Button
      const siegeBtn = document.getElementById('btn-skill-siege');
      if (siegeBtn) {
        const isCrucio = p && p.def && p.def.hullStyle === 'siege_tank';
        siegeBtn.style.display = isCrucio ? 'flex' : 'none';
        if (isCrucio) {
          if (p.isSieged) {
            siegeBtn.classList.add('active-siege');
            const lbl = siegeBtn.querySelector('.skill-label');
            if (lbl) lbl.textContent = 'DEPLOYED';
          } else {
            siegeBtn.classList.remove('active-siege');
            const lbl = siegeBtn.querySelector('.skill-label');
            if (lbl) lbl.textContent = 'SIEGE';
          }
        }
      }

      // Supplies
      for (const sKey of ['mine', 'shield', 'repair']) {
        const qty = this.saveData.supplies[sKey] || 0;
        document.getElementById(`qty-${sKey}`).textContent = `x${qty}`;
        document.getElementById(`btn-skill-${sKey}`).disabled = qty <= 0;
      }
    },

    isPointInFogVision(px, pz, turretAngle, tx, tz, isTile = false) {
      const dx = tx - px;
      const dz = tz - pz;
      const d = Math.hypot(dx, dz);
      if (isTile && d <= 2.35) return true;
      if (d <= 2.65 && this.sim.hasLineOfSight(px, pz, tx, tz, false)) return true;
      if (d > 13.5) return false;
      const ang = Math.atan2(dz, dx);
      let diff = ang - turretAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > Math.PI / 5.2) return false; // ~69 deg cone for smooth player visibility
      return this.sim.hasLineOfSight(px, pz, tx, tz, false);
    },

    isEnemyVisibleInFog(e, timeSec) {
      if (!this.sim.fogOfWar || !this.sim.player || this.sim.player.dead) return true;
      const p = this.sim.player;
      if (this.isPointInFogVision(p.x, p.z, p.turretAngle, e.x, e.z, false)) return true;
      const shareTeammateVision = !(this.sim.isSurvival && this.sim.isCoop);
      if (shareTeammateVision && this.sim.allies && this.sim.allies.length > 0) {
        for (const a of this.sim.allies) {
          if (a && !a.dead && this.isPointInFogVision(a.x, a.z, a.turretAngle, e.x, e.z, false)) {
            return true;
          }
        }
      }
      if (shareTeammateVision && this.sim.remotePlayers && this.sim.remotePlayers.size > 0) {
        for (const rp of this.sim.remotePlayers.values()) {
          if (rp && !rp.dead && !rp.downed && rp.isTeammate && this.isPointInFogVision(rp.x, rp.z, rp.turretAngle, e.x, e.z, false)) {
            return true;
          }
        }
      }
      if (shareTeammateVision && this.sim.teammate && !this.sim.teammate.dead && this.isPointInFogVision(this.sim.teammate.x, this.sim.teammate.z, this.sim.teammate.turretAngle, e.x, e.z, false)) {
        return true;
      }
      return false;
    },

    drawMinimap() {
      const ctx = this.minimapCtx;
      const cw = this.minimapCanvas.width;
      const ch = this.minimapCanvas.height;
      ctx.clearRect(0, 0, cw, ch);

      const sim = this.sim;
      if (!sim.rows || !sim.cols) return;
      const scale = Math.min(cw / sim.cols, ch / sim.rows);
      const ox = (cw - sim.cols * scale) * 0.5;
      const oy = (ch - sim.rows * scale) * 0.5;

      // Offscreen terrain caching for smooth 60 FPS on 30,000 tile maps
      const cacheKey = `${sim.cols}x${sim.rows}_${sim.biome}_${sim.isTerritory ? 'tw' : 'std'}`;
      if (!this.minimapCache || this.minimapCacheKey !== cacheKey) {
        this.minimapCacheCanvas = document.createElement('canvas');
        this.minimapCacheCanvas.width = cw;
        this.minimapCacheCanvas.height = ch;
        const cctx = this.minimapCacheCanvas.getContext('2d');
        cctx.clearRect(0, 0, cw, ch);

        for (let r = 0; r < sim.rows; r++) {
          for (let c = 0; c < sim.cols; c++) {
            const t = sim.grid[r][c].type;
            if (t === 'steel') cctx.fillStyle = '#5c708c';
            else if (t === 'brick') cctx.fillStyle = sim.biome === 'ice' ? '#49b6eb' : '#b54834';
            else if (t === 'crate') cctx.fillStyle = '#b88142';
            else if (t === 'barrel') cctx.fillStyle = '#ff3333';
            else if (t === 'water') cctx.fillStyle = '#1b5da3';
            else if (t === 'gate') cctx.fillStyle = '#ff2a66';
            else continue;
            cctx.fillRect(ox + c * scale, oy + r * scale, Math.ceil(scale), Math.ceil(scale));
          }
        }
        this.minimapCacheKey = cacheKey;
        this.minimapCache = this.minimapCacheCanvas;
      }

      // Draw cached static terrain
      if (this.minimapCache) {
        ctx.drawImage(this.minimapCache, 0, 0);
      }

      // Territory War Objectives (Fortress Cores & Strongpoints)
      if (sim.isTerritory) {
        // Allied Core
        if (sim.alliedCore && sim.alliedCore.hp > 0) {
          ctx.fillStyle = '#33f0ff';
          ctx.fillRect(ox + sim.alliedCore.x * scale - 4, oy + sim.alliedCore.z * scale - 4, 8, 8);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.strokeRect(ox + sim.alliedCore.x * scale - 4, oy + sim.alliedCore.z * scale - 4, 8, 8);
        }
        // Enemy Core
        if (sim.enemyCore && sim.enemyCore.hp > 0) {
          ctx.fillStyle = '#ff3344';
          ctx.fillRect(ox + sim.enemyCore.x * scale - 4, oy + sim.enemyCore.z * scale - 4, 8, 8);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.strokeRect(ox + sim.enemyCore.x * scale - 4, oy + sim.enemyCore.z * scale - 4, 8, 8);
        }
        // Hex Grid
        if (sim.territoryHexes && sim.territoryHexes.length > 0) {
          const hexW = Math.max(2, (sim.territoryHexRadius || 5.5) * 1.15 * scale);
          for (const h of sim.territoryHexes) {
            ctx.fillStyle = h.owner === 'player' ? 'rgba(34, 153, 238, 0.55)' : (h.owner === 'enemy' ? 'rgba(238, 51, 68, 0.55)' : 'rgba(71, 85, 105, 0.35)');
            ctx.fillRect(ox + h.x * scale - hexW * 0.5, oy + h.z * scale - hexW * 0.5, hexW, hexW);
            if (h.isIndustrial) {
              ctx.strokeStyle = '#fbbf24';
              ctx.lineWidth = 1.4;
              ctx.strokeRect(ox + h.x * scale - hexW * 0.55, oy + h.z * scale - hexW * 0.55, hexW * 1.1, hexW * 1.1);
              ctx.fillStyle = '#fef3c7';
              ctx.fillRect(ox + h.x * scale - 1.5, oy + h.z * scale - 1.5, 3, 3);
            }
          }
        }
        // Strongpoints
        if (sim.strongpoints) {
          for (const sp of sim.strongpoints) {
            const isAllied = sp.owner === 'player' || sp.owner === 'allied';
            const isEnemy = sp.owner === 'enemy';
            const spCol = isAllied ? '#33f0ff' : (isEnemy ? '#ff4444' : '#ffcc33');
            ctx.fillStyle = spCol;
            ctx.beginPath();
            ctx.arc(ox + sp.x * scale, oy + sp.z * scale, 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#111827';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }

      // Generator Siege: Home Generator & Enemy/Captured Generators on Minimap
      if (sim.isGeneratorSiege) {
        if (sim.playerGenerator && sim.playerGenerator.hp > 0) {
          const pg = sim.playerGenerator;
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(ox + pg.x * scale - 4, oy + pg.z * scale - 4, 8, 8);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.strokeRect(ox + pg.x * scale - 4, oy + pg.z * scale - 4, 8, 8);
        }
        if (sim.generators) {
          for (const g of sim.generators) {
            const isOwned = g.owner === 'player';
            ctx.fillStyle = isOwned ? '#22d3ee' : '#ff4444';
            ctx.beginPath();
            ctx.arc(ox + g.x * scale, oy + g.z * scale, 3.6, 0, Math.PI * 2);
            ctx.fill();
            if (!isOwned && (g.captureProgress || 0) > 0) {
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.arc(ox + g.x * scale, oy + g.z * scale, 5.2, 0, Math.PI * 2 * (g.captureProgress / 100));
              ctx.stroke();
            }
          }
        }
      }

      if (sim.fogOfWar && this.fogExplored) {
        const expCount = this.fogExplored.size;
        if (!this.fogMinimapCanvas || this.fogMinimapKey !== `${sim.cols}x${sim.rows}:${expCount}`) {
          if (!this.fogMinimapCanvas) this.fogMinimapCanvas = document.createElement('canvas');
          this.fogMinimapCanvas.width = cw;
          this.fogMinimapCanvas.height = ch;
          const fctx = this.fogMinimapCanvas.getContext('2d');
          fctx.clearRect(0, 0, cw, ch);
          fctx.fillStyle = 'rgba(4, 7, 13, 0.92)';
          for (let r = 0; r < sim.rows; r++) {
            for (let c = 0; c < sim.cols; c++) {
              if (!this.fogExplored.has(`${c},${r}`)) {
                fctx.fillRect(ox + c * scale, oy + r * scale, Math.ceil(scale), Math.ceil(scale));
              }
            }
          }
          this.fogMinimapKey = `${sim.cols}x${sim.rows}:${expCount}`;
        }
        ctx.drawImage(this.fogMinimapCanvas, 0, 0);
      }

      // Allied Tanks on Minimap
      if (sim.allies && sim.allies.length > 0) {
        for (const a of sim.allies) {
          if (!a.dead) {
            if (a.role === 'heavy_siege_artillery') {
              ctx.fillStyle = '#ffaa00';
              ctx.fillRect(ox + a.x * scale - 2.5, oy + a.z * scale - 2.5, 5, 5);
              ctx.strokeStyle = '#33f0ff';
              ctx.lineWidth = 1;
              ctx.strokeRect(ox + a.x * scale - 2.5, oy + a.z * scale - 2.5, 5, 5);
            } else {
              const isMedic = a.def && (a.def.role === 'heal' || a.def.role === 'support_heal' || a.def.weaponType === 'heal_cannon');
              ctx.fillStyle = isMedic ? '#27e875' : '#33e8ff';
              ctx.fillRect(ox + a.x * scale - 1.5, oy + a.z * scale - 1.5, 3, 3);
            }
          }
        }
      }

      // Extraction / Objective Beacon on Minimap
      if (sim.objectivePoint) {
        const op = sim.objectivePoint;
        const pulse = 3.5 + Math.sin(performance.now() * 0.008) * 1.5;
        ctx.save();
        ctx.strokeStyle = '#38ef7d';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ox + op.x * scale, oy + op.z * scale, pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#38ef7d';
        ctx.fillRect(ox + op.x * scale - 2.5, oy + op.z * scale - 2.5, 5, 5);
        ctx.restore();
      }

      // Pickups: Keys & Spawn Tokens
      for (const pk of sim.pickups) {
        if (pk.type === 'key') {
          ctx.fillStyle = '#ffee33';
          ctx.fillRect(ox + pk.x * scale - 2, oy + pk.z * scale - 2, 5, 5);
        } else if (pk.type === 'spawn_token') {
          ctx.fillStyle = '#ff9900';
          ctx.fillRect(ox + pk.x * scale - 1.5, oy + pk.z * scale - 1.5, 3.5, 3.5);
        }
      }

      // Enemies
      const fogNowSec = performance.now() * 0.001;
      for (const e of sim.enemies) {
        if (e.dead) continue;
        if (sim.fogOfWar && !this.isEnemyVisibleInFog(e, fogNowSec)) continue;
        if (e.role === 'heavy_siege_artillery') {
          ctx.fillStyle = '#ffaa00';
          ctx.fillRect(ox + e.x * scale - 2.5, oy + e.z * scale - 2.5, 5, 5);
          ctx.strokeStyle = '#ff3344';
          ctx.lineWidth = 1;
          ctx.strokeRect(ox + e.x * scale - 2.5, oy + e.z * scale - 2.5, 5, 5);
        } else {
          ctx.fillStyle = e.isBoss ? '#ff22ff' : '#ff4444';
          const sz = sim.isTerritory ? 3 : (e.isBoss ? 6 : 4);
          ctx.fillRect(ox + e.x * scale - sz / 2, oy + e.z * scale - sz / 2, sz, sz);
        }
      }

      // Teammate(s) & Opponents
      if (sim.remotePlayers && sim.remotePlayers.size > 0) {
        for (const rp of sim.remotePlayers.values()) {
          if (!rp.dead) {
            ctx.fillStyle = sim.isDuel ? '#ff4444' : (rp.downed ? '#ff8800' : '#33f0ff');
            ctx.fillRect(ox + rp.x * scale - 3, oy + rp.z * scale - 3, 6, 6);
          }
        }
      } else if (sim.teammate && !sim.teammate.dead) {
        ctx.fillStyle = sim.teammate.downed ? '#ff8800' : '#33f0ff';
        ctx.fillRect(ox + sim.teammate.x * scale - 3, oy + sim.teammate.z * scale - 3, 6, 6);
      }

      // Player
      if (sim.player && !sim.player.dead) {
        ctx.fillStyle = sim.player.downed ? '#ffaa00' : '#4cd964';
        const sz = sim.isTerritory ? 5 : 6;
        ctx.fillRect(ox + sim.player.x * scale - sz / 2, oy + sim.player.z * scale - sz / 2, sz, sz);
      }
    },

    // ================= MAIN LOOP & 3D SCENE RENDER =================
    gatherInput() {
      let mx = 0;
      let mz = 0;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) mz -= 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) mz += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;

      if (this.leftStick.active) {
        mx = this.leftStick.dx;
        mz = this.leftStick.dz;
      }

      const len = Math.hypot(mx, mz);
      if (len > 1) {
        mx /= len;
        mz /= len;
      }

      let aimWorldX = this.sim.player ? this.sim.player.x + 1 : 0;
      let aimWorldZ = this.sim.player ? this.sim.player.z : 0;
      let aimActive = false;
      let firing = false;

      if (this.rightStick.active && Math.hypot(this.rightStick.dx, this.rightStick.dz) > 0.18) {
        aimWorldX = this.sim.player.x + this.rightStick.dx * 5;
        aimWorldZ = this.sim.player.z + this.rightStick.dz * 5;
        aimActive = true;
        firing = Math.hypot(this.rightStick.dx, this.rightStick.dz) > 0.35;
      } else if (this.mouseMoved) {
        const wp = window.BTW.Renderer3D.screenToWorldPlane(this.mouseX, this.mouseY, 0.45);
        aimWorldX = wp.x;
        aimWorldZ = wp.z;
        aimActive = true;
        firing = this.mouseDown || !!this.keys['Space'];
      } else if (this.mouseDown || this.keys['Space']) {
        firing = true;
      }

      const fireJustPressed = this._firePressedLatch || (firing && !this.prevFiring);
      this._firePressedLatch = false;
      this.prevFiring = firing;

      return { moveX: mx, moveZ: mz, aimWorldX, aimWorldZ, aimActive, firing, fireJustPressed };
    },

    loop(now) {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      if (this.state === 'hangar' || this.state === 'levels' || this.state === 'duel' || this.state === 'party' || this.state === 'menu') {
        this.fxCtx.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
        this.renderHangar3D(dt);
      } else if (this.state === 'simulator') {
        this.fxCtx.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
        if (!this.simulator) this.simulator = new window.BTW.BattleSimulator(this);
        this.simulator.update(dt);
        this.simulator.render3D(window.BTW.Renderer3D);
        if (typeof this.simulator.renderOverlay2D === 'function') {
          this.simulator.renderOverlay2D(this.fxCtx, window.BTW.Renderer3D);
        }
      } else if (this.state === 'playing') {
        // Update network sync
        if (this.net) this.net.update(dt);
        // Update camera first so mouse unprojection matches current frame!
        this.updateBattleCamera(dt);
        const input = this.gatherInput();
        this.sim.update(dt, input);
        this.renderBattlefield3D(now * 0.001);
        this.renderBattleFX2D(dt);
        this.updateHUD();
        this.drawMinimap();
        this.checkMatchOutcome();
      } else if (this.state === 'paused' || this.state === 'result' || this.state === 'drafting') {
        if (this.net) this.net.update(dt);
        this.renderBattlefield3D(now * 0.001);
        this.renderBattleFX2D(dt);
      }

      requestAnimationFrame((t) => this.loop(t));
    },

    renderHangar3D(dt) {
      this.hangarAngle += dt * 0.65;
      if (this.state === 'menu') {
        this.menuTurretTimer = (this.menuTurretTimer !== undefined) ? this.menuTurretTimer - dt : 0;
        if (this.menuTurretTimer <= 0) {
          this.menuTurretTimer = 1.8 + Math.random() * 2.4;
          this.menuTurretTargetAngle = (Math.random() - 0.5) * Math.PI * 0.85;
          this.menuTurretSpeed = 2.0 + Math.random() * 2.0;
        }
        if (this.menuTurretAngle === undefined) this.menuTurretAngle = 0;
        const diff = this.menuTurretTargetAngle - this.menuTurretAngle;
        this.menuTurretAngle += diff * Math.min(1, dt * this.menuTurretSpeed);
      }
      const R = window.BTW.Renderer3D;
      const camTargetX = 0;
      const camTargetY = 0.35;
      const camEyeX = 0;
      const camEyeY = this.state === 'hangar' ? 3.35 : 3.05;
      const camEyeZ = this.state === 'hangar' ? 4.85 : 4.45;
      R.beginFrame([camEyeX, camEyeY, camEyeZ], [camTargetX, camTargetY, 0], 42, 'hangar', {
        x: camTargetX + 1.2, y: 2.2, z: 1.5, r: 0.9, g: 0.85, b: 0.7, radius: 7.0
      });

      // Workshop floor grid
      for (let r = -4; r <= 4; r++) {
        for (let c = -5; c <= 5; c++) {
          R.drawQuad(c, 0, r, 1, 1, 0, 'hangarFloor', '#ffffff');
        }
      }

      const showPedestal = this.state !== 'hangar';
      if (showPedestal) {
        // Rotating octagonal/square turntable pedestal (clean void background with no cluttered back-wall layer)
        R.drawBox(0, 0.06, 0, 2.25, 0.12, 2.25, this.hangarAngle * 0.5, 'steel', '#5b6c85');
        R.drawBox(0, 0.13, 0, 1.85, 0.04, 1.85, this.hangarAngle * 0.5, 'armor', '#ffcc33');
        R.drawBox(0, 0.16, 0, 1.72, 0.04, 1.72, this.hangarAngle * 0.5, 'hangarFloor', '#8da2c2');
      }

      // Previewed 3D Voxel Tank
      const previewId = (this.state === 'menu') ? (this.saveData.selectedTank || 'rookie') : this.previewTankId;
      const previewStats = this.getTankComputedStats(previewId);
      const def = previewStats.def;
      const menuTurret = (this.state === 'menu') ? this.menuTurretAngle : null;
      const eqParts = previewStats.parts || this.getTankParts(def ? def.id : 'rookie');
      const repairCore = !!(previewStats.aiVariantMeta && previewStats.aiVariantMeta.repairCore);
      const fixedBodyAngle = (this.state === 'hangar') ? 0.55 : null;
      glPushTankOnPedestal(R, def, this.hangarAngle, menuTurret, showPedestal ? 0.18 : 0, eqParts, repairCore, fixedBodyAngle);
    },

    updateBattleCamera(dt) {
      if (this.sim && this.sim.isSpectator) {
        const k = this.keys || {};
        let z = this.spectatorZoom || 1.4;
        if (k['Minus'] || k['NumpadSubtract']) z *= (1 + 1.4 * dt);
        if (k['Equal'] || k['NumpadAdd']) z /= (1 + 1.4 * dt);
        this.spectatorZoom = Math.max(0.7, Math.min(5.5, z));

        let mx = 0;
        let mz = 0;
        if (k['KeyW'] || k['ArrowUp']) mz -= 1;
        if (k['KeyS'] || k['ArrowDown']) mz += 1;
        if (k['KeyA'] || k['ArrowLeft']) mx -= 1;
        if (k['KeyD'] || k['ArrowRight']) mx += 1;
        if (k['Space']) {
          this.camX = (this.sim.cols || 250) * 0.5;
          this.camZ = (this.sim.rows || 120) * 0.5;
          return;
        }
        if (mx !== 0 || mz !== 0) {
          const len = Math.hypot(mx, mz) || 1;
          const fast = (k['ShiftLeft'] || k['ShiftRight']) ? 2.2 : 1.0;
          const camSpd = 28.0 * fast * Math.max(1.0, this.spectatorZoom * 0.75) * dt;
          this.camX += (mx / len) * camSpd;
          this.camZ += (mz / len) * camSpd;
        }
        const maxC = Math.max(10, (this.sim.cols || 250) - 6);
        const maxR = Math.max(10, (this.sim.rows || 120) - 6);
        this.camX = Math.max(6, Math.min(maxC, this.camX));
        this.camZ = Math.max(6, Math.min(maxR, this.camZ));
        return;
      }
      const p = this.sim.player;
      if (!p) return;
      // Subtle mouse look-ahead
      let targetX = p.x;
      let targetZ = p.z;
      if (this.mouseMoved) {
        const rx = (this.mouseX / Math.max(1, window.innerWidth) - 0.5) * 2.2;
        const rz = (this.mouseY / Math.max(1, window.innerHeight) - 0.5) * 1.8;
        targetX += rx;
        targetZ += rz;
      }
      const smooth = Math.min(1, dt * 7.5);
      this.camX += (targetX - this.camX) * smooth;
      this.camZ += (targetZ - this.camZ) * smooth;
    },

    renderBattlefield3D(timeSec) {
      const R = window.BTW.Renderer3D;
      const sim = this.sim;

      const sx = sim.shake > 0 ? (Math.random() - 0.5) * sim.shake * 0.75 : 0;
      const sz = sim.shake > 0 ? (Math.random() - 0.5) * sim.shake * 0.75 : 0;

      const zScale = sim.isSpectator ? (this.spectatorZoom || 1.4) : 1.0;
      const eye = [this.camX + sx, 11.8 * zScale, this.camZ + 7.6 * zScale + sz];
      const target = [this.camX + sx, 0.2, this.camZ + 0.35 + sz];
      R.beginFrame(eye, target, 46, sim.biome, sim.dynLight);

      let floorA = 'cityFloor';
      let floorB = 'cityFloorAlt';
      let steelTex = 'steel';
      let brickFull = 'brick';
      let brickCrack = 'brickCracked';
      let liquidTex = 'water';
      let liquidEmissive = 0.18;

      if (sim.biome === 'ice') {
        floorA = 'iceFloor';
        floorB = 'iceFloorAlt';
        steelTex = 'arcticSteel';
        brickFull = 'iceWall';
        brickCrack = 'iceWallCracked';
      } else if (sim.biome === 'desert') {
        floorA = 'desertFloor';
        floorB = 'desertFloorAlt';
        steelTex = 'desertSteel';
        brickFull = 'sandstone';
        brickCrack = 'sandstoneCracked';
      } else if (sim.biome === 'volcano') {
        floorA = 'volcanoFloor';
        floorB = 'volcanoFloorAlt';
        steelTex = 'volcanoSteel';
        brickFull = 'obsidian';
        brickCrack = 'obsidianCracked';
        liquidTex = 'lava';
        liquidEmissive = 0.55;
      } else if (sim.biome === 'cyber') {
        floorA = 'cyberFloor';
        floorB = 'cyberFloorAlt';
        steelTex = 'cyberSteel';
        brickFull = 'cyberWall';
        brickCrack = 'cyberWallCracked';
      }

      // Visible bounds culling around camera for blazing 60fps
      const padC = Math.ceil(16 * zScale) + 2;
      const padRTop = Math.ceil(12 * zScale) + 2;
      const padRBot = Math.ceil(11 * zScale) + 2;
      const minC = Math.max(0, Math.floor(this.camX - padC));
      const maxC = Math.min(sim.cols - 1, Math.ceil(this.camX + padC));
      const minR = Math.max(0, Math.floor(this.camZ - padRTop));
      const maxR = Math.min(sim.rows - 1, Math.ceil(this.camZ + padRBot));

      // Compute active 3D Fog of War tile visibility set (lightweight ray-stamp)
      if (sim.fogOfWar && sim.player && !sim.player.dead) {
        if (!this._fogActiveSet) this._fogActiveSet = new Set();
        const nowMs = performance.now();
        if (!this._lastFogExploreMs || (nowMs - this._lastFogExploreMs) >= 85) {
          this._lastFogExploreMs = nowMs;
          this._fogActiveSet.clear();
          const viewersUpd = [sim.player];
          const shareTeammateVision = !(sim.isSurvival && sim.isCoop);
          if (shareTeammateVision && sim.allies) {
            for (const a of sim.allies) if (a && !a.dead) viewersUpd.push(a);
          }
          if (shareTeammateVision && sim.remotePlayers) {
            for (const rp of sim.remotePlayers.values()) {
              if (rp && !rp.dead && !rp.downed && rp.isTeammate) viewersUpd.push(rp);
            }
          }
          if (shareTeammateVision && sim.teammate && !sim.teammate.dead) viewersUpd.push(sim.teammate);

          const halfConeUpd = Math.PI / 5.2;
          const coneRangeUpd = 13.5;
          const stampRay = (vx, vz, ang, maxD) => {
            const hit = this.castFogRay(vx, vz, ang, maxD);
            const dist = Math.hypot(hit.x - vx, hit.z - vz);
            const steps = Math.max(1, Math.ceil(dist / 0.5));
            for (let s = 0; s <= steps; s++) {
              const t = s / steps;
              const tc = Math.floor(vx + (hit.x - vx) * t);
              const tr = Math.floor(vz + (hit.z - vz) * t);
              if (tc >= 0 && tc < sim.cols && tr >= 0 && tr < sim.rows) {
                const k = `${tc},${tr}`;
                this._fogActiveSet.add(k);
                if (this.fogExplored) this.fogExplored.add(k);
              }
            }
          };
          for (const v of viewersUpd) {
            for (let i = 0; i <= 24; i++) {
              const ang = v.turretAngle - halfConeUpd + (2 * halfConeUpd * i) / 24;
              stampRay(v.x, v.z, ang, coneRangeUpd);
            }
            for (let i = 0; i < 8; i++) {
              stampRay(v.x, v.z, (i * Math.PI) / 4, 2.5);
            }
          }
        }
      }

      // 1. Floor & Water Trenches & Map Blocks
      const batchZoomFloor = !!(sim.isSpectator && zScale >= 2.2 && !sim.fogOfWar);
      if (batchZoomFloor) {
        const fw = (maxC - minC + 1);
        const fh = (maxR - minR + 1);
        R.drawQuad(minC + fw * 0.5, 0, minR + fh * 0.5, fw, fh, 0, floorA, '#d8e0eb');
      }
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const tile = sim.grid[r][c];
          if (batchZoomFloor && tile.type === 'empty') continue;
          const wx = c + 0.5;
          const wz = r + 0.5;

          let tileTint = '#ffffff';
          if (sim.fogOfWar) {
            const fKey = `${c},${r}`;
            const isSeen = (this._fogActiveSet && this._fogActiveSet.has(fKey)) || (this.fogExplored && this.fogExplored.has(fKey));
            if (!isSeen) {
              tileTint = '#090d14';
            }
          }

          if (tile.type === 'water') {
            R.drawQuad(wx, -0.14, wz, 1.0, 1.0, 0, liquidTex, tileTint, 1.0, tileTint === '#ffffff' ? liquidEmissive : 0);
            continue;
          }

          if (!batchZoomFloor) {
            R.drawQuad(wx, 0, wz, 1.0, 1.0, 0, (r + c) % 2 === 0 ? floorA : floorB, tileTint);
          }

          if (tile.type === 'steel') {
            R.drawBox(wx, 0.52, wz, 1.0, 1.04, 1.0, 0, steelTex, tileTint);
          } else if (tile.type === 'brick') {
            const tex = tile.hp <= tile.maxHp * 0.5 ? brickCrack : brickFull;
            R.drawBox(wx, 0.48, wz, 1.0, 0.96, 1.0, 0, tex, tileTint);
          } else if (tile.type === 'crate') {
            R.drawBox(wx, 0.42, wz, 0.86, 0.84, 0.86, 0, 'crate', tileTint);
          } else if (tile.type === 'barrel') {
            R.drawQuad(wx + 0.04, 0.012, wz + 0.05, 0.72, 0.72, 0, 'white', '#000000', 0.38);
            R.drawBox(wx, 0.40, wz, 0.64, 0.80, 0.64, 0, 'barrel', tileTint);
          } else if (tile.type === 'gate') {
            const pulse = 0.75 + Math.sin(timeSec * 8) * 0.25;
            const vert = sim.getTile(c, r - 1).type === 'gate' || sim.getTile(c, r + 1).type === 'gate';
            R.drawBox(wx, 0.48, wz, vert ? 0.28 : 0.98, 0.92, vert ? 0.98 : 0.28, 0, 'gate', tileTint, 0.88, tileTint === '#ffffff' ? pulse : 0);
          } else if (tile.type === 'slit_cover') {
            const teamCol = tile.team === 'player' ? '#38bdf8' : '#f87171';
            R.drawBox(wx, 0.20, wz, 0.96, 0.40, 0.96, 0, steelTex, tileTint);
            R.drawBox(wx, 0.56, wz - 0.34, 0.96, 0.32, 0.28, 0, steelTex, tileTint === '#090d14' ? tileTint : teamCol);
            R.drawBox(wx, 0.56, wz + 0.34, 0.96, 0.32, 0.28, 0, steelTex, tileTint === '#090d14' ? tileTint : teamCol);
            R.drawBox(wx, 0.86, wz, 0.96, 0.24, 0.96, 0, steelTex, tileTint);
          }
        }
      }

      // 2. Scorch Marks & Tread Tracks
      for (const sm of sim.scorchMarks) {
        R.drawQuad(sm.x, 0.01, sm.z, sm.size, sm.size, 0, 'white', '#111111', 0.48);
      }
      for (const tm of sim.treadMarks) {
        const alpha = Math.min(0.25, tm.life * 0.06);
        R.drawQuad(tm.x, 0.008, tm.z, 0.36, 0.74, tm.angle, 'white', '#171c24', alpha);
      }

      // 3. Proximity Mines
      for (const m of sim.mines) {
        const blinkOn = Math.sin(m.blink) > 0;
        const glowCol = m.owner === 'player' ? '#33f0ff' : '#ff3333';
        R.drawBox(m.x, 0.05, m.z, 0.38, 0.10, 0.38, 0, 'steel', '#3c4657');
        R.drawBox(m.x, 0.12, m.z, 0.14, 0.06, 0.14, 0, 'white', blinkOn ? glowCol : '#441111', 1.0, blinkOn ? 1.0 : 0.1);
      }

      // 3b. Burn II Fire Ground Blocks
      if (sim.fireZones) {
        const nowT = performance.now() * 0.001;
        for (const fz of sim.fireZones) {
          const fade = Math.max(0.25, Math.min(1.0, fz.life / (fz.maxLife || 5.0)));
          const flicker = 0.78 + 0.22 * Math.sin(nowT * 14.0 + fz.col * 2.1 + fz.row);
          R.drawQuad(fz.x, 0.025, fz.z, 0.94, 0.94, 0, 'white', '#ff5511', 0.55 * fade, 0.9);
          R.drawBox(fz.x, 0.11, fz.z, 0.42 * flicker, 0.18 * flicker, 0.42 * flicker, 0, 'white', '#ffaa22', 0.72 * fade, 0.95);
        }
      }

      // 3c. Potion Tank 3s Lingering AoE Ground Zones
      if (sim.potionZones && sim.potionZones.length > 0) {
        const nowT = performance.now() * 0.001;
        for (const pz of sim.potionZones) {
          const fade = Math.max(0.2, Math.min(1.0, pz.life / (pz.maxLife || 3.0)));
          const pulse = 0.92 + 0.08 * Math.sin(nowT * 8.0 + pz.x + pz.z);
          const sz = (pz.radius || 2.1) * 1.75 * pulse;
          R.drawQuad(pz.x, 0.028, pz.z, sz, sz, nowT * 0.6, 'white', pz.color || '#8b5cf6', 0.36 * fade, 0.85);
        }
      }

      // Extraction / Objective Zone Beacon
      if (sim.objectivePoint) {
        const op = sim.objectivePoint;
        const nowT = performance.now() * 0.001;
        const pulse = 0.9 + 0.1 * Math.sin(nowT * 4.5);
        const sz = (op.radius || 1.6) * 1.8 * pulse;
        R.drawQuad(op.x, 0.03, op.z, sz, sz, nowT * 0.8, 'white', '#27e875', 0.42, 0.9);
        R.drawBox(op.x, 0.75 + Math.sin(nowT * 3) * 0.14, op.z, 0.48, 0.48, 0.48, nowT * 1.6, 'white', '#38ef7d', 0.88, 1.0);
      }

      // 3d. Sensor Tank Translucent Hit Afterimages
      if (sim.sensorGhosts && sim.sensorGhosts.length > 0) {
        for (const sg of sim.sensorGhosts) {
          const fade = Math.max(0.12, Math.min(1.0, sg.life / (sg.maxLife || 1.4)));
          const gd = sg.def || {};
          R.drawTank({
            x: sg.x,
            z: sg.z,
            bodyAngle: sg.bodyAngle || 0,
            turretAngle: sg.turretAngle || 0,
            recoil: 0,
            trackScroll: 0,
            hullColor: gd.hullColor || '#2dd4bf',
            trimColor: gd.trimColor || '#0f766e',
            turretColor: gd.turretColor || '#5eead4',
            weaponType: gd.weaponType || 'cannon',
            hullStyle: gd.hullStyle || 'standard',
            fixedHull: !!gd.fixedHull,
            useCamo: !!gd.useCamo,
            alpha: 0.42 * fade
          });
        }
      }

      // 4. Pickups (Spinning Coins, Medkits, Shields, Keys)
      for (const pk of sim.pickups) {
        const py = 0.28 + Math.sin(pk.bob) * 0.08;
        R.drawQuad(pk.x, 0.014, pk.z, 0.42, 0.42, 0, 'white', '#000000', 0.35);
        if (pk.type === 'coin') {
          R.drawBox(pk.x, py, pk.z, 0.30, 0.30, 0.10, pk.bob * 1.4, 'coin', '#ffffff', 1.0, 0.45);
        } else if (pk.type === 'medkit') {
          R.drawBox(pk.x, py, pk.z, 0.44, 0.34, 0.44, pk.bob * 0.8, 'medkit', '#ffffff', 1.0, 0.2);
        } else if (pk.type === 'shield') {
          R.drawBox(pk.x, py, pk.z, 0.38, 0.38, 0.38, pk.bob * 1.2, 'white', '#33f0ff', 0.85, 0.9);
        } else if (pk.type === 'mine_pack') {
          R.drawBox(pk.x, py, pk.z, 0.40, 0.24, 0.40, pk.bob * 0.9, 'steel', '#6ec4e8', 1.0, 0.35);
        } else if (pk.type === 'key') {
          R.drawBox(pk.x, py + 0.08, pk.z, 0.42, 0.42, 0.14, pk.bob * 1.5, 'white', '#ffee33', 1.0, 0.95);
        } else if (pk.type === 'spawn_token') {
          R.drawBox(pk.x, py, pk.z, 0.30, 0.30, 0.10, pk.bob * 1.4, 'token_red', '#ffffff', 1.0, 0.45);
        }
      }

      // 4.5. Territory War Hex Grid, Strongpoints & Citadel Fortress Cores
      if (sim.isTerritory) {
        if (sim.territoryHexes && sim.territoryHexes.length > 0) {
          const hr = sim.territoryHexRadius || 5.5;
          const hexSize = hr * 2.02;
          const maxHX = 16 * zScale + hr * 2;
          const maxHZ = 14 * zScale + hr * 2;
          for (const h of sim.territoryHexes) {
            if (Math.abs(h.x - this.camX) > maxHX || Math.abs(h.z - this.camZ) > maxHZ) continue;
            const col = h.isIndustrial
              ? (h.owner === 'player' ? '#38bdf8' : (h.owner === 'enemy' ? '#f87171' : '#fbbf24'))
              : (h.owner === 'player' ? '#38bdf8' : (h.owner === 'enemy' ? '#f87171' : '#94a3b8'));
            const alpha = h.isIndustrial ? 0.65 : (h.owner === 'neutral' ? 0.22 : 0.42);
            const emissive = h.isIndustrial ? 0.65 : (h.owner === 'neutral' ? 0.1 : 0.35);
            R.drawQuad(h.x, 0.025, h.z, hexSize, hexSize, 0, 'hexTile', col, alpha, emissive);
            if (h.isIndustrial) {
              const iconCol = h.owner === 'player' ? '#bae6fd' : (h.owner === 'enemy' ? '#fecaca' : '#fde68a');
              const iconSz = hr * (1.0 + 0.12 * ((h.factoryLevel || 1) - 1));
              R.drawQuad(h.x, 0.04, h.z, iconSz, iconSz, 0, 'factoryIcon', iconCol, 0.92, 0.85);
            }
          }
        }
        // Strongpoints & Scattered Fortress Architecture
        if (sim.strongpoints) {
          for (const sp of sim.strongpoints) {
            if (Math.abs(sp.x - this.camX) < 26 * zScale && Math.abs(sp.z - this.camZ) < 22 * zScale) {
              const isAllied = sp.owner === 'player' || sp.owner === 'allied';
              const isEnemy = sp.owner === 'enemy';
              const beaconCol = isAllied ? '#33f0ff' : (isEnemy ? '#ff4444' : '#ffcc33');
              const wallCol = isAllied ? '#1e3857' : (isEnemy ? '#571e1e' : '#334155');

              // 1. Raised Fortified Bastion Platform
              R.drawBox(sp.x, 0.12, sp.z, 6.2, 0.24, 6.2, 0, 'steel', '#252e3d');
              // 2. Inner Territory Capture Ring
              R.drawBox(sp.x, 0.26, sp.z, 4.6, 0.08, 4.6, 0, 'white', beaconCol, 0.92, 0.5);

              // 3. Four Corner Watchtower Bastions
              for (const tox of [-2.4, 2.4]) {
                for (const toz of [-2.4, 2.4]) {
                  // Tower column
                  R.drawBox(sp.x + tox, 0.85, sp.z + toz, 0.9, 1.45, 0.9, 0, 'steel', wallCol);
                  // Tower battlements / capstone
                  R.drawBox(sp.x + tox, 1.65, sp.z + toz, 1.15, 0.22, 1.15, 0, 'armor', beaconCol, 0.9, 0.4);
                  // Top beacon lantern
                  R.drawBox(sp.x + tox, 1.85, sp.z + toz, 0.35, 0.35, 0.35, 0, 'white', beaconCol, 1.0, 0.9);
                }
              }

              // 4. Central Fortress Command Spire & Flagpole
              R.drawBox(sp.x, 2.4, sp.z, 0.45, 4.6, 0.45, 0, 'steel', '#161d26');
              // Crossbar
              R.drawBox(sp.x, 4.3, sp.z, 0.15, 0.15, 1.8, 0, 'steel', '#334155');
              // Waving Faction Banner Flag
              const wave = Math.sin(timeSec * 4.5 + sp.x) * 0.18;
              R.drawBox(sp.x + 0.55, 3.8 + wave * 0.5, sp.z, 0.95, 1.1, 0.08, 0, 'white', beaconCol, 0.95, 0.7);

              // Pulsing Beacon Hologram
              const pulse = 1.0 + Math.sin(timeSec * 5 + sp.x) * 0.15;
              R.drawBox(sp.x, 4.8, sp.z, 0.85 * pulse, 0.85 * pulse, 0.85 * pulse, timeSec * 1.5, 'white', beaconCol, 1.0, 1.0);
              // Vertical Sky Beam
              R.drawBox(sp.x, 10.0, sp.z, 0.22, 10.0, 0.22, 0, 'white', beaconCol, 0.45, 0.8);
            }
          }
        }
        // Fortress Citadel Cores
        const renderCore = (core, isAllied) => {
          if (!core || core.hp <= 0) return;
          if (Math.abs(core.x - this.camX) > 28 * zScale || Math.abs(core.z - this.camZ) > 24 * zScale) return;
          const col = isAllied ? '#33f0ff' : '#ff3344';
          const wallCol = isAllied ? '#2a4d70' : '#702a2a';
          // Rampart foundation
          R.drawBox(core.x, 0.8, core.z, 7.0, 1.6, 7.0, 0, 'steel', '#252e3d');
          // Mid tier battlements
          R.drawBox(core.x, 2.0, core.z, 5.2, 1.2, 5.2, 0, 'steel', wallCol);
          // Corner defense pylons
          for (const dx of [-2.2, 2.2]) {
            for (const dz of [-2.2, 2.2]) {
              R.drawBox(core.x + dx, 2.8, core.z + dz, 1.0, 1.2, 1.0, 0, 'armor', col, 0.95, 0.6);
            }
          }
          // Spire
          const corePulse = 1.0 + Math.sin(timeSec * 6 + (isAllied ? 0 : 2)) * 0.12;
          R.drawBox(core.x, 3.8, core.z, 2.2 * corePulse, 2.4, 2.2 * corePulse, timeSec * 1.2, 'white', col, 0.92, 1.0);
          // Floating crystal
          R.drawBox(core.x, 5.4 + Math.sin(timeSec * 3) * 0.2, core.z, 1.2, 1.2, 1.2, -timeSec * 2.0, 'white', '#ffffff', 1.0, 1.0);
        };
        renderCore(sim.alliedCore, true);
        renderCore(sim.enemyCore, false);
      }

      // 4.6. Generator Siege 3D Generators
      if (sim.isGeneratorSiege) {
        const renderGen = (g, isHome) => {
          if (!g) return;
          if (Math.abs(g.x - this.camX) > 28 * zScale || Math.abs(g.z - this.camZ) > 24 * zScale) return;
          const isAllied = isHome || g.owner === 'player';
          const col = isAllied ? '#38bdf8' : '#ff3b3b';
          const baseCol = isAllied ? '#1e3a5f' : '#5c1f1f';
          R.drawBox(g.x, 0.14, g.z, 3.2, 0.28, 3.2, 0, 'steel', '#252e3d');
          R.drawBox(g.x, 0.30, g.z, isHome ? 4.0 : (g.radius * 1.75), 0.06, isHome ? 4.0 : (g.radius * 1.75), 0, 'white', col, 0.28, 0.3);
          R.drawBox(g.x, 0.9, g.z, 1.5, 1.25, 1.5, 0, 'steel', baseCol);
          const pulse = 1.0 + Math.sin(timeSec * 5 + g.x) * 0.12;
          R.drawBox(g.x, 2.0, g.z, 0.9 * pulse, 0.95 * pulse, 0.9 * pulse, timeSec * 1.6, 'white', col, 0.95, 0.9);
          R.drawBox(g.x, 3.1, g.z, 0.35, 1.8, 0.35, 0, 'white', col, 0.55, 0.8);
        };
        if (sim.playerGenerator && sim.playerGenerator.hp > 0) renderGen(sim.playerGenerator, true);
        if (sim.generators) {
          for (const g of sim.generators) renderGen(g, false);
        }
      }

      // 5. Player, Teammate & Enemy Articulated 3D Voxel Tanks
      if (sim.player && !sim.player.dead) {
        const p = sim.player;
        R.drawTank({
          x: p.x,
          z: p.z,
          bodyAngle: p.bodyAngle,
          turretAngle: p.turretAngle,
          recoil: p.recoil,
          trackScroll: p.trackScroll,
          hullColor: p.def.hullColor,
          trimColor: p.def.trimColor,
          turretColor: p.def.turretColor,
          weaponType: p.def.weaponType,
          hullStyle: p.def.hullStyle,
          fixedHull: !!p.def.fixedHull,
          fixedHullPrimary: !!p.def.fixedHullPrimary,
          bladeRaised: !!p.bladeRaised,
          useCamo: p.def.useCamo,
          flash: p.flash,
          shield: p.shieldTimer,
          netStuck: !!(p.netStuckTimer > 0),
          isSieged: !!p.isSieged,
          siegeProgress: p.siegeProgress || 0,
          equippedParts: p.equippedParts || this.getTankParts(p.def ? p.def.id : 'rookie'),
          repairCore: !!p.repairCore,
          frontShieldHp: p.frontShield ? p.frontShield.hp : 0,
          alpha: (p.invisibleTimer > 0) ? 0.25 : 1.0
        });
      }

      if (sim.remotePlayers && sim.remotePlayers.size > 0) {
        for (const rp of sim.remotePlayers.values()) {
          if (rp && !rp.dead) {
            const rpNested = rp.def && rp.def.def ? rp.def.def : null;
            R.drawTank({
              x: rp.x,
              z: rp.z,
              bodyAngle: rp.bodyAngle,
              turretAngle: rp.turretAngle,
              recoil: rp.recoil,
              trackScroll: rp.trackScroll,
              hullColor: rp.def.hullColor,
              trimColor: rp.def.trimColor,
              turretColor: rp.def.turretColor,
              weaponType: rp.def.weaponType,
              hullStyle: rp.def.hullStyle || (rpNested && rpNested.hullStyle),
              fixedHull: !!(rp.def.fixedHull || (rpNested && rpNested.fixedHull)),
              fixedHullPrimary: !!(rp.def.fixedHullPrimary || (rpNested && rpNested.fixedHullPrimary)),
              bladeRaised: !!rp.bladeRaised,
              useCamo: rp.def.useCamo,
              flash: rp.flash,
              shield: rp.shieldTimer,
              netStuck: !!(rp.netStuckTimer > 0),
              isSieged: !!rp.isSieged,
              siegeProgress: rp.siegeProgress || 0,
              equippedParts: rp.equippedParts || (rp.def && this.getTankParts(rp.def.id))
            });
          }
        }
      } else if (sim.teammate && !sim.teammate.dead) {
        const tm = sim.teammate;
        const tmNested = tm.def && tm.def.def ? tm.def.def : null;
        R.drawTank({
          x: tm.x,
          z: tm.z,
          bodyAngle: tm.bodyAngle,
          turretAngle: tm.turretAngle,
          recoil: tm.recoil,
          trackScroll: tm.trackScroll,
          hullColor: tm.def.hullColor,
          trimColor: tm.def.trimColor,
          turretColor: tm.def.turretColor,
          weaponType: tm.def.weaponType,
          hullStyle: tm.def.hullStyle || (tmNested && tmNested.hullStyle),
          fixedHull: !!(tm.def.fixedHull || (tmNested && tmNested.fixedHull)),
          fixedHullPrimary: !!(tm.def.fixedHullPrimary || (tmNested && tmNested.fixedHullPrimary)),
          bladeRaised: !!tm.bladeRaised,
          useCamo: tm.def.useCamo,
          flash: tm.flash,
          shield: tm.shieldTimer,
          netStuck: !!(tm.netStuckTimer > 0),
          isSieged: !!tm.isSieged,
          siegeProgress: tm.siegeProgress || 0
        });
      }

      for (const e of sim.enemies) {
        if (sim.fogOfWar && !this.isEnemyVisibleInFog(e, timeSec)) continue;
        R.drawTank({
          x: e.x,
          z: e.z,
          bodyAngle: e.bodyAngle,
          turretAngle: e.turretAngle,
          recoil: e.recoil,
          trackScroll: e.trackScroll,
          hullColor: (e.def && e.def.hullColor) || (e.isDefense ? '#693232' : '#ba3c3c'),
          trimColor: (e.def && e.def.trimColor) || (e.isDefense ? '#5c1b1b' : '#5c1b1b'),
          turretColor: (e.def && e.def.turretColor) || (e.isDefense ? '#ba3c3c' : '#ba3c3c'),
          weaponType: (e.def && e.def.weaponType) || e.weaponType || 'cannon',
          hullStyle: (e.def && e.def.hullStyle) || e.hullStyle || 'standard',
          bladeRaised: !!e.bladeRaised,
          useCamo: !!(e.def && e.def.useCamo),
          scale: e.scale || 1.0,
          isStationary: !!e.isStationary,
          flash: e.flash,
          netStuck: !!(e.netStuckTimer > 0),
          isSieged: !!e.isSieged,
          siegeProgress: e.siegeProgress || 0,
          gunPart: e.gunPart || null,
          turretPart: e.turretPart || null,
          equippedParts: e.enginePart ? { engine: e.enginePart } : null,
          repairCore: !!e.repairCore,
          commanderColor: e.commanderColor || null,
          isCommander: !!e.isCommander,
          frontShieldHp: e.frontShield ? e.frontShield.hp : 0,
          isReady: !e.activeShell && (e.rechargeTimer === undefined || e.rechargeTimer <= 0)
        });
      }

      // Allied AI Tanks (Territory War Support & Battle Tanks)
      if (sim.allies && sim.allies.length > 0) {
        for (const a of sim.allies) {
          if (a && !a.dead) {
            R.drawTank({
              x: a.x,
              z: a.z,
              bodyAngle: a.bodyAngle,
              turretAngle: a.turretAngle,
              recoil: a.recoil,
              trackScroll: a.trackScroll,
              hullColor: (a.def && a.def.hullColor) || (a.isDefense ? '#35597d' : '#2875b8'),
              trimColor: (a.def && a.def.trimColor) || (a.isDefense ? '#1a4e7a' : '#1e3857'),
              turretColor: (a.def && a.def.turretColor) || (a.isDefense ? '#2875b8' : '#33e8ff'),
              weaponType: (a.def && a.def.weaponType) || a.weaponType || 'cannon',
              hullStyle: (a.def && a.def.hullStyle) || a.hullStyle || 'standard',
              fixedHull: !!(a.def && a.def.fixedHull),
              fixedHullPrimary: !!(a.def && a.def.fixedHullPrimary),
              bladeRaised: !!a.bladeRaised,
              useCamo: !!(a.def && a.def.useCamo),
              scale: a.scale || 1.0,
              isStationary: !!a.isStationary,
              flash: a.flash,
              shield: a.shieldTimer,
              netStuck: !!(a.netStuckTimer > 0),
              frontShieldHp: a.frontShield ? a.frontShield.hp : 0,
              isSieged: !!a.isSieged,
              siegeProgress: a.siegeProgress || 0,
              commanderColor: a.commanderColor || null,
              isCommander: !!a.isCommander,
              isReady: !a.activeShell && (a.rechargeTimer === undefined || a.rechargeTimer <= 0)
            });
          }
        }
      }

      // Sniper Barrel Tip Lock-On Glow (Green while locking on -> Red when locked on)
      const sniperTanks = [
        sim.player,
        ...(sim.enemies || []),
        ...(sim.allies || []),
        ...(sim.remotePlayers ? Array.from(sim.remotePlayers.values()) : [])
      ];
      for (const st of sniperTanks) {
        if (!st || st.dead || st.downed) continue;
        const sw = (st.def && st.def.weaponType) || st.weaponType;
        if (sw !== 'sniper_rifle') continue;
        if (st !== sim.player && !this.isEnemyVisibleInFog(st, timeSec)) continue;
        const inCov = typeof sim.isTankInCover === 'function' ? sim.isTankInCover(st) : false;
        const charge = st.sniperCharge || 0;
        let showGlow = false;
        let isLocked = false;
        if (charge > 0) {
          showGlow = true;
          isLocked = charge >= 2.65;
        } else if (inCov && (st.sniperCoverShotsLeft === undefined || st.sniperCoverShotsLeft > 0)) {
          showGlow = true;
          isLocked = (st.sniperCoverTimer || 0) <= 0.35;
        }
        if (showGlow) {
          const sScale = st.scale || 1.0;
          const muzDist = 0.72 * sScale;
          const gx = st.x + Math.cos(st.turretAngle) * muzDist;
          const gz = st.z + Math.sin(st.turretAngle) * muzDist;
          const gy = 0.46 * sScale;
          const col = isLocked ? '#ef4444' : '#22c55e';
          const pulse = 1.0 + Math.sin(timeSec * (isLocked ? 18.0 : 10.0)) * 0.16;
          R.drawBox(gx, gy, gz, 0.16 * pulse, 0.16 * pulse, 0.16 * pulse, timeSec * 5.0, 'white', col, 0.95, 1.0);
          R.drawBox(gx, gy, gz, 0.27 * pulse, 0.27 * pulse, 0.27 * pulse, -timeSec * 3.5, 'white', col, 0.38, 1.0);
        }
      }

      // 6. Projectiles & Laser Beams
      for (const b of sim.bullets) {
        const by = b.y !== undefined ? b.y : 0.45;
        if (b.kind === 'heal_orb') {
          const pulse = 1.0 + Math.sin(timeSec * 12.0) * 0.15;
          R.drawQuad(b.x, 0.015, b.z, 0.45 * pulse, 0.45 * pulse, 0, 'white', '#000000', 0.35);
          R.drawBox(b.x, by, b.z, 0.34 * pulse, 0.34 * pulse, 0.34 * pulse, timeSec * 5.0, 'white', '#27e875', 0.95, 1.0);
          R.drawBox(b.x, by, b.z, 0.18, 0.18, 0.18, -timeSec * 7.0, 'white', '#c7ffe0', 1.0, 1.0);
        } else if (b.kind === 'speed_dart') {
          R.drawQuad(b.x, 0.012, b.z, 0.40, 0.18, b.angle, 'white', '#000000', 0.3);
          R.drawBox(b.x, by, b.z, 0.42, 0.12, 0.12, b.angle, 'white', '#ffdd33', 1.0, 1.0);
          R.drawPart(b.x, by, b.z, b.angle, 0.18, 0, 0, 0.14, 0.08, 0.08, 'white', '#ffffff', 1.0);
        } else if (b.kind === 'rocket') {
          R.drawBox(b.x, by, b.z, 0.34, 0.14, 0.14, b.angle, 'white', '#e6edf7', 1.0, 0.3);
          R.drawPart(b.x, by, b.z, b.angle, 0.16, 0, 0, 0.12, 0.15, 0.15, 'white', '#ff3b30', 0.9);
        } else if (b.kind === 'viper_missile') {
          R.drawQuad(b.x, 0.014, b.z, 0.36, 0.22, b.angle, 'white', '#000000', 0.32);
          R.drawBox(b.x, by, b.z, 0.40, 0.14, 0.14, b.angle, 'white', '#d9f7f5', 1.0, 0.4);
          R.drawPart(b.x, by, b.z, b.angle, 0.18, 0, 0, 0.13, 0.15, 0.15, 'white', '#ff3b30', 0.95);
          R.drawPart(b.x, by, b.z, b.angle, -0.20, 0, 0, 0.10, 0.09, 0.09, 'white', '#33f0ff', 1.0);
        } else if (b.kind === 'homing_missile') {
          R.drawQuad(b.x, 0.014, b.z, 0.32, 0.20, b.angle, 'white', '#000000', 0.32);
          R.drawBox(b.x, by, b.z, 0.34, 0.12, 0.12, b.angle, 'white', '#dbe7ff', 1.0, 0.45);
          R.drawPart(b.x, by, b.z, b.angle, 0.15, 0, 0, 0.11, 0.13, 0.13, 'white', '#33e8ff', 0.95);
          R.drawPart(b.x, by, b.z, b.angle, -0.17, 0, 0, 0.09, 0.09, 0.09, 'white', '#ff6622', 0.95);
        } else if (b.kind === 'mg_bullet') {
          R.drawBox(b.x, by, b.z, 0.26, 0.075, 0.075, b.angle, 'white', b.color || '#55ffdd', 1.0, 0.95);
        } else if (b.kind === 'heavy_mg_bullet') {
          R.drawBox(b.x, by, b.z, 0.34, 0.115, 0.115, b.angle, 'white', b.color || '#ffaa22', 1.0, 0.95);
          R.drawPart(b.x, by, b.z, b.angle, 0.11, 0, 0, 0.12, 0.085, 0.085, 'white', '#fff5cc', 1.0);
        } else if (b.kind === 'scatter_pellet') {
          R.drawBox(b.x, by, b.z, 0.19, 0.13, 0.13, b.angle, 'white', b.color || '#ff9944', 1.0, 0.9);
        } else if (b.kind === 'detonator_orb') {
          const pulse = 1.0 + Math.sin(timeSec * 14.0) * 0.14;
          R.drawQuad(b.x, 0.015, b.z, 0.56 * pulse, 0.56 * pulse, 0, 'white', '#000000', 0.42);
          R.drawBox(b.x, by, b.z, 0.36 * pulse, 0.36 * pulse, 0.36 * pulse, timeSec * 4.5, 'white', '#ff5511', 0.92, 0.9);
          R.drawBox(b.x, by, b.z, 0.24, 0.24, 0.24, -timeSec * 6.0, 'white', '#ffee66', 1.0, 1.0);
        } else if (b.kind === 'teleporter_ghost') {
          const pulse = 1.0 + Math.sin(timeSec * 12.0) * 0.12;
          R.drawQuad(b.x, 0.016, b.z, 0.52 * pulse, 0.52 * pulse, 0, 'white', '#38bdf8', 0.28);
          R.drawBox(b.x, by, b.z, 0.34 * pulse, 0.34 * pulse, 0.34 * pulse, timeSec * 5.0, 'white', '#38bdf8', 0.42, 0.85);
          R.drawBox(b.x, by, b.z, 0.2, 0.2, 0.2, -timeSec * 7.0, 'white', '#bae6fd', 0.52, 0.95);
        } else if (b.kind === 'net') {
          // 1-tile long weighted capture net
          R.drawQuad(b.x, 0.012, b.z, 0.40, 1.0, b.angle, 'white', '#000000', 0.28);
          // Main 1-tile front crossbar cable (length = 1.0)
          R.drawBox(b.x, by, b.z, 0.08, 0.04, 1.0, b.angle, 'steel', '#73d2ff', 0.95, 0.85);
          // Transverse trailing net cables
          R.drawPart(b.x, by, b.z, b.angle, -0.22, 0, 0, 0.04, 0.03, 0.92, 'white', '#a6e5ff', 0.9, 0.7);
          R.drawPart(b.x, by, b.z, b.angle, -0.44, 0, 0, 0.04, 0.03, 0.84, 'white', '#73d2ff', 0.9, 0.7);
          // Longitudinal mesh cords
          for (const zOff of [-0.45, -0.22, 0, 0.22, 0.45]) {
            R.drawPart(b.x, by, b.z, b.angle, -0.22, 0, zOff, 0.48, 0.03, 0.03, 'white', '#d9f4ff', 0.95, 0.8);
          }
          // 4 Heavy Corner Grapnel Weights
          for (const gx of [0, -0.44]) {
            for (const gz of [-0.46, 0.46]) {
              R.drawPart(b.x, by, b.z, b.angle, gx, 0, gz, 0.08, 0.08, 0.08, 'steel', '#2a3a4c', 0.95);
            }
          }
        } else if (b.kind === 'calliope_rocket') {
          // Miniature Calliope artillery rocket with tiny shadow beneath
          R.drawQuad(b.x, 0.012, b.z, 0.16, 0.16, 0, 'white', '#000000', 0.28);
          R.drawBox(b.x, by, b.z, 0.15, 0.06, 0.06, b.angle, 'white', b.color || '#ff8833', 1.0, 0.95);
          R.drawPart(b.x, by, b.z, b.angle, -0.06, 0, 0, 0.04, 0.04, 0.04, 'white', '#ffdd44', 1.0);
        } else if (b.kind === 'artillery_shell') {
          // Drop shadow on ground directly beneath artillery shell to gauge altitude!
          if (b.isHeavySiege) {
            const shSize = 0.95;
            R.drawQuad(b.x, 0.015, b.z, shSize, shSize, 0, 'white', '#000000', 0.55);
            // Colossal incendiary heavy siege mortar bomb
            R.drawBox(b.x, by, b.z, 0.62, 0.44, 0.44, b.angle, 'white', '#ff3300', 1.0, 1.0);
            R.drawPart(b.x, by, b.z, b.angle, -0.22, 0, 0, 0.18, 0.36, 0.36, 'steel', '#1a202c', 0.95);
            R.drawPart(b.x, by, b.z, b.angle, 0.22, 0, 0, 0.14, 0.30, 0.30, 'white', '#ffaa22', 1.0);
          } else {
            const shSize = b.isBigExplosion ? 0.58 : 0.42;
            R.drawQuad(b.x, 0.015, b.z, shSize, shSize, 0, 'white', '#000000', b.isBigExplosion ? 0.42 : 0.35);
            R.drawBox(b.x, by, b.z, b.isBigExplosion ? 0.45 : 0.32, b.size || 0.22, b.size || 0.22, b.angle, 'white', b.color, 1.0, 0.95);
            if (b.isBigExplosion) {
              R.drawPart(b.x, by, b.z, b.angle, -0.14, 0, 0, 0.12, (b.size || 0.22) * 0.8, (b.size || 0.22) * 0.8, 'steel', '#2d3748', 0.95);
            }
          }
        } else if (b.kind === 'siege_round') {
          // Extra large glowing heavy kinetic slug
          R.drawQuad(b.x + 0.04, 0.012, b.z + 0.04, 0.38, 0.38, 0, 'white', '#000000', 0.4);
          R.drawBox(b.x, by, b.z, 0.38, 0.24, 0.24, b.angle, 'white', b.color, 1.0, 0.95);
        } else if (b.kind === 'sniper_shot') {
          R.drawBox(b.x, by, b.z, 0.54, 0.11, 0.11, b.angle, 'white', '#34d399', 1.0, 1.0);
        } else if (b.kind === 'archer_arrow') {
          let arrowColor = b.color || '#bef264';
          if (b.originX !== undefined && b.originZ !== undefined) {
            const dist = Math.hypot(b.x - b.originX, b.z - b.originZ);
            const t = Math.round(Math.max(0, Math.min(1, (dist * 0.14) / 2.0)) * 20) / 20;
            const baseHex = (arrowColor.startsWith('#') && arrowColor.length === 7) ? arrowColor : '#bef264';
            const sr = parseInt(baseHex.slice(1, 3), 16);
            const sg = parseInt(baseHex.slice(3, 5), 16);
            const sb = parseInt(baseHex.slice(5, 7), 16);
            const r = Math.round(sr + (239 - sr) * t);
            const g = Math.round(sg + (35 - sg) * t);
            const bl = Math.round(sb + (35 - sb) * t);
            arrowColor = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
          }
          R.drawBox(b.x, by, b.z, 0.34, b.size * 0.9, b.size * 0.9, b.angle, 'white', arrowColor, 1.0, 0.95);
        } else {
          const sx = b.kind === 'rail' ? 0.46 : 0.24;
          R.drawBox(b.x, by, b.z, sx, b.size, b.size, b.angle, 'white', b.color, 1.0, 0.95);
        }
      }

      for (const bm of sim.beams) {
        const cx = (bm.x1 + bm.x2) * 0.5;
        const cz = (bm.z1 + bm.z2) * 0.5;
        const len = Math.hypot(bm.x2 - bm.x1, bm.z2 - bm.z1);
        const ang = Math.atan2(bm.z2 - bm.z1, bm.x2 - bm.x1);
        const thickness = 0.16 * (bm.life / bm.maxLife);
        R.drawBox(cx, 0.46, cz, len, thickness, thickness, ang, 'white', bm.color, 0.92, 1.0);
      }

      // 7. 3D Voxel Debris & Explosion Cubes
      for (const pt of sim.particles) {
        const alpha = Math.min(1, pt.life * 2.2);
        R.drawBox(pt.x, pt.y, pt.z, pt.size, pt.size, pt.size, pt.angle, 'white', pt.color, alpha, pt.emissive);
      }

      // 8. Fog of War Explored Update (lightweight ray-march, throttled by movement/rotation)
      const fp = sim.player;
      if (sim.fogOfWar && fp && !fp.dead && this.fogExplored) {
        const viewersUpd = [fp];
        const shareTeammateVision = !(sim.isSurvival && sim.isCoop);
        if (shareTeammateVision && sim.allies) {
          for (const a of sim.allies) if (a && !a.dead) viewersUpd.push(a);
        }
        if (shareTeammateVision && sim.remotePlayers) {
          for (const rp of sim.remotePlayers.values()) {
            if (rp && !rp.dead && !rp.downed && rp.isTeammate) viewersUpd.push(rp);
          }
        }
        if (shareTeammateVision && sim.teammate && !sim.teammate.dead) viewersUpd.push(sim.teammate);

        const nowMs = performance.now();
        if (!this._lastFogExploreMs || (nowMs - this._lastFogExploreMs) >= 100) {
          this._lastFogExploreMs = nowMs;
          const halfConeUpd = Math.PI / 5.2;
          const coneRangeUpd = 13.5;
          const stampRay = (vx, vz, ang, maxD) => {
            const hit = this.castFogRay(vx, vz, ang, maxD);
            const dist = Math.hypot(hit.x - vx, hit.z - vz);
            const steps = Math.max(1, Math.ceil(dist / 0.75));
            for (let s = 0; s <= steps; s++) {
              const t = s / steps;
              const tc = Math.floor(vx + (hit.x - vx) * t);
              const tr = Math.floor(vz + (hit.z - vz) * t);
              if (tc >= 0 && tc < sim.cols && tr >= 0 && tr < sim.rows) {
                this.fogExplored.add(`${tc},${tr}`);
              }
            }
          };
          for (const v of viewersUpd) {
            for (let i = 0; i <= 20; i++) {
              const ang = v.turretAngle - halfConeUpd + (2 * halfConeUpd * i) / 20;
              stampRay(v.x, v.z, ang, coneRangeUpd);
            }
            for (let i = 0; i < 8; i++) {
              stampRay(v.x, v.z, (i * Math.PI) / 4, 2.5);
            }
          }
        }
      }
    },

    spawnTapFeedback(x, y) {
      if (!this.tapRipples) this.tapRipples = [];
      const isSiege = this.sim && this.sim.player && this.sim.player.isSieged;
      this.tapRipples.push({
        x,
        y,
        radius: 8,
        maxRadius: isSiege ? 44 : 32,
        life: 1.0,
        color: isSiege ? '#ff9933' : '#ffcc33'
      });
      if (this.tapRipples.length > 8) {
        this.tapRipples.shift();
      }
    },

    castFogRay(px, pz, angle, maxDist) {
      const sim = this.sim;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const step = 0.22;
      let d = step;
      while (d < maxDist) {
        const wx = px + cos * d;
        const wz = pz + sin * d;
        const c = Math.floor(wx);
        const r = Math.floor(wz);
        const tile = sim.getTile(c, r);
        if (tile && (tile.type === 'wall' || tile.type === 'steel' || tile.type === 'rock' || tile.type === 'border' || tile.type === 'brick' || tile.type === 'crate' || tile.type === 'tnt')) {
          return { x: wx, z: wz, dist: d, hitWall: true };
        }
        d += step;
      }
      return { x: px + cos * maxDist, z: pz + sin * maxDist, dist: maxDist, hitWall: false };
    },

    renderSmoothFog2D(fxCtx, cw, ch) {
      const sim = this.sim;
      const fp = sim && sim.player;
      if (!sim || !sim.fogOfWar || !fp || fp.dead) return;
      const R = window.BTW.Renderer3D;
      if (!R || typeof R.worldToScreen !== 'function') return;

      const scale = 0.5;
      const fw = Math.max(1, Math.floor(cw * scale));
      const fh = Math.max(1, Math.floor(ch * scale));
      if (!this._fogCanvas) {
        this._fogCanvas = document.createElement('canvas');
        this._fogCtx = this._fogCanvas.getContext('2d');
      }
      if (this._fogCanvas.width !== fw || this._fogCanvas.height !== fh) {
        this._fogCanvas.width = fw;
        this._fogCanvas.height = fh;
      }
      const fctx = this._fogCtx;
      fctx.save();
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.globalCompositeOperation = 'source-over';
      fctx.clearRect(0, 0, fw, fh);
      // Soft dim for explored/outside-cone areas (unexplored tiles are already darkened in 3D)
      fctx.fillStyle = 'rgba(4, 7, 13, 0.48)';
      fctx.fillRect(0, 0, fw, fh);

      fctx.scale(scale, scale);
      fctx.globalCompositeOperation = 'destination-out';

      const viewers = [fp];
      const shareTeammateVision = !(sim.isSurvival && sim.isCoop);
      if (shareTeammateVision && sim.allies) {
        for (const a of sim.allies) if (a && !a.dead) viewers.push(a);
      }
      if (shareTeammateVision && sim.remotePlayers) {
        for (const rp of sim.remotePlayers.values()) {
          if (rp && !rp.dead && !rp.downed && rp.isTeammate) viewers.push(rp);
        }
      }
      if (shareTeammateVision && sim.teammate && !sim.teammate.dead) viewers.push(sim.teammate);

      const halfCone = Math.PI / 5.2;
      const coneRange = 13.5;

      for (const v of viewers) {
        const originSp = R.worldToScreen(v.x, 0.45, v.z);
        if (!originSp) continue;

        const coneRays = 32;
        fctx.beginPath();
        fctx.moveTo(originSp.x, originSp.y);
        for (let i = 0; i <= coneRays; i++) {
          const ang = v.turretAngle - halfCone + (2 * halfCone * i) / coneRays;
          const hit = this.castFogRay(v.x, v.z, ang, coneRange);
          const sp = R.worldToScreen(hit.x, 0.45, hit.z);
          if (sp) fctx.lineTo(sp.x, sp.y);
        }
        fctx.closePath();
        const farTipSp = R.worldToScreen(
          v.x + Math.cos(v.turretAngle) * coneRange,
          0.45,
          v.z + Math.sin(v.turretAngle) * coneRange
        );
        const conePx = farTipSp ? Math.max(120, Math.hypot(farTipSp.x - originSp.x, farTipSp.y - originSp.y)) : 480;
        const coneGrad = fctx.createRadialGradient(originSp.x, originSp.y, conePx * 0.55, originSp.x, originSp.y, conePx * 1.04);
        coneGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
        coneGrad.addColorStop(0.85, 'rgba(0, 0, 0, 0.92)');
        coneGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
        fctx.fillStyle = coneGrad;
        fctx.fill();
      }
      fctx.restore();

      fxCtx.save();
      fxCtx.imageSmoothingEnabled = true;
      fxCtx.drawImage(this._fogCanvas, 0, 0, cw, ch);
      fxCtx.restore();
    },

    renderBattleFX2D(dt = 0.016) {
      const ctx = this.fxCtx;
      ctx.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
      this.renderSmoothFog2D(ctx, this.fxCanvas.width, this.fxCanvas.height);
      const R = window.BTW.Renderer3D;
      const sim = this.sim;

      // Subtle Tank Tech Effect Overlays (Field Aura, High Beams, Makeshift Shield)
      if (sim.player && !sim.player.dead && sim.player.effects) {
        const pl = sim.player;
        if (pl.effects.has('Field')) {
          ctx.save();
          ctx.beginPath();
          let started = false;
          for (let i = 0; i <= 24; i++) {
            const a = (i / 24) * Math.PI * 2;
            const pt = R.worldToScreen(pl.x + Math.cos(a) * 3.5, 0.12, pl.z + Math.sin(a) * 3.5);
            if (!pt) continue;
            if (!started) { ctx.moveTo(pt.x, pt.y); started = true; } else { ctx.lineTo(pt.x, pt.y); }
          }
          if (started) {
            ctx.closePath();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.fillStyle = 'rgba(56, 189, 248, 0.035)';
            ctx.fill();
          }
          ctx.restore();
        }
        if (pl.effects.has('High Beams')) {
          const p0 = R.worldToScreen(pl.x + Math.cos(pl.bodyAngle) * 0.42, 0.35, pl.z + Math.sin(pl.bodyAngle) * 0.42);
          const pL = R.worldToScreen(pl.x + Math.cos(pl.bodyAngle - 0.34) * 5.2, 0.18, pl.z + Math.sin(pl.bodyAngle - 0.34) * 5.2);
          const pR = R.worldToScreen(pl.x + Math.cos(pl.bodyAngle + 0.34) * 5.2, 0.18, pl.z + Math.sin(pl.bodyAngle + 0.34) * 5.2);
          if (p0 && pL && pR) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(pL.x, pL.y);
            ctx.lineTo(pR.x, pR.y);
            ctx.closePath();
            ctx.fillStyle = 'rgba(254, 240, 138, 0.065)';
            ctx.fill();
            ctx.restore();
          }
        }
        if ((pl.makeshiftShieldShots || 0) > 0) {
          ctx.save();
          ctx.beginPath();
          let started = false;
          for (let i = -4; i <= 4; i++) {
            const a = pl.bodyAngle + (i / 4) * 0.85;
            const pt = R.worldToScreen(pl.x + Math.cos(a) * 0.68, 0.35, pl.z + Math.sin(a) * 0.68);
            if (!pt) continue;
            if (!started) { ctx.moveTo(pt.x, pt.y); started = true; } else { ctx.lineTo(pt.x, pt.y); }
          }
          if (started) {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
            ctx.lineWidth = 2.2;
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Expanding Shockwave Rings
      if (sim.shockwaveRings && sim.shockwaveRings.length > 0) {
        for (const r of sim.shockwaveRings) {
          const alpha = Math.max(0, Math.min(1, r.life / Math.max(0.001, r.maxLife)));
          const segs = 24;
          ctx.save();
          ctx.beginPath();
          let started = false;
          for (let i = 0; i <= segs; i++) {
            const ang = (i / segs) * Math.PI * 2;
            const pt = R.worldToScreen(r.x + Math.cos(ang) * r.radius, 0.25, r.z + Math.sin(ang) * r.radius);
            if (!pt) continue;
            if (!started) {
              ctx.moveTo(pt.x, pt.y);
              started = true;
            } else {
              ctx.lineTo(pt.x, pt.y);
            }
          }
          if (started) {
            ctx.closePath();
            ctx.fillStyle = r.isII ? `rgba(103, 232, 249, ${(0.09 * alpha).toFixed(2)})` : `rgba(56, 189, 248, ${(0.07 * alpha).toFixed(2)})`;
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Laser Sentinel Warning Sightlines
      const fogNowSec = performance.now() * 0.001;
      for (const e of sim.enemies) {
        if (sim.fogOfWar && !this.isEnemyVisibleInFog(e, fogNowSec)) continue;
        if (e.chargeLaser > 0 && sim.player && !sim.player.dead) {
          const s1 = R.worldToScreen(e.x, 0.46, e.z);
          const tx = e.x + Math.cos(e.turretAngle) * e.range;
          const tz = e.z + Math.sin(e.turretAngle) * e.range;
          const s2 = R.worldToScreen(tx, 0.46, tz);
          if (s1 && s2) {
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 50, 80, 0.75)';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.moveTo(s1.x, s1.y);
            ctx.lineTo(s2.x, s2.y);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Floating HP bar over damaged non-boss enemies & stationary fortress defenses
        if (!e.isBoss && (e.hp < e.maxHp || e.isStationary || e.isDefense)) {
          const isCoop = !!sim.isCoop;
          const sp = R.worldToScreen(e.x, (isCoop ? 0.76 : 0.92) + (e.isStationary ? 0.15 : 0), e.z);
          if (sp) {
            if (e.isStationary || e.isDefense) {
              const isArt = (e.def && e.def.weaponType === 'fortress_artillery') || e.role === 'static_artillery';
              const defTag = isArt ? 'ARTILLERY' : 'PILLBOX';
              ctx.font = '900 9px "Arial Black", Impact, sans-serif';
              ctx.textAlign = 'center';
              ctx.fillStyle = '#000';
              ctx.fillText(`[${defTag}]`, sp.x + 1, sp.y - 7);
              ctx.fillStyle = '#f87171';
              ctx.fillText(`[${defTag}]`, sp.x, sp.y - 8);
            }
            const bw = isCoop ? 20 : (e.isStationary ? 30 : 42);
            const bh = isCoop ? 3 : (e.isStationary ? 4.5 : 6);
            const border = isCoop ? 0.75 : 1;
            ctx.fillStyle = 'rgba(0,0,0,0.7)';
            ctx.fillRect(sp.x - bw / 2 - border, sp.y - bh / 2 - border, bw + border * 2, bh + border * 2);
            ctx.fillStyle = '#ff4444';
            ctx.fillRect(sp.x - bw / 2, sp.y - bh / 2, Math.max(0, bw * (e.hp / e.maxHp)), bh);
          }
        }
      }

      // Territory War Citadel Cores, Strongpoints & Allied Units FX
      if (sim.isTerritory) {
        // Allied Citadel Core
        if (sim.alliedCore && sim.alliedCore.hp > 0) {
          const sp = R.worldToScreen(sim.alliedCore.x, 4.6, sim.alliedCore.z);
          if (sp) {
            ctx.font = '900 12px "Arial Black", Impact, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#000';
            ctx.fillText('ALLIED CITADEL CORE', sp.x + 1, sp.y - 11);
            ctx.fillStyle = '#33f0ff';
            ctx.fillText('ALLIED CITADEL CORE', sp.x, sp.y - 12);
            const bw = 90;
            const bh = 8;
            ctx.fillStyle = 'rgba(0,0,0,0.75)';
            ctx.fillRect(sp.x - bw / 2 - 1, sp.y - bh / 2 - 1, bw + 2, bh + 2);
            ctx.fillStyle = '#33f0ff';
            ctx.fillRect(sp.x - bw / 2, sp.y - bh / 2, Math.max(0, bw * (sim.alliedCore.hp / sim.alliedCore.maxHp)), bh);
          }
        }
        // Enemy Citadel Core
        if (sim.enemyCore && sim.enemyCore.hp > 0) {
          const sp = R.worldToScreen(sim.enemyCore.x, 4.6, sim.enemyCore.z);
          if (sp) {
            ctx.font = '900 12px "Arial Black", Impact, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#000';
            ctx.fillText('ENEMY CITADEL CORE', sp.x + 1, sp.y - 11);
            ctx.fillStyle = '#ff4444';
            ctx.fillText('ENEMY CITADEL CORE', sp.x, sp.y - 12);
            const bw = 90;
            const bh = 8;
            ctx.fillStyle = 'rgba(0,0,0,0.75)';
            ctx.fillRect(sp.x - bw / 2 - 1, sp.y - bh / 2 - 1, bw + 2, bh + 2);
            ctx.fillStyle = '#ff4444';
            ctx.fillRect(sp.x - bw / 2, sp.y - bh / 2, Math.max(0, bw * (sim.enemyCore.hp / sim.enemyCore.maxHp)), bh);
          }
        }
        // Industrial Hex Clockwise Spawning Cycle Highlight
        if (sim.territoryHexes && sim.territoryHexes.length > 0) {
          const hr = (sim.territoryHexRadius || 5.5) * 1.03;
          const twRate = Math.max(0.25, (sim.territorySetupConfig && sim.territorySetupConfig.spawnRate) || 1.0);
          const waveInterval = 14.0 / twRate;
          const cyclePct = Math.max(0, Math.min(1, 1.0 - (sim.territoryWaveTimer || 0) / waveInterval));
          const zScale2 = sim.isSpectator ? (this.spectatorZoom || 1.4) : 1.0;
          const maxHX = 18 * zScale2 + hr * 2;
          const maxHZ = 15 * zScale2 + hr * 2;
          for (const h of sim.territoryHexes) {
            if (!h.isIndustrial || (h.owner !== 'player' && h.owner !== 'enemy')) continue;
            if (Math.abs(h.x - this.camX) > maxHX || Math.abs(h.z - this.camZ) > maxHZ) continue;
            const pts = [];
            let validAll = true;
            for (let i = 0; i < 6; i++) {
              const ang = -Math.PI / 2 + (i * Math.PI) / 3;
              const pScr = R.worldToScreen(h.x + hr * Math.cos(ang), 0.06, h.z + hr * Math.sin(ang));
              if (!pScr) { validAll = false; break; }
              pts.push(pScr);
            }
            if (!validAll) continue;
            ctx.save();
            // Dim full-hex track
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < 6; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.closePath();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            ctx.lineWidth = Math.max(1.5, 2.5 / Math.sqrt(zScale2));
            ctx.stroke();

            // Clockwise filling highlight
            if (cyclePct > 0.005) {
              const totalEdgeProg = cyclePct * 6;
              const fullEdges = Math.floor(totalEdgeProg);
              const partial = totalEdgeProg - fullEdges;
              const hlCol = h.owner === 'player' ? '#38bdf8' : '#f87171';
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].y);
              for (let e = 0; e < fullEdges && e < 6; e++) {
                const nxt = pts[(e + 1) % 6];
                ctx.lineTo(nxt.x, nxt.y);
              }
              if (fullEdges < 6 && partial > 0) {
                const a = pts[fullEdges];
                const b = pts[(fullEdges + 1) % 6];
                ctx.lineTo(a.x + (b.x - a.x) * partial, a.y + (b.y - a.y) * partial);
              }
              ctx.strokeStyle = hlCol;
              ctx.shadowColor = hlCol;
              ctx.shadowBlur = 8;
              ctx.lineWidth = Math.max(2.2, 4.0 / Math.sqrt(zScale2));
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // Strongpoint Beacons
        if (sim.strongpoints) {
          for (const stp of sim.strongpoints) {
            const sp = R.worldToScreen(stp.x, 3.2, stp.z);
            if (sp) {
              const col = (stp.owner === 'player' || stp.owner === 'allied') ? '#33f0ff' : (stp.owner === 'enemy' ? '#ff4444' : '#ffcc33');
              ctx.font = '900 11px "Arial Black", Impact, sans-serif';
              ctx.textAlign = 'center';
              ctx.fillStyle = '#000';
              ctx.fillText(stp.name.toUpperCase(), sp.x + 1, sp.y - 7);
              ctx.fillStyle = col;
              ctx.fillText(stp.name.toUpperCase(), sp.x, sp.y - 8);
              ctx.font = '700 9px sans-serif';
              ctx.fillStyle = '#fff';
              const rawProgress = stp.capturePct !== undefined ? stp.capturePct : (stp.progress || 0);
              const pct = isNaN(rawProgress) ? 0 : Math.round(Math.abs(rawProgress));
              const captureOwner = (stp.owner === 'player' || stp.owner === 'allied') ? 'ALLIED' : (stp.owner === 'enemy' ? 'HOSTILE' : 'NEUTRAL');
              const captureText = `${captureOwner} • ${pct}%`;
              ctx.fillText(captureText, sp.x, sp.y + 7);
            }
          }
        }
      }

      // Generator Siege World-to-Screen Labels & Progress Bars
      if (sim.isGeneratorSiege) {
        if (sim.playerGenerator && sim.playerGenerator.hp > 0) {
          const pg = sim.playerGenerator;
          const sp = R.worldToScreen(pg.x, 3.4, pg.z);
          if (sp) {
            const bw = 96;
            const bh = 8;
            ctx.fillStyle = 'rgba(0,0,0,0.75)';
            ctx.fillRect(sp.x - bw / 2 - 2, sp.y - bh / 2 - 2, bw + 4, bh + 4);
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(sp.x - bw / 2, sp.y - bh / 2, Math.max(0, bw * (pg.hp / pg.maxHp)), bh);
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#e0f2fe';
            ctx.fillText(`HOME GEN: ${Math.ceil(pg.hp)}/${pg.maxHp}`, sp.x, sp.y - 8);
          }
        }
        if (sim.generators) {
          for (const g of sim.generators) {
            const sp = R.worldToScreen(g.x, 3.0, g.z);
            if (sp) {
              const isOwned = g.owner === 'player';
              ctx.font = '900 10px "Arial Black", Impact, sans-serif';
              ctx.textAlign = 'center';
              ctx.fillStyle = '#000';
              ctx.fillText(g.name.toUpperCase(), sp.x + 1, sp.y - 7);
              ctx.fillStyle = isOwned ? '#38bdf8' : '#ff5555';
              ctx.fillText(g.name.toUpperCase(), sp.x, sp.y - 8);
              if (!isOwned) {
                const pct = Math.round(g.captureProgress || 0);
                const bw = 72;
                const bh = 6;
                ctx.fillStyle = 'rgba(0,0,0,0.75)';
                ctx.fillRect(sp.x - bw / 2 - 1, sp.y - 1, bw + 2, bh + 2);
                ctx.fillStyle = '#38bdf8';
                ctx.fillRect(sp.x - bw / 2, sp.y, bw * (pct / 100), bh);
                ctx.font = '700 9px sans-serif';
                ctx.fillStyle = '#fff';
                ctx.fillText(pct > 0 ? `CAPTURING ${pct}%` : 'HOSTILE GEN', sp.x, sp.y + 15);
              } else {
                ctx.font = '700 9px sans-serif';
                ctx.fillStyle = '#7dd3fc';
                ctx.fillText('CAPTURED • SPAWNING ALLIES', sp.x, sp.y + 7);
              }
            }
          }
        }
      }

      // Helper: crisp vector banner icon (no emoji) for zoomed-out spectator view
      const drawCommanderBannerIcon = (cx, cy, fillCol, borderCol) => {
        ctx.save();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 5, cy + 4);
        ctx.lineTo(cx - 5, cy - 16);
        ctx.stroke();
        ctx.fillStyle = fillCol;
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - 4, cy - 15);
        ctx.lineTo(cx + 12, cy - 15);
        ctx.lineTo(cx + 8, cy - 10.5);
        ctx.lineTo(cx + 12, cy - 6);
        ctx.lineTo(cx - 4, cy - 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef3c7';
        ctx.beginPath();
        ctx.arc(cx - 5, cy - 17, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      const isZoomedOutSpectator = !!(sim.isSpectator && (this.spectatorZoom || 1.0) >= 3.2);

      // Enemy Commanders (Territory War)
      if (sim.isTerritory && sim.enemies && sim.enemies.length > 0) {
        for (const e of sim.enemies) {
          if (!e || e.dead || !e.isCommander) continue;
          const sp = R.worldToScreen(e.x, 0.95, e.z);
          if (!sp) continue;
          const cmdCol = e.commanderColor || '#fbbf24';
          if (isZoomedOutSpectator) {
            drawCommanderBannerIcon(sp.x, sp.y - 6, cmdCol, '#ff4444');
          } else {
            ctx.font = '900 9px "Arial Black", Impact, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#000';
            ctx.fillText('[COMMANDER]', sp.x + 1, sp.y - 7);
            ctx.fillStyle = cmdCol;
            ctx.fillText('[COMMANDER]', sp.x, sp.y - 8);

            const bw = 28;
            const bh = 3.5;
            ctx.fillStyle = 'rgba(0,0,0,0.7)';
            ctx.fillRect(sp.x - bw / 2 - 1, sp.y - bh / 2 - 1, bw + 2, bh + 2);
            ctx.fillStyle = cmdCol;
            ctx.fillRect(sp.x - bw / 2, sp.y - bh / 2, Math.max(0, bw * (e.hp / e.maxHp)), bh);
          }
        }
      }

      // Allied AI Tanks (Territory War & Survival Squad Draft)
      if (sim.allies && sim.allies.length > 0) {
        for (const a of sim.allies) {
          if (a && !a.dead) {
            const sp = R.worldToScreen(a.x, 0.88, a.z);
            if (sp) {
              if (a.isCommander && isZoomedOutSpectator) {
                drawCommanderBannerIcon(sp.x, sp.y - 6, a.commanderColor || '#fbbf24', '#38bdf8');
                continue;
              }
              const roleStr = (a.def && a.def.role) || '';
              const weaponStr = (a.def && a.def.weaponType) || '';
              const isMedic = roleStr === 'heal' || roleStr === 'support_heal' || weaponStr === 'heal_cannon';
              const isSpeed = roleStr === 'speed' || roleStr === 'support_speed' || weaponStr === 'speed_pulse';
              const isNet = roleStr === 'net' || roleStr === 'support_net' || weaponStr === 'net_gun';
              const isBuilder = roleStr === 'support_builder';
              const roleTag = a.isCommander
                ? 'COMMANDER'
                : ((a.def && a.def.roleTag)
                  ? a.def.roleTag
                  : (isMedic ? 'MEDIC' : (isSpeed ? 'BOOST' : (isNet ? 'NET' : (isBuilder ? 'COVER' : 'BATTLE')))));
              const roleCol = a.isCommander
                ? (a.commanderColor || '#fbbf24')
                : (isMedic ? '#27e875' : (isSpeed ? '#ffcc00' : (isNet ? '#33e8ff' : (isBuilder ? '#f59e0b' : '#5c95e8'))));

              ctx.font = '900 9px "Arial Black", Impact, sans-serif';
              ctx.textAlign = 'center';
              ctx.fillStyle = '#000';
              ctx.fillText(`[${roleTag}]`, sp.x + 1, sp.y - 7);
              ctx.fillStyle = roleCol;
              ctx.fillText(`[${roleTag}]`, sp.x, sp.y - 8);

              const bw = a.isCommander ? 28 : 24;
              const bh = 3.5;
              ctx.fillStyle = 'rgba(0,0,0,0.7)';
              ctx.fillRect(sp.x - bw / 2 - 1, sp.y - bh / 2 - 1, bw + 2, bh + 2);
              ctx.fillStyle = roleCol;
              ctx.fillRect(sp.x - bw / 2, sp.y - bh / 2, Math.max(0, bw * (a.hp / a.maxHp)), bh);
            }
          }
        }
      }

      // Sniper Tank Lock-On Charge Bar, Ammo Bar, Sightline & Red Crosshair Reticle
      if (sim.player && !sim.player.dead && !sim.player.downed) {
        const spTank = sim.player;
        const wType = (spTank.def && spTank.def.weaponType) || '';
        if (wType === 'sniper_rifle') {
          const hasOpenLock = !!(spTank.specialUpgradeId === 'sniper_open_lock' || (spTank.effects && spTank.effects.has('Exposed Lock-On')));
          const inCov = (typeof sim.isTankInCover === 'function' ? sim.isTankInCover(spTank) : false) || hasOpenLock;
          const isLocked = !!(spTank.sniperLockedTarget && !spTank.sniperLockedTarget.dead);
          const sp = R.worldToScreen(spTank.x, 1.15, spTank.z);
          if (sp) {
            const bw = 48;
            const bh = 6;
            const bx = sp.x - bw / 2;
            const by = sp.y - bh / 2;
            if (inCov || spTank.sniperOpenLocked || isLocked) {
              if (inCov) {
                const maxShots = 15;
                const shotsLeft = spTank.sniperCoverShotsLeft !== undefined ? spTank.sniperCoverShotsLeft : maxShots;
                const pipW = 2.4;
                const gap = 0.8;
                const totalW = maxShots * pipW + (maxShots - 1) * gap;
                const px0 = sp.x - totalW / 2;
                ctx.fillStyle = 'rgba(0,0,0,0.72)';
                ctx.fillRect(px0 - 2, by - 6, totalW + 4, 6);
                for (let i = 0; i < maxShots; i++) {
                  ctx.fillStyle = i < shotsLeft ? '#34d399' : 'rgba(51, 65, 85, 0.85)';
                  ctx.fillRect(px0 + i * (pipW + gap), by - 5, pipW, 4);
                }
                const maxCd = shotsLeft <= 0 ? 3.0 : Math.max(0.4, spTank.lastFireCooldown || 0.4);
                const cdPct = Math.max(0, Math.min(1, 1 - ((spTank.sniperCoverTimer || 0) / maxCd)));
                ctx.fillStyle = 'rgba(0,0,0,0.78)';
                ctx.fillRect(bx - 1, by + 2, bw + 2, 5);
                ctx.fillStyle = (spTank.sniperCoverTimer || 0) > 0.45 ? '#fbbf24' : (shotsLeft > 0 ? '#10b981' : '#f59e0b');
                ctx.fillRect(bx, by + 3, bw * cdPct, 3);
              } else {
                const maxCd = Math.max(0.2, spTank.lastFireCooldown || (1.0 / Math.max(0.2, spTank.fireRate || 1.75)));
                const cdPct = Math.max(0, Math.min(1, 1 - ((spTank.sniperCoverTimer || 0) / maxCd)));
                ctx.fillStyle = 'rgba(0,0,0,0.78)';
                ctx.fillRect(bx - 1, by - 2, bw + 2, 7);
                ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
                ctx.fillRect(bx, by - 1, bw, 5);
                ctx.fillStyle = (spTank.sniperCoverTimer || 0) > 0.65 ? '#fbbf24' : '#34d399';
                ctx.fillRect(bx, by - 1, bw * cdPct, 5);
              }
            } else if ((spTank.sniperCharge || 0) > 0) {
              const pct = Math.max(0, Math.min(1, spTank.sniperCharge / 3.0));
              ctx.fillStyle = 'rgba(0,0,0,0.78)';
              ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
              ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
              ctx.fillRect(bx, by, bw, bh);
              ctx.fillStyle = pct >= 0.85 ? '#a7f3d0' : '#34d399';
              ctx.fillRect(bx, by, bw * pct, bh);
            }
          }
          const activeTarget = (spTank.sniperCoverTarget && !spTank.sniperCoverTarget.dead)
            ? spTank.sniperCoverTarget
            : ((spTank.sniperLockedTarget && !spTank.sniperLockedTarget.dead) ? spTank.sniperLockedTarget : null);
          const isActivelyLocked = !!(spTank.sniperCoverTarget && !spTank.sniperCoverTarget.dead);
          if (activeTarget && (isActivelyLocked || (spTank.sniperCharge || 0) > 0 || inCov || spTank.sniperOpenLocked)) {
            const s1 = R.worldToScreen(spTank.x, 0.48, spTank.z);
            const s2 = R.worldToScreen(activeTarget.x, 0.48, activeTarget.z);
            if (s2) {
              const isLockedSight = isActivelyLocked || (spTank.sniperCharge || 0) >= 2.65;
              ctx.save();
              if (s1) {
                ctx.strokeStyle = isLockedSight ? 'rgba(239, 68, 68, 0.78)' : 'rgba(34, 197, 94, 0.6)';
                ctx.lineWidth = isLockedSight ? 2.0 : 1.6;
                ctx.setLineDash([5, 4]);
                ctx.beginPath();
                ctx.moveTo(s1.x, s1.y);
                ctx.lineTo(s2.x, s2.y);
                ctx.stroke();
              }

              // Red crosshair circle with 4 ticks on the locked-on enemy tank
              if (isActivelyLocked) {
                const r = 18;
                const tickIn = r - 5;
                const tickOut = r + 7;
                ctx.setLineDash([]);
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
                ctx.lineWidth = 4.0;
                ctx.beginPath();
                ctx.arc(s2.x, s2.y, r, 0, Math.PI * 2);
                ctx.moveTo(s2.x, s2.y - tickOut); ctx.lineTo(s2.x, s2.y - tickIn);
                ctx.moveTo(s2.x, s2.y + tickIn); ctx.lineTo(s2.x, s2.y + tickOut);
                ctx.moveTo(s2.x - tickOut, s2.y); ctx.lineTo(s2.x - tickIn, s2.y);
                ctx.moveTo(s2.x + tickIn, s2.y); ctx.lineTo(s2.x + tickOut, s2.y);
                ctx.stroke();

                ctx.strokeStyle = '#ef4444';
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.arc(s2.x, s2.y, r, 0, Math.PI * 2);
                ctx.moveTo(s2.x, s2.y - tickOut); ctx.lineTo(s2.x, s2.y - tickIn);
                ctx.moveTo(s2.x, s2.y + tickIn); ctx.lineTo(s2.x, s2.y + tickOut);
                ctx.moveTo(s2.x - tickOut, s2.y); ctx.lineTo(s2.x - tickIn, s2.y);
                ctx.moveTo(s2.x + tickIn, s2.y); ctx.lineTo(s2.x + tickOut, s2.y);
                ctx.stroke();
              }
              ctx.restore();
            }
          }
        }
      }

      // Potion Tank Overhead Mana Bar (0-100, fills 15/sec)
      const manaTanks = [
        sim.player,
        ...(sim.allies || []),
        ...(sim.enemies || []),
        ...(sim.remotePlayers ? Array.from(sim.remotePlayers.values()) : [])
      ];
      for (const mt of manaTanks) {
        if (!mt || mt.dead || mt.downed) continue;
        const wType = (mt.def && mt.def.weaponType) || mt.weaponType;
        if (wType !== 'potion_cannon') continue;
        if (mt !== sim.player && !this.isEnemyVisibleInFog(mt, timeSec)) continue;
        const mana = mt.mana !== undefined ? mt.mana : 100;
        const maxMana = mt.maxMana || 100;
        const pct = Math.max(0, Math.min(1, mana / maxMana));
        const sp = R.worldToScreen(mt.x, 1.08, mt.z);
        if (!sp) continue;
        const bw = 44;
        const bh = 6;
        const bx = sp.x - bw / 2;
        const by = sp.y - bh / 2;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(bx, by, bw, bh);
        const fillCol = mana >= 40 ? '#ff5522' : (mana >= 30 ? '#38bdf8' : (mana >= 20 ? '#a855f7' : (mana >= 10 ? '#eab308' : '#64748b')));
        ctx.fillStyle = fillCol;
        ctx.fillRect(bx, by, bw * pct, bh);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        for (const tCost of [10, 20, 30, 40]) {
          const tx = Math.round(bx + bw * (tCost / maxMana));
          ctx.fillRect(tx, by, 1, bh);
        }
      }

      // Remote Players [ALLY] / [OPPONENT] Nameplates & Health / Downed Overlays
      const remotes = sim.remotePlayers && sim.remotePlayers.size > 0
        ? Array.from(sim.remotePlayers.values())
        : (sim.teammate && !sim.teammate.dead ? [sim.teammate] : []);

      for (const tm of remotes) {
        if (!tm || tm.dead) continue;
        const isAlly = sim.isCoop;
        const sp = R.worldToScreen(tm.x, isAlly ? 0.88 : 1.1, tm.z);
        if (!sp) continue;

        const tag = isAlly ? `[ALLY] ${tm.name}` : `[OPPONENT] ${tm.name}`;
        ctx.font = isAlly ? '900 10px "Arial Black", Impact, sans-serif' : '900 12px "Arial Black", Impact, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000';
        ctx.fillText(tag, sp.x + 1, sp.y - (isAlly ? 8 : 14));
        ctx.fillStyle = isAlly ? (tm.downed ? '#ff4444' : '#33f0ff') : '#ff4444';
        ctx.fillText(tag, sp.x, sp.y - (isAlly ? 9 : 15));

        if (isAlly && tm.downed) {
          ctx.fillStyle = '#ff3333';
          ctx.font = '900 10px "Arial Black", Impact, sans-serif';
          ctx.fillText('DOWNED - GET CLOSE TO REVIVE!', sp.x, sp.y + 11);
          if (sim.reviveProgress > 0 && Math.hypot(sim.player.x - tm.x, sim.player.z - tm.z) < 2.5) {
            const pct = Math.min(100, Math.round((sim.reviveProgress / 2.5) * 100));
            ctx.fillStyle = '#4cd964';
            ctx.fillText(`REVIVING... ${pct}%`, sp.x, sp.y + 22);
          }
        } else {
          const bw = isAlly ? 24 : 48;
          const bh = isAlly ? 3.5 : 6;
          const border = isAlly ? 0.75 : 1;
          ctx.fillStyle = 'rgba(0,0,0,0.7)';
          ctx.fillRect(sp.x - bw / 2 - border, sp.y - bh / 2 - border, bw + border * 2, bh + border * 2);
          ctx.fillStyle = isAlly ? '#33d6ff' : '#ff4444';
          const hpRatio = Math.max(0, Math.min(1, tm.hp / tm.maxHp));
          ctx.fillRect(sp.x - bw / 2, sp.y - bh / 2, bw * hpRatio, bh);
        }
      }

      // Player Downed Indicator
      if (sim.player && sim.player.downed) {
        const sp = R.worldToScreen(sim.player.x, 1.1, sim.player.z);
        if (sp) {
          ctx.font = '900 13px "Arial Black", Impact, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#000';
          ctx.fillText('YOU ARE DOWNED!', sp.x + 1, sp.y + 1);
          ctx.fillStyle = '#ff4444';
          ctx.fillText('YOU ARE DOWNED!', sp.x, sp.y);
          ctx.font = '700 11px sans-serif';
          ctx.fillStyle = '#ffcc33';
          ctx.fillText('Wait for ally to revive or clear wave', sp.x, sp.y + 18);
        }
      }

      // Floating Damage & Coin Popups
      ctx.font = '900 14px "Arial Black", Impact, sans-serif';
      ctx.textAlign = 'center';
      for (const ft of (sim.floatingTexts || [])) {
        const sp = R.worldToScreen(ft.x, ft.y, ft.z);
        if (sp) {
          ctx.globalAlpha = Math.min(1, ft.life * 1.6);
          ctx.fillStyle = '#000000';
          ctx.fillText(ft.text, sp.x + 2, sp.y + 2);
          ctx.fillStyle = ft.color;
          ctx.fillText(ft.text, sp.x, sp.y);
        }
      }
      ctx.globalAlpha = 1;

      // Render tap-to-shoot tactile ripples
      if (this.tapRipples && this.tapRipples.length > 0) {
        for (let i = this.tapRipples.length - 1; i >= 0; i--) {
          const rip = this.tapRipples[i];
          rip.life -= dt * 3.2;
          if (rip.life <= 0) {
            this.tapRipples.splice(i, 1);
            continue;
          }
          const progress = 1.0 - rip.life;
          const r = rip.radius + (rip.maxRadius - rip.radius) * progress;
          ctx.save();
          ctx.globalAlpha = Math.max(0, rip.life);
          ctx.strokeStyle = rip.color || '#ffcc33';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(rip.x, rip.y, r, 0, Math.PI * 2);
          ctx.stroke();

          // Crosshair tick marks
          const ch = 8 * rip.life;
          ctx.beginPath();
          ctx.moveTo(rip.x - ch, rip.y); ctx.lineTo(rip.x + ch, rip.y);
          ctx.moveTo(rip.x, rip.y - ch); ctx.lineTo(rip.x, rip.y + ch);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Crisp Tactical Aiming Reticle (PC mouse mode or active mobile touch aim)
      const showReticle = this.state === 'playing' && ((this.mouseMoved && !this.touchEnabled) || (this.touchEnabled && this.mouseDown));
      if (showReticle) {
        const x = this.mouseX;
        const y = this.mouseY;
        const isArtillery = sim.player && sim.player.def && (sim.player.def.weaponType === 'artillery' || (sim.player.def.hullStyle === 'siege_tank' && sim.player.isSieged));
        if (isArtillery) {
          // Circular mortar/siege target landing zone reticle
          ctx.strokeStyle = '#ff9933';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, 16, 0, Math.PI * 2);
          ctx.stroke();
          // Crosshairs
          ctx.beginPath();
          ctx.moveTo(x - 22, y); ctx.lineTo(x - 7, y);
          ctx.moveTo(x + 7, y); ctx.lineTo(x + 22, y);
          ctx.moveTo(x, y - 22); ctx.lineTo(x, y - 7);
          ctx.moveTo(x, y + 7); ctx.lineTo(x, y + 22);
          ctx.stroke();
          ctx.fillStyle = '#ffaa33';
          ctx.fillRect(x - 2, y - 2, 4, 4);
        } else {
          ctx.strokeStyle = '#ffcc33';
          ctx.lineWidth = 2;
          ctx.strokeRect(x - 9, y - 9, 18, 18);
          ctx.fillStyle = '#ff4444';
          ctx.fillRect(x - 2, y - 2, 4, 4);
        }

        // Clockwise reload indicator ring around the crosshair
        if (sim.player && !sim.player.dead) {
          const pl = sim.player;
          const totalCd = pl.lastFireCooldown || (1.0 / Math.max(0.1, pl.fireRate || 1.0));
          const reloadProg = pl.fireCooldown <= 0 ? 1.0 : Math.max(0, Math.min(1, 1 - (pl.fireCooldown / totalCd)));
          const ringR = isArtillery ? 24 : 18;
          const startAng = -Math.PI * 0.5;
          ctx.save();
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
          ctx.beginPath();
          ctx.arc(x, y, ringR, 0, Math.PI * 2);
          ctx.stroke();

          if (reloadProg > 0.01) {
            ctx.strokeStyle = reloadProg >= 0.999 ? '#38ef7d' : '#ffaa22';
            ctx.beginPath();
            ctx.arc(x, y, ringR, startAng, startAng + Math.PI * 2 * reloadProg, false);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Territory War Player Respawn Countdown Banner
      if (sim.isTerritory && sim.player && sim.player.dead && sim.playerRespawnTimer > 0) {
        ctx.save();
        const bannerW = Math.min(460, this.fxCanvas.width - 40);
        const bannerH = 74;
        const bx = (this.fxCanvas.width - bannerW) / 2;
        const by = 80;

        ctx.fillStyle = 'rgba(12, 18, 28, 0.88)';
        ctx.strokeStyle = '#33ccff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(bx, by, bannerW, bannerH, 8);
        } else {
          ctx.rect(bx, by, bannerW, bannerH);
        }
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.font = 'bold 15px sans-serif';
        ctx.fillStyle = '#ff4444';
        ctx.fillText('TANK DESTROYED', this.fxCanvas.width / 2, by + 22);

        const secs = Math.ceil(sim.playerRespawnTimer);
        ctx.font = 'bold 18px sans-serif';
        ctx.fillStyle = '#ffdd44';
        ctx.fillText(`REDEPLOYING IN ${secs}s...`, this.fxCanvas.width / 2, by + 45);

        ctx.font = '12px sans-serif';
        ctx.fillStyle = '#88ccee';
        ctx.fillText(`Forward Sector: ${sim.respawnTargetName || 'Allied Citadel HQ'}`, this.fxCanvas.width / 2, by + 63);
        ctx.restore();
      }
    }
  };

  // Helper to render tank at optional Hangar pedestal elevation (default Y = 0.18)
  function glPushTankOnPedestal(R, def, angle, menuTurretAngle, elevation = 0.18, equippedParts = null, repairCore = false, fixedBodyAngle = null) {
    // Temporarily render tank parts elevated when pedestal is shown
    const origDrawPart = R.drawPart;
    const origDrawQuad = R.drawQuad;
    if (elevation !== 0) {
      R.drawPart = function (px, py, pz, a, ox, oy, oz, sx, sy, sz, tex, col, em, al) {
        return origDrawPart.call(R, px, py + elevation, pz, a, ox, oy, oz, sx, sy, sz, tex, col, em, al);
      };
      R.drawQuad = function (wx, wy, wz, sx, sz, a, tex, col, al, em, uvs) {
        return origDrawQuad.call(R, wx, wy + elevation, wz, sx, sz, a, tex, col, al, em, uvs);
      };
    }
    const bodyAngle = fixedBodyAngle != null ? fixedBodyAngle : angle * 0.5;
    let turretAngle;
    if (menuTurretAngle != null) {
      turretAngle = def.fixedHull ? bodyAngle : (bodyAngle + menuTurretAngle);
    } else {
      turretAngle = def.fixedHull ? bodyAngle : bodyAngle + Math.sin(angle * 1.4) * 0.45;
    }
    try {
      R.drawTank({
        x: 0,
        z: 0,
        bodyAngle,
        turretAngle,
        recoil: 0,
        trackScroll: fixedBodyAngle != null ? 0 : angle * 0.6,
        hullColor: def.hullColor,
        trimColor: def.trimColor,
        turretColor: def.turretColor,
        weaponType: def.weaponType,
        hullStyle: def.hullStyle,
        fixedHull: !!def.fixedHull,
        fixedHullPrimary: !!def.fixedHullPrimary,
        useCamo: def.useCamo,
        scale: 1.35,
        equippedParts: equippedParts || ((window.BTW && window.BTW.Game && window.BTW.Game.getTankParts && def) ? window.BTW.Game.getTankParts(def.id) : null),
        repairCore: !!repairCore
      });
    } finally {
      if (elevation !== 0) {
        R.drawPart = origDrawPart;
        R.drawQuad = origDrawQuad;
      }
    }
  }

  window.BTW.Game = Game;
  window.addEventListener('DOMContentLoaded', () => Game.init());
})();
