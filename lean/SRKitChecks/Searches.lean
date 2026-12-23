/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Views
import Mathlib.Analysis.Convex.SpecificFunctions.Basic

/-!
# Do the kits' bracketed Newton searches finish?

SRKit finds light arrivals with `roots::newton`: Newton's step where it stays inside the bracket, a bisection
otherwise, up to 100 steps, and the last point if none of them met the stopping test. Its comment says that this
always converges because the function rises. As mathematics that is false:

* `never` gives a smooth function with slopes between `3/4` and `3`, and a start, from which the search swings between
  two points on either side of the root for as many steps as it is allowed and ends more than 1 away from it. Every
  step lies inside the bracket, so no bisection ever happens.
* `slow_body` is the case that does work: when the slopes differ by a factor of at most `3/2` every step halves the
  error. A light cone's slope lies in `[1 − β, 1 + β]`, so this covers `β ≤ 1/5`.
* `repaired` is a repair that changes no answer the search now gets right: when the steps run out, bisect the bracket
  it still holds.
* `reach_finishes`: `reach` runs a loop of its own, on a convex function, and always meets its stopping test within 80
  steps.
-/

namespace SRKitChecks.Searches

open Real

/-! ### `roots::newton` -/

/-- The next point: Newton's if it is strictly inside the bracket, the middle otherwise -/
noncomputable def next (f d : ℝ → ℝ) (a b t : ℝ) : ℝ :=
  if a < t - f t / d t ∧ t - f t / d t < b then t - f t / d t else (a + b) / 2

/-- `roots::newton` with `k` steps left; `fl` is its `scale_floor`, `last` what it does when the steps run out
(the kit returns the point it has) -/
noncomputable def search (f d : ℝ → ℝ) (tol fl : ℝ) (last : ℝ → ℝ → ℝ → ℝ) : ℕ → ℝ → ℝ → ℝ → ℝ
  | 0, a, b, t => last a b t
  | k + 1, a, b, t =>
    let a' := if 0 < f t then a else t
    let b' := if 0 < f t then t else b
    if f t = 0 then t
    else if |next f d a' b' t - t| ≤ tol * max |t| fl ∨ b' - a' ≤ 2 * tol * max |t| fl then next f d a' b' t
    else search f d tol fl last k a' b' (next f d a' b' t)

/-! ### A search that never ends -/

/-- A rising function the search fails on -/
noncomputable def swing (x : ℝ) : ℝ := x + 9 * x / (5 * (1 + 2 * x ^ 2))
/-- Its slope -/
noncomputable def swing' (x : ℝ) : ℝ := (20 * x ^ 4 + 2 * x ^ 2 + 14) / (5 * (1 + 2 * x ^ 2) ^ 2)

theorem swing_deriv (x : ℝ) : HasDerivAt swing (swing' x) x := by
  have h : HasDerivAt (fun x : ℝ => 5 * (1 + 2 * x ^ 2)) (20 * x) x := by
    have := (((hasDerivAt_id' x).pow 2).const_mul 2).const_add 1 |>.const_mul 5
    exact this.congr_deriv (by norm_num; ring)
  have hd : 5 * (1 + 2 * x ^ 2) ≠ 0 := by positivity
  refine ((hasDerivAt_id' x).add (((hasDerivAt_id' x).const_mul 9).div h hd)).congr_deriv ?_
  unfold swing'
  have : 1 + 2 * x ^ 2 ≠ 0 := by positivity
  field_simp; ring

theorem swing_slope (x : ℝ) : 3 / 4 ≤ swing' x ∧ swing' x ≤ 3 := by
  unfold swing'
  rw [div_le_div_iff₀ (by norm_num) (by positivity), div_le_iff₀ (by positivity)]
  constructor
  · nlinarith [sq_nonneg (2 * x ^ 2 - 3)]
  · nlinarith [sq_nonneg x, sq_nonneg (x ^ 2)]

lemma swing_newton (x : ℝ) : x - swing x / swing' x = -(18 * x ^ 3 / (10 * x ^ 4 + x ^ 2 + 7)) := by
  unfold swing swing'
  have h1 : 1 + 2 * x ^ 2 ≠ 0 := by positivity
  have h2 : 10 * x ^ 4 + x ^ 2 + 7 ≠ 0 := by positivity
  have h3 : 20 * x ^ 4 + 2 * x ^ 2 + 14 ≠ 0 := by positivity
  field_simp; ring

/-- From `1 < x ≤ 3/2` Newton's step goes to the other side, no nearer than 1 and nearer than `x`. -/
lemma swing_step {x : ℝ} (h1 : 1 < x) (h2 : x ≤ 3 / 2) :
    1 < 18 * x ^ 3 / (10 * x ^ 4 + x ^ 2 + 7) ∧ 18 * x ^ 3 / (10 * x ^ 4 + x ^ 2 + 7) < x := by
  have hd : 0 < 10 * x ^ 4 + x ^ 2 + 7 := by positivity
  rw [lt_div_iff₀ hd, div_lt_iff₀ hd]
  constructor
  · have : 0 < (x - 1) * (-10 * x ^ 3 + 8 * x ^ 2 + 7 * x + 7) := by
      refine mul_pos (by linarith) ?_
      have h3 : x ^ 2 ≤ 9 / 4 := by nlinarith
      nlinarith [mul_le_mul_of_nonneg_left h3 (by linarith : 0 ≤ x), mul_nonneg (by linarith : 0 ≤ 3 / 2 - x) (by linarith : 0 ≤ x)]
    nlinarith
  · have : 0 < x * ((x ^ 2 - 1) * (10 * x ^ 2 - 7)) := by
      have h3 : 1 < x ^ 2 := by nlinarith
      exact mul_pos (by linarith) (mul_pos (by linarith) (by linarith))
    nlinarith

/-- **The search can swing for ever.** `swing` rises, its slope stays between `3/4` and `3` and its root is 0. Started
at `3/2` in the bracket `[−2, 2]` the search ends more than 1 from the root, however many steps it is given. -/
theorem never {tol : ℝ} (h0 : 0 ≤ tol) (h1 : tol ≤ 1 / 2) (k : ℕ) :
    1 < |search swing swing' tol 1 (fun _ _ t => t) k (-2) 2 (3 / 2)| := by
  have key : ∀ k a b t, 1 < |t| → |t| ≤ 3 / 2 → (0 < t → a ≤ -t) → (t < 0 → -t ≤ b) →
      1 < |search swing swing' tol 1 (fun _ _ t => t) k a b t| := by
    intro k
    induction k with
    | zero => intro a b t h _ _ _; exact h
    | succ k ih =>
      intro a b t h2 h3 h4 h5
      have hs : tol * max |t| 1 ≤ 3 / 4 := by rw [max_eq_left h2.le]; nlinarith
      have hf : swing t = t * (1 + 9 / (5 * (1 + 2 * t ^ 2))) := by unfold swing; ring
      have hq : 0 < 1 + 9 / (5 * (1 + 2 * t ^ 2)) := by positivity
      rw [search]
      rcases lt_trichotomy t 0 with ht | ht | ht
      · have e : |t| = -t := abs_of_neg ht
        rw [e] at h2 h3
        obtain ⟨g1, g2⟩ := swing_step (x := -t) h2 h3
        have hN : t - swing t / swing' t = 18 * (-t) ^ 3 / (10 * (-t) ^ 4 + (-t) ^ 2 + 7) := by
          rw [swing_newton]; ring
        generalize 18 * (-t) ^ 3 / (10 * (-t) ^ 4 + (-t) ^ 2 + 7) = g at *
        have hv : swing t < 0 := by rw [hf]; exact mul_neg_of_neg_of_pos ht hq
        have hb := h5 ht
        have hn : next swing swing' t b t = g := by
          unfold next; rw [hN, ite_eq_left ⟨by linarith, by linarith⟩]
        rw [ite_eq_right hv.not_gt, ite_eq_right hv.not_gt, ite_eq_right hv.ne, hn, ite_eq_right]
        · exact ih t b g (by rw [abs_of_pos (by linarith)]; exact g1) (by rw [abs_of_pos (by linarith)]; linarith)
            (fun _ => by linarith) (fun h => by linarith)
        · rw [abs_of_pos (by linarith)]; push Not; constructor <;> linarith
      · rw [ht, abs_zero] at h2; linarith
      · have e : |t| = t := abs_of_pos ht
        rw [e] at h2 h3
        obtain ⟨g1, g2⟩ := swing_step h2 h3
        have hN := swing_newton t
        generalize 18 * t ^ 3 / (10 * t ^ 4 + t ^ 2 + 7) = g at *
        have hv : 0 < swing t := by rw [hf]; exact mul_pos ht hq
        have ha := h4 ht
        have hn : next swing swing' a t t = -g := by
          unfold next; rw [hN, ite_eq_left ⟨by linarith, by linarith⟩]
        rw [ite_eq_left hv, ite_eq_left hv, ite_eq_right hv.ne', hn, ite_eq_right]
        · exact ih a t (-g) (by rw [abs_neg, abs_of_pos (by linarith)]; exact g1)
            (by rw [abs_neg, abs_of_pos (by linarith)]; linarith) (fun h => by linarith) (fun _ => by linarith)
        · rw [abs_of_neg (by linarith)]; push Not; constructor <;> linarith
  refine key k _ _ _ ?_ ?_ ?_ ?_ <;> norm_num [abs_of_pos]

/-! ### Slow bodies, and the repair -/

/-- What the searches need of a function: its slope `d` lies in `[m, M]` and is the kit's, and `r` is the root -/
structure Rising (f d : ℝ → ℝ) (m M r : ℝ) : Prop where
  pos : 0 < m
  der : ∀ x, HasDerivAt f (d x) x
  lo : ∀ x, m ≤ d x
  hi : ∀ x, d x ≤ M
  root : f r = 0

variable {f d : ℝ → ℝ} {m M r : ℝ}

lemma Rising.mono (h : Rising f d m M r) : StrictMono f :=
  strictMono_of_hasDerivAt_pos h.der fun x => h.pos.trans_le (h.lo x)

/-- The secant from the root has a slope between the bounds -/
lemma Rising.secant (h : Rising f d m M r) (t : ℝ) : ∃ g, m ≤ g ∧ g ≤ M ∧ f t = g * (t - r) := by
  rcases lt_trichotomy t r with ht | ht | ht
  · obtain ⟨c, _, hc⟩ := exists_hasDerivAt_eq_slope f d ht (HasDerivAt.continuousOn fun x _ => h.der x) fun x _ => h.der x
    exact ⟨d c, h.lo c, h.hi c, by rw [hc, h.root]; have : r - t ≠ 0 := by linarith
                                   field_simp; ring⟩
  · exact ⟨d t, h.lo t, h.hi t, by rw [ht, h.root, sub_self, mul_zero]⟩
  · obtain ⟨c, _, hc⟩ := exists_hasDerivAt_eq_slope f d ht (HasDerivAt.continuousOn fun x _ => h.der x) fun x _ => h.der x
    exact ⟨d c, h.lo c, h.hi c, by rw [hc, h.root]; have : t - r ≠ 0 := by linarith
                                   field_simp; ring⟩

/-- What one evaluation leaves: the bracket still holds the root, the point is one of its ends, and the next point is
inside it -/
lemma Rising.bracket (h : Rising f d m M r) {a b t : ℝ} (ha : a ≤ r) (hb : r ≤ b) (hat : a ≤ t) (htb : t ≤ b) :
    ∃ a' b', a' = (if 0 < f t then a else t) ∧ b' = (if 0 < f t then t else b) ∧ a ≤ a' ∧ b' ≤ b ∧ a' ≤ r ∧ r ≤ b' ∧
      a' ≤ next f d a' b' t ∧ next f d a' b' t ≤ b' ∧ (t = a' ∧ t ≤ r ∨ t = b' ∧ r < t) := by
  have hm := h.mono
  have hk : ∀ {a' b' : ℝ}, a' ≤ r → r ≤ b' → a' ≤ next f d a' b' t ∧ next f d a' b' t ≤ b' := fun h1 h2 => by
    unfold next; split_ifs with hc
    · exact ⟨hc.1.le, hc.2.le⟩
    · constructor <;> linarith
  refine ⟨_, _, rfl, rfl, ?_⟩
  split_ifs with hf
  · have : r < t := hm.lt_iff_lt.mp (by rw [h.root]; exact hf)
    exact ⟨le_rfl, htb, ha, this.le, (hk ha this.le).1, (hk ha this.le).2, Or.inr ⟨rfl, this⟩⟩
  · have : t ≤ r := hm.le_iff_le.mp (by rw [h.root]; exact not_lt.mp hf)
    exact ⟨hat, le_rfl, this, hb, (hk this hb).1, (hk this hb).2, Or.inl ⟨rfl, this⟩⟩

/-- With slopes within `3/2` of each other every step halves the error, a bisection included -/
lemma Rising.halves (h : Rising f d m M r) (hM : 2 * M ≤ 3 * m) {a b t : ℝ} (h1 : a ≤ r) (h2 : r ≤ b) (h0 : t ≠ r)
    (hc : t = a ∧ t ≤ r ∨ t = b ∧ r < t) : |next f d a b t - r| ≤ |t - r| / 2 := by
  obtain ⟨g, g1, g2, hg⟩ := h.secant t
  have hd : 0 < d t := h.pos.trans_le (h.lo t)
  have hn : |t - f t / d t - r| ≤ |t - r| / 2 := by
    have e : t - f t / d t - r = (d t - g) / d t * (t - r) := by rw [hg]; field_simp; ring
    rw [e, abs_mul, abs_div, abs_of_pos hd]
    have : |d t - g| / d t ≤ 1 / 2 := by
      rw [div_le_iff₀ hd, abs_le]; constructor <;> linarith [h.lo t, h.hi t]
    nlinarith [abs_nonneg (t - r)]
  unfold next; split_ifs with hb
  · exact hn
  · -- the step left the bracket, so the root is close to the other end
    rcases hc with ⟨rfl, ht⟩ | ⟨rfl, ht⟩
    · have h4 : t < t - f t / d t := by
        have : f t < 0 := by rw [hg]; exact mul_neg_of_pos_of_neg (h.pos.trans_le g1) (by
          rcases ht.lt_or_eq with h | h; exacts [by linarith, absurd h h0])
        have := div_neg_of_neg_of_pos this hd; linarith
      have h3 : b ≤ t - f t / d t := by by_contra hq; exact hb ⟨h4, by linarith⟩
      rw [abs_of_nonpos (by linarith : t - r ≤ 0), abs_le] at *
      constructor <;> linarith [hn.1, hn.2]
    · have hs : t - f t / d t < t := by
        have : 0 < f t := by rw [hg]; exact mul_pos (h.pos.trans_le g1) (by linarith)
        have := div_pos this hd; linarith
      have h3 : t - f t / d t ≤ a := by by_contra hq; exact hb ⟨by linarith, hs⟩
      rw [abs_of_pos (by linarith : 0 < t - r), abs_le] at *
      constructor <;> linarith [hn.1, hn.2]

/-- **Where the search is sound.** With slopes within a factor `3/2` of each other, `k` steps leave an error of at most
`2^-k` of the first one, or the search stopped by its own test with twice the tolerance. `S` is the size of the
bracket. For light the slopes are `1 ∓ β`, so this holds up to `β = 1/5`. -/
theorem slow_body (h : Rising f d m M r) (hM : 2 * M ≤ 3 * m) {tol fl S : ℝ} (h0 : 0 ≤ tol) (hfl : fl ≤ S) :
    ∀ (k : ℕ) (a b t : ℝ), a ≤ r → r ≤ b → a ≤ t → t ≤ b → |a| ≤ S → |b| ≤ S →
      |search f d tol fl (fun _ _ t => t) k a b t - r| ≤ |t - r| / 2 ^ k + 2 * tol * S := by
  intro k
  induction k with
  | zero =>
    intro a b t _ _ _ _ h5 _
    have : 0 ≤ S := (abs_nonneg _).trans h5
    simp only [search, pow_zero, div_one]
    linarith [mul_nonneg (mul_nonneg two_pos.le h0) this]
  | succ k ih =>
    intro a b t h1 h2 h3 h4 h5 h6
    obtain ⟨a', b', ea, eb, q1, q2, q3, q4, q5, q6, q7⟩ := h.bracket h1 h2 h3 h4
    have hS : 0 ≤ S := (abs_nonneg _).trans h5
    have ht : max |t| fl ≤ S := max_le (abs_le_max_abs_abs h3 h4 |>.trans (max_le h5 h6)) hfl
    have hts := mul_le_mul_of_nonneg_left ht h0
    rw [search]
    rw [← ea, ← eb]
    split_ifs with e0 e1
    · have : t = r := h.mono.injective (by rw [e0, h.root])
      rw [this, sub_self, abs_zero]; positivity
    · have hp : 0 ≤ |t - r| / 2 ^ (k + 1) := by positivity
      rcases e1 with e1 | e1
      · have hh := h.halves hM q3 q4 (fun e => e0 (by rw [e, h.root])) q7
        have : |t - r| ≤ |next f d a' b' t - t| + |next f d a' b' t - r| := by
          rw [abs_sub_comm (next f d a' b' t) t]; exact abs_sub_le _ _ _
        linarith [mul_nonneg h0 hS]
      · have : |next f d a' b' t - r| ≤ b' - a' := by rw [abs_le]; constructor <;> linarith
        linarith
    · have hh := h.halves hM q3 q4 (fun e => e0 (by rw [e, h.root])) q7
      have hA : ∀ x, a ≤ x → x ≤ b → |x| ≤ S := fun x h7 h8 => (abs_le_max_abs_abs h7 h8).trans (max_le h5 h6)
      refine (ih a' b' _ q3 q4 q5 q6 (hA _ q1 (by linarith)) (hA _ (by linarith) q2)).trans ?_
      have : |next f d a' b' t - r| / 2 ^ k ≤ |t - r| / 2 / 2 ^ k := by gcongr
      rw [pow_succ', ← div_div]; linarith

/-- `j` bisections, then the middle -/
noncomputable def halve (f : ℝ → ℝ) : ℕ → ℝ → ℝ → ℝ
  | 0, a, b => (a + b) / 2
  | j + 1, a, b => if 0 < f ((a + b) / 2) then halve f j a ((a + b) / 2) else halve f j ((a + b) / 2) b

lemma Rising.halve_spec (h : Rising f d m M r) : ∀ (j : ℕ) (a b : ℝ), a ≤ r → r ≤ b → |halve f j a b - r| ≤ (b - a) / 2 ^ j := by
  intro j
  induction j with
  | zero => intro a b h1 h2; simp only [halve, pow_zero, div_one]; rw [abs_le]; constructor <;> linarith
  | succ j ih =>
    intro a b h1 h2
    rw [halve, pow_succ', ← div_div]
    split_ifs with hf
    · refine (ih _ _ h1 (h.mono.lt_iff_lt.mp (by rw [h.root]; exact hf)).le).trans (le_of_eq ?_); congr 1; ring
    · refine (ih _ _ (h.mono.le_iff_le.mp (by rw [h.root]; exact not_lt.mp hf)) h2).trans (le_of_eq ?_); congr 1; ring

/-- **A repair**: if the steps run out, bisect the bracket the search still holds. For every rising function with slopes
in `[m, M]`, whatever the number `k` of steps before it, the answer is within a few tolerances (`M/m`, or 2) of the root,
plus `2^-j` of the bracket. Where the search now stops by its own test nothing changes. -/
theorem repaired (h : Rising f d m M r) {tol fl S : ℝ} (h0 : 0 ≤ tol) (hfl : fl ≤ S) (j : ℕ) :
    ∀ (k : ℕ) (a b t : ℝ), a ≤ r → r ≤ b → a ≤ t → t ≤ b → |a| ≤ S → |b| ≤ S →
      |search f d tol fl (fun a b _ => halve f j a b) k a b t - r| ≤ max (M / m) 2 * tol * S + (b - a) / 2 ^ j := by
  intro k
  have hK : 2 ≤ max (M / m) 2 := le_max_right _ _
  induction k with
  | zero =>
    intro a b t h1 h2 _ _ h5 _
    have : 0 ≤ S := (abs_nonneg _).trans h5
    have h8 : 0 ≤ max (M / m) 2 * tol * S := by positivity
    rw [search]; linarith [h.halve_spec j a b h1 h2]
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
    rw [search]
    rw [← ea, ← eb]
    split_ifs with e0 e1
    · have : t = r := h.mono.injective (by rw [e0, h.root])
      rw [this, sub_self, abs_zero]; linarith
    · rcases e1 with e1 | e1
      · unfold next at e1 ⊢
        split_ifs at e1 ⊢ with hin
        · have := Views.newton_stop h.pos h.der h.lo h.hi h.root (t := t)
          have e2 : |f t / d t| ≤ tol * S := by
            have : t - f t / d t - t = -(f t / d t) := by ring
            rw [this, abs_neg] at e1; linarith
          have h11 : 0 ≤ M / m := div_nonneg (h.pos.le.trans ((h.lo 0).trans (h.hi 0))) h.pos.le
          have := this.trans (mul_le_mul_of_nonneg_left e2 h11)
          have h12 : M / m * (tol * S) ≤ max (M / m) 2 * (tol * S) :=
            mul_le_mul_of_nonneg_right (le_max_left _ _) (mul_nonneg h0 hS)
          rw [mul_assoc]; linarith
        · have : |(a' + b') / 2 - r| ≤ |(a' + b') / 2 - t| := by
            rcases q7 with ⟨rfl, _⟩ | ⟨rfl, _⟩
            · rw [abs_of_nonneg (by linarith : 0 ≤ (t + b') / 2 - t), abs_le]; constructor <;> linarith
            · rw [abs_of_nonpos (by linarith : (a' + t) / 2 - t ≤ 0), abs_le]; constructor <;> linarith
          linarith [mul_nonneg h0 hS]
      · have : |next f d a' b' t - r| ≤ b' - a' := by rw [abs_le]; constructor <;> linarith
        linarith
    · have hA : ∀ x, a ≤ x → x ≤ b → |x| ≤ S := fun x h7 h8 => (abs_le_max_abs_abs h7 h8).trans (max_le h5 h6)
      exact (ih a' b' _ q3 q4 q5 q6 (hA _ q1 (by linarith)) (hA _ (by linarith) q2)).trans (by linarith)

/-! ### `reach` -/

/-- A convex function whose slope lies in `[0, 2]`: `d x` is a slope of support at `x` -/
structure Convex2 (f d : ℝ → ℝ) : Prop where
  sup : ∀ x y, f x + d x * (y - x) ≤ f y
  nonneg : ∀ x, 0 ≤ d x
  le : ∀ x, d x ≤ 2

/-- `reach`'s next point: Newton's if the slope is above `10⁻⁹` and the point is inside, the middle otherwise -/
noncomputable def nextR (f d : ℝ → ℝ) (a b t : ℝ) : ℝ :=
  if 1 / 10 ^ 9 < d t ∧ a < t - f t / d t ∧ t - f t / d t < b then t - f t / d t else (a + b) / 2

/-- `reach`'s loop meets its own stopping test within `k` steps; `E` is `1 + budget` -/
def Stops (f d : ℝ → ℝ) (E : ℝ) : ℕ → ℝ → ℝ → ℝ → Prop
  | 0, _, _, _ => False
  | k + 1, a, b, t =>
    let a' := if f t < 0 then t else a
    let b' := if f t < 0 then b else t
    |f t| < 1 / 10 ^ 12 * E ∨ b' - a' < 1 / 10 ^ 13 * E ∨ Stops f d E k a' b' (nextR f d a' b' t)

variable {E : ℝ}

lemma Stops.succ : ∀ {k : ℕ} {a b t : ℝ}, Stops f d E k a b t → Stops f d E (k + 1) a b t := by
  intro k
  induction k with
  | zero => intro a b t h; exact h.elim
  | succ k ih =>
    intro a b t h
    rw [Stops] at h ⊢
    exact h.imp id (Or.imp id ih)

lemma Stops.mono {k l : ℕ} (hkl : k ≤ l) {a b t : ℝ} (h : Stops f d E k a b t) : Stops f d E l a b t := by
  induction hkl with
  | refl => exact h
  | step _ ih => exact ih.succ

lemma Stops.left {k : ℕ} {a b t : ℝ} (ht : f t < 0)
    (h : ¬ |f t| < 1 / 10 ^ 12 * E → ¬ b - t < 1 / 10 ^ 13 * E → Stops f d E k t b (nextR f d t b t)) :
    Stops f d E (k + 1) a b t := by
  rw [Stops]; simp only [ite_eq_left ht]
  by_cases h1 : |f t| < 1 / 10 ^ 12 * E
  · exact Or.inl h1
  by_cases h2 : b - t < 1 / 10 ^ 13 * E
  · exact Or.inr (Or.inl h2)
  exact Or.inr (Or.inr (h h1 h2))

lemma Stops.right {k : ℕ} {a b t : ℝ} (ht : 0 ≤ f t)
    (h : ¬ |f t| < 1 / 10 ^ 12 * E → ¬ t - a < 1 / 10 ^ 13 * E → Stops f d E k a t (nextR f d a t t)) :
    Stops f d E (k + 1) a b t := by
  rw [Stops]; simp only [ite_eq_right ht.not_gt]
  by_cases h1 : |f t| < 1 / 10 ^ 12 * E
  · exact Or.inl h1
  by_cases h2 : t - a < 1 / 10 ^ 13 * E
  · exact Or.inr (Or.inl h2)
  exact Or.inr (Or.inr (h h1 h2))

lemma Convex2.slope_mono (h : Convex2 f d) {x y : ℝ} (hxy : x ≤ y) : d x ≤ d y := by
  rcases hxy.eq_or_lt with rfl | hxy
  · exact le_rfl
  have h1 := h.sup x y; have h2 := h.sup y x
  by_contra hc; push Not at hc
  nlinarith [mul_pos (sub_pos.2 hc) (sub_pos.2 hxy)]

/-- On the flat part (slope at most `10⁻⁹` at the upper end) every step halves the bracket and the value is tiny. -/
lemma Convex2.flat (h : Convex2 f d) (hE : 0 < E) : ∀ (j : ℕ) (a b t : ℝ), f a ≤ 0 → 0 ≤ f b → d b ≤ 1 / 10 ^ 9 →
    a ≤ t → t ≤ b → t - a ≤ 2 ^ j * (E / 2000) → b - t ≤ 2 ^ j * (E / 2000) → Stops f d E (j + 1) a b t := by
  intro j
  induction j with
  | zero =>
    intro a b t ha hb hd h1 h2 h3 h4
    have q := h.slope_mono h2
    refine Or.inl ?_
    have e1 := h.sup t a; have e2 := h.sup b t
    have e3 : d t * (t - a) ≤ 1 / 10 ^ 9 * (t - a) := mul_le_mul_of_nonneg_right (q.trans hd) (by linarith)
    have e4 : d b * (b - t) ≤ 1 / 10 ^ 9 * (b - t) := mul_le_mul_of_nonneg_right hd (by linarith)
    rw [abs_lt]; norm_num at *; constructor <;> nlinarith
  | succ j ih =>
    intro a b t ha hb hd h1 h2 h3 h4
    have q := (h.slope_mono h2).trans hd
    have hn : ∀ a b, nextR f d a b t = (a + b) / 2 := fun a b => by
      unfold nextR; rw [ite_eq_right]; exact fun hh => hh.1.not_ge q
    rw [pow_succ] at h3 h4
    rcases lt_or_ge (f t) 0 with ht | ht
    · refine Stops.left ht fun _ _ => ?_
      rw [hn]; exact ih t b _ ht.le hb hd (by linarith) (by linarith) (by linarith) (by linarith)
    · refine Stops.right ht fun _ _ => ?_
      rw [hn]; exact ih a t _ ha ht q (by linarith) (by linarith) (by linarith) (by linarith)

/-- One step from the right of the root, where the slope is not tiny -/
lemma Convex2.step (h : Convex2 f d) {a b : ℝ} (ha : f a ≤ 0) (hb : 0 < f b) (hab : a < b) (hd : 1 / 10 ^ 9 < d b) :
    let x := nextR f d a b b
    a < x ∧ x < b ∧ 0 ≤ f x ∧ f x * d x * (x - a) ≤ f b * d b * (b - a) / 4 := by
  intro x
  have hq : 0 < d b := lt_trans (by positivity) hd
  have e1 := h.sup b a
  have hlt : b - f b / d b < b := by have := div_pos hb hq; linarith
  have hle : a ≤ b - f b / d b := by
    have : f b / d b ≤ b - a := by rw [div_le_iff₀ hq]; nlinarith
    linarith
  rcases hle.eq_or_lt with he | hgt
  · -- the step lands on the lower end: the middle
    have hx : x = (a + b) / 2 := by
      simp only [x, nextR]; rw [ite_eq_right]; exact fun hh => hh.2.1.ne he
    have h2 := h.sup b x; have h3 := h.sup x a; have h4 := h.sup x b
    have hfb : f b = d b * (b - a) := by rw [he]; field_simp; ring
    have h5 : d x ≤ d b := h.slope_mono (by rw [hx]; linarith)
    have hfx : 0 ≤ f x := by rw [hx] at h2 ⊢; nlinarith
    have hfx2 : f x ≤ f b / 2 := by rw [hx] at h3 h4 ⊢; linarith
    refine ⟨by rw [hx]; linarith, by rw [hx]; linarith, hfx, ?_⟩
    have h6 : f x * d x ≤ f b / 2 * d b := mul_le_mul hfx2 h5 (h.nonneg x) (by linarith)
    have : x - a = (b - a) / 2 := by rw [hx]; ring
    rw [this]; nlinarith [mul_le_mul_of_nonneg_right h6 (by linarith : 0 ≤ (b - a) / 2)]
  · have hx : x = b - f b / d b := by simp only [x, nextR]; rw [ite_eq_left ⟨hd, hgt, hlt⟩]
    have h2 := h.sup b x; have h3 := h.sup x b
    have hfx : 0 ≤ f x := by
      have : d b * (x - b) = -f b := by rw [hx]; field_simp; ring
      linarith
    refine ⟨by rw [hx]; exact hgt, by rw [hx]; exact hlt, hfx, ?_⟩
    have h4 : f x * d b + d x * f b ≤ f b * d b := by
      have : d x * (b - x) * d b = d x * f b := by rw [hx]; field_simp; ring
      nlinarith [mul_le_mul_of_nonneg_right h3 hq.le]
    have h5 : f x * d x ≤ f b * d b / 4 := by
      have hdx := h.nonneg x
      have hP : 0 < f b * d b := mul_pos hb hq
      have h6 : 0 ≤ f x * d b + d x * f b := by positivity
      have h7 := pow_le_pow_left₀ h6 h4 2
      have h8 : 4 * (f x * d x) * (f b * d b) ≤ (f b * d b) * (f b * d b) := by
        nlinarith [sq_nonneg (f x * d b - d x * f b)]
      have := le_of_mul_le_mul_right h8 hP
      linarith
    have h9 : x - a ≤ b - a := by rw [hx]; linarith
    have h10 : 0 ≤ x - a := by rw [hx]; linarith
    calc f x * d x * (x - a) ≤ f b * d b / 4 * (b - a) := mul_le_mul h5 h9 h10 (by positivity)
      _ = _ := by ring

/-- From the right of the root: value times slope times width falls by 4 a step, and bounds the value's square. -/
lemma Convex2.right (h : Convex2 f d) (hE : 0 < E) : ∀ (j : ℕ) (a b : ℝ), f a ≤ 0 → 1 / 10 ^ 12 * E ≤ f b → a < b →
    b - a ≤ E → f b * d b * (b - a) ≤ 4 ^ j * (E / 10 ^ 12) ^ 2 → Stops f d E (j + 11) a b (nextR f d a b b) := by
  intro j
  have hε : 0 < 1 / 10 ^ 12 * E := by positivity
  have flat : ∀ a b, f a ≤ 0 → 1 / 10 ^ 12 * E ≤ f b → a < b → b - a ≤ E → d b ≤ 1 / 10 ^ 9 →
      Stops f d E 11 a b (nextR f d a b b) := fun a b ha hb hab hw hd => by
    have : nextR f d a b b = (a + b) / 2 := by unfold nextR; rw [ite_eq_right]; exact fun hh => hh.1.not_ge hd
    rw [this]
    exact h.flat hE 10 a b _ ha (by linarith) hd (by linarith) (by linarith) (by norm_num; linarith) (by norm_num; linarith)
  induction j with
  | zero =>
    intro a b ha hb hab hw hΦ
    rcases le_or_gt (d b) (1 / 10 ^ 9) with hd | hd
    · exact flat a b ha hb hab hw hd
    obtain ⟨x1, x2, x3, x4⟩ := h.step ha (by linarith) hab hd
    generalize nextR f d a b b = x at *
    refine Stops.right x3 fun hs _ => absurd ?_ hs
    rw [abs_of_nonneg x3]
    have e1 := h.sup x a
    by_contra hc; push Not at hc
    have e2 : f x * f x ≤ f x * (d x * (x - a)) := mul_le_mul_of_nonneg_left (by linarith) x3
    have e3 : (E / 10 ^ 12) * (E / 10 ^ 12) ≤ f x * f x := mul_le_mul (by linarith) (by linarith) (by positivity) x3
    have e4 : 0 < (E / 10 ^ 12) ^ 2 := by positivity
    rw [pow_zero, one_mul] at hΦ
    nlinarith
  | succ j ih =>
    intro a b ha hb hab hw hΦ
    rcases le_or_gt (d b) (1 / 10 ^ 9) with hd | hd
    · exact (flat a b ha hb hab hw hd).mono (by omega)
    obtain ⟨x1, x2, x3, x4⟩ := h.step ha (by linarith) hab hd
    generalize nextR f d a b b = x at *
    rw [show j + 1 + 11 = j + 11 + 1 by ring]
    refine Stops.right x3 fun hs _ => ih a x ha ?_ x1 (by linarith) ?_
    · rw [abs_of_nonneg x3] at hs; exact not_lt.mp hs
    · rw [pow_succ] at hΦ; linarith

/-- With the two ends within `2^k 5·10⁻¹⁴ E` of the point the loop stops within `k + 13` steps. -/
lemma Convex2.any (h : Convex2 f d) (hE : 0 < E) : ∀ (k : ℕ) (a b t : ℝ), f a ≤ 0 → 0 ≤ f b → a ≤ t → t ≤ b → b - a ≤ E →
    t - a ≤ 2 ^ k * (E / (2 * 10 ^ 13)) → b - t ≤ 2 ^ k * (E / (2 * 10 ^ 13)) → Stops f d E (k + 13) a b t := by
  -- a point right of the root
  have R : ∀ (k : ℕ) (a b t : ℝ), f a ≤ 0 → a ≤ t → t ≤ b → b - a ≤ E → 0 ≤ f t →
      t - a ≤ 2 ^ k * (E / (2 * 10 ^ 13)) → Stops f d E (k + 12) a b t := fun k a b t ha h1 h2 hw ht hW =>
    Stops.right ht fun hs _ => by
      rw [abs_of_nonneg ht] at hs
      have hε : 0 < 1 / 10 ^ 12 * E := by positivity
      have hat : a < t := by
        rcases h1.eq_or_lt with rfl | h1
        · linarith
        · exact h1
      refine h.right hE k a t ha (not_lt.mp hs) hat (by linarith) ?_
      have e1 := h.sup t a
      have w0 : 0 ≤ t - a := by linarith
      have e2 : d t * (t - a) ≤ 2 * (t - a) := mul_le_mul_of_nonneg_right (h.le t) w0
      have e3 : f t * (d t * (t - a)) ≤ 2 * (t - a) * (2 * (t - a)) :=
        mul_le_mul (by linarith) e2 (mul_nonneg (h.nonneg t) w0) (by linarith)
      have e4 : (t - a) * (t - a) ≤ 2 ^ k * (E / (2 * 10 ^ 13)) * (2 ^ k * (E / (2 * 10 ^ 13))) := mul_self_le_mul_self w0 hW
      have e5 : (4 : ℝ) ^ k = 2 ^ k * 2 ^ k := by rw [← mul_pow]; norm_num
      have e6 : 0 ≤ (4 : ℝ) ^ k * E ^ 2 := by positivity
      rw [mul_assoc]
      refine e3.trans ?_
      have e7 : 2 ^ k * (E / (2 * 10 ^ 13)) * (2 ^ k * (E / (2 * 10 ^ 13))) = 4 ^ k * E ^ 2 / (4 * 10 ^ 26) := by
        rw [e5]; field_simp; ring
      have e8 : (4 : ℝ) ^ k * (E / 10 ^ 12) ^ 2 = 4 ^ k * E ^ 2 / 10 ^ 24 := by rw [div_pow]; ring
      rw [e8]; rw [e7] at e4
      norm_num at e4 ⊢; linarith
  intro k
  induction k with
  | zero =>
    intro a b t ha hb h1 h2 hw h3 h4
    rcases lt_or_ge (f t) 0 with ht | ht
    · refine Stops.left ht fun _ hs => absurd ?_ hs
      norm_num at h4 ⊢; linarith
    · exact (R 0 a b t ha h1 h2 hw ht h3).succ
  | succ k ih =>
    intro a b t ha hb h1 h2 hw h3 h4
    rcases lt_or_ge (f t) 0 with ht | ht
    · rw [show k + 1 + 13 = k + 13 + 1 by ring]
      refine Stops.left ht fun _ _ => ?_
      by_cases hc : 1 / 10 ^ 9 < d t ∧ t < t - f t / d t ∧ t - f t / d t < b
      · have e : nextR f d t b t = t - f t / d t := by unfold nextR; rw [ite_eq_left hc]
        rw [e]
        have hq : 0 < d t := lt_trans (by positivity) hc.1
        have hs := h.sup t (t - f t / d t)
        have : d t * (t - f t / d t - t) = -f t := by field_simp; ring
        exact R (k + 1) t b _ ht.le hc.2.1.le hc.2.2.le (by linarith) (by linarith) (by linarith [hc.2.2])
      · have e : nextR f d t b t = (t + b) / 2 := by unfold nextR; rw [ite_eq_right hc]
        rw [e]; rw [pow_succ] at h4
        exact ih t b _ ht.le hb (by linarith) (by linarith) (by linarith) (by linarith) (by linarith)
    · exact (R (k + 1) a b t ha h1 h2 hw ht h3).succ

/-! ### The rapidity after a burn is convex -/

/-- For `|s| ≤ 1`, a line of slope `s` through `(0, φ)` stays below the rapidity it touches. -/
lemma support {φ s : ℝ} (hφ : 0 ≤ φ) (h1 : -1 ≤ s) (h2 : s ≤ 1) (h : ℝ) :
    cosh (φ + s * h) ≤ cosh φ * cosh h + s * sinh φ * sinh h := by
  -- `cosh h − cosh sh ≥ |s sinh h − sinh sh|`, by convexity of `exp` between `−h` and `h`
  have key : ∀ s : ℝ, -1 ≤ s → s ≤ 1 → exp (s * h) ≤ cosh h + s * sinh h := fun s h1 h2 => by
    have := convexOn_exp.2 (Set.mem_univ h) (Set.mem_univ (-h)) (by linarith : 0 ≤ (1 + s) / 2) (by linarith : 0 ≤ (1 - s) / 2) (by ring)
    simp only [smul_eq_mul] at this
    rw [show (1 + s) / 2 * h + (1 - s) / 2 * -h = s * h by ring] at this
    rw [cosh_eq, sinh_eq]; linarith
  have k1 := key s h1 h2
  have k2 := key (-s) (by linarith) (by linarith)
  rw [cosh_add]
  have e1 : cosh (s * h) = (exp (s * h) + exp (-s * h)) / 2 := by rw [cosh_eq]; ring_nf
  have e2 : sinh (s * h) = (exp (s * h) - exp (-s * h)) / 2 := by rw [sinh_eq]; ring_nf
  have c1 := cosh_pos φ; have c2 := sinh_nonneg_iff.2 hφ
  have c3 : sinh φ ≤ cosh φ := (sinh_lt_cosh φ).le
  rw [e1, e2]
  nlinarith [mul_nonneg (by linarith : 0 ≤ cosh φ + sinh φ) (sub_nonneg.2 k1), mul_nonneg (sub_nonneg.2 c3) (sub_nonneg.2 k2)]

lemma abs_sinh_lt (x : ℝ) : |sinh x| < cosh x :=
  abs_lt.2 ⟨by have := cosh_add_sinh x; have := exp_pos x; linarith, sinh_lt_cosh x⟩

section Reach
variable (φ a B χ : ℝ)

/-- The proper velocity along the first line of flight, after a burn `s = a t₁` -/
noncomputable def uA (s : ℝ) : ℝ := cosh φ * sinh s * cos χ + sinh φ * cosh s
/-- and across it -/
noncomputable def uS (s : ℝ) : ℝ := sinh s * sin χ
/-- its size -/
noncomputable def uM (s : ℝ) : ℝ := √(uA φ χ s ^ 2 + uS χ s ^ 2)
/-- `reach`'s function -/
noncomputable def reachF (t : ℝ) : ℝ := t + arsinh (uM φ χ (a * t)) / a - B
/-- its slope, as the code has it -/
noncomputable def reachD (t : ℝ) : ℝ :=
  1 + (if 0 < uM φ χ (a * t) then
    a * (uA φ χ (a * t) * (cosh φ * cosh (a * t) * cos χ + sinh φ * sinh (a * t)) + uS χ (a * t) * (cosh (a * t) * sin χ)) /
      uM φ χ (a * t) else 0) / √(1 + uM φ χ (a * t) ^ 2) / a

theorem reach_convex (ha : 0 < a) : Convex2 (reachF φ a B χ) (reachD φ a χ) := by
  -- the slope of the rapidity is `A/|u|`
  set C : ℝ → ℝ := fun s => cosh φ * cosh s + sinh φ * sinh s * cos χ with hC
  set A : ℝ → ℝ := fun s => cosh φ * sinh s + sinh φ * cosh s * cos χ with hA
  have hCp : ∀ s, 0 < C s := fun s => by
    have h1 : |sinh φ * sinh s * cos χ| < cosh φ * cosh s := by
      rw [abs_mul, abs_mul]
      have a1 := abs_cos_le_one χ
      have a2 : |sinh φ| < cosh φ := abs_sinh_lt φ
      have a3 : |sinh s| < cosh s := abs_sinh_lt s
      have a4 : |sinh φ| * |sinh s| < cosh φ * cosh s := mul_lt_mul'' a2 a3 (abs_nonneg _) (abs_nonneg _)
      exact (mul_le_of_le_one_right (by positivity) a1).trans_lt a4
    simp only [hC]; linarith [(abs_lt.1 h1).1]
  have hid : ∀ s, C s ^ 2 = 1 + uM φ χ s ^ 2 ∧ A s ^ 2 ≤ uM φ χ s ^ 2 := fun s => by
    obtain ⟨h1, -, h3⟩ := Views.reach_rate φ s χ
    have : uM φ χ s ^ 2 = uA φ χ s ^ 2 + uS χ s ^ 2 := sq_sqrt (by positivity)
    rw [this]; exact ⟨h1, h3⟩
  have hM : ∀ s, 0 ≤ uM φ χ s := fun s => sqrt_nonneg _
  have hc : ∀ s, cosh (arsinh (uM φ χ s)) = C s := fun s => by
    rw [cosh_arsinh, ← (hid s).1, sqrt_sq (hCp s).le]
  -- the slope
  obtain ⟨σ, hσ⟩ : ∃ σ : ℝ → ℝ, ∀ t, σ t = if 0 < uM φ χ (a * t) then A (a * t) / uM φ χ (a * t) else 0 := ⟨_, fun _ => rfl⟩
  have hD : ∀ t, reachD φ a χ t = 1 + σ t := fun t => by
    rw [hσ]; unfold reachD
    obtain ⟨-, h2, -⟩ := Views.reach_rate φ (a * t) χ
    split_ifs with h
    · have e : √(1 + uM φ χ (a * t) ^ 2) = C (a * t) := by rw [← (hid _).1, sqrt_sq (hCp _).le]
      have h2' : uA φ χ (a * t) * (cosh φ * cosh (a * t) * cos χ + sinh φ * sinh (a * t)) + uS χ (a * t) * (cosh (a * t) * sin χ) =
        C (a * t) * A (a * t) := h2
      rw [e, h2']
      have := (hCp (a * t)).ne'
      field_simp
    · simp
  have hs : ∀ t, -1 ≤ σ t ∧ σ t ≤ 1 := fun t => by
    rw [hσ]; split_ifs with h
    · have := abs_le_of_sq_le_sq (hid (a * t)).2 h.le
      rw [abs_le] at this
      exact ⟨by rw [le_div_iff₀ h]; linarith, by rw [div_le_iff₀ h]; linarith⟩
    · norm_num
  refine ⟨fun x y => ?_, fun x => by rw [hD]; linarith [(hs x).1], fun x => by rw [hD]; linarith [(hs x).2]⟩
  -- the support inequality
  have main : arsinh (uM φ χ (a * x)) + σ x * (a * y - a * x) ≤ arsinh (uM φ χ (a * y)) := by
    set p := arsinh (uM φ χ (a * x)) with hp
    have p0 : 0 ≤ p := arsinh_nonneg_iff.2 (hM _)
    have q0 : 0 ≤ arsinh (uM φ χ (a * y)) := arsinh_nonneg_iff.2 (hM _)
    rcases le_or_gt (p + σ x * (a * y - a * x)) 0 with hn | hn
    · exact hn.trans q0
    rw [← abs_of_pos hn, ← abs_of_nonneg q0, ← cosh_le_cosh, hc]
    refine (support p0 (hs x).1 (hs x).2 _).trans (le_of_eq ?_)
    have e1 : σ x * sinh p = A (a * x) := by
      rw [hp, sinh_arsinh, hσ]; split_ifs with h
      · field_simp
      · have h0 : uM φ χ (a * x) = 0 := le_antisymm (not_lt.mp h) (hM _)
        have := (hid (a * x)).2
        rw [h0] at this; norm_num at this ⊢
        exact this.symm
    rw [e1, hp, hc]
    simp only [hC, hA]
    have e2 : a * y = a * x + (a * y - a * x) := by ring
    conv_rhs => rw [e2, cosh_add, sinh_add]
    ring
  rw [hD]; unfold reachF
  have : arsinh (uM φ χ (a * x)) / a + σ x * (y - x) ≤ arsinh (uM φ χ (a * y)) / a := by
    rw [div_add' _ _ _ ha.ne', div_le_div_iff_of_pos_right ha]
    calc _ = arsinh (uM φ χ (a * x)) + σ x * (a * y - a * x) := by ring
      _ ≤ _ := main
  linarith

/-- **`reach` always finishes**: for a thrust `a > 0` and a budget `B` that covers stopping at once (`f 0 ≤ 0`), its loop
meets its own test within 58 of its 80 steps, from any start in `[0, B]`. -/
theorem reach_finishes (ha : 0 < a) (hB : 0 ≤ B) (h0 : reachF φ a B χ 0 ≤ 0) {t : ℝ} (h1 : 0 ≤ t) (h2 : t ≤ B) :
    Stops (reachF φ a B χ) (reachD φ a χ) (1 + B) 80 0 B t := by
  have hE : 0 < 1 + B := by linarith
  have hb : 0 ≤ reachF φ a B χ B := by
    unfold reachF
    have : 0 ≤ arsinh (uM φ χ (a * B)) / a := div_nonneg (arsinh_nonneg_iff.2 (sqrt_nonneg _)) ha.le
    linarith
  refine ((reach_convex φ a B χ ha).any hE 45 0 B t h0 hb h1 h2 (by linarith) ?_ ?_).mono (by norm_num) <;>
  · norm_num; linarith

end Reach

end SRKitChecks.Searches
