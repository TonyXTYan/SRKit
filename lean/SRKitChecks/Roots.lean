/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Topology.Order.IntermediateValue
import Mathlib.Topology.Instances.Real.Lemmas
import Mathlib.Analysis.SpecialFunctions.Sqrt

/-!
# Bisection, clipping, and the first tick at or after a time

`srkit-core/roots.rs` (`bisect`), `srkit-edu/geometry.rs`, `srkit-log/exact.rs`. GRKit's proofs import the bisection from here.
-/

namespace SRKitChecks.Roots

open Real

/-! ### Bisection -/

/-- One step of `bisect`: keep the half whose ends the test tells apart -/
noncomputable def half (p : ℝ → Prop) [DecidablePred p] (I : ℝ × ℝ) : ℝ × ℝ :=
  if p ((I.1 + I.2) / 2) then ((I.1 + I.2) / 2, I.2) else (I.1, (I.1 + I.2) / 2)

/-- `bisect`: the test holds at the lower end and fails at the upper one after any number of steps, the bracket only
shrinks, and its width halves each time. -/
theorem bisect_bracket (p : ℝ → Prop) [DecidablePred p] {lo hi : ℝ} (h : lo ≤ hi) (h1 : p lo) (h2 : ¬ p hi) (n : ℕ) :
    let I := (half p)^[n] (lo, hi)
    p I.1 ∧ ¬ p I.2 ∧ lo ≤ I.1 ∧ I.2 ≤ hi ∧ I.2 - I.1 = (hi - lo) / 2 ^ n := by
  induction n with
  | zero => simp [h1, h2]
  | succ n ih =>
    simp only [Function.iterate_succ_apply'] at ih ⊢
    obtain ⟨a, b, c, d, e⟩ := ih
    have hw : 0 ≤ (hi - lo) / 2 ^ n := by have : 0 ≤ hi - lo := by linarith
                                          positivity
    generalize (half p)^[n] (lo, hi) = I at *
    rw [half]
    split_ifs with hp
    · exact ⟨hp, b, by dsimp only; linarith, d, by dsimp only; rw [pow_succ, ← div_div, ← e]; ring⟩
    · exact ⟨a, hp, c, by dsimp only; linarith, by dsimp only; rw [pow_succ, ← div_div, ← e]; ring⟩

/-- With a continuous function whose sign the test reads, a root is in the bracket, so the midpoint is within half
its width of one. -/
theorem bisect_root {f : ℝ → ℝ} {a b : ℝ} (hab : a ≤ b) (hf : ContinuousOn f (Set.Icc a b)) (ha : f a ≤ 0)
    (hb : 0 ≤ f b) : ∃ r ∈ Set.Icc a b, f r = 0 ∧ |(a + b) / 2 - r| ≤ (b - a) / 2 := by
  obtain ⟨r, hr, h0⟩ := intermediate_value_Icc hab hf ⟨ha, hb⟩
  exact ⟨r, hr, h0, by rw [abs_le]; constructor <;> linarith [hr.1, hr.2]⟩

/-! ### Clipping (`srkit-edu/geometry.rs`) -/

/-- `clip`, one axis: `p + u d` is within `[lo, hi]` exactly between the two crossings; the axes' ranges intersect. -/
theorem clip_axis {p d lo hi u : ℝ} (hd : d ≠ 0) (h : lo ≤ hi) :
    (lo ≤ p + u * d ∧ p + u * d ≤ hi) ↔
      min ((lo - p) / d) ((hi - p) / d) ≤ u ∧ u ≤ max ((lo - p) / d) ((hi - p) / d) := by
  rcases hd.lt_or_gt with h0 | h0
  · have hle : (hi - p) / d ≤ (lo - p) / d := by rw [div_le_div_right_of_neg h0]; linarith
    rw [min_eq_right hle, max_eq_left hle, div_le_iff_of_neg h0, le_div_iff_of_neg h0]
    constructor <;> rintro ⟨a, b⟩ <;> constructor <;> linarith
  · have hle : (lo - p) / d ≤ (hi - p) / d := by rw [div_le_div_iff_of_pos_right h0]; linarith
    rw [min_eq_left hle, max_eq_right hle, div_le_iff₀ h0, le_div_iff₀ h0]
    constructor <;> rintro ⟨a, b⟩ <;> constructor <;> linarith

/-! ### Ticks (`srkit-log/exact.rs`) -/

/-- `tick_at`: the first tick at or after `t`, ticks being `δ` apart. -/
theorem tick_at {δ : ℝ} (hδ : 0 < δ) (t₀ t : ℝ) (n : ℤ) : ⌈(t - t₀) / δ⌉ ≤ n ↔ t ≤ t₀ + n * δ := by
  rw [Int.ceil_le, div_le_iff₀ hδ]; constructor <;> intro h <;> linarith

end SRKitChecks.Roots
