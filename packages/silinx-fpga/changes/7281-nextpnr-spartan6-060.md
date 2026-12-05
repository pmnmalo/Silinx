In detail:

- **nextpnr-himbaechel-spartan6 0.6.0 (#7281):** the Spartan-6's nextpnr pinned at 0.6.0 (pmnmalo/nextpnr-spartan#65):
  it adds the XC6SLX9's (CSG324) chip database, the Mimas V2's part (#7066), built from Silinx's main with #7222's bit
  databases, and a test that places and routes the traffic design on it with no warning. The pin brings the PIPs #7222
  measured: the XC6SLX16's chip database leaves out 49 534 PIPs instead of 49 851. The XC6SLX9 is not yet in the open
  flow (#7066's phase 5). THIRD-PARTY-NOTICES follows.
