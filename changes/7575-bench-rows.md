In short:
- The Design pane's bench row holds the bench's virtual chips (`U1 : helper`, tagged Virtual) and its own modules (`src/`); a bench module no longer shows under a device.

In detail:
- The bench's row in the Design pane (#7575, the last part of #7429): after the devices' rows, each virtual chip on the bench, its label : its module, tagged Virtual (a Library module's tagged Library too), then the bench's own modules (the root's src/, #7427) no chip uses, with no target language's badge (#7516); none of them under a device's row any more, in a single device project (where they were, with the device's language) or a multi-device one. The MCP's project_info says the bench's own modules on a line of their own, its data's modules a bench flag (core/system-layout.js inBench). The user guide's Design pane.
