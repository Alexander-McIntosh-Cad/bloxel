// Block Tank Wars - Multi-Player WebRTC Network & Persistent Squad Lobby Manager
window.BTW = window.BTW || {};

(function () {
  class NetplayManager {
    constructor(game) {
      this.game = game;
      this.peer = null;
      this.isHost = false;
      this.myId = null;
      this.roomId = null;
      this.gameMode = 'coop';       // 'coop' or 'duel'
      this.selectedMapId = 'grand_plains';
      this.connected = false;
      this.inParty = false;
      this.isReady = false;

      // Host connection storage: Map of peerId -> { conn, id, name, tankId, stats, ready }
      this.connections = new Map();

      // Guest's connection to host
      this.hostConn = null;

      // Party roster: array of { id, name, isHost, tankId, stats, ready }
      this.partyMembers = [];

      this.syncTimer = 0;
      this.worldSyncTimer = 0;
      this.nextGuestSeq = 2;
    }

    get myRoomCode() {
      return this.roomId;
    }

    get selectedMode() {
      return this.gameMode;
    }

    generateRoomCode() {
      const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      return code;
    }

    getMyStats() {
      const s = this.game.getSelectedTankComputedStats();
      return {
        tankId: s.def.id,
        name: s.def.name,
        def: s.def,
        hp: s.hp,
        damage: s.damage,
        fireRate: s.fireRate,
        speed: s.speed,
        secondaryDamage: s.secondaryDamage != null ? s.secondaryDamage : null,
        secondaryFireRate: s.secondaryFireRate != null ? s.secondaryFireRate : null,
        hullStyle: s.def.hullStyle || 'standard',
        fixedHull: !!s.def.fixedHull,
        fixedHullPrimary: !!s.def.fixedHullPrimary,
        hullColor: s.def.hullColor,
        trimColor: s.def.trimColor,
        turretColor: s.def.turretColor,
        weaponType: s.def.weaponType,
        weaponLabel: s.def.weaponLabel,
        useCamo: s.def.useCamo
      };
    }

    getPeerOptions() {
      return {
        debug: 1,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' },
            {
              urls: 'turn:openrelay.metered.ca:80',
              username: 'openrelayproject',
              credential: 'openrelayproject'
            },
            {
              urls: 'turn:openrelay.metered.ca:443',
              username: 'openrelayproject',
              credential: 'openrelayproject'
            },
            {
              urls: 'turn:openrelay.metered.ca:443?transport=tcp',
              username: 'openrelayproject',
              credential: 'openrelayproject'
            }
          ]
        }
      };
    }

    // Host a persistent squad lobby
    hostSquad(mode = 'coop', onCreated, onError, lobbyName = '') {
      this.cleanup();
      const code = this.generateRoomCode();
      const peerId = 'btw-duel-' + code;

      const peerOpts = this.getPeerOptions();
      try {
        this.peer = new Peer(peerId, peerOpts);
      } catch (err) {
        if (onError) onError(err);
        return;
      }

      this.isHost = true;
      this.myId = 'host';
      this.roomId = code;
      this.gameMode = mode;
      this.lobbyName = (lobbyName || '').trim() || `Room ${code}`;
      this.inMatch = false;
      this.isReady = true;
      this.inParty = false;
      this.partyMembers = [];
      this.registerLobby();
      this.startLobbyHeartbeat();

      let hostSettled = false;
      const hostTimer = setTimeout(() => {
        if (hostSettled) return;
        hostSettled = true;
        this.cleanup();
        if (onError) onError(new Error('Timed out reaching matchmaking server. Check your mobile internet connection.'));
      }, 12000);

      this.peer.on('open', () => {
        if (hostSettled) return;
        hostSettled = true;
        clearTimeout(hostTimer);
        this.connected = true;
        this.inParty = true;
        this.partyMembers = [
          {
            id: 'host',
            name: 'Host',
            isHost: true,
            stats: this.getMyStats(),
            ready: true
          }
        ];
        this.registerLobby();
        if (onCreated) onCreated(code);
        this.game.onPartyUpdated();
      });

      this.peer.on('connection', (conn) => {
        this.setupHostGuestConnection(conn);
      });

      this.peer.on('error', (err) => {
        clearTimeout(hostTimer);
        hostSettled = true;
        console.error('Host peer error:', err);
        if (!this.connected) {
          this.inParty = false;
          this.isHost = false;
          this.myId = null;
          this.roomId = null;
          this.isReady = false;
          this.partyMembers = [];
          if (this.game && typeof this.game.onPartyUpdated === 'function') {
            this.game.onPartyUpdated();
          }
        }
        if (onError) onError(err);
      });
    }

    setupHostGuestConnection(conn) {
      const guestPeerId = conn.peer;
      const guestNum = this.nextGuestSeq++;
      const memberId = 'guest_' + guestNum;
      const memberName = 'Player ' + guestNum;

      this.connections.set(guestPeerId, {
        conn,
        id: memberId,
        name: memberName,
        stats: null,
        ready: false
      });

      conn.on('open', () => {
        if (!this.connections.has(guestPeerId)) {
          this.connections.set(guestPeerId, {
            conn,
            id: memberId,
            name: memberName,
            stats: null,
            ready: false
          });
        }
      });

      conn.on('data', (data) => {
        this.handleHostReceivedData(conn, guestPeerId, data);
      });

      conn.on('close', () => {
        const guest = this.connections.get(guestPeerId);
        this.connections.delete(guestPeerId);
        this.partyMembers = this.partyMembers.filter((m) => m.id !== (guest ? guest.id : null));
        this.broadcastToGuests({
          type: 'party_sync',
          members: this.partyMembers
        });
        this.game.onPartyUpdated();
        this.heartbeatLobby();
        if (this.game.state === 'playing') {
          this.game.sim.removeTeammate(guest ? guest.id : null);
        }
      });
    }

    handleHostReceivedData(conn, guestPeerId, data) {
      if (!data) return;
      const guest = this.connections.get(guestPeerId);

      if (data.type === 'join_party') {
          if (guest) {
          guest.stats = data.stats;
          guest.ready = false;
          // Refresh member list
          const existing = this.partyMembers.find((m) => m.id === guest.id);
          const maxAllowed = (this.gameMode === 'duel') ? 2 : 10;
          if (!existing && this.partyMembers.length >= maxAllowed) {
            try { conn.send({ type: 'party_full', maxPlayers: maxAllowed }); } catch (e) {}
            setTimeout(() => { try { conn.close(); } catch (e) {} }, 100);
            return;
          }
          if (!existing) {
            this.partyMembers.push({
              id: guest.id,
              name: guest.name,
              isHost: false,
              stats: data.stats,
              ready: false,
              waiting: !!this.inMatch
            });
          } else {
            existing.stats = data.stats;
            existing.waiting = !!this.inMatch;
          }
          // Welcome guest with current settings & roster
          conn.send({
            type: 'party_welcome',
            myId: guest.id,
            mode: this.gameMode,
            mapId: this.selectedMapId,
            inMatch: !!this.inMatch,
            members: this.partyMembers
          });
          // Broadcast updated roster to all other guests
          this.broadcastToGuests({
            type: 'party_sync',
            inMatch: !!this.inMatch,
            members: this.partyMembers
          });
          this.game.onPartyUpdated();
          this.heartbeatLobby();
        }
      } else if (data.type === 'party_update') {
        if (guest) {
          guest.stats = data.stats;
          guest.ready = !!data.ready;
          const member = this.partyMembers.find((m) => m.id === guest.id);
          if (member) {
            member.stats = data.stats;
            member.ready = !!data.ready;
          }
          this.broadcastToGuests({
            type: 'party_sync',
            members: this.partyMembers
          });
          this.game.onPartyUpdated();
        }
      } else if (data.type === 'tank_sync') {
        // Relay guest tank movement to simulation and other guests
        const sim = this.game.sim;
        if (sim) {
          sim.updateRemotePlayerState(data);
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'fire') {
        const sim = this.game.sim;
        if (sim) {
          sim.fireRemotePlayerWeapon(data);
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'detonate') {
        const sim = this.game.sim;
        if (sim && typeof sim.detonateBulletById === 'function') {
          sim.detonateBulletById(data.id, data.x, data.z);
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'bulldozer_toggle') {
        const sim = this.game.sim;
        const senderId = data.id || (guest ? guest.id : null);
        if (sim && sim.remotePlayers && senderId) {
          const rp = sim.remotePlayers.get(senderId);
          if (rp) rp.bladeRaised = !!data.bladeRaised;
        }
        this.broadcastToGuests({ type: 'bulldozer_toggle', id: senderId, bladeRaised: !!data.bladeRaised }, guestPeerId);
      } else if (data.type === 'siege_toggle') {
        const sim = this.game.sim;
        const senderId = data.id || (guest ? guest.id : null);
        if (sim && sim.remotePlayers && senderId) {
          const rp = sim.remotePlayers.get(senderId);
          if (rp) {
            rp.isSieged = !!data.isSieged;
            if (data.siegeProgress !== undefined) rp.siegeProgress = data.siegeProgress;
            if (typeof window !== 'undefined' && window.BTW && window.BTW.Audio && typeof window.BTW.Audio.hydraulicToggle === 'function') {
              window.BTW.Audio.hydraulicToggle(rp.isSieged);
            }
            if (typeof sim.addTextPopup === 'function') {
              sim.addTextPopup(rp.x, rp.z - 0.5, rp.isSieged ? 'SIEGED - LOCKED' : 'UNSIEGED - MOBILE', rp.isSieged ? '#f59e0b' : '#38bdf8');
            }
          }
        }
        this.broadcastToGuests({ type: 'siege_toggle', id: senderId, isSieged: !!data.isSieged, siegeProgress: data.siegeProgress !== undefined ? data.siegeProgress : (data.isSieged ? 1.0 : 0) }, guestPeerId);
      } else if (data.type === 'player_hit') {
        const sim = this.game.sim;
        if (sim && sim.player && (data.targetId === 'host' || data.targetId === this.myId)) {
          sim.damageTank(sim.player, data.damage);
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'mine') {
        const sim = this.game.sim;
        if (sim) {
          sim.placeRemoteMine(data);
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'unit_fire') {
        const sim = this.game.sim;
        if (sim && typeof sim.handleRemoteUnitFire === 'function') {
          sim.handleRemoteUnitFire(data);
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'enemy_hit') {
        const sim = this.game.sim;
        if (sim) {
          if (data.enemyId === 'enemy_core' && sim.enemyCore) {
            sim.enemyCore.hp = Math.max(0, sim.enemyCore.hp - data.damage);
            sim.addTextPopup(sim.enemyCore.x, sim.enemyCore.z, `-${Math.round(data.damage)}`, '#ff4444');
          } else if (data.enemyId === 'allied_core' && sim.alliedCore) {
            sim.alliedCore.hp = Math.max(0, sim.alliedCore.hp - data.damage);
            sim.addTextPopup(sim.alliedCore.x, sim.alliedCore.z, `-${Math.round(data.damage)}`, '#33ccff');
          } else {
            const target = (sim.enemies && sim.enemies.find((en) => en.id === data.enemyId)) ||
                           (sim.allies && sim.allies.find((al) => al.id === data.enemyId));
            if (target && !target.dead) {
              sim.damageTank(target, data.damage);
            }
          }
        }
      } else if (data.type === 'revive') {
        const sim = this.game.sim;
        if (sim) {
          sim.revivePlayer(data.targetId);
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'pickup_collect') {
        const sim = this.game.sim;
        if (sim && typeof sim.collectPickupFromRemote === 'function') {
          const removed = sim.collectPickupFromRemote(
            data.pickupId,
            data.collectorId || (guest ? guest.id : null)
          );
          if (removed) {
            this.broadcastToGuests({ type: 'pickup_removed', pickupId: data.pickupId }, guestPeerId);
          }
        }
      } else if (data.type === 'tile_destroy') {
        const sim = this.game.sim;
        if (sim && typeof sim.applyTileDestroy === 'function') {
          sim.applyTileDestroy(data.c, data.r, data.oldType);
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'match_end') {
        if (this.game && typeof this.game.handleMatchEnd === 'function') {
          this.game.handleMatchEnd(data);
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'party_return') {
        if (this.game && typeof this.game.handlePartyReturn === 'function') {
          this.game.handlePartyReturn();
        }
        this.broadcastToGuests(data, guestPeerId);
      } else if (data.type === 'fragment_drop') {
        const sim = this.game.sim;
        if (sim && sim.floatingTexts) {
          sim.floatingTexts.push({
            x: data.x, y: 1.5, z: data.z,
            text: `★ SQUAD DROP! +1 ${data.tankName} Fragment!`,
            color: '#ffd700', life: 3.5
          });
        }
        if (this.game && typeof this.game.addTankFragment === 'function') {
          this.game.addTankFragment(data.tankId, 1);
        }
        this.broadcastToGuests(data, guestPeerId);
      }
    }

    // Join a squad lobby
    joinSquad(roomCode, onJoined, onError) {
      this.cleanup();
      const cleanCode = (roomCode || '').trim().toUpperCase();
      const targetPeerId = 'btw-duel-' + cleanCode;

      const peerOpts = this.getPeerOptions();
      try {
        this.peer = new Peer(peerOpts);
      } catch (err) {
        if (onError) onError(err);
        return;
      }

      this.isHost = false;
      this.roomId = cleanCode;
      let settled = false;
      const joinTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.cleanup();
        if (onError) onError(new Error('Timed out connecting to room ' + cleanCode + '. Verify the code and your mobile network connection.'));
      }, 18000);

      this.peer.on('open', () => {
        const conn = this.peer.connect(targetPeerId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(joinTimer);
          this.connected = true;
          this.inParty = true;
          // Send join request with my current tank configuration
          conn.send({
            type: 'join_party',
            stats: this.getMyStats()
          });
          if (onJoined) onJoined(cleanCode);
        });

        conn.on('data', (data) => {
          this.handleGuestReceivedData(data);
        });

        conn.on('close', () => {
          clearTimeout(joinTimer);
          this.connected = false;
          this.inParty = false;
          alert('Disconnected from squad host.');
          if (typeof this.game.selectMainMenuTab === 'function') {
            this.game.selectMainMenuTab('play', false);
          } else {
            this.game.showScreen('menu');
          }
        });

        conn.on('error', (err) => {
          clearTimeout(joinTimer);
          settled = true;
          console.error('Squad conn error:', err);
          if (onError) onError(err);
        });
      });

      this.peer.on('error', (err) => {
        clearTimeout(joinTimer);
        settled = true;
        console.error('Guest peer error:', err);
        if (onError) onError(err);
      });
    }

    handleGuestReceivedData(data) {
      if (!data) return;

      if (data.type === 'party_full') {
        this.cleanup();
        if (typeof alert === 'function') {
          alert(`Lobby is full (${data.maxPlayers || 10}/${data.maxPlayers || 10} players).`);
        }
        return;
      }
      if (data.type === 'party_welcome') {
        this.myId = data.myId;
        this.gameMode = data.mode;
        this.selectedMapId = data.mapId;
        this.inMatch = !!data.inMatch;
        this.partyMembers = data.members || [];
        this.game.onPartyUpdated();
      } else if (data.type === 'party_sync') {
        if (data.inMatch !== undefined) this.inMatch = !!data.inMatch;
        this.partyMembers = data.members || [];
        this.game.onPartyUpdated();
      } else if (data.type === 'party_settings') {
        this.gameMode = data.mode;
        this.selectedMapId = data.mapId;
        this.game.onPartyUpdated();
      } else if (data.type === 'party_launch') {
        this.gameMode = data.mode;
        this.selectedMapId = data.mapId;
        this.partyMembers = data.members;
        this.game.launchBattleFromParty(data);
      } else if (data.type === 'coop_world_sync') {
        // Guest updates world from authoritative Host
        const sim = this.game.sim;
        if (sim) {
          sim.wave = data.wave;
          if (typeof data.kills === 'number') {
            sim.kills = data.kills;
          }
          sim.syncEnemiesFromHost(data.enemies);
          sim.syncPickupsFromHost(data.pickups);
          if (data.isTerritory && sim.isTerritory) {
            if (typeof data.alliedCoreHp === 'number' && sim.alliedCore) {
              sim.alliedCore.hp = data.alliedCoreHp;
            }
            if (typeof data.enemyCoreHp === 'number' && sim.enemyCore) {
              sim.enemyCore.hp = data.enemyCoreHp;
            }
            if (typeof data.territoryWaveTimer === 'number') {
              sim.territoryWaveTimer = data.territoryWaveTimer;
            }
            if (Array.isArray(data.strongpoints) && sim.strongpoints) {
              for (const rsp of data.strongpoints) {
                const lsp = sim.strongpoints.find((s) => s.id === rsp.id || s.id === rsp.id.replace('sp_', '') || ('sp_' + s.id) === rsp.id);
                if (lsp) {
                  const prevOwner = lsp.owner;
                  lsp.owner = rsp.owner;
                  lsp.progress = rsp.progress;
                  lsp.capturePct = rsp.progress;
                  if (prevOwner !== rsp.owner && typeof sim.syncFortressDefenses === 'function') {
                    sim.syncFortressDefenses(lsp, rsp.owner);
                  }
                }
              }
            }
            if (Array.isArray(data.allies) && typeof sim.syncAlliesFromHost === 'function') {
              sim.syncAlliesFromHost(data.allies);
            }
          }
          if (Array.isArray(data.destroyedTiles)) {
            for (const dt of data.destroyedTiles) {
              if (Array.isArray(dt) && dt.length >= 2) {
                const tc = dt[0];
                const tr = dt[1];
                const tile = sim.getTile(tc, tr);
                if (tile && tile.type !== 'empty') {
                  sim.applyTileDestroy(tc, tr, tile.type);
                }
              }
            }
          }
        }
      } else if (data.type === 'tank_sync') {
        if (data.id !== this.myId) {
          const sim = this.game.sim;
          if (sim) {
            sim.updateRemotePlayerState(data);
          }
        }
      } else if (data.type === 'fire') {
        if (data.id !== this.myId) {
          const sim = this.game.sim;
          if (sim) {
            sim.fireRemotePlayerWeapon(data);
          }
        }
      } else if (data.type === 'detonate') {
        if (data.shooterId !== this.myId) {
          const sim = this.game.sim;
          if (sim && typeof sim.detonateBulletById === 'function') {
            sim.detonateBulletById(data.id, data.x, data.z);
          }
        }
      } else if (data.type === 'bulldozer_toggle') {
        if (data.id !== this.myId) {
          const sim = this.game.sim;
          if (sim && sim.remotePlayers && data.id) {
            const rp = sim.remotePlayers.get(data.id);
            if (rp) rp.bladeRaised = !!data.bladeRaised;
          }
        }
      } else if (data.type === 'siege_toggle') {
        if (data.id !== this.myId) {
          const sim = this.game.sim;
          if (sim && sim.remotePlayers && data.id) {
            const rp = sim.remotePlayers.get(data.id);
            if (rp) {
              rp.isSieged = !!data.isSieged;
              if (data.siegeProgress !== undefined) rp.siegeProgress = data.siegeProgress;
              if (typeof window !== 'undefined' && window.BTW && window.BTW.Audio && typeof window.BTW.Audio.hydraulicToggle === 'function') {
                window.BTW.Audio.hydraulicToggle(rp.isSieged);
              }
              if (typeof sim.addTextPopup === 'function') {
                sim.addTextPopup(rp.x, rp.z - 0.5, rp.isSieged ? 'SIEGED - LOCKED' : 'UNSIEGED - MOBILE', rp.isSieged ? '#f59e0b' : '#38bdf8');
              }
            }
          }
        }
      } else if (data.type === 'player_hit') {
        const sim = this.game.sim;
        if (sim && sim.player && data.targetId === this.myId) {
          sim.damageTank(sim.player, data.damage);
        }
      } else if (data.type === 'enemy_fire') {
        const sim = this.game.sim;
        if (sim) {
          const e = sim.enemies.find((en) => en.id === data.enemyId);
          if (e && !e.dead) {
            e.turretAngle = data.turretAngle;
            sim.fireTankWeapon(e, data.targetX, data.targetZ);
          }
        }
      } else if (data.type === 'unit_fire') {
        const sim = this.game.sim;
        if (sim && typeof sim.handleRemoteUnitFire === 'function') {
          sim.handleRemoteUnitFire(data);
        }
      } else if (data.type === 'mine') {
        const sim = this.game.sim;
        if (sim) {
          sim.placeRemoteMine(data);
        }
      } else if (data.type === 'revive') {
        const sim = this.game.sim;
        if (sim) {
          sim.revivePlayer(data.targetId);
        }
      } else if (data.type === 'pickup_removed') {
        const sim = this.game.sim;
        if (sim && data.pickupId != null) {
          if (sim.collectedPickupIds) {
            sim.collectedPickupIds.add(data.pickupId);
          }
          const removedPk = sim.pickups.find((pk) => pk.id === data.pickupId);
          sim.pickups = sim.pickups.filter((pk) => pk.id !== data.pickupId);
          if (removedPk && removedPk.type === 'key') {
            sim.keysRemaining = Math.max(0, sim.keysRemaining - 1);
            if (sim.keysRemaining === 0 && typeof sim.openAllGates === 'function') {
              sim.openAllGates();
            }
          }
        }
      } else if (data.type === 'tile_destroy') {
        const sim = this.game.sim;
        if (sim && typeof sim.applyTileDestroy === 'function') {
          sim.applyTileDestroy(data.c, data.r, data.oldType);
        }
      } else if (data.type === 'match_end') {
        if (this.game && typeof this.game.handleMatchEnd === 'function') {
          this.game.handleMatchEnd(data);
        }
      } else if (data.type === 'party_return') {
        if (this.game && typeof this.game.handlePartyReturn === 'function') {
          this.game.handlePartyReturn();
        }
      } else if (data.type === 'fragment_drop') {
        const sim = this.game.sim;
        if (sim && sim.floatingTexts) {
          sim.floatingTexts.push({
            x: data.x, y: 1.5, z: data.z,
            text: `★ SQUAD DROP! +1 ${data.tankName} Fragment!`,
            color: '#ffd700', life: 3.5
          });
        }
        if (this.game && typeof this.game.addTankFragment === 'function') {
          this.game.addTankFragment(data.tankId, 1);
        }
      }
    }

    // Broadcast message to all connected guests (or except one)
    broadcastToGuests(msg, excludePeerId = null) {
      if (!this.isHost) return;
      for (const [peerId, guest] of this.connections) {
        if (peerId !== excludePeerId && guest.conn && guest.conn.open) {
          try {
            guest.conn.send(msg);
          } catch (e) {}
        }
      }
    }

    // Send packet to host (from guest)
    sendToHost(msg) {
      if (this.hostConn && this.hostConn.open) {
        try {
          this.hostConn.send(msg);
        } catch (e) {}
      }
    }

    // Universal send helper for gameplay events (fire, mine, enemy_fire)
    send(msg) {
      if (!msg) return;
      if (!msg.id && this.myId) {
        msg.id = this.myId;
      }
      if (this.isHost) {
        this.broadcastToGuests(msg);
      } else {
        this.sendToHost(msg);
      }
    }

    // Update my tank or readiness while in Hangar or Lobby
    broadcastMyPartyUpdate() {
      if (!this.inParty) return;
      const myStats = this.getMyStats();

      if (this.isHost) {
        const hostMem = this.partyMembers.find((m) => m.id === 'host');
        if (hostMem) {
          hostMem.stats = myStats;
          hostMem.ready = this.isReady;
        }
        this.broadcastToGuests({
          type: 'party_sync',
          members: this.partyMembers
        });
        this.game.onPartyUpdated();
      } else {
        this.sendToHost({
          type: 'party_update',
          stats: myStats,
          ready: this.isReady
        });
      }
    }

    // Host changes map or mode
    updatePartySettings(mode, mapId) {
      if (!this.isHost) return;
      this.gameMode = mode || this.gameMode;
      this.selectedMapId = mapId || this.selectedMapId;
      this.broadcastToGuests({
        type: 'party_settings',
        mode: this.gameMode,
        mapId: this.selectedMapId
      });
      this.game.onPartyUpdated();
      this.heartbeatLobby();
    }

    // Set player readiness
    setReady(ready) {
      this.isReady = !!ready;
      if (this.isHost) {
        const hostMem = this.partyMembers.find((m) => m.id === 'host');
        if (hostMem) hostMem.ready = this.isReady;
      } else if (this.myId && this.partyMembers) {
        const me = this.partyMembers.find((m) => m.id === this.myId);
        if (me) me.ready = this.isReady;
      }
      this.broadcastMyPartyUpdate();
      if (this.game && typeof this.game.onPartyUpdated === 'function') {
        this.game.onPartyUpdated();
      }
    }

    // Host launches battle
    launchBattle() {
      if (!this.isHost) return;
      this.inMatch = true;
      for (const m of this.partyMembers) {
        m.waiting = false;
      }
      this.heartbeatLobby();
      const launchData = {
        type: 'party_launch',
        mode: this.gameMode,
        mapId: this.selectedMapId,
        members: this.partyMembers
      };
      this.broadcastToGuests(launchData);
      this.game.launchBattleFromParty(launchData);
    }

    endMatchToLobby() {
      if (!this.isHost) return;
      this.inMatch = false;
      for (const m of this.partyMembers) {
        m.waiting = false;
      }
      this.broadcastToGuests({ type: 'party_return' });
      this.broadcastToGuests({
        type: 'party_sync',
        inMatch: false,
        members: this.partyMembers
      });
      this.heartbeatLobby();
    }

    launchParty() {
      this.launchBattle();
    }

    // Called every frame during gameplay
    update(dt) {
      if (!this.inParty || this.game.state !== 'playing') return;

      const sim = this.game.sim;
      if (!sim) return;

      const p = sim.player;
      if (p) {
        this.syncTimer -= dt;
        if (this.syncTimer <= 0) {
          this.syncTimer = 0.033; // 30Hz high-frequency tank sync
          const myPacket = {
            type: 'tank_sync',
            id: this.myId,
            x: +p.x.toFixed(3),
            z: +p.z.toFixed(3),
            bodyAngle: +p.bodyAngle.toFixed(3),
            turretAngle: +p.turretAngle.toFixed(3),
            trackScroll: +p.trackScroll.toFixed(3),
            recoil: +p.recoil.toFixed(3),
            shieldTimer: +(p.shieldTimer || 0).toFixed(2),
            hp: Math.max(0, +Number(p.hp).toFixed(2)),
            maxHp: p.maxHp,
            dead: !!p.dead,
            downed: !!p.downed,
            bladeRaised: !!p.bladeRaised,
            isSieged: !!(p.isSieged || (p.siegeProgress || 0) > 0),
            siegeProgress: +(p.siegeProgress || 0).toFixed(3)
          };

          if (this.isHost) {
            this.broadcastToGuests(myPacket);
          } else {
            this.sendToHost(myPacket);
          }
        }
      }

      // Smooth visual interpolation for all remote players
      if (sim.remotePlayers) {
        for (const rp of sim.remotePlayers.values()) {
          if (!rp.dead && rp.targetX !== undefined) {
            if (rp.isSieged) {
              rp.x = rp.targetX;
              rp.z = rp.targetZ;
            } else {
              const d = Math.hypot(rp.targetX - rp.x, rp.targetZ - rp.z);
              if (d > 1.8) {
                rp.x = rp.targetX;
                rp.z = rp.targetZ;
              } else {
                rp.x += (rp.targetX - rp.x) * 18.0 * dt;
                rp.z += (rp.targetZ - rp.z) * 18.0 * dt;
              }
            }
            if (rp.targetBodyAngle !== undefined) {
              const diffB = ((rp.targetBodyAngle - rp.bodyAngle) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
              rp.bodyAngle += diffB * 16.0 * dt;
            }
            if (rp.targetTurretAngle !== undefined) {
              const diffT = ((rp.targetTurretAngle - rp.turretAngle) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
              rp.turretAngle += diffT * 18.0 * dt;
            }
          }
        }
      }

      // Authoritative Host world sync (25Hz)
      if (this.isHost && (this.gameMode === 'coop' || this.gameMode === 'coop_fog' || this.gameMode === 'coop_campaign' || this.gameMode === 'coop_territory')) {
        this.worldSyncTimer -= dt;
        if (this.worldSyncTimer <= 0) {
          this.worldSyncTimer = 0.040; // 25Hz smooth authoritative update
          const enemyPackets = sim.enemies.map((e) => ({
            id: e.id,
            type: e.code || e.type,
            isDefense: !!e.isDefense,
            defenseType: e.defenseType || null,
            outpostId: e.outpostId || null,
            role: e.role || null,
            weaponType: (e.def && e.def.weaponType) || e.weaponType || null,
            batteryName: e.batteryName || null,
            sector: e.sector || null,
            scale: e.scale,
            radius: e.radius,
            x: +e.x.toFixed(2),
            z: +e.z.toFixed(2),
            bodyAngle: +e.bodyAngle.toFixed(2),
            turretAngle: +e.turretAngle.toFixed(2),
            hp: Math.max(0, +Number(e.hp).toFixed(2)),
            maxHp: e.maxHp,
            recoil: +e.recoil.toFixed(2),
            flash: +e.flash.toFixed(2),
            bladeRaised: !!e.bladeRaised,
            isSieged: !!(e.isSieged || (e.siegeProgress || 0) > 0),
            siegeProgress: +(e.siegeProgress || 0).toFixed(2),
            dead: e.dead
          }));
          const pickupPackets = sim.pickups.map((pk) => {
            const pkt = {
              id: pk.id,
              type: pk.type,
              x: +pk.x.toFixed(2),
              z: +pk.z.toFixed(2)
            };
            if (pk.value !== undefined) {
              pkt.value = pk.value;
            }
            return pkt;
          });
          const syncPacket = {
            type: 'coop_world_sync',
            wave: sim.wave,
            kills: sim.kills,
            enemies: enemyPackets,
            pickups: pickupPackets,
            destroyedTiles: sim.destroyedTilesList || []
          };
          if (sim.isTerritory) {
            syncPacket.isTerritory = true;
            syncPacket.alliedCoreHp = sim.alliedCore ? sim.alliedCore.hp : 0;
            syncPacket.enemyCoreHp = sim.enemyCore ? sim.enemyCore.hp : 0;
            syncPacket.territoryWaveTimer = sim.territoryWaveTimer;
            if (sim.strongpoints) {
              syncPacket.strongpoints = sim.strongpoints.map((sp) => ({
                id: sp.id,
                owner: sp.owner,
                progress: +sp.progress.toFixed(2)
              }));
            }
            if (sim.allies) {
              syncPacket.allies = sim.allies.map((a) => ({
                id: a.id,
                code: a.code,
                team: a.team,
                isDefense: !!a.isDefense,
                defenseType: a.defenseType || null,
                outpostId: a.outpostId || null,
                role: a.role || null,
                weaponType: (a.def && a.def.weaponType) || a.weaponType || null,
                batteryName: a.batteryName || null,
                sector: a.sector || null,
                scale: a.scale,
                radius: a.radius,
                x: +a.x.toFixed(2),
                z: +a.z.toFixed(2),
                bodyAngle: +a.bodyAngle.toFixed(3),
                turretAngle: +a.turretAngle.toFixed(3),
                hp: +a.hp.toFixed(1),
                maxHp: a.maxHp,
                dead: !!a.dead,
                speedBoostTimer: +(a.speedBoostTimer || 0).toFixed(2),
                netStuckTimer: +(a.netStuckTimer || 0).toFixed(2)
              }));
            }
          }
          this.broadcastToGuests(syncPacket);
        }
      }
    }

    getLobbyApiBase() {
      if (this._disableHttpLobbyApi) return '';
      if (typeof window !== 'undefined') {
        if (window.BTW_LOBBY_SERVER) return String(window.BTW_LOBBY_SERVER).replace(/\/+$/, '');
        const isNativeCapacitor = !!(window.Capacitor && (typeof window.Capacitor.isNativePlatform !== 'function' || window.Capacitor.isNativePlatform()));
        if (isNativeCapacitor) return '';
        if (window.location && /^https?:$/i.test(window.location.protocol)) {
          const host = String(window.location.hostname || '').toLowerCase();
          if (host.endsWith('.github.io') || host.endsWith('.itch.io') || host.endsWith('.itch.zone')) return '';
          return window.location.origin;
        }
      }
      return '';
    }

    getHostTankLabel() {
      const st = this.getMyStats();
      return (st && st.tankName) || (this.game && this.game.saveData && this.game.saveData.selectedTank) || 'Tank';
    }

    buildLobbyPayload() {
      return {
        code: this.roomId,
        lobbyName: this.lobbyName || `Room ${this.roomId}`,
        mode: this.gameMode || 'coop',
        mapId: this.selectedMapId || 'arena_classic',
        hostTank: this.getHostTankLabel(),
        playerCount: Math.max(1, (this.partyMembers && this.partyMembers.length) || 1),
        maxPlayers: (this.gameMode === 'duel') ? 2 : 10,
        inMatch: !!this.inMatch
      };
    }

    getLocalLobbyStore() {
      try {
        const raw = localStorage.getItem('btw_local_lobbies');
        const parsed = raw ? JSON.parse(raw) : [];
        const now = Date.now();
        return Array.isArray(parsed) ? parsed.filter(l => l && (now - (l.updatedAt || 0)) <= 25000) : [];
      } catch (e) {
        return [];
      }
    }

    upsertLocalLobby(entry) {
      if (!entry || !entry.code) return;
      try {
        const list = this.getLocalLobbyStore().filter(l => l.code !== entry.code);
        list.unshift({ ...entry, updatedAt: Date.now() });
        localStorage.setItem('btw_local_lobbies', JSON.stringify(list));
      } catch (e) {}
    }

    removeLocalLobby(code) {
      if (!code) return;
      try {
        const list = this.getLocalLobbyStore().filter(l => l.code !== code);
        localStorage.setItem('btw_local_lobbies', JSON.stringify(list));
      } catch (e) {}
    }

    registerLobby() {
      if (!this.isHost || !this.roomId) return;
      const payload = this.buildLobbyPayload();
      this.upsertLocalLobby(payload);
      this.syncLobbyToPeerDir('lobby_register', payload);
      const base = this.getLobbyApiBase();
      if (base && typeof fetch === 'function') {
        fetch(`${base}/api/lobbies/host`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }).catch(() => {});
      }
      if (!this._unloadHooked && typeof window !== 'undefined') {
        this._unloadHooked = true;
        window.addEventListener('beforeunload', () => {
          if (this.isHost && this.roomId) {
            this.removeLocalLobby(this.roomId);
            const apiBase = this.getLobbyApiBase();
            if (apiBase && navigator.sendBeacon) {
              try {
                navigator.sendBeacon(
                  `${apiBase}/api/lobbies/leave`,
                  new Blob([JSON.stringify({ code: this.roomId })], { type: 'application/json' })
                );
              } catch (e) {}
            }
          }
        });
      }
    }

    heartbeatLobby() {
      if (!this.isHost || !this.roomId) return;
      const payload = this.buildLobbyPayload();
      this.upsertLocalLobby(payload);
      this.syncLobbyToPeerDir('lobby_heartbeat', payload);
      const base = this.getLobbyApiBase();
      if (base && typeof fetch === 'function') {
        fetch(`${base}/api/lobbies/heartbeat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }).then((res) => {
          if (res && res.status === 404) this.registerLobby();
        }).catch(() => {});
      }
    }

    startLobbyHeartbeat() {
      if (this._lobbyHeartbeatTimer) clearInterval(this._lobbyHeartbeatTimer);
      this._lobbyHeartbeatTimer = setInterval(() => this.heartbeatLobby(), 5000);
    }

    unregisterLobby(codeToRemove) {
      if (this._lobbyHeartbeatTimer) {
        clearInterval(this._lobbyHeartbeatTimer);
        this._lobbyHeartbeatTimer = null;
      }
      const code = codeToRemove || this.roomId;
      if (!code) return;
      this.removeLocalLobby(code);
      this.syncLobbyToPeerDir('lobby_leave', code);
      const base = this.getLobbyApiBase();
      if (base && typeof fetch === 'function') {
        fetch(`${base}/api/lobbies/leave`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code })
        }).catch(() => {});
      }
    }

    lobbyLog(msg, detail) {
      const ts = new Date().toISOString().slice(11, 23);
      const entry = detail !== undefined ? `[Lobby ${ts}] ${msg}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : `[Lobby ${ts}] ${msg}`;
      if (typeof window !== 'undefined') {
        if (!Array.isArray(window.BTW_LOBBY_LOGS)) window.BTW_LOBBY_LOGS = [];
        window.BTW_LOBBY_LOGS.push(entry);
        if (window.BTW_LOBBY_LOGS.length > 80) window.BTW_LOBBY_LOGS.shift();
      }
      console.log(entry);
    }

    becomeDirectoryHub() {
      if (this.isDirectoryHub || this._becomingDirHub || this._dirHubPeer) return;
      if (typeof Peer === 'undefined') return;
      this._becomingDirHub = true;
      this._dirLobbies = this._dirLobbies || new Map();
      this.lobbyLog('Attempting to become directory hub');
      let hubPeer = null;
      try {
        hubPeer = new Peer('btw-lobby-directory-v1', this.getPeerOptions());
      } catch (e) {
        this._becomingDirHub = false;
        this.lobbyLog('Directory hub init error', e && e.message);
        return;
      }
      hubPeer.on('open', () => {
        this._becomingDirHub = false;
        this.isDirectoryHub = true;
        this._dirHubPeer = hubPeer;
        this.lobbyLog('Became directory hub (btw-lobby-directory-v1)');
        if (this.isHost && this.roomId) {
          const p = this.buildLobbyPayload();
          this._dirLobbies.set(p.code, { ...p, updatedAt: Date.now() });
        }
      });
      hubPeer.on('connection', (conn) => {
        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          const now = Date.now();
          for (const [k, v] of this._dirLobbies.entries()) {
            if (!v || (now - (v.updatedAt || 0)) > 25000) this._dirLobbies.delete(k);
          }
          if ((msg.type === 'lobby_register' || msg.type === 'lobby_heartbeat') && msg.lobby && msg.lobby.code) {
            this._dirLobbies.set(msg.lobby.code, { ...msg.lobby, updatedAt: now });
            this.lobbyLog(`Hub stored lobby ${msg.lobby.code}`, { count: this._dirLobbies.size });
          } else if (msg.type === 'lobby_leave' && msg.code) {
            this._dirLobbies.delete(msg.code);
            this.lobbyLog(`Hub removed lobby ${msg.code}`);
          } else if (msg.type === 'lobby_list') {
            try {
              const list = Array.from(this._dirLobbies.values());
              conn.send({ type: 'lobby_list_res', lobbies: list });
              this.lobbyLog('Hub served lobby_list', { count: list.length });
            } catch (e) {
              this.lobbyLog('Hub send lobby_list_res failed', e && e.message);
            }
          }
        });
      });
      hubPeer.on('error', (err) => {
        this._becomingDirHub = false;
        this.isDirectoryHub = false;
        if (this._dirHubPeer === hubPeer) this._dirHubPeer = null;
        this.lobbyLog('Directory hub error', err ? `${err.type || ''} ${err.message || err}` : 'unknown');
        try { hubPeer.destroy(); } catch (e) {}
      });
    }

    syncLobbyToPeerDir(action, payloadOrCode) {
      if (this.isDirectoryHub && this._dirLobbies) {
        const now = Date.now();
        if ((action === 'lobby_register' || action === 'lobby_heartbeat') && payloadOrCode && payloadOrCode.code) {
          this._dirLobbies.set(payloadOrCode.code, { ...payloadOrCode, updatedAt: now });
        } else if (action === 'lobby_leave' && payloadOrCode) {
          this._dirLobbies.delete(payloadOrCode);
        }
        return;
      }
      if (!this.isHost || !this.roomId) return;
      const msg = (action === 'lobby_leave')
        ? { type: 'lobby_leave', code: payloadOrCode }
        : { type: action, lobby: payloadOrCode };
      if (this._dirConn && this._dirConn.open) {
        try { this._dirConn.send(msg); return; } catch (e) { this._dirConn = null; }
      }
      if (action === 'lobby_leave') return;
      if (this._dirConnecting || typeof Peer === 'undefined') return;
      this._dirConnecting = true;
      this.lobbyLog('Host connecting to directory hub', action);
      try {
        if (this._dirClientPeer) {
          try { this._dirClientPeer.destroy(); } catch (e) {}
          this._dirClientPeer = null;
        }
        const cp = new Peer(this.getPeerOptions());
        this._dirClientPeer = cp;
        let done = false;
        const failToHub = (err) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          this._dirConnecting = false;
          this.lobbyLog('Host dir connect failed -> promoting self', err ? `${err.type || ''} ${err.message || ''}` : 'timeout');
          if (this._dirClientPeer === cp) {
            try { cp.destroy(); } catch (e) {}
            this._dirClientPeer = null;
          }
          if (this.isHost && this.roomId) this.becomeDirectoryHub();
        };
        const timer = setTimeout(() => failToHub('timeout'), 5000);
        cp.on('open', () => {
          if (done) return;
          const dc = cp.connect('btw-lobby-directory-v1', { reliable: true });
          dc.on('open', () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            this._dirConnecting = false;
            this._dirConn = dc;
            this.lobbyLog('Host connected to directory hub & sent', action);
            try { dc.send(msg); } catch (e) {}
          });
          dc.on('close', () => {
            if (this._dirConn === dc) this._dirConn = null;
          });
          dc.on('error', failToHub);
        });
        cp.on('error', failToHub);
      } catch (e) {
        this._dirConnecting = false;
        this.lobbyLog('syncLobbyToPeerDir exception', e && e.message);
      }
    }

    fetchPeerDirLobbies(timeoutMs = 6000) {
      if (this.isDirectoryHub && this._dirLobbies) {
        const now = Date.now();
        for (const [k, v] of this._dirLobbies.entries()) {
          if (!v || (now - (v.updatedAt || 0)) > 25000) this._dirLobbies.delete(k);
        }
        return Promise.resolve(Array.from(this._dirLobbies.values()));
      }
      if (typeof Peer === 'undefined') return Promise.resolve([]);
      return new Promise((resolve) => {
        let settled = false;
        const finish = (list, reason = 'ok') => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (reason !== 'ok') this.lobbyLog('fetchPeerDirLobbies ended', reason);
          else this.lobbyLog('fetchPeerDirLobbies received', { count: Array.isArray(list) ? list.length : 0 });
          resolve(Array.isArray(list) ? list : []);
        };
        const timer = setTimeout(() => {
          if (this._dirQueryConn) {
            try { this._dirQueryConn.close(); } catch (e) {}
            this._dirQueryConn = null;
          }
          finish([], 'timeout');
        }, timeoutMs);

        const requestFromConn = (dc) => {
          const onData = (msg) => {
            if (msg && msg.type === 'lobby_list_res') {
              dc.off('data', onData);
              finish(msg.lobbies || [], 'ok');
            }
          };
          dc.on('data', onData);
          try {
            dc.send({ type: 'lobby_list' });
          } catch (e) {
            dc.off('data', onData);
            finish([], 'send_failed');
          }
        };

        if (this._dirQueryConn && this._dirQueryConn.open) {
          requestFromConn(this._dirQueryConn);
          return;
        }

        const connectFromPeer = (qp) => {
          try {
            const dc = qp.connect('btw-lobby-directory-v1', { reliable: true });
            dc.on('open', () => {
              this._dirQueryConn = dc;
              requestFromConn(dc);
            });
            dc.on('close', () => {
              if (this._dirQueryConn === dc) this._dirQueryConn = null;
            });
            dc.on('error', (err) => {
              if (this._dirQueryConn === dc) this._dirQueryConn = null;
              finish([], err ? `conn_err:${err.type || err.message}` : 'conn_err');
            });
          } catch (e) {
            finish([], `connect_ex:${e && e.message}`);
          }
        };

        if (this._dirQueryPeer && this._dirQueryPeer.open && !this._dirQueryPeer.disconnected && !this._dirQueryPeer.destroyed) {
          connectFromPeer(this._dirQueryPeer);
        } else {
          try {
            if (this._dirQueryPeer) {
              try { this._dirQueryPeer.destroy(); } catch (e) {}
            }
            const qp = new Peer(this.getPeerOptions());
            this._dirQueryPeer = qp;
            qp.on('open', () => connectFromPeer(qp));
            qp.on('error', (err) => {
              const errStr = err ? `${err.type || ''} ${err.message || ''}` : 'peer_err';
              if (err && err.type === 'peer-unavailable') {
                this._dirQueryConn = null;
              }
              finish([], `peer_err:${errStr}`);
            });
          } catch (e) {
            finish([], `peer_init_ex:${e && e.message}`);
          }
        }
      });
    }

    async fetchLobbies(mode = 'coop') {
      const filterMode = String(mode || 'all').toLowerCase();
      const filterList = (items) => {
        if (!filterMode || filterMode === 'all') return items;
        return items.filter((l) => {
          const m = String((l && l.mode) || '').toLowerCase();
          if (filterMode === 'coop') return m.startsWith('coop');
          return m === filterMode;
        });
      };

      const base = this.getLobbyApiBase();
      let serverLobbies = [];
      if (base && typeof fetch === 'function') {
        try {
          const res = await fetch(`${base}/api/lobbies?mode=${encodeURIComponent(mode || 'all')}`, { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            if (data && Array.isArray(data.lobbies)) serverLobbies = data.lobbies;
          } else {
            if (res.status === 404 || res.status === 405) this._disableHttpLobbyApi = true;
            this.lobbyLog('HTTP /api/lobbies status', res.status);
          }
        } catch (e) {
          this.lobbyLog('HTTP /api/lobbies failed', e && e.message);
        }
      }
      const peerDirLobbies = filterList(await this.fetchPeerDirLobbies());
      const localLobbies = filterList(this.getLocalLobbyStore());
      const merged = new Map();
      for (const l of localLobbies) {
        if (l && l.code) merged.set(l.code, l);
      }
      for (const l of peerDirLobbies) {
        if (l && l.code) merged.set(l.code, l);
      }
      for (const l of serverLobbies) {
        if (l && l.code) merged.set(l.code, l);
      }
      const result = Array.from(merged.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      this.lobbyLog('fetchLobbies summary', {
        mode: filterMode,
        local: localLobbies.length,
        peerDir: peerDirLobbies.length,
        server: serverLobbies.length,
        total: result.length
      });
      return result;
    }

    cleanup() {
      if (this.isHost && this.roomId) {
        this.unregisterLobby(this.roomId);
      } else if (this._lobbyHeartbeatTimer) {
        clearInterval(this._lobbyHeartbeatTimer);
        this._lobbyHeartbeatTimer = null;
      }
      if (this._dirConn) {
        try { this._dirConn.close(); } catch (e) {}
        this._dirConn = null;
      }
      if (this._dirClientPeer) {
        try { this._dirClientPeer.destroy(); } catch (e) {}
        this._dirClientPeer = null;
      }
      if (this._dirQueryConn) {
        try { this._dirQueryConn.close(); } catch (e) {}
        this._dirQueryConn = null;
      }
      if (this._dirQueryPeer) {
        try { this._dirQueryPeer.destroy(); } catch (e) {}
        this._dirQueryPeer = null;
      }
      if (this._dirHubPeer) {
        try { this._dirHubPeer.destroy(); } catch (e) {}
        this._dirHubPeer = null;
      }
      this.isDirectoryHub = false;
      this._becomingDirHub = false;
      this._dirConnecting = false;
      this.inMatch = false;
      this.connected = false;
      this.inParty = false;
      this.isReady = false;
      if (this.hostConn) {
        try { this.hostConn.close(); } catch (e) {}
        this.hostConn = null;
      }
      for (const guest of this.connections.values()) {
        if (guest.conn) {
          try { guest.conn.close(); } catch (e) {}
        }
      }
      this.connections.clear();
      if (this.peer) {
        try { this.peer.destroy(); } catch (e) {}
        this.peer = null;
      }
      this.partyMembers = [];
      this.myId = null;
      this.roomId = null;
      this.nextGuestSeq = 2;
    }
  }

  window.BTW.NetplayManager = NetplayManager;
})();