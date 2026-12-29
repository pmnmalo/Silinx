In short:

- **On a bench of several devices, an FPGA's Translate and Map run alone, and Back-annotate Pin Locations is there too, on that
  device's own constraints.** An FPGA with no pin assigned yet can be synthesized there too.

In detail:

- **Translate, Map and Back-annotate Pin Locations for a bench's FPGA (#11281)**, as alone, each with its own state. Back-annotate
  reads the device's own constraints file: the build of a device beside others refuses a port with no pin and says which, so there it finds
  every port with its pin, says it and writes nothing.
- **A bench's FPGA's build starts with Check Syntax (#11281)**, as alone, of that device's own files and the Library's: an error stops it
  before anything is built, and another device's errors do not. The design's warnings are said there, once, not again in the build's log. The MCP's `run_process` with `node` too.
- **A device alone with no top module keeps its project's and its device's rows on the Implementation tab (#11281)**, the note and Set
  Top Module… under them, as beside other devices.
- **An FPGA with no pin assigned beside other devices (#11281):** its own processes run, and say what they say of a device alone: on an
  iCE40, for one, Synthesize ends well; a Xilinx board's says which ports need a pin. They were refused whatever the family. Build All
  and Program All still leave such a device out, said why.
- **MCP (#11281):** `run_process` runs `pins` with `node`.
