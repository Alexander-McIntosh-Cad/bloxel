// Block Tank Wars - Combat Entities, Projectiles, AI, Pickups & 3D Voxel Particles
window.BTW = window.BTW || {};

(function () {
  function angleDiff(a, b) {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  window.BTW.angleDiff = angleDiff;

  function rotateToward(current, target, maxStep) {
    const d = angleDiff(current, target);
    if (Math.abs(d) <= maxStep) return target;
    return current + Math.sign(d) * maxStep;
  }

  function localOffset(px, pz, angle, ox, oz) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return { x: px + ox * c - oz * s, z: pz + ox * s + oz * c };
  }

  function getTankDefObj(tank) {
    if (!tank || !tank.def) return {};
    return tank.def.def ? tank.def.def : tank.def;
  }

  function isTankFixedHull(tank) {
    return !!getTankDefObj(tank).fixedHull;
  }

  class WorldSim {
    constructor(game) {
      this.game = game;
      this.rows = 0;
      this.cols = 0;
      this.biome = 'city';
      this.grid = []; // 2D array of tile objects: { type, hp, maxHp }
      this.scorchMarks = [];
      this.treadMarks = [];

      this.player = null;
      this.enemies = [];
      this.bullets = [];
      this.pendingShots = [];
      this.nextProjectileSeq = 0;
      this.beams = [];
      this.mines = [];
      this.fireZones = [];
      this.potionZones = [];
      this.shockwaveRings = [];
      this.sensorGhosts = [];
      this.coverSpots = [];
      this.fogExploreGroups = new Map();
      this.pickups = [];
      this.nextPickupId = 1;
      this.collectedPickupIds = new Set();
      this.destroyedTilesList = [];
      this.destroyedTilesSet = new Set();
      this.particles = [];
      this.floatingTexts = [];

      this.keysRemaining = 0;
      this.bfsDist = [];
      this.bfsTimer = 0;
      this.dynLight = { x: 0, y: 1, z: 0, r: 1, g: 0.7, b: 0.3, radius: 0 };
      this.shake = 0;
      this.coinsEarned = 0;
      this.kills = 0;
      this.elapsed = 0;

      // Survival mode state
      this.isSurvival = false;
      this.isSurvivalDraft = false;
      this.awaitingDraft = false;
      this.lastDraftedForWave = 0;
      this.nextDraftAllyId = 0;
      this.wave = 1;
      this.waveCooldown = 0;

      // Territory War (Frontline) mode state
      this.isTerritory = false;
      this.spawnTokens = 0;
      this.allies = [];
      this.strongpoints = [];
      this.alliedCore = null;
      this.enemyCore = null;
      this.territoryWaveTimer = 0;
      this.territoryWaveCount = 0;
      this.nextTerritoryUnitId = 0;

      // Faction Command Points & Team Upgrades
      this.teamPoints = { player: 0, enemy: 0 };
      this.teamPointsRate = { player: 0, enemy: 0 };
      this.teamUpgrades = {
        player: { damage: 0, speed: 0, fireRate: 0, armor: 0, regen: 0, artillery: 0 },
        enemy: { damage: 0, speed: 0, fireRate: 0, armor: 0, regen: 0, artillery: 0 }
      };
      this.aiUpgradeTimer = 3.0;
    }

    isCoopGuest() {
      return !!(this.isCoop && this.game && this.game.net && !this.game.net.isHost);
    }

    createPickup(type, x, z, extra = {}) {
      const pk = Object.assign({
        id: this.nextPickupId++,
        type,
        x,
        z,
        bob: 0
      }, extra);
      this.pickups.push(pk);
      return pk;
    }

    getDynamicEmptySpawns() {
      const midC = Math.floor(this.cols / 2);
      const midR = Math.floor(this.rows / 2);
      const candidates = [
        [midC + 0.5, midR + 0.5],
        [Math.max(1, midC - 3) + 0.5, midR + 0.5],
        [Math.min(this.cols - 2, midC + 3) + 0.5, midR + 0.5],
        [midC + 0.5, Math.max(1, midR - 2) + 0.5],
        [midC + 0.5, Math.min(this.rows - 2, midR + 2) + 0.5],
        [1.5, 1.5],
        [this.cols - 1.5, this.rows - 1.5],
        [1.5, this.rows - 1.5],
        [this.cols - 1.5, 1.5]
      ];
      const out = [];
      const seen = new Set();
      const addIfEmpty = (wx, wz) => {
        const c = Math.floor(wx);
        const r = Math.floor(wz);
        if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return;
        const key = `${c},${r}`;
        if (seen.has(key)) return;
        if (this.grid[r] && this.grid[r][c] && this.grid[r][c].type === 'empty') {
          seen.add(key);
          out.push([c + 0.5, r + 0.5]);
        }
      };
      for (const pt of candidates) addIfEmpty(pt[0], pt[1]);
      for (let r = 1; r < this.rows - 1 && out.length < 16; r++) {
        for (let c = 1; c < this.cols - 1 && out.length < 16; c++) {
          addIfEmpty(c + 0.5, r + 0.5);
        }
      }
      return out.length > 0 ? out : [[1.5, 1.5]];
    }

    loadMap(mapLines, biome, isSurvival = false, isDuel = false, isCoop = false, mapDef = null, partyData = null) {
      this.biome = biome || 'city';
      this.isSurvival = isSurvival;
      this.isSurvivalDraft = !!(mapDef && mapDef.isSurvivalDraft) && !isCoop;
      this.awaitingDraft = false;
      this.lastDraftedForWave = 0;
      this.nextDraftAllyId = 0;
      this.isDuel = isDuel;
      this.isCoop = isCoop;
      this.mapDef = mapDef;
      this.isStealthMission = !!(mapDef && mapDef.isStealthMission);
      this.stealthSpottedCount = 0;
      this.stealthReinforceCooldown = 0;
      this.trialEnemyCode = (mapDef && mapDef.trialEnemyCode) || null;
      this.trialTank = (mapDef && mapDef.trialTank) || null;
      this.isGeneratorSiege = !!(mapDef && mapDef.isGeneratorSiege);
      this.isCampaignNonFog = !this.isSurvival && !this.isDuel && !this.isTerritory && !this.isSimulator && !this.isStealthMission && !this.isGeneratorSiege && !this.fogOfWar;
      if (Array.isArray(mapLines) && mapLines.some((r) => String(r).includes('*')) && window.BTW && window.BTW.Data && typeof window.BTW.Data.populateSpawnLocationsForLevel === 'function') {
        const targetLvlNum = (mapDef && (mapDef.testLevelNum || mapDef.id)) || (this.game && this.game.currentLevel && this.game.currentLevel.id) || 1;
        const resolved = window.BTW.Data.populateSpawnLocationsForLevel(mapLines, targetLvlNum, mapDef || {});
        if (resolved && Array.isArray(resolved.map) && resolved.map.length > 0) {
          mapLines = resolved.map;
        }
      }
      this.playerGenerator = null;
      this.generators = [];
      this.genWaveTimer = 4.5;
      this.genWaveNumber = 0;
      this.genWaveInterval = (mapDef && mapDef.waveInterval) || 18;
      this.objectivePoint = (mapDef && mapDef.objectivePoint) ? { ...mapDef.objectivePoint } : null;
      this.isTerritory = !!(mapDef && (mapDef.id === 'territory_war' || mapDef.isTerritory));
      const twCfg = (this.isTerritory && this.territorySetupConfig) ? this.territorySetupConfig : {};
      this.territorySide = this.isTerritory ? (twCfg.side || 'blue') : 'blue';
      this.isSpectator = this.isTerritory && this.territorySide === 'spectator';
      this.spawnTokens = 0;
      this.allies = [];
      this.nextTerritoryUnitId = 0;
      this.teamPoints = { player: 0, enemy: 0 };
      this.teamPointsRate = { player: 0, enemy: 0 };
      this.teamUpgrades = {
        player: { damage: 0, speed: 0, fireRate: 0, armor: 0, regen: 0, artillery: 0 },
        enemy: { damage: 0, speed: 0, fireRate: 0, armor: 0, regen: 0, artillery: 0 }
      };
      this.aiUpgradeTimer = 3.0;
      this.remotePlayers = new Map();
      this.teammate = null;
      this.reviveProgress = 0;
      this.rows = mapLines.length;
      this.cols = mapLines[0].length;
      this.grid = [];
      this.scorchMarks = [];
      this.treadMarks = [];
      this.enemies = [];
      this.bullets = [];
      this.pendingShots = [];
      this.nextProjectileSeq = 0;
      this.beams = [];
      this.mines = [];
      this.fireZones = [];
      this.potionZones = [];
      this.shockwaveRings = [];
      this.sensorGhosts = [];
      this.coverSpots = [];
      this.fogExploreGroups = new Map();
      this.pickups = [];
      this.nextPickupId = 1;
      this.collectedPickupIds = new Set();
      this.destroyedTilesList = [];
      this.destroyedTilesSet = new Set();
      this.particles = [];
      this.floatingTexts = [];
      this.keysRemaining = 0;
      this.coinsEarned = 0;
      this.kills = 0;
      this.elapsed = 0;
      this.wave = 1;
      this.waveCooldown = 1.5;
      this.spawnGraceTimer = (!isDuel && !this.isTerritory) ? 1.5 : 0;

      let playerSpawn = null;
      let p1Spawn = null;
      let p2Spawn = null;

      for (let r = 0; r < this.rows; r++) {
        const rowArr = [];
        const line = mapLines[r];
        for (let c = 0; c < this.cols; c++) {
          const ch = line[c] || '.';
          const wx = c + 0.5;
          const wz = r + 0.5;

          if (ch === '#') {
            rowArr.push({ type: 'steel', hp: 9999, maxHp: 9999 });
          } else if (ch === '=') {
            rowArr.push({ type: 'brick', hp: 60, maxHp: 60 });
          } else if (ch === 'C') {
            rowArr.push({ type: 'crate', hp: 35, maxHp: 35 });
          } else if (ch === 'X') {
            rowArr.push({ type: 'barrel', hp: 25, maxHp: 25 });
          } else if (ch === '~') {
            rowArr.push({ type: 'water', hp: 9999, maxHp: 9999 });
          } else if (ch === 'G') {
            rowArr.push({ type: 'gate', hp: 9999, maxHp: 9999 });
          } else {
            rowArr.push({ type: 'empty', hp: 0, maxHp: 0 });
            if (ch === 'P') {
              playerSpawn = { x: wx, z: wz };
            } else if ((isDuel || isCoop) && ch === '1') {
              p1Spawn = { x: wx, z: wz };
            } else if ((isDuel || isCoop) && ch === '2') {
              p2Spawn = { x: wx, z: wz };
            } else if (ch === 'K') {
              this.keysRemaining++;
              this.createPickup('key', wx, wz, { bob: Math.random() * 6 });
            } else if (ch === 'M') {
              this.mines.push({ x: wx, z: wz, owner: 'enemy', armTimer: 0, blink: 0, radius: 1.55, damage: 48 });
            } else {
              const enemyAlias = { O: '10', N: '11', D: '12', F: '13' };
              const eCode = enemyAlias[ch] || ch;
              if (window.BTW.Data.ENEMIES[eCode]) {
                this.spawnEnemy(eCode, wx, wz, this.enemyScaleMult || 1.0);
              }
            }
          }
        }
        this.grid.push(rowArr);
      }

      const dynamicSpawns = this.getDynamicEmptySpawns();
      if (!playerSpawn) {
        const firstEmpty = dynamicSpawns[0];
        playerSpawn = { x: firstEmpty[0], z: firstEmpty[1] };
      }
      if (!p1Spawn) {
        const sp1 = (mapDef && mapDef.spawns && mapDef.spawns[0]) || dynamicSpawns[0];
        p1Spawn = { x: sp1[0], z: sp1[1] };
      }
      if (!p2Spawn) {
        const sp2 = (mapDef && mapDef.spawns && mapDef.spawns[1]) || dynamicSpawns[Math.min(1, dynamicSpawns.length - 1)];
        p2Spawn = { x: sp2[0], z: sp2[1] };
      }

      if (partyData && partyData.members && partyData.members.length > 0) {
        const members = partyData.members;
        const myId = partyData.myId || (this.game.net ? this.game.net.myId : 'host');
        const myIdx = Math.max(0, members.findIndex((m) => m.id === myId));
        const spawnCoords = (mapDef && mapDef.spawns && mapDef.spawns.length > 0)
          ? mapDef.spawns
          : dynamicSpawns;

        const mySp = spawnCoords[myIdx % spawnCoords.length];
        this.initPlayer(mySp[0], mySp[1]);
        this.player.id = myId;

        members.forEach((mem, idx) => {
          if (mem.id === myId) return;
          const sp = spawnCoords[idx % spawnCoords.length];
          let def = mem.stats;
          if (!def && mem.tank && window.BTW && window.BTW.Data && window.BTW.Data.TANKS) {
            const found = window.BTW.Data.TANKS.find((t) => t.id === mem.tank);
            if (found) def = Object.assign({}, found);
          }
          if (!def) {
            def = {
              hp: 120, damage: 28, fireRate: 1.85, speed: 3.8,
              hullColor: '#4f7ea8', trimColor: '#243a4e', turretColor: '#3d6385', weaponType: 'cannon'
            };
          }
          const rp = {
            id: mem.id,
            name: mem.name || ('Player ' + (idx + 1)),
            isPlayer: false,
            isTeammate: isCoop,
            isRemoteOpponent: isDuel,
            isOpponent: isDuel,
            def,
            hullStyle: (def && (def.hullStyle || (def.def && def.def.hullStyle))) || (mem.tank === 'siege_tank' ? 'siege_tank' : undefined),
            x: sp[0],
            z: sp[1],
            targetX: sp[0],
            targetZ: sp[1],
            vx: 0,
            vz: 0,
            radius: 0.36,
            scale: 1.0,
            bodyAngle: 0,
            turretAngle: 0,
            recoil: 0,
            trackScroll: 0,
            treadTimer: 0,
            hp: def.hp,
            maxHp: def.hp,
            damage: def.damage,
            fireRate: def.fireRate,
            speed: def.speed,
            secondaryDamage: def.secondaryDamage ?? (def.def && def.def.secondaryDamage) ?? 0,
            secondaryFireRate: def.secondaryFireRate ?? (def.def && def.def.secondaryFireRate) ?? 0,
            secondaryFireCooldown: 0,
            barrelToggle: 0,
            activeDetonatorBullet: null,
            detonateHoldLock: false,
            bladeRaised: false,
            ramCooldown: 0,
            flash: 0,
            shieldTimer: 0,
            dead: false,
            downed: false
          };
          this.remotePlayers.set(mem.id, rp);
          if (!this.teammate && isCoop) {
            this.teammate = rp;
          }
          if (isDuel) {
            this.enemies.push(rp);
          }
        });
      } else if (isCoop) {
        const net = this.game.net;
        const mySpawn = net && net.role === 'player2' ? p2Spawn : p1Spawn;
        const teamSpawn = net && net.role === 'player2' ? p1Spawn : p2Spawn;

        this.initPlayer(mySpawn.x, mySpawn.z);

        const teamDef = net && net.remoteTankDef && net.remoteTankDef.stats
          ? net.remoteTankDef.stats
          : {
              hp: 120,
              damage: 28,
              fireRate: 1.85,
              speed: 3.8,
              hullColor: '#4f7ea8',
              trimColor: '#243a4e',
              turretColor: '#3d6385',
              weaponType: 'cannon',
              useCamo: false
            };

        this.teammate = {
          id: 'teammate_1',
          isPlayer: false,
          isTeammate: true,
          def: teamDef,
          name: net && net.role === 'player2' ? 'Player 1' : 'Player 2',
          x: teamSpawn.x,
          z: teamSpawn.z,
          targetX: teamSpawn.x,
          targetZ: teamSpawn.z,
          vx: 0,
          vz: 0,
          radius: 0.36,
          scale: 1.0,
          bodyAngle: 0,
          turretAngle: 0,
          recoil: 0,
          trackScroll: 0,
          treadTimer: 0,
          hp: teamDef.hp,
          maxHp: teamDef.hp,
          damage: teamDef.damage,
          fireRate: teamDef.fireRate,
          speed: teamDef.speed,
          secondaryDamage: teamDef.secondaryDamage ?? (teamDef.def && teamDef.def.secondaryDamage) ?? 0,
          secondaryFireRate: teamDef.secondaryFireRate ?? (teamDef.def && teamDef.def.secondaryFireRate) ?? 0,
          secondaryFireCooldown: 0,
          barrelToggle: 0,
          activeDetonatorBullet: null,
          detonateHoldLock: false,
          bladeRaised: false,
          ramCooldown: 0,
          flash: 0,
          shieldTimer: 0,
          dead: false,
          downed: false
        };
        this.remotePlayers.set('teammate_1', this.teammate);
      } else if (isDuel) {
        const net = this.game.net;
        const mySpawn = net && net.role === 'player2' ? p2Spawn : p1Spawn;
        const oppSpawn = net && net.role === 'player2' ? p1Spawn : p2Spawn;

        this.initPlayer(mySpawn.x, mySpawn.z);

        // Spawn opponent's remote tank
        const oppDef = net && net.remoteTankDef && net.remoteTankDef.stats
          ? net.remoteTankDef.stats
          : {
              hp: 120,
              damage: 28,
              fireRate: 1.85,
              speed: 3.8,
              hullColor: '#bf3b30',
              trimColor: '#781f18',
              turretColor: '#db4f42',
              weaponType: 'cannon',
              useCamo: false
            };

        const oppTank = {
          id: 'opponent_1',
          isPlayer: false,
          isRemoteOpponent: true,
          isOpponent: true,
          def: oppDef,
          name: 'Player 2',
          x: oppSpawn.x,
          z: oppSpawn.z,
          targetX: oppSpawn.x,
          targetZ: oppSpawn.z,
          vx: 0,
          vz: 0,
          radius: 0.36,
          scale: 1.0,
          bodyAngle: net && net.role === 'player2' ? 0 : Math.PI,
          turretAngle: net && net.role === 'player2' ? 0 : Math.PI,
          recoil: 0,
          trackScroll: 0,
          treadTimer: 0,
          hp: oppDef.hp,
          maxHp: oppDef.hp,
          damage: oppDef.damage,
          fireRate: oppDef.fireRate,
          speed: oppDef.speed,
          secondaryDamage: oppDef.secondaryDamage ?? (oppDef.def && oppDef.def.secondaryDamage) ?? 0,
          secondaryFireRate: oppDef.secondaryFireRate ?? (oppDef.def && oppDef.def.secondaryFireRate) ?? 0,
          secondaryFireCooldown: 0,
          barrelToggle: 0,
          activeDetonatorBullet: null,
          detonateHoldLock: false,
          bladeRaised: false,
          ramCooldown: 0,
          flash: 0,
          shieldTimer: 0,
          dead: false
        };

        this.enemies.push(oppTank);
        this.remotePlayers.set('opponent_1', oppTank);
        if (net) net.opponentTank = oppTank;
      } else {
        this.initPlayer(playerSpawn.x, playerSpawn.z);
      }

      if (this.isStealthMission && mapDef && Array.isArray(mapDef.stealthSpawns)) {
        for (const sp of mapDef.stealthSpawns) {
          const se = this.spawnEnemy(sp.code, sp.x, sp.z, this.enemyScaleMult || 1.0);
          if (se) {
            se.stealthBehavior = sp.behavior || 'hold';
            se.watchAngle = sp.watchAngle !== undefined ? sp.watchAngle : Math.PI;
            se.sweepAmp = sp.sweepAmp !== undefined ? sp.sweepAmp : 0.22;
            se.postX = sp.x;
            se.postZ = sp.z;
            se.bodyAngle = se.watchAngle;
            se.turretAngle = se.watchAngle;
            se.patrolRoute = Array.isArray(sp.patrolRoute) ? sp.patrolRoute : null;
            se.patrolIdx = 0;
            se.stealthAlerted = false;
            se.stealthAlertTimer = 0;
            se.stealthLastHp = se.hp;
          }
        }
      }

      if (this.isGeneratorSiege && mapDef) {
        if (mapDef.playerGenerator) {
          const pg = mapDef.playerGenerator;
          this.playerGenerator = {
            x: pg.x,
            z: pg.z,
            hp: pg.hp || 1500,
            maxHp: pg.hp || 1500,
            radius: pg.radius || 2.2,
            team: 'player',
            name: 'Home Generator'
          };
        }
        if (Array.isArray(mapDef.enemyGenerators)) {
          this.generators = mapDef.enemyGenerators.map((g, idx) => ({
            id: g.id || `gen_${idx}`,
            name: g.name || `Generator ${idx + 1}`,
            x: g.x,
            z: g.z,
            radius: g.radius || 2.8,
            owner: 'enemy',
            captureProgress: 0,
            wavePool: Array.isArray(g.wavePool) ? [...g.wavePool] : ['1', '2', '3']
          }));
        }
        const startAllies = mapDef.startingAllies || 1;
        const startPool = ['tiger_assault', 'speed'];
        for (let i = 0; i < startAllies; i++) {
          const baseX = (this.playerGenerator ? this.playerGenerator.x + 2.2 : playerSpawn.x + 1.5);
          const baseZ = (this.playerGenerator ? this.playerGenerator.z : playerSpawn.z) + (i - (startAllies - 1) * 0.5) * 2.2;
          this.spawnTerritoryUnit(startPool[i % startPool.length], baseX, baseZ, 'player');
        }
      }

      if (this.isTerritory) {
        let rawStrongpoints = null;
        if (mapDef && Array.isArray(mapDef.strongpoints) && mapDef.strongpoints.length > 0) {
          rawStrongpoints = mapDef.strongpoints;
        } else if (window.BTW && window.BTW.Data && window.BTW.Data.TERRITORY_WAR_MAP_DEF && Array.isArray(window.BTW.Data.TERRITORY_WAR_MAP_DEF.strongpoints)) {
          rawStrongpoints = window.BTW.Data.TERRITORY_WAR_MAP_DEF.strongpoints;
        } else {
          rawStrongpoints = [
            { id: 'tiger_redoubt', name: 'Tiger Redoubt', x: 58.5, z: 24.5, radius: 6.5, owner: 'player', capturePct: 100, progress: 100, defenses: [{ type: 'pillbox', ox: 0, oz: -4.0 }, { type: 'fortress_artillery', ox: -4.0, oz: 0 }] },
            { id: 'dragon_bastion', name: 'Dragon Bastion', x: 58.5, z: 96.5, radius: 6.5, owner: 'player', capturePct: 100, progress: 100, defenses: [{ type: 'pillbox', ox: 0, oz: 4.0 }, { type: 'fortress_artillery', ox: -4.0, oz: 0 }] },
            { id: 'riverhead_west', name: 'Riverhead Bastion', x: 95.5, z: 60.0, radius: 7.0, owner: 'neutral', capturePct: 0, progress: 0, defenses: [{ type: 'pillbox', ox: 0, oz: -4.5 }, { type: 'pillbox', ox: 0, oz: 4.5 }, { type: 'fortress_artillery', ox: -4.0, oz: 0 }] },
            { id: 'north_ridge', name: 'North Ridge Fort', x: 124.5, z: 20.0, radius: 6.5, owner: 'neutral', capturePct: 0, progress: 0, defenses: [{ type: 'pillbox', ox: -4.0, oz: 0 }, { type: 'pillbox', ox: 4.0, oz: 0 }, { type: 'fortress_artillery', ox: 0, oz: -3.5 }] },
            { id: 'central_citadel', name: 'Central Great Citadel', x: 124.5, z: 60.0, radius: 9.0, owner: 'neutral', capturePct: 0, progress: 0, defenses: [{ type: 'pillbox', ox: -5.5, oz: -5.0 }, { type: 'pillbox', ox: 5.5, oz: -5.0 }, { type: 'pillbox', ox: -5.5, oz: 5.0 }, { type: 'pillbox', ox: 5.5, oz: 5.0 }, { type: 'fortress_artillery', ox: 0, oz: -6.0 }, { type: 'fortress_artillery', ox: 0, oz: 6.0 }] },
            { id: 'sunken_marsh', name: 'Sunken Marsh Fort', x: 124.5, z: 100.0, radius: 6.5, owner: 'neutral', capturePct: 0, progress: 0, defenses: [{ type: 'pillbox', ox: -4.0, oz: 0 }, { type: 'pillbox', ox: 4.0, oz: 0 }, { type: 'fortress_artillery', ox: 0, oz: 3.5 }] },
            { id: 'iron_bridge', name: 'Iron Bridge Redoubt', x: 154.5, z: 60.0, radius: 7.0, owner: 'neutral', capturePct: 0, progress: 0, defenses: [{ type: 'pillbox', ox: 0, oz: -4.5 }, { type: 'pillbox', ox: 0, oz: 4.5 }, { type: 'fortress_artillery', ox: 4.0, oz: 0 }] },
            { id: 'falcon_gate', name: 'Falcon Gate Fort', x: 191.5, z: 24.5, radius: 6.5, owner: 'enemy', capturePct: -100, progress: -100, defenses: [{ type: 'pillbox', ox: 0, oz: -4.0 }, { type: 'fortress_artillery', ox: 4.0, oz: 0 }] },
            { id: 'viper_redoubt', name: 'Viper Redoubt', x: 191.5, z: 96.5, radius: 6.5, owner: 'enemy', capturePct: -100, progress: -100, defenses: [{ type: 'pillbox', ox: 0, oz: 4.0 }, { type: 'fortress_artillery', ox: 4.0, oz: 0 }] }
          ];
        }
        const twCfgInit = this.territorySetupConfig || {};
        const twCoreHp = Math.max(1000, twCfgInit.coreHp || 8000);
        const twSpawnRate = Math.max(0.25, twCfgInit.spawnRate || 1.0);
        const twOutpostsMode = twCfgInit.outposts || 'balanced';
        this.strongpoints = [];
        this.initTerritoryHexGrid(twOutpostsMode);

        const mapS = (this.cols || 250) / 250.0;
        const alliedCoreCfg = (mapDef && mapDef.cores && mapDef.cores.allied) || {};
        const enemyCoreCfg = (mapDef && mapDef.cores && mapDef.cores.enemy) || {};
        this.alliedCore = {
          x: alliedCoreCfg.x !== undefined ? alliedCoreCfg.x : 16.5 * mapS,
          z: alliedCoreCfg.z !== undefined ? alliedCoreCfg.z : (this.rows * 0.5) + 0.5,
          hp: twCoreHp, maxHp: twCoreHp, radius: 2.8, team: 'player', name: 'Allied Citadel'
        };
        this.enemyCore = {
          x: enemyCoreCfg.x !== undefined ? enemyCoreCfg.x : (this.cols - 16.5 * mapS),
          z: enemyCoreCfg.z !== undefined ? enemyCoreCfg.z : (this.rows * 0.5) + 0.5,
          hp: twCoreHp, maxHp: twCoreHp, radius: 2.8, team: 'enemy', name: 'Enemy Citadel'
        };
        this.territoryWaveTimer = 3.0 / twSpawnRate;
        this.territoryWaveCount = 0;

        if (this.player) {
          if (this.isSpectator) {
            this.player.dead = true;
            this.player.hp = 0;
            this.player.x = -100;
            this.player.z = -100;
            this.playerRespawnTimer = 0;
          } else {
            const pTeam = (this.territorySide === 'red') ? 'enemy' : 'player';
            this.player.team = pTeam;
            const ownedFactories = (this.territoryHexes || []).filter((h) => h.isIndustrial && h.owner === pTeam);
            const startFac = ownedFactories.length > 0 ? ownedFactories[0] : null;
            if (startFac) {
              this.player.x = startFac.x;
              this.player.z = startFac.z;
            } else if (pTeam === 'enemy') {
              this.player.x = 225.5;
              this.player.z = 60.5;
            }
            if (pTeam === 'enemy') {
              this.player.bodyAngle = Math.PI;
              this.player.turretAngle = Math.PI;
            }
            this.playerSpawnX = this.player.x;
            this.playerSpawnZ = this.player.z;
          }
        }

        // Spawn Citadel Fortress Defenses
        const alliedCoreDefs = (mapDef && mapDef.cores && mapDef.cores.allied && mapDef.cores.allied.defenses) || [
          { type: 'pillbox', ox: 12.0, oz: -8.0 },
          { type: 'pillbox', ox: 12.0, oz: 8.0 },
          { type: 'fortress_artillery', ox: -4.0, oz: 0 }
        ];
        let defIdx = 0;
        for (const cd of alliedCoreDefs) {
          const dx = cd.x !== undefined ? cd.x : (this.alliedCore.x + cd.ox);
          const dz = cd.z !== undefined ? cd.z : (this.alliedCore.z + cd.oz);
          this.spawnStaticDefense(cd.type, dx, dz, 'player', 'allied_core', `def_allied_core_${defIdx++}`);
        }

        const enemyCoreDefs = (mapDef && mapDef.cores && mapDef.cores.enemy && mapDef.cores.enemy.defenses) || [
          { type: 'pillbox', ox: -12.0, oz: -8.0 },
          { type: 'pillbox', ox: -12.0, oz: 8.0 },
          { type: 'fortress_artillery', ox: 4.0, oz: 0 }
        ];
        defIdx = 0;
        for (const cd of enemyCoreDefs) {
          const dx = cd.x !== undefined ? cd.x : (this.enemyCore.x + cd.ox);
          const dz = cd.z !== undefined ? cd.z : (this.enemyCore.z + cd.oz);
          this.spawnStaticDefense(cd.type, dx, dz, 'enemy', 'enemy_core', `def_enemy_core_${defIdx++}`);
        }

        // Spawn Initial Defenses & Destructible Brick Wall Perimeter for Outposts owned at match start
        for (const sp of this.strongpoints) {
          if (sp.owner === 'player' || sp.owner === 'enemy') {
            let spDefIdx = 0;
            for (const d of (sp.defenses || [])) {
              this.spawnStaticDefense(d.type, sp.x + d.ox, sp.z + d.oz, sp.owner, sp.id, `def_${sp.id}_${spDefIdx++}`);
            }
            this.spawnFortressBrickWalls(sp, sp.owner);
          }
        }

        // Spawn Backline Heavy Siege Artillery Batteries (4 per side along backline)
        const backlineArt = (mapDef && mapDef.backlineArtillery) || {
          allied: [
            { type: 'heavy_siege_battery', x: 14.5, z: 20.0, name: 'Allied North Battery', sector: 'north' },
            { type: 'heavy_siege_battery', x: 14.5, z: 46.0, name: 'Allied Mid-North Battery', sector: 'center' },
            { type: 'heavy_siege_battery', x: 14.5, z: 74.0, name: 'Allied Mid-South Battery', sector: 'center' },
            { type: 'heavy_siege_battery', x: 14.5, z: 100.0, name: 'Allied South Battery', sector: 'south' }
          ],
          enemy: [
            { type: 'heavy_siege_battery', x: 235.5, z: 20.0, name: 'Enemy North Battery', sector: 'north' },
            { type: 'heavy_siege_battery', x: 235.5, z: 46.0, name: 'Enemy Mid-North Battery', sector: 'center' },
            { type: 'heavy_siege_battery', x: 235.5, z: 74.0, name: 'Enemy Mid-South Battery', sector: 'center' },
            { type: 'heavy_siege_battery', x: 235.5, z: 100.0, name: 'Enemy South Battery', sector: 'south' }
          ]
        };

        if (backlineArt.allied) {
          let bIdx = 0;
          for (const b of backlineArt.allied) {
            const u = this.spawnStaticDefense(b.type, b.x, b.z, 'player', 'allied_backline', `def_backline_allied_${bIdx++}`);
            if (u) {
              u.sector = b.sector || 'center';
              u.batteryName = b.name;
            }
          }
        }
        if (backlineArt.enemy) {
          let bIdx = 0;
          for (const b of backlineArt.enemy) {
            const u = this.spawnStaticDefense(b.type, b.x, b.z, 'enemy', 'enemy_backline', `def_backline_enemy_${bIdx++}`);
            if (u) {
              u.sector = b.sector || 'center';
              u.batteryName = b.name;
            }
          }
        }

        // Spawn initial vanguard squads dispersed across North, Center, and South sectors!
        // Allied North Vanguard
        const aN1 = this.spawnTerritoryUnit('tiger_assault', 28.5 * mapS, 25.5 * mapS, 'player'); if (aN1) aN1.frontlineSector = 'north';
        const aN2 = this.spawnTerritoryUnit('speed', 25.5 * mapS, 28.5 * mapS, 'player'); if (aN2) aN2.frontlineSector = 'north';
        const aN3 = this.spawnTerritoryUnit('bunker_builder', 26.5 * mapS, 23.5 * mapS, 'player'); if (aN3) aN3.frontlineSector = 'north';
        // Allied Center Vanguard
        const aC1 = this.spawnTerritoryUnit('tiger_assault', 25.5 * mapS, 58.5 * mapS, 'player'); if (aC1) aC1.frontlineSector = 'center';
        const aC2 = this.spawnTerritoryUnit('heal', 22.5 * mapS, 60.5 * mapS, 'player'); if (aC2) aC2.frontlineSector = 'center';
        const aC3 = this.spawnTerritoryUnit('net', 24.5 * mapS, 63.5 * mapS, 'player'); if (aC3) aC3.frontlineSector = 'center';
        const aC4 = this.spawnTerritoryUnit('bunker_builder', 26.5 * mapS, 55.5 * mapS, 'player'); if (aC4) aC4.frontlineSector = 'center';
        // Allied South Vanguard
        const aS1 = this.spawnTerritoryUnit('tiger_assault', 28.5 * mapS, 95.5 * mapS, 'player'); if (aS1) aS1.frontlineSector = 'south';
        const aS2 = this.spawnTerritoryUnit('heal', 25.5 * mapS, 92.5 * mapS, 'player'); if (aS2) aS2.frontlineSector = 'south';
        const aS3 = this.spawnTerritoryUnit('wall_builder', 27.5 * mapS, 90.5 * mapS, 'player'); if (aS3) aS3.frontlineSector = 'south';

        // Enemy North Vanguard
        const eN1 = this.spawnTerritoryUnit('tiger_assault', 221.5 * mapS, 25.5 * mapS, 'enemy'); if (eN1) eN1.frontlineSector = 'north';
        const eN2 = this.spawnTerritoryUnit('speed', 224.5 * mapS, 28.5 * mapS, 'enemy'); if (eN2) eN2.frontlineSector = 'north';
        const eN3 = this.spawnTerritoryUnit('bunker_builder', 223.5 * mapS, 23.5 * mapS, 'enemy'); if (eN3) eN3.frontlineSector = 'north';
        // Enemy Center Vanguard
        const eC1 = this.spawnTerritoryUnit('tiger_assault', 224.5 * mapS, 58.5 * mapS, 'enemy'); if (eC1) eC1.frontlineSector = 'center';
        const eC2 = this.spawnTerritoryUnit('heal', 227.5 * mapS, 60.5 * mapS, 'enemy'); if (eC2) eC2.frontlineSector = 'center';
        const eC3 = this.spawnTerritoryUnit('net', 225.5 * mapS, 63.5 * mapS, 'enemy'); if (eC3) eC3.frontlineSector = 'center';
        const eC4 = this.spawnTerritoryUnit('bunker_builder', 223.5 * mapS, 55.5 * mapS, 'enemy'); if (eC4) eC4.frontlineSector = 'center';
        // Enemy South Vanguard
        const eS1 = this.spawnTerritoryUnit('tiger_assault', 221.5 * mapS, 95.5 * mapS, 'enemy'); if (eS1) eS1.frontlineSector = 'south';
        const eS2 = this.spawnTerritoryUnit('heal', 224.5 * mapS, 92.5 * mapS, 'enemy'); if (eS2) eS2.frontlineSector = 'south';
        const eS3 = this.spawnTerritoryUnit('wall_builder', 222.5 * mapS, 90.5 * mapS, 'enemy'); if (eS3) eS3.frontlineSector = 'south';

        // Pre-seed midfield stalemate fortifications
        const twInitCounts = (twCfgInit && twCfgInit.unitCounts) || { t34: 5, sniper: 5, tiger_assault: 3, titan_heavy: 2, bunker_builder: 3, wall_builder: 2, heal: 2, speed: 1, net: 1 };
        if ((twInitCounts.sniper || 0) > 0) {
          const aSnipN = this.spawnTerritoryUnit('sniper', 24.5 * mapS, 24.5 * mapS, 'player'); if (aSnipN) aSnipN.frontlineSector = 'north';
          const eSnipN = this.spawnTerritoryUnit('sniper', 225.5 * mapS, 24.5 * mapS, 'enemy'); if (eSnipN) eSnipN.frontlineSector = 'north';
        }
        const laneZCenters = [
          { sector: 'north', z: Math.round(26 * mapS) },
          { sector: 'center', z: Math.round(60 * mapS) },
          { sector: 'south', z: Math.round(94 * mapS) }
        ];
        const midBlueSlitX = Math.round(116 * mapS);
        const midBlueWallX = Math.round(114 * mapS);
        const midRedSlitX = Math.round(134 * mapS);
        const midRedWallX = Math.round(136 * mapS);
        const wallOffZ = Math.max(3, Math.round(5 * mapS));
        for (const lc of laneZCenters) {
          this.buildTerritoryCoverAt(midBlueSlitX, lc.z, 'player', 'pillbox_slit', true);
          this.buildTerritoryCoverAt(midBlueWallX, lc.z - wallOffZ, 'player', 'peek_wall', true);
          this.buildTerritoryCoverAt(midBlueWallX, lc.z + wallOffZ, 'player', 'peek_wall', true);
          this.buildTerritoryCoverAt(midRedSlitX, lc.z, 'enemy', 'pillbox_slit', true);
          this.buildTerritoryCoverAt(midRedWallX, lc.z - wallOffZ, 'enemy', 'peek_wall', true);
          this.buildTerritoryCoverAt(midRedWallX, lc.z + wallOffZ, 'enemy', 'peek_wall', true);
        }
      }

      this.computeBFS();
    }

    findSafeAllySpawnNearPlayer() {
      const px = this.player ? this.player.x : (this.playerSpawnX || this.cols * 0.5);
      const pz = this.player ? this.player.z : (this.playerSpawnZ || this.rows * 0.5);
      const radii = [1.8, 2.5, 3.2, 4.0, 1.2];
      const baseAngle = ((this.nextDraftAllyId || 0) * 2.15) + Math.random() * 0.5;
      for (const rad of radii) {
        for (let step = 0; step < 12; step++) {
          const ang = baseAngle + (step / 12) * Math.PI * 2;
          const cx = px + Math.cos(ang) * rad;
          const cz = pz + Math.sin(ang) * rad;
          const tc = Math.floor(cx);
          const tr = Math.floor(cz);
          if (tc < 1 || tc >= this.cols - 1 || tr < 1 || tr >= this.rows - 1) continue;
          const tile = this.getTile(tc, tr);
          if (this.isSolidForTank(tile.type)) continue;
          // Ensure tank bounding clearance on surrounding corners
          let blocked = false;
          for (const [ox, oz] of [[0.35, 0.35], [-0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]]) {
            if (this.isSolidForTank(this.getTile(Math.floor(cx + ox), Math.floor(cz + oz)).type)) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;
          let overlaps = false;
          const others = [this.player, ...(this.allies || []), ...(this.enemies || [])].filter(Boolean);
          for (const t of others) {
            if (!t.dead && Math.hypot(t.x - cx, t.z - cz) < 0.95) {
              overlaps = true;
              break;
            }
          }
          if (!overlaps) return { x: cx, z: cz };
        }
      }
      return { x: px, z: pz };
    }

    applyDraftAllyRoundDecay() {
      if (!this.isSurvivalDraft || !Array.isArray(this.allies) || this.allies.length === 0) return;
      const living = this.allies.filter((a) => a && !a.dead);
      if (living.length === 0) return;
      const bracket = Math.max(0, Math.floor((living.length - 1) / 10));
      const decayPct = Math.min(0.25, 0.01 * Math.pow(2, bracket));
      const pctLabel = Math.round(decayPct * 100);
      for (const a of living) {
        if (!a.originalMaxHp) a.originalMaxHp = a.maxHp || 100;
        const loss = Math.max(1, Math.round(a.originalMaxHp * decayPct));
        a.maxHp = Math.max(0, (a.maxHp || 0) - loss);
        a.hp = Math.min(a.hp || 0, a.maxHp);
        if (a.maxHp <= 0) {
          a.maxHp = 0;
          a.hp = 0;
          a.dead = true;
          this.addTextPopup(a.x, a.z, 'RETIRED!', '#f87171');
        } else {
          this.addTextPopup(a.x, a.z, `-${pctLabel}% MAX HP`, '#fbbf24');
        }
      }
    }

    spawnDraftAlly(draftDef) {
      if (!draftDef) return null;
      if (!this.allies) this.allies = [];
      const spawnPos = this.findSafeAllySpawnNearPlayer();
      const slotNum = ++this.nextDraftAllyId;
      const ally = {
        id: `draft_ally_${slotNum}_${draftDef.templateId || 'unit'}`,
        isAlly: true,
        isDraftAlly: true,
        draftSlotSeed: slotNum,
        team: 'player',
        role: draftDef.role || 'battle',
        def: draftDef,
        name: draftDef.name,
        hullStyle: draftDef.hullStyle,
        x: spawnPos.x,
        z: spawnPos.z,
        vx: 0,
        vz: 0,
        radius: 0.36,
        scale: 1.0,
        bodyAngle: this.player ? this.player.bodyAngle : 0,
        turretAngle: this.player ? this.player.turretAngle : 0,
        recoil: 0,
        trackScroll: 0,
        treadTimer: 0,
        hp: draftDef.hp,
        maxHp: draftDef.maxHp || draftDef.hp,
        originalMaxHp: draftDef.maxHp || draftDef.hp,
        damage: draftDef.damage || 0,
        secondaryDamage: draftDef.secondaryDamage || 0,
        secondaryFireRate: draftDef.secondaryFireRate || 0,
        secondaryFireCooldown: 0,
        healAmount: draftDef.healAmount || 0,
        buffDuration: draftDef.buffDuration || 0,
        slowDuration: draftDef.slowDuration || 0,
        fireRate: draftDef.fireRate || 1.2,
        baseSpeed: draftDef.speed || 3.2,
        speed: draftDef.speed || 3.2,
        range: draftDef.range || 13.0,
        bounces: draftDef.bounces || 0,
        fireCooldown: 0.3,
        barrelToggle: 0,
        volleyCount: 0,
        activeDetonatorBullet: null,
        flash: 0,
        shieldTimer: 2.2,
        speedBoostTimer: 0,
        netStuckTimer: 0,
        netSlowTimer: 0,
        stuckTimer: 0,
        lastMoveX: spawnPos.x,
        lastMoveZ: spawnPos.z,
        dead: false
      };
      this.allies.push(ally);
      this.addParticles(spawnPos.x, 0.45, spawnPos.z, 18, '#33f0ff', 5.0, 0.18, 9, 0.9);
      this.addTextPopup(spawnPos.x, spawnPos.z, `+${(draftDef.name || 'ALLY').toUpperCase()}`, '#33f0ff');
      if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.spawnWave === 'function') {
        window.BTW.Audio.spawnWave();
      }
      return ally;
    }

    initPlayer(x, z) {
      this.playerSpawnX = x;
      this.playerSpawnZ = z;
      const stats = this.game.getSelectedTankComputedStats();
      this.player = {
        id: (this.game.net && this.game.net.myId) || 'player',
        isPlayer: true,
        spawnTokens: 0,
        def: stats.def,
        equippedParts: stats.parts,
        specialUpgradeId: stats.specialUpgradeActive || null,
        x,
        z,
        vx: 0,
        vz: 0,
        radius: 0.36,
        bodyAngle: 0,
        turretAngle: 0,
        recoil: 0,
        trackScroll: 0,
        treadTimer: 0,
        hp: stats.hp,
        maxHp: stats.hp,
        damage: stats.damage,
        fireRate: stats.fireRate,
        baseSpeed: stats.speed || (stats.def && stats.def.speed) || 3.8,
        speed: (stats.speed || (stats.def && stats.def.speed) || 3.8) * (stats.def && stats.def.weaponType === 'bulldozer_blade' ? 0.9 : 1.0),
        critChance: stats.critChance || 0,
        critDamage: stats.critDamage || 1.0,
        damageReduction: stats.damageReduction || 0,
        reflectionChance: stats.reflectionChance || 0,
        turnRateMult: stats.turnRateMult || 1.0,
        bulletSpeedMult: stats.bulletSpeedMult || 1.0,
        aiBounceBonus: (stats.aiVariantMeta && stats.aiVariantMeta.bounceAdd) || 0,
        aiSplashRadius: (stats.aiVariantMeta && stats.aiVariantMeta.splashAdd) || 0,
        hasRegenCore: !!(stats.aiVariantMeta && stats.aiVariantMeta.repairCore),
        repairCore: !!(stats.aiVariantMeta && stats.aiVariantMeta.repairCore),
        effects: new Set(stats.effects || []),
        overage: 0,
        hardenedCharges: (stats.effects && stats.effects.includes('Hardened III')) ? 5 : ((stats.effects && stats.effects.includes('Hardened')) ? 3 : 0),
        hardenedMaxCharges: (stats.effects && stats.effects.includes('Hardened III')) ? 5 : ((stats.effects && stats.effects.includes('Hardened')) ? 3 : 0),
        hardenedRechargeTimer: 0,
        regenOutOfCombatTimer: 0,
        regenTickTimer: 0,
        regenTicks: 10,
        makeshiftTimer: 0,
        makeshiftShieldShots: (stats.effects && stats.effects.includes('Makeshift')) ? 4 : 0,
        stimKills: 0,
        stimTimer: 0,
        streakActive: false,
        streakMisses: 0,
        shotsFiredCount: 0,
        randShotsLeft: 0,
        syphonStacks: 0,
        syphonTimer: 0,
        overburnerKills: 0,
        overburnerTimer: 0,
        overburnerTick: 0,
        lightweightTimer: 0,
        sparksTimer: 0,
        effectSpeedMult: 1.0,
        bladeRaised: false,
        ramCooldown: 0,
        secondaryDamage: stats.secondaryDamage || 0,
        secondaryFireRate: stats.secondaryFireRate || 0,
        secondaryFireCooldown: 0,
        fireCooldown: 0,
        barrelToggle: 0,
        volleyCount: 0,
        activeDetonatorBullet: null,
        detonateHoldLock: false,
        flash: 0,
        shieldTimer: 0,
        netStuckTimer: 0,
        netSlowTimer: 0,
        isSieged: false,
        siegeProgress: 0,
        dead: false,
        downed: false
      };
    }

    updateRemotePlayerState(packet) {
      if (!this.remotePlayers) return;
      let rp = this.remotePlayers.get(packet.id);
      if (!rp && this.remotePlayers.size === 1) {
        rp = this.remotePlayers.values().next().value;
      }
      if (rp) {
        if (this.isTerritory && packet.dead !== undefined) {
          const wasDead = !!rp.dead;
          rp.dead = !!packet.dead;
          if (wasDead && !rp.dead && packet.hp > 0) {
            rp.downed = false;
            rp.x = packet.x;
            rp.z = packet.z;
          }
        }
        if (!rp.dead) {
          rp.targetX = packet.x;
        rp.targetZ = packet.z;
        rp.targetBodyAngle = packet.bodyAngle;
        rp.targetTurretAngle = isTankFixedHull(rp) ? packet.bodyAngle : packet.turretAngle;
        if (rp.bodyAngle === undefined) rp.bodyAngle = packet.bodyAngle;
        if (rp.turretAngle === undefined) rp.turretAngle = rp.targetTurretAngle;
        rp.trackScroll = packet.trackScroll;
        rp.recoil = packet.recoil;
        rp.shieldTimer = packet.shieldTimer;
        rp.hp = packet.hp;
        rp.maxHp = packet.maxHp;
        rp.downed = !!packet.downed;
        if (packet.bladeRaised !== undefined) {
          rp.bladeRaised = !!packet.bladeRaised;
        }
        if (packet.isSieged !== undefined) {
          rp.isSieged = !!packet.isSieged;
          if (rp.isSieged && !rp.hullStyle) {
            rp.hullStyle = 'siege_tank';
          }
        }
        if (packet.siegeProgress !== undefined) {
          rp.siegeProgress = packet.siegeProgress;
        }
        if (this.isDuel && rp.hp <= 0) {
          rp.hp = 0;
          rp.dead = true;
          if (this.pendingShots && this.pendingShots.length > 0) {
            this.pendingShots = this.pendingShots.filter((ps) => ps.tank !== rp);
          }
          this.enemies = this.enemies.filter((e) => !e.dead);
        }
        }
      }
    }

    fireRemotePlayerWeapon(packet) {
      if (!this.remotePlayers) return;
      const rp = this.remotePlayers.get(packet.id);
      if (rp && !rp.dead && !rp.downed) {
        if (packet.isSieged !== undefined) {
          rp.isSieged = !!packet.isSieged;
          if (rp.isSieged && !rp.hullStyle) {
            rp.hullStyle = 'siege_tank';
          }
        }
        if (packet.siegeProgress !== undefined) {
          rp.siegeProgress = packet.siegeProgress;
        }
        if (packet.bodyAngle !== undefined) rp.bodyAngle = packet.bodyAngle;
        rp.turretAngle = isTankFixedHull(rp) ? rp.bodyAngle : packet.turretAngle;
        this.fireTankWeapon(rp, packet.targetX, packet.targetZ, {
          slot: packet.slot || 'primary',
          projectileId: packet.projectileId || null,
          destX: packet.destX,
          destZ: packet.destZ,
          isSieged: packet.isSieged
        });
      }
    }

    broadcastUnitFire(tank, targetX, targetZ, opts = {}) {
      if ((this.isCoop || this.isDuel) && this.game && this.game.net) {
        const dest = tank.lastFiredDest || null;
        const pkt = {
          type: 'unit_fire',
          unitId: tank.id,
          team: tank.team || (tank.isAlly ? 'player' : 'enemy'),
          isDefense: !!tank.isDefense,
          defenseType: tank.defenseType || null,
          role: tank.role || null,
          weaponType: (tank.def && tank.def.weaponType) || tank.weaponType || 'cannon',
          x: +tank.x.toFixed(2),
          z: +tank.z.toFixed(2),
          bodyAngle: +(tank.bodyAngle || 0).toFixed(3),
          turretAngle: +(tank.turretAngle || 0).toFixed(3),
          targetX: targetX !== undefined ? +Number(targetX).toFixed(2) : undefined,
          targetZ: targetZ !== undefined ? +Number(targetZ).toFixed(2) : undefined,
          destX: (opts && opts.destX !== undefined) ? +Number(opts.destX).toFixed(2) : (dest ? +Number(dest.x).toFixed(2) : undefined),
          destZ: (opts && opts.destZ !== undefined) ? +Number(opts.destZ).toFixed(2) : (dest ? +Number(dest.z).toFixed(2) : undefined)
        };
        if (this.game.net.isHost) {
          this.game.net.broadcastToGuests(pkt);
        } else if (typeof this.game.net.send === 'function') {
          this.game.net.send(pkt);
        }
      }
    }

    handleRemoteUnitFire(data) {
      if (!data) return;
      if (this.player && data.unitId === this.player.id) return;
      let unit = (this.allies && this.allies.find(a => a.id === data.unitId)) ||
                 (this.enemies && this.enemies.find(e => e.id === data.unitId));
      if (!unit && data.isDefense) {
        unit = this.spawnStaticDefense(data.defenseType || 'pillbox', data.x, data.z, data.team || 'enemy', null, data.unitId);
      }
      if (unit) {
        if (data.turretAngle !== undefined) unit.turretAngle = data.turretAngle;
        if (data.bodyAngle !== undefined) unit.bodyAngle = data.bodyAngle;
        unit.x = data.x !== undefined ? data.x : unit.x;
        unit.z = data.z !== undefined ? data.z : unit.z;
        this.fireTankWeapon(unit, data.targetX, data.targetZ, {
          destX: data.destX,
          destZ: data.destZ
        });
      } else {
        const dummy = {
          id: data.unitId || 'remote_unit',
          x: data.x,
          z: data.z,
          turretAngle: data.turretAngle || 0,
          bodyAngle: data.bodyAngle || 0,
          team: data.team || 'enemy',
          isAlly: data.team === 'player',
          damage: 40,
          role: data.role || 'battle',
          def: { weaponType: data.weaponType || 'cannon' }
        };
        this.fireTankWeapon(dummy, data.targetX, data.targetZ, {
          destX: data.destX,
          destZ: data.destZ
        });
      }
    }

    placeRemoteMine(packet) {
      const shooterId = packet && packet.id !== undefined ? packet.id : null;
      const shooterTank = (shooterId && this.remotePlayers) ? (this.remotePlayers.get(shooterId) || null) : null;
      this.mines.push({
        x: packet.x,
        z: packet.z,
        owner: this.isCoop ? 'player' : 'enemy',
        shooterId,
        shooterTank,
        armTimer: 0.35,
        blink: 0,
        radius: 1.85,
        damage: 115
      });
      window.BTW.Audio.minePlace();
    }

    revivePlayer(targetId) {
      let t = (this.player && this.player.id === targetId)
        ? this.player
        : (this.remotePlayers ? this.remotePlayers.get(targetId) : null);
      if (t) {
        t.downed = false;
        t.hp = Math.round(t.maxHp * 0.5);
        t.shieldTimer = 3.0;
        this.addParticles(t.x, 0.45, t.z, 22, '#4cd964', 5.2, 0.22, 8, 0.95);
        this.addTextPopup(t.x, t.z, 'REVIVED!', '#4cd964');
        window.BTW.Audio.powerup();
      }
    }

    removeTeammate(id) {
      if (this.remotePlayers && this.remotePlayers.has(id)) {
        const rp = this.remotePlayers.get(id);
        if (rp) {
          rp.dead = true;
          if (this.pendingShots && this.pendingShots.length > 0) {
            this.pendingShots = this.pendingShots.filter((ps) => ps.tank !== rp);
          }
          if (this.teammate === rp) {
            this.teammate = null;
          }
        }
        this.remotePlayers.delete(id);
      }
    }

    snapEnemyBreakpointHP(rawHp, isBoss) {
      if (isBoss) return Math.round(rawHp);
      const bands = [30, 58, 86, 114, 142, 170, 212, 260, 315, 380, 450, 530, 620];
      let best = rawHp;
      let bestDiff = Infinity;
      for (const b of bands) {
        const diff = Math.abs(rawHp - b);
        if (diff <= rawHp * 0.16 && diff < bestDiff) {
          best = b;
          bestDiff = diff;
        }
      }
      return Math.round(best);
    }

    snapEnemyBreakpointDamage(rawDmg) {
      const bands = [8, 10, 12, 16, 21, 26, 31, 36, 41, 49];
      let best = rawDmg;
      let bestDiff = Infinity;
      for (const b of bands) {
        const diff = Math.abs(rawDmg - b);
        if (diff <= rawDmg * 0.14 && diff < bestDiff) {
          best = b;
          bestDiff = diff;
        }
      }
      return Math.round(best);
    }

    applyEnemyUpgradeVariant(e, scaleMult) {
      if (e.isStationary || (scaleMult < 0.76 && (e.aiTier || 0) < 0.10)) return;
      const isStdHull = !e.def || !e.def.hullStyle || e.def.hullStyle === 'standard';
      const seed = (typeof e.id === 'number' ? e.id : 1) + (e.code ? e.code.charCodeAt(0) : 0);

      // Pick primary role-appropriate hardware upgrade (no useless pierce/phase)
      const primaryPool = e.isBoss
        ? ['chobham', 'deflector', 'regen_core']
        : ['chobham', 'deflector', 'overbore', 'rotary', 'siege_bore', 'recon_optics', 'turbo_drive', 'regen_core'];
      const chosen = [primaryPool[seed % primaryPool.length]];

      // Tier 2 (late worlds 20+): mount a second complementary upgrade
      if (scaleMult >= 1.60 && !e.isBoss) {
        const secPool = ['chobham', 'turbo_drive', 'regen_core', 'recon_optics'];
        const sec = secPool[(seed + 3) % secPool.length];
        if (!chosen.includes(sec)) chosen.push(sec);
      }

      e.upgradeTags = chosen;
      for (const tag of chosen) {
        if (tag === 'chobham') {
          const dr = e.isBoss ? 0.08 : (scaleMult >= 1.4 ? 0.16 : 0.12);
          e.damageReduction = Math.max(e.damageReduction || 0, dr);
          if (isStdHull) {
            if (!e.turretPart) e.turretPart = 'turret_titan';
            if (!e.enginePart) e.enginePart = 'engine_armored';
          }
        } else if (tag === 'deflector') {
          e.reflectionChance = Math.max(e.reflectionChance || 0, e.isBoss ? 0.08 : 0.12);
          e.enemyBounceBonus = Math.max(e.enemyBounceBonus || 0, 1);
          if (isStdHull && !e.turretPart) e.turretPart = 'turret_aegis';
        } else if (tag === 'overbore') {
          e.bulletSpeedMult = Math.max(e.bulletSpeedMult || 1.0, 1.32);
          e.damage = Math.round(e.damage * 1.06);
          e.range = (e.range || 9.0) + 2.0;
          if (isStdHull && !e.gunPart) e.gunPart = 'gun_stalker';
        } else if (tag === 'rotary') {
          e.fireRate = +(e.fireRate * 1.24).toFixed(2);
          e.damage = Math.round(e.damage * 0.88);
          if (isStdHull && !e.gunPart) e.gunPart = 'gun_vulcan';
        } else if (tag === 'siege_bore') {
          e.enemySplashRadius = 1.35;
          e.damage = Math.round(e.damage * 1.08);
          e.fireRate = +(e.fireRate * 0.85).toFixed(2);
          if (isStdHull && !e.gunPart) e.gunPart = 'gun_howitzer';
        } else if (tag === 'recon_optics') {
          e.aiTier = Math.min(1.0, +(e.aiTier + 0.22).toFixed(2));
          e.speed = +(e.speed * 1.10).toFixed(2);
          if (isStdHull && !e.turretPart) e.turretPart = 'turret_recon';
        } else if (tag === 'turbo_drive') {
          e.speed = +(e.speed * 1.20).toFixed(2);
          if (isStdHull && !e.enginePart) e.enginePart = 'engine_turbo';
        } else if (tag === 'regen_core') {
          e.hasRegenCore = true;
          e.repairCore = true;
          e.regenOutOfCombatTimer = 0;
        }
      }
    }

    spawnEnemy(code, x, z, scaleMult = 1.0, explicitId = null) {
      code = ({ O: '10', N: '11', D: '12', F: '13' }[code]) || code;
      const template = window.BTW.Data.ENEMIES[code];
      if (!template) return;
      const scale = template.scale || 1.0;
      this.nextEnemyId = (this.nextEnemyId || 0) + 1;
      const e = {
        id: explicitId !== null ? explicitId : this.nextEnemyId,
        isPlayer: false,
        code,
        def: template,
        name: template.name,
        isBoss: !!template.isBoss,
        isStationary: !!template.isStationary,
        x,
        z,
        vx: 0,
        vz: 0,
        radius: template.isBoss ? 0.56 : 0.37,
        scale,
        bodyAngle: Math.PI,
        turretAngle: Math.PI,
        recoil: 0,
        trackScroll: 0,
        treadTimer: 0,
        hp: Math.round(template.hp * (template.isBoss ? (0.58 + Math.max(0, scaleMult - 0.5) * 0.28) : scaleMult)),
        maxHp: Math.round(template.hp * (template.isBoss ? (0.58 + Math.max(0, scaleMult - 0.5) * 0.28) : scaleMult)),
        damage: Math.round(template.damage * (template.isBoss ? (0.55 + Math.max(0, scaleMult - 0.5) * 0.25) : (0.58 + Math.max(0, scaleMult - 0.5) * 0.34))),
        fireRate: +(template.fireRate * (0.72 + Math.min(0.35, Math.max(0, scaleMult - 0.6) * 0.12))).toFixed(2),
        speed: +(template.speed * (1 + Math.min(0.40, Math.max(0, scaleMult - 1) * 0.07))).toFixed(2),
        aiTier: this.enemyAiTier || 0,
        coins: Math.round((template.coins || 0) * (this.enemyCoinMult || 1.0)),
        range: template.range || 9.0,
        bounces: template.bounces || 0,
        fireCooldown: 0.9 + Math.random() * 0.9,
        barrelToggle: 0,
        flash: 0,
        chargeLaser: 0,
        aiStrafeDir: Math.random() < 0.5 ? 1 : -1,
        aiTimer: Math.random() * 2,
        bossPhaseTimer: 4.0,
        bossAttackMode: 0,
        netStuckTimer: 0,
        netSlowTimer: 0,
        isSieged: false,
        siegeProgress: 0,
        dead: false
      };
      this.applyEnemyUpgradeVariant(e, scaleMult);
      e.hp = this.snapEnemyBreakpointHP(e.hp, e.isBoss);
      e.maxHp = e.hp;
      e.damage = this.snapEnemyBreakpointDamage(e.damage);
      this.enemies.push(e);
      return e;
    }

    spawnTerritoryUnit(codeOrDef, x, z, team = 'player', explicitId = null) {
      let template = null;
      let resolvedUnitKey = null;
      if (typeof codeOrDef === 'string') {
        resolvedUnitKey = codeOrDef;
        if (codeOrDef === 'sniper' && window.BTW && window.BTW.Data && window.BTW.Data.ENEMIES && window.BTW.Data.ENEMIES['9']) {
          template = { ...window.BTW.Data.ENEMIES['9'], role: 'sniper', range: 20.0 };
        } else if (window.BTW && window.BTW.Data && window.BTW.Data.SUPPORT_TANKS && window.BTW.Data.SUPPORT_TANKS[codeOrDef]) {
          template = window.BTW.Data.SUPPORT_TANKS[codeOrDef];
        } else if (codeOrDef === 'heal_tank' && window.BTW && window.BTW.Data && window.BTW.Data.SUPPORT_TANKS) {
          template = window.BTW.Data.SUPPORT_TANKS.heal;
          resolvedUnitKey = 'heal';
        } else if (codeOrDef === 'speed_booster' && window.BTW && window.BTW.Data && window.BTW.Data.SUPPORT_TANKS) {
          template = window.BTW.Data.SUPPORT_TANKS.speed;
          resolvedUnitKey = 'speed';
        } else if (codeOrDef === 'net_launcher' && window.BTW && window.BTW.Data && window.BTW.Data.SUPPORT_TANKS) {
          template = window.BTW.Data.SUPPORT_TANKS.net;
          resolvedUnitKey = 'net';
        } else if (window.BTW && window.BTW.Data && window.BTW.Data.BATTLE_TANKS_POOL) {
          template = window.BTW.Data.BATTLE_TANKS_POOL.find((b) => b.id === codeOrDef);
        }
        if (!template && window.BTW && window.BTW.Data && window.BTW.Data.ENEMIES) {
          template = window.BTW.Data.ENEMIES[codeOrDef];
        }
      } else if (codeOrDef && typeof codeOrDef === 'object') {
        template = codeOrDef;
        if (template.id === 'heal_tank') resolvedUnitKey = 'heal';
        else if (template.id === 'speed_booster') resolvedUnitKey = 'speed';
        else if (template.id === 'net_launcher') resolvedUnitKey = 'net';
        else if (template.type === 'sniper' || template.weaponType === 'sniper_rifle') resolvedUnitKey = 'sniper';
        else resolvedUnitKey = template.id || null;
      }
      if (!template) return null;

      this.nextTerritoryUnitId = (this.nextTerritoryUnitId || 0) + 1;
      const unitId = explicitId !== null ? explicitId : (team === 'player' ? `ally_${this.nextTerritoryUnitId}` : `enemy_tw_${this.nextTerritoryUnitId}`);
      const isAllied = team === 'player';
      const initialAngle = isAllied ? 0 : Math.PI;

      const unit = {
        id: unitId,
        unitKey: resolvedUnitKey,
        team,
        isAlly: isAllied,
        isPlayer: false,
        def: template,
        name: template.name,
        role: template.role || 'battle',
        weaponType: template.weaponType || 'cannon',
        hullStyle: template.hullStyle || 'standard',
        frontlineSector: z < (this.rows || 120) * 0.35 ? 'north' : (z > (this.rows || 120) * 0.65 ? 'south' : 'center'),
        frontlineLateralOffset: (Math.random() - 0.5) * 24.0 * ((this.rows || 120) / 120.0),
        frontlineLaneZ: Math.max(8.0, Math.min((this.rows || 120) - 8.0, 8.0 + ((this.nextTerritoryUnitId * 37) % Math.max(12, Math.floor((this.rows || 120) - 16))))),
        x,
        z,
        vx: 0,
        vz: 0,
        radius: 0.38,
        scale: template.scale || 1.0,
        bodyAngle: initialAngle,
        turretAngle: initialAngle,
        recoil: 0,
        trackScroll: 0,
        treadTimer: 0,
        hp: template.hp || 160,
        maxHp: template.maxHp || template.hp || 160,
        damage: template.damage !== undefined ? template.damage : 32,
        healAmount: template.healAmount || 35,
        fireRate: template.fireRate || 1.25,
        baseSpeed: template.speed || 3.0,
        speed: template.speed || 3.0,
        range: template.range || 12.0,
        fireCooldown: 0.6 + Math.random() * 0.6,
        buildCooldown: 3.0 + Math.random() * 2.5,
        assignedCoverSpot: null,
        flash: 0,
        speedBoostTimer: 0,
        netSlowTimer: 0,
        netStuckTimer: 0,
        aiTimer: Math.random() * 1.5,
        aiStrafeDir: Math.random() < 0.5 ? 1 : -1,
        dead: false
      };

      if (isAllied) {
        this.allies.push(unit);
      } else {
        this.enemies.push(unit);
      }
      return unit;
    }

    spawnStaticDefense(type, x, z, team = 'player', outpostId = null, explicitId = null) {
      const dataDef = (window.BTW && window.BTW.Data && window.BTW.Data.STATIC_DEFENSES && window.BTW.Data.STATIC_DEFENSES[type]) || {
        type: 'turret',
        role: type === 'fortress_artillery' ? 'static_artillery' : 'static_pillbox',
        name: type === 'fortress_artillery' ? 'Heavy Fortress Artillery' : 'Bunker Pillbox',
        weaponType: type === 'fortress_artillery' ? 'fortress_artillery' : 'autocannon',
        isStationary: true,
        hp: type === 'fortress_artillery' ? 480 : 340,
        maxHp: type === 'fortress_artillery' ? 480 : 340,
        damage: type === 'fortress_artillery' ? 85 : 18,
        fireRate: type === 'fortress_artillery' ? 0.35 : 2.2,
        range: type === 'fortress_artillery' ? 34.0 : 15.0
      };

      const isAllied = team === 'player';
      const turretCol = isAllied ? '#2875b8' : '#ba3c3c';
      const trimCol = isAllied ? '#1a4e7a' : '#5c1b1b';
      const hullCol = isAllied ? '#35597d' : '#693232';

      const isSiegeBattery = type === 'heavy_siege_battery' || (dataDef && dataDef.role === 'heavy_siege_artillery');
      const isFortressArt = type === 'fortress_artillery';
      const rad = isSiegeBattery ? 0.95 : (isFortressArt ? 0.72 : 0.58);
      const scl = isSiegeBattery ? 1.55 : (isFortressArt ? 1.25 : 1.05);

      const unit = {
        id: explicitId || `def_${this.nextTerritoryUnitId++}`,
        team,
        isAlly: isAllied,
        isFriend: isAllied,
        isStationary: true,
        isDefense: true,
        outpostId,
        defenseType: type,
        x,
        z,
        vx: 0,
        vz: 0,
        radius: rad,
        scale: scl,
        bodyAngle: isAllied ? 0 : Math.PI,
        turretAngle: isAllied ? 0 : Math.PI,
        hp: dataDef.hp,
        maxHp: dataDef.maxHp,
        damage: dataDef.damage,
        fireRate: dataDef.fireRate || 0.15,
        fireCooldown: isSiegeBattery ? 1.5 : (0.8 + Math.random() * 1.2),
        range: dataDef.range || (isSiegeBattery ? 150.0 : (isFortressArt ? 34.0 : 15.0)),
        splash: dataDef.splash || (isSiegeBattery ? 5.0 : 0),
        flightSpeed: dataDef.flightSpeed || 14.0,
        rechargeDelay: dataDef.rechargeDelay || 1.0,
        activeShell: null,
        rechargeTimer: 0,
        recoil: 0,
        trackScroll: 0,
        flash: 0,
        shieldTimer: 0,
        speedBoostTimer: 0,
        netSlowTimer: 0,
        netStuckTimer: 0,
        dead: false,
        name: dataDef.name,
        role: dataDef.role || (isSiegeBattery ? 'heavy_siege_artillery' : (isFortressArt ? 'static_artillery' : 'static_pillbox')),
        weaponType: dataDef.weaponType || (isSiegeBattery ? 'heavy_siege_mortar' : (isFortressArt ? 'fortress_artillery' : 'autocannon')),
        def: {
          ...dataDef,
          hullColor: hullCol,
          trimColor: trimCol,
          turretColor: turretCol
        }
      };

      if (isAllied) {
        this.allies.push(unit);
      } else {
        this.enemies.push(unit);
      }
      return unit;
    }

    syncFortressDefenses(sp, newTeam) {
      if (!sp) return;
      const isAllied = newTeam === 'player';
      const turretCol = isAllied ? '#2875b8' : '#ba3c3c';
      const trimCol = isAllied ? '#1a4e7a' : '#5c1b1b';
      const hullCol = isAllied ? '#35597d' : '#693232';

      // 1. Convert all existing live defenses linked to this outpost
      const allUnits = [...(this.allies || []), ...(this.enemies || [])];
      const existingDefs = allUnits.filter(u => u && !u.dead && u.isDefense && u.outpostId === sp.id);

      for (const d of existingDefs) {
        if (d.team !== newTeam) {
          d.team = newTeam;
          d.isAlly = isAllied;
          d.isFriend = isAllied;
          d.def.turretColor = turretCol;
          d.def.trimColor = trimCol;
          d.def.hullColor = hullCol;
          d.hp = d.maxHp;
          d.flash = 0.5;

          if (isAllied) {
            this.enemies = this.enemies.filter(e => e !== d);
            if (!this.allies.includes(d)) this.allies.push(d);
          } else {
            this.allies = this.allies.filter(a => a !== d);
            if (!this.enemies.includes(d)) this.enemies.push(d);
          }
        }
      }

      // 2. If any defenses defined for this outpost are dead/missing, re-garrison the fort!
      if (sp.defenses && sp.defenses.length > 0) {
        for (let i = 0; i < sp.defenses.length; i++) {
          const defDef = sp.defenses[i];
          const hasLive = existingDefs.some(ed => {
            const dx = Math.abs(ed.x - (sp.x + defDef.ox));
            const dz = Math.abs(ed.z - (sp.z + defDef.oz));
            return dx < 1.5 && dz < 1.5;
          });
          if (!hasLive) {
            this.spawnStaticDefense(defDef.type, sp.x + defDef.ox, sp.z + defDef.oz, newTeam, sp.id, `def_${sp.id}_${i}`);
          }
        }
      }

      // 3. Re-fortify destructible brick wall perimeter with passable exits
      this.spawnFortressBrickWalls(sp, newTeam);
    }

    spawnFortressBrickWalls(sp, newTeam) {
      if (!sp || !this.grid) return 0;
      const cx = Math.floor(sp.x);
      const cz = Math.floor(sp.z);
      // Determine perimeter wall radius: 6 blocks for 7.0 radius outposts, 8 blocks for 9.5 citadel
      const rDist = Math.max(5, Math.round((sp.radius || 7.0) - 1.0));
      const allUnits = [...(this.allies || []), ...(this.enemies || [])];
      if (this.player) allUnits.push(this.player);

      let spawnedCount = 0;
      for (let dz = -rDist; dz <= rDist; dz++) {
        for (let dx = -rDist; dx <= rDist; dx++) {
          const isEdge = (dx === -rDist || dx === rDist || dz === -rDist || dz === rDist);
          if (!isEdge) continue;

          const c = cx + dx;
          const r = cz + dz;
          if (c < 1 || c >= this.cols - 1 || r < 1 || r >= this.rows - 1) continue;

          // Gate/exit openings:
          // West & East exits: 3-tile wide openings along primary East-West frontline corridor
          // North & South exits: 3-tile wide openings for sector traversal
          const isWestEastExit = (dx === -rDist || dx === rDist) && Math.abs(dz) <= 1;
          const isNorthSouthExit = (dz === -rDist || dz === rDist) && Math.abs(dx) <= 1;

          if (isWestEastExit || isNorthSouthExit) {
            // Keep exit passageways clear and passable for vehicle navigation
            const currentTile = this.grid[r][c];
            if (currentTile && currentTile.type === 'brick') {
              this.grid[r][c] = { type: 'empty', hp: 0, maxHp: 0 };
            }
            continue;
          }

          const tile = this.grid[r][c];
          // Do not overwrite indestructible bedrock, borders, or water
          if (tile.type === 'steel' || tile.type === 'water' || tile.type === 'core') continue;

          // Avoid spawning bricks directly on top of active vehicles or static defenses
          const wx = c + 0.5;
          const wz = r + 0.5;
          const isOccupied = allUnits.some(u => u && !u.dead && Math.abs(u.x - wx) < 0.85 && Math.abs(u.z - wz) < 0.85);
          if (isOccupied) continue;

          // Place destructible brick wall block (standard 45 HP)
          this.grid[r][c] = { type: 'brick', hp: 45, maxHp: 45 };

          // Reset destroyed tile tracking for this cell if it was previously destroyed
          const key = `${c},${r}`;
          if (this.destroyedTilesSet && this.destroyedTilesSet.has(key)) {
            this.destroyedTilesSet.delete(key);
            if (this.destroyedTilesList) {
              this.destroyedTilesList = this.destroyedTilesList.filter(pt => !(pt[0] === c && pt[1] === r));
            }
          }

          // Construction dust / masonry debris particles
          if (Math.random() < 0.35 && typeof this.addParticles === 'function') {
            let debrisColor = '#bd4c37';
            if (this.biome === 'ice') debrisColor = '#66ccff';
            else if (this.biome === 'desert') debrisColor = '#e0a855';
            else if (this.biome === 'volcano') debrisColor = '#ff4411';
            else if (this.biome === 'cyber') debrisColor = '#00ffee';
            this.addParticles(wx, 0.4, wz, 3, debrisColor, 2.2, 0.14, 8);
          }
          spawnedCount++;
        }
      }

      if (typeof this.computeBFS === 'function') {
        this.computeBFS();
      }
      if (this.game) {
        this.game.minimapCache = null; // Refresh minimap terrain cache so newly fortified perimeter displays
      }

      return spawnedCount;
    }

    spawnTerritoryWave() {
      if (!this.isTerritory) return;
      if (this.isCoopGuest()) return;

      this.territoryWaveCount = (this.territoryWaveCount || 0) + 1;
      const twCfg = this.territorySetupConfig || {};
      const twSpawnRate = Math.max(0.25, twCfg.spawnRate || 1.0);
      const defaultUnitCounts = {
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
      const unitCounts = { ...defaultUnitCounts, ...(twCfg.unitCounts || {}) };
      const totalConfiguredPerTeam = Object.values(unitCounts).reduce((sum, v) => sum + Math.max(0, Number(v) || 0), 0);
      const maxMobile = Math.max(4, Math.round(totalConfiguredPerTeam * Math.min(1.75, Math.max(0.85, twSpawnRate))));
      const breakthroughsEnabled = twCfg.breakthroughWaves !== false;

      const battlePool = ((window.BTW && window.BTW.Data && window.BTW.Data.BATTLE_TANKS_POOL) || []).filter((b) => b && b.id !== 'crucio' && b.hullStyle !== 'siege_tank');
      const liveAlliedMobile = this.allies.filter(a => !a.isStationary && !a.dead);
      const liveEnemyMobile = this.enemies.filter(e => !e.isStationary && !e.dead);

      const assignSectorTraits = (u, zPos, sectorHint) => {
        if (!u) return;
        const twRows = this.rows || 120;
        const twPadZ = Math.max(6.0, 12.0 * (twRows / 120.0));
        if (sectorHint) {
          u.frontlineSector = sectorHint;
        } else if (zPos !== undefined) {
          u.frontlineSector = zPos < twRows * 0.35 ? 'north' : (zPos > twRows * 0.65 ? 'south' : 'center');
        } else {
          const r = Math.random();
          u.frontlineSector = r < 0.35 ? 'north' : (r > 0.65 ? 'south' : 'center');
        }
        const band = u.frontlineSector === 'north'
          ? [twPadZ, twRows * 0.34]
          : (u.frontlineSector === 'south' ? [twRows * 0.66, twRows - twPadZ] : [twRows * 0.35, twRows * 0.65]);
        u.frontlineLaneZ = band[0] + Math.random() * (band[1] - band[0]);
        u.frontlineLateralOffset = (Math.random() - 0.5) * 24.0;
      };

      const pickNextUnitKeyForTeam = (liveList, includeBuilders = true) => {
        const counts = {};
        for (const u of liveList) {
          const k = u && u.unitKey;
          if (k) counts[k] = (counts[k] || 0) + 1;
        }
        const candidates = [];
        for (const [k, rawTarget] of Object.entries(unitCounts)) {
          if (!includeBuilders && (k === 'bunker_builder' || k === 'wall_builder')) continue;
          const target = Math.max(0, Number(rawTarget) || 0);
          if (target <= 0) continue;
          const cur = counts[k] || 0;
          const deficit = target - cur;
          if (deficit > 0) {
            candidates.push({ key: k, deficit, ratio: deficit / target });
          }
        }
        if (candidates.length === 0) return null;
        candidates.sort((a, b) => b.ratio - a.ratio || b.deficit - a.deficit);
        const topPool = candidates.slice(0, Math.min(3, candidates.length));
        return topPool[Math.floor(Math.random() * topPool.length)].key;
      };

      const spawnFromFactories = (team, liveList) => {
        const ownedFactories = (this.territoryHexes || []).filter((h) => h.isIndustrial && h.owner === team);
        if (ownedFactories.length === 0) return 0;
        if (!this.spawnCredits) this.spawnCredits = { player: 0, enemy: 0 };
        if (!this.factorySpawnCursor) this.factorySpawnCursor = { player: 0, enemy: 0 };
        const unitCosts = {
          t34: 3.5,
          sniper: 4.0,
          tiger_assault: 5.0,
          titan_heavy: 6.5,
          bunker_builder: 3.5,
          wall_builder: 3.5,
          heal: 3.5,
          speed: 3.5,
          net: 3.5
        };
        let spawned = 0;
        const maxPerBurst = Math.max(3, Math.round(6 * twSpawnRate));
        for (let i = 0; i < maxPerBurst && liveList.length < maxMobile; i++) {
          const nextKey = pickNextUnitKeyForTeam(liveList, true);
          if (!nextKey) break;
          const cost = unitCosts[nextKey] || 4.0;
          if ((this.spawnCredits[team] || 0) < cost) break;
          const fHex = ownedFactories[this.factorySpawnCursor[team] % ownedFactories.length];
          this.factorySpawnCursor[team]++;
          const u = this.spawnTerritoryUnit(nextKey, fHex.x + (Math.random() - 0.5) * 2.2, fHex.z + (Math.random() - 0.5) * 2.2, team);
          if (u) {
            this.spawnCredits[team] -= cost;
            u.originOutpostId = fHex.id;
            u.commanderHexId = fHex.id;
            u.commanderId = (fHex.commander && !fHex.commander.dead) ? fHex.commander.id : null;
            u.commanderColor = fHex.commanderColor || null;
            assignSectorTraits(u, fHex.z, fHex.sector);
            liveList.push(u);
            spawned++;
          }
        }
        return spawned;
      };

      const spawnHexCommandersAndBonus = (team, liveList) => {
        const ownedFactories = (this.territoryHexes || []).filter((h) => h.isIndustrial && h.owner === team);
        for (const fHex of ownedFactories) {
          if (!fHex.commander || fHex.commander.dead || fHex.commander.team !== team) {
            const cmd = this.spawnCommanderForHex(fHex, team);
            if (cmd) {
              assignSectorTraits(cmd, fHex.z, fHex.sector);
              liveList.push(cmd);
            }
          }
          if (fHex.bonusTankDef && liveList.length < maxMobile + 8) {
            const bu = this.spawnTerritoryUnit(fHex.bonusTankDef, fHex.x + (Math.random() - 0.5) * 2.4, fHex.z + (Math.random() - 0.5) * 2.4, team);
            if (bu) {
              bu.originOutpostId = fHex.id;
              bu.commanderHexId = fHex.id;
              bu.commanderId = (fHex.commander && !fHex.commander.dead) ? fHex.commander.id : null;
              bu.commanderColor = fHex.commanderColor || null;
              assignSectorTraits(bu, fHex.z, fHex.sector);
              liveList.push(bu);
            }
          }
        }
      };

      spawnHexCommandersAndBonus('player', liveAlliedMobile);
      spawnHexCommandersAndBonus('enemy', liveEnemyMobile);
      spawnFromFactories('player', liveAlliedMobile);
      spawnFromFactories('enemy', liveEnemyMobile);

      // 6. Periodic Strategic Breakthrough Waves from forward owned Industrial Hexes
      if (breakthroughsEnabled && this.territoryWaveCount % 2 === 0 && battlePool.length > 0) {
        const launchBreakthrough = (team) => {
          const isP = team === 'player';
          const ownedFactories = (this.territoryHexes || []).filter((h) => h.isIndustrial && h.owner === team);
          if (ownedFactories.length === 0) return;
          if ((this.spawnCredits && this.spawnCredits[team] || 0) < 8.0) return;
          this.spawnCredits[team] -= 8.0;
          const anchor = isP
            ? ownedFactories.sort((a, b) => b.x - a.x)[0]
            : ownedFactories.sort((a, b) => a.x - b.x)[0];
          const baseX = anchor.x;
          const baseZ = anchor.z;
          const sector = anchor.sector || 'center';
          for (let i = 0; i < 3; i++) {
            const bDef = battlePool[Math.floor(Math.random() * battlePool.length)];
            if (bDef) {
              const u = this.spawnTerritoryUnit(bDef, baseX, Math.max(10, Math.min(110, baseZ + (i - 1) * 3.0)), team);
              if (u) {
                u.isBreakthrough = true;
                assignSectorTraits(u, baseZ, sector);
              }
            }
          }
          const spdDef = window.BTW && window.BTW.Data && window.BTW.Data.SUPPORT_TANKS && window.BTW.Data.SUPPORT_TANKS.speed;
          if (spdDef) {
            const su = this.spawnTerritoryUnit(spdDef, baseX - (isP ? 2.5 : -2.5), baseZ, team);
            if (su) {
              su.isBreakthrough = true;
              assignSectorTraits(su, baseZ, sector);
            }
          }
        };
        if (liveAlliedMobile.length < maxMobile + 3) launchBreakthrough('player');
        if (liveEnemyMobile.length < maxMobile + 3) launchBreakthrough('enemy');
      }
    }

    findBestPlayerRespawn() {
      const isRedSide = this.player && this.player.team === 'enemy';
      const targetOwner = isRedSide ? 'enemy' : 'player';
      let bestIndHex = null;
      let bestIndX = isRedSide ? 9999 : -1;
      let bestHex = null;
      let bestX = isRedSide ? 9999 : -1;
      if (this.territoryHexes && this.territoryHexes.length > 0) {
        for (const h of this.territoryHexes) {
          if (h.owner !== targetOwner) continue;
          if (h.isIndustrial && (isRedSide ? h.x < bestIndX : h.x > bestIndX)) {
            bestIndX = h.x;
            bestIndHex = h;
          }
          if (h.z >= 25 && h.z <= 95 && (isRedSide ? h.x < bestX : h.x > bestX)) {
            bestX = h.x;
            bestHex = h;
          }
        }
      }
      if (bestIndHex) {
        return { x: bestIndHex.x, z: bestIndHex.z, name: bestIndHex.name || 'Industrial Factory' };
      }
      if (bestHex) {
        return { x: bestHex.x, z: bestHex.z, name: 'Frontline Hex' };
      }
      let bestSP = null;
      bestX = isRedSide ? 9999 : -1;
      if (this.strongpoints) {
        for (const sp of this.strongpoints) {
          if (sp.owner === targetOwner && (isRedSide ? sp.x < bestX : sp.x > bestX)) {
            bestX = sp.x;
            bestSP = sp;
          }
        }
      }
      if (bestSP) {
        const offsets = bestSP.spawnOffsets || [[-2, -2], [2, 2]];
        const off = offsets[0];
        return {
          x: bestSP.x + off[0],
          z: bestSP.z + off[1],
          name: bestSP.name
        };
      }
      if (isRedSide) {
        const hqX = (this.enemyCore ? this.enemyCore.x - 4.0 : 229.5);
        const hqZ = (this.enemyCore ? this.enemyCore.z : 60.0);
        return {
          x: hqX,
          z: hqZ,
          name: (this.enemyCore ? this.enemyCore.name : 'Enemy Citadel HQ')
        };
      }
      // Fallback: Allied Citadel HQ Base
      const hqX = (this.alliedCore ? this.alliedCore.x + 4.0 : 20.0);
      const hqZ = (this.alliedCore ? this.alliedCore.z : 60.0);
      return {
        x: hqX,
        z: hqZ,
        name: (this.alliedCore ? this.alliedCore.name : 'Allied Citadel HQ')
      };
    }

    respawnPlayerTerritory() {
      if (!this.player || this.isSpectator) return;
      const respawnTarget = this.findBestPlayerRespawn();
      this.player.dead = false;
      this.player.downed = false;
      this.player.hp = this.player.maxHp;
      this.player.x = respawnTarget.x;
      this.player.z = respawnTarget.y || respawnTarget.z;
      this.player.vx = 0;
      this.player.vz = 0;
      this.player.shieldTimer = 4.0; // 4 seconds invulnerability shield
      this.playerRespawnTimer = 0;

      this.addTextPopup(this.player.x, this.player.z, '★ REINFORCEMENTS DEPLOYED!', '#33ee55');
      this.addParticles(this.player.x, 0.45, this.player.z, 24, '#33ee55', 5.2, 0.20, 10, 0.95);
      this.addLightFlash(this.player.x, this.player.z, 0.3, 1.0, 0.5, 6.0);
      if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.powerup === 'function') {
        window.BTW.Audio.powerup();
      }
    }

    getPlayerBaseLocation() {
      if (!this.player || this.player.dead || this.player.downed) return null;
      const px = this.player.x;
      const pz = this.player.z;

      // 1. Territory War Citadel Core (HQ Base)
      const activeCore = (this.player && this.player.team === 'enemy') ? this.enemyCore : this.alliedCore;
      if (activeCore) {
        const dCore = Math.hypot(px - activeCore.x, pz - activeCore.z);
        if (dCore <= (activeCore.radius || 3.0) + 5.0) {
          return { type: 'core', name: activeCore.name || 'Citadel HQ', x: activeCore.x, z: activeCore.z };
        }
      }

      // 2. Friendly Captured Strongpoints / Outpost Bases
      if (this.strongpoints) {
        for (const sp of this.strongpoints) {
          if (sp.owner === 'player' || sp.owner === 'allied') {
            const dSP = Math.hypot(px - sp.x, pz - sp.z);
            if (dSP <= (sp.radius || 7.0)) {
              return { type: 'outpost', name: sp.name || 'Outpost Base', x: sp.x, z: sp.z };
            }
          }
        }
      }

      // 3. Campaign / Survival Player Spawn Location (HQ Deployment Base)
      if (this.spawnX !== undefined && this.spawnZ !== undefined) {
        const dSpawn = Math.hypot(px - this.spawnX, pz - this.spawnZ);
        if (dSpawn <= 4.2) {
          return { type: 'spawn', name: 'HQ Command Base', x: this.spawnX, z: this.spawnZ };
        }
      }

      return null;
    }

    checkPlayerBaseTokens() {
      if (!this.player || this.player.dead || this.player.downed) return;
      const tokens = this.spawnTokens || (this.player && this.player.spawnTokens) || 0;
      if (tokens < 5) return;

      const base = this.getPlayerBaseLocation();
      if (!base) return;

      const botsToSpawn = Math.floor(tokens / 5);
      const tokensSpent = botsToSpawn * 5;
      this.spawnTokens = Math.max(0, tokens - tokensSpent);
      this.player.spawnTokens = this.spawnTokens;

      for (let i = 0; i < botsToSpawn; i++) {
        this.spawnTeammateBotAtBase(base);
      }
    }

    spawnTeammateBotAtBase(base) {
      if (!this.allies) this.allies = [];
      const battlePool = ((window.BTW && window.BTW.Data && window.BTW.Data.BATTLE_TANKS_POOL) || []).filter((b) => b && b.id !== 'crucio' && b.hullStyle !== 'siege_tank');
      const supportPool = (window.BTW && window.BTW.Data && window.BTW.Data.SUPPORT_TANKS)
        ? [window.BTW.Data.SUPPORT_TANKS.heal, window.BTW.Data.SUPPORT_TANKS.speed, window.BTW.Data.SUPPORT_TANKS.net].filter(Boolean)
        : [];

      let tpl = null;
      if (Math.random() < 0.25 && supportPool.length > 0) {
        tpl = supportPool[Math.floor(Math.random() * supportPool.length)];
      } else if (battlePool.length > 0) {
        tpl = battlePool[Math.floor(Math.random() * battlePool.length)];
      } else {
        tpl = { name: 'Teammate Battle Tank', hp: 180, maxHp: 180, damage: 32, speed: 3.2, fireRate: 1.3 };
      }

      const ang = Math.random() * Math.PI * 2;
      const dist = 1.8 + Math.random() * 2.2;
      let sx = base.x + Math.cos(ang) * dist;
      let sz = base.z + Math.sin(ang) * dist;

      sx = Math.max(2.5, Math.min(this.cols - 2.5, sx));
      sz = Math.max(2.5, Math.min(this.rows - 2.5, sz));

      const bot = this.spawnTerritoryUnit(tpl, sx, sz, 'player');
      if (bot) {
        bot.isTeammate = true;
        bot.isAlly = true;
        bot.isFriend = true;
        bot.team = 'player';
        bot.name = `Allied ${tpl.name || 'Bot'}`;

        if (typeof this.addParticles === 'function') {
          this.addParticles(sx, 0.5, sz, 26, '#33f0ff', 5.8, 0.26, 12, 0.95);
          this.addParticles(sx, 0.8, sz, 18, '#ffd700', 4.5, 0.22, 10, 0.9);
        }
        if (typeof this.addLightFlash === 'function') {
          this.addLightFlash(sx, sz, 0.8, 0.9, 1.0, 5.0);
        }
        if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.upgrade === 'function') {
          window.BTW.Audio.upgrade();
        } else if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.powerup === 'function') {
          window.BTW.Audio.powerup();
        }

        this.addTextPopup(sx, sz, `+1 TEAMMATE BOT!`, '#33f0ff');
        if (this.player) {
          this.addTextPopup(this.player.x, this.player.z - 0.7, `5 TOKENS CONVERTED! (${this.spawnTokens} REMAINING)`, '#ffaa00');
        }
      }
      return bot;
    }

    getTeamBuff(tankOrTeam, prop) {
      if (!this.teamUpgrades) return prop === 'regen' ? 0 : 1.0;
      let team = 'player';
      if (typeof tankOrTeam === 'string') {
        team = (tankOrTeam === 'enemy' || tankOrTeam === 'hostile') ? 'enemy' : 'player';
      } else if (tankOrTeam) {
        team = (tankOrTeam.team === 'enemy' || (!tankOrTeam.isPlayer && !tankOrTeam.isAlly && !tankOrTeam.isTeammate && !tankOrTeam.isFriend)) ? 'enemy' : 'player';
      }
      const upg = this.teamUpgrades[team] || {};

      switch (prop) {
        case 'damageMult':
          return 1.0 + (upg.damage || 0) * 0.12;
        case 'speedMult':
          return 1.0 + (upg.speed || 0) * 0.10;
        case 'fireRateMult':
          return 1.0 + (upg.fireRate || 0) * 0.12;
        case 'armorMult':
          return 1.0 + (upg.armor || 0) * 0.15;
        case 'regen':
          return (upg.regen || 0) * 2.5;
        case 'rangeMult':
          return 1.0 + (upg.artillery || 0) * 0.15;
        case 'splashBonus':
          return (upg.artillery || 0) * 0.6;
        default:
          return 1.0;
      }
    }

    buyTeamUpgrade(team, upgradeId) {
      if (!this.teamPoints || !this.teamUpgrades) return false;
      const def = (window.BTW && window.BTW.Data && window.BTW.Data.TEAM_UPGRADES && window.BTW.Data.TEAM_UPGRADES[upgradeId]);
      if (!def) return false;

      if (!this.teamUpgrades[team]) {
        this.teamUpgrades[team] = { damage: 0, speed: 0, fireRate: 0, armor: 0, regen: 0, artillery: 0 };
      }
      const currentTier = this.teamUpgrades[team][upgradeId] || 0;
      if (currentTier >= def.maxTier) return false;

      const cost = def.costs[currentTier];
      if ((this.teamPoints[team] || 0) < cost) return false;

      this.teamPoints[team] -= cost;
      this.teamUpgrades[team][upgradeId] = currentTier + 1;
      const newTier = currentTier + 1;

      // Special on-purchase effects:
      // Composite Plating increases maxHp by 15% and provides an immediate +50 HP battlefield repair!
      if (upgradeId === 'armor') {
        const units = team === 'player'
          ? [this.player, ...(this.allies || [])].filter(Boolean)
          : (this.enemies || []).filter(Boolean);
        for (const u of units) {
          if (!u.dead) {
            u.maxHp = Math.round(u.maxHp * 1.15);
            u.hp = Math.min(u.maxHp, u.hp + 50);
          }
        }
      }

      if (team === 'player') {
        if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.upgrade === 'function') {
          window.BTW.Audio.upgrade();
        }
        if (this.player) {
          this.addParticles(this.player.x, 0.6, this.player.z, 26, '#33f0ff', 6.0, 0.25, 12, 0.95);
          this.addLightFlash(this.player.x, this.player.z, 0.8, 1.0, 0.5, 6.0);
          this.addTextPopup(this.player.x, this.player.z - 1.2, `★ TEAM DOCTRINE: ${def.name.toUpperCase()} (T${newTier})!`, '#33f0ff');
        }
      } else {
        const px = this.enemyCore ? this.enemyCore.x : 200;
        const pz = this.enemyCore ? this.enemyCore.z : 60;
        this.addTextPopup(px, pz, `⚠️ ENEMY UPGRADED: ${def.name.toUpperCase()} (T${newTier})!`, '#ff4444');
      }

      return true;
    }

    updateAITeamUpgrades(dt) {
      if (!this.teamPoints || !this.teamUpgrades) return;
      this.aiUpgradeTimer = (this.aiUpgradeTimer !== undefined ? this.aiUpgradeTimer : 3.0) - dt;
      if (this.aiUpgradeTimer > 0) return;
      this.aiUpgradeTimer = 3.5 + Math.random() * 2.5;

      const pts = this.teamPoints.enemy || 0;
      if (pts < 50) return;

      const upgradesDef = (window.BTW && window.BTW.Data && window.BTW.Data.TEAM_UPGRADES) || {};
      const priorities = ['damage', 'armor', 'fireRate', 'speed', 'regen', 'artillery'];

      const affordable = [];
      for (const id of priorities) {
        const def = upgradesDef[id];
        if (!def) continue;
        const tier = (this.teamUpgrades.enemy && this.teamUpgrades.enemy[id]) || 0;
        if (tier < def.maxTier) {
          const cost = def.costs[tier];
          if (pts >= cost) {
            affordable.push({ id, tier, cost });
          }
        }
      }

      if (affordable.length > 0) {
        affordable.sort((a, b) => a.tier - b.tier);
        const chosen = affordable[0];
        this.buyTeamUpgrade('enemy', chosen.id);
      }
    }

    updateTeamPassiveRegen(dt) {
      if (!this.teamUpgrades) return;
      const pRegen = this.getTeamBuff('player', 'regen');
      const eRegen = this.getTeamBuff('enemy', 'regen');
      if (pRegen > 0) {
        const healAmt = pRegen * dt;
        if (this.player && !this.isSpectator && this.player.team !== 'enemy' && !this.player.dead && !this.player.downed && this.player.hp < this.player.maxHp) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + healAmt);
        }
        if (this.allies) {
          for (const a of this.allies) {
            if (a && !a.dead && a.hp < a.maxHp) {
              a.hp = Math.min(a.maxHp, a.hp + healAmt);
            }
          }
        }
      }
      if (eRegen > 0) {
        const healAmt = eRegen * dt;
        if (this.player && !this.isSpectator && this.player.team === 'enemy' && !this.player.dead && !this.player.downed && this.player.hp < this.player.maxHp) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + healAmt);
        }
        if (this.enemies) {
          for (const e of this.enemies) {
            if (e && !e.dead && e.hp < e.maxHp) {
              e.hp = Math.min(e.maxHp, e.hp + healAmt);
            }
          }
        }
      }
    }

    initTerritoryHexGrid(outpostsMode = 'balanced') {
      const R = 5.5;
      const horiz = Math.sqrt(3) * R;
      const vert = 1.5 * R;
      this.territoryHexRadius = R;
      this.territoryHexes = [];
      this.territoryHexRows = [];
      this.spawnCredits = { player: 12.0, enemy: 12.0 };
      this.spawnCreditRate = { player: 0, enemy: 0 };
      this.factorySpawnCursor = { player: 0, enemy: 0 };
      const twCols = this.cols || 250;
      const twRows = this.rows || 120;
      const mapS = twCols / 250.0;
      const maxXBound = twCols - 10.5;
      const maxZBound = twRows - 8.5;
      let rowIdx = 0;
      for (let z = 8.5; z <= maxZBound; z += vert) {
        const rowArr = [];
        const xOffset = (rowIdx % 2 === 1) ? horiz * 0.5 : 0;
        for (let x = 10.5 + xOffset; x <= maxXBound; x += horiz) {
          let owner = 'neutral';
          if (outpostsMode !== 'neutral') {
            if (x < twCols * 0.42) owner = 'player';
            else if (x > twCols * 0.58) owner = 'enemy';
          }
          const hex = {
            id: `hex_${rowIdx}_${rowArr.length}`,
            row: rowIdx,
            col: rowArr.length,
            x,
            z,
            sector: z < twRows * 0.35 ? 'north' : (z > twRows * 0.65 ? 'south' : 'center'),
            owner,
            capturePct: owner === 'player' ? 100 : (owner === 'enemy' ? -100 : 0),
            isIndustrial: false,
            factoryLevel: 1,
            name: null,
            blueUnits: 0,
            redUnits: 0
          };
          this.territoryHexes.push(hex);
          rowArr.push(hex);
        }
        this.territoryHexRows.push(rowArr);
        rowIdx++;
      }

      // Randomly scatter Industrial Factory Hexes with the exact same count on each side (5 West, 5 East, 1 Center)
      const industrialAnchors = [];
      const minFacDist = Math.max(10.0, 22.0 * mapS);
      const pickRandomHexInRange = (minX, maxX, minZ, maxZ, minDist = minFacDist) => {
        const candidates = this.territoryHexes.filter((h) => {
          if (h.x < minX || h.x > maxX || h.z < minZ || h.z > maxZ) return false;
          return !industrialAnchors.some((a) => Math.hypot(a.x - h.x, a.z - h.z) < minDist);
        });
        if (candidates.length === 0) return null;
        return candidates[Math.floor(Math.random() * candidates.length)];
      };

      const addRandomFactory = (minX, maxX, minZ, maxZ, name, homeOwner) => {
        const picked = pickRandomHexInRange(minX, maxX, minZ, maxZ, minFacDist) || pickRandomHexInRange(minX, maxX, minZ, maxZ, minFacDist * 0.55);
        if (picked) {
          industrialAnchors.push({ x: picked.x, z: picked.z, name, homeOwner });
        }
      };

      // 1 Home Foundry per side + 4 random scattered factories on each side + 1 random center factory
      addRandomFactory(20 * mapS, 46 * mapS, 16 * mapS, 104 * mapS, 'West Home Foundry', 'player');
      for (let i = 1; i <= 4; i++) {
        addRandomFactory(48 * mapS, 114 * mapS, 16 * mapS, 104 * mapS, `West Sector Works ${i}`, null);
      }
      addRandomFactory(204 * mapS, 230 * mapS, 16 * mapS, 104 * mapS, 'East Home Foundry', 'enemy');
      for (let i = 1; i <= 4; i++) {
        addRandomFactory(136 * mapS, 202 * mapS, 16 * mapS, 104 * mapS, `East Sector Works ${i}`, null);
      }
      addRandomFactory(118 * mapS, 132 * mapS, 16 * mapS, 104 * mapS, 'Central Arsenal', null);
      const commanderPalette = [
        '#f59e0b', '#10b981', '#a855f7', '#ec4899', '#14b8a6',
        '#eab308', '#f97316', '#84cc16', '#d946ef', '#c084fc', '#2dd4bf'
      ];
      const campaignPool = (window.BTW && window.BTW.Data && window.BTW.Data.TANKS)
        ? window.BTW.Data.TANKS.filter((t) => t && !t.isPremium && t.weaponType !== 'bulldozer_blade' && t.id !== 'crucio')
        : [];
      let indIdx = 0;
      for (const anc of industrialAnchors) {
        const h = this.getTerritoryHexAt(anc.x, anc.z);
        if (h) {
          h.isIndustrial = true;
          h.factoryLevel = 1;
          h.name = anc.name;
          h.commanderColor = commanderPalette[indIdx % commanderPalette.length];
          h.commander = null;
          if (campaignPool.length > 0) {
            const pick = campaignPool[Math.floor(Math.random() * campaignPool.length)];
            h.bonusTankDef = {
              id: `camp_${pick.id}`,
              name: pick.name,
              role: 'battle',
              weaponType: pick.weaponType || 'cannon',
              hullStyle: pick.hullStyle || 'standard',
              hullColor: pick.hullColor,
              trimColor: pick.trimColor,
              turretColor: pick.turretColor,
              hp: Math.round((pick.baseHp || 120) * 1.4),
              maxHp: Math.round((pick.baseHp || 120) * 1.4),
              damage: pick.baseDamage || 28,
              fireRate: pick.baseFireRate || 1.4,
              speed: pick.baseSpeed || 3.4,
              range: 13.5,
              useCamo: !!pick.useCamo
            };
          }
          if (anc.homeOwner) {
            h.owner = anc.homeOwner;
            h.capturePct = anc.homeOwner === 'player' ? 100 : -100;
            this.spawnCommanderForHex(h, anc.homeOwner);
          }
          indIdx++;
        }
      }

      this.blueHexCount = this.territoryHexes.filter((h) => h.owner === 'player').length;
      this.redHexCount = this.territoryHexes.filter((h) => h.owner === 'enemy').length;
      this.neutralHexCount = this.territoryHexes.length - this.blueHexCount - this.redHexCount;
      this.totalHexCount = this.territoryHexes.length;
    }

    spawnCommanderForHex(h, team) {
      if (!h || !h.isIndustrial) return null;
      const col = h.commanderColor || '#f59e0b';
      const cmdDef = {
        id: `cmd_${h.id}`,
        name: `${h.name || 'Sector'} Commander`,
        role: 'battle',
        weaponType: 'triple_cannon',
        hullStyle: 'standard',
        hullColor: col,
        trimColor: '#1e293b',
        turretColor: col,
        hp: 420,
        maxHp: 420,
        damage: 28,
        fireRate: 1.25,
        speed: 3.1,
        range: 14.5,
        scale: 1.18
      };
      const cmd = this.spawnTerritoryUnit(cmdDef, h.x + (Math.random() - 0.5) * 1.5, h.z + (Math.random() - 0.5) * 1.5, team);
      if (cmd) {
        cmd.isCommander = true;
        cmd.commanderHexId = h.id;
        cmd.commanderId = cmd.id;
        cmd.commanderColor = col;
        cmd.orderTimer = 0.4;
        cmd.currentOrder = {
          type: 'ATTACK_FRONT',
          targetX: this.getSectorFrontlineX(h.sector),
          targetZ: h.z,
          targetUnit: null
        };
        h.commander = cmd;
        const pool = team === 'player' ? (this.allies || []) : (this.enemies || []);
        for (const u of pool) {
          if (u && !u.dead && u.commanderHexId === h.id) {
            u.commanderId = cmd.id;
            u.commanderColor = col;
          }
        }
        this.addTextPopup(h.x, h.z, `★ ${h.name ? h.name.toUpperCase() : 'HEX'} COMMANDER!`, col);
      }
      return cmd;
    }

    updateTerritoryCommanderOrders(cmd, dt, friends, foes) {
      if (!cmd || cmd.dead || !this.territoryHexes) return;
      cmd.orderTimer = (cmd.orderTimer || 0) - dt;
      if (cmd.orderTimer > 0 && cmd.currentOrder) return;
      cmd.orderTimer = 1.6 + Math.random() * 0.6;

      const isAllied = cmd.team === 'player';
      const homeHex = this.territoryHexes.find((h) => h.id === cmd.commanderHexId) || null;
      const subordinates = friends.filter((f) => f && !f.dead && f.commanderHexId === cmd.commanderHexId && f !== cmd);
      const prevType = cmd.currentOrder ? cmd.currentOrder.type : null;
      let nextOrder = null;

      // 1. DEFEND_FACTORY: Home Industrial Hex is under threat
      if (homeHex) {
        const homeThreat = (isAllied ? homeHex.redUnits > 0 : homeHex.blueUnits > 0) || Math.abs(homeHex.capturePct) < 80;
        const foeNearHome = foes.some((f) => Math.hypot(f.x - homeHex.x, f.z - homeHex.z) <= 18.0);
        if (homeHex.owner !== cmd.team || homeThreat || foeNearHome) {
          nextOrder = {
            type: 'DEFEND_FACTORY',
            targetX: homeHex.x,
            targetZ: homeHex.z,
            targetUnit: null
          };
        }
      }

      // 2. REGROUP: Commander critically damaged while foes are close
      if (!nextOrder && cmd.hp < cmd.maxHp * 0.35 && subordinates.length >= 1) {
        const frontX = this.getSectorFrontlineX(cmd.frontlineSector);
        const dir = isAllied ? 1 : -1;
        nextOrder = {
          type: 'REGROUP',
          targetX: Math.max(18, Math.min(232, frontX - dir * 10.0)),
          targetZ: cmd.z,
          targetUnit: null
        };
      }

      // 3. FOCUS_TARGET: High-value hostile Commander / Titan / Sniper nearby
      if (!nextOrder) {
        let priorityFoe = null;
        let bestVal = -1;
        for (const f of foes) {
          const d = Math.hypot(f.x - cmd.x, f.z - cmd.z);
          if (d > 24.0) continue;
          const val = (f.isCommander ? 50 : 0) + (f.unitKey === 'titan_heavy' ? 30 : 0) + (f.unitKey === 'sniper' ? 25 : 0) + (24.0 - d);
          if (val > bestVal) {
            bestVal = val;
            priorityFoe = f;
          }
        }
        if (priorityFoe) {
          nextOrder = {
            type: 'FOCUS_TARGET',
            targetX: priorityFoe.x,
            targetZ: priorityFoe.z,
            targetUnit: priorityFoe
          };
        }
      }

      // 4. CAPTURE_INDUSTRIAL: Push for nearest unowned Industrial Hex
      if (!nextOrder) {
        let bestInd = null;
        let bestD = 70.0;
        for (const h of this.territoryHexes) {
          if (!h.isIndustrial || h.owner === cmd.team) continue;
          const d = Math.hypot(h.x - cmd.x, h.z - cmd.z);
          if (d < bestD) {
            bestD = d;
            bestInd = h;
          }
        }
        if (bestInd) {
          nextOrder = {
            type: 'CAPTURE_INDUSTRIAL',
            targetX: bestInd.x,
            targetZ: bestInd.z,
            targetUnit: null
          };
        }
      }

      // 5. SIEGE_CITADEL: Coordinated push on Enemy Citadel when deep in enemy territory
      if (!nextOrder) {
        const enemyCitadel = isAllied ? this.enemyCore : this.alliedCore;
        const twColsC = this.cols || 250;
        if (enemyCitadel && subordinates.length >= 3 && (isAllied ? cmd.x > twColsC * 0.66 : cmd.x < twColsC * 0.34)) {
          nextOrder = {
            type: 'SIEGE_CITADEL',
            targetX: enemyCitadel.x,
            targetZ: enemyCitadel.z,
            targetUnit: null
          };
        }
      }

      // 6. ATTACK_FRONT: Advance along sector frontline
      if (!nextOrder) {
        const frontX = this.getSectorFrontlineX(cmd.frontlineSector);
        nextOrder = {
          type: 'ATTACK_FRONT',
          targetX: frontX,
          targetZ: cmd.frontlineLaneZ || cmd.z,
          targetUnit: null
        };
      }

      cmd.currentOrder = nextOrder;
      if (prevType !== nextOrder.type) {
        const labels = {
          DEFEND_FACTORY: '🛡️ DEFEND FACTORY!',
          REGROUP: '🔄 SQUAD REGROUP!',
          FOCUS_TARGET: '🎯 FOCUS TARGET!',
          CAPTURE_INDUSTRIAL: '🏭 TAKE FACTORY!',
          SIEGE_CITADEL: '🏰 SIEGE CITADEL!',
          ATTACK_FRONT: '⚔️ ADVANCE LINE!'
        };
        this.addTextPopup(cmd.x, cmd.z - 0.8, labels[nextOrder.type] || '⚔️ ORDERS!', cmd.commanderColor || '#fbbf24');
      }

      // Single-tank individual dispatch orders
      const idleSubs = subordinates.filter((u) => u && !u.dead && (!u.commanderDirectOrder || u.commanderDirectOrder.timer <= 0));
      if (idleSubs.length > 0) {
        // A. Dispatch 1 Sniper to hold a forward bunker/cover vantage
        const sniperSub = idleSubs.find((u) => u.role === 'sniper' || u.weaponType === 'sniper_rifle');
        if (sniperSub && this.coverSpots && this.coverSpots.length > 0) {
          const spot = this.coverSpots.find((cs) => cs.team === cmd.team && !cs.occupant && Math.hypot(cs.hideX - cmd.x, cs.hideZ - cmd.z) <= 32.0);
          if (spot) {
            sniperSub.commanderDirectOrder = { type: 'HOLD_VANTAGE', targetX: spot.hideX, targetZ: spot.hideZ, timer: 10.0 };
            this.addTextPopup(sniperSub.x, sniperSub.z - 0.6, '📍 HOLD VANTAGE!', cmd.commanderColor || '#34d399');
          }
        }

        // B. Dispatch 1 Engineer to fortify the squad's current objective or home factory
        const engSub = idleSubs.find((u) => u.role === 'support_builder' && !u.commanderDirectOrder);
        if (engSub) {
          const fx = nextOrder.type === 'DEFEND_FACTORY' && homeHex ? homeHex.x : nextOrder.targetX;
          const fz = nextOrder.type === 'DEFEND_FACTORY' && homeHex ? homeHex.z : nextOrder.targetZ;
          engSub.commanderDirectOrder = { type: 'FORTIFY_POINT', targetX: fx, targetZ: fz, timer: 9.0 };
          this.addTextPopup(engSub.x, engSub.z - 0.6, '📍 FORTIFY POINT!', cmd.commanderColor || '#fbbf24');
        }

        // C. Dispatch 1 battle tank to intercept a flanking enemy
        const interceptSub = idleSubs.find((u) => u.role === 'battle' && !u.commanderDirectOrder);
        if (interceptSub) {
          const flanker = foes.find((f) => {
            const d = Math.hypot(f.x - cmd.x, f.z - cmd.z);
            return d >= 10.0 && d <= 28.0 && !subordinates.some((s) => s.commanderDirectOrder && s.commanderDirectOrder.targetUnit === f);
          });
          if (flanker) {
            interceptSub.commanderDirectOrder = { type: 'INTERCEPT', targetX: flanker.x, targetZ: flanker.z, targetUnit: flanker, timer: 7.0 };
            this.addTextPopup(interceptSub.x, interceptSub.z - 0.6, '📍 INTERCEPT!', cmd.commanderColor || '#f97316');
          }
        }

        // D. Dispatch 1 battle/fast tank to capture an unclaimed hex nearby
        const capSub = idleSubs.find((u) => u.role === 'battle' && !u.commanderDirectOrder);
        if (capSub) {
          const freeHex = this.territoryHexes.find((h) => {
            if (h.owner === cmd.team) return false;
            const d = Math.hypot(h.x - cmd.x, h.z - cmd.z);
            return d >= 8.0 && d <= 36.0 && !subordinates.some((s) => s.commanderDirectOrder && Math.hypot(s.commanderDirectOrder.targetX - h.x, s.commanderDirectOrder.targetZ - h.z) < 2.0);
          });
          if (freeHex) {
            capSub.commanderDirectOrder = { type: 'GOTO_HEX', targetX: freeHex.x, targetZ: freeHex.z, timer: 8.0 };
            this.addTextPopup(capSub.x, capSub.z - 0.6, '📍 CAPTURE HEX!', cmd.commanderColor || '#38bdf8');
          }
        }
      }
    }

    upgradeIndustrialHex(team, hexId) {
      if (!this.territoryHexes || !this.teamPoints) return false;
      const h = this.territoryHexes.find((hx) => hx.id === hexId);
      if (!h || !h.isIndustrial || h.owner !== team) return false;
      const curLvl = h.factoryLevel || 1;
      if (curLvl >= 3) return false;
      const cost = curLvl === 1 ? 45 : 90;
      if ((this.teamPoints[team] || 0) < cost) return false;
      this.teamPoints[team] -= cost;
      h.factoryLevel = curLvl + 1;
      this.addTextPopup(h.x, h.z, `🏭 ${h.name ? h.name.toUpperCase() : 'FACTORY'} LV.${h.factoryLevel}!`, '#fbbf24');
      this.addParticles(h.x, 0.5, h.z, 20, '#fbbf24', 5.0, 0.18, 8, 0.9);
      return true;
    }

    getTerritoryHexAt(x, z) {
      if (!this.territoryHexRows || this.territoryHexRows.length === 0) return null;
      const R = this.territoryHexRadius || 5.5;
      const horiz = Math.sqrt(3) * R;
      const vert = 1.5 * R;
      const approxRow = Math.max(0, Math.min(this.territoryHexRows.length - 1, Math.round((z - 9.0) / vert)));
      let best = null;
      let bestD2 = (R * 1.15) * (R * 1.15);
      for (let r = Math.max(0, approxRow - 1); r <= Math.min(this.territoryHexRows.length - 1, approxRow + 1); r++) {
        const rowArr = this.territoryHexRows[r];
        if (!rowArr || rowArr.length === 0) continue;
        const xOffset = (r % 2 === 1) ? horiz * 0.5 : 0;
        const approxCol = Math.max(0, Math.min(rowArr.length - 1, Math.round((x - (11.0 + xOffset)) / horiz)));
        for (let c = Math.max(0, approxCol - 1); c <= Math.min(rowArr.length - 1, approxCol + 1); c++) {
          const h = rowArr[c];
          const dx = h.x - x;
          const dz = h.z - z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = h;
          }
        }
      }
      return best;
    }

    updateStrongpoints(dt) {
      if (!this.isTerritory) return;
      const playerIsRed = !!(this.player && !this.isSpectator && this.player.team === 'enemy');
      const playerIsBlue = !!(this.player && !this.isSpectator && this.player.team !== 'enemy');
      const alliesList = [...(playerIsBlue ? [this.player] : []), ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : []), ...(this.allies || [])].filter(t => t && !t.dead && !t.downed);
      const enemiesList = [...(playerIsRed ? [this.player] : []), ...(this.enemies || [])].filter(t => t && !t.dead && !t.downed);
      const battlePool = ((window.BTW && window.BTW.Data && window.BTW.Data.BATTLE_TANKS_POOL) || []).filter((b) => b && b.id !== 'crucio' && b.hullStyle !== 'siege_tank');

      if (!this.teamPoints) this.teamPoints = { player: 0, enemy: 0 };

      if (this.territoryHexes && this.territoryHexes.length > 0) {
        for (const h of this.territoryHexes) {
          h.blueUnits = 0;
          h.redUnits = 0;
        }
        for (const a of alliesList) {
          if (a.isStationary) continue;
          const hx = this.getTerritoryHexAt(a.x, a.z);
          if (hx) hx.blueUnits++;
        }
        for (const e of enemiesList) {
          if (e.isStationary) continue;
          const hx = this.getTerritoryHexAt(e.x, e.z);
          if (hx) hx.redUnits++;
        }
        let blueCount = 0;
        let redCount = 0;
        let neutralCount = 0;
        let blueIndRate = 0;
        let redIndRate = 0;
        let blueRegCount = 0;
        let redRegCount = 0;
        for (const h of this.territoryHexes) {
          const net = h.blueUnits - h.redUnits;
          if (net > 0) {
            h.capturePct = Math.min(100, h.capturePct + dt * 55 * net);
            if (h.capturePct >= 100 && h.owner !== 'player') {
              h.owner = 'player';
              this.teamPoints.player += h.isIndustrial ? 10 : 2;
              if (h.isIndustrial) {
                this.addTextPopup(h.x, h.z, `🏭 ${h.name ? h.name.toUpperCase() : 'FACTORY'} CAPTURED!`, '#38bdf8');
                if (!h.commander || h.commander.dead || h.commander.team !== 'player') {
                  this.spawnCommanderForHex(h, 'player');
                }
              }
            }
          } else if (net < 0) {
            h.capturePct = Math.max(-100, h.capturePct + dt * 55 * net);
            if (h.capturePct <= -100 && h.owner !== 'enemy') {
              h.owner = 'enemy';
              this.teamPoints.enemy += h.isIndustrial ? 10 : 2;
              if (h.isIndustrial) {
                this.addTextPopup(h.x, h.z, `🏭 ${h.name ? h.name.toUpperCase() : 'FACTORY'} LOST!`, '#f87171');
                if (!h.commander || h.commander.dead || h.commander.team !== 'enemy') {
                  this.spawnCommanderForHex(h, 'enemy');
                }
              }
            }
          }
          if (h.owner === 'player') {
            blueCount++;
            if (h.isIndustrial) {
              const lvl = h.factoryLevel || 1;
              blueIndRate += 1.0 * (1.0 + 0.6 * (lvl - 1));
            } else {
              blueRegCount++;
            }
          } else if (h.owner === 'enemy') {
            redCount++;
            if (h.isIndustrial) {
              const lvl = h.factoryLevel || 1;
              redIndRate += 1.0 * (1.0 + 0.6 * (lvl - 1));
            } else {
              redRegCount++;
            }
          } else {
            neutralCount++;
          }
        }
        this.blueHexCount = blueCount;
        this.redHexCount = redCount;
        this.neutralHexCount = neutralCount;
        this.totalHexCount = this.territoryHexes.length;

        const twSpawnRate = Math.max(0.25, (this.territorySetupConfig && this.territorySetupConfig.spawnRate) || 1.0);
        if (!this.spawnCredits) this.spawnCredits = { player: 0, enemy: 0 };
        const blueCreditRate = (blueIndRate + blueRegCount * 0.05) * twSpawnRate;
        const redCreditRate = (redIndRate + redRegCount * 0.05) * twSpawnRate;
        this.spawnCredits.player += blueCreditRate * dt;
        this.spawnCredits.enemy += redCreditRate * dt;
        this.spawnCreditRate = { player: blueCreditRate, enemy: redCreditRate };

        const playerRate = (this.alliedCore && this.alliedCore.hp > 0 ? 0.5 : 0) + blueCount * 0.08;
        const enemyRate = (this.enemyCore && this.enemyCore.hp > 0 ? 0.5 : 0) + redCount * 0.08;
        this.teamPoints.player += playerRate * dt;
        this.teamPoints.enemy += enemyRate * dt;
        this.teamPointsRate = { player: playerRate, enemy: enemyRate };
        return;
      }

      if (!this.strongpoints) return;

      // Continuous Command Point Generation based on captured outposts
      let heldByPlayer = 0;
      let heldByEnemy = 0;
      for (const sp of this.strongpoints) {
        if (sp.owner === 'player' || sp.owner === 'allied') heldByPlayer++;
        else if (sp.owner === 'enemy') heldByEnemy++;
      }

      if (!this.teamPoints) this.teamPoints = { player: 0, enemy: 0 };
      const playerRate = (this.alliedCore && this.alliedCore.hp > 0 ? 0.5 : 0) + heldByPlayer * 1.5;
      const enemyRate = (this.enemyCore && this.enemyCore.hp > 0 ? 0.5 : 0) + heldByEnemy * 1.5;

      this.teamPoints.player += playerRate * dt;
      this.teamPoints.enemy += enemyRate * dt;
      this.teamPointsRate = { player: playerRate, enemy: enemyRate };

      for (const sp of this.strongpoints) {
        let allyCount = 0;
        let enemyCount = 0;
        for (const a of alliesList) {
          if (Math.hypot(a.x - sp.x, a.z - sp.z) <= sp.radius) allyCount++;
        }
        for (const e of enemiesList) {
          if (Math.hypot(e.x - sp.x, e.z - sp.z) <= sp.radius) enemyCount++;
        }

        if (allyCount >= 2 && enemyCount === 0) {
          sp.capturePct = Math.min(100, (sp.capturePct || 0) + dt * 7);
          if (sp.capturePct >= 100 && sp.owner !== 'player') {
            sp.owner = 'player';
            this.teamPoints.player += 40; // Capture bonus points!
            this.addTextPopup(sp.x, sp.z, `${sp.name.toUpperCase()} SECURED & FORTIFIED!`, '#33f0ff');
            this.addTextPopup(sp.x, sp.z - 1.1, `+40 TEAM PTS! (⭐ ${Math.floor(this.teamPoints.player)})`, '#ffcc33');
            if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.levelComplete === 'function') {
              window.BTW.Audio.levelComplete();
            }
            this.syncFortressDefenses(sp, 'player');

            // Instant Outpost Reinforcement Spawn on Capture!
            if (!this.isCoopGuest() && battlePool.length > 0) {
              const offsets = sp.spawnOffsets || [[-2.5, -2.5], [2.5, 2.5]];
              for (let i = 0; i < Math.min(2, offsets.length); i++) {
                const off = offsets[i];
                const bDef = battlePool[Math.floor(Math.random() * battlePool.length)];
                if (bDef) this.spawnTerritoryUnit(bDef, sp.x + off[0], sp.z + off[1], 'player');
              }
            }
          }
        } else if (enemyCount >= 2 && allyCount === 0) {
          sp.capturePct = Math.max(-100, (sp.capturePct || 0) - dt * 7);
          if (sp.capturePct <= -100 && sp.owner !== 'enemy') {
            sp.owner = 'enemy';
            this.teamPoints.enemy += 40; // Hostile capture bonus points!
            this.addTextPopup(sp.x, sp.z, `${sp.name.toUpperCase()} LOST & FORTIFIED!`, '#ff4444');
            this.syncFortressDefenses(sp, 'enemy');

            // Instant Enemy Outpost Reinforcement Spawn on Capture!
            if (!this.isCoopGuest() && battlePool.length > 0) {
              const offsets = sp.spawnOffsets || [[-2.5, -2.5], [2.5, 2.5]];
              for (let i = 0; i < Math.min(2, offsets.length); i++) {
                const off = offsets[i];
                const bDef = battlePool[Math.floor(Math.random() * battlePool.length)];
                if (bDef) this.spawnTerritoryUnit(bDef, sp.x + off[0], sp.z + off[1], 'enemy');
              }
            }
          }
        }
        sp.progress = sp.capturePct;
      }
    }

    updateTerritoryUnitAI(tank, dt) {
      if (!tank || tank.dead) return;

      // Update debuffs & buffs
      if (tank.speedBoostTimer > 0) tank.speedBoostTimer = Math.max(0, tank.speedBoostTimer - dt);
      if (tank.netSlowTimer > 0) tank.netSlowTimer = Math.max(0, tank.netSlowTimer - dt);
      if (tank.netStuckTimer > 0) tank.netStuckTimer = Math.max(0, tank.netStuckTimer - dt);
      if (tank.flash > 0) tank.flash = Math.max(0, tank.flash - dt);
      if (tank.recoil > 0) tank.recoil = Math.max(0, tank.recoil - dt * 5.5);
      if (tank.fireCooldown > 0) {
        const teamFR = this.getTeamBuff ? this.getTeamBuff(tank, 'fireRateMult') : 1.0;
        const coverFR = tank.inCoverBuff ? 1.5 : 1.0;
        const coolMult = (tank.speedBoostTimer > 0 ? 1.3 : 1.0) * ((tank.netSlowTimer > 0 || tank.netStuckTimer > 0) ? 0.5 : 1.0) * teamFR * coverFR;
        tank.fireCooldown = Math.max(0, tank.fireCooldown - dt * coolMult);
      }

      const isAllied = tank.team === 'player';
      let alliesList = this._twAlliesList;
      let enemyList = this._twEnemyList;
      if (!alliesList || !enemyList) {
        const playerIsRed = !!(this.player && !this.isSpectator && this.player.team === 'enemy');
        const playerIsBlue = !!(this.player && !this.isSpectator && this.player.team !== 'enemy');
        alliesList = [...(playerIsBlue ? [this.player] : []), ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : []), ...(this.allies || [])].filter((t) => t && !t.dead && !t.downed);
        enemyList = [...(playerIsRed ? [this.player] : []), ...(this.enemies || [])].filter((t) => t && !t.dead && !t.downed);
      }

      const friends = isAllied ? alliesList : enemyList;
      const foes = isAllied ? enemyList : alliesList;
      const enemyCitadel = isAllied ? this.enemyCore : this.alliedCore;

      if (this.isTerritory && tank.isCommander) {
        this.updateTerritoryCommanderOrders(tank, dt, friends, foes);
      }

      if (tank.commanderDirectOrder) {
        tank.commanderDirectOrder.timer -= dt;
        const dOrd = tank.commanderDirectOrder;
        if (dOrd.timer <= 0 || (dOrd.type === 'INTERCEPT' && (!dOrd.targetUnit || dOrd.targetUnit.dead)) || (dOrd.type !== 'INTERCEPT' && Math.hypot(dOrd.targetX - tank.x, dOrd.targetZ - tank.z) < 2.2)) {
          tank.commanderDirectOrder = null;
        }
      }

      const role = tank.role || 'battle';

      let targetPos = null;
      let shouldFire = false;
      let aimPos = null;
      let aimTarget = null;

      if (tank.isStationary) {
        // 1. Heavy Siege Artillery Battery
        if (tank.role === 'heavy_siege_artillery') {
          if (tank.rechargeTimer > 0) {
            tank.rechargeTimer = Math.max(0, tank.rechargeTimer - dt);
          }
          if (tank.activeShell && tank.activeShell.life <= 0) {
            tank.activeShell = null;
            if (tank.rechargeTimer < 0) {
              tank.rechargeTimer = tank.rechargeDelay || 1.0;
            }
          }

          const scanRange = tank.range || 150.0;
          let bestFoe = null;
          let bestScore = -9999;

          for (const foe of foes) {
            const d = Math.hypot(foe.x - tank.x, foe.z - tank.z);
            if (d <= scanRange && d >= 12.0) {
              let score = 1000 - d;
              if (isAllied && foe.x < 125.0) score += (125.0 - foe.x) * 12.0;
              if (!isAllied && foe.x > 125.0) score += (foe.x - 125.0) * 12.0;
              // Density weighting
              for (const other of foes) {
                if (other !== foe && Math.hypot(other.x - foe.x, other.z - foe.z) < 6.0) {
                  score += 200;
                }
              }
              if (score > bestScore) {
                bestScore = score;
                bestFoe = foe;
              }
            }
          }

          if (bestFoe) {
            aimPos = { x: bestFoe.x, z: bestFoe.z };
            shouldFire = true;
          } else if (this.strongpoints) {
            for (const sp of this.strongpoints) {
              if (sp.owner !== tank.team) {
                const d = Math.hypot(sp.x - tank.x, sp.z - tank.z);
                if (d <= scanRange && d >= 12.0) {
                  aimPos = { x: sp.x, z: sp.z };
                  shouldFire = true;
                  break;
                }
              }
            }
          } else if (enemyCitadel) {
            const dCore = Math.hypot(enemyCitadel.x - tank.x, enemyCitadel.z - tank.z);
            if (dCore <= scanRange && dCore >= 12.0) {
              aimPos = { x: enemyCitadel.x, z: enemyCitadel.z };
              shouldFire = true;
            }
          }

          if (aimPos) {
            const aimAngle = Math.atan2(aimPos.z - tank.z, aimPos.x - tank.x);
            tank.turretAngle = rotateToward(tank.turretAngle, aimAngle, 2.5 * dt);
            const aligned = Math.abs(angleDiff(tank.turretAngle, aimAngle)) < 0.45;
            if (shouldFire && aligned && !tank.activeShell && tank.rechargeTimer <= 0) {
              this.fireTankWeapon(tank, aimPos.x, aimPos.z);
              if (this.isCoop && this.game.net && (this.game.net.isHost || !this.isCoopGuest())) {
                this.broadcastUnitFire(tank, aimPos.x, aimPos.z);
              }
            }
          }
          return;
        }

        // 2. Bunker Pillboxes & Fortress Siege Artillery
        const isArtillery = tank.role === 'static_artillery' || (tank.def && tank.def.weaponType === 'fortress_artillery');
        const scanRange = isArtillery ? 34.0 : 15.0;
        let nearestFoe = null;
        let minD = 999;
        for (const foe of foes) {
          const d = Math.hypot(foe.x - tank.x, foe.z - tank.z);
          if (d < minD && d <= scanRange) {
            minD = d;
            nearestFoe = foe;
          }
        }
        if (nearestFoe) {
          aimPos = { x: nearestFoe.x, z: nearestFoe.z };
          shouldFire = true;
        } else if (enemyCitadel) {
          const dCore = Math.hypot(enemyCitadel.x - tank.x, enemyCitadel.z - tank.z);
          if (dCore <= scanRange) {
            aimPos = { x: enemyCitadel.x, z: enemyCitadel.z };
            shouldFire = true;
          }
        }

        if (aimPos) {
          const aimAngle = Math.atan2(aimPos.z - tank.z, aimPos.x - tank.x);
          tank.turretAngle = rotateToward(tank.turretAngle, aimAngle, (isArtillery ? 3.0 : 5.5) * dt);
          const aligned = Math.abs(angleDiff(tank.turretAngle, aimAngle)) < (isArtillery ? 0.45 : 0.35);
          if (shouldFire && aligned && tank.fireCooldown <= 0) {
            tank.fireCooldown = 1.0 / (tank.fireRate || (isArtillery ? 0.35 : 2.2));
            this.fireTankWeapon(tank, aimPos.x, aimPos.z);
            if (this.isCoop && this.game.net && (this.game.net.isHost || !this.isCoopGuest())) {
              this.broadcastUnitFire(tank, aimPos.x, aimPos.z);
            }
          }
        }
        return; // Immovable static fortress defense
      }

      if (role === 'support_heal') {
        // 1. HEAL TANK: Priority 1 is finding damaged friendly tanks (ally or player)
        let mostDamaged = null;
        let lowestPct = 0.99;
        for (const f of friends) {
          if (f === tank) continue;
          const hpPct = f.hp / f.maxHp;
          const d = Math.hypot(f.x - tank.x, f.z - tank.z);
          if (hpPct < lowestPct && d <= 15.0) {
            lowestPct = hpPct;
            mostDamaged = f;
          }
        }
        if (mostDamaged) {
          targetPos = { x: mostDamaged.x, z: mostDamaged.z };
          aimPos = { x: mostDamaged.x, z: mostDamaged.z };
          const dFriend = Math.hypot(mostDamaged.x - tank.x, mostDamaged.z - tank.z);
          if (dFriend <= 11.0 && tank.fireCooldown <= 0) {
            shouldFire = true;
          }
        } else {
          // If no damaged friends, follow frontline assault formation
          let nearestFriend = null;
          let minD = 999;
          for (const f of friends) {
            if (f === tank) continue;
            const d = Math.hypot(f.x - tank.x, f.z - tank.z);
            if (d < minD) { minD = d; nearestFriend = f; }
          }
          const latOff = tank.frontlineLateralOffset || 0;
          if (nearestFriend && minD > 5.0) {
            targetPos = { x: nearestFriend.x, z: nearestFriend.z };
          } else {
            targetPos = enemyCitadel ? { x: enemyCitadel.x, z: Math.max(10.0, Math.min(110.0, enemyCitadel.z + latOff)) } : null;
          }
        }
      } else if (role === 'support_speed') {
        // 2. SPEED BOOST TANK: Buff friendly combat tanks
        let bestFriend = null;
        let minD = 999;
        for (const f of friends) {
          if (f === tank || (f.speedBoostTimer && f.speedBoostTimer > 2.0)) continue;
          const d = Math.hypot(f.x - tank.x, f.z - tank.z);
          if (d < minD && d <= 12.0) {
            minD = d;
            bestFriend = f;
          }
        }
        const latOff = tank.frontlineLateralOffset || 0;
        if (bestFriend) {
          targetPos = { x: bestFriend.x, z: bestFriend.z };
          aimPos = { x: bestFriend.x, z: bestFriend.z };
          if (minD <= 10.0 && tank.fireCooldown <= 0) {
            shouldFire = true;
          }
        } else {
          targetPos = enemyCitadel ? { x: enemyCitadel.x, z: Math.max(10.0, Math.min(110.0, enemyCitadel.z + latOff)) } : null;
        }
      } else if (role === 'support_net') {
        // 3. NET LAUNCHER TANK: Snare advancing enemy tanks
        let nearestFoe = null;
        let minD = 999;
        for (const foe of foes) {
          const d = Math.hypot(foe.x - tank.x, foe.z - tank.z);
          if (d < minD) { minD = d; nearestFoe = foe; }
        }
        const latOff = tank.frontlineLateralOffset || 0;
        if (nearestFoe && minD <= 13.0) {
          aimPos = { x: nearestFoe.x, z: nearestFoe.z };
          if (minD <= 11.5 && tank.fireCooldown <= 0) {
            shouldFire = true;
          }
          // Maintain spacing (~6.5 tiles)
          if (minD < 5.0) {
            const backAngle = Math.atan2(tank.z - nearestFoe.z, tank.x - nearestFoe.x);
            targetPos = { x: tank.x + Math.cos(backAngle) * 5, z: tank.z + Math.sin(backAngle) * 5 };
          } else {
            targetPos = { x: nearestFoe.x, z: nearestFoe.z };
          }
        } else {
          targetPos = enemyCitadel ? { x: enemyCitadel.x, z: Math.max(10.0, Math.min(110.0, enemyCitadel.z + latOff)) } : null;
        }
      } else if (role === 'support_builder') {
        // 3B. COVER ENGINEER: Advances near the frontline and builds firing-slit bunkers or peek walls
        if (tank.buildCooldown === undefined) tank.buildCooldown = 3.5;
        tank.buildCooldown = Math.max(0, tank.buildCooldown - dt);

        let nearestFoe = null;
        let minFoeD = 999;
        for (const foe of foes) {
          const d = Math.hypot(foe.x - tank.x, foe.z - tank.z);
          if (d < minFoeD) { minFoeD = d; nearestFoe = foe; }
        }
        if (nearestFoe && minFoeD <= 12.0) {
          aimPos = { x: nearestFoe.x, z: nearestFoe.z };
          if (tank.fireCooldown <= 0) shouldFire = true;
        }

        const dir = isAllied ? 1 : -1;
        const sector = tank.frontlineSector || (tank.z < 42 ? 'north' : (tank.z > 78 ? 'south' : 'center'));
        const frontX = this.getSectorFrontlineX(sector);
        const nearFrontline = Math.abs(tank.x - frontX) <= 18.0 || minFoeD <= 18.0;

        let hasNearbyCover = false;
        if (this.coverSpots) {
          for (const cs of this.coverSpots) {
            if (cs.team === tank.team && Math.hypot(cs.hideX - tank.x, cs.hideZ - tank.z) < 3.6) {
              hasNearbyCover = true;
              break;
            }
          }
        }
        const teamCoverCount = (this.coverSpots || []).filter((cs) => cs.team === tank.team).length;
        if (nearFrontline && tank.buildCooldown <= 0 && !hasNearbyCover && teamCoverCount < 70 && minFoeD >= 4.5) {
          if (this.buildTerritoryCover(tank)) {
            tank.buildCooldown = 2.5;
          } else {
            tank.buildCooldown = 0.9;
          }
        }

        const laneZ = tank.frontlineLaneZ || ((sector === 'north' ? 26.0 : (sector === 'south' ? 94.0 : 60.0)) + (tank.frontlineLateralOffset || 0));
        if (nearestFoe && minFoeD < 4.5) {
          const backAng = Math.atan2(tank.z - nearestFoe.z, tank.x - nearestFoe.x);
          targetPos = { x: tank.x + Math.cos(backAng) * 4.0, z: tank.z + Math.sin(backAng) * 4.0 };
        } else {
          targetPos = { x: frontX - dir * 2.5, z: Math.max(12.0, Math.min(108.0, laneZ)) };
        }
      } else {
        // 4. BATTLE TANK: Assault enemy armor, contest outposts, and bombard the Citadel Core!
        let nearestFoe = null;
        let minD = 999;
        const scanRange = 22.0; // Long-range open-field engagement!
        for (const foe of foes) {
          const d = Math.hypot(foe.x - tank.x, foe.z - tank.z);
          if (d < minD && d <= scanRange) {
            minD = d;
            nearestFoe = foe;
          }
        }

        if (nearestFoe) {
          aimPos = { x: nearestFoe.x, z: nearestFoe.z };
          aimTarget = nearestFoe;
          shouldFire = !this.isTerritory || this.hasLineOfSight(tank.x, tank.z, nearestFoe.x, nearestFoe.z, false, tank.team);
          if (this.isTerritory && !tank.isBreakthrough) {
            const sector = tank.frontlineSector || (tank.z < 42 ? 'north' : (tank.z > 78 ? 'south' : 'center'));
            const frontX = this.getSectorFrontlineX(sector);
            const dir = isAllied ? 1 : -1;
            const laneZ = Math.max(12.0, Math.min(108.0, tank.frontlineLaneZ || tank.z));
            const lineX = frontX - dir * 2.0;
            if (minD < 8.5) {
              const backAngle = Math.atan2(tank.z - nearestFoe.z, tank.x - nearestFoe.x);
              targetPos = { x: tank.x + Math.cos(backAngle) * 4.5, z: laneZ * 0.6 + (tank.z + Math.sin(backAngle) * 4.5) * 0.4 };
            } else {
              targetPos = {
                x: minD > 15.0 ? (lineX * 0.6 + nearestFoe.x * 0.4) : lineX,
                z: laneZ * 0.72 + nearestFoe.z * 0.28
              };
            }
          } else {
            // Cautious standoff distance
            if (minD > 14.5) {
              targetPos = { x: nearestFoe.x, z: nearestFoe.z };
            } else if (minD >= 9.5) {
              const strafeAngle = Math.atan2(tank.z - nearestFoe.z, tank.x - nearestFoe.x) + 0.45 * (tank.aiStrafeDir || 1);
              targetPos = { x: nearestFoe.x + Math.cos(strafeAngle) * 12.0, z: nearestFoe.z + Math.sin(strafeAngle) * 12.0 };
            } else {
              const backAngle = Math.atan2(tank.z - nearestFoe.z, tank.x - nearestFoe.x);
              targetPos = { x: tank.x + Math.cos(backAngle) * 5.0, z: tank.z + Math.sin(backAngle) * 5.0 };
            }
          }
        } else {
          // Sector-Aware Objective Targeting!
          let bestSP = null;
          let spDist = 999;
          const assignedSector = tank.frontlineSector || (tank.z < 42 ? 'north' : (tank.z > 78 ? 'south' : 'center'));
          const latOff = tank.frontlineLateralOffset || 0;

          const assignedCmd = (this.isTerritory && tank.commanderHexId)
            ? friends.find((f) => f && !f.dead && (f.id === tank.commanderId || (f.isCommander && f.commanderHexId === tank.commanderHexId)))
            : null;
          const cmdOrder = assignedCmd && assignedCmd.currentOrder ? assignedCmd.currentOrder : null;

          if (tank.commanderDirectOrder) {
            const dOrd = tank.commanderDirectOrder;
            targetPos = (dOrd.type === 'INTERCEPT' && dOrd.targetUnit && !dOrd.targetUnit.dead)
              ? { x: dOrd.targetUnit.x, z: dOrd.targetUnit.z }
              : { x: dOrd.targetX, z: dOrd.targetZ };
          }

          if (cmdOrder && cmdOrder.type === 'FOCUS_TARGET' && cmdOrder.targetUnit && !cmdOrder.targetUnit.dead && Math.hypot(cmdOrder.targetUnit.x - tank.x, cmdOrder.targetUnit.z - tank.z) <= 24.0) {
            aimPos = { x: cmdOrder.targetUnit.x, z: cmdOrder.targetUnit.z };
            aimTarget = cmdOrder.targetUnit;
            shouldFire = this.hasLineOfSight(tank.x, tank.z, cmdOrder.targetUnit.x, cmdOrder.targetUnit.z, false, tank.team);
          }

          if (targetPos) {
            // Single-tank direct order active
          } else if (this.isTerritory && this.territoryHexes && this.territoryHexes.length > 0) {
            const frontX = this.getSectorFrontlineX(assignedSector);
            const dir = isAllied ? 1 : -1;
            const laneZ = Math.max(12.0, Math.min(108.0, tank.frontlineLaneZ || (assignedSector === 'north' ? 26.0 : (assignedSector === 'south' ? 94.0 : 60.0))));

            if (cmdOrder && (cmdOrder.type === 'DEFEND_FACTORY' || cmdOrder.type === 'REGROUP' || cmdOrder.type === 'SIEGE_CITADEL')) {
              targetPos = { x: cmdOrder.targetX, z: Math.max(12.0, Math.min(108.0, cmdOrder.targetZ * 0.75 + laneZ * 0.25)) };
            } else if (cmdOrder && cmdOrder.type === 'CAPTURE_INDUSTRIAL') {
              targetPos = { x: cmdOrder.targetX, z: cmdOrder.targetZ };
            } else {

            // 1. Check nearby free uncaptured hexes & Industrial Factory Hexes (cap Industrial saturation at 3 friendlies)
            let bestInd = null;
            let bestIndDist = Infinity;
            let bestFreeNear = null;
            let bestFreeDist = Infinity;
            for (const h of this.territoryHexes) {
              if (h.isIndustrial) {
                const threatened = (h.owner === tank.team) && ((isAllied ? h.redUnits > 0 : h.blueUnits > 0) || Math.abs(h.capturePct) < 75);
                if (h.owner !== tank.team || threatened) {
                  const friendlyOnInd = isAllied ? (h.blueUnits || 0) : (h.redUnits || 0);
                  const dReal = Math.hypot(h.x - tank.x, h.z - tank.z);
                  if (friendlyOnInd >= 3 && dReal > 10.0) continue;
                  const score = Math.hypot(h.x - tank.x, (h.z - laneZ) * 1.1) + (h.owner !== tank.team ? 0 : 10.0);
                  if (score < bestIndDist) {
                    bestIndDist = score;
                    bestInd = h;
                  }
                }
              } else if (h.owner !== tank.team) {
                const d = Math.hypot(h.x - tank.x, h.z - tank.z);
                if (d <= 14.0 && d < bestFreeDist) {
                  bestFreeDist = d;
                  bestFreeNear = h;
                }
              }
            }

            if (bestInd && bestIndDist <= 22.0) {
              targetPos = { x: bestInd.x, z: bestInd.z };
            } else if (bestFreeNear) {
              targetPos = { x: bestFreeNear.x, z: bestFreeNear.z };
            } else if (bestInd && bestIndDist < 55.0) {
              targetPos = { x: bestInd.x, z: bestInd.z };
            } else {
              const distToFront = Math.abs(tank.x - frontX);
              if (!tank.isBreakthrough && distToFront > 20.0) {
                targetPos = { x: frontX - dir * 2.0, z: laneZ };
              } else {
                let bestHex = null;
                let bestHexScore = Infinity;
                for (const h of this.territoryHexes) {
                  if (h.owner === tank.team) continue;
                  const d = Math.hypot(h.x - tank.x, h.z - laneZ);
                  if (d < bestHexScore) {
                    bestHexScore = d;
                    bestHex = h;
                  }
                }
                if (bestHex && bestHexScore < 45.0) {
                  targetPos = { x: bestHex.x, z: Math.max(12.0, Math.min(108.0, bestHex.z * 0.5 + laneZ * 0.5)) };
                } else if (enemyCitadel) {
                  targetPos = { x: enemyCitadel.x, z: Math.max(12.0, Math.min(108.0, laneZ)) };
                  aimPos = { x: enemyCitadel.x, z: enemyCitadel.z };
                  if (Math.hypot(enemyCitadel.x - tank.x, enemyCitadel.z - tank.z) <= 22.0) shouldFire = true;
                }
              }
            }
            }
          } else if (this.isGeneratorSiege && this.generators && this.generators.length > 0) {
            let bestGen = null;
            let bestGenD = 999;
            for (const g of this.generators) {
              if (g.owner !== 'player') {
                const dg = Math.hypot(g.x - tank.x, g.z - tank.z);
                if (dg < bestGenD) { bestGenD = dg; bestGen = g; }
              }
            }
            if (bestGen) {
              targetPos = { x: bestGen.x, z: bestGen.z };
            } else if (this.playerGenerator) {
              targetPos = { x: this.playerGenerator.x, z: this.playerGenerator.z };
            }
          } else {
          if (this.strongpoints) {
            // Priority 1: Uncaptured outposts in tank's assigned frontline sector
            for (const sp of this.strongpoints) {
              if (sp.owner !== tank.team && (sp.sector === assignedSector || !sp.sector)) {
                const d = Math.hypot(sp.x - tank.x, sp.z - tank.z);
                if (d < spDist) { spDist = d; bestSP = sp; }
              }
            }
            // Priority 2: Other uncaptured outposts if assigned sector is completely captured
            if (!bestSP) {
              for (const sp of this.strongpoints) {
                if (sp.owner !== tank.team) {
                  const d = Math.hypot(sp.x - tank.x, sp.z - tank.z);
                  if (d < spDist) { spDist = d; bestSP = sp; }
                }
              }
            }
          }

          if (bestSP) {
            const frontX = this.getSectorFrontlineX(assignedSector);
            const dir = isAllied ? 1 : -1;
            const laneZ = Math.max(12.0, Math.min(108.0, tank.frontlineLaneZ || (bestSP.z + latOff * 0.45)));
            const distToFront = Math.abs(tank.x - frontX);
            if (this.isTerritory && !tank.isBreakthrough && distToFront > 20.0) {
              // March in a broad line along assigned Z-lane to the frontline first
              targetPos = { x: frontX - dir * 2.0, z: laneZ };
            } else {
              targetPos = {
                x: bestSP.x,
                z: Math.max(12.0, Math.min(108.0, bestSP.z * 0.45 + laneZ * 0.55))
              };
            }
            // Check if any hostile defenses or defenders are defending this outpost
            for (const foe of foes) {
              const dFoeToSP = Math.hypot(foe.x - bestSP.x, foe.z - bestSP.z);
              if (dFoeToSP <= (bestSP.radius || 7.5) + 3.0) {
                const dFoe = Math.hypot(foe.x - tank.x, foe.z - tank.z);
                if (dFoe <= 22.0) {
                  aimPos = { x: foe.x, z: foe.z };
                  shouldFire = true;
                  break;
                }
              }
            }
          } else if (enemyCitadel) {
            targetPos = {
              x: enemyCitadel.x,
              z: Math.max(10.0, Math.min(110.0, enemyCitadel.z + latOff))
            };
            aimPos = { x: enemyCitadel.x, z: enemyCitadel.z };
            const dCore = Math.hypot(enemyCitadel.x - tank.x, enemyCitadel.z - tank.z);
            if (dCore <= 22.0) {
              shouldFire = true;
            }
          } else if (this.player && !this.player.dead) {
            // Escort and accompany player in non-citadel combat zones
            if (this.isSurvivalDraft && tank.isAlly) {
              const slotAng = (tank.draftSlotSeed || 1) * 2.15;
              const escortX = this.player.x + Math.cos(slotAng) * 2.8;
              const escortZ = this.player.z + Math.sin(slotAng) * 2.8;
              const dSlot = Math.hypot(escortX - tank.x, escortZ - tank.z);
              if (dSlot > 1.8) {
                targetPos = { x: escortX, z: escortZ };
              }
            } else {
              const dP = Math.hypot(this.player.x - tank.x, this.player.z - tank.z);
              if (dP > 4.5) {
                targetPos = { x: this.player.x, z: this.player.z };
              }
            }
          }
          }
        }
      }

      // Survival Draft full-map combat fallback so allies seek & engage far enemies across large arenas (disabled in Fog of War)
      if (this.isSurvivalDraft && !this.fogOfWar && tank.isAlly && !aimPos && tank.role !== 'support_heal' && tank.role !== 'support_speed' && this.enemies && this.enemies.length > 0) {
        let bestFoe = null;
        let bestFoeDist = Infinity;
        for (const f of this.enemies) {
          if (!f || f.dead) continue;
          const d = Math.hypot(f.x - tank.x, f.z - tank.z);
          if (d < bestFoeDist) {
            bestFoeDist = d;
            bestFoe = f;
          }
        }
        if (bestFoe) {
          targetPos = { x: bestFoe.x, z: bestFoe.z };
          const maxR = tank.range || 13.5;
          if (bestFoeDist <= maxR && this.hasLineOfSight(tank.x, tank.z, bestFoe.x, bestFoe.z, false)) {
            aimPos = { x: bestFoe.x, z: bestFoe.z };
            aimTarget = bestFoe;
            shouldFire = true;
          }
        }
      }

      if (tank.secondaryFireCooldown > 0) {
        tank.secondaryFireCooldown = Math.max(0, tank.secondaryFireCooldown - dt);
      }
      if (tank.activeDetonatorBullet && (tank.activeDetonatorBullet.life <= 0 || tank.activeDetonatorBullet.detonated)) {
        tank.activeDetonatorBullet = null;
      }

      const fixedHull = isTankFixedHull(tank);

      // Frontline Line-Holding Anchor & Cover Spot Selection for Territory War AI
      if (this.isTerritory && !tank.isBreakthrough && !tank.isStationary && (role === 'battle' || role === 'sniper' || role === 'support_net' || role === 'support_heal')) {
        const sector = tank.frontlineSector || (tank.z < 42 ? 'north' : (tank.z > 78 ? 'south' : 'center'));
        const frontX = this.getSectorFrontlineX(sector);
        const dir = isAllied ? 1 : -1;
        const holdX = frontX - dir * 2.0;
        const laneZ = tank.frontlineLaneZ || ((sector === 'north' ? 26.0 : (sector === 'south' ? 94.0 : 60.0)) + (tank.frontlineLateralOffset || 0));
        if (!targetPos) {
          targetPos = { x: holdX, z: Math.max(12.0, Math.min(108.0, laneZ)) };
        }
      }

      // Cover Spot Selection & Tactical Peeking for Territory War AI (Breakthrough waves push without camping cover)
      if (this.isTerritory && this.coverSpots && !tank.isBreakthrough && (role === 'battle' || role === 'sniper' || role === 'support_net' || (role === 'support_heal' && !aimPos))) {
        const sector = tank.frontlineSector || (tank.z < 42 ? 'north' : (tank.z > 78 ? 'south' : 'center'));
        const frontX = this.getSectorFrontlineX(sector);
        const maxBackDist = (role === 'sniper' ? 16.0 : 12.0);
        const foeEngageRange = (role === 'sniper' ? 23.0 : 17.5);
        const isCoverTooFarBack = (cs) => isAllied ? ((frontX - cs.hideX) > maxBackDist) : ((cs.hideX - frontX) > maxBackDist);

        if (tank.assignedCoverSpot) {
          const cs = tank.assignedCoverSpot;
          const intact = cs.wallTiles && cs.wallTiles.some(([wc, wr]) => this.getTile(wc, wr).type !== 'empty');
          if (!intact || cs.occupant !== tank || isCoverTooFarBack(cs)) {
            if (cs.occupant === tank) cs.occupant = null;
            tank.assignedCoverSpot = null;
          }
        }
        if (!tank.assignedCoverSpot) {
          let bestSpot = null;
          let bestDist = 28.0;
          for (const cs of this.coverSpots) {
            if (cs.occupant || cs.team !== tank.team || isCoverTooFarBack(cs)) continue;
            const intact = cs.wallTiles && cs.wallTiles.some(([wc, wr]) => this.getTile(wc, wr).type !== 'empty');
            if (!intact) continue;
            const d = Math.hypot(cs.hideX - tank.x, cs.hideZ - tank.z);
            if (d < bestDist) {
              const hasFoeAhead = foes.some((f) => Math.hypot(f.x - cs.hideX, f.z - cs.hideZ) <= foeEngageRange);
              if (hasFoeAhead) {
                bestDist = d;
                bestSpot = cs;
              }
            }
          }
          if (bestSpot) {
            bestSpot.occupant = tank;
            tank.assignedCoverSpot = bestSpot;
          }
        }
        if (tank.assignedCoverSpot) {
          const cs = tank.assignedCoverSpot;
          const hasFoeInRange = foes.some((f) => Math.hypot(f.x - cs.hideX, f.z - cs.hideZ) <= foeEngageRange);
          if (!hasFoeInRange || isCoverTooFarBack(cs)) {
            cs.occupant = null;
            tank.assignedCoverSpot = null;
          } else if (cs.mode === 'slit') {
            targetPos = { x: cs.hideX, z: cs.hideZ };
          } else if (cs.mode === 'peek') {
            const readyToPeek = (tank.fireCooldown <= 0.14) && (tank.hp >= tank.maxHp * 0.40);
            targetPos = readyToPeek ? { x: cs.peekX, z: cs.peekZ } : { x: cs.hideX, z: cs.hideZ };
          }
        }
      }

      // Cover buff: tanks behind cover deal 300% damage and have 2x fire rate
      tank.inCoverBuff = false;
      if (this.isTerritory && tank.assignedCoverSpot) {
        const cs = tank.assignedCoverSpot;
        if (Math.hypot(tank.x - cs.hideX, tank.z - cs.hideZ) <= 2.4 || Math.hypot(tank.x - cs.peekX, tank.z - cs.peekZ) <= 2.4) {
          tank.inCoverBuff = true;
        }
      }

      // Squad cohesion: groups in Territory War try to stay together by sector
      if (this.isTerritory && !tank.assignedCoverSpot && !tank.isStationary && targetPos && friends.length > 1) {
        let sumX = 0, sumZ = 0, grpCount = 0;
        let nearestFriendD = Infinity;
        for (const f of friends) {
          if (!f || f === tank || f.dead || f.isStationary) continue;
          if (f.frontlineSector && tank.frontlineSector && f.frontlineSector !== tank.frontlineSector) continue;
          const df = Math.hypot(f.x - tank.x, f.z - tank.z);
          if (df < 16.0) {
            sumX += f.x;
            sumZ += f.z;
            grpCount++;
            if (df < nearestFriendD) nearestFriendD = df;
          }
        }
        if (grpCount > 0 && nearestFriendD > 6.5) {
          const cx = sumX / grpCount;
          const cz = sumZ / grpCount;
          targetPos = {
            x: targetPos.x * 0.78 + cx * 0.22,
            z: targetPos.z * 0.78 + cz * 0.22
          };
        }
      }

      // Turret rotation & Firing
      if (aimPos && this.isTerritory && tank.assignedCoverSpot && tank.assignedCoverSpot.mode === 'slit') {
        const slitFwd = tank.assignedCoverSpot.dirX === -1 ? Math.PI : 0;
        const angToAim = Math.atan2(aimPos.z - tank.z, aimPos.x - tank.x);
        if (Math.abs(angleDiff(angToAim, slitFwd)) > Math.PI / 3) {
          shouldFire = false;
        }
      }
      if (aimPos) {
        const aimAngle = Math.atan2(aimPos.z - tank.z, aimPos.x - tank.x);
        const wType = (tank.def && tank.def.weaponType) || 'cannon';
        const detonatorBusy = wType === 'detonator_cannon' && !!tank.activeDetonatorBullet;
        let aligned = false;
        if (fixedHull) {
          const distToAim = Math.hypot(aimPos.x - tank.x, aimPos.z - tank.z);
          if (shouldFire || distToAim <= (tank.range || 12.5) * 0.85) {
            tank.bodyAngle = rotateToward(tank.bodyAngle, aimAngle, 6.2 * dt);
            if (distToAim <= (tank.range || 12.5) * 0.85) targetPos = null;
          }
          tank.turretAngle = tank.bodyAngle;
          aligned = Math.abs(angleDiff(tank.bodyAngle, aimAngle)) < 0.34;
        } else {
          tank.turretAngle = rotateToward(tank.turretAngle, aimAngle, 6.0 * dt);
          aligned = Math.abs(angleDiff(tank.turretAngle, aimAngle)) < 0.42;
        }
        if (shouldFire && aligned && !detonatorBusy) {
          if (wType === 'sniper_rifle') {
            if (tank.inCoverBuff) {
              if (tank.sniperCoverShotsLeft === undefined) tank.sniperCoverShotsLeft = 15;
              if (tank.sniperCoverShotsLeft <= 0 && (tank.sniperCharge || 0) < 3.0) {
                tank.sniperCharge = (tank.sniperCharge || 0) + dt * 1.5;
              } else if (tank.fireCooldown <= 0) {
                if (tank.sniperCoverShotsLeft <= 0) tank.sniperCoverShotsLeft = 15;
                tank.sniperCharge = 0;
                tank.sniperCoverShotsLeft--;
                tank.fireCooldown = tank.sniperCoverShotsLeft > 0 ? 0.4 : 3.0;
                this.fireTankWeapon(tank, aimPos.x, aimPos.z, { sniperTarget: aimTarget });
              }
            } else if (tank.fireCooldown <= 0) {
              tank.sniperCharge = (tank.sniperCharge || 0) + dt;
              if (tank.sniperCharge >= 3.0) {
                tank.sniperCharge = 0;
                tank.fireCooldown = 1.0 / (tank.fireRate || 0.5);
                this.fireTankWeapon(tank, aimPos.x, aimPos.z, { sniperTarget: aimTarget });
              }
            }
          } else if (tank.fireCooldown <= 0) {
            tank.fireCooldown = 1.0 / (tank.fireRate || 1.2);
            this.fireTankWeapon(tank, aimPos.x, aimPos.z);
            if (this.isCoop && this.game.net && (this.game.net.isHost || !this.isCoopGuest())) {
              this.broadcastUnitFire(tank, aimPos.x, aimPos.z);
            }
          }
        } else if (wType === 'sniper_rifle') {
          tank.sniperCharge = 0;
        }
        if (shouldFire && aligned && tank.secondaryFireRate > 0 && tank.secondaryFireCooldown <= 0) {
          tank.secondaryFireCooldown = 1.0 / tank.secondaryFireRate;
          this.fireTankWeapon(tank, aimPos.x, aimPos.z, { slot: 'secondary' });
        }
      } else {
        tank.turretAngle = fixedHull ? tank.bodyAngle : rotateToward(tank.turretAngle, tank.bodyAngle, 4.0 * dt);
      }

      // Movement steering & obstacle avoidance
      if (tank.netStuckTimer > 0) return; // Immobilized by net!

      // Tanks in Territory War always stop before shooting (excluding player)
      if (this.isTerritory && !tank.isPlayer && !tank.isStationary) {
        const isChargingOrFiring = (shouldFire && aimPos) || ((tank.weaponType === 'sniper_rifle') && ((tank.sniperCharge || 0) > 0 || (tank.inCoverBuff && aimPos)));
        if (isChargingOrFiring) {
          targetPos = null;
          tank.vx = 0;
          tank.vz = 0;
        }
      }

      if (targetPos) {
        const toTargetAng = Math.atan2(targetPos.z - tank.z, targetPos.x - tank.x);
        let moveAngle = toTargetAng;

        // Dynamic stuck detection watchdog: if tank is blocked, apply unstuck deflection
        if (tank.lastMoveX !== undefined && tank.lastMoveZ !== undefined) {
          const moveDelta = Math.hypot(tank.x - tank.lastMoveX, tank.z - tank.lastMoveZ);
          if (moveDelta < 0.3 * dt) {
            tank.stuckTimer = (tank.stuckTimer || 0) + dt;
          } else {
            tank.stuckTimer = 0;
          }
        }
        tank.lastMoveX = tank.x;
        tank.lastMoveZ = tank.z;

        if (tank.stuckTimer > 0.6) {
          const seed = (typeof tank.id === 'string') ? tank.id.charCodeAt(tank.id.length - 1) : 1;
          const deflect = (seed % 2 === 0 ? 1.35 : -1.35);
          moveAngle = toTargetAng + deflect;
          if (tank.stuckTimer > 2.0) tank.stuckTimer = 0;
        } else {
          // Obstacle avoidance probe: check 1.6 tiles ahead
          const probeDist = 1.6;
          const probeC = Math.floor(tank.x + Math.cos(toTargetAng) * probeDist);
          const probeR = Math.floor(tank.z + Math.sin(toTargetAng) * probeDist);
          const probeTile = this.getTile(probeC, probeR);

          if (this.isSolidForTank(probeTile.type)) {
            // If destructible brick/crate, blast it to clear passage!
            if ((probeTile.type === 'brick' || probeTile.type === 'crate') && tank.fireCooldown <= 0) {
              tank.turretAngle = toTargetAng;
              tank.fireCooldown = 1.0 / (tank.fireRate || 1.2);
              this.fireTankWeapon(tank, probeC + 0.5, probeR + 0.5);
              if (this.isCoop && this.game.net && (this.game.net.isHost || !this.isCoopGuest())) {
                this.broadcastUnitFire(tank, probeC + 0.5, probeR + 0.5);
              }
            }
            // Steer around obstacle: try +50 or -50 deg
            const steerRightC = Math.floor(tank.x + Math.cos(toTargetAng + 0.88) * probeDist);
            const steerRightR = Math.floor(tank.z + Math.sin(toTargetAng + 0.88) * probeDist);
            if (!this.isSolidForTank(this.getTile(steerRightC, steerRightR).type)) {
              moveAngle = toTargetAng + 0.88;
            } else {
              moveAngle = toTargetAng - 0.88;
            }
          }
        }

        tank.bodyAngle = rotateToward(tank.bodyAngle, moveAngle, 4.5 * dt);
        const teamSpd = this.getTeamBuff ? this.getTeamBuff(tank, 'speedMult') : 1.0;
        const effSpeed = (tank.baseSpeed || 3.0) * (tank.speedBoostTimer > 0 ? 1.4 : 1.0) * (tank.netSlowTimer > 0 ? 0.35 : 1.0) * teamSpd;
        const mx = Math.cos(moveAngle);
        const mz = Math.sin(moveAngle);
        this.moveTank(tank, mx * effSpeed, mz * effSpeed, dt);
      }
    }

    getTile(c, r) {
      if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) {
        return { type: 'steel', hp: 9999, maxHp: 9999 };
      }
      return this.grid[r][c];
    }

    getSectorFrontlineX(sector) {
      const twCols = this.cols || 250;
      let maxAlliedX = twCols * 0.24;
      let minEnemyX = twCols * 0.76;
      if (this.territoryHexes && this.territoryHexes.length > 0) {
        let foundBlue = false;
        let foundRed = false;
        let blueMax = twCols * 0.08;
        let redMin = twCols * 0.92;
        for (const h of this.territoryHexes) {
          if (sector && h.sector !== sector) continue;
          if (h.owner === 'player') {
            foundBlue = true;
            if (h.x > blueMax) blueMax = h.x;
          } else if (h.owner === 'enemy') {
            foundRed = true;
            if (h.x < redMin) redMin = h.x;
          }
        }
        if (foundBlue) maxAlliedX = blueMax;
        if (foundRed) minEnemyX = redMin;
        return (maxAlliedX + minEnemyX) * 0.5;
      }
      if (this.strongpoints) {
        for (const sp of this.strongpoints) {
          if (sp.sector && sector && sp.sector !== sector) continue;
          if (sp.owner === 'player') maxAlliedX = Math.max(maxAlliedX, sp.x);
          else if (sp.owner === 'enemy') minEnemyX = Math.min(minEnemyX, sp.x);
        }
      }
      return (maxAlliedX + minEnemyX) * 0.5;
    }

    buildTerritoryCover(tank) {
      if (!tank || !this.grid) return false;
      const dir = tank.team === 'player' ? 1 : -1;
      const buildType = (tank.def && tank.def.buildType) || 'peek_wall';
      const cx = Math.max(4, Math.min(this.cols - 5, Math.round(tank.x + dir * 2.5)));
      const cz = Math.max(4, Math.min(this.rows - 5, Math.round(tank.z)));
      return this.buildTerritoryCoverAt(cx, cz, tank.team, buildType, false);
    }

    buildTerritoryCoverAt(cx, cz, team, buildType = 'peek_wall', silent = false) {
      if (!this.grid) return false;
      const dir = team === 'player' ? 1 : -1;

      if (!this.coverSpots) this.coverSpots = [];
      const allTanks = [this.player, ...(this.allies || []), ...(this.enemies || [])].filter((t) => t && !t.dead);
      const isTileClear = (c, r) => {
        if (c < 2 || c >= this.cols - 2 || r < 2 || r >= this.rows - 2) return false;
        if (this.getTile(c, r).type !== 'empty') return false;
        return !allTanks.some((t) => Math.hypot(t.x - (c + 0.5), t.z - (r + 0.5)) < 1.15);
      };

      if (buildType === 'pillbox_slit') {
        const fx = cx + dir;
        const needed = [[fx, cz], [cx, cz - 1], [cx, cz + 1]];
        if (!needed.every(([c, r]) => isTileClear(c, r)) || !isTileClear(cx, cz)) return false;

        this.grid[cz][fx] = { type: 'slit_cover', hp: 2500, maxHp: 2500, team, dirX: dir };
        this.grid[cz - 1][cx] = { type: 'brick', hp: 2500, maxHp: 2500 };
        this.grid[cz + 1][cx] = { type: 'brick', hp: 2500, maxHp: 2500 };

        this.coverSpots.push({
          id: `cov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          team,
          mode: 'slit',
          hideX: cx + 0.5 - dir * 0.15,
          hideZ: cz + 0.5,
          peekX: cx + 0.5 - dir * 0.15,
          peekZ: cz + 0.5,
          dirX: dir,
          wallTiles: [[fx, cz], [cx, cz - 1], [cx, cz + 1]],
          occupant: null
        });
        if (!silent) {
          this.addTextPopup(fx + 0.5, cz + 0.5, 'BUNKER BUILT!', '#fbbf24');
          this.addParticles(fx + 0.5, 0.5, cz + 0.5, 14, '#fbbf24', 4.2, 0.14, 7, 0.9);
        }
        return true;
      }

      const wx = cx + dir;
      const wallTiles = [[wx, cz - 1], [wx, cz], [wx, cz + 1]];
      if (!wallTiles.every(([c, r]) => isTileClear(c, r))) return false;
      for (const [c, r] of wallTiles) {
        this.grid[r][c] = { type: 'brick', hp: 2500, maxHp: 2500 };
      }
      const hideX = cx + 0.5 - dir * 0.2;
      const peekX = wx + 0.5 - dir * 0.85;
      if (!this.isSolidForTank(this.getTile(Math.floor(hideX), cz - 1).type)) {
        this.coverSpots.push({
          id: `cov_${Date.now()}_t_${Math.random().toString(36).slice(2, 5)}`,
          team,
          mode: 'peek',
          hideX,
          hideZ: (cz - 1) + 0.5,
          peekX,
          peekZ: Math.max(2.5, (cz - 2) + 0.5),
          dirX: dir,
          wallTiles,
          occupant: null
        });
      }
      if (!this.isSolidForTank(this.getTile(Math.floor(hideX), cz + 1).type)) {
        this.coverSpots.push({
          id: `cov_${Date.now()}_b_${Math.random().toString(36).slice(2, 5)}`,
          team,
          mode: 'peek',
          hideX,
          hideZ: (cz + 1) + 0.5,
          peekX,
          peekZ: Math.min(this.rows - 2.5, (cz + 2) + 0.5),
          dirX: dir,
          wallTiles,
          occupant: null
        });
      }
      if (!silent) {
        this.addTextPopup(wx + 0.5, cz + 0.5, 'COVER BUILT!', '#94a3b8');
        this.addParticles(wx + 0.5, 0.5, cz + 0.5, 14, '#94a3b8', 4.2, 0.14, 7, 0.9);
      }
      return true;
    }

    isTankInCover(tank) {
      if (!tank) return false;
      if (tank.inCoverBuff) return true;
      const c = Math.floor(tank.x);
      const r = Math.floor(tank.z);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const t = this.getTile(c + dc, r + dr).type;
          if (t === 'brick' || t === 'steel' || t === 'crate' || t === 'slit_cover') {
            if (Math.hypot((c + dc + 0.5) - tank.x, (r + dr + 0.5) - tank.z) <= 1.35) {
              return true;
            }
          }
        }
      }
      return false;
    }

    isTargetBehindCover(shooter, target) {
      if (!shooter || !target) return false;
      if (target.inCoverBuff) return true;
      const shooterTeam = shooter.team || (shooter.isPlayer || shooter.isAlly ? 'player' : null);
      return !this.hasLineOfSight(shooter.x, shooter.z, target.x, target.z, false, shooterTeam);
    }

    isSolidForTank(type) {
      return type !== 'empty';
    }

    isSolidForBullet(type) {
      // Bullets fly over water trenches!
      return type !== 'empty' && type !== 'water';
    }

    // Multi-source BFS from all alive, non-downed players/teammates so AI navigates toward the nearest active target
    computeBFS() {
      if (this.isTerritory) return;
      const dist = Array.from({ length: this.rows }, () => new Int16Array(this.cols).fill(999));
      const sources = [];
      if (this.player && !this.player.dead && !this.player.downed && !(this.player.invisibleTimer > 0)) {
        sources.push(this.player);
      }
      if (this.remotePlayers) {
        for (const rp of this.remotePlayers.values()) {
          if (rp && rp.isTeammate && !rp.dead && !rp.downed && !(rp.invisibleTimer > 0)) {
            sources.push(rp);
          }
        }
      }
      if (!this.isTerritory && this.allies && this.allies.length > 0) {
        for (const al of this.allies) {
          if (al && !al.dead && !al.isStationary && !(al.invisibleTimer > 0)) {
            sources.push(al);
          }
        }
      }
        if (sources.length === 0) {
        this.bfsDist = dist;
        this.openBfsDist = Array.from({ length: this.rows }, () => new Int32Array(this.cols).fill(9999));
        return;
      }
      const q = [];
      const openDist = Array.from({ length: this.rows }, () => new Int32Array(this.cols).fill(9999));
      const openQ = [];
      for (const src of sources) {
        const pr = Math.floor(src.z);
        const pc = Math.floor(src.x);
        if (pr >= 0 && pr < this.rows && pc >= 0 && pc < this.cols) {
          if (dist[pr][pc] > 0) {
            dist[pr][pc] = 0;
            q.push([pr, pc]);
          }
          if (openDist[pr][pc] > 0) {
            openDist[pr][pc] = 0;
            openQ.push([pr, pc]);
          }
        }
      }
      if (q.length === 0) {
        this.bfsDist = dist;
        this.openBfsDist = openDist;
        return;
      }
      let head = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      while (head < q.length) {
        const [r, c] = q[head++];
        const nextD = dist[r][c] + 1;
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= this.rows || nc < 0 || nc >= this.cols) continue;
          const t = this.grid[nr][nc].type;
          // Allow pathing through open tiles or destructible bricks/crates (weighted slightly higher)
          const passable = t === 'empty' || t === 'brick' || t === 'crate';
          if (!passable) continue;
          const stepCost = t === 'empty' ? nextD : nextD + 3;
          if (stepCost < dist[nr][nc]) {
            dist[nr][nc] = stepCost;
            q.push([nr, nc]);
          }
        }
      }
      this.bfsDist = dist;

      let openHead = 0;
      while (openHead < openQ.length) {
        const [r, c] = openQ[openHead++];
        const nextD = openDist[r][c] + 1;
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= this.rows || nc < 0 || nc >= this.cols) continue;
          const t = this.grid[nr][nc].type;
          if (t !== 'empty') continue;
          if (nextD < openDist[nr][nc]) {
            openDist[nr][nc] = nextD;
            openQ.push([nr, nc]);
          }
        }
      }
      this.openBfsDist = openDist;
    }

    hasLineOfSight(x1, z1, x2, z2, allowDestructible = false, friendlyTeam = null) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const dist = Math.hypot(dx, dz);
      const steps = Math.ceil(dist / 0.22);
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const c = Math.floor(x1 + dx * t);
        const r = Math.floor(z1 + dz * t);
        const tile = this.getTile(c, r);
        if (!this.isSolidForBullet(tile.type)) continue;
        if (tile.type === 'slit_cover' && friendlyTeam) {
          const fNorm = (friendlyTeam === 'red' || friendlyTeam === 'player' || friendlyTeam === 'ally') ? 'player' : 'enemy';
          const tNorm = (tile.team === 'red' || tile.team === 'player' || tile.team === 'ally') ? 'player' : 'enemy';
          if (fNorm === tNorm) {
            const slitFwd = tile.dirX === -1 ? Math.PI : 0;
            if (Math.abs(angleDiff(Math.atan2(dz, dx), slitFwd)) <= Math.PI / 3) {
              continue;
            }
          }
        }
        if (allowDestructible && (tile.type === 'brick' || tile.type === 'crate' || tile.type === 'barrel')) {
          continue;
        }
        return false;
      }
      return true;
    }

    clampMuzzleToWall(sx, sz, ex, ez, friendlyTeam = null) {
      const dx = ex - sx;
      const dz = ez - sz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.0001) return { x: ex, z: ez };
      const steps = Math.max(4, Math.ceil(dist / 0.05));
      let lastValidX = sx;
      let lastValidZ = sz;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const px = sx + dx * t;
        const pz = sz + dz * t;
        const tile = this.getTile(Math.floor(px), Math.floor(pz));
        if (this.isSolidForBullet(tile.type)) {
          if (tile.type === 'slit_cover' && friendlyTeam) {
            const fNorm = (friendlyTeam === 'red' || friendlyTeam === 'player' || friendlyTeam === 'ally') ? 'player' : 'enemy';
            const tNorm = (tile.team === 'red' || tile.team === 'player' || tile.team === 'ally') ? 'player' : 'enemy';
            if (fNorm === tNorm) {
              lastValidX = px;
              lastValidZ = pz;
              continue;
            }
          }
          return { x: lastValidX, z: lastValidZ };
        }
        lastValidX = px;
        lastValidZ = pz;
      }
      return { x: ex, z: ez };
    }

    isPathClearForRay(sx, sz, angle, maxDist) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const steps = Math.max(1, Math.ceil(maxDist / 0.25));
      for (let i = 1; i <= steps; i++) {
        const d = (i / steps) * maxDist;
        const tile = this.getTile(Math.floor(sx + cos * d), Math.floor(sz + sin * d));
        if (this.isSolidForBullet(tile.type)) return false;
      }
      return true;
    }

    addLightFlash(x, z, r, g, b, radius) {
      if (radius >= this.dynLight.radius) {
        this.dynLight = { x, y: 0.9, z, r, g, b, radius };
      }
    }

    addParticles(x, y, z, count, colorHex, speed = 4.0, size = 0.14, gravity = 11.0, emissive = 0.0, isTracer = false) {
      if (this.isSimulator) return;
      if (this.isTerritory && this.particles.length >= 280) return;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.3 + Math.random() * 0.7) * speed;
        this.particles.push({
          x,
          y,
          z,
          vx: Math.cos(ang) * spd,
          vy: (0.4 + Math.random() * 0.85) * speed * 0.85,
          vz: Math.sin(ang) * spd,
          size: size * (0.7 + Math.random() * 0.6),
          angle: Math.random() * Math.PI * 2,
          color: colorHex,
          gravity,
          emissive,
          isTracer: !!isTracer,
          life: 0.45 + Math.random() * 0.45,
          maxLife: 0.9
        });
      }
    }

    addTextPopup(x, z, text, color = '#ffcc33') {
      this.floatingTexts.push({ x, y: 0.95, z, text, color, life: 0.95 });
    }

    damageTile(c, r, dmg, fromNet = false) {
      const tile = this.getTile(c, r);
      if (tile.type === 'brick' || tile.type === 'crate' || tile.type === 'barrel') {
        tile.hp -= dmg;
        const wx = c + 0.5;
        const wz = r + 0.5;
        if (tile.hp <= 0) {
          const oldType = tile.type;
          tile.type = 'empty';
          tile.hp = 0;
          const key = `${c},${r}`;
          if (!this.destroyedTilesSet) this.destroyedTilesSet = new Set();
          if (!this.destroyedTilesList) this.destroyedTilesList = [];
          if (!this.destroyedTilesSet.has(key)) {
            this.destroyedTilesSet.add(key);
            this.destroyedTilesList.push([c, r]);
          }
          this.computeBFS();

          if (!fromNet && (this.isDuel || this.isCoop) && this.game && this.game.net && typeof this.game.net.send === 'function') {
            this.game.net.send({
              type: 'tile_destroy',
              c,
              r,
              oldType
            });
          }

          if (oldType === 'barrel') {
            this.triggerExplosion(wx, wz, 2.35, 78, true);
          } else if (oldType === 'crate') {
            if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.breakBlock === 'function') window.BTW.Audio.breakBlock();
            this.addParticles(wx, 0.4, wz, 11, '#b88142', 4.5, 0.16, 13);
            this.spawnCrateLoot(wx, wz);
          } else {
            if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.breakBlock === 'function') window.BTW.Audio.breakBlock();
            let debrisColor = '#bd4c37';
            if (this.biome === 'ice') debrisColor = '#66ccff';
            else if (this.biome === 'desert') debrisColor = '#e0a855';
            else if (this.biome === 'volcano') debrisColor = '#ff4411';
            else if (this.biome === 'cyber') debrisColor = '#00ffee';
            this.addParticles(wx, 0.45, wz, 12, debrisColor, 4.8, 0.17, 14);
          }
        } else {
          let chipColor = '#c4513b';
          if (tile.type === 'crate') chipColor = '#b88142';
          else if (this.biome === 'ice') chipColor = '#88ddff';
          else if (this.biome === 'desert') chipColor = '#f0c27b';
          else if (this.biome === 'volcano') chipColor = '#ff7733';
          else if (this.biome === 'cyber') chipColor = '#33d6ff';
          this.addParticles(wx, 0.45, wz, 4, chipColor, 2.8, 0.11, 12);
        }
      } else if (tile.type === 'steel' || tile.type === 'gate') {
        this.addParticles(c + 0.5, 0.45, r + 0.5, 3, '#ffee88', 3.0, 0.08, 8, 0.9);
      }
    }

    applyTileDestroy(c, r, oldType) {
      const tile = this.getTile(c, r);
      if (tile && tile.type !== 'empty') {
        this.damageTile(c, r, 99999, true);
      }
    }

    spawnCrateLoot(x, z) {
      if (this.isCoopGuest()) return;
      const roll = Math.random();
      if (roll < 0.52) {
        const baseCrateCoins = 15 + Math.floor(Math.random() * 16);
        const crateCoins = (!this.isDuel && !this.isTerritory && !this.isSurvival) ? Math.max(1, Math.round(baseCrateCoins * 0.5)) : baseCrateCoins;
        this.spawnCoins(x, z, crateCoins);
      } else if (roll < 0.80) {
        this.createPickup('medkit', x, z);
      } else if (roll < 0.92) {
        this.createPickup('shield', x, z);
      } else {
        this.createPickup('mine_pack', x, z);
      }
    }

    spawnCoins(x, z, totalValue) {
      if (this.isCoopGuest()) return;
      const count = Math.min(4, Math.max(1, Math.round(totalValue / 12)));
      const perCoin = Math.max(1, Math.round(totalValue / count));
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = count === 1 ? 0 : 0.18 + Math.random() * 0.24;
        this.createPickup(
          'coin',
          x + Math.cos(ang) * dist,
          z + Math.sin(ang) * dist,
          { value: perCoin, bob: Math.random() * 6 }
        );
      }
    }

    triggerExplosion(x, z, radius, maxDamage, isBig = false, opts = null) {
      window.BTW.Audio.explode(isBig);
      this.shake = Math.max(this.shake, isBig ? 0.45 : 0.25);
      this.addLightFlash(x, z, 1.0, 0.58, 0.18, isBig ? 7.5 : 5.0);
      this.scorchMarks.push({ x, z, size: isBig ? 1.65 : 1.15 });
      if (this.scorchMarks.length > 40) this.scorchMarks.shift();

      this.addParticles(x, 0.35, z, isBig ? 22 : 13, '#ff8822', isBig ? 6.8 : 4.8, 0.22, 9, 0.95);
      this.addParticles(x, 0.45, z, isBig ? 14 : 8, '#ffdd44', isBig ? 5.2 : 3.8, 0.16, 6, 1.0);
      this.addParticles(x, 0.30, z, isBig ? 12 : 6, '#383838', 3.4, 0.20, 4, 0.0);

      if (!Number.isFinite(maxDamage) || maxDamage <= 0) return;

      // Damage tiles in radius
      const minC = Math.floor(x - radius);
      const maxC = Math.floor(x + radius);
      const minR = Math.floor(z - radius);
      const maxR = Math.floor(z + radius);
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const d = Math.hypot(c + 0.5 - x, r + 0.5 - z);
          if (d <= radius) {
            const tile = this.getTile(c, r);
            if (tile.type === 'brick' || tile.type === 'crate' || tile.type === 'barrel') {
              this.damageTile(c, r, maxDamage * (1 - d / (radius + 0.5)));
            }
          }
        }
      }

      const shooterTank = opts && opts.shooterTank ? opts.shooterTank : null;
      const shooterId = opts && opts.shooterId !== undefined ? opts.shooterId : (shooterTank ? shooterTank.id : null);
      const owner = opts && opts.owner ? opts.owner : null;

      // Damage tanks in radius (deduplicated via Set for Duel)
      const alliesList = [this.player, ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : [])].filter(Boolean);
      const allTanks = Array.from(new Set([...alliesList, ...(this.allies || []), ...this.enemies].filter(Boolean)));
      for (const t of allTanks) {
        if (!t || t.dead || t.downed) continue;
        if (shooterTank && t === shooterTank) continue;
        if (shooterId != null && t.id === shooterId) continue;
        if (this.isSimulator && shooterTank && shooterTank.team && t.team && shooterTank.team === t.team) continue;
        const isTargetAlly = t.isPlayer || t.isTeammate || t.team === 'player' || !!t.isAlly;
        const isShooterAlly = (shooterTank && (shooterTank.isPlayer || shooterTank.isTeammate || shooterTank.team === 'player' || shooterTank.isAlly)) || owner === 'player';
        if (isShooterAlly && isTargetAlly) continue; // No friendly fire between allies
        if (!isShooterAlly && !isTargetAlly && (owner === 'enemy' || (shooterTank && shooterTank.team === 'enemy'))) continue; // No friendly fire between enemies

        const d = Math.hypot(t.x - x, t.z - z);
        const maxRange = radius + t.radius;
        if (d <= maxRange) {
          const falloff = 1.0 - 0.75 * Math.min(1, d / Math.max(0.001, maxRange));
          const mult = (t.isPlayer && !this.isDuel) ? 0.65 : 1.0;
          const rawAoE = maxDamage * falloff * mult;
          const aoeDmg = +(rawAoE.toFixed(4));
          this.damageTank(t, aoeDmg, shooterTank, {
            isBallistic: !!(opts && opts.isBallistic),
            isSharp: !!(opts && opts.isSharp)
          });
        }
      }

      if (this.isGeneratorSiege && this.playerGenerator && this.playerGenerator.hp > 0 && owner !== 'player') {
        const dCore = Math.hypot(x - this.playerGenerator.x, z - this.playerGenerator.z);
        const maxRange = radius + (this.playerGenerator.radius || 2.2);
        if (dCore <= maxRange) {
          const falloff = 1.0 - 0.75 * Math.min(1, dCore / Math.max(0.001, maxRange));
          const dmg = Math.round(maxDamage * falloff);
          this.playerGenerator.hp = Math.max(0, this.playerGenerator.hp - dmg);
          this.addTextPopup(this.playerGenerator.x, this.playerGenerator.z, `-${dmg}`, '#33ccff');
        }
      }

      if (this.isTerritory) {
        if (this.enemyCore && this.enemyCore.hp > 0 && owner !== 'enemy') {
          const dCore = Math.hypot(x - this.enemyCore.x, z - this.enemyCore.z);
          const maxRange = radius + (this.enemyCore.radius || 2.8);
          if (dCore <= maxRange) {
            const falloff = 1.0 - 0.75 * Math.min(1, dCore / Math.max(0.001, maxRange));
            const dmg = Math.round(maxDamage * falloff);
            this.enemyCore.hp = Math.max(0, this.enemyCore.hp - dmg);
            this.addTextPopup(this.enemyCore.x, this.enemyCore.z, `-${dmg}`, '#ff4444');
            if (this.isCoopGuest() && this.game && this.game.net) {
              this.game.net.send({ type: 'enemy_hit', enemyId: 'enemy_core', damage: dmg });
            }
          }
        }
        if (this.alliedCore && this.alliedCore.hp > 0 && owner !== 'player') {
          const dCore = Math.hypot(x - this.alliedCore.x, z - this.alliedCore.z);
          const maxRange = radius + (this.alliedCore.radius || 2.8);
          if (dCore <= maxRange) {
            const falloff = 1.0 - 0.75 * Math.min(1, dCore / Math.max(0.001, maxRange));
            const dmg = Math.round(maxDamage * falloff);
            this.alliedCore.hp = Math.max(0, this.alliedCore.hp - dmg);
            this.addTextPopup(this.alliedCore.x, this.alliedCore.z, `-${dmg}`, '#33ccff');
          }
        }
      }
    }

    damageTank(tank, amount, shooterTank = null, hitOpts = null) {
      if (!tank || tank.dead || tank.downed) return;
      if (shooterTank) {
        tank.lastAttacker = shooterTank;
        if (shooterTank !== tank) {
          tank.lastHitAngle = Math.atan2(shooterTank.z - tank.z, shooterTank.x - tank.x);
          tank.lastHitAlertTimer = 2.4;
        }
      }
      if (this.isSimulator && this.game && this.game.simulator) {
        this.game.simulator.standoffTimer = 0;
      }
      if (tank.shieldTimer > 0) {
        this.addParticles(tank.x, 0.45, tank.z, 5, '#33f0ff', 3.2, 0.10, 8, 0.9);
        window.BTW.Audio.ricochet();
        return;
      }
      if (this.isCoopGuest() && !tank.isPlayer && !tank.isTeammate) {
        tank.flash = 0.11;
        window.BTW.Audio.hitArmor();
        if (this.game && this.game.net && typeof this.game.net.send === 'function') {
          this.game.net.send({
            type: 'enemy_hit',
            enemyId: tank.id,
            damage: +Number(amount).toFixed(2)
          });
        }
        return;
      }
      let dmg = Number(amount);
      if (!Number.isFinite(dmg) || dmg <= 0) return;
      if (shooterTank && shooterTank.potionWeakenTimer > 0 && !(hitOpts && hitOpts.isSelfRecoil)) {
        dmg = +(dmg * 0.50).toFixed(2);
      }
      const preMitigationDmg = dmg;
      if (tank.inCoverBuff && !(hitOpts && hitOpts.isSelfRecoil)) {
        dmg = +(dmg * 0.45).toFixed(2);
      }
      const isSharpHit = !!(hitOpts && hitOpts.isSharp) || !!(shooterTank && shooterTank.effects && shooterTank.effects.has('Sharp'));
      if (tank.damageReduction > 0) {
        const effDR = isSharpHit ? (tank.damageReduction * 0.5) : tank.damageReduction;
        dmg = +(dmg * (1 - Math.min(0.85, effDR))).toFixed(2);
      }
      if (hitOpts && hitOpts.isBallistic && tank.effects && tank.effects.has('Top Plating')) {
        dmg = +(dmg * 0.25).toFixed(2);
      }
      let mitigatedDmg = Math.max(0, preMitigationDmg - dmg);
      tank.regenOutOfCombatTimer = 0;
      if (tank.overage > 0) {
        const absorbed = Math.min(tank.overage, dmg);
        mitigatedDmg += absorbed;
        tank.overage = +(tank.overage - absorbed).toFixed(4);
        const rem = dmg - absorbed;
        if (rem > 0) tank.hp = Math.max(0, +(tank.hp - rem).toFixed(4));
      } else {
        tank.hp = Math.max(0, +(tank.hp - dmg).toFixed(4));
      }
      if (!this.isSimulator && this.game && typeof this.game.recordAiTankStat === 'function') {
        if (tank.isPlayer) {
          if (dmg >= 1) this.game.recordAiTankStat('damageTaken', dmg);
          if (mitigatedDmg >= 0.5) this.game.recordAiTankStat('damageReduced', Math.max(1, Math.round(mitigatedDmg)));
        }
        if (shooterTank && shooterTank.isPlayer && shooterTank !== tank && !tank.isPlayer && !tank.isTeammate && !tank.isAlly) {
          if (dmg >= 1) this.game.recordAiTankStat('damageDealt', dmg);
        }
      }
      if (tank.hp <= 0.0001) tank.hp = 0;
      tank.flash = 0.11;
      window.BTW.Audio.hitArmor();
      const dmgTxt = Number.isInteger(dmg) ? String(dmg) : String(+dmg.toFixed(2));
      const isFriendlyUnit = tank.isPlayer || tank.isTeammate || tank.isAlly || tank.team === 'player';
      this.addTextPopup(tank.x, tank.z, `-${dmgTxt}`, isFriendlyUnit ? '#ff5555' : '#ffdd55');

      if (this.isDuel && (tank.isRemoteOpponent || tank.isOpponent) && this.game && this.game.net && typeof this.game.net.send === 'function') {
        this.game.net.send({
          type: 'player_hit',
          targetId: tank.id,
          damage: +dmg.toFixed(2)
        });
      }

      if (tank.hp <= 0) {
        tank.hp = 0;
        if (tank.assignedCoverSpot && tank.assignedCoverSpot.occupant === tank) {
          tank.assignedCoverSpot.occupant = null;
          tank.assignedCoverSpot = null;
        }
        if (this.onKillEffects && shooterTank && shooterTank !== tank) {
          this.onKillEffects(shooterTank);
        }
        if (this.pendingShots && this.pendingShots.length > 0) {
          this.pendingShots = this.pendingShots.filter((ps) => ps.tank !== tank);
        }
        if (this.isCoop && !this.isTerritory && (tank.isPlayer || tank.isTeammate)) {
          tank.downed = true;
          this.shake = Math.max(this.shake, 0.32);
          window.BTW.Audio.explode(false);
          this.addLightFlash(tank.x, tank.z, 1.0, 0.5, 0.15, 5.0);
          this.addParticles(tank.x, 0.35, tank.z, 16, tank.def.hullColor, 4.8, 0.18, 10, 0.0);
          this.addTextPopup(tank.x, tank.z, tank.isPlayer ? 'YOU ARE DOWNED!' : 'ALLY DOWNED!', '#ff4444');
          return;
        }

        if (this.isTerritory && (tank.isPlayer || tank.isTeammate)) {
          tank.dead = true;
          tank.downed = false;
          if (tank.isPlayer || tank === this.player) {
            this.playerRespawnTimer = 5.0;
            const best = this.findBestPlayerRespawn();
            this.respawnPos = { x: best.x, z: best.z };
            this.respawnTargetName = best.name;
          }
          this.shake = Math.max(this.shake, 0.45);
          window.BTW.Audio.explode(true);
          this.addLightFlash(tank.x, tank.z, 1.0, 0.5, 0.15, 6.5);
          this.scorchMarks.push({ x: tank.x, z: tank.z, size: 1.5 });
          const hullCol = (tank.def && tank.def.hullColor) || '#4cd964';
          this.addParticles(tank.x, 0.35, tank.z, 22, hullCol, 5.8, 0.20, 12, 0.0);
          this.addParticles(tank.x, 0.45, tank.z, 16, '#ff7722', 6.2, 0.22, 8, 0.95);
          this.addTextPopup(tank.x, tank.z, 'TANK DESTROYED - REINFORCING...', '#ff4444');
          return;
        }

        tank.dead = true;
        this.shake = Math.max(this.shake, tank.isBoss ? 0.65 : 0.32);
        window.BTW.Audio.explode(true);
        this.addLightFlash(tank.x, tank.z, 1.0, 0.5, 0.15, 6.5);
        this.scorchMarks.push({ x: tank.x, z: tank.z, size: tank.isBoss ? 2.1 : 1.3 });
        this.addParticles(tank.x, 0.35, tank.z, tank.isBoss ? 34 : 18, tank.def.hullColor, 5.8, 0.20, 12, 0.0);
        this.addParticles(tank.x, 0.45, tank.z, tank.isBoss ? 26 : 14, '#ff7722', 6.2, 0.22, 8, 0.95);

        if (tank.isAlly && this.isSurvivalDraft) {
          this.addTextPopup(tank.x, tank.z, 'ALLY DESTROYED!', '#ff5555');
        }

        if (!tank.isPlayer && !tank.isTeammate && !tank.isAlly && tank.team !== 'player') {
          if (shooterTank === this.player && this.player && this.player.def && this.player.def.weaponType === 'sniper_rifle') {
            this.player.sniperKillGraceTimer = 1.0;
            if (this.player.sniperCoverTarget === tank) this.player.sniperCoverTarget = null;
            if (this.player.sniperLockedTarget === tank) this.player.sniperLockedTarget = null;
          }
          if ((!hitOpts || !hitOpts.isExplosionII) && shooterTank && shooterTank.effects && shooterTank.effects.has('Explosion II')) {
            const blastDmg = Math.max(1, amount || 10);
            const pool = this.isSimulator ? (this.simTanks || this.enemies) : this.enemies;
            for (const other of (pool || [])) {
              if (!other || other === tank || other.dead || other.downed || other.team === shooterTank.team) continue;
              if (Math.hypot(other.x - tank.x, other.z - tank.z) <= 3.0) {
                other.burnDmg = Math.max(0.5, +(blastDmg * 0.10).toFixed(2));
                other.burnTicksLeft = 5;
                other.burnTickTimer = 0.5;
                other.burnSource = shooterTank;
                this.damageTank(other, blastDmg, shooterTank, { isExplosionII: true });
              }
            }
            if (!this.isSimulator) {
              this.addParticles(tank.x, 0.45, tank.z, 22, '#ff6622', 5.2, 0.18, 10, 0.95);
              this.addLightFlash(tank.x, tank.z, 1.0, 0.55, 0.2, 4.5);
            }
          }
          this.kills++;
          if (this.game && typeof this.game.addLifetimeKill === 'function') {
            this.game.addLifetimeKill(tank);
          }
          if (!this.isCoopGuest()) {
            const killer = shooterTank || tank.lastAttacker;
            const isPlayerKill = !!(killer && (killer.isPlayer || killer === this.player || (this.isCoop && killer.isTeammate)));

            // Only enemies killed directly by the player (or co-op teammates) drop coins
            if (isPlayerKill) {
              const enemyCoins = this.isSurvival
                ? Math.max(16, Math.round((tank.coins || 20) * 1.25))
                : (1 + Math.floor(Math.random() * 5)) * 2;
              this.spawnCoins(tank.x, tank.z, enemyCoins);
              if (this.isTerritory) {
                this.createPickup('spawn_token', tank.x, tank.z, { bob: Math.random() * 6 });
                this.addTextPopup(tank.x, tank.z - 0.45, '+TOKEN!', '#ffaa00');
              }
            }
            if (Math.random() < 0.24) {
              this.createPickup('medkit', tank.x, tank.z);
            }
            this.rollPremiumFragmentDrop(tank.x, tank.z);
          }
        }
        if (tank.jousterRecoilAmount > 0 && tank.jousterRecoilSource && !tank.jousterRecoilSource.dead) {
          const healBack = +(tank.jousterRecoilAmount * 0.75).toFixed(2);
          tank.jousterRecoilSource.hp = Math.min(tank.jousterRecoilSource.maxHp, +(tank.jousterRecoilSource.hp + healBack).toFixed(2));
          this.addTextPopup(tank.jousterRecoilSource.x, tank.jousterRecoilSource.z - 0.55, `+${Math.round(healBack)} HP`, '#4ade80');
          tank.jousterRecoilAmount = 0;
        }
        const invisDur = (shooterTank && (shooterTank.invisOnKillDuration || (shooterTank.def && shooterTank.def.invisOnKillDuration))) || 0;
        if (invisDur > 0 && shooterTank !== tank && !shooterTank.dead) {
          shooterTank.invisibleTimer = invisDur;
          this.addTextPopup(shooterTank.x, shooterTank.z, 'HIDDEN!', '#94a3b8');
          if (!this.isSimulator) {
            this.addParticles(shooterTank.x, 0.45, shooterTank.z, 12, '#64748b', 3.4, 0.14, 7, 0.9);
          }
        }
      }
    }

    hasRemainingCombatEnemies() {
      if (!this.enemies || this.enemies.length === 0) return false;
      if (!this.fogOfWar) return true;
      return this.enemies.some((e) => e && !e.dead && e.code !== 'Q' && !(e.def && e.def.type === 'scout'));
    }

    rollPremiumFragmentDrop(x, z) {
      const dropChance = (this.premiumDropChance !== undefined) ? this.premiumDropChance : 0.0001; // 1 in 10,000 drop chance
      if (Math.random() >= dropChance) return;

      const premIds = (window.BTW.Data && window.BTW.Data.PREMIUM_TANK_IDS) || [
        'phantom_recon', 'crimson_vanguard', 'obsidian_colossus', 'apex_predator', 'tempest_striker'
      ];
      const pickedId = premIds[Math.floor(Math.random() * premIds.length)];
      const tankDef = window.BTW.Data.TANKS.find(t => t.id === pickedId);
      const tankName = tankDef ? tankDef.name : 'Premium Tank';

      if (this.game && typeof this.game.addTankFragment === 'function') {
        const newCount = this.game.addTankFragment(pickedId, 1);
        this.addParticles(x, 0.8, z, 30, '#ffd700', 8.0, 0.4, 14, 0.9);
        this.addParticles(x, 1.2, z, 20, '#00f0ff', 6.0, 0.35, 10, 0.9);
        if (this.floatingTexts) {
          this.floatingTexts.push({
            x,
            y: 1.5,
            z,
            text: `★ +1 ${tankName} Shard (${newCount}/5)!`,
            color: '#ffd700',
            life: 3.5
          });
        }
        if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.victory === 'function') {
          window.BTW.Audio.victory();
        }
        if (this.isCoop && this.game.net && typeof this.game.net.send === 'function') {
          this.game.net.send({
            type: 'fragment_drop',
            tankId: pickedId,
            tankName,
            newCount,
            x,
            z
          });
        }
      }
    }

    emitFireNet(tank, targetX, targetZ, slot = 'primary', projectileId = null) {
      if ((this.isDuel || this.isCoop) && this.game.net && typeof this.game.net.send === 'function') {
        const isCrucio = tank.hullStyle === 'siege_tank' || (tank.def && tank.def.hullStyle === 'siege_tank');
        const isCrucioSieged = isCrucio && (tank.isSieged || (tank.siegeProgress || 0) > 0);
        const pkt = {
          type: 'fire',
          id: this.game.net.myId,
          bodyAngle: +tank.bodyAngle.toFixed(4),
          turretAngle: +tank.turretAngle.toFixed(4),
          targetX: +Number(targetX).toFixed(2),
          targetZ: +Number(targetZ).toFixed(2),
          isSieged: isCrucioSieged,
          siegeProgress: +(tank.siegeProgress || 0).toFixed(3),
          slot
        };
        if (projectileId) pkt.projectileId = projectileId;
        if (tank.lastFiredDest) {
          pkt.destX = +Number(tank.lastFiredDest.x).toFixed(3);
          pkt.destZ = +Number(tank.lastFiredDest.z).toFixed(3);
        }
        this.game.net.send(pkt);
      }
    }

    clearDetonatorRef(b) {
      if (b && b.shooterTank && b.shooterTank.activeDetonatorBullet === b) {
        b.shooterTank.activeDetonatorBullet = null;
      }
    }

    detonateBullet(b, optX, optZ) {
      if (!b || b.detonated || b.life <= 0) {
        this.clearDetonatorRef(b);
        return null;
      }
      if (optX !== undefined && optZ !== undefined && Number.isFinite(optX) && Number.isFinite(optZ)) {
        b.x = optX;
        b.z = optZ;
      }
      b.detonated = true;
      b.life = 0;
      this.clearDetonatorRef(b);
      const radius = b.splash || getTankDefObj(b.shooterTank).splashRadius || 2.4;
      if (b.kind === 'splitter_orb') {
        const shrapnelDmg = Math.max(1, +(b.damage * 0.20).toFixed(2));
        for (let i = 0; i < 10; i++) {
          const sAng = (i * Math.PI * 2) / 10;
          this.spawnBullet({
            owner: b.owner,
            kind: 'splitter_shrapnel',
            x: b.x,
            y: 0.45,
            z: b.z,
            angle: sAng,
            speed: 11.5,
            damage: shrapnelDmg,
            color: '#f97316',
            size: 0.14,
            bounces: 0,
            life: 1.4,
            shooterTank: b.shooterTank || null,
            shooterId: b.shooterId !== undefined ? b.shooterId : null
          });
        }
        if (!this.isSimulator) {
          this.addParticles(b.x, 0.5, b.z, 18, '#f97316', 5.4, 0.16, 10, 0.95);
          this.addLightFlash(b.x, b.z, 1.0, 0.55, 0.18, 4.4);
        }
      } else {
        this.triggerExplosion(b.x, b.z, radius, b.damage, true, {
          shooterTank: b.shooterTank || null,
          shooterId: b.shooterId !== undefined ? b.shooterId : null,
          owner: b.owner
        });
      }
      this.bullets = this.bullets.filter((item) => item.life > 0);
      return { id: b.id, x: b.x, z: b.z };
    }

    detonateBulletById(id, optX, optZ) {
      if (!id) return null;
      const b = this.bullets.find((item) => item.id === id && !item.detonated && item.life > 0);
      if (!b) return null;
      return this.detonateBullet(b, optX, optZ);
    }

    fireTankWeapon(tank, targetX, targetZ, opts = {}) {
      const slot = typeof opts === 'string' ? opts : (opts && opts.slot) || 'primary';
      const projectileId = (opts && typeof opts === 'object' && opts.projectileId) || null;
      const tDef = getTankDefObj(tank);
      const wType = tDef.weaponType || 'cannon';
      const ang = tank.turretAngle;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const isCrucio = tank.hullStyle === 'siege_tank' || (tDef && tDef.hullStyle === 'siege_tank') || !!tank.isSieged || !!(opts && opts.isSieged);
      const isCrucioSieged = isCrucio && (tank.isSieged || (tank.siegeProgress || 0) > 0 || !!(opts && opts.isSieged));
      const S = (tank.scale || 1.0) * (isCrucio ? 2.0 : 1.0);
      const muzzleDist = (isCrucioSieged ? 0.92 : 0.66) * S;
      const muzTeam = tank.team || ((tank.isPlayer || tank.isAlly) ? 'player' : 'enemy');
      const clampedMuzzle = this.clampMuzzleToWall(tank.x, tank.z, tank.x + cos * muzzleDist, tank.z + sin * muzzleDist, muzTeam);
      const mx = clampedMuzzle.x;
      const mz = clampedMuzzle.z;

      tank.recoil = 1.0;
      if (tank.invisibleTimer > 0) {
        tank.invisibleTimer = 0;
      }
      this.addLightFlash(mx, mz, 1.0, 0.8, 0.35, 3.2);

      const isFriend = tank.isPlayer || (this.isCoop && tank.isTeammate) || tank.team === 'player' || !!tank.isAlly;
      const isHuman = isFriend || !!tank.isOpponent || !!tank.isRemoteOpponent;
      const owner = isFriend ? 'player' : 'enemy';
      const spdMult = isHuman ? 1.0 : 0.78;

      if (isCrucioSieged) {
        window.BTW.Audio.shootArtillery();
        tank.recoil = 1.8;
        this.shake = Math.max(this.shake, 0.22);
        this.addParticles(mx, 0.65 * S, mz, 12, '#ffaa44', 4.5, 0.18, 6, 0.95);
        this.addParticles(mx, 0.65 * S, mz, 6, '#ffeedd', 3.2, 0.12, 4, 1.0);
        this.addLightFlash(mx, mz, 1.0, 0.75, 0.28, 5.0);

        // Determine destination target point with long-range siege bombardment capability
        let destX, destZ;
        const minRange = 2.0;
        const maxRange = 16.0;
        if (opts && opts.destX !== undefined && opts.destZ !== undefined && Number.isFinite(Number(opts.destX)) && Number.isFinite(Number(opts.destZ))) {
          destX = Number(opts.destX);
          destZ = Number(opts.destZ);
        } else if (targetX !== undefined && targetZ !== undefined) {
          const aimDist = Math.hypot(targetX - mx, targetZ - mz);
          const clampedDist = Math.max(minRange, Math.min(maxRange, aimDist));
          const aimAngle = Math.atan2(targetZ - mz, targetX - mx);
          const angleD = Math.abs(angleDiff(ang, aimAngle));
          if (angleD < 0.45) {
            if (aimDist >= minRange && aimDist <= maxRange) {
              destX = targetX;
              destZ = targetZ;
            } else {
              destX = mx + Math.cos(aimAngle) * clampedDist;
              destZ = mz + Math.sin(aimAngle) * clampedDist;
            }
          } else {
            destX = mx + cos * clampedDist;
            destZ = mz + sin * clampedDist;
          }
        } else {
          const defaultRange = 8.5;
          destX = mx + cos * defaultRange;
          destZ = mz + sin * defaultRange;
        }
        tank.lastFiredDest = { x: destX, z: destZ };

        const totalDist = Math.hypot(destX - mx, destZ - mz);
        const flightTime = Math.max(0.48, totalDist / (9.5 * spdMult));
        const apexHeight = 2.4 + totalDist * 0.26;
        const startY = 0.65 * S;

        this.spawnBullet({
          owner,
          kind: 'artillery_shell',
          isBallistic: true,
          startX: mx,
          startZ: mz,
          destX: destX,
          destZ: destZ,
          x: mx,
          y: startY,
          startY: startY,
          z: mz,
          flightTime: flightTime,
          totalFlightTime: flightTime,
          apexHeight: apexHeight,
          angle: ang,
          damage: +(tank.damage * 3.0).toFixed(2), // 300% damage!
          splash: 2.85,                           // Large splash damage radius!
          isBigExplosion: true,
          color: '#ff9933',
          size: 0.30,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'fortress_artillery') {
        if (window.BTW && window.BTW.Audio && window.BTW.Audio.shootArtillery) {
          window.BTW.Audio.shootArtillery();
        }
        tank.recoil = 1.6;
        this.shake = Math.max(this.shake, 0.22);
        this.addParticles(mx, 0.65, mz, 12, '#ffaa44', 5.2, 0.22, 6, 0.95);

        let destX, destZ;
        if (opts && opts.destX !== undefined && opts.destZ !== undefined && Number.isFinite(Number(opts.destX)) && Number.isFinite(Number(opts.destZ))) {
          destX = Number(opts.destX);
          destZ = Number(opts.destZ);
        } else if (targetX !== undefined && targetZ !== undefined) {
          const aimDist = Math.hypot(targetX - mx, targetZ - mz);
          const maxRange = 36.0; // Very large range!
          const minRange = 3.5;
          const clampedDist = Math.max(minRange, Math.min(maxRange, aimDist));
          destX = mx + cos * clampedDist;
          destZ = mz + sin * clampedDist;
        } else {
          const defaultRange = 18.0;
          destX = mx + cos * defaultRange;
          destZ = mz + sin * defaultRange;
        }
        tank.lastFiredDest = { x: destX, z: destZ };

        const totalDist = Math.hypot(destX - mx, destZ - mz);
        const flightTime = Math.max(0.65, totalDist / 13.5);
        const apexHeight = 3.5 + totalDist * 0.18; // Massive high-arc siege trajectory!

        this.spawnBullet({
          owner,
          kind: 'artillery_shell',
          isBallistic: true,
          startX: mx,
          startZ: mz,
          destX: destX,
          destZ: destZ,
          x: mx,
          y: 0.65,
          startY: 0.65,
          z: mz,
          flightTime: flightTime,
          totalFlightTime: flightTime,
          apexHeight: apexHeight,
          angle: ang,
          damage: tank.damage || 85,
          splash: 3.5, // Huge fortress artillery blast radius!
          isBigExplosion: true,
          color: '#ff8822',
          size: 0.38,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'heavy_siege_mortar') {
        if (window.BTW && window.BTW.Audio && window.BTW.Audio.shootArtillery) {
          window.BTW.Audio.shootArtillery();
        }
        tank.recoil = 2.4;
        this.shake = Math.max(this.shake, 0.28);
        this.addParticles(mx, 0.75, mz, 16, '#ff4400', 5.8, 0.25, 10, 1.2);

        let destX, destZ;
        if (opts && opts.destX !== undefined && opts.destZ !== undefined && Number.isFinite(Number(opts.destX)) && Number.isFinite(Number(opts.destZ))) {
          destX = Number(opts.destX);
          destZ = Number(opts.destZ);
        } else if (targetX !== undefined && targetZ !== undefined) {
          const aimDist = Math.hypot(targetX - mx, targetZ - mz);
          const maxRange = tank.range || 150.0;
          const minRange = 12.0;
          const clampedDist = Math.max(minRange, Math.min(maxRange, aimDist));
          const aimAngle = Math.atan2(targetZ - mz, targetX - mx);
          destX = mx + Math.cos(aimAngle) * clampedDist;
          destZ = mz + Math.sin(aimAngle) * clampedDist;
        } else {
          const defaultRange = 60.0;
          destX = mx + cos * defaultRange;
          destZ = mz + sin * defaultRange;
        }
        tank.lastFiredDest = { x: destX, z: destZ };

        const totalDist = Math.hypot(destX - mx, destZ - mz);
        const flightSpeed = tank.flightSpeed || 14.0;
        const flightTime = Math.max(0.85, totalDist / flightSpeed);
        const apexHeight = 5.0 + totalDist * 0.12;

        const shell = this.spawnBullet({
          owner,
          kind: 'artillery_shell',
          isBallistic: true,
          isHeavySiege: true,
          startX: mx,
          startZ: mz,
          destX: destX,
          destZ: destZ,
          x: mx,
          y: 0.85,
          startY: 0.85,
          z: mz,
          flightTime: flightTime,
          totalFlightTime: flightTime,
          apexHeight: apexHeight,
          angle: ang,
          damage: tank.damage || 120, // ~100% relative to base tank HP
          splash: tank.splash || 5.0,  // Diameter 10 blocks (radius 5.0)
          isBigExplosion: true,
          color: '#ff3300',
          size: 0.52,
          shooterTank: tank,
          shooterId: tank.id
        });
        tank.activeShell = shell;
        tank.rechargeTimer = -1; // Locked until shell impact!
      } else if (wType === 'artillery') {
        window.BTW.Audio.shootArtillery();
        tank.recoil = 1.35;
        this.shake = Math.max(this.shake, 0.12);
        this.addParticles(mx, 0.48, mz, 6, '#ffaa44', 3.4, 0.14, 4, 0.9);

        // Determine destination target point
        let destX, destZ;
        if (opts && opts.destX !== undefined && opts.destZ !== undefined && Number.isFinite(Number(opts.destX)) && Number.isFinite(Number(opts.destZ))) {
          destX = Number(opts.destX);
          destZ = Number(opts.destZ);
        } else if (targetX !== undefined && targetZ !== undefined) {
          const aimDist = Math.hypot(targetX - mx, targetZ - mz);
          const maxRange = 11.5;
          const minRange = 2.4;
          const clampedDist = Math.max(minRange, Math.min(maxRange, aimDist));
          destX = mx + cos * clampedDist;
          destZ = mz + sin * clampedDist;
        } else {
          const defaultRange = 6.5;
          destX = mx + cos * defaultRange;
          destZ = mz + sin * defaultRange;
        }
        tank.lastFiredDest = { x: destX, z: destZ };

        const totalDist = Math.hypot(destX - mx, destZ - mz);
        const flightTime = Math.max(0.48, totalDist / (8.2 * spdMult));
        const apexHeight = 1.8 + totalDist * 0.22; // High ballistic arc

        this.spawnBullet({
          owner,
          kind: 'artillery_shell',
          isBallistic: true,
          startX: mx,
          startZ: mz,
          destX: destX,
          destZ: destZ,
          x: mx,
          y: 0.45,
          z: mz,
          flightTime: flightTime,
          totalFlightTime: flightTime,
          apexHeight: apexHeight,
          angle: ang,
          damage: tank.damage,
          splash: 1.25, // Small explosive radius on mortar impact
          color: '#ff9933',
          size: 0.22,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'calliope_artillery') {
        tank.recoil = 1.15;
        this.shake = Math.max(this.shake, 0.10);

        // Determine destination target center point
        let centerDestX, centerDestZ;
        if (opts && opts.destX !== undefined && opts.destZ !== undefined && Number.isFinite(Number(opts.destX)) && Number.isFinite(Number(opts.destZ))) {
          centerDestX = Number(opts.destX);
          centerDestZ = Number(opts.destZ);
        } else if (targetX !== undefined && targetZ !== undefined) {
          const aimDist = Math.hypot(targetX - mx, targetZ - mz);
          const maxRange = 14.5;
          const minRange = 2.0;
          const clampedDist = Math.max(minRange, Math.min(maxRange, aimDist));
          centerDestX = mx + cos * clampedDist;
          centerDestZ = mz + sin * clampedDist;
        } else {
          const defaultRange = 7.5;
          centerDestX = mx + cos * defaultRange;
          centerDestZ = mz + sin * defaultRange;
        }
        tank.lastFiredDest = { x: centerDestX, z: centerDestZ };

        const totalShots = tDef.shotCount || 20;
        const stagger = tDef.stagger || 0.038;
        const spreadRadius = tDef.spread || 0.85;

        // 20-tube Calliope overhead rocket rack: 2 rows of 10 tubes
        const launchCalliopeRocket = (shotIdx) => {
          if (tank.dead || tank.downed) return;
          if (window.BTW.Audio && typeof window.BTW.Audio.shootRocket === 'function') {
            window.BTW.Audio.shootRocket();
          } else if (window.BTW.Audio && typeof window.BTW.Audio.shootAutocannon === 'function') {
            window.BTW.Audio.shootAutocannon();
          }

          // Compute tube muzzle offset relative to turret angle & body
          // 2 rows of 10 tubes: col index 0..9 across rack width, row 0..1
          const col = shotIdx % 10;
          const row = Math.floor(shotIdx / 10);
          const tubeSideOffset = ((col / 9) - 0.5) * (0.48 * S); // -0.24S to +0.24S
          const tubeHeight = (0.50 + row * 0.07) * S;           // Overhead above turret
          const tubeForward = (0.16 + (shotIdx % 2) * 0.04) * S;

          const tubePos = localOffset(tank.x, tank.z, ang, tubeForward, tubeSideOffset);
          const clampedTube = this.clampMuzzleToWall(tank.x, tank.z, tubePos.x, tubePos.z);
          const tx = clampedTube.x;
          const tz = clampedTube.z;

          // Target point with artillery saturation dispersion spread
          const spreadAng = (shotIdx * 2.39996) + (Math.random() - 0.5) * 0.4; // golden angle spread
          const spreadDist = Math.sqrt((shotIdx + 1) / totalShots) * spreadRadius * (0.4 + Math.random() * 0.6);
          const destX = centerDestX + Math.cos(spreadAng) * spreadDist;
          const destZ = centerDestZ + Math.sin(spreadAng) * spreadDist;

          const dist = Math.hypot(destX - tx, destZ - tz);
          const flightTime = Math.max(0.42, dist / (9.8 * spdMult)) + (Math.random() - 0.5) * 0.06;
          const apexHeight = 1.5 + dist * 0.20;

          if (!this.isSimulator) {
            this.addParticles(tx, tubeHeight, tz, 2, '#ffaa44', 2.2, 0.06, 5, 0.85);
            this.addLightFlash(tx, tz, 0.9, 0.6, 0.2, 2.2);
          }

          this.spawnBullet({
            owner,
            kind: 'calliope_rocket',
            startX: tx,
            startY: tubeHeight,
            startZ: tz,
            destX: destX,
            destZ: destZ,
            x: tx,
            y: tubeHeight,
            z: tz,
            flightTime: flightTime,
            totalFlightTime: flightTime,
            life: flightTime,
            apexHeight: apexHeight,
            angle: Math.atan2(destZ - tz, destX - tx),
            damage: tank.damage, // exactly 5.6 base (20% of M1 Rookie's 28)
            splash: 0.70,        // tight explosive radius per small rocket
            color: '#ff8833',
            size: 0.06,          // Very small visual projectile size
            shooterTank: tank,
            shooterId: tank.id
          });
        };

        // Fire first rocket immediately
        launchCalliopeRocket(0);

        // Queue remaining 19 rockets via pendingShots with rapid ripple stagger
        for (let i = 1; i < totalShots; i++) {
          const sIdx = i;
          this.pendingShots.push({
            delay: sIdx * stagger,
            tank,
            fn: () => launchCalliopeRocket(sIdx)
          });
        }
      } else if (wType === 'net_gun') {
        if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.netLaunch === 'function') {
          window.BTW.Audio.netLaunch();
        } else if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.shootCannon === 'function') {
          window.BTW.Audio.shootCannon();
        }
        tank.recoil = 1.30;
        this.shake = Math.max(this.shake, 0.10);
        this.addLightFlash(mx, mz, 0.6, 0.85, 1.0, 3.2);
        this.addParticles(mx, 0.45, mz, 6, '#73d2ff', 3.2, 0.12, 7, 0.9);

        // Net projectile: 1 tile long (length = 1.0)
        this.spawnBullet({
          owner,
          kind: 'net',
          x: mx,
          y: 0.45,
          z: mz,
          angle: ang,
          speed: 10.5 * spdMult,
          damage: tank.damage, // exactly 1.4 base (5% of M1 Rookie's 28)
          size: 1.0,           // 1 tile long
          length: 1.0,         // 1 tile long
          color: '#66e0ff',
          stuckDuration: 0.5,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'heal_cannon' || wType === 'heal_beam') {
        if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.shootCannon === 'function') {
          window.BTW.Audio.shootCannon();
        }
        tank.recoil = 1.15;
        this.addLightFlash(mx, mz, 0.2, 1.0, 0.5, 3.2);
        this.addParticles(mx, 0.45, mz, 6, '#10b981', 3.0, 0.12, 6, 0.95);
        this.spawnBullet({
          owner,
          kind: 'heal_orb',
          x: mx,
          y: 0.45,
          z: mz,
          angle: ang,
          speed: 10.0 * spdMult,
          damage: 0,
          healAmount: tank.healAmount || 35,
          color: '#10b981',
          size: 0.28,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'speed_pulse') {
        if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.shootCannon === 'function') {
          window.BTW.Audio.shootCannon();
        }
        tank.recoil = 1.1;
        this.addLightFlash(mx, mz, 1.0, 0.85, 0.2, 3.2);
        this.addParticles(mx, 0.45, mz, 6, '#fbbf24', 3.5, 0.12, 6, 0.95);
        this.spawnBullet({
          owner,
          kind: 'speed_dart',
          x: mx,
          y: 0.45,
          z: mz,
          angle: ang,
          speed: 11.5 * spdMult,
          damage: 0,
          buffDuration: 6.0,
          color: '#fbbf24',
          size: 0.24,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'triple_cannon') {
        window.BTW.Audio.shootCannon();
        tank.recoil = 1.25;
        this.shake = Math.max(this.shake, 0.12);
        // Triple parallel ricochet shells spaced across the 3 barrels
        for (const sideOffset of [-0.17 * S, 0, 0.17 * S]) {
          const bPos = this.clampMuzzleToWall(tank.x, tank.z, tank.x + cos * muzzleDist - sin * sideOffset, tank.z + sin * muzzleDist + cos * sideOffset);
          const bx = bPos.x;
          const bz = bPos.z;
          this.spawnBullet({
            owner,
            kind: 'shell',
            x: bx,
            z: bz,
            angle: ang,
            speed: 12.0 * spdMult,
            damage: tank.damage, // exactly 28, matching M1 Rookie per shell
            color: '#4db8ff',    // energetic cyan-blue ricochet shells
            size: 0.14,
            bounces: 2,          // Bounces off 2 walls, destroyed on the 3rd
            shooterTank: tank,
            shooterId: tank.id
          });
          this.addParticles(bx, 0.45, bz, 3, '#7cd4ff', 2.8, 0.09, 6, 0.85);
        }
      } else if (wType === 'siege_cannon') {
        window.BTW.Audio.shootArtillery();
        tank.recoil = 1.45;
        this.shake = Math.max(this.shake, 0.16);
        this.addLightFlash(mx, mz, 1.0, 0.6, 0.2, 4.0);
        this.addParticles(mx, 0.46, mz, 8, '#ff8833', 4.0, 0.16, 5, 0.95);
        // Single massive high-velocity kinetic siege shell (300% damage = 84, no bounce)
        this.spawnBullet({
          owner,
          kind: 'siege_round',
          x: mx,
          z: mz,
          angle: ang,
          speed: 13.0 * spdMult,
          damage: tank.damage, // exactly 84 (300% of M1 Rookie's 28)
          color: '#ff7722',
          size: 0.24,
          bounces: 0,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'autocannon') {
        window.BTW.Audio.shootAutocannon();
        tank.barrelToggle = 1 - tank.barrelToggle;
        const side = (tank.barrelToggle ? 0.10 : -0.10) * S;
        const spread = (Math.random() - 0.5) * 0.06;
        this.spawnBullet({
          owner,
          kind: 'shell',
          x: mx - sin * side,
          z: mz + cos * side,
          angle: ang + spread,
          speed: 13.5 * spdMult,
          damage: tank.damage,
          color: '#ffee66',
          size: 0.11,
          bounces: tank.bounces || 0,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'heavy_dual' || wType === 'twin_cannon') {
        window.BTW.Audio.shootCannon();
        for (const sOff of [-0.12 * S, 0.12 * S]) {
          const bPos = this.clampMuzzleToWall(tank.x, tank.z, tank.x + cos * muzzleDist - sin * sOff, tank.z + sin * muzzleDist + cos * sOff);
          this.spawnBullet({
            owner,
            kind: 'shell',
            x: bPos.x,
            z: bPos.z,
            angle: ang,
            speed: 11.5 * spdMult,
            damage: tank.damage,
            color: '#ffaa33',
            size: 0.15,
            bounces: tank.bounces || 0,
            shooterTank: tank,
            shooterId: tank.id
          });
        }
      } else if (wType === 'plasma') {
        window.BTW.Audio.shootPlasma();
        this.spawnBullet({
          owner,
          kind: 'plasma',
          x: mx,
          z: mz,
          angle: ang,
          speed: 12.2 * spdMult,
          damage: tank.damage,
          color: '#ff5522',
          size: 0.16,
          bounces: tank.isPlayer ? 2 : (tank.bounces || 1),
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'rocket') {
        window.BTW.Audio.shootRocket();
        this.spawnBullet({
          owner,
          kind: 'rocket',
          x: mx,
          z: mz,
          angle: ang,
          speed: 9.8 * spdMult,
          damage: tank.damage,
          color: '#ff4433',
          size: 0.18,
          splash: 1.75,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'railgun') {
        window.BTW.Audio.shootRail();
        this.spawnBullet({
          owner,
          kind: 'rail',
          x: mx,
          z: mz,
          angle: ang,
          speed: 22.0,
          damage: tank.damage,
          color: '#33f0ff',
          size: 0.16,
          pierce: 3,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'laser') {
        window.BTW.Audio.shootLaser();
        this.fireInstantLaser(tank, mx, mz, ang, tank.isPlayer ? 15.0 : 12.5);
      } else if (wType === 'mammoth') {
        window.BTW.Audio.shootCannon();
        for (const sOff of [-0.14 * S, 0.14 * S]) {
          this.spawnBullet({
            owner,
            kind: 'shell',
            x: mx - sin * sOff,
            z: mz + cos * sOff,
            angle: ang,
            speed: 12.5,
            damage: tank.damage,
            color: '#ffcc33',
            size: 0.16,
            bounces: 1,
            shooterTank: tank,
            shooterId: tank.id
          });
        }
        tank.volleyCount = (tank.volleyCount || 0) + 1;
        if (tank.volleyCount % 2 === 0) {
          window.BTW.Audio.shootRocket();
          this.spawnBullet({
            owner,
            kind: 'rocket',
            x: tank.x + cos * 0.35,
            z: tank.z + sin * 0.35,
            angle: ang,
            speed: 10.5,
            damage: Math.round(tank.damage * 1.15),
            color: '#ff4433',
            size: 0.17,
            splash: 1.65,
            shooterTank: tank,
            shooterId: tank.id
          });
        }
      } else if (wType === 'twin_mg_missile') {
        if (slot === 'secondary') {
          tank.recoil = 1.0;
          window.BTW.Audio.shootRocket();
          const secDmg = tank.secondaryDamage || tDef.secondaryDamage || 112;
          const launchSideMissile = (szSign) => {
            const piv = localOffset(tank.x, tank.z, tank.bodyAngle, -0.08 * S, szSign * 0.32 * S);
            const rawMuz = localOffset(piv.x, piv.z, tank.turretAngle, 0.22 * S, 0);
            const muz = this.clampMuzzleToWall(tank.x, tank.z, rawMuz.x, rawMuz.z);
            this.addParticles(muz.x, 0.48 * S, muz.z, 5, '#ff6644', 3.2, 0.11, 5, 0.9);
            this.addLightFlash(muz.x, muz.z, 1.0, 0.55, 0.25, 3.6);
            this.spawnBullet({
              owner,
              kind: 'viper_missile',
              x: muz.x,
              y: 0.48 * S,
              z: muz.z,
              angle: tank.turretAngle,
              speed: 11.5 * spdMult,
              damage: secDmg,
              color: '#ff4838',
              size: 0.18,
              bounces: 0,
              splash: 0,
              shooterTank: tank,
              shooterId: tank.id
            });
          };
          launchSideMissile(-1);
          this.pendingShots.push({
            delay: tDef.missileStagger || 0.25,
            tank,
            fn: () => launchSideMissile(1)
          });
        } else {
          tank.recoil = 0.28;
          if (window.BTW.Audio.shootMG) window.BTW.Audio.shootMG();
          else window.BTW.Audio.shootAutocannon();
          const fwd = tank.bodyAngle;
          for (const mzOff of [-0.08 * S, 0.08 * S]) {
            const rawMuz = localOffset(tank.x, tank.z, fwd, 0.65 * S, mzOff);
            const muz = this.clampMuzzleToWall(tank.x, tank.z, rawMuz.x, rawMuz.z);
            this.addParticles(muz.x, 0.30 * S, muz.z, 2, '#55ffdd', 2.0, 0.06, 6, 0.8);
            this.spawnBullet({
              owner,
              kind: 'mg_bullet',
              x: muz.x,
              y: 0.30 * S,
              z: muz.z,
              angle: fwd,
              speed: 15.0 * spdMult,
              damage: tank.damage,
              color: '#55ffdd',
              size: 0.08,
              bounces: 0,
              shooterTank: tank,
              shooterId: tank.id
            });
          }
        }
      } else if (wType === 'side_artillery') {
        const fwd = tank.bodyAngle;
        tank.recoil = 1.25;
        this.shake = Math.max(this.shake, 0.11);
        if (window.BTW.Audio.shootScatter) window.BTW.Audio.shootScatter();
        else window.BTW.Audio.shootArtillery();
        const n = tDef.projectilesPerBarrel || 5;
        const spread = tDef.spread || 0.22;
        for (const szSide of [-0.29 * S, 0.29 * S]) {
          const rawMuz = localOffset(tank.x, tank.z, fwd, 0.56 * S, szSide);
          const muz = this.clampMuzzleToWall(tank.x, tank.z, rawMuz.x, rawMuz.z);
          this.addParticles(muz.x, 0.30 * S, muz.z, 5, '#ffaa44', 3.4, 0.12, 6, 0.9);
          this.addLightFlash(muz.x, muz.z, 1.0, 0.7, 0.25, 3.6);
          for (let i = 0; i < n; i++) {
            const angOffset = n > 1 ? ((i / (n - 1)) - 0.5) * spread : 0;
            this.spawnBullet({
              owner,
              kind: 'scatter_pellet',
              x: muz.x,
              y: 0.32 * S,
              z: muz.z,
              angle: fwd + angOffset,
              speed: 11.5 * spdMult,
              damage: tank.damage,
              color: '#ff9944',
              size: 0.11,
              bounces: 0,
              shooterTank: tank,
              shooterId: tank.id
            });
          }
        }
      } else if (wType === 'quad_homing') {
        tank.recoil = 1.0;
        const stagger = tDef.missileStagger || 0.12;
        const slots = [
          { szSign: -1, tz: -0.04 * S, splay: -0.08 },
          { szSign:  1, tz:  0.04 * S, splay:  0.08 },
          { szSign: -1, tz:  0.04 * S, splay: -0.04 },
          { szSign:  1, tz: -0.04 * S, splay:  0.04 }
        ];
        const launchSeeker = (sl) => {
          window.BTW.Audio.shootRocket();
          const piv = localOffset(tank.x, tank.z, tank.bodyAngle, -0.10 * S, sl.szSign * 0.24 * S);
          const rawMuz = localOffset(piv.x, piv.z, tank.turretAngle, 0.20 * S, sl.tz);
          const muz = this.clampMuzzleToWall(tank.x, tank.z, rawMuz.x, rawMuz.z);
          let launchAngle = tank.turretAngle + sl.splay;
          if (sl.splay !== 0 && this.isPathClearForRay(muz.x, muz.z, tank.turretAngle, 1.5) && !this.isPathClearForRay(muz.x, muz.z, launchAngle, 1.5)) {
            launchAngle = tank.turretAngle;
          }
          this.addParticles(muz.x, 0.49 * S, muz.z, 4, '#33e8ff', 2.8, 0.10, 4, 0.9);
          this.addLightFlash(muz.x, muz.z, 0.4, 0.85, 1.0, 3.2);
          this.spawnBullet({
            owner,
            kind: 'homing_missile',
            x: muz.x,
            y: 0.49 * S,
            z: muz.z,
            angle: launchAngle,
            speed: 9.8 * spdMult,
            damage: tank.damage,
            color: '#ff5522',
            size: 0.15,
            bounces: 0,
            splash: 0,
            homing: true,
            turnRate: 4.8,
            homingRange: 10.5,
            shooterTank: tank,
            shooterId: tank.id
          });
        };
        launchSeeker(slots[0]);
        for (let i = 1; i < slots.length; i++) {
          const sl = slots[i];
          this.pendingShots.push({
            delay: i * stagger,
            tank,
            fn: () => launchSeeker(sl)
          });
        }
      } else if (wType === 'side_heavy_mg') {
        const fwd = tank.bodyAngle;
        tank.recoil = 0.7;
        if (window.BTW.Audio.shootHeavyMG) window.BTW.Audio.shootHeavyMG();
        else window.BTW.Audio.shootAutocannon();
        for (const szSide of [-0.29 * S, 0.29 * S]) {
          const rawMuz = localOffset(tank.x, tank.z, fwd, 0.65 * S, szSide);
          const muz = this.clampMuzzleToWall(tank.x, tank.z, rawMuz.x, rawMuz.z);
          this.addParticles(muz.x, 0.30 * S, muz.z, 2, '#ffdd66', 2.4, 0.08, 6, 0.9);
          this.spawnBullet({
            owner,
            kind: 'heavy_mg_bullet',
            x: muz.x,
            y: 0.30 * S,
            z: muz.z,
            angle: fwd,
            speed: 14.5 * spdMult,
            damage: tank.damage,
            color: '#ffaa22',
            size: 0.12,
            bounces: 0,
            shooterTank: tank,
            shooterId: tank.id
          });
        }
      } else if (wType === 'detonator_cannon') {
        tank.recoil = 1.45;
        this.shake = Math.max(this.shake, 0.14);
        if (window.BTW.Audio.shootDetonator) window.BTW.Audio.shootDetonator();
        else window.BTW.Audio.shootArtillery();
        const muz = this.clampMuzzleToWall(tank.x, tank.z, tank.x + cos * (0.78 * S), tank.z + sin * (0.78 * S));
        const dmx = muz.x;
        const dmz = muz.z;
        this.addLightFlash(dmx, dmz, 1.0, 0.55, 0.2, 4.2);
        this.addParticles(dmx, 0.50 * S, dmz, 9, '#ff6622', 4.2, 0.16, 5, 0.95);
        const bullet = this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'detonator_orb',
          x: dmx,
          y: 0.50 * S,
          z: dmz,
          angle: ang,
          speed: (tDef.projectileSpeed || 5.8) * spdMult,
          damage: tank.damage,
          splash: tDef.splashRadius || 2.4,
          color: '#ff5522',
          size: 0.24,
          bounces: 0,
          life: 8.5,
          shooterTank: tank,
          shooterId: tank.id,
          isBigExplosion: true
        });
        tank.activeDetonatorBullet = bullet;
      } else if (wType === 'splitter_cannon') {
        tank.recoil = 1.35;
        this.shake = Math.max(this.shake, 0.12);
        if (window.BTW.Audio.shootDetonator) window.BTW.Audio.shootDetonator();
        else window.BTW.Audio.shootArtillery();
        this.addLightFlash(mx, mz, 1.0, 0.55, 0.2, 3.8);
        this.addParticles(mx, 0.48 * S, mz, 8, '#f97316', 3.8, 0.14, 5, 0.95);
        const bullet = this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'splitter_orb',
          x: mx,
          y: 0.48 * S,
          z: mz,
          angle: ang,
          speed: (tDef.projectileSpeed || 6.4) * spdMult,
          damage: tank.damage,
          splash: 0,
          color: '#f97316',
          size: 0.23,
          bounces: 0,
          life: 6.5,
          shooterTank: tank,
          shooterId: tank.id
        });
        tank.activeDetonatorBullet = bullet;
      } else if (wType === 'potion_cannon') {
        window.BTW.Audio.shootArtillery();
        if (tank.mana === undefined) {
          tank.maxMana = 100;
          tank.mana = 100;
        }
        let pType = null;
        let manaCost = 0;
        if (tank.mana >= 40) {
          pType = 'burn';
          manaCost = 40;
        } else if (tank.mana >= 30) {
          pType = 'freeze';
          manaCost = 30;
        } else if (tank.mana >= 20) {
          pType = 'slow';
          manaCost = 20;
        } else if (tank.mana >= 10) {
          pType = 'weaken';
          manaCost = 10;
        }
        if (manaCost > 0) {
          tank.mana = Math.max(0, tank.mana - manaCost);
        }
        const pColors = { burn: '#ff5522', freeze: '#38bdf8', slow: '#a855f7', weaken: '#eab308' };
        const pCol = pType ? (pColors[pType] || '#8b5cf6') : '#94a3b8';
        this.addLightFlash(mx, mz, pType ? 0.7 : 0.4, pType ? 0.4 : 0.45, pType ? 1.0 : 0.55, 3.4);
        this.addParticles(mx, 0.45 * S, mz, 7, pCol, 3.4, 0.12, 6, 0.95);
        this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'potion_orb',
          potionEffect: pType,
          x: mx,
          y: 0.45 * S,
          z: mz,
          angle: ang,
          speed: 10.5 * spdMult,
          damage: tank.damage,
          splash: pType ? (tDef.splashRadius || 2.1) : 0,
          color: pCol,
          size: 0.22,
          bounces: 0,
          life: 1.8,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'boomerang') {
        window.BTW.Audio.shootCannon();
        this.addLightFlash(mx, mz, 1.0, 0.75, 0.2, 3.0);
        this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'boomerang',
          x: mx,
          y: 0.45 * S,
          z: mz,
          startX: tank.x,
          startZ: tank.z,
          traveledOut: 0,
          maxOutDist: 8.0,
          returning: false,
          angle: ang,
          speed: 11.5 * spdMult,
          damage: tank.damage,
          color: '#fbbf24',
          size: 0.24,
          bounces: 0,
          life: 6.0,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'jouster_dash') {
        const aimDx = (targetX !== undefined ? targetX : (tank.x + cos * 5)) - tank.x;
        const aimDz = (targetZ !== undefined ? targetZ : (tank.z + sin * 5)) - tank.z;
        const aimDist = Math.hypot(aimDx, aimDz);
        const dashDist = Math.min(5.0, Math.max(1.2, aimDist || 5.0));
        const dAng = aimDist > 0.05 ? Math.atan2(aimDz, aimDx) : ang;
        tank.bodyAngle = dAng;
        tank.turretAngle = dAng;
        const stepSize = 0.25;
        const steps = Math.max(1, Math.ceil(dashDist / stepSize));
        const dxStep = Math.cos(dAng) * (dashDist / steps);
        const dzStep = Math.sin(dAng) * (dashDist / steps);
        const hitSet = new Set();
        let recoilApplied = false;
        let dashRecoil = 0;
        const pool = this.isSimulator ? (this.simTanks || this.enemies) : (owner === 'player' ? this.enemies : [this.player]);
        const rad = tank.radius || 0.37;
        for (let i = 0; i < steps; i++) {
          const nx = tank.x + dxStep;
          const nz = tank.z + dzStep;
          let moved = false;
          if (!this.checkSolidCircle(nx, nz, rad)) {
            tank.x = nx;
            tank.z = nz;
            moved = true;
          } else {
            if (!this.checkSolidCircle(nx, tank.z, rad)) {
              tank.x = nx;
              moved = true;
            }
            if (!this.checkSolidCircle(tank.x, nz, rad)) {
              tank.z = nz;
              moved = true;
            }
            if (!moved) {
              // Small corner-slip nudge perpendicular to dash direction
              const perpX = -Math.sin(dAng) * 0.16;
              const perpZ = Math.cos(dAng) * 0.16;
              for (const sgn of [1, -1]) {
                if (!this.checkSolidCircle(nx + perpX * sgn, nz + perpZ * sgn, rad)) {
                  tank.x = nx + perpX * sgn;
                  tank.z = nz + perpZ * sgn;
                  moved = true;
                  break;
                }
              }
            }
          }
          if (!moved) break;
          if (!this.isSimulator) {
            this.addParticles(tank.x, 0.3, tank.z, 2, '#dc2626', 2.4, 0.10, 4, 0.8);
          }
          for (const tgt of (pool || [])) {
            if (!tgt || tgt.dead || tgt.downed || tgt === tank || hitSet.has(tgt)) continue;
            if (Math.hypot(tgt.x - tank.x, tgt.z - tank.z) <= (tank.radius || 0.37) + (tgt.radius || 0.37) + 0.45) {
              hitSet.add(tgt);
              if (!recoilApplied) {
                recoilApplied = true;
                dashRecoil = Math.max(1, +(tank.hp * 0.10).toFixed(2));
                tank.hp = Math.max(1, +(tank.hp - dashRecoil).toFixed(2));
                this.addTextPopup(tank.x, tank.z - 0.35, `-${Math.round(dashRecoil)} RECOIL`, '#fca5a5');
                tgt.jousterRecoilSource = tank;
                tgt.jousterRecoilAmount = (tgt.jousterRecoilAmount || 0) + dashRecoil;
              }
              this.damageTank(tgt, tank.damage, tank);
              this.addParticles(tgt.x, 0.5, tgt.z, 10, '#ffffff', 4.5, 0.14, 7, 0.95);
            }
          }
        }
        if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.shootArtillery === 'function') {
          window.BTW.Audio.shootArtillery();
        }
        this.shake = Math.max(this.shake, 0.18);
      } else if (wType === 'sensor_cannon') {
        window.BTW.Audio.shootCannon();
        this.addLightFlash(mx, mz, 0.2, 0.95, 0.85, 3.4);
        this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'sensor_round',
          shotAtTime: this.elapsed || 0,
          x: mx,
          y: 0.45 * S,
          z: mz,
          angle: ang,
          speed: 12.5 * spdMult,
          damage: tank.damage,
          color: '#2dd4bf',
          size: 0.18,
          bounces: 0,
          life: 2.2,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'teleporter_cannon') {
        window.BTW.Audio.shootCannon();
        this.addLightFlash(mx, mz, 0.22, 0.72, 1.0, 3.2);
        this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'teleporter_shot',
          x: mx,
          y: 0.45 * S,
          z: mz,
          angle: ang,
          speed: 14.5 * spdMult,
          damage: tank.damage,
          color: '#38bdf8',
          size: 0.16,
          bounces: 0,
          life: 2.2,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'sniper_rifle') {
        window.BTW.Audio.shootCannon();
        this.addLightFlash(mx, mz, 0.2, 1.0, 0.55, 3.8);
        this.addParticles(mx, 0.46 * S, mz, 6, '#34d399', 4.5, 0.12, 7, 1.0);
        this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'sniper_shot',
          sniperTarget: (opts && opts.sniperTarget) || null,
          x: mx,
          y: 0.46 * S,
          z: mz,
          angle: ang,
          speed: 110.0 * spdMult,
          damage: tank.damage,
          color: '#34d399',
          size: 0.14,
          bounces: 0,
          life: 1.8,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'octo_cannon') {
        window.BTW.Audio.shootCannon();
        this.addLightFlash(tank.x, tank.z, 0.2, 0.95, 0.85, 3.6);
        for (let i = 0; i < 8; i++) {
          const bAng = ang + i * (Math.PI / 4);
          const bx = tank.x + Math.cos(bAng) * 0.54 * S;
          const bz = tank.z + Math.sin(bAng) * 0.54 * S;
          this.addParticles(bx, 0.44 * S, bz, 3, '#2dd4bf', 3.4, 0.10, 6, 0.9);
          this.spawnBullet({
            id: `${projectileId}_o${i}`,
            owner,
            kind: 'cannon',
            x: bx,
            y: 0.44 * S,
            z: bz,
            angle: bAng,
            speed: 10.8 * spdMult,
            damage: tank.damage,
            color: '#2dd4bf',
            size: 0.14,
            bounces: tank.bounces || 0,
            life: 2.0,
            shooterTank: tank,
            shooterId: tank.id
          });
        }
      } else if (wType === 'kamikaze_bomb') {
        // Player Nitro Bomber launches a short-range volatile blast charge; enemy/SIM detonates directly
        window.BTW.Audio.shootCannon();
        this.addLightFlash(mx, mz, 1.0, 0.45, 0.1, 3.2);
        this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'cannon',
          x: mx,
          y: 0.44 * S,
          z: mz,
          angle: ang,
          speed: 11.5 * spdMult,
          damage: tank.damage,
          splash: 2.2,
          isBigExplosion: true,
          color: '#ff6600',
          size: 0.22,
          bounces: 0,
          life: 0.55,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'flamethrower') {
        // Continuous 3-block 60-degree cone flamethrower dealing damage + Burn
        const coneRange = 3.0;
        const halfCone = Math.PI / 6; // 30 deg each side = 60 deg total
        this.addLightFlash(mx, mz, 1.0, 0.48, 0.12, 3.0);
        const flameCols = ['#ff4500', '#ff7b00', '#fbbf24'];
        for (let i = 0; i < 6; i++) {
          const pAng = ang + (Math.random() - 0.5) * (halfCone * 2);
          const spd = 6.5 + Math.random() * 4.5;
          const life = 0.22 + Math.random() * 0.14;
          this.particles.push({
            x: mx,
            y: 0.44 * S,
            z: mz,
            vx: Math.cos(pAng) * spd,
            vy: (Math.random() - 0.2) * 0.8,
            vz: Math.sin(pAng) * spd,
            color: flameCols[i % flameCols.length],
            size: 0.20 + Math.random() * 0.12,
            life,
            maxLife: life,
            glow: 1.0
          });
        }
        const fTeam = (tank.isPlayer || tank.isTeammate || tank.isAlly || tank.team === 'player' || tank.team === 'red') ? 'player' : 'enemy';
        const pool = this.isSimulator
          ? (this.simTanks || []).filter((t) => t && !t.dead && t.team !== tank.team)
          : (owner === 'player'
            ? (this.isDuel ? Array.from((this.remotePlayers || new Map()).values()) : (this.enemies || []))
            : [this.player, ...(this.allies || [])]);
        const tickDmg = Math.max(1, +((tank.damage || 24) * 0.16).toFixed(2));
        for (const t of pool) {
          if (!t || t.dead || t.downed || t === tank) continue;
          const d = Math.hypot(t.x - tank.x, t.z - tank.z);
          if (d > coneRange) continue;
          const angToT = Math.atan2(t.z - tank.z, t.x - tank.x);
          if (Math.abs(angleDiff(ang, angToT)) > halfCone) continue;
          if (!this.hasLineOfSight(tank.x, tank.z, t.x, t.z, false, fTeam)) continue;
          this.damageTank(t, tickDmg, tank);
          t.burnDmg = Math.max(2, +((tank.damage || 24) * 0.18).toFixed(2));
          t.burnTicksLeft = 6;
          t.burnTickTimer = 0.45;
          t.burnSource = tank;
        }
      } else if (wType === 'burst_cannon') {
        window.BTW.Audio.shootCannon();
        this.addLightFlash(mx, mz, 1.0, 0.78, 0.25, 2.8);
        this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'shell',
          x: mx,
          y: 0.45 * S,
          z: mz,
          angle: ang,
          speed: 15.5 * spdMult,
          damage: tank.damage,
          color: '#fbbf24',
          size: 0.14,
          bounces: 0,
          life: 2.2,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'archer_bow') {
        window.BTW.Audio.shootCannon();
        this.addLightFlash(mx, mz, 0.7, 1.0, 0.3, 3.0);
        this.spawnBullet({
          id: projectileId,
          owner,
          kind: 'archer_arrow',
          originX: mx,
          originZ: mz,
          x: mx,
          y: 0.46 * S,
          z: mz,
          angle: ang,
          speed: 15.0 * spdMult,
          damage: tank.damage,
          color: '#bef264',
          size: 0.14,
          bounces: 0,
          life: 2.4,
          shooterTank: tank,
          shooterId: tank.id
        });
      } else if (wType === 'boss') {
        this.fireBossPattern(tank, mx, mz, ang, S);
      } else {
        // Standard cannon
        window.BTW.Audio.shootCannon();
        this.spawnBullet({
          owner,
          kind: 'shell',
          x: mx,
          z: mz,
          angle: ang,
          speed: 11.8 * spdMult,
          damage: tank.damage,
          color: '#ffdd44',
          size: 0.15,
          bounces: tank.bounces || 0,
          shooterTank: tank,
          shooterId: tank.id
        });
      }
    }

    fireBossPattern(boss, mx, mz, ang, S) {
      const hpRatio = boss.hp / boss.maxHp;
      const mode = boss.bossAttackMode % 3;
      if (mode === 0) {
        // 3-way Twin Spread Barrage!
        window.BTW.Audio.shootCannon();
        const spreads = hpRatio < 0.5 ? [-0.26, -0.09, 0.09, 0.26] : [-0.20, 0, 0.20];
        for (const sp of spreads) {
          this.spawnBullet({
            owner: 'enemy',
            kind: 'plasma',
            x: mx,
            z: mz,
            angle: ang + sp,
            speed: 9.2,
            damage: boss.damage,
            color: boss.code === 'Z' ? '#33f0ff' : '#ffaa22',
            size: 0.18,
            bounces: 1,
            shooterTank: boss,
            shooterId: boss.id
          });
        }
      } else if (mode === 1) {
        // Dual Splash Rockets!
        window.BTW.Audio.shootRocket();
        const cos = Math.cos(ang), sin = Math.sin(ang);
        for (const sOff of [-0.22 * S, 0.22 * S]) {
          this.spawnBullet({
            owner: 'enemy',
            kind: 'rocket',
            x: mx - sin * sOff,
            z: mz + cos * sOff,
            angle: ang + (Math.random() - 0.5) * 0.1,
            speed: 8.2,
            damage: Math.round(boss.damage * 1.2),
            color: '#ff4433',
            size: 0.20,
            splash: 1.75,
            shooterTank: boss,
            shooterId: boss.id
          });
        }
      } else {
        // Rapid Cannon + Drop Proximity Mine!
        window.BTW.Audio.shootCannon();
        this.spawnBullet({
          owner: 'enemy',
          kind: 'shell',
          x: mx,
          z: mz,
          angle: ang,
          speed: 10.5,
          damage: boss.damage,
          color: '#ff5555',
          size: 0.19,
          bounces: 0,
          shooterTank: boss,
          shooterId: boss.id
        });
        if (this.mines.length < 10) {
          this.mines.push({
            x: boss.x - Math.cos(boss.bodyAngle) * 0.7,
            z: boss.z - Math.sin(boss.bodyAngle) * 0.7,
            owner: 'enemy',
            shooterTank: boss,
            shooterId: boss.id,
            team: boss.team || null,
            armTimer: 0.6,
            blink: 0,
            radius: 1.5,
            damage: 38
          });
        }
      }
    }

    fireInstantLaser(tank, sx, sz, angle, maxDist) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const step = 0.12;
      let hitX = sx + cos * maxDist;
      let hitZ = sz + sin * maxDist;
      const alliesList = Array.from(new Set([
        this.player,
        this.teammate,
        ...(this.allies || []),
        ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : [])
      ].filter(Boolean)));
      const isFriend = tank.isPlayer || (this.isCoop && tank.isTeammate) || tank.team === 'player' || !!tank.isAlly;
      const targets = this.isSimulator
        ? (this.simTanks || this.enemies).filter((t) => t && t.team !== tank.team)
        : (isFriend
          ? (this.isDuel ? alliesList.filter((t) => t !== this.player) : this.enemies)
          : (this.isDuel && (tank.isRemoteOpponent || tank.isOpponent) ? [this.player] : alliesList));

      for (let d = 0.1; d <= maxDist; d += step) {
        const px = sx + cos * d;
        const pz = sz + sin * d;
        const c = Math.floor(px);
        const r = Math.floor(pz);
        const tile = this.getTile(c, r);
        if (this.isSolidForBullet(tile.type)) {
          hitX = px;
          hitZ = pz;
          this.damageTile(c, r, tank.damage);
          break;
        }
        let hitTank = null;
        for (const t of targets) {
          if (!t || t.dead || t.downed || t === tank) continue;
          if (Math.hypot(t.x - px, t.z - pz) <= t.radius + 0.08) {
            hitTank = t;
            break;
          }
        }
        if (hitTank) {
          hitX = px;
          hitZ = pz;
          this.damageTank(hitTank, tank.damage, tank);
          break;
        }
      }

      this.addParticles(hitX, 0.45, hitZ, 8, '#33f0ff', 4.0, 0.11, 8, 1.0);
      this.addLightFlash(hitX, hitZ, 0.2, 0.9, 1.0, 4.2);
      this.beams.push({
        x1: sx,
        z1: sz,
        x2: hitX,
        z2: hitZ,
        color: isFriend ? '#33f0ff' : '#ff3366',
        life: 0.16,
        maxLife: 0.16
      });
    }

    spawnBullet(b) {
      // Spawn projectile at its authored speed, flight time, turn rate, and lifetime
      const bulletScale = (window.BTW && window.BTW.GameConfig && window.BTW.GameConfig.gameplay && window.BTW.GameConfig.gameplay.bulletSpeedScale) || 1.0;
      const shooterSpdMult = (b.shooterTank && b.shooterTank.bulletSpeedMult) ? b.shooterTank.bulletSpeedMult : 1.0;
      const speed = (b.speed || 0) * bulletScale * shooterSpdMult;
      const flightTime = b.flightTime ? (b.flightTime / shooterSpdMult) : 0;
      const totalFlightTime = b.totalFlightTime ? (b.totalFlightTime / shooterSpdMult) : 0;
      let baseDmg = (typeof this.getTeamBuff === 'function') ? Math.round((b.damage || 30) * this.getTeamBuff(b.shooterTank || b.owner, 'damageMult')) : b.damage;
      if (b.shooterTank && b.shooterTank.inCoverBuff) {
        baseDmg = Math.round(baseDmg * 1.5);
      }
      let isCrit = false;
      const st = b.shooterTank;
      const eff = st && st.effects;
      const hasEff = (name) => !!(eff && eff.has(name));

      if (!b.isPhaseSplit && st) {
        st.shotsFiredCount = (st.shotsFiredCount || 0) + 1;

        // Streak: Double dmg after kill until missing 3 shots
        if (hasEff('Streak') && st.streakActive) {
          baseDmg *= 2;
        }

        // Randomizer / Randomizer II: After 15 shots, next 5 shots randomize 100%-200% dmg
        if (hasEff('Randomizer')) {
          if (st.randShotsLeft > 0) {
            st.randShotsLeft--;
            let rollMult = 1.0 + Math.random();
            if (hasEff('Randomizer II')) {
              // Linearly weighted PDF from 1x at 100% to 5x at 200%: f(t) = (1 + 4t)/3 for t in [0,1]
              // CDF(t) = (t + 2t^2)/3 = u => 2t^2 + t - 3u = 0 => t = (-1 + sqrt(1 + 24u))/4
              const u = Math.random();
              const t = (-1 + Math.sqrt(1 + 24 * u)) / 4;
              rollMult = 1.0 + t;
            }
            baseDmg = Math.round(baseDmg * rollMult);
          } else if (st.shotsFiredCount % 15 === 0) {
            st.randShotsLeft = 5;
          }
        }

        // Lightweight: Shots propel tank (150% speed for 0.25s) if moving opposite to shot direction
        if (hasEff('Lightweight') && (Math.abs(st.vx || 0) > 0.1 || Math.abs(st.vz || 0) > 0.1)) {
          const sx = Math.cos(b.angle), sz = Math.sin(b.angle);
          const dotMove = (st.vx || 0) * sx + (st.vz || 0) * sz;
          if (dotMove < -0.1) {
            st.lightweightTimer = 0.25;
          }
        }
      }

      if (st && st.critChance > 0 && Math.random() < st.critChance) {
        isCrit = true;
        baseDmg = Math.round(baseDmg * (st.critDamage || 1.5));
      }

      const techPierce = hasEff('Pierce III') ? 3 : (hasEff('Pierce II') ? 2 : (hasEff('Pierce') ? 1 : 0));
      const effPierce = b.isPhaseSplit ? (b.pierce || 0) : Math.max(b.pierce || 0, techPierce);
      const techBounces = hasEff('Ricochet II') ? 3 : (hasEff('Ricochet') ? 2 : 0);
      let effBounces = b.isPhaseSplit ? (b.bounces || 0) : Math.max(b.bounces || 0, techBounces);
      if (st && st.isPlayer) {
        if (st.aiSplashRadius > 0 && !(b.splash > 0)) b.splash = st.aiSplashRadius;
        if (st.aiBounceBonus > 0) effBounces = Math.max(effBounces || 0, (b.bounces || 0) + st.aiBounceBonus);
      }
      if (st && !st.isPlayer) {
        if (st.enemySplashRadius > 0 && !(b.splash > 0)) b.splash = st.enemySplashRadius;
        if (st.enemyBounceBonus > 0) effBounces = Math.max(effBounces || 0, (b.bounces || 0) + st.enemyBounceBonus);
      }
      const effFreeze = b.hasFreeze != null ? b.hasFreeze : (hasEff('Freeze') && st && (st.shotsFiredCount % 3 === 0));
      const stimSplash = (!b.isPhaseSplit && hasEff('Stim II') && st && st.stimTimer > 0);
      const effSplash = stimSplash
        ? ((b.splash || 0) > 0 ? b.splash + 0.6 : 1.6)
        : ((typeof this.getTeamBuff === 'function' && (b.splash || 0) > 0) ? (b.splash + this.getTeamBuff(b.shooterTank || b.owner, 'splashBonus')) : (b.splash || 0));

      const resolvedOwner = (b.shooterTank === this.player && this.player && this.player.team === 'enemy') ? 'enemy' : b.owner;
      const bullet = {
        id: b.id || null,
        owner: resolvedOwner,
        kind: b.kind || 'shell',
        startX: b.startX !== undefined ? b.startX : b.x,
        startZ: b.startZ !== undefined ? b.startZ : b.z,
        destX: b.destX !== undefined ? b.destX : b.x,
        destZ: b.destZ !== undefined ? b.destZ : b.z,
        x: b.x,
        y: b.y !== undefined ? b.y : 0.45,
        startY: b.startY !== undefined ? b.startY : (b.y !== undefined ? b.y : 0.45),
        z: b.z,
        vx: speed ? Math.cos(b.angle) * speed : 0,
        vz: speed ? Math.sin(b.angle) * speed : 0,
        flightTime: flightTime,
        totalFlightTime: totalFlightTime,
        apexHeight: b.apexHeight || 0,
        isBallistic: !!b.isBallistic || (b.apexHeight > 0),
        angle: b.angle,
        speed: speed,
        damage: baseDmg,
        stimSplashRatio: stimSplash && (b.splash || 0) <= 0 ? 0.25 : 1.0,
        isCrit,
        color: isCrit ? '#ffaa00' : (b.color || '#ffdd44'),
        size: b.size || 0.14,
        bounces: effBounces,
        bounceEnemies: b.bounceEnemies != null ? b.bounceEnemies : hasEff('Ricochet II'),
        hasRicochetIII: b.hasRicochetIII != null ? b.hasRicochetIII : hasEff('Ricochet III'),
        pierceWalls: b.pierceWalls != null ? b.pierceWalls : (hasEff('Pierce II') || hasEff('Pierce III')),
        pierceSolidWalls: b.pierceSolidWalls != null ? b.pierceSolidWalls : hasEff('Pierce III'),
        hasPhase: b.hasPhase != null ? b.hasPhase : hasEff('Phase'),
        hasBurn: b.hasBurn != null ? b.hasBurn : hasEff('Burn'),
        hasBurnII: b.hasBurnII != null ? b.hasBurnII : hasEff('Burn II'),
        hasFreeze: effFreeze,
        hasFreezeII: b.hasFreezeII != null ? b.hasFreezeII : hasEff('Freeze II'),
        hasFrost: b.hasFrost != null ? b.hasFrost : hasEff('Frost'),
        hasLightning: b.hasLightning != null ? b.hasLightning : hasEff('Lightning'),
        hasLightningII: b.hasLightningII != null ? b.hasLightningII : hasEff('Lightning II'),
        hasShockwave: b.hasShockwave != null ? b.hasShockwave : hasEff('Shockwave'),
        hasShockwaveII: b.hasShockwaveII != null ? b.hasShockwaveII : hasEff('Shockwave II'),
        hasTracking: b.hasTracking != null ? b.hasTracking : hasEff('Tracking'),
        hasHeat: b.hasHeat != null ? b.hasHeat : hasEff('Heat'),
        hasExplosion: b.hasExplosion != null ? b.hasExplosion : hasEff('Explosion'),
        trackingTurnUsed: 0,
        trackingDistTraveled: 0,
        heatHitSet: new Set(),
        hasWeakpoints: b.hasWeakpoints != null ? b.hasWeakpoints : hasEff('Weakpoints'),
        hasSharp: b.hasSharp != null ? b.hasSharp : hasEff('Sharp'),
        hasShear: b.hasShear != null ? b.hasShear : hasEff('Shear'),
        hasKnockback: b.hasKnockback != null ? b.hasKnockback : hasEff('Knockback'),
        isPhaseSplit: !!b.isPhaseSplit,
        hasHitAnyEnemy: false,
        splash: effSplash,
        pierce: effPierce,
        homing: !!b.homing,
        turnRate: b.turnRate || 0,
        homingRange: b.homingRange || 10.5,
        shooterTank: b.shooterTank || null,
        shooterId: b.shooterId !== undefined ? b.shooterId : (b.shooterTank ? b.shooterTank.id : null),
        isBigExplosion: !!b.isBigExplosion,
        isHeavySiege: !!b.isHeavySiege,
        potionEffect: b.potionEffect || null,
        originX: b.originX,
        originZ: b.originZ,
        ghostOriginX: b.ghostOriginX,
        ghostOriginZ: b.ghostOriginZ,
        maxGhostDist: b.maxGhostDist || 25,
        shotAtTime: b.shotAtTime,
        traveledOut: b.traveledOut || 0,
        maxOutDist: b.maxOutDist || 8.0,
        returning: !!b.returning,
        sniperTarget: b.sniperTarget || null,
        detonated: false,
        hitSet: new Set(),
        trailTimer: 0,
        age: 0,
        life: b.life !== undefined ? b.life : ((b.kind === 'artillery_shell' || b.kind === 'calliope_rocket') ? (totalFlightTime || 1.2) : 3.5)
      };
      this.bullets.push(bullet);
      return bullet;
    }

    spawnTeleporterGhost(x, z, sourceBullet) {
      if (!sourceBullet) return null;
      const st = sourceBullet.shooterTank || null;
      if (st && st.activeTeleporterGhost) {
        st.activeTeleporterGhost.life = 0;
        st.activeTeleporterGhost = null;
      }
      const maxDist = (st && st.def && st.def.maxTeleportDist) || 25;
      const ghost = this.spawnBullet({
        owner: sourceBullet.owner,
        kind: 'teleporter_ghost',
        x,
        y: sourceBullet.y || 0.45,
        z,
        angle: sourceBullet.angle,
        speed: sourceBullet.speed || 14.5,
        damage: 0,
        color: '#38bdf8',
        size: 0.22,
        bounces: 0,
        pierce: 999,
        life: 2.5,
        ghostOriginX: st ? st.x : x,
        ghostOriginZ: st ? st.z : z,
        maxGhostDist: maxDist,
        shooterTank: st,
        shooterId: sourceBullet.shooterId !== undefined ? sourceBullet.shooterId : (st ? st.id : null)
      });
      if (st) st.activeTeleporterGhost = ghost;
      if (!this.isSimulator) {
        this.addParticles(x, 0.45, z, 8, '#38bdf8', 3.4, 0.14, 8, 0.95);
      }
      return ghost;
    }

    teleportTankToGhost(tank, ghost) {
      if (!tank || tank.dead || !ghost || ghost.life <= 0) return false;
      const maxDist = (tank.def && tank.def.maxTeleportDist) || 25;
      let dx = ghost.x - tank.x;
      let dz = ghost.z - tank.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxDist && dist > 1e-6) {
        const s = maxDist / dist;
        dx *= s;
        dz *= s;
      }
      const margin = 1.2;
      const clampX = (v) => Math.max(margin, Math.min((this.cols || 20) - margin, v));
      const clampZ = (v) => Math.max(margin, Math.min((this.rows || 20) - margin, v));
      const rad = tank.radius || 0.37;
      let destX = clampX(tank.x + dx);
      let destZ = clampZ(tank.z + dz);

      if (this.checkSolidCircle(destX, destZ, rad)) {
        let found = false;
        for (const rStep of [0.35, 0.7, 1.1, 1.5, 2.0]) {
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2;
            const cx = clampX(destX + Math.cos(ang) * rStep);
            const cz = clampZ(destZ + Math.sin(ang) * rStep);
            if (Math.hypot(cx - tank.x, cz - tank.z) <= maxDist && !this.checkSolidCircle(cx, cz, rad)) {
              destX = cx;
              destZ = cz;
              found = true;
              break;
            }
          }
          if (found) break;
        }
        if (!found) {
          ghost.life = 0;
          tank.activeTeleporterGhost = null;
          this.addTextPopup(tank.x, tank.z - 0.3, 'BLOCKED!', '#f87171');
          return false;
        }
      }

      const oldX = tank.x;
      const oldZ = tank.z;
      tank.x = destX;
      tank.z = destZ;
      ghost.life = 0;
      tank.activeTeleporterGhost = null;

      if (!this.isSimulator) {
        this.addParticles(oldX, 0.5, oldZ, 12, '#38bdf8', 4.0, 0.16, 8, 1.0);
        this.addParticles(destX, 0.5, destZ, 14, '#bae6fd', 4.6, 0.18, 9, 1.05);
        this.addLightFlash(destX, destZ, 0.25, 0.78, 1.0, 3.8);
        this.addTextPopup(destX, destZ - 0.35, 'BLINK!', '#38bdf8');
      }
      if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.powerup === 'function') {
        window.BTW.Audio.powerup();
      }
      return true;
    }

    placePlayerMine() {
      if (!this.player || this.player.dead) return false;
      window.BTW.Audio.minePlace();
      this.mines.push({
        x: this.player.x,
        z: this.player.z,
        owner: (this.player.team === 'enemy') ? 'enemy' : 'player',
        shooterId: this.player.id,
        shooterTank: this.player,
        team: this.player.team || null,
        armTimer: 0.35,
        blink: 0,
        radius: 1.85,
        damage: 115
      });
      if ((this.isDuel || this.isCoop) && this.game.net && typeof this.game.net.send === 'function') {
        this.game.net.send({
          type: 'mine',
          x: this.player.x,
          z: this.player.z
        });
      }
      return true;
    }

    toggleSiegeMode(tank) {
      if (!tank || tank.dead || tank.downed) return false;
      tank.isSieged = !tank.isSieged;
      if (this.game && this.game.audio && typeof this.game.audio.hydraulicToggle === 'function') {
        this.game.audio.hydraulicToggle(tank.isSieged);
      } else if (typeof window !== 'undefined' && window.BTW && window.BTW.Audio && typeof window.BTW.Audio.hydraulicToggle === 'function') {
        window.BTW.Audio.hydraulicToggle(tank.isSieged);
      }
      this.addTextPopup(tank.x, tank.z - 0.5, tank.isSieged ? 'SIEGED - LOCKED' : 'UNSIEGED - MOBILE', tank.isSieged ? '#f59e0b' : '#38bdf8');
      if ((this.isDuel || this.isCoop) && this.game && this.game.net && typeof this.game.net.send === 'function' && tank === this.player) {
        this.game.net.send({
          type: 'siege_toggle',
          id: this.game.net.myId,
          isSieged: tank.isSieged,
          siegeProgress: +(tank.siegeProgress || 0).toFixed(3)
        });
      }
      return true;
    }

    // Move tank with smooth grid wall sliding
    moveTank(tank, dx, dz, dt) {
      if (tank.netStuckTimer > 0 || tank.isSieged || (tank.siegeProgress || 0) > 0) {
        tank.vx = 0;
        tank.vz = 0;
        return;
      }
      const ice = this.biome === 'ice';
      if (ice && !tank.isStationary) {
        const accel = 7.5 * dt;
        tank.vx += (dx - tank.vx) * Math.min(1, accel);
        tank.vz += (dz - tank.vz) * Math.min(1, accel);
      } else {
        tank.vx = dx;
        tank.vz = dz;
      }

      const moveLen = Math.hypot(tank.vx, tank.vz);
      if (moveLen > 0.05) {
        const targetBody = Math.atan2(tank.vz, tank.vx);
        // Pick forward or reverse hull alignment if nearly backwards? Arcade forward-turn feels best!
        tank.bodyAngle = rotateToward(tank.bodyAngle, targetBody, 7.5 * dt);
        tank.trackScroll += moveLen * dt * 1.6;
        tank.treadTimer -= dt;
        if (tank.treadTimer <= 0) {
          tank.treadTimer = 0.14;
          this.treadMarks.push({ x: tank.x, z: tank.z, angle: tank.bodyAngle, life: 5.5 });
          if (this.treadMarks.length > 110) this.treadMarks.shift();
        }
      }

      // Separate X then Z resolution + circle pushout
      tank.x += tank.vx * dt;
      this.resolveTankGridCollision(tank);
      tank.z += tank.vz * dt;
      this.resolveTankGridCollision(tank);

      // Bulldozer: smash destructible blocks directly in front of the lowered plow
      const isBulldozer = (tank.def && tank.def.weaponType === 'bulldozer_blade') || tank.weaponType === 'bulldozer_blade';
      if (isBulldozer && !tank.bladeRaised) {
        const fwdX = Math.cos(tank.bodyAngle);
        const fwdZ = Math.sin(tank.bodyAngle);
        const plowOffsets = [-0.36, 0, 0.36];
        for (const s of plowOffsets) {
          const checkX = tank.x + fwdX * 0.72 - fwdZ * s;
          const checkZ = tank.z + fwdZ * 0.72 + fwdX * s;
          const tc = Math.floor(checkX);
          const tr = Math.floor(checkZ);
          if (tc >= 0 && tc < this.cols && tr >= 0 && tr < this.rows) {
            const tile = this.getTile(tc, tr);
            if (tile.type === 'brick' || tile.type === 'crate' || tile.type === 'barrel') {
              this.damageTile(tc, tr, 999);
            }
          }
        }
      }
    }

    checkSolidCircle(x, z, rad = 0.4) {
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(rad)) return true;
      const minC = Math.floor(x - rad);
      const maxC = Math.floor(x + rad);
      const minR = Math.floor(z - rad);
      const maxR = Math.floor(z + rad);
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const tile = this.getTile(c, r);
          if (!this.isSolidForTank(tile.type)) continue;
          const closestX = Math.max(c, Math.min(x, c + 1));
          const closestZ = Math.max(r, Math.min(z, r + 1));
          const dx = x - closestX;
          const dz = z - closestZ;
          if (dx * dx + dz * dz < rad * rad) return true;
        }
      }
      return false;
    }

    resolveTankGridCollision(tank) {
      const isBulldozer = (tank.def && tank.def.weaponType === 'bulldozer_blade') || tank.weaponType === 'bulldozer_blade';
      const rad = tank.radius;
      const minC = Math.floor(tank.x - rad - 0.5);
      const maxC = Math.floor(tank.x + rad + 0.5);
      const minR = Math.floor(tank.z - rad - 0.5);
      const maxR = Math.floor(tank.z + rad + 0.5);

      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const tile = this.getTile(c, r);
          if (!this.isSolidForTank(tile.type)) continue;

          // Bulldozer with plow DOWN smashes destructible obstacles on contact
          if (isBulldozer && !tank.bladeRaised && (tile.type === 'brick' || tile.type === 'crate' || tile.type === 'barrel')) {
            this.damageTile(c, r, 999);
            continue;
          }

          // Closest point on tile AABB [c, c+1] x [r, r+1]
          const closestX = Math.max(c, Math.min(tank.x, c + 1));
          const closestZ = Math.max(r, Math.min(tank.z, r + 1));
          const dx = tank.x - closestX;
          const dz = tank.z - closestZ;
          const distSq = dx * dx + dz * dz;
          if (distSq < rad * rad) {
            if (tank.hardenedCharges > 0 && (tile.type === 'brick' || tile.type === 'crate' || tile.type === 'barrel')) {
              tank.hardenedCharges--;
              this.damageTile(c, r, 999);
              this.addTextPopup(c + 0.5, r + 0.5, 'HARDENED!', '#ffaa33');
              continue;
            }
            if (distSq > 1e-8) {
              const dist = Math.sqrt(distSq);
              const overlap = rad - dist;
              tank.x += (dx / dist) * overlap;
              tank.z += (dz / dist) * overlap;
            } else {
              // Tank center is inside solid tile: eject out nearest open face
              const dLeft = tank.x - c;
              const dRight = (c + 1) - tank.x;
              const dTop = tank.z - r;
              const dBot = (r + 1) - tank.z;
              const opts = [
                { d: dLeft, x: c - rad, z: tank.z, solid: this.isSolidForTank(this.getTile(c - 1, r).type) },
                { d: dRight, x: c + 1 + rad, z: tank.z, solid: this.isSolidForTank(this.getTile(c + 1, r).type) },
                { d: dTop, x: tank.x, z: r - rad, solid: this.isSolidForTank(this.getTile(c, r - 1).type) },
                { d: dBot, x: tank.x, z: r + 1 + rad, solid: this.isSolidForTank(this.getTile(c, r + 1).type) }
              ];
              opts.sort((a, b) => (a.solid - b.solid) || (a.d - b.d));
              tank.x = opts[0].x;
              tank.z = opts[0].z;
            }
          }
        }
      }
    }

    checkBulldozerRam(atk, vic, nx, nz) {
      if (!atk || !vic || atk.dead || atk.downed || vic.dead || vic.downed) return;
      const tDef = getTankDefObj(atk);
      const isDozer = (tDef && tDef.weaponType === 'bulldozer_blade') || (atk.def && atk.def.weaponType === 'bulldozer_blade') || atk.weaponType === 'bulldozer_blade';
      const hasHardenedII = !!(atk.effects && atk.effects.has('Hardened II'));
      if ((!isDozer || atk.bladeRaised) && !hasHardenedII) return;

      const isOpposing = this.isSimulator
        ? (atk.team && vic.team && atk.team !== vic.team)
        : (this.isDuel
          ? (atk !== vic)
          : (this.isCoop
            ? ((atk.isPlayer || atk.isTeammate) !== (vic.isPlayer || vic.isTeammate))
            : (atk.isPlayer !== vic.isPlayer)));
      if (!isOpposing) return;

      const fwdX = Math.cos(atk.bodyAngle);
      const fwdZ = Math.sin(atk.bodyAngle);
      const dot = nx * fwdX + nz * fwdZ;
      if (dot <= 0.25) return;

      atk.ramCooldown = atk.ramCooldown || 0;
      if (atk.ramCooldown <= 0) {
        atk.ramCooldown = 0.38;
        const baseRamDmg = (Number.isFinite(atk.damage) && atk.damage > 0) ? atk.damage : 20;
        const ramDmg = (!isDozer || atk.bladeRaised) && hasHardenedII ? +(baseRamDmg * 0.1).toFixed(2) : baseRamDmg;
        this.damageTank(vic, ramDmg, atk);

        // Sub-stepped knockback push so targets cannot be shoved into/through walls
        const kb = 0.52;
        if (!vic.isStationary) {
          const steps = 4;
          const stepKb = kb / steps;
          for (let s = 0; s < steps; s++) {
            vic.x += nx * stepKb;
            vic.z += nz * stepKb;
            this.resolveTankGridCollision(vic);
          }
        }

        if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.ramImpact === 'function') {
          window.BTW.Audio.ramImpact();
        }
        if (!this.isSimulator) {
          this.addParticles(vic.x, 0.45, vic.z, 7, '#ff9900', 3.6, 0.12, 10);
        }
        const ramLabel = Number.isInteger(ramDmg) ? ramDmg : +ramDmg.toFixed(1);
        this.addTextPopup(vic.x, vic.z, `RAM -${ramLabel}`, '#ff4422');
      }
    }

    resolveTankVsTank() {
      const seen = new Set();
      const list = [];
      const addTank = (t) => {
        if (t && !t.dead && !seen.has(t)) {
          seen.add(t);
          list.push(t);
        }
      };
      addTank(this.player);
      for (const e of this.enemies) addTank(e);
      if (this.allies) {
        for (const a of this.allies) addTank(a);
      }
      if (this.isCoop && !this.isCoopGuest() && this.remotePlayers) {
        for (const rp of this.remotePlayers.values()) {
          if (rp && !rp.dead && !rp.downed) addTank(rp);
        }
      }
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          const minDist = a.radius + b.radius;
          const dx = b.x - a.x;
          if (dx > minDist || dx < -minDist) continue;
          const dz = b.z - a.z;
          if (dz > minDist || dz < -minDist) continue;
          const aIsScout = a.code === 'Q' || a.role === 'scout' || (a.def && a.def.role === 'scout');
          const bIsScout = b.code === 'Q' || b.role === 'scout' || (b.def && b.def.role === 'scout');
          if (aIsScout || bIsScout) continue; // Tanks can drive through scouts
          const d = Math.hypot(dx, dz);
          if (d > 0 && d < minDist) {
            const push = (minDist - d) * 0.5;
            const nx = dx / d;
            const nz = dz / d;
            const aLocked = a.isStationary || a.isTeammate || a.isSieged || (a.siegeProgress || 0) > 0;
            const bLocked = b.isStationary || b.isTeammate || b.isSieged || (b.siegeProgress || 0) > 0;
            if (!aLocked) {
              a.x -= nx * push;
              a.z -= nz * push;
              this.resolveTankGridCollision(a);
            }
            if (!bLocked) {
              b.x += nx * push;
              b.z += nz * push;
              this.resolveTankGridCollision(b);
            }

            // Check Bulldozer ramming damage & knockback (20 damage per hit)
            this.checkBulldozerRam(a, b, nx, nz);
            this.checkBulldozerRam(b, a, -nx, -nz);
          }
        }
      }
    }

    updateTankFrontShield(tank, dt) {
      if (!tank || tank.dead || tank.downed) return;
      const wType = (tank.def && tank.def.weaponType) || tank.weaponType;
      if (wType !== 'shield_projector') return;
      if (!tank.frontShield) {
        tank.frontShield = { hp: 3, maxHp: 3, regenTimer: 0 };
      }
      if (tank.frontShield.hp <= 0) {
        tank.frontShield.regenTimer = Math.max(0, (tank.frontShield.regenTimer || 0) - dt);
        if (tank.frontShield.regenTimer <= 0) {
          tank.frontShield.hp = tank.frontShield.maxHp || 3;
          this.addTextPopup(tank.x, tank.z - 0.3, 'SHIELD UP!', '#38bdf8');
        }
      }
    }

    update(dt, input) {
      const _twStart = this.isTerritory ? performance.now() : 0;
      let _twEnemiesMs = 0, _twAlliesMs = 0, _twColMs = 0, _twSpMs = 0;
      this.elapsed += dt;
      if (this.spawnGraceTimer > 0) this.spawnGraceTimer = Math.max(0, this.spawnGraceTimer - dt);
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.6);
      if (this.dynLight.radius > 0) this.dynLight.radius = Math.max(0, this.dynLight.radius - dt * 26.0);

      this.bfsTimer -= dt;
      if (this.bfsTimer <= 0) {
        this.bfsTimer = 0.35;
        this.computeBFS();
      }

      // 0B. Process staggered pending shots before player/AI fire so newly queued shots wait their full delay
      if (this.pendingShots && this.pendingShots.length > 0) {
        const remaining = [];
        for (const ps of this.pendingShots) {
          ps.delay -= dt;
          if (ps.delay <= 1e-6) {
            if (ps.tank && !ps.tank.dead && !ps.tank.downed) {
              ps.fn();
            }
          } else {
            remaining.push(ps);
          }
        }
        this.pendingShots = remaining;
      }

      // Animate siege transformation progress smoothly
      const updateSiege = (t) => {
        if (!t) return;
        if (t.isSieged) {
          t.siegeProgress = Math.min(1.0, (t.siegeProgress || 0) + dt * 3.0);
        } else if ((t.siegeProgress || 0) > 0) {
          t.siegeProgress = Math.max(0.0, t.siegeProgress - dt * 3.0);
        }
      };
      updateSiege(this.player);
      for (const e of this.enemies) updateSiege(e);
      if (this.remotePlayers) {
        for (const rp of this.remotePlayers.values()) updateSiege(rp);
      }

      // Regenerate mana (15/sec up to 100) for Potion Tanks
      const updateMana = (t) => {
        if (!t || t.dead) return;
        const wType = (t.def && t.def.weaponType) || t.weaponType;
        if (wType === 'potion_cannon') {
          if (t.mana === undefined) {
            t.maxMana = 100;
            t.mana = 100;
          }
          t.mana = Math.min(t.maxMana || 100, t.mana + 15 * dt);
        }
      };
      updateMana(this.player);
      for (const e of this.enemies) updateMana(e);
      if (this.allies) for (const a of this.allies) updateMana(a);
      if (this.remotePlayers) for (const rp of this.remotePlayers.values()) updateMana(rp);
      if (this.simTanks) for (const st of this.simTanks) updateMana(st);
      if (this.teammate) updateSiege(this.teammate);

      // 1. Update Player
      const p = this.player;
      if (p && !p.dead) {
        p.inCoverBuff = false;
        if (this.isTerritory && this.coverSpots) {
          for (const cs of this.coverSpots) {
            if (cs.team === 'player' && (Math.hypot(p.x - cs.hideX, p.z - cs.hideZ) <= 2.2 || Math.hypot(p.x - cs.peekX, p.z - cs.peekZ) <= 2.2)) {
              p.inCoverBuff = true;
              break;
            }
          }
        }
        if (p.downed) {
          // Downed players cannot move or shoot
          input.moveX = 0;
          input.moveZ = 0;
          input.firing = false;
          input.fireJustPressed = false;
          if (Math.random() < 0.28) {
            this.addParticles(p.x, 0.42, p.z, 1, '#2c2c2c', 0.8, 0.16, -1.8, 0.1);
          }
        }

        if (p.flash > 0) p.flash = Math.max(0, p.flash - dt);
        if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - dt * 5.5);
        if (p.shieldTimer > 0) p.shieldTimer = Math.max(0, p.shieldTimer - dt);
        if (p.speedBoostTimer > 0) p.speedBoostTimer = Math.max(0, p.speedBoostTimer - dt);
        if (p.netStuckTimer > 0) p.netStuckTimer = Math.max(0, p.netStuckTimer - dt);
        if (p.netSlowTimer > 0) p.netSlowTimer = Math.max(0, p.netSlowTimer - dt);
        if (p.invisibleTimer > 0) p.invisibleTimer = Math.max(0, p.invisibleTimer - dt);
        this.applyTankKnockback(p, dt);
        if (p.hasRegenCore && p.hp > 0 && p.hp < p.maxHp) {
          p.regenOutOfCombatTimer = (p.regenOutOfCombatTimer || 0) + dt;
          if (p.regenOutOfCombatTimer >= 3.5) {
            p.hp = Math.min(p.maxHp, p.hp + Math.min(18, p.maxHp * 0.025) * dt);
          }
        }
        if (this.updateTechEffects) this.updateTechEffects(p, dt);
        if (this.updateEnemyStatusEffects) this.updateEnemyStatusEffects(dt);
        const teamFR = this.getTeamBuff ? this.getTeamBuff(p, 'fireRateMult') : 1.0;
        const stimMult = (p.stimTimer > 0) ? 2.0 : 1.0;
        if (p.fireCooldown > 0) {
          const coolRate = (p.speedBoostTimer > 0 ? 1.3 : 1.0) * ((p.netStuckTimer > 0 || p.netSlowTimer > 0) ? 0.5 : 1.0) * teamFR * stimMult;
          p.fireCooldown = Math.max(0, p.fireCooldown - dt * coolRate);
        }
        if (p.secondaryFireCooldown > 0) {
          const coolRate = (p.speedBoostTimer > 0 ? 1.3 : 1.0) * ((p.netStuckTimer > 0 || p.netSlowTimer > 0) ? 0.5 : 1.0) * teamFR * stimMult;
          p.secondaryFireCooldown = Math.max(0, p.secondaryFireCooldown - dt * coolRate);
        }
        if (p.ramCooldown > 0) p.ramCooldown = Math.max(0, p.ramCooldown - dt);
        if (p.sniperKillGraceTimer > 0) p.sniperKillGraceTimer = Math.max(0, p.sniperKillGraceTimer - dt);
        this.updateTankFrontShield(p, dt);

        if (!p.downed) {
          const teamSpd = this.getTeamBuff ? this.getTeamBuff(p, 'speedMult') : 1.0;
          const effSpeed = p.speed * (p.speedBoostTimer > 0 ? 1.4 : 1.0) * (p.netSlowTimer > 0 ? 0.35 : 1.0) * teamSpd * (p.effectSpeedMult || 1.0);
          const prevPX = p.x;
          const prevPZ = p.z;
          this.moveTank(p, input.moveX * effSpeed, input.moveZ * effSpeed, dt);
          const movedDist = Math.hypot(p.x - prevPX, p.z - prevPZ);
          if (movedDist > 0.001 && !this.isSimulator && this.game && typeof this.game.recordAiTankStat === 'function') {
            p._aiDistAcc = (p._aiDistAcc || 0) + movedDist;
            if (p._aiDistAcc >= 1.0) {
              const whole = Math.floor(p._aiDistAcc);
              p._aiDistAcc -= whole;
              this.game.recordAiTankStat('distanceDriven', whole);
            }
          }

          const wType = (p.def && p.def.weaponType) || 'cannon';
          if (isTankFixedHull(p)) {
            p.turretAngle = p.bodyAngle;
          } else if (wType === 'sniper_rifle' && p.sniperLockedTarget && !p.sniperLockedTarget.dead && !input.fireJustPressed) {
            const lockAng = Math.atan2(p.sniperLockedTarget.z - p.z, p.sniperLockedTarget.x - p.x);
            p.turretAngle = rotateToward(p.turretAngle, lockAng, 14.0 * dt);
          } else if (input.aimActive) {
            const desiredTurret = Math.atan2(input.aimWorldZ - p.z, input.aimWorldX - p.x);
            if (input.fireJustPressed) {
              p.turretAngle = desiredTurret;
            } else {
              p.turretAngle = rotateToward(p.turretAngle, desiredTurret, 14.0 * dt);
            }
          }
          if (wType === 'detonator_cannon' || wType === 'splitter_cannon') {
            if (p.activeDetonatorBullet && (p.activeDetonatorBullet.life <= 0 || p.activeDetonatorBullet.detonated)) {
              p.activeDetonatorBullet = null;
            }
            if (!input.firing) {
              p.detonateHoldLock = false;
            }
            if (p.activeDetonatorBullet) {
              if (input.fireJustPressed) {
                const detRes = this.detonateBullet(p.activeDetonatorBullet);
                p.detonateHoldLock = true;
                if (detRes && (this.isDuel || this.isCoop) && this.game.net && typeof this.game.net.send === 'function') {
                  this.game.net.send({
                    type: 'detonate',
                    id: detRes.id,
                    shooterId: this.game.net.myId,
                    x: +detRes.x.toFixed(3),
                    z: +detRes.z.toFixed(3)
                  });
                }
              }
            } else {
              if (input.fireJustPressed) {
                p.detonateHoldLock = false;
              }
              if (!p.detonateHoldLock && (input.firing || input.fireJustPressed) && p.fireCooldown <= 0) {
                p.fireCooldown = 1.0 / p.fireRate;
                p.lastFireCooldown = p.fireCooldown;
                const myNetId = this.game.net && this.game.net.myId ? this.game.net.myId : 'local';
                const projId = `${myNetId}_${++this.nextProjectileSeq}`;
                this.fireTankWeapon(p, input.aimWorldX, input.aimWorldZ, { slot: 'primary', projectileId: projId });
                this.emitFireNet(p, input.aimWorldX, input.aimWorldZ, 'primary', projId);
              }
            }
          } else if (wType === 'teleporter_cannon') {
            if (p.activeTeleporterGhost && p.activeTeleporterGhost.life <= 0) {
              p.activeTeleporterGhost = null;
            }
            if (!input.firing) {
              p.teleportHoldLock = false;
            }
            if (p.activeTeleporterGhost) {
              if (input.fireJustPressed) {
                this.teleportTankToGhost(p, p.activeTeleporterGhost);
                p.teleportHoldLock = true;
              }
            } else {
              if (input.fireJustPressed) {
                p.teleportHoldLock = false;
              }
              if (!p.teleportHoldLock && (input.firing || input.fireJustPressed) && p.fireCooldown <= 0) {
                p.fireCooldown = 1.0 / p.fireRate;
                p.lastFireCooldown = p.fireCooldown;
                const myNetId = this.game.net && this.game.net.myId ? this.game.net.myId : 'local';
                const projId = `${myNetId}_${++this.nextProjectileSeq}`;
                this.fireTankWeapon(p, input.aimWorldX, input.aimWorldZ, { slot: 'primary', projectileId: projId });
                this.emitFireNet(p, input.aimWorldX, input.aimWorldZ, 'primary', projId);
              }
            }
          } else if (wType === 'burst_cannon') {
            const effRate = (p.netStuckTimer > 0 || p.netSlowTimer > 0) ? (p.fireRate * 0.5) : p.fireRate;
            const burstGap = (p.def && p.def.burstInterval) || 0.065;
            if (p.burstShotsLeft > 0) {
              p.burstTimer = (p.burstTimer || 0) - dt;
              if (p.burstTimer <= 0) {
                this.fireTankWeapon(p, input.aimWorldX, input.aimWorldZ, { slot: 'primary' });
                this.emitFireNet(p, input.aimWorldX, input.aimWorldZ, 'primary', null);
                p.burstShotsLeft--;
                if (p.burstShotsLeft > 0) {
                  p.burstTimer = burstGap;
                } else {
                  p.fireCooldown = 1.0 / effRate;
                  p.lastFireCooldown = p.fireCooldown;
                }
              }
            } else if ((input.firing || input.fireJustPressed) && p.fireCooldown <= 0) {
              const totalBurst = (p.def && p.def.burstCount) || 3;
              this.fireTankWeapon(p, input.aimWorldX, input.aimWorldZ, { slot: 'primary' });
              this.emitFireNet(p, input.aimWorldX, input.aimWorldZ, 'primary', null);
              p.burstShotsLeft = Math.max(0, totalBurst - 1);
              p.burstTimer = burstGap;
              p.fireCooldown = (p.burstShotsLeft * burstGap) + (1.0 / effRate);
              p.lastFireCooldown = p.fireCooldown;
            }
          } else if (wType === 'sniper_rifle') {
            const hasOpenLock = !!(p.specialUpgradeId === 'sniper_open_lock' || (p.effects && p.effects.has('Exposed Lock-On')));
            const inCov = this.isTankInCover(p) || hasOpenLock;
            const targetPool = this.isDuel
              ? Array.from((this.remotePlayers || new Map()).values()).filter((t) => t && !t.dead && !t.downed)
              : (this.enemies || []).filter((t) => t && !t.dead);
            // Pick target closest to cursor (or nearest uncovered target along aim/in range)
            let aimTarget = null;
            let bestCursorD = 3.2;
            for (const t of targetPool) {
              const dc = Math.hypot(t.x - input.aimWorldX, t.z - input.aimWorldZ);
              if (dc < bestCursorD) {
                bestCursorD = dc;
                aimTarget = t;
              }
            }
            if (inCov) {
              if (p.sniperCoverShotsLeft === undefined) p.sniperCoverShotsLeft = 15;
              if (p.sniperCoverTimer === undefined) p.sniperCoverTimer = 0;
              if (p.sniperKillGraceTimer === undefined) p.sniperKillGraceTimer = 0;

              if (p.sniperCoverShotsLeft <= 0) {
                p.sniperCoverTimer -= dt;
                if (p.sniperCoverTimer <= 0) {
                  p.sniperCoverShotsLeft = 15;
                  p.sniperCoverTimer = 0;
                  p.sniperCoverTarget = null;
                  p.sniperLockedTarget = null;
                }
              } else {
                p.sniperCoverTimer = Math.max(0, p.sniperCoverTimer - dt);
                if (p.sniperCoverTarget && (p.sniperCoverTarget.dead || this.isTargetBehindCover(p, p.sniperCoverTarget))) {
                  p.sniperCoverTarget = null;
                }

                // Tapping on an enemy acquires or switches target
                if (input.fireJustPressed && aimTarget) {
                  if (this.isTargetBehindCover(p, aimTarget)) {
                    this.addTextPopup(p.x, p.z - 0.3, 'TARGET IN COVER!', '#f87171');
                  } else if (aimTarget !== p.sniperCoverTarget) {
                    const hadPrevTarget = !!p.sniperCoverTarget;
                    p.sniperCoverTarget = aimTarget;
                    if (hadPrevTarget) {
                      if (p.sniperKillGraceTimer > 0) {
                        p.sniperKillGraceTimer = 0;
                        p.sniperCoverTimer = Math.min(p.sniperCoverTimer, 0.1);
                        this.addTextPopup(p.x, p.z - 0.35, 'KILL RETARGET!', '#4cd964');
                      } else {
                        p.sniperCoverTimer = 2.0;
                        p.fireCooldown = 2.0;
                        p.lastFireCooldown = 2.0;
                        this.addTextPopup(p.x, p.z - 0.35, 'SWITCHING TARGET (2s)', '#fbbf24');
                      }
                    } else if (p.sniperKillGraceTimer > 0) {
                      p.sniperKillGraceTimer = 0;
                      p.sniperCoverTimer = Math.min(p.sniperCoverTimer, 0.1);
                      this.addTextPopup(p.x, p.z - 0.35, 'KILL RETARGET!', '#4cd964');
                    }
                  }
                } else if (!p.sniperCoverTarget && (input.firing || input.fireJustPressed)) {
                  // Initial lock acquisition when holding/tapping fire without a current lock
                  let lockTarget = (aimTarget && !this.isTargetBehindCover(p, aimTarget)) ? aimTarget : null;
                  if (!lockTarget) {
                    let minTD = 24.0;
                    for (const t of targetPool) {
                      const d = Math.hypot(t.x - p.x, t.z - p.z);
                      if (d < minTD && !this.isTargetBehindCover(p, t)) {
                        minTD = d;
                        lockTarget = t;
                      }
                    }
                  }
                  if (lockTarget) {
                    p.sniperCoverTarget = lockTarget;
                    if (p.sniperKillGraceTimer > 0) {
                      p.sniperKillGraceTimer = 0;
                    }
                  }
                }

                const lockTarget = p.sniperCoverTarget;
                p.sniperLockedTarget = lockTarget;

                // Keep tracking & firing shots even after letting go once locked on
                if (lockTarget && p.sniperCoverTimer <= 0) {
                  const tx = lockTarget.x;
                  const tz = lockTarget.z;
                  p.turretAngle = Math.atan2(tz - p.z, tx - p.x);
                  this.fireTankWeapon(p, tx, tz, { slot: 'primary', sniperTarget: lockTarget });
                  this.emitFireNet(p, tx, tz, 'primary', null);
                  p.sniperCoverShotsLeft--;
                  p.sniperCoverTimer = p.sniperCoverShotsLeft > 0 ? 0.4 : 3.0;
                  if (p.sniperCoverShotsLeft <= 0) {
                    p.sniperCoverTarget = null;
                    p.sniperLockedTarget = null;
                  }
                  p.fireCooldown = p.sniperCoverTimer;
                  p.lastFireCooldown = p.sniperCoverTimer;
                }
              }
              p.sniperCharge = 0;
            } else {
              if (!p.sniperOpenLocked && p.sniperCoverTarget && !p.sniperCoverTarget.dead && !this.isTargetBehindCover(p, p.sniperCoverTarget)) {
                p.sniperOpenLocked = true;
              }
              if (p.sniperOpenLocked) {
                p.sniperCoverTimer = Math.max(0, (p.sniperCoverTimer || 0) - dt);
                if (p.sniperCoverTarget && (p.sniperCoverTarget.dead || this.isTargetBehindCover(p, p.sniperCoverTarget))) {
                  p.sniperCoverTarget = null;
                  p.sniperLockedTarget = null;
                  p.sniperOpenLocked = false;
                } else if (input.fireJustPressed && aimTarget) {
                  if (this.isTargetBehindCover(p, aimTarget)) {
                    this.addTextPopup(p.x, p.z - 0.3, 'TARGET IN COVER!', '#f87171');
                  } else if (aimTarget !== p.sniperCoverTarget) {
                    p.sniperCoverTarget = aimTarget;
                    if (p.sniperKillGraceTimer > 0) {
                      p.sniperKillGraceTimer = 0;
                      p.sniperCoverTimer = Math.min(p.sniperCoverTimer, 0.1);
                      this.addTextPopup(p.x, p.z - 0.35, 'KILL RETARGET!', '#4cd964');
                    } else {
                      p.sniperCoverTimer = 2.0;
                      p.fireCooldown = 2.0;
                      p.lastFireCooldown = 2.0;
                      this.addTextPopup(p.x, p.z - 0.35, 'SWITCHING TARGET (2s)', '#fbbf24');
                    }
                  }
                }
                const lockTarget = p.sniperCoverTarget;
                p.sniperLockedTarget = lockTarget;
                if (lockTarget && p.sniperCoverTimer <= 0) {
                  const tx = lockTarget.x;
                  const tz = lockTarget.z;
                  p.turretAngle = Math.atan2(tz - p.z, tx - p.x);
                  this.fireTankWeapon(p, tx, tz, { slot: 'primary', sniperTarget: lockTarget });
                  this.emitFireNet(p, tx, tz, 'primary', null);
                  const cd = 1.0 / Math.max(0.2, p.fireRate || 1.75);
                  p.sniperCoverTimer = cd;
                  p.fireCooldown = cd;
                  p.lastFireCooldown = cd;
                }
              } else {
                p.sniperCoverShotsLeft = 15;
                p.sniperCoverTimer = 0;
                const blockedAim = aimTarget && this.isTargetBehindCover(p, aimTarget);
                if (input.fireJustPressed && aimTarget && !blockedAim && p.sniperKillGraceTimer > 0) {
                  p.sniperKillGraceTimer = 0;
                  p.sniperCoverTarget = aimTarget;
                  p.sniperLockedTarget = aimTarget;
                  p.sniperOpenLocked = true;
                  p.sniperCoverTimer = 0;
                  p.sniperCharge = 0;
                  this.addTextPopup(p.x, p.z - 0.35, 'KILL RETARGET!', '#4cd964');
                } else {
                  p.sniperLockedTarget = (!blockedAim && aimTarget) ? aimTarget : null;
                  if (input.firing) {
                    if (blockedAim) {
                      p.sniperCharge = 0;
                      if (input.fireJustPressed) this.addTextPopup(p.x, p.z - 0.3, 'TARGET IN COVER!', '#f87171');
                    } else {
                      p.sniperCharge = Math.min(3.0, (p.sniperCharge || 0) + dt * (p.inCoverBuff ? 2.0 : 1.0));
                      if (p.sniperCharge >= 3.0) {
                        p.sniperCharge = 0;
                        let lockTgt = aimTarget;
                        if (!lockTgt) {
                          let minTD = 24.0;
                          for (const t of targetPool) {
                            const d = Math.hypot(t.x - p.x, t.z - p.z);
                            if (d < minTD && !this.isTargetBehindCover(p, t)) {
                              minTD = d;
                              lockTgt = t;
                            }
                          }
                        }
                        const tx = lockTgt ? lockTgt.x : input.aimWorldX;
                        const tz = lockTgt ? lockTgt.z : input.aimWorldZ;
                        if (lockTgt) {
                          p.sniperCoverTarget = lockTgt;
                          p.sniperLockedTarget = lockTgt;
                          p.sniperOpenLocked = true;
                          p.sniperCoverTimer = 1.0 / Math.max(0.2, p.fireRate || 1.75);
                          p.fireCooldown = p.sniperCoverTimer;
                          p.lastFireCooldown = p.sniperCoverTimer;
                        }
                        this.fireTankWeapon(p, tx, tz, { slot: 'primary', sniperTarget: lockTgt || null });
                        this.emitFireNet(p, tx, tz, 'primary', null);
                      }
                    }
                  } else {
                    p.sniperCharge = 0;
                  }
                }
              }
            }
          } else if (wType === 'bulldozer_blade') {
            if (input.fireJustPressed && p.fireCooldown <= 0) {
              p.bladeRaised = !p.bladeRaised;
              p.fireCooldown = 0.22;
              const baseSpd = p.baseSpeed || (p.def && p.def.baseSpeed) || 3.8;
              p.speed = p.bladeRaised ? baseSpd * 2.0 : baseSpd * 0.9;
              if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.hydraulicToggle === 'function') {
                window.BTW.Audio.hydraulicToggle(p.bladeRaised);
              }
              if ((this.isDuel || this.isCoop) && this.game.net && typeof this.game.net.send === 'function') {
                this.game.net.send({
                  type: 'bulldozer_toggle',
                  id: this.game.net.myId,
                  bladeRaised: p.bladeRaised
                });
              }
            }
          } else {
            if ((input.firing || input.fireJustPressed) && p.fireCooldown <= 0) {
              const isCrucioSieged = (p.hullStyle === 'siege_tank' || (p.def && p.def.hullStyle === 'siege_tank')) && (p.isSieged || (p.siegeProgress || 0) > 0);
              let currentRate = p.fireRate;
              if (isCrucioSieged) {
                const upgradeRatio = p.fireRate / ((p.def && p.def.baseFireRate) || 1.5);
                currentRate = 1.11 * upgradeRatio; // 3/10 shooting speed rating
              }
              const effRate = ((p.netStuckTimer > 0 || p.netSlowTimer > 0) ? (currentRate * 0.5) : currentRate) * (p.inCoverBuff ? 1.5 : 1.0);
              p.fireCooldown = 1.0 / effRate;
              p.lastFireCooldown = p.fireCooldown;
              this.fireTankWeapon(p, input.aimWorldX, input.aimWorldZ, { slot: 'primary' });
              this.emitFireNet(p, input.aimWorldX, input.aimWorldZ, 'primary', null);
            }
            if ((input.firing || input.fireJustPressed) && p.secondaryFireRate > 0 && p.secondaryFireCooldown <= 0) {
              const effSecRate = (p.netStuckTimer > 0 || p.netSlowTimer > 0) ? (p.secondaryFireRate * 0.5) : p.secondaryFireRate;
              p.secondaryFireCooldown = 1.0 / effSecRate;
              this.fireTankWeapon(p, input.aimWorldX, input.aimWorldZ, { slot: 'secondary' });
              this.emitFireNet(p, input.aimWorldX, input.aimWorldZ, 'secondary', null);
            }
          }
        }
      }

      // 1B. Update Remote Players & Revive Mechanics (Unlimited Players)
      if (this.remotePlayers) {
        let nearbyDownedAlly = null;
        for (const [rId, rp] of this.remotePlayers.entries()) {
          if (rp.targetX !== undefined && rp.targetZ !== undefined && dt > 0) {
            const prevX = rp.x;
            const prevZ = rp.z;
            const distToTarget = Math.hypot(rp.targetX - rp.x, rp.targetZ - rp.z);
            if (distToTarget > 2.5) {
              rp.x = rp.targetX;
              rp.z = rp.targetZ;
            } else {
              const alpha = Math.min(1, 18.0 * dt);
              rp.x += (rp.targetX - rp.x) * alpha;
              rp.z += (rp.targetZ - rp.z) * alpha;
            }
            rp.vx = (rp.x - prevX) / dt;
            rp.vz = (rp.z - prevZ) / dt;
          }
          if (rp.targetBodyAngle !== undefined) {
            rp.bodyAngle += angleDiff(rp.bodyAngle || 0, rp.targetBodyAngle) * Math.min(1, 16.0 * dt);
          }
          if (rp.targetTurretAngle !== undefined) {
            rp.turretAngle += angleDiff(rp.turretAngle || 0, rp.targetTurretAngle) * Math.min(1, 18.0 * dt);
          }
          if (rp.flash > 0) rp.flash = Math.max(0, rp.flash - dt);
          if (rp.recoil > 0) rp.recoil = Math.max(0, rp.recoil - dt * 5.5);
          if (rp.shieldTimer > 0) rp.shieldTimer = Math.max(0, rp.shieldTimer - dt);
          if (rp.ramCooldown > 0) rp.ramCooldown = Math.max(0, rp.ramCooldown - dt);

          if (rp.downed && Math.random() < 0.28) {
            this.addParticles(rp.x, 0.42, rp.z, 1, '#2c2c2c', 0.8, 0.16, -1.8, 0.1);
          }

          if (this.isCoop && p && !p.downed && rp.downed && rp.isTeammate) {
            if (Math.hypot(p.x - rp.x, p.z - rp.z) <= 2.2) {
              nearbyDownedAlly = { id: rId, tank: rp };
            }
          }
        }

        if (nearbyDownedAlly) {
          this.revivingTarget = nearbyDownedAlly.tank;
          this.reviveProgress = (this.reviveProgress || 0) + dt;
          if (this.reviveProgress >= 2.5) {
            this.revivePlayer(nearbyDownedAlly.id);
            if (this.game.net) {
              if (this.game.net.isHost) {
                this.game.net.broadcastToGuests({ type: 'revive', targetId: nearbyDownedAlly.id });
              } else {
                this.game.net.sendToHost({ type: 'revive', targetId: nearbyDownedAlly.id });
              }
            }
            this.reviveProgress = 0;
            this.revivingTarget = null;
          }
        } else {
          this.reviveProgress = 0;
          this.revivingTarget = null;
        }
      }

      // 2. Update Enemies & Bosses
      if (this.isTerritory) {
        const playerIsRed = !!(this.player && !this.isSpectator && this.player.team === 'enemy');
        const playerIsBlue = !!(this.player && !this.isSpectator && this.player.team !== 'enemy');
        this._twAlliesList = [...(playerIsBlue ? [this.player] : []), ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : []), ...(this.allies || [])].filter((t) => t && !t.dead && !t.downed);
        this._twEnemyList = [...(playerIsRed ? [this.player] : []), ...(this.enemies || [])].filter((t) => t && !t.dead && !t.downed);
      } else {
        this._twAlliesList = null;
        this._twEnemyList = null;
      }
      const _tEn0 = this.isTerritory ? performance.now() : 0;
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
        if (e.recoil > 0) e.recoil = Math.max(0, e.recoil - dt * 4.5);
        if (e.netStuckTimer > 0) e.netStuckTimer = Math.max(0, e.netStuckTimer - dt);
        if (e.netSlowTimer > 0) e.netSlowTimer = Math.max(0, e.netSlowTimer - dt);
        if (e.fireCooldown > 0) {
          const coolRate = (e.netStuckTimer > 0 || e.netSlowTimer > 0) ? 0.5 : 1.0;
          e.fireCooldown = Math.max(0, e.fireCooldown - dt * coolRate);
        }
        if (e.ramCooldown > 0) e.ramCooldown = Math.max(0, e.ramCooldown - dt);

        if (e.isRemoteOpponent || e.isOpponent) {
          // Remote human player controlled over network, don't run AI!
          continue;
        }

        // On Guest in Co-Op, enemies are driven by Host sync packets
        if (this.isCoop && this.game.net && !this.game.net.isHost) {
          if (e.isSieged) {
            if (e.targetX !== undefined) {
              e.x = e.targetX;
              e.z = e.targetZ;
            }
          } else if (e.targetX !== undefined) {
            const dist = Math.hypot(e.targetX - e.x, e.targetZ - e.z);
            if (dist > 1.8) {
              e.x = e.targetX;
              e.z = e.targetZ;
            } else {
              e.x += (e.targetX - e.x) * 16.0 * dt;
              e.z += (e.targetZ - e.z) * 16.0 * dt;
            }
          }
          if (e.targetBodyAngle !== undefined) {
            e.bodyAngle += angleDiff(e.bodyAngle, e.targetBodyAngle) * 14.0 * dt;
          }
          if (e.targetTurretAngle !== undefined) {
            e.turretAngle += angleDiff(e.turretAngle, e.targetTurretAngle) * 16.0 * dt;
          }
          continue;
        }

        if (e.hasRegenCore && e.hp > 0 && e.hp < e.maxHp) {
          e.regenOutOfCombatTimer = (e.regenOutOfCombatTimer || 0) + dt;
          if (e.regenOutOfCombatTimer >= 3.5) {
            e.hp = Math.min(e.maxHp, e.hp + Math.min(18, e.maxHp * 0.025) * dt);
          }
        }
        this.applyTankKnockback(e, dt);
        // High Beams: blind enemy tanks directly in front of player/ally hull
        const hbSources = [p, ...(this.allies || [])].filter((t) => t && !t.dead && t.effects && t.effects.has('High Beams'));
        for (const src of hbSources) {
          const dxHb = e.x - src.x;
          const dzHb = e.z - src.z;
          const dHb = Math.hypot(dxHb, dzHb);
          if (dHb > 0.01 && dHb <= 11.0) {
            const dotHb = (Math.cos(src.bodyAngle) * dxHb + Math.sin(src.bodyAngle) * dzHb) / dHb;
            if (dotHb >= 0.88 && this.hasLineOfSight(src.x, src.z, e.x, e.z, false)) {
              e.blindedTimer = 0.25;
            }
          }
        }
        if (this.isTerritory) {
          this.updateTerritoryUnitAI(e, dt);
        } else {
          this.updateEnemyAI(e, dt);
        }
      }
      this.enemies = this.enemies.filter((e) => !e.dead);
      if (this.isTerritory) _twEnemiesMs = performance.now() - _tEn0;

      // 2B. Update Allied AI Tanks (Territory War & Teammate Bots)
      const _tAl0 = this.isTerritory ? performance.now() : 0;
      if (this.allies && this.allies.length > 0) {
        for (const ally of this.allies) {
          if (ally.dead) continue;
          if (ally.shieldTimer > 0) ally.shieldTimer = Math.max(0, ally.shieldTimer - dt);
          if (ally.flash > 0) ally.flash = Math.max(0, ally.flash - dt);
          if (ally.recoil > 0) ally.recoil = Math.max(0, ally.recoil - dt * 4.5);
          this.applyTankKnockback(ally, dt);
          if (this.isCoop && this.game.net && !this.game.net.isHost) {
            if (ally.targetX !== undefined) {
              const dist = Math.hypot(ally.targetX - ally.x, ally.targetZ - ally.z);
              if (dist > 1.8) {
                ally.x = ally.targetX;
                ally.z = ally.targetZ;
              } else {
                ally.x += (ally.targetX - ally.x) * 16.0 * dt;
                ally.z += (ally.targetZ - ally.z) * 16.0 * dt;
              }
            }
            if (ally.targetBodyAngle !== undefined) {
              ally.bodyAngle += angleDiff(ally.bodyAngle, ally.targetBodyAngle) * 14.0 * dt;
            }
            if (ally.targetTurretAngle !== undefined) {
              ally.turretAngle += angleDiff(ally.turretAngle, ally.targetTurretAngle) * 16.0 * dt;
            }
            continue;
          }
          this.updateTerritoryUnitAI(ally, dt);
        }
        this.allies = this.allies.filter((a) => !a.dead);
      }
      if (this.isTerritory) _twAlliesMs = performance.now() - _tAl0;

      const _tCol0 = this.isTerritory ? performance.now() : 0;
      this.resolveTankVsTank();
      if (this.isTerritory) _twColMs = performance.now() - _tCol0;

      // Check if player returns to a base location to convert 5 spawn tokens into a teammate bot
      this.checkPlayerBaseTokens();

      // AI Team upgrades & Passive Nano-Repair regeneration
      this.updateAITeamUpgrades(dt);
      this.updateTeamPassiveRegen(dt);

      // 3. Survival, Generator Siege & Territory Wave Spawner & Player Respawn
      if (this.isGeneratorSiege) {
        this.updateGeneratorSiege(dt);
      } else if (this.isTerritory) {
        const _tSp0 = performance.now();
        this.updateStrongpoints(dt);
        if (!this.isCoopGuest()) {
          this.territoryWaveTimer -= dt;
          if (this.territoryWaveTimer <= 0) {
            const twRate = Math.max(0.25, (this.territorySetupConfig && this.territorySetupConfig.spawnRate) || 1.0);
            this.territoryWaveTimer = 14.0 / twRate;
            this.spawnTerritoryWave();
          }
        }
        _twSpMs = performance.now() - _tSp0;
        // Territory War Player Respawn Countdown
        if (p && !this.isSpectator && p.dead && this.playerRespawnTimer > 0) {
          this.playerRespawnTimer -= dt;
          if (this.playerRespawnTimer <= 0) {
            this.respawnPlayerTerritory();
          }
        }
      } else if (this.isSurvival && p && !this.hasRemainingCombatEnemies()) {
        if (this.fogOfWar && this.enemies.length > 0) {
          for (const sc of this.enemies) {
            this.addParticles(sc.x, 0.4, sc.z, 8, '#88ccee', 3.0, 0.2, 6, 0.8);
          }
          this.enemies = [];
        }
        if (this.isSurvivalDraft && !this.isCoop && this.wave > 1 && this.lastDraftedForWave !== this.wave) {
          if (!this.awaitingDraft) {
            this.awaitingDraft = true;
            this.lastDraftedForWave = this.wave;
            this.applyDraftAllyRoundDecay();
            if (this.game && typeof this.game.openSurvivalDraftModal === 'function') {
              this.game.openSurvivalDraftModal(this.wave - 1);
            }
          }
        } else if (!this.awaitingDraft) {
          // In Co-Op, only Host spawns waves
          if (!this.isCoop || (this.game.net && this.game.net.isHost)) {
            this.waveCooldown -= dt;
            if (this.waveCooldown <= 0) {
              this.spawnSurvivalWave();
            }
          }
        }
      }

      // 4. Update Bullets
      this.updateBullets(dt);

      if (this.isStealthMission) {
        let curSpotted = 0;
        for (const e of this.enemies) {
          if (e && !e.dead && e.canSeePlayerNow) curSpotted++;
        }
        this.stealthSpottedCount = curSpotted;
        if (this.stealthReinforceCooldown > 0) {
          this.stealthReinforceCooldown = Math.max(0, this.stealthReinforceCooldown - dt);
        }
        if (curSpotted >= 5 && this.stealthReinforceCooldown <= 0 && p && !p.dead) {
          this.stealthReinforceCooldown = 25.0;
          this.spawnStealthReinforcements(p.x, p.z);
        }
      }

      // 5. Update Beams
      for (const bm of this.beams) bm.life -= dt;
      this.beams = this.beams.filter((bm) => bm.life > 0);

      // 6. Update Mines
      this.updateMines(dt);
      this.updateFireZones(dt);
      this.updatePotionZones(dt);
      if (this.sensorGhosts && this.sensorGhosts.length > 0) {
        for (const sg of this.sensorGhosts) sg.life -= dt;
        this.sensorGhosts = this.sensorGhosts.filter((sg) => sg.life > 0);
      }
      // Record brief position history on enemies for Sensor Tank
      for (const en of (this.enemies || [])) {
        if (!en || en.dead) continue;
        if (!en.posHistory) en.posHistory = [];
        const lastSnap = en.posHistory[en.posHistory.length - 1];
        const nowT = this.elapsed || 0;
        if (!lastSnap || (nowT - lastSnap.t) >= 0.06) {
          en.posHistory.push({ t: nowT, x: en.x, z: en.z, bodyAngle: en.bodyAngle || 0, turretAngle: en.turretAngle || 0 });
          while (en.posHistory.length > 0 && (nowT - en.posHistory[0].t) > 3.5) {
            en.posHistory.shift();
          }
        }
      }

      // 7. Update Pickups
      this.updatePickups(dt);

      // 8. Update 3D Voxel Particles & Floating Text
      for (const pt of this.particles) {
        pt.life -= dt;
        pt.vy -= pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        if (pt.y < pt.size * 0.5) {
          pt.y = pt.size * 0.5;
          pt.vy = Math.abs(pt.vy) * 0.35;
          pt.vx *= 0.72;
          pt.vz *= 0.72;
        }
      }
      this.particles = this.particles.filter((pt) => pt.life > 0);

      for (const ft of this.floatingTexts) {
        ft.life -= dt;
        ft.y += dt * 0.9;
      }
      this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);

      for (const tm of this.treadMarks) {
        tm.life -= dt;
      }
      this.treadMarks = this.treadMarks.filter((tm) => tm.life > 0);
      if (this.isTerritory) {
        const totalMs = performance.now() - _twStart;
        const now = performance.now();
        this._twLastStatAt = this._twLastStatAt || 0;
        this._twPeakMs = Math.max(this._twPeakMs || 0, totalMs);
        if (totalMs > 35 || (now - this._twLastStatAt) >= 2000) {
          this._twLastStatAt = now;
          const entry = {
            t: +this.elapsed.toFixed(1),
            totalMs: +totalMs.toFixed(1),
            peakMs: +this._twPeakMs.toFixed(1),
            enMs: +_twEnemiesMs.toFixed(1),
            alMs: +_twAlliesMs.toFixed(1),
            colMs: +_twColMs.toFixed(1),
            spMs: +_twSpMs.toFixed(1),
            en: this.enemies.length,
            al: (this.allies || []).length,
            bul: this.bullets.length,
            cov: (this.coverSpots || []).length,
            hex: (this.territoryHexes || []).length
          };
          if (typeof window !== 'undefined') {
            if (!Array.isArray(window.BTW_TW_LOGS)) window.BTW_TW_LOGS = [];
            window.BTW_TW_LOGS.push(entry);
            if (window.BTW_TW_LOGS.length > 100) window.BTW_TW_LOGS.shift();
          }
          if (typeof document !== 'undefined') {
            let el = document.getElementById('tw-perf-overlay');
            if (!el) {
              el = document.createElement('div');
              el.id = 'tw-perf-overlay';
              el.style.cssText = 'position:fixed;bottom:8px;left:8px;z-index:9999;background:rgba(0,0,0,0.75);color:#7dd3fc;font:11px monospace;padding:4px 8px;border-radius:4px;pointer-events:none;';
              document.body.appendChild(el);
            }
            el.textContent = `TW t=${entry.t}s step=${entry.totalMs}ms (peak=${entry.peakMs}ms) [en=${entry.enMs} al=${entry.alMs} col=${entry.colMs} sp=${entry.spMs}] units=${entry.en}+${entry.al} bul=${entry.bul} cov=${entry.cov}`;
          }
          if (totalMs > 45) {
            console.error('[TW-PERF SLOW]', JSON.stringify(entry));
          }
        }
      }
    }

    updateTechEffects(p, dt) {
      if (!p || !p.effects || p.effects.size === 0) return;

      // Overage / Overage II: decays 50% every 20 seconds
      if (p.overage > 0) {
        p.overage = +(p.overage * Math.pow(0.5, dt / 20.0)).toFixed(4);
        if (p.overage < 0.01) p.overage = 0;
      }

      // Hardened: recharges 1 charge every 5 seconds up to hardenedMaxCharges
      if (p.hardenedMaxCharges > 0 && p.hardenedCharges < p.hardenedMaxCharges) {
        p.hardenedRechargeTimer = (p.hardenedRechargeTimer || 0) + dt;
        if (p.hardenedRechargeTimer >= 5.0) {
          p.hardenedRechargeTimer -= 5.0;
          p.hardenedCharges++;
        }
      }

      // Regen / Regen II: after 5s out of combat, heals 2% maxHp every 0.5s using charges
      if (p.effects.has('Regen') || p.effects.has('Regen II')) {
        p.regenOutOfCombatTimer = (p.regenOutOfCombatTimer || 0) + dt;
        if (p.regenOutOfCombatTimer >= 5.0 && p.regenTicks > 0 && p.hp < p.maxHp) {
          p.regenTickTimer = (p.regenTickTimer || 0) + dt;
          if (p.regenTickTimer >= 0.5) {
            p.regenTickTimer -= 0.5;
            p.regenTicks--;
            const heal = +(p.maxHp * 0.02).toFixed(4);
            p.hp = Math.min(p.maxHp, +(p.hp + heal).toFixed(4));
          }
        }
      }

      // Makeshift / Makeshift II: generates 4-shot front shield every 20s
      if (p.effects.has('Makeshift') || p.effects.has('Makeshift II')) {
        if ((p.makeshiftShieldShots || 0) <= 0) {
          p.makeshiftTimer = (p.makeshiftTimer || 0) + dt;
          if (p.makeshiftTimer >= 20.0) {
            p.makeshiftTimer = 0;
            p.makeshiftShieldShots = 4;
            this.addTextPopup(p.x, p.z, 'SHIELD READY!', '#33f0ff');
          }
        }
      }

      // Stim countdown
      if (p.stimTimer > 0) {
        p.stimTimer = Math.max(0, p.stimTimer - dt);
      }

      // Field: slows nearby enemies within 3.5 blocks by 25%
      if (p.effects.has('Field')) {
        for (const e of this.enemies) {
          if (!e || e.dead) continue;
        this.updateTankFrontShield(e, dt);
          if (Math.hypot(e.x - p.x, e.z - p.z) <= 3.5) {
            e.fieldSlowTimer = 0.25;
          }
        }
      }

      // Syphon countdown
      if (p.syphonTimer > 0) {
        p.syphonTimer = Math.max(0, p.syphonTimer - dt);
        if (p.syphonTimer <= 0) p.syphonStacks = 0;
      }

      // Lightweight countdown
      if (p.lightweightTimer > 0) {
        p.lightweightTimer = Math.max(0, p.lightweightTimer - dt);
      }

      // Overburner / Overburner II: 5s rear flames (subtle continuous exhaust + 0.5s burn tick)
      if (p.overburnerTimer > 0) {
        p.overburnerTimer = Math.max(0, p.overburnerTimer - dt);
        p._obFxTimer = (p._obFxTimer || 0) + dt;
        if (p._obFxTimer >= 0.09) {
          p._obFxTimer = 0;
          const backX = -Math.cos(p.bodyAngle);
          const backZ = -Math.sin(p.bodyAngle);
          this.addParticles(p.x + backX * 0.48, 0.22, p.z + backZ * 0.48, 1, Math.random() < 0.5 ? '#ff7722' : '#ffaa33', 1.4, 0.09, 2.5, 0.5);
        }
        p.overburnerTick = (p.overburnerTick || 0) + dt;
        if (p.overburnerTick >= 0.5) {
          p.overburnerTick -= 0.5;
          const backX = -Math.cos(p.bodyAngle);
          const backZ = -Math.sin(p.bodyAngle);
          this.addParticles(p.x + backX * 0.5, 0.25, p.z + backZ * 0.5, 2, '#ff6600', 1.8, 0.10, 6, 0.25);
          for (const e of this.enemies) {
            if (!e || e.dead) continue;
        this.updateTankFrontShield(e, dt);
            const dx = e.x - p.x;
            const dz = e.z - p.z;
            const d = Math.hypot(dx, dz);
            if (d <= 1.0) {
              e.burnTicksLeft = 10;
              e.burnTickTimer = e.burnTickTimer || 0.5;
              e.burnDmg = Math.max(e.burnDmg || 0, 5);
              e.burnSource = p;
            }
            if (d <= 2.0 && d > 0.01) {
              const dot = (dx / d) * backX + (dz / d) * backZ;
              if (dot > 0.35) {
                this.damageTank(e, 5, p); // 10 DPS
              }
            }
          }
        }
      }

      // Sparks: every 5s fires 2 sparks left and right 2 blocks out with 10% Burn chance
      if (p.effects.has('Sparks')) {
        p.sparksTimer = (p.sparksTimer || 0) + dt;
        if (p.sparksTimer >= 5.0) {
          p.sparksTimer -= 5.0;
          const spd = 10.0;
          const life = 2.0 / spd;
          for (const side of [-1, 1]) {
            const ang = p.bodyAngle + side * (Math.PI / 2);
            this.bullets.push({
              x: p.x + Math.cos(ang) * 0.45,
              z: p.z + Math.sin(ang) * 0.45,
              vx: Math.cos(ang) * spd,
              vz: Math.sin(ang) * spd,
              speed: spd,
              angle: ang,
              damage: Math.max(4, (p.damage || 10) * 0.25),
              radius: 0.16,
              life,
              maxLife: life,
              owner: 'player',
              shooterTank: p,
              shooterId: p.id,
              color: '#ffaa33',
              bounces: 0,
              pierce: 0,
              hasBurn: Math.random() < 0.10,
              hitSet: new Set()
            });
          }
        }
      }

      // Compute dynamic speed multiplier
      let speedMult = 1.0;
      if (p.syphonTimer > 0 && p.syphonStacks > 0) {
        speedMult *= 1.0 + 0.20 * Math.min(5, p.syphonStacks);
      }
      if (p.effects.has('Evasion') && p.hp < p.maxHp * 0.20) {
        speedMult *= 1.50;
      }
      if (p.effects.has('Overburner II') && p.overburnerTimer > 0) {
        speedMult *= 1.20;
      }
      if (p.lightweightTimer > 0) {
        speedMult *= 1.20;
      }
      if (p.effects.has('Intact') && p.hp > p.maxHp * 0.70) {
        speedMult *= 1.10;
      }
      p.effectSpeedMult = speedMult;

      // Subtle visual cues for active tank effects
      if (!this.isSimulator) {
        const hasSpeedBoost = (p.speedBoostTimer > 0) || (speedMult > 1.05);
        if (hasSpeedBoost && Math.hypot(p.vx || 0, p.vz || 0) > 0.35) {
          p._speedTrailTimer = (p._speedTrailTimer || 0) + dt;
          if (p._speedTrailTimer >= 0.07) {
            p._speedTrailTimer = 0;
            const bx = -Math.cos(p.bodyAngle);
            const bz = -Math.sin(p.bodyAngle);
            const sx = -bz * (Math.random() < 0.5 ? 0.24 : -0.24);
            const sz = bx * (Math.random() < 0.5 ? 0.24 : -0.24);
            this.addParticles(p.x + bx * 0.42 + sx, 0.16, p.z + bz * 0.42 + sz, 1, '#f1f5f9', 0.45, 0.08, 1.2, 0.35);
          }
        }
        if (p.stimTimer > 0) {
          p._stimFxTimer = (p._stimFxTimer || 0) + dt;
          if (p._stimFxTimer >= 0.18) {
            p._stimFxTimer = 0;
            this.addParticles(p.x + (Math.random() - 0.5) * 0.35, 0.42, p.z + (Math.random() - 0.5) * 0.35, 1, '#fbbf24', 0.6, 0.065, -1.5, 0.45);
          }
        }
        if (p.effects.has('Regen') && p.regenOutOfCombatTimer >= 5.0 && p.regenTicks > 0 && p.hp < p.maxHp) {
          p._regenFxTimer = (p._regenFxTimer || 0) + dt;
          if (p._regenFxTimer >= 0.25) {
            p._regenFxTimer = 0;
            this.addParticles(p.x + (Math.random() - 0.5) * 0.4, 0.30, p.z + (Math.random() - 0.5) * 0.4, 1, '#4ade80', 0.5, 0.06, -1.8, 0.4);
          }
        }
        if (p.streakActive || (p.randomizerShotsLeft || 0) > 0) {
          p._empFxTimer = (p._empFxTimer || 0) + dt;
          if (p._empFxTimer >= 0.22) {
            p._empFxTimer = 0;
            const tx = p.x + Math.cos(p.turretAngle) * 0.55;
            const tz = p.z + Math.sin(p.turretAngle) * 0.55;
            const col = p.streakActive ? '#f87171' : '#c084fc';
            this.addParticles(tx, 0.46, tz, 1, col, 0.4, 0.06, -1.0, 0.5);
          }
        }
      }
    }

    updateEnemyStatusEffects(dt) {
      for (const e of this.enemies) {
        if (!e || e.dead) continue;
        this.updateTankFrontShield(e, dt);
        if (e.freezeTimer > 0) {
          e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        }
        if (e.frostTimer > 0) {
          e.frostTimer = Math.max(0, e.frostTimer - dt);
          if (e.frostTimer <= 0) {
            e.frostCooldown = 0.5;
          }
        } else if (e.frostCooldown > 0) {
          e.frostCooldown = Math.max(0, e.frostCooldown - dt);
        }
        if (e.shockwaveSlowTimer > 0) {
          e.shockwaveSlowTimer = Math.max(0, e.shockwaveSlowTimer - dt);
        }
        if (e.fieldSlowTimer > 0) {
          e.fieldSlowTimer = Math.max(0, e.fieldSlowTimer - dt);
        }
        if (e.potionSlowTimer > 0) {
          e.potionSlowTimer = Math.max(0, e.potionSlowTimer - dt);
        }
        if (e.potionWeakenTimer > 0) {
          e.potionWeakenTimer = Math.max(0, e.potionWeakenTimer - dt);
        }
        if (e.burnTicksLeft > 0) {
          e.burnTickTimer = (e.burnTickTimer || 0) - dt;
          if (e.burnTickTimer <= 0) {
            e.burnTickTimer += 0.5;
            e.burnTicksLeft--;
            this.damageTank(e, e.burnDmg || 5, e.burnSource || null);
          }
        }
      }
    }

    onKillEffects(killer) {
      if (!killer || !killer.effects || killer.effects.size === 0) return;
      if (killer.effects.has('Overage II')) {
        killer.overage = +((killer.overage || 0) + killer.maxHp * 0.25).toFixed(4);
      }
      if (killer.effects.has('Regen') || killer.effects.has('Regen II')) {
        killer.regenTicks = Math.min(10, (killer.regenTicks || 0) + 2);
      }
      if (killer.effects.has('Stim') || killer.effects.has('Stim II')) {
        if ((killer.stimTimer || 0) <= 0) {
          killer.stimKills = (killer.stimKills || 0) + 1;
          if (killer.stimKills >= 2) {
            killer.stimKills = 0;
            killer.stimTimer = 5.0;
          }
        }
      }
      if (killer.effects.has('Streak')) {
        killer.streakActive = true;
        killer.streakMisses = 0;
      }
      if (killer.effects.has('Syphon') || killer.effects.has('Syphon II')) {
        killer.syphonStacks = Math.min(5, (killer.syphonStacks || 0) + 1);
        if (killer.effects.has('Syphon II') && killer.syphonTimer > 0) {
          killer.syphonTimer += 2.0;
        } else {
          killer.syphonTimer = 10.0;
        }
      }
      if (killer.effects.has('Overburner') || killer.effects.has('Overburner II')) {
        killer.overburnerKills = (killer.overburnerKills || 0) + 1;
        if (killer.overburnerKills >= 2) {
          killer.overburnerKills = 0;
          killer.overburnerTimer = 5.0;
          killer.overburnerTick = 0;
        }
      }
    }

    isEnemyEnclosed(e) {
      if (!e || !this.openBfsDist) return false;
      const ec = Math.max(0, Math.min(this.cols - 1, Math.floor(e.x)));
      const er = Math.max(0, Math.min(this.rows - 1, Math.floor(e.z)));
      return !(this.openBfsDist[er] && this.openBfsDist[er][ec] < 9999);
    }

    getOpenEmptyStep(fromX, fromZ, toX, toZ) {
      const sc = Math.max(0, Math.min(this.cols - 1, Math.floor(fromX)));
      const sr = Math.max(0, Math.min(this.rows - 1, Math.floor(fromZ)));
      const tc = Math.max(0, Math.min(this.cols - 1, Math.floor(toX)));
      const tr = Math.max(0, Math.min(this.rows - 1, Math.floor(toZ)));
      if (sc === tc && sr === tr) {
        const d = Math.hypot(toX - fromX, toZ - fromZ);
        if (d < 0.01) return { reachable: true, mx: 0, mz: 0 };
        return { reachable: true, mx: (toX - fromX) / d, mz: (toZ - fromZ) / d };
      }
      const total = this.cols * this.rows;
      const parent = new Int32Array(total).fill(-1);
      const visited = new Uint8Array(total);
      const startIdx = sr * this.cols + sc;
      const goalIdx = tr * this.cols + tc;
      const q = [startIdx];
      visited[startIdx] = 1;
      let found = false;
      let head = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      while (head < q.length) {
        const cur = q[head++];
        if (cur === goalIdx) { found = true; break; }
        const cr = Math.floor(cur / this.cols);
        const cc = cur % this.cols;
        for (let i = 0; i < 4; i++) {
          const nc = cc + dirs[i][0];
          const nr = cr + dirs[i][1];
          if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
          const nIdx = nr * this.cols + nc;
          if (visited[nIdx]) continue;
          const tile = this.getTile(nc, nr);
          if (tile.type !== 'empty') continue;
          visited[nIdx] = 1;
          parent[nIdx] = cur;
          q.push(nIdx);
        }
      }
      if (!found) {
        return { reachable: false, mx: 0, mz: 0 };
      }
      let step = goalIdx;
      while (parent[step] !== -1 && parent[step] !== startIdx) {
        step = parent[step];
      }
      const stepR = Math.floor(step / this.cols);
      const stepC = step % this.cols;
      const ang = Math.atan2((stepR + 0.5) - fromZ, (stepC + 0.5) - fromX);
      return { reachable: true, mx: Math.cos(ang), mz: Math.sin(ang) };
    }

    pickLocalPatrolTarget(e) {
      const sc = Math.max(0, Math.min(this.cols - 1, Math.floor(e.x)));
      const sr = Math.max(0, Math.min(this.rows - 1, Math.floor(e.z)));
      const total = this.cols * this.rows;
      const visited = new Uint8Array(total);
      const startIdx = sr * this.cols + sc;
      visited[startIdx] = 1;
      const q = [{ c: sc, r: sr, d: 0 }];
      const candidates = [];
      let head = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      while (head < q.length && q.length < 220) {
        const cur = q[head++];
        if (cur.d >= 1) candidates.push(cur);
        for (let i = 0; i < 4; i++) {
          const nc = cur.c + dirs[i][0];
          const nr = cur.r + dirs[i][1];
          if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
          const nIdx = nr * this.cols + nc;
          if (visited[nIdx]) continue;
          const tile = this.getTile(nc, nr);
          if (tile.type !== 'empty') continue;
          visited[nIdx] = 1;
          q.push({ c: nc, r: nr, d: cur.d + 1 });
        }
      }
      if (candidates.length === 0) return null;
      const preferred = candidates.filter((pt) => pt.d >= 3 && pt.d <= 12);
      const pool = preferred.length > 0 ? preferred : candidates;
      let pick = pool[Math.floor(Math.random() * pool.length)];
      if (pool.length > 1 && e.patrolTarget) {
        for (let t = 0; t < 4; t++) {
          const alt = pool[Math.floor(Math.random() * pool.length)];
          if (Math.hypot((alt.c + 0.5) - e.patrolTarget.x, (alt.r + 0.5) - e.patrolTarget.z) > 1.8) {
            pick = alt;
            break;
          }
        }
      }
      return { x: pick.c + 0.5, z: pick.r + 0.5 };
    }

    getFogExploreStep(fromX, fromZ, toX, toZ) {
      const sc = Math.max(0, Math.min(this.cols - 1, Math.floor(fromX)));
      const sr = Math.max(0, Math.min(this.rows - 1, Math.floor(fromZ)));
      const tc = Math.max(0, Math.min(this.cols - 1, Math.floor(toX)));
      const tr = Math.max(0, Math.min(this.rows - 1, Math.floor(toZ)));
      if (sc === tc && sr === tr) {
        const ang = Math.atan2(toZ - fromZ, toX - fromX);
        return { mx: Math.cos(ang), mz: Math.sin(ang) };
      }
      const total = this.cols * this.rows;
      const parent = new Int32Array(total).fill(-1);
      const visited = new Uint8Array(total);
      const q = [sr * this.cols + sc];
      visited[q[0]] = 1;
      const goalIdx = tr * this.cols + tc;
      let found = false;
      let head = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      while (head < q.length) {
        const cur = q[head++];
        if (cur === goalIdx) { found = true; break; }
        const cr = Math.floor(cur / this.cols);
        const cc = cur % this.cols;
        for (let i = 0; i < 4; i++) {
          const nc = cc + dirs[i][0];
          const nr = cr + dirs[i][1];
          if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
          const nIdx = nr * this.cols + nc;
          if (visited[nIdx]) continue;
          const tile = this.getTile(nc, nr);
          if (tile.type === 'steel' || tile.type === 'water' || tile.type === 'gate') continue;
          visited[nIdx] = 1;
          parent[nIdx] = cur;
          q.push(nIdx);
        }
      }
      if (!found) {
        const ang = Math.atan2(toZ - fromZ, toX - fromX);
        return { mx: Math.cos(ang), mz: Math.sin(ang) };
      }
      let step = goalIdx;
      const startIdx = sr * this.cols + sc;
      while (parent[step] !== -1 && parent[step] !== startIdx) {
        step = parent[step];
      }
      const stepR = Math.floor(step / this.cols);
      const stepC = step % this.cols;
      const ang = Math.atan2((stepR + 0.5) - fromZ, (stepC + 0.5) - fromX);
      return { mx: Math.cos(ang), mz: Math.sin(ang) };
    }

    getConnectedFogAllies(startEnemy) {
      const alive = this.enemies.filter((x) => x && !x.dead);
      const visited = new Set([startEnemy]);
      const q = [startEnemy];
      while (q.length > 0) {
        const cur = q.shift();
        for (const cand of alive) {
          if (visited.has(cand)) continue;
          const d = Math.hypot(cand.x - cur.x, cand.z - cur.z);
          const isScoutLink = cur.code === 'Q' || (cur.def && cur.def.role === 'scout') || cand.code === 'Q' || (cand.def && cand.def.role === 'scout');
          const linkRadius = isScoutLink ? 20.0 : 5.0;
          if (d <= linkRadius || this.hasLineOfSight(cur.x, cur.z, cand.x, cand.z, false)) {
            visited.add(cand);
            q.push(cand);
          }
        }
      }
      return Array.from(visited);
    }

    applyTankKnockback(t, dt) {
      if (!t || t.dead || t.isStationary || !(t.knockbackTimer > 0)) return;
      this.moveTank(t, t.knockbackVx || 0, t.knockbackVz || 0, dt);
      const damp = Math.max(0, 1 - 6.5 * dt);
      t.knockbackVx = (t.knockbackVx || 0) * damp;
      t.knockbackVz = (t.knockbackVz || 0) * damp;
      t.knockbackTimer = Math.max(0, t.knockbackTimer - dt);
      if (!this.isSimulator && Math.random() < 0.7) {
        this.addParticles(t.x, 0.25, t.z, 1, '#7dd3fc', 1.6, 0.12, 3, 0.85);
      }
    }

    findOpenSpotNear(gx, gz, radius = 1.35) {
      for (let tries = 0; tries < 12; tries++) {
        const ang = (Math.PI * 2 * tries) / 12 + Math.random() * 0.4;
        const sx = Math.max(1.5, Math.min(this.cols - 1.5, gx + Math.cos(ang) * radius));
        const sz = Math.max(1.5, Math.min(this.rows - 1.5, gz + Math.sin(ang) * radius));
        const t = this.getTile(Math.floor(sx), Math.floor(sz));
        if (t && t.type === 'empty') return { x: sx, z: sz };
      }
      return { x: gx, z: gz };
    }

    updateGeneratorSiege(dt) {
      if (!this.isGeneratorSiege || !this.generators) return;
      const p = this.player;

      // 1. Generator Capture Progress & Conversion
      for (const g of this.generators) {
        if (g.owner === 'player') continue;
        const playerIn = !!(p && !p.dead && Math.hypot(p.x - g.x, p.z - g.z) <= g.radius);
        const allyIn = (this.allies || []).some((a) => a && !a.dead && Math.hypot(a.x - g.x, a.z - g.z) <= g.radius);
        const enemyIn = (this.enemies || []).some((e) => e && !e.dead && Math.hypot(e.x - g.x, e.z - g.z) <= g.radius + 0.6);

        if (playerIn) {
          const rate = enemyIn ? 22 : 35;
          g.captureProgress = Math.min(100, (g.captureProgress || 0) + rate * dt);
        } else if (allyIn && !enemyIn) {
          g.captureProgress = Math.min(100, (g.captureProgress || 0) + 14 * dt);
        } else if ((g.captureProgress || 0) > 0) {
          g.captureProgress = Math.max(0, g.captureProgress - 5 * dt);
        }

        if (g.captureProgress >= 100) {
          g.captureProgress = 100;
          g.owner = 'player';
          this.addParticles(g.x, 0.8, g.z, 28, '#38bdf8', 7.5, 0.4, 14, 1.4);
          this.addTextPopup(g.x, g.z, `${g.name.toUpperCase()} CAPTURED! +ALLIES`, '#38bdf8');
          if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.levelUp === 'function') {
            window.BTW.Audio.levelUp();
          }
          if (this.playerGenerator && this.playerGenerator.hp > 0) {
            const healAmt = Math.round(this.playerGenerator.maxHp * 0.15);
            this.playerGenerator.hp = Math.min(this.playerGenerator.maxHp, this.playerGenerator.hp + healAmt);
          }
          this.coinsEarned += 40;
          if (this.game && typeof this.game.addCoins === 'function') this.game.addCoins(40);

          const reinforcePool = ['tiger_assault', 'speed'];
          for (let i = 0; i < 2; i++) {
            const spot = this.findOpenSpotNear(g.x, g.z, 1.4);
            this.spawnTerritoryUnit(reinforcePool[i], spot.x, spot.z, 'player');
          }
        }
      }

      // 2. Escalating Enemy & Allied Wave Spawner
      this.genWaveTimer -= dt;
      if (this.genWaveTimer <= 0) {
        this.genWaveNumber += 1;
        this.genWaveTimer = this.genWaveInterval || 18;
        const w = this.genWaveNumber;

        const activeEnemyGens = this.generators.filter((g) => g.owner === 'enemy');
        if (activeEnemyGens.length > 0 && (this.enemies || []).length < 38) {
          // Waves start small (1 per generator on Wave 1) and grow over time
          const basePerGen = w === 1 ? 1 : (w === 2 ? 1 : Math.min(4, 1 + Math.floor(w * 0.55)));
          const extraCount = w === 2 ? 1 : 0;
          const bonusHeavyPool = w >= 5 ? ['5', '6', '8', '9'] : (w >= 3 ? ['4', '5'] : []);

          if (p && !p.dead) {
            this.addTextPopup(p.x, p.z - 1.2, `WAVE ${w} INCOMING!`, '#ff5555');
          }

          activeEnemyGens.forEach((g, idx) => {
            const count = basePerGen + (idx < extraCount ? 1 : 0);
            const pool = g.wavePool && g.wavePool.length > 0 ? g.wavePool : ['1', '2', '3'];
            const unlockedLen = w === 1 ? 1 : (w === 2 ? Math.min(2, pool.length) : pool.length);
            for (let k = 0; k < count; k++) {
              const spot = this.findOpenSpotNear(g.x, g.z, 1.35);
              let code = pool[Math.floor(Math.random() * unlockedLen)];
              if (bonusHeavyPool.length > 0 && k === count - 1 && Math.random() < 0.35) {
                code = bonusHeavyPool[Math.floor(Math.random() * bonusHeavyPool.length)];
              }
              const se = this.spawnEnemy(code, spot.x, spot.z, (this.enemyScaleMult || 1.0) * (1 + Math.min(0.35, (w - 1) * 0.04)));
              if (se) {
                se.isGeneratorWaveEnemy = true;
              }
            }
          });
        }

        // Spawn allied reinforcements from Home Generator & captured Enemy Generators
        const maxAllies = 14;
        const aliveAllies = (this.allies || []).filter((a) => a && !a.dead).length;
        let slotsLeft = Math.max(0, maxAllies - aliveAllies);
        const allyPool = ['tiger_assault', 'speed', 'heal', 'sniper'];

        if (slotsLeft > 0 && this.playerGenerator && this.playerGenerator.hp > 0) {
          const defKey = allyPool[w % 2];
          const pSpot = this.findOpenSpotNear(this.playerGenerator.x, this.playerGenerator.z, 1.6);
          this.spawnTerritoryUnit(defKey, pSpot.x, pSpot.z, 'player');
          slotsLeft -= 1;
        }
        for (const g of this.generators) {
          if (slotsLeft <= 0) break;
          if (g.owner === 'player') {
            const perCap = (w % 2 === 0 && slotsLeft >= 2) ? 2 : 1;
            for (let j = 0; j < perCap && slotsLeft > 0; j++) {
              const defKey = allyPool[(w + j) % allyPool.length];
              const gSpot = this.findOpenSpotNear(g.x, g.z, 1.4);
              this.spawnTerritoryUnit(defKey, gSpot.x, gSpot.z, 'player');
              slotsLeft -= 1;
            }
          }
        }
      }
    }

    pickFogExploreTarget(groupIdx) {
      const sectors = [
        [0.15, 0.45, 0.15, 0.48], // NW
        [0.15, 0.45, 0.52, 0.85], // SW
        [0.55, 0.85, 0.15, 0.48], // NE
        [0.55, 0.85, 0.52, 0.85], // SE
        [0.30, 0.70, 0.25, 0.75]  // Center
      ];
      const sec = sectors[groupIdx % sectors.length];
      const minC = Math.max(1, Math.floor(this.cols * sec[0]));
      const maxC = Math.min(this.cols - 2, Math.ceil(this.cols * sec[1]));
      const minR = Math.max(1, Math.floor(this.rows * sec[2]));
      const maxR = Math.min(this.rows - 2, Math.ceil(this.rows * sec[3]));
      for (let tries = 0; tries < 25; tries++) {
        const c = minC + Math.floor(Math.random() * Math.max(1, maxC - minC + 1));
        const r = minR + Math.floor(Math.random() * Math.max(1, maxR - minR + 1));
        const t = this.getTile(c, r);
        if (t && t.type === 'empty') return { x: c + 0.5, z: r + 0.5 };
      }
      return { x: this.cols * 0.5, z: this.rows * 0.5 };
    }

    updateEnemyAI(e, dt) {
      e.canSeePlayerNow = false;
      if (this.spawnGraceTimer > 0) return;
      if (e.freezeTimer > 0) return;
      if (e.frostTimer > 0) {
        this.moveTank(e, e.frostLockVx || 0, e.frostLockVz || 0, dt);
        return;
      }
      let candidates = [];
      if (this.player && !this.player.dead && !this.player.downed && !(this.player.invisibleTimer > 0)) {
        candidates.push(this.player);
      }
      if (this.remotePlayers) {
        for (const rp of this.remotePlayers.values()) {
          if (!rp.dead && !rp.downed && rp.isTeammate && !(rp.invisibleTimer > 0)) {
            candidates.push(rp);
          }
        }
      }
      if (!this.isTerritory && this.allies && this.allies.length > 0) {
        for (const al of this.allies) {
          if (al && !al.dead && !al.isStationary && !(al.invisibleTimer > 0)) {
            candidates.push(al);
          }
        }
      }
      if (candidates.length === 0) {
        if (!e.isStationary && this.player && !this.player.dead && !this.player.downed) {
          const slowMult = e.shockwaveSlowTimer > 0 ? 0.25 : (e.potionSlowTimer > 0 ? 0.50 : (e.fieldSlowTimer > 0 ? 0.75 : 1.0));
          if (this.isCampaignNonFog) {
            if (!e.patrolTarget || Math.hypot(e.patrolTarget.x - e.x, e.patrolTarget.z - e.z) < 0.75) {
              e.patrolTarget = this.pickLocalPatrolTarget(e);
            }
            if (e.patrolTarget) {
              const step = this.getOpenEmptyStep(e.x, e.z, e.patrolTarget.x, e.patrolTarget.z);
              if (step.reachable) {
                const lookAng = Math.atan2(step.mz, step.mx);
                e.turretAngle = rotateToward(e.turretAngle, lookAng, 3.8 * dt);
                this.moveTank(e, step.mx * e.speed * 0.62 * slowMult, step.mz * e.speed * 0.62 * slowMult, dt);
              } else {
                e.patrolTarget = null;
              }
            }
            return;
          }
          if (!e.searchTarget || Math.hypot(e.searchTarget.x - e.x, e.searchTarget.z - e.z) < 1.2) {
            e.searchTarget = this.pickFogExploreTarget(e.id || 0);
          }
          e.searchStepTimer = (e.searchStepTimer || 0) - dt;
          if (!e.searchStepVec || e.searchStepTimer <= 0) {
            e.searchStepVec = this.getFogExploreStep(e.x, e.z, e.searchTarget.x, e.searchTarget.z);
            e.searchStepTimer = 0.35 + Math.random() * 0.15;
          }
          const step = e.searchStepVec;
          const lookAng = Math.atan2(step.mz, step.mx);
          e.turretAngle = rotateToward(e.turretAngle, lookAng, 4.5 * dt);
          this.moveTank(e, step.mx * e.speed * 0.85 * slowMult, step.mz * e.speed * 0.85 * slowMult, dt);
        }
        return;
      }

      const runPatrolStep = (slowMult) => {
        if (e.def && e.def.weaponType === 'laser') e.chargeLaser = 0;
        if (e.def && e.def.weaponType === 'sniper_rifle') e.sniperCharge = 0;
        if (e.isStationary) {
          const base = e.watchAngle !== undefined ? e.watchAngle : (e.turretAngle || 0);
          const sweep = base + Math.sin((this.elapsed || 0) * 0.9 + (e.id || 0) * 1.7) * 1.1;
          e.turretAngle = rotateToward(e.turretAngle, sweep, 1.8 * dt);
          return;
        }
        e.patrolPauseTimer = Math.max(0, (e.patrolPauseTimer || 0) - dt);
        if (e.patrolPauseTimer > 0) {
          e.turretAngle = rotateToward(e.turretAngle, e.turretAngle + 1.4, 2.2 * dt);
          return;
        }
        if (!e.patrolTarget || Math.hypot(e.patrolTarget.x - e.x, e.patrolTarget.z - e.z) < 0.65) {
          if (e.patrolTarget) e.patrolPauseTimer = 0.45 + Math.random() * 0.35;
          e.patrolTarget = this.pickLocalPatrolTarget(e);
          e.patrolStepTimer = 0;
          e.patrolStuckTimer = 0;
        }
        if (!e.patrolTarget) {
          e.turretAngle = rotateToward(e.turretAngle, e.turretAngle + 1.2, 1.8 * dt);
          return;
        }
        e.patrolStepTimer = (e.patrolStepTimer || 0) - dt;
        if (!e.patrolStepVec || e.patrolStepTimer <= 0) {
          e.patrolStepVec = this.getOpenEmptyStep(e.x, e.z, e.patrolTarget.x, e.patrolTarget.z);
          e.patrolStepTimer = 0.30 + Math.random() * 0.15;
        }
        const pStep = e.patrolStepVec;
        if (!pStep || !pStep.reachable) {
          e.patrolTarget = this.pickLocalPatrolTarget(e);
          e.patrolStepVec = null;
          return;
        }
        const moveAng = Math.atan2(pStep.mz, pStep.mx);
        const lookSweep = moveAng + Math.sin((this.elapsed || 0) * 1.5 + (e.id || 0)) * 0.35;
        e.turretAngle = rotateToward(e.turretAngle, lookSweep, 3.4 * dt);
        const px0 = e.x, pz0 = e.z;
        this.moveTank(e, pStep.mx * e.speed * 0.62 * slowMult, pStep.mz * e.speed * 0.62 * slowMult, dt);
        if (Math.hypot(e.x - px0, e.z - pz0) < e.speed * 0.12 * dt) {
          e.patrolStuckTimer = (e.patrolStuckTimer || 0) + dt;
          if (e.patrolStuckTimer > 0.75) {
            e.patrolTarget = this.pickLocalPatrolTarget(e);
            e.patrolStepVec = null;
            e.patrolStuckTimer = 0;
          }
        } else {
          e.patrolStuckTimer = 0;
        }
      };

      let target = candidates[0];
      let bestDist = Math.hypot(target.x - e.x, target.z - e.z);
      for (let i = 1; i < candidates.length; i++) {
        const d = Math.hypot(candidates[i].x - e.x, candidates[i].z - e.z);
        if (d < bestDist) {
          bestDist = d;
          target = candidates[i];
        }
      }
      if (this.isCampaignNonFog && candidates.length > 1) {
        let visTarget = null;
        let visDist = Infinity;
        for (let i = 0; i < candidates.length; i++) {
          const cand = candidates[i];
          const d = Math.hypot(cand.x - e.x, cand.z - e.z);
          if (d < visDist && this.hasLineOfSight(e.x, e.z, cand.x, cand.z, false)) {
            visDist = d;
            visTarget = cand;
          }
        }
        if (visTarget) target = visTarget;
      }

      const p = target;
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const dist = Math.hypot(dx, dz);
      const angleToPlayer = Math.atan2(dz, dx);

      const isScout = e.code === 'Q' || (e.def && e.def.role === 'scout');
      const isBlinded = (e.blindedTimer || 0) > 0;
      if (isBlinded) {
        e.blindedTimer = Math.max(0, e.blindedTimer - dt);
        e.fogMemoryTimer = 0;
      }
      const enclosed = this.isEnemyEnclosed(e);
      const campVisionDist = this.isCampaignNonFog ? Math.max(40, (this.cols || 30) + (this.rows || 20)) : (e.range * 1.25);
      const clearLOS = !isBlinded && dist <= campVisionDist && this.hasLineOfSight(e.x, e.z, p.x, p.z, false);
      const softLOS = !isBlinded && !this.isCampaignNonFog && !enclosed && !clearLOS && dist <= 6.5 && this.hasLineOfSight(e.x, e.z, p.x, p.z, true);

      // Non-Fog Campaign AI: 360° block-occluded LOS, patrol until spotted, investigate last-seen position, never break out of enclosed rooms
      if (this.isCampaignNonFog) {
        const slowMult = e.shockwaveSlowTimer > 0 ? 0.25 : (e.potionSlowTimer > 0 ? 0.50 : (e.fieldSlowTimer > 0 ? 0.75 : 1.0));
        if (clearLOS) {
          if (!e.hasSeenPlayer) {
            e.hasSeenPlayer = true;
            this.addTextPopup(e.x, e.z - 0.35, '!', '#ef4444');
          }
          e.canSeePlayerNow = true;
          e.lastSeenPlayerPos = { x: p.x, z: p.z };
          e.lastSeenWaitTimer = 2.6;
          e.investigatingLostSight = false;
          e.patrolTarget = null;
        } else {
          e.canSeePlayerNow = false;
          if (e.hasSeenPlayer && e.lastSeenPlayerPos && !enclosed) {
            if (!e.investigatingLostSight) {
              e.investigatingLostSight = true;
              this.addTextPopup(e.x, e.z - 0.35, '?', '#fbbf24');
            }
            if (e.def && e.def.weaponType === 'laser') e.chargeLaser = 0;
            if (e.def && e.def.weaponType === 'sniper_rifle') e.sniperCharge = 0;
            const lPos = e.lastSeenPlayerPos;
            const lDist = Math.hypot(lPos.x - e.x, lPos.z - e.z);
            if (e.isStationary) {
              const lAng = Math.atan2(lPos.z - e.z, lPos.x - e.x);
              const scan = lAng + Math.sin((this.elapsed || 0) * 2.8 + (e.id || 0)) * 0.8;
              e.turretAngle = rotateToward(e.turretAngle, scan, 3.6 * dt);
              e.lastSeenWaitTimer = Math.max(0, (e.lastSeenWaitTimer || 0) - dt);
              if (e.lastSeenWaitTimer <= 0) {
                e.lastSeenPlayerPos = null;
                e.investigatingLostSight = false;
              }
              return;
            }
            e.lastSeenStepTimer = (e.lastSeenStepTimer || 0) - dt;
            if (!e.lastSeenStepVec || e.lastSeenStepTimer <= 0) {
              e.lastSeenStepVec = this.getOpenEmptyStep(e.x, e.z, lPos.x, lPos.z);
              e.lastSeenStepTimer = 0.25;
            }
            const lStep = e.lastSeenStepVec;
            if (!lStep || !lStep.reachable) {
              e.lastSeenPlayerPos = null;
              e.investigatingLostSight = false;
              runPatrolStep(slowMult);
              return;
            }
            if (lDist > 0.85) {
              const mAng = Math.atan2(lStep.mz, lStep.mx);
              const scan = mAng + Math.sin((this.elapsed || 0) * 2.6 + (e.id || 0)) * 0.35;
              e.turretAngle = rotateToward(e.turretAngle, scan, 4.4 * dt);
              const lx0 = e.x, lz0 = e.z;
              this.moveTank(e, lStep.mx * e.speed * 0.88 * slowMult, lStep.mz * e.speed * 0.88 * slowMult, dt);
              if (Math.hypot(e.x - lx0, e.z - lz0) < e.speed * 0.10 * dt) {
                e.lastSeenStuckTimer = (e.lastSeenStuckTimer || 0) + dt;
                if (e.lastSeenStuckTimer > 1.0) {
                  e.lastSeenPlayerPos = null;
                  e.investigatingLostSight = false;
                  e.lastSeenStuckTimer = 0;
                }
              } else {
                e.lastSeenStuckTimer = 0;
              }
            } else {
              e.turretAngle = rotateToward(e.turretAngle, e.turretAngle + 2.2, 3.6 * dt);
              e.lastSeenWaitTimer = Math.max(0, (e.lastSeenWaitTimer || 0) - dt);
              if (e.lastSeenWaitTimer <= 0) {
                e.lastSeenPlayerPos = null;
                e.investigatingLostSight = false;
              }
            }
            return;
          }
          runPatrolStep(slowMult);
          return;
        }
      }

      // Enclosed safety in any other campaign mode (e.g. Fog/Siege): patrol inside enclosed area without shooting blocking walls
      if (enclosed && !clearLOS && !this.isSurvival && !this.isDuel && !this.isTerritory && !this.isSimulator && !this.isStealthMission) {
        const slowMult = e.shockwaveSlowTimer > 0 ? 0.25 : (e.potionSlowTimer > 0 ? 0.50 : (e.fieldSlowTimer > 0 ? 0.75 : 1.0));
        runPatrolStep(slowMult);
        return;
      }

      // Stealth Mission Perception & Hold / Corner-Peek / Wander AI
      if (this.isStealthMission) {
        if (e.stealthLastHp === undefined) e.stealthLastHp = e.hp;
        if (e.hp < e.stealthLastHp) {
          e.stealthLastHp = e.hp;
          if (!e.stealthAlerted) {
            e.stealthInvestigateTimer = 4.5;
            e.stealthLookAngle = e.lastHitAngle !== undefined ? e.lastHitAngle : (e.turretAngle + Math.PI);
            e.stealthInvestigatePos = {
              x: Math.max(1.5, Math.min(this.cols - 1.5, e.x + Math.cos(e.stealthLookAngle) * 4.0)),
              z: Math.max(1.5, Math.min(this.rows - 1.5, e.z + Math.sin(e.stealthLookAngle) * 4.0))
            };
            this.addTextPopup(e.x, e.z - 0.35, '?', '#fbbf24');
          }
        }
        if (e.stealthInvestigateTimer > 0) {
          e.stealthInvestigateTimer = Math.max(0, e.stealthInvestigateTimer - dt);
        }
        const fovHalf = isScout ? (Math.PI / 3) : (Math.PI / 4.2);
        const inCone = Math.abs(angleDiff(e.turretAngle, angleToPlayer)) <= fovHalf;
        const spotDist = isScout ? 13.5 : 11.5;
        const rawSeePlayer = (clearLOS && inCone && dist <= spotDist) || (softLOS && dist <= 3.8) || dist <= 2.1;
        if (rawSeePlayer) {
          e.stealthSeeTime = Math.min(2.0, (e.stealthSeeTime || 0) + dt);
        } else {
          e.stealthSeeTime = Math.max(0, (e.stealthSeeTime || 0) - dt * 1.5);
        }
        const spottedNow = rawSeePlayer && (e.stealthAlerted || e.stealthInvestigateTimer > 0 || e.stealthSeeTime > 1.0);
        e.canSeePlayerNow = !!spottedNow;
        if (spottedNow) {
          if (!e.stealthAlerted) {
            this.addTextPopup(e.x, e.z - 0.35, '! SPOTTED !', '#ff4444');
          }
          e.stealthAlerted = true;
          e.stealthAlertTimer = 10.0;
          for (const ally of this.enemies) {
            if (!ally || ally === e || ally.dead) continue;
            const ad = Math.hypot(ally.x - e.x, ally.z - e.z);
            if (ad <= 6.0 && this.hasLineOfSight(e.x, e.z, ally.x, ally.z, false)) {
              ally.stealthAlerted = true;
              ally.stealthAlertTimer = Math.max(ally.stealthAlertTimer || 0, 7.0);
            }
          }
        } else if (e.stealthAlerted) {
          e.stealthAlertTimer = Math.max(0, (e.stealthAlertTimer || 0) - dt);
          if (e.stealthAlertTimer <= 0) {
            e.stealthAlerted = false;
          }
        }

        if (!e.stealthAlerted) {
          const slowMult = e.shockwaveSlowTimer > 0 ? 0.25 : (e.potionSlowTimer > 0 ? 0.50 : (e.fieldSlowTimer > 0 ? 0.75 : 1.0));
          if (e.stealthInvestigateTimer > 0) {
            const lookBase = e.stealthLookAngle !== undefined ? e.stealthLookAngle : e.turretAngle;
            const scanSweep = Math.sin((this.elapsed || 0) * 3.4 + (e.id || 0)) * 1.15;
            e.turretAngle = rotateToward(e.turretAngle, lookBase + scanSweep, 5.0 * dt);
            if (!e.isStationary && e.stealthInvestigatePos && Math.hypot(e.stealthInvestigatePos.x - e.x, e.stealthInvestigatePos.z - e.z) > 1.0) {
              e.stealthStepTimer = (e.stealthStepTimer || 0) - dt;
              if (!e.stealthStepVec || e.stealthStepTimer <= 0) {
                e.stealthStepVec = this.getFogExploreStep(e.x, e.z, e.stealthInvestigatePos.x, e.stealthInvestigatePos.z);
                e.stealthStepTimer = 0.3;
              }
              const step = e.stealthStepVec;
              this.moveTank(e, step.mx * e.speed * 0.65 * slowMult, step.mz * e.speed * 0.65 * slowMult, dt);
            }
            return;
          }
          if (e.stealthBehavior === 'wander' && !e.isStationary) {
            const route = e.patrolRoute;
            let goal = null;
            if (route && route.length > 0) {
              goal = route[e.patrolIdx % route.length];
              if (Math.hypot(goal.x - e.x, goal.z - e.z) < 0.8) {
                e.patrolIdx = (e.patrolIdx + 1) % route.length;
                goal = route[e.patrolIdx];
              }
            } else {
              if (!e.searchTarget || Math.hypot(e.searchTarget.x - e.x, e.searchTarget.z - e.z) < 1.2) {
                e.searchTarget = this.pickFogExploreTarget(e.id || 0);
              }
              goal = e.searchTarget;
            }
            e.stealthStepTimer = (e.stealthStepTimer || 0) - dt;
            if (!e.stealthStepVec || e.stealthStepTimer <= 0) {
              e.stealthStepVec = this.getFogExploreStep(e.x, e.z, goal.x, goal.z);
              e.stealthStepTimer = 0.28;
            }
            const step = e.stealthStepVec;
            const moveAng = Math.atan2(step.mz, step.mx);
            e.turretAngle = rotateToward(e.turretAngle, moveAng, 3.8 * dt);
            this.moveTank(e, step.mx * e.speed * 0.65 * slowMult, step.mz * e.speed * 0.65 * slowMult, dt);
          } else {
            const baseAng = e.watchAngle !== undefined ? e.watchAngle : Math.PI;
            const sweep = Math.sin((this.elapsed || 0) * 0.85 + (e.id || 0) * 1.3) * (e.sweepAmp !== undefined ? e.sweepAmp : 0.22);
            e.turretAngle = rotateToward(e.turretAngle, baseAng + sweep, 2.2 * dt);
            if (!e.isStationary && e.postX !== undefined) {
              const pd = Math.hypot(e.postX - e.x, e.postZ - e.z);
              if (pd > 0.6) {
                const pa = Math.atan2(e.postZ - e.z, e.postX - e.x);
                this.moveTank(e, Math.cos(pa) * e.speed * 0.55 * slowMult, Math.sin(pa) * e.speed * 0.55 * slowMult, dt);
              }
            }
          }
          return;
        }
      }

      // Fog-of-War enemy perception & group/divide exploration when player is hidden
      if (this.fogOfWar) {
        if (e.fogLastHp === undefined) e.fogLastHp = e.hp;
        if (e.hp < e.fogLastHp) {
          e.fogMemoryTimer = 4.5;
          e.fogLastHp = e.hp;
        }
        e.fogMemoryTimer = Math.max(0, (e.fogMemoryTimer || 0) - dt);
        const scoutHalfFov = isScout ? (Math.PI / 3) : (Math.PI / 4); // Scout has 120 deg FOV (±60°)
        const inSpotCone = Math.abs(angleDiff(e.turretAngle, angleToPlayer)) <= scoutHalfFov;
        const spotRange = isScout ? 15.0 : 12.0;
        const canSpotPlayer = (clearLOS && inSpotCone && dist <= spotRange) || (softLOS && dist <= 4.5) || dist <= 2.8;
        if (canSpotPlayer) {
          e.fogMemoryTimer = isScout ? 4.5 : 3.5;
          // Daisy-chain alert across all teammates connected within 5 blocks or line of sight
          const linkedAllies = this.getConnectedFogAllies(e);
          for (const ally of linkedAllies) {
            if (ally !== e) {
              ally.fogMemoryTimer = Math.max(ally.fogMemoryTimer || 0, 2.8);
            }
          }
        }
        if ((e.fogMemoryTimer <= 0 || isScout) && !e.isStationary) {
          if (!this.fogExploreGroups) this.fogExploreGroups = new Map();
          const idx = Math.max(0, this.enemies.indexOf(e));
          const groupSize = isScout ? 1 : (this.enemies.length >= 4 ? 2 : 1);
          const groupIdx = isScout ? (`scout_${idx}`) : Math.floor(idx / groupSize);
          let grp = this.fogExploreGroups.get(groupIdx);
          if (!grp || grp.timer <= 0 || Math.hypot(e.x - grp.x, e.z - grp.z) < 2.0) {
            const nextPt = this.pickFogExploreTarget(idx + Math.floor((this.elapsed || 0) / (isScout ? 5 : 8)));
            grp = { x: nextPt.x, z: nextPt.z, timer: isScout ? (4.5 + Math.random() * 1.5) : (7.5 + Math.random() * 2.5) };
            this.fogExploreGroups.set(groupIdx, grp);
          } else if (isScout || idx % groupSize === 0) {
            grp.timer -= dt;
          }
          e.fogStepTimer = (e.fogStepTimer || 0) - dt;
          if (!e.fogStepVec || e.fogStepTimer <= 0) {
            e.fogStepVec = this.getFogExploreStep(e.x, e.z, grp.x, grp.z);
            e.fogStepTimer = 0.35 + Math.random() * 0.15;
          }
          const step = e.fogStepVec;
          const lookAng = Math.atan2(step.mz, step.mx);
          e.turretAngle = rotateToward(e.turretAngle, lookAng, (isScout ? 7.5 : 4.5) * dt);
          const slowMult = e.shockwaveSlowTimer > 0 ? 0.25 : (e.potionSlowTimer > 0 ? 0.50 : (e.fieldSlowTimer > 0 ? 0.75 : 1.0));
          const speedMult = isScout ? 1.05 : 0.85;
          this.moveTank(e, step.mx * e.speed * speedMult * slowMult, step.mz * e.speed * speedMult * slowMult, dt);
          return;
        }
      }

      if (this.isGeneratorSiege && this.playerGenerator && this.playerGenerator.hp > 0 && !clearLOS) {
        const pg = this.playerGenerator;
        const dGen = Math.hypot(pg.x - e.x, pg.z - e.z);
        const genLOS = dGen <= e.range * 1.05 && this.hasLineOfSight(e.x, e.z, pg.x, pg.z, false);
        const genAngle = Math.atan2(pg.z - e.z, pg.x - e.x);
        if (genLOS) {
          e.turretAngle = rotateToward(e.turretAngle, genAngle, 5.2 * dt);
          if (dGen > Math.min(6.0, e.range * 0.65)) {
            this.moveTank(e, Math.cos(genAngle) * e.speed * 0.75, Math.sin(genAngle) * e.speed * 0.75, dt);
          }
          if (e.fireCooldown <= 0 && Math.abs(angleDiff(e.turretAngle, genAngle)) < 0.25) {
            this.fireTank(e);
            e.fireCooldown = e.reload * (0.95 + Math.random() * 0.2);
          }
          return;
        }
        e.genStepTimer = (e.genStepTimer || 0) - dt;
        if (!e.genStepVec || e.genStepTimer <= 0) {
          e.genStepVec = this.getFogExploreStep(e.x, e.z, pg.x, pg.z);
          e.genStepTimer = 0.35 + Math.random() * 0.15;
        }
        const step = e.genStepVec;
        const lookAng = Math.atan2(step.mz, step.mx);
        e.turretAngle = rotateToward(e.turretAngle, lookAng, 4.5 * dt);
        const slowMult = e.shockwaveSlowTimer > 0 ? 0.25 : (e.potionSlowTimer > 0 ? 0.50 : (e.fieldSlowTimer > 0 ? 0.75 : 1.0));
        this.moveTank(e, step.mx * e.speed * 0.9 * slowMult, step.mz * e.speed * 0.9 * slowMult, dt);
        return;
      }

      // Boss phase cycling
      if (e.isBoss) {
        e.bossPhaseTimer -= dt;
        if (e.bossPhaseTimer <= 0) {
          e.bossPhaseTimer = 3.8;
          e.bossAttackMode = (e.bossAttackMode + 1) % 3;
        }
      }

      // Turret aiming: higher aiTier unlocks ballistic lead & faster turret tracking
      const aiTier = e.aiTier || 0;
      let aimAngle = angleToPlayer;
      if (clearLOS || softLOS) {
        if (e.code >= '3' || e.isBoss || aiTier >= 0.30) {
          const leadScale = Math.min(0.75, 0.30 + aiTier * 0.45);
          const leadT = Math.min(0.55, (dist / 12.0) * leadScale);
          aimAngle = Math.atan2(p.z + p.vz * leadT - e.z, p.x + p.vx * leadT - e.x);
        }
      } else {
        aimAngle = e.bodyAngle;
      }
      const turnRate = (e.isBoss ? 4.2 : 4.6) + aiTier * 4.4;
      e.turretAngle = rotateToward(e.turretAngle, aimAngle, turnRate * dt);

      // Laser Sentinel Sightline Telegraph!
      if (e.def.weaponType === 'laser') {
        if (clearLOS && e.fireCooldown <= 0.55) {
          e.chargeLaser = 1;
        } else {
          e.chargeLaser = 0;
        }
      }

      const isDozer = e.def && e.def.weaponType === 'bulldozer_blade';
      if (isDozer) {
        if (dist > 4.2) {
          e.bladeRaised = true;
          e.speed = ((e.def && e.def.speed) || 3.8) * 2.0;
        } else {
          e.bladeRaised = false;
          e.speed = ((e.def && e.def.speed) || 3.8) * 0.9;
        }
      }

      // Kamikaze Nitro Bomber: rushes straight at target and blows up on arrival for 40 dmg (requires LOS when enclosed/campaign)
      if (e.def && e.def.weaponType === 'kamikaze_bomb') {
        if (dist <= 1.45 && !e.dead && (clearLOS || (!this.isCampaignNonFog && !enclosed))) {
          this.triggerExplosion(e.x, e.z, 2.2, e.damage || 40, true, {
            shooterTank: e,
            shooterId: e.id,
            owner: e.team || 'enemy'
          });
          e.hp = 0;
          e.dead = true;
          this.addTextPopup(e.x, e.z - 0.3, 'BOOM!', '#ff5500');
          return;
        }
      }

      // Firing check (tighter aim discipline as aiTier increases)
      const alignTol = Math.max(0.16, 0.28 - aiTier * 0.10);
      const aligned = Math.abs(angleDiff(e.turretAngle, aimAngle)) < alignTol;
      if (e.def && e.def.weaponType === 'sniper_rifle') {
        const inCov = this.isTankInCover(e);
        const targetCovered = this.isTargetBehindCover(e, p);
        if (!targetCovered && dist <= e.range && aligned) {
          if (inCov) {
            if (e.sniperCoverShotsLeft === undefined) e.sniperCoverShotsLeft = 15;
            if (e.sniperCoverShotsLeft <= 0) {
              e.fireCooldown = Math.max(e.fireCooldown, 3.0);
              e.sniperCoverShotsLeft = 15;
            } else if (e.fireCooldown <= 0) {
              e.sniperCoverShotsLeft--;
              e.fireCooldown = e.sniperCoverShotsLeft > 0 ? 0.4 : 3.0;
              this.fireTankWeapon(e, p.x, p.z, { sniperTarget: p });
            }
          } else {
            e.sniperCharge = (e.sniperCharge || 0) + dt;
            if (e.sniperCharge >= 3.0 && e.fireCooldown <= 0) {
              e.sniperCharge = 0;
              e.fireCooldown = 0.5;
              this.fireTankWeapon(e, p.x, p.z);
            }
          }
        } else {
          e.sniperCharge = 0;
        }
      } else if (!isDozer && (clearLOS || softLOS) && dist <= e.range && (aligned || (e.def && e.def.weaponType === 'octo_cannon')) && e.fireCooldown <= 0) {
        const rageMult = e.isBoss && e.hp < e.maxHp * 0.5 ? 1.45 : 1.0;
        let eRate = e.fireRate;
        if ((e.hullStyle === 'siege_tank' || (e.def && e.def.hullStyle === 'siege_tank')) && (e.isSieged || (e.siegeProgress || 0) > 0)) {
          eRate = 1.11; // 3/10 shooting speed rating
        }
        const effFireRate = (e.netStuckTimer > 0 || e.netSlowTimer > 0) ? (eRate * 0.5) : eRate;
        e.fireCooldown = 1.0 / (effFireRate * rageMult);
        this.fireTankWeapon(e, p.x, p.z);
        if (this.isCoop && this.game.net && this.game.net.isHost && typeof this.game.net.send === 'function') {
          this.game.net.send({
            type: 'enemy_fire',
            enemyId: e.id,
            turretAngle: +e.turretAngle.toFixed(3),
            targetX: +p.x.toFixed(2),
            targetZ: +p.z.toFixed(2)
          });
        }
      }

      if (e.isStationary) return;

      // Movement AI using BFS labyrinth navigation + combat strafing
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiTimer = 1.2 + Math.random() * 1.2;
        e.aiStrafeDir = -e.aiStrafeDir;
      }

      let moveX = 0;
      let moveZ = 0;

      if (isDozer) {
        // Bulldozer charges straight at opponent to ram with front plow
        if (clearLOS || (!this.isCampaignNonFog && !enclosed && dist <= 4.2)) {
          moveX = Math.cos(angleToPlayer);
          moveZ = Math.sin(angleToPlayer);
        } else if (this.isCampaignNonFog || enclosed) {
          if (enclosed) {
            const slowMultE = e.shockwaveSlowTimer > 0 ? 0.25 : (e.potionSlowTimer > 0 ? 0.50 : (e.fieldSlowTimer > 0 ? 0.75 : 1.0));
            runPatrolStep(slowMultE);
            return;
          }
          const step = this.getOpenEmptyStep(e.x, e.z, p.x, p.z);
          if (step.reachable) {
            moveX = step.mx;
            moveZ = step.mz;
          }
        } else {
          const cr = Math.floor(e.z);
          const cc = Math.floor(e.x);
          let bestD = 9999;
          let bestR = cr;
          let bestC = cc;
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (const [dr, dc] of dirs) {
            const nr = cr + dr;
            const nc = cc + dc;
            if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols) {
              const dVal = this.bfsDist[nr] ? this.bfsDist[nr][nc] : 999;
              if (dVal < bestD) {
                bestD = dVal;
                bestR = nr;
                bestC = nc;
              }
            }
          }
          if (bestD < 999) {
            const nextTile = this.getTile(bestC, bestR);
            if (nextTile.type === 'brick' || nextTile.type === 'crate' || nextTile.type === 'barrel') {
              e.bladeRaised = false;
              e.speed = ((e.def && e.def.speed) || 3.8) * 0.9;
            }
            const tx = bestC + 0.5;
            const tz = bestR + 0.5;
            const tAng = Math.atan2(tz - e.z, tx - e.x);
            moveX = Math.cos(tAng);
            moveZ = Math.sin(tAng);
          }
        }
      } else if (enclosed) {
        // Enemy sees target (e.g. across water) but has no walkable exit: patrol inside enclosure without breaking walls
        const slowMultE = e.shockwaveSlowTimer > 0 ? 0.25 : (e.potionSlowTimer > 0 ? 0.50 : (e.fieldSlowTimer > 0 ? 0.75 : 1.0));
        runPatrolStep(slowMultE);
        return;
      } else if (isScout && clearLOS && dist < 7.5) {
        // Recon Scout keeps safe spotting distance while strafing instead of brawling head-on
        moveX = (-Math.cos(angleToPlayer) * 0.75 - Math.sin(angleToPlayer) * e.aiStrafeDir * 0.65);
        moveZ = (-Math.sin(angleToPlayer) * 0.75 + Math.cos(angleToPlayer) * e.aiStrafeDir * 0.65);
      } else if (clearLOS && aiTier >= 0.35 && ((e.fireCooldown > 0.25 && dist < 8.0) || (e.hp < e.maxHp * 0.42 && dist < 7.5))) {
        // Mid/high-tier enemies kite back and strafe while reloading or hurt instead of tanking shots
        moveX = (-Math.cos(angleToPlayer) * 0.65 - Math.sin(angleToPlayer) * e.aiStrafeDir * 0.75);
        moveZ = (-Math.sin(angleToPlayer) * 0.65 + Math.cos(angleToPlayer) * e.aiStrafeDir * 0.75);
      } else if (clearLOS && dist < (e.isBoss ? 5.8 : 4.8)) {
        // Strafe perpendicular so combat feels dynamic!
        moveX = -Math.sin(angleToPlayer) * e.aiStrafeDir;
        moveZ = Math.cos(angleToPlayer) * e.aiStrafeDir;
      } else if (this.isCampaignNonFog) {
        const step = this.getOpenEmptyStep(e.x, e.z, p.x, p.z);
        if (step.reachable) {
          moveX = step.mx;
          moveZ = step.mz;
        }
      } else {
        // Follow BFS gradient toward player
        const cr = Math.floor(e.z);
        const cc = Math.floor(e.x);
        let bestD = 9999;
        let bestR = cr;
        let bestC = cc;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dr, dc] of dirs) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols) {
            const dVal = this.bfsDist[nr] ? this.bfsDist[nr][nc] : 999;
            if (dVal < bestD) {
              bestD = dVal;
              bestR = nr;
              bestC = nc;
            }
          }
        }
        if (bestD < 999) {
          const tx = bestC + 0.5;
          const tz = bestR + 0.5;
          const tAng = Math.atan2(tz - e.z, tx - e.x);
          moveX = Math.cos(tAng);
          moveZ = Math.sin(tAng);

          // If next cell is a destructible brick/crate, shoot it to clear path!
          const nextTile = this.getTile(bestC, bestR);
          if ((nextTile.type === 'brick' || nextTile.type === 'crate') && e.fireCooldown <= 0) {
            e.turretAngle = tAng;
            e.fireCooldown = 1.0 / e.fireRate;
            this.fireTankWeapon(e, tx, tz);
          }
        }
      }

      // High-tier enemy bullet dodging (aiTier >= 0.55)
      if (aiTier >= 0.55 && this.bullets && this.bullets.length > 0) {
        let dodgeX = 0;
        let dodgeZ = 0;
        for (let bi = 0; bi < this.bullets.length; bi++) {
          const b = this.bullets[bi];
          if (!b || b.owner !== 'player') continue;
          const bdx = e.x - b.x;
          const bdz = e.z - b.z;
          const bd = Math.hypot(bdx, bdz);
          if (bd > 5.5 || bd < 0.2) continue;
          const bspd = Math.hypot(b.vx || 0, b.vz || 0);
          if (bspd < 0.5) continue;
          const dot = (bdx * b.vx + bdz * b.vz) / (bd * bspd);
          if (dot > 0.72) {
            const side = (bdx * b.vz - bdz * b.vx) >= 0 ? 1 : -1;
            const urgency = (1 - bd / 5.5) * aiTier;
            dodgeX += (-b.vz / bspd) * side * urgency;
            dodgeZ += (b.vx / bspd) * side * urgency;
          }
        }
        const dMag = Math.hypot(dodgeX, dodgeZ);
        if (dMag > 0.05) {
          const wDodge = Math.min(0.85, aiTier * 0.85);
          moveX = moveX * (1 - wDodge * 0.5) + (dodgeX / dMag) * wDodge;
          moveZ = moveZ * (1 - wDodge * 0.5) + (dodgeZ / dMag) * wDodge;
          const mNorm = Math.hypot(moveX, moveZ) || 1;
          moveX /= mNorm;
          moveZ /= mNorm;
        }
      }

      const slowMult = e.shockwaveSlowTimer > 0 ? 0.25 : (e.potionSlowTimer > 0 ? 0.50 : (e.fieldSlowTimer > 0 ? 0.75 : 1.0));
      this.moveTank(e, moveX * e.speed * slowMult, moveZ * e.speed * slowMult, dt);
    }

    spawnStealthReinforcements(px, pz) {
      const codes = ['2', '2', '8'];
      const empties = this.getDynamicEmptySpawns ? this.getDynamicEmptySpawns() : [];
      const candidates = empties
        .map(([ex, ez]) => ({ x: ex, z: ez, d: Math.hypot(ex - px, ez - pz) }))
        .filter((pt) => pt.d >= 8 && pt.d <= 20)
        .sort((a, b) => a.d - b.d);
      for (let i = 0; i < codes.length; i++) {
        const pt = candidates[i * 3] || candidates[i] || { x: px, z: pz };
        const re = this.spawnEnemy(codes[i], pt.x, pt.z, this.enemyScaleMult || 1.0);
        if (re) {
          re.stealthBehavior = 'wander';
          re.stealthAlerted = true;
          re.stealthAlertTimer = 18.0;
          re.stealthLastHp = re.hp;
        }
      }
      if (px !== undefined && pz !== undefined) {
        this.addTextPopup(px, pz - 0.6, 'REINFORCEMENTS INBOUND!', '#ff4444');
      }
    }

    updateBullets(dt) {
      for (const b of this.bullets) {
        b.age = (b.age || 0) + dt;
        b.life -= dt;
        if (b.life <= 0) {
          // If artillery shell times out, impact at landing site!
          if (b.kind === 'artillery_shell' || b.kind === 'calliope_rocket') {
            const isCalliope = b.kind === 'calliope_rocket';
            const isBig = !!b.isBigExplosion;
            this.triggerExplosion(b.destX, b.destZ, b.splash || (isCalliope ? 0.70 : (isBig ? 2.85 : 1.35)), b.damage, isBig, {
              shooterTank: b.shooterTank || null,
              shooterId: b.shooterId !== undefined ? b.shooterId : null,
              owner: b.owner,
              isBallistic: true,
              isSharp: !!b.hasSharp
            });
            if (b.shooterTank && b.shooterTank.role === 'heavy_siege_artillery') {
              b.shooterTank.activeShell = null;
              b.shooterTank.rechargeTimer = b.shooterTank.rechargeDelay || 1.0;
            }
            if (!this.isSimulator) {
              if (b.isHeavySiege) {
                this.shake = Math.max(this.shake, 0.38);
                this.addParticles(b.destX, 0.55, b.destZ, 42, '#ff4400', 8.2, 0.30, 16, 1.2);
                this.addParticles(b.destX, 0.45, b.destZ, 22, '#ffcc22', 5.8, 0.20, 10, 1.0);
              } else {
                this.addParticles(b.destX, 0.45, b.destZ, isCalliope ? 4 : (isBig ? 26 : 12), '#ffaa33', isCalliope ? 2.6 : (isBig ? 6.5 : 4.5), isCalliope ? 0.08 : (isBig ? 0.22 : 0.16), isCalliope ? 6 : (isBig ? 12 : 10), 0.95);
              }
            }
          } else if ((b.kind === 'detonator_orb' || b.kind === 'splitter_orb') && !b.detonated) {
            this.detonateBullet(b);
          } else if (b.kind === 'potion_orb') {
            if (b.potionEffect) this.spawnPotionZone(b.x, b.z, b);
          } else if (b.kind === 'sensor_round') {
            this.resolveSensorHitAt(b.x, b.z, b);
          }
          this.clearDetonatorRef(b);
          continue;
        }

        // Special handling for ballistic artillery arc
        if (b.kind === 'artillery_shell' || b.kind === 'calliope_rocket') {
          const isCalliope = b.kind === 'calliope_rocket';
          const isBig = !!b.isBigExplosion;
          const t = Math.max(0, Math.min(1, 1 - (b.life / b.totalFlightTime)));
          const prevX = b.x;
          const prevZ = b.z;
          b.x = b.startX + (b.destX - b.startX) * t;
          b.z = b.startZ + (b.destZ - b.startZ) * t;
          // Parabolic trajectory: starts at startY, peaks at apexHeight, lands at 0.0
          const startY = b.startY !== undefined ? b.startY : 0.45;
          const arc = 4 * t * (1 - t);
          b.y = startY * (1 - t) + b.apexHeight * arc;

          if (!this.isSimulator) {
            b.trailTimer -= dt;
            if (b.trailTimer <= 0) {
              b.trailTimer = isCalliope ? 0.03 : (isBig ? 0.025 : 0.04);
              this.addParticles(b.x, b.y, b.z, 1, isCalliope ? '#ffcc88' : (isBig ? '#ffaa44' : '#d9cbb8'), isCalliope ? 0.3 : (isBig ? 0.7 : 0.5), isCalliope ? 0.04 : (isBig ? 0.14 : 0.10), -0.4, 0.2, true);
            }
          }

          // Check if shot is obstructed by a wall: blocks have height ~1.0
          const c = Math.floor(b.x);
          const r = Math.floor(b.z);
          const tile = this.getTile(c, r);

          if (this.isSolidForBullet(tile.type)) {
            // Block height in game is roughly Y: 0 to 1.0. If shell is below block ceiling (Y <= 1.05), it hits the wall!
            if (b.y <= 1.05) {
              this.triggerExplosion(prevX, prevZ, b.splash || (isCalliope ? 0.70 : (isBig ? 2.85 : 1.25)), b.damage, isBig, {
                shooterTank: b.shooterTank || null,
                shooterId: b.shooterId !== undefined ? b.shooterId : null,
                owner: b.owner
              });
              if (b.shooterTank && b.shooterTank.role === 'heavy_siege_artillery') {
                b.shooterTank.activeShell = null;
                b.shooterTank.rechargeTimer = b.shooterTank.rechargeDelay || 1.0;
              }
              b.life = 0;
              continue;
            }
          }

          // Check impact upon landing (t >= 0.98 or y <= 0.15)
          if (t >= 0.98 || b.y <= 0.15) {
            this.triggerExplosion(b.destX, b.destZ, b.splash || (isCalliope ? 0.70 : (isBig ? 2.85 : 1.35)), b.damage, isBig, {
              shooterTank: b.shooterTank || null,
              shooterId: b.shooterId !== undefined ? b.shooterId : null,
              owner: b.owner,
              isBallistic: true,
              isSharp: !!b.hasSharp
            });
            if (b.shooterTank && b.shooterTank.role === 'heavy_siege_artillery') {
              b.shooterTank.activeShell = null;
              b.shooterTank.rechargeTimer = b.shooterTank.rechargeDelay || 1.0;
            }
            if (!this.isSimulator) {
              if (b.isHeavySiege) {
                this.shake = Math.max(this.shake, 0.38);
                this.addParticles(b.destX, 0.55, b.destZ, 42, '#ff4400', 8.2, 0.30, 16, 1.2);
                this.addParticles(b.destX, 0.45, b.destZ, 22, '#ffcc22', 5.8, 0.20, 10, 1.0);
              } else {
                this.addParticles(b.destX, 0.45, b.destZ, isCalliope ? 4 : (isBig ? 26 : 12), '#ffaa33', isCalliope ? 2.6 : (isBig ? 6.5 : 4.5), isCalliope ? 0.08 : (isBig ? 0.22 : 0.16), isCalliope ? 6 : (isBig ? 12 : 10), 0.95);
              }
            }
            b.life = 0;
            continue;
          }

          continue;
        }

        // Shear: destroy opposing non-ballistic bullets on contact and keep going
        if (b.hasShear && !b.isBallistic) {
          for (const other of this.bullets) {
            if (!other || other === b || other.life <= 0 || other.isBallistic || other.owner === b.owner) continue;
            const dBul = Math.hypot(b.x - other.x, b.z - other.z);
            if (dBul <= (b.size || 0.14) + (other.size || 0.14) + 0.14) {
              other.life = 0;
              if (!this.isSimulator) {
                this.addParticles(other.x, 0.45, other.z, 5, '#33f0ff', 3.4, 0.08, 7, 0.9);
              }
            }
          }
        }

        // Tracking: turns up to 2 degrees per block in air toward nearest target
        if (b.hasTracking && !b.isBallistic && !b.homing && b.speed > 0) {
          const stepLen = b.speed * dt;
          b.trackingDistTraveled = (b.trackingDistTraveled || 0) + stepLen;
          const maxTotalTurn = (b.trackingDistTraveled * 2 * Math.PI) / 180;
          const remBudget = Math.max(0, maxTotalTurn - (b.trackingTurnUsed || 0));
          if (remBudget > 1e-5) {
            const alliesListT = [this.player, ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : []), ...(this.allies || [])].filter(Boolean);
            const tPool = this.isSimulator
              ? (this.simTanks || this.enemies).filter((t) => t && !t.dead && (!b.shooterTank || t.team !== b.shooterTank.team))
              : (b.owner === 'player'
                ? (this.isDuel ? alliesListT.filter((t) => t !== this.player) : this.enemies)
                : alliesListT);
            let bestT = null;
            let bestD = 16.0;
            for (const cand of tPool) {
              if (!cand || cand.dead || cand.downed || (b.hitSet && b.hitSet.has(cand))) continue;
              if (cand === b.shooterTank || (b.shooterId != null && cand.id === b.shooterId)) continue;
              const d = Math.hypot(cand.x - b.x, cand.z - b.z);
              if (d < bestD) {
                bestD = d;
                bestT = cand;
              }
            }
            if (bestT) {
              const desired = Math.atan2(bestT.z - b.z, bestT.x - b.x);
              const diff = angleDiff(b.angle, desired);
              const turnAmt = Math.sign(diff) * Math.min(Math.abs(diff), remBudget);
              if (Math.abs(turnAmt) > 1e-5) {
                b.angle += turnAmt;
                b.trackingTurnUsed = (b.trackingTurnUsed || 0) + Math.abs(turnAmt);
                b.vx = Math.cos(b.angle) * b.speed;
                b.vz = Math.sin(b.angle) * b.speed;
              }
            }
          }
        }

        // Sniper guaranteed-hit tracking once locked on
        if (b.kind === 'sniper_shot' && b.sniperTarget) {
          const stT = b.sniperTarget;
          if (!stT.dead && !stT.downed) {
            const angTo = Math.atan2(stT.z - b.z, stT.x - b.x);
            b.angle = angTo;
            b.vx = Math.cos(angTo) * b.speed;
            b.vz = Math.sin(angTo) * b.speed;
          } else {
            b.sniperTarget = null;
          }
        }

        // Homing steering (Tank 7 seeker_quad)
        if (b.homing) {
          const alliesListH = [this.player, ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : []), ...(this.allies || [])].filter(Boolean);
          const hTargets = this.isSimulator
            ? (this.simTanks || this.enemies).filter((t) => t && !t.dead && (!b.shooterTank || t.team !== b.shooterTank.team))
            : (b.owner === 'player'
              ? (this.isDuel ? alliesListH.filter((t) => t !== this.player) : this.enemies)
              : alliesListH);
          let best = null;
          let bestDist = b.homingRange || 10.5;
          for (const t of hTargets) {
            if (!t || t.dead || t.downed) continue;
            if (t === b.shooterTank || (b.shooterId != null && t.id === b.shooterId)) continue;
            const d = Math.hypot(t.x - b.x, t.z - b.z);
            if (d < bestDist) {
              bestDist = d;
              best = t;
            }
          }
          if (best) {
            const desired = Math.atan2(best.z - b.z, best.x - b.x);
            b.angle = rotateToward(b.angle, desired, (b.turnRate || 4.8) * dt);
            b.vx = Math.cos(b.angle) * b.speed;
            b.vz = Math.sin(b.angle) * b.speed;
          }
        }

        // AI airburst auto-detonation for non-player detonator_cannon orbs
        if (b.kind === 'detonator_orb' && b.shooterTank && !b.shooterTank.isPlayer && !b.detonated) {
          const detRadius = Math.max(1.35, (b.splash || 2.4) * 0.68);
          const alliesForDet = [this.player, ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : []), ...(this.allies || [])].filter(Boolean);
          const detTargets = b.owner === 'player' ? this.enemies : alliesForDet;
          let shouldAirburst = false;
          for (const dtarg of detTargets) {
            if (!dtarg || dtarg.dead || dtarg.downed) continue;
            if (Math.hypot(dtarg.x - b.x, dtarg.z - b.z) <= detRadius) {
              shouldAirburst = true;
              break;
            }
          }
          if (shouldAirburst) {
            this.detonateBullet(b);
            b.life = 0;
            continue;
          }
        }

        // Smoke/glow trails for rockets, missiles, orbs & railguns (disabled for simulator to keep arena clean)
        if (!this.isSimulator) {
          b.trailTimer -= dt;
          if (b.trailTimer <= 0) {
            const by = b.y !== undefined ? b.y : 0.44;
            if (b.kind === 'rocket' || b.kind === 'viper_missile' || b.kind === 'homing_missile') {
              b.trailTimer = 0.035;
              this.addParticles(b.x, by, b.z, 1, b.kind === 'homing_missile' ? '#99e6ff' : '#cccccc', 0.7, 0.11, -1.2, b.kind === 'homing_missile' ? 0.5 : 0.2, true);
            } else if (b.kind === 'detonator_orb') {
              b.trailTimer = 0.05;
              this.addParticles(b.x, by, b.z, 1, '#ff7722', 0.8, 0.12, -0.8, 0.85, true);
            } else if (b.kind === 'rail') {
              b.trailTimer = 0.02;
              this.addParticles(b.x, by, b.z, 1, '#33f0ff', 0.4, 0.10, 0, 0.95, true);
            }
          }
        }

        const stepDist = Math.hypot(b.vx, b.vz) * dt;
        if (b.kind === 'boomerang') {
          if (!b.returning) {
            b.traveledOut = (b.traveledOut || 0) + stepDist;
            if (b.traveledOut >= (b.maxOutDist || 8.0)) {
              b.returning = true;
              if (b.hitSet) b.hitSet.clear();
            }
          } else if (b.shooterTank && !b.shooterTank.dead) {
            const dxR = b.shooterTank.x - b.x;
            const dzR = b.shooterTank.z - b.z;
            const dR = Math.hypot(dxR, dzR);
            if (dR <= 0.65) {
              b.life = 0;
              continue;
            }
            const rAng = Math.atan2(dzR, dxR);
            b.angle = rAng;
            b.vx = Math.cos(rAng) * b.speed;
            b.vz = Math.sin(rAng) * b.speed;
          }
        }
        const subSteps = Math.max(1, Math.ceil(stepDist / 0.22));
        const stepDt = dt / subSteps;

        let targets = [];
        const playerIsRed = !!(this.player && !this.isSpectator && this.player.team === 'enemy');
        const playerIsBlue = !!(this.player && !this.isSpectator && this.player.team !== 'enemy');
        const blueList = [...(playerIsBlue ? [this.player] : []), ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : []), ...(this.allies || [])].filter(Boolean);
        const redList = [...(playerIsRed ? [this.player] : []), ...(this.enemies || [])].filter(Boolean);
        if (b.kind === 'heal_orb' || b.kind === 'speed_dart') {
          if (b.owner === 'player') {
            targets = blueList.filter((t) => !t.dead && !t.downed && t !== b.shooterTank);
          } else {
            targets = redList.filter((t) => !t.dead && !t.downed && t !== b.shooterTank);
          }
        } else {
          targets = this.isSimulator
            ? (this.simTanks || this.enemies).filter((t) => t && !t.dead && (!b.shooterTank || t.team !== b.shooterTank.team))
            : (b.owner === 'player'
              ? (this.isDuel ? blueList.filter((t) => t !== this.player) : redList)
              : blueList);
        }

        for (let s = 0; s < subSteps; s++) {
          if (b.life <= 0) break;

          const prevX = b.x;
          const prevZ = b.z;
          b.x += b.vx * stepDt;
          b.z += b.vz * stepDt;

          if (b.kind === 'teleporter_ghost') {
            const ox = b.ghostOriginX !== undefined ? b.ghostOriginX : prevX;
            const oz = b.ghostOriginZ !== undefined ? b.ghostOriginZ : prevZ;
            const maxG = b.maxGhostDist || 25;
            if (
              b.x < 1 || b.x >= this.cols - 1 || b.z < 1 || b.z >= this.rows - 1 ||
              Math.hypot(b.x - ox, b.z - oz) >= maxG
            ) {
              b.life = 0;
              break;
            }
            continue;
          }

          // Heat: enemies within 1 block left/right of flight path get half-damage Burn
          if (b.hasHeat && !b.isBallistic && targets.length > 0) {
            const segX = b.x - prevX;
            const segZ = b.z - prevZ;
            const segLenSq = segX * segX + segZ * segZ;
            for (const ht of targets) {
              if (!ht || ht.dead || ht.downed || (b.heatHitSet && b.heatHitSet.has(ht))) continue;
              if (ht === b.shooterTank || (b.shooterId != null && ht.id === b.shooterId)) continue;
              let distToPath = Infinity;
              if (segLenSq > 1e-8) {
                const u = Math.max(0, Math.min(1, ((ht.x - prevX) * segX + (ht.z - prevZ) * segZ) / segLenSq));
                distToPath = Math.hypot(ht.x - (prevX + u * segX), ht.z - (prevZ + u * segZ));
              } else {
                distToPath = Math.hypot(ht.x - b.x, ht.z - b.z);
              }
              if (distToPath <= 1.0) {
                if (b.heatHitSet) b.heatHitSet.add(ht);
                ht.burnDmg = Math.max(0.5, +(b.damage * 0.05).toFixed(2));
                ht.burnTicksLeft = 5;
                ht.burnTickTimer = 0.5;
                ht.burnSource = b.shooterTank;
              }
            }
          }

          // Check tile collision
          const c = Math.floor(b.x);
          const r = Math.floor(b.z);
          const tile = this.getTile(c, r);

          if (this.isSolidForBullet(tile.type)) {
            if (tile.type === 'slit_cover') {
              const rawBFac = b.owner || (b.shooterTank && b.shooterTank.team) || 'enemy';
              const bNorm = (rawBFac === 'red' || rawBFac === 'player' || rawBFac === 'ally') ? 'player' : 'enemy';
              const tNorm = (tile.team === 'red' || tile.team === 'player' || tile.team === 'ally') ? 'player' : 'enemy';
              if (bNorm === tNorm) {
                const slitFwd = tile.dirX === -1 ? Math.PI : 0;
                if (Math.abs(angleDiff(b.angle, slitFwd)) <= Math.PI / 3) {
                  continue;
                }
              }
            }
            if (b.kind === 'boomerang' && !b.returning) {
              b.returning = true;
              if (b.hitSet) b.hitSet.clear();
              b.x = prevX;
              b.z = prevZ;
              if (b.shooterTank && !b.shooterTank.dead) {
                const rAng = Math.atan2(b.shooterTank.z - b.z, b.shooterTank.x - b.x);
                b.angle = rAng;
                b.vx = Math.cos(rAng) * b.speed;
                b.vz = Math.sin(rAng) * b.speed;
              } else {
                b.vx = -b.vx;
                b.vz = -b.vz;
              }
              window.BTW.Audio.ricochet();
              continue;
            }
            if (b.kind === 'potion_orb') {
              if (b.potionEffect) this.spawnPotionZone(prevX, prevZ, b);
              b.life = 0;
              break;
            }
            if (b.kind === 'sensor_round') {
              this.resolveSensorHitAt(prevX, prevZ, b);
              b.life = 0;
              break;
            }
            if (b.kind === 'splitter_orb') {
              this.detonateBullet(b, prevX, prevZ);
              b.life = 0;
              break;
            }
            if (b.splash > 0) {
              if (!b.detonated) {
                b.detonated = true;
                this.clearDetonatorRef(b);
                this.triggerExplosion(prevX, prevZ, b.splash, b.damage, b.isBigExplosion || b.kind === 'detonator_orb', {
                  shooterTank: b.shooterTank || null,
                  shooterId: b.shooterId !== undefined ? b.shooterId : null,
                  owner: b.owner
                });
              }
              b.life = 0;
              break;
            }

            const tileKey = `${c},${r}`;
            if (b._lastPiercedTile === tileKey) continue;

            // Pierce III: travel through solid walls (not map border), using 2 of 3 max piercing
            if (b.pierce >= 2 && b.pierceSolidWalls && tile.type !== 'border' && (tile.type === 'wall' || tile.type === 'steel' || tile.type === 'rock')) {
              b._lastPiercedTile = tileKey;
              b.pierce -= 2;
              continue;
            }

            if (b.bounces > 0) {
              // Ricochet off solid walls!
              b.bounces--;
              if (!b.hasBouncedOnce) {
                b.hasBouncedOnce = true;
                b.damage = Math.max(1, +(b.damage * 0.5).toFixed(2));
              }
              const prevC = Math.floor(prevX);
              const prevR = Math.floor(prevZ);
              if (prevC !== c) b.vx = -b.vx;
              if (prevR !== r) b.vz = -b.vz;
              if (prevC === c && prevR === r) {
                b.vx = -b.vx;
                b.vz = -b.vz;
              }
              b.x = prevX;
              b.z = prevZ;
              b.angle = Math.atan2(b.vz, b.vx);

              // Ricochet III: ±5 degree angle of freedom to target an enemy on bounce
              if (b.hasRicochetIII && targets.length > 0) {
                const maxCone = (5 * Math.PI) / 180;
                let bestTarget = null;
                let bestDist = Infinity;
                let bestAngle = b.angle;
                for (const rt of targets) {
                  if (!rt || rt.dead || rt.downed) continue;
                  if (rt === b.shooterTank || (b.shooterId != null && rt.id === b.shooterId)) continue;
                  const angTo = Math.atan2(rt.z - b.z, rt.x - b.x);
                  const diff = angleDiff(b.angle, angTo);
                  if (Math.abs(diff) <= maxCone) {
                    const d = Math.hypot(rt.x - b.x, rt.z - b.z);
                    if (d < bestDist) {
                      bestDist = d;
                      bestTarget = rt;
                      bestAngle = b.angle + diff;
                    }
                  }
                }
                if (bestTarget) {
                  b.angle = bestAngle;
                  b.vx = Math.cos(b.angle) * b.speed;
                  b.vz = Math.sin(b.angle) * b.speed;
                }
              }

              window.BTW.Audio.ricochet();
              this.addParticles(b.x, 0.45, b.z, 4, b.color || '#ffee88', 3.0, 0.08, 9, 1.0);
              // Also lightly damage destructible blocks when bouncing off them
              if (tile.type === 'brick' || tile.type === 'crate') {
                this.damageTile(c, r, Math.round(b.damage * 0.4));
              }
              continue;
            }

            if (b.pierce > 0 && b.pierceWalls && (tile.type === 'brick' || tile.type === 'crate')) {
              b._lastPiercedTile = tileKey;
              this.damageTile(c, r, 9999);
              b.pierce--;
              continue;
            }

            this.damageTile(c, r, b.damage);
            if (b.kind === 'siege_round' || b.kind === 'viper_missile' || b.kind === 'homing_missile') {
              this.addParticles(prevX, 0.45, prevZ, 10, '#ff7722', 4.2, 0.16, 10, 0.95);
              this.addLightFlash(prevX, prevZ, 1.0, 0.7, 0.2, 3.8);
            }
            b.life = 0;
            break;
          }

          // Check hitting mines!
          for (const m of this.mines) {
            if (!m.detonate && Math.hypot(b.x - m.x, b.z - m.z) < 0.34) {
              m.detonate = true;
              if (b.splash > 0 && !b.detonated) {
                b.detonated = true;
                this.clearDetonatorRef(b);
                this.triggerExplosion(b.x, b.z, b.splash, b.damage, b.isBigExplosion || b.kind === 'detonator_orb', {
                  shooterTank: b.shooterTank || null,
                  shooterId: b.shooterId !== undefined ? b.shooterId : null,
                  owner: b.owner
                });
              }
              b.life = 0;
              this.clearDetonatorRef(b);
              break;
            }
          }
          if (b.life <= 0) break;

          // Check Generator Siege Home Generator hits
          if (this.isGeneratorSiege && b.owner === 'enemy' && this.playerGenerator && this.playerGenerator.hp > 0) {
            const dCore = Math.hypot(b.x - this.playerGenerator.x, b.z - this.playerGenerator.z);
            if (dCore <= (this.playerGenerator.radius || 2.2)) {
              this.playerGenerator.hp = Math.max(0, this.playerGenerator.hp - b.damage);
              this.addParticles(b.x, 0.5, b.z, 8, '#33ccff', 4.0, 0.16, 7, 1.0);
              this.addTextPopup(b.x, b.z, `-${Math.round(b.damage)}`, '#ffcc00');
              b.life = 0;
              break;
            }
          }

          // Check Territory War Citadel Core hits
          if (this.isTerritory) {
            if (b.owner === 'player' && this.enemyCore && this.enemyCore.hp > 0) {
              const dCore = Math.hypot(b.x - this.enemyCore.x, b.z - this.enemyCore.z);
              if (dCore <= (this.enemyCore.radius || 2.8)) {
                this.enemyCore.hp = Math.max(0, this.enemyCore.hp - b.damage);
                this.addParticles(b.x, 0.5, b.z, 8, '#ff4422', 4.0, 0.16, 7, 1.0);
                this.addTextPopup(b.x, b.z, `-${Math.round(b.damage)}`, '#ff4444');
                b.life = 0;
                break;
              }
            } else if (b.owner === 'enemy' && this.alliedCore && this.alliedCore.hp > 0) {
              const dCore = Math.hypot(b.x - this.alliedCore.x, b.z - this.alliedCore.z);
              if (dCore <= (this.alliedCore.radius || 2.8)) {
                this.alliedCore.hp = Math.max(0, this.alliedCore.hp - b.damage);
                this.addParticles(b.x, 0.5, b.z, 8, '#33ccff', 4.0, 0.16, 7, 1.0);
                this.addTextPopup(b.x, b.z, `-${Math.round(b.damage)}`, '#ffcc00');
                b.life = 0;
                break;
              }
            }
          }

          // Check hitting 3-wide front energy shields (allies/owner shoot right through because targets only contains hostile tanks)
          for (const st of targets) {
            if (!st || st.dead || st.downed || !st.frontShield || st.frontShield.hp <= 0) continue;
            if (st === b.shooterTank || (b.shooterId != null && st.id === b.shooterId)) continue;
            const S = st.scale || 1.0;
            const cosB = Math.cos(st.bodyAngle || 0);
            const sinB = Math.sin(st.bodyAngle || 0);
            const scx = st.x + cosB * 0.72 * S;
            const scz = st.z + sinB * 0.72 * S;
            const dx = b.x - scx;
            const dz = b.z - scz;
            const fwd = dx * cosB + dz * sinB;
            const lat = -dx * sinB + dz * cosB;
            if (Math.abs(fwd) <= 0.35 * S && Math.abs(lat) <= 1.55 * S) {
              st.frontShield.hp = Math.max(0, st.frontShield.hp - 1);
              if (st.frontShield.hp <= 0) {
                st.frontShield.regenTimer = 10.0;
                this.addTextPopup(scx, scz, 'SHIELD BROKEN!', '#ef4444');
              } else {
                const hitCol = st.frontShield.hp === 2 ? '#c026d3' : '#ef4444';
                this.addTextPopup(scx, scz, `SHIELD ${st.frontShield.hp}/3`, hitCol);
              }
              if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.ricochet === 'function') {
                window.BTW.Audio.ricochet();
              }
              if (!this.isSimulator) {
                this.addParticles(b.x, 0.45, b.z, 6, st.frontShield.hp >= 2 ? '#38bdf8' : '#ef4444', 3.6, 0.12, 8, 0.9);
              }
              b.life = 0;
              break;
            }
          }
          if (b.life <= 0) break;

          // Check hitting tanks
          for (const t of targets) {
            if (!t || t.dead || t.downed || b.hitSet.has(t)) continue;
            if (t === b.shooterTank || (b.shooterId != null && t.id === b.shooterId)) continue;
            let isHit = false;
            if (b.kind === 'net') {
              // Net is 1 tile long (length = 1.0) oriented perpendicular to flight direction
              const perpX = -Math.sin(b.angle);
              const perpZ = Math.cos(b.angle);
              const ax = b.x - perpX * 0.5;
              const az = b.z - perpZ * 0.5;
              const bx = b.x + perpX * 0.5;
              const bz = b.z + perpZ * 0.5;
              const abx = bx - ax;
              const abz = bz - az;
              const apx = t.x - ax;
              const apz = t.z - az;
              const u = Math.max(0, Math.min(1, (apx * abx + apz * abz) / (abx * abx + abz * abz)));
              const cx = ax + u * abx;
              const cz = az + u * abz;
              const d = Math.hypot(t.x - cx, t.z - cz);
              isHit = d <= (t.radius || 0.36) + 0.15;
            } else {
              isHit = Math.hypot(b.x - t.x, b.z - t.z) <= (t.radius || 0.36) + (b.size || 0.15) * 0.6;
            }
            if (isHit) {
              if (b.kind === 'heal_orb') {
                if (t.hp < t.maxHp) {
                  t.hp = Math.min(t.maxHp, t.hp + (b.healAmount || 35));
                  this.addParticles(t.x, 0.45, t.z, 10, '#10b981', 3.2, 0.14, 6, 1.0);
                  this.addTextPopup(t.x, t.z, `+${b.healAmount || 35} HP`, '#10b981');
                  if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.medkitPickup === 'function') {
                    window.BTW.Audio.medkitPickup();
                  }
                  b.life = 0;
                  break;
                }
                continue;
              }
              if (b.kind === 'speed_dart') {
                t.speedBoostTimer = Math.max(t.speedBoostTimer || 0, b.buffDuration || 6.0);
                this.addParticles(t.x, 0.45, t.z, 10, '#fbbf24', 3.5, 0.14, 6, 1.0);
                this.addTextPopup(t.x, t.z, '⚡ SPEED BOOST!', '#fbbf24');
                b.life = 0;
                break;
              }
              if (b.kind === 'net') {
                b.hitSet.add(t);
                t.netStuckTimer = 1.0;
                t.netSlowTimer = 4.0;
                this.damageTank(t, b.damage, b.shooterTank);
                if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.netSnare === 'function') {
                  window.BTW.Audio.netSnare();
                } else if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.hitArmor === 'function') {
                  window.BTW.Audio.hitArmor();
                }
                if (!this.isSimulator) {
                  this.addParticles(t.x, 0.45, t.z, 8, '#73d2ff', 2.8, 0.12, 8, 0.95);
                }
                this.addTextPopup(t.x, t.z, 'NET TRAPPED!', '#4df0ff');
                b.life = 0;
                break;
              }
              // 50% chance of bullet reflection off the front plow when bulldozer is DOWN
              const isBulldozer = (t.def && t.def.weaponType === 'bulldozer_blade') || t.weaponType === 'bulldozer_blade';
              if (isBulldozer && !t.bladeRaised) {
                const toBulletX = b.x - t.x;
                const toBulletZ = b.z - t.z;
                const distToBullet = Math.hypot(toBulletX, toBulletZ) || 1;
                const fwdX = Math.cos(t.bodyAngle);
                const fwdZ = Math.sin(t.bodyAngle);
                const dot = (toBulletX * fwdX + toBulletZ * fwdZ) / distToBullet;

                // Facing front plow arc (neglected by Sharp)
                if (dot > 0.35 && !b.hasSharp) {
                  if (Math.random() < 0.50) {
                    const normX = fwdX;
                    const normZ = fwdZ;
                    const vDotN = b.vx * normX + b.vz * normZ;
                    if (vDotN < 0) {
                      b.vx = b.vx - 2 * vDotN * normX;
                      b.vz = b.vz - 2 * vDotN * normZ;
                    } else {
                      b.vx = -b.vx;
                      b.vz = -b.vz;
                    }
                    b.angle = Math.atan2(b.vz, b.vx);
                    b.damage = Math.max(1, +(b.damage * 0.5).toFixed(2));
                    b.x += b.vx * 0.05;
                    b.z += b.vz * 0.05;
                    b.shooterTank = t;
                    b.shooterId = t.id;
                    b.owner = (t.isPlayer || t.isTeammate) ? 'player' : (t.team || 'enemy');
                    b.hitSet.clear();
                    b.hitSet.add(t);

                    if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.ricochet === 'function') {
                      window.BTW.Audio.ricochet();
                    }
                    if (!this.isSimulator) {
                      this.addParticles(b.x, 0.45, b.z, 6, '#ffd700', 4.0, 0.08, 9, 0.9);
                    }
                    this.addTextPopup(t.x, t.z, 'REFLECT!', '#33ccff');
                    if (t.isPlayer && !this.isSimulator && this.game && typeof this.game.recordAiTankStat === 'function') {
                      this.game.recordAiTankStat('shotsReflected', 1, true);
                    }
                    break;
                  }
                }
              }

              // Armor / Tank Reflection Chance (neglected by Sharp)
              if (!b.hasSharp && t.reflectionChance > 0 && Math.random() < t.reflectionChance && !b.isBallistic) {
                b.vx = -b.vx;
                b.vz = -b.vz;
                b.angle = Math.atan2(b.vz, b.vx);
                b.x += b.vx * 0.05;
                b.z += b.vz * 0.05;
                b.shooterTank = t;
                b.shooterId = t.id;
                b.owner = (t.isPlayer || t.isTeammate) ? 'player' : (t.team || 'enemy');
                b.hitSet.clear();
                b.hitSet.add(t);
                if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.ricochet === 'function') {
                  window.BTW.Audio.ricochet();
                }
                if (!this.isSimulator) {
                  this.addParticles(b.x, 0.45, b.z, 6, '#33ccff', 4.0, 0.08, 9, 0.9);
                }
                this.addTextPopup(t.x, t.z, 'REFLECT!', '#33ccff');
                if (t.isPlayer && !this.isSimulator && this.game && typeof this.game.recordAiTankStat === 'function') {
                  this.game.recordAiTankStat('shotsReflected', 1, true);
                }
                break;
              }

              // Directional hull dot product for Makeshift, Sidewall, Alloy, Weakpoints
              const toBulX = b.x - t.x;
              const toBulZ = b.z - t.z;
              const toBulLen = Math.hypot(toBulX, toBulZ) || 1;
              const tFwdX = Math.cos(t.bodyAngle || 0);
              const tFwdZ = Math.sin(t.bodyAngle || 0);
              const fwdDot = (toBulX * tFwdX + toBulZ * tFwdZ) / toBulLen;
              const isFrontArc = fwdDot > 0.25;
              const isBackArc = fwdDot < -0.25;
              const isSideArc = !isFrontArc && !isBackArc;
              const tEff = t.effects;

              // Evasion II: 25% Dodge when under 20% HP (bullet passes through)
              if (tEff && tEff.has('Evasion II') && t.maxHp > 0 && (t.hp / t.maxHp) < 0.20 && Math.random() < 0.25) {
                b.hitSet.add(t);
                this.addTextPopup(t.x, t.z, 'DODGE!', '#33ffcc');
                continue;
              }

              // Makeshift / Makeshift II: 4-shot front-facing (hull) shield
              if (t.makeshiftShieldShots > 0 && isFrontArc && !b.isBallistic) {
                t.makeshiftShieldShots--;
                if (tEff && tEff.has('Makeshift II')) {
                  const healAmt = Math.max(1, Math.round((t.maxHp || 100) * 0.02));
                  t.hp = Math.min(t.maxHp, t.hp + healAmt);
                  this.addTextPopup(t.x, t.z, `+${healAmt} SHIELD`, '#33f0ff');
                } else {
                  this.addTextPopup(t.x, t.z, 'BLOCKED!', '#33f0ff');
                }
                if (!this.isSimulator) this.addParticles(b.x, 0.45, b.z, 5, '#33f0ff', 3.2, 0.10, 8, 0.9);
                b.life = 0;
                break;
              }

              // Sidewall II: 10% chance to reflect off left/right sides (neglected by Sharp)
              if (!b.hasSharp && tEff && tEff.has('Sidewall II') && isSideArc && !b.isBallistic && Math.random() < 0.10) {
                b.vx = -b.vx;
                b.vz = -b.vz;
                b.angle = Math.atan2(b.vz, b.vx);
                b.x += b.vx * 0.05;
                b.z += b.vz * 0.05;
                b.shooterTank = t;
                b.shooterId = t.id;
                b.owner = (t.isPlayer || t.isTeammate) ? 'player' : (t.team || 'enemy');
                b.hitSet.clear();
                b.hitSet.add(t);
                this.addTextPopup(t.x, t.z, 'SIDE REFLECT!', '#33ccff');
                if (t.isPlayer && !this.isSimulator && this.game && typeof this.game.recordAiTankStat === 'function') {
                  this.game.recordAiTankStat('shotsReflected', 1, true);
                }
                break;
              }

              b.hitSet.add(t);
              b.hasHitAnyEnemy = true;
              if (!this.isSimulator && b.shooterTank && b.shooterTank.isPlayer && t !== b.shooterTank && t.team !== b.shooterTank.team && this.game && typeof this.game.recordAiTankStat === 'function') {
                this.game.recordAiTankStat('shotsHit', 1);
                if (b.isCrit) this.game.recordAiTankStat('critsLanded', 1);
              }
              if (b.shooterTank && b.shooterTank.effects && b.shooterTank.effects.has('Streak')) {
                b.shooterTank.streakMisses = 0;
              }

              let hitDmg = b.damage;
              if (b.kind === 'archer_arrow' && b.originX !== undefined && b.originZ !== undefined) {
                const travelDist = Math.hypot(b.x - b.originX, b.z - b.originZ);
                hitDmg = +(hitDmg * (1.0 + Math.min(2.0, travelDist * 0.14))).toFixed(2);
              }
              if (b.kind === 'potion_orb') {
                if (b.potionEffect) this.spawnPotionZone(b.x, b.z, b);
              }
              if (b.kind === 'sensor_round') {
                this.resolveSensorHitAt(b.x, b.z, b, t);
              }
              if (b.kind === 'splitter_orb') {
                this.detonateBullet(b, b.x, b.z);
                b.life = 0;
                break;
              }
              if (tEff && tEff.has('Sidewall') && isSideArc) hitDmg *= 0.90;
              if (tEff && tEff.has('Alloy') && isBackArc) hitDmg *= 0.75;

              if (b.splash > 0) {
                if (!b.detonated) {
                  b.detonated = true;
                  this.clearDetonatorRef(b);
                  const splashDmg = b.stimSplashRatio ? (hitDmg * b.stimSplashRatio) : hitDmg;
                  if (b.stimSplashRatio && b.stimSplashRatio < 1.0) {
                    this.damageTank(t, hitDmg, b.shooterTank, { isBallistic: !!b.isBallistic, isSharp: !!b.hasSharp });
                  }
                  this.triggerExplosion(b.x, b.z, b.splash, splashDmg, b.isBigExplosion || b.kind === 'detonator_orb', {
                    shooterTank: b.shooterTank || null,
                    shooterId: b.shooterId !== undefined ? b.shooterId : null,
                    owner: b.owner,
                    isBallistic: !!b.isBallistic,
                    isSharp: !!b.hasSharp
                  });
                }
                b.life = 0;
              } else {
                this.damageTank(t, hitDmg, b.shooterTank, { isBallistic: !!b.isBallistic, isSharp: !!b.hasSharp });
              }
              if (b.hasKnockback && !t.dead && !t.isStationary && Math.random() < 0.50) {
                const bLen = Math.hypot(b.vx, b.vz) || 1;
                this.moveTank(t, (b.vx / bLen) * 10.0, (b.vz / bLen) * 10.0, 0.05);
              }
              if (b.splash <= 0) {

                // Burn / Weakpoints
                if (b.hasBurn || (b.hasWeakpoints && fwdDot < 0 && Math.random() < 0.25)) {
                  t.burnDmg = Math.max(0.5, +(b.damage * 0.10).toFixed(2));
                  t.burnTicksLeft = 5;
                  t.burnTickTimer = 0.5;
                  t.burnSource = b.shooterTank;
                }

                // Freeze / Freeze II
                if (b.hasFreeze) {
                  if (t.freezeTimer > 0 && b.hasFreezeII) {
                    const addSec = (t.lastFreezeAdd || 0.5) * 0.5;
                    t.freezeTimer += addSec;
                    t.lastFreezeAdd = addSec;
                  } else {
                    t.freezeTimer = 0.5;
                    t.lastFreezeAdd = 0.5;
                  }
                  this.addTextPopup(t.x, t.z, 'FROZEN!', '#73e8ff');
                }

                // Frost: enemy skids in current direction/speed for 1s (min 0.5s cooldown, cannot stack)
                if (b.hasFrost && !t.dead && !(t.frostTimer > 0) && !(t.frostCooldown > 0)) {
                  t.frostTimer = 1.0;
                  t.frostLockVx = t.vx || Math.cos(t.bodyAngle || 0) * (t.speed || 2.5);
                  t.frostLockVz = t.vz || Math.sin(t.bodyAngle || 0) * (t.speed || 2.5);
                  this.addTextPopup(t.x, t.z, 'SKID!', '#99ecff');
                }

                // Explosion: 3-block AoE around target hit, gradient 50% center -> 1% edge
                if (b.hasExplosion) {
                  for (const exT of targets) {
                    if (!exT || exT === t || exT.dead || exT.downed) continue;
                    const ed = Math.hypot(exT.x - b.x, exT.z - b.z);
                    if (ed <= 3.0) {
                      const frac = 0.50 - (ed / 3.0) * 0.49;
                      this.damageTank(exT, hitDmg * frac, b.shooterTank, { isSharp: !!b.hasSharp });
                    }
                  }
                  if (!this.isSimulator) {
                    this.addParticles(b.x, 0.45, b.z, 16, '#ff7722', 4.8, 0.16, 10, 0.95);
                  }
                }

                // Lightning / Lightning II: chains up to 2 blocks (50% -> 25%)
                if (b.hasLightning || b.hasLightningII) {
                  const hitCounts = new Map();
                  hitCounts.set(t, 1);
                  const maxHitsFor = (cand) => (b.hasLightningII ? (cand.burnTicksLeft > 0 ? 3 : 2) : 1);
                  const isSlowed = (cand) => ((cand.fieldSlowTimer || 0) > 0 || (cand.shockwaveSlowTimer || 0) > 0 || (cand.frostTimer || 0) > 0);
                  const hop1 = [];
                  for (const c1 of targets) {
                    if (!c1 || c1.dead || c1.downed) continue;
                    if ((hitCounts.get(c1) || 0) >= maxHitsFor(c1)) continue;
                    if (Math.hypot(c1.x - t.x, c1.z - t.z) <= 2.0) {
                      const mult = (b.hasLightningII && isSlowed(c1)) ? 2.0 : 1.0;
                      this.damageTank(c1, hitDmg * 0.50 * mult, b.shooterTank, { isSharp: !!b.hasSharp });
                      hitCounts.set(c1, (hitCounts.get(c1) || 0) + 1);
                      hop1.push(c1);
                      if (!this.isSimulator) this.addParticles(c1.x, 0.5, c1.z, 6, '#38bdf8', 3.5, 0.10, 8, 1.0);
                    }
                  }
                  for (const src of hop1) {
                    for (const c2 of targets) {
                      if (!c2 || c2.dead || c2.downed || c2 === src) continue;
                      if ((hitCounts.get(c2) || 0) >= maxHitsFor(c2)) continue;
                      if (Math.hypot(c2.x - src.x, c2.z - src.z) <= 2.0) {
                        const mult = (b.hasLightningII && isSlowed(c2)) ? 2.0 : 1.0;
                        this.damageTank(c2, hitDmg * 0.25 * mult, b.shooterTank, { isSharp: !!b.hasSharp });
                        hitCounts.set(c2, (hitCounts.get(c2) || 0) + 1);
                        if (!this.isSimulator) this.addParticles(c2.x, 0.5, c2.z, 5, '#7dd3fc', 3.0, 0.08, 7, 1.0);
                      }
                    }
                  }
                }

                this.addParticles(b.x, 0.45, b.z, 5, b.color, 3.5, 0.09, 10, 0.9);
                if (b.kind === 'viper_missile' || b.kind === 'homing_missile') {
                  this.addParticles(b.x, 0.45, b.z, 10, '#ff6622', 4.2, 0.14, 9, 0.95);
                  this.addLightFlash(b.x, b.z, 1.0, 0.5, 0.2, 3.6);
                }

                // Phase: splits into 3 at -45°, 0°, +45° after piercing an enemy (100% dmg, inherits remaining pierce/bounce)
                if (b.hasPhase && b.pierce > 0) {
                  const remPierce = b.pierce - 1;
                  for (const angOff of [-Math.PI / 4, 0, Math.PI / 4]) {
                    const splitB = this.spawnBullet({
                      owner: b.owner,
                      kind: b.kind,
                      x: b.x,
                      y: b.y,
                      z: b.z,
                      angle: b.angle + angOff,
                      speed: b.speed / ((window.BTW && window.BTW.GameConfig && window.BTW.GameConfig.gameplay && window.BTW.GameConfig.gameplay.bulletSpeedScale) || 1.0) / ((b.shooterTank && b.shooterTank.bulletSpeedMult) || 1.0),
                      damage: b.damage,
                      color: '#33f0ff',
                      size: b.size * 0.9,
                      pierce: remPierce,
                      bounces: b.bounces,
                      bounceEnemies: b.bounceEnemies,
                      hasRicochetIII: b.hasRicochetIII,
                      pierceWalls: b.pierceWalls,
                      pierceSolidWalls: b.pierceSolidWalls,
                      hasPhase: false,
                      hasBurn: b.hasBurn,
                      hasBurnII: b.hasBurnII,
                      hasFreeze: b.hasFreeze,
                      hasFreezeII: b.hasFreezeII,
                      hasFrost: b.hasFrost,
                      hasLightning: b.hasLightning,
                      hasLightningII: b.hasLightningII,
                      hasShockwave: b.hasShockwave,
                      hasShockwaveII: b.hasShockwaveII,
                      hasTracking: b.hasTracking,
                      hasHeat: b.hasHeat,
                      hasExplosion: b.hasExplosion,
                      hasWeakpoints: b.hasWeakpoints,
                      isPhaseSplit: true,
                      shooterTank: b.shooterTank
                    });
                    if (splitB && splitB.hitSet) splitB.hitSet.add(t);
                  }
                  b.life = 0;
                } else if (b.pierce > 0) {
                  b.pierce--;
                } else if (b.bounceEnemies && b.bounces > 0) {
                  // Ricochet II: bounces off enemies while dealing dmg!
                  b.bounces--;
                  if (!b.hasBouncedOnce) {
                    b.hasBouncedOnce = true;
                    b.damage = Math.max(1, +(b.damage * 0.5).toFixed(2));
                  }
                  b.vx = -b.vx + (Math.random() - 0.5) * 2.0;
                  b.vz = -b.vz + (Math.random() - 0.5) * 2.0;
                  const spd = Math.hypot(b.vx, b.vz) || 1;
                  b.vx = (b.vx / spd) * b.speed;
                  b.vz = (b.vz / spd) * b.speed;
                  b.angle = Math.atan2(b.vz, b.vx);
                } else if (b.kind === 'boomerang') {
                  // Boomerang passes through enemies (tracked per-pass via b.hitSet)
                } else {
                  if (b.kind === 'teleporter_shot') {
                    this.spawnTeleporterGhost(b.x, b.z, b);
                  }
                  b.life = 0;
                }
              }
              break;
            }
          }
        }
      }

      // Track missed shots for Streak, Shockwave on landing, & spawn Burn II fire patches before purging dead bullets
      for (const b of this.bullets) {
        if (b.life <= 0) {
          if ((b.hasShockwave || b.hasShockwaveII) && !b.isPhaseSplit) {
            const alliesListSW = [this.player, ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : []), ...(this.allies || [])].filter(Boolean);
            const swTargets = this.isSimulator
              ? (this.simTanks || this.enemies).filter((t) => t && !t.dead && (!b.shooterTank || t.team !== b.shooterTank.team))
              : (b.owner === 'player'
                ? (this.isDuel ? alliesListSW.filter((t) => t !== this.player) : this.enemies)
                : alliesListSW);
            const lx = (b.kind === 'artillery_shell' || b.kind === 'calliope_rocket') && b.destX !== undefined ? b.destX : b.x;
            const lz = (b.kind === 'artillery_shell' || b.kind === 'calliope_rocket') && b.destZ !== undefined ? b.destZ : b.z;
            if (!this.shockwaveRings) this.shockwaveRings = [];
            this.shockwaveRings.push({
              x: lx,
              z: lz,
              radius: 0.35,
              maxRadius: 4.0,
              life: 0.30,
              maxLife: 0.30,
              color: b.hasShockwaveII ? '#67e8f9' : '#38bdf8',
              isII: !!b.hasShockwaveII
            });
            for (const swT of swTargets) {
              if (!swT || swT.dead || swT.downed || swT.isStationary) continue;
              const dx = swT.x - lx;
              const dz = swT.z - lz;
              const d = Math.hypot(dx, dz);
              if (d <= 4.0) {
                const nx = d > 1e-4 ? dx / d : Math.cos(b.angle || 0);
                const nz = d > 1e-4 ? dz / d : Math.sin(b.angle || 0);
                const falloff = Math.max(0.45, 1.0 - (d / 4.2) * 0.55);
                const kbSpeed = (b.hasShockwaveII ? 12.5 : 10.5) * falloff;
                swT.knockbackVx = nx * kbSpeed;
                swT.knockbackVz = nz * kbSpeed;
                swT.knockbackTimer = 0.16;
                if (b.hasShockwaveII) {
                  swT.shockwaveSlowTimer = 0.5;
                }
              }
            }
            if (!this.isSimulator) {
              this.addParticles(lx, 0.45, lz, 18, b.hasShockwaveII ? '#67e8f9' : '#38bdf8', 7.5, 0.18, 12, 0.95);
            }
          }
          if (b.hasBurnII && !b.isPhaseSplit) {
            this.spawnFireZone(b.x, b.z, b);
          }
          if (!b.hasHitAnyEnemy && !b.isPhaseSplit && b.shooterTank && b.shooterTank.effects && b.shooterTank.effects.has('Streak') && b.shooterTank.streakActive) {
            b.shooterTank.streakMisses = (b.shooterTank.streakMisses || 0) + 1;
            if (b.shooterTank.streakMisses >= 3) {
              b.shooterTank.streakActive = false;
              b.shooterTank.streakMisses = 0;
            }
          }
        }
      }

      this.bullets = this.bullets.filter((b) => b.life > 0);
      if (this.shockwaveRings && this.shockwaveRings.length > 0) {
        for (const r of this.shockwaveRings) {
          r.life -= dt;
          const prog = Math.max(0, Math.min(1, 1 - r.life / Math.max(0.001, r.maxLife)));
          r.radius = 0.35 + (r.maxRadius - 0.35) * (1 - Math.pow(1 - prog, 2));
        }
        this.shockwaveRings = this.shockwaveRings.filter((r) => r.life > 0);
      }
    }

    updateMines(dt) {
      for (const m of this.mines) {
        if (m.armTimer > 0) m.armTimer -= dt;
        m.blink += dt * 7.0;
        if (m.armTimer <= 0) {
          const alliesList = [this.player, ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : [])].filter(Boolean);
          const mineTeam = m.shooterTank ? m.shooterTank.team : m.team;
          const checkTargets = this.isSimulator
            ? (this.simTanks || this.enemies).filter((t) => t && !t.dead && (!mineTeam || t.team !== mineTeam))
            : (m.owner === 'player'
              ? (this.isDuel ? alliesList.filter((t) => t !== this.player) : this.enemies)
              : alliesList);
          for (const t of checkTargets) {
            if (!t || t.dead || t.downed) continue;
            if (m.shooterTank && t === m.shooterTank) continue;
            if (m.shooterId != null && t.id === m.shooterId) continue;
            if (Math.hypot(t.x - m.x, t.z - m.z) < 0.72 + (t.radius || 0.40)) {
              m.detonate = true;
              break;
            }
          }
        }
        if (m.detonate) {
          this.triggerExplosion(m.x, m.z, m.radius, m.damage, true, {
            shooterTank: m.shooterTank || null,
            shooterId: m.shooterId !== undefined ? m.shooterId : null,
            owner: m.owner || null
          });
        }
      }
      this.mines = this.mines.filter((m) => !m.detonate);
    }

    spawnFireZone(x, z, bullet) {
      if (!this.fireZones) this.fireZones = [];
      let col = Math.floor(x);
      let row = Math.floor(z);
      // If bullet ended inside a solid wall, step back slightly along its velocity to the adjacent open block
      if (col < 0 || col >= this.cols || row < 0 || row >= this.rows || this.isSolidForTank(this.getTile(col, row).type)) {
        const spd = Math.hypot(bullet.vx || 0, bullet.vz || 0);
        if (spd > 0.01) {
          const bx = x - (bullet.vx / spd) * 0.45;
          const bz = z - (bullet.vz / spd) * 0.45;
          const bc = Math.floor(bx);
          const br = Math.floor(bz);
          if (bc >= 0 && bc < this.cols && br >= 0 && br < this.rows && !this.isSolidForTank(this.getTile(bc, br).type)) {
            col = bc;
            row = br;
          }
        }
      }
      if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return;
      const team = bullet.shooterTank ? bullet.shooterTank.team : null;
      const existing = this.fireZones.find((f) => f.col === col && f.row === row && f.owner === bullet.owner && f.team === team);
      if (existing) {
        existing.life = 5.0;
        existing.maxLife = 5.0;
        existing.damage = Math.max(existing.damage, bullet.damage || 30);
        return;
      }
      this.fireZones.push({
        col,
        row,
        x: col + 0.5,
        z: row + 0.5,
        life: 5.0,
        maxLife: 5.0,
        tickTimer: 0.2,
        owner: bullet.owner,
        team,
        shooterTank: bullet.shooterTank || null,
        damage: bullet.damage || 30
      });
    }

    updateFireZones(dt) {
      if (!this.fireZones || this.fireZones.length === 0) return;
      for (const fz of this.fireZones) {
        fz.life -= dt;
        fz.tickTimer -= dt;
        if (!this.isSimulator && Math.random() < 0.35) {
          this.addParticles(fz.x + (Math.random() - 0.5) * 0.65, 0.14, fz.z + (Math.random() - 0.5) * 0.65, 1, Math.random() < 0.5 ? '#ff6611' : '#ffbb22', 1.6, 0.22, 4, 0.85);
        }
        if (fz.tickTimer <= 0) {
          fz.tickTimer += 0.5;
          const alliesList = [this.player, ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : [])].filter(Boolean);
          const targets = this.isSimulator
            ? (this.simTanks || this.enemies).filter((t) => t && !t.dead && (!fz.team || t.team !== fz.team))
            : (fz.owner === 'player'
              ? (this.isDuel ? alliesList.filter((t) => t !== this.player) : this.enemies)
              : alliesList);
          for (const t of targets) {
            if (!t || t.dead || t.downed) continue;
            if (fz.shooterTank && t === fz.shooterTank) continue;
            const onBlock = (Math.floor(t.x) === fz.col && Math.floor(t.z) === fz.row) || Math.hypot(t.x - fz.x, t.z - fz.z) < 0.72;
            if (onBlock && Math.random() < 0.5) {
              t.burnDmg = Math.max(0.5, +(fz.damage * 0.10).toFixed(2));
              t.burnTicksLeft = 5;
              t.burnTickTimer = 0.5;
              t.burnSource = fz.shooterTank || null;
            }
          }
        }
      }
      this.fireZones = this.fireZones.filter((fz) => fz.life > 0);
    }

    spawnPotionZone(x, z, bullet) {
      if (!this.potionZones) this.potionZones = [];
      const eff = (bullet && bullet.potionEffect) || 'burn';
      const colors = { burn: '#ff5522', freeze: '#38bdf8', slow: '#a855f7', weaken: '#eab308' };
      const labels = { burn: 'BURN ZONE', freeze: 'FREEZE ZONE', slow: '50% SLOW', weaken: '50% WEAKEN' };
      this.potionZones.push({
        x,
        z,
        radius: (bullet && bullet.splash) || 2.1,
        effect: eff,
        color: colors[eff] || '#8b5cf6',
        life: 3.0,
        maxLife: 3.0,
        tickTimer: 0.05,
        owner: bullet ? bullet.owner : 'player',
        team: bullet && bullet.shooterTank ? bullet.shooterTank.team : null,
        shooterTank: bullet ? bullet.shooterTank : null,
        damage: (bullet && bullet.damage) || 22
      });
      this.addTextPopup(x, z, labels[eff] || 'POTION!', colors[eff] || '#8b5cf6');
      if (!this.isSimulator) {
        this.addParticles(x, 0.35, z, 14, colors[eff] || '#8b5cf6', 4.5, 0.16, 7, 0.95);
      }
    }

    updatePotionZones(dt) {
      if (!this.potionZones || this.potionZones.length === 0) return;
      for (const pz of this.potionZones) {
        pz.life -= dt;
        pz.tickTimer -= dt;
        if (!this.isSimulator && Math.random() < 0.35) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.random() * (pz.radius * 0.85);
          this.addParticles(pz.x + Math.cos(ang) * r, 0.16, pz.z + Math.sin(ang) * r, 1, pz.color, 1.4, 0.16, 3, 0.9);
        }
        if (pz.tickTimer <= 0) {
          pz.tickTimer += 0.25;
          const alliesList = [this.player, ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : [])].filter(Boolean);
          const targets = this.isSimulator
            ? (this.simTanks || this.enemies).filter((t) => t && !t.dead && (!pz.team || t.team !== pz.team))
            : (pz.owner === 'player'
              ? (this.isDuel ? alliesList.filter((t) => t !== this.player) : this.enemies)
              : alliesList);
          for (const t of targets) {
            if (!t || t.dead || t.downed || t === pz.shooterTank) continue;
            if (Math.hypot(t.x - pz.x, t.z - pz.z) <= pz.radius + (t.radius || 0.35)) {
              if (pz.effect === 'burn') {
                t.burnDmg = Math.max(2, +(pz.damage * 0.35).toFixed(2));
                t.burnTicksLeft = 4;
                t.burnTickTimer = 0.25;
                t.burnSource = pz.shooterTank || null;
              } else if (pz.effect === 'freeze') {
                t.freezeTimer = Math.max(t.freezeTimer || 0, 0.45);
              } else if (pz.effect === 'slow') {
                t.potionSlowTimer = Math.max(t.potionSlowTimer || 0, 0.45);
              } else if (pz.effect === 'weaken') {
                t.potionWeakenTimer = Math.max(t.potionWeakenTimer || 0, 0.45);
              }
            }
          }
        }
      }
      this.potionZones = this.potionZones.filter((pz) => pz.life > 0);
    }

    resolveSensorHitAt(x, z, bullet, directTarget = null) {
      if (!this.sensorGhosts) this.sensorGhosts = [];
      const shotAt = bullet.shotAtTime || 0;
      const pool = this.isSimulator ? (this.simTanks || this.enemies) : (bullet.owner === 'player' ? this.enemies : [this.player]);
      const hitRadius = 0.72;
      for (const t of (pool || [])) {
        if (!t || t.dead || t.downed || t === bullet.shooterTank) continue;
        if (t === directTarget) {
          this.sensorGhosts.push({
            x: t.x,
            z: t.z,
            bodyAngle: t.bodyAngle || 0,
            turretAngle: t.turretAngle || 0,
            def: t.def || {},
            life: 1.4,
            maxLife: 1.4
          });
          continue;
        }
        const hist = Array.isArray(t.posHistory) ? t.posHistory : [];
        let matchedSnap = null;
        for (const snap of hist) {
          if (snap.t >= shotAt && Math.hypot(snap.x - x, snap.z - z) <= hitRadius + (t.radius || 0.37)) {
            matchedSnap = snap;
            break;
          }
        }
        if (matchedSnap) {
          this.damageTank(t, bullet.damage, bullet.shooterTank);
          this.sensorGhosts.push({
            x: matchedSnap.x,
            z: matchedSnap.z,
            bodyAngle: matchedSnap.bodyAngle,
            turretAngle: matchedSnap.turretAngle,
            def: t.def || {},
            life: 1.4,
            maxLife: 1.4
          });
          this.addTextPopup(matchedSnap.x, matchedSnap.z, 'SENSOR HIT!', '#2dd4bf');
        }
      }
    }

    updatePickups(dt) {
      const p = this.player;
      for (const pk of this.pickups) {
        pk.bob += dt * 3.5;
        if (!p || p.dead || p.downed) continue;
        if (pk.collected) continue;
        const dx = p.x - pk.x;
        const dz = p.z - pk.z;
        const d = Math.hypot(dx, dz);

        // Magnetic pull for coins and spawn tokens!
        if ((pk.type === 'coin' || pk.type === 'spawn_token') && d < 2.3) {
          pk.x += (dx / Math.max(0.1, d)) * 6.5 * dt;
          pk.z += (dz / Math.max(0.1, d)) * 6.5 * dt;
        }

        if (d < p.radius + 0.42) {
          const isGuest = this.isCoopGuest();
          if (isGuest && pk.id != null && this.collectedPickupIds.has(pk.id)) {
            pk.collected = true;
            continue;
          }
          pk.collected = true;
          if (isGuest) {
            if (pk.id != null) this.collectedPickupIds.add(pk.id);
            const pkt = {
              type: 'pickup_collect',
              pickupId: pk.id,
              collectorId: (this.game && this.game.net && this.game.net.myId) || 'guest'
            };
            if (typeof this.game.net.sendToHost === 'function') {
              this.game.net.sendToHost(pkt);
            } else if (typeof this.game.net.send === 'function') {
              this.game.net.send(pkt);
            }
          }

          if (pk.type === 'coin') {
            const coinVal = Number.isFinite(Number(pk.value)) ? Number(pk.value) : 10;
            this.coinsEarned += coinVal;
            this.game.addCoins(coinVal);
            window.BTW.Audio.coin();
            this.addTextPopup(pk.x, pk.z, `+${coinVal}`, '#ffcc33');
          } else if (pk.type === 'spawn_token') {
            this.spawnTokens = (this.spawnTokens || 0) + 1;
            p.spawnTokens = this.spawnTokens;
            if (window.BTW && window.BTW.Audio && typeof window.BTW.Audio.powerup === 'function') {
              window.BTW.Audio.powerup();
            }
            this.addParticles(pk.x, 0.45, pk.z, 8, '#ff9900', 3.6, 0.12, 10, 0.95);
            const tokenNotice = this.spawnTokens >= 5 ? ` (${this.spawnTokens}/5 - RETURN TO BASE!)` : ` (${this.spawnTokens}/5)`;
            this.addTextPopup(pk.x, pk.z, `+1 SPAWN TOKEN${tokenNotice}`, '#ffaa00');
          } else if (pk.type === 'medkit') {
            const hasRegenII = p.effects && p.effects.has('Regen II');
            const heal = Math.round(p.maxHp * 0.40) * (hasRegenII ? 2 : 1);
            p.hp = Math.min(p.maxHp, +(p.hp + heal).toFixed(4));
            if (hasRegenII) p.regenTicks = 10;
            window.BTW.Audio.powerup();
            this.addTextPopup(pk.x, pk.z, `+${heal} HP`, '#4cd964');
          } else if (pk.type === 'shield') {
            p.shieldTimer = 7.0;
            window.BTW.Audio.powerup();
            this.addTextPopup(pk.x, pk.z, 'SHIELD!', '#33f0ff');
          } else if (pk.type === 'mine_pack') {
            const maxMines = (window.BTW && window.BTW.Data && window.BTW.Data.SUPPLIES && window.BTW.Data.SUPPLIES.mine && window.BTW.Data.SUPPLIES.mine.max) || 99;
            this.game.saveData.supplies.mine = Math.min(maxMines, (this.game.saveData.supplies.mine || 0) + 2);
            this.game.save();
            window.BTW.Audio.powerup();
            this.addTextPopup(pk.x, pk.z, '+2 MINES', '#33f0ff');
          } else if (pk.type === 'key') {
            this.keysRemaining = Math.max(0, this.keysRemaining - 1);
            window.BTW.Audio.powerup();
            this.addTextPopup(pk.x, pk.z, this.keysRemaining === 0 ? 'GATES OPEN!' : 'KEY FOUND!', '#ffee55');
            if (this.keysRemaining === 0) {
              this.openAllGates();
            }
          }
        }
      }
      this.pickups = this.pickups.filter((pk) => !pk.collected);
    }

    collectPickupFromRemote(pickupId, collectorId) {
      if (pickupId == null) return false;
      const idx = this.pickups.findIndex((pk) => pk.id === pickupId && !pk.collected);
      if (idx === -1) return false;
      const pk = this.pickups[idx];
      pk.collected = true;
      this.pickups.splice(idx, 1);
      if (pk.type === 'key') {
        this.keysRemaining = Math.max(0, this.keysRemaining - 1);
        this.addTextPopup(pk.x, pk.z, this.keysRemaining === 0 ? 'GATES OPEN!' : 'KEY FOUND!', '#ffee55');
        if (this.keysRemaining === 0) {
          this.openAllGates();
        }
      }
      return true;
    }

    openAllGates() {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          if (this.grid[r][c].type === 'gate') {
            this.grid[r][c].type = 'empty';
            this.addParticles(c + 0.5, 0.5, r + 0.5, 10, '#ff3366', 4.0, 0.14, 6, 1.0);
          }
        }
      }
      this.computeBFS();
    }

    syncEnemiesFromHost(hostEnemies) {
      if (!hostEnemies) return;
      const currentIds = new Set();
      for (const he of hostEnemies) {
        currentIds.add(he.id);
        let e = this.enemies.find((en) => en.id === he.id);
        if (!e) {
          const fromAlly = this.allies ? this.allies.find((al) => al.id === he.id) : null;
          if (fromAlly) {
            this.allies = this.allies.filter((al) => al !== fromAlly);
            fromAlly.team = 'enemy';
            fromAlly.isAlly = false;
            fromAlly.isFriend = false;
            if (fromAlly.def) {
              fromAlly.def.turretColor = '#ba3c3c';
              fromAlly.def.trimColor = '#5c1b1b';
              fromAlly.def.hullColor = '#693232';
            }
            this.enemies.push(fromAlly);
            e = fromAlly;
          }
        }
        if (!e) {
          if (he.dead) continue;
          if (he.isDefense) {
            e = this.spawnStaticDefense(he.defenseType || 'pillbox', he.x, he.z, 'enemy', he.outpostId, he.id);
            if (e) {
              if (he.batteryName) e.batteryName = he.batteryName;
              if (he.sector) e.sector = he.sector;
            }
          } else {
            e = this.spawnEnemy(he.type || '1', he.x, he.z, 1.0, he.id);
          }
        }
        if (e) {
          e.targetX = he.x;
          e.targetZ = he.z;
          e.targetBodyAngle = he.bodyAngle;
          e.targetTurretAngle = he.turretAngle;
          if (e.bodyAngle === undefined) e.bodyAngle = he.bodyAngle;
          if (e.turretAngle === undefined) e.turretAngle = he.turretAngle;
          e.hp = he.hp;
          e.maxHp = he.maxHp;
          e.recoil = he.recoil;
          e.flash = he.flash;
          if (he.isDefense) {
            e.isDefense = true;
            if (he.defenseType) e.defenseType = he.defenseType;
            if (he.outpostId) e.outpostId = he.outpostId;
            if (he.role) e.role = he.role;
            if (he.weaponType) e.weaponType = he.weaponType;
          }
          if (he.bladeRaised !== undefined) {
            e.bladeRaised = !!he.bladeRaised;
          }
          if (he.isSieged !== undefined) {
            e.isSieged = !!he.isSieged;
          }
          if (he.siegeProgress !== undefined) {
            e.siegeProgress = he.siegeProgress;
          }
          if (he.dead && !e.dead) {
            e.dead = true;
            this.triggerExplosion(e.x, e.z, 1.3, 0, !!e.isBoss);
          }
        }
      }
      for (const e of this.enemies) {
        if (!e.isRemoteOpponent && !e.isOpponent && !currentIds.has(e.id) && !e.dead) {
          e.dead = true;
          this.triggerExplosion(e.x, e.z, 1.3, 0, !!e.isBoss);
        }
      }
      this.enemies = this.enemies.filter((e) => !e.dead);
    }

    syncAlliesFromHost(hostAllies) {
      if (!Array.isArray(hostAllies)) return;
      if (!this.allies) this.allies = [];
      const currentIds = new Set();
      for (const ha of hostAllies) {
        currentIds.add(ha.id);
        let a = this.allies.find((al) => al.id === ha.id);
        if (!a) {
          const fromEnemy = this.enemies ? this.enemies.find((en) => en.id === ha.id) : null;
          if (fromEnemy) {
            this.enemies = this.enemies.filter((en) => en !== fromEnemy);
            fromEnemy.team = 'player';
            fromEnemy.isAlly = true;
            fromEnemy.isFriend = true;
            if (fromEnemy.def) {
              fromEnemy.def.turretColor = '#2875b8';
              fromEnemy.def.trimColor = '#1a4e7a';
              fromEnemy.def.hullColor = '#35597d';
            }
            this.allies.push(fromEnemy);
            a = fromEnemy;
          }
        }
        if (!a) {
          if (ha.dead) continue;
          if (ha.isDefense) {
            a = this.spawnStaticDefense(ha.defenseType || 'pillbox', ha.x, ha.z, ha.team || 'player', ha.outpostId, ha.id);
            if (a) {
              if (ha.batteryName) a.batteryName = ha.batteryName;
              if (ha.sector) a.sector = ha.sector;
            }
          } else {
            a = this.spawnTerritoryUnit(ha.code || 'B_HEAVY', ha.x, ha.z, 'player', ha.id);
          }
        }
        if (a) {
          a.targetX = ha.x;
          a.targetZ = ha.z;
          a.targetBodyAngle = ha.bodyAngle;
          a.turretAngle = ha.turretAngle;
          if (a.x === undefined || Math.hypot(a.x - ha.x, a.z - ha.z) > 4.0) {
            a.x = ha.x;
            a.z = ha.z;
          }
          if (a.bodyAngle === undefined) a.bodyAngle = ha.bodyAngle;
          if (a.turretAngle === undefined) a.turretAngle = ha.turretAngle;
          a.hp = ha.hp;
          a.maxHp = ha.maxHp;
          a.speedBoostTimer = ha.speedBoostTimer || 0;
          a.netStuckTimer = ha.netStuckTimer || 0;
          if (ha.isDefense) {
            a.isDefense = true;
            if (ha.defenseType) a.defenseType = ha.defenseType;
            if (ha.outpostId) a.outpostId = ha.outpostId;
            if (ha.role) a.role = ha.role;
            if (ha.weaponType) a.weaponType = ha.weaponType;
          }
          if (ha.dead && !a.dead) {
            a.dead = true;
            this.triggerExplosion(a.x, a.z, 1.3, 0, false);
          }
        }
      }
      for (const a of this.allies) {
        if (!currentIds.has(a.id) && !a.dead) {
          a.dead = true;
          this.triggerExplosion(a.x, a.z, 1.3, 0, false);
        }
      }
      this.allies = this.allies.filter((a) => !a.dead);
    }

    syncPickupsFromHost(hostPickups) {
      if (!Array.isArray(hostPickups)) return;
      const existingById = new Map();
      for (const pk of this.pickups) {
        if (pk && pk.id != null) existingById.set(pk.id, pk);
      }
      const p = this.player;
      const nextPickups = [];
      let hostKeysCount = 0;

      for (const hpk of hostPickups) {
        if (!hpk) continue;
        if (hpk.id != null && this.collectedPickupIds.has(hpk.id)) continue;
        if (hpk.type === 'key') hostKeysCount++;

        const prev = hpk.id != null ? existingById.get(hpk.id) : null;
        let px = hpk.x;
        let pz = hpk.z;
        if (prev && hpk.type === 'coin' && p && !p.dead && !p.downed) {
          if (Math.hypot(p.x - prev.x, p.z - prev.z) < 2.3) {
            px = prev.x;
            pz = prev.z;
          }
        }

        const synced = {
          id: hpk.id,
          type: hpk.type,
          x: px,
          z: pz,
          bob: prev ? prev.bob : Math.random() * 6
        };
        if (hpk.type === 'coin') {
          synced.value = Number.isFinite(Number(hpk.value)) ? Number(hpk.value) : 10;
        } else if (hpk.value !== undefined) {
          synced.value = hpk.value;
        }
        nextPickups.push(synced);
      }

      this.pickups = nextPickups;

      if (this.keysRemaining > 0 && hostKeysCount < this.keysRemaining) {
        this.keysRemaining = hostKeysCount;
        if (this.keysRemaining === 0) {
          this.openAllGates();
        }
      }
    }

    getValidEnemySpawns() {
      const hasBfs = this.bfsDist && this.bfsDist.length === this.rows && this.player && !this.player.dead;
      const isValidEmpty = (wx, wz, checkReachable) => {
        const c = Math.floor(wx);
        const r = Math.floor(wz);
        if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
        const tile = this.grid[r] && this.grid[r][c];
        if (!tile || tile.type !== 'empty') return false;
        if (checkReachable && hasBfs && this.bfsDist[r][c] >= 999) return false;
        return true;
      };

      let candidates = [];
      if (this.mapDef && Array.isArray(this.mapDef.enemySpawns) && this.mapDef.enemySpawns.length > 0) {
        candidates = this.mapDef.enemySpawns.filter((pt) => Array.isArray(pt) && isValidEmpty(pt[0], pt[1], true));
        if (candidates.length === 0) {
          candidates = this.mapDef.enemySpawns.filter((pt) => Array.isArray(pt) && isValidEmpty(pt[0], pt[1], false));
        }
      }

      if (candidates.length === 0) {
        const midC = Math.floor(this.cols / 2);
        const midR = Math.floor(this.rows / 2);
        const perim = [
          [1.5, 1.5],
          [this.cols - 1.5, 1.5],
          [1.5, this.rows - 1.5],
          [this.cols - 1.5, this.rows - 1.5],
          [midC + 0.5, 1.5],
          [midC + 0.5, this.rows - 1.5],
          [1.5, midR + 0.5],
          [this.cols - 1.5, midR + 0.5]
        ];
        candidates = perim.filter((pt) => isValidEmpty(pt[0], pt[1], true));
        if (candidates.length === 0) {
          candidates = perim.filter((pt) => isValidEmpty(pt[0], pt[1], false));
        }
      }

      if (candidates.length === 0) {
        for (let r = 1; r < this.rows - 1; r++) {
          for (let c = 1; c < this.cols - 1; c++) {
            if (isValidEmpty(c + 0.5, r + 0.5, true)) {
              candidates.push([c + 0.5, r + 0.5]);
            }
          }
        }
      }

      if (candidates.length === 0) {
        for (let r = 0; r < this.rows; r++) {
          for (let c = 0; c < this.cols; c++) {
            if (isValidEmpty(c + 0.5, r + 0.5, false)) {
              candidates.push([c + 0.5, r + 0.5]);
            }
          }
        }
      }

      if (candidates.length === 0) {
        candidates = [[1.5, 1.5]];
      }

      const livingAllies = [
        this.player,
        ...(this.remotePlayers ? Array.from(this.remotePlayers.values()).filter((rp) => !rp.isRemoteOpponent && !rp.isOpponent) : [])
      ].filter((t) => t && !t.dead);
      if (livingAllies.length > 0) {
        const farPoints = candidates.filter((pt) =>
          livingAllies.every((ally) => Math.hypot(pt[0] - ally.x, pt[1] - ally.z) >= 2.5)
        );
        if (farPoints.length > 0) return farPoints;
      }
      return candidates;
    }

    spawnSurvivalWave() {
      const w = this.wave;
      const spawnPoints = this.getValidEnemySpawns();
      const count = Math.min(6, 2 + Math.floor(w * 0.85));
      const pool = w === 1 ? ['1', '2'] : w <= 3 ? ['1', '2', '3', '4'] : ['2', '3', '4', '5', '6', '8', '9'];
      const scaleMult = 1 + (w - 1) * 0.14;

      if (w % 5 === 0 && !this.trialEnemyCode) {
        // Boss every 5th wave! Spawn at the valid spawn point farthest from all alive players
        let bossSp = spawnPoints[0];
        const alivePlayers = [
          this.player,
          ...(this.remotePlayers ? Array.from(this.remotePlayers.values()).filter((rp) => rp && rp.isTeammate) : [])
        ].filter((pl) => pl && !pl.dead && !pl.downed);
        if (alivePlayers.length > 0) {
          let bestDist = -1;
          for (const sp of spawnPoints) {
            let minP = Infinity;
            for (const pl of alivePlayers) {
              const d = Math.hypot(sp[0] - pl.x, sp[1] - pl.z);
              if (d < minP) minP = d;
            }
            if (minP > bestDist) {
              bestDist = minP;
              bossSp = sp;
            }
          }
        }
        this.spawnEnemy(w % 10 === 0 ? 'Z' : 'W', bossSp[0], bossSp[1], 0.8 + w * 0.1);
      }

      for (let i = 0; i < count; i++) {
        const sp = spawnPoints[i % spawnPoints.length];
        const code = this.trialEnemyCode
          ? this.trialEnemyCode
          : ((this.fogOfWar && (i === 0 || i % 4 === 0)) ? 'Q' : pool[Math.floor(Math.random() * pool.length)]);
        this.spawnEnemy(code, sp[0], sp[1], scaleMult);
        this.addParticles(sp[0], 0.5, sp[1], 10, '#33f0ff', 3.5, 0.14, 5, 0.9);
      }

      // Drop a helpful crate near map center on the first clear empty tile
      const centerC = Math.floor(this.cols / 2);
      const centerR = Math.floor(this.rows / 2);
      const allTanks = [
        this.player,
        ...this.enemies,
        ...(this.remotePlayers ? Array.from(this.remotePlayers.values()) : [])
      ].filter((t) => t && !t.dead);
      let cratePlaced = false;
      const maxRing = Math.max(this.cols, this.rows);
      for (let rad = 0; rad <= maxRing && !cratePlaced; rad++) {
        for (let dr = -rad; dr <= rad && !cratePlaced; dr++) {
          for (let dc = -rad; dc <= rad && !cratePlaced; dc++) {
            if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue;
            const c = centerC + dc;
            const r = centerR + dr;
            if (c <= 0 || c >= this.cols - 1 || r <= 0 || r >= this.rows - 1) continue;
            if (this.getTile(c, r).type !== 'empty') continue;
            const wx = c + 0.5;
            const wz = r + 0.5;
            const blockedByTank = allTanks.some((t) => Math.hypot(t.x - wx, t.z - wz) < 0.95);
            const blockedByPickup = this.pickups.some((pk) => Math.hypot(pk.x - wx, pk.z - wz) < 0.75);
            if (!blockedByTank && !blockedByPickup) {
              this.grid[r][c] = { type: 'crate', hp: 35, maxHp: 35 };
              cratePlaced = true;
            }
          }
        }
      }

      // Auto-revive any downed ally for the new wave!
      if (this.isCoop) {
        if (this.player && this.player.downed) {
          this.player.downed = false;
          this.player.hp = Math.round(this.player.maxHp * 0.4);
          this.addTextPopup(this.player.x, this.player.z, 'AUTO-REVIVED!', '#4cd964');
        }
        if (this.remotePlayers) {
          for (const rp of this.remotePlayers.values()) {
            if (rp.downed && rp.isTeammate) {
              rp.downed = false;
              rp.hp = Math.round(rp.maxHp * 0.4);
              this.addTextPopup(rp.x, rp.z, 'ALLY REVIVED!', '#4cd964');
            }
          }
        }
      }

      if (w > 1) {
        const waveBonus = 30 + (w - 1) * 15;
        this.coinsEarned += waveBonus;
        if (this.game && typeof this.game.addCoins === 'function') {
          this.game.addCoins(waveBonus);
        }
        if (this.player) {
          this.addTextPopup(this.player.x, this.player.z - 0.8, `WAVE ${w - 1} CLEAR! +${waveBonus} COINS`, '#ffd700');
        }
      }
      if (this.player) {
        this.addTextPopup(this.player.x, this.player.z, `WAVE ${w}!`, '#ffcc33');
      }
      this.wave++;
      this.waveCooldown = 2.5;
    }
  }

  window.BTW.WorldSim = WorldSim;
})();
