/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Spinors
import SRKitChecks.Conformal
import Mathlib.Analysis.InnerProductSpace.Basic
import Mathlib.Analysis.SpecialFunctions.Complex.Arg
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Inverse
import Mathlib.Data.List.Sort

/-!
# Planes, clocks along a chain, sampled motion and the inbox (SRKit)

The parts of `lorentz`, `vec3`, `plan`, `worldline`, `roots`, `srkit-gravity/view`, `srkit-log`, `srkit-flrw` and
`srkit-gr` that the other files leave out.
-/

namespace SRKitChecks.Views

open Real

/-! ### Directions and planes -/

section Planes
variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

/-- **`Vec3::perpendicular` and `plane_through`'s normal**: with `u` a unit vector, `p = a − (a·u)u` is at right angles
to `u`, and no unit vector at right angles to `u` is nearer to `a` than `p/|p|`. For `perpendicular`, `a` is the `z`
axis (`(u × a) × u = p`); for the plane, the normal nearest `z` is the least tilt from `xy`. -/
theorem nearest_normal {u : V} (hu : ‖u‖ = 1) (a : V) :
    let p := a - inner ℝ a u • u
    inner ℝ p u = (0 : ℝ) ∧ ‖p‖ ^ 2 = ‖a‖ ^ 2 - inner ℝ a u ^ 2 ∧
      (p ≠ 0 → ‖(1 / ‖p‖) • p‖ = 1 ∧ ∀ e : V, ‖e‖ = 1 → inner ℝ e u = (0 : ℝ) →
        inner ℝ e a ≤ (inner ℝ ((1 / ‖p‖) • p) a : ℝ)) := by
  intro p
  have huu : inner ℝ u u = (1 : ℝ) := by rw [real_inner_self_eq_norm_sq, hu, one_pow]
  have h1 : inner ℝ p u = (0 : ℝ) := by simp only [p, inner_sub_left, inner_smul_left, huu]; simp
  have h2 : ‖p‖ ^ 2 = ‖a‖ ^ 2 - inner ℝ a u ^ 2 := by
    rw [← real_inner_self_eq_norm_sq, ← real_inner_self_eq_norm_sq]
    simp only [p, inner_sub_left, inner_sub_right, inner_smul_left, inner_smul_right, huu, real_inner_comm u a]
    simp; ring
  refine ⟨h1, h2, fun hp => ?_⟩
  have hn : 0 < ‖p‖ := norm_pos_iff.mpr hp
  have h3 : inner ℝ p a = ‖p‖ ^ 2 := by
    rw [← real_inner_self_eq_norm_sq]
    conv_lhs => rw [show a = p + inner ℝ a u • u by simp [p]]
    rw [inner_add_right, inner_smul_right, h1, mul_zero, add_zero]
  refine ⟨by rw [norm_smul, norm_div, norm_one, norm_norm]; field_simp, fun e he heu => ?_⟩
  have h4 : inner ℝ e a = (inner ℝ e p : ℝ) := by simp only [p, inner_sub_right, inner_smul_right, heu]; simp
  rw [h4, inner_smul_left, h3]
  have := real_inner_le_norm e p
  rw [he, one_mul] at this
  refine this.trans (le_of_eq ?_)
  simp; field_simp

/-- **`orbit_entry` from outside**: with `cos θ = r/D`, the line from `D e₁` to `q = r(cos θ e₁ + sin θ e₂)` touches
the circle at `q`: it runs along the orbit's velocity `−sin θ e₁ + cos θ e₂` there, and is `√(D² − r²)` long. -/
theorem tangent_entry {e₁ e₂ : V} {r D θ : ℝ} (hr : 0 < r) (hD : r < D) (hθ : θ = arccos (r / D)) :
    r • (cos θ • e₁ + sin θ • e₂) - D • e₁ = √(D ^ 2 - r ^ 2) • (-(sin θ) • e₁ + cos θ • e₂) := by
  have hD0 : 0 < D := hr.trans hD
  have hc : cos θ = r / D := by
    rw [hθ, cos_arccos (by have := div_pos hr hD0; linarith) (by rw [div_le_one hD0]; exact hD.le)]
  have hs : sin θ = √(D ^ 2 - r ^ 2) / D := by
    rw [hθ, sin_arccos, show 1 - (r / D) ^ 2 = (D ^ 2 - r ^ 2) / D ^ 2 by field_simp, sqrt_div (by nlinarith),
      sqrt_sq hD0.le]
  have h2 := sq_sqrt (show 0 ≤ D ^ 2 - r ^ 2 by nlinarith)
  rw [hc, hs]
  generalize √(D ^ 2 - r ^ 2) = q at *
  have e1 : r * (r / D) - D = q * -(q / D) := by field_simp; linear_combination h2
  have e2 : r * (q / D) = q * (r / D) := by ring
  rw [smul_add, smul_smul, smul_smul, smul_add, smul_smul, smul_smul, ← e1, ← e2, sub_smul]; abel

/-- **`Quat::rotation_vector`**: for a unit quaternion `(w, v)` with `w ≥ 0`, `v ≠ 0`, the vector `ρ = 2 atan2(|v|, w) v/|v|`
has length in `[0, π]` and gives the quaternion back: `w = cos(|ρ|/2)`, `v = sin(|ρ|/2) ρ/|ρ|`. (The code first
changes the sign of a quaternion with `w < 0`, which is the same rotation.) -/
theorem rotation_vector {w : ℝ} {v : V} (hw : 0 ≤ w) (hv : v ≠ 0) (h : w ^ 2 + ‖v‖ ^ 2 = 1) :
    let ρ := (2 * Complex.arg ⟨w, ‖v‖⟩ / ‖v‖) • v
    0 < ‖ρ‖ ∧ ‖ρ‖ ≤ π ∧ cos (‖ρ‖ / 2) = w ∧ (sin (‖ρ‖ / 2) / ‖ρ‖) • ρ = v := by
  intro ρ
  have hs : 0 < ‖v‖ := norm_pos_iff.mpr hv
  have hz : (⟨w, ‖v‖⟩ : ℂ) ≠ 0 := fun h0 => hs.ne' (by simpa using congrArg Complex.im h0)
  have hn : ‖(⟨w, ‖v‖⟩ : ℂ)‖ = 1 := by
    rw [← sq_eq_sq₀ (norm_nonneg _) zero_le_one, Complex.sq_norm, Complex.normSq_mk]; linarith
  have a1 : cos (Complex.arg ⟨w, ‖v‖⟩) = w := by rw [Complex.cos_arg hz, hn, div_one]
  have a2 : sin (Complex.arg ⟨w, ‖v‖⟩) = ‖v‖ := by rw [Complex.sin_arg, hn, div_one]
  have a3 : 0 < Complex.arg ⟨w, ‖v‖⟩ := by
    refine lt_of_le_of_ne (Complex.arg_nonneg_iff.mpr hs.le) fun h0 => ?_
    rw [← h0, sin_zero] at a2; exact hs.ne a2
  have a4 : Complex.arg ⟨w, ‖v‖⟩ ≤ π / 2 := by
    have := Complex.abs_arg_le_pi_div_two_iff.mpr (show 0 ≤ (⟨w, ‖v‖⟩ : ℂ).re from hw)
    exact (le_abs_self _).trans this
  have hρ : ‖ρ‖ = 2 * Complex.arg ⟨w, ‖v‖⟩ := by
    simp only [ρ]; rw [norm_smul, norm_eq_abs, abs_of_pos (by positivity)]; field_simp
  rw [hρ, mul_div_cancel_left₀ _ two_ne_zero, a1, a2]
  refine ⟨by positivity, by linarith, rfl, ?_⟩
  simp only [ρ]; rw [smul_smul]
  rw [show ‖v‖ / (2 * Complex.arg ⟨w, ‖v‖⟩) * (2 * Complex.arg ⟨w, ‖v‖⟩ / ‖v‖) = 1 by field_simp, one_smul]

end Planes

/-- **`Lorentz::sky_to_body`** is the inverse of the frame `B(φ)R` applied to the photon: first `B(−φ)`, then `R⁻¹`. -/
theorem sky_to_body (B R : Spinors.M2) (v : Spinors.Vec4) :
    Spinors.apply (B * R).inv v = Spinors.apply R.inv (Spinors.apply B.inv v) := by
  rw [← Spinors.apply_mul]; congr 1
  ext1 <;> simp [Spinors.M2.inv] <;> ring

/-! ### `roots::newton`, `worldline::{anchor, tau, t_of_tau}` -/

/-- **One step of the bracketed Newton search keeps the root**: `f` rises and `f r = 0`. -/
theorem newton_bracket {f : ℝ → ℝ} (hf : StrictMono f) {r a b t : ℝ} (h0 : f r = 0) (ha : a ≤ r) (hb : r ≤ b)
    (ht : a ≤ t) (ht' : t ≤ b) (g : ℝ) :
    let a' := if 0 < f t then a else t
    let b' := if 0 < f t then t else b
    let n := if a' < g ∧ g < b' then g else (a' + b') / 2
    a ≤ a' ∧ b' ≤ b ∧ a' ≤ r ∧ r ≤ b' ∧ a' ≤ n ∧ n ≤ b' ∧ |n - r| ≤ b' - a' := by
  intro a' b' n
  have key : a ≤ a' ∧ b' ≤ b ∧ a' ≤ r ∧ r ≤ b' := by
    simp only [a', b']
    split_ifs with h
    · exact ⟨le_rfl, ht', ha, (hf.lt_iff_lt.mp (by rw [h0]; exact h)).le⟩
    · exact ⟨ht, le_rfl, hf.le_iff_le.mp (by rw [h0]; exact not_lt.mp h), hb⟩
  obtain ⟨k1, k2, k3, k4⟩ := key
  have hn : a' ≤ n ∧ n ≤ b' := by
    simp only [n]; split_ifs with h
    · exact ⟨h.1.le, h.2.le⟩
    · constructor <;> linarith
  exact ⟨k1, k2, k3, k4, hn.1, hn.2, by rw [abs_le]; constructor <;> linarith [hn.1, hn.2]⟩

/-- **When it stops on a small step the root is that close too**, up to the ratio of the slopes: with
`0 < m ≤ f' ≤ M`, `|n − r| ≤ (M/m) |n − t|`. For a light cone the slope is `1 ∓ v·k̂`, so `M/m ≤ (1 + β)/(1 − β)`. -/
theorem newton_stop {f f' : ℝ → ℝ} {m M : ℝ} (hm : 0 < m) (hf : ∀ x, HasDerivAt f (f' x) x) (h1 : ∀ x, m ≤ f' x)
    (h2 : ∀ x, f' x ≤ M) {r t : ℝ} (h0 : f r = 0) : |t - f t / f' t - r| ≤ M / m * |f t / f' t| := by
  have ht : 0 < f' t := hm.trans_le (h1 t)
  obtain ⟨g, hg1, hg2, hg⟩ : ∃ g, m ≤ g ∧ g ≤ M ∧ f t = g * (t - r) := by
    rcases lt_trichotomy t r with h | h | h
    · obtain ⟨c, _, hc⟩ := exists_hasDerivAt_eq_slope f f' h (HasDerivAt.continuousOn fun x _ => hf x) fun x _ => hf x
      exact ⟨f' c, h1 c, h2 c, by rw [hc, h0]; have : r - t ≠ 0 := by linarith
                                  field_simp; ring⟩
    · exact ⟨f' t, h1 t, h2 t, by rw [h, h0, sub_self, mul_zero]⟩
    · obtain ⟨c, _, hc⟩ := exists_hasDerivAt_eq_slope f f' h (HasDerivAt.continuousOn fun x _ => hf x) fun x _ => hf x
      exact ⟨f' c, h1 c, h2 c, by rw [hc, h0]; have : t - r ≠ 0 := by linarith
                                  field_simp; ring⟩
  have hg0 : 0 < g := hm.trans_le hg1
  have e1 : t - f t / f' t - r = (f' t - g) / g * (f t / f' t) := by
    have : t - r = f t / g := by rw [hg]; field_simp
    rw [show t - f t / f' t - r = (t - r) - f t / f' t by ring, this]; field_simp
  rw [e1, abs_mul]
  refine mul_le_mul_of_nonneg_right ?_ (abs_nonneg _)
  rw [abs_div, abs_of_pos hg0, div_le_div_iff₀ hg0 hm]
  have hd : |f' t - g| ≤ M := abs_le.mpr ⟨by linarith [h2 t], by linarith [h2 t]⟩
  exact mul_le_mul hd hg1 hm.le (hm.le.trans (hg1.trans hg2))

/-- **`Worldline::{recv, send}`**: `f` rises along the whole worldline, so the segment that holds the root is the last
one that starts at or before it, and the binary search over the starts finds that one. -/
theorem segment_search {f : ℝ → ℝ} (hf : StrictMono f) {r : ℝ} (h0 : f r = 0) {t₀ : ℕ → ℝ} (i : ℕ) :
    (f (t₀ i) ≤ 0 ∧ 0 < f (t₀ (i + 1))) ↔ t₀ i ≤ r ∧ r < t₀ (i + 1) := by
  rw [← h0, hf.le_iff_le, hf.lt_iff_lt]

/-- **`Trip::light_cone_tau`'s bracket**: off the line of flight the light takes longer than along it, by at most
`across`, so the answer lies between the two answers on the line. -/
theorem off_axis (d : ℝ) {w : ℝ} (hw : 0 ≤ w) : |d| ≤ √(d ^ 2 + w ^ 2) ∧ √(d ^ 2 + w ^ 2) ≤ |d| + w := by
  constructor
  · rw [← sqrt_sq_eq_abs]; exact sqrt_le_sqrt (by nlinarith)
  · refine sqrt_le_iff.mpr ⟨by positivity, ?_⟩
    nlinarith [sq_abs d, mul_nonneg (abs_nonneg d) hw]

/-- **`reach`'s equation has one root**: under thrust `a` at heading `χ` the rapidity `asinh |u|` falls no faster than
`a`, so `t₁ + φ₁(t₁)/a` never falls. Here `|u|² = u_a² + u_s²`, `γ² = 1 + |u|²`, and the rate of `|u|²/2` is `aγA`
with `A² ≤ |u|²`; dividing by `|u|γ` gives `|φ₁'| ≤ a`. -/
theorem reach_rate (φ s χ : ℝ) :
    let ua := cosh φ * sinh s * cos χ + sinh φ * cosh s
    let us := sinh s * sin χ
    let γ := cosh φ * cosh s + sinh φ * sinh s * cos χ
    let A := cosh φ * sinh s + sinh φ * cosh s * cos χ
    γ ^ 2 = 1 + (ua ^ 2 + us ^ 2) ∧
      ua * (cosh φ * cosh s * cos χ + sinh φ * sinh s) + us * (cosh s * sin χ) = γ * A ∧ A ^ 2 ≤ ua ^ 2 + us ^ 2 := by
  intro ua us γ A
  have h1 := cosh_sq φ; have h2 := cosh_sq s; have h3 := sin_sq_add_cos_sq χ
  have e : γ ^ 2 = 1 + (ua ^ 2 + us ^ 2) := by
    simp only [γ, ua, us]
    generalize cosh φ = p at *; generalize sinh φ = q at *; generalize cosh s = c at *; generalize sinh s = t at *
    generalize cos χ = x at *; generalize sin χ = y at *
    linear_combination (c ^ 2 - t ^ 2 * x ^ 2) * h1 + h2 - t ^ 2 * h3
  refine ⟨e, ?_, ?_⟩
  · simp only [γ, ua, us, A]
    generalize cosh φ = p at *; generalize sinh φ = q at *; generalize cosh s = c at *; generalize sinh s = t at *
    generalize cos χ = x at *; generalize sin χ = y at *
    linear_combination (-(c * t * (1 - x ^ 2))) * h1 + c * t * h3
  · have : γ ^ 2 - 1 - A ^ 2 = sinh φ ^ 2 * sin χ ^ 2 := by
      simp only [γ, A]
      generalize cosh φ = p at *; generalize sinh φ = q at *; generalize cosh s = c at *; generalize sinh s = t at *
      generalize cos χ = x at *; generalize sin χ = y at *
      linear_combination (c ^ 2 - t ^ 2) * h1 + (q ^ 2 + 1 - q ^ 2 * x ^ 2) * h2 - q ^ 2 * h3
    have h4 : 0 ≤ sinh φ ^ 2 * sin χ ^ 2 := by positivity
    linarith

section Chain
variable {n : ℕ} {t₀ τ₀ : ℕ → ℝ} {d : ℕ → ℝ → ℝ}

/-- **`anchor`** sets `τ₀(i + 1) = τ₀(i) + Δτᵢ(t₀(i + 1))`, forwards and backwards from the anchor. Then proper time is
continuous at every joint and increases along the chain, so `find_tau` lands on the segment `find` does, and
**`t_of_tau` undoes `tau`**. -/
theorem anchored (h0 : ∀ i, d i (t₀ i) = 0) (hd : ∀ i, StrictMono (d i)) (ha : ∀ i, τ₀ (i + 1) = τ₀ i + d i (t₀ (i + 1)))
    (i : ℕ) (t : ℝ) :
    τ₀ i + d i (t₀ (i + 1)) = τ₀ (i + 1) + d (i + 1) (t₀ (i + 1)) ∧
      (t₀ i ≤ t ↔ τ₀ i ≤ τ₀ i + d i t) ∧ (t < t₀ (i + 1) ↔ τ₀ i + d i t < τ₀ (i + 1)) := by
  refine ⟨by rw [h0, add_zero, ha], ?_, ?_⟩
  · rw [le_add_iff_nonneg_right, ← h0 i, (hd i).le_iff_le]
  · rw [ha, add_lt_add_iff_left, (hd i).lt_iff_lt]

end Chain

/-! ### `srkit-gravity::view` and `srkit-log` -/

/-- **`History::state`**: the cubic through two samples has their positions and velocities at both ends, and the
velocity returned is its derivative. (In components.) -/
theorem hermite (x₀ v₀ x₁ v₁ t₀ : ℝ) {h : ℝ} (hh : h ≠ 0) :
    let S := fun t => (t - t₀) / h
    let x := fun t => x₀ * (2 * S t ^ 3 - 3 * S t ^ 2 + 1) + v₀ * ((S t ^ 3 - 2 * S t ^ 2 + S t) * h) +
      x₁ * (-2 * S t ^ 3 + 3 * S t ^ 2) + v₁ * ((S t ^ 3 - S t ^ 2) * h)
    let v := fun t => x₀ * ((6 * S t ^ 2 - 6 * S t) / h) + v₀ * (3 * S t ^ 2 - 4 * S t + 1) +
      x₁ * ((-6 * S t ^ 2 + 6 * S t) / h) + v₁ * (3 * S t ^ 2 - 2 * S t)
    (∀ t, HasDerivAt x (v t) t) ∧ x t₀ = x₀ ∧ v t₀ = v₀ ∧ x (t₀ + h) = x₁ ∧ v (t₀ + h) = v₁ := by
  intro S x v
  have hS : ∀ t, HasDerivAt S (1 / h) t := fun t => ((hasDerivAt_id' t).sub_const t₀).div_const h
  have s0 : S t₀ = 0 := by simp [S]
  have s1 : S (t₀ + h) = 1 := by simp only [S]; field_simp; ring
  refine ⟨fun t => ?_, by simp only [x, s0]; ring, by simp only [v, s0]; ring, by simp only [x, s1]; ring,
    by simp only [v, s1]; ring⟩
  have h3 := (hS t).fun_pow 3; have h2 := (hS t).fun_pow 2
  refine (((((((h3.const_mul 2).sub (h2.const_mul 3)).add_const 1).const_mul x₀).add
    ((((h3.sub (h2.const_mul 2)).add (hS t)).mul_const h).const_mul v₀)).add
    (((h3.const_mul (-2)).add (h2.const_mul 3)).const_mul x₁)).add
    (((h3.sub h2).mul_const h).const_mul v₁)).congr_deriv ?_
  simp only [v]; push_cast; field_simp; ring

/-- **`Inbox::read`**: the pending arrivals are kept in order of arrival, and a read hands over the first ones up to
the first that is later than `t`: exactly those that have arrived. -/
theorem inbox_read {α : Type*} (f : α → ℝ) (t : ℝ) {l : List α} (hl : l.Pairwise fun a b => f a ≤ f b) :
    l.takeWhile (fun a => f a ≤ t) = l.filter fun a => f a ≤ t := by
  induction l with
  | nil => rfl
  | cons a l ih =>
    rw [List.pairwise_cons] at hl
    by_cases h : f a ≤ t
    · rw [List.takeWhile_cons_of_pos (by simpa using h), List.filter_cons_of_pos (by simpa using h), ih hl.2]
    · rw [List.takeWhile_cons_of_neg (by simpa using h), List.filter_cons_of_neg (by simpa using h)]
      symm; rw [List.filter_eq_nil_iff]
      intro b hb; have := hl.1 b hb; simp only [decide_eq_true_eq]; linarith [not_le.mp h]

/-- **Two reads give what one would** (`known_by` is one read of a new inbox): nothing twice, nothing missed. -/
theorem inbox_twice {α : Type*} (f : α → ℝ) {t t' : ℝ} (ht : t ≤ t') (l : List α) :
    l.takeWhile (fun a => f a ≤ t) ++ (l.dropWhile fun a => f a ≤ t).takeWhile (fun a => f a ≤ t') =
      l.takeWhile fun a => f a ≤ t' := by
  induction l with
  | nil => rfl
  | cons a l ih =>
    by_cases h : f a ≤ t
    · rw [List.takeWhile_cons_of_pos (by simpa using h), List.dropWhile_cons_of_pos (by simpa using h), List.cons_append,
        ih, List.takeWhile_cons_of_pos (by simpa using h.trans ht)]
    · rw [List.takeWhile_cons_of_neg (by simpa using h), List.dropWhile_cons_of_neg (by simpa using h), List.nil_append]

/-! ### The expanding universe: shares, last light, thrust; light bending -/

/-- `last_light_gain`: photons still to come after `t` number `A n e^{−3ht}/(3h)`; the moment that is one moves by
`ln(factor)/(3h)` when the area `A` grows by `factor`. -/
theorem last_light_gain {h N k : ℝ} (hh : 0 < h) (hN : 0 < N) (hk : 0 < k) {t t' : ℝ} (h1 : N * exp (-3 * h * t) / (3 * h) = 1)
    (h2 : k * N * exp (-3 * h * t') / (3 * h) = 1) : t' - t = log k / (3 * h) := by
  have e1 : N * exp (-3 * h * t) = k * N * exp (-3 * h * t') := by
    rw [div_eq_one_iff_eq (by positivity)] at h1 h2; rw [h1, h2]
  have e2 : exp (3 * h * (t' - t)) = k := by
    have : exp (3 * h * (t' - t)) = exp (-3 * h * t) / exp (-3 * h * t') := by rw [← exp_sub]; ring_nf
    rw [this, div_eq_iff (exp_pos _).ne']
    have := mul_left_cancel₀ hN.ne' (show N * exp (-3 * h * t) = N * (k * exp (-3 * h * t')) by rw [e1]; ring)
    exact this
  rw [← e2, log_exp]; field_simp

/-- and that count is the integral of the rate -/
theorem photons_left {h : ℝ} (hh : h ≠ 0) (N t : ℝ) :
    HasDerivAt (fun t => N * exp (-3 * h * t) / (3 * h)) (-(N * exp (-3 * h * t))) t := by
  have h1 : HasDerivAt (fun t => -3 * h * t) (-3 * h) t := by simpa using (hasDerivAt_id' t).const_mul (-3 * h)
  refine ((h1.exp.const_mul N).div_const (3 * h)).congr_deriv ?_
  field_simp

/-- **`reach_mass`**: `ρ_m a³ (4π/3) χ³ = c³F³/(2Gh)` with `χ = cF/(a_eq h)` and `8πGρ_m/3 = h²(a_eq/a)³` (Friedmann). -/
theorem reach_mass {G ρ a s h c F : ℝ} (hG : G ≠ 0) (ha : a ≠ 0) (hs : s ≠ 0) (hh : h ≠ 0)
    (hρ : 8 * π * G * ρ / 3 = h ^ 2 * (s / a) ^ 3) :
    ρ * a ^ 3 * (4 * π / 3 * (c * F / (s * h)) ^ 3) = c ^ 3 * F ^ 3 / (2 * G * h) := by
  have e : ρ * π = 3 * h ^ 2 * s ^ 3 / (8 * G * a ^ 3) := by
    field_simp at hρ ⊢; linear_combination hρ
  rw [show ρ * a ^ 3 * (4 * π / 3 * (c * F / (s * h)) ^ 3) = ρ * π * (4 / 3 * a ^ 3 * (c * F / (s * h)) ^ 3) by ring, e]
  field_simp; ring

/-- **`de_sitter_thrust_proper_time`**, second form: along `u' = h(U − u)`, `u = sinh φ`, `U = sinh ψ`,
`[h t + 2 ln cosh((ψ + φ)/2)]/(h cosh ψ)` runs at `1/γ`. -/
theorem deSitter_tau {h ψ t : ℝ} (hh : h ≠ 0) {φ : ℝ → ℝ} (hφ : HasDerivAt φ (h * (sinh ψ - sinh (φ t)) / cosh (φ t)) t) :
    HasDerivAt (fun t => (h * t + 2 * log (cosh ((ψ + φ t) / 2))) / (h * cosh ψ)) (1 / cosh (φ t)) t := by
  have h1 := ((hφ.const_add ψ).div_const 2).cosh.log (cosh_pos _).ne'
  refine ((((hasDerivAt_id' t).const_mul h).add (h1.const_mul 2)).div_const (h * cosh ψ)).congr_deriv ?_
  obtain ⟨p, q, e1, e2⟩ : ∃ p q, ψ = p + q ∧ φ t = p - q := ⟨(ψ + φ t) / 2, (ψ - φ t) / 2, by ring, by ring⟩
  have c1 := cosh_pos p; have c2 := cosh_pos (p + q); have c3 := cosh_pos (p - q)
  rw [e2, e1, show (p + q + (p - q)) / 2 = p by ring]
  have k1 : sinh (p + q) - sinh (p - q) = 2 * cosh p * sinh q := by rw [sinh_add, sinh_sub]; ring
  have k2 : cosh (p + q) = cosh (p - q) + 2 * sinh p * sinh q := by rw [cosh_add, cosh_sub]; ring
  rw [k1]; field_simp; rw [k2]

/-- **and the first form is the same**: `2 atanh ρ = h t + 2 ln cosh x₁ − 2 ln cosh x₀`, `ρ = Γ(1 − D)/(γ₁ + γ₀D)`,
`D = e^{−ht}`; that is `(1 + ρ)/(1 − ρ) = cosh²x₁/(D cosh²x₀)`, `2 cosh²x = 1 + Γγ + Uu`. -/
theorem deSitter_forms {U Γ u₀ γ₀ u₁ γ₁ D : ℝ} (hΓ : Γ ^ 2 = 1 + U ^ 2) (h0 : γ₀ ^ 2 = 1 + u₀ ^ 2) (h1 : γ₁ ^ 2 = 1 + u₁ ^ 2)
    (hu : u₁ = u₀ * D + U * (1 - D)) (hD : D ≠ 0) (hx : 1 + Γ * γ₀ + U * u₀ ≠ 0) (hy : γ₁ + γ₀ * D ≠ 0) :
    let ρ := Γ * (1 - D) / (γ₁ + γ₀ * D)
    (1 + Γ * γ₁ + U * u₁) / (D * (1 + Γ * γ₀ + U * u₀)) * (1 - ρ) = 1 + ρ := by
  intro ρ
  simp only [ρ]
  subst hu
  generalize hy' : γ₁ + γ₀ * D = y at *
  rw [div_mul_eq_mul_div, div_eq_iff (mul_ne_zero hD hx)]
  field_simp
  rw [← hy']
  linear_combination Γ * h1 - Γ * D ^ 2 * h0 - (1 - D) * (γ₁ + γ₀ * D) * hΓ

/-- **`deflection_angle`, `α = 4m/b`** (`m = GM/c²`): the sideways pull `2m b/(b² + x²)^{3/2}` of an index `1 + 2m/r`,
twice Newton's, summed along the straight line `x`. -/
theorem deflection_angle {m b : ℝ} (hb : 0 < b) :
    (∀ x, HasDerivAt (fun x => 2 * m * x / (b * √(b ^ 2 + x ^ 2))) (2 * m * b / √(b ^ 2 + x ^ 2) ^ 3) x) ∧
      Filter.Tendsto (fun x => 2 * m * x / (b * √(b ^ 2 + x ^ 2)) - 2 * m * -x / (b * √(b ^ 2 + (-x) ^ 2))) Filter.atTop
        (nhds (4 * m / b)) := by
  have hp : ∀ x : ℝ, 0 < b ^ 2 + x ^ 2 := fun x => by positivity
  constructor
  · intro x
    have h1 := (((hasDerivAt_id' x).fun_pow 2).const_add (b ^ 2)).sqrt (hp x).ne'
    have h0 := sqrt_pos.mpr (hp x)
    refine (((hasDerivAt_id' x).const_mul (2 * m)).div (h1.const_mul b) (by positivity)).congr_deriv ?_
    have h2 := sq_sqrt (hp x).le
    generalize √(b ^ 2 + x ^ 2) = q at *
    push_cast; field_simp
    linear_combination m * h2
  · have e : (fun x => 2 * m * x / (b * √(b ^ 2 + x ^ 2)) - 2 * m * -x / (b * √(b ^ 2 + (-x) ^ 2))) =ᶠ[Filter.atTop]
        fun x => 4 * m / b * (1 / √((b / x) ^ 2 + 1)) := by
      filter_upwards [Filter.eventually_gt_atTop 0] with x hx
      have : √(b ^ 2 + x ^ 2) = x * √((b / x) ^ 2 + 1) := by
        rw [← sqrt_sq hx.le, ← sqrt_mul (sq_nonneg x), sqrt_sq hx.le]; congr 1; field_simp
      rw [neg_sq, this]
      have := sqrt_pos.mpr (show 0 < (b / x) ^ 2 + 1 by positivity)
      field_simp; ring
    refine Filter.Tendsto.congr' e.symm ?_
    have h1 : Filter.Tendsto (fun x : ℝ => b / x) Filter.atTop (nhds 0) := Filter.Tendsto.const_div_atTop Filter.tendsto_id b
    have h2 : ContinuousAt (fun y : ℝ => 4 * m / b * (1 / √(y ^ 2 + 1))) 0 := by
      refine continuousAt_const.mul (continuousAt_const.div (by fun_prop) ?_)
      simp
    have := h2.tendsto.comp h1
    simpa [Function.comp_def] using this

end SRKitChecks.Views
