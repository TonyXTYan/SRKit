/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.Normed.Group.Basic
import Mathlib.Analysis.Real.Sqrt
import Mathlib.Data.Nat.Size
import Mathlib.Order.Bounds.Basic
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Positivity
import Mathlib.Tactic.Ring

/-!
# SRKit's exact clock: has the light arrived?

`srkit-core/src/causal.rs` decides "has a signal from here reached there by tick `n`?" in whole
numbers. In `n` ticks light covers `c g n / f` grid steps (`g` grid steps to the metre, `f` ticks to
the second), so with `s = c g` ("speed") and `f` ("rate")

  arrived `⟺ f |Δx| ≤ s n ⟺ f² |Δx|² ≤ (s n)²`,

both sides whole. Nothing is rounded, so here a proof about `ℕ` is a proof about what the integer
code computes, once the transcription below is accepted: the definitions copy the Rust step by step
by hand, and Lean checks nothing about the Rust source itself.

* `compareClock_eq`, `arrived_iff_light` : the early exit through `|Δx|₁` never changes the decision.
* `compareWide_eq`, `compareNarrow_eq` : the 512-bit and the 128-bit paths both return that decision,
  including the overflow exits; `words_*` : the two-word squares and the three-term sum with carries.
* `isqrtCeil_isLeast`, `lightTicks_isLeast` : the integer square root rounds up correctly, so
  `light_ticks` is the first tick at which light has arrived at a fixed point.
* `lightTravelMillis_isLeast` : the same for `Duration::light_travel_time_metres`.
* `settle_sound`, `settle_eq_first` : what `settle_arrival` returns for a moving receiver.
* `arrived_mono_of_speed` : a receiver whose *grid* position moves at most one light-step per tick
  stays arrived, so the returned tick is the first; in terms of the true speed this needs
  `v + 2ρ ≤ s/f` with `ρ` the rounding error of a position.
* `settle_depends_on_estimate` : without that margin it fails. At `0.9995 c` on a nanosecond clock
  with a millimetre grid the check goes true, false, true, and two estimates settle on two ticks.
-/

namespace SRKitChecks.ExactClock

/-! ### The decision -/

/-- `GridVec::norm_squared`. -/
def normSq (x y z : ℤ) : ℕ := x.natAbs * x.natAbs + y.natAbs * y.natAbs + z.natAbs * z.natAbs

/-- `GridVec::l1`. -/
def l1 (x y z : ℤ) : ℕ := x.natAbs + y.natAbs + z.natAbs

lemma normSq_le_l1_sq (x y z : ℤ) : normSq x y z ≤ l1 x y z * l1 x y z := by
  unfold normSq l1
  nlinarith [Nat.zero_le (x.natAbs * y.natAbs), Nat.zero_le (x.natAbs * z.natAbs),
    Nat.zero_le (y.natAbs * z.natAbs)]

/-- The decision both code paths make, over unbounded naturals: `speed = c g`, `rate = f`. -/
def compareClock (speed rate dt : ℕ) (x y z : ℤ) : Ordering :=
  if dt * speed ≤ l1 x y z * rate then
    compare (dt * speed * (dt * speed)) (normSq x y z * rate * rate)
  else .gt

/-- The early exit is sound: a wait longer than light needs for the L1 distance is long enough. -/
theorem compareClock_eq (speed rate dt : ℕ) (x y z : ℤ) :
    compareClock speed rate dt x y z =
      compare (dt * speed * (dt * speed)) (normSq x y z * rate * rate) := by
  unfold compareClock
  split_ifs with h
  · rfl
  · symm
    rw [Nat.compare_eq_gt]
    push Not at h
    calc normSq x y z * rate * rate ≤ l1 x y z * l1 x y z * rate * rate := by
          gcongr; exact normSq_le_l1_sq x y z
      _ = l1 x y z * rate * (l1 x y z * rate) := by ring
      _ < dt * speed * (dt * speed) := Nat.mul_self_lt_mul_self h

/-- `arrived_at`, `dt` ticks after emission. -/
def arrived (speed rate dt : ℕ) (x y z : ℤ) : Bool := compareClock speed rate dt x y z != .lt

theorem arrived_iff (speed rate dt : ℕ) (x y z : ℤ) :
    arrived speed rate dt x y z = true ↔
      normSq x y z * rate * rate ≤ dt * speed * (dt * speed) := by
  rw [arrived, compareClock_eq, bne_iff_ne, ne_eq, Nat.compare_eq_lt, not_lt]

/-- The physical statement: light at speed `speed / rate` grid steps per tick has covered the
Euclidean distance. -/
theorem arrived_iff_light {rate : ℕ} (hrate : 0 < rate) (speed dt : ℕ) (x y z : ℤ) :
    arrived speed rate dt x y z = true ↔
      √((x : ℝ) ^ 2 + (y : ℝ) ^ 2 + (z : ℝ) ^ 2) ≤ (speed : ℝ) / rate * dt := by
  have hr : (0 : ℝ) < rate := by exact_mod_cast hrate
  have hn : ((normSq x y z : ℕ) : ℝ) = (x : ℝ) ^ 2 + (y : ℝ) ^ 2 + (z : ℝ) ^ 2 := by
    have h : ∀ a : ℤ, ((a.natAbs : ℕ) : ℝ) * ((a.natAbs : ℕ) : ℝ) = (a : ℝ) ^ 2 := fun a => by
      have := Int.natAbs_mul_self' a
      have h2 : ((a.natAbs : ℤ) : ℝ) * ((a.natAbs : ℤ) : ℝ) = (a : ℝ) * a := by exact_mod_cast this
      rw [Int.cast_natCast] at h2
      rw [h2, sq]
    unfold normSq
    push_cast
    rw [h, h, h]
  rw [arrived_iff, ← hn, Real.sqrt_le_left (by positivity), div_mul_eq_mul_div, div_pow,
    le_div_iff₀ (by positivity)]
  constructor
  · intro h
    have : ((normSq x y z * rate * rate : ℕ) : ℝ) ≤ (dt * speed * (dt * speed) : ℕ) := by
      exact_mod_cast h
    push_cast at this
    nlinarith
  · intro h
    have : ((normSq x y z * rate * rate : ℕ) : ℝ) ≤ (dt * speed * (dt * speed) : ℕ) := by
      push_cast
      nlinarith
    exact_mod_cast this

/-! ### The two code paths, with their overflow exits -/

/-- `checked_*` in `b` bits. -/
def checked (b n : ℕ) : Option ℕ := if n < 2 ^ b then some n else none

/-- `compare_wide`: `dt` is copied into 512 bits, multiplied with an overflow check, and a failure of
either means "long enough". -/
def compareWide (speed rate dt : ℕ) (x y z : ℤ) : Ordering :=
  match (checked 512 dt).bind fun w => checked 512 (w * speed) with
  | some lhs => if lhs ≤ l1 x y z * rate then compare (lhs * lhs) (normSq x y z * rate * rate) else .gt
  | none => .gt

/-- Whenever the L1 bound itself fits in 512 bits, the overflow exits agree with the decision. -/
theorem compareWide_eq {speed rate : ℕ} (hs : 0 < speed) (dt : ℕ) (x y z : ℤ)
    (hb : l1 x y z * rate < 2 ^ 512) :
    compareWide speed rate dt x y z = compareClock speed rate dt x y z := by
  have hds : dt ≤ dt * speed := Nat.le_mul_of_pos_right dt hs
  unfold compareWide compareClock checked
  by_cases h1 : dt < 2 ^ 512
  · by_cases h2 : dt * speed < 2 ^ 512
    · simp only [h1, h2, ite_true, Option.bind_some]
    · simp only [h1, h2, ite_true, ite_false, Option.bind_some]
      rw [ite_eq_right]; omega
  · simp only [h1, ite_false, Option.bind_none]
    rw [ite_eq_right]; omega

set_option exponentiation.threshold 600 in
/-- The bounds the code relies on. With `|x|, |y|, |z| ≤ 2¹²⁷`, a tick no finer than a picosecond
(`f ≤ 10¹²`) and a grid no finer than a micrometre (`s ≤ 299792458 · 10⁶`), the bound and both squares
fit in 512 bits: nothing wraps. -/
theorem wide_no_overflow {speed rate dt : ℕ} {x y z : ℤ} (hx : x.natAbs ≤ 2 ^ 127)
    (hy : y.natAbs ≤ 2 ^ 127) (hz : z.natAbs ≤ 2 ^ 127) (hf : rate ≤ 10 ^ 12)
    (h : dt * speed ≤ l1 x y z * rate) :
    l1 x y z * rate < 2 ^ 512 ∧ normSq x y z * rate * rate < 2 ^ 512 ∧
      dt * speed * (dt * speed) < 2 ^ 512 := by
  have hl : l1 x y z ≤ 3 * 2 ^ 127 := by unfold l1; omega
  have hlr : l1 x y z * rate ≤ 3 * 2 ^ 127 * 10 ^ 12 := Nat.mul_le_mul hl hf
  have hsq : l1 x y z * rate * (l1 x y z * rate) ≤
      3 * 2 ^ 127 * 10 ^ 12 * (3 * 2 ^ 127 * 10 ^ 12) := Nat.mul_le_mul hlr hlr
  have hnum : 3 * 2 ^ 127 * 10 ^ 12 * (3 * 2 ^ 127 * 10 ^ 12) < 2 ^ 512 := by norm_num
  refine ⟨lt_of_le_of_lt hlr (by norm_num), ?_, ?_⟩
  · refine lt_of_le_of_lt ?_ (lt_of_le_of_lt hsq hnum)
    calc normSq x y z * rate * rate ≤ l1 x y z * l1 x y z * rate * rate := by
          gcongr; exact normSq_le_l1_sq x y z
      _ = _ := by ring
  · exact lt_of_le_of_lt (Nat.mul_le_mul h h) (lt_of_le_of_lt hsq hnum)

/-! ### 128-bit words -/

/-- `square_u128`: `a²` as (high, low) 128-bit words, from 64-bit halves. -/
def squareWords (a : ℕ) : ℕ × ℕ :=
  let a1 := a / 2 ^ 64
  let a0 := a % 2 ^ 64
  let p00 := a0 * a0
  let p01 := a0 * a1
  let p11 := a1 * a1
  let mid := p00 / 2 ^ 64 + 2 * (p01 % 2 ^ 64)
  let lo := p00 % 2 ^ 64 + mid * 2 ^ 64 % 2 ^ 128
  let hi := p11 + 2 * (p01 / 2 ^ 64) + mid / 2 ^ 64
  (hi, lo)

/-- The two words are the square, and each fits. (`|` in the code is `+` here: the low half ends
where the shifted half begins.) -/
theorem squareWords_spec {a : ℕ} (ha : a < 2 ^ 128) :
    (squareWords a).1 * 2 ^ 128 + (squareWords a).2 = a * a ∧
      (squareWords a).1 < 2 ^ 128 ∧ (squareWords a).2 < 2 ^ 128 := by
  have key : (squareWords a).1 * 2 ^ 128 + (squareWords a).2 = a * a := by
    simp only [squareWords]
    set a1 := a / 2 ^ 64 with h1
    set a0 := a % 2 ^ 64 with h0
    have hsplit : a = a1 * 2 ^ 64 + a0 := by rw [h1, h0]; omega
    set p00 := a0 * a0
    set p01 := a0 * a1
    have e : a * a = a1 * a1 * 2 ^ 128 + 2 * p01 * 2 ^ 64 + p00 := by rw [hsplit]; ring
    rw [e]
    generalize a1 * a1 = p11
    omega
  have hlo : (squareWords a).2 < 2 ^ 128 := by simp only [squareWords]; omega
  refine ⟨key, ?_, hlo⟩
  have : a * a < 2 ^ 128 * 2 ^ 128 := Nat.mul_lt_mul'' ha ha
  by_contra hc
  push Not at hc
  have := Nat.mul_le_mul_right (2 ^ 128) hc
  omega

/-- No intermediate of `square_u128` wraps in 128 bits. -/
theorem squareWords_no_overflow {a : ℕ} (ha : a < 2 ^ 128) :
    let a1 := a / 2 ^ 64
    let a0 := a % 2 ^ 64
    a0 * a0 < 2 ^ 128 ∧ a0 * a1 < 2 ^ 128 ∧ a1 * a1 < 2 ^ 128 ∧
      a0 * a0 / 2 ^ 64 + 2 * (a0 * a1 % 2 ^ 64) < 2 ^ 128 := by
  intro a1 a0
  have h1 : a1 < 2 ^ 64 := by omega
  have h0 : a0 < 2 ^ 64 := by omega
  have := Nat.mul_lt_mul'' h0 h0
  have := Nat.mul_lt_mul'' h0 h1
  have := Nat.mul_lt_mul'' h1 h1
  omega

/-- `U258`: (top, high, low). -/
structure Words where
  top : ℕ
  hi : ℕ
  lo : ℕ

/-- The number the three words stand for. -/
def Words.val (w : Words) : ℕ := (w.top * 2 ^ 128 + w.hi) * 2 ^ 128 + w.lo

/-- `U258::add`, with its three carries. -/
def Words.add (w : Words) (p : ℕ × ℕ) : Words :=
  let lo := (w.lo + p.2) % 2 ^ 128
  let c0 := (w.lo + p.2) / 2 ^ 128
  let hi := (w.hi + p.1) % 2 ^ 128
  let c1 := (w.hi + p.1) / 2 ^ 128
  let hi' := (hi + c0) % 2 ^ 128
  let c2 := (hi + c0) / 2 ^ 128
  ⟨w.top + c1 + c2, hi', lo⟩

lemma words_add_val (w : Words) (p : ℕ × ℕ) :
    (w.add p).val = w.val + (p.1 * 2 ^ 128 + p.2) := by
  simp only [Words.add, Words.val]; omega

lemma words_add_lt (w : Words) (p : ℕ × ℕ) : (w.add p).hi < 2 ^ 128 ∧ (w.add p).lo < 2 ^ 128 := by
  simp only [Words.add]; omega

/-- The derived order on `U258`: top word first, then high, then low. -/
def Words.cmp (v w : Words) : Ordering :=
  (compare v.top w.top).then ((compare v.hi w.hi).then (compare v.lo w.lo))

/-- Comparing words in order compares the numbers. -/
theorem words_cmp {v w : Words} (hv : v.hi < 2 ^ 128 ∧ v.lo < 2 ^ 128)
    (hw : w.hi < 2 ^ 128 ∧ w.lo < 2 ^ 128) : v.cmp w = compare v.val w.val := by
  obtain ⟨hv1, hv2⟩ := hv
  obtain ⟨hw1, hw2⟩ := hw
  unfold Words.cmp Words.val
  rcases lt_trichotomy v.top w.top with h | h | h
  · rw [Nat.compare_eq_lt.mpr h]; symm; simp only [Ordering.then]; rw [Nat.compare_eq_lt]; omega
  · rw [Nat.compare_eq_eq.mpr h]
    simp only [Ordering.then]
    rcases lt_trichotomy v.hi w.hi with h' | h' | h'
    · rw [Nat.compare_eq_lt.mpr h']; symm; simp only; rw [Nat.compare_eq_lt]; omega
    · rw [Nat.compare_eq_eq.mpr h']
      simp only
      rcases lt_trichotomy v.lo w.lo with h'' | h'' | h''
      · rw [Nat.compare_eq_lt.mpr h'']; symm; rw [Nat.compare_eq_lt]; omega
      · rw [Nat.compare_eq_eq.mpr h'']; symm; rw [Nat.compare_eq_eq]; omega
      · rw [Nat.compare_eq_gt.mpr h'']; symm; rw [Nat.compare_eq_gt]; omega
    · rw [Nat.compare_eq_gt.mpr h']; symm; simp only; rw [Nat.compare_eq_gt]; omega
  · rw [Nat.compare_eq_gt.mpr h]; symm; simp only [Ordering.then]; rw [Nat.compare_eq_gt]; omega

/-- `narrow_bound`: `f |Δx|₁`, every step checked in 128 bits. -/
def narrowBound (rate : ℕ) (x y z : ℤ) : Option ℕ :=
  ((checked 128 (x.natAbs + y.natAbs)).bind fun a => checked 128 (a + z.natAbs)).bind
    fun b => checked 128 (b * rate)

lemma narrowBound_eq {rate : ℕ} (hr : 0 < rate) (x y z : ℤ) :
    narrowBound rate x y z = checked 128 (l1 x y z * rate) := by
  have h3 : l1 x y z ≤ l1 x y z * rate := Nat.le_mul_of_pos_right _ hr
  unfold narrowBound checked
  by_cases h1 : x.natAbs + y.natAbs < 2 ^ 128
  · simp only [h1, ite_true, Option.bind_some]
    by_cases h2 : x.natAbs + y.natAbs + z.natAbs < 2 ^ 128
    · simp only [h2, ite_true, Option.bind_some]; rfl
    · simp only [h2, ite_false, Option.bind_none]
      rw [ite_eq_right]; unfold l1 at h3 ⊢; omega
  · simp only [h1, ite_false, Option.bind_none]
    rw [ite_eq_right]; unfold l1 at h3 ⊢; omega

/-- `compare_narrow`. `dt` arrives as limbs; any limb beyond the first two makes it `≥ 2¹²⁸`. -/
def compareNarrow (speed rate dt : ℕ) (x y z : ℤ) : Option Ordering :=
  (narrowBound rate x y z).bind fun bound =>
    if dt < 2 ^ 128 then
      match checked 128 (dt * speed) with
      | some lhs =>
        if lhs ≤ bound then
          some (((⟨0, 0, 0⟩ : Words).add (squareWords lhs)).cmp
            ((((⟨0, 0, 0⟩ : Words).add (squareWords (x.natAbs * rate))).add
              (squareWords (y.natAbs * rate))).add (squareWords (z.natAbs * rate))))
        else some .gt
      | none => some .gt
    else some .gt

/-- Wherever the 128-bit path answers, it gives the same decision; it declines exactly when the L1
bound does not fit in 128 bits. -/
theorem compareNarrow_eq {speed rate : ℕ} (hs : 0 < speed) (hr : 0 < rate) (dt : ℕ) (x y z : ℤ) :
    compareNarrow speed rate dt x y z =
      if l1 x y z * rate < 2 ^ 128 then some (compareClock speed rate dt x y z) else none := by
  have hds : dt ≤ dt * speed := Nat.le_mul_of_pos_right dt hs
  unfold compareNarrow
  rw [narrowBound_eq hr]
  unfold checked
  by_cases hb : l1 x y z * rate < 2 ^ 128
  swap
  · simp only [hb, ite_false, Option.bind_none]
  simp only [hb, ite_true, Option.bind_some]
  by_cases h1 : dt < 2 ^ 128
  swap
  · simp only [h1, ite_false, compareClock]; rw [ite_eq_right]; omega
  by_cases h2 : dt * speed < 2 ^ 128
  swap
  · simp only [h1, h2, ite_true, ite_false, compareClock]; rw [ite_eq_right]; omega
  simp only [h1, h2, ite_true, compareClock]
  by_cases h3 : dt * speed ≤ l1 x y z * rate
  swap
  · simp only [h3, ite_false]
  simp only [h3, ite_true, Option.some.injEq]
  have comp : ∀ a : ℕ, a ≤ l1 x y z → a * rate < 2 ^ 128 := fun a ha =>
    lt_of_le_of_lt (Nat.mul_le_mul_right rate ha) hb
  have hx := squareWords_spec (comp x.natAbs (by unfold l1; omega))
  have hy := squareWords_spec (comp y.natAbs (by unfold l1; omega))
  have hz := squareWords_spec (comp z.natAbs (by unfold l1; omega))
  have hl := squareWords_spec h2
  rw [words_cmp (words_add_lt _ _) (words_add_lt _ _), words_add_val, words_add_val, words_add_val,
    words_add_val, hx.1, hy.1, hz.1, hl.1]
  congr 1
  · simp [Words.val]
  · simp only [Words.val, normSq]; ring

/-! ### The integer square root and the first tick -/

/-- The loop of `isqrt_ceil`: `y = (x + v/x)/2`, stop when it no longer falls. -/
def newtonLoop (v x : ℕ) : ℕ :=
  if h : (x + v / x) / 2 < x then newtonLoop v ((x + v / x) / 2) else x
termination_by x

lemma newton_step_ge {v x : ℕ} (hx : 0 < x) :
    v < ((x + v / x) / 2 + 1) * ((x + v / x) / 2 + 1) := by
  -- with q = ⌊v/x⌋: v < x (q + 1), and 4 x (q + 1) ≤ (x + q + 1)²
  have h1 : v < x * (v / x + 1) := by
    have := Nat.lt_mul_div_succ v hx
    simpa using this
  set q := v / x
  set m := (x + q) / 2
  have h2 : x + q + 1 ≤ 2 * (m + 1) := by omega
  have h3 : (x + q + 1) * (x + q + 1) ≤ 2 * (m + 1) * (2 * (m + 1)) := Nat.mul_le_mul h2 h2
  have h4 : 4 * (x * (q + 1)) ≤ (x + q + 1) * (x + q + 1) := by
    zify; nlinarith [sq_nonneg ((x : ℤ) - (q + 1))]
  nlinarith

lemma newtonLoop_spec (v x : ℕ) (hx : 0 < x) (hv : v < (x + 1) * (x + 1)) :
    newtonLoop v x * newtonLoop v x ≤ v ∧ v < (newtonLoop v x + 1) * (newtonLoop v x + 1) := by
  induction x using Nat.strong_induction_on with
  | _ x ih =>
    unfold newtonLoop
    split_ifs with h
    · by_cases hy : 0 < (x + v / x) / 2
      · exact ih _ h hy (newton_step_ge hx)
      · -- the step can only reach 0 from x = 1, v = 0
        have h0 : (x + v / x) / 2 = 0 := Nat.eq_zero_of_not_pos hy
        have := newton_step_ge (v := v) hx
        rw [h0] at this ⊢
        have hv0 : v = 0 := by omega
        subst hv0
        unfold newtonLoop
        simp
    · refine ⟨?_, hv⟩
      push Not at h
      have : x ≤ v / x := by omega
      calc x * x ≤ v / x * x := Nat.mul_le_mul_right x this
        _ ≤ v := Nat.div_mul_le_self v x

/-- `isqrt_ceil`, started from `2^⌈bits/2⌉`. -/
def isqrtCeil (v : ℕ) : ℕ :=
  if v = 0 then 0
  else
    let x := newtonLoop v (2 ^ ((v.size + 1) / 2))
    if x * x = v then x else x + 1

/-- `isqrt_ceil v` is the smallest integer whose square is at least `v`. -/
theorem isqrtCeil_isLeast (v : ℕ) : IsLeast {s | v ≤ s * s} (isqrtCeil v) := by
  unfold isqrtCeil
  split_ifs with h0
  · subst h0; exact ⟨Nat.zero_le _, fun _ _ => Nat.zero_le _⟩
  have hstart : v < (2 ^ ((v.size + 1) / 2) + 1) * (2 ^ ((v.size + 1) / 2) + 1) := by
    have h1 : v < 2 ^ v.size := Nat.lt_size_self v
    have h2 : 2 ^ v.size ≤ 2 ^ ((v.size + 1) / 2) * 2 ^ ((v.size + 1) / 2) := by
      rw [← pow_add]; exact Nat.pow_le_pow_right (by norm_num) (by omega)
    exact lt_of_lt_of_le h1 (h2.trans (Nat.mul_le_mul (Nat.le_succ _) (Nat.le_succ _)))
  obtain ⟨lo, hi⟩ := newtonLoop_spec v _ (by positivity) hstart
  simp only
  split_ifs with h
  · refine ⟨h.ge, fun s hs => ?_⟩
    simp only [Set.mem_ofPred_eq] at hs
    rw [← h] at hs
    exact Nat.mul_self_le_mul_self_iff.mp hs
  · refine ⟨hi.le, fun s hs => ?_⟩
    simp only [Set.mem_ofPred_eq] at hs
    have : newtonLoop v (2 ^ ((v.size + 1) / 2)) * newtonLoop v (2 ^ ((v.size + 1) / 2)) < s * s :=
      lt_of_lt_of_le (lt_of_le_of_ne lo h) hs
    exact Nat.mul_self_lt_mul_self_iff.mp this

/-- `div_ceil`. -/
def divCeil (a b : ℕ) : ℕ := (a + b - 1) / b

lemma divCeil_le_iff {a b n : ℕ} (hb : 0 < b) : divCeil a b ≤ n ↔ a ≤ n * b := by
  unfold divCeil
  rw [← Nat.lt_succ_iff, Nat.div_lt_iff_lt_mul hb, Nat.succ_mul]
  omega

/-- `light_ticks_at`. -/
def lightTicks (speed rate : ℕ) (x y z : ℤ) : ℕ :=
  divCeil (isqrtCeil (normSq x y z * rate * rate)) speed

/-- `light_ticks` returns the first tick at which `arrived` holds for a fixed point, and `arrived`
holds from then on. -/
theorem lightTicks_le_iff {speed : ℕ} (hs : 0 < speed) (rate n : ℕ) (x y z : ℤ) :
    lightTicks speed rate x y z ≤ n ↔ arrived speed rate n x y z = true := by
  rw [arrived_iff, lightTicks, divCeil_le_iff hs]
  have h := isqrtCeil_isLeast (normSq x y z * rate * rate)
  exact ⟨fun hn => le_trans h.1 (Nat.mul_self_le_mul_self hn), fun hn => h.2 hn⟩

theorem lightTicks_isLeast {speed : ℕ} (hs : 0 < speed) (rate : ℕ) (x y z : ℤ) :
    IsLeast {n | arrived speed rate n x y z = true} (lightTicks speed rate x y z) :=
  ⟨(lightTicks_le_iff hs rate _ x y z).mp le_rfl, fun _ hn => (lightTicks_le_iff hs rate _ x y z).mpr hn⟩

/-- `Duration::light_travel_time_metres`: whole seconds first, so that `1000 d` is never formed. -/
def lightTravelMillis (d : ℕ) : ℕ :=
  d / 299792458 * 1000 + divCeil (d % 299792458 * 1000) 299792458

lemma whole_then_rest_le {c k d n : ℕ} (hc : 0 < c) (h : d * k ≤ n * c) :
    d / c * k + divCeil (d % c * k) c ≤ n := by
  have hd := Nat.div_add_mod d c
  set q := d / c
  set r := d % c
  have h1 : c * (q * k) + r * k ≤ c * n := by nlinarith
  have hq : q * k ≤ n := Nat.le_of_mul_le_mul_left (le_trans (Nat.le_add_right _ _) h1) hc
  have h2 : divCeil (r * k) c ≤ n - q * k := by
    rw [divCeil_le_iff hc, Nat.sub_mul, Nat.mul_comm n c, Nat.mul_comm (q * k) c]
    exact Nat.le_sub_of_add_le (by linarith)
  exact Nat.add_le_of_le_sub' hq h2

theorem lightTravelMillis_isLeast (d : ℕ) :
    IsLeast {n | d * 1000 ≤ n * 299792458} (lightTravelMillis d) := by
  constructor
  · simp only [Set.mem_ofPred_eq, lightTravelMillis, divCeil]; omega
  · intro n hn
    simp only [Set.mem_ofPred_eq] at hn
    exact whole_then_rest_le (by norm_num) hn

/-! ### A moving receiver: `settle_arrival` -/

/-- Stepping back from an arrived tick. -/
def settleBack (p : ℕ → Bool) (e : ℕ) : ℕ → ℕ → Option ℕ
  | 0, _ => none
  | g + 1, t => if t = e then some t else if p (t - 1) then settleBack p e g (t - 1) else some t

/-- Stepping forward to the first arrived tick. -/
def settleForward (p : ℕ → Bool) : ℕ → ℕ → Option ℕ
  | 0, _ => none
  | g + 1, t => if p (t + 1) then some (t + 1) else settleForward p g (t + 1)

/-- `settle_arrival_at`: `p t` is the exact check at tick `t`, `e` the emission tick; `none` stands for
`Error::PrecisionLoss`. (Errors from `displacement_at` and from the end of the clock are left out.) -/
def settle (p : ℕ → Bool) (e est guard : ℕ) : Option ℕ :=
  let t := if est < e then e else est
  if p t then settleBack p e guard t else settleForward p guard t

lemma settleBack_sound {p : ℕ → Bool} {e : ℕ} : ∀ {g t T : ℕ}, e ≤ t → p t = true →
    settleBack p e g t = some T → e ≤ T ∧ p T = true ∧ (T = e ∨ p (T - 1) = false)
  | 0, _, _, _, _, h => by simp [settleBack] at h
  | g + 1, t, T, het, hp, h => by
    unfold settleBack at h
    split_ifs at h with h1 h2
    · cases h; exact ⟨het, hp, Or.inl h1⟩
    · exact settleBack_sound (by omega) h2 h
    · cases h; exact ⟨het, hp, Or.inr (by simpa using h2)⟩

lemma settleForward_sound {p : ℕ → Bool} {e : ℕ} : ∀ {g t T : ℕ}, e ≤ t → p t = false →
    settleForward p g t = some T → e ≤ T ∧ p T = true ∧ (T = e ∨ p (T - 1) = false)
  | 0, _, _, _, _, h => by simp [settleForward] at h
  | g + 1, t, T, het, hp, h => by
    unfold settleForward at h
    split_ifs at h with h1
    · cases h; exact ⟨by omega, h1, Or.inr (by simpa using hp)⟩
    · exact settleForward_sound (by omega) (by simpa using h1) h

/-- Whatever the receiver does, the returned tick has arrived and the one before it has not (or it is
the emission itself). It is never early; it is *a* first tick, not yet *the* first. -/
theorem settle_sound {p : ℕ → Bool} {e est guard T : ℕ} (h : settle p e est guard = some T) :
    e ≤ T ∧ p T = true ∧ (T = e ∨ p (T - 1) = false) := by
  unfold settle at h
  have he : e ≤ if est < e then e else est := by split_ifs <;> omega
  simp only at h
  split_ifs at h with h0 h1 h1
  · exact settleBack_sound le_rfl h1 h
  · exact settleForward_sound le_rfl (by simpa using h1) h
  · exact settleBack_sound (by omega) h1 h
  · exact settleForward_sound (by omega) (by simpa using h1) h

/-- If the check, once true, stays true, the returned tick is the first arrived tick, whatever the
estimate was. -/
theorem settle_eq_first {p : ℕ → Bool} {e est guard T : ℕ}
    (mono : ∀ t, e ≤ t → p t = true → p (t + 1) = true) (h : settle p e est guard = some T) :
    IsLeast {t | e ≤ t ∧ p t = true} T := by
  obtain ⟨h1, h2, h3⟩ := settle_sound h
  refine ⟨⟨h1, h2⟩, fun t ⟨het, hpt⟩ => ?_⟩
  by_contra hlt
  push Not at hlt
  have up : ∀ k, p (t + k) = true := fun k => by
    induction k with
    | zero => exact hpt
    | succ k ih => exact mono (t + k) (by omega) ih
  rcases h3 with h3 | h3
  · omega
  · have := up (T - 1 - t)
    rw [show t + (T - 1 - t) = T - 1 by omega, h3] at this
    exact Bool.false_ne_true this

/-- And it is found: an estimate `k` ticks late needs `guard ≥ k + 1`, one `k` ticks early `guard ≥ k`,
as the documentation says. -/
theorem settle_complete {p : ℕ → Bool} {e est guard T : ℕ}
    (mono : ∀ t, e ≤ t → p t = true → p (t + 1) = true) (hT : IsLeast {t | e ≤ t ∧ p t = true} T)
    (late : est < T + guard) (early : T ≤ est + guard) : settle p e est guard = some T := by
  obtain ⟨⟨heT, hpT⟩, hmin⟩ := hT
  have below : ∀ t, e ≤ t → t < T → p t = false := fun t h1 h2 => by
    by_contra hc
    exact absurd (hmin ⟨h1, by simpa using hc⟩) (by omega)
  have above : ∀ k, p (T + k) = true := fun k => by
    induction k with
    | zero => exact hpT
    | succ k ih => exact mono (T + k) (by omega) ih
  have back : ∀ k g, k < g → settleBack p e g (T + k) = some T := fun k => by
    induction k with
    | zero =>
      intro g hg
      obtain ⟨g, rfl⟩ := Nat.exists_eq_add_of_lt hg
      simp only [Nat.zero_add, settleBack, Nat.add_zero]
      by_cases hTe : T = e
      · rw [ite_eq_left hTe]
      · rw [ite_eq_right hTe, below (T - 1) (by omega) (by omega)]; simp
    | succ k ih =>
      intro g hg
      obtain ⟨g, rfl⟩ : ∃ g', g = g' + 1 := ⟨g - 1, by omega⟩
      simp only [settleBack]
      rw [ite_eq_right (by omega), show T + (k + 1) - 1 = T + k by omega, ite_eq_left (above k)]
      exact ih g (by omega)
  have fwd : ∀ k g t, e ≤ t → t + (k + 1) = T → k < g → settleForward p g t = some T := fun k => by
    induction k with
    | zero =>
      intro g t _ ht hg
      obtain ⟨g, rfl⟩ : ∃ g', g = g' + 1 := ⟨g - 1, by omega⟩
      simp only [settleForward]
      rw [show t + 1 = T by omega, ite_eq_left hpT]
    | succ k ih =>
      intro g t he ht hg
      obtain ⟨g, rfl⟩ : ∃ g', g = g' + 1 := ⟨g - 1, by omega⟩
      simp only [settleForward]
      rw [below (t + 1) (by omega) (by omega)]
      simpa using ih g (t + 1) (by omega) (by omega) (by omega)
  have main : ∀ t, e ≤ t → t < T + guard → T ≤ t + guard →
      (if p t then settleBack p e guard t else settleForward p guard t) = some T := by
    intro t het h1 h2
    by_cases hlt : t < T
    · rw [below t het hlt]
      simpa using fwd (T - t - 1) guard t het (by omega) (by omega)
    · obtain ⟨k, rfl⟩ := Nat.exists_eq_add_of_le (not_lt.mp hlt)
      rw [ite_eq_left (above k)]
      exact back k guard (by omega)
  unfold settle
  simp only
  split_ifs with h0 h1 h1
  · have := main e le_rfl (by omega) (by omega); rwa [ite_eq_left h1] at this
  · have := main e le_rfl (by omega) (by omega); rwa [ite_eq_right h1] at this
  · have := main est (by omega) late early; rwa [ite_eq_left h1] at this
  · have := main est (by omega) late early; rwa [ite_eq_right h1] at this

/-! ### When is the check monotone? -/

/-- Positions on the grid that move at most one light-step `L` per tick keep the light once it has
arrived (triangle inequality). -/
theorem arrived_mono_of_grid_speed {E : Type*} [SeminormedAddCommGroup E] {X : ℕ → E} {L : ℝ}
    (hX : ∀ n, ‖X (n + 1) - X n‖ ≤ L) {n : ℕ} (h : ‖X n‖ ≤ L * n) : ‖X (n + 1)‖ ≤ L * (n + 1 : ℕ) := by
  have := norm_le_norm_add_norm_sub' (X (n + 1)) (X n)
  push_cast
  linarith [hX n]

/-- In terms of the true worldline `x`, sampled at ticks and rounded with error at most `ρ`: a
receiver that covers at most `V` per tick is safe when `V + 2ρ ≤ L`. "Slower than light", `V < L`, is
not enough. For rounding to the nearest grid point in three dimensions `ρ = √3/2`, so the margin is
`1 - β ≥ √3/L`: `γ` up to about 290 for milliseconds on a metre grid (`L = 299792`), up to about 9 for
nanoseconds on a millimetre grid (`L = 299.8`). -/
theorem arrived_mono_of_speed {E : Type*} [SeminormedAddCommGroup E] {x X : ℕ → E} {L V ρ : ℝ}
    (hx : ∀ n, ‖x (n + 1) - x n‖ ≤ V) (hround : ∀ n, ‖X n - x n‖ ≤ ρ) (margin : V + 2 * ρ ≤ L)
    {n : ℕ} (h : ‖X n‖ ≤ L * n) : ‖X (n + 1)‖ ≤ L * (n + 1 : ℕ) := by
  refine arrived_mono_of_grid_speed (fun k => ?_) h
  have e : X (k + 1) - X k = (X (k + 1) - x (k + 1)) + (x (k + 1) - x k) - (X k - x k) := by abel
  rw [e]
  have h1 := norm_sub_le ((X (k + 1) - x (k + 1)) + (x (k + 1) - x k)) (X k - x k)
  have h2 := norm_add_le (X (k + 1) - x (k + 1)) (x (k + 1) - x k)
  linarith [hx k, hround k, hround (k + 1)]

/-- **The same condition far from the origin**, where binary64 positions are themselves spaced `s` grid steps
apart. Each axis is then off by up to half a grid step for the snap to the grid and half a spacing for the
position before it, `ρ = (√3/2)(1 + s)`, and the margin a receiver needs grows to `1 − β ≥ √3 (1 + s)/L`. A
metre grid has `s = 1` from `2⁵² m`, about half a light-year. -/
theorem arrived_mono_far {E : Type*} [SeminormedAddCommGroup E] {x p X : ℕ → E} {L β s : ℝ}
    (hx : ∀ n, ‖x (n + 1) - x n‖ ≤ β * L) (hp : ∀ n, ‖p n - x n‖ ≤ √3 / 2 * s) (hX : ∀ n, ‖X n - p n‖ ≤ √3 / 2)
    (margin : √3 * (1 + s) ≤ (1 - β) * L) {n : ℕ} (h : ‖X n‖ ≤ L * n) : ‖X (n + 1)‖ ≤ L * (n + 1 : ℕ) := by
  refine arrived_mono_of_speed (ρ := √3 / 2 * (1 + s)) hx (fun k => ?_) (by linarith) h
  have := norm_sub_le_norm_sub_add_norm_sub (X k) (p k) (x k)
  linarith [hp k, hX k]

/-! ### A receiver slower than light for which it fails

Nanosecond ticks, millimetre grid: `s = c g = 299792458000`, `f = 10⁹`, so light covers `299.792458`
grid steps in a tick. The receiver starts 10 mm away and recedes along `+x` at `0.9995 c`, that is
`299.642561771` steps in a tick. -/

/-- Its position in grid steps, times `10⁹`: exact. -/
def runawayExact (n : ℕ) : ℕ := 10 * 10 ^ 9 + 299642561771 * n

/-- Its position rounded to the grid, to nearest. -/
def runaway (n : ℕ) : ℤ := ((runawayExact n + 5 * 10 ^ 8) / 10 ^ 9 : ℕ)

/-- `arrived_at` along that worldline, `n` ticks after emission. -/
def runawayArrived (n : ℕ) : Bool := arrived 299792458000 (10 ^ 9) n (runaway n) 0 0

/-- The receiver's speed is `0.9995 c`, exactly. -/
lemma runaway_speed (n : ℕ) :
    (runawayExact (n + 1) - runawayExact n) * 10000 = 9995 * 299792458000 := by
  unfold runawayExact; omega

/-- The check goes true at tick 66, false at 68 and true again at 69. The light really reaches the
receiver between ticks 66 and 67. -/
theorem runaway_not_monotone :
    runawayArrived 65 = false ∧ runawayArrived 66 = true ∧ runawayArrived 67 = true ∧
      runawayArrived 68 = false ∧ runawayArrived 69 = true := by
  decide +kernel

/-- So the settled tick depends on the floating-point estimate it starts from: 63 gives 66 and 72 gives
69, with the same worldline, the same clock and a guard that is ample for both. -/
theorem settle_depends_on_estimate :
    settle runawayArrived 0 63 64 = some 66 ∧ settle runawayArrived 0 72 64 = some 69 := by
  decide +kernel

end SRKitChecks.ExactClock
