In detail:

- **The D registers' transfers on a single-precision FPU (#7151):** VLDR.64, VSTR.64, VLDM, VSTM, VPUSH and VPOP of D
  registers, and VMOV between two core registers and a D register, run on the Cortex-M4F's and the Cortex-M33's FPUs
  (D0-D15 are S0-S31 two by two); they were refused as double-precision instructions. GCC's `vpush {d8-d15}` among
  them.
