// Block Tank Wars - Tanks, Enemies, Upgrades & 12 Campaign Labyrinth Missions
window.BTW = window.BTW || {};

(function () {
  // Fire rate scale: 1/10 = 0.37 shots/sec (so 5/10 = 1.85/s, 3/10 = 1.11/s)
  const TANKS = [
    {
      id: 'rookie',
      name: 'M1 Rookie',
      weaponLabel: 'Standard Cannon',
      weaponType: 'cannon',
      cost: 0,
      hullColor: '#528c44',
      trimColor: '#355e2c',
      turretColor: '#63a653',
      useCamo: false,
      baseHp: 120,
      baseDamage: 28,
      baseFireRate: 1.85, // 5/10 firing rate
      fireRateRating: 5,
      baseSpeed: 3.8,
      desc: 'Reliable starter voxel battle tank with balanced armor, 5/10 firing rate, and 90mm shells.'
    },
    {
      id: 'artillery',
      name: 'Artillery',
      weaponLabel: 'Single-Shot Howitzer',
      weaponType: 'artillery',
      cost: 120,
      hullColor: '#9c8a5e',
      trimColor: '#5c5033',
      turretColor: '#b39f6f',
      useCamo: true,
      baseHp: 120,
      baseDamage: 38,     // Slightly higher single-shot damage than M1 Rookie (28 -> 38)
      baseFireRate: 1.11, // 3/10 firing rate (slower reload than M1 Rookie's 5/10)
      fireRateRating: 3,
      baseSpeed: 3.7,
      desc: 'Mobile single-shot howitzer on a standard chassis. Slower 3/10 firing rate, but packs heavier shell damage.'
    },
    {
      id: 'tri_cannon',
      name: 'Tri-Cannon',
      weaponLabel: 'Triple Cannons',
      weaponType: 'triple_cannon',
      cost: 260,
      hullColor: '#3d6385',
      trimColor: '#243a4e',
      turretColor: '#4f7ea8',
      useCamo: true,
      baseHp: 130,
      baseDamage: 28,     // Same damage as one shot from M1 Rookie (28 per shot x 3 barrels!)
      baseFireRate: 1.11, // 3/10 firing rate
      fireRateRating: 3,
      baseSpeed: 3.75,
      bounces: 0,
      desc: 'Formidable assault tank equipped with 3 synchronized barrels. Fires 3 shells at once, matching the first tank\'s damage per shot.'
    },
    {
      id: 'dreadnought',
      name: 'Siege Cannon',
      weaponLabel: 'Heavy Siege Cannon',
      weaponType: 'siege_cannon',
      cost: 440,
      hullColor: '#4a423b',
      trimColor: '#2b2622',
      turretColor: '#635950',
      useCamo: true,
      baseHp: 150,
      baseDamage: 84,     // 300% damage of M1 Rookie (28 x 3 = 84 damage per shot!)
      baseFireRate: 1.48, // 4/10 firing rate (1.48 shots/sec)
      fireRateRating: 4,
      baseSpeed: 3.65,
      bounces: 0,         // No bounce
      desc: 'Heavy siege destroyer firing massive high-impact kinetic rounds. Deals 300% damage (84) per shot at 4/10 fire rate with direct impact detonation.'
    },
    {
      id: 'scatter_bastion',
      name: 'Shotgun',
      weaponLabel: 'Fixed Side Artillery',
      weaponType: 'side_artillery',
      hullStyle: '2x1',
      fixedHull: true,
      cost: 900,
      hullColor: '#8f5d38',
      trimColor: '#4f311b',
      turretColor: '#b07448',
      useCamo: true,
      baseHp: 180,
      baseDamage: 14,           // 50% of M1 Rookie (28) per small projectile
      baseFireRate: 1.11,       // 3/10 firing rate
      fireRateRating: 3,
      projectilesPerBarrel: 5,
      spread: 0.22,
      baseSpeed: 3.75,
      desc: '2x1 heavy hull with twin fixed-forward side artillery batteries. Fires 5 spread shrapnel rounds per side (50% dmg each) at 3/10 rate.'
    },
    {
      id: 'seeker_quad',
      name: 'Missile Launcher',
      weaponLabel: 'Quad Homing Missiles',
      weaponType: 'quad_homing',
      hullStyle: '2x1',
      cost: 1200,
      hullColor: '#364d8f',
      trimColor: '#1d2b54',
      turretColor: '#4c69ba',
      useCamo: true,
      baseHp: 190,
      baseDamage: 14,           // Balanced homing micro-missile damage (14 per missile)
      baseFireRate: 0.37,       // 1/10 firing rate (0.37 volleys/sec, ~2.7s cooldown)
      fireRateRating: 1,
      missileCount: 4,
      missileStagger: 0.12,
      baseSpeed: 3.8,
      desc: '2x1 missile cruiser armed with 4 staggered tracking missiles (2 per side) that curve onto nearby targets (14 dmg each) with a measured 1/10 reload cycle (0.37/s).'
    },
    {
      id: 'iron_vulcan',
      name: 'Gatling',
      weaponLabel: 'Dual Heavy Side MGs',
      weaponType: 'side_heavy_mg',
      hullStyle: '2x1',
      fixedHull: true,
      cost: 1550,
      hullColor: '#5c6670',
      trimColor: '#2e343b',
      turretColor: '#7a8694',
      useCamo: false,
      baseHp: 210,
      baseDamage: 2.8,          // 10% of M1 Rookie (28) per heavy bullet
      baseFireRate: 3.70,       // 10/10 firing rate
      fireRateRating: 10,
      baseSpeed: 3.6,
      desc: 'Armored 2x1 gunship mounting twin fixed-forward large side machine guns. Sustains 10/10 automatic fire at 10% damage per heavy round.'
    },
    {
      id: 'titan_detonator',
      name: 'Detonator',
      weaponLabel: 'Detonator Siege Cannon',
      weaponType: 'detonator_cannon',
      hullStyle: 'heavy_cannon',
      cost: 1950,
      hullColor: '#2d3038',
      trimColor: '#9e2a2b',
      turretColor: '#454a57',
      useCamo: false,
      baseHp: 240,
      baseDamage: 130,          // Center max proximity-scaled AoE damage
      baseFireRate: 2.59,       // 7/10 firing rate (gated until active shot explodes)
      fireRateRating: 7,
      projectileSpeed: 5.8,     // ~2x slower than standard ~11.8 shell
      splashRadius: 2.4,
      baseSpeed: 3.45,
      desc: 'Massive siege juggernaut firing a slow command-detonated charge (7/10 gated rate). Press fire again in flight to detonate for proximity-scaled AoE.'
    },
    {
      id: 'bulldozer',
      name: 'Bulldozer',
      weaponLabel: 'Plow Blade (Toggle UP/DOWN)',
      weaponType: 'bulldozer_blade',
      hullStyle: 'bulldozer',
      cost: 2100,
      hullColor: '#e09819',
      trimColor: '#2b2111',
      turretColor: '#f7ad28',
      useCamo: false,
      baseHp: 260,
      baseDamage: 20,           // 20 damage per ramming hit with knockback
      baseFireRate: 2.0,        // Mode toggle rate
      fireRateRating: 6,
      baseSpeed: 3.8,           // Normal tank base speed (200% up = 7.6, 90% down = 3.42)
      desc: 'Heavy industrial demolition tank equipped with an articulated front hydraulic plow. Left-click raises the blade to sprint at 200% speed (7.6); left-click again drops it to 90% speed (3.42) to smash obstacles, deal 20 damage per ramming hit with knockback, and gain a 50% front bullet reflection chance.'
    },
    {
      id: 'calliope',
      name: 'T34 Calliope',
      weaponLabel: '20-Tube Rocket Artillery',
      weaponType: 'calliope_artillery',
      hullStyle: 'calliope',
      cost: 2350,
      hullColor: '#4f5e3d',
      trimColor: '#2b3621',
      turretColor: '#65784e',
      useCamo: true,
      baseHp: 195,
      baseDamage: 3.6,          // Balanced artillery saturation rocket damage (3.6 dmg x 20 rockets)
      baseFireRate: 0.22,       // 1/10 firing rate (~5x slower, 0.22 volleys/sec, ~4.5s reload)
      fireRateRating: 1,
      shotCount: 20,            // 20 shots total per artillery barrage
      stagger: 0.038,           // Rapid ripple launch across 20 overhead rocket tubes
      spread: 0.85,             // Artillery saturation spread radius
      baseSpeed: 3.75,
      desc: 'T34 Sherman mounted with a 20-tube overhead Calliope rocket rack. Unleashes an arcing artillery barrage of 20 saturation rockets (3.6 dmg each) at a disciplined 1/10 reload cycle (0.22/s).'
    },
    {
      id: 'trapper',
      name: 'Net Trapper',
      weaponLabel: 'Pneumatic Net Launcher',
      weaponType: 'net_gun',
      hullStyle: 'trapper',
      cost: 2600,
      hullColor: '#24524b',
      trimColor: '#132d29',
      turretColor: '#35756b',
      useCamo: true,
      baseHp: 180,
      baseDamage: 1.4,          // Exactly 5% of M1 Rookie (28) per net
      baseFireRate: 0.37,       // 1/10 firing rate (0.37 shots/sec)
      fireRateRating: 1,
      netLength: 1.0,           // 1 tile long net
      stuckDuration: 0.5,       // Immobilized for 0.5 seconds
      baseSpeed: 3.8,
      desc: 'Specialized tactical platform firing a 1-tile long weighted capture net at 1/10 rate (5% dmg, 1.4 dmg). Snaring any part of a tank freezes it for 0.5s and cuts its firing rate in half.'
    },
    {
      id: 'tiger',
      name: 'Tiger I',
      weaponLabel: '8.8 cm KwK 36 Cannon',
      weaponType: 'cannon',
      hullStyle: 'tiger',
      cost: 0,
      hullColor: '#847854',
      trimColor: '#4f4831',
      turretColor: '#96885e',
      useCamo: true,
      baseHp: 140,
      baseDamage: 30,
      baseFireRate: 1.85,       // 5/10 firing rate
      fireRateRating: 5,
      baseSpeed: 3.75,
      desc: 'Panzer VI Tiger I CAD model import. Reliable heavy basic battle tank with reinforced vertical glacis armor, interlocking road wheels, commander cupola, and high-velocity 8.8 cm KwK 36 cannon with double-baffle muzzle brake.'
    },
    {
      id: 't34_85',
      name: 'T-34-85',
      weaponLabel: '85mm ZiS-S-53 Cannon',
      weaponType: 'cannon',
      hullStyle: 't34',
      cost: 0,
      hullColor: '#3d5c36',
      trimColor: '#253d20',
      turretColor: '#476b3f',
      useCamo: true,
      baseHp: 125,
      baseDamage: 32,
      baseFireRate: 1.85,       // 5/10 firing rate
      fireRateRating: 5,
      baseSpeed: 4.1,           // Fast medium battle tank
      desc: 'Soviet T-34-85 medium battle tank CAD import. Features steep 60° sloped armor, Christie suspension with 5 large road wheels, external fuel drums, and high-velocity 85mm ZiS-S-53 cannon.'
    },
    {
      id: 'siege_tank',
      name: 'Heavy Siege Tank',
      weaponLabel: 'Twin 90mm Smoothbore Cannons',
      weaponType: 'cannon',
      hullStyle: 'siege_tank',
      cost: 0,
      hullColor: '#4a5568',
      trimColor: '#3182ce',
      turretColor: '#5a677d',
      useCamo: false,
      baseHp: 160,
      baseDamage: 42,
      baseFireRate: 1.5,        // 4/10 firing rate
      fireRateRating: 4,
      baseSpeed: 3.4,           // Heavy armored battle tank
      desc: 'Heavy Siege Tank with dual-mode artillery. Features mobile mode with twin 90mm assault cannons (4/10 rate), and deployed Siege Mode (Right-Click/X) firing arcing heavy artillery shells at 300% damage (126 dmg) with a large splash damage radius at 3/10 shooting speed.'
    },
    // ==========================================
    // AI TANKS (Unlocked for Purchase at 500 Kills)
    // ==========================================
    {
      id: 'ai_patrol',
      name: 'Patrol Tank',
      weaponLabel: 'Light Patrol Cannon',
      weaponType: 'cannon',
      cost: 150,
      unlockKills: 500,
      unlockEnemyCodes: ['1'],
      hullColor: '#4c75c4',
      trimColor: '#2c487d',
      turretColor: '#668ee0',
      useCamo: false,
      baseHp: 95,
      baseDamage: 24,
      baseFireRate: 2.0,
      fireRateRating: 5,
      baseSpeed: 4.1,
      specialUpgrade: { id: 'patrol_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Patrol Tank. Fast light reconnaissance chassis unlocked for purchase after destroying 500 Patrol Tanks and their variants.'
    },
    {
      id: 'ai_raider',
      name: 'Autocannon Raider',
      weaponLabel: 'Rapid Autocannon',
      weaponType: 'autocannon',
      cost: 280,
      unlockKills: 500,
      unlockEnemyCodes: ['2'],
      hullColor: '#d46a2c',
      trimColor: '#823b12',
      turretColor: '#eb8244',
      useCamo: false,
      baseHp: 105,
      baseDamage: 11,
      baseFireRate: 2.75,
      fireRateRating: 7,
      baseSpeed: 3.75,
      specialUpgrade: { id: 'raider_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Autocannon Raider. High-cadence suppressive fire unlocked for purchase after destroying 500 Autocannon Raiders and their variants.'
    },
    {
      id: 'ai_ricochet',
      name: 'Ricochet Striker',
      weaponLabel: 'Bouncing Plasma Cannon',
      weaponType: 'plasma',
      bounces: 1,
      cost: 420,
      unlockKills: 500,
      unlockEnemyCodes: ['3'],
      hullColor: '#8842b8',
      trimColor: '#4f2170',
      turretColor: '#a359d6',
      useCamo: false,
      baseHp: 115,
      baseDamage: 26,
      baseFireRate: 1.48,
      fireRateRating: 4,
      baseSpeed: 3.65,
      specialUpgrade: { id: 'ricochet_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Ricochet Striker. Fires wall-bouncing plasma bolts; unlocked for purchase after destroying 500 Ricochet Strikers and their variants.'
    },
    {
      id: 'ai_bruiser',
      name: 'Heavy Bruiser',
      weaponLabel: 'Twin Heavy Cannons',
      weaponType: 'heavy_dual',
      cost: 650,
      unlockKills: 500,
      unlockEnemyCodes: ['4'],
      hullColor: '#a82c2c',
      trimColor: '#5e1414',
      turretColor: '#c73e3e',
      useCamo: true,
      baseHp: 175,
      baseDamage: 24,
      baseFireRate: 1.25,
      fireRateRating: 3,
      baseSpeed: 3.1,
      specialUpgrade: { id: 'bruiser_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Heavy Bruiser. Twin-barreled armored brawler unlocked for purchase after destroying 500 Heavy Bruisers and their variants.'
    },
    {
      id: 'ai_missile',
      name: 'Missile Carrier',
      weaponLabel: 'AI Rocket Pod',
      weaponType: 'rocket',
      cost: 780,
      unlockKills: 500,
      unlockEnemyCodes: ['5'],
      hullColor: '#5e7339',
      trimColor: '#36451e',
      turretColor: '#768f49',
      useCamo: true,
      baseHp: 135,
      baseDamage: 34,
      baseFireRate: 1.11,
      fireRateRating: 3,
      baseSpeed: 3.35,
      specialUpgrade: { id: 'missile_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Missile Carrier. Fires explosive rockets unlocked for purchase after destroying 500 Missile Carriers and their variants.'
    },
    {
      id: 'ai_laser',
      name: 'Laser Sentinel',
      weaponLabel: 'Precision Laser Beam',
      weaponType: 'laser',
      cost: 920,
      unlockKills: 500,
      unlockEnemyCodes: ['6'],
      hullColor: '#2d8aa6',
      trimColor: '#195063',
      turretColor: '#3eb0d1',
      useCamo: false,
      baseHp: 120,
      baseDamage: 32,
      baseFireRate: 1.0,
      fireRateRating: 3,
      baseSpeed: 3.45,
      specialUpgrade: { id: 'laser_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Laser Sentinel. Fires instant high-precision beams; unlocked for purchase after destroying 500 Laser Sentinels and their variants.'
    },
    {
      id: 'ai_commando',
      name: 'Elite Commando',
      weaponLabel: 'Twin Ricochet Cannons',
      weaponType: 'heavy_dual',
      bounces: 1,
      cost: 1350,
      unlockKills: 500,
      unlockEnemyCodes: ['8'],
      hullColor: '#363b47',
      trimColor: '#b83232',
      turretColor: '#4c5466',
      useCamo: true,
      baseHp: 200,
      baseDamage: 28,
      baseFireRate: 1.6,
      fireRateRating: 4,
      baseSpeed: 3.85,
      specialUpgrade: { id: 'commando_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Elite Commando. Spec-ops twin-cannon hunter unlocked for purchase after destroying 500 Elite Commandos and their variants.'
    },
    {
      id: 'ai_sniper',
      name: 'Sniper Tank',
      weaponLabel: '3s Lock-On Rail Sniper',
      weaponType: 'sniper_rifle',
      cost: 1400,
      unlockKills: 500,
      unlockEnemyCodes: ['9'],
      hullColor: '#1e3a2f',
      trimColor: '#10b981',
      turretColor: '#34d399',
      useCamo: true,
      baseHp: 135,
      baseDamage: 60,
      baseFireRate: 1.75,
      fireRateRating: 3,
      baseSpeed: 3.45,
      specialUpgrade: { id: 'sniper_open_lock', name: 'Exposed Lock-On', reqKills: 25, desc: '15-shot rapid lock-on volley (2.5/s) also activates while out of cover.' },
      desc: 'Captured AI Sniper Tank. Hold fire 3s to lock on (cannot target enemies in cover) and fire a hyper-fast shot. In cover, fires 2.5/sec for 15 guaranteed shots (max 2 target switches before relocking, 60 base dmg). Unlocked at 500 Sniper kills.'
    },
    {
      id: 'ai_octo',
      name: 'Octo-Turret',
      weaponLabel: '8-Way Radial Cannon',
      weaponType: 'octo_cannon',
      cost: 1200,
      unlockKills: 500,
      unlockEnemyCodes: ['10'],
      hullColor: '#0f766e',
      trimColor: '#2dd4bf',
      turretColor: '#14b8a6',
      useCamo: false,
      baseHp: 165,
      baseDamage: 20,
      baseFireRate: 1.35,
      fireRateRating: 4,
      baseSpeed: 3.15,
      specialUpgrade: { id: 'octo_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Octo-Turret. Features an 8-barrel radial turret that fires in all 8 directions with every shot. Unlocked at 500 Octo-Turret kills.'
    },
    {
      id: 'ai_bomber',
      name: 'Nitro Bomber',
      weaponLabel: 'Volatile Impact Charge',
      weaponType: 'kamikaze_bomb',
      cost: 750,
      unlockKills: 500,
      unlockEnemyCodes: ['11'],
      hullColor: '#dc2626',
      trimColor: '#fbbf24',
      turretColor: '#ea580c',
      useCamo: false,
      baseHp: 20,
      baseDamage: 40,
      baseFireRate: 1.0,
      fireRateRating: 3,
      baseSpeed: 6.4,
      splashRadius: 2.2,
      specialUpgrade: { id: 'bomber_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Nitro Bomber. Ultra-fast 20 HP explosive rusher that sprints at targets and detonates on arrival for 40 damage. Unlocked at 500 Nitro Bomber kills.'
    },
    {
      id: 'ai_shielder',
      name: 'Aegis Shielder',
      weaponLabel: '3-Wide Energy Barrier + Pulse',
      weaponType: 'shield_projector',
      cost: 1150,
      unlockKills: 500,
      unlockEnemyCodes: ['12'],
      hullColor: '#1d4ed8',
      trimColor: '#60a5fa',
      turretColor: '#3b82f6',
      useCamo: false,
      baseHp: 170,
      baseDamage: 18,
      baseFireRate: 1.3,
      fireRateRating: 4,
      baseSpeed: 2.85,
      specialUpgrade: { id: 'shielder_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Aegis Shielder. Projects a 3-wide front energy shield (3 hits: blue to red) that allies can shoot through. Unlocked at 500 Aegis Shielder kills.'
    },
    {
      id: 'ai_flamer',
      name: 'Pyro Flamethrower',
      weaponLabel: '60° Continuous Flamethrower',
      weaponType: 'flamethrower',
      cost: 950,
      unlockKills: 500,
      unlockEnemyCodes: ['13'],
      hullColor: '#b45309',
      trimColor: '#f59e0b',
      turretColor: '#ea580c',
      useCamo: false,
      baseHp: 145,
      baseDamage: 24,
      baseFireRate: 8.0,
      fireRateRating: 9,
      baseSpeed: 3.6,
      specialUpgrade: { id: 'flamer_special', name: 'Special Upgrade (TBD)', reqKills: 25, desc: 'Unique tank special upgrade coming soon.' },
      desc: 'Captured AI Pyro Flamethrower. Shoots a continuous stream of fire 3 blocks ahead in a 60° cone, dealing damage and inflicting Burn. Unlocked at 500 Pyro Flamethrower kills.'
    },
    // ==========================================
    // CAMPAIGN BOSS UNLOCK TANKS (Every 5 Worlds)
    // ==========================================
    {
      id: 'campaign_w5',
      name: 'Potion Tank',
      weaponLabel: 'Alchemical AoE Launcher',
      weaponType: 'potion_cannon',
      cost: 0,
      unlockWorld: 5,
      unlockCampaignLevel: 30,
      hullColor: '#6d28d9',
      trimColor: '#34d399',
      turretColor: '#8b5cf6',
      useCamo: false,
      baseHp: 155,
      baseDamage: 22,
      baseFireRate: 1.35,
      fireRateRating: 4,
      baseSpeed: 3.85,
      splashRadius: 2.1,
      desc: 'Uses Mana (15/sec, max 100). Passively fires the strongest potion available: Burn (40), Freeze (30), 50% Slow (20), or 50% Weaken (10).'
    },
    {
      id: 'campaign_w10',
      name: 'Medic Tank',
      weaponLabel: 'Nanite Repair Cannon',
      weaponType: 'heal_cannon',
      role: 'support_heal',
      healAmount: 35,
      cost: 0,
      unlockWorld: 10,
      unlockCampaignLevel: 60,
      hullColor: '#f8fafc',
      trimColor: '#059669',
      turretColor: '#10b981',
      useCamo: false,
      baseHp: 165,
      baseDamage: 0,
      baseFireRate: 1.4,
      fireRateRating: 4,
      baseSpeed: 3.8,
      desc: 'AI Field Medic chassis firing Nanite Repair Orbs that restore +35 HP to allied tanks.'
    },
    {
      id: 'campaign_w15',
      name: 'Boomerang',
      weaponLabel: 'Returning Boomerang Launcher',
      weaponType: 'boomerang',
      cost: 0,
      unlockWorld: 15,
      unlockCampaignLevel: 90,
      hullColor: '#b45309',
      trimColor: '#fbbf24',
      turretColor: '#d97706',
      useCamo: false,
      baseHp: 175,
      baseDamage: 34,
      baseFireRate: 1.45,
      fireRateRating: 4,
      baseSpeed: 4.0,
      desc: 'Fires spinning boomerang blades 8 blocks ahead that curve back to the tank, or immediately return on wall hit.'
    },
    {
      id: 'campaign_w20',
      name: 'Jouster',
      weaponLabel: 'Kinetic Lance Dash',
      weaponType: 'jouster_dash',
      fixedHull: true,
      cost: 0,
      unlockWorld: 20,
      unlockCampaignLevel: 120,
      hullColor: '#991b1b',
      trimColor: '#e5e7eb',
      turretColor: '#dc2626',
      useCamo: false,
      baseHp: 245,
      baseDamage: 95,
      baseFireRate: 0.74,
      fireRateRating: 2,
      baseSpeed: 3.9,
      desc: 'No projectile. Dashes up to 5 blocks toward your aim at slow fire rate, crushing enemies in path while taking 10% of remaining HP as recoil.'
    },
    {
      id: 'campaign_w25',
      name: 'Sensor',
      weaponLabel: 'Temporal Trace Cannon',
      weaponType: 'sensor_cannon',
      cost: 0,
      unlockWorld: 25,
      unlockCampaignLevel: 150,
      hullColor: '#0f766e',
      trimColor: '#2dd4bf',
      turretColor: '#14b8a6',
      useCamo: false,
      baseHp: 185,
      baseDamage: 42,
      baseFireRate: 1.35,
      fireRateRating: 4,
      baseSpeed: 3.9,
      desc: 'Hits any enemy wherever it passed between firing and impact, projecting a translucent afterimage where the target was struck.'
    },
    {
      id: 'campaign_w30',
      name: 'Archer',
      weaponLabel: 'Longbow Kinetic Rail',
      weaponType: 'archer_bow',
      cost: 0,
      unlockWorld: 30,
      unlockCampaignLevel: 180,
      hullColor: '#3f6212',
      trimColor: '#bef264',
      turretColor: '#65a30d',
      useCamo: true,
      baseHp: 165,
      baseDamage: 26,
      baseFireRate: 1.4,
      fireRateRating: 4,
      baseSpeed: 4.1,
      desc: 'Long-range precision hunter whose arrows gain bonus damage the farther they travel.'
    },
    {
      id: 'campaign_w35',
      name: 'Splitter',
      weaponLabel: 'Manual Cluster Detonator',
      weaponType: 'splitter_cannon',
      cost: 0,
      unlockWorld: 35,
      unlockCampaignLevel: 210,
      hullColor: '#1e293b',
      trimColor: '#f97316',
      turretColor: '#475569',
      useCamo: false,
      baseHp: 255,
      baseDamage: 85,
      baseFireRate: 1.48,
      fireRateRating: 4,
      baseSpeed: 3.65,
      projectileSpeed: 6.4,
      desc: 'Fires a command-detonated cluster shell. Press fire again to split into 10 shrapnel rounds dealing 20% damage each.'
    },
    {
      id: 'ninja',
      name: 'Ninja',
      weaponLabel: 'Shadow Shuriken Cannon',
      weaponType: 'cannon',
      invisOnKillDuration: 3.0,
      cost: 1650,
      hullColor: '#171717',
      trimColor: '#ef4444',
      turretColor: '#262626',
      useCamo: false,
      baseHp: 150,
      baseDamage: 38,
      baseFireRate: 2.1,
      fireRateRating: 6,
      baseSpeed: 4.45,
      desc: 'Stealth assassin tank. After every kill, becomes invisible to enemies for 3 seconds.'
    },
    {
      id: 'teleporter',
      name: 'Teleporter',
      weaponLabel: 'Phase Blink Cannon',
      weaponType: 'teleporter_cannon',
      maxTeleportDist: 25,
      cost: 1450,
      hullColor: '#1e293b',
      trimColor: '#38bdf8',
      turretColor: '#0f172a',
      useCamo: false,
      baseHp: 145,
      baseDamage: 40,
      baseFireRate: 1.4,
      fireRateRating: 5,
      baseSpeed: 3.95,
      desc: 'Fires a normal round that continues as a translucent ghost projectile when hitting an enemy (max 25 blocks). Click again to teleport to it.'
    },
    {
      id: 'burst_striker',
      name: 'Burst Striker',
      weaponLabel: '3-Round Pulse Cannon',
      weaponType: 'burst_cannon',
      burstCount: 3,
      burstInterval: 0.065,
      cost: 1550,
      hullColor: '#312e81',
      trimColor: '#f59e0b',
      turretColor: '#1e1b4b',
      useCamo: false,
      baseHp: 150,
      baseDamage: 18,
      baseFireRate: 2.0,
      fireRateRating: 6,
      baseSpeed: 4.1,
      desc: 'Fires rapid 3-shot bursts in quick succession, then pauses ~0.5s before the next burst.'
    },
    // ==========================================
    // PREMIUM TANKS (Unlocked via 5 Fragments)
    // ==========================================
    {
      id: 'phantom_recon',
      name: 'Phantom Recon',
      isPremium: true,
      weaponLabel: 'Hyper-Velocity Railgun',
      weaponType: 'cannon',
      cost: 0,
      hullColor: '#242a36',
      trimColor: '#00f0ff',
      turretColor: '#171c26',
      useCamo: false,
      baseHp: 135,
      baseDamage: 54,
      baseFireRate: 1.48, // 4/10 firing rate
      fireRateRating: 4,
      baseSpeed: 4.35,
      projectileSpeed: 16.0,
      desc: 'Apex stealth scout forged with carbon composite plating and high-voltage railgun accelerators. Exceptional top speed and armor-piercing kinetic shells.'
    },
    {
      id: 'crimson_vanguard',
      name: 'Crimson Vanguard',
      isPremium: true,
      weaponLabel: 'Twin Rapid Autocannons',
      weaponType: 'twin_cannon',
      cost: 0,
      hullColor: '#8a1c26',
      trimColor: '#ffd700',
      turretColor: '#b02332',
      useCamo: true,
      baseHp: 165,
      baseDamage: 24,
      baseFireRate: 2.59, // 7/10 firing rate
      fireRateRating: 7,
      baseSpeed: 3.85,
      desc: 'Frontline heavy assault tank clad in royal crimson armor and gilded trim. Unleashes devastating high-cadence volleys from dual synchronized autocannons.'
    },
    {
      id: 'obsidian_colossus',
      name: 'Obsidian Colossus',
      isPremium: true,
      weaponLabel: 'Thermal Siege Mortar',
      weaponType: 'detonator_cannon',
      hullStyle: 'heavy_cannon',
      cost: 0,
      hullColor: '#1a1c22',
      trimColor: '#ff5522',
      turretColor: '#252933',
      useCamo: false,
      baseHp: 240,
      baseDamage: 96,
      baseFireRate: 0.95, // 2.5/10 firing rate
      fireRateRating: 3,
      baseSpeed: 3.25,
      splashRadius: 3.0,
      projectileSpeed: 6.2,
      desc: 'Monolithic super-heavy juggernaut forged from volcanic obsidian plating. Fires devastating high-yield thermal mortar shells with immense concussive splash.'
    },
    {
      id: 'apex_predator',
      name: 'Apex Predator',
      isPremium: true,
      weaponLabel: 'Micro-Missile Swarm',
      weaponType: 'quad_homing',
      hullStyle: '2x1',
      cost: 0,
      hullColor: '#233d2e',
      trimColor: '#64dd17',
      turretColor: '#172b20',
      useCamo: true,
      baseHp: 155,
      baseDamage: 16,     // Balanced micro-missile damage (16 dmg x 4 missiles = 64 dmg)
      baseFireRate: 0.37, // 1/10 firing rate (~5x slower, 0.37 volleys/sec, ~2.7s cooldown)
      fireRateRating: 1,
      baseSpeed: 4.05,
      missileCount: 4,
      missileStagger: 0.08,
      desc: 'Advanced hunter-killer tank featuring an articulated 2x1 all-terrain chassis and automated target-seeking micro-missile battery. Launches a 4-missile homing salvo (16 dmg each) with a disciplined 1/10 reload cycle (0.37/s).'
    },
    {
      id: 'tempest_striker',
      name: 'Tempest Striker',
      isPremium: true,
      weaponLabel: 'Triple Plasma Cannons',
      weaponType: 'triple_cannon',
      cost: 0,
      hullColor: '#182b4d',
      trimColor: '#d500f9',
      turretColor: '#223c6b',
      useCamo: true,
      baseHp: 180,
      baseDamage: 34,
      baseFireRate: 1.48, // 4/10 firing rate
      fireRateRating: 4,
      baseSpeed: 3.9,
      bounces: 2,
      desc: 'Overcharged prototype chassis channeling a contained plasma singularity. Discharges three synchronized ricocheting plasma orbs that bounce off bunker walls.'
    }
  ];

  const SPECIALIZED_PARTS = {
    // ---------------- GUN SUBSYSTEM ----------------
    gun_standard: {
      id: 'gun_standard',
      subsystem: 'gun',
      name: 'Standard Service Cannon',
      desc: 'Factory-standard rifled combat cannon. Balanced recoil, velocity, and damage.',
      orderCost: 0,
      isDefault: true,
      archetypeLabel: 'BALANCED CANNON',
      stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { damageAdd: 0, rofAdd: 0 }, summary: 'Factory baseline calibration' },
        { tier: 1, label: 'Mk II', cost: 60, bonuses: { damageAdd: 0.14, rofAdd: 0.08 }, summary: '+14% DMG, +8% ROF' },
        { tier: 2, label: 'Mk III', cost: 130, bonuses: { damageAdd: 0.28, rofAdd: 0.16 }, summary: '+28% DMG, +16% ROF' },
        { tier: 3, label: 'Mk IV', cost: 240, bonuses: { damageAdd: 0.42, rofAdd: 0.26 }, summary: '+42% DMG, +26% ROF' }
      ]
    },
    gun_vulcan: {
      id: 'gun_vulcan',
      subsystem: 'gun',
      name: 'Vulcan Rotary Autocannon',
      desc: 'Rapid-firing rotary autocannon delivering blistering suppression fire.',
      orderCost: 110,
      isDefault: false,
      archetypeLabel: 'HIGH CADENCE • RAPID FIRE',
      stats: { damageMult: 0.75, fireRateMult: 1.65, bulletSpeedMult: 1.15 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { rofAdd: 0 }, summary: 'High cadence rotary baseline' },
        { tier: 1, label: 'Mk II', cost: 80, bonuses: { rofAdd: 0.15 }, summary: '+15% ROF (Increased Cycling)' },
        { tier: 2, label: 'Mk III', cost: 160, bonuses: { rofAdd: 0.32, bulletSpeedAdd: 0.10 }, summary: '+32% ROF, +10% Shell Velocity' },
        { tier: 3, label: 'Mk IV', cost: 310, bonuses: { rofAdd: 0.52, bulletSpeedAdd: 0.18, damageAdd: 0.08 }, summary: '+52% ROF, +18% Shell Velocity, +8% DMG' }
      ]
    },
    gun_howitzer: {
      id: 'gun_howitzer',
      subsystem: 'gun',
      name: 'Howitzer Heavy Siege Gun',
      desc: 'High-caliber heavy siege ordnance delivering punishing explosive alpha damage.',
      orderCost: 135,
      isDefault: false,
      archetypeLabel: 'HIGH ALPHA • SIEGE BLAST',
      stats: { damageMult: 1.55, fireRateMult: 0.68, splashAdd: 0.6 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { damageAdd: 0 }, summary: 'Heavy siege ordnance baseline' },
        { tier: 1, label: 'Mk II', cost: 90, bonuses: { damageAdd: 0.14, splashAdd: 0.3 }, summary: '+14% DMG, +0.3 Blast Radius' },
        { tier: 2, label: 'Mk III', cost: 180, bonuses: { damageAdd: 0.30, splashAdd: 0.6 }, summary: '+30% DMG, +0.6 Blast Radius' },
        { tier: 3, label: 'Mk IV', cost: 340, bonuses: { damageAdd: 0.50, splashAdd: 1.0 }, summary: '+50% DMG, +1.0 Blast Radius' }
      ]
    },
    gun_stalker: {
      id: 'gun_stalker',
      subsystem: 'gun',
      name: 'Stalker Precision Long-Bore',
      desc: 'Stepped high-velocity sniper barrel with extreme accuracy and long range.',
      orderCost: 150,
      isDefault: false,
      archetypeLabel: 'HIGH VELOCITY • SNIPER',
      stats: { damageMult: 1.28, fireRateMult: 0.85, bulletSpeedMult: 1.45 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { damageAdd: 0 }, summary: 'Precision long-bore baseline' },
        { tier: 1, label: 'Mk II', cost: 95, bonuses: { damageAdd: 0.12, bulletSpeedAdd: 0.15 }, summary: '+12% DMG, +15% Shell Velocity' },
        { tier: 2, label: 'Mk III', cost: 190, bonuses: { damageAdd: 0.26, bulletSpeedAdd: 0.30 }, summary: '+26% DMG, +30% Shell Velocity' },
        { tier: 3, label: 'Mk IV', cost: 360, bonuses: { damageAdd: 0.42, bulletSpeedAdd: 0.50, pierceAdd: 1 }, summary: '+42% DMG, +50% Shell Velocity, +1 Pierce' }
      ]
    },

    // ---------------- TURRET SUBSYSTEM ----------------
    turret_standard: {
      id: 'turret_standard',
      subsystem: 'turret',
      name: 'Standard Cast Turret & Hull',
      desc: 'Factory-cast armored plating. Balanced weight, defense, and mobility.',
      orderCost: 0,
      isDefault: true,
      archetypeLabel: 'BALANCED ARMOR',
      stats: { hpMult: 1.0, speedMult: 1.0 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { hpAdd: 0 }, summary: 'Cast armor baseline' },
        { tier: 1, label: 'Mk II', cost: 60, bonuses: { hpAdd: 0.18 }, summary: '+18% Armor HP' },
        { tier: 2, label: 'Mk III', cost: 130, bonuses: { hpAdd: 0.36 }, summary: '+36% Armor HP' },
        { tier: 3, label: 'Mk IV', cost: 240, bonuses: { hpAdd: 0.54 }, summary: '+54% Armor HP' }
      ]
    },
    turret_titan: {
      id: 'turret_titan',
      subsystem: 'turret',
      name: 'Titan Chobham Heavy Plating',
      desc: 'Dense multi-layered ceramic composite armor designed for heavy combat.',
      orderCost: 125,
      isDefault: false,
      archetypeLabel: 'MASSIVE HP • FORTIFIED PLATES',
      stats: { hpMult: 1.50, speedMult: 0.88, ramDmgMult: 1.35 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { hpAdd: 0 }, summary: 'Heavy fortified composite baseline' },
        { tier: 1, label: 'Mk II', cost: 85, bonuses: { hpAdd: 0.16, ramDmgAdd: 0.10 }, summary: '+16% Armor HP, +10% Ram Force' },
        { tier: 2, label: 'Mk III', cost: 170, bonuses: { hpAdd: 0.35, ramDmgAdd: 0.20 }, summary: '+35% Armor HP, +20% Ram Force' },
        { tier: 3, label: 'Mk IV', cost: 320, bonuses: { hpAdd: 0.58, ramDmgAdd: 0.35 }, summary: '+58% Armor HP, +35% Ram Force' }
      ]
    },
    turret_recon: {
      id: 'turret_recon',
      subsystem: 'turret',
      name: 'Recon Light Alloy Mantlet',
      desc: 'Ultra-lightweight aluminum-magnesium turret assembly for agile maneuvering.',
      orderCost: 115,
      isDefault: false,
      archetypeLabel: 'LIGHTWEIGHT • FAST TURRET',
      stats: { hpMult: 0.90, speedMult: 1.15, turretTurnMult: 1.45 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { speedAdd: 0 }, summary: 'Lightweight agility baseline' },
        { tier: 1, label: 'Mk II', cost: 80, bonuses: { speedAdd: 0.08, turretTurnAdd: 0.20 }, summary: '+8% Movement Speed, +20% Turret Speed' },
        { tier: 2, label: 'Mk III', cost: 160, bonuses: { speedAdd: 0.18, turretTurnAdd: 0.40 }, summary: '+18% Movement Speed, +40% Turret Speed' },
        { tier: 3, label: 'Mk IV', cost: 300, bonuses: { speedAdd: 0.28, turretTurnAdd: 0.60, hpAdd: 0.10 }, summary: '+28% Movement Speed, +60% Turret Speed, +10% HP' }
      ]
    },
    turret_aegis: {
      id: 'turret_aegis',
      subsystem: 'turret',
      name: 'Aegis Kinetic Barrier Generator',
      desc: 'Electromagnetic deflector shield generator providing a protective forcefield on deployment.',
      orderCost: 165,
      isDefault: false,
      archetypeLabel: 'ENERGY SHIELD • KINETIC BARRIER',
      stats: { hpMult: 1.10, speedMult: 1.0, shieldSecBonus: 2.5 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { shieldAdd: 0 }, summary: '+2.5s Energy Shield on spawn' },
        { tier: 1, label: 'Mk II', cost: 105, bonuses: { shieldAdd: 1.0, hpAdd: 0.12 }, summary: '+1.0s Energy Shield (+3.5s total), +12% HP' },
        { tier: 2, label: 'Mk III', cost: 210, bonuses: { shieldAdd: 2.0, hpAdd: 0.25 }, summary: '+2.0s Energy Shield (+4.5s total), +25% HP' },
        { tier: 3, label: 'Mk IV', cost: 380, bonuses: { shieldAdd: 3.5, hpAdd: 0.40 }, summary: '+3.5s Energy Shield (+6.0s total), +40% HP' }
      ]
    },

    // ---------------- ENGINE SUBSYSTEM ----------------
    engine_standard: {
      id: 'engine_standard',
      subsystem: 'engine',
      name: 'Standard V8 Diesel',
      desc: 'Heavy-duty industrial diesel powertrain. Stable, durable, and reliable.',
      orderCost: 0,
      isDefault: true,
      archetypeLabel: 'BALANCED POWERTRAIN',
      stats: { speedMult: 1.0, hpMult: 1.0 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { speedAdd: 0 }, summary: 'Industrial V8 baseline' },
        { tier: 1, label: 'Mk II', cost: 60, bonuses: { speedAdd: 0.10 }, summary: '+10% Battlefield Speed' },
        { tier: 2, label: 'Mk III', cost: 130, bonuses: { speedAdd: 0.20 }, summary: '+20% Battlefield Speed' },
        { tier: 3, label: 'Mk IV', cost: 240, bonuses: { speedAdd: 0.30 }, summary: '+30% Battlefield Speed' }
      ]
    },
    engine_turbo: {
      id: 'engine_turbo',
      subsystem: 'engine',
      name: 'Twin-Turbo High-Boost Charger',
      desc: 'High-output turbocharged racing engine for rapid flanking and aggressive repositioning.',
      orderCost: 120,
      isDefault: false,
      archetypeLabel: 'HIGH SPEED • TURBO BOOST',
      stats: { speedMult: 1.32, hpMult: 0.94 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { speedAdd: 0 }, summary: 'Twin-turbo high boost baseline' },
        { tier: 1, label: 'Mk II', cost: 80, bonuses: { speedAdd: 0.12 }, summary: '+12% Speed (Extra Boost)' },
        { tier: 2, label: 'Mk III', cost: 160, bonuses: { speedAdd: 0.25 }, summary: '+25% Speed (Intercooled Boost)' },
        { tier: 3, label: 'Mk IV', cost: 300, bonuses: { speedAdd: 0.42 }, summary: '+42% Speed (Nitrous Overdrive)' }
      ]
    },
    engine_electric: {
      id: 'engine_electric',
      subsystem: 'engine',
      name: 'High-Torque Dual Electric Drive',
      desc: 'Direct-drive electric hub motors providing instant zero-delay pivot turns.',
      orderCost: 145,
      isDefault: false,
      archetypeLabel: 'INSTANT TORQUE • FAST TURN',
      stats: { speedMult: 1.18, turnRateMult: 1.55 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { speedAdd: 0 }, summary: 'Electric torque baseline' },
        { tier: 1, label: 'Mk II', cost: 90, bonuses: { speedAdd: 0.10, turnRateAdd: 0.20 }, summary: '+10% Speed, +20% Pivot Turn Speed' },
        { tier: 2, label: 'Mk III', cost: 180, bonuses: { speedAdd: 0.22, turnRateAdd: 0.40 }, summary: '+22% Speed, +40% Pivot Turn Speed' },
        { tier: 3, label: 'Mk IV', cost: 330, bonuses: { speedAdd: 0.36, turnRateAdd: 0.65 }, summary: '+36% Speed, +65% Pivot Turn Speed' }
      ]
    },
    engine_armored: {
      id: 'engine_armored',
      subsystem: 'engine',
      name: 'Reinforced Armored Powertrain',
      desc: 'Reinforced engine block with structural hull bracing protecting vital systems.',
      orderCost: 130,
      isDefault: false,
      archetypeLabel: 'ARMORED ENGINE • DURABILITY',
      stats: { speedMult: 1.10, hpMult: 1.15 },
      internalTiers: [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { hpAdd: 0 }, summary: 'Armored powertrain baseline' },
        { tier: 1, label: 'Mk II', cost: 85, bonuses: { hpAdd: 0.10, speedAdd: 0.08 }, summary: '+10% Armor HP, +8% Speed' },
        { tier: 2, label: 'Mk III', cost: 170, bonuses: { hpAdd: 0.22, speedAdd: 0.16 }, summary: '+22% Armor HP, +16% Speed' },
        { tier: 3, label: 'Mk IV', cost: 310, bonuses: { hpAdd: 0.36, speedAdd: 0.26 }, summary: '+36% Armor HP, +26% Speed' }
      ]
    }
  };

  // Tank-Specific Upgrade Catalogs (M1 Rookie keeps the baseline 12 SPECIALIZED_PARTS above)
  const M1_DEFAULT_PART_IDS = [
    'turret_standard', 'turret_titan', 'turret_recon', 'turret_aegis',
    'gun_standard', 'gun_vulcan', 'gun_howitzer', 'gun_stalker',
    'engine_standard', 'engine_turbo', 'engine_electric', 'engine_armored'
  ];

  const TANK_CUSTOM_PARTS_CONFIG = {
    artillery: {
      prefix: 'art',
      turrets: [
        { key: 'standard', name: 'SPG Open-Back Casemate', desc: 'Standard self-propelled artillery gun shield and recoil cradle.', label: 'BALANCED CASEMATE', stats: { hpMult: 1.0, speedMult: 1.0 }, tiers: [0, 60, 130, 240] },
        { key: 'bunker', name: 'Bunker-Buster Reinforced Casemate', desc: 'Thickened sloped frontal armor built to survive counter-battery fire.', label: 'HEAVY ARMOR • FORTIFIED', stats: { hpMult: 1.48, speedMult: 0.88, ramDmgMult: 1.25 }, cost: 130 },
        { key: 'spotter', name: 'Spotter Rangefinder Cupola', desc: 'Lightweight alloy housing with rapid elevation and traverse optics.', label: 'LIGHTWEIGHT • FAST TRAVERSE', stats: { hpMult: 0.92, speedMult: 1.16, turretTurnMult: 1.45 }, cost: 115 },
        { key: 'shield', name: 'Battery Deflector Dome', desc: 'Electromagnetic counter-battery barrier protecting stationary firing positions.', label: 'ENERGY SHIELD • BATTERY', stats: { hpMult: 1.12, speedMult: 1.0, shieldSecBonus: 2.8 }, cost: 165 }
      ],
      guns: [
        { key: 'standard', name: '155mm Field Howitzer', desc: 'Factory-issue heavy artillery barrel with reliable blast radius.', label: 'BALANCED HOWITZER', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'rapid', name: 'Autoloader Quick-Fire Mortar', desc: 'Spring-assisted breech loader cycling shells rapidly at reduced charge.', label: 'RAPID SALVO • HIGH ROF', stats: { damageMult: 0.78, fireRateMult: 1.58, bulletSpeedMult: 1.15 }, cost: 120 },
        { key: 'earthshaker', name: '240mm Siege Earthshaker', desc: 'Colossal siege mortar delivering devastating shockwave splash.', label: 'MASSIVE BLAST • SIEGE', stats: { damageMult: 1.60, fireRateMult: 0.65, splashAdd: 0.85 }, cost: 145 },
        { key: 'longtom', name: 'Long-Tom Precision Rifled Tube', desc: 'Extended hyper-velocity artillery tube for pinpoint long-range strikes.', label: 'HIGH VELOCITY • SNIPER', stats: { damageMult: 1.32, fireRateMult: 0.84, bulletSpeedMult: 1.45 }, cost: 155 }
      ],
      engines: [
        { key: 'standard', name: 'Industrial Artillery Drive', desc: 'Standard heavy diesel tractor transmission.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'scoot', name: 'Shoot-and-Scoot Turbo Drive', desc: 'High-boost drivetrain built for rapid relocation after firing.', label: 'HIGH SPEED • REDEPLOY', stats: { speedMult: 1.35, hpMult: 0.94 }, cost: 125 },
        { key: 'stabilizer', name: 'Hydraulic Pivot & Anchor Drive', desc: 'Dual-motor track actuation for crisp zero-delay hull aiming.', label: 'INSTANT TORQUE • PIVOT', stats: { speedMult: 1.18, turnRateMult: 1.55 }, cost: 140 },
        { key: 'siege', name: 'Heavy Siege Undercarriage', desc: 'Reinforced torsion-bar chassis bracing under heavy recoil.', label: 'ARMORED CHASSIS • HP', stats: { speedMult: 1.08, hpMult: 1.18 }, cost: 135 }
      ]
    },
    tri_cannon: {
      prefix: 'tri',
      turrets: [
        { key: 'standard', name: 'Tri-Bore Balanced Turret', desc: 'Wide trunnion mount supporting three parallel 90mm cannons.', label: 'BALANCED TRI-MOUNT', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'bastion', name: 'Bastion Triple-Mantlet Armor', desc: 'Heavy composite shield block across the triple barrel breech.', label: 'HEAVY ARMOR • BASTION', stats: { hpMult: 1.52, speedMult: 0.87, ramDmgMult: 1.30 }, cost: 135 },
        { key: 'gyro', name: 'Gyro-Stabilized Light Housing', desc: 'Precision-milled alloy turret for sweeping multi-target tracking.', label: 'FAST TRAVERSE • GYRO', stats: { hpMult: 0.90, speedMult: 1.15, turretTurnMult: 1.50 }, cost: 120 },
        { key: 'aegis', name: 'Tri-Arc Kinetic Barrier', desc: 'Triple-emitter shield array projecting a protective forcefield.', label: 'ENERGY SHIELD • ARC', stats: { hpMult: 1.10, speedMult: 1.0, shieldSecBonus: 2.6 }, cost: 170 }
      ],
      guns: [
        { key: 'standard', name: 'Synchronized 90mm Trio', desc: 'Standard triple-barrel salvo cannon array.', label: 'BALANCED SALVO', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'cyclic', name: 'Alternating Cyclic Tri-Loader', desc: 'Staggered breech timing for relentless rapid-fire volleys.', label: 'RAPID VOLLEY • CYCLIC', stats: { damageMult: 0.76, fireRateMult: 1.62, bulletSpeedMult: 1.12 }, cost: 125 },
        { key: 'salvo', name: 'Triple Heavy Flak Barrels', desc: 'Shortened wide-bore barrels firing explosive flak bursts.', label: 'HEAVY FLAK • SPLASH', stats: { damageMult: 1.50, fireRateMult: 0.70, splashAdd: 0.65 }, cost: 145 },
        { key: 'rail', name: 'Hyper-Velocity Parallel Bores', desc: 'Elongated rifled barrels tightening spread and shell speed.', label: 'HIGH VELOCITY • TIGHT', stats: { damageMult: 1.30, fireRateMult: 0.86, bulletSpeedMult: 1.45 }, cost: 155 }
      ],
      engines: [
        { key: 'standard', name: 'Tri-Cannon Standard V8', desc: 'Reliable factory powertrain for balanced front-line brawling.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'overdrive', name: 'Twin-Supercharged Brawl Drive', desc: 'Aggressive high-output supercharger for close-range rushes.', label: 'HIGH SPEED • RUSH', stats: { speedMult: 1.32, hpMult: 0.94 }, cost: 125 },
        { key: 'servo', name: 'Dual Servo Track Drive', desc: 'High-torque electric hubs for rapid flanking pivots.', label: 'INSTANT TORQUE • PIVOT', stats: { speedMult: 1.18, turnRateMult: 1.55 }, cost: 145 },
        { key: 'armored', name: 'Reinforced Brawler Hull', desc: 'Heavy structural bracing for sustained multi-barrel trades.', label: 'ARMORED ENGINE • HP', stats: { speedMult: 1.10, hpMult: 1.16 }, cost: 135 }
      ]
    },
    dreadnought: {
      prefix: 'dread',
      turrets: [
        { key: 'standard', name: 'Siege Breaker Cast Citadel', desc: 'Heavy siege turret built for punishing single-shot ordnance.', label: 'BALANCED CITADEL', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'juggernaut', name: 'Juggernaut Composite Plate', desc: 'Ultra-dense Chobham slabs built to shrug off heavy fire.', label: 'MASSIVE HP • JUGGERNAUT', stats: { hpMult: 1.55, speedMult: 0.86, ramDmgMult: 1.40 }, cost: 140 },
        { key: 'command', name: 'Tactical Alloy Turret', desc: 'Lightened command turret improving mobility and traverse.', label: 'LIGHTWEIGHT • AGILE', stats: { hpMult: 0.92, speedMult: 1.16, turretTurnMult: 1.45 }, cost: 125 },
        { key: 'aegis', name: 'Dreadnought Fortress Shield', desc: 'Heavy capacitor shield generator for frontline breakthrough.', label: 'ENERGY SHIELD • FORTRESS', stats: { hpMult: 1.14, speedMult: 1.0, shieldSecBonus: 3.0 }, cost: 175 }
      ],
      guns: [
        { key: 'standard', name: '150mm Siege Breaker Cannon', desc: 'High-caliber main gun delivering heavy armor-piercing rounds.', label: 'BALANCED SIEGE', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'autoloader', name: 'Pneumatic Rapid Breacher', desc: 'High-pressure autoloader boosting cycle rate.', label: 'FAST CYCLE • BREACH', stats: { damageMult: 0.80, fireRateMult: 1.55, bulletSpeedMult: 1.15 }, cost: 130 },
        { key: 'breacher', name: '300mm Demolition Cannon', desc: 'Monstrous demolition barrel with devastating explosive blast.', label: 'EXTREME ALPHA • BLAST', stats: { damageMult: 1.62, fireRateMult: 0.66, splashAdd: 0.80 }, cost: 155 },
        { key: 'hyper', name: 'Long-Barrel Sabot Projector', desc: 'High-velocity armor-piercing barrel for cross-map snipes.', label: 'HYPER VELOCITY • AP', stats: { damageMult: 1.32, fireRateMult: 0.85, bulletSpeedMult: 1.50 }, cost: 160 }
      ],
      engines: [
        { key: 'standard', name: 'Dreadnought V12 Diesel', desc: 'High-displacement industrial diesel powertrain.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'turbine', name: 'Gas Turbine Assault Pack', desc: 'Jet-turbine propulsion pushing heavy armor forward fast.', label: 'TURBINE BOOST • SPEED', stats: { speedMult: 1.34, hpMult: 0.94 }, cost: 135 },
        { key: 'torque', name: 'High-Torque Track Motors', desc: 'Electric drive motors delivering instant heavy-hull rotation.', label: 'INSTANT TORQUE • TURN', stats: { speedMult: 1.18, turnRateMult: 1.55 }, cost: 150 },
        { key: 'fortress', name: 'Armored Bulkhead Engine', desc: 'Armored engine bay with reinforced side sponsons.', label: 'ARMORED ENGINE • HP', stats: { speedMult: 1.10, hpMult: 1.18 }, cost: 140 }
      ]
    },
    twin_viper: {
      prefix: 'viper',
      turrets: [
        { key: 'standard', name: 'Viper Dual-Pod Turret', desc: 'Standard twin-pod missile & nose MG mounting frame.', label: 'BALANCED VIPER', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'reactive', name: 'ERA Reactive Pod Armor', desc: 'Explosive reactive tiles reinforcing the twin missile pods.', label: 'FORTIFIED • REACTIVE', stats: { hpMult: 1.45, speedMult: 0.90, ramDmgMult: 1.30 }, cost: 125 },
        { key: 'stealth', name: 'Carbon-Alloy Recon Pods', desc: 'Featherweight composite housing for blistering speed.', label: 'ULTRA-LIGHT • AGILE', stats: { hpMult: 0.90, speedMult: 1.18, turretTurnMult: 1.50 }, cost: 115 },
        { key: 'deflector', name: 'Viper Kinetic Deflector', desc: 'Compact barrier emitter shielding fast skirmishers.', label: 'ENERGY SHIELD • SKIRMISH', stats: { hpMult: 1.10, speedMult: 1.02, shieldSecBonus: 2.5 }, cost: 160 }
      ],
      guns: [
        { key: 'standard', name: 'Twin Nose MGs + Dual Pods', desc: 'Factory dual rapid machine guns paired with side missiles.', label: 'BALANCED HYBRID', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'chain', name: 'Rotary Gatling Nose Guns', desc: 'Overclocked twin rotary nose cannons for suppression.', label: 'BLISTERING ROF • GATLING', stats: { damageMult: 0.76, fireRateMult: 1.65, bulletSpeedMult: 1.18 }, cost: 120 },
        { key: 'hellfire', name: 'Heavy Warhead Missile Pods', desc: 'Upgraded high-explosive side warheads with wide blast.', label: 'HEAVY WARHEAD • SPLASH', stats: { damageMult: 1.50, fireRateMult: 0.70, splashAdd: 0.70 }, cost: 140 },
        { key: 'sabot', name: 'HVAP Needle Nose Cannons', desc: 'High-velocity armor-piercing rounds and boost rockets.', label: 'HIGH VELOCITY • AP', stats: { damageMult: 1.28, fireRateMult: 0.88, bulletSpeedMult: 1.48 }, cost: 150 }
      ],
      engines: [
        { key: 'standard', name: 'Viper Skirmish Powertrain', desc: 'Lightweight twin-bank diesel drive.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'sprint', name: 'Twin-Turbo Interceptor Pack', desc: 'High-boost interceptors for unmatched flanking velocity.', label: 'INTERCEPTOR • MAX SPEED', stats: { speedMult: 1.36, hpMult: 0.94 }, cost: 125 },
        { key: 'vector', name: 'Vector-Drive Electric Hubs', desc: 'Instant-response steering motors for tight cornering.', label: 'VECTOR TORQUE • TURN', stats: { speedMult: 1.20, turnRateMult: 1.60 }, cost: 145 },
        { key: 'plated', name: 'Plated Interceptor Block', desc: 'Armored engine casing protecting high-speed components.', label: 'ARMORED DRIVE • HP', stats: { speedMult: 1.12, hpMult: 1.15 }, cost: 130 }
      ]
    },
    scatter_bastion: {
      prefix: 'bastion',
      turrets: [
        { key: 'standard', name: 'Bastion Twin-Sponson Hull', desc: 'Heavy dual side-artillery casemate chassis.', label: 'BALANCED BASTION', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'citadel', name: 'Citadel Layered Side Armor', desc: 'Thickened composite plating across both artillery sponsons.', label: 'MASSIVE HP • CITADEL', stats: { hpMult: 1.52, speedMult: 0.88, ramDmgMult: 1.35 }, cost: 135 },
        { key: 'flank', name: 'Lightweight Assault Sponsons', desc: 'Trimmed alloy sponsons boosting battlefield mobility.', label: 'LIGHTWEIGHT • MOBILE', stats: { hpMult: 0.92, speedMult: 1.16, turretTurnMult: 1.45 }, cost: 120 },
        { key: 'barrier', name: 'Bastion Kinetic Bulwark', desc: 'Full-hull kinetic barrier projector on deployment.', label: 'ENERGY SHIELD • BULWARK', stats: { hpMult: 1.12, speedMult: 1.0, shieldSecBonus: 2.8 }, cost: 170 }
      ],
      guns: [
        { key: 'standard', name: 'Twin Side-Mounted Scatter Guns', desc: 'Dual spread-fire artillery cannons.', label: 'BALANCED SCATTER', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'barrage', name: 'Rapid-Reload Scatter Cannons', desc: 'High-cadence dual loaders flooding corridors.', label: 'RAPID BARRAGE • ROF', stats: { damageMult: 0.78, fireRateMult: 1.60, bulletSpeedMult: 1.15 }, cost: 125 },
        { key: 'shrapnel', name: 'Heavy Shrapnel Cannisters', desc: 'Oversized shrapnel shells with punishing blast radius.', label: 'HEAVY SHRAPNEL • BLAST', stats: { damageMult: 1.55, fireRateMult: 0.68, splashAdd: 0.75 }, cost: 145 },
        { key: 'flechette', name: 'Long-Range Flechette Barrels', desc: 'High-velocity flechette tubes extending effective range.', label: 'HIGH VELOCITY • RANGE', stats: { damageMult: 1.30, fireRateMult: 0.86, bulletSpeedMult: 1.45 }, cost: 155 }
      ],
      engines: [
        { key: 'standard', name: 'Bastion Dual-Track Diesel', desc: 'Balanced twin-track powertrain.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'ramjet', name: 'Turbo-Charged Assault Drive', desc: 'High-boost chargers driving heavy side cannons forward.', label: 'HIGH SPEED • ASSAULT', stats: { speedMult: 1.32, hpMult: 0.94 }, cost: 125 },
        { key: 'pivot', name: 'Zero-Delay Pivot Motors', desc: 'Dual electric drive hubs for snap hull aiming.', label: 'INSTANT TORQUE • AIM', stats: { speedMult: 1.18, turnRateMult: 1.58 }, cost: 145 },
        { key: 'bulwark', name: 'Bulwark Armored Undercarriage', desc: 'Reinforced engine and track skirts for frontline soaking.', label: 'ARMORED DRIVE • HP', stats: { speedMult: 1.10, hpMult: 1.16 }, cost: 135 }
      ]
    },
    seeker_quad: {
      prefix: 'seeker',
      turrets: [
        { key: 'standard', name: 'Seeker Quad-Launcher Deck', desc: 'Standard 4-tube homing missile rack and tracker dome.', label: 'BALANCED SEEKER', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'armored', name: 'Armored Missile Casemate', desc: 'Blast-resistant plating around the quad missile tubes.', label: 'HEAVY ARMOR • RACK', stats: { hpMult: 1.48, speedMult: 0.89, ramDmgMult: 1.25 }, cost: 130 },
        { key: 'radar', name: 'Active-Array Tracker Dome', desc: 'Lightened radar housing boosting speed and target lock.', label: 'LIGHTWEIGHT • RADAR', stats: { hpMult: 0.92, speedMult: 1.16, turretTurnMult: 1.50 }, cost: 120 },
        { key: 'ecm', name: 'ECM Kinetic Deflector', desc: 'Electronic countermeasure shield projecting protective energy.', label: 'ENERGY SHIELD • ECM', stats: { hpMult: 1.10, speedMult: 1.02, shieldSecBonus: 2.6 }, cost: 165 }
      ],
      guns: [
        { key: 'standard', name: 'Quad Homing Missile Pods', desc: '4-tube guided homing missile system.', label: 'BALANCED HOMING', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'swarm', name: 'Micro-Swarm Rapid Tubes', desc: 'High-cadence light micro-missiles for relentless pressure.', label: 'SWARM SALVO • ROF', stats: { damageMult: 0.76, fireRateMult: 1.65, bulletSpeedMult: 1.15 }, cost: 125 },
        { key: 'warhead', name: 'Heavy Thermite Missiles', desc: 'High-yield warheads with expanded detonation radius.', label: 'HEAVY WARHEAD • BLAST', stats: { damageMult: 1.54, fireRateMult: 0.68, splashAdd: 0.75 }, cost: 145 },
        { key: 'mach', name: 'Supersonic Interceptor Pods', desc: 'High-velocity seekers that close distance instantly.', label: 'SUPERSONIC • VELOCITY', stats: { damageMult: 1.28, fireRateMult: 0.86, bulletSpeedMult: 1.50 }, cost: 155 }
      ],
      engines: [
        { key: 'standard', name: 'Seeker Standard Powertrain', desc: 'Standard chassis drive system.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'afterburner', name: 'Afterburner Turbo Drive', desc: 'High-speed kiting powertrain for missile skirmishing.', label: 'HIGH SPEED • KITE', stats: { speedMult: 1.35, hpMult: 0.94 }, cost: 125 },
        { key: 'thruster', name: 'Agile Pivot Hub Drive', desc: 'Electric track hubs for rapid evasion.', label: 'INSTANT TORQUE • EVADE', stats: { speedMult: 1.18, turnRateMult: 1.55 }, cost: 145 },
        { key: 'composite', name: 'Composite Armored Engine', desc: 'Reinforced powertrain protecting missile chassis.', label: 'ARMORED ENGINE • HP', stats: { speedMult: 1.10, hpMult: 1.16 }, cost: 135 }
      ]
    },
    iron_vulcan: {
      prefix: 'vulcan',
      turrets: [
        { key: 'standard', name: 'Vulcan Twin-Sponson Frame', desc: 'Standard heavy machine gun turret & ammo hoppers.', label: 'BALANCED VULCAN', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'anvil', name: 'Anvil Ballistic Gun Shields', desc: 'Thickened steel gun shields protecting rotary drums.', label: 'HEAVY ARMOR • ANVIL', stats: { hpMult: 1.50, speedMult: 0.88, ramDmgMult: 1.35 }, cost: 130 },
        { key: 'stabilized', name: 'Stabilized Alloy Mounts', desc: 'Lightweight gimbaled mounts for rapid target tracking.', label: 'LIGHTWEIGHT • GIMBAL', stats: { hpMult: 0.92, speedMult: 1.15, turretTurnMult: 1.50 }, cost: 115 },
        { key: 'arc', name: 'Arc-Barrier Generator', desc: 'Frontline kinetic barrier protecting sustained gunners.', label: 'ENERGY SHIELD • ARC', stats: { hpMult: 1.12, speedMult: 1.0, shieldSecBonus: 2.6 }, cost: 165 }
      ],
      guns: [
        { key: 'standard', name: 'Twin Heavy Rotary Cannons', desc: 'Dual belt-fed heavy suppression machine guns.', label: 'BALANCED ROTARY', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'minigun', name: 'Overclocked 6-Barrel Spinners', desc: 'Extreme RPM rotary barrels shredding soft targets.', label: 'HYPER RPM • SPINNER', stats: { damageMult: 0.78, fireRateMult: 1.60, bulletSpeedMult: 1.18 }, cost: 125 },
        { key: 'depleted', name: 'Heavy Tungsten Slugs', desc: 'Higher caliber explosive-tipped slugs with punchy impact.', label: 'HEAVY SLUG • IMPACT', stats: { damageMult: 1.50, fireRateMult: 0.72, splashAdd: 0.40 }, cost: 140 },
        { key: 'railcore', name: 'Long-Bore Accelerator Barrels', desc: 'High-velocity extended barrels with superior penetration.', label: 'HIGH VELOCITY • LASER-STRAIGHT', stats: { damageMult: 1.28, fireRateMult: 0.88, bulletSpeedMult: 1.48 }, cost: 150 }
      ],
      engines: [
        { key: 'standard', name: 'Iron Vulcan Diesel Block', desc: 'Heavy-duty industrial powertrain.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'supercharge', name: 'Supercharged Gunner Drive', desc: 'High-speed supercharger for aggressive flanking.', label: 'HIGH SPEED • FLANK', stats: { speedMult: 1.32, hpMult: 0.94 }, cost: 120 },
        { key: 'magnetic', name: 'Magnetic Hub Drive', desc: 'Instant hull pivot motors to keep forward guns on target.', label: 'INSTANT TORQUE • AIM', stats: { speedMult: 1.18, turnRateMult: 1.60 }, cost: 145 },
        { key: 'ironclad', name: 'Ironclad Track & Engine Kit', desc: 'Heavy armored skirts and reinforced engine bay.', label: 'ARMORED ENGINE • IRONCLAD', stats: { speedMult: 1.10, hpMult: 1.16 }, cost: 130 }
      ]
    },
    titan_detonator: {
      prefix: 'det',
      turrets: [
        { key: 'standard', name: 'Detonator Heavy Turret', desc: 'Factory heavy turret designed for remote-detonation shells.', label: 'BALANCED DETONATOR', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'bunker', name: 'Reinforced Blast Citadel', desc: 'Massive frontal plating built for close-range detonations.', label: 'MASSIVE HP • CITADEL', stats: { hpMult: 1.52, speedMult: 0.88, ramDmgMult: 1.35 }, cost: 135 },
        { key: 'light', name: 'Trimmed Recon Turret', desc: 'Lightened alloy turret for agile detonation timing.', label: 'LIGHTWEIGHT • AGILE', stats: { hpMult: 0.90, speedMult: 1.15, turretTurnMult: 1.45 }, cost: 120 },
        { key: 'blastshield', name: 'Blast-Wave Deflector Dome', desc: 'Shield emitter protecting against return fire.', label: 'ENERGY SHIELD • BLAST', stats: { hpMult: 1.12, speedMult: 1.0, shieldSecBonus: 2.8 }, cost: 165 }
      ],
      guns: [
        { key: 'standard', name: 'Remote-Detonation Cannon', desc: 'Fires controllable high-explosive shells.', label: 'BALANCED DETONATOR', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'quickfuse', name: 'Rapid-Cycle Charge Breech', desc: 'Faster reload mechanism for frequent detonations.', label: 'HIGH CADENCE • FUSE', stats: { damageMult: 0.78, fireRateMult: 1.58, bulletSpeedMult: 1.15 }, cost: 120 },
        { key: 'thermobaric', name: 'Thermobaric Mega-Charge', desc: 'Colossal explosive payload with expanded blast radius.', label: 'MASSIVE BLAST • THERMOBARIC', stats: { damageMult: 1.58, fireRateMult: 0.66, splashAdd: 0.90 }, cost: 150 },
        { key: 'velocity', name: 'High-Velocity Charge Tube', desc: 'Faster shell travel speed for quick mid-range pops.', label: 'HIGH VELOCITY • SNIPE', stats: { damageMult: 1.30, fireRateMult: 0.86, bulletSpeedMult: 1.45 }, cost: 150 }
      ],
      engines: [
        { key: 'standard', name: 'Detonator Standard V8', desc: 'Balanced diesel powertrain.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'boost', name: 'Turbo Skirmish Engine', desc: 'High-speed boost for repositioning.', label: 'HIGH SPEED • TURBO', stats: { speedMult: 1.32, hpMult: 0.94 }, cost: 120 },
        { key: 'gyro', name: 'Dual Electric Pivot Drive', desc: 'Instant hull turning for tight corner shots.', label: 'INSTANT TORQUE • TURN', stats: { speedMult: 1.18, turnRateMult: 1.55 }, cost: 145 },
        { key: 'reactive', name: 'Reactive Armored Chassis', desc: 'Reinforced powertrain and side skirts.', label: 'ARMORED ENGINE • HP', stats: { speedMult: 1.10, hpMult: 1.16 }, cost: 135 }
      ]
    },
    bulldozer: {
      prefix: 'dozer',
      turrets: [
        { key: 'standard', name: 'Goliath Plow Chassis', desc: 'Standard heavy armored bulldozer superstructure.', label: 'BALANCED DOZER', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'ram', name: 'Siege-Grade Ramming Bulkhead', desc: 'Ultra-thick frontal armor amplifying ramming impact.', label: 'MASSIVE HP • RAM FORCE', stats: { hpMult: 1.55, speedMult: 0.90, ramDmgMult: 1.50 }, cost: 140 },
        { key: 'alloy', name: 'Lightweight Alloy Cab', desc: 'Reduced upper weight for high-speed bull rushes.', label: 'LIGHTWEIGHT • RUSH', stats: { hpMult: 0.92, speedMult: 1.18, turretTurnMult: 1.40 }, cost: 120 },
        { key: 'shield', name: 'Kinetic Ramming Barrier', desc: 'Frontline forcefield absorber for unstoppable charges.', label: 'ENERGY SHIELD • CHARGE', stats: { hpMult: 1.15, speedMult: 1.02, shieldSecBonus: 3.0 }, cost: 170 }
      ],
      guns: [
        { key: 'standard', name: 'Hydraulic Dozer Blade', desc: 'Standard heavy steel siege plow.', label: 'BALANCED BLADE', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'hydraulic', name: 'Rapid-Actuation Piston Ram', desc: 'High-speed hydraulic lift & bash cycling.', label: 'FAST BASH • PISTON', stats: { damageMult: 0.82, fireRateMult: 1.55, bulletSpeedMult: 1.15 }, cost: 120 },
        { key: 'crusher', name: 'Spiked Demolition Plow', desc: 'Reinforced crushing blade dealing massive ram damage.', label: 'EXTREME CRUSH • HEAVY', stats: { damageMult: 1.60, fireRateMult: 0.72, splashAdd: 0.50 }, cost: 145 },
        { key: 'piercer', name: 'Wedge Armor-Breacher Blade', desc: 'Angled wedge plow engineered to cleave through lines.', label: 'HIGH IMPACT • WEDGE', stats: { damageMult: 1.32, fireRateMult: 0.88, bulletSpeedMult: 1.40 }, cost: 150 }
      ],
      engines: [
        { key: 'standard', name: 'Goliath Heavy Crawler Drive', desc: 'High-torque industrial crawler engine.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'ramdrive', name: 'Twin-Turbo Ramming Overdrive', desc: 'Blistering charge speed for devastating impacts.', label: 'HIGH SPEED • CHARGE', stats: { speedMult: 1.36, hpMult: 0.95 }, cost: 130 },
        { key: 'crawler', name: 'Dual Electric Crawler Hubs', desc: 'Zero-delay pivot steering to track agile targets.', label: 'INSTANT TORQUE • PIVOT', stats: { speedMult: 1.20, turnRateMult: 1.60 }, cost: 145 },
        { key: 'goliath', name: 'Goliath Fortified Tracks', desc: 'Heavy armored track skirts and reinforced drive block.', label: 'ARMORED DRIVE • TITAN', stats: { speedMult: 1.10, hpMult: 1.20 }, cost: 140 }
      ]
    },
    calliope: {
      prefix: 'cal',
      turrets: [
        { key: 'standard', name: 'Calliope 60-Tube Rocket Rack', desc: 'Standard overhead multi-tube rocket launcher frame.', label: 'BALANCED RACK', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'rackarmor', name: 'Armored Rocket Pod Shroud', desc: 'Blast-shielded rocket rack housing.', label: 'HEAVY ARMOR • SHROUD', stats: { hpMult: 1.48, speedMult: 0.88, ramDmgMult: 1.25 }, cost: 130 },
        { key: 'light', name: 'Skeletonized Alloy Frame', desc: 'Lightweight tube frame increasing speed and turret turn.', label: 'LIGHTWEIGHT • AGILE', stats: { hpMult: 0.90, speedMult: 1.16, turretTurnMult: 1.45 }, cost: 115 },
        { key: 'deflector', name: 'Battery Kinetic Deflector', desc: 'Protective energy barrier over the exposed rocket rack.', label: 'ENERGY SHIELD • RACK', stats: { hpMult: 1.10, speedMult: 1.0, shieldSecBonus: 2.6 }, cost: 165 }
      ],
      guns: [
        { key: 'standard', name: '4.5-Inch M8 Rocket Array', desc: 'Standard high-volume barrage rocket system.', label: 'BALANCED BARRAGE', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'salvo', name: 'Rapid-Ripple Igniter Rack', desc: 'Faster salvo firing cycles for continuous suppression.', label: 'RAPID RIPPLE • ROF', stats: { damageMult: 0.78, fireRateMult: 1.62, bulletSpeedMult: 1.15 }, cost: 125 },
        { key: 'napalm', name: 'Heavy HE-Frag Rockets', desc: 'Oversized warheads delivering huge area saturation.', label: 'HEAVY BLAST • SATURATION', stats: { damageMult: 1.52, fireRateMult: 0.68, splashAdd: 0.80 }, cost: 145 },
        { key: 'hvrocket', name: 'High-Velocity Fin-Stabilized', desc: 'High-thrust rockets reaching targets much faster.', label: 'HIGH VELOCITY • THRUST', stats: { damageMult: 1.28, fireRateMult: 0.86, bulletSpeedMult: 1.45 }, cost: 150 }
      ],
      engines: [
        { key: 'standard', name: 'Sherman Radial Powertrain', desc: 'Reliable radial engine for mobile rocket support.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'v12', name: 'Twin-Turbo V12 Rocket Carrier', desc: 'High-speed shoot-and-scoot drivetrain.', label: 'HIGH SPEED • BOOST', stats: { speedMult: 1.34, hpMult: 0.94 }, cost: 125 },
        { key: 'agile', name: 'Electric Pivot Transmission', desc: 'Crisp hull turning for aiming rocket salvos.', label: 'INSTANT TORQUE • TURN', stats: { speedMult: 1.18, turnRateMult: 1.55 }, cost: 140 },
        { key: 'armored', name: 'HVSS Armored Suspension', desc: 'Reinforced heavy suspension and hull armor.', label: 'ARMORED CHASSIS • HP', stats: { speedMult: 1.10, hpMult: 1.16 }, cost: 135 }
      ]
    },
    trapper: {
      prefix: 'trap',
      turrets: [
        { key: 'standard', name: 'Net Trapper Launcher Turret', desc: 'Standard wide-bore capture net canister housing.', label: 'BALANCED TRAPPER', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'warden', name: 'Warden Reinforced Containment', desc: 'Heavy armored turret built for frontline crowd control.', label: 'HEAVY ARMOR • WARDEN', stats: { hpMult: 1.48, speedMult: 0.89, ramDmgMult: 1.25 }, cost: 125 },
        { key: 'tracker', name: 'Tracker Light Gimbal', desc: 'Fast-turning alloy turret for snaring agile scouts.', label: 'FAST TRAVERSE • TRACKER', stats: { hpMult: 0.92, speedMult: 1.16, turretTurnMult: 1.50 }, cost: 115 },
        { key: 'field', name: 'Stasis Barrier Generator', desc: 'Kinetic barrier field protecting the trapper while reloading.', label: 'ENERGY SHIELD • STASIS', stats: { hpMult: 1.12, speedMult: 1.0, shieldSecBonus: 2.6 }, cost: 160 }
      ],
      guns: [
        { key: 'standard', name: 'Pneumatic Capture Net Gun', desc: 'Standard immobilizing tether net launcher.', label: 'BALANCED NET', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'rapidnet', name: 'Autoloading Net Drum', desc: 'Rapid-fire capture nets for locking down entire squads.', label: 'RAPID SNARE • ROF', stats: { damageMult: 0.80, fireRateMult: 1.62, bulletSpeedMult: 1.18 }, cost: 120 },
        { key: 'shocknet', name: 'Electrified Shock-Mesh Canister', desc: 'High-voltage capture nets dealing heavy shock damage.', label: 'SHOCK DAMAGE • HEAVY', stats: { damageMult: 1.52, fireRateMult: 0.70, splashAdd: 0.55 }, cost: 140 },
        { key: 'snare', name: 'Long-Range Harpoon Net', desc: 'High-velocity pneumatic net extending snare reach.', label: 'HIGH VELOCITY • REACH', stats: { damageMult: 1.28, fireRateMult: 0.88, bulletSpeedMult: 1.48 }, cost: 150 }
      ],
      engines: [
        { key: 'standard', name: 'Trapper Standard Drive', desc: 'Balanced tactical support powertrain.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'pursuit', name: 'Pursuit Turbocharger', desc: 'High-speed pursuit drive to chase down fleeing targets.', label: 'HIGH SPEED • PURSUIT', stats: { speedMult: 1.34, hpMult: 0.94 }, cost: 125 },
        { key: 'strafe', name: 'Dual Electric Strafe Hubs', desc: 'Zero-delay pivot drive for evasive kiting.', label: 'INSTANT TORQUE • KITE', stats: { speedMult: 1.18, turnRateMult: 1.58 }, cost: 145 },
        { key: 'cage', name: 'Armored Warden Block', desc: 'Reinforced chassis protecting frontline trappers.', label: 'ARMORED ENGINE • HP', stats: { speedMult: 1.10, hpMult: 1.16 }, cost: 130 }
      ]
    },
    tiger: {
      prefix: 'tiger',
      turrets: [
        { key: 'standard', name: 'Henschel Horseshoe Turret', desc: 'Iconic heavy cast Tiger I turret with Walzenblende mantlet.', label: 'BALANCED TIGER', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'henschel', name: 'Reinforced 120mm Mantlet', desc: 'Up-armored frontal turret plate and Rommelkiste stowage.', label: 'MASSIVE HP • HEAVY PLATE', stats: { hpMult: 1.52, speedMult: 0.87, ramDmgMult: 1.35 }, cost: 140 },
        { key: 'recon', name: 'Hydraulic Traverse Upgrade', desc: 'High-speed hydraulic turret drive and lightened cupola.', label: 'FAST TRAVERSE • HYDRAULIC', stats: { hpMult: 0.92, speedMult: 1.14, turretTurnMult: 1.50 }, cost: 125 },
        { key: 'schurzen', name: 'Aegis Heavy Kinetic Screen', desc: 'Experimental kinetic barrier protecting heavy armor.', label: 'ENERGY SHIELD • SCREEN', stats: { hpMult: 1.14, speedMult: 1.0, shieldSecBonus: 2.8 }, cost: 170 }
      ],
      guns: [
        { key: 'standard', name: '8.8 cm KwK 36 L/56', desc: 'Legendary high-velocity 88mm tank cannon.', label: 'BALANCED 88MM', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'kwk_rapid', name: 'Assisted-Breech 8.8 cm', desc: 'Refined loader ergonomics boosting firing cadence.', label: 'RAPID RELOAD • ROF', stats: { damageMult: 0.80, fireRateMult: 1.58, bulletSpeedMult: 1.12 }, cost: 130 },
        { key: 'kwk_he', name: '105mm KwK Heavy Siege Gun', desc: 'Up-gunned heavy caliber cannon with massive blast.', label: 'HEAVY ALPHA • 105MM', stats: { damageMult: 1.55, fireRateMult: 0.68, splashAdd: 0.65 }, cost: 150 },
        { key: 'kwk_apcr', name: '8.8 cm KwK 43 L/71 Long', desc: 'Extended high-velocity sniper barrel with extreme pierce.', label: 'HYPER VELOCITY • L/71', stats: { damageMult: 1.32, fireRateMult: 0.85, bulletSpeedMult: 1.48 }, cost: 160 }
      ],
      engines: [
        { key: 'standard', name: 'Maybach HL230 P45 V12', desc: '700-horsepower V12 heavy tank engine.', label: 'BALANCED MAYBACH', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'maybach_boost', name: 'Supercharged Maybach Race Tuned', desc: 'High-boost fuel injection for aggressive heavy pushes.', label: 'HIGH SPEED • BOOST', stats: { speedMult: 1.32, hpMult: 0.94 }, cost: 130 },
        { key: 'steering', name: 'Porsche Electric-Drive Hull', desc: 'Dual electric drive motors for effortless neutral steering.', label: 'INSTANT TORQUE • STEER', stats: { speedMult: 1.18, turnRateMult: 1.58 }, cost: 150 },
        { key: 'torsion', name: 'Interleaved Heavy Roadwheels', desc: 'Reinforced torsion bars and heavy track armor.', label: 'ARMORED CHASSIS • HP', stats: { speedMult: 1.10, hpMult: 1.18 }, cost: 140 }
      ]
    },
    t34_85: {
      prefix: 't34',
      turrets: [
        { key: 'standard', name: 'Cast Soviet 85mm Turret', desc: 'Sloped rounded cast turret with twin roof ventilators.', label: 'BALANCED T-34', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'cast', name: 'Thickened Weld-Seam Armor', desc: 'Applique sloped cheek plates for superior deflection.', label: 'HEAVY ARMOR • SLOPED', stats: { hpMult: 1.48, speedMult: 0.89, ramDmgMult: 1.30 }, cost: 130 },
        { key: 'scout', name: 'Cavalry Lightened Turret', desc: 'Stripped auxiliary gear for relentless flanking speed.', label: 'LIGHTWEIGHT • CAVALRY', stats: { hpMult: 0.92, speedMult: 1.18, turretTurnMult: 1.48 }, cost: 115 },
        { key: 'era', name: 'Kinetic Barrier Array', desc: 'Deflector shield mounted over the rear bustle.', label: 'ENERGY SHIELD • ARRAY', stats: { hpMult: 1.12, speedMult: 1.02, shieldSecBonus: 2.6 }, cost: 165 }
      ],
      guns: [
        { key: 'standard', name: '85mm ZiS-S-53 Cannon', desc: 'Reliable all-purpose medium tank cannon.', label: 'BALANCED 85MM', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'zis_rapid', name: '57mm ZiS-2 High-Cadence', desc: 'Rapid-cycling autoloader gun for sustained brawling.', label: 'HIGH CADENCE • RAPID', stats: { damageMult: 0.78, fireRateMult: 1.62, bulletSpeedMult: 1.18 }, cost: 120 },
        { key: 'he_blast', name: '122mm U-11 Howitzer', desc: 'Short heavy assault howitzer firing devastating HE shells.', label: 'HEAVY BLAST • 122MM', stats: { damageMult: 1.54, fireRateMult: 0.68, splashAdd: 0.65 }, cost: 140 },
        { key: 'sabot', name: '85mm Long-Bore APCR', desc: 'High-velocity rifled barrel with pinpoint accuracy.', label: 'HIGH VELOCITY • APCR', stats: { damageMult: 1.30, fireRateMult: 0.86, bulletSpeedMult: 1.45 }, cost: 150 }
      ],
      engines: [
        { key: 'standard', name: 'Kharkiv V-2-34 V12 Diesel', desc: 'Rugged aluminum-block V12 diesel engine.', label: 'BALANCED V-2', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'v2k', name: 'Turbo-Injected V-2K Overdrive', desc: 'High-output cavalry engine for rapid breakthroughs.', label: 'HIGH SPEED • BREAKTHROUGH', stats: { speedMult: 1.34, hpMult: 0.94 }, cost: 125 },
        { key: 'christie', name: 'Christie Agile Suspension', desc: 'High-response suspension and dual-hub steering.', label: 'INSTANT TORQUE • AGILE', stats: { speedMult: 1.20, turnRateMult: 1.58 }, cost: 145 },
        { key: 'welded', name: 'Reinforced Waffle-Track Hull', desc: 'Armored engine bay and wide snow-grip treads.', label: 'ARMORED DRIVE • HP', stats: { speedMult: 1.10, hpMult: 1.16 }, cost: 135 }
      ]
    },
    siege_tank: {
      prefix: 'crucio',
      turrets: [
        { key: 'standard', name: 'Articulated Siege Turret', desc: 'Standard dual-mode siege turret assembly.', label: 'BALANCED SIEGE', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'neosteel', name: 'Reinforced Composite Plating', desc: 'Upgraded heavy composite armor plating.', label: 'MASSIVE HP • COMPOSITE', stats: { hpMult: 1.55, speedMult: 0.88, ramDmgMult: 1.35 }, cost: 145 },
        { key: 'servo', name: 'Smart-Servo Traverse Ring', desc: 'High-speed target acquisition servo actuators.', label: 'FAST TRAVERSE • SERVO', stats: { hpMult: 0.92, speedMult: 1.15, turretTurnMult: 1.55 }, cost: 130 },
        { key: 'matrix', name: 'Defensive Matrix Projector', desc: 'Science-grade defensive matrix kinetic shield.', label: 'ENERGY SHIELD • MATRIX', stats: { hpMult: 1.15, speedMult: 1.0, shieldSecBonus: 3.0 }, cost: 180 }
      ],
      guns: [
        { key: 'standard', name: 'Twin 90mm / 180mm Shock Cannon', desc: 'Standard dual-mode siege weapon system.', label: 'BALANCED SIEGE', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'twin_cycle', name: 'Rapid-Cycle Twin 90mm', desc: 'High-cadence mobile-mode cannons and faster siege reload.', label: 'HIGH CADENCE • CYCLIC', stats: { damageMult: 0.80, fireRateMult: 1.58, bulletSpeedMult: 1.15 }, cost: 135 },
        { key: 'shock', name: 'Maelstrom Shaped-Charge Rounds', desc: 'Devastating siege splash rounds with massive blast radius.', label: 'MAELSTROM • HUGE BLAST', stats: { damageMult: 1.60, fireRateMult: 0.68, splashAdd: 0.90 }, cost: 160 },
        { key: 'maelstrom', name: 'Long-Range Siege Accelerator', desc: 'High-velocity magnetic barrel extension.', label: 'HIGH VELOCITY • RANGE', stats: { damageMult: 1.32, fireRateMult: 0.86, bulletSpeedMult: 1.48 }, cost: 165 }
      ],
      engines: [
        { key: 'standard', name: 'Siege Quad-Pod Drive', desc: 'Standard hydraulic stabilizer and track drive.', label: 'BALANCED POWERTRAIN', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'thruster', name: 'Overclocked Reposition Drive', desc: 'High-speed mobile drive for rapid siege repositioning.', label: 'HIGH SPEED • MOBILE', stats: { speedMult: 1.34, hpMult: 0.94 }, cost: 135 },
        { key: 'hydraulic', name: 'Instant-Deploy Servo Pods', desc: 'Ultra-fast hydraulic pod actuators and pivot steering.', label: 'INSTANT TORQUE • SERVO', stats: { speedMult: 1.18, turnRateMult: 1.60 }, cost: 155 },
        { key: 'anchor', name: 'Fortified Siege Anchors', desc: 'Heavy hydraulic outriggers and armored hull bracing.', label: 'ARMORED CHASSIS • HP', stats: { speedMult: 1.10, hpMult: 1.20 }, cost: 145 }
      ]
    }
  };

  // Helper to build tailored 12-part sets for Premium Tanks
  const PREMIUM_CONFIGS = {
    phantom_recon: { prefix: 'phantom', title: 'Phantom', gunName: 'Hyper-Velocity Railgun' },
    crimson_vanguard: { prefix: 'crimson', title: 'Crimson', gunName: 'Dual Assault Autocannon' },
    obsidian_colossus: { prefix: 'obsidian', title: 'Obsidian', gunName: 'Plasma Detonator Cannon' },
    apex_predator: { prefix: 'apex', title: 'Apex', gunName: 'Quad Hunter Seeker Pod' },
    tempest_striker: { prefix: 'tempest', title: 'Tempest', gunName: 'Tri-Storm Plasma Array' }
  };

  for (const [premId, pc] of Object.entries(PREMIUM_CONFIGS)) {
    TANK_CUSTOM_PARTS_CONFIG[premId] = {
      prefix: pc.prefix,
      turrets: [
        { key: 'standard', name: `${pc.title} Prototype Turret`, desc: `Factory-spec ${pc.title} advanced armored turret.`, label: 'PROTOTYPE BASELINE', stats: { hpMult: 1.0, speedMult: 1.0 } },
        { key: 'fortress', name: `${pc.title} Composite Citadel`, desc: `Heavy prototype composite armor plates.`, label: 'MASSIVE HP • COMPOSITE', stats: { hpMult: 1.52, speedMult: 0.88, ramDmgMult: 1.35 }, cost: 145 },
        { key: 'stealth', name: `${pc.title} Aero-Alloy Frame`, desc: `Lightweight aerospace alloy for maximum agility.`, label: 'ULTRA-LIGHT • AERO', stats: { hpMult: 0.92, speedMult: 1.18, turretTurnMult: 1.50 }, cost: 130 },
        { key: 'aegis', name: `${pc.title} Quantum Barrier`, desc: `Experimental kinetic forcefield emitter.`, label: 'ENERGY SHIELD • QUANTUM', stats: { hpMult: 1.14, speedMult: 1.02, shieldSecBonus: 3.0 }, cost: 180 }
      ],
      guns: [
        { key: 'standard', name: pc.gunName, desc: `Prototype factory ${pc.gunName}.`, label: 'PROTOTYPE WEAPON', stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 } },
        { key: 'rapid', name: `Overclocked ${pc.title} Core`, desc: `High-cadence firing calibration.`, label: 'HIGH CADENCE • OVERCLOCK', stats: { damageMult: 0.78, fireRateMult: 1.65, bulletSpeedMult: 1.18 }, cost: 135 },
        { key: 'heavy', name: `Heavy Payload ${pc.title} Bore`, desc: `High-alpha explosive payload calibration.`, label: 'HIGH ALPHA • BLAST', stats: { damageMult: 1.58, fireRateMult: 0.68, splashAdd: 0.75 }, cost: 155 },
        { key: 'sniper', name: `Long-Bore ${pc.title} Accelerator`, desc: `Extreme velocity precision accelerator.`, label: 'HYPER VELOCITY • SNIPER', stats: { damageMult: 1.32, fireRateMult: 0.86, bulletSpeedMult: 1.50 }, cost: 165 }
      ],
      engines: [
        { key: 'standard', name: `${pc.title} Fusion Drive`, desc: `Standard prototype fusion powertrain.`, label: 'BALANCED FUSION', stats: { speedMult: 1.0, hpMult: 1.0 } },
        { key: 'turbo', name: `${pc.title} Overdrive Thruster`, desc: `High-output thruster boost for rapid dashes.`, label: 'HIGH SPEED • OVERDRIVE', stats: { speedMult: 1.35, hpMult: 0.94 }, cost: 135 },
        { key: 'electric', name: `${pc.title} Mag-Lev Pivot Drive`, desc: `Zero-delay magnetic drive hubs.`, label: 'INSTANT TORQUE • MAGLEV', stats: { speedMult: 1.20, turnRateMult: 1.60 }, cost: 155 },
        { key: 'armored', name: `${pc.title} Armored Reactor Hull`, desc: `Shielded reactor casing and heavy tracks.`, label: 'ARMORED DRIVE • HP', stats: { speedMult: 1.10, hpMult: 1.18 }, cost: 145 }
      ]
    };
  }

  const TANK_PART_LISTS = { rookie: M1_DEFAULT_PART_IDS };

  function buildCustomTierList(subsystem, isDefault, tiers) {
    if (isDefault) {
      if (subsystem === 'turret') return [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { hpAdd: 0 }, summary: 'Factory armor baseline' },
        { tier: 1, label: 'Mk II', cost: 60, bonuses: { hpAdd: 0.18 }, summary: '+18% Armor HP' },
        { tier: 2, label: 'Mk III', cost: 130, bonuses: { hpAdd: 0.36 }, summary: '+36% Armor HP' },
        { tier: 3, label: 'Mk IV', cost: 240, bonuses: { hpAdd: 0.54 }, summary: '+54% Armor HP' }
      ];
      if (subsystem === 'gun') return [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { damageAdd: 0, rofAdd: 0 }, summary: 'Factory baseline calibration' },
        { tier: 1, label: 'Mk II', cost: 60, bonuses: { damageAdd: 0.14, rofAdd: 0.08 }, summary: '+14% DMG, +8% ROF' },
        { tier: 2, label: 'Mk III', cost: 130, bonuses: { damageAdd: 0.28, rofAdd: 0.16 }, summary: '+28% DMG, +16% ROF' },
        { tier: 3, label: 'Mk IV', cost: 240, bonuses: { damageAdd: 0.42, rofAdd: 0.26 }, summary: '+42% DMG, +26% ROF' }
      ];
      return [
        { tier: 0, label: 'Mk I', cost: 0, bonuses: { speedAdd: 0 }, summary: 'Factory powertrain baseline' },
        { tier: 1, label: 'Mk II', cost: 60, bonuses: { speedAdd: 0.10 }, summary: '+10% Battlefield Speed' },
        { tier: 2, label: 'Mk III', cost: 130, bonuses: { speedAdd: 0.20 }, summary: '+20% Battlefield Speed' },
        { tier: 3, label: 'Mk IV', cost: 240, bonuses: { speedAdd: 0.30 }, summary: '+30% Battlefield Speed' }
      ];
    }
    if (subsystem === 'turret') return [
      { tier: 0, label: 'Mk I', cost: 0, bonuses: { hpAdd: 0 }, summary: 'Custom turret baseline' },
      { tier: 1, label: 'Mk II', cost: 85, bonuses: { hpAdd: 0.15, turretTurnAdd: 0.15 }, summary: '+15% Armor HP, +15% Traverse' },
      { tier: 2, label: 'Mk III', cost: 170, bonuses: { hpAdd: 0.32, turretTurnAdd: 0.30 }, summary: '+32% Armor HP, +30% Traverse' },
      { tier: 3, label: 'Mk IV', cost: 320, bonuses: { hpAdd: 0.52, turretTurnAdd: 0.45 }, summary: '+52% Armor HP, +45% Traverse' }
    ];
    if (subsystem === 'gun') return [
      { tier: 0, label: 'Mk I', cost: 0, bonuses: { damageAdd: 0 }, summary: 'Custom weapon baseline' },
      { tier: 1, label: 'Mk II', cost: 85, bonuses: { damageAdd: 0.14, rofAdd: 0.10 }, summary: '+14% DMG, +10% ROF' },
      { tier: 2, label: 'Mk III', cost: 175, bonuses: { damageAdd: 0.30, rofAdd: 0.22 }, summary: '+30% DMG, +22% ROF' },
      { tier: 3, label: 'Mk IV', cost: 330, bonuses: { damageAdd: 0.46, rofAdd: 0.36 }, summary: '+46% DMG, +36% ROF' }
    ];
    return [
      { tier: 0, label: 'Mk I', cost: 0, bonuses: { speedAdd: 0 }, summary: 'Custom powertrain baseline' },
      { tier: 1, label: 'Mk II', cost: 80, bonuses: { speedAdd: 0.12, turnRateAdd: 0.15 }, summary: '+12% Speed, +15% Turn Rate' },
      { tier: 2, label: 'Mk III', cost: 165, bonuses: { speedAdd: 0.24, turnRateAdd: 0.30 }, summary: '+24% Speed, +30% Turn Rate' },
      { tier: 3, label: 'Mk IV', cost: 310, bonuses: { speedAdd: 0.38, turnRateAdd: 0.45 }, summary: '+38% Speed, +45% Turn Rate' }
    ];
  }

  for (const [tankId, cfg] of Object.entries(TANK_CUSTOM_PARTS_CONFIG)) {
    const ids = [];
    for (const [subKey, list] of [['turret', cfg.turrets], ['gun', cfg.guns], ['engine', cfg.engines]]) {
      list.forEach((item, idx) => {
        const isDef = idx === 0;
        const fullId = `${cfg.prefix}_${subKey}_${item.key}`;
        ids.push(fullId);
        SPECIALIZED_PARTS[fullId] = {
          id: fullId,
          subsystem: subKey,
          name: item.name,
          desc: item.desc,
          orderCost: isDef ? 0 : (item.cost || 125),
          isDefault: isDef,
          archetypeLabel: item.label,
          stats: item.stats,
          internalTiers: buildCustomTierList(subKey, isDef, item.tiers)
        };
      });
    }
    TANK_PART_LISTS[tankId] = ids;
  }

  function getPartIdsForTank(tankId) {
    if (typeof SHEET_TEST_CONFIG !== 'undefined' && SHEET_TEST_CONFIG.enabled) {
      if (window.BTW && window.BTW.TechTrees && window.BTW.TechTrees.NODES) {
        return window.BTW.TechTrees.NODES.map(n => n.id);
      }
      return SHEET_TEST_CONFIG.partIds;
    }
    return TANK_PART_LISTS[tankId] || M1_DEFAULT_PART_IDS;
  }

  function getDefaultPartsForTank(tankId) {
    if (typeof SHEET_TEST_CONFIG !== 'undefined' && SHEET_TEST_CONFIG.enabled) {
      if (window.BTW && window.BTW.TechTrees && window.BTW.TechTrees.NODE_MAP) {
        return {
          gun: 'tt_gun_root',
          armor: 'tt_armor_root',
          turret: 'tt_turret_root',
          engine: 'tt_engine_root',
          tread: 'tt_tread_root'
        };
      }
      return { ...SHEET_TEST_CONFIG.defaultParts };
    }
    const ids = getPartIdsForTank(tankId);
    return {
      turret: ids.find(id => SPECIALIZED_PARTS[id] && SPECIALIZED_PARTS[id].subsystem === 'turret' && SPECIALIZED_PARTS[id].isDefault) || 'turret_standard',
      gun: ids.find(id => SPECIALIZED_PARTS[id] && SPECIALIZED_PARTS[id].subsystem === 'gun' && SPECIALIZED_PARTS[id].isDefault) || 'gun_standard',
      engine: ids.find(id => SPECIALIZED_PARTS[id] && SPECIALIZED_PARTS[id].subsystem === 'engine' && SPECIALIZED_PARTS[id].isDefault) || 'engine_standard'
    };
  }

  const UPGRADE_CONFIG = {
    maxLevel: 5,
    baseCosts: [60, 130, 240, 390, 600],
    bonuses: {
      hp: 0.18,       // +18% HP per tier
      damage: 0.16,   // +16% Damage per tier
      fireRate: 0.14, // +14% Fire rate per tier
      speed: 0.10     // +10% Speed per tier
    },
    tradeoffs: {
      damage: {
        buffStat: 'damage',
        buffLabel: 'DMG',
        buffRate: 0.16,
        nerfStat: 'fireRate',
        nerfLabel: 'ROF',
        nerfRate: 0.05,
        title: 'Heavy Caliber Ordnance',
        desc: 'Heavier shells increase impact damage (+16%/tier) but increase cycling reload time (-5% ROF/tier).'
      },
      fireRate: {
        buffStat: 'fireRate',
        buffLabel: 'ROF',
        buffRate: 0.14,
        nerfStat: 'damage',
        nerfLabel: 'DMG',
        nerfRate: 0.04,
        title: 'Pneumatic Fast-Breech',
        desc: 'Rapid cycling increases fire rate (+14%/tier) but lighter propellant reduces shell impact (-4% DMG/tier).'
      },
      hp: {
        buffStat: 'hp',
        buffLabel: 'HP',
        buffRate: 0.18,
        nerfStat: 'speed',
        nerfLabel: 'SPD',
        nerfRate: 0.04,
        title: 'Heavy Composite Armor',
        desc: 'Thick ballistic plates reinforce armor HP (+18%/tier) but add heavy chassis weight (-4% SPD/tier).'
      },
      speed: {
        buffStat: 'speed',
        buffLabel: 'SPD',
        buffRate: 0.10,
        nerfStat: 'hp',
        nerfLabel: 'HP',
        nerfRate: 0.04,
        title: 'Turbodiesel High-Boost',
        desc: 'High-output powertrain boosts battlefield speed (+10%/tier) but stripped chassis plating reduces armor HP (-4% HP/tier).'
      }
    }
  };

  const SUPPLIES = {
    mine:   { name: 'Landmine', cost: 35, key: 'Q / RMB', max: 99 },
    shield: { name: 'Shield',   cost: 50, key: 'E',       max: 99 },
    repair: { name: 'Repair',   cost: 45, key: 'R',       max: 99 }
  };

  // 8 Distinct Enemy Classes + 2 Epic Bosses
  const ENEMIES = {
    '1': {
      type: 'scout',
      name: 'Patrol Tank',
      hullColor: '#c99738',
      trimColor: '#7d5b1a',
      turretColor: '#deb050',
      weaponType: 'cannon',
      hp: 55,
      damage: 14,
      fireRate: 0.85,
      speed: 2.35,
      coins: 18,
      range: 8.5
    },
    '2': {
      type: 'gunner',
      name: 'Autocannon Raider',
      hullColor: '#d46a2c',
      trimColor: '#823b12',
      turretColor: '#eb8244',
      weaponType: 'autocannon',
      hp: 75,
      damage: 8,
      fireRate: 2.6,
      speed: 2.75,
      coins: 25,
      range: 8.5
    },
    '3': {
      type: 'ricochet',
      name: 'Ricochet Striker',
      hullColor: '#8842b8',
      trimColor: '#4f2170',
      turretColor: '#a359d6',
      weaponType: 'plasma',
      hp: 90,
      damage: 18,
      fireRate: 1.05,
      speed: 2.5,
      coins: 32,
      bounces: 1,
      range: 10.5
    },
    '9': {
      type: 'sniper',
      name: 'Sniper Tank',
      hullColor: '#1e3a2f',
      trimColor: '#10b981',
      turretColor: '#34d399',
      weaponType: 'sniper_rifle',
      useCamo: true,
      hp: 135,
      damage: 60,
      fireRate: 1.75,
      speed: 2.75,
      coins: 70,
      range: 18.0
    },
    '10': {
      type: 'octo',
      name: 'Octo-Turret',
      hullColor: '#0f766e',
      trimColor: '#2dd4bf',
      turretColor: '#14b8a6',
      weaponType: 'octo_cannon',
      useCamo: false,
      hp: 165,
      damage: 20,
      fireRate: 1.35,
      speed: 2.55,
      coins: 68,
      range: 11.5
    },
    '11': {
      type: 'bomber',
      name: 'Nitro Bomber',
      hullColor: '#dc2626',
      trimColor: '#fbbf24',
      turretColor: '#ea580c',
      weaponType: 'kamikaze_bomb',
      useCamo: false,
      hp: 20,
      damage: 40,
      fireRate: 1.0,
      speed: 6.4,
      coins: 35,
      range: 1.4
    },
    '12': {
      type: 'shielder',
      name: 'Aegis Shielder',
      hullColor: '#1d4ed8',
      trimColor: '#60a5fa',
      turretColor: '#3b82f6',
      weaponType: 'shield_projector',
      useCamo: false,
      hp: 170,
      damage: 18,
      fireRate: 1.3,
      speed: 2.85,
      coins: 66,
      range: 12.0
    },
    '13': {
      type: 'flamer',
      name: 'Pyro Flamethrower',
      hullColor: '#b45309',
      trimColor: '#f59e0b',
      turretColor: '#ea580c',
      weaponType: 'flamethrower',
      useCamo: false,
      hp: 145,
      damage: 24,
      fireRate: 8.0,
      speed: 3.3,
      coins: 58,
      range: 3.0
    },
    '4': {
      type: 'heavy',
      name: 'Heavy Bruiser',
      hullColor: '#a82c2c',
      trimColor: '#5e1414',
      turretColor: '#c73e3e',
      weaponType: 'heavy_dual',
      useCamo: true,
      hp: 165,
      damage: 15,
      fireRate: 0.85,
      speed: 1.85,
      coins: 42,
      range: 9.0
    },
    '5': {
      type: 'rocket',
      name: 'Missile Carrier',
      hullColor: '#5e7339',
      trimColor: '#36451e',
      turretColor: '#768f49',
      weaponType: 'rocket',
      useCamo: true,
      hp: 120,
      damage: 28,
      fireRate: 0.72,
      speed: 2.1,
      coins: 45,
      range: 10.0
    },
    '6': {
      type: 'sniper',
      name: 'Laser Sentinel',
      hullColor: '#2d8aa6',
      trimColor: '#195063',
      turretColor: '#3eb0d1',
      weaponType: 'laser',
      hp: 110,
      damage: 26,
      fireRate: 0.65,
      speed: 2.15,
      coins: 48,
      range: 12.0
    },
    '7': {
      type: 'turret',
      name: 'Bunker Pillbox',
      hullColor: '#693232',
      trimColor: '#401d1d',
      turretColor: '#ba3c3c',
      weaponType: 'autocannon',
      isStationary: true,
      hp: 135,
      damage: 11,
      fireRate: 2.1,
      speed: 0,
      coins: 35,
      range: 9.5
    },
    '8': {
      type: 'commando',
      name: 'Elite Commando',
      hullColor: '#363b47',
      trimColor: '#b83232',
      turretColor: '#4c5466',
      weaponType: 'heavy_dual',
      useCamo: true,
      hp: 210,
      damage: 19,
      fireRate: 1.25,
      speed: 2.85,
      coins: 65,
      bounces: 1,
      range: 10.5
    },
    '9': {
      type: 'sniper',
      name: 'Sniper Tank',
      hullColor: '#1e3a2f',
      trimColor: '#10b981',
      turretColor: '#34d399',
      weaponType: 'sniper_rifle',
      useCamo: true,
      hp: 135,
      damage: 60,
      fireRate: 1.75,
      speed: 2.75,
      coins: 70,
      range: 18.0
    },
    '10': {
      type: 'octo',
      name: 'Octo-Turret',
      hullColor: '#0f766e',
      trimColor: '#2dd4bf',
      turretColor: '#14b8a6',
      weaponType: 'octo_cannon',
      useCamo: false,
      hp: 165,
      damage: 20,
      fireRate: 1.35,
      speed: 2.55,
      coins: 68,
      range: 11.5
    },
    '11': {
      type: 'bomber',
      name: 'Nitro Bomber',
      hullColor: '#dc2626',
      trimColor: '#fbbf24',
      turretColor: '#ea580c',
      weaponType: 'kamikaze_bomb',
      useCamo: false,
      hp: 20,
      damage: 40,
      fireRate: 1.0,
      speed: 6.4,
      coins: 35,
      range: 1.4
    },
    '12': {
      type: 'shielder',
      name: 'Aegis Shielder',
      hullColor: '#1d4ed8',
      trimColor: '#60a5fa',
      turretColor: '#3b82f6',
      weaponType: 'shield_projector',
      useCamo: false,
      hp: 170,
      damage: 18,
      fireRate: 1.3,
      speed: 2.85,
      coins: 66,
      range: 12.0
    },
    '13': {
      type: 'flamer',
      name: 'Pyro Flamethrower',
      hullColor: '#b45309',
      trimColor: '#f59e0b',
      turretColor: '#ea580c',
      weaponType: 'flamethrower',
      useCamo: false,
      hp: 145,
      damage: 24,
      fireRate: 8.0,
      speed: 3.3,
      coins: 58,
      range: 3.0
    },
    'B': {
      type: 'bulldozer',
      name: 'Demolition Dozer',
      hullColor: '#d68916',
      trimColor: '#261b0c',
      turretColor: '#f59f22',
      weaponType: 'bulldozer_blade',
      hullStyle: 'bulldozer',
      hp: 260,
      damage: 20,
      fireRate: 1.0,
      speed: 3.8,
      coins: 60,
      range: 4.5
    },
    'C': {
      type: 'calliope',
      name: 'Calliope Battery',
      hullColor: '#4a573a',
      trimColor: '#252e1c',
      turretColor: '#5c6d48',
      weaponType: 'calliope_artillery',
      hullStyle: 'calliope',
      hp: 195,
      damage: 3.6,
      fireRate: 0.22,
      speed: 2.3,
      coins: 55,
      range: 16.0
    },
    'N': {
      type: 'trapper',
      name: 'Net Sentinel',
      hullColor: '#25544c',
      trimColor: '#122e2a',
      turretColor: '#346b62',
      weaponType: 'net_gun',
      hullStyle: 'trapper',
      hp: 175,
      damage: 1.4,
      fireRate: 0.37,
      speed: 2.5,
      coins: 50,
      range: 12.0
    },
    'T': {
      type: 'heavy',
      name: 'Tiger I Panzer',
      hullColor: '#847854',
      trimColor: '#4f4831',
      turretColor: '#96885e',
      weaponType: 'cannon',
      hullStyle: 'tiger',
      useCamo: true,
      hp: 140,
      damage: 26,
      fireRate: 1.2,
      speed: 2.2,
      coins: 50,
      range: 12.0
    },
    '34': {
      type: 'medium',
      name: 'T-34-85 Medium',
      hullColor: '#3d5c36',
      trimColor: '#253d20',
      turretColor: '#476b3f',
      weaponType: 'cannon',
      hullStyle: 't34',
      useCamo: true,
      hp: 125,
      damage: 28,
      fireRate: 1.35,
      speed: 2.7,
      coins: 45,
      range: 12.0
    },
    'S': {
      type: 'heavy',
      name: 'Heavy Siege Tank',
      hullColor: '#4a5568',
      trimColor: '#e53e3e',
      turretColor: '#5a677d',
      weaponType: 'cannon',
      hullStyle: 'siege_tank',
      useCamo: false,
      hp: 180,
      damage: 42,
      fireRate: 1.25,
      speed: 2.3,
      coins: 60,
      range: 13.5
    },
    'W': {
      type: 'boss_city',
      name: 'EPIC BOSS: IRON GOLIATH',
      isBoss: true,
      hullColor: '#8c1d1d',
      trimColor: '#f2b629',
      turretColor: '#b32727',
      weaponType: 'boss',
      useCamo: true,
      scale: 1.55,
      hp: 520,
      damage: 15,
      fireRate: 1.2,
      speed: 1.75,
      coins: 260,
      range: 13.5
    },
    'Z': {
      type: 'boss_ice',
      name: 'EPIC BOSS: CRYO LEVIATHAN',
      isBoss: true,
      hullColor: '#1f5b8c',
      trimColor: '#33f0ff',
      turretColor: '#2b77b5',
      weaponType: 'boss',
      useCamo: true,
      scale: 1.65,
      hp: 720,
      damage: 18,
      fireRate: 1.35,
      speed: 2.05,
      coins: 480,
      range: 14.5
    },
    'D': {
      type: 'boss_desert',
      name: 'EPIC BOSS: SANDSTORM COLOSSUS',
      isBoss: true,
      hullColor: '#966e33',
      trimColor: '#ffdd77',
      turretColor: '#b88942',
      weaponType: 'boss',
      useCamo: true,
      scale: 1.75,
      hp: 880,
      damage: 21,
      fireRate: 1.4,
      speed: 2.2,
      coins: 750,
      range: 15.0
    },
    'V': {
      type: 'boss_volcano',
      name: 'EPIC BOSS: MAGMA BEHEMOTH',
      isBoss: true,
      hullColor: '#5c1717',
      trimColor: '#ff4411',
      turretColor: '#802020',
      weaponType: 'boss',
      useCamo: true,
      scale: 1.85,
      hp: 1050,
      damage: 23,
      fireRate: 1.45,
      speed: 2.3,
      coins: 1100,
      range: 15.5
    },
    'A': {
      type: 'boss_cyber',
      name: 'ULTIMATE BOSS: APEX OVERLORD',
      isBoss: true,
      hullColor: '#0a1d30',
      trimColor: '#00ffee',
      turretColor: '#113554',
      weaponType: 'boss',
      useCamo: true,
      scale: 1.95,
      hp: 1250,
      damage: 24,
      fireRate: 1.35,
      speed: 2.5,
      coins: 1800,
      range: 16.5
    },
    'R': {
      type: 'desert_raider',
      name: 'Dune Raider',
      hullColor: '#b38237',
      trimColor: '#634415',
      turretColor: '#c99644',
      weaponType: 'heavy_dual',
      useCamo: true,
      hp: 150,
      damage: 22,
      fireRate: 1.35,
      speed: 3.1,
      coins: 55,
      range: 11.0
    },
    'F': {
      type: 'pyrotank',
      name: 'Inferno Pyrotank',
      hullColor: '#7a2222',
      trimColor: '#ff6622',
      turretColor: '#962b2b',
      weaponType: 'plasma',
      hp: 190,
      damage: 26,
      fireRate: 1.45,
      speed: 2.8,
      coins: 65,
      range: 11.5
    },
    'E': {
      type: 'tesla',
      name: 'Arc Tesla Tank',
      hullColor: '#0d2d42',
      trimColor: '#00ffee',
      turretColor: '#16486b',
      weaponType: 'laser',
      hp: 220,
      damage: 32,
      fireRate: 1.5,
      speed: 3.0,
      coins: 75,
      range: 12.5
    },
    'H': {
      type: 'support_heal',
      name: 'Field Medic Tank',
      role: 'support_heal',
      hullColor: '#f8fafc',
      trimColor: '#059669',
      turretColor: '#10b981',
      weaponType: 'heal_cannon',
      weaponLabel: 'Nanite Repair Cannon',
      hp: 140,
      damage: 0,
      healAmount: 35,
      fireRate: 1.4,
      speed: 3.2,
      coins: 35,
      range: 11.0
    },
    'U': {
      type: 'support_speed',
      name: 'Overdrive Booster',
      role: 'support_speed',
      hullColor: '#f59e0b',
      trimColor: '#b45309',
      turretColor: '#fbbf24',
      weaponType: 'speed_pulse',
      weaponLabel: 'Kinetic Surge Emitter',
      hp: 130,
      damage: 0,
      buffDuration: 6.0,
      fireRate: 1.2,
      speed: 3.8,
      coins: 35,
      range: 10.0
    },
    'L': {
      type: 'support_net',
      name: 'Net Enforcer',
      role: 'support_net',
      hullColor: '#0e7490',
      trimColor: '#155e75',
      turretColor: '#06b6d4',
      weaponType: 'net_gun',
      weaponLabel: 'Pneumatic Restraint Net',
      hp: 150,
      damage: 15,
      slowDuration: 4.0,
      fireRate: 1.1,
      speed: 3.0,
      coins: 40,
      range: 11.5
    },
    'Q': {
      type: 'scout',
      name: 'Recon Scout',
      role: 'scout',
      hullColor: '#0f766e',
      trimColor: '#134e4a',
      turretColor: '#2dd4bf',
      weaponType: 'rapid',
      weaponLabel: 'Light Recon Autocannon',
      hp: 95,
      damage: 2,
      fireRate: 1.4,
      speed: 5.4,
      scale: 0.85,
      fovDeg: 120,
      coins: 45,
      range: 13.5
    },
    'B_HEAVY': {
      type: 'battle',
      name: 'Frontline Battle Tank',
      role: 'battle',
      hullColor: '#475569',
      trimColor: '#334155',
      turretColor: '#64748b',
      weaponType: 'cannon',
      weaponLabel: 'Heavy Combat Cannon',
      hp: 220,
      damage: 38,
      fireRate: 1.3,
      speed: 2.8,
      coins: 45,
      range: 12.0
    }
  };

  const SUPPORT_TANKS = {
    heal: {
      id: 'heal_tank',
      code: 'H',
      name: 'Field Medic Tank',
      role: 'support_heal',
      weaponType: 'heal_cannon',
      weaponLabel: 'Nanite Repair Cannon',
      hullColor: '#f8fafc',
      trimColor: '#059669',
      turretColor: '#10b981',
      hp: 140,
      maxHp: 140,
      damage: 0,
      healAmount: 35,
      fireRate: 1.4,
      speed: 3.2,
      range: 11.0
    },
    speed: {
      id: 'speed_booster',
      code: 'U',
      name: 'Overdrive Booster',
      role: 'support_speed',
      weaponType: 'speed_pulse',
      weaponLabel: 'Kinetic Surge Emitter',
      hullColor: '#f59e0b',
      trimColor: '#b45309',
      turretColor: '#fbbf24',
      hp: 130,
      maxHp: 130,
      damage: 0,
      buffDuration: 6.0,
      fireRate: 1.2,
      speed: 3.8,
      range: 10.0
    },
    net: {
      id: 'net_launcher',
      code: 'L',
      name: 'Net Enforcer',
      role: 'support_net',
      weaponType: 'net_gun',
      weaponLabel: 'Pneumatic Restraint Net',
      hullColor: '#0e7490',
      trimColor: '#155e75',
      turretColor: '#06b6d4',
      hp: 150,
      maxHp: 150,
      damage: 15,
      slowDuration: 4.0,
      fireRate: 1.1,
      speed: 3.0,
      range: 11.5
    },
    bunker_builder: {
      id: 'bunker_builder',
      code: 'B',
      name: 'Bunker Engineer',
      role: 'support_builder',
      roleTag: 'BUNKER',
      buildType: 'pillbox_slit',
      weaponType: 'cannon',
      weaponLabel: 'Defense Carbine',
      hullColor: '#d97706',
      trimColor: '#78350f',
      turretColor: '#fbbf24',
      hp: 175,
      maxHp: 175,
      damage: 16,
      fireRate: 0.9,
      speed: 3.1,
      range: 11.0
    },
    wall_builder: {
      id: 'wall_builder',
      code: 'W',
      name: 'Barricade Engineer',
      role: 'support_builder',
      roleTag: 'WALL',
      buildType: 'peek_wall',
      weaponType: 'cannon',
      weaponLabel: 'Defense Carbine',
      hullColor: '#64748b',
      trimColor: '#334155',
      turretColor: '#94a3b8',
      hp: 190,
      maxHp: 190,
      damage: 16,
      fireRate: 0.9,
      speed: 3.0,
      range: 11.0
    }
  };

  const BATTLE_TANKS_POOL = [
    {
      id: 'crucio',
      name: 'Heavy Siege Tank',
      role: 'battle',
      hullColor: '#4a5568',
      trimColor: '#e53e3e',
      turretColor: '#5a677d',
      weaponType: 'cannon',
      hullStyle: 'siege_tank',
      hp: 200,
      maxHp: 200,
      damage: 42,
      fireRate: 1.25,
      speed: 2.5,
      range: 13.5
    },
    {
      id: 'titan_heavy',
      name: 'Titan Heavy',
      role: 'battle',
      hullColor: '#374151',
      trimColor: '#1f2937',
      turretColor: '#4b5563',
      weaponType: 'siege_cannon',
      hullStyle: 'heavy_cannon',
      hp: 260,
      maxHp: 260,
      damage: 45,
      fireRate: 1.1,
      speed: 2.3,
      range: 12.0
    },
    {
      id: 't34',
      name: 'T-34-85 Vanguard',
      role: 'battle',
      hullColor: '#3d5c36',
      trimColor: '#253d20',
      turretColor: '#476b3f',
      weaponType: 'cannon',
      hullStyle: 't34',
      hp: 190,
      maxHp: 190,
      damage: 36,
      fireRate: 1.5,
      speed: 3.0,
      range: 12.5
    },
    {
      id: 'tiger_assault',
      name: 'Tiger I Assault',
      role: 'battle',
      hullColor: '#847854',
      trimColor: '#4f4831',
      turretColor: '#96885e',
      weaponType: 'cannon',
      hullStyle: 'tiger',
      hp: 240,
      maxHp: 240,
      damage: 40,
      fireRate: 1.3,
      speed: 2.6,
      range: 13.0
    }
  ];

  // 12 Handcrafted Campaign Missions (City Sector 1-6, Ice Sector 7-12)
  const LEVELS = [
    {
      id: 1,
      world: 'city',
      name: 'Outpost Alpha',
      reward: 80,
      parTime: 70,
      map: [
        '#########################',
        '#P......................#',
        '#..=.....=======.....=..#',
        '#..#.................#..#',
        '#..#...C.........X...#..#',
        '#.....===.......===.....#',
        '#.......................#',
        '#..X....##.....##....C..#',
        '#.......#.......#.....1.#',
        '#.....===.......===.....#',
        '#..=.................=..#',
        '#..#..1...........1..#..#',
        '#..=.....=======.....=..#',
        '#.......................#',
        '#########################'
      ]
    },
    {
      id: 2,
      world: 'city',
      name: 'Brickyard Ambush',
      reward: 110,
      parTime: 80,
      map: [
        '#########################',
        '#P....=.....C.....=.....#',
        '#..##...............##..#',
        '#.....X.....1.....X.....#',
        '#..==...=========...==..#',
        '#.......................#',
        '#..C.......#.#.......C..#',
        '#..........#2#..........#',
        '#..C.......#.#.......C..#',
        '#.......................#',
        '#..==...=========...==..#',
        '#.....X.....1.....X.....#',
        '#..##...............##..#',
        '#.....=.....1.....=.....#',
        '#########################'
      ]
    },
    {
      id: 3,
      world: 'city',
      name: 'Canal Crossing',
      reward: 140,
      parTime: 95,
      map: [
        '###########################',
        '#P...=...C.......C...=...2#',
        '#..#...~~~.......~~~...#..#',
        '#......~~~...X...~~~......#',
        '#..=...~~~.......~~~...=..#',
        '#.....................1...#',
        '#..===.......7.......===..#',
        '#.........................#',
        '#..1...~~~.......~~~..N...#',
        '#......~~~...X...~~~......#',
        '#..=...~~~.......~~~...=..#',
        '#..#...................#..#',
        '#......=.....C.....=......#',
        '#2......................3.#',
        '###########################'
      ]
    },
    {
      id: 4,
      world: 'city',
      name: 'Laser Gate Vault',
      reward: 175,
      parTime: 105,
      map: [
        '###########################',
        '#P...=.....1...2.....=...3#',
        '#..#...#####...#####...#..#',
        '#......#..K..=.....#......#',
        '#..X...#...........#...X..#',
        '#......#####===#####......#',
        '#..C.........F.........C..#',
        '#.........................#',
        '##########GGGGGGG##########',
        '#.........................#',
        '#..X....=.........=....X..#',
        '#.........................#',
        '#..4.........7.........N..#',
        '#......C...........C......#',
        '###########################'
      ]
    },
    {
      id: 5,
      world: 'city',
      name: 'Steel Refinery',
      reward: 210,
      parTime: 115,
      map: [
        '###########################',
        '#P...=....C.....X....=....#',
        '#..##.................##..#',
        '#.....2...=..M..=...F.....#',
        '#..===...##.....##...===..#',
        '#.........................#',
        '#..X.........D.........X..#',
        '#.........................#',
        '#..===...##.....##...===..#',
        '#.....N...=..M..=...4.....#',
        '#..##.................##..#',
        '#.........................#',
        '#......7...........4......#',
        '#....=...............=...C#',
        '###########################'
      ]
    },
    {
      id: 6,
      world: 'city',
      name: 'Iron Goliath Citadel',
      isBoss: true,
      reward: 350,
      parTime: 135,
      map: [
        '#############################',
        '#P....=...C.......C...=....N#',
        '#..##...###.......###...##..#',
        '#...........................#',
        '#...X.......=====.......X...#',
        '#..##.......=====.......##..#',
        '#...........................#',
        '#...C...#.....D.....#...C...#',
        '#.......#.....W.....#.......#',
        '#...C...#...........#...C...#',
        '#...........................#',
        '#..##.......=====.......##..#',
        '#...X.......=====.......X...#',
        '#...........................#',
        '#..##...###.......###...##..#',
        '#F....=...C.......C...=....O#',
        '#############################'
      ]
    },
    {
      id: 7,
      world: 'ice',
      name: 'Glacier Outpost',
      reward: 240,
      parTime: 105,
      map: [
        '###########################',
        '#P...=...C.......C...=...N#',
        '#..##..===.......===..##..#',
        '#.........................#',
        '#....X.......F.......X....#',
        '#..~~...###.....###...~~..#',
        '#..~~.................~~..#',
        '#...C........D........C...#',
        '#..~~.................~~..#',
        '#..~~...###.....###...~~..#',
        '#....X.......3.......X....#',
        '#.........................#',
        '#..##..===.......===..##..#',
        '#O...=.......6.......=...C#',
        '###########################'
      ]
    },
    {
      id: 8,
      world: 'ice',
      name: 'Frozen Bunker',
      reward: 280,
      parTime: 115,
      map: [
        '###########################',
        '#P...=....2.....3....=....#',
        '#..#...#####===#####...#..#',
        '#..#..K...X.....X...K..#..#',
        '#......###..===..###......#',
        '#.........................#',
        '#...C....7.......7....C...#',
        '#.........................#',
        '##########GGGGGGG##########',
        '#.........................#',
        '#...=.....M.....M.....=...#',
        '#.........................#',
        '#...5........6........4...#',
        '#......C.....X.....C......#',
        '###########################'
      ]
    },
    {
      id: 9,
      world: 'ice',
      name: 'Subzero Labyrinth',
      reward: 320,
      parTime: 125,
      map: [
        '#############################',
        '#P...=...C....3....C...=...5#',
        '#..#...###..=====..###...#..#',
        '#..#.....................#..#',
        '#......=.....X.....=........#',
        '#....#...###.....###...#....#',
        '#..===#...6...M...6...#===..#',
        '#....#...###.....###...#....#',
        '#...........................#',
        '#......=.....X.....=........#',
        '#..#.....................#..#',
        '#..#...###..=====..###...#..#',
        '#...........................#',
        '#....=....C...8...C....=....#',
        '#...........................#',
        '#4.........................5#',
        '#############################'
      ]
    },
    {
      id: 10,
      world: 'ice',
      name: 'Cryo Reactor Core',
      reward: 370,
      parTime: 135,
      map: [
        '#############################',
        '#P....=...X.......X...=....3#',
        '#..##...~~~.......~~~...##..#',
        '#....6..~~~..===..~~~..6....#',
        '#..===.......7.7.......===..#',
        '#...........................#',
        '#...C....##.......##....C...#',
        '#..===...##...8...##...===..#',
        '#...C....##.......##....C...#',
        '#...........................#',
        '#..===.......===.......===..#',
        '#....5.................5....#',
        '#..##...~~~..X.X..~~~...##..#',
        '#.......~~~.......~~~.......#',
        '#....=....C.......C....=....#',
        '#4.........................8#',
        '#############################'
      ]
    },
    {
      id: 11,
      world: 'ice',
      name: 'Command Fortress',
      reward: 430,
      parTime: 145,
      map: [
        '#############################',
        '#P...=....3.......3....=...K#',
        '#..#...#####.===.#####...#..#',
        '#..#.....X...5.5...X.....#..#',
        '#....C...##.......##...C....#',
        '#K...=...##...8...##...=....#',
        '#........7.........7........#',
        '#...........................#',
        '###########GGGGGGG###########',
        '#...........................#',
        '#...X....=....M....=....X...#',
        '#...........................#',
        '#...6.........8.........6...#',
        '#...........................#',
        '#.....C......4.4......C.....#',
        '#...........................#',
        '#############################'
      ]
    },
    {
      id: 12,
      world: 'ice',
      name: 'Cryo Leviathan Lair',
      isBoss: true,
      reward: 650,
      parTime: 160,
      map: [
        '#############################',
        '#P....=...C.......C...=....6#',
        '#..##...~~~.......~~~...##..#',
        '#...X...~~~..===..~~~...X...#',
        '#............===............#',
        '#...........................#',
        '#...C....##.......##....C...#',
        '#........##...Z...##........#',
        '#...C....##.......##....C...#',
        '#...........................#',
        '#............===............#',
        '#...X...~~~..===..~~~...X...#',
        '#..##...~~~.......~~~...##..#',
        '#...........................#',
        '#.....=.....C...C.....=.....#',
        '#5.........................8#',
        '#############################'
      ]
    },

    // ==========================================
    // WORLD 3: DESERT DUNES & DUNE BASTION (13-18)
    // ==========================================
    {
      id: 13,
      world: 'desert',
      name: 'Mirage Ridge',
      reward: 500,
      parTime: 120,
      map: [
        '###########################',
        '#P...=...C.......C...=...R#',
        '#..##..===.......===..##..#',
        '#.........................#',
        '#....X.......2.......X....#',
        '#..=....###.....###....=..#',
        '#..=.........R.........=..#',
        '#...C........4........C...#',
        '#..=.........R.........=..#',
        '#..=....###.....###....=..#',
        '#....X.......2.......X....#',
        '#.........................#',
        '#..##..===.......===..##..#',
        '#R...=.......R.......=...C#',
        '###########################'
      ]
    },
    {
      id: 14,
      world: 'desert',
      name: 'Sandstone Canyon',
      reward: 560,
      parTime: 130,
      map: [
        '###########################',
        '#P...=...R...C...R...=....#',
        '#..#...#####===#####...#..#',
        '#..#..K...X.....X...K..#..#',
        '#......###..===..###......#',
        '#...R........B........R...#',
        '#...C....3.......3....C...#',
        '#.........................#',
        '##########GGGGGGG##########',
        '#...M.................M...#',
        '#...=.....R.....R.....=...#',
        '#.........................#',
        '#...4........B........5...#',
        '#......C.....X.....C......#',
        '###########################'
      ]
    },
    {
      id: 15,
      world: 'desert',
      name: 'Oasis Stronghold',
      reward: 640,
      parTime: 135,
      map: [
        '#############################',
        '#P...=...C....R....C...=...R#',
        '#..#...#####.~~~.#####...#..#',
        '#..#.....X...~~~...X.....#..#',
        '#....C...##.......##...C....#',
        '#....=...##...7...##...=....#',
        '#........T.........T........#',
        '#......~~~~.......~~~~......#',
        '#......~~~~.......~~~~......#',
        '#...X....=....M....=....X...#',
        '#...........................#',
        '#...5.........R.........5...#',
        '#...........................#',
        '#.....C......B.B......C.....#',
        '#R.........................R#',
        '#############################'
      ]
    },
    {
      id: 16,
      world: 'desert',
      name: 'Sunken Ruins',
      reward: 720,
      parTime: 145,
      map: [
        '#############################',
        '#P..=.....C...X...C.....=..R#',
        '#..##..=======.=======..##..#',
        '#......=.............=......#',
        '#..C...=..##..R..##..=...C..#',
        '#..X...=..#.......#..=...X..#',
        '#..M...=..#...T...#..=...M..#',
        '#..=...=..#.......#..=...=..#',
        '#..=...=..##..R..##..=...=..#',
        '#......=.............=......#',
        '#..##..=======.=======..##..#',
        '#..C......M...B...M......C..#',
        '#R...=....6.......6....=...R#',
        '#############################'
      ]
    },
    {
      id: 17,
      world: 'desert',
      name: 'Dune Bastion Citadel',
      reward: 820,
      parTime: 155,
      map: [
        '#############################',
        '#P...=....R.......R....=...K#',
        '#..#...#####.===.#####...#..#',
        '#..#.....X...T.T...X.....#..#',
        '#....C...##.......##...C....#',
        '#K...=...##...8...##...=....#',
        '#........B.........B........#',
        '#...........................#',
        '###########GGGGGGG###########',
        '#...........................#',
        '#...X....=....M....=....X...#',
        '#...........................#',
        '#...6.........R.........6...#',
        '#...........................#',
        '#.....C......T.T......C.....#',
        '#R.........................R#',
        '#############################'
      ]
    },
    {
      id: 18,
      world: 'desert',
      name: 'Sandstorm Colossus Lair',
      isBoss: true,
      reward: 1100,
      parTime: 175,
      map: [
        '#############################',
        '#P....=...C.......C...=....R#',
        '#..##...~~~.......~~~...##..#',
        '#...X...~~~..===..~~~...X...#',
        '#............===............#',
        '#.....R...............R.....#',
        '#...C....##.......##....C...#',
        '#........##...D...##........#',
        '#...C....##.......##....C...#',
        '#.....T...............T.....#',
        '#............===............#',
        '#...X...~~~..===..~~~...X...#',
        '#..##...~~~.......~~~...##..#',
        '#...........................#',
        '#.....=.....C...C.....=.....#',
        '#5...........B.B...........8#',
        '#############################'
      ]
    },

    // ==========================================
    // WORLD 4: VOLCANIC FOUNDRY & MAGMA CORE (19-24)
    // ==========================================
    {
      id: 19,
      world: 'volcano',
      name: 'Ashfall Outpost',
      reward: 900,
      parTime: 140,
      map: [
        '###########################',
        '#P...=...C.......C...=...F#',
        '#..##..===.......===..##..#',
        '#.........................#',
        '#....X.......4.......X....#',
        '#..~~...###.....###...~~..#',
        '#..~~........F........~~..#',
        '#...C........S........C...#',
        '#..~~........F........~~..#',
        '#..~~...###.....###...~~..#',
        '#....X.......4.......X....#',
        '#.........................#',
        '#..##..===.......===..##..#',
        '#F...=.......F.......=...C#',
        '###########################'
      ]
    },
    {
      id: 20,
      world: 'volcano',
      name: 'Caldera Crossing',
      reward: 980,
      parTime: 145,
      map: [
        '###########################',
        '#P...=...F...C...F...=....#',
        '#..#...#####~~~#####...#..#',
        '#..#..K...X..~~~..X.K..#..#',
        '#......###..~~~~~..###....#',
        '#.........................#',
        '#...C....B.......B....C...#',
        '#.........................#',
        '##########GGGGGGG##########',
        '#.........................#',
        '#...=.....F.....F.....=...#',
        '#.........................#',
        '#...S........S........5...#',
        '#......C.....X.....C......#',
        '###########################'
      ]
    },
    {
      id: 21,
      world: 'volcano',
      name: 'Molten Foundry',
      reward: 1080,
      parTime: 155,
      map: [
        '#############################',
        '#P...=...C....F....C...=...F#',
        '#..#...#####.===.#####...#..#',
        '#..#.....X...S.S...X.....#..#',
        '#....C...##.......##...C....#',
        '#....=...##...7...##...=....#',
        '#........3.........3........#',
        '#......~~~~.......~~~~......#',
        '#......~~~~.......~~~~......#',
        '#...X....=....M....=....X...#',
        '#...........................#',
        '#...5.........F.........5...#',
        '#...........................#',
        '#.....C......B.B......C.....#',
        '#S.........................S#',
        '#############################'
      ]
    },
    {
      id: 22,
      world: 'volcano',
      name: 'Basalt Fortress',
      reward: 1180,
      parTime: 165,
      map: [
        '#############################',
        '#P..=.....C...X...C.....=..F#',
        '#..##..=======.=======..##..#',
        '#......=.............=......#',
        '#..C...=..##..F..##..=...C..#',
        '#..X...=..#.......#..=...X..#',
        '#..M...=..#...S...#..=...M..#',
        '#..=...=..#.......#..=...=..#',
        '#..=...=..##..F..##..=...=..#',
        '#......=.............=......#',
        '#..##..=======.=======..##..#',
        '#..C......M...8...M......C..#',
        '#F...=....7.......7....=...F#',
        '#############################'
      ]
    },
    {
      id: 23,
      world: 'volcano',
      name: 'Obsidian Citadel',
      reward: 1300,
      parTime: 175,
      map: [
        '#############################',
        '#P...=....F.......F....=...K#',
        '#..#...#####.===.#####...#..#',
        '#..#.....X...S.S...X.....#..#',
        '#....C...##.......##...C....#',
        '#K...=...##...8...##...=....#',
        '#........B.........B........#',
        '#...........................#',
        '###########GGGGGGG###########',
        '#...........................#',
        '#...X....=....M....=....X...#',
        '#...........................#',
        '#...6.........F.........6...#',
        '#...........................#',
        '#.....C......T.T......C.....#',
        '#S.........................S#',
        '#############################'
      ]
    },
    {
      id: 24,
      world: 'volcano',
      name: 'Magma Behemoth Lair',
      isBoss: true,
      reward: 1600,
      parTime: 190,
      map: [
        '#############################',
        '#P....=...C.......C...=....F#',
        '#..##...~~~.......~~~...##..#',
        '#...X...~~~..===..~~~...X...#',
        '#............===............#',
        '#.....F...............F.....#',
        '#...C....##.......##....C...#',
        '#........##...V...##........#',
        '#...C....##.......##....C...#',
        '#.....S...............S.....#',
        '#............===............#',
        '#...X...~~~..===..~~~...X...#',
        '#..##...~~~.......~~~...##..#',
        '#...........................#',
        '#.....=.....C...C.....=.....#',
        '#8...........B.B...........8#',
        '#############################'
      ]
    },

    // ==========================================
    // WORLD 5: CYBER MATRIX & APEX VOID (25-30)
    // ==========================================
    {
      id: 25,
      world: 'cyber',
      name: 'Neon Grid Perimeter',
      reward: 1400,
      parTime: 150,
      map: [
        '###########################',
        '#P...=...C.......C...=...E#',
        '#..##..===.......===..##..#',
        '#.........................#',
        '#....X.......6.......X....#',
        '#..=....###.....###....=..#',
        '#..=.........E.........=..#',
        '#...C........8........C...#',
        '#..=.........E.........=..#',
        '#..=....###.....###....=..#',
        '#....X.......6.......X....#',
        '#.........................#',
        '#..##..===.......===..##..#',
        '#E...=.......E.......=...C#',
        '###########################'
      ]
    },
    {
      id: 26,
      world: 'cyber',
      name: 'Data Stream Ambush',
      reward: 1520,
      parTime: 155,
      map: [
        '###########################',
        '#P...=...E...C...E...=....#',
        '#..#...#####===#####...#..#',
        '#..#..K...X.....X...K..#..#',
        '#......###..===..###......#',
        '#...E........B........E...#',
        '#...C....8.......8....C...#',
        '#.........................#',
        '##########GGGGGGG##########',
        '#...M.................M...#',
        '#...=.....E.....E.....=...#',
        '#.........................#',
        '#...S........S........6...#',
        '#......C.....X.....C......#',
        '###########################'
      ]
    },
    {
      id: 27,
      world: 'cyber',
      name: 'Quantum Substation',
      reward: 1650,
      parTime: 165,
      map: [
        '#############################',
        '#P...=...C....E....C...=...E#',
        '#..#...#####.===.#####...#..#',
        '#..#.....X...8.8...X.....#..#',
        '#....C...##.......##...C....#',
        '#....=...##...7...##...=....#',
        '#........6.........6........#',
        '#...........................#',
        '###########GGGGGGG###########',
        '#...X....=....M....=....X...#',
        '#...........................#',
        '#...E.........E.........E...#',
        '#...........................#',
        '#.....C......S.S......C.....#',
        '#8.........................8#',
        '#############################'
      ]
    },
    {
      id: 28,
      world: 'cyber',
      name: 'Neural Labyrinth',
      reward: 1800,
      parTime: 175,
      map: [
        '#############################',
        '#P..=.....C...X...C.....=..E#',
        '#..##..=======.=======..##..#',
        '#......=.............=......#',
        '#..C...=..##..E..##..=...C..#',
        '#..X...=..#.......#..=...X..#',
        '#..M...=..#...8...#..=...M..#',
        '#..=...=..#.......#..=...=..#',
        '#..=...=..##..E..##..=...=..#',
        '#......=.............=......#',
        '#..##..=======.=======..##..#',
        '#..C......M...B...M......C..#',
        '#E...=....6.......6....=...E#',
        '#############################'
      ]
    },
    {
      id: 29,
      world: 'cyber',
      name: 'Apex Gateway Bastion',
      reward: 2000,
      parTime: 185,
      map: [
        '#############################',
        '#P...=....E.......E....=...K#',
        '#..#...#####.===.#####...#..#',
        '#..#.....X...8.8...X.....#..#',
        '#....C...##.......##...C....#',
        '#K...=...##...7...##...=....#',
        '#........S.........S........#',
        '#...........................#',
        '###########GGGGGGG###########',
        '#...........................#',
        '#...X....=....M....=....X...#',
        '#...........................#',
        '#...E.........E.........E...#',
        '#...........................#',
        '#.....C......8.8......C.....#',
        '#B.........................B#',
        '#############################'
      ]
    },
    {
      id: 30,
      world: 'cyber',
      name: 'Apex Overlord Core',
      isBoss: true,
      reward: 2800,
      parTime: 210,
      map: [
        '#############################',
        '#P....=...C.......C...=....E#',
        '#..##...................##..#',
        '#...X...===..===..===...X...#',
        '#............===............#',
        '#.....E...............E.....#',
        '#...C....##.......##....C...#',
        '#........##...A...##........#',
        '#...C....##.......##....C...#',
        '#.....8...............8.....#',
        '#............===............#',
        '#...X...===..===..===...X...#',
        '#..##...................##..#',
        '#...........................#',
        '#.....=.....C...C.....=.....#',
        '#S...........E.E...........S#',
        '#############################'
      ]
    }
  ];

  const CAMPAIGN_WORLDS = [
    { id: 'city',    tabLabel: 'WORLD 1: CITY',     name: 'WORLD 1: CITY SECTOR',     sub: 'Missions 1–6 • Urban Assault',     btnClass: 'btn-gold',   visualBiome: 'city' },
    { id: 'ice',     tabLabel: 'WORLD 2: ICE',      name: 'WORLD 2: ICE SECTOR',      sub: 'Missions 7–12 • Subzero Combat',   btnClass: 'btn-blue',   visualBiome: 'ice' },
    { id: 'desert',  tabLabel: 'WORLD 3: DESERT',   name: 'WORLD 3: DESERT DUNES',    sub: 'Missions 13–18 • Dune Bastion',    btnClass: 'btn-green',  visualBiome: 'desert' },
    { id: 'volcano', tabLabel: 'WORLD 4: VOLCANO',  name: 'WORLD 4: VOLCANO CORE',    sub: 'Missions 19–24 • Magma Foundry',   btnClass: 'btn-red',    visualBiome: 'volcano' },
    { id: 'cyber',   tabLabel: 'WORLD 5: CYBER',    name: 'WORLD 5: CYBER MATRIX',    sub: 'Missions 25–30 • Apex Citadel',    btnClass: 'btn-purple', visualBiome: 'cyber' },
    { id: 'toxic',   tabLabel: 'WORLD 6: TOXIC',    name: 'WORLD 6: TOXIC SWAMP',     sub: 'Missions 31–36 • Mire Outpost',    btnClass: 'btn-green',  visualBiome: 'desert' },
    { id: 'ruins',   tabLabel: 'WORLD 7: RUINS',    name: 'WORLD 7: ANCIENT RUINS',   sub: 'Missions 37–42 • Sunken Temple',   btnClass: 'btn-gold',   visualBiome: 'desert' },
    { id: 'neon',    tabLabel: 'WORLD 8: NEON',     name: 'WORLD 8: NEON DISTRICT',   sub: 'Missions 43–48 • Cyber Streets',   btnClass: 'btn-purple', visualBiome: 'cyber' },
    { id: 'foundry', tabLabel: 'WORLD 9: FOUNDRY',  name: 'WORLD 9: STEEL FOUNDRY',   sub: 'Missions 49–54 • Molten Forge',    btnClass: 'btn-red',    visualBiome: 'volcano' },
    { id: 'abyss',   tabLabel: 'WORLD 10: ABYSS',   name: 'WORLD 10: DEEP ABYSS',     sub: 'Missions 55–60 • Frozen Trench',   btnClass: 'btn-blue',   visualBiome: 'ice' },
    { id: 'canyon',  tabLabel: 'WORLD 11: CANYON',  name: 'WORLD 11: RED CANYON',     sub: 'Missions 61–66 • Scorched Gorge',  btnClass: 'btn-red',    visualBiome: 'desert' },
    { id: 'glacier', tabLabel: 'WORLD 12: GLACIER', name: 'WORLD 12: CRYSTAL GLACIER',sub: 'Missions 67–72 • Frost Spire',     btnClass: 'btn-blue',   visualBiome: 'ice' },
    { id: 'orbital', tabLabel: 'WORLD 13: ORBITAL', name: 'WORLD 13: ORBITAL STATION',sub: 'Missions 73–78 • Low-G Deck',      btnClass: 'btn-purple', visualBiome: 'cyber' },
    { id: 'void',    tabLabel: 'WORLD 14: VOID',    name: 'WORLD 14: VOID CITADEL',   sub: 'Missions 79–84 • Dark Nexus',      btnClass: 'btn-purple', visualBiome: 'cyber' },
    { id: 'omega',   tabLabel: 'WORLD 15: OMEGA',   name: 'WORLD 15: OMEGA CORE',     sub: 'Missions 85–90 • Final Crucible',  btnClass: 'btn-red',    visualBiome: 'volcano' },
    { id: 'magma',       tabLabel: 'WORLD 16: MAGMA',       name: 'WORLD 16: MAGMA RIFT',       sub: 'Missions 91–96 • Caldera Breach',   btnClass: 'btn-red',    visualBiome: 'volcano' },
    { id: 'citadel',     tabLabel: 'WORLD 17: CITADEL',     name: 'WORLD 17: IRON CITADEL',     sub: 'Missions 97–102 • Fortress Wall',   btnClass: 'btn-gold',   visualBiome: 'city' },
    { id: 'frost',       tabLabel: 'WORLD 18: FROST',       name: 'WORLD 18: FROST BASTION',    sub: 'Missions 103–108 • Glacial Keep',   btnClass: 'btn-blue',   visualBiome: 'ice' },
    { id: 'badlands',    tabLabel: 'WORLD 19: BADLANDS',    name: 'WORLD 19: SCORCHED BADLANDS',sub: 'Missions 109–114 • Ash Dunes',      btnClass: 'btn-green',  visualBiome: 'desert' },
    { id: 'quantum',     tabLabel: 'WORLD 20: QUANTUM',     name: 'WORLD 20: QUANTUM GRID',     sub: 'Missions 115–120 • Hyper Matrix',   btnClass: 'btn-purple', visualBiome: 'cyber' },
    { id: 'plasma',      tabLabel: 'WORLD 21: PLASMA',      name: 'WORLD 21: PLASMA REACTOR',   sub: 'Missions 121–126 • Fusion Core',    btnClass: 'btn-red',    visualBiome: 'volcano' },
    { id: 'monolith',    tabLabel: 'WORLD 22: MONOLITH',    name: 'WORLD 22: MONOLITH PEAK',    sub: 'Missions 127–132 • Summit Spire',   btnClass: 'btn-blue',   visualBiome: 'ice' },
    { id: 'wasteland',   tabLabel: 'WORLD 23: WASTELAND',   name: 'WORLD 23: ASH WASTELAND',    sub: 'Missions 133–138 • Ruined Flats',   btnClass: 'btn-green',  visualBiome: 'desert' },
    { id: 'singularity', tabLabel: 'WORLD 24: SINGULARITY', name: 'WORLD 24: SINGULARITY GATE', sub: 'Missions 139–144 • Event Horizon',  btnClass: 'btn-purple', visualBiome: 'cyber' },
    { id: 'eternity',    tabLabel: 'WORLD 25: ETERNITY',    name: 'WORLD 25: ETERNAL CRUCIBLE', sub: 'Missions 145–150 • Apex Trial',     btnClass: 'btn-red',    visualBiome: 'volcano' },
    { id: 'eclipse',     tabLabel: 'WORLD 26: ECLIPSE',     name: 'WORLD 26: ECLIPSE UMBRA',    sub: 'Missions 151–156 • Fog-of-War Hunt', btnClass: 'btn-purple', visualBiome: 'cyber',   fogOfWar: true },
    { id: 'labyrinth',   tabLabel: 'WORLD 27: LABYRINTH',   name: 'WORLD 27: SHADOW LABYRINTH', sub: 'Missions 157–162 • Fog-of-War Hunt', btnClass: 'btn-gold',   visualBiome: 'city',    fogOfWar: true },
    { id: 'mirage',      tabLabel: 'WORLD 28: MIRAGE',      name: 'WORLD 28: PHANTOM MIRAGE',   sub: 'Missions 163–168 • Fog-of-War Hunt', btnClass: 'btn-green',  visualBiome: 'desert',  fogOfWar: true },
    { id: 'catacomb',    tabLabel: 'WORLD 29: CATACOMB',    name: 'WORLD 29: IRON CATACOMBS',   sub: 'Missions 169–174 • Fog-of-War Hunt', btnClass: 'btn-red',    visualBiome: 'volcano', fogOfWar: true },
    { id: 'nebula',      tabLabel: 'WORLD 30: NEBULA',      name: 'WORLD 30: DARK NEBULA',      sub: 'Missions 175–180 • Fog-of-War Hunt', btnClass: 'btn-purple', visualBiome: 'cyber',   fogOfWar: true },
    { id: 'whiteout',    tabLabel: 'WORLD 31: WHITEOUT',    name: 'WORLD 31: ARCTIC WHITEOUT',  sub: 'Missions 181–186 • Fog-of-War Hunt', btnClass: 'btn-blue',   visualBiome: 'ice',     fogOfWar: true },
    { id: 'obsidian',    tabLabel: 'WORLD 32: OBSIDIAN',    name: 'WORLD 32: OBSIDIAN MAZE',    sub: 'Missions 187–192 • Fog-of-War Hunt', btnClass: 'btn-red',    visualBiome: 'volcano', fogOfWar: true },
    { id: 'spectral',    tabLabel: 'WORLD 33: SPECTRAL',    name: 'WORLD 33: SPECTRAL GRID',    sub: 'Missions 193–198 • Fog-of-War Hunt', btnClass: 'btn-purple', visualBiome: 'cyber',   fogOfWar: true },
    { id: 'nexus_zero',  tabLabel: 'WORLD 34: NEXUS ZERO',  name: 'WORLD 34: ZERO-VIS NEXUS',   sub: 'Missions 199–204 • Fog-of-War Hunt', btnClass: 'btn-blue',   visualBiome: 'ice',     fogOfWar: true },
    { id: 'oblivion',    tabLabel: 'WORLD 35: OBLIVION',    name: 'WORLD 35: OBLIVION CORE',    sub: 'Missions 205–210 • Fog-of-War Hunt', btnClass: 'btn-red',    visualBiome: 'volcano', fogOfWar: true }
  ];

  (function appendExtendedWorlds() {
    const mapTemplates = [
      [
        '#############################',
        '#P..=.....C.......C.....=..A#',
        '#..###..===.......===..###..#',
        '#.....X...............X.....#',
        '#..=....##...===...##....=..#',
        '#.......##...E.E...##.......#',
        '#..C.....................C..#',
        '#....===...M.....M...===....#',
        '#............A.A............#',
        '#....===...M.....M...===....#',
        '#..C.....................C..#',
        '#.......##...E.E...##.......#',
        '#..=....##...===...##....=..#',
        '#.....X...............X.....#',
        '#..###..===.......===..###..#',
        '#S..=.....C.......C.....=..B#',
        '#############################'
      ],
      [
        '#############################',
        '#P.......=....C....=.......A#',
        '#..====..=.........=..====..#',
        '#......~~~.........~~~......#',
        '#..C...~~~...E.E...~~~...C..#',
        '#............===............#',
        '#..##..X.............X..##..#',
        '#..##........A.A........##..#',
        '#..##..X.............X..##..#',
        '#............===............#',
        '#..C...~~~...E.E...~~~...C..#',
        '#......~~~.........~~~......#',
        '#..====..=.........=..====..#',
        '#........=....C....=........#',
        '#.....M.......X.......M.....#',
        '#S...........B.B...........E#',
        '#############################'
      ],
      [
        '#############################',
        '#P..C....###.....###....C..A#',
        '#........###..X..###........#',
        '#..====...............====..#',
        '#......M....=====....M......#',
        '#..X......E.......E......X..#',
        '#....##...............##....#',
        '#....##...C..A.A..C...##....#',
        '#....##...............##....#',
        '#..X......E.......E......X..#',
        '#......M....=====....M......#',
        '#..====...............====..#',
        '#........###..X..###........#',
        '#........###.....###........#',
        '#.....B...............B.....#',
        '#S..C...................C..E#',
        '#############################'
      ],
      [
        '#############################',
        '#P....=.......C.......=....E#',
        '#..=..=..###.....###..=..=..#',
        '#........###..M..###........#',
        '#...X...................X...#',
        '#..===....A.......A....===..#',
        '#......C.............C......#',
        '#..##.......=====.......##..#',
        '#..##........B.B........##..#',
        '#..##.......=====.......##..#',
        '#......C.............C......#',
        '#..===....E.......E....===..#',
        '#...X...................X...#',
        '#........###..M..###........#',
        '#..=..=..###.....###..=..=..#',
        '#S....=.......C.......=....A#',
        '#############################'
      ],
      [
        '#############################',
        '#P..=....C....X....C....=..E#',
        '#..###...=.........=...###..#',
        '#......M.............M......#',
        '#..==....##.......##....==..#',
        '#........##..A.A..##........#',
        '#...C...................C...#',
        '#......===...E.E...===......#',
        '#...X........B.B........X...#',
        '#......===...E.E...===......#',
        '#...C...................C...#',
        '#........##..A.A..##........#',
        '#..==....##.......##....==..#',
        '#......M.............M......#',
        '#..###...=.........=...###..#',
        '#S..=....C....X....C....=..Z#',
        '#############################'
      ],
      [
        '#############################',
        '#P....=...C.......C...=....E#',
        '#..##...................##..#',
        '#...X...===..===..===...X...#',
        '#............===............#',
        '#.....E...............E.....#',
        '#...C....##.......##....C...#',
        '#........##...Z...##........#',
        '#...C....##.......##....C...#',
        '#.....A...............A.....#',
        '#............===............#',
        '#...X...===..===..===...X...#',
        '#..##...................##..#',
        '#...........................#',
        '#.....=.....C...C.....=.....#',
        '#S...........B.B...........W#',
        '#############################'
      ]
    ];

    const fogMapTemplates = [
      [
        '#############################',
        '#P....#.......#.......#....A#',
        '#.###.#.#####.#.#####.#.###.#',
        '#...#.....=..Q....=.....#...#',
        '###.#.###.#.#####.#.###.#.###',
        '#...#.#...#...#...#...#.#...#',
        '#.###.#.#####.#.#####.#.###.#',
        '#.....=.......B.......=.....#',
        '#.#####.###.#.#.#.###.#####.#',
        '#.#.....#...#...#...#.....#.#',
        '#.#.###.#.=.#...#.=.#.###.#.#',
        '#...#...#...#...#...#...#...#',
        '###.#.#####.#.#.#.#####.#.###',
        '#...#.......#...#.......#...#',
        '#.###.#####.#.=.#.#####.###.#',
        '#...........#...#..........E#',
        '#############################'
      ],
      [
        '#############################',
        '#P..#.......#...#.......#..A#',
        '#.#.#.#####.#.#.#.#####.#.#.#',
        '#.#.........=.....=.......#.#',
        '#.###.#####.#.###.#.#####.#.#',
        '#...#.#.....#..M..#.....#...#',
        '###.#.#.###.#####.###.#.#.###',
        '#...#...#.....Q.......#.....#',
        '#.#####.#.===..C..===.#.#####',
        '#.......#.............#.....#',
        '###.###.#.#####.#####.#.###.#',
        '#...#...#.....#.#.....#.....#',
        '#.#.#.#######.#.#.#######.#.#',
        '#.#.#.......#.....#.......#.#',
        '#.#.#######.#####.#######.#.#',
        '#.....B.................E...#',
        '#############################'
      ],
      [
        '#############################',
        '#P....#...#.......#...#....B#',
        '#.###.#.#.#.#####.#.#.#.###.#',
        '#...#...#.....=.....#...#...#',
        '###.#####.###.#.###.#####.###',
        '#...#.....#...#...#.....#...#',
        '#.#.#.###.#.#####.#.###.#.#.#',
        '#.#...#...=..A.E..=...#...#.#',
        '#.###.#.#####.#.#####.#.###.#',
        '#.....#....Q..#.......#.....#',
        '###.#####.###.#.###.#####.###',
        '#...#.....#.......#.....#...#',
        '#.#.#.###.#.#####.#.###.#.#.#',
        '#.#...#...#...#...#...#...#.#',
        '#.###.#.#####.#.#####.#.###.#',
        '#.....#.......M.......#.....#',
        '#############################'
      ],
      [
        '#############################',
        '#P..=.....#.......#.....=..E#',
        '#.#######.#.#####.#.#######.#',
        '#.#.......#...#...#.......#.#',
        '#.#.#####.###.#.###.#####.#.#',
        '#...#...#.....#.....#...#...#',
        '###.#.#.#####.#.#####.#.#.###',
        '#...#.#...=..M.A..=...#.#...#',
        '#.#.#.###.#.#####.#.###.#.#.#',
        '#.#....Q..#...#...#..Q....#.#',
        '#.###.#####.#.#.#.#####.###.#',
        '#.....#.....#...#.....#.....#',
        '#.###.#.#####.#.#####.#.###.#',
        '#.#...#...#...#...#...#...#.#',
        '#.#.#####.#.#####.#.#####.#.#',
        '#.........#...B...#.........#',
        '#############################'
      ],
      [
        '#############################',
        '#P..#.........#.........#..Z#',
        '#.#.#.#######.#.#######.#.#.#',
        '#.#.....=.....#.....=.....#.#',
        '#.#####.#.#########.#.#####.#',
        '#.....#.#.....#.....#.#.....#',
        '###.#.#.#####.#.#####.#.#.###',
        '#...#...=...#..A..#...=...#.#',
        '#.#########.###.###.#######.#',
        '#.....#....Q..#...Q...#.....#',
        '#.###.#.#####.#.#####.#.###.#',
        '#...#.#.....#...#.....#.#...#',
        '###.#.#####.#.###.#.#####.###',
        '#...#.......#..M..#.......#.#',
        '#.#.#########.#.#.#########.#',
        '#.#...........B...........E.#',
        '#############################'
      ],
      [
        '#############################',
        '#P....#.......#.......#....B#',
        '#.###.#.#####.#.#####.#.###.#',
        '#...#.....=..Q....=.....#...#',
        '###.#.###.#########.###.#.###',
        '#...#.#.......#.......#.#...#',
        '#.###.#.#####.#.#####.#.###.#',
        '#.....=..A....Z....E..=.....#',
        '#.#####.###.#.#.#.###.#####.#',
        '#.#.....#...#...#...#.....#.#',
        '#.#.###.#.###...###.#.###.#.#',
        '#...#...#.....Q.....#...#...#',
        '###.#.#####.#####.#####.#.###',
        '#...#.......#...#.......#...#',
        '#.###.#####.#.=.#.#####.###.#',
        '#...........#...#..........W#',
        '#############################'
      ]
    ];

    const worldMissionNames = {
      toxic:   ['Sludge Perimeter', 'Acid Crossing', 'Biohazard Depot', 'Containment Breach', 'Bile Fortress', 'Plague Leviathan'],
      ruins:   ['Sandstone Gate', 'Sunken Courtyard', 'Relic Vault', 'Obelisk Watch', 'Sanctum Siege', 'Ancient Guardian'],
      neon:    ['Neon Alley', 'Holo Plaza', 'Synth Overpass', 'Gridlock Sector', 'Mainframe Tower', 'Chrome Warlord'],
      foundry: ['Slag Channel', 'Smelter Yard', 'Blast Furnace', 'Ingot Bastion', 'Crucible Line', 'Molten Colossus'],
      abyss:   ['Trench Rim', 'Abyssal Drift', 'Pressure Lock', 'Dark Fissure', 'Subzero Vault', 'Abyssal Dreadnought'],
      canyon:  ['Gorge Entry', 'Red Mesa', 'Canyon Bottleneck', 'Dust Stronghold', 'Rift Citadel', 'Canyon Tyrant'],
      glacier: ['Frost Ridge', 'Crystal Cavern', 'Glacial Bridge', 'Shattered Spire', 'Permafrost Keep', 'Glacier Sovereign'],
      orbital: ['Docking Bay', 'Solar Array', 'Zero-G Corridor', 'Reactor Ring', 'Command Deck', 'Orbital Dreadnought'],
      void:    ['Void Threshold', 'Shadow Rift', 'Null Bastion', 'Entropy Hall', 'Dark Nexus', 'Void Overlord'],
      omega:   ['Outer Ring', 'Crucible Gate', 'Apex Gauntlet', 'Titan Bastion', 'Omega Sanctum', 'Omega Singularity'],
      magma:       ['Caldera Rim', 'Lava Viaduct', 'Basalt Gate', 'Pyroclast Yard', 'Obsidian Vault', 'Magma Behemoth'],
      citadel:     ['Outer Bastion', 'Steel Rampart', 'Artillery Court', 'Bunker Line', 'Command Keep', 'Citadel Warden'],
      frost:       ['Ice Shelf', 'Blizzard Pass', 'Frozen Gate', 'Rime Citadel', 'Cryo Spire', 'Frost Monarch'],
      badlands:    ['Cinder Flats', 'Dust Ravine', 'Scorched Outpost', 'Sirocco Fort', 'Mirage Keep', 'Badlands Warlord'],
      quantum:     ['Data Trench', 'Logic Gate', 'Pulse Array', 'Vector Core', 'Quantum Nexus', 'Quantum Sovereign'],
      plasma:      ['Coolant Bay', 'Ion Conduit', 'Reactor Chamber', 'Arc Bastion', 'Fusion Vault', 'Plasma Titan'],
      monolith:    ['Base Camp', 'Ridge Line', 'Pillar Crossing', 'Summit Gate', 'Sky Fortress', 'Monolith Prime'],
      wasteland:   ['Fallout Border', 'Scrap Trench', 'Crater Basin', 'Rust Bastion', 'Ash Citadel', 'Wasteland Tyrant'],
      singularity: ['Gravity Well', 'Photon Bridge', 'Warp Conduit', 'Horizon Keep', 'Void Anchor', 'Singularity Core'],
      eternity:    ['Trial Gate', 'Iron Gauntlet', 'Apex Arena', 'Dominion Hall', 'Eternal Throne', 'Eternal Emperor'],
      eclipse:     ['Umbra Entry', 'Blind Corridor', 'Shadow Junction', 'Crescent Watch', 'Penumbra Vault', 'Eclipse Stalker'],
      labyrinth:   ['Maze Threshold', 'Twisted Hall', 'Mirror Corner', 'Deadlock Wing', 'Minotaur Keep', 'Labyrinth Warden'],
      mirage:      ['Dust Veil', 'False Horizon', 'Silent Dunes', 'Shifting Hall', 'Phantom Oasis', 'Mirage Sovereign'],
      catacomb:    ['Crypt Gate', 'Ash Passage', 'Sunken Vault', 'Torch Corridor', 'Iron Ossuary', 'Catacomb Tyrant'],
      nebula:      ['Starless Rim', 'Dark Filament', 'Ion Fog', 'Sensor Blindspot', 'Nebula Heart', 'Nebula Phantom'],
      whiteout:    ['Snow Blind', 'Frost Corridor', 'Blizzard Maze', 'Ice Cavern', 'Zero Visibility', 'Whiteout Apex'],
      obsidian:    ['Black Glass', 'Basalt Turn', 'Rift Maze', 'Magma Shadow', 'Obsidian Sanctum', 'Obsidian Lord'],
      spectral:    ['Ghost Grid', 'Phase Alley', 'Echo Chamber', 'Static Fog', 'Spectral Core', 'Spectral Overlord'],
      nexus_zero:  ['Zero Signal', 'Dark Node', 'Blind Relay', 'Cryo Grid', 'Null Sector', 'Nexus Zero'],
      oblivion:    ['Edge of Night', 'Abyssal Maze', 'Hollow Bastion', 'Final Fog', 'Oblivion Gate', 'Oblivion Emperor']
    };

    const newWorldIds = [
      'toxic', 'ruins', 'neon', 'foundry', 'abyss', 'canyon', 'glacier', 'orbital', 'void', 'omega',
      'magma', 'citadel', 'frost', 'badlands', 'quantum', 'plasma', 'monolith', 'wasteland', 'singularity', 'eternity',
      'eclipse', 'labyrinth', 'mirage', 'catacomb', 'nebula', 'whiteout', 'obsidian', 'spectral', 'nexus_zero', 'oblivion'
    ];
    let nextId = 31;
    for (let wIdx = 0; wIdx < newWorldIds.length; wIdx++) {
      const wId = newWorldIds[wIdx];
      const names = worldMissionNames[wId];
      const isFogWorld = wIdx >= 20;
      // Enemy tiers scale up smoothly across Worlds 6..35 (Fog worlds use mobile high-tier hunters)
      const newPoolCycle = ['F', 'D', 'O', 'N'];
      const poolA = isFogWorld ? (wIdx < 24 ? '6' : '8') : (wIdx % 2 === 0 ? newPoolCycle[wIdx % 4] : (wIdx < 3 ? '5' : (wIdx < 7 ? '6' : '7')));
      const poolB = isFogWorld ? '8' : (wIdx % 3 === 0 ? 'D' : (wIdx < 2 ? '6' : (wIdx < 6 ? '7' : '8')));
      const poolE = isFogWorld ? (wIdx < 23 ? '6' : '8') : (wIdx % 2 === 1 ? newPoolCycle[(wIdx + 1) % 4] : (wIdx < 4 ? '6' : '8'));
      const poolS = isFogWorld ? '8' : (wIdx % 3 === 1 ? 'N' : (wIdx < 5 ? '5' : '7'));
      const bossChar = wIdx % 2 === 0 ? 'W' : 'Z';

      for (let m = 0; m < 6; m++) {
        const isBoss = m === 5;
        const tpl = isFogWorld ? fogMapTemplates[m] : mapTemplates[m];
        const map = tpl.map(row =>
          row.replace(/A/g, poolA)
             .replace(/B/g, poolB)
             .replace(/E/g, poolE)
             .replace(/S/g, poolS)
             .replace(/Z/g, isBoss ? bossChar : poolB)
             .replace(/W/g, bossChar)
        );
        const enemyScale = isFogWorld
          ? +(1.55 + (wIdx - 20) * 0.14 + m * 0.06).toFixed(2)
          : +(1.15 + wIdx * 0.24 + m * 0.04).toFixed(2);
        // Raw reward (halved at victory to 50%): scaled so Worlds 1..15 total >= ~100,000 coins
        const rawReward = Math.round((1600 + wIdx * 360 + m * 140) * (isBoss ? 1.35 : 1.0) * (isFogWorld ? 1.25 : 1.0));
        LEVELS.push({
          id: nextId++,
          world: wId,
          name: names[m],
          isBoss,
          fogOfWar: isFogWorld,
          enemyScale,
          reward: rawReward,
          parTime: (isFogWorld ? 160 : 130) + wIdx * 5 + m * 10,
          map
        });
      }
    }

    // Diversify campaign map layouts per world/level while guaranteeing spawn clearance & key/enemy reachability
    const SOLID_IMPASSABLE = new Set(['#', '~', 'G']);
    const BLOCK_CHARS = new Set(['#', '=', 'C', 'X', '~']);
    const isSpecialActor = (ch) => ch === 'P' || ch === 'K' || ch === 'M' || ch === 'G' || (/[1-9A-Z]/.test(ch) && !BLOCK_CHARS.has(ch));

    function flipGrid(grid, flipX, flipY) {
      const H = grid.length;
      const W = grid[0].length;
      const out = Array.from({ length: H }, (_, r) => {
        const sr = flipY ? (H - 1 - r) : r;
        const row = new Array(W);
        for (let c = 0; c < W; c++) {
          const sc = flipX ? (W - 1 - c) : c;
          row[c] = grid[sr][sc];
        }
        return row;
      });
      return out;
    }

    function clearSpawnPads(grid) {
      const H = grid.length, W = grid[0].length;
      for (let r = 1; r < H - 1; r++) {
        for (let c = 1; c < W - 1; c++) {
          const ch = grid[r][c];
          if (ch === 'P' || ch === 'K' || (/[1-9A-Z]/.test(ch) && !BLOCK_CHARS.has(ch) && ch !== 'G')) {
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (dr === 0 && dc === 0) continue;
                const nr = r + dr, nc = c + dc;
                if (nr <= 0 || nr >= H - 1 || nc <= 0 || nc >= W - 1) continue;
                if (!isSpecialActor(grid[nr][nc])) {
                  grid[nr][nc] = '.';
                }
              }
            }
          }
        }
      }
    }

    function bfsReachable(grid, startR, startC, passGate) {
      const H = grid.length, W = grid[0].length;
      const vis = Array.from({ length: H }, () => new Uint8Array(W));
      const q = [[startR, startC]];
      vis[startR][startC] = 1;
      let head = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      while (head < q.length) {
        const [r, c] = q[head++];
        for (const [dr, dc] of dirs) {
          const nr = r + dr, nc = c + dc;
          if (nr <= 0 || nr >= H - 1 || nc <= 0 || nc >= W - 1 || vis[nr][nc]) continue;
          const ch = grid[nr][nc];
          if (ch === '#' || ch === '~' || (!passGate && ch === 'G')) continue;
          vis[nr][nc] = 1;
          q.push([nr, nc]);
        }
      }
      return vis;
    }

    function validateAndRepairMap(grid) {
      const H = grid.length, W = grid[0].length;
      let pR = -1, pC = -1;
      const keys = [];
      const enemies = [];
      for (let r = 0; r < H; r++) {
        for (let c = 0; c < W; c++) {
          const ch = grid[r][c];
          if (ch === 'P') { pR = r; pC = c; }
          else if (ch === 'K') keys.push([r, c]);
          else if (/[1-9A-Z]/.test(ch) && !BLOCK_CHARS.has(ch) && ch !== 'G' && ch !== 'M') enemies.push([r, c]);
        }
      }
      if (pR < 0) return false;
      clearSpawnPads(grid);

      // 1) All keys must be reachable without passing through 'G'
      const visNoGate = bfsReachable(grid, pR, pC, false);
      for (const [kr, kc] of keys) {
        if (!visNoGate[kr][kc]) return false;
      }

      // 2) All enemies must be reachable (passing through 'G' only if keys exist)
      const vis = keys.length > 0 ? bfsReachable(grid, pR, pC, true) : visNoGate;
      for (const [er, ec] of enemies) {
        if (!vis[er][ec]) {
          // Carve a safe corridor from (pR, pC) to (er, ec) without touching 'G' or other actors
          let cr = er, cc = ec;
          while (cr !== pR || cc !== pC) {
            if (cr !== pR) cr += (pR > cr ? 1 : -1);
            else if (cc !== pC) cc += (pC > cc ? 1 : -1);
            if (cr > 0 && cr < H - 1 && cc > 0 && cc < W - 1) {
              const cur = grid[cr][cc];
              if (!isSpecialActor(cur) && (cur === '#' || cur === '~')) {
                grid[cr][cc] = '.';
              }
            }
          }
        }
      }
      return true;
    }

    function diversifyCampaignMap(lvl, worldIdx, missionIdx) {
      const origGrid = lvl.map.map((row) => row.split(''));
      const H = origGrid.length;
      const W = origGrid[0].length;
      const hasGateOrKey = origGrid.some((row) => row.some((ch) => ch === 'G' || ch === 'K'));

      const flipX = ((worldIdx + missionIdx) % 2) === 1;
      const flipY = ((worldIdx * 3 + missionIdx) % 4) >= 2;
      const mirrored = flipGrid(origGrid, flipX, flipY);

      // Keep Level 1 clean intro & preserve Gate/Key vault puzzles (only mirror + light cover swap)
      if ((worldIdx === 0 && missionIdx === 0) || hasGateOrKey) {
        if (validateAndRepairMap(mirrored)) {
          lvl.map = mirrored.map((row) => row.join(''));
        }
        return;
      }

      // Build varied interior architecture while preserving all actors (P, K, M, enemies)
      const grid = mirrored.map((row) => row.slice());
      for (let r = 1; r < H - 1; r++) {
        for (let c = 1; c < W - 1; c++) {
          if (!isSpecialActor(grid[r][c])) grid[r][c] = '.';
        }
      }
      const setTile = (r, c, ch) => {
        if (r > 0 && r < H - 1 && c > 0 && c < W - 1 && !isSpecialActor(grid[r][c])) {
          grid[r][c] = ch;
        }
      };

      const midR = Math.floor(H / 2);
      const midC = Math.floor(W / 2);
      const arch = lvl.isBoss ? 7 : ((worldIdx * 5 + missionIdx) % 7);

      if (arch === 0) {
        // Diagonal Twin-Bastions
        for (let dc = -4; dc <= 4; dc++) {
          setTile(4, midC - 4 + dc, Math.abs(dc) === 2 ? '=' : '#');
          setTile(H - 5, midC + 4 - dc, Math.abs(dc) === 2 ? '=' : '#');
        }
        for (let dr = 4; dr <= 7; dr++) {
          setTile(dr, midC - 4, '#');
          setTile(H - 1 - dr, midC + 4, '#');
        }
        setTile(midR, midC, 'X');
        setTile(midR - 1, midC - 2, 'C');
        setTile(midR + 1, midC + 2, 'C');
      } else if (arch === 1) {
        // Central Citadel with 4 breachable brick gates
        const r1 = Math.max(3, midR - 3), r2 = Math.min(H - 4, midR + 3);
        const c1 = Math.max(5, midC - 5), c2 = Math.min(W - 6, midC + 5);
        for (let c = c1; c <= c2; c++) {
          setTile(r1, c, Math.abs(c - midC) <= 1 ? '=' : '#');
          setTile(r2, c, Math.abs(c - midC) <= 1 ? '=' : '#');
        }
        for (let r = r1; r <= r2; r++) {
          setTile(r, c1, Math.abs(r - midR) <= 1 ? '=' : '#');
          setTile(r, c2, Math.abs(r - midR) <= 1 ? '=' : '#');
        }
        setTile(2, 4, 'C'); setTile(H - 3, 4, 'C');
        setTile(2, W - 5, 'C'); setTile(H - 3, W - 5, 'C');
        setTile(midR, midC - 2, 'X'); setTile(midR, midC + 2, 'X');
      } else if (arch === 2) {
        // Serpentine S-Bends
        const cols = [Math.floor(W * 0.28), midC, Math.floor(W * 0.72)];
        cols.forEach((col, i) => {
          const fromTop = (i + worldIdx) % 2 === 0;
          const rStart = fromTop ? 1 : 4;
          const rEnd = fromTop ? H - 5 : H - 2;
          for (let r = rStart; r <= rEnd; r++) {
            setTile(r, col, (r === midR || r === midR - 1) ? '=' : '#');
          }
          setTile(fromTop ? H - 3 : 2, col, 'X');
        });
        setTile(midR, Math.floor(W * 0.16), 'C');
        setTile(midR, Math.floor(W * 0.84), 'C');
      } else if (arch === 3) {
        // Canal & Bridges
        const cLeft = midC - 4, cRight = midC + 4;
        for (let r = 1; r < H - 1; r++) {
          const isBridge = (r >= 2 && r <= 3) || (r >= midR - 1 && r <= midR + 1) || (r >= H - 4 && r <= H - 3);
          if (!isBridge) {
            setTile(r, cLeft, '~');
            setTile(r, cRight, '~');
          } else if (r === midR) {
            setTile(r, cLeft, '=');
            setTile(r, cRight, '=');
          }
        }
        setTile(midR - 2, midC, '#');
        setTile(midR + 2, midC, '#');
        setTile(midR, midC, 'X');
      } else if (arch === 4) {
        // Pillbox Crossroads
        const boxes = [[3, 5], [3, W - 7], [H - 5, 5], [H - 5, W - 7]];
        for (const [br, bc] of boxes) {
          setTile(br, bc, '#'); setTile(br, bc + 1, '=');
          setTile(br + 1, bc, '='); setTile(br + 1, bc + 1, '#');
        }
        setTile(midR, midC - 1, '#'); setTile(midR, midC + 1, '#');
        setTile(midR - 1, midC, 'X'); setTile(midR + 1, midC, 'X');
        setTile(2, midC, 'C'); setTile(H - 3, midC, 'C');
      } else if (arch === 5) {
        // Urban Rubble Grid
        for (let r = 3; r < H - 3; r += 3) {
          for (let c = 4; c < W - 4; c += 5) {
            const wallCh = ((r + c + worldIdx) % 3 === 0) ? '=' : '#';
            setTile(r, c, wallCh);
            setTile(r, c + 1, '=');
            if ((r + c) % 2 === 0) setTile(r + 1, c, 'C');
          }
        }
        setTile(midR, midC, 'X');
      } else if (arch === 6) {
        // Split Trench with flanking water pools
        for (let c = 3; c < W - 3; c++) {
          const isGap = Math.abs(c - midC) <= 2 || c <= 5 || c >= W - 6;
          if (!isGap) {
            setTile(midR, c, (c % 3 === 0) ? '=' : '#');
          }
        }
        for (let r = midR - 2; r <= midR + 2; r++) {
          setTile(r, 4, '~');
          setTile(r, W - 5, '~');
        }
        setTile(midR - 2, midC, 'X');
        setTile(midR + 2, midC, 'X');
      } else {
        // Boss Arena: 4 tactical cover pillars + outer destructible flanks
        const pr = Math.max(3, Math.floor(H * 0.28));
        const pc = Math.max(5, Math.floor(W * 0.25));
        for (const [r, c] of [[pr, pc], [pr, W - 1 - pc], [H - 1 - pr, pc], [H - 1 - pr, W - 1 - pc]]) {
          setTile(r, c, '#'); setTile(r, c + 1, '#');
          setTile(r + 1, c, '='); setTile(r + 1, c + 1, '=');
        }
        setTile(midR, Math.max(3, pc - 2), '#'); setTile(midR, Math.min(W - 4, W - 1 - pc + 2), '#');
        setTile(midR, 3, 'C'); setTile(midR, W - 4, 'C');
        setTile(2, midC, 'X'); setTile(H - 3, midC, 'X');
      }

      if (validateAndRepairMap(grid)) {
        lvl.map = grid.map((row) => row.join(''));
      } else if (validateAndRepairMap(mirrored)) {
        lvl.map = mirrored.map((row) => row.join(''));
      }
    }

    // Normalize campaign enemy counts (~4-6 enemies per level) and scale stats + AI logic progressively across Worlds 1-35
    const BOSS_CHARS = new Set(['W', 'Z', 'D', 'V', 'A']);
    for (let idx = 0; idx < LEVELS.length; idx++) {
      const lvl = LEVELS[idx];
      const worldIdx = Math.floor(idx / 6); // 0..34
      const missionIdx = idx % 6;           // 0..5
      diversifyCampaignMap(lvl, worldIdx, missionIdx);
      const isBoss = !!lvl.isBoss;
      const targetMax = worldIdx === 0 && missionIdx < 2 ? (3 + missionIdx) : (isBoss ? (worldIdx < 5 ? 2 : 4) : (worldIdx < 3 ? 5 : 6));

      // Collect all enemy coordinates in map
      const enemies = [];
      let pPos = [1.5, 1.5];
      for (let r = 0; r < lvl.map.length; r++) {
        for (let c = 0; c < lvl.map[r].length; c++) {
          const ch = lvl.map[r][c];
          if (ch === 'P') pPos = [c, r];
          else if (/[1-9A-Z]/.test(ch) && ch !== 'P' && ch !== 'C' && ch !== 'X' && ch !== 'G' && ch !== 'K' && ch !== 'M') {
            enemies.push({ r, c, ch, isBoss: BOSS_CHARS.has(ch), isScout: ch === 'Q' });
          }
        }
      }

      const origCoins = enemies.reduce((sum, e) => sum + ((ENEMIES[e.ch] && ENEMIES[e.ch].coins) || 0), 0);
      let keptCoins = origCoins;

      if (enemies.length > targetMax) {
        // Keep bosses, at least one Scout if fogOfWar, and evenly spaced enemies farthest from player
        const keep = new Set();
        enemies.forEach((e, i) => { if (e.isBoss) keep.add(i); });
        if (lvl.fogOfWar) {
          const scIdx = enemies.findIndex((e) => e.isScout);
          if (scIdx >= 0) keep.add(scIdx);
        }
        const remaining = enemies
          .map((e, i) => ({ i, d: Math.hypot(e.c - pPos[0], e.r - pPos[1]) }))
          .filter((x) => !keep.has(x.i))
          .sort((a, b) => b.d - a.d);
        // Pick evenly across sorted distances so enemies aren't all clustered in one corner
        const need = Math.max(0, targetMax - keep.size);
        for (let k = 0; k < need && remaining.length > 0; k++) {
          const pickIdx = Math.min(remaining.length - 1, Math.floor((k * remaining.length) / Math.max(1, need)));
          keep.add(remaining.splice(pickIdx, 1)[0].i);
        }
        const grid = lvl.map.map((row) => row.split(''));
        keptCoins = 0;
        enemies.forEach((e, i) => {
          if (!keep.has(i)) grid[e.r][e.c] = '.';
          else keptCoins += (ENEMIES[e.ch] && ENEMIES[e.ch].coins) || 0;
        });
        lvl.map = grid.map((row) => row.join(''));
      }

      // Smooth stat, coin & AI logic progression across Worlds 1..35 (balanced for no-grind progression)
      const prog = worldIdx / 34; // 0.0 -> 1.0
      const progCoin = 1.10 + prog * 2.0 + (missionIdx / 5) * 0.15;
      const exactCoinRatio = keptCoins > 0 ? (origCoins / keptCoins) : 1.0;
      lvl.coinScale = +Math.max(1.10, (0.60 * exactCoinRatio + 0.40 * progCoin)).toFixed(2);
      if (worldIdx === 0) {
        lvl.enemyScale = +(0.45 + missionIdx * 0.025).toFixed(2);
      } else if (worldIdx < 5) {
        lvl.enemyScale = +(0.60 + (worldIdx - 1) * 0.065 + missionIdx * 0.012).toFixed(2);
      } else if (worldIdx < 25) {
        lvl.enemyScale = +(0.90 + (worldIdx - 5) * 0.056 + missionIdx * 0.014).toFixed(2);
      } else {
        // Fog of War worlds (26..35): strictly harder than W25
        lvl.enemyScale = +(2.15 + (worldIdx - 25) * 0.09 + missionIdx * 0.018).toFixed(2);
      }
      lvl.aiTier = +(0.05 + prog * 0.95).toFixed(2);
    }
  })();

  const SURVIVAL_MAP = [
    '#############################',
    '#...........................#',
    '#..=.....C.........C.....=..#',
    '#..#..###...........###..#..#',
    '#....X.......===.......X....#',
    '#...........................#',
    '#..=...~.....=.=.....~...=..#',
    '#..C.....................C..#',
    '#.............P.............#',
    '#..C.....................C..#',
    '#..=...~.....=.=.....~...=..#',
    '#...........................#',
    '#....X.......===.......X....#',
    '#..#..###...........###..#..#',
    '#..=.....C.........C.....=..#',
    '#...........................#',
    '#############################'
  ];

  const SURVIVAL_ENEMY_SPAWNS = [
    [1.5, 1.5],
    [27.5, 1.5],
    [1.5, 15.5],
    [27.5, 15.5],
    [14.5, 1.5],
    [14.5, 15.5],
    [1.5, 8.5],
    [27.5, 8.5]
  ];

  const SURVIVAL_MAP_DEF = {
    id: 'survival_arena',
    name: 'Survival Arena',
    biome: 'city',
    map: SURVIVAL_MAP,
    enemySpawns: SURVIVAL_ENEMY_SPAWNS
  };

  const TRIAL_MAP = [
    '####################################################', // 0
    '#..................................................#', // 1
    '#..####..==..####..==..........==..........X....C..#', // 2  NW Tight Labyrinth | NE Open Range
    '#..#......C.....#..............##..................#', // 3
    '#..#..===...==..#..===..................##....===..#', // 4
    '#.....#.....#..........==......C...................#', // 5
    '#..==.#..C..#..==..............==..........==......#', // 6
    '#..#...........#...##....##..........##........X...#', // 7
    '#..#.====..===.#.........##..........##............#', // 8
    '#......C............==.....................C.......#', // 9
    '#..##.....##...===............====....##...........#', // 10
    '#..................................................#', // 11  Blend Zone North
    '#......===......C.......##....##.......===.....==..#', // 12
    '#..C....................##....##...................#', // 13
    '#..........##......===..............===......##....#', // 14
    '#....X.......................................##....#', // 15
    '#..........===..............P..............===.....#', // 16  Central Crossroads Hub
    '#..................................................#', // 17
    '#..........===..............................===....#', // 18
    '#....C..................##....##...................#', // 19
    '#..........##...........##....##......##...........#', // 20
    '#......===.................................X.......#', // 21
    '#..................................................#', // 22  Blend Zone South
    '#..C...==....C....===..........##.....~~~.....===..#', // 23
    '#......==......................##.....~~~..........#', // 24  SW Crate Yard | SE Canal Bridges
    '#..==......X......==.....==...........~~~....C.....#', // 25
    '#......##.....##...............==..................#', // 26
    '#..C...##.....##..C......##..........##....==......#', // 27
    '#........................##....===...##............#', // 28
    '#..===....C.......===..........~~~...........X.....#', // 29
    '#.............X................~~~....===..........#', // 30
    '#..C...===.........==....C.....~~~...........##....#', // 31
    '#......##.....##...............==......C.....##....#', // 32
    '#..................................................#', // 33
    '#..................................................#', // 34
    '####################################################'  // 35
  ];

  const TRIAL_MAP_DEF = {
    id: 'trial_arena',
    name: 'Proving Grounds',
    biome: 'city',
    map: TRIAL_MAP,
    enemySpawns: [
      // NW Tight Labyrinth
      [6.5, 3.5],
      [13.5, 5.5],
      [5.5, 9.5],
      [17.5, 3.5],
      // NE Open Range
      [34.5, 3.5],
      [44.5, 5.5],
      [29.5, 9.5],
      [46.5, 10.5],
      // Central & Mid Flanks
      [4.5, 17.5],
      [46.5, 17.5],
      [25.5, 10.5],
      [25.5, 22.5],
      // SW Crate Yard
      [4.5, 24.5],
      [14.5, 24.5],
      [9.5, 30.5],
      [19.5, 33.5],
      // SE Canal & Bridges
      [33.5, 26.5],
      [45.5, 27.5],
      [34.5, 33.5],
      [46.5, 33.5]
    ]
  };

  const DUEL_MAP = [
    '#############################',
    '#...........................#',
    '#....=....C.......C....=....#',
    '#..##..###....X....###..##..#',
    '#....X.......===.......X....#',
    '#...........................#',
    '#..=...~.............~...=..#',
    '#..C.........===.........C..#',
    '#.1.......................2.#',
    '#..C.........===.........C..#',
    '#..=...~.............~...=..#',
    '#...........................#',
    '#....X.......===.......X....#',
    '#..##..###....X....###..##..#',
    '#....=....C.......C....=....#',
    '#...........................#',
    '#############################'
  ];

  const COOP_MAP = [
    '#############################',
    '#...........................#',
    '#....=....C.......C....=....#',
    '#..##..###.........###..##..#',
    '#....X..~~~..===..~~~..X....#',
    '#.......~~~.......~~~.......#',
    '#..=...................=....#',
    '#..C.........===.........C..#',
    '#.........1..===..2.........#',
    '#..C.........===.........C..#',
    '#..=...................=....#',
    '#.......~~~.......~~~.......#',
    '#....X..~~~..===..~~~..X....#',
    '#..##..###.........###..##..#',
    '#....=....C.......C....=....#',
    '#...........................#',
    '#############################'
  ];

  function buildColossalMap() {
    const cols = 95;
    const rows = 55;
    const grid = Array.from({ length: rows }, () => new Array(cols).fill('.'));

    // Perimeter steel fortress walls
    for (let c = 0; c < cols; c++) {
      grid[0][c] = '#';
      grid[rows - 1][c] = '#';
    }
    for (let r = 0; r < rows; r++) {
      grid[r][0] = '#';
      grid[r][cols - 1] = '#';
    }

    // Central Grand River at cols 46, 47, 48 with 3 wide bridge crossings
    for (let r = 1; r < rows - 1; r++) {
      const isBridge = (r >= 10 && r <= 14) || (r >= 25 && r <= 29) || (r >= 40 && r <= 44);
      if (!isBridge) {
        grid[r][46] = '~';
        grid[r][47] = '~';
        grid[r][48] = '~';
      }
    }

    // Bridge guard towers (steel pillars)
    for (const br of [9, 15, 24, 30, 39, 45]) {
      grid[br][45] = '#';
      grid[br][49] = '#';
    }

    // Western Red Fortress Base (cols 4..16, rows 22..32)
    for (let r = 22; r <= 32; r++) {
      if (r === 22 || r === 32) {
        for (let c = 4; c <= 16; c++) grid[r][c] = '=';
      }
      grid[r][16] = '=';
    }
    grid[27][16] = '.';
    grid[22][4] = '#'; grid[32][4] = '#'; grid[22][16] = '#'; grid[32][16] = '#';
    grid[25][6] = 'C'; grid[29][6] = 'C'; grid[27][6] = 'X'; grid[27][12] = 'C';

    // Eastern Blue Fortress Base (cols 78..90, rows 22..32)
    for (let r = 22; r <= 32; r++) {
      if (r === 22 || r === 32) {
        for (let c = 78; c <= 90; c++) grid[r][c] = '=';
      }
      grid[r][78] = '=';
    }
    grid[27][78] = '.';
    grid[22][78] = '#'; grid[32][78] = '#'; grid[22][90] = '#'; grid[32][90] = '#';
    grid[25][88] = 'C'; grid[29][88] = 'C'; grid[27][88] = 'X'; grid[27][82] = 'C';

    // Northern Industrial Ruins (Rows 6..14)
    for (let c = 12; c <= 82; c += 14) {
      if (Math.abs(c - 47) < 6) continue;
      grid[8][c] = '#'; grid[8][c+1] = '#'; grid[9][c] = '#'; grid[9][c+1] = '#';
      grid[6][c-2] = '='; grid[6][c+3] = '=';
      grid[12][c-2] = '='; grid[12][c+3] = '=';
      grid[7][c+2] = 'X'; grid[11][c-1] = 'X';
      grid[10][c+2] = 'C'; grid[8][c-2] = 'C';
    }

    // Southern Bunker Complexes (Rows 40..48)
    for (let c = 12; c <= 82; c += 14) {
      if (Math.abs(c - 47) < 6) continue;
      grid[44][c] = '#'; grid[44][c+1] = '#'; grid[45][c] = '#'; grid[45][c+1] = '#';
      grid[42][c-2] = '='; grid[42][c+3] = '=';
      grid[47][c-2] = '='; grid[47][c+3] = '=';
      grid[43][c+2] = 'C'; grid[46][c-1] = 'C';
      grid[45][c+3] = 'X';
    }

    // Midfield Battlefield Cover / Trenches (Cols 30 & 64)
    for (const cMid of [30, 64]) {
      for (let r = 18; r <= 36; r += 5) {
        grid[r][cMid] = '='; grid[r][cMid+1] = '='; grid[r][cMid+2] = '=';
        grid[r-1][cMid+1] = 'C'; grid[r+1][cMid+1] = 'X';
      }
    }

    return grid.map(row => row.join(''));
  }

  const COLOSSAL_MAP = buildColossalMap();

  const STATIC_DEFENSES = {
    pillbox: {
      type: 'turret',
      role: 'static_pillbox',
      name: 'Bunker Pillbox',
      hullColor: '#455060',
      trimColor: '#2b3340',
      turretColor: '#5c6b82',
      weaponType: 'autocannon',
      weaponLabel: 'Twin Rapid Heavy Autocannons',
      isStationary: true,
      hp: 340,
      maxHp: 340,
      damage: 18,
      fireRate: 2.2,
      range: 15.0,
      radius: 0.58
    },
    fortress_artillery: {
      type: 'turret',
      role: 'static_artillery',
      name: 'Heavy Fortress Artillery',
      hullColor: '#3d4450',
      trimColor: '#222730',
      turretColor: '#556070',
      weaponType: 'fortress_artillery',
      weaponLabel: '305mm Long-Range Siege Howitzer',
      isStationary: true,
      hp: 480,
      maxHp: 480,
      damage: 85,
      fireRate: 0.35,
      range: 34.0,
      radius: 0.72
    },
    heavy_siege_battery: {
      type: 'turret',
      role: 'heavy_siege_artillery',
      name: 'Heavy Siege Artillery Battery',
      hullColor: '#262c36',
      trimColor: '#14181f',
      turretColor: '#3c4857',
      weaponType: 'heavy_siege_mortar',
      weaponLabel: '500mm Colossal Siege Mortar',
      isStationary: true,
      hp: 1200, // Destructible backline siege battery
      maxHp: 1200,
      damage: 120, // 100% relative to base tank HP (120)
      splash: 5.0, // Diameter of 10 blocks (radius 5.0)
      range: 150.0, // 60% of whole field (150 blocks)
      flightSpeed: 14.0, // Slow bullet speed as it travels through the air
      rechargeDelay: 1.0, // 1 second recharge after shot lands
      radius: 0.95
    }
  };

  function buildTerritoryWarMap(mapScale = 1.0) {
    const S = Math.max(0.4, Math.min(2.0, Number(mapScale) || 1.0));
    const cols = Math.round(250 * S);
    const rows = Math.round(120 * S);
    const sx = (v) => Math.max(1, Math.min(cols - 2, Math.round(v * S)));
    const sz = (v) => Math.max(1, Math.min(rows - 2, Math.round(v * S)));
    const grid = Array.from({ length: rows }, () => new Array(cols).fill('.'));

    // Helper: draw open-field garrison strongpoint (HLL / Dynasty Warriors style)
    function addOpenFieldGarrison(cx, cz, radius) {
      const scx = cx * S;
      const scz = cz * S;
      const srad = Math.max(4, radius * S);
      const minC = Math.max(2, Math.floor(scx - srad));
      const maxC = Math.min(cols - 3, Math.floor(scx + srad));
      const minR = Math.max(2, Math.floor(scz - srad));
      const maxR = Math.min(rows - 3, Math.floor(scz + srad));

      const cornerOffsets = [
        [minR + 1, minC + 1],
        [minR + 1, maxC - 1],
        [maxR - 1, minC + 1],
        [maxR - 1, maxC - 1]
      ];
      for (const [cr, cc] of cornerOffsets) {
        if (cr >= 1 && cr < rows - 1 && cc >= 1 && cc < cols - 1) {
          grid[cr][cc] = '=';
          if (cc + 1 < cols - 1) grid[cr][cc + 1] = '=';
          if (cr + 1 < rows - 1) grid[cr + 1][cc] = '=';
        }
      }

      const midR = Math.floor(scz);
      const midC = Math.floor(scx);
      if (midR - 2 > 1 && midC - 2 > 1) grid[midR - 2][midC - 2] = 'C';
      if (midR + 2 < rows - 2 && midC + 2 < cols - 2) grid[midR + 2][midC + 2] = 'C';
      if (midR - 2 > 1 && midC + 2 < cols - 2) grid[midR - 2][midC + 2] = 'X';
    }

    // 1. Perimeter border walls (outer map edge only)
    for (let c = 0; c < cols; c++) {
      grid[0][c] = '#';
      grid[rows - 1][c] = '#';
    }
    for (let r = 0; r < rows; r++) {
      grid[r][0] = '#';
      grid[r][cols - 1] = '#';
    }

    // 2. Open Natural Stream / River Fords in Midfield
    const midC0 = Math.floor(cols * 0.5) - 1;
    const midC1 = Math.floor(cols * 0.5);
    for (let r = sz(38); r <= sz(48); r++) {
      grid[r][midC0] = '~'; grid[r][midC1] = '~';
    }
    for (let r = sz(74); r <= sz(86); r++) {
      grid[r][midC0] = '~'; grid[r][midC1] = '~';
    }

    // 3. West Allied Citadel Staging Camp
    for (let c = sx(10); c <= sx(26); c += Math.max(2, Math.round(4 * S))) {
      grid[sz(46)][c] = '='; if (c + 1 < cols - 1) grid[sz(46)][c + 1] = '=';
      grid[sz(76)][c] = '='; if (c + 1 < cols - 1) grid[sz(76)][c + 1] = '=';
    }
    for (let r = sz(50); r <= sz(72); r += Math.max(3, Math.round(6 * S))) {
      grid[r][sx(8)] = '=';
      grid[r][sx(28)] = '=';
    }
    grid[sz(56)][sx(14)] = 'C'; grid[sz(56)][sx(15)] = 'C'; grid[sz(57)][sx(14)] = 'C';
    grid[sz(64)][sx(14)] = 'X'; grid[sz(64)][sx(15)] = 'C';
    grid[sz(56)][sx(22)] = 'C'; grid[sz(64)][sx(22)] = 'X';

    // 4. East Enemy Citadel Staging Camp
    for (let c = sx(224); c <= sx(240); c += Math.max(2, Math.round(4 * S))) {
      grid[sz(46)][c] = '='; if (c + 1 < cols - 1) grid[sz(46)][c + 1] = '=';
      grid[sz(76)][c] = '='; if (c + 1 < cols - 1) grid[sz(76)][c + 1] = '=';
    }
    for (let r = sz(50); r <= sz(72); r += Math.max(3, Math.round(6 * S))) {
      grid[r][sx(222)] = '=';
      grid[r][sx(242)] = '=';
    }
    grid[sz(56)][sx(234)] = 'C'; grid[sz(56)][sx(235)] = 'C'; grid[sz(57)][sx(234)] = 'C';
    grid[sz(64)][sx(234)] = 'X'; grid[sz(64)][sx(235)] = 'C';
    grid[sz(56)][sx(226)] = 'C'; grid[sz(64)][sx(226)] = 'X';

    // 5. Open Field Garrisons
    addOpenFieldGarrison(62.5, 28.5, 7.0);
    addOpenFieldGarrison(62.5, 91.5, 7.0);
    addOpenFieldGarrison(96.5, 60.0, 7.5);
    addOpenFieldGarrison(125.5, 24.0, 7.0);
    addOpenFieldGarrison(125.5, 60.0, 9.5);
    addOpenFieldGarrison(125.5, 96.0, 7.0);
    addOpenFieldGarrison(154.5, 60.0, 7.5);
    addOpenFieldGarrison(188.5, 28.5, 7.0);
    addOpenFieldGarrison(188.5, 91.5, 7.0);

    // 6. Natural Open-Field Cover
    const fieldFeatures = [
      [42, 20, '='], [43, 20, '='], [44, 20, 'C'],
      [82, 36, '='], [83, 36, '='], [84, 36, 'X'],
      [108, 16, 'C'], [109, 16, 'C'], [110, 16, '='],
      [145, 34, '='], [146, 34, '='], [147, 34, 'X'],
      [172, 18, '='], [173, 18, '='], [174, 18, 'C'],
      [208, 36, '='], [209, 36, '='], [210, 36, 'X'],
      [48, 62, '='], [49, 62, 'C'],
      [78, 54, '='], [79, 54, '='], [80, 54, 'C'],
      [112, 70, '='], [113, 70, '='], [114, 70, 'X'],
      [138, 50, '='], [139, 50, '='], [140, 50, 'C'],
      [170, 68, '='], [171, 68, '='], [172, 68, 'X'],
      [202, 58, '='], [203, 58, 'C'],
      [42, 102, '='], [43, 102, '='], [44, 102, 'C'],
      [82, 84, '='], [83, 84, '='], [84, 84, 'X'],
      [108, 104, 'C'], [109, 104, 'C'], [110, 104, '='],
      [145, 86, '='], [146, 86, '='], [147, 86, 'X'],
      [172, 102, '='], [173, 102, '='], [174, 102, 'C'],
      [208, 84, '='], [209, 84, '='], [210, 84, 'X']
    ];
    for (const [fc, fr, ftype] of fieldFeatures) {
      const cc = sx(fc);
      const rr = sz(fr);
      if (rr >= 1 && rr < rows - 1 && cc >= 1 && cc < cols - 1) {
        grid[rr][cc] = ftype;
      }
    }

    return grid.map(row => row.join(''));
  }

  function buildTerritoryWarMapDef(mapScale = 1.0) {
    const S = Math.max(0.4, Math.min(2.0, Number(mapScale) || 1.0));
    const cols = Math.round(250 * S);
    const rows = Math.round(120 * S);
    const mapGrid = buildTerritoryWarMap(S);
    return {
      id: 'territory_war',
      isTerritory: true,
      mapScale: S,
      name: `Frontline Bastion (${cols}×${rows})`,
      biome: 'city',
      desc: `${cols}×${rows} Frontline Territory Warzone. Continuous wave warfare, Allied & Enemy Citadel Cores, and hex-grid control.`,
      coreRadius: 4.2,
      spawns: [
        [24.5 * S, 24.0 * S], [24.5 * S, 28.0 * S],
        [24.5 * S, 58.5 * S], [24.5 * S, 62.5 * S],
        [24.5 * S, 92.0 * S], [24.5 * S, 96.0 * S]
      ],
      enemySpawns: [
        [225.5 * S, 24.0 * S], [225.5 * S, 28.0 * S],
        [225.5 * S, 58.5 * S], [225.5 * S, 62.5 * S],
        [225.5 * S, 92.0 * S], [225.5 * S, 96.0 * S]
      ],
      cores: {
        allied: {
          x: 16.5 * S, z: 60.5 * S, maxHp: 8000,
          defenses: [
            { type: 'pillbox', ox: 12.0 * S, oz: -8.0 * S },
            { type: 'pillbox', ox: 12.0 * S, oz: 8.0 * S },
            { type: 'fortress_artillery', ox: -4.0 * S, oz: 0 }
          ]
        },
        enemy: {
          x: 233.5 * S, z: 60.5 * S, maxHp: 8000,
          defenses: [
            { type: 'pillbox', ox: -12.0 * S, oz: -8.0 * S },
            { type: 'pillbox', ox: -12.0 * S, oz: 8.0 * S },
            { type: 'fortress_artillery', ox: 4.0 * S, oz: 0 }
          ]
        }
      },
      backlineArtillery: {
        allied: [
          { type: 'heavy_siege_battery', x: 14.5 * S, z: 20.0 * S, name: 'Allied North Battery', sector: 'north' },
          { type: 'heavy_siege_battery', x: 14.5 * S, z: 46.0 * S, name: 'Allied Mid-North Battery', sector: 'center' },
          { type: 'heavy_siege_battery', x: 14.5 * S, z: 74.0 * S, name: 'Allied Mid-South Battery', sector: 'center' },
          { type: 'heavy_siege_battery', x: 14.5 * S, z: 100.0 * S, name: 'Allied South Battery', sector: 'south' }
        ],
        enemy: [
          { type: 'heavy_siege_battery', x: 235.5 * S, z: 20.0 * S, name: 'Enemy North Battery', sector: 'north' },
          { type: 'heavy_siege_battery', x: 235.5 * S, z: 46.0 * S, name: 'Enemy Mid-North Battery', sector: 'center' },
          { type: 'heavy_siege_battery', x: 235.5 * S, z: 74.0 * S, name: 'Enemy Mid-South Battery', sector: 'center' },
          { type: 'heavy_siege_battery', x: 235.5 * S, z: 100.0 * S, name: 'Enemy South Battery', sector: 'south' }
        ]
      },
      map: mapGrid
    };
  }

  const TERRITORY_WAR_MAP = buildTerritoryWarMap(1.0);

  const TERRITORY_WAR_MAP_DEF = {
    id: 'territory_war',
    isTerritory: true,
    name: 'Frontline Bastion (250×120 Megamap)',
    biome: 'city',
    desc: 'Massive 250×120 Frontline Territory Warzone (30,000 tiles). Continuous wave warfare, Allied & Enemy Citadel Cores, capturable strongpoints, and support tank squads.',
    coreRadius: 4.2,
    spawns: [
      // North Sector Staging (Z ~ 20-30)
      [24.5, 24.0], [24.5, 28.0],
      // Center Sector Staging (Z ~ 55-65)
      [24.5, 58.5], [24.5, 62.5],
      // South Sector Staging (Z ~ 90-100)
      [24.5, 92.0], [24.5, 96.0]
    ],
    enemySpawns: [
      // North Sector Staging (Z ~ 20-30)
      [225.5, 24.0], [225.5, 28.0],
      // Center Sector Staging (Z ~ 55-65)
      [225.5, 58.5], [225.5, 62.5],
      // South Sector Staging (Z ~ 90-100)
      [225.5, 92.0], [225.5, 96.0]
    ],
    backlineArtillery: {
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
    },
    strongpoints: [
      {
        id: 'tiger_redoubt',
        name: 'Tiger Redoubt',
        sector: 'north',
        x: 62.5,
        z: 28.5,
        radius: 7.0,
        owner: 'player',
        spawnOffsets: [[-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5], [0, -3.5], [0, 3.5]],
        defenses: [
          { type: 'pillbox', ox: 0, oz: -4.0 },
          { type: 'fortress_artillery', ox: -4.0, oz: 0 }
        ]
      },
      {
        id: 'dragon_bastion',
        name: 'Dragon Bastion',
        sector: 'south',
        x: 62.5,
        z: 91.5,
        radius: 7.0,
        owner: 'player',
        spawnOffsets: [[-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5], [0, -3.5], [0, 3.5]],
        defenses: [
          { type: 'pillbox', ox: 0, oz: 4.0 },
          { type: 'fortress_artillery', ox: -4.0, oz: 0 }
        ]
      },
      {
        id: 'riverhead_west',
        name: 'Riverhead Bastion',
        sector: 'center',
        x: 96.5,
        z: 60.0,
        radius: 7.5,
        owner: 'neutral',
        spawnOffsets: [[-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5], [0, -3.5], [0, 3.5]],
        defenses: [
          { type: 'pillbox', ox: 0, oz: -4.5 },
          { type: 'pillbox', ox: 0, oz: 4.5 },
          { type: 'fortress_artillery', ox: -4.0, oz: 0 }
        ]
      },
      {
        id: 'north_ridge',
        name: 'North Ridge Fort',
        sector: 'north',
        x: 125.5,
        z: 24.0,
        radius: 7.0,
        owner: 'neutral',
        spawnOffsets: [[-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5], [0, -3.5], [0, 3.5]],
        defenses: [
          { type: 'pillbox', ox: -4.0, oz: 0 },
          { type: 'pillbox', ox: 4.0, oz: 0 },
          { type: 'fortress_artillery', ox: 0, oz: -3.5 }
        ]
      },
      {
        id: 'central_citadel',
        name: 'Central Great Citadel',
        sector: 'center',
        x: 125.5,
        z: 60.0,
        radius: 9.5,
        owner: 'neutral',
        spawnOffsets: [[-3.5, -3.5], [3.5, 3.5], [-3.5, 3.5], [3.5, -3.5], [0, -4.5], [0, 4.5]],
        defenses: [
          { type: 'pillbox', ox: -5.5, oz: -5.0 },
          { type: 'pillbox', ox: 5.5, oz: -5.0 },
          { type: 'pillbox', ox: -5.5, oz: 5.0 },
          { type: 'pillbox', ox: 5.5, oz: 5.0 },
          { type: 'fortress_artillery', ox: 0, oz: -6.0 },
          { type: 'fortress_artillery', ox: 0, oz: 6.0 }
        ]
      },
      {
        id: 'sunken_marsh',
        name: 'Sunken Marsh Fort',
        sector: 'south',
        x: 125.5,
        z: 96.0,
        radius: 7.0,
        owner: 'neutral',
        spawnOffsets: [[-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5], [0, -3.5], [0, 3.5]],
        defenses: [
          { type: 'pillbox', ox: -4.0, oz: 0 },
          { type: 'pillbox', ox: 4.0, oz: 0 },
          { type: 'fortress_artillery', ox: 0, oz: 3.5 }
        ]
      },
      {
        id: 'iron_bridge',
        name: 'Iron Bridge Redoubt',
        sector: 'center',
        x: 154.5,
        z: 60.0,
        radius: 7.5,
        owner: 'neutral',
        spawnOffsets: [[-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5], [0, -3.5], [0, 3.5]],
        defenses: [
          { type: 'pillbox', ox: 0, oz: -4.5 },
          { type: 'pillbox', ox: 0, oz: 4.5 },
          { type: 'fortress_artillery', ox: 4.0, oz: 0 }
        ]
      },
      {
        id: 'falcon_gate',
        name: 'Falcon Gate Fort',
        sector: 'north',
        x: 188.5,
        z: 28.5,
        radius: 7.0,
        owner: 'enemy',
        spawnOffsets: [[-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5], [0, -3.5], [0, 3.5]],
        defenses: [
          { type: 'pillbox', ox: 0, oz: -4.0 },
          { type: 'fortress_artillery', ox: 4.0, oz: 0 }
        ]
      },
      {
        id: 'viper_redoubt',
        name: 'Viper Redoubt',
        sector: 'south',
        x: 188.5,
        z: 91.5,
        radius: 7.0,
        owner: 'enemy',
        spawnOffsets: [[-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5], [0, -3.5], [0, 3.5]],
        defenses: [
          { type: 'pillbox', ox: 0, oz: 4.0 },
          { type: 'fortress_artillery', ox: 4.0, oz: 0 }
        ]
      }
    ],
    cores: {
      allied: {
        x: 16.5, z: 60.5, hp: 8000, maxHp: 8000, team: 'player', name: 'Allied Citadel',
        defenses: [
          { type: 'pillbox', ox: 12.0, oz: -8.0 },
          { type: 'pillbox', ox: 12.0, oz: 8.0 },
          { type: 'fortress_artillery', ox: -4.0, oz: 0 }
        ]
      },
      enemy: {
        x: 233.5, z: 60.5, hp: 8000, maxHp: 8000, team: 'enemy', name: 'Enemy Citadel',
        defenses: [
          { type: 'pillbox', ox: -12.0, oz: -8.0 },
          { type: 'pillbox', ox: -12.0, oz: 8.0 },
          { type: 'fortress_artillery', ox: 4.0, oz: 0 }
        ]
      }
    },
    map: TERRITORY_WAR_MAP
  };

  const MP_MAPS = [
    {
      ...TERRITORY_WAR_MAP_DEF,
      id: 'territory_war',
      isTerritory: true,
      name: 'Frontline Bastion',
      biome: 'city',
      desc: 'Massive 250×120 Frontline Territory Warzone (30,000 tiles). Continuous wave warfare, Allied & Enemy Citadel Cores, capturable strongpoints, and support tank squads.',
      spawns: [
        [24.5, 57.5], [24.5, 59.5], [24.5, 61.5], [24.5, 63.5],
        [22.5, 58.5], [22.5, 62.5], [26.5, 58.5], [26.5, 62.5]
      ],
      enemySpawns: [
        [225.5, 57.5], [225.5, 59.5], [225.5, 61.5], [225.5, 63.5],
        [227.5, 58.5], [227.5, 62.5], [223.5, 58.5], [223.5, 62.5]
      ],
      map: TERRITORY_WAR_MAP
    },
    {
      id: 'colossal_warzone',
      name: 'Colossal Warzone',
      biome: 'city',
      desc: 'Colossal 95x55 Megamap (10x larger than standard arenas, 5,225 tiles). Multi-sector fortress warfare with central river bridges, industrial sectors, and huge open firing plains.',
      spawns: [[10.5, 27.5], [12.5, 25.5], [12.5, 29.5], [8.5, 27.5]],
      enemySpawns: [[84.5, 27.5], [82.5, 25.5], [82.5, 29.5], [86.5, 27.5]],
      map: COLOSSAL_MAP
    },
    {
      id: 'shadow_labyrinth',
      name: 'Shadow Labyrinth',
      biome: 'city',
      desc: 'Dense 31x21 tactical maze built for limited-vision combat. Blind corners, intersecting halls, and breachable brick partitions reward purposeful corner-peeking.',
      spawns: [[1.5, 1.5], [3.5, 1.5], [1.5, 9.5], [1.5, 10.5], [1.5, 11.5], [3.5, 15.5], [1.5, 19.5], [5.5, 19.5]],
      enemySpawns: [[29.5, 1.5], [25.5, 1.5], [29.5, 17.5], [27.5, 15.5], [29.5, 19.5], [25.5, 19.5], [27.5, 9.5], [27.5, 11.5]],
      map: [
        '###############################',
        '#.....#.......#.......#.......#',
        '#.###.#.#####.#.#####.#.#####.#',
        '#...#.........=.........#.....#',
        '###.#.###.####.####.###.#.###.#',
        '#...#.#.......#.......#.#.....#',
        '#.###.#.#####.#.#####.#.###.###',
        '#.....=.....#...#.....=.......#',
        '#.#####.###.#.#.#.###.#####.#.#',
        '#.#.....#...#...#...#.....#.#.#',
        '#.#.###.#.=...C...=.#.###.#.#.#',
        '#.#.....#...#...#...#.....#.#.#',
        '#.#####.###.#.#.#.###.#####.#.#',
        '#.......=.....#...#.....=.....#',
        '###.###.#.#####.#.#####.#.###.#',
        '#.....#.#.......#.......#.#...#',
        '#.###.#.###.####.####.###.#.###',
        '#.....#.........=.........#...#',
        '#.#####.#.#####.#.#####.#.###.#',
        '#.......#.......#.......#.....#',
        '###############################'
      ]
    },
    {
      id: 'sim_compound',
      name: 'Blackwater Compound',
      biome: 'city',
      desc: 'Large 47x31 multi-room CQB compound with interconnected barracks, guardhouses, central atrium, and dual-entry breachable rooms.',
      spawns: [[2.5, 15.5], [2.5, 13.5], [2.5, 17.5], [4.5, 5.5], [4.5, 25.5], [6.5, 15.5]],
      enemySpawns: [[44.5, 15.5], [44.5, 13.5], [44.5, 17.5], [42.5, 5.5], [42.5, 25.5], [40.5, 15.5]],
      map: [
        '###############################################',
        '#.......#...........#.....#...........#.......#',
        '#..C.C..#...#...#...=.....=...#...#...#..C.C..#',
        '#.......=...#...#.............#...#...=.......#',
        '#..###..#...........###.###...........#..###..#',
        '#.......#...C...C...#.....#...C...C...#.......#',
        '###..####...........#..X..#...........####..###',
        '#.......#..###.###..=.....=..###.###..#.......#',
        '#..X....#..#.....#...........#.....#..#....X..#',
        '#.......=..#..C..#...........#..C..#..=.......#',
        '#..###..#..#.....=...........=.....#..#..###..#',
        '#.......#..###.###..###.###..###.###..#.......#',
        '####..###...........#.....#...........###..####',
        '#.......=...........=..C..=...........=.......#',
        '#..C....#...#...#...#.....#...#...#...#....C..#',
        '#.......#...#...#.............#...#...#.......#',
        '#..C....#...#...#...#.....#...#...#...#....C..#',
        '#.......=...........=..C..=...........=.......#',
        '####..###...........#.....#...........###..####',
        '#.......#..###.###..###.###..###.###..#.......#',
        '#..###..#..#.....=...........=.....#..#..###..#',
        '#.......=..#..C..#...........#..C..#..=.......#',
        '#..X....#..#.....#...........#.....#..#....X..#',
        '#.......#..###.###..=.....=..###.###..#.......#',
        '###..####...........#..X..#...........####..###',
        '#.......#...C...C...#.....#...C...C...#.......#',
        '#..###..#...........###.###...........#..###..#',
        '#.......=...#...#.............#...#...=.......#',
        '#..C.C..#...#...#...=.....=...#...#...#..C.C..#',
        '#.......#...........#.....#...........#.......#',
        '###############################################'
      ]
    },
    {
      id: 'sim_facility',
      name: 'Sector-9 Facility',
      biome: 'ice',
      desc: 'Large 49x31 tactical research facility with lab wings, security checkpoints, server rooms, and a pillared reactor hall.',
      spawns: [[2.5, 15.5], [3.5, 7.5], [3.5, 23.5], [5.5, 15.5], [2.5, 11.5], [2.5, 19.5]],
      enemySpawns: [[46.5, 15.5], [45.5, 7.5], [45.5, 23.5], [43.5, 15.5], [46.5, 11.5], [46.5, 19.5]],
      map: [
        '#################################################',
        '#.........#.........#.......#.........#.........#',
        '#..##.##..#...C.C...#.......#...C.C...#..##.##..#',
        '#..#...#..=.........=.......=.........=..#...#..#',
        '#.........#.........#..#.#..#.........#.........#',
        '####..#####..#####..#.......#..#####..#####..####',
        '#.........#..#...#..=.......=..#...#..#.........#',
        '#...C.X...=..#...#.............#...#..=..X.C....#',
        '#.........#..#...#..###...###..#...#..#.........#',
        '###..######..##.##..#.......#..##.##..######..###',
        '#.........#.........#..C.C..#.........#.........#',
        '#..##.##..#.........=.......=.........#..##.##..#',
        '#..#...#..=..#...#..#.......#..#...#..=..#...#..#',
        '#.........#..#...#.............#...#..#.........#',
        '####..#####.........#...X...#.........#####..####',
        '#.........=.........=.......=.........=.........#',
        '####..#####.........#...X...#.........#####..####',
        '#.........#..#...#.............#...#..#.........#',
        '#..#...#..=..#...#..#.......#..#...#..=..#...#..#',
        '#..##.##..#.........=.......=.........#..##.##..#',
        '#.........#.........#..C.C..#.........#.........#',
        '###..######..##.##..#.......#..##.##..######..###',
        '#.........#..#...#..###...###..#...#..#.........#',
        '#...C.X...=..#...#.............#...#..=..X.C....#',
        '#.........#..#...#..=.......=..#...#..#.........#',
        '####..#####..#####..#.......#..#####..#####..####',
        '#.........#.........#..#.#..#.........#.........#',
        '#..#...#..=.........=.......=.........=..#...#..#',
        '#..##.##..#...C.C...#.......#...C.C...#..##.##..#',
        '#.........#.........#.......#.........#.........#',
        '#################################################'
      ]
    },
    {
      id: 'sim_bunker_complex',
      name: 'Citadel Interior',
      biome: 'city',
      desc: 'Colossal 51x33 underground command complex with outer ring corridors, officer quarters, vaults, and a central war room.',
      spawns: [[2.5, 16.5], [2.5, 14.5], [2.5, 18.5], [4.5, 6.5], [4.5, 26.5], [7.5, 16.5]],
      enemySpawns: [[48.5, 16.5], [48.5, 14.5], [48.5, 18.5], [46.5, 6.5], [46.5, 26.5], [43.5, 16.5]],
      map: [
        '###################################################',
        '#.......#.........#.............#.........#.......#',
        '#..C.C..#...#.#...#...##...##...#...#.#...#..C.C..#',
        '#.......=.........=.............=.........=.......#',
        '#..###..#...#.#...#...#..C..#...#...#.#...#..###..#',
        '#.......#.........#.............#.........#.......#',
        '###..####..#####..####..===..####..#####..####..###',
        '#.......#..#...#..........#..........#...#..#.....#',
        '#..X....=..#...=..........#..........=...#..=...X.#',
        '#.......#..#...#..###...........###..#...#..#.....#',
        '#..###..#..##.##..#...............#..##.##..#.##..#',
        '#.......#.........#...C.......C...#.........#.....#',
        '####..###...###...=...............=...###...###.###',
        '#.......#...#.#...#...............#...#.#...#.....#',
        '#..C....=...#.#...#.....#...#.....#...#.#...=..C..#',
        '#.......#.........=.....#...#.....=.........#.....#',
        '#.......#...#.#...#.......X.......#...#.#...#.....#',
        '#.......#.........=.....#...#.....=.........#.....#',
        '#..C....=...#.#...#.....#...#.....#...#.#...=..C..#',
        '#.......#...#.#...#...............#...#.#...#.....#',
        '####..###...###...=...............=...###...###.###',
        '#.......#.........#...C.......C...#.........#.....#',
        '#..###..#..##.##..#...............#..##.##..#.##..#',
        '#.......#..#...#..###...........###..#...#..#.....#',
        '#..X....=..#...=..........#..........=...#..=...X.#',
        '#.......#..#...#..........#..........#...#..#.....#',
        '###..####..#####..####..===..####..#####..####..###',
        '#.......#.........#.............#.........#.......#',
        '#..###..#...#.#...#...#..C..#...#...#.#...#..###..#',
        '#.......=.........=.............=.........=.......#',
        '#..C.C..#...#.#...#...##...##...#...#.#...#..C.C..#',
        '#.......#.........#.............#.........#.......#',
        '###################################################'
      ]
    },
    {
      id: 'iron_catacombs',
      name: 'Iron Catacombs',
      biome: 'city',
      desc: 'High-enclosure 31x21 catacomb labyrinth with tight winding halls, blind turns, and breachable brick bulkheads.',
      spawns: [[1.5, 1.5], [3.5, 1.5], [1.5, 9.5], [1.5, 11.5], [1.5, 19.5], [5.5, 19.5], [3.5, 15.5], [5.5, 5.5]],
      enemySpawns: [[29.5, 1.5], [27.5, 1.5], [29.5, 9.5], [29.5, 11.5], [29.5, 19.5], [25.5, 19.5], [27.5, 15.5], [25.5, 5.5]],
      map: [
        '###############################',
        '#...#.....#.........#.....#...#',
        '#.#.#.###.#.#######.#.###.#.#.#',
        '#.#...#...#....=....#...#...#.#',
        '#.#####.###.#######.###.#####.#',
        '#.....#...#...#.#...#...#.....#',
        '#####.###.###.#.#.###.###.#####',
        '#.........#.........#.........#',
        '#.#.#####.#.###.###.#.#####.#.#',
        '#.#.....#...#.....#...#.....#.#',
        '#=#####.###.#..C..#.###.#####=#',
        '#.#.....#...#.....#...#.....#.#',
        '#.#.#####.#.###.###.#.#####.#.#',
        '#.........#.........#.........#',
        '#####.###.###.#.#.###.###.#####',
        '#.....#...#...#.#...#...#.....#',
        '#.#####.###.#######.###.#####.#',
        '#.#...#...#....=....#...#...#.#',
        '#.#.#.###.#.#######.#.###.#.#.#',
        '#...#.....#.........#.....#...#',
        '###############################'
      ]
    },
    {
      id: 'shattered_vault',
      name: 'Shattered Vault',
      biome: 'ice',
      desc: 'Medium-enclosure 31x21 frozen vault mixing pillared rooms, intersecting corridors, and breachable frost walls.',
      spawns: [[1.5, 1.5], [2.5, 5.5], [1.5, 10.5], [2.5, 15.5], [1.5, 19.5], [5.5, 3.5], [5.5, 17.5], [5.5, 10.5]],
      enemySpawns: [[29.5, 1.5], [28.5, 5.5], [29.5, 10.5], [28.5, 15.5], [29.5, 19.5], [25.5, 3.5], [25.5, 17.5], [25.5, 10.5]],
      map: [
        '###############################',
        '#.......#.............#.......#',
        '#.#####.#..##.....##..#.#####.#',
        '#.#.....=.....#.#.....=.....#.#',
        '#.#.###.###...#.#...###.###.#.#',
        '#.......#.............#.......#',
        '###.##..#..===...===..#..##.###',
        '#...........#.....#...........#',
        '#.###..###..#..C..#..###..###.#',
        '#...#.......=.....=.......#...#',
        '#...#..X...............X..#...#',
        '#...#.......=.....=.......#...#',
        '#.###..###..#..C..#..###..###.#',
        '#...........#.....#...........#',
        '###.##..#..===...===..#..##.###',
        '#.......#.............#.......#',
        '#.#.###.###...#.#...###.###.#.#',
        '#.#.....=.....#.#.....=.....#.#',
        '#.#####.#..##.....##..#.#####.#',
        '#.......#.............#.......#',
        '###############################'
      ]
    },
    {
      id: 'pillar_courtyard',
      name: 'Pillar Courtyard',
      biome: 'city',
      desc: 'Semi-open 31x21 courtyard with staggered stone monoliths, L-shaped cover walls, and long cross-lane sightlines.',
      spawns: [[1.5, 1.5], [1.5, 5.5], [1.5, 10.5], [1.5, 15.5], [1.5, 19.5], [4.5, 3.5], [4.5, 17.5], [4.5, 10.5]],
      enemySpawns: [[29.5, 1.5], [29.5, 5.5], [29.5, 10.5], [29.5, 15.5], [29.5, 19.5], [26.5, 3.5], [26.5, 17.5], [26.5, 10.5]],
      map: [
        '###############################',
        '#.............................#',
        '#..###......#.....#......###..#',
        '#..#........#..=..#........#..#',
        '#......##.............##......#',
        '#..=........#.....#........=..#',
        '#.....###.....###.....###.....#',
        '#.............#.#.............#',
        '#..##....=...........=....##..#',
        '#..#..........C.C..........#..#',
        '#.......#.............#.......#',
        '#..#..........C.C..........#..#',
        '#..##....=...........=....##..#',
        '#.............#.#.............#',
        '#.....###.....###.....###.....#',
        '#..=........#.....#........=..#',
        '#......##.............##......#',
        '#..#........#..=..#........#..#',
        '#..###......#.....#......###..#',
        '#.............................#',
        '###############################'
      ]
    },
    {
      id: 'grand_plains',
      name: 'Grand Plains',
      biome: 'city',
      desc: 'Massive 31x17 open plains battlefield. Vast firing ranges, high-speed flanking lanes, and open armor warfare.',
      spawns: [[21.5, 6.5], [9.5, 10.5], [15.5, 6.5], [15.5, 10.5], [12.5, 6.5], [18.5, 10.5], [12.5, 10.5], [18.5, 6.5], [15.5, 3.5], [15.5, 13.5], [7.5, 8.5], [23.5, 8.5], [11.5, 3.5]],
      enemySpawns: [[1.5, 1.5], [29.5, 1.5], [1.5, 15.5], [29.5, 15.5], [15.5, 1.5], [15.5, 15.5], [2.5, 8.5], [28.5, 8.5]],
      map: [
        '###############################',
        '#.............................#',
        '#.##...=...C.......C...=...##.#',
        '#..X.......................X..#',
        '#.....###.............###.....#',
        '#.....#...=..X...X..=...#.....#',
        '#..C..#.................#..C..#',
        '#.....=....===...===....=.....#',
        '#..........=...C...=..........#',
        '#.....=....===...===....=.....#',
        '#..C..#.................#..C..#',
        '#.....#...=..X...X..=...#.....#',
        '#.....###.............###.....#',
        '#..X.......................X..#',
        '#.##...=...C.......C...=...##.#',
        '#.............................#',
        '###############################'
      ]
    },
    {
      id: 'arctic_expanse',
      name: 'Arctic Expanse',
      biome: 'ice',
      desc: 'Colossal 31x17 frozen lake with slippery ice floor physics, water moats, and maximum drift freedom.',
      spawns: [[11.5, 5.5], [19.5, 11.5], [19.5, 5.5], [11.5, 11.5], [15.5, 6.5], [15.5, 10.5], [5.5, 8.5], [25.5, 8.5], [15.5, 4.5], [15.5, 12.5], [15.5, 5.5]],
      enemySpawns: [[2.5, 2.5], [28.5, 2.5], [2.5, 14.5], [28.5, 14.5], [15.5, 1.5], [15.5, 15.5], [2.5, 8.5], [28.5, 8.5]],
      map: [
        '###############################',
        '#.............................#',
        '#..C...~~~...........~~~...C..#',
        '#..=...~~~.....=.....~~~...=..#',
        '#......~~~...X...X...~~~......#',
        '#..X.......................X..#',
        '#......###...........###......#',
        '#..=...#.~~~.......~~~.#...=..#',
        '#........~~~..C.C..~~~........#',
        '#..=...#.~~~.......~~~.#...=..#',
        '#......###...........###......#',
        '#..X.......................X..#',
        '#......~~~...X...X...~~~......#',
        '#..=...~~~.....=.....~~~...=..#',
        '#..C...~~~...........~~~...C..#',
        '#.............................#',
        '###############################'
      ]
    },
    {
      id: 'desert_colosseum',
      name: 'Colosseum Grounds',
      biome: 'city',
      desc: 'Huge 31x17 open gladiatorial battleground with four corner bastions, wide perimeter ring, and open center.',
      spawns: [[10.5, 8.5], [20.5, 8.5], [15.5, 4.5], [15.5, 12.5], [10.5, 5.5], [20.5, 11.5], [10.5, 11.5], [20.5, 5.5], [6.5, 8.5], [24.5, 8.5]],
      enemySpawns: [[2.5, 2.5], [28.5, 2.5], [2.5, 14.5], [28.5, 14.5], [15.5, 1.5], [15.5, 15.5], [2.5, 8.5], [28.5, 8.5]],
      map: [
        '###############################',
        '#.............................#',
        '#...X.....=....C....=.....X...#',
        '#......###...........###......#',
        '#..=...#...X.......X...#...=..#',
        '#......#...............#......#',
        '#..C...=.....=...=.....=...C..#',
        '#............=...=............#',
        '#...C.....................C...#',
        '#............=...=............#',
        '#..C...=.....=...=.....=...C..#',
        '#......#...............#......#',
        '#..=...#...X.......X...#...=..#',
        '#......###...........###......#',
        '#...X.....=....C....=.....X...#',
        '#.............................#',
        '###############################'
      ]
    },
    {
      id: 'fortress',
      name: 'Fortress Outpost',
      biome: 'city',
      desc: 'Expanded 29x17 fortified central bunker flanked by water trenches, brick barricades, and wide flanking lanes.',
      spawns: [[10.5, 8.5], [18.5, 8.5], [14.5, 5.5], [14.5, 11.5], [8.5, 6.5], [20.5, 10.5], [8.5, 10.5], [20.5, 6.5]],
      enemySpawns: [[1.5, 1.5], [27.5, 1.5], [1.5, 15.5], [27.5, 15.5], [14.5, 1.5], [14.5, 15.5], [1.5, 8.5], [27.5, 8.5]],
      map: COOP_MAP.map(row => row.replace(/[12]/g, '.'))
    },
    {
      id: 'canyon',
      name: 'Crossfire Canyon',
      biome: 'city',
      desc: 'Wide 29x17 tactical arena with stone monolith cover, long-range sniper alleys, and canal crossings.',
      spawns: [[7.5, 8.5], [21.5, 8.5], [14.5, 5.5], [14.5, 11.5], [11.5, 8.5], [17.5, 8.5], [10.5, 5.5], [18.5, 11.5]],
      enemySpawns: [[1.5, 1.5], [27.5, 1.5], [1.5, 15.5], [27.5, 15.5], [14.5, 1.5], [14.5, 15.5], [1.5, 8.5], [27.5, 8.5]],
      map: [
        '#############################',
        '#...........................#',
        '#...=...#####...#####...=...#',
        '#..#.~~~.....X.......~~~.#..#',
        '#..#.~~~.....===.....~~~.#..#',
        '#...........................#',
        '#..=...X..C.......C..X...=..#',
        '#.....###....===....###.....#',
        '#...........................#',
        '#.....###....===....###.....#',
        '#..=...X..C.......C..X...=..#',
        '#...........................#',
        '#..#.~~~.....===.....~~~.#..#',
        '#..#.~~~.....X.......~~~.#..#',
        '#...=...#####...#####...=...#',
        '#...........................#',
        '#############################'
      ]
    },
    {
      id: 'citadel',
      name: 'Iron Citadel',
      biome: 'city',
      desc: 'Expanded 29x17 steel complex with wide tactical corridors, destructible brick partitions, and depot chambers.',
      spawns: [[10.5, 8.5], [18.5, 8.5], [14.5, 7.5], [14.5, 9.5], [7.5, 4.5], [21.5, 12.5], [7.5, 12.5], [21.5, 4.5]],
      enemySpawns: [[1.5, 1.5], [27.5, 1.5], [1.5, 15.5], [27.5, 15.5], [14.5, 1.5], [14.5, 15.5], [1.5, 8.5], [27.5, 8.5]],
      map: [
        '#############################',
        '#...........................#',
        '#...=....#....C....#....=...#',
        '#..#..=..#..#####..#..=..#..#',
        '#.....X......###......X.....#',
        '#..##=##.....#X#.....##=##..#',
        '#............#.#............#',
        '#..C...=.............=...C..#',
        '#.............=.............#',
        '#..C...=.............=...C..#',
        '#............#.#............#',
        '#..##=##.....#X#.....##=##..#',
        '#.....X......###......X.....#',
        '#..#..=..#..#####..#..=..#..#',
        '#...=....#....C....#....=...#',
        '#...........................#',
        '#############################'
      ]
    },
    {
      id: 'glacier',
      name: 'Glacier Trench',
      biome: 'ice',
      desc: 'Expansive 29x17 arctic battleground with slippery ice floors, freezing water moats, and wide snow bridges.',
      spawns: [[10.5, 8.5], [18.5, 8.5], [14.5, 5.5], [14.5, 11.5], [7.5, 8.5], [21.5, 8.5], [10.5, 5.5], [18.5, 11.5]],
      enemySpawns: [[1.5, 1.5], [27.5, 1.5], [1.5, 15.5], [27.5, 15.5], [14.5, 1.5], [14.5, 15.5], [1.5, 8.5], [27.5, 8.5]],
      map: [
        '#############################',
        '#...........................#',
        '#...~~~.....=====.....~~~...#',
        '#.C.~~~.......X.......~~~.C.#',
        '#.....###...=====...###.....#',
        '#...........................#',
        '#..=..~~~.....C.....~~~..=..#',
        '#.....=.....#####.....=.....#',
        '#...........................#',
        '#.....=.....#####.....=.....#',
        '#..=..~~~.....C.....~~~..=..#',
        '#...........................#',
        '#.....###...=====...###.....#',
        '#.C.~~~.......X.......~~~.C.#',
        '#...~~~.....=====.....~~~...#',
        '#...........................#',
        '#############################'
      ]
    },
    {
      id: 'urban_siege',
      name: 'Urban Siege Arena',
      biome: 'city',
      desc: 'Large 29x17 symmetrical war-torn urban grid packed with wide avenues, supply caches, and explosive fuel drums.',
      spawns: [[10.5, 8.5], [18.5, 8.5], [14.5, 5.5], [14.5, 11.5], [5.5, 5.5], [23.5, 11.5], [5.5, 11.5], [23.5, 5.5]],
      enemySpawns: [[1.5, 1.5], [27.5, 1.5], [1.5, 15.5], [27.5, 15.5], [14.5, 1.5], [14.5, 15.5], [1.5, 8.5], [27.5, 8.5]],
      map: [
        '#############################',
        '#...........................#',
        '#...=....C.........C....=...#',
        '#.X.###...==.....==...###.X.#',
        '#....#....X.......X....#....#',
        '#...........................#',
        '#..=..=.###.......###.=..=..#',
        '#..C....C...........C....C..#',
        '#............===............#',
        '#..C....C...........C....C..#',
        '#..=..=.###.......###.=..=..#',
        '#...........................#',
        '#....#....X.......X....#....#',
        '#.X.###...==.....==...###.X.#',
        '#...=....C.........C....=...#',
        '#...........................#',
        '#############################'
      ]
    }
  ];


  const DEFAULT_COOP_LEADERBOARDS = {};

  function getDefaultCoopLeaderboards() {
    return {};
  }


  const PREMIUM_TANK_IDS = [
    'phantom_recon',
    'crimson_vanguard',
    'obsidian_colossus',
    'apex_predator',
    'tempest_striker'
  ];

  const MISSIONS = [
    {
      id: 'mission_kills_10',
      title: 'Frontline Recon',
      tag: 'COMBAT',
      desc: 'Destroy 10 enemy tanks in any battle mode.',
      targetType: 'kills',
      targetCount: 10,
      rewardCoins: 200,
      rewardTankId: 'phantom_recon',
      rewardFragments: 1
    },
    {
      id: 'mission_wave_5',
      title: 'Survival Vanguard',
      tag: 'SURVIVAL',
      desc: 'Reach Wave 5 in Campaign or Co-Op Survival.',
      targetType: 'wave',
      targetCount: 5,
      rewardCoins: 300,
      rewardTankId: 'crimson_vanguard',
      rewardFragments: 1
    },
    {
      id: 'mission_kills_25',
      title: 'Armor Buster',
      tag: 'COMBAT',
      desc: 'Destroy 25 enemy tanks in total across all operations.',
      targetType: 'kills',
      targetCount: 25,
      rewardCoins: 400,
      rewardTankId: 'obsidian_colossus',
      rewardFragments: 1
    },
    {
      id: 'mission_stars_12',
      title: 'Campaign Specialist',
      tag: 'CAMPAIGN',
      desc: 'Earn 12 stars in Campaign missions.',
      targetType: 'stars',
      targetCount: 12,
      rewardCoins: 500,
      rewardTankId: 'apex_predator',
      rewardFragments: 1
    },
    {
      id: 'mission_wave_10',
      title: 'Warzone Veteran',
      tag: 'SURVIVAL',
      desc: 'Reach Wave 10 in any Co-Op or Survival battlefield.',
      targetType: 'wave',
      targetCount: 10,
      rewardCoins: 600,
      rewardTankId: 'tempest_striker',
      rewardFragments: 1
    },
    {
      id: 'mission_kills_50',
      title: 'Tank Ace',
      tag: 'COMBAT',
      desc: 'Eliminate 50 enemy combat vehicles in total.',
      targetType: 'kills',
      targetCount: 50,
      rewardCoins: 800,
      rewardTankId: 'phantom_recon',
      rewardFragments: 1
    },
    {
      id: 'mission_stars_24',
      title: 'Master Tactician',
      tag: 'CAMPAIGN',
      desc: 'Earn 24 stars across Campaign missions.',
      targetType: 'stars',
      targetCount: 24,
      rewardCoins: 900,
      rewardTankId: 'crimson_vanguard',
      rewardFragments: 1
    },
    {
      id: 'mission_coop_wave_15',
      title: 'Fortress Legend',
      tag: 'CO-OP',
      desc: 'Reach Wave 15 in any Co-Op battlefield.',
      targetType: 'wave',
      targetCount: 15,
      rewardCoins: 1200,
      rewardTankId: 'obsidian_colossus',
      rewardFragments: 1
    },
    {
      id: 'mission_kills_100',
      title: 'Titan of War',
      tag: 'COMBAT',
      desc: 'Eliminate 100 enemy combat vehicles in total.',
      targetType: 'kills',
      targetCount: 100,
      rewardCoins: 1500,
      rewardTankId: 'apex_predator',
      rewardFragments: 1
    },
    {
      id: 'mission_stars_36',
      title: 'Supreme Commander',
      tag: 'CAMPAIGN',
      desc: 'Earn all 36 stars in the Campaign.',
      targetType: 'stars',
      targetCount: 36,
      rewardCoins: 2000,
      rewardTankId: 'tempest_striker',
      rewardFragments: 1
    }
  ];

  const TEAM_UPGRADES = {
    damage: {
      id: 'damage',
      name: 'Heavy Munitions',
      icon: '⚔️',
      desc: '+12% damage to all faction tanks, turrets, and artillery',
      maxTier: 5,
      costs: [50, 100, 175, 275, 400],
      getStatPreview: (tier) => `+${(tier * 12)}% Damage`,
      getNextPreview: (tier) => `+${((tier + 1) * 12)}% Damage`
    },
    speed: {
      id: 'speed',
      name: 'High-Output Engines',
      icon: '🚀',
      desc: '+10% movement speed to all faction mobile armor',
      maxTier: 5,
      costs: [50, 100, 175, 275, 400],
      getStatPreview: (tier) => `+${(tier * 10)}% Speed`,
      getNextPreview: (tier) => `+${((tier + 1) * 10)}% Speed`
    },
    fireRate: {
      id: 'fireRate',
      name: 'Rapid Autoloader',
      icon: '⚡',
      desc: '+12% fire rate and cycling speed to all faction weapons',
      maxTier: 5,
      costs: [50, 100, 175, 275, 400],
      getStatPreview: (tier) => `+${(tier * 12)}% Fire Rate`,
      getNextPreview: (tier) => `+${((tier + 1) * 12)}% Fire Rate`
    },
    armor: {
      id: 'armor',
      name: 'Composite Plating',
      icon: '🛡️',
      desc: '+15% Max HP and instant +50 HP battlefield repair to all units',
      maxTier: 5,
      costs: [50, 100, 175, 275, 400],
      getStatPreview: (tier) => `+${(tier * 15)}% Max HP`,
      getNextPreview: (tier) => `+${((tier + 1) * 15)}% Max HP`
    },
    regen: {
      id: 'regen',
      name: 'Field Nano-Repairs',
      icon: '🔧',
      desc: 'All living faction units and fortress structures passively regenerate +2.5 HP/sec',
      maxTier: 5,
      costs: [50, 100, 175, 275, 400],
      getStatPreview: (tier) => `+${(tier * 2.5).toFixed(1)} HP/s Regen`,
      getNextPreview: (tier) => `+${((tier + 1) * 2.5).toFixed(1)} HP/s Regen`
    },
    artillery: {
      id: 'artillery',
      name: 'Advanced Ballistics',
      icon: '🎯',
      desc: '+15% range and +0.6 splash blast radius to all fortress artillery & defenses',
      maxTier: 5,
      costs: [50, 100, 175, 275, 400],
      getStatPreview: (tier) => `+${(tier * 15)}% Range & +${(tier * 0.6).toFixed(1)} Splash`,
      getNextPreview: (tier) => `+${((tier + 1) * 15)}% Range & +${((tier + 1) * 0.6).toFixed(1)} Splash`
    }
  };

  const SURVIVAL_DRAFT_ROSTER = [
    { baseId: 'rookie', minRound: 1, archetype: 'assault', roleTag: 'ASSAULT', volleyFactor: 1.0, fireRateBias: 1.05, range: 13.0 },
    { baseId: 't34_85', minRound: 1, archetype: 'assault', roleTag: 'VANGUARD', volleyFactor: 1.0, fireRateBias: 1.0, range: 13.5 },
    { baseId: 'tiger', minRound: 1, archetype: 'heavy', roleTag: 'HEAVY', volleyFactor: 1.0, fireRateBias: 0.9, range: 13.5 },
    { baseId: 'artillery', minRound: 1, archetype: 'artillery', roleTag: 'MORTAR', volleyFactor: 1.15, fireRateBias: 0.85, range: 15.0 },
    { baseId: 'tri_cannon', minRound: 1, archetype: 'burst', roleTag: 'TRIPLE BARREL', volleyFactor: 2.0, fireRateBias: 0.92, range: 13.5 },
    { baseId: 'twin_viper', minRound: 1, archetype: 'skirmisher', roleTag: 'MG + MISSILE', volleyFactor: 1.85, fireRateBias: 1.25, secFactor: 2.4, secRateBias: 0.4, range: 12.5 },
    { baseId: 'scatter_bastion', minRound: 1, archetype: 'heavy', roleTag: 'SCATTER', volleyFactor: 3.0, fireRateBias: 0.78, range: 9.5 },
    { baseId: 'iron_vulcan', minRound: 1, archetype: 'burst', roleTag: 'TWIN VULCAN', volleyFactor: 1.65, fireRateBias: 1.35, range: 12.0 },
    { supportKey: 'heal', minRound: 1, archetype: 'support', roleTag: 'MEDIC', volleyFactor: 1.0, fireRateBias: 1.0, range: 12.5 },
    { supportKey: 'net', minRound: 1, archetype: 'support', roleTag: 'TRAPPER', volleyFactor: 0.85, fireRateBias: 0.95, range: 12.5 },
    { baseId: 'phantom_recon', minRound: 1, archetype: 'skirmisher', roleTag: 'RECON', volleyFactor: 1.0, fireRateBias: 1.12, range: 14.5 },

    { baseId: 'dreadnought', minRound: 2, archetype: 'heavy', roleTag: 'SIEGE SHELL', volleyFactor: 1.1, fireRateBias: 0.72, range: 14.0 },
    { baseId: 'siege_tank', minRound: 2, archetype: 'artillery', roleTag: 'SIEGE', volleyFactor: 1.05, fireRateBias: 0.82, range: 14.5 },
    { baseId: 'seeker_quad', minRound: 2, archetype: 'burst', roleTag: 'HOMING QUAD', volleyFactor: 2.8, fireRateBias: 0.78, range: 14.0 },
    { supportKey: 'speed', minRound: 2, archetype: 'support', roleTag: 'BOOSTER', volleyFactor: 1.0, fireRateBias: 1.0, range: 11.5 },
    { baseId: 'crimson_vanguard', minRound: 2, archetype: 'heavy', roleTag: 'DUAL CANNON', volleyFactor: 1.85, fireRateBias: 0.92, range: 14.0 },
    { baseId: 'tempest_striker', minRound: 2, archetype: 'skirmisher', roleTag: 'TRIPLE STRIKE', volleyFactor: 2.1, fireRateBias: 1.0, range: 14.0 },

    { baseId: 'titan_detonator', minRound: 3, archetype: 'heavy', roleTag: 'AIRBURST', volleyFactor: 1.35, fireRateBias: 0.76, range: 13.5 },
    { baseId: 'calliope', minRound: 3, archetype: 'artillery', roleTag: 'ROCKET RACK', volleyFactor: 7.5, fireRateBias: 0.65, range: 15.0 },
    { baseId: 'obsidian_colossus', minRound: 3, archetype: 'heavy', roleTag: 'COLOSSUS', volleyFactor: 1.4, fireRateBias: 0.8, range: 14.0 },
    { baseId: 'apex_predator', minRound: 3, archetype: 'burst', roleTag: 'APEX HOMING', volleyFactor: 2.9, fireRateBias: 0.84, range: 14.5 }
  ];

  function getBalancedDraftChoices(roundCleared) {
    const r = Math.max(1, Math.floor(roundCleared || 1));
    // Target overall combat budget starts intentionally modest in Round 1 and scales up strongly each wave
    const budgetHp = 64 + (r - 1) * 28 + Math.pow(r - 1, 1.25) * 7;
    const budgetDps = 21 + (r - 1) * 9.5 + Math.pow(r - 1, 1.15) * 3.2;

    const tierInfo = r <= 2
      ? { label: 'TIER I - LIGHT DIVISION', speedBonus: 0.88 }
      : r <= 4
        ? { label: 'TIER II - VETERAN ARMOR', speedBonus: 0.96 }
        : r <= 7
          ? { label: 'TIER III - ELITE CORPS', speedBonus: 1.04 }
          : { label: 'TIER IV - APEX COMMAND', speedBonus: 1.12 };

    const archMod = {
      assault:    { hp: 1.00, dps: 1.00, spd: 1.00 },
      heavy:      { hp: 1.28, dps: 0.88, spd: 0.88 },
      skirmisher: { hp: 0.84, dps: 1.12, spd: 1.18 },
      artillery:  { hp: 0.82, dps: 1.15, spd: 0.92 },
      burst:      { hp: 0.90, dps: 1.08, spd: 1.02 },
      support:    { hp: 1.14, dps: 0.82, spd: 1.04 }
    };

    const eligible = SURVIVAL_DRAFT_ROSTER.filter((e) => r >= e.minRound);
    const pool = [...eligible];
    // Fisher-Yates shuffle
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    // Pick 3 distinct entries, preferring distinct archetypes for meaningful tactical choice at similar power
    const picked = [];
    const usedIds = new Set();
    const usedArch = new Set();
    for (const item of pool) {
      const key = item.baseId || `sup_${item.supportKey}`;
      if (usedIds.has(key) || usedArch.has(item.archetype)) continue;
      picked.push(item);
      usedIds.add(key);
      usedArch.add(item.archetype);
      if (picked.length === 3) break;
    }
    if (picked.length < 3) {
      for (const item of pool) {
        const key = item.baseId || `sup_${item.supportKey}`;
        if (usedIds.has(key)) continue;
        picked.push(item);
        usedIds.add(key);
        if (picked.length === 3) break;
      }
    }

    return picked.map((entry, idx) => {
      const src = entry.baseId
        ? TANKS.find((t) => t.id === entry.baseId)
        : SUPPORT_TANKS[entry.supportKey];
      const mod = archMod[entry.archetype] || archMod.assault;

      // Subtle +-4% organic variance so choices are well balanced yet distinct
      const jitter = 0.96 + Math.random() * 0.08;
      const baseSpd = (src && (src.baseSpeed || src.speed)) || 3.4;
      const scaledSpd = +Math.max(2.1, Math.min(5.2, baseSpd * tierInfo.speedBonus * mod.spd)).toFixed(2);
      const scaledHp = Math.max(45, Math.round(budgetHp * mod.hp * jitter));

      const rawRate = (src && (src.baseFireRate || src.fireRate)) || 1.4;
      const clampedRate = Math.max(0.7, Math.min(4.2, rawRate * (entry.fireRateBias || 1.0) * (0.94 + Math.min(0.28, (r - 1) * 0.035))));
      const fireRate = +clampedRate.toFixed(2);

      const targetDps = budgetDps * mod.dps * (2.0 - jitter);
      const vFactor = entry.volleyFactor || 1.0;
      const isMedic = entry.supportKey === 'heal';
      const isBooster = entry.supportKey === 'speed';

      const perShotDmg = (isMedic || isBooster)
        ? 0
        : Math.max(3, Math.round((targetDps / (fireRate * vFactor)) * 10) / 10);

      const healAmount = isMedic ? Math.round(22 + r * 7) : 0;
      const buffDuration = isBooster ? +(4.5 + Math.min(4.0, r * 0.35)).toFixed(1) : 0;
      const slowDuration = entry.supportKey === 'net' ? +(2.8 + Math.min(2.5, r * 0.25)).toFixed(1) : 0;
      const secDamage = entry.secFactor ? Math.round(perShotDmg * entry.secFactor) : 0;
      const secRate = entry.secRateBias ? +Math.max(0.35, fireRate * entry.secRateBias).toFixed(2) : 0;

      const resolvedWeapon = src.weaponType === 'twin_cannon' ? 'heavy_dual' : (src.weaponType || 'cannon');
      const role = src.role || 'battle';

      return {
        draftOptionIdx: idx,
        id: `draft_${src.id}_w${r}_${idx}`,
        templateId: src.id,
        name: src.name,
        role,
        roleTag: entry.roleTag,
        tierLabel: tierInfo.label,
        archetype: entry.archetype,
        weaponType: resolvedWeapon,
        weaponLabel: src.weaponLabel || 'Main Cannon',
        hullStyle: src.hullStyle || undefined,
        hullColor: src.hullColor,
        trimColor: src.trimColor,
        turretColor: src.turretColor,
        useCamo: !!src.useCamo,
        fixedHull: !!src.fixedHull,
        hp: scaledHp,
        maxHp: scaledHp,
        damage: perShotDmg,
        secondaryDamage: secDamage,
        secondaryFireRate: secRate,
        healAmount,
        buffDuration,
        slowDuration,
        fireRate,
        speed: scaledSpd,
        range: entry.range || 13.0,
        projectilesPerBarrel: src.projectilesPerBarrel,
        missileCount: src.missileCount,
        shotCount: src.shotCount,
        stagger: src.stagger,
        spread: src.spread,
        bounces: src.bounces || 0,
        splashRadius: src.splashRadius,
        projectileSpeed: src.projectileSpeed,
        homingTurnRate: src.homingTurnRate,
        homingRange: src.homingRange,
        powerRating: Math.round((budgetHp * 0.5 + budgetDps * 2.2) * (0.98 + jitter * 0.02))
      };
    });
  }

  // =========================================================================
  // GOOGLE SHEET TEST SYSTEM (M1, arti, tri, SB + 5-Slot Modular Items)
  // Unmentioned tanks and items remain in TANKS & SPECIALIZED_PARTS, just unavailable.
  // =========================================================================
  const SHEET_TEST_CONFIG = {
    enabled: true,
    availableTankIds: [
      'rookie', 'artillery', 'tri_cannon', 'dreadnought',
      'scatter_bastion', 'seeker_quad', 'iron_vulcan',
      'titan_detonator', 'bulldozer', 'calliope', 'trapper',
      'tiger', 't34_85', 'siege_tank',
      'ai_patrol', 'ai_raider', 'ai_ricochet', 'ai_bruiser', 'ai_missile', 'ai_laser', 'ai_commando', 'ai_sniper', 'ai_octo', 'ai_bomber', 'ai_shielder', 'ai_flamer',
      'campaign_w5', 'campaign_w10', 'campaign_w15', 'campaign_w20', 'campaign_w25', 'campaign_w30', 'campaign_w35', 'ninja', 'teleporter', 'burst_striker',
      'phantom_recon', 'crimson_vanguard', 'obsidian_colossus', 'apex_predator', 'tempest_striker'
    ],
    tankStats: {
      rookie: {
        sheetName: 'M1',
        health: 120,
        damageMult: 1.0,
        shotSpeedMult: 1.0,
        fireRateMult: 1.0,
        turnSpeedMult: 1.0,
        speedMult: 1.0,
        critChanceMult: 1.0,
        critDamageMult: 1.5,
        damageReduction: 0.0,
        reflectionChance: 0.05,
        comments: 'Well-balanced main battle tank combining solid armor, mobility, and steady firepower'
      },
      artillery: {
        sheetName: 'arti',
        health: 100,
        damageMult: 1.2,
        shotSpeedMult: 0.8,
        fireRateMult: 0.8,
        turnSpeedMult: 1.0,
        speedMult: 0.9,
        critChanceMult: 3.0,
        critDamageMult: 1.5,
        damageReduction: 0.0,
        reflectionChance: 0.0,
        comments: 'arcing shot'
      },
      tri_cannon: {
        sheetName: 'tri',
        health: 300,
        damageMult: 0.8,
        shotSpeedMult: 0.9,
        fireRateMult: 0.5,
        turnSpeedMult: 1.0,
        speedMult: 1.0,
        critChanceMult: 0.25,
        critDamageMult: 1.25,
        damageReduction: 0.0,
        reflectionChance: 0.10,
        comments: '3 shot cannon'
      },
      dreadnought: {
        sheetName: 'SB',
        health: 200,
        damageMult: 3.0,
        shotSpeedMult: 1.5,
        fireRateMult: 0.5,
        turnSpeedMult: 1.0,
        speedMult: 1.0,
        critChanceMult: 1.0,
        critDamageMult: 2.0,
        damageReduction: 0.05,
        reflectionChance: 0.10,
        comments: 'small splash'
      },
      twin_viper: {
        sheetName: 'Twin Viper',
        health: 165,
        damageMult: 0.45,
        shotSpeedMult: 1.15,
        fireRateMult: 2.2,
        turnSpeedMult: 1.1,
        speedMult: 1.05,
        critChanceMult: 1.2,
        critDamageMult: 1.4,
        damageReduction: 0.0,
        reflectionChance: 0.02,
        comments: 'High-RPM twin MG + missile skirmisher'
      },
      scatter_bastion: {
        sheetName: 'Scatter Bastion',
        health: 180,
        damageMult: 0.75,
        shotSpeedMult: 0.9,
        fireRateMult: 0.75,
        turnSpeedMult: 0.95,
        speedMult: 0.98,
        critChanceMult: 1.0,
        critDamageMult: 1.5,
        damageReduction: 0.05,
        reflectionChance: 0.05,
        comments: 'Side-arcing scatter artillery'
      },
      seeker_quad: {
        sheetName: 'Seeker Quad',
        health: 190,
        damageMult: 0.55,
        shotSpeedMult: 1.0,
        fireRateMult: 0.45,
        turnSpeedMult: 1.0,
        speedMult: 1.0,
        critChanceMult: 1.25,
        critDamageMult: 1.5,
        damageReduction: 0.03,
        reflectionChance: 0.05,
        comments: 'Quad homing salvo'
      },
      iron_vulcan: {
        sheetName: 'Iron Vulcan',
        health: 210,
        damageMult: 0.50,
        shotSpeedMult: 1.2,
        fireRateMult: 2.3,
        turnSpeedMult: 0.95,
        speedMult: 0.95,
        critChanceMult: 1.0,
        critDamageMult: 1.35,
        damageReduction: 0.08,
        reflectionChance: 0.08,
        comments: 'Armored twin heavy MG'
      },
      titan_detonator: {
        sheetName: 'Titan Detonator',
        health: 240,
        damageMult: 2.6,
        shotSpeedMult: 0.75,
        fireRateMult: 0.65,
        turnSpeedMult: 0.9,
        speedMult: 0.90,
        critChanceMult: 1.0,
        critDamageMult: 1.75,
        damageReduction: 0.10,
        reflectionChance: 0.08,
        comments: 'Remote-detonated heavy blast shell'
      },
      bulldozer: {
        sheetName: 'Goliath Bulldozer',
        health: 260,
        damageMult: 1.1,
        shotSpeedMult: 1.0,
        fireRateMult: 1.1,
        turnSpeedMult: 1.05,
        speedMult: 1.05,
        critChanceMult: 0.8,
        critDamageMult: 1.4,
        damageReduction: 0.12,
        reflectionChance: 0.12,
        comments: 'Front ramming blade tank'
      },
      calliope: {
        sheetName: 'T34 Calliope',
        health: 195,
        damageMult: 0.35,
        shotSpeedMult: 0.95,
        fireRateMult: 0.4,
        turnSpeedMult: 1.0,
        speedMult: 0.98,
        critChanceMult: 1.1,
        critDamageMult: 1.5,
        damageReduction: 0.02,
        reflectionChance: 0.04,
        comments: 'Multi-rocket barrage rack'
      },
      trapper: {
        sheetName: 'Net Trapper',
        health: 180,
        damageMult: 0.85,
        shotSpeedMult: 1.05,
        fireRateMult: 0.85,
        turnSpeedMult: 1.05,
        speedMult: 1.02,
        critChanceMult: 1.1,
        critDamageMult: 1.4,
        damageReduction: 0.04,
        reflectionChance: 0.05,
        comments: 'Snaring net launcher'
      },
      tiger: {
        sheetName: 'Tiger I',
        health: 160,
        damageMult: 1.15,
        shotSpeedMult: 1.05,
        fireRateMult: 1.0,
        turnSpeedMult: 0.95,
        speedMult: 0.98,
        critChanceMult: 1.15,
        critDamageMult: 1.6,
        damageReduction: 0.08,
        reflectionChance: 0.08,
        comments: 'Heavy armored main battle tank'
      },
      t34_85: {
        sheetName: 'T-34-85',
        health: 125,
        damageMult: 1.1,
        shotSpeedMult: 1.05,
        fireRateMult: 1.05,
        turnSpeedMult: 1.1,
        speedMult: 1.10,
        critChanceMult: 1.15,
        critDamageMult: 1.5,
        damageReduction: 0.02,
        reflectionChance: 0.05,
        comments: 'Fast flanker medium tank'
      },
      siege_tank: {
        sheetName: 'Heavy Siege Tank',
        health: 170,
        damageMult: 1.45,
        shotSpeedMult: 1.15,
        fireRateMult: 0.85,
        turnSpeedMult: 0.9,
        speedMult: 0.90,
        critChanceMult: 1.25,
        critDamageMult: 1.75,
        damageReduction: 0.06,
        reflectionChance: 0.06,
        comments: 'Deployable siege mode artillery'
      },
      phantom_recon: {
        sheetName: 'Phantom Recon',
        health: 135,
        damageMult: 1.35,
        shotSpeedMult: 1.4,
        fireRateMult: 1.0,
        turnSpeedMult: 1.2,
        speedMult: 1.15,
        critChanceMult: 1.6,
        critDamageMult: 1.85,
        damageReduction: 0.0,
        reflectionChance: 0.08,
        comments: 'High-velocity sniper recon'
      },
      crimson_vanguard: {
        sheetName: 'Crimson Vanguard',
        health: 165,
        damageMult: 0.95,
        shotSpeedMult: 1.1,
        fireRateMult: 1.35,
        turnSpeedMult: 1.05,
        speedMult: 1.02,
        critChanceMult: 1.25,
        critDamageMult: 1.6,
        damageReduction: 0.05,
        reflectionChance: 0.06,
        comments: 'Twin-cannon assault vanguard'
      },
      obsidian_colossus: {
        sheetName: 'Obsidian Colossus',
        health: 260,
        damageMult: 2.3,
        shotSpeedMult: 0.8,
        fireRateMult: 0.65,
        turnSpeedMult: 0.85,
        speedMult: 0.86,
        critChanceMult: 1.1,
        critDamageMult: 1.8,
        damageReduction: 0.14,
        reflectionChance: 0.12,
        comments: 'Super-heavy detonator fortress'
      },
      apex_predator: {
        sheetName: 'Apex Predator',
        health: 160,
        damageMult: 0.70,
        shotSpeedMult: 1.15,
        fireRateMult: 0.55,
        turnSpeedMult: 1.1,
        speedMult: 1.08,
        critChanceMult: 1.4,
        critDamageMult: 1.7,
        damageReduction: 0.04,
        reflectionChance: 0.08,
        comments: 'High-speed quad homing interceptor'
      },
      tempest_striker: {
        sheetName: 'Tempest Striker',
        health: 185,
        damageMult: 1.05,
        shotSpeedMult: 1.1,
        fireRateMult: 0.95,
        turnSpeedMult: 1.08,
        speedMult: 1.04,
        critChanceMult: 1.2,
        critDamageMult: 1.6,
        damageReduction: 0.05,
        reflectionChance: 0.10,
        comments: 'Triple-barrel burst striker'
      },
      ai_patrol: {
        sheetName: 'Patrol Tank',
        health: 95,
        damageMult: 0.9,
        shotSpeedMult: 1.05,
        fireRateMult: 1.1,
        turnSpeedMult: 1.15,
        speedMult: 1.08,
        critChanceMult: 1.1,
        critDamageMult: 1.5,
        damageReduction: 0.0,
        reflectionChance: 0.04,
        comments: 'Captured AI Patrol Tank'
      },
      ai_raider: {
        sheetName: 'Autocannon Raider',
        health: 105,
        damageMult: 0.65,
        shotSpeedMult: 1.05,
        fireRateMult: 1.45,
        turnSpeedMult: 1.05,
        speedMult: 0.98,
        critChanceMult: 1.0,
        critDamageMult: 1.5,
        damageReduction: 0.02,
        reflectionChance: 0.04,
        comments: 'Captured AI Autocannon Raider'
      },
      ai_ricochet: {
        sheetName: 'Ricochet Striker',
        health: 115,
        damageMult: 0.95,
        shotSpeedMult: 1.1,
        fireRateMult: 0.95,
        turnSpeedMult: 1.0,
        speedMult: 0.95,
        critChanceMult: 1.2,
        critDamageMult: 1.6,
        damageReduction: 0.02,
        reflectionChance: 0.08,
        comments: 'Captured AI Ricochet Striker'
      },
      ai_bruiser: {
        sheetName: 'Heavy Bruiser',
        health: 175,
        damageMult: 1.05,
        shotSpeedMult: 0.95,
        fireRateMult: 0.85,
        turnSpeedMult: 0.9,
        speedMult: 0.82,
        critChanceMult: 1.0,
        critDamageMult: 1.5,
        damageReduction: 0.08,
        reflectionChance: 0.08,
        comments: 'Captured AI Heavy Bruiser'
      },
      ai_missile: {
        sheetName: 'Missile Carrier',
        health: 135,
        damageMult: 1.15,
        shotSpeedMult: 1.0,
        fireRateMult: 0.78,
        turnSpeedMult: 0.95,
        speedMult: 0.88,
        critChanceMult: 1.1,
        critDamageMult: 1.6,
        damageReduction: 0.04,
        reflectionChance: 0.05,
        comments: 'Captured AI Missile Carrier'
      },
      ai_laser: {
        sheetName: 'Laser Sentinel',
        health: 120,
        damageMult: 1.1,
        shotSpeedMult: 1.2,
        fireRateMult: 0.72,
        turnSpeedMult: 1.05,
        speedMult: 0.9,
        critChanceMult: 1.35,
        critDamageMult: 1.7,
        damageReduction: 0.02,
        reflectionChance: 0.05,
        comments: 'Captured AI Laser Sentinel'
      },
      ai_commando: {
        sheetName: 'Elite Commando',
        health: 200,
        damageMult: 1.15,
        shotSpeedMult: 1.1,
        fireRateMult: 1.0,
        turnSpeedMult: 1.1,
        speedMult: 1.02,
        critChanceMult: 1.25,
        critDamageMult: 1.65,
        damageReduction: 0.06,
        reflectionChance: 0.08,
        comments: 'Captured AI Elite Commando'
      },
      ai_sniper: {
        sheetName: 'Sniper Tank',
        health: 135,
        damageMult: 1.0,
        shotSpeedMult: 2.0,
        fireRateMult: 1.0,
        turnSpeedMult: 1.15,
        speedMult: 1.0,
        critChanceMult: 1.25,
        critDamageMult: 1.7,
        damageReduction: 0.02,
        reflectionChance: 0.04,
        comments: 'Captured AI Sniper Tank (3s lock-on, 2s x5 guaranteed shots from cover)'
      },
      ai_octo: {
        sheetName: 'Octo-Turret',
        health: 165,
        damageMult: 1.0,
        shotSpeedMult: 1.0,
        fireRateMult: 1.0,
        turnSpeedMult: 1.0,
        speedMult: 1.0,
        critChanceMult: 1.0,
        critDamageMult: 1.45,
        damageReduction: 0.04,
        reflectionChance: 0.05,
        comments: 'Captured AI Octo-Turret (8-way radial turret firing all 8 directions simultaneously)'
      },
      ai_bomber: {
        sheetName: 'Nitro Bomber',
        health: 20,
        damageMult: 1.0,
        shotSpeedMult: 1.0,
        fireRateMult: 1.0,
        turnSpeedMult: 1.35,
        speedMult: 1.0,
        critChanceMult: 1.0,
        critDamageMult: 1.3,
        damageReduction: 0.0,
        reflectionChance: 0.0,
        comments: 'Ultra-fast 20 HP explosive rusher dealing 40 AoE damage on detonation'
      },
      ai_shielder: {
        sheetName: 'Aegis Shielder',
        health: 170,
        damageMult: 1.0,
        shotSpeedMult: 1.0,
        fireRateMult: 1.0,
        turnSpeedMult: 1.0,
        speedMult: 1.0,
        critChanceMult: 1.0,
        critDamageMult: 1.4,
        damageReduction: 0.05,
        reflectionChance: 0.04,
        comments: '3-wide front energy barrier (3 hits, blue to red) allowing allies to shoot through'
      },
      ai_flamer: {
        sheetName: 'Pyro Flamethrower',
        health: 145,
        damageMult: 1.0,
        shotSpeedMult: 1.0,
        fireRateMult: 1.0,
        turnSpeedMult: 1.15,
        speedMult: 1.0,
        critChanceMult: 1.0,
        critDamageMult: 1.4,
        damageReduction: 0.03,
        reflectionChance: 0.02,
        comments: 'Continuous 3-block 60-degree cone flamethrower inflicting burn and fire damage'
      },
      campaign_w5: {
        sheetName: 'Potion Tank',
        health: 155,
        damageMult: 0.95,
        shotSpeedMult: 1.0,
        fireRateMult: 0.95,
        turnSpeedMult: 1.1,
        speedMult: 1.02,
        critChanceMult: 1.1,
        critDamageMult: 1.5,
        damageReduction: 0.04,
        reflectionChance: 0.05,
        comments: 'AoE potion launcher cycling Burn, Freeze, 50% Slow, and 50% Weaken'
      },
      campaign_w10: {
        sheetName: 'Medic Tank',
        health: 165,
        damageMult: 0.0,
        shotSpeedMult: 1.0,
        fireRateMult: 1.0,
        turnSpeedMult: 1.1,
        speedMult: 1.0,
        critChanceMult: 1.0,
        critDamageMult: 1.5,
        damageReduction: 0.05,
        reflectionChance: 0.05,
        comments: 'AI Field Medic Tank firing Nanite Repair Orbs'
      },
      campaign_w15: {
        sheetName: 'Boomerang',
        health: 175,
        damageMult: 1.15,
        shotSpeedMult: 1.1,
        fireRateMult: 1.0,
        turnSpeedMult: 1.15,
        speedMult: 1.05,
        critChanceMult: 1.25,
        critDamageMult: 1.6,
        damageReduction: 0.05,
        reflectionChance: 0.08,
        comments: 'Fires boomerangs 8 blocks ahead that return on max range or wall hit'
      },
      campaign_w20: {
        sheetName: 'Jouster',
        health: 245,
        damageMult: 2.2,
        shotSpeedMult: 1.0,
        fireRateMult: 0.55,
        turnSpeedMult: 1.0,
        speedMult: 1.04,
        critChanceMult: 1.2,
        critDamageMult: 1.6,
        damageReduction: 0.12,
        reflectionChance: 0.1,
        comments: 'Kinetic lance dash up to 5 blocks, deals 10% remaining HP self-recoil'
      },
      campaign_w25: {
        sheetName: 'Sensor',
        health: 185,
        damageMult: 1.35,
        shotSpeedMult: 1.15,
        fireRateMult: 0.95,
        turnSpeedMult: 1.1,
        speedMult: 1.02,
        critChanceMult: 1.3,
        critDamageMult: 1.65,
        damageReduction: 0.06,
        reflectionChance: 0.08,
        comments: 'Hits enemies anywhere along their path between shot and impact'
      },
      campaign_w30: {
        sheetName: 'Archer',
        health: 165,
        damageMult: 1.0,
        shotSpeedMult: 1.35,
        fireRateMult: 0.95,
        turnSpeedMult: 1.15,
        speedMult: 1.08,
        critChanceMult: 1.4,
        critDamageMult: 1.75,
        damageReduction: 0.04,
        reflectionChance: 0.06,
        comments: 'Deals increased damage the farther the arrow travels'
      },
      campaign_w35: {
        sheetName: 'Splitter',
        health: 255,
        damageMult: 2.1,
        shotSpeedMult: 0.85,
        fireRateMult: 0.9,
        turnSpeedMult: 0.95,
        speedMult: 0.96,
        critChanceMult: 1.2,
        critDamageMult: 1.65,
        damageReduction: 0.12,
        reflectionChance: 0.1,
        comments: 'Manual detonation splitting into 10 shrapnel rounds at 20% damage each'
      },
      ninja: {
        sheetName: 'Ninja',
        health: 150,
        damageMult: 1.25,
        shotSpeedMult: 1.2,
        fireRateMult: 1.3,
        turnSpeedMult: 1.25,
        speedMult: 1.18,
        critChanceMult: 1.5,
        critDamageMult: 1.8,
        damageReduction: 0.04,
        reflectionChance: 0.1,
        comments: 'Becomes invisible for 3 seconds after each kill'
      },
      teleporter: {
        sheetName: 'Teleporter',
        health: 145,
        damageMult: 1.25,
        shotSpeedMult: 1.15,
        fireRateMult: 1.0,
        turnSpeedMult: 1.1,
        speedMult: 1.05,
        critChanceMult: 1.1,
        critDamageMult: 1.5,
        damageReduction: 0.04,
        reflectionChance: 0.05,
        comments: 'Shot spawns a translucent ghost projectile on impact; second click teleports up to 25 blocks'
      },
      burst_striker: {
        sheetName: 'Burst Striker',
        health: 150,
        damageMult: 0.7,
        shotSpeedMult: 1.2,
        fireRateMult: 1.0,
        turnSpeedMult: 1.15,
        speedMult: 1.08,
        critChanceMult: 1.15,
        critDamageMult: 1.5,
        damageReduction: 0.04,
        reflectionChance: 0.05,
        comments: 'Fires 3-round rapid bursts with ~0.5s delay between bursts'
      }
    },
    partIds: [
      'sheet_gun_base',
      'sheet_gun_heavy',
      'sheet_gun_highv',
      'sheet_gun_mg',
      'sheet_gun_plasma',
      'sheet_tread_titan',
      'sheet_engine_v12',
      'sheet_turret_overlord',
      'sheet_armor_composite'
    ],
    defaultParts: {
      gun: 'sheet_gun_base',
      tread: 'sheet_tread_titan',
      engine: 'sheet_engine_v12',
      turret: 'sheet_turret_overlord',
      armor: 'sheet_armor_composite'
    }
  };

  const SHEET_PARTS = [
    {
      id: 'sheet_gun_base',
      subsystem: 'gun',
      name: 'base',
      desc: 'Standard baseline cannon (DMG 20, Shot Spd 1, ROF 1).',
      orderCost: 0,
      isDefault: true,
      archetypeLabel: 'GUN • BASELINE',
      sheetStats: { damage: 20, shotSpeed: 1, fireRate: 1 },
      stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 1.0 },
      internalTiers: [{ tier: 0, label: 'Mk I', cost: 0, bonuses: {}, summary: 'Sheet baseline gun' }]
    },
    {
      id: 'sheet_gun_heavy',
      subsystem: 'gun',
      name: 'Heavy',
      desc: 'High-impact heavy cannon (DMG 40, Shot Spd 1, ROF 0.8).',
      orderCost: 80,
      isDefault: false,
      archetypeLabel: 'GUN • HEAVY',
      sheetStats: { damage: 40, shotSpeed: 1, fireRate: 0.8 },
      stats: { damageMult: 2.0, fireRateMult: 0.8, bulletSpeedMult: 1.0 },
      internalTiers: [{ tier: 0, label: 'Mk I', cost: 0, bonuses: {}, summary: 'DMG 40 • Shot Spd 1 • ROF 0.8' }]
    },
    {
      id: 'sheet_gun_highv',
      subsystem: 'gun',
      name: 'High V',
      desc: 'High-velocity barrel (DMG 20, Shot Spd 3, ROF 1).',
      orderCost: 90,
      isDefault: false,
      archetypeLabel: 'GUN • HIGH VELOCITY',
      sheetStats: { damage: 20, shotSpeed: 3, fireRate: 1 },
      stats: { damageMult: 1.0, fireRateMult: 1.0, bulletSpeedMult: 3.0 },
      internalTiers: [{ tier: 0, label: 'Mk I', cost: 0, bonuses: {}, summary: 'DMG 20 • Shot Spd 3 • ROF 1' }]
    },
    {
      id: 'sheet_gun_mg',
      subsystem: 'gun',
      name: 'MG',
      desc: 'Rapid machine gun (DMG 5, Shot Spd 4, Rapid Fire).',
      orderCost: 100,
      isDefault: false,
      archetypeLabel: 'GUN • RAPID MG',
      sheetStats: { damage: 5, shotSpeed: 4, fireRate: 4.0 },
      stats: { damageMult: 0.25, fireRateMult: 4.0, bulletSpeedMult: 4.0 },
      internalTiers: [{ tier: 0, label: 'Mk I', cost: 0, bonuses: {}, summary: 'DMG 5 • Shot Spd 4 • ROF 4.0' }]
    },
    {
      id: 'sheet_gun_plasma',
      subsystem: 'gun',
      name: 'Plasma Cannon Mk I',
      desc: 'Standard high-velocity energy gun (DMG 120, Shot Spd 45, ROF 1.8).',
      orderCost: 220,
      isDefault: false,
      archetypeLabel: 'GUN • ENERGY',
      sheetStats: { damage: 120, shotSpeed: 45, fireRate: 1.8 },
      stats: { damageMult: 6.0, fireRateMult: 1.8, bulletSpeedMult: 4.5 },
      internalTiers: [{ tier: 0, label: 'Mk I', cost: 0, bonuses: {}, summary: 'DMG 120 • Shot Spd 45 • ROF 1.8' }]
    },
    {
      id: 'sheet_tread_titan',
      subsystem: 'tread',
      name: 'Titan Reinforced Tracks',
      desc: 'Heavy all-terrain treads with solid traverse (Turn 32, Spd 18).',
      orderCost: 0,
      isDefault: true,
      archetypeLabel: 'TREAD • ALL-TERRAIN',
      sheetStats: { turningSpeed: 32, speed: 18 },
      stats: { speedMult: 1.0, turnRateMult: 1.0 },
      internalTiers: [{ tier: 0, label: 'Mk I', cost: 0, bonuses: {}, summary: 'Turn 32 • Speed 18' }]
    },
    {
      id: 'sheet_engine_v12',
      subsystem: 'engine',
      name: 'V12 Hyper-Turbo',
      desc: 'High-output engine adding mobility and hull integrity (Spd +55, HP +250).',
      orderCost: 0,
      isDefault: true,
      archetypeLabel: 'ENGINE • HYPER-TURBO',
      sheetStats: { speed: 55, health: 250 },
      stats: { speedMult: 1.0, hpMult: 1.0 },
      internalTiers: [{ tier: 0, label: 'Mk I', cost: 0, bonuses: {}, summary: 'Speed +55 • Health +250' }]
    },
    {
      id: 'sheet_turret_overlord',
      subsystem: 'turret',
      name: 'Overlord Swivel Mount',
      desc: 'Precision turret enhancing crit stats with minor speed penalty (DMG +40, Spd -5, Crit 15%, Crit DMG 175%).',
      orderCost: 0,
      isDefault: true,
      archetypeLabel: 'TURRET • PRECISION',
      sheetStats: { damage: 40, speed: -5, critChance: 0.15, critDamage: 1.75 },
      stats: { damageMult: 1.0, speedMult: 1.0 },
      internalTiers: [{ tier: 0, label: 'Mk I', cost: 0, bonuses: {}, summary: 'DMG +40 • Crit 15% • Crit DMG 175%' }]
    },
    {
      id: 'sheet_armor_composite',
      subsystem: 'armor',
      name: 'Composite Reactive Plating',
      desc: 'Heavy protective armor plate with deflection chance (HP +500, Spd -10, DR 25%, Reflect 10%).',
      orderCost: 0,
      isDefault: true,
      archetypeLabel: 'ARMOR • REACTIVE',
      sheetStats: { speed: -10, health: 500, damageReduction: 0.25, reflectionChance: 0.10 },
      stats: { hpMult: 1.0, speedMult: 1.0 },
      internalTiers: [{ tier: 0, label: 'Mk I', cost: 0, bonuses: {}, summary: 'HP +500 • DR 25% • Reflect 10%' }]
    }
  ];

  for (const sp of SHEET_PARTS) {
    SPECIALIZED_PARTS[sp.id] = sp;
  }

  const TANK_STAT_UPGRADES = [
    {
      key: 'health',
      name: 'Hull Plating',
      desc: 'Increases base tank health addition.',
      maxTier: 5,
      costs: [250, 600, 1200, 2200, 3500],
      perTier: 20,
      formatVal: (ts, tier) => `${(ts.health || 100) + tier * 20} HP`,
      formatStep: () => '+20 HP'
    },
    {
      key: 'damageMult',
      name: 'Damage Amp',
      desc: 'Increases tank damage multiplier.',
      maxTier: 5,
      costs: [250, 600, 1200, 2200, 3500],
      perTier: 0.10,
      formatVal: (ts, tier) => `${+((ts.damageMult || 1) + tier * 0.10).toFixed(2)}x`,
      formatStep: () => '+0.10x DMG'
    },
    {
      key: 'fireRateMult',
      name: 'Auto-Loader',
      desc: 'Increases tank fire rate multiplier.',
      maxTier: 5,
      costs: [250, 600, 1200, 2200, 3500],
      perTier: 0.08,
      formatVal: (ts, tier) => `${+((ts.fireRateMult || 1) + tier * 0.08).toFixed(2)}x`,
      formatStep: () => '+0.08x ROF'
    },
    {
      key: 'speedMult',
      name: 'Drive Train',
      desc: 'Increases tank speed multiplier.',
      maxTier: 5,
      costs: [250, 600, 1200, 2200, 3500],
      perTier: 0.06,
      formatVal: (ts, tier) => `${+((ts.speedMult || 1) + tier * 0.06).toFixed(2)}x`,
      formatStep: () => '+0.06x SPD'
    },
    {
      key: 'shotSpeedMult',
      name: 'Propellant Boost',
      desc: 'Increases tank shot speed multiplier.',
      maxTier: 5,
      costs: [250, 600, 1200, 2200, 3500],
      perTier: 0.10,
      formatVal: (ts, tier) => `${+((ts.shotSpeedMult || 1) + tier * 0.10).toFixed(2)}x`,
      formatStep: () => '+0.10x VEL'
    },
    {
      key: 'critMult',
      name: 'Crit Optics',
      desc: 'Increases tank crit chance & crit damage multipliers.',
      maxTier: 5,
      costs: [250, 600, 1200, 2200, 3500],
      perTier: 0.20,
      formatVal: (ts, tier) => `${+((ts.critChanceMult || 1) + tier * 0.20).toFixed(2)}x / ${+((ts.critDamageMult || 1) + tier * 0.15).toFixed(2)}x`,
      formatStep: () => '+0.2x / +0.15x'
    },
    {
      key: 'defense',
      name: 'Reactive Plating',
      desc: 'Increases tank damage reduction & reflection additions.',
      maxTier: 5,
      costs: [250, 600, 1200, 2200, 3500],
      perTier: 0.02,
      formatVal: (ts, tier) => `${Math.round(((ts.damageReduction || 0) + tier * 0.02) * 100)}% / ${Math.round(((ts.reflectionChance || 0) + tier * 0.02) * 100)}%`,
      formatStep: () => '+2% / +2%'
    }
  ];

  const AI_TANK_MASTERY_UPGRADES = [
    {
      statKey: 'damageDealt',
      name: 'Heavy Ordnance',
      statLabel: 'Damage Dealt',
      upgradeStat: 'damageMult',
      upgradeLabel: 'Damage',
      thresholds: [600, 1800, 4000, 7500, 12500],
      perTier: 0.08,
      color: '#ef4444',
      formatBonus: (tier) => `+${tier * 8}% DMG`,
      formatStep: () => '+8% DMG'
    },
    {
      statKey: 'kills',
      name: 'Combat Cadence',
      statLabel: 'Enemy Kills',
      upgradeStat: 'fireRateMult',
      upgradeLabel: 'Fire Rate',
      thresholds: [10, 25, 50, 90, 150],
      perTier: 0.07,
      color: '#f97316',
      formatBonus: (tier) => `+${tier * 7}% ROF`,
      formatStep: () => '+7% ROF'
    },
    {
      statKey: 'damageTaken',
      name: 'Battle-Hardened Hull',
      statLabel: 'Damage Absorbed',
      upgradeStat: 'hpMult',
      upgradeLabel: 'Max HP',
      thresholds: [300, 900, 2000, 3800, 6500],
      perTier: 0.10,
      color: '#22c55e',
      formatBonus: (tier) => `+${tier * 10}% HP`,
      formatStep: () => '+10% HP'
    },
    {
      statKey: 'distanceDriven',
      name: 'Field Mobility',
      statLabel: 'Blocks Driven',
      upgradeStat: 'speedMult',
      upgradeLabel: 'Move Speed',
      thresholds: [150, 450, 1000, 2000, 3500],
      perTier: 0.05,
      color: '#38bdf8',
      formatBonus: (tier) => `+${tier * 5}% SPD`,
      formatStep: () => '+5% SPD'
    },
    {
      statKey: 'shotsHit',
      name: 'High-Velocity Propellant',
      statLabel: 'Shots Hit',
      upgradeStat: 'shotSpeedMult',
      upgradeLabel: 'Shot Speed',
      thresholds: [35, 100, 220, 420, 700],
      perTier: 0.08,
      color: '#a855f7',
      formatBonus: (tier) => `+${tier * 8}% VEL`,
      formatStep: () => '+8% VEL'
    },
    {
      statKey: 'critsLanded',
      name: 'Precision Optics',
      statLabel: 'Critical Hits',
      upgradeStat: 'critMult',
      upgradeLabel: 'Crit Chance & Dmg',
      thresholds: [5, 15, 35, 65, 110],
      perTier: 0.25,
      color: '#facc15',
      formatBonus: (tier) => `+${tier * 2}% CH / +${tier * 15}% CD`,
      formatStep: () => '+2% CH / +15% CD'
    },
    {
      statKey: 'damageReduced',
      name: 'Composite Mitigation',
      statLabel: 'Damage Reduced',
      upgradeStat: 'damageReduction',
      upgradeLabel: 'Damage Reduction',
      thresholds: [50, 150, 350, 700, 1200],
      perTier: 0.025,
      color: '#14b8a6',
      formatBonus: (tier) => `+${+(tier * 2.5).toFixed(1)}% DR`,
      formatStep: () => '+2.5% DR'
    },
    {
      statKey: 'shotsReflected',
      name: 'Angled Deflector',
      statLabel: 'Shots Reflected',
      upgradeStat: 'reflectionChance',
      upgradeLabel: 'Reflect Chance',
      thresholds: [3, 8, 16, 28, 45],
      perTier: 0.025,
      color: '#60a5fa',
      formatBonus: (tier) => `+${+(tier * 2.5).toFixed(1)}% REFL`,
      formatStep: () => '+2.5% REFL'
    }
  ];

  // =========================================================================
  // CAMPAIGN II: TACTICAL STEALTH OPS (Unlocked after clearing Campaign I)
  // =========================================================================
  const TAC_1_MAP = [
    '########################################################', // 0
    '########################################################', // 1
    '####..............######################################', // 2  Room 5 (Extraction Vault)
    '####..............######################################', // 3
    '####...C....C.....========............................##', // 4
    '####......................................##..........##', // 5
    '####...##....##...........................##..........##', // 6
    '####..............######..########..######............##', // 7
    '####..............######..########..######...C....X...##', // 8
    '##################################..######............##', // 9  (sealed NW vertical shortcut)
    '##################################..######..######..####', // 10
    '########################............######..######..####', // 11 Room 4 (Security Hall)
    '########################...C....C...######..######..####', // 12
    '########################............######..######..####', // 13
    '########################....####....######..........####', // 14
    '########################............######..........####', // 15
    '##########################################..######..####', // 16
    '################....................######..######..####', // 17 Room 3 (Reactor Chamber)
    '################...##..........##...######..######..####', // 18
    '################....................========......X.####', // 19 (Brick flank + barrel)
    '################...C.....X......C...######..........####', // 20
    '################....................######..######..####', // 21
    '################...##..........##...######..######..####', // 22
    '################....................######..######..####', // 23
    '################..........==........######..######..####', // 24
    '##............##..######..##..######................####', // 25 Room 2 (Barracks) -> Corridor
    '##....C.......##..######......######................####', // 26
    '##..........................C.......................####', // 27
    '##............##..######......######..####..######..####', // 28
    '##..P.........##..######..##..######..####..######..####', // 29 Room 1 (Entry Dock)
    '##............##..........##........................####', // 30
    '########################################################'  // 31
  ];

  const CAMPAIGN_2_WORLDS = [
    { id: 'tactical',   name: 'WORLD 1: BLACK OPS',  sub: 'Missions 1–6 • Tactical Stealth',  playstyle: 'STEALTH' },
    { id: 'generators', name: 'WORLD 2: POWER GRID', sub: 'Missions 7–12 • Generator Siege', playstyle: 'GENERATOR SIEGE' }
  ];

  // Generator Siege Maps (Campaign II - World 2)
  // 1. Power Outage (34x24)
  const GEN_1_MAP = [
    '##################################', // 0
    '#................................#', // 1
    '#..........==........==..........#', // 2
    '#..........==........==..........#', // 3
    '#...C...................C........#', // 4
    '#..........##........##..........#', // 5
    '#..........##........##..........#', // 6
    '#................................#', // 7
    '#......===..............===......#', // 8
    '#................................#', // 9
    '#...........##......##...........#', // 10
    '#.....P.....##......##...........#', // 11
    '#...........##......##...........#', // 12
    '#................................#', // 13
    '#......===..............===......#', // 14
    '#................................#', // 15
    '#..........##........##..........#', // 16
    '#..........##........##..........#', // 17
    '#...C...................C........#', // 18
    '#..........==........==..........#', // 19
    '#..........==........==..........#', // 20
    '#................................#', // 21
    '#................................#', // 22
    '##################################'  // 23
  ];

  // 2. Gridlock Valley (38x26)
  const GEN_2_MAP = [
    '######################################', // 0
    '#....................................#', // 1
    '#........##..............##..........#', // 2
    '#........##....======....##..........#', // 3
    '#....C...........................C...#', // 4
    '#........==..............==..........#', // 5
    '#..............##..##................#', // 6
    '#..............##..##................#', // 7
    '#....................................#', // 8
    '#.....===........##........===.......#', // 9
    '#................##..................#', // 10
    '#....................................#', // 11
    '#......P.........==..................#', // 12
    '#....................................#', // 13
    '#................##..................#', // 14
    '#.....===........##........===.......#', // 15
    '#....................................#', // 16
    '#..............##..##................#', // 17
    '#..............##..##................#', // 18
    '#........==..............==..........#', // 19
    '#....C...........................C...#', // 20
    '#........##....======....##..........#', // 21
    '#........##..............##..........#', // 22
    '#....................................#', // 23
    '#....................................#', // 24
    '######################################'  // 25
  ];

  // 3. Frostbite Substation (40x28)
  const GEN_3_MAP = [
    '########################################', // 0
    '#......................................#', // 1
    '#.........==................==.........#', // 2
    '#.........##................##.........#', // 3
    '#....C............####............C....#', // 4
    '#.................####.................#', // 5
    '#.........==................==.........#', // 6
    '#......................................#', // 7
    '#.....####......======......####.......#', // 8
    '#......................................#', // 9
    '#...............##....##...............#', // 10
    '#...............##....##...............#', // 11
    '#......................................#', // 12
    '#......P........==....==...............#', // 13
    '#...............==....==...............#', // 14
    '#......................................#', // 15
    '#...............##....##...............#', // 16
    '#...............##....##...............#', // 17
    '#......................................#', // 18
    '#.....####......======......####.......#', // 19
    '#......................................#', // 20
    '#.........==................==.........#', // 21
    '#....C............####............C....#', // 22
    '#.................####.................#', // 23
    '#.........##................##.........#', // 24
    '#.........==................==.........#', // 25
    '#......................................#', // 26
    '########################################'  // 27
  ];

  // 4. Neon Conduit (42x28)
  const GEN_4_MAP = [
    '##########################################', // 0
    '#........................................#', // 1
    '#.........###................###.........#', // 2
    '#.........###......====......###.........#', // 3
    '#....C..............................C....#', // 4
    '#........................................#', // 5
    '#......===........####........===........#', // 6
    '#.................####...................#', // 7
    '#.........==................==...........#', // 8
    '#........................................#', // 9
    '#.............##........##...............#', // 10
    '#.............##........##...............#', // 11
    '#......===....................===........#', // 12
    '#......P.................................#', // 13
    '#........................................#', // 14
    '#......===....................===........#', // 15
    '#.............##........##...............#', // 16
    '#.............##........##...............#', // 17
    '#........................................#', // 18
    '#.........==................==...........#', // 19
    '#.................####...................#', // 20
    '#......===........####........===........#', // 21
    '#........................................#', // 22
    '#....C..............................C....#', // 23
    '#.........###......====......###.........#', // 24
    '#.........###................###.........#', // 25
    '#........................................#', // 26
    '##########################################'  // 27
  ];

  // 5. Caldera Dynamo (44x30)
  const GEN_5_MAP = [
    '############################################', // 0
    '#..........................................#', // 1
    '#..........###................###..........#', // 2
    '#..........###.....======.....###..........#', // 3
    '#....C................................C....#', // 4
    '#....................##....................#', // 5
    '#......====..........##..........====......#', // 6
    '#..........................................#', // 7
    '#...........###..............###...........#', // 8
    '#...........###..............###...........#', // 9
    '#....................==....................#', // 10
    '#......===...........==...........===......#', // 11
    '#..............##..........##..............#', // 12
    '#..............##..........##..............#', // 13
    '#......P...................................#', // 14
    '#..........................................#', // 15
    '#..............##..........##..............#', // 16
    '#..............##..........##..............#', // 17
    '#......===...........==...........===......#', // 18
    '#....................==....................#', // 19
    '#...........###..............###...........#', // 20
    '#...........###..............###...........#', // 21
    '#..........................................#', // 22
    '#......====..........##..........====......#', // 23
    '#....................##....................#', // 24
    '#....C................................C....#', // 25
    '#..........###.....======.....###..........#', // 26
    '#..........###................###..........#', // 27
    '#..........................................#', // 28
    '############################################'  // 29
  ];

  // 6. Overload Nexus (48x32)
  const GEN_6_MAP = [
    '################################################', // 0
    '#..............................................#', // 1
    '#..........###....................###..........#', // 2
    '#..........###.......======.......###..........#', // 3
    '#....C....................................C....#', // 4
    '#....................##..##....................#', // 5
    '#......====..........##..##..........====......#', // 6
    '#..............................................#', // 7
    '#...........####................####...........#', // 8
    '#...........####.......==.......####...........#', // 9
    '#......................==......................#', // 10
    '#......===............................===......#', // 11
    '#...............###..........###...............#', // 12
    '#...............###..........###...............#', // 13
    '#..............................................#', // 14
    '#......P..............====.....................#', // 15
    '#.....................====.....................#', // 16
    '#..............................................#', // 17
    '#...............###..........###...............#', // 18
    '#...............###..........###...............#', // 19
    '#......===............................===......#', // 20
    '#......................==......................#', // 21
    '#...........####.......==.......####...........#', // 22
    '#...........####................####...........#', // 23
    '#..............................................#', // 24
    '#......====..........##..##..........====......#', // 25
    '#....................##..##....................#', // 26
    '#....C....................................C....#', // 27
    '#..........###.......======.......###..........#', // 28
    '#..........###....................###..........#', // 29
    '#..............................................#', // 30
    '################################################'  // 31
  ];

  const CAMPAIGN_2_LEVELS = [
    {
      id: 'tac_1',
      num: 1,
      name: 'Operation Silent Corridor',
      world: 'tactical',
      biome: 'cyber',
      fogOfWar: false,
      isStealthMission: true,
      parTime: 480,
      reward: 950,
      enemyScale: 1.50,
      objectiveType: 'reach',
      objectivePoint: { x: 10.5, z: 4.5, radius: 1.65, label: 'EXTRACTION ZONE' },
      map: TAC_1_MAP,
      desc: 'Infiltrate the facility and reach the Extraction Zone in the NW Vault. Enemies do not know where you are until they spot you.',
      stealthSpawns: [
        // Room 1 & South Entry Corridors (crossfires on both exits)
        { code: '3', x: 11.5, z: 25.5, behavior: 'hold', watchAngle: Math.PI * 0.75, sweepAmp: 0.30 },
        { code: '4', x: 12.5, z: 27.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.25 },
        { code: '9', x: 34.5, z: 27.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.12 },
        { code: '6', x: 18.5, z: 30.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.22 },
        { code: '3', x: 24.5, z: 30.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.25 },
        { code: '2', x: 21.5, z: 27.5, behavior: 'wander', patrolRoute: [{ x: 15.5, z: 27.5 }, { x: 35.5, z: 27.5 }] },
        { code: '5', x: 31.5, z: 30.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.20 },
        { code: '9', x: 48.5, z: 30.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.14 },

        // Room 2 (East Hall) & East Vertical Corridors
        { code: '4', x: 37.5, z: 25.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.28 },
        { code: '6', x: 45.5, z: 25.5, behavior: 'hold', watchAngle: Math.PI * 0.75, sweepAmp: 0.24 },
        { code: '3', x: 50.5, z: 26.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.25 },
        { code: '7', x: 42.5, z: 28.5, behavior: 'wander', patrolRoute: [{ x: 36.5, z: 26.5 }, { x: 50.5, z: 26.5 }, { x: 50.5, z: 30.5 }, { x: 36.5, z: 30.5 }] },
        { code: '5', x: 42.5, z: 21.5, behavior: 'hold', watchAngle: Math.PI / 2, sweepAmp: 0.20 },
        { code: '9', x: 43.5, z: 14.5, behavior: 'hold', watchAngle: Math.PI / 2, sweepAmp: 0.15 },
        { code: '6', x: 50.5, z: 20.5, behavior: 'hold', watchAngle: Math.PI / 2, sweepAmp: 0.20 },
        { code: '4', x: 51.5, z: 16.5, behavior: 'hold', watchAngle: Math.PI / 2, sweepAmp: 0.22 },
        { code: '2', x: 46.5, z: 14.5, behavior: 'wander', patrolRoute: [{ x: 42.5, z: 14.5 }, { x: 50.5, z: 14.5 }, { x: 50.5, z: 23.5 }, { x: 42.5, z: 23.5 }] },

        // Room 3: Reactor Chamber (Dense overlapping pillar & doorway angles)
        { code: '6', x: 17.5, z: 17.5, behavior: 'hold', watchAngle: Math.PI / 4, sweepAmp: 0.24 },
        { code: '9', x: 21.5, z: 17.5, behavior: 'hold', watchAngle: 0, sweepAmp: 0.16 },
        { code: '5', x: 34.5, z: 17.5, behavior: 'hold', watchAngle: Math.PI * 0.75, sweepAmp: 0.24 },
        { code: '8', x: 26.5, z: 18.5, behavior: 'hold', watchAngle: Math.PI / 2, sweepAmp: 0.30 },
        { code: '4', x: 17.5, z: 23.5, behavior: 'hold', watchAngle: -Math.PI / 4, sweepAmp: 0.26 },
        { code: '6', x: 34.5, z: 23.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.22 },
        { code: '3', x: 26.5, z: 23.5, behavior: 'hold', watchAngle: -Math.PI / 2, sweepAmp: 0.30 },
        { code: '7', x: 22.5, z: 21.5, behavior: 'wander', patrolRoute: [{ x: 21.5, z: 21.5 }, { x: 31.5, z: 21.5 }, { x: 31.5, z: 17.5 }, { x: 21.5, z: 17.5 }] },
        { code: '4', x: 30.5, z: 17.5, behavior: 'wander', patrolRoute: [{ x: 33.5, z: 17.5 }, { x: 21.5, z: 17.5 }, { x: 21.5, z: 23.5 }, { x: 33.5, z: 23.5 }] },
        { code: '3', x: 18.5, z: 21.5, behavior: 'hold', watchAngle: 0, sweepAmp: 0.25 },

        // Room 4: Security Checkpoint & NE Staging Bay
        { code: '7', x: 43.5, z: 11.5, behavior: 'hold', watchAngle: Math.PI / 2, sweepAmp: 0.28 },
        { code: '5', x: 50.5, z: 11.5, behavior: 'hold', watchAngle: Math.PI / 2, sweepAmp: 0.25 },
        { code: '6', x: 47.5, z: 7.5,  behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.24 },
        { code: '9', x: 52.5, z: 5.5,  behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.14 },
        { code: '4', x: 25.5, z: 11.5, behavior: 'hold', watchAngle: 0, sweepAmp: 0.24 },
        { code: '6', x: 34.5, z: 11.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.24 },
        { code: '3', x: 25.5, z: 15.5, behavior: 'hold', watchAngle: 0, sweepAmp: 0.24 },
        { code: '5', x: 34.5, z: 15.5, behavior: 'hold', watchAngle: Math.PI, sweepAmp: 0.24 },
        { code: '7', x: 29.5, z: 12.5, behavior: 'wander', patrolRoute: [{ x: 25.5, z: 11.5 }, { x: 34.5, z: 11.5 }, { x: 34.5, z: 15.5 }, { x: 25.5, z: 15.5 }] },

        // Upper Bridge Gauntlet (rows 4..6, cols 18..41)
        { code: '9', x: 20.5, z: 5.5,  behavior: 'hold', watchAngle: 0, sweepAmp: 0.12 },
        { code: '6', x: 29.5, z: 6.5,  behavior: 'hold', watchAngle: 0, sweepAmp: 0.20 },
        { code: '3', x: 38.5, z: 5.5,  behavior: 'hold', watchAngle: 0, sweepAmp: 0.22 },
        { code: '7', x: 26.5, z: 5.5,  behavior: 'wander', patrolRoute: [{ x: 19.5, z: 5.5 }, { x: 40.5, z: 5.5 }, { x: 40.5, z: 6.5 }, { x: 19.5, z: 6.5 }] },

        // Room 5: Extraction Vault (Multi-angle fortress)
        { code: '6', x: 16.5, z: 3.5,  behavior: 'hold', watchAngle: 0, sweepAmp: 0.24 },
        { code: '9', x: 4.5,  z: 2.5,  behavior: 'hold', watchAngle: 0, sweepAmp: 0.16 },
        { code: '8', x: 11.5, z: 4.5,  behavior: 'hold', watchAngle: 0, sweepAmp: 0.30 },
        { code: 'S', x: 15.5, z: 7.5,  behavior: 'hold', watchAngle: Math.PI / 2, sweepAmp: 0.24 },
        { code: '5', x: 5.5,  z: 7.5,  behavior: 'hold', watchAngle: 0, sweepAmp: 0.26 },
        { code: 'T', x: 9.5,  z: 2.5,  behavior: 'wander', patrolRoute: [{ x: 5.5, z: 2.5 }, { x: 16.5, z: 2.5 }, { x: 16.5, z: 7.5 }, { x: 5.5, z: 7.5 }] }
      ]
    },
    // ============ WORLD 2: POWER GRID (Generator Siege) ============
    {
      id: 'gen_1',
      num: 7,
      name: 'Power Outage',
      world: 'generators',
      biome: 'city',
      isGeneratorSiege: true,
      parTime: 240,
      reward: 700,
      enemyScale: 0.95,
      waveInterval: 20,
      startingAllies: 1,
      playerGenerator: { x: 3.5, z: 11.5, hp: 1400, radius: 2.2 },
      enemyGenerators: [
        { id: 'g1_n', name: 'North Relay',   x: 18.5, z: 4.5,  radius: 2.8, wavePool: ['1', '2', '3'] },
        { id: 'g1_e', name: 'East Dynamo',   x: 29.5, z: 11.5, radius: 2.8, wavePool: ['1', '2', '4'] },
        { id: 'g1_s', name: 'South Relay',   x: 18.5, z: 18.5, radius: 2.8, wavePool: ['1', '2', '3'] }
      ],
      map: GEN_1_MAP,
      desc: 'Protect your Home Generator at spawn while capturing all 3 Enemy Generators. Captured generators reinforce you with allied tanks!'
    },
    {
      id: 'gen_2',
      num: 8,
      name: 'Gridlock Valley',
      world: 'generators',
      biome: 'desert',
      isGeneratorSiege: true,
      parTime: 270,
      reward: 850,
      enemyScale: 1.05,
      waveInterval: 19,
      startingAllies: 1,
      playerGenerator: { x: 3.5, z: 12.5, hp: 1500, radius: 2.2 },
      enemyGenerators: [
        { id: 'g2_nw', name: 'North Outpost', x: 18.5, z: 5.5,  radius: 2.8, wavePool: ['1', '2', '3'] },
        { id: 'g2_ne', name: 'East Turbine',  x: 32.5, z: 6.5,  radius: 2.8, wavePool: ['2', '3', '4'] },
        { id: 'g2_se', name: 'Oasis Core',    x: 32.5, z: 18.5, radius: 2.8, wavePool: ['2', '3', '4'] },
        { id: 'g2_sw', name: 'South Outpost', x: 18.5, z: 19.5, radius: 2.8, wavePool: ['1', '2', '3'] }
      ],
      map: GEN_2_MAP,
      desc: 'Four enemy generators power desert tank waves. Break through the canyon and flip the grid to your side!'
    },
    {
      id: 'gen_3',
      num: 9,
      name: 'Frostbite Substation',
      world: 'generators',
      biome: 'ice',
      isGeneratorSiege: true,
      parTime: 300,
      reward: 1000,
      enemyScale: 1.15,
      waveInterval: 18,
      startingAllies: 2,
      playerGenerator: { x: 3.5, z: 13.5, hp: 1600, radius: 2.2 },
      enemyGenerators: [
        { id: 'g3_n',  name: 'Glacier Node',   x: 19.5, z: 2.5,  radius: 2.8, wavePool: ['2', '3', '4'] },
        { id: 'g3_ne', name: 'Frost Core',     x: 34.5, z: 7.5,  radius: 2.8, wavePool: ['3', '4', '5'] },
        { id: 'g3_se', name: 'Cryo Reactor',   x: 34.5, z: 20.5, radius: 2.8, wavePool: ['3', '4', '5'] },
        { id: 'g3_s',  name: 'Tundra Node',    x: 19.5, z: 24.5, radius: 2.8, wavePool: ['2', '3', '4'] }
      ],
      map: GEN_3_MAP,
      desc: 'Enemy waves escalate quickly across the frozen substation. Capture northern and southern nodes to build an armored push.'
    },
    {
      id: 'gen_4',
      num: 10,
      name: 'Neon Conduit',
      world: 'generators',
      biome: 'cyber',
      isGeneratorSiege: true,
      parTime: 330,
      reward: 1200,
      enemyScale: 1.25,
      waveInterval: 17,
      startingAllies: 2,
      playerGenerator: { x: 3.5, z: 13.5, hp: 1700, radius: 2.2 },
      enemyGenerators: [
        { id: 'g4_n',  name: 'North Conduit',  x: 19.5, z: 4.5,  radius: 2.8, wavePool: ['2', '3', '6'] },
        { id: 'g4_m',  name: 'Mid Hub',        x: 24.5, z: 13.5, radius: 2.8, wavePool: ['3', '4', '7'] },
        { id: 'g4_s',  name: 'South Conduit',  x: 19.5, z: 22.5, radius: 2.8, wavePool: ['2', '3', '6'] },
        { id: 'g4_ne', name: 'East Alpha',     x: 36.5, z: 6.5,  radius: 2.8, wavePool: ['4', '5', '6'] },
        { id: 'g4_se', name: 'East Beta',      x: 36.5, z: 20.5, radius: 2.8, wavePool: ['4', '5', '7'] }
      ],
      map: GEN_4_MAP,
      desc: 'Five cyber conduits pump laser and commando waves. Capture the Mid Hub early to split the enemy surge!'
    },
    {
      id: 'gen_5',
      num: 11,
      name: 'Caldera Dynamo',
      world: 'generators',
      biome: 'volcano',
      isGeneratorSiege: true,
      parTime: 360,
      reward: 1400,
      enemyScale: 1.35,
      waveInterval: 16,
      startingAllies: 2,
      playerGenerator: { x: 3.5, z: 14.5, hp: 1850, radius: 2.2 },
      enemyGenerators: [
        { id: 'g5_n',  name: 'North Vent',     x: 21.5, z: 2.5,  radius: 2.8, wavePool: ['3', '4', '5'] },
        { id: 'g5_c',  name: 'Magma Core',     x: 26.5, z: 14.5, radius: 2.8, wavePool: ['4', '6', '8'] },
        { id: 'g5_s',  name: 'South Vent',     x: 21.5, z: 27.5, radius: 2.8, wavePool: ['3', '4', '5'] },
        { id: 'g5_ne', name: 'Forge East-N',   x: 38.5, z: 7.5,  radius: 2.8, wavePool: ['5', '6', '9'] },
        { id: 'g5_se', name: 'Forge East-S',   x: 38.5, z: 21.5, radius: 2.8, wavePool: ['5', '7', '8'] }
      ],
      map: GEN_5_MAP,
      desc: 'Heavy volcanic armor and snipers reinforce later waves. Defend your Home Generator and overwhelm the eastern forges.'
    },
    {
      id: 'gen_6',
      num: 12,
      name: 'Overload Nexus',
      world: 'generators',
      biome: 'cyber',
      isGeneratorSiege: true,
      parTime: 420,
      reward: 1800,
      enemyScale: 1.45,
      waveInterval: 15,
      startingAllies: 2,
      playerGenerator: { x: 3.5, z: 15.5, hp: 2000, radius: 2.2 },
      enemyGenerators: [
        { id: 'g6_fn', name: 'West North-Relay', x: 18.5, z: 5.5,  radius: 2.8, wavePool: ['3', '4', '6'] },
        { id: 'g6_fs', name: 'West South-Relay', x: 18.5, z: 25.5, radius: 2.8, wavePool: ['3', '4', '6'] },
        { id: 'g6_mn', name: 'Mid North-Hub',    x: 31.5, z: 9.5,  radius: 2.8, wavePool: ['4', '5', '7'] },
        { id: 'g6_ms', name: 'Mid South-Hub',    x: 31.5, z: 21.5, radius: 2.8, wavePool: ['4', '5', '7'] },
        { id: 'g6_en', name: 'Nexus Prime-N',    x: 42.5, z: 7.5,  radius: 2.8, wavePool: ['6', '8', '9'] },
        { id: 'g6_es', name: 'Nexus Prime-S',    x: 42.5, z: 23.5, radius: 2.8, wavePool: ['6', '8', '9'] }
      ],
      map: GEN_6_MAP,
      desc: 'Six high-voltage generators unleash escalating waves. Capture relays to snowball your allied army and shut down the Nexus!'
    }
  ];

  const CUSTOM_CAMPAIGN_MAPS_KEY = 'btw_custom_campaign_maps_v1';

  function getLevelDifficultyMeta(levelNum = 1) {
    const num = Math.max(1, Math.min(210, Math.floor(Number(levelNum) || 1)));
    const idx = num - 1;
    const worldIdx = Math.floor(idx / 6);
    const missionIdx = idx % 6;
    const isBoss = missionIdx === 5;
    const worldMeta = CAMPAIGN_WORLDS[worldIdx] || CAMPAIGN_WORLDS[0];
    const isFogWorld = !!(worldMeta && worldMeta.fogOfWar);
    const prog = worldIdx / 34;
    let enemyScale;
    if (worldIdx === 0) enemyScale = +(0.45 + missionIdx * 0.025).toFixed(2);
    else if (worldIdx < 5) enemyScale = +(0.60 + (worldIdx - 1) * 0.065 + missionIdx * 0.012).toFixed(2);
    else if (worldIdx < 25) enemyScale = +(0.90 + (worldIdx - 5) * 0.056 + missionIdx * 0.014).toFixed(2);
    else enemyScale = +(2.15 + (worldIdx - 25) * 0.09 + missionIdx * 0.018).toFixed(2);
    const coinScale = +(1.10 + prog * 2.0 + (missionIdx / 5) * 0.15).toFixed(2);
    const aiTier = +(0.05 + prog * 0.95).toFixed(2);
    const reward = Math.round((140 + worldIdx * 240 + missionIdx * 80) * (isBoss ? 1.35 : 1.0));
    const parTime = 95 + worldIdx * 5 + missionIdx * 10;
    return { levelNum: num, worldIdx, missionIdx, worldMeta, isBoss, isFogWorld, enemyScale, coinScale, aiTier, reward, parTime };
  }

  function chooseCampaignEnemiesForLevel(levelNum = 1, maxCount = 5, seedOffset = 0) {
    const meta = getLevelDifficultyMeta(levelNum);
    const wIdx = meta.worldIdx;
    const mIdx = meta.missionIdx;
    let seed = (levelNum * 2654435761 + seedOffset * 1597334677) >>> 0;
    const nextRand = () => {
      seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 1) >>> 0;
      return (seed >>> 0) / 4294967296;
    };

    let pool;
    if (wIdx === 0 && mIdx <= 1) pool = ['1', '1', '2'];
    else if (wIdx === 0 && mIdx <= 3) pool = ['1', '2', '3', 'N', '7'];
    else if (wIdx === 0) pool = ['2', '3', '4', 'N', 'F', 'D', '7'];
    else if (wIdx < 3) pool = ['2', '3', '4', '5', '6', 'O', 'N', 'D', 'F'];
    else if (wIdx < 8) pool = ['3', '4', '5', '6', '7', '8', 'O', 'N', 'D', 'F', '9'];
    else pool = ['4', '5', '6', '8', '9', 'O', 'N', 'D', 'F', 'E'];

    const count = Math.max(1, maxCount);
    const out = [];
    if (meta.isBoss && count >= 1) {
      const bossCodes = ['W', 'Z', 'D', 'V', 'A'];
      out.push(bossCodes[wIdx % bossCodes.length]);
    }
    while (out.length < count) {
      out.push(pool[Math.floor(nextRand() * pool.length)]);
    }
    return out;
  }

  function populateSpawnLocationsForLevel(mapLines, levelNum = 1, opts = {}) {
    if (!Array.isArray(mapLines) || mapLines.length === 0) return { map: [], placements: [] };
    const grid = mapLines.map((row) => String(row).split(''));
    const H = grid.length;
    const W = grid[0].length;
    const spots = [];
    let pPos = { r: Math.floor(H / 2), c: Math.floor(W / 2) };

    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        if (grid[r][c] === 'P') pPos = { r, c };
        else if (grid[r][c] === '*') spots.push({ r, c });
      }
    }

    if (spots.length === 0) {
      return { map: mapLines.slice(), placements: [] };
    }

    // BFS from player over open tiles to tag whether each spawn cell is enclosed
    const openVis = Array.from({ length: H }, () => new Uint8Array(W));
    const pq = [[pPos.r, pPos.c]];
    if (pPos.r >= 0 && pPos.r < H && pPos.c >= 0 && pPos.c < W) openVis[pPos.r][pPos.c] = 1;
    let pHead = 0;
    const dirs4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (pHead < pq.length) {
      const [cr, cc] = pq[pHead++];
      for (const [dr, dc] of dirs4) {
        const nr = cr + dr, nc = cc + dc;
        if (nr < 0 || nr >= H || nc < 0 || nc >= W || openVis[nr][nc]) continue;
        const ch = grid[nr][nc];
        if (ch === '#' || ch === '=' || ch === 'C' || ch === 'X' || ch === '~' || ch === 'G') continue;
        openVis[nr][nc] = 1;
        pq.push([nr, nc]);
      }
    }

    // Cluster contiguous '*' spawn cells into spawn zones so every distinct spawn zone gets a chance
    const spotMap = new Map();
    spots.forEach((s, i) => spotMap.set(`${s.r},${s.c}`, i));
    const zoneIds = new Int32Array(spots.length).fill(-1);
    const zones = [];
    for (let i = 0; i < spots.length; i++) {
      if (zoneIds[i] !== -1) continue;
      const zIdx = zones.length;
      const zCells = [];
      const q = [i];
      zoneIds[i] = zIdx;
      while (q.length > 0) {
        const cur = spots[q.shift()];
        cur.zoneIdx = zIdx;
        cur.enclosed = !openVis[cur.r][cur.c];
        zCells.push(cur);
        for (const [dr, dc] of dirs4) {
          const ni = spotMap.get(`${cur.r + dr},${cur.c + dc}`);
          if (ni !== undefined && zoneIds[ni] === -1) {
            zoneIds[ni] = zIdx;
            q.push(ni);
          }
        }
      }
      zones.push(zCells);
    }

    const meta = getLevelDifficultyMeta(levelNum);
    const defaultWanted = opts.desiredCount || (meta.worldIdx === 0 && meta.missionIdx < 2 ? (3 + meta.missionIdx) : (meta.isBoss ? 4 : Math.min(8, 4 + Math.floor(meta.worldIdx / 4))));
    const desiredCount = Math.min(spots.length, Math.max(zones.length > 0 ? Math.min(spots.length, defaultWanted) : 1, 1));

    let seed = (levelNum * 1103515245 + spots.length * 12345 + (opts.seedOffset || 0) * 65537) >>> 0;
    const nextRand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const picked = [];
    const pickedKeys = new Set();
    const canPlaceAt = (s) => !picked.some((pk) => Math.hypot(pk.r - s.r, pk.c - s.c) < 1.8);

    // Phase 1: pick 1 representative inside each spawn zone (round-robin shuffled)
    const zoneOrder = zones.map((_, i) => i).sort(() => nextRand() - 0.5);
    for (const zi of zoneOrder) {
      if (picked.length >= desiredCount) break;
      const zc = zones[zi].slice().sort(() => nextRand() - 0.5);
      const chosen = zc.find(canPlaceAt) || zc[0];
      if (chosen && !pickedKeys.has(`${chosen.r},${chosen.c}`)) {
        pickedKeys.add(`${chosen.r},${chosen.c}`);
        picked.push(chosen);
      }
    }

    // Phase 2: fill remaining enemy slots across spawn zones
    const shuffledSpots = spots.slice().sort(() => nextRand() - 0.5);
    for (const s of shuffledSpots) {
      if (picked.length >= desiredCount) break;
      const k = `${s.r},${s.c}`;
      if (pickedKeys.has(k) || !canPlaceAt(s)) continue;
      pickedKeys.add(k);
      picked.push(s);
    }
    for (const s of shuffledSpots) {
      if (picked.length >= desiredCount) break;
      const k = `${s.r},${s.c}`;
      if (pickedKeys.has(k)) continue;
      pickedKeys.add(k);
      picked.push(s);
    }

    const enemyCodes = Array.isArray(opts.enemyRoster) && opts.enemyRoster.length > 0
      ? opts.enemyRoster
      : chooseCampaignEnemiesForLevel(levelNum, picked.length, opts.seedOffset || 0);

    // Clear all '*' first, then stamp selected enemies into chosen spots
    for (const s of spots) grid[s.r][s.c] = '.';
    const placements = [];
    picked.forEach((s, idx) => {
      const code = enemyCodes[idx % enemyCodes.length];
      grid[s.r][s.c] = code;
      placements.push({ r: s.r, c: s.c, code, zoneIdx: s.zoneIdx, enclosed: s.enclosed });
    });

    return {
      map: grid.map((row) => row.join('')),
      placements,
      totalSpawnTiles: spots.length,
      zoneCount: zones.length
    };
  }

  function loadCustomCampaignMaps() {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(CUSTOM_CAMPAIGN_MAPS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((m) => m && Array.isArray(m.map) && m.map.length > 0) : [];
    } catch (e) {
      return [];
    }
  }

  function saveCustomCampaignMaps(list) {
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(CUSTOM_CAMPAIGN_MAPS_KEY, JSON.stringify(Array.isArray(list) ? list : []));
      return true;
    } catch (e) {
      return false;
    }
  }

  function isTankAvailable(tankId) {
    if (!SHEET_TEST_CONFIG.enabled) return true;
    return SHEET_TEST_CONFIG.availableTankIds.includes(tankId);
  }

  window.BTW.Data = {
    TANKS,
    UPGRADE_CONFIG,
    SUPPLIES,
    ENEMIES,
    LEVELS,
    CAMPAIGN_2_LEVELS,
    CAMPAIGN_2_WORLDS,
    CAMPAIGN_WORLDS,
    SURVIVAL_MAP,
    SURVIVAL_ENEMY_SPAWNS,
    SURVIVAL_MAP_DEF,
    TRIAL_MAP_DEF,
    DUEL_MAP,
    COOP_MAP,
    MP_MAPS,
    COLOSSAL_MAP,
    TERRITORY_WAR_MAP,
    buildTerritoryWarMap,
    buildTerritoryWarMapDef,
    TERRITORY_WAR_MAP_DEF,
    SUPPORT_TANKS,
    BATTLE_TANKS_POOL,
    SURVIVAL_DRAFT_ROSTER,
    getBalancedDraftChoices,
    STATIC_DEFENSES,
    DEFAULT_COOP_LEADERBOARDS,
    getDefaultCoopLeaderboards,
    PREMIUM_TANK_IDS,
    MISSIONS,
    SPECIALIZED_PARTS,
    TANK_PART_LISTS,
    getPartIdsForTank,
    getDefaultPartsForTank,
    SHEET_TEST_CONFIG,
    TANK_STAT_UPGRADES,
    AI_TANK_MASTERY_UPGRADES,
    isTankAvailable,
    CUSTOM_CAMPAIGN_MAPS_KEY,
    getLevelDifficultyMeta,
    chooseCampaignEnemiesForLevel,
    populateSpawnLocationsForLevel,
    loadCustomCampaignMaps,
    saveCustomCampaignMaps,
    TEAM_UPGRADES
  };
})();
