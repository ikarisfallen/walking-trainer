// Today's list: a short practice session prepared from where every chord stands (RP.chords), so there is nothing to
// decide before playing.
//
// One tune stays "the tune" for as many sessions as it takes. A session opens with a cold take, once through the
// tune before looking at anything, and what that take shows fills in the rest of the list: a chord drill on the
// tune's chords that were missed or have not had a clean day today, a loop of the four bars where the misses sat,
// the tune once more, and a short review of a tune learned earlier. A tune is learned when every one of its squares
// on the grid is green; the next one is the tune with the fewest squares still to go.
//
// Nothing here goes by the date. The list is "the next session": it waits, half done or untouched, for as long as
// it takes, and a new one is made only once the last is finished. After a week or more away the next session is
// review only. Reviews of learned tunes are spaced by sessions played, not by days.
(function (RP) {
  'use strict';
  const STORE = 'walking-trainer:plan';
  const NEED = { cold: 1, drill: 4, loop: 3, again: 1, review: 1, fresh: 2 }; // takes or rounds before an item is ticked
  const MINUTES = { cold: 3, drill: 4, loop: 2, again: 3, review: 2, fresh: 3 };
  // The drill the tune is played with. It moves on after three days on which the cold take was nine in ten right
  // (first tries, in Step Mode), and stays the same through a session.
  const LADDER = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'b1', 'b2', 'b3', 'c1', 'c2', 'c3', 'c4', 'd1', 'd2', 'e1'], RUNG_DAYS = 3, GOOD = 0.9;
  const BACK_DAYS = 7, MAX_TARGETS = 6, LOOP = 4, DAY = 86400000;
  const C = () => RP.chords;
  const mod = (a, n) => ((a % n) + n) % n;

  const blank = () => ({ v: 1, tune: null, learned: [], n: 0, session: null, lastAt: 0, history: {}, rung: 0, rungDays: {} });
  function load() { try { const s = JSON.parse(localStorage.getItem(STORE)); if (s && s.v === 1) return Object.assign(blank(), s); } catch (e) { /* fall through */ } return blank(); }
  function save(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) { /* ignore */ } }
  function clear() { try { localStorage.removeItem(STORE); } catch (e) { /* ignore */ } }
  const find = (songs, title) => (songs || []).find((x) => x.title === title) || null;

  // The squares a tune uses: its chords of the kinds the grid shows, each once, with the bars it sits in and where
  // it stands.
  function tuneChords(song) {
    const m = new Map(), data = C().recallAll(), now = C().now();
    ((song && song.bars) || []).forEach((b, i) => (b.ch || []).forEach((c) => {
      if (c[2] === null || c[2] === undefined || !c[3] || !C().CORE.includes(c[3].join('.'))) return;
      const key = C().keyOf(c[2], c[3]);
      const x = m.get(key) || { key, root: mod(c[2], 12), tones: c[3], label: String(c[1]).split('/')[0], count: 0, bars: [] };
      x.count++; if (!x.bars.includes(i)) x.bars.push(i);
      m.set(key, x);
    }));
    return [...m.values()].map((x) => Object.assign(x, { st: C().standing(data[x.key], now) }));
  }
  const progress = (song) => { const chords = tuneChords(song); return { chords, total: chords.length, known: chords.filter((c) => c.st.state === 'known').length }; };

  // The next tune: of those not yet learned, the one with the fewest squares still to turn green (two at least,
  // where there is such a tune, so a session has something to work on); then the one with more of its chords
  // already begun; then the order of the song list.
  function pickTune(songs, s) {
    const done = new Set(s.learned.map((x) => x.title)), list = [];
    (songs || []).forEach((song, i) => {
      // Not the exercise sheets in the list (no composer), and 4/4 only: the drills are written a beat to a box.
      if (done.has(song.title) || song.drill || /unknown|^me$/i.test(song.composer || '') || (song.meter && song.meter !== '4/4')) return;
      const p = progress(song), left = p.total - p.known;
      if (left > 0) list.push({ title: song.title, left, begun: p.chords.filter((c) => c.st.state !== 'new' && c.st.state !== 'known').length, i });
    });
    const pool = list.some((x) => x.left >= 2) ? list.filter((x) => x.left >= 2) : list;
    pool.sort((a, b) => a.left - b.left || b.begun - a.begun || a.i - b.i);
    return pool.length ? pool[0].title : null;
  }

  // Learned tunes to play again, the longest overdue first. due and gap count sessions.
  const reviews = (s, max, all) => s.learned.filter((x) => all || x.due <= s.n + 1).sort((a, b) => a.due - b.due).slice(0, max);
  // Today's answers so far, chord by chord, to tell afterwards what one take added.
  function dayCounts() {
    const data = C().recallAll(), day = C().dayOf(C().now()), out = {};
    Object.keys(data).forEach((k) => { const d = data[k].days && data[k].days[day]; if (d) out[k] = [d.n, d.g]; });
    return out;
  }
  // Clean days of every chord, to tell at the end of the session which squares moved.
  function cleanCounts() {
    const data = C().recallAll(), now = C().now(), out = {};
    Object.keys(data).forEach((k) => { const c = C().standing(data[k], now).clean; if (c) out[k] = c; });
    return out;
  }

  function newSession(s, songs) {
    const now = C().now();
    if (!s.tune || !find(songs, s.tune) || s.learned.some((x) => x.title === s.tune)) s.tune = pickTune(songs, s);
    const back = !!s.lastAt && (now - s.lastAt) / DAY >= BACK_DAYS && s.learned.length > 0, items = [];
    if (back) {
      reviews(s, 2, true).forEach((x, i) => items.push({ id: 'review' + i, kind: 'review', song: x.title }));
      if (s.tune) items.push({ id: 'again', kind: 'again', song: s.tune, first: true });
    } else if (s.tune) items.push({ id: 'cold', kind: 'cold', song: s.tune });
    else reviews(s, 2, true).forEach((x, i) => items.push({ id: 'review' + i, kind: 'review', song: x.title })); // every tune learned
    if (!items.length) items.push({ id: 'fresh', kind: 'fresh' });
    items.forEach((it) => { it.count = 0; it.done = 0; });
    s.session = { no: s.n + 1, began: now, tune: s.tune, drill: LADDER[Math.min(s.rung, LADDER.length - 1)], back, items, snap: cleanCounts(), filled: back || !s.tune, finished: 0, active: null };
  }

  // After the cold take: the rest of the list, from what the take showed. miss: { chord key: beats missed }.
  function fill(s, songs, miss, heard) {
    const ses = s.session, song = find(songs, ses.tune), chords = tuneChords(song), m = (c) => miss[c.key] || 0;
    const targets = chords.filter((c) => m(c) > 0 || !c.st.cleanToday)
      .sort((a, b) => m(b) - m(a) || a.st.clean - b.st.clean || b.count - a.count).slice(0, MAX_TARGETS);
    const add = (it) => ses.items.push(Object.assign({ count: 0, done: 0 }, it));
    ses.missed = chords.filter((c) => m(c) > 0).length;
    ses.clean = heard && !ses.missed;
    if (targets.length) add({ id: 'drill', kind: 'drill', keys: targets.map((c) => c.key), labels: targets.map((c) => c.label) });
    if (ses.missed) {
      // The four bars, starting on a phrase, that hold the most of what was missed.
      const len = song.bars.length, weight = song.bars.map((b, i) => chords.reduce((n, c) => n + (c.bars.includes(i) ? m(c) : 0), 0));
      let best = 0, top = -1;
      for (let st = 0; st < len; st += LOOP) { let w = 0; for (let k = 0; k < LOOP; k++) w += weight[(st + k) % len]; if (w > top) { top = w; best = st; } }
      add({ id: 'loop', kind: 'loop', song: ses.tune, start: best, n: Math.min(LOOP, len), len });
    }
    if (targets.length) add({ id: 'again', kind: 'again', song: ses.tune });
    const rv = reviews(s, 1);
    rv.forEach((x) => add({ id: 'review0', kind: 'review', song: x.title }));
    if (!targets.length && !rv.length) add({ id: 'fresh', kind: 'fresh' });
    ses.filled = true;
  }

  function closeSession(s, songs) {
    const ses = s.session, now = C().now();
    ses.finished = now; ses.active = null; s.n++; s.lastAt = now;
    if (Object.keys(s.rungDays).length >= RUNG_DAYS && s.rung < LADDER.length - 1) { s.rung++; s.rungDays = {}; ses.newDrill = LADDER[s.rung]; }
    s.history[C().dayOf(now)] = Object.values(C().recallAll()).filter((it) => C().standing(it, now).state === 'known').length;
    const p = ses.tune ? progress(find(songs, ses.tune)) : null;
    if (p && p.total && p.known === p.total && !s.learned.some((x) => x.title === ses.tune)) {
      s.learned.push({ title: ses.tune, on: now, gap: 2, due: s.n + 2 });
      ses.learnedTune = ses.tune; s.tune = null;
    }
  }

  // What one take added: { chord key: beats missed }, and whether anything was recorded at all.
  function takeDiff(before) {
    const after = dayCounts(), miss = {}; let heard = 0;
    Object.keys(after).forEach((k) => { const b = (before && before[k]) || [0, 0], dn = after[k][0] - b[0], dg = after[k][1] - b[1]; heard += dn; if (dn - dg > 0) miss[k] = dn - dg; });
    return { miss, heard: heard > 0 };
  }
  function finishItem(s, songs, it, diff) {
    it.done = C().now();
    if (it.kind === 'cold' && !s.session.filled) fill(s, songs, diff.miss, diff.heard);
    if (it.kind === 'review') {
      const e = s.learned.find((x) => x.title === it.song), keys = tuneChords(find(songs, it.song)).map((c) => c.key);
      if (e) { e.gap = keys.some((k) => diff.miss[k]) ? 1 : Math.min(16, (e.gap || 1) * 2); e.due = s.n + 1 + e.gap; }
    }
    if (s.session.items.every((x) => x.done)) closeSession(s, songs);
  }

  /* ---------------- what the page calls ---------------- */
  // The session to show: the open one, or a new one when there is none, or when the last was finished on an
  // earlier day.
  function current(songs) {
    const s = load(), now = C().now();
    if (s.session && s.session.finished && C().dayOf(s.session.finished) !== C().dayOf(now)) s.session = null;
    if (!s.session) { newSession(s, songs); save(s); }
    return s;
  }
  const item = (s, id) => s.session.items.find((x) => x.id === id) || null;
  // An item is about to be played: remember where today's answers stand.
  function begin(songs, id) { const s = current(songs); if (!item(s, id)) return; s.session.active = { id, before: dayCounts() }; save(s); }
  // A take, a round or a step run of the item was finished. Returns { done } for the item.
  function played(songs, id, result) {
    const s = current(songs), it = item(s, id);
    if (!it || it.done) return { done: !!(it && it.done) };
    const act = s.session.active && s.session.active.id === id ? s.session.active : null, diff = takeDiff(act && act.before);
    it.count++; s.lastAt = C().now();
    // The tune played well with today's drill: a day towards the next drill.
    if ((it.kind === 'cold' || it.kind === 'again') && it.song === s.session.tune && result && result.total >= 8 && result.ok / result.total >= GOOD) s.rungDays[C().dayOf(s.lastAt)] = 1;
    const clean = it.kind === 'drill' && tuneKeysClean(it.keys);
    if (clean || it.count >= NEED[it.kind]) finishItem(s, songs, it, diff);
    else if (s.session.active) s.session.active.before = dayCounts();
    save(s);
    return { done: !!it.done };
  }
  const tuneKeysClean = (keys) => { const data = C().recallAll(), now = C().now(); return keys.every((k) => C().standing(data[k], now).cleanToday); };
  // The tick box, by hand.
  function tick(songs, id, on) {
    const s = current(songs), it = item(s, id);
    if (!it || !!it.done === !!on) return;
    if (on) { const act = s.session.active && s.session.active.id === id ? s.session.active : null; finishItem(s, songs, it, act ? takeDiff(act.before) : { miss: {}, heard: false }); }
    else if (!s.session.finished) it.done = 0;
    save(s);
  }
  // Another session the same day, once the list is done.
  function another(songs) { const s = load(); if (s.session && !s.session.finished) return; s.session = null; newSession(s, songs); save(s); }
  // Pick the tune by hand: the session starts over on it.
  function setTune(songs, title) {
    const s = load(); if (!find(songs, title)) return;
    s.tune = title; s.learned = s.learned.filter((x) => x.title !== title); s.session = null; newSession(s, songs); save(s);
  }

  const bars = (it) => { const a = it.start + 1, b = it.start + it.n; return b <= it.len ? `bars ${a}–${b}` : `bars ${a}–${it.len} and 1–${b - it.len}`; };
  function describe(it) {
    const data = C().recallAll(), now = C().now();
    if (it.kind === 'cold') return { text: `Cold take: ${it.song}, once through`, note: 'before looking at anything' };
    if (it.kind === 'drill') { const ok = it.keys.filter((k) => C().standing(data[k], now).cleanToday).length; return { text: `Chord drill: ${it.labels.join(', ')}`, note: `${ok} of ${it.keys.length} clean today` }; }
    if (it.kind === 'loop') return { text: `Loop ${bars(it)} of ${it.song}`, note: `${Math.min(it.count, NEED.loop)} of ${NEED.loop} times` };
    if (it.kind === 'again') return { text: `Once ${it.first ? '' : 'more '}through ${it.song}`, note: '' };
    if (it.kind === 'review') return { text: `Review: ${it.song}, once through`, note: '' };
    return { text: 'Chord drill: new chords', note: `${Math.min(it.count, NEED.fresh)} of ${NEED.fresh} rounds` };
  }
  // Everything the page shows: the tune and its squares, the items, which squares the tune uses, how many moved.
  function view(songs) {
    const s = current(songs), ses = s.session, p = ses.tune ? progress(find(songs, ses.tune)) : null, now = cleanCounts();
    const moved = Object.keys(now).filter((k) => now[k] > (ses.snap[k] || 0)).length;
    return {
      no: ses.no, tune: ses.tune, drill: ses.drill || LADDER[0], drillDays: Object.keys(s.rungDays).length, drillNeed: RUNG_DAYS, newDrill: ses.newDrill || null, back: ses.back, filled: ses.filled, finished: !!ses.finished, learnedTune: ses.learnedTune || null, clean: !!ses.clean, missed: ses.missed || 0,
      known: p ? p.known : 0, total: p ? p.total : 0, ring: p ? p.chords.map((c) => c.key) : [], moved, movedKeys: Object.keys(now).filter((k) => now[k] > (ses.snap[k] || 0)),
      learned: s.learned.map((x) => x.title), sessions: s.n,
      items: ses.items.map((it) => Object.assign({}, it, describe(it), { minutes: MINUTES[it.kind], done: !!it.done })),
      next: (ses.items.find((x) => !x.done) || {}).id || null,
    };
  }
  RP.plan = { view, begin, played, tick, another, setTune, clear, pickTune: (songs) => pickTune(songs, load()), tuneChords, NEED, LADDER, load };
})(typeof window !== 'undefined' ? (window.RP = window.RP || {}) : (globalThis.RP = globalThis.RP || {}));
