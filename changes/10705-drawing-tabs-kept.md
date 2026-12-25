In short:

- **Tabs of circuits and register maps:** a register map's tab comes back when the project is opened again, and a copied
  link opens the circuits and register maps that were open.

In detail:

- **Every kind of drawing's tab is kept (#10705):** a copied link's view (`core/design-link.js`) left out the tabs of a
  circuit and of a register map, saying nothing, and the page (`web/js/view-state.js`) did not reopen a register map's
  with its project; who follows another participant's tabs has them too.
