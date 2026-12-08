// Chords to work on: which kinds of chord the chord tones are missed on, kept as running totals in this browser,
// and the chord card that spells a chord out (its notes and degrees, on a staff and in words).
//
// What is counted: a beat whose rule asks for a note of the chord sounding (the root, third, fifth or seventh, a
// chord tone, a triad note, the nearest or the next chord tone, a double stop), and on which a note was heard.
// Approach notes, scale steps and "any" are left out, so the list is about knowing the chord and not about the
// drill being hard. Beats where nothing was heard are left out too. Each answer is filed under the chord's quality
// (m7, 7, ø7, sus …), with the root kept beside it so the card can show the chord that went wrong most.
(function (RP) {
  'use strict';
  const STORE = 'walking-trainer:chords';
  const RECENT = 20;      // how many of the latest answers the "lately" figure looks at
  const MIN = 4;          // a kind of chord is not called weak on fewer answers than this
  const WEAK_BELOW = 0.75; // …and is weak when less than this share of its latest answers were right

  // Rules that ask for a note of the chord. Those in ANY are met by any chord tone (1 3 5 7), those in TRIAD by the
  // root, third or fifth; the rest name one degree.
  const ANY = ['tone', 'tonen', 'nearc', 'betw', 'ctu', 'ctd'], TRIAD = ['triad', 'triadn', 'near', 'betwt', 'tru', 'trd'], ONE = ['1', '3', '5', '7', 'd10'];
  const asksChord = (rule) => ANY.includes(rule) || TRIAD.includes(rule) || ONE.includes(rule);
  // Did this beat show the chord was known? b is a beat from RP.walking.analyse, ok whether the rule was met. A
  // direction or nearest rule can fail on a perfectly good chord tone (wrong way, too far), which is not a chord missed.
  const knew = (rule, b, ok) => (ANY.includes(rule) ? !!b.chordTone : TRIAD.includes(rule) ? !!b.r35 : !!ok);

  function all() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function clear() { try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ } }

  // One answer: { label (the chord symbol), root (pitch class), tones, ok }. Returns whether it was kept.
  function add(a) {
    const c = RP.speed && RP.speed.chordParts(a.label);
    if (!c || !Array.isArray(a.tones) || !a.tones.length) return false; // a bare root has no chord tones to know
    const data = all(), it = data[c.quality] || { n: 0, ok: 0, recent: '', roots: {} };
    it.n++; if (a.ok) it.ok++;
    it.recent = (it.recent + (a.ok ? '1' : '0')).slice(-RECENT);
    it.tones = a.tones;
    const r = it.roots[c.root] || { n: 0, ok: 0 };
    r.n++; if (a.ok) r.ok++; r.label = String(a.label).split('/')[0]; r.pc = a.root;
    it.roots[c.root] = r;
    it.last = Date.now();
    data[c.quality] = it;
    try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) { return false; }
    return true;
  }

  // Every kind of chord met so far, weakest lately first. worst: the chord (label, root, tones) missed most often.
  function rows() {
    return Object.entries(all()).map(([quality, it]) => {
      const rec = it.recent || '', right = rec.split('1').length - 1, rate = rec.length ? right / rec.length : 1;
      const worst = Object.values(it.roots || {}).sort((p, q) => (q.n - q.ok) - (p.n - p.ok) || q.n - p.n)[0];
      return { quality, n: it.n, ok: it.ok, recentN: rec.length, recentOk: right, rate, weak: rec.length >= MIN && rate < WEAK_BELOW,
        worst: worst ? { label: worst.label, root: worst.pc, tones: it.tones || [] } : null };
    }).sort((p, q) => p.rate - q.rate || q.n - p.n);
  }

  /* ---------------- the chord card ---------------- */
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mod = (a, n) => ((a % n) + n) % n;
  const SCALE_NAME = { '0,2,4,5,7,9,11': 'major', '0,2,4,5,7,9,10': 'Mixolydian', '0,2,3,5,7,9,10': 'Dorian', '0,2,3,5,7,9,11': 'melodic minor', '0,1,3,5,6,8,10': 'Locrian', '0,2,3,5,6,8,9,11': 'whole-half diminished' };

  // The notes of a chord, low to high from the root: [{ semis, deg, name, midi (written) }]. The song data holds the
  // third (or the fourth of a sus chord), fifth and seventh or sixth; a 9, 11 or 13 named in the symbol is added
  // from the symbol and marked `ext`, since the drills do not ask for it.
  function notesOf(chord) {
    const W = RP.walking, tones = (chord.tones || []).slice().sort((a, b) => a - b);
    let base = 36 + mod(chord.root, 12); if (base < 41) base += 12; // written F2 to E3: the bottom of the bass
    const out = [{ semis: 0, deg: '1' }].concat(tones.map((t) => ({ semis: t, deg: t === 5 && !tones.includes(3) && !tones.includes(4) ? '4' : t === 9 && tones.includes(3) && tones.includes(6) ? '°7' : W.degreeName(t, tones) })));
    const quality = String(chord.label || '').replace(/^[A-G][♭b♯#]?/, '').split('/')[0];
    const re = /([♭b♯#]?)(9|11|13)/g, SEMI = { 9: 14, 11: 17, 13: 21 }; let m;
    while ((m = re.exec(quality))) {
      const semis = SEMI[m[2]] + (/[♭b]/.test(m[1]) ? -1 : m[1] ? 1 : 0);
      if (!out.some((o) => mod(o.semis, 12) === mod(semis, 12))) out.push({ semis, deg: (m[1] ? (/[♭b]/.test(m[1]) ? '♭' : '♯') : '') + m[2], ext: true });
    }
    out.forEach((o) => { o.midi = base + o.semis; o.sp = W.spell(o.midi, chord); o.name = o.sp.name; });
    return out;
  }

  // The card as HTML. The staff is drawn afterwards by fill(), once the HTML is in the page.
  function cardHtml(chord, note) {
    if (!chord || chord.root === null || chord.root === undefined || !(chord.tones || []).length) return '';
    const W = RP.walking, ns = notesOf(chord), label = String(chord.label).split('/')[0];
    const sc = W.scalesOf(chord.tones)[0], scName = SCALE_NAME[sc.join()];
    const scale = sc.map((s) => W.spell(36 + mod(chord.root, 12) + s, chord).name).join(' ');
    return `<div class="chord-card" data-label="${esc(label)}" data-root="${chord.root}" data-tones="${chord.tones.join(',')}">`
      + `<div class="chord-card-head"><b>${esc(label)}</b>${note ? `<span>${esc(note)}</span>` : ''}</div>`
      + '<div class="chord-card-body"><div class="chord-card-staff"></div><div class="chord-card-text">'
      + `<table class="chord-card-notes"><tr>${ns.map((o) => `<td class="${o.ext ? 'ext' : ''}"><b>${esc(o.name)}</b><span>${esc(o.deg)}</span></td>`).join('')}</tr></table>`
      + (/[♭b♯#](5|9|11|13)|alt/.test(label.replace(/^[A-G][♭b♯#]?/, '')) ? '' : `<p>Scale${scName ? ` (${scName})` : ''}: ${esc(scale)}</p>`) // an altered chord does not take the plain scale
      + (ns.some((o) => o.ext) ? '<p class="muted">The lighter note is named in the symbol; the drills ask only for 1, 3, 5 and 7.</p>' : '')
      + '</div></div></div>';
  }

  // Draw the staff of every card inside `root` that has none yet.
  function fill(root) {
    const VF = typeof Vex !== "undefined" && Vex.Flow; if (!VF) return;
    root.querySelectorAll('.chord-card').forEach((card) => {
      const box = card.querySelector('.chord-card-staff'); if (!box || box.firstChild) return;
      const chord = { label: card.dataset.label, root: +card.dataset.root, tones: card.dataset.tones.split(',').map(Number) };
      const ns = notesOf(chord), w = 70 + ns.length * 38, top = Math.max(...ns.map((o) => o.midi));
      const lift = top > 60 ? Math.ceil(((top - 60) * 7) / 12) * 5 : 0; // room for ledger lines above the staff
      try {
        const r = new VF.Renderer(box, VF.Renderer.Backends.SVG); r.resize(w, 118 + lift);
        const ctx = r.getContext(), stave = new VF.Stave(0, lift, w - 2); stave.addClef('bass').setContext(ctx).draw();
        const notes = ns.map((o) => {
          const sn = new VF.StaveNote({ keys: [`${o.sp.letter}${o.sp.acc}/${o.sp.oct}`], duration: 'q', clef: 'bass', auto_stem: true });
          if (o.sp.acc) sn.addModifier(new VF.Accidental(o.sp.acc), 0);
          sn.addModifier(new VF.Annotation(o.deg).setFont('Arial', 10, '').setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), 0);
          if (o.ext) sn.setStyle({ fillStyle: '#888', strokeStyle: '#888' });
          return sn;
        });
        const voice = new VF.Voice({ num_beats: ns.length, beat_value: 4 }).setStrict(false).addTickables(notes);
        new VF.Formatter().joinVoices([voice]).format([voice], w - 70);
        voice.draw(ctx, stave);
      } catch (e) { box.textContent = ''; }
    });
  }

  RP.chords = { add, all, clear, rows, asksChord, knew, notesOf, cardHtml, fill, MIN, WEAK_BELOW };
})(typeof window !== 'undefined' ? (window.RP = window.RP || {}) : (globalThis.RP = globalThis.RP || {}));
