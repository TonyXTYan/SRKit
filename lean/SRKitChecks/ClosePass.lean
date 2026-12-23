/-
Copyright (c) 2026 Tony Yan.
-/
import SRKitChecks.Kepler
import Mathlib.LinearAlgebra.Lagrange

/-!
# Stepping through a close pass (SRKit `srkit-gravity/adaptive.rs`)

`System::advance` counts progress by `s` with `dt = ds/U` and leapfrogs in `s`. With `B` the binding energy, a step is

    drift  x += (h/2)/(½v² + B) v,    kick  v += (h/U(x)) a(x),    drift as the first.

* `on_orbit`: for two bodies every such step that leaves the clock's rate `½v² + B` positive (any step, if the orbit is bound) keeps the energy,
  the angular momentum (every alternating form of `x` and `v`) and the eccentricity vector exactly, so by `Kepler.conic` each point lies on the true orbit; only the time is in error.
* `leap_back`: the step as the code writes it for any number of bodies, with the massless bodies' `W` and the 1PN auxiliary
  velocity, is undone by a step of `−h`. That symmetry is why its error has only even powers of the substep.
* `pair_rate`: the rate given to `W` is that of `Ω`.
* `neville`, `extrapolate_exact`: the extrapolation formula, and that it removes those powers.

That the error of a symmetric scheme does run in even powers (Gragg), and the step-size control, are not proved here.
-/

namespace SRKitChecks.ClosePass

/-! ### Two bodies stay on their orbit -/

section Two
variable {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V]

/-- One leapfrog step of the relative motion, `U = k/r` per unit of reduced mass: the position after it, the velocity after it, and the
position half way -/
noncomputable def mid (B h : ℝ) (x v : V) : V := x + (h / 2 / (‖v‖ ^ 2 / 2 + B)) • v
noncomputable def kicked (k h : ℝ) (y v : V) : V := v + (h / (k / ‖y‖)) • (-(k / ‖y‖ ^ 3) • y)

variable {k B h : ℝ} {x v : V}

/-- `|x|²|v|² − (x·v)²`, the square of the angular momentum -/
noncomputable def gram (x v : V) : ℝ := ‖x‖ ^ 2 * ‖v‖ ^ 2 - (inner ℝ x v) ^ 2
lemma gram_left (c : ℝ) (x v : V) : gram (x + c • v) v = gram x v := by
  unfold gram
  rw [norm_add_sq_real, norm_smul, mul_pow, inner_smul_right, inner_add_left, real_inner_smul_left, real_inner_self_eq_norm_sq, Real.norm_eq_abs, sq_abs]
  ring
lemma gram_right (c : ℝ) (x v : V) : gram x (v + c • x) = gram x v := by
  unfold gram
  rw [norm_add_sq_real, norm_smul, mul_pow, inner_smul_right, inner_add_right, inner_smul_right, real_inner_self_eq_norm_sq, Real.norm_eq_abs, sq_abs,
    real_inner_comm x v]
  ring

/-- **Every point of the stepped path is on the exact orbit.** `k = G(m₁ + m₂)`; `hB` says that `B` is the binding energy of the
starting state. The last hypothesis says that the step is not so long that the clock's rate changes sign. -/
theorem on_orbit (hk : 0 < k) (hx : x ≠ 0) (hB : k / ‖x‖ = ‖v‖ ^ 2 / 2 + B) (hy : mid B h x v ≠ 0)
    (hW : 0 < ‖kicked k h (mid B h x v) v‖ ^ 2 / 2 + B) :
    let y := mid B h x v
    let v' := kicked k h y v
    let x' := mid B h y v'
    x' ≠ 0 ∧ k / ‖x'‖ = ‖v'‖ ^ 2 / 2 + B ∧
      (∀ L : V →ₗ[ℝ] V →ₗ[ℝ] ℝ, (∀ u, L u u = 0) → L x' v' = L x v) ∧
      ((‖v'‖ ^ 2 - k / ‖x'‖) • x' - (inner ℝ x' v' : ℝ) • v' = (‖v‖ ^ 2 - k / ‖x‖) • x - (inner ℝ x v : ℝ) • v) := by
  intro y v' x'
  have hr : 0 < ‖x‖ := norm_pos_iff.mpr hx
  have hρ : 0 < ‖y‖ := norm_pos_iff.mpr hy
  obtain ⟨w, hw⟩ : ∃ w, w = ‖v‖ ^ 2 / 2 + B := ⟨_, rfl⟩
  obtain ⟨w', hw'⟩ : ∃ w', w' = ‖v'‖ ^ 2 / 2 + B := ⟨_, rfl⟩
  have w0 : 0 < w := by rw [hw, ← hB]; positivity
  have w0' : 0 < w' := by rw [hw']; exact hW
  obtain ⟨c, hc⟩ : ∃ c, c = h / 2 / w := ⟨_, rfl⟩
  obtain ⟨c', hc'⟩ : ∃ c', c' = h / 2 / w' := ⟨_, rfl⟩
  obtain ⟨g, hg⟩ : ∃ g, g = h / ‖y‖ ^ 2 := ⟨_, rfl⟩
  have ey : y = x + c • v := by rw [hc, hw]; rfl
  have ev : v' = v - g • y := by
    simp only [v', kicked]; rw [smul_smul, sub_eq_add_neg, ← neg_smul, hg]; congr 2; field_simp
  have ex : x' = y + c' • v' := by rw [hc', hw']; rfl
  have hcw : c * w = h / 2 := by rw [hc]; field_simp
  have hcw' : c' * w' = h / 2 := by rw [hc']; field_simp
  have hgy : g * ‖y‖ ^ 2 = h := by rw [hg]; field_simp
  obtain ⟨s, hs⟩ : ∃ s : ℝ, s = inner ℝ y v := ⟨_, rfl⟩
  have vv : ‖v‖ ^ 2 = 2 * (w - B) := by rw [hw]; ring
  have vv' : ‖v'‖ ^ 2 = 2 * (w' - B) := by rw [hw']; ring
  have hxw : (w * ‖x‖) ^ 2 = k ^ 2 := by rw [hw, ← hB]; field_simp
  -- squared lengths and products in terms of those at the middle
  have x2 : ‖x‖ ^ 2 = ‖y‖ ^ 2 - 2 * c * s + c ^ 2 * (2 * (w - B)) := by
    have : x = y - c • v := by rw [ey]; abel
    rw [this, norm_sub_sq_real, norm_smul, mul_pow, inner_smul_right, vv, ← hs, Real.norm_eq_abs, sq_abs]; ring
  have wk : w' = w - g * s + g * h / 2 := by
    have : ‖v'‖ ^ 2 = ‖v‖ ^ 2 - 2 * (g * s) + g ^ 2 * ‖y‖ ^ 2 := by
      rw [ev, norm_sub_sq_real, norm_smul, mul_pow, inner_smul_right, real_inner_comm, ← hs, Real.norm_eq_abs, sq_abs]
    rw [vv, vv', show g ^ 2 * ‖y‖ ^ 2 = g * (g * ‖y‖ ^ 2) by ring, hgy] at this
    linarith
  have yv' : (inner ℝ y v' : ℝ) = s - h := by
    rw [ev, inner_sub_right, inner_smul_right, real_inner_self_eq_norm_sq, hgy, ← hs]
  have x2' : ‖x'‖ ^ 2 = ‖y‖ ^ 2 + 2 * c' * (s - h) + c' ^ 2 * (2 * (w' - B)) := by
    rw [ex, norm_add_sq_real, norm_smul, mul_pow, inner_smul_right, vv', yv', Real.norm_eq_abs, sq_abs]; ring
  -- the energy
  have en : (w' * ‖x'‖) ^ 2 = k ^ 2 := by
    have e1 : (w * ‖x‖) ^ 2 = w ^ 2 * ‖y‖ ^ 2 - 2 * (c * w) * w * s + (c * w) ^ 2 * (2 * (w - B)) := by rw [mul_pow, x2]; ring
    have e2 : (w' * ‖x'‖) ^ 2 = w' ^ 2 * ‖y‖ ^ 2 + 2 * (c' * w') * w' * (s - h) + (c' * w') ^ 2 * (2 * (w' - B)) := by rw [mul_pow, x2']; ring
    rw [hcw] at e1; rw [hcw'] at e2
    have e3 : w' * ‖y‖ ^ 2 = w * ‖y‖ ^ 2 - h * s + h ^ 2 / 2 := by
      rw [wk]; linear_combination (-s + h / 2) * hgy
    rw [e2, ← hxw, e1]
    linear_combination (w' + w) * e3 + h * (s - h / 2) * (wk - wk) - (0 : ℝ) * wk
  have en' : w' * ‖x'‖ = k := (sq_eq_sq₀ (by positivity) hk.le).mp en
  have hx' : 0 < ‖x'‖ := pos_of_mul_pos_right (by rw [en']; exact hk) w0'.le
  have eU' : k / ‖x'‖ = w' := by rw [← en']; field_simp
  refine ⟨norm_pos_iff.mp hx', by rw [eU', hw'], fun L hL => ?_, ?_⟩
  · have anti : ∀ a b, L a b = -L b a := fun a b => by
      have := hL (a + b)
      simp only [map_add, LinearMap.add_apply, hL, zero_add, add_zero] at this
      exact eq_neg_of_add_eq_zero_right this
    rw [ex, ev, ey]
    simp only [map_add, map_sub, map_smul, LinearMap.add_apply, LinearMap.sub_apply, LinearMap.smul_apply, hL, smul_zero, add_zero, zero_add]
    rw [anti v x]; simp only [smul_eq_mul]; ring
  · have xv : (inner ℝ x v : ℝ) = s - c * (2 * (w - B)) := by
      have : x = y - c • v := by rw [ey]; abel
      rw [this, inner_sub_left, real_inner_smul_left, real_inner_self_eq_norm_sq, vv, ← hs]
    have xv' : (inner ℝ x' v' : ℝ) = s - h + c' * (2 * (w' - B)) := by
      rw [ex, inner_add_left, real_inner_smul_left, real_inner_self_eq_norm_sq, vv', yv']
    have eU : k / ‖x‖ = w := by rw [hB, hw]
    have e3 : x = y - c • v := by rw [ey]; abel
    rw [eU', eU, xv, xv', vv, vv', ex, e3, ev]
    -- in the basis `y`, `v`
    match_scalars
    · linear_combination wk + g * hcw'
    · linear_combination -hcw' - hcw

/-- So the conic is the same one, `r + e·x = p` with the same `e` and `p`: the new point is on it. -/
theorem same_conic (hk : 0 < k) (hx : x ≠ 0) (hB : k / ‖x‖ = ‖v‖ ^ 2 / 2 + B) (hy : mid B h x v ≠ 0)
    (hW : 0 < ‖kicked k h (mid B h x v) v‖ ^ 2 / 2 + B) :
    let x' := mid B h (mid B h x v) (kicked k h (mid B h x v) v)
    let e := (1 / k) • ((‖v‖ ^ 2 - k / ‖x‖) • x - (inner ℝ x v : ℝ) • v)
    ‖x'‖ + inner ℝ e x' = ‖x‖ + inner ℝ e x := by
  intro x' e
  obtain ⟨h1, -, -, h4⟩ := on_orbit hk hx hB hy hW
  obtain ⟨-, a2⟩ := Kepler.conic hk.ne' hx (W := v)
  obtain ⟨-, b2⟩ := Kepler.conic hk.ne' h1 (W := kicked k h (mid B h x v) v)
  rw [h4] at b2
  have g : gram x' (kicked k h (mid B h x v) v) = gram x v := by
    have e1 : x' = mid B h x v + (h / 2 / (‖kicked k h (mid B h x v) v‖ ^ 2 / 2 + B)) • kicked k h (mid B h x v) v := rfl
    rw [e1, gram_left, kicked, smul_smul, gram_right, mid, gram_left]
  exact b2.trans ((congrArg (· / k) g).trans a2.symm)

end Two

/-! ### The step for any number of bodies -/

section Many
variable {E : Type*} [AddCommGroup E] [Module ℝ E]

/-- `State`: positions, velocities and auxiliary velocities of all the bodies, then `(t, W, B)` -/
@[ext] structure State (E : Type*) where
  (x v w : E) (t W B : ℝ)

/-- What `leap` calls: `T` the kinetic energy over the constant mass, `U = u·per_mass + Ω`, `a` the Newtonian accelerations and `p`
the 1PN ones, `G x v = ½ Σ v·∇Ω` and `q x v` the power of the 1PN force over the constant mass -/
structure Field (E : Type*) where
  (T : E → ℝ) (U : E → ℝ) (a : E → E) (p : E → E → E) (G q : E → E → ℝ)

variable (F : Field E)

noncomputable def drift (h : ℝ) (y : State E) : State E :=
  let δ := h / (F.T y.v + y.B + y.W)
  { y with x := y.x + δ • y.v, t := y.t + δ }
noncomputable def kick (h : ℝ) (y : State E) : State E :=
  let δ := h / F.U y.x
  let v₁ := y.v + (δ / 2) • (F.a y.x + F.p y.x y.w)
  let w' := y.w + δ • (F.a y.x + F.p y.x v₁)
  let v₂ := v₁ + (δ / 2) • (F.a y.x + F.p y.x w')
  { y with v := v₂, w := w', W := y.W + δ * (F.G y.x y.v + F.G y.x v₂), B := y.B - δ * F.q y.x v₁ }
/-- One substep -/
noncomputable def leap (h : ℝ) (y : State E) : State E := drift F (h / 2) (kick F h (drift F (h / 2) y))

lemma drift_back (h : ℝ) (y : State E) : drift F (-h) (drift F h y) = y := by
  ext <;> simp only [drift]
  · rw [neg_div]; module
  · ring
lemma kick_back (h : ℝ) (y : State E) : kick F (-h) (kick F h y) = y := by
  obtain ⟨x, v, w, t, W, B⟩ := y
  simp only [kick, neg_div]
  generalize h / F.U x = δ
  have e : ∀ c d : E, c + (δ / 2) • d + (-(δ / 2)) • d = c := fun c d => by module
  have e' : ∀ c d : E, c + δ • d + (-δ) • d = c := fun c d => by module
  simp only [e, e']
  ext <;> simp only
  · ring
  · ring

/-- **The step is symmetric**: one of `−h` takes it back exactly, whatever the forces. -/
theorem leap_back (h : ℝ) (y : State E) : leap F (-h) (leap F h y) = y := by
  unfold leap; rw [neg_div, drift_back, kick_back, drift_back]

/-- `field`: the rate of one softened pair's term `L/r` of `Ω` is `vᵢ·gᵢ + vⱼ·gⱼ` with the `gᵢ = −gⱼ` that the code adds up, so `W`, which
is given that rate, stays equal to `Ω` on the true path. -/
theorem pair_rate {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V] {x y : ℝ → V} {vx vy : V} {t ε L : ℝ}
    (hx : HasDerivAt x vx t) (hy : HasDerivAt y vy t) (h0 : 0 < ‖y t - x t‖ ^ 2 + ε ^ 2) :
    let r := √(‖y t - x t‖ ^ 2 + ε ^ 2)
    let g := (L * (1 / r / r ^ 2)) • (y t - x t)
    HasDerivAt (fun t => L * (1 / √(‖y t - x t‖ ^ 2 + ε ^ 2))) (inner ℝ vx g + inner ℝ vy (-g)) t := by
  intro r g
  have hr : 0 < r := Real.sqrt_pos.mpr h0
  have d := (((hy.fun_sub hx).norm_sq.add_const (ε ^ 2)).sqrt h0.ne').inv hr.ne'
  have d' := d.const_mul L
  simp only [one_div]
  refine d'.congr_deriv ?_
  simp only [g]
  rw [inner_neg_right, inner_smul_right, inner_smul_right, inner_sub_right, real_inner_comm vy (y t - x t), real_inner_comm vx (y t - x t)]
  change L * (-(2 * (inner ℝ vy (y t - x t) - inner ℝ vx (y t - x t)) / (2 * r)) / r ^ 2) = _
  field_simp
  ring

/-- The code joins the last drift of a substep to the first of the next: velocities, `W` and `B` stay as they are in a drift, so two
drifts are one. -/
theorem drift_drift (h h' : ℝ) (y : State E) : drift F h' (drift F h y) = drift F (h + h') y := by
  ext <;> simp only [drift]
  · rw [add_div]; module
  · ring

/-- Without 1PN terms the code has one kick, and `W` takes the velocity half way: the same thing. -/
theorem kick_newton (hp : ∀ x v, F.p x v = 0) (hG : ∀ x, IsLinearMap ℝ (F.G x)) (h : ℝ) (y : State E) :
    (kick F h y).v = y.v + (h / F.U y.x) • F.a y.x ∧
      (kick F h y).W = y.W + h / F.U y.x * (2 * F.G y.x (y.v + (1 / 2 : ℝ) • ((h / F.U y.x) • F.a y.x))) := by
  have e : (kick F h y).v = y.v + (h / F.U y.x) • F.a y.x := by simp only [kick, hp, add_zero]; module
  refine ⟨e, ?_⟩
  have : (kick F h y).W = y.W + h / F.U y.x * (F.G y.x y.v + F.G y.x (kick F h y).v) := rfl
  rw [this, e, (hG _).map_add, (hG _).map_add, (hG _).map_smul (1 / 2)]; simp only [smul_eq_mul]; ring

end Many

/-- **`per_mass`.** About the centre of mass, the two bodies' kinetic energy and `U`, divided by the reduced mass, are those of `on_orbit`, and
their relative acceleration is its kick. -/
theorem per_mass {V : Type*} [NormedAddCommGroup V] [InnerProductSpace ℝ V] {m₁ m₂ G r : ℝ} (h1 : 0 < m₁) (h2 : 0 < m₂) (hr : r ≠ 0) (hG : G ≠ 0)
    {v₁ v₂ : V} (hv : m₁ • v₁ + m₂ • v₂ = 0) :
    let c := G * (m₁ + m₂) / r / (G * m₁ * m₂ / r)
    (1 / 2 * m₁ * ‖v₁‖ ^ 2 + 1 / 2 * m₂ * ‖v₂‖ ^ 2) * c = ‖v₂ - v₁‖ ^ 2 / 2 ∧ G * m₁ * m₂ / r * c = G * (m₁ + m₂) / r := by
  intro c
  have hM : 0 < m₁ + m₂ := by positivity
  have hc : c = (m₁ + m₂) / (m₁ * m₂) := by simp only [c]; field_simp
  have e1 : v₁ = (-(m₂ / (m₁ + m₂))) • (v₂ - v₁) := by
    have : (m₁ + m₂) • v₁ = (-m₂) • (v₂ - v₁) := by
      have : m₁ • v₁ = -(m₂ • v₂) := eq_neg_of_add_eq_zero_left hv
      rw [add_smul, this]; module
    rw [neg_div', div_eq_inv_mul, mul_smul, ← this, smul_smul, inv_mul_cancel₀ hM.ne', one_smul]
  have e2 : v₂ = (m₁ / (m₁ + m₂)) • (v₂ - v₁) := by
    have : (m₁ + m₂) • v₂ = m₁ • (v₂ - v₁) := by
      have : m₂ • v₂ = -(m₁ • v₁) := eq_neg_of_add_eq_zero_right hv
      rw [add_smul, this]; module
    rw [div_eq_inv_mul, mul_smul, ← this, smul_smul, inv_mul_cancel₀ hM.ne', one_smul]
  have n1 : ‖v₁‖ ^ 2 = (m₂ / (m₁ + m₂)) ^ 2 * ‖v₂ - v₁‖ ^ 2 := by
    conv_lhs => rw [e1]
    rw [norm_smul, mul_pow, Real.norm_eq_abs, sq_abs, neg_sq]
  have n2 : ‖v₂‖ ^ 2 = (m₁ / (m₁ + m₂)) ^ 2 * ‖v₂ - v₁‖ ^ 2 := by
    conv_lhs => rw [e2]
    rw [norm_smul, mul_pow, Real.norm_eq_abs, sq_abs]
  refine ⟨?_, by rw [hc]; field_simp⟩
  rw [hc, n1, n2]; field_simp; ring

/-! ### Extrapolation -/

section Extrapolation
open Polynomial Lagrange Finset

variable {ι : Type*} [DecidableEq ι] {s : Finset ι} {n : ι → ℝ} {r : ι → ℝ}

/-- The estimate that uses the rows in `s`: the polynomial in `1/n²` through their results, at `1/n² = 0` -/
noncomputable def estimate (n r : ι → ℝ) (s : Finset ι) : ℝ := (interpolate s (fun i => 1 / n i ^ 2) r).eval 0

/-- **Aitken and Neville, as in the table**: `next = r + (r − a)/(q² − 1)`, `q = n_k/n_j`, with `r` the estimate that leaves out row `j` and `a`
the one that leaves out row `k`. -/
theorem neville (hn : ∀ i ∈ s, 0 < n i) (hi : Set.InjOn n s) {j k : ι} (hj : j ∈ s) (hk : k ∈ s) (hjk : j ≠ k) :
    let a := estimate n r (s.erase k)
    let r' := estimate n r (s.erase j)
    estimate n r s = r' + (r' - a) * (1 / ((n k / n j) * (n k / n j) - 1)) := by
  intro a r'
  have inj : Set.InjOn (fun i => 1 / n i ^ 2) s := fun p hp q hq h => by
    have hp' := hn p hp; have hq' := hn q hq
    have h : 1 / n p ^ 2 = 1 / n q ^ 2 := h
    rw [one_div, one_div, inv_inj] at h
    exact hi hp hq ((sq_eq_sq₀ hp'.le hq'.le).mp h)
  have nj := hn j hj; have nk := hn k hk
  have ne : n j ≠ n k := fun h => hjk (hi hj hk h)
  have ne2 : n k ^ 2 - n j ^ 2 ≠ 0 := fun h => ne ((sq_eq_sq₀ nj.le nk.le).mp (by linarith))
  have ne3 : n j ^ 2 - n k ^ 2 ≠ 0 := fun h => ne2 (by linarith)
  have ne4 : n k / n j * (n k / n j) - 1 ≠ 0 := fun h => ne2 (by field_simp at h; linarith)
  unfold estimate at *
  rw [interpolate_eq_add_interpolate_erase r inj hj hk hjk, eval_add, eval_mul, eval_mul]
  simp only [basisDivisor, eval_mul, eval_sub, eval_C, eval_X]
  change a * _ + r' * _ = _
  have d1 : 1 / n j ^ 2 - 1 / n k ^ 2 ≠ 0 := by
    rw [div_sub_div _ _ (by positivity) (by positivity)]; exact div_ne_zero (by simpa using ne2) (by positivity)
  have d2 : 1 / n k ^ 2 - 1 / n j ^ 2 ≠ 0 := fun h => d1 (by linarith)
  field_simp
  ring

/-- If the results were exactly a polynomial in `1/n²` of degree below the number of rows, the extrapolated value would be exact. -/
theorem extrapolate_exact (hn : ∀ i ∈ s, 0 < n i) (hi : Set.InjOn n s) (P : ℝ[X]) (hP : P.degree < s.card)
    (hr : ∀ i ∈ s, r i = P.eval (1 / n i ^ 2)) : estimate n r s = P.eval 0 := by
  have inj : Set.InjOn (fun i => 1 / n i ^ 2) s := fun p hp q hq h => by
    have hp' := hn p hp; have hq' := hn q hq
    have h : 1 / n p ^ 2 = 1 / n q ^ 2 := h
    rw [one_div, one_div, inv_inj] at h
    exact hi hp hq ((sq_eq_sq₀ hp'.le hq'.le).mp h)
  unfold estimate
  rw [← eq_interpolate_of_eval_eq r inj hP fun i h => (hr i h).symm]

end Extrapolation

end SRKitChecks.ClosePass
