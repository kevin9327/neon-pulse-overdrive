(() => {
  'use strict';

  const TRACKS = window.RHYTHM_TRACKS || [];
  const LANE_KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
  const LANE_ALT_KEYS = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'];
  const LANE_COLORS = ['#00F0FF', '#FF2E93', '#FFB800', '#A855F7'];
  const LANE_GLOW = ['rgba(0,240,255,0.55)', 'rgba(255,46,147,0.55)', 'rgba(255,184,0,0.55)', 'rgba(168,85,247,0.55)'];

  const HIT_WINDOWS = {
    PERFECT: 55,
    GREAT: 105,
    GOOD: 155,
    MISS: 185,
  };
  const APPROACH_MS = 1480;
  const STORAGE_KEY = 'neon_pulse_records_v1';

  const DJ_LINES = {
    start: { file: 'assets/audio/dj_01_start.mp3', speaker: 'ELEVEN V4 · DJ', text: 'Rooftop lights up! Hands on D, F, J, K—drop the needle!' },
    combo: { file: 'assets/audio/dj_02_combo.mp3', speaker: 'ELEVEN V4 · DJ', text: "Ten streak! You're locked right inside the pocket!" },
    overdrive: { file: 'assets/audio/dj_03_overdrive.mp3', speaker: 'ELEVEN V4 · DJ', text: 'Overdrive engaged! Quadruple multiplier—turn the skyline gold!' },
    recover: { file: 'assets/audio/dj_04_recover.mp3', speaker: 'ELEVEN V4 · DJ', text: "Right back in the pocket! Don't let the beat slip now!" },
    srank: { file: 'assets/audio/dj_05_srank.mp3', speaker: 'ELEVEN V4 · DJ', text: "Unbelievable! S-Rank legend—you own tonight's rooftop festival!" },
    clear: { file: 'assets/audio/dj_06_clear.mp3', speaker: 'ELEVEN V4 · DJ', text: 'Stage clear! Crisp timing—run it back hotter on Overdrive!' },
    stage1: { file: 'assets/audio/gem_01_stage1.mp3', speaker: 'GEMINI TTS · ANNOUNCER', text: 'Stage 1: Rooftop Sunset Groove · 120 BPM Electric Funk!' },
    stage2: { file: 'assets/audio/gem_02_stage2.mp3', speaker: 'GEMINI TTS · ANNOUNCER', text: 'Stage 2: Skyline Overdrive · 128 BPM Midnight Synthwave!' },
  };

  // DOM refs
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const keyBar = document.getElementById('key-bar');
  const lobby = document.getElementById('lobby');
  const pauseModal = document.getElementById('pause-modal');
  const resultsEl = document.getElementById('results');
  const djBar = document.getElementById('dj-callout-bar');
  const djSpeakerEl = document.getElementById('dj-speaker');
  const djTextEl = document.getElementById('dj-text');

  const bgLobby = document.getElementById('bg-lobby');
  const bgSunset = document.getElementById('bg-sunset');
  const bgMidnight = document.getElementById('bg-midnight');
  const bgOverdrive = document.getElementById('bg-overdrive');

  const hudTrackName = document.getElementById('hud-track-name');
  const hudTrackMeta = document.getElementById('hud-track-meta');
  const hudTime = document.getElementById('hud-time');
  const hudProgress = document.getElementById('hud-progress-fill');
  const hudScore = document.getElementById('hud-score');
  const hudAcc = document.getElementById('hud-acc');
  const hudCombo = document.getElementById('hud-combo');
  const hudAutoBadge = document.getElementById('hud-auto-badge');
  const hudOdBadge = document.getElementById('hud-od-badge');

  const chkAutoplay = document.getElementById('chk-autoplay');
  const chkSfx = document.getElementById('chk-sfx');
  const chkVoice = document.getElementById('chk-voice');
  const offsetSlider = document.getElementById('offset-slider');
  const offsetVal = document.getElementById('offset-val');
  const keySlots = Array.from(document.querySelectorAll('.key-slot'));

  // Mutable state
  const state = {
    mode: 'LOBBY', // LOBBY | PLAYING | PAUSED | RESULTS
    trackIndex: 0,
    difficulty: 'GROOVE',
    autoPlay: false,
    sfxEnabled: true,
    voiceEnabled: true,
    offsetMs: 0,
    audioCtx: null,
    musicEl: null,
    musicSource: null,
    filterNode: null,
    analyserNode: null,
    musicGain: null,
    freqBins: null,
    activeVoice: null,
    voiceHideTimer: null,
    lastVoiceAt: 0,
    notes: [],
    laneDown: [false, false, false, false],
    laneFlash: [0, 0, 0, 0],
    score: 0,
    combo: 0,
    maxCombo: 0,
    counts: { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 },
    hadMiss: false,
    combo10Triggered: false,
    overdriveTriggered: false,
    recoverTriggered: false,
    overdriveActive: false,
    particles: [],
    shockwaves: [],
    floatingJudgement: null,
    odBannerUntil: 0,
    songMs: 0,
    rafId: null,
    bgFreqSmooth: new Float32Array(18),
    muffleUntil: 0,
  };

  function loadRecords() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function saveRecord(trackId, diff, score, rank, acc) {
    const recs = loadRecords();
    const key = `${trackId}::${diff}`;
    const prev = recs[key];
    const isNew = !prev || score > prev.score;
    if (isNew) {
      recs[key] = { score, rank, acc };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(recs)); } catch {}
    }
    return isNew;
  }

  function refreshLobbyRecords() {
    const recs = loadRecords();
    TRACKS.forEach((tr, idx) => {
      const el = document.getElementById(`best-track-${idx}`);
      if (!el) return;
      const r = recs[`${tr.id}::${state.difficulty}`];
      el.textContent = r
        ? `BEST (${state.difficulty}): ${r.score.toLocaleString()} · RANK ${r.rank} (${r.acc}%)`
        : `BEST (${state.difficulty}): -- · READY`;
    });
  }

  function setStageBackdrop(which) {
    [bgLobby, bgSunset, bgMidnight, bgOverdrive].forEach(el => el.classList.remove('active'));
    if (which === 'lobby') bgLobby.classList.add('active');
    else if (which === 'overdrive') bgOverdrive.classList.add('active');
    else if (which === 'midnight') bgMidnight.classList.add('active');
    else bgSunset.classList.add('active');
  }

  function ensureAudioContext() {
    if (!state.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      state.audioCtx = new AudioCtx();
    }
    if (state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    if (!state.musicEl) {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.crossOrigin = 'anonymous';
      const src = state.audioCtx.createMediaElementSource(audio);
      const filter = state.audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 20000;
      filter.Q.value = 0.8;
      const analyser = state.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      const gain = state.audioCtx.createGain();
      gain.gain.value = 1.0;

      src.connect(filter);
      filter.connect(analyser);
      analyser.connect(gain);
      gain.connect(state.audioCtx.destination);

      state.musicEl = audio;
      state.musicSource = src;
      state.filterNode = filter;
      state.analyserNode = analyser;
      state.musicGain = gain;
      state.freqBins = new Uint8Array(analyser.frequencyBinCount);

      audio.addEventListener('ended', () => {
        if (state.mode === 'PLAYING') {
          finishStage();
        }
      });
    }
  }

  function playHitPercussion(grade) {
    if (!state.sfxEnabled || !state.audioCtx) return;
    const now = state.audioCtx.currentTime;
    const osc = state.audioCtx.createOscillator();
    const g = state.audioCtx.createGain();
    if (grade === 'PERFECT') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.055);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    } else if (grade === 'GREAT') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(840, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.05);
      g.gain.setValueAtTime(0.10, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.045);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    }
    osc.connect(g);
    g.connect(state.audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  function stopVoice() {
    if (state.activeVoice) {
      try {
        state.activeVoice.pause();
        state.activeVoice.currentTime = 0;
      } catch {}
      state.activeVoice = null;
    }
    if (state.voiceHideTimer) {
      clearTimeout(state.voiceHideTimer);
      state.voiceHideTimer = null;
    }
    djBar.classList.add('hidden');
    if (state.musicGain && state.audioCtx) {
      state.musicGain.gain.setTargetAtTime(1.0, state.audioCtx.currentTime, 0.16);
    }
  }

  function playVoiceCue(key, { force = false } = {}) {
    if (!state.voiceEnabled) return;
    const cue = DJ_LINES[key];
    if (!cue) return;
    const nowMs = performance.now();
    if (!force && state.activeVoice && nowMs - state.lastVoiceAt < 3800) return;

    stopVoice();
    state.lastVoiceAt = nowMs;

    djSpeakerEl.textContent = cue.speaker;
    djTextEl.textContent = cue.text;
    djBar.classList.remove('hidden');

    const v = new Audio(cue.file);
    v.volume = 0.96;
    state.activeVoice = v;

    if (state.musicGain && state.audioCtx) {
      state.musicGain.gain.setTargetAtTime(0.56, state.audioCtx.currentTime, 0.08);
    }

    const restore = () => {
      if (state.activeVoice === v) {
        state.activeVoice = null;
        if (state.musicGain && state.audioCtx) {
          state.musicGain.gain.setTargetAtTime(1.0, state.audioCtx.currentTime, 0.22);
        }
        state.voiceHideTimer = setTimeout(() => {
          djBar.classList.add('hidden');
        }, 700);
      }
    };
    v.addEventListener('ended', restore);
    v.addEventListener('error', restore);
    v.play().catch(restore);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function computeAccuracy() {
    const total = state.counts.PERFECT + state.counts.GREAT + state.counts.GOOD + state.counts.MISS;
    if (total === 0) return 100.0;
    const pts = state.counts.PERFECT * 1.0 + state.counts.GREAT * 0.72 + state.counts.GOOD * 0.4;
    return (pts / total) * 100.0;
  }

  function getMultiplier() {
    if (state.combo >= 15) return 4;
    if (state.combo >= 10) return 3;
    if (state.combo >= 5) return 2;
    return 1;
  }

  function updateHud() {
    const tr = TRACKS[state.trackIndex];
    const dur = tr ? tr.durationSec : 64;
    const curSec = Math.min(dur, Math.max(0, state.songMs / 1000));
    hudTime.textContent = `${formatTime(curSec)} / ${formatTime(dur)}`;
    hudProgress.style.width = `${Math.min(100, (curSec / dur) * 100).toFixed(2)}%`;
    hudScore.textContent = String(state.score).padStart(6, '0');
    hudAcc.textContent = `${computeAccuracy().toFixed(1)}%`;
    const mult = getMultiplier();
    hudCombo.textContent = `${state.combo} · ${mult}X`;
    hudAutoBadge.classList.toggle('hidden', !state.autoPlay);
    hudOdBadge.classList.toggle('hidden', !state.overdriveActive);
  }

  function buildNotesCopy(track, diff) {
    const raw = (track.charts && track.charts[diff]) || [];
    return raw.map((n, idx) => ({
      id: idx,
      t: n.t,
      lane: n.lane,
      hold: n.hold || 0,
      chord: !!n.chord,
      hit: false,
      holding: false,
      holdDone: false,
      missed: false,
      lastTickAt: 0,
    }));
  }

  function updateOverdriveState() {
    const active = state.combo >= 15;
    if (active !== state.overdriveActive) {
      state.overdriveActive = active;
      document.body.classList.toggle('overdrive-active', active);
      const tr = TRACKS[state.trackIndex];
      if (active) {
        setStageBackdrop('overdrive');
        state.odBannerUntil = performance.now() + 1800;
        if (!state.overdriveTriggered) {
          state.overdriveTriggered = true;
          playVoiceCue('overdrive', { force: true });
        }
      } else {
        setStageBackdrop(tr.index === 1 ? 'midnight' : 'sunset');
      }
    }
  }

  function spawnHitEffects(lane, grade, isGold) {
    const { xBot, yHit, laneWBot } = getHighwayGeometry();
    const x = xBot + (lane + 0.5) * laneWBot;
    const color = isGold ? '#FFB800' : LANE_COLORS[lane];
    state.shockwaves.push({
      x, y: yHit, r: 10, maxR: grade === 'PERFECT' ? 68 : 48,
      alpha: 1, color,
    });
    const nParticles = grade === 'PERFECT' ? 14 : 8;
    for (let i = 0; i < nParticles; i++) {
      const ang = (-Math.PI * 0.92) + Math.random() * (Math.PI * 0.84);
      const spd = 2.4 + Math.random() * 5.2;
      state.particles.push({
        x, y: yHit,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.2,
        life: 1.0,
        size: 2.5 + Math.random() * 3.5,
        color,
      });
    }
  }

  function registerHit(note, grade) {
    note.hit = true;
    state.counts[grade] += 1;
    state.combo += 1;
    if (state.combo > state.maxCombo) state.maxCombo = state.combo;

    const mult = getMultiplier();
    const base = grade === 'PERFECT' ? 300 : grade === 'GREAT' ? 200 : 100;
    state.score += base * mult;

    if (note.hold > 0) {
      note.holding = true;
      note.lastTickAt = state.songMs;
    }

    state.floatingJudgement = {
      text: grade === 'PERFECT' ? 'PERFECT!' : grade,
      color: grade === 'PERFECT' ? '#FFB800' : grade === 'GREAT' ? '#00F0FF' : '#9DB2D9',
      until: performance.now() + 520,
      scale: grade === 'PERFECT' ? 1.22 : 1.0,
    };

    state.laneFlash[note.lane] = performance.now() + 180;
    if (keySlots[note.lane]) {
      keySlots[note.lane].classList.add('pressed');
      if (state.autoPlay) {
        const slot = keySlots[note.lane];
        setTimeout(() => { if (state.autoPlay) slot.classList.remove('pressed'); }, 115);
      }
    }
    spawnHitEffects(note.lane, grade, state.combo >= 15);
    playHitPercussion(grade);

    if (state.combo === 10 && !state.combo10Triggered) {
      state.combo10Triggered = true;
      playVoiceCue('combo');
    } else if (state.hadMiss && state.combo === 5 && !state.recoverTriggered) {
      state.recoverTriggered = true;
      playVoiceCue('recover');
    }

    updateOverdriveState();
  }

  function registerMiss(note) {
    note.missed = true;
    note.holding = false;
    state.counts.MISS += 1;
    state.combo = 0;
    state.hadMiss = true;
    state.muffleUntil = performance.now() + 240;
    state.floatingJudgement = {
      text: 'MISS',
      color: '#FF2E93',
      until: performance.now() + 480,
      scale: 0.95,
    };
    updateOverdriveState();
  }

  function handleLanePress(lane) {
    state.laneDown[lane] = true;
    if (keySlots[lane]) keySlots[lane].classList.add('pressed');
    if (state.mode !== 'PLAYING' || state.autoPlay) return;

    const t = state.songMs;
    let best = null;
    let bestAbs = Infinity;
    for (let i = 0; i < state.notes.length; i++) {
      const n = state.notes[i];
      if (n.lane !== lane || n.hit || n.missed) continue;
      const diff = Math.abs(n.t - t);
      if (diff <= HIT_WINDOWS.GOOD && diff < bestAbs) {
        bestAbs = diff;
        best = n;
      }
      if (n.t - t > HIT_WINDOWS.GOOD) break;
    }

    if (best) {
      const grade = bestAbs <= HIT_WINDOWS.PERFECT
        ? 'PERFECT'
        : bestAbs <= HIT_WINDOWS.GREAT
          ? 'GREAT'
          : 'GOOD';
      registerHit(best, grade);
    } else {
      state.laneFlash[lane] = performance.now() + 90;
    }
  }

  function handleLaneRelease(lane) {
    state.laneDown[lane] = false;
    if (keySlots[lane]) keySlots[lane].classList.remove('pressed');
    for (let i = 0; i < state.notes.length; i++) {
      const n = state.notes[i];
      if (n.lane === lane && n.holding && !n.holdDone) {
        if (state.songMs >= n.t + n.hold - 140) {
          n.holdDone = true;
          n.holding = false;
          state.score += 120 * getMultiplier();
        } else {
          n.holding = false;
        }
      }
    }
  }

  function startGame() {
    ensureAudioContext();
    const tr = TRACKS[state.trackIndex];
    state.mode = 'PLAYING';
    state.notes = buildNotesCopy(tr, state.difficulty);
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.counts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
    state.hadMiss = false;
    state.combo10Triggered = false;
    state.overdriveTriggered = false;
    state.recoverTriggered = false;
    state.overdriveActive = false;
    state.particles = [];
    state.shockwaves = [];
    state.floatingJudgement = null;
    state.odBannerUntil = 0;
    state.songMs = 0;
    document.body.classList.remove('overdrive-active');

    setStageBackdrop(tr.index === 1 ? 'midnight' : 'sunset');
    lobby.classList.add('hidden');
    pauseModal.classList.add('hidden');
    resultsEl.classList.add('hidden');
    hud.classList.remove('hidden');
    keyBar.classList.remove('hidden');

    hudTrackName.textContent = tr.title;
    hudTrackMeta.textContent = `${tr.bpm} BPM · ${state.difficulty}`;
    updateHud();

    state.musicEl.src = tr.audio;
    state.musicEl.currentTime = 0;
    state.musicEl.play().then(() => {
      playVoiceCue('start', { force: true });
    }).catch(() => {});
  }

  function pauseGame() {
    if (state.mode !== 'PLAYING') return;
    state.mode = 'PAUSED';
    if (state.musicEl) state.musicEl.pause();
    if (state.activeVoice) state.activeVoice.pause();
    document.getElementById('pause-track-title').textContent = TRACKS[state.trackIndex].title;
    pauseModal.classList.remove('hidden');
  }

  function resumeGame() {
    if (state.mode !== 'PAUSED') return;
    state.mode = 'PLAYING';
    pauseModal.classList.add('hidden');
    if (state.musicEl) state.musicEl.play().catch(() => {});
    if (state.activeVoice) state.activeVoice.play().catch(() => {});
  }

  function returnToLobby() {
    state.mode = 'LOBBY';
    if (state.musicEl) {
      state.musicEl.pause();
      state.musicEl.currentTime = 0;
    }
    stopVoice();
    document.body.classList.remove('overdrive-active');
    setStageBackdrop('lobby');
    hud.classList.add('hidden');
    keyBar.classList.add('hidden');
    pauseModal.classList.add('hidden');
    resultsEl.classList.add('hidden');
    lobby.classList.remove('hidden');
    refreshLobbyRecords();
  }

  function finishStage() {
    state.mode = 'RESULTS';
    if (state.musicEl) state.musicEl.pause();
    hud.classList.add('hidden');
    keyBar.classList.add('hidden');

    const tr = TRACKS[state.trackIndex];
    const acc = computeAccuracy();
    const rank = acc >= 92 ? 'S' : acc >= 80 ? 'A' : acc >= 65 ? 'B' : 'C';
    const isNew = saveRecord(tr.id, state.difficulty, state.score, rank, acc.toFixed(1));

    const rankEl = document.getElementById('res-rank');
    rankEl.textContent = rank;
    rankEl.className = `rank-emblem rank-${rank}`;
    document.getElementById('res-title').textContent = tr.title;
    document.getElementById('res-sub').textContent = `${state.difficulty} · ${tr.bpm} BPM`;
    document.getElementById('res-score').textContent = state.score.toLocaleString();
    document.getElementById('res-new-best').classList.toggle('hidden', !isNew);
    document.getElementById('res-acc').textContent = `${acc.toFixed(1)}%`;
    document.getElementById('res-combo').textContent = state.maxCombo;
    document.getElementById('res-perfect').textContent = state.counts.PERFECT;
    document.getElementById('res-good').textContent = `${state.counts.GREAT + state.counts.GOOD}`;
    document.getElementById('res-miss').textContent = state.counts.MISS;

    resultsEl.classList.remove('hidden');
    playVoiceCue(rank === 'S' ? 'srank' : 'clear', { force: true });
  }

  // Geometry helpers
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function getHighwayGeometry() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const yTop = H * 0.28;
    const yHit = H * 0.83;
    const wTop = Math.min(W * 0.16, 210);
    const wBot = Math.min(W * 0.44, 620);
    return {
      W, H, yTop, yHit, wTop, wBot,
      xTop: (W - wTop) * 0.5,
      xBot: (W - wBot) * 0.5,
      laneWTop: wTop / 4,
      laneWBot: wBot / 4,
    };
  }

  function laneXAtY(laneFrac, y, g) {
    const p = Math.max(0, Math.min(1.18, (y - g.yTop) / (g.yHit - g.yTop)));
    const left = g.xTop + (g.xBot - g.xTop) * p;
    const w = g.wTop + (g.wBot - g.wTop) * p;
    return left + w * (laneFrac / 4);
  }

  function updateGameplay(nowMs) {
    if (!state.musicEl) return;
    state.songMs = state.musicEl.currentTime * 1000 - state.offsetMs;

    // Gentle DSP muffle recovery
    if (state.filterNode && state.audioCtx) {
      const targetFreq = nowMs < state.muffleUntil ? 1500 : 20000;
      state.filterNode.frequency.setTargetAtTime(targetFreq, state.audioCtx.currentTime, 0.04);
    }

    const t = state.songMs;
    for (let i = 0; i < state.notes.length; i++) {
      const n = state.notes[i];

      if (state.autoPlay && !n.hit && !n.missed) {
        const jitter = ((n.id * 7) % 13) - 6;
        if (t >= n.t + jitter) {
          registerHit(n, 'PERFECT');
        }
      }

      if (n.holding && !n.holdDone) {
        if (state.autoPlay || state.laneDown[n.lane]) {
          if (t - n.lastTickAt >= 120) {
            n.lastTickAt = t;
            state.score += 35 * getMultiplier();
            spawnHitEffects(n.lane, 'GREAT', state.combo >= 15);
          }
          if (t >= n.t + n.hold) {
            n.holdDone = true;
            n.holding = false;
            state.score += 150 * getMultiplier();
          }
        } else {
          n.holding = false;
        }
      }

      if (!n.hit && !n.missed && t - n.t > HIT_WINDOWS.MISS) {
        registerMiss(n);
      }
    }

    updateHud();
  }

  function drawEqualizerTowers(g, nowMs) {
    let bassAvg = 0.12;
    if (state.analyserNode && state.freqBins && state.mode === 'PLAYING') {
      state.analyserNode.getByteFrequencyData(state.freqBins);
    }
    const nBars = state.bgFreqSmooth.length;
    const barW = Math.max(8, Math.min(16, g.W * 0.011));
    const gap = 5;
    const maxH = g.H * 0.42;
    const baseY = g.H * 0.88;

    for (let i = 0; i < nBars; i++) {
      let raw = 0.08 + 0.06 * Math.sin(nowMs * 0.004 + i * 0.6);
      if (state.freqBins && state.mode === 'PLAYING') {
        const bin = state.freqBins[Math.min(state.freqBins.length - 1, i * 3 + 1)] || 0;
        raw = Math.max(raw, bin / 255);
      }
      state.bgFreqSmooth[i] += (raw - state.bgFreqSmooth[i]) * 0.35;
      if (i < 5) bassAvg += state.bgFreqSmooth[i] * 0.2;

      const h = Math.max(10, state.bgFreqSmooth[i] * maxH);
      const col = state.overdriveActive
        ? (i % 2 === 0 ? '#FFB800' : '#FFE47A')
        : (i % 2 === 0 ? '#00F0FF' : '#FF2E93');

      const lx = 26 + i * (barW + gap);
      const rx = g.W - 26 - (i + 1) * (barW + gap);
      if (lx + barW < g.xBot - 24) {
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.52;
        ctx.fillRect(lx, baseY - h, barW, h);
        ctx.fillRect(rx, baseY - h, barW, h);
      }
    }
    ctx.globalAlpha = 1;
    return bassAvg;
  }

  function renderFrame(nowMs) {
    state.rafId = requestAnimationFrame(renderFrame);
    const g = getHighwayGeometry();
    ctx.clearRect(0, 0, g.W, g.H);

    if (state.mode === 'PLAYING') {
      updateGameplay(nowMs);
    }

    const bass = drawEqualizerTowers(g, nowMs);
    if (state.mode === 'LOBBY') return;

    const tr = TRACKS[state.trackIndex];

    // 1. 3D Perspective Runway Floor
    const deckGrad = ctx.createLinearGradient(0, g.yTop, 0, g.yHit + 80);
    deckGrad.addColorStop(0, 'rgba(8, 12, 30, 0.48)');
    deckGrad.addColorStop(0.5, 'rgba(8, 12, 30, 0.80)');
    deckGrad.addColorStop(1, 'rgba(5, 7, 18, 0.94)');

    ctx.beginPath();
    ctx.moveTo(g.xTop, g.yTop);
    ctx.lineTo(g.xTop + g.wTop, g.yTop);
    ctx.lineTo(g.xBot + g.wBot, g.yHit + 65);
    ctx.lineTo(g.xBot, g.yHit + 65);
    ctx.closePath();
    ctx.fillStyle = deckGrad;
    ctx.fill();

    // Vertical lane dividers & pressed glow
    for (let l = 0; l < 4; l++) {
      const activeGlow = state.laneDown[l] || nowMs < state.laneFlash[l];
      if (activeGlow) {
        ctx.beginPath();
        ctx.moveTo(laneXAtY(l, g.yTop, g), g.yTop);
        ctx.lineTo(laneXAtY(l + 1, g.yTop, g), g.yTop);
        ctx.lineTo(laneXAtY(l + 1, g.yHit, g), g.yHit);
        ctx.lineTo(laneXAtY(l, g.yHit, g), g.yHit);
        ctx.closePath();
        const lg = ctx.createLinearGradient(0, g.yTop, 0, g.yHit);
        lg.addColorStop(0, 'rgba(0,0,0,0)');
        lg.addColorStop(1, LANE_GLOW[l]);
        ctx.fillStyle = lg;
        ctx.fill();
      }
    }

    ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      const isOuter = i === 0 || i === 4;
      ctx.strokeStyle = isOuter
        ? (state.overdriveActive ? '#FFB800' : '#00F0FF')
        : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(laneXAtY(i, g.yTop, g), g.yTop);
      ctx.lineTo(laneXAtY(i, g.yHit + 65, g), g.yHit + 65);
      ctx.stroke();
    }

    // 2. BPM-Synced Beat Grid Bars
    const beatMs = 60000 / (tr ? tr.bpm : 120);
    const beatOffset = (tr && tr.beatOffsetMs) || 0;
    const firstBeatIdx = Math.floor((state.songMs - 100 - beatOffset) / beatMs);
    const lastBeatIdx = Math.ceil((state.songMs + APPROACH_MS - beatOffset) / beatMs);
    for (let b = firstBeatIdx; b <= lastBeatIdx; b++) {
      const bt = beatOffset + b * beatMs;
      const prog = 1 - (bt - state.songMs) / APPROACH_MS;
      if (prog < 0 || prog > 1.05) continue;
      const eased = Math.pow(prog, 1.55);
      const y = g.yTop + (g.yHit - g.yTop) * eased;
      ctx.strokeStyle = b % 4 === 0 ? 'rgba(255, 184, 0, 0.36)' : 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = b % 4 === 0 ? 2.2 : 1;
      ctx.beginPath();
      ctx.moveTo(laneXAtY(0, y, g), y);
      ctx.lineTo(laneXAtY(4, y, g), y);
      ctx.stroke();
    }

    // 3. Judgement Receptor Line (Bass-reactive pulse)
    const pulseW = 3 + bass * 4;
    ctx.strokeStyle = state.overdriveActive ? '#FFB800' : '#FFFFFF';
    ctx.lineWidth = pulseW;
    ctx.shadowColor = state.overdriveActive ? '#FFB800' : '#00F0FF';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(g.xBot - 6, g.yHit);
    ctx.lineTo(g.xBot + g.wBot + 6, g.yHit);
    ctx.stroke();
    ctx.shadowBlur = 0;

    for (let l = 0; l < 4; l++) {
      const rx0 = laneXAtY(l + 0.14, g.yHit, g);
      const rx1 = laneXAtY(l + 0.86, g.yHit, g);
      ctx.strokeStyle = LANE_COLORS[l];
      ctx.lineWidth = state.laneDown[l] ? 5 : 3;
      ctx.strokeRect(rx0, g.yHit - 9, rx1 - rx0, 18);
    }

    // 4. Dual-chord horizontal connectors
    for (let i = 0; i < state.notes.length - 1; i++) {
      const a = state.notes[i];
      const b = state.notes[i + 1];
      if (a.chord && b.chord && a.t === b.t && !a.hit && !b.hit && !a.missed) {
        const dt = a.t - state.songMs;
        if (dt <= APPROACH_MS && dt >= -HIT_WINDOWS.MISS) {
          const prog = Math.max(0, 1 - dt / APPROACH_MS);
          const y = g.yTop + (g.yHit - g.yTop) * Math.pow(prog, 1.55);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(laneXAtY(a.lane + 0.5, y, g), y);
          ctx.lineTo(laneXAtY(b.lane + 0.5, y, g), y);
          ctx.stroke();
        }
      }
    }

    // 5. Sustain Hold Trails & Notes
    for (let i = 0; i < state.notes.length; i++) {
      const n = state.notes[i];
      if (n.missed || n.holdDone) continue;
      if (n.hit && !n.holding) continue;

      const headDt = n.t - state.songMs;
      const tailDt = (n.t + n.hold) - state.songMs;
      if (headDt > APPROACH_MS || tailDt < -HIT_WINDOWS.MISS) continue;

      const col = state.overdriveActive ? '#FFB800' : LANE_COLORS[n.lane];
      const headProg = Math.max(0, Math.min(1.06, 1 - headDt / APPROACH_MS));
      const yHead = n.holding ? g.yHit : g.yTop + (g.yHit - g.yTop) * Math.pow(headProg, 1.55);

      // Draw hold beam first
      if (n.hold > 0) {
        const tailProg = Math.max(0, Math.min(1.06, 1 - tailDt / APPROACH_MS));
        const yTail = g.yTop + (g.yHit - g.yTop) * Math.pow(tailProg, 1.55);
        if (yHead > yTail) {
          ctx.beginPath();
          ctx.moveTo(laneXAtY(n.lane + 0.30, yTail, g), yTail);
          ctx.lineTo(laneXAtY(n.lane + 0.70, yTail, g), yTail);
          ctx.lineTo(laneXAtY(n.lane + 0.70, yHead, g), yHead);
          ctx.lineTo(laneXAtY(n.lane + 0.30, yHead, g), yHead);
          ctx.closePath();
          ctx.fillStyle = col;
          ctx.globalAlpha = n.holding ? 0.62 : 0.34;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      // Draw beveled note head
      const xL = laneXAtY(n.lane + 0.12, yHead, g);
      const xR = laneXAtY(n.lane + 0.88, yHead, g);
      const nh = Math.max(9, 10 + Math.pow(headProg, 1.4) * 14);
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 14;
      ctx.fillRect(xL, yHead - nh * 0.5, xR - xL, nh);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.fillRect(xL + 4, yHead - nh * 0.2, Math.max(6, (xR - xL) - 8), Math.max(3, nh * 0.28));
    }

    // 6. Shockwaves & Sparks
    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const s = state.shockwaves[i];
      s.r += 3.4;
      s.alpha -= 0.065;
      if (s.alpha <= 0) { state.shockwaves.splice(i, 1); continue; }
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = s.alpha;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.r, s.r * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.18;
      p.life -= 0.04;
      if (p.life <= 0) { state.particles.splice(i, 1); continue; }
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.life;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 7. Floating Judgement & Overdrive 4X Callouts
    if (state.floatingJudgement && nowMs < state.floatingJudgement.until) {
      const fj = state.floatingJudgement;
      ctx.save();
      ctx.font = `900 ${Math.round(32 * fj.scale)}px Orbitron, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = fj.color;
      ctx.shadowColor = fj.color;
      ctx.shadowBlur = 18;
      ctx.fillText(fj.text, g.W * 0.5, g.yHit - 54);
      ctx.restore();
    }

    if (nowMs < state.odBannerUntil) {
      ctx.save();
      ctx.font = '900 38px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFB800';
      ctx.shadowColor = '#FF8C00';
      ctx.shadowBlur = 24;
      ctx.fillText('OVERDRIVE 4X!', g.W * 0.5, g.yTop - 36);
      ctx.restore();
    }
  }

  // Event bindings
  document.querySelectorAll('.stage-option').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.track || 0);
      state.trackIndex = idx;
      document.querySelectorAll('.stage-option').forEach(b => b.classList.toggle('active', b === btn));
      refreshLobbyRecords();
      if (state.voiceEnabled) {
        playVoiceCue(idx === 1 ? 'stage2' : 'stage1', { force: true });
      }
    });
  });

  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.difficulty = btn.dataset.diff || 'GROOVE';
      document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', b === btn));
      refreshLobbyRecords();
    });
  });

  chkAutoplay.addEventListener('change', () => { state.autoPlay = chkAutoplay.checked; });
  chkSfx.addEventListener('change', () => { state.sfxEnabled = chkSfx.checked; });
  chkVoice.addEventListener('change', () => {
    state.voiceEnabled = chkVoice.checked;
    if (!state.voiceEnabled) stopVoice();
  });

  offsetSlider.addEventListener('input', () => {
    state.offsetMs = Number(offsetSlider.value || 0);
    offsetVal.textContent = `${state.offsetMs > 0 ? '+' : ''}${state.offsetMs} ms`;
  });

  document.getElementById('btn-start').addEventListener('click', startGame);
  document.getElementById('btn-pause').addEventListener('click', pauseGame);
  document.getElementById('btn-resume').addEventListener('click', resumeGame);
  document.getElementById('btn-restart-pause').addEventListener('click', startGame);
  document.getElementById('btn-quit-pause').addEventListener('click', returnToLobby);
  document.getElementById('btn-back').addEventListener('click', returnToLobby);
  document.getElementById('btn-replay').addEventListener('click', startGame);
  document.getElementById('btn-results-lobby').addEventListener('click', returnToLobby);
  document.getElementById('btn-next-track').addEventListener('click', () => {
    state.trackIndex = (state.trackIndex + 1) % TRACKS.length;
    document.querySelectorAll('.stage-option').forEach((b, i) => b.classList.toggle('active', i === state.trackIndex));
    startGame();
  });

  keySlots.forEach(slot => {
    const lane = Number(slot.dataset.lane || 0);
    slot.addEventListener('pointerdown', (e) => { e.preventDefault(); handleLanePress(lane); });
    slot.addEventListener('pointerup', () => handleLaneRelease(lane));
    slot.addEventListener('pointerleave', () => { if (state.laneDown[lane]) handleLaneRelease(lane); });
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'PLAYING') return;
    const g = getHighwayGeometry();
    const rel = (e.clientX - g.xBot) / g.wBot;
    if (rel >= -0.05 && rel <= 1.05) {
      const lane = Math.max(0, Math.min(3, Math.floor(rel * 4)));
      handleLanePress(lane);
    }
  });
  canvas.addEventListener('pointerup', () => {
    for (let l = 0; l < 4; l++) {
      if (state.laneDown[l]) handleLaneRelease(l);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'Space') {
      if (state.mode === 'LOBBY') { e.preventDefault(); startGame(); return; }
      if (state.mode === 'PLAYING') { e.preventDefault(); pauseGame(); return; }
      if (state.mode === 'PAUSED') { e.preventDefault(); resumeGame(); return; }
    }
    if (e.code === 'KeyP') {
      if (state.mode === 'PLAYING') pauseGame();
      else if (state.mode === 'PAUSED') resumeGame();
      return;
    }
    if (e.code === 'Escape') {
      if (state.mode === 'PLAYING' || state.mode === 'PAUSED' || state.mode === 'RESULTS') returnToLobby();
      return;
    }
    if (e.code === 'KeyA' && state.mode === 'PLAYING') {
      state.autoPlay = !state.autoPlay;
      chkAutoplay.checked = state.autoPlay;
      updateHud();
      return;
    }
    const li = LANE_KEYS.indexOf(e.code);
    const ai = LANE_ALT_KEYS.indexOf(e.code);
    const lane = li >= 0 ? li : ai;
    if (lane >= 0) handleLanePress(lane);
  });

  window.addEventListener('keyup', (e) => {
    const li = LANE_KEYS.indexOf(e.code);
    const ai = LANE_ALT_KEYS.indexOf(e.code);
    const lane = li >= 0 ? li : ai;
    if (lane >= 0) handleLaneRelease(lane);
  });

  // Clean deterministic QA hook (never shown in UI)
  window.__neonDebug = {
    startStage: (trackIdx = 0, diff = 'GROOVE', auto = true) => {
      state.trackIndex = trackIdx;
      state.difficulty = diff;
      state.autoPlay = auto;
      chkAutoplay.checked = auto;
      document.querySelectorAll('.stage-option').forEach((b, i) => b.classList.toggle('active', i === trackIdx));
      document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', b.dataset.diff === diff));
      startGame();
    },
    seekMs: (ms) => {
      if (!state.musicEl) return;
      state.musicEl.currentTime = ms / 1000;
      state.songMs = ms;
    },
    simulateCombo: (combo = 16, score = 48200) => {
      state.combo = combo;
      state.maxCombo = Math.max(state.maxCombo, combo);
      state.score = score;
      updateOverdriveState();
      updateHud();
    },
    finishNow: () => {
      state.counts = { PERFECT: 142, GREAT: 11, GOOD: 3, MISS: 0 };
      state.maxCombo = Math.max(state.maxCombo, 96);
      state.score = Math.max(state.score, 128450);
      finishStage();
    },
    freezePlayback: () => {
      if (state.musicEl) state.musicEl.pause();
    },
    getState: () => ({
      mode: state.mode,
      songMs: Math.round(state.songMs),
      score: state.score,
      combo: state.combo,
      overdrive: state.overdriveActive,
    }),
  };

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  refreshLobbyRecords();
  renderFrame(performance.now());

  // Optional ?demo=1 query param
  const params = new URLSearchParams(window.location.search);
  if (params.get('demo') === '1') {
    const tIdx = Number(params.get('track') || 0);
    const diff = params.get('diff') || 'GROOVE';
    chkAutoplay.checked = true;
    state.autoPlay = true;
    state.trackIndex = tIdx;
    state.difficulty = diff;
  }
})();
