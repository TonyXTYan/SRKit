/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Motion
import Mathlib.Topology.Order.IntermediateValue

/-!
# SRKit's bodies, thrust in any direction, horizons and circles

`body.rs`, `segment.rs` (`Steered`, `Circular`,
`horizon_margin`), `rindler.rs`, `orbit.rs`.
-/

namespace SRKitChecks.Observers

open Real Boost Motion

variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

lemma inner_self_unit {n : V} (hn : ‖n‖ = 1) : inner ℝ n n = (1 : ℝ) := by
  rw [real_inner_self_eq_norm_sq, hn]; norm_num

/-! ### A rigid body at constant velocity -/

/-- Where `point_at` puts the point with rest-frame offset `r`, `dt` after the origin passed: the offset
contracted along `n`, plus the drift `v dt`, `v = tanh φ n`. -/
noncomputable def bodyPoint (φ : ℝ) (n r : V) (dt : ℝ) : V :=
  r - (inner ℝ r n * (1 - 1 / cosh φ)) • n + (dt * (sinh φ / cosh φ)) • n

/-- **The clock carried by a point of a moving body reads `τ = Δt/γ − v·r`**, and in the body's frame that
event is at `(τ, r)`: the point has not moved. -/
theorem bodyClock {n : V} (hn : ‖n‖ = 1) (φ : ℝ) (r : V) (dt : ℝ) :
    boostEvent (sinh φ • n) (dt, bodyPoint φ n r dt) =
      (dt / cosh φ - inner ℝ ((sinh φ / cosh φ) • n) r, r) := by
  have h1 := inner_self_unit hn
  have hc := cosh_pos φ
  have h2 := cosh_sq φ
  have h3 : cosh φ + 1 ≠ 0 := by positivity
  refine Prod.ext ?_ ?_
  · simp only [boostEvent, bodyPoint, gam_sinh hn, inner_smul_left, inner_add_right, inner_sub_right,
      inner_smul_right, h1, RCLike.conj_to_real, real_inner_comm n r]
    field_simp
    linear_combination dt * h2
  · simp only [boostEvent, bodyPoint, gam_sinh hn, inner_smul_left, inner_add_right, inner_sub_right,
      inner_smul_right, h1, RCLike.conj_to_real, real_inner_comm n r, smul_smul]
    rw [sub_add, sub_add, ← sub_smul, ← sub_smul]
    convert sub_zero r
    convert zero_smul ℝ n
    field_simp
    linear_combination (inner ℝ n r + dt * sinh φ) * h2

/-- The form `γ (Δt − v·(x − x₀))` first used is the same number over the reals; it subtracts two terms of size
`γ Δt` to leave `Δt/γ`, which is why the digits went. -/
theorem bodyClock_old {n : V} (hn : ‖n‖ = 1) (φ : ℝ) (r : V) (dt : ℝ) :
    cosh φ * (dt - inner ℝ ((sinh φ / cosh φ) • n) (bodyPoint φ n r dt)) =
      dt / cosh φ - inner ℝ ((sinh φ / cosh φ) • n) r := by
  have h := congrArg Prod.fst (bodyClock hn φ r dt)
  simp only at h
  rw [← h]
  have hc := cosh_pos φ
  simp only [boostEvent, gam_sinh hn, inner_smul_left, RCLike.conj_to_real]
  field_simp

/-- `1 − v² = 1/γ²`, with `v = tanh φ`. -/
theorem one_sub_speed_sq (φ : ℝ) : 1 - (sinh φ / cosh φ) ^ 2 = 1 / cosh φ ^ 2 := by
  have hc := cosh_pos φ
  field_simp; linear_combination cosh_sq φ

/-! ### Born-rigid acceleration -/

/-- `born_cone`: the point `ρ` from the horizon is at `(ρ sinh q, ρ cosh q)`. Light from it reaches the event
`(T, X)`, a distance `d` off the line, when `z = e^q` solves the kit's quadratic. -/
theorem bornCone_iff (ρ T X d2 q : ℝ) :
    (T - ρ * sinh q) ^ 2 = (X - ρ * cosh q) ^ 2 + d2 ↔
      ρ * (T - X) * exp q ^ 2 + ((X - T) * (X + T) + d2 + ρ * ρ) * exp q - ρ * (T + X) = 0 := by
  have hz := exp_pos q
  have h : ρ * (T - X) * exp q ^ 2 + ((X - T) * (X + T) + d2 + ρ * ρ) * exp q - ρ * (T + X) =
      exp q * ((X - ρ * cosh q) ^ 2 + d2 - (T - ρ * sinh q) ^ 2) := by
    rw [sinh_eq, cosh_eq, exp_neg]; field_simp; ring
  rw [h, mul_eq_zero, or_iff_right hz.ne', sub_eq_zero, eq_comm]

/-- Every point of the body keeps its distance `ρ` from the horizon and its place across `n` in the frame of the
shared rapidity `q`: the motion is rigid. -/
theorem born_rigid {n perp : V} (hn : ‖n‖ = 1) (hp : inner ℝ n perp = 0) (ρ q : ℝ) :
    boostEvent (sinh q • n) (ρ * sinh q, (ρ * cosh q) • n + perp) = (0, ρ • n + perp) := by
  have h1 := inner_self_unit hn
  have h2 := cosh_sq q
  have h3 : cosh q + 1 ≠ 0 := by have := cosh_pos q; positivity
  refine Prod.ext ?_ ?_
  · simp only [boostEvent, gam_sinh hn, inner_smul_left, inner_add_right, inner_smul_right, h1, hp,
      RCLike.conj_to_real]; ring
  · simp only [boostEvent, gam_sinh hn, inner_smul_left, inner_add_right, inner_smul_right, h1, hp,
      RCLike.conj_to_real, smul_smul]
    rw [add_right_comm, ← add_smul]
    congr 2
    field_simp
    linear_combination ρ * h2

/-! ### The horizon of a ship that never stops accelerating -/

/-- `horizon_margin`, `RindlerHorizon::margin`, `can_signal`, `last_signal_time`: light from the event `(T, y)`
reaches the ship at some time exactly when `n·y > T`, wherever the event is off the line of thrust. The
pivot is the origin and `ρ = 1/α`. -/
theorem canSignal_iff {n y : V} (hn : ‖n‖ = 1) {ρ : ℝ} (hρ : 0 < ρ) (T : ℝ) :
    (∃ q : ℝ, ‖(ρ * cosh q) • n - y‖ = ρ * sinh q - T) ↔ 0 < inner ℝ n y - T := by
  have h1 := inner_self_unit hn
  have hexp : ∀ q, ‖(ρ * cosh q) • n - y‖ ^ 2 = (ρ * cosh q) ^ 2 - 2 * (ρ * cosh q) * inner ℝ n y + ‖y‖ ^ 2 := by
    intro q
    rw [@norm_sub_sq_real, inner_smul_left, norm_smul, hn, RCLike.conj_to_real, norm_eq_abs, mul_one, sq_abs]
    ring
  have hle : ∀ q, ρ * cosh q - inner ℝ n y ≤ ‖(ρ * cosh q) • n - y‖ := by
    intro q
    have := real_inner_le_norm n ((ρ * cosh q) • n - y)
    rwa [inner_sub_right, inner_smul_right, h1, hn, one_mul, mul_one] at this
  constructor
  · rintro ⟨q, hq⟩
    have h := hle q
    rw [hq] at h
    have h2 : cosh q - sinh q = exp (-q) := cosh_sub_sinh q
    have h3 : 0 < ρ * exp (-q) := mul_pos hρ (exp_pos _)
    rw [← h2] at h3; linarith
  · intro h
    set X := inner ℝ n y
    let f : ℝ → ℝ := fun q => ρ * sinh q - T - ‖(ρ * cosh q) • n - y‖
    have hf : Continuous f := by
      refine ((continuous_const.mul continuous_sinh).sub continuous_const).sub ?_
      exact (((continuous_const.mul continuous_cosh).smul continuous_const).sub continuous_const).norm
    -- far in the past the light has not arrived
    have hlo : f (-((X - T) / ρ)) ≤ 0 := by
      have h2 := hle (-((X - T) / ρ))
      have h3 := cosh_sub_sinh (-((X - T) / ρ))
      rw [neg_neg] at h3
      have h4 : (X - T) / ρ + 1 ≤ exp ((X - T) / ρ) := add_one_le_exp _
      have h5 : ρ * ((X - T) / ρ + 1) ≤ ρ * exp ((X - T) / ρ) := mul_le_mul_of_nonneg_left h4 hρ.le
      rw [← h3, mul_add, mul_div_cancel₀ _ hρ.ne'] at h5
      simp only [f]; linarith
    -- late enough it has
    set M := |T| / ρ + (‖y‖ ^ 2 + ρ ^ 2 + T ^ 2 + ρ * (|X| + |T|)) / (ρ * (X - T)) with hM
    have hA : 0 ≤ (‖y‖ ^ 2 + ρ ^ 2 + T ^ 2 + ρ * (|X| + |T|)) / (ρ * (X - T)) := by positivity
    have hM0 : 0 ≤ M := by positivity
    have hhi : 0 ≤ f M := by
      have e1 : M + 1 ≤ exp M := add_one_le_exp _
      have hs : M ≤ sinh M := self_le_sinh_iff.mpr hM0
      have hT : 0 ≤ ρ * sinh M - T := by
        have : |T| / ρ ≤ sinh M := le_trans (by simp only [hM]; linarith) hs
        rw [div_le_iff₀ hρ] at this
        have := le_abs_self T; linarith
      have key : ‖(ρ * cosh M) • n - y‖ ^ 2 ≤ (ρ * sinh M - T) ^ 2 := by
        rw [hexp]
        have h2 := cosh_sq M
        have h3 : cosh M = (exp M + exp (-M)) / 2 := cosh_eq M
        have h4 : sinh M = (exp M - exp (-M)) / 2 := sinh_eq M
        have h5 : 0 < exp (-M) := exp_pos _
        have h6 : exp (-M) ≤ 1 := exp_le_one_iff.mpr (by linarith)
        have h7 : ‖y‖ ^ 2 + ρ ^ 2 + T ^ 2 + ρ * (|X| + |T|) ≤ ρ * (X - T) * exp M := by
          have : (‖y‖ ^ 2 + ρ ^ 2 + T ^ 2 + ρ * (|X| + |T|)) / (ρ * (X - T)) ≤ exp M :=
            le_trans (le_add_of_nonneg_left (by positivity : 0 ≤ |T| / ρ)) (le_trans (by linarith) e1)
          rw [div_le_iff₀ (by positivity)] at this
          linarith
        have h8 : -(ρ * (|X| + |T|)) ≤ ρ * (X + T) * exp (-M) := by
          have a1 : -(|X| + |T|) ≤ (X + T) * exp (-M) := by
            have b1 := neg_abs_le X; have b2 := neg_abs_le T
            have b3 := abs_nonneg X; have b4 := abs_nonneg T
            nlinarith
          have := mul_le_mul_of_nonneg_left a1 hρ.le
          linarith
        have h9 : (ρ * sinh M - T) ^ 2 - ((ρ * cosh M) ^ 2 - 2 * (ρ * cosh M) * X + ‖y‖ ^ 2) =
            ρ * (X - T) * exp M + ρ * (X + T) * exp (-M) - ‖y‖ ^ 2 - ρ ^ 2 + T ^ 2 := by
          rw [show (ρ * cosh M) ^ 2 = ρ ^ 2 * cosh M ^ 2 by ring, h2, h3, h4]; ring
        have := sq_nonneg T
        linarith
      have := (sq_le_sq₀ (norm_nonneg _) hT).mp key
      simp only [f]; linarith
    have hord : -((X - T) / ρ) ≤ M := by
      have : 0 ≤ (X - T) / ρ := by positivity
      linarith
    obtain ⟨q, _, hq⟩ := intermediate_value_Icc hord hf.continuousOn ⟨hlo, hhi⟩
    exact ⟨q, by simp only [f] at hq; linarith⟩

/-- `margin_to_be_seen` and the past horizon: some signal of the ship reaches `(T, y)` exactly when
`n·y + T > 0`. -/
theorem canBeSeen_iff {n y : V} (hn : ‖n‖ = 1) {ρ : ℝ} (hρ : 0 < ρ) (T : ℝ) :
    (∃ q : ℝ, ‖(ρ * cosh q) • n - y‖ = T - ρ * sinh q) ↔ 0 < inner ℝ n y + T := by
  rw [← sub_neg_eq_add, ← canSignal_iff hn hρ (-T)]
  constructor <;> rintro ⟨q, hq⟩ <;> exact ⟨-q, by rw [cosh_neg, sinh_neg, hq]; ring⟩

/-! ### Thrust in any direction (`Steered`)

`U₀ = (γ₀, u₀)` is the starting four-velocity and `N = (ν, m)` the thrust direction `n` carried into the world
frame: `ν = u₀·n`, `m = n + u₀ ν/(γ₀ + 1)`. -/

/-- `from_proper_velocity`: `N` is `n` boosted out of the ship's starting frame, so it is a unit vector
orthogonal to `U₀`. -/
theorem steered_axis {n u₀ : V} (hn : ‖n‖ = 1) :
    let N : ℝ × V := (inner ℝ u₀ n, n + (inner ℝ u₀ n / (gam u₀ + 1)) • u₀)
    N = boostEvent (-u₀) (0, n) ∧ mink N N = -1 ∧ mink N (gam u₀, u₀) = 0 := by
  intro N
  have e : N = boostEvent (-u₀) (0, n) := by
    refine Prod.ext ?_ ?_
    · simp [N, boostEvent]
    · simp only [N, boostEvent, gam_neg, inner_neg_left, sub_zero]; module
  have h0 : boostEvent (-u₀) (1, 0) = (gam u₀, u₀) := by
    rw [← boost_self u₀, boost_neg_boost]
  refine ⟨e, ?_, ?_⟩
  · rw [e, boost_mink]; simp only [mink, inner_self_unit hn]; norm_num
  · rw [e, ← h0, boost_mink]; simp [mink]

/-- `at_q`, `at_tau`: along `(U₀ sinh q + N (cosh q − 1))/α`, `q = α s`, the velocity against proper time is
`U = U₀ cosh q + N sinh q`, which has unit length, and its rate is `α` times a unit vector: constant proper
acceleration. -/
theorem steered_motion {α : ℝ} (hα : α ≠ 0) (U₀ N : V) (s : ℝ) :
    HasDerivAt (fun s => (1 / α) • (sinh (α * s) • U₀ + (cosh (α * s) - 1) • N))
        (cosh (α * s) • U₀ + sinh (α * s) • N) s ∧
      HasDerivAt (fun s => cosh (α * s) • U₀ + sinh (α * s) • N)
        (α • (sinh (α * s) • U₀ + cosh (α * s) • N)) s := by
  have h : HasDerivAt (fun s => α * s) α s := by simpa using (hasDerivAt_id' s).const_mul α
  constructor
  · refine (((h.sinh.smul_const U₀).add ((h.cosh.sub_const 1).smul_const N)).const_smul
      (1 / α)).congr_deriv ?_
    rw [smul_add, smul_smul, smul_smul]
    congr 2 <;> field_simp
  · refine ((h.cosh.smul_const U₀).add (h.sinh.smul_const N)).congr_deriv ?_
    module

theorem steered_unit {U₀ N : ℝ × V} (h0 : mink U₀ U₀ = 1) (hN : mink N N = -1) (h : mink N U₀ = 0) (q : ℝ) :
    let U := cosh q • U₀ + sinh q • N
    let A := sinh q • U₀ + cosh q • N
    mink U U = 1 ∧ mink A A = -1 ∧ mink U A = 0 := by
  have h' : mink U₀ N = 0 := by simp only [mink] at h ⊢; rw [real_inner_comm]; linarith
  have key : ∀ a b c d : ℝ, mink (a • U₀ + b • N) (c • U₀ + d • N) = a * c - b * d := by
    intro a b c d
    simp only [mink, Prod.fst_add, Prod.snd_add, Prod.smul_fst, Prod.smul_snd, smul_eq_mul, inner_add_left,
      inner_add_right, inner_smul_left, inner_smul_right, RCLike.conj_to_real] at h0 hN h h' ⊢
    linear_combination a * c * h0 + b * d * hN + b * c * h + a * d * h'
  have hc := cosh_sq q
  refine ⟨?_, ?_, ?_⟩
  · simp only [key]; linear_combination hc
  · simp only [key]; linear_combination -hc
  · simp only [key]; ring

/-- `q_at`: the root `E = e^q` of `p E² − 2 (T + ν) E − m = 0` gives back the coordinate time,
`p = γ₀ + ν`, `m = γ₀ − ν`, `T = α (t − t₀)`. -/
theorem steered_time {p m T : ℝ} (hp : 0 < p) (hm : 0 < m) :
    let ν := (p - m) / 2
    let r := √((T + ν) ^ 2 + p * m)
    let q := log ((r + (T + ν)) / p)
    1 / 2 * (p * (exp q - 1) - m * (exp (-q) - 1)) = T := by
  intro ν r q
  have hr2 : r ^ 2 = (T + ν) ^ 2 + p * m := sq_sqrt (by positivity)
  have hr : |T + ν| < r := by
    apply lt_sqrt_of_sq_lt; rw [sq_abs]; have := mul_pos hp hm; linarith
  have hpos : 0 < r + (T + ν) := by have := neg_abs_le (T + ν); linarith
  have hE : exp q = (r + (T + ν)) / p := exp_log (by positivity)
  have hE' : exp (-q) = (r - (T + ν)) / m := by
    rw [exp_neg, hE, inv_div, div_eq_div_iff hpos.ne' hm.ne']; linear_combination -hr2
  rw [hE, hE']; field_simp; simp only [ν]; ring

lemma tanh_mono : Monotone tanh := by
  intro a b h
  have ha := cosh_pos a; have hb := cosh_pos b
  have hs : 0 ≤ sinh (b - a) := sinh_nonneg_iff.mpr (by linarith)
  rw [sinh_sub] at hs
  rw [tanh_eq_sinh_div_cosh, tanh_eq_sinh_div_cosh, div_le_div_iff₀ ha hb]
  linarith

/-- `vmax`: between two rapidities the speed peaks at an end. -/
theorem speed_peaks_at_end {φa φb φ : ℝ} (h1 : φa ≤ φ) (h2 : φ ≤ φb) :
    |tanh φ| ≤ max |tanh φa| |tanh φb| := by
  have m := tanh_mono
  rcases le_total 0 φ with h | h
  · have : 0 ≤ tanh φ := by simpa using m h
    rw [abs_of_nonneg this]
    exact le_max_of_le_right ((m h2).trans (le_abs_self _))
  · have : tanh φ ≤ 0 := by simpa using m h
    rw [abs_of_nonpos this]
    exact le_max_of_le_left ((neg_le_neg (m h1)).trans (neg_le_abs _))

/-! ### Circles (`orbit.rs`) -/

/-- Constant proper acceleration on a circle: against proper time the angle turns at `Ω = γ ω`, the
velocity is `r Ω`, and the acceleration points to the centre with size `r Ω² = γ² β²/r`. -/
theorem circle_accel {r β g : ℝ} (hr : r ≠ 0) (a₀ s : ℝ) :
    let ang := fun s => a₀ + β / r * (g * s)
    HasDerivAt (fun s => r * cos (ang s)) (-(g * β) * sin (ang s)) s ∧
      HasDerivAt (fun s => -(g * β) * sin (ang s)) (-(g * g * β * β / r) * cos (ang s)) s ∧
      HasDerivAt (fun s => r * sin (ang s)) (g * β * cos (ang s)) s ∧
      HasDerivAt (fun s => g * β * cos (ang s)) (-(g * g * β * β / r) * sin (ang s)) s := by
  intro ang
  have h : HasDerivAt ang (β / r * g) s := by
    have := (((hasDerivAt_id' s).const_mul g).const_mul (β / r)).const_add a₀
    rwa [mul_one] at this
  refine ⟨(h.cos.const_mul r).congr_deriv ?_, (h.sin.const_mul _).congr_deriv ?_,
    (h.sin.const_mul r).congr_deriv ?_, (h.cos.const_mul _).congr_deriv ?_⟩ <;> field_simp

/-- `from_radius_acceleration`: `γβ = √a √r` is the speed whose circle needs the proper acceleration `a`. -/
theorem orbit_from_accel {a r : ℝ} (ha : 0 < a) (hr : 0 < r) :
    let gb := √a * √r
    let g := √(1 + gb ^ 2)
    let β := gb / g
    β < 1 ∧ 1 / √(1 - β * β) = g ∧ g * g * β * β / r = a := by
  intro gb g β
  have hgb : gb ^ 2 = a * r := by
    simp only [gb, mul_pow]; rw [sq_sqrt ha.le, sq_sqrt hr.le]
  have hg2 : g ^ 2 = 1 + gb ^ 2 := sq_sqrt (by positivity)
  have hg : 0 < g := sqrt_pos.mpr (by positivity)
  have hgb0 : 0 < gb := mul_pos (sqrt_pos.mpr ha) (sqrt_pos.mpr hr)
  refine ⟨?_, ?_, ?_⟩
  · rw [div_lt_one hg]; exact lt_of_pow_lt_pow_left₀ 2 hg.le (by linarith)
  · have : 1 - β * β = (1 / g) ^ 2 := by simp only [β]; field_simp; linear_combination hg2
    rw [this, sqrt_sq (by positivity)]; field_simp
  · simp only [β]; field_simp; linear_combination hgb

/-- `thomas_precession_per_lap` is `2π(γ − 1)`. -/
theorem thomas_eq {β g : ℝ} (hg : 0 < g) (h : g ^ 2 * (1 - β ^ 2) = 1) :
    2 * π * β * β * g * g / (g + 1) = 2 * π * (g - 1) := by
  have : g + 1 ≠ 0 := by positivity
  field_simp; linear_combination -h

/-- `doppler_range`: over all directions the factor `γ(1 − β cos θ)` runs between `e^{−φ}` and `e^φ`. -/
theorem doppler_range {φ : ℝ} (hφ : 0 ≤ φ) {c : ℝ} (h1 : -1 ≤ c) (h2 : c ≤ 1) :
    exp (-φ) ≤ cosh φ * (1 - tanh φ * c) ∧ cosh φ * (1 - tanh φ * c) ≤ exp φ := by
  have hs := sinh_nonneg_iff.mpr hφ
  have e : cosh φ * (1 - tanh φ * c) = cosh φ - sinh φ * c := by
    rw [tanh_eq_sinh_div_cosh]; have := (cosh_pos φ).ne'; field_simp
  rw [e, ← cosh_sub_sinh, ← cosh_add_sinh]
  constructor <;> nlinarith

/-- `sagnac`: follow the rim's own simultaneity `dt = β r dθ` once round the spinning loop, `θ − ω t = 2π`. The
clock it comes back to is ahead by `2π r β γ`. -/
theorem sagnac {r β g θ t : ℝ} (hr : r ≠ 0) (hg : 0 < g) (h : g ^ 2 * (1 - β ^ 2) = 1)
    (hsim : t = β * r * θ) (hlap : θ - β / r * t = 2 * π) : t / g = 2 * π * r * β * g := by
  have : θ * (1 - β ^ 2) = 2 * π := by rw [← hlap, hsim]; field_simp
  rw [hsim, div_eq_iff hg.ne']
  linear_combination -(β * r * θ) * h + β * r * g ^ 2 * this

end SRKitChecks.Observers
