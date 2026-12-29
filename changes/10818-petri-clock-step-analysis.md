In short:

- **A Petri net with inhibitor arcs**: Check and the Analysis explore the clock step too, so they no longer say that a transition the
  hardware fires never fires.

In detail:

- **Inhibitor arcs (#10818)**: two transitions, each inhibited by the place the other fills, fire at one clock edge and never one after
  the other in the token game, which was all that was explored: what follows them was said never to fire. The Analysis has the
  clock steps of several transitions, `t1+t2`, in its reachability graph, and a deadlock that only the token game reaches is said so.
