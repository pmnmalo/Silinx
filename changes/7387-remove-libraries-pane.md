In short:

- **No Libraries tab:** the side panel's Libraries tab (the `work` library's modules and their files) is gone; the
  Design pane lists the modules.

In detail:

- **The Libraries pane removed (#7387):** its tab and page (`web/index.html`, `renderLibsPage` of
  `web/js/files-page.js`), its label's translation and icon, the docs' mention; the side panel's tabs are Start, Design,
  Files, Collaboration and Teaching. A UI test asserts the tab and its page are gone, in English and in Portuguese.
