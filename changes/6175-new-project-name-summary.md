In short:

- **New Project's name from Start from:** choosing an example fills an empty name with the example's, and another
  example replaces it while it is still the example's; a name typed is kept.
- **A shorter New Project summary:** no *Synthesis Tool* nor *Simulator* lines (the device's tool and SSim, not asked:
  Design Properties changes the tool).

In detail:

- **The name from Start from (#6175):** `web/js/wizards.js` (`nameFromTemplate`): an empty name, or the one the example
  chosen before gave, becomes the example's name, Empty project empties it; another mode's examples (Start from back to
  Empty project) too; a name typed is never changed. UI tests in `test/ui/new-project-one-page.test.js` (English,
  Portuguese, both interfaces, no warnings).
- **The summary's Synthesis Tool and Simulator lines removed (#6176):** a Board project's Flow is its Preferred
  Language alone, a Circuit project's summary ends with its mode; the tests that read the lines (`new-project-one-page`,
  `projects`, `ssim`, `xc7-vivado-families`) check none is there and the project's tool instead.
