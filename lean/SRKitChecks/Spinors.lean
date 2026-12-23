/-
Copyright (c) 2026 Tony Yan.
-/
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Arctan
import Mathlib.Analysis.SpecialFunctions.Arsinh
import Mathlib.Analysis.Complex.Basic

/-!
# SRKit's Lorentz transformations as 2 × 2 complex matrices (`lorentz.rs`)

As in the code, a transformation is four complex numbers `[[a, b], [c, d]]`. An event `(t, x, y, z)` is the
Hermitian matrix `X = [[t + z, x − iy], [x + iy, t − z]]`, whose determinant is the interval, and a
transformation of determinant 1 acts by `X ↦ A X A†`. A boost is `cosh(φ/2) + sinh(φ/2) n·σ`, a rotation
`cos(θ/2) − i sin(θ/2) n·σ`.
-/

namespace SRKitChecks.Spinors

open Real

/-- `(t, x, y, z)` -/
@[ext] structure Vec4 where
  (t x y z : ℝ)

/-- `Lorentz` -/
@[ext] structure M2 where
  (a b c d : ℂ)

namespace M2

/-- `then_after` -/
instance : Mul M2 := ⟨fun p q => ⟨p.a * q.a + p.b * q.c, p.a * q.b + p.b * q.d, p.c * q.a + p.d * q.c,
  p.c * q.b + p.d * q.d⟩⟩
instance : One M2 := ⟨⟨1, 0, 0, 1⟩⟩

@[simp] lemma mul_a (p q : M2) : (p * q).a = p.a * q.a + p.b * q.c := rfl
@[simp] lemma mul_b (p q : M2) : (p * q).b = p.a * q.b + p.b * q.d := rfl
@[simp] lemma mul_c (p q : M2) : (p * q).c = p.c * q.a + p.d * q.c := rfl
@[simp] lemma mul_d (p q : M2) : (p * q).d = p.c * q.b + p.d * q.d := rfl
@[simp] lemma one_a : (1 : M2).a = 1 := rfl
@[simp] lemma one_b : (1 : M2).b = 0 := rfl
@[simp] lemma one_c : (1 : M2).c = 0 := rfl
@[simp] lemma one_d : (1 : M2).d = 1 := rfl

lemma mul_assoc' (p q r : M2) : p * q * r = p * (q * r) := by ext1 <;> simp <;> ring
lemma one_mul' (p : M2) : 1 * p = p := by ext1 <;> simp
lemma mul_one' (p : M2) : p * 1 = p := by ext1 <;> simp

/-- conjugate transpose -/
def dag (p : M2) : M2 := ⟨star p.a, star p.c, star p.b, star p.d⟩
def det (p : M2) : ℂ := p.a * p.d - p.b * p.c
/-- `inverse`: the adjugate -/
def inv (p : M2) : M2 := ⟨p.d, -p.b, -p.c, p.a⟩

lemma dag_mul (p q : M2) : (p * q).dag = q.dag * p.dag := by ext1 <;> simp [dag] <;> ring
lemma dag_dag (p : M2) : p.dag.dag = p := by ext1 <;> simp [dag]
lemma det_mul (p q : M2) : (p * q).det = p.det * q.det := by simp only [det, mul_a, mul_b, mul_c, mul_d]; ring
lemma det_dag (p : M2) : p.dag.det = star p.det := by simp [det, dag]; ring
lemma inv_mul {p : M2} (h : p.det = 1) : p.inv * p = 1 := by
  rw [det] at h
  ext1 <;> simp only [inv, mul_a, mul_b, mul_c, mul_d, one_a, one_b, one_c, one_d] <;>
    first | ring1 | linear_combination h
lemma mul_inv {p : M2} (h : p.det = 1) : p * p.inv = 1 := by
  rw [det] at h
  ext1 <;> simp only [inv, mul_a, mul_b, mul_c, mul_d, one_a, one_b, one_c, one_d] <;>
    first | ring1 | linear_combination h

/-- `renormalized`: multiplying by `1/√det` makes the determinant 1. -/
theorem renormalized_det (p : M2) {k : ℂ} (hk : k ^ 2 * p.det = 1) :
    (⟨p.a * k, p.b * k, p.c * k, p.d * k⟩ : M2).det = 1 := by
  rw [← hk]; simp only [det]; ring

end M2
open M2

/-- The Hermitian matrix of an event. -/
def herm (v : Vec4) : M2 := ⟨⟨v.t + v.z, 0⟩, ⟨v.x, -v.y⟩, ⟨v.x, v.y⟩, ⟨v.t - v.z, 0⟩⟩

/-- The event read off a matrix, as at the end of `apply`. -/
noncomputable def read (Y : M2) : Vec4 := ⟨1 / 2 * (Y.a.re + Y.d.re), Y.b.re, -Y.b.im, 1 / 2 * (Y.a.re - Y.d.re)⟩

/-- `Lorentz::apply` -/
noncomputable def apply (A : M2) (v : Vec4) : Vec4 := read (A * herm v * A.dag)

lemma herm_dag (v : Vec4) : (herm v).dag = herm v := by
  ext1 <;> simp [herm, dag, Complex.ext_iff]

lemma read_herm (v : Vec4) : read (herm v) = v := by
  ext1 <;> simp only [read, herm] <;> ring

lemma herm_read {Y : M2} (h : Y.dag = Y) : herm (read Y) = Y := by
  have h1 := congrArg M2.a h
  have h2 := congrArg M2.c h
  have h3 := congrArg M2.d h
  simp only [dag, Complex.ext_iff, RCLike.star_def, Complex.conj_re, Complex.conj_im] at h1 h2 h3
  ext1 <;> simp only [herm, read, Complex.ext_iff] <;> constructor <;> first | trivial | rfl | linarith

/-- `apply` really is `X ↦ A X A†`. -/
theorem herm_apply (A : M2) (v : Vec4) : herm (apply A v) = A * herm v * A.dag :=
  herm_read (by rw [dag_mul, dag_mul, dag_dag, herm_dag, mul_assoc'])

/-- `then_after`: the product is one transformation after the other. -/
theorem apply_mul (A B : M2) (v : Vec4) : apply (A * B) v = apply A (apply B v) := by
  rw [apply, dag_mul, apply, herm_apply]; simp only [mul_assoc']

lemma apply_one (v : Vec4) : apply 1 v = v := by
  have : (1 : M2).dag = 1 := by ext1 <;> simp [dag]
  rw [apply, this, one_mul', mul_one', read_herm]

/-- `inverse` -/
theorem apply_inverse {A : M2} (hA : A.det = 1) (v : Vec4) : apply A.inv (apply A v) = v := by
  rw [← apply_mul, inv_mul hA, apply_one]

lemma det_herm (v : Vec4) :
    (herm v).det = ((v.t * v.t - v.x * v.x - v.y * v.y - v.z * v.z : ℝ) : ℂ) := by
  simp only [det, herm, Complex.ext_iff, Complex.sub_re, Complex.sub_im, Complex.mul_re, Complex.mul_im,
    Complex.ofReal_re, Complex.ofReal_im]
  constructor <;> ring

/-- Determinant 1 keeps the interval: these are Lorentz transformations. -/
theorem apply_interval {A : M2} (hA : A.det = 1) (v : Vec4) :
    let w := apply A v
    w.t * w.t - w.x * w.x - w.y * w.y - w.z * w.z = v.t * v.t - v.x * v.x - v.y * v.y - v.z * v.z := by
  intro w
  have h := det_herm w
  rw [herm_apply, det_mul, det_mul, det_dag, hA, det_herm] at h
  simp only [one_mul, star_one, mul_one] at h
  exact_mod_cast h.symm

/-! ### Boosts and rotations -/

/-- `p + q·σ` for real `p, q` -/
def real4 (p x y z : ℝ) : M2 := ⟨⟨p + z, 0⟩, ⟨x, -y⟩, ⟨x, y⟩, ⟨p - z, 0⟩⟩
/-- `p − i q·σ` for real `p, q`: the quaternion `(p, q)` -/
def quat4 (p x y z : ℝ) : M2 := ⟨⟨p, -z⟩, ⟨-y, -x⟩, ⟨y, -x⟩, ⟨p, z⟩⟩

/-- `Lorentz::boost` -/
noncomputable def boost (φ x y z : ℝ) : M2 :=
  real4 (cosh (1 / 2 * φ)) (sinh (1 / 2 * φ) * x) (sinh (1 / 2 * φ) * y) (sinh (1 / 2 * φ) * z)
/-- `Lorentz::rotation` -/
noncomputable def rotation (θ x y z : ℝ) : M2 :=
  quat4 (cos (1 / 2 * θ)) (sin (1 / 2 * θ) * x) (sin (1 / 2 * θ) * y) (sin (1 / 2 * θ) * z)

lemma det_quat4 (p x y z : ℝ) : (quat4 p x y z).det = ((p * p + x * x + y * y + z * z : ℝ) : ℂ) := by
  simp only [det, quat4, Complex.ext_iff, Complex.sub_re, Complex.sub_im, Complex.mul_re, Complex.mul_im,
    Complex.ofReal_re, Complex.ofReal_im]
  constructor <;> ring

/-- What a real `p + q·σ` does to an event. -/
lemma apply_real4 (p x y z : ℝ) (v : Vec4) :
    let N := p * p + x * x + y * y + z * z
    let D := p * p - x * x - y * y - z * z
    let s := x * v.x + y * v.y + z * v.z
    apply (real4 p x y z) v = ⟨N * v.t + 2 * p * s, D * v.x + 2 * (s + p * v.t) * x,
      D * v.y + 2 * (s + p * v.t) * y, D * v.z + 2 * (s + p * v.t) * z⟩ := by
  intro N D s
  ext1 <;>
  simp only [apply, read, real4, herm, dag, mul_a, mul_b, mul_c, mul_d, Complex.add_re, Complex.add_im,
    Complex.mul_re, Complex.mul_im, RCLike.star_def, Complex.conj_re, Complex.conj_im, N, D, s] <;> ring

/-- What a quaternion does to an event: `Quat::rotate`, `p + 2w (v × p) + 2 v × (v × p)`, once `w² + |v|² = 1`,
and nothing to the time. -/
theorem apply_quat4 {w x y z : ℝ} (h : w * w + x * x + y * y + z * z = 1) (v : Vec4) :
    let tx := 2 * (y * v.z - z * v.y)
    let t_y := 2 * (z * v.x - x * v.z)
    let tz := 2 * (x * v.y - y * v.x)
    apply (quat4 w x y z) v = ⟨v.t, v.x + tx * w + (y * tz - z * t_y), v.y + t_y * w + (z * tx - x * tz),
      v.z + tz * w + (x * t_y - y * tx)⟩ := by
  intro tx t_y tz
  ext1 <;>
  simp only [apply, read, quat4, herm, dag, mul_a, mul_b, mul_c, mul_d, Complex.add_re, Complex.add_im,
    Complex.mul_re, Complex.mul_im, RCLike.star_def, Complex.conj_re, Complex.conj_im, tx, t_y, tz]
  · linear_combination v.t * h
  · linear_combination v.x * h
  · linear_combination v.y * h
  · linear_combination v.z * h

/-- `Quat::then_after`: the quaternion product is the matrix product. -/
theorem quat_mul (w x y z w' x' y' z' : ℝ) :
    quat4 w x y z * quat4 w' x' y' z' =
      quat4 (w * w' - (x * x' + y * y' + z * z')) (x' * w + x * w' + (y * z' - z * y'))
        (y' * w + y * w' + (z * x' - x * z')) (z' * w + z * w' + (x * y' - y * x')) := by
  ext1 <;> simp only [quat4, mul_a, mul_b, mul_c, mul_d, Complex.ext_iff, Complex.add_re, Complex.add_im,
    Complex.mul_re, Complex.mul_im] <;> constructor <;> ring

/-- `Quat::inverse` -/
theorem quat_inverse (w x y z : ℝ) : (quat4 w x y z).inv = quat4 w (-x) (-y) (-z) := by
  ext1 <;> simp only [quat4, M2.inv, Complex.ext_iff, Complex.neg_re, Complex.neg_im] <;>
    constructor <;> simp

lemma half_sq (φ : ℝ) : cosh (1 / 2 * φ) * cosh (1 / 2 * φ) - sinh (1 / 2 * φ) * sinh (1 / 2 * φ) = 1 := by
  have := cosh_sq (1 / 2 * φ); linear_combination this
lemma cosh_half (φ : ℝ) :
    cosh φ = cosh (1 / 2 * φ) * cosh (1 / 2 * φ) + sinh (1 / 2 * φ) * sinh (1 / 2 * φ) := by
  rw [← cosh_add]; ring_nf
lemma sinh_half (φ : ℝ) : sinh φ = 2 * sinh (1 / 2 * φ) * cosh (1 / 2 * φ) := by
  rw [show φ = 1 / 2 * φ + 1 / 2 * φ by ring, sinh_add]; ring_nf

section
variable {x y z : ℝ} (hn : x * x + y * y + z * z = 1)
include hn

theorem det_boost (φ : ℝ) : (boost φ x y z).det = 1 := by
  have := det_herm ⟨cosh (1 / 2 * φ), sinh (1 / 2 * φ) * x, sinh (1 / 2 * φ) * y, sinh (1 / 2 * φ) * z⟩
  rw [boost, show real4 (cosh (1 / 2 * φ)) (sinh (1 / 2 * φ) * x) (sinh (1 / 2 * φ) * y) (sinh (1 / 2 * φ) * z) =
    herm ⟨cosh (1 / 2 * φ), sinh (1 / 2 * φ) * x, sinh (1 / 2 * φ) * y, sinh (1 / 2 * φ) * z⟩ from rfl, this]
  norm_cast
  linear_combination half_sq φ - sinh (1 / 2 * φ) * sinh (1 / 2 * φ) * hn

/-- **`Lorentz::boost` is the boost** that takes a body at rest to rapidity `φ` along `n = (x, y, z)`. -/
theorem apply_boost (φ : ℝ) (v : Vec4) :
    let s := x * v.x + y * v.y + z * v.z
    let k := (cosh φ - 1) * s + sinh φ * v.t
    apply (boost φ x y z) v = ⟨cosh φ * v.t + sinh φ * s, v.x + k * x, v.y + k * y, v.z + k * z⟩ := by
  intro s k
  have h := half_sq φ
  rw [boost, apply_real4]
  simp only [s, k, cosh_half φ, sinh_half φ]
  set c := cosh (1 / 2 * φ)
  set q := sinh (1 / 2 * φ)
  ext1 <;> simp only
  · linear_combination v.t * q * q * hn
  · linear_combination (v.x - (x * v.x + y * v.y + z * v.z) * x) * h - v.x * q * q * hn
  · linear_combination (v.y - (x * v.x + y * v.y + z * v.z) * y) * h - v.y * q * q * hn
  · linear_combination (v.z - (x * v.x + y * v.y + z * v.z) * z) * h - v.z * q * q * hn

/-- `from_rotation_vector`, `Lorentz::rotation`: the right-handed rotation by `θ` about `n` (Rodrigues). -/
theorem apply_rotation (θ : ℝ) (v : Vec4) :
    let s := x * v.x + y * v.y + z * v.z
    let k := (1 - cos θ) * s
    apply (rotation θ x y z) v = ⟨v.t, cos θ * v.x + sin θ * (y * v.z - z * v.y) + k * x,
      cos θ * v.y + sin θ * (z * v.x - x * v.z) + k * y,
      cos θ * v.z + sin θ * (x * v.y - y * v.x) + k * z⟩ := by
  intro s k
  have h := sin_sq_add_cos_sq (1 / 2 * θ)
  have hc : cos θ = cos (1 / 2 * θ) * cos (1 / 2 * θ) - sin (1 / 2 * θ) * sin (1 / 2 * θ) := by
    rw [← cos_add]; ring_nf
  have hs : sin θ = 2 * sin (1 / 2 * θ) * cos (1 / 2 * θ) := by rw [← sin_two_mul]; ring_nf
  rw [rotation, apply_quat4 (by linear_combination h + sin (1 / 2 * θ) * sin (1 / 2 * θ) * hn)]
  simp only [s, k, hc, hs]
  set c := cos (1 / 2 * θ)
  set q := sin (1 / 2 * θ)
  ext1 <;> simp only
  · linear_combination ((x * v.x + y * v.y + z * v.z) * x - v.x) * h - 2 * v.x * q * q * hn
  · linear_combination ((x * v.x + y * v.y + z * v.z) * y - v.y) * h - 2 * v.y * q * q * hn
  · linear_combination ((x * v.x + y * v.y + z * v.z) * z - v.z) * h - 2 * v.z * q * q * hn

/-- `B(w)² = cosh φ + sinh φ n·σ`, and a boost is Hermitian. -/
lemma boost_sq (φ : ℝ) : boost φ x y z * (boost φ x y z).dag =
    herm ⟨cosh φ, sinh φ * x, sinh φ * y, sinh φ * z⟩ := by
  rw [cosh_half φ, sinh_half φ]
  set c := cosh (1 / 2 * φ) with hc
  set q := sinh (1 / 2 * φ) with hq
  ext1 <;> simp only [boost, real4, herm, dag, mul_a, mul_b, mul_c, mul_d, Complex.ext_iff, Complex.add_re,
    Complex.add_im, Complex.mul_re, Complex.mul_im, RCLike.star_def, Complex.conj_re, Complex.conj_im, ← hc,
    ← hq] <;> constructor <;> first | ring1 | linear_combination q * q * hn

end

/-- A rest event of unit time: what `four_velocity` boosts. -/
def rest : Vec4 := ⟨1, 0, 0, 0⟩

lemma herm_four_velocity (A : M2) : herm (apply A rest) = A * A.dag := by
  rw [herm_apply]
  have : herm rest = 1 := by ext1 <;> simp [herm, rest, Complex.ext_iff]
  rw [this, mul_one']

/-! ### Every transformation is one boost after one rotation -/

/-- `split`: divide `A` by the boost with the same four-velocity and a rotation is left, `R R† = 1`,
`det R = 1`. The boost is found from the four-velocity `A A†` alone. -/
theorem split_spec {A : M2} (hA : A.det = 1) {φ x y z : ℝ} (hn : x * x + y * y + z * z = 1)
    (hu : apply A rest = ⟨cosh φ, sinh φ * x, sinh φ * y, sinh φ * z⟩) :
    let R := (boost φ x y z).inv * A
    A = boost φ x y z * R ∧ R * R.dag = 1 ∧ R.det = 1 := by
  intro R
  have hB := det_boost hn φ
  have e1 : A = boost φ x y z * R := by
    simp only [R]; rw [← mul_assoc', mul_inv hB, one_mul']
  refine ⟨e1, ?_, ?_⟩
  · have h1 : A * A.dag = boost φ x y z * (boost φ x y z).dag := by
      rw [← herm_four_velocity, hu, boost_sq hn]
    have h2 : (boost φ x y z).dag * (boost φ x y z).inv.dag = 1 := by
      rw [← dag_mul, inv_mul hB]; ext1 <;> simp [dag]
    simp only [R]
    calc _ = (boost φ x y z).inv * (A * A.dag) * (boost φ x y z).inv.dag := by
          rw [dag_mul]; simp only [mul_assoc']
      _ = ((boost φ x y z).inv * boost φ x y z) * ((boost φ x y z).dag * (boost φ x y z).inv.dag) := by
          rw [h1]; simp only [mul_assoc']
      _ = 1 := by rw [inv_mul hB, h2, one_mul']
  · simp only [R]
    rw [det_mul, hA, mul_one]
    simpa [det, M2.inv, mul_comm] using hB

/-- The rapidity the code takes: `asinh` of the length of the vector part. It exists because the four-velocity
has unit length and points to the future. -/
theorem split_rapidity {A : M2} (hA : A.det = 1) (ht : 0 < (apply A rest).t) :
    let u := apply A rest
    let s := √(u.x * u.x + u.y * u.y + u.z * u.z)
    cosh (arsinh s) = u.t ∧ sinh (arsinh s) = s := by
  intro u s
  refine ⟨?_, sinh_arsinh s⟩
  have h := apply_interval hA rest
  simp only [rest] at h
  have hs : s ^ 2 = u.x * u.x + u.y * u.y + u.z * u.z :=
    sq_sqrt (by nlinarith [mul_self_nonneg u.x, mul_self_nonneg u.y, mul_self_nonneg u.z])
  rw [cosh_arsinh, hs]
  rw [show 1 + (u.x * u.x + u.y * u.y + u.z * u.z) = u.t ^ 2 by
    have : u = apply A ⟨1, 0, 0, 0⟩ := rfl
    rw [← this] at h; linear_combination -h]
  exact sqrt_sq ht.le

/-! ### Two boosts: the Wigner rotation -/

/-- A Hermitian matrix `p + q·σ` with `p > 0` and determinant 1 is a boost, the one whose square is its square. -/
lemma real4_isBoost {p x y z φ nx ny nz : ℝ} (hp : 0 < p) (hd : p * p - x * x - y * y - z * z = 1)
    (h : real4 p x y z * (real4 p x y z).dag = herm ⟨cosh φ, sinh φ * nx, sinh φ * ny, sinh φ * nz⟩) :
    real4 p x y z = boost φ nx ny nz := by
  have ha := congrArg (fun m : M2 => m.a.re) h
  have hd' := congrArg (fun m : M2 => m.d.re) h
  have hc := congrArg (fun m : M2 => m.c.re) h
  have hc' := congrArg (fun m : M2 => m.c.im) h
  simp only [real4, herm, dag, mul_a, mul_b, mul_c, mul_d, Complex.add_re, Complex.add_im, Complex.mul_re,
    Complex.mul_im, RCLike.star_def, Complex.conj_re, Complex.conj_im] at ha hd' hc hc'
  have h1 := cosh_half φ
  have h2 := sinh_half φ
  have h3 := half_sq φ
  set c := cosh (1 / 2 * φ) with hcdef
  set q := sinh (1 / 2 * φ) with hqdef
  have hcpos : 0 < c := cosh_pos _
  have e1 : p = c := by
    have : p * p = c * c := by linarith
    nlinarith
  have e2 : x = q * nx := by
    have : c * x = c * (q * nx) := by linear_combination (1 / 2) * hc + (1 / 2) * nx * h2 - x * e1
    exact mul_left_cancel₀ hcpos.ne' this
  have e3 : y = q * ny := by
    have : c * y = c * (q * ny) := by linear_combination (1 / 2) * hc' + (1 / 2) * ny * h2 - y * e1
    exact mul_left_cancel₀ hcpos.ne' this
  have e4 : z = q * nz := by
    have : c * z = c * (q * nz) := by
      linear_combination (1 / 4) * ha - (1 / 4) * hd' + (1 / 2) * nz * h2 - z * e1
    exact mul_left_cancel₀ hcpos.ne' this
  rw [boost, ← hcdef, ← hqdef, ← e1, ← e2, ← e3, ← e4]

/-- The angle the code returns: `Ω = 2 atan2(S, C)`, with `C = cosh cosh + cos θ sinh sinh > 0` of the half rapidities
and `S = sin θ sinh sinh`. So `cos(Ω/2) = C/D`, `sin(Ω/2) = S/D`, `D = √(C² + S²)`. -/
lemma halfAngle {C S : ℝ} (hC : 0 < C) :
    let Ω := 2 * arctan (S / C)
    cos (1 / 2 * Ω) = C / √(C ^ 2 + S ^ 2) ∧ sin (1 / 2 * Ω) = S / √(C ^ 2 + S ^ 2) := by
  intro Ω
  have hD : 0 < √(C ^ 2 + S ^ 2) := sqrt_pos.mpr (by positivity)
  have e : √(1 + (S / C) ^ 2) = √(C ^ 2 + S ^ 2) / C := by
    rw [show 1 + (S / C) ^ 2 = (C ^ 2 + S ^ 2) / C ^ 2 by field_simp, sqrt_div (by positivity), sqrt_sq hC.le]
  rw [show 1 / 2 * Ω = arctan (S / C) by simp only [Ω]; ring, cos_arctan, sin_arctan, e]
  constructor <;> field_simp

/-- The algebra: `C + b·σ + i v·σ` is `(D + (C b + b × v)·σ/D)` times `(C + i v·σ)/D`, when `v` is a multiple of
the cross product of the two directions that make up `b`. -/
lemma polar_algebra {c₁ s₁ c₂ s₂ mx my mz nx ny nz D e : ℝ} :
    let ss := s₁ * s₂
    let C := c₁ * c₂ + (mx * nx + my * ny + mz * nz) * ss
    let bx := s₁ * c₂ * mx + c₁ * s₂ * nx
    let b_y := s₁ * c₂ * my + c₁ * s₂ * ny
    let bz := s₁ * c₂ * mz + c₁ * s₂ * nz
    let vx := ss * (my * nz - mz * ny)
    let vy := ss * (mz * nx - mx * nz)
    let vz := ss * (mx * ny - my * nx)
    e * D = 1 → e * e * (C * C + vx * vx + vy * vy + vz * vz) = 1 →
    real4 c₁ (s₁ * mx) (s₁ * my) (s₁ * mz) * real4 c₂ (s₂ * nx) (s₂ * ny) (s₂ * nz) =
      real4 D (e * (C * bx + (b_y * vz - bz * vy))) (e * (C * b_y + (bz * vx - bx * vz)))
          (e * (C * bz + (bx * vy - b_y * vx))) *
        quat4 (e * C) (-(e * vx)) (-(e * vy)) (-(e * vz)) := by
  intro ss C bx b_y bz vx vy vz h1 h2
  ext1 <;> simp only [real4, quat4, mul_a, mul_b, mul_c, mul_d, Complex.ext_iff, Complex.add_re, Complex.add_im,
    Complex.mul_re, Complex.mul_im] <;> constructor
  · linear_combination (-C) * h1 - bz * h2
  · linear_combination (-vz) * h1
  · linear_combination (-vy) * h1 - bx * h2
  · linear_combination (-vx) * h1 + b_y * h2
  · linear_combination vy * h1 - bx * h2
  · linear_combination (-vx) * h1 - b_y * h2
  · linear_combination (-C) * h1 + bz * h2
  · linear_combination vz * h1

lemma quat_unitary {w x y z : ℝ} (h : w * w + x * x + y * y + z * z = 1) :
    quat4 w x y z * (quat4 w x y z).dag = 1 := by
  ext1 <;> simp only [quat4, dag, mul_a, mul_b, mul_c, mul_d, one_a, one_b, one_c, one_d, Complex.ext_iff,
    Complex.add_re, Complex.add_im, Complex.mul_re, Complex.mul_im, RCLike.star_def, Complex.conj_re,
    Complex.conj_im, Complex.one_re, Complex.one_im, Complex.zero_re, Complex.zero_im] <;> constructor <;>
    first | ring1 | linear_combination h

/-- **`wigner`, `wigner_angle`: `B(φ₁, m) B(φ₂, n) = B(w₁₂) R`.** `R` is the rotation by `−Ω` about `m × n`, with
`tan(Ω/2) = S/C`, and `w₁₂` is the boost whose four-velocity is that of the product: the kit's closed forms,
sign included. (`σ` is the length `sin θ` of `m × n`, `(i, j, k)` its direction.) -/
theorem wigner_eq {φ₁ φ₂ mx my mz nx ny nz σ i j k φ wx wy wz : ℝ}
    (hm : mx * mx + my * my + mz * mz = 1) (hn : nx * nx + ny * ny + nz * nz = 1)
    (hi : my * nz - mz * ny = σ * i) (hj : mz * nx - mx * nz = σ * j) (hk : mx * ny - my * nx = σ * k)
    (hijk : i * i + j * j + k * k = 1)
    (hu : apply (boost φ₁ mx my mz * boost φ₂ nx ny nz) rest =
      ⟨cosh φ, sinh φ * wx, sinh φ * wy, sinh φ * wz⟩) :
    let ss := sinh (1 / 2 * φ₁) * sinh (1 / 2 * φ₂)
    let C := cosh (1 / 2 * φ₁) * cosh (1 / 2 * φ₂) + (mx * nx + my * ny + mz * nz) * ss
    let Ω := 2 * arctan (σ * ss / C)
    0 < C → boost φ₁ mx my mz * boost φ₂ nx ny nz = boost φ wx wy wz * rotation (-Ω) i j k := by
  intro ss C Ω hC
  obtain ⟨hc', hs'⟩ := halfAngle (S := σ * ss) hC
  set D := √(C ^ 2 + (σ * ss) ^ 2) with hDdef
  have hD : 0 < D := sqrt_pos.mpr (by positivity)
  have hD2 : D ^ 2 = C ^ 2 + (σ * ss) ^ 2 := sq_sqrt (by positivity)
  have hc : cos (1 / 2 * -Ω) = 1 / D * C := by
    rw [show 1 / 2 * -Ω = -(1 / 2 * Ω) by ring, cos_neg]; exact hc'.trans (by ring)
  have hs : sin (1 / 2 * -Ω) = -(1 / D * (σ * ss)) := by
    rw [show 1 / 2 * -Ω = -(1 / 2 * Ω) by ring, sin_neg]; exact congrArg Neg.neg (hs'.trans (by ring))
  have h1 : 1 / D * D = 1 := by field_simp
  have hv : (ss * (my * nz - mz * ny)) * (ss * (my * nz - mz * ny)) +
      (ss * (mz * nx - mx * nz)) * (ss * (mz * nx - mx * nz)) +
      (ss * (mx * ny - my * nx)) * (ss * (mx * ny - my * nx)) = (σ * ss) ^ 2 := by
    rw [hi, hj, hk]; linear_combination (σ * ss) ^ 2 * hijk
  have h2 : 1 / D * (1 / D) * (C * C + (ss * (my * nz - mz * ny)) * (ss * (my * nz - mz * ny)) +
      (ss * (mz * nx - mx * nz)) * (ss * (mz * nx - mx * nz)) +
      (ss * (mx * ny - my * nx)) * (ss * (mx * ny - my * nx))) = 1 := by
    rw [show C * C + (ss * (my * nz - mz * ny)) * (ss * (my * nz - mz * ny)) +
      (ss * (mz * nx - mx * nz)) * (ss * (mz * nx - mx * nz)) +
      (ss * (mx * ny - my * nx)) * (ss * (mx * ny - my * nx)) = D ^ 2 by linear_combination hv - hD2]
    field_simp
  have key := polar_algebra (c₁ := cosh (1 / 2 * φ₁)) (s₁ := sinh (1 / 2 * φ₁)) (c₂ := cosh (1 / 2 * φ₂))
    (s₂ := sinh (1 / 2 * φ₂)) (mx := mx) (my := my) (mz := mz) (nx := nx) (ny := ny) (nz := nz) h1 h2
  have hR : rotation (-Ω) i j k = quat4 (1 / D * C) (-(1 / D * (ss * (my * nz - mz * ny))))
      (-(1 / D * (ss * (mz * nx - mx * nz)))) (-(1 / D * (ss * (mx * ny - my * nx)))) := by
    rw [rotation, hc, hs, hi, hj, hk]; congr 1 <;> ring
  rw [← hR] at key
  -- name the Hermitian factor
  obtain ⟨p, x, y, z, hp, hH⟩ : ∃ p x y z : ℝ, 0 < p ∧
      boost φ₁ mx my mz * boost φ₂ nx ny nz = real4 p x y z * rotation (-Ω) i j k := ⟨D, _, _, _, hD, key⟩
  have hunit : cos (1 / 2 * -Ω) * cos (1 / 2 * -Ω) + (sin (1 / 2 * -Ω) * i) * (sin (1 / 2 * -Ω) * i) +
      (sin (1 / 2 * -Ω) * j) * (sin (1 / 2 * -Ω) * j) + (sin (1 / 2 * -Ω) * k) * (sin (1 / 2 * -Ω) * k) = 1 := by
    linear_combination sin_sq_add_cos_sq (1 / 2 * -Ω) + sin (1 / 2 * -Ω) * sin (1 / 2 * -Ω) * hijk
  have hRR : rotation (-Ω) i j k * (rotation (-Ω) i j k).dag = 1 := quat_unitary hunit
  have hRd : (rotation (-Ω) i j k).det = 1 := by rw [rotation, det_quat4, hunit]; simp
  have hdet : p * p - x * x - y * y - z * z = 1 := by
    have h3 := congrArg det hH
    rw [det_mul, det_mul, det_boost hm, det_boost hn, hRd, mul_one, mul_one,
      show real4 p x y z = herm ⟨p, x, y, z⟩ from rfl, det_herm] at h3
    exact_mod_cast h3.symm
  have hsq : real4 p x y z * (real4 p x y z).dag = herm ⟨cosh φ, sinh φ * wx, sinh φ * wy, sinh φ * wz⟩ := by
    rw [← hu, herm_four_velocity, hH, dag_mul]
    calc _ = real4 p x y z * (1 * (real4 p x y z).dag) := by rw [one_mul']
      _ = _ := by rw [← hRR]; simp only [mul_assoc']
  rw [hH, real4_isBoost hp hdet hsq]

/-- `C > 0`, whatever the angle between the boosts: the code's `atan2` never leaves the right half-plane. -/
theorem wigner_C_pos {φ₁ φ₂ c : ℝ} (h1 : 0 ≤ φ₁) (h2 : 0 ≤ φ₂) (hc : -1 ≤ c) :
    0 < cosh (1 / 2 * φ₁) * cosh (1 / 2 * φ₂) + c * (sinh (1 / 2 * φ₁) * sinh (1 / 2 * φ₂)) := by
  have a1 := sinh_nonneg_iff.mpr (show 0 ≤ 1 / 2 * φ₁ by linarith)
  have a2 := sinh_nonneg_iff.mpr (show 0 ≤ 1 / 2 * φ₂ by linarith)
  have b1 := sinh_lt_cosh (1 / 2 * φ₁)
  have b2 := sinh_lt_cosh (1 / 2 * φ₂)
  have := mul_nonneg a1 a2
  have := mul_lt_mul'' b1 b2 a1 a2
  nlinarith

/-- `then_after` on held parts (`Attitude::thrust`, `turn`, `to_world`): `(B₁ R)(B₂) = B₁ (R B₂ R⁻¹) R`, so a thrust
in body axes is a boost along the rotated direction, then `wigner`. -/
theorem thrust_eq {B₁ B₂ R : M2} (hR : R.det = 1) : B₁ * R * B₂ = B₁ * (R * B₂ * R.inv) * R := by
  have : R.inv * R = 1 := inv_mul hR
  calc _ = B₁ * (R * B₂ * (R.inv * R)) := by rw [this, mul_one']; simp only [mul_assoc']
    _ = _ := by simp only [mul_assoc']

/-- and `R B(φ, n) R⁻¹ = B(φ, R n)`. -/
theorem rotate_boost {w a b c φ x y z : ℝ} (h : w * w + a * a + b * b + c * c = 1) :
    let n := apply (quat4 w a b c) ⟨0, x, y, z⟩
    quat4 w a b c * boost φ x y z * (quat4 w a b c).inv = boost φ n.x n.y n.z := by
  intro n
  have hn : n = _ := apply_quat4 h ⟨0, x, y, z⟩
  rw [quat_inverse, hn]
  set C := cosh (1 / 2 * φ) with hC
  set S := sinh (1 / 2 * φ) with hS
  ext1 <;> simp only [boost, real4, quat4, mul_a, mul_b, mul_c, mul_d, Complex.ext_iff, Complex.add_re,
    Complex.add_im, Complex.mul_re, Complex.mul_im, ← hC, ← hS] <;> constructor
  · linear_combination (C + S * z) * h
  · ring
  · linear_combination S * x * h
  · linear_combination -S * y * h
  · linear_combination S * x * h
  · linear_combination S * y * h
  · linear_combination (C - S * z) * h
  · ring

end SRKitChecks.Spinors
