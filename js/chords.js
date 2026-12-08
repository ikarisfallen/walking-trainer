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
  // Does an answer show the chord is known by its notes, so that it may move a square of the grid? Only the first
  // note played on a chord does: the notes after it can come from a shape under the hand. The root does not (it is
  // in the chord's name), and nothing in drill 13 does (1 3 5 7 in order, root first).
  // o: { first (first note of the chord in its bar), root (the note asked for or played is the root), drill }.
  const shows = (o) => !!o.first && !o.root && o.drill !== 'arp';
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
    // noRecall: an answer that says nothing about knowing the chord by root (see shows). It still counts for the
    // kind of chord above.
    if (!a.noRecall) recallAdd(a);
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

  /* ---------------- recall: every chord by root and kind, day by day ---------------- */

  // Knowing Cm7♭5 does not give you F♯m7♭5: each chord is learned on its own, so each is tracked on its own, by
  // root and by the notes it has (C7 and C7♭13 are the same four notes here, so they are one item). What is kept
  // for each: the days it was played on, and for each day how the latest answers went. An answer is "good" when
  // it was right (at the first try in step mode) and, where it was timed, quick: inside threshold(). A day is
  // clean when its last answers (three at least) were all good, so a chord missed and then put right the same day
  // still ends the day clean. A chord is known after KNOWN_DAYS clean days: it takes separate days, not one long
  // sitting, to make it stay.
  const RECALL = 'walking-trainer:recall', KNOWN_DAYS = 3, TAIL = 4, KEEP_DAYS = 8, REVIEW_AFTER = 7;
  const keyOf = (root, tones) => mod(root, 12) + ':' + tones.join('.');
  const dayOf = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  let clock = () => Date.now(); // replaced in tests
  function recallAll() { try { return JSON.parse(localStorage.getItem(RECALL)) || {}; } catch (e) { return {}; } }
  function recallClear() { try { localStorage.removeItem(RECALL); } catch (e) { /* ignore */ } }
  // How quick a timed answer has to be to count as known and not worked out: one and a half times the player's own
  // usual time on the quicker half of the chords they have answered, kept between 1.5 and 4 seconds. Until eight
  // chords have been timed it is 3 seconds.
  function threshold(data) {
    const means = Object.values(data || recallAll()).filter((it) => it.tn >= 4).map((it) => it.ms / it.tn).sort((a, b) => a - b);
    if (means.length < 8) return 3000;
    const half = means.slice(0, Math.ceil(means.length / 2)), med = half[Math.floor(half.length / 2)];
    return Math.round(Math.max(1500, Math.min(4000, 1.5 * med)));
  }
  function recallAdd(a) {
    const data = recallAll(), k = keyOf(a.root, a.tones), it = data[k] || { n: 0, ok: 0, ms: 0, tn: 0, days: {} };
    const timed = a.ms > 0 && a.ms < 20000, good = !!a.ok && (!timed || a.ms <= threshold(data)), now = clock(), day = dayOf(now);
    it.n++; if (a.ok) it.ok++; if (timed) { it.ms += Math.round(a.ms); it.tn++; }
    const d = it.days[day] || { n: 0, g: 0, tail: '' };
    d.n++; if (good) d.g++; d.tail = (d.tail + (good ? '1' : '0')).slice(-TAIL);
    it.days[day] = d;
    Object.keys(it.days).sort().slice(0, -KEEP_DAYS).forEach((x) => { delete it.days[x]; });
    it.last = now; it.label = String(a.label).split('/')[0];
    data[k] = it;
    try { localStorage.setItem(RECALL, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }
  const dayClean = (d) => d.tail.length >= 3 && !d.tail.includes('0');
  // Where a chord stands: 'new' (never played), 'weak' (its latest day did not end clean), 'known' (KNOWN_DAYS
  // clean days) or 'learning'. Also how many clean days it has and whether it has been played today.
  function standing(it, now) {
    if (!it) return { state: 'new', clean: 0, today: false, cleanToday: false, due: false };
    const days = Object.keys(it.days).sort(), clean = days.filter((x) => dayClean(it.days[x])).length, lastDay = it.days[days[days.length - 1]];
    const t = now || clock(), today = !!it.days[dayOf(t)], ago = (t - (it.last || 0)) / 86400000;
    const state = lastDay && lastDay.tail.includes('0') ? 'weak' : clean >= KNOWN_DAYS ? 'known' : 'learning';
    return { state, clean, today, cleanToday: today && dayClean(it.days[dayOf(t)]), due: state === 'known' && ago >= REVIEW_AFTER };
  }

  // Every chord there is to learn: each kind of chord found in the songs (by its notes), on all twelve roots.
  // Kinds are ordered by how often they turn up, so the common ones come first. Each chord carries the symbols the
  // songs write it with (a kind's usual symbol is used where a root never has it).
  const ROOT_NAME = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  // The kinds of chord the grid and the chord drill work on: 7, m7, △7, 6, ø7, m6 and °7, which between them are 95
  // of every 100 chords in the songs. The rest (plain triads, sus, 7♯5, m△7 and rarer) are still recorded when a
  // song brings them, and show under Chords to work on, but are not drilled by root.
  const CORE = ['4.7.10', '3.7.10', '4.7.11', '4.7.9', '3.6.10', '3.7.9', '3.6.9'];
  const core = (songs) => universe(songs).filter((kd) => CORE.includes(kd.sig));
  function universe(songs) {
    const kinds = new Map();
    (songs || []).forEach((s) => (s.bars || []).forEach((b) => (b.ch || []).forEach((c) => {
      if (!c[1] || c[2] === null || c[2] === undefined || !(c[3] || []).length) return;
      const sig = c[3].join('.'), label = String(c[1]).split('/')[0], q = label.replace(/^[A-G][♭b♯#]?/, '');
      const kd = kinds.get(sig) || { sig, tones: c[3], count: 0, quals: new Map(), roots: {} };
      kd.count++; kd.quals.set(q, (kd.quals.get(q) || 0) + 1);
      const r = kd.roots[mod(c[2], 12)] || (kd.roots[mod(c[2], 12)] = new Map());
      r.set(label, (r.get(label) || 0) + 1);
      kinds.set(sig, kd);
    })));
    return [...kinds.values()].sort((a, b) => b.count - a.count).map((kd) => {
      const quality = [...kd.quals.entries()].sort((a, b) => b[1] - a[1])[0][0];
      return { sig: kd.sig, tones: kd.tones, count: kd.count, quality, chords: ROOT_NAME.map((name, pc) => {
        const seen = kd.roots[pc] ? [...kd.roots[pc].entries()].sort((a, b) => b[1] - a[1]) : [];
        return { key: keyOf(pc, kd.tones), root: pc, tones: kd.tones, label: seen.length ? seen[0][0] : name + quality, labels: seen.map((x) => x[0]), count: seen.reduce((n, x) => n + x[1], 0) };
      }) };
    });
  }

  // One round of the chord drill: `n` bars, one chord each. Who gets in, in this order: chords whose last day did
  // not end clean; chords being learned that have not been played today; known chords not played for a week; then
  // up to `fresh` new ones (three unless told otherwise), commonest kind first. Should that not fill the round,
  // chords being learned that were already played today. A round with fewer chords than bars
  // repeats them, weakest first, never the same chord in two bars running where that can be helped: meeting a chord
  // again after others is what makes it stick. rnd: a random function, for tests.
  function round(songs, n, opts) {
    opts = opts || {};
    const rnd = opts.rnd || Math.random, data = recallAll(), now = clock(), all = [];
    core(songs).forEach((kd, rank) => kd.chords.forEach((c) => all.push(Object.assign({ rank, st: standing(data[c.key], now), it: data[c.key] }, c))));
    const by = (f) => (a, b) => f(a) - f(b), last = (c) => (c.it && c.it.last) || 0;
    const weak = all.filter((c) => c.st.state === 'weak').sort(by((c) => -last(c)));
    const owed = all.filter((c) => c.st.state === 'learning' && !c.st.today).sort(by(last));
    const due = all.filter((c) => c.st.due).sort(by(last));
    const fresh = all.filter((c) => c.st.state === 'new').sort((a, b) => a.rank - b.rank || b.count - a.count || rnd() - 0.5);
    const again = all.filter((c) => c.st.state === 'learning' && c.st.today).sort(by(last));
    // opts.only: these chords and no others (today's list), the ones without a clean day today first.
    if (opts.only) { const o = all.filter((c) => opts.only.includes(c.key)).sort((a, b) => (a.st.cleanToday ? 1 : 0) - (b.st.cleanToday ? 1 : 0) || opts.only.indexOf(a.key) - opts.only.indexOf(b.key)); return deal(o, n, rnd); }
    const pick = [], take = (list, max) => { for (const c of list) { if (pick.length >= n || max <= 0) break; if (!pick.includes(c)) { pick.push(c); max--; } } };
    take(weak, Math.ceil(n / 2)); take(owed, n); take(due, 2); take(fresh, opts.fresh === undefined ? 3 : opts.fresh); take(again, n); take(weak, n); take(due, n);
    return deal(pick, n, rnd);
  }
  function deal(pick, n, rnd) {
    if (!pick.length) return [];
    // Fill the bars: everyone once, then the earlier (weaker, newer) ones again, and shuffle without neighbours alike.
    const bars = []; for (let i = 0; bars.length < n; i++) bars.push(pick[i % pick.length]);
    for (let i = bars.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bars[i], bars[j]] = [bars[j], bars[i]]; }
    for (let i = 1; i < bars.length; i++) if (bars[i] === bars[i - 1]) { const j = bars.findIndex((c, k) => k > i && c !== bars[i] && (k + 1 >= bars.length || bars[k + 1] !== bars[i])); if (j > 0) [bars[i], bars[j]] = [bars[j], bars[i]]; }
    // Written the way the songs write it: one of the symbols this chord goes by, so the unusual spellings get read too.
    return bars.map((c) => ({ ch: [[0, c.labels.length ? c.labels[Math.floor(rnd() * c.labels.length)] : c.label, c.root, c.tones]] }));
  }

  // The grid: for each of the core kinds of chord, where each of its twelve roots stands.
  function grid(songs) {
    const data = recallAll(), now = clock();
    return core(songs).map((kd) => ({ quality: kd.quality, count: kd.count, cells: kd.chords.map((c) => Object.assign({ key: c.key, label: c.label, root: c.root, tones: c.tones }, standing(data[c.key], now))) }));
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

  RP.chords = { recallAll, recallClear, threshold, standing, universe, round, grid, CORE, now: () => clock(), dayOf, keyOf, setClock: (f) => { clock = f || (() => Date.now()); }, KNOWN_DAYS, add, all, clear, rows, asksChord, knew, shows, notesOf, cardHtml, fill, MIN, WEAK_BELOW };
})(typeof window !== 'undefined' ? (window.RP = window.RP || {}) : (globalThis.RP = globalThis.RP || {}));
