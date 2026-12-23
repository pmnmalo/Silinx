In detail:

- **A UI test waits for New Project to end (#8118):** the browser edition's test of Try it on a Post-Synthesis model
  opened the device's row's menu while the new project was still opening: its tree is drawn before the Design page is
  shown, so the row was there but hidden.
