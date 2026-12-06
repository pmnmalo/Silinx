In short:
- Add Source no longer asks the language: a new source takes its place's (its device's, else the project's Preferred Language); More options, folded, lets you choose another one.
- Add Source's Location is a list of the project's places: the bench, each device's folder and its folders, the Library (lib/); New folder… adds one.

In detail:
- New Source asks no language (#7592, the maintainer's decision, "Um só", then "Mais opções"): one Module (HDL) and one Test Bench, in the place's language (its device's, else the project's Preferred Language with its VHDL standard); a folded More options holds a Language choice preset to it, a device's source's only, folded again each time, nothing kept. Changed afterwards in Source Properties or the Preferred Language as before.
- New Source's Location is a list of the project's places (core/source-places.js, web/js/new-source-location.js): the bench's (the root's src/ and sim/), each device's folder and the folders it holds, the Library's (lib/, lib/sim), a guided lab's labs/; a microcontroller's program and a PS's in their node's folder; its default the kind's folder (a module's src/, a test bench's sim/) of the place the dialog opened at; New folder… one more in the folder chosen, a name refused beside the fields on Next > as before (#6271).
- The MCP's new_source: its location names the same places (lib: the Library's, the root's src and sim: the bench's, rather than in the device's folder, #7341); its language still optional.
