In detail:

- **The VHDL-93 device's UI test waits for the bench's default view (#8357):** test/ui/device-vhdl93.test.js set the FPGA's
  language on the bench's parts, but opened afresh the bench turns its default view (the boards and their cables) on only
  once that view has loaded. Under load the test found it still off, did not turn it off, and then waited for parts that
  the view hid. It now waits for the editor's `ready` before it looks at the view.
