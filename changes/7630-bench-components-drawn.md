In short:
- A multi-device project's bench opens showing its components again, every time it opens.

In detail:
- The bench's component view (#6590), its default as a multi-device project's bench opens, is drawn at once (#7630): it was set but drawn only when a board's art loaded later, which #7616's thumbnails drawn near the Parts list's view no longer did, so the bench showed its parts with the Components button off. The UI test circuit-try-boards expects the components each time the bench opens (it passed on the missing draw).
