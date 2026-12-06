In short:

- A multi-device project's FPGA has **(default)** as its HDL language in its Properties: it then follows the project's
  Preferred Language, and its badge in the Design pane shows which.

In detail:

- **A device's HDL language, (default) (#7629):** a multi-device project's FPGA's Properties' HDL language has (default)
  first, as Variant has. Choosing it takes the device's own language and VHDL standard off its part, so the device follows
  the project's Preferred Language (core/preferred-language.js deviceLanguage). The Design pane's badge and project_info
  show the language it resolves to (project_info's node marked `langDefault`), and its drawings' HDL is made again in it.
  Choosing a language sets it again. The MCP's edit_circuit set takes `lang: ''` (and `vhdlStandard: ''`) to clear it
  (core/system-edit.js, core/bench-node.js). A single device's language is its project's (#7191) and has no (default).
