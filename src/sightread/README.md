# Prima Vista

A piano sight-reading trainer. Unlimited generated exercises with real harmony
behind them, graded in real time against what you actually play.

Open `/sightread.html` (`npm run dev`, then http://localhost:5173/sightread.html).

## Why it exists

See [`../../COMPETITIVE-ANALYSIS.md`](../../COMPETITIVE-ANALYSIS.md). Short
version: Sight Reading Factory generates endless material but never hears you,
and its piano writing is widely criticised as unmusical. Piano Tree hears every
note but draws on a finite library and progresses by level rather than by
diagnosis. Nobody had combined the two.

## Layout

```
core/
  theory.js      spelled pitches, keys, scale degrees, chord membership
  rhythm.js      rhythm-cell vocabulary, time signatures, metric weight
  harmony.js     functional progressions with cadence planning; voice leading
  generator.js   melody + accompaniment generation from a parameter envelope
  engrave.js     score -> positioned drawing primitives (layout only)
  grader.js      note matching, scoring, per-skill attribution
  adaptive.js    skill ratings, promotion, weakness-targeted parameters
  curtain.js     look-ahead curtain modes and their tick offsets
  levels.js      the 20-level graded path
  audio.js       WebAudio metronome, count-in, reference playback
  midi.js        Web MIDI input
  rng.js         seeded PRNG + the six-character exercise codes
  storage.js     localStorage profile, presets, settings, export/import
components/
  Staff.jsx      SVG renderer for the engraver's output
  PracticeView.jsx  one take: transport, playhead, live colouring, results
  SetupPanel.jsx    the custom exercise builder
  ProgressView.jsx  skill map, note heatmap, score history
  PathView.jsx      the graded path
  Keyboard.jsx      on-screen / computer-keyboard piano input
  TimingStrip.jsx   per-note timing chart shown after a take
  CompareView.jsx   how it stacks up against the incumbents
```

## Notes for maintainers

- **Everything is deterministic from a seed.** `generateExercise({ seed, ... })`
  always produces identical music. That is what makes exercise codes work, and
  it makes bugs reproducible — paste the code from the score header.
- **Ticks, not seconds.** `TPQ = 48` per quarter note, chosen because it divides
  by both 3 (triplets) and 16 (sixteenths). Seconds are derived at playback.
- **The engraver emits data, not SVG.** `engrave()` is pure and testable in
  Node; `Staff.jsx` only draws what it is given.
- **Music glyphs come from Noto Music** (clefs, rests, accidentals) loaded from
  Google Fonts. Noteheads, stems, beams, ties and ledger lines are drawn as SVG
  shapes, so the notation degrades gracefully if the font is unavailable.
- **Timing uses the audio clock**, not `performance.now()` and not MIDI
  timestamps, so playback, metronome and grading all share one time base.
- **Recovery counts pitch errors, not lateness.** A wrong or dropped note opens
  an episode; two clean attacks in a row close it. Notes that are merely late
  deliberately do not count, because a player who is steadily behind the beat
  has a tempo problem (already reported as timing bias), not a derailment —
  counting lag here marked steady-but-slow players as permanently derailed.
- **Three kinds of take are scored differently**, because they measure
  different things. A first read of new music is the real sight-reading
  measurement and the only one that can advance a level. A replay is
  contaminated by familiarity, so it moves the skill map at half weight and
  never promotes — `seenSeeds` on the profile catches replays that arrive via a
  reload or a shared link, not just via the "try again" button. A curtain take
  is measuring reading fluency, not note knowledge, so it is kept out of the
  skill map entirely and tracked under `profile.lookAhead` instead.
