In detail:

- **The follower's UI tests wait for the followed project shown (#6141):** #4002's (in English and in Portuguese) and #5247's
  waited for the follower's project's name, set as its opening starts, and acted while its page still showed the Start
  page, which a slow runner made long; they wait for the Start page gone and the Design tree drawn.
