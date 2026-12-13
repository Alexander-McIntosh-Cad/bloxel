'use strict';

/**
 * Deterministic in-memory PeerJS mock for Block Tank Wars tests.
 * - JSON wire cloning via JSON.parse(JSON.stringify(...)) to expose missing fields like `pk.value`
 * - Default autoFlush = false for deterministic ordering and race reproduction
 * - packetLog, flush(maxPackets), holdMatching(pred), deliverMatching(pred), releaseMatching(pred), clearHolds()
 */

class MiniEmitter {
  constructor() {
    this._events = new Map();
  }

  on(event, fn) {
    if (typeof fn !== 'function') return this;
    if (!this._events.has(event)) this._events.set(event, []);
    this._events.get(event).push(fn);
    return this;
  }

  once(event, fn) {
    if (typeof fn !== 'function') return this;
    const wrapper = (...args) => {
      this.off(event, wrapper);
      fn(...args);
    };
    return this.on(event, wrapper);
  }

  off(event, fn) {
    const list = this._events.get(event);
    if (!list) return this;
    const idx = list.indexOf(fn);
    if (idx !== -1) list.splice(idx, 1);
    return this;
  }

  removeListener(event, fn) {
    return this.off(event, fn);
  }

  emit(event, ...args) {
    const list = this._events.get(event);
    if (!list || list.length === 0) return false;
    const snapshot = list.slice();
    for (const fn of snapshot) {
      fn(...args);
    }
    return true;
  }
}

function wireClone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

class MockDataConnection extends MiniEmitter {
  constructor(hub, localPeer, remotePeerId) {
    super();
    this._hub = hub;
    this._localPeer = localPeer;
    this.localPeerId = localPeer.id;
    this.peer = remotePeerId;
    this.open = false;
    this.reliable = true;
    this.remoteConn = null;
    this._closed = false;
  }

  send(payload) {
    if (!this.open || this._closed || !this.remoteConn || this.remoteConn._closed) {
      return;
    }
    const cloned = wireClone(payload);
    const packetType = cloned && typeof cloned === 'object' ? cloned.type : undefined;
    const entry = {
      id: ++this._hub._packetSeq,
      from: this.localPeerId,
      to: this.peer,
      type: packetType,
      data: cloned,
      targetConn: this.remoteConn,
      held: false
    };
    for (const pred of this._hub._holdPredicates) {
      try {
        if (pred(entry)) {
          entry.held = true;
          break;
        }
      } catch (_) {}
    }
    this._hub.packetLog.push({
      id: entry.id,
      from: entry.from,
      to: entry.to,
      type: entry.type,
      data: wireClone(cloned)
    });
    this._hub.packetQueue.push(entry);
    if (this._hub.autoFlush) {
      this._hub._scheduleAutoFlush();
    }
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    const wasOpen = this.open;
    this.open = false;
    const remote = this.remoteConn;
    if (wasOpen) {
      this._hub._enqueueEvent(() => {
        this.emit('close');
      });
    }
    if (remote && !remote._closed) {
      remote._closed = true;
      const remoteWasOpen = remote.open;
      remote.open = false;
      if (remoteWasOpen) {
        this._hub._enqueueEvent(() => {
          remote.emit('close');
        });
      }
    }
    if (this._hub.autoFlush) {
      this._hub._scheduleAutoFlush();
    }
  }
}

class MockPeer extends MiniEmitter {
  constructor(hub, idOrOpts, maybeOpts) {
    super();
    this._hub = hub;
    let id = null;
    let opts = {};
    if (typeof idOrOpts === 'string') {
      id = idOrOpts;
      opts = maybeOpts || {};
    } else {
      opts = idOrOpts || {};
      id = opts.id || ('guest_peer_' + (++hub._peerSeq));
    }
    this.id = id;
    this.options = opts;
    this.open = false;
    this.destroyed = false;
    this._connections = new Set();

    if (hub.peers.has(this.id)) {
      const err = new Error(`Peer ID "${this.id}" is already taken`);
      err.type = 'unavailable-id';
      hub._enqueueEvent(() => {
        this.emit('error', err);
      });
    } else {
      hub.peers.set(this.id, this);
      hub._enqueueEvent(() => {
        if (!this.destroyed) {
          this.open = true;
          this.emit('open', this.id);
        }
      });
    }

    if (hub.autoFlush) {
      hub._scheduleAutoFlush();
    }
  }

  connect(targetPeerId, opts = {}) {
    const localConn = new MockDataConnection(this._hub, this, targetPeerId);
    localConn.reliable = opts.reliable !== false;
    this._connections.add(localConn);

    const targetPeer = this._hub.peers.get(targetPeerId);
    if (!targetPeer || targetPeer.destroyed) {
      this._hub._enqueueEvent(() => {
        const err = new Error(`Could not connect to peer ${targetPeerId}`);
        err.type = 'peer-unavailable';
        localConn.emit('error', err);
        this.emit('error', err);
      });
      if (this._hub.autoFlush) {
        this._hub._scheduleAutoFlush();
      }
      return localConn;
    }

    const remoteConn = new MockDataConnection(this._hub, targetPeer, this.id);
    remoteConn.reliable = localConn.reliable;
    localConn.remoteConn = remoteConn;
    remoteConn.remoteConn = localConn;
    targetPeer._connections.add(remoteConn);

    this._hub._enqueueEvent(() => {
      if (targetPeer.destroyed || remoteConn._closed) return;
      targetPeer.emit('connection', remoteConn);
    });
    this._hub._enqueueEvent(() => {
      if (targetPeer.destroyed || remoteConn._closed) return;
      remoteConn.open = true;
      remoteConn.emit('open');
    });
    this._hub._enqueueEvent(() => {
      if (this.destroyed || localConn._closed) return;
      localConn.open = true;
      localConn.emit('open');
    });

    if (this._hub.autoFlush) {
      this._hub._scheduleAutoFlush();
    }
    return localConn;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.open = false;
    this._hub.peers.delete(this.id);
    for (const conn of this._connections) {
      conn.close();
    }
    this._connections.clear();
  }
}

class MockNetworkHub {
  constructor(options = {}) {
    this.autoFlush = !!options.autoFlush;
    this.peers = new Map();
    this.eventQueue = [];
    this.packetQueue = [];
    this.packetLog = [];
    this._holdPredicates = [];
    this._peerSeq = 0;
    this._packetSeq = 0;
    this._microtaskPending = false;
  }

  createPeerClass() {
    const hub = this;
    return class BoundMockPeer extends MockPeer {
      constructor(idOrOpts, maybeOpts) {
        super(hub, idOrOpts, maybeOpts);
      }
    };
  }

  _enqueueEvent(fn) {
    this.eventQueue.push(fn);
  }

  _scheduleAutoFlush() {
    if (this._microtaskPending) return;
    this._microtaskPending = true;
    queueMicrotask(() => {
      this._microtaskPending = false;
      this.flush();
    });
  }

  _deliverPacket(entry) {
    const conn = entry.targetConn;
    if (!conn || !conn.open || conn._closed) return false;
    conn.emit('data', wireClone(entry.data));
    return true;
  }

  /**
   * Flushes lifecycle events and deliverable (non-held) packets in FIFO order.
   * @param {number} maxPackets Maximum data packets to deliver in this flush call.
   * @returns {number} Number of data packets delivered.
   */
  flush(maxPackets = Infinity) {
    let delivered = 0;
    let guard = 0;
    while (guard++ < 10000) {
      if (this.eventQueue.length > 0) {
        const fn = this.eventQueue.shift();
        fn();
        continue;
      }
      if (delivered >= maxPackets) break;
      const idx = this.packetQueue.findIndex((p) => !p.held);
      if (idx === -1) break;
      const [entry] = this.packetQueue.splice(idx, 1);
      if (this._deliverPacket(entry)) {
        delivered++;
      } else {
        // Connection closed; drop unreachable packet
      }
    }
    return delivered;
  }

  /**
   * Holds any queued and future packets matching `predicate(pkt)` until delivered or released.
   */
  holdMatching(predicate) {
    if (typeof predicate !== 'function') {
      throw new TypeError('holdMatching expects a predicate function');
    }
    this._holdPredicates.push(predicate);
    let newlyHeld = 0;
    for (const pkt of this.packetQueue) {
      if (!pkt.held && predicate(pkt)) {
        pkt.held = true;
        newlyHeld++;
      }
    }
    return newlyHeld;
  }

  /**
   * Delivers queued packets matching `predicate(pkt)` (including held packets) in FIFO order.
   * @returns {number} Count of delivered packets.
   */
  deliverMatching(predicate, maxPackets = Infinity) {
    if (typeof predicate !== 'function') {
      throw new TypeError('deliverMatching expects a predicate function');
    }
    let delivered = 0;
    while (delivered < maxPackets) {
      const idx = this.packetQueue.findIndex((p) => predicate(p));
      if (idx === -1) break;
      const [entry] = this.packetQueue.splice(idx, 1);
      entry.held = false;
      if (this._deliverPacket(entry)) {
        delivered++;
      }
    }
    return delivered;
  }

  /**
   * Releases hold predicates/flags so matching queued packets become deliverable on next flush().
   */
  releaseMatching(predicate) {
    if (!predicate) {
      return this.clearHolds();
    }
    let released = 0;
    for (const pkt of this.packetQueue) {
      if (pkt.held && predicate(pkt)) {
        pkt.held = false;
        released++;
      }
    }
    this._holdPredicates = this._holdPredicates.filter((p) => p !== predicate);
    return released;
  }

  clearHolds() {
    this._holdPredicates = [];
    for (const pkt of this.packetQueue) {
      pkt.held = false;
    }
  }

  getHeldPackets() {
    return this.packetQueue.filter((p) => p.held);
  }

  getPendingPackets() {
    return this.packetQueue.slice();
  }

  reset() {
    for (const peer of Array.from(this.peers.values())) {
      peer.destroy();
    }
    this.peers.clear();
    this.eventQueue = [];
    this.packetQueue = [];
    this.packetLog = [];
    this._holdPredicates = [];
    this._peerSeq = 0;
    this._packetSeq = 0;
  }
}

function createMockNetworkHub(options = {}) {
  return new MockNetworkHub(options);
}

module.exports = {
  MockNetworkHub,
  MockPeer,
  MockDataConnection,
  createMockNetworkHub
};
