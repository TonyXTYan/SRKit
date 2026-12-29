# 2. To Proxima Centauri at 1 g

The same flip-and-burn as example 1, over $d=4.2465$ ly. Here $ad/2\approx2.19$ is not large, so no
approximation applies; the closed forms of example 1 are exact:

- $\tau=\frac2a\operatorname{arccosh}(1+ad/2)\approx3.54$ yr,
- $t=\frac2a\sinh(\operatorname{arccosh}(1+ad/2))\approx5.87$ yr.

The crew ages 2.33 years less than home: about 40%, from a peak γ of only 3.19.

```js
const G = SRKit.units.G_PER_YEAR;
const r = SRKit.plan.line({ t: 0, tau: 0, X: [0, 0, 0] }, [4.2465, 0, 0], G);
expect('SR-76', r.end.tau);
expect('SR-77', r.end.t);
```

| Row | Quantity | Oracle | SRKit |
| --- | --- | --- | --- |
| SR-76 | τ | 3.54 yr | 3.5421 yr |
| SR-77 | t | 5.87 yr | 5.8726 yr |

These two rows are in the navigation group of the oracle, which no crate test covered before this example.
