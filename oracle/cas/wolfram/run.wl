(* Runs every twin and prints what fails. Optional: needs a Wolfram licence, and nothing else here does.
     wolframscript -file oracle/cas/wolfram/run.wl *)
here = DirectoryName[$InputFileName];
Do[
  r = Get[f];
  bad = Keys[Select[r, # =!= True &]];
  Print[FileBaseName[f], ": ", Length[r], " checks", If[bad === {}, ", all hold", ", FAILED: " <> ToString[bad]]],
  {f, Select[FileNames["*.wl", here], ! MemberQ[{"run", "references"}, FileBaseName[#]] &]}]
