// Slash-notation rendering with VexFlow. Returns per-event geometry so the app
// can draw a playback cursor over the score. After a take, a review lane under
// each stave shows every written note as a block and the take as a bar inside it.
(function (RP) {
  'use strict';

  const VF = Vex.Flow;
  const LINE_H = 150;     // vertical space per system
  const LANE_ROOM = 42;   // extra space per system when the review lane is shown
  const STAVE_TOP = 50;   // room above the stave for chord symbols
  const ICON_H = 15;      // height of a rule's icon over a beat (step mode)
  const LANE_GAP = 20;    // stave bottom line → lane top
  const LANE_H = 24;
  const NOTE_PAD = 26;    // room after the last time slot for its notehead
  const COUNT_Y = 14;     // stave bottom line → centre of the count (1 & 2 & …)
  const COUNT_ROOM = 12;  // how far the review lane moves down to clear it
  const HEAD_CENTRE = 6;  // note x → middle of its notehead
  // Chart view: slashes on the stave, the rhythm small above it.
  const CHART_SCALE = 0.6;      // size of the rhythm above the stave
  const CHART_ROOM = 16;        // extra height per system for it
  const CHART_HEAD_ABOVE = 14;  // stave top line → the small noteheads
  const CHART_CHORD_ABOVE = 50; // stave top line → chord symbol baseline
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // A played pitch as a VexFlow key. Flats unless the song is in a sharp key.
  const FLAT = [['c', ''], ['d', 'b'], ['d', ''], ['e', 'b'], ['e', ''], ['f', ''], ['g', 'b'], ['g', ''], ['a', 'b'], ['a', ''], ['b', 'b'], ['b', '']];
  const SHARP = [['c', ''], ['c', '#'], ['d', ''], ['d', '#'], ['e', ''], ['f', ''], ['f', '#'], ['g', ''], ['g', '#'], ['a', ''], ['a', '#'], ['b', '']];
  function pitchKey(midi, sharp) { const t = (sharp ? SHARP : FLAT)[((midi % 12) + 12) % 12]; return { letter: t[0], acc: t[1], oct: Math.floor(midi / 12) - 1 }; }
  const PITCH_ROOM = 16;  // extra space under the stave for the degree written below each played note

  let measureCtx = null;
  function textWidth(text, font) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = font || 'bold 15px Georgia';
    return measureCtx.measureText(text).width;
  }

  // review: null, or { notes: { [eventIndex]: { color, missed, u0, u1, rootWrong, tip } },
  //                    extras: [{ u0, u1 }] } — u = position in sixteenth units.
  const barNumber = (pattern, m) => (pattern.bars && pattern.bars[m] && pattern.bars[m].number) || m + 1;

  // opts.count: write the count under each bar. opts.chart: beat slashes on the
  // stave with the rhythm in small notation above it, as on a chord chart.
  function render(container, pattern, review, opts) {
    const count = !!(opts && opts.count);
    // After a take with pitches, the played notes are drawn on a bass stave (review.pitch: { [eventIndex]: { midi, text } }).
    const pitched = !!(review && review.pitch && Object.keys(review.pitch).length);
    const chart = !!(opts && opts.chart) && !pitched;
    container.innerHTML = '';
    const { meter, events, measures } = pattern;
    const width = Math.max(300, container.clientWidth);
    const byMeasure = Array.from({ length: measures }, () => []);
    for (const e of events) byMeasure[e.measure].push(e);
    // Chord symbols by bar, at their own position (not necessarily on a note).
    const chordsIn = Array.from({ length: measures }, () => []);
    for (const c of pattern.chords || []) {
      const m = Math.floor(c.start / meter.units + 1e-9);
      if (m >= 0 && m < measures) chordsIn[m].push({ pos: c.start - m * meter.units, label: c.label, root: c.root, tones: c.tones || [] });
    }
    const sectionOf = (m) => pattern.bars && pattern.bars[m] && pattern.bars[m].section;
    const lane = !!(review && !review.noLane); // the timing lane under each stave
    // Notes above written F4 climb into the chord symbols, so every system gets more room over the stave and the
    // symbols move up by the same amount: 5 px for each staff step the highest note drawn is above F4.
    let hi = 0;
    if (pitched) for (const p of Object.values(review.pitch)) for (const v of [p.midi, p.want, p.upper]) if (typeof v === 'number' && v > hi) hi = v;
    const lift = hi > 65 ? Math.ceil(((hi - 65) * 7) / 12) * 5 : 0;
    const lineH = LINE_H + (lane ? LANE_ROOM : 0) + (chart ? CHART_ROOM : 0) + (pitched ? PITCH_ROOM : 0) + lift;
    const staveTop = STAVE_TOP + (chart ? CHART_ROOM : 0) + lift;

    // Each bar asks for enough room for its notes and for every chord symbol to
    // fit before the next one (symbols sit over notes spaced by duration).
    const avail = width - 20;
    const need = byMeasure.map((bar, m) => {
      // Proportional spacing: the shortest value in the bar needs ~18 px.
      const shortest = Math.min(...bar.map((e) => e.units));
      let w = Math.max(150, bar.length * 26 + 30, 40 + NOTE_PAD + (meter.units / shortest) * 18);
      const labelled = chordsIn[m];
      labelled.forEach((c, k) => {
        const next = k + 1 < labelled.length ? labelled[k + 1].pos : meter.units;
        w = Math.max(w, 30 + ((textWidth(c.label) + 12) * meter.units) / Math.max(1, next - c.pos));
      });
      return Math.min(avail, w + (m === 0 ? 40 : 0));
    });

    // Up to four bars per line; a new section starts a new line.
    // Lines hold 4, 2 or 1 bars so 4-bar phrases stay whole or split in half.
    const rows = [];
    const crowded = new Set(); // lines cut short only because 4 bars wouldn't fit
    let phraseStart = 0; // where the current run of four-bar phrases began (the top, or the last section mark)
    for (let m = 0; m < measures;) {
      let size = 1;
      let tooWide = false;
      if (sectionOf(m)) phraseStart = m;
      for (const k of [4, 2]) {
        // Half-way through a phrase (its first two bars were too wide to share a line with the rest), finish
        // the phrase with two more, so the next line starts on a phrase again.
        if (k === 4 && (m - phraseStart) % 4 !== 0) { tooWide = true; continue; } // and stretch it to the full width like its first half
        const bars = Array.from({ length: k }, (_, j) => m + j);
        if (bars[k - 1] >= measures) continue;
        if (bars.slice(1).some(sectionOf)) continue;
        if (bars.reduce((a, b) => a + need[b], 0) > avail) { tooWide = true; continue; }
        size = k;
        break;
      }
      if (tooWide) crowded.add(rows.length);
      rows.push(Array.from({ length: size }, (_, j) => m + j));
      m += size;
    }
    const place = [];
    rows.forEach((r, line) => {
      // A full line stretches to the width. A shorter one (before a new
      // section, or at the end) keeps bars as wide as a quarter of the line, so
      // its bars match the others and the line simply ends early.
      const short = r.length < 4 && !crowded.has(line);
      const want = short ? r.map((m) => Math.max(need[m], avail / 4)) : r.map((m) => need[m]);
      const total = want.reduce((a, w) => a + w, 0);
      const scale = short ? Math.min(1, avail / total) : avail / total;
      let x = 10;
      r.forEach((m, col) => { place[m] = { line, col, x, w: want[col] * scale }; x += want[col] * scale; });
    });
    const lines = rows.length;

    const renderer = new VF.Renderer(container, VF.Renderer.Backends.SVG);
    renderer.resize(width, lines * lineH + 20);
    const ctx = renderer.getContext();
    const geom = [];
    const staveNotes = [];
    const barGeom = []; // per bar: anchors (unit → x) and lane position

    for (let m = 0; m < measures; m++) {
      const { line, col, x, w } = place[m];
      const stave = new VF.Stave(x, line * lineH + staveTop, w);
      if (pitched && col === 0) stave.addClef('bass');
      if (m === 0) stave.addTimeSignature(`${meter.num}/${meter.den}`);
      const section = sectionOf(m);
      if (section) stave.setSection(section === 'i' ? 'Intro' : section, (chart ? -46 : -30) - lift, -4, 12, true);
      if (m === measures - 1) stave.setEndBarType(VF.Barline.type.END);
      stave.setContext(ctx).draw();
      // Bar numbers (the song's own, for an excerpt) at each line start and
      // wherever the numbering jumps, e.g. where an excerpt wraps to bar 1.
      const no = barNumber(pattern, m);
      if ((col === 0 && no !== 1) || (m > 0 && no !== barNumber(pattern, m - 1) + 1)) {
        ctx.save();
        ctx.setFont('Arial', 10, '');
        ctx.setFillStyle('#888');
        ctx.fillText(String(no), stave.getX() + 2, stave.getYForLine(0) - 6);
        ctx.restore();
      }

      const top = stave.getYForLine(0);
      const bottom = stave.getYForLine(4);
      const bar = byMeasure[m];
      const accState = {}; // accidentals already in force in this bar, by letter and octave
      const notes = bar.map((e) => {
        const pit = pitched && !e.rest ? review.pitch[e.tie ? e.index - 1 : e.index] : null;
        const mk = review && review.notes[e.tie ? e.index - 1 : e.index]; // a tie wears its note's colour
        const gone = pitched && !e.rest && mk && mk.missed; // nothing was played on this beat
        let sn;
        if (gone) {
          // The beat went by with no note. The note itself is invisible and only holds the place; a tall red X is drawn over it below.
          sn = new VF.StaveNote({ keys: ['d/3'], duration: e.vf + (e.dotted ? 'd' : ''), type: 'x', clef: 'bass', auto_stem: false, stem_direction: 1 });
        } else if (pit) {
          // The note played and, where the rule was missed and a note would have met it, that note as well (blue).
          const has = pit.want !== null && pit.want !== undefined && pit.want !== pit.midi;
          // Spelled to fit the chord sounding there (E♭ over E♭7, D♯ over B7): see RP.walking.spell.
          const chordHere = (pattern.chords || []).filter((c) => c.start <= e.start + 1e-6).pop() || null;
          const sp = (midi, other) => (RP.walking && RP.walking.spell ? RP.walking.spell(midi, chordHere, other) : pitchKey(midi, other ? !review.sharp : review.sharp));
          let k = sp(pit.midi), w = has ? sp(pit.want) : null;
          // Two notes a half step apart can land on the same line (D♭ and D). Spell the one with the accidental the other way.
          if (w && w.letter === k.letter && w.oct === k.oct) { if (k.acc) k = sp(pit.midi, true); else w = sp(pit.want, true); if (w.letter === k.letter && w.oct === k.oct) { if (k.acc) k = pitchKey(pit.midi, k.acc === 'b'); else w = pitchKey(pit.want, w.acc === 'b'); } }
          const up = pit.upper !== null && pit.upper !== undefined ? [{ k: sp(pit.upper), mine: true, top: true, midi: pit.upper }] : []; // the top note of a double stop
          const parts = [{ k, mine: true, midi: pit.midi }].concat(w ? [{ k: w, mine: false, midi: pit.want }] : [], up).sort((p, q) => p.midi - q.midi); // VexFlow wants low to high
          sn = new VF.StaveNote({ keys: parts.map((p) => `${p.k.letter}${p.k.acc}/${p.k.oct}`), duration: e.vf + (e.dotted ? 'd' : ''), clef: 'bass', auto_stem: true });
          parts.forEach((p, i) => { const id = p.k.letter + p.k.oct; if (p.k.acc !== (accState[id] || '')) { sn.addModifier(new VF.Accidental(p.k.acc || 'n'), i); accState[id] = p.k.acc; } });
          if (pit.text) sn.addModifier(new VF.Annotation(pit.text).setFont('Arial', 10, '').setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), parts.findIndex((p) => p.mine && !p.top)); // the degree is of the note played
          if (w) sn.wantKey = parts.findIndex((p) => !p.mine);
        } else {
          sn = new VF.StaveNote({
            keys: [e.rest && e.vf === 'w' ? 'd/5' : 'b/4'],
            duration: e.vf + (e.dotted ? 'd' : '') + (e.rest ? 'r' : ''),
            type: e.rest ? 'r' : chart ? 'n' : 's',
            auto_stem: false,
            stem_direction: 1,
          });
        }
        if (e.dotted) VF.Dot.buildAndAttach([sn], { all: true });
        if (gone) { sn.setStyle({ fillStyle: 'none', strokeStyle: 'none' }); sn.setStemStyle({ fillStyle: 'none', strokeStyle: 'none' }); sn.goneX = true; }
        else if (mk) { const c = mk.headColor || mk.color; sn.setStyle({ fillStyle: c, strokeStyle: c }); }
        if (sn.wantKey !== undefined) sn.setKeyStyle(sn.wantKey, { fillStyle: '#2563eb', strokeStyle: '#2563eb' });
        return sn;
      });

      const tuplets = [];
      const groups = new Map();
      bar.forEach((e, i) => {
        if (!e.triplet) return;
        if (!groups.has(e.triplet)) groups.set(e.triplet, []);
        groups.get(e.triplet).push(notes[i]);
      });
      for (const g of groups.values()) {
        tuplets.push(new VF.Tuplet(g, { num_notes: 3, notes_occupied: 2, bracketed: true }));
      }

      // Beam flagged notes within each beat.
      const beams = [];
      let run = [];
      let runBeat = -1;
      const flush = () => { if (run.length >= 2) beams.push(new VF.Beam(run)); run = []; };
      bar.forEach((e, i) => {
        const beat = Math.floor((e.pos + 1e-6) / meter.beat);
        const beamable = !e.rest && (e.vf === '8' || e.vf === '16');
        if (!beamable || beat !== runBeat) flush();
        runBeat = beat;
        if (beamable) run.push(notes[i]);
      });
      flush();

      // With the count shown, space notes in proportion to time so they sit over
      // their syllables. Without it, give every note the same room, so the
      // spacing doesn't hint at lengths (as on printed music) and the eye has
      // to read the note values. A lone whole-bar rest stays centred.
      const even = !count;
      const area = stave.getNoteEndX() - stave.getNoteStartX() - NOTE_PAD;
      const lone = bar.length === 1 && bar[0].rest;
      const voice = new VF.Voice({ num_beats: meter.num, beat_value: meter.den })
        .setMode(VF.Voice.Mode.SOFT)
        .addTickables(notes);
      let startX; // x of the bar's first time slot; time runs linearly from here
      let sx;     // position (units in the bar) → x on the page
      let anchors; // unit → x, piecewise linear (one piece per note when spaced evenly)
      if (!chart) {
        new VF.Formatter().joinVoices([voice]).formatToStave([voice], stave);
        const slot = (i) => (even ? i / bar.length : bar[i].pos / meter.units) * area;
        if (!lone) bar.forEach((e, i) => notes[i].getTickContext().setX(slot(i)));
        voice.draw(ctx, stave);
        // Missed beats: a red X as wide as a notehead and about three noteheads tall, centred on the middle line.
        notes.forEach((n) => {
          if (!n.goneX) return;
          const cx = n.getAbsoluteX() + HEAD_CENTRE, cy = stave.getYForLine(2), w = 6, h = 15;
          ctx.save(); ctx.setStrokeStyle('#dc2626'); ctx.setLineWidth(2.6); ctx.setLineCap('round');
          ctx.beginPath(); ctx.moveTo(cx - w, cy - h); ctx.lineTo(cx + w, cy + h); ctx.moveTo(cx + w, cy - h); ctx.lineTo(cx - w, cy + h); ctx.stroke();
          ctx.restore();
        });
        // Only after drawing do the notes know their stave, and so their page x.
        startX = lone ? stave.getNoteStartX() + 12 : notes[0].getAbsoluteX();
        if (even && !lone) {
          anchors = bar.map((e, i) => ({ u: m * meter.units + e.pos, x: startX + slot(i) }));
          anchors.push({ u: (m + 1) * meter.units, x: startX + area });
          sx = (pos) => {
            const u = m * meter.units + pos;
            let i = 0;
            while (i < anchors.length - 2 && u > anchors[i + 1].u) i++;
            const p = anchors[i], q = anchors[i + 1];
            return p.x + ((u - p.u) * (q.x - p.x)) / (q.u - p.u);
          };
        } else {
          sx = (pos) => startX + (pos / meter.units) * area;
        }
        beams.forEach((b) => b.setContext(ctx).draw());
        tuplets.forEach((t) => t.setContext(ctx).draw());
      } else {
        startX = stave.getNoteStartX() + 12;
        sx = (pos) => startX + (pos / meter.units) * area;
        // Beat slashes on the stave, like a chord chart.
        const mid = stave.getYForLine(2);
        ctx.save();
        ctx.setFillStyle('#000');
        for (let pos = 0; pos < meter.units - 1e-6; pos += meter.beat) {
          const cx = sx(pos) + HEAD_CENTRE;
          ctx.beginPath();
          ctx.moveTo(cx - 7, mid + 8);
          ctx.lineTo(cx - 2, mid + 8);
          ctx.lineTo(cx + 7, mid - 8);
          ctx.lineTo(cx + 2, mid - 8);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        // The rhythm, drawn full size on an invisible stave, then scaled down into
        // the gap between the stave and the chord symbols, each note over its slot.
        const small = new VF.Stave(x, 0, w / CHART_SCALE);
        new VF.Formatter().joinVoices([voice]).formatToStave([voice], small);
        notes.forEach((n) => n.setStave(small)); // so getAbsoluteX includes the stave's start
        if (!lone) {
          bar.forEach((e, i) => {
            const tc = notes[i].getTickContext();
            const offset = notes[i].getAbsoluteX() - tc.getX();
            // Notehead centre under the slash centre for notes on the beat.
            const screen = sx(e.pos) + HEAD_CENTRE * (1 - CHART_SCALE);
            tc.setX(x + (screen - x) / CHART_SCALE - offset);
          });
        }
        const g = ctx.openGroup('chart-rhythm');
        voice.draw(ctx, small);
        beams.forEach((b) => b.setContext(ctx).draw());
        tuplets.forEach((t) => t.setContext(ctx).draw());
        ctx.closeGroup();
        g.setAttribute('transform',
          `translate(${x} ${top - CHART_HEAD_ABOVE}) scale(${CHART_SCALE}) translate(${-x} ${-small.getYForLine(2)})`);
      }

      // A rule's icon (RP.icons), its left edge at x and its foot on the text baseline y, in the blue of the hints.
      // The same drawing as in the drill builder. false when there is no icon to draw (the caller then writes text).
      const icon = (rule, target, x, y) => {
        if (rule === undefined || rule === null || !RP.icons) return false;
        const p = RP.icons.parts(rule, target), s = ICON_H / p.h, g = ctx.openGroup('rule-icon');
        ctx.closeGroup();
        if (!g || !('innerHTML' in g)) return false;
        g.setAttribute('style', 'color:#2563eb');
        g.innerHTML = `<g transform="translate(${x} ${y - ICON_H + 2}) scale(${s})">${p.body}</g>`;
        return true;
      };
      // Chord symbols on one baseline above the stave (and the rhythm), at their beat.
      ctx.save();
      ctx.setFont('Georgia', 15, 'bold');
      ctx.setFillStyle('#000');
      // Each symbol sits in its own group carrying the chord, so the app can open its chord card on a click.
      for (const c of chordsIn[m]) {
        const g = ctx.openGroup('chordsym');
        ctx.fillText(c.label, sx(c.pos) - 2, top - (chart ? CHART_CHORD_ABOVE : 34) - lift);
        ctx.closeGroup();
        if (g && g.setAttribute && c.root !== null && c.root !== undefined && c.tones.length) { g.setAttribute('data-label', c.label); g.setAttribute('data-root', c.root); g.setAttribute('data-tones', c.tones.join(',')); }
      }
      // Step mode: the note to aim for, written over the chord that is coming up.
      if (review && review.target && review.target.measure === m) {
        ctx.setFont('Arial', 12, 'bold');
        ctx.setFillStyle('#2563eb');
        if (!icon(review.target.rule, true, sx(review.target.pos) - 2, top - (chart ? CHART_CHORD_ABOVE : 34) - lift - 18)) ctx.fillText(review.target.text, sx(review.target.pos) - 2, top - (chart ? CHART_CHORD_ABOVE : 34) - lift - 18);
      }
      // Step mode: over the bar being played, the degree each beat has to be.
      if (review && review.hints) {
        ctx.setFont('Arial', 13, 'bold');
        ctx.setFillStyle('#2563eb');
        for (const h of review.hints) if (h.measure === m && !icon(h.rule, false, sx(h.pos) + 1, top - (chart ? CHART_CHORD_ABOVE : 34) - lift - 18)) ctx.fillText(h.text, sx(h.pos) + 1, top - (chart ? CHART_CHORD_ABOVE : 34) - lift - 18);
      }
      ctx.restore();

      bar.forEach((e, i) => {
        const sn = notes[i];
        staveNotes[e.index] = { sn, line, x: sx(e.pos) };
        geom[e.index] = {
          x: chart ? sx(e.pos) : sn.getAbsoluteX(),
          w: chart ? 12 : Math.max(12, sn.getGlyphWidth ? sn.getGlyphWidth() : 12),
          top: chart ? top - CHART_HEAD_ABOVE - 18 : top, bottom,
          staveX: stave.getX(), staveW: stave.getWidth(),
        };
      });

      if (!anchors) anchors = [{ u: m * meter.units, x: startX }, { u: (m + 1) * meter.units, x: startX + area }];
      barGeom[m] = {
        anchors, headY: top - CHART_HEAD_ABOVE, countY: bottom + COUNT_Y,
        laneY: bottom + LANE_GAP + (count ? COUNT_ROOM : 0) + (pitched ? PITCH_ROOM : 0), x0: stave.getNoteStartX(), x1: stave.getNoteEndX(),
      };
    }

    // Ties over the barline (split in two when the bars are on different lines).
    for (const e of events) {
      if (!e.tie || !staveNotes[e.index - 1]) continue;
      const a = staveNotes[e.index - 1], b = staveNotes[e.index];
      if (chart) {
        drawChartTie(renderer.getContext().svg, a, b, barGeom[e.measure - 1], barGeom[e.measure]);
        continue;
      }
      const ties = a.line === b.line
        ? [{ first_note: a.sn, last_note: b.sn }]
        : [{ first_note: a.sn, last_note: null }, { first_note: null, last_note: b.sn }];
      for (const t of ties) {
        new VF.StaveTie(Object.assign(t, { first_indices: [0], last_indices: [0] })).setContext(ctx).draw();
      }
    }

    if (count) drawCount(renderer.getContext().svg, pattern, barGeom);
    if (lane) drawReview(renderer.getContext().svg, pattern, review, barGeom);
    return geom;
  }

  // A tie between two small chart notes, below their noteheads; split at the
  // line end when the bars are on different lines.
  function drawChartTie(svg, a, b, ga, gb) {
    const curve = (x1, x2, y) => el(svg, 'path', {
      d: `M ${x1} ${y} Q ${(x1 + x2) / 2} ${y + 7} ${x2} ${y}`, fill: 'none', stroke: '#000', 'stroke-width': 1.2,
    });
    const head = HEAD_CENTRE * 2 * CHART_SCALE;
    const y = ga.headY + 4;
    if (a.line === b.line) curve(a.x + head + 1, b.x - 1, y);
    else {
      curve(a.x + head + 1, ga.x1, y);
      curve(gb.x0, b.x - 1, gb.headY + 4);
    }
  }

  function el(parent, tag, attrs) {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent.appendChild(n);
    return n;
  }

  // The count under each bar, one syllable per eighth note (1 & 2 & …, or
  // 1 2 3 4 5 6 in 6/8) directly under the notes that fall on it, with a circle
  // around the syllables each note lasts.
  function drawCount(svg, pattern, barGeom) {
    const { meter, events } = pattern;
    const layer = el(svg, 'g', { class: 'count-row' });
    barGeom.forEach((g, m) => {
      const [a, b] = g.anchors;
      const perUnit = (b.x - a.x) / (b.u - a.u);
      const xAt = (pos) => a.x + HEAD_CENTRE + pos * perUnit;
      const r = Math.min(7, perUnit * 2 * 0.45); // circles on neighbouring syllables mustn't touch
      for (const e of events) {
        if (e.measure !== m || e.rest) continue;
        // Around the first syllable through the last one the note fully reaches.
        const x0 = xAt(e.pos), x1 = xAt(Math.max(e.pos, e.pos + e.units - 2));
        el(layer, 'rect', {
          class: 'note-circle', x: x0 - r, y: g.countY - r, width: x1 - x0 + 2 * r, height: 2 * r, rx: r,
          fill: 'none', stroke: '#3b6ef5', 'stroke-width': 1.5,
        });
      }
      for (let pos = 0; pos < meter.units; pos += 2) {
        const onBeat = pos % meter.beat === 0;
        const label = meter.compound ? pos / 2 + 1 : onBeat ? pos / meter.beat + 1 : '&';
        el(layer, 'text', {
          class: 'count-label', x: xAt(pos), y: g.countY, 'text-anchor': 'middle', 'dominant-baseline': 'central',
          'font-family': 'Arial, sans-serif', 'font-size': 11, 'font-weight': onBeat ? 700 : 400,
          fill: onBeat ? '#1c2530' : '#667085',
        }).textContent = label;
      }
    });
  }

  function drawReview(svg, pattern, review, barGeom) {
    const U = pattern.meter.units;
    const last = pattern.measures - 1;
    const layer = el(svg, 'g', { class: 'review-lane' });

    const xAt = (m, u) => {
      const a = barGeom[m].anchors;
      let i = 0;
      while (i < a.length - 2 && u > a[i + 1].u) i++;
      const p = a[i], q = a[i + 1];
      return p.x + ((u - p.u) * (q.x - p.x)) / (q.u - p.u);
    };
    // A span in units, cut into one piece per bar it touches.
    const pieces = (u0, u1) => {
      const out = [];
      const b0 = Math.max(0, Math.min(last, Math.floor(u0 / U)));
      const b1 = Math.max(b0, Math.min(last, Math.floor((u1 - 1e-6) / U)));
      for (let b = b0; b <= b1; b++) {
        const a = b === b0 ? u0 : b * U;
        const z = b === b1 ? u1 : (b + 1) * U;
        if (z > a) out.push({ x0: xAt(b, a), x1: xAt(b, z), y: barGeom[b].laneY });
      }
      return out;
    };

    for (const g of barGeom) {
      el(layer, 'rect', { x: g.x0, y: g.laneY, width: g.x1 - g.x0, height: LANE_H, fill: '#eef1f5' });
    }

    // Written notes as blocks; hovering one shows what happened on it.
    for (const e of pattern.events) {
      if (e.rest || e.tie) continue;
      const mk = review.notes[e.index];
      const grp = el(layer, 'g', {});
      if (mk && mk.tip) el(grp, 'title', {}).textContent = mk.tip;
      for (const p of pieces(e.start, e.start + RP.rhythm.soundUnits(pattern, e))) {
        el(grp, 'rect', {
          x: p.x0 + 1, y: p.y + 2, width: Math.max(2, p.x1 - p.x0 - 3), height: LANE_H - 4, rx: 2,
          fill: mk && mk.missed ? 'rgba(220,38,38,.08)' : '#fff',
          stroke: mk && mk.missed ? '#dc2626' : '#9aa3ae',
          'stroke-width': mk && mk.missed ? 1.5 : 1,
          'stroke-dasharray': mk && mk.missed ? '4 3' : 'none',
        });
      }
    }

    // What was played: a bar from attack to release, with a tick at the attack.
    const played = (u0, u1, color) => {
      const ps = pieces(u0, Math.max(u0 + 0.15, u1));
      for (const p of ps) {
        el(layer, 'rect', { x: p.x0, y: p.y + LANE_H / 2 - 3, width: Math.max(2, p.x1 - p.x0), height: 6, rx: 2, fill: color, 'pointer-events': 'none' });
      }
      if (ps.length) el(layer, 'rect', { x: ps[0].x0 - 1, y: ps[0].y + 4, width: 2.5, height: LANE_H - 8, fill: color, 'pointer-events': 'none' });
      return ps;
    };
    for (const [index, mk] of Object.entries(review.notes)) {
      if (mk.missed) continue;
      const ps = played(mk.u0, mk.u1, mk.color);
      if (mk.rootWrong) {
        const b = pieces(pattern.events[index].start, pattern.events[index].start + 0.01)[0] || ps[0];
        if (b) el(layer, 'circle', { cx: b.x0 + 6, cy: b.y + 6, r: 3.5, fill: '#dc2626', 'pointer-events': 'none' });
      }
    }
    for (const x of review.extras) played(x.u0, x.u1, '#8a94a3');
  }

  RP.notation = { render, barNumber };
})(window.RP = window.RP || {});
