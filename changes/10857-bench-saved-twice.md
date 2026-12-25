In detail:

- **A device renamed while its bench is saved is renamed once (#10857):** a bench saved just after a device was placed on it
  could be saved a second time beside the next save, and both asked for the renamed device's folder to be moved: the second
  said in the console that the folder was not found, though all was right. A bench's saves are now made one after the other, and
  one that does not end holds the next for 30 s at most.
