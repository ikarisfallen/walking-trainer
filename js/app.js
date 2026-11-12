// UI, settings, transport (listen / record / calibrate) and the take report.
(function (RP) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const { NOTE_NAMES, LEVELS, METERS } = RP.rhythm;
  const STORE = 'rhythm-practice:v2';
  const SONGS = window.RP_SONGS || [];
  const MARK = { hit: '#16a34a', early: '#2563eb', late: '#ea580c', miss: '#dc2626', length: '#9333ea' };
  const TEMPOS = [60, 80, 100, 120];
  const DURS = [['w', 'Whole'], ['h', 'Half'], ['q', 'Quarter'], ['8', 'Eighth'], ['16', '16th']];
  const HINTS = {
    mic: 'Choose your mic or a USB device above; a direct USB input can’t pick up the metronome. With a mic, use headphones so the click doesn’t bleed in. Calibrate once per input: with a mic, Speaker test measures the hardware delay alone, so your own early or late habit still shows. Pitch check works for single notes (bass, cello, voice…), not strummed chords.',
    midi: 'Uses any connected MIDI keyboard or controller. The note you play is checked against the root.',
    keys: 'Tap any key — or the pad under the music — on each note. Root pitch isn’t checked.',
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DEFAULTS = Object.assign(clone(LEVELS[2]), {
    dotted: false, phrase: 'call', countDots: true, showCursor: true, view: 'staff', viewPicked: false, source: 'song', song: 'Autumn Leaves',
    level: 2, meter: '4/4', measures: 4, songBars: 0, drawerOpen: false, panelOpen: false, tempo: 80, tempoCustom: false, customTempo: 0, roots: [0], maxRoots: 2,
    input: 'mic', metronome: true, hearPattern: false, hearChords: false, checkPitch: true, countIn: 1,
    micDevice: '', micDeviceLabel: '', deviceLatency: {}, clickVol: 100, clickEighths: false, recNewSong: false, recNewRhythm: false, swing: 0.5, progressFilter: 'setup', progressMetric: 'sd', backingVol: 100, tolMs: 50, sensitivity: 0.5, checkLength: true, minHold: 75, latency: { mic: 0, midi: 0, keys: 0 },
  });

  function load() {
    try {
      let s = JSON.parse(localStorage.getItem(STORE));
      if (!s) {
        // v1 settings carried dotted notes from the level presets; start them off.
        s = JSON.parse(localStorage.getItem('rhythm-practice:v1'));
        if (s) s.dotted = false;
      }
      if (s && s.callResponse === false && !s.phrase) s.phrase = 'random'; // the old checkbox, left off
      if (s) delete s.callResponse;
      // The chart view was the default for a while; unless it was picked by hand, go back to the stave.
      if (s && !s.viewPicked) s.view = 'staff';
      if (s) return Object.assign(clone(DEFAULTS), s, { latency: Object.assign({}, DEFAULTS.latency, s.latency) });
    } catch (e) { /* fall through to defaults */ }
    return clone(DEFAULTS);
  }
  const settings = load();
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) { /* private mode */ } };

  let pattern = null;
  let geom = [];
  let review = null; // what the notation overlays after a take
  let run = null;
  let takes = [];
  let lastTake = null;

  /* ---------------- settings UI ---------------- */

  function button(text, cls, onClick) {
    const b = document.createElement('button');
    b.textContent = text;
    if (cls) b.className = cls;
    b.addEventListener('click', onClick);
    return b;
  }

  const currentSong = () => SONGS.find((x) => x.title === settings.song) || SONGS[0];

  function buildUI() {
    $('sources').querySelectorAll('button').forEach((b) => {
      b.onclick = () => { settings.source = b.dataset.v; changed(true); };
    });
    for (const song of SONGS) {
      const o = document.createElement('option');
      o.value = song.title;
      o.textContent = `${song.title} (${song.key.replace('-', 'm')})`;
      $('song').append(o);
    }
    $('song').onchange = () => { settings.song = $('song').value; changed(true); };
    $('btn-random-song').onclick = () => {
      settings.song = SONGS[Math.floor(Math.random() * SONGS.length)].title;
      changed(true);
    };
    for (const n of [1, 2, 3, 4, 5]) {
      $('levels').append(button(String(n), '', () => {
        Object.assign(settings, clone(LEVELS[n]), { level: n });
        changed(true);
      }));
    }
    const custom = button('Custom', '', () => {});
    custom.dataset.custom = '1';
    $('levels').append(custom);

    for (const [key, name] of DURS) {
      const c = button(name, 'chip', () => {
        settings.durations[key] = !settings.durations[key];
        markCustom();
        changed(true);
      });
      c.dataset.k = key;
      $('durations').append(c);
    }
    NOTE_NAMES.forEach((name, pc) => {
      const c = button(name, 'chip', () => {
        const i = settings.roots.indexOf(pc);
        if (i >= 0) { if (settings.roots.length > 1) settings.roots.splice(i, 1); } else settings.roots.push(pc);
        changed(true);
      });
      c.dataset.pc = pc;
      $('roots').append(c);
    });
    $('roots-c').onclick = () => { settings.roots = [0]; changed(true); };
    $('roots-all').onclick = () => { settings.roots = NOTE_NAMES.map((_, i) => i); changed(true); };

    const patternCheck = (id, key) => {
      $(id).onchange = () => { settings[key] = $(id).checked; markCustom(); changed(true); };
    };
    $('dotted').onchange = () => { settings.dotted = $('dotted').checked; changed(true); };
    $('phrase').onchange = () => { settings.phrase = $('phrase').value; changed(true); };
    patternCheck('syncopation', 'syncopation');
    patternCheck('triplets', 'triplets');
    $('rests').oninput = () => { settings.restPct = +$('rests').value; markCustom(); changed(true); };
    $('meter').onchange = () => { settings.meter = $('meter').value; changed(true); };
    $('measures').onchange = () => {
      const v = $('measures').value;
      if (settings.source === 'song') settings.songBars = v === 'all' ? 0 : +v;
      else settings.measures = +v;
      changed(true);
    };
    $('max-roots').onchange = () => { settings.maxRoots = +$('max-roots').value; changed(true); };

    // Tempo: a few presets, or Custom, which unlocks the number box.
    $('tempo-seg').querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.v === 'custom') {
          settings.tempoCustom = true;
          if (settings.customTempo) settings.tempo = settings.customTempo;
          changed(false);
          $('tempo').focus();
          $('tempo').select();
        } else {
          settings.tempoCustom = false;
          settings.tempo = +b.dataset.v;
          changed(false);
        }
      };
    });
    $('tempo').onchange = () => {
      settings.tempo = Math.max(30, Math.min(240, Math.round(+$('tempo').value || settings.tempo)));
      settings.customTempo = settings.tempo;
      settings.tempoCustom = true;
      changed(false);
    };
    $('view').onchange = () => { settings.view = $('view').value; settings.viewPicked = true; changed(false); draw(); };
    $('count-dots').onchange = () => { settings.countDots = $('count-dots').checked; changed(false); draw(); };
    $('show-cursor').onchange = () => { settings.showCursor = $('show-cursor').checked; changed(false); if (!settings.showCursor) $('cursor').classList.add('hidden'); };
    $('click-vol').oninput = () => { settings.clickVol = +$('click-vol').value; changed(false); };
    $('click-eighths').onchange = () => { settings.clickEighths = $('click-eighths').checked; changed(false); };
    $('rec-new-song').onchange = () => { settings.recNewSong = $('rec-new-song').checked; changed(false); };
    $('rec-new-rhythm').onchange = () => { settings.recNewRhythm = $('rec-new-rhythm').checked; changed(false); };
    $('swing').onchange = () => { settings.swing = +$('swing').value; changed(false); drawProgress(); };
    $('progress-filter').onchange = () => { settings.progressFilter = $('progress-filter').value; changed(false); drawProgress(); };
    $('progress-metric').onchange = () => { settings.progressMetric = $('progress-metric').value; changed(false); drawProgress(); };
    $('progress-csv').onclick = () => {
      const url = URL.createObjectURL(new Blob([RP.progress.toCsv()], { type: 'text/csv' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'rhythm-practice-progress.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    $('progress-clear').onclick = () => {
      if (!confirm('Delete every saved take from the progress log? This can\u2019t be undone.')) return;
      RP.progress.clear();
      drawProgress();
    };
    $('backing-vol').oninput = () => { settings.backingVol = +$('backing-vol').value; changed(false); };

    $('inputs').querySelectorAll('button').forEach((b) => {
      b.onclick = () => { settings.input = b.dataset.v; changed(false); };
    });
    $('metronome').onchange = () => { settings.metronome = $('metronome').checked; changed(false); };
    $('hear-pattern').onchange = () => { settings.hearPattern = $('hear-pattern').checked; changed(false); };
    $('hear-chords').onchange = () => { settings.hearChords = $('hear-chords').checked; changed(false); };
    $('check-pitch').onchange = () => { settings.checkPitch = $('check-pitch').checked; changed(false); };
    $('count-in').onchange = () => { settings.countIn = +$('count-in').value; changed(false); };
    $('tol').oninput = () => { settings.tolMs = +$('tol').value; changed(false); };
    $('sens').oninput = () => { settings.sensitivity = +$('sens').value; changed(false); };
    $('mic-device').onchange = () => chooseMicDevice($('mic-device').value);
    $('btn-find-inputs').onclick = async () => {
      try {
        await prepareInput();
        setStatus('');
      } catch (err) {
        setStatus(err.message, true);
      }
    };
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', refreshInputs);
    }
    $('latency').onchange = () => { settings.latency[settings.input] = Math.round(+$('latency').value || 0); changed(false); };

    $('btn-new').onclick = newPattern;
    $('btn-listen').onclick = listen;
    $('btn-record').onclick = record;
    $('btn-stop').onclick = stop;
    $('btn-calibrate').onclick = () => calibrate(false);
    $('btn-loopback').onclick = () => calibrate(true);
    $('btn-replay').onclick = () => replay(false);
    $('btn-heard').onclick = () => replay(true);
    $('btn-save-audio').onclick = saveAudio;
    $('btn-latency-take').onclick = latencyFromTake;
    $('tap-pad').addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      $('tap-pad').setPointerCapture(ev.pointerId);
      tap(ev.timeStamp, 'pointer');
    });
    for (const type of ['pointerup', 'pointercancel']) {
      $('tap-pad').addEventListener(type, (ev) => release(ev.timeStamp, 'pointer'));
    }
    $('check-length').onchange = () => { settings.checkLength = $('check-length').checked; changed(false); };
    $('min-hold').oninput = () => { settings.minHold = +$('min-hold').value; changed(false); };
  }

  function markCustom() { settings.level = 'custom'; }

  function changed(regenerate) {
    save();
    syncUI();
    if (regenerate) newPattern();
  }

  function syncUI() {
    const songMode = settings.source === 'song' && SONGS.length > 0;
    $('sources').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === (songMode ? 'song' : 'random')));
    $('song-field').classList.toggle('hidden', !songMode);
    $('random-shape').classList.toggle('hidden', songMode);
    $('roots-card').classList.toggle('hidden', songMode);
    if (songMode) $('song').value = currentSong().title;
    $('levels').querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.custom ? settings.level === 'custom' : +b.textContent === settings.level);
    });
    $('durations').querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', !!settings.durations[c.dataset.k]));
    $('roots').querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', settings.roots.includes(+c.dataset.pc)));
    $('dotted').checked = settings.dotted;
    $('phrase').value = settings.phrase;
    $('syncopation').checked = settings.syncopation;
    $('triplets').checked = settings.triplets;
    $('triplets').disabled = settings.source !== 'song' && settings.meter === '6/8';
    $('rests').value = settings.restPct;
    $('rests-out').textContent = settings.restPct + '%';
    $('meter').value = settings.meter;
    // Bars: songs can play the whole form or an excerpt; random patterns a count.
    const barOpts = songMode ? ['all', 4, 8, 12, 16, 24, 32] : [2, 4, 8, 12, 16, 24, 32];
    $('measures').innerHTML = barOpts
      .map((v) => `<option value="${v}">${v === 'all' ? 'Whole form' : v}</option>`).join('');
    $('measures').value = songMode ? String(settings.songBars || 'all') : String(settings.measures);
    $('max-roots').value = String(settings.maxRoots);
    const custom = settings.tempoCustom || !TEMPOS.includes(settings.tempo);
    $('tempo-seg').querySelectorAll('button').forEach((b) =>
      b.classList.toggle('active', custom ? b.dataset.v === 'custom' : +b.dataset.v === settings.tempo));
    $('tempo').disabled = !custom;
    $('tempo').value = custom ? settings.tempo : settings.customTempo || settings.tempo;
    $('count-dots').checked = settings.countDots;
    $('show-cursor').checked = settings.showCursor;
    $('view').value = settings.view;
    $('click-vol').value = settings.clickVol;
    $('click-eighths').checked = settings.clickEighths;
    $('rec-new-song').checked = settings.recNewSong;
    $('rec-new-rhythm').checked = settings.recNewRhythm;
    $('rec-new-song-label').classList.toggle('hidden', !songMode);
    $('swing').value = String(settings.swing);
    $('progress-filter').value = settings.progressFilter;
    $('progress-metric').value = settings.progressMetric;
    $('click-vol-out').textContent = settings.clickVol + '%';
    RP.audio.setClickVolume(settings.clickVol / 100);
    $('backing-vol').value = settings.backingVol;
    $('backing-vol-out').textContent = settings.backingVol + '%';
    RP.audio.setBackingVolume(settings.backingVol / 100);
    document.querySelector('.tempo-box label').textContent = !songMode && settings.meter === '6/8' ? '♩. =' : '♩ =';
    $('inputs').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === settings.input));
    $('metronome').checked = settings.metronome;
    $('hear-pattern').checked = settings.hearPattern;
    $('hear-chords').checked = settings.hearChords;
    $('check-pitch').checked = settings.checkPitch;
    $('count-in').value = String(settings.countIn);
    $('tol').value = settings.tolMs;
    $('tol-out').textContent = '±' + settings.tolMs + ' ms';
    $('check-length').checked = settings.checkLength;
    $('min-hold').value = settings.minHold;
    $('min-hold-out').textContent = settings.minHold + '% of the value';
    $('min-hold-field').classList.toggle('hidden', !settings.checkLength);
    $('sens').value = settings.sensitivity;
    $('sens-out').textContent = Math.round(settings.sensitivity * 100) + '%';
    $('sens-field').classList.toggle('hidden', settings.input !== 'mic');
    $('btn-loopback').classList.toggle('hidden', settings.input !== 'mic');
    $('mic-device-field').classList.toggle('hidden', settings.input !== 'mic');
    syncInputList();
    $('latency').value = settings.latency[settings.input];
    $('input-hint').textContent = HINTS[settings.input];
    $('tap-pad').classList.toggle('hidden', settings.input !== 'keys');
    fitScore();
    $('meter-wrap').classList.toggle('hidden', settings.input !== 'mic' || !micOpen);
  }

  function setStatus(msg, isError) {
    $('status').textContent = msg || '';
    $('status').classList.toggle('error', !!isError);
  }

  function setButtons() {
    $('btn-stop').disabled = !run;
    $('btn-listen').classList.toggle('active', !!run && run.mode === 'listen');
    $('btn-record').classList.toggle('active', !!run && (run.mode === 'record' || run.mode === 'calibrate'));
  }

  /* ---------------- pattern ---------------- */

  function newPattern() {
    stop();
    const songMode = settings.source === 'song' && SONGS.length > 0;
    try {
      excerpt = songMode ? songExcerpt(currentSong()) : null;
      pattern = songMode ? RP.rhythm.generateFromSong(excerpt.song, settings) : RP.rhythm.generate(settings);
    } catch (err) {
      setStatus(err.message, true);
      return;
    }
    review = null;
    takes = [];
    lastTake = null;
    $('take-bar').classList.add('hidden');
    setStatus('Press Listen (L) to hear it, or Record (R) to play along.');
    const head = $('song-head');
    head.classList.toggle('hidden', !songMode);
    if (songMode) {
      const song = currentSong();
      head.innerHTML = '';
      const t = document.createElement('span');
      t.className = 't';
      t.textContent = song.title;
      const m = document.createElement('span');
      m.className = 'm';
      m.textContent = [song.composer, 'Key ' + song.key.replace('-', 'm'), song.style, rangeText(excerpt.range, song.bars.length)]
        .filter(Boolean).join(' · ');
      head.append(t, m);
    }
    draw();
  }

  // A run of settings.songBars bars starting on a phrase (bar 1, 5, 9… or
  // 1, 4, 7… in 3/4), wrapping to the top of the form if it runs past the end.
  let excerpt = null;
  function songExcerpt(song) {
    const len = song.bars.length;
    const numbered = song.bars.map((b, i) => Object.assign({}, b, { no: i + 1 }));
    const n = settings.songBars;
    if (!n) return { song: Object.assign({}, song, { bars: numbered }), range: null };
    const group = song.meter === '3/4' ? 3 : 4;
    const start = group * Math.floor(Math.random() * Math.ceil(len / group));
    const bars = Array.from({ length: n }, (_, i) => numbered[(start + i) % len]);
    // Start on the chord already sounding when the excerpt begins mid-chord.
    if (!(bars[0].ch.length && bars[0].ch[0][0] === 0)) {
      let held = null;
      for (let k = 1; k <= len && !held; k++) {
        const b = song.bars[(start - k + len) % len];
        if (b.ch.length) held = b.ch[b.ch.length - 1];
      }
      if (held) bars[0] = Object.assign({}, bars[0], { ch: [[0, held[1], held[2], held[3]], ...bars[0].ch] });
    }
    return { song: Object.assign({}, song, { bars }), range: { start, n } };
  }

  function rangeText(range, len) {
    if (!range) return `${len} bars`;
    const a = range.start + 1;
    const last = range.start + range.n;
    if (last <= len) return `Bars ${a}–${last} of ${len}`;
    const b = ((last - 1) % len) + 1;
    const head = a === len ? `Bar ${len}` : `Bars ${a}–${len}`;
    const tail = b === 1 ? 'bar 1' : `1–${b}`;
    return `${head}, then ${tail} of ${len}` + (range.n > len ? ' (repeats)' : '');
  }

  const barNo = (m) => RP.notation.barNumber(pattern, m);

  function draw() {
    fitScore(); // first, so the paper's width is final before rendering
    if (pattern) geom = RP.notation.render($('paper'), pattern, review, { count: settings.countDots, chart: settings.view === 'chart' });
  }

  // The score scrolls inside its own box, which fills the window below what's
  // above it (and above the tap pad), so the controls stay put.
  function fitScore() {
    const wrap = $('paper-wrap');
    const header = document.querySelector('.app-header').offsetHeight;
    document.documentElement.style.setProperty('--header-h', header + 'px'); // for the settings strip
    const top = wrap.getBoundingClientRect().top + window.scrollY;
    const pad = $('tap-pad').classList.contains('hidden') ? 0 : $('tap-pad').offsetHeight + 12;
    wrap.style.maxHeight = Math.max(260, window.innerHeight - top - pad - 20) + 'px';
    wrap.style.scrollMarginTop = header + 8 + 'px';
  }

  /* ---------------- scheduling ---------------- */

  function schedule(audio, pat, tempo, opts) {
    const c = RP.audio.getCtx();
    const m = pat.meter;
    const spu = 60 / (tempo * m.beat);
    const t0 = c.currentTime + 0.25;
    const start = t0 + opts.countIn * m.units * spu;
    const end = start + pat.totalUnits * spu;
    const clicksUntil = opts.metronome ? end : start;
    // Swing moves every "&" (and the 16ths around it) later; see RP.rhythm.swingUnits.
    const swing = opts.swing || 0.5;
    const sw = (u) => RP.rhythm.swingUnits(u, m, swing);
    const at = (u) => start + sw(u) * spu; // pattern position (units) → time
    const noteAt = (e) => (e.triplet ? start + e.start * spu : at(e.start));
    const noteEnd = (e) => {
      const u = e.start + RP.rhythm.soundUnits(pat, e);
      return e.triplet ? start + u * spu : at(u);
    };
    // opts.eighths: also click every "&" (quieter), not just the beats. 6/8 already clicks eighths.
    const step = opts.eighths && !m.compound ? 2 : m.click;
    const clicks = [];
    for (let u = 0; t0 + sw(u) * spu < clicksUntil - 1e-6; u += step) {
      const inBar = u % m.units;
      const level = inBar === 0 ? 2 : inBar % m.beat === 0 ? 1 : 0;
      RP.audio.click(audio.out, t0 + sw(u) * spu, level);
      clicks.push({ t: t0 + sw(u) * spu, level });
    }
    if (opts.patternAudio || opts.chordsAudio) {
      const piano = opts.backing && audio.backing ? audio.backing : audio.out;
      const notes = pat.events.filter((e) => !e.rest && !e.tie && e.root !== null && e.root !== undefined);
      const bass = (root) => 40 + ((root - 4 + 12) % 12); // E2–E♭3
      // Background: each chord held quietly from its change to the next (root low, 3rd/5th/7th above).
      const changes = (pat.chords || []).filter((c) => c.start < pat.totalUnits);
      changes.forEach((c, k) => {
        if (c.root === null || c.root === undefined) return; // N.C.
        const from = start + c.start * spu;
        const to = start + (k + 1 < changes.length ? changes[k + 1].start : pat.totalUnits) * spu;
        const dur = Math.max(0.1, to - from - 0.03);
        RP.audio.tone(piano, bass(c.root), from, dur, 0.1);
        for (const iv of c.tones || []) RP.audio.tone(piano, 55 + ((c.root + iv - 7 + 24) % 12), from, dur, 0.05);
      });
      // The rhythm itself: the root an octave above the bass, on every slash.
      if (opts.patternAudio) for (const e of notes) {
        RP.audio.tone(piano, bass(e.root) + 12, noteAt(e), (noteEnd(e) - noteAt(e)) * 0.9, 0.32);
      }
    }
    const unitAt = (t) => RP.rhythm.unswingUnits((t - start) / spu, m, swing); // time → written position
    return { t0, start, end, spu, tempo, swing, countIn: opts.countIn, noteAt, noteEnd, unitAt, clicks };
  }

  function startRun(mode, opts, pat) {
    const audio = RP.audio.startRun(!!opts.backing);
    const timing = schedule(audio, pat, opts.tempo, opts);
    run = { mode, audio, timing, pat, input: settings.input, played: [] };
    followTop = null;
    fitScore();
    $('paper-wrap').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // the whole score box in view
    if (opts.onStart) opts.onStart(run);
    setButtons();
    requestAnimationFrame(tick);
  }

  function tick() {
    if (!run) return;
    const c = RP.audio.getCtx();
    const now = c.currentTime - (c.outputLatency || 0);
    const { timing: tm, pat } = run;
    const m = pat.meter;
    const count = $('count');
    if (now < tm.start && tm.countIn) {
      const n = Math.max(0, Math.floor((now - tm.t0) / (tm.spu * m.click)));
      count.textContent = (n % (m.units / m.click)) + 1;
      count.classList.toggle('rec', run.mode !== 'listen');
      count.classList.remove('hidden');
      if (run.mode !== 'calibrate') follow(geom[pat.events[0].index]);
    } else {
      count.classList.add('hidden');
    }
    if (run.mode !== 'calibrate' && now >= tm.start) {
      let cur = -1;
      for (const e of pat.events) if (tm.noteAt(e) <= now) cur = e.index;
      moveCursor(cur);
    }
    beatLight(now, tm, m);
    if (now >= tm.end + 0.35) { finish(); return; }
    requestAnimationFrame(tick);
  }

  // When the score is taller than its box, keep the line being played at the
  // top of the box so the lines after it are in view. Scrolls (smoothly) only
  // when the cursor reaches a new line, and never when the whole score fits.
  let followTop = null;
  function follow(g) {
    if (!g || g.top === followTop) return;
    followTop = g.top;
    const wrap = $('paper-wrap');
    if (wrap.scrollHeight <= wrap.clientHeight + 1) return;
    const first = geom.find(Boolean);
    const lineTop = first && g.top === first.top ? 0 : $('paper').offsetTop + 10 + g.top - 64; // incl. chord symbols
    wrap.scrollTo({ top: Math.max(0, lineTop), behavior: 'smooth' });
  }

  function moveCursor(i) {
    const cur = $('cursor');
    const g = geom[i];
    if (!g) { cur.classList.add('hidden'); return; }
    follow(g); // the page still scrolls along with the music when the cursor is hidden
    if (!settings.showCursor) { cur.classList.add('hidden'); return; }
    const paper = $('paper');
    cur.style.left = (paper.offsetLeft + g.x - 7) + 'px';
    cur.style.top = (paper.offsetTop + 10 + g.top - 14) + 'px';
    cur.style.width = (g.w + 14) + 'px';
    cur.style.height = (g.bottom - g.top + 28) + 'px';
    cur.classList.remove('hidden');
  }

  // Visual metronome: flashes on every click position (count-in and take),
  // whether or not the click is audible; beat 1 of each bar flashes stronger.
  let lastBeat = -1;
  function beatLight(now, tm, m) {
    const light = $('beat-light');
    const n = Math.floor((now - tm.t0) / (tm.spu * m.click) + 1e-6);
    if (n < 0 || now > tm.end || n === lastBeat) return;
    lastBeat = n;
    const inBar = n % (m.units / m.click);
    $('beat-num').textContent = inBar + 1;
    light.classList.remove('flash', 'down');
    void light.offsetWidth; // restart the fade
    light.classList.add('flash');
    if (inBar === 0) light.classList.add('down');
  }

  function clearOverlay() {
    $('cursor').classList.add('hidden');
    $('count').classList.add('hidden');
    lastBeat = -1;
    $('beat-light').classList.remove('flash', 'down');
    $('beat-num').textContent = '';
  }

  // Wait for the piano before anything plays. Resolves false if another action
  // (Stop, New, a different button) took over while waiting.
  let startToken = 0;
  async function pianoWait() {
    const token = ++startToken;
    if (!RP.audio.pianoLoaded()) setStatus('Loading piano…');
    const ok = await RP.audio.pianoReady();
    if (token !== startToken) return false;
    if (!ok) {
      setStatus('The piano samples couldn’t load, so there’s no piano sound. Open the app through its local server: http://localhost:4180', true);
    }
    pianoProblem = !ok;
    return true;
  }
  let pianoProblem = false;

  function stop() {
    startToken++;
    if (!run) return;
    const r = run;
    run = null;
    if (r.input === 'mic' && (r.mode === 'record' || r.mode === 'calibrate')) RP.audio.stopCapture();
    r.audio.stop();
    clearOverlay();
    setButtons();
    setStatus('Stopped.');
  }

  function finish() {
    const r = run;
    run = null;
    r.audio.stop();
    clearOverlay();
    setButtons();
    if (r.mode === 'record') {
      setStatus('Analyzing your take…');
      setTimeout(() => analyzeTake(r), 30); // let the status paint first
    }
    else if (r.mode === 'calibrate') finishCalibration(r);
    else setStatus('');
  }

  /* ---------------- input ---------------- */

  let micOpen = false;

  let micInputs = [];

  async function refreshInputs() {
    try {
      micInputs = await RP.audio.listInputs();
    } catch (e) {
      micInputs = [];
    }
    syncInputList();
  }

  function syncInputList() {
    const sel = $('mic-device');
    sel.innerHTML = '';
    const add = (value, text) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = text;
      sel.append(o);
    };
    add('', 'System default');
    micInputs.forEach((d, i) => { if (d.label) add(d.id, d.label); });
    // A chosen device that's unplugged stays selected, so it's clear why it fails.
    if (settings.micDevice && !micInputs.some((d) => d.id === settings.micDevice && d.label)) {
      add(settings.micDevice, `${settings.micDeviceLabel || 'Chosen input'}${micInputs.some((d) => d.label) ? ' (not connected)' : ''}`);
    }
    sel.value = settings.micDevice;
    // Browsers hide device names until mic access has been granted.
    $('btn-find-inputs').classList.toggle('hidden', micInputs.some((d) => d.label));
  }

  // Each input keeps its own latency: a USB device's timing differs from a mic's.
  async function chooseMicDevice(id) {
    stop();
    settings.deviceLatency[settings.micDevice] = settings.latency.mic;
    settings.micDevice = id;
    const d = micInputs.find((x) => x.id === id);
    settings.micDeviceLabel = d ? d.label : '';
    settings.latency.mic = settings.deviceLatency[id] || 0;
    changed(false);
    try {
      await prepareInput();
      setStatus(settings.latency.mic
        ? `Using ${settings.micDeviceLabel || 'the system default input'}. Play a note and watch the level meter.`
        : `Using ${settings.micDeviceLabel || 'the system default input'}. Play a note and watch the level meter, then run Calibrate.`);
    } catch (err) {
      setStatus(err.message, true);
    }
  }

  async function prepareInput() {
    RP.audio.getCtx();
    if (settings.input === 'mic') {
      try {
        await RP.audio.openMic(settings.micDevice);
      } catch (err) {
        micOpen = false;
        syncUI();
        if (settings.micDevice && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
          throw new Error(`Can’t find ${settings.micDeviceLabel || 'the chosen input'}. Plug it in, or choose another input under Recording.`);
        }
        throw new Error('Couldn’t open the input: ' + err.message);
      }
      micOpen = true;
      await refreshInputs(); // names are available now that access is granted
      syncUI();
    } else if (settings.input === 'midi') {
      await RP.audio.openMidi();
      if (!RP.audio.midiInputCount()) throw new Error('No MIDI device found — plug one in and try again.');
    }
  }

  function beginCapture(r) {
    if (r.input === 'mic') RP.audio.startCapture();
  }

  const capturing = (input) => run && (run.mode === 'record' || run.mode === 'calibrate') && run.input === input;

  // A key / pad press starts a note; releasing the same key ends it.
  function tap(perfMs, key) {
    if (!capturing('keys')) return;
    run.played.push({ t: RP.audio.perfToCtx(perfMs), end: null, key, midi: null });
    $('tap-pad').classList.add('flash');
  }

  function release(perfMs, key) {
    if (!capturing('keys')) return;
    const p = run.played.slice().reverse().find((x) => x.key === key && x.end === null);
    if (p) p.end = RP.audio.perfToCtx(perfMs);
    $('tap-pad').classList.remove('flash');
  }

  RP.audio.onMidi((t, note, on) => {
    if (!capturing('midi')) return;
    if (on) {
      run.played.push({ t, end: null, midi: note });
    } else {
      const p = run.played.slice().reverse().find((x) => x.midi === note && x.end === null);
      if (p) p.end = t;
    }
  });

  // Played onsets in AudioContext time, aligned to what the player heard.
  function collectPlayed(r, applyLatency, withPitch) {
    let played;
    if (r.input === 'mic') {
      const cap = RP.audio.stopCapture();
      r.capture = cap;
      if (!cap) return [];
      const c = RP.audio.getCtx();
      const ons = RP.analysis.detectOnsets(cap.samples, cap.sr, settings.sensitivity);
      const ends = RP.analysis.noteEnds(cap.samples, cap.sr, ons);
      r.rawOnsets = ons;
      const shift = cap.t0 - (c.outputLatency || 0);
      played = ons.map((t, i) => ({
        t: t + shift,
        end: ends[i].end + shift,
        faded: ends[i].faded,
        midi: withPitch ? RP.analysis.pitchAt(cap.samples, cap.sr, t) : null,
      }));
    } else {
      // Still held when the take stopped: it sounded until the end.
      played = r.played
        .map((p) => ({ t: p.t, end: p.end === null ? r.timing.end + 0.35 : p.end, midi: withPitch ? p.midi : null }))
        .sort((a, b) => a.t - b.t);
    }
    if (applyLatency) {
      const L = (settings.latency[r.input] || 0) / 1000;
      played.forEach((p) => { p.t -= L; p.end -= L; });
    }
    return played;
  }

  function expectedOf(pat, tm) {
    // A tied continuation is part of the note before it: no new attack.
    return pat.events.filter((e) => !e.rest && !e.tie).map((e) => {
      let k = e.index + 1;
      while (pat.events[k] && pat.events[k].tie) k++;
      const next = pat.events[k];
      return {
        index: e.index, t: tm.noteAt(e), root: e.root, offbeat: e.start % pat.meter.beat !== 0,
        dur: tm.noteEnd(e) - tm.noteAt(e), beforeRest: !!next && next.rest,
      };
    });
  }

  /* ---------------- transport ---------------- */

  async function listen() {
    if (!pattern) return;
    stop();
    RP.audio.getCtx(); // resume audio while still inside the click
    if (!await pianoWait()) return;
    if (!pianoProblem) setStatus('Listening…');
    startRun('listen', {
      tempo: settings.tempo, swing: settings.swing, countIn: settings.countIn, metronome: true, patternAudio: true, eighths: settings.clickEighths,
    }, pattern);
  }

  async function record() {
    // Record can start something new: a random song (with a new rhythm), or a
    // new rhythm on the same song, so you can keep pressing Record.
    const songMode = settings.source === 'song' && SONGS.length > 1;
    if (settings.recNewSong && songMode) {
      const others = SONGS.filter((x) => x.title !== settings.song);
      settings.song = others[Math.floor(Math.random() * others.length)].title;
      save();
      syncUI();
      newPattern();
    } else if (settings.recNewRhythm || (settings.recNewSong && !songMode)) {
      newPattern();
    }
    if (!pattern) return;
    stop();
    try {
      await prepareInput();
    } catch (err) {
      setStatus(err.message, true);
      return;
    }
    if (!await pianoWait()) return;
    review = null;
    draw();
    $('take-bar').classList.add('hidden');
    if (!pianoProblem) setStatus(settings.input === 'keys' ? 'Recording — tap along after the count-in…' : 'Recording — play along after the count-in…');
    startRun('record', {
      tempo: settings.tempo, swing: settings.swing, countIn: settings.countIn,
      metronome: settings.metronome, patternAudio: settings.hearPattern, chordsAudio: settings.hearChords, eighths: settings.clickEighths, onStart: beginCapture,
    }, pattern);
  }

  // loopback: the mic records the metronome from the speakers, with nobody
  // playing, so the delay measured is the hardware's alone. Play-along
  // calibration also cancels any habit of playing early or late.
  async function calibrate(loopback) {
    stop();
    if (loopback && settings.input !== 'mic') return;
    try {
      await prepareInput();
    } catch (err) {
      setStatus(err.message, true);
      return;
    }
    const events = Array.from({ length: 8 }, (_, i) => ({
      index: i, measure: i >> 2, pos: (i % 4) * 4, start: i * 4, units: 4, vf: 'q', rest: false, root: null,
    }));
    const calPat = { meter: METERS['4/4'], events, totalUnits: 32, measures: 2 };
    setStatus(loopback
      ? 'Speaker test: take your headphones off, turn the speakers up so the mic hears the clicks, and stay quiet for 12 clicks.'
      : 'Calibrating: after 4 count-in clicks, play or tap exactly with the next 8 clicks.');
    startRun('calibrate', { tempo: 90, countIn: 1, metronome: true, patternAudio: false, onStart: beginCapture }, calPat);
    run.loopback = !!loopback;
  }

  // Each recorded click against when it was scheduled. Every click is heard,
  // count-in included; it reaches the mic somewhat after it was scheduled.
  function finishLoopback(r) {
    const played = collectPlayed(r, false, false).map((p) => p.t);
    const tm = r.timing, beat = tm.spu * r.pat.meter.beat;
    const n = Math.round((tm.end - tm.t0) / beat);
    const offs = [];
    for (let i = 0; i < n; i++) {
      const at = tm.t0 + i * beat;
      const heard = played.filter((t) => t > at - 0.05 && t < at + 0.4);
      if (heard.length) offs.push(heard[0] - at);
    }
    if (offs.length < n / 2) {
      setStatus(`Only heard ${offs.length} of ${n} clicks. Turn the speakers up and keep the room quiet. A direct input such as a Mustang Micro can’t hear the speakers: use Calibrate and play along instead.`, true);
      return;
    }
    offs.sort((a, b) => a - b);
    const median = offs[offs.length >> 1];
    const spread = (offs[Math.floor(offs.length * 0.75)] - offs[Math.floor(offs.length * 0.25)]) * 1000;
    settings.latency[r.input] = Math.round(median * 1000);
    save();
    syncUI();
    setStatus(`Speaker test: latency ${settings.latency[r.input]} ms (heard ${offs.length}/${n} clicks${spread > 5 ? `, but they varied by ${Math.round(spread)} ms; try again in a quieter room` : ''}). Use the same output when you practise: Bluetooth headphones add their own delay.`, spread > 5);
  }

  function finishCalibration(r) {
    if (r.loopback) { finishLoopback(r); return; }
    const played = collectPlayed(r, false, false);
    const rep = RP.analysis.grade(expectedOf(r.pat, r.timing), played, {
      tolMs: 1000, beatSec: r.timing.spu * 4, checkPitch: false, endT: r.timing.end,
    });
    const offs = rep.results.filter((x) => x.off !== undefined).map((x) => x.off).sort((a, b) => a - b);
    if (offs.length < 5) {
      setStatus(`Only caught ${offs.length} of 8 notes — try calibrating again${r.input === 'mic' ? ' (raise mic sensitivity?)' : ''}.`, true);
      return;
    }
    const median = offs[offs.length >> 1];
    settings.latency[r.input] = Math.round(median * 1000);
    save();
    syncUI();
    setStatus(`Calibrated: latency ${settings.latency[r.input]} ms (${offs.length}/8 notes heard).`);
  }

  // heard: instead of the chords and rhythm, play the metronome, your
  // recording quietly, and a piano note (two octaves up) for every note the
  // app detected, as long as it heard it ring. A pluck with no piano note on it
  // was missed; a piano note with no pluck under it is an extra.
  async function replay(heard) {
    if (!lastTake) return;
    stop();
    RP.audio.getCtx();
    if (!await pianoWait()) return;
    const take = lastTake;
    const pat = pattern;
    // No count-in: your take with the chords and rhythm over it.
    startRun('review', {
      tempo: take.timing.tempo, swing: take.timing.swing, countIn: 0,
      metronome: !!heard, patternAudio: !heard, backing: !heard,
      onStart: (r) => {
        const c = RP.audio.getCtx();
        const shift = r.timing.start - take.timing.start;
        if (take.input === 'mic' && take.capture) {
          // The latency this take was graded with, so the recording lines up with its notes.
          const L = (take.latencyUsed !== undefined ? take.latencyUsed : settings.latency.mic || 0) / 1000 + (c.outputLatency || 0);
          const when = take.capture.t0 + shift - L;
          const now = c.currentTime + 0.02;
          let out = r.audio.out;
          if (heard) {
            out = c.createGain();
            out.gain.value = 0.35;
            out.connect(r.audio.out);
          }
          RP.audio.playBuffer(out, take.capture.samples, take.capture.sr, Math.max(now, when), Math.max(0, now - when));
          if (heard) {
            for (const p of take.played) {
              const at = p.t + shift;
              const dur = Math.max(0.06, Math.min(4, p.end - p.t));
              if (at > c.currentTime) RP.audio.tone(r.audio.out, p.midi ? Math.round(p.midi) + 24 : 72, at, dur, 0.3);
            }
          }
        } else {
          for (const p of take.played) {
            const when = p.t + shift;
            const dur = Math.max(0.08, Math.min(4, p.end - p.t));
            if (when > c.currentTime) RP.audio.tone(r.audio.out, p.midi ? Math.round(p.midi) : 60, when, dur, 0.3);
          }
        }
      },
    }, pat);
    if (!pianoProblem) setStatus(heard
      ? 'Playing what the app heard: a piano note on every note it detected, over your recording and the click. A pluck without a piano note was missed.'
      : 'Playing back your take…');
  }

  // The last mic take as a WAV file, for checking the timing by ear or in an
  // audio editor. Its comment holds the timing as JSON, all in seconds from the
  // start of the recording: when each click and note was scheduled, and where
  // the app heard each note (before the latency correction).
  function saveAudio() {
    const take = lastTake;
    if (!take || !take.capture) return;
    const cap = take.capture, tm = take.timing;
    const rel = (t) => Math.round((t - cap.t0) * 100000) / 100000;
    const info = {
      app: 'rhythm-practice', saved: new Date().toISOString(), sampleRate: cap.sr,
      tempo: tm.tempo, swing: tm.swing, meter: `${take.pat.meter.num}/${take.pat.meter.den}`,
      outputLatency: RP.audio.getCtx().outputLatency || 0, latencySettingMs: settings.latency.mic || 0,
      sensitivity: settings.sensitivity,
      clicks: tm.clicks.map((c) => ({ t: rel(c.t), level: c.level })),
      notes: take.results.map((x) => ({ t: rel(expectedTime(take, x)), offMs: x.off === undefined ? null : Math.round(x.off * 1000) })),
      detected: (take.rawOnsets || []).map((t) => Math.round(t * 100000) / 100000),
    };
    const blob = RP.audio.wav(cap.samples, cap.sr, JSON.stringify(info));
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    link.href = url;
    link.download = `take-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.wav`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const expectedTime = (take, x) => take.timing.noteAt(take.pat.events[x.index]);

  // Calibrate from a take you just played: if every note came out late (or
  // early) by about the same amount, that amount is latency, not you. Like
  // Calibrate, it also cancels any habit of playing ahead or behind.
  function latencyFromTake() {
    const take = lastTake;
    if (!take) return;
    const offs = take.results.filter((x) => x.off !== undefined).map((x) => x.off * 1000).sort((a, b) => a - b);
    if (offs.length < 8) {
      setStatus(`Only ${offs.length} notes were timed in this take; play a longer one first.`, true);
      return;
    }
    const median = offs[offs.length >> 1];
    const name = { mic: 'audio input', midi: 'MIDI', keys: 'keyboard taps' }[take.input];
    $('btn-latency-take').disabled = true;
    if (Math.abs(median) < 3) {
      setStatus(`The latency already matches: this take's notes were ${Math.round(Math.abs(median))} ms off the beat in the middle.`);
      return;
    }
    const was = take.latencyUsed;
    settings.latency[take.input] = Math.round(was + median);
    save();
    syncUI();
    setStatus(`Latency for ${name} set to ${settings.latency[take.input]} ms (was ${was}): this take's notes were ${Math.round(Math.abs(median))} ms ${median > 0 ? 'late' : 'early'} in the middle. Your next take uses it.`);
  }

  /* ---------------- report ---------------- */

  function analyzeTake(r) {
    const checkPitch = settings.checkPitch && r.input !== 'keys';
    const played = collectPlayed(r, true, checkPitch);
    if (r.input === 'mic' && !played.length) {
      setStatus('Didn’t hear any notes — check the mic (watch the level meter) or raise mic sensitivity.', true);
    } else {
      setStatus('');
    }
    const tm = r.timing;
    const rep = RP.analysis.grade(expectedOf(r.pat, tm), played, {
      tolMs: settings.tolMs, beatSec: tm.spu * r.pat.meter.beat, checkPitch, endT: tm.end,
      checkLength: settings.checkLength, minHold: settings.minHold / 100,
    });
    Object.assign(rep, { timing: tm, input: r.input, capture: r.capture, played, rawOnsets: r.rawOnsets, pat: r.pat }, feelStats(rep, r.pat, tm));
    lastTake = rep;
    $('btn-save-audio').classList.toggle('hidden', !(rep.input === 'mic' && rep.capture));
    $('btn-heard').classList.toggle('hidden', !(rep.input === 'mic' && rep.capture));
    rep.latencyUsed = settings.latency[r.input] || 0;
    $('btn-latency-take').disabled = false;
    takes.push(rep.score);
    logTake(rep, r.pat);

    review = { notes: {}, extras: [] };
    const toU = (t) => tm.unitAt(t); // swung times drawn at their written place
    for (const x of rep.results) {
      const e = r.pat.events[x.index];
      const wrongLen = x.len === 'short' || x.len === 'long';
      const tip = [`Bar ${barNo(e.measure)}, beat ${Math.floor(e.pos / r.pat.meter.beat) + 1}`];
      if (x.status === 'miss') tip.push('missed');
      else {
        tip.push(`${fmtMs(x.off * 1000)} ms (${x.status === 'hit' ? 'on time' : x.status})`);
        if (x.held !== null && x.held !== undefined) tip.push(`held ${Math.max(0, Math.round(x.held * 100))}%${x.len === 'long' ? ', rang into the rest' : ''}`);
        if (x.rootOk === false) tip.push(`played ${NOTE_NAMES[x.playedPc]}`);
      }
      const t = tm.noteAt(e) + (x.off || 0);
      const end = x.playedEnd === null || x.playedEnd === undefined ? t + 0.1 : x.playedEnd;
      review.notes[x.index] = {
        color: wrongLen ? MARK.length : MARK[x.status],
        missed: x.status === 'miss',
        u0: toU(t), u1: toU(end),
        rootWrong: x.rootOk === false,
        tip: tip.join(': ').replace(': ', ' — ').replace(/: /g, ', '),
      };
    }
    review.extras = rep.extras.map((p) => ({ u0: toU(p.t), u1: toU(p.end === null || p.end === undefined ? p.t + 0.1 : p.end) }));
    draw();
    showReport(rep);
  }

  /* ---------------- progress log ---------------- */

  // Takes are comparable when the feel and the kind of rhythm match.
  const noteValues = () => ['w', 'h', 'q', '8', '16'].filter((k) => settings.durations[k]).join(' ');
  const setupKey = () => [settings.swing, noteValues(), settings.restPct, !!settings.dotted, !!settings.syncopation, !!settings.triplets].join('|');

  function logTake(rep, pat) {
    const songMode = settings.source === 'song' && SONGS.length > 0;
    RP.progress.add({
      t: Date.now(),
      song: songMode ? settings.song : 'Random',
      range: songMode && excerpt ? rangeText(excerpt.range, currentSong().bars.length) : `${pat.measures} bars`,
      tempo: rep.timing.tempo, swing: rep.timing.swing, notes: noteValues(), rests: settings.restPct, phrase: settings.phrase,
      input: rep.input, setup: setupKey(),
      score: rep.score, hit: rep.hits + rep.near, total: rep.total, extras: rep.extras.length,
      mean: Math.round(rep.mean), sd: Math.round(rep.sd),
      beatSd: rep.onBeat ? Math.round(rep.onBeat.sd) : null,
      andSd: rep.offBeat ? Math.round(rep.offBeat.sd) : null,
      andAt: rep.playedSwing === null ? null : Math.round(rep.playedSwing * 1000) / 1000,
    });
    drawProgress();
  }

  function drawProgress() {
    RP.progress.render($('progress'), {
      filter: settings.progressFilter, metric: settings.progressMetric, setupKey: setupKey(), swing: settings.swing,
    });
  }

  // Timing on the beats and on the "&"s apart, and the swing actually played:
  // where each "&" eighth landed, as a share of its beat (50% straight, 67% triplet).
  function feelStats(rep, pat, tm) {
    const spread = (xs) => {
      if (!xs.length) return null;
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      return { mean, sd: Math.sqrt(xs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / xs.length), n: xs.length };
    };
    const timed = rep.results.filter((x) => x.off !== undefined);
    const onBeat = spread(timed.filter((x) => !x.offbeat).map((x) => x.off * 1000));
    const offBeat = spread(timed.filter((x) => x.offbeat).map((x) => x.off * 1000));
    // Swing is where the & falls between your own beats, so measure from where
    // you put the beats (this also cancels any leftover latency).
    const beatShift = onBeat ? onBeat.mean / 1000 : 0;
    const beat = pat.meter.beat;
    const beatSec = tm.spu * beat;
    const ands = [];
    if (!pat.meter.compound) {
      for (const x of timed) {
        const e = pat.events[x.index];
        if (e.triplet || Math.abs((e.start % beat) - beat / 2) > 1e-6) continue;
        const beatT = tm.start + (e.start - beat / 2) * tm.spu; // beats themselves aren't swung
        ands.push((tm.noteAt(e) + x.off - beatT - beatShift) / beatSec);
      }
    }
    return {
      onBeat, offBeat,
      playedSwing: ands.length >= 3 ? ands.reduce((a, b) => a + b, 0) / ands.length : null,
    };
  }

  const fmtMs = (ms) => (ms > 0 ? '+' : ms < 0 ? '−' : '') + Math.abs(Math.round(ms));

  function showReport(rep) {
    $('take-bar').classList.remove('hidden');
    fitScore();
    const stats = [
      ['Score', rep.score + '%', true],
      ['Hit', `${rep.hits + rep.near}/${rep.total}`],
      ['On time', rep.hits],
      ['Early/late', rep.near],
      ['Missed', rep.misses],
      ['Extra', rep.extras.length],
      ['Avg', fmtMs(rep.mean) + ' ms'],
      ['Spread', '±' + Math.round(rep.sd) + ' ms'],
    ];
    if (rep.onBeat && rep.offBeat) {
      stats.push(['on beats', `±${Math.round(rep.onBeat.sd)} ms`]);
      stats.push(['on &s', `±${Math.round(rep.offBeat.sd)} ms`]);
    }
    if (rep.playedSwing !== null) stats.push(['& at', `${Math.round(rep.playedSwing * 100)}% of beat`]);
    if (rep.lengthChecked) stats.push(['Length OK', `${rep.lengthChecked - rep.short - rep.long}/${rep.lengthChecked}`]);
    if (rep.rootsChecked) stats.push(['Root OK', `${rep.rootsRight}/${rep.rootsChecked}`]);
    $('stats').innerHTML = stats
      .map(([k, v, big]) => `<span class="stat${big ? ' big' : ''}"><b>${v}</b> ${k}</span>`)
      .join('');

    const tips = [];
    if (rep.total && rep.hits === rep.total && !rep.extras.length && !rep.short && !rep.long) tips.push('Clean take — every note on time. Try a faster tempo or the next level.');
    const timed = rep.hits + rep.near;
    if (timed >= 3 && Math.abs(rep.mean) > Math.max(15, settings.tolMs * 0.4)) {
      tips.push(`On average you were ${Math.round(Math.abs(rep.mean))} ms ${rep.mean > 0 ? 'behind' : 'ahead of'} the beat.`);
      if (!settings.latency[rep.input] && rep.input !== 'keys') tips.push('If it felt in time, run Calibrate to correct for audio latency.');
    }
    if (rep.onBeat && rep.offBeat && rep.onBeat.n >= 3 && rep.offBeat.n >= 3 && rep.offBeat.sd > rep.onBeat.sd * 1.5 + 5) {
      tips.push('Your beats are steadier than your &s — the &s are where to focus.');
    }
    if (rep.playedSwing !== null) {
      const want = rep.timing.swing;
      const got = rep.playedSwing;
      if (Math.abs(got - want) >= 0.04) {
        tips.push(`Your &s landed at ${Math.round(got * 100)}% of the beat; the Feel is set to ${Math.round(want * 100)}% (${got > want ? 'swung harder' : 'straighter'} than that).`);
      }
    }
    const perBar = new Map();
    for (const x of rep.results) {
      const m = pattern.events[x.index].measure;
      const b = perBar.get(m) || { off: 0, n: 0 };
      b.n++;
      if (x.status !== 'hit' || x.len === 'short' || x.len === 'long') b.off++;
      perBar.set(m, b);
    }
    let worst = null;
    for (const [m, b] of perBar) if (b.off && (!worst || b.off / b.n > worst.r)) worst = { m, r: b.off / b.n, b };
    if (worst) tips.push(`Bar ${barNo(worst.m)} needs the most work (${worst.b.off} of ${worst.b.n} notes off).`);
    if (rep.short) tips.push(`${rep.short} note${rep.short > 1 ? 's' : ''} cut short — hold each one for its full value.`);
    if (rep.long) tips.push(`${rep.long} note${rep.long > 1 ? 's' : ''} rang on into a rest — stop the sound on the rest.`);
    if (rep.extras.length) tips.push(`${rep.extras.length} extra note${rep.extras.length > 1 ? 's' : ''} — watch the rests.`);
    if (rep.rootsChecked && rep.rootsRight < rep.rootsChecked) tips.push(`Wrong root on ${rep.rootsChecked - rep.rootsRight} note${rep.rootsChecked - rep.rootsRight > 1 ? 's' : ''}.`);
    $('insight').textContent = tips.join(' ');

    const best = Math.max(...takes);
    $('takes').innerHTML = 'Takes: ' + takes
      .map((s, i) => (s === best ? `<b>${i + 1}: ${s}%</b>` : `${i + 1}: ${s}%`))
      .join(' · ');
  }

  /* ---------------- keyboard, resize, meter ---------------- */

  document.addEventListener('keydown', (ev) => {
    if (run && (run.mode === 'record' || run.mode === 'calibrate') && run.input === 'keys') {
      if (ev.key === 'Escape') stop();
      else if (!ev.repeat) tap(ev.timeStamp, ev.code);
      ev.preventDefault();
      return;
    }
    const tag = ev.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key.toLowerCase();
    if (k === 'n') newPattern();
    else if (k === 'l') listen();
    else if (k === 'r') record();
    else if (k === 'escape') stop();
    else if (k === ' ') { if (run) stop(); else listen(); }
    else return;
    ev.preventDefault();
  });

  document.addEventListener('keyup', (ev) => release(ev.timeStamp, ev.code));

  // Settings: a drawer on the left when the window is wide, a fold-out under
  // the score when it's narrow. Each remembers whether you left it open.
  const wideMQ = window.matchMedia('(min-width: 901px)');
  function syncDrawer() {
    const open = wideMQ.matches ? settings.drawerOpen : settings.panelOpen;
    $('settings').classList.toggle('open', !!open);
    $('drawer-toggle').setAttribute('aria-expanded', String(!!open));
    $('drawer-toggle').title = open ? 'Hide the pattern and recording settings' : 'Show the pattern and recording settings';
  }
  $('drawer-toggle').onclick = () => {
    if (wideMQ.matches) settings.drawerOpen = !settings.drawerOpen;
    else settings.panelOpen = !settings.panelOpen;
    save();
    syncDrawer();
    if (wideMQ.matches) { draw(); drawProgress(); } // the score's width changed
  };
  wideMQ.addEventListener('change', syncDrawer);
  syncDrawer();

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      draw();
      drawProgress();
    }, 120);
  });

  setInterval(() => {
    if (micOpen) $('mic-level').style.width = Math.min(100, RP.audio.micLevel() * 160) + '%';
  }, 60);

  buildUI();
  syncUI();
  newPattern();
  drawProgress();
  RP.audio.getCtx(); // start loading the piano now, so it's ready for the first play
  refreshInputs();
})(window.RP = window.RP || {});
