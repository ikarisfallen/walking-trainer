// Judging a walking line: what each beat's note is against the chord sounding there, drills made of one rule per
// beat, and the free-chorus report. Pure functions: no audio, no DOM.
//
// A pattern is four (or three) quarter notes a bar; each event carries the chord at that beat as
// e.root (pitch class) and e.tones (intervals above the root, e.g. [4, 7, 10]). `results` is the take as
// graded for timing: one entry per written note, with playedMidi (sounding pitch, may be fractional) or
// nothing when the note was missed or its pitch could not be heard.
(function (RP) {
  'use strict';

  const mod = (n, m) => ((n % m) + m) % m;
  const WIDE_CENTS = 25; // within this of the take's own centre, a fretless note is simply in tune

  // A drill is four rules, one for each beat of the bar. The choices, in the order the dropdowns show them.
  // The names say which neighbour a rule looks at: "nearest" rules look back at the note before, "chromatic" rules
  // look ahead to the note after. Every combination of rules can be satisfied (checked by trying them all).
  // Each is [code, name, heading]: the dropdown lists the rules under their headings.
  const G1 = 'One degree of the chord', G2 = 'Chord tones', G3 = 'From the note before', G4 = 'Into the very next note', G5 = 'Around the target (beat 1 of the next chord)';
  const RULES = [
    ['any', '(any)', ''],
    ['1', '1', G1], ['3', '3', G1], ['5', '5', G1], ['7', '7', G1], ['2', '2', G1], ['4', '4', G1], ['6', '6', G1],
    ['tone', 'chord tone (1 3 5 7)', G2], ['triad', 'triad (1 3 5)', G2],
    ['near', 'nearest triad', G3], ['nearc', 'nearest chord tone', G3],
    ['chrom', 'half step into next', G4], ['above', 'half step above next', G4], ['below', 'half step below next', G4],
    ['tu1', 'scale step above target', G5], ['td1', 'scale step below target', G5], ['tu2', '2 scale steps above target', G5], ['td2', '2 scale steps below target', G5],
    ['tca', 'half step above target', G5], ['tcb', 'half step below target', G5], ['tap', 'any target approach', G5],
  ];
  // "Target" rules are measured from the target: the first note of the next chord (or of the next bar, when the chord
  // carries on), however many beats away that is. Each lists which of the notes round the target it accepts.
  const TARGET = { tu1: ['u1'], td1: ['d1'], tu2: ['u2'], td2: ['d2'], tca: ['ca'], tcb: ['cb'], tap: ['u1', 'd1', 'u2', 'd2', 'ca', 'cb'] };
  const isTarget = (r) => Object.prototype.hasOwnProperty.call(TARGET, r);
  const WANT = { tu1: 'a scale step above', td1: 'a scale step below', tu2: 'two scale steps above', td2: 'two scale steps below', tca: 'a half step above', tcb: 'a half step below', tap: 'one or two scale steps or a half step above or below' };
  const ANY = ['any', 'any', 'any', 'any'];
  // Built-in drills. `special` drills are judged a whole bar at a time, so the four rules do not describe them.
  const DRILLS = [
    { id: 'free', name: 'Free chorus (report only)', rules: ANY },
    { id: 'approach', name: '1 · Half step into the next bar', rules: ['any', 'any', 'any', 'chrom'] },
    { id: 'tones', name: '2 · Chord tones on beats 1 and 3', rules: ['tone', 'any', 'tone', 'any'] },
    { id: 'chrom', name: '3 · Chromatic on 2 and 4', rules: ['any', 'chrom', 'any', 'chrom'] },
    { id: 'nearest', name: '4 · Nearest target on beat 1', rules: ['near', 'any', 'any', 'any'] },
    { id: 'fresh', name: '5 · No 1-3-5-7 bars, no repeats', rules: ANY, special: true, hint: 'No bar that is only the arpeggio from the root, and no bar that repeats the one before it. This one is judged a bar at a time, so the four boxes do not apply.' },
    { id: 'both', name: '6 · Chord tones on 1 and 3, half step into the next bar', rules: ['tone', 'any', 'tone', 'chrom'] },
    { id: 'third', name: '7 · Third on beat 1, half step into the next bar', rules: ['3', 'any', 'tone', 'chrom'] },
    { id: 'overunder', name: '8 · Over then under: scale step above, half step below, target', rules: ['tone', 'any', 'tu1', 'tcb'] },
    { id: 'underover', name: '9 · Under then over: half step below, scale step above, target', rules: ['tone', 'any', 'tcb', 'tu1'] },
    { id: 'walkdown', name: '10 · Walk down into the target by scale steps', rules: ['tone', 'any', 'tu2', 'tu1'] },
    { id: 'walkup', name: '11 · Walk up into the target by scale steps', rules: ['tone', 'any', 'td2', 'td1'] },
  ];
  const ORD = { 1: 'root', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th', 6: '6th', 7: '7th' };
  const cleanRules = (r) => [0, 1, 2, 3].map((i) => (r && RULES.some((x) => x[0] === r[i]) ? r[i] : 'any'));

  // What a set of rules asks for, in words.
  function describe(rules) {
    const r = cleanRules(rules);
    if (r.every((x) => x === 'any')) return 'Walk however you like. The report describes the line; nothing is marked right or wrong.';
    const say = (x, last) => x === 'any' ? 'anything' : x === 'tone' ? 'a chord tone (1, 3, 5 or 7)' : x === 'triad' ? 'the root, third or fifth' : x === 'near' ? 'the root, third or fifth nearest to the note before (any octave; measured inside F1 to F3)' : x === 'nearc' ? 'the chord tone (1, 3, 5 or 7) nearest to the note before (any octave; measured inside F1 to F3)'
      : x === 'chrom' ? `a half step above or below the ${last ? 'first note of the next bar' : 'next note'}` : x === 'above' ? `a half step above the ${last ? 'first note of the next bar' : 'next note'}`
        : x === 'below' ? `a half step below the ${last ? 'first note of the next bar' : 'next note'}` : isTarget(x) ? `${WANT[x]} the target` : `the ${ORD[x]} of the chord`;
    return r.map((x, i) => `Beat ${i + 1}: ${say(x, i === 3)}.`).join(' ') + (r.some(isTarget) ? ' The target is the first note you play on the next chord (or in the next bar, when the chord carries on); scale steps come from the scale of the chord you are on when you play the approach note. Any octave counts.' : '') + ' Two chords in a bar: each chord uses Beat 1 then Beat 4. A chord on every beat: each uses Beat 1.';
  }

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
  // The semitones above the root that count as scale degree n (1 to 7) of this chord. The chord's own third, fifth and
  // seventh are used where it has them; the rest come from the chord's scale. Where a chord leaves a degree open
  // (the 7th of a plain triad, the 2nd of a half-diminished chord), both usual choices count.
  function degreeSemis(n, tones) {
    const has = (x) => tones.includes(x), sc = scaleOf(tones);
    const third = tones.find((t) => t === 3 || t === 4), fifth = tones.find((t) => t >= 6 && t <= 8);
    if (n === 1) return [0];
    if (n === 3) return third !== undefined ? [third] : [3, 4];
    if (n === 5) return fifth !== undefined ? [fifth] : [7];
    if (n === 7) return has(3) && has(6) && has(9) ? [9] : has(10) ? [10] : has(11) ? [11] : has(3) ? [10, 11] : [11, 10];
    if (n === 2) return sc.includes(1) ? [1, 2] : [2];
    if (n === 4) return [5];
    return sc.includes(9) && sc.includes(8) ? [8, 9] : sc.includes(9) ? [9] : [8]; // 6
  }

  // One entry per written note, in order.
  function beatsOf(pattern, results) {
    const byIndex = new Map(results.map((x) => [x.index, x]));
    const beat = pattern.meter.beat, chords = pattern.chords || [];
    let ci = 0, lastLabel = null;
    // A fretless bass (or one tuned a little off) sits consistently sharp or flat. Find where this take's notes sit
    // between the semitones, on average, and name each note from there, so a line played 30 cents sharp throughout
    // is not read as a mix of right notes and their upper neighbours. The average is taken round the circle, so
    // "49 cents sharp" and "49 cents flat" count as close together.
    const raws = results.map((x) => x.playedMidi).filter((v) => v !== null && v !== undefined);
    let centre = 0;
    if (raws.length >= 4) { let sx = 0, sy = 0; raws.forEach((v) => { const a = 2 * Math.PI * (v - Math.floor(v)); sx += Math.cos(a); sy += Math.sin(a); }); centre = Math.atan2(sy, sx) / (2 * Math.PI); }
    const beats = pattern.events.filter((e) => !e.rest && !e.tie).map((e) => {
      const x = byIndex.get(e.index), raw = x && x.playedMidi !== null && x.playedMidi !== undefined ? x.playedMidi - centre : null;
      const midi = raw === null ? null : Math.round(raw) + 12; // written pitch: bass sounds an octave lower
      let change = false;
      while (ci < chords.length && chords[ci].start <= e.start + 1e-6) { if (Math.abs(chords[ci].start - e.start) < 1e-6 && chords[ci].label !== lastLabel) change = true; lastLabel = chords[ci].label; ci++; }
      const tones = e.tones || [], known = e.root !== null && e.root !== undefined;
      const deg = midi === null || !known ? null : mod(midi - e.root, 12);
      const third = tones.find((t) => t === 3 || t === 4), fifth = tones.find((t) => t >= 6 && t <= 8);
      return {
        index: e.index, measure: e.measure, pos: Math.round(e.pos / beat), start: e.start, midi, known, root: known ? e.root : null, tones,
        change, deg, label: deg === null ? null : degreeName(deg, tones), chordTone: deg !== null && (deg === 0 || tones.includes(deg)),
        r35: deg !== null && (deg === 0 || deg === third || deg === fifth || (fifth === undefined && deg === 7)),
        inScale: deg !== null && scaleOf(tones).includes(deg), cents: raw === null ? null : Math.round((raw - Math.round(raw)) * 100),
      };
    });
    beats.centre = Math.round(centre * 100);
    // Which of the four rules each beat uses. With one chord in the bar, the beats take the boxes in order. With
    // several chords, each chord starts on box 1 and its last beat takes box 4, the box that leads into what comes
    // next: a chord lasting two beats uses boxes 1 and 4, one lasting three uses 1, 2 and 4, and a chord on every
    // beat uses box 1 each time.
    const num = pattern.meter.num; let k = 0, measure = -1; const split = new Set();
    beats.forEach((b) => { if (b.change && b.pos > 0) split.add(b.measure); });
    beats.forEach((b) => {
      if (b.measure !== measure || b.change) k = 0; else k++;
      measure = b.measure;
      b.slot = split.has(b.measure) ? k : slotOf(b.pos, num);
      b.inChord = k;
    });
    beats.forEach((b, i) => {
      if (!split.has(b.measure) || b.inChord === 0) return;
      const nx = beats[i + 1], lastOfChord = !nx || nx.measure !== b.measure || nx.change;
      b.slot = lastOfChord ? 3 : Math.min(b.inChord, 2);
    });
    // The target of each beat: the next beat that starts a chord or a bar. -1 when the exercise ends first.
    let t = -1;
    for (let i = beats.length - 1; i >= 0; i--) { beats[i].target = t; if (i === 0 || beats[i].change || beats[i].measure !== beats[i - 1].measure) t = i; }
    return beats;
  }

  // The notes round a target note T (written pitch), as seen from beat tb, the beat the approach note is played on:
  // one and two scale steps above and below, and the half step below. The scale is that of the chord sounding on tb
  // (the current chord, not the target's), with its chord tones added.
  function around(tb, T) {
    if (!tb.known) return { ca: T + 1, cb: T - 1 };
    const set = scaleOf(tb.tones).concat([0], tb.tones).map((x) => mod(x, 12)), deg = mod(T - tb.root, 12);
    const up = (from) => { for (let k = 1; k <= 12; k++) if (set.includes(mod(from + k, 12))) return k; return 12; };
    const dn = (from) => { for (let k = 1; k <= 12; k++) if (set.includes(mod(from - k, 12))) return k; return 12; };
    const u1 = T + up(deg), d1 = T - dn(deg);
    return { u1, d1, u2: u1 + up(u1 - T + deg), d2: d1 - dn(deg - (T - d1)), ca: T + 1, cb: T - 1 };
  }
  // The look-ahead rules go by note name, not octave: a pitch reader can put a bass note in the wrong octave, and an
  // approach note refused for that would only be frustrating.
  const hasPc = (list, m) => list.some((x) => mod(x - m, 12) === 0);
  const fold = (d) => mod(d + 6, 12) - 6; // an interval brought within the octave: -6 to 5
  const nearOct = (m, ref) => { const v = ref + fold(m - ref); return v < LOWEST ? v + 12 : v; }; // m's note name, in the octave nearest ref
  // The notes a target rule accepts for target T (in T's own octave; any octave of them counts).
  function approaches(rule, tb, T) { const a = around(tb, T); return TARGET[rule].map((k) => a[k]).filter((m) => m !== undefined); }
  // Where note m sits against target T, in words. `it` names the target ("the target", "this note").
  function relation(m, tb, T, rule, it) {
    m = T + fold(m - T);
    const a = around(tb, T), d = m - T;
    return (rule === 'tcb' && m === a.cb ? 'a half step below ' : rule === 'tca' && m === a.ca ? 'a half step above ' : m === a.u1 ? 'a scale step above ' : m === a.d1 ? 'a scale step below ' : m === a.cb ? 'a half step below ' : m === a.ca ? 'a half step above '
      : m === a.u2 ? 'two scale steps above ' : m === a.d2 ? 'two scale steps below ' : d === 0 ? 'the same note as ' : `${Math.abs(d)} semitone${Math.abs(d) === 1 ? '' : 's'} ${d > 0 ? 'above' : 'below'} `) + it;
  }

  const arrival = (iv) => iv === -1 ? 'half step from above' : iv === 1 ? 'half step from below' : iv === -2 ? 'whole step from above' : iv === 2 ? 'whole step from below'
    : iv === 5 || iv === -7 ? 'from the fifth' : iv === 0 ? 'the same note' : `a leap of ${Math.abs(iv)} semitones`;

  // The "nearest" rules never ask for a note above this: F3 as it sounds, written F4 on the staff.
  const HIGHEST = 65;
  // Is b a target of its chord (the root, third or fifth; with `all`, the seventh as well), no higher than HIGHEST,
  // and no further from the note before than the closest target in range?
  function nearest(b, prev, all) {
    if (b.midi === null || prev.midi === null) return { ok: false, why: 'not heard' };
    // Octaves as heard are not trusted. The note before is brought inside the range (F1 to F3 as it sounds), and this
    // note is read in the octave closest to it, also inside the range.
    const inRange = (v) => { while (v > HIGHEST) v -= 12; while (v < LOWEST) v += 12; return v; };
    prev = { midi: inRange(prev.midi) };
    b = Object.assign({}, b, { midi: inRange(prev.midi + fold(b.midi - prev.midi)) });
    const third = b.tones.find((t) => t === 3 || t === 4), fifth = b.tones.find((t) => t >= 6 && t <= 8);
    const pcs = (all ? [0].concat(b.tones) : [0, third, fifth]).filter((t) => t !== undefined).map((t) => mod(b.root + t, 12));
    const inSet = all ? b.chordTone : b.r35, what = all ? 'a chord tone' : 'the root, third or fifth';
    let dmin = 99; for (let m = Math.max(LOWEST, prev.midi - 11); m <= Math.min(HIGHEST, prev.midi + 11); m++) if (pcs.includes(mod(m, 12)) && m !== prev.midi) dmin = Math.min(dmin, Math.abs(m - prev.midi));
    const moved = Math.abs(b.midi - prev.midi), ok = inSet && b.midi <= HIGHEST && moved <= Math.max(2, dmin);
    return { ok, why: !inSet ? `${b.label} is not ${what}` : b.midi > HIGHEST ? `${b.label} is above F3, the top of the range for this rule`
      : ok ? `${b.label}, ${moved} semitone${moved === 1 ? '' : 's'} away` : `${b.label} by a leap of ${moved} semitones; a target was ${dmin} away` };
  }

  // Which of the four rules a beat uses. In 3/4 the last beat takes the fourth rule (the one that leads into the next
  // bar), so the third box is unused there.
  const slotOf = (pos, num) => (num === 4 ? pos : pos === 0 ? 0 : pos === num - 1 ? 3 : Math.min(pos, 2));

  // The note with one of these pitch classes that is closest to `ref` (written pitch), never below the bass's lowest
  // note. `not` is a pitch to leave out. Of two equally close, the lower.
  const LOWEST = 41; // written F2, the open low string of a bass tuned in fifths from F
  function closest(pcs, ref, not, top) {
    let best = null;
    for (let m = Math.max(LOWEST, ref - 12); m <= Math.min(ref + 12, top === undefined ? 999 : top); m++) {
      if (!pcs.includes(mod(m, 12)) || m === not) continue;
      if (best === null || Math.abs(m - ref) < Math.abs(best - ref)) best = m;
    }
    return best;
  }
  // A note that would have met the rule, as close as possible to the one played (written pitch), or null.
  function wanted(rule, b, prev, next, tb) {
    if (b.midi === null) return null;
    if (isTarget(rule)) {
      if (!tb || tb.midi === null) return null;
      const c = approaches(rule, b, tb.midi).map((m) => nearOct(m, b.midi));
      return c.length ? c.reduce((p, q) => (Math.abs(q - b.midi) < Math.abs(p - b.midi) ? q : p)) : null;
    }
    if (rule === 'chrom' || rule === 'above' || rule === 'below') {
      if (!next || next.midi === null) return null;
      const c = (rule === 'above' ? [next.midi + 1] : rule === 'below' ? [next.midi - 1] : [next.midi - 1, next.midi + 1]).map((m) => nearOct(m, b.midi));
      return c.length ? c.reduce((p, q) => (Math.abs(q - b.midi) < Math.abs(p - b.midi) ? q : p)) : null;
    }
    if (!b.known) return null;
    const third = b.tones.find((t) => t === 3 || t === 4), fifth = b.tones.find((t) => t >= 6 && t <= 8);
    const pcs = (list) => list.filter((t) => t !== undefined).map((t) => mod(b.root + t, 12));
    if (rule === 'near' || rule === 'nearc') return prev && prev.midi !== null ? closest(pcs(rule === 'nearc' ? [0].concat(b.tones) : [0, third, fifth]), prev.midi, prev.midi, HIGHEST) : null;
    if (rule === 'tone') return closest(pcs([0].concat(b.tones)), b.midi);
    if (rule === 'triad') return closest(pcs([0, third, fifth]), b.midi);
    return closest(pcs(degreeSemis(+rule, b.tones)), b.midi);
  }

  // One check per judged beat: [{ b, ok, why, want }]. `want` is a note that would have met the rule, on a miss. Beats whose rule is "any" are not judged, nor is a beat whose rule
  // needs a neighbour it does not have (the last beat of the exercise cannot lead anywhere). `byPosition` ignores
  // chord changes inside the bar and uses the beat's place in the bar (for the report's fixed descriptions).
  function judge(beats, rules, num, byPosition) {
    const out = [];
    beats.forEach((b, i) => {
      const rule = rules[byPosition ? slotOf(b.pos, num) : b.slot], prev = i > 0 ? beats[i - 1] : null, next = beats[i + 1] || null;
      if (rule === 'any') return;
      const n0 = out.length;
      if (rule === 'chrom' || rule === 'above' || rule === 'below') {
        if (!next) return;
        const heard = b.midi !== null && next.midi !== null, iv = heard ? fold(next.midi - b.midi) : null; // by note name; negative: this note is above the next
        const ok = heard && (rule === 'chrom' ? Math.abs(iv) === 1 : rule === 'above' ? iv === -1 : iv === 1);
        const where = iv === -1 ? 'a half step above the next note' : iv === 1 ? 'a half step below the next note' : `${Math.abs(iv)} semitones from the next note`;
        out.push({ b, ok, why: !heard ? 'not heard' : ok ? where : Math.abs(iv) === 1 ? `${where}, not ${rule === 'above' ? 'above' : 'below'} it` : `${where}, not a half step` });
      } else if (isTarget(rule)) {
        const tb = b.target >= 0 ? beats[b.target] : null;
        if (!tb || (!b.known && rule !== 'tcb' && rule !== 'tca')) return;
        const heard = b.midi !== null && tb.midi !== null, ok = heard && hasPc(approaches(rule, b, tb.midi), b.midi);
        const rel = heard ? relation(b.midi, b, tb.midi, rule, 'the target') : '';
        out.push({ b, ok, why: b.midi === null ? 'not heard' : tb.midi === null ? 'the target was not heard' : ok ? rel : `${rel}, not ${WANT[rule]} it`.replace(', it', ' it') });
      } else if (rule === 'near' || rule === 'nearc') {
        if (!prev || !b.known) return;
        out.push(Object.assign({ b }, nearest(b, prev, rule === 'nearc')));
      } else if (rule === 'triad') {
        if (!b.known) return;
        out.push({ b, ok: b.r35, why: b.midi === null ? 'not heard' : b.r35 ? `${b.label}, in the triad` : `${b.label} is not the root, third or fifth` });
      } else if (rule === 'tone') {
        if (!b.known) return;
        out.push({ b, ok: b.chordTone, why: b.midi === null ? 'not heard' : b.chordTone ? `${b.label}, a chord tone` : `${b.label} is not a chord tone` });
      } else {
        if (!b.known) return;
        const ok = b.deg !== null && degreeSemis(+rule, b.tones).includes(b.deg);
        out.push({ b, ok, why: b.midi === null ? 'not heard' : ok ? `${b.label}, the ${ORD[rule]}` : `${b.label} is not the ${ORD[rule]}` });
      }
      if (out.length > n0 && !out[n0].ok) out[n0].want = wanted(rule, b, prev, next, b.target >= 0 ? beats[b.target] : null);
    });
    return out;
  }

  // Would `midi` (written pitch) meet `rule` on beat b, coming from prevMidi? Leading rules are not judged here:
  // they are about the note that follows.
  const isLead = (r) => r === 'chrom' || r === 'above' || r === 'below';
  function fits(b, midi, rule, prevMidi) {
    if (rule === 'any' || isLead(rule) || isTarget(rule) || !b.known) return true;
    const deg = mod(midi - b.root, 12), third = b.tones.find((t) => t === 3 || t === 4), fifth = b.tones.find((t) => t >= 6 && t <= 8);
    if (rule === 'tone') return deg === 0 || b.tones.includes(deg);
    if (rule === 'triad') return deg === 0 || deg === third || deg === fifth || (fifth === undefined && deg === 7);
    if (rule === 'near' || rule === 'nearc') {
      const r35 = deg === 0 || deg === third || deg === fifth || (fifth === undefined && deg === 7), chordTone = deg === 0 || b.tones.includes(deg), all = rule === 'nearc';
      return prevMidi === null || prevMidi === undefined ? (all ? chordTone : r35) : nearest(Object.assign({}, b, { midi, r35, chordTone, label: '' }), { midi: prevMidi }, all).ok;
    }
    return degreeSemis(+rule, b.tones).includes(deg);
  }
  const leadsTo = (rule, m) => (rule === 'above' ? [m - 1] : rule === 'below' ? [m + 1] : [m - 1, m + 1]);

  // Step mode: one note at a time, with no tempo. `played` holds the notes accepted so far (written pitch, one per
  // beat) and `midi` is the note just played for the next beat. Returns null when the exercise is already full, or
  // { ok, why, index (of the event), beat, label, judged, last }.
  // A leading rule ("a half step above or below the next note") cannot be checked until the next note exists, so
  // it is split in two: the leading note is accepted if it sits a half step from some note that fits the next
  // beat, and the next beat then has to be the note it leads to as well as fitting its own rule.
  // A target rule is split the same way, over more beats: an approach note is accepted if some note that fits the
  // target beat is approached correctly by it and by every approach note already played for that target, and the
  // target beat then has to be such a note.
  function stepCheck(pattern, played, midi, rules) {
    rules = cleanRules(rules);
    const evs = pattern.events.filter((e) => !e.rest && !e.tie), i = played.length;
    if (i >= evs.length) return null;
    const beats = beatsOf(pattern, played.concat([midi]).map((m, k) => ({ index: evs[k].index, playedMidi: m - 12 })));
    const b = beats[i], prev = i ? beats[i - 1] : null, next = beats[i + 1] || null;
    b.midi = midi; if (prev) prev.midi = played[i - 1]; // exactly as given: no tuning centre is worked out for one note
    const rule = rules[b.slot], lead = prev ? rules[prev.slot] : null;
    const out = { index: b.index, beat: i, label: b.label, last: i === evs.length - 1, judged: rule !== 'any' || isLead(lead), ok: false, why: '' };
    const name = b.label || 'that';
    if (isLead(lead) && !hasPc(leadsTo(lead, prev.midi), midi)) {
      const d = fold(midi - prev.midi);
      out.why = d === 0 ? 'the same note as the one before, which has to lead here by a half step' : Math.abs(d) === 1 ? `the note before leads here from ${lead === 'above' ? 'above' : 'below'}, not from ${d > 0 ? 'below' : 'above'}` : `${Math.abs(d)} semitones from the note before, which has to lead here by a half step`;
      return out;
    }
    const all = played.concat([midi]);
    const aimed = (j, upto) => { const l = []; for (let k = 0; k < upto; k++) if (beats[k].target === j && isTarget(rules[beats[k].slot])) l.push(k); return l; };
    const misses = (j, T, upto) => aimed(j, upto).find((k) => (beats[k].known || /^tc[ab]$/.test(rules[beats[k].slot])) && !hasPc(approaches(rules[beats[k].slot], beats[k], T), all[k]));
    const mine = aimed(i, i); // approach notes already played that aim at this beat
    if (mine.length) {
      out.judged = true;
      const k = misses(i, midi, i);
      if (k !== undefined) { out.why = `the approach note ${i - k === 1 ? 'before' : `${i - k} beats back`} is ${relation(all[k], beats[k], midi, rules[beats[k].slot], 'this note')}, not ${WANT[rules[beats[k].slot]]} it`.replace(', it', ' it'); return out; }
    }
    if (isTarget(rule)) {
      const j = b.target;
      if (j < 0) { out.ok = true; out.judged = mine.length > 0; out.why = 'the exercise ends before another chord, so there is nothing to aim at'; return out; }
      const tb = beats[j], tr = rules[tb.slot];
      let found = false;
      for (let T = Math.max(LOWEST, midi - 6); T <= midi + 6 && !found; T++) found = fits(tb, T, tr, j === i + 1 ? midi : null) && misses(j, T, i + 1) === undefined;
      if (!found) {
        out.why = aimed(j, i).length ? `${name} and the approach before it do not share a target that fits the next chord` : `${name} is not ${WANT[rule]} any note that fits the first beat of the next chord`.replace(', any', ' any');
        return out;
      }
      out.ok = true; out.why = 'now aim for the target';
      return out;
    }
    if (isLead(rule)) {
      if (next && !leadsTo(rule, midi).some((t) => [t - 12, t, t + 12].some((u) => u >= LOWEST && fits(next, u, rules[next.slot], midi)))) {
        out.why = `${name} is not a half step ${rule === 'above' ? 'above' : rule === 'below' ? 'below' : 'from'} any note that fits the next beat`;
        return out;
      }
      out.ok = true; out.why = next ? 'now land a half step away' : 'the last note';
      return out;
    }
    if ((rule === 'near' || rule === 'nearc') && prev) { const n = nearest(b, prev, rule === 'nearc'); out.ok = n.ok; out.why = n.why; return out; }
    out.ok = fits(b, midi, rule, null);
    out.why = rule === 'any' || !b.known ? (isLead(lead) ? 'a half step from the note before' : mine.length ? 'the note the approach was aiming at' : 'any note goes here')
      : rule === 'tone' ? (out.ok ? `${name}, a chord tone` : `${name} is not a chord tone`)
        : rule === 'triad' ? (out.ok ? `${name}, in the triad` : `${name} is not the root, third or fifth`)
        : rule === 'near' || rule === 'nearc' ? (out.ok ? `${name}, a target` : midi > HIGHEST ? `${name} is above F3, the top of the range for this rule` : `${name} is not ${rule === 'nearc' ? 'a chord tone' : 'the root, third or fifth'}`)
          : out.ok ? `${name}, the ${ORD[rule]}` : `${name} is not the ${ORD[rule]}`;
    return out;
  }

  // Bars as arrays of beats, with what the bar-at-a-time drill needs.
  function barsOf(beats, num) {
    const bars = new Map();
    beats.forEach((b) => { if (!bars.has(b.measure)) bars.set(b.measure, []); bars.get(b.measure).push(b); });
    const list = Array.from(bars.values()).map((bs) => {
      const full = bs.length === num && bs.every((b) => b.midi !== null && b.known);
      const oneChord = bs.filter((b) => b.change).length <= 1 && bs.every((b) => b.root === bs[0].root);
      return { beats: bs, full, oneChord, arp: full && oneChord && bs[0].deg === 0 && bs.every((b) => b.chordTone), sig: full ? bs.map((b) => `${b.root}:${b.deg}`).join(' ') : null };
    });
    list.forEach((bar, k) => { bar.repeat = !!(bar.full && k > 0 && list[k - 1].full && list[k - 1].sig === bar.sig); });
    return list;
  }

  // opts: { rules: four rule codes, name } for a drill made of rules; or { special: 'fresh', name }; or, for the
  // built-in drills, just { drill: id }. With every rule "any" there is no drill, only the report.
  function analyse(pattern, results, opts) {
    opts = opts || {};
    const builtin = opts.drill ? DRILLS.find((d) => d.id === opts.drill) : null;
    const special = opts.special || (builtin && builtin.special ? builtin.id : null);
    const rules = cleanRules(opts.rules || (builtin && builtin.rules));
    const name = opts.name || (builtin && builtin.name) || 'Drill';
    const beats = beatsOf(pattern, results), num = pattern.meter.num, marks = {}, bars = barsOf(beats, num);

    let drill = null;
    if (special === 'fresh') {
      const full = bars.filter((b) => b.full);
      full.forEach((bar) => { const ok = !bar.arp && !bar.repeat, why = bar.arp ? 'only the arpeggio from the root' : bar.repeat ? 'the same as the bar before' : 'fresh'; bar.beats.forEach((b) => { marks[b.index] = { ok, why }; }); });
      drill = { id: 'fresh', name, ok: full.filter((b) => !b.arp && !b.repeat).length, total: full.length, unit: 'bars', perBar: true };
    } else if (rules.some((r) => r !== 'any')) {
      const list = judge(beats, rules, num);
      list.forEach((c) => { marks[c.b.index] = { ok: c.ok, why: c.why, want: c.ok || c.want === undefined ? null : c.want }; });
      drill = { id: opts.drill || 'custom', name, ok: list.filter((c) => c.ok).length, total: list.length, unit: 'beats', rules };
    }

    // The free report: the same kinds of check as descriptions of the whole line.
    const count = (list) => ({ ok: list.filter((c) => c.ok).length, total: list.length });
    const heard = beats.filter((b) => b.midi !== null);
    const changes = beats.filter((b, i) => b.change && i > 0 && b.midi !== null && beats[i - 1].midi !== null);
    const into = (b) => b.midi - beats[beats.indexOf(b) - 1].midi;
    const types = {}; changes.forEach((b) => { const k = arrival(into(b)).replace(/a leap of \d+ semitones/, 'a leap'); types[k] = (types[k] || 0) + 1; });
    const firsts = beats.filter((b) => b.change && b.midi !== null && b.known);
    const ivs = []; for (let i = 1; i < beats.length; i++) if (beats[i].midi !== null && beats[i - 1].midi !== null) ivs.push(beats[i].midi - beats[i - 1].midi);
    const fullBars = bars.filter((b) => b.full);
    const free = {
      heard: heard.length, beats: beats.length,
      rootOnChange: { ok: firsts.filter((b) => b.deg === 0).length, total: firsts.length },
      halfStep: { ok: changes.filter((b) => Math.abs(into(b)) === 1).length, total: changes.length }, arrivals: types,
      strongChordTone: count(judge(beats, ['tone', 'any', 'tone', 'any'], num, true)), weakHalfStep: count(judge(beats, ['any', 'chrom', 'any', 'chrom'], num, true)),
      leapToRoot: changes.filter((b) => b.deg === 0 && Math.abs(into(b)) > 4).length,
      arpBars: fullBars.filter((b) => b.arp).length, repeatBars: fullBars.filter((b) => b.repeat).length, bars: fullBars.length,
      steps: { ok: ivs.filter((v) => Math.abs(v) <= 2 && v !== 0).length, total: ivs.length },
      outside: { ok: heard.filter((b) => b.known && !b.inScale).length, total: heard.filter((b) => b.known).length },
      low: heard.length ? Math.min(...heard.map((b) => b.midi)) : null, high: heard.length ? Math.max(...heard.map((b) => b.midi)) : null,
      // Intonation is described, never judged: where the take sits overall, and how many notes strayed more than a quarter of a semitone from there.
      intonation: { centre: beats.centre, wide: heard.filter((b) => Math.abs(b.cents) > WIDE_CENTS).length, total: heard.length, band: WIDE_CENTS },
    };
    return { beats, drill, marks, free };
  }

  // Step mode: the next beat, from beat i on, that starts a chord or a bar, when its rule names one degree of the
  // chord. Returns { index (of the event), pcs (the pitch classes that degree can be) } or null.
  function upcomingTarget(pattern, i, rules) {
    rules = cleanRules(rules);
    const beats = beatsOf(pattern, []);
    for (let j = Math.max(0, i); j < beats.length; j++) {
      const b = beats[j];
      if (!(j === 0 || b.change || b.measure !== beats[j - 1].measure)) continue;
      const rule = rules[b.slot];
      return /^[1-7]$/.test(rule) && b.known ? { index: b.index, name: ORD[rule], pcs: degreeSemis(+rule, b.tones).map((t) => mod(b.root + t, 12)) } : null;
    }
    return null;
  }

  RP.walking = { DRILLS, RULES, analyse, describe, cleanRules, degreeName, degreeSemis, stepCheck, isTarget, isLead, upcomingTarget };
})(typeof window !== 'undefined' ? (window.RP = window.RP || {}) : (globalThis.RP = globalThis.RP || {}));
