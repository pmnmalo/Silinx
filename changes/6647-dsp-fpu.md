In detail:

- **The Cortex-M4's DSP instructions and FPU in the emulator (#6647, phase 3):** silinx-cortexm runs the Nucleo's
  STM32F401 programs that use them. That covers C compiled for the hard-float ABI, saturating and SIMD arithmetic,
  and an interrupt that keeps the floating-point context. Its tests, cortexm-dsp and cortexm-fpu, check each
  instruction against a reference written from the ARMv7-M ARM and IEEE 754, assembled and compiled by
  @silinx/clang-arm.
