In short:

- The Cortex-M4's DSP instructions and the Cortex-M4F's FPU (single precision), with its exception frame.

In detail:

- **The Cortex-M4's DSP extension (#6647, phase 3):** `src/dsp.js`:
  - the parallel additions and subtractions (S, Q, SH, U, UQ, UH) with GE, and SEL;
  - QADD, QSUB, QDADD, QDSUB;
  - the extends with an addition, and of two bytes;
  - PKHBT, PKHTB, SSAT16, USAT16;
  - the halfword multiplies (SMULxy, SMLAxy, SMULWy, SMLAWy, SMUAD, SMLAD, SMUSD, SMLSD, SMMUL, SMMLA, SMMLS,
    USAD8, USADA8) and the long ones (SMLALxy, SMLALD, SMLSLD, UMAAL), with Q;
  - on the Cortex-M3 each is an undefined instruction, said as such.
- **The Cortex-M4F's FPU (#6647, phase 3):** `src/fpu.js` and `src/fpu-exec.js`, FPv4-SP:
  - VADD, VSUB, VMUL, VNMUL, VDIV, VSQRT, VMLA, VMLS, VNMLA, VNMLS, VFMA, VFMS, VFNMA, VFNMS, VABS, VNEG;
  - VMOV (immediate, register, core registers), VCMP, VCMPE;
  - VCVT to and from integers and fixed point, VCVTB, VCVTT;
  - VMRS, VMSR, VLDR, VSTR, VLDM, VSTM, VPUSH, VPOP;
  - FPSCR's rounding modes, flags, FZ and DN; CPACR's access (NOCP);
  - CONTROL.FPCA and the extended exception frame (S0–S15 and FPSCR, EXC_RETURN's bit 4); FPCCR, FPDSCR, MVFR0,
    MVFR1;
  - a double-precision instruction is undefined.
