In short:

- **A file renamed again at once:** its editor no longer stays open under a name that is no file.

In detail:

- **A file renamed again while its rename by case alone is running (#12172):** the second rename waits for the first; asked under the name of before, it
  is refused and the console says the name the file has now. The editor could stay open under a name that was no file.
