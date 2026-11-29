In short:

- **New Project without Product Category:** the field ISE's wizard has, a list of one choice, *All*, that filtered
  nothing, is gone.

In detail:

- **New Project's Product Category removed (#6173):** its select (one option, All) and its label gone from the Create
  New Project page (`web/js/wizards.js`), in both interfaces; its translation removed; the UI tests' fields without it
  (`new-project-one-page`, `projects`), the page checked to have no such select in English and in Portuguese; the
  docs' New Project screenshot made again.
