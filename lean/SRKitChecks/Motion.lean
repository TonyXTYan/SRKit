/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Boost
import Mathlib.Analysis.InnerProductSpace.Calculus
import Mathlib.Analysis.SpecialFunctions.Arsinh
import Mathlib.Analysis.SpecialFunctions.Log.Deriv
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Deriv

/-!
# SRKit's motions along a line: burns, rides, rockets

`segment.rs`, `trip.rs`, `plan.rs`, `reach.rs`, `rocket.rs`.

A run along a line is fixed by its rapidity `φ` against proper time `s`:

    dt/ds = cosh φ,   dx/ds = sinh φ,   dφ/ds = proper acceleration.

Each closed form below is checked against those three derivatives, or against the condition it solves.
-/

namespace SRKitChecks.Motion

open Real Boost

/-! ### Differences without cancellation -/

/-- `d_sinh` -/
theorem dSinh_eq (p d : ℝ) : 2 * cosh (p + 1 / 2 * d) * sinh (1 / 2 * d) = sinh (p + d) - sinh p := by
  have h1 : sinh (p + d) = sinh ((p + 1 / 2 * d) + 1 / 2 * d) := by ring_nf
  have h2 : sinh p = sinh ((p + 1 / 2 * d) - 1 / 2 * d) := by ring_nf
  rw [h1, h2, sinh_add, sinh_sub]; ring

/-- `d_cosh` -/
theorem dCosh_eq (p d : ℝ) : 2 * sinh (p + 1 / 2 * d) * sinh (1 / 2 * d) = cosh (p + d) - cosh p := by
  have h1 : cosh (p + d) = cosh ((p + 1 / 2 * d) + 1 / 2 * d) := by ring_nf
  have h2 : cosh p = cosh ((p + 1 / 2 * d) - 1 / 2 * d) := by ring_nf
  rw [h1, h2, cosh_add, cosh_sub]; ring

/-- `cosh_m1`, `kinetic_per_rest_energy`: `2 sinh²(φ/2) = γ − 1`. -/
theorem coshM1_eq (φ : ℝ) : 2 * sinh (1 / 2 * φ) * sinh (1 / 2 * φ) = cosh φ - 1 := by
  simpa using dCosh_eq 0 φ

/-- `acosh1p`: `2 asinh √(x/2)` is the non-negative rapidity with `γ = 1 + x`. -/
theorem acosh1p_spec {x : ℝ} (hx : 0 ≤ x) :
    0 ≤ 2 * arsinh √(1 / 2 * x) ∧ cosh (2 * arsinh √(1 / 2 * x)) = 1 + x := by
  refine ⟨mul_nonneg two_pos.le (arsinh_nonneg_iff.mpr (sqrt_nonneg _)), ?_⟩
  have h := coshM1_eq (2 * arsinh √(1 / 2 * x))
  rw [show 1 / 2 * (2 * arsinh √(1 / 2 * x)) = arsinh √(1 / 2 * x) by ring, sinh_arsinh, mul_assoc,
    mul_self_sqrt (by positivity)] at h
  linarith

theorem cosh_unique {φ ψ : ℝ} (h1 : 0 ≤ φ) (h2 : 0 ≤ ψ) (h : cosh φ = cosh ψ) : φ = ψ := by
  exact cosh_strictMonoOn.injOn h1 h2 h

/-- `speed_shortfall`: `1 − tanh φ`. -/
theorem speedShortfall_eq (φ : ℝ) : 2 / (exp (2 * φ) + 1) = 1 - tanh φ := by
  have h := exp_pos φ
  rw [tanh_eq_sinh_div_cosh, sinh_eq, cosh_eq, exp_neg, show 2 * φ = φ + φ by ring, exp_add]
  field_simp; ring

/-- `doppler_of_rapidity`: `e^φ` is `√((1 + β)/(1 − β))`. -/
theorem dopplerOfRapidity_eq (φ : ℝ) : exp φ = √((1 + tanh φ) / (1 - tanh φ)) := by
  have h := exp_pos φ
  rw [← speedShortfall_eq, show 1 + tanh φ = 2 - (1 - tanh φ) by ring, ← speedShortfall_eq,
    show (2 - 2 / (exp (2 * φ) + 1)) / (2 / (exp (2 * φ) + 1)) = exp φ ^ 2 by
      rw [show 2 * φ = φ + φ by ring, exp_add]; field_simp; ring]
  exact (sqrt_sq h.le).symm

/-! ### Constant proper acceleration (`Hyperbolic`) -/

/-- `at_tau`, `t_of_tau`: time and distance after proper time `s`, from rapidity `φ₀`. -/
theorem hyperbolic_deriv {α : ℝ} (hα : α ≠ 0) (φ₀ s : ℝ) :
    HasDerivAt (fun s => (sinh (φ₀ + α * s) - sinh φ₀) / α) (cosh (φ₀ + α * s)) s ∧
      HasDerivAt (fun s => (cosh (φ₀ + α * s) - cosh φ₀) / α) (sinh (φ₀ + α * s)) s := by
  have h : HasDerivAt (fun s => φ₀ + α * s) α s := by
    simpa using ((hasDerivAt_id' s).const_mul α).const_add φ₀
  constructor
  · exact ((h.sinh.sub_const _).div_const α).congr_deriv (by field_simp)
  · exact ((h.cosh.sub_const _).div_const α).congr_deriv (by field_simp)

/-- `dtau`: the clock, from the changes in `sinh φ` and `cosh φ`. -/
theorem hyperbolic_dtau {α : ℝ} (hα : α ≠ 0) (φ₀ s : ℝ) :
    log (1 + ((sinh (φ₀ + α * s) - sinh φ₀) + (cosh (φ₀ + α * s) - cosh φ₀)) / (sinh φ₀ + cosh φ₀)) / α
      = s := by
  have h1 : sinh φ₀ + cosh φ₀ = exp φ₀ := sinh_add_cosh φ₀
  have h2 : (sinh (φ₀ + α * s) - sinh φ₀) + (cosh (φ₀ + α * s) - cosh φ₀) = exp (φ₀ + α * s) - exp φ₀ := by
    rw [← sinh_add_cosh, ← sinh_add_cosh]; ring
  rw [h2, h1, exp_add, show 1 + (exp φ₀ * exp (α * s) - exp φ₀) / exp φ₀ = exp (α * s) by
    field_simp; ring, log_exp]
  field_simp

/-- `hyp`: `cosh φ − cosh φ₀` from `sinh φ − sinh φ₀`, without cancellation. -/
theorem dcosh_from_dsinh (φ φ₀ : ℝ) :
    (sinh φ - sinh φ₀) * (sinh φ + sinh φ₀) / (cosh φ + cosh φ₀) = cosh φ - cosh φ₀ := by
  have := cosh_pos φ; have := cosh_pos φ₀
  rw [div_eq_iff (by positivity)]
  linear_combination -cosh_sq φ + cosh_sq φ₀

/-! ### A burn at constant exhaust speed (`Burn`)

Mass falls linearly in proper time and runs out at `T`; the acceleration is `w/(T − s)`. -/

lemma burn_mass {T s : ℝ} (hT : 0 < T) (hs : s < T) :
    0 < 1 - s / T ∧ HasDerivAt (fun s => 1 - s / T) (-(1 / T)) s :=
  ⟨by rw [sub_pos, div_lt_one hT]; exact hs, by
    simpa using ((hasDerivAt_id' s).div_const T).const_sub 1⟩

/-- `at_s`: `m = 1 − s/T` is the mass left and `φ = φ₀ − k ln m`. The null coordinate `t + x`, whose rate is
`e^φ`, is a power integral of `m`. (`t − x` is the same with `φ₀, k` negated.) -/
theorem burn_deriv {T s k φ₀ : ℝ} (hT : 0 < T) (hs : s < T) (hk : 1 - k ≠ 0) :
    HasDerivAt (fun s => exp φ₀ * T * ((1 - exp ((1 - k) * log (1 - s / T))) / (1 - k)))
      (exp (φ₀ - k * log (1 - s / T))) s := by
  obtain ⟨hm, h1⟩ := burn_mass hT hs
  have h2 := (((h1.log hm.ne').const_mul (1 - k)).exp.const_sub 1).div_const (1 - k)
  refine (h2.const_mul (exp φ₀ * T)).congr_deriv ?_
  rw [show φ₀ - k * log (1 - s / T) = φ₀ + ((1 - k) * log (1 - s / T) - log (1 - s / T)) by ring,
    exp_add, exp_sub, exp_log hm]
  field_simp

/-- The limiting case of `power_integral`, exhaust at the speed of light. -/
theorem burn_deriv_photon {T s φ₀ : ℝ} (hT : 0 < T) (hs : s < T) :
    HasDerivAt (fun s => exp φ₀ * T * -log (1 - s / T)) (exp (φ₀ - log (1 - s / T))) s := by
  obtain ⟨hm, h1⟩ := burn_mass hT hs
  refine ((h1.log hm.ne').neg.const_mul (exp φ₀ * T)).congr_deriv ?_
  rw [exp_sub, exp_log hm]; field_simp

/-- `acceleration`: the rapidity `φ₀ − k ln m` rises at `k/(T − s)`. -/
theorem burn_acceleration {T s k φ₀ : ℝ} (hT : 0 < T) (hs : s < T) :
    HasDerivAt (fun s => φ₀ - k * log (1 - s / T)) (k / (T - s)) s := by
  obtain ⟨hm, h1⟩ := burn_mass hT hs
  refine (((h1.log hm.ne').const_mul k).const_sub φ₀).congr_deriv ?_
  have : T - s ≠ 0 := by linarith
  have h3 : 1 - s / T = (T - s) / T := by field_simp
  rw [h3]; field_simp

/-! ### Rockets (`rocket.rs`) -/

/-- `mass_ratio`: with `m = m₀ e^{−φ/w}` the four-momentum lost per unit rapidity is a positive multiple of
`(cosh φ − w sinh φ, sinh φ − w cosh φ)`, which `exhaust_speed` shows is exhaust thrown backwards at speed `w`
from the ship. So `m₀/m = e^{Δφ/w}` is the rocket equation. -/
theorem rocket_equation {w : ℝ} (hw : w ≠ 0) (m₀ φ : ℝ) :
    let m := fun φ => m₀ * exp (-(φ / w))
    HasDerivAt (fun φ => m φ * cosh φ) (-(m φ / w) * (cosh φ - w * sinh φ)) φ ∧
      HasDerivAt (fun φ => m φ * sinh φ) (-(m φ / w) * (sinh φ - w * cosh φ)) φ := by
  intro m
  have h : HasDerivAt m (-(m φ / w)) φ := by
    have h1 : HasDerivAt (fun φ => -(φ / w)) (-(1 / w)) φ := ((hasDerivAt_id' φ).div_const w).neg
    exact (h1.exp.const_mul m₀).congr_deriv (by simp only [m]; ring)
  exact ⟨(h.mul (hasDerivAt_cosh φ)).congr_deriv (by field_simp; ring),
    (h.mul (hasDerivAt_sinh φ)).congr_deriv (by field_simp; ring)⟩

/-- In the ship's frame the exhaust four-vector is `(1, −w)`. -/
theorem exhaust_speed (w φ : ℝ) :
    let E := cosh φ - w * sinh φ
    let P := sinh φ - w * cosh φ
    cosh φ * E - sinh φ * P = 1 ∧ cosh φ * P - sinh φ * E = -w := by
  have h := cosh_sq φ
  constructor
  · linear_combination h
  · linear_combination -w * h

/-- `rapidity_of_mass_ratio` undoes `mass_ratio`. -/
theorem massRatio_inverse {w : ℝ} (hw : w ≠ 0) (Δ : ℝ) : w * log (exp (Δ / w)) = Δ := by
  rw [log_exp]; field_simp

/-- `sail_rapidity`: a mirror of mass `m` at rest absorbs beam energy `e` and returns `r`. Conservation of
energy and momentum gives `e^φ = 1 + 2 e/m`, whatever the history. -/
theorem sail_rapidity {m e r φ : ℝ} (hm : 0 < m) (hE : m * cosh φ = m + e - r)
    (hP : m * sinh φ = e + r) : φ = log (1 + 2 * (e / m)) := by
  have h : exp φ = 1 + 2 * (e / m) := by
    rw [← cosh_add_sinh]; field_simp; linarith
  rw [← h, log_exp]

/-! ### Rest-to-rest runs (`reach.rs`, `plan.rs`, `trip.rs`) -/

/-- `flip_burn_tau`, `flip_burn_distance`: a run of proper time `τ` boosts for `τ/2`, brakes for `τ/2` and
covers `d`; the second function returns that `d`. -/
theorem flipBurn {a d : ℝ} (ha : 0 < a) (hd : 0 ≤ d) :
    let τ := 2 / a * (2 * arsinh √(1 / 2 * (a * d / 2)))
    2 * ((cosh (0 + a * (τ / 2)) - cosh 0) / a) = d ∧
      2 / a * (2 * sinh (1 / 2 * (1 / 2 * a * τ)) * sinh (1 / 2 * (1 / 2 * a * τ))) = d := by
  intro τ
  have h := (acosh1p_spec (x := a * d / 2) (by positivity)).2
  have e1 : a * (τ / 2) = 2 * arsinh √(1 / 2 * (a * d / 2)) := by simp only [τ]; field_simp
  have e2 : 1 / 2 * a * τ = 2 * arsinh √(1 / 2 * (a * d / 2)) := by simp only [τ]; field_simp
  constructor
  · rw [zero_add, e1, h, cosh_zero]; field_simp; ring
  · rw [coshM1_eq, e2, h]; field_simp; ring

/-- `FlipBurn::new`: the coordinate time is `√(d² + 4d/a)`. -/
theorem flipBurn_time {a φ : ℝ} (ha : 0 < a) (hφ : 0 ≤ φ) :
    let d := 2 * ((cosh φ - 1) / a)
    √(d ^ 2 + 4 * d / a) = 2 * (sinh φ / a) := by
  intro d
  have h := cosh_sq φ
  rw [show d ^ 2 + 4 * d / a = (2 * (sinh φ / a)) ^ 2 by
    simp only [d]; field_simp; linear_combination 2 * h]
  exact sqrt_sq (by have := sinh_nonneg_iff.mpr hφ; positivity)

/-- `line`: the peak rapidity. Boosting from `φ₀` at `a` and braking to `φ₁` at `b` covers exactly `L`. -/
theorem line_peak {a b L φ₀ φ₁ : ℝ} (ha : 0 < a) (hb : 0 < b) (hL : 0 ≤ L) :
    let x := (L + (cosh φ₀ - 1) / a + (cosh φ₁ - 1) / b) / (1 / a + 1 / b)
    let φm := 2 * arsinh √(1 / 2 * x)
    (cosh φm - cosh φ₀) / a + (cosh φm - cosh φ₁) / b = L := by
  intro x φm
  have h0 := one_le_cosh φ₀; have h1 := one_le_cosh φ₁
  have hx : 0 ≤ x := by
    have : 0 ≤ (cosh φ₀ - 1) / a := div_nonneg (by linarith) ha.le
    have : 0 ≤ (cosh φ₁ - 1) / b := div_nonneg (by linarith) hb.le
    positivity
  rw [(acosh1p_spec hx).2]
  simp only [x]; field_simp; ring

/-- `line` with the rapidity capped at `φc`: boost, coast and brake add up to `L`. -/
theorem line_capped (a b L φ₀ φ₁ φc : ℝ) :
    let coast := L - (cosh (φ₀ + (φc - φ₀)) - cosh φ₀) / a - (cosh (φ₁ + (φc - φ₁)) - cosh φ₁) / b
    (cosh φc - cosh φ₀) / a + coast + (cosh φc - cosh φ₁) / b = L := by
  intro coast; simp only [coast, add_sub_cancel]; ring

/-- `reach`'s braking distance from proper velocity `u`: `(cosh φ − 1)/a`. -/
theorem brake_distance {u a : ℝ} (ha : a ≠ 0) :
    u / (√(1 + u ^ 2) + 1) * u / a = (cosh (arsinh u) - 1) / a := by
  rw [cosh_arsinh]
  have h : √(1 + u ^ 2) ^ 2 = 1 + u ^ 2 := sq_sqrt (by positivity)
  have : √(1 + u ^ 2) + 1 ≠ 0 := by positivity
  field_simp
  linear_combination -h

/-- `Leg::new` with a cap: the two burns and the coast cover the leg. -/
theorem leg_capped {L a φc : ℝ} (hφ : 0 < φc) :
    2 * (cosh φc - 1) / a + sinh φc * ((L - 2 * (cosh φc - 1) / a) / sinh φc) = L := by
  have : sinh φc ≠ 0 := (sinh_pos_iff.mpr hφ).ne'
  field_simp; ring

/-- `Trip::new`: over one leg `t − x` grows by `du` and `t + x` by `dv`: half their sum is the time and half
their difference the length. -/
theorem trip_null_steps {a φc tc : ℝ} (ha : a ≠ 0) :
    let du := -2 * (exp (-φc) - 1) / a + exp (-φc) * tc
    let dv := 2 * (exp φc - 1) / a + exp φc * tc
    (du + dv) / 2 = 2 * (sinh φc / a) + cosh φc * tc ∧
      (dv - du) / 2 = 2 * ((cosh φc - 1) / a) + sinh φc * tc := by
  constructor <;> rw [sinh_eq, cosh_eq] <;> field_simp <;> ring

section Legs
variable {a φc ε : ℝ} (ha : a ≠ 0) (hε : ε = 1 ∨ ε = -1)

/-- A leg's null coordinate while boosting; `ε = 1` for `t + x`, `ε = −1` for `t − x`. -/
noncomputable def legBoost (a ε s : ℝ) : ℝ := ε * (exp (ε * (a * s)) - 1) / a
/-- while coasting -/
noncomputable def legCoast (a φc ε ta s : ℝ) : ℝ :=
  ε * (exp (ε * φc) - 1) / a + exp (ε * φc) * (s - ta)
/-- while braking, at rapidity `φ = φc − a (s − ta − tc)` -/
noncomputable def legBrake (a φc ε ta tc s : ℝ) : ℝ :=
  ε * (exp (ε * φc) - 1) / a + exp (ε * φc) * tc -
    ε * (exp (ε * φc) * (exp (ε * ((φc - a * (s - ta - tc)) - φc)) - 1)) / a

include ha hε

/-- `state`: the rate of each null coordinate against proper time is `e^{εφ}` on all three stretches. -/
theorem trip_state_deriv (s ta tc : ℝ) :
    HasDerivAt (legBoost a ε) (exp (ε * (a * s))) s ∧
      HasDerivAt (legCoast a φc ε ta) (exp (ε * φc)) s ∧
      HasDerivAt (legBrake a φc ε ta tc) (exp (ε * (φc - a * (s - ta - tc)))) s := by
  have he : ε * ε = 1 := by rcases hε with h | h <;> rw [h] <;> norm_num
  refine ⟨?_, ?_, ?_⟩
  · have h : HasDerivAt (fun s => ε * (a * s)) (ε * a) s := by
      simpa using ((hasDerivAt_id' s).const_mul a).const_mul ε
    refine (((h.exp.sub_const 1).const_mul ε).div_const a).congr_deriv ?_
    generalize exp (ε * (a * s)) = E
    field_simp; linear_combination E * he
  · exact ((((hasDerivAt_id' s).sub_const ta).const_mul (exp (ε * φc))).const_add
      (ε * (exp (ε * φc) - 1) / a)).congr_deriv (mul_one _)
  · have h : HasDerivAt (fun s => ε * ((φc - a * (s - ta - tc)) - φc)) (ε * -a) s := by
      have := ((((((hasDerivAt_id' s).sub_const ta).sub_const tc).const_mul a).const_sub φc).sub_const
        φc).const_mul ε
      simpa using this
    refine (((((h.exp.sub_const 1).const_mul (exp (ε * φc))).const_mul ε).div_const a).const_sub
      (ε * (exp (ε * φc) - 1) / a + exp (ε * φc) * tc)).congr_deriv ?_
    rw [show ε * (φc - a * (s - ta - tc)) = ε * φc + ε * ((φc - a * (s - ta - tc)) - φc) by ring, exp_add]
    generalize exp (ε * ((φc - a * (s - ta - tc)) - φc)) = E
    field_simp; linear_combination E * he

/-- `tau_of_u`, `tau_of_v`: on each stretch the kit's formula gives back the proper time. -/
theorem trip_inverse (s ta tc : ℝ) :
    ε * log (1 + ε * (a * legBoost a ε s)) / a = s ∧
      ta + (legCoast a φc ε ta s - ε * (exp (ε * φc) - 1) / a) / exp (ε * φc) = s ∧
      ta + tc + (φc - ε * log (exp (ε * φc) - ε * (a * (legBrake a φc ε ta tc s -
        (ε * (exp (ε * φc) - 1) / a + exp (ε * φc) * tc))))) / a = s := by
  have he : ε * ε = 1 := by rcases hε with h | h <;> rw [h] <;> norm_num
  refine ⟨?_, ?_, ?_⟩
  · have : 1 + ε * (a * legBoost a ε s) = exp (ε * (a * s)) := by
      simp only [legBoost]
      generalize exp (ε * (a * s)) = E
      field_simp; linear_combination (E - 1) * he
    rw [this, log_exp]
    field_simp; linear_combination s * he
  · simp only [legCoast]
    have := (exp_pos (ε * φc)).ne'
    field_simp; ring
  · have : exp (ε * φc) - ε * (a * (legBrake a φc ε ta tc s -
        (ε * (exp (ε * φc) - 1) / a + exp (ε * φc) * tc))) = exp (ε * (φc - a * (s - ta - tc))) := by
      rw [show ε * (φc - a * (s - ta - tc)) = ε * φc + ε * ((φc - a * (s - ta - tc)) - φc) by ring, exp_add]
      simp only [legBrake]
      generalize exp (ε * ((φc - a * (s - ta - tc)) - φc)) = E
      generalize exp (ε * φc) = F
      field_simp; linear_combination F * (E - 1) * he
    rw [this, log_exp]
    field_simp
    linear_combination (-(φc - a * (s - ta - tc))) * he

end Legs

end SRKitChecks.Motion
