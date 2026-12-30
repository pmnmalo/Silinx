In short:

- **A project edited live, after a connection is lost:** the changes made around it reach everyone, and a page loaded again comes back in.

In detail:

- **An editor's change that builds on another's the owner does not have yet (#11996)**, a connection lost between them, was refused for
  good, and the owner's project and the others' stayed different. It is now kept until the missing one comes, asked for, two minutes at most.
- **A page loaded again after its network went with no word (#11997)** did not come back in the shared project: it tried for 5 seconds, and the
  relay lets the old connection go only within a minute. It now waits for that, and says so.
