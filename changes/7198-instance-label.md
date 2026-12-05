In short:
- An instance is named `u1 : traffic` (its name, then its module) in the Design, Simulate and Implement trees, instead of ISE's `u1 - traffic`.

In detail:
- **The instance's label (part of #7198, #7189's phase 10; the maintainer's choice):** every tree that lists a module's instances (the Design pane's hierarchy and a palette block's composition, Simulate's and Implement's objects: web/js/design.js, web/js/design-comp.js, web/js/task-hierarchy.js) names one `instance : module`, as the MCP's project_info's instances; a module's instance named as the module, its name alone, as before. The UI tests that read the label follow it.
