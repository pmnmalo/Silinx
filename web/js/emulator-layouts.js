// Silinx - Board Emulator: the boards drawn as the real ones, by board id (#405, #2478: out of emulator.js); every board
// has one (test/registries-agree.test.js). Their parts' styles (`css`) are web/js/emulator-style.js's.
import { artyS7Layout } from './emulator-arty-s7.js';
import { artyA7Layout } from './emulator-arty-a7.js';
import { artyZ7Layout } from './emulator-arty-z7.js';
import { atlysLayout } from './emulator-atlys.js';
import { basys2Layout } from './emulator-basys2.js';
import { basys3Layout } from './emulator-basys3.js';
import { booleanLayout } from './emulator-boolean.js';
import { colorlightI5Layout } from './emulator-colorlight-i5.js';
import { cmodA7Layout } from './emulator-cmod-a7.js';
import { cmodS6Layout } from './emulator-cmod-s6.js';
import { edgeSpartan6Layout } from './emulator-edge-spartan6.js';
import { de0CvLayout } from './emulator-de0-cv.js';
import { de0NanoLayout } from './emulator-de0-nano.js';
import { de10LiteLayout } from './emulator-de10-lite.js';
import { de10NanoLayout } from './emulator-de10-nano.js';
import { de1SocLayout } from './emulator-de1-soc.js';
import { de2115Layout } from './emulator-de2-115.js';
import { elbertV2Layout } from './emulator-elbert-v2.js';
import { gatemateEvbLayout } from './emulator-gatemate-evb.js';
import { icebreakerLayout } from './emulator-icebreaker.js';
import { icestickLayout } from './emulator-icestick.js';
import { machxo3SkLayout } from './emulator-machxo3-sk.js';
import { mimasV2Layout } from './emulator-mimas-v2.js';
import { nexys2Layout } from './emulator-nexys2.js';
import { nexys3Layout } from './emulator-nexys3.js';
import { nexysA7Layout } from './emulator-nexys-a7.js';
import { orangecrabLayout } from './emulator-orangecrab.js';
import { papilioOneLayout } from './emulator-papilio-one.js';
import { s3StarterLayout } from './emulator-s3-starter.js';
import { s3aLayout } from './emulator-s3a.js';
import { s3eLayout } from './emulator-s3e.js';
import { stepMxo2Layout } from './emulator-step-mxo2.js';
import { tangnano9kLayout } from './emulator-tangnano9k.js';
import { tangnano20kLayout } from './emulator-tangnano20k.js';
import { tangprimer20kLayout } from './emulator-tangprimer20k.js';
import { tangprimer25kLayout } from './emulator-tangprimer25k.js';
import { tangnano4kLayout } from './emulator-tangnano4k.js';
import { tangnano1kLayout } from './emulator-tangnano1k.js';
import { ulx3sLayout } from './emulator-ulx3s.js';
import { upduinoLayout } from './emulator-upduino.js';
import { urbanaLayout } from './emulator-urbana.js';
import { zyboZ7Layout } from './emulator-zybo-z7.js';

export const BOARD_LAYOUTS = { basys2: basys2Layout, nexys2: nexys2Layout, 's3e-starter': s3eLayout, nexys3: nexys3Layout, atlys: atlysLayout, icebreaker: icebreakerLayout,
  basys3: basys3Layout, 'nexys-a7': nexysA7Layout, 's3a-starter': s3aLayout, 'mimas-v2': mimasV2Layout,
  's3-starter': s3StarterLayout, 'cmod-s6': cmodS6Layout, 'cmod-a7': cmodA7Layout,
  'icebreaker-vga': icebreakerLayout, icestick: icestickLayout, 'icestick-vga': icestickLayout, ulx3s: ulx3sLayout, 'ulx3s-vga': ulx3sLayout, 'colorlight-i5': colorlightI5Layout,
  tangnano9k: tangnano9kLayout, 'tangnano9k-vga': tangnano9kLayout, tangnano20k: tangnano20kLayout, tangprimer20k: tangprimer20kLayout, 'tangprimer20k-vga': tangprimer20kLayout, tangprimer25k: tangprimer25kLayout, 'tangprimer25k-vga': tangprimer25kLayout, tangnano4k: tangnano4kLayout, 'tangnano4k-vga': tangnano4kLayout, tangnano1k: tangnano1kLayout, 'tangnano1k-vga': tangnano1kLayout, upduino: upduinoLayout,
  'step-mxo2': stepMxo2Layout, 'step-mxo2-vga': stepMxo2Layout, 'machxo3-sk': machxo3SkLayout, 'machxo3-sk-vga': machxo3SkLayout,
  'papilio-one': papilioOneLayout, 'elbert-v2': elbertV2Layout, 'zybo-z7': zyboZ7Layout, 'arty-z7': artyZ7Layout,
  'gatemate-evb': gatemateEvbLayout, 'gatemate-evb-vga': gatemateEvbLayout,
  'arty-s7': artyS7Layout, 'edge-spartan6': edgeSpartan6Layout,
  'de10-lite': de10LiteLayout, 'de0-cv': de0CvLayout, 'de0-nano': de0NanoLayout,
  'de1-soc': de1SocLayout, 'de10-nano': de10NanoLayout, 'de2-115': de2115Layout,
  'arty-a7': artyA7Layout, orangecrab: orangecrabLayout, 'orangecrab-vga': orangecrabLayout,
  boolean: booleanLayout, urbana: urbanaLayout };
