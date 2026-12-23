(* KIN-1. Thomas precession of a gyroscope carried round a circle: the transport of its frame along one lap, integrated
   as a matrix product, against a turn by 2 Pi (gamma - 1) backwards. Every value should be True. *)
Module[{B, ok, gen, g},
 B[g_, al_] := With[{s = Sqrt[g^2 - 1], c = Cos[al], d = Sin[al]}, {{g, s c, s d}, {s c, 1 + (g - 1) c^2, (g - 1) c d}, {s d, (g - 1) c d, 1 + (g - 1) d^2}}];
 (* in the gyroscope's own frame every small change is a pure boost, so R' = -(rotation part of Inverse[B].dB) R *)
 gen = Simplify[Inverse[B[g, al]].D[B[g, al], al], g > 1];
 ok[ga_] := With[{w = gen[[2, 3]] /. g -> ga}, Abs[NIntegrate[w, {al, 0, 2 Pi}, WorkingPrecision -> 30] + 2 Pi (ga - 1)] < 10^-20];
 <|"the rate" -> (Simplify[gen[[2, 3]] + (g - 1), g > 1] === 0), "antisymmetric" -> (Simplify[gen[[2, 3]] + gen[[3, 2]], g > 1] === 0),
   "a lap at gamma = 5/4" -> ok[5/4], "a lap at gamma = 10" -> ok[10]|>]
