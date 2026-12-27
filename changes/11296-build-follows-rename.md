In short:

- **A device's build follows it:** a device of the bench that is renamed keeps its build, and one that is removed takes its
  build with it: a device never shows, nor programs, the build of another that had its name before.

In detail:

- **The builds of a bench's devices (#11296):** each device's build is kept under the device's name, and a rename left it
  there: the renamed device was said not built, and another device given the old name had the reports, the memory report and
  the bitstream of the first. The build now moves with the device, still up to date, whatever writes the bench: the bench,
  the device's Properties, the MCP's `edit_circuit`, an Undo, a version restored. Two devices may exchange their names. A
  device removed takes its build away, and one placed starts with none. A device is not renamed or removed while a process
  of the project runs, or when its build cannot be moved: nothing is changed, and the message says what to do. In the local server and in the browser edition.
