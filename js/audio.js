// Block Tank Wars - Procedural Retro-Voxel Web Audio Engine
window.BTW = window.BTW || {};

(function () {
  let ctx = null;
  let masterOut = null;
  let muted = false;
  let musicPlaying = false;
  let musicTimer = null;
  let musicStep = 0;
  const lastSfxTime = {};

  function canPlay(key, minMs) {
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (lastSfxTime[key] !== undefined && now - lastSfxTime[key] < minMs) {
      return false;
    }
    lastSfxTime[key] = now;
    return true;
  }

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        try {
          ctx = new AudioContextClass();
          const masterGain = ctx.createGain();
          masterGain.gain.value = 0.88;
          if (typeof ctx.createDynamicsCompressor === 'function') {
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -12;
            comp.knee.value = 12;
            comp.ratio.value = 8;
            comp.attack.value = 0.003;
            comp.release.value = 0.12;
            masterGain.connect(comp);
            comp.connect(ctx.destination);
          } else {
            masterGain.connect(ctx.destination);
          }
          masterOut = masterGain;
        } catch (e) {
          ctx = null;
          masterOut = null;
          return null;
        }
      }
    }
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch (e) {}
    }
    return ctx;
  }

  function createNoiseBuffer(ac, duration) {
    const sampleRate = ac.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = ac.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function playTone(type, freqStart, freqEnd, duration, gainVal, filterFreq) {
    const ac = ensureCtx();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    if (filterFreq) {
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(masterOut || ac.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playNoise(duration, gainVal, bandpassFreq, qVal) {
    const ac = ensureCtx();
    if (!ac) return;
    const now = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = createNoiseBuffer(ac, duration);

    const filter = ac.createBiquadFilter();
    filter.type = bandpassFreq > 800 ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(bandpassFreq || 600, now);
    if (qVal) filter.Q.value = qVal;

    const gain = ac.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterOut || ac.destination);
    src.start(now);
    src.stop(now + duration);
  }

  const Audio = {
    init() {
      ensureCtx();
    },

    isMuted() {
      return muted;
    },

    toggleMute() {
      muted = !muted;
      if (muted) {
        this.stopMusic();
      }
      return muted;
    },

    uiClick() {
      playTone('square', 520, 740, 0.055, 0.08);
    },

    upgrade() {
      playTone('square', 440, 660, 0.09, 0.1);
      setTimeout(() => playTone('square', 660, 990, 0.14, 0.11), 75);
    },

    shootCannon() {
      playTone('sawtooth', 190, 42, 0.18, 0.18, 900);
      playNoise(0.14, 0.16, 480);
    },

    shootArtillery() {
      playTone('sawtooth', 135, 28, 0.30, 0.24, 620);
      playTone('triangle', 95, 24, 0.26, 0.20, 400);
      playNoise(0.24, 0.22, 340);
    },

    shootAutocannon() {
      playTone('square', 320, 95, 0.08, 0.11, 1400);
      playNoise(0.06, 0.1, 1100, 1.5);
    },

    shootPlasma() {
      playTone('sawtooth', 680, 180, 0.13, 0.13, 2200);
    },

    shootRocket() {
      if (!canPlay('shootRocket', 45)) return;
      playNoise(0.26, 0.15, 750, 1.2);
      playTone('triangle', 150, 75, 0.22, 0.12);
    },

    shootMG() {
      if (!canPlay('shootMG', 45)) return;
      playTone('square', 420, 150, 0.055, 0.07, 1800);
      playNoise(0.045, 0.06, 1600, 1.2);
    },

    shootHeavyMG() {
      if (!canPlay('shootHeavyMG', 45)) return;
      playTone('sawtooth', 185, 65, 0.075, 0.09, 1100);
      playNoise(0.06, 0.08, 900, 1.1);
    },

    shootScatter() {
      if (!canPlay('shootScatter', 60)) return;
      playTone('sawtooth', 160, 42, 0.20, 0.18, 720);
      playNoise(0.16, 0.17, 620, 0.9);
    },

    shootDetonator() {
      playTone('sawtooth', 115, 34, 0.26, 0.18, 520);
      playTone('triangle', 80, 26, 0.24, 0.15, 340);
      playNoise(0.18, 0.16, 380);
    },

    shootRail() {
      playTone('sawtooth', 1200, 140, 0.24, 0.16);
      playNoise(0.15, 0.14, 1800, 2.0);
    },

    shootLaser() {
      playTone('sine', 1450, 420, 0.14, 0.14);
      playTone('square', 720, 210, 0.12, 0.07);
    },

    ricochet() {
      const f = 1100 + Math.random() * 500;
      playTone('triangle', f, f * 1.45, 0.09, 0.09);
    },

    hitArmor() {
      if (!canPlay('hitArmor', 55)) return;
      playTone('square', 220, 70, 0.08, 0.11);
      playNoise(0.06, 0.09, 900);
    },

    breakBlock() {
      playNoise(0.16, 0.18, 420);
      playTone('triangle', 140, 55, 0.13, 0.12);
    },

    explode(big) {
      if (!canPlay('explode', 40)) return;
      const dur = big ? 0.55 : 0.34;
      const vol = big ? 0.28 : 0.20;
      playNoise(dur, vol, big ? 280 : 380);
      playTone('sawtooth', big ? 95 : 125, 24, dur * 0.9, vol * 0.85, 400);
    },

    coin() {
      playTone('square', 988, 988, 0.06, 0.08);
      setTimeout(() => playTone('square', 1318, 1318, 0.12, 0.09), 55);
    },

    powerup() {
      playTone('triangle', 440, 880, 0.18, 0.13);
      setTimeout(() => playTone('triangle', 660, 1320, 0.2, 0.12), 90);
    },

    minePlace() {
      playTone('sine', 420, 620, 0.09, 0.1);
    },

    hydraulicToggle(raised) {
      if (raised) {
        playTone('sawtooth', 180, 440, 0.14, 0.14, 600);
        playNoise(0.10, 0.12, 1200, 1.4);
      } else {
        playTone('square', 240, 85, 0.16, 0.16, 450);
        playNoise(0.12, 0.16, 380, 1.2);
      }
    },

    ramImpact() {
      if (!canPlay('ramImpact', 75)) return;
      playNoise(0.16, 0.20, 290);
      playTone('sawtooth', 130, 40, 0.14, 0.16, 320);
    },

    netLaunch() {
      playNoise(0.12, 0.18, 950, 1.8);
      playTone('triangle', 480, 180, 0.11, 0.12);
    },

    netSnare() {
      if (!canPlay('netSnare', 60)) return;
      playNoise(0.14, 0.22, 450, 1.5);
      playTone('sawtooth', 360, 90, 0.16, 0.18, 500);
    },

    victory() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((n, idx) => {
        setTimeout(() => playTone('square', n, n, 0.16, 0.11), idx * 110);
      });
    },

    defeat() {
      const notes = [392, 349, 311, 261];
      notes.forEach((n, idx) => {
        setTimeout(() => playTone('sawtooth', n, n * 0.92, 0.22, 0.11, 800), idx * 150);
      });
    },

    startMusic() {
      if (muted || musicPlaying) return;
      musicPlaying = true;
      musicStep = 0;
      const bassLine = [110, 110, 130.8, 146.8, 110, 110, 164.8, 146.8];
      const leadLine = [220, 0, 261.6, 293.7, 329.6, 0, 293.7, 261.6, 220, 0, 329.6, 392.0, 329.6, 293.7, 261.6, 0];

      musicTimer = setInterval(() => {
        if (muted || !musicPlaying) return;
        const ac = ensureCtx();
        if (!ac || ac.state !== 'running') return;
        const b = bassLine[musicStep % bassLine.length];
        playTone('triangle', b, b * 0.98, 0.16, 0.045, 450);
        const l = leadLine[musicStep % leadLine.length];
        if (l > 0 && musicStep % 2 === 0) {
          playTone('square', l, l, 0.11, 0.025, 1100);
        }
        musicStep++;
      }, 210);
    },

    stopMusic() {
      musicPlaying = false;
      if (musicTimer) {
        clearInterval(musicTimer);
        musicTimer = null;
      }
    }
  };

  window.BTW.Audio = Audio;
})();
