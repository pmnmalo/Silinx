In short:

- **Following a run takes far less network:** while a process runs in a project shared live, only the new console lines are
  sent, not the whole console every second.

In detail:

- **A run's console sent as the lines added (#10139):** the owner sends the lines added since the last second, and the Design
  Summary only when it changes. Measured with a console of 1000 lines, 20 more a second: one follower receives 0.02 Mbit/s
  instead of 1.1, and a teacher following 30 running projects 0.7 instead of 32 (with a Design Summary of 52 KB, instead of 1.5 and 44).
  Who joins or comes back gets the whole console; a follower that misses lines adds none and asks for the whole one. The
  limits and the checks are the same. With a follower of an earlier Silinx in, whole consoles are sent as before.
