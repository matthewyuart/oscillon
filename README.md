# Oscillon

An oscilloscope drawing instrument for **oscillons** — the "electronic
abstractions" pioneered by **Ben Laposky** in the 1950s, who summed and
modulated waveform generators into a scope's deflection plates and
photographed the drifting figures on film.

Live at [matthewyu.dev/play](https://matthewyu.dev/play).

## Run it

No build step, no dependencies. Serve the folder over HTTP:

```bash
python3 -m http.server 8125
# open http://localhost:8125
```

## The formula

Each **oscillator** k feeds one wave into the x deflection and one into the
y deflection, sharing an amplitude and a waveform shape:

```
x_k(t) = A_k · w_k( a_k·t + φx_k + W_k·sin(0.31·T) )
y_k(t) = A_k · w_k( b_k·t + φy_k + δ_k·T )
```

- `t ∈ [0, 2π)` sweeps the beam once around the figure (with integer
  frequencies the curve closes after one sweep).
- `T` is wall-clock time. Two slow phase motions make the figure undulate:
  **drift** `δ` (linear, y axis → the figure precesses) and **wobble** `W`
  (sinusoidal, x axis → it breathes and folds).
- `w_k` is the waveform: **sine**, **triangle**, **sawtooth**, or a
  smoothed **square** — the same generators Laposky patched together.

The whole sum is squeezed by a global amplitude **envelope**:

```
env(t)  = 1 − E + E·sin( n·t + ω_e·T )
P(t, T) = env(t) · Σ_k [ x_k(t), y_k(t) ]
```

The ribbed, multiple-exposure texture of Laposky's photographs is a
low-amplitude oscillator with a *high, nearly equal* frequency pair
(e.g. 41:40): it superimposes small fast loops along the carrier curve.
The phosphor look is honest simulation — each frame the screen fades a
little toward black and the new sweep is drawn with additive blending,
so overlapping traces bloom like a long film exposure of a CRT.

## Controls

| Control | Meaning |
| --- | --- |
| **freq x / y** | integer wave counts per sweep (their ratio sets the base figure) |
| **amp** | the oscillator's share of the beam deflection |
| **ph x / y** | starting phase per axis (90° apart = circle-like) |
| **drift** | linear phase rotation in °/s — precession |
| **wobble** | sinusoidal phase depth in ° — breathing/folding |
| **waveform** | sin / tri / saw / sqr per oscillator |
| **envelope** | depth, frequency (lobes), and drift of the amplitude pinch |
| **persist** | how slowly the phosphor fades (trail length) |
| **bright / points / size** | beam energy, samples per sweep, figure scale |
| **speed** | global time multiplier (0 = frozen figure, still glowing) |

### Features

- Tabs are toggles — open any number of pedals at once; they stack and scroll
- 1–5 oscillators (`+` tab adds, `×` in the pedal header removes)
- Per-oscillator waveform selector (sin / tri / saw / sqr)
- **Audio** pedal — the figure as sound: the same waveform sum traced at
  audio rate, x into the left ear, y into the right (XY oscilloscope
  music), with pitch and volume knobs
- **Rec** — records the canvas (plus audio when on) to a video file
- **Auto** — random automation: parameters glide to new targets every few
  seconds and the knobs visibly turn on their own
- Phosphor color wheel (hue/saturation disc + lightness + hex)
- Presets (Default, Laposky, Ribbon, Star web, Knot, Squares, Pulse, Random)
- Pause / clear / rec / auto / export in the top bar
- Responsive: dock floats right on desktop, bottom sheet on mobile
  (the figure re-centers in the visible area either way)

## Deploy

`./build.sh` bundles everything into a single self-contained file at
`dist/oscillon.html` (~39 KB, no dependencies) — drop it on any static
host as-is.

### Look & feel

Industrial instrument HUD on an all-black scope screen: a tab strip
toggles rectangular **pedal** boxes (subtle dot grid, shared corner
radius, sized to content). Every numeric parameter is a minimal
**rotary knob** — a circle with one indicator line — dragged
vertically, with a typable value beneath. Monospace type, all-caps
micro-labels, corner-bracket titles. No prose, just utility.

## Files

```
index.html      stage + top bar + tab/pedal dock
styles.css      industrial mono theme, knobs, pedals, tabs
src/engine.js   pure math: waveform sums, envelope, autoscale
src/ui.js       state, phosphor rendering, knob + pedal UI, presets
build.sh        bundles the above into dist/oscillon.html
```

## Credits

- **Oscillons** — Ben Laposky, *Electronic Abstractions* (1950s)
