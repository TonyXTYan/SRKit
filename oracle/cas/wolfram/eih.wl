(* GRA-2. The 1PN equations of motion of three bodies from their Lagrangian, compared at random exact points with
   Poisson and Will (2014) eq. 9.127, and dE/dt at order 1/c^2. Every value should be True. *)
Module[{n = 3, X, V, r, nn, L0, L1, xs, vs, ms, a0, a1, En0, En1, rate, pw, pts, sub},
 X = Array[x, {3, 3}]; V = Array[u, {3, 3}];
 r[a_, b_] := Sqrt[(X[[a]] - X[[b]]).(X[[a]] - X[[b]])]; nn[a_, b_] := (X[[a]] - X[[b]])/r[a, b];
 L0 = Sum[m[a] V[[a]].V[[a]]/2, {a, n}] + Sum[If[a == b, 0, m[a] m[b]/r[a, b]/2], {a, n}, {b, n}];
 L1 = Sum[m[a] (V[[a]].V[[a]])^2/8, {a, n}] + Sum[If[a == b, 0,
     m[a] m[b]/r[a, b] (3/2 V[[a]].V[[a]] - 7/4 V[[a]].V[[b]] - nn[a, b].V[[a]] nn[a, b].V[[b]]/4) -
      Sum[If[c == a, 0, m[a] m[b] m[c]/(r[a, b] r[a, c])/2], {c, n}]], {a, n}, {b, n}];
 xs = Flatten[X]; vs = Flatten[V]; ms = Flatten[Table[m[a], {a, n}, {3}]];
 a0 = Table[D[L0, xs[[i]]]/ms[[i]], {i, 9}];
 a1 = Table[With[{p = D[L1, vs[[i]]]}, (D[L1, xs[[i]]] - D[p, {xs}].vs - D[p, {vs}].a0)/ms[[i]]], {i, 9}];
 En0 = vs.D[L0, {vs}] - L0; En1 = vs.D[L1, {vs}] - L1;
 rate = D[En1, {xs}].vs + D[En1, {vs}].a0 + D[En0, {vs}].a1;
 pw = Flatten[Table[Sum[If[b == a, 0, With[{N1 = nn[a, b], R = r[a, b]},
      m[b]/R^2 ((-V[[a]].V[[a]] - 2 V[[b]].V[[b]] + 4 V[[a]].V[[b]] + 3/2 (N1.V[[b]])^2 + 5 m[a]/R + 4 m[b]/R +
            Sum[If[c == a || c == b, 0, 4 m[c]/r[a, c] + m[c]/r[b, c] - m[c] R N1.nn[b, c]/(2 r[b, c]^2)], {c, n}]) N1 +
          N1.(4 V[[a]] - 3 V[[b]]) (V[[a]] - V[[b]])) -
       7/2 Sum[If[c == a || c == b, 0, m[b] m[c] nn[b, c]/(R r[b, c]^2)], {c, n}]]], {b, n}], {a, n}]];
 pts = {{{0, 0, 0}, {14, 0, 0}, {5, 12, 0}}, {{0, 0, 0}, {21, 0, 0}, {6, 8, 0}}};   (* sides are whole numbers *)
 SeedRandom[20261223];
 sub[k_] := Join[Thread[xs -> Flatten[pts[[k]].({{2, -1, 2}, {2, 2, -1}, {-1, 2, 2}}/3)]], Thread[vs -> RandomInteger[{-9, 9}, 9]/7], {m[1] -> 3, m[2] -> 5/2, m[3] -> 1/3}];
 Association[Flatten[Table[With[{s = sub[k]}, {
     "accelerations " <> ToString[k] -> (Union[Together[(a1 - pw) /. s]] === {0}),
     "dE/dt " <> ToString[k] -> (Together[rate /. s] === 0)}], {k, 2}]]]]
