/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.SpecialFunctions.Trigonometric.InverseDeriv
import Mathlib.Analysis.SpecialFunctions.Arsinh
import Mathlib.Analysis.SpecialFunctions.Sqrt
import Mathlib.Analysis.SpecialFunctions.Artanh
import Mathlib.Tactic.LinearCombination

/-!
# Clocks and delays in a weak field, Newton's orbits, and Hawking's lifetime

`srkit-gr` (`schwarzschild.rs`, `weak_field.rs`, `newtonian.rs`, `hawking.rs`). The other closed forms of `schwarzschild.rs`
(horizon, photon sphere, ISCO, redshift, the marginally bound orbit) are theorems of
[`physlib_Relativity`](https://github.com/TonyXTYan/physlib_Relativity).
-/

namespace SRKitChecks.Statics

open Real

/-! ### Schwarzschild -/

section Schw
variable {r : ℝ}

/-- `circular_orbit_dt_dtau`: `(u^t)² (1 − 2M/r − r²Ω²) = 1` with `Ω² = M/r³` gives `u^t = 1/√(1 − 3M/r)`. -/
theorem circular_dt_dtau {M : ℝ} (hr : 0 < r) (h : 3 * M < r) :
    (1 / √(1 - 3 * M / r)) ^ 2 * (1 - 2 * M / r - r ^ 2 * (M / r ^ 3)) = 1 := by
  have h1 : 0 < 1 - 3 * M / r := by rw [sub_pos, div_lt_one hr]; exact h
  rw [div_pow, sq_sqrt h1.le, show 1 - 2 * M / r - r ^ 2 * (M / r ^ 3) = 1 - 3 * M / r by field_simp; ring]
  field_simp

end Schw

/-! ### First-order formulas (`weak_field.rs`), and Newtonian ones (`newtonian.rs`) -/

/-- `static_rate_offset`, `circular_orbit_rate_offset`: the first-order parts of `√(1 − 2x)` and `√(1 − 3x)`,
`x = GM/(r c²)`. -/
theorem rate_offsets : HasDerivAt (fun x : ℝ => √(1 - 2 * x)) (-1) 0 ∧
    HasDerivAt (fun x : ℝ => √(1 - 3 * x)) (-(3 / 2)) 0 := by
  constructor
  · have := (((hasDerivAt_id' (0 : ℝ)).const_mul 2).const_sub 1).sqrt (by norm_num)
    refine this.congr_deriv ?_
    norm_num
  · have := (((hasDerivAt_id' (0 : ℝ)).const_mul 3).const_sub 1).sqrt (by norm_num)
    refine this.congr_deriv ?_
    norm_num

/-- `orbit_vs_surface_rate_offset`: a clock on the turning ground also loses `v²/2c²`: the first-order part of
`√(1 − 2x − y)` along any direction `(x, y) = s (p, q)`. -/
theorem surface_offset (p q : ℝ) : HasDerivAt (fun s : ℝ => √(1 - 2 * (s * p) - s * q)) (-p - 1 / 2 * q) 0 := by
  have := ((((hasDerivAt_id' (0 : ℝ)).mul_const p).const_mul 2).const_sub 1).sub ((hasDerivAt_id' (0 : ℝ)).mul_const q)
  refine (this.sqrt (by simp)).congr_deriv ?_
  simp; ring

/-- `shapiro_delay_leg`: `asinh(√(r² − b²)/b)` is `∫ dr/√(r² − b²)` from the closest point, the first-order excess
delay per `2GM/c³`. -/
theorem shapiro_leg {b r : ℝ} (hb : 0 < b) (hr : b < r) :
    HasDerivAt (fun r => arsinh (√(r ^ 2 - b ^ 2) / b)) (1 / √(r ^ 2 - b ^ 2)) r ∧
      √((r - b) / b) * √((r + b) / b) = √(r ^ 2 - b ^ 2) / b := by
  have hW2 : 0 < r ^ 2 - b ^ 2 := by nlinarith
  constructor
  · have hW := sqrt_pos.mpr hW2
    have h1 := (((hasDerivAt_pow 2 r).sub_const (b ^ 2)).sqrt hW2.ne').div_const b
    refine h1.arsinh.congr_deriv ?_
    have : √(1 + (√(r ^ 2 - b ^ 2) / b) ^ 2) = r / b := by
      rw [div_pow, sq_sqrt hW2.le, show 1 + (r ^ 2 - b ^ 2) / b ^ 2 = (r / b) ^ 2 by field_simp; ring]
      exact sqrt_sq (by have : 0 < r := by linarith
                        positivity)
    rw [this]
    have : 0 < r := by linarith
    simp only [smul_eq_mul]; push_cast; field_simp
  · rw [← sqrt_mul (by rw [le_div_iff₀ hb]; linarith), show (r - b) / b * ((r + b) / b) = (r ^ 2 - b ^ 2) / b ^ 2 by
      field_simp; ring, sqrt_div hW2.le, sqrt_sq hb.le]

/-- `shapiro_delay_between`: the two legs add up to `2 atanh(d/(r₁ + r₂))`, `d` the separation. Written with
exponentials: `A = r₁ + u₁`, `B = r₂ + u₂`, `u² = r² − b²`. -/
theorem shapiro_between {b r₁ r₂ u₁ u₂ : ℝ} (hb : 0 < b) (h1 : u₁ ^ 2 = r₁ ^ 2 - b ^ 2) (h2 : u₂ ^ 2 = r₂ ^ 2 - b ^ 2)
    (hA : 0 < r₁ + u₁) (hB : 0 < r₂ + u₂) :
    (1 + (u₁ + u₂) / (r₁ + r₂)) * b ^ 2 = (r₁ + u₁) * (r₂ + u₂) * (1 - (u₁ + u₂) / (r₁ + r₂)) := by
  have e1 : r₁ - u₁ = b ^ 2 / (r₁ + u₁) := by rw [eq_div_iff hA.ne']; linear_combination -h1
  have e2 : r₂ - u₂ = b ^ 2 / (r₂ + u₂) := by rw [eq_div_iff hB.ne']; linear_combination -h2
  have hs : r₁ + r₂ ≠ 0 := by
    have : 0 < b ^ 2 / (r₁ + u₁) := by positivity
    have : 0 < b ^ 2 / (r₂ + u₂) := by positivity
    linarith
  field_simp
  linear_combination (r₂ + u₂) * h1 + (r₁ + u₁) * h2

/-- `einstein_angle`: on the axis the lens equation `θ D_s = α D_ls`, `α = 4GM/(c² θ D_l)`, gives `θ²`. -/
theorem einstein_angle {k Dl Ds Dls θ : ℝ} (hθ : θ ≠ 0) (hl : Dl ≠ 0) (hs : Ds ≠ 0) :
    θ * Ds = k / (θ * Dl) * Dls ↔ θ ^ 2 = k * (Dls / Ds) / Dl := by
  constructor
  · intro h; field_simp at h ⊢; linear_combination h
  · intro h; field_simp at h ⊢; linear_combination h

/-- `circular_speed`, `escape_speed`, `circular_period` -/
theorem newton_speeds {k r v w : ℝ} (hr : 0 < r) (hk : 0 < k) (hv : v = √(k / r)) (hw : w = √(2 * k / r)) :
    v ^ 2 / r = k / r ^ 2 ∧ 1 / 2 * w ^ 2 - k / r = 0 ∧ 2 * π * r * √(r / k) = 2 * π * r / v := by
  have hv2 : v ^ 2 = k / r := by rw [hv]; exact sq_sqrt (by positivity)
  have hw2 : w ^ 2 = 2 * k / r := by rw [hw]; exact sq_sqrt (by positivity)
  refine ⟨by rw [hv2]; field_simp, by rw [hw2]; field_simp; ring, ?_⟩
  rw [hv, div_eq_mul_inv _ √(k / r), ← sqrt_inv, inv_div]

/-- `synodic_period` -/
theorem synodic {a b : ℝ} (ha : 0 < a) (hb : 0 < b) (h : a ≠ b) :
    1 / (a * (b / |b - a|)) = |1 / a - 1 / b| := by
  have h1 : 1 / a - 1 / b = (b - a) / (a * b) := by field_simp
  have : |b - a| ≠ 0 := abs_ne_zero.mpr (sub_ne_zero.mpr h.symm)
  rw [h1, abs_div, abs_of_pos (mul_pos ha hb)]; field_simp

/-- `hohmann_delta_v`: the speed on the transfer ellipse at `r₁` is `√(2k r₂/(r₁(r₁ + r₂)))` (vis-viva with
semi-axis `(r₁ + r₂)/2`), and the burn is its difference from the circular speed, without cancellation. -/
theorem hohmann {k r₁ r₂ v q : ℝ} (h1 : 0 < r₁) (h2 : 0 < r₂) (hv : v ^ 2 = k / r₁) (hq : 0 ≤ q)
    (hq2 : q ^ 2 = 2 * r₂ / (r₁ + r₂)) :
    v * ((r₂ - r₁) / (r₁ + r₂)) / (q + 1) = v * q - v ∧
      (v * q) ^ 2 = k * (2 / r₁ - 1 / (1 / 2 * (r₁ + r₂))) := by
  have hs : r₁ + r₂ ≠ 0 := by positivity
  have hq1 : q + 1 ≠ 0 := by positivity
  constructor
  · have : (r₂ - r₁) / (r₁ + r₂) = q ^ 2 - 1 := by rw [hq2]; field_simp; ring
    rw [this]; field_simp; ring
  · rw [mul_pow, hv, hq2]; field_simp; ring

/-- `binding_energy_uniform_sphere`: building the sphere shell by shell, the energy `(3/5) G M² r⁵/R⁶` released up to
radius `r` grows at `G m(r) dm/r`, `m = M r³/R³`; at `r = R` it is `0.6 G M²/R`. -/
theorem binding {G M R r : ℝ} (hR : R ≠ 0) (hr : r ≠ 0) :
    HasDerivAt (fun r => 3 / 5 * G * M ^ 2 * r ^ 5 / R ^ 6)
      (G * (M * r ^ 3 / R ^ 3) * (3 * M * r ^ 2 / R ^ 3) / r) r ∧
      3 / 5 * G * M ^ 2 * R ^ 5 / R ^ 6 = 0.6 * G * M * M / R := by
  constructor
  · refine (((hasDerivAt_pow 5 r).const_mul (3 / 5 * G * M ^ 2)).div_const (R ^ 6)).congr_deriv ?_
    push_cast; field_simp
  · norm_num; field_simp

/-- `lifetime`, `mass_loss_rate`, `mass_for_lifetime`: with `Ṁ = −κ/M²` the time left, `M³/(3κ)`, falls at rate one. -/
theorem hawking_lifetime {κ : ℝ} (hκ : κ ≠ 0) {M : ℝ → ℝ} {t : ℝ} (hM : M t ≠ 0)
    (h : HasDerivAt M (-(κ / M t ^ 2)) t) : HasDerivAt (fun t => M t ^ 3 / (3 * κ)) (-1) t := by
  refine ((h.fun_pow 3).div_const (3 * κ)).congr_deriv ?_
  push_cast; field_simp

end SRKitChecks.Statics
