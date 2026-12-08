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
  const G1 = 'One degree of the chord', G2 = 'Chord tones', G3 = 'From the note before', G4 = 'Into the very next note', G5 = 'Around the target (beat 1 of the next chord)', G6 = 'Double stops (two notes plucked together)', G7 = 'Up or down the line';
  const RULES = [
    ['any', '(any)', ''],
    ['1', '1', G1], ['3', '3', G1], ['5', '5', G1], ['7', '7', G1], ['2', '2', G1], ['4', '4', G1], ['6', '6', G1],
    ['tonen', 'chord tone (1 3 5 7), no repeat', G2], ['triadn', 'triad (1 3 5), no repeat', G2],
    ['near', 'nearest triad', G3], ['nearc', 'nearest chord tone', G3], ['betw', 'chord tone between the last two notes', G3], ['betwt', 'triad note between the last two notes', G3],
    ['chrom', 'half step into next', G4], ['above', 'half step above next', G4], ['below', 'half step below next', G4],
    ['tu1', 'scale step above target', G5], ['td1', 'scale step below target', G5], ['tu2', '2 scale steps above target', G5], ['td2', '2 scale steps below target', G5],
    ['tca', 'half step above target', G5], ['tcb', 'half step below target', G5], ['tch', 'half step above or below target', G5], ['ts1', 'scale step above or below target', G5], ['ts2', '2 scale steps above or below target', G5],
    // Two notes at once: the root, and the chord's third a tenth above it. Step mode checks both notes; a timed
    // take, the report and every rule that looks at this beat from another one treat it as the root.
    ['d10', 'root + 3rd a 10th above', G6],
    // A line that keeps going one way. The chord-tone and triad rules are for the strong beats (1 and 3): each is
    // measured from the note two beats back, the last strong beat, so the notes in between are free to be anything.
    // The step rules are for the beats in between and are measured from the note just before. See directional().
    ['ctu', 'chord tone above the note 2 beats back', G7], ['ctd', 'chord tone below the note 2 beats back', G7],
    ['tru', 'triad above the note 2 beats back', G7], ['trd', 'triad below the note 2 beats back', G7],
    ['lsu', 'scale step up from the last note', G7], ['lsd', 'scale step down from the last note', G7],
    ['lhu', 'half step up from the last note', G7], ['lhd', 'half step down from the last note', G7],
  ];
  // [what the note has to be, direction, how many notes back it is measured from]
  const DIR = { ctu: ['tone', 1, 2], ctd: ['tone', -1, 2], tru: ['triad', 1, 2], trd: ['triad', -1, 2], lsu: ['scale', 1, 1], lsd: ['scale', -1, 1], lhu: ['half', 1, 1], lhd: ['half', -1, 1] };
  const isDir = (r) => Object.prototype.hasOwnProperty.call(DIR, r);
  // The same rule going the other way, for the mirrored half of a four-bar drill.
  const FLIP = { ctu: 'ctd', ctd: 'ctu', tru: 'trd', trd: 'tru', lsu: 'lsd', lsd: 'lsu', lhu: 'lhd', lhd: 'lhu', tu1: 'td1', td1: 'tu1', tu2: 'td2', td2: 'tu2', tca: 'tcb', tcb: 'tca', above: 'below', below: 'above' };
  const flipRules = (codes) => codes.map((c) => FLIP[c] || c);
  // "Target" rules are measured from the target: the first note of the next chord (or of the next bar, when the chord
  // carries on), however many beats away that is. Each lists which of the notes round the target it accepts.
  const TARGET = { tu1: ['u1'], td1: ['d1'], tu2: ['u2'], td2: ['d2'], tca: ['ca'], tcb: ['cb'], tch: ['ca', 'cb'], ts1: ['u1', 'd1'], ts2: ['u2', 'd2'] };
  const isTarget = (r) => Object.prototype.hasOwnProperty.call(TARGET, r);
  const WANT = { tu1: 'a scale step above', td1: 'a scale step below', tu2: 'two scale steps above', td2: 'two scale steps below', tca: 'a half step above', tcb: 'a half step below', tch: 'a half step above or below', ts1: 'a scale step above or below', ts2: 'two scale steps above or below' };
  // Step mode: the short mark written in blue over a beat for each rule (the degree rules show their number).
  // An arrow shows where the note sits against what it is measured from: 🔼 above the 🎯 target, 🔽 below it,
  // doubled for two steps, ↕️ for either side; ½ in front means a half step instead of a scale step. The three
  // rules measured from the very next note use slanted arrows: ↘️ come down into it, ↗️ come up into it.
  const HINT = {
    tonen: '◾', triadn: '🔺', near: '🧲🔺', nearc: '🧲◾', betw: '↔️◾', betwt: '↔️🔺',
    chrom: '½➡️', above: '½↘️', below: '½↗️',
    d10: '1+10',
    ctu: '■↑', ctd: '■↓', tru: '▲↑', trd: '▲↓', lsu: '↑', lsd: '↓', lhu: '½↑', lhd: '½↓',
    tu1: '🔼', td1: '🔽', tu2: '⏫', td2: '⏬', tca: '½🔼', tcb: '½🔽', tch: '½↕️', ts1: '↕️', ts2: '2↕️',
  };
  const ANY = ['any', 'any', 'any', 'any'];
  // Built-in drills. `special` drills are judged a whole bar at a time, so the four rules do not describe them.
  const DRILLS = [
    { id: 'free', name: 'Free chorus (report only)', rules: ANY },
    { id: 'approach', name: '1 · Half step into the next bar', rules: ['any', 'any', 'any', 'chrom'] },
    { id: 'tones', name: '2 · Chord tones on beats 1 and 3', rules: ['tonen', 'any', 'tonen', 'any'] },
    { id: 'chrom', name: '3 · Chromatic on 2 and 4', rules: ['any', 'chrom', 'any', 'chrom'] },
    { id: 'nearest', name: '4 · Nearest target on beat 1', rules: ['near', 'any', 'any', 'any'] },
    { id: 'fresh', name: '5 · No 1-3-5-7 bars, no repeats', rules: ANY, special: true, hint: 'No bar that is only the arpeggio from the root, and no bar that repeats the one before it. This one is judged a bar at a time, so the four boxes do not apply.' },
    { id: 'both', name: '6 · Chord tones on 1 and 3, half step into the next bar', rules: ['tonen', 'any', 'tonen', 'chrom'] },
    { id: 'third', name: '7 · Third on beat 1, half step into the next bar', rules: ['3', 'any', 'tonen', 'chrom'] },
    { id: 'overunder', name: '8 · Over then under: scale step above, half step below, target', rules: ['tonen', 'any', 'tu1', 'tcb'] },
    { id: 'underover', name: '9 · Under then over: half step below, scale step above, target', rules: ['tonen', 'any', 'tcb', 'tu1'] },
    { id: 'walkdown', name: '10 · Walk down into the target by scale steps', rules: ['tonen', 'any', 'tu2', 'tu1'] },
    { id: 'walkup', name: '11 · Walk up into the target by scale steps', rules: ['tonen', 'any', 'td2', 'td1'] },
    // Four bars: chord tones on beats 1 and 3 that climb for two bars and come back down for two, each measured
    // from the strong beat before it (across the bar line and round the loop too). Beats 2 and 4 are free.
    { id: 'updown', name: '12 · Up two bars, down two bars: chord tones on 1 and 3', rules: ['ctu', 'any', 'ctu', 'any', 'ctu', 'any', 'ctu', 'any', 'ctd', 'any', 'ctd', 'any', 'ctd', 'any', 'ctd', 'any'] },
    // The chord itself, in order: what the chord drill uses (a sus chord's fourth and a sixth chord's sixth stand in
    // for the third and the seventh).
    { id: 'arp', name: '13 · The chord: 1 3 5 7', rules: ['1', '3', '5', '7'] },
    // The same chord out of its usual order, so it is known by its notes and not by one shape under the hand.
    { id: 'arpd', name: '14 · The chord from the top: 7 5 3 1', rules: ['7', '5', '3', '1'] },
    { id: 'arp3', name: '15 · The chord from the third: 3 5 7 1', rules: ['3', '5', '7', '1'] },
    { id: 'arpx', name: '16 · The chord, a new order every bar', rules: ['1', '3', '5', '7', '7', '5', '3', '1', '3', '7', '1', '5', '5', '1', '7', '3'] },
    // Two drills a shape under the hand cannot answer. Their rules are dealt afresh every time (freshRules): the
    // ones written here are only what the list shows before that. `per`: the notes per bar the drill is played with.
    { id: 'one', per: 1, random: true, name: '17 · One note: a different degree of the chord every bar', rules: ['3', 'any', 'any', 'any', '7', 'any', 'any', 'any', '1', 'any', 'any', 'any', '5', 'any', 'any', 'any'] },
    { id: 'arpr', random: true, name: '18 · The chord, in a random order every bar', rules: ['1', '5', '7', '3', '7', '3', '1', '5', '3', '1', '5', '7', '5', '7', '3', '1'] },
    // The walking ladder: sixteen bars and frames that players and teachers use, in the order Today's list works
    // through them (reports/Walking bass drill patterns.md in the practice-calendar repo). A: land on the next chord
    // by a step, root on beat 1. B: turn the bar round. C: off the root. D: two-bar shapes. E: the frame real lines
    // keep. A trailing 's3' makes the second note of a two-beat chord use box 3 of that bar (box 4 otherwise).
    { id: 'a1', ladder: true, name: 'A1 · Triad, in from above: 1 3 5, half step above the next', rules: ['1', '3', '5', 'above'] },
    { id: 'a2', ladder: true, name: 'A2 · Triad, in from below: 1 3 5, half step below the next', rules: ['1', '3', '5', 'below'] },
    { id: 'a3', ladder: true, name: 'A3 · Walk up: 1 2 3 5', rules: ['1', '2', '3', '5', 's3'] },
    { id: 'a4', ladder: true, name: 'A4 · Walk down: 1 7 6 5', rules: ['1', '7', '6', '5'] },
    { id: 'a5', ladder: true, name: 'A5 · Chromatic walk-up: 1 2, half step up, half step below the next', rules: ['1', '2', 'lhu', 'below'] },
    { id: 'a6', ladder: true, name: 'A6 · Double approach: 1, triad note, scale step from the next, half step from it', rules: ['1', 'triadn', 'ts1', 'tch'] },
    { id: 'b1', ladder: true, name: 'B1 · Arpeggio down: 1 7 5 3', rules: ['1', '7', '5', '3'] },
    { id: 'b2', ladder: true, name: 'B2 · Up, then down: 1 2 3 5, then 1 7 6 5', rules: ['1', '2', '3', '5', '1', '7', '6', '5', 's3', 's4'] },
    { id: 'b3', ladder: true, name: 'B3 · No two bars alike: walk up, walk down, triad from above, chromatic walk-up', rules: ['1', '2', '3', '5', '1', '7', '6', '5', '1', '3', '5', 'above', '1', '2', 'lhu', 'below', 's3', 's4', 's4', 's4'] },
    { id: 'c1', ladder: true, name: 'C1 · Fifth on one: 5, chord tone, chord tone, half step into the next', rules: ['5', 'tonen', 'tonen', 'chrom'] },
    { id: 'c2', ladder: true, name: 'C2 · Third on one: 3, chord tone, chord tone, half step into the next', rules: ['3', 'tonen', 'tonen', 'chrom'] },
    { id: 'c3', ladder: true, name: 'C3 · Seventh into the third: 3 5 1 7', rules: ['3', '5', '1', '7'] },
    { id: 'c4', ladder: true, name: 'C4 · Nearest chord tone, then keep going: up two bars, down two bars', rules: ['nearc', 'lsu', 'ctu', 'lsu', 'nearc', 'lsu', 'ctu', 'lsu', 'nearc', 'lsd', 'ctd', 'lsd', 'nearc', 'lsd', 'ctd', 'lsd'] },
    { id: 'd1', ladder: true, name: 'D1 · Arpeggio, then exit: 1 3 5 7, then 1 2, half step up, half step below the next', rules: ['1', '3', '5', '7', '1', '2', 'lhu', 'below'] },
    { id: 'd2', ladder: true, name: 'D2 · Root to fifth: up the scale from 1, then down from 5 to a step from the next', rules: ['1', 'lsu', 'lsu', 'lsu', '5', 'lsd', 'lsd', 'ts1'] },
    { id: 'e1', ladder: true, name: 'E1 · Bandstand mix: triad note, anything, chord tone, half step into the next', rules: ['triadn', 'any', 'tonen', 'chrom'] },
  ];
  const ORD = { 1: 'root', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th', 6: '6th', 7: '7th' };
  // A drill is four rules (one bar) or eight (two bars: rules 1 to 4 for the first bar of the exercise and every
  // second bar after it, rules 5 to 8 for the bars in between). After the rules comes one more entry per bar,
  // 's2', 's3' or 's4': the box that the last beat of a short chord uses in that bar (see beatsOf). 's4' when absent.
  // A four-bar drill is sixteen rules and four of those entries, the bars taking turns in the same way.
  const barsIn = (r) => (r && r.length >= 16 ? 4 : r && r.length >= 8 ? 2 : 1);
  // Rules that were taken out of the dropdown, and what a drill saved with one of them uses now. (The plain
  // chord-tone and triad checks still exist in the code: the free report uses them.)
  const OLD = { tap: 'tch', tone: 'tonen', triad: 'triadn' };
  const cleanRules = (r) => {
    const n = barsIn(r) * 4, out = Array.from({ length: n }, (_, i) => (r && OLD[r[i]] ? OLD[r[i]] : r && RULES.some((x) => x[0] === r[i]) ? r[i] : 'any')); // 'tap' (any target approach) was removed: it becomes the half-step rule
    for (let k = 0; k < n / 4; k++) out.push(r && /^s[234]$/.test(r[n + k]) ? r[n + k] : 's4');
    return out;
  };
  const codes = (rules) => rules.slice(0, barsIn(rules) * 4); // the rules alone, without the short-chord entries
  const shortBoxes = (rules) => rules.slice(barsIn(rules) * 4).map((x) => +x[1] - 1); // per bar, as a box index
  // The rule a beat uses: its box (b.slot), in the first or the second bar of the drill.
  const ruleOf = (rules, b) => rules[4 * (b.bar % barsIn(rules)) + b.slot];

  // What a set of rules asks for, in words.
  function describe(rules) {
    const all = cleanRules(rules), r = codes(all), sh = shortBoxes(all);
    if (r.every((x) => x === 'any')) return 'Walk however you like. The report describes the line; nothing is marked right or wrong.';
    const DIRSAY = { ctu: 'a chord tone (1, 3, 5 or 7) higher than the note two beats back, by no more than an octave', ctd: 'a chord tone (1, 3, 5 or 7) lower than the note two beats back, by no more than an octave', tru: 'the root, third or fifth, higher than the note two beats back, by no more than an octave', trd: 'the root, third or fifth, lower than the note two beats back, by no more than an octave', lsu: 'the next scale note up from the note before', lsd: 'the next scale note down from the note before', lhu: 'a half step up from the note before', lhd: 'a half step down from the note before' };
    const say = (x, last) => isDir(x) ? DIRSAY[x] : x === 'd10' ? 'the root with the third a tenth above it, plucked together' : x === 'any' ? 'anything' : x === 'tone' ? 'a chord tone (1, 3, 5 or 7)' : x === 'triad' ? 'the root, third or fifth' : x === 'tonen' ? 'a chord tone (1, 3, 5 or 7) that is not the note you just played (another octave of it is fine)' : x === 'triadn' ? 'the root, third or fifth, but not the note you just played (another octave of it is fine)' : x === 'near' ? 'the root, third or fifth nearest to the note before (any octave; measured inside F1 to A4)' : x === 'nearc' ? 'the chord tone (1, 3, 5 or 7) nearest to the note before (any octave; measured inside F1 to A4)' : x === 'betw' ? 'a chord tone (1, 3, 5 or 7) that lies between the last two notes (the nearest chord tone when none lies between)' : x === 'betwt' ? 'the root, third or fifth, lying between the last two notes (the nearest of them when none lies between)'
      : x === 'chrom' ? `a half step above or below the ${last ? 'first note of the next bar' : 'next note'}` : x === 'above' ? `a half step above the ${last ? 'first note of the next bar' : 'next note'}`
        : x === 'below' ? `a half step below the ${last ? 'first note of the next bar' : 'next note'}` : isTarget(x) ? `${WANT[x]} the target` : `the ${ORD[x]} of the chord`;
    const bar = (four) => four.map((x, i) => `Beat ${i + 1}: ${say(x, i === 3)}.`).join(' ');
    const nb = r.length / 4, turn = ' A line that runs out of room (the next note that way would be below F1 or above A4) may turn round.';
    return (nb > 1 ? Array.from({ length: nb }, (_, k) => `Bar ${k + 1}. ${bar(r.slice(4 * k, 4 * k + 4))}`).join(' ') + (nb === 2 ? ' The two bars take turns through the exercise.' : ' The four bars come round again through the exercise.') : bar(r)) + (r.some((x) => isDir(x) && DIR[x][0] !== 'half' && DIR[x][0] !== 'scale') ? turn : '') + (r.some(isTarget) ? ' The target is the first note you play on the next chord (or in the next bar, when the chord carries on); scale steps come from the chord you are on when you play the approach note, in any key that chord fits (Em7 can be in D, C or G major). Any octave counts.' : '') + (sh.every((x) => x === sh[0]) ? ` Two chords in a bar: each chord uses Beat 1 then Beat ${sh[0] + 1}.` : ` Two chords in a bar: each chord uses Beat 1 then ${sh.map((x, k) => `Beat ${x + 1} in bar ${k + 1}`).join(', ')}.`) + ' A chord on every beat: each uses Beat 1.';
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
  // Every scale a chord can sit in, not just the first that comes to mind. A chord symbol does not say which key it
  // belongs to: Em7 is the ii of D major (Dorian, with F♯ and C♯), the iii of C major (Phrygian, with F and C) and
  // the vi of G major (Aeolian, with F♯ and C), so all three count for scale steps. A major chord can be a I or a IV
  // (Lydian, with the raised fourth), and a plain major triad a V as well. Only scales that hold every note of the
  // chord are kept (a m6 chord leaves only Dorian; maj7♯11 only Lydian); if none does, the single scale from
  // scaleOf is used. scaleOf's own scale always comes first.
  function scalesOf(tones) {
    const has = (x) => tones.includes(x), first = scaleOf(tones);
    let more = [];
    if (has(3) && !has(6) && !has(11)) more = [[0, 2, 3, 5, 7, 9, 10], [0, 2, 3, 5, 7, 8, 10], [0, 1, 3, 5, 7, 8, 10]]; // Dorian, Aeolian, Phrygian
    else if (!has(3) && !has(10)) more = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 4, 6, 7, 9, 11]].concat(has(11) ? [] : [[0, 2, 4, 5, 7, 9, 10]]); // Ionian, Lydian (and Mixolydian for a triad)
    const fit = more.filter((sc) => tones.every((t) => sc.includes(t)) && sc.join() !== first.join());
    return [first].concat(fit);
  }
  // The semitones above the root that count as scale degree n (1 to 7) of this chord. The chord's own third, fifth and
  // seventh are used where it has them; the rest come from the chord's scale. Where a chord leaves a degree open
  // (the 7th of a plain triad, the 2nd of a half-diminished chord), both usual choices count.
  function degreeSemis(n, tones) {
    const has = (x) => tones.includes(x), all = scalesOf(tones), any = (x) => all.some((sc) => sc.includes(x));
    const third = tones.find((t) => t === 3 || t === 4), fifth = tones.find((t) => t >= 6 && t <= 8);
    if (n === 1) return [0];
    if (n === 3) return third !== undefined ? [third] : has(5) ? [5] : [3, 4]; // a sus chord has its fourth where the third would be
    if (n === 5) return fifth !== undefined ? [fifth] : [7];
    if (n === 7) return has(9) && !has(10) && !has(11) ? [9] : has(10) ? [10] : has(11) ? [11] : has(3) ? [10, 11] : [11, 10];
    if (n === 2) return any(1) && all[0].includes(1) ? [1, 2] : any(1) ? [2, 1] : [2];
    if (n === 4) return [5];
    return any(9) && any(8) ? (all[0].includes(9) ? [9, 8] : [8, 9]) : any(9) ? [9] : [8]; // 6
  }

  // One entry per written note, in order.
  function beatsOf(pattern, results, short) {
    short = short && short.length ? short : [3];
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
        index: e.index, measure: e.measure, pos: Math.round(e.pos / beat), start: e.start, midi, known,
        // upper: the top note of a double stop, when the take heard one on this beat
        upper: raw !== null && x.playedUpper !== undefined && x.playedUpper !== null ? Math.round(x.playedUpper - centre) + 12 : null, root: known ? e.root : null, tones,
        change, deg, label: deg === null ? null : degreeName(deg, tones), chordTone: deg !== null && (deg === 0 || tones.includes(deg)),
        r35: deg !== null && (deg === 0 || deg === third || deg === fifth || (fifth === undefined && deg === 7)),
        inScale: deg !== null && scalesOf(tones).some((sc) => sc.includes(deg)), cents: raw === null ? null : Math.round((raw - Math.round(raw)) * 100),
      };
    });
    beats.centre = Math.round(centre * 100);
    // Which of the four rules each beat uses. With one chord in the bar, the beats take the boxes in order. With
    // several chords, each chord starts on box 1 and its last beat takes the box chosen for short chords (box 4 unless
    // the drill says 2 or 3; one choice per bar of the drill): a chord lasting two beats uses boxes 1 and 4, one
    // lasting three uses 1, 2 and 4, and a chord on every beat uses box 1 each time.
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
      b.slot = lastOfChord ? short[(b.measure - beats[0].measure) % short.length] : Math.min(b.inChord, 2);
    });
    beats.forEach((b) => { b.bar = b.measure - beats[0].measure; }); // which bar of the exercise, from 0
    // The note the "two beats back" rules measure from: the last one that started at least two beats earlier.
    // With a quarter note on every beat that is two notes back; with half or whole notes it is the note before.
    beats.forEach((b, i) => { b.back = -1; for (let j = i - 1; j >= 0; j--) if (beats[j].start <= b.start - 2 * beat + 1e-6) { b.back = j; break; } });
    // The target of each beat: the next beat that starts a chord or a bar. -1 when the exercise ends first.
    let t = -1;
    for (let i = beats.length - 1; i >= 0; i--) { beats[i].target = t; if (i === 0 || beats[i].change || beats[i].measure !== beats[i - 1].measure) t = i; }
    return beats;
  }

  // The notes round a target note T (written pitch), as seen from beat tb, the beat the approach note is played on:
  // one and two scale steps above and below, and the half step below. The scale is that of the chord sounding on tb
  // (the current chord, not the target's), with its chord tones added.
  function around(tb, T) {
    const out = { u1: [], d1: [], u2: [], d2: [], ca: [T + 1], cb: [T - 1] };
    if (!tb.known) return { ca: out.ca, cb: out.cb };
    const add = (k, v) => { if (!out[k].includes(v)) out[k].push(v); };
    // Each scale the chord can sit in gives its own steps (Em7: a step above B is C♯ in D major, C in C or G major).
    // A scale that does not hold the target itself is left out (when some other one does): counting steps from a
    // note outside the scale only turns half steps into "scale steps".
    const deg = mod(T - tb.root, 12), every = scalesOf(tb.tones), holding = every.filter((sc) => sc.includes(deg) || deg === 0 || tb.tones.includes(deg));
    for (const sc of holding.length ? holding : every) {
      const set = sc.concat([0], tb.tones).map((x) => mod(x, 12));
      const up = (from) => { for (let k = 1; k <= 12; k++) if (set.includes(mod(from + k, 12))) return k; return 12; };
      const dn = (from) => { for (let k = 1; k <= 12; k++) if (set.includes(mod(from - k, 12))) return k; return 12; };
      const u1 = T + up(deg), d1 = T - dn(deg);
      add('u1', u1); add('d1', d1); add('u2', u1 + up(u1 - T + deg)); add('d2', d1 - dn(deg - (T - d1)));
    }
    return out;
  }
  // The look-ahead rules go by note name, not octave: a pitch reader can put a bass note in the wrong octave, and an
  // approach note refused for that would only be frustrating.
  const hasPc = (list, m) => list.some((x) => mod(x - m, 12) === 0);
  const fold = (d) => mod(d + 6, 12) - 6; // an interval brought within the octave: -6 to 5
  const nearOct = (m, ref) => { const v = ref + fold(m - ref); return v < LOWEST ? v + 12 : v; }; // m's note name, in the octave nearest ref
  // The notes a target rule accepts for target T (in T's own octave; any octave of them counts).
  function approaches(rule, tb, T) { const a = around(tb, T), out = []; TARGET[rule].forEach((k) => (a[k] || []).forEach((m) => { if (!out.includes(m)) out.push(m); })); return out; }
  // Where note m sits against target T, in words. `it` names the target ("the target", "this note").
  function relation(m, tb, T, rule, it) {
    m = T + fold(m - T);
    const a = around(tb, T), d = m - T, is = (k) => (a[k] || []).includes(m);
    // A note can be one step in one scale and two in another (C♯ and D above B on Em7): name it by what the rule asked for first.
    const asked = (TARGET[rule] || []).find(is), k = asked || ['u1', 'd1', 'cb', 'ca', 'u2', 'd2'].find(is);
    const NAME = { u1: 'a scale step above ', d1: 'a scale step below ', u2: 'two scale steps above ', d2: 'two scale steps below ', ca: 'a half step above ', cb: 'a half step below ' };
    return (k ? NAME[k] : d === 0 ? 'the same note as ' : `${Math.abs(d)} semitone${Math.abs(d) === 1 ? '' : 's'} ${d > 0 ? 'above' : 'below'} `) + it;
  }

  const arrival = (iv) => iv === -1 ? 'half step from above' : iv === 1 ? 'half step from below' : iv === -2 ? 'whole step from above' : iv === 2 ? 'whole step from below'
    : iv === 5 || iv === -7 ? 'from the fifth' : iv === 0 ? 'the same note' : `a leap of ${Math.abs(iv)} semitones`;

  // The "nearest" rules never ask for a note above this: A4 as it sounds, written A5 on the staff.
  const HIGHEST = 81;
  // Is b a target of its chord (the root, third or fifth; with `all`, the seventh as well), no higher than HIGHEST,
  // and no further from the note before than the closest target in range?
  function nearest(b, prev, all) {
    if (b.midi === null || prev.midi === null) return { ok: false, why: 'not heard' };
    // Octaves as heard are not trusted. The note before is brought inside the range (F1 to A4 as it sounds), and this
    // note is read in the octave closest to it, also inside the range.
    const inRange = (v) => { while (v > HIGHEST) v -= 12; while (v < LOWEST) v += 12; return v; };
    prev = { midi: inRange(prev.midi) };
    b = Object.assign({}, b, { midi: inRange(prev.midi + fold(b.midi - prev.midi)) });
    const third = b.tones.find((t) => t === 3 || t === 4), fifth = b.tones.find((t) => t >= 6 && t <= 8);
    const pcs = (all ? [0].concat(b.tones) : [0, third, fifth]).filter((t) => t !== undefined).map((t) => mod(b.root + t, 12));
    const inSet = all ? b.chordTone : b.r35, what = all ? 'a chord tone' : 'the root, third or fifth';
    let dmin = 99; for (let m = Math.max(LOWEST, prev.midi - 11); m <= Math.min(HIGHEST, prev.midi + 11); m++) if (pcs.includes(mod(m, 12)) && m !== prev.midi) dmin = Math.min(dmin, Math.abs(m - prev.midi));
    const moved = Math.abs(b.midi - prev.midi), ok = inSet && b.midi <= HIGHEST && moved <= Math.max(2, dmin);
    return { ok, why: !inSet ? `${b.label} is not ${what}` : b.midi > HIGHEST ? `${b.label} is above A4, the top of the range for this rule`
      : ok ? `${b.label}, ${moved} semitone${moved === 1 ? '' : 's'} away` : `${b.label} by a leap of ${moved} semitones; a target was ${dmin} away` };
  }

  // "Chord tone between the last two notes": any chord tone (1 3 5 7) lying strictly between the two notes
  // before this one (when there are several, any of them; `want` is the one closest to the last note). The two notes are taken as played (a fifth is a fifth, not a
  // fourth the other way); the answer may be in any octave. When no chord tone lies between them, or there are not yet two notes before this
  // one, it is the nearest chord tone to the last note instead. Returns { ok, why, want }.
  // With `triad` (the rule "triad note between the last two notes") only the root, third and fifth count, in both cases.
  function between(b, prev, prev2, triad) {
    if (b.midi === null || prev.midi === null) return { ok: false, why: 'not heard' };
    const inRange = (v) => { while (v > HIGHEST) v -= 12; while (v < LOWEST) v += 12; return v; };
    const p1 = inRange(prev.midi), p2 = prev2 && prev2.midi !== null && prev2.midi !== undefined ? prev2.midi + (p1 - prev.midi) : null;
    const third = b.tones.find((t) => t === 3 || t === 4), fifth = b.tones.find((t) => t >= 6 && t <= 8), what = triad ? 'triad note' : 'chord tone';
    const pcs = (triad ? [0, third, fifth].filter((t) => t !== undefined) : [0].concat(b.tones)).map((t) => mod(b.root + t, 12)), cands = [];
    if (p2 !== null) for (let m = Math.min(p1, p2) + 1; m < Math.max(p1, p2); m++) if (pcs.includes(mod(m, 12)) && m >= LOWEST && m <= HIGHEST) cands.push(m);
    if (!cands.length) {
      // The fallback never takes the last note again, even when that note is a chord tone of this chord.
      if (mod(b.midi - p1, 12) === 0) return { ok: false, mode: 'nearest', why: `${b.label} again: no ${what} lies between the last two notes, so the nearest one, but not the same note`, want: closest(pcs, p1, p1, HIGHEST) };
      const n = nearest(b, prev, !triad); return { ok: n.ok, mode: 'nearest', why: n.why + (p2 === null ? '' : ` (no ${what} lies between the last two notes, so the nearest one)`), want: closest(pcs, p1, p1, HIGHEST) };
    }
    const want = cands.reduce((x, y) => (Math.abs(y - p1) < Math.abs(x - p1) ? y : x)), ok = cands.some((m) => mod(m - b.midi, 12) === 0); // any chord tone between them will do
    const isTone = pcs.includes(mod(b.midi, 12));
    return { ok, want, mode: 'between', count: cands.length, why: ok ? `${b.label}, a ${what} between the last two notes` : !isTone ? `${b.label} is not ${triad ? 'the root, third or fifth' : 'a chord tone'}` : `${b.label} is not between the last two notes` };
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
  function wanted(rule, b, prev, next, tb, prev2) {
    if (b.midi === null) return null;
    if (isDir(rule)) { const w = directional(rule, b, b.midi, prev ? prev.midi : null, prev2 ? prev2.midi : null).want; return w === undefined ? null : w; }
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
    if (rule === 'betw' || rule === 'betwt') return prev && prev.midi !== null ? between(b, prev, prev2, rule === 'betwt').want : null;
    if (rule === 'near' || rule === 'nearc') return prev && prev.midi !== null ? closest(pcs(rule === 'nearc' ? [0].concat(b.tones) : [0, third, fifth]), prev.midi, prev.midi, HIGHEST) : null;
    if (rule === 'tonen' || rule === 'triadn') { return closest(pcs(rule === 'tonen' ? [0].concat(b.tones) : [0, third, fifth]), b.midi, prev && prev.midi !== null ? prev.midi : undefined); }
    if (rule === 'tone') return closest(pcs([0].concat(b.tones)), b.midi);
    if (rule === 'triad') return closest(pcs([0, third, fifth]), b.midi);
    return closest(pcs(degreeSemis(+rule, b.tones)), b.midi);
  }

  // The eight "up or down the line" rules. midi is the note (written pitch); prevMidi the note before it and
  // prev2Midi the one before that (null when there is none, or it was not heard). Returns { ok, why, want (a note
  // that would do), free (true when there is nothing to measure from, so the beat is not judged) }.
  //  - chord tone / triad above (below): in the chord, and higher (lower) than the note two beats back by 1 to 12
  //    semitones, so the octave counts. When the next such note that way would leave the range (written F2 to A5),
  //    the line may turn round: one the other way is accepted too. With nothing two beats back, any chord tone.
  //  - scale step up (down): the next note up (down) from the note before, in any scale the chord fits.
  //  - half step up (down): exactly one semitone from the note before.
  function directional(rule, b, midi, prevMidi, prev2Midi, name) {
    const [kind, dir, back] = DIR[rule], ref = back === 2 ? prev2Midi : prevMidi, have = ref !== null && ref !== undefined;
    const way = dir > 0 ? 'up' : 'down', side = dir > 0 ? 'above' : 'below', other = dir > 0 ? 'below' : 'above';
    name = name || 'that';
    if (kind === 'half' || kind === 'scale') {
      if (!have || (kind === 'scale' && !b.known)) return { ok: true, free: true, why: have ? 'no chord to take a scale from' : 'nothing before it to move from', want: null };
      let steps = [1];
      if (kind === 'scale') {
        steps = [];
        for (const sc of scalesOf(b.tones)) {
          const set = sc.concat([0], b.tones).map((t) => mod(b.root + t, 12));
          for (let d = 1; d <= 12; d++) if (set.includes(mod(ref + dir * d, 12))) { if (!steps.includes(d)) steps.push(d); break; }
        }
      }
      const d = dir * (midi - ref), ok = steps.includes(d), what = kind === 'half' ? 'a half step' : 'a scale step';
      return { ok, want: ref + dir * steps[0], free: false, why: ok ? `${what} ${way} from the note before` : d === 0 ? `${name} again: the same note as the one before, not ${what} ${way}` : d < 0 ? `${name} is ${other} the note before, not ${what} ${way}` : `${name} is ${d} semitones ${way} from the note before, not ${what}` };
    }
    if (!b.known) return { ok: true, free: true, why: 'no chord to check against', want: null };
    const third = b.tones.find((t) => t === 3 || t === 4), fifth = b.tones.find((t) => t >= 6 && t <= 8);
    const set = (kind === 'tone' ? [0].concat(b.tones) : [0, third, fifth === undefined ? 7 : fifth]).filter((t) => t !== undefined).map((t) => mod(b.root + t, 12));
    const inSet = set.includes(mod(midi, 12)), what = kind === 'tone' ? 'a chord tone' : 'in the triad', notWhat = kind === 'tone' ? 'a chord tone' : 'the root, third or fifth';
    if (!have) return { ok: inSet, free: false, want: inSet ? null : closest(set, midi), why: inSet ? `${name}, ${what} (nothing two beats back to measure from)` : `${name} is not ${notWhat}` };
    const reach = (dd) => { for (let d = 1; d <= 12; d++) { const m = ref + dd * d; if (m < LOWEST || m > HIGHEST) return null; if (set.includes(mod(m, 12))) return m; } return null; };
    const ahead = reach(dir), turn = ahead === null, d = dir * (midi - ref);
    const ok = inSet && ((d >= 1 && d <= 12) || (turn && d <= -1 && d >= -12));
    const why = !inSet ? `${name} is not ${notWhat}`
      : ok ? (d > 0 ? `${name}, ${what}, ${side} the note two beats back` : `${name}, ${what}: no room left ${side}, so the line turns`)
        : d === 0 ? `${name} is the same note as two beats back, not one ${side} it`
          : Math.abs(d) > 12 ? `${name} is more than an octave from the note two beats back`
            : `${name} is ${other} the note two beats back, not ${side} it`;
    return { ok, free: false, why, want: ok ? null : (turn ? reach(-dir) : ahead) };
  }

  // One check per judged beat: [{ b, ok, why, want }]. `want` is a note that would have met the rule, on a miss. Beats whose rule is "any" are not judged, nor is a beat whose rule
  // needs a neighbour it does not have (the last beat of the exercise cannot lead anywhere). `byPosition` ignores
  // chord changes inside the bar and uses the beat's place in the bar (for the report's fixed descriptions).
  function judge(beats, rules, num, byPosition) {
    const out = [];
    beats.forEach((b, i) => {
      const rule = byPosition ? rules[slotOf(b.pos, num)] : ruleOf(rules, b), prev = i > 0 ? beats[i - 1] : null, next = beats[i + 1] || null;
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
        if (!tb || (!b.known && rule !== 'tcb' && rule !== 'tca' && rule !== 'tch')) return;
        const heard = b.midi !== null && tb.midi !== null, ok = heard && hasPc(approaches(rule, b, tb.midi), b.midi);
        const rel = heard ? relation(b.midi, b, tb.midi, rule, 'the target') : '';
        out.push({ b, ok, why: b.midi === null ? 'not heard' : tb.midi === null ? 'the target was not heard' : ok ? rel : `${rel}, not ${WANT[rule]} it`.replace(', it', ' it') });
      } else if (isDir(rule)) {
        if (b.midi === null) { out.push({ b, ok: false, why: 'not heard' }); return; }
        const r = directional(rule, b, b.midi, prev ? prev.midi : null, b.back >= 0 ? beats[b.back].midi : null, b.label);
        if (r.free) return;
        out.push({ b, ok: r.ok, why: r.why });
      } else if (rule === 'betw' || rule === 'betwt') {
        if (!prev || !b.known) return;
        const r = between(b, prev, i > 1 ? beats[i - 2] : null, rule === 'betwt');
        out.push({ b, ok: r.ok, why: r.why });
      } else if (rule === 'near' || rule === 'nearc') {
        if (!prev || !b.known) return;
        out.push(Object.assign({ b }, nearest(b, prev, rule === 'nearc')));
      } else if (rule === 'tonen' || rule === 'triadn') {
        if (!b.known) return;
        const inSet = rule === 'tonen' ? b.chordTone : b.r35, again = b.midi !== null && prev && prev.midi !== null && b.midi === prev.midi; // the same pitch: another octave of it is not a repeat
        out.push({ b, ok: inSet && !again, why: b.midi === null ? 'not heard' : !inSet ? `${b.label} is not ${rule === 'tonen' ? 'a chord tone' : 'the root, third or fifth'}` : again ? `${b.label} again: the same note as the one before` : `${b.label}, ${rule === 'tonen' ? 'a chord tone' : 'in the triad'}, not a repeat` });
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
      if (out.length > n0 && !out[n0].ok) out[n0].want = wanted(rule, b, prev, next, b.target >= 0 ? beats[b.target] : null, isDir(rule) ? (b.back >= 0 ? beats[b.back] : null) : i > 1 ? beats[i - 2] : null);
    });
    return out;
  }

  // Would `midi` (written pitch) meet `rule` on beat b, coming from prevMidi? Leading rules are not judged here:
  // they are about the note that follows.
  const isLead = (r) => r === 'chrom' || r === 'above' || r === 'below';
  function fits(b, midi, rule, prevMidi, prev2Midi) {
    if (isDir(rule)) return directional(rule, b, midi, prevMidi === undefined ? null : prevMidi, prev2Midi === undefined ? null : prev2Midi).ok;
    if (rule === 'any' || isLead(rule) || isTarget(rule) || !b.known) return true;
    if (rule === 'd10') rule = '1'; // as one note, a double-stop beat is its low note: the root
    const deg = mod(midi - b.root, 12), third = b.tones.find((t) => t === 3 || t === 4), fifth = b.tones.find((t) => t >= 6 && t <= 8);
    if (rule === 'tonen' || rule === 'triadn') {
      if (prevMidi !== null && prevMidi !== undefined && midi === prevMidi) return false;
      return rule === 'tonen' ? deg === 0 || b.tones.includes(deg) : deg === 0 || deg === third || deg === fifth || (fifth === undefined && deg === 7);
    }
    if (rule === 'tone') return deg === 0 || b.tones.includes(deg);
    if (rule === 'triad') return deg === 0 || deg === third || deg === fifth || (fifth === undefined && deg === 7);
    if (rule === 'betw' || rule === 'betwt') {
      const tri = rule === 'betwt', chordTone = deg === 0 || b.tones.includes(deg), r35 = deg === 0 || deg === third || deg === fifth || (fifth === undefined && deg === 7);
      return prevMidi === null || prevMidi === undefined ? (tri ? r35 : chordTone) : between(Object.assign({}, b, { midi, chordTone, r35, label: '' }), { midi: prevMidi }, prev2Midi === null || prev2Midi === undefined ? null : { midi: prev2Midi }, tri).ok;
    }
    if (rule === 'near' || rule === 'nearc') {
      const r35 = deg === 0 || deg === third || deg === fifth || (fifth === undefined && deg === 7), chordTone = deg === 0 || b.tones.includes(deg), all = rule === 'nearc';
      return prevMidi === null || prevMidi === undefined ? (all ? chordTone : r35) : nearest(Object.assign({}, b, { midi, r35, chordTone, label: '' }), { midi: prevMidi }, all).ok;
    }
    return degreeSemis(+rule, b.tones).includes(deg);
  }
  const leadsTo = (rule, m) => (rule === 'above' ? [m - 1] : rule === 'below' ? [m + 1] : [m - 1, m + 1]);

  // A double-stop beat: the root, and the chord's third a tenth above it (15 semitones over a minor third, 16 over a
  // major one). midi is the low note and upper the top one (written pitch; null when only one note was heard).
  function doubleStop(b, midi, upper, name) {
    const rootOk = mod(midi - b.root, 12) === 0, tenths = degreeSemis(3, b.tones).map((t) => 12 + t);
    const kind = tenths.length > 1 ? 'a tenth' : tenths[0] === 15 ? 'a minor tenth' : 'a major tenth';
    if (upper === null || upper === undefined) return { ok: false, why: `only one note was heard${rootOk ? ' (the root)' : ''}: pluck the root and the third ${kind} above it together` };
    const gap = upper - midi, GAP = { 12: 'an octave', 13: 'a ♭9', 14: 'a ninth', 15: 'a minor tenth', 16: 'a major tenth', 17: 'an eleventh', 18: 'a ♯11', 19: 'a twelfth' };
    if (!rootOk) return { ok: false, why: `the low note is ${name || 'that'}, not the root` };
    if (!tenths.includes(gap)) return { ok: false, why: `the top note is ${GAP[gap] || gap + ' semitones'} above the root; the third is ${kind} above` };
    return { ok: true, why: `the root with the third ${kind} above` };
  }

  // Step mode: one note at a time, with no tempo. `played` holds the notes accepted so far (written pitch, one per
  // beat) and `midi` is the note just played for the next beat. Returns null when the exercise is already full, or
  // { ok, why, index (of the event), beat, label, judged, last }.
  // A leading rule ("a half step above or below the next note") cannot be checked until the next note exists, so
  // it is split in two: the leading note is accepted if it sits a half step from some note that fits the next
  // beat, and the next beat then has to be the note it leads to as well as fitting its own rule.
  // A target rule is split the same way, over more beats: an approach note is accepted if some note that fits the
  // target beat is approached correctly by it and by every approach note already played for that target, and the
  // target beat then has to be such a note.
  // upper: for a double stop, the top note (written pitch); the beat's own note, midi, is then the low one.
  function stepCheck(pattern, played, midi, rules, upper) {
    rules = cleanRules(rules);
    const evs = pattern.events.filter((e) => !e.rest && !e.tie), i = played.length;
    if (i >= evs.length) return null;
    const beats = beatsOf(pattern, played.concat([midi]).map((m, k) => ({ index: evs[k].index, playedMidi: m - 12 })), shortBoxes(rules));
    const b = beats[i], prev = i ? beats[i - 1] : null, next = beats[i + 1] || null;
    b.midi = midi; if (prev) prev.midi = played[i - 1]; // exactly as given: no tuning centre is worked out for one note
    const rule = ruleOf(rules, b), lead = prev ? ruleOf(rules, prev) : null;
    const out = { index: b.index, beat: i, label: b.label, last: i === evs.length - 1, judged: rule !== 'any' || isLead(lead), ok: false, why: '' };
    const name = b.label || 'that';
    if (isLead(lead) && !hasPc(leadsTo(lead, prev.midi), midi)) {
      const d = fold(midi - prev.midi);
      out.why = d === 0 ? 'the same note as the one before, which has to lead here by a half step' : Math.abs(d) === 1 ? `the note before leads here from ${lead === 'above' ? 'above' : 'below'}, not from ${d > 0 ? 'below' : 'above'}` : `${Math.abs(d)} semitones from the note before, which has to lead here by a half step`;
      return out;
    }
    const all = played.concat([midi]);
    const aimed = (j, upto) => { const l = []; for (let k = 0; k < upto; k++) if (beats[k].target === j && isTarget(ruleOf(rules, beats[k]))) l.push(k); return l; };
    const misses = (j, T, upto) => aimed(j, upto).find((k) => (beats[k].known || /^tc[abh]$/.test(ruleOf(rules, beats[k]))) && !hasPc(approaches(ruleOf(rules, beats[k]), beats[k], T), all[k]));
    const mine = aimed(i, i); // approach notes already played that aim at this beat
    if (mine.length) {
      out.judged = true;
      const k = misses(i, midi, i);
      if (k !== undefined) { out.why = `the approach note ${i - k === 1 ? 'before' : `${i - k} beats back`} is ${relation(all[k], beats[k], midi, ruleOf(rules, beats[k]), 'this note')}, not ${WANT[ruleOf(rules, beats[k])]} it`.replace(', it', ' it'); return out; }
    }
    if (isTarget(rule)) {
      const j = b.target;
      if (j < 0) { out.ok = true; out.judged = mine.length > 0; out.why = 'the exercise ends before another chord, so there is nothing to aim at'; return out; }
      const tb = beats[j], tr = ruleOf(rules, tb);
      let found = false;
      for (let T = Math.max(LOWEST, midi - 6); T <= midi + 6 && !found; T++) found = fits(tb, T, tr, j === i + 1 ? midi : null, isDir(tr) ? (tb.back >= 0 && tb.back <= i ? all[tb.back] : null) : j === i + 1 ? (prev ? prev.midi : null) : j === i + 2 ? midi : null) && misses(j, T, i + 1) === undefined;
      if (!found) {
        out.why = aimed(j, i).length ? `${name} and the approach before it do not share a target that fits the next chord` : `${name} is not ${WANT[rule]} any note that fits the first beat of the next chord`.replace(', any', ' any');
        return out;
      }
      out.ok = true; out.why = 'now aim for the target';
      return out;
    }
    if (isLead(rule)) {
      if (next && !leadsTo(rule, midi).some((t) => [t - 12, t, t + 12].some((u) => u >= LOWEST && fits(next, u, ruleOf(rules, next), midi, isDir(ruleOf(rules, next)) ? (next.back >= 0 ? all[next.back] : null) : prev ? prev.midi : null)))) {
        out.why = `${name} is not a half step ${rule === 'above' ? 'above' : rule === 'below' ? 'below' : 'from'} any note that fits the next beat`;
        return out;
      }
      out.ok = true; out.why = next ? 'now land a half step away' : 'the last note';
      return out;
    }
    if (isDir(rule)) { const r = directional(rule, b, midi, prev ? prev.midi : null, b.back >= 0 ? played[b.back] : null, name); out.ok = r.ok; out.why = r.why; if (r.free && !isLead(lead) && !mine.length) out.judged = false; return out; }
    if (rule === 'd10' && b.known) {
      const r = doubleStop(b, midi, upper, name);
      out.double = true; out.ok = r.ok; out.why = r.why;
      if (upper !== null && upper !== undefined) out.upper = upper;
      return out;
    }
    if ((rule === 'near' || rule === 'nearc') && prev) { const n = nearest(b, prev, rule === 'nearc'); out.ok = n.ok; out.why = n.why; return out; }
    if ((rule === 'betw' || rule === 'betwt') && prev && b.known) { const n = between(b, prev, i > 1 ? { midi: played[i - 2] } : null, rule === 'betwt'); out.ok = n.ok; out.why = n.why; return out; }
    out.ok = fits(b, midi, rule, prev ? prev.midi : null);
    out.why = rule === 'any' || !b.known ? (isLead(lead) ? 'a half step from the note before' : mine.length ? 'the note the approach was aiming at' : 'any note goes here')
      : rule === 'tonen' || rule === 'triadn' ? (out.ok ? `${name}, ${rule === 'tonen' ? 'a chord tone' : 'in the triad'}, not a repeat` : prev && midi === prev.midi ? `${name} again: the same note as the one before` : `${name} is not ${rule === 'tonen' ? 'a chord tone' : 'the root, third or fifth'}`)
      : rule === 'tone' ? (out.ok ? `${name}, a chord tone` : `${name} is not a chord tone`)
        : rule === 'triad' ? (out.ok ? `${name}, in the triad` : `${name} is not the root, third or fifth`)
        : rule === 'betw' ? (out.ok ? `${name}, a chord tone` : `${name} is not a chord tone`)
        : rule === 'betwt' ? (out.ok ? `${name}, in the triad` : `${name} is not the root, third or fifth`)
        : rule === 'near' || rule === 'nearc' ? (out.ok ? `${name}, a target` : midi > HIGHEST ? `${name} is above A4, the top of the range for this rule` : `${name} is not ${rule === 'nearc' ? 'a chord tone' : 'the root, third or fifth'}`)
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
    // Every rule that looks at a double-stop beat from another beat treats it as its low note, the root, so the
    // rules are judged with '1' in its place. The beat itself is then judged on both notes: where the take's notes
    // carry `two` (the pair RP.analysis.tenthOver heard at that attack), a double-stop beat takes its low and top
    // note from it. Other beats ignore `two`, so a single note is never drawn as two.
    const asked = cleanRules(opts.rules || (builtin && builtin.rules)), rules = asked.map((r) => (r === 'd10' ? '1' : r));
    const dbl = new Set();
    if (asked.includes('d10')) {
      beatsOf(pattern, [], shortBoxes(asked)).forEach((b) => { if (ruleOf(asked, b) === 'd10') dbl.add(b.index); });
      results = results.map((x) => (dbl.has(x.index) && x.two && x.playedMidi !== null && x.playedMidi !== undefined ? Object.assign({}, x, { playedMidi: x.two.low, playedUpper: x.two.high }) : x));
    }
    const name = opts.name || (builtin && builtin.name) || 'Drill';
    const beats = beatsOf(pattern, results, shortBoxes(rules)), num = pattern.meter.num, marks = {}, bars = barsOf(beats, num);

    let drill = null;
    if (special === 'fresh') {
      const full = bars.filter((b) => b.full);
      full.forEach((bar) => { const ok = !bar.arp && !bar.repeat, why = bar.arp ? 'only the arpeggio from the root' : bar.repeat ? 'the same as the bar before' : 'fresh'; bar.beats.forEach((b) => { marks[b.index] = { ok, why }; }); });
      drill = { id: 'fresh', name, ok: full.filter((b) => !b.arp && !b.repeat).length, total: full.length, unit: 'bars', perBar: true };
    } else if (codes(rules).some((r) => r !== 'any')) {
      const list = judge(beats, rules, num);
      list.forEach((c) => { if (!dbl.has(c.b.index) || c.b.midi === null || !c.b.known) return; const r = doubleStop(c.b, c.b.midi, c.b.upper, c.b.label); c.ok = r.ok; c.why = r.why; if (r.ok) c.want = undefined; });
      list.forEach((c) => { marks[c.b.index] = { ok: c.ok, why: c.why, want: c.ok || c.want === undefined ? null : c.want, rule: ruleOf(asked, c.b) }; }); // rule: what the box asked for (see RP.chords)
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
    const beats = beatsOf(pattern, [], shortBoxes(rules));
    for (let j = Math.max(0, i); j < beats.length; j++) {
      const b = beats[j];
      if (!(j === 0 || b.change || b.measure !== beats[j - 1].measure)) continue;
      const rule = ruleOf(rules, b);
      const deg = rule === 'd10' ? '1' : rule;
      return /^[1-7]$/.test(deg) && b.known ? { index: b.index, mark: markOf(rule), rule, name: rule === 'd10' ? '1+10' : ORD[deg], pcs: degreeSemis(+deg, b.tones).map((t) => mod(b.root + t, 12)) } : null;
    }
    return null;
  }

  // How to write a note over a chord: by its degree, counted in letters from the chord's root as the chord symbol
  // spells it. Over E♭7 the root is E♭ (not D♯), the third G, the seventh D♭; over B7 the third is D♯. A note
  // outside the chord takes the letter of its scale degree (♭9 over C7 is D♭, ♯11 over a major chord is F♯).
  // Returns { letter, acc ('', 'b' or '#'), oct, name }. Without a chord, or when this would need a double sharp
  // or double flat, the plain table is used: flats, or sharps for a chord whose root is sharp or G D A E B.
  const LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'], NATURAL = [0, 2, 4, 5, 7, 9, 11];
  const T_FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'], T_SHARP = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  function spell(midi, chord, other) {
    const pc = mod(Math.round(midi), 12);
    const make = (letter, acc) => {
      const shift = acc === '#' ? 1 : acc === 'b' ? -1 : 0;
      return { letter, acc, oct: Math.floor((Math.round(midi) - shift) / 12) - 1, name: letter.toUpperCase() + (acc === '#' ? '♯' : acc === 'b' ? '♭' : '') };
    };
    const m = chord && typeof chord.label === 'string' ? /^([A-G])([♭b♯#]?)/.exec(chord.label) : null;
    const rl = m ? LETTERS.indexOf(m[1].toLowerCase()) : -1, ra = m ? (/[♭b]/.test(m[2]) ? -1 : m[2] ? 1 : 0) : 0;
    const table = (sharp) => { const t = (sharp ? T_SHARP : T_FLAT)[pc]; return make(t[0], t.slice(1)); };
    const sharpish = m ? (ra > 0 || (ra === 0 && 'gdaeb'.includes(m[1].toLowerCase()))) : false;
    if (other) return table(!sharpish);   // the other way round, for two notes that would share a line
    const known = m && chord.root !== null && chord.root !== undefined && mod(NATURAL[rl] + ra, 12) === mod(chord.root, 12);
    if (!known) return table(sharpish);
    const T = chord.tones || [], has = (x) => T.includes(x), d = mod(pc - chord.root, 12);
    const num = [1, 2, 2, has(4) ? 2 : 3, 3, 4, has(7) ? 4 : 5, 5, has(4) && !has(7) ? 5 : 6, has(3) && has(6) && !has(10) && !has(11) ? 7 : 6, 7, 7][d];
    const li = (rl + num - 1) % 7, acc = mod(pc - NATURAL[li] + 6, 12) - 6;
    return Math.abs(acc) > 1 ? table(sharpish) : make(LETTERS[li], acc === 1 ? '#' : acc === -1 ? 'b' : '');
  }

  // For the answer-speed log: what beat i of the exercise asks for and which chord the answer belongs to.
  // Returns { rule, place, at } or null (rule "any", or an approach with nothing after it). place is 'on' (first
  // beat of a chord), 'in' (a later beat of it) or 'into' (the rule looks ahead: at is then the note being
  // approached, so the answer is filed under the chord it leads to). at is an event index.
  function answerInfo(pattern, i, rules) {
    rules = cleanRules(rules);
    const beats = beatsOf(pattern, [], shortBoxes(rules)), b = beats[i];
    if (!b) return null;
    const rule = ruleOf(rules, b);
    if (!rule || rule === 'any') return null;
    if (isTarget(rule) || isLead(rule)) {
      const aim = beats[isTarget(rule) ? b.target : i + 1];
      return aim ? { rule, place: 'into', at: aim.index } : null;
    }
    return { rule, place: i === 0 || b.change ? 'on' : 'in', at: b.index };
  }

  // Step mode: what each beat of the current bar (the bar beat i is in) has to be: the degree number where the
  // rule names one degree of the chord, the rule's mark from HINT otherwise, and ? where the box is (any).
  // Returns [{ index (of the event), text: '1' | '3' | '🔼' | ... }].
  // The one mark for a rule, used by the drill builder, the rule list and the score alike, so a box and the beat
  // it governs always show the same thing. (The black emoji square cannot be seen on a dark page, hence ■.)
  const markOf = (r) => (/^[1-7]$/.test(r) ? r : r === 'any' ? '?' : (HINT[r] || '').replace('◾', '■'));
  function barHints(pattern, i, rules) {
    rules = cleanRules(rules);
    const beats = beatsOf(pattern, [], shortBoxes(rules)), cur = beats[Math.max(0, i)];
    if (!cur) return [];
    const mark = markOf;
    return beats.filter((b) => b.measure === cur.measure && b.known && mark(ruleOf(rules, b))).map((b) => ({ index: b.index, text: mark(ruleOf(rules, b)), rule: ruleOf(rules, b) })); // rule: for the icon (RP.icons)
  }

  // Step mode: when the beat that is waiting has the "between" rule, the note it wants, worked out from the notes
  // played so far (written pitch). mode says which case applies: 'between' (a chord tone lies between the last two
  // notes) or 'nearest' (none does, so the nearest chord tone to the last note). count is how many chord tones lie
  // between (with more than one, any of them is accepted).
  // null for any other rule.
  function stepWant(pattern, played, rules) {
    rules = cleanRules(rules);
    const evs = pattern.events.filter((e) => !e.rest && !e.tie), i = played.length;
    if (i < 1 || i >= evs.length) return null;
    const b = beatsOf(pattern, [], shortBoxes(rules))[i];
    const tri = b && ruleOf(rules, b) === 'betwt';
    if (!b || !b.known || (ruleOf(rules, b) !== 'betw' && !tri)) return null;
    const r = between(Object.assign({}, b, { midi: played[i - 1], chordTone: true, r35: true, label: '' }), { midi: played[i - 1] }, i > 1 ? { midi: played[i - 2] } : null, tri);
    if (r.want === null || r.want === undefined) return null;
    // For the fallback: which side of the last note the nearest chord tone is on. The nearest rule takes a chord
    // tone as far away as the closest one (or a whole step, if that is further), so both sides can count.
    let side = null;
    if (r.mode === 'nearest') {
      let p1 = played[i - 1]; while (p1 > HIGHEST) p1 -= 12; while (p1 < LOWEST) p1 += 12;
      const pcs = (tri ? [0, b.tones.find((t) => t === 3 || t === 4), b.tones.find((t) => t >= 6 && t <= 8)].filter((t) => t !== undefined) : [0].concat(b.tones)).map((t) => mod(b.root + t, 12)), reach = (dir) => { for (let d = 1; d <= 11; d++) { const m = p1 + dir * d; if (m < LOWEST || m > HIGHEST) return 99; if (pcs.includes(mod(m, 12))) return d; } return 99; };
      const up = reach(1), down = reach(-1), lim = Math.max(2, Math.min(up, down));
      side = up <= lim && down <= lim ? 'either' : up <= lim ? 'above' : 'below';
    }
    return { index: b.index, midi: r.want, mode: r.mode, count: r.count || 0, last: evs[i - 1].index, side, triad: tri };
  }

  // Step mode: does the beat that is waiting (after i accepted notes) ask for a double stop?
  function wantsDouble(pattern, i, rules) {
    rules = cleanRules(rules);
    const b = beatsOf(pattern, [], shortBoxes(rules))[i];
    return !!b && b.known && ruleOf(rules, b) === 'd10';
  }

  // New rules for a drill marked `random`, four bars of them; null for any other drill.
  // 'one': one note a bar (box 1), the four degrees in a shuffled order. 'arpr': 1 3 5 7 in a different order in
  // every bar, never 1 3 5 7 itself and never the same order twice running.
  function freshRules(id, rnd) {
    rnd = rnd || Math.random;
    const D = ['1', '3', '5', '7'], sh = () => { const a = D.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    if (id === 'one') return [].concat(...sh().map((d) => [d, 'any', 'any', 'any']));
    if (id === 'arpr') { const out = []; let prev = D.join(); for (let guard = 0; out.length < 16 && guard < 500; guard++) { const p = sh(); if (p.join() === prev || p.join() === D.join()) continue; prev = p.join(); out.push(...p); } return out.length === 16 ? out : null; }
    return null;
  }
  RP.walking = { freshRules, markOf, isDir, flipRules, wantsDouble, HINT, scalesOf, spell, answerInfo, barHints, stepWant, DRILLS, RULES, analyse, describe, cleanRules, barsIn, codes, shortBoxes, degreeName, degreeSemis, stepCheck, isTarget, isLead, upcomingTarget };
})(typeof window !== 'undefined' ? (window.RP = window.RP || {}) : (globalThis.RP = globalThis.RP || {}));
