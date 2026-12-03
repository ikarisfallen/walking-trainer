// Checks the walking drills on lines whose verdicts are known. Run: node tools/test-walking.js
require('../js/walking.js');
const W = globalThis.RP.walking;
const meter = { num: 4, den: 4, units: 16, beat: 4 };
// Dm7 | G7 | Cmaj7 | Cmaj7, as the song data stores chords: root pitch class and the intervals above it.
const CH = [{ label: 'Dm7', root: 2, tones: [3, 7, 10] }, { label: 'G7', root: 7, tones: [4, 7, 10] }, { label: 'C△7', root: 0, tones: [4, 7, 11] }, { label: 'C△7', root: 0, tones: [4, 7, 11] }];
function pattern() {
  const events = [];
  CH.forEach((c, m) => { for (let b = 0; b < 4; b++) events.push({ index: events.length, measure: m, pos: b * 4, units: 4, start: m * 16 + b * 4, root: c.root, tones: c.tones }); });
  return { meter, events, chords: CH.map((c, m) => ({ start: m * 16, label: c.label, root: c.root, tones: c.tones })) };
}
const N = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const midi = (s) => { const m = s.match(/^([A-G]b?)(\d)$/); return 12 * (+m[2] + 1) + N[m[1]]; }; // written pitch
const take = (line) => line.split(/\s+/).map((s, i) => ({ index: i, playedMidi: s === '-' ? null : midi(s) - 12 })); // the bass sounds an octave lower
let bad = 0;
function expect(name, line, opts, want) {
  const r = W.analyse(pattern(), take(line), opts), got = r.drill ? `${r.drill.ok}/${r.drill.total}` : 'free';
  if (got !== want) { bad++; console.log('FAIL', name, 'got', got, 'want', want, JSON.stringify(r.marks)); } else console.log('ok  ', name, got);
  return r;
}
const habit = 'D3 F3 A3 C4  G3 B3 D4 F4  C3 E3 G3 B3  C3 E3 G3 B3';        // 1 3 5 7 from every root, last bar repeated
const linear = 'D3 E3 F3 Gb3  G3 A3 B3 Db4  C4 B3 A3 Ab3  G3 E3 D3 Db3';    // steps, a half step into every chord

expect('approach / habit', habit, { drill: 'approach' }, '0/2');             // C4 to G3 and F4 to C3 are leaps (the repeated chord is not a change)
expect('approach / linear', linear, { drill: 'approach' }, '2/2');
expect('approach above only / linear', linear, { drill: 'approach', approach: 'above' }, '1/2'); // Gb to G rises; Db to C falls
expect('approach below only / linear', linear, { drill: 'approach', approach: 'below' }, '1/2');
expect('tones / habit', habit, { drill: 'tones' }, '8/8');
expect('tones / linear', linear, { drill: 'tones' }, '6/8');                 // A over Cmaj7 (the 13th) and D over Cmaj7 (the 9th) are not chord tones
expect('chrom / habit', habit, { drill: 'chrom' }, '0/7');
expect('chrom / linear', linear, { drill: 'chrom' }, '4/7');                  // E to F, Gb to G, Db to C and Ab to G; the others are whole steps
expect('nearest / habit', habit, { drill: 'nearest' }, '0/2');
expect('nearest / linear', linear, { drill: 'nearest' }, '2/2');
expect('fresh / habit', habit, { drill: 'fresh' }, '0/4');
expect('fresh / linear', linear, { drill: 'fresh' }, '4/4');
expect('missed notes count against', 'D3 E3 F3 -  G3 A3 B3 Db4  C4 B3 A3 Ab3  G3 E3 D3 Db3', { drill: 'approach' }, '1/2');
const f = expect('free / habit', habit, { drill: 'free' }, 'free').free;
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', name, JSON.stringify(got), 'want', JSON.stringify(want)); } else console.log('ok  ', name, JSON.stringify(got)); };
check('free: roots on changes', f.rootOnChange, { ok: 3, total: 3 });
check('free: arpeggio bars', [f.arpBars, f.repeatBars, f.bars], [4, 1, 4]);
check('free: leaps back to the root', f.leapToRoot, 2);
const g = W.analyse(pattern(), take(linear), { drill: 'free' });
check('free: labels', g.beats.slice(0, 8).map((b) => b.label), ['1', '9', '♭3', '3', '1', '9', '3', '♯11']);
check('free: half-step arrivals', g.free.halfStep, { ok: 2, total: 2 });
console.log(bad ? `${bad} problem(s)` : 'all walking checks passed');
process.exit(bad ? 1 : 0);
