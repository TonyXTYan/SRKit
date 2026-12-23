/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Algebra.BigOperators.Fin
import Mathlib.Analysis.SpecialFunctions.Pow.Real
import Mathlib.Data.Matrix.Mul
import Mathlib.LinearAlgebra.CrossProduct

/-!
# Order and conservation claims of the N-body integrator

SRKit's gravity patch steps bodies with kick–drift–kick and Yoshida's composition of it (`srkit-gravity/src/nbody.rs`).

* `yoshida_order4` : the weights cancel the `h³` error of a symmetric second-order step, and are the only real ones that do.
* `kick_angularMomentum`, `drift_angularMomentum` : any step made of kicks along the lines between pairs and of drifts keeps
  the total angular momentum exactly.

What is *not* proved here: the composition theorem behind Yoshida's weights (Hairer, Lubich and Wanner, *Geometric Numerical
Integration*, Thm II.4.1). The weights are exact here; the code rounds each to `f64`.
-/

namespace SRKitChecks.Integrators

open Matrix

/-! ### Yoshida's weights -/

/-- `w₁ = 1/(2 - 2^{1/3})`. -/
noncomputable def yoshidaOuter : ℝ := 1 / (2 - (2 : ℝ) ^ (1 / 3 : ℝ))

/-- `w₀ = -2^{1/3} w₁`. -/
noncomputable def yoshidaInner : ℝ := -(2 : ℝ) ^ (1 / 3 : ℝ) * yoshidaOuter

lemma cbrt_two_cubed : ((2 : ℝ) ^ (1 / 3 : ℝ)) ^ 3 = 2 := by
  rw [← Real.rpow_natCast, ← Real.rpow_mul (by norm_num)]; norm_num

lemma two_sub_cbrt_ne : 2 - (2 : ℝ) ^ (1 / 3 : ℝ) ≠ 0 := fun h => by
  have h1 := cbrt_two_cubed
  rw [show (2 : ℝ) ^ (1 / 3 : ℝ) = 2 by linarith] at h1
  norm_num at h1

/-- Three symmetric steps of sizes `w₁h, w₀h, w₁h` advance by `h` and cancel the `h³` term exactly for
these weights: `2w₁ + w₀ = 1` and `2w₁³ + w₀³ = 0`, with no other real solution. -/
theorem yoshida_order4 (w₁ w₀ : ℝ) :
    (2 * w₁ + w₀ = 1 ∧ 2 * w₁ ^ 3 + w₀ ^ 3 = 0) ↔ w₁ = yoshidaOuter ∧ w₀ = yoshidaInner := by
  have h3 := cbrt_two_cubed
  have hne := two_sub_cbrt_ne
  unfold yoshidaInner yoshidaOuter
  set r := (2 : ℝ) ^ (1 / 3 : ℝ)
  constructor
  · rintro ⟨h1, h2⟩
    have hcube : w₀ ^ 3 = (-(r * w₁)) ^ 3 := by linear_combination h2 + w₁ ^ 3 * h3
    have hw : w₀ = -(r * w₁) := (Odd.strictMono_pow (by decide : Odd 3)).injective hcube
    have hw1 : w₁ = 1 / (2 - r) := by
      rw [eq_div_iff hne]; rw [hw] at h1; linarith
    exact ⟨hw1, by rw [hw, ← hw1]; ring⟩
  · rintro ⟨rfl, rfl⟩
    refine ⟨by field_simp; ring, ?_⟩
    linear_combination -(1 / (2 - r)) ^ 3 * h3

/-! ### Angular momentum under kicks and drifts -/

section AngularMomentum

variable {ι : Type*} [Fintype ι]

/-- Total angular momentum `Σ m x × v`. -/
def angularMomentum (m : ι → ℝ) (x v : ι → Fin 3 → ℝ) : Fin 3 → ℝ := ∑ i, m i • (x i ⨯₃ v i)

/-- A drift by `h` changes nothing: `v × v = 0`. -/
theorem drift_angularMomentum (m : ι → ℝ) (x v : ι → Fin 3 → ℝ) (h : ℝ) :
    angularMomentum m (fun i => x i + h • v i) v = angularMomentum m x v := by
  unfold angularMomentum
  refine Finset.sum_congr rfl fun i _ => ?_
  rw [map_add, map_smul, LinearMap.add_apply, LinearMap.smul_apply, cross_self, smul_zero, add_zero]

/-- A kick by accelerations `aᵢ = Σⱼ mⱼ s(i,j) (xⱼ - xᵢ)` with a symmetric strength `s` (Newtonian gravity,
softened or not) changes nothing: the torques of each pair cancel. The step may be any size. -/
theorem kick_angularMomentum (m : ι → ℝ) (x v : ι → Fin 3 → ℝ) (s : ι → ι → ℝ)
    (hs : ∀ i j, s i j = s j i) (h : ℝ) :
    angularMomentum m x (fun i => v i + h • ∑ j, (m j * s i j) • (x j - x i)) =
      angularMomentum m x v := by
  have torque : ∑ i, ∑ j, (m i * (m j * s i j)) • (x i ⨯₃ x j) = 0 := by
    have hswap : ∑ i, ∑ j, (m i * (m j * s i j)) • (x i ⨯₃ x j) =
        -∑ i, ∑ j, (m i * (m j * s i j)) • (x i ⨯₃ x j) := by
      conv_lhs => rw [Finset.sum_comm]
      rw [← Finset.sum_neg_distrib]
      refine Finset.sum_congr rfl fun i _ => ?_
      rw [← Finset.sum_neg_distrib]
      refine Finset.sum_congr rfl fun j _ => ?_
      rw [← cross_anticomm, smul_neg, hs j i]
      congr 2; ring
    exact self_eq_neg.mp hswap
  unfold angularMomentum
  rw [← sub_eq_zero, ← Finset.sum_sub_distrib]
  have : ∀ i, m i • (x i ⨯₃ (v i + h • ∑ j, (m j * s i j) • (x j - x i))) - m i • (x i ⨯₃ v i) =
      h • ∑ j, (m i * (m j * s i j)) • (x i ⨯₃ x j) := fun i => by
    rw [map_add, map_smul, map_sum, smul_add, add_sub_cancel_left, smul_comm, Finset.smul_sum]
    congr 1
    refine Finset.sum_congr rfl fun j _ => ?_
    rw [map_smul, map_sub, cross_self, sub_zero, smul_smul]
  rw [Finset.sum_congr rfl fun i _ => this i, ← Finset.smul_sum, torque, smul_zero]

end AngularMomentum

end SRKitChecks.Integrators
