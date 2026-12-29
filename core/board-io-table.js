// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The FPGA boards' I/O points (#8931): where each board's drawing has the connection point of each of its I/O, by which
// its board part's own I/O pins are placed (core/circuit-boards.js ioPins, loadBoardIo). Read when the boards' pins are
// first needed, not at the page's start-up (#8992: its eager modules' budget, test/boot-size.test.js). BOARD_IO is
// written by `node scripts/board-io-points.mjs` from the drawings; test/board-io-pins.test.js checks it is theirs.
//
// Isomorphic ES module, no DOM.

// board-io-points: begin (written by node scripts/board-io-points.mjs, not by hand)
export const BOARD_IO = {
  'arty-a7': 'clk:EKBm led:7JJe5YJe3nJe20Je led0_rgb:7RKk7hKk7xKk led1_rgb:5gKk5wKk6AKk led2_rgb:3vKk49Kk4PKk led3_rgb:28Kk2OKk2eKk sw:HAJUF7JUD5JUB2JU btn:QEJgN-JgLkJgJUJg ck_rst:QC1U uart_rx:4W5y uart_tx:4W6O ck_io:Fr5_GV5_H95_Hp5_IT5_J75_Jn5_KR5_EX5LFB5LFr5LGV5LH95LHp5L ck_io_inner:Lt5LMX5LNB5LNr5LOV5LP95LPp5LQT5LLt5_MX5_NB5_Nr5_OV5_P95_Pp5_QT5_ ck_a:N5HBNlHBOPHBP3HBPjHBQNHBN5HrNlHrOPHrP3HrPjHrQNHr ck_spi:Q1BFQhBFQ1BvQhBv ck_i2c:Jn5LKR5L',
  'arty-s7': 'clk:D8AK led:76J65MJ63cJ61sJ6 led0_rgb:7AJ-7QJ-7gJ- led1_rgb:5QJ-5gJ-5wJ- sw:GeImEOImC7Im btn:OvJWMgJWKRJWICJW uart_rx:4Y5O uart_tx:4Y5q',
  'arty-z7': 'clk:Ba8m led:OOI8M3I8JjI8HOI8 led4_rgb:EQFIEgFIEwFI led5_rgb:CsFID6FIDMFI sw:FQHwDiHw btn:PIJSMzJSKdJSIIJS ck_io:EA5QEk5QFI5QFs5QGQ5QG-5QHY5QI65QIg5QJE5QJo5QKM5QKw5QLU5Q',
  atlys: 'clk:986U led:N6K2LsK2KcK2JMK2I6K2GsK2FcK2EMK2 sw:NELuL-LuKkLuJULuIELuG-LuFkLuEULu btn:NUEiLgGaNUISPIGaNUGa btn_reset:PoEq uart_rx:14F0 uart_tx:14FK ac97_bitclk:AW5e ac97_sdi:As5e ac97_sdo:BC5e ac97_sync:BY5e ac97_reset:Bu5e seg:Rq8ORq8eRq8uRq98Rq9ORq9eRq9u dp:RqA8 an:X4AWVeAWUCAWSmAW vga_red:Rq6aSQ6aT06a vga_green:Tc6aUC6aUo6a vga_blue:VO6aV-6a vga_hsync:Wa6a vga_vsync:XA6a vhdci_io1:P45yP46MP46mP47AP47aP47-P48OP48o vhdci_io2:P49CP49cP4A0P4AQP4AqP4BEP4BeP4C2P4CSP4Cs',
  basys2: 'mclk:E042 uclk:J79S led:EwCqDDCqBWCq9pCq86Cq6QCq4jCq30Cq sw:FqDoE7DoCQDoAjDo90Do7KDo5dDo3wDo btn:NUEuLUEuJTEuHSEu seg:IQBwIQCAIQCQIQCgIQCwIQDAIQDQ dp:IQDg an:PSBuNaBuLGBuJOBu vga_red:Mi50Mi5QMi5q vga_green:Mi6EMi6eMi72 vga_blue:Mi7SMi7s vga_hsync:Mi8G vga_vsync:Mi8g ps2_clk:1i4E ps2_data:1i4c',
  basys3: 'clk:Ge3O led:PzDgOKDgMiDgL3DgJRDgHoDgG9DgEXDgCuDgBGDg9dDg7-Dg6MDg4jDg35Dg1SDg sw:R1FCPOFCNmFCM7FCKVFCIsFCHDFCFbFCDyFCCKFCAhFC92FC7QFC5nFC49FC2WFC btn:Ks9OKK6sHo9OKsBOMK8s seg:Ba9SBa9kBaA0BaAIBaAaBaAsBaB8 dp:BaBQ an:AW9Q8m9Q709Q5G9Q vga_red:BK24C424Cq24 vga_green:Da24EK24F424 vga_blue:Fq24Ga24 vga_hsync:HK24 vga_vsync:I424 uart_rx:760q uart_tx:7U0q ps2_clk:Ko1u ps2_data:LQ1u',
  boolean: 'clk:DS9O led:QEHcOpHcNOHcLyHcKXHcJ6HcHhHcGGHcEqHcDPHcB-HcAZHc98Hc7iHc6HHc4sHc sw:Q-IyPZIyO8IyMiIyLHIyJsIyIRIyH0IyFaIyE9IyCkIyBJIy9uIy8SIy71Iy5cIy btn:MYDWP8D2MYFSPgFS rgb0:QqCyR4CyRKCy rgb1:QqF0R4F0RKF0 seg:B8E0B8EGB8EWB8EmB8F0B8FGB8FW dp:B8Fm an:AIE28gE270E25OE2 seg_d1:IeE0IeEGIeEWIeEmIeF0IeFGIeFW dp_d1:IeFm an_d1:HoE2GAE2EYE2CuE2 uart_rx:HI0q uart_tx:Hk0q',
  'certus-nx-versa': 'clk:9AFW led_n:L-3kMN3kMn3kNA3kNZ3kNz3kOM3kOl3k hex0:483K4J3K4U3K4f3K4q3K4_3K5A3K5L3K btn:U42MW42MS62MQ82M rx:6AI4 tx:6AIq sw:OA0mOA1KOA1uOA2S',
  'cmod-a7': 'clk:A45G led:La5WKO5W led0_rgb:LI46LI4MLI4c btn:RA3OOE3O uart_rx:7w3S uart_tx:7w3u ja:Uw14Uw2CUw3KUw4STo14To2CTo3KTo4S',
  'cmod-s6': 'clk:8C4g led:KW4wKW40KW36KW2C btn:NW2qRK2q',
  'colorlight-i5': 'clk:MmBv',
  'cora-z7': 'clk:B45q led0_rgb:9KAM9aAM9qAM led1_rgb:6cAM6sAM76AM btn:A2Bu7KBu ck_io:Ja1QJ01QIS1QHu1QHK1QGm1QGC1QFe1QEi1QE81QDa1QD01QCS1QBu1Q',
  'crosslink-nx-evn': 'clk:T04U led_n:LmDUK_DUKDDUJSDUIgDUHvDUH8DUGMDUFbDUEpDUE2DUDHDUCVDUBkDU sw_n:2GCU2pCU3MCU3vCU4SCU4_CU5XCU64CU btn_n:HiEmKWEmE-Em',
  'de0-cv': 'clk:BU58 clock2_50:BU5I clock3_50:BU5S clock4_50:BU5c btn:L4KQJGKQHSKQFeKQ reset_n:N-Ki sw:DNK0C9K0AyK09kK08XK07KK066K04vK03hK02UK0 led:CZJ6BLJ6A8J68wJ67jJ66WJ65IJ645J62tJ61gJ6 hex0:BaEuBoEuC0EuCEEuCSEuCgEuCuEu hex1:9iEu9wEuA8EuAMEuAaEuAoEuB0Eu hex2:7qEu82Eu8GEu8UEu8iEu8wEu98Eu hex3:5yEu6AEu6OEu6cEu6qEu72Eu7GEu hex4:44Eu4IEu4WEu4kEu4yEu5AEu5OEu hex5:2CEu2QEu2eEu2sEu34Eu3IEu3WEu vga_red:By3iCI3iCe3iC-3i vga_green:DK3iDg3iE03iEM3i vga_blue:Ei3iF23iFO3iFk3i vga_hsync:G43i vga_vsync:GQ3i',
  'de0-nano': 'clk:KCCm btn:Ma3CKE3C led:HZ3qGH3qE_3qDj3qCR3qBA3q9u3q8c3q sw:8cE684E67YE670E6',
  'de1-soc': 'clk:B088 clock2_50:B08O clock3_50:B08e clock4_50:B08u led:D0J8BpJ8AbJ89OJ88AJ86yJ85lJ84XJ83KJ826J8 sw:DiK8CVK8BHK8A4K88sK87eK86RK85DK840K82oK8 btn:M2KQJoKQHYKQFIKQ hex0:9RGk9bGk9kGk9uGkA2GkABGkALGk hex1:81Gk8BGk8KGk8UGk8eGk8nGk8xGk hex2:6ZGk6jGk6sGk70Gk7AGk7JGk7TGk hex3:59Gk5JGk5SGk5cGk5mGk5vGk63Gk hex4:3bGk3lGk3uGk42Gk4CGk4LGk4VGk hex5:2BGk2LGk2UGk2eGk2oGk2xGk35Gk vga_red:Ao2gAw2gB22gB92gBH2gBP2gBX2gBf2g vga_green:Bm2gBu2gC02gC82gCG2gCN2gCV2gCd2g vga_blue:Cl2gCt2gC-2gD62gDE2gDM2gDU2gDb2g vga_hsync:Dj2g vga_vsync:Dr2g vga_blank_n:Dz2g vga_sync_n:E52g vga_clk:EC2g',
  'de10-lite': 'clk:Ke7a max10_clk2_50:Ke7q adc_clk_10:Ke84 btn:OuD-OuG6 sw:QMJsP4JsNoJsMWJsLEJsJyJsIgJsHOJsG6JsEqJs led:PWIQOEIQMyIQLgIQKOIQJ6IQHqIQGYIQFGIQD-IQ hex0:BrHyC2HyCFHyCSHyCeHyCrHyD2HyDFHy hex1:9bHy9oHy9_HyACHyAOHyAbHyAoHyA_Hy hex2:7LHy7YHy7lHy7yHy88Hy8LHy8YHy8lHy hex3:55Hy5IHy5VHy5iHy5uHy65Hy6IHy6VHy hex4:2rHy32Hy3FHy3SHy3eHy3rHy42Hy4FHy hex5:0bHy0oHy0_Hy1CHy1OHy1bHy1oHy1_Hy vga_red:NW3SNW3kNW40NW4I vga_green:NW4aNW4sNW58NW5Q vga_blue:NW5iNW5-NW6GNW6Y vga_hsync:NW6q vga_vsync:NW76',
  'de10-nano': 'clk:BS6u fpga_clk2_50:BS7C fpga_clk3_50:BS7W led:QNFwPwFwPUFwP2FwObFwO9FwNiFwNGFw sw:FQCqECCqC-CqBmCq btn:MYH4LMH4',
  'de2-115': 'clk:OG9O clock2_50:OG9e clock3_50:OG9u sma_clkin:OGAe sma_clkout:OGAu led:JPK4ILK4HIK4GFK4FBK4E8K4D4K4C1K4A-K49wK48tK47pK46mK45jK44fK43cK42YK41VK4 ledg:RsK4QoK4PkK4OgK4NcK4MYK4LUK4KQK47kI8 sw:K1L2IzL2HwL2GtL2FpL2EmL2DiL2CfL2BcL2AYL29VL28RL27OL26LL25HL24EL23AL227L2 btn:RqL6PtL6NxL6L-L6 hex0:CRHGCZHGChHGCpHGCxHGD3HGDBHG hex1:BGHGBOHGBWHGBeHGBmHGBuHGC0HG hex2:A6HGAEHGAMHGAUHGAcHGAkHGAsHG hex3:8xHG93HG9BHG9JHG9RHG9ZHG9hHG hex4:5uHG60HG68HG6GHG6OHG6WHG6eHG hex5:4kHG4sHG4-HG56HG5EHG5MHG5UHG hex6:2OHG2WHG2eHG2mHG2uHG30HG38HG hex7:1EHG1MHG1UHG1cHG1kHG1sHG1-HG vga_red:FY2qFe2qFl2qFr2qFy2qG22qG82qGF2q vga_green:GL2qGS2qGY2qGe2qGl2qGr2qGy2qH22q vga_blue:H82qHF2qHL2qHS2qHY2qHe2qHl2qHr2q vga_hsync:Hy2q vga_vsync:I22q vga_blank_n:I82q vga_sync_n:IF2q vga_clk:IL2q lcd_d:5GB05iB068B06aB070B07SB07uB08KB0 lcd_e:4qB0 lcd_rw:4OB0 lcd_rs:3yB0 lcd_on:34B0 lcd_blon:8mB0 uart_rx:Qu2M uart_tx:RM2M uart_cts:Rq2M uart_rts:SI2M ps2_clk:Ti30 ps2_data:Ti3G ps2_clk2:Ti3W ps2_data2:Ti3m',
  'edge-spartan6': 'clk:Hk9m led:OkHqNIHqLsHqKQHqI-HqHZHqG7HqEhHq sw:OcIyNAIyLkIyKIIyIsIyHRIyF_IyEZIyD7IyBhIyAFIy8pIy7OIy5yIy4WIy34Iy btn:L-FuPQD2L-DoMkA-JGDo seg:9EDG9EDW9EDm9EE09EEG9EEW9EEm dp:9EF0 an:8CDE6YDE4tDE3CDE uart_tx:8e8C uart_rx:8e7e vga_red:Ce3uD03uDO3uDm3u vga_green:E83uEW3uEu3uFG3u vga_blue:Fe3uG03uGO3uGm3u vga_hsync:H83u vga_vsync:HW3u ps2_clk:Q442 ps2_data:Qg42 lcd_e:9wLi lcd_rs:8oLi buzzer:M464 audio:Q05yQ06O adc_cs:5kBM adc_din:6ABM adc_dout:6cBM adc_sck:72BM dac_cs:84BM dac_mosi:8SBM dac_sck:8qBM wifi_rxd:Lk3W wifi_txd:MU3W bt_rxd:AQ3m bt_txd:AQ4E',
  'elbert-v2': 'clk:5GA2 led:H2EEI6EEJAEEKEEELIEEMMEENQEEOUEE dip:QACKQACvQADVQAE4QAEgQAFFQAFrQAGQ btn:Ma5kQ45KOC7UQ48mOCAmMa9A seg:B8BuB8CEB8CaB8CwB8DGB8DcB8Dy dp:B8EI an:9-Bi7eBi5IBi vga_red:CW3kCs3kDC3k vga_green:DY3kDu3kEE3k vga_blue:Ea3kEw3k vga_hsync:FG3k vga_vsync:Fc3k audio:Jo2YKU2Y io_p1:P2H0P2HbOTH0OTHbNtH0NtHbNIH0NIHb io_p2:FWH0FWHbExH0ExHbELH0ELHbDmH0DmHb io_p4:AkH0AkHbA9H0A9Hb9ZH09ZHb8-H08-Hb io_p5:3QIj3_Ij3_I84bIj4bI85AIj io_p5_in:3QI85AI8 io_p6:KGH0KGHbJhH0JhHbJ5H0J5HbIWH0IWHb',
  'gatemate-evb': 'clk:UmKS led_n:VC9aVC9DVC8rVC8UVC86VC7lVC7OVC70 btn_n:VkBM led:Ej5vE_5vFH5vFq5vG65vGO5vGx5vHD5v sw:EjI9E-I9FGI9FqI9G5I9GNI9GxI9HDI9 btn:EjIRE-IRFGIRFqIR rx:G5IR tx:GNIR',
  icebreaker: 'clk:3A3K led:MK7iO87iNE8iNE6iNE7i btn:Ps2qQO7IPsCi ledr_n:36Ag ledg_n:369- btn_n:1QAU rx:746Y tx:746-',
  icestick: 'clk:7424 led:PI2GQI3-PI58OS3iPS3- rx:AW3c tx:Ae42 irda_tx:Ta38 irda_rx:TU3g irda_sd:TO4C',
  'machxo3-sk': 'clk:40Bc led_n:MU2aMU32MU3WMU3_MU4TMU4xMU5PMU5t sw_n:MGHsMGH1MGGCMGFO btn_n:LeK0',
  'mimas-v2': 'clk:F-9o led:E8BmF4BmG0BmGyBmHuBmIqBmJmBmKiBm sw:QzDgQNDgPnDgPADgOaDgN-DgNODgMoDg btn:L49MQA9kNABSNA7GL45oQA5Q seg:3A9044904-905u906o907i908c90 dp:9W90 an:90C66cC64CC6 audio:J42UJq2U vga_red:Ag3mB63mBY3m vga_green:B-3mCQ3mCs3m vga_blue:DI3mDk3m vga_hsync:EA3m vga_vsync:Ec3m uart_tx:1a7Q io_p6:6AEO6AEx5ZEO5ZEx4zEO4zEx4NEO4NEx io_p7:B2EOB2ExAREOAREx9rEO9rEx9FEO9FEx io_p8:FuEOFuExFHEOFHExEhEOEhExE5EOE5Ex io_p9:KkEOKkExK7EOK7ExJXEOJXExIxEOIxEx',
  'nexys-a7': 'clk:AK6W led:PSK-NwK-MNK-KrK-JIK-HmK-GEK-EhK-D9K-BcK-A4K-8YK-6_K-5TK-3wK-2OK- sw:QMM4OqM4NHM4LlM4KCM4IgM4H8M4FbM4E3M4CWM4A-M49SM47vM46NM44qM43IM4 btn:MAFeLeD6J6FeMAHeNeF6 cpu_resetn:JA9u seg:4oHi4oHy4oIC4oIS4oIi4oIy4oJC dp:4oJS an:IyHkHAHkFOHkDcHkBGHk9UHk7iHk5wHk vga_red:H82OHm2OIO2O vga_green:J02OJe2OKG2O vga_blue:Ku2OLW2O vga_hsync:M82O vga_vsync:Mm2O uart_rx:145q uart_tx:1468 ps2_clk:8S20 ps2_data:9420',
  nexys2: 'clk:HwBe clk1:7zBe led:DtJSCXJSBAJS9pJS8TJS76JS5mJS4PJS sw:EnK-DRK-C4K-AjK-9NK-80K-6gK-5JK- btn:LXLSJtLSIELSGbLS seg:FZIcFZIsFZJ6FZJMFZJcFZJsFZK6 dp:FZKM an:LBIaJXIaHuIaGFIa vga_red:434Y434s435A vga_green:435U435o4366 vga_blue:436Q436k vga_hsync:4372 vga_vsync:437M ps2_clk:3fK0 ps2_data:3fKE rs232_rx:43Cq rs232_tx:43D8',
  nexys3: 'clk:BGBu led:HkO2FuO2E2O2CCO2AMO28WO26gO24qO2 sw:IePiGoPiEyPiD6PiBGPi9QPi7aPi5kPi btn:MEPOMsMeKWOmMERWPCOm seg:HyJGHyJWHyJmHyK0HyKGHyKWHyKm dp:HyL0 an:OiJIMqJIKyJIJ4JI vga_red:3KFm3KGE3KGi vga_green:3KHA3KHe3KI6 vga_blue:3KIa3KJ2 vga_hsync:3KJW vga_vsync:3KJ- uart_rx:R4Ow uart_tx:R4PI ps2_kbd_clk:3GNm ps2_kbd_data:3GO8 ps2_mouse_clk:3GOW ps2_mouse_data:3GOu exp_io_p:QK9WQK9yQKAOQKAqQKBGQKBiQKC8QKCaQKD0QKDSQKDuQKEKQKEmQKFCQKFeQKG4QKGWQKGyQKHOQKHq exp_io_n:QK9kQKAAQKAcQKB2QKBUQKBwQKCMQKCoQKDEQKDgQKE6QKEYQKE-QKFQQKFsQKGIQKGkQKHAQKHcQKI2',
  orangecrab: 'clk:Jx6N rgb_n:2l3f2_3f3F3f btn_n:Sg9b rst_n:5bCB',
  'papilio-one': 'clk:8UA8 uart_rx:GA3m uart_tx:GA4C',
  'pynq-z1': 'clk:BI8m led:O2GILuGIJkGIHaGI led4_rgb:EcEiEsEiF6Ei led5_rgb:CeEiCuEiD8Ei sw:FSGWDUGW btn:OuHWMkHWKaHWIQHW ck_io:Pi4kP84kOa4kO04kNS4kMu4kMK4kLm4kKs4kKI4kJk4kJA4kIc4kI24k',
  'pynq-z2': 'clk:9K88 led:QiH6OsH6MiH6KWH6 led4_rgb:8mF890F89GF8 led5_rgb:7UF87kF87-F8 sw:9wGU8GGU btn:RyISPoISNYISLMIS ck_io:Pa4cP04cOS4cNu4cNK4cMm4cMC4cLe4cKi4cK84cJa4cJ04cIS4cHu4c rpi_gpio:Lk1GMI0iMs0iLk0iJU1GIw0iQE1GPg1GIM1GP60iP61GIM0iHo1GHE1GN-0iN-1GNQ1GMI1GHo0iOY0i',
  's3-starter': 'clk:EaBW clk_aux:EaC4 led:CjDaBhDaAfDa9dDa8bDa7YDa6WDa5UDa sw:OcEMN2EMLVEMJyEMIOEMGrEMFHEMDkEM btn:C4FG9fFG7FFG4qFG seg:FSAyFSBKFSBiFSC4FSCSFSCqFSDC dp:FSDa an:OGAiLkAiJCAiGgAi vga_red:2m44 vga_green:2m4S vga_blue:2m4q vga_hsync:2m5C vga_vsync:2m5a ps2_clk:Q8DY ps2_data:QGDY rs232_rxd:2mAK rs232_txd:2mAi rs232_rxd_a:2mB4 rs232_txd_a:2mBS',
  's3a-starter': 'clk:FYAC clk_aux:EWIC clk_sma:FsME led:HKO8GqO8GKO8FqO8FKO8EqO8EKO8DqO8 sw:IAO-H0O-FsO-EiO- btn_east:MaNy btn_north:KmLi btn_south:L6QQ btn_west:IyNy rot_a:KWNs rot_b:L0Ns rot_center:KmNs lcd_e:5FLm lcd_rs:4hLm lcd_rw:4zLm lcd_db:5XLm5pLm65Lm6NLm6fLm6xLm7DLm7VLm vga_red:541y5J1y5Y1y5m1y vga_green:5_1y6E1y6T1y6i1y vga_blue:6w1y791y7O1y7d1y vga_hsync:7s1y vga_vsync:841y rs232_dce_rxd:Dm1y rs232_dce_txd:EO1y rs232_dte_rxd:Is1y rs232_dte_txd:JU1y ps2_clk:9u1q ps2_data:AC1q ps2_clk2:AW1q ps2_data2:Aq1q aud:Me28N828 fx2_io:OR9DOv9ROR9fOv9sORA4OvAHORAVOvAjORAwOvB8ORBLOvBZORBnOvB-ORCCOvCPORCdOvCrORD2OvDGORDTOvDhORDvOvE6OREKOvEXORElOvEzORFAOvFOORFbOvFpORG1OvGEORGSOvGfORGtOvH5ORHIOvHW fx2_clk:ORHjOvHxORI9',
  's3e-starter': 'clk:I8Ae clk_aux:JSAi clk_sma:LaDE led:OiJGODJGNkJGNFJGMmJGMIJGLpJGLKJG sw:OqKUNaKUMKKUL4KU btn_east:7yJq btn_north:5iI2 btn_south:5MM8 btn_west:3OJq rot_a:6aJo rot_b:6aKA rot_center:6aKY rs232_dce_rxd:G-1y rs232_dce_txd:Hc1y rs232_dte_rxd:M61y rs232_dte_txd:Mk1y vga_red:8W1y vga_green:901y vga_blue:9W1y vga_hsync:A01y vga_vsync:AW1y ps2_clk:DI1y ps2_data:Dw1y lcd_e:B_HO lcd_rs:BRHO lcd_rw:BjHO lcd_d:DPHODhHODzHOEFHO sf_ce0:DSEk fx2_io:Q59rPdA3Q5AGPdAUQ5AhPdAvQ5B7PdBKQ5BYPdBlQ5BzPdCBQ5COPdCcQ5Dg fx2_clk:Q5E5PdEJQ5EW',
  'step-mxo2': 'clk:Dm5e led_n:Re3sRe6- rgb1_n:AO3GAO3WAO3m rgb2_n:AO7WAO7mAO80 btn_n:Na3WNa7m',
  tangnano1k: '',
  tangnano20k: 'clk:Cy5m rx:AE4i tx:AE58 btn:228k221w',
  tangnano4k: 'clk:Gg2S',
  tangnano9k: 'clk:Gu6A led_n:9E4q9E5a9E6L9E759E7s9E8c btn_n:1y1i1y9k rx:7I7- tx:7I8Q',
  tangprimer20k: 'clk:MgGs led_n:TSC4TSD0TSDyTSEuTSFqTSGm rst_n:1Y5q btn_n:1Y8R1YB21YDf1YGG dip_n:T69IT68YT67oT672 rx:SI50 tx:SI5W',
  tangprimer25k: 'clk:MW6y led_dock:764a765I btn_dock:Sg3oSg60 rx:Ma8m tx:Ma9C',
  ulx3s: 'clk:4m3O led:8R607d606p605_605B604O603a602m60 btn:3a8K7A8KKkBSKIEkGeEkOOEI btn_pwr_n:Oq3m sw:Ja42KQ42LG42M642 rx:5K1K tx:5y1K',
  upduino: 'rx:IR4O tx:IR4q',
  urbana: 'clk:EEEi led:TMToRfToPyToOEToMXToKqToJ7ToHQToFiToD_ToCIToAbTo8uTo7ATo5TTo3mTo sw:UIV8SbV8QuV8PAV8NTV8LmV8K3V8IMV8GeV8ExV8DEV8BXV89qV886V86PV84iV8 btn:PMRALORACCRE7eRo rgb0:I2RUIIRUIYRU rgb1:E-RUFERUFURU seg:9CNc9CNw9COE9COY9COs9CPA9CPU dp:9CPo an:GINgEINgCKNgAKNg seg_d1:PWNcPWNwPWOEPWOYPWOsPWPAPWPU dp_d1:PWPo an_d1:IQNgKONgMONgOONg uart_rx:L00q uart_tx:LS0q',
  'zybo-z7': 'clk:Ay9O led:9OCS7vCS6PCS4wCS led6_rgb:HiCAHyCAICCA sw:AMDc8tDc7NDc5uDc btn:NOE0L9E0IvE0GgE0',
};
// board-io-points: end
// (a place's code: x and y in half pixels of the board's drawing, each two characters of this alphabet, 64 values each)
const IO_CODE = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

// the I/O points a board had before its drawing was corrected (#10498, #10538), where a circuit saved then has its wires' ends:
// { board: [its drawing's pin 1 then, [x, y], its pitch then, its points' code, true when its header's pins moved with them: a
// part marked `pinout` was written since (core/circuit-parts.js movedOnboard), #10727, then the code of those that had moved
// once already, where they were first, #10748] }. Never dropped: a saved circuit may be old
export const BOARD_IO_WAS = {
  basys2: [[113, 48], 19.4, 'uclk:JO9S'],
  nexys2: [[299.5, 49.5], 15.5, 'clk:K08C clk1:9m90 led:BoIAAOIA8-IA7aIA6AIA4mIA3MIA1yIA sw:CiJaBIJa9uJa8UJa74Ja5gJa4GJa2sJa btn:LcK4JcK4HcK4FcK4 seg:E8H8E8HOE8HeE8HuE8I8E8IOE8Ie dp:E8Iu an:LCHEJCHEHCHEFCHE vga_red:2K482K4S2K4m vga_green:2K542K5O2K5i vga_blue:2K602K6K vga_hsync:2K6e vga_vsync:2K6y ps2_clk:1yDK ps2_data:1yDY rs232_rx:2K8u rs232_tx:2K9C'],
  icebreaker: [[98, 50], 31, 'clk:3e3e led:QK7wPQ7wRE7wQK6wQK8w btn:TK54Ts7UTKAq ledr_n:3aBe ledg_n:3aAu btn_n:1YBQ rx:8G7C tx:8G7e', true],
  'papilio-one': [[757.8, 283], 19.4, 'clk:8UA8 uart_rx:GA3m uart_tx:GA4C', true],
  tangprimer20k: [[160, 114], 26, 'dip_n:T67oT68YT69IT6A2', true],
  'elbert-v2': [[0, 0], 22, 'clk:5q9- led:NuDOMwDOLyDOK-DOK0DOJ2DOI4DOH6DO dip:QYAqQYBUQYC8QYCoQYDSQYE6QYEmQYFQ btn:MO3uQY3UOK5wQY76OK9KMO7W seg:A6BuA6CEA6CaA6CwA6DGA6DcA6Dy dp:A6EI an:8wBk6aBk4CBk vga_red:D424DQ24Dm24 vga_green:E624ES24Eo24 vga_blue:F824FU24 vga_hsync:Fq24 vga_vsync:GA24 audio:Ji1-KO1- io_p1:M7G1MpG1NVG1OBG1M7GjMpGjNVGjOBGj io_p2:CRG1D7G1DpG1EVG1CRGjD7GjDpGjEVGj io_p4:7fG18LG191G19jG17fGj8LGj91Gj9jGj io_p5:3LHx4jHx5PHx3LId41Id4jId io_p5_in:41Hx5PId io_p6:HLG1I1G1IjG1JPG1HLGjI1GjIjGjJPGj'],
  'mimas-v2': [[0, 0], 19.5, 'clk:Iq9g led:E4DGF0DGFyDGGuDGHqDGImDGJiDGKeDG sw:R4F6QOF6PiF6P0F6OKF6NeF6MyF6MGF6 btn:KwB0QABON4D4N48yKw7QQA72 seg:30Ag3wAg4qAg5kAg6eAg7YAg8SAg dp:9MAg an:8sDm6SDm42Dm audio:J63GJs3G vga_red:Ae2KB42KBW2K vga_green:By2KCO2KCq2K vga_blue:DG2KDi2K vga_hsync:E82K vga_vsync:Ea2K uart_tx:1a90 io_p6:3YG33YGX49G349GX4mG34mGX5NG35NGX io_p7:8QG38QGX91G391GX9eG39eGXAFG3AFGX io_p8:DIG3DIGXDvG3DvGXEWG3EWGXF7G3F7GX io_p9:IAG3IAGXInG3InGXJOG3JOGXJ_G3J_GX'],
  'cmod-s6': [[0, 0], 36, 'clk:8C4g led:KW4wKW40KW36KW2C btn:NW2qRK2q', false, 'clk:AS4g btn:NW2qQC2q'],
  'crosslink-nx-evn': [[28, 300], 17.78, 'clk:P022 led_n:LGC8KSC8JeC8IqC8I0C8HCC8GOC8FaC8EmC8DyC8D8C8CKC8BWC8AiC8 sw_n:2u8C3Q8C3y8C4U8C508C5Y8C648C6c8C btn_n:G8FCIKFCDyFC'],
  'machxo3-sk': [[600, 657], 25.4, 'clk:ASE6 led_n:M25OM26EM274M27wM28mM29cM2ASM2BI sw_n:LcH8LcHmLcIOLcJ0 btn_n:LwJm', true],
  'de10-nano': [[185, 33], 22, 'clk:Ak6G fpga_clk2_50:Ak6a fpga_clk3_50:Ak6u led:PoFKPMFKOwFKOTFKO1FKNbFKN8FKMiFK sw:F0CMDqCMCeCMBQCM btn:LyGQKmGQ', true],
  ulx3s: [[13, 62.8], 25.4, 'btn:388K708K'],
};

/** The I/O points of the board drawing `id` (BOARD_IO's, read): { 'res k': [x, y] } in its drawing's coordinates; null for
 *  a board whose drawing places none. */
export function boardIoPoints(id) {
  return Object.hasOwn(BOARD_IO, String(id)) ? readIo(BOARD_IO[id]) : null;
}

/** The I/O points the board drawing `id` had before (BOARD_IO_WAS): { 'res k': [dx, dy] } in grid steps from its pin 1,
 *  a third item, true, when its header's pins moved with them; a fourth, [dx, dy], where it was first, moved twice; null for
 *  a board whose points never moved. */
export function boardIoWas(id) {
  if (!Object.hasOwn(BOARD_IO_WAS, String(id))) return null;
  const [[x0, y0], pitch, code, marked, older] = BOARD_IO_WAS[id], at = ([x, y]) => [(x - x0) / pitch, (y - y0) / pitch], first = readIo(older ?? '');
  return Object.fromEntries(Object.entries(readIo(code)).map(([k, p]) => [k, [...at(p), ...(marked || first[k] ? [!!marked] : []), ...(first[k] ? [at(first[k])] : [])]]));
}

function readIo(code) {
  const out = {}, num = (s, i) => (IO_CODE.indexOf(s[i]) * 64 + IO_CODE.indexOf(s[i + 1])) / 2;
  for (const e of code.split(' ').filter(Boolean)) {
    const [res, codes] = e.split(':');
    for (let k = 0; k * 4 < codes.length; k++) out[`${res} ${k}`] = [num(codes, k * 4), num(codes, k * 4 + 2)];
  }
  return out;
}

/** BOARD_IO's code of the points `row` ({ 'res k': [x, y] }, each resource's from 0 on, in order). */
export function ioCode(row) {
  const two = (v) => { const h = Math.round(v * 2); return IO_CODE[h >> 6] + IO_CODE[h & 63]; }, by = new Map();
  for (const [key, [x, y]] of Object.entries(row)) { const [res] = key.split(' '); by.set(res, (by.get(res) ?? '') + two(x) + two(y)); }
  return [...by].map(([res, c]) => `${res}:${c}`).join(' ');
}

