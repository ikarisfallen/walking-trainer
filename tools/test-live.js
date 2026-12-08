// Step mode hears notes as they are played. This feeds a simulated plucked bass to the live listener in the same
// 2048-sample blocks the browser delivers, and checks that every note comes out once, with the right pitch.
// Run: node tools/test-live.js [verbose]
// A simulation only proves the method on the cases it was built for; a real bass is the real test.
globalThis.window = globalThis;
require('../js/analysis.js');
const A = globalThis.RP.analysis, SR = 48000, BLOCK = 2048, verbose = process.argv[2] === 'verbose';
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const name = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// The same plucked string as tools/test-pitch.js.
function pluck(x, t0, midi, len, level, ring) {
  const f = hz(midi), n0 = Math.round(t0 * SR), total = Math.round((ring ? len + 1.2 : len) * SR), amps = [1, 0.55, 0.38, 0.22, 0.14, 0.08, 0.05];
  const ph = amps.map(() => rnd() * 2 * Math.PI);
  for (let i = 0; i < total && n0 + i < x.length; i++) {
    const s = i / SR; let v = 0;
    for (let h = 0; h < amps.length; h++) { const fh = f * (h + 1) * Math.sqrt(1 + 0.00012 * (h + 1) * (h + 1)); if (fh > 5000) break; v += amps[h] * Math.exp(-s * (1.1 + 0.9 * h)) * Math.sin(2 * Math.PI * fh * s + ph[h]); }
    const att = Math.min(1, s / 0.003), damp = !ring && i > len * SR - 0.02 * SR ? Math.max(0, (len * SR - i) / (0.02 * SR)) : 1;
    x[n0 + i] += level * 0.35 * att * damp * v + (s < 0.006 ? level * 0.05 * (rnd() - 0.5) : 0);
  }
}

// line: [midi, seconds until the next note, ring on?]. Returns what the listener heard and how late it reported.
function hear(line, level, noise) {
  const total = line.reduce((a, n) => a + n[1], 0) + 2.5, x = new Float32Array(Math.round(total * SR));
  let t = 0.6; const starts = [];
  for (const [m, gap, ring] of line) { pluck(x, t, m, gap * 0.95, level, ring); starts.push(t); t += gap; }
  if (noise) for (let i = 0; i < x.length; i++) x[i] += noise * (rnd() - 0.5);
  const L = A.liveListener(SR, 0.5), heard = [];
  for (let o = 0; o + BLOCK <= x.length; o += BLOCK) L.push(x.subarray(o, o + BLOCK), o / SR).forEach((n) => heard.push({ midi: Math.round(n.midi), t: n.t, lag: (o + BLOCK) / SR - n.t }));
  return { heard, starts };
}

let bad = 0;
function expect(label, line, level, noise) {
  const { heard } = hear(line, level === undefined ? 1 : level, noise || 0);
  const want = line.map((n) => name(n[0])).join(' '), got = heard.map((n) => name(n.midi)).join(' ');
  const lag = heard.length ? Math.max(...heard.map((n) => n.lag)) : 0;
  const ok = want === got;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? `  (${heard.length} notes, reported within ${Math.round(lag * 1000)} ms)` : `\n     want ${want}\n     got  ${got}`}`);
  if (verbose) console.log('     ' + heard.map((n) => `${name(n.midi)}@${n.t.toFixed(2)}`).join(' '));
}

const q = (ms) => ms.map((m) => [m, 0.8, false]);
expect('a slow line, each note damped', q([38, 41, 45, 48, 47, 45, 43, 41]));
expect('the same, played quietly', q([38, 41, 45, 48, 47, 45, 43, 41]), 0.15);
expect('the same, with hiss on the input', q([38, 41, 45, 48, 47, 45, 43, 41]), 1, 0.01);
expect('low notes, F1 to C2', q([29, 31, 33, 34, 36]));
expect('across strings with the note before left ringing', [[36, 0.8, true], [43, 0.8, true], [50, 0.8, true], [45, 0.8, false], [38, 0.8, true], [43, 0.8, false]]);
expect('chromatic steps', q([47, 48, 49, 50, 49, 48]));
expect('the same note three times', q([43, 43, 43]));
// A note left ringing that swells for a moment (a finger shifting on the string, a vibrato): not a second note.
// The same note plucked again over its own ring is one.
function swell(by, again) {
  const x = new Float32Array(SR * 5);
  pluck(x, 0.6, 43, 3, 1, true);
  if (by) for (let i = Math.round(1.3 * SR); i < x.length; i++) { const s = i / SR - 1.3; x[i] *= 1 + (by - 1) * Math.min(1, s / 0.02) * Math.exp(-Math.max(0, s - 0.02) / 0.4); }
  if (again) pluck(x, 1.5, 43, 2, 1, true);
  const L = A.liveListener(SR, 0.5), heard = [];
  for (let o = 0; o + BLOCK <= x.length; o += BLOCK) L.push(x.subarray(o, o + BLOCK), o / SR).forEach((n) => heard.push(name(Math.round(n.midi))));
  return heard.join(' ');
}
same('a ringing note that swells by half is still one note', swell(1.5), 'G2');
same('and when it swells to nearly double', swell(1.9), 'G2');
same('the same note plucked again while it rings is two', swell(0, true), 'G2 G2');
expect('long waits between notes (nothing invented while a note dies away)', [[38, 2.5, true], [45, 3, true], [41, 2, false]]);
expect('quick notes, four to the second', [38, 40, 41, 43, 45, 43, 41, 40].map((m) => [m, 0.25, false]));

// Double stops: two strings plucked together a tenth apart, heard as { midi (low), upper } when the listener is
// asked to look for them (the third argument of push), and as single notes otherwise.
function hearTwo(line, wide) {
  const total = line.reduce((a, n) => a + n.gap, 0) + 2.5, x = new Float32Array(Math.round(total * SR));
  let t = 0.6;
  for (const n of line) { n.notes.forEach((m, k) => pluck(x, t + ((n.late || [])[k] || 0), m, n.gap * 0.95, (n.level || [])[k] || 1, !!n.ring)); t += n.gap; }
  const L = A.liveListener(SR, 0.5), heard = [];
  for (let o = 0; o + BLOCK <= x.length; o += BLOCK) L.push(x.subarray(o, o + BLOCK), o / SR, wide).forEach((n) => heard.push(name(Math.round(n.midi)) + (n.upper === undefined ? '' : '+' + name(Math.round(n.upper)))));
  return heard.join(' ');
}
const expectTwo = (label, line, want, wide) => { const got = hearTwo(line, wide === undefined ? true : wide), ok = got === want; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? '' : `\n     want ${want}\n     got  ${got}`}`); };
const tenth = (r, iv, more) => Object.assign({ notes: [r, r + iv], gap: 1.2 }, more || {});
expectTwo('major tenths from F1 up', [29, 33, 38, 43, 48].map((r) => tenth(r, 16)), 'F1+A2 A1+Db3 D2+Gb3 G2+B3 C3+E4');
expectTwo('minor tenths', [29, 33, 38, 43, 48].map((r) => tenth(r, 15)), 'F1+Ab2 A1+C3 D2+F3 G2+Bb3 C3+Eb4');
expectTwo('the top note much quieter', [31, 40].map((r) => tenth(r, 16, { level: [1, 0.4] })), 'G1+B2 E2+Ab3');
expectTwo('the low note much quieter', [31, 40].map((r) => tenth(r, 15, { level: [0.4, 1] })), 'G1+Bb2 E2+G3');
expectTwo('the top string a little late (40 ms)', [31, 40].map((r) => tenth(r, 16, { late: [0, 0.04] })), 'G1+B2 E2+Ab3');
expectTwo('the top string clearly late (120 ms): still one double stop', [31, 40].map((r) => tenth(r, 16, { late: [0, 0.12] })), 'G1+B2 E2+Ab3');
expectTwo('each left ringing into the next', [tenth(31, 16, { ring: true }), tenth(36, 15, { ring: true }), tenth(29, 16, { ring: true })], 'G1+B2 C2+Eb3 F1+A2');
expectTwo('the same double stop again while it rings', [tenth(36, 16, { ring: true }), tenth(36, 16)], 'C2+E3 C2+E3');
expectTwo('a wrong top note is still heard (a ninth, an eleventh)', [tenth(36, 14), tenth(36, 17)], 'C2+D3 C2+F3');
expectTwo('single notes are not turned into double stops', [29, 33, 38, 43, 50, 57].map((r) => ({ notes: [r], gap: 1 })), 'F1 A1 D2 G2 D3 A3');
expectTwo('nor is a note after one left ringing a tenth above it', [{ notes: [52], gap: 1, ring: true }, { notes: [36], gap: 1 }], 'E3 C2');
expectTwo('when not asked, nothing changes: one note is reported', [tenth(36, 16)], 'C2', false);

// Octave placement: an unsure octave follows the last few notes; a sure one stays.
function same(what, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : '  got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)}`); }
same('unsure octave: placed nearest the last few notes', A.placeOctave(50, false, [36, 38, 40]), 38);
same('sure octave: left where it was read', A.placeOctave(50, true, [36, 38, 40]), 50);
same('unsure and already nearest: unchanged', A.placeOctave(41, false, [36, 38, 40]), 41);
same('read above the range: brought down next to the line', A.placeOctave(74, true, [45, 47, 48]), 50);
same('first note of a line: only kept in range', [A.placeOctave(40, false, []), A.placeOctave(76, false, [])], [40, 64]);
same('never placed outside F1 to A4', A.placeOctave(34, false, [31, 30, 29]), 34);
same('a clean plucked note is read with a sure octave', (() => { const x = new Float32Array(SR * 2); pluck(x, 0.5, 38, 0.8, 1, false); return A.pitchOver(x, SR, 0.5, 1.3).octSure; })(), true);

console.log(bad ? `${bad} problem(s)` : 'all live-listening checks passed');
process.exit(bad ? 1 : 0);
