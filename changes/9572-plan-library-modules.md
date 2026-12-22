In short:

- **Build All follows the Library:** a device is marked out of date when a Library module it uses changes, and an Arduino or
  another processor that uses a Library drawing is no longer always marked out of date.

In detail:

- **The Library modules in the build plan (#9572):** the modules a device lists are among its plan's sources and in its
  build's record, on the local server and in the browser edition. A processor's record had them and its plan did not ("lib/…
  was removed since its last build", after every build); an FPGA device had them in neither, so an edit left its bitstream
  "up to date". An FPGA device that lists Library modules, built before this change, is built once more.
