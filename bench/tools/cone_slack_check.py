"""Light-cone slack (BATCH.md "Next"): an event outside the seat's past light cone, a gap sigma = d - c(t0 - te) from it,
reaches the seat no sooner than sigma/2 of coordinate time, and no sooner than sigma*exp(-eta) of the seat's proper time
for a seat at rapidity eta. Random inertial seats in 3D. Run: uv run --with numpy python tools/cone_slack_check.py"""
import numpy as np, math
rng=np.random.default_rng(1); worst_t=1e9; worst_tau=0; k=0
for _ in range(50000):
    x=rng.normal(size=3)*rng.uniform(0.1,10); d=np.linalg.norm(x); te=rng.uniform(-d+1e-3, d)
    sig=d+te                                   # seat event (0,0); gap sigma = d - c(t0 - te) > 0
    u=rng.normal(size=3); u/=np.linalg.norm(u); eta=rng.uniform(0,5); v=math.tanh(eta)*u
    A=v@v-1; B=-2*(x@v)+2*te; C=d*d-te*te       # |x - v t|^2 = (t - te)^2
    r=[t.real for t in np.roots([A,B,C]) if abs(t.imag)<1e-9 and t.real>0 and t.real>te]
    t=min(r); k+=1
    worst_t=min(worst_t, t/(sig/2)); worst_tau=max(worst_tau, sig*math.exp(-eta)/(t/math.cosh(eta)))
print(k, "min t/(sigma/2) =", worst_t, "(>= 1 means the coordinate bound holds)")
print("max (sigma e^-eta)/tau =", worst_tau, "(<= 1 means tau >= sigma e^-eta, eta the seat's rapidity)")
for eta in [0,1,3]:
    vv=math.tanh(eta); s=2.0; t=s/(1+vv); print("head-on eta",eta,"tau",t/math.cosh(eta),"sigma e^-eta",s*math.exp(-eta))
