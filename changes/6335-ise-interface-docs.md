In detail:

- **The docs and pictures: one interface (#6335):** after the ISE style interface's retirement (#6331), the user's
  guide and SYSTEMS.md describe the Silinx interface alone (What Silinx is's "The interface", the features, getting
  started, boards, designing, the emulator, simulating, verifying, HLS: the Silinx way kept where both were given, the
  ISE style's menus, Processes panel and views gone); the ISE toolchain's mentions as they were. `docs/images/hero-ise.webp`
  removed, scripts/docs-screenshots.mjs making the Silinx hero only (another interface's picture would end in its id).
  Tests: docs-images.
