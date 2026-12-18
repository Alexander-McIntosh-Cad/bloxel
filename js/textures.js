// Block Tank Wars - Procedural 16x16 Pixel-Art Voxel Texture Generator
window.BTW = window.BTW || {};

(function () {
  function makeCanvas(size, drawFn) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    drawFn(ctx, size);
    return c;
  }

  function px(ctx, x, y, color, w = 1, h = 1) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  // Deterministic pseudo-random for consistent pixel art
  function seeded(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function noisyFill(ctx, size, palette, seed) {
    const rnd = seeded(seed);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = Math.floor(rnd() * palette.length);
        px(ctx, x, y, palette[idx]);
      }
    }
  }

  const Textures = {
    canvases: {},

    buildAll() {
      const C = this.canvases;

      C.white = makeCanvas(4, (ctx) => {
        px(ctx, 0, 0, '#ffffff', 4, 4);
      });

      // Grayscale pixel-armor texture (tints cleanly with WebGL uColor!)
      C.armor = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#dcdcdc', '#e8e8e8', '#cfcfcf', '#f2f2f2'], 101);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.fillRect(0, s - 1, s, 1);
        ctx.fillRect(s - 1, 0, 1, s);
        // Corner rivets
        px(ctx, 2, 2, '#9e9e9e');
        px(ctx, s - 3, 2, '#9e9e9e');
        px(ctx, 2, s - 3, '#9e9e9e');
        px(ctx, s - 3, s - 3, '#9e9e9e');
      });

      // Camo pixel armor (grayscale contrast patches so color tint creates voxel camo!)
      C.camo = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#e0e0e0', '#b0b0b0', '#ffffff', '#c4c4c4'], 309);
        px(ctx, 2, 2, '#8e8e8e', 4, 3);
        px(ctx, 9, 6, '#888888', 5, 4);
        px(ctx, 3, 10, '#f5f5f5', 4, 4);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(0, s - 1, s, 1);
        ctx.fillRect(s - 1, 0, 1, s);
      });

      // Tank caterpillar tread
      C.tread = makeCanvas(16, (ctx, s) => {
        px(ctx, 0, 0, '#22262e', s, s);
        for (let y = 0; y < s; y += 4) {
          px(ctx, 1, y, '#3e4654', s - 2, 2);
          px(ctx, 2, y, '#505a6b', s - 4, 1);
        }
        px(ctx, 0, 0, '#14171c', 1, s);
        px(ctx, s - 1, 0, '#14171c', 1, s);
      });

      // City Floor A & B
      C.cityFloor = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#39414f', '#353d4a', '#3e4756', '#323946'], 42);
        ctx.fillStyle = '#2b323d';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
      });

      C.cityFloorAlt = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#404959', '#3c4554', '#454f61', '#38404f'], 77);
        ctx.fillStyle = '#2f3744';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
      });

      C.hexTile = makeCanvas(64, (ctx, s) => {
        const cx = s * 0.5;
        const cy = s * 0.5;
        const rad = s * 0.46;
        ctx.clearRect(0, 0, s, s);
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (Math.PI / 180) * (60 * i - 30);
          const px = cx + rad * Math.cos(ang);
          const py = cy + rad * Math.sin(ang);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.stroke();
      });

      C.factoryIcon = makeCanvas(32, (ctx, s) => {
        ctx.clearRect(0, 0, s, s);
        ctx.fillStyle = '#ffffff';
        // Factory base
        ctx.fillRect(4, 15, 24, 13);
        // Sawtooth roof
        ctx.beginPath();
        ctx.moveTo(4, 15);
        ctx.lineTo(10, 9);
        ctx.lineTo(10, 15);
        ctx.lineTo(16, 9);
        ctx.lineTo(16, 15);
        ctx.lineTo(22, 9);
        ctx.lineTo(22, 15);
        ctx.closePath();
        ctx.fill();
        // Smokestack
        ctx.fillRect(23, 4, 4, 11);
        // Door cutout
        ctx.clearRect(13, 20, 6, 8);
      });

      // Ice World Floor A & B
      C.iceFloor = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#9ad0ec', '#a6d9f2', '#8ec5e3', '#b3e2f8'], 512);
        px(ctx, 3, 4, '#d9f3ff', 3, 1);
        px(ctx, 10, 11, '#d9f3ff', 4, 1);
        ctx.fillStyle = '#7bb4d4';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
      });

      C.iceFloorAlt = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#a8dbf5', '#b5e4fc', '#9acfe8', '#c4ecff'], 615);
        px(ctx, 5, 8, '#e8f9ff', 3, 1);
        ctx.fillStyle = '#84bcdb';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
      });

      // Hangar Workshop Floor
      C.hangarFloor = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#252e3d', '#293344', '#222a38'], 88);
        px(ctx, 3, 3, '#38465e', 2, 1);
        px(ctx, 11, 3, '#38465e', 2, 1);
        px(ctx, 7, 11, '#38465e', 2, 1);
        ctx.fillStyle = '#1b222e';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
      });

      // Indestructible Steel Block
      C.steel = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#5f6c80', '#68768c', '#566275'], 19);
        // Bevel border
        px(ctx, 0, 0, '#8b9bb4', s, 2);
        px(ctx, 0, 0, '#8b9bb4', 2, s);
        px(ctx, 0, s - 2, '#363f4d', s, 2);
        px(ctx, s - 2, 0, '#363f4d', 2, s);
        // Inner plate + rivets
        px(ctx, 3, 3, '#4c5769', 10, 10);
        noisyFillSub(ctx, 4, 4, 8, 8, ['#627085', '#6b798f', '#5a677a'], 31);
        px(ctx, 4, 4, '#9fb0cc');
        px(ctx, 11, 4, '#9fb0cc');
        px(ctx, 4, 11, '#9fb0cc');
        px(ctx, 11, 11, '#9fb0cc');
      });

      // Arctic Bunker Steel
      C.arcticSteel = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#435975', '#4c6482', '#3a4e69'], 29);
        px(ctx, 0, 0, '#7898bf', s, 2);
        px(ctx, 0, 0, '#7898bf', 2, s);
        px(ctx, 0, s - 2, '#243245', s, 2);
        px(ctx, s - 2, 0, '#243245', 2, s);
        px(ctx, 4, 4, '#a6cbff');
        px(ctx, 11, 4, '#a6cbff');
        px(ctx, 4, 11, '#a6cbff');
        px(ctx, 11, 11, '#a6cbff');
      });

      // Classic Destructible Brick Wall
      const drawBricks = (ctx, s, cracked) => {
        px(ctx, 0, 0, '#8c8275', s, s); // mortar
        const brickColors = ['#b54834', '#c4513b', '#9e3b29', '#bd4c37'];
        const rnd = seeded(99);
        for (let row = 0; row < 4; row++) {
          const y = row * 4;
          const offset = (row % 2) * 4;
          for (let col = -1; col < 3; col++) {
            const x = col * 8 + offset;
            const c = brickColors[Math.floor(rnd() * brickColors.length)];
            px(ctx, x, y, c, 7, 3);
            px(ctx, x, y, '#d46853', 7, 1); // highlight
          }
        }
        if (cracked) {
          px(ctx, 3, 2, '#241512', 2, 3);
          px(ctx, 5, 5, '#241512', 2, 3);
          px(ctx, 7, 7, '#241512', 3, 2);
          px(ctx, 9, 9, '#241512', 2, 4);
          px(ctx, 5, 10, '#241512', 2, 3);
          px(ctx, 11, 4, '#241512', 2, 3);
        }
      };
      C.brick = makeCanvas(16, (ctx, s) => drawBricks(ctx, s, false));
      C.brickCracked = makeCanvas(16, (ctx, s) => drawBricks(ctx, s, true));

      // Destructible Ice Block
      const drawIceBlock = (ctx, s, cracked) => {
        noisyFill(ctx, s, ['#49b6eb', '#5cc5f7', '#3ca4d9', '#73d2ff'], 701);
        px(ctx, 0, 0, '#b8ebff', s, 2);
        px(ctx, 0, 0, '#b8ebff', 2, s);
        px(ctx, 0, s - 2, '#257aa8', s, 2);
        px(ctx, s - 2, 0, '#257aa8', 2, s);
        px(ctx, 4, 3, '#e3f8ff', 5, 2);
        if (cracked) {
          px(ctx, 3, 3, '#164b69', 2, 4);
          px(ctx, 5, 6, '#164b69', 3, 2);
          px(ctx, 8, 8, '#164b69', 2, 5);
          px(ctx, 10, 4, '#e8fbff', 2, 4);
        }
      };
      C.iceWall = makeCanvas(16, (ctx, s) => drawIceBlock(ctx, s, false));
      C.iceWallCracked = makeCanvas(16, (ctx, s) => drawIceBlock(ctx, s, true));

      // Wooden Supply Crate
      C.crate = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#a87438', '#b88142', '#96652d'], 222);
        px(ctx, 0, 0, '#cf9855', s, 2);
        px(ctx, 0, s - 2, '#6b451b', s, 2);
        px(ctx, 0, 0, '#855825', 2, s);
        px(ctx, s - 2, 0, '#855825', 2, s);
        // Planks & diagonal brace
        px(ctx, 2, 7, '#6e471c', 12, 1);
        px(ctx, 2, 11, '#6e471c', 12, 1);
        for (let i = 2; i < 14; i++) {
          px(ctx, i, i, '#c99351', 2, 1);
        }
      });

      // Explosive Red Barrel
      C.barrel = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#cc2929', '#de3131', '#b52121'], 333);
        // Metal rings + yellow hazard band
        px(ctx, 0, 1, '#444b57', s, 2);
        px(ctx, 0, s - 3, '#444b57', s, 2);
        px(ctx, 0, 6, '#ffcc22', s, 4);
        for (let x = 0; x < s; x += 4) {
          px(ctx, x, 6, '#1f1f1f', 2, 4);
        }
      });

      // Water / Hazard Trench
      C.water = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#195799', '#1d64ad', '#154b85', '#2574c4'], 404);
        px(ctx, 2, 4, '#59a9f5', 4, 1);
        px(ctx, 9, 11, '#59a9f5', 5, 1);
      });

      // Laser Forcefield Gate
      C.gate = makeCanvas(16, (ctx, s) => {
        px(ctx, 0, 0, '#ff2a55', s, s);
        for (let y = 0; y < s; y += 4) {
          px(ctx, 0, y, '#ff99ad', s, 2);
        }
        px(ctx, 0, 0, '#3a4559', 2, s);
        px(ctx, s - 2, 0, '#3a4559', 2, s);
      });

      // Medkit Pickup
      C.medkit = makeCanvas(16, (ctx, s) => {
        px(ctx, 0, 0, '#e8f0f8', s, s);
        px(ctx, 0, 0, '#b0c2d4', s, 1);
        px(ctx, 0, s - 1, '#8ea2b8', s, 1);
        px(ctx, 6, 3, '#2ecc52', 4, 10);
        px(ctx, 3, 6, '#2ecc52', 10, 4);
      });

      // Coin Texture
      C.coin = makeCanvas(16, (ctx, s) => {
        px(ctx, 0, 0, '#ffcc22', s, s);
        px(ctx, 2, 2, '#fff08a', 12, 12);
        px(ctx, 4, 4, '#e0a800', 8, 8);
        px(ctx, 6, 5, '#fff5b5', 4, 6);
      });

      // Red Token / Ticket Texture (shares coin model but red)
      C.token_red = makeCanvas(16, (ctx, s) => {
        px(ctx, 0, 0, '#e74c3c', s, s);
        px(ctx, 2, 2, '#ff7675', 12, 12);
        px(ctx, 4, 4, '#c0392b', 8, 8);
        px(ctx, 6, 5, '#ffffff', 4, 6);
      });

      // --- WORLD 3: DESERT DUNES & SANDSTONE ---
      C.desertFloor = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#cf9d53', '#c6954b', '#d8a75d', '#bc8e44'], 801);
        px(ctx, 2, 3, '#e5b66d', 4, 1);
        px(ctx, 9, 10, '#e5b66d', 5, 1);
        ctx.fillStyle = '#aa7e38';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
      });

      C.desertFloorAlt = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#d4a45a', '#cb9b51', '#ddad64', '#c2924a'], 802);
        px(ctx, 5, 6, '#ecc077', 4, 1);
        ctx.fillStyle = '#b3863e';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
      });

      C.desertSteel = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#6b5a45', '#78654e', '#5e4f3c'], 803);
        px(ctx, 0, 0, '#9c8466', s, 2);
        px(ctx, 0, 0, '#9c8466', 2, s);
        px(ctx, 0, s - 2, '#42372a', s, 2);
        px(ctx, s - 2, 0, '#42372a', 2, s);
        px(ctx, 4, 4, '#d1b48c');
        px(ctx, 11, 4, '#d1b48c');
        px(ctx, 4, 11, '#d1b48c');
        px(ctx, 11, 11, '#d1b48c');
      });

      const drawSandstone = (ctx, s, cracked) => {
        noisyFill(ctx, s, ['#bf8747', '#c99251', '#b37d3e', '#d49e5d'], 804);
        px(ctx, 0, 0, '#ebbb78', s, 2);
        px(ctx, 0, 0, '#ebbb78', 2, s);
        px(ctx, 0, s - 2, '#875a25', s, 2);
        px(ctx, s - 2, 0, '#875a25', 2, s);
        px(ctx, 3, 5, '#dfa865', 10, 1);
        px(ctx, 3, 10, '#a16d31', 10, 1);
        if (cracked) {
          px(ctx, 4, 2, '#4a2c0c', 2, 4);
          px(ctx, 6, 6, '#4a2c0c', 3, 2);
          px(ctx, 9, 8, '#4a2c0c', 2, 6);
          px(ctx, 11, 3, '#f5ce8c', 1, 3);
        }
      };
      C.sandstone = makeCanvas(16, (ctx, s) => drawSandstone(ctx, s, false));
      C.sandstoneCracked = makeCanvas(16, (ctx, s) => drawSandstone(ctx, s, true));

      // --- WORLD 4: VOLCANIC FOUNDRY & OBSIDIAN ---
      C.volcanoFloor = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#211a1d', '#281f23', '#1c1618', '#312124'], 901);
        px(ctx, 3, 4, '#ff4411', 1, 1);
        px(ctx, 12, 11, '#ff6622', 1, 1);
        ctx.fillStyle = '#161113';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
      });

      C.volcanoFloorAlt = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#261e22', '#2d2328', '#20191c', '#382529'], 902);
        px(ctx, 7, 8, '#ff5522', 2, 1);
        ctx.fillStyle = '#191316';
        ctx.fillRect(0, 0, s, 1);
        ctx.fillRect(0, 0, 1, s);
      });

      C.volcanoSteel = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#453338', '#523c42', '#392a2e'], 903);
        px(ctx, 0, 0, '#7d5e67', s, 2);
        px(ctx, 0, 0, '#7d5e67', 2, s);
        px(ctx, 0, s - 2, '#241a1c', s, 2);
        px(ctx, s - 2, 0, '#241a1c', 2, s);
        px(ctx, 4, 4, '#ff7744');
        px(ctx, 11, 4, '#ff7744');
        px(ctx, 4, 11, '#ff7744');
        px(ctx, 11, 11, '#ff7744');
      });

      const drawObsidian = (ctx, s, cracked) => {
        noisyFill(ctx, s, ['#331f24', '#3d242a', '#29181c', '#472a31'], 904);
        px(ctx, 0, 0, '#663b45', s, 2);
        px(ctx, 0, 0, '#663b45', 2, s);
        px(ctx, 0, s - 2, '#1a0e11', s, 2);
        px(ctx, s - 2, 0, '#1a0e11', 2, s);
        px(ctx, 4, 4, '#ff3311', 2, 1);
        px(ctx, 10, 9, '#ff5522', 3, 1);
        if (cracked) {
          px(ctx, 3, 2, '#ff3300', 2, 3);
          px(ctx, 5, 5, '#ff6611', 3, 2);
          px(ctx, 8, 7, '#ff2200', 2, 4);
          px(ctx, 10, 11, '#ff8833', 3, 2);
        }
      };
      C.obsidian = makeCanvas(16, (ctx, s) => drawObsidian(ctx, s, false));
      C.obsidianCracked = makeCanvas(16, (ctx, s) => drawObsidian(ctx, s, true));

      C.lava = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#d12900', '#eb3b05', '#b81d00', '#ff6200'], 905);
        px(ctx, 2, 3, '#ffcc00', 4, 2);
        px(ctx, 9, 8, '#ff9900', 5, 2);
        px(ctx, 4, 12, '#ffe066', 3, 1);
      });

      // --- WORLD 5: CYBER MATRIX & APEX VOID ---
      C.cyberFloor = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#091321', '#0d1a2c', '#060e19', '#122238'], 951);
        // Cyan cyber grid line
        px(ctx, 0, 0, '#00e5ff', s, 1);
        px(ctx, 0, 0, '#00e5ff', 1, s);
        px(ctx, 4, 4, '#005577', 8, 8);
        px(ctx, 7, 7, '#00ffee', 2, 2);
      });

      C.cyberFloorAlt = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#0d1929', '#112034', '#08121f', '#15273f'], 952);
        px(ctx, 0, 0, '#7000ff', s, 1);
        px(ctx, 0, 0, '#7000ff', 1, s);
        px(ctx, 3, 3, '#2a124d', 10, 10);
        px(ctx, 7, 7, '#bf66ff', 2, 2);
      });

      C.cyberSteel = makeCanvas(16, (ctx, s) => {
        noisyFill(ctx, s, ['#1c2838', '#233245', '#16202c'], 953);
        px(ctx, 0, 0, '#00e5ff', s, 2);
        px(ctx, 0, 0, '#00e5ff', 2, s);
        px(ctx, 0, s - 2, '#08121c', s, 2);
        px(ctx, s - 2, 0, '#08121c', 2, s);
        px(ctx, 4, 4, '#00ffcc');
        px(ctx, 11, 4, '#00ffcc');
        px(ctx, 4, 11, '#00ffcc');
        px(ctx, 11, 11, '#00ffcc');
      });

      const drawCyberWall = (ctx, s, cracked) => {
        noisyFill(ctx, s, ['#0b2a40', '#0f3854', '#082030', '#15486c'], 954);
        px(ctx, 0, 0, '#33d6ff', s, 2);
        px(ctx, 0, 0, '#33d6ff', 2, s);
        px(ctx, 0, s - 2, '#051622', s, 2);
        px(ctx, s - 2, 0, '#051622', 2, s);
        px(ctx, 3, 3, '#00a3cc', 10, 10);
        px(ctx, 5, 5, '#00ffee', 6, 6);
        if (cracked) {
          px(ctx, 2, 3, '#ff00aa', 2, 5);
          px(ctx, 6, 4, '#ffffff', 3, 2);
          px(ctx, 8, 8, '#ff00aa', 3, 4);
          px(ctx, 12, 10, '#00ffff', 2, 3);
        }
      };
      C.cyberWall = makeCanvas(16, (ctx, s) => drawCyberWall(ctx, s, false));
      C.cyberWallCracked = makeCanvas(16, (ctx, s) => drawCyberWall(ctx, s, true));
    }
  };

  function noisyFillSub(ctx, sx, sy, w, h, palette, seed) {
    const rnd = seeded(seed);
    for (let y = sy; y < sy + h; y++) {
      for (let x = sx; x < sx + w; x++) {
        px(ctx, x, y, palette[Math.floor(rnd() * palette.length)]);
      }
    }
  }

  window.BTW.Textures = Textures;
})();
