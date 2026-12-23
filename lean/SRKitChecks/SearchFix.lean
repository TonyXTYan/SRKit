/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Searches

/-!
# The bracketed search as it is now (`roots::newton`)

`Searches.never` shows that `roots::newton`, as it once was, could bounce until its 100 steps ran out. Two changes mended it: a Newton step below the
tolerance is accepted before the bracket is looked at (and clamped to the bracket), and when the steps run out the bracket that is left is
halved to the same width. `fixed` is the error of that function: a few tolerances, for every rising function whose slope stays between two
positive bounds. The same loop is `rest_state` in `srkit-gravity/moving.rs`, and GRKit's `Path::solve` in `x = 1/r`.
-/

namespace SRKitChecks.SearchFix

open Searches

variable {f d : ℝ → ℝ} {m M r : ℝ}

/-- The halving at the end, with `j` halvings allowed; it stops by the kit's own test. -/
noncomputable def close (f : ℝ → ℝ) (tol fl : ℝ) : ℕ → ℝ → ℝ → ℝ
  | 0, a, b => (a + b) / 2
  | j + 1, a, b =>
    if b - a ≤ 2 * tol * max |(a + b) / 2| fl then (a + b) / 2
    else if 0 < f ((a + b) / 2) then close f tol fl j a ((a + b) / 2) else close f tol fl j ((a + b) / 2) b

/-- `roots::newton` -/
noncomputable def newton (f d : ℝ → ℝ) (tol fl : ℝ) (j : ℕ) : ℕ → ℝ → ℝ → ℝ → ℝ
  | 0, a, b, _ => close f tol fl j a b
  | k + 1, a, b, t =>
    let a' := if 0 < f t then a else t
    let b' := if 0 < f t then t else b
    if f t = 0 then t
    else if |f t / d t| ≤ tol * max |t| fl then min (max (t - f t / d t) a') b'
    else if |next f d a' b' t - t| ≤ tol * max |t| fl ∨ b' - a' ≤ 2 * tol * max |t| fl then next f d a' b' t
    else newton f d tol fl j k a' b' (next f d a' b' t)

lemma close_spec (h : Rising f d m M r) {tol fl S : ℝ} (h0 : 0 ≤ tol) (hfl : fl ≤ S) : ∀ (j : ℕ) (a b : ℝ), a ≤ r → r ≤ b → |a| ≤ S → |b| ≤ S →
    |close f tol fl j a b - r| ≤ 2 * tol * S + (b - a) / 2 ^ j := by
  intro j
  induction j with
  | zero =>
    intro a b h1 h2 h5 _
    have : 0 ≤ tol * S := mul_nonneg h0 ((abs_nonneg _).trans h5)
    simp only [close, pow_zero, div_one]; rw [abs_le]; constructor <;> linarith
  | succ j ih =>
    intro a b h1 h2 h5 h6
    have hS : 0 ≤ tol * S := mul_nonneg h0 ((abs_nonneg _).trans h5)
    have hm : |(a + b) / 2| ≤ S := by
      obtain ⟨p1, p2⟩ := abs_le.mp h5; obtain ⟨p3, p4⟩ := abs_le.mp h6
      rw [abs_le]; constructor <;> linarith
    have hw : 0 ≤ (b - a) / 2 ^ (j + 1) := div_nonneg (by linarith) (by positivity)
    rw [close]
    split_ifs with hc hf
    · have := mul_le_mul_of_nonneg_left (max_le hm hfl) h0
      rw [abs_le]; constructor <;> linarith
    · refine (ih _ _ h1 (h.mono.lt_iff_lt.mp (by rw [h.root]; exact hf)).le h5 hm).trans (le_of_eq ?_)
      rw [pow_succ', ← div_div]; congr 2; ring
    · refine (ih _ _ (h.mono.le_iff_le.mp (by rw [h.root]; exact not_lt.mp hf)) h2 hm h6).trans (le_of_eq ?_)
      rw [pow_succ', ← div_div]; congr 2; ring

/-- Clamping to an interval that holds the root brings a point no further from it. -/
lemma clamp {a b r x : ℝ} (h1 : a ≤ r) (h2 : r ≤ b) : |min (max x a) b - r| ≤ |x - r| := by
  rcases le_total x a with h | h
  · rw [max_eq_right h, min_eq_left (h1.trans h2), abs_of_nonpos (by linarith), abs_of_nonpos (by linarith)]; linarith
  · rw [max_eq_left h]
    rcases le_total x b with k | k
    · rw [min_eq_left k]
    · rw [min_eq_right k, abs_of_nonneg (by linarith), abs_of_nonneg (by linarith)]; linarith

/-- **The repaired `newton`.** For a rising function with slopes in `[m, M]` and any number `k` of steps, the answer is within
`max(M/m, 2)` tolerances of the root, plus `2^-j` of the bracket, `j` being the halvings allowed at the end (the kit goes on until
the bracket is as narrow as the tolerance). -/
theorem fixed (h : Rising f d m M r) {tol fl S : ℝ} (h0 : 0 ≤ tol) (hfl : fl ≤ S) (j : ℕ) :
    ∀ (k : ℕ) (a b t : ℝ), a ≤ r → r ≤ b → a ≤ t → t ≤ b → |a| ≤ S → |b| ≤ S →
      |newton f d tol fl j k a b t - r| ≤ max (M / m) 2 * tol * S + (b - a) / 2 ^ j := by
  intro k
  have hK : 2 ≤ max (M / m) 2 := le_max_right _ _
  induction k with
  | zero =>
    intro a b t h1 h2 _ _ h5 h6
    have hS := mul_nonneg h0 ((abs_nonneg _).trans h5)
    have := mul_le_mul_of_nonneg_right hK hS
    rw [newton]; linarith [close_spec h h0 hfl j a b h1 h2 h5 h6]
  | succ k ih =>
    intro a b t h1 h2 h3 h4 h5 h6
    obtain ⟨a', b', ea, eb, q1, q2, q3, q4, q5, q6, q7⟩ := h.bracket h1 h2 h3 h4
    have hS : 0 ≤ S := (abs_nonneg _).trans h5
    have ht : max |t| fl ≤ S := max_le (abs_le_max_abs_abs h3 h4 |>.trans (max_le h5 h6)) hfl
    have hts := mul_le_mul_of_nonneg_left ht h0
    have h8 : 0 ≤ max (M / m) 2 * tol * S := by positivity
    have h9 : 0 ≤ (b - a) / 2 ^ j := div_nonneg (by linarith) (by positivity)
    have h10 : 2 * (tol * S) ≤ max (M / m) 2 * tol * S := by
      rw [mul_assoc]; exact mul_le_mul_of_nonneg_right hK (mul_nonneg h0 hS)
    have hw : (b' - a') / 2 ^ j ≤ (b - a) / 2 ^ j := by gcongr
    have step : |f t / d t| ≤ tol * max |t| fl → |t - f t / d t - r| ≤ max (M / m) 2 * tol * S := fun e => by
      have := Views.newton_stop h.pos h.der h.lo h.hi h.root (t := t)
      have h11 : 0 ≤ M / m := div_nonneg (h.pos.le.trans ((h.lo 0).trans (h.hi 0))) h.pos.le
      have := this.trans (mul_le_mul_of_nonneg_left (e.trans hts) h11)
      have h12 : M / m * (tol * S) ≤ max (M / m) 2 * (tol * S) := mul_le_mul_of_nonneg_right (le_max_left _ _) (mul_nonneg h0 hS)
      rw [mul_assoc]; linarith
    rw [newton]
    rw [← ea, ← eb]
    split_ifs with e0 e2 e1
    · have : t = r := h.mono.injective (by rw [e0, h.root])
      rw [this, sub_self, abs_zero]; linarith
    · linarith [(clamp q3 q4).trans (step e2)]
    · rcases e1 with e1 | e1
      · unfold next at e1 ⊢
        split_ifs at e1 ⊢ with hin
        · linarith [step (by rwa [show t - f t / d t - t = -(f t / d t) by ring, abs_neg] at e1)]
        · have : |(a' + b') / 2 - r| ≤ |(a' + b') / 2 - t| := by
            rcases q7 with ⟨rfl, _⟩ | ⟨rfl, _⟩
            · rw [abs_of_nonneg (by linarith : 0 ≤ (t + b') / 2 - t), abs_le]; constructor <;> linarith
            · rw [abs_of_nonpos (by linarith : (a' + t) / 2 - t ≤ 0), abs_le]; constructor <;> linarith
          linarith [mul_nonneg h0 hS]
      · have : |next f d a' b' t - r| ≤ b' - a' := by rw [abs_le]; constructor <;> linarith
        linarith
    · have hA : ∀ x, a ≤ x → x ≤ b → |x| ≤ S := fun x h7 h8 => (abs_le_max_abs_abs h7 h8).trans (max_le h5 h6)
      exact (ih a' b' _ q3 q4 q5 q6 (hA _ q1 (by linarith)) (hA _ (by linarith) q2)).trans (by linarith)

/-- The halving does stop: once `(b − a)/2ʲ ≤ 2 tol fl`, allowing more halvings changes nothing. -/
theorem close_stops (f : ℝ → ℝ) {tol fl : ℝ} (h0 : 0 ≤ tol) : ∀ (j : ℕ) (a b : ℝ), (b - a) / 2 ^ j ≤ 2 * tol * fl →
    ∀ i, close f tol fl (j + i) a b = close f tol fl j a b := by
  have base : ∀ (a b : ℝ), b - a ≤ 2 * tol * fl → ∀ i, close f tol fl i a b = (a + b) / 2 := fun a b h i => by
    cases i with
    | zero => rfl
    | succ i =>
      rw [close, ite_eq_left]
      exact h.trans (mul_le_mul_of_nonneg_left (le_max_right _ _) (by positivity))
  intro j
  induction j with
  | zero => intro a b h i; rw [pow_zero, div_one] at h; rw [base a b h, base a b h]
  | succ j ih =>
    intro a b h i
    have e : (b - a) / 2 ^ (j + 1) = ((b - a) / 2) / 2 ^ j := by rw [pow_succ', div_div]
    rw [e] at h
    rw [show j + 1 + i = (j + i) + 1 by ring, close, close]
    split_ifs
    · rfl
    · exact ih _ _ (by rwa [show (a + b) / 2 - a = (b - a) / 2 by ring]) i
    · exact ih _ _ (by rwa [show b - (a + b) / 2 = (b - a) / 2 by ring]) i

end SRKitChecks.SearchFix
