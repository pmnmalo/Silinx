In short:

- **VHDL-93 by default:** a new project's Preferred Language is VHDL-93 (New Project, the MCP's new_project, Change
  Mode, a project or an example with none of its own); an example's own language still wins.

In detail:

- **The default Preferred Language in one place (#6416):** `core/preferred-language.js`'s `DEFAULT_LANGUAGE`
  (VHDL-93) and `hdlLanguageOf` (a project's HDL, the default when none is set) replace about thirty inline fallbacks of
  core/, server/ and web/js; New Project preselects it, and the MCP's new_project writes it into a new project as New
  Project does (none given: the default). Tests: preferred-language, mode-change, mcp-settings; UI
  new-project-example-language (an empty project's VHDL-93 preselected, no warning).
