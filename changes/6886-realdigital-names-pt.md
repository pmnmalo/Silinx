In detail:

- **The Portuguese UI test and RealDigital's boards (#6886):** test/ui/i18n-check.js holds RealDigital among the makers whose
  boards' names are the same in Portuguese (as Digilent's and Terasic's), so 'RealDigital Boolean Board (experimental)' and
  'RealDigital Urbana (experimental)' in New Project's and Design Properties' board lists are no longer read as
  untranslated (since #6643). Tests: ui-i18n-check (new).
