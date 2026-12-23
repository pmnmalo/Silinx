In detail:

- **A chip's switch that changes no longer stops Try it (#10062):** with the 4016, 4066, 4051, 4052, 4053, 14529 and
  74CBT3861, a switch that closed or opened stopped the simulation with an error, since a net's voltage is read only when
  it can have changed (#10021).
