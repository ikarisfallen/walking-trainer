# Walking Trainer

Records you walking a bass line over the changes of a jazz standard, writes out the notes it heard, and judges
them against the chords: five drills that are marked right or wrong, and a free-chorus report that only describes
the line. It was branched from the Rhythm Practice app on 3 December 2026 and keeps that app's recording,
latency calibration, note detection and timing report.

## What is different from Rhythm Practice

- **Notes per bar** (4, 2 or 1, beside the drill picker) sets what is written in every bar: a quarter note on
  every beat, two half notes on beats 1 and 3, or one whole note on beat 1. Each note uses the drill box of the
  beat it starts on, so with 2 only the boxes for Beat 1 and Beat 3 are used and with 1 only Beat 1. Where a bar
  has two chords, each chord's note uses the Beat 1 box. The "2 beats back" rules measure from the last note
  that started at least two beats earlier, which with half and whole notes is the note before. A 3/4 tune gets
  one dotted half per bar for both 2 and 1.
- The written exercise is otherwise fixed. The rhythm generator's options are hidden.
- **Playback** (a checkbox at the top, on by default). After a timed take on the microphone your recording is
  played back straight away with the piano holding the chords, as *Play back take* does. In step mode, where
  nothing is recorded, the finished line is played back on the Lead sound with its chords after the last note. With it off the exercise just ends; *Play it again* still plays it, and *Auto*
  starts the next exercise straight away.
- **Again and Start from the bass.** After a timed take on the microphone (Step Mode off), playing a D presses
  *Again* and playing a G presses *Start*, in any octave. A line above the score says so while the app is
  listening: from a second after the report appears until the next take starts, and not during a playback.
- **Chords to work on.** Every heard beat whose box asks for a note of the chord (the root, third, fifth or
  seventh, a chord tone, a triad note, the nearest or next chord tone, a double stop) is filed under its kind of
  chord (m7, 7, ø7, sus …), in timed takes and in Step Mode (there: right at the first try or not). Approach
  notes, scale steps and *any* are not counted, nor are beats where nothing was heard; a direction rule missed on
  a good chord tone counts as knowing the chord. The *Chords to work on* list under the report shows each kind,
  weakest first, by its last 20 answers; a kind is marked red once it has four answers with fewer than three in
  four right. A row opens the **chord card** of the chord of that kind missed most: its notes on a staff with
  their degrees, the same in words, and the scale. After a timed take the report shows the card of every chord
  missed twice or more in that take (up to three). Tapping any chord symbol on the score opens its card. The
  song data holds the third (or fourth of a sus chord), fifth and seventh or sixth; a 9, 11 or 13 in the symbol
  is added to the card in grey. Kept in this browser only (`walking-trainer:chords`); *Clear* forgets it.
- **Today.** The app opens on a home page that holds nothing but a short practice session prepared for you
  (`js/plan.js`) and the grid of every chord. Tapping an item opens the practice page with its tune, bars and
  drill set up; *Start* plays it; the item ticks itself when it has been played (the box can also be ticked by
  hand). A line across the top of the practice page names the item being played, or the next one, and *‹ Today*
  (or the phone's Back button) leads home again. *Free practice ›* opens the practice page as it is, with no item.
  The ⚙ on that line, on either page, opens the **settings** on a page of their own; *‹ Back* returns to where
  you were. (Calibrate and Speaker test take you to the practice page, where they run.)
  - *One tune at a time.* A tune stays "the tune" until every one of its squares on the grid is green. The first
    tune, and each one after, is the tune in the list with the fewest squares still to go (two at least), in its
    book key: with nothing learned yet that is a blues with three chords. *Change tune* picks another by hand.
  - *The cold take.* Every session opens with the tune once through, before looking anything up. What it shows
    fills in the rest of the list: a **chord drill** on the tune's chords that were missed or have no clean day
    yet today (six at most), a **loop** of the four bars where the misses sat (three times), and the tune **once
    more**. A clean cold take skips all three; its place is taken by a review, or by a drill on new chords.
  - *The chord drill in the list* is ticked when each of its chords has a clean day, or after four rounds. The
    rounds differ, so that a chord is learned by its notes and not as a shape under the hand: round 1 is 1 3 5 7
    (drill 13), to meet the chord; round 2 asks for **one note** of each chord, a degree dealt for each bar (drill
    17, a whole note a bar); round 3 is the chord in a **random order** in every bar (drill 18); round 4 is one
    note again. **What moves a square of the grid:** only the first note played on a chord in a bar, and only when it is not
    the root. The notes after it can come from a shape under the hand, and the root is in the chord's name, so
    neither says the chord is known. Nothing in drill 13 counts. Every answer still counts under *Chords to work
    on*, by kind of chord.
    Drills 17 and 18 are dealt afresh every time they are picked and at every new round; both are in the drill
    list for free practice (17 sets *Notes per bar* to 1, and leaving it sets 4 again). *Chord drill on anything*
    under the grid uses drill 17.
  - *The drill for the tune* is the list's, not yours: a ladder of sixteen drills, A1 to E1, built from bars and
    frames that players and teachers use (the research is `reports/Walking bass drill patterns.md` in the
    practice-calendar repo, not committed). **A**, land on the next chord by a step with the root on beat 1: triad
    then a half step above the next note; the same from below; 1 2 3 5; 1 7 6 5; 1 2 and two half steps up; a double
    approach. **B**, turn the bar round: 1 7 5 3; up one bar and down the next; four different bars in a row.
    **C**, off the root: the fifth on beat 1; the third on beat 1; 3 5 1 7; the nearest chord tone and keep going.
    **D**, two-bar shapes: arpeggio then an exit bar; root up to the fifth and back down. **E1**, the frame real
    lines keep: triad note, anything, chord tone, half step into the next. The tune stays on one drill until the
    cold take has been nine in ten right (first tries, in Step Mode) on three separate days; the next session is
    then on the next drill. The card shows which drill and how many good days. The tune is played timed or in
    Step Mode, whichever was set before the list was started. All sixteen are in the drill list for free practice
    too.
  - *No builder in a list item.* Opened from the list, the practice page hides the song picker and the drill
    builder, and says above the score what the item asks for: the drill's name, the tune and its bars, then one
    icon for every beat of the drill, bar by bar (the same icons the score puts over the notes), with what each
    icon means under them. *Free practice ›* shows the picker and the builder.
  - *Nothing goes by the date.* The list is the next session. It waits, untouched or half done, for as long as
    it takes, and a new one is made only when the last is finished (the next day you open the app, or at once
    with *Another session now*). After more than a week away the next list is review only: learned tunes and the
    current tune once through, with no cold take and nothing new.
  - *Learned tunes* come back for a review, once through, two sessions later; then four, eight and sixteen
    sessions apart while the review is clean, and the next session after one with a miss.
  - *The grid.* A square fills by a third for each clean day and is green at three. Red: missed or slow last
    time. Ringed: the squares of the tune you are on. Dashed: known, and not played for a week. A dot: gained a
    clean day in this session. Kept in this browser only (`walking-trainer:plan`); *Clear* under *Chords to work
    on* forgets it along with the chord record.
- **Click and Drums.** Two switches in the top bar of the practice page, for timed takes. *Click* is the metronome
  all through the take (off: the count-in only; the same setting as *Metronome during take* under Settings,
  Recording, where its volume is). *Drums* plays a recorded drum loop from bar 1 to the end; the count-in stays
  clicks. There are four loops, recorded at 80, 100, 120 and 180 (`drums/`, the ones the song practice app uses),
  and the nearest is shifted in speed to the tempo. 4/4 tunes only. Their volume is the *Drums* slider in Settings,
  next to the click's (100% is the normal level). With a microphone, wear headphones, or the
  drums are heard as notes; a direct USB input does not hear them. Step Mode has no tempo, so neither applies.
- **Chord drill.** The first entry of the song list, "★ Chord drill", is not a tune: it is a round of chords
  picked from the ones still to be learned, one to a bar. *Chord drill on anything* under the grid sets it up in one
  tap: Step Mode, drill **13 · The chord: 1 3 5 7** (root, third, fifth, seventh, one a beat) and 8 bars. The
  same answers are also recorded in every other song and drill.
  - *What is recorded.* Each chord is kept by its root and its notes (C7 and C7♭9 are one chord here, G7 another),
    day by day: answers, how many were right first time, and the time from the note before (Step Mode only) or
    the take's verdict (timed takes). Kept in this browser only (`walking-trainer:recall`).
  - *Known.* A chord is known after three separate days on which its last answers (three at least) were all
    right first time and quick. Quick is 3.0 s to begin with; once eight chords have been timed it is one and a
    half times the median of your quicker half, never under 1.5 s or over 4 s. One good day does not make a
    chord known: recall that holds on a later day is what counts. A known chord comes back for a check after a
    week.
  - *The round.* Chords missed or slow last time come first (up to half the round), then chords being learned
    that have not been played today, then known chords due a check, then at most three new chords, taken in the
    order of how often each kind turns up in the songs. The round is filled by repeating them, never the same
    chord twice running. Pressing *Start* after a finished round deals a new one.
  - *A miss.* In Step Mode the chord's card opens at the first wrong note and closes on the right one, so the
    answer is seen and then played. In the chord drill the missed chord also comes back two bars later (three if
    it is already there), in place of what was there, twice a round at most.
  - *Every chord, by root.* In the Today card: one square for each of the seven common kinds of chord (7, m7, △7, 6,
    ø7, m6, °7: 95 of every 100 chords in the songs) on each of the twelve roots, 84 in all. The chord drill
    deals only these. Rarer kinds (plain triads, sus, 7♯5, m△7) are still recorded under *Chords to work on* when
    a song brings them. Tapping a square opens the chord's card.
  - Degrees on chords without a third or seventh: on a sus chord the **3** box takes the fourth, and on a sixth
    chord the **7** box takes the sixth.
- **Building a drill.** The drill is drawn under the picker as a strip of slash notes, one for each beat that has
  a note, with the mark of its rule in blue above it (the "boxes" in the text below are these notes). Under the
  strip is the list of rules, each with its mark and its name, in a box that scrolls: tap a note, then tap its
  rule. The note stays selected and its rule is highlighted in the list. Tapping a rule with no note selected
  selects the rule instead, and every note tapped after that gets it, until the rule is tapped again. *Rule for beat 2 of 2-chord bars* (under the strip) is a switch, Beat 2 or Beat 4: when a bar has two
  chords, each chord plays Beat 1's rule and then the rule of that beat. Beat 4 is the default. It applies to
  the whole drill and replaces the dots described below. With 2 or 1 notes per bar the strip shows half or whole notes and only the beats that have one; the
  rules of the other beats are kept.
- **Drill** (next to the song picker) chooses what is judged. A drill is four rules, one for each beat of the bar,
  shown in four boxes under the picker. Each box can be:
  - `1 3 5 7 2 4 6`: that degree of the chord sounding on the beat (the chord's own third, fifth and seventh where
    it has them, the rest from its scale);
  - *chord tone (1 3 5 7), no repeat*: the root, third, fifth or seventh, but not the pitch you just played;
  - *triad (1 3 5), no repeat*: the root, third or fifth only, but not the pitch you just played;
  - the *target* rules, which are measured from the **target**: the first note you play on the next chord (or in the
    next bar, when the chord carries on), however many beats away it is. *scale step above target* and *below*,
    *2 scale steps above target* and *below*, *half step above target*, *half step below target*, and the either-side versions: *half step above or below target*, *scale step above or below
    target*, *2 scale steps above or below target*.
    Scale steps come from the scale of the chord you are playing over, not the target's chord. A chord that fits
    more than one key counts in all of them: Em7 is the ii of D, the iii of C and the vi of G, so both C and C♯
    are a scale step above B, and both F and F♯ a step below G. A major seventh chord can be a I or a IV; a
    dominant or a m6 chord has one scale. A key that does not contain the target note itself is left out. The
    single-degree boxes follow the same idea: *6* on a minor seventh chord takes the natural or the flat sixth,
    and *2* the natural or the flat second. These rules and the
    *half step into next* rules go by note name, so an approach note counts in any octave. Drills 8 to 11 use them: over then under, under
    then over, walk down and walk up into the target. In step mode an approach note is accepted when some note that
    fits the target beat is approached correctly by every approach note so far, and the target must then be that note;
  - *half step into next*: a half step above or below the note you play next, or the *from above* / *from below*
    versions. These look ahead;
  - *nearest triad*: the root, third or fifth, whichever is closest to the note you just played.
    These look back, so they never depend on what comes next (this was called
    *(nearest neighbor)*), and *nearest chord tone*: the same with the seventh allowed too. They measure from the note before by note name, reading each note in the octave closest to it inside F1 to A4, so a note heard an octave out still counts. Neither ever asks for,
    or accepts, a note above A4 as it sounds (written A5);
  - *(any)*: not judged.
- Picking a drill fills in the boxes. Changing a box changes what the next take is judged on straight away. Type a
  name and press **Save as new** to keep the boxes as a drill of your own, or **Update** to save the boxes and the
  name over the drill that is selected. A built-in drill you have updated gets a **Reset** button; a drill of your
  own gets **Delete**. With all four boxes on *(any)* nothing is marked and you get the report only.
- Built-in drills: Free chorus; 1 half step into the next bar; 2 chord tones on 1 and 3; 3 chromatic on 2 and 4;
  4 nearest target on beat 1; 5 no 1-3-5-7 bars and no repeats (judged a bar at a time, so the boxes do not apply);
  6 chord tones on 1 and 3 with a half step into the next bar; 7 the same with the third on beat 1.
- In 3/4 the three beats use boxes 1, 2 and 4: the last beat of the bar always takes the fourth box.
- The boxes follow the chords, not just the bar. With two chords in a bar each chord uses boxes 1 and 4: box 1 on
  its first beat and box 4, the one that leads into what comes next, on its last. A chord lasting three beats uses
  boxes 1, 2 and 4, and with a chord on every beat each uses box 1. The dot beside Beats 2, 3 and 4 changes this:
  click the dot on Beat 2 or Beat 3 and the last beat of a short chord uses that box instead of box 4. A two-bar
  drill has a dot row for each bar. The choice is saved with the drill.
- **Chord tone, no repeat** and **triad, no repeat** are the only chord-tone rules (the plain ones were removed;
  built-in drills and saved drills that used them now use these). The
  note may not be the same pitch as the note played just before it. The same note in another octave is allowed. Going back to a note after a different one is fine.
- **Triad note between the last two notes** (↔️🔺, also under "From the note before"): the same rule as the one
  below with only the root, third and fifth counting, both for what lies between and for the nearest-note
  fallback. A seventh lying between the two notes does not meet it.
- **Chord tone between the last two notes** (a rule under "From the note before"): any chord tone lying
  strictly between the two notes before this one, in any octave. D then A on
  Dm7 asks for F. When no chord tone lies between them (or there is only one note so far), it asks for the
  nearest chord tone to the last note, like "nearest chord tone", but never the last note again. When more than one chord tone
  lies between, any of them is accepted. In step mode the beat shows the rule's mark like any other; which case
  applies is said in the status line once a note is played.
- **Answer speed** (the ⏱ button, `speed.html`). In step mode every answer is timed, from the moment the note
  before it was accepted to the moment the right note arrives; wrong tries count towards the time. Each time is
  filed under the chord's root and quality, the rule in that beat's box, and where the beat sits: *on* the chord
  (its first beat), *within* it, or *leading into* it. A beat whose rule looks ahead (half step into the next
  note, any target rule) is filed under the chord of the note it approaches, so being slow to find the note above
  the third of G7 counts against G7 even though Dm7 is sounding. Not timed: the first note of a run, a note taken
  back, a box set to *(any)*, anything over 20 seconds. The page shows averages by kind of answer, by kind of
  chord, and one root-by-answer table per chord quality. Totals are kept in this browser (`walking-trainer:answers`).
- **Play it again.** When a step-mode line is finished it is played once with its chords. A **▶ Play it again**
  button then appears under the step-mode switch and plays it as often as you like, until you start another go or
  make a new pattern.
- **Numbers over the bar.** In step mode the bar being played shows, in blue over each beat, the degree that beat
  has to be (1 3 5 7) wherever its box names one degree; the chord coming up after the bar shows 🎯 with the mark of
  its first beat's box (a bullseye, then 1 or 3) when that box names one degree.
- **The score and the drill builder show the same marks.** Each beat of the bar being played carries exactly the
  mark its box has in the builder and the rule list (`markOf` in `js/walking.js`), with no other wording. In a bar
  with two chords each chord takes box 1 and then the box chosen under "Rule for beat 2 of 2-chord bars", so
  with Beat 4 chosen the four beats show the marks of boxes 1, 4, 1, 4.
- **Icons for the rules.** Every rule has one icon, drawn by the app itself (`js/icons.js`), not an emoji or
  a text character, so it looks the same in the drill builder, the rule list and the score, on every device and
  in light and dark. The vocabulary: a square is a chord tone (1 3 5 7), a triangle a triad note (1 3 5), a
  number that degree, **?** anything; a magnet in front means the nearest one, a two-way arrow between the last
  two notes, ½ a half step; ↑ and ↓ are up and down the line; →, ↘ and ↗ lead into the very next note (either
  side, from above, from below). For the target rules a small ring is the target with a chevron on the side the
  note sits: above, below, two chevrons for two scale steps, one each side for either (a 2 in front for two steps
  either side). In the score a bullseye in front marks the chord coming up. Where a drawing cannot go (screen
  reader labels, the tests) the old text marks from `markOf` are still used.
- **Double stops.** The rule *root + 3rd a 10th above* (group *Double stops*, mark **1+10**) asks for two notes
  plucked together: the root, and the chord's third a tenth above it (a minor tenth over a minor chord, a major
  tenth over a major or dominant one). In step mode with the microphone both notes are heard and both are drawn;
  the low note has to be the root and the top note the right third. With typed notes or MIDI, give the low note
  first and then the top one. A timed take checks both notes too: on a double-stop beat it looks for the second note at the attack, shows both in the report, and marks the beat wrong when only one was heard.
  How it hears two notes: a single note has nothing between its own harmonics, and the top note of a tenth sits
  between the low note's 2nd and 3rd (`tenthOver` in `js/analysis.js`). On these beats a note is reported about
  0.4 s after it starts, not 0.2 s. Only tested on simulated plucks so far, not on a real bass.
- **Up or down the line** (the last group in each dropdown). Eight rules for a line that keeps going one way,
  with stable notes on beats 1 and 3 and movement between them.
  - For the strong beats: *chord tone above the note 2 beats back* (■↑), *chord tone below* (■↓), *triad above*
    (▲↑) and *triad below* (▲↓). Each is measured from the note two beats back, the last strong beat, not from
    the note just before, so whatever is played in between does not matter. The note has to be in the chord and
    higher (or lower) by anything up to an octave; the same note an octave away counts. The first note of the
    exercise has nothing to be measured from, so any chord tone will do.
  - For the beats between: *scale step up from the last note* (↑), *scale step down* (↓), *half step up* (½↑)
    and *half step down* (½↓), measured from the note just before. A scale step is the next note that way in any
    scale the chord fits.
  - A chord-tone or triad line that runs out of room may turn round: when the next such note that way would be
    below F1 or above A4, one the other way is accepted.
- **How notes are written.** Each note is spelled to fit the chord it is played over, counting letters from the
  chord's root as the symbol spells it: E♭ G B♭ D♭ over E♭7, D♯ and F♯ over B7, C♭ as the third of A♭m7. Where
  that would need a double sharp or double flat, the plain name is used. When the pitch reader is unsure which
  octave a note was in (the same note an octave away scored nearly as well), or reads it outside F1 to A4, the
  note is placed in the octave nearest the last three notes.
- **4 bars.** The third choice beside *1 bar* and *2 bars*: four rows of boxes that come round again through the
  exercise. Switching to it starts Bars 3 and 4 as Bars 1 and 2 with every up and down swapped (above for below,
  up for down, in the target and half-step rules too), so two bars that climb are followed by two that come back
  down. Every box can still be changed. Drill **12 · Up two bars, down two bars** is built this way: a chord tone
  above the last strong beat on beats 1 and 3 of bars 1 and 2, one below on beats 1 and 3 of bars 3 and 4, and
  anything on beats 2 and 4. When it comes round, bar 5 beat 1 is still measured from beat 3 of bar 4.
- **1 bar / 2 bars** (beside the drill picker) sets how long the drill is. With 2 bars there are two rows of boxes,
  Bar 1 and Bar 2, each with its own Beat 1 to 4. Bar 1's rules are used in the first bar of the exercise and every
  second bar after it, Bar 2's in the bars between. Switching to 2 bars starts Bar 2 as a copy of Bar 1; switching
  back keeps Bar 1 only. A saved drill remembers its length.
- **Step mode** (the *Step Mode* checkbox at the top) takes the tempo away. Press Start and play one note at a time:
  a note that fits the rule for its beat turns green and the cursor moves on; a note that does not is shown in red
  with the reason, and the cursor waits. There is no metronome and no count-in, and each chord sounds once when
  you reach it (if "hear chords" is on). A leading rule is checked in two halves: the leading note is accepted when
  it is a half step from some note that fits the next beat, and the next beat must then be the note it leads to.
  **Back one note** takes back the last accepted note. Step mode needs the microphone or MIDI, and does not work
  with drill 5, which is judged a bar at a time. It reads each note about a quarter of a second after the attack.
- After a take the staff shows the notes it heard on a bass clef, with each note's degree in the chord under
  it. In a drill, green noteheads followed the rule and red ones did not (hover for the reason); a blue notehead beside a red one is a note that would have fitted. The lane under
  the staff still shows timing.
- Under the timing stats: the drill score, the first few misses, and "The line" (roots on new chords, how each
  chord was reached, chord tones on strong beats, arpeggio and repeated bars, steps, range).
- Timing is not judged unless you turn on *Judge timing as well as note choice* (Settings, Recording). With it off,
  the timing score, early and late marks, note lengths, the lane under the staff and the progress chart are hidden;
  timing is still used to work out which beat each note belongs to.
- Pitch is written an octave above where the bass sounds, as bass parts are.
- Intonation is never judged. Each note is named from where the take as a whole sits between the semitones, so a
  fretless line played consistently sharp or flat is read as the notes that were meant. "The line" says how far off
  centre the take was and how many notes strayed more than 25 cents from there.
- In Step Mode the note just heard is not taken a second time while it is still ringing: a string left to ring
  swells when a finger shifts on it, and that used to count as the answer to the next beat. The same note counts
  again only when it is plucked again, which more than doubles its level (or after it has been stopped).
- The pitch of each note is read over the whole note and told apart from a string that is still ringing
  (`pitchOver` in `js/analysis.js`; `node tools/test-pitch.js` measures it on a simulated bass).
- Without an instrument plugged in, notes can be typed by letter name (below), so drills and step mode work with that too.

`js/walking.js` holds the judging and has no audio or page code; `node tools/test-walking.js` checks it on
lines whose verdicts are known. Nothing here has been tried with a real bass yet.

The rest of this file is the Rhythm Practice manual, which still describes recording, calibration, the
metronome and the timing report. Its sections on rhythm levels and note values no longer apply.

## Run it

```bash
python -m http.server 4181   # then open http://localhost:4181
```

Use the local server rather than opening `index.html` directly: the piano
samples only load over http (without them the app says so and plays no piano),
and some browsers only allow the microphone / MIDI on `localhost` or https.

## Install it as an app

Open the hosted page (https://ikarisfallen.github.io/walking-trainer/) and install it: in Chrome or Edge on a
computer, the install icon at the right of the address bar (or menu → *Install Walking Trainer*); in Chrome on
Android, menu → *Add to Home screen*; in Safari on an iPhone or iPad, Share → *Add to Home Screen*. It then opens in
its own window and works without a connection: pages, scripts, songs and piano samples are kept on the device by
`sw.js`. The Lead voice's guitar samples come from another site and are kept only once they have been heard online.
When a new version is pushed, the installed app picks it up the next time it is opened with a connection. Saved
drills, progress and answer times stay on the device they were made on.

## Using it

The **Settings** (Score, Pattern, Root notes, Recording) are on a page of their own, opened with the ⚙ on
the top line of the home page and of the practice page. The Progress card sits below the score on the
practice page.

1. **Practice on → Standards** (default; the switch and song picker sit above the score) — pick one of the 152 iReal Pro charts
   from `song-practice/songs/Songs.html` (or **Random song**). The sheet shows the
   whole form: repeats, 1st/2nd endings, D.C./D.S. al Fine/Coda and intros are
   written out, with section marks and bar numbers. Note placement is free:
   chord symbols sit at their own beat, which may fall on a rest or inside a
   held note, and each note plays (and is checked against) the chord sounding
   when it starts. Beat 1 is no more likely to have a new note than any other
   beat: it rests more often, and in Random a note can tie over the barline.
   **Bars** (in the Score section of the settings) sets how much to play: *Whole form*, or
   4–32 bars. An excerpt starts on a random phrase — bar 1, 5, 9, 13…, in
   every meter — and wraps to the top of the form if it runs past the end; the
   header says which bars (e.g. "Bars 13–16, then 1–4 of 16") and the sheet
   shows the song's own bar numbers. **New** picks another excerpt.
2. **Rhythm** — pick a level (1–5) or tweak it yourself: note values (whole →
   16th, eighth triplets), dotted notes (off by default), syncopation and how
   many rests (neighbouring rests are merged and written on the beat). Any change makes a new rhythm; **New** (N) rolls another.
   The **Rhythm** dropdown sets how the bars relate. **Random** makes every bar
   its own, and notes may tie over any barline. **Loop** repeats one 2-bar
   rhythm across all the bars.
   **Call and Response** (the default) writes 4-bar phrases: bars 1–2 share
   one rhythm (the call), bars 3–4 answer with something new — sometimes bar 3
   opens by quoting the first half of the call.
   Sometimes the response crosses the barline: bar 3's last note is tied into
   bar 4. If bar 4 has a chord on beat 1, only a short note (a beat or less)
   is tied, as a jazz push: it's played early with bar 4's chord. A tied note
   is one attack — don't replay it on the tied-to beat — and its length counts
   both halves.
   Lines of music hold 4, 2 or 1 bars so phrases stay together. A line with
   fewer than 4 bars (before a new section, or at the end) keeps its bars the
   usual width and ends early rather than stretching across the page.
3. **Practice on → Exercises** — generated bars instead of a song: choose the bar
   count (2–32, with **Bars** in the Score section), time signature, which of the 12 roots can appear (default just C) and
   the max root changes per bar.
4. **Listen** (L) — count-in, metronome, the current chord held quietly in the
   background (root low, 3rd/5th/7th above), and a note of the chord on every
   slash, with a cursor following along. **Listen plays** (Settings → Metronome
   & feel) picks that note: **Root** (default), **3rd**, **5th**, or **Triads**
   (a random root, 3rd or 5th on each note, the same line every time until a
   new rhythm), kept in the octave E3–E♭4. It also applies to *Hear the
   pattern during take* and to **Play back take**. Exercises have roots only,
   so they use a major triad. The score scrolls inside its own
   white box (the controls stay where they are), and only when it's too tall
   to fit: then, during Listen and a take, it keeps the line you're on at the
   top so the lines after it are in view.
5. **Start** (R) — count-in, then play along. With **Random song** ticked
   (next to Start), each Start first picks a random song and writes a new
   rhythm on it; with **New rhythm** ticked, it writes a new rhythm on the same
   song (or a new exercise). So you can keep pressing Start for fresh
   sight-reading. **Again** (T) records the same pattern again, whatever
   those boxes say. Input can be:
   - **Audio** — pick a mic or USB device (such as a Mustang Micro) under *Audio
     input*, then Calibrate; each input keeps its own latency. Onset detection finds your notes; with *Check root pitch*
     on, each note's pitch class is compared with the current root (works for
     single notes, not strummed chords). Use headphones so the click doesn't
     bleed into the mic.
   - **MIDI** — any connected keyboard/controller (Chrome / Edge). Exact timing and pitch.
   - **Type notes** — type the note names on the computer keyboard: A to G for the natural, Shift + letter for
     the sharp, Alt + letter for the flat. A typed note has no octave, so the first goes in the lowest octave of
     the range (F1 to A4) and each one after that in the octave closest to the note before. Press on the note,
     hold, release at the end of its value; it works in step mode as well. While a take or step mode is running
     this way the app's N, L, R and T shortcuts are off (Esc still stops) and the browser's Alt shortcuts are
     cancelled.

   Tick **Chords during take** to hear the chords held in the background while
   you record (without the rhythm on top; *Hear the pattern during take* plays
   both). With a mic, use headphones so the piano isn't heard as your notes.

   **Note length** is graded too (*Check how long notes are held*, on by
   default): each note must sound for at least *Hold at least* (default 75%) of
   its written value, and must stop before a following rest. A quarter played
   over a whole note is marked "held 25%". The release comes from MIDI note-off,
   the key/pad release, or — on the mic — the next note, a sharp drop in level
   (muting the string), or the sound dying away into the room's background
   noise. Plucked and struck notes fade while held, so a slow fade isn't a
   release, and a note that fades out on its own is never marked short (it can
   still ring "too long" into a rest, so mute on rests). Values shorter than 0.2 s
   (fast 16ths) are judged on timing only. A wrongly held note gets half credit.
6. **Review** — after a take the results go straight onto the sheet. Slashes
   are coloured (green on time, blue early, orange late, red missed, purple wrong
   length), and a lane under each staff shows every written note as a block as
   long as its value with a bar inside for what you played (attack tick to
   release): it should start at the block's left edge and fill it. Each block
   runs from its note to the next, under the notes. Hover a
   block for its numbers. A summary bar above the sheet gives the score,
   hits, misses, extra notes, average offset (rushing/dragging), spread, length
   and root accuracy, tips, scores of earlier takes, and **Play back take**,
   which plays your recording with no metronome or count-in, with the chords and
   rhythm on top (the **Chords** slider sets how loud they are over your take).
   After a mic take, **Hear what it heard** plays the click, your recording
   quietly, and a piano note two octaves above each note the app detected, for
   as long as it heard it ring: a pluck with no piano note on it was missed, and
   a piano note with no pluck under it is an extra.

**Clicks** (Settings → Metronome & feel) picks what the metronome plays, for
Listen and a take: **Beats** (every beat), **8ths** (every "&" too, softer and
lower than the beat, including the count-in), or **2 & 4** (only the even beats,
like a jazz hi-hat; the count-in still clicks every beat so you can find 1). Calibrate always clicks beats only. The **Click** slider (Settings → Metronome & feel) sets the metronome volume (0–200%, 100% is
the normal level). It applies right away, even mid-take, and is remembered.

**View** (Score section) picks the notation: *Rhythm on the stave* (default)
writes the rhythm as slash noteheads on the stave itself; *Slashes, rhythm
above* shows beat slashes on the stave like a chord chart, with the rhythm in
small notation between the stave and the chord symbols, each note over the
slash or gap where it falls.

**Show count** (on by default, Score section) writes the count under each bar
(1 & 2 & 3 & 4 &, or 1 2 3 4 5 6 in 6/8), right under the notes that fall on it.
A circle around part of the count shows how long each note lasts; rests have no
circle. With the count shown, notes are spaced in proportion to time so they
sit over their syllables. Turn it off and every note gets the same room, as on
printed music, so the spacing no longer hints at how long each note is.
(The chart view always spaces the small rhythm by time, to keep it over the
slashes.)

**Feel** (Settings → Metronome & feel) sets where the "&" of each beat falls: *Straight*
(halfway), *Light swing* (58% of the beat), *Medium swing* (62%) or *Triplet
swing* (67%, the third triplet). Listen, the 8ths click and grading all follow
it, so a swung "&" counts as on time. The eighths are still written straight, as
on a jazz chart. 6/8 and written triplets aren't swung.

After each take the summary also shows your spread **on beats** and **on &s**
separately, and **& at**: where your "&" eighths actually landed between your
own beats (50% straight, 67% triplet swing), measured from where you put the
beats. A tip says when that's well off the Feel, or when your &s are much
looser than your beats.

**Progress** (under the score) keeps every graded take in this browser: song,
bars, tempo, feel, note values, rests, score, average offset and spread (all,
beats, &s) and the swing you played. Pick what to show (*Takes like this one* —
same feel, note values and rests — *Same feel*, or *All takes*) and the measure
to chart. Each take is a dot, the line is the average of the last 5, and dashed
lines mark new days; hover a dot for its details. The table lists the latest
takes. **Export CSV** downloads the whole log; **Clear log** deletes it.

A good routine for eighths on standards: Rhythm *Custom* with only **Eighth**
on (rests 0% for continuous lines, 20–35% for broken ones), pick a Feel, 8 or
16 bars, and watch *Spread on the &s* come down over the weeks before raising
the tempo.

**Show cursor** (on by default, Score section) highlights each note as
it's played during Listen and a take. Turn it off to keep your place yourself,
as in a real reading; the score still scrolls line by line.

**Esc** stops; **Space** toggles Listen.

### Calibrate latency

Audio hardware adds delay, so do **Calibrate** once per setup (per input type):
play or tap along with 8 clicks and the median offset becomes the latency
correction. Calibrate with the same sound you practise with: for pizzicato,
pluck along, since a tap or a bowed note has a different attack. If the report
says you're consistently late or early but it felt right, recalibrate.

Play-along calibration takes your average offset as the latency, so it also
cancels any habit of playing early or late. With a mic, **Speaker test**
measures the hardware alone: take headphones off, turn the speakers up, and stay
quiet while the mic records 12 clicks. The median delay from each click being
scheduled to it being heard becomes the latency, and then your own tendency
shows in the report. Practise on the same output afterwards (wired headphones
are fine; Bluetooth adds its own delay). A direct input such as a Mustang Micro
can't hear the speakers, so use play-along calibration with it.

**Set latency from this take** (under a take) does the same from a take you
just played: if every note came out late or early by about the same amount,
it adds that amount (the median of the take's notes) to the latency. The
delay can drift between sessions, so this is a quick fix when the first take
of the day comes out all late. Like Calibrate, it also cancels any habit of
playing ahead or behind.

Each audio note is marked where its level starts to rise, not where its sound
surges most. A plucked string blooms for a few to tens of milliseconds after
the attack you hear, by an amount that changes with the string and how hard
you pluck, so marking the bloom made pizz notes look late and scattered.
A finger click and the bloom that follows it count as one note, starting at the
click. Over a louder note still ringing, a new note's start can't be told from
the ringing, so it is marked where its sound surges. Plucking a string that is still ringing
first stops it with the finger, so the level dips and comes back about as loud
as before; a climb of at least 6 dB out of such a dip counts as a new note. The *On-time window* (default ±50 ms) sets what counts as on time.

### Checking the timing against the click

After a mic take, **Save audio** downloads the recording as a WAV file. Its
comment holds the take's timing as JSON (when each click and note was
scheduled, and where the app heard each note), in seconds from the start of
the recording.

To check whether a report reflects your playing or the note detector, record
with the speakers on so the click is in the recording too, then run:

    node tools/analyze-take.js take-20261112-201500.wav

It finds each click as the mic heard it and the start of each of your notes
(below 300 Hz, so the click doesn't count), and prints for every note:
your attack against the click (every hardware delay cancels, since both went
through the same mic), the detector's mark against your attack, and a
summary. The app's detector is run with the clicks subtracted (the median of
all the recorded clicks is the click alone), and any mark still sitting on a
click is left out. The summary also says when the latency setting doesn't match
the setup. Use a low note, played on the beats, with the earphones out.

## Songs

`songs.js` is generated — rebuild it after adding songs to the iReal playlist:

```bash
node tools/build-songs.js ../song-practice/songs/Songs.html songs.js
```

The parser and form expansion are copied from `song-practice/app.js`, plus two
fixes: a 2nd ending is never looked for past the next repeat block (Minor Swing
lost its A section without this), and D.C./D.S. al Coda jumps from the "To Coda"
sign rather than replaying everything before the coda.

## Files

- `js/rhythm.js` — pattern generator (placement rules keep the rhythms readable:
  short notes don't cross beats, syncopation only on off-beat eighths; song
  bars are filled chord-span by chord-span).
- `songs.js`, `tools/build-songs.js` — the standards and their builder.
- `drums/` — four 4/4 drum loops (four bars each), copied from the song practice app.
- `js/notation.js` — VexFlow slash-notation rendering (`vendor/vexflow.js`, v4.2.2).
- `js/audio.js` — metronome, piano (song-practice's: a Tone.js Sampler over the
  Salamander Grand, release 1.2 s, −3 dB, bus 0.4, Tone.Reverb 2.2 s / 0.18 wet;
  `vendor/Tone.js` v14.8.49, samples A1–C6 in `piano/`, see `piano/CREDITS.txt`),
  mic capture, MIDI, tap timing.

Script and style URLs in `index.html` carry a `?v=` stamp so browsers don't run
stale code; bump it when you change those files.
- `js/analysis.js` — spectral-flux onsets (backtracked to the start of each attack), YIN pitch, take grading.
- `js/progress.js` — the saved progress log, its chart and table.
- `tools/analyze-take.js` — checks a saved take's notes against the click in the same recording.
- `js/app.js` — UI, settings, transport and report.
- `manifest.webmanifest`, `sw.js`, `js/pwa.js`, `icon-*.png`, `apple-touch-icon.png` — what makes the app installable.
  `sw.js` lists every file it keeps for offline use: add new files there and raise its `CACHE` name.
  `tools/make-icons.js` draws the icons.
