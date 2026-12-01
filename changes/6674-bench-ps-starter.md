In detail:

- **The bench's save writes a Zynq's PS starter program (#6674):** a Zynq board on a System's bench whose PS program is
  named in its Properties but not in the project gets its starter program when the bench is saved, said in the console,
  as the System editor's save did (core/zynq-ps.js psWrites).
