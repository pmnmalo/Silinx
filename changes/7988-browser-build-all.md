In short:

- **Build All in the browser edition:** a bench's Build Plan and Build All now run in the browser too, and the
  Implementation tab marks each device as up to date or out of date, as the Silinx application does.

In detail:

- **A bench's Build All and its build plan in the browser edition (#7988):** the plan, its order, its lines and its marks
  in the Implementation tab's tree are the local server's, made in the page: the FPGA devices by the Silinx toolchain, then
  the processors' programs by their toolchains in WebAssembly, one device after another. A device the page cannot build is
  said, with why, and the others go on; Stop ends the one being built. The marks follow an edit, a build, a failed build
  and a reload. A micro:bit's build in the page now keeps its record, so that its mark is right.
- **The build plan of an iCE40, a Gowin or a Cyclone V device (#9571):** it looked for a `.bit` its toolchain never makes, and
  the device stayed "not built" once built, on the local server too; it now looks for its `.bin`, `.fs` or `.rbf`.
