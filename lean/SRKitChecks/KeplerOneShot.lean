/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Kepler
import SRKitChecks.KeplerSigns
import Mathlib.Analysis.Real.Pi.Bounds
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Bounds

/-!
# Kepler's equation in one shot (SRKit `srkit-core/kepler.rs`)

`eccentric_anomaly` solves `E − e sin E = M` with no iteration (Markley 1995): a cubic gives a start `x`, and one correction
built from `f(x)` and four derivatives finishes.

* `cubic_root`: the closed form solves the cubic `(1 − e) x + e αx³/(6α + 3x²) = M`, that is, Kepler's equation with
  `sin x ≈ x (6α − (α − 3)x²)/(6α + 3x²)`.
* `start_residual`: for every `0 ≤ e ≤ 1` and `0 < M ≤ PI` (`pi64`, binary64's `π`), `|x − e sin x − M| ≤ 5·10⁻⁴ x (1 − e cos x)`.
* `correction`: from any such start the corrected value is within `10⁻¹⁶ E` of the root.
* `one_shot`: so the function, in exact arithmetic, is within `10⁻¹⁶ E` of `E` at every eccentricity, `e = 1` included.

The rounding of binary64 is not covered; the kit's tests are what bound it.
-/

namespace SRKitChecks.KeplerOneShot

open Real PolyCheck

/-! ### The cubic -/

section Cubic
variable {e M α : ℝ}

/-- The approximation the start is exact for: `x − sin x ≈ αx³/(6α + 3x²)` -/
noncomputable def pade (α x : ℝ) : ℝ := α * x ^ 3 / (6 * α + 3 * x ^ 2)

/-- `x` as the code forms it, with `c = ∛(r + √(q³ + r²))` -/
noncomputable def start (e M α : ℝ) : ℝ :=
  let g := 1 - e
  let d := 3 * g + α * e
  let q := 2 * α * d * g - M * M
  let r := (3 * α * d * (d - g) + M * M) * M
  let w := ((r + √(q ^ 3 + r ^ 2)) ^ (1 / 3 : ℝ)) ^ 2
  (2 * r * w / (w * w + w * q + q * q) + M) / d

theorem cubic_root (h0 : 0 ≤ e) (h1 : e ≤ 1) (hM : 0 < M) (hα : 3 < α) :
    let x := start e M α
    0 < x ∧ (1 - e) * x + e * pade α x = M := by
  intro x
  obtain ⟨g, hg⟩ : ∃ g, g = 1 - e := ⟨_, rfl⟩
  obtain ⟨d, hd⟩ : ∃ d, d = 3 * g + α * e := ⟨_, rfl⟩
  obtain ⟨q, hq⟩ : ∃ q, q = 2 * α * d * g - M * M := ⟨_, rfl⟩
  obtain ⟨r, hr⟩ : ∃ r, r = (3 * α * d * (d - g) + M * M) * M := ⟨_, rfl⟩
  have g0 : 0 ≤ g := by linarith
  have d0 : 0 < d := by nlinarith
  have dg : 2 * g ≤ d - g := by rw [hd]; nlinarith
  have hα0 : 0 < α := by linarith
  have r0 : 0 < r := by rw [hr]; have : 0 ≤ d - g := by linarith
                        positivity
  have disc : 0 ≤ q ^ 3 + r ^ 2 := by
    have e1 : q ^ 3 + r ^ 2 = 8 * (α * d) ^ 3 * g ^ 3 + (α * d) ^ 2 * M ^ 2 * (9 * (d - g) ^ 2 - 12 * g ^ 2) + 6 * (α * d) * M ^ 4 * d := by
      rw [hq, hr]; ring
    have : 0 ≤ 9 * (d - g) ^ 2 - 12 * g ^ 2 := by nlinarith
    rw [e1]; positivity
  obtain ⟨s, hs⟩ : ∃ s, s = √(q ^ 3 + r ^ 2) := ⟨_, rfl⟩
  have s0 : 0 ≤ s := by rw [hs]; exact sqrt_nonneg _
  have s2 : s ^ 2 = q ^ 3 + r ^ 2 := by rw [hs]; exact sq_sqrt disc
  obtain ⟨c, hc⟩ : ∃ c, c = (r + s) ^ (1 / 3 : ℝ) := ⟨_, rfl⟩
  have c0 : 0 < c := by rw [hc]; positivity
  have c3 : c ^ 3 = r + s := by
    rw [hc, ← rpow_natCast, ← rpow_mul (by positivity)]; norm_num
  have hx : x = (2 * r * c ^ 2 / (c ^ 2 * c ^ 2 + c ^ 2 * q + q * q) + M) / d := by
    simp only [x, start]; rw [← hg, ← hd, ← hq, ← hr, ← hs, ← hc]
  have den : 0 < c ^ 2 * c ^ 2 + c ^ 2 * q + q * q := by nlinarith [sq_nonneg (c ^ 2 + 2 * q), pow_pos c0 4]
  -- the root of `y³ + 3qy = 2r` is `c − q/c`
  obtain ⟨y, hy⟩ : ∃ y, y = c - q / c := ⟨_, rfl⟩
  have y1 : 2 * r * c ^ 2 / (c ^ 2 * c ^ 2 + c ^ 2 * q + q * q) = y := by
    rw [div_eq_iff den.ne', hy]; field_simp
    linear_combination (-(c ^ 3 + s - r)) * c3 - s2
  have y3 : y ^ 3 + 3 * q * y = 2 * r := by
    rw [hy]; field_simp
    linear_combination (c ^ 3 + s - r) * c3 + s2
  have hy' : y = d * x - M := by rw [hx, y1]; field_simp; ring
  rw [hy', hq, hr] at y3
  -- undo the substitution
  have key : d ^ 2 * (d * x ^ 3 - 3 * M * x ^ 2 + 6 * α * g * x - 6 * α * M) = 0 := by linear_combination y3
  have key : d * x ^ 3 - 3 * M * x ^ 2 + 6 * α * g * x - 6 * α * M = 0 := (mul_eq_zero.mp key).resolve_left (by positivity)
  have dn : 0 < 6 * α + 3 * x ^ 2 := by positivity
  have eq : (1 - e) * x + e * pade α x = M := by
    unfold pade; rw [← hg]; field_simp
    rw [hd] at key; linear_combination key
  refine ⟨?_, eq⟩
  by_contra hx0
  have hx0 : x ≤ 0 := not_lt.mp hx0
  have : pade α x ≤ 0 := by
    unfold pade
    refine div_nonpos_of_nonpos_of_nonneg (mul_nonpos_of_nonneg_of_nonpos hα0.le ?_) dn.le
    exact Odd.pow_nonpos (by decide) hx0
  nlinarith

end Cubic

/-! ### How good the start is -/

section Start

/-- The code's `alpha`: right at `E = 0` and at `E = π` -/
noncomputable def alpha (e M : ℝ) : ℝ := (3 * pi64 * pi64 + 1.6 * pi64 * (pi64 - M) / (1 + e)) / (pi64 * pi64 - 6)

lemma ev2_zP (s : List ℤ) (sg : ℤ) (x g : ℝ) : ev2 (zP s sg) x g =
    2000 * ((1 - g) * (6227020800 - ev s x)) - sg * (6227020800 - (1 - g) * ev cHi x) := by
  unfold zP eP
  simp only [ev2_add, ev2_mul, ev2_cons, ev2_nil, ev_cons, ev_nil, ev_smul, ev_add]
  push_cast; ring

lemma ev2_lP (z : List (List ℤ)) (x g : ℝ) : ev2 (lP z) x g =
    12454041600000 * 15 * PN ^ 2 * (2 - g) + 8 * PN * (12454041600000 * PN - PD * x * (12454041600000 * g + ev2 z x g)) := by
  unfold lP eP
  simp only [ev2_add, ev2_mul, ev2_cons, ev2_nil, ev_cons, ev_nil]
  push_cast; ring

lemma ev2_fP (z : List (List ℤ)) (x g : ℝ) : ev2 (fP z) x g =
    ev2 (lP z) x g * (12454041600000 * x ^ 2 * (1 - g) - 6 * ev2 z x g) -
      15 * (PN ^ 2 - 6 * PD ^ 2) * 12454041600000 * x ^ 2 * ev2 z x g * (2 - g) := by
  unfold fP eP
  simp only [ev2_add, ev2_mul, ev2_cons, ev2_nil, ev_cons, ev_nil]
  push_cast; ring

/-- The argument once for both signs of the error: `Z` bounds `e · pade` on one side, and `F` is the polynomial of `KeplerSigns`. -/
lemma cross {α e k x Z L P : ℝ} (hα : 0 < α) (e0 : 0 ≤ e) (x0 : 0 < x) (hk : 0 < k) (hP : P * (6 * α + 3 * x ^ 2) = α * x ^ 3) :
    (e * P < Z → L < α * (1 + e) * k → 0 ≤ L → 0 ≤ L * (e * x ^ 3 - 6 * Z) - 3 * x ^ 2 * Z * (1 + e) * k → False) ∧
    (Z < e * P → α * (1 + e) * k < L → L * (e * x ^ 3 - 6 * Z) - 3 * x ^ 2 * Z * (1 + e) * k ≤ 0 → False) := by
  have dn : 0 < 6 * α + 3 * x ^ 2 := by positivity
  have P0 : 0 < P := by
    have : 0 < P * (6 * α + 3 * x ^ 2) := by rw [hP]; positivity
    exact pos_of_mul_pos_left this dn.le
  have ek : 0 < (1 + e) * k := by positivity
  constructor
  · intro h1 h2 h3 h4
    have a : α * (e * x ^ 3 - 6 * Z) < 3 * x ^ 2 * Z := by
      have := mul_lt_mul_of_pos_right h1 dn
      have e1 : e * P * (6 * α + 3 * x ^ 2) = e * (α * x ^ 3) := by rw [← hP]; ring
      rw [e1] at this; linarith
    have Z0 : 0 < Z := lt_of_le_of_lt (by positivity) h1
    rcases le_or_gt (e * x ^ 3 - 6 * Z) 0 with h | h
    · have := mul_nonpos_of_nonneg_of_nonpos h3 h
      have : 0 < 3 * x ^ 2 * Z * ((1 + e) * k) := by positivity
      linarith
    · have b1 := mul_lt_mul_of_pos_right h2 h
      have b2 := mul_lt_mul_of_pos_right a ek
      linarith
  · intro h1 h2 h4
    have a : 3 * x ^ 2 * Z < α * (e * x ^ 3 - 6 * Z) := by
      have := mul_lt_mul_of_pos_right h1 dn
      have e1 : e * P * (6 * α + 3 * x ^ 2) = e * (α * x ^ 3) := by rw [← hP]; ring
      rw [e1] at this; linarith
    have h : 0 ≤ e * x ^ 3 - 6 * Z := by
      by_contra hc
      have hc := not_le.mp hc
      have : α * (e * x ^ 3 - 6 * Z) < 0 := mul_neg_of_pos_of_neg hα hc
      have : Z < 0 := by
        by_contra hz
        have : 0 ≤ 3 * x ^ 2 * Z := mul_nonneg (by positivity) (not_lt.mp hz)
        linarith
      have : 0 ≤ e * x ^ 3 := by positivity
      linarith
    have b1 := mul_le_mul_of_nonneg_right h2.le h
    have b2 := mul_lt_mul_of_pos_right a ek
    linarith

lemma sLo_le {x : ℝ} (hx : 0 ≤ x) : x * (ev sLo x / 6227020800) ≤ sin x := by
  refine le_of_eq_of_le ?_ (sin_taylor 2 hx).1
  simp [sLo, sinT, Finset.sum_range_succ, Nat.factorial]; ring
lemma le_sHi {x : ℝ} (hx : 0 ≤ x) : sin x ≤ x * (ev sHi x / 6227020800) := by
  refine (sin_taylor 3 hx).2.trans_eq ?_
  simp [sHi, sinT, Finset.sum_range_succ, Nat.factorial]; ring
lemma le_cHi {x : ℝ} (hx : 0 ≤ x) : cos x ≤ ev cHi x / 6227020800 := by
  refine (cos_taylor 2 hx).2.trans_eq ?_
  simp [cHi, cosT, Finset.sum_range_succ, Nat.factorial]; ring

variable {e M : ℝ}

lemma alpha_eq (h0 : 0 ≤ e) (M : ℝ) :
    alpha e M * (1 + e) * (pi64 ^ 2 - 6) = 3 * pi64 ^ 2 * (1 + e) + 8 / 5 * pi64 * (pi64 - M) := by
  obtain ⟨p1, p2⟩ := pi64_mem
  obtain ⟨k, hk⟩ : ∃ k, k = pi64 * pi64 - 6 := ⟨_, rfl⟩
  have : 0 < k := by rw [hk]; nlinarith
  have : (0 : ℝ) < 1 + e := by linarith
  unfold alpha; rw [show pi64 ^ 2 - 6 = pi64 * pi64 - 6 by ring, ← hk]; field_simp; ring

lemma alpha_ge (h0 : 0 ≤ e) (hM : M ≤ pi64) : 3 * pi64 ^ 2 / (pi64 ^ 2 - 6) ≤ alpha e M ∧ 3 < alpha e M := by
  obtain ⟨p1, p2⟩ := pi64_mem
  have k : 0 < pi64 ^ 2 - 6 := by nlinarith
  have h := alpha_eq h0 M
  have e1 : (0 : ℝ) < 1 + e := by linarith
  have a : 3 * pi64 ^ 2 / (pi64 ^ 2 - 6) ≤ alpha e M := by
    rw [div_le_iff₀ k]
    have : 0 ≤ 8 / 5 * pi64 * (pi64 - M) := mul_nonneg (by linarith) (by linarith)
    have : 3 * pi64 ^ 2 * (1 + e) ≤ alpha e M * (pi64 ^ 2 - 6) * (1 + e) := by linarith
    exact le_of_mul_le_mul_right this e1
  refine ⟨a, lt_of_lt_of_le ?_ a⟩
  rw [lt_div_iff₀ k]; linarith

/-- The start does not pass `π`. -/
lemma start_le (h0 : 0 ≤ e) (h1 : e ≤ 1) (hM : 0 < M) (hM1 : M ≤ pi64) : start e M (alpha e M) ≤ pi64 := by
  obtain ⟨p1, p2⟩ := pi64_mem
  obtain ⟨a1, a2⟩ := alpha_ge h0 hM1
  obtain ⟨x0, hx⟩ := cubic_root h0 h1 hM a2
  have k : 0 < pi64 ^ 2 - 6 := by nlinarith
  generalize start e M (alpha e M) = x at *
  generalize alpha e M = α at *
  by_contra hc
  have hc := not_le.mp hc
  have : pi64 < pade α x := by
    unfold pade
    rw [lt_div_iff₀ (by positivity)]
    rw [div_le_iff₀ k] at a1
    -- `α (x³ − 6π) > α (π² − 6) x ≥ 3π² x`, and `x > π`
    have h2 : pi64 ^ 2 < x ^ 2 := by nlinarith
    have h3 : 0 < α := by linarith
    have h4 : 3 * pi64 ^ 2 * x ^ 2 ≤ α * (pi64 ^ 2 - 6) * x ^ 2 := by gcongr
    have h5 : 0 < α * x ^ 2 * (x - pi64) := by have : 0 < x - pi64 := by linarith
                                               positivity
    have h6 : 0 < α * (x ^ 2 - pi64 ^ 2) := by have : 0 < x ^ 2 - pi64 ^ 2 := by linarith
                                               positivity
    -- π (6α + 3x²) ≤ αx²π, since 3x² ≤ α(1 − 6/π²)x² and 6α < 6αx²/π²
    have h7 : pi64 ^ 2 * (6 * α + 3 * x ^ 2) < pi64 ^ 2 * (α * x ^ 2) := by linarith
    have h8 : 6 * α + 3 * x ^ 2 < α * x ^ 2 := lt_of_mul_lt_mul_left h7 (by positivity)
    have h9 : pi64 * (6 * α + 3 * x ^ 2) < pi64 * (α * x ^ 2) := mul_lt_mul_of_pos_left h8 (by linarith)
    linarith
  have : pi64 ≤ (1 - e) * x + e * pade α x := by
    have b1 := mul_le_mul_of_nonneg_left hc.le (by linarith : 0 ≤ 1 - e)
    have b2 := mul_le_mul_of_nonneg_left this.le h0
    linarith
  rcases (show (0 : ℝ) ≤ e from h0).eq_or_lt with h | h
  · rw [← h] at hx; linarith
  · have b1 := mul_le_mul_of_nonneg_left hc.le (by linarith : 0 ≤ 1 - e)
    have b2 := mul_lt_mul_of_pos_left ‹pi64 < pade α x› h
    linarith

set_option maxRecDepth 100000 in
/-- **The start.** Its residual is at most `5·10⁻⁴` of `x f′(x)`: about that much of `x` is still to correct. -/
theorem start_residual (h0 : 0 ≤ e) (h1 : e ≤ 1) (hM : 0 < M) (hM1 : M ≤ pi64) :
    let x := start e M (alpha e M)
    |x - e * sin x - M| ≤ 1 / 2000 * x * (1 - e * cos x) := by
  intro x
  obtain ⟨p1, p2⟩ := pi64_mem
  obtain ⟨a1, a2⟩ := alpha_ge h0 hM1
  have x1 : x ≤ pi64 := start_le h0 h1 hM hM1
  have cr := cubic_root h0 h1 hM a2
  have x0 : 0 < x := cr.1
  have hx : (1 - e) * x + e * pade (alpha e M) x = M := cr.2
  clear cr
  clear_value x
  have k : 0 < pi64 ^ 2 - 6 := by nlinarith
  have hα := alpha_eq h0 M
  generalize alpha e M = α at *
  have hα0 : 0 < α := by linarith
  have hP : pade α x * (6 * α + 3 * x ^ 2) = α * x ^ 3 := by unfold pade; field_simp
  generalize pade α x = P at *
  have g0 : 0 ≤ 1 - e := by linarith
  have g1 : 1 - e ≤ 1 := by linarith
  have pn : (PN : ℝ) = PD * pi64 := by unfold pi64 PN PD; norm_num
  have pd : (0 : ℝ) < PD := by norm_num [PD]
  have s1 := sLo_le x0.le; have s2 := le_sHi x0.le; have s3 := le_cHi x0.le
  -- the polynomials in terms of `Z`
  have conv : ∀ (z : List (List ℤ)) (Z : ℝ), x * ev2 z x (1 - e) = 12454041600000 * Z →
      x * ev2 (lP z) x (1 - e) = 5 * 12454041600000 * PD ^ 2 * (x * (3 * pi64 ^ 2 * (1 + e) + 8 / 5 * pi64 * (pi64 - (1 - e) * x - Z))) ∧
      x * ev2 (fP z) x (1 - e) = 5 * 12454041600000 ^ 2 * PD ^ 2 * ((3 * pi64 ^ 2 * (1 + e) + 8 / 5 * pi64 * (pi64 - (1 - e) * x - Z)) * (e * x ^ 3 - 6 * Z) -
        3 * x ^ 2 * Z * (1 + e) * (pi64 ^ 2 - 6)) := fun z Z hz => by
    have l : ev2 (lP z) x (1 - e) = 5 * 12454041600000 * PD ^ 2 * (3 * pi64 ^ 2 * (1 + e) + 8 / 5 * pi64 * (pi64 - (1 - e) * x - Z)) := by
      rw [ev2_lP, pn]; linear_combination (-8 * PD * pi64 * PD) * hz
    refine ⟨by rw [l]; ring, ?_⟩
    rw [ev2_fP, l, pn]
    linear_combination (-(6 * 5 * 12454041600000 * PD ^ 2 * (3 * pi64 ^ 2 * (1 + e) + 8 / 5 * pi64 * (pi64 - (1 - e) * x - Z))) -
      15 * (PD ^ 2 * pi64 ^ 2 - 6 * PD ^ 2) * 12454041600000 * x ^ 2 * (1 + e)) * hz
  rw [abs_le]
  constructor
  · -- `e P ≤ Z` from the other sign
    by_contra hc
    have hc := not_le.mp hc
    obtain ⟨Z, hZ⟩ : ∃ Z, Z = x * ev2 (zP sHi (-1)) x (1 - e) / 12454041600000 := ⟨_, rfl⟩
    obtain ⟨c1, c2⟩ := conv (zP sHi (-1)) Z (by rw [hZ]; field_simp)
    have f := signed_sound sign2 x0.le x1 g0 g1
    rw [ev2_mul, ev2_cons, ev2_nil, ev_cons, ev_nil] at f
    have hz : Z ≤ e * (x - sin x) + 1 / 2000 * x * (1 - e * cos x) := by
      rw [hZ, ev2_zP]; push_cast
      have b1 := mul_le_mul_of_nonneg_left s2 h0
      have b2 := mul_le_mul_of_nonneg_left s3 (mul_nonneg h0 x0.le)
      have : x * (2000 * ((1 - (1 - e)) * (6227020800 - ev sHi x)) - -1 * (6227020800 - (1 - (1 - e)) * ev cHi x)) / 12454041600000 =
        e * x - e * (x * (ev sHi x / 6227020800)) + 1 / 2000 * x - 1 / 2000 * (e * x * (ev cHi x / 6227020800)) := by field_simp; ring
      rw [this]; linarith
    refine (cross (Z := Z) (L := 3 * pi64 ^ 2 * (1 + e) + 8 / 5 * pi64 * (pi64 - (1 - e) * x - Z)) hα0 h0 x0 k hP).2 ?_ ?_ ?_
    · linarith
    · have : 0 < 8 / 5 * pi64 := by linarith
      have : 8 / 5 * pi64 * (pi64 - M) < 8 / 5 * pi64 * (pi64 - (1 - e) * x - Z) := mul_lt_mul_of_pos_left (by linarith) this
      linarith
    · have : x * ev2 (fP (zP sHi (-1))) x (1 - e) ≤ 0 := mul_nonpos_of_nonneg_of_nonpos x0.le (by push_cast at f; linarith)
      rw [c2] at this
      exact nonpos_of_mul_nonpos_right this (by positivity)
  · by_contra hc
    have hc := not_le.mp hc
    obtain ⟨Z, hZ⟩ : ∃ Z, Z = x * ev2 (zP sLo 1) x (1 - e) / 12454041600000 := ⟨_, rfl⟩
    obtain ⟨c1, c2⟩ := conv (zP sLo 1) Z (by rw [hZ]; field_simp)
    have f := signed_sound sign1 x0.le x1 g0 g1
    have hz : e * (x - sin x) - 1 / 2000 * x * (1 - e * cos x) ≤ Z := by
      rw [hZ, ev2_zP]; push_cast
      have b1 := mul_le_mul_of_nonneg_left s1 h0
      have b2 := mul_le_mul_of_nonneg_left s3 (mul_nonneg h0 x0.le)
      have : x * (2000 * ((1 - (1 - e)) * (6227020800 - ev sLo x)) - 1 * (6227020800 - (1 - (1 - e)) * ev cHi x)) / 12454041600000 =
        e * x - e * (x * (ev sLo x / 6227020800)) - 1 / 2000 * x + 1 / 2000 * (e * x * (ev cHi x / 6227020800)) := by field_simp; ring
      rw [this]; linarith
    have l0 : 0 ≤ ev2 (lP (zP sLo 1)) x (1 - e) := by
      have h := sign3
      simp only [Bool.and_eq_true] at h
      obtain ⟨⟨h1, h2⟩, h3⟩ := h
      rcases le_total x (1 / 2) with hx | hx
      · exact near_eq (small_of h1) x0.le hx g0 g1 h2
      · exact far_eq (small_of h1) hx x1 g0 g1 h3
    refine (cross (Z := Z) (L := 3 * pi64 ^ 2 * (1 + e) + 8 / 5 * pi64 * (pi64 - (1 - e) * x - Z)) hα0 h0 x0 k hP).1 ?_ ?_ ?_ ?_
    · linarith
    · have : 0 < 8 / 5 * pi64 := by linarith
      have : 8 / 5 * pi64 * (pi64 - (1 - e) * x - Z) < 8 / 5 * pi64 * (pi64 - M) := mul_lt_mul_of_pos_left (by linarith) this
      linarith
    · have := mul_nonneg x0.le l0
      rw [c1] at this
      exact nonneg_of_mul_nonneg_right (nonneg_of_mul_nonneg_right this (by positivity)) x0
    · have := mul_nonneg x0.le f
      rw [c2] at this
      exact nonneg_of_mul_nonneg_right this (by positivity)

end Start

/-! ### The correction -/

section Correction

/-- The three divisions in the units `u = (E − x)/x`, `φ = f/(x f₁)`, `a = x f₂/f₁`, `b = x² f₃/f₁`, `c = x³ f₂/f₁`. Each gains a
power of `u`. -/
lemma stages {a b c u r φ : ℝ} (a0 : 0 ≤ a) (a2 : a ≤ 2) (b5 : |b| ≤ 5) (c0 : 0 ≤ c) (c12 : c ≤ 12) (hu : |u| ≤ 1 / 1990) (hr : |r| ≤ 1 / 2 * |u| ^ 5)
    (hφ : φ = -(u * (1 + a * u / 2 + b * u ^ 2 / 6 - c * u ^ 3 / 24)) + r) :
    let u₃ := -φ / (1 - a * φ / 2)
    let u₄ := -φ / (1 + a * u₃ / 2 + b * u₃ ^ 2 / 6)
    let u₅ := -φ / (1 + a * u₄ / 2 + b * u₄ ^ 2 / 6 - c * u₄ ^ 3 / 24)
    |u₅ - u| ≤ 3 * |u| ^ 5 := by
  intro u₃ u₄ u₅
  obtain ⟨t, ht⟩ : ∃ t, t = |u| := ⟨_, rfl⟩
  rw [← ht] at hu hr ⊢
  have t0 : 0 ≤ t := by rw [ht]; exact abs_nonneg u
  have aa : |a / 2| ≤ 1 := by rw [abs_of_nonneg (by linarith)]; linarith
  have aa' : |c / 24| ≤ 1 / 2 := by rw [abs_of_nonneg (by linarith)]; linarith
  have bb : |b / 6| ≤ 5 / 6 := by rw [abs_div, abs_of_pos (by norm_num : (0 : ℝ) < 6)]; linarith
  have M2 : ∀ {p q P Q : ℝ}, |p| ≤ P → |q| ≤ Q → |p * q| ≤ P * Q := fun {p q P Q} h k => by
    rw [abs_mul]; exact mul_le_mul h k (abs_nonneg _) ((abs_nonneg _).trans h)
  have A2 : ∀ {p q P Q : ℝ}, |p| ≤ P → |q| ≤ Q → |p + q| ≤ P + Q := fun h k => (abs_add_le _ _).trans (add_le_add h k)
  have S2 : ∀ {p q P Q : ℝ}, |p| ≤ P → |q| ≤ Q → |p - q| ≤ P + Q := fun h k => (abs_sub _ _).trans (add_le_add h k)
  have pw : ∀ {p P : ℝ} (n : ℕ), |p| ≤ P → |p ^ n| ≤ P ^ n := fun n h => by rw [abs_pow]; exact pow_le_pow_left₀ (abs_nonneg _) h n
  have hu' : |u| ≤ t := ht.ge
  -- powers of `t`
  have t2 : t ^ 2 ≤ t / 1990 := by nlinarith
  have t3 : t ^ 3 ≤ t ^ 2 / 1990 := by nlinarith [mul_le_mul_of_nonneg_left hu (sq_nonneg t)]
  have t4 : t ^ 4 ≤ t ^ 3 / 1990 := by nlinarith [mul_le_mul_of_nonneg_left hu (pow_nonneg t0 3)]
  have t5 : t ^ 5 ≤ t ^ 4 / 1990 := by nlinarith [mul_le_mul_of_nonneg_left hu (pow_nonneg t0 4)]
  have t6 : t ^ 6 ≤ t ^ 5 / 1990 := by nlinarith [mul_le_mul_of_nonneg_left hu (pow_nonneg t0 5)]
  have t7 : t ^ 7 ≤ t ^ 6 / 1990 := by nlinarith [mul_le_mul_of_nonneg_left hu (pow_nonneg t0 6)]
  have q2 := pow_nonneg t0 2; have q3 := pow_nonneg t0 3; have q4 := pow_nonneg t0 4; have q5 := pow_nonneg t0 5
  -- `u + φ`
  have h1 : |u + φ| ≤ 1.002 * t ^ 2 := by
    have e1 : u + φ = r - (a / 2 * u ^ 2 + b / 6 * u ^ 3 - c / 24 * u ^ 4) := by rw [hφ]; ring
    rw [e1]
    refine (S2 hr (S2 (A2 (M2 aa (pw 2 hu')) (M2 bb (pw 3 hu'))) (M2 aa' (pw 4 hu')))).trans ?_
    linarith
  have h2 : |φ| ≤ 1.001 * t := by
    have : φ = (u + φ) - u := by ring
    rw [this]; exact (S2 h1 hu').trans (by linarith)
  have quot : ∀ {n d N : ℝ}, |n| ≤ N → 0.998 ≤ d → 0 ≤ N → |n / d| ≤ 1.0021 * N := fun {n d N} hn hd hN => by
    have d0 : 0 < d := by linarith
    rw [abs_div, abs_of_pos d0, div_le_iff₀ d0]
    refine hn.trans ?_
    nlinarith
  have h3 : |u₃ - u| ≤ 1.85 * t ^ 3 := by
    have dd : 0.998 ≤ 1 - a * φ / 2 := by
      have := (abs_le.mp (M2 aa h2)).2; linarith
    have e1 : u₃ - u = (a / 2 * (u * (u + φ)) + b / 6 * u ^ 3 - c / 24 * u ^ 4 - r) / (1 - a * φ / 2) := by
      have : 1 - a * φ / 2 ≠ 0 := by linarith
      simp only [u₃]; rw [div_sub' this]; congr 1
      nth_rewrite 1 [hφ]; ring
    rw [e1]
    have := quot (S2 (S2 (A2 (M2 aa (M2 hu' h1)) (M2 bb (pw 3 hu'))) (M2 aa' (pw 4 hu'))) hr) dd (by positivity)
    refine this.trans ?_
    linarith
  have h3' : |u₃| ≤ 1.001 * t := by
    have : u₃ = (u₃ - u) + u := by ring
    rw [this]; exact (A2 h3 hu').trans (by linarith)
  have h4 : |u₄ - u| ≤ 2.37 * t ^ 4 := by
    have dd : 0.998 ≤ 1 + a * u₃ / 2 + b * u₃ ^ 2 / 6 := by
      have := (abs_le.mp (A2 (M2 aa h3') (M2 bb (pw 2 h3')))).1; linarith
    have e1 : u₄ - u = (u * (a / 2 * (u - u₃) + b / 6 * ((u - u₃) * (u + u₃)) - c / 24 * u ^ 3) - r) /
        (1 + a * u₃ / 2 + b * u₃ ^ 2 / 6) := by
      have : 1 + a * u₃ / 2 + b * u₃ ^ 2 / 6 ≠ 0 := by linarith
      simp only [u₄]; rw [div_sub' this]; congr 1
      rw [hφ]; ring
    rw [abs_sub_comm] at h3
    rw [e1]
    have := quot (S2 (M2 hu' (S2 (A2 (M2 aa h3) (M2 bb (M2 h3 (A2 hu' h3')))) (M2 aa' (pw 3 hu')))) hr) dd (by positivity)
    refine this.trans ?_
    linarith
  have h4' : |u₄| ≤ 1.001 * t := by
    have : u₄ = (u₄ - u) + u := by ring
    rw [this]; exact (A2 h4 hu').trans (by linarith)
  have dd : 0.998 ≤ 1 + a * u₄ / 2 + b * u₄ ^ 2 / 6 - c * u₄ ^ 3 / 24 := by
    have := (abs_le.mp (S2 (A2 (M2 aa h4') (M2 bb (pw 2 h4'))) (M2 aa' (pw 3 h4')))).1; linarith
  have e1 : u₅ - u = (u * (a / 2 * (u - u₄) + b / 6 * ((u - u₄) * (u + u₄)) - c / 24 * ((u - u₄) * (u ^ 2 + u * u₄ + u₄ ^ 2))) - r) /
      (1 + a * u₄ / 2 + b * u₄ ^ 2 / 6 - c * u₄ ^ 3 / 24) := by
    have : 1 + a * u₄ / 2 + b * u₄ ^ 2 / 6 - c * u₄ ^ 3 / 24 ≠ 0 := by linarith
    simp only [u₅]; rw [div_sub' this]; congr 1
    rw [hφ]; ring
  rw [abs_sub_comm] at h4
  rw [e1]
  have := quot (S2 (M2 hu' (S2 (A2 (M2 aa h4) (M2 bb (M2 h4 (A2 hu' h4'))))
    (M2 aa' (M2 h4 (A2 (A2 (pw 2 hu') (M2 hu' h4')) (pw 2 h4')))))) hr) dd (by positivity)
  refine this.trans ?_
  linarith

/-- `sin (x + δ)` to the fourth order -/
lemma sin_shift (x : ℝ) {δ : ℝ} (hδ : |δ| ≤ 1) :
    |sin (x + δ) - (sin x + cos x * δ - sin x * δ ^ 2 / 2 - cos x * δ ^ 3 / 6 + sin x * δ ^ 4 / 24)| ≤ |δ| ^ 5 / 100 := by
  have key : ∀ d : ℝ, 0 ≤ d → |sin d - (d - d ^ 3 / 6)| ≤ d ^ 5 / 120 ∧ |cos d - (1 - d ^ 2 / 2 + d ^ 4 / 24)| ≤ d ^ 6 / 720 := fun d hd => by
    have s1 := (sin_taylor 0 hd).1; have s2 := (sin_taylor 1 hd).2
    have c1 := (cos_taylor 1 hd).1; have c2 := (cos_taylor 1 hd).2
    simp [sinT, cosT, Finset.sum_range_succ, Nat.factorial] at s1 s2 c1 c2
    have := pow_nonneg hd 5; have := pow_nonneg hd 6
    constructor <;> rw [abs_le] <;> constructor <;> linarith
  obtain ⟨d, hd⟩ : ∃ d, d = |δ| := ⟨_, rfl⟩
  have d0 : 0 ≤ d := by rw [hd]; exact abs_nonneg _
  obtain ⟨k1, k2⟩ := key d d0
  have k1' : |sin δ - (δ - δ ^ 3 / 6)| ≤ d ^ 5 / 120 := by
    rcases abs_choice δ with h | h
    · rw [hd, h] at k1 ⊢; exact k1
    · rw [hd, h] at k1 ⊢; rw [sin_neg] at k1
      rw [← abs_neg]; convert k1 using 2; ring
  have k2' : |cos δ - (1 - δ ^ 2 / 2 + δ ^ 4 / 24)| ≤ d ^ 6 / 720 := by
    rw [hd, cos_abs, sq_abs, show |δ| ^ 4 = (|δ| ^ 2) ^ 2 by ring, sq_abs] at k2
    rw [hd]; convert k2 using 3; ring
  rw [← hd] at hδ ⊢
  have e1 : sin (x + δ) - (sin x + cos x * δ - sin x * δ ^ 2 / 2 - cos x * δ ^ 3 / 6 + sin x * δ ^ 4 / 24) =
      sin x * (cos δ - (1 - δ ^ 2 / 2 + δ ^ 4 / 24)) + cos x * (sin δ - (δ - δ ^ 3 / 6)) := by rw [sin_add]; ring
  rw [e1]
  refine (abs_add_le _ _).trans ?_
  rw [abs_mul, abs_mul]
  have b1 := mul_le_mul (abs_sin_le_one x) k2' (abs_nonneg _) zero_le_one
  have b2 := mul_le_mul (abs_cos_le_one x) k1' (abs_nonneg _) zero_le_one
  have : d ^ 6 ≤ d ^ 5 := pow_le_pow_of_le_one d0 hδ (by norm_num)
  have := pow_nonneg d0 5
  linarith

variable {e x M E : ℝ}

/-- `sin` lies below its tangents on `[0, π]`. -/
lemma sin_tangent {x y : ℝ} (h0 : 0 ≤ x) (hxy : x ≤ y) (hy : y ≤ π) : sin y - sin x ≤ (y - x) * cos x := by
  rcases hxy.eq_or_lt with h | h
  · rw [h]; simp
  · obtain ⟨c, hc, hc'⟩ := exists_hasDerivAt_eq_slope sin cos h continuous_sin.continuousOn (fun y _ => hasDerivAt_sin y)
    have hcc : cos c ≤ cos x := cos_le_cos_of_nonneg_of_le_pi h0 (hc.2.le.trans hy) hc.1.le
    have : sin y - sin x = (y - x) * cos c := by rw [hc']; field_simp [show y - x ≠ 0 by linarith]
    rw [this]; exact mul_le_mul_of_nonneg_left hcc (by linarith)

lemma one_sub_cos (y : ℝ) : 1 - cos y = 2 * sin (y / 2) ^ 2 := by
  have h := cos_two_mul' (y / 2)
  rw [show 2 * (y / 2) = y by ring] at h
  have := sin_sq_add_cos_sq (y / 2); linarith

/-- `1 − cos` falls no faster than `x²`. -/
lemma cos_scale {x l : ℝ} (h0 : 0 ≤ x) (h1 : x ≤ π) (l0 : 0 ≤ l) (l1 : l ≤ 1) : l ^ 2 * (1 - cos x) ≤ 1 - cos (l * x) := by
  have c := one_sub_cos
  have hs : l * sin (x / 2) ≤ sin (l * x / 2) := by
    have := strictConcaveOn_sin_Icc.concaveOn.2 (x := x / 2) (y := 0) ⟨by linarith, by linarith⟩ ⟨le_rfl, pi_pos.le⟩ l0 (by linarith : 0 ≤ 1 - l) (by ring)
    simp only [smul_eq_mul, sin_zero, mul_zero, add_zero] at this
    rwa [← mul_div_assoc] at this
  have : 0 ≤ sin (x / 2) := sin_nonneg_of_nonneg_of_le_pi (by linarith) (by linarith)
  rw [c, c]
  have := pow_le_pow_left₀ (mul_nonneg l0 this) hs 2
  rw [mul_pow] at this; linarith

lemma x_sin_le {x : ℝ} (h0 : 0 ≤ x) (h1 : x ≤ π) : x * sin x ≤ 2 * (1 - cos x) := by
  have h : x / 2 * cos (x / 2) ≤ sin (x / 2) := by
    rcases h1.eq_or_lt with h | h
    · rw [h, cos_pi_div_two, sin_pi_div_two]; norm_num
    · have hc : 0 < cos (x / 2) := cos_pos_of_mem_Ioo ⟨by linarith, by linarith⟩
      have := mul_le_mul_of_nonneg_right (le_tan (by linarith : 0 ≤ x / 2) (by linarith)) hc.le
      rwa [tan_mul_cos hc.ne'] at this
  have s0 : 0 ≤ sin (x / 2) := sin_nonneg_of_nonneg_of_le_pi (by linarith) (by linarith)
  have e1 : sin x = 2 * sin (x / 2) * cos (x / 2) := by rw [← sin_two_mul]; ring_nf
  have e2 := one_sub_cos x
  rw [e1, e2]; nlinarith [mul_le_mul_of_nonneg_left h s0]

/-- The slope is at least about `x²/5`, however close `e` is to 1. -/
lemma slope_ge (h0 : 0 ≤ e) (h1 : e ≤ 1) (x0 : 0 ≤ x) (x1 : x ≤ π) : e * x ^ 2 ≤ 4.94 * (1 - e * cos x) := by
  have h := cos_le_one_sub_mul_cos_sq (x := x) (by rwa [abs_of_nonneg x0])
  have hp := pi_lt_d4; have hp0 := pi_pos
  have : x ^ 2 ≤ π ^ 2 / 2 * (1 - cos x) := by
    rw [show 2 / π ^ 2 * x ^ 2 = x ^ 2 / (π ^ 2 / 2) by field_simp] at h
    have : x ^ 2 / (π ^ 2 / 2) ≤ 1 - cos x := by linarith
    rwa [div_le_iff₀' (by positivity)] at this
  have c := cos_le_one x
  have p2 : π ^ 2 / 2 ≤ 4.94 := by nlinarith
  have : x ^ 2 ≤ 4.94 * (1 - cos x) := this.trans (mul_le_mul_of_nonneg_right p2 (by linarith))
  nlinarith [mul_le_mul_of_nonneg_left this h0]

/-- The root is within `x/1990` of the start. -/
lemma root_near (h0 : 0 ≤ e) (h1 : e ≤ 1) (x0 : 0 < x) (x1 : x ≤ π) (E0 : 0 ≤ E) (E1 : E ≤ π) (hE : E - e * sin E = M)
    (hf : 0 < 1 - e * cos x) (res : |x - e * sin x - M| ≤ 1 / 2000 * x * (1 - e * cos x)) : |E - x| ≤ 1 / 1990 * x := by
  obtain ⟨r1, r2⟩ := abs_le.mp res
  rcases le_total x E with h | h
  · rw [abs_of_nonneg (by linarith)]
    have := mul_le_mul_of_nonneg_left (sin_tangent x0.le h E1) h0
    have : (E - x) * (1 - e * cos x) ≤ 1 / 2000 * x * (1 - e * cos x) := by linarith
    have := le_of_mul_le_mul_right this hf
    linarith
  · rw [abs_of_nonpos (by linarith)]
    by_contra hc
    have hc := not_le.mp hc
    obtain ⟨y, hy⟩ : ∃ y, y = 1989 / 1990 * x := ⟨_, rfl⟩
    have hEy : E ≤ y := by rw [hy]; linarith
    have hyx : y ≤ x := by rw [hy]; linarith
    have y0 : 0 ≤ y := by rw [hy]; positivity
    -- from `y` to `x` the function already rises by more than the residual
    have a1 := mul_le_mul_of_nonneg_left (sin_tangent y0 hyx x1) h0
    have a2 : y - e * sin y ≥ E - e * sin E := by
      have := mul_le_mul_of_nonneg_left (sin_tangent E0 hEy (hyx.trans x1)) h0
      have c1 : e * cos E ≤ 1 := (mul_le_of_le_one_right h0 (cos_le_one E)).trans h1
      have := mul_nonneg (sub_nonneg.mpr hEy) (sub_nonneg.mpr c1)
      linarith
    have a3 := mul_le_mul_of_nonneg_left (cos_scale x0.le x1 (l := 1989 / 1990) (by norm_num) (by norm_num)) h0
    rw [← hy] at a3
    have a4 : (1989 / 1990) ^ 2 * (1 - e * cos x) ≤ 1 - e * cos y := by
      have : (1989 / 1990 : ℝ) ^ 2 * (1 - e) ≤ 1 * (1 - e) := mul_le_mul_of_nonneg_right (by norm_num) (by linarith)
      linarith
    have a5 := mul_le_mul_of_nonneg_left a4 (sub_nonneg.mpr hyx)
    have a6 : 0 < x * (1 - e * cos x) := by positivity
    have e1 : x - y = x / 1990 := by rw [hy]; ring
    rw [e1] at a5 a1
    norm_num at a5
    linarith

/-- The code's last three lines -/
noncomputable def correct (e M x : ℝ) : ℝ :=
  let f := x - e * sin x - M
  let f1 := 1 - e * cos x
  let f2 := e * sin x
  let f3 := 1 - f1
  let d3 := -f / (f1 - 1 / 2 * f * f2 / f1)
  let d4 := -f / (f1 + 1 / 2 * d3 * f2 + d3 * d3 * f3 / 6)
  let d5 := -f / (f1 + 1 / 2 * d4 * f2 + d4 * d4 * f3 / 6 - d4 * d4 * d4 * f2 / 24)
  x + d5

/-- **The correction.** From a start with a residual that small, one pass lands within `10⁻¹⁶` of the root, relative. -/
theorem correction (h0 : 0 ≤ e) (h1 : e ≤ 1) (x0 : 0 < x) (x1 : x ≤ π) (E0 : 0 ≤ E) (E1 : E ≤ π) (hE : E - e * sin E = M)
    (hf : 0 < 1 - e * cos x) (res : |x - e * sin x - M| ≤ 1 / 2000 * x * (1 - e * cos x)) :
    |correct e M x - E| ≤ 1 / 10 ^ 16 * E := by
  have near := root_near h0 h1 x0 x1 E0 E1 hE hf res
  obtain ⟨f1, hf1⟩ : ∃ f1, f1 = 1 - e * cos x := ⟨_, rfl⟩
  obtain ⟨u, hu⟩ : ∃ u, u = (E - x) / x := ⟨_, rfl⟩
  have hu1 : |u| ≤ 1 / 1990 := by rw [hu, abs_div, abs_of_pos x0, div_le_iff₀ x0]; exact near
  have hEu : E = x + x * u := by rw [hu]; field_simp; ring
  have s0 : 0 ≤ sin x := sin_nonneg_of_nonneg_of_le_pi x0.le x1
  have sl := slope_ge h0 h1 x0.le x1
  rw [← hf1] at hf sl
  obtain ⟨a, ha⟩ : ∃ a, a = x * (e * sin x) / f1 := ⟨_, rfl⟩
  obtain ⟨b, hb⟩ : ∃ b, b = x ^ 2 * (e * cos x) / f1 := ⟨_, rfl⟩
  obtain ⟨φ, hφ⟩ : ∃ φ, φ = (x - e * sin x - M) / (x * f1) := ⟨_, rfl⟩
  have a0 : 0 ≤ a := by rw [ha]; positivity
  have a2 : a ≤ 2 := by
    rw [ha, div_le_iff₀ hf, hf1]
    have := mul_le_mul_of_nonneg_left (x_sin_le x0.le x1) h0
    linarith
  have b5 : |b| ≤ 5 := by
    rw [hb, abs_div, abs_of_pos hf, div_le_iff₀ hf, abs_mul, abs_mul, abs_of_nonneg h0, abs_of_nonneg (sq_nonneg x)]
    have := mul_le_mul_of_nonneg_left (abs_cos_le_one x) (mul_nonneg h0 (sq_nonneg x))
    linarith
  have hp := pi_lt_d4
  have x4 : x < 3.1416 := x1.trans_lt hp
  obtain ⟨c, hc⟩ : ∃ c, c = x ^ 2 * a := ⟨_, rfl⟩
  have c0 : 0 ≤ c := by rw [hc]; positivity
  have c12 : c ≤ 12 := by
    rcases le_total x 2.44 with h | h
    · have : x ^ 2 ≤ 6 := by nlinarith
      rw [hc]; have := mul_le_mul this a2 a0 (by norm_num); linarith
    · have s1 : sin x ≤ 0.71 := by
        have := sin_le (by linarith : 0 ≤ π - x); rw [sin_pi_sub] at this; linarith
      have : x * sin x ≤ 3.1416 * 0.71 := mul_le_mul x4.le s1 s0 (by norm_num)
      have := mul_le_mul this sl (mul_nonneg h0 (sq_nonneg x)) (by norm_num)
      rw [hc, ha, ← mul_div_assoc, div_le_iff₀ hf]
      linarith
  have hδ : |x * u| ≤ 1 := by
    rw [abs_mul, abs_of_pos x0]; have := mul_le_mul x4.le hu1 (abs_nonneg _) (by norm_num); linarith
  have sh := sin_shift x hδ
  rw [← hEu, abs_mul, abs_of_pos x0] at sh
  obtain ⟨ρ, hρ⟩ : ∃ ρ, ρ = sin E - (sin x + cos x * (x * u) - sin x * (x * u) ^ 2 / 2 - cos x * (x * u) ^ 3 / 6 + sin x * (x * u) ^ 4 / 24) := ⟨_, rfl⟩
  rw [← hρ] at sh
  have hr : |e * ρ / (x * f1)| ≤ 1 / 2 * |u| ^ 5 := by
    rw [abs_div, abs_of_pos (by positivity : 0 < x * f1), div_le_iff₀ (by positivity), abs_mul, abs_of_nonneg h0]
    have c1 := mul_le_mul_of_nonneg_left sh h0
    have x2 : x ^ 2 ≤ 9.87 := by nlinarith
    have c2 : e * x ^ 4 ≤ 50 * f1 := by
      have := mul_le_mul sl x2 (sq_nonneg x) (by positivity : (0 : ℝ) ≤ 4.94 * f1)
      linarith
    have c3 := mul_le_mul_of_nonneg_left c2 (by positivity : 0 ≤ x * |u| ^ 5)
    linarith
  have hφ' : φ = -(u * (1 + a * u / 2 + b * u ^ 2 / 6 - c * u ^ 3 / 24)) + e * ρ / (x * f1) := by
    rw [hφ, hc, ha, hb]
    have e1 : e * cos x = 1 - f1 := by rw [hf1]; ring
    have e4 : x - e * sin x - M = -(f1 * (x * u) + e * sin x * (x * u) ^ 2 / 2 + e * cos x * (x * u) ^ 3 / 6 - e * sin x * (x * u) ^ 4 / 24) + e * ρ := by
      rw [← hE, hρ, hf1]; linear_combination (-1 : ℝ) * hEu
    rw [e4]
    field_simp
  have st := stages a0 a2 b5 c0 c12 hu1 hr hφ'
  have ef : x - e * sin x - M = φ * (x * f1) := by rw [hφ]; field_simp
  have e2 : e * sin x = a * f1 / x := by rw [ha]; field_simp
  have e3 : 1 - f1 = b * f1 / x ^ 2 := by rw [hb]; field_simp; rw [hf1]; ring
  have ec : correct e M x - E = x * (-φ / (1 + a * (-φ / (1 + a * (-φ / (1 - a * φ / 2)) / 2 + b * (-φ / (1 - a * φ / 2)) ^ 2 / 6)) / 2 +
      b * (-φ / (1 + a * (-φ / (1 - a * φ / 2)) / 2 + b * (-φ / (1 - a * φ / 2)) ^ 2 / 6)) ^ 2 / 6 -
      c * (-φ / (1 + a * (-φ / (1 - a * φ / 2)) / 2 + b * (-φ / (1 - a * φ / 2)) ^ 2 / 6)) ^ 3 / 24) - u) := by
    have cancel : ∀ D : ℝ, -(φ * (x * f1)) / (f1 * D) = x * (-φ / D) := fun D => by
      rw [show -(φ * (x * f1)) = f1 * (x * -φ) by ring, mul_div_mul_left _ _ hf.ne', mul_div_assoc]
    have d3 : f1 - 1 / 2 * (φ * (x * f1)) * (a * f1 / x) / f1 = f1 * (1 - a * φ / 2) := by field_simp
    have d4 : ∀ v : ℝ, f1 + 1 / 2 * (x * v) * (a * f1 / x) + x * v * (x * v) * (b * f1 / x ^ 2) / 6 = f1 * (1 + a * v / 2 + b * v ^ 2 / 6) := fun v => by
      field_simp
    have d5 : ∀ v : ℝ, f1 + 1 / 2 * (x * v) * (a * f1 / x) + x * v * (x * v) * (b * f1 / x ^ 2) / 6 - x * v * (x * v) * (x * v) * (a * f1 / x) / 24 =
        f1 * (1 + a * v / 2 + b * v ^ 2 / 6 - c * v ^ 3 / 24) := fun v => by rw [hc]; field_simp
    unfold correct
    simp only
    rw [← hf1, ef, e2, e3, d3, cancel, d4, cancel, d5, cancel, hEu]; ring
  rw [ec, abs_mul, abs_of_pos x0]
  have E2 : 1989 / 1990 * x ≤ E := by have := (abs_le.mp near).1; linarith
  have t5 : |u| ^ 5 ≤ (1 / 1990) ^ 5 := pow_le_pow_left₀ (abs_nonneg _) hu1 5
  have := mul_le_mul_of_nonneg_left (st.trans (mul_le_mul_of_nonneg_left t5 (by norm_num))) x0.le
  refine this.trans ?_
  norm_num
  linarith

end Correction

/-! ### The whole function -/

/-- **`eccentric_anomaly`.** For every eccentricity `0 ≤ e ≤ 1` and `0 < M ≤ PI`, Kepler's equation has a root `E` in `(0, π]`, only one in
`[0, π]`, and the value returned, worked out exactly, is within `10⁻¹⁶ E` of it: less than binary64's own rounding. -/
theorem one_shot {e M : ℝ} (h0 : 0 ≤ e) (h1 : e ≤ 1) (hM : 0 < M) (hM1 : M ≤ pi64) :
    ∃ E, 0 < E ∧ E ≤ π ∧ E - e * sin E = M ∧ (∀ E', 0 ≤ E' → E' ≤ π → E' - e * sin E' = M → E' = E) ∧
      |correct e M (start e M (alpha e M)) - E| ≤ 1 / 10 ^ 16 * E := by
  have hp : pi64 < π := lt_of_le_of_lt (by unfold pi64; norm_num) pi_gt_d20
  have x1 := (start_le h0 h1 hM hM1).trans hp.le
  have x0 := (cubic_root h0 h1 hM (alpha_ge h0 hM1).2).1
  have res := start_residual h0 h1 hM hM1
  simp only at res x0
  generalize start e M (alpha e M) = x at *
  have hc : cos x < 1 := by
    have := cos_lt_cos_of_nonneg_of_le_pi le_rfl x1 x0
    rwa [cos_zero] at this
  have hf : 0 < 1 - e * cos x := by
    rcases le_or_gt (cos x) 0 with h | h
    · have := mul_nonpos_of_nonneg_of_nonpos h0 h; linarith
    · have := mul_le_mul_of_nonneg_right h1 h.le; linarith
  have cont : Continuous fun E => E - e * sin E := by fun_prop
  obtain ⟨E, ⟨E0, E1⟩, hE⟩ := intermediate_value_Icc pi_pos.le cont.continuousOn (⟨by simpa using hM.le, by simp; linarith⟩ : M ∈ Set.Icc _ _)
  have hE : E - e * sin E = M := hE
  have E0' : 0 < E := lt_of_le_of_ne E0 fun h => by rw [← h] at hE; simp at hE; linarith
  refine ⟨E, E0', E1, hE, fun E' a b c => ?_, correction h0 h1 x0 x1 E0 E1 hE hf res⟩
  have mono : ∀ {p q : ℝ}, 0 ≤ p → p < q → q ≤ π → p - e * sin p < q - e * sin q := fun {p q} hp hpq hq => by
    -- `sin q − sin p < q − p`
    have a1 := sin_lt (by linarith : 0 < (q - p) / 2)
    have a2 : sin q - sin p = 2 * sin ((q - p) / 2) * cos ((q + p) / 2) := sin_sub_sin q p
    have a3 := cos_le_one ((q + p) / 2)
    have a4 : 0 ≤ sin ((q - p) / 2) := sin_nonneg_of_nonneg_of_le_pi (by linarith) (by linarith)
    have a5 : sin q - sin p < q - p := by rw [a2]; nlinarith
    rcases le_or_gt (sin q - sin p) 0 with h | h
    · have := mul_nonpos_of_nonneg_of_nonpos h0 h; linarith
    · have := mul_le_mul_of_nonneg_right h1 h.le; linarith
  rcases lt_trichotomy E' E with h | h | h
  · have := mono a h E1; linarith
  · exact h
  · have := mono E0 h b; linarith

/-- Any other mean anomaly comes back to `[0, π]` by whole turns and a change of sign. -/
theorem reduce (e E : ℝ) (k : ℤ) :
    (E + k * (2 * π)) - e * sin (E + k * (2 * π)) = (E - e * sin E) + k * (2 * π) ∧ -E - e * sin (-E) = -(E - e * sin E) := by
  rw [sin_add_int_mul_two_pi, sin_neg]; constructor <;> ring

/-- **`x_minus_sin`** for `x ≤ 0.6`: the seven terms it sums miss `x − sin x` by at most `x¹⁷/17!`, less than `10⁻¹⁶` of it. -/
theorem xMinusSin {x : ℝ} (h0 : 0 < x) (h1 : x ≤ 0.6) :
    |x * x ^ 2 / 6 * (1 - x ^ 2 / 20 * (1 - x ^ 2 / 42 * (1 - x ^ 2 / 72 * (1 - x ^ 2 / 110 * (1 - x ^ 2 / 156 * (1 - x ^ 2 / 210 * 1)))))) - (x - sin x)| ≤
      1 / 10 ^ 16 * (x - sin x) := by
  have s1 := (sin_taylor 3 h0.le).1
  have s2 := (sin_taylor 4 h0.le).2
  have s3 := (sin_taylor 1 h0.le).2
  simp [sinT, Finset.sum_range_succ, Nat.factorial] at s1 s2 s3
  have e1 : x * x ^ 2 / 6 * (1 - x ^ 2 / 20 * (1 - x ^ 2 / 42 * (1 - x ^ 2 / 72 * (1 - x ^ 2 / 110 * (1 - x ^ 2 / 156 * (1 - x ^ 2 / 210 * 1)))))) =
    x ^ 3 / 6 - x ^ 5 / 120 + x ^ 7 / 5040 - x ^ 9 / 362880 + x ^ 11 / 39916800 - x ^ 13 / 6227020800 + x ^ 15 / 1307674368000 := by ring
  have x2 : x ^ 2 ≤ 0.36 := by nlinarith
  have x14 : x ^ 14 ≤ 0.36 ^ 7 := by
    have := pow_le_pow_left₀ (sq_nonneg x) x2 7
    rwa [← pow_mul] at this
  have x3 : 0 < x ^ 3 := by positivity
  have x17 : x ^ 17 ≤ 0.36 ^ 7 * x ^ 3 := by
    have := mul_le_mul_of_nonneg_right x14 x3.le
    rwa [← pow_add] at this
  have x5 : x ^ 5 ≤ 0.36 * x ^ 3 := by
    have := mul_le_mul_of_nonneg_right x2 x3.le
    rwa [← pow_add] at this
  have x17' : 0 ≤ x ^ 17 := by positivity
  rw [e1, abs_le]
  norm_num at x17
  constructor <;> linarith

end SRKitChecks.KeplerOneShot
