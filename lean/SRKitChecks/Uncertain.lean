/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Basic.Real.Basic
import Mathlib.Analysis.SpecialFunctions.Pow.Real
import Mathlib.Data.Matrix.Mul
import Mathlib.Tactic.FieldSimp
import Mathlib.Tactic.LinearCombination
import Mathlib.Tactic.Positivity

/-!
# Uncertainty, unit systems and the signature (`srkit-uncertain`; `srkit-core`: `systems.rs`, `conventions.rs`)

What the code computes is algebra on Taylor coefficients, on five base units and on signs, and that algebra is proved
here. Two things are not: that a normal distribution has the moments quoted (`oracle/cas`, `UNC-1`, does that by
integration), and that a function is close to its series, which is what the flags in the code are for.
-/

namespace SRKitChecks.Uncertain

open Matrix

/-! ### Covariance -/

section Cov
variable {n k m : Type*} [Fintype n] [Fintype k]

/-- `Uncertain::covariance`: with inputs `x = m + L ξ`, `L Lᵀ = Σ`, and derivatives `d = J L`, the sums `d · d'` are
the entries of `J Σ Jᵀ`. Which square root `L` is used does not matter. -/
theorem covariance_eq (J : Matrix m n ℝ) (L : Matrix n k ℝ) {S : Matrix n n ℝ} (h : L * Lᵀ = S) :
    (J * L) * (J * L)ᵀ = J * S * Jᵀ := by
  rw [transpose_mul, ← h]
  simp only [Matrix.mul_assoc]

end Cov

/-! ### Second-order series

`f(ξ) = v + A + P/2` with `A = d·ξ` and `P = ξᵀHξ`. Each rule for `d` and `H` in `jet.rs` says that the result agrees with
the operation on the series up to terms of third order: scale `ξ` by `t` and the difference is divisible by `t³`. -/

section Series
variable (a b A B P Q t : ℝ)

/-- `Mul`: `d = b d_a + a d_b` and `H = b H_a + a H_b + d_a d_bᵀ + d_b d_aᵀ`, whose form in `ξ` is `bP + aQ + 2AB`. -/
theorem mul_series :
    (a + t * A + t ^ 2 * P / 2) * (b + t * B + t ^ 2 * Q / 2)
      - (a * b + t * (A * b + a * B) + t ^ 2 * (P * b + a * Q + 2 * (A * B)) / 2)
      = t ^ 3 * ((A * Q + P * B) / 2 + t * P * Q / 4) := by
  ring

variable {b} in
/-- `Div`: `q = a/b`, `D = (A − qB)/b`, `R = (P − qQ − 2DB)/b` is the series that multiplied by the divisor gives
back the dividend. -/
theorem div_series (hb : b ≠ 0) :
    let q := a / b
    let D := (A - q * B) / b
    let R := (P - q * Q - 2 * (D * B)) / b
    (q + t * D + t ^ 2 * R / 2) * (b + t * B + t ^ 2 * Q / 2) - (a + t * A + t ^ 2 * P / 2)
      = t ^ 3 * ((D * Q + R * B) / 2 + t * R * Q / 4) := by
  intro q D R
  have hq : q * b = a := div_mul_cancel₀ a hb
  have hD : D * b = A - q * B := div_mul_cancel₀ _ hb
  have hR : R * b = P - q * Q - 2 * (D * B) := div_mul_cancel₀ _ hb
  linear_combination hq + t * hD + t ^ 2 / 2 * hR

/-- `map`: a function with series `f + f₁x + f₂x²/2` of a number with series `v + tA + t²P/2` has slope `f₁A` and
curvature `f₁P + f₂A²`. -/
theorem map_series (f f₁ f₂ : ℝ) :
    f + f₁ * (t * A + t ^ 2 * P / 2) + f₂ * (t * A + t ^ 2 * P / 2) ^ 2 / 2
      - (f + t * (f₁ * A) + t ^ 2 * (f₁ * P + f₂ * (A * A)) / 2)
      = t ^ 3 * (f₂ * (A * P / 2 + t * P ^ 2 / 8)) := by
  ring

end Series

/-- `x / x` has no slope and no curvature, whatever `x` is: the correlation of a number with itself is kept. -/
theorem self_div (b B Q : ℝ) (hb : b ≠ 0) :
    (B - b / b * B) / b = 0 ∧ (Q - b / b * Q - 2 * (0 * B)) / b = 0 := by
  constructor <;> field_simp <;> ring

/-! ### Differences (`through`) -/

/-- The five-point slope, curvature, third and fourth derivative that `through` forms from the values at `0, ±1, ±2`
are exact for every quartic. -/
theorem five_point (c₀ c₁ c₂ c₃ c₄ : ℝ) :
    let f := fun x : ℝ ↦ c₀ + c₁ * x + c₂ * x ^ 2 / 2 + c₃ * x ^ 3 / 6 + c₄ * x ^ 4 / 24
    (8 * (f 1 - f (-1)) - (f 2 - f (-2))) / 12 = c₁ ∧
    (16 * ((f 1 - f 0) + (f (-1) - f 0)) - ((f 2 - f 0) + (f (-2) - f 0))) / 12 = c₂ ∧
    ((f 2 - f (-2)) - 2 * (f 1 - f (-1))) / 2 = c₃ ∧
    ((f 2 - f 0) + (f (-2) - f 0)) - 4 * ((f 1 - f 0) + (f (-1) - f 0)) = c₄ := by
  refine ⟨?_, ?_, ?_, ?_⟩ <;> ring

/-- The corner difference gives the mixed derivative `m` of every quadratic, whatever the rest of it is. -/
theorem corners (c₀ g₁ g₂ h₁ h₂ m : ℝ) :
    let f := fun x y : ℝ ↦ c₀ + g₁ * x + g₂ * y + h₁ * x ^ 2 / 2 + h₂ * y ^ 2 / 2 + m * x * y
    ((f 1 1 - f 1 (-1)) - (f (-1) 1 - f (-1) (-1))) / 4 = m := by
  ring

/-- With the values on the axes, the corners also give the mixed third derivative `t = ∂³f/∂x∂y²` and the mixed fourth
`u = ∂⁴f/∂x²∂y²`, whatever a quartic `a` along `x`, a quartic `b` along `y`, `m` and `s = ∂³f/∂x²∂y` are. -/
theorem corners_higher (c₀ a₁ a₂ a₃ a₄ b₁ b₂ b₃ b₄ m s t u : ℝ) :
    let f := fun x y : ℝ ↦ c₀ + (a₁ * x + a₂ * x ^ 2 + a₃ * x ^ 3 + a₄ * x ^ 4) +
      (b₁ * y + b₂ * y ^ 2 + b₃ * y ^ 3 + b₄ * y ^ 4) + m * x * y + s * x ^ 2 * y / 2 + t * x * y ^ 2 / 2 + u * x ^ 2 * y ^ 2 / 4
    ((f 1 1 - f (-1) 1) + (f 1 (-1) - f (-1) (-1))) / 2 - (f 1 0 - f (-1) 0) = t ∧
    ((f 1 1 - f 0 0) + (f (-1) (-1) - f 0 0)) + ((f 1 (-1) - f 0 0) + (f (-1) 1 - f 0 0)) -
      2 * (((f 1 0 - f 0 0) + (f (-1) 0 - f 0 0)) + ((f 0 1 - f 0 0) + (f 0 (-1) - f 0 0))) = u := by
  refine ⟨?_, ?_⟩ <;> ring

/-- Two opposite corners of three sources give `∂³f/∂x∂y∂z = w`: half of `f(1,1,1) − f(−1,−1,−1)`, less the odd
differences on the axes and the six mixed third derivatives `tᵢⱼ = ∂³f/∂ξᵢ∂ξⱼ²`. The even part `e`, whatever it is, drops out. -/
theorem corners_triple (g₁ g₂ g₃ a₁ a₂ a₃ t₁₂ t₂₁ t₂₃ t₃₂ t₃₁ t₁₃ w : ℝ) (e : ℝ → ℝ → ℝ → ℝ)
    (he : ∀ x y z, e (-x) (-y) (-z) = e x y z) :
    let f := fun x y z : ℝ ↦ e x y z + g₁ * x + g₂ * y + g₃ * z + a₁ * x ^ 3 + a₂ * y ^ 3 + a₃ * z ^ 3 +
      (t₁₂ * x * y ^ 2 + t₂₁ * y * x ^ 2 + t₂₃ * y * z ^ 2 + t₃₂ * z * y ^ 2 + t₃₁ * z * x ^ 2 + t₁₃ * x * z ^ 2) / 2 + w * x * y * z
    ((f 1 1 1 - f (-1) (-1) (-1)) - ((f 1 0 0 - f (-1) 0 0) + (f 0 1 0 - f 0 (-1) 0) + (f 0 0 1 - f 0 0 (-1))) -
      ((t₁₂ + t₂₁) + (t₂₃ + t₃₂) + (t₃₁ + t₁₃))) / 2 = w := by
  have h := he 1 1 1
  have h₁ := he 1 0 0
  have h₂ := he 0 1 0
  have h₃ := he 0 0 1
  simp only [neg_zero] at h₁ h₂ h₃
  simp only [h, h₁, h₂, h₃]
  ring

/-! ### Unit systems (`systems.rs`) -/

/-- The five base units. -/
structure Units where
  (m l t θ q : ℝ)

/-- A dimension: powers of mass, length, time, temperature and charge. -/
structure Dim where
  (m l t θ q : ℤ)

/-- `UnitSystem::unit`: the size of one unit of dimension `d`. -/
noncomputable def Units.unit (u : Units) (d : Dim) : ℝ :=
  u.m ^ d.m * u.l ^ d.l * u.t ^ d.t * u.θ ^ d.θ * u.q ^ d.q

/-- `Dim::times`. -/
def Dim.times (a b : Dim) : Dim := ⟨a.m + b.m, a.l + b.l, a.t + b.t, a.θ + b.θ, a.q + b.q⟩

/-- `Dim::pow`. -/
def Dim.pow (a : Dim) (n : ℤ) : Dim := ⟨a.m * n, a.l * n, a.t * n, a.θ * n, a.q * n⟩

/-- Every base unit has a size. -/
structure Units.Good (u : Units) : Prop where
  (m : u.m ≠ 0) (l : u.l ≠ 0) (t : u.t ≠ 0) (θ : u.θ ≠ 0) (q : u.q ≠ 0)

/-- Converting a product is converting its factors, so a formula that is right in one system is right in every
other. -/
theorem unit_times {u : Units} (h : u.Good) (a b : Dim) : u.unit (a.times b) = u.unit a * u.unit b := by
  simp only [Units.unit, Dim.times, zpow_add₀ h.m, zpow_add₀ h.l, zpow_add₀ h.t, zpow_add₀ h.θ, zpow_add₀ h.q]
  ring

theorem unit_pow (u : Units) (a : Dim) (n : ℤ) : u.unit (a.pow n) = u.unit a ^ n := by
  simp only [Units.unit, Dim.pow, zpow_mul, mul_zpow]

/-- `to_si` and `from_si` undo each other, and `convert` goes through SI. -/
theorem round_trip {u : Units} {d : Dim} (h : u.unit d ≠ 0) (x : ℝ) : x * u.unit d / u.unit d = x :=
  mul_div_cancel_right₀ x h

/-- The dimensions of `c`, `ħ`, `G`, `k` and `ε₀`. -/
def dimC : Dim := ⟨0, 1, -1, 0, 0⟩
def dimHbar : Dim := ⟨1, 2, -1, 0, 0⟩
def dimG : Dim := ⟨-1, 3, -2, 0, 0⟩
def dimK : Dim := ⟨1, 2, -2, -1, 0⟩
def dimEps : Dim := ⟨-1, -3, 2, 0, 2⟩

/-- A constant `X` of dimension `d` is the number 1 in the system `u` when its SI value is one unit. -/
def IsOne (u : Units) (d : Dim) (X : ℝ) : Prop := u.unit d = X

section Systems
set_option linter.unusedSimpArgs false -- one list of rules serves every constant
variable {c G ħ k κε : ℝ}

/-- `UnitSystem::geometrised`: with base units `Lc²/G, L, L/c, Lc⁴/(Gk)` and a charge unit of `q² = κε₀ m c² l`, all of
`c`, `G`, `k` and `κε₀` are 1. -/
theorem geometrised (hc : c ≠ 0) (hG : G ≠ 0) (hk : k ≠ 0) {L q : ℝ} (hL : L ≠ 0)
    (hq : q ^ 2 = κε * (L * c ^ 2 / G) * c ^ 2 * L) :
    let u : Units := ⟨L * c ^ 2 / G, L, L / c, L * c ^ 2 / G * c ^ 2 / k, q⟩
    IsOne u dimC c ∧ IsOne u dimG G ∧ IsOne u dimK k ∧ IsOne u dimEps κε := by
  refine ⟨?_, ?_, ?_, ?_⟩ <;>
    simp only [IsOne, Units.unit, dimC, dimG, dimK, dimEps, zpow_neg, zpow_zero, zpow_one, zpow_ofNat, hq] <;>
    field_simp

/-- `UnitSystem::energy`: with base units `E/c², ħc/E, ħ/E, E/k`, all of `c`, `ħ`, `k` and `κε₀` are 1. -/
theorem energy (hc : c ≠ 0) (hh : ħ ≠ 0) (hk : k ≠ 0) {E q : ℝ} (hE : E ≠ 0)
    (hq : q ^ 2 = κε * (E / c ^ 2) * c ^ 2 * (ħ * c / E)) :
    let u : Units := ⟨E / c ^ 2, ħ * c / E, ħ / E, E / k, q⟩
    IsOne u dimC c ∧ IsOne u dimHbar ħ ∧ IsOne u dimK k ∧ IsOne u dimEps κε := by
  refine ⟨?_, ?_, ?_, ?_⟩ <;>
    simp only [IsOne, Units.unit, dimC, dimHbar, dimK, dimEps, zpow_neg, zpow_zero, zpow_one, zpow_ofNat, hq] <;>
    field_simp

/-- `UnitSystem::planck`: with `m² = ħc/G`, `l = ħ/(mc)`, `t = l/c`, `θ = mc²/k`, all of `c`, `ħ`, `G` and `k` are 1.
`reduced_planck` is the same with `8πG` for `G`. -/
theorem planck (hc : c ≠ 0) (hh : ħ ≠ 0) (hG : G ≠ 0) (hk : k ≠ 0) {m q : ℝ} (hm : m ≠ 0)
    (h : m ^ 2 = ħ * c / G) :
    let u : Units := ⟨m, ħ / (m * c), ħ / (m * c) / c, m * c ^ 2 / k, q⟩
    IsOne u dimC c ∧ IsOne u dimHbar ħ ∧ IsOne u dimG G ∧ IsOne u dimK k := by
  have hG' : G * m ^ 2 = ħ * c := by rw [h]; field_simp
  refine ⟨?_, ?_, ?_, ?_⟩
  · simp only [IsOne, Units.unit, dimC, zpow_neg, zpow_zero, zpow_one]; field_simp
  · simp only [IsOne, Units.unit, dimHbar, zpow_neg, zpow_zero, zpow_one, zpow_ofNat]; field_simp
  · simp only [IsOne, Units.unit, dimG, zpow_neg, zpow_zero, zpow_one, zpow_ofNat]
    field_simp
    linear_combination -hG'
  · simp only [IsOne, Units.unit, dimK, zpow_neg, zpow_zero, zpow_one, zpow_ofNat]; field_simp

/-- `GM` in geometrised units does not involve `G`: the factor is the same for any two values of it. Hence no error
of `G` enters (`power_of_g` is 0). -/
theorem gm_free_of_g (L q q' θ θ' G' : ℝ) :
    (⟨L * c ^ 2 / G, L, L / c, θ, q⟩ : Units).unit ⟨0, 3, -2, 0, 0⟩
      = (⟨L * c ^ 2 / G', L, L / c, θ', q'⟩ : Units).unit ⟨0, 3, -2, 0, 0⟩ := by
  simp only [Units.unit, zpow_zero]

/-- A mass does: its factor scales as `1/G`. -/
theorem mass_in_g (hG : G ≠ 0) {s : ℝ} (hs : s ≠ 0) (L : ℝ) :
    L * c ^ 2 / (s * G) = s⁻¹ * (L * c ^ 2 / G) := by
  field_simp

end Systems

/-! ### The powers in a factor (`Base::g2`, `eps2`) -/

/-- **`power_of_g`** and **`power_of_epsilon0`**: when a constant is `s` times as large and each base unit then `s^{eᵢ/2}` times, the unit
of a dimension is `s` to the power `½ Σ eᵢ nᵢ` times as large. -/
theorem power_in_unit {s : ℝ} (hs : 0 < s) (e b : Fin 5 → ℝ) (n : Fin 5 → ℤ) :
    ∏ i, (s ^ (e i / 2) * b i) ^ n i = s ^ (1 / 2 * ∑ i, e i * n i) * ∏ i, b i ^ n i := by
  simp only [mul_zpow, Finset.prod_mul_distrib]
  congr 1
  rw [Finset.mul_sum, Real.rpow_sum_of_pos hs]
  refine Finset.prod_congr rfl fun i _ => ?_
  rw [← Real.rpow_intCast, ← Real.rpow_mul hs.le]; congr 1; ring

/-- The `g2` of `geometrised` (`−2, 0, 0, −2, −1`) and of `planck` (`−1, 1, 1, −1, 0`): how each base unit goes with `G`. -/
theorem powers_of_g {s c G ħ k κε L : ℝ} (hs : 0 < s) (hc : 0 < c) (hG : 0 < G) (hh : 0 < ħ) :
    let m := fun G => L * c / G * c
    let M := fun G => √(ħ * c / G)
    let l := fun G => ħ / (M G * c)
    (m (s * G) = s ^ (-2 / 2 : ℝ) * m G ∧ m (s * G) * c / k * c = s ^ (-2 / 2 : ℝ) * (m G * c / k * c) ∧
      c * √(κε * m (s * G) * L) = s ^ (-1 / 2 : ℝ) * (c * √(κε * m G * L))) ∧
    (M (s * G) = s ^ (-1 / 2 : ℝ) * M G ∧ l (s * G) = s ^ (1 / 2 : ℝ) * l G ∧ l (s * G) / c = s ^ (1 / 2 : ℝ) * (l G / c) ∧
      M (s * G) * c / k * c = s ^ (-1 / 2 : ℝ) * (M G * c / k * c) ∧
      c * √(κε * M (s * G) * l (s * G)) = s ^ (0 / 2 : ℝ) * (c * √(κε * M G * l G))) := by
  intro m M l
  have h1 : s ^ (-2 / 2 : ℝ) = 1 / s := by rw [show (-2 / 2 : ℝ) = -1 by norm_num, Real.rpow_neg_one, one_div]
  have h2 : s ^ (-1 / 2 : ℝ) = 1 / √s := by
    rw [show (-1 / 2 : ℝ) = -(1 / 2) by norm_num, Real.rpow_neg hs.le, ← Real.sqrt_eq_rpow, one_div]
  have h3 : s ^ (1 / 2 : ℝ) = √s := (Real.sqrt_eq_rpow s).symm
  have rs := Real.sqrt_pos.mpr hs
  have a : m (s * G) = 1 / s * m G := by simp only [m]; field_simp
  have b : M (s * G) = 1 / √s * M G := by
    simp only [M]; rw [show ħ * c / (s * G) = 1 / s * (ħ * c / G) by field_simp, Real.sqrt_mul (by positivity), Real.sqrt_div zero_le_one,
      Real.sqrt_one]
  have hM : 0 < M G := Real.sqrt_pos.mpr (by positivity)
  have d : l (s * G) = √s * l G := by simp only [l]; rw [b]; field_simp
  have ml : M (s * G) * l (s * G) = M G * l G := by rw [b, d]; field_simp
  rw [h1, h2, h3]
  refine ⟨⟨a, by rw [a]; ring, ?_⟩, b, d, by rw [d]; ring, by rw [b]; ring, ?_⟩
  · rw [a, show κε * (1 / s * m G) * L = 1 / s * (κε * m G * L) by ring, Real.sqrt_mul (by positivity), Real.sqrt_div zero_le_one,
      Real.sqrt_one]; ring
  · rw [zero_div, Real.rpow_zero, one_mul, mul_assoc κε, ml, ← mul_assoc]

/-- The `eps2` of a charge unit is 1, and of the others 0: only `with_charge` has `ε₀` in it. -/
theorem power_of_eps {s κ ε m l c : ℝ} (hs : 0 < s) :
    c * √(κ * (s * ε) * m * l) = s ^ (1 / 2 : ℝ) * (c * √(κ * ε * m * l)) := by
  rw [show κ * (s * ε) * m * l = s * (κ * ε * m * l) by ring, Real.sqrt_mul hs.le, Real.sqrt_eq_rpow s]; ring

/-- `energy_power` and `length_power`: what a quantity becomes when the free unit is `s` times as large. In `energy` the bases go as
`s, 1/s, 1/s, s, 1`, in `geometrised` as `s, s, s, s, s`. -/
theorem free_unit {u : Units} {s : ℝ} (hs : s ≠ 0) (d : Dim) :
    (⟨s * u.m, s⁻¹ * u.l, s⁻¹ * u.t, s * u.θ, u.q⟩ : Units).unit d = s ^ (d.m - d.l - d.t + d.θ) * u.unit d ∧
    (⟨s * u.m, s * u.l, s * u.t, s * u.θ, s * u.q⟩ : Units).unit d = s ^ (d.m + d.l + d.t + d.θ + d.q) * u.unit d := by
  constructor
  · simp only [Units.unit, mul_zpow, zpow_add₀ hs, zpow_sub₀ hs, inv_zpow']
    simp only [zpow_neg]; ring
  · simp only [Units.unit, mul_zpow, zpow_add₀ hs]; ring

/-! ### The signature (`conventions.rs`) -/

/-- `Signature::factor`: an expression with `n` metrics in it, each of them `−η` for `η`, changes by `(−1)ⁿ`. -/
theorem signature_factor {ι : Type*} (s : Finset ι) (η : ι → ℝ) :
    ∏ i ∈ s, -η i = (-1) ^ s.card * ∏ i ∈ s, η i := by
  rw [← Finset.prod_const, ← Finset.prod_mul_distrib]
  simp

/-- `Covector::raise` undoes `Signature::lower` in either convention (`e = ±1`), and lowering then contracting is the
dot product. -/
theorem raise_lower {e : ℝ} (he : e ^ 2 = 1) (t x t' x' : ℝ) :
    e * (e * t) = t ∧ -e * (-e * x) = x ∧ e * t * t' + -e * x * x' = e * (t * t' - x * x') := by
  refine ⟨?_, ?_, ?_⟩
  · linear_combination t * he
  · linear_combination x * he
  · ring

end SRKitChecks.Uncertain
