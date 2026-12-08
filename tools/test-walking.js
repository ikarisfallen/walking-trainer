// Checks the walking drills on lines whose verdicts are known. Run: node tools/test-walking.js
require('../js/walking.js');
const W = globalThis.RP.walking;
// Dm7 | G7 | Cmaj7 | Cmaj7, as the song data stores chords: root pitch class and the intervals above it.
const CH = [{ label: 'Dm7', root: 2, tones: [3, 7, 10] }, { label: 'G7', root: 7, tones: [4, 7, 10] }, { label: 'C△7', root: 0, tones: [4, 7, 11] }, { label: 'C△7', root: 0, tones: [4, 7, 11] }];
function pattern(num) {
  num = num || 4; const units = num * 4, meter = { num, den: 4, units, beat: 4 }, events = [];
  CH.forEach((c, m) => { for (let b = 0; b < num; b++) events.push({ index: events.length, measure: m, pos: b * 4, units: 4, start: m * units + b * 4, root: c.root, tones: c.tones }); });
  return { meter, events, chords: CH.map((c, m) => ({ start: m * units, label: c.label, root: c.root, tones: c.tones })) };
}
const N = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const midi = (s) => { const m = s.match(/^([A-G]b?)(\d)$/); return 12 * (+m[2] + 1) + N[m[1]]; }; // written pitch
const take = (line) => line.split(/\s+/).map((s, i) => ({ index: i, playedMidi: s === '-' ? null : midi(s) - 12 })); // the bass sounds an octave lower
let bad = 0;
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', name, JSON.stringify(got), 'want', JSON.stringify(want)); } else console.log('ok  ', name, JSON.stringify(got)); };
function expect(name, line, opts, want, num) {
  const r = W.analyse(pattern(num), take(line), opts), got = r.drill ? `${r.drill.ok}/${r.drill.total}` : 'free';
  if (got !== want) { bad++; console.log('FAIL', name, 'got', got, 'want', want, JSON.stringify(r.marks)); } else console.log('ok  ', name, got);
  return r;
}
const habit = 'D3 F3 A3 C4  G3 B3 D4 F4  C3 E3 G3 B3  C3 E3 G3 B3';        // 1 3 5 7 from every root, last bar repeated
const linear = 'D3 E3 F3 Gb3  G3 A3 B3 Db4  C4 B3 A3 Ab3  G3 E3 D3 Db3';    // steps, a half step into every bar
const shaped = 'D3 E3 F3 Gb3  G3 A3 B3 Db4  C4 D4 E4 B3  C4 D4 E4 A3';      // chord tones on 1 and 3, a half step into each bar
const woven = 'D3 E3 F3 Gb3  G3 Bb3 B3 Db4  C4 Eb4 E4 B3  C4 Gb3 G3 A3';    // the same with outside notes on beat 2
const thirds = 'F3 G3 A3 Bb3  B3 A3 G3 F3  E3 G3 C4 F3  E3 G3 C4 B3';        // every bar starts on the third

console.log('-- built-in drills');
// Beat 4 is judged in bars 1 to 3; the last beat of the exercise has nothing to lead into.
expect('1 half step into the next bar / habit', habit, { drill: 'approach' }, '1/3'); // B up to the C below it: a half step by note name, which is all that is checked
expect('1 half step into the next bar / linear', linear, { drill: 'approach' }, '3/3');
expect('2 chord tones on 1 and 3 / habit', habit, { drill: 'tones' }, '8/8');
expect('2 chord tones on 1 and 3 / linear', linear, { drill: 'tones' }, '6/8');  // A over Cmaj7 (the 13th) and D over Cmaj7 (the 9th) are not chord tones
expect('3 chromatic on 2 and 4 / habit', habit, { drill: 'chrom' }, '1/7');
expect('3 chromatic on 2 and 4 / linear', linear, { drill: 'chrom' }, '4/7');
expect('4 nearest target / habit', habit, { drill: 'nearest' }, '1/3');           // bars 2 to 4; B into C counts as a half step, whatever the octave
expect('4 nearest target / linear', linear, { drill: 'nearest' }, '3/3');
expect('5 no arpeggio bars or repeats / habit', habit, { drill: 'fresh' }, '0/4');
expect('5 no arpeggio bars or repeats / linear', linear, { drill: 'fresh' }, '4/4');
// 11 checks in four bars: 8 strong beats and 3 last beats. Beat 2 is never judged.
expect('6 / shaped', shaped, { drill: 'both' }, '11/11');
expect('6 / anything on beat 2', woven, { drill: 'both' }, '11/11');
expect('6 / beat 2 not even heard', 'D3 - F3 Gb3  G3 - B3 Db4  C4 - E4 B3  C4 - E4 A3', { drill: 'both' }, '11/11');
expect('6 / habit', habit, { drill: 'both' }, '9/11');
expect('6 / linear', linear, { drill: 'both' }, '9/11');
expect('7 third on beat 1 / thirds', thirds, { drill: 'third' }, '11/11');
expect('7 third on beat 1 / habit', habit, { drill: 'third' }, '5/11');           // roots on beat 1; the four beat 3s count, and B into C (any octave)
expect('7 third on beat 1 / shaped', shaped, { drill: 'third' }, '7/11');         // right shape, but every bar starts on the root
expect('free chorus', habit, { drill: 'free' }, 'free');
expect('a missed note counts against', 'D3 E3 F3 -  G3 A3 B3 Db4  C4 B3 A3 Ab3  G3 E3 D3 Db3', { drill: 'approach' }, '2/3');

console.log('-- drills built from the four boxes');
expect('1 3 5 7 / habit', habit, { rules: ['1', '3', '5', '7'] }, '16/16');
expect('1 3 5 7 / linear', linear, { rules: ['1', '3', '5', '7'] }, '4/16');     // the roots D, G and C on beat 1 of bars 1 to 3, and E (the 3rd) on beat 2 of bar 4
expect('5 on beat 1 / habit', habit, { rules: ['5', 'any', 'any', 'any'] }, '0/4');
expect('2 on beat 2 / linear', linear, { rules: ['any', '2', 'any', 'any'] }, '2/4');   // E over Dm7 and A over G7; B and E over Cmaj7 are the 7th and 3rd
expect('chromatic from above / linear', linear, { rules: ['any', 'any', 'any', 'above'] }, '2/3');  // Gb to G rises; Db to C and Ab to G fall
expect('chromatic from below / linear', linear, { rules: ['any', 'any', 'any', 'below'] }, '1/3');
expect('all (any) is the free chorus', linear, { rules: ['any', 'any', 'any', 'any'] }, 'free');
expect('unknown rule codes count as (any)', linear, { rules: ['tone', 'nonsense', undefined] }, '4/4');
expect('a named custom drill', thirds, { rules: ['3', 'any', 'tone', 'chrom'], name: 'My thirds' }, '11/11');
check('custom drill keeps its name', W.analyse(pattern(), take(thirds), { rules: ['3', 'any', 'tone', 'chrom'], name: 'My thirds' }).drill.name, 'My thirds');
// 3/4: beat 1 uses the first box, beat 2 the second, and beat 3 (the last) the fourth, the one that leads into the next bar.
expect('3/4 uses boxes 1, 2 and 4', 'D3 E3 Gb3  G3 A3 Db4  C4 D4 B3  C4 D4 E4', { rules: ['1', 'any', '5', 'chrom'] }, '7/7', 3);

console.log('-- several chords in one bar');
// bars: each a list of [beat, chord]. The count of rules starts again at every new chord.
const DM = { label: 'Dm7', root: 2, tones: [3, 7, 10] }, G7 = { label: 'G7', root: 7, tones: [4, 7, 10] }, CM = { label: 'C△7', root: 0, tones: [4, 7, 11] }, A7 = { label: 'A7', root: 9, tones: [4, 7, 10] }, BB = { label: 'B♭7', root: 10, tones: [4, 7, 10] };
function barsPattern(bars) {
  const meter = { num: 4, den: 4, units: 16, beat: 4 }, events = [], chords = []; let cur = null;
  bars.forEach((bar, m) => { bar.forEach(([beat, c]) => chords.push({ start: m * 16 + beat * 4, label: c.label, root: c.root, tones: c.tones })); for (let b = 0; b < 4; b++) { const hit = bar.filter(([beat]) => beat <= b); if (hit.length) cur = hit[hit.length - 1][1]; events.push({ index: events.length, measure: m, pos: b * 4, units: 4, start: m * 16 + b * 4, root: cur.root, tones: cur.tones }); } });
  return { meter, events, chords };
}
const score = (pat, line, rules) => { const r = W.analyse(pat, take(line), { rules }); return r.drill ? `${r.drill.ok}/${r.drill.total}` : 'free'; };
const twoPerBar = barsPattern([[[0, BB], [2, A7]], [[0, DM], [2, G7]], [[0, DM], [2, G7]]]);
// David's example: "3 then 1" on each chord (boxes 1 and 4). Bar 1 has the root first (wrong on both beats of B♭7), the rest is right.
check('two chords: boxes 1 and 4 for each chord', score(twoPerBar, 'Bb2 D3 Db3 A2  F3 D3 B2 G2  F2 D3 B3 G3', ['3', '5', '7', '1']), '10/12');
check('two chords: boxes 2 and 3 are not used', score(twoPerBar, 'D3 Bb2 Db3 A2  F3 D3 B2 G2  F2 D3 B3 G3', ['3', 'any', 'any', '1']), '12/12');
check('two chords: which box each beat used', W.analyse(twoPerBar, take('D3 Bb2 Db3 A2  F3 D3 B2 G2  F2 D3 B3 G3'), { rules: ['3', '1', '5', '7'] }).beats.slice(0, 4).map((b) => b.slot), [0, 3, 0, 3]);
const fourPerBar = barsPattern([[[0, DM], [1, G7], [2, CM], [3, A7]], [[0, DM]]]);
check('a chord on every beat: box 1 for all four', score(fourPerBar, 'F3 B2 E3 Db3  D3 F3 A3 C4', ['3', '1', '5', '7']), '6/8'); // all four thirds in bar 1; bar 2 is one chord, where D F A C misses boxes 1 and 2 (3rd, root) and meets 3 and 4
check('a chord on every beat: slots', W.analyse(fourPerBar, take('F3 B2 E3 Db3  D3 F3 A3 C4'), { rules: ['3', '1', '5', '7'] }).beats.map((b) => b.slot), [0, 0, 0, 0, 0, 1, 2, 3]);
const mixed = barsPattern([[[0, DM], [3, G7]], [[0, CM]]]);
check('a chord for three beats then one: 1 2 4 then 1', W.analyse(mixed, take('D3 E3 F3 G3  C3 D3 E3 G3'), { rules: ['1', 'any', 'any', 'any'] }).beats.map((b) => b.slot), [0, 1, 3, 0, 0, 1, 2, 3]);
check('the same chord written twice in a bar is one chord', W.analyse(barsPattern([[[0, DM], [2, DM]]]), take('D3 E3 F3 G3'), { rules: ['1', 'any', 'any', 'any'] }).beats.map((b) => b.slot), [0, 1, 2, 3]);

console.log('-- what each degree means on a chord');
check('3 of a dominant chord', W.degreeSemis(3, [4, 7, 10]), [4]);
check('3 of a minor chord', W.degreeSemis(3, [3, 7, 10]), [3]);
check('5 of a half-diminished chord', W.degreeSemis(5, [3, 6, 10]), [6]);
check('7 of a diminished chord', W.degreeSemis(7, [3, 6, 9]), [9]);
check('7 of a sixth chord: the sixth, its fourth note', W.degreeSemis(7, [4, 7, 9]), [9]);
check('3 of a sus chord: the fourth', W.degreeSemis(3, [5, 7, 10]), [5]);
check('6 of a minor seventh: natural (Dorian) or flat (Aeolian, Phrygian)', W.degreeSemis(6, [3, 7, 10]), [9, 8]);
check('2 of a half-diminished chord: either', W.degreeSemis(2, [3, 6, 10]), [1, 2]);
check('4 of a major chord', W.degreeSemis(4, [4, 7, 11]), [5]);
check('rules in words', W.describe(['3', 'any', 'tone', 'chrom']), 'Beat 1: the 3rd of the chord. Beat 2: anything. Beat 3: a chord tone (1, 3, 5 or 7) that is not the note you just played (another octave of it is fine). Beat 4: a half step above or below the first note of the next bar. Two chords in a bar: each chord uses Beat 1 then Beat 4. A chord on every beat: each uses Beat 1.');

console.log('-- the free report');
console.log('-- the note that would have fitted');
const wants = (pat, line, rules) => { const r = W.analyse(pat, take(line), { rules }); return Object.keys(r.marks).map((i) => r.marks[i].want); };
const one = barsPattern([[[0, DM]], [[0, G7]]]);
check('third on beat 1: E over Dm7 wants F, the third beside it', wants(one, 'E3 F3 A3 C4  B3 A3 G3 F3', ['3', 'any', 'any', 'any']), [midi('F3'), null]);
check('chord tone: Eb over Dm7 wants the D below (the lower of two equally close)', wants(one, 'Eb3 F3 A3 C4  B3 A3 G3 F3', ['tone', 'any', 'any', 'any'])[0], midi('D3'));
check('half step into the next bar: A before B wants Bb, the nearer side', wants(one, 'D3 F3 A3 A3  B3 A3 G3 F3', ['any', 'any', 'any', 'chrom'])[0], midi('Bb3'));
check('from above only: Bb before B wants C', wants(one, 'D3 F3 A3 Bb3  B3 A3 G3 F3', ['any', 'any', 'any', 'above'])[0], midi('C4'));
check('nearest target: after C4, a leap to G3 wants B3', wants(one, 'D3 F3 A3 C4  G3 A3 B3 D4', ['near', 'any', 'any', 'any']), [midi('B3')]);
check('nothing is offered below the lowest string', wants(one, 'Gb2 F3 A3 C4  B3 A3 G3 F3', ['1', 'any', 'any', 'any'])[0], midi('D3'));
check('a beat that was not heard gets no suggestion', wants(one, '- F3 A3 C4  B3 A3 G3 F3', ['3', 'any', 'any', 'any'])[0], null);

console.log('-- nearest triad and nearest chord tone, never above A4 as it sounds (written A5)');
const NT = ['near', 'any', 'any', 'any'], NC = ['nearc', 'any', 'any', 'any'];
check('nearest triad: after A, the seventh of G7 is refused', score(one, 'D3 F3 A3 A3  F3 A3 G3 F3', NT), '0/1');
check('nearest chord tone: after E, F is the seventh of G7, a half step away', score(one, 'D3 F3 A3 E3  F3 A3 G3 F3', NC), '1/1');
check('nearest chord tone: a leap to the root is refused when the third was beside it', score(one, 'D3 F3 A3 C4  G3 A3 G3 F3', NC), '0/1');
check('nearest chord tone: after C4 the suggestion is B, a half step down', wants(one, 'D3 F3 A3 C4  G3 A3 G3 F3', NC), [midi('B3')]);
check('top of the range: after A5 written (A4 sounding), G5 is accepted', score(one, 'D3 F3 A3 A5  G5 A3 G3 F3', NC), '1/1');
check('above the range: B5 after A5 is refused though it is the third and close', score(one, 'D3 F3 A3 A5  B5 A3 G3 F3', NT), '0/1');
check('above the range: the suggestion is the G below, not the B above', wants(one, 'D3 F3 A3 A5  B5 A3 G3 F3', NT), [midi('G5')]);
check('nearest chord tone: B heard an octave low after C still counts as the half step down', score(one, 'D3 F3 A3 C4  B2 A3 G3 F3', NC), '1/1');
check('nearest triad: a real leap to the root is still refused in any octave', score(one, 'D3 F3 A3 C4  G2 A3 G3 F3', NT), '0/1');
console.log('-- chord tone (1 3 5 7) against triad (1 3 5)');
check('the seventh counts as a chord tone', score(one, 'C4 F3 A3 C4  F3 A3 G3 F3', ['tone', 'any', 'any', 'any']), '2/2');
check('the seventh is not in the triad', score(one, 'C4 F3 A3 C4  F3 A3 G3 F3', ['triad', 'any', 'any', 'any']), '0/2');
check('root, third and fifth are in the triad', score(one, 'D3 F3 A3 C4  B3 A3 G3 F3', ['triad', 'triad', 'triad', 'any']), '5/6'); // only the A over G7 is outside
check('triad: C over Dm7 wants the D beside it', wants(one, 'C4 F3 A3 C4  B3 A3 G3 F3', ['triad', 'any', 'any', 'any'])[0], midi('D4'));
console.log('-- step mode: one note at a time');
const step = (pat, before, note, rules) => { const r = W.stepCheck(pat, before.split(" ").filter(Boolean).map(midi), midi(note), rules); return r && r.ok; };
const D6 = ['tone', 'any', 'tone', 'chrom'];
check('step mode: after A5 the nearest triad note above the range is refused', step(one, 'D3 F3 A3 A5', 'B5', NT), false);
check('step mode: and the G below it is accepted', step(one, 'D3 F3 A3 A5', 'G5', NT), true);
check('step mode: the seventh is refused where a triad note is asked for', step(one, '', 'C4', ['triad', 'any', 'any', 'any']), false);
check('step mode: the fifth is accepted', step(one, '', 'A3', ['triad', 'any', 'any', 'any']), true);
check('beat 1 must be a chord tone: E over Dm7 is refused', step(one, '', 'E3', D6), false);
check('beat 1: D is accepted', step(one, '', 'D3', D6), true);
check('beat 2 takes anything', step(one, 'D3', 'Eb3', D6), true);
check('beat 4: A leads only to Bb or Ab, neither in G7, so it is refused', step(one, 'D3 F3 A3', 'A3', D6), false);
check('beat 4: C leads to B, the third of G7', step(one, 'D3 F3 A3', 'C4', D6), true);
check('next bar: D is a chord tone but not where the C led', step(one, 'D3 F3 A3 C4', 'D4', D6), false);
check('next bar: Db is a half step away but not a chord tone', step(one, 'D3 F3 A3 C4', 'Db4', D6), false);
check('next bar: B is both', step(one, 'D3 F3 A3 C4', 'B3', D6), true);
check('from above only: after Bb, going up to B is refused', step(one, 'D3 F3 A3 Bb3', 'B3', ['any', 'any', 'any', 'above']), false);
check('from above only: after Bb, going down to A is accepted', step(one, 'D3 F3 A3 Bb3', 'A3', ['any', 'any', 'any', 'above']), true);
check('from above only: C leads down to B', step(one, 'D3 F3 A3', 'C4', ['any', 'any', 'any', 'above']), true);
check('from above only: landing a half step above instead is refused', step(one, 'D3 F3 A3 C4', 'Db4', ['any', 'any', 'any', 'above']), false);
check('the last beat of the exercise leads nowhere, so anything goes', step(one, 'D3 F3 A3 C4 B3 A3 G3', 'Eb3', D6), true);
check('nothing more once every beat is filled', W.stepCheck(one, 'D3 F3 A3 C4 B3 A3 G3 F3'.split(' ').map(midi), midi('C3'), D6), null);
const last = W.stepCheck(one, 'D3 F3 A3 C4 B3 A3 G3'.split(' ').map(midi), midi('F3'), D6);
check('the last note is flagged as the last', [last.ok, last.last], [true, true]);

const f = W.analyse(pattern(), take(habit), { drill: 'free' }).free;
check('roots on chord changes', f.rootOnChange, { ok: 3, total: 3 });
check('arpeggio bars, repeated bars, bars', [f.arpBars, f.repeatBars, f.bars], [4, 1, 4]);
check('leaps back to the root', f.leapToRoot, 2);
const g = W.analyse(pattern(), take(linear), { drill: 'free' });
check('degree labels', g.beats.slice(0, 8).map((b) => b.label), ['1', '9', '♭3', '3', '1', '9', '3', '♯11']);
check('half-step arrivals at chord changes', g.free.halfStep, { ok: 2, total: 2 });
check('chord tones on strong beats, half steps on weak beats', [g.free.strongChordTone, g.free.weakHalfStep], [{ ok: 6, total: 8 }, { ok: 4, total: 7 }]);

console.log('-- fretless intonation');
// The whole take 35 cents sharp, with one note 20 cents sharper still. Rounding each note on its own would turn that one
// into its upper neighbour; measured from the take's own centre it is the note that was meant.
const sharp = take(linear).map((x, i) => ({ index: x.index, playedMidi: x.playedMidi + 0.35 + (i === 5 ? 0.2 : 0) }));
const s = W.analyse(pattern(), sharp, { drill: 'approach' });
check('same verdict as in tune', [s.drill.ok, s.drill.total], [3, 3]);
check('same notes as in tune', s.beats.map((b) => b.midi), g.beats.map((b) => b.midi));
check('centre found, no note counted as wide', [s.free.intonation.centre > 30 && s.free.intonation.centre < 42, s.free.intonation.wide], [true, 0]);
const flat = take(linear).map((x, i) => ({ index: x.index, playedMidi: x.playedMidi - 0.2 + (i === 3 ? 0.4 : 0) }));
check('one note 40 cents off the rest is counted, not judged', W.analyse(pattern(), flat, { drill: 'free' }).free.intonation.wide, 1);

console.log('-- target rules: measured from the first note of the next chord');
// Dm7 | G7. With B (the third of G7) as the target: C is a scale step above, D two; A a scale step below, G two; Bb the half step below.
const OU = ['tone', 'any', 'tu1', 'tcb'], UO = ['tone', 'any', 'tcb', 'tu1'], WD = ['any', 'any', 'tu2', 'tu1'], WU = ['any', 'any', 'td2', 'td1'], HB = ['any', 'any', 'any', 'tch'];
check('over then under into the third of G7', score(one, 'D3 F3 C4 Bb3  B3 D3 G3 F3', OU), '4/4');
check('over then under into the root of G7', score(one, 'D3 F3 A3 Gb3  G3 D3 B3 F3', OU), '4/4');
check('under then over', score(one, 'D3 F3 Bb3 C4  B3 D3 G3 F3', UO), '4/4');
check('beat 3 a third above the target is refused', score(one, 'D3 F3 D4 Bb3  B3 D3 G3 F3', OU), '3/4');
check('and the suggestion is the scale step above the target', wants(one, 'D3 F3 D4 Bb3  B3 D3 G3 F3', ['any', 'any', 'tu1', 'tcb']), [midi('C4'), null]);
check('the same approach notes miss when the target moves', score(one, 'D3 F3 C4 Bb3  G3 D3 G3 F3', ['any', 'any', 'tu1', 'tcb']), '0/2');
check('walk down by scale steps', score(one, 'D3 F3 D4 C4  B3 D3 G3 F3', WD), '2/2');
check('walk up by scale steps', score(one, 'D3 F3 G3 A3  B3 D3 G3 F3', WU), '2/2');
check('walk up needs scale steps, not half steps', score(one, 'D3 F3 A3 Bb3  B3 D3 G3 F3', WU), '0/2');
check('half step above or below the target: above', score(one, 'D3 F3 A3 C4  B3 D3 G3 F3', HB), '1/1');
check('half step above or below the target: below', score(one, 'D3 F3 A3 Bb3  B3 D3 G3 F3', HB), '1/1');
check('a whole step from the target is refused', score(one, 'D3 F3 A3 A3  B3 D3 G3 F3', HB), '0/1');
check('step mode: either half step is taken, and the target must then be a half step away', [step(one, 'D3 F3 A3', 'C4', HB), step(one, 'D3 F3 A3 C4', 'B3', HB), step(one, 'D3 F3 A3 C4', 'Db4', HB), step(one, 'D3 F3 A3 C4', 'D4', HB)], [true, true, true, false]);
// Target B3 over Dm7 (D E F G A B C): scale steps above are C4 and D4, below are A3 and G3.
const S1 = ['any', 'any', 'any', 'ts1'], S2 = ['any', 'any', 'any', 'ts2'];
check('scale step above or below the target', ['C4', 'A3', 'G3', 'D4'].map((n) => score(one, `D3 F3 E3 ${n}  B3 D3 G3 F3`, S1)), ['1/1', '1/1', '0/1', '0/1']);
check('two scale steps above or below the target', ['D4', 'G3', 'A3', 'C4'].map((n) => score(one, `D3 F3 E3 ${n}  B3 D3 G3 F3`, S2)), ['1/1', '1/1', '0/1', '0/1']);
check('step mode takes either side', [step(one, 'D3 F3 E3', 'C4', S1), step(one, 'D3 F3 E3 A3', 'B3', S1), step(one, 'D3 F3 E3 G3', 'B3', S2)], [true, true, true]);
check('drills saved with the plain chord tone or triad rule now use the no-repeat one', W.cleanRules(['tone', 'triad', 'any', 'any']).slice(0, 4), ['tonen', 'triadn', 'any', 'any']);
check('the dropdown no longer offers the plain ones', W.RULES.some((r) => r[0] === 'tone' || r[0] === 'triad'), false);
check('a drill saved with the removed any-approach rule becomes this one', W.cleanRules(['any', 'any', 'tap', 'tap']).slice(0, 4), ['any', 'any', 'tch', 'tch']);
check('the last bar has no target, so it is not judged', W.analyse(one, take('D3 F3 C4 Bb3  B3 D3 C4 Bb3'), { rules: ['any', 'any', 'tu1', 'tcb'] }).drill.total, 2);
// Two chords a bar: the target is the first note of the next chord, two beats on.
check('two chords a bar: each chord aims at the next', score(twoPerBar, 'Bb3 Ab3 A3 Db3  D3 Gb3 G3 Db3  D3 Gb3 G3 F3', ['any', 'any', 'any', 'tcb']), '5/5');
check('describe names the target', /the target is the first note you play on the next chord/i.test(W.describe(OU)), true);
check('four new drills', ['overunder', 'underover', 'walkdown', 'walkup'].map((id) => !!W.DRILLS.find((d) => d.id === id)), [true, true, true, true]);

// A7 | Dm7, aiming at F, the third of Dm7. Scale steps come from the chord being played over: in A Mixolydian the
// scale note above F is F sharp (in D Dorian it would be G).
const a7dm = barsPattern([[[0, A7]], [[0, DM]]]);
check('scale steps come from the current chord: F sharp over A7 into F', score(a7dm, 'A3 Db4 Gb3 E3  F3 A3 D3 F3', ['any', 'any', 'tu1', 'tcb']), '2/2');
check('and G, the step above F in the next chord, is refused', score(a7dm, 'A3 Db4 G3 E3  F3 A3 D3 F3', ['any', 'any', 'tu1', 'tcb']), '1/2');
check('step mode agrees', [step(a7dm, 'A3 Db4', 'Gb3', ['3', 'any', 'tu1', 'tcb']), step(a7dm, 'A3 Db4', 'G3', ['3', 'any', 'tu1', 'tcb'])], [true, false]);

check('octaves do not matter: Bb above the staff and Ab at the bottom both approach A', score(barsPattern([[[0, { label: 'C7', root: 0, tones: [4, 7, 10] }]], [[0, { label: 'F7', root: 5, tones: [4, 7, 10] }]]]), 'E3 F3 Bb3 Ab2  A3 C3 F3 A3', ['3', 'any', 'tu1', 'tcb']), '4/4');
check('half step into next, an octave away', score(one, 'D3 F3 A3 Bb2  B3 D3 G3 F3', ['any', 'any', 'any', 'chrom']), '1/1');
check('step mode: the low Ab is accepted after the high Bb', step(barsPattern([[[0, { label: 'C7', root: 0, tones: [4, 7, 10] }]], [[0, { label: 'F7', root: 5, tones: [4, 7, 10] }]]]), 'E3 F3 Bb3', 'Ab2', ['3', 'any', 'tu1', 'tcb']), true);

check('half step above the target: C into B', score(one, 'D3 F3 A3 C4  B3 D3 G3 F3', ['any', 'any', 'any', 'tca']), '1/1');
check('half step above the target: Bb is below it, so it is refused', score(one, 'D3 F3 A3 Bb3  B3 D3 G3 F3', ['any', 'any', 'any', 'tca']), '0/1');
check('step mode: Ab is a half step above G, the root of G7', step(one, 'D3 F3 A3', 'Ab3', ['1', 'any', 'any', 'tca']), true);

console.log('-- two-bar drills: eight rules, the two bars taking turns');
const TWO = ['1', 'any', 'any', 'any', '3', 'any', 'any', 'any'];
check('eight rules are kept', W.codes(W.cleanRules(TWO)).length, 8);
check('four rules stay four', W.codes(W.cleanRules(['1', 'any', 'any', 'any'])).length, 4);
check('bar 1 wants the root, bar 2 the third', score(one, 'D3 F3 A3 C4  B3 D3 G3 F3', TWO), '2/2');
check('the root in bar 2 is wrong there', score(one, 'D3 F3 A3 C4  G3 D3 G3 F3', TWO), '1/2');
check('four bars: 1 and 3 use the first set, 2 and 4 the second', score(barsPattern([[[0, DM]], [[0, G7]], [[0, DM]], [[0, G7]]]), 'D3 F3 A3 C4  B3 D3 G3 F3  D3 F3 A3 C4  B3 D3 G3 F3', TWO), '4/4');
check('step mode: bar 2 refuses the root and takes the third', [step(one, 'D3 F3 A3 C4', 'G3', TWO), step(one, 'D3 F3 A3 C4', 'B3', TWO)], [false, true]);
check('an approach in bar 1 aims at bar 2 by bar 2\'s rule', step(one, 'D3 F3 A3', 'Bb3', ['any', 'any', 'any', 'tcb', '3', 'any', 'any', 'any']), true);
check('and a half step under the root is refused when bar 2 wants the third', step(one, 'D3 F3 A3', 'Gb3', ['any', 'any', 'any', 'tcb', '3', 'any', 'any', 'any']), false);
check('described bar by bar', /^Bar 1\. Beat 1: the root of the chord\..* Bar 2\. Beat 1: the 3rd of the chord\./.test(W.describe(TWO)), true);

console.log('-- which box a two-beat chord uses for its second beat');
const SH = (r, ...s) => r.concat(s);
check('cleaned rules carry the choice, box 4 by default', W.cleanRules(['1', 'any', 'any', 'any']), ['1', 'any', 'any', 'any', 's4']);
check('two bars carry one each', W.cleanRules(TWO).slice(8), ['s4', 's4']);
check('a choice is kept', W.cleanRules(SH(['1', '3', 'any', '5'], 's2')).slice(4), ['s2']);
// twoPerBar is Bb A7 | Dm G7 | Dm G7.
const R135 = ['1', '3', 'any', '5'];
check('default: second beat of each chord uses box 4 (fifth)', score(twoPerBar, 'Bb2 F3 A2 E3  D3 A3 G3 D3  D3 A3 G3 D3', R135), '12/12');
check('with box 2 chosen it wants the third instead', score(twoPerBar, 'Bb2 F3 A2 E3  D3 A3 G3 D3  D3 A3 G3 D3', SH(R135, 's2')), '6/12');
check('and thirds pass', score(twoPerBar, 'Bb2 D3 A2 Db3  D3 F3 G3 B3  D3 F3 G3 B3', SH(R135, 's2')), '12/12');
check('box 3 can be chosen too', score(twoPerBar, 'Bb2 Bb2 A2 A2  D3 D3 G3 G3  D3 D3 G3 G3', SH(['1', '3', '1', '5'], 's3')), '12/12');
check('step mode follows the choice', [step(twoPerBar, 'Bb2', 'D3', SH(R135, 's2')), step(twoPerBar, 'Bb2', 'F3', SH(R135, 's2'))], [true, false]);
check('two-bar drill: each bar has its own choice', score(twoPerBar, 'Bb2 D3 A2 Db3  D3 A3 G3 D3  D3 F3 G3 B3', SH(R135.concat(R135), 's2', 's4')), '12/12');
check('the description names the box', / each chord uses Beat 1 then Beat 2\./.test(W.describe(SH(['1', '3', 'any', '5'], 's2'))), true);
check('all (any) is still the free report whatever the dot', /^Walk however/.test(W.describe(SH(['any', 'any', 'any', 'any'], 's2'))), true);

console.log('-- spelling a note to fit its chord');
const sp = (note, label, root, tones) => { const k = W.spell(midi(note), { label, root, tones }); return k.name + k.oct; };
const DOM = [4, 7, 10], MAJ7 = [4, 7, 11], MIN7 = [3, 7, 10], HALFDIM = [3, 6, 10], DIM7 = [3, 6, 9];
check('E♭7: root, third, fifth, seventh', ['Eb2', 'G2', 'Bb2', 'Db3'].map((n) => sp(n, 'E♭7', 3, DOM)), ['E♭2', 'G2', 'B♭2', 'D♭3']);
check('B7: third and fifth are sharps', ['Eb3', 'Gb3', 'A3'].map((n) => sp(n, 'B7', 11, DOM)), ['D♯3', 'F♯3', 'A3']);
check('F♯m7', ['Gb2', 'A2', 'Db3', 'E3'].map((n) => sp(n, 'F♯m7', 6, MIN7)), ['F♯2', 'A2', 'C♯3', 'E3']);
check('A♭△7: the seventh is G, the fourth D♭', ['Ab2', 'C3', 'Db3', 'G3'].map((n) => sp(n, 'A♭△7', 8, MAJ7)), ['A♭2', 'C3', 'D♭3', 'G3']);
check('A♭m7: the third is C♭, in the octave that keeps it where B sounds', sp('B2', 'A♭m7', 8, MIN7), 'C♭3');
check('C7: ♭9 is D♭, ♯9 is D♯, ♯11 is F♯, ♭13 is A♭', ['Db3', 'Eb3', 'Gb3', 'Ab3'].map((n) => sp(n, 'C7', 0, DOM)), ['D♭3', 'D♯3', 'F♯3', 'A♭3']);
check('Aø7: the fifth is E♭', sp('Eb3', 'Aø7', 9, HALFDIM), 'E♭3');
check('Cm7: third E♭, seventh B♭', ['Eb3', 'Bb3'].map((n) => sp(n, 'Cm7', 0, MIN7)), ['E♭3', 'B♭3']);
check('D7: third F♯, and the half step under it E♯', ['Gb2', 'F2'].map((n) => sp(n, 'D7', 2, DOM)), ['F♯2', 'E♯2']);
check('C°7: the seventh is A (double flat avoided)', sp('A2', 'C°7', 0, DIM7), 'A2');
check('G♭△7: ♭6 would be a double flat, so the plain flat name is used', sp('D3', 'G♭△7', 6, MAJ7), 'D3');
check('no chord: flats', W.spell(midi('Eb3'), null).name, 'E♭');

console.log('-- answer speed: which chord an answer is filed under');
// one is Dm7 | G7, one chord a bar.
const info = (i, rules) => { const a = W.answerInfo(one, i, rules); return a && [a.rule, a.place, one.events.filter((e) => !e.rest && !e.tie).findIndex((e) => e.index === a.at)]; };
const R37 = ['3', 'any', '7', 'above'];
check('beat 1 of Dm7 asks for the 3rd, on the chord', info(0, R37), ['3', 'on', 0]);
check('beat 2 is (any): not timed', info(1, R37), null);
check('beat 3 asks for the 7th, within the chord', info(2, R37), ['7', 'in', 2]);
check('beat 4 leads into G7: filed under beat 1 of the next bar', info(3, R37), ['above', 'into', 4]);
check('beat 1 of G7 is on that chord', info(4, R37), ['3', 'on', 4]);
check('a target rule on beat 3 is filed under the target too', info(2, ['3', 'any', 'tu1', 'tcb']), ['tu1', 'into', 4]);
check('the last beat of the exercise has nothing to lead into', info(7, R37), null);

console.log('-- the degree numbers shown over the bar being played');
const hints = (i, rules) => W.barHints(one, i, rules).map((h) => h.text).join(' ');
check('1 3 5 7 over the first bar', hints(0, ['1', '3', '5', '7']), '1 3 5 7');
check('still the first bar on its last beat', W.barHints(one, 3, ['1', '3', '5', '7']).length, 4);
check('a mark for the other rules, ? for (any)', hints(4, ['3', 'any', '7', 'above']), '3 ? 7 ½↘️');
check('chord tone and half step into next', hints(0, ['tonen', 'any', 'triadn', 'chrom']), '■ ? 🔺 ½➡️');
check('the target rules', hints(0, ['tu1', 'td1', 'tu2', 'td2']), '🔼 🔽 ⏫ ⏬');
check('half steps and either side', hints(0, ['tca', 'tcb', 'tch', 'ts1']), '½🔼 ½🔽 ½↕️ ↕️');
check('nearest and between', hints(0, ['near', 'nearc', 'betw', 'ts2']), '🧲🔺 🧲■ ↔️■ 2↕️');
check('every rule but (any) and the degrees has its own mark', (() => { const m = W.RULES.map((r) => r[0]).filter((c) => c !== 'any' && !/^[1-7]$/.test(c)).map((c) => W.HINT[c]); return m.every(Boolean) && new Set(m).size === m.length; })(), true);
check('? on every beat when every box is (any)', hints(0, ['any', 'any', 'any', 'any']), '? ? ? ?');

console.log('-- up or down the line');
// Dm7 | G7. Strong beats are chord tones measured from the note two beats back; the beats between step from the note before.
const UP = ['ctu', 'lsu', 'ctu', 'lhu'], DN = ['ctd', 'lsd', 'ctd', 'lhd'];
const why = (before, note, rules) => W.stepCheck(one, before.split(' ').filter(Boolean).map(midi), midi(note), rules).why;
check('the first note: any chord tone, nothing to measure from', [step(one, '', 'D3', UP), step(one, '', 'A3', UP), step(one, '', 'E3', UP)], [true, true, false]);
check('beat 2, a scale step up from D: E, or E♭ (Dm7 as a iii chord); not F, not C', ['E3', 'Eb3', 'F3', 'C3', 'D3'].map((n) => step(one, 'D3', n, UP)), [true, true, false, false, false]);
check('beat 3, a chord tone above beat 1 (D): F, A, C, the D an octave up', ['F3', 'A3', 'C4', 'D4'].map((n) => step(one, 'D3 E3', n, UP)), [true, true, true, true]);
check('but not D again, C below, a non-chord tone, or more than an octave up', ['D3', 'C3', 'G3', 'F4'].map((n) => step(one, 'D3 E3', n, UP)), [false, false, false, false]);
check('it is measured from two beats back, not from the note before', step(one, 'D3 Bb3', 'F3', ['ctu', 'any', 'ctu', 'any']), true);
check('beat 4, a half step up: F♯ after F; not G, not E', ['Gb3', 'G3', 'E3'].map((n) => step(one, 'D3 E3 F3', n, UP)), [true, false, false]);
check('over the bar line: a tone of G7 above the F two beats back', ['G3', 'B3', 'F4', 'D3', 'F3'].map((n) => step(one, 'D3 E3 F3 Gb3', n, UP)), [true, true, true, false, false]);
check('what it says when the note is on the wrong side', why('D3 E3', 'C3', UP), '♭7 is below the note two beats back, not above it');
check('and when it is the same note', why('D3 E3', 'D3', UP), '1 is the same note as two beats back, not one above it');
check('going down: scale step down, then a chord tone below beat 1', [step(one, 'D4', 'C4', DN), step(one, 'D4 C4', 'A3', DN), step(one, 'D4 C4', 'D3', DN), step(one, 'D4 C4', 'F4', DN)], [true, true, true, false]);
check('a half step down', [step(one, 'D4 C4 A3', 'Ab3', DN), step(one, 'D4 C4 A3', 'G3', DN)], [true, false]);
check('triad above: the 7th does not count', [step(one, 'D3 E3', 'A3', ['tru', 'any', 'tru', 'any']), step(one, 'D3 E3', 'C4', ['tru', 'any', 'tru', 'any'])], [true, false]);
check('triad below', [step(one, 'A3 G3', 'F3', ['trd', 'any', 'trd', 'any']), step(one, 'A3 G3', 'C3', ['trd', 'any', 'trd', 'any'])], [true, false]);
// The top of the range is written A5. From A5 the next tone of Dm7 up is C6, out of range, so the line may turn.
check('out of room at the top: turning round is accepted', [step(one, 'A5 B5', 'F5', UP), why('A5 B5', 'F5', UP)], [true, '♭3, a chord tone: no room left above, so the line turns']);
check('with room left, turning is not', step(one, 'D4 E4', 'C4', UP), false);
check('out of room at the bottom', step(one, 'F2 G2', 'A2', ['ctd', 'any', 'ctd', 'any']), true);
check('a timed take: a clean line up', score(one, 'D3 E3 F3 Gb3  G3 A3 B3 C4', UP), '8/8');
check('a timed take: beat 3 drops back, beat 4 skips', score(one, 'D3 E3 C3 E3  G3 A3 B3 C4', UP), '6/8');
check('an approach note aims at a strong beat that has to be above', [step(one, 'D3 E3 F3', 'Gb3', ['ctu', 'any', 'ctu', 'tcb']), step(one, 'D3 E3 F3', 'Db3', ['ctu', 'any', 'ctu', 'tcb'])], [true, false]);
check('their marks', hints(0, UP) + ' | ' + hints(0, DN), '■↑ ↑ ■↑ ½↑ | ■↓ ↓ ■↓ ½↓');
check('flipping a bar swaps every up and down', W.flipRules(['ctu', 'lsu', 'tru', 'lhu', 'tu1', 'tcb', 'above', '3']), ['ctd', 'lsd', 'trd', 'lhd', 'td1', 'tca', 'below', '3']);

console.log('-- four-bar drills');
const FOUR = UP.concat(UP, DN, DN), five = barsPattern([[[0, DM]], [[0, G7]], [[0, CM]], [[0, A7]], [[0, DM]]]);
check('sixteen rules and an entry per bar for short chords', [W.barsIn(W.cleanRules(FOUR)), W.cleanRules(FOUR).length, W.codes(W.cleanRules(FOUR)).length, W.shortBoxes(W.cleanRules(FOUR))], [4, 20, 16, [3, 3, 3, 3]]);
const marksAt = (i) => W.barHints(five, i, FOUR).map((h) => h.text).join(' ');
check('bars 1 and 2 go up', [marksAt(0), marksAt(4)], ['■↑ ↑ ■↑ ½↑', '■↑ ↑ ■↑ ½↑']);
check('bars 3 and 4 come down', [marksAt(8), marksAt(12)], ['■↓ ↓ ■↓ ½↓', '■↓ ↓ ■↓ ½↓']);
check('bar 5 starts the four again', marksAt(16), '■↑ ↑ ■↑ ½↑');
check('the description names all four bars', ['Bar 1.', 'Bar 4.', 'come round again'].every((x) => W.describe(FOUR).includes(x)), true);
check('a two-bar drill is unchanged', [W.barsIn(W.cleanRules(UP.concat(DN))), W.cleanRules(UP.concat(DN)).length], [2, 10]);
check('the turn at bar 3: a tone of C△7 below the note two beats back', [W.stepCheck(five, 'D3 E3 F3 Gb3 G3 A3 B3 C4'.split(' ').map(midi), midi('G3'), FOUR).ok, W.stepCheck(five, 'D3 E3 F3 Gb3 G3 A3 B3 C4'.split(' ').map(midi), midi('C4'), FOUR).ok], [true, false]);

const UD = W.DRILLS.find((d) => d.id === 'updown');
check('the built-in up-and-down drill: four bars, chord tones on 1 and 3, the rest free', [W.barsIn(W.cleanRules(UD.rules)), W.codes(W.cleanRules(UD.rules)).join(' ')], [4, 'ctu any ctu any ctu any ctu any ctd any ctd any ctd any ctd any']);
// C△7 for five bars: up through bars 1 and 2, down through 3 and 4, and bar 5 has to go up again from bar 4's beat 3.
const allC = barsPattern([[[0, CM]], [[0, CM]], [[0, CM]], [[0, CM]], [[0, CM]]]), udLine = 'C3 D3 E3 F3  G3 A3 B3 Db4  G3 A3 E3 F3  C3 B2 G2 A2';
const ud = (before, note) => W.stepCheck(allC, before.split(' ').filter(Boolean).map(midi), midi(note), UD.rules).ok;
check('as a timed take, every strong beat of that line is right', (() => { const r = W.analyse(allC, take(udLine + '  B2 C3 E3 G3'), { drill: 'updown' }); return `${r.drill.ok}/${r.drill.total}`; })(), '10/10');
check('bar 3 beat 1 turns: below the B two beats back', [ud('C3 D3 E3 F3  G3 A3 B3 Db4', 'G3'), ud('C3 D3 E3 F3  G3 A3 B3 Db4', 'C4')], [true, false]);
check('bar 5 beat 1 turns again: above the G two beats back', [ud(udLine, 'B2'), ud(udLine, 'E2')], [true, false]);
check('beats 2 and 4 take anything', [ud('C3', 'Gb3'), ud('C3 D3 E3', 'Ab2')], [true, true]);

console.log('-- double stop: the root with the third a tenth above');
// Dm7 | G7. Over Dm7 the third is a minor tenth above the root (D + F), over G7 a major tenth (G + B).
const D10 = ['d10', 'any', 'any', 'any'];
const two = (before, low, high, rules) => { const r = W.stepCheck(one, before.split(' ').filter(Boolean).map(midi), midi(low), rules || D10, high ? midi(high) : undefined); return r && [r.ok, r.why]; };
check('D with F a minor tenth above, over Dm7', two('', 'D3', 'F4')[0], true);
check('the same an octave lower', two('', 'D2', 'F3')[0], true);
check('a major tenth over a minor chord is the wrong third', two('', 'D3', 'Gb4'), [false, 'the top note is a major tenth above the root; the third is a minor tenth above']);
check('the root alone is not enough', two('', 'D3', null), [false, 'only one note was heard (the root): pluck the root and the third a minor tenth above it together']);
check('the low note has to be the root', two('', 'F3', 'A4'), [false, 'the low note is ♭3, not the root']);
check('a ninth on top is named', two('', 'D3', 'E4')[1], 'the top note is a ninth above the root; the third is a minor tenth above');
check('G with B a major tenth above, over G7', two('D3 F3 E3 C3', 'G2', 'B3')[0], true);
check('G with B♭ is not', two('D3 F3 E3 C3', 'G2', 'Bb3')[0], false);
check('the result carries the top note', W.stepCheck(one, [], midi('D3'), D10, midi('F4')).upper, midi('F4'));
check('which beats ask for two notes', [0, 1, 4].map((i) => W.wantsDouble(one, i, D10)), [true, false, true]);
check('a second note is ignored where the box asks for one', W.stepCheck(one, [midi('D3')], midi('F3'), ['d10', '3', 'any', 'any'], midi('A4')).ok, true);
check('an approach note before it aims at the root', [step(one, 'D3 F3 E3', 'Ab2', ['d10', 'any', 'any', 'above']), step(one, 'D3 F3 E3', 'C3', ['d10', 'any', 'any', 'above'])], [true, false]);
// A timed take. Its notes carry `two`: the pair heard at the attack, sounding pitch (what RP.analysis.tenthOver returns).
const dblTake = (line, pairs) => take(line).map((x, i) => (pairs[i] ? Object.assign(x, { two: { low: midi(pairs[i][0]) - 12, high: midi(pairs[i][1]) - 12 } }) : x));
const dr = (line, pairs) => W.analyse(one, dblTake(line, pairs), { rules: D10 });
const tally = (r) => `${r.drill.ok}/${r.drill.total}`;
const both = dr('D3 E3 F3 Gb3  G3 A3 B3 C4', { 0: ['D3', 'F4'], 4: ['G3', 'B4'] });
check('a timed take, both notes right: the minor tenth, then the major tenth', [tally(both), both.marks[0].why, both.marks[4].why], ['2/2', 'the root with the third a minor tenth above', 'the root with the third a major tenth above']);
check('the report has the top note of each', [both.beats[0].upper, both.beats[4].upper, both.beats[1].upper], [midi('F4'), midi('B4'), null]);
const single = dr('D3 E3 F3 Gb3  G3 A3 B3 C4', {});
check('a timed take: only one note heard on a double-stop beat is wrong', [tally(single), single.marks[0].ok, /only one note was heard/.test(single.marks[0].why)], ['0/2', false, true]);
const wrongTop = dr('D3 E3 F3 Gb3  G3 A3 B3 C4', { 0: ['D3', 'Gb4'], 4: ['G3', 'B4'] });
check('a timed take: the wrong top note', [tally(wrongTop), wrongTop.marks[0].why], ['1/2', 'the top note is a major tenth above the root; the third is a minor tenth above']);
const wrongLow = dr('E3 E3 F3 Gb3  G3 A3 B3 C4', { 0: ['E3', 'G4'], 4: ['G3', 'B4'] });
check('a timed take: the low note is not the root', [tally(wrongLow), wrongLow.marks[0].ok], ['1/2', false]);
const readTop = W.analyse(one, take('F4 E3 F3 Gb3  G3 A3 B3 C4').map((x, i) => (i === 0 ? Object.assign(x, { two: { low: midi('D3') - 12, high: midi('F4') - 12 } }) : x)), { rules: D10 });
check('when the reader caught the top note, the beat is still the pair', [readTop.beats[0].midi, readTop.beats[0].upper, readTop.marks[0].ok], [midi('D3'), midi('F4'), true]);
const stray = W.analyse(one, dblTake('D3 E3 F3 Gb3  G3 A3 B3 C4', { 1: ['E3', 'G4'] }), { rules: ['1', 'any', 'any', 'any'] });
check('a pair heard on a beat that asks for one note is not drawn', stray.beats[1].upper, null);
check('its mark over the bar', hints(0, D10), '1+10 ? ? ?');
check('it is in the list of rules', W.RULES.some((r) => r[0] === 'd10') && W.cleanRules(D10)[0], 'd10');

console.log('-- chord tone between the last two notes');
const BW = ['any', 'any', 'betw', 'any'];
check('D up to A on Dm7: F is the chord tone between', score(one, 'D3 A3 F3 C4  B3 G3 F3 D3', BW), '2/2');
check('C is a chord tone but not between D and A', score(one, 'D3 A3 C4 C4  B3 G3 F3 D3', BW), '1/2');
check('D up to C: F and A are both between, and either is taken', [score(one, 'D3 C4 A3 C4  B3 G3 F3 D3', BW), score(one, 'D3 C4 F3 C4  B3 G3 F3 D3', BW)], ['2/2', '2/2']);
check('step mode takes either as well, but not D or C', ['A3', 'F3', 'D3', 'C4'].map((n) => step(one, 'D3 C4', n, BW)), [true, true, false, false]);
check('nothing between D and E: the nearest chord tone instead', score(one, 'D3 E3 F3 C4  B3 G3 F3 D3', BW), '2/2');
check('the blue note is the one wanted', wants(one, 'D3 A3 C4 C4  B3 G3 F3 D3', BW).filter((x) => x !== null && x !== undefined), [midi('F3')]);
check('step mode: F is taken, C refused', [step(one, 'D3 A3', 'F3', BW), step(one, 'D3 A3', 'C4', BW)], [true, false]);
check('step mode, any octave of the note', step(one, 'D3 A3', 'F4', BW), true);
check('on beat 2 there is only one note before: nearest chord tone', [step(one, 'D3', 'C3', ['any', 'betw', 'any', 'any']), step(one, 'D3', 'A3', ['any', 'betw', 'any', 'any'])], [true, false]);
check('described', /lies between the last two notes/.test(W.describe(BW)), true);

console.log('-- chord tone and triad, no repeat');
const NR = ['tonen', 'tonen', 'tonen', 'tonen'];
check('four different chord tones in each bar', score(one, 'D3 F3 A3 C4  B3 D3 G3 F3', NR), '8/8');
check('the same note twice is refused the second time', score(one, 'D3 D3 A3 C4  B3 D3 G3 F3', NR), '7/8');
check('another octave of the note before is not a repeat', score(one, 'D3 D4 A3 C4  B3 D3 G3 F3', NR), '8/8');
check('step mode: the octave is taken, the same pitch is not', [step(one, 'D3', 'D4', NR), step(one, 'D3', 'D3', NR)], [true, false]);
check('going back to a note after another is fine', score(one, 'D3 F3 D3 F3  G3 B3 G3 B3', NR), '8/8');
check('still has to be a chord tone', score(one, 'D3 E3 A3 C4  B3 D3 G3 F3', NR), '7/8');
check('triad, no repeat: the seventh is out', score(one, 'D3 F3 A3 C4  B3 D3 G3 B3', ['triadn', 'triadn', 'triadn', 'triadn']), '7/8');
check('step mode refuses the repeat and takes another chord tone', [step(one, 'D3', 'D3', NR), step(one, 'D3', 'F3', NR)], [false, true]);
check('across the barline too: C on Dm7 then... D on G7 is fine, D after D is not', [step(one, 'D3 F3 A3 C4', 'D3', NR), step(one, 'D3 F3 A3 D3', 'D3', NR)], [true, false]);
check('the blue note is never the repeated one', wants(one, 'D3 D3 A3 C4  B3 D3 G3 F3', NR).filter((x) => x !== null && x !== undefined).every((m) => m !== midi('D3')), true);
check('described', /not the note you just played \(another octave/.test(W.describe(NR)), true);

check('fallback: the last note again is refused, even as a chord tone (C D then D on Dm7)', [step(one, 'C3 D3', 'D3', BW), step(one, 'C3 D3', 'D4', BW), step(one, 'C3 D3', 'C3', BW), step(one, 'C3 D3', 'F3', BW)], [false, false, true, false]);

console.log('-- triad note between the last two notes');
const BT = ['any', 'any', 'betwt', 'any'];
check('D up to A on Dm7: F is the triad note between', score(one, 'D3 A3 F3 C4  D3 B3 G3 D3', BT), '2/2');
check('D up to C: F and A are between, either is taken', [score(one, 'D3 C4 A3 C4  D3 B3 G3 D3', BT), score(one, 'D3 C4 F3 C4  D3 B3 G3 D3', BT)], ['2/2', '2/2']);
// G7 bar: G up to F, then D (the fifth) is between and in the triad. Dm7 bar: A up to D, the seventh C is between but not in the triad.
check('the seventh between the two notes is taken by the chord-tone rule and refused by the triad rule', [step(one, 'A3 D4', 'C4', BW), step(one, 'A3 D4', 'C4', BT)], [true, false]);
check('with only the seventh between, the triad rule wants the nearest triad note, not the same note', [step(one, 'A3 D4', 'F4', BT), step(one, 'A3 D4', 'D4', BT), step(one, 'A3 D4', 'A3', BT)], [true, false, false]);
check('the reason names the triad', W.stepCheck(one, [midi('D3'), midi('A3')], midi('C4'), BT).why, '♭7 is not the root, third or fifth');
check('the blue label: D then A wants F, between; A then D has none between', [W.stepWant(one, [midi('D3'), midi('A3')], BT).mode, W.stepWant(one, [midi('A3'), midi('D4')], BT).mode, W.stepWant(one, [midi('A3'), midi('D4')], BW).mode], ['between', 'nearest', 'between']);
check('its mark and its description', [W.HINT.betwt, /root, third or fifth, lying between the last two notes/.test(W.describe(BT))], ['↔️🔺', true]);
console.log('-- the note the between rule wants, for the blue label');
const sw = (before, rules) => { const r = W.stepWant(one, before.split(' ').filter(Boolean).map(midi), rules); return r && [r.midi % 12, r.mode]; };
check('D then A on Dm7: F, between', sw('D3 A3', BW), [midi('F3') % 12, 'between']);
check('D then C: A, between (closest to the last note)', sw('D3 C4', BW), [midi('A3') % 12, 'between']);
check('D then E: nothing between, so the nearest chord tone', sw('D3 E3', BW)[1], 'nearest');
check('no label on a beat with another rule', sw('D3', BW), null);
const side = (before) => W.stepWant(one, before.split(' ').map(midi), BW).side;
check('fallback after D E on Dm7: D below and F above are both close enough', side('D3 E3'), 'either');
check('after C B: C a half step above is the nearest (A is a whole step below, also allowed)', side('C4 B3'), 'either');
check('after A Bb: A below is a half step, C above a whole step: either', side('A3 Bb3'), 'either');
check('after F Gb: F below is the only one within reach', side('F3 Gb3'), 'below');
check('after A Ab: A above is the only one within reach', side('A3 Ab3'), 'above');
check('between case has no side', W.stepWant(one, [midi('D3'), midi('A3')], BW).side, null);
check('how many chord tones lie between: one for D to A, two for D to C', [W.stepWant(one, [midi('D3'), midi('A3')], BW).count, W.stepWant(one, [midi('D3'), midi('C4')], BW).count], [1, 2]);

console.log('-- a minor chord sits in more than one key');
// Em7 | Am7. Target A (beat 1 of bar 2 as the root). On Em7 a scale step above A is B in every key; a step below
// A is G. Use a target of B instead to reach the notes that differ: put the 2nd of Am7 (B) on beat 1.
const EM = barsPattern([[[0, { label: 'Em7', root: 4, tones: [3, 7, 10] }]], [[0, { label: 'Am7', root: 9, tones: [3, 7, 10] }]]]);
const above = (n, rule) => score(EM, `E3 G3 B3 ${n}  B3 C4 E4 G3`, ['any', 'any', 'any', rule || 'tu1']);
check('Em7, a scale step above B: C♯ (D major) and C (C or G major) both count', [above('Db4'), above('C4')], ['1/1', '1/1']);
check('but not D, which is two steps', above('D4'), '0/1');
check('two steps above B: D (via C or C♯) and... E is three', [above('D4', 'tu2'), above('E4', 'tu2')], ['1/1', '0/1']);
const belowG = (n) => score(EM, `E3 G3 B3 ${n}  G3 C4 E4 G3`, ['any', 'any', 'any', 'td1']);
check('a scale step below G: F♯ (D or G major) and F (C major) both count', [belowG('Gb3'), belowG('F3')], ['1/1', '1/1']);
check('scales of Em7: Dorian, Aeolian, Phrygian', W.scalesOf([3, 7, 10]).length, 3);
check('a m6 chord keeps only Dorian', W.scalesOf([3, 7, 9]).length, 1);
check('a dominant chord keeps only its own scale', W.scalesOf([4, 7, 10]).length, 1);
check('a major seventh chord can be a I or a IV', W.scalesOf([4, 7, 11]).length, 2);
check('the 6th of a minor seventh chord: natural or flat', W.degreeSemis(6, [3, 7, 10]).slice().sort(), [8, 9]);
check('the 2nd of a minor seventh chord: natural or flat', W.degreeSemis(2, [3, 7, 10]).slice().sort(), [1, 2]);

console.log('-- target rules in step mode');
check('beat 3: C is a scale step above B, a chord tone of G7', step(one, 'D3 F3', 'C4', OU), true);
check('beat 3: Db is a scale step above nothing in G7', step(one, 'D3 F3', 'Db4', OU), false);
check('beat 4: Bb is a half step below B, which C also approaches', step(one, 'D3 F3 C4', 'Bb3', OU), true);
check('beat 4: Gb leads to G, but C was not a scale step above G', step(one, 'D3 F3 C4', 'Gb3', OU), false);
check('beat 1: B, the note both approached', step(one, 'D3 F3 C4 Bb3', 'B3', OU), true);
check('beat 1: G is a chord tone but not the note approached', step(one, 'D3 F3 C4 Bb3', 'G3', OU), false);
check('walk down: D then C then B', [step(one, 'D3 F3', 'D4', WD), step(one, 'D3 F3 D4', 'C4', WD), step(one, 'D3 F3 D4 C4', 'B3', WD)], [true, true, true]);
check('walk down: after D, B cannot be the next approach note', step(one, 'D3 F3 D4', 'B3', WD), false);
check('at the end of the exercise there is nothing to aim at', step(one, 'D3 F3 C4 Bb3  B3 D3', 'Eb3', OU), true);

console.log('-- notes per bar: half notes and whole notes');
// The same bars with only the notes that start on beats 1 and 3 (every = 8 units), or on beat 1 (16).
const thin = (pat, every) => ({ meter: pat.meter, chords: pat.chords, events: pat.events.filter((e) => e.pos % every === 0).map((e, i) => Object.assign({}, e, { index: i, units: every })) });
const halves = thin(allC, 8), wholes = thin(allC, 16);
check('half notes use the boxes for beats 1 and 3', W.analyse(halves, take('C3 E3 G3 B3 G3 E3 C3 G2 B2 C3'), { rules: ['1', '5', '3', '7'] }).beats.slice(0, 4).map((b) => b.slot), [0, 2, 0, 2]);
check('whole notes use the box for beat 1', W.analyse(wholes, take('C3 E3 G3 B3 C3'), { rules: ['1', '5', '3', '7'] }).beats.map((b) => b.slot), [0, 0, 0, 0, 0]);
check('half notes, root then third: scored on both', score(halves, 'C3 E3 C3 E3 C3 G3 C3 E3 C3 E3', ['1', '5', '3', '7']), '9/10');
const hs = (pat, before, note) => W.stepCheck(pat, before.split(' ').filter(Boolean).map(midi), midi(note), UD.rules).ok;
check('half notes, drill 12: each note is measured from the note before (two beats back)', [hs(halves, 'C3', 'E3'), hs(halves, 'C3', 'B2'), hs(halves, 'C3 E3', 'G3'), hs(halves, 'C3 E3', 'C3')], [true, false, true, false]);
check('half notes, drill 12: bar 3 turns down', [hs(halves, 'C3 E3 G3 B3', 'G3'), hs(halves, 'C3 E3 G3 B3', 'C4')], [true, false]);
check('half notes, drill 12 as a take', (() => { const r = W.analyse(halves, take('C3 E3 G3 B3 G3 E3 C3 G2 B2 C3'), { drill: 'updown' }); return `${r.drill.ok}/${r.drill.total}`; })(), '10/10');
check('whole notes, drill 12: up for two bars, down for two, up again', [hs(wholes, 'C3', 'E3'), hs(wholes, 'C3 E3', 'C3'), hs(wholes, 'C3 E3 C3', 'G2'), hs(wholes, 'C3 E3 C3 G2', 'B2'), hs(wholes, 'C3 E3', 'G3')], [true, true, true, true, false]);
const twoHalves = thin(twoPerBar, 8);
check('half notes with two chords in the bar: each chord uses box 1', W.analyse(twoHalves, take('D3 Db3 F3 B2 F2 B3'), { rules: ['3', '1', '5', '7'] }).beats.map((b) => b.slot), [0, 0, 0, 0, 0, 0]);
check('and is scored against it', score(twoHalves, 'D3 Db3 F3 B2 F2 B3', ['3', '1', '5', '7']), '6/6');

console.log('-- icons');
{
  require('../js/icons.js');
  const I = globalThis.RP.icons, codes = W.RULES.map((r) => r[0]).concat(['tone', 'triad']);
  check('every rule has its own drawing, not the fallback', codes.filter((c) => c !== 'any' && I.glyphs(c).join() === 'q'), []);
  check('no two rules in the list share an icon', new Set(W.RULES.map((r) => I.glyphs(r[0]).join())).size, W.RULES.length);
  check('built from the shared vocabulary', [I.glyphs('nearc'), I.glyphs('betwt'), I.glyphs('tca'), I.glyphs('3', true)], [['mag', 'sq'], ['lr', 'tri'], ['half', 'tu1'], ['bull', 'd3']]);
  check('an icon is an svg of the height asked for, in one colour', [/^<svg class="rule-icon" width="[0-9.]+" height="16" /.test(I.svg('ctu', 16)), /currentColor/.test(I.svg('ctu', 16)), /#[0-9a-f]{3,6}/i.test(I.svg('ctu', 16))], [true, true, false]);
}

console.log('-- chords to work on');
{
  const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  require('../js/speed.js'); require('../js/chords.js');
  const C = globalThis.RP.chords;
  check('which rules ask for a note of the chord', ['1', '3', 'tone', 'near', 'ctu', 'd10', 'any', 'chrom', '2', 'tca', 'lsu'].map(C.asksChord), [true, true, true, true, true, true, false, false, false, false, false]);
  const r = W.analyse(one, take('D3 F3 A3 C4  G3 A3 B3 D4'), { rules: ['1', 'tone', 'any', 'chrom'] });
  check('each mark carries the rule its box asked for', [r.marks[0].rule, r.marks[1].rule, r.marks[2], r.marks[3].rule], ['1', 'tonen', undefined, 'chrom']);
  check('a direction rule missed on a chord tone still shows the chord was known', [C.knew('ctu', { chordTone: true }, false), C.knew('ctu', { chordTone: false }, false), C.knew('tru', { r35: false, chordTone: true }, false), C.knew('3', { chordTone: true }, false)], [true, false, false, false]);
  const B9 = { label: 'B°9', root: 11, tones: [3, 6, 9] }, ES = { label: 'E7sus', root: 4, tones: [5, 7, 10] }, DM = { label: 'Dm7', root: 2, tones: [3, 7, 10] };
  [0, 0, 1, 0, 0].forEach((ok) => C.add(Object.assign({ ok: !!ok }, B9)));
  [1, 1, 1, 1, 1, 1].forEach((ok) => C.add(Object.assign({ ok: !!ok }, DM)));
  C.add(Object.assign({ ok: false }, ES));
  check('a bare root is not filed', C.add({ label: 'C', root: 0, tones: [], ok: false }), false);
  const rows = C.rows();
  check('weakest lately first', rows.map((x) => x.quality), ['7sus', '°9', 'm7']);
  check('weak needs four answers and under three in four right', rows.map((x) => x.weak), [false, true, false]);
  check('the counts', [rows[1].n, rows[1].ok, rows[1].recentOk, rows[1].recentN, rows[1].worst.label], [5, 1, 1, 5, 'B°9']);
  check('the notes of B°9: 1 ♭3 ♭5 and the diminished seventh, with the 9 from the symbol', C.notesOf(B9).map((o) => o.name + ':' + o.deg + (o.ext ? '*' : '')), ['B:1', 'D:♭3', 'F:♭5', 'A♭:°7', 'C♯:9*']);
  check('the notes of E7sus: the fourth in place of the third', C.notesOf(ES).map((o) => o.name + ':' + o.deg), ['E:1', 'A:4', 'B:5', 'D:♭7']);
  check('the card names the chord and its notes', ['B°9', '<b>D</b>', 'data-tones="3,6,9"'].map((t) => C.cardHtml(B9, 'x').includes(t)), [true, true, true]);
  check('no card without chord tones', C.cardHtml({ label: 'C', root: 0, tones: [] }), '');

  console.log('-- recall: every chord by root and kind, day by day');
  const DAY = 86400000; let now = new Date(2026, 11, 1, 12).getTime(); C.setClock(() => now);
  C.recallClear();
  const SONGS2 = [{ bars: [{ ch: [[0, 'Dm7', 2, [3, 7, 10]], [2, 'G7', 7, [4, 7, 10]]] }, { ch: [[0, 'C△7', 0, [4, 7, 11]]] }, { ch: [[0, 'G7♭13', 7, [4, 7, 10]]] }, { ch: [[0, 'G7', 7, [4, 7, 10]]] }, { ch: [[0, 'N.C.', null, []]] }] }];
  const U = C.universe(SONGS2);
  check('kinds of chord by their notes, commonest first, each on twelve roots', [U.map((k) => k.quality), U[0].chords.length], [['7', 'm7', '△7'], 12]);
  check('a chord carries the symbols the songs write it with; a root they never use gets the usual one', [U[0].chords[7].labels, U[0].chords[0].label], [['G7', 'G7♭13'], 'C7']);
  const G7 = { label: 'G7', root: 7, tones: [4, 7, 10] }, play = (c, oks, ms) => oks.forEach((ok) => C.add(Object.assign({ ok: !!ok, ms }, c)));
  const st = () => C.standing(C.recallAll()[C.keyOf(7, [4, 7, 10])]);
  check('never played: new', C.standing(undefined).state, 'new');
  play(G7, [1, 1], 900);
  check('two good answers are not yet a clean day', [st().state, st().clean, st().today], ['learning', 0, true]);
  play(G7, [1], 900);
  check('three are', st().clean, 1);
  play(G7, [0], 900);
  check('a miss makes it weak', st().state, 'weak');
  play(G7, [1, 1, 1, 1], 900);
  check('put right the same day: the day ends clean', [st().state, st().clean], ['learning', 1]);
  play(G7, [1, 1, 1, 1], 5000);
  check('right but slow is not good', st().state, 'weak');
  now += DAY; play(G7, [1, 1, 1, 1], 900);
  now += DAY; play(G7, [1, 1, 1], undefined);
  check('a timed take has no answer time: right is enough', [st().state, st().clean], ['learning', 2]);
  now += DAY; play(G7, [1, 1, 1], 900);
  check('three clean days: known', [st().state, st().due], ['known', false]);
  now += 8 * DAY;
  check('a week on, it is due for a look', st().due, true);
  check('the time that counts as quick starts at 3 seconds', C.threshold(), 3000);
  // the round
  const seq = () => { let x = 7; return () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; };
  const names = (r) => r.map((b) => b.ch[0][1]);
  C.recallClear();
  const r1 = C.round(SONGS2, 8, { rnd: seq() });
  check('a first round: eight bars, three new chords of the commonest kind, none twice running', [r1.length, new Set(names(r1).map((n) => n.replace('♭13', ''))).size, r1.every((b) => b.ch[0][3].join() === '4,7,10'), r1.every((b, i) => !i || b.ch[0][2] !== r1[i - 1].ch[0][2])], [8, 3, true, true]);
  check('G7 comes first of its kind, being the one the songs use most', names(r1).some((n) => /^G7/.test(n)), true);
  play({ label: 'A7', root: 9, tones: [4, 7, 10] }, [1, 0], 900);
  const r2 = C.round(SONGS2, 4, { rnd: seq() });
  check('a chord missed last time is in the next round', r2.some((b) => b.ch[0][2] === 9), true);
  now += DAY; play({ label: 'E7', root: 4, tones: [4, 7, 10] }, [1, 1, 1], 900); now += DAY;
  const r3 = C.round(SONGS2, 4, { rnd: seq(), fresh: 1 });
  check('so is one being learned that has not been played today, before any new chord', [r3.some((b) => b.ch[0][2] === 4), new Set(r3.map((b) => b.ch[0][2])).size], [true, 3]);
  const RARE = SONGS2.concat([{ bars: [{ ch: [[0, 'Cm△7', 0, [3, 7, 11]]] }, { ch: [[0, 'E7sus', 4, [5, 7, 10]]] }, { ch: [[0, 'F', 5, [4, 7]]] }] }]);
  check('rare kinds (m△7, sus, plain triads) get no row and are never dealt', [C.grid(RARE).length, C.round(RARE, 8, { fresh: 8 }).some((b) => ['3.7.11', '5.7.10', '4.7'].includes(b.ch[0][3].join('.')))], [3, false]);
  check('the grid: one row per kind, twelve cells, with where each stands', [C.grid(SONGS2).length, C.grid(SONGS2)[0].cells[9].state, C.grid(SONGS2)[0].cells[4].state, C.grid(SONGS2)[0].cells[0].state], [3, 'weak', 'learning', 'new']);

  console.log('-- the list for today: one tune until its squares are green, a cold take that fills in the rest');
  require('../js/plan.js');
  const P = RP.plan, bar = (l, r, t) => ({ ch: [[0, l, r, t]] }), D7 = [4, 7, 10], M7 = [3, 7, 10], J7 = [4, 7, 11];
  const c7 = { label: 'C7', root: 0, tones: D7 }, f7 = { label: 'F7', root: 5, tones: D7 }, g7 = { label: 'G7', root: 7, tones: D7 };
  const BIG = { title: 'Big', meter: '4/4', bars: [bar('A7', 9, D7), bar('Dm7', 2, M7), bar('E7', 4, D7), bar('Am7', 9, M7), bar('B♭△7', 10, J7)] };
  const BLUES = { title: 'Blues', meter: '4/4', bars: [bar('C7', 0, D7), bar('F7', 5, D7), bar('C7', 0, D7), bar('C7', 0, D7), bar('F7', 5, D7), bar('F7', 5, D7), bar('G7', 7, D7), bar('C7', 0, D7)] };
  const TWO = { title: 'Two', meter: '4/4', bars: [bar('Dm7', 2, M7), bar('G7', 7, D7), bar('C△7', 0, J7), bar('C△7', 0, J7)] };
  const SHEET = { title: 'Sheet', composer: 'Composer Unknown', meter: '4/4', bars: [bar('C7', 0, D7)] };
  const SP = [SHEET, BIG, BLUES, TWO], kinds = () => P.view(SP).items.map((x) => x.kind + (x.done ? '+' : ''));
  C.recallClear(); P.clear(); now = new Date(2027, 0, 4, 12).getTime();
  check('the first tune is the one with the fewest squares to go, and never an exercise sheet', [P.view(SP).tune, P.view(SP).total], ['Blues', 3]);
  check('the list opens with the cold take alone', [kinds(), P.view(SP).filled], [['cold'], false]);
  P.begin(SP, 'cold'); play(c7, [1, 1, 1, 1]); play(f7, [1, 0, 1, 1]); play(g7, [1, 1, 1, 1]);
  check('the cold take is ticked by playing it', P.played(SP, 'cold').done, true);
  let V = P.view(SP);
  check('and fills in the rest: a drill on the chord missed, the bars it sits in, the tune again', [kinds(), V.items[1].text, V.items[1].note, V.items[2].text, V.items[3].text], [['cold+', 'drill', 'loop', 'again'], 'Chord drill: F7', '0 of 1 clean today', 'Loop bars 5–8 of Blues', 'Once more through Blues']);
  check('the drill deals only those chords', [...new Set(C.round(SP, 8, { only: V.items[1].keys }).map((b) => b.ch[0][1]))], ['F7']);
  now += 3 * DAY;
  check('three days on, the same list is waiting', kinds(), ['cold+', 'drill', 'loop', 'again']);
  P.begin(SP, 'drill'); play(f7, [1, 1, 1, 1]);
  check('the drill is ticked once its chords have a clean day', [P.played(SP, 'drill').done, P.view(SP).next], [true, 'loop']);
  check('the loop takes three goes', [P.played(SP, 'loop').done, P.played(SP, 'loop').done, P.played(SP, 'loop').done], [false, false, true]);
  P.played(SP, 'again'); V = P.view(SP);
  check('the list done, the session is over; the squares that gained a clean day are counted', [V.finished, V.moved, V.sessions], [true, 3, 1]);
  check('it stays done for the day', P.view(SP).finished, true);
  P.another(SP);
  check('unless another is asked for', [P.view(SP).finished, kinds()], [false, ['cold']]);
  P.tick(SP, 'cold', true);
  check('ticked by hand with nothing played: the drill is the chords without a clean day today', P.view(SP).items[1].text, 'Chord drill: C7, G7');
  P.tick(SP, 'cold', false); check('and unticked', P.view(SP).items[0].done, false);
  // Clean takes on further days, until every square of the tune is green.
  P.clear();
  const cleanDay = () => { now += DAY; P.view(SP); P.begin(SP, 'cold'); [c7, f7, g7].forEach((c) => play(c, [1, 1, 1, 1])); P.played(SP, 'cold'); };
  cleanDay(); V = P.view(SP);
  check('a clean cold take: no drill, no loop; new chords from the grid in their place', [kinds(), V.clean], [['cold+', 'fresh'], true]);
  P.played(SP, 'fresh'); P.played(SP, 'fresh');
  cleanDay(); P.played(SP, 'fresh'); P.played(SP, 'fresh'); V = P.view(SP);
  check('every square green: the tune is learned', [V.known, V.total, V.learnedTune, V.finished], [3, 3, 'Blues', true]);
  now += DAY; V = P.view(SP);
  check('the next tune is the one that adds the fewest squares', [V.tune, V.total - V.known, V.learned], ['Two', 2, ['Blues']]);
  const dm = { label: 'Dm7', root: 2, tones: M7 }, cj = { label: 'C△7', root: 0, tones: J7 };
  P.begin(SP, 'cold'); [dm, g7, cj].forEach((c) => play(c, [1, 1, 1, 1])); P.played(SP, 'cold');
  check('the learned tune is not due yet', kinds(), ['cold+', 'fresh']);
  P.tick(SP, 'fresh', true); now += DAY; P.view(SP); P.begin(SP, 'cold'); [dm, g7, cj].forEach((c) => play(c, [1, 1, 1, 1])); P.played(SP, 'cold'); V = P.view(SP);
  check('two sessions on, it comes back for a review', [kinds(), V.items[1].text], [['cold+', 'review'], 'Review: Blues, once through']);
  P.begin(SP, 'review0'); play(c7, [1, 0, 1, 1]); P.played(SP, 'review0');
  check('a miss in the review brings it back the next session', P.load().learned[0].gap, 1);
  now += 9 * DAY; V = P.view(SP);
  check('after more than a week away: review only, then the tune, with no cold take and nothing new', [kinds(), V.back, V.items[1].text], [['review', 'again'], true, 'Once through Two']);
  console.log('-- drills a shape under the hand cannot answer');
  const oneR = W.freshRules('one', seq()), ord = W.freshRules('arpr', seq()), barsOf = (r) => [0, 4, 8, 12].map((i) => r.slice(i, i + 4).join(''));
  check('one note a bar: each degree once in four bars, the other boxes free', [oneR.filter((r, i) => i % 4 === 0).sort().join(''), oneR.filter((r, i) => i % 4).every((r) => r === 'any'), W.cleanRules(oneR).length >= 16], ['1357', true, true]);
  check('random order: every bar holds 1 3 5 7, none in that order, no two bars running alike', [barsOf(ord).every((b) => b.split('').sort().join('') === '1357'), barsOf(ord).includes('1357'), barsOf(ord).some((b, i, a) => i && b === a[i - 1])], [true, false, false]);
  check('no fresh rules for an ordinary drill', W.freshRules('arp'), null);
  C.recallClear(); C.add({ label: 'C7', root: 0, tones: [4, 7, 10], ok: true, noRecall: true });
  check('an answer in 1 3 5 7 order is not filed as knowing the chord by root', Object.keys(C.recallAll()).length, 0);
  check('only the first note of a chord can move a square, and never its root or drill 13', [C.shows({ first: true, root: false, drill: 'a1' }), C.shows({ first: false, root: false, drill: 'arpr' }), C.shows({ first: true, root: true, drill: 'one' }), C.shows({ first: true, root: false, drill: 'arp' })], [true, false, false, false]);
  console.log('-- the ladder of drills the list plays the tune with');
  const LD = W.DRILLS.filter((d) => d.ladder);
  check('sixteen of them, in the order the list uses, every rule one the app knows', [LD.length, LD.map((d) => d.id), LD.every((d) => W.cleanRules(d.rules).filter((r) => !/^s[234]$/.test(r)).join() === d.rules.filter((r) => !/^s[234]$/.test(r)).join())], [16, P.LADDER, true]);
  P.clear(); C.recallClear(); now = new Date(2027, 2, 1, 12).getTime();
  const goodDay = (res) => { now += DAY; P.view(SP); P.begin(SP, 'cold'); [c7, f7, g7].forEach((c) => play(c, [1, 1, 1, 1])); P.played(SP, 'cold', res); P.view(SP).items.forEach((x) => { if (!x.done) P.tick(SP, x.id, true); }); };
  check('the tune starts on the first drill', [P.view(SP).drill, P.view(SP).drillDays], ['a1', 0]);
  goodDay({ ok: 30, total: 32 }); goodDay({ ok: 20, total: 32 }); goodDay({ ok: 32, total: 32 });
  check('a take under nine in ten right is not a good day', [P.view(SP).drill, P.view(SP).drillDays, P.view(SP).newDrill], ['a1', 2, null]);
  goodDay({ ok: 31, total: 32 });
  check('three good days: the next session is on the next drill', [P.view(SP).newDrill, P.view(SP).drill], ['a2', 'a1']);
  now += DAY;
  check('and the count starts again', [P.view(SP).drill, P.view(SP).drillDays], ['a2', 0]);
  P.clear();
  C.setClock(null); C.recallClear();
}

console.log(bad ? `${bad} problem(s)` : 'all walking checks passed');
process.exit(bad ? 1 : 0);
