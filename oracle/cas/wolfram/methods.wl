(* KIN-7, KIN-8 and GRA-7. Kepler's equation in one shot, a light cone on a burn as a quadratic, and the leapfrog step on a
   slowed clock that stays on the exact two-body orbit. Every value should be True. *)
Module[{start, worst, zero, x, d, q, r, s, e, al, M, EE, path, P, Q, D0, U0, N0, eta, w, a, y, step, X1, V1, X2, V2, h, va, vb, B, U, L},
 zero[u_] := Together[u] === 0;
 (* the cubic, and Cardano's root of it without a difference *)
 d = 3 (1 - e) + al e; q = 2 al d (1 - e) - M^2; r = (3 al d (d - 1 + e) + M^2) M;
 (* the start against the root itself, at 30 digits: within 5e-4 *)
 start[m_, k_] := Module[{A = (3 Pi^2 + 8/5 Pi (Pi - m)/(1 + k))/(Pi^2 - 6), dd, qq, rr, ww}, dd = 3 (1 - k) + A k; qq = 2 A dd (1 - k) - m^2;
   rr = (3 A dd (dd - 1 + k) + m^2) m; ww = CubeRoot[rr + Sqrt[qq^3 + rr^2]]^2; (2 rr ww/(ww^2 + ww qq + qq^2) + m)/dd];
 worst = Max[Table[With[{k = 1 - 10^(-i/4)}, Abs[start[N[En - k Sin[En], 40], N[k, 40]] - En]], {i, 1, 30}, {En, N[Pi/24, 40], N[Pi, 40] (1 - 10^-20), N[Pi/24, 40]}]];
 (* four-vectors in one plane and across it: U0 = (cosh f, sinh f, 0), N0 = (c sinh f, c cosh f, s) with c^2 + s^2 = 1 *)
 eta = DiagonalMatrix[{-1, 1, 1}];
 U0 = {(g + 1/g)/2, (g - 1/g)/2, 0}; N0 = {(1 - k^2)/(1 + k^2) (g - 1/g)/2, (1 - k^2)/(1 + k^2) (g + 1/g)/2, 2 k/(1 + k^2)}; D0 = {t, x, z};
 path = (U0 (y - 1/y)/2 + N0 ((y + 1/y)/2 - 1))/a;
 P = 2/a^2 + 2 D0.eta.N0/a; Q = 2 D0.eta.U0/a;
 step[X_, V_, hh_] := Module[{d1, d2, xx, vv}, d1 = hh/2/(V.V/2 + B); xx = X + d1 V; vv = V - hh xx/(xx.xx); d2 = hh/2/(vv.vv/2 + B); {xx + d2 vv, vv}];
 B = 1 - (va^2 + vb^2)/2;
 {X1, V1} = Together[step[{1, 0}, {va, vb}, h]]; U = Together[V1.V1/2 + B]; L = vb;
 {X2, V2} = step[X1, V1, -h];
 <|"Kepler: the cubic" -> zero[((EE - M) (6 al + 3 EE^2) - e EE (6 al - (al - 3) EE^2) /. EE -> (x + M)/d) d^2 - (x^3 + 3 q x - 2 r)],
   "Kepler: the start is within 5e-4" -> TrueQ[worst < 5*10^-4],
   "Kepler: x - sin x" -> (Normal[Series[EE - Sin[EE], {EE, 0, 15}]] - EE^3/6 Fold[1 - EE^2/#2 #1 &, 1, {210, 156, 110, 72, 42, 20}] // zero),
   "burn: the frame" -> (zero[U0.eta.U0 + 1] && zero[N0.eta.N0 - 1] && zero[U0.eta.N0]),
   "burn: the quadratic" -> zero[((D0 - path).eta.(D0 - path)) (-2 y) - ((P + Q) y^2 - 2 (D0.eta.D0 + P) y + (P - Q))],
   "step: angular momentum" -> zero[X1[[1]] V1[[2]] - X1[[2]] V1[[1]] - L],
   "step: energy" -> zero[X1.X1 U^2 - 1],
   "step: periapsis stays" -> (zero[V1[[2]] L - X1[[1]] U - (vb L - 1)] && zero[-V1[[1]] L - X1[[2]] U + va L]),
   "step: reversible" -> (And @@ (zero /@ Join[X2 - {1, 0}, V2 - {va, vb}]))|>]
