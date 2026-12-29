In detail:

- **A renamed device's views follow it (#11511):** on a bench of several devices, an FPGA renamed keeps, under its new name, the
  marks of its processes on the Implementation tab and its open views: its Design Summary, its implemented design, its
  schematics, its C model, its timing and power reports. In the browser edition its implemented design stayed under the old
  name, and a device that took that name showed it as its own. Two devices may exchange their names; a device placed
  starts with none, and the views of one taken off are closed. A process asked for a device goes on under
  its new name when it is renamed meanwhile, as by the save the process starts with, and stops, the console saying
  it, when the device is no longer on the bench.
