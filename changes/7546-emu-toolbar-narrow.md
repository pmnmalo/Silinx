In short:

- On a tablet or a narrow window, the System Emulator's ☰ Terminals button no longer runs under its ⋮ menu.

In detail:

- **The System Emulator's toolbar in a narrow window (#7546):** its ⋮ menu sits at the toolbar's right end, but the
  toolbar kept no room for it (web/css/silinx.css: the toolbars that do, the System Emulator's not among them), so its
  `☰ Terminals` (shown under 1024 px) ran under the ⋮ at 768 px and on a tablet; its room kept now. Tests: the UI test
  system-emu-toolbar (a tablet in portrait and 768 px: ☰ Terminals ends before the ⋮ starts).
