In short:

- **Import Project:** a zip damaged on its way (a bad download, a failing disk) is refused, naming the damaged file;
  it was imported with that file as it was.

In detail:

- **A damaged zip refused (#11404):** each file read from a zip is checked against the checksum the zip holds of it
  (CRC-32), in Import Project, Merge Contribution, grading and the KiCad packages; a zip whose directory points outside
  it is said to be corrupt, in words.
