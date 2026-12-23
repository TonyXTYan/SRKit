/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.InnerProductSpace.Calculus
import Mathlib.Analysis.Calculus.Deriv.Add
import Mathlib.Analysis.Calculus.Deriv.Inv
import Mathlib.Analysis.SpecialFunctions.Sqrt
import Mathlib.LinearAlgebra.BilinearMap
import Mathlib.Tactic.LinearCombination

/-!
# SRKit's N bodies (`srkit-gravity/nbody.rs`)

Newton's softened forces: `a_i = Σ_j G m_j d/(d² + ε²)^{3/2}`, `d = x_j − x_i`. They keep the total momentum, the
angular momentum and `energy_newtonian`, and the centre of mass moves uniformly. The crate is a gravity patch to
special relativity, not general relativity; its first post-Newtonian corrections are not covered here, and nor is
the light-delayed force, which keeps none of these exactly.
-/

namespace SRKitChecks.NBody

open Real Finset

variable {ι : Type*} [Fintype ι] {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

local notation "⟪" x ", " y "⟫" => inner ℝ x y

/-- The softened distance -/
noncomputable def dist2 (ε : ℝ) (x : ι → V) (i j : ι) : ℝ := √(‖x j - x i‖ ^ 2 + ε ^ 2)

/-- `newtonian`: the `j = i` term is zero, as in the code, which skips it. -/
noncomputable def acc (G ε : ℝ) (m : ι → ℝ) (x : ι → V) (i : ι) : V :=
  ∑ j, (G * m j / dist2 ε x i j ^ 3) • (x j - x i)

lemma dist2_symm (ε : ℝ) (x : ι → V) (i j : ι) : dist2 ε x i j = dist2 ε x j i := by
  rw [dist2, dist2, norm_sub_rev]

lemma sum_antisymm {W : Type*} [AddCommGroup W] [Module ℝ W] (f : ι → ι → W) (h : ∀ i j, f i j = -f j i) :
    ∑ i, ∑ j, f i j = 0 := by
  have h1 : ∑ i, ∑ j, f i j = -∑ i, ∑ j, f i j := by
    conv_lhs => rw [sum_comm]
    rw [← sum_neg_distrib]
    refine sum_congr rfl fun i _ => ?_
    rw [← sum_neg_distrib]
    exact sum_congr rfl fun j _ => h j i
  have h2 : (2 : ℝ) • ∑ i, ∑ j, f i j = 0 := by rw [two_smul]; nth_rewrite 1 [h1]; exact neg_add_cancel _
  exact (smul_eq_zero_iff_right two_ne_zero).mp h2

/-- `momentum`: the forces add up to nothing. -/
theorem total_force (G ε : ℝ) (m : ι → ℝ) (x : ι → V) : ∑ i, m i • acc G ε m x i = 0 := by
  simp only [acc, smul_sum, smul_smul]
  refine sum_antisymm _ fun i j => ?_
  rw [dist2_symm ε x j i, ← smul_neg, neg_sub]; congr 1; ring

/-- `angular_momentum`: and so do the torques, for any alternating product, the cross product among them. -/
theorem total_torque {W : Type*} [AddCommGroup W] [Module ℝ W] (B : V →ₗ[ℝ] V →ₗ[ℝ] W) (hB : ∀ v, B v v = 0)
    (G ε : ℝ) (m : ι → ℝ) (x : ι → V) : ∑ i, m i • B (x i) (acc G ε m x i) = 0 := by
  simp only [acc, map_sum, map_smul, smul_sum, smul_smul, map_sub, hB, sub_zero]
  have hs : ∀ u v, B u v = -B v u := fun u v => by
    have := hB (u + v)
    simp only [map_add, LinearMap.add_apply, hB, zero_add, add_zero] at this
    exact eq_neg_of_add_eq_zero_right this
  refine sum_antisymm _ fun i j => ?_
  rw [dist2_symm ε x j i, ← smul_neg, ← hs]; congr 1; ring

section Motion
variable {x v : ℝ → ι → V} {G ε t : ℝ} {m : ι → ℝ}

/-- The total momentum is constant. -/
theorem momentum_conserved (hv : ∀ i, HasDerivAt (fun t => v t i) (acc G ε m (x t) i) t) :
    HasDerivAt (fun t => ∑ i, m i • v t i) 0 t :=
  (HasDerivAt.fun_sum fun i _ => (hv i).const_smul (m i)).congr_deriv (total_force G ε m (x t))

/-- `centre_of_mass`: it moves with the mean velocity `Σ m v/M`. -/
theorem centre_moves (hx : ∀ i, HasDerivAt (fun t => x t i) (v t i) t) (M : ℝ) :
    HasDerivAt (fun t => M⁻¹ • ∑ i, m i • x t i) (M⁻¹ • ∑ i, m i • v t i) t :=
  (HasDerivAt.fun_sum fun i _ => (hx i).const_smul (m i)).const_smul M⁻¹

omit [InnerProductSpace ℝ V] in
/-- `to_centre_of_mass_frame`: taking the mean velocity off leaves no momentum. -/
theorem centre_frame [NormedSpace ℝ V] (w : ι → V) (hM : ∑ i, m i ≠ 0) :
    ∑ i, m i • (w i - (∑ i, m i)⁻¹ • ∑ j, m j • w j) = 0 := by
  simp only [smul_sub, sum_sub_distrib, ← sum_smul]
  rw [smul_smul, mul_inv_cancel₀ hM, one_smul, sub_self]

/-- The angular momentum is constant. `B` is continuous, as any bilinear map in three dimensions is. -/
theorem angular_conserved {W : Type*} [NormedAddCommGroup W] [NormedSpace ℝ W] (B : V →L[ℝ] V →L[ℝ] W)
    (hB : ∀ v, B v v = 0) (hx : ∀ i, HasDerivAt (fun t => x t i) (v t i) t)
    (hv : ∀ i, HasDerivAt (fun t => v t i) (acc G ε m (x t) i) t) :
    HasDerivAt (fun t => ∑ i, m i • B (x t i) (v t i)) 0 t := by
  have h1 : ∀ i, HasDerivAt (fun t => m i • B (x t i) (v t i)) (m i • B (x t i) (acc G ε m (x t) i)) t := fun i => by
    have h := ((B.hasFDerivAt.comp_hasDerivAt t (hx i)).clm_apply (hv i)).const_smul (m i)
    refine h.congr_deriv ?_
    simp [hB]
  refine (HasDerivAt.fun_sum fun i _ => h1 i).congr_deriv ?_
  exact total_torque (B.toLinearMap₁₂) (fun v => hB v) G ε m (x t)

/-- `energy_newtonian`: `Σ ½ m v² − ½ Σ_i Σ_j G m_i m_j/√(d² + ε²)` is constant while no softened distance is
zero. The code counts each pair once; the `j = i` terms here are the constant `−G m²/2ε`. -/
theorem energy_conserved (hx : ∀ i, HasDerivAt (fun t => x t i) (v t i) t)
    (hv : ∀ i, HasDerivAt (fun t => v t i) (acc G ε m (x t) i) t)
    (hd : ∀ i j, i ≠ j → 0 < ‖x t j - x t i‖ ^ 2 + ε ^ 2) :
    HasDerivAt (fun t => ∑ i, 1 / 2 * m i * ‖v t i‖ ^ 2 -
      1 / 2 * ∑ i, ∑ j, G * m i * m j / dist2 ε (x t) i j) 0 t := by
  classical
  have hK : HasDerivAt (fun t => ∑ i, 1 / 2 * m i * ‖v t i‖ ^ 2) (∑ i, m i * ⟪v t i, acc G ε m (x t) i⟫) t := by
    refine HasDerivAt.fun_sum fun i _ => ?_
    exact ((hv i).norm_sq.const_mul (1 / 2 * m i)).congr_deriv (by ring)
  have hP : ∀ i j, HasDerivAt (fun t => G * m i * m j / dist2 ε (x t) i j)
      (-(G * m i * m j / dist2 ε (x t) i j ^ 3 * ⟪x t j - x t i, v t j - v t i⟫)) t := fun i j => by
    by_cases hij : i = j
    · subst hij
      simp only [dist2, sub_self, norm_zero, inner_zero_left, mul_zero, neg_zero]
      exact hasDerivAt_const _ _
    · have h0 := hd i j hij
      have hs := sqrt_pos.mpr h0
      have h1 := ((((hx j).sub (hx i)).norm_sq).add_const (ε ^ 2)).sqrt h0.ne'
      have h2 := (hasDerivAt_const t (G * m i * m j)).div h1 hs.ne'
      refine h2.congr_deriv ?_
      simp only [dist2, Pi.sub_apply]
      field_simp; ring
  refine (hK.sub ((HasDerivAt.fun_sum fun i _ => HasDerivAt.fun_sum fun j _ => hP i j).const_mul (1 / 2))).congr_deriv ?_
  have e1 : ∑ i, m i * ⟪v t i, acc G ε m (x t) i⟫ =
      ∑ i, ∑ j, G * m i * m j / dist2 ε (x t) i j ^ 3 * ⟪x t j - x t i, v t i⟫ := by
    refine sum_congr rfl fun i _ => ?_
    rw [acc, inner_sum, mul_sum]
    refine sum_congr rfl fun j _ => ?_
    rw [real_inner_smul_right, real_inner_comm]; ring
  have e2 : ∑ i, ∑ j, G * m i * m j / dist2 ε (x t) i j ^ 3 * ⟪x t j - x t i, v t j⟫ =
      -∑ i, ∑ j, G * m i * m j / dist2 ε (x t) i j ^ 3 * ⟪x t j - x t i, v t i⟫ := by
    rw [sum_comm, ← sum_neg_distrib]
    refine sum_congr rfl fun i _ => ?_
    rw [← sum_neg_distrib]
    refine sum_congr rfl fun j _ => ?_
    rw [dist2_symm ε (x t) j i, ← neg_sub (x t j) (x t i), inner_neg_left]; ring
  simp only [inner_sub_right, mul_sub, sum_neg_distrib, sum_sub_distrib]
  rw [e1, e2]; ring

end Motion

end SRKitChecks.NBody
