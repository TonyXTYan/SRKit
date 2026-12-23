/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.InnerProductSpace.Basic
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Arctan
import Mathlib.Analysis.SpecialFunctions.Trigonometric.DerivHyp
import Mathlib.Analysis.SpecialFunctions.Complex.Arctan
import Mathlib.Analysis.Complex.Trigonometric

/-!
# SRKit's light-cone solves: which root, and is it the only one?

What an observer sees of a body, and where a light pulse meets it, are both crossings of the body's
worldline with a light cone. SRKit solves them in closed form for straight worldlines
(`roots.rs: light_meets_line`, used by `Segment::recv` and `Segment::send`; `shoot.rs:
light_intercept`) and for constant proper acceleration (`segment.rs: Hyperbolic::cone_closed_form`).
Each solve squares the light-cone condition and so gains a spurious root. Here, over `ℝ`, `c = 1`:

* `reception_strictMono`, `emission_strictMono` : along any worldline slower than light the function
  whose zero is sought is strictly increasing, so there is at most one crossing (what the bracketed
  Newton search relies on).
* `lightMeetsLine_iff` : for `|v| < 1` the returned `u` is *the* solution of `u ≥ 0`, `|w + u v| = u`.
  It exists, it is unique, and both branches of the code return it.
* `recv_inertial`, `send_inertial`, `lightIntercept_iff` : the same for what the callers compute.
* `seen_lead` : the formula behind oracle rows SR-169 and SR-170: the lead from the image is `2 arctan(β sin θ/(1 + β cos θ))`
  and the flight takes `d (1 + 2β cos θ + β²)/(1 − β²)`.
* `cone_quadratic_iff`, `cone_disc_nonneg`, `stable_roots`, `accelerated_side_unique` : the quadratic
  of the accelerated case is equivalent to the light-cone condition, its discriminant is never
  negative, the cancellation-free formula returns exactly its roots, and at most one root lies on each
  side of the event in time.

These are statements about real numbers. They do not cover the rounding of the `f64` code.
-/

namespace SRKitChecks.LightCone

open Real

/-! ### At most one crossing -/

section Unique

variable {E : Type*} [SeminormedAddCommGroup E] {x : ℝ → E}

/-- `Segment::recv` looks for a zero of `t - tE - |x(t) - xE|`. -/
theorem reception_strictMono (slow : ∀ s t, s < t → ‖x t - x s‖ < t - s) (tE : ℝ) (xE : E) :
    StrictMono fun t => t - tE - ‖x t - xE‖ := by
  intro s t hst
  have h := norm_sub_le_norm_sub_add_norm_sub (x t) (x s) xE
  have := slow s t hst
  simp only
  linarith

/-- `Segment::send` looks for a zero of `t + |xE - x(t)| - tE`. -/
theorem emission_strictMono (slow : ∀ s t, s < t → ‖x t - x s‖ < t - s) (tE : ℝ) (xE : E) :
    StrictMono fun t => t + ‖xE - x t‖ - tE := by
  intro s t hst
  have h := norm_sub_le_norm_sub_add_norm_sub xE (x t) (x s)
  have := slow s t hst
  simp only
  linarith

end Unique

/-! ### Straight worldlines -/

/-- `light_meets_line(ww, wv, vv)`, branch for branch. -/
noncomputable def lightMeetsLine (ww wv vv : ℝ) : ℝ :=
  if ww = 0 then 0
  else
    let s := √(wv * wv + (1 - vv) * ww)
    if 0 ≤ wv then (wv + s) / (1 - vv) else ww / (s - wv)

/-- The solve of `light_intercept`: the same root, but the branch point `dv = 0` goes the other way. -/
noncomputable def interceptDelay (dd dv v2 : ℝ) : ℝ :=
  let sq := √(dv * dv + (1 - v2) * dd)
  if dd = 0 then 0 else if 0 < dv then (dv + sq) / (1 - v2) else dd / (sq - dv)

/-- `q` is the unique non-negative root of `(1 - vv) u² - 2 wv u - ww`, in scalar form. -/
lemma scalar_root {ww wv vv u : ℝ} (hvv : vv < 1) (hww : 0 < ww) (hu : 0 ≤ u) :
    (1 - vv) * u ^ 2 - 2 * wv * u - ww = 0 ↔ (1 - vv) * u - wv = √(wv * wv + (1 - vv) * ww) := by
  have ha : 0 < 1 - vv := by linarith
  have hpos : 0 < wv * wv + (1 - vv) * ww := by nlinarith [mul_pos ha hww, mul_self_nonneg wv]
  constructor
  · intro h
    have hsq : ((1 - vv) * u - wv) ^ 2 = wv * wv + (1 - vv) * ww := by linear_combination (1 - vv) * h
    have hnn : 0 ≤ (1 - vv) * u - wv := by
      have hu' : 0 < u := by
        rcases hu.eq_or_lt with h0 | h0
        · rw [← h0] at h; nlinarith
        · exact h0
      have : u * ((1 - vv) * u - wv) = wv * u + ww := by linear_combination h
      by_contra hc
      push Not at hc
      nlinarith [mul_pos hu' (mul_pos ha hu')]
    rw [← hsq, sqrt_sq hnn]
  · intro h
    have h2 := sq_sqrt hpos.le
    rw [← h] at h2
    have : (1 - vv) * ((1 - vv) * u ^ 2 - 2 * wv * u - ww) = 0 := by linear_combination h2
    exact (mul_eq_zero.mp this).resolve_left ha.ne'

lemma branch_far {ww wv vv u : ℝ} (hvv : vv < 1) :
    u = (wv + √(wv * wv + (1 - vv) * ww)) / (1 - vv) ↔
      (1 - vv) * u - wv = √(wv * wv + (1 - vv) * ww) := by
  have ha : (1 - vv) ≠ 0 := by linarith
  rw [eq_div_iff ha]
  constructor <;> intro h <;> linarith

lemma branch_near {ww wv vv u : ℝ} (hvv : vv < 1) (hww : 0 < ww) (hwv : wv ≤ 0) :
    u = ww / (√(wv * wv + (1 - vv) * ww) - wv) ↔
      (1 - vv) * u - wv = √(wv * wv + (1 - vv) * ww) := by
  have ha : 0 < 1 - vv := by linarith
  have hpos : 0 < wv * wv + (1 - vv) * ww := by nlinarith [mul_pos ha hww, mul_self_nonneg wv]
  have hs := sqrt_pos.mpr hpos
  have h2 := sq_sqrt hpos.le
  set s := √(wv * wv + (1 - vv) * ww)
  have hd : 0 < s - wv := by linarith
  rw [eq_div_iff hd.ne']
  constructor
  · intro h
    have : (s - wv) * ((1 - vv) * u - wv - s) = 0 := by linear_combination (1 - vv) * h - h2
    have := (mul_eq_zero.mp this).resolve_left hd.ne'
    linarith
  · intro h
    have : (1 - vv) * (u * (s - wv) - ww) = 0 := by linear_combination (s - wv) * h + h2
    have := (mul_eq_zero.mp this).resolve_left ha.ne'
    linarith

section Inertial

variable {E : Type*} [NormedAddCommGroup E] [InnerProductSpace ℝ E]

open scoped RealInnerProductSpace

/-- The light-cone condition squared. -/
lemma cone_iff_quadratic (w v : E) {u : ℝ} (hu : 0 ≤ u) :
    ‖w + u • v‖ = u ↔ (1 - ‖v‖ ^ 2) * u ^ 2 - 2 * ⟪w, v⟫ * u - ‖w‖ ^ 2 = 0 := by
  rw [← sq_eq_sq₀ (norm_nonneg _) hu, norm_add_sq_real, inner_smul_right, norm_smul, norm_eq_abs,
    mul_pow, sq_abs]
  constructor <;> intro h <;> linarith

lemma zero_iff_of_eq_zero {v : E} (hv : ‖v‖ < 1) {u : ℝ} : (0 ≤ u ∧ ‖(0 : E) + u • v‖ = u) ↔ u = 0 := by
  constructor
  · rintro ⟨h0, h⟩
    rw [zero_add, norm_smul, norm_eq_abs, abs_of_nonneg h0] at h
    by_contra hne
    have : 0 < u := lt_of_le_of_ne h0 (Ne.symm hne)
    nlinarith
  · rintro rfl; simp

/-- **The light-delay solve.** For a body slower than light, `light_meets_line` returns the one and
only `u ≥ 0` with `|w + u v| = u`. -/
theorem lightMeetsLine_iff (w : E) {v : E} (hv : ‖v‖ < 1) (u : ℝ) :
    (0 ≤ u ∧ ‖w + u • v‖ = u) ↔ u = lightMeetsLine (‖w‖ ^ 2) ⟪w, v⟫ (‖v‖ ^ 2) := by
  by_cases hw : w = 0
  · subst hw
    rw [zero_iff_of_eq_zero hv, lightMeetsLine, ite_eq_left (by simp)]
  have hww : 0 < ‖w‖ ^ 2 := by positivity
  have hvv : ‖v‖ ^ 2 < 1 := by nlinarith [norm_nonneg v]
  have ha : 0 < 1 - ‖v‖ ^ 2 := by linarith
  have hroot : (0 ≤ u ∧ ‖w + u • v‖ = u) ↔
      (1 - ‖v‖ ^ 2) * u - ⟪w, v⟫ = √(⟪w, v⟫ * ⟪w, v⟫ + (1 - ‖v‖ ^ 2) * ‖w‖ ^ 2) := by
    constructor
    · rintro ⟨h0, h⟩
      exact (scalar_root hvv hww h0).mp ((cone_iff_quadratic w v h0).mp h)
    · intro h
      have h0 : 0 ≤ u := by
        have : |⟪w, v⟫| ≤ √(⟪w, v⟫ * ⟪w, v⟫ + (1 - ‖v‖ ^ 2) * ‖w‖ ^ 2) :=
          abs_le_sqrt (by nlinarith [mul_pos ha hww])
        have := neg_abs_le ⟪w, v⟫
        by_contra hc
        push Not at hc
        nlinarith [mul_pos ha (neg_pos.mpr hc)]
      exact ⟨h0, (cone_iff_quadratic w v h0).mpr ((scalar_root hvv hww h0).mpr h)⟩
  rw [hroot, lightMeetsLine, ite_eq_right hww.ne']
  simp only
  split_ifs with h
  · exact (branch_far hvv).symm
  · exact (branch_near hvv hww (not_le.mp h).le).symm

/-- `light_intercept`'s own copy of the solve returns the same number. -/
lemma interceptDelay_eq (w : E) {v : E} (hv : ‖v‖ < 1) :
    interceptDelay (‖w‖ ^ 2) ⟪w, v⟫ (‖v‖ ^ 2) = lightMeetsLine (‖w‖ ^ 2) ⟪w, v⟫ (‖v‖ ^ 2) := by
  have hvv : ‖v‖ ^ 2 < 1 := by nlinarith [norm_nonneg v]
  rw [interceptDelay, lightMeetsLine]
  simp only
  by_cases hww : ‖w‖ ^ 2 = 0
  · rw [ite_eq_left hww, ite_eq_left hww]
  have hww' : 0 < ‖w‖ ^ 2 := lt_of_le_of_ne (by positivity) (Ne.symm hww)
  rw [ite_eq_right hww, ite_eq_right hww]
  rcases lt_trichotomy ⟪w, v⟫ 0 with h | h | h
  · rw [ite_eq_right (by linarith), ite_eq_right (by linarith)]
  · rw [ite_eq_right (by linarith), ite_eq_left h.ge]
    exact (branch_far hvv).mpr ((branch_near hvv hww' h.le).mp rfl)
  · rw [ite_eq_left h, ite_eq_left h.le]

/-- `Segment::recv` on an inertial segment `p₀ + v (t - t₀)`: with `w` the body's place at the event's
time relative to the event, `tE + light_meets_line` is the one time at or after the event at which its
light reaches the body. -/
theorem recv_inertial (p₀ xE : E) {v : E} (hv : ‖v‖ < 1) (t₀ tE t : ℝ) :
    (tE ≤ t ∧ ‖p₀ + (t - t₀) • v - xE‖ = t - tE) ↔
      t = tE + lightMeetsLine (‖p₀ + (tE - t₀) • v - xE‖ ^ 2) ⟪p₀ + (tE - t₀) • v - xE, v⟫
        (‖v‖ ^ 2) := by
  have e : p₀ + (t - t₀) • v - xE = (p₀ + (tE - t₀) • v - xE) + (t - tE) • v := by module
  rw [e, ← sub_nonneg, lightMeetsLine_iff _ hv, sub_eq_iff_eq_add']

/-- `Segment::send` on an inertial segment: `tE - light_meets_line` is the one time at or before the
event at which the body sent the light that arrives there: the image an observer sees. -/
theorem send_inertial (p₀ xE : E) {v : E} (hv : ‖v‖ < 1) (t₀ tE t : ℝ) :
    (t ≤ tE ∧ ‖xE - (p₀ + (t - t₀) • v)‖ = tE - t) ↔
      t = tE - lightMeetsLine (‖xE - (p₀ + (tE - t₀) • v)‖ ^ 2) ⟪xE - (p₀ + (tE - t₀) • v), v⟫
        (‖v‖ ^ 2) := by
  have e : xE - (p₀ + (t - t₀) • v) = (xE - (p₀ + (tE - t₀) • v)) + (tE - t) • v := by module
  rw [e, ← sub_nonneg, lightMeetsLine_iff _ hv]
  constructor <;> intro h <;> linarith

/-- `shoot::light_intercept`: light sent from `(tF, xF)` meets the body `xA + v (t - tA)` at exactly one
time `t ≥ tF`, the one returned. -/
theorem lightIntercept_iff (xA xF : E) {v : E} (hv : ‖v‖ < 1) (tA tF t : ℝ) :
    (tF ≤ t ∧ ‖xA + (t - tA) • v - xF‖ = t - tF) ↔
      t = tF + interceptDelay (‖xA + (tF - tA) • v - xF‖ ^ 2) ⟪xA + (tF - tA) • v - xF, v⟫
        (‖v‖ ^ 2) := by
  rw [interceptDelay_eq _ hv]; exact recv_inertial xA xF hv tA tF t

end Inertial

/-! ### Aiming from the image: SR-169 and SR-170 -/

/-- The lead angle from the image. -/
noncomputable def seenLead (β θ : ℝ) : ℝ := 2 * arctan (β * sin θ / (1 + β * cos θ))

/-- The flight time of the light. -/
noncomputable def seenFlight (d β θ : ℝ) : ℝ := d * (1 + 2 * β * cos θ + β ^ 2) / (1 - β ^ 2)

lemma one_add_mul_cos_pos {β θ : ℝ} (hβ : |β| < 1) : 0 < 1 + β * cos θ := by
  have h1 : |β * cos θ| < 1 := by
    rw [abs_mul]
    exact lt_of_le_of_lt (mul_le_of_le_one_right (abs_nonneg _) (abs_cos_le_one θ)) hβ
  linarith [neg_abs_le (β * cos θ)]

/-- The observer sits at the origin of the plane `ℂ`. The target moves along `+1` at speed `β` and is
*seen* at distance `d`, at angle `θ` from its motion, so its image is `d e^{iθ}` and that light left it a
time `d` ago. Light sent now at angle `θ - lead` meets it after `flight`:
the target has then moved `β (d + flight)` from its image. The lead does not depend on `d`. -/
theorem seen_lead {β : ℝ} (hβ : |β| < 1) (d θ : ℝ) :
    (d : ℂ) * Complex.exp (θ * Complex.I) + (β * (d + seenFlight d β θ) : ℝ) =
      (seenFlight d β θ : ℂ) * Complex.exp ((θ - seenLead β θ : ℝ) * Complex.I) := by
  have hp := one_add_mul_cos_pos (θ := θ) hβ
  have hb : 1 - β ^ 2 ≠ 0 := by
    have := (sq_lt_one_iff_abs_lt_one β).mpr hβ
    linarith
  set k := β * sin θ / (1 + β * cos θ) with hk
  have hk' : k * (1 + β * cos θ) = β * sin θ := by rw [hk]; field_simp
  clear_value k
  have h1k : 0 < 1 + k ^ 2 := by positivity
  have hcos : cos (seenLead β θ) = (1 - k ^ 2) / (1 + k ^ 2) := by
    rw [seenLead, cos_two_mul, cos_sq_arctan, ← hk]; field_simp; ring
  have hsin : sin (seenLead β θ) = 2 * k / (1 + k ^ 2) := by
    rw [seenLead, sin_two_mul, ← hk]
    have h := cos_sq_arctan k
    have h2 : sin (arctan k) = k * cos (arctan k) := by
      rw [sin_arctan, cos_arctan]; ring
    rw [h2, show 2 * (k * cos (arctan k)) * cos (arctan k) = 2 * k * cos (arctan k) ^ 2 by ring, h]
    ring
  have hsc := sin_sq_add_cos_sq θ
  have hD : (1 + β * cos θ) ^ 2 * (1 + k ^ 2) = 1 + 2 * β * cos θ + β ^ 2 := by
    linear_combination (k * (1 + β * cos θ) + β * sin θ) * hk' + β ^ 2 * hsc
  have hD0 : 1 + 2 * β * cos θ + β ^ 2 ≠ 0 := by rw [← hD]; positivity
  -- cos and sin of the lead, cleared of k
  have hcos' : cos (seenLead β θ) * (1 + 2 * β * cos θ + β ^ 2) =
      (1 + β * cos θ) ^ 2 - (β * sin θ) ^ 2 := by
    rw [hcos, ← hD, ← hk']
    field_simp
  have hsin' : sin (seenLead β θ) * (1 + 2 * β * cos θ + β ^ 2) =
      2 * (β * sin θ) * (1 + β * cos θ) := by
    rw [hsin, ← hD, ← hk']
    field_simp
  have hT : seenFlight d β θ * (1 - β ^ 2) = d * (1 + 2 * β * cos θ + β ^ 2) := by
    rw [seenFlight]; field_simp
  apply Complex.ext
  · simp only [Complex.add_re, Complex.mul_re, Complex.ofReal_re, Complex.ofReal_im,
      Complex.exp_ofReal_mul_I_re, Complex.exp_ofReal_mul_I_im, zero_mul, sub_zero]
    rw [cos_sub]
    have : (1 - β ^ 2) * (d * cos θ + β * (d + seenFlight d β θ) - seenFlight d β θ *
        (cos θ * cos (seenLead β θ) + sin θ * sin (seenLead β θ))) = 0 := by
      linear_combination (β - (cos θ * cos (seenLead β θ) + sin θ * sin (seenLead β θ))) * hT
        - d * cos θ * hcos' - d * sin θ * hsin'
        + d * (-(2 * β * (1 + β * cos θ)) + β ^ 2 * cos θ) * hsc
    have := (mul_eq_zero.mp this).resolve_left hb
    linarith
  · simp only [Complex.add_im, Complex.mul_im, Complex.ofReal_re, Complex.ofReal_im,
      Complex.exp_ofReal_mul_I_re, Complex.exp_ofReal_mul_I_im, zero_mul, add_zero]
    rw [sin_sub]
    have : (1 - β ^ 2) * (d * sin θ - seenFlight d β θ *
        (sin θ * cos (seenLead β θ) - cos θ * sin (seenLead β θ))) = 0 := by
      linear_combination (-(sin θ * cos (seenLead β θ) - cos θ * sin (seenLead β θ))) * hT
        - d * sin θ * hcos' + d * cos θ * hsin' + d * β ^ 2 * sin θ * hsc
    have := (mul_eq_zero.mp this).resolve_left hb
    linarith

/-- The flight time is non-negative, so with `lightIntercept_iff` it is the only meeting. -/
lemma seenFlight_nonneg {d β : ℝ} (hd : 0 ≤ d) (hβ : |β| < 1) (θ : ℝ) : 0 ≤ seenFlight d β θ := by
  have hb : 0 < 1 - β ^ 2 := by
    have := (sq_lt_one_iff_abs_lt_one β).mpr hβ
    linarith
  have : 0 ≤ 1 + 2 * β * cos θ + β ^ 2 := by
    nlinarith [sq_nonneg (β + cos θ), sin_sq_add_cos_sq θ, sq_nonneg (sin θ)]
  unfold seenFlight
  positivity

/-- SR-170: seen 1 light-second away at right angles, `0.6 c`: the light takes `2.125 s`. -/
example : seenFlight 1 (3 / 5) (π / 2) = 2.125 := by
  rw [seenFlight, cos_pi_div_two]; norm_num

/-- SR-169: the lead is `2 arctan 0.6` (61.93°). -/
example : seenLead (3 / 5) (π / 2) = 2 * arctan (3 / 5) := by
  rw [seenLead, cos_pi_div_two, sin_pi_div_two]; norm_num

/-! ### Constant proper acceleration -/

section Accelerated

variable {α φ₀ dt X D2 : ℝ}

/-- `P` of `cone_closed_form`. -/
noncomputable def coneP (α φ₀ dt X : ℝ) : ℝ := 2 / (α * α) + 2 * (X * cosh φ₀ - dt * sinh φ₀) / α

/-- `Q` of `cone_closed_form`. -/
noncomputable def coneQ (α φ₀ dt X : ℝ) : ℝ := 2 * (X * sinh φ₀ - dt * cosh φ₀) / α

/-- The ship starts at the origin with rapidity `φ₀` along `n`; after gaining rapidity `w` it is at time
`S/α` and distance `C/α` along `n`. The event is at time `dt`, with component `X` along `n` and squared
distance `D2` from the start. The light-cone condition is `(dt - S/α)² = |dx - n C/α|²`, and it holds
exactly when `y = e^w` solves the code's quadratic. -/
theorem cone_quadratic_iff (hα : α ≠ 0) (w : ℝ) :
    (dt - (sinh (φ₀ + w) - sinh φ₀) / α) ^ 2 =
        D2 - 2 * X * ((cosh (φ₀ + w) - cosh φ₀) / α) + ((cosh (φ₀ + w) - cosh φ₀) / α) ^ 2 ↔
      (coneP α φ₀ dt X + coneQ α φ₀ dt X) * exp w ^ 2
        + -2 * ((D2 - dt * dt) + coneP α φ₀ dt X) * exp w
        + (coneP α φ₀ dt X - coneQ α φ₀ dt X) = 0 := by
  have hy : exp w ≠ 0 := (exp_pos w).ne'
  have hw : exp w * exp (-w) = 1 := by rw [← exp_add]; simp
  have h0 := cosh_sq φ₀
  have hcw : cosh w * exp w * 2 = exp w ^ 2 + 1 := by rw [cosh_eq]; linear_combination hw
  have hsw : sinh w * exp w * 2 = exp w ^ 2 - 1 := by rw [sinh_eq]; linear_combination -hw
  have hcs := cosh_sq w
  rw [sinh_add, cosh_add]
  have key : (coneP α φ₀ dt X + coneQ α φ₀ dt X) * exp w ^ 2
        + -2 * ((D2 - dt * dt) + coneP α φ₀ dt X) * exp w
        + (coneP α φ₀ dt X - coneQ α φ₀ dt X) =
      2 * exp w * ((dt - (sinh φ₀ * cosh w + cosh φ₀ * sinh w - sinh φ₀) / α) ^ 2 -
        (D2 - 2 * X * ((cosh φ₀ * cosh w + sinh φ₀ * sinh w - cosh φ₀) / α)
          + ((cosh φ₀ * cosh w + sinh φ₀ * sinh w - cosh φ₀) / α) ^ 2)) := by
    have e1 : (sinh φ₀ * cosh w + cosh φ₀ * sinh w - sinh φ₀) ^ 2 -
        (cosh φ₀ * cosh w + sinh φ₀ * sinh w - cosh φ₀) ^ 2 = 2 * (cosh w - 1) := by
      linear_combination (sinh w ^ 2 - (cosh w - 1) ^ 2) * h0 - hcs
    unfold coneP coneQ
    field_simp
    linear_combination (-exp w) * e1
      + (-1 - α * (X * cosh φ₀ - dt * sinh φ₀)) * hcw
      + (-α * (X * sinh φ₀ - dt * cosh φ₀)) * hsw
  rw [key, mul_eq_zero, or_iff_right (by positivity), sub_eq_zero]

/-- The discriminant is a sum of squares in coordinates about the pivot of the hyperbola, with
`Y² = D2 - X²` the squared distance of the event from the ship's line of flight. -/
theorem cone_disc_eq (hα : α ≠ 0) :
    (-2 * ((D2 - dt * dt) + coneP α φ₀ dt X)) ^ 2
        - 4 * (coneP α φ₀ dt X + coneQ α φ₀ dt X) * (coneP α φ₀ dt X - coneQ α φ₀ dt X) =
      4 * (((X + cosh φ₀ / α) ^ 2 - (dt + sinh φ₀ / α) ^ 2 + (D2 - X ^ 2) - 1 / α ^ 2) ^ 2
        + 4 / α ^ 2 * (D2 - X ^ 2)) := by
  have h0 := cosh_sq φ₀
  have hc : cosh φ₀ ^ 2 - sinh φ₀ ^ 2 - 1 = 0 := by linarith
  unfold coneP coneQ
  field_simp
  ring_nf
  have h4 : cosh φ₀ ^ 4 = (sinh φ₀ ^ 2 + 1) ^ 2 := by rw [← h0]; ring
  have h3 : cosh φ₀ ^ 3 = cosh φ₀ * (sinh φ₀ ^ 2 + 1) := by rw [← h0]; ring
  rw [h4, h3, h0]
  ring

/-- So it is never negative (Cauchy–Schwarz: `X² ≤ D2`). In exact arithmetic the branch
`if !(disc >= 0.0) return None` is dead: when the code takes it, rounding did it, and the caller's
bracketed search is what finds the root. It is zero only for an event on the hyperbola itself. -/
theorem cone_disc_nonneg (hα : α ≠ 0) (hX : X ^ 2 ≤ D2) :
    0 ≤ (-2 * ((D2 - dt * dt) + coneP α φ₀ dt X)) ^ 2
        - 4 * (coneP α φ₀ dt X + coneQ α φ₀ dt X) * (coneP α φ₀ dt X - coneQ α φ₀ dt X) := by
  rw [cone_disc_eq hα]
  have : 0 ≤ D2 - X ^ 2 := by linarith
  positivity

/-- The cancellation-free quadratic formula: with `q = -(b + sign(b) √disc)/2`, the roots of
`a y² + b y + c` are `q/a` and `c/q`. (`copysign(√disc, b)` is `σ √disc`, with `σ b = |b|`.) -/
theorem stable_roots {a b c σ : ℝ} (ha : a ≠ 0) (hσ : σ ^ 2 = 1)
    (hd : 0 ≤ b ^ 2 - 4 * a * c) (hq : -(b + σ * √(b ^ 2 - 4 * a * c)) / 2 ≠ 0) (y : ℝ) :
    a * y ^ 2 + b * y + c = 0 ↔
      y = -(b + σ * √(b ^ 2 - 4 * a * c)) / 2 / a ∨ y = c / (-(b + σ * √(b ^ 2 - 4 * a * c)) / 2) := by
  have h2 := sq_sqrt hd
  set s := √(b ^ 2 - 4 * a * c)
  set q := -(b + σ * s) / 2 with hqdef
  have hqq : q ^ 2 + b * q + a * c = 0 := by
    rw [hqdef]; linear_combination s ^ 2 / 4 * hσ + h2 / 4
  rw [eq_div_iff ha, eq_div_iff hq, ← sub_eq_zero (a := y * a), ← sub_eq_zero (a := y * q), ← mul_eq_zero]
  constructor
  · intro h
    linear_combination q * h - y * hqq
  · intro h
    have : q * (a * y ^ 2 + b * y + c) = 0 := by linear_combination h + y * hqq
    exact (mul_eq_zero.mp this).resolve_left hq

/-- Two events of the ship at different rapidities are timelike separated. -/
lemma accelerated_timelike {w₁ w₂ : ℝ} (h : w₁ ≠ w₂) :
    (cosh (φ₀ + w₁) - cosh (φ₀ + w₂)) ^ 2 < (sinh (φ₀ + w₁) - sinh (φ₀ + w₂)) ^ 2 := by
  have h1 := cosh_sq (φ₀ + w₁)
  have h2 := cosh_sq (φ₀ + w₂)
  have h3 : cosh (φ₀ + w₁ - (φ₀ + w₂)) =
      cosh (φ₀ + w₁) * cosh (φ₀ + w₂) - sinh (φ₀ + w₁) * sinh (φ₀ + w₂) := cosh_sub _ _
  have h4 : 1 < cosh (φ₀ + w₁ - (φ₀ + w₂)) :=
    one_lt_cosh.mpr (by rw [add_sub_add_left_eq_sub]; exact sub_ne_zero.mpr h)
  nlinarith

variable {E : Type*} [NormedAddCommGroup E] [NormedSpace ℝ E]

/-- Of the quadratic's two roots at most one lies on the past light cone of the event (the time of the
ship at or before `dt`), and at most one on the future cone, so sorting the roots by the sign of
`t - tE`, as the code does, picks the right one. -/
theorem accelerated_side_unique (hα : α ≠ 0) {n xE : E} (hn : ‖n‖ = 1) {w₁ w₂ : ℝ}
    (h : (‖xE - ((cosh (φ₀ + w₁) - cosh φ₀) / α) • n‖ = dt - (sinh (φ₀ + w₁) - sinh φ₀) / α ∧
          ‖xE - ((cosh (φ₀ + w₂) - cosh φ₀) / α) • n‖ = dt - (sinh (φ₀ + w₂) - sinh φ₀) / α) ∨
        (‖xE - ((cosh (φ₀ + w₁) - cosh φ₀) / α) • n‖ = (sinh (φ₀ + w₁) - sinh φ₀) / α - dt ∧
          ‖xE - ((cosh (φ₀ + w₂) - cosh φ₀) / α) • n‖ = (sinh (φ₀ + w₂) - sinh φ₀) / α - dt)) :
    w₁ = w₂ := by
  by_contra hne
  have ht := sq_lt_sq.mp (accelerated_timelike (φ₀ := φ₀) hne)
  have hdist := abs_norm_sub_norm_le (xE - ((cosh (φ₀ + w₁) - cosh φ₀) / α) • n)
    (xE - ((cosh (φ₀ + w₂) - cosh φ₀) / α) • n)
  have e : (xE - ((cosh (φ₀ + w₁) - cosh φ₀) / α) • n) - (xE - ((cosh (φ₀ + w₂) - cosh φ₀) / α) • n) =
      (-((cosh (φ₀ + w₁) - cosh (φ₀ + w₂)) / α)) • n := by
    rw [sub_sub_sub_cancel_left, ← sub_smul]; congr 1; ring
  rw [e, norm_smul, hn, mul_one, norm_eq_abs, abs_neg, abs_div] at hdist
  have hαa : 0 < |α| := abs_pos.mpr hα
  have ht' := div_lt_div_of_pos_right ht hαa
  rcases h with ⟨h1, h2⟩ | ⟨h1, h2⟩
  · rw [h1, h2, show dt - (sinh (φ₀ + w₁) - sinh φ₀) / α - (dt - (sinh (φ₀ + w₂) - sinh φ₀) / α) =
      -((sinh (φ₀ + w₁) - sinh (φ₀ + w₂)) / α) by ring, abs_neg, abs_div] at hdist
    linarith
  · rw [h1, h2, show (sinh (φ₀ + w₁) - sinh φ₀) / α - dt - ((sinh (φ₀ + w₂) - sinh φ₀) / α - dt) =
      (sinh (φ₀ + w₁) - sinh (φ₀ + w₂)) / α by ring, abs_div] at hdist
    linarith

end Accelerated

end SRKitChecks.LightCone
