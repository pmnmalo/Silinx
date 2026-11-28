In short:

- The MCP server lists fewer tools: git's, a state diagram's settings, Silinx HLS's, the links', the versions' and Merge
  Contribution's are one tool each, with an `action` argument (`git`, `set_fsm`, `hls`, `link`, `versions`,
  `contribution`). The old names still work, with a warning.

In detail:

- **The MCP's tool families (Part of #5520):** tools/list was 139,071 characters, 193 under its budget (#4752); it is
  now 122,437 (87 tools instead of 113). Six families of tools are one tool each, with an `action` argument
  (server/mcp-actions.js `actionTool`): `git` (repositories, clone, init, status, commit, push, pull, log, diff, checks,
  branch, switch, merge), `set_fsm` (outputs, look, condition, encoding), `hls` (simulation, cosimulation,
  synthesis_report, generated), `link` (make, open, list, delete), `versions` (save, list, diff, restore) and
  `contribution` (preview, merge, undo). Their arguments are given once; a call runs the action's own tool, with its
  own schema's checks (an argument another action takes is refused), its version kept before it, its drawings checked,
  its refusal in a design project and its untrusted label, as before. The old names (`git_status`, `save_version`,
  `c_simulation`…) still answer, deprecated: the result's first line says which tool and action replace them. The
  longest descriptions are shorter too (share_project, follow_project, simulate). core/mcp-parity.js names a family's
  tool with its action (`git status`). Tests: mcp-actions (new: the families' schemas, a call by action and by its old
  name, the schema's messages, a family whose actions define an argument differently), the MCP tests calling the
  families by their new names, mcp-parity, mcp-modules, mcp; docs (ai-mcp, classroom, features).
