/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.InnerProductSpace.Calculus
import Mathlib.Analysis.Calculus.MeanValue
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Deriv
import Mathlib.Analysis.SpecialFunctions.Trigonometric.DerivHyp
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Arctan
import Mathlib.Tactic.LinearCombination

/-!
# Kepler orbits (`srkit-gravity/kepler.rs`, `srkit-core/kepler.rs`)

`propagate` moves a body along its orbit in one step with the universal variable `χ`, `dt = (r/√μ) dχ`. With
`α = 2/r₀ − v₀²/μ` the code needs the functions

    U₁ = χ (1 − z S),   U₂ = χ² C,   U₃ = χ³ S,   z = α χ²   (C, S the Stumpff functions).

Only four facts about them matter: each is the derivative of the next, and `U₁' = 1 − α U₂`. `Universal` records
these; `universal_ellipse`, `universal_hyperbola` and `universal_parabola` check that the code's closed
forms have them on all three branches. Then `propagate_solves` says that the answer obeys `ẍ = −μ x/r³`.
-/

namespace SRKitChecks.Kepler

open Real

/-! ### The universal functions -/

structure Universal (α : ℝ) (U₁ U₂ U₃ : ℝ → ℝ) : Prop where
  d1 : ∀ χ, HasDerivAt U₁ (1 - α * U₂ χ) χ
  d2 : ∀ χ, HasDerivAt U₂ (U₁ χ) χ
  d3 : ∀ χ, HasDerivAt U₃ (U₂ χ) χ
  z1 : U₁ 0 = 0
  z2 : U₂ 0 = 0
  z3 : U₃ 0 = 0

/-- `stumpff` for `z > 0`: `1 − cos`, written `2 sin²(s/2)`. -/
theorem universal_ellipse {s : ℝ} (hs : s ≠ 0) :
    Universal (s ^ 2) (fun χ => sin (s * χ) / s) (fun χ => 2 * sin (1 / 2 * (s * χ)) ^ 2 / s ^ 2)
      (fun χ => (s * χ - sin (s * χ)) / s ^ 3) := by
  have h : ∀ χ, HasDerivAt (fun χ => s * χ) s χ := fun χ => by simpa using (hasDerivAt_id' χ).const_mul s
  have hh : ∀ χ, HasDerivAt (fun χ => 1 / 2 * (s * χ)) (1 / 2 * s) χ := fun χ => (h χ).const_mul _
  have c2 : ∀ y : ℝ, cos y = 1 - 2 * sin (1 / 2 * y) ^ 2 := fun y => by
    rw [show cos y = cos (2 * (1 / 2 * y)) by ring_nf, cos_two_mul, cos_sq']; ring
  have s2 : ∀ y : ℝ, sin y = 2 * sin (1 / 2 * y) * cos (1 / 2 * y) := fun y => by
    rw [← sin_two_mul]; ring_nf
  refine ⟨fun χ => ?_, fun χ => ?_, fun χ => ?_, by simp, by simp, by simp⟩
  · refine ((h χ).sin.div_const s).congr_deriv ?_
    rw [c2 (s * χ)]; field_simp
  · refine ((((hh χ).sin.fun_pow 2).const_mul 2).div_const (s ^ 2)).congr_deriv ?_
    rw [s2 (s * χ)]; push_cast; field_simp
  · refine (((h χ).sub (h χ).sin).div_const (s ^ 3)).congr_deriv ?_
    rw [c2 (s * χ)]; field_simp; ring

/-- `stumpff` for `z < 0`. -/
theorem universal_hyperbola {s : ℝ} (hs : s ≠ 0) :
    Universal (-s ^ 2) (fun χ => sinh (s * χ) / s) (fun χ => 2 * sinh (1 / 2 * (s * χ)) ^ 2 / s ^ 2)
      (fun χ => (sinh (s * χ) - s * χ) / s ^ 3) := by
  have h : ∀ χ, HasDerivAt (fun χ => s * χ) s χ := fun χ => by simpa using (hasDerivAt_id' χ).const_mul s
  have hh : ∀ χ, HasDerivAt (fun χ => 1 / 2 * (s * χ)) (1 / 2 * s) χ := fun χ => (h χ).const_mul _
  have c2 : ∀ y : ℝ, cosh y = 1 + 2 * sinh (1 / 2 * y) ^ 2 := fun y => by
    rw [show cosh y = cosh (2 * (1 / 2 * y)) by ring_nf, cosh_two_mul, cosh_sq]; ring
  have s2 : ∀ y : ℝ, sinh y = 2 * sinh (1 / 2 * y) * cosh (1 / 2 * y) := fun y => by
    rw [← sinh_two_mul]; ring_nf
  refine ⟨fun χ => ?_, fun χ => ?_, fun χ => ?_, by simp, by simp, by simp⟩
  · refine ((h χ).sinh.div_const s).congr_deriv ?_
    rw [c2 (s * χ)]; field_simp; ring
  · refine ((((hh χ).sinh.fun_pow 2).const_mul 2).div_const (s ^ 2)).congr_deriv ?_
    rw [s2 (s * χ)]; push_cast; field_simp
  · refine (((h χ).sinh.sub (h χ)).div_const (s ^ 3)).congr_deriv ?_
    rw [c2 (s * χ)]; field_simp; ring

/-- `z = 0`: `C = 1/2`, `S = 1/6`. -/
theorem universal_parabola :
    Universal 0 (fun χ => χ) (fun χ => χ ^ 2 / 2) (fun χ => χ ^ 3 / 6) := by
  refine ⟨fun χ => by simpa using hasDerivAt_id' χ, fun χ => ?_, fun χ => ?_, by simp, by simp, by simp⟩
  · exact ((hasDerivAt_pow 2 χ).div_const 2).congr_deriv (by push_cast; ring)
  · exact ((hasDerivAt_pow 3 χ).div_const 6).congr_deriv (by push_cast; ring)

namespace Universal
variable {α : ℝ} {U₁ U₂ U₃ : ℝ → ℝ} (h : Universal α U₁ U₂ U₃)
include h

lemma const_of_deriv_zero {f : ℝ → ℝ} (hf : ∀ χ, HasDerivAt f 0 χ) (χ : ℝ) : f χ = f 0 :=
  is_const_of_deriv_eq_zero (fun x => (hf x).differentiableAt) (fun x => (hf x).deriv) χ 0

/-- `U₁ = χ − α U₃` -/
theorem u1_eq (χ : ℝ) : U₁ χ = χ - α * U₃ χ := by
  have hd : ∀ χ, HasDerivAt (fun χ => U₁ χ - (χ - α * U₃ χ)) 0 χ := fun χ =>
    ((h.d1 χ).sub ((hasDerivAt_id' χ).sub ((h.d3 χ).const_mul α))).congr_deriv (by ring)
  have := h.const_of_deriv_zero hd χ
  simp only [h.z1, h.z3] at this; linarith

/-- `U₁² = U₂ (2 − α U₂)`: the half-angle identity on every branch. -/
theorem u1_sq (χ : ℝ) : U₁ χ ^ 2 = U₂ χ * (2 - α * U₂ χ) := by
  have hd : ∀ χ, HasDerivAt (fun χ => U₁ χ ^ 2 - U₂ χ * (2 - α * U₂ χ)) 0 χ := fun χ =>
    (((h.d1 χ).fun_pow 2).sub ((h.d2 χ).mul (((h.d2 χ).const_mul α).const_sub 2))).congr_deriv
      (by push_cast; ring)
  have := h.const_of_deriv_zero hd χ
  simp only [h.z1, h.z2] at this; linarith

end Universal

/-! ### One step along the orbit -/

section Propagate
variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]
variable {k r₀ σ₀ α : ℝ} {x₀ v₀ : V} {U₁ U₂ U₃ : ℝ → ℝ}

/-- The distance `r(χ)`, which the code uses as the slope `F′`. -/
noncomputable def rad (r₀ σ₀ α : ℝ) (U₁ U₂ : ℝ → ℝ) (χ : ℝ) : ℝ :=
  σ₀ * U₁ χ + (1 - α * r₀) * U₂ χ + r₀

/-- The universal Kepler function, `√μ` times the time since the start. `k = √μ`. -/
noncomputable def kepF (r₀ σ₀ α : ℝ) (U₂ U₃ : ℝ → ℝ) (χ : ℝ) : ℝ :=
  σ₀ * U₂ χ + (1 - α * r₀) * U₃ χ + r₀ * χ

/-- The position `f x₀ + g v₀` as the code forms it, with `dt = F/√μ`. -/
noncomputable def posn (k r₀ σ₀ α : ℝ) (x₀ v₀ : V) (U₂ U₃ : ℝ → ℝ) (χ : ℝ) : V :=
  (1 - U₂ χ / r₀) • x₀ + (kepF r₀ σ₀ α U₂ U₃ χ / k - U₃ χ / k) • v₀

/-- The velocity `ḟ x₀ + ġ v₀`. -/
noncomputable def velo (k r₀ σ₀ α : ℝ) (x₀ v₀ : V) (U₁ U₂ : ℝ → ℝ) (χ : ℝ) : V :=
  (-(k / (rad r₀ σ₀ α U₁ U₂ χ * r₀) * U₁ χ)) • x₀ + (1 - U₂ χ / rad r₀ σ₀ α U₁ U₂ χ) • v₀

variable (h : Universal α U₁ U₂ U₃)
include h

/-- `F′ = r`. -/
theorem kepF_deriv (χ : ℝ) : HasDerivAt (kepF r₀ σ₀ α U₂ U₃) (rad r₀ σ₀ α U₁ U₂ χ) χ :=
  ((((h.d2 χ).const_mul σ₀).add ((h.d3 χ).const_mul (1 - α * r₀))).add
    ((hasDerivAt_id' χ).const_mul r₀)).congr_deriv (by rw [rad]; ring)

lemma rad_deriv (χ : ℝ) :
    HasDerivAt (rad r₀ σ₀ α U₁ U₂) (σ₀ * (1 - α * U₂ χ) + (1 - α * r₀) * U₁ χ) χ :=
  (((h.d1 χ).const_mul σ₀).add ((h.d2 χ).const_mul (1 - α * r₀))).add_const r₀

lemma g_eq (χ : ℝ) :
    kepF r₀ σ₀ α U₂ U₃ χ / k - U₃ χ / k = (σ₀ * U₂ χ + r₀ * U₁ χ) / k := by
  rw [h.u1_eq, kepF]; ring

variable (hk : 0 < k) (hr₀ : 0 < r₀)
include hk hr₀

/-- The position changes at the velocity: `dx/dχ = (r/√μ) v`, that is `dx/dt = v`. -/
theorem posn_deriv {χ : ℝ} (hr : rad r₀ σ₀ α U₁ U₂ χ ≠ 0) :
    HasDerivAt (posn k r₀ σ₀ α x₀ v₀ U₂ U₃)
      ((rad r₀ σ₀ α U₁ U₂ χ / k) • velo k r₀ σ₀ α x₀ v₀ U₁ U₂ χ) χ := by
  have h1 := (((h.d2 χ).div_const r₀).const_sub 1).smul_const x₀
  have h2 := (((kepF_deriv (r₀ := r₀) (σ₀ := σ₀) h χ).div_const k).sub ((h.d3 χ).div_const k)).smul_const v₀
  refine (h1.add h2).congr_deriv ?_
  rw [velo, smul_add, smul_smul, smul_smul]
  congr 2
  · field_simp
  · field_simp

/-- **The velocity changes at `−μ x/r³`**: `dv/dχ = (r/√μ)(−μ/r³) x`, with `μ = k²`. -/
theorem velo_deriv {χ : ℝ} (hr : rad r₀ σ₀ α U₁ U₂ χ ≠ 0) :
    HasDerivAt (velo k r₀ σ₀ α x₀ v₀ U₁ U₂)
      ((rad r₀ σ₀ α U₁ U₂ χ / k) •
        ((-(k ^ 2 / rad r₀ σ₀ α U₁ U₂ χ ^ 3)) • posn k r₀ σ₀ α x₀ v₀ U₂ U₃ χ)) χ := by
  have hd := rad_deriv (r₀ := r₀) (σ₀ := σ₀) h χ
  have hsq := h.u1_sq χ
  set r := rad r₀ σ₀ α U₁ U₂ χ with hrdef
  have hre : r = σ₀ * U₁ χ + (1 - α * r₀) * U₂ χ + r₀ := hrdef
  have h1 : HasDerivAt (fun χ => -(k / (rad r₀ σ₀ α U₁ U₂ χ * r₀) * U₁ χ))
      (-(k / r ^ 2) * (1 - U₂ χ / r₀)) χ := by
    have := (((hasDerivAt_const χ k).div (hd.mul_const r₀) (by positivity)).mul (h.d1 χ)).neg
    refine this.congr_deriv ?_
    simp only [Pi.div_apply]
    rw [← hrdef]
    field_simp
    linear_combination k * (-(1 - α * U₂ χ)) * hre + k * (1 - α * r₀) * hsq
  have h2 : HasDerivAt (fun χ => 1 - U₂ χ / rad r₀ σ₀ α U₁ U₂ χ)
      (-(k / r ^ 2) * ((σ₀ * U₂ χ + r₀ * U₁ χ) / k)) χ := by
    refine (((h.d2 χ).div hd hr).const_sub 1).congr_deriv ?_
    rw [← hrdef]
    field_simp
    linear_combination (-U₁ χ) * hre - σ₀ * hsq
  refine ((h1.smul_const x₀).add (h2.smul_const v₀)).congr_deriv ?_
  rw [posn, g_eq h, smul_smul, smul_add, smul_smul, smul_smul]
  congr 2 <;> field_simp

omit hk hr₀ in
/-- At the start. -/
theorem posn_zero : posn k r₀ σ₀ α x₀ v₀ U₂ U₃ 0 = x₀ ∧ (r₀ ≠ 0 → velo k r₀ σ₀ α x₀ v₀ U₁ U₂ 0 = v₀) ∧
    kepF r₀ σ₀ α U₂ U₃ 0 = 0 := by
  refine ⟨by simp [posn, kepF, h.z2, h.z3], fun hr => by simp [velo, rad, h.z1, h.z2],
    by simp [kepF, h.z2, h.z3]⟩

variable (hx : ‖x₀‖ = r₀) (hσ : inner ℝ x₀ v₀ = σ₀ * k) (hα : ‖v₀‖ ^ 2 = k ^ 2 * (2 / r₀ - α))
include hx hσ hα

/-- `r(χ)` is the distance: `|x|² = r²`. -/
theorem rad_sq (χ : ℝ) : ‖posn k r₀ σ₀ α x₀ v₀ U₂ U₃ χ‖ ^ 2 = rad r₀ σ₀ α U₁ U₂ χ ^ 2 := by
  have hsq := h.u1_sq χ
  rw [posn, g_eq h, @norm_add_sq_real, norm_smul, norm_smul, mul_pow, mul_pow, norm_eq_abs, norm_eq_abs,
    sq_abs, sq_abs, inner_smul_left, inner_smul_right, hx, hσ, hα, RCLike.conj_to_real, rad]
  field_simp
  linear_combination (2 * r₀ ^ 2 - r₀ * σ₀ ^ 2 - α * r₀ ^ 3) * hsq

/-- Unless the start points straight at the centre (`h ≠ 0`), the distance never vanishes. So the slope of `F`
stays positive: the universal Kepler equation has one root, and the bracket the code builds holds it. -/
theorem rad_pos (hh : (inner ℝ x₀ v₀) ^ 2 < ‖x₀‖ ^ 2 * ‖v₀‖ ^ 2) (χ : ℝ) : 0 < rad r₀ σ₀ α U₁ U₂ χ := by
  have hc : Continuous (rad r₀ σ₀ α U₁ U₂) :=
    continuous_iff_continuousAt.mpr fun χ => (rad_deriv h χ).continuousAt
  have h0 : rad r₀ σ₀ α U₁ U₂ 0 = r₀ := by simp [rad, h.z1, h.z2]
  -- a zero of r would make x = f x₀ + g v₀ vanish with f, g not both zero
  have hne : ∀ χ, rad r₀ σ₀ α U₁ U₂ χ ≠ 0 := by
    intro χ hz
    have h1 := rad_sq h hk hr₀ hx hσ hα χ
    rw [hz, posn, g_eq h, @norm_add_sq_real, norm_smul, norm_smul, mul_pow, mul_pow, norm_eq_abs,
      norm_eq_abs, sq_abs, sq_abs, inner_smul_left, inner_smul_right, RCLike.conj_to_real] at h1
    set f := 1 - U₂ χ / r₀ with hf
    set g := (σ₀ * U₂ χ + r₀ * U₁ χ) / k with hg
    set X := ‖x₀‖ ^ 2
    set Y := ‖v₀‖ ^ 2
    set I := inner ℝ x₀ v₀
    have hX : 0 < X := by simp only [X]; rw [hx]; positivity
    have e1 : X * (f ^ 2 * X + 2 * (f * (g * I)) + g ^ 2 * Y) =
        (f * X + g * I) ^ 2 + g ^ 2 * (X * Y - I ^ 2) := by ring
    rw [h1] at e1
    have hg0 : g = 0 := by
      by_contra hc
      have : 0 < g ^ 2 * (X * Y - I ^ 2) := mul_pos (by positivity) (by linarith)
      nlinarith [sq_nonneg (f * X + g * I)]
    rw [hg0] at e1
    have hf0 : f = 0 := by
      have : (f * X) ^ 2 = 0 := by linarith
      have := pow_eq_zero_iff (two_ne_zero) |>.mp this
      exact (mul_eq_zero.mp this).resolve_right hX.ne'
    have e2 : U₂ χ = r₀ := by rw [hf] at hf0; field_simp at hf0; linarith
    have e3 : σ₀ + U₁ χ = 0 := by
      rw [hg, e2, div_eq_zero_iff, or_iff_left hk.ne'] at hg0
      have : r₀ * (σ₀ + U₁ χ) = 0 := by linarith
      exact (mul_eq_zero.mp this).resolve_left hr₀.ne'
    have hsq := h.u1_sq χ
    rw [rad, e2] at hz
    rw [e2] at hsq
    have : U₁ χ = -σ₀ := by linarith
    rw [this] at hsq hz
    -- σ₀² = r₀ (2 − α r₀), i.e. I² = X Y
    have : I ^ 2 = X * Y := by
      have e4 : I = σ₀ * k := hσ
      have e5 : Y = k ^ 2 * (2 / r₀ - α) := hα
      have e6 : X = r₀ ^ 2 := by simp only [X, hx]
      rw [e4, e5, e6]; field_simp; linear_combination hsq
    linarith
  by_contra hc'
  push Not at hc'
  rcases le_total 0 χ with hχ | hχ
  · obtain ⟨y, _, hy⟩ := intermediate_value_Icc' hχ hc.continuousOn ⟨hc', by rw [h0]; exact hr₀.le⟩
    exact hne y hy
  · obtain ⟨y, _, hy⟩ := intermediate_value_Icc hχ hc.continuousOn ⟨hc', by rw [h0]; exact hr₀.le⟩
    exact hne y hy

theorem kepF_strictMono (hh : (inner ℝ x₀ v₀) ^ 2 < ‖x₀‖ ^ 2 * ‖v₀‖ ^ 2) :
    StrictMono (kepF r₀ σ₀ α U₂ U₃) :=
  strictMono_of_deriv_pos fun χ => by
    rw [(kepF_deriv h χ).deriv]; exact rad_pos h hk hr₀ hx hσ hα hh χ

end Propagate

/-! ### Conserved elements and two bodies -/

section Elements
variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

/-- A Kepler orbit in time. -/
structure Orbit (μ : ℝ) (x v : ℝ → V) (t : ℝ) : Prop where
  dx : HasDerivAt x (v t) t
  dv : HasDerivAt v (-(μ / ‖x t‖ ^ 3) • x t) t
  ne : x t ≠ 0

variable {μ : ℝ} {x v : ℝ → V} {t : ℝ} (h : Orbit μ x v t)
include h

lemma norm_deriv : HasDerivAt (fun t => ‖x t‖) (inner ℝ (x t) (v t) / ‖x t‖) t := by
  have h1 := h.dx.norm_sq.sqrt (by have := norm_pos_iff.mpr h.ne; positivity)
  simp only [sqrt_sq (norm_nonneg _)] at h1
  exact h1.congr_deriv (by have := norm_pos_iff.mpr h.ne; field_simp)

/-- `elements`: `1/a = α = 2/r − v²/μ` is conserved. -/
theorem alpha_conserved (hμ : μ ≠ 0) : HasDerivAt (fun t => 2 / ‖x t‖ - ‖v t‖ ^ 2 / μ) 0 t := by
  have hr := norm_pos_iff.mpr h.ne
  have h1 := ((hasDerivAt_const t (2 : ℝ)).div (norm_deriv h) hr.ne').sub (h.dv.norm_sq.div_const μ)
  refine h1.congr_deriv ?_
  rw [inner_smul_right, real_inner_comm]; field_simp; ring

/-- `elements`: `p μ = h² = r² v² − (x·v)²` is conserved. -/
theorem h_conserved : HasDerivAt (fun t => ‖x t‖ ^ 2 * ‖v t‖ ^ 2 - (inner ℝ (x t) (v t)) ^ 2) 0 t := by
  have h1 := (h.dx.norm_sq.mul h.dv.norm_sq).sub ((h.dx.inner ℝ h.dv).fun_pow 2)
  refine h1.congr_deriv ?_
  simp only [inner_smul_right, real_inner_self_eq_norm_sq, real_inner_comm (x t) (v t)]
  push_cast; ring

/-- `elements`: the eccentricity vector `((v² − μ/r) x − (x·v) v)/μ`, along periapsis, is conserved. -/
theorem ecc_conserved (hμ : μ ≠ 0) :
    HasDerivAt (fun t => (1 / μ) • ((‖v t‖ ^ 2 - μ / ‖x t‖) • x t - inner ℝ (x t) (v t) • v t)) 0 t := by
  have hr := norm_pos_iff.mpr h.ne
  have h1 := (h.dv.norm_sq.sub ((hasDerivAt_const t μ).div (norm_deriv h) hr.ne')).smul h.dx
  have h2 := (h.dx.inner ℝ h.dv).smul h.dv
  refine ((h1.sub h2).const_smul (1 / μ)).congr_deriv ?_
  simp only [inner_smul_right, real_inner_self_eq_norm_sq, real_inner_comm (x t) (v t), smul_smul, Pi.sub_apply,
    Pi.div_apply]
  rw [show ‖v t‖ ^ 2 - μ / ‖x t‖ = ‖v t‖ ^ 2 - μ / ‖x t‖ from rfl]
  match_scalars <;> field_simp <;> ring

omit h in
/-- `e² = 1 − α p`, and `r + e·x = p`: the orbit is a conic with focus at the centre. -/
theorem conic (hμ : μ ≠ 0) {X W : V} (hX : X ≠ 0) :
    let e := (1 / μ) • ((‖W‖ ^ 2 - μ / ‖X‖) • X - inner ℝ X W • W)
    let p := (‖X‖ ^ 2 * ‖W‖ ^ 2 - (inner ℝ X W) ^ 2) / μ
    ‖e‖ ^ 2 = 1 - (2 / ‖X‖ - ‖W‖ ^ 2 / μ) * p ∧ ‖X‖ + inner ℝ e X = p := by
  intro e p
  have hr := norm_pos_iff.mpr hX
  constructor
  · simp only [e, p]
    rw [norm_smul, mul_pow, @norm_sub_sq_real, norm_smul, norm_smul, mul_pow, mul_pow, norm_eq_abs,
      norm_eq_abs, norm_eq_abs, sq_abs, sq_abs, sq_abs, inner_smul_left, inner_smul_right, RCLike.conj_to_real]
    field_simp; ring
  · simp only [e, p, inner_smul_left, inner_sub_left, RCLike.conj_to_real, real_inner_self_eq_norm_sq,
      real_inner_comm X W]
    field_simp; ring

end Elements

section TwoBody
variable {V : Type*} [AddCommGroup V] [Module ℝ V]

/-- `two_body`: with `X` the centre of mass and `ρ` the relative position, the two bodies have that centre and
that separation, and if `ρ̈ = −G M ρ/r³` then each feels the other's Newtonian pull. -/
theorem twoBody {m₁ m₂ : ℝ} (hM : m₁ + m₂ ≠ 0) (X ρ : V) (G r : ℝ) :
    let M := m₁ + m₂
    let x₁ := X + (m₂ / M) • ρ
    let x₂ := X - (m₁ / M) • ρ
    (m₁ / M) • x₁ + (m₂ / M) • x₂ = X ∧ x₁ - x₂ = ρ ∧
      (m₂ / M) • (-(G * M / r ^ 3) • ρ) = -(G * m₂ / r ^ 3) • (x₁ - x₂) ∧
      -((m₁ / M) • (-(G * M / r ^ 3) • ρ)) = -(G * m₁ / r ^ 3) • (x₂ - x₁) := by
  intro M x₁ x₂
  have h : x₁ - x₂ = ρ := by
    simp only [x₁, x₂]
    rw [add_sub_sub_cancel, ← add_smul, ← add_div, add_comm, div_self hM, one_smul]
  have h' : x₂ - x₁ = -ρ := by rw [← h]; abel
  refine ⟨?_, h, ?_, ?_⟩
  · simp only [x₁, x₂, M]; match_scalars <;> field_simp <;> ring
  · rw [h]; simp only [M]; match_scalars; field_simp
  · rw [h']; simp only [M]; match_scalars; field_simp

end TwoBody

/-! ### The eccentric anomaly -/

section Anomaly
variable {e : ℝ} (h0 : 0 ≤ e) (h1 : e < 1)
include h0 h1

lemma one_sub_e_cos_pos (E : ℝ) : 0 < 1 - e * cos E := by
  have := mul_le_mul_of_nonneg_left (cos_le_one E) h0; linarith

theorem kepler_strictMono : StrictMono fun E => E - e * sin E :=
  strictMono_of_deriv_pos fun E => by
    have hd : HasDerivAt (fun E => E - e * sin E) (1 - e * cos E) E :=
      (hasDerivAt_id' E).sub ((hasDerivAt_sin E).const_mul e)
    rw [hd.deriv]; exact one_sub_e_cos_pos h0 h1 E

/-- `eccentric_anomaly`: Kepler's equation has exactly one root, and it lies in `[M − e, M + e]`. -/
theorem eccentric_anomaly_unique (M : ℝ) :
    ∃ E, E - e * sin E = M ∧ |E - M| ≤ e ∧ ∀ E', E' - e * sin E' = M → E' = E := by
  have hs : ∀ y, |e * sin y| ≤ e := fun y => by
    rw [abs_mul, abs_of_nonneg h0]; exact mul_le_of_le_one_right h0 (abs_sin_le_one y)
  have hc : Continuous fun E => E - e * sin E := by fun_prop
  obtain ⟨E, _, hE⟩ := intermediate_value_Icc (by linarith : M - e ≤ M + e) hc.continuousOn
    ⟨show M - e - e * sin (M - e) ≤ M by have := abs_le.mp (hs (M - e)); linarith,
      show M ≤ M + e - e * sin (M + e) by have := abs_le.mp (hs (M + e)); linarith⟩
  refine ⟨E, hE, ?_, fun E' hE' => (kepler_strictMono h0 h1).injective (hE'.trans hE.symm)⟩
  have : E - M = e * sin E := by linarith
  rw [this]; exact hs E

/-- **A start Newton's method cannot run away from.** For `0 ≤ M ≤ π`, begin at or above the root `E*` within
`[0, π]` (`E = π` will do, or `min (M + e) π`). Every step then stays between the root and the present value.
The kit once started from `M + e sin M` without a bracket, and for `e ≳ 0.994` some `M` sent it far away; what
it does now is `KeplerOneShot.one_shot`. -/
theorem newton_from_above {M E Es : ℝ} (hEs : Es - e * sin Es = M) (hs0 : 0 ≤ Es) (hle : Es ≤ E) (hE : E ≤ π) :
    let E' := E - (E - e * sin E - M) / (1 - e * cos E)
    Es ≤ E' ∧ E' ≤ E := by
  intro E'
  have hd := one_sub_e_cos_pos h0 h1 E
  have hf : 0 ≤ E - e * sin E - M := by
    have := (kepler_strictMono h0 h1).monotone hle
    linarith
  refine ⟨?_, by simp only [E']; have := div_nonneg hf hd.le; linarith⟩
  -- the tangent lies below: sin E − sin Es ≥ (E − Es) cos E on [0, π]
  have key : (E - Es) * cos E ≤ sin E - sin Es := by
    rcases hle.eq_or_lt with h | h
    · rw [h]; simp
    · obtain ⟨c, hc, hc'⟩ := exists_hasDerivAt_eq_slope sin cos h continuous_sin.continuousOn
        (fun y _ => hasDerivAt_sin y)
      have hcc : cos E ≤ cos c := cos_le_cos_of_nonneg_of_le_pi (hs0.trans hc.1.le) hE hc.2.le
      have : sin E - sin Es = (E - Es) * cos c := by
        rw [hc']; field_simp [show E - Es ≠ 0 by linarith]
      rw [this]; exact mul_le_mul_of_nonneg_left hcc (by linarith)
  have : (E - e * sin E - M) / (1 - e * cos E) ≤ E - Es := by
    rw [div_le_iff₀ hd]
    have := mul_le_mul_of_nonneg_left key h0
    linarith
  simp only [E']; linarith

/-- `position_in_plane`, `state_from_anomaly`: `(cos E − e, √(1 − e²) sin E)` is at distance `1 − e cos E` from the
focus. -/
theorem position_radius (E : ℝ) :
    (cos E - e) ^ 2 + (√(1 - e ^ 2) * sin E) ^ 2 = (1 - e * cos E) ^ 2 := by
  rw [mul_pow, sq_sqrt (by nlinarith), sin_sq]; ring

/-- `state_from_anomaly` solves the Kepler problem. Kepler's equation `E − e sin E = n t` gives
`Ė = n/(1 − e cos E)`; then the velocity returned is the rate of the position, and it changes at `−μ x/r³` with
`μ = n² a³`. Written for `a = 1`, where `r = 1 − e cos E`. -/
theorem state_solves {n t : ℝ} {E : ℝ → ℝ} (hE : HasDerivAt E (n / (1 - e * cos (E t))) t) :
    let r := 1 - e * cos (E t)
    let b := √(1 - e ^ 2)
    HasDerivAt (fun s => cos (E s) - e) (-sin (E t) * (n / r)) t ∧
      HasDerivAt (fun s => b * sin (E s)) (b * cos (E t) * (n / r)) t ∧
      HasDerivAt (fun s => -sin (E s) * (n / (1 - e * cos (E s)))) (-(n ^ 2 / r ^ 3) * (cos (E t) - e)) t ∧
      HasDerivAt (fun s => b * cos (E s) * (n / (1 - e * cos (E s)))) (-(n ^ 2 / r ^ 3) * (b * sin (E t))) t := by
  intro r b
  have hr : r ≠ 0 := (one_sub_e_cos_pos h0 h1 (E t)).ne'
  have hq : HasDerivAt (fun s => n / (1 - e * cos (E s))) (-(n * (e * sin (E t) * (n / r))) / r ^ 2) t := by
    refine ((hasDerivAt_const t n).div (((hE.cos).const_mul e).const_sub 1) hr).congr_deriv ?_
    ring
  refine ⟨hE.cos.sub_const e, (hE.sin.const_mul b).congr_deriv (by ring), ?_, ?_⟩
  · refine (hE.sin.neg.mul hq).congr_deriv ?_
    have := sin_sq_add_cos_sq (E t)
    have hre : r = 1 - e * cos (E t) := rfl
    simp only [Pi.neg_apply]
    rw [← hre]; field_simp
    linear_combination n ^ 2 * (-cos (E t)) * hre + n ^ 2 * e * this
  · refine ((hE.cos.const_mul b).mul hq).congr_deriv ?_
    have hre : r = 1 - e * cos (E t) := rfl
    rw [← hre]; field_simp
    linear_combination (-1 : ℝ) * hre

/-- `true_anomaly`: twice the arctangent of the half-angle ratio is the polar angle of the position. -/
theorem trueAnomaly_eq {E : ℝ} (hE : cos (1 / 2 * E) ≠ 0) :
    let ν := 2 * arctan (√(1 + e) * sin (1 / 2 * E) / (√(1 - e) * cos (1 / 2 * E)))
    (1 - e * cos E) * cos ν = cos E - e ∧ (1 - e * cos E) * sin ν = √(1 - e ^ 2) * sin E := by
  intro ν
  set p := √(1 + e) with hp
  set q := √(1 - e) with hq
  have hp2 : p ^ 2 = 1 + e := sq_sqrt (by linarith)
  have hq2 : q ^ 2 = 1 - e := sq_sqrt (by linarith)
  have hq0 : 0 < q := sqrt_pos.mpr (by linarith)
  have hpq : √(1 - e ^ 2) = p * q := by
    rw [hp, hq, ← sqrt_mul (by linarith)]; congr 1; ring
  have hcE : cos E = 2 * cos (1 / 2 * E) ^ 2 - 1 := by rw [← cos_two_mul]; ring_nf
  have hsE : sin E = 2 * sin (1 / 2 * E) * cos (1 / 2 * E) := by rw [← sin_two_mul]; ring_nf
  have hsc := sin_sq_add_cos_sq (1 / 2 * E)
  set c := cos (1 / 2 * E)
  set s := sin (1 / 2 * E)
  set T := p * s / (q * c) with hT
  have hT' : T * (q * c) = p * s := div_mul_cancel₀ _ (by positivity)
  have h2 : cos (arctan T) ^ 2 = 1 / (1 + T ^ 2) := cos_sq_arctan T
  have h3 : sin (arctan T) = T * cos (arctan T) := by
    rw [← tan_mul_cos (cos_arctan_pos T).ne', tan_arctan]
  have h4 : (1 + T ^ 2) * (q * c) ^ 2 = 1 - e * cos E := by
    rw [hcE]
    linear_combination (T * (q * c) + p * s) * hT' + s ^ 2 * hp2 + c ^ 2 * hq2 + (1 + e) * hsc
  have h1T : (0 : ℝ) < 1 + T ^ 2 := by positivity
  constructor
  · rw [cos_two_mul, h2, ← h4, hcE]
    field_simp
    linear_combination (-(T * (q * c)) - p * s) * hT' - s ^ 2 * hp2 + c ^ 2 * hq2 - (1 + e) * hsc
  · rw [sin_two_mul, h3, show 2 * (T * cos (arctan T)) * cos (arctan T) = 2 * T * cos (arctan T) ^ 2 by ring,
      h2, ← h4, hpq, hsE]
    field_simp
    linear_combination hT'

end Anomaly

end SRKitChecks.Kepler
