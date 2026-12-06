In short:
- Renaming a device's file to a path outside its folder (rtl/core/a.vhd) puts it in the device's folder, and the console names where it went; a path in lib/ stays as typed.

In detail:
- A rename's new path typed outside the single device's folder (#7409, the maintainer's decision): a file or folder of that folder goes in it (basys2/rtl/core/a.vhd), as New Source's Location (#7341); one typed in lib/, the project's shared scope (#7428), and one that starts with the device's folder as typed. The console's line names the new path; the Rename dialog checks that path for a file already there. The MCP's rename_file the same; a file outside the device's folder (the bench's, the Library's) as typed.
