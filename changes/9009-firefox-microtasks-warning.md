In detail:

- **UI tests in Firefox: its warning of reordered microtasks is the engine's (#9009):** Firefox logs "The execution of
  microtasks on this page was reordered to avoid unsafe execution." while Import Project's check inflates a zip's
  silinx.json (#8849; Mozilla's bug 2093538), which failed the export / import tests asserting no warnings; the UI harness
  keeps that exact line apart from the page's warnings, as it does a report-only policy's; the product is unchanged.
