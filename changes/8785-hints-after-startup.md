In detail:

- **Start-up (#8785):** the diagnostics' plain-language help (core/hints.js, 50 KiB) is loaded just after start-up
  rather than in it, and the console redraws its messages when it arrives: the eager bundle 3,626 → 3,570 KiB, 645 → 643
  modules. No change of behaviour.
