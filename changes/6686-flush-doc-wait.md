In detail:

- **Two saves of one document at once no longer hang the page (#6686):** a second save (Save All, an autosave) waits for
  the first one's whole work, the reading again and compiling after it too, not for its save alone, whose promise,
  already resolved, was awaited again and again and starved the page. A save the bench refuses (changed meanwhile) is
  followed by none of that work.
