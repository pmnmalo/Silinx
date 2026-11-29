In short:

- **New Skin… and Edit Skin…:** write a skin of your own as its JSON, starting from a small example, or change one
  of yours. It is checked when it is saved, and the reason is shown when it is refused.

In detail:

- **A skin's JSON written in a dialog (#6347):** View ▸ Skin ▸ New Skin… opens a small example's JSON
  (core/skin-store.js skinTemplate, its id free). Edit Skin… opens the JSON of one of the user's skins. There is no
  editor of its own: the text goes through core/skin-check.js and core/skin-svg.js as an imported file does
  (saveSkin). A refused text stays in the dialog with its reason beside it. An edited skin is replaced in its place,
  and an id another of the user's skins has is refused. These are view settings with no MCP tool. Tests: the template
  passes; new, edited and renamed skins; ids kept apart; hostile JSON refused (unit and UI); the Portuguese labels.
