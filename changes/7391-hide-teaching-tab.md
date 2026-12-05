In short:

- **The Teaching tab hidden for now:** a release has no Teaching tab in the side panel until it is mature; the Project
  menu's Guided Labs… and Exercise… are as they were.

In detail:

- **The Teaching tab behind the build channel's switch (#7391):** `core/build-channel.js`'s `TEACHING_IN_RELEASE`
  (false) and `teachingOn()`, as Systems' (#5202): in a release the tab is hidden and its page asked for (a saved
  view's) opens the Design page; the development build keeps it; its code is kept. A unit test of the switch, a UI
  test in a release's channel (no tab, in English and in Portuguese).
