// Progress log: every graded take is saved (in this browser) with its settings
// and timing numbers, and shown as a chart and a table so you can watch your
// timing tighten over days and weeks.
(function (RP) {
  'use strict';
  const STORE = 'rhythm-practice:log';
  const MAX = 5000;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const FEELS = { 0.5: 'Straight', 0.58: 'Light swing', 0.62: 'Medium swing', 0.667: 'Triplet swing' };
  const feelName = (s) => FEELS[s] || `Swing ${Math.round(s * 100)}%`;

  // What each chart choice plots; `low` = lower is better.
  const METRICS = {
    sd: { label: 'Spread, all notes (ms)', low: true, get: (e) => e.sd },
    andSd: { label: 'Spread on the &s (ms)', low: true, get: (e) => e.andSd },
    beatSd: { label: 'Spread on the beats (ms)', low: true, get: (e) => e.beatSd },
    score: { label: 'Score (%)', low: false, get: (e) => e.score },
    tempo: { label: 'Tempo (bpm)', low: false, get: (e) => e.tempo },
  };

  function all() {
    try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch (e) { return []; }
  }
  function add(entry) {
    const log = all();
    log.push(entry);
    try { localStorage.setItem(STORE, JSON.stringify(log.slice(-MAX))); } catch (e) { /* storage full or blocked */ }
  }
  function clear() {
    try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ }
  }

  const el = (tag, attrs, parent, ns) => {
    const n = ns ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  };
  const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const fmtTime = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const median = (xs) => {
    if (!xs.length) return null;
    const s = xs.slice().sort((a, b) => a - b);
    return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  const r0 = (x) => (x === null || x === undefined ? '–' : Math.round(x));

  // opts: { filter: 'setup' | 'feel' | 'all', metric, setupKey, swing }
  function render(box, opts) {
    const takes = all().filter((e) =>
      opts.filter === 'all' ? true : opts.filter === 'feel' ? e.swing === opts.swing : e.setup === opts.setupKey);
    const metric = METRICS[opts.metric] || METRICS.sd;
    const summary = box.querySelector('.progress-summary');
    const chart = box.querySelector('.progress-chart');
    const table = box.querySelector('.progress-table');
    chart.innerHTML = '';
    table.innerHTML = '';

    if (!takes.length) {
      summary.textContent = all().length
        ? 'No takes with these settings yet. Choose “All takes” to see the others.'
        : 'Record a take and it shows up here. Every graded take is saved in this browser.';
      return;
    }

    // Summary: today against your earlier days, on the chosen measure.
    const day = (t) => new Date(t).toDateString();
    const today = day(Date.now());
    const val = (e) => metric.get(e);
    const todays = takes.filter((e) => day(e.t) === today && val(e) !== null && val(e) !== undefined).map(val);
    const before = takes.filter((e) => day(e.t) !== today && val(e) !== null && val(e) !== undefined).map(val);
    const parts = [`${takes.length} take${takes.length > 1 ? 's' : ''}`];
    if (todays.length) parts.push(`today: median ${r0(median(todays))} over ${todays.length}`);
    if (before.length) parts.push(`earlier days: median ${r0(median(before))}`);
    const vals = takes.map(val).filter((v) => v !== null && v !== undefined);
    if (vals.length) parts.push(`best ${r0(metric.low ? Math.min(...vals) : Math.max(...vals))}`);
    summary.textContent = `${metric.label}: ` + parts.join(' · ');

    drawChart(chart, takes.slice(-200), metric);

    // The last takes as a table (also the accessible view of the chart).
    const t = el('table', {}, table);
    const head = el('tr', {}, el('thead', {}, t));
    for (const h of ['When', 'Song', 'Tempo', 'Feel', 'Rests', 'Score', 'Spread', 'Beats', '&s', '& at']) el('th', {}, head).textContent = h;
    const body = el('tbody', {}, t);
    for (const e of takes.slice(-12).reverse()) {
      const row = el('tr', {}, body);
      const cells = [
        `${fmtDate(e.t)} ${fmtTime(e.t)}`, e.song, e.tempo, feelName(e.swing), e.rests + '%', e.score + '%',
        '±' + r0(e.sd), e.beatSd === null ? '–' : '±' + r0(e.beatSd), e.andSd === null ? '–' : '±' + r0(e.andSd),
        e.andAt === null ? '–' : Math.round(e.andAt * 100) + '%',
      ];
      cells.forEach((c, i) => { const td = el('td', {}, row); td.textContent = c; if (i === 1) td.title = e.range || ''; });
    }
  }

  // One dot per take, and a line for the average of the last 5 takes.
  function drawChart(box, takes, metric) {
    const pts = takes.map((e, i) => ({ e, i, v: metric.get(e) })).filter((p) => p.v !== null && p.v !== undefined);
    if (!pts.length) { box.textContent = 'Nothing to plot for this measure yet.'; return; }
    const W = Math.max(300, box.clientWidth || 600), H = 180;
    const L = 40, R = 12, T = 12, B = 24;
    const vs = pts.map((p) => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (metric.low) lo = 0;
    if (hi - lo < 10) hi = lo + 10;
    const pad = (hi - lo) * 0.08;
    hi += pad;
    const n = Math.max(2, takes.length);
    const x = (i) => L + (i * (W - L - R)) / (n - 1);
    const y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': metric.label + ' per take' }, box, true);
    // Recessive grid with a few round ticks.
    const step = niceStep((hi - lo) / 4);
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'pg-grid' }, svg, true);
      el('text', { x: L - 6, y: y(v), class: 'pg-tick', 'text-anchor': 'end', 'dominant-baseline': 'central' }, svg, true).textContent = Math.round(v);
    }
    // Day boundaries along the bottom.
    let lastDay = null;
    takes.forEach((e, i) => {
      const d = new Date(e.t).toDateString();
      if (d !== lastDay) {
        if (lastDay !== null) el('line', { x1: x(i - 0.5), x2: x(i - 0.5), y1: T, y2: H - B, class: 'pg-day' }, svg, true);
        el('text', { x: x(i), y: H - 6, class: 'pg-tick' }, svg, true).textContent = fmtDate(e.t);
        lastDay = d;
      }
    });
    // Rolling average of 5.
    const avg = pts.map((p, k) => {
      const w = pts.slice(Math.max(0, k - 4), k + 1);
      return { i: p.i, v: w.reduce((a, q) => a + q.v, 0) / w.length };
    });
    if (avg.length > 1) {
      el('path', { d: avg.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' '), class: 'pg-avg' }, svg, true);
    }
    const tip = el('div', { class: 'pg-tip hidden' }, box);
    for (const p of pts) {
      el('circle', { cx: x(p.i), cy: y(p.v), r: 4, class: 'pg-dot' }, svg, true);
      // A larger invisible target for hovering.
      const hit = el('circle', { cx: x(p.i), cy: y(p.v), r: 10, class: 'pg-hit' }, svg, true);
      const show = () => {
        const e = p.e;
        tip.textContent = `${fmtDate(e.t)} ${fmtTime(e.t)} · ${e.song} · ${e.tempo} bpm · ${feelName(e.swing)} · ${Math.round(p.v)}${metric.label.includes('(ms)') ? ' ms' : metric.label.includes('%') ? '%' : ''}`;
        tip.classList.remove('hidden');
        const left = Math.min(Math.max(0, x(p.i) - 120), W - 250);
        tip.style.left = left + 'px';
        tip.style.top = Math.max(0, y(p.v) - 40) + 'px';
      };
      hit.addEventListener('mouseenter', show);
      hit.addEventListener('focus', show);
      hit.addEventListener('mouseleave', () => tip.classList.add('hidden'));
    }
  }

  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }

  function toCsv() {
    const cols = ['t', 'song', 'range', 'tempo', 'swing', 'notes', 'rests', 'phrase', 'input', 'score', 'hit', 'total', 'extras', 'mean', 'sd', 'beatSd', 'andSd', 'andAt'];
    const q = (v) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    return [cols.join(',')].concat(all().map((e) => cols.map((c) => (c === 't' ? new Date(e.t).toISOString() : q(e[c]))).join(','))).join('\n');
  }

  RP.progress = { add, all, clear, render, toCsv, feelName };
})(window.RP = window.RP || {});
