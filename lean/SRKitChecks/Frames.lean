/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.SpecialFunctions.Trigonometric.DerivHyp

/-!
# The frames of a traveller who changes velocity

`labs/parts/frames.js`, along one line with `c = 1`.

The traveller is at the event `(t, x)` with rapidity `φ` at the proper time `τ`, and the event at distance `X` by
their now is `(t + X sinh φ, x + X cosh φ)`. On an even pull `g` the rapidity is `φ₀ + g τ`.
-/

namespace SRKitChecks.Frames

open Real

/-! ### The nows, one on another -/

/-- **All the nows of an even pull go through one event**, `1/g` behind the traveller, and an event at distance `X` is
`1/g + X` from there along the now. `nows` finds an event by this. -/
theorem now_about_pivot {g : ℝ} (hg : g ≠ 0) (t x φ X : ℝ) :
    t + X * sinh φ = (t - sinh φ / g) + (1 / g + X) * sinh φ ∧
      x + X * cosh φ = (x - cosh φ / g) + (1 / g + X) * cosh φ := by
  constructor <;> field_simp <;> ring

/-- That event stays where it is while the pull lasts. -/
theorem pivot_fixed {g : ℝ} (hg : g ≠ 0) (t₀ x₀ φ₀ φ : ℝ) :
    (t₀ + (sinh φ - sinh φ₀) / g) - sinh φ / g = t₀ - sinh φ₀ / g ∧
      (x₀ + (cosh φ - cosh φ₀) / g) - cosh φ / g = x₀ - cosh φ₀ / g := by
  constructor <;> field_simp <;> ring

/-- **Which now an event is on, and how far along it.** Seen from where the nows cross, the event `(T, Y)` is on the now
whose slope is `T/Y`, at the distance that the interval says. -/
theorem now_of_event {R φ T Y : ℝ} (hR : R ≠ 0) (hT : T = R * sinh φ) (hY : Y = R * cosh φ) :
    tanh φ = T / Y ∧ R ^ 2 = Y ^ 2 - T ^ 2 := by
  subst hT hY
  refine ⟨?_, ?_⟩
  · rw [tanh_eq_sinh_div_cosh, mul_div_mul_left _ _ hR]
  · have := cosh_sq φ
    rw [mul_pow, mul_pow, this]; ring

/-- **The area that the map keeps is `1 + g X`**: its four derivatives by the traveller's time and by the distance, and their
determinant. So the nows run forwards where `1 + g X > 0` and backwards beyond the event in which they cross. -/
theorem nows_jacobian {g : ℝ} (hg : g ≠ 0) (t₀ x₀ φ₀ τ X : ℝ) :
    HasDerivAt (fun s => t₀ + (sinh (φ₀ + g * s) - sinh φ₀) / g + X * sinh (φ₀ + g * s))
        ((1 + g * X) * cosh (φ₀ + g * τ)) τ ∧
      HasDerivAt (fun s => x₀ + (cosh (φ₀ + g * s) - cosh φ₀) / g + X * cosh (φ₀ + g * s))
        ((1 + g * X) * sinh (φ₀ + g * τ)) τ ∧
      ((1 + g * X) * cosh (φ₀ + g * τ)) * cosh (φ₀ + g * τ) -
        ((1 + g * X) * sinh (φ₀ + g * τ)) * sinh (φ₀ + g * τ) = 1 + g * X := by
  have hφ : HasDerivAt (fun s => φ₀ + g * s) g τ := by
    simpa using ((hasDerivAt_id τ).const_mul g).const_add φ₀
  have hs := hφ.sinh
  have hc := hφ.cosh
  refine ⟨?_, ?_, ?_⟩
  · refine ((((hs.sub_const (sinh φ₀)).div_const g).const_add t₀).add (hs.const_mul X)).congr_deriv ?_
    field_simp
  · refine ((((hc.sub_const (cosh φ₀)).div_const g).const_add x₀).add (hc.const_mul X)).congr_deriv ?_
    field_simp
  · have := cosh_sq (φ₀ + g * τ)
    linear_combination (1 + g * X) * this

/-- **The years of home that the nows pass over in a turn at once** at the distance `x`, from the speed `tanh φ` to as much the
other way: `2 v x`. The now of `(t, x)` meets home, at place 0, at the time `t − x tanh φ`. -/
theorem years_in_the_turn (t x φ : ℝ) :
    (t - x * tanh (-φ)) - (t - x * tanh φ) = 2 * tanh φ * x := by
  rw [tanh_neg]; ring

/-! ### Radar -/

/-- **Radar puts no two events in one place.** `f` is the traveller's time at which light that goes right, and so keeps
`u = t − x`, is where they are, and `h` the same for `w = t + x` and light that goes left. Both only grow. -/
theorem radar_injective {f h : ℝ → ℝ} (hf : StrictMono f) (hh : StrictMono h) :
    Function.Injective fun e : ℝ × ℝ => ((f e.1 + h e.2) / 2, (h e.2 - f e.1) / 2) := by
  rintro ⟨u, w⟩ ⟨u', w'⟩ he
  simp only [Prod.mk.injEq] at he
  obtain ⟨h1, h2⟩ := he
  exact Prod.ext (hf.injective (by linarith)) (hh.injective (by linarith))

/-- The pictures on the way to it are of the same kind, so there too no two events meet and light goes at 45°. -/
theorem on_the_way {f : ℝ → ℝ} (hf : StrictMono f) {s a b : ℝ} (h0 : 0 ≤ s) (h1 : s ≤ 1) (ha : 0 < a) (hb : 0 < b) :
    StrictMono fun u => (1 - s) * (a * u) + s * (b * f u) := by
  intro u u' h
  have h2 := hf h
  rcases h0.eq_or_lt with rfl | hs
  · simpa using mul_lt_mul_of_pos_left h ha
  · have h3 : s * (b * f u) < s * (b * f u') := by gcongr
    have h4 : (1 - s) * (a * u) ≤ (1 - s) * (a * u') := by
      have : 0 ≤ 1 - s := by linarith
      gcongr
    simp only
    linarith

end SRKitChecks.Frames
