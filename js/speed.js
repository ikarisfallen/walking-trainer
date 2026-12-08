// Answer speed: in step mode, how long each note took to answer, kept as running totals in this browser.
//
// Every timed answer is filed under four things: the chord's root, the chord's quality, the kind of answer the
// drill asked for (the rule in that box) and where the beat sits:
//   on    the first beat of a chord
//   in    a later beat of the same chord
//   into  a beat whose rule looks ahead (a half step into the next note, an approach to the target). These are
//         filed under the chord of the note being approached, not the chord sounding: being slow to find the note
//         above the third of G7 is being slow at G7, even though Dm7 is still sounding.
// speed.html shows the totals. Nothing here touches the page unless render() is called.
(function (RP) {
  'use strict';
  const STORE = 'walking-trainer:answers';
  const LIMIT_MS = 20000; // longer than this and you were doing something else: not counted
  const PLACES = [['on', 'On the chord', 'the first beat of a chord'], ['in', 'Within the chord', 'a later beat of the same chord'], ['into', 'Leading into the chord', 'an approach note, filed under the chord it leads to']];
  const SHORT = { d10: 'root + 10th', ctu: 'chord tone above', ctd: 'chord tone below', tru: 'triad above', trd: 'triad below', lsu: 'scale step up', lsd: 'scale step down', lhu: '½ up', lhd: '½ down', 1: 'root', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th', 6: '6th', 7: '7th', tone: 'chord tone', triad: '1 3 5', tonen: 'chord tone, no repeat', triadn: '1 3 5, no repeat', near: 'nearest 1 3 5', nearc: 'nearest tone', betw: 'tone between', betwt: 'triad between', chrom: '½ into next', above: '½ above next', below: '½ below next', tu1: 'step above', td1: 'step below', tu2: '2 steps above', td2: '2 steps below', tca: '½ above target', tcb: '½ below target', tch: '½ above or below target', ts1: 'step above or below', ts2: '2 steps above or below', tap: 'any approach (removed)' };
  const ORDER = Object.keys(SHORT);
  const ROOTS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  // "E♭△7" → { root: 'E♭', quality: '△7' }; a slash bass is dropped. null when there is no chord to name.
  function chordParts(label) {
    const m = typeof label === 'string' ? /^([A-G])([♭b♯#]?)([^/]*)/.exec(label.trim()) : null;
    if (!m) return null;
    const pc = (PC[m[1]] + (/[♭b]/.test(m[2]) ? -1 : m[2] ? 1 : 0) + 12) % 12;
    return { root: ROOTS[pc], quality: m[3].trim() || 'major' };
  }

  function all() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function clear() { try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ } }

  // One answer: { label (chord symbol), rule, place, ms, first (right at the first try) }. Returns whether it was kept.
  function add(a) {
    const c = chordParts(a.label);
    if (!c || !a.rule || a.rule === 'any' || !(a.ms > 0) || a.ms > LIMIT_MS || !PLACES.some((p) => p[0] === a.place)) return false;
    const data = all(), key = [c.root, c.quality, a.rule, a.place].join('|'), it = data[key] || { n: 0, ms: 0, first: 0 };
    it.n++; it.ms += Math.round(a.ms); if (a.first) it.first++; it.last = Date.now();
    data[key] = it;
    try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) { return false; }
    return true;
  }

  // The stored totals as rows, optionally only one place.
  function rows(place) {
    return Object.entries(all()).map(([k, v]) => { const [root, quality, rule, pl] = k.split('|'); return Object.assign({ root, quality, rule, place: pl }, v); })
      .filter((r) => !place || place === 'all' || r.place === place);
  }
  const sum = (list) => list.reduce((a, r) => ({ n: a.n + r.n, ms: a.ms + r.ms, first: a.first + r.first }), { n: 0, ms: 0, first: 0 });
  const group = (list, keyOf) => { const g = new Map(); list.forEach((r) => { const k = keyOf(r); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }); return g; };

  /* ---------------- the page ---------------- */
  const secs = (t) => (t.n ? (t.ms / t.n / 1000).toFixed(1) + ' s' : '');
  const dark = () => window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  // Green at a second and a half or quicker, through amber, to red at six seconds or slower.
  const colour = (t) => { if (!t.n) return 'var(--surface-2)'; const s = t.ms / t.n / 1000, f = Math.max(0, Math.min(1, (s - 1.5) / 4.5)); return `hsl(${Math.round(130 * (1 - f))} 65% ${dark() ? 26 : 86}%)`; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ruleName = (code) => SHORT[code] || code;
  const ruleSort = (a, b) => (ORDER.indexOf(a) + 100) % 100 - (ORDER.indexOf(b) + 100) % 100;
  const cell = (t, what) => `<td class="sp-cell" style="background:${colour(t)}" title="${esc(what)}${t.n ? `: ${secs(t)} on average over ${t.n} answer${t.n === 1 ? '' : 's'}, ${Math.round((100 * t.first) / t.n)}% right first time` : ': not answered yet'}">${t.n ? `${secs(t).replace(' s', '')}<small>${t.n}</small>` : ''}</td>`;

  function render(root, place) {
    const list = rows(place), every = rows('all'), total = sum(list);
    if (!every.length) { root.innerHTML = '<p class="sp-empty">Nothing timed yet. Turn on Step mode in the trainer, pick a drill with rules in its boxes, and play: every note you answer is timed from the moment the note before it was accepted.</p>'; return; }
    if (!list.length) { root.innerHTML = '<p class="sp-empty">No answers of this kind yet.</p>'; return; }
    let h = `<div class="sp-cards"><div class="sp-card"><b>${total.n}</b><span>answers timed</span></div><div class="sp-card"><b>${secs(total)}</b><span>average</span></div><div class="sp-card"><b>${Math.round((100 * total.first) / total.n)}%</b><span>right first time</span></div></div>`;

    // 1. Each kind of answer, split by where the beat sits.
    const byRule = group(every, (r) => r.rule), shown = PLACES.filter((p) => !place || place === 'all' || p[0] === place);
    h += '<h2>By kind of answer</h2><p class="sp-note">Slowest at the top. Each cell: average seconds, with the number of answers small beside it.</p>';
    h += `<table class="sp-table"><thead><tr><th>Answer</th>${shown.map((p) => `<th title="${esc(p[2])}">${p[1]}</th>`).join('')}<th>All</th><th>Right first time</th></tr></thead><tbody>`;
    [...byRule.keys()].map((rule) => ({ rule, t: sum(byRule.get(rule).filter((r) => shown.some((p) => p[0] === r.place))) })).filter((x) => x.t.n).sort((a, b) => b.t.ms / b.t.n - a.t.ms / a.t.n).forEach(({ rule, t }) => {
      h += `<tr><th>${esc(ruleName(rule))}</th>${shown.map((p) => cell(sum(byRule.get(rule).filter((r) => r.place === p[0])), `${ruleName(rule)}, ${p[1].toLowerCase()}`)).join('')}${cell(t, ruleName(rule))}<td>${Math.round((100 * t.first) / t.n)}%</td></tr>`;
    });
    h += '</tbody></table>';

    // 2. Each chord quality.
    const byQ = group(list, (r) => r.quality);
    h += '<h2>By kind of chord</h2><table class="sp-table"><thead><tr><th>Chord</th>' + shown.map((p) => `<th>${p[1]}</th>`).join('') + '<th>All</th></tr></thead><tbody>';
    [...byQ.keys()].sort((a, b) => sum(byQ.get(b)).ms / sum(byQ.get(b)).n - sum(byQ.get(a)).ms / sum(byQ.get(a)).n).forEach((q) => {
      h += `<tr><th>${esc(q)}</th>${shown.map((p) => cell(sum(byQ.get(q).filter((r) => r.place === p[0])), `${q} chords, ${p[1].toLowerCase()}`)).join('')}${cell(sum(byQ.get(q)), q + ' chords')}</tr>`;
    });
    h += '</tbody></table>';

    // 3. The big tables: for each chord quality, every root against every kind of answer.
    h += '<h2>Every chord</h2><p class="sp-note">One table per kind of chord: roots down the side, kinds of answer across the top.</p><div class="sp-maps">';
    [...byQ.keys()].sort().forEach((q) => {
      const rs = byQ.get(q), rules = [...new Set(rs.map((r) => r.rule))].sort(ruleSort);
      h += `<div class="sp-map"><h3>${esc(q)}</h3><table class="sp-table sp-grid"><thead><tr><th></th>${rules.map((r) => `<th>${esc(ruleName(r))}</th>`).join('')}<th>All</th></tr></thead><tbody>`;
      ROOTS.forEach((root) => {
        const mine = rs.filter((r) => r.root === root);
        const name = root + (q === 'major' ? '' : q);
        h += `<tr><th>${esc(name)}</th>${rules.map((r) => cell(sum(mine.filter((x) => x.rule === r)), `${name}, ${ruleName(r)}`)).join('')}${cell(sum(mine), name)}</tr>`;
      });
      h += '</tbody></table></div>';
    });
    root.innerHTML = h + '</div>';
  }

  RP.speed = { add, all, clear, rows, chordParts, render, PLACES, LIMIT_MS };
})(typeof window !== 'undefined' ? (window.RP = window.RP || {}) : (globalThis.RP = globalThis.RP || {}));
