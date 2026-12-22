In short:

- **Keep the Editor's writes over the version you were asked about only**: when another program changes the file once more
  meanwhile, you are asked again.

In detail:

- **A second change made while the editor's version is being saved is not lost (#9497).** After *Keep the Editor's* in *File
  Changed on Disk*, the save wrote over whatever the file held by then: a source, a drawing, a bench of devices. It writes
  over the version the question was about; a newer one, a file deleted since or made again is asked about in its turn.
