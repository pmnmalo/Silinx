# Teaching with Silinx

[User's guide](README.md)

Silinx was made for a digital systems course: the examples, the labs, the grading and the sharing are a teacher's
tools.

## A course's path

The examples go from the first gates to a microprocessor, and a course can follow them, each step a new way to describe
the same hardware:

1. **Gates and Boolean algebra**: **gates-fpga** (a schematic, a function from its Karnaugh map) and a truth table of one's
   own, its minimal forms and its Karnaugh map ([designing](designing.md)); the guided lab *First steps*.
2. **Chips on the bench**: **breadboard-circuit**, 74LS chips wired on a breadboard and tried live, then resistors, an LED's
   current and the oscilloscope ([circuits](circuits.md)): **rc-circuit** and **oscillator-circuit**, a time constant, thresholds
   and hysteresis; **debounce-circuit**, **pwm-circuit**, **ladder-circuit** and **nightlight-circuit** put them to work.
3. **State machines**: **traffic-fpga** (a state diagram and its lamps' truth table) and **blinky-fpga** (an ASM chart), stepped
   clock edge by clock edge in Try it, then running on their board in Try it.
4. **HDL and simulation**: **stopwatch-fpga** and **clock-fpga** in VHDL and Verilog, their test benches and waveforms
   ([simulating](simulating.md)), a module proved equal to another ([verifying](verifying.md)).
5. **The board**: **pong-fpga**, **vga-fpga** and **uart-fpga**: buttons, displays, a VGA monitor and a serial terminal, emulated and
   then on a real board ([boards](boards.md)).
6. **C to hardware**: **isqrt-fpga**, a C function made into a module ([C and C++ to hardware](hls.md)).
7. **A processor**: **micro80-fpga**, an 8080-compatible microprocessor running its program from a block RAM.
8. **Everything at once**: **lock-fpga**, a combination lock made of every kind of source.

Before a class, **selftest-fpga** checks the boards themselves: each switch on its LED and in hexadecimal on the display
(BTN0), every LED and segment lit (BTN1), one LED and one segment at a time (BTN2), the four digits counting 0 to F (BTN3).
A switch, an LED, a segment or a button that does not do its part shows which board to set aside.

Each example opens as a new project (*New Project…*) or from a link on a slide; [the examples](examples.md) says what
each holds and teaches. The same design in two forms compares them: the Circuit examples (gates-circuit,
breadboard-circuit, traffic-circuit, blinky-circuit, stopwatch-circuit, lock-circuit) are chips on a breadboard and drawings, no HDL.

![New Project: starting from the traffic-fpga example](../../images/new-project.webp)

## Guided labs

*Project ▸ Guided Labs…* opens a step-by-step tutorial beside the project: each step says what to do, and
*Check Step* checks it on the project (a file, a module's ports, the warnings, the simulation's values, a pin…).
Silinx ships labs on gates, traffic, blinky and stopwatch, in English and Portuguese, and a teacher writes new ones
(*Add Source ▸ Guided Lab*). The regular expressions (`/…/`) of one check have 5 seconds together: past them the step is not
done, and the console says that the pattern is the lab's to correct, not the project's.

## Exercises graded automatically

An exercise's tests simulate the student's design and give each test its verdict and points, as Mooshak does for
programs: in the interface, on the command line for a whole class, or as a GitHub Classroom assignment. See
[automatic grading](grading.md) and [GitHub Classroom](classroom.md).

## Sharing

- **A design in a link**, for the slides: *Share Project…* makes a link that opens Silinx on the design, straight in
  Try it (a drawing's, or the top module on its board) or the simulation, the whole project inside the link. Or a QR code.
- **Live**: share the project as you work; the class follows read only, or edits with you. From the site, your
  followers connect to you directly; [a relay of your own](live-relay.md), free on Cloudflare, finds them and carries
  the messages of those whose network blocks a direct path. Reloading the page, yours or a follower's, resumes it:
  the same links, the followers back by themselves.
- **A class at once**: *Follow a Class…*, in the Collaboration tab, opens a page of its own where you follow up to 32 students'
  live shares, a row each: the file they have open, their last activity, their last run. See
  [following a class](#following-a-class).
- **Merge Contribution…** brings a student's or a group's copy back into the project, a drawing merged by its
  objects.
- **GitHub**: a project in a repository (commit, push, pull, branches), a GitHub Classroom assignment too.
- **Versions**: a project's versions, kept by hand and on their own, each compared with now and restored
  ([projects](projects.md)).

### Following a class

1. Each student (or group) shares their project live (*Share Live…*) and sends you the viewers' link.
2. In the Collaboration tab, *Follow a Class…* opens the class's page. *Add Links…* takes the links, one a line, with a name if
   you like: `Group 1, https://…/#view=…`. *Open List…* reads the same lines from a text file.
3. You give your name, and each project is a row. *Needs a look* puts first those whose last run failed, those you are not
   following, then those longest without a change.
4. Click a row to open that student's project, read only, in another tab.

- **The students know:** your name is among who is in their project. You cannot edit from here, even with an editors' link,
  and no student sees another's project through you.
- **The links open the projects.** Silinx keeps them only while the page is open, a reload included. *Save List…* writes
  them to a file, so keep it to yourself. A share that ended needs a new link: *New Link…* in the row's ⋮ menu.
- **When a connection is lost** the row says so, and the page tries again by itself, once a minute after the first 5.
- **On a Silinx server**, open the class on the server the students share on. It keeps 32 shared projects at a time, for
  everyone who uses it.
- **The network:** 30 students typing take little, about 32 KB/s. 30 students all running a process at the same moment take
  less than 1 Mbit/s, after each one's console has come whole once. A student with an earlier Silinx takes more, up to about
  1.5 Mbit/s while a process runs.

- **With an assistant**, `follow_project` with `links` does the same ([the MCP server](ai-mcp.md)). Put the list
  (*Save List…*) in the exchange folder and name the file (`links_file`): the tool then never shows the assistant the links,
  which it would see if you pasted them or if it opened the file itself. What the students do goes to it either way: use one
  you may share that with.

In detail: [the features](features.md#guided-labs).
