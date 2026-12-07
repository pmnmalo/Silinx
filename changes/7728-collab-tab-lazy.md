In detail:
- The start-up's budget (#7728, #5093): the Collaboration tab's module (collab-tab.js, with git's, live sharing's and the relay's pages) is loaded as the app starts instead of statically, its tab shown or hidden and its page drawn once it is in, as before: 682 → 664 modules, 3,644 → 3,594 KiB, under the budget kept as it was (682, 3,650 KiB). Test: boot-size.
