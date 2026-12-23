In detail:

- **The browser edition's test of an import over a project waits for the new project (#9928):** it read the list of the
  project's files as soon as the project was the open one, before its opening had read it, and failed on a slow machine; it
  now waits for the New Project wizard's last message.
