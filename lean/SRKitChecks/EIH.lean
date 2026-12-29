/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Basic.Real.Basic
import Mathlib.Data.Fintype.BigOperators
import Mathlib.Algebra.Order.BigOperators.Group.Finset
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

/-!
# Work and forward error of `nbody::eih_corrections`

`Gaps.third_body` explains why removing one term from a cache gives the
three-body sum. Here we count calls in the two passes and track absolute
errors in each scalar or Cartesian component. The error allowances are
local hypotheses on the operations encountered, in the same units as
the component. They need not hold near a collision or overflow.
-/

namespace SRKitChecks.EIH

open Finset

/-- A pass over ordered pairs, skipping the diagonal. -/
def pass (n calls : ℕ) : ℕ :=
  ∑ a : Fin n, ∑ _b ∈ (univ.erase a), calls

/-- The reference loop skips both distinguished bodies. -/
def triples (n : ℕ) : ℕ :=
  ∑ a : Fin n, ∑ b ∈ (univ.erase a), ((univ.erase a).erase b).card

theorem pass_count (n calls : ℕ) : pass n calls = n * (n - 1) * calls := by
  simp [pass, card_erase_of_mem, Nat.mul_assoc]

/-- One call to pair_terms in the first pass and two in the second.
The caches hold one scalar and one three-vector per body. -/
theorem pair_calls (n : ℕ) :
    pass n 1 + pass n 2 = 3 * n * (n - 1) ∧ n + 3*n = 4*n := by
  simp only [pass_count]
  constructor <;> ring

theorem direct_count (n : ℕ) : triples n = n * (n - 1) * (n - 2) := by
  unfold triples
  calc
    _ = pass n (n-2) := by
      refine sum_congr rfl fun a _ => sum_congr rfl fun b hb => ?_
      rw [card_erase_of_mem hb, card_erase_of_mem (mem_univ a), card_univ, Fintype.card_fin,
        Nat.sub_sub]
    _ = _ := pass_count _ _

/-- Per-addition error bounds for the particular left fold, starting
with accumulator s. No global bound on all real additions is required. -/
def AddOK (add : ℝ → ℝ → ℝ) (δ : ℝ) : ℝ → List ℝ → Prop
  | _, [] => True
  | s, x :: xs => |add s x - (s + x)| ≤ δ ∧ AddOK add δ (add s x) xs

theorem fold_error {add : ℝ → ℝ → ℝ} {δ s : ℝ} {xs : List ℝ}
    (h : AddOK add δ s xs) :
    |xs.foldl add s - (s + xs.sum)| ≤ xs.length * δ := by
  induction xs generalizing s with
  | nil => simp
  | cons x xs ih =>
    obtain ⟨ha,hb⟩ := h
    have ht := ih hb
    rw [List.foldl_cons, List.sum_cons, List.length_cons, Nat.cast_add, Nat.cast_one, abs_le]
    constructor <;> linarith [abs_le.mp ha, abs_le.mp ht]

/-- Sum of component errors over a finite index set. -/
theorem sum_error {ι : Type*} {s : Finset ι} {f g : ι → ℝ} {ε : ℝ}
    (h : ∀ i ∈ s, |g i - f i| ≤ ε) :
    |∑ i ∈ s, g i - ∑ i ∈ s, f i| ≤ (s.card : ℝ) * ε := by
  rw [← sum_sub_distrib]
  refine (abs_sum_le_sum_abs _ _).trans ?_
  simpa [nsmul_eq_mul] using sum_le_sum h

/-- Absolute error in U_a minus b's contribution, or in a component
of F_b minus a's contribution. The list enumerates every other body
exactly once. The removed value is the same computed term g b that
was added. Its pair error cancels before the triangle inequality. -/
theorem exclusion_error {n : ℕ} {a b : Fin n} (hne : b ≠ a)
    {l : List (Fin n)} (once : l.Nodup) (covers : l.toFinset = univ.erase a)
    {f g : Fin n → ℝ} {add : ℝ → ℝ → ℝ} {p d e out : ℝ}
    (pair : ∀ i ∈ (univ.erase a).erase b, |g i - f i| ≤ p)
    (adds : AddOK add d 0 (l.map g))
    (sub : |out - ((l.map g).foldl add 0 - g b)| ≤ e) :
    |out - ∑ i ∈ (univ.erase a).erase b, f i| ≤
      ((n-2 : ℕ) : ℝ) * p + ((n-1 : ℕ) : ℝ) * d + e := by
  have hb : b ∈ univ.erase a := mem_erase.mpr ⟨hne, mem_univ b⟩
  have size : (univ.erase a).card = n-1 := by
    rw [card_erase_of_mem (mem_univ a), card_univ, Fintype.card_fin]
  have len : l.length = n-1 := by rw [← List.toFinset_card_of_nodup once, covers, size]
  have acc := fold_error adds
  rw [List.length_map, len, zero_add, ← List.sum_toFinset g once, covers] at acc
  have rest := sum_error pair
  rw [sum_erase_eq_sub hb, card_erase_of_mem hb, size, Nat.sub_sub] at rest
  rw [abs_le]
  constructor <;> linarith [abs_le.mp rest, abs_le.mp acc, abs_le.mp sub]

/-- A singleton cache gives exactly zero after exclusion when adding
to zero and subtracting a value from itself are exact. -/
theorem two_body (g : ℝ) (add sub : ℝ → ℝ → ℝ)
    (ha : add 0 g = g) (hs : sub g g = 0) :
    sub ([g].foldl add 0) g = 0 := by
  simp [ha, hs]

/-- Propagate the three component bounds for the cached pull through
the dot product with a fixed direction. -/
theorem dot_error (v g g' ε : Fin 3 → ℝ) (h : ∀ i, |g' i - g i| ≤ ε i) :
    |∑ i, v i * g' i - ∑ i, v i * g i| ≤ ∑ i, |v i| * ε i := by
  rw [← sum_sub_distrib]
  refine (abs_sum_le_sum_abs _ _).trans (sum_le_sum fun i _ => ?_)
  rw [← mul_sub, abs_mul]
  exact mul_le_mul_of_nonneg_left (h i) (abs_nonneg _)

/-- Part of one output component depending on the caches, before
division by c². Here v is the component of n_ab, k = G m_b / r²,
c₁ = 7 G m_b / (2r), d = n_ab · G_b and g is the component of G_b. -/
noncomputable def channel (v k r c₁ u w d g : ℝ) : ℝ :=
  v*k*(4*u + w - r/2*d) - c₁*g

/-- Propagate both potential bounds, the dot product bound and one
pull bound. This isolates the effect of errors in the cache. Coefficients
are held fixed and rounding in this final linear combination is separate. -/
theorem channel_error (v k r c₁ u w d g u' w' d' g' U W D G : ℝ)
    (hu : |u'-u| ≤ U) (hw : |w'-w| ≤ W) (hd : |d'-d| ≤ D) (hg : |g'-g| ≤ G) :
    |channel v k r c₁ u' w' d' g' - channel v k r c₁ u w d g| ≤
      |v*k| * (4*U + W + |r/2| * D) + |c₁| * G := by
  have inner : |4*(u'-u) + (w'-w) + -(r/2*(d'-d))| ≤ 4*U + W + |r/2| * D := by
    refine (abs_add_le _ _).trans (add_le_add ?_ ?_)
    · refine (abs_add_le _ _).trans (add_le_add ?_ hw)
      rw [abs_mul, abs_of_nonneg (by norm_num : (0:ℝ) ≤ 4)]
      exact mul_le_mul_of_nonneg_left hu (by norm_num)
    · rw [abs_neg, abs_mul]
      exact mul_le_mul_of_nonneg_left hd (abs_nonneg _)
  rw [show channel v k r c₁ u' w' d' g' - channel v k r c₁ u w d g =
    v*k*(4*(u'-u) + (w'-w) + -(r/2*(d'-d))) + -(c₁*(g'-g)) by unfold channel; ring]
  refine (abs_add_le _ _).trans (add_le_add ?_ ?_)
  · rw [abs_mul]
    exact mul_le_mul_of_nonneg_left inner (abs_nonneg _)
  · rw [abs_neg, abs_mul]
    exact mul_le_mul_of_nonneg_left hg (abs_nonneg _)

/-- Error in one body's acceleration component due to all the caches.
For each b, channel_error supplies the bound E b. The term base b is
independent of the caches. Use scale = 1 for the isolated correction
or 1/c² with the Newtonian component A. The remaining error η has to
cover coefficient formation, accumulation and the final arithmetic. -/
theorem body_error {n : ℕ} (a : Fin n) (base ideal cached E : Fin n → ℝ)
    (A scale out η : ℝ)
    (hc : ∀ b ∈ univ.erase a, |cached b - ideal b| ≤ E b)
    (hr : |out - (A + scale * ∑ b ∈ univ.erase a, (base b + cached b))| ≤ η) :
    |out - (A + scale * ∑ b ∈ univ.erase a, (base b + ideal b))| ≤
      η + |scale| * ∑ b ∈ univ.erase a, E b := by
  refine (abs_sub_le _ _ _).trans (add_le_add hr ?_)
  rw [add_sub_add_left_eq_sub, ← mul_sub, abs_mul, ← sum_sub_distrib]
  apply mul_le_mul_of_nonneg_left _ (abs_nonneg _)
  simp only [add_sub_add_left_eq_sub]
  exact (abs_sum_le_sum_abs _ _).trans (sum_le_sum hc)

end SRKitChecks.EIH
