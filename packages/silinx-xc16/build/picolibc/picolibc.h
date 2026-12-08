/* Silinx (@silinx/xc16, #7816): picolibc's configuration for the PIC24 (pic30-elf, XC16 v2.10's gcc 4.5.1), as meson
   would write it from picolibc.h.in: a global errno, tinystdio (its printf with float and %lld, its exact float conversions: Ryu's, as XC16's rounding: %.0f of 2.5 is 2), one thread, the size
   preferred, libm's IEEE semantics (no errno). double is float's size (32 bits, XC16's default, as the AVR's): libm's
   double functions are its float ones. Installed as <picolibc.h>, which picolibc's headers include first. */
#pragma once
#define __GLOBAL_ERRNO 1
#define __TINY_STDIO 1
#define __SINGLE_THREAD 1
#define __PREFER_SIZE_OVER_SPEED 1
#define __IEEE_LIBM 1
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

/* the PIC24: little endian, double float's size */
#define __IEEE_LITTLE_ENDIAN
#if __SIZEOF_DOUBLE__ == 4
#define _DOUBLE_IS_32BITS
#endif
/* setjmp's buffer: W8 to W14, the return address (two words) and the stack pointer (setjmp.s) */
#define _JBLEN 10
#define _JBTYPE unsigned int

/* gcc 4.5.1 predefines neither the byte orders nor __has_attribute and __has_builtin */
#define __ORDER_LITTLE_ENDIAN__ 1234
#define __ORDER_BIG_ENDIAN__ 4321
#define __BYTE_ORDER__ __ORDER_LITTLE_ENDIAN__
#define __FLOAT_WORD_ORDER__ __ORDER_LITTLE_ENDIAN__
/* the attributes and builtins it has, as __has_attribute and __has_builtin say them (a name not defined is 0) */
#ifndef __has_attribute
#define __has_attribute(x) __silinx_attr_##x
#define __silinx_attr___alias__ 1
#define __silinx_attr___weak__ 1
#define __silinx_attr___used__ 1
#define __silinx_attr___unused__ 1
#define __silinx_attr___section__ 1
#define __silinx_attr___returns_twice__ 1
#define __silinx_attr___pure__ 1
#define __silinx_attr___packed__ 1
#define __silinx_attr___nothrow__ 1
#define __silinx_attr___noreturn__ 1
#define __silinx_attr___nonnull__ 1
#define __silinx_attr___noinline__ 1
#define __silinx_attr___malloc__ 1
#define __silinx_attr___format__ 1
#define __silinx_attr___deprecated__ 1
#define __silinx_attr___const__ 1
#define __silinx_attr___always_inline__ 1
#define __silinx_attr___alloc_size__ 1
#define __silinx_attr___aligned__ 1
#define __silinx_attr___warn_unused_result__ 1
#define __silinx_attr_always_inline 1
#define __silinx_attr_gnu_inline 1
#endif
#ifndef __has_builtin
#define __has_builtin(x) __silinx_builtin_##x
#define __silinx_builtin___builtin_expect 1
#define __silinx_builtin___builtin_unreachable 1
#endif
#ifndef __has_feature
#define __has_feature(x) 0
#endif
#ifndef __has_extension
#define __has_extension(x) 0
#endif
