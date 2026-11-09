// Builds rhythm-practice/songs.js from the iRealPro playlist in song-practice.
// Usage: node tools/build-songs.js ../song-practice/songs/Songs.html songs.js
// Parsing and form expansion below are copied from song-practice/app.js.
'use strict';
// ===== iReal Pro unscramble =====
// Algorithm from https://github.com/pianosnake/ireal-reader (MIT)
function unscrambleIReal(s) {
  let r = '', p;
  while (s.length > 50) {
    p = s.substring(0, 50);
    s = s.substring(50);
    if (s.length < 2) r += p;
    else r += obfusc50(p);
  }
  return r + s;
}
function obfusc50(s) {
  const a = s.split('');
  for (let i = 0; i < 5; i++) { a[49 - i] = s[i]; a[i] = s[49 - i]; }
  for (let i = 10; i < 24; i++) { a[49 - i] = s[i]; a[i] = s[49 - i]; }
  return a.join('');
}

// ===== Song parser =====
// Parses an iRealPro song URL (irealb://...) into structured data.
function parseIRealSong(url) {
  const decoded = decodeURIComponent(url.replace(/^irealb:\/\//, ''));
  const parts = decoded.split('=');
  // title=composer==style=key=??=body=style=bpm=repeats
  const title = parts[0];
  const composer = parts[1];
  const style = parts[3];
  const key = parts[4];
  const bodyRaw = parts[6] || '';
  const styleFull = parts[7];
  const bpm = parseInt(parts[8] || '120', 10) || 120;
  const repeats = parseInt(parts[9] || '1', 10) || 1;

  // Strip prefix "1r34LbKcu7" (v2 obfuscator marker)
  let body = bodyRaw;
  if (body.startsWith('1r34LbKcu7')) body = body.substring(10);
  body = unscrambleIReal(body);

  return { title, composer, style, key, bpm, repeats, body, styleFull };
}

// ===== Token parser =====
// Produces a flat sequence of "cells" (4-beat slots) for display AND playback.
// Also tracks navigation markers (segno/coda/fine/DC/DS) for expansion.
function tokenize(body) {
  // Strip iRealPro alternate-chord groups (chords in parentheses). They're
  // meant to be shown as small substitute chords above the main one — for
  // this app we only use the main chords.
  body = body.replace(/\([^()]*\)/g, '');
  // returns array of tokens
  const tokens = [];
  let i = 0;
  const rules = [
    [/^\{/, 'repeatStart'],
    [/^\}/, 'repeatEnd'],
    [/^\[/, 'doubleStart'],
    [/^\]/, 'doubleEnd'],
    [/^\|/, 'bar'],
    [/^LZ/, 'bar'],
    [/^Z/, 'finalBar'],
    [/^\*([A-Za-z])/, 'section'], // *A, *B
    [/^T(\d\d)/, 'timesig'],
    [/^N(\d)/, 'ending'],
    [/^S/, 'segno'],
    [/^Q/, 'coda'],
    [/^U/, 'endMarker'],
    [/^<(.*?)>/, 'comment'],
    [/^XyQ/, 'space'],
    [/^Kcl/, 'kcl'], // repeat measure, new measure
    [/^x/, 'xrepeat'], // repeat prev measure in-place
    [/^r/, 'rrepeat'], // repeat prev 2 measures
    [/^Y+/, 'spacer'],
    [/^n/, 'nc'], // No Chord
    [/^p/, 'pause'],
    [/^,/, 'comma'],
    // chord: root [quality] [extensions] [alterations] [sus] [/bass]
    // Quality section uses `*` (not `?`) so stacked markers like "-^"
    // for min-maj7 (iRealPro's encoding of Cm(maj7) = "C-^7") are
    // consumed together. Without the star, the "-" was matched and
    // the "^7" was left as unparseable garbage, so Cm(maj7) rendered
    // as plain "Cm" and was treated as pure minor for scale picking.
    [/^([A-GW])((?:[#b])?(?:\^|\-|h|o|\+|sus)*(?:\d+(?:sus)?)?(?:(?:[#b])\d+)*(?:sus\d?)?)(\/([A-G][#b]?))?/, 'chord'],
  ];
  let s = body;
  let guard = 0;
  while (s.length && guard++ < 20000) {
    let matched = false;
    for (const [re, type] of rules) {
      const m = s.match(re);
      if (m) {
        tokens.push({ type, text: m[0], m });
        s = s.substring(m[0].length);
        matched = true;
        break;
      }
    }
    if (!matched) {
      // skip unknown char (usually whitespace)
      s = s.substring(1);
    }
  }
  return tokens;
}

// Build "bars" for display. Each bar: { chords:[], leftBar, rightBar, section, ending, markers:[] }
function buildBars(tokens) {
  const bars = [];
  let cur = null;
  let pendingLeft = null;
  let pendingSection = null;
  let pendingEnding = null;
  let pendingMarkers = [];
  let pendingTimesig = null;
  let lastChord = null;
  let timesig = null;

  function startBar() {
    if (cur) bars.push(cur);
    cur = { chords: [], leftBar: pendingLeft || 'single', rightBar: 'single',
            section: pendingSection, ending: pendingEnding,
            markers: pendingMarkers, timesig: pendingTimesig };
    pendingLeft = null; pendingSection = null; pendingEnding = null; pendingMarkers = []; pendingTimesig = null;
  }
  function endBar(type) {
    if (cur) { cur.rightBar = type; bars.push(cur); cur = null; }
    // A strong closing barline (repeat/double/final) can arrive after Kcl
    // already pushed the last bar — in that case stamp it onto that bar.
    else if (bars.length > 0 && type !== 'single' && bars[bars.length - 1].rightBar === 'single') {
      bars[bars.length - 1].rightBar = type;
    }
  }

  for (const t of tokens) {
    switch (t.type) {
      case 'timesig':
        timesig = t.m[1];
        if (!cur) pendingTimesig = timesig; else cur.timesig = timesig;
        break;
      case 'repeatStart':
        endBar('single'); pendingLeft = 'repeatStart';
        break;
      case 'repeatEnd':
        endBar('repeatEnd');
        break;
      case 'doubleStart':
        endBar('single'); pendingLeft = 'double';
        break;
      case 'doubleEnd':
        endBar('double');
        break;
      case 'bar':
        endBar('single');
        break;
      case 'finalBar':
        endBar('final');
        break;
      case 'section':
        if (!cur) pendingSection = t.m[1]; else cur.section = t.m[1];
        break;
      case 'ending':
        if (!cur) pendingEnding = t.m[1]; else cur.ending = t.m[1];
        break;
      case 'segno':
      case 'coda':
      case 'endMarker':
      case 'comment': {
        // Attach the marker to the current bar if one is open; otherwise
        // stamp it onto the last completed bar (avoids inventing an empty
        // placeholder bar just to hold a stray <Fine>/<D.C.>/coda marker
        // between a Kcl/barline and a trailing `Z`).
        const marker = t.type === 'comment'
          ? { type: 'comment', text: t.m[1] }
          : { type: t.type };
        if (cur) {
          cur.markers.push(marker);
        } else if (bars.length > 0) {
          bars[bars.length - 1].markers.push(marker);
        } else {
          startBar();
          cur.markers.push(marker);
        }
        break;
      }
      case 'space':
        // empty beat — placeholder
        break;
      case 'spacer':
        break;
      case 'nc':
        if (!cur) startBar();
        cur.chords.push({ nc: true });
        break;
      case 'pause':
        if (!cur) startBar();
        cur.chords.push({ slash: true });
        break;
      case 'xrepeat':
        // 'x' repeats previous measure inside CURRENT measure
        if (!cur) startBar();
        cur.repeatPrev = 1;
        break;
      case 'kcl':
        // Kcl = close current bar, then emit a new bar that's a repeat of it
        endBar('single');
        startBar();
        cur.repeatPrev = 1;
        endBar('single');
        break;
      case 'rrepeat':
        // 'r' = repeat previous two measures. Close current, emit two repeat bars.
        endBar('single');
        startBar(); cur.repeatPrev = 2; endBar('single');
        startBar(); cur.repeatPrev = 2; endBar('single');
        break;
      case 'chord': {
        if (!cur) startBar();
        let root = t.m[1], rest = t.m[2] || '', bass = t.m[4] || null;
        if (root === 'W' && lastChord) {
          root = lastChord.root; rest = lastChord.rest;
        } else {
          lastChord = { root, rest };
        }
        cur.chords.push({ root, rest, bass });
        break;
      }
      case 'comma':
        break;
      default: break;
    }
  }
  if (cur) bars.push(cur);
  // Filter zero-chord bars that were created only by marker-holding (keep if holding markers)
  return { bars, timesig: timesig || '44' };
}

// Expand simple repeats and D.C./D.S. al Coda into a flat playback
// sequence of bars. "D.C. al Fine" is NOT handled here — it's
// already flattened at load time by expandDCAlFine() so the bars
// passed in literally include the ABA structure.
function expandForPlayback(bars) {
  let coda = -1, segno = -1;
  bars.forEach((b, i) => {
    if (b.markers.some(m => m.type === 'coda')) coda = i;
    if (b.markers.some(m => m.type === 'segno')) segno = i;
  });

  const out = [];
  let dcAlCoda = false, dsAlCoda = false;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];

    b.markers.forEach(m => {
      if (m.type !== 'comment') return;
      const t = (m.text || '').toLowerCase();
      if (t.includes('d.c. al coda') || t.includes('dc al coda')) dcAlCoda = true;
      if (t.includes('d.s. al coda') || t.includes('ds al coda')) dsAlCoda = true;
    });

    out.push({ bar: b, idx: i });

    if (b.rightBar === 'repeatEnd') {
      // Simple repeat once
      const startBar = bars.findIndex((x, idx) => idx <= i && x.leftBar === 'repeatStart');
      const s = startBar < 0 ? 0 : startBar;
      for (let j = s; j <= i; j++) out.push({ bar: bars[j], idx: j });
    }

    // D.C. / D.S. al Coda fire mid-loop: the coda tail at the end
    // of the chart is the branch target for the post-jump "al Coda"
    // leg, not part of the linear first pass.
    if (dcAlCoda && coda >= 0) {
      for (let j = 0; j < coda; j++) out.push({ bar: bars[j], idx: j });
      for (let j = coda; j < bars.length; j++) out.push({ bar: bars[j], idx: j });
      dcAlCoda = false;
      return out;
    }
    if (dsAlCoda && segno >= 0 && coda >= 0) {
      for (let j = segno; j < coda; j++) out.push({ bar: bars[j], idx: j });
      for (let j = coda; j < bars.length; j++) out.push({ bar: bars[j], idx: j });
      dsAlCoda = false;
      return out;
    }
  }

  return out;
}

function extractAllIrealURLs(text) {
  const urls = [];
  const re = /irealb:\/\/[^"'<>\s]+/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    // A single iRealPro "playlist" link stores every song in one URL,
    // separated by "===". Split them back into individual songs.
    const body = m[0].replace(/^irealb:\/\//, '');
    for (const part of body.split('===')) {
      if (part.trim().length) urls.push('irealb://' + part);
    }
  }
  return urls;
}

// Expand a "D.C. al Fine" chart into ABA bars in place. After this
// runs, the score literally contains section A a second time (from
// bar 0 up to and including the Fine bar) appended to the end —
// so the renderer shows ABA and the exercise generators produce
// fresh notes for the second A pass (their running state —
// direction, last pitch, enclosure — continues naturally through
// the repeat instead of restarting from bar 0's starting conditions).
// Called AFTER expandIRealRepeats so {…} first/second-ending
// brackets are already flat.
function expandDCAlFine(bars) {
  const FINE_ONLY_RE = /^\s*fine\s*\.?\s*$/i;
  let fineIdx = -1;
  let hasDCAlFine = false;
  bars.forEach((b, i) => {
    (b.markers || []).forEach(m => {
      if (m.type !== 'comment') return;
      const text = (m.text || '').trim();
      if (FINE_ONLY_RE.test(text)) fineIdx = i;
      const lc = text.toLowerCase();
      if (lc.includes('d.c. al fine') || lc.includes('dc al fine')) hasDCAlFine = true;
    });
  });
  if (!hasDCAlFine || fineIdx < 0) return bars;
  const out = bars.slice();
  for (let j = 0; j <= fineIdx; j++) out.push(bars[j]);
  return out;
}

// Expand a "D.C. al 2nd ending" chart in place. Runs AFTER
// expandIRealRepeats so the N1/N2 markers survive on the bars that
// carried them (ending === "1" / ending === "2"). On the D.C. the
// player returns to bar 0, plays the COMMON bars of the first
// repeat group (i.e. up to but not including the first N1 bar),
// then jumps straight to the second ending (N2) — skipping N1.
//
// Canonical use: AABA charts like Alice in Wonderland where the B
// section's last bar is marked "D.C. al 2nd ending" and the N2
// bars (which often carry Fine) form the final A's tail.
//
// Algorithm:
//   1. Require a D.C.-al-2nd-ending marker somewhere in `bars`.
//   2. Find the FIRST N1 bar — everything before it is "common".
//   3. Collect consecutive N2 bars. If a Fine marker sits inside
//      the N2 range, trim the append to include it and stop.
//   4. Append `bars[0..firstN1-1] + n2Trimmed` to the output.
function expandDCAl2ndEnding(bars) {
  let hasDCAl2nd = false;
  bars.forEach(b => {
    (b.markers || []).forEach(m => {
      if (m.type !== 'comment') return;
      const lc = (m.text || '').toLowerCase();
      if (lc.includes('d.c. al 2nd ending') || lc.includes('dc al 2nd ending')) {
        hasDCAl2nd = true;
      }
    });
  });
  if (!hasDCAl2nd) return bars;

  // N1 (first ending) range: from the first bar tagged ending==1
  // to the last one. Loose equality because the parser stores
  // `ending` as a string ("1"/"2") while callers think in numbers.
  let firstN1Idx = -1, lastN1Idx = -1;
  for (let i = 0; i < bars.length; i++) {
    if (bars[i].ending == 1) {
      if (firstN1Idx < 0) firstN1Idx = i;
      lastN1Idx = i;
    }
  }
  // N2 (second ending) starts at the first bar tagged ending==2.
  // Its length matches N1 — iReal's expandIRealRepeats uses the
  // same convention, because Kcl / repeat-prev bars inside N2
  // don't carry the ending tag of their own.
  let firstN2Idx = -1;
  for (let i = 0; i < bars.length; i++) {
    if (bars[i].ending == 2) { firstN2Idx = i; break; }
  }
  if (firstN1Idx < 0 || firstN2Idx < 0) return bars;

  const n1Length = lastN1Idx - firstN1Idx + 1;
  const n2EndIdx = Math.min(firstN2Idx + n1Length - 1, bars.length - 1);

  // If a Fine marker sits inside the N2 range, cap the appended
  // second ending at that bar. Otherwise include every N2 bar.
  const FINE_RE = /^\s*fine\s*\.?\s*$/i;
  let effN2End = n2EndIdx;
  for (let k = firstN2Idx; k <= n2EndIdx; k++) {
    const b = bars[k];
    const hasFine = (b.markers || []).some(m =>
      m.type === 'comment' && FINE_RE.test((m.text || '').trim())
    );
    if (hasFine) { effN2End = k; break; }
  }

  const out = bars.slice();
  // Common bars 0..firstN1-1.
  for (let j = 0; j < firstN1Idx; j++) out.push(bars[j]);
  // Then N2 from its first bar up to (and including) the Fine bar.
  for (let k = firstN2Idx; k <= effN2End; k++) out.push(bars[k]);
  return out;
}

// Expand a "D.C. al 3rd Ending" chart. Runs AFTER expandIRealRepeats
// so the N1 / N3 markers survive on the bars that carried them.
// Canonical use: AABA charts that already have an N1/N2 pair inside
// the A section (so the first two A passes use first / second
// endings via the internal repeat), then close the B section with
// a "D.C. al 3rd ending" comment. The N3 bars are written at the
// tail of the chart — without this pass they'd play directly after
// B with no trip back through the form first.
//
// Without a Song is the canonical example: the chart shows A (N1),
// A (N2), B, then "D.C. al 3rd Ending" pointing back to the top of
// A, finishing with the N3 ending (E♭6 | Cm7 | Fm7 | B♭7).
//
// Algorithm:
//   1. Require a D.C.-al-3rd-ending marker somewhere in `bars`.
//   2. Find the N1 range to identify the A section's common bars
//      (0..firstN1-1) AND to derive the N3 length (matches N1's).
//   3. Find the first N3 bar.
//   4. SPLICE the A common bars in BEFORE the first N3 bar, so the
//      play order becomes A(N1) → A(N2) → B → A common → N3.
//   5. Tag every bar in the N3 range with ending='3' so the renderer
//      paints the "3rd Ending" bracket across the whole group (the
//      parser only marks the FIRST N3 bar — same convention as N1
//      and N2 — and the existing expand passes rely on the run-of-
//      bars tagging downstream).
function expandDCAl3rdEnding(bars) {
  let hasDCAl3rd = false;
  bars.forEach(b => {
    (b.markers || []).forEach(m => {
      if (m.type !== 'comment') return;
      const lc = (m.text || '').toLowerCase();
      if (lc.includes('d.c. al 3rd ending') || lc.includes('dc al 3rd ending')) {
        hasDCAl3rd = true;
      }
    });
  });
  if (!hasDCAl3rd) return bars;

  // N1 range: first bar tagged ending==1 through the last consecutive
  // one. Loose equality because the parser stores `ending` as a
  // string ("1") while callers think in numbers.
  let firstN1Idx = -1, lastN1Idx = -1;
  for (let i = 0; i < bars.length; i++) {
    if (bars[i].ending == 1) {
      if (firstN1Idx < 0) firstN1Idx = i;
      lastN1Idx = i;
    }
  }
  // N3 starts at the first bar tagged ending==3. Length matches N1's
  // (same convention used by iReal's repeat expander for N2).
  let firstN3Idx = -1;
  for (let i = 0; i < bars.length; i++) {
    if (bars[i].ending == 3) { firstN3Idx = i; break; }
  }
  if (firstN1Idx < 0 || firstN3Idx < 0) return bars;

  const n1Length = lastN1Idx - firstN1Idx + 1;
  const n3EndIdx = Math.min(firstN3Idx + n1Length - 1, bars.length - 1);

  const out = [];
  // Everything up to (but not including) the first N3 bar passes through.
  for (let i = 0; i < firstN3Idx; i++) out.push(bars[i]);
  // Then the A common bars (0..firstN1-1) — the D.C. trip back.
  for (let j = 0; j < firstN1Idx; j++) {
    const b = { ...bars[j], markers: bars[j].markers ? [...bars[j].markers] : [] };
    out.push(b);
  }
  // Then the N3 bars, every one tagged ending='3'.
  for (let k = firstN3Idx; k <= n3EndIdx; k++) {
    const b = { ...bars[k], markers: bars[k].markers ? [...bars[k].markers] : [] };
    b.ending = '3';
    out.push(b);
  }
  // Any trailing bars beyond the N3 range stay where they were.
  for (let k = n3EndIdx + 1; k < bars.length; k++) out.push(bars[k]);
  return out;
}

// Some iRealPro charts use a `}` (repeatEnd) WITHOUT an explicit
// `{` (repeatStart) — the convention is that the repeat goes back
// to the start of the current section (`*A`, `*B`, …) or to the
// song's first bar if no section marker has been seen yet. Almost
// Like Being In Love is one such chart: its A section has N1/N2
// endings closed by `}` but no opening `{`, so the repeater needs
// to infer that the repeat starts at bar 0.
//
// Walk the bars left-to-right. Track the most recent section
// marker (or 0). When a `repeatEnd` arrives without an active
// `repeatStart`, promote the section-start bar's left barline to
// `repeatStart` so expandIRealRepeats handles it the same way as
// an explicit `{...}`. Explicit `{` bars set the active marker;
// the active marker clears when a matching `}` is consumed, so
// multiple non-overlapping repeats in the same song still work.
function inferImplicitRepeats(bars) {
  const out = bars.map(b => ({ ...b, markers: b.markers ? [...b.markers] : [] }));
  let sectionStart = 0;
  let activeRepeatStart = -1;
  for (let i = 0; i < out.length; i++) {
    if (out[i].section) sectionStart = i;
    if (out[i].leftBar === 'repeatStart') activeRepeatStart = i;
    if (out[i].rightBar === 'repeatEnd') {
      if (activeRepeatStart < 0) {
        const startIdx = Math.min(sectionStart, i);
        if (out[startIdx] && out[startIdx].leftBar !== 'repeatStart') {
          out[startIdx].leftBar = 'repeatStart';
        }
      }
      activeRepeatStart = -1;
    }
  }
  return out;
}

// Expand iReal Pro repeat markers ({ ... }) into two literal copies of the
// bars so the chord sequence shows twice and the quarter-note walker can
// continue through the second pass with different notes. Non-repeated bars
// pass through unchanged.
function expandIRealRepeats(bars) {
  const out = [];
  let i = 0;
  const stripRepeatBarlines = (src) => {
    const b = { ...src, markers: src.markers ? [...src.markers] : [] };
    if (b.leftBar === 'repeatStart') b.leftBar = 'single';
    if (b.rightBar === 'repeatEnd') b.rightBar = 'single';
    return b;
  };
  const endingMatches = (b, n) => b && (b.ending == n); // == intentional (string vs number)
  while (i < bars.length) {
    if (bars[i].leftBar === 'repeatStart') {
      let j = i;
      while (j < bars.length && bars[j].rightBar !== 'repeatEnd') j++;
      if (j < bars.length) {
        // Look for an N1 bar inside [i, j] — marks the split between
        // "common" bars and the first-ending bars.
        let n1Start = -1;
        for (let k = i; k <= j; k++) {
          if (endingMatches(bars[k], 1)) { n1Start = k; break; }
        }
        // And an N2 bar just after the repeatEnd — the second-ending.
        let n2Start = -1, n2End = -1;
        for (let k = j + 1; k < bars.length; k++) {
          // rhythm-practice fix: a second ending never lies past the next repeat block.
          if (bars[k].leftBar === 'repeatStart') break;
          if (endingMatches(bars[k], 2)) {
            n2Start = k;
            // N2 runs for the same number of bars as N1 (standard iReal
            // layout); if there's no N1, extend until the next section
            // boundary or a strong barline.
            const n1Length = n1Start >= 0 ? (j - n1Start + 1) : 0;
            if (n1Length > 0) {
              n2End = Math.min(n2Start + n1Length - 1, bars.length - 1);
            } else {
              n2End = n2Start;
              while (n2End + 1 < bars.length
                     && !bars[n2End + 1].section
                     && !bars[n2End + 1].ending
                     && bars[n2End + 1].leftBar !== 'repeatStart'
                     && bars[n2End].rightBar !== 'final'
                     && bars[n2End].rightBar !== 'double') {
                n2End++;
              }
            }
            break;
          }
        }

        // First pass: common bars plus N1 ending (bars i..j). Tag
        // EVERY bar in the N1 range with `ending = '1'` — iReal only
        // stores the marker on the first bar of the group, but later
        // passes (e.g. expandDCAl2ndEnding) need to know the full
        // extent. Kcl / repeat-prev bars inside the group otherwise
        // look untagged and get missed.
        for (let k = i; k <= j; k++) {
          const b = stripRepeatBarlines(bars[k]);
          if (n1Start >= 0 && k >= n1Start) b.ending = '1';
          out.push(b);
        }
        // Second pass: common bars, then jump to N2 (skipping N1).
        const commonEnd = n1Start >= 0 ? n1Start - 1 : j;
        for (let k = i; k <= commonEnd; k++) out.push(stripRepeatBarlines(bars[k]));
        if (n2Start >= 0) {
          for (let k = n2Start; k <= n2End; k++) {
            const b = stripRepeatBarlines(bars[k]);
            b.ending = '2';
            out.push(b);
          }
          i = n2End + 1;
        } else {
          i = j + 1;
        }
        continue;
      }
    }
    out.push(bars[i]);
    i++;
  }
  return out;
}

// ---------------------------------------------------------------------------
// rhythm-practice specific: navigation, chord timing and output.

const fs = require('fs');

// D.C./D.S. al Coda: play to the "To Coda" sign (first Q), jump to the coda
// (last Q). Charts with a single Q fall back to song-practice's behaviour.
function expandNavigation(bars) {
  const codas = [], segnos = [];
  bars.forEach((b, i) => {
    if (b.markers.some((m) => m.type === 'coda')) codas.push(i);
    if (b.markers.some((m) => m.type === 'segno')) segnos.push(i);
  });
  for (let i = 0; i < bars.length; i++) {
    for (const m of bars[i].markers) {
      if (m.type !== 'comment') continue;
      const t = (m.text || '').toLowerCase().replace(/\s+/g, ' ');
      const dc = /d\.? ?c\.? al coda/.test(t);
      const ds = /d\.? ?s\.? al coda/.test(t);
      if ((!dc && !ds) || !codas.length) continue;
      const from = ds && segnos.length ? segnos[0] : 0;
      const toCoda = codas.length > 1 ? codas[0] : -1;
      const codaStart = codas[codas.length - 1];
      const out = bars.slice(0, i + 1);
      if (toCoda >= from && toCoda < codaStart) {
        out.push(...bars.slice(from, toCoda + 1), ...bars.slice(codaStart));
      } else {
        out.push(...bars.slice(from, codaStart), ...bars.slice(codaStart));
      }
      return out;
    }
  }
  return bars;
}

const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const fancy = (s) => s.replace(/b/g, '♭').replace(/#/g, '♯');
function displayRest(rest) {
  return rest.replace(/\^/g, '△').replace(/-/g, 'm').replace(/h/g, 'ø').replace(/o/g, '°')
    .replace(/b/g, '♭').replace(/#/g, '♯');
}

// Chord-tone intervals (above the root) for playback: 3rd, 5th, 7th/6th.
function chordTones(q) {
  let third = 4, fifth = 7, seventh = null;
  if (/^-/.test(q)) third = 3;
  if (/^h/.test(q)) { third = 3; fifth = 6; seventh = 10; }
  if (/^o/.test(q)) { third = 3; fifth = 6; if (/7/.test(q)) seventh = 9; }
  if (/^\+/.test(q)) fifth = 8;
  if (/sus/.test(q)) third = 5;
  if (/\^/.test(q)) seventh = 11;
  else if (seventh === null && /(7|9|11|13)/.test(q)) seventh = 10;
  if (seventh === null && /6/.test(q)) seventh = 9;
  if (/b5/.test(q)) fifth = 6;
  if (/#5/.test(q)) fifth = 8;
  return seventh === null ? [third, fifth] : [third, fifth, seventh];
}

function chordInfo(ch) {
  if (ch.nc) return { d: 'N.C.', pc: null, tones: [] };
  let rest = ch.rest || '';
  let pc = LETTER_PC[ch.root];
  const acc = rest.match(/^[#b]/);
  if (acc) { pc += acc[0] === '#' ? 1 : -1; rest = rest.slice(1); }
  return {
    d: fancy(ch.root + (acc ? acc[0] : '')) + displayRest(rest) + (ch.bass ? '/' + fancy(ch.bass) : ''),
    pc: (pc + 12) % 12,
    tones: chordTones(rest),
  };
}

// iRealPro spreads a bar's cells evenly, earlier cells absorbing extra beats.
function cellStarts(n, beats) {
  const base = Math.floor(beats / n), extra = beats - base * n;
  const out = [];
  let s = 0;
  for (let i = 0; i < n; i++) { out.push(s); s += i < extra ? base + 1 : base; }
  return out;
}

const METER_OF = { 44: '4/4', 34: '3/4', 24: '2/4', 68: '6/8', 54: '5/4', 64: '6/4', 22: '4/4', 12: '4/4' };

function convert(url) {
  const s = parseIRealSong(url);
  let { bars, timesig } = buildBars(tokenize(s.body));
  bars = inferImplicitRepeats(bars);
  bars = expandIRealRepeats(bars);
  bars = expandDCAlFine(bars);
  bars = expandDCAl2ndEnding(bars);
  bars = expandDCAl3rdEnding(bars);
  bars = expandNavigation(bars);

  const firstTs = (bars.find((b) => b.timesig) || {}).timesig || timesig;
  const meter = METER_OF[firstTs] || '4/4';
  const beats = { '4/4': 4, '3/4': 3, '2/4': 2, '6/8': 2, '5/4': 5, '6/4': 6 }[meter];
  const out = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    let cells = b.chords;
    // Kcl / x / r: repeat the bar(s) before, as already resolved.
    if (!cells.some((c) => c.root || c.nc) && b.repeatPrev && out.length >= b.repeatPrev) {
      out.push({ sec: b.section || undefined, ch: out[out.length - b.repeatPrev].ch });
      continue;
    }
    const starts = cellStarts(Math.max(1, cells.length), beats);
    const ch = [];
    cells.forEach((c, k) => {
      if (c.slash) return;
      const info = chordInfo(c);
      ch.push([starts[k], info.d, info.pc, info.tones]);
    });
    const bar = { ch };
    if (b.section) bar.sec = b.section;
    out.push(bar);
  }
  // Drop a trailing bar that only held markers.
  while (out.length && !out[out.length - 1].ch.length && out.length > 1 && !bars[out.length - 1].repeatPrev) out.pop();
  return { title: s.title.trim(), composer: (s.composer || '').trim(), key: (s.key || '').trim(),
    style: (s.style || '').trim(), meter, bars: out };
}

const [IN, OUT] = process.argv.slice(2);
const urls = extractAllIrealURLs(fs.readFileSync(IN, 'utf8'));
const songs = [];
for (const url of urls) {
  try {
    const song = convert(url);
    if (song.bars.length && song.bars.some((b) => b.ch.length)) songs.push(song);
  } catch (e) {
    console.error('Skipped a song:', e.message);
  }
}
songs.sort((a, b) => a.title.localeCompare(b.title));
fs.writeFileSync(OUT, '// Generated by tools/build-songs.js — do not edit.\nwindow.RP_SONGS = ' + JSON.stringify(songs) + ';\n');
const meters = {};
songs.forEach((s) => { meters[s.meter] = (meters[s.meter] || 0) + 1; });
console.log(`${songs.length} songs → ${OUT}`, meters);
console.log('Bars: min', Math.min(...songs.map((s) => s.bars.length)), 'max', Math.max(...songs.map((s) => s.bars.length)));
console.log('Max chords in a bar:', Math.max(...songs.flatMap((s) => s.bars.map((b) => b.ch.length))));
