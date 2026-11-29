In short:

- In Portuguese, a few lines no longer come out half translated: a version already saved, Try it's refusals, a KiCad
  part already in the project, the System's Emulation Properties.

In detail:

- **Portuguese patterns reached (#6273):** `t()` takes the first pattern that matches, and 12 of the Portuguese
  patterns were behind an earlier catch-all, so their lines came out half translated ("Versão 3 de top.vhd has it
  already: no version guardada."). The specific patterns now come before their catch-alls (a version already saved,
  the System's Emulation Properties, "Emulação" with its capital as the menu's), the catch-alls of "Try it: …" and
  "… Replace it?" translate their tails (Try it's refusals, a KiCad part's "parts/…: the project has it already"),
  and the patterns written twice or with no source left are gone (the simulation's time offsets, the block RAMs
  of the Design Summary, "Simulate (…)", "Cannot open … in VS Code", "Its System may have … nodes"). A test builds
  a sample text for each pattern (test/regex-sample.mjs) and checks that the pattern taken first for it is its own.
