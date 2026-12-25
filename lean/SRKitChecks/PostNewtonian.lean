/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.Calculus.Deriv.Add
import Mathlib.Analysis.Calculus.Deriv.Inv
import Mathlib.Analysis.Calculus.Deriv.Mul
import Mathlib.Analysis.Calculus.Deriv.Pow
import Mathlib.Analysis.InnerProductSpace.Calculus
import Mathlib.Analysis.SpecialFunctions.Sqrt
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.LinearCombination

/-!
# The first post-Newtonian correction of two bodies (`srkit-gravity/nbody.rs`)

The pull that `accelerations` adds at `Order::FirstPostNewtonian` and the energy `energy_1pn` were typed in from different formulas. Here
they are shown to belong together: along two bodies that move with the one, the other changes only at order `1/c⁴`, which both leave
out. A wrong coefficient in either would show at `1/c²`. In any frame, not only that of the centre of mass.

Where the pull comes from (general relativity) is not proved here; nor are three bodies, which `lean/bridge` compares with a second
way of writing the sums.
-/

namespace SRKitChecks.PostNewtonian

open Real

variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

local notation "⟪" x ", " y "⟫" => inner ℝ x y

/-- Newton's pull of `m₂` on a body at `x` from it -/
noncomputable def newton (G m₂ : ℝ) (x : V) : V := (-(G * m₂ / ‖x‖ ^ 3)) • x

/-- The part in `1/c²` of the acceleration of body 1, `x = x₁ − x₂` -/
noncomputable def pull (G m₁ m₂ : ℝ) (x v₁ v₂ : V) : V :=
  (G * m₂ / ‖x‖ ^ 3 * (-⟪v₁, v₁⟫ - 2 * ⟪v₂, v₂⟫ + 4 * ⟪v₁, v₂⟫ + 3 / 2 * (⟪x, v₂⟫ / ‖x‖) ^ 2 + 5 * G * m₁ / ‖x‖ + 4 * G * m₂ / ‖x‖)) • x +
    (G * m₂ / ‖x‖ ^ 3 * (4 * ⟪x, v₁⟫ - 3 * ⟪x, v₂⟫)) • (v₁ - v₂)

/-- The part in `1/c²` of `energy_1pn` -/
noncomputable def E₁ (G m₁ m₂ : ℝ) (x v₁ v₂ : V) : ℝ :=
  3 / 8 * m₁ * ⟪v₁, v₁⟫ ^ 2 + 3 / 8 * m₂ * ⟪v₂, v₂⟫ ^ 2 +
    G * m₁ * m₂ / (2 * ‖x‖) * (3 * ⟪v₁, v₁⟫ + 3 * ⟪v₂, v₂⟫ - 7 * ⟪v₁, v₂⟫ - ⟪x, v₁⟫ * ⟪x, v₂⟫ / ‖x‖ ^ 2 + G * (m₁ + m₂) / ‖x‖)

/-- Newton's energy -/
noncomputable def E₀ (G m₁ m₂ : ℝ) (x v₁ v₂ : V) : ℝ := m₁ * ⟪v₁, v₁⟫ / 2 + m₂ * ⟪v₂, v₂⟫ / 2 - G * m₁ * m₂ / ‖x‖

variable {G m₁ m₂ ε t : ℝ} {x₁ x₂ v₁ v₂ : ℝ → V}

/-- **`accelerations` keeps `energy_1pn`**, `ε = 1/c²`: what is left of its rate is of order `ε²`, with `R` not depending on `ε`. -/
theorem energy_1pn (h₁ : HasDerivAt x₁ (v₁ t) t) (h₂ : HasDerivAt x₂ (v₂ t) t) (hx : x₁ t ≠ x₂ t)
    (a₁ : HasDerivAt v₁ (newton G m₂ (x₁ t - x₂ t) + ε • pull G m₁ m₂ (x₁ t - x₂ t) (v₁ t) (v₂ t)) t)
    (a₂ : HasDerivAt v₂ (newton G m₁ (x₂ t - x₁ t) + ε • pull G m₂ m₁ (x₂ t - x₁ t) (v₂ t) (v₁ t)) t) :
    let R := fun x u w P Q : V => 3 / 2 * m₁ * ⟪u, u⟫ * ⟪u, P⟫ + 3 / 2 * m₂ * ⟪w, w⟫ * ⟪w, Q⟫ + G * m₁ * m₂ / (2 * ‖x‖) *
      (6 * ⟪u, P⟫ + 6 * ⟪w, Q⟫ - 7 * (⟪u, Q⟫ + ⟪P, w⟫) - (⟪x, P⟫ * ⟪x, w⟫ + ⟪x, u⟫ * ⟪x, Q⟫) / ‖x‖ ^ 2)
    HasDerivAt (fun t => E₀ G m₁ m₂ (x₁ t - x₂ t) (v₁ t) (v₂ t) + ε * E₁ G m₁ m₂ (x₁ t - x₂ t) (v₁ t) (v₂ t))
      (ε ^ 2 * R (x₁ t - x₂ t) (v₁ t) (v₂ t) (pull G m₁ m₂ (x₁ t - x₂ t) (v₁ t) (v₂ t)) (pull G m₂ m₁ (x₂ t - x₁ t) (v₂ t) (v₁ t))) t := by
  intro R
  have hd : HasDerivAt (fun t => x₁ t - x₂ t) (v₁ t - v₂ t) t := h₁.sub h₂
  have hn : x₁ t - x₂ t ≠ 0 := sub_ne_zero.mpr hx
  have hr : 0 < ‖x₁ t - x₂ t‖ := norm_pos_iff.mpr hn
  -- the rate of the distance
  have dr : HasDerivAt (fun t => ‖x₁ t - x₂ t‖) (⟪x₁ t - x₂ t, v₁ t - v₂ t⟫ / ‖x₁ t - x₂ t‖) t := by
    have h := (hd.inner ℝ hd).sqrt (by simpa [real_inner_self_eq_norm_sq] using hr.ne')
    refine (h.congr_of_eventuallyEq (Filter.Eventually.of_forall fun s => ?_)).congr_deriv ?_
    · simp [sqrt_sq (norm_nonneg _)]
    · rw [real_inner_self_eq_norm_sq, sqrt_sq hr.le, real_inner_comm (x₁ t - x₂ t) (v₁ t - v₂ t)]
      field_simp; ring
  have k1 := a₁.inner ℝ a₁
  have k2 := a₂.inner ℝ a₂
  have k12 := a₁.inner ℝ a₂
  have p1 := hd.inner ℝ a₁
  have p2 := hd.inner ℝ a₂
  have big := (((k1.const_mul m₁).div_const 2).add ((k2.const_mul m₂).div_const 2)).sub
    ((hasDerivAt_const t (G * m₁ * m₂)).div dr hr.ne') |>.add
    ((((((k1.pow 2).const_mul (3 / 8 * m₁)).add ((k2.pow 2).const_mul (3 / 8 * m₂)))).add
      (((hasDerivAt_const t (G * m₁ * m₂)).div (dr.const_mul 2) (by positivity)).mul
        ((((((k1.const_mul 3).add (k2.const_mul 3)).sub (k12.const_mul 7)).sub ((p1.mul p2).div (dr.pow 2) (pow_ne_zero 2 hr.ne')))).add
          ((hasDerivAt_const t (G * (m₁ + m₂))).div dr hr.ne')))).const_mul ε)
  refine (big.congr_of_eventuallyEq (Filter.Eventually.of_forall fun s => ?_)).congr_deriv ?_
  · simp only [E₀, E₁, Pi.add_apply, Pi.sub_apply, Pi.mul_apply, Pi.div_apply, Pi.pow_apply]
  · simp only [Pi.add_apply, Pi.sub_apply, Pi.mul_apply, Pi.div_apply, Pi.pow_apply, R]
    rw [← neg_sub (x₁ t) (x₂ t)]
    simp only [newton, pull, norm_neg]
    have hs : ⟪x₁ t - x₂ t, x₁ t - x₂ t⟫ = ‖x₁ t - x₂ t‖ ^ 2 := real_inner_self_eq_norm_sq _
    generalize ‖x₁ t - x₂ t‖ = r at *
    generalize x₁ t - x₂ t = x at *
    generalize v₁ t = u
    generalize v₂ t = w
    simp only [inner_add_left, inner_add_right, inner_sub_left, inner_sub_right, inner_smul_left, inner_smul_right, inner_neg_left,
      inner_neg_right, hs, real_inner_comm x u, real_inner_comm x w, real_inner_comm u w, RCLike.conj_to_real]
    generalize ⟪x, u⟫ = p
    generalize ⟪x, w⟫ = q
    generalize ⟪u, u⟫ = a
    generalize ⟪w, w⟫ = b
    generalize ⟪u, w⟫ = c
    field_simp
    ring

end SRKitChecks.PostNewtonian
