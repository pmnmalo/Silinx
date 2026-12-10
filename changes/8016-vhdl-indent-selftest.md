In detail:
- **The VHDL indentation test takes selftest-fpga's continued choice (#8016, #8018, #8021):** test/vhdl-indent.test.js's list
  of lines continued by hand has selftest.vhd's line 115, its selected assignment's last choice continued one level in (the
  four digits of its step, #7983), as it has stopwatch's and traffic's; the nightly failed it on Linux, macOS and Windows.
