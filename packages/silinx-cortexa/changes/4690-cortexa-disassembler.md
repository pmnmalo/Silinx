In short:

- A disassembler of the A32 and Thumb instructions but the floating-point and NEON ones.

In detail:

- **The disassembler (#4690):** `disassemble` (`src/disasm.js`, the Thumb state's `src/disasm-thumb.js`) gives an instruction's
  text in the unified assembly language and the address it names; null for one it does not know. `itAfter` follows the IT
  blocks of a listing. Compared with LLVM's disassembler over the encoding spaces (`test/cortexa-disasm.test.js`).
