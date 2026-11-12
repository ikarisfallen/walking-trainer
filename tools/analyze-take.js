// Checks a take saved with "Save audio", recorded with the click coming out of
// the speakers so the clicks and your notes are in the same recording.
// Usage: node tools/analyze-take.js take-20261112-201500.wav
//
// For every beat it finds:
//   click  - when the click reached the mic (matched against the click's own
//            sound, so a note played at the same moment doesn't confuse it)
//   attack - when your note's sound first left the quiet (low frequencies
//            only, so the click doesn't count)
//   app    - where the app's note detector put the note
// and reports attack - click (your timing, with every hardware delay
// cancelled, since both went through the same mic) and app - attack (the
// detector's own error).
'use strict';
const fs = require('fs');
const path = require('path');

function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Not a WAV file.');
  let o = 12, sr = 0, ch = 1, bits = 16, data = null, comment = '';
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4), len = b.readUInt32LE(o + 4), body = o + 8;
    if (id === 'fmt ') { ch = b.readUInt16LE(body + 2); sr = b.readUInt32LE(body + 4); bits = b.readUInt16LE(body + 14); }
    else if (id === 'data') data = b.subarray(body, body + len);
    else if (id === 'LIST' && b.toString('ascii', body, body + 4) === 'INFO') {
      let p = body + 4;
      while (p + 8 <= body + len) {
        const sid = b.toString('ascii', p, p + 4), slen = b.readUInt32LE(p + 4);
        if (sid === 'ICMT') comment = b.toString('utf8', p + 8, p + 8 + slen).replace(/\0+$/, '');
        p += 8 + slen + (slen % 2);
      }
    }
    o = body + len + (len % 2);
  }
  if (!data || bits !== 16) throw new Error('Expected a 16-bit WAV saved by the app.');
  const n = Math.floor(data.length / (2 * ch)), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = data.readInt16LE(i * 2 * ch) / 32768;
  return { x, sr, info: comment ? JSON.parse(comment) : null };
}

// The app's click: a square wave, 2 ms rise, gone by 45 ms (see audio.js).
function clickTemplate(sr, level) {
  const f = level === 2 ? 1760 : level === 1 ? 1320 : 990;
  const n = Math.round(sr * 0.045), t = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const tt = i / sr;
    const env = tt < 0.002 ? Math.exp(Math.log(0.0001) * (1 - tt / 0.002)) : Math.exp((Math.log(0.0001) * (tt - 0.002)) / 0.043);
    t[i] = (Math.sin(2 * Math.PI * f * tt) >= 0 ? 1 : -1) * env;
  }
  return t;
}

// Where the click's sound starts within [from, to] seconds: the lag that best
// matches the template (taking the loudest correlation within each cycle).
function findClick(x, sr, from, to, tpl) {
  const a = Math.max(0, Math.round(from * sr)), z = Math.min(x.length - tpl.length, Math.round(to * sr));
  let tplE = 0; for (const v of tpl) tplE += v * v;
  let best = -1, bestLag = -1;
  const score = new Float64Array(Math.max(0, z - a));
  for (let lag = a; lag < z; lag++) {
    let s = 0, e = 0;
    for (let i = 0; i < tpl.length; i += 2) { const v = x[lag + i]; s += v * tpl[i]; e += v * v; }
    score[lag - a] = e > 0 ? s / Math.sqrt(e * tplE / 2) : 0; // normalised: 1 = exact match
  }
  // Envelope of the correlation (max over a cycle), then its peak.
  const w = Math.round(sr / 900);
  for (let k = 0; k < score.length; k++) {
    let m = 0;
    for (let j = Math.max(0, k - w); j <= Math.min(score.length - 1, k + w); j++) m = Math.max(m, score[j]);
    if (m > best) { best = m; bestLag = k; }
  }
  if (bestLag < 0) return null;
  // Refine to the single best-matching sample near the envelope peak.
  let k0 = bestLag;
  for (let j = Math.max(0, bestLag - w); j <= Math.min(score.length - 1, bestLag + w); j++) if (score[j] > score[k0]) k0 = j;
  return { t: (a + k0) / sr, match: best };
}

// Zero-phase filter: a biquad run forwards then backwards, `stages` times, so
// the timing isn't shifted. high = false: low-pass.
function filter(x, sr, fc, high, stages) {
  const w = (2 * Math.PI * fc) / sr, q = Math.SQRT1_2, al = Math.sin(w) / (2 * q), cw = Math.cos(w);
  const b0 = (high ? (1 + cw) : (1 - cw)) / 2 / (1 + al), b1 = (high ? -(1 + cw) : (1 - cw)) / (1 + al), b2 = b0;
  const a1 = (-2 * cw) / (1 + al), a2 = (1 - al) / (1 + al);
  const run = (inp, rev) => {
    const out = new Float32Array(inp.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let k = 0; k < inp.length; k++) {
      const i = rev ? inp.length - 1 - k : k, v = inp[i];
      const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y; out[i] = y;
    }
    return out;
  };
  let y = x;
  for (let k = 0; k < (stages || 1); k++) y = run(run(y, false), true);
  return y;
}

// Your note's start near `t`: the last moment before its peak where the
// low-passed level was still at the quiet level before it.
function findAttack(lp, sr, t, prevStart) {
  const ms = Math.round(sr / 1000);
  // The loudest sample over the last 20 ms. A low string's waveform peaks
  // every half cycle (11.5 ms even on a low F); without holding the peak, the
  // dips between would look like the quiet before the note.
  const blk = (k) => { let m = 0; for (let i = Math.max(0, (k - 19) * ms); i < (k + 1) * ms && i < lp.length; i++) m = Math.max(m, Math.abs(lp[i])); return m; };
  const c = Math.round(t * 1000);
  const lo = Math.max(Math.round(prevStart * 1000) + 30, c - 80), hi = c + 40;
  if (hi <= lo) return null;
  const env = [];
  for (let k = lo; k <= hi; k++) env.push(blk(k));
  let pk = 0; for (let k = 0; k < env.length; k++) if (env[k] > env[pk]) pk = k;
  // The quiet before: the median level of the 20 ms before the lowest point.
  let q = 0; for (let k = 0; k <= pk; k++) if (env[k] < env[q]) q = k;
  const pre = env.slice(Math.max(0, q - 20), q + 1).sort((a, b) => a - b);
  const quiet = pre[pre.length >> 1];
  if (env[pk] < 3 * Math.max(quiet, 1e-4)) return null; // no clear new note
  const thr = quiet + 0.03 * (env[pk] - quiet);
  let k = pk;
  while (k > q && env[k - 1] > thr) k--;
  return (lo + k) / 1000;
}

// Take the clicks out of the recording. Every click of the same kind sounds
// the same through the same speaker and room, so the median of all of them,
// sample by sample, is the click alone (a note played over a few of them
// doesn't move the median). Subtract it at each click.
function removeClicks(x, sr, clicks) {
  const pre = Math.round(sr * 0.003), len = Math.round(sr * 0.09);
  const y = Float32Array.from(x);
  for (const level of [0, 1, 2]) {
    const at = clicks.filter((c) => c.level === level && c.heard !== null).map((c) => Math.round(c.heard * sr) - pre)
      .filter((i) => i >= 0 && i + len <= x.length);
    if (at.length < 3) continue;
    const tpl = new Float32Array(len), col = new Float32Array(at.length);
    for (let i = 0; i < len; i++) {
      for (let k = 0; k < at.length; k++) col[k] = x[at[k] + i];
      col.sort();
      tpl[i] = col[at.length >> 1];
    }
    for (const i0 of at) for (let i = 0; i < len; i++) y[i0 + i] -= tpl[i];
  }
  return y;
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const noteName = (midi) => { const m = Math.round(midi); return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); };

function stats(xs) {
  if (!xs.length) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  const s = xs.slice().sort((a, b) => a - b);
  return { n: xs.length, mean, sd, median: s[s.length >> 1], min: s[0], max: s[s.length - 1] };
}
const f1 = (v) => (v === null || v === undefined ? '    -' : (v >= 0 ? '+' : '') + v.toFixed(1)).padStart(6);

function main() {
  const file = process.argv[2];
  if (!file) { console.log('Usage: node tools/analyze-take.js <take.wav>'); process.exit(1); }
  const { x, sr, info } = readWav(file);
  if (!info || !info.clicks) throw new Error('No timing inside this WAV: save it with the app\'s "Save audio" button.');
  global.window = {};
  require(path.join(__dirname, '..', 'js', 'analysis.js'));
  const A = global.window.RP.analysis;
  // Your attacks are found below 300 Hz, where the click has nothing.
  const lp = filter(x, sr, 300, false, 1);
  // The clicks are found above 900 Hz, where a low note has little.
  const hp = filter(x, sr, 900, true, 2);
  const outLat = info.outputLatency || 0;

  // Clicks as heard in the room. The app hears each click too (it's in the
  // recording), so drop detections that are just a click.
  const clicks = [];
  for (const c of info.clicks) {
    const found = findClick(hp, sr, c.t - 0.01, c.t + outLat + 0.3, clickTemplate(sr, c.level));
    clicks.push({ sched: c.t, level: c.level, heard: found && found.match > 0.3 ? found.t : null, match: found ? found.match : 0 });
  }
  const heardClicks = clicks.filter((c) => c.heard !== null);
  // The app would mark the clicks as notes too. Run its detector on the
  // recording with the clicks taken out (and what little is left of them
  // filtered off above 700 Hz).
  const detectedFull = A.detectOnsets(x, sr, info.sensitivity);
  const cleaned = removeClicks(x, sr, clicks);
  const detected = A.detectOnsets(filter(cleaned, sr, 700, false, 1), sr, info.sensitivity);
  console.log(`${path.basename(file)}: ${(x.length / sr).toFixed(1)} s at ${sr} Hz, ${info.tempo} bpm, ${info.clicks.length} clicks, ${info.notes.length} notes written.`);
  console.log(`App settings: latency ${info.latencySettingMs} ms, sensitivity ${Math.round(info.sensitivity * 100)}%, reported output latency ${Math.round(outLat * 1000)} ms.`);
  console.log(`The app's detector finds ${detectedFull.length} notes in the recording as it is, ${detected.length} with the clicks taken out.\n`);
  const roundTrip = stats(heardClicks.map((c) => (c.heard - c.sched) * 1000));
  console.log(heardClicks.length
    ? `Clicks: heard ${heardClicks.length} of ${clicks.length}; scheduled to heard ${roundTrip.median.toFixed(1)} ms (spread ${roundTrip.sd.toFixed(1)} ms). A speaker test would set latency to about ${Math.round(roundTrip.median - outLat * 1000)} ms.`
    : 'Clicks: none heard. Turn the speakers up so the mic picks up the click.');

  // Each expected note against the click on the same beat.
  const beatOf = (t) => clicks.reduce((best, c) => (Math.abs(c.sched - t) < Math.abs(best.sched - t) ? c : best), clicks[0]);
  const rows = [];
  let prevStart = -1;
  for (const n of info.notes) {
    const click = beatOf(n.t);
    const near = Math.abs(click.sched - n.t) < 0.005 ? click : null; // a note on a click
    const target = near && near.heard !== null ? near.heard : n.t + (roundTrip ? roundTrip.median / 1000 : outLat);
    // The app's detection nearest this note.
    const cand = detected.filter((d) => Math.abs(d - target) < 0.15);
    const app = cand.length ? cand.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a)) : null;
    const attack = findAttack(lp, sr, app !== null ? app : target, prevStart);
    if (attack !== null) prevStart = attack;
    // A mark sitting on the click while your note starts somewhere else is
    // what's left of the click, not your note.
    const clickMark = app !== null && !!near && near.heard !== null && Math.abs(app - near.heard) < 0.003 &&
      (attack === null || Math.abs(app - attack) > 0.005);
    const start = attack !== null ? attack : app;
    const midi = start !== null ? A.pitchAt(cleaned, sr, start) : null;
    rows.push({
      t: n.t, onClick: !!near, clickMark, note: midi === null ? null : noteName(midi), midi: midi === null ? null : Math.round(midi),
      vsClick: attack !== null ? (attack - target) * 1000 : null,
      appErr: attack !== null && app !== null && !clickMark ? (app - attack) * 1000 : null,
      appVsClick: app !== null ? (app - target) * 1000 : null,
      reported: n.offMs,
    });
  }

  console.log('\n  note at        pitch   you vs click   app vs your attack   app vs click   app reported');
  for (const r of rows) {
    console.log(`  ${r.t.toFixed(3).padStart(7)} s   ${(r.note || '?').padEnd(4)} ${f1(r.vsClick)} ms ${r.onClick ? ' ' : '*'}     ${r.clickMark ? '  click  ' : f1(r.appErr) + ' ms'}         ${f1(r.appVsClick)} ms     ${f1(r.reported)} ms`);
  }
  console.log('  (* = no click on this note: measured against where the click would be)');
  console.log('  (click = the mark is on the click, not your note: left out of the detector numbers)\n');

  const you = stats(rows.map((r) => r.vsClick).filter((v) => v !== null));
  const err = stats(rows.map((r) => r.appErr).filter((v) => v !== null));
  if (you) console.log(`Your timing (attack vs click): average ${f1(you.mean)} ms, spread ${you.sd.toFixed(1)} ms, from ${f1(you.min)} to ${f1(you.max)} ms, over ${you.n} notes.`);
  if (err) {
    const abs = rows.map((r) => r.appErr).filter((v) => v !== null).map(Math.abs);
    const within = (ms) => abs.filter((v) => v <= ms).length;
    console.log(`Detector (app vs attack):      average ${f1(err.mean)} ms, spread ${err.sd.toFixed(1)} ms, from ${f1(err.min)} to ${f1(err.max)} ms, over ${err.n} notes:`);
    console.log(`                               ${within(5)} within 5 ms, ${within(10) - within(5)} within 10 ms, ${abs.length - within(10)} further off; ${rows.filter((r) => r.clickMark).length} marks were the click.`);
  }
  // By pitch, when the take has more than one.
  const byNote = {};
  for (const r of rows) if (r.note) (byNote[r.note] = byNote[r.note] || []).push(r);
  const names = Object.keys(byNote).filter((k) => byNote[k].length >= 3).sort((a, b) => byNote[a][0].midi - byNote[b][0].midi);
  if (names.length > 1) {
    console.log('\nBy note:                you vs click              app vs your attack');
    for (const k of names) {
      const y = stats(byNote[k].map((r) => r.vsClick).filter((v) => v !== null));
      const e = stats(byNote[k].map((r) => r.appErr).filter((v) => v !== null));
      console.log(`  ${k.padEnd(4)} ${String(byNote[k].length).padStart(3)} notes   ${y ? `${f1(y.mean)} ms ± ${y.sd.toFixed(1).padStart(4)}` : '      -          '}      ${e ? `${f1(e.mean)} ms ± ${e.sd.toFixed(1).padStart(4)}` : '      -'}`);
    }
  }

  if (you && err) {
    const verdict = [];
    if (Math.abs(err.mean) > 10) verdict.push(`the detector marks notes ${Math.abs(err.mean).toFixed(0)} ms ${err.mean > 0 ? 'late' : 'early'} on average; calibration absorbs that if it stays the same`);
    if (err.sd > 6) verdict.push(`the detector wobbles by ${err.sd.toFixed(0)} ms from note to note, which shows up as spread you didn't play`);
    // What the report said against what the app's own marks show relative to
    // the click: the gap is the latency setting being off.
    const both = rows.filter((r) => r.reported !== null && r.appVsClick !== null && !r.clickMark);
    if (both.length >= 4) {
      const gap = stats(both.map((r) => r.reported - r.appVsClick)).median;
      if (Math.abs(gap) > 15) verdict.push(`the report put every note about ${Math.abs(gap).toFixed(0)} ms ${gap > 0 ? 'later' : 'earlier'} than it was, because the latency setting (${info.latencySettingMs} ms) doesn't match this setup; set it to about ${Math.round(info.latencySettingMs + gap)} ms for this output, or run Speaker test`);
    }
    if (Math.abs(you.mean) > 15) verdict.push(`you play ${Math.abs(you.mean).toFixed(0)} ms ${you.mean > 0 ? 'behind' : 'ahead of'} the click on average (as the mic hears both)`);
    console.log('\n' + (verdict.length ? 'So: ' + verdict.join('; ') + '.' : 'So: the detector tracks your attacks closely; what the report shows is your playing.'));
  }
}

try { main(); } catch (e) { console.error(e.message); process.exit(1); }
