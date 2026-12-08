// UI, settings, transport (listen / record / calibrate) and the take report.
(function (RP) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const { NOTE_NAMES, LEVELS, METERS } = RP.rhythm;
  const STORE = 'walking-trainer:v1';
  // The chord drill is a song of its own, last in the list of songs and first in the picker: it has no bars until a
  // round is made for it (drillExcerpt), one chord to a bar, chosen from what the player still has to learn.
  const TUNES = window.RP_SONGS || [], DRILL_SONG = 'Chord drill';
  const SONGS = TUNES.length ? TUNES.concat([{ title: DRILL_SONG, key: '', meter: '4/4', bars: [], drill: true }]) : TUNES;
  const MARK = { hit: '#16a34a', early: '#2563eb', late: '#ea580c', miss: '#dc2626', length: '#9333ea' };
  const TEMPOS = [60, 80, 100, 120];
  const DURS = [['w', 'Whole'], ['h', 'Half'], ['q', 'Quarter'], ['8', 'Eighth'], ['16', '16th']];
  const HINTS = {
    mic: 'Choose your mic or a USB device above; a direct USB input can’t pick up the metronome. With a mic, use headphones so the click doesn’t bleed in. Calibrate once per input: with a mic, Speaker test measures the hardware delay alone, so your own early or late habit still shows. Pitch check works for single notes (bass, cello, voice…), not strummed chords.',
    midi: 'Uses any connected MIDI keyboard or controller. The note you play is checked against the root.',
    keys: 'Tap any key — or the pad under the music — on each note. Root pitch isn’t checked.',
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  // Typed notes: the letter keys A to G, by where the key is (so Alt and other layouts do not change them).
  const TYPED = { KeyC: 0, KeyD: 2, KeyE: 4, KeyF: 5, KeyG: 7, KeyA: 9, KeyB: 11 };
  const TYPE_LOW = 29, TYPE_HIGH = 69; // typed notes sound between F1 and A4
  const DEFAULTS = Object.assign(clone(LEVELS[2]), {
    dotted: false, phrase: 'call', countDots: true, showCursor: true, view: 'staff', viewPicked: false, source: 'song', song: 'Autumn Leaves',
    drill: 'free', rules: ['any', 'any', 'any', 'any'], customDrills: [], drillEdits: {}, judgeTiming: false, stepMode: false, autoNext: false, stepPlayback: true, level: 2, meter: '4/4', measures: 4, songBars: 8, drawerOpen: false, panelOpen: false, tempo: 80, tempoCustom: false, customTempo: 0, roots: [0], maxRoots: 2,
    input: 'mic', metronome: true, hearPattern: false, hearChords: false, checkPitch: true, countIn: 1,
    micDevice: '', micDeviceLabel: '', deviceLatency: {}, clickVol: 25, clickVolSet: 2, clickMode: 'beats', listenTone: 'root', drums: false, drumVol: 100, recNewSong: false, recNewRhythm: false, swing: 0.5, progressFilter: 'setup', progressMetric: 'sd', backingVol: 100, leadVol: 100, tolMs: 50, sensitivity: 0.5, checkLength: true, minHold: 75, latency: { mic: 0, midi: 0, keys: 0 },
  });

  function load() {
    try {
      let s = JSON.parse(localStorage.getItem(STORE));
      if (!s) {
        // v1 settings carried dotted notes from the level presets; start them off.
        s = null; // a separate app from the rhythm trainer: nothing to carry over
        if (s) s.dotted = false;
      }
      if (s && s.callResponse === false && !s.phrase) s.phrase = 'random'; // the old checkbox, left off
      if (s) delete s.callResponse;
      // The chart view was the default for a while; unless it was picked by hand, go back to the stave.
      if (s && !s.viewPicked) s.view = 'staff';
      // The old 8ths checkbox became a click mode.
      if (s && !s.clickMode) s.clickMode = s.clickEighths ? 'eighths' : 'beats';
      if (s) delete s.clickEighths;
      if (s && (s.listenTone === '7' || s.listenTone === '9')) s.listenTone = 'root'; // options since removed
      // The metronome's default dropped from 100% to 50%, then to 25%. Settings saved under an older default still
      // hold it: move those down once, and leave alone any volume chosen by hand. clickVolSet says which default the
      // saved settings were made under (missing: 100%, true: 50%, 2: 25%).
      if (s && s.clickVolSet !== 2) {
        const old = s.clickVolSet === true ? 50 : 100;
        if (s.clickVol === old || s.clickVol === undefined) s.clickVol = 25;
        s.clickVolSet = 2;
      }
      if (s) return Object.assign(clone(DEFAULTS), s, { latency: Object.assign({}, DEFAULTS.latency, s.latency) });
    } catch (e) { /* fall through to defaults */ }
    return clone(DEFAULTS);
  }
  const settings = load();
  // Walking is always over a song's changes, with the pitch of every note heard.
  settings.source = 'song'; settings.checkPitch = true; settings.countDots = false;
  // The written exercise is the same in every bar: a quarter note on every beat, two half notes, or one whole note
  // (settings.notesPer: 4, 2 or 1). What is judged is which notes you choose. A 3/4 bar has no two equal notes, so
  // there both 2 and 1 give one dotted half.
  const WALK = { dotted: false, triplets: false, syncopation: false, restPct: 0, phrase: 'loop' }; // 'loop' is the one phrase shape that never ties over a barline
  const notesPer = () => ([1, 2].includes(settings.notesPer) ? settings.notesPer : 4);
  const walkSettings = (meter) => {
    const n = notesPer(), three = meter && meter !== '4/4';
    return Object.assign({}, settings, WALK, { durations: { w: n === 1 && !three, h: n === 2 || (n === 1 && three), q: n === 4, 8: false, 16: false }, dotted: n < 4 && !!three });
  };
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) { /* private mode */ } };

  let pattern = null;
  let geom = [];
  let review = null; // what the notation overlays after a take
  let run = null;
  let takes = [];
  let lastTake = null;
  let lastStep = null; // the last finished step-mode line, kept so it can be played again: { pat, step: { notes }, input }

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
      o.textContent = song.drill ? '★ Chord drill: the chords you still have to learn' : `${song.title} (${song.key.replace('-', 'm')})`;
      if (song.drill) $('song').prepend(o); else $('song').append(o);
    }
    $('song').onchange = () => { settings.song = $('song').value; changed(true); };
    // The drill is drawn as a strip of slash notes, one per beat that has a note, with its rule's mark above it.
    // Under it is the list of rules, mark and name, in a box that scrolls: tap a note, then its rule. See drawRules().
    {
      const strip = document.createElement('div'), cap = document.createElement('p'), list = document.createElement('div');
      strip.id = 'rule-strip'; cap.id = 'rule-cap'; cap.className = 'rule-cap'; cap.setAttribute('role', 'status');
      list.id = 'rule-list'; list.className = 'rule-list'; list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Rules');
      let group = '';
      RP.walking.RULES.forEach(([code, , g]) => {
        if (g && g !== group) { group = g; const h = document.createElement('div'); h.className = 'rule-group'; h.textContent = g; list.append(h); }
        const b = document.createElement('button'), m = document.createElement('span'), t = document.createElement('span');
        b.type = 'button'; b.className = 'rule-item'; b.dataset.v = code; m.className = 'rule-item-mark'; m.innerHTML = ruleIcon(code); t.textContent = ruleName(code);
        b.append(m, t);
        // With a note selected, the rule goes to that note (which stays selected). With none, the rule itself is
        // selected and every note tapped after that gets it; tapping it again lets go of it.
        b.onclick = () => { if (picked >= 0) { applyRule(picked, code); return; } brush = brush === code ? null : code; syncDrill(); };
        list.append(b);
      });
      const legend = document.createElement('div'), seg = document.createElement('div'), lab = document.createElement('span');
      legend.id = 'rule-legend'; legend.className = 'rule-short-row'; lab.textContent = 'Rule for beat 2 of 2-chord bars';
      legend.title = 'When a bar has two chords, each chord gets two notes. The first uses Beat 1\'s rule; the second uses the rule of the beat chosen here.';
      seg.id = 'short-seg'; seg.className = 'seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', lab.textContent);
      [2, 4].forEach((v) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.v = v; b.textContent = 'Beat ' + v; b.onclick = () => { const n = RP.walking.barsIn(settings.rules); for (let k = 0; k < n; k++) settings.rules[4 * n + k] = 's' + v; changed(false); }; seg.append(b); });
      legend.append(lab, seg);
      $('rule-row').append(strip, legend, cap, list);
    }
    // One bar, two or four. Going to two starts the second bar as a copy of the first. Going to four starts bars 3
    // and 4 as bars 1 and 2 with every up and down swapped (above for below, and so on), so a line that climbs for
    // two bars comes back down for two. Going to fewer keeps the first bars.
    $('drill-bars').querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        const want = +b.dataset.v, r = RP.walking.cleanRules(settings.rules), have = RP.walking.barsIn(r);
        if (want === have) return;
        const c = RP.walking.codes(r), sh = r.slice(have * 4);
        let nc, ns;
        if (want < have) { nc = c.slice(0, want * 4); ns = sh.slice(0, want); }
        else {
          const two = have === 1 ? c.concat(c) : c, s2 = have === 1 ? [sh[0], sh[0]] : sh;
          nc = want === 2 ? two : two.concat(RP.walking.flipRules(two)); ns = want === 2 ? s2 : s2.concat(s2);
        }
        settings.rules = nc.concat(ns);
        changed(false);
      };
    });
    $('drill').onchange = () => { const per = notesPer(); pickDrill($('drill').value); changed(per !== notesPer()); };
    $('drill-name').oninput = () => { nameTyped = true; };
    $('drill-save-new').onclick = saveDrillAsNew;
    $('drill-update').onclick = updateDrill;
    $('drill-reset').onclick = resetDrill;
    $('drill-delete').onclick = deleteDrill;
    $('btn-random-song').onclick = () => {
      settings.song = TUNES[Math.floor(Math.random() * TUNES.length)].title;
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

    // Notes per bar: applies to every bar, and writes a new exercise.
    $('per-seg').querySelectorAll('button').forEach((b) => { b.onclick = () => { if (+b.dataset.v === notesPer()) return; settings.notesPer = +b.dataset.v; changed(true); }; });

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
    $('drum-vol').oninput = () => { settings.drumVol = +$('drum-vol').value; changed(false); };
    $('click-mode').querySelectorAll('button').forEach((b) => {
      b.onclick = () => { settings.clickMode = b.dataset.v; changed(false); };
    });
    $('listen-tone').querySelectorAll('button').forEach((b) => {
      b.onclick = () => { settings.listenTone = b.dataset.v; changed(false); };
    });
    $('auto-next').onchange = () => { settings.autoNext = $('auto-next').checked; changed(false); };
    $('step-playback').onchange = () => { settings.stepPlayback = $('step-playback').checked; changed(false); };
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
    $('chord-vol').oninput = () => { settings.backingVol = +$('chord-vol').value; changed(false); };
    $('lead-vol').oninput = () => { settings.leadVol = +$('lead-vol').value; changed(false); };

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
    $('btn-record').onclick = () => record(false);
    $('btn-again').onclick = () => record(true);
    $('btn-stop').onclick = stop;
    $('btn-calibrate').onclick = () => calibrate(false);
    $('btn-loopback').onclick = () => calibrate(true);
    $('btn-replay').onclick = () => replay(false);
    $('btn-heard').onclick = () => replay(true);
    $('btn-save-audio').onclick = saveAudio;
    $('btn-latency-take').onclick = latencyFromTake;
    $('step-back').onclick = stepBack;
    $('step-again').onclick = stepReplay;
    $('metronome-top').onchange = () => { settings.metronome = $('metronome-top').checked; changed(false); };
    $('drums').onchange = () => { settings.drums = $('drums').checked; changed(false); if (settings.drums) RP.audio.drumsReady(settings.tempo).catch(() => {}); };
    $('step-mode').onchange = () => { stop(); settings.stepMode = $('step-mode').checked; changed(false); };
    $('judge-timing').onchange = () => { settings.judgeTiming = $('judge-timing').checked; changed(false); if (lastTake && review) { review.noLane = !settings.judgeTiming; draw(); showReport(lastTake); } };
    // Controls and buttons that only matter when timing is judged.
    [$('check-length').closest('label'), $('tol').closest('.field'), $('min-hold-field'), $('btn-latency-take'), $('takes')].forEach((el) => { if (el) el.classList.add('timing-only'); });
    $('check-length').onchange = () => { settings.checkLength = $('check-length').checked; changed(false); };
    $('min-hold').oninput = () => { settings.minHold = +$('min-hold').value; changed(false); };
  }

  function markCustom() { settings.level = 'custom'; }

  function changed(regenerate) {
    save();
    syncUI();
    if (regenerate) newPattern();
  }

  // Drills: the built-in ones, with any name or rules saved over them, followed by the ones made here.
  function allDrills() {
    const edits = settings.drillEdits || {};
    const built = RP.walking.DRILLS.map((d) => {
      const e = edits[d.id];
      return Object.assign({}, d, { builtin: true, edited: !!e }, e ? { name: e.name || d.name } : {}, e && !d.special ? { rules: RP.walking.cleanRules(e.rules) } : {});
    });
    return built.concat((settings.customDrills || []).map((d) => ({ id: d.id, name: d.name, rules: RP.walking.cleanRules(d.rules), custom: true })));
  }
  const currentDrill = () => { const list = allDrills(); return list.find((d) => d.id === settings.drill) || list[0]; };
  const rulesChanged = (d) => !d.special && !d.random && settings.rules.join() !== RP.walking.cleanRules(d.rules).join();
  let nameTyped = false; // a name typed into the box is kept until a drill is picked or saved

  function saveDrillAsNew() {
    const names = allDrills().map((d) => d.name);
    let name = $('drill-name').value.trim() || 'My drill';
    if (names.includes(name)) { let k = 2; while (names.includes(`${name} (${k})`)) k++; name = `${name} (${k})`; }
    const d = { id: 'c' + Date.now().toString(36), name, rules: settings.rules.slice() };
    settings.customDrills.push(d); settings.drill = d.id; nameTyped = false;
    changed(false); setStatus(`Saved “${name}” as a new drill.`);
  }
  function updateDrill() {
    const d = currentDrill(), name = $('drill-name').value.trim() || d.name;
    if (d.custom) { const c = settings.customDrills.find((x) => x.id === d.id); c.name = name; c.rules = settings.rules.slice(); }
    else settings.drillEdits[d.id] = { name, rules: settings.rules.slice() };
    nameTyped = false;
    changed(false); setStatus(`Updated “${name}”.`);
  }
  function resetDrill() {
    delete settings.drillEdits[currentDrill().id];
    settings.rules = currentDrill().rules.slice(); nameTyped = false;
    changed(false); setStatus('Put back as it came.');
  }
  function deleteDrill() {
    const d = currentDrill();
    if (!d.custom || !window.confirm(`Delete the drill “${d.name}”?`)) return;
    settings.customDrills = settings.customDrills.filter((x) => x.id !== d.id);
    settings.drill = 'free'; settings.rules = currentDrill().rules.slice(); nameTyped = false;
    changed(false); setStatus('Drill deleted.');
  }

  // The drill builder. brush is the rule chip that is selected (null for none); picked is a note tapped while no chip
  // was selected. Under the strip is one switch for the whole drill: when a bar has two chords, the second note of
  // each chord uses the rule of Beat 2 or of Beat 4 (the default). Neither is lit for an older drill that used Beat 3
  // or a different beat in each bar; picking one sets every bar. Tapping a note with a chip selected gives it that rule; tapping a chip
  // with a note picked gives that note the rule, and the chip stays selected for the next notes.
  const DEGREE = { 1: 'root', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh' };
  const SLASH = '<line x1="4" y1="30" x2="14" y2="20" stroke="currentColor" stroke-width="5"/><line x1="15" y1="22" x2="15" y2="2" stroke="currentColor" stroke-width="1.5"/>';
  const HOLLOW = '<polygon points="2,31 6,31 16,21 16,19 12,19 2,29" fill="none" stroke="currentColor" stroke-width="1.5"/>';
  const GLYPH = { 4: SLASH, 2: HOLLOW + '<line x1="16" y1="20" x2="16" y2="2" stroke="currentColor" stroke-width="1.5"/>', 1: HOLLOW };
  const ruleMark = (r) => RP.walking.markOf(r) || r; // the mark as text, for where a drawing cannot go
  const ruleIcon = (r) => RP.icons.svg(r, 16); // the rule's icon: the same drawing the score puts over the beat
  const ruleName = (r) => (r === 'any' ? 'anything' : DEGREE[r] ? 'the ' + DEGREE[r] : (RP.walking.RULES.find((x) => x[0] === r) || [0, r])[1]);
  let brush = null, picked = -1, shownPick = -1;
  function applyRule(i, code) { settings.rules[i] = code; changed(false); }
  function drawRules(d, nBars, shorts) {
    const per = notesPer(), off = !!d.special, strip = $('rule-strip');
    if (picked >= nBars * 4 || off) picked = -1;
    strip.className = 'rule-strip b' + nBars + (off ? ' off' : ''); strip.innerHTML = '';
    for (let bar = 0; bar < nBars; bar++) {
      const box = document.createElement('div'); box.className = 'rule-bar'; box.style.gridTemplateColumns = `repeat(${per}, minmax(0, 1fr))`;
      if (nBars > 1) { const lab = document.createElement('span'); lab.className = 'rule-bar-lab'; lab.textContent = 'Bar ' + (bar + 1); box.append(lab); }
      for (let k = 0; k < 4; k += 4 / per) {
        const i = bar * 4 + k, r = settings.rules[i] || 'any', cell = document.createElement('div'), n = document.createElement('button');
        cell.className = 'rule-cell';
        n.type = 'button'; n.className = 'rule-note' + (i === picked ? ' sel' : ''); n.disabled = off;
        n.setAttribute('aria-label', `Bar ${bar + 1}, beat ${k + 1}: ${ruleName(r)}`);
        n.innerHTML = `<span class="rule-mark">${ruleIcon(r)}</span><svg width="19" height="30" viewBox="0 0 22 34" aria-hidden="true">${GLYPH[per]}</svg>`;
        n.onclick = () => { if (brush) applyRule(i, brush); else { picked = picked === i ? -1 : i; syncDrill(); } };
        if (brush) n.classList.add('paint');
        cell.append(n);
        box.append(cell);
      }
      strip.append(box);
    }
    const list = $('rule-list'), cur = !brush && picked >= 0 ? settings.rules[picked] || 'any' : null;
    list.classList.toggle('off', off);
    list.querySelectorAll('.rule-item').forEach((b) => {
      b.disabled = off; b.classList.toggle('active', brush === b.dataset.v); b.classList.toggle('current', cur === b.dataset.v);
      b.setAttribute('aria-pressed', brush === b.dataset.v || cur === b.dataset.v ? 'true' : 'false');
    });
    // Selecting a note brings its rule into view in the list (the list alone scrolls, not the page).
    if (picked !== shownPick) {
      shownPick = picked;
      const row = cur && list.querySelector('.rule-item.current');
      if (row) { const top = row.offsetTop - list.offsetTop; if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, top - list.clientHeight / 2 + row.offsetHeight / 2); }
    }
    $('rule-legend').classList.toggle('hidden', per !== 4 || off);
    $('short-seg').querySelectorAll('button').forEach((b) => b.classList.toggle('active', shorts.slice(0, nBars).every((x) => (x === undefined ? 3 : x) === +b.dataset.v - 1)));
    const at = (i) => `Bar ${Math.floor(i / 4) + 1} beat ${i % 4 + 1}`;
    $('rule-cap').innerHTML = off ? '' : brush ? `${ruleIcon(brush)} ${ruleName(brush)}: tap every note that should use it. Tap the rule again when done.`
        : picked >= 0 ? `${at(picked)} is selected. Tap its rule below.`
          : 'Tap a note, then tap its rule below.';
  }

  function syncDrill() {
    if (!Array.isArray(settings.customDrills)) settings.customDrills = [];
    if (!settings.drillEdits || typeof settings.drillEdits !== 'object') settings.drillEdits = {};
    const list = allDrills(), d = list.find((x) => x.id === settings.drill) || list[0];
    settings.drill = d.id;
    settings.rules = RP.walking.cleanRules(Array.isArray(settings.rules) && settings.rules.length >= 4 ? settings.rules : d.rules);
    const sel = $('drill'); sel.innerHTML = '';
    list.forEach((x) => { const o = document.createElement('option'); o.value = x.id; o.textContent = x.name; sel.append(o); });
    sel.value = d.id;
    const nBars = RP.walking.barsIn(settings.rules), shorts = RP.walking.shortBoxes(settings.rules);
    drawRules(d, nBars, shorts);
    $('drill-bars').querySelectorAll('button').forEach((b) => { b.classList.toggle('active', +b.dataset.v === nBars); b.disabled = !!d.special; });
    if (!nameTyped) $('drill-name').value = d.name;
    $('drill-delete').classList.toggle('hidden', !d.custom);
    $('drill-reset').classList.toggle('hidden', !(d.builtin && d.edited));
    $('drill-hint').textContent = (d.special ? d.hint : '') // the strip shows the rules; the long description in words is no longer written out
      + (settings.stepMode && d.special ? ' Step mode checks one beat at a time, so it cannot be used with this drill.' : '')
      + (rulesChanged(d) ? ' These boxes differ from the saved drill: use Save as new or Update to keep them.' : '')
;
    // Step mode judges each note as it is played, but a chromatic rule depends on the note after it and a target
    // rule on the first note of the next chord.
    // When the box that later note falls in names one degree (say 3), the note is known in advance and there is nothing
    // to warn about. A target is always in box 1. The very next note is in the next box, or, when a bar holds several
    // chords or three beats, in one of the others listed here.
    const R = RP.walking.codes(settings.rules), firsts = Array.from({ length: R.length / 4 }, (_, k) => 4 * k), fixed = (k) => /^[1-7]$/.test(R[k]);
    const nextOf = (i) => { const b = i - (i % 4), x = i % 4, sh = shorts[b / 4]; return x === 3 ? firsts : [b + x + 1, b + sh].filter((k) => k > i && k < b + 4).concat(x === 0 || sh === x ? firsts : []); };
    const ahead = d.special ? [] : R.map((r, i) => ((RP.walking.isTarget(r) && !firsts.every(fixed)) || (RP.walking.isLead(r) && !nextOf(i).every(fixed)) ? i : -1)).filter((i) => i >= 0);
    const warn = settings.stepMode && ahead.length > 0;
    $('step-warn').classList.toggle('hidden', !warn);
    if (warn) {
      const names = ahead.map((i) => (R.length > 4 ? `bar ${Math.floor(i / 4) + 1} box ${i % 4 + 1}` : `box ${i % 4 + 1}`));
      const listed = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
      const boxes = listed[0].toUpperCase() + listed.slice(1) + (names.length === 1 ? ' depends' : ' depend');
      $('step-warn').textContent = `Warning: ${boxes} on a note that comes later (the next note, or the target), and in step mode that note has not been played yet. `
        + 'So an approach note cannot really be judged when you play it: it is only checked for leading to some note that would fit there, '
        + 'and you must then land on that note. To have it judged properly, turn Step mode off and record a take.';
    }
  }

  function syncUI() {
    syncDrill();
    $('judge-timing').checked = !!settings.judgeTiming;
    $('step-mode').checked = !!settings.stepMode;
    document.body.classList.toggle('no-timing', !settings.judgeTiming);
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
    $('per-seg').querySelectorAll('button').forEach((b) => b.classList.toggle('active', +b.dataset.v === notesPer()));
    const custom = settings.tempoCustom || !TEMPOS.includes(settings.tempo);
    $('tempo-seg').querySelectorAll('button').forEach((b) =>
      b.classList.toggle('active', custom ? b.dataset.v === 'custom' : +b.dataset.v === settings.tempo));
    $('tempo').disabled = !custom;
    $('tempo').value = custom ? settings.tempo : settings.customTempo || settings.tempo;
    $('count-dots').checked = settings.countDots;
    $('show-cursor').checked = settings.showCursor;
    $('view').value = settings.view;
    $('click-vol').value = settings.clickVol;
    $('drum-vol').value = settings.drumVol; $('drum-vol-out').textContent = settings.drumVol + '%'; RP.audio.setDrumVolume(settings.drumVol / 100);
    $('click-mode').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === settings.clickMode));
    $('listen-tone').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === settings.listenTone));
    $('auto-next').checked = !!settings.autoNext;
    $('step-playback').checked = settings.stepPlayback !== false;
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
    $('chord-vol').value = settings.backingVol; $('chord-vol-out').textContent = settings.backingVol + '%';
    if (!(settings.leadVol >= 0)) settings.leadVol = 100;
    $('lead-vol').value = settings.leadVol; $('lead-vol-out').textContent = settings.leadVol + '%';
    RP.audio.setBackingVolume(settings.backingVol / 100);
    document.querySelector('label[for=tempo]').textContent = !songMode && settings.meter === '6/8' ? '♩. =' : '♩ =';
    $('inputs').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === settings.input));
    $('metronome').checked = settings.metronome;
    $('metronome-top').checked = settings.metronome; $('drums').checked = !!settings.drums;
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

  // Keep the screen on while something is running (a take, step mode, Listen or a playback), so a phone does not
  // dim or lock in the middle of a line. The browser drops the lock whenever the page is hidden, so it is asked for
  // again when the page comes back. Needs https or localhost; where it is refused, nothing else changes.
  let wakeLock = null, wakeWanted = false;
  function keepAwake(on) {
    wakeWanted = on;
    if (!('wakeLock' in navigator)) return;
    if (on && !wakeLock && document.visibilityState === 'visible') {
      navigator.wakeLock.request('screen').then((lock) => {
        if (!wakeWanted) { lock.release().catch(() => {}); return; }
        wakeLock = lock;
        lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
      }).catch(() => {});
    } else if (!on && wakeLock) {
      const lock = wakeLock; wakeLock = null;
      lock.release().catch(() => {});
    }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wakeWanted) keepAwake(true); });

  function setButtons() {
    keepAwake(!!run);
    $('btn-stop').disabled = !run;
    $('btn-listen').classList.toggle('active', !!run && run.mode === 'listen');
    $('btn-record').classList.toggle('active', !!run && (run.mode === 'record' || run.mode === 'calibrate' || run.mode === 'step'));
    $('step-back').classList.toggle('hidden', !(run && run.mode === 'step'));
    $('step-again').classList.toggle('hidden', !(lastStep && lastStep.pat === pattern && !run));
  }

  /* ---------------- pattern ---------------- */

  function newPattern() {
    stop();
    const songMode = settings.source === 'song' && SONGS.length > 0;
    try {
      excerpt = songMode ? (currentSong().drill ? drillExcerpt(currentSong()) : songExcerpt(currentSong())) : null;
      pattern = songMode ? RP.rhythm.generateFromSong(excerpt.song, walkSettings(excerpt.song.meter)) : RP.rhythm.generate(walkSettings());
    } catch (err) {
      setStatus(err.message, true);
      return;
    }
    review = null;
    takes = [];
    lastTake = null; lastStep = null; setButtons();
    $('take-bar').classList.add('hidden');
    setStatus('');
    // The song picker already names the tune; all that is shown beside it is which bars of the form are on screen.
    $('song-range').textContent = !songMode ? '' : currentSong().drill ? drillText(excerpt.song) : rangeText(excerpt.range, currentSong().bars.length);
    draw();
  }

  // A round of the chord drill: as many bars as the Bars setting says (8 for "all"), one chord each, picked by
  // RP.chords.round from where every chord stands.
  function drillExcerpt(song) {
    const it = planActive(), only = it && it.kind === 'drill' ? { only: it.keys } : undefined;
    const bars = RP.chords.round(TUNES, settings.songBars || 8, only).map((b, i) => Object.assign({}, b, { no: i + 1 }));
    return { song: Object.assign({}, song, { bars }), range: null };
  }
  function drillText(song) {
    // Counted by root and notes: C7 and C7♭9 are the same chord here, under two of its symbols.
    const names = [...new Set(song.bars.map((b) => RP.chords.keyOf(b.ch[0][2], b.ch[0][3])))];
    return `${names.length} chord${names.length === 1 ? '' : 's'} in ${song.bars.length} bars`;
  }
  // The chord drill, when a chord is missed: the same chord comes back two bars on (three, if it is already
  // there), in place of whatever was there, so it is met again after something else while the answer is fresh.
  function drillRequeue(pat, m) {
    const units = pat.meter.units, at = (bar) => (pat.chords || []).find((c) => Math.abs(c.start - bar * units) < 1e-6), src = at(m);
    if (!src) return false;
    for (const t of [m + 2, m + 3]) {
      const dst = at(t);
      if (!dst || t >= pat.measures) continue;
      if (dst.root === src.root && dst.tones.join() === src.tones.join()) return false; // already coming
      dst.label = src.label; dst.root = src.root; dst.tones = src.tones;
      pat.events.forEach((e) => { if (e.measure === t) { e.root = src.root; e.tones = src.tones; } });
      return true;
    }
    return false;
  }

  // A run of settings.songBars bars starting on a phrase (bar 1, 5, 9…, in
  // 3/4 as well), wrapping to the top of the form if it runs past the end.
  let excerpt = null;
  function songExcerpt(song) {
    const len = song.bars.length;
    const numbered = song.bars.map((b, i) => Object.assign({}, b, { no: i + 1 }));
    const n = settings.songBars;
    if (!n) return { song: Object.assign({}, song, { bars: numbered }), range: null };
    // Four-bar phrases in every meter: the waltzes here are built in fours too (sections every 8 or 16 bars), and
    // starting on bar 4 or 7 put the section marks, which begin a new line, in the middle of a row.
    const group = 4;
    const loop = planActive(), fixed = loop && loop.kind === 'loop' && loop.song === song.title;
    const start = fixed ? loop.start % len : group * Math.floor(Math.random() * Math.ceil(len / group));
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
  const deskMQ = window.matchMedia('(min-width: 1200px)'); // matches the stylesheet's desktop layout
  function fitScore() {
    const wrap = $('paper-wrap');
    const header = document.querySelector('.app-header').offsetHeight;
    document.documentElement.style.setProperty('--header-h', header + 'px'); // for the settings strip
    // Side by side, the score is pinned under the header; in one column it sits wherever the page puts it.
    const top = deskMQ.matches ? header + 20 : wrap.getBoundingClientRect().top + window.scrollY;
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
    // opts.clickMode: 'beats'; 'eighths' also clicks every "&" (quieter; 6/8
    // already clicks eighths); 'backbeat' clicks only beats 2 and 4 (every
    // even beat), like a jazz hi-hat, once the count-in is over.
    const mode = opts.clickMode || 'beats';
    const step = mode === 'eighths' && !m.compound ? 2 : m.click;
    const countUnits = opts.countIn * m.units;
    const clicks = [];
    for (let u = 0; t0 + sw(u) * spu < clicksUntil - 1e-6; u += step) {
      const inBar = u % m.units;
      if (mode === 'backbeat' && u >= countUnits && (inBar % m.beat !== 0 || Math.floor(inBar / m.beat) % 2 === 0)) continue;
      const level = mode === 'backbeat' && u >= countUnits ? 1 : inBar === 0 ? 2 : inBar % m.beat === 0 ? 1 : 0;
      RP.audio.click(audio.out, t0 + sw(u) * spu, level);
      clicks.push({ t: t0 + sw(u) * spu, level });
    }
    // Drums from bar 1 to the end, in 4/4 (the loops are in four); the count-in stays clicks.
    const drummed = !!opts.drums && !m.compound && m.units / m.beat === 4 && RP.audio.drums(audio.out, tempo, start, end);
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
      // The rhythm itself, on every slash: the chord tone picked under "Listen
      // plays" (the root by default), in the octave E3–E♭4.
      if (opts.patternAudio) for (const e of notes) {
        const pc = e.root + chordTone(e, settings.listenTone);
        RP.audio.tone(piano, 52 + ((pc - 4 + 24) % 12), noteAt(e), (noteEnd(e) - noteAt(e)) * 0.9, 0.32);
      }
    }
    const unitAt = (t) => RP.rhythm.unswingUnits((t - start) / spu, m, swing); // time → written position
    return { t0, start, end, spu, tempo, swing, countIn: opts.countIn, noteAt, noteEnd, unitAt, clicks, drums: drummed };
  }

  // Semitones above the root for the chord tone to play on a note. Songs give
  // each chord its 3rd and 5th; exercises have roots only, so they use a major
  // triad.
  function chordTone(e, which) {
    // Triads: a random 1, 3 or 5 for each note, picked once per pattern so
    // Listen, the take and its playback all play the same line.
    if (which === 'triad') {
      if (!e.triadPick) e.triadPick = ['root', '3', '5'][Math.floor(Math.random() * 3)];
      which = e.triadPick;
    }
    const t = e.tones || [];
    if (which === '3') return t.length ? t[0] : 4;
    if (which === '5') return t.length > 1 ? t[1] : 7;
    return 0;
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

  function moveCursor(i, always) {
    const cur = $('cursor');
    const g = geom[i];
    if (!g) { cur.classList.add('hidden'); return; }
    follow(g); // the page still scrolls along with the music when the cursor is hidden
    if (!settings.showCursor && !always) { cur.classList.add('hidden'); return; }
    const paper = $('paper');
    cur.style.left = (paper.offsetLeft + g.x - 7) + 'px';
    cur.style.top = (paper.offsetTop + 10 + g.top - 14) + 'px';
    cur.style.width = (g.w + 14) + 'px';
    cur.style.height = (g.bottom - g.top + 28) + 'px';
    cur.classList.remove('hidden');
  }

  function clearOverlay() {
    $('cursor').classList.add('hidden');
    $('count').classList.add('hidden');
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
      setStatus('The piano samples couldn’t load, so there’s no piano sound. Open the app through its local server: http://localhost:4181', true);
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
    if (r.mode === 'step') RP.audio.onMicBlock(null);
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
      // Let the status paint first. Then, with Playback ticked, the take is played back straight away: the recording
      // itself with the piano holding the chords, the same as the Play back take button. Only a microphone take has
      // a recording, and one in which nothing was heard is not worth playing.
      setTimeout(() => {
        const before = lastTake;
        analyzeTake(r);
        const t = lastTake;
        if (t && t !== before && settings.stepPlayback !== false && t.input === 'mic' && t.capture && t.played && t.played.length && !run) { setStatus('Playing your take back.'); replay(false); }
      }, 30);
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

  // A typed letter has no octave. The first note goes in the lowest octave of the range; each one after that goes
  // in the octave closest to the note before it, inside the range.
  function typedMidi(pc) {
    const st = run.mode === 'step' ? run.step.notes : null;
    const prev = st ? (st.length ? st[st.length - 1] - 12 : null) : (run.lastTyped === undefined ? null : run.lastTyped);
    let m;
    if (prev === null) { m = TYPE_LOW; while (((m % 12) + 12) % 12 !== pc) m++; }
    else { m = prev + ((((pc - prev) % 12) + 12 + 6) % 12) - 6; if (m < TYPE_LOW) m += 12; if (m > TYPE_HIGH) m -= 12; }
    run.lastTyped = m;
    return m;
  }

  // Typing a note starts it (midi: its sounding pitch; key: which key, so letting go of that key ends it).
  function tap(perfMs, midi, key) {
    const step = run && run.mode === 'step' && run.input === 'keys';
    if (!step && !capturing('keys')) return;
    try { if (run.audio && run.audio.out) RP.audio.lead(run.audio.out, midi + 12, RP.audio.getCtx().currentTime + 0.01, 0.5, 0.09 * leadGain()); } catch (e) { /* no sound is not a reason to lose the note */ }
    if (step) { stepNote(midi); return; }
    run.played.push({ t: RP.audio.perfToCtx(perfMs), end: null, key, midi });
  }

  function release(perfMs, key) {
    if (!capturing('keys')) return;
    const p = run.played.slice().reverse().find((x) => x.key === key && x.end === null);
    if (p) p.end = RP.audio.perfToCtx(perfMs);
  }

  RP.audio.onMidi((t, note, on) => {
    if (run && run.mode === 'step' && run.input === 'midi') { if (on) stepNote(note); return; }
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
        // Read over the note and told apart from a string still ringing (see RP.analysis.pitchOver).
        pitch: withPitch ? RP.analysis.pitchOver(cap.samples, cap.sr, t, i + 1 < ons.length ? ons[i + 1] : undefined) : null,
      }));
      // A note whose octave the reader is unsure of goes in the octave nearest the few notes before it.
      const placed = [];
      played.forEach((p) => { p.midi = p.pitch ? RP.analysis.placeOctave(p.pitch.midi, p.pitch.octSure, placed) : null; if (p.midi !== null) placed.push(p.midi); delete p.pitch; });
      // A second note a tenth away at the same attack, for the beats that ask for a double stop (only they use it).
      if (withPitch && RP.walking.codes(RP.walking.cleanRules(settings.rules)).includes('d10')) played.forEach((p, i) => { if (p.midi !== null) p.two = RP.analysis.tenthOver(cap.samples, cap.sr, ons[i], p.midi); });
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

  /* ---------------- step mode ---------------- */

  // No tempo. The cursor waits on a beat until a note that fits that beat's rule is played, then moves on.
  function stepBegin() {
    const c = RP.audio.getCtx();
    lastStep = null;
    run = { mode: 'step', audio: RP.audio.startRun(false), pat: pattern, input: settings.input, played: [], step: { notes: [], uppers: [], pending: null, wrong: 0, chord: null, since: null, tries: 0, redo: false } };
    review = { notes: {}, extras: [], noLane: true, pitch: {}, sharp: /^(G|D|A|E|B|F♯|F#|C♯|C#)(?![♭b])/.test(currentSong().key || '') };
    $('walk-report').innerHTML = '';
    followTop = null;
    fitScore();
    $('paper-wrap').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    setButtons();
    if (run.input === 'mic') {
      const live = RP.analysis.liveListener(c.sampleRate, settings.sensitivity);
      // On a beat that asks for a double stop the listener also looks for the second note (and takes a little longer).
      RP.audio.onMicBlock((t, data) => {
        if (!run || run.mode !== 'step') return;
        live.push(data, t, RP.walking.wantsDouble(run.pat, run.step.notes.length, settings.rules)).forEach((n) => {
          if (!run || run.mode !== 'step') return;
          const low = Math.round(RP.analysis.placeOctave(n.midi, n.octSure, run.step.notes.map((m) => m - 12)));
          stepNote(low, n.upper === undefined ? undefined : low + Math.round(n.upper - n.midi));
        });
      });
    }
    RP.audio.leadReady(); // the Lead voice for the notes played; the piano stands in until it has loaded
    setStatus('Step mode: play the first note. Take as long as you like.');
    stepShow();
  }

  const stepEvents = (pat) => pat.events.filter((e) => !e.rest && !e.tie);

  // Drawing the score is the slow part of handling a note (tens of milliseconds for a full page of bars), so it is
  // not done inside the note's own handler. It is put off to the next frame, and several notes arriving close
  // together share one redraw. The timer is there because a hidden page gets no animation frames.
  let paintQueued = false;
  function stepPaintSoon() {
    if (paintQueued) return;
    paintQueued = true;
    const go = () => { if (!paintQueued) return; paintQueued = false; stepPaint(); };
    requestAnimationFrame(go); setTimeout(go, 80);
  }
  function stepPaint() {
    if (!run || run.mode !== 'step') return;
    draw();
    const e = stepEvents(run.pat)[run.step.notes.length];
    if (e) moveCursor(e.index, true);
  }

  // Redraw (soon), put the cursor on the beat that is waiting, and sound its chord when the chord is new.
  function stepShow() {
    if (!run || run.mode !== 'step') return;
    // Over the bar being played, each beat shows the mark of the box it uses: the same mark as in the drill builder
    // and the rule list, nothing else (a bar with two chords takes box 1 and then the box chosen for beat 2 of
    // two-chord bars, for each chord).
    review.hints = RP.walking.barHints(run.pat, run.step.notes.length, settings.rules).map((h) => { const he = run.pat.events[h.index]; return { measure: he.measure, pos: he.pos, text: h.text, rule: h.rule }; });
    // The chord coming up after this bar, when its first beat has to be one degree: that box's mark with a 🎯, so an
    // approach note knows where it is going. Inside the bar being played the beat already carries its mark.
    const tg = RP.walking.upcomingTarget(run.pat, run.step.notes.length, settings.rules), te = tg && run.pat.events[tg.index];
    review.target = tg && !review.hints.some((h) => h.measure === te.measure && h.pos === te.pos) ? { measure: te.measure, pos: te.pos, text: '🎯' + tg.mark, rule: tg.rule } : null;
    stepPaintSoon();
    const st = run.step, e = stepEvents(run.pat)[st.notes.length];
    if (!e) return;
    const ch = (run.pat.chords || []).filter((x) => x.start <= e.start + 1e-6).pop();
    if (ch && ch !== st.chord && settings.hearChords && ch.root !== null && ch.root !== undefined) {
      const when = Math.max(RP.audio.getCtx().currentTime + 0.03, (st.busyUntil || 0) + 0.1);
      RP.audio.tone(run.audio.out, 40 + ((ch.root - 4 + 12) % 12), when, 1.8, 0.1 * chordGain());
      for (const iv of ch.tones || []) RP.audio.tone(run.audio.out, 55 + ((ch.root + iv - 7 + 24) % 12), when, 1.8, 0.05 * chordGain());
    }
    st.chord = ch || null;
  }

  // The Chords and Lead sliders, as a multiplier (100% = 1). Listen and take playback go through the backing bus,
  // which the Chords slider sets directly; step mode's own chords and the lead are scaled here.
  const chordGain = () => (settings.backingVol >= 0 ? settings.backingVol : 100) / 100, leadGain = () => (settings.leadVol >= 0 ? settings.leadVol : 100) / 100;
  // The chord sounding at an event.
  // Is event i the first note of its chord in its bar? (See RP.chords.shows.)
  const firstOfChord = (pat, i) => { const e = pat.events[i], p = pat.events[i - 1]; return !p || p.measure !== e.measure || chordAt(pat, p) !== chordAt(pat, e); };
  const chordAt = (pat, e) => (pat.chords || []).filter((x) => x.start <= e.start + 1e-6).pop() || null;

  // Step mode, once every note has been entered: play the whole line back once at the tempo that is set. Each chord
  // is a piano stab where it starts, the notes are quarter notes on the Lead voice, and a vertical line moves along
  // the score with the note that is sounding. It is a run of its own (mode 'echo'), so Stop and Esc end it.
  // auto: this is the playback that follows a finished line (not Play it again), so with Auto ticked the next
  // exercise starts when it ends, exactly as if Start had been pressed.
  function stepPlayback(r, auto) {
    const st = r.step, evs = stepEvents(r.pat), n = Math.min(evs.length, st.notes.length);
    const c = RP.audio.getCtx(), beat = 60 / (settings.tempo || 80), t0 = c.currentTime + 0.5;
    const newChord = (k) => k === 0 || chordAt(r.pat, evs[k]) !== chordAt(r.pat, evs[k - 1]);
    try {
      for (let k = 0; k < n; k++) {
        const ch = chordAt(r.pat, evs[k]);
        if (newChord(k) && ch && ch.root !== null && ch.root !== undefined) {
          let len = 1; while (k + len < n && !newChord(k + len)) len++;
          RP.audio.tone(r.audio.out, 40 + ((ch.root - 4 + 12) % 12), t0 + k * beat, len * beat, 0.2 * chordGain());
          for (const iv of ch.tones || []) RP.audio.tone(r.audio.out, 55 + ((ch.root + iv - 7 + 24) % 12), t0 + k * beat, len * beat, 0.125 * chordGain());
        }
        RP.audio.lead(r.audio.out, st.notes[k], t0 + k * beat, (k === n - 1 ? 2 : 0.95) * beat, 0.09 * leadGain());
        if (st.uppers && st.uppers[k]) RP.audio.lead(r.audio.out, st.uppers[k], t0 + k * beat, (k === n - 1 ? 2 : 0.95) * beat, 0.07 * leadGain()); // the top note of a double stop
      }
    } catch (e) { /* no sound: the line still moves */ }
    const me = run = { mode: 'echo', audio: r.audio, pat: r.pat, input: r.input };
    setButtons();
    const cur = $('cursor'), paper = $('paper');
    const frame = () => {
      if (run !== me) { cur.classList.remove('line'); return; } // stopped, or something else was started
      const pos = (c.currentTime - (c.outputLatency || 0) - t0) / beat;
      if (pos >= n + 1.2) { run = null; me.audio.stop(); cur.classList.remove('line'); clearOverlay(); setButtons(); if (auto && settings.autoNext && settings.stepMode) record(false); return; }
      const k = Math.min(n - 1, Math.floor(pos));
      if (k >= 0) {
        const g = geom[evs[k].index], g2 = k + 1 < n ? geom[evs[k + 1].index] : null;
        if (g) {
          follow(g);
          const x = g.x + g.w / 2, x2 = g2 && g2.top === g.top ? g2.x + g2.w / 2 : x + (pos < n ? 28 : 0); // glide to the next note on the same line
          cur.classList.add('line');
          cur.style.left = (paper.offsetLeft + x + (x2 - x) * Math.min(1, pos - k) - 1) + 'px';
          cur.style.top = (paper.offsetTop + 10 + g.top - 14) + 'px';
          cur.style.height = (g.bottom - g.top + 28) + 'px';
          cur.classList.remove('hidden');
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // A note has been played (sounding pitch, as a MIDI number).
  // upperSounding: the top note of a double stop, when the microphone heard two notes at once. Typed and MIDI notes
  // come one at a time, so on a double-stop beat the first is kept as the low note and the second completes it.
  function stepNote(sounding, upperSounding) {
    if (!run || run.mode !== 'step') return;
    const st = run.step;
    if (run.input !== 'mic' && upperSounding === undefined && RP.walking.wantsDouble(run.pat, st.notes.length, settings.rules)) {
      if (st.pending === null) { st.pending = sounding; setStatus('Double stop: that is the low note. Now the top note.'); return; }
      let lo = st.pending, hi = sounding; st.pending = null;
      if (run.input === 'keys') hi = lo + 12 + ((((hi - lo) % 12) + 12) % 12); // a typed letter has no octave: put it in the octave above the low note
      else if (hi < lo) { const x = lo; lo = hi; hi = x; }
      sounding = lo; upperSounding = hi;
    }
    const midi = sounding + 12, upper = upperSounding === undefined ? undefined : upperSounding + 12, res = RP.walking.stepCheck(run.pat, st.notes, midi, settings.rules, upper);
    if (!res) return;
    const e = run.pat.events[res.index], two = res.upper !== undefined, name = RP.walking.spell(midi, chordAt(run.pat, e)).name + (two ? ' + ' + RP.walking.spell(res.upper, chordAt(run.pat, e)).name : '');
    const where = `Bar ${barNo(e.measure)}, beat ${Math.floor(e.pos / run.pat.meter.beat) + 1}`;
    review.notes[res.index] = { color: MARK.hit, headColor: !res.ok ? MARK.miss : res.judged ? MARK.hit : '#111', missed: false, u0: 0, u1: 0, tip: `${where}: ${name}${res.label ? ' (' + res.label + ')' : ''} · ${res.why}` };
    review.pitch[res.index] = { midi, text: res.label, want: null, upper: two ? res.upper : null };
    if (!res.ok) {
      if (st.tries === 0) st.firstWrong = (st.firstWrong || 0) + 1;
      st.wrong++; st.tries++;
      // A missed note of the chord: show the chord (the answer, after the attempt), and in the chord drill bring it
      // back two bars on.
      const mi = RP.walking.answerInfo(run.pat, st.notes.length, settings.rules), mch = mi && mi.place !== 'into' && RP.chords.asksChord(mi.rule) ? chordAt(run.pat, e) : null;
      if (mch && (mch.tones || []).length) {
        if (st.tries >= 2) showChordPop(mch); // only after two wrong notes running on the same beat
        // Twice a round at most, so a bad round does not shrink to one chord.
        if (currentSong().drill && settings.source === 'song' && st.requeued !== e.measure && (st.requeues || 0) < 2 && drillRequeue(run.pat, e.measure)) { st.requeued = e.measure; st.requeues = (st.requeues || 0) + 1; }
      }
      setStatus(`${where}: ${name} · ${res.why}. Try another note.`, true);
      stepShow();
      return;
    }
    // Answer speed: the time from the note before being accepted to this one, filed under the chord it belongs to
    // (an approach note under the chord it leads into). The first note and a note taken back are not timed.
    const nowMs = performance.now();
    closeChordPop();
    if (!st.redo) {
      const info = RP.walking.answerInfo(run.pat, st.notes.length, settings.rules), ch = info && info.place !== 'into' && RP.chords.asksChord(info.rule) ? chordAt(run.pat, run.pat.events[info.at]) : null;
      // Chords to work on: right at the first try or not, and how long the answer took (the first note of a go is not timed).
      if (ch) RP.chords.add({ label: ch.label, root: ch.root, tones: ch.tones, noRecall: !RP.chords.shows({ first: firstOfChord(run.pat, info.at), root: info.rule === '1' || (((midi - ch.root) % 12) + 12) % 12 === 0, drill: settings.drill }), ok: st.tries === 0, ms: st.since !== null ? nowMs - st.since : undefined });
    }
    if (st.since !== null && !st.redo && RP.speed) {
      const info = RP.walking.answerInfo(run.pat, st.notes.length, settings.rules), ch = info && chordAt(run.pat, run.pat.events[info.at]);
      if (ch) RP.speed.add({ label: ch.label, rule: info.rule, place: info.place, ms: nowMs - st.since, first: st.tries === 0 });
    }
    st.since = nowMs; st.tries = 0; st.redo = false;
    st.uppers[st.notes.length] = two ? res.upper : null;
    st.notes.push(midi);
    if (res.last) { stepDone(); return; }
    setStatus(`${where}: ${name} · ${res.why}.`);
    stepShow();
  }

  // Take back the last accepted note (and any wrong try showing on the beat after it).
  function stepBack() {
    if (!run || run.mode !== 'step') return;
    const st = run.step, evs = stepEvents(run.pat), cur = evs[st.notes.length];
    if (cur) { delete review.notes[cur.index]; delete review.pitch[cur.index]; }
    if (!st.notes.length) { stepShow(); return; }
    st.notes.pop(); st.uppers.length = st.notes.length; st.pending = null; st.redo = true; st.tries = 0;
    const e = evs[st.notes.length];
    delete review.notes[e.index]; delete review.pitch[e.index];
    setStatus(`Back to bar ${barNo(e.measure)}, beat ${Math.floor(e.pos / run.pat.meter.beat) + 1}. Play it again.`);
    stepShow();
  }

  function stepDone() {
    const r = run, st = r.step;
    run = null;
    RP.audio.onMicBlock(null);
    paintQueued = false;
    clearOverlay();
    if (review) { review.target = null; review.hints = null; }
    draw();
    const play = settings.stepPlayback !== false;
    setStatus(`Done: ${st.notes.length} notes, ${st.wrong === 0 ? 'none of them wrong first' : st.wrong === 1 ? '1 wrong note on the way' : st.wrong + ' wrong notes on the way'}. ${play ? 'Playing it back; press' : 'Press'} Start for another go.`);
    lastStep = { pat: r.pat, step: { notes: st.notes.slice(), uppers: (st.uppers || []).slice() }, input: r.input };
    planPlayed({ ok: st.notes.length - (st.firstWrong || 0), total: st.notes.length });
    drawWeak();
    if (play) { stepPlayback(r, true); return; }
    // Playback is switched off: let the sound go, and with Auto on start the next exercise after a short breath.
    if (r.audio) r.audio.stop();
    setButtons();
    if (settings.autoNext && settings.stepMode) setTimeout(() => { if (!run && settings.autoNext && settings.stepMode) record(false); }, 700);
  }

  // Play the finished step-mode line once more. The first playback's sound was let go when it ended, so this one
  // gets a run of its own.
  function stepReplay() {
    if (run || !lastStep || lastStep.pat !== pattern) return;
    RP.audio.getCtx(); // resume audio while still inside the click
    setStatus('Playing it back again.');
    stepPlayback(Object.assign({}, lastStep, { audio: RP.audio.startRun(false) }));
  }

  /* ---------------- transport ---------------- */

  async function listen() {
    if (!pattern) return;
    stop();
    RP.audio.getCtx(); // resume audio while still inside the click
    if (!await pianoWait()) return;
    if (!pianoProblem) setStatus('Listening…');
    startRun('listen', {
      tempo: settings.tempo, swing: settings.swing, countIn: settings.countIn, metronome: true, patternAudio: true, clickMode: settings.clickMode,
    }, pattern);
  }

  // again: Try again, the same pattern whatever the Random song and New rhythm
  // boxes say.
  async function record(again) {
    // Record can start something new: a random song (with a new rhythm), or a
    // new rhythm on the same song, so you can keep pressing Record.
    const songMode = settings.source === 'song' && SONGS.length > 1, onDrill = settings.source === 'song' && currentSong() && currentSong().drill;
    if (again === true) {
      // keep the pattern
    } else if (onDrill) {
      if (lastTake || lastStep || (review && Object.keys(review.notes || {}).length)) { planOrder(); newPattern(); drawToday(); } // the round on screen has been played: Start makes the next one
    } else if (settings.recNewSong && songMode) {
      const others = TUNES.filter((x) => x.title !== settings.song);
      settings.song = others[Math.floor(Math.random() * others.length)].title;
      save();
      syncUI();
      newPattern();
    } else if (settings.recNewRhythm || (settings.recNewSong && !songMode)) {
      newPattern();
    }
    if (!pattern) return;
    stop();
    cmdStop();
    if (settings.stepMode) {
      if (currentDrill().special) { setStatus('Step mode checks one beat at a time, and this drill is judged a bar at a time. Pick another drill, or turn Step mode off.', true); return; }
    }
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
    if (settings.stepMode) { stepBegin(); return; }
    let noDrums = false;
    if (settings.drums) { try { await RP.audio.drumsReady(settings.tempo); } catch (e) { noDrums = true; } }
    if (noDrums) setStatus('The drum loop could not be loaded, so this take has none.', true);
    else if (!pianoProblem) setStatus(settings.input === 'keys' ? 'Recording — type the notes along after the count-in…' : 'Recording — play along after the count-in…');
    startRun('record', {
      tempo: settings.tempo, swing: settings.swing, countIn: settings.countIn,
      metronome: settings.metronome, drums: settings.drums, patternAudio: settings.hearPattern, chordsAudio: settings.hearChords, clickMode: settings.clickMode, onStart: beginCapture,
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
    // No count-in: your take with the piano holding each chord under it. The piano does not play a note on every
    // beat here (the rhythm app's pattern): that would sit on top of the bass line you are listening back to.
    startRun('review', {
      tempo: take.timing.tempo, swing: take.timing.swing, countIn: 0,
      metronome: !!heard, patternAudio: false, chordsAudio: !heard, backing: !heard,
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

  // After a timed take on the microphone the bass can work two buttons, so the hands stay on the instrument: a D
  // (any octave) presses Again, a G presses Start. The microphone is listened to from a second after the report
  // appears (so the take's last note ringing on is not read) until the next take starts, and not while anything is
  // being played back. A line above the score says so for as long as it is listening.
  let cmdOn = false;
  function cmdStop() {
    if (!cmdOn) return;
    cmdOn = false;
    RP.audio.onMicBlock(null);
    $('cmd-hint').classList.add('hidden');
  }
  function cmdListen() {
    cmdStop();
    if (settings.stepMode || settings.input !== 'mic' || !micOpen) return;
    const c = RP.audio.getCtx(), live = RP.analysis.liveListener(c.sampleRate, settings.sensitivity), from = c.currentTime + 1;
    cmdOn = true;
    $('cmd-hint').classList.remove('hidden');
    RP.audio.onMicBlock((t, data) => {
      if (!cmdOn) return;
      const heard = live.push(data, t, false);
      if (run || c.currentTime < from) return;
      for (const n of heard) {
        const pc = ((Math.round(n.midi) % 12) + 12) % 12;
        if (pc === 2 || pc === 7) { cmdStop(); setStatus(pc === 2 ? 'Heard a D: Again.' : 'Heard a G: Start.'); record(pc === 2); return; }
      }
    });
  }

  function analyzeTake(r) {
    const checkPitch = false; // the rhythm app's root check; here the line is judged by RP.walking
    const played = collectPlayed(r, true, true);
    if (r.input === 'mic' && !played.length) {
      setStatus('Didn’t hear any notes — check the mic (watch the level meter) or raise mic sensitivity.', true);
    } else {
      setStatus('');
    }
    const tm = r.timing;
    const rep = RP.analysis.grade(expectedOf(r.pat, tm), played, {
      tolMs: settings.tolMs, beatSec: tm.spu * r.pat.meter.beat, checkPitch, endT: tm.end,
      checkLength: settings.judgeTiming && settings.checkLength, minHold: settings.minHold / 100,
    });
    Object.assign(rep, { timing: tm, input: r.input, capture: r.capture, played, rawOnsets: r.rawOnsets, pat: r.pat }, feelStats(rep, r.pat, tm));
    const dnow = currentDrill(); // judged on the four boxes as they stand, whether or not they have been saved
    rep.walk = RP.walking.analyse(r.pat, rep.results, dnow.special ? { special: dnow.id, name: dnow.name } : { rules: settings.rules, name: dnow.name + (rulesChanged(dnow) ? ' (changed)' : '') });
    // Chords to work on: every heard beat whose box asked for a note of the chord is filed under that chord
    // (RP.chords). rep.chordMiss lists the chords missed in this take, most missed first, for the report's cards.
    const tally = new Map(), beatAt = new Map(rep.walk.beats.map((b) => [b.index, b]));
    for (const [i, mk] of Object.entries(rep.walk.marks)) {
      const b = beatAt.get(+i), ch = b && chordAt(r.pat, r.pat.events[+i]);
      if (!mk.rule || !RP.chords.asksChord(mk.rule) || !b || b.midi === null || !b.known || !ch || !(ch.tones || []).length) continue;
      const ok = RP.chords.knew(mk.rule, b, mk.ok), key = String(ch.label).split('/')[0];
      RP.chords.add({ label: ch.label, root: ch.root, tones: ch.tones, ok, noRecall: !RP.chords.shows({ first: firstOfChord(r.pat, +i), root: mk.rule === '1' || (((b.midi - ch.root) % 12) + 12) % 12 === 0, drill: settings.drill }) });
      const t = tally.get(key) || { chord: ch, n: 0, miss: 0 }; t.n++; if (!ok) t.miss++; tally.set(key, t);
    }
    rep.chordMiss = [...tally.values()].filter((t) => t.miss >= 2).sort((p, q) => q.miss / q.n - p.miss / p.n || q.miss - p.miss);
    planPlayed(rep.walk && rep.walk.drill ? { ok: rep.walk.drill.ok, total: rep.walk.drill.total } : null);
    drawWeak();
    lastTake = rep;
    cmdListen();
    $('btn-save-audio').classList.toggle('hidden', !(rep.input === 'mic' && rep.capture));
    $('btn-heard').classList.toggle('hidden', !(rep.input === 'mic' && rep.capture));
    rep.latencyUsed = settings.latency[r.input] || 0;
    $('btn-latency-take').disabled = false;
    takes.push(rep.score);
    logTake(rep, r.pat);

    const walkBeat = new Map(rep.walk.beats.map((b) => [b.index, b]));
    review = { notes: {}, extras: [], noLane: !settings.judgeTiming, pitch: {}, sharp: /^(G|D|A|E|B|F♯|F#|C♯|C#)(?![♭b])/.test(currentSong().key || '') };
    const toU = (t) => tm.unitAt(t); // swung times drawn at their written place
    for (const x of rep.results) {
      const e = r.pat.events[x.index];
      const wrongLen = x.len === 'short' || x.len === 'long';
      const tip = [`Bar ${barNo(e.measure)}, beat ${Math.floor(e.pos / r.pat.meter.beat) + 1}`];
      if (x.status === 'miss') tip.push('missed');
      else {
        if (settings.judgeTiming) tip.push(`${fmtMs(x.off * 1000)} ms (${x.status === 'hit' ? 'on time' : x.status})`);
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
      // The notehead shows the note you played and, in a drill, whether it followed the rule; the lane below keeps the timing colour.
      const wb = walkBeat.get(x.index), mk = rep.walk.marks[x.index], note = review.notes[x.index];
      if (wb && wb.midi !== null) { review.pitch[x.index] = { midi: wb.midi, text: wb.label, want: mk && !mk.ok ? mk.want : null, upper: wb.upper === undefined ? null : wb.upper }; note.tip += `, ${RP.walking.spell(wb.midi, chordAt(r.pat, e)).name}${wb.label ? ' (' + wb.label + ')' : ''}${Math.abs(wb.cents) > 25 ? ', ' + Math.abs(wb.cents) + ' cents ' + (wb.cents > 0 ? 'sharp' : 'flat') : ''}`; }
      else if (x.status !== 'miss') note.tip += ', a note was played but its pitch could not be read';
      note.headColor = mk ? (mk.ok ? MARK.hit : MARK.miss) : '#111';
      if (mk) note.tip += ' · ' + mk.why + (!mk.ok && mk.want !== null && mk.want !== undefined ? `. In blue: ${RP.walking.spell(mk.want, chordAt(r.pat, e)).name}, a note that fits` : '');
    }
    review.extras = rep.extras.map((p) => ({ u0: toU(p.t), u1: toU(p.end === null || p.end === undefined ? p.t + 0.1 : p.end) }));
    draw();
    showReport(rep);
  }

  /* ---------------- progress log ---------------- */

  // Takes are comparable when the feel and the kind of rhythm match.
  const noteValues = () => (notesPer() === 4 ? ['w', 'h', 'q', '8', '16'].filter((k) => settings.durations[k]).join(' ') : notesPer() === 2 ? 'h' : 'w');
  const setupKey = () => [settings.swing, noteValues(), settings.restPct, !!settings.dotted, !!settings.syncopation, !!settings.triplets].join('|');

  function logTake(rep, pat) {
    const songMode = settings.source === 'song' && SONGS.length > 0;
    RP.progress.add({
      t: Date.now(),
      song: songMode ? settings.song : 'Exercise',
      range: songMode && excerpt ? rangeText(excerpt.range, currentSong().bars.length) : `${pat.measures} bars`,
      tempo: rep.timing.tempo, swing: rep.timing.swing, notes: noteValues(), rests: settings.restPct, phrase: settings.phrase,
      input: rep.input, setup: setupKey(),
      drill: settings.drill, drillName: rep.walk && rep.walk.drill ? rep.walk.drill.name : null, rules: (rep.walk && rep.walk.drill && rep.walk.drill.rules) || null, drillOk: rep.walk && rep.walk.drill ? rep.walk.drill.ok : null, drillTotal: rep.walk && rep.walk.drill ? rep.walk.drill.total : null,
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

  // The drill result and the description of the line, under the timing stats.
  function walkHtml(rep) {
    const w = rep.walk; if (!w) return '';
    const f = w.free, pat = rep.pat, esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    if (!f.heard) return '<p class="muted">No pitches were heard, so the line could not be judged. ' + (rep.input === 'keys' ? 'Type the notes: A to G, Shift for sharp, Alt for flat.' : 'Check the input and the level meter.') + '</p>';
    const of = (c) => `${c.ok} of ${c.total}`, name = (m) => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
    const where = (b) => `bar ${RP.notation.barNumber(pat, b.measure)}, beat ${b.pos + 1}`;
    let h = '';
    if (w.drill) {
      const d = w.drill, all = d.total && d.ok === d.total, by = new Map(w.beats.map((b) => [b.index, b]));
      h += `<p class="drill-line"><b>${esc(d.name)}</b>: <span class="${all ? 'ok' : 'no'}">${d.ok} of ${d.total} ${d.unit}</span> followed the rule.</p>`;
      const misses = Object.entries(w.marks).filter(([, m]) => !m.ok).map(([i, m]) => ({ b: by.get(+i), why: m.why }));
      const seen = new Set(), shown = misses.filter((x) => { const k = d.perBar ? x.b.measure : x.b.index; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5);
      if (shown.length) h += '<ul>' + shown.map((x) => `<li>${d.perBar ? 'Bar ' + RP.notation.barNumber(pat, x.b.measure) : where(x.b).replace(/^b/, 'B')}: ${esc(x.why)}.</li>`).join('') + '</ul>' + (misses.length > shown.length && d.id !== 'fresh' ? `<p class="muted">…and ${misses.length - shown.length} more. Red noteheads show them all; hover for the reason.</p>` : '');
    }
    if (rep.chordMiss && rep.chordMiss.length) {
      h += '<h3>Chords to look at</h3>' + rep.chordMiss.slice(0, 3).map((t) => RP.chords.cardHtml(t.chord, `${t.miss} of ${t.n} beats missed the chord in this take`)).join('');
    }
    const arr = Object.entries(f.arrivals).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ');
    h += '<h3>The line</h3><ul>'
      + `<li>Heard a pitch on ${f.heard} of ${f.beats} beats.</li>`
      + (f.rootOnChange.total ? `<li>Root on beat 1 of a new chord: ${of(f.rootOnChange)}.</li>` : '')
      + (arr ? `<li>How each new chord was reached: ${esc(arr)}.</li>` : '')
      + (f.leapToRoot ? `<li>Leaps back to the root: ${f.leapToRoot}.</li>` : '')
      + `<li>Chord tone on beats 1 and 3: ${of(f.strongChordTone)}.</li>`
      + `<li>Beats 2 and 4 a half step from the next note: ${of(f.weakHalfStep)}.</li>`
      + (f.bars ? `<li>Bars that are only the arpeggio from the root: ${f.arpBars} of ${f.bars}. Bars repeating the one before: ${f.repeatBars}.</li>` : '')
      + (f.steps.total ? `<li>Moves by half or whole step: ${of(f.steps)}.</li>` : '')
      + (f.low !== null ? `<li>Range: ${name(f.low)} to ${name(f.high)} (written pitch).</li>` : '')
      + (f.intonation.total >= 4 ? `<li>Intonation (not judged): ${Math.abs(f.intonation.centre) < 5 ? 'centred on pitch overall' : 'about ' + Math.abs(f.intonation.centre) + ' cents ' + (f.intonation.centre > 0 ? 'sharp' : 'flat') + ' overall, which is allowed for'}. ${f.intonation.wide} of ${f.intonation.total} notes were more than ${f.intonation.band} cents from there.</li>` : '')
      + '</ul><p class="muted">The notes on the staff are what the app heard. Check them against what you played before trusting any of this.</p>';
    return h;
  }

  const fmtMs = (ms) => (ms > 0 ? '+' : ms < 0 ? '−' : '') + Math.abs(Math.round(ms));

  function showReport(rep) {
    $('take-bar').classList.remove('hidden');
    fitScore();
    const dr = rep.walk && rep.walk.drill;
    if (!settings.judgeTiming) { // note choice only: no timing score, no early or late, no note lengths
      const f = rep.walk.free, only = [...(dr ? [['Drill', `${dr.ok}/${dr.total}`, true]] : []), ['Notes heard', `${f.heard}/${f.beats}`, !dr]];
      $('stats').innerHTML = only.map(([k, v, big]) => `<span class="stat${big ? ' big' : ''}"><b>${v}</b> ${k}</span>`).join('');
      $('insight').textContent = '';
      $('walk-report').innerHTML = walkHtml(rep);
      RP.chords.fill($('walk-report'));
      return;
    }
    const stats = [
      ...(dr ? [['Drill', `${dr.ok}/${dr.total}`, true]] : []),
      ['Time', rep.score + '%', !dr],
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
    if (rep.total && rep.hits === rep.total && !rep.extras.length && !rep.short && !rep.long) tips.push('Every note on time. Try a faster tempo.');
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
    $('walk-report').innerHTML = walkHtml(rep);
    RP.chords.fill($('walk-report'));

    const best = Math.max(...takes);
    $('takes').innerHTML = 'Takes: ' + takes
      .map((s, i) => (s === best ? `<b>${i + 1}: ${s}%</b>` : `${i + 1}: ${s}%`))
      .join(' · ');
  }

  /* ---------------- chords to work on ---------------- */

  // The list under the score: every kind of chord met so far, weakest lately first. A row opens the card of the
  // chord of that kind that was missed most.
  let weakOpen = null;
  function drawWeak() {
    const rows = RP.chords.rows(), box = $('weak-list'), esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    $('weak-clear').classList.toggle('hidden', !rows.length);
    if (!rows.length) { drawGrid(); drawToday(); box.innerHTML = '<p class="muted">Nothing yet. Play a drill that asks for chord tones (the root, third, fifth or seventh, a chord tone, the nearest one …): every such beat is filed under its kind of chord, and the kinds you miss most are listed here.</p>'; return; }
    box.innerHTML = rows.map((r) => {
      const open = weakOpen === r.quality && r.worst;
      return `<div class="weak-item${r.weak ? ' weak' : ''}"><button class="weak-row" data-q="${esc(r.quality)}" aria-expanded="${!!open}" title="Show the chord of this kind you missed most">`
        + `<b>${esc(r.quality)}</b><span class="weak-bar"><i style="width:${Math.round(100 * r.rate)}%"></i></span><span class="weak-num">${r.recentOk} of the last ${r.recentN} right</span><span class="weak-all">${r.n} in all</span></button>`
        + (open ? RP.chords.cardHtml(r.worst, 'the one of this kind you missed most') : '') + '</div>';
    }).join('');
    RP.chords.fill(box);
    drawGrid();
    drawToday();
  }
  // Every chord by root and kind: grey not met yet, red missed or slow the last day it was played, amber being
  // learned (with its clean days so far), green known (three clean days). A cell opens the chord's card.
  const GRID_ROOTS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  function drawGrid() {
    const rows = RP.chords.grid(TUNES), esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const cells = rows.reduce((a, r) => a.concat(r.cells), []), count = (s) => cells.filter((c) => c.state === s).length;
    const SAY = { new: 'not met yet', weak: 'missed or slow the last day it was played', learning: 'being learned', known: 'known' };
    const v = RP.plan.view(TUNES), ring = new Set(v.ring), moved = new Set(v.movedKeys);
    $('recall-sum').innerHTML = `<b>${count('known')}</b> of ${cells.length} known · <b>${count('learning')}</b> being learned · <b>${count('weak')}</b> to fix. Quick means under ${(RP.chords.threshold() / 1000).toFixed(1)} s.`;
    $('recall-grid').innerHTML = '<table><thead><tr><th></th>' + GRID_ROOTS.map((r) => `<th>${r}</th>`).join('') + '</tr></thead><tbody>' + rows.map((r) =>
      `<tr><th>${esc(r.quality || 'maj')}</th>` + r.cells.map((c) => {
        const cls = [c.state, c.state !== 'known' && c.clean ? 'c' + Math.min(2, c.clean) : '', ring.has(c.key) ? 'ring' : c.due ? 'due' : '', moved.has(c.key) ? 'moved' : ''].filter(Boolean).join(' ');
        const say = SAY[c.state] + (c.clean && c.state !== 'known' ? `, ${c.clean} clean day${c.clean === 1 ? '' : 's'} of ${RP.chords.KNOWN_DAYS}` : '') + (c.due ? ', due a check' : '');
        return `<td><button class="rc ${cls}" data-label="${esc(c.label)}" data-root="${c.root}" data-tones="${c.tones.join(',')}" title="${esc(c.label)}: ${say}"></button></td>`;
      }).join('') + '</tr>').join('') + '</tbody></table>';
  }

  /* ---------------- today's list (RP.plan) ---------------- */
  // The item being played, if any: set by tapping it in the list, dropped when it is ticked.
  // planMode: the practice page was opened from the list, so its tune and drill are the list's and the builder is hidden.
  let planItem = null, todayOpen = true, planPrev = null, planMode = false, settingsOpen = false;
  const ARP_ORDER = ['arp', 'one', 'arpr', 'one'];
  const planActive = () => (planItem ? RP.plan.view(TUNES).items.find((x) => x.id === planItem && !x.done) || null : null);
  const planSong = (it) => (it.kind === 'drill' || it.kind === 'fresh' ? DRILL_SONG : it.song);
  // Select a drill. A random one is dealt afresh; one written for a note a bar sets that, and leaving it sets four again.
  function pickDrill(id) {
    settings.drill = id; nameTyped = false;
    const d = currentDrill();
    settings.rules = RP.walking.freshRules(d.id) || d.rules.slice();
    if (d.per) { settings.notesPer = d.per; settings.perFrom = d.id; } else if (settings.perFrom) { settings.notesPer = 4; settings.perFrom = null; }
  }
  // Today's chord drill changes each round: 1 3 5 7 to meet the chord, then one note of it (a degree picked for
  // each bar), then the chord in a random order, then one note again. Only the first can be played as a shape.
  function planOrder() {
    const it = planActive();
    if (!it || (it.kind !== 'drill' && it.kind !== 'fresh')) { if (currentDrill().random) { pickDrill(settings.drill); save(); syncUI(); } return; }
    pickDrill(ARP_ORDER[it.count % ARP_ORDER.length]); save(); syncUI();
  }
  // Set an item up: its tune, bars and drill. Nothing starts until Start is pressed.
  function planGo(id) {
    const it = RP.plan.view(TUNES).items.find((x) => x.id === id);
    if (!it || it.done) return;
    stop(); cmdStop();
    if (!planPrev) planPrev = { stepMode: settings.stepMode, songBars: settings.songBars, drill: settings.drill, rules: settings.rules.slice(), notesPer: settings.notesPer, perFrom: settings.perFrom || null };
    planItem = id; planMode = true; RP.plan.begin(TUNES, id);
    settings.source = 'song'; settings.song = planSong(it); settings.recNewSong = false;
    if (it.kind === 'drill' || it.kind === 'fresh') {
      settings.stepMode = true; settings.songBars = 8;
      pickDrill(ARP_ORDER[it.count % ARP_ORDER.length]);
    } else {
      // The tune is played timed or step by step, as it was before the list, with the drill the list is on.
      settings.stepMode = planPrev.stepMode; settings.songBars = it.kind === 'loop' ? it.n : 0;
      pickDrill(RP.plan.view(TUNES).drill); settings.notesPer = 4; settings.perFrom = null;
    }
    changed(true);
    setPage(false);
    $('paper-wrap').scrollIntoView({ block: 'start', behavior: 'smooth' });
    const how = { cold: 'Cold take: press Start and play the tune once through, without looking anything up first.', drill: 'Chord drill: press Start. Round 1 is 1 3 5 7. After that: one note of each chord, then the chord in a random order, then one note again. A missed chord shows its notes.',
      loop: 'These four bars, three times: press Start, then Again.', again: 'Once through the tune: press Start.', review: 'A tune you have learned, once through: press Start.', fresh: 'New chords: press Start. Round 1 is 1 3 5 7, to meet them; round 2 asks for one note of each.' };
    setStatus(how[it.kind]);
  }
  // A take or a step run has ended: it counts for the item being played, if the song on screen is still that item's.
  function planPlayed(result) {
    const it = planActive();
    if (!it || settings.song !== planSong(it)) return;
    const res = RP.plan.played(TUNES, it.id, result);
    if (!res.done) return;
    planItem = null;
    const v = RP.plan.view(TUNES);
    if (v.finished && planPrev) { settings.stepMode = planPrev.stepMode; settings.songBars = planPrev.songBars; settings.drill = planPrev.drill; settings.rules = planPrev.rules.slice(); settings.notesPer = planPrev.notesPer; settings.perFrom = planPrev.perFrom; planPrev = null; save(); syncUI(); }
  }
  function drawToday() {
    const v = RP.plan.view(TUNES), esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const left = v.items.filter((x) => !x.done), on = v.items.find((x) => x.id === planItem && !x.done), nx = v.items.find((x) => x.id === v.next);
    $('today').classList.toggle('mini', !todayOpen);
    document.body.classList.toggle('home', todayOpen && !settingsOpen);
    document.body.classList.toggle('settings-page', settingsOpen);
    document.body.classList.toggle('planned', !todayOpen && planMode);
    const dname = (id) => (allDrills().find((d) => d.id === id) || { name: id }).name;
    $('today-drill').innerHTML = v.tune ? `Drill for the tune: <b>${esc(dname(v.drill))}</b> · ${v.drillDays} of ${v.drillNeed} good days` : '';
    // Above the score: what this item asks for. The drill's name, then one icon for every beat (the same icons the
    // score puts over the notes), bar by bar, and under them what each icon means.
    if (planMode && !todayOpen) {
      const codes = RP.walking.cleanRules(settings.rules).filter((r) => !/^s[234]$/.test(r)), seen = [];
      const per = notesPer(), shown = (k) => per === 4 || k === 0 || (per === 2 && k === 2);
      const bars = []; for (let i = 0; i < codes.length; i += 4) bars.push(codes.slice(i, i + 4));
      codes.forEach((r, i) => { if (shown(i % 4) && !seen.includes(r)) seen.push(r); });
      $('plan-what').innerHTML = `<p class="pw-name">${esc(currentDrill().name)}<small>${esc(settings.song)} · ${esc($('song-range').textContent)}${bars.length > 1 ? ` · the drill is ${bars.length} bars long and repeats` : ' · the same in every bar'}</small></p>`
        + '<div class="pw-bars">' + bars.map((b) => '<div class="pw-bar">' + b.map((r, k) => !shown(k) ? '<span class="pw-beat"></span>' : `<span class="pw-beat" title="Beat ${k + 1}: ${esc(ruleName(r))}"><i>${k + 1}</i>${RP.icons.svg(r, 22)}</span>`).join('') + '</div>').join('') + '</div>'
        + '<ul class="pw-key">' + seen.map((r) => `<li>${RP.icons.svg(r, 15)}<span>${esc(ruleName(r))}</span></li>`).join('') + '</ul>';
    } else $('plan-what').innerHTML = '';
    $('plan-line').innerHTML = planMode ? `<b>${esc(settings.song)}</b> · ${esc($('song-range').textContent)} · ${esc(currentDrill().name)}` : '';
    $('today-toggle').textContent = todayOpen ? 'Free practice ›' : '‹ Today';
    $('today-toggle').title = todayOpen ? 'The practice page as it is, with no item of the list' : 'Back to the list and the grid';
    $('today-sub').textContent = v.finished ? `Done · ${v.moved} square${v.moved === 1 ? '' : 's'} moved` : todayOpen ? `${v.items.length - left.length} of ${v.items.length}${v.filled ? '' : '+'} done` : on ? 'Now: ' + on.text : nx ? 'Next: ' + nx.text : '';
    $('today-tune').innerHTML = !v.tune ? 'Every tune in the list is learned. Reviews only.'
      : `Tune: <b>${esc(v.tune)}</b> · ${v.known} of ${v.total} squares green <button class="link" id="today-change">Change tune</button>`;
    $('today-list').innerHTML = v.items.map((it) =>
      `<li class="${it.done ? 'done' : it.id === planItem ? 'on' : it.id === v.next ? 'next' : ''}"><input type="checkbox" data-id="${it.id}" ${it.done ? 'checked' : ''} aria-label="Done: ${esc(it.text)}">`
      + `<button class="today-go" data-id="${it.id}"><span>${esc(it.text)}</span>${it.note ? `<small>${esc(it.note)}</small>` : ''}<span class="min">${it.minutes} min</span></button></li>`).join('')
      + (v.filled ? '' : '<li class="later">Then what the cold take shows you need: the chords you missed, and the bars they sit in.</li>');
    const moved = `${v.moved} square${v.moved === 1 ? '' : 's'} moved in this session.`;
    $('today-note').innerHTML = v.finished
      ? `Done. ${moved}${v.newDrill ? ` The tune moves on to a new drill: <b>${esc(dname(v.newDrill))}</b>.` : ''}${v.learnedTune ? ` <b>${esc(v.learnedTune)}</b> is learned: every one of its squares is green. A new tune comes next.` : ''} The next list is ready whenever you next play. <button class="link" id="today-another">Another session now</button>`
      : v.back ? 'More than a week since the last session: review only today, nothing new.'
      : v.filled && v.clean ? 'A clean cold take: no drill needed on this tune today. ' + moved
      : v.filled ? (v.missed ? `The cold take missed ${v.missed} chord${v.missed === 1 ? '' : 's'}. ` : '') + moved
      : 'Tap an item to set it up, then press Start. The list waits for you: nothing is lost by skipping a day or stopping half way.';
  }
  // Two pages. Home: the list and the grid, nothing else. Practice: the score and everything around it, with one
  // line on top that leads back. The phone's Back button leads back too.
  function setPage(home, fromHistory) {
    if (home === todayOpen) { drawToday(); return; }
    todayOpen = home;
    if (home) planMode = false;
    if (home) { stop(); cmdStop(); closeChordPop(); }
    else if (!fromHistory) { try { history.pushState({ wt: 'practice' }, ''); } catch (e) { /* ignore */ } }
    drawToday();
    window.scrollTo(0, 0);
    if (!home) requestAnimationFrame(() => { draw(); window.dispatchEvent(new Event('resize')); });
  }
  // Settings: a page over whichever of the two was showing, and back to it.
  function setSettings(open, fromHistory) {
    if (open === settingsOpen) return;
    settingsOpen = open;
    if (open) { stop(); cmdStop(); closeChordPop(); if (!fromHistory) { try { history.pushState({ wt: 'settings' }, ''); } catch (e) { /* ignore */ } } }
    drawToday();
    window.scrollTo(0, 0);
    if (!open && !todayOpen) requestAnimationFrame(() => { draw(); window.dispatchEvent(new Event('resize')); });
  }
  const leaveSettings = () => { if (history.state && history.state.wt === 'settings') history.back(); else setSettings(false); };
  $('today-gear').onclick = () => setSettings(true);
  $('settings-back').onclick = leaveSettings;
  // Calibrating plays and listens on the practice page: go there, so what it says can be seen.
  ['btn-calibrate', 'btn-loopback'].forEach((id) => $(id).addEventListener('click', () => { settingsOpen = false; if (todayOpen) { todayOpen = false; planMode = false; } drawToday(); window.scrollTo(0, 0); }, true));
  window.addEventListener('popstate', () => { if (settingsOpen) setSettings(false, true); else setPage(true, true); });
  $('today-toggle').onclick = () => {
    if (todayOpen) { planItem = null; planMode = false; setPage(false); }
    else if (history.state && history.state.wt === 'practice') history.back(); else setPage(true);
  };
  $('today-list').addEventListener('click', (ev) => {
    const box = ev.target.closest('input[type=checkbox]'), go = ev.target.closest('.today-go');
    if (box) { RP.plan.tick(TUNES, box.dataset.id, box.checked); if (planItem === box.dataset.id) planItem = null; drawWeak(); } else if (go) planGo(go.dataset.id);
  });
  $('today-note').addEventListener('click', (ev) => { if (ev.target.id === 'today-another') { RP.plan.another(TUNES); planItem = null; drawWeak(); } });
  $('today-tune').addEventListener('click', (ev) => {
    if (ev.target.id !== 'today-change') return;
    const cur = RP.plan.view(TUNES).tune, sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Tune to learn');
    TUNES.forEach((t) => { const o = document.createElement('option'); o.value = t.title; o.textContent = t.title; o.selected = t.title === cur; sel.append(o); });
    sel.onchange = () => { RP.plan.setTune(TUNES, sel.value); planItem = null; drawWeak(); };
    ev.target.replaceWith(sel); sel.focus();
  });
  $('recall-grid').addEventListener('click', (ev) => {
    const b = ev.target.closest('.rc'); if (!b) return;
    ev.stopPropagation();
    showChordPop({ label: b.dataset.label, root: +b.dataset.root, tones: b.dataset.tones.split(',').map(Number) }, b.title.split(': ')[1]);
  });
  // One button to set the drill up: the Chord drill "song", step mode, and the drill that asks for the chord in order.
  $('recall-start').onclick = () => {
    planItem = null; planMode = false; setPage(false);
    settings.source = 'song'; settings.song = DRILL_SONG; settings.stepMode = true;
    pickDrill('one');
    if (!settings.songBars || settings.songBars > 16) settings.songBars = 8;
    changed(true);
    $('paper-wrap').scrollIntoView({ block: 'start', behavior: 'smooth' });
    setStatus('Chord drill: press Start, then play the one note asked for in each bar. A missed chord shows its notes and comes back two bars on.');
  };
  $('weak-list').addEventListener('click', (ev) => {
    const row = ev.target.closest('.weak-row'); if (!row) return;
    weakOpen = weakOpen === row.dataset.q ? null : row.dataset.q;
    drawWeak();
  });
  $('weak-clear').onclick = () => { if (confirm('Forget which chords were missed, how far each chord has been learned, and the tunes learned so far?')) { RP.chords.clear(); RP.chords.recallClear(); RP.plan.clear(); planItem = null; weakOpen = null; drawWeak(); } };

  // A chord symbol on the score opens its card; a click anywhere else, or Esc, closes it.
  const closeChordPop = () => $('chord-pop').classList.add('hidden');
  $('paper').addEventListener('click', (ev) => {
    const g = ev.target.closest ? ev.target.closest('.vf-chordsym') : null;
    if (!g || !g.dataset.label) return;
    ev.stopPropagation();
    const chord = { label: g.dataset.label, root: +g.dataset.root, tones: g.dataset.tones.split(',').map(Number) };
    // In step mode, looking up the chord that is waiting for its note is not knowing it: the answer no longer counts as right first time.
    if (run && run.mode === 'step') { const e = stepEvents(run.pat)[run.step.notes.length], cur = e && chordAt(run.pat, e); if (cur && cur.root === chord.root && cur.tones.join() === chord.tones.join()) run.step.tries++; }
    showChordPop(chord);
  });
  function showChordPop(chord, note) {
    $('chord-pop-body').innerHTML = RP.chords.cardHtml(chord, note);
    $('chord-pop').classList.remove('hidden');
    RP.chords.fill($('chord-pop-body'));
    placeChordPop();
  }
  // The card sits at the bottom of the screen, unless the bar being played (cursor and the chord symbol over it) is
  // there: then it goes to the top, or wherever it covers less of that bar.
  function placeChordPop() {
    const pop = $('chord-pop'), cur = $('cursor');
    pop.classList.remove('top');
    if (pop.classList.contains('hidden') || cur.classList.contains('hidden')) return;
    const c = cur.getBoundingClientRect(), y0 = c.top - 44, y1 = c.bottom + 4, h = pop.getBoundingClientRect().height, vh = window.innerHeight;
    const over = (a, b) => Math.max(0, Math.min(b, y1) - Math.max(a, y0));
    const low = over(vh - 14 - h, vh - 14), high = over(14, 14 + h);
    if (low > 0 && high < low) pop.classList.add('top');
  }
  $('chord-pop-x').onclick = closeChordPop;
  document.addEventListener('click', (ev) => { if (!$('chord-pop').classList.contains('hidden') && !$('chord-pop').contains(ev.target)) closeChordPop(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeChordPop(); });

  /* ---------------- keyboard, resize, meter ---------------- */

  document.addEventListener('keydown', (ev) => {
    // While a take or step mode is running on typed notes, the letters A to G enter notes: plain for the natural,
    // with Shift for the sharp, with Alt for the flat. The browser's own Alt shortcuts (Alt+D, Alt+F, Alt+E and the
    // menu that Alt alone can open) are cancelled for that time; the app's shortcuts are off too, except Esc.
    if (run && (run.mode === 'record' || run.mode === 'calibrate' || run.mode === 'step') && run.input === 'keys') {
      if (ev.key === 'Escape') { stop(); ev.preventDefault(); return; }
      if (ev.key === 'Alt') { ev.preventDefault(); return; }
      if (ev.ctrlKey || ev.metaKey) return;
      ev.preventDefault();
      const nat = TYPED[ev.code];
      if (nat === undefined || ev.repeat) return;
      const pc = (nat + (ev.shiftKey ? 1 : 0) - (ev.altKey ? 1 : 0) + 12) % 12, m = typedMidi(pc);
      $('tap-pad').classList.add('flash');
      $('typed-last').textContent = ev.code.slice(3) + (ev.shiftKey && !ev.altKey ? '♯' : ev.altKey && !ev.shiftKey ? '♭' : '');
      tap(ev.timeStamp, m, ev.code);
      return;
    }
    const tag = ev.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key.toLowerCase();
    if (k === 'n') newPattern();
    else if (k === 'l') listen();
    else if (k === 'r') record(false);
    else if (k === 't') record(true);
    else if (k === 'escape') stop();
    else if (k === ' ') { if (run) stop(); else listen(); }
    else return;
    ev.preventDefault();
  });
  document.addEventListener('keyup', (ev) => {
    const typing = run && (run.mode === 'record' || run.mode === 'calibrate' || run.mode === 'step') && run.input === 'keys';
    if (typing && ev.key === 'Alt') ev.preventDefault(); // or letting go of Alt puts the focus on the browser's menu
    if (TYPED[ev.code] === undefined) return;
    $('tap-pad').classList.remove('flash');
    release(ev.timeStamp, ev.code);
  });

  // Settings: a drawer on the left when the window is wide, a fold-out under
  // the score when it's narrow. Each remembers whether you left it open.
  const wideMQ = window.matchMedia('(min-width: 901px)');
  function syncDrawer() {
    const open = wideMQ.matches ? settings.drawerOpen : settings.panelOpen;
    $('settings').classList.toggle('open', !!open);
    $('drawer-toggle').setAttribute('aria-expanded', String(!!open));
    $('drawer-toggle').title = open ? 'Hide the settings' : 'Show the settings';
  }
  $('drawer-toggle').onclick = () => {
    if (wideMQ.matches) settings.drawerOpen = !settings.drawerOpen;
    else settings.panelOpen = !settings.panelOpen;
    save();
    syncDrawer();
    if (wideMQ.matches) { draw(); drawProgress(); } // the score's width changed
  };
  wideMQ.addEventListener('change', syncDrawer);
  deskMQ.addEventListener('change', () => draw()); // the score's column changed width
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
  drawWeak();
  RP.audio.getCtx(); // start loading the piano now, so it's ready for the first play
  refreshInputs();
})(window.RP = window.RP || {});
