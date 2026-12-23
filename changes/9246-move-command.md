In short:

- **Zynq boards: a function moved into hardware:** right-click a C function of a Zynq's program and choose **Move
  Function to the PL**. Silinx HLS makes its hardware and the program calls it as before; **Move Function Back to the
  PS** undoes it, with your changes.

In detail:

- **Move Function to the PL, Move Function Back to the PS (#9246, step 3):** in the text editor's right-click menu, on a
  function of a Zynq device's PS program, on its driver and on its HLS source; the MCP's `move_function`. The HLS source, the
  program's driver and the device's PL function are written in one step: a refusal changes nothing and says its file and
  line, a failure halfway is taken back, one Undo undoes it, and a version of the project is kept first. The arguments and the
  result are integers of 8 to 64 bits by value; one function a device, for now.
