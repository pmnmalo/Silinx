In short:

- **The micro:bit's sounds as CODAL plays them:** `Sound.TWINKLE`, `Sound.HAPPY` and the other built-in sounds, and
  `audio.SoundEffect`'s curve and logarithmic shapes, follow CODAL's own synthesizer: its curves, its arpeggios' scales
  and their notes' timing.

In detail:

- **CODAL's synthesizer ported (#7187):** `core/microbit-audio.js` plays an effect as codal-microbit-v2's
  SoundEmojiSynthesizer does, its algorithms ported from source/SoundSynthesizerEffects.cpp,
  source/SoundEmojiSynthesizer.cpp and source/SoundExpressions.cpp at commit c849b86 (MIT, Lancaster University;
  pinned for the Pins workflow; NOTICE, THIRD-PARTY-NOTICES.md). The interpolations: linear, curve (2: the sine of the
  step in degrees), exponential rising and falling (5, 6: the end frequency's sine and cosine added), logarithmic (18:
  log10 of the step / 1.95, never under 0), a shape with none its start; the arpeggios (8 to 17) up or down CODAL's
  major, minor, diminished, chromatic and whole-tone progressions, its interval table as built, octave by octave. Each
  step starts at its sample (44.1 kHz) as CODAL's, the last unheard, one step its start frequency throughout; the
  volume ramps in 36 steps (silent where it is 0). The speaker's tones are whole ms; a frequency past 22.05 kHz is
  folded back as its samples sound it (`TWINKLE`: 7 Hz, 2^18 × 9/8 its first note, 8316 Hz heard). Randomness,
  waveform and fx stay out of the tone model. Docs (SYSTEMS.md). Tests: microbit-audio (the shapes and progressions
  by hand, the steps' samples, the volume's ramp, aliasing, edge cases, the ten built-in sounds each ms against a
  reference of CODAL's formulas of its own), third-party.
