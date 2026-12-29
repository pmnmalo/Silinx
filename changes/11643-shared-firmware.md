In detail:

- **A project shared live no longer sends a Pico's built `.uf2` (`<device>/build/`, #11643),** which no run reads and each build sent again to everyone. The
  built `.hex` beside it is still shared: a follower builds nothing, and their Try it of a microcontroller runs the owner's. The specification says it.
