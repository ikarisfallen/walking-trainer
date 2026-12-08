// The app's own icons for the rules: one drawing per rule, used by the drill builder, the rule list and the score
// alike, so a rule looks the same everywhere, on every device, in light and dark. (Emoji are drawn by each system's
// own emoji font, and plain characters take the font and colour of wherever they sit.)
//
// Every icon is a row of glyphs in a box 16 units high, drawn in one colour: whatever `color` is in force where it
// is placed (currentColor). The vocabulary:
//   ■ a chord tone (1 3 5 7)        ▲ a triad note (1 3 5)         a number: that degree        ? anything
//   magnet: the nearest one         ↔ between the last two notes   ½ a half step
//   ↑ ↓ up or down the line         → ↘ ↗ into the very next note (from either side, from above, from below)
//   a small ring is the target (beat 1 of the next chord), with a chevron on the side the note sits: above, below,
//   two chevrons for two scale steps, one on each side for either
//   a bullseye in front marks the chord coming up in the score
(function (RP) {
  'use strict';
  const H = 16, GAP = 2;
  const fill = (d) => `<path d="${d}" fill="currentColor" stroke="none"/>`, line = (d, extra) => `<path d="${d}"${extra || ''}/>`;
  // Digits as strokes, each in a cell 8 wide (the 1 is 6), from y 2.5 to 13.5.
  const DIGIT = {
    0: 'M4 2.5 C1.9 2.5 1.5 5 1.5 8 C1.5 11 1.9 13.5 4 13.5 C6.1 13.5 6.5 11 6.5 8 C6.5 5 6.1 2.5 4 2.5 Z',
    1: 'M1.4 5.2 L3.8 2.5 V13.5',
    2: 'M1.5 5.2 C1.5 3.4 2.5 2.5 4 2.5 C5.5 2.5 6.5 3.4 6.5 5 C6.5 7.2 3.8 9.6 1.5 13.5 H6.7',
    3: 'M1.6 2.5 H6.3 L3.7 7 C5.5 7 6.6 8.2 6.6 10.2 C6.6 12.2 5.5 13.5 4 13.5 C2.8 13.5 1.9 12.9 1.4 11.9',
    4: 'M5.2 13.5 V2.5 L1.2 10.2 H7',
    5: 'M6.3 2.5 H2.3 L1.8 7.4 C2.5 6.8 3.2 6.5 4 6.5 C5.6 6.5 6.7 7.8 6.7 10 C6.7 12.2 5.6 13.5 4 13.5 C2.8 13.5 1.9 12.9 1.4 11.9',
    6: 'M6 3.3 C5.5 2.8 4.8 2.5 4 2.5 C2.2 2.5 1.4 4.6 1.4 8.4 C1.4 11.8 2.3 13.5 4 13.5 C5.6 13.5 6.6 12.3 6.6 10.4 C6.6 8.5 5.6 7.3 4 7.3 C2.8 7.3 1.9 8 1.5 9.2',
    7: 'M1.4 2.5 H6.6 L3.2 13.5',
  };
  const chev = (y, up) => `M2.2 ${y + (up ? 3.6 : 0)} L6 ${y + (up ? 0 : 3.6)} L9.8 ${y + (up ? 3.6 : 0)}`;
  const ring = (y, r) => `<circle cx="6" cy="${y}" r="${r || 2.1}" stroke-width="1.6"/>`;
  // name: [width, body]
  const G = {
    sq: [12, '<rect x="1.2" y="3.2" width="9.6" height="9.6" rx="1.6" fill="currentColor" stroke="none"/>'],
    tri: [13, fill('M6.5 2.6 L12.3 12.9 H0.7 Z')],
    mag: [14, line('M3.4 6.2 V8.4 A3.6 3.6 0 0 0 10.6 8.4 V6.2', ' stroke-width="3.3" stroke-linecap="butt"') + line('M3.4 2.3 V5.2 M10.6 2.3 V5.2', ' stroke-width="3.3" stroke-linecap="butt" opacity=".45"')],
    bull: [15, '<circle cx="7.5" cy="8" r="5.9" stroke-width="1.6"/><circle cx="7.5" cy="8" r="2.4" fill="currentColor" stroke="none"/>'],
    up: [12, line('M6 13.5 V3 M2.2 6.8 L6 3 L9.8 6.8')],
    down: [12, line('M6 2.5 V13 M2.2 9.2 L6 13 L9.8 9.2')],
    right: [14, line('M1.5 8 H12.5 M8.7 4.2 L12.5 8 L8.7 11.8')],
    dr: [13, line('M2.5 3.5 L10.5 11.5 M10.5 6.1 V11.5 H5.1')],
    ur: [13, line('M2.5 12.5 L10.5 4.5 M5.1 4.5 H10.5 V9.9')],
    lr: [16, line('M1.5 8 H14.5 M4.7 4.8 L1.5 8 L4.7 11.2 M11.3 4.8 L14.5 8 L11.3 11.2')],
    tu1: [12, ring(11.6) + line(chev(3, true))],
    td1: [12, ring(4.4) + line(chev(9.4, false))],
    tu2: [12, ring(13, 1.9) + line(chev(5.6, true)) + line(chev(1.4, true))],
    td2: [12, ring(3, 1.9) + line(chev(6.8, false)) + line(chev(11, false))],
    ts1: [12, ring(8, 1.9) + line(chev(1.2, true)) + line(chev(11.2, false))],
    half: [11, `<g stroke-width="2.9"><path transform="translate(0.2 0.6) scale(.5)" d="${DIGIT[1]}"/><path transform="translate(6.2 7.6) scale(.5)" d="${DIGIT[2]}"/></g>` + line('M2.4 14 L8.6 2', ' stroke-width="1.3"')],
    plus: [8, line('M1.4 8 H6.6 M4 5.4 V10.6')],
    q: [8, line('M1.7 5.1 C1.7 3.5 2.6 2.5 4 2.5 C5.4 2.5 6.3 3.4 6.3 4.8 C6.3 6.6 4 6.9 4 9.6') + '<circle cx="4" cy="13" r="1.15" fill="currentColor" stroke="none"/>'],
  };
  Object.keys(DIGIT).forEach((d) => { G['d' + d] = [d === '1' ? 5.5 : 8, line(DIGIT[d])]; });
  const RULE = {
    any: ['q'], tap: ['q'],
    tone: ['sq'], tonen: ['sq'], triad: ['tri'], triadn: ['tri'],
    near: ['mag', 'tri'], nearc: ['mag', 'sq'], betw: ['lr', 'sq'], betwt: ['lr', 'tri'],
    chrom: ['half', 'right'], above: ['half', 'dr'], below: ['half', 'ur'],
    d10: ['d1', 'plus', 'd1', 'd0'],
    ctu: ['sq', 'up'], ctd: ['sq', 'down'], tru: ['tri', 'up'], trd: ['tri', 'down'], lsu: ['up'], lsd: ['down'], lhu: ['half', 'up'], lhd: ['half', 'down'],
    tu1: ['tu1'], td1: ['td1'], tu2: ['tu2'], td2: ['td2'], tca: ['half', 'tu1'], tcb: ['half', 'td1'], tch: ['half', 'ts1'], ts1: ['ts1'], ts2: ['d2', 'ts1'],
  };
  for (let d = 1; d <= 7; d++) RULE[d] = ['d' + d];

  // The glyph names of a rule's icon; with `target`, a bullseye in front (the chord coming up in the score).
  const glyphs = (rule, target) => (target ? ['bull'] : []).concat(RULE[rule] || ['q']);
  // { w, h, body }: the drawing in its own units, to be placed inside any <svg> or <g>.
  function parts(rule, target) {
    let x = 0, body = '';
    glyphs(rule, target).forEach((name, i) => { const [w, b] = G[name]; if (i) x += name === 'd0' || (name === 'd1' && i > 1) ? 1 : GAP; body += `<g transform="translate(${x} 0)">${b}</g>`; x += w; });
    return { w: x, h: H, body: `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>` };
  }
  // A whole <svg>, `height` pixels high, for the page.
  function svg(rule, height, target) {
    const p = parts(rule, target), h = height || H, w = Math.round((p.w * h / H) * 10) / 10;
    return `<svg class="rule-icon" width="${w}" height="${h}" viewBox="0 0 ${p.w} ${H}" aria-hidden="true" focusable="false">${p.body}</svg>`;
  }
  RP.icons = { parts, svg, glyphs, H };
})(typeof window !== 'undefined' ? (window.RP = window.RP || {}) : (globalThis.RP = globalThis.RP || {}));
