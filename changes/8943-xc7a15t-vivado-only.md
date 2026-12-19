In short:

- **The Cmod A7-15T builds with AMD Vivado alone:** its Synthesis Tool no longer offers the Silinx toolchain, which has
  no bit database of its XC7A15T and refused it at the build.

In detail:

- **The Silinx toolchain offered for the Artix-7's parts with a bit database alone (#8943):** `toolchainsFor` offered
  it for every XC7A…T (`core/family-profile.js`'s and the toolchain package's part patterns), then `openStatus` refused
  the XC7A15T; the XC7A35T and XC7A100T alone are offered it now, the others AMD Vivado's alone.
