In short:
- The Design pane's Modules look as its Hierarchy: each module's icon its source type's, its own type's badge only, an [Add Source] in its header; its ×N counts only the instances a top uses, and Silinx's own modules (an ADD8's adder) are not listed.

In detail:
- The Modules' rows indented as the Hierarchy's (Fixes #7393), each module's icon its source type's (Fixes #7394), its source's own type's badge only, no target format (Fixes #7395), its count only the instances in a module a device's top uses or on a circuit (Fixes #7396), none of Silinx's own modules (a palette symbol's composition, a drawing's generated adder; Fixes #7397), an [Add Source] in its header (Fixes #7398); the MCP's project_info the same (core/module-uses.js usedModules, ownModule).
