/* Silinx (@silinx/mips-gcc, #11103): picolibc's configuration for the PIC32MX360F512L (MIPS32 release 2, no floating-point
   unit), as meson would write it from picolibc.h.in: a global errno, tinystdio (its printf with double and %lld, its exact
   conversions: Ryu's), one thread, the size preferred, libm's IEEE semantics (no errno). Installed as <picolibc.h>, which
   picolibc's headers include first. MIT licence. */
#pragma once
#define __GLOBAL_ERRNO 1
#define __TINY_STDIO 1
#define __SINGLE_THREAD 1
#define __PREFER_SIZE_OVER_SPEED 1
#define __IEEE_LIBM 1
#define __HAVE_CC_INHIBIT_LOOP_TO_LIBCALL 1
#define __HAVE_BITFIELDS_IN_PACKED_STRUCTS 1
#define __IO_DEFAULT 'd'
#define __IO_C99_FORMATS 1
#define __IO_LONG_LONG 1
#define __IO_FLOAT_EXACT 1
#define __NEWLIB_VERSION__ "4.3.0"
#define _NEWLIB_VERSION "4.3.0"
#define __NEWLIB__ 4
#define __NEWLIB_MINOR__ 3
#define __NEWLIB_PATCHLEVEL__ 0
#define _PICOLIBC__ 1
#define _PICOLIBC_MINOR__ 8
#define _PICOLIBC_VERSION "1.8.12"
#define __PICOLIBC__ 1
#define __PICOLIBC_MINOR__ 8
#define __PICOLIBC_PATCHLEVEL__ 12
#define __PICOLIBC_VERSION__ "1.8.12"
#define __OBSOLETE_MATH_FLOAT 1
#define __OBSOLETE_MATH_DOUBLE 1
