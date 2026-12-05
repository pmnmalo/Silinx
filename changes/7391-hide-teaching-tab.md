In short:

- **The Teaching tab hidden for now:** the side panel has no Teaching tab until it is mature; the Project menu's Guided
  Labs… and Exercise… are as they were.

In detail:

- **The Teaching tab hidden, its code kept (#7391):** `core/build-channel.js`'s `TEACHING_SHOWN` (false) and
  `teachingOn()`: hidden in every build, the development build's too; its page asked for (a saved view's) opens the
  Design page; `setTeaching(true)` and `showTeachingTab()` (web/js/teaching-page.js) show it, for its own tests. A unit
  test of the switch, a UI test of the hidden tab (in English and in Portuguese).
