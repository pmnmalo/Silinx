In detail:

- **UI tests** that take the browser edition's path use one helper, which gives the page the GitHub sign-in that edition has
  (#9983): without it, the Collaboration tab drawn meanwhile failed the test now and then. A check refuses another one.
