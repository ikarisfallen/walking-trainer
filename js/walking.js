// Judging a walking line: what each beat's note is against the chord sounding there, the five drills,
// and the free-chorus report. Pure functions: no audio, no DOM.
//
// A pattern is four (or three) quarter notes a bar; each event carries the chord at that beat as
// e.root (pitch class) and e.tones (intervals above the root, e.g. [4, 7, 10]). `results` is the take as
// graded for timing: one entry per written note, with playedMidi (sounding pitch, may be fractional) or
// nothing when the note was missed or its pitch could not be heard.
(function (RP) {
  'use strict';

  const mod = (n, m) => ((n % m) + m) % m;
  const DRILLS = [
    { id: 'free', name: 'Free chorus (report only)', hint: 'Walk however you like. The report describes the line; nothing is marked right or wrong.' },
    { id: 'approach', name: '1 · Half step into every chord', hint: 'The last beat before each new chord is a half step away from the note you play on the new chord.' },
    { id: 'tones', name: '2 · Chord tones on beats 1 and 3', hint: 'Beats 1 and 3 are the root, third, fifth or seventh of the chord sounding there.' },
    { id: 'chrom', name: '3 · Chromatic on 2 and 4', hint: 'Beats 2 and 4 are each a half step from the note that follows them.' },
    { id: 'nearest', name: '4 · Nearest target', hint: 'Each new chord starts on its root, third or fifth, whichever is closest to where you were. No leaping back to the root.' },
    { id: 'fresh', name: '5 · No 1-3-5-7 bars, no repeats', hint: 'No bar that is only the arpeggio from the root, and no bar that repeats the one before it.' },
  ];
  const APPROACH = { either: 'from above or below', above: 'from above only', below: 'from below only' };

  // Name of an interval above the root, in the chord's own terms.
  function degreeName(deg, tones) {
    const has = (x) => tones.includes(x);
    return ['1', '♭9', '9', has(3) ? '♭3' : '♯9', '3', '11', has(6) ? '♭5' : '♯11', '5', has(8) ? '♯5' : '♭13', has(9) && !has(10) && !has(11) ? '6' : '13', '♭7', '7'][deg];
  }
  function scaleOf(tones) {
    const has = (x) => tones.includes(x);
    if (has(3) && has(6) && has(9)) return [0, 2, 3, 5, 6, 8, 9, 11];
    if (has(3) && has(6)) return [0, 1, 3, 5, 6, 8, 10];
    if (has(3)) return has(11) ? [0, 2, 3, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 9, 10];
    return has(10) ? [0, 2, 4, 5, 7, 9, 10] : [0, 2, 4, 5, 7, 9, 11];
  }

  // One entry per written note, in order.
  function beatsOf(pattern, results) {
    const byIndex = new Map(results.map((x) => [x.index, x]));
    const beat = pattern.meter.beat, chords = pattern.chords || [];
    let ci = 0, lastLabel = null;
    return pattern.events.filter((e) => !e.rest && !e.tie).map((e) => {
      const x = byIndex.get(e.index), raw = x && x.playedMidi !== null && x.playedMidi !== undefined ? x.playedMidi : null;
      const midi = raw === null ? null : Math.round(raw) + 12; // written pitch: bass sounds an octave lower
      let change = false;
      while (ci < chords.length && chords[ci].start <= e.start + 1e-6) { if (Math.abs(chords[ci].start - e.start) < 1e-6 && chords[ci].label !== lastLabel) change = true; lastLabel = chords[ci].label; ci++; }
      const tones = e.tones || [], known = e.root !== null && e.root !== undefined;
      const deg = midi === null || !known ? null : mod(midi - e.root, 12);
      const first3 = tones.slice().sort((a, b) => a - b); // third, fifth, seventh as given
      const isChordTone = deg !== null && (deg === 0 || tones.includes(deg));
      const third = first3.find((t) => t === 3 || t === 4), fifth = first3.find((t) => t >= 6 && t <= 8);
      return {
        index: e.index, measure: e.measure, pos: Math.round(e.pos / beat), start: e.start, midi, known, root: known ? e.root : null, tones,
        change, deg, label: deg === null ? null : degreeName(deg, tones), chordTone: isChordTone,
        r35: deg !== null && (deg === 0 || deg === third || deg === fifth || (fifth === undefined && deg === 7)),
        inScale: deg !== null && scaleOf(tones).includes(deg), cents: raw === null ? null : Math.round((raw - Math.round(raw)) * 100),
      };
    });
  }

  const arrival = (iv) => iv === -1 ? 'half step from above' : iv === 1 ? 'half step from below' : iv === -2 ? 'whole step from above' : iv === 2 ? 'whole step from below'
    : iv === 5 || iv === -7 ? 'from the fifth' : iv === 0 ? 'the same note' : `a leap of ${Math.abs(iv)} semitones`;

  // Bars as arrays of beats, with what the drill "fresh" needs.
  function barsOf(beats, num) {
    const bars = new Map();
    beats.forEach((b) => { if (!bars.has(b.measure)) bars.set(b.measure, []); bars.get(b.measure).push(b); });
    return Array.from(bars.values()).map((bs) => {
      const full = bs.length === num && bs.every((b) => b.midi !== null && b.known);
      const oneChord = bs.filter((b) => b.change).length <= 1 && bs.every((b) => b.root === bs[0].root);
      return { beats: bs, full, oneChord, arp: full && oneChord && bs[0].deg === 0 && bs.every((b) => b.chordTone), sig: full ? bs.map((b) => `${b.root}:${b.deg}`).join(' ') : null };
    });
  }

  // opts: { drill, approach: 'either' | 'above' | 'below' }
  function analyse(pattern, results, opts) {
    opts = opts || {};
    const beats = beatsOf(pattern, results), num = pattern.meter.num, marks = {};
    const strong = (b) => b.pos === 0 || (num === 4 && b.pos === 2);
    const mark = (b, ok, why) => { marks[b.index] = { ok, why }; return ok; };
    const checks = { approach: [], tones: [], chrom: [], nearest: [], fresh: [] };

    beats.forEach((b, i) => {
      const prev = i > 0 ? beats[i - 1] : null, next = beats[i + 1] || null;
      // 1. Half step into every chord: judged on the note before the change.
      if (b.change && prev) {
        const heard = b.midi !== null && prev.midi !== null, iv = heard ? b.midi - prev.midi : null;
        const dirOk = opts.approach === 'above' ? iv === -1 : opts.approach === 'below' ? iv === 1 : Math.abs(iv) === 1;
        checks.approach.push({ b: prev, ok: heard && dirOk, why: !heard ? 'not heard' : dirOk ? arrival(iv) : `${arrival(iv)}, not a half step${opts.approach === 'above' && iv === 1 ? ' from above' : opts.approach === 'below' && iv === -1 ? ' from below' : ''}` });
      }
      // 2. Chord tones on the strong beats.
      if (strong(b) && b.known) checks.tones.push({ b, ok: b.chordTone, why: b.midi === null ? 'not heard' : b.chordTone ? `${b.label}, a chord tone` : `${b.label} is not a chord tone` });
      // 3. Weak beats lead by half step into the next note.
      if (!strong(b) && next) {
        const heard = b.midi !== null && next.midi !== null, iv = heard ? next.midi - b.midi : null;
        checks.chrom.push({ b, ok: heard && Math.abs(iv) === 1, why: !heard ? 'not heard' : Math.abs(iv) === 1 ? 'a half step into the next note' : `${Math.abs(iv)} semitones from the next note` });
      }
      // 4. Nearest root, third or fifth of the new chord.
      if (b.change && prev && b.known) {
        const heard = b.midi !== null && prev.midi !== null;
        let ok = false, why = 'not heard';
        if (heard) {
          const third = b.tones.find((t) => t === 3 || t === 4), fifth = b.tones.find((t) => t >= 6 && t <= 8);
          const pcs = [0, third, fifth].filter((t) => t !== undefined).map((t) => mod(b.root + t, 12));
          let dmin = 99; for (let m = prev.midi - 11; m <= prev.midi + 11; m++) if (pcs.includes(mod(m, 12)) && m !== prev.midi) dmin = Math.min(dmin, Math.abs(m - prev.midi));
          const moved = Math.abs(b.midi - prev.midi);
          ok = b.r35 && moved <= Math.max(2, dmin);
          why = !b.r35 ? `${b.label} is not the root, third or fifth` : ok ? `${b.label}, ${moved} semitone${moved === 1 ? '' : 's'} away` : `${b.label} by a leap of ${moved} semitones; a target was ${dmin} away`;
        }
        checks.nearest.push({ b, ok, why });
      }
    });
    // 5. Per bar.
    const bars = barsOf(beats, num);
    bars.forEach((bar, k) => {
      if (!bar.full) return;
      const prev = k > 0 ? bars[k - 1] : null, repeat = !!(prev && prev.full && prev.sig === bar.sig);
      const ok = !bar.arp && !repeat, why = bar.arp ? 'only the arpeggio from the root' : repeat ? 'the same as the bar before' : 'fresh';
      bar.repeat = repeat;
      bar.beats.forEach((b) => checks.fresh.push({ b, ok, why, bar: k }));
    });

    const id = opts.drill && checks[opts.drill] ? opts.drill : null;
    let drill = null;
    if (id) {
      const list = checks[id]; list.forEach((c) => mark(c.b, c.ok, c.why));
      const units = id === 'fresh' ? new Map(list.map((c) => [c.bar, c.ok])) : null;
      const total = units ? units.size : list.length, ok = units ? Array.from(units.values()).filter(Boolean).length : list.filter((c) => c.ok).length;
      drill = { id, name: DRILLS.find((d) => d.id === id).name, ok, total, unit: id === 'fresh' ? 'bars' : id === 'approach' || id === 'nearest' ? 'chord changes' : 'beats' };
    }

    // The free report: the same checks as descriptions.
    const count = (list) => ({ ok: list.filter((c) => c.ok).length, total: list.length });
    const heard = beats.filter((b) => b.midi !== null);
    const changes = beats.filter((b, i) => b.change && i > 0 && b.midi !== null && beats[i - 1].midi !== null);
    const types = {}; changes.forEach((b) => { const k = arrival(b.midi - beats[beats.indexOf(b) - 1].midi).replace(/a leap of \d+ semitones/, 'a leap'); types[k] = (types[k] || 0) + 1; });
    const firsts = beats.filter((b) => b.change && b.midi !== null && b.known);
    const ivs = []; for (let i = 1; i < beats.length; i++) if (beats[i].midi !== null && beats[i - 1].midi !== null) ivs.push(beats[i].midi - beats[i - 1].midi);
    const fullBars = bars.filter((b) => b.full);
    const free = {
      heard: heard.length, beats: beats.length,
      rootOnChange: { ok: firsts.filter((b) => b.deg === 0).length, total: firsts.length },
      halfStep: count(checks.approach.map((c) => ({ ok: /^half step/.test(c.why) }))), arrivals: types,
      strongChordTone: count(checks.tones), weakHalfStep: count(checks.chrom), nearest: count(checks.nearest),
      leapToRoot: changes.filter((b) => b.deg === 0 && Math.abs(b.midi - beats[beats.indexOf(b) - 1].midi) > 4).length,
      arpBars: fullBars.filter((b) => b.arp).length, repeatBars: fullBars.filter((b) => b.repeat).length, bars: fullBars.length,
      steps: { ok: ivs.filter((v) => Math.abs(v) <= 2 && v !== 0).length, total: ivs.length },
      outside: { ok: heard.filter((b) => b.known && !b.inScale).length, total: heard.filter((b) => b.known).length },
      low: heard.length ? Math.min(...heard.map((b) => b.midi)) : null, high: heard.length ? Math.max(...heard.map((b) => b.midi)) : null,
    };
    return { beats, drill, marks, free };
  }

  RP.walking = { DRILLS, APPROACH, analyse, degreeName };
})(typeof window !== 'undefined' ? (window.RP = window.RP || {}) : (globalThis.RP = globalThis.RP || {}));
