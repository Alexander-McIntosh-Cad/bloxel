# Block Tank Wars

A 3D voxel/pixel-arcade web clone inspired by Cube Software's mobile classic **Block Tank Wars** — built with a custom zero-dependency WebGL 3D voxel engine, procedural 16x16 pixel-art textures, articulated 3D tanks, and Web Audio retro-synth SFX.

## How to Play

Open [index.html](index.html) directly in any modern browser (Chrome, Edge, Firefox) — no build step or server required.

### Controls
- **Move Tank:** `WASD` or `Arrow Keys` (or **Left Virtual Stick** via the `STICKS` button / touchscreen)
- **Aim & Shoot:** **Mouse** + **Left Click** or `Space` (or **Right Virtual Stick**)
- **Place Landmine:** `Q` or **Right Click**
- **Energy Shield:** `E`
- **Field Repair Kit:** `R`
- **Pause:** `Esc` or `P`

## Features Included (v1 Baseline)
- **3D Hangar & Progression:**
  - **8 Unlockable Voxel Tank Classes:** *M1 Rookie*, *Scout Viper* (Twin Autocannon), *Bulldog MK-II* (Dual Heavy), *Pyro Blazer* (Ricochet Plasma), *Striker MLRS* (Splash Rockets), *Frostbite Rail* (Piercing Railgun), *Tesla Titan* (Instant Photon Laser), and *Doom Mammoth* (Dual Heavy + Micro-Rocket Pod).
  - **4 Stat Upgrade Tracks per Tank:** Armor HP, Firepower, Reload Speed, and Engine Power (5 tiers each), plus purchasable Tactical Supplies (Mines, Shields, Repair Kits).
- **2 Campaign Biomes & 12 Labyrinth Missions + Survival Mode:**
  - **World 1: City Sector** (Missions 1–6, culminating in **Epic Boss: Iron Goliath**)
  - **World 2: Ice Sector** (Missions 7–12 with low-traction ice drift physics, culminating in **Epic Boss: Cryo Leviathan**)
  - **Endless Survival Mode:** Escalating enemy waves, supply crates, and boss waves every 5 rounds.
- **Interactive Block Terrain & 8 Enemy Types:**
  - Indestructible riveted steel blocks, cracked/destructible brick & ice walls, wooden loot crates, chain-reaction explosive red barrels, water canals (blocks tanks, shells fly across), keycards & laser forcefield gates, and proximity mines.

## Project Structure
- `index.html` — Hangar UI, Mission Select, Battle HUD, Touch Dual-Sticks, and Modals
- `css/style.css` — Blocky arcade UI theme & responsive layout
- `js/textures.js` — Procedural 16x16 pixel-art voxel texture generator
- `js/renderer3d.js` — Custom WebGL 3D voxel & articulated tank renderer
- `js/data.js` — Tank definitions, enemy archetypes, upgrade curves, and 12 campaign maps
- `js/entities.js` — Tank physics, weapon ballistics, BFS labyrinth AI, boss patterns, and voxel debris
- `js/game.js` — Main game loop, 3D Hangar turntable, save/load (`localStorage`), minimap, and HUD
