// Block Tank Wars - 5-Category Branching Upgrade Tech Trees
// Differentiated branch nodes with unique IDs, exact prerequisites, Roman-numeral effect inheritance, and coin cost curve.
window.BTW = window.BTW || {};

(function () {
  const TIER_COSTS = { 1: 0, 2: 500, 3: 1000, 4: 1750, 5: 2750, 6: 4000, 7: 5500, 8: 7500, 9: 10000 };

  const EFFECT_DESCRIPTIONS = {
    "Pierce": "Goes through enemies (max 2).",
    "Pierce II": "Goes through enemies and destructible walls (max 3).",
    "Phase": "After piercing an enemy, splits into 3 bullets at ±45° (100% dmg each, inherits remaining pierce/bounce).",
    "Burn": "Dmg over time: 1/10 regular dmg, 2 ticks/sec for 5 ticks (2.5s).",
    "Burn II": "Fire on the landed block for 5s; applies Burn half the time to enemies driving over it.",
    "Freeze": "Every 3rd shot fired freezes the enemy for 0.5s.",
    "Freeze II": "Consecutive freeze hits add half the previous freeze duration (+0.25s, +0.125s...).",
    "Ricochet": "Bounces off walls up to 2 times.",
    "Ricochet II": "Bounces off walls or enemies while dealing dmg (max 3 bounces).",
    "Overage": "Health overage allowed; decays with 20s half-life.",
    "Overage II": "25% max health gained as overage on every kill.",
    "Hardened": "3 passive wall-breaking charges (5s recharge each; 1 charge = 1 block destroyed).",
    "Hardened II": "Can ram other tanks, dealing 1/10 of tank damage.",
    "Hardened III": "Increases wall-breaking charges by +2 (5 total).",
    "Regen": "When not shot for 5s, regens 2% HP per tick (2 ticks/sec, 10 ticks; kill recharges 2 ticks).",
    "Regen II": "Health packs heal double and fully recharge regen ticks.",
    "Makeshift": "Every 20s, generates a 4-shot front-facing (hull) shield.",
    "Makeshift II": "Enemy shots hitting the shield heal the player for 2% max HP.",
    "Stim": "Shoot 2x as fast for 5s after every 2 kills (kills during window do not count).",
    "Stim II": "Shots during Stim deal 1/4 splash dmg (or +radius if already splash).",
    "Field": "Creates an aura circle around tank slowing enemies inside by 25%.",
    "Streak": "Double damage after a kill until missing 3 shots.",
    "Randomizer": "After 15 shots fired, next 5 shots deal 100%–200% random dmg.",
    "Randomizer II": "Randomizer weights linearly favor higher rolls (200% is 5x as likely as 100%).",
    "Syphon": "Killing an opponent grants +20% speed for 10s (stacks up to 5x).",
    "Syphon II": "Each kill while boosted increases Syphon duration by +2s.",
    "Evasion": "Below 20% HP, tank gains +50% speed boost.",
    "Evasion II": "25% dodge chance when under 20% HP (shots pass through).",
    "Overburner": "Every other kill ignites rear flames for 5s (Burn in 1-block radius, 10 DPS behind 2 blocks).",
    "Overburner II": "+20% speed boost while Overburner flames are ignited (5s).",
    "Alloy": "All damage to the back side of the tank is reduced by 25%.",
    "Weakpoints": "25% chance to apply Burn when hitting the back half of an enemy.",
    "Sidewall": "10% damage reduction on left and right hull sides.",
    "Sidewall II": "10% chance to reflect shots off left and right hull sides.",
    "Lightweight": "Shots propel tank (150% speed for 0.25s) when moving opposite to shot direction.",
    "Intact": "When above 70% HP, tank gets +10% speed boost.",
    "Sparks": "2 sparks fly from left and right every 5s (2 blocks out, 10% Burn chance).",
    "Sharp": "Bullets ignore all reflection and halve target damage reduction.",
    "Shear": "Bullets that hit enemy bullets destroy them and keep going.",
    "Top Plating": "Artillery and lobbed shots deal only 25% damage to this tank.",
    "High Beams": "Blinds tanks directly in front of the hull, removing their vision.",
    "Knockback": "Every shot has a 50% chance to knock enemies back 0.5 blocks.",
    "Lightning": "After a target is hit, any targets up to 2 blocks away are affected with the lightning which deals 50% damage, from here it branches off again doing 25%. One lightning from a shot can not hit the same tank twice, this way it doesn't loop.",
    "Frost": "When shot, enemy skids and can not change direction or speed for 1 second. min .5 seconds between each frost effect, cannot stack.",
    "Shockwave": "Pushes opponents max 4 blocks away 1 block away from bullet landing spot.",
    "Shockwave II": "slows enemies who were shcockwaved by 75% for .5 seconds.",
    "Tracking": "attempts to hit nearest target to where player was shooting. Bullet can turn a total of 2 degrees for every block in air.",
    "Heat": "Enemies that are ever within one block left or right of a bullets flight path get burn effect, half damage.",
    "Explosion": "Shots explode on target dealing dmg in an AoE of 3 blocks, gradient from 50% in the direct center to 1% on the outside.",
    "Explosion II": "On enemy death, tanks 3 blocks around the tank who died, take 100% of shot damage, and get burn effect.",
    "Lightning II": "Deals double damage to slowed enemies, also can chain to enemies twice each. (Three times for enemies with burn)",
    "Pierce III": "Bullets travel through solid wall, using two of three of the max piercing.",
    "Ricochet III": "bounced bullets have a 5 degree angle of freedom from where it would bounce, in this five degree, it targets an enemy once it bounces. Ricocheted bullets deal 50% less damage after one bounce."
  };

  // Helper to expand Roman numeral effects (e.g. 'Pierce II' -> ['Pierce', 'Pierce II'], 'Hardened III' -> ['Hardened', 'Hardened II', 'Hardened III'])
  const ROMAN_MAP = { 'I': 1, 'II': 2, 'III': 3, 'IV': 4 };
  const INV_ROMAN = ['', 'I', 'II', 'III', 'IV'];

  function expandEffects(effectsList) {
    const out = new Set();
    for (const eff of (effectsList || [])) {
      out.add(eff);
      const parts = eff.trim().split(/\s+/);
      const last = parts[parts.length - 1];
      if (ROMAN_MAP[last]) {
        const base = parts.slice(0, -1).join(' ');
        const lvl = ROMAN_MAP[last];
        if (EFFECT_DESCRIPTIONS[base]) out.add(base);
        for (let i = 1; i <= lvl; i++) {
          const name = i === 1 ? base : `${base} ${INV_ROMAN[i]}`;
          if (EFFECT_DESCRIPTIONS[name]) out.add(name);
        }
      }
    }
    return [...out];
  }

  // Raw node definitions for all 5 trees (with differentiated names & unique IDs per branch)
  const NODES = [
    {"id":"tt_gun_root","subsystem":"gun","tier":1,"branch":"Root","name":"G1","requires":[],"reqMode":"ALL","stats":{"damage":25,"shotSpeed":1,"fireRate":1.5},"effects":[]},
    {"id":"tt_gun_h_t2","subsystem":"gun","tier":2,"branch":"Heavy / Pierce","name":"H2","requires":["tt_gun_root"],"reqMode":"ALL","stats":{"damage":40,"shotSpeed":0.9,"fireRate":1.4},"effects":[]},
    {"id":"tt_gun_h_t3","subsystem":"gun","tier":3,"branch":"Heavy / Pierce","name":"H3","requires":["tt_gun_h_t2"],"reqMode":"ALL","stats":{"damage":55,"shotSpeed":0.9,"fireRate":1.37},"effects":[]},
    {"id":"tt_gun_h_t4","subsystem":"gun","tier":4,"branch":"Heavy / Pierce","name":"H4","requires":["tt_gun_h_t3"],"reqMode":"ALL","stats":{"damage":70,"shotSpeed":0.9,"fireRate":1.4},"effects":[]},
    {"id":"tt_gun_h_t5a","subsystem":"gun","tier":5,"branch":"Heavy","name":"H5","requires":["tt_gun_h_t4"],"reqMode":"ALL","stats":{"damage":88,"shotSpeed":1,"fireRate":1.45},"effects":[]},
    {"id":"tt_gun_h_t6a","subsystem":"gun","tier":6,"branch":"Heavy","name":"H6","requires":["tt_gun_h_t5a"],"reqMode":"ALL","stats":{"damage":108,"shotSpeed":1,"fireRate":1.52},"effects":[]},
    {"id":"tt_gun_p_t5","subsystem":"gun","tier":5,"branch":"Pierce","name":"H5-P","requires":["tt_gun_h_t4"],"reqMode":"ALL","stats":{"damage":80,"shotSpeed":1,"fireRate":1.42},"effects":["Pierce"]},
    {"id":"tt_gun_p_t6","subsystem":"gun","tier":6,"branch":"Pierce","name":"H6-P","requires":["tt_gun_p_t5"],"reqMode":"ALL","stats":{"damage":96,"shotSpeed":1,"fireRate":1.51},"effects":["Pierce II"]},
    {"id":"tt_gun_p_t7","subsystem":"gun","tier":7,"branch":"Pierce","name":"H7-P","requires":["tt_gun_p_t6"],"reqMode":"ALL","stats":{"damage":115,"shotSpeed":1.1,"fireRate":1.55},"effects":["Pierce II","Phase"]},
    {"id":"tt_gun_t8","subsystem":"gun","tier":8,"branch":"Apex Hybrid","name":"H8-BP","requires":["tt_gun_p_t7","tt_gun_f_t7"],"reqMode":"ALL","stats":{"damage":135,"shotSpeed":1.1,"fireRate":1.55},"effects":["Pierce II","Phase","Burn II"]},
    {"id":"tt_gun_a_t2","subsystem":"gun","tier":2,"branch":"Assault / Elemental","name":"M2","requires":["tt_gun_root"],"reqMode":"ALL","stats":{"damage":34,"shotSpeed":1,"fireRate":1.54},"effects":[]},
    {"id":"tt_gun_a_t3","subsystem":"gun","tier":3,"branch":"Assault / Elemental","name":"M3","requires":["tt_gun_a_t2"],"reqMode":"ALL","stats":{"damage":44,"shotSpeed":1.1,"fireRate":1.6},"effects":[]},
    {"id":"tt_gun_a_t4","subsystem":"gun","tier":4,"branch":"Assault / Elemental","name":"M4","requires":["tt_gun_a_t3"],"reqMode":"ALL","stats":{"damage":55,"shotSpeed":1.1,"fireRate":1.66},"effects":[]},
    {"id":"tt_gun_a_t5","subsystem":"gun","tier":5,"branch":"Assault / Elemental","name":"M5","requires":["tt_gun_a_t4"],"reqMode":"ALL","stats":{"damage":67,"shotSpeed":1.1,"fireRate":1.78},"effects":[]},
    {"id":"tt_gun_f_t6","subsystem":"gun","tier":6,"branch":"Burn","name":"M6-B","requires":["tt_gun_a_t5"],"reqMode":"ALL","stats":{"damage":78,"shotSpeed":1.1,"fireRate":1.78},"effects":["Burn"]},
    {"id":"tt_gun_f_t7","subsystem":"gun","tier":7,"branch":"Burn","name":"M7-B","requires":["tt_gun_f_t6"],"reqMode":"ALL","stats":{"damage":92,"shotSpeed":1.1,"fireRate":1.81},"effects":["Burn II"]},
    {"id":"tt_gun_v_t6","subsystem":"gun","tier":6,"branch":"Assault","name":"M6","requires":["tt_gun_a_t5"],"reqMode":"ALL","stats":{"damage":82,"shotSpeed":1.2,"fireRate":1.85},"effects":[]},
    {"id":"tt_gun_v_t7","subsystem":"gun","tier":7,"branch":"Assault","name":"M7","requires":["tt_gun_v_t6"],"reqMode":"ALL","stats":{"damage":98,"shotSpeed":1.25,"fireRate":1.92},"effects":[]},
    {"id":"tt_gun_c_t6","subsystem":"gun","tier":6,"branch":"Freeze","name":"M6-F","requires":["tt_gun_a_t5"],"reqMode":"ALL","stats":{"damage":76,"shotSpeed":1.1,"fireRate":1.84},"effects":["Freeze"]},
    {"id":"tt_gun_c_t7","subsystem":"gun","tier":7,"branch":"Freeze","name":"M7-F","requires":["tt_gun_c_t6"],"reqMode":"ALL","stats":{"damage":90,"shotSpeed":1.1,"fireRate":1.89},"effects":["Freeze II"]},
    {"id":"tt_gun_r_t2","subsystem":"gun","tier":2,"branch":"Rapid / Ricochet","name":"L2","requires":["tt_gun_root"],"reqMode":"ALL","stats":{"damage":30,"shotSpeed":1.1,"fireRate":1.64},"effects":[]},
    {"id":"tt_gun_r_t3","subsystem":"gun","tier":3,"branch":"Rapid / Ricochet","name":"L3","requires":["tt_gun_r_t2"],"reqMode":"ALL","stats":{"damage":36,"shotSpeed":1.15,"fireRate":1.8},"effects":[]},
    {"id":"tt_gun_r_t4","subsystem":"gun","tier":4,"branch":"Rapid / Ricochet","name":"L4","requires":["tt_gun_r_t3"],"reqMode":"ALL","stats":{"damage":43,"shotSpeed":1.2,"fireRate":1.92},"effects":[]},
    {"id":"tt_gun_ric_t5","subsystem":"gun","tier":5,"branch":"Ricochet","name":"L5-R","requires":["tt_gun_r_t4"],"reqMode":"ALL","stats":{"damage":49,"shotSpeed":1.25,"fireRate":2.1},"effects":["Ricochet"]},
    {"id":"tt_gun_r_t6a","subsystem":"gun","tier":6,"branch":"Rapid","name":"L6","requires":["tt_gun_r_t5a"],"reqMode":"ALL","stats":{"damage":62,"shotSpeed":1.4,"fireRate":2.2},"effects":[]},
    {"id":"tt_gun_r_t5a","subsystem":"gun","tier":5,"branch":"Rapid","name":"L5","requires":["tt_gun_r_t4"],"reqMode":"ALL","stats":{"damage":52,"shotSpeed":1.3,"fireRate":2},"effects":[]},
    {"id":"tt_gun_ric_t6","subsystem":"gun","tier":6,"branch":"Ricochet","name":"L6-R","requires":["tt_gun_ric_t5"],"reqMode":"ALL","stats":{"damage":58,"shotSpeed":1.3,"fireRate":2.12},"effects":["Ricochet II"]},
    {"id":"tt_gun_n_jg0rec1eqj","subsystem":"gun","tier":8,"branch":"Lightning","name":"M8-L","requires":["tt_gun_v_t7"],"reqMode":"ALL","stats":{"damage":108,"shotSpeed":1.3,"fireRate":1.99},"effects":["Lightning"]},
    {"id":"tt_gun_n_5oorjln7ea","subsystem":"gun","tier":8,"branch":"Freeze II","name":"M8-FR","requires":["tt_gun_c_t7"],"reqMode":"ALL","stats":{"damage":106,"shotSpeed":1.15,"fireRate":1.95},"effects":["Freeze II","Frost"]},
    {"id":"tt_gun_n_8pp9nefs8d","subsystem":"gun","tier":7,"branch":"Shockwave","name":"L7-S","requires":["tt_gun_r_t6a"],"reqMode":"ALL","stats":{"damage":77,"shotSpeed":2.5,"fireRate":2.5},"effects":["Shockwave"]},
    {"id":"tt_gun_n_4kmnflxhf0","subsystem":"gun","tier":8,"branch":"Shockwave II","name":"L8-S","requires":["tt_gun_n_8pp9nefs8d"],"reqMode":"ALL","stats":{"damage":83,"shotSpeed":2.7,"fireRate":2.7},"effects":["Shockwave II"]},
    {"id":"tt_gun_n_e4oz1s6iws","subsystem":"gun","tier":7,"branch":"Ricochet II","name":"L7-RT","requires":["tt_gun_ric_t6"],"reqMode":"ALL","stats":{"damage":73,"shotSpeed":1.5,"fireRate":2.25},"effects":["Ricochet II","Tracking"]},
    {"id":"tt_gun_n_gznx7wg7wb","subsystem":"gun","tier":8,"branch":"Ricochet II","name":"L8-FRT","requires":["tt_gun_n_e4oz1s6iws","tt_gun_c_t7"],"reqMode":"ALL","stats":{"damage":85,"shotSpeed":1.7,"fireRate":2.4},"effects":["Ricochet II","Freeze II","Tracking"]},
    {"id":"tt_gun_n_x4r0u34ywv","subsystem":"gun","tier":8,"branch":"Burn II","name":"M8-BH","requires":["tt_gun_f_t7"],"reqMode":"ALL","stats":{"damage":112,"shotSpeed":1.25,"fireRate":1.8},"effects":["Burn II","Heat"]},
    {"id":"tt_gun_n_strq0vy52c","subsystem":"gun","tier":7,"branch":"Explosion","name":"H7-E","requires":["tt_gun_h_t6a"],"reqMode":"ALL","stats":{"damage":123,"shotSpeed":1.25,"fireRate":1.57},"effects":["Explosion"]},
    {"id":"tt_gun_n_d1ornyrhpg","subsystem":"gun","tier":8,"branch":"Explosion II","name":"H8-E","requires":["tt_gun_n_strq0vy52c"],"reqMode":"ALL","stats":{"damage":143,"shotSpeed":1.3,"fireRate":1.6},"effects":["Explosion II"]},
    {"id":"tt_gun_n_0k9ue7emxo","subsystem":"gun","tier":9,"branch":"Explosion II","name":"H9-ELS","requires":["tt_gun_n_jg0rec1eqj","tt_gun_n_d1ornyrhpg","tt_gun_n_4kmnflxhf0"],"reqMode":"ALL","stats":{"damage":130,"shotSpeed":1.5,"fireRate":2.17},"effects":["Explosion II","Lightning II","Shockwave II"]},
    {"id":"tt_gun_n_vivpt784td","subsystem":"gun","tier":9,"branch":"Freeze II","name":"M9-BFH","requires":["tt_gun_n_x4r0u34ywv","tt_gun_n_5oorjln7ea"],"reqMode":"ALL","stats":{"damage":136,"shotSpeed":1.4,"fireRate":2.1},"effects":["Freeze II","Frost","Burn II","Heat"]},
    {"id":"tt_gun_n_rh2ycouoqo","subsystem":"gun","tier":9,"branch":"Pierce III","name":"H9-BP","requires":["tt_gun_t8"],"reqMode":"ALL","stats":{"damage":171,"shotSpeed":1.2,"fireRate":1.7},"effects":["Pierce III","Phase","Burn II"]},
    {"id":"tt_gun_n_0puq9vsa9h","subsystem":"gun","tier":9,"branch":"Ricochet III","name":"L9-FRT","requires":["tt_gun_n_gznx7wg7wb"],"reqMode":"ALL","stats":{"damage":100,"shotSpeed":1.8,"fireRate":2.8},"effects":["Ricochet III","Freeze II","Tracking"]},
    {"id":"tt_armor_root","subsystem":"armor","tier":1,"branch":"Root","name":"Armor T1","requires":[],"reqMode":"ALL","stats":{"health":10,"damageReduction":0,"reflectionChance":0,"speedPct":-10},"effects":[]},
    {"id":"tt_armor_ov_t2","subsystem":"armor","tier":2,"branch":"Overage","name":"He2","requires":["tt_armor_root"],"reqMode":"ALL","stats":{"health":18,"damageReduction":0.01,"reflectionChance":0.01,"speedPct":-15},"effects":[]},
    {"id":"tt_armor_ov_t3","subsystem":"armor","tier":3,"branch":"Overage","name":"He3","requires":["tt_armor_ov_t2"],"reqMode":"ALL","stats":{"health":30,"damageReduction":0.03,"reflectionChance":0.02,"speedPct":-10.5},"effects":[]},
    {"id":"tt_armor_ov_t4","subsystem":"armor","tier":4,"branch":"Overage","name":"He4","requires":["tt_armor_ov_t3"],"reqMode":"ALL","stats":{"health":45,"damageReduction":0.05,"reflectionChance":0.06,"speedPct":-10},"effects":[]},
    {"id":"tt_armor_ov_t5","subsystem":"armor","tier":5,"branch":"Overage","name":"He5","requires":["tt_armor_ov_t4"],"reqMode":"ALL","stats":{"health":56,"damageReduction":0.06,"reflectionChance":0.08,"speedPct":-9.5},"effects":["Overage"]},
    {"id":"tt_armor_ov_t6","subsystem":"armor","tier":6,"branch":"Overage","name":"He6","requires":["tt_armor_ov_t5"],"reqMode":"ALL","stats":{"health":70,"damageReduction":0.07,"reflectionChance":0.09,"speedPct":-9},"effects":["Overage II"]},
    {"id":"tt_armor_hd_t2","subsystem":"armor","tier":2,"branch":"Hardened","name":"Re2","requires":["tt_armor_root"],"reqMode":"ALL","stats":{"health":11,"damageReduction":0.06,"reflectionChance":0.07,"speedPct":-9.5},"effects":[]},
    {"id":"tt_armor_hd_t3","subsystem":"armor","tier":3,"branch":"Hardened","name":"Re3","requires":["tt_armor_hd_t2"],"reqMode":"ALL","stats":{"health":16,"damageReduction":0.08,"reflectionChance":0.1,"speedPct":-9},"effects":[]},
    {"id":"tt_armor_hd_t4","subsystem":"armor","tier":4,"branch":"Hardened","name":"Re4","requires":["tt_armor_hd_t3"],"reqMode":"ALL","stats":{"health":21,"damageReduction":0.1,"reflectionChance":0.12,"speedPct":-8.5},"effects":[]},
    {"id":"tt_armor_hd_t5","subsystem":"armor","tier":5,"branch":"Hardened","name":"Re5","requires":["tt_armor_hd_t4"],"reqMode":"ALL","stats":{"health":25,"damageReduction":0.14,"reflectionChance":0.16,"speedPct":-8},"effects":["Hardened"]},
    {"id":"tt_armor_hd_t6","subsystem":"armor","tier":6,"branch":"Hardened","name":"Re6","requires":["tt_armor_hd_t5"],"reqMode":"ALL","stats":{"health":30,"damageReduction":0.18,"reflectionChance":0.18,"speedPct":-7.5},"effects":["Hardened II"]},
    {"id":"tt_armor_rg_t2","subsystem":"armor","tier":2,"branch":"Regen","name":"Me2","requires":["tt_armor_root"],"reqMode":"ALL","stats":{"health":12,"damageReduction":0.02,"reflectionChance":0.01,"speedPct":-9},"effects":[]},
    {"id":"tt_armor_rg_t3","subsystem":"armor","tier":3,"branch":"Regen","name":"Me3","requires":["tt_armor_rg_t2"],"reqMode":"ALL","stats":{"health":20,"damageReduction":0.04,"reflectionChance":0.03,"speedPct":-8.5},"effects":[]},
    {"id":"tt_armor_rg_t4","subsystem":"armor","tier":4,"branch":"Regen","name":"Me4","requires":["tt_armor_rg_t3"],"reqMode":"ALL","stats":{"health":26,"damageReduction":0.06,"reflectionChance":0.06,"speedPct":-8},"effects":[]},
    {"id":"tt_armor_rg_t5","subsystem":"armor","tier":5,"branch":"Regen","name":"Me5","requires":["tt_armor_rg_t4"],"reqMode":"ALL","stats":{"health":30,"damageReduction":0.08,"reflectionChance":0.1,"speedPct":-7},"effects":["Regen"]},
    {"id":"tt_armor_rg_t6","subsystem":"armor","tier":6,"branch":"Regen","name":"Me6","requires":["tt_armor_rg_t5"],"reqMode":"ALL","stats":{"health":35,"damageReduction":0.1,"reflectionChance":0.12,"speedPct":-6},"effects":["Regen II"]},
    {"id":"tt_armor_mk_t2","subsystem":"armor","tier":2,"branch":"Makeshift","name":"SP2","requires":["tt_armor_root"],"reqMode":"ALL","stats":{"health":11,"damageReduction":0.01,"reflectionChance":0.01,"speedPct":-6},"effects":[]},
    {"id":"tt_armor_mk_t3","subsystem":"armor","tier":3,"branch":"Makeshift","name":"SP3","requires":["tt_armor_mk_t2"],"reqMode":"ALL","stats":{"health":16,"damageReduction":0.02,"reflectionChance":0.015,"speedPct":-3},"effects":[]},
    {"id":"tt_armor_mk_t4","subsystem":"armor","tier":4,"branch":"Makeshift","name":"SP4","requires":["tt_armor_mk_t3"],"reqMode":"ALL","stats":{"health":20,"damageReduction":0.03,"reflectionChance":0.025,"speedPct":-1},"effects":[]},
    {"id":"tt_armor_mk_t5","subsystem":"armor","tier":5,"branch":"Makeshift","name":"SP5","requires":["tt_armor_mk_t4"],"reqMode":"ALL","stats":{"health":26,"damageReduction":0.04,"reflectionChance":0.03,"speedPct":3},"effects":["Makeshift"]},
    {"id":"tt_armor_mk_t6","subsystem":"armor","tier":6,"branch":"Makeshift","name":"SP6","requires":["tt_armor_mk_t5"],"reqMode":"ALL","stats":{"health":32,"damageReduction":0.06,"reflectionChance":0.07,"speedPct":6},"effects":["Makeshift II"]},
    {"id":"tt_turret_root","subsystem":"turret","tier":1,"branch":"Root","name":"Turret T1","requires":[],"reqMode":"ALL","stats":{"damage":10,"critChance":0.01,"critDamage":0.2,"speedPct":0},"effects":[]},
    {"id":"tt_turret_st_t2","subsystem":"turret","tier":2,"branch":"Stim","name":"Mt2","requires":["tt_turret_root"],"reqMode":"ALL","stats":{"damage":12,"critChance":0.03,"critDamage":0.25,"speedPct":1},"effects":[]},
    {"id":"tt_turret_st_t3","subsystem":"turret","tier":3,"branch":"Stim","name":"Mt3","requires":["tt_turret_st_t2"],"reqMode":"ALL","stats":{"damage":15,"critChance":0.05,"critDamage":0.3,"speedPct":2},"effects":[]},
    {"id":"tt_turret_st_t4","subsystem":"turret","tier":4,"branch":"Stim","name":"Mt4","requires":["tt_turret_st_t3"],"reqMode":"ALL","stats":{"damage":17,"critChance":0.06,"critDamage":0.35,"speedPct":2.2},"effects":[]},
    {"id":"tt_turret_st_t5","subsystem":"turret","tier":5,"branch":"Stim","name":"Mt5","requires":["tt_turret_st_t4"],"reqMode":"ALL","stats":{"damage":21,"critChance":0.08,"critDamage":0.4,"speedPct":2.5},"effects":["Stim"]},
    {"id":"tt_turret_st_t6","subsystem":"turret","tier":6,"branch":"Stim","name":"Mt6","requires":["tt_turret_st_t5"],"reqMode":"ALL","stats":{"damage":30,"critChance":0.1,"critDamage":0.5,"speedPct":2.7},"effects":["Stim II"]},
    {"id":"tt_turret_fs_t2","subsystem":"turret","tier":2,"branch":"Field / Streak","name":"Dt2","requires":["tt_turret_root"],"reqMode":"ALL","stats":{"damage":13,"critChance":0.02,"critDamage":0.15,"speedPct":0.5},"effects":[]},
    {"id":"tt_turret_fs_t3","subsystem":"turret","tier":3,"branch":"Field / Streak","name":"Dt3","requires":["tt_turret_fs_t2"],"reqMode":"ALL","stats":{"damage":17,"critChance":0.03,"critDamage":0.18,"speedPct":1.5},"effects":[]},
    {"id":"tt_turret_fs_t4","subsystem":"turret","tier":4,"branch":"Field / Streak","name":"Dt4","requires":["tt_turret_fs_t3"],"reqMode":"ALL","stats":{"damage":21,"critChance":0.04,"critDamage":0.2,"speedPct":2},"effects":[]},
    {"id":"tt_turret_fs_t5","subsystem":"turret","tier":5,"branch":"Field / Streak","name":"Dt5","requires":["tt_turret_fs_t4"],"reqMode":"ALL","stats":{"damage":22,"critChance":0.05,"critDamage":0.23,"speedPct":2.5},"effects":["Field"]},
    {"id":"tt_turret_fs_t6","subsystem":"turret","tier":6,"branch":"Field / Streak","name":"Dt6","requires":["tt_turret_fs_t5"],"reqMode":"ALL","stats":{"damage":32,"critChance":0.06,"critDamage":0.26,"speedPct":3},"effects":["Streak"]},
    {"id":"tt_turret_cr_t2","subsystem":"turret","tier":2,"branch":"Crit / Luck","name":"Ct2","requires":["tt_turret_root"],"reqMode":"ALL","stats":{"damage":11,"critChance":0.04,"critDamage":0.3,"speedPct":1},"effects":[]},
    {"id":"tt_turret_cr_t3","subsystem":"turret","tier":3,"branch":"Crit / Luck","name":"Ct3","requires":["tt_turret_cr_t2"],"reqMode":"ALL","stats":{"damage":13,"critChance":0.08,"critDamage":0.4,"speedPct":1.2},"effects":[]},
    {"id":"tt_turret_cr_t4","subsystem":"turret","tier":4,"branch":"Crit / Luck","name":"Ct4","requires":["tt_turret_cr_t3"],"reqMode":"ALL","stats":{"damage":15,"critChance":0.2,"critDamage":0.7,"speedPct":1.5},"effects":[]},
    {"id":"tt_turret_cd_t5","subsystem":"turret","tier":5,"branch":"Crit Damage","name":"Ct5-D","requires":["tt_turret_cr_t4"],"reqMode":"ALL","stats":{"damage":15,"critChance":0.2,"critDamage":1.9,"speedPct":1},"effects":[]},
    {"id":"tt_turret_cd_t6","subsystem":"turret","tier":6,"branch":"Crit Damage","name":"Ct6-D","requires":["tt_turret_cd_t5"],"reqMode":"ALL","stats":{"damage":15,"critChance":0.3,"critDamage":2.4,"speedPct":1},"effects":[]},
    {"id":"tt_turret_rnd_t5","subsystem":"turret","tier":5,"branch":"Randomizer","name":"Ct5","requires":["tt_turret_cr_t4"],"reqMode":"ALL","stats":{"damage":21,"critChance":0.3,"critDamage":1.1,"speedPct":1.7},"effects":["Randomizer"]},
    {"id":"tt_turret_rnd_t6","subsystem":"turret","tier":6,"branch":"Randomizer","name":"Ct6","requires":["tt_turret_rnd_t5"],"reqMode":"ALL","stats":{"damage":25,"critChance":0.4,"critDamage":1.4,"speedPct":2},"effects":["Randomizer II"]},
    {"id":"tt_turret_cc_t5","subsystem":"turret","tier":5,"branch":"Crit Chance","name":"Ct5-C","requires":["tt_turret_cr_t4"],"reqMode":"ALL","stats":{"damage":15,"critChance":0.5,"critDamage":0.7,"speedPct":1},"effects":[]},
    {"id":"tt_turret_cc_t6","subsystem":"turret","tier":6,"branch":"Crit Chance","name":"Ct6-C","requires":["tt_turret_cc_t5"],"reqMode":"ALL","stats":{"damage":15,"critChance":0.7,"critDamage":0.7,"speedPct":1},"effects":[]},
    {"id":"tt_engine_root","subsystem":"engine","tier":1,"branch":"Root","name":"Engine T1","requires":[],"reqMode":"ALL","stats":{"speed":1.5,"health":10},"effects":[]},
    {"id":"tt_engine_ag_t2","subsystem":"engine","tier":2,"branch":"Agility","name":"Es2","requires":["tt_engine_root"],"reqMode":"ALL","stats":{"speed":2,"health":12},"effects":[]},
    {"id":"tt_engine_ag_t3","subsystem":"engine","tier":3,"branch":"Agility","name":"Es3","requires":["tt_engine_ag_t2"],"reqMode":"ALL","stats":{"speed":4,"health":15},"effects":[]},
    {"id":"tt_engine_ag_t4","subsystem":"engine","tier":4,"branch":"Agility","name":"Es4","requires":["tt_engine_ag_t3"],"reqMode":"ALL","stats":{"speed":7,"health":17},"effects":[]},
    {"id":"tt_engine_sy_t5","subsystem":"engine","tier":5,"branch":"Syphon","name":"Es5-S","requires":["tt_engine_ag_t4"],"reqMode":"ALL","stats":{"speed":10,"health":20},"effects":["Syphon"]},
    {"id":"tt_engine_sy_t6","subsystem":"engine","tier":6,"branch":"Syphon","name":"Es6-S","requires":["tt_engine_sy_t5"],"reqMode":"ALL","stats":{"speed":12,"health":21},"effects":["Syphon II"]},
    {"id":"tt_engine_ev_t5","subsystem":"engine","tier":5,"branch":"Evasion","name":"Es5-E","requires":["tt_engine_ag_t4"],"reqMode":"ALL","stats":{"speed":10,"health":20},"effects":["Evasion"]},
    {"id":"tt_engine_ev_t6","subsystem":"engine","tier":6,"branch":"Evasion","name":"Es6-E","requires":["tt_engine_ev_t5"],"reqMode":"ALL","stats":{"speed":12,"health":21},"effects":["Evasion II"]},
    {"id":"tt_engine_hv_t2","subsystem":"engine","tier":2,"branch":"Reactor","name":"Eh2","requires":["tt_engine_root"],"reqMode":"ALL","stats":{"speed":1.75,"health":15},"effects":[]},
    {"id":"tt_engine_hv_t3","subsystem":"engine","tier":3,"branch":"Reactor","name":"Eh3","requires":["tt_engine_hv_t2"],"reqMode":"ALL","stats":{"speed":2,"health":17},"effects":[]},
    {"id":"tt_engine_hv_t4","subsystem":"engine","tier":4,"branch":"Reactor","name":"Eh4","requires":["tt_engine_hv_t3"],"reqMode":"ALL","stats":{"speed":3,"health":20},"effects":[]},
    {"id":"tt_engine_ob_t5","subsystem":"engine","tier":5,"branch":"Overburner","name":"Eh5-O","requires":["tt_engine_hv_t4"],"reqMode":"ALL","stats":{"speed":4,"health":25},"effects":["Overburner"]},
    {"id":"tt_engine_ob_t6","subsystem":"engine","tier":6,"branch":"Overburner","name":"Eh6-O","requires":["tt_engine_ob_t5"],"reqMode":"ALL","stats":{"speed":5,"health":30},"effects":["Overburner II"]},
    {"id":"tt_engine_al_t5","subsystem":"engine","tier":5,"branch":"Alloy","name":"Eh5-A","requires":["tt_engine_hv_t4"],"reqMode":"ALL","stats":{"speed":4,"health":25},"effects":["Alloy"]},
    {"id":"tt_engine_al_t6","subsystem":"engine","tier":6,"branch":"Alloy","name":"Eh6-A","requires":["tt_engine_al_t5"],"reqMode":"ALL","stats":{"speed":5,"health":30},"effects":["Alloy","Weakpoints"]},
    {"id":"tt_tread_root","subsystem":"tread","tier":1,"branch":"Root","name":"Tread T1","requires":[],"reqMode":"ALL","stats":{"speed":0},"effects":[]},
    {"id":"tt_tread_t2","subsystem":"tread","tier":2,"branch":"Core","name":"Tread T2","requires":["tt_tread_root"],"reqMode":"ALL","stats":{"speed":5},"effects":[]},
    {"id":"tt_tread_t3","subsystem":"tread","tier":3,"branch":"Core","name":"Tread T3","requires":["tt_tread_t2"],"reqMode":"ALL","stats":{"speed":10},"effects":[]},
    {"id":"tt_tread_sw_t4","subsystem":"tread","tier":4,"branch":"Sidewall","name":"T4-S","requires":["tt_tread_t3"],"reqMode":"ALL","stats":{"speed":5},"effects":["Sidewall"]},
    {"id":"tt_tread_sw_t5","subsystem":"tread","tier":5,"branch":"Sidewall","name":"T5-S","requires":["tt_tread_sw_t4"],"reqMode":"ALL","stats":{"speed":10},"effects":["Sidewall II"]},
    {"id":"tt_tread_lw_t4","subsystem":"tread","tier":4,"branch":"Lightweight","name":"T4-L","requires":["tt_tread_t3"],"reqMode":"ALL","stats":{"speed":10},"effects":["Lightweight"]},
    {"id":"tt_tread_lw_t5","subsystem":"tread","tier":5,"branch":"Lightweight","name":"T5-L","requires":["tt_tread_lw_t4"],"reqMode":"ALL","stats":{"speed":15},"effects":["Lightweight","Intact"]},
    {"id":"tt_tread_sp_t4","subsystem":"tread","tier":4,"branch":"Sparks / Hardened","name":"T4-H","requires":["tt_tread_t3"],"reqMode":"ALL","stats":{"speed":0},"effects":["Sparks","Hardened II"]},
    {"id":"tt_tread_sp_t5","subsystem":"tread","tier":5,"branch":"Sparks / Hardened","name":"T5-H","requires":["tt_tread_sp_t4"],"reqMode":"ALL","stats":{"speed":5},"effects":["Hardened III"]}
  ];

  const NODE_MAP = {};
  const IDS_BY_SUBSYSTEM = { gun: [], armor: [], turret: [], engine: [], tread: [] };

  for (const n of NODES) {
    const cost = n.customCost != null ? n.customCost : (TIER_COSTS[n.tier] != null ? TIER_COSTS[n.tier] : 100);
    const expanded = expandEffects(n.effects);
    const effDesc = expanded.map(e => `${e}: ${EFFECT_DESCRIPTIONS[e] || ''}`).join(' ');
    const fullNode = {
      ...n,
      cost,
      orderCost: cost,
      isDefault: n.tier === 1,
      archetypeLabel: `TIER ${n.tier} • ${n.branch.toUpperCase()}`,
      desc: effDesc || `${n.branch} Tier ${n.tier} ${n.subsystem} upgrade.`,
      expandedEffects: expanded,
      internalTiers: [{ tier: 0, label: `T${n.tier}`, cost: 0, bonuses: {}, summary: n.branch }]
    };
    NODE_MAP[n.id] = fullNode;
    IDS_BY_SUBSYSTEM[n.subsystem].push(n.id);
  }

  function isNodeUnlocked(nodeId, ownedMap) {
    const node = NODE_MAP[nodeId];
    if (!node) return false;
    if (!node.requires || node.requires.length === 0) return true;
    const owned = ownedMap || {};
    if (node.reqMode === 'ANY') {
      return node.requires.some(r => !!owned[r]);
    }
    return node.requires.every(r => !!owned[r]);
  }

  // Deterministic left-to-right layout coordinates (col = tier - 1, row = vertical lane)
  const TREE_LAYOUT = {
      "gun": {
          "cols": 9,
          "rows": 8,
          "positions": {
              "tt_gun_root": { "col": 0, "row": 3.5 },
              "tt_gun_h_t2": { "col": 1, "row": 1 },
              "tt_gun_h_t3": { "col": 2, "row": 1 },
              "tt_gun_h_t4": { "col": 3, "row": 1 },
              "tt_gun_h_t5a": { "col": 4, "row": 0 },
              "tt_gun_h_t6a": { "col": 5, "row": 0 },
              "tt_gun_n_strq0vy52c": { "col": 6, "row": 0 },
              "tt_gun_n_d1ornyrhpg": { "col": 7, "row": 0 },
              "tt_gun_p_t5": { "col": 4, "row": 1 },
              "tt_gun_p_t6": { "col": 5, "row": 1 },
              "tt_gun_p_t7": { "col": 6, "row": 1 },
              "tt_gun_t8": { "col": 7, "row": 1.5 },
              "tt_gun_n_rh2ycouoqo": { "col": 8, "row": 1.5 },
              "tt_gun_a_t2": { "col": 1, "row": 3.5 },
              "tt_gun_a_t3": { "col": 2, "row": 3.5 },
              "tt_gun_a_t4": { "col": 3, "row": 3.5 },
              "tt_gun_a_t5": { "col": 4, "row": 3.5 },
              "tt_gun_f_t6": { "col": 5, "row": 2 },
              "tt_gun_f_t7": { "col": 6, "row": 2 },
              "tt_gun_n_x4r0u34ywv": { "col": 7, "row": 2.5 },
              "tt_gun_n_vivpt784td": { "col": 8, "row": 3 },
              "tt_gun_c_t6": { "col": 5, "row": 3.5 },
              "tt_gun_c_t7": { "col": 6, "row": 3.5 },
              "tt_gun_n_5oorjln7ea": { "col": 7, "row": 3.5 },
              "tt_gun_v_t6": { "col": 5, "row": 4.5 },
              "tt_gun_v_t7": { "col": 6, "row": 4.5 },
              "tt_gun_n_jg0rec1eqj": { "col": 7, "row": 4.5 },
              "tt_gun_n_0k9ue7emxo": { "col": 8, "row": 4.5 },
              "tt_gun_r_t2": { "col": 1, "row": 6 },
              "tt_gun_r_t3": { "col": 2, "row": 6 },
              "tt_gun_r_t4": { "col": 3, "row": 6 },
              "tt_gun_r_t5a": { "col": 4, "row": 5.5 },
              "tt_gun_r_t6a": { "col": 5, "row": 5.5 },
              "tt_gun_n_8pp9nefs8d": { "col": 6, "row": 5.5 },
              "tt_gun_n_4kmnflxhf0": { "col": 7, "row": 5.5 },
              "tt_gun_ric_t5": { "col": 4, "row": 7 },
              "tt_gun_ric_t6": { "col": 5, "row": 7 },
              "tt_gun_n_e4oz1s6iws": { "col": 6, "row": 7 },
              "tt_gun_n_gznx7wg7wb": { "col": 7, "row": 7 },
              "tt_gun_n_0puq9vsa9h": { "col": 8, "row": 7 }
          }
      },
      "armor": {
          "cols": 6,
          "rows": 4,
          "positions": {
              "tt_armor_root": {
                  "col": 0,
                  "row": 1.5
              },
              "tt_armor_ov_t2": {
                  "col": 1,
                  "row": 0
              },
              "tt_armor_ov_t3": {
                  "col": 2,
                  "row": 0
              },
              "tt_armor_ov_t4": {
                  "col": 3,
                  "row": 0
              },
              "tt_armor_ov_t5": {
                  "col": 4,
                  "row": 0
              },
              "tt_armor_ov_t6": {
                  "col": 5,
                  "row": 0
              },
              "tt_armor_hd_t2": {
                  "col": 1,
                  "row": 1
              },
              "tt_armor_hd_t3": {
                  "col": 2,
                  "row": 1
              },
              "tt_armor_hd_t4": {
                  "col": 3,
                  "row": 1
              },
              "tt_armor_hd_t5": {
                  "col": 4,
                  "row": 1
              },
              "tt_armor_hd_t6": {
                  "col": 5,
                  "row": 1
              },
              "tt_armor_rg_t2": {
                  "col": 1,
                  "row": 2
              },
              "tt_armor_rg_t3": {
                  "col": 2,
                  "row": 2
              },
              "tt_armor_rg_t4": {
                  "col": 3,
                  "row": 2
              },
              "tt_armor_rg_t5": {
                  "col": 4,
                  "row": 2
              },
              "tt_armor_rg_t6": {
                  "col": 5,
                  "row": 2
              },
              "tt_armor_mk_t2": {
                  "col": 1,
                  "row": 3
              },
              "tt_armor_mk_t3": {
                  "col": 2,
                  "row": 3
              },
              "tt_armor_mk_t4": {
                  "col": 3,
                  "row": 3
              },
              "tt_armor_mk_t5": {
                  "col": 4,
                  "row": 3
              },
              "tt_armor_mk_t6": {
                  "col": 5,
                  "row": 3
              }
          }
      },
      "turret": {
          "cols": 6,
          "rows": 5,
          "positions": {
              "tt_turret_root": {
                  "col": 0,
                  "row": 2
              },
              "tt_turret_st_t2": {
                  "col": 1,
                  "row": 0
              },
              "tt_turret_st_t3": {
                  "col": 2,
                  "row": 0
              },
              "tt_turret_st_t4": {
                  "col": 3,
                  "row": 0
              },
              "tt_turret_st_t5": {
                  "col": 4,
                  "row": 0
              },
              "tt_turret_st_t6": {
                  "col": 5,
                  "row": 0
              },
              "tt_turret_fs_t2": {
                  "col": 1,
                  "row": 1
              },
              "tt_turret_fs_t3": {
                  "col": 2,
                  "row": 1
              },
              "tt_turret_fs_t4": {
                  "col": 3,
                  "row": 1
              },
              "tt_turret_fs_t5": {
                  "col": 4,
                  "row": 1
              },
              "tt_turret_fs_t6": {
                  "col": 5,
                  "row": 1
              },
              "tt_turret_cr_t2": {
                  "col": 1,
                  "row": 3
              },
              "tt_turret_cr_t3": {
                  "col": 2,
                  "row": 3
              },
              "tt_turret_cr_t4": {
                  "col": 3,
                  "row": 3
              },
              "tt_turret_cd_t5": {
                  "col": 4,
                  "row": 2
              },
              "tt_turret_cd_t6": {
                  "col": 5,
                  "row": 2
              },
              "tt_turret_rnd_t5": {
                  "col": 4,
                  "row": 3
              },
              "tt_turret_rnd_t6": {
                  "col": 5,
                  "row": 3
              },
              "tt_turret_cc_t5": {
                  "col": 4,
                  "row": 4
              },
              "tt_turret_cc_t6": {
                  "col": 5,
                  "row": 4
              }
          }
      },
      "engine": {
          "cols": 6,
          "rows": 4,
          "positions": {
              "tt_engine_root": {
                  "col": 0,
                  "row": 1.5
              },
              "tt_engine_ag_t2": {
                  "col": 1,
                  "row": 0.5
              },
              "tt_engine_ag_t3": {
                  "col": 2,
                  "row": 0.5
              },
              "tt_engine_ag_t4": {
                  "col": 3,
                  "row": 0.5
              },
              "tt_engine_sy_t5": {
                  "col": 4,
                  "row": 0
              },
              "tt_engine_sy_t6": {
                  "col": 5,
                  "row": 0
              },
              "tt_engine_ev_t5": {
                  "col": 4,
                  "row": 1
              },
              "tt_engine_ev_t6": {
                  "col": 5,
                  "row": 1
              },
              "tt_engine_hv_t2": {
                  "col": 1,
                  "row": 2.5
              },
              "tt_engine_hv_t3": {
                  "col": 2,
                  "row": 2.5
              },
              "tt_engine_hv_t4": {
                  "col": 3,
                  "row": 2.5
              },
              "tt_engine_ob_t5": {
                  "col": 4,
                  "row": 2
              },
              "tt_engine_ob_t6": {
                  "col": 5,
                  "row": 2
              },
              "tt_engine_al_t5": {
                  "col": 4,
                  "row": 3
              },
              "tt_engine_al_t6": {
                  "col": 5,
                  "row": 3
              }
          }
      },
      "tread": {
          "cols": 5,
          "rows": 3,
          "positions": {
              "tt_tread_root": {
                  "col": 0,
                  "row": 1
              },
              "tt_tread_t2": {
                  "col": 1,
                  "row": 1
              },
              "tt_tread_t3": {
                  "col": 2,
                  "row": 1
              },
              "tt_tread_sw_t4": {
                  "col": 3,
                  "row": 0
              },
              "tt_tread_sw_t5": {
                  "col": 4,
                  "row": 0
              },
              "tt_tread_lw_t4": {
                  "col": 3,
                  "row": 1
              },
              "tt_tread_lw_t5": {
                  "col": 4,
                  "row": 1
              },
              "tt_tread_sp_t4": {
                  "col": 3,
                  "row": 2
              },
              "tt_tread_sp_t5": {
                  "col": 4,
                  "row": 2
              }
          }
      }
  };

  const INSTALLABLE_EFFECTS = [
    { id: 'eff_sharp', effectName: 'Sharp', subsystems: ['gun'], buyCost: 1500, removeCost: 300 },
    { id: 'eff_shear', effectName: 'Shear', subsystems: ['gun'], buyCost: 1600, removeCost: 320 },
    { id: 'eff_knockback', effectName: 'Knockback', subsystems: ['gun'], buyCost: 1400, removeCost: 280 },
    { id: 'eff_top_plating', effectName: 'Top Plating', subsystems: ['armor'], buyCost: 1300, removeCost: 260 },
    { id: 'eff_high_beams', effectName: 'High Beams', subsystems: ['armor', 'turret'], buyCost: 1450, removeCost: 290 }
  ];

  window.BTW.TechTrees = {
    NODES,
    NODE_MAP,
    IDS_BY_SUBSYSTEM,
    TIER_COSTS,
    EFFECT_DESCRIPTIONS,
    INSTALLABLE_EFFECTS,
    TREE_LAYOUT,
    expandEffects,
    isNodeUnlocked
  };

  if (window.BTW.Data && window.BTW.Data.SPECIALIZED_PARTS) {
    Object.assign(window.BTW.Data.SPECIALIZED_PARTS, NODE_MAP);
  }
})();
