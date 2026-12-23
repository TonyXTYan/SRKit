(* COS-1. The hypergeometric forms of conformal time and of the integral of a(t), with v = Log[a/a_eq] and x = Exp[3 v].
   Every value should be True. *)
Module[{x, rate, eta, rem, d1, d2, z, near, v0},
 x = Exp[3 v]; rate = 1/Sqrt[1 + 1/x]; z = x/(1 + x);
 eta = 2 Exp[v/2]/Sqrt[1 + x] Hypergeometric2F1[1, 1/2, 7/6, z];
 rem = Exp[-v]/Sqrt[1 + 1/x] Hypergeometric2F1[1, 1/2, 4/3, 1 - z];
 d1 = 2/5 Exp[v] Sqrt[z] Hypergeometric2F1[1, 1/2, 11/6, z];
 d2 = Exp[v]/Sqrt[1 + 1/x] Hypergeometric2F1[1, 1/2, 2/3, 1 - z] + 2/5 Gamma[11/6] Gamma[-1/3]/Sqrt[Pi];
 near[u_, w_] := And @@ Table[Abs[N[(u - w) /. v -> v0, 40]] < 10^-30, {v0, {-3, -1/2, 1/3, 2}}];
 <|"eta is an incomplete Beta function" -> near[eta, Beta[z, 1/6, 1/3]/3],
   "eta's rate" -> near[D[eta, v], Exp[-v] rate], "the rest's rate" -> near[D[rem, v], -Exp[-v] rate],
   "eta + rest" -> near[eta + rem, Gamma[1/6] Gamma[1/3]/(3 Sqrt[Pi])],
   "the total" -> (FullSimplify[Integrate[X^(-5/6)/Sqrt[1 + X]/3, {X, 0, Infinity}] - Gamma[1/6] Gamma[1/3]/(3 Sqrt[Pi])] === 0),
   "integral of a, early" -> near[D[d1, v], Exp[v] rate], "integral of a, both forms" -> near[d1, d2],
   "half of eta at a_eq/2" -> (Abs[N[(eta /. v -> -Log[2]) - Gamma[1/6] Gamma[1/3]/(6 Sqrt[Pi]), 40]] < 10^-30)|>]
