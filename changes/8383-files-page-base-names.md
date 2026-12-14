In short:
- The Files page shows each file under its folders by its own name (`debounce.v`), no longer its whole path; the path is its tooltip.

In detail:
- The side panel's Files page: a file row under its folder rows shows the file's own name, the indent saying where it is; its full path is the row's title and stays its `data-file`, which its actions use; a file at the project's root is shown as before. The rule written in docs/UI-GUIDELINES.md: in a tree with folder rows, an item shows its own name, not its path (#8383).
