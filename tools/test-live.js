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
expect('long waits between notes (nothing invented while a note dies away)', [[38, 2.5, true], [45, 3, true], [41, 2, false]]);
expect('quick notes, four to the second', [38, 40, 41, 43, 45, 43, 41, 40].map((m) => [m, 0.25, false]));

// Octave placement: an unsure octave follows the last few notes; a sure one stays.
const same = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : '  got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)}`); };
same('unsure octave: placed nearest the last few notes', A.placeOctave(50, false, [36, 38, 40]), 38);
same('sure octave: left where it was read', A.placeOctave(50, true, [36, 38, 40]), 50);
same('unsure and already nearest: unchanged', A.placeOctave(41, false, [36, 38, 40]), 41);
same('read above the range: brought down next to the line', A.placeOctave(62, true, [45, 47, 48]), 50);
same('first note of a line: only kept in range', [A.placeOctave(40, false, []), A.placeOctave(64, false, [])], [40, 52]);
same('never placed outside F1 to F3', A.placeOctave(34, false, [31, 30, 29]), 34);
same('a clean plucked note is read with a sure octave', (() => { const x = new Float32Array(SR * 2); pluck(x, 0.5, 38, 0.8, 1, false); return A.pitchOver(x, SR, 0.5, 1.3).octSure; })(), true);

console.log(bad ? `${bad} problem(s)` : 'all live-listening checks passed');
process.exit(bad ? 1 : 0);
