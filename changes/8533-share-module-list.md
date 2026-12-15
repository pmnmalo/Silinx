In short:

- **Share Project…'s Module list:** it offers only the modules the link opens: a schematic's flip-flops and other
  symbols no longer appear as modules of their own, refused with "The design has no module" once chosen.

In detail:

- **Share Project…'s Module list follows the link's check (#8533):** the list is built from the check the link makes
  (`core/design-link.js` `linkModules`), so no offered choice gives an error; a drawing's HDL, its file or made in
  memory on the bench, gives its drawing's module alone, never the entities it adds for its symbols (`s_fdc` of a
  schematic `s`'s FDC). The MCP's `link` refuses them as the dialog leaves them out.
