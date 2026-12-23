/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.PolyCheck

/-!
# The polynomials behind the start of SRKit's one-shot Kepler solver

`KeplerOneShot.start_residual` comes down to the signs of two polynomials in `x ∈ [0, π]` and `g = 1 − e ∈ [0, 1]`. They vanish at the
corner `x = g = 0`, so near it they are split as `x² B(x) + g A(x, g)` with both parts positive. The kernel checks them here, on about a
hundred boxes; it takes a minute or two.
-/

namespace SRKitChecks.KeplerOneShot

open Real PolyCheck

/-- The binary64 `PI` -/
noncomputable def pi64 : ℝ := 884279719003555 / 281474976710656
lemma pi64_mem : 3.14159 < pi64 ∧ pi64 < 3.1416 := by unfold pi64; constructor <;> norm_num

-- the polynomials, scaled to integers: `13! sin x / x` and `13! cos x`, from below (6 terms) and above
def sLo : List ℤ := [6227020800, 0, -1037836800, 0, 51891840, 0, -1235520, 0, 17160, 0, -156]
def sHi : List ℤ := [6227020800, 0, -1037836800, 0, 51891840, 0, -1235520, 0, 17160, 0, -156, 0, 1]
def cHi : List ℤ := [6227020800, 0, -3113510400, 0, 259459200, 0, -8648640, 0, 154440]
/-- `e = 1 − g`, as a polynomial in `g` -/
def eP : List (List ℤ) := [[1], [-1]]
/-- `2000 · 13! · z`, where `x z` bounds `e (x − sin x) ∓ x (1 − e cos x)/2000` -/
def zP (s : List ℤ) (sg : ℤ) : List (List ℤ) :=
  add2 (mul2 eP [smul 2000 (add [6227020800] (smul (-1) s))]) (mul2 [[-sg]] (add2 [[6227020800]] (mul2 [[-1]] (mul2 eP [cHi]))))
def PN : ℤ := 884279719003555
def PD : ℤ := 281474976710656
/-- `5 PD² · 2000 · 13! · (3π²(1 + e) + 1.6π(π − x(g + z)))` -/
def lP (z : List (List ℤ)) : List (List ℤ) :=
  add2 (mul2 [[12454041600000 * 15 * PN ^ 2]] (add2 [[1]] eP))
    (mul2 [[8 * PN]] (add2 [[12454041600000 * PN]] (mul2 [[0, -PD]] (add2 [[], [12454041600000]] z))))
/-- the polynomial that has to keep its sign -/
def fP (z : List (List ℤ)) : List (List ℤ) :=
  add2 (mul2 (lP z) (add2 (mul2 [[0, 0, 12454041600000]] eP) (mul2 [[-6]] z)))
    (mul2 (mul2 [[0, 0, -(15 * (PN ^ 2 - 6 * PD ^ 2) * 12454041600000)]] z) (add2 [[1]] eP))

/-- From `[0, 1]` to `[½, PI]` -/
def far (p : List (List ℤ)) : List (List ℤ) := compX PD (2 * PN - PD) (2 * PD) 25 p
def near (p : List (List ℤ)) : List (List ℤ) := compX 0 1 2 25 p

def small? (n m : ℕ) (p : List (List ℤ)) : Bool := decide (p.length ≤ m + 1) && p.all fun l => decide (l.length ≤ n + 1)
/-- near the corner `x = 0`, `e = 1`, where it vanishes, it is `x² B(x) + g A(x, g)` -/
def signed (p : List (List ℤ)) : Bool := match p with
  | (0 :: 0 :: b) :: r => small? 25 2 ((0 :: 0 :: b) :: r) && check 25 2 8 (near [b]) && check 25 2 8 (near r) && check 25 2 8 (far p)
  | _ => false

lemma small_of {n m : ℕ} {p : List (List ℤ)} (h : small? n m p = true) : small n m p := by
  simpa [small?, small] using h

lemma far_eq {p : List (List ℤ)} (hp : small 25 2 p) {x y : ℝ} (h0 : 1 / 2 ≤ x) (h1 : x ≤ pi64) (k0 : 0 ≤ y) (k1 : y ≤ 1)
    (h : check 25 2 8 (far p) = true) : 0 ≤ ev2 p x y := by
  have hp1 := pi64_mem.1
  have hd : (0 : ℝ) < pi64 - 1 / 2 := by linarith
  have := check_sound 8 _ (small_compX hp) h ((x - 1 / 2) / (pi64 - 1 / 2)) y (div_nonneg (by linarith) hd.le)
    ((div_le_one hd).mpr (by linarith)) k0 k1
  rw [ev2_compX (by norm_num [PD]) _ _ _ _ hp.2] at this
  have e : ((PD : ℝ) + ((2 * PN - PD : ℤ) : ℝ) * ((x - 1 / 2) / (pi64 - 1 / 2))) / ((2 * PD : ℤ) : ℝ) = x := by
    have a : ((2 * PN - PD : ℤ) : ℝ) = 2 * PD * (pi64 - 1 / 2) := by unfold pi64 PN PD; norm_num
    rw [a]; push_cast
    have : (PD : ℝ) ≠ 0 := by norm_num [PD]
    have b : (pi64 - 1 / 2) * ((x - 1 / 2) / (pi64 - 1 / 2)) = x - 1 / 2 := mul_div_cancel₀ _ hd.ne'
    rw [show (PD : ℝ) + 2 * PD * (pi64 - 1 / 2) * ((x - 1 / 2) / (pi64 - 1 / 2)) = PD + 2 * PD * ((pi64 - 1 / 2) * ((x - 1 / 2) / (pi64 - 1 / 2))) by ring, b]
    field_simp; ring
  rw [e] at this
  exact nonneg_of_mul_nonneg_right this (by have : (0 : ℝ) < ((2 * PD : ℤ) : ℝ) := by norm_num [PD]
                                            positivity)

lemma near_eq {p : List (List ℤ)} (hp : small 25 2 p) {x y : ℝ} (h0 : 0 ≤ x) (h1 : x ≤ 1 / 2) (k0 : 0 ≤ y) (k1 : y ≤ 1)
    (h : check 25 2 8 (near p) = true) : 0 ≤ ev2 p x y := by
  have := check_sound 8 _ (small_compX hp) h (2 * x) y (by linarith) (by linarith) k0 k1
  rw [ev2_compX (by norm_num) _ _ _ _ hp.2] at this
  have e : (((0 : ℤ) : ℝ) + ((1 : ℤ) : ℝ) * (2 * x)) / ((2 : ℤ) : ℝ) = x := by push_cast; ring
  rw [e] at this; exact nonneg_of_mul_nonneg_right this (by positivity)

lemma signed_sound {p : List (List ℤ)} (h : signed p = true) {x y : ℝ} (h0 : 0 ≤ x) (h1 : x ≤ pi64) (k0 : 0 ≤ y) (k1 : y ≤ 1) :
    0 ≤ ev2 p x y := by
  unfold signed at h
  split at h
  · rename_i b r
    simp only [Bool.and_eq_true] at h
    obtain ⟨⟨⟨a1, a2⟩, a3⟩, a4⟩ := h
    have a1 := small_of a1
    rcases le_total x (1 / 2) with hx | hx
    · have c1 := near_eq (p := [b]) ⟨by simp, fun l hl => by
        rw [List.mem_singleton] at hl; subst hl; have := a1.2 _ List.mem_cons_self; simp at this ⊢; omega⟩ h0 hx k0 k1 a2
      have c2 := near_eq (p := r) ⟨by have := a1.1; simp at this ⊢; omega, fun l hl => a1.2 l (List.mem_cons_of_mem _ hl)⟩ h0 hx k0 k1 a3
      rw [ev2_cons, ev2_nil] at c1
      rw [ev2_cons, ev_cons, ev_cons]
      have := mul_nonneg k0 c2
      have := mul_nonneg (mul_nonneg h0 h0) (by linarith : 0 ≤ ev b x)
      push_cast; nlinarith
    · exact far_eq a1 hx h1 k0 k1 a4
  · simp at h

set_option maxRecDepth 100000 in
lemma sign1 : signed (fP (zP sLo 1)) = true := by decide +kernel
set_option maxRecDepth 100000 in
lemma sign2 : signed (mul2 [[-1]] (fP (zP sHi (-1)))) = true := by decide +kernel
set_option maxRecDepth 100000 in
lemma sign3 : small? 25 2 (lP (zP sLo 1)) && check 25 2 8 (near (lP (zP sLo 1))) && check 25 2 8 (far (lP (zP sLo 1))) = true := by decide +kernel

end SRKitChecks.KeplerOneShot
