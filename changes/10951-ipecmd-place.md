In short:

- **Programming a PIC24 with a recent MPLAB X:** Silinx finds MPLAB IPE's `ipecmd` by itself where MPLAB X 6.35 puts it.

In detail:

- **MPLAB IPE's `ipecmd` found in `mplab_platform/mplab_ipe` (#10951):** Silinx looked for it in MPLAB X's `mplab_platform/bin`
  alone, where 6.35.1 has none, and said it was not installed; it looks in both, the newest version's first.
