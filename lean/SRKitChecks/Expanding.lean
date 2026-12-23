/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.SpecialFunctions.Pow.Deriv
import Mathlib.Analysis.SpecialFunctions.Arsinh
import Mathlib.Analysis.SpecialFunctions.Trigonometric.DerivHyp
import Mathlib.Analysis.Calculus.MeanValue
import Mathlib.Tactic.LinearCombination

/-!
# SRKit's expanding universe (`srkit-flrw`)

Flat space with matter and a cosmological constant. With `h = H₀√Ω_Λ`, `θ = (3/2) h t` and `s³ = Ω_m/Ω_Λ`,

    a(t) = s (sinh θ)^{2/3}.

The conformal-time functions `eta_hat` and `rem_hat` are series in the code; what is proved here is what their
callers do with conformal time, not those series.
-/

namespace SRKitChecks.Expanding

open Real

section Scale
variable {h s t : ℝ}

/-- `scale_factor` -/
noncomputable def scale (h s t : ℝ) : ℝ := s * sinh (3 / 2 * h * t) ^ (2 / 3 : ℝ)

/-- `hubble`: `ȧ = a h/tanh θ`. -/
theorem scale_deriv (hh : 0 < h) (ht : 0 < t) :
    HasDerivAt (scale h s) (scale h s t * (h / tanh (3 / 2 * h * t))) t := by
  have hθ : 0 < sinh (3 / 2 * h * t) := sinh_pos_iff.mpr (by positivity)
  have h1 : HasDerivAt (fun t => 3 / 2 * h * t) (3 / 2 * h) t := by
    simpa using (hasDerivAt_id' t).const_mul (3 / 2 * h)
  have h2 := (h1.sinh.rpow_const (p := (2 / 3 : ℝ)) (Or.inl hθ.ne')).const_mul s
  refine h2.congr_deriv ?_
  rw [scale, rpow_sub_one hθ.ne', tanh_eq_sinh_div_cosh]
  field_simp

/-- **The scale factor solves Friedmann's equation**, `H² = H₀²(Ω_m/a³ + Ω_Λ)`: `hubble` and
`hubble_at_scale_factor` agree. `H₀² Ω_Λ = h²`, `s³ = Ω_m/Ω_Λ`. -/
theorem friedmann (hh : 0 < h) (hs : 0 < s) (ht : 0 < t) :
    (h / tanh (3 / 2 * h * t)) ^ 2 = h ^ 2 * (s ^ 3 / scale h s t ^ 3 + 1) := by
  have hθ : 0 < sinh (3 / 2 * h * t) := sinh_pos_iff.mpr (by positivity)
  have h3 : scale h s t ^ 3 = s ^ 3 * sinh (3 / 2 * h * t) ^ 2 := by
    rw [scale, mul_pow, ← rpow_natCast (sinh _ ^ (2 / 3 : ℝ)), ← rpow_mul hθ.le]
    norm_num
  rw [h3, tanh_eq_sinh_div_cosh]
  have hc := cosh_sq (3 / 2 * h * t)
  generalize sinh (3 / 2 * h * t) = S at *
  generalize cosh (3 / 2 * h * t) = K at *
  field_simp
  linear_combination hc

/-- `time_at_scale_factor`: `asinh((a/s)^{3/2})/(3h/2)` undoes it. -/
theorem time_at_scale (hh : 0 < h) (hs : 0 < s) (ht : 0 < t) :
    let r := scale h s t / s
    arsinh (r * √r) / (3 / 2 * h) = t := by
  intro r
  have hθ : 0 < sinh (3 / 2 * h * t) := sinh_pos_iff.mpr (by positivity)
  have hr : r = sinh (3 / 2 * h * t) ^ (2 / 3 : ℝ) := by simp only [r, scale]; field_simp
  have : r * √r = sinh (3 / 2 * h * t) := by
    rw [hr, sqrt_eq_rpow, ← rpow_mul hθ.le, ← rpow_add hθ]; norm_num
  rw [this, arsinh_sinh]; field_simp

/-- `age`: `a = 1` at `asinh √(Ω_Λ/Ω_m)/(3h/2)`. -/
theorem age (hh : 0 < h) (hs : 0 < s) : scale h s (arsinh √(1 / s ^ 3) / (3 / 2 * h)) = 1 := by
  rw [scale, show 3 / 2 * h * (arsinh √(1 / s ^ 3) / (3 / 2 * h)) = arsinh √(1 / s ^ 3) by field_simp, sinh_arsinh,
    sqrt_eq_rpow, ← rpow_mul (by positivity), show (1 / 2 * (2 / 3) : ℝ) = 1 / 3 by norm_num, one_div,
    inv_rpow (by positivity), ← rpow_natCast s 3, ← rpow_mul hs.le]
  norm_num; field_simp

/-- `ln_scale_factor`, `redshift_between`: `ln a = ⅓ ln(Ω_m/Ω_Λ) + v`, so `e^{v₂ − v₁} − 1 = a₂/a₁ − 1`. -/
theorem ln_scale (hh : 0 < h) (hs : 0 < s) (ht : 0 < t) :
    log (scale h s t) = log (s ^ 3) / 3 + 2 / 3 * log (sinh (3 / 2 * h * t)) := by
  have hθ : 0 < sinh (3 / 2 * h * t) := sinh_pos_iff.mpr (by positivity)
  rw [scale, log_mul hs.ne' (rpow_pos_of_pos hθ _).ne', log_rpow hθ, log_pow]; push_cast; ring

theorem redshift_between {a₁ a₂ : ℝ} (h1 : 0 < a₁) (h2 : 0 < a₂) (c : ℝ) :
    exp ((log a₂ - c) - (log a₁ - c)) - 1 = a₂ / a₁ - 1 := by
  rw [sub_sub_sub_cancel_right, exp_sub, exp_log h1, exp_log h2]

/-- `scale_factor_at_redshift`, `redshift_at_scale_factor` -/
theorem redshift_inverse {z : ℝ} (_hz : 1 + z ≠ 0) : 1 / (1 / (1 + z)) - 1 = z := by field_simp; ring

end Scale

/-! ### Motion through the expanding universe (`drag.rs`) -/

section Drag
variable {a H u : ℝ → ℝ} {t α : ℝ}

/-- `recession_speed`: a fixed comoving separation recedes at `H d`. -/
theorem recession (ha : HasDerivAt a (H t * a t) t) (χ : ℝ) : HasDerivAt (fun t => a t * χ) (H t * (a t * χ)) t :=
  (ha.mul_const χ).congr_deriv (by ring)

/-- `coasting_proper_velocity`, `thrust_proper_velocity`: `u̇ = α − H u` says that `a u` grows at `α a`. Coasting
(`α = 0`) keeps `a u`, and `I` with `İ = a` gives `a₂ u₂ = a₁ u₁ + α (I₂ − I₁)`. -/
theorem peculiar (ha : HasDerivAt a (H t * a t) t) (hu : HasDerivAt u (α - H t * u t) t) :
    HasDerivAt (fun t => a t * u t) (α * a t) t := (ha.mul hu).congr_deriv (by ring)

theorem thrust_solution {I : ℝ → ℝ} (ha : ∀ t, HasDerivAt a (H t * a t) t) (hI : ∀ t, HasDerivAt I (a t) t)
    (hu : ∀ t, HasDerivAt u (α - H t * u t) t) (hne : ∀ t, a t ≠ 0) (t₁ t₂ : ℝ) :
    u t₂ = u t₁ * (a t₁ / a t₂) + α * (I t₂ - I t₁) / a t₂ := by
  have hd : ∀ t, HasDerivAt (fun t => a t * u t - α * I t) 0 t := fun t =>
    ((peculiar (ha t) (hu t)).sub ((hI t).const_mul α)).congr_deriv (by ring)
  have := is_const_of_deriv_eq_zero (fun x => (hd x).differentiableAt) (fun x => (hd x).deriv) t₂ t₁
  have h2 := hne t₂
  field_simp; linarith

/-- `coasting_rapidity`, `coasting_gamma`: the same in `sinh φ` and in `γ`. -/
theorem coasting_forms {g k : ℝ} (hg : 1 ≤ g) :
    √(1 + (g - 1) * (g + 1) * k * k) = √(1 + (√(g ^ 2 - 1) * k) ^ 2) := by
  rw [mul_pow, sq_sqrt (by nlinarith)]; congr 1; ring

/-- `de_sitter_thrust_proper_velocity`, `drag_limited_proper_velocity`: with `H` constant the solution is
`u e^{−ht} + (α/h)(1 − e^{−ht})`, and `α/h` is where thrust and drag balance. -/
theorem deSitter_thrust {h : ℝ} (hh : h ≠ 0) (u₀ α t : ℝ) :
    HasDerivAt (fun t => u₀ * exp (-h * t) - α / h * (exp (-h * t) - 1))
      (α - h * (u₀ * exp (-h * t) - α / h * (exp (-h * t) - 1))) t ∧ α - h * (α / h) = 0 := by
  constructor
  · have h1 : HasDerivAt (fun t => exp (-h * t)) (exp (-h * t) * -h) t := by
      simpa using ((hasDerivAt_id' t).const_mul (-h)).exp
    refine ((h1.const_mul u₀).sub ((h1.sub_const 1).const_mul (α / h))).congr_deriv ?_
    field_simp; ring
  · field_simp; ring

/-- `lambda_tidal_acceleration`, `de_sitter_recession_speed`: once `a ∝ e^{ht}`, separations obey `ḋ = h d`,
`d̈ = h² d`. -/
theorem deSitter_tidal (h d₀ t : ℝ) :
    HasDerivAt (fun t => d₀ * exp (h * t)) (h * (d₀ * exp (h * t))) t ∧
      HasDerivAt (fun t => h * (d₀ * exp (h * t))) (h * h * (d₀ * exp (h * t))) t := by
  have h1 : HasDerivAt (fun t => exp (h * t)) (exp (h * t) * h) t := by
    simpa using ((hasDerivAt_id' t).const_mul h).exp
  exact ⟨(h1.const_mul d₀).congr_deriv (by ring), ((h1.const_mul d₀).const_mul h).congr_deriv (by ring)⟩

/-- `cmb_crossover_scale_factor`: `T₀/a` falls to `T` at `a = T₀/T`. -/
theorem crossover {T₀ T : ℝ} (h0 : T₀ ≠ 0) (h : T ≠ 0) : T₀ / (T₀ / T) = T := by field_simp

end Drag

/-! ### Light and conformal time (`conformal.rs`) -/

section Conformal
variable {a η : ℝ → ℝ}

/-- `comoving_distance`, `light_arrival_time`, `light_emission_time`, `light_reception`: light covers comoving
distance at `1/a`, the rate of conformal time. So light that leaves at `t₁` has covered `η(t₂) − η(t₁)`. -/
theorem light_conformal {χ : ℝ → ℝ} (hη : ∀ t, HasDerivAt η (1 / a t) t) (hχ : ∀ t, HasDerivAt χ (1 / a t) t)
    (t₁ t₂ : ℝ) : χ t₂ - χ t₁ = η t₂ - η t₁ := by
  have hd : ∀ t, HasDerivAt (fun t => χ t - η t) 0 t := fun t => ((hχ t).sub (hη t)).congr_deriv (sub_self _)
  have := is_const_of_deriv_eq_zero (fun x => (hd x).differentiableAt) (fun x => (hd x).deriv) t₂ t₁
  linarith

/-- `event_horizon`, `reach`, `last_contact_time`, `last_reply_time`: with `η` increasing and never reaching its
limit `ηmax`, light sent at `t` reaches comoving distance `χ` exactly when `χ < ηmax − η(t)`; there and back needs
`2χ`. -/
theorem reach_iff {ηmax : ℝ} (hc : Continuous η) (hm : StrictMono η) (hlt : ∀ t, η t < ηmax)
    (hlim : ∀ y < ηmax, ∃ t, y < η t) (t χ : ℝ) (hχ : 0 ≤ χ) :
    (∃ t', t ≤ t' ∧ η t' - η t = χ) ↔ χ < ηmax - η t := by
  constructor
  · rintro ⟨t', _, h⟩; have := hlt t'; linarith
  · intro h
    obtain ⟨T, hT⟩ := hlim (η t + χ) (by linarith)
    have htT : t ≤ T := by
      by_contra hcon
      push Not at hcon
      have := hm hcon; linarith
    obtain ⟨t', ht', h'⟩ := intermediate_value_Icc htT hc.continuousOn ⟨(by linarith : η t ≤ η t + χ), hT.le⟩
    exact ⟨t', ht'.1, by linarith⟩

end Conformal

end SRKitChecks.Expanding
