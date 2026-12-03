# @silinx/msp430-gcc's sources

The package's WebAssembly tools (dist/tools/: cc1, as, ld, ar, objcopy) are GCC 9.3.1.11 and GNU binutils 2.34 as Texas
Instruments distributes them (MSP430-GCC-OPENSOURCE 9.3.1.2, its msp430-gcc-9.3.1.11-source-full.tar.bz2: GCC 9.3.0 and
binutils 2.34 with TI's (Mitto Systems') changes, which msp430-gcc-9.3.1.11-source-patches.tar.bz2 holds as patches against
the upstream sources), under the GNU General Public License version 3 or later (LICENSES/GPL-3.0-gcc-binutils.txt). They are
built by Silinx's script packages/silinx-msp430-gcc/build/build.sh (https://gh.ali360.cloudns.ch/pmnmalo/Silinx), which downloads each
source from the URL it names and checks its SHA-256; the same sources are kept by TI
(https://www.ti.com/tool/MSP430-GCC-OPENSOURCE). For three years from a release of the package, the corresponding source
code is available on request from its author through Silinx's issues (https://gh.ali360.cloudns.ch/pmnmalo/Silinx/issues).

dist/sysroot/ is TI's Linux build of the same toolchain (msp430-gcc-9.3.1.11_linux64): libgcc and the hardware
multiplier's libraries (GPL-3.0 with the GCC Runtime Library Exception 3.1: a program built with them may be under any
licence), newlib 2.4.0 and libgloss with TI's changes (their BSD-style licences: LICENSES/newlib.txt, LICENSES/libgloss.txt).
dist/sysroot/ti/ is TI's MSP430-GCC support files 1.212 (msp430-gcc-support-files-1.212.zip): devices.csv, msp430.h,
in430.h, iomacros.h, and the MSP430G2553's and MSP430FR2433's headers and linker scripts, under the BSD-3-Clause licence
each of them carries (LICENSES/TI-support-files-BSD-3-Clause.txt). The package's JavaScript (src/) is Silinx's, under the
GNU Affero General Public License version 3 only.
