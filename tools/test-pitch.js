// Measures the pitch reading on a simulated direct-input electric bass: single notes over the whole range, and
// notes played while another string is still ringing, which is the normal state of a walking line.
// Run: node tools/test-pitch.js [verbose]
// A simulation proves the method on the cases it was built for; a real take (Save audio) is the real test.
globalThis.window = globalThis;
require('../js/analysis.js');
const A = globalThis.RP.analysis, SR = 48000, verbose = process.argv[2] === 'verbose';
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const name = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// One plucked note added into x: harmonics that die away at different rates, slightly stretched as on a real string,
// with a short burst of pick noise. `len` seconds, then damped unless `ring` (left to ring on, as an open string does).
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
function run(label, cases, read) {
  let right = 0, low = 0, high = 0, other = 0, none = 0; const wrong = [];
  for (const c of cases) {
    const got = read(c.x, c.t, c.end);
    if (got === null || got === undefined) { none++; wrong.push(`${c.what}: nothing`); continue; }
    const d = Math.round(got) - c.midi;
    if (d === 0) right++; else { if (d === -12) low++; else if (d === 12) high++; else other++; wrong.push(`${c.what}: heard ${name(Math.round(got))}`); }
  }
  console.log(`${label.padEnd(34)} right ${String(right).padStart(3)}/${cases.length}   octave low ${low}   octave high ${high}   other ${other}   nothing ${none}`);
  if (verbose && wrong.length) console.log('   ' + wrong.slice(0, 12).join('; '));
  return { right, total: cases.length, low };
}

// David's bass: F1 C2 G2 D3 (MIDI 29, 36, 43, 50), about two octaves up each string.
const LOW = 29, HIGH = 74, beat = 0.5;
const single = [];
for (let m = LOW; m <= HIGH; m++) { const x = new Float32Array(SR * 2); pluck(x, 0.3, m, beat * 0.95, 1, false); single.push({ x, t: 0.3, end: 0.3 + beat, midi: m, what: name(m) }); }
// A new note while the previous one rings on another string, at every interval a line commonly crosses strings by.
const over = [];
for (const iv of [7, -7, 5, -5, 12, -12, 4, -4, 3, -3, 2, -2, 1, -1]) for (let m = LOW + 3; m <= HIGH - 12; m += 2) {
  const prev = m - iv; if (prev < LOW || prev > HIGH) continue;
  const x = new Float32Array(SR * 2.5);
  pluck(x, 0.3, prev, beat, 1, true);          // the note before, still ringing
  pluck(x, 0.3 + beat, m, beat * 0.95, 1, false); // the note being read
  over.push({ x, t: 0.3 + beat, end: 0.3 + 2 * beat, midi: m, what: `${name(m)} over ringing ${name(prev)}` });
}
const quiet = over.map((c, i) => { // the same, with the new note played softer than the one ringing
  const m = c.midi, iv = [7, -7, 5, -5, 12, -12, 4, -4, 3, -3, 2, -2, 1, -1].find((v) => c.what.endsWith(name(m - v))), prev = m - iv, x = new Float32Array(SR * 2.5);
  pluck(x, 0.3, prev, beat, 1, true); pluck(x, 0.3 + beat, m, beat * 0.95, 0.6, false);
  return Object.assign({}, c, { x, what: c.what + ' (softer)' });
});

const readers = [['one snapshot (the rhythm app)', (x, t) => A.pitchAt(x, SR, t)]];
if (A.pitchOver) readers.push(['across the note (new)', (x, t, end) => { const r = A.pitchOver(x, SR, t, end); return r ? r.midi : null; }]);
let fail = 0;
for (const [label, read] of readers) {
  console.log('== ' + label);
  const a = run('single notes, F1 to D5', single, read), b = run('over a ringing string', over, read), c = run('over a ringing string, softer', quiet, read);
  if (label.includes('new') && (a.right < a.total || b.right < b.total * 0.97 || c.right < c.total * 0.9)) fail++;
}
process.exit(fail ? 1 : 0);
