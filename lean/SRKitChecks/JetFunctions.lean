/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Algebra.BigOperators.Field
import Mathlib.Analysis.SpecialFunctions.Arcosh
import Mathlib.Analysis.SpecialFunctions.Arsinh
import Mathlib.Analysis.SpecialFunctions.Artanh
import Mathlib.Analysis.SpecialFunctions.Log.Deriv
import Mathlib.Analysis.SpecialFunctions.Pow.Deriv
import Mathlib.Analysis.SpecialFunctions.Sqrt
import Mathlib.Analysis.SpecialFunctions.Trigonometric.ArctanDeriv
import Mathlib.Analysis.SpecialFunctions.Trigonometric.DerivHyp
import Mathlib.Analysis.SpecialFunctions.Trigonometric.InverseDeriv
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.LinearCombination

/-!
# The functions of an uncertain number (`srkit-uncertain`; `jet.rs`)

`Uncertain.map_series` proves the chain rule `d ↦ f′d`, `H ↦ f′H + f″ddᵀ` from given derivatives. Here are the derivatives: for each
function, that the `f1` the code writes is `f′` and its `f2` is `f″`. A slip in one of them would leave every value right and only the
error bar wrong, which no comparison of values can see.

Also what the second-order spread rests on: four moments, those of a standard normal.
-/

namespace SRKitChecks.JetFunctions

open Real Filter Topology

/-- `f1`, `f2` are the first two derivatives of `f` at `x`. -/
def Jet (f f₁ : ℝ → ℝ) (x f₂ : ℝ) : Prop := (∀ᶠ y in 𝓝 x, HasDerivAt f (f₁ y) y) ∧ HasDerivAt f₁ f₂ x

theorem jet_of_all {f f₁ : ℝ → ℝ} {x f₂ : ℝ} (h : ∀ y, HasDerivAt f (f₁ y) y) (h' : HasDerivAt f₁ f₂ x) : Jet f f₁ x f₂ :=
  ⟨Eventually.of_forall h, h'⟩

variable {x : ℝ}

theorem jet_exp : Jet exp exp x (exp x) := jet_of_all hasDerivAt_exp (hasDerivAt_exp x)
theorem jet_exp_m1 : Jet (fun x => exp x - 1) exp x (exp x) := jet_of_all (fun y => (hasDerivAt_exp y).sub_const 1) (hasDerivAt_exp x)
theorem jet_sin : Jet sin cos x (-sin x) := jet_of_all hasDerivAt_sin (hasDerivAt_cos x)
theorem jet_cos : Jet cos (fun x => -sin x) x (-cos x) := jet_of_all hasDerivAt_cos (hasDerivAt_sin x).neg
theorem jet_sinh : Jet sinh cosh x (sinh x) := jet_of_all hasDerivAt_sinh (hasDerivAt_cosh x)
theorem jet_cosh : Jet cosh sinh x (cosh x) := jet_of_all hasDerivAt_cosh (hasDerivAt_sinh x)

theorem jet_ln (hx : x ≠ 0) : Jet log (fun x => 1 / x) x (-(1 / x) * (1 / x)) := by
  refine ⟨(eventually_ne_nhds hx).mono fun y hy => by simpa using hasDerivAt_log hy, ?_⟩
  refine ((hasDerivAt_inv hx).congr_of_eventuallyEq (Eventually.of_forall fun y => one_div y)).congr_deriv ?_
  field_simp

theorem jet_ln_1p (hx : 1 + x ≠ 0) : Jet (fun x => log (1 + x)) (fun x => 1 / (1 + x)) x (-(1 / (1 + x)) * (1 / (1 + x))) := by
  have d : ∀ y : ℝ, HasDerivAt (fun y : ℝ => 1 + y) 1 y := fun y => (hasDerivAt_id' y).const_add 1
  refine ⟨((d x).continuousAt.eventually_ne hx).mono fun y hy => (d y).log hy, ?_⟩
  exact ((hasDerivAt_const x (1 : ℝ)).fun_div (d x) hx).congr_deriv (by field_simp; ring)

theorem jet_sqrt (hx : 0 < x) : Jet sqrt (fun x => 0.5 / √x) x (-0.25 / (√x * x)) := by
  refine ⟨(eventually_gt_nhds hx).mono fun y hy => (hasDerivAt_sqrt hy.ne').congr_deriv (by ring), ?_⟩
  have h := (sqrt_pos.mpr hx).ne'
  refine ((hasDerivAt_const x (0.5 : ℝ)).fun_div (hasDerivAt_sqrt hx.ne') h).congr_deriv ?_
  have hs := sq_sqrt hx.le
  generalize √x = s at *
  rw [← hs]; field_simp; ring

/-- `powf`, for `x > 0`. -/
theorem jet_powf (hx : 0 < x) (a : ℝ) :
    Jet (fun x => x ^ a) (fun x => a * x ^ a / x) x ((a - 1) * (a * x ^ a / x) / x) := by
  have d : ∀ y : ℝ, 0 < y → HasDerivAt (fun x : ℝ => x ^ a) (a * y ^ a / y) y := fun y hy =>
    (hasDerivAt_rpow_const (Or.inl hy.ne')).congr_deriv (by rw [rpow_sub_one hy.ne', mul_div_assoc])
  refine ⟨(eventually_gt_nhds hx).mono d, ?_⟩
  refine (((d x hx).const_mul a).div (hasDerivAt_id' x) hx.ne').congr_deriv ?_
  field_simp

/-- `cbrt`, from `s³ = x` and nothing else: any differentiable root has these derivatives. -/
theorem jet_cbrt {s : ℝ → ℝ} (h : ∀ x, s x ^ 3 = x) (hd : ∀ x, x ≠ 0 → DifferentiableAt ℝ s x) (hx : x ≠ 0) :
    Jet s (fun x => 1 / (3 * s x * s x)) x (-2 / 3 * (1 / (3 * s x * s x)) / x) := by
  have hs : ∀ y, y ≠ 0 → s y ≠ 0 := fun y hy h0 => hy (by rw [← h y, h0]; norm_num)
  have d : ∀ y, y ≠ 0 → HasDerivAt s (1 / (3 * s y * s y)) y := by
    intro y hy
    have h1 := (hd y hy).hasDerivAt
    have h2 := (h1.pow 3).unique ((hasDerivAt_id' y).congr_of_eventuallyEq (Eventually.of_forall fun z => h z))
    have := hs y hy
    refine h1.congr_deriv ?_
    push_cast at h2
    field_simp; linear_combination h2
  refine ⟨(eventually_ne_nhds hx).mono d, ?_⟩
  have h0 := hs x hx
  refine ((hasDerivAt_const x (1 : ℝ)).fun_div (((d x hx).const_mul 3).fun_mul (d x hx)) (by positivity)).congr_deriv ?_
  have e : x = s x ^ 3 := (h x).symm
  generalize s x = t at *
  rw [e]; field_simp; ring

theorem jet_tan (hx : cos x ≠ 0) : Jet tan (fun x => 1 + tan x * tan x) x (2 * tan x * (1 + tan x * tan x)) := by
  have d : ∀ y, cos y ≠ 0 → HasDerivAt tan (1 + tan y * tan y) y := fun y hy =>
    (hasDerivAt_tan hy).congr_deriv (by rw [tan_eq_sin_div_cos]; field_simp; linear_combination -(sin_sq_add_cos_sq y))
  refine ⟨(continuous_cos.continuousAt.eventually_ne hx).mono d, ?_⟩
  exact (((d x hx).fun_mul (d x hx)).const_add 1).congr_deriv (by ring)

theorem jet_atan : Jet arctan (fun x => 1 / (1 + x * x)) x (-2 * x * (1 / (1 + x * x)) * (1 / (1 + x * x))) := by
  have h : ∀ y : ℝ, 1 + y * y ≠ 0 := fun y => ne_of_gt (by linarith [mul_self_nonneg y])
  refine jet_of_all (fun y => (hasDerivAt_arctan y).congr_deriv (by ring)) ?_
  refine ((hasDerivAt_const x (1 : ℝ)).fun_div (((hasDerivAt_id' x).fun_mul (hasDerivAt_id' x)).const_add 1) (h x)).congr_deriv ?_
  have := h x
  field_simp; ring

theorem jet_tanh : Jet tanh (fun x => 1 / (cosh x * cosh x)) x (-2 * tanh x * (1 / (cosh x * cosh x))) := by
  have c : ∀ y, cosh y ≠ 0 := fun y => (cosh_pos y).ne'
  have d : ∀ y, HasDerivAt tanh (1 / (cosh y * cosh y)) y := fun y => by
    refine (((hasDerivAt_sinh y).div (hasDerivAt_cosh y) (c y)).congr_of_eventuallyEq
      (Eventually.of_forall fun z => tanh_eq_sinh_div_cosh z)).congr_deriv ?_
    have := c y
    field_simp; linear_combination cosh_sq y
  refine jet_of_all d ?_
  have := c x
  refine ((hasDerivAt_const x (1 : ℝ)).fun_div ((hasDerivAt_cosh x).fun_mul (hasDerivAt_cosh x)) (mul_ne_zero this this)).congr_deriv ?_
  rw [tanh_eq_sinh_div_cosh]; field_simp; ring

/-- `1/√(1 − x²)` and `x/(1 − x²)^{3/2}`, as `asin` and `acos` write them: from `w = 1/((1 − x)(1 + x))`. -/
theorem jet_asin (h1 : -1 < x) (h2 : x < 1) :
    let w := fun x : ℝ => 1 / ((1 - x) * (1 + x))
    Jet arcsin (fun x => √(w x)) x (x * w x * √(w x)) ∧ Jet arccos (fun x => -√(w x)) x (x * w x * -√(w x)) := by
  intro w
  have hp : ∀ y : ℝ, -1 < y → y < 1 → 0 < (1 - y) * (1 + y) := fun y a b => mul_pos (by linarith) (by linarith)
  have e : ∀ y : ℝ, -1 < y → y < 1 → √(w y) = 1 / √(1 - y ^ 2) := fun y a b => by
    simp only [w]; rw [sqrt_div zero_le_one, sqrt_one]; congr 2; ring
  have near : ∀ᶠ y in 𝓝 x, -1 < y ∧ y < 1 := (eventually_gt_nhds h1).and (eventually_lt_nhds h2)
  have dw : HasDerivAt w (2 * x * (w x * w x)) x := by
    refine ((hasDerivAt_const x (1 : ℝ)).fun_div (((hasDerivAt_id' x).const_sub 1).fun_mul ((hasDerivAt_id' x).const_add 1))
      (hp x h1 h2).ne').congr_deriv ?_
    have a : 1 - x ≠ 0 := by linarith
    have b : 1 + x ≠ 0 := by linarith
    simp only [w]; field_simp; ring
  have hw : 0 < w x := one_div_pos.mpr (hp x h1 h2)
  have d2 : HasDerivAt (fun x => √(w x)) (x * w x * √(w x)) x := by
    refine (dw.sqrt hw.ne').congr_deriv ?_
    have hs := sq_sqrt hw.le
    have := (sqrt_pos.mpr hw).ne'
    generalize w x = W at *
    rw [div_eq_iff (by positivity)]; linear_combination (-(2 * x * W)) * hs
  refine ⟨⟨near.mono fun y hy => ?_, d2⟩, near.mono fun y hy => ?_, d2.neg.congr_deriv (by ring)⟩
  · show HasDerivAt arcsin √(w y) y
    rw [e y hy.1 hy.2]; exact hasDerivAt_arcsin (by linarith [hy.1]) (by linarith [hy.2])
  · show HasDerivAt arccos (-√(w y)) y
    rw [e y hy.1 hy.2]; exact hasDerivAt_arccos (by linarith [hy.1]) (by linarith [hy.2])

theorem jet_asinh : Jet arsinh (fun x => 1 / √(1 ^ 2 + x ^ 2)) x (-x * (1 / √(1 ^ 2 + x ^ 2)) * (1 / √(1 ^ 2 + x ^ 2)) *
    (1 / √(1 ^ 2 + x ^ 2))) := by
  have hp : ∀ y : ℝ, 0 < 1 ^ 2 + y ^ 2 := fun y => by positivity
  refine jet_of_all (fun y => (hasDerivAt_arsinh y).congr_deriv (by rw [one_pow, one_div])) ?_
  have := (sqrt_pos.mpr (hp x)).ne'
  refine ((hasDerivAt_const x (1 : ℝ)).fun_div (((hasDerivAt_pow 2 x).const_add (1 ^ 2)).sqrt (hp x).ne') this).congr_deriv ?_
  push_cast; field_simp; ring

theorem jet_acosh (hx : 1 < x) : Jet arcosh (fun x => 1 / √((x - 1) * (x + 1))) x
    (-x * (1 / √((x - 1) * (x + 1))) * (1 / √((x - 1) * (x + 1))) * (1 / √((x - 1) * (x + 1)))) := by
  have hp : 0 < (x - 1) * (x + 1) := mul_pos (by linarith) (by linarith)
  refine ⟨(eventually_gt_nhds hx).mono fun y hy => (hasDerivAt_arcosh hy).congr_deriv ?_, ?_⟩
  · show (√(y ^ 2 - 1))⁻¹ = 1 / √((y - 1) * (y + 1))
    rw [one_div]; congr 2; ring
  · have := (sqrt_pos.mpr hp).ne'
    refine ((hasDerivAt_const x (1 : ℝ)).fun_div ((((hasDerivAt_id' x).sub_const 1).fun_mul ((hasDerivAt_id' x).add_const 1)).sqrt hp.ne')
      this).congr_deriv ?_
    field_simp; ring

theorem hasDerivAt_artanh {x : ℝ} (h1 : -1 < x) (h2 : x < 1) : HasDerivAt artanh (1 / ((1 - x) * (1 + x))) x := by
  have a : 0 < 1 - x := by linarith
  have b : 0 < 1 + x := by linarith
  have h := ((((hasDerivAt_id' x).const_add 1).div ((hasDerivAt_id' x).const_sub 1) a.ne').log (div_pos b a).ne').const_mul (1 / 2)
  refine (h.congr_of_eventuallyEq ?_).congr_deriv ?_
  · exact ((eventually_gt_nhds h1).and (eventually_lt_nhds h2)).mono fun y hy => artanh_eq_half_log ⟨hy.1.le, hy.2.le⟩
  · simp only [Pi.div_apply]; field_simp; ring

theorem jet_atanh (h1 : -1 < x) (h2 : x < 1) : Jet artanh (fun x => 1 / ((1 - x) * (1 + x))) x
    (2 * x * (1 / ((1 - x) * (1 + x))) * (1 / ((1 - x) * (1 + x)))) := by
  have hp : 0 < (1 - x) * (1 + x) := mul_pos (by linarith) (by linarith)
  refine ⟨((eventually_gt_nhds h1).and (eventually_lt_nhds h2)).mono fun y hy => hasDerivAt_artanh hy.1 hy.2, ?_⟩
  · refine ((hasDerivAt_const x (1 : ℝ)).fun_div (((hasDerivAt_id' x).const_sub 1).fun_mul ((hasDerivAt_id' x).const_add 1))
      hp.ne').congr_deriv ?_
    have a : 1 - x ≠ 0 := by linarith
    have b : 1 + x ≠ 0 := by linarith
    field_simp; ring

/-- `powi`, with the coefficient first, so that `x⁰` and `x¹` are right at 0 as well. -/
theorem jet_powi (n : ℤ) (hx : x ≠ 0 ∨ n = 0 ∨ n = 1) :
    Jet (fun x => x ^ n) (fun x => if n = 0 then 0 else n * x ^ (n - 1)) x
      (if n = 0 ∨ n = 1 then 0 else n * ((n : ℝ) - 1) * x ^ (n - 2)) := by
  rcases eq_or_ne n 0 with rfl | h0
  · simpa using jet_of_all (f := fun _ => (1 : ℝ)) (f₁ := fun _ => 0) (fun y => hasDerivAt_const y 1) (hasDerivAt_const x 0)
  rcases eq_or_ne n 1 with rfl | h1
  · simpa using jet_of_all (f := fun x : ℝ => x) (f₁ := fun _ => 1) (fun y => hasDerivAt_id' y) (hasDerivAt_const x 1)
  have hx : x ≠ 0 := by tauto
  simp only [h0, h1, or_self, ite_false]
  refine ⟨(eventually_ne_nhds hx).mono fun y hy => hasDerivAt_zpow n y (Or.inl hy), ?_⟩
  refine ((hasDerivAt_zpow (n - 1) x (Or.inl hx)).const_mul (n : ℝ)).congr_deriv ?_
  push_cast; rw [show n - 1 - 1 = n - 2 by ring]; ring

/-- `atan2`: the slopes of the angle of `(x, y)` are `x/r²` and `−y/r²`, whichever quotient they are taken from: `arctan (y/x)` or
`−arctan (x/y)`. `r²` times either is what the code forms; the value is `atan2`'s own. -/
theorem atan2_slopes {x y : ℝ} (hx : x ≠ 0) (hy : y ≠ 0) :
    HasDerivAt (fun y => arctan (y / x)) (x / (x ^ 2 + y ^ 2)) y ∧ HasDerivAt (fun y => -arctan (x / y)) (x / (x ^ 2 + y ^ 2)) y ∧
    HasDerivAt (fun x => arctan (y / x)) (-y / (x ^ 2 + y ^ 2)) x ∧ HasDerivAt (fun x => -arctan (x / y)) (-y / (x ^ 2 + y ^ 2)) x := by
  have hr : x ^ 2 + y ^ 2 ≠ 0 := by positivity
  have a1 : 1 + (y / x) ^ 2 = (x ^ 2 + y ^ 2) / x ^ 2 := by field_simp
  have a2 : 1 + (x / y) ^ 2 = (x ^ 2 + y ^ 2) / y ^ 2 := by field_simp; ring
  refine ⟨?_, ?_, ?_, ?_⟩
  · refine ((hasDerivAt_id' y).div_const x).arctan.congr_deriv ?_
    rw [a1]; field_simp
  · refine ((hasDerivAt_const y x).fun_div (hasDerivAt_id' y) hy).arctan.neg.congr_deriv ?_
    rw [a2]; field_simp; ring
  · refine ((hasDerivAt_const x y).fun_div (hasDerivAt_id' x) hx).arctan.congr_deriv ?_
    rw [a1]; field_simp; ring
  · refine ((hasDerivAt_id' x).div_const y).arctan.neg.congr_deriv ?_
    rw [a2]; field_simp

/-! ### The moments -/

section Moments
variable {n Ω : Type*} [Fintype n] [DecidableEq n]

/-- An expectation under which the sources have the moments of independent standard normals: 0, 1, 0 and, in fours, one for each way to
pair them off. That normals have these is an integral (`oracle/cas`, `UNC-1`). -/
structure Normal (E : (Ω → ℝ) →ₗ[ℝ] ℝ) (ξ : n → Ω → ℝ) : Prop where
  one : E 1 = 1
  first : ∀ i, E (ξ i) = 0
  second : ∀ i j, E (ξ i * ξ j) = if i = j then 1 else 0
  third : ∀ i j k, E (ξ i * ξ j * ξ k) = 0
  fourth : ∀ i j k l, E (ξ i * ξ j * (ξ k * ξ l)) = (if i = j then 1 else 0) * (if k = l then 1 else 0) +
    (if i = k then 1 else 0) * (if j = l then 1 else 0) + (if i = l then 1 else 0) * (if j = k then 1 else 0)

variable {E : (Ω → ℝ) →ₗ[ℝ] ℝ} {ξ : n → Ω → ℝ} (h : Normal E ξ) (d : n → ℝ) (H : n → n → ℝ)

/-- The part of `at` that is linear in the sources, and the quadratic one. -/
def lin (ξ : n → Ω → ℝ) (d : n → ℝ) : Ω → ℝ := ∑ i, d i • ξ i
noncomputable def quad (ξ : n → Ω → ℝ) (H : n → n → ℝ) : Ω → ℝ := ∑ i, ∑ j, (H i j / 2) • (ξ i * ξ j)

include h in
/-- **`mean`** and **`bias`**: the mean of `v + d·ξ + ½ξᵀHξ` is `v + ½ tr H`. -/
theorem mean (v : ℝ) : E (v • (1 : Ω → ℝ) + lin ξ d + quad ξ H) = v + (∑ i, H i i) / 2 := by
  simp only [lin, quad, map_add, map_smul, map_sum, h.one, h.first, h.second, smul_eq_mul, mul_ite, mul_one, mul_zero,
    Finset.sum_const_zero, add_zero, Finset.sum_ite_eq, Finset.mem_univ, ite_true, Finset.sum_div]

include h in
/-- **`sigma_second_order`**: the mean square about that mean is `|d|² + ½ tr H²`, for a symmetric `H`. -/
theorem variance (hs : ∀ i j, H i j = H j i) :
    E ((lin ξ d + quad ξ H - ((∑ i, H i i) / 2) • 1) * (lin ξ d + quad ξ H - ((∑ i, H i i) / 2) • 1)) =
      ∑ i, d i ^ 2 + (∑ i, ∑ j, H i j ^ 2) / 2 := by
  set b := (∑ i, H i i) / 2 with hb
  have e : (lin ξ d + quad ξ H - b • 1) * (lin ξ d + quad ξ H - b • 1) =
      lin ξ d * lin ξ d + (2 : ℝ) • (lin ξ d * quad ξ H) + quad ξ H * quad ξ H - (2 * b) • lin ξ d - (2 * b) • quad ξ H +
        (b * b) • (1 : Ω → ℝ) := by
    funext ω; simp only [Pi.mul_apply, Pi.add_apply, Pi.sub_apply, Pi.smul_apply, Pi.one_apply, smul_eq_mul]; ring
  have e1 : E (lin ξ d * lin ξ d) = ∑ i, d i ^ 2 := by
    simp only [lin, Finset.sum_mul_sum, smul_mul_smul_comm, map_sum, map_smul, h.second, smul_eq_mul, mul_ite, mul_one, mul_zero,
      Finset.sum_ite_eq, Finset.mem_univ, ite_true, sq]
  have e2 : E (lin ξ d * quad ξ H) = 0 := by
    simp only [lin, quad, Finset.sum_mul, Finset.mul_sum, smul_mul_smul_comm, map_sum, map_smul, ← mul_assoc, h.third, smul_zero,
      Finset.sum_const_zero]
  have e3 : E (lin ξ d) = 0 := by simp only [lin, map_sum, map_smul, h.first, smul_zero, Finset.sum_const_zero]
  have e4 : E (quad ξ H) = b := by
    have := mean h (0 : n → ℝ) H 0
    simpa [lin, hb] using this
  have e5 : E (quad ξ H * quad ξ H) = b * b + (∑ i, ∑ j, H i j ^ 2) / 2 := by
    have : E (quad ξ H * quad ξ H) = ∑ i, ∑ j, ∑ k, ∑ l, H i j / 2 * (H k l / 2) *
        ((if i = j then 1 else 0) * (if k = l then 1 else 0) +
          (if i = k then 1 else 0) * (if j = l then 1 else 0) + (if i = l then 1 else 0) * (if j = k then 1 else 0)) := by
      have : quad ξ H * quad ξ H = ∑ i, ∑ j, ∑ k, ∑ l, (H i j / 2 * (H k l / 2)) • (ξ i * ξ j * (ξ k * ξ l)) := by
        simp only [quad, Finset.sum_mul]
        refine Finset.sum_congr rfl fun i _ => Finset.sum_congr rfl fun j _ => ?_
        rw [Finset.mul_sum]; refine Finset.sum_congr rfl fun k _ => ?_
        rw [Finset.mul_sum]; exact Finset.sum_congr rfl fun l _ => smul_mul_smul_comm _ _ _ _
      rw [this]; simp only [map_sum, map_smul, h.fourth, smul_eq_mul]
    rw [this]
    simp only [mul_add, Finset.sum_add_distrib]
    have t1 : ∑ i, ∑ j, ∑ k, ∑ l, H i j / 2 * (H k l / 2) * ((if i = j then (1 : ℝ) else 0) * (if k = l then 1 else 0)) = b * b := by
      simp [hb, Finset.sum_div, Finset.sum_mul_sum]
    have t2 : ∑ i, ∑ j, ∑ k, ∑ l, H i j / 2 * (H k l / 2) * ((if i = k then (1 : ℝ) else 0) * (if j = l then 1 else 0)) =
        ∑ i, ∑ j, H i j ^ 2 / 4 := by
      refine Finset.sum_congr rfl fun i _ => Finset.sum_congr rfl fun j _ => ?_
      simp; ring
    have t3 : ∑ i, ∑ j, ∑ k, ∑ l, H i j / 2 * (H k l / 2) * ((if i = l then (1 : ℝ) else 0) * (if j = k then 1 else 0)) =
        ∑ i, ∑ j, H i j ^ 2 / 4 := by
      refine Finset.sum_congr rfl fun i _ => Finset.sum_congr rfl fun j _ => ?_
      simp [hs j i]; ring
    rw [t1, t2, t3, add_assoc, ← two_mul]
    simp only [← Finset.sum_div]; ring
  rw [e, map_add, map_sub, map_sub, map_add, map_add, map_smul, map_smul, map_smul, map_smul, e1, e2, e3, e4, e5, h.one]
  simp only [smul_eq_mul]; ring

end Moments

end SRKitChecks.JetFunctions
