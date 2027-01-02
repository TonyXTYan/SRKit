/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.InnerProductSpace.Basic
import Mathlib.Analysis.SpecialFunctions.Trigonometric.DerivHyp

/-!
# SRKit's boosts, collisions and light directions (`kinematics.rs`, `collide.rs`, `frames.rs`, `shoot.rs`)

The kit boosts along any direction with one formula, written in the proper velocity `w = γ v`:

    t' = g t − w·x,   x' = x + (w·x/(g + 1) − t) w,   g = √(1 + |w|²).

Everything else here is read off from it. The theorems hold in any real inner product space, so in three
dimensions in particular.
-/

namespace SRKitChecks.Boost

open Real

variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

/-- `gamma_of`: the Lorentz factor of a proper velocity. -/
noncomputable def gam (w : V) : ℝ := √(1 + inner ℝ w w)

/-- The Minkowski product, signature `(+ − − −)`: `FourVector::dot`. -/
noncomputable def mink (p q : ℝ × V) : ℝ := p.1 * q.1 - inner ℝ p.2 q.2

/-- `boost_event`: coordinates in the frame moving with proper velocity `w`. -/
noncomputable def boostEvent (w : V) (p : ℝ × V) : ℝ × V :=
  (gam w * p.1 - inner ℝ w p.2, p.2 + (inner ℝ w p.2 / (gam w + 1) - p.1) • w)

lemma gam_sq (w : V) : gam w ^ 2 = 1 + inner ℝ w w :=
  sq_sqrt (by have := real_inner_self_nonneg (x := w); linarith)

lemma gam_pos (w : V) : 0 < gam w :=
  sqrt_pos.mpr (by have := real_inner_self_nonneg (x := w); linarith)

lemma one_le_gam (w : V) : 1 ≤ gam w :=
  one_le_sqrt.mpr (by have := real_inner_self_nonneg (x := w); linarith)

@[simp] lemma gam_neg (w : V) : gam (-w) = gam w := by simp [gam]

@[simp] lemma gam_zero : gam (0 : V) = 1 := by simp [gam]

lemma norm_lt_gam (w : V) : ‖w‖ < gam w := by
  apply lt_sqrt_of_sq_lt
  rw [real_inner_self_eq_norm_sq]; linarith

/-- The boost keeps the Minkowski product, so the interval between two events is the same in both frames. -/
theorem boost_mink (w : V) (p q : ℝ × V) : mink (boostEvent w p) (boostEvent w q) = mink p q := by
  have hg := gam_sq w
  have h1 : gam w + 1 ≠ 0 := by have := gam_pos w; positivity
  have hW : inner ℝ w w = (gam w - 1) * (gam w + 1) := by linear_combination -hg
  simp only [mink, boostEvent, inner_add_left, inner_add_right, inner_smul_left, inner_smul_right,
    RCLike.conj_to_real, real_inner_comm w p.2]
  rw [hW]
  field_simp
  ring

/-- `boost(−w)` undoes `boost(w)`. -/
theorem boost_neg_boost (w : V) (p : ℝ × V) : boostEvent (-w) (boostEvent w p) = p := by
  have hg := gam_sq w
  have h1 : gam w + 1 ≠ 0 := by have := gam_pos w; positivity
  have hW : inner ℝ w w = (gam w - 1) * (gam w + 1) := by linear_combination -hg
  refine Prod.ext ?_ ?_
  · simp only [boostEvent, inner_add_right, inner_smul_right, inner_neg_left, gam_neg]
    rw [hW]; field_simp; ring
  · simp only [boostEvent, inner_add_right, inner_smul_right, inner_neg_left, gam_neg]
    rw [hW, smul_neg, add_assoc, ← sub_eq_add_neg, ← sub_smul]
    convert add_zero p.2
    convert zero_smul ℝ w
    field_simp; ring

theorem boost_boost_neg (w : V) (p : ℝ × V) : boostEvent w (boostEvent (-w) p) = p := by
  simpa using boost_neg_boost (-w) p

/-- In its own frame a body is at rest: the boost takes `(γ, γ v)` to `(1, 0)`. -/
theorem boost_self (w : V) : boostEvent w (gam w, w) = (1, 0) := by
  have hg := gam_sq w
  have h1 : gam w + 1 ≠ 0 := by have := gam_pos w; positivity
  have hW : inner ℝ w w = (gam w - 1) * (gam w + 1) := by linear_combination -hg
  refine Prod.ext ?_ ?_
  · simp only [boostEvent]; linear_combination hg
  · simp only [boostEvent]
    rw [hW, mul_div_assoc, div_self h1]
    module

/-- `FourVector::velocity`: `(γ, γ v)` has unit length. -/
theorem velocity_mink (w : V) : mink (gam w, w) (gam w, w) = 1 := by
  simp only [mink]; linear_combination gam_sq w

/-- The boost is linear, so it acts on displacements and on sums of four-momenta. -/
theorem boost_add (w : V) (p q : ℝ × V) : boostEvent w (p + q) = boostEvent w p + boostEvent w q := by
  refine Prod.ext ?_ ?_
  · simp only [boostEvent, Prod.fst_add, Prod.snd_add, inner_add_right]; ring
  · simp only [boostEvent, Prod.fst_add, Prod.snd_add, inner_add_right]; module

theorem boost_smul (w : V) (a : ℝ) (p : ℝ × V) : boostEvent w (a • p) = a • boostEvent w p := by
  refine Prod.ext ?_ ?_
  · simp only [boostEvent, Prod.smul_fst, Prod.smul_snd, inner_smul_right, smul_eq_mul]; ring
  · simp only [boostEvent, Prod.smul_fst, Prod.smul_snd, inner_smul_right, smul_eq_mul]; module

/-- `can_reach` means the same in every frame: what light can reach, it can reach. -/
theorem canReach_boost (w : V) (p : ℝ × V) :
    ‖(boostEvent w p).2‖ ≤ (boostEvent w p).1 ↔ ‖p.2‖ ≤ p.1 := by
  have key : ∀ (w : V) (p : ℝ × V), ‖p.2‖ ≤ p.1 → ‖(boostEvent w p).2‖ ≤ (boostEvent w p).1 := by
    intro w p h
    have hm := boost_mink w p p
    simp only [mink, real_inner_self_eq_norm_sq] at hm
    have h0 : 0 ≤ (boostEvent w p).1 := by
      have h1 := real_inner_le_norm w p.2
      have h2 := norm_lt_gam w
      have h3 : ‖w‖ * ‖p.2‖ ≤ gam w * p.1 :=
        mul_le_mul h2.le h (norm_nonneg _) (gam_pos w).le
      simp only [boostEvent]; linarith
    refine le_of_sq_le_sq ?_ h0
    have := norm_nonneg p.2
    nlinarith
  exact ⟨fun h => by simpa [boost_neg_boost] using key (-w) _ h, key w p⟩

/-! ### The two other ways the kit writes the same boost -/

/-- `FourVector::boost`, in the velocity `b` with `g = γ(b)`. -/
noncomputable def boostVel (b : V) (g : ℝ) (p : ℝ × V) : ℝ × V :=
  (g * (p.1 - inner ℝ b p.2), p.2 + (g / (1 + 1 / g) * inner ℝ b p.2 - g * p.1) • b)

/-- `gamma_of_speed`: `1/√((1 − b)(1 + b))` is `√(1 + |γ b|²)`. -/
theorem gammaOfSpeed_eq {b : V} (hb : ‖b‖ < 1) :
    gam ((1 / √((1 - ‖b‖) * (1 + ‖b‖))) • b) = 1 / √((1 - ‖b‖) * (1 + ‖b‖)) := by
  have h : 0 < (1 - ‖b‖) * (1 + ‖b‖) := by have := norm_nonneg b; nlinarith
  have hs := sq_sqrt h.le
  have hs0 := sqrt_pos.mpr h
  rw [gam, sqrt_eq_iff_mul_self_eq_of_pos (by positivity), inner_smul_left, inner_smul_right,
    real_inner_self_eq_norm_sq, RCLike.conj_to_real]
  field_simp
  linear_combination -hs

theorem boostVel_eq {b : V} {g : ℝ} (hg : 0 < g) (h : gam (g • b) = g) (p : ℝ × V) :
    boostVel b g p = boostEvent (g • b) p := by
  refine Prod.ext ?_ ?_
  · simp only [boostVel, boostEvent, h, inner_smul_left, RCLike.conj_to_real]; ring
  · simp only [boostVel, boostEvent, h, inner_smul_left, RCLike.conj_to_real, smul_smul]
    congr 2
    field_simp

/-- `boost_rapidity` along the unit vector `n`: each null component is scaled by `e^{∓φ}`. -/
noncomputable def boostRapidity (φ : ℝ) (n : V) (p : ℝ × V) : ℝ × V :=
  let par := inner ℝ n p.2
  let minus := (p.1 / 2 - par / 2) * exp φ
  let plus := (p.1 / 2 + par / 2) * exp (-φ)
  (minus + plus, (p.2 - par • n) + (plus - minus) • n)

lemma gam_sinh {n : V} (hn : ‖n‖ = 1) (φ : ℝ) : gam (sinh φ • n) = cosh φ := by
  rw [gam, inner_smul_left, inner_smul_right, real_inner_self_eq_norm_sq, hn, RCLike.conj_to_real]
  rw [show 1 + sinh φ * (sinh φ * 1 ^ 2) = cosh φ ^ 2 by rw [cosh_sq]; ring]
  exact sqrt_sq (cosh_pos φ).le

theorem boostRapidity_eq {n : V} (hn : ‖n‖ = 1) (φ : ℝ) (p : ℝ × V) :
    boostRapidity φ n p = boostEvent (sinh φ • n) p := by
  have hc : cosh φ + 1 ≠ 0 := by have := cosh_pos φ; positivity
  have h2 := cosh_sq φ
  refine Prod.ext ?_ ?_
  · simp only [boostRapidity, boostEvent, gam_sinh hn, inner_smul_left, RCLike.conj_to_real]
    rw [cosh_eq, sinh_eq]; ring
  · simp only [boostRapidity, boostEvent, gam_sinh hn, inner_smul_left, RCLike.conj_to_real, smul_smul]
    rw [sub_add_eq_add_sub, add_sub_assoc, ← sub_smul]
    congr 2
    have e1 : exp φ = cosh φ + sinh φ := (cosh_add_sinh φ).symm
    have e2 : exp (-φ) = cosh φ - sinh φ := (cosh_sub_sinh φ).symm
    rw [e1, e2]
    field_simp
    linear_combination 2 * inner ℝ n p.2 * h2

/-- `null_coordinates`: a boost by `φ` along the axis scales `u = t − x` by `e^φ` and `v = t + x` by `e^{−φ}`,
and `u v` is the interval. -/
theorem null_boost (φ : ℝ) (n : V) (hn : ‖n‖ = 1) (p : ℝ × V) :
    let q := boostRapidity φ n p
    q.1 - inner ℝ n q.2 = exp φ * (p.1 - inner ℝ n p.2) ∧
      q.1 + inner ℝ n q.2 = exp (-φ) * (p.1 + inner ℝ n p.2) := by
  have h1 : inner ℝ n n = (1 : ℝ) := by rw [real_inner_self_eq_norm_sq, hn]; norm_num
  simp only [boostRapidity, inner_add_right, inner_sub_right, inner_smul_right, h1]
  constructor <;> ring

theorem from_null_null (t x : ℝ) :
    ((t - x) + (t + x)) / 2 = t ∧ ((t + x) - (t - x)) / 2 = x ∧ (t - x) * (t + x) = t ^ 2 - x ^ 2 := by
  refine ⟨by ring, by ring, by ring⟩

/-! ### Velocities seen from a moving frame -/

/-- `to_frame` -/
noncomputable def toFrame (w u : V) : V := (boostEvent w (gam u, u)).2
/-- `from_frame`: velocity composition, and `projectile` -/
noncomputable def fromFrame (w u : V) : V := (boostEvent (-w) (gam u, u)).2

lemma gam_eq_of_mink {p : ℝ × V} (h : mink p p = 1) (h0 : 0 ≤ p.1) : gam p.2 = p.1 := by
  rw [gam, show 1 + inner ℝ p.2 p.2 = p.1 ^ 2 by simp only [mink] at h; linear_combination h.symm]
  exact sqrt_sq h0

lemma boost_velocity_fst_nonneg (w u : V) : 0 ≤ (boostEvent w (gam u, u)).1 :=
  (norm_nonneg _).trans ((canReach_boost w (gam u, u)).mpr (norm_lt_gam u).le)

/-- What a boost does to a four-velocity is again a four-velocity, so nothing passes `c`. -/
theorem boost_velocity (w u : V) : boostEvent w (gam u, u) = (gam (toFrame w u), toFrame w u) :=
  Prod.ext (gam_eq_of_mink (by rw [boost_mink, velocity_mink]) (boost_velocity_fst_nonneg w u)).symm rfl

theorem fromFrame_toFrame (w u : V) : fromFrame w (toFrame w u) = u := by
  rw [fromFrame, ← boost_velocity, boost_neg_boost]

theorem toFrame_fromFrame (w u : V) : toFrame w (fromFrame w u) = u := by
  have h := boost_velocity (-w) u
  have : toFrame (-w) u = fromFrame w u := rfl
  rw [this] at h
  rw [toFrame, ← h, boost_boost_neg]

/-- `compose_velocities`: the coordinate velocity `γ' v'/γ'` of a body moving at `u` in a frame moving at `v`. -/
theorem composeVelocities_eq {v u : V} {g h : ℝ} (hg0 : 0 < g) (hh0 : 0 < h) (hg : gam (g • v) = g)
    (hh : gam (h • u) = h) (hvu : 1 + inner ℝ v u ≠ 0) :
    (1 / gam (fromFrame (g • v) (h • u))) • fromFrame (g • v) (h • u) =
      (1 / (1 + inner ℝ v u)) • ((1 + g * inner ℝ v u / (1 + g)) • v + (1 / g) • u) := by
  have e := boost_velocity (-(g • v)) (h • u)
  have : toFrame (-(g • v)) (h • u) = fromFrame (g • v) (h • u) := rfl
  rw [this] at e
  have e1 : gam (fromFrame (g • v) (h • u)) = g * h * (1 + inner ℝ v u) := by
    refine (congrArg Prod.fst e).symm.trans ?_
    simp only [boostEvent, gam_neg, hg, hh, inner_neg_left, inner_smul_left, inner_smul_right,
      RCLike.conj_to_real]; ring
  rw [e1]
  simp only [fromFrame, boostEvent, gam_neg, hg, hh, inner_neg_left, inner_smul_left, inner_smul_right,
      RCLike.conj_to_real]
  simp only [smul_add, smul_neg, smul_smul, ← neg_smul]
  rw [add_comm]
  have hg1 : 1 + g ≠ 0 := by positivity
  have hg1' : g + 1 ≠ 0 := by positivity
  congr 2 <;> field_simp <;> ring

/-- The inverse boost denominator is a sum of speed deficits and the squared velocity difference. -/
theorem relative_deficit_sum (v2 u2 vu : ℝ) :
    (1 - v2 + (1 - u2) + (u2 + v2 - 2 * vu)) / 2 = 1 - vu := by
  ring

/-- Componentwise rearrangement of the inverse boost numerator, with `s = 1/γ`. -/
theorem relative_numerator_difference (s v2 vu U V : ℝ) (hs : 1 + s ≠ 0) (hv : v2 = 1 - s ^ 2) :
    s * (U - V) + V * ((vu - v2) / (1 + s)) = s * U + V * (vu / (1 + s) - 1) := by
  rw [hv]
  field_simp
  ring

/-! ### Collisions (`collide.rs`) -/

/-- `gamma_rel_minus_one`: written with differences, it is `γ₁γ₂ − u₁·u₂ − 1`, the relative Lorentz factor
less one. -/
theorem gammaRelMinusOne_eq (u₁ u₂ : V) :
    1 / 2 * (inner ℝ (u₁ - u₂) (u₁ - u₂) -
        ((inner ℝ u₁ u₁ - inner ℝ u₂ u₂) / (gam u₁ + gam u₂)) ^ 2) =
      mink (gam u₁, u₁) (gam u₂, u₂) - 1 := by
  have h : gam u₁ + gam u₂ ≠ 0 := (add_pos (gam_pos u₁) (gam_pos u₂)).ne'
  have h1 := gam_sq u₁
  have h2 := gam_sq u₂
  have hd : (inner ℝ u₁ u₁ - inner ℝ u₂ u₂) / (gam u₁ + gam u₂) = gam u₁ - gam u₂ := by
    rw [div_eq_iff h]; linear_combination h2 - h1
  rw [hd]
  simp only [mink, inner_sub_left, inner_sub_right, real_inner_comm u₁ u₂]
  linear_combination -(1 / 2) * h1 - (1 / 2) * h2

theorem one_le_mink_velocity (u₁ u₂ : V) : 1 ≤ mink (gam u₁, u₁) (gam u₂, u₂) := by
  have h := boost_mink u₁ (gam u₁, u₁) (gam u₂, u₂)
  rw [boost_self, boost_velocity] at h
  rw [← h]; simpa [mink] using one_le_gam (toFrame u₁ u₂)

/-- Total four-momentum of masses `m₁`, `m₂` at proper velocities `u₁`, `u₂`. -/
noncomputable def total (m₁ : ℝ) (u₁ : V) (m₂ : ℝ) (u₂ : V) : ℝ × V :=
  m₁ • (gam u₁, u₁) + m₂ • (gam u₂, u₂)

/-- The invariant mass as `centre_of_momentum` computes it. -/
noncomputable def invMass (m₁ : ℝ) (u₁ : V) (m₂ : ℝ) (u₂ : V) : ℝ :=
  √((m₁ + m₂) ^ 2 + 2 * m₁ * m₂ * (mink (gam u₁, u₁) (gam u₂, u₂) - 1))

section Collide
variable {m₁ m₂ : ℝ} (h₁ : 0 < m₁) (h₂ : 0 < m₂) (u₁ u₂ : V)
include h₁ h₂

lemma invMass_sq : invMass m₁ u₁ m₂ u₂ ^ 2 =
    (m₁ + m₂) ^ 2 + 2 * m₁ * m₂ * (mink (gam u₁, u₁) (gam u₂, u₂) - 1) := by
  have := one_le_mink_velocity u₁ u₂
  exact sq_sqrt (by have : 0 ≤ 2 * m₁ * m₂ * (mink (gam u₁, u₁) (gam u₂, u₂) - 1) :=
                      mul_nonneg (by positivity) (by linarith)
                    positivity)

lemma invMass_pos : 0 < invMass m₁ u₁ m₂ u₂ := by
  have := one_le_mink_velocity u₁ u₂
  refine sqrt_pos.mpr ?_
  have : 0 ≤ 2 * m₁ * m₂ * (mink (gam u₁, u₁) (gam u₂, u₂) - 1) :=
    mul_nonneg (by positivity) (by linarith)
  positivity

/-- `centre_of_momentum`: `M² = E² − |P|²`. -/
theorem invMass_eq : invMass m₁ u₁ m₂ u₂ ^ 2 =
    mink (total m₁ u₁ m₂ u₂) (total m₁ u₁ m₂ u₂) := by
  rw [invMass_sq h₁ h₂]
  simp only [total, mink, Prod.fst_add, Prod.snd_add, Prod.smul_fst, Prod.smul_snd, smul_eq_mul,
    inner_add_left, inner_add_right, inner_smul_left, inner_smul_right, RCLike.conj_to_real,
    real_inner_comm u₁ u₂]
  linear_combination -(m₁ ^ 2) * gam_sq u₁ - m₂ ^ 2 * gam_sq u₂

/-- The zero-momentum frame's proper velocity `w = P/M`. -/
noncomputable def cmVel (m₁ : ℝ) (u₁ : V) (m₂ : ℝ) (u₂ : V) : V :=
  (1 / invMass m₁ u₁ m₂ u₂) • (total m₁ u₁ m₂ u₂).2

lemma gam_cmVel : invMass m₁ u₁ m₂ u₂ * gam (cmVel m₁ u₁ m₂ u₂) = (total m₁ u₁ m₂ u₂).1 := by
  have hM := invMass_pos h₁ h₂ u₁ u₂
  have h0 : 0 ≤ (total m₁ u₁ m₂ u₂).1 := by
    have := gam_pos u₁; have := gam_pos u₂
    simp only [total, Prod.fst_add, Prod.smul_fst, smul_eq_mul]; positivity
  have h := gam_eq_of_mink (p := (1 / invMass m₁ u₁ m₂ u₂) • total m₁ u₁ m₂ u₂) (by
    have := invMass_eq h₁ h₂ u₁ u₂
    simp only [mink, Prod.smul_fst, Prod.smul_snd, smul_eq_mul, inner_smul_left, inner_smul_right,
      RCLike.conj_to_real] at this ⊢
    field_simp
    linear_combination -this) (by simp only [Prod.smul_fst, smul_eq_mul]; positivity)
  rw [cmVel, show (1 / invMass m₁ u₁ m₂ u₂) • (total m₁ u₁ m₂ u₂).2 =
    ((1 / invMass m₁ u₁ m₂ u₂) • total m₁ u₁ m₂ u₂).2 from rfl, h]
  simp only [Prod.smul_fst, smul_eq_mul]; field_simp

/-- In the frame `P/M` the total momentum is zero and the total energy is `M`. -/
theorem boost_total : boostEvent (cmVel m₁ u₁ m₂ u₂) (total m₁ u₁ m₂ u₂) = (invMass m₁ u₁ m₂ u₂, 0) := by
  have hM := invMass_pos h₁ h₂ u₁ u₂
  have e : total m₁ u₁ m₂ u₂ =
      invMass m₁ u₁ m₂ u₂ • (gam (cmVel m₁ u₁ m₂ u₂), cmVel m₁ u₁ m₂ u₂) := by
    refine Prod.ext ?_ ?_
    · simpa using (gam_cmVel h₁ h₂ u₁ u₂).symm
    · simp only [cmVel, Prod.smul_snd, smul_smul]
      rw [mul_one_div_cancel hM.ne', one_smul]
  conv_lhs => rw [e]
  rw [boost_smul, boost_self]; simp

/-- The momenta cancel in that frame. -/
theorem cm_momenta : m₁ • toFrame (cmVel m₁ u₁ m₂ u₂) u₁ + m₂ • toFrame (cmVel m₁ u₁ m₂ u₂) u₂ = 0 := by
  have h := congrArg Prod.snd (boost_total h₁ h₂ u₁ u₂)
  rwa [total, boost_add, boost_smul, boost_smul, boost_velocity, boost_velocity] at h

omit h₁ h₂ in
/-- `reflect`: turning over the normal component keeps `γ`. -/
theorem gam_reflect (u n : V) (hn : ‖n‖ = 1) : gam (u - (2 * inner ℝ u n) • n) = gam u := by
  have h1 : inner ℝ n n = (1 : ℝ) := by rw [real_inner_self_eq_norm_sq, hn]; norm_num
  simp only [gam, inner_sub_left, inner_sub_right, inner_smul_left, inner_smul_right, h1,
    RCLike.conj_to_real, real_inner_comm u n]
  congr 1; ring

/-- `elastic`: the outgoing proper velocity of a body, `n` the contact normal in the zero-momentum frame. -/
noncomputable def bounce (w u n : V) : V :=
  fromFrame w (toFrame w u - (2 * inner ℝ (toFrame w u) n) • n)

/-- **The elastic exchange conserves energy and momentum exactly**, for any contact normal. Rest masses are
kept too, because the results are proper velocities. -/
theorem elastic_total (n : V) (hn : ‖n‖ = 1) :
    let w := cmVel m₁ u₁ m₂ u₂
    total m₁ (bounce w u₁ n) m₂ (bounce w u₂ n) = total m₁ u₁ m₂ u₂ := by
  intro w
  have key : ∀ u : V, (gam (bounce w u n), bounce w u n) =
      boostEvent (-w) (gam (toFrame w u), toFrame w u - (2 * inner ℝ (toFrame w u) n) • n) := by
    intro u
    have h := boost_velocity (-w) (toFrame w u - (2 * inner ℝ (toFrame w u) n) • n)
    rw [gam_reflect _ _ hn] at h
    rw [h]
    simp only [bounce, fromFrame, toFrame, gam_reflect _ _ hn]
  have hcm := cm_momenta h₁ h₂ u₁ u₂
  have hin : inner ℝ (m₁ • toFrame w u₁ + m₂ • toFrame w u₂) n = (0 : ℝ) := by rw [hcm]; simp
  rw [inner_add_left, inner_smul_left, inner_smul_left, RCLike.conj_to_real, RCLike.conj_to_real] at hin
  have : total m₁ (bounce w u₁ n) m₂ (bounce w u₂ n) = boostEvent (-w) (boostEvent w (total m₁ u₁ m₂ u₂)) := by
    rw [total, key, key, ← boost_smul, ← boost_smul, ← boost_add]
    congr 1
    rw [total, boost_add, boost_smul, boost_smul, boost_velocity, boost_velocity]
    refine Prod.ext rfl ?_
    simp only [Prod.snd_add, Prod.smul_snd, smul_sub, smul_smul]
    have : (m₁ * (2 * inner ℝ (toFrame w u₁) n)) • n + (m₂ * (2 * inner ℝ (toFrame w u₂) n)) • n = 0 := by
      rw [← add_smul]; convert zero_smul ℝ n; linear_combination 2 * hin
    calc _ = m₁ • toFrame w u₁ + m₂ • toFrame w u₂ - ((m₁ * (2 * inner ℝ (toFrame w u₁) n)) • n +
          (m₂ * (2 * inner ℝ (toFrame w u₂) n)) • n) := by abel
      _ = _ := by rw [this, sub_zero]
  rw [this, boost_neg_boost]

end Collide

/-! ### First contact -/

/-- `contact` and `sphere_entry`: the separation is `d₀ + s d` with `d` the relative velocity in the frame
used. When the bodies start apart and are closing, `s = q_c/(−q_b + √disc)` is a contact, and there is none
before it. -/
theorem first_contact {d₀ d : V} {R : ℝ} (hR : 0 ≤ R) (hd : 0 < inner ℝ d d) (hb : inner ℝ d₀ d < 0)
    (hc : 0 < inner ℝ d₀ d₀ - R * R)
    (hdisc : 0 ≤ inner ℝ d₀ d ^ 2 - inner ℝ d d * (inner ℝ d₀ d₀ - R * R)) :
    let s := (inner ℝ d₀ d₀ - R * R) /
      (-inner ℝ d₀ d + √(inner ℝ d₀ d ^ 2 - inner ℝ d d * (inner ℝ d₀ d₀ - R * R)))
    0 < s ∧ ‖d₀ + s • d‖ = R ∧ ∀ t, 0 ≤ t → t < s → R < ‖d₀ + t • d‖ := by
  intro s
  set a := inner ℝ d d with ha
  set b := inner ℝ d₀ d with hb'
  set c := inner ℝ d₀ d₀ - R * R with hc'
  set r := √(b ^ 2 - a * c) with hr
  have hr0 : 0 ≤ r := sqrt_nonneg _
  have hr2 : r ^ 2 = b ^ 2 - a * c := sq_sqrt hdisc
  have hden : 0 < -b + r := by linarith
  have hs : 0 < s := div_pos hc hden
  have hs' : s * (-b + r) = c := div_mul_cancel₀ _ hden.ne'
  have has : a * s = -b - r := by
    have : a * s * (-b + r) = (-b - r) * (-b + r) := by rw [mul_assoc, hs']; linear_combination hr2
    exact mul_right_cancel₀ hden.ne' this
  have hq : ∀ t : ℝ, ‖d₀ + t • d‖ ^ 2 = R ^ 2 + (a * t ^ 2 + 2 * b * t + c) := by
    intro t
    rw [← real_inner_self_eq_norm_sq]
    simp only [inner_add_left, inner_add_right, inner_smul_left, inner_smul_right, RCLike.conj_to_real,
      real_inner_comm d₀ d]
    rw [← ha, ← hb', hc']; ring
  refine ⟨hs, ?_, fun t ht hts => ?_⟩
  · have h := hq s
    have h0 : a * s ^ 2 + 2 * b * s + c = 0 := by
      rw [show a * s ^ 2 = (a * s) * s by ring, has, ← hs']; ring
    rw [h0, add_zero] at h
    exact (sq_eq_sq₀ (norm_nonneg _) hR).mp h
  · refine lt_of_pow_lt_pow_left₀ 2 (norm_nonneg _) ?_
    rw [hq t]
    have h0 : a * t ^ 2 + 2 * b * t + c = (s - t) * (-b + r - a * t) := by
      rw [← hs']
      linear_combination t * has
    have h1 : a * t < a * s := mul_lt_mul_of_pos_left hts hd
    have h2 : 0 < (s - t) * (-b + r - a * t) := mul_pos (by linarith) (by rw [has] at h1; linarith)
    linarith

/-- The exits that return `None`: bodies apart and not closing, or closing on a line that passes by, never
come within `R`. -/
theorem no_contact {d₀ d : V} {R : ℝ} (hR : 0 ≤ R) (hc : 0 < inner ℝ d₀ d₀ - R * R)
    (h : 0 ≤ inner ℝ d₀ d ∨ inner ℝ d₀ d ^ 2 - inner ℝ d d * (inner ℝ d₀ d₀ - R * R) < 0)
    {t : ℝ} (ht : 0 ≤ t) : R < ‖d₀ + t • d‖ := by
  refine lt_of_pow_lt_pow_left₀ 2 (norm_nonneg _) ?_
  rw [← real_inner_self_eq_norm_sq]
  simp only [inner_add_left, inner_add_right, inner_smul_left, inner_smul_right, RCLike.conj_to_real,
      real_inner_comm d₀ d]
  have ha := real_inner_self_nonneg (x := d)
  rcases h with h | h
  · have := mul_nonneg ht h
    have := mul_nonneg ha (mul_nonneg ht ht)
    nlinarith
  · have hd : 0 < inner ℝ d d := by
      rcases ha.lt_or_eq with h' | h'
      · exact h'
      · rw [← h'] at h; nlinarith [sq_nonneg (inner ℝ d₀ d)]
    have h3 : 0 < inner ℝ d d * (t * t * inner ℝ d d + 2 * t * inner ℝ d₀ d + (inner ℝ d₀ d₀ - R * R)) := by
      nlinarith [sq_nonneg (inner ℝ d d * t + inner ℝ d₀ d)]
    have := (mul_pos_iff_of_pos_left hd).mp h3
    nlinarith

end SRKitChecks.Boost
