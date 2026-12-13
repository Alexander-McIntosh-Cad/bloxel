const fs = require('fs');
const path = require('path');
const vm = require('vm');

function createDomMock() {
  const elements = {};
  const createElement = (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      classList: {
        _classes: new Set(),
        add(...cls) { cls.forEach(c => this._classes.add(c)); },
        remove(...cls) { cls.forEach(c => this._classes.delete(c)); },
        contains(c) { return this._classes.has(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._classes.has(c)) this._classes.delete(c); else this._classes.add(c);
          } else if (force) this._classes.add(c); else this._classes.delete(c);
        }
      },
      style: {},
      children: [],
      appendChild(child) { this.children.push(child); return child; },
      querySelector(sel) { return null; },
      querySelectorAll(sel) { return []; },
      listeners: {},
      getContext: () => ({ clearRect: () => {}, fillRect: () => {} }),
      addEventListener(evt, fn) {
        if (!this.listeners[evt]) this.listeners[evt] = [];
        this.listeners[evt].push(fn);
      },
      click() {
        if (this.listeners['click']) {
          this.listeners['click'].forEach(fn => fn({ stopPropagation: () => {}, target: this }));
        }
      },
      setAttribute() {},
      getAttribute() { return null; }
    };
    return el;
  };

  const getElementById = (id) => {
    if (!elements[id]) {
      elements[id] = createElement('div');
      elements[id].id = id;
    }
    return elements[id];
  };

  const context = {
    addEventListener: () => {},
    removeEventListener: () => {},
    document: {
      getElementById,
      createElement,
      querySelector: (sel) => {
        if (sel.includes('card-mode-badge')) return createElement('div');
        if (sel.includes('card-mode-desc')) return createElement('div');
        return createElement('div');
      },
      querySelectorAll: () => [],
      addEventListener: () => {}
    },
    localStorage: {
      _store: {},
      getItem(k) { return this._store[k] !== undefined ? this._store[k] : null; },
      setItem(k, v) { this._store[k] = String(v); },
      removeItem(k) { delete this._store[k]; }
    },
    performance: { now: () => Date.now() },
    requestAnimationFrame: (fn) => setTimeout(fn, 16),
    console: console,
    Math: Math,
    Date: Date,
    setTimeout: (fn) => setTimeout(fn, 0),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (fn) => setInterval(fn, 0),
    clearInterval: (id) => clearInterval(id)
  };

  context.window = context;
  context.window.document = context.document;
  context.window.localStorage = context.localStorage;
  context.window.performance = context.performance;
  context.window.BTW = {
    Audio: { uiClick: () => {}, upgrade: () => {}, victory: () => {} },
    Renderer3D: { init: () => true, drawTank: () => {} }
  };
  return { context, elements };
}

const { context } = createDomMock();
vm.createContext(context);

const baseDir = path.resolve(__dirname, '..');
const audioCode = fs.readFileSync(path.join(baseDir, 'js', 'audio.js'), 'utf8');
const dataCode = fs.readFileSync(path.join(baseDir, 'js', 'data.js'), 'utf8');
const entitiesCode = fs.readFileSync(path.join(baseDir, 'js', 'entities.js'), 'utf8');
const networkCode = fs.readFileSync(path.join(baseDir, 'js', 'network.js'), 'utf8');
const gameCode = fs.readFileSync(path.join(baseDir, 'js', 'game.js'), 'utf8');

vm.runInContext(audioCode, context);
vm.runInContext(dataCode, context);
vm.runInContext(entitiesCode, context);
vm.runInContext(networkCode, context);
vm.runInContext(gameCode, context);

const Game = context.window.BTW.Game;

function assert(condition, message) {
  if (!condition) {
    console.error(`FAILED: ${message}`);
    process.exit(1);
  }
}

console.log('=== TEST SUITE: CO-OP SQUAD NAVIGATION ===\n');

// Initialize Game
Game.init();

// TEST 1: Not in squad -> Co-Op button opens Duel/Setup screen
console.log('--- TEST 1: Co-Op Button when NOT in squad ---');
Game.net = { inParty: false, cleanup: () => {} };
Game.updatePlayModesUI();

const btnDeployCoop = context.document.getElementById('btn-deploy-coop');
assert(btnDeployCoop.textContent.includes('CO-OP SQUAD'), `Button displays 'CO-OP SQUAD ➔': got '${btnDeployCoop.textContent}'`);

// Click Co-Op deployment button
btnDeployCoop.click();
assert(Game.state === 'duel', `State transitioned to 'duel' screen when not in party: got '${Game.state}'`);
assert(Game.selectedMpMode === 'coop', `Selected MP mode set to 'coop': got '${Game.selectedMpMode}'`);
console.log('Verified: When not in squad, Co-Op button routes to matchmaking/room setup screen.\n');

// TEST 2: In squad -> Co-Op button leads directly to squad lobby ('party' screen)
console.log('--- TEST 2: Co-Op Button when IN squad ---');
Game.net = {
  inParty: true,
  isHost: true,
  myRoomCode: 'X942',
  partyMembers: [{ name: 'Player 1', isHost: true }, { name: 'Player 2', isHost: false }],
  broadcastMyPartyUpdate: () => {},
  cleanup: () => {}
};
Game.updatePlayModesUI();

assert(btnDeployCoop.textContent.includes('YOUR SQUAD (2P)'), `Button dynamically reflects active squad: got '${btnDeployCoop.textContent}'`);
assert(btnDeployCoop.className.includes('btn-green'), 'Button styled with green indicator for active squad');

// Click Co-Op button while in squad
btnDeployCoop.click();
assert(Game.state === 'party', `State directly transitioned to squad 'party' screen: got '${Game.state}'`);
console.log('Verified: When in a squad, Co-Op button leads directly to squad lobby.\n');

// TEST 3: Survival Cycler Territory War Co-Op Button
console.log('--- TEST 3: Territory War Co-Op Button Navigation ---');
const btnSurvCoop = context.document.getElementById('btn-deploy-survival-coop');
// While in squad
btnSurvCoop.click();
assert(Game.state === 'party', `Territory War Co-Op button leads to squad lobby: got '${Game.state}'`);
assert(Game.net.selectedMapId === 'territory_war', `Selected map updated to 'territory_war': got '${Game.net.selectedMapId}'`);

// While NOT in squad
Game.net.inParty = false;
Game.updatePlayModesUI();
btnSurvCoop.click();
assert(Game.state === 'duel', `When not in squad, Territory War Co-Op button routes to room setup: got '${Game.state}'`);
console.log('Verified: Territory War Co-Op button routes to squad if in one, or setup if not.\n');

// TEST 4: Direct Coop Navigation Button (btn-open-coop)
console.log('--- TEST 4: Secondary Co-Op Button (btn-open-coop) ---');
const btnOpenCoop = context.document.getElementById('btn-open-coop');
Game.net.inParty = true;
btnOpenCoop.click();
assert(Game.state === 'party', `btn-open-coop leads to squad lobby when in squad: got '${Game.state}'`);

Game.net.inParty = false;
btnOpenCoop.click();
assert(Game.state === 'duel', `btn-open-coop leads to duel/setup when not in squad: got '${Game.state}'`);
console.log('Verified: Secondary Co-Op button also routes to squad lobby when in one.\n');

console.log('>>> ALL 4 CO-OP SQUAD NAVIGATION TESTS PASSED FLAWLESSLY! <<<');
process.exit(0);
