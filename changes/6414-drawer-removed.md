In detail:

- **The narrow screen's drawer removed (#6414):** the ISE style interface's drawer of the side panel over the
  workspace on a narrow screen went with that interface: narrow.js's drawer functions (setDrawer, initDrawer,
  drawerProjectOpened, drawerGiveWay, leftTabClicked, its DRAWER_KEY; initLeftTabs watches the side panel's tabs),
  the header's #drawer-btn, #drawer-scrim, data-drawer and its line of the early script, the drawer's CSS (silinx.css's
  narrow drawer block too) and view-state's viewKept; the Silinx interface's side panel stays docked on a narrow
  screen (#1463). The layout at 820 × 1180, 1366 × 768 and 390 × 844 measured identical before and after. The tests
  of the drawer removed (web-narrow's, the UI tests' closing of it before a narrow screen's checks, their drawer
  button, scrim and data-drawer assertions).
