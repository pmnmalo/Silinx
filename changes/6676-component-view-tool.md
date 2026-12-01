In detail:

- **A tool chosen while a bench's component view loads is kept (#6676):** a System project's bench opened in the Circuit
  editor turns its component view on when its module has loaded; on a slow machine a tool chosen meanwhile (the Cable
  tool) was reset to Select, so the next click on a board did nothing. The toolbar's Components button still resets it.
