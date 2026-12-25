/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.LightCone

/-!
# Light delay on a burn without a search (SRKit)

A ship under constant proper acceleration follows a hyperbola in space-time, and the light cone of an event meets it where a
quadratic in `e^w` vanishes, `w` the rapidity gained.

* `Steered::cone_closed_form` (`segment.rs`): thrust at any angle to the velocity. `steered_iff` is the quadratic, in
  four-vector products; `steered_side` says that the test on the sign of `t − t_E` leaves one root.
* `cone_on_piece` (`trip.rs`): one boost, coast or brake of a trip, in null coordinates. `piece_iff`, `piece_disc`, `piece_roots` are
  the quadratic and its roots, `piece_side` and `piece_unique` the choice between them, `coast_iff` the coast.
-/

namespace SRKitChecks.LightDelay

open Real LightCone

variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

/-! ### Thrust at any angle -/

section Steered
variable {α γ₀ ν : ℝ} {u₀ n : V}

/-- `ns`: the space part of the thrust direction, seen from the frame in which the ship starts with proper velocity `u₀` -/
noncomputable def ns (γ₀ ν : ℝ) (u₀ n : V) : V := n + (ν / (γ₀ + 1)) • u₀

/-- `(nt, ns)` is a unit four-vector orthogonal to the four-velocity `(γ₀, u₀)`. -/
lemma ns_products (hγ : γ₀ ^ 2 = 1 + ‖u₀‖ ^ 2) (hγ0 : 0 < γ₀) (hn : ‖n‖ = 1) (hν : ν = inner ℝ u₀ n) :
    ‖ns γ₀ ν u₀ n‖ ^ 2 = 1 + ν ^ 2 ∧ inner ℝ u₀ (ns γ₀ ν u₀ n) = γ₀ * ν := by
  have hu : ‖u₀‖ ^ 2 = (γ₀ - 1) * (γ₀ + 1) := by linarith
  have h1 : γ₀ + 1 ≠ 0 := by positivity
  constructor
  · rw [ns, norm_add_sq_real, hn, norm_smul, mul_pow, inner_smul_right, real_inner_comm, ← hν, hu, norm_eq_abs, sq_abs]
    field_simp; ring
  · rw [ns, inner_add_right, inner_smul_right, real_inner_self_eq_norm_sq, hu, ← hν]
    field_simp; ring

/-- Coordinate time and place after gaining rapidity `w` -/
noncomputable def timeAt (α γ₀ ν w : ℝ) : ℝ := (γ₀ * sinh w + ν * (cosh w - 1)) / α
noncomputable def placeAt (α : ℝ) (u₀ N : V) (w : ℝ) : V := (1 / α) • (sinh w • u₀ + (cosh w - 1) • N)

/-- `0.5 (plus·expm1(w) − minus·expm1(−w))/α`, with `plus = γ₀ + ν`, `minus = γ₀ − ν` -/
theorem timeAt_eq (w : ℝ) : timeAt α γ₀ ν w = 0.5 * ((γ₀ + ν) * (exp w - 1) - (γ₀ - ν) * (exp (-w) - 1)) / α := by
  unfold timeAt; rw [sinh_eq, cosh_eq]; ring

/-- **`Steered::cone_closed_form`.** `dt`, `dx` run from the start of the burn to the event. The event and the ship are on one
light cone exactly when `y = e^w` solves `(P + Q) y² − 2(M + P) y + (P − Q) = 0`. -/
theorem steered_iff (hα : α ≠ 0) {N : V} (hγ : γ₀ ^ 2 = 1 + ‖u₀‖ ^ 2) (hN : ‖N‖ ^ 2 = 1 + ν ^ 2) (hN0 : inner ℝ u₀ N = γ₀ * ν)
    (dt : ℝ) (dx : V) (w : ℝ) :
    let P := 2 / α ^ 2 + 2 * (inner ℝ dx N - dt * ν) / α
    let Q := 2 * (inner ℝ dx u₀ - dt * γ₀) / α
    let M := ‖dx‖ ^ 2 - dt * dt
    (dt - timeAt α γ₀ ν w) ^ 2 = ‖dx - placeAt α u₀ N w‖ ^ 2 ↔
      (P + Q) * exp w ^ 2 + -2 * (M + P) * exp w + (P - Q) = 0 := by
  intro P Q M
  have hw : exp w * exp (-w) = 1 := by rw [← exp_add]; simp
  have hcs := cosh_sq w
  have e1 : ‖dx - placeAt α u₀ N w‖ ^ 2 = ‖dx‖ ^ 2 - 2 / α * (sinh w * inner ℝ dx u₀ + (cosh w - 1) * inner ℝ dx N) +
      (sinh w ^ 2 * (γ₀ ^ 2 - 1) + 2 * sinh w * (cosh w - 1) * (γ₀ * ν) + (cosh w - 1) ^ 2 * (1 + ν ^ 2)) / α ^ 2 := by
    have hu : ‖u₀‖ ^ 2 = γ₀ ^ 2 - 1 := by linarith
    rw [placeAt, norm_sub_sq_real, norm_smul, mul_pow, norm_add_sq_real, norm_smul, norm_smul, mul_pow, mul_pow, hu, hN,
      inner_smul_right, inner_add_right, inner_smul_right, inner_smul_right, real_inner_smul_left, inner_smul_right, hN0]
    simp only [norm_eq_abs, sq_abs]; ring
  have key : (P + Q) * exp w ^ 2 + -2 * (M + P) * exp w + (P - Q) =
      2 * exp w * ((dt - timeAt α γ₀ ν w) ^ 2 - ‖dx - placeAt α u₀ N w‖ ^ 2) := by
    have hcw : cosh w * exp w * 2 = exp w ^ 2 + 1 := by rw [cosh_eq]; linear_combination hw
    have hsw : sinh w * exp w * 2 = exp w ^ 2 - 1 := by rw [sinh_eq]; linear_combination -hw
    rw [e1]; simp only [P, Q, M, timeAt]
    field_simp
    linear_combination (-(1 + α * (inner ℝ dx N - dt * ν))) * hcw - α * (inner ℝ dx u₀ - dt * γ₀) * hsw + exp w * hcs
  rw [key, mul_eq_zero, or_iff_right (by positivity), sub_eq_zero]

omit [InnerProductSpace ℝ V] in
/-- Two events with a timelike separation cannot both lie on the past light cone of an event, nor both on its future one. -/
lemma one_side {t₁ t₂ : ℝ} {x₁ x₂ : V} (h : ‖x₁ - x₂‖ < |t₁ - t₂|) (tE : ℝ) (xE : V) :
    ¬ (‖xE - x₁‖ = tE - t₁ ∧ ‖xE - x₂‖ = tE - t₂) ∧ ¬ (‖xE - x₁‖ = t₁ - tE ∧ ‖xE - x₂‖ = t₂ - tE) := by
  have k := abs_norm_sub_norm_le (xE - x₁) (xE - x₂)
  rw [show xE - x₁ - (xE - x₂) = -(x₁ - x₂) by abel, norm_neg] at k
  constructor
  · rintro ⟨a, b⟩
    rw [a, b, show tE - t₁ - (tE - t₂) = -(t₁ - t₂) by ring, abs_neg] at k; linarith
  · rintro ⟨a, b⟩
    rw [a, b, show t₁ - tE - (t₂ - tE) = t₁ - t₂ by ring] at k; linarith

/-- **The choice of root.** Of the roots of the quadratic, at most one has `t ≤ t_E` and at most one `t ≥ t_E`, so the test the code
makes on that sign picks the past or the future crossing. -/
theorem steered_side (hα : α ≠ 0) {N : V} (hγ : γ₀ ^ 2 = 1 + ‖u₀‖ ^ 2) (hN : ‖N‖ ^ 2 = 1 + ν ^ 2) (hN0 : inner ℝ u₀ N = γ₀ * ν)
    (dt : ℝ) (dx : V) {w₁ w₂ : ℝ} (h1 : (dt - timeAt α γ₀ ν w₁) ^ 2 = ‖dx - placeAt α u₀ N w₁‖ ^ 2)
    (h2 : (dt - timeAt α γ₀ ν w₂) ^ 2 = ‖dx - placeAt α u₀ N w₂‖ ^ 2)
    (hs : (timeAt α γ₀ ν w₁ ≤ dt ∧ timeAt α γ₀ ν w₂ ≤ dt) ∨ (dt ≤ timeAt α γ₀ ν w₁ ∧ dt ≤ timeAt α γ₀ ν w₂)) : w₁ = w₂ := by
  by_contra hne
  have hu : ‖u₀‖ ^ 2 = γ₀ ^ 2 - 1 := by linarith
  have tl : ‖placeAt α u₀ N w₁ - placeAt α u₀ N w₂‖ < |timeAt α γ₀ ν w₁ - timeAt α γ₀ ν w₂| := by
    refine lt_of_pow_lt_pow_left₀ 2 (abs_nonneg _) ?_
    rw [sq_abs]
    have e : placeAt α u₀ N w₁ - placeAt α u₀ N w₂ = (1 / α) • ((sinh w₁ - sinh w₂) • u₀ + (cosh w₁ - cosh w₂) • N) := by
      unfold placeAt; module
    rw [e, norm_smul, mul_pow, norm_add_sq_real, norm_smul, norm_smul, mul_pow, mul_pow, hu, hN, real_inner_smul_left, inner_smul_right, hN0]
    simp only [norm_eq_abs, sq_abs]
    have c : 1 < cosh (w₁ - w₂) := one_lt_cosh.mpr (sub_ne_zero.mpr hne)
    rw [cosh_sub] at c
    have a1 := cosh_sq w₁; have a2 := cosh_sq w₂
    have : 0 < (1 / α) ^ 2 := by positivity
    have e2 : (timeAt α γ₀ ν w₁ - timeAt α γ₀ ν w₂) ^ 2 = (1 / α) ^ 2 * (γ₀ * (sinh w₁ - sinh w₂) + ν * (cosh w₁ - cosh w₂)) ^ 2 := by
      unfold timeAt; ring
    rw [e2]
    refine mul_lt_mul_of_pos_left ?_ this
    nlinarith
  obtain ⟨o1, o2⟩ := one_side tl dt dx
  have ab : ∀ {w}, (dt - timeAt α γ₀ ν w) ^ 2 = ‖dx - placeAt α u₀ N w‖ ^ 2 → ‖dx - placeAt α u₀ N w‖ = |dt - timeAt α γ₀ ν w| := fun h => by
    rw [← abs_of_nonneg (norm_nonneg (dx - _))]; exact ((sq_eq_sq_iff_abs_eq_abs _ _).mp h).symm
  rcases hs with ⟨a, b⟩ | ⟨a, b⟩
  · exact o1 ⟨by rw [ab h1, abs_of_nonneg (by linarith)], by rw [ab h2, abs_of_nonneg (by linarith)]⟩
  · exact o2 ⟨by rw [ab h1, abs_of_nonpos (by linarith)]; ring, by rw [ab h2, abs_of_nonpos (by linarith)]; ring⟩

end Steered

/-! ### One piece of a trip -/

section Piece
variable {α φ du dv y : ℝ}

/-- What the null coordinates `t − x` and `t + x` of the ship gain in a burn, by the rapidity `w` gained -/
noncomputable def uAt (α φ w : ℝ) : ℝ := exp (-φ) * (1 - exp (-w)) / α
noncomputable def vAt (α φ w : ℝ) : ℝ := exp φ * (exp w - 1) / α

theorem uv_eq (w : ℝ) : uAt α φ w = (sinh (φ + w) - sinh φ) / α - (cosh (φ + w) - cosh φ) / α ∧
    vAt α φ w = (sinh (φ + w) - sinh φ) / α + (cosh (φ + w) - cosh φ) / α := by
  unfold uAt vAt
  simp only [sinh_eq, cosh_eq, neg_add, exp_add]
  constructor <;> ring

/-- **`cone_on_piece`.** The event is `(du, dv)` from the start of the piece in null coordinates and `y` off the line. The ship is on
its light cone exactly when `z = e^w − 1` solves the code's quadratic, with `A = α du e^φ`, `B = α dv e^(−φ)`, `C = (αy)²`. -/
theorem piece_iff (hα : α ≠ 0) (w : ℝ) :
    let A := α * (du * exp φ)
    let B := α * (dv * exp (-φ))
    let C := α * y * (α * y)
    (du - uAt α φ w) * (dv - vAt α φ w) = y ^ 2 ↔
      (A - 1) * (exp w - 1) ^ 2 + (A + C - (A - 1) * B) * (exp w - 1) + (C - A * B) = 0 := by
  intro A B C
  have hw : exp w * exp (-w) = 1 := by rw [← exp_add]; simp
  have hf : exp φ * exp (-φ) = 1 := by rw [← exp_add]; simp
  have key : (A - 1) * (exp w - 1) ^ 2 + (A + C - (A - 1) * B) * (exp w - 1) + (C - A * B) =
      -(α ^ 2 * exp w) * ((du - uAt α φ w) * (dv - vAt α φ w) - y ^ 2) := by
    simp only [A, B, C, uAt, vAt]
    field_simp
    generalize exp w = E at *; generalize exp (-w) = E' at *; generalize exp φ = F at *; generalize exp (-φ) = F' at *
    linear_combination (-(F * F' * (E - 1)) + F' * α * dv) * hw + ((E - 1) ^ 2 - E * α ^ 2 * du * dv) * hf
  rw [key, mul_eq_zero, or_iff_right (by have := exp_pos w; have : 0 < α ^ 2 := by positivity
                                         have : 0 < α ^ 2 * exp w := by positivity
                                         linarith), sub_eq_zero]

/-- The discriminant is `(C − S)² + 4C`, `S = A + (A − 1)B`: never negative, so the code's `max(0.0)` only ever removes rounding, and
positive off the line of flight. -/
theorem piece_disc (A B C : ℝ) : (A + C - (A - 1) * B) ^ 2 - 4 * (A - 1) * (C - A * B) = (C - (A + (A - 1) * B)) ^ 2 + 4 * C := by ring

/-- `big = −½(b + sign(b)√disc)` is not zero, so `c/big` is always there, and the two candidates `c/big`, `big/a` are all the roots; with
`a = 0`, `c/big` is the only one. -/
theorem piece_roots {a b c σ : ℝ} (hσ : σ ^ 2 = 1) (hb : σ * b = |b|) (hd : 0 < b ^ 2 - 4 * a * c) :
    let big := -(b + σ * √(b ^ 2 - 4 * a * c)) / 2
    big ≠ 0 ∧ (a ≠ 0 → ∀ z, a * z ^ 2 + b * z + c = 0 ↔ z = big / a ∨ z = c / big) ∧ (a = 0 → ∀ z, a * z ^ 2 + b * z + c = 0 ↔ z = c / big) := by
  intro big
  have hs : 0 < √(b ^ 2 - 4 * a * c) := sqrt_pos.mpr hd
  have b0 : big ≠ 0 := fun h => by
    have : σ * (b + σ * √(b ^ 2 - 4 * a * c)) = 0 := by simp only [big] at h; rw [show b + σ * √(b ^ 2 - 4 * a * c) = 0 by linarith]; ring
    have e : σ * (b + σ * √(b ^ 2 - 4 * a * c)) = |b| + √(b ^ 2 - 4 * a * c) := by linear_combination hb + √(b ^ 2 - 4 * a * c) * hσ
    have := abs_nonneg b; linarith
  refine ⟨b0, fun ha z => stable_roots ha hσ hd.le b0 z, fun ha z => ?_⟩
  have e : big = -b := by
    simp only [big]; rw [ha, show b ^ 2 - 4 * 0 * c = b ^ 2 by ring, sqrt_sq_eq_abs, ← hb]
    linear_combination (-b / 2) * hσ
  rw [eq_div_iff b0, e, ha]; constructor <;> intro h <;> linarith

/-- **The choice of root.** Off the line of flight, the sign of `dv − v`, `ahead` in the code, tells the ship sending to the event
(`t_E − t` is the distance) from its receiving (`t − t_E` is). -/
theorem piece_side (hy : 0 < y) {a b : ℝ} (h : a * b = y ^ 2) :
    (0 ≤ b ↔ (a + b) / 2 = √(((b - a) / 2) ^ 2 + y ^ 2)) ∧ (b ≤ 0 ↔ -((a + b) / 2) = √(((b - a) / 2) ^ 2 + y ^ 2)) := by
  have e : ((b - a) / 2) ^ 2 + y ^ 2 = ((a + b) / 2) ^ 2 := by rw [← h]; ring
  have y2 : 0 < a * b := by rw [h]; positivity
  rw [e, sqrt_sq_eq_abs]
  constructor
  · constructor
    · intro hb
      have hb : 0 < b := lt_of_le_of_ne hb fun h0 => by rw [← h0] at y2; simp at y2
      have := pos_of_mul_pos_left y2 hb.le
      rw [abs_of_nonneg (by linarith)]
    · intro h1
      by_contra hb
      have hb := not_le.mp hb
      have : a < 0 := by by_contra ha; have := mul_nonpos_of_nonneg_of_nonpos (not_lt.mp ha) hb.le; linarith
      have := abs_nonneg ((a + b) / 2); linarith
  · constructor
    · intro hb
      have hb : b < 0 := lt_of_le_of_ne hb fun h0 => by rw [h0] at y2; simp at y2
      have : a < 0 := by by_contra ha; have := mul_nonpos_of_nonneg_of_nonpos (not_lt.mp ha) hb.le; linarith
      rw [abs_of_nonpos (by linarith)]
    · intro h1
      by_contra hb
      have hb := not_le.mp hb
      have := pos_of_mul_pos_left y2 hb.le
      have := abs_nonneg ((a + b) / 2); linarith

/-- And one root at most is on each side, whichever way the ship thrusts. `s` is its proper time, `w = αs`. -/
theorem piece_unique (hα : α ≠ 0) (hy : 0 < y) {s₁ s₂ : ℝ}
    (h1 : (du - uAt α φ (α * s₁)) * (dv - vAt α φ (α * s₁)) = y ^ 2) (h2 : (du - uAt α φ (α * s₂)) * (dv - vAt α φ (α * s₂)) = y ^ 2)
    (hs : (0 ≤ dv - vAt α φ (α * s₁) ∧ 0 ≤ dv - vAt α φ (α * s₂)) ∨ (dv - vAt α φ (α * s₁) ≤ 0 ∧ dv - vAt α φ (α * s₂) ≤ 0)) : s₁ = s₂ := by
  -- both null coordinates grow with proper time
  have mono : ∀ {p q : ℝ}, p < q → uAt α φ (α * p) < uAt α φ (α * q) ∧ vAt α φ (α * p) < vAt α φ (α * q) := fun {p q} hpq => by
    have e1 := exp_pos φ; have e2 := exp_pos (-φ)
    unfold uAt vAt
    rcases lt_or_gt_of_ne hα with h | h
    · have k : α * q < α * p := mul_lt_mul_of_neg_left hpq h
      constructor
      · refine div_lt_div_of_neg_of_lt h (mul_lt_mul_of_pos_left ?_ e2)
        have := exp_lt_exp.mpr (neg_lt_neg k); linarith
      · refine div_lt_div_of_neg_of_lt h (mul_lt_mul_of_pos_left ?_ e1)
        have := exp_lt_exp.mpr k; linarith
    · have k : α * p < α * q := mul_lt_mul_of_pos_left hpq h
      constructor
      · refine div_lt_div_of_pos_right (mul_lt_mul_of_pos_left ?_ e2) h
        have := exp_lt_exp.mpr (neg_lt_neg k); linarith
      · refine div_lt_div_of_pos_right (mul_lt_mul_of_pos_left ?_ e1) h
        have := exp_lt_exp.mpr k; linarith
  have no : ∀ {p q : ℝ}, p < q → (du - uAt α φ (α * p)) * (dv - vAt α φ (α * p)) = y ^ 2 → (du - uAt α φ (α * q)) * (dv - vAt α φ (α * q)) = y ^ 2 →
      ¬ ((0 ≤ dv - vAt α φ (α * p) ∧ 0 ≤ dv - vAt α φ (α * q)) ∨ (dv - vAt α φ (α * p) ≤ 0 ∧ dv - vAt α φ (α * q) ≤ 0)) := fun {p q} hpq hp hq hs => by
    obtain ⟨m1, m2⟩ := mono hpq
    have y2 : 0 < y ^ 2 := by positivity
    rcases hs with ⟨-, b⟩ | ⟨a, -⟩
    · have b : 0 < dv - vAt α φ (α * q) := lt_of_le_of_ne b fun h0 => by rw [← h0] at hq; simp at hq; linarith
      have a : 0 < du - uAt α φ (α * q) := pos_of_mul_pos_left (by rw [hq]; exact y2) b.le
      have := mul_lt_mul (by linarith : du - uAt α φ (α * q) < du - uAt α φ (α * p)) (by linarith : dv - vAt α φ (α * q) ≤ dv - vAt α φ (α * p)) b (by linarith)
      rw [hp, hq] at this; exact lt_irrefl _ this
    · have b : 0 < vAt α φ (α * p) - dv := by
        refine lt_of_le_of_ne (by linarith) fun h0 => ?_
        rw [show dv - vAt α φ (α * p) = 0 by linarith] at hp; simp at hp; linarith
      have a : 0 < uAt α φ (α * p) - du := pos_of_mul_pos_left (b := vAt α φ (α * p) - dv) (by nlinarith) b.le
      have := mul_lt_mul (by linarith : uAt α φ (α * p) - du < uAt α φ (α * q) - du) (by linarith : vAt α φ (α * p) - dv ≤ vAt α φ (α * q) - dv) b (by linarith)
      nlinarith
  rcases lt_trichotomy s₁ s₂ with h | h | h
  · exact absurd hs (no h h1 h2)
  · exact h
  · exact absurd (hs.imp And.symm And.symm) (no h h2 h1)

/-- **A coast**: `u = e^(−φ) s`, `v = e^φ s`, and the two meetings are `½(p + q) ∓ √(¼(p − q)² + y²)`, `p = du e^φ`, `q = dv e^(−φ)`. -/
theorem coast_iff (hy : 0 < y) (s : ℝ) :
    let p := du * exp φ
    let q := dv * exp (-φ)
    let r := √((1 / 2 * (p - q)) ^ 2 + y ^ 2)
    ((du - exp (-φ) * s) * (dv - exp φ * s) = y ^ 2 ∧ 0 ≤ dv - exp φ * s ↔ s = 1 / 2 * (p + q) - r) ∧
      ((du - exp (-φ) * s) * (dv - exp φ * s) = y ^ 2 ∧ dv - exp φ * s ≤ 0 ↔ s = 1 / 2 * (p + q) + r) := by
  intro p q r
  have hf : exp φ * exp (-φ) = 1 := by rw [← exp_add]; simp
  have e1 : (du - exp (-φ) * s) * (dv - exp φ * s) = (p - s) * (q - s) := by
    simp only [p, q]; linear_combination (s ^ 2 - du * dv) * hf
  have e2 : dv - exp φ * s = exp φ * (q - s) := by simp only [q]; linear_combination (-dv) * hf
  have ef := exp_pos φ
  have hr : r ^ 2 = (1 / 2 * (p - q)) ^ 2 + y ^ 2 := sq_sqrt (by positivity)
  have hr0 : |1 / 2 * (p - q)| < r := by
    refine lt_sqrt_of_sq_lt ?_; rw [sq_abs]; have : 0 < y ^ 2 := by positivity
    linarith
  obtain ⟨r1, r2⟩ := abs_lt.mp hr0
  have fac : (p - s) * (q - s) = y ^ 2 ↔ s = 1 / 2 * (p + q) - r ∨ s = 1 / 2 * (p + q) + r := by
    rw [← sub_eq_zero (a := s), ← sub_eq_zero (a := s), ← mul_eq_zero, ← sub_eq_zero]
    have : (p - s) * (q - s) - y ^ 2 = (s - (1 / 2 * (p + q) - r)) * (s - (1 / 2 * (p + q) + r)) := by linear_combination hr
    rw [this]
  rw [e1, e2, fac]
  constructor
  · rw [mul_nonneg_iff_of_pos_left ef]
    constructor
    · rintro ⟨h | h, hq⟩
      · exact h
      · linarith
    · intro h; exact ⟨Or.inl h, by linarith⟩
  · rw [mul_nonpos_iff_pos_imp_nonpos]
    constructor
    · rintro ⟨h | h, hq⟩
      · have := hq.1 ef; linarith
      · exact h
    · intro h; exact ⟨Or.inr h, fun _ => by linarith, fun h' => by linarith⟩

end Piece

end SRKitChecks.LightDelay
