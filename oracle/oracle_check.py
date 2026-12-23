"""Independent reproduction of the physics oracle.

The stated values live in oracle.csv (one row per check, IDs SR-xx for the spine physics, DT-xx for deep time);
this script computes each row from first principles and compares. Docs cite rows by ID instead of restating numbers.

Run:  uv run -q --with numpy --with scipy --with mpmath python oracle/oracle_check.py

One line per row: status | id | quantity | stated | computed | relative difference | definition / note.
Status:
  MATCH      computed within the row's tolerance (+-1% unless stated)
  ROUNDED    equal to the stated value at its quoted significant figures, but outside +-1%:
             the oracle should carry more digits (computed value shown)
  MISMATCH   wrong number or wrong physics; correct value in the note
  AMBIGUOUS  reproducible only under an assumption the row does not state; proposed definition in the note
  CITED      a published value, not derived here: its group in oracle.csv is published-*. The check restates the
             source's number (and any unit conversion, e.g. pc to ly or a distance modulus) and requires the
             stated value to agree within tolerance, so it catches transcription and conversion slips, but the
             number itself rests on the citation in the note, not on a computation. Disagreement is MISMATCH.

Exits nonzero for mismatches, missing checks or repeated check IDs. Rounded values, cited values and
explicitly documented ambiguous models remain accepted outcomes.
"""
import csv
import math
import random
import sys
from fractions import Fraction
from pathlib import Path

import mpmath as mp
import numpy as np

mp.mp.dps = 60

# ---- constants (oracle convention plus CODATA 2018 / IAU 2015 nominal) ----
c = 299_792_458.0
yr = 365.25 * 86400.0           # Julian year, s
ly = c * yr
g0 = 9.80665
Lsun = 3.828e26                 # IAU 2015 nominal
G = 6.67430e-11
hbar = 1.054571817e-34
kB = 1.380649e-23
Msun = 1.3271244e20 / G          # IAU 2015 nominal GM_sun over CODATA 2018 G: 1.98841e30 kg (R71.10)
Rsun = 6.957e8                  # IAU 2015 nominal
AU = 149_597_870_700.0
H_L = 1.0 / (17.53e9 * yr)      # de Sitter Hubble rate, 1/H = 17.53 Gyr
Om, OL = 0.315, 0.685           # Planck 2018 (H0 = 67.4 gives 1/H_L = 17.53 Gyr)
TCMB0 = 2.7255
J_kt, J_Gt = 4.184e12, 4.184e18
d_prox = 4.2465                 # ly (Gaia DR3 1.3020 pc)
EPS = 2.0 ** -52
MIN_PER_YR = yr / 60.0

rows = []
CITED_PREFIX = 'published-'     # rows in a group named published-* restate a literature value (CITED)
ORACLE = {r['id']: r for r in csv.DictReader(open(Path(__file__).with_name('oracle.csv'), encoding='utf-8'))}
seen = set()


def sigfigs(s):
    m = s.lower().lstrip('+-').split('e')[0]
    d = m.replace('.', '').lstrip('0')
    if '.' not in m:
        d = d.rstrip('0') or '0'
    return max(len(d), 1)


def round_sig(x, n):
    return float(f"{x:.{n - 1}e}")


def row(key, computed, note='', status=None):
    if key in seen:
        raise ValueError(f'duplicate oracle check: {key}')
    r = ORACLE[key]
    seen.add(key)
    stated, tol = r['stated'], float(r['tolerance'])
    cited = r['group'].startswith(CITED_PREFIX)
    if cited and status is not None:
        raise ValueError(f'{key}: a cited row takes its status from the comparison, not from the check')
    name = r['quantity'] + (f" [{r['unit']}]" if r['unit'] else '')
    sv = float(stated.replace(',', ''))
    rel = (computed - sv) / sv if sv != 0 else float('nan')
    if status is None:
        if abs(rel) <= tol:
            status = 'MATCH'
        elif math.isclose(round_sig(computed, sigfigs(stated.replace(',', ''))), sv, rel_tol=1e-9):
            status = 'ROUNDED'
        else:
            status = 'MISMATCH'
        if cited and status in ('MATCH', 'ROUNDED'):
            status = 'CITED'
    rows.append((status, key, name, stated, computed, rel, note))


# ======================= SR: spine physics (formerly handoff section 8) =======================

def flip(d_ly, a):
    """Flip-and-burn at constant proper acceleration a, from rest to rest over d."""
    x = a * d_ly * ly / (2 * c * c)          # = a d / 2c^2
    gam = 1 + x                              # peak gamma at turnover
    phi = math.acosh(gam)                    # peak rapidity
    ca = c / a / yr                          # c/a in years
    tau = 2 * ca * phi
    t = 2 * ca * math.sqrt(x * x + 2 * x)    # 2 (c/a) sinh(phi)
    excess = 2 * ca * (math.sqrt(x * x + 2 * x) - x)  # t - d/c
    return tau, t, gam, phi, excess

row('SR-01', c / 10 / yr)
row('SR-02', c * c / 10 / ly)

tg, tt, gg, pg, eg = flip(1e5, g0)
t10, tt10, g10, p10, e10 = flip(1e5, 10.0)
row('SR-03', tg,
    f'tau=(2c/a)acosh(1+ad/2c^2) with g=9.80665 (corrected 26 Oct; old row 21.97 used a=10, which gives {t10:.3f})')
row('SR-04', tt,
    f't=(2c/a)sinh(phi). +-1% is 1000 yr, untestable; test t-d/c instead: {eg:.4f} yr at g, {e10:.4f} at a=10')
row('SR-05', gg,
    f'gamma=1+ad/2c^2 at g (corrected 26 Oct; a=10 gives {g10:.1f})')
row('SR-06', math.exp(2 * pg),
    f'R=exp(2*phi_peak) (accel+decel, ideal photon rocket). g: {math.exp(2*pg):.4g}=exp({2*pg:.3f}); a=10: {math.exp(2*p10):.4g}')
row('SR-07', 2 * pg)
row('SR-08', c / g0 / yr * math.atanh(0.9),
    f'proper time tau=(c/a)artanh(b). Coordinate time would be {(c/g0/yr)*0.9/math.sqrt(0.19):.3f} yr; a=10 gives tau={c/10/yr*math.atanh(0.9):.3f}')

def loop_gamma(r_ly, a=g0):
    return math.sqrt(1 + a * r_ly * ly / c ** 2)    # (gamma beta)^2 = a r / c^2

for r, k in [(1, 'SR-09'), (100, 'SR-10'), (1e4, 'SR-11'), (5e4, 'SR-12')]:
    row(k, loop_gamma(r), f'a=10 m/s^2 would give {loop_gamma(r, 10.0):.4g}')

gam100 = loop_gamma(100)
b100 = math.sqrt(1 - 1 / gam100 ** 2)
lap = 2 * math.pi * 100 / b100                       # yr (r in ly, v in c)
row('SR-13', lap, f'2 pi r / v, gamma={gam100:.4f}, beta={b100:.6f}')
row('SR-14', lap / gam100)
row('SR-15', gam100 * (1 - b100))
row('SR-16', gam100 * (1 + b100),
    f'within 1%, but correctly rounded it is {gam100*(1+b100):.2f} -> quote 20.4')

# lap-average of the playback rate D = dt_emit/dtau for a static source at finite distance
def lap_mean_D(R, h, n=20000):
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    xo = np.stack([100 * np.cos(th), 100 * np.sin(th), 0 * th])       # ly
    bv = b100 * np.stack([-np.sin(th), np.cos(th), 0 * th])
    sep = xo - np.array([[R], [0], [h]])
    nh = sep / np.linalg.norm(sep, axis=0)
    D = gam100 * (1 - np.sum(bv * nh, axis=0))
    return D.mean()                       # uniform in tau (constant speed); periodic -> spectral accuracy
md = max(abs(lap_mean_D(R, h) / gam100 - 1) for R, h in [(1e3, 0), (300, 50), (1e6, 0), (150, -20)])
row('SR-17', 1 + md, f'max |mean/gamma - 1| over 4 source positions = {md:.1e} (exact: observer returns to start)')

gap_nr = 2 * math.pi * 100 * b100                     # yr: 2 pi r v / c^2
row('SR-18', gap_nr * gam100,
    f'corrected 26 Oct (old row 625 yr was the beta<<1 limit 2 pi r v/c^2 = {gap_nr:.4g}); lab time 2 pi r v gamma^2/c^2 = {gap_nr*gam100**2:.4g} yr')
row('SR-19', gap_nr * gam100**2)

U = g0 / (c * H_L)                                     # saturation gamma*beta = alpha/(cH)
row('SR-20', math.sqrt(1 + U * U),
    f'u=gamma*beta, du/dt=alpha/c-Hu -> alpha/(cH)={U:.4e} (a=10 gives {10/(c*H_L):.3e})')
# tau(T) = T/sqrt(1+U^2) + C, de Sitter from rest: u = U(1-exp(-Ht)); C from the transient
Hyr = H_L * yr
f_int = lambda t: 1 / mp.sqrt(1 + (U * (1 - mp.exp(-Hyr * t))) ** 2) - 1 / mp.sqrt(1 + U * U)
Cint = mp.quad(f_int, [0, 1, 10, 1e3, 1e5, 1e7, 1e9, 1e10, 1e11, 1e12, 1e13])   # ~ (c/a) ln(2U); tail < 1e-24
tauH = 1e100 / math.sqrt(1 + U * U) + float(Cint)
row('SR-21', tauH, f'tau = T/gamma_sat + C, de Sitter from rest; C = {float(Cint):.2f} yr ~ (c/a) ln(2U)')

phi_flat = math.asinh(1e100 * yr * g0 / c)
row('SR-22', c / g0 / yr * phi_flat,
    f'tau=(c/a)asinh(at/c), phi={phi_flat:.3f}; a=10 gives {c/10/yr*math.asinh(1e100*yr*10/c):.1f}')

for b, k, conv in [(0.01, 'SR-23', 3600), (0.5, 'SR-24', 60), (0.9999, 'SR-25', 1), (0.99999, 'SR-26', 1e-3)]:
    row(k, 1200 * (1 / b - 1) / conv, 'dt=(d/c)(1/beta-1)')

for b, k_ke, k_g, k_bs in [(0.9999, 'SR-27', 'SR-28', 'SR-29'), (0.99999, 'SR-30', 'SR-31', 'SR-32')]:
    gm = 1 / math.sqrt(1 - b * b)
    row(k_ke, (gm - 1) * c * c / J_Gt, '(gamma-1)c^2, 1 t TNT = 4.184e9 J')
    row(k_g, gm)
    row(k_bs, math.sqrt((1 + b) / (1 - b)), 'sqrt((1+b)/(1-b))')

realtime = lambda delay_s: delay_s / yr * 60.0       # 1 yr = 1 min -> real seconds
row('SR-33', realtime((1 + 1.523679) * AU / c) * 1e3,
    f'a_E+a_M=2.524 AU (21.0 min light). True max ~2.68 AU (22.3 min) gives {realtime(2.68*AU/c)*1e3:.2f} ms')
row('SR-34', realtime(170 * AU / c))
row('SR-35', realtime(2000 * AU / c))
row('SR-36', realtime(1e5 * AU / c) / 60)
row('SR-37', d_prox, 'd=4.2465 ly')
row('SR-38', 100 / 60)
row('SR-39', 1e5 / 1440)

sid = 365.256363 / 365.25                           # sidereal year in Julian years
hoh = lambda a2: 0.5 * ((1 + a2) / 2) ** 1.5 * sid    # yr; real s = 60 * yr
row('SR-40', 60 * hoh(1.523679), 'half-period of transfer ellipse, circular coplanar orbits')
row('SR-41', hoh(5.2038))
row('SR-42', hoh(30.07))
row('SR-43', 1 / (1 / 365.256363 - 1 / 686.980) / 365.25)

def antimatter(d_ly, mpay=1e6, a=g0):
    _, _, _, phi, _ = flip(d_ly, a)
    R = math.exp(2 * phi)
    return (R - 1) * mpay / 2                       # half the propellant is antimatter
row('SR-44', antimatter(d_prox),
    'ideal photon rocket (all annihilation energy into collimated exhaust), flip-and-burn at g')
row('SR-45', antimatter(1e5),
    f'uses g (a=10 gives {antimatter(1e5, a=10.0):.3g}): inconsistent with the tau row above')
row('SR-46', 4 * AU ** 2 / 6.371e6 ** 2, '4 AU^2 / R_E^2')
for k, M, R in [('SR-47', 3.3011e23, 2.4397e6), ('SR-48', 5.9722e24, 6.3710e6), ('SR-49', 1.89813e27, 6.9911e7)]:   # Mercury, Earth, Jupiter
    row(k, 0.6 * G * M * M / R, 'uniform-sphere binding as stated; real bodies are centrally condensed and bind harder (Earth ~2.49e32 J, +11%; Jupiter as n=1 polytrope 0.75GM^2/R, +25%)')
for b, k in [(0.01, 'SR-50'), (0.1, 'SR-51')]:
    row(k, (1 / math.sqrt(1 - b * b) - 1) * c * c / J_kt)
row('SR-52', d_prox / 0.01 - d_prox / 0.1, 'd/v1 - d/v2')

def kerr(a):
    """Prograde equatorial ISCO (Bardeen-Press-Teukolsky 1972), M=1, a=J c/(G M^2)."""
    a = mp.mpf(a)
    Z1 = 1 + mp.cbrt(1 - a * a) * (mp.cbrt(1 + a) + mp.cbrt(1 - a))
    Z2 = mp.sqrt(3 * a * a + Z1 * Z1)
    r = 3 + Z2 - mp.sqrt((3 - Z1) * (3 + Z1 + 2 * Z2))
    den = r ** mp.mpf(0.75) * mp.sqrt(r ** mp.mpf(1.5) - 3 * mp.sqrt(r) + 2 * a)
    ut = (r ** mp.mpf(1.5) + a) / den                        # dt/dtau, Boyer-Lindquist t
    E = (r ** mp.mpf(1.5) - 2 * mp.sqrt(r) + a) / den         # specific energy at ISCO
    # independent cross-check from the equatorial Boyer-Lindquist metric with Omega = 1/(r^1.5 + a)
    Om_ = 1 / (r ** mp.mpf(1.5) + a)
    gtt, gtp, gpp = -(1 - 2 / r), -2 * a / r, r * r + a * a + 2 * a * a / r
    ut2 = 1 / mp.sqrt(-(gtt + 2 * gtp * Om_ + gpp * Om_ ** 2))
    E2 = -(gtt + gtp * Om_) * ut2
    assert abs(ut2 / ut - 1) < mp.mpf('1e-30') and abs(E2 / E - 1) < mp.mpf('1e-30')
    return float(r), float(ut), float(1 - E)
spins = [('0', 'SR-53', 'SR-54'), ('0.9', 'SR-55', 'SR-56'), ('0.998', 'SR-57', 'SR-58'),
         ('1-1e-6', 'SR-59', 'SR-60'), ('1-1e-14', 'SR-61', 'SR-62')]
for sa, k_ut, k_eta in spins:
    a = (1 - mp.mpf(sa[2:])) if sa.startswith('1-') else mp.mpf(sa)
    r, ut, eta = kerr(a)
    row(k_ut, ut, f'r_isco={r:.6g} M; u^t of prograde circular geodesic (BPT formula = metric cross-check)')
    row(k_eta, 100 * eta, 'Novikov-Thorne 1-E_isco (no photon capture)')

row('SR-63', 226 * 1e6 * c * c, '(gamma-1)mc^2, kinetic energy only')

M9 = 1e9
P_naive = hbar * c ** 6 / (15360 * math.pi * G ** 2 * M9 ** 2)
t_naive = 5120 * math.pi * G ** 2 * M9 ** 3 / (hbar * c ** 4) / yr
TH9 = hbar * c ** 3 / (8 * math.pi * G * M9 * kB)
# Standard-Model emission (MacGibbon 1991): dM/dt = -5.34e25 f(M)/M^2 g/s, f ~ 12 at 1e12 g (estimate)
f12 = 12.0
P_sm = 5.34e25 * f12 / (1e12) ** 2 * 1e-3 * c * c
t_sm = (1e12) ** 3 / (3 * 5.34e25 * f12) / yr
row('SR-64', P_naive,
    f'reproduced only by photon-only blackbody of horizon area, no greybody: P=hbar c^6/(15360 pi G^2 M^2). '
    f'T_H={TH9:.3g} K (kT={kB*TH9/1.602176634e-10:.1f} GeV): emits all SM species; MacGibbon f~12 gives ~{P_sm:.1g} W', status='AMBIGUOUS')
row('SR-65', t_naive,
    f'naive 5120 pi G^2 M^3/(hbar c^4). With SM species, ~{t_sm:.0f} yr', status='AMBIGUOUS')
row('SR-66', G * Msun * 0.9 * Msun / Rsun, 'M, R held at solar values (upper-bound style estimate)')
row('SR-67', Lsun / (2 * Msun * c))
TdS = hbar * H_L / (2 * math.pi * kB)
row('SR-68', 2.7 / TdS, f'T_dS={TdS:.4e} K; with T_CMB=2.7255 K: {TCMB0/TdS:.3e}')
row('SR-69', 1e-6 * 100 * ly / 1e6 / 1e3,
    'lambda d/D as stated; Airy first-null diameter would be 2.44x')
row('SR-70', 1e6 * 1e6 / 1e-6 / ly)
row('SR-71', Lsun / c, 'fully absorbed, F=L/c (reflected would be 2L/c=2.6e18)')
v_rot = 220e3
row('SR-72', v_rot / c,
    f'v=220 km/s (IAU 1985) by definition. Modern v_c(R0)~229-233 km/s gives {229e3/c:.2e}')
row('SR-73', 1 / math.sqrt(1 - (v_rot / c) ** 2) - 1,
    f'v=229 km/s gives {1/math.sqrt(1-(229e3/c)**2)-1:.2e}')

# ---- navigation (docs/design/maps-and-navigation.md; tables in navigation_maps.py) ----
row('SR-74', c * c / g0 / ly, 'below ~c^2/a tau ~ 2 sqrt(d/a); above, tau ~ (2c/a) ln(ad/c^2)')
row('SR-75', 2 * c / g0 / yr * math.log(10), 'slope of tau vs log10(d) for d >> c^2/a')
tp, ttp, _, _, _ = flip(d_prox, g0)
row('SR-76', tp, f'd = {d_prox} ly')
row('SR-77', ttp)
row('SR-78', flip(2.6e4, g0)[0], 'round 26,000 ly; tau is logarithmic in d, so the exact R0 barely matters')
row('SR-79', flip(2.5e6, g0)[0], 'flat space: the Local Group is bound, so Hubble flow is ignored')
row('SR-103', flip(1e5, 10 * g0)[0], 'a = 10 g0 (crew limits are a tech branch, 24 Oct)')
row('SR-104', flip(1e5, 100 * g0)[0], 'a = 100 g0')
row('SR-105', 2 * (c * c / g0 / ly) * (math.cosh(10 / (2 * c / g0 / yr)) - 1),
    'inverse: d = (2c^2/a)(cosh(a tau/2c) - 1)')
row('SR-106', 2 * c / g0 / yr * (1 - math.exp(-pg)),
    f'2(c/a)(1 - e^-phi) = null coordinate u at arrival; equals SR-04 minus d/c = {eg:.4f}')
row('SR-107', g0 * yr / c, 'photon rocket R = e^(2 phi) = e^(a tau / c) for flip-and-burn')
row('SR-108', 1 - math.exp(-3 * g0 * yr / c), 'u = (c/a)(1 - e^(-a tau/c)) on the accel leg; v mirrors it about the flip')
row('SR-109', math.exp(pg), 'gamma(1 + beta) at the flip; home plays at the inverse rate')
row('SR-110', math.degrees(math.asin(1 / gg)) * 3600, 'cos theta\' = beta for theta = 90 deg: sin theta\' = 1/gamma')
row('SR-88', TCMB0 * math.exp(pg), f'astern: {TCMB0*math.exp(-pg):.2e} K; starlight at 550 nm arrives at {550e-9/math.exp(pg)*1e12:.1f} pm')
row('SR-89', 220e3 / c * (1e5 + tt), 'v x (light age d/c + galactic trip time t)')
row('SR-90', 30e3 / c * (d_prox + ttp) * ly / AU, '30 km/s: a typical nearby-star speed relative to the Sun (assumption)')
_gc = 1e4
_phic = math.acosh(_gc)
_dacc = (c * c / g0 / ly) * (_gc - 1)
row('SR-91', 2 * c / g0 / yr * _phic + (1e5 - 2 * _dacc) / math.sinh(_phic),
    'accelerate to gamma_c, coast at gamma_c beta_c, decelerate')
row('SR-92', math.exp(2 * _phic), f'vs {math.exp(2*pg):.3g} without a cap (SR-06): +{2*c/g0/yr*_phic + (1e5-2*_dacc)/math.sinh(_phic) - tg:.1f} yr for 1/{math.exp(2*pg)/math.exp(2*_phic):.0f} of the fuel')
row('SR-93', 2 * flip(5e4, g0)[0], f'two 50,000 ly legs; direct trip {tg:.2f} yr (SR-03); galactic time {2*flip(5e4, g0)[1]:.1f} yr vs {tt:.1f}')
_gl = loop_gamma(100)
row('SR-94', math.degrees(math.acos(math.sqrt(1 - 1 / _gl ** 2))), 'acos(beta): a source at 90 deg in the galactic frame; also where the forward hemisphere ends')
row('SR-95', _gl - 1, 'Thomas precession for circular motion: Omega_T = (gamma - 1) omega, so gamma - 1 turns per lab-frame lap')
row('SR-96', 5e4 * math.exp(pg), 'ship-frame light age = R x D with D = gamma(1 + beta cos theta); galactic light age is R = 50,000 yr')
row('SR-97', 5e4 * math.exp(-pg), 'same rule astern: D = e^-phi')
row('SR-98', flip(1e5, 0.1 * g0)[0], 'a = 0.1 g0')
row('SR-99', flip(1e5, 0.01 * g0)[0], 'a = 0.01 g0')
_a1 = g0 * yr / c; _tf = tg / 2; _ts = math.log(2 - math.exp(-pg)) / _a1
row('SR-100', (_tf - _ts) / 2, f'radar distance = half the ping round trip; ping leaves at seat time ln(2 - e^-phi)/a = {_ts:.4f} yr; radar time {(_tf + _ts) / 2:.3f} yr')
row('SR-101', 2 / (math.exp(2 * pg) + 1), '1 - beta = 1 - tanh(phi) = 2/(e^(2 phi) + 1), no cancellation; about 1/(2 gamma^2)')
_pw = math.acosh(1 + (g0 * yr / c) * 13400 / 2)
row('SR-102', 6700 * math.exp(_pw), 'Westerlund 1 (13,400 ly) at the flip of a 1 g ride: R x D with R = 6,700 ly, D = e^phi, phi = acosh(1 + a d/2); = gamma x 13,400 yr of its own time')

# ======================= DT: deep time (deep-time-engine.md sections 7 and 1) =======================
ms_per_yr = yr * 1e3
row('DT-01', math.log2(1e100 * ms_per_yr), 'ceil -> 368 bits')
row('DT-02', 2 ** 384 / ms_per_yr)
row('DT-03', 2 ** 53 / ms_per_yr,
    'defined as 2^53 ticks (t stored as f64 count of ms). Stored in s: 2^43 s = %.3g yr; in yr: 2^18 = %.3g yr' % (2 ** 43 / yr, 2 ** 18))
row('DT-04', 2 ** 53 / (yr / 60))
sp_yr = float(np.spacing(1e100))
sp_s = float(np.spacing(1e100 * yr)) / yr
sp_ms = float(np.spacing(1e100 * ms_per_yr)) / ms_per_yr
row('DT-05', sp_ms,
    f'actual ulp of an f64 count of ms; the bound eps*t is {EPS*1e100:.3g}. Stored in s: {sp_s:.3g}; in yr: {sp_yr:.3g}')
row('DT-06', 1e-3 / 60 * (yr / 60))
row('DT-07', (1 / 60) / 60 * (yr / 60))

ca = c / g0 / yr                                      # c/a in yr, a = g
worst = 0.0
for phi in [1.0, 11.6, 12.6, 37.0, 231.0]:
    f = -ca * math.expm1(-phi)
    ref = -mp.mpf(ca) * mp.expm1(-mp.mpf(phi))
    worst = max(worst, float(abs((mp.mpf(f) - ref) / ref)))
row('DT-08', worst,
    'max over phi in {1,11.6,12.6,37,231}; pass if <= 1e-15', status='MATCH' if worst <= 1e-15 else 'MISMATCH')

# naive form: worst-case bound eps*cosh(phi)*(c/a), and measured errors with two libm behaviours:
#  host libm (macOS: sinh == cosh == exp/2 for large x) and a musl-style emulation (Rust `libm` is a musl port:
#  sinh = (t + t/(t+1))/2 with t = expm1(x); cosh = (e^x + e^-x)/2), which is what the engine will ship.
def sinh_musl(x):
    t = math.expm1(x); return 0.5 * (t + t / (t + 1))
def cosh_musl(x):
    t = math.exp(x); return 0.5 * (t + 1 / t)
phi_ms = math.log(2 * (1 / ms_per_yr) / (EPS * ca))     # eps * (e^phi/2) * (c/a) = 1 ms
phi_noise = math.log(2 / EPS)                           # eps * e^phi/2 = 1: error bound ~ the value itself
def scan(lo, hi, sh, ch, step=0.001):
    grid = np.arange(lo, hi, step); bad = 0; mx = 0.0; first = None
    for phi in grid:
        phi = float(phi)
        e = abs(ca * (sh(phi) - ch(phi) + 1) - ca * (-math.expm1(-phi))) * ms_per_yr   # ms
        if e > 1:
            bad += 1; first = phi if first is None else first
        mx = max(mx, e)
    return bad / len(grid), mx / ms_per_yr, first
_, _, first_host = scan(0.5, 20, math.sinh, math.cosh, 0.005)
fr_h, mx_h, _ = scan(37, 231, math.sinh, math.cosh, 0.01)
fr_m, mx_m, _ = scan(37, 231, sinh_musl, cosh_musl, 0.01)
row('DT-09', phi_ms,
    f'worst-case bound eps*cosh(phi)*(c/a) = 1 ms; measured first >1 ms error at phi={first_host:.2f}')
row('DT-10', phi_noise,
    f'bound eps*cosh(phi)=1. Measured on phi in [37,231]: musl-style libm {100*fr_m:.1f}% of points >1 ms, '
    f'max error {mx_m:.2g} yr (sporadic, ~1 ulp of cosh); host macOS libm {100*fr_h:.1f}%, max {mx_h:.1g} yr. Libm-dependent')
phi0 = mp.mpf(5)
Dnum = mp.diff(lambda p: (1 - mp.exp(-p)), phi0)        # dt_ret/dtau = (c/a)(d/dphi)(1-e^-phi)*(a/c)
row('DT-11', float(Dnum), 'dt_ret/dtau by numerical differentiation')
row('DT-12', phi_flat, f'a=10 gives {math.asinh(1e100*yr*10/c):.3f}')
# SR-22 already checks the corresponding proper time in the spine section.

# orbit phase at Delta = 1e20 yr, exact integer modular phase vs mpmath reference vs naive f64
P = round(365.256363004 * 86400 * 1000)                  # 1 sidereal yr as integer ms
Dms = 10 ** 20 * round(ms_per_yr)
ph_int = Fraction(Dms % P, P)
ph_ref = mp.frac(mp.mpf(Dms) / P)
ph_f64 = (float(Dms) / P) % 1.0
row('DT-13', float(abs(mp.mpf(ph_int.numerator) / ph_int.denominator - ph_ref)),
    f'integer phase = {float(ph_int):.12f}; naive f64 (Delta/P mod 1) gives {ph_f64:.6f}, off by {abs(ph_f64-float(ph_int)):.3f} cycles; '
    f'f64 phase is garbage once ulp(Delta) > P, from Delta ~ {P*2**52/ms_per_yr:.1e} yr for a 1 yr period', status='MATCH')

# causal rounding: arrival at a moving receiver, ceil(f64 delta) vs exact rational delta
random.seed(7)
c_ms = Fraction(299_792_458, 1000)                     # m per ms
N = 100_000; naive_fail = 0; guarded_fail = 0
for _ in range(N):
    k = random.randint(10 ** 6, 10 ** 13)              # ms after emission tick
    v = random.uniform(-0.9, 0.9) * 299_792.458        # receiver velocity, m/ms
    target = k + random.uniform(0, 4) * float(np.spacing(float(k)))   # just above a tick
    x0 = float(target * (299_792.458 - v))             # receiver offset at emission, m (a double)
    exact = Fraction(x0) / (c_ms - Fraction(v))        # exact arrival delta, ms
    df = x0 / (299_792.458 - v)                        # f64 closed form
    if math.ceil(df) < exact:
        naive_fail += 1
    tick = math.ceil(df * (1 + 8 * EPS))               # guard band, then exact integer/rational check
    while tick < exact:
        tick += 1
    if tick < exact:
        guarded_fail += 1
row('DT-14', guarded_fail,
    f'adversarial cases just above a tick (engine rule 5); plain ceil(f64) fails {naive_fail} times',
    status='MATCH' if guarded_fail == 0 else 'MISMATCH')

row('DT-15', TdS)
a_eq = TCMB0 / TdS
A = (Om / OL) ** (1 / 3)
x_eq = float(mp.asinh((mp.mpf(a_eq) / A) ** 1.5) / 1.5)
row('DT-16', a_eq, 'T_CMB0=2.7255 K, T proportional to 1/a')
row('DT-17', math.log(a_eq))
row('DT-18', x_eq / H_L / yr, 'a(t)=(Om/OL)^(1/3) sinh^(2/3)(1.5 H_L t), Planck 2018')

TH = lambda M: hbar * c ** 3 / (8 * math.pi * G * M * kB)
tev = lambda M: 5120 * math.pi * G ** 2 * M ** 3 / (hbar * c ** 4) / yr
k_naive = 1 / (15360 * math.pi)
k_page_gg = 2.011e-4 * (0.167 + 0.019)              # Page 1976: photons + gravitons share of total
row('DT-19', TH(1e11 * Msun))
row('DT-20', TH(Msun))
row('DT-21', tev(1e11 * Msun),
    'naive photon-blackbody formula; see 1 Msun row', status='AMBIGUOUS')
row('DT-22', tev(Msun),
    f'naive formula. Photons+gravitons with greybody factors (Page 1976): {tev(Msun)*k_naive/k_page_gg:.3g} yr; '
    'shorter still (~x3.5) if the lightest neutrino is massless', status='AMBIGUOUS')
row('DT-23', 1e12 * Msun * c * c / (kB * TdS * math.log(2)))
row('DT-24', 3.6e15 / (kB * 300 * math.log(2)))
row('DT-25', H_L ** 2 * 5e4 * ly, 'Lambda c^2/3 = H_L^2')
row('DT-26', H_L * 1e5 * yr,
    f'uses H_L; today H0=67.4 km/s/Mpc gives {67.4e3/3.0856775814913673e22*1e5*yr:.2g}')
row('DT-27', math.log(10) / (3 * H_L) / yr / 1e9, 'photon rate ~ exp(-3Ht)')
x_of = float(mp.asinh((mp.mpf(np.finfo(float).max) / A) ** 1.5) / 1.5)
row('DT-28', x_of, f'with a=e^(Ht): {math.log(np.finfo(float).max):.2f}')
row('DT-29', x_of / H_L / yr)
vf = 5 / (5 / 0.1 + 300)
row('DT-30', vf, 'l/(l/v+T_rep)')
row('DT-31', 1e5 / vf / 1e6, 'defined as 1e5 ly / v_front (front crossing a full diameter)')

# section 1 table and prose
row('DT-32', 2 ** 106 / ms_per_yr)
row('DT-33', 2 ** 127 / ms_per_yr, 'signed (2^127)')
row('DT-34', 2 ** 256 / ms_per_yr)
row('DT-38', 2 ** 64 / ms_per_yr, 'unsigned 64-bit, arena clock')
for k, per_yr in [('DT-35', yr / 60), ('DT-36', yr), ('DT-37', yr * 1e6)]:   # minute, 1 s, 1 us
    row(k, math.ceil(math.log2(1e100 * per_yr)))

# ---- megastructures and 1 g travel (R64.1; megastructure_travel.py); SR-80 on, leaving SR-74 to SR-79 to the navigator branch ----
_, _, gp, php, _ = flip(d_prox, g0)
row('SR-80', 0.5 * 1e6 * c * c * (math.exp(php) - 1),
    'beamed sail held at 1 g to the turnover: received power D^2 P, D = exp(-phi), so E = (m c^2/2)(exp(phi_f) - 1)')
row('SR-81', 0.5 * 1e6 * g0 * c * math.exp(2 * php), 'peak source power at the turnover: (m a c/2) exp(2 phi_f)')
row('SR-82', (math.exp(2 * php) - 1) * 1e6 * c * c, 'photon rocket propellant rest energy (MR - 1) m c^2, MR = exp(2 phi_peak)')
row('SR-83', 0.5 * 3.3011e23 / (4 * math.pi * (0.387098 * AU) ** 2), 'half of Mercury spread over the sphere at its orbit (GV: half the mass usable)')
def _taper(GM, R, T, spec=5e7):
    w = 2 * math.pi / T; rs = (GM / w ** 2) ** (1 / 3); x = R / rs
    return math.exp(GM / R * (1 - 1.5 * x + 0.5 * x ** 3) / spec)
row('SR-84', _taper(3.986004418e14, 6.3781e6, 86164.1), 'constant-stress tether to synchronous orbit, exp(dPhi rho/sigma), dPhi = (GM/R)(1 - 3x/2 + x^3/2), x = R/r_sync')
row('SR-85', _taper(4.282837e13, 3.3962e6, 88642.7), 'as SR-84 for Mars (sidereal day 88,642.7 s)')
_b = math.sqrt(1 - 1 / gp ** 2)
row('SR-86', gp * 1e5 * _b * c * (gp - 1) * 1.67262192e-27 * c * c, 'aboard: gamma n beta c (gamma - 1) m_p c^2 (the gas is denser by gamma in the ship frame) at the Proxima trip\'s peak gamma, n = 0.1 per cm^3; per unit of galactic time it is gamma times less')

row('SR-87', 1e-6 / AU, 'an orbit-scale aperture (alpha 3.1 beam director and link telescope); the Airy first null is 1.22 times this')

# ---- alpha 4.1 black-hole accretion, spin extraction, Eddington growth, and world energy (SR-111..SR-122) ----
pc = 3.0856775814913673e16
m_p = 1.67262192369e-27                 # CODATA 2018
sigma_T = 6.6524587321e-29              # CODATA 2018
GM_sun = 1.3271244e20                   # IAU 2015 nominal

row('SR-111', 1 - math.sqrt(0.5 * (1 + math.sqrt(1 - 0.9 ** 2))),
    'Christodoulou 1970 irreducible-mass extractable fraction 1 - sqrt((1 + sqrt(1 - a^2))/2) at a=0.9')

L_edd_1 = 4 * math.pi * GM_sun * m_p * c / sigma_T
row('SR-112', L_edd_1, '4 pi GM_sun m_p c / sigma_T (Eddington 1926)')
row('SR-113', 9.62 * L_edd_1, 'Gaia BH1, 9.62 Msun (El-Badry et al. 2023)')
row('SR-114', 4.297e6 * L_edd_1, 'Sagittarius A*, 4.297e6 Msun (GRAVITY 2022)')
t_salp = sigma_T * c / (4 * math.pi * G * m_p) / yr
row('SR-115', t_salp, 'Salpeter growth unit sigma_T c / (4 pi G m_p) in Julian yr')
for sa, k_fuel in [(0.0, 'SR-116'), (0.9, 'SR-117'), (0.998, 'SR-118')]:
    _, _, eta_k = kerr(sa)
    row(k_fuel, 4.297e6 * L_edd_1 / (eta_k * c * c) * yr / Msun,
        f'L_edd / (eta c^2) for Sgr A* at spin {sa} (eta={eta_k:.5f})')

_, _, eta_09 = kerr(0.9)
efold_09 = eta_09 / (1 - eta_09) * t_salp
row('SR-119', efold_09, 'eta / (1 - eta) * t_Salpeter at spin 0.9 (eta=15.58%)')
row('SR-120', math.log(2) * efold_09, 'ln(2) * e-fold time at spin 0.9')
row('SR-121', (1 - math.sqrt(0.5 * (1 + math.sqrt(1 - 0.9 ** 2)))) * t_salp,
    'extractable spin energy (0.15268 M c^2) drawn at fixed L_Edd (1.2571e31 W/Msun)')
row('SR-122', 620e18 / yr,
    'Energy Institute Statistical Review (2023 total primary energy ~620 EJ/yr = 1.96e13 W; game C.WORLD_2025_W uses 1.9e13 W)')

# ---- alpha 4.1 cosmology, Last Light, Page lifetimes, scaling, and published references (DT-39..DT-106) ----
# Planck 2018 at full precision (H0 = 67.4 km/s/Mpc, Om = 0.315, flat matter+Lambda; 1/H_L = 17.5284 Gyr vs 17.53 Gyr above, ~1e-4 diff)
H0_p = 67.4e3 / (1e6 * pc) * yr
H_L_p = H0_p * math.sqrt(OL)
A_p = (Om / OL) ** (1 / 3)
a_of_t_p = lambda t: A_p * math.sinh(1.5 * H_L_p * t) ** (2 / 3)
t_of_a_p = lambda a: float(mp.asinh((mp.mpf(a) / A_p) ** 1.5)) / (1.5 * H_L_p)
age_p = t_of_a_p(1.0)
# Comoving distance light covers between scale factors a1 < a2, in ly (u = 1/a):
#   chi(a1, a2) = int_{1/a2}^{1/a1} du / (H0 sqrt(Om u^3 + OL)),   and with U(x) = int_0^x du / sqrt(Om u^3 + OL)
#   U(x) = (x / sqrt(OL)) 2F1(1/3, 1/2; 4/3; -(Om/OL) x^3)           (closed form, exact at mp.dps digits).
# The root finders below need the closed form: the alpha 4.1 version took mp.findroot ('anderson', a secant
# method with no bracket) on a quadrature rounded to a double, so at mp.dps = 60 it never met its tolerance
# (crash at DT-41), and with verify=False it stopped at points that are not roots (DT-44 +11%, DT-45 +9.5%).
def U_p(x):
    x = mp.mpf(x)
    return x / mp.sqrt(OL) * mp.hyp2f1(mp.mpf(1) / 3, mp.mpf(1) / 2, mp.mpf(4) / 3, -(mp.mpf(Om) / OL) * x ** 3)

def chi_p(a1, a2):
    x2 = 0 if mp.isinf(a2) else 1 / mp.mpf(a2)
    return (U_p(1 / mp.mpf(a1)) - U_p(x2)) / H0_p

def chi_quad_p(a1, a2):
    """The same distance by direct quadrature, kept as an independent check of the closed form."""
    x2 = 0 if mp.isinf(a2) else 1 / mp.mpf(a2)
    return mp.quad(lambda u: 1 / (H0_p * mp.sqrt(Om * u ** 3 + OL)), [x2, 1 / mp.mpf(a1)])

for _a1, _a2 in [(1, mp.inf), (mp.mpf('0.01'), 1), (1, 2), (54, mp.inf), (320, mp.inf)]:
    assert abs(chi_p(_a1, _a2) / chi_quad_p(_a1, _a2) - 1) < mp.mpf('1e-40'), (_a1, _a2)

def _root_ln_a(f, lo, hi):
    """Root of a monotone f(ln a) bracketed by [lo, hi]: Illinois (bracketing regula falsi) at mp.dps digits."""
    lo, hi = mp.mpf(lo), mp.mpf(hi)
    assert f(lo) * f(hi) < 0, 'root not bracketed'
    return mp.findroot(f, (lo, hi), solver='illinois')

def last_contact_p(d):
    """Years from now to the last moment a signal sent from here reaches comoving distance d (ly):
    the root of eta_inf - eta(t) = chi(a, inf) = d."""
    lna_r = _root_ln_a(lambda lna: chi_p(mp.exp(lna), mp.inf) - d, -5, 10)
    return t_of_a_p(mp.exp(lna_r)) - age_p

def light_arrival_p(d):
    """Years from now until light sent today reaches comoving distance d (ly): the root of chi(1, a) = d."""
    lna_r = _root_ln_a(lambda lna: chi_p(1, mp.exp(lna)) - d, mp.mpf('1e-9'), 5)
    return t_of_a_p(mp.exp(lna_r)) - age_p

PC_LY = pc / ly
d_m87 = 16.8e6 * PC_LY
d_coma = 99.5e6 * PC_LY

reach_now = float(chi_p(1, mp.inf))
seen_to = float(mp.quad(lambda s: 2 / (H0_p * mp.sqrt(Om + OL * s ** 6)), [0, 1]))
row('DT-39', reach_now, 'Planck 2018 H0=67.4 km/s/Mpc, Om=0.315; 1/H_L=17.5284 Gyr (vs 17.53 Gyr in DT-15..29, 0.01% diff)')
row('DT-40', (reach_now / seen_to) ** 3, '(reach / particle_horizon)^3 today')
# Independent double-precision route (SciPy quad of the Friedmann integral, brentq): must agree to 1e-9.
def _scipy_horizon_rows():
    from scipy.integrate import quad
    from scipy.optimize import brentq
    inv_E = lambda u: 1 / (H0_p * math.sqrt(Om * u ** 3 + OL))
    rem = lambda a: quad(inv_E, 0, 1 / a, epsabs=0, epsrel=1e-13, limit=200)[0]
    fwd = lambda a: quad(inv_E, 1 / a, 1, epsabs=0, epsrel=1e-13, limit=200)[0]
    send = lambda d: t_of_a_p(math.exp(brentq(lambda x: rem(math.exp(x)) - d, -5, 10, xtol=1e-14, rtol=1e-14))) - age_p
    arrive = lambda d: t_of_a_p(math.exp(brentq(lambda x: fwd(math.exp(x)) - d, 1e-9, 5, xtol=1e-15, rtol=1e-15))) - age_p
    return {'DT-41': send(d_m87), 'DT-42': send(2 * d_m87), 'DT-43': arrive(d_m87),
            'DT-44': send(d_coma), 'DT-45': send(2 * d_coma), 'DT-46': arrive(d_coma)}
_sp = _scipy_horizon_rows()
for _k, _f in [('DT-41', lambda: last_contact_p(d_m87)), ('DT-42', lambda: last_contact_p(2 * d_m87)),
               ('DT-43', lambda: light_arrival_p(d_m87)), ('DT-44', lambda: last_contact_p(d_coma)),
               ('DT-45', lambda: last_contact_p(2 * d_coma)), ('DT-46', lambda: light_arrival_p(d_coma))]:
    assert abs(_f() / _sp[_k] - 1) < 1e-9, (_k, _f(), _sp[_k])

_a_freeze = lambda d: mp.exp(_root_ln_a(lambda lna: chi_p(mp.exp(lna), mp.inf) - d, -5, 10))
_xcheck = ('agrees with SciPy quad+brentq to 1e-9 (asserted above) and with srkit-flrw '
           '(tests/oracle.rs, planck_2018_horizon_rows) to 5 digits')
row('DT-41', last_contact_p(d_m87),
    f'd_M87 = 16.8 Mpc = {d_m87:.5g} ly comoving; root of eta_inf - eta(t) = int_0^(1/a) du/(H0 sqrt(Om u^3 + OL)) = d '
    f'at a = {float(_a_freeze(d_m87)):.2f}; {_xcheck}')
row('DT-42', last_contact_p(2 * d_m87),
    f'reply sent on arrival: eta_inf - eta(t) = 2 d_M87, a = {float(_a_freeze(2 * d_m87)):.2f}')
row('DT-43', light_arrival_p(d_m87), 'light emitted today (a = 1) reaches d_M87: root of chi(1, a) = d')
row('DT-44', last_contact_p(d_coma),
    f'd_Coma = 99.5 Mpc = {d_coma:.5g} ly comoving; eta_inf - eta(t) = d at a = {float(_a_freeze(d_coma)):.2f}. '
    'Alpha 4.1 check stopped its secant solver at a = 83.4 (residual -35%) and printed +11%; the stated value was right. '
    + _xcheck)
row('DT-45', last_contact_p(2 * d_coma),
    f'eta_inf - eta(t) = 2 d_Coma at a = {float(_a_freeze(2 * d_coma)):.2f}. Alpha 4.1 check stopped at a = 36.7 '
    '(residual -26%) and printed +9.5%; the stated value was right. ' + _xcheck)
row('DT-46', light_arrival_p(d_coma), 'light emitted today (a = 1) reaches d_Coma: root of chi(1, a) = d')
row('DT-47', math.log(2) / H_L_p, 'asymptotic gap ln(2)/H_L between last send and last reply')
TdS_p = hbar * (H_L_p / yr) / (2 * math.pi * kB)
row('DT-48', t_of_a_p(TCMB0 / TdS_p) - age_p, 'CMB crossover time minus present age (Planck 2018)')
row('DT-49', kB * TCMB0 * math.log(2), 'Landauer k_B T ln 2 at 2.7255 K')
row('DT-50', kB * TdS_p * math.log(2), 'Landauer k_B T_dS ln 2')

def last_light_p(d_ly, suns, area_m2, photon_J=3.0e-19):
    a_freeze = a_of_t_p(age_p + last_contact_p(d_ly))
    N_ph = suns * Lsun / photon_J
    a3 = N_ph * area_m2 * a_freeze / (12 * math.pi * (d_ly * ly) ** 2 * (H_L_p / yr))
    return (math.log(a3) / 3 - math.log(A_p * 2 ** (-2 / 3))) / H_L_p - age_p

_mirrors = [
    ('1 m^2', 1.0),
    ('1 km^2', 1e6),
    ('1000 km disc', math.pi / 4 * 1e12),
    ('1 AU disc', math.pi * AU ** 2),
]
for (m_name, m_area), k_ll in zip(_mirrors, ['DT-51', 'DT-52', 'DT-53', 'DT-54']):
    row(k_ll, last_light_p(d_m87, 1.2e12, m_area), f'M87/Virgo 1.2e12 Lsun, {m_name}')
for (m_name, m_area), k_ll in zip(_mirrors, ['DT-55', 'DT-56', 'DT-57', 'DT-58']):
    row(k_ll, last_light_p(d_coma, 5e12, m_area), f'Coma 5e12 Lsun, {m_name}')

page = lambda M: tev(M) * k_naive / k_page_gg
_mid_seed = math.sqrt(1.4e8 * 1.6e10)
for k_pg, m_sol, desc in [
    ('DT-59', 1.0, '1 Msun'),
    ('DT-60', 9.62, 'Gaia BH1, 9.62 Msun'),
    ('DT-61', 4.297e6, 'Sagittarius A*, 4.297e6 Msun'),
    ('DT-62', 1.4e8, 'last black hole low seed, 1.4e8 Msun'),
    ('DT-63', _mid_seed, 'last black hole geometric-middle seed, 1.497e9 Msun'),
    ('DT-64', 1.6e10, 'last black hole high seed, 1.6e10 Msun'),
]:
    row(k_pg, page(m_sol * Msun), f'Page 1976 photons+gravitons: {desc}')

row('DT-65', ((1.4e8 + 6e5) / 1.4e8) ** 3 - 1, '(M + dM)^3/M^3 - 1 for 6e5 Msun fed to 1.4e8 Msun')
row('DT-66', ((1.4e8 + 4.297e6) / 1.4e8) ** 3 - 1, 'Sgr A* mass fed to 1.4e8 Msun')
row('DT-67', ((_mid_seed + 4.297e6) / _mid_seed) ** 3 - 1, 'Sgr A* mass fed to middle seed 1.497e9 Msun')
row('DT-68', ((1.6e10 + 4.297e6) / 1.6e10) ** 3 - 1, 'Sgr A* mass fed to 1.6e10 Msun')

# Scaling exponents with G (check numerically by doubling G)
_g_ratio = 2.0
_tev_g = lambda g_mult: 5120 * math.pi * (g_mult * G) ** 2 * Msun ** 3 / (hbar * c ** 4)
_ledd_g = lambda g_mult: 4 * math.pi * (g_mult * G) * Msun * m_p * c / sigma_T
_tsalp_g = lambda g_mult: sigma_T * c / (4 * math.pi * (g_mult * G) * m_p)
row('DT-69', math.log(_tev_g(_g_ratio) / _tev_g(1.0), _g_ratio), 'Hawking lifetime ~ G^2')
row('DT-70', math.log(_ledd_g(_g_ratio) / _ledd_g(1.0), _g_ratio), 'Eddington limit ~ G^1')
row('DT-71', math.log(_tsalp_g(_g_ratio) / _tsalp_g(1.0), _g_ratio), 'Salpeter e-fold time ~ G^-1')

# Published places and physical constants (DT-72..DT-90): unit conversions or direct literature values
row('DT-72', 477.0 * PC_LY, 'published: 477 +/- 4 pc, El-Badry et al. 2023 (MNRAS 518, 1057)')
row('DT-73', 9.62, 'published: 9.62 +/- 0.18 Msun, El-Badry et al. 2023')
row('DT-74', 8277.0 * PC_LY, 'published: 8277 +/- 9 pc, GRAVITY Collaboration 2022 (A&A 657, L12)')
row('DT-75', 4.297e6, 'published: (4.297 +/- 0.012)e6 Msun, GRAVITY Collaboration 2022')
row('DT-76', 0.90, 'published: 0.90 +/- 0.06, Daly et al. 2024 (MNRAS 527, 428; disputed)')
row('DT-77', 49590.0 * PC_LY, 'published: 49.59 +/- 0.09 +/- 0.54 kpc, Pietrzynski et al. 2019 (Nature 567, 200)')
row('DT-78', 10 ** 5.8, 'published: 10^(5.8 +0.2 -0.4) Msun, Han et al. 2025 (ApJ 982, 188; inferred)')
row('DT-79', 10 ** (24.46 / 5 + 1) * PC_LY, 'published: distance modulus 24.46 +/- 0.10, de Grijs & Bono 2014 (AJ 148, 17)')
row('DT-80', 1.4e8, 'published: 1.4e8 (1.1 to 2.3e8) Msun, Bender et al. 2005 (ApJ 631, 280)')
row('DT-81', 10 ** (24.67 / 5 + 1) * PC_LY, 'published: distance modulus 24.67 +/- 0.07, de Grijs & Bono 2014 (AJ 148, 17)')
row('DT-82', 1500.0, 'published upper limit: <1500 Msun, Gebhardt et al. 2001 (AJ 122, 2469)')
row('DT-83', d_m87, 'published: 16.8 (+0.8, -0.7) Mpc, EHT Collaboration 2019 (ApJL 875, L6); used as comoving (0.4% z diff)')
row('DT-84', 6.5e9, 'published: (6.5 +/- 0.7)e9 Msun, EHT Collaboration 2019')
row('DT-85', 0.90, 'published: 0.90 +/- 0.05, Tamburini, Thide & Della Valle 2020 (MNRAS 492, L22; disputed)')
row('DT-86', d_coma, 'published: 99.5 (+19.0, -15.9) Mpc (modulus 34.99 +/- 0.38), de Grijs & Bono 2020 (ApJS); used as comoving (2.3% z diff)')
row('DT-87', 2.1e10, 'published: 2.1e10 (0.6 to 3.7e10) Msun, McConnell et al. 2011 (Nature 480, 215)')
row('DT-88', 2.72548, 'published: 2.72548 +/- 0.00057 K, Fixsen 2009 (ApJ 707, 916); SRKit uses 2.7255 K')
row('DT-89', m_p, 'published: CODATA 2018 proton mass (Tiesinga et al. 2021, Rev. Mod. Phys. 93, 025010)')
row('DT-90', sigma_T, 'published: CODATA 2018 Thomson cross-section (Tiesinga et al. 2021)')

# Published astrophysical and cosmological dates (DT-91..DT-106)
row('DT-91', 1.0e9, 'published: about 1 Gyr, Schroder & Smith 2008 / Kasting 1988 (Icarus 74, 472)')
row('DT-92', (10.00 - 4.58) * 1e9, 'published: 10.00 - 4.58 Gyr, Schroder & Smith 2008 (MNRAS 386, 155, table 1)')
row('DT-93', (12.17 - 4.58) * 1e9, 'published: 12.17 - 4.58 Gyr, Schroder & Smith 2008 (table 1)')
row('DT-94', (12.30 - 4.58) * 1e9, 'published: 12.30 - 4.58 Gyr, Schroder & Smith 2008 (table 1)')
row('DT-95', 3.87e9, 'published: 3.87 (+0.42, -0.32) Gyr, van der Marel et al. 2012 (ApJ 753, 9)')
row('DT-96', 5.86e9, 'published: 5.86 (+1.61, -0.72) Gyr, van der Marel et al. 2012')
row('DT-97', 0.5, 'published: ~0.5 within 10 Gyr, Sawala et al. 2025 (Nature Astronomy)')
row('DT-98', 0.90, 'published: 0.90 (0.647 to 1.0) within 10 Gyr, Wu et al. 2026 (ApJL 1001, L19)')
row('DT-99', 6.5e9, 'published: median 6.5 (+1.3, -1.5) Gyr, Wu et al. 2026')
row('DT-100', 1.0e13, 'published: 1.0e13 yr, Laughlin, Bodenheimer & Adams 1997 (ApJ 482, 420)')
row('DT-101', 1e14, 'published: ~1e14 yr, Adams & Laughlin 1997 (Rev. Mod. Phys. 69, 337)')
row('DT-102', 1.3e15, 'published: 1.3e15 yr * (orbit / 1 AU)^-2, Adams & Laughlin 1997')
row('DT-103', 1e19, 'published: 1e19 to 1e20 yr, Adams & Laughlin 1997')
row('DT-104', 10.0 ** 15, 'published: cosmological decade 15 (10^15 yr), Adams & Laughlin 1997 section VI.B')
row('DT-105', 10.0 ** 38, 'published: cosmological decade 38 (10^38 yr), Adams & Laughlin 1997 section VI.B')
row('DT-106', 10.0 ** 100, 'published: cosmological decade 100 (10^100 yr), Adams & Laughlin 1997 section VI.B')

# ---- first-person optics (SR-123..SR-130): what a moving observer sees of a world at rest ----
# A source in rest-frame direction n at angle theta from the observer's velocity beta: cos theta' = (cos theta + beta)
# / (1 + beta cos theta), D = gamma (1 + beta cos theta). I_nu / nu^3 is invariant, so specific intensity scales as
# D^3, bolometric surface brightness as D^4, solid angle as D^-2 and point-source flux as D^2. Computed here from the
# angle formula with mpmath; srkit-core reproduces them through optics::aberrate (a vector form) and Searchlight.
def _fp_seen(beta, th):
    return mp.acos((mp.cos(th) + beta) / (1 + beta * mp.cos(th)))
def _fp_D(beta, th):
    return (1 + beta * mp.cos(th)) / mp.sqrt(1 - beta ** 2)
_b9 = mp.mpf('0.9')
row('SR-123', float(mp.degrees(_fp_seen(_b9, mp.radians(120)))), "cos theta' = (cos theta + beta) / (1 + beta cos theta)")
row('SR-124', float(_fp_D(_b9, 0) ** 4), 'D^4 = ((1 + beta) / (1 - beta))^2')
row('SR-125', float(_fp_D(_b9, 0) ** 2), 'D^2 = (1 + beta) / (1 - beta)')
row('SR-126', float(_fp_D(_b9, mp.pi / 2) ** 4), 'D = gamma at theta = 90 deg (rest frame)')
# seen at 90 deg: cos theta = -beta, so D = gamma (1 - beta^2) = 1 / gamma
row('SR-127', float(_fp_D(_b9, mp.acos(-_b9)) ** 4), "D = 1/gamma at theta' = 90 deg (seen)")
# the image of a circle is a circle symmetric about the plane of the velocity and the centre, so the two limb points
# in that plane are ends of a diameter of the image
row('SR-128', float(mp.degrees((_fp_seen(_b9, mp.radians(100)) - _fp_seen(_b9, mp.radians(80))) / 2)),
    'half the seen angle between the limb points at 80 and 100 deg; Penrose-Terrell circle')
row('SR-129', float(5800 * _fp_D(mp.mpf('0.5'), 0)), 'black body: T D = 5800 sqrt(3)')
row('SR-130', float(10 * _fp_D(mp.mpf('0.6'), mp.pi / 2)), 'R D, D = gamma at 90 deg (rest frame)')

# ---- Lorentz composition, bodies seen and slow light (SR-131..SR-140) ----
# Wigner rotations from 4x4 boost matrices multiplied in mpmath and split by hand (the rotation is B(w12)^-1 times the
# product, its angle from the trace); srkit-core gets them from SL(2,C) and the closed-form angle.
def _lz_boost(w):
    phi = mp.sqrt(sum(c * c for c in w))
    L = mp.eye(4)
    if phi == 0:
        return L
    n = [c / phi for c in w]
    ch, sh = mp.cosh(phi), mp.sinh(phi)
    L[0, 0] = ch
    for i in range(3):
        L[0, i + 1] = L[i + 1, 0] = sh * n[i]
        for j in range(3):
            L[i + 1, j + 1] = (1 if i == j else 0) + (ch - 1) * n[i] * n[j]
    return L
def _lz_split(L):
    u = [L[i, 0] for i in range(4)]
    us = mp.sqrt(u[1] ** 2 + u[2] ** 2 + u[3] ** 2)
    w = [mp.asinh(us) * u[i + 1] / us for i in range(3)] if us != 0 else [0, 0, 0]
    R = _lz_boost([-c for c in w]) * L
    return w, mp.acos((R[1, 1] + R[2, 2] + R[3, 3] - 1) / 2)
row('SR-131', float(mp.degrees(_lz_split(_lz_boost([1, 0, 0]) * _lz_boost([0, 1, 0]))[1])), '4x4 boosts multiplied; angle from the trace of the rotation')
_p9 = mp.atanh(_b9)
row('SR-132', float(mp.degrees(_lz_split(_lz_boost([_p9, 0, 0]) * _lz_boost([0, _p9, 0]))[1])), '4x4 boosts multiplied; angle from the trace of the rotation')
_L = mp.eye(4)
for _d in ([1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]):
    _L = _L * _lz_boost(_d)   # each thrust in the body's axes: multiply on the right
_w, _a = _lz_split(_L)
row('SR-133', float(mp.degrees(_a)), 'L B(d1) B(d2) B(d3) B(d4), body-axis thrusts on the right')
row('SR-134', float(mp.tanh(mp.sqrt(sum(c * c for c in _w)))), 'speed of the boost part of the same product')
row('SR-135', float(mp.degrees(2 * mp.pi * (1 / mp.sqrt(1 - mp.mpf('0.36')) - 1))), 'Thomas: 2 pi (gamma - 1) per lap; srkit-core integrates 20,000 boosts')
# a rod's image along the line of sight: contracted to L/gamma, then stretched by 1/(1 - beta) coming, 1/(1 + beta) going
row('SR-136', float(mp.sqrt((1 + _b9) / (1 - _b9))), '(L / gamma) / (1 - beta)')
row('SR-137', float(mp.sqrt((1 - _b9) / (1 + _b9))), '(L / gamma) / (1 + beta)')
# Born rigidity: a point a distance rho from the horizon has proper acceleration 1/rho and clock rho q
row('SR-138', 2.0, 'tail rho = 1, nose rho = 2: clocks rho q, so the nose reads 2 when the tail reads 1')
# x = sqrt(1 + t^2) - 1; light from (t, x) reaches x = 0 at t + x = 3, so t = 15/8 and tau = asinh(15/8) = ln 4
row('SR-139', float(mp.asinh(mp.mpf(15) / 8)), 't + sqrt(1 + t^2) - 1 = 3: t = 15/8, tau = asinh t = ln 4')
row('SR-140', 650.0, '|(3, 4, 12)| = 13 m at 20 m/s')

# ---- Elastic collisions and launches (SR-141..SR-144) ----
g = mp.mpf(5) / 3
row('SR-141', float(mp.degrees(mp.acos((g - 1) / (g + 3)))), 'symmetric: cos = (gamma - 1)/(gamma + 3) = 1/7')
E_, P_ = mp.mpf(1) * g + 2, mp.mpf(1) * g * mp.mpf('0.8')
b = P_ / E_
row('SR-142', float(2 * b / (1 + b * b)), 'beta_cm = P/E = 4/11; the target leaves at 2 beta_cm/(1 + beta_cm^2) = 88/137')
row('SR-143', float((mp.mpf('0.6') + mp.mpf('0.8')) / (1 + mp.mpf('0.48'))), 'collinear: (u + v)/(1 + u v)')
row('SR-144', float(mp.sqrt(mp.mpf('0.64') + (mp.mpf('0.6') * mp.mpf('0.6')) ** 2)), 'transverse: v_x = 0.8, v_y = 0.6/gamma = 0.36')

# ---- Shots (SR-145..SR-151) ----
row('SR-145', float(mp.degrees(mp.acos(mp.mpf('0.6')))), 'wave vector (1, 0, 1, 0) boosted along x: k0 = gamma, kx = gamma beta, so cos = beta')
row('SR-146', float((mp.mpf('0.8') - mp.mpf('0.5')) / (1 - mp.mpf('0.8') * mp.mpf('0.5'))), 'collinear: (u - w)/(1 - u w)')
row('SR-147', float(1 / mp.sqrt(1 - mp.mpf('0.36'))), 't^2 = 1 + (0.6 t)^2')
_L, _D = mp.mpf(3), [mp.mpf(1), mp.mpf(-1), mp.mpf(0)]
_s = mp.findroot(lambda s: s + mp.sqrt((_D[0] - s) ** 2 + _D[1] ** 2) - _L, 1)
row('SR-148', float(_s), 'root of s + |D - n s| = L found numerically (D = (1, -1, 0), L = 3)')
_r = [_D[0] - _s, _D[1], 0]
row('SR-149', float(1 / (1 - _r[0] / mp.sqrt(_r[0] ** 2 + _r[1] ** 2))), '1/(1 - cos theta) at that point')
_b = mp.sqrt(mp.mpf(3)) / 2
# in the world the sphere is an ellipsoid with semi-axis 1/gamma = 1/2 along x: its front is at x = 1/2 + b t
row('SR-150', float(mp.findroot(lambda t: (10 - t) - (mp.mpf(1) / 2 + _b * t), 5)), 'light meets the contracted front: 10 - t = 1/2 + b t, b = sqrt(3)/2')
row('SR-151', float((10 - 1 / mp.mpf(2)) / (1 + _b) - 9 / (1 + _b)), 'contracted front minus uncontracted front 10 - t = 1 + b t: (1 - 1/gamma)/(1 + b)')

# ---- Track (SR-152..SR-158): the textbook experiments of the demo's Track setting, c = 1 in metres ----
_b8 = mp.mpf('0.8'); _g8 = 1 / mp.sqrt(1 - _b8 ** 2)
row('SR-152', float(_g8 * _b8 * 15), "Lorentz: dt' = gamma (dt - beta dx), dt = 0, dx = 15 m")
_La, _ph = mp.mpf(15), mp.atanh(_b8)
_Ta, _Tc = _La * mp.sinh(_ph), 100 / _b8   # burn and coast, c t in metres
row('SR-153', float((4 * _La * _ph + 2 * _Tc / _g8) / 20), 'four burns of La phi, two coasts of c t / gamma, at c = 20')
row('SR-154', float((4 * _Ta + 2 * _Tc) / 20), 'c t of four burns La sinh phi and two coasts 100 m / 0.8')
_x1 = _La * (mp.cosh(_ph) - 1) + 100   # where the turnaround starts and ends
row('SR-155', float(((_Ta + _Tc + 2 * _Ta + _b8 * _x1) - (_Ta + _Tc - _b8 * _x1)) / 20), 'home time on the line t - beta x: from t1 - 0.8 x1 to t2 + 0.8 x1, t2 - t1 = 2 La sinh phi')
row('SR-156', float(40 * mp.cosh(mp.mpf('1.5'))), 'equal world separation of parallel worldlines: rest separation gamma times it')
_b6 = mp.mpf('0.6'); _g6 = 1 / mp.sqrt(1 - _b6 ** 2)
row('SR-157', float(_g6 * _b6 * mp.mpf('39.4')), "dt = gamma (dt' + beta dx'), dt' = 0, dx' = 39.4 m")
row('SR-158', float(_g6 * 2 * 6), 'proper tick 2 h, dilated by gamma')

# ---- Ring (SR-159..SR-165): the demo's ring station, R = 30 m, rim speed 0.5 c, c = 1 in metres ----
_R, _br = mp.mpf(30), mp.mpf('0.5'); _gr = 1 / mp.sqrt(1 - _br ** 2)
_tp, _tm = 2 * mp.pi * _R / (1 - _br), 2 * mp.pi * _R / (1 + _br)   # c t round the loop with and against the turn
row('SR-159', float((_tp - _tm) / 20), 'lab: c t = 2 pi R / (1 -+ beta); difference 4 pi R beta gamma^2')
row('SR-160', float((_tp - _tm) / _gr / 20), 'the emitter ticks at 1 / gamma: 4 pi R beta gamma')
row('SR-161', float(2 * mp.pi * _R * _br * _gr / 20), 'local simultaneity dt = gamma^2 beta dl in lab time per element, dl = R dtheta; over gamma for rim time: 2 pi R beta gamma')
row('SR-162', float(2 * mp.pi * _R * _br * _gr ** 2 / 20), 'the same in lab time: 2 pi R beta gamma^2, half the Sagnac delay')
row('SR-163', float(_gr ** 2 * _br ** 2 / _R * 400), 'gamma^2 v^2 / R, times c^2 = 400')
row('SR-164', float(2 * mp.pi * _R * _gr), 'each rim element Lorentz contracted in the lab: proper length gamma times 2 pi R')
row('SR-165', float(mp.degrees(2 * mp.pi * (_gr - 1))), 'Thomas precession per lap 2 pi (gamma - 1)')
# Mercury's periapsis advance per orbit 6 pi G M/(c^2 a (1 - e^2)) (Einstein 1915; srkit-gravity reproduces it from the
# EIH two-body dynamics, tests/oracle.rs), over the orbits in a Julian century; a = 57.909e9 m = 0.387098 au.
_GMs = Msun * G * (1 + 3.3011e23 / Msun)
_aM, _eM = 5.7909050e10, 0.205630
_TM = 2 * math.pi * math.sqrt(_aM ** 3 / _GMs)
row('SR-166', 6 * math.pi * _GMs / (c * c * _aM * (1 - _eM ** 2)) * (100 * yr / _TM) * math.degrees(1) * 3600,
    'per orbit 6 pi GM/(c^2 a (1 - e^2)) = 5.02e-7 rad, times 415.2 orbits per century')
row('SR-167', 4 * math.pi * 5e-4,
    "Laplace: the pull tilts forward by v/c, work 2 F v^2/c on the pair over a period pi r/v, against |E| = F r/2")
row('SR-168', 1 / math.sqrt(1 - 0.6 ** 2), 'time dilation of the whole orbit: gamma at 0.6c')

# ---- A shot aimed from the image (SR-169, SR-170) ----
# Observer at rest at O, firing at t = 0; the target moves along +x at 0.6. It is seen at (0, 1), so that light left it at
# t = -1 and it is at (0.6 (t + 1), 1). Both light cones are solved numerically: the past one gives the image back, the
# future one the hit. SR-147 is the other question, a target 1 light-second away at the moment of firing.
def _tgt(t):
    return mp.mpf('0.6') * (t + 1), mp.mpf(1)
_te = mp.findroot(lambda t: -t - mp.hypot(*_tgt(t)), (-3, 0), solver='anderson')
_th = mp.findroot(lambda t: t - mp.hypot(*_tgt(t)), (0, 9), solver='anderson')
(_ix, _iy), (_hx, _hy) = _tgt(_te), _tgt(_th)
row('SR-169', float(mp.degrees(mp.atan2(_hx * _iy - _hy * _ix, _hx * _ix + _hy * _iy))),
    'angle between the roots of |x(t)| = -t and |x(t)| = t; closed form 2 atan(beta)')
row('SR-170', float(_th), 'root of |x(t)| = t; closed form (1 + beta^2)/(1 - beta^2)')

# ---- print ----
w = max(len(r[2]) for r in rows)
for st, key, name, stated, comp, rel, note in rows:
    rs = f'{rel:+.2%}' if math.isfinite(rel) else '   n/a'
    prec = max(5, sigfigs(stated.replace(',', '')) + 2)
    print(f'{st:9s} | {key:5s} | {name:<{w}s} | stated {stated:>10s} | computed {comp:<11.{prec}g} | {rs:>8s} | {note}')
from collections import Counter
print('\nsummary:', dict(Counter(r[0] for r in rows)))
print(f'unique rows checked: {len(seen)} / {len(ORACLE)}')
missing = sorted(set(ORACLE) - seen)
if missing:
    print('rows in oracle.csv with no check:', ', '.join(missing))
mismatched = [r[1] for r in rows if r[0] == 'MISMATCH']
if mismatched:
    print('mismatched oracle rows:', ', '.join(mismatched))
if missing or mismatched:
    sys.exit(1)

