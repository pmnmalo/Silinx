In short:

- The package carries the text of its JavaScript's licence, AGPL-3.0, in its `LICENSE`.

In detail:

- **Its JavaScript's licence in the package (#6279):** `LICENSE` (the GNU AGPL-3.0's text, Silinx's) at the package's root
  and in its `files`; before, the package declared `AGPL-3.0-only` but shipped only the GPL-3.0, the GCC Runtime Library
  Exception's, avr-libc's and the LGPL-2.1's texts (`dist/LICENSES/`). Its README says where each licence's text is.
  Test: silinx-avr-gcc-package (its `files`, its `LICENSE` Silinx's AGPL-3.0).
