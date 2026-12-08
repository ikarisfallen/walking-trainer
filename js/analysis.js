// Turning a take into a report: onset detection (spectral flux, backtracked to
// where each note's level starts rising), YIN pitch on
// each onset, and matching played onsets against the expected notes.
(function (RP) {
  'use strict';

  function makeFFT(n) {
    const levels = Math.round(Math.log2(n));
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
    const rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < levels; b++) r |= ((i >>> b) & 1) << (levels - 1 - b);
      rev[i] = r;
    }
    return function fft(re, im) {
      for (let i = 0; i < n; i++) {
        const j = rev[i];
        if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
      }
      for (let size = 2; size <= n; size *= 2) {
        const half = size / 2, step = n / size;
        for (let i = 0; i < n; i += size) {
          for (let j = i, k = 0; j < i + half; j++, k += step) {
            const tr = re[j + half] * cos[k] + im[j + half] * sin[k];
            const ti = -re[j + half] * sin[k] + im[j + half] * cos[k];
            re[j + half] = re[j] - tr; im[j + half] = im[j] - ti;
            re[j] += tr; im[j] += ti;
          }
        }
      }
    };
  }

  // Returns onset times in seconds from the start of `x`.
  // sensitivity: 0 (only strong attacks) … 1 (everything).
  function detectOnsets(input, inputSr, sensitivity) {
    // Work at ~24 kHz with log-spaced bands (8 per octave): plenty for attacks, and fast.
    const dec = Math.max(1, Math.round(inputSr / 24000));
    const sr = inputSr / dec;
    const x = new Float32Array(Math.floor(input.length / dec));
    for (let i = 0; i < x.length; i++) {
      let s = 0;
      for (let k = 0; k < dec; k++) s += input[i * dec + k];
      x[i] = s / dec;
    }
    const N = 512, H = 128;
    const nFrames = Math.floor((x.length - N) / H) + 1;
    if (nFrames < 4) return [];
    const fft = makeFFT(N);
    const win = new Float64Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    const bandOf = new Uint8Array(N / 2);
    for (let k = 1; k < N / 2; k++) bandOf[k] = Math.floor(8 * Math.log2(k));
    const nBands = bandOf[N / 2 - 1] + 1;
    const band = new Float64Array(nBands);
    const re = new Float64Array(N), im = new Float64Array(N);
    const prev = new Float64Array(nBands);
    const flux = new Float64Array(nFrames);
    const rms = new Float64Array(nFrames);
    for (let f = 0; f < nFrames; f++) {
      const o = f * H;
      let e = 0;
      for (let i = 0; i < N; i++) { const v = x[o + i]; re[i] = v * win[i]; im[i] = 0; e += v * v; }
      rms[f] = Math.sqrt(e / N);
      fft(re, im);
      band.fill(0);
      for (let k = 1; k < N / 2; k++) band[bandOf[k]] += re[k] * re[k] + im[k] * im[k];
      let s = 0;
      for (let b = 0; b < nBands; b++) {
        const mag = Math.log1p(1000 * Math.sqrt(band[b]));
        const d = mag - prev[b];
        if (d > 0) s += d;
        prev[b] = mag;
      }
      flux[f] = s;
    }
    flux[0] = 0;

    let maxRms = 0;
    for (const v of rms) maxRms = Math.max(maxRms, v);
    if (maxRms < 0.003) return []; // silence
    const sorted = Array.from(flux).sort((a, b) => a - b);
    const ref = sorted[Math.floor(sorted.length * 0.99)] || 1;
    const fn = flux.map((v) => v / ref);

    const delta = 0.55 - 0.47 * sensitivity;
    const gate = maxRms * Math.pow(10, (-30 - 15 * sensitivity) / 20);
    const minGap = Math.round((0.06 * sr) / H);
    const out = [];
    let last = -Infinity;
    for (let f = 2; f < nFrames - 2; f++) {
      const v = fn[f];
      if (v < fn[f - 1] || v < fn[f + 1] || v < fn[f - 2] || v < fn[f + 2]) continue;
      const lo = Math.max(0, f - 10), hi = Math.min(nFrames, f + 11);
      const local = Array.from(fn.subarray(lo, hi)).sort((a, b) => a - b);
      if (v < local[local.length >> 1] + delta) continue;
      const after = Math.max(rms[f], rms[Math.min(nFrames - 1, f + 2)]);
      if (after < gate) continue;
      // A new note raises the level; spectral wobble inside a held or decaying
      // note doesn't (and would otherwise cut that note short). Plucking a
      // string that is still ringing first stops it with the finger: the level
      // dips, then comes back about as loud as before. Climbing back out of
      // such a dip by at least 6 dB counts as a new note too.
      let before = 0;
      for (let k = Math.max(0, f - 8); k <= Math.max(0, f - 3); k++) before = Math.max(before, rms[k]);
      let dip = Infinity;
      for (let k = Math.max(0, f - 12); k <= f - 1; k++) dip = Math.min(dip, rms[k]);
      let peak = 0;
      for (let k = f; k <= Math.min(nFrames - 1, f + 6); k++) peak = Math.max(peak, rms[k]);
      if (peak < before * 1.2 && !(dip < before * 0.6 && peak >= dip * 2)) continue;
      if (f - last < minGap) {
        // Two detections this close are one note: often the finger or bow
        // noise, then the string blooming. The note starts at the first one,
        // so keep that; it just takes on the stronger detection's strength.
        if (out.length) out[out.length - 1].strength = Math.max(out[out.length - 1].strength, v);
        continue;
      }
      out.push({ frame: f, strength: v });
      last = f;
    }
    return backtrack(x, sr, out.map((o) => (o.frame * H + N / 2) / sr));
  }

  // The flux peak is where a note's sound is surging most, which on a pluck
  // comes after the attack you hear, by an amount that changes with the string
  // and how hard you pluck. Move each onset back to where the level began to
  // rise: where it last crossed a tenth of the way from the quiet before the
  // note up to the note's peak. The level is the loudest sample in the last
  // 20 ms, read every 1 ms: holding the peak that long keeps the waveform of a
  // low string (a 15 ms cycle) from making the level wobble.
  function backtrack(x, sr, onsets) {
    const h = Math.max(1, Math.round(sr * 0.001)), hold = 20;
    const n = Math.floor(x.length / h);
    const blk = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      let m = 0;
      for (let i = k * h, end = i + h; i < end; i++) { const v = Math.abs(x[i]); if (v > m) m = v; }
      blk[k] = m;
    }
    const env = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      let m = 0;
      for (let j = Math.max(0, k - hold + 1); j <= k; j++) if (blk[j] > m) m = blk[j];
      env[k] = m;
    }
    const at = (k) => (k + 0.5) * h / sr;
    const idx = (t) => Math.floor((t * sr) / h);
    let floor = 0; // nothing before the previous note's start
    return onsets.map((t) => {
      const c = idx(t);
      const lo = Math.max(floor, c - 50, 0);   // look back at most ~50 ms
      const hi = Math.min(n - 1, c + 30);      // the peak is within ~30 ms after
      if (hi <= lo) return t;
      let pk = lo;
      for (let k = lo; k <= hi; k++) if (env[k] > env[pk]) pk = k;
      let q = lo;
      for (let k = lo; k <= pk; k++) if (env[k] < env[q]) q = k;
      // Over a louder note still ringing, the new one is only a small bump and
      // its start can't be told from the ringing's own ups and downs: keep the
      // detection as it is.
      if (env[pk] < 2 * env[q]) { floor = c; return t; }
      const thr = env[q] + 0.1 * (env[pk] - env[q]);
      // Walk back from the peak, so a note still ringing underneath can't
      // pull the start earlier.
      let k = pk;
      while (k > q && env[k - 1] >= thr) k--;
      floor = k + 20; // the next note can't start in this one's first ~20 ms
      // Never move later than the detection itself.
      return Math.min(t, at(k));
    });
  }

  // When each note stops sounding. A plucked or struck note fades on its own
  // while it is held, so a slow fade is not a release. A note ends when:
  // the next note starts, its level drops sharply (the string is muted or the
  // key let go), or it dies away into the room's background noise. Returns
  // [{ end, faded }] in seconds; faded = it died away on its own, so whether it
  // was still held can't be heard.
  function noteEnds(x, sr, onsets) {
    const hop = Math.round(sr * 0.005), win = hop * 2;
    const n = Math.max(0, Math.floor((x.length - win) / hop));
    const db = new Float64Array(n);
    for (let f = 0; f < n; f++) {
      let e = 0;
      for (let i = f * hop, end = i + win; i < end; i++) e += x[i] * x[i];
      db[f] = 10 * Math.log10(e / win + 1e-12);
    }
    const sorted = Array.from(db).sort((a, b) => a - b);
    const floorDb = (sorted[Math.floor(sorted.length * 0.1)] || -120) + 6;
    const SKIP = 16;      // ~80 ms: ignore the attack's own quick decay
    const SPAN = 12;      // ~60 ms window for a sharp drop
    const DROP = 12;      // dB lost within SPAN = a mute / release
    const QUIET = 70;     // dB below the note's peak counts as gone even in a silent room
    return onsets.map((t, i) => {
      const f0 = Math.max(0, Math.floor((t * sr) / hop) - 2);
      const stop = Math.min(n, i + 1 < onsets.length ? Math.floor((onsets[i + 1] * sr) / hop) : n);
      let peakF = f0;
      for (let f = f0; f < Math.min(stop, f0 + 24); f++) if (db[f] > db[peakF]) peakF = f;
      const gone = Math.max(floorDb, db[peakF] - QUIET);
      for (let f = peakF + SKIP; f < stop; f++) {
        if (db[f] < gone) return { end: (f * hop + win / 2) / sr, faded: true };
        const from = f - SPAN;
        if (from > peakF + SKIP / 2 && db[f] < db[from] - DROP) {
          // The release starts where the level first fell away.
          let g = from;
          while (g < f && db[g + 1] > db[from] - 3) g++;
          return { end: (g * hop + win / 2) / sr, faded: false };
        }
      }
      return { end: (stop * hop) / sr, faded: false };
    });
  }

  // YIN pitch estimate (MIDI number, fractional) of the note starting at `t` seconds.
  function pitchAt(x, sr, t) {
    const dec = Math.max(1, Math.round(sr / 12000));
    const fs = sr / dec;
    const W = 512, tauMin = Math.floor(fs / 1000), tauMax = Math.floor(fs / 38);
    const start = Math.round((t + 0.035) * sr);
    const need = (W + tauMax + 2) * dec;
    if (start < 0 || start + need > x.length) return null;
    const y = new Float64Array(W + tauMax + 2);
    for (let i = 0; i < y.length; i++) {
      let s = 0;
      for (let k = 0; k < dec; k++) s += x[start + i * dec + k];
      y[i] = s / dec;
    }
    let energy = 0;
    for (let i = 0; i < W; i++) energy += y[i] * y[i];
    if (Math.sqrt(energy / W) < 0.002) return null;
    const d = new Float64Array(tauMax + 2);
    let running = 0, best = -1;
    d[0] = 1;
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      let s = 0;
      for (let i = 0; i < W; i++) { const v = y[i] - y[i + tau]; s += v * v; }
      running += s;
      d[tau] = running ? (s * tau) / running : 1;
    }
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau] < 0.15) {
        while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++;
        best = tau;
        break;
      }
    }
    if (best < 0) {
      let m = tauMin;
      for (let tau = tauMin; tau <= tauMax; tau++) if (d[tau] < d[m]) m = tau;
      if (d[m] > 0.35) return null;
      best = m;
    }
    const a = d[best - 1], b = d[best], c = d[best + 1];
    const den = a - 2 * b + c;
    const tauF = den ? best + (0.5 * (a - c)) / den : best;
    const f0 = fs / tauF;
    return 69 + 12 * Math.log2(f0 / 440);
  }

  // The pitch of the note that STARTS at `t` (seconds), read over the note instead of at one instant, and told
  // apart from whatever was already ringing. `end` is when the next note starts (or the take ends).
  //
  // Why pitchAt is not enough for a walking line: the note before is usually still ringing on another string.
  // Two notes a fifth apart repeat together at the period of a note an octave below the lower one, so a period
  // detector reports that phantom (D3 over a ringing G2 reads as G1). So the candidates the period detector
  // offers are each checked against the spectrum: a real new note has energy at its own fundamental, and that
  // energy was not there just before the attack. Returns { midi (fractional, sounding), conf 0..1 } or null.
  function pitchOver(x, sr, t, end) {
    const dec = Math.max(1, Math.round(sr / 12000)), fs = sr / dec;
    const span = Math.max(0.07, Math.min(0.25, (end === undefined || end === null ? t + 1 : end) - t - 0.035));
    const grab = (from, len) => { // decimated samples starting at `from` seconds, or null if outside the take
      const s = Math.round(from * sr), n = Math.floor(len * fs);
      if (s < 0 || s + n * dec > x.length) return null;
      const y = new Float64Array(n);
      for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < dec; k++) v += x[s + i * dec + k]; y[i] = v / dec; }
      return y;
    };
    const post = grab(t + 0.025, span), pre = grab(t - 0.012 - span, span); // after the pick noise; just before the attack
    if (!post) return null;
    let energy = 0; for (let i = 0; i < post.length; i++) energy += post[i] * post[i];
    const level = Math.sqrt(energy / post.length);
    if (level < 0.002) return null;

    // Candidates. Every semitone a bass can play (E1 to about E5), plus every period the YIN difference function
    // dips at, which are tuned exactly. The grid is there because a quiet new note under a loud ringing one may
    // not make a dip of its own.
    const cands = [];
    for (let m = 28; m <= 76; m++) cands.push({ f: 440 * Math.pow(2, (m - 69) / 12), grid: true });
    const tauMin = Math.floor(fs / 1000), tauMax = Math.min(Math.floor(fs / 38), Math.floor(post.length / 2) - 2), W = post.length - tauMax - 2;
    if (W >= 200) {
      const d = new Float64Array(tauMax + 2); let running = 0; d[0] = 1;
      for (let tau = 1; tau <= tauMax + 1; tau++) { let s = 0; for (let i = 0; i < W; i++) { const v = post[i] - post[i + tau]; s += v * v; } running += s; d[tau] = running ? (s * tau) / running : 1; }
      for (let tau = Math.max(2, tauMin); tau <= tauMax; tau++) {
        if (!(d[tau] < d[tau - 1] && d[tau] <= d[tau + 1]) || d[tau] > 0.7) continue;
        const p = d[tau - 1], q = d[tau], r = d[tau + 1], den = p - 2 * q + r, f = fs / (den ? tau + (0.5 * (p - r)) / den : tau);
        [1, 2, 3, 4].forEach((k) => { if (f * k < 700) cands.push({ f: f * k }); }); // and the octaves above, whose own dips may be too shallow
      }
    }

    // Amplitude of one frequency in a window (Goertzel with a Hann window), remembered per frequency.
    const memo = new Map();
    const amp = (y, f, tag) => {
      if (!y || f >= fs / 2) return 0;
      const key = tag + Math.round(f * 8); if (memo.has(key)) return memo.get(key);
      const w = (2 * Math.PI * f) / fs, cw = 2 * Math.cos(w), n = y.length; let s1 = 0, s2 = 0, norm = 0;
      for (let i = 0; i < n; i++) { const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)), s0 = y[i] * h + cw * s1 - s2; s2 = s1; s1 = s0; norm += h; }
      const v = Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - cw * s1 * s2)) / (norm / 2); memo.set(key, v); return v;
    };
    const WT = [1, 0.8, 0.6, 0.45, 0.3, 0.2];
    const now = (f) => amp(post, f, 'p'), rose = (f) => Math.max(0, amp(post, f, 'p') - amp(pre, f, 'q')); // sounding now; added by this attack
    const score = (f, part) => {
      const v = WT.map((_, h) => part(f * (h + 1))), s = v.reduce((acc, x2, h) => acc + WT[h] * x2, 0);
      if (s <= 0) return 0;
      // A real note sounds at its own fundamental. A phantom (two ringing notes repeating together) does not.
      const p1 = now(f), pTop = Math.max(now(2 * f), now(3 * f), now(4 * f));
      let k = p1 >= 0.25 * pTop ? 1 : 0.05;
      // Energy added half-way between this candidate's harmonics means the note is really an octave lower.
      if (part(1.5 * f) >= 0.3 * Math.max(part(f), part(2 * f))) k *= 0.3;
      return s * k;
    };
    const rank = (part) => cands.map((c) => ({ c, s: score(c.f, part) })).sort((p, q) => q.s - p.s);
    let r = rank(rose);
    if (!pre || r[0].s < 0.05 * level) r = rank(now); // nothing rose (the same note plucked again while it rings): what is sounding now
    if (r[0].s <= 0) return null;
    // Prefer an exactly tuned candidate over the semitone grid when one sits on the same note.
    let best = r[0];
    if (best.c.grid) { const tuned = r.find((o) => !o.c.grid && Math.abs(12 * Math.log2(o.c.f / best.c.f)) < 0.6 && o.s >= 0.6 * best.s); if (tuned) best = tuned; }
    const second = r.find((o) => Math.abs(12 * Math.log2(o.c.f / best.c.f)) > 0.6);
    // How sure the octave is: the same note name one or two octaves away is the usual wrong reading, so when that
    // candidate scores at least half as well as the winner, the octave is called unsure (see placeOctave).
    const twin = r.find((o) => { const d = Math.abs(12 * Math.log2(o.c.f / best.c.f)); return Math.abs(d - 12) < 0.6 || Math.abs(d - 24) < 0.6; });
    return { midi: 69 + 12 * Math.log2(best.c.f / 440), conf: second && second.s > 0 ? best.s / (best.s + second.s) : 1, octSure: !twin || twin.s < 0.5 * best.s };
  }

  // Double stops: a second note sounding with the one the pitch reader found, about a tenth away (a ninth to an
  // eleventh, so a wrong top note can be named too). `midi` is the note pitchOver read at `t`; it may be either
  // of the two. Returns { low, high } (fractional sounding MIDI numbers) or null when only one note is there.
  //
  // How: a single note has no energy between its own harmonics. The top note of a tenth has its fundamental about
  // 2.4 to 2.5 times the low note's, between the low note's 2nd and 3rd harmonics, so a peak there is another
  // string. The other way round, a note a tenth below shows at 0.4 and 0.8 of the top note's frequency, below and
  // just under its fundamental. Only what the attack ADDED counts (the level now less the level a moment before),
  // so a note left ringing from the beat before is not taken for a partner; when the note itself did not rise (the
  // same double stop plucked again while it rings) the level now is used. Octaves are not looked for: every
  // harmonic of the upper note of an octave is also a harmonic of the lower one.
  function tenthOver(x, sr, t, midi) {
    const dec = Math.max(1, Math.round(sr / 12000)), fs = sr / dec;
    const grab = (from, to) => {
      const s = Math.max(0, Math.round(from * sr)), n = Math.floor((Math.min(x.length / sr, to) - s / sr) * fs);
      if (n < 0.1 * fs) return null;
      const y = new Float64Array(n);
      for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < dec; k++) v += x[s + i * dec + k]; y[i] = v / dec; }
      return y;
    };
    const post = grab(t + 0.03, t + 0.39), pre = grab(t - 0.3, t - 0.12);
    if (!post) return null;
    const amp = (y, f) => {
      if (!y || f >= fs / 2 || f <= 0) return 0;
      const w = (2 * Math.PI * f) / fs, cw = 2 * Math.cos(w), n = y.length; let s1 = 0, s2 = 0, norm = 0;
      for (let i = 0; i < n; i++) { const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)), s0 = y[i] * h + cw * s1 - s2; s2 = s1; s1 = s0; norm += h; }
      return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - cw * s1 * s2)) / (norm / 2);
    };
    const f = 440 * Math.pow(2, (midi - 69) / 12), now = (q) => amp(post, q);
    const own = Math.max(now(f), now(2 * f), now(3 * f));
    if (own <= 0) return null;
    const fresh = Math.max(0, now(f) - amp(pre, f)) >= 0.3 * now(f) || Math.max(0, now(2 * f) - amp(pre, 2 * f)) >= 0.3 * now(2 * f);
    const added = (q) => (fresh ? Math.max(0, now(q) - amp(pre, q)) : now(q));
    const NEED = 0.15, LO = 13.4, HI = 17.6, STEP = 0.1;
    // A: the note read is the low one. Look for the top note's fundamental between this note's harmonics.
    let up = null;
    { let best = -1, at = 0, edge = 0;
      for (let s = LO; s <= HI + 1e-9; s += STEP) { const v = added(f * Math.pow(2, s / 12)); if (v > best) { best = v; at = s; } if (s < LO + 0.05 || s > HI - 0.05) edge = Math.max(edge, v); }
      if (at > LO + 0.25 && at < HI - 0.25 && best >= NEED * own && best >= 1.5 * edge) up = { semis: at, v: best / own }; }
    // B: the note read is the top one. Look for a low note's fundamental and second harmonic under it.
    let down = null;
    { let best = -1, at = 0, edge = 0;
      for (let s = LO; s <= HI + 1e-9; s += STEP) {
        const fl = f / Math.pow(2, s / 12), a1 = added(fl), a2 = added(2 * fl), v = a1 + 0.8 * a2;
        if (v > best) { best = v; at = s; } if (s < LO + 0.05 || s > HI - 0.05) edge = Math.max(edge, v);
      }
      if (at > LO + 0.25 && at < HI - 0.25 && best >= 2 * NEED * own && best >= 1.5 * edge) down = { semis: at, v: best / (2 * own) }; }
    if (up && (!down || up.v >= down.v)) return { low: midi, high: midi + up.semis };
    if (down) return { low: midi - down.semis, high: midi };
    return null;
  }

  // Where to put a note whose octave is in doubt: the octave nearest the last few notes (their average), inside the
  // range the staff shows (F1 to A4 sounding). A note read outside that range is treated as in doubt too. A note
  // whose octave is sure, or the first note of a line, stays where it was read.
  const OCT_LOW = 29, OCT_HIGH = 69;
  function placeOctave(midi, sure, recent) {
    if (midi === null || midi === undefined) return midi;
    const prev = (recent || []).filter((v) => v !== null && v !== undefined).slice(-3);
    let v = midi;
    if (prev.length && (!sure || v < OCT_LOW - 0.5 || v > OCT_HIGH + 0.5)) {
      const ref = prev.reduce((a, b) => a + b, 0) / prev.length;
      v = ref + ((((midi - ref + 6) % 12) + 12) % 12) - 6;
    }
    while (v < OCT_LOW - 0.5) v += 12;
    while (v > OCT_HIGH + 0.5) v -= 12;
    return v;
  }

  // Notes as they are played. Give it each block of input with the time of its first sample; it gives back the notes
  // that have started, once each, about a fifth of a second after the attack, read the same way as in a finished
  // take (detectOnsets, then pitchOver) over the last second and a half of sound.
  // push(data, t, wide): with `wide` the listener also looks for a second note a tenth from the one it reads (a
  // double stop) and reports it as { midi (the low note), upper }. That needs more of the note, so a note is then
  // reported about 0.4 s after it starts instead of 0.22 s.
  function liveListener(sr, sensitivity) {
    const KEEP = Math.round(sr * 1.5), LEAD = 0.3, NEED = 0.22, NEED_WIDE = 0.42;
    let buf = new Float32Array(0), t0 = 0, nextAt = -Infinity, lastDouble = -Infinity, lastPc = null;
    const pcOf = (m) => ((Math.round(m) % 12) + 12) % 12;
    const done = [];
    const clock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
    const rms = (from, to) => { const a = Math.max(0, Math.round(from * sr)), b = Math.min(buf.length, Math.round(to * sr)); let e = 0; for (let i = a; i < b; i++) e += buf[i] * buf[i]; return b > a ? Math.sqrt(e / (b - a)) : 0; };
    return {
      push(data, t, wide) {
        const keep = Math.max(0, Math.min(buf.length, KEEP - data.length)), all = new Float32Array(keep + data.length);
        all.set(buf.subarray(buf.length - keep), 0); all.set(data, keep);
        buf = all; t0 = t - keep / sr;
        const len = buf.length / sr, out = [];
        if (len < LEAD + NEED) return out;
        // This runs on the page's own thread about 23 times a second, and the analysis below is the heavy part
        // (an FFT pass over the whole buffer, then the pitch reader for each new note). Two things keep it from
        // starving the page:
        //  - Silence is not analysed. A note has to be heard over the last 0.6 s, so if nothing in that stretch
        //    reaches the level a note needs, there is nothing to find.
        //  - It never takes more than about a third of the time. After an analysis that cost c ms, the next one
        //    waits until 3c ms of sound have gone by. On a fast machine that is every block; on a slow or busy one
        //    it thins out instead of piling up behind the audio. No note is lost: the buffer holds a second and a
        //    half, and a note stays in reach for over a second.
        if (t < nextAt) return out;
        let loud = 0; for (let i = Math.max(0, buf.length - Math.round(sr * 0.6)); i < buf.length; i += 2) { const v = buf[i] < 0 ? -buf[i] : buf[i]; if (v > loud) loud = v; }
        if (loud < 0.004) return out;
        const began = clock();
        for (const on of detectOnsets(buf, sr, sensitivity)) {
          if (on < LEAD || on > len - (wide ? NEED_WIDE : NEED)) continue; // needs sound before it and enough of the note after it
          const abs = t0 + on;
          if (done.some((d) => Math.abs(d - abs) < 0.09)) continue;
          if (abs - lastDouble < 0.3 && abs > lastDouble) { done.push(abs); continue; } // the second string of a double stop already reported
          done.push(abs); if (done.length > 16) done.shift();
          // A real attack is louder than what came just before it. A wobble inside a note that is dying away is not.
          const after = rms(on + 0.02, on + 0.12), before = rms(on - 0.045, on - 0.01);
          if (after < 0.004 || after < before * 1.25) continue;
          const p = pitchOver(buf, sr, on, on + 0.19);
          if (!p || p.conf < (wide ? 0.25 : 0.4)) continue;
          const two = wide ? tenthOver(buf, sr, on, p.midi) : null;
          // The note just reported, still sounding, and heard again: a string left ringing swells when a finger
          // shifts on it or the hand moves, and that is not a new note. Plucking it again more than doubles its
          // level (the ring has died back, or the finger stopped it first); a swell does not.
          if (before >= 0.004 && pcOf(two ? two.low : p.midi) === lastPc && after < before * 2.2) continue;
          if (two) { lastDouble = abs; lastPc = pcOf(two.low); out.push({ t: abs, midi: two.low, upper: two.high, octSure: true }); }
          else if (p.conf >= 0.4) { lastPc = pcOf(p.midi); out.push({ t: abs, midi: p.midi, octSure: p.octSure }); }
        }
        nextAt = t + (3 * (clock() - began)) / 1000 - data.length / sr;
        return out;
      },
    };
  }

  // expected: [{ index, t, dur, beforeRest, root }] sorted by t;
  // played: [{ t, end, midi|null }] sorted by t (end = release, may be null).
  // Times are AudioContext seconds, already latency-corrected.
  // Length: a note must sound for at least opts.minHold of its written value,
  // and must not ring on into a following rest.
  function grade(expected, played, opts) {
    const tol = opts.tolMs / 1000;
    const maxWin = Math.min(0.3, opts.beatSec * 0.5);
    const used = new Array(played.length).fill(false);
    const results = [];
    for (let i = 0; i < expected.length; i++) {
      const ex = expected[i];
      const before = i > 0 ? (ex.t - expected[i - 1].t) / 2 : maxWin;
      const after = i < expected.length - 1 ? (expected[i + 1].t - ex.t) / 2 : maxWin;
      const lo = ex.t - Math.min(maxWin, before);
      const hi = ex.t + Math.min(maxWin, after);
      let best = -1;
      for (let j = 0; j < played.length; j++) {
        const p = played[j];
        if (used[j] || p.t < lo || p.t >= hi) continue;
        if (best < 0 || Math.abs(p.t - ex.t) < Math.abs(played[best].t - ex.t)) best = j;
      }
      if (best < 0) { results.push({ index: ex.index, status: 'miss', root: ex.root }); continue; }
      used[best] = true;
      const off = played[best].t - ex.t;
      const status = Math.abs(off) <= tol ? 'hit' : off < 0 ? 'early' : 'late';
      const midi = played[best].midi;
      const pc = midi === null || midi === undefined ? null : ((Math.round(midi) % 12) + 12) % 12;
      let len = null, held = null;
      const { end, faded } = played[best];
      // Very short values (fast 16ths) are too short to judge a release reliably.
      if (opts.checkLength && end !== null && end !== undefined && ex.dur >= 0.2) {
        held = (end - ex.t) / ex.dur;
        // A note that faded out on its own wasn't audibly let go: not "short".
        if (held < opts.minHold && !faded) len = 'short';
        else if (ex.beforeRest && end > ex.t + ex.dur + Math.max(0.12, 0.25 * ex.dur)) len = 'long';
        else len = 'ok';
      }
      results.push({
        two: played[best].two || null, // a tenth heard at this attack: { low, high }, sounding pitch (see tenthOver)
        index: ex.index, status, off, offbeat: !!ex.offbeat, root: ex.root, playedPc: pc, playedMidi: midi === null || midi === undefined ? null : midi, len, held, playedEnd: end,
        rootOk: !opts.checkPitch || ex.root === null || pc === null ? null : pc === ex.root,
      });
    }
    const first = expected.length ? expected[0].t - maxWin : 0;
    const last = opts.endT + maxWin;
    const extras = played.filter((p, j) => !used[j] && p.t >= first && p.t <= last).map((p) => ({ t: p.t, end: p.end }));

    const n = results.length;
    const hits = results.filter((r) => r.status === 'hit').length;
    const near = results.filter((r) => r.status === 'early' || r.status === 'late').length;
    const misses = n - hits - near;
    const offs = results.filter((r) => r.off !== undefined).map((r) => r.off * 1000);
    const mean = offs.length ? offs.reduce((a, b) => a + b, 0) / offs.length : 0;
    const sd = offs.length ? Math.sqrt(offs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / offs.length) : 0;
    const pitched = results.filter((r) => typeof r.rootOk === 'boolean');
    const rootsRight = pitched.filter((r) => r.rootOk).length;
    const lengthed = results.filter((r) => r.len);
    const short = lengthed.filter((r) => r.len === 'short').length;
    const long = lengthed.filter((r) => r.len === 'long').length;
    // A wrongly held note earns half the credit its timing would.
    const credit = results.reduce((a, r) => {
      const c = r.status === 'hit' ? 1 : r.status === 'miss' ? 0 : 0.5;
      return a + (r.len === 'short' || r.len === 'long' ? c / 2 : c);
    }, 0);
    const score = n ? Math.max(0, Math.round((100 * (credit - 0.25 * extras.length)) / n)) : 0;
    return {
      results, extras, score, hits, near, misses, total: n, mean, sd,
      rootsChecked: pitched.length, rootsRight,
      lengthChecked: lengthed.length, short, long,
    };
  }

  RP.analysis = { detectOnsets, noteEnds, pitchAt, pitchOver, tenthOver, placeOctave, liveListener, grade };
})(window.RP = window.RP || {});
