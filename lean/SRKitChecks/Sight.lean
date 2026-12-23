/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Observers
import SRKitChecks.LightCone
import SRKitChecks.Searches

/-!
# Points of a moving body as seen, and rest clocks (SRKit)

`srkit-core`'s `body.rs` (`RigidBody::seen`, `InertialView::seen`) and `Hyperbolic::pivot`, and the search in
`srkit-gravity/moving.rs` (`rest_state`).
-/

namespace SRKitChecks.Sight

open Real

variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

/-! ### `seen` -/

/-- **An inertial point**: it passes `p` at the observer's own time `T` and moves at `v`. The event of its line on the
past light cone of `(T, xₑ)` is the one a time `u = light_meets_line(…)` earlier, and no other. -/
theorem seen_inertial (T : ℝ) (xe p : V) {v : V} (hv : ‖v‖ < 1) (t : ℝ) :
    (t ≤ T ∧ ‖xe - (p + (t - T) • v)‖ = T - t) ↔
      t = T - LightCone.lightMeetsLine (‖xe - p‖ ^ 2) (inner ℝ (xe - p) v) (‖v‖ ^ 2) := by
  have : xe - (p + (t - T) • v) = (xe - p) + (T - t) • v := by
    rw [show t - T = -(T - t) by ring, neg_smul]; abel
  rw [this, ← sub_nonneg, LightCone.lightMeetsLine_iff _ hv]
  constructor <;> intro h <;> linarith

omit [InnerProductSpace ℝ V] in
/-- **A Born point's three pieces**: before the burn, on the hyperbola, after it. `g(t) = T − t − ‖xₑ − x(t)‖` falls along
any worldline slower than light, so its signs at the two junctions say which piece the light left from. -/
theorem seen_piece {x : ℝ → V} (slow : ∀ s t, s < t → ‖x t - x s‖ < t - s) (T : ℝ) (xe : V) {t ta tb : ℝ}
    (ht : T - t - ‖xe - x t‖ = 0) :
    (T - ta - ‖xe - x ta‖ < 0 ↔ t < ta) ∧ (0 < T - tb - ‖xe - x tb‖ ↔ tb < t) := by
  have anti : StrictAnti fun t => T - t - ‖xe - x t‖ := fun s t h => by
    have := slow s t h
    have h2 : ‖xe - x s‖ ≤ ‖xe - x t‖ + ‖x t - x s‖ := by
      have := norm_add_le (xe - x t) (x t - x s); rwa [sub_add_sub_cancel] at this
    simp only; linarith
  refine ⟨?_, ?_⟩
  · rw [← ht]; exact anti.lt_iff_gt (a := ta) (b := t)
  · rw [← ht]; exact anti.lt_iff_gt (a := t) (b := tb)

/-! ### `pivot` -/

/-- **`pivot`**: seen from `(t₀ − sinh φ₀/α, x₀ − n cosh φ₀/α)` a ship under constant thrust is at `(sinh φ, n cosh φ)/α`,
and light from an event reaches it at some time exactly when the event is on the near side of the light-like plane
through that point. -/
theorem pivot_spec {n x₀ : V} (hn : ‖n‖ = 1) {α : ℝ} (hα : 0 < α) (t₀ φ₀ T : ℝ) (y : V) :
    let x := fun φ => x₀ + ((cosh φ - cosh φ₀) / α) • n
    let t := fun φ => t₀ + (sinh φ - sinh φ₀) / α
    let tp := t₀ - sinh φ₀ / α
    let xp := x₀ - (cosh φ₀ / α) • n
    (∀ φ, t φ - tp = sinh φ / α ∧ x φ - xp = (cosh φ / α) • n) ∧
      ((∃ φ, ‖x φ - y‖ = t φ - T) ↔ T - tp < inner ℝ n (y - xp)) := by
  intro x t tp xp
  have h : ∀ φ, t φ - tp = sinh φ / α ∧ x φ - xp = (cosh φ / α) • n := fun φ => by
    simp only [x, t, tp, xp]
    refine ⟨by ring, ?_⟩
    rw [sub_div, sub_smul]; abel
  refine ⟨h, ?_⟩
  rw [← sub_pos, ← Observers.canSignal_iff hn (one_div_pos.2 hα) (T - tp) (y := y - xp)]
  refine exists_congr fun φ => ?_
  have e1 : (1 / α * cosh φ) • n - (y - xp) = x φ - y := by
    rw [one_div_mul_eq_div, ← (h φ).2]; abel
  have e2 : 1 / α * sinh φ - (T - tp) = t φ - T := by rw [one_div_mul_eq_div, ← (h φ).1]; ring
  rw [e1, e2]

/-! ### `rest_state` -/

/-- **The search for a body's rest time.** In a frame moving at `W` the body's clock-time `s` in the system's rest frame
is world time `γ(s + W·x(s))`. If `|W·x'| ≤ 1/5` along the path, every step of the search halves the error, so its 100
steps are enough. Nearer 1 it can fail as `roots::newton` does. -/
theorem rest_time {x x' : ℝ → V} (hx : ∀ s, HasDerivAt x (x' s) s) (W : V) {γ T r : ℝ} (hγ : 0 < γ)
    (slow : ∀ s, |inner ℝ W (x' s)| ≤ 1 / 5) (hr : γ * (r + inner ℝ W (x r)) = T) :
    Searches.Rising (fun s => γ * (s + inner ℝ W (x s)) - T) (fun s => γ * (1 + inner ℝ W (x' s))) (γ * (4 / 5)) (γ * (6 / 5)) r ∧
      ∀ {a b t : ℝ}, a ≤ r → r ≤ b → t ≠ r → (t = a ∧ t ≤ r ∨ t = b ∧ r < t) →
        |Searches.next (fun s => γ * (s + inner ℝ W (x s)) - T) (fun s => γ * (1 + inner ℝ W (x' s))) a b t - r| ≤ |t - r| / 2 := by
  have h : Searches.Rising (fun s => γ * (s + inner ℝ W (x s)) - T) (fun s => γ * (1 + inner ℝ W (x' s))) (γ * (4 / 5)) (γ * (6 / 5)) r := by
    refine ⟨by positivity, fun s => ?_, fun s => ?_, fun s => ?_, by simp only [hr, sub_self]⟩
    · have h1 : HasDerivAt (fun s => inner ℝ W (x s)) (inner ℝ W (x' s)) s := by
        simpa using (hasDerivAt_const s W).inner ℝ (hx s)
      exact (((hasDerivAt_id' s).add h1).const_mul γ).sub_const T
    · exact mul_le_mul_of_nonneg_left (by linarith [(abs_le.1 (slow s)).1]) hγ.le
    · exact mul_le_mul_of_nonneg_left (by linarith [(abs_le.1 (slow s)).2]) hγ.le
  exact ⟨h, fun h1 h2 h3 h4 => h.halves (by linarith) h1 h2 h3 h4⟩

end SRKitChecks.Sight
