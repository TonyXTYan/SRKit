# 3. The sky at 0.9999c

How bright and how blue is a star dead ahead, and how slowly does a clock straight astern seem to run?

## Derivation

For a source at rest-frame angle θ from the direction of motion, the Doppler factor is
$D=\gamma(1+\beta\cos\theta)$. Writing $\beta=\tanh\phi$ and $\gamma=\cosh\phi$, and using $\cos\theta=\cos^2(\theta/2)-\sin^2(\theta/2)$,

```math
D=e^\phi\cos^2(\theta/2)+e^{-\phi}\sin^2(\theta/2)
```


Dead ahead ($\theta=0$) this is $e^\phi=\gamma(1+\beta)$; straight astern ($\theta=\pi$) it is $e^{-\phi}$. SRKit computes the second form,
which has no cancellation at any rapidity: $\gamma(1-\beta)$ at $\beta=0.99999$ would lose five digits in floating point.

```js
for (const [beta, gid, did] of [[0.9999, 'SR-28', 'SR-29'], [0.99999, 'SR-31', 'SR-32']]) {
  const phi = Math.atanh(beta);
  const ahead = SRKit.optics.observe(phi, 1, 0, 0, true);   // source on the forward axis
  expect(gid, Math.cosh(phi));
  expect(did, ahead.D);
}
const astern = SRKit.optics.observe(5, -1, 0, 0, true);      // phi = 5, source straight behind
expect('DT-11', astern.D);
```

| Row | Quantity | Oracle | SRKit |
| --- | --- | --- | --- |
| SR-28 | γ at 0.9999c | 70.7 | 70.712 |
| SR-29 | D ahead at 0.9999c | 141 | 141.42 |
| SR-31 | γ at 0.99999c | 223.6 | 223.61 |
| SR-32 | D ahead at 0.99999c | 447 | 447.21 |
| DT-11 | D astern at $\phi=5$ | 0.00673795 | 0.0067379 |
