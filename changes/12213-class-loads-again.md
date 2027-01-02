In short:

- **A class whose pages are loaded again all at once in a shared project:** the ones the relay asks to wait try again by themselves, and nothing typed is lost.

In detail:

- **A page of a shared project loaded again that the relay asks to try again (#12213)** gave up at once, and what its person had typed with no network was
  lost: more than 16 pages of one address (a classroom) loaded again in the same instant. It now tries again for five minutes at most, at times
  that are spread, says so, and keeps what was changed until it is in.
