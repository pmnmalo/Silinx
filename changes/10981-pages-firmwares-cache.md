In detail:

- **The site's build takes the pinned firmwares from GitHub's cache (#10981)**: the Pico's and the Pico 2's firmware and boot ROM and
  the UVM library, as the tests do since #10693, each still checked against its SHA-256. A Pages run failed because their server
  answered HTTP 503.
