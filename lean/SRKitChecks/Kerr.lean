/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Inverse
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Deriv
import Mathlib.Tactic.LinearCombination

/-!
# Kerr and Kerr–Newman closed forms

`srkit-gr/kerr.rs`: horizons, the ergosurface, circular orbits, the photon orbit, the ISCO, and observers that turn with the hole.
GRKit has the same closed forms (`grkit-metric/kerr_newman.rs`, `grkit-render/shift.rs`) and its proofs import them from here.

Geometric units, signature `(−,+,+,+)`, mass `M`, spin `a`, charge `Q`, `s = sin θ`, `c = cos θ`,

    Σ = r² + a² c²,   Δ = r² − 2Mr + a² + Q²,   w = 2Mr − Q².

The metric itself is the starting point; that it solves Einstein's equations is not proved here.
-/

namespace SRKitChecks.Kerr

open Real

/-! ### The metric -/

section Metric
variable {M a Q r s c : ℝ}

/-- `delta` -/
def Del (M a Q r : ℝ) : ℝ := r * r - 2 * M * r + (a * a + Q * Q)
def Sig (a r c : ℝ) : ℝ := r * r + a * a * c * c
def wf (M Q r : ℝ) : ℝ := 2 * M * r - Q * Q

noncomputable def gtt (M a Q r c : ℝ) : ℝ := -(1 - wf M Q r / Sig a r c)
noncomputable def gtp (M a Q r s c : ℝ) : ℝ := -(a * wf M Q r * (s * s) / Sig a r c)
noncomputable def gpp (M a Q r s c : ℝ) : ℝ :=
  (r * r + a * a + a * a * wf M Q r * (s * s) / Sig a r c) * (s * s)

/-- `horizons`: `r₊ = M + √(M² − a² − Q²)` and `r₋ = (a² + Q²)/r₊` are the two roots of `Δ`. -/
theorem horizons {R : ℝ} (hR : R ^ 2 = M * M - a * a - Q * Q) (hp : M + R ≠ 0) (r : ℝ) :
    Del M a Q r = (r - (M + R)) * (r - (a * a + Q * Q) / (M + R)) := by
  have h : (a * a + Q * Q) / (M + R) = M - R := by rw [div_eq_iff hp]; linear_combination hR
  rw [h, Del]; linear_combination hR

/-- `ergosurface`: `g_tt = 0` at `r = M + √(M² − Q² − a² cos² θ)`. -/
theorem ergosurface {R : ℝ} (hR : R ^ 2 = M * M - Q * Q - a * a * c * c) (hS : Sig a (M + R) c ≠ 0) :
    gtt M a Q (M + R) c = 0 := by
  rw [gtt, neg_eq_zero, sub_eq_zero, eq_comm, div_eq_one_iff_eq hS, wf, Sig]; linear_combination -hR

end Metric

/-! ### Equatorial circular orbits, `M = 1`

Written with `x = √r`, as in Bardeen, Press & Teukolsky (1972). `a > 0` is prograde, `a < 0` retrograde. -/

section Circular
variable {a x : ℝ}

/-- `D = x³ − 3x + 2a`, zero on the photon orbit. -/
def bpt (a x : ℝ) : ℝ := x ^ 3 - 3 * x + 2 * a

/-- `omega`, `keplerian`, `circular_orbit_angular_velocity`: `Ω = 1/(r^{3/2} + a)` solves the radial geodesic
equation `g'_tt + 2Ω g'_tφ + Ω² g'_φφ = 0` on the equator, and is the prograde root of it. -/
theorem kepler_omega (hx : x ≠ 0) (h : x ^ 3 + a ≠ 0) :
    let r := x ^ 2
    let W := 1 / (x ^ 3 + a);
    -(2 / r ^ 2) + 2 * W * (2 * a / r ^ 2) + W ^ 2 * (2 * r - 2 * a ^ 2 / r ^ 2) = 0 := by
  intro r W; simp only [r, W]; field_simp; ring

/-- The derivatives used there are those of the equatorial metric. -/
theorem equator_deriv {r : ℝ} (hr : r ≠ 0) :
    HasDerivAt (fun r => -(1 - 2 / r)) (-(2 / r ^ 2)) r ∧
      HasDerivAt (fun r => -(2 * a / r)) (2 * a / r ^ 2) r ∧
      HasDerivAt (fun r => r ^ 2 + a ^ 2 + 2 * a ^ 2 / r) (2 * r - 2 * a ^ 2 / r ^ 2) r := by
  refine ⟨?_, ?_, ?_⟩
  · exact (((hasDerivAt_const r (2 : ℝ)).div (hasDerivAt_id' r) hr).const_sub 1).neg.congr_deriv
      (by field_simp; ring)
  · exact ((hasDerivAt_const r (2 * a)).div (hasDerivAt_id' r) hr).neg.congr_deriv (by field_simp; ring)
  · exact (((hasDerivAt_pow 2 r).add_const (a ^ 2)).add
      ((hasDerivAt_const r (2 * a ^ 2)).div (hasDerivAt_id' r) hr)).congr_deriv (by push_cast; field_simp; ring)

/-- **`circular_orbit_dt_dtau`, `keplerian`, `norm_n`**: `u^t = (x³ + a)/(x^{3/2} √D)` makes the orbit's
four-velocity a unit vector. `(u^t)²` is written out; it exists only for `D > 0`, outside the photon orbit. -/
theorem kepler_norm (hx : x ≠ 0) (h : x ^ 3 + a ≠ 0) (hD : bpt a x ≠ 0) :
    let r := x ^ 2
    let W := 1 / (x ^ 3 + a)
    (x ^ 3 + a) ^ 2 / (x ^ 3 * bpt a x) *
      (-(1 - 2 / r) + 2 * W * -(2 * a / r) + W ^ 2 * (r ^ 2 + a ^ 2 + 2 * a ^ 2 / r)) = -1 := by
  intro r W; simp only [r, W]
  have : bpt a x = x ^ 3 - 3 * x + 2 * a := rfl
  field_simp; rw [this]; ring

/-- `energy_momentum`, `circular_energy_kerr`, `circular_orbit_specific_energy`, `…_angular_momentum`: `E = −u_t` and
`L = u_φ` are Bardeen, Press & Teukolsky's `(x³ − 2x + a)/(x^{3/2} √D)` and `(x⁴ − 2ax + a²)/(x^{3/2} √D)`.
`N` stands for the common `1/(x^{3/2} √D)`. -/
theorem kepler_E_L (hx : x ≠ 0) (h : x ^ 3 + a ≠ 0) (N : ℝ) :
    let r := x ^ 2
    let W := 1 / (x ^ 3 + a)
    let ut := (x ^ 3 + a) * N;
    -(-(1 - 2 / r) + -(2 * a / r) * W) * ut = (x ^ 3 - 2 * x + a) * N ∧
      (-(2 * a / r) + (r ^ 2 + a ^ 2 + 2 * a ^ 2 / r) * W) * ut = (x ^ 4 - 2 * a * x + a ^ 2) * N := by
  intro r W ut; simp only [r, W, ut]; constructor <;> field_simp <;> ring

/-- The SRKit forms in `w = 1/x` are the same functions. -/
theorem srkit_forms (hx : x ≠ 0) :
    let w := 1 / x
    1 + a * w ^ 3 = (x ^ 3 + a) / x ^ 3 ∧ 1 - 3 * w ^ 2 + 2 * a * w ^ 3 = bpt a x / x ^ 3 ∧
      1 - 2 * w ^ 2 + a * w ^ 3 = (x ^ 3 - 2 * x + a) / x ^ 3 ∧
      1 - 2 * a * w ^ 3 + a * a * w ^ 2 * w ^ 2 = (x ^ 4 - 2 * a * x + a ^ 2) / x ^ 4 := by
  intro w; simp only [w, bpt]; refine ⟨?_, ?_, ?_, ?_⟩ <;> field_simp

/-- **`photon_orbit_kerr`, `photon_orbit_radius`**: `r = 2(1 + cos(⅔ arccos(−a)))` is a zero of `D`, that is of
`r² − 3r ± 2a√r`. -/
theorem photon_orbit (h1 : -1 ≤ a) (h2 : a ≤ 1) :
    let x := 2 * cos (1 / 3 * arccos (-a))
    2 * (1 + cos (2 / 3 * arccos (-a))) = x ^ 2 ∧ bpt a x = 0 ∧ 0 < x := by
  intro x
  set y := 1 / 3 * arccos (-a) with hy
  have h3 : cos (3 * y) = -a := by
    rw [show 3 * y = arccos (-a) by simp only [hy]; ring, cos_arccos (by linarith) (by linarith)]
  have hrange : arccos (-a) ≤ π := arccos_le_pi _
  have h0 := arccos_nonneg (-a)
  refine ⟨?_, ?_, ?_⟩
  · rw [show 2 / 3 * arccos (-a) = 2 * y by simp only [hy]; ring, cos_two_mul]; simp only [x]; ring
  · rw [cos_three_mul] at h3; simp only [bpt, x]; linear_combination 2 * h3
  · have := pi_pos
    exact mul_pos two_pos (cos_pos_of_mem_Ioo ⟨by linarith, by linarith⟩)

/-- `marginally_bound_radius`: at `r = 2 − a + 2√(1 − a)` the energy is the rest energy, `E² = 1`. -/
theorem marginally_bound {b : ℝ} (ha : a = 1 - b ^ 2) :
    2 - a + 2 * b = (1 + b) ^ 2 ∧
      ((1 + b) ^ 3 - 2 * (1 + b) + a) ^ 2 = (1 + b) ^ 3 * bpt a (1 + b) := by
  subst ha; simp only [bpt]; constructor <;> ring

/-! ### The innermost stable circular orbit -/

/-- The energy falls and then rises with radius, and its rate vanishes where `x⁴ − 6x² + 8ax − 3a² = 0`:
the ISCO condition, from `E² = (x³ − 2x + a)²/(x³ D)`. -/
theorem isco_condition (hx : x ≠ 0) (hD : bpt a x ≠ 0) :
    HasDerivAt (fun x => (x ^ 3 - 2 * x + a) ^ 2 / (x ^ 3 * bpt a x))
      (2 * (x ^ 3 - 2 * x + a) * (x ^ 4 - 6 * x ^ 2 + 8 * a * x - 3 * a ^ 2) / (x ^ 4 * bpt a x ^ 2)) x := by
  have h1 : HasDerivAt (fun x => x ^ 3 - 2 * x + a) (3 * x ^ 2 - 2) x := by
    have := ((hasDerivAt_pow 3 x).sub ((hasDerivAt_id' x).const_mul 2)).add_const a
    exact this.congr_deriv (by push_cast; ring)
  have h2 : HasDerivAt (bpt a) (3 * x ^ 2 - 3) x := by
    have := ((hasDerivAt_pow 3 x).sub ((hasDerivAt_id' x).const_mul 3)).add_const (2 * a)
    exact this.congr_deriv (by push_cast; ring)
  have h3 := (h1.fun_pow 2).div ((hasDerivAt_pow 3 x).mul h2) (mul_ne_zero (pow_ne_zero 3 hx) hD)
  refine h3.congr_deriv ?_
  simp only [Pi.mul_apply]
  have hb : bpt a x = x ^ 3 - 3 * x + 2 * a := rfl
  push_cast
  field_simp
  rw [hb]; ring

/-- `isco_kerr`, `isco`, `isco_radius`, first step: `Z₁ = 1 + p q (p + q)` with `p³ = 1 + a`, `q³ = 1 − a` solves
`(Z₁ − 1)³ = (1 − a²)(3Z₁ − 1)`, and lies in `[1, 3]`. -/
theorem isco_Z1 {p q : ℝ} (hp0 : 0 ≤ p) (hq0 : 0 ≤ q) (hp : p ^ 3 = 1 + a) (hq : q ^ 3 = 1 - a) :
    let Z := 1 + p * q * (p + q)
    (Z - 1) ^ 3 = (1 - a ^ 2) * (3 * Z - 1) ∧ 1 ≤ Z ∧ Z ≤ 3 := by
  intro Z
  have h1 : (Z - 1) ^ 3 = (1 - a ^ 2) * (3 * Z - 1) := by
    simp only [Z]
    have e : 1 - a ^ 2 = p ^ 3 * q ^ 3 := by rw [hp, hq]; ring
    rw [e]; linear_combination (p ^ 3 * q ^ 3) * hp + (p ^ 3 * q ^ 3) * hq
  have h2 : 1 ≤ Z := by simp only [Z]; have : 0 ≤ p * q * (p + q) := by positivity
                        linarith
  refine ⟨h1, h2, ?_⟩
  by_contra hc
  push Not at hc
  -- Z²(Z − 3) = −a² (3Z − 1)
  have h3 : Z ^ 2 * (Z - 3) = -(a ^ 2 * (3 * Z - 1)) := by linear_combination h1
  have h4 : 0 < Z ^ 2 * (Z - 3) := mul_pos (by positivity) (by linarith)
  have h5 : 0 ≤ a ^ 2 * (3 * Z - 1) := mul_nonneg (sq_nonneg a) (by linarith)
  linarith

/-- **The ISCO closed form**, `r = 3 + Z₂ ∓ √((3 − Z₁)(3 + Z₁ + 2Z₂))`, `Z₂ = √(3a² + Z₁²)`, solves the ISCO
condition squared, for both signs of the root `W`. -/
theorem isco_sq {Z Y W : ℝ} (hZ : (Z - 1) ^ 3 = (1 - a ^ 2) * (3 * Z - 1)) (hY : Y ^ 2 = 3 * a ^ 2 + Z ^ 2)
    (hW : W ^ 2 = (3 - Z) * (3 + Z + 2 * Y)) :
    let r := 3 + Y - W
    (r ^ 2 - 6 * r - 3 * a ^ 2) ^ 2 = 64 * a ^ 2 * r := by
  intro r; simp only [r]
  linear_combination (W ^ 2 - 4 * W * Y + 6 * Y ^ 2 - 2 * Y * Z + 6 * Y - Z ^ 2 - 6 * a ^ 2 - 9) * hW +
    (-4 * W * Y + 8 * W * Z - 24 * W + Y ^ 2 - 12 * Y * Z + 36 * Y - Z ^ 2 - 24 * Z - 3 * a ^ 2 + 72) * hY +
    (8 * W - 8 * Y - 24) * hZ

/-- The inner root is at most 6 and the outer at least 6. -/
theorem isco_side {Z Y W : ℝ} (hZ : (Z - 1) ^ 3 = (1 - a ^ 2) * (3 * Z - 1)) (h1 : 1 ≤ Z)
    (hY : Y ^ 2 = 3 * a ^ 2 + Z ^ 2) (hY0 : 0 ≤ Y)
    (hW : W ^ 2 = (3 - Z) * (3 + Z + 2 * Y)) (hW0 : 0 ≤ W) : 3 + Y - W ≤ 6 ∧ 6 ≤ 3 + Y + W := by
  -- Y² (3Z − 1) = 8 Z²; with t = Y/Z the claim (Y + Z)² ≤ 12 Y is (t − 1)(8 + 24t + 33t² − t³) ≥ 0
  have e1 : Y ^ 2 * (3 * Z - 1) = 8 * Z ^ 2 := by linear_combination (3 * Z - 1) * hY + 3 * hZ
  have hZ0 : 0 < Z := by linarith
  have hYZ : Z ≤ Y := by nlinarith [sq_nonneg a]
  have hY2 : Y ≤ 2 * Z := by nlinarith
  have key : (Y + Z) ^ 2 ≤ 12 * Y := by
    set t := Y / Z with ht
    have hYt : Y = t * Z := by simp only [ht]; field_simp
    have t1 : 1 ≤ t := by rw [ht, le_div_iff₀ hZ0]; linarith
    have t2 : t ≤ 2 := by rw [ht, div_le_iff₀ hZ0]; linarith
    have e2 : t ^ 2 * (3 * Z - 1) = 8 := by
      have : Z ^ 2 * (t ^ 2 * (3 * Z - 1)) = Z ^ 2 * 8 := by rw [hYt] at e1; linear_combination e1
      exact mul_left_cancel₀ (by positivity) this
    have e3 : Z * (1 + t) ^ 2 ≤ 12 * t := by
      have : t ^ 2 * (Z * (1 + t) ^ 2) ≤ t ^ 2 * (12 * t) := by
        have h5 : t ^ 2 * Z = (8 + t ^ 2) / 3 := by linarith
        have h6 : 0 ≤ (t - 1) * (8 + 24 * t + 33 * t ^ 2 - t ^ 3) :=
          mul_nonneg (by linarith) (by nlinarith [mul_nonneg (sq_nonneg t) (by linarith : 0 ≤ 2 - t)])
        calc _ = (8 + t ^ 2) / 3 * (1 + t) ^ 2 := by rw [← h5]; ring
          _ ≤ _ := by nlinarith
      exact le_of_mul_le_mul_left this (by positivity)
    have : (Y + Z) ^ 2 = Z * (Z * (1 + t) ^ 2) := by rw [hYt]; ring
    rw [this, hYt]
    have := mul_le_mul_of_nonneg_left e3 hZ0.le
    linarith
  have h5 : (Y - 3) ^ 2 ≤ W ^ 2 := by rw [hW]; nlinarith
  have := abs_le.mp (abs_le_of_sq_le_sq h5 hW0)
  constructor <;> linarith [this.1, this.2]

/-- **So the kit's radii are the ISCOs**, sign and all: with `x = √r`, `x⁴ − 6x² + 8ax − 3a² = 0` for the inner root
at `a ≥ 0` and the same with `−a` for the outer. -/
theorem isco_eq {Z Y W : ℝ} (ha0 : 0 ≤ a) (ha1 : a ≤ 1) (hZ : (Z - 1) ^ 3 = (1 - a ^ 2) * (3 * Z - 1))
    (h1 : 1 ≤ Z) (_h3 : Z ≤ 3) (hY : Y ^ 2 = 3 * a ^ 2 + Z ^ 2) (hY0 : 0 ≤ Y)
    (hW : W ^ 2 = (3 - Z) * (3 + Z + 2 * Y)) (hW0 : 0 ≤ W) :
    (∀ x, 0 ≤ x → x ^ 2 = 3 + Y - W → x ^ 4 - 6 * x ^ 2 + 8 * a * x - 3 * a ^ 2 = 0) ∧
      ∀ x, 0 ≤ x → x ^ 2 = 3 + Y + W → x ^ 4 - 6 * x ^ 2 - 8 * a * x - 3 * a ^ 2 = 0 := by
  have ha2 : a ^ 2 ≤ 1 := by nlinarith
  obtain ⟨s1, s2⟩ := isco_side hZ h1 hY hY0 hW hW0
  constructor
  · intro x hx hr
    have h := isco_sq hZ hY hW
    simp only at h
    rw [← hr] at h s1
    have hf : (x ^ 4 - 6 * x ^ 2 - 3 * a ^ 2 + 8 * a * x) * (x ^ 4 - 6 * x ^ 2 - 3 * a ^ 2 - 8 * a * x) = 0 := by
      linear_combination h
    rcases mul_eq_zero.mp hf with h' | h'
    · linarith
    · -- both sides vanish: x² (x² − 6) = 3a² + 8ax with x² ≤ 6
      have h4 : x ^ 2 * (x ^ 2 - 6) ≤ 0 := mul_nonpos_of_nonneg_of_nonpos (sq_nonneg x) (by linarith)
      have h5 : 0 ≤ a * x := mul_nonneg ha0 hx
      nlinarith [sq_nonneg a]
  · intro x hx hr
    have h := isco_sq (W := -W) hZ hY (by rw [neg_sq]; exact hW)
    simp only [sub_neg_eq_add] at h
    rw [← hr] at h s2
    have hf : (x ^ 4 - 6 * x ^ 2 - 3 * a ^ 2 + 8 * a * x) * (x ^ 4 - 6 * x ^ 2 - 3 * a ^ 2 - 8 * a * x) = 0 := by
      linear_combination h
    rcases mul_eq_zero.mp hf with h' | h'
    · have h4 : 0 ≤ x ^ 2 * (x ^ 2 - 6) := mul_nonneg (sq_nonneg x) (by linarith)
      have h6 : 1 ≤ x := by nlinarith
      have h7 : a * a ≤ a * x := mul_le_mul_of_nonneg_left (by linarith) ha0
      nlinarith
    · linarith

/-- `isco_specific_energy`, `accretion_efficiency`, `isco_specific_angular_momentum`, `isco_dt_dtau`: with
`t = √(3r − 2)`, on the ISCO `a = x (4 − t)/3`, and there `E² = 1 − 2/(3r)`,
`L = (2/3√3)(1 + 2t)` and `u^t = E (t² − t + 6)/(t (t − 1))`. The last two are stated through
`L² D x³` and `u^t/E`. -/
theorem isco_values {t : ℝ} (ht : t ^ 2 = 3 * x ^ 2 - 2) (ha : a = x * (4 - t) / 3) (_hx : 0 < x) (_ht1 : 1 < t) :
    x ^ 4 - 6 * x ^ 2 + 8 * a * x - 3 * a ^ 2 = 0 ∧
      (x ^ 3 - 2 * x + a) ^ 2 * (3 * x ^ 2) = (3 * x ^ 2 - 2) * (x ^ 3 * bpt a x) ∧
      27 * (x ^ 4 - 2 * a * x + a ^ 2) ^ 2 = 4 * (1 + 2 * t) ^ 2 * (x ^ 3 * bpt a x) ∧
      (x ^ 3 + a) * (t * (t - 1)) = (x ^ 3 - 2 * x + a) * (t ^ 2 - t + 6) := by
  have hx2 : x ^ 2 = (t ^ 2 + 2) / 3 := by linarith
  have e3 : x ^ 3 = x * ((t ^ 2 + 2) / 3) := by rw [← hx2]; ring
  have e4 : x ^ 4 = ((t ^ 2 + 2) / 3) ^ 2 := by rw [← hx2]; ring
  subst ha
  refine ⟨?_, ?_, ?_, ?_⟩
  · linear_combination (x ^ 2 + (t ^ 2 + 2) / 3 - 6 + 8 * (4 - t) / 3 - (4 - t) ^ 2 / 3) * hx2
  · have n1 : x ^ 3 - 2 * x + x * (4 - t) / 3 = x * ((t ^ 2 - t) / 3) := by rw [e3]; ring
    have n2 : bpt (x * (4 - t) / 3) x = x * ((t ^ 2 - 2 * t + 1) / 3) := by rw [bpt, e3]; ring
    rw [n1, n2, ← ht]; ring
  · simp only [bpt]
    have : x ^ 4 - 2 * (x * (4 - t) / 3) * x + (x * (4 - t) / 3) ^ 2 =
        x ^ 2 * (x ^ 2 - 2 * (4 - t) / 3 + (4 - t) ^ 2 / 9) := by ring
    rw [this, e3, show x * ((t ^ 2 + 2) / 3) * (x * ((t ^ 2 + 2) / 3) - 3 * x + 2 * (x * (4 - t) / 3)) =
      x ^ 2 * ((t ^ 2 + 2) / 3 * ((t ^ 2 + 2) / 3 - 3 + 2 * (4 - t) / 3)) by ring, hx2]
    ring
  · rw [e3]; ring

end Circular

/-! ### Observers around the hole -/

section Observers
variable {M a Q r s c : ℝ}

/-- `A = (r² + a²)² − a² Δ s²` -/
def bigA (M a Q r s : ℝ) : ℝ := (r * r + a * a) * (r * r + a * a) - a * a * Del M a Q r * s * s

/-- **`KerrPoint::new`, `Stationary::at`**: for an observer turning at `Ω`, `u·u/(u^t)²` is `−(α² − ϖ²(Ω − ω)²)` with
the lapse `α² = ΣΔ/A`, the dragging `ω = a w/A` and `ϖ² = A s²/Σ`. -/
theorem stationary_norm (hsc : s ^ 2 + c ^ 2 = 1) (hS : Sig a r c ≠ 0) (hA : bigA M a Q r s ≠ 0) (W : ℝ) :
    gtt M a Q r c + 2 * W * gtp M a Q r s c + W ^ 2 * gpp M a Q r s c =
      -(Sig a r c * Del M a Q r / bigA M a Q r s -
        bigA M a Q r s * s ^ 2 / Sig a r c * (W - a * wf M Q r / bigA M a Q r s) ^ 2) := by
  have hc : c * c = 1 - s * s := by linear_combination hsc
  have e1 : Sig a r c = r * r + a * a - a * a * (s * s) := by rw [Sig, mul_assoc, hc]; ring
  have e2 : wf M Q r = r * r + a * a - Del M a Q r := by rw [wf, Del]; ring
  simp only [gtt, gtp, gpp]
  have eA : bigA M a Q r s = (r * r + a * a) * (r * r + a * a) - a * a * Del M a Q r * s * s := rfl
  rw [e2]
  generalize Del M a Q r = D at *
  generalize bigA M a Q r s = A at *
  generalize Sig a r c = S at *
  field_simp
  rw [eA, e1]; ring

/-- `zamo`: at `Ω = ω` the norm is `−α²`, for any `r` outside the horizon, the ergosphere included, and the
angular momentum `g_tφ + Ω g_φφ` is zero. -/
theorem zamo_L (hsc : s ^ 2 + c ^ 2 = 1) (hS : Sig a r c ≠ 0) (hA : bigA M a Q r s ≠ 0) :
    gtp M a Q r s c + a * wf M Q r / bigA M a Q r s * gpp M a Q r s c = 0 := by
  have hc : c * c = 1 - s * s := by linear_combination hsc
  have e1 : Sig a r c = r * r + a * a - a * a * (s * s) := by rw [Sig, mul_assoc, hc]; ring
  have e2 : wf M Q r = r * r + a * a - Del M a Q r := by rw [wf, Del]; ring
  simp only [gtp, gpp]
  have eA : bigA M a Q r s = (r * r + a * a) * (r * r + a * a) - a * a * Del M a Q r * s * s := rfl
  rw [e2]
  generalize Del M a Q r = D at *
  generalize bigA M a Q r s = A at *
  generalize Sig a r c = S at *
  field_simp
  rw [eA, e1]; ring

/-- `horizon_angular_velocity`, `irreducible_mass`: on the horizon `Δ = 0` the dragging is `a/(r₊² + a²)`, and for
Kerr `r₊² + a² = 2M r₊ = 4 M_irr²`. -/
theorem horizon_values {R : ℝ} (hR : R ^ 2 = M * M - a * a) (h : (M + R) * (M + R) + a * a ≠ 0) :
    a * wf M 0 (M + R) / bigA M a 0 (M + R) s = a / ((M + R) * (M + R) + a * a) ∧
      (M + R) * (M + R) + a * a = 2 * M * (M + R) := by
  have hD : Del M a 0 (M + R) = 0 := by rw [Del]; linear_combination hR
  have hw : wf M 0 (M + R) = (M + R) * (M + R) + a * a := by rw [wf]; linear_combination -hR
  refine ⟨?_, by linear_combination hR⟩
  rw [bigA, hD, hw]; generalize (M + R) * (M + R) + a * a = K at *; field_simp; ring

/-- `extractable_energy_fraction`: the form without cancellation. -/
theorem extractable {R h : ℝ} (hR : R ^ 2 = 1 - a * a) (hR0 : 0 ≤ R) (hh : h ^ 2 = 1 / 2 * (1 + R)) (hh0 : 0 ≤ h) :
    1 / 2 * (a * a / (1 + R)) / (1 + h) = 1 - h := by
  have h1 : 1 + R ≠ 0 := by positivity
  have h2 : 1 + h ≠ 0 := by positivity
  field_simp
  linear_combination hR + 2 * (1 + R) * hh

end Observers

end SRKitChecks.Kerr
