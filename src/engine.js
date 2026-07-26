/* =====================================================================
 * Oscillon — waveform engine
 * ---------------------------------------------------------------------
 * An oscillon (after Ben Laposky's 1950s "electronic abstractions") is
 * the figure traced by an oscilloscope beam whose X and Y deflections
 * are each a SUM OF WAVEFORM GENERATORS. Laposky patched sine, sawtooth,
 * triangle and square oscillators through modulators into the scope's
 * deflection plates and photographed the drifting figure on film.
 *
 * Math model
 * ----------
 * Each oscillator k contributes one wave to each axis, sharing an
 * amplitude A_k and a waveform w_k but with its own frequency and phase
 * per axis:
 *
 *    x_k(t) = A_k · w_k( a_k·t + φx_k + W_k·sin(0.31·T + s_k) )
 *    y_k(t) = A_k · w_k( b_k·t + φy_k + δ_k·T )
 *
 * where t ∈ [0, 2π) sweeps the beam once around the figure and T is
 * wall-clock time. Two slow phase motions make the figure undulate:
 *
 *    δ_k   linear phase DRIFT on the y axis  → the figure precesses
 *    W_k   sinusoidal phase WOBBLE on the x axis → it breathes / folds
 *
 * The whole sum is squeezed by a global amplitude ENVELOPE — the analog
 * of ring modulation on the beam intensity/deflection:
 *
 *    env(t) = 1 − E + E·sin( n·t + ω_e·T )
 *
 *    P(t, T) = env(t) · Σ_k [ x_k(t), y_k(t) ]
 *
 * With integer frequencies a_k, b_k, n the curve closes after one sweep
 * of t (period 2π); the animation never repeats while any drift, wobble
 * or envelope drift is non-zero, because T advances irrationally
 * relative to the phases.
 *
 * A "rib" — the corrugated, multiple-exposure texture of Laposky's
 * photographs — is just a low-amplitude oscillator with a high, nearly
 * equal frequency pair (e.g. 41:40): it superimposes small fast loops
 * along the carrier curve.
 * ===================================================================== */

(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var TANH4 = Math.tanh(4); // square-wave normalizer

  var WAVES = ['sine', 'triangle', 'saw', 'square'];

  /** Evaluate one waveform generator at phase angle th (radians). All
   *  waves are normalized to the range [-1, 1]. Square is a smoothed
   *  square (tanh-shaped) so the beam doesn't teleport between rails. */
  function wave(type, th) {
    switch (type) {
      case 'triangle':
        return (2 / Math.PI) * Math.asin(Math.sin(th));
      case 'saw': {
        var u = th / TAU;
        u = u - Math.floor(u);
        return 2 * u - 1;
      }
      case 'square':
        return Math.tanh(4 * Math.sin(th)) / TANH4;
      default:
        return Math.sin(th);
    }
  }

  /**
   * Beam position at sweep angle t and wall-clock time T.
   * @param oscs compiled oscillators:
   *   { wave, a, b, amp, phx, phy, drift, wobble, seed }  (radians / rad-per-sec)
   * @param env  compiled envelope { depth, freq, drift } or null
   */
  function pointAt(oscs, env, t, T) {
    var x = 0, y = 0;
    for (var k = 0; k < oscs.length; k++) {
      var o = oscs[k];
      var phx = o.phx + o.wobble * Math.sin(0.31 * T + o.seed);
      var phy = o.phy + o.drift * T;
      x += o.amp * wave(o.wave, o.a * t + phx);
      y += o.amp * wave(o.wave, o.b * t + phy);
    }
    var e = 1;
    if (env && env.depth > 0) {
      e = 1 - env.depth + env.depth * Math.sin(env.freq * t + env.drift * T);
    }
    return { x: x * e, y: y * e };
  }

  /** One full beam sweep: n points around t ∈ [0, 2π). */
  function sampleSweep(oscs, env, T, n, out) {
    out = out || new Array(n);
    for (var i = 0; i < n; i++) {
      out[i] = pointAt(oscs, env, (i / n) * TAU, T);
    }
    return out;
  }

  /** Maximum possible beam excursion (for autoscaling). Envelope peaks
   *  at 1, so the bound is the sum of amplitudes. */
  function maxRadius(oscs) {
    var sum = 0;
    for (var i = 0; i < oscs.length; i++) sum += Math.abs(oscs[i].amp);
    return sum || 1;
  }

  function gcd(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { var t = b; b = a % b; a = t; }
    return a || 1;
  }

  /** Reduced frequency ratio of an oscillator, e.g. {a:6,b:8} -> "3:4".
   *  Frequencies are rounded first: automation glides pass through
   *  non-integer values, and gcd on floats is garbage. */
  function ratio(o) {
    var a = Math.max(1, Math.round(o.a)), b = Math.max(1, Math.round(o.b));
    var g = gcd(a, b);
    return (a / g) + ':' + (b / g);
  }

  global.OscEngine = {
    WAVES: WAVES,
    wave: wave,
    pointAt: pointAt,
    sampleSweep: sampleSweep,
    maxRadius: maxRadius,
    ratio: ratio
  };
})(window);
