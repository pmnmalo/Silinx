In detail:
- The Design pane's context menus (the project's, its modules' and files', Add to Project…'s dialog) moved out of web/js/design.js into web/js/design-menus.js as they were, loaded when one opens (not at the page's start-up), design.js keeping their names (part of #7198: room for the Design pane's Modules and Hierarchy). UI test: design-menus.
