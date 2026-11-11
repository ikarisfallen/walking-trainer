// Rhythm generation, either random or over a song's chord changes. Positions and
// lengths are measured in sixteenth-note "units" (a triplet eighth is 4/3 of a unit).
(function (RP) {
  'use strict';

  const NOTE_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

  const METERS = {
    '4/4': { num: 4, den: 4, units: 16, beat: 4, click: 4 },
    '3/4': { num: 3, den: 4, units: 12, beat: 4, click: 4 },
    '2/4': { num: 2, den: 4, units: 8, beat: 4, click: 4 },
    '6/8': { num: 6, den: 8, units: 12, beat: 6, click: 2, compound: true },
  };

  const BASE = [
    { key: 'w', units: 16, vf: 'w' },
    { key: 'h', units: 8, vf: 'h' },
    { key: 'q', units: 4, vf: 'q' },
    { key: '8', units: 2, vf: '8' },
    { key: '16', units: 1, vf: '16' },
  ];

  // Difficulty presets (level 1–5). Dotted notes are a separate toggle (off by default).
  const LEVELS = {
    1: { durations: { w: true, h: true, q: true, 8: false, 16: false }, triplets: false, syncopation: false, restPct: 0 },
    2: { durations: { w: true, h: true, q: true, 8: false, 16: false }, triplets: false, syncopation: false, restPct: 15 },
    3: { durations: { w: false, h: true, q: true, 8: true, 16: false }, triplets: false, syncopation: false, restPct: 20 },
    4: { durations: { w: false, h: true, q: true, 8: true, 16: true }, triplets: false, syncopation: true, restPct: 20 },
    5: { durations: { w: false, h: true, q: true, 8: true, 16: true }, triplets: true, syncopation: true, restPct: 25 },
  };

  // Added, shortest last, when the chosen values can't fill a chord's span
  // (e.g. half notes only, but a bar with four chords).
  const FALLBACK = [
    { units: 4, vf: 'q', dotted: false },
    { units: 2, vf: '8', dotted: false },
    { units: 1, vf: '16', dotted: false },
  ];

  const rand = (n) => Math.floor(Math.random() * n);
  // Beat 1 rests this many times as often as other spots (capped at 50%).
  const DOWNBEAT_REST = 2.2;

  // Weighted shuffle (Efraimidis–Spirakis).
  function shuffle(items) {
    return items
      .map((it) => ({ it, k: Math.pow(Math.random(), 1 / (it.weight || 1)) }))
      .sort((a, b) => b.k - a.k)
      .map((x) => x.it);
  }

  function durationOptions(s, meter) {
    const out = [];
    for (const b of BASE) {
      if (!s.durations[b.key]) continue;
      out.push({ units: b.units, vf: b.vf, dotted: false });
      if (s.dotted && b.key !== '16') out.push({ units: b.units * 1.5, vf: b.vf, dotted: true, weight: 0.8 });
    }
    if (s.triplets && !meter.compound) out.push({ units: 4, vf: '8', triplet: true, weight: 0.7 });
    return out;
  }

  // Can a note of length d start at pos (in a span ending at end) and still read cleanly?
  function fits(pos, end, d, meter, sync) {
    const stop = pos + d.units;
    if (stop > end) return false;
    const b = meter.beat;
    if (d.triplet) return pos % b === 0;
    if (d.units < b) return Math.floor(pos / b) === Math.floor((stop - 1) / b); // stays inside its beat
    if (meter.compound && d.units % b !== 0) return false;
    if (pos % b === 0) return true;
    // Syncopation: a quarter or dotted quarter may start on an off-beat eighth (eighth–quarter–eighth).
    return !!sync && !meter.compound && pos % (b / 2) === 0 && d.units <= 6;
  }

  function fillSpan(opts, meter, sync, start, end) {
    const dead = new Set();
    function go(pos) {
      if (pos === end) return [];
      if (dead.has(pos)) return null;
      for (const d of shuffle(opts.filter((d) => fits(pos, end, d, meter, sync)))) {
        const rest = go(pos + d.units);
        if (rest) return [Object.assign({ pos }, d), ...rest];
      }
      dead.add(pos);
      return null;
    }
    return go(start);
  }

  // One bar, or the part of it the spans cover. Beat 1 gets a rest more often
  // than other spots, so it's no more likely to hold a new note than any other
  // beat (every bar has something starting there, unlike the rest of the bar).
  function buildBar(m, spans, ctx) {
    const { opts, meter, s, restP } = ctx;
    const bar = [];
    for (const span of spans) {
      let tokens = fillSpan(opts, meter, s.syncopation, span.start, span.end);
      for (let k = 1; !tokens && k <= FALLBACK.length; k++) {
        tokens = fillSpan(opts.concat(FALLBACK.slice(0, k)), meter, s.syncopation, span.start, span.end);
      }
      if (!tokens) throw new Error(`Those note values can't fill a ${meter.num}/${meter.den} bar — add shorter values.`);
      const part = [];
      for (const t of tokens) {
        if (t.triplet) {
          const id = ++ctx.triplets;
          for (let i = 0; i < 3; i++) {
            part.push({ measure: m, pos: t.pos + (i * 4) / 3, units: 4 / 3, vf: '8', dotted: false, triplet: id });
          }
        } else {
          part.push({ measure: m, pos: t.pos, units: t.units, vf: t.vf, dotted: t.dotted, triplet: 0 });
        }
      }
      // Off-beat syncopated values stay notes: a rest there reads badly.
      for (const e of part) {
        const p = e.pos === 0 ? ctx.downbeatRestP : restP;
        e.rest = Math.random() < p && !(e.units >= meter.beat && e.pos % meter.beat);
      }
      bar.push(...part);
    }
    // Keep at least one note per bar, and never a triplet of all rests.
    if (bar.every((e) => e.rest)) bar[rand(bar.length)].rest = false;
    const groups = new Set(bar.filter((e) => e.triplet).map((e) => e.triplet));
    for (const g of groups) {
      const tri = bar.filter((e) => e.triplet === g);
      if (tri.every((e) => e.rest)) tri[0].rest = false;
    }
    return bar;
  }

  const wholeBar = (ctx) => [{ start: 0, end: ctx.meter.units }];

  /* ---- call and response: 4-bar phrases ----
   * Bars 1–2 (the call) share one rhythm; bars 3–4 (the response) are new,
   * and bar 3 sometimes opens by quoting the first half of the call. */

  const signature = (bar) => bar.map((e) => `${e.pos}:${e.units}:${e.rest ? 'r' : 'n'}`).join(' ');

  // Copy the part of a bar's rhythm before `upTo` into bar m.
  function copyRhythm(src, m, ctx, upTo) {
    const ids = new Map();
    return src.filter((e) => e.pos < upTo - 1e-6).map((e) => {
      const c = Object.assign({}, e, { measure: m });
      delete c.tie;
      if (c.triplet) {
        if (!ids.has(c.triplet)) ids.set(c.triplet, ++ctx.triplets);
        c.triplet = ids.get(c.triplet);
      }
      return c;
    });
  }

  // Bar m opening with the first half of the call, then new material.
  function quoteCall(call, m, ctx) {
    const { meter } = ctx;
    const half = Math.max(meter.beat, Math.floor(meter.units / 2 / meter.beat) * meter.beat);
    if (half >= meter.units) return null;
    if (call.some((e) => e.pos < half && e.pos + e.units > half + 1e-6)) return null; // a note straddles the middle
    const head = copyRhythm(call, m, ctx, half);
    if (!head.length) return null;
    return head.concat(buildBar(m, [{ start: half, end: meter.units }], ctx));
  }

  // A bar that doesn't just repeat the call.
  function freshBar(m, ctx, call) {
    let bar = null;
    for (let t = 0; t < 6; t++) {
      bar = buildBar(m, wholeBar(ctx), ctx);
      if (signature(bar) !== signature(call)) break;
    }
    return bar;
  }

  // Carry bar a's last note over the barline into bar b's first. Into a chord
  // change on beat 1 only a short note (a beat or less) may do this: it
  // anticipates that chord, as a jazz "push".
  const TIE_CHANCE = 0.4; // into bar 4 of a call-and-response phrase
  const TIE_IN = 0.25;    // into any bar, in Random
  function tieOver(a, b, m, ctx) {
    const head = a[a.length - 1], tail = b[0];
    if (!head || !tail || head.triplet || tail.triplet) return;
    if (ctx.chordOnOne && ctx.chordOnOne.has(m) && head.units > ctx.meter.beat) return;
    head.rest = false;
    tail.rest = false;
    tail.tie = true;
  }

  // Rewrite each run of neighbouring rests in a bar the way it would be written
  // by hand: the largest plain value that starts on its own beat, so a dotted
  // quarter + eighth rest becomes a half rest, or two quarters off the middle.
  function tidyRests(events, meter) {
    const sizes = meter.compound
      ? [{ units: 6, vf: 'q', dotted: true }, { units: 2, vf: '8' }, { units: 1, vf: '16' }]
      : [{ units: 8, vf: 'h' }, { units: 4, vf: 'q' }, { units: 2, vf: '8' }, { units: 1, vf: '16' }];
    const out = [];
    for (let i = 0; i < events.length;) {
      const first = events[i];
      if (!first.rest || first.triplet) { out.push(first); i++; continue; }
      let end = first.pos + first.units;
      let k = i + 1;
      while (k < events.length && events[k].rest && !events[k].triplet && events[k].measure === first.measure) {
        end += events[k].units;
        k++;
      }
      for (let pos = first.pos; pos < end;) {
        const size = sizes.find((z) => pos % z.units === 0 && pos + z.units <= end);
        out.push({ measure: first.measure, pos, units: size.units, vf: size.vf, dotted: !!size.dotted, triplet: 0, rest: true });
        pos += size.units;
      }
      i = k;
    }
    return out;
  }

  // n bars. s.phrase picks how they relate: 'random', 'loop' (one 2-bar rhythm
  // repeated), or 'call' (whole 4-bar groups become call and response).
  function buildBars(n, ctx) {
    const units = ctx.meter.units;
    const phrase = ctx.s.phrase;
    const bars = [];
    if (phrase === 'loop') {
      const first = buildBar(0, wholeBar(ctx), ctx);
      const second = freshBar(1, ctx, first);
      for (let m = 0; m < n; m++) bars[m] = copyRhythm(m % 2 ? second : first, m, ctx, units);
      return tidyRests(bars.flat(), ctx.meter);
    }
    for (let g = 0; g < n; g += 4) {
      if (phrase !== 'call' || g + 4 > n) {
        for (let m = g; m < Math.min(n, g + 4); m++) bars[m] = buildBar(m, wholeBar(ctx), ctx);
        continue;
      }
      const call = buildBar(g, wholeBar(ctx), ctx);
      bars[g] = call;
      bars[g + 1] = copyRhythm(call, g + 1, ctx, units);
      bars[g + 2] = (Math.random() < 0.5 && quoteCall(call, g + 2, ctx)) || freshBar(g + 2, ctx, call);
      bars[g + 3] = freshBar(g + 3, ctx, call);
      if (Math.random() < TIE_CHANCE) tieOver(bars[g + 2], bars[g + 3], g + 3, ctx);
    }
    // In Random, notes may also carry over any barline.
    if (phrase === 'random') for (let m = 1; m < n; m++) if (Math.random() < TIE_IN) tieOver(bars[m - 1], bars[m], m, ctx);
    return tidyRests(bars.flat(), ctx.meter);
  }

  function finish(events, meter, extra) {
    events.forEach((e, i) => {
      e.index = i;
      e.start = e.measure * meter.units + e.pos;
    });
    const measures = events.length ? events[events.length - 1].measure + 1 : 0;
    return Object.assign({ meter, measures, events, totalUnits: measures * meter.units, bars: [], chords: [] }, extra);
  }

  function context(s, meter) {
    const restP = (s.restPct || 0) / 100;
    const ctx = { opts: durationOptions(s, meter), meter, s, restP, downbeatRestP: Math.min(0.5, restP * DOWNBEAT_REST), triplets: 0 };
    if (!ctx.opts.length) throw new Error('Pick at least one note value.');
    return ctx;
  }

  // Random pattern with root symbols picked from s.roots.
  function generate(s) {
    const meter = METERS[s.meter] || METERS['4/4'];
    const ctx = context(s, meter);
    const pattern = finish(buildBars(s.measures, ctx), meter, { meterName: s.meter });
    placeRoots(pattern.events, s);
    pattern.chords = pattern.events.filter((e) => e.label)
      .map((e) => ({ start: e.start, label: e.label, root: e.root, tones: [] }));
    return pattern;
  }

  // The whole form of a song: song.bars[i].ch = [[beat, label, rootPc, tones], …].
  // The rhythm ignores the chords; each chord symbol sits at its own beat, and
  // each note plays the chord sounding when it starts.
  function generateFromSong(song, s) {
    const meter = METERS[song.meter] || METERS['4/4'];
    const ctx = context(s, meter);
    const beatUnits = meter.compound ? meter.beat : meter.units / meter.num;
    const chords = [];
    ctx.chordOnOne = new Set(); // bars that change chord on beat 1
    song.bars.forEach((b, m) => b.ch.forEach((c) => {
      if (!c[1]) return;
      const chord = { start: m * meter.units + c[0] * beatUnits, label: c[1], root: c[2], tones: c[3] || [] };
      const prev = chords[chords.length - 1];
      if (c[0] === 0 && (!prev || prev.label !== chord.label)) ctx.chordOnOne.add(m);
      chords.push(chord);
    }));
    const pattern = finish(buildBars(song.bars.length, ctx), meter, {
      meterName: song.meter, song: song.title, chords,
      bars: song.bars.map((b, i) => ({ section: b.sec || null, number: b.no || i + 1 })),
    });
    const chordAt = (u) => {
      let cur = null;
      for (const c of chords) { if (c.start <= u + 1e-6) cur = c; else break; }
      return cur;
    };
    pattern.events.forEach((e, i) => {
      let c = null;
      if (e.tie) c = pattern.events[i - 1].chordNow;
      else if (!e.rest) {
        c = chordAt(e.start);
        // A short note tied into a chord change on beat 1 anticipates that chord.
        const next = pattern.events[i + 1];
        if (next && next.tie && ctx.chordOnOne.has(next.measure) && e.units <= meter.beat) c = chordAt(next.start);
      }
      e.chordNow = c;
      e.root = c ? c.root : null;
      e.tones = c ? c.tones : [];
    });
    pattern.events.forEach((e) => { delete e.chordNow; });
    return pattern;
  }

  // Chord-root symbols: 1..maxRoots per bar, each on a note (not a rest). A new
  // symbol always changes the root, so with a single root only the first appears.
  function placeRoots(events, s) {
    const roots = s.roots && s.roots.length ? s.roots.slice() : [0];
    const maxPer = Math.max(1, s.maxRoots || 1);
    let current = null;
    for (const e of events) { e.label = null; e.tones = []; e.root = null; }
    for (let m = 0; m < s.measures; m++) {
      const notes = events.filter((e) => e.measure === m && !e.rest && !e.tie);
      if (!notes.length) continue;
      const k = 1 + rand(Math.min(maxPer, notes.length));
      const picked = new Set();
      if (m === 0) picked.add(notes[0]);
      while (picked.size < k) picked.add(notes[rand(notes.length)]);
      for (const e of notes) {
        if (picked.has(e)) {
          const choices = roots.filter((r) => r !== current);
          if (current === null || choices.length) {
            current = (choices.length ? choices : roots)[rand((choices.length ? choices : roots).length)];
            e.label = NOTE_NAMES[current];
          }
        }
        e.root = current;
      }
    }
    // A tied continuation sounds the note it continues.
    events.forEach((e, i) => { if (e.tie && i > 0) e.root = events[i - 1].root; });
  }

  // How long a note sounds, including any tied continuation.
  function soundUnits(pattern, e) {
    let units = e.units;
    for (let k = e.index + 1; pattern.events[k] && pattern.events[k].tie; k++) units += pattern.events[k].units;
    return units;
  }

  // Swing: the "&" of each beat lands at fraction `swing` of the beat instead
  // of halfway (0.5 = straight, 2/3 = triplet swing). Positions in between are
  // stretched or squeezed linearly, so 16ths follow along. Compound meters
  // (6/8) and triplets aren't swung.
  function swingUnits(u, meter, swing) {
    if (!swing || swing === 0.5 || meter.compound) return u;
    const beat = meter.beat, h = beat / 2;
    const b = Math.floor(u / beat + 1e-9);
    const p = u - b * beat;
    const q = p <= h ? (p * swing * beat) / h : swing * beat + ((p - h) * (1 - swing) * beat) / h;
    return b * beat + q;
  }
  function unswingUnits(v, meter, swing) {
    if (!swing || swing === 0.5 || meter.compound) return v;
    const beat = meter.beat, h = beat / 2, mid = swing * beat;
    const b = Math.floor(v / beat + 1e-9);
    const q = v - b * beat;
    return b * beat + (q <= mid ? (q * h) / mid : h + ((q - mid) * h) / ((1 - swing) * beat));
  }

  RP.rhythm = { NOTE_NAMES, METERS, LEVELS, generate, generateFromSong, soundUnits, swingUnits, unswingUnits };
})(window.RP = window.RP || {});
