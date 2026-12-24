//! # srkit-uncertain
//!
//! Measured inputs in, results with a one-sigma spread out, with correlations kept and the linear approximation
//! checked on the way.
//!
//! ## The idea
//!
//! A measured input is a mean and a spread. Write all inputs of a problem as functions of `N` independent
//! standard normal numbers `ξ = (ξ₁ … ξ_N)`, the *sources*. For inputs `x` with mean `m` and covariance `Σ`, take
//! any `L` with `L Lᵀ = Σ` and put `x = m + L ξ`: then `⟨(x − m)(x − m)ᵀ⟩ = L⟨ξξᵀ⟩Lᵀ = Σ`.
//!
//! Every later quantity is a function of the same `ξ`, and [`Uncertain`] carries its Taylor series there to second
//! order, `f(ξ) = v + d·ξ + ½ ξᵀHξ`. From `⟨ξ_j ξ_k⟩ = δ_jk` and `⟨ξ_i ξ_j ξ_k ξ_l⟩ = δ_ij δ_kl + δ_ik δ_jl + δ_il δ_jk`:
//!
//! | quantity | first order | with the second order |
//! |---|---|---|
//! | mean | `v` | `v + ½ tr H` |
//! | covariance of `f` and `g` | `d_f · d_g` | `d_f · d_g + ½ tr(H_f H_g)` |
//!
//! The first-order column is the textbook `J Σ Jᵀ`: by the chain rule `d_f = J_f L` with `J_f = ∂f/∂x`, so
//! `d_f · d_g = J_f L Lᵀ J_gᵀ`. Nothing has to be said about correlations: two results that share an input share its
//! source. In particular `x − x` is exactly `0 ± 0` and `x / x` exactly `1 ± 0`.
//!
//! ## When it is not to be trusted
//!
//! The second order is carried so that the first can be checked. [`Uncertain::nonlinearity`] is
//! `√(½ tr H²)/|d|`, the ratio of the spread that curvature makes to the spread that slope makes; at a ratio `q` the
//! linear σ is too small by a factor `√(1 + q²)`. It grows without limit at a turning point (`d = 0`) and near a
//! square-root edge such as a horizon. Below [`LIMIT`] results count as linear ([`Uncertain::is_linear`]), and
//! `Display` writes a warning beside the others.
//!
//! That is a test of the second order at one point. It cannot see a higher order (`x + xy²` at the origin has slope
//! 1 and no curvature, yet its variance is 6), nor a kink, an edge or a second branch a few σ away. [`through`] looks
//! for them by evaluating the function out to 2σ, and [`monte_carlo`] by sampling it.
//!
//! ## Not an error bound
//!
//! A σ describes what is not known about the inputs. It is not a bound (one normal draw in three falls outside
//! 1σ) and says nothing about rounding. For proven bounds on rounding GRKit has `Ball` and `Iv`, and the
//! types do not convert into each other.
//!
//! Inputs are taken as normal. For a strongly skewed or bounded input, sample it yourself.
//!
//! ## Three ways to push a spread through a function
//!
//! ```
//! use srkit_uncertain::{monte_carlo, through, Uncertain};
//!
//! // a ship's speed, β = 0.60 ± 0.01, and a clock interval of 5.0 ± 0.1 years, measured independently
//! let [beta, t] = Uncertain::independent([0.60, 5.0], [0.01, 0.1]);
//!
//! // 1. write the formula in `Uncertain`: exact derivatives
//! let tau = t * (1.0 - beta * beta).sqrt();
//! assert!((tau.v - 4.0).abs() < 1e-15);
//! // δτ² = (√(1−β²) δt)² + (t β/√(1−β²) δβ)² = 0.08² + 0.0375²
//! assert!((tau.sigma() - f64::hypot(0.08, 0.0375)).abs() < 1e-15);
//!
//! // 2. any `f64` function, untouched: steps of 1σ and 2σ along each source, 1σ in two or three at once
//! let kit = |[b, t]: [f64; 2]| [t * f64::sqrt(1.0 - b * b)];
//! let same = through(kit, &[beta, t]);
//! assert!((same.out[0].sigma() / tau.sigma() - 1.0).abs() < 1e-6);
//! assert!(same.is_linear(0));
//!
//! // 3. sampling, which assumes nothing about the function
//! let spread = monte_carlo(|x| kit(x)[0], &[beta, t], 1, &mut [0.0; 20_000]);
//! assert!((spread.sigma / tau.sigma() - 1.0).abs() < 0.02);
//! ```
//!
//! ## Numerical contract
//!
//! `no_std`, no allocation, no `unsafe`, pure-Rust `libm`: the same bits on every platform, the Monte Carlo
//! included. Functions are total; outside a domain the result is NaN, and a NaN result is never called linear.
#![no_std]
#![forbid(unsafe_code)]
#![deny(missing_docs)]
// Index loops mirror the tensor notation; `!(x <= y)` deliberately catches NaN; the product rule adds inside `Mul`.
#![allow(
    clippy::needless_range_loop,
    clippy::neg_cmp_op_on_partial_ord,
    clippy::suspicious_arithmetic_impl
)]

mod jet;
mod sample;
mod show;

pub use jet::{Measured, NotACovariance, Uncertain, LIMIT};
pub use sample::{monte_carlo, through, Spread, Through};
