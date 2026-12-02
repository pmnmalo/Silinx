In short:

- **No profile limits a bench:** an Embedded / SoC project's bench takes a Terminal and an MQTT broker, as a System
  project's.

In detail:

- **No node kind refused by a profile (#6906, its phase 4):** all of Silinx always, what a project holds its bench's: the
  Circuit editor's Parts panel offers every instrument on a multi-device bench, the MCP's edit_circuit and the System's
  edits (core/system-edit.js editSystem) add every node kind; core/project-profile.js nodeKindRefusal and
  systemRuleProfile gone. The profile stays in silinx.json as the bench's plans make it. Docs: modes, PROJECT. Tests:
  project-profile, system-edit, mcp-system-mqtt (an Embedded / SoC project's Terminal and broker; fails on the old
  code), UI system-editor-profile (its Parts panel's instruments).
