In short:

- **A device's language, its top or its settings changed with its bench open** no longer say that the bench "changed on
  disk", nor refuse its save, when no other program changed it.

In detail:

- **The bench written with the project's save is this page's own write (#9474):** a single device's settings (its top, its
  constraints file, its language) are kept on its bench, so saving the project writes `bench.circ.json` too. Since #9329
  the open bench's next save took that for another program's change: "bench.circ.json could not be saved" and "File
  Changed on Disk", as after two changes of the device's language. The save now says which text it wrote over and which it
  wrote (the local server and the browser edition alike), and the bench's save waits for the project's. Another program's
  change, even between two of the page's own, is still asked about.
