In short:

- **Try it on what the tools built:** a board alone can be tried on its post-synthesis, post-translate, post-map or
  post-place & route model, not only on its HDL: choose it in **Try it Properties…**, in the device's row's menu.

In detail:

- **A single device's netlist models in Try it (#8118):** Try it Properties…, in a lone FPGA's row's menu, chooses the
  model its Try it, the toolbar's and its bench's run on, as a bench's FPGA's; the model is made first when it is not made
  yet, and made again when the design changed since. A device whose toolchain makes no model does not offer it.
- **The MCP's `try_it` and `set_process_properties` do the same (#8118):** `model` and `try_nodes` are taken for a single
  device's FPGA too.
- **An out-of-date simulation model is known so after a reload (#8118):** its process's mark is kept with the others.
- **A run's lines on a netlist model in Portuguese (#8118):** the model not made yet, out of date, with errors or not made
  has its Portuguese name (Pós-Síntese), as in the choices.
