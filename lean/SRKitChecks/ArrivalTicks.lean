/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.Normed.Group.Basic
import Mathlib.Algebra.Order.Floor.Ring
import Mathlib.Analysis.Real.Sqrt
import Mathlib.Tactic.LinearCombination
import Mathlib.Tactic.FieldSimp

/-!
# Which tick a signal arrives on (`srkit-log/exact.rs`, `arrival_tick`)

An event may happen between two ticks. The fix keeps its time to
`2⁻²⁹` of a tick, rounded up; before, it was moved down to a whole tick, so its light could be shown a tick early.

Units: one tick, and the distance light covers in one tick. The integer check itself is `ExactClock.lean`.
-/

namespace SRKitChecks.ArrivalTicks

/-- **The first tick for a receiver at rest.** Light leaves at `E + a` (`a` the part of a tick) and travels for
`D + b`. The first tick at or after its arrival is `E + D + ⌈a + b⌉`. -/
theorem firstTick (E D : ℤ) (a b : ℝ) :
    IsLeast {n : ℤ | (E + a) + (D + b) ≤ n} (E + D + ⌈a + b⌉) := by
  constructor
  · have := Int.le_ceil (a + b)
    simp only [Set.mem_ofPred_eq]; push_cast; linarith
  · intro n hn
    simp only [Set.mem_ofPred_eq] at hn
    have : ⌈a + b⌉ ≤ n - E - D := Int.ceil_le.mpr (by push_cast; linarith)
    linarith

/-- Dropping `a`, as before the fix, gives `E + D + ⌈b⌉`. For `0 < a < 1` and `0 ≤ b < 1` that is a tick too
early exactly when `b = 0` or `a + b > 1`, and right otherwise. -/
theorem old_early_iff {a b : ℝ} (ha0 : 0 < a) (ha1 : a < 1) (hb0 : 0 ≤ b) (hb1 : b < 1) :
    ⌈a + b⌉ = ⌈b⌉ + 1 ↔ b = 0 ∨ 1 < a + b := by
  rcases hb0.eq_or_lt with h | h
  · subst h
    have : ⌈a⌉ = 1 := Int.ceil_eq_iff.mpr ⟨by push_cast; linarith, by push_cast; linarith⟩
    simp [this]
  · have h1 : ⌈b⌉ = 1 := Int.ceil_eq_iff.mpr ⟨by push_cast; linarith, by push_cast; linarith⟩
    rw [h1, or_iff_right h.ne', Int.ceil_eq_iff]
    push_cast
    constructor
    · rintro ⟨h2, _⟩; linarith
    · intro h2; constructor <;> linarith

variable {V : Type*} [NormedAddCommGroup V] {x : ℝ → V} {β : ℝ} {s : V}

/-- **How far a later emission moves the arrival**, for a receiver no faster than `β < 1`: a delay `δ` at the
source is at most `δ/(1 − β)` at the receiver, and never makes the arrival earlier. -/
theorem arrival_delay (hβ : β < 1) (hx : ∀ t u, ‖x t - x u‖ ≤ β * |t - u|) {e e' t t' : ℝ} (hee : e ≤ e')
    (h : ‖x t - s‖ = t - e) (h' : ‖x t' - s‖ = t' - e') :
    t ≤ t' ∧ t' - t ≤ (e' - e) / (1 - β) := by
  have h1 : 0 < 1 - β := by linarith
  have key := hx t' t
  have tri1 : ‖x t' - s‖ ≤ ‖x t' - x t‖ + ‖x t - s‖ := by
    simpa using norm_add_le (x t' - x t) (x t - s)
  have tri2 : ‖x t - s‖ ≤ ‖x t' - x t‖ + ‖x t' - s‖ := by
    have := norm_add_le (x t - x t') (x t' - s)
    rwa [sub_add_sub_cancel, norm_sub_rev (x t) (x t')] at this
  have hle : t ≤ t' := by
    by_contra hc
    push Not at hc
    rw [abs_of_neg (by linarith)] at key
    nlinarith
  refine ⟨hle, ?_⟩
  rw [abs_of_nonneg (by linarith)] at key
  rw [le_div_iff₀ h1]
  nlinarith

/-- **In ticks.** Moving an emission by less than a tick moves the first tick of arrival by at most
`⌈1/(1 − β)⌉`: one for a receiver at rest, about `2γ²` for one running away fast. -/
theorem tick_delay (hβ : β < 1) (hx : ∀ t u, ‖x t - x u‖ ≤ β * |t - u|) {e e' t t' : ℝ}
    (hee : e ≤ e') (h1 : e' - e ≤ 1) (h : ‖x t - s‖ = t - e) (h' : ‖x t' - s‖ = t' - e') :
    ⌈t⌉ ≤ ⌈t'⌉ ∧ ⌈t'⌉ ≤ ⌈t⌉ + ⌈1 / (1 - β)⌉ := by
  obtain ⟨hle, hd⟩ := arrival_delay hβ hx hee h h'
  refine ⟨Int.ceil_mono hle, Int.ceil_le.mpr ?_⟩
  have h2 : 0 < 1 - β := by linarith
  have h3 : (e' - e) / (1 - β) ≤ 1 / (1 - β) := div_le_div_of_nonneg_right h1 h2.le
  have := Int.le_ceil t
  have := Int.le_ceil (1 / (1 - β))
  push_cast; linarith

/-- The bound is reached: a receiver receding from the source at exactly `β`, straight away from it, sees a
delay `δ` stretched to `δ/(1 − β)`. -/
theorem delay_receding (hβ : β < 1) {d e e' t t' : ℝ} (h : d + β * t = t - e) (h' : d + β * t' = t' - e') :
    t' - t = (e' - e) / (1 - β) := by
  rw [eq_div_iff (by linarith)]; linarith

/-- **The fix is never early**, and it is late only when the true arrival falls within `δ/(1 − β)` before a
tick, where `δ = 2⁻²⁹` is the rounding of the emission. (At rest that is 1.9 ps for a 1 ms tick; the
`1/(1 − β)` is for a receiver running away.) Positions are taken as given here: the kit also rounds them to its
metre grid. -/
theorem fix_never_early (hβ : β < 1) (hx : ∀ t u, ‖x t - x u‖ ≤ β * |t - u|) {e e' t t' δ : ℝ}
    (hee : e ≤ e') (hδ : e' - e ≤ δ) (h : ‖x t - s‖ = t - e) (h' : ‖x t' - s‖ = t' - e') :
    ⌈t⌉ ≤ ⌈t'⌉ ∧ (⌈t⌉ < ⌈t'⌉ → (⌈t⌉ : ℝ) - δ / (1 - β) < t) := by
  obtain ⟨hle, hd⟩ := arrival_delay hβ hx hee h h'
  refine ⟨Int.ceil_mono hle, fun hlt => ?_⟩
  have h2 : 0 < 1 - β := by linarith
  have h3 : (e' - e) / (1 - β) ≤ δ / (1 - β) := div_le_div_of_nonneg_right hδ h2.le
  have h4 : (⌈t⌉ : ℝ) < t' := Int.lt_ceil.mp hlt
  linarith

end SRKitChecks.ArrivalTicks
