# Getting started with Silinx (step by step)

[User's guide](README.md)

![New Project: starting from the traffic-fpga example](../../images/new-project.webp)

No programming tools or git needed. **Way 1, in the browser, does it all**: Way 2 is another way of
running the same Silinx, on your own computer.

| I want to… | Use |
|---|---|
| write VHDL/Verilog, draw schematics and state machines, wire digital circuits on a breadboard (74xx and 4000 ICs, tried live), simulate, **synthesize** and **program a Basys2 / Nexys2 board**, write and emulate a microcontroller's program | **Way 1**: in the browser, nothing to install |
| work offline, keep the projects as folders with any browser, program with the installed tools (Adept, openFPGALoader…), or use **AMD Vivado** or **Intel Quartus Prime** for other boards | **Way 2**: run Silinx locally (installs Node.js once) |

---

## Way 1: in the browser (simplest)

The quickest: open **https://pmnmalo.github.io/Silinx/** in your browser (the latest release; your
projects are kept in that browser. The development version, with the changes not released yet, is at
https://pmnmalo.github.io/Silinx/dev/, its projects kept apart) and go to step 4. Or download it, to work offline:

1. Open the **[latest release](https://github.com/pmnmalo/Silinx/releases/latest)**.
2. Under **Assets**, click **`Silinx.html`** to download it.
3. Double-click the downloaded file. It opens in your browser (Chrome, Edge, Firefox or Safari).
4. On the Start page click **New Project…**: its first page, **Start with**, asks what the project starts with ([project starts](modes.md)), three cards: **Circuit** (gates, flip-flops, circuits on a breadboard, schematics, truth tables and state machines, drawn and simulated, with no board: nothing of HDL or FPGA flow shown; its **Circuit Type**, Digital or Analog, chooses the examples offered; it starts on its bench, a full breadboard and its 5 V supply wired to its rails, with a function generator and an oscilloscope for Analog, or from an example: Digital's gates-circuit, breadboard-circuit, traffic-circuit, blinky-circuit, stopwatch-circuit, lock-circuit, or Analog's rc-circuit, oscillator-circuit, debounce-circuit, pwm-circuit, ladder-circuit, nightlight-circuit), **Single device** (the default, one device: an FPGA board and its device, what follows) or **Multi-device** (several devices linked). Its next page, *Create New Project*, asks the project's name and, below it, an FPGA board's board and device and the preferred language (none for a Circuit or a Multi-device; the synthesis tool, Silinx by default, is changed in Design Properties). Choose in *Example* **Example: gates** (logic gates drawn as a schematic: a good first example), **Example: breadboard** (74LS chips wired on a breadboard, counting a button's presses: a digital circuit, see [circuits.md](circuits.md)), **Example: traffic** (a pedestrian crossing: a state diagram and a Boolean algebra), **Example: blinky** (or *pong*, a game for two, *stopwatch*, *clock*, *vga*, a picture on a VGA monitor, *isqrt*, a C function made into hardware, *uart*, an echo over the serial port to a terminal, or *micro80*, an 8080-compatible microprocessor running a program) or **Empty project**. After the examples come the **Test design: …** entries: designs Silinx itself is tested with (schematics, state diagrams, C programs for Silinx HLS), each with its test (a test bench, or the C program's `main()`), to see what Silinx does with each kind of source. An empty project starts with no source: add its top with **[Add]** on the device's row of the Design pane, or **Project ▸ Add Source…** (HDL, a schematic, a state machine, a truth table, a Petri net, a circuit, a C or C++ function for Silinx HLS) and **Set as Top Module**. Afterwards, placing a device on its bench is what changes it ([Project modes](modes.md)).

That's all. Things to know:

- The commands named below by their menu (**File ▸ …**, **Project ▸ …**) are on the Start page, under the header's
  **Settings** (⚙), in the Design pane's right-click menus, and in the command palette (**Ctrl+K** / **Cmd+K**: type
  the command's name).

- Your projects are saved **inside this browser** on this computer. To keep a copy or move it to
  another computer use **File ▸ Export Project (.zip)…** (and **File ▸ Import Project
  (.zip)…** to load it back, from the zip or from the project's folder, the one with its silinx.json; it also opens a `.silinx.json` project bundle of an earlier version). Clearing the browser's data deletes them.
- **Or keep them in a folder on your disk** (Chrome or Edge): **File ▸ Open Workspace Folder…**
  (also on the Start page) and choose a folder, for instance a new `Silinx-projects` folder in your
  Documents. Each project is then an ordinary folder in it (`silinx.json`, its bench `bench.circ.json`, a folder
  per device, `lib/` with the modules they share, and `build/` with the bitstream: [a project's
  folder](projects.md)), the same as Silinx running locally (Way 2): the
  folder opens there too, and a project's folder can be zipped and handed in. The browser remembers
  the folder; when it asks for permission again, click **Reopen Silinx-projects** (the File menu's, or the Start page's).
  A refresh of the page may need it too: the project that was open is then not lost, and the middle of the window says
  which one waits, with a **Reopen <project>** button that brings it back where it was. If the browser's question offers
  to allow the folder on every visit, choose that and it does not ask again.
  **File ▸ Copy Browser Projects to the Folder** copies the projects you already had in the browser,
  and **File ▸ Use Browser Storage** goes back to the browser. The Start page's **Where Projects Are Kept** says
  where they are. The first time Silinx opens in Chrome or Edge, the console offers **Choose a Workspace
  Folder…** or **Keep in This Browser**; with a folder chosen, the projects already in the browser can
  be copied or moved into it (a move asks before deleting them from the browser). Firefox and Safari
  cannot open a folder: there the projects stay in the browser. A project kept only in the browser and not
  backed up for 7 days (exported as a Silinx project, or committed to GitHub) is said once in the console when
  it opens, with **Export Project (.zip)** and **Store Project in a GitHub Repository…** buttons.
- **Implement Design** and **Generate Programming File** run the Silinx toolchain in the browser
  (Basys2, Nexys2, Nexys3, Atlys and iCEBreaker boards; the first run downloads its tools from the site, about 100 MB, then the
  browser keeps them; the downloaded `Silinx.html` too): the bitstream (`<top module>.bit`, e.g. `blinky.bit`) is downloaded.
- **Program the board from the browser** (Chrome or Edge, or Chrome on an Android tablet; Firefox
  and Safari cannot reach USB devices; the page opened from the site's address, not from the
  downloaded file): connect the board's USB cable, switch it on, then **Configure Target Device ▸ Program
  FPGA** and choose the board in the list the browser shows (only the first time). On Windows, if
  Digilent Adept is installed, its driver holds the board: give it the WinUSB driver with
  [Zadig](https://zadig.akeo.ie) to use it from the browser. On Linux, allow access to the board with a
  udev rule (`SUBSYSTEM=="usb", ATTR{idVendor}=="1443", MODE="0666"`). To store the design in the
  board's flash (PROM), so that it starts at power-up, select the PROM (XCF02S / XCF04S) in the chain
  and click **Program PROM**, with the mode jumper on ROM (Basys2: JP3).
- **On an iPad or a tablet** (Safari, or the tablet's browser): editing, drawing, simulation and
  **Generate Programming File** work. **Chrome on an Android tablet also programs the board**, as
  on a computer (checked on a Samsung tablet; the board on the tablet's USB port); Safari on an iPad cannot reach USB devices (program
  the downloaded `.bit` from a computer or an Android tablet). The projects stay in the browser, which iPadOS may clear after some weeks
  without use: keep a copy with **File ▸ Export Project (.zip)…**. A tablet has less
  memory, so a large design may fail in synthesis. The right-click menus open with a **long press**
  (hold a finger still for half a second); two fingers move a drawing and a pinch zooms it. In portrait the side panel (Design) is shown or hidden
  with the header's side panel button, and the editors' properties open over the drawing (**Properties**).
- **On a phone**: open a project, an example or a link, read the documents (read only there), simulate and run a design on its board (Try it); one pane at a time, switched by the bar at the bottom (*Panels*, *Document*, *Console*). Editing,
  implementing and programming the board need a tablet or a computer (see [Features](features.md#on-a-phone)).
- **A link for your slides**: right-click the project in the Design pane, **Share Project…** (a copy), then **Generate** (the link made, then
  **Copy**, **Show** or **Show QR Code**): the link opens Silinx on the design, in Try it (a drawing's, or the design on its board) or the simulation, the whole project inside it (see the README,
  *A design in a link*).
- The interface opens in Portuguese when the browser is in Portuguese; **Settings (⚙) ▸ Language** changes it.

### Programming the board from the browser on Windows

Chrome and Edge reach a USB board only through Windows' **WinUSB** driver. Digilent Adept (installed with
Adept, Xilinx ISE or Vivado, as on most lab computers) gives the Basys2 / Nexys2 its own driver, and FTDI's
driver takes the FTDI boards (Basys 3, Nexys A7, Arty A7, Cmod A7, iCEBreaker, UPduino v3, ULX3S, Tang Nano 9K, Tang Primer 20K). Then either:

- the board is **missing from the browser's list** of USB devices, in Chrome and in Edge alike, and the
  console says *no board chosen* once the list is closed; or
- the browser lists the board but cannot open it: the console says *the board cannot be opened (Access
  denied.)…*.

Both lines have a **Help: The Board on Windows** button that opens this section. To see which driver has
the board: Windows' Device Manager, with the board connected and switched on. Under *Digilent* or *Jungo*
(*Digilent USB Device*), or *USB Serial Converter* for an FTDI board, it has Adept's or FTDI's driver; under
*Universal Serial Bus devices*, with WinUSB as its driver, the browser can use it. A board shown nowhere, or
as an *Unknown USB Device*: check the cable (one that carries data, not only power), the power switch,
another USB port.

1. Close Digilent Adept, iMPACT, Vivado's Hardware Manager and the Silinx application: one program at a
   time can use the board.
2. Download [Zadig](https://zadig.akeo.ie) and run it, with the board connected and switched on.
3. **Options ▸ List All Devices**, choose the board (*Digilent USB Device*, *Basys2*, *Nexys2*, or
   *Dual RS232-HS (Interface 0)* for an FTDI board), choose **WinUSB** as the driver and click
   **Replace Driver** (or **Install Driver**).

   **The board is not in Zadig's list?** Windows may still keep it with Digilent's (or FTDI's) driver. Remove
   the device first, then run Zadig again:
   - open the **Device Manager** (right-click the Start button ▸ *Device Manager*), with the board connected
     and switched on;
   - find the board (under *Digilent* or *Jungo*: *Digilent USB Device*; an FTDI board: *USB Serial
     Converter* under *Universal Serial Bus controllers*); Device Manager's *View* menu, *Show hidden devices*, shows it too if
     it is greyed out;
   - right-click it ▸ **Uninstall device**, tick **Attempt to remove the driver for this device** (*Delete
     the driver software for this device* in older Windows) and click **Uninstall**;
   - unplug the board, plug it in again, and close and reopen Zadig: in **Options ▸ List All Devices** it
     now appears (with no driver, or with *Unknown Device*); give it **WinUSB** as above.

   An administrator's rights are needed for this too. Removing Digilent's driver this way also removes it for
   Adept: to use Adept again, reinstall Adept (or its *Digilent Adept Runtime*).
4. Unplug the board and plug it in again, then click **Program FPGA**: the browser shows its list of
   USB devices; choose the board (only the first time).

Adept, iMPACT and Vivado no longer see the board while it has WinUSB: to use them again, put Digilent's
(or FTDI's) driver back in Windows' Device Manager (the board ▸ *Update driver* ▸ *Let me pick*).

**In a lab** (for teachers and the computers' administrators): Zadig needs an administrator's rights, so
students usually cannot run it themselves, and the driver it installs stays for every user of the computer
(once per computer and board model). Choose one setup per room: WinUSB, for Silinx in the browser; or
Digilent's driver, for Adept, iMPACT and the Silinx application run locally. A board that moves between
rooms of both kinds is given its driver again in each.

The browser shows its list only right after a click: if the console says *the browser did not show its
list of USB devices*, click the button again. If it says *no board chosen*, the list was closed with no
board: check the cable and that the board is switched on (a board missing from the list on Windows: its
driver, as above).

---

## Way 2: run Silinx locally (Node.js)

The same Silinx, running on your computer instead of the site: projects as folders in
`Silinx-projects` with any browser, synthesis offline, the board programmed with the installed tools
too (Digilent Adept, openFPGALoader, xc3sprog, adepttool) or from Firefox and Safari, and AMD Vivado
or Intel Quartus Prime for the boards the Silinx toolchain does not support yet.

### Step 1: install Node.js (once)

Silinx runs on **Node.js**, a free program.

1. Go to **https://nodejs.org** and download the version marked **LTS**.
2. Run the installer and accept the defaults (Next, Next, Install).
   - **Windows:** keep the option *Add to PATH* ticked (it is by default). You do **not** need the
     extra "Tools for native modules".
   - **macOS:** open the downloaded `.pkg` and follow the steps.
   - **Linux:** use the installer or the package manager instructions of nodejs.org (a distribution's
     own `nodejs` package may be too old). Node.js 22.22.3 or later on 22, or 24.15.0 or later, is
     needed (an older one is refused at start, with the version it needs).

### Step 2: download Silinx

1. Open the **[latest release](https://github.com/pmnmalo/Silinx/releases/latest)**.
2. Under **Assets**, download **`silinx-<version>.zip`** (for example `silinx-15.22.1.zip`).
   - Don't use the green **Code ▸ Download ZIP** button or "Source code": that version does not
     include everything Silinx needs (it still works, but the first start needs Internet to
     download the missing parts).
3. **Unzip it** (extract it) to a folder you will find again, e.g. *Documents*:
   - **Windows:** right-click the zip ▸ **Extract All…** ▸ Extract. Don't run it from inside the zip.
   - **macOS:** double-click the zip.
   - You get a folder called **`silinx`**.

*Optional, to make sure the file is the release's (for example one you got from a course page):* the
release lists each file's SHA-256 checksum in its notes and in the file **`SHA256SUMS`**. Download
`SHA256SUMS` into the same folder and, in a terminal there, run `sha256sum -c SHA256SUMS --ignore-missing`
(Linux) or `shasum -a 256 -c SHA256SUMS --ignore-missing` (macOS): the file must say `OK`. On Windows,
`Get-FileHash silinx-<version>.zip` in PowerShell prints the checksum to compare with the notes'.
Each file also has GitHub's build provenance attestation (it was built by the repository's Release
workflow from the version's tag): with the [GitHub CLI](https://cli.github.com),
`gh attestation verify silinx-<version>.zip --repo pmnmalo/Silinx`.

### Step 3: start Silinx

Open the `silinx` folder and double-click the launcher for your system:

| System | Double-click |
|---|---|
| Windows | **`Start Silinx.bat`** |
| macOS | **`Start Silinx.command`** |
| Linux | **`start-silinx.sh`** (or run `./start-silinx.sh` in a terminal) |

A black window (the Silinx server) opens and then your browser shows Silinx at
**http://127.0.0.1:8642**.

- **Keep the black window open** while you work. Closing it stops Silinx.
- Closed the browser tab by mistake? Go to http://127.0.0.1:8642 again, in the same browser, while the window is open
  (or double-click the launcher again).
- Double-clicking the launcher when Silinx is already running just opens the browser again.

**First time only, you may see:**

- **Windows: "Windows protected your PC"**: click **More info ▸ Run anyway**.
- **Windows Firewall** asks about Node.js: click **Allow** (Silinx only listens on your own computer).
- **macOS: "cannot be opened because it is from an unidentified developer"**: right-click
  (or Ctrl-click) `Start Silinx.command` ▸ **Open** ▸ **Open**. Next time a double-click is enough.

### Step 4: use it

- Start page ▸ **New Project…**, *Example* **Example: gates** for a first look (AND, OR, NOT and NAND gates in
  a schematic: a 4-bit prime-number detector on the switches and two LEDs), **Example: traffic** next (a
  pedestrian crossing: its controller a state diagram, its lamps a Boolean algebra), **Example: blinky** to explore a
  complete design, or **Empty project**.
- Your projects are saved as normal folders in **`Silinx-projects`** in your user folder
  (Windows: `C:\Users\<you>\Silinx-projects`, macOS: `/Users/<you>/Silinx-projects`).
  You can copy them, back them up, or zip them to hand in.
- **Rename Project…** (File menu, the project's right-click menu in the Design pane, a recent project's on the Start
  page) changes a project's name: its folder is renamed (a git repository's with its `.git`, its GitHub repository
  kept), and the project stays open with its tabs. Not while an implementation runs or while the project is shared live.
- **Open in VS Code** (the editor Silinx finds on this computer: VS Code, VSCodium or Cursor): right-click a text file
  (HDL, C, constraints) in the Design pane or its tab for the file, the project for its folder (**Open Folder in VS
  Code**); each save there is shown in Silinx.
- **The Collaboration tab** (the side panel's last; with no project open, beside Start: the sign-in, Open from GitHub Repository…): a project in a GitHub repository (a GitHub Classroom assignment's
  too), Commit…, Push, Pull, Changes… (its changed files, in a window), History… and GitHub's checks; Store Project in a GitHub Repository… or Open from GitHub Repository…
  for one with none (README, "A project on GitHub"); and its Sharing box: Share a Copy…, and live sharing: Share Live…,
  who is in, Stop Sharing.
- **File ▸ Export Project (.zip)…** starts with the software it goes to: **Xilinx ISE** produces a zip that opens in Xilinx ISE 14.7; **Silinx** saves the whole Silinx project (ASM charts and schematics included), reopened with **File ▸ Import Project…** (which finds the project's format in its files: no software to pick); a Silinx project's folder (the one with its silinx.json) imports there too, as an ISE project's does. AMD Vivado and Intel Quartus are shown disabled: Silinx does not read or write their projects yet. An imported project came from outside: it runs Xilinx ISE and programs a board only once you press **Trust Project** in the console, where it says so when the project opens. A design and simulation project (no FPGA) has no software to choose: it is exported as a Silinx project.
- The interface opens in Portuguese when the browser is in Portuguese; **Settings (⚙) ▸ Language** changes it.

### Updating Silinx

Download the new `silinx-<version>.zip`, unzip it and use the new folder (you can delete the old
one). **Your projects are not inside that folder**, so they are kept.

---

## Synthesis and programming a board with Silinx running locally (optional)

In the browser (Way 1) nothing more is needed for the Basys2 and Nexys2. Running Silinx locally
(Way 2), these need up to two more things. Your teacher may provide them already set up.

1. **For the Basys2 and Nexys2 boards, nothing:** the *Silinx toolchain*, the default mode,
   synthesizes and generates the bitstream with no Xilinx tool. **The Spartan-6 boards, the Nexys3, the
   Atlys, the Mimas V2 and the EDGE Spartan 6, too**, in the browser and with Silinx running locally; the Atlys has no seven-segment
   display or VGA of its own, so Silinx puts them on its VHDCI connector (as a Digilent VmodBB wires
   them). Silinx no longer synthesizes with **Xilinx ISE 14.7** (XST); ISE, if you install it (in **Docker**: the
   `silinx-docker-kit-<version>.zip` of the release, its `ise/README.md`), only builds the description of a Spartan-3E
   or Spartan-6 device Silinx does not ship, and runs iMPACT.

   The 7-series boards, the Basys 3, the Nexys A7, the Arty A7 and the Cmod A7 (Artix-7), the Arty S7, the RealDigital Boolean Board and Urbana (Spartan-7), the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2 and the Cora Z7
   (Zynq-7000), are built by **AMD Vivado** ML Standard (free for these parts) with Silinx running locally, its Synthesis
   Tool Vivado; all but the Arty S7-25 and the Cmod A7-15T by the Silinx toolchain too, in the browser as well (the README, *The Artix-7
   boards with AMD Vivado*). On the Zynq boards that is their programmable logic; their
   Cortex-A9's C program is Compile PS Program's ([a bench of several devices](bench-devices.md)).
2. **The board's USB driver** to program it:
   - **Windows:** install Digilent **Adept 2** (Runtime + Utilities) from digilent.com.
   - **macOS (Basys2):** in a Terminal, inside the `silinx` folder, run
     `brew install libusb python` and `./scripts/install-adepttool.sh` (needs [Homebrew](https://brew.sh)).
   - **Linux:** Digilent Adept, or openFPGALoader from your package manager.

In Silinx, **Settings (⚙) ▸ Toolchain Settings…** shows what was found (the Silinx application's: the browser edition,
which runs the Silinx toolchain alone, has no Toolchain Settings; its *About Silinx* lists the families it implements).

---

## Problems?

| What you see | What to do |
|---|---|
| The launcher says **Node.js is not installed** | Install it (Step 1). Then close the window and double-click the launcher again. |
| Browser: **"This site can't be reached"** | The Silinx window was closed: double-click the launcher again. |
| **"Port 8642 is used by another program"** | Another program uses that port. Open a terminal in the `silinx` folder and run `node bin/silinx.js serve --port 8643 --open`. |
| Console: **"the Silinx server is not running"** | Same as above: start Silinx again. Its page opens in a new tab; a tab left open goes on by itself, and its unsaved changes are saved (if the console says that **the server was started again**, open the address it shows in this browser). |
| macOS: the `.command` file **opens in a text editor** | Right-click it ▸ Open With ▸ Terminal. |
| The window flashes and closes | Open a terminal in the `silinx` folder and run `node bin/silinx.js serve --open` to read the message. |

**Opening a terminal in a folder:** Windows: open the folder, click the address bar, type `cmd`
and press Enter. macOS: right-click the folder ▸ *New Terminal at Folder* (or open Terminal, type
`cd `, drag the folder into the window and press Enter).

---

## For those who use git

```bash
git clone https://github.com/pmnmalo/Silinx.git
cd Silinx
npm install
npm start            # prints the address to open: http://127.0.0.1:8642/#token=…
```
