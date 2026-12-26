In detail:

- **The libraries inside elkjs's layout worker, named (part of #10422):** GWT compiles Eclipse EMF (EPL-1.0) with Apache Xerces's
  regular expressions (Apache-1.1), Guava, GWT's own (Apache-2.0) and Xbase's library (EPL-2.0) into it, which elkjs's package does not
  say: THIRD-PARTY-NOTICES.md, and Silinx.html with it, now have each one's version, copyright, source and licence, and NOTICE names
  them. An elkjs update stops until they are checked again, and a test fails on a package of the worker that no library named has.
