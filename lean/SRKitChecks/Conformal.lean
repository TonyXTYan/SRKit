/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Expanding
import Mathlib.Analysis.Calculus.SmoothSeries
import Mathlib.Analysis.SpecificLimits.Normed
import Mathlib.Analysis.SpecialFunctions.Sqrt

/-!
# SRKit's conformal time (`srkit-flrw/universal.rs`, `series.rs`, `conformal.rs`)

With `v = ln(a/a_eq)` the code computes conformal time, the conformal time left and the integral of `a` from four
hypergeometric series `F_c(y) = ₂F₁(1, ½; c; y) = Σ t_n yⁿ`, `t_{n+1}/t_n = (n + ½)/(n + c)`. That ratio is a
first-order equation,

    y(1 − y) F' + (c − 1 − y/2) F = c − 1,

and with the powers of `eᵛ` in front it is exactly what makes each closed form an antiderivative.
-/

namespace SRKitChecks.Conformal

open Real

/-- The coefficients in `series.rs` -/
noncomputable def t (c : ℝ) : ℕ → ℝ
  | 0 => 1
  | n + 1 => t c n * (n + 1 / 2) / (n + c)

/-- `₂F₁(1, ½; c; y)` -/
noncomputable def F (c y : ℝ) : ℝ := ∑' n, t c n * y ^ n

section Series
variable {c y : ℝ}

lemma t_bound (hc : 1 / 2 ≤ c) (n : ℕ) : 0 < t c n ∧ t c n ≤ 1 := by
  induction n with
  | zero => simp [t]
  | succ n ih =>
    rw [t]
    refine ⟨by have := ih.1; positivity, ?_⟩
    rw [div_le_one (by positivity)]
    have hn : (0 : ℝ) ≤ n := Nat.cast_nonneg n
    calc t c n * (n + 1 / 2) ≤ 1 * (n + 1 / 2) := by gcongr; exact ih.2
      _ ≤ _ := by linarith

lemma summable_t (hc : 1 / 2 ≤ c) (hy : |y| < 1) : Summable fun n => t c n * y ^ n := by
  refine Summable.of_norm_bounded (summable_geometric_of_lt_one (abs_nonneg y) hy) fun n => ?_
  rw [norm_mul, norm_pow, Real.norm_eq_abs, Real.norm_eq_abs, abs_of_pos (t_bound hc n).1]
  exact mul_le_of_le_one_left (by positivity) (t_bound hc n).2

/-- The derivative's series -/
noncomputable def F' (c y : ℝ) : ℝ := ∑' n : ℕ, t c n * (n * y ^ (n - 1))

lemma summable_t' (hc : 1 / 2 ≤ c) (hy : |y| < 1) : Summable fun n : ℕ => t c n * (n * y ^ (n - 1)) := by
  have h : Summable fun n : ℕ => ((n : ℝ) + 1) * |y| ^ n := by
    have h1 := summable_pow_mul_geometric_of_norm_lt_one (R := ℝ) 1 (r := |y|) (by simpa using hy)
    have h2 := summable_geometric_of_lt_one (abs_nonneg y) hy
    exact (h1.add h2).congr fun n => by ring
  refine (summable_nat_add_iff 1).mp (Summable.of_norm_bounded h fun n => ?_)
  rw [norm_mul, norm_mul, norm_pow, Real.norm_eq_abs, Real.norm_eq_abs, Real.norm_eq_abs,
    abs_of_pos (t_bound hc _).1, Nat.abs_cast, Nat.add_sub_cancel]
  push_cast
  exact mul_le_of_le_one_left (by positivity) (t_bound hc _).2

theorem F_deriv (hc : 1 / 2 ≤ c) (hy : |y| < 1) : HasDerivAt (F c) (F' c y) y := by
  obtain ⟨r, hr1, hr2⟩ := exists_between hy
  have hr0 : 0 < r := (abs_nonneg y).trans_lt hr1
  have hu : Summable fun n : ℕ => (n : ℝ) * r ^ (n - 1) := by
    have h := summable_t' (c := 1 / 2) (y := r) le_rfl (by rwa [abs_of_pos hr0])
    refine h.congr fun n => ?_
    have : ∀ n, t (1 / 2) n = 1 := fun n => by
      induction n with
      | zero => rfl
      | succ n ih => rw [t, ih, one_mul, div_self (by positivity)]
    rw [this, one_mul]
  have h0 : (0 : ℝ) ∈ Set.Ioo (-r) r := by constructor <;> linarith
  have := hasDerivAt_tsum_of_isPreconnected (𝕜 := ℝ) (F := ℝ) (g := fun n y => t c n * y ^ n)
    (g' := fun n y => t c n * (n * y ^ (n - 1))) hu (isOpen_Ioo (a := -r) (b := r)) isPreconnected_Ioo
    (fun n y _ => (hasDerivAt_pow n y).const_mul (t c n)) (fun n z hz => ?_) h0
    (summable_t hc (by simp)) (abs_lt.mp hr1)
  · exact this
  · rw [norm_mul, norm_mul, norm_pow, Real.norm_eq_abs, Real.norm_eq_abs, Real.norm_eq_abs,
      abs_of_pos (t_bound hc _).1, Nat.abs_cast]
    calc _ ≤ 1 * ((n : ℝ) * |z| ^ (n - 1)) := by gcongr; exact (t_bound hc n).2
      _ ≤ _ := by rw [one_mul]; gcongr; exact (abs_lt.mpr hz).le

/-- **The equation the ratio of coefficients amounts to** -/
theorem F_ode (hc : 1 / 2 ≤ c) (hy : |y| < 1) : y * (1 - y) * F' c y + (c - 1 - y / 2) * F c y = c - 1 := by
  have hs := summable_t hc hy
  have hs' := summable_t' hc hy
  have h1 : F c y - 1 = ∑' n, t c (n + 1) * y ^ (n + 1) := by
    rw [F, hs.tsum_eq_zero_add]; simp [t]
  have h2 : y * F' c y = ∑' n : ℕ, ((n : ℝ) + 1) * t c (n + 1) * y ^ (n + 1) := by
    rw [F', hs'.tsum_eq_zero_add]
    simp only [Nat.cast_zero, zero_mul, mul_zero, zero_add, Nat.add_sub_cancel]
    rw [← tsum_mul_left]; exact tsum_congr fun n => by push_cast; ring
  have s1 : Summable fun n => t c (n + 1) * y ^ (n + 1) := (summable_nat_add_iff 1).mpr hs
  have s2 : Summable fun n : ℕ => ((n : ℝ) + 1) * t c (n + 1) * y ^ (n + 1) := by
    refine (((summable_nat_add_iff 1).mpr hs').mul_left y).congr fun n => ?_
    rw [Nat.add_sub_cancel]; push_cast; ring
  have h3 : y * F' c y + (c - 1) * (F c y - 1) = y * (y * F' c y) + y / 2 * F c y := by
    have e1 : y * (y * F' c y) = ∑' n : ℕ, y * (y * (t c n * (n * y ^ (n - 1)))) := by
      rw [tsum_mul_left, tsum_mul_left, F']
    rw [e1, h1, h2, F, ← tsum_mul_left, ← tsum_mul_left, ← s2.tsum_add (s1.mul_left _),
      ← ((hs'.mul_left y).mul_left y).tsum_add (hs.mul_left _)]
    refine tsum_congr fun n => ?_
    have hn : (n : ℝ) + c ≠ 0 := by positivity
    have e : t c (n + 1) * (n + c) = t c n * (n + 1 / 2) := by rw [t]; field_simp
    have ey : (n : ℝ) * y ^ n = y * (n * y ^ (n - 1)) := by
      match n with
      | 0 => simp
      | n + 1 => rw [Nat.add_sub_cancel, pow_succ]; ring
    calc _ = t c (n + 1) * (n + c) * (y ^ n * y) := by rw [pow_succ]; ring
      _ = t c n * (n * y ^ n) * y + y / 2 * (t c n * y ^ n) := by rw [e]; ring
      _ = _ := by rw [ey]; ring
  linear_combination h3

/-- `F` rises from 1: every coefficient is positive. -/
theorem F_mono (hc : 1 / 2 ≤ c) {y z : ℝ} (hy : 0 ≤ y) (hyz : y ≤ z) (hz : z < 1) : 1 ≤ F c y ∧ F c y ≤ F c z := by
  have h1 := summable_t hc (by rw [abs_of_nonneg hy]; linarith : |y| < 1)
  have h2 := summable_t hc (by rw [abs_of_nonneg (hy.trans hyz)]; exact hz : |z| < 1)
  constructor
  · have := h1.le_tsum 0 fun n _ => mul_nonneg (t_bound hc n).1.le (by positivity)
    simp only [t, pow_zero, mul_one] at this; exact this
  · exact h1.tsum_le_tsum (fun n => mul_le_mul_of_nonneg_left (by gcongr) (t_bound hc n).1.le) h2

end Series

/-! ### The closed forms -/

/-- `x/(1 + x)`, `x = e^{kv}` -/
noncomputable def Y (k v : ℝ) : ℝ := exp (k * v) / (1 + exp (k * v))

lemma Y_mem (k v : ℝ) : 0 < Y k v ∧ Y k v < 1 := by
  have := exp_pos (k * v)
  exact ⟨by unfold Y; positivity, by rw [Y, div_lt_one (by positivity)]; linarith⟩

lemma Y_deriv (k v : ℝ) : HasDerivAt (Y k) (k * (Y k v * (1 - Y k v))) v := by
  have h1 : HasDerivAt (fun v => exp (k * v)) (exp (k * v) * k) v := by
    simpa using ((hasDerivAt_id' v).const_mul k).exp
  have := exp_pos (k * v)
  refine (h1.div (h1.const_add 1) (by positivity)).congr_deriv ?_
  unfold Y; field_simp

/-- `e^{pv} (1 + e^{kv})^{−1/2} F_c(x/(1 + x))`: its rate has one term left when `p = k(c − 1)`. -/
theorem form_deriv {c k p : ℝ} (hc : 1 / 2 ≤ c) (hp : p = k * (c - 1)) (v : ℝ) :
    HasDerivAt (fun v => exp (p * v) / √(1 + exp (k * v)) * F c (Y k v)) (p * (exp (p * v) / √(1 + exp (k * v)))) v := by
  obtain ⟨y0, y1⟩ := Y_mem k v
  have hy : |Y k v| < 1 := by rwa [abs_of_pos y0]
  have h1 : HasDerivAt (fun v => exp (k * v)) (exp (k * v) * k) v := by
    simpa using ((hasDerivAt_id' v).const_mul k).exp
  have h2 : HasDerivAt (fun v => exp (p * v)) (exp (p * v) * p) v := by
    simpa using ((hasDerivAt_id' v).const_mul p).exp
  have hx := exp_pos (k * v)
  have hs : 0 < √(1 + exp (k * v)) := sqrt_pos.mpr (by positivity)
  have hs2 : √(1 + exp (k * v)) ^ 2 = 1 + exp (k * v) := sq_sqrt (by positivity)
  have h3 := (h2.div ((h1.const_add 1).sqrt (by positivity)) hs.ne').mul ((F_deriv hc hy).comp v (Y_deriv k v))
  refine h3.congr_deriv ?_
  have ode := F_ode hc hy
  have hYx : exp (k * v) = Y k v * √(1 + exp (k * v)) ^ 2 := by rw [hs2, Y]; field_simp
  simp only [Pi.div_apply, Function.comp]
  have e : (exp (p * v) * p * √(1 + exp (k * v)) - exp (p * v) * (exp (k * v) * k / (2 * √(1 + exp (k * v))))) /
      √(1 + exp (k * v)) ^ 2 = exp (p * v) / √(1 + exp (k * v)) * (p - k / 2 * Y k v) := by
    nth_rewrite 2 [hYx]; field_simp
  rw [e, hp] at *
  linear_combination (k * (exp (k * (c - 1) * v) / √(1 + exp (k * v)))) * ode

/-- `eta_hat` for `v ≤ 0` -/
noncomputable def early (v : ℝ) : ℝ := 2 * exp (1 / 2 * v) / √(1 + exp (3 * v)) * F (7 / 6) (Y 3 v)
/-- `rem_hat` for `v ≥ 0` -/
noncomputable def late (v : ℝ) : ℝ := exp (-v) / √(1 + exp (-3 * v)) * F (4 / 3) (Y (-3) v)

lemma root_flip (v : ℝ) : √(1 + exp (3 * v)) = exp (3 / 2 * v) * √(1 + exp (-3 * v)) := by
  have h := exp_pos (3 / 2 * v)
  rw [show 1 + exp (3 * v) = exp (3 / 2 * v) ^ 2 * (1 + exp (-3 * v)) by
    rw [← exp_nat_mul, mul_add, ← exp_add]; push_cast; ring_nf; simp; ring, sqrt_mul (sq_nonneg _), sqrt_sq h.le]

/-- The rate of conformal time in `v`: `1/(a H)` in the code's units -/
noncomputable def rate (v : ℝ) : ℝ := exp (-v) / √(1 + exp (-3 * v))

lemma rate_pos (v : ℝ) : 0 < rate v := by
  unfold rate; have := exp_pos (-3 * v); have := exp_pos (-v); positivity

theorem early_deriv (v : ℝ) : HasDerivAt early (rate v) v := by
  have h := (form_deriv (c := 7 / 6) (k := 3) (p := 1 / 2) (by norm_num) (by norm_num) v).const_mul 2
  refine (h.congr_of_eventuallyEq (Filter.Eventually.of_forall fun v => ?_)).congr_deriv ?_
  · simp only [early]; ring
  · have := exp_pos (3 / 2 * v)
    have hs : 0 < √(1 + exp (-3 * v)) := sqrt_pos.mpr (by have := exp_pos (-3 * v); positivity)
    rw [root_flip, rate, show exp (1 / 2 * v) = exp (-v) * exp (3 / 2 * v) by rw [← exp_add]; ring_nf]
    field_simp

theorem late_deriv (v : ℝ) : HasDerivAt late (-rate v) v := by
  have h := form_deriv (c := 4 / 3) (k := -3) (p := -1) (by norm_num) (by norm_num) v
  refine (h.congr_of_eventuallyEq (Filter.Eventually.of_forall fun v => ?_)).congr_deriv ?_
  · simp only [late, neg_one_mul]
  · simp only [rate, neg_one_mul]

lemma F_le {c v k : ℝ} (hc : 1 / 2 ≤ c) (h : k * v ≤ 0) : 1 ≤ F c (Y k v) ∧ F c (Y k v) ≤ F c (1 / 2) := by
  obtain ⟨y0, _⟩ := Y_mem k v
  refine F_mono hc y0.le ?_ (by norm_num)
  have h1 : exp (k * v) ≤ 1 := exp_le_one_iff.mpr h
  have := exp_pos (k * v)
  rw [Y, div_le_div_iff₀ (by positivity) (by norm_num)]; linarith

/-- **`eta_hat` is conformal time**: it vanishes at the big bang, -/
theorem early_start : Filter.Tendsto early Filter.atBot (nhds 0) := by
  have hb : ∀ᶠ v in Filter.atBot, early v ≤ 2 * exp (1 / 2 * v) * F (7 / 6) (1 / 2) := by
    filter_upwards [Filter.eventually_le_atBot (0 : ℝ)] with v hv
    obtain ⟨f1, f2⟩ := F_le (c := 7 / 6) (k := 3) (v := v) (by norm_num) (by linarith)
    have h1 : 1 ≤ √(1 + exp (3 * v)) := by rw [one_le_sqrt]; have := exp_pos (3 * v); linarith
    unfold early
    gcongr
    exact div_le_self (by positivity) h1
  have h0 : ∀ᶠ v in Filter.atBot, 0 ≤ early v := by
    filter_upwards [Filter.eventually_le_atBot (0 : ℝ)] with v hv
    obtain ⟨f1, f2⟩ := F_le (c := 7 / 6) (k := 3) (v := v) (by norm_num) (by linarith)
    unfold early; positivity
  have hl : Filter.Tendsto (fun v : ℝ => 2 * exp (1 / 2 * v) * F (7 / 6) (1 / 2)) Filter.atBot (nhds 0) := by
    have : Filter.Tendsto (fun v : ℝ => exp (1 / 2 * v)) Filter.atBot (nhds 0) :=
      tendsto_exp_atBot.comp (Filter.tendsto_id.const_mul_atBot (by norm_num))
    simpa using (this.const_mul 2).mul_const (F (7 / 6) (1 / 2))
  exact squeeze_zero' h0 hb hl

/-- `rem_hat` vanishes in the far future, -/
theorem late_end : Filter.Tendsto late Filter.atTop (nhds 0) := by
  have hb : ∀ᶠ v in Filter.atTop, late v ≤ exp (-v) * F (4 / 3) (1 / 2) := by
    filter_upwards [Filter.eventually_ge_atTop (0 : ℝ)] with v hv
    obtain ⟨f1, f2⟩ := F_le (c := 4 / 3) (k := -3) (v := v) (by norm_num) (by linarith)
    have h1 : 1 ≤ √(1 + exp (-3 * v)) := by rw [one_le_sqrt]; have := exp_pos (-3 * v); linarith
    unfold late
    gcongr
    exact div_le_self (by positivity) h1
  have h0 : ∀ᶠ v in Filter.atTop, 0 ≤ late v := by
    filter_upwards [Filter.eventually_ge_atTop (0 : ℝ)] with v hv
    obtain ⟨f1, f2⟩ := F_le (c := 4 / 3) (k := -3) (v := v) (by norm_num) (by linarith)
    unfold late; positivity
  have hl : Filter.Tendsto (fun v : ℝ => exp (-v) * F (4 / 3) (1 / 2)) Filter.atTop (nhds 0) := by
    simpa using (tendsto_exp_neg_atTop_nhds_zero).mul_const (F (4 / 3) (1 / 2))
  exact squeeze_zero' h0 hb hl

/-- and the two add up to one number at every epoch, the total conformal time, so that each form may stand in for the
other as the code has it. (Its value `Γ(1/6)Γ(1/3)/(3√π)` is a constant in the code, tested there.) -/
theorem total (v w : ℝ) : early v + late v = early w + late w := by
  have hd : ∀ v, HasDerivAt (fun v => early v + late v) 0 v := fun v =>
    ((early_deriv v).add (late_deriv v)).congr_deriv (add_neg_cancel _)
  exact is_const_of_deriv_eq_zero (fun v => (hd v).differentiableAt) (fun v => (hd v).deriv) v w

lemma early_strictMono : StrictMono early :=
  strictMono_of_deriv_pos fun v => by rw [(early_deriv v).deriv]; exact rate_pos v
lemma late_strictAnti : StrictAnti late :=
  strictAnti_of_deriv_neg fun v => by rw [(late_deriv v).deriv]; exact neg_neg_of_pos (rate_pos v)

/-- The integral of the scale factor, early and late (`drift_hat` is this over `eᵛ`) -/
noncomputable def driftEarly (v : ℝ) : ℝ := 2 / 5 * (exp (5 / 2 * v) / √(1 + exp (3 * v)) * F (11 / 6) (Y 3 v))
@[inherit_doc driftEarly] noncomputable def driftLate (K v : ℝ) : ℝ := exp v / √(1 + exp (-3 * v)) * F (2 / 3) (Y (-3) v) - K

/-- **`scale_factor_integral`, `drift_hat`**: both forms grow at `a/H`. -/
theorem drift_deriv (K v : ℝ) : HasDerivAt driftEarly (exp v / √(1 + exp (-3 * v))) v ∧
    HasDerivAt (driftLate K) (exp v / √(1 + exp (-3 * v))) v := by
  constructor
  · have h := (form_deriv (c := 11 / 6) (k := 3) (p := 5 / 2) (by norm_num) (by norm_num) v).const_mul (2 / 5)
    refine h.congr_deriv ?_
    have := exp_pos (3 / 2 * v)
    have hs : 0 < √(1 + exp (-3 * v)) := sqrt_pos.mpr (by have := exp_pos (-3 * v); positivity)
    rw [root_flip, show exp (5 / 2 * v) = exp v * exp (3 / 2 * v) by rw [← exp_add]; ring_nf]
    field_simp
  · have h := (form_deriv (c := 2 / 3) (k := -3) (p := 1) (by norm_num) (by norm_num) v).sub_const K
    simp only [one_mul] at h
    exact h

/-! ### In cosmic time -/

section Time
variable {h s : ℝ}

/-- `v(t) = ⅔ ln sinh(3ht/2)`, and `a = s eᵛ` -/
noncomputable def vt (h t : ℝ) : ℝ := 2 / 3 * log (sinh (3 / 2 * h * t))

/-- `dv/dt = H`, the Hubble rate, which is `h √(1 + e^{−3v})`. -/
theorem vt_deriv (hh : 0 < h) {t : ℝ} (ht : 0 < t) :
    HasDerivAt (vt h) (h * √(1 + exp (-3 * vt h t))) t := by
  have hθ : 0 < sinh (3 / 2 * h * t) := sinh_pos_iff.mpr (by positivity)
  have hc := cosh_pos (3 / 2 * h * t)
  have h1 : HasDerivAt (fun t => 3 / 2 * h * t) (3 / 2 * h) t := by
    simpa using (hasDerivAt_id' t).const_mul (3 / 2 * h)
  refine ((h1.sinh.log hθ.ne').const_mul (2 / 3)).congr_deriv ?_
  have e : exp (-3 * vt h t) = 1 / sinh (3 / 2 * h * t) ^ 2 := by
    rw [vt, show -3 * (2 / 3 * log (sinh (3 / 2 * h * t))) = -(2 * log (sinh (3 / 2 * h * t))) by ring, exp_neg,
      show 2 * log (sinh (3 / 2 * h * t)) = log (sinh (3 / 2 * h * t)) + log (sinh (3 / 2 * h * t)) by ring, exp_add,
      exp_log hθ, sq, one_div]
  rw [e, show 1 + 1 / sinh (3 / 2 * h * t) ^ 2 = (cosh (3 / 2 * h * t) / sinh (3 / 2 * h * t)) ^ 2 by
    rw [div_pow, cosh_sq]; field_simp, sqrt_sq (by positivity)]
  ring

lemma rate_time (hh : 0 < h) (hs : 0 < s) (t : ℝ) :
    1 / (s * h) * (rate (vt h t) * (h * √(1 + exp (-3 * vt h t)))) = 1 / (s * exp (vt h t)) := by
  have : 0 < √(1 + exp (-3 * vt h t)) := sqrt_pos.mpr (by have := exp_pos (-3 * vt h t); positivity)
  rw [rate, exp_neg]; have := exp_pos (vt h t); field_simp

/-- **`conformal_time`, `conformal_time_remaining`**: the code's functions of time run at `1/a` and `−1/a`, with
`a = s eᵛ` the scale factor. So `light_conformal` and `reach_iff` hold of them: light, horizons and last contact. -/
theorem conformal_time (hh : 0 < h) (hs : 0 < s) {t : ℝ} (ht : 0 < t) :
    HasDerivAt (fun t => 1 / (s * h) * early (vt h t)) (1 / (s * exp (vt h t))) t ∧
      HasDerivAt (fun t => 1 / (s * h) * late (vt h t)) (-(1 / (s * exp (vt h t)))) t := by
  have hv := vt_deriv hh ht
  constructor
  · exact (((early_deriv _).comp t hv).const_mul (1 / (s * h))).congr_deriv (rate_time hh hs t)
  · refine (((late_deriv _).comp t hv).const_mul (1 / (s * h))).congr_deriv ?_
    rw [← rate_time hh hs t]; ring

/-- `scale_factor` in terms of `v` -/
theorem scale_vt (hh : 0 < h) {t : ℝ} (ht : 0 < t) : Expanding.scale h s t = s * exp (vt h t) := by
  have hθ : 0 < sinh (3 / 2 * h * t) := sinh_pos_iff.mpr (by positivity)
  rw [Expanding.scale, vt, rpow_def_of_pos hθ]; ring_nf

/-- `scale_factor_integral`: `(s/h) ∫ …` runs at `a`. -/
theorem scale_integral (hh : 0 < h) {t : ℝ} (ht : 0 < t) :
    HasDerivAt (fun t => s / h * driftEarly (vt h t)) (s * exp (vt h t)) t := by
  refine (((drift_deriv 0 _).1.comp t (vt_deriv hh ht)).const_mul (s / h)).congr_deriv ?_
  have : 0 < √(1 + exp (-3 * vt h t)) := sqrt_pos.mpr (by have := exp_pos (-3 * vt h t); positivity)
  field_simp

end Time

/-! ### The inverse functions -/

/-- **`solve_early`, `solve_late`: Newton's method cannot overshoot.** For a rising function whose slope falls,
started at or below the root, each step moves up and stays at or below the root. -/
theorem newton_concave {f f' : ℝ → ℝ} (hd : ∀ v, HasDerivAt f (f' v) v) (hpos : ∀ v, 0 < f' v) (hanti : Antitone f')
    {v r : ℝ} (hr : f r = 0) (hv : v ≤ r) : v ≤ v - f v / f' v ∧ v - f v / f' v ≤ r := by
  have hm : StrictMono f := strictMono_of_deriv_pos fun v => by rw [(hd v).deriv]; exact hpos v
  have h0 : f v ≤ 0 := by rw [← hr]; exact hm.monotone hv
  refine ⟨by have := div_nonpos_of_nonpos_of_nonneg h0 (hpos v).le; linarith, ?_⟩
  rcases hv.eq_or_lt with rfl | hlt
  · simp [hr]
  · obtain ⟨z, hz, he⟩ := exists_hasDerivAt_eq_slope f f' hlt
      (fun x _ => (hd x).continuousAt.continuousWithinAt) (fun x _ => hd x)
    rw [hr, zero_sub, eq_div_iff (by linarith)] at he
    have h1 : f' z * (r - v) ≤ f' v * (r - v) := mul_le_mul_of_nonneg_right (hanti hz.1.le) (by linarith)
    have h2 : -f v / f' v ≤ r - v := by rw [div_le_iff₀ (hpos v)]; linarith
    rw [neg_div] at h2; linarith

lemma Y_mono {k : ℝ} (hk : 0 < k) : Monotone (Y k) := fun a b hab => by
  have h : exp (k * a) ≤ exp (k * b) := exp_le_exp.mpr (by gcongr)
  have := exp_pos (k * a); have := exp_pos (k * b)
  rw [Y, Y, div_le_div_iff₀ (by positivity) (by positivity)]; nlinarith

/-- `ln eta_hat` has slope `1/(2F)`, `ln rem_hat` has slope `−1/F`; `F` grows with `y`, so the first falls with `v` and
the second, run backwards in `v`, falls too: `newton_concave` applies to both. -/
theorem log_slopes (v : ℝ) :
    HasDerivAt (fun v => log (early v)) (1 / (2 * F (7 / 6) (Y 3 v))) v ∧
      HasDerivAt (fun u => log (late (-u))) (1 / F (4 / 3) (Y (-3) (-v))) v ∧
      Antitone (fun v => 1 / (2 * F (7 / 6) (Y 3 v))) ∧ Antitone (fun u => 1 / F (4 / 3) (Y (-3) (-u))) := by
  have hF : ∀ {c k : ℝ} (w : ℝ), 1 / 2 ≤ c → 1 ≤ F c (Y k w) := fun {c k} w hc =>
    (F_mono hc (Y_mem k w).1.le le_rfl (Y_mem k w).2).1
  have e1 := exp_pos (1 / 2 * v)
  have s1 : ∀ w : ℝ, 0 < √(1 + exp w) := fun w => sqrt_pos.mpr (by have := exp_pos w; positivity)
  refine ⟨?_, ?_, fun a b hab => ?_, fun a b hab => ?_⟩
  · have f1 := hF (k := 3) v (by norm_num : (1 : ℝ) / 2 ≤ 7 / 6)
    have hp : early v ≠ 0 := by unfold early; have := s1 (3 * v); positivity
    refine ((early_deriv v).log hp).congr_deriv ?_
    have := s1 (-3 * v); have := exp_pos (3 / 2 * v); have := exp_pos (-v)
    rw [early, rate, root_flip, show exp (1 / 2 * v) = exp (-v) * exp (3 / 2 * v) by rw [← exp_add]; ring_nf]
    field_simp
  · have f1 := hF (k := -3) (-v) (by norm_num : (1 : ℝ) / 2 ≤ 4 / 3)
    have := s1 (-3 * -v); have := exp_pos (- -v)
    have hp : late (-v) ≠ 0 := by unfold late; positivity
    refine (((late_deriv (-v)).comp v (hasDerivAt_neg v)).log hp).congr_deriv ?_
    simp only [Function.comp, late, rate]
    field_simp
  · have f1 := hF (k := 3) a (by norm_num : (1 : ℝ) / 2 ≤ 7 / 6)
    exact one_div_le_one_div_of_le (by positivity) (mul_le_mul_of_nonneg_left
      (F_mono (by norm_num) (Y_mem 3 a).1.le (Y_mono (by norm_num) hab) (Y_mem 3 b).2).2 (by norm_num))
  · have f1 := hF (k := -3) (-a) (by norm_num : (1 : ℝ) / 2 ≤ 4 / 3)
    have e : ∀ u, Y (-3) (-u) = Y 3 u := fun u => by unfold Y; ring_nf
    beta_reduce
    rw [e, e] at *
    exact one_div_le_one_div_of_le (by positivity)
      (F_mono (by norm_num) (Y_mem 3 a).1.le (Y_mono (by norm_num) hab) (Y_mem 3 b).2).2

end SRKitChecks.Conformal
