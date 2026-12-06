In short:
- Add Source is one panel: pick the type, name the file, Finish. A module and a test bench still go on to their own page, and Wizard > still opens the type's wizard. The new source goes where you clicked Add (a device's, the bench's, the Library's row), else in the selected row's place.

In detail:
- New Source on one panel (#7615, the maintainer's): the source type list with File name under it; no steps list, no Location (nor New folder…), no More options or Language, no Summary page. The place is the [Add Source] row's, else the selected row's, else the default (design-system.js newSourcePlace, as before), the language the place's; a Module (HDL)'s Define Module and a Test Bench's Associate Source pages follow the panel (Next >), the other types Finish there. The wizard driver's `steps: false` hides the steps list. The location list of #7592 (core/source-places.js, web/js/new-source-location.js) removed. The MCP's new_source keeps its optional location and language.
- The UI and usability tests that went through the old pages follow the panel (pick, name, Finish or Next >).
