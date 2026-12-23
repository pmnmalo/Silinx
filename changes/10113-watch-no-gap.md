In short:

- A file you change in another program (VS Code, git…) while a project or a document is opening, or while a run starts, is now shown.

In detail:

- **Files changed outside Silinx, none missed for good (#10113):** a file another program changed while Silinx answered Implement,
  Build, Program or Save Version was taken for Silinx's own change, and the page kept showing the old one; it is told now.
  - The `.uf2` Program makes for a Raspberry Pi Pico, and the next build takes away, was said "Changed outside Silinx": it is
    Silinx's own.
  - One changed just after the project's files were read, or while the connection to the server was broken, is shown too.
  - A document whose file changed while it was being opened shows the file as it is on the disk.
  - A drawing read while another program was writing it was closed and not opened again; its document is now kept, and shown
    once the file is whole.
