In detail:

- **Three CodeQL alerts corrected, with the same results (#10365, #10367, #10368):** the Portuguese pattern of a top made
  for its board (`web/js/i18n-project.js`) could match a line of many `000 = ` two ways each and backtrack exponentially
  (js/redos, alert #278): its generics are now separated by `, ` always, with the same translations. A plain Verilog case's
  item with x or z bits is translated to VHDL with no replacement, where `-` was replaced by itself
  (`core/translate-vhdl-case.js`, alert #279). The MCP server's "(the bench not written)" is put after an error's first line
  by its lines rather than by a first replacement (`server/command-store.js`, alert #281).
