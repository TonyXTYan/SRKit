/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.ExactClock

/-!
# Quotients in the square root of the exact clock

In `causal.rs`, each pass through `isqrt_ceil` takes one wide quotient, adds
and shifts right once. The stopping test needs the quotient too. The input
to this loop in `light_ticks_at` uses at most 336 bits, including
the picosecond resolution. The final ceiling division by the speed is separate.
-/

namespace SRKitChecks.ExactClock

/-- Pair the result of `newtonLoop` with its number of divisions. -/
def countedNewton (v x : ℕ) : ℕ × ℕ :=
  let y := (x + v / x) / 2
  if _h : y < x then
    let r := countedNewton v y
    (r.1, r.2 + 1)
  else (x, 1)
termination_by x

theorem countedNewton_eq (v x : ℕ) : (countedNewton v x).1 = newtonLoop v x := by
  rw [countedNewton, newtonLoop]
  dsimp only
  split_ifs with h
  · exact countedNewton_eq v _
  · rfl
termination_by x

/-- From the floor or below, the next comparison stops the loop. -/
private lemma stop {v x : ℕ} (h : x * x ≤ v) : (countedNewton v x).2 = 1 := by
  have he : x ≤ v / x := by
    by_cases h0 : x = 0
    · simp [h0]
    exact (Nat.le_div_iff_mul_le (by omega)).2 h
  rw [countedNewton]
  dsimp only
  split_ifs <;> [omega; rfl]

private lemma stepBound {v m : ℕ} (x : ℕ) (hv : v < m * m) :
    2 * ((x + v / x) / 2) * x ≤ x * x + m * m := by
  have a := Nat.mul_le_mul_right x (show 2 * ((x + v / x) / 2) ≤ x + v / x by omega)
  rw [add_mul] at a
  exact a.trans (Nat.add_le_add_left ((Nat.div_mul_le_self v x).trans hv.le) _)

/-- The seed lies between m and 2m. Using x in the denominator on
this first step saves one division in the bound for the clock. -/
private lemma firstStep {v x m : ℕ} (hv : v < m * m) (hx : m ≤ x) (hi : x ≤ 2 * m) :
    ((x + v / x) / 2 - m) * 8 ≤ 2 * m := by
  have pos : 0 < m := by
    by_contra h
    rw [show m = 0 by omega, mul_zero] at hv
    omega
  have a := stepBound x hv
  have b : 4 * ((x + v / x) / 2) ≤ 5 * m := by
    apply Nat.le_of_mul_le_mul_right _ (pos.trans_le hx)
    zify at a hx hi ⊢
    nlinarith [mul_nonneg (show 0 ≤ 2 * (x : ℤ) - m by omega) (show 0 ≤ 2 * (m : ℤ) - x by omega)]
  omega

/-- With m one above the floor and e the positive excess above m,
the next excess is at most e²/(2m), including the integer roundings. -/
private lemma contract {v x m : ℕ} (hv : v < m * m) (hx : m ≤ x) :
    2 * m * ((x + v / x) / 2 - m) ≤ (x - m) * (x - m) := by
  let y := (x + v / x) / 2
  by_cases h : y ≤ m
  · rw [Nat.sub_eq_zero_of_le h, mul_zero]; exact Nat.zero_le _
  have b : 2 * y * x ≤ x * x + m * m := stepBound x hv
  change 2 * m * (y - m) ≤ _
  apply le_trans (Nat.mul_le_mul_right _ (Nat.mul_le_mul_left 2 hx))
  zify [(lt_of_not_ge h).le, hx] at b ⊢
  linarith

/-- After i more descents the excess is at most 2m / 2^(3·2^i).
Once it is below one, at most two comparisons remain. -/
private lemma remaining (v x i j : ℕ)
    (h : (x - (v.sqrt + 1)) * 2 ^ (3 * 2 ^ i) ≤ 2 * (v.sqrt + 1))
    (done : 2 * (v.sqrt + 1) < 2 ^ (3 * 2 ^ (i + j))) :
    (countedNewton v x).2 ≤ j + 2 := by
  induction j generalizing x i with
  | zero =>
    have near : x ≤ v.sqrt + 1 := by
      by_contra hx
      have k := Nat.mul_le_mul_right (2 ^ (3 * 2 ^ i)) (show 1 ≤ x - (v.sqrt + 1) by omega)
      rw [one_mul] at k
      exact not_lt_of_ge (k.trans h) done
    rw [countedNewton]
    dsimp only
    split_ifs with hy
    · rw [stop ((Nat.mul_self_le_mul_self (show (x + v / x) / 2 ≤ v.sqrt by omega)).trans
        (Nat.sqrt_le v))]
    · exact Nat.le_succ _
  | succ j ih =>
    rw [countedNewton]
    dsimp only
    split_ifs with hy
    · by_cases hx : v.sqrt + 1 ≤ x
      · have k := contract (Nat.lt_succ_sqrt v) hx
        apply Nat.succ_le_succ
        apply ih _ (i + 1) _ (by rw [show i + 1 + j = i + j.succ by omega]; exact done)
        rw [pow_succ 2 i, ← mul_assoc, pow_mul, sq]
        apply Nat.le_of_mul_le_mul_left (c := 2 * (v.sqrt + 1)) _ (by omega)
        rw [← mul_assoc]
        refine le_trans (Nat.mul_le_mul_right _ k) ?_
        rw [mul_mul_mul_comm]
        exact Nat.mul_self_le_mul_self h
      · rw [stop ((Nat.mul_self_le_mul_self (show (x + v / x) / 2 ≤ v.sqrt by omega)).trans
          (Nat.sqrt_le v))]
        omega
    · omega

def sqrtQuotients (v : ℕ) : ℕ :=
  if v = 0 then 0 else (countedNewton v (2 ^ ((v.size + 1) / 2))).2

/-- A bit length bound on the number of wide divisions, valid for any
input. Each further descent doubles the exponent in the excess bound. -/
theorem sqrtQuotients_le (v j : ℕ) (hj : (v.size + 1) / 2 + 1 < 3 * 2 ^ j) :
    sqrtQuotients v ≤ j + 3 := by
  unfold sqrtQuotients
  split_ifs with h
  · omega
  have pos := Nat.size_pos.mpr (Nat.pos_of_ne_zero h)
  let k := (v.size + 1) / 2
  have lower : 2 ^ (k - 1) ≤ v.sqrt + 1 := by
    apply Nat.mul_self_le_mul_self_iff.mp
    rw [← pow_add]
    exact (Nat.lt_size.mp (show k - 1 + (k - 1) < v.size by unfold k; omega)).trans
      (Nat.lt_succ_sqrt v).le
  have upper : v.sqrt + 1 ≤ 2 ^ k := by
    have hv : v < 2 ^ k * 2 ^ k := by
      rw [← pow_add]
      exact Nat.size_le.mp (by unfold k; omega)
    exact Nat.lt_of_not_ge (fun e => not_lt_of_ge
      ((Nat.mul_self_le_mul_self e).trans (Nat.sqrt_le v)) hv)
  have e : 2 ^ k = 2 ^ (k - 1) * 2 := by
    rw [← pow_succ, Nat.sub_add_cancel (by unfold k; omega)]
  have first := firstStep (Nat.lt_succ_sqrt v) upper (by omega)
  rw [countedNewton]
  dsimp only
  split_ifs
  · apply Nat.succ_le_succ
    apply remaining v _ 0 j first
    rw [zero_add]
    apply lt_of_le_of_lt (Nat.mul_le_mul_left 2 upper)
    rw [mul_comm, ← pow_succ]
    exact Nat.pow_lt_pow_right (by decide) hj
  · omega

set_option exponentiation.threshold 512 in
private lemma clockBits {x y z : ℤ} {rate : ℕ} (hx : x.natAbs ≤ 2 ^ 127)
    (hy : y.natAbs ≤ 2 ^ 127) (hz : z.natAbs ≤ 2 ^ 127) (hr : rate ≤ 10 ^ 12) :
    (normSq x y z * rate * rate).size ≤ 336 := by
  have h : normSq x y z ≤ 3 * (2 ^ 127 * 2 ^ 127) := by
    unfold normSq
    linarith [Nat.mul_self_le_mul_self hx, Nat.mul_self_le_mul_self hy, Nat.mul_self_le_mul_self hz]
  exact Nat.size_le.mpr (lt_of_le_of_lt (Nat.mul_le_mul (Nat.mul_le_mul h hr) hr) (by norm_num))

/-- At most nine square-root divisions for the input to `light_ticks_at`,
including the signed minimum in any of the three coordinates. -/
theorem lightTicks_sqrt_work {x y z : ℤ} {rate : ℕ} (hx : x.natAbs ≤ 2 ^ 127)
    (hy : y.natAbs ≤ 2 ^ 127) (hz : z.natAbs ≤ 2 ^ 127) (hr : rate ≤ 10 ^ 12) :
    sqrtQuotients (normSq x y z * rate * rate) ≤ 9 := by
  have := clockBits hx hy hz hr
  exact sqrtQuotients_le _ 6 (by omega)

/-- No division by zero or overflow in any pass, in the final
square test or in rounding the result up by one. -/
def fitsWide (v x : ℕ) : Prop :=
  let y := (x + v / x) / 2
  0 < x ∧ x + v / x < 2 ^ 512 ∧
    if _h : y < x then fitsWide v y else x * x < 2 ^ 512 ∧ x + 1 < 2 ^ 512
termination_by x

set_option exponentiation.threshold 512 in
private lemma loopFits {v x : ℕ} (hv : 0 < v) (h : v < 2 ^ 336) (hx : 0 < x)
    (hi : x ≤ 2 ^ 168) : fitsWide v x := by
  rw [fitsWide]
  refine ⟨hx, by have := Nat.div_le_self v x; omega, ?_⟩
  split_ifs with hy
  · apply loopFits hv h _ (by omega)
    by_cases he : x = 1
    · rw [he, Nat.div_one]; omega
    have := Nat.zero_le (v / x)
    omega
  · exact ⟨lt_of_le_of_lt (Nat.mul_self_le_mul_self hi) (by norm_num), by omega⟩
termination_by x

set_option exponentiation.threshold 512 in
/-- Zero returns before the loop. Otherwise the 512-bit arithmetic
agrees with unbounded natural numbers throughout the iteration. -/
theorem lightTicks_sqrt_fits {x y z : ℤ} {rate : ℕ} (hx : x.natAbs ≤ 2 ^ 127)
    (hy : y.natAbs ≤ 2 ^ 127) (hz : z.natAbs ≤ 2 ^ 127) (hr : rate ≤ 10 ^ 12) :
    let v := normSq x y z * rate * rate
    v ≠ 0 → fitsWide v (2 ^ ((v.size + 1) / 2)) := by
  have h := clockBits hx hy hz hr
  intro v hn
  exact loopFits (Nat.pos_of_ne_zero hn) (Nat.size_le.mp h) (by positivity)
    (Nat.pow_le_pow_right (by decide) (by unfold v; omega))

/-- This signed displacement at one tick per second attains the bound.
Its squared norm is (2^127 + 1)² − 1. -/
theorem lightTicks_sqrt_sharp :
    sqrtQuotients (normSq (-(2 ^ 127)) (2 ^ 64) 0 * 1 * 1) = 9 := by
  decide +kernel

end SRKitChecks.ExactClock
