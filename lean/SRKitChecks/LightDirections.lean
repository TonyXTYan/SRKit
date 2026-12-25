/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Boost
import Mathlib.Analysis.InnerProductSpace.Calculus
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Arctan

/-!
# What a moving observer sees (`optics.rs`, `kinematics.rs`, `frames.rs`, `shoot.rs`, `body.rs`)

Light arriving from the direction `n` is the null vector `(1, −n)`. Every aberration and Doppler formula in the
kit is that vector after a boost, written so that nothing cancels.
-/

namespace SRKitChecks.LightDirections

open Real Boost

variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

/-! ### Null vectors -/

/-- `light_direction`: light stays light. After a boost the spatial part is as long as the time part. -/
theorem null_boost_norm (w : V) (p : ℝ × V) (h : ‖p.2‖ = p.1) :
    ‖(boostEvent w p).2‖ = (boostEvent w p).1 := by
  have hm := boost_mink w p p
  simp only [mink, real_inner_self_eq_norm_sq, h] at hm
  have h0 := (norm_nonneg _).trans ((canReach_boost w p).mpr h.le)
  exact (sq_eq_sq₀ (norm_nonneg _) h0).mp (by linarith)

/-- `doppler_factor`: received over emitted frequency is the ratio of the photon's energies in the two rest
frames. Velocities `b = u/γ(u)`. -/
theorem dopplerFactor_eq (ue ur n : V) :
    (gam ur * (1 - inner ℝ ((1 / gam ur) • ur) n)) / (gam ue * (1 - inner ℝ ((1 / gam ue) • ue) n)) =
      (boostEvent ur (1, n)).1 / (boostEvent ue (1, n)).1 := by
  have h1 := gam_pos ur; have h2 := gam_pos ue
  simp only [boostEvent, inner_smul_left, RCLike.conj_to_real]
  congr 1 <;> field_simp

/-- `playback`: the same number, written with coordinate velocities and the direction to the source. -/
theorem playback_eq {v vs n : V} {g gs : ℝ} (hg : 0 < g) (hgs : 0 < gs)
    (hv : 1 - ‖v‖ ^ 2 = 1 / g ^ 2) (hvs : 1 - ‖vs‖ ^ 2 = 1 / gs ^ 2) :
    √((1 - ‖vs‖ ^ 2) / (1 - ‖v‖ ^ 2)) * (1 + inner ℝ n v) / (1 + inner ℝ n vs) =
      g * (1 - inner ℝ v (-n)) / (gs * (1 - inner ℝ vs (-n))) := by
  rw [hv, hvs, show 1 / gs ^ 2 / (1 / g ^ 2) = (g / gs) ^ 2 by field_simp, sqrt_sq (by positivity)]
  simp only [inner_neg_right, real_inner_comm v n, real_inner_comm vs n, sub_neg_eq_add]
  field_simp

/-- Why `playback` is a clock rate: along the light cone `‖x_o(t) − x_s(e(t))‖ = t − e(t)`, emission time
runs at `(1 + n·v)/(1 + n·v_s)`, `n` the unit vector from observer to source. -/
theorem emission_rate {xo xs : ℝ → V} {e : ℝ → ℝ} {t e' : ℝ} {v vs : V}
    (ho : HasDerivAt xo v t) (hs : HasDerivAt xs vs (e t)) (he : HasDerivAt e e' t)
    (hcone : ∀ s, ‖xo s - xs (e s)‖ = s - e s) (hpos : 0 < t - e t) :
    let n := (1 / (t - e t)) • (xs (e t) - xo t)
    e' * (1 + inner ℝ n vs) = 1 + inner ℝ n v := by
  intro n
  have h1 : HasDerivAt (fun s => xo s - xs (e s)) (v - e' • vs) t := ho.sub (hs.scomp t he)
  have h2 := h1.norm_sq
  have h3 : HasDerivAt (fun s => (s - e s) ^ 2) (2 * (t - e t) * (1 - e')) t := by
    have h : HasDerivAt (fun s => s - e s) (1 - e') t := (hasDerivAt_id' t).sub he
    simpa using h.fun_pow 2
  have h4 : (fun s => ‖xo s - xs (e s)‖ ^ 2) = fun s => (s - e s) ^ 2 := by
    funext s; rw [hcone]
  rw [h4] at h2
  have h5 := h2.unique h3
  simp only [n, inner_smul_left, inner_sub_left, inner_sub_right, inner_smul_right, RCLike.conj_to_real]
    at h5 ⊢
  field_simp
  linarith

/-! ### Aberration without cancellation -/

section Aberrate
variable {f n : V} (hf : ‖f‖ = 1) (hn : ‖n‖ = 1) (φ : ℝ)

/-- `Aberration::unit`, `aberrate`: the Doppler factor. -/
noncomputable def seenDoppler (φ : ℝ) (f n : V) : ℝ :=
  exp φ * (‖n + f‖ ^ 2 / 4) + exp (-φ) * (‖n - f‖ ^ 2 / 4)

/-- The seen direction, before it is divided by the Doppler factor. -/
noncomputable def seenVec (φ : ℝ) (f n : V) : V :=
  (exp φ * (‖n + f‖ ^ 2 / 4) - exp (-φ) * (‖n - f‖ ^ 2 / 4)) • f + (n - inner ℝ f n • f)

include hf hn

lemma norm_add_quarter : ‖n + f‖ ^ 2 / 4 = (1 + inner ℝ f n) / 2 := by
  rw [@norm_add_sq_real, hf, hn, real_inner_comm]; ring

lemma norm_sub_quarter : ‖n - f‖ ^ 2 / 4 = (1 - inner ℝ f n) / 2 := by
  rw [@norm_sub_sq_real, hf, hn, real_inner_comm]; ring

/-- **`aberrate` is the boost**: light from the direction `n` arrives, for an observer of rapidity `φ` along
`f`, with energy `D` from the direction `n'`. -/
theorem aberrate_eq :
    boostRapidity φ f (1, -n) = (seenDoppler φ f n, -seenVec φ f n) := by
  refine Prod.ext ?_ ?_
  · simp only [boostRapidity, seenDoppler, inner_neg_right, norm_add_quarter hf hn, norm_sub_quarter hf hn]
    ring
  · simp only [boostRapidity, seenVec, inner_neg_right, norm_add_quarter hf hn, norm_sub_quarter hf hn]
    module

lemma seenDoppler_pos : 0 < seenDoppler φ f n := by
  have h := abs_real_inner_le_norm f n
  rw [hf, hn, one_mul, abs_le] at h
  rw [seenDoppler, norm_add_quarter hf hn, norm_sub_quarter hf hn]
  have h1 := exp_pos φ; have h2 := exp_pos (-φ)
  rcases h.2.lt_or_eq with h' | h'
  · have : 0 < exp (-φ) * ((1 - inner ℝ f n) / 2) := mul_pos h2 (by linarith)
    have : 0 ≤ exp φ * ((1 + inner ℝ f n) / 2) := mul_nonneg h1.le (by linarith)
    linarith
  · rw [h']; norm_num; exact h1

/-- The seen direction is a unit vector. -/
theorem seenDir_norm : ‖(1 / seenDoppler φ f n) • seenVec φ f n‖ = 1 := by
  have h := null_boost_norm (sinh φ • f) (1, -n) (by simpa using hn)
  rw [← boostRapidity_eq hf, aberrate_eq hf hn] at h
  have hD := seenDoppler_pos hf hn φ
  simp only [norm_neg] at h
  rw [norm_smul, h, norm_of_nonneg (by positivity)]
  field_simp

/-- `unapply`, `deaberrate`: the opposite rapidity takes the seen direction back, and the two Doppler factors
are reciprocal. -/
theorem deaberrate_eq :
    let n' := (1 / seenDoppler φ f n) • seenVec φ f n
    seenDoppler (-φ) f n' = 1 / seenDoppler φ f n ∧
      (1 / seenDoppler (-φ) f n') • seenVec (-φ) f n' = n := by
  intro n'
  have hD := seenDoppler_pos hf hn φ
  have hn' : ‖n'‖ = 1 := seenDir_norm hf hn φ
  have e1 : boostRapidity (-φ) f (seenDoppler φ f n • ((1 : ℝ), -n')) = (1, -n) := by
    have : seenDoppler φ f n • ((1 : ℝ), -n') = (seenDoppler φ f n, -seenVec φ f n) := by
      refine Prod.ext (by simp) ?_
      simp only [n', Prod.smul_snd, smul_neg, smul_smul]
      rw [mul_one_div_cancel hD.ne', one_smul]
    rw [this, ← aberrate_eq hf hn, boostRapidity_eq hf, boostRapidity_eq hf, sinh_neg, neg_smul,
      boost_neg_boost]
  rw [boostRapidity_eq hf, boost_smul, ← boostRapidity_eq hf, aberrate_eq hf hn'] at e1
  have h1 : seenDoppler φ f n * seenDoppler (-φ) f n' = 1 := congrArg Prod.fst e1
  have h2 : seenDoppler φ f n • -seenVec (-φ) f n' = -n := congrArg Prod.snd e1
  have h3 : seenDoppler (-φ) f n' = 1 / seenDoppler φ f n := by field_simp; linarith
  refine ⟨h3, ?_⟩
  rw [h3, one_div_one_div]
  rw [smul_neg] at h2
  exact neg_injective h2

/-- `emission_distance`: light seen from `n` that left at `(−R, R n)` in the rest frame left at time `−R D`,
hence at distance `R D`, in the observer's frame. -/
theorem emissionDistance_eq (R : ℝ) :
    boostRapidity φ f (-R, R • n) = (-(R * seenDoppler φ f n), R • seenVec φ f n) := by
  have : ((-R, R • n) : ℝ × V) = (-R) • ((1 : ℝ), -n) :=
    Prod.ext (by simp) (by simp)
  rw [this, boostRapidity_eq hf, boost_smul, ← boostRapidity_eq hf, aberrate_eq hf hn]
  refine Prod.ext ?_ ?_
  · simp
  · simp

/-- `doppler_denominator`: `e^{−φ} cos²(α/2) + e^φ sin²(α/2)` is `γ(1 − β·k)`, the energy, in the body's
frame, of light travelling along `k`. -/
theorem dopplerDenominator_eq :
    exp (-φ) * (‖n + f‖ ^ 2 * (1 / 4)) + exp φ * (‖n - f‖ ^ 2 * (1 / 4)) =
      (boostRapidity φ f (1, n)).1 := by
  rw [mul_one_div, mul_one_div, norm_add_quarter hf hn, norm_sub_quarter hf hn]
  simp only [boostRapidity]; ring

end Aberrate

/-- `observe`, `aberrate_angle`: `tan(θ'/2) = e^{−φ} tan(θ/2)` gives the same direction, with
`D = e^φ cos²(θ/2) + e^{−φ} sin²(θ/2)`. -/
theorem aberrateAngle_eq (φ : ℝ) {θ : ℝ} (h : cos (θ / 2) ≠ 0) :
    let D := exp φ * cos (θ / 2) ^ 2 + exp (-φ) * sin (θ / 2) ^ 2
    let θ' := 2 * arctan (exp (-φ) * tan (θ / 2))
    cos θ' = (exp φ * cos (θ / 2) ^ 2 - exp (-φ) * sin (θ / 2) ^ 2) / D ∧ sin θ' = sin θ / D := by
  intro D θ'
  have hc2 : 0 < cos (θ / 2) ^ 2 := by positivity
  have hD : 0 < D := by have := exp_pos φ; have := exp_pos (-φ); positivity
  have he : exp φ * exp (-φ) = 1 := by rw [← exp_add]; simp
  set T := exp (-φ) * tan (θ / 2) with hT
  have hT2 : cos (arctan T) ^ 2 = 1 / (1 + T ^ 2) := cos_sq_arctan T
  have hs : sin (arctan T) = T * cos (arctan T) := by
    rw [← tan_mul_cos (cos_arctan_pos T).ne', tan_arctan]
  have hT' : T * cos (θ / 2) = exp (-φ) * sin (θ / 2) := by
    rw [hT, mul_assoc, tan_mul_cos h]
  have h1T : (1 + T ^ 2) * (exp φ * cos (θ / 2) ^ 2) = D := by
    simp only [D]
    linear_combination (exp φ * (T * cos (θ / 2) + exp (-φ) * sin (θ / 2))) * hT' +
      exp (-φ) * sin (θ / 2) ^ 2 * he
  have h1 : (0 : ℝ) < 1 + T ^ 2 := by positivity
  constructor
  · rw [cos_two_mul, hT2]
    rw [eq_div_iff hD.ne', ← h1T]
    field_simp
    linear_combination (-(T * cos (θ / 2)) - exp (-φ) * sin (θ / 2)) * exp φ * hT' -
      exp (-φ) * sin (θ / 2) ^ 2 * he
  · rw [show sin θ = 2 * sin (θ / 2) * cos (θ / 2) by rw [← sin_two_mul]; ring_nf]
    rw [sin_two_mul, hs, show 2 * (T * cos (arctan T)) * cos (arctan T) = 2 * T * cos (arctan T) ^ 2 by ring,
      hT2, eq_div_iff hD.ne', ← h1T]
    field_simp
    linear_combination exp φ * hT' + sin (θ / 2) * he

/-! ### Radar -/

/-- `radar` for a straight worldline `τ ↦ τ (γ, γ v)`: the ping leaves at `t' − |x'|` and its echo returns at
`t' + |x'|`, in the observer's own coordinates of the event. So radar time is `t'` and radar distance `|x'|`. -/
theorem radar_inertial (w : V) (p : ℝ × V) (τ : ℝ) :
    (‖p.2 - τ • w‖ = p.1 - τ * gam w ↔ τ = (boostEvent w p).1 - ‖(boostEvent w p).2‖) ∧
      (‖τ • w - p.2‖ = τ * gam w - p.1 ↔ τ = (boostEvent w p).1 + ‖(boostEvent w p).2‖) := by
  have hb : boostEvent w (τ • (gam w, w)) = (τ, 0) := by rw [boost_smul, boost_self]; simp
  have e1 : boostEvent w (p + (-1 : ℝ) • (τ • (gam w, w))) =
      ((boostEvent w p).1 - τ, (boostEvent w p).2) := by
    rw [boost_add, boost_smul, hb]; refine Prod.ext ?_ ?_ <;> simp [sub_eq_add_neg]
  have e2 : p + (-1 : ℝ) • (τ • (gam w, w)) = (p.1 - τ * gam w, p.2 - τ • w) := by
    refine Prod.ext ?_ ?_ <;> simp [sub_eq_add_neg]
  have key : ∀ q : ℝ × V, ‖q.2‖ = q.1 ↔ ‖(boostEvent w q).2‖ = (boostEvent w q).1 := fun q =>
    ⟨null_boost_norm w q, fun h => by simpa [boost_neg_boost] using null_boost_norm (-w) _ h⟩
  constructor
  · have h := key (p.1 - τ * gam w, p.2 - τ • w)
    rw [← e2, e1, e2] at h
    simp only at h
    rw [h]; constructor <;> intro h' <;> linarith
  · have h := key ((-1 : ℝ) • (p.1 - τ * gam w, p.2 - τ • w))
    rw [boost_smul, ← e2, e1, e2] at h
    simp only [Prod.smul_fst, Prod.smul_snd, norm_smul, smul_eq_mul, norm_neg, norm_one, one_mul,
      neg_mul, neg_sub] at h
    rw [norm_sub_rev, h]; constructor <;> intro h' <;> linarith

/-- `light_cone_coordinates`: for an event on the past light cone, minus its time in the rest frame is its
distance there. -/
theorem lightAge_eq_distance (w : V) (p : ℝ × V) (h : ‖p.2‖ = -p.1) :
    -(boostEvent w p).1 = ‖(boostEvent w p).2‖ := by
  have := null_boost_norm w ((-1 : ℝ) • p) (by simp [norm_smul, h])
  rw [boost_smul] at this
  simpa [norm_smul] using this.symm

/-! ### Shots and beams (`shoot.rs`) -/

/-- `projectile`: `w/√(1 − w²)` is the proper velocity of the speed `w`, `|u|/γ(u) = w`. -/
theorem projectile_speed {n : V} (hn : ‖n‖ = 1) {s : ℝ} (h0 : 0 ≤ s) (h1 : s < 1) :
    ‖(s / √(1 - s * s)) • n‖ / gam ((s / √(1 - s * s)) • n) = s := by
  have hp : 0 < 1 - s * s := by nlinarith
  have hs := sq_sqrt hp.le
  have hs0 := sqrt_pos.mpr hp
  have : gam ((s / √(1 - s * s)) • n) = 1 / √(1 - s * s) := by
    rw [gam, sqrt_eq_iff_mul_self_eq_of_pos (by positivity), inner_smul_left, inner_smul_right,
      real_inner_self_eq_norm_sq, RCLike.conj_to_real, hn]
    generalize √(1 - s * s) = r at *
    field_simp
    linear_combination -hs
  rw [this, norm_smul, hn, norm_of_nonneg (by positivity)]
  generalize √(1 - s * s) = r at *
  field_simp

/-- `sphere_entry` works in the target's rest frame: there the shot is again a straight line, traversed
forwards in time. `first_contact` then gives the entry. -/
theorem boost_line (w v : V) (p : ℝ × V) (l : ℝ) (hv : ‖v‖ ≤ 1) :
    boostEvent w (p + l • (1, v)) = boostEvent w p + l • boostEvent w (1, v) ∧
      0 < (boostEvent w (1, v)).1 := by
  refine ⟨by rw [boost_add, boost_smul], ?_⟩
  have h1 := real_inner_le_norm w v
  have h2 := norm_lt_gam w
  have h3 : ‖w‖ * ‖v‖ ≤ ‖w‖ := mul_le_of_le_one_right (norm_nonneg _) hv
  simp only [boostEvent]; linarith

/-- `scatter_front`: the point at distance `s` along the beam that is seen lit at the moment `l` after the
flash, and there is only one. -/
theorem scatterFront_iff {n d : V} (hn : ‖n‖ = 1) {l s : ℝ} (hl : ‖d‖ ≤ l) (hden : 0 < l - inner ℝ n d) :
    s + ‖d - s • n‖ = l ↔ s = (l - ‖d‖) * (l + ‖d‖) / (2 * (l - inner ℝ n d)) := by
  have hsq : ‖d - s • n‖ ^ 2 = ‖d‖ ^ 2 - 2 * s * inner ℝ n d + s ^ 2 := by
    rw [@norm_sub_sq_real, inner_smul_right, norm_smul, hn, real_inner_comm, mul_one, norm_eq_abs, sq_abs]
    ring
  rw [eq_div_iff (by positivity)]
  constructor
  · intro h
    have h1 : ‖d - s • n‖ = l - s := by linarith
    rw [h1] at hsq
    linear_combination -hsq
  · intro h
    have hnd := real_inner_le_norm n d
    rw [hn, one_mul] at hnd
    have hd := norm_nonneg d
    have hsl : 0 ≤ l - s := by
      by_contra hc
      push Not at hc
      have : l * (2 * (l - inner ℝ n d)) < s * (2 * (l - inner ℝ n d)) :=
        mul_lt_mul_of_pos_right (by linarith) (by positivity)
      nlinarith [sq_nonneg (l - ‖d‖), mul_le_mul_of_nonneg_left hnd (hd.trans hl)]
    have : ‖d - s • n‖ = l - s :=
      (sq_eq_sq₀ (norm_nonneg _) hsl).mp (by rw [hsq]; linear_combination h)
    linarith

/-- `front_speed`: the moment `s + |r|` at which the point `s` is seen grows at `1 − cos θ`, so the lit front
is seen to move at `1/(1 − cos θ)`. -/
theorem frontSpeed (n d : V) (s : ℝ) (hr : d - s • n ≠ 0) :
    HasDerivAt (fun s : ℝ => s + ‖d - s • n‖) (1 - inner ℝ n (d - s • n) / ‖d - s • n‖) s := by
  have h1 : HasDerivAt (fun s : ℝ => d - s • n) (-n) s := by
    simpa using ((hasDerivAt_id s).smul_const n).const_sub d
  have h2 := h1.norm_sq.sqrt (by positivity)
  simp only [sqrt_sq (norm_nonneg _)] at h2
  refine ((hasDerivAt_id' s).add h2).congr_deriv ?_
  have : ‖d - s • n‖ ≠ 0 := norm_ne_zero_iff.mpr hr
  rw [inner_neg_right, real_inner_comm]
  field_simp; ring

end SRKitChecks.LightDirections
