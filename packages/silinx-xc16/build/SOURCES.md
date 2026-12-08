# @silinx/xc16's sources

The package's WebAssembly tools (dist/tools/: cc1, as, ld, ar, bin2hex) are Microchip's MPLAB XC16 C compiler v2.10 as
Microchip publishes its source (v2.10.src.zip: GCC 4.5.1 with Microchip's pic30 back end, under the GNU General Public
License version 3 or later, LICENSES/GPL-3.0-gcc.txt; GNU binutils with Microchip's pic30 port, "acme", under the GNU
General Public License version 2 or later, LICENSES/GPL-2.0-binutils.txt), with Silinx's patches
(packages/silinx-xc16/build/patches/). They are built by Silinx's script packages/silinx-xc16/build/build.sh
(https://gh.ali360.cloudns.ch/pmnmalo/Silinx), which downloads the source from the URL it names and checks its SHA-256; Microchip
keeps the same source on its XC16 compiler's page (https://www.microchip.com/xc16). For three years from a release of the
package, the corresponding source code is available on request from its author through Silinx's issues
(https://gh.ali360.cloudns.ch/pmnmalo/Silinx/issues).

dist/xc16/bin/c30_device.info is the devices' database the tools read (each device's memory, its registers, its
features), Microchip's file from the same source archive (src/c30_resource/src/c30/c30_device.info), trimmed to the
package's devices by packages/silinx-xc16/build/devices.mjs (their records alone, byte for byte as the archive's). It has no
licence of its own: it is distributed as part of Microchip's GPL source archive, under that archive's terms, as the
tools that read it (Silinx's decision, #7811, #5491).

dist/sysroot/include/ holds GCC's freestanding headers from the same source (gcc/ginclude/, gcc/glimits.h: GPL-3.0-or-later
with the GCC Runtime Library Exception 3.1, LICENSES/GCC-runtime-library-exception.txt: a program that includes them may
be under any licence). dist/sysroot/silinx/lib/libgcc.a holds the runtime's helpers (32-bit division, 64-bit integers,
float and long double arithmetic) built from GCC's libgcc2.c and config/fp-bit.c in the same source, with Silinx's
configuration and wrappers (packages/silinx-xc16/build/libgcc/, build/libgcc.mjs): GPL-3.0-or-later with the same GCC
Runtime Library Exception, so a program linked with them may be under any licence; Microchip's own (its libpic30) are not
in the source and not used. dist/sysroot/silinx/ (the PIC24FJ1024GB610's header, linker script and crt0, and its
libpic30.a and <libpic30.h>: the delays, packages/silinx-xc16/build/libpic30/) is Silinx's own, as is
dist/xc16/bin/config/24FJ1024GB610/configuration.data (#pragma config's table of the configuration words, written by
packages/silinx-xc16/build/config.mjs from the device's data sheet in the format XC16's cc1 reads; Microchip's own is
not in the source),
generated from its PIC24 emulator's register map (packages/silinx-pic24), under the MIT licence as silinx-pic24 is
(LICENSES/MIT-silinx-runtime.txt), so that a program built with it may be under any licence. dist/sysroot/silinx/lib/libc.a
and libm.a and dist/sysroot/picolibc/include/ are picolibc 1.8.12 (https://gh.ali360.cloudns.ch/picolibc/picolibc, its release's
picolibc-1.8.12.tar.xz, checked by its SHA-256 in build.sh), Copyright Keith Packard, the Newlib Project and the
authors its COPYING.picolibc names: BSD-style licences, that file as it is in LICENSES/picolibc.txt; built by the
package's tools with Silinx's configuration and port (packages/silinx-xc16/build/picolibc/, build/picolibc.mjs: MIT, as
the runtime). The package's JavaScript
(src/) is under the GNU Affero General Public License version 3 only.
