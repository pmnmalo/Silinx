In detail:

- **The UI tests' ISE style branches removed (#6332):** with the ISE style interface retired (#6331), the UI and
  usability tests keep only the Silinx interface's side: the checks of `SILINX_UI_INTERFACE=ise`, of `data-ui="ise"`
  and of a page with no Tasks layout, the ISE style's branches (its menu bar, Design views, Processes, drawer, toolbar
  buttons, Add Copy of Source), the menu fallbacks by a Portuguese label and the loops over both interfaces are gone;
  `test/ui/interface-actions.js` looks at the tasks alone; the menus' test of the app is the menu bar hidden; the
  changed tests' titles and comments that said "both interfaces" name the Silinx one. The app is unchanged.
