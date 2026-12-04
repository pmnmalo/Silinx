In short:

- **The micro:bit's sounds:** `audio.play` of its built-in sounds (`Sound.GIGGLE`…) and of sound effects
  (`audio.SoundEffect`) on its emulated speaker, the sound playing said in Emulate and by the MCP.

In detail:

- **audio's sounds (#7098):** `core/microbit-audio.js` reads CODAL's sound expressions (its fields as
  SoundExpressions::parseSoundExpression reads them) and makes an effect's tones, one each 10 ms along its shape, silent
  where its volume is 0 (the shapes' curves but the linear one and the arpeggios approximated; the randomness, the
  waveform and the fx not modelled). `core/microbit-sounds.js`: the ten built-in sounds' expressions, copied from
  lancaster-university/codal-microbit-v2's source/SoundExpressions.cpp at commit c849b86 (MIT; pinned for the Pins
  workflow; NOTICE, THIRD-PARTY-NOTICES.md). `core/microbit-python-audio.js`: Sound's sounds, `audio.SoundEffect` (its
  fields, defaults, constants, `copy`, the ranges checked), `audio.play` (a sound, an effect or a list of them, on the
  speaker and pin0 as music's, `wait=False` by a timer), `is_playing`, `stop`; an AudioFrame refused with its reason.
  The node keeps the sound playing and those played: Emulate says it with the speaker's tone, the MCP's `simulate` on the
  board's line. Docs (SYSTEMS.md). Tests: microbit-audio (new: the expressions against CODAL's offsets, the tones, the
  program's Sound, SoundEffect and audio.play), system-sim-nrf52-io, mcp-microbit, third-party, UI microbit (Portuguese).
