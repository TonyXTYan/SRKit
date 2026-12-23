/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.SpecialFunctions.Trigonometric.InverseDeriv
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Bounds
import Mathlib.Analysis.SpecialFunctions.Integrals.Basic
import Mathlib.Analysis.SpecialFunctions.Log.Basic
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus

/-!
# Pieces the other files leave out

`rapidity_of_speed` (`kinematics.rs`), `thomas_precession_per_lap` (`orbit.rs`) and `eih_corrections` (`srkit-gravity/nbody.rs`).
-/

namespace SRKitChecks.Gaps

open Real Finset

/-! ### Rapidity, and Thomas's turn -/

/-- **`rapidity_of_speed`** is the one rapidity with that speed -/
theorem rapidity_unique {β : ℝ} (h1 : -1 < β) (h2 : β < 1) (φ : ℝ) :
    tanh φ = β ↔ φ = log ((1 + β) / (1 - β)) / 2 := by
  have p1 : 0 < 1 + β := by linarith
  have p2 : 0 < 1 - β := by linarith
  have hc := cosh_pos φ
  have key : tanh φ = β ↔ exp φ ^ 2 * (1 - β) = 1 + β := by
    rw [tanh_eq_sinh_div_cosh, div_eq_iff hc.ne', sinh_eq, cosh_eq, exp_neg]
    have := exp_pos φ
    field_simp
    constructor <;> intro h <;> linarith
  rw [key, eq_div_iff two_ne_zero, ← exp_injective.eq_iff (a := φ * 2), exp_log (by positivity), eq_div_iff p2.ne',
    show φ * 2 = φ + φ by ring, exp_add, ← sq]

/-- **`thomas_precession_per_lap`**: carried round a circle at speed `β`, angular rate `ω`, a gyroscope obeys
`dS/dt = u (A·S)/γ` (Fermi and Walker). In the frame of the outward direction and the direction of flight that is
solved by turning backwards at `γω`: with `ψ = γωt`, `S = cos ψ (0, r̂) − sin ψ (γβ, γφ̂)`. After a lap the frame has turned
by `2π` and `S` by `−2πγ` against it, `−2π(γ − 1)` in all. `T, X, Y` are its components. -/
theorem thomas_turns {γ β ω : ℝ} (h : γ ^ 2 * (1 - β ^ 2) = 1) (t : ℝ) :
    let T := fun t => -(sin (γ * ω * t) * (γ * β))
    let X := fun t => cos (γ * ω * t) * cos (ω * t) + sin (γ * ω * t) * γ * sin (ω * t)
    let Y := fun t => cos (γ * ω * t) * sin (ω * t) - sin (γ * ω * t) * γ * cos (ω * t)
    -- the proper acceleration `γ² β ω`, towards the centre, dotted with `S`
    let AS := -(γ ^ 2 * β * ω) * (cos (ω * t) * X t + sin (ω * t) * Y t)
    HasDerivAt T (AS * 1) t ∧ HasDerivAt X (AS * (-(β * sin (ω * t)))) t ∧ HasDerivAt Y (AS * (β * cos (ω * t))) t := by
  intro T X Y AS
  have hl : ∀ k : ℝ, HasDerivAt (fun t : ℝ => k * t) k t := fun k => by simpa using (hasDerivAt_id' t).const_mul k
  have s1 := (hl (γ * ω)).sin; have c1 := (hl (γ * ω)).cos
  have s2 := (hl ω).sin; have c2 := (hl ω).cos
  have hAS : AS = -(γ ^ 2 * β * ω) * cos (γ * ω * t) := by
    simp only [AS, X, Y]; linear_combination (-(γ ^ 2 * β * ω) * cos (γ * ω * t)) * sin_sq_add_cos_sq (ω * t)
  rw [hAS]
  refine ⟨((s1.mul_const (γ * β)).neg).congr_deriv (by ring), ?_, ?_⟩
  · refine ((c1.mul c2).add ((s1.mul_const γ).mul s2)).congr_deriv ?_
    linear_combination (ω * cos (γ * ω * t) * sin (ω * t)) * h
  · refine ((c1.mul s2).sub ((s1.mul_const γ).mul c2)).congr_deriv ?_
    linear_combination (-(ω * cos (γ * ω * t) * cos (ω * t))) * h

/-! ### `eih_corrections`: the three-body sums without a third loop -/

/-- **A sum over the bodies other than `a` and `b` is the whole sum less two terms.** With `F c = 0` for the excluded
ones built in: `Σ_{c≠a,b} F c = Σ_{c≠a} F c − F b`. This is each of the four rewritings in the code (`U_a`, `U_b` and `F_b`),
so its `O(N²)` loop computes Poisson and Will's equation (9.127) with its three-body sums. -/
theorem third_body {ι M : Type*} [Fintype ι] [DecidableEq ι] [AddCommGroup M] (F : ι → M) {a b : ι} (h : a ≠ b) :
    ∑ c ∈ univ.filter (fun c => c ≠ a ∧ c ≠ b), F c = ∑ c ∈ univ.filter (· ≠ a), F c - F b := by
  have : univ.filter (fun c => c ≠ a) = insert b (univ.filter (fun c => c ≠ a ∧ c ≠ b)) := by
    ext c; simp only [mem_filter, mem_univ, true_and, mem_insert]
    by_cases hc : c = b <;> simp [hc, h.symm]
  rw [this, sum_insert (by simp)]; abel

end SRKitChecks.Gaps
