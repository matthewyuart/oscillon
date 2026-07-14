/* =====================================================================
 * Oscillon — UI, phosphor rendering & animation
 * Pedal-style HUD: tab strip selects one rectangular pedal at a time;
 * every numeric parameter is a rotary knob (drag vertically) with a
 * typable value beneath it.
 * ===================================================================== */
(function () {
  'use strict';

  var E = window.OscEngine;
  var RAD = Math.PI / 180;

  // ---- presets --------------------------------------------------------
  // Oscillator fields are in display units: frequencies are integers,
  // phases in degrees, drift in deg/s, wobble in degrees of phase depth.
  var PRESETS = {
    default: {
      color: '#cfe6ff',
      env: { depth: 0.29, freq: 6, drift: 30 },
      oscs: [
        { wave: 'saw', a: 4, b: 7, amp: 0.02, phx: 7, phy: 200, drift: 180, wobble: 115 },
        { wave: 'sine', a: 17, b: 14, amp: 0.79, phx: 98, phy: 90, drift: 180, wobble: 66 }
      ]
    },
    laposky: {
      color: '#cfe6ff',
      env: { depth: 0.22, freq: 2, drift: 30 },
      oscs: [
        { wave: 'sine', a: 3, b: 4, amp: 1, phx: 0, phy: 90, drift: 12, wobble: 40 },
        { wave: 'sine', a: 41, b: 40, amp: 0.08, phx: 0, phy: 90, drift: 140, wobble: 0 }
      ]
    },
    ribbon: {
      color: '#b9f0c8',
      env: { depth: 0.3, freq: 1, drift: 20 },
      oscs: [
        { wave: 'sine', a: 2, b: 3, amp: 1, phx: 0, phy: 90, drift: 8, wobble: 55 },
        { wave: 'sine', a: 29, b: 28, amp: 0.11, phx: 90, phy: 0, drift: 90, wobble: 0 }
      ]
    },
    starweb: {
      color: '#ffd9a0',
      env: { depth: 0.15, freq: 3, drift: 45 },
      oscs: [
        { wave: 'triangle', a: 5, b: 6, amp: 1, phx: 0, phy: 90, drift: 15, wobble: 30 },
        { wave: 'sine', a: 47, b: 46, amp: 0.06, phx: 0, phy: 90, drift: -160, wobble: 0 }
      ]
    },
    knot: {
      color: '#e6ccff',
      env: { depth: 0.1, freq: 2, drift: 15 },
      oscs: [
        { wave: 'sine', a: 3, b: 5, amp: 0.8, phx: 0, phy: 90, drift: 9, wobble: 30 },
        { wave: 'sine', a: 7, b: 9, amp: 0.35, phx: 45, phy: 135, drift: -14, wobble: 50 },
        { wave: 'sine', a: 53, b: 52, amp: 0.05, phx: 0, phy: 90, drift: 120, wobble: 0 }
      ]
    },
    squares: {
      color: '#ffb3a0',
      env: { depth: 0.18, freq: 2, drift: 25 },
      oscs: [
        { wave: 'square', a: 3, b: 4, amp: 0.9, phx: 0, phy: 90, drift: 6, wobble: 20 },
        { wave: 'sine', a: 37, b: 36, amp: 0.07, phx: 0, phy: 90, drift: 100, wobble: 0 }
      ]
    },
    pulse: {
      color: '#cfe6ff',
      env: { depth: 0.55, freq: 3, drift: 80 },
      oscs: [
        { wave: 'sine', a: 4, b: 5, amp: 1, phx: 0, phy: 90, drift: 10, wobble: 35 },
        { wave: 'sine', a: 44, b: 43, amp: 0.09, phx: 0, phy: 90, drift: 130, wobble: 0 }
      ]
    }
  };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  // ---- state ----------------------------------------------------------
  var state = {
    oscillators: clone(PRESETS.default.oscs),
    envelope: clone(PRESETS.default.env),
    penColor: PRESETS.default.color,
    persistence: 0.68,
    brightness: 1,
    density: 3050,
    size: 0.64,
    speed: 0.5,
    running: true,
    open: { oscs: [true, false], env: false, phos: false, motion: false }
  };

  // ---- canvas ----------------------------------------------------------
  var canvas = document.getElementById('canvas');
  var ctx = canvas.getContext('2d');
  var dpr = Math.max(1, window.devicePixelRatio || 1);
  var view = { w: 0, h: 0, cx: 0, cy: 0, scale: 1, reserve: 0, vreserve: 0 };

  var compiled = [];       // oscillators in radians / rad-per-sec
  var envCompiled = null;
  var colors = { soft: '', core: '' };
  var T = 0;               // wall-clock drift time (seconds, speed-scaled)
  var lastT = 0;

  function resize() {
    var rect = document.getElementById('stage').getBoundingClientRect();
    view.w = rect.width;
    view.h = rect.height;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    blank();
    layoutView();
  }

  // the dock floats over the right edge on wide screens and over the
  // bottom on narrow ones; keep the figure centered in the visible area
  function layoutView() {
    var dock = document.getElementById('dock');
    var narrow = view.w <= 860;
    view.reserve = narrow ? 0 : 336;
    view.vreserve = narrow && dock
      ? Math.min(dock.offsetHeight + 28, view.h * 0.55) : 0;
    view.cx = (view.w - view.reserve) / 2;
    view.cy = (view.h - view.vreserve) / 2;
    compile();
  }

  function blank() {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, view.w, view.h);
  }

  // ---- compile: display units -> engine units, autoscale, readout -----
  // Cheap; runs on every knob tick.
  function compile() {
    compiled = state.oscillators.map(function (o, k) {
      return {
        wave: o.wave,
        a: o.a, b: o.b, amp: o.amp,
        phx: o.phx * RAD,
        phy: o.phy * RAD,
        drift: o.drift * RAD,
        wobble: o.wobble * RAD,
        seed: k * 1.7
      };
    });
    envCompiled = {
      depth: state.envelope.depth,
      freq: state.envelope.freq,
      drift: state.envelope.drift * RAD
    };
    var margin = 48;
    view.scale = (Math.min(view.w - view.reserve, view.h - view.vreserve) / 2 - margin) /
      E.maxRadius(compiled) * state.size;
    updateReadout();
  }

  function computeColors() {
    var soft = clamp(0.10 * state.brightness, 0.01, 1);
    var core = clamp(0.22 * state.brightness, 0.02, 1);
    colors.soft = hexToRgba(state.penColor, soft);
    colors.core = hexToRgba(mixHex(state.penColor, '#ffffff', 0.65), core);
  }

  // persistence 0..0.98 -> per-frame fade toward black
  function fadeAlpha() {
    return 0.008 + Math.pow(1 - state.persistence, 2) * 0.35;
  }

  // ---- phosphor loop ---------------------------------------------------
  function tick(now) {
    requestAnimationFrame(tick);
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    if (!state.running || !view.w) return;

    T += dt * state.speed;

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0,0,0,' + fadeAlpha() + ')';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.globalCompositeOperation = 'lighter';

    var n = state.density;
    var s = state.size;
    var softR = 3 * s, softH = softR / 2;
    var coreR = 1.2 * s, coreH = coreR / 2;
    var TAU = Math.PI * 2;

    for (var i = 0; i < n; i++) {
      var p = E.pointAt(compiled, envCompiled, (i / n) * TAU, T);
      var px = view.cx + p.x * view.scale;
      var py = view.cy - p.y * view.scale;
      ctx.fillStyle = colors.soft;
      ctx.fillRect(px - softH, py - softH, softR, softR);
      if (i % 3 === 0) {
        ctx.fillStyle = colors.core;
        ctx.fillRect(px - coreH, py - coreH, coreR, coreR);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function togglePause() {
    state.running = !state.running;
    el('pause').textContent = state.running ? 'pause' : 'resume';
  }

  // ---- readout ---------------------------------------------------------
  function updateReadout() {
    var node = document.getElementById('readout');
    if (!node) return;
    var base = state.oscillators[0];
    node.innerHTML =
      '<b>' + state.oscillators.length + '</b> osc' +
      ' &nbsp;/&nbsp; <b>' + E.ratio(base) + '</b>' +
      ' &nbsp;/&nbsp; <b>' + state.density + '</b> pts';
  }

  // ---- rotary knob -----------------------------------------------------
  var SWEEP = 270; // degrees of rotation from min to max

  function knobCell(spec, get, set) {
    var cell = document.createElement('div');
    cell.className = 'kcell';
    cell.innerHTML =
      '<div class="klabel">' + spec.label + '</div>' +
      '<div class="knob"><div class="kline"></div></div>' +
      '<input class="num" type="number" inputmode="decimal"' +
      ' min="' + spec.min + '" max="' + spec.max + '" step="' + spec.step + '">';
    var k = cell.querySelector('.knob');
    var line = cell.querySelector('.kline');
    var num = cell.querySelector('.num');
    var dec = (String(spec.step).split('.')[1] || '').length;

    function fmt(v) { return dec ? Number(v).toFixed(dec) : String(Math.round(v)); }
    function paint() {
      var v = get();
      var ang = -SWEEP / 2 + SWEEP * (v - spec.min) / (spec.max - spec.min);
      line.style.transform = 'rotate(' + ang + 'deg)';
      if (document.activeElement !== num) num.value = fmt(v);
    }
    function commit(raw) {
      var v = parseFloat(raw);
      if (isNaN(v)) { paint(); return; }
      v = clamp(v, spec.min, spec.max);
      v = Math.round(v / spec.step) * spec.step;
      v = Number(v.toFixed(Math.max(dec, 4)));
      set(v);
      paint();
    }

    var dragging = false, startY = 0, startV = 0;
    k.addEventListener('pointerdown', function (e) {
      dragging = true; startY = e.clientY; startV = get();
      k.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    k.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      commit(startV + (startY - e.clientY) * (spec.max - spec.min) / 160);
    });
    k.addEventListener('pointerup', function () { dragging = false; });
    k.addEventListener('pointercancel', function () { dragging = false; });

    num.addEventListener('change', function () { commit(num.value); });
    num.addEventListener('keydown', function (e) { if (e.key === 'Enter') num.blur(); });

    paint();
    return cell;
  }

  var OSC_SPECS = [
    { k: 'a', label: 'freq x', min: 1, max: 64, step: 1 },
    { k: 'b', label: 'freq y', min: 1, max: 64, step: 1 },
    { k: 'amp', label: 'amp', min: 0, max: 1, step: 0.01 },
    { k: 'phx', label: 'ph x', min: 0, max: 360, step: 1 },
    { k: 'phy', label: 'ph y', min: 0, max: 360, step: 1 },
    { k: 'drift', label: 'drift', min: -180, max: 180, step: 1 },
    { k: 'wobble', label: 'wobble', min: 0, max: 180, step: 1 }
  ];

  // ---- tabs (toggles: any number of pedals can be open) ----------------
  function renderTabs() {
    var host = el('tabs');
    host.innerHTML = '';
    function add(label, isOpen, onClick) {
      var b = document.createElement('button');
      b.className = 'tab' + (isOpen ? ' active' : '');
      b.textContent = label;
      b.addEventListener('click', function () {
        onClick();
        renderTabs();
        renderPedals();
      });
      host.appendChild(b);
    }
    state.oscillators.forEach(function (o, i) {
      add('osc ' + (i + 1), state.open.oscs[i], function () {
        state.open.oscs[i] = !state.open.oscs[i];
      });
    });
    if (state.oscillators.length < 5) {
      add('+', false, function () {
        state.oscillators.push({ wave: 'sine', a: 5, b: 6, amp: 0.3, phx: 0, phy: 90, drift: -10, wobble: 25 });
        state.open.oscs.push(true);
        compile();
      });
    }
    add('envelope', state.open.env, function () { state.open.env = !state.open.env; });
    add('phosphor', state.open.phos, function () { state.open.phos = !state.open.phos; });
    add('motion', state.open.motion, function () { state.open.motion = !state.open.motion; });
  }

  // ---- pedals ----------------------------------------------------------
  function renderPedals() {
    var host = el('pedals');
    host.innerHTML = '';
    state.oscillators.forEach(function (o, i) {
      if (state.open.oscs[i]) host.appendChild(oscPedal(i));
    });
    if (state.open.env) host.appendChild(envPedal());
    if (state.open.phos) host.appendChild(phosPedal());
    if (state.open.motion) host.appendChild(motionPedal());
    layoutView();
  }

  function pedalBox(title) {
    var d = document.createElement('div');
    d.className = 'pedal';
    var h = document.createElement('div');
    h.className = 'phead';
    h.innerHTML = '<div class="btitle">' + title + '</div>';
    d.appendChild(h);
    return { box: d, head: h };
  }

  function oscPedal(idx) {
    var o = state.oscillators[idx];
    var p = pedalBox('osc ' + (idx + 1));
    var host = p.box, h = p.head;

    var ratio = document.createElement('span');
    ratio.className = 'pmeta';
    ratio.textContent = E.ratio(o);
    h.appendChild(ratio);

    if (state.oscillators.length > 1) {
      var del = document.createElement('button');
      del.className = 'pdel';
      del.textContent = '×';
      del.addEventListener('click', function () {
        state.oscillators.splice(idx, 1);
        state.open.oscs.splice(idx, 1);
        compile();
        renderTabs();
        renderPedals();
      });
      h.appendChild(del);
    }

    var seg = document.createElement('div');
    seg.className = 'seg';
    E.WAVES.forEach(function (w) {
      var b = document.createElement('button');
      b.textContent = { sine: 'sin', triangle: 'tri', saw: 'saw', square: 'sqr' }[w];
      if (o.wave === w) b.className = 'active';
      b.addEventListener('click', function () {
        seg.querySelectorAll('button').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        o.wave = w;
        compile();
      });
      seg.appendChild(b);
    });
    host.appendChild(seg);

    var grid = document.createElement('div');
    grid.className = 'kgrid';
    OSC_SPECS.forEach(function (sp) {
      grid.appendChild(knobCell(sp,
        function () { return o[sp.k]; },
        function (v) { o[sp.k] = v; ratio.textContent = E.ratio(o); compile(); }));
    });
    host.appendChild(grid);
    return host;
  }

  function envPedal() {
    var host = pedalBox('envelope').box;
    var grid = document.createElement('div');
    grid.className = 'kgrid narrow';
    grid.appendChild(knobCell({ label: 'depth', min: 0, max: 0.8, step: 0.01 },
      function () { return state.envelope.depth; },
      function (v) { state.envelope.depth = v; compile(); }));
    grid.appendChild(knobCell({ label: 'freq', min: 0, max: 8, step: 1 },
      function () { return state.envelope.freq; },
      function (v) { state.envelope.freq = v; compile(); }));
    grid.appendChild(knobCell({ label: 'drift', min: 0, max: 180, step: 1 },
      function () { return state.envelope.drift; },
      function (v) { state.envelope.drift = v; compile(); }));
    host.appendChild(grid);
    return host;
  }

  function phosPedal() {
    var host = pedalBox('phosphor').box;

    var crow = document.createElement('div');
    crow.className = 'crow';
    crow.innerHTML = '<span class="klabel">color</span>';
    var sw = document.createElement('button');
    sw.className = 'swatch';
    sw.style.background = state.penColor;
    crow.appendChild(sw);
    host.appendChild(crow);

    var pop = document.createElement('div');
    pop.className = 'wheel-pop';
    pop.hidden = true;
    host.appendChild(pop);
    buildWheel(pop, state.penColor, function (hex) {
      state.penColor = hex;
      sw.style.background = hex;
      computeColors();
    });
    sw.addEventListener('click', function (e) {
      e.stopPropagation();
      pop.hidden = !pop.hidden;
    });
    pop.addEventListener('click', function (e) { e.stopPropagation(); });

    var grid = document.createElement('div');
    grid.className = 'kgrid';
    grid.appendChild(knobCell({ label: 'persist', min: 0, max: 0.98, step: 0.01 },
      function () { return state.persistence; },
      function (v) { state.persistence = v; }));
    grid.appendChild(knobCell({ label: 'bright', min: 0.2, max: 2.5, step: 0.05 },
      function () { return state.brightness; },
      function (v) { state.brightness = v; computeColors(); }));
    grid.appendChild(knobCell({ label: 'points', min: 300, max: 4000, step: 50 },
      function () { return state.density; },
      function (v) { state.density = v; updateReadout(); }));
    grid.appendChild(knobCell({ label: 'size', min: 0.4, max: 1.4, step: 0.01 },
      function () { return state.size; },
      function (v) { state.size = v; compile(); }));
    host.appendChild(grid);
    return host;
  }

  function motionPedal() {
    var host = pedalBox('motion').box;
    var grid = document.createElement('div');
    grid.className = 'kgrid solo';
    grid.appendChild(knobCell({ label: 'speed', min: 0, max: 4, step: 0.05 },
      function () { return state.speed; },
      function (v) { state.speed = v; }));
    host.appendChild(grid);

    var pgrid = document.createElement('div');
    pgrid.className = 'pgrid';
    var names = {
      default: 'default', laposky: 'laposky', ribbon: 'ribbon',
      starweb: 'star web', knot: 'knot', squares: 'squares', pulse: 'pulse'
    };
    Object.keys(names).forEach(function (key) {
      var b = document.createElement('button');
      b.className = 'pbtn';
      b.textContent = names[key];
      b.addEventListener('click', function () { applyPreset(key); });
      pgrid.appendChild(b);
    });
    var rnd = document.createElement('button');
    rnd.className = 'pbtn';
    rnd.textContent = 'random';
    rnd.addEventListener('click', randomize);
    pgrid.appendChild(rnd);
    host.appendChild(pgrid);
    return host;
  }

  // ---- presets / randomize ----------------------------------------------
  function afterConfigChange() {
    // keep the open flags aligned with the (possibly shorter) oscillator list
    state.open.oscs = state.oscillators.map(function (o, i) {
      return !!state.open.oscs[i];
    });
    compile();
    renderTabs();
    renderPedals();
  }

  function applyPreset(name) {
    var p = PRESETS[name];
    if (!p) return;
    state.oscillators = clone(p.oscs);
    state.envelope = clone(p.env);
    state.penColor = p.color;
    computeColors();
    afterConfigChange();
  }

  function rint(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function randomize() {
    var pairs = [[2, 3], [3, 4], [3, 5], [4, 5], [5, 6], [2, 5], [3, 7], [5, 7]];
    var pk = pick(pairs);
    var m = rint(24, 56);
    state.oscillators = [
      {
        wave: pick(['sine', 'sine', 'sine', 'triangle', 'saw', 'square']),
        a: pk[0], b: pk[1], amp: 1,
        phx: rint(0, 359), phy: rint(0, 359),
        drift: rint(-30, 30), wobble: rint(15, 90)
      },
      {
        wave: 'sine',
        a: m + 1, b: m,
        amp: Number((0.04 + Math.random() * 0.09).toFixed(2)),
        phx: rint(0, 359), phy: rint(0, 359),
        drift: rint(60, 180) * (Math.random() < 0.5 ? -1 : 1),
        wobble: 0
      }
    ];
    state.envelope = {
      depth: Number((Math.random() * 0.4).toFixed(2)),
      freq: rint(1, 4),
      drift: rint(10, 90)
    };
    afterConfigChange();
  }

  // ---- color wheel (HSV-ish disc + lightness) ------------------------
  function buildWheel(container, initialHex, onChange) {
    container.innerHTML = '';
    var size = 150;
    var cv = document.createElement('canvas');
    cv.width = size; cv.height = size; cv.className = 'wheel-disc';
    var marker = document.createElement('div'); marker.className = 'wheel-marker';
    var wrap = document.createElement('div'); wrap.className = 'wheel-wrap';
    wrap.appendChild(cv); wrap.appendChild(marker);

    var light = document.createElement('input');
    light.type = 'range'; light.min = 0; light.max = 100; light.step = 1;
    light.className = 'wheel-light';

    var hexRow = document.createElement('div'); hexRow.className = 'wheel-hex';
    var hexIn = document.createElement('input'); hexIn.type = 'text'; hexIn.maxLength = 7;
    hexRow.appendChild(hexIn);

    container.appendChild(wrap);
    container.appendChild(light);
    container.appendChild(hexRow);

    var dctx = cv.getContext('2d');
    var hsl = hexToHsl(initialHex); // { h:0-360, s:0-1, l:0-100 }

    function renderDisc() {
      var img = dctx.createImageData(size, size);
      var d = img.data, R = size / 2;
      for (var y = 0; y < size; y++) {
        for (var x = 0; x < size; x++) {
          var dx = x - R, dy = y - R, dist = Math.sqrt(dx * dx + dy * dy), idx = (y * size + x) * 4;
          if (dist > R) { d[idx + 3] = 0; continue; }
          var h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
          var rgb = hslToRgb(h, Math.min(1, dist / R), hsl.l / 100);
          d[idx] = rgb[0]; d[idx + 1] = rgb[1]; d[idx + 2] = rgb[2]; d[idx + 3] = 255;
        }
      }
      dctx.putImageData(img, 0, 0);
    }
    function placeMarker() {
      var R = size / 2, ang = hsl.h * Math.PI / 180, rad = hsl.s * R;
      marker.style.left = (R + Math.cos(ang) * rad) + 'px';
      marker.style.top = (R + Math.sin(ang) * rad) + 'px';
    }
    function emit(fire) {
      var hex = hslToHex(hsl.h, hsl.s, hsl.l / 100);
      hexIn.value = hex.toUpperCase();
      marker.style.background = hex;
      if (fire !== false) onChange(hex);
    }
    function fromPointer(e) {
      var rect = cv.getBoundingClientRect(), R = size / 2;
      var x = (e.clientX - rect.left) * (size / rect.width) - R;
      var y = (e.clientY - rect.top) * (size / rect.height) - R;
      hsl.h = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
      hsl.s = Math.min(1, Math.sqrt(x * x + y * y) / R);
      placeMarker(); emit(true);
    }

    var dragging = false;
    wrap.addEventListener('pointerdown', function (e) { dragging = true; wrap.setPointerCapture(e.pointerId); fromPointer(e); });
    wrap.addEventListener('pointermove', function (e) { if (dragging) fromPointer(e); });
    wrap.addEventListener('pointerup', function () { dragging = false; });
    wrap.addEventListener('pointercancel', function () { dragging = false; });

    light.value = hsl.l;
    light.addEventListener('input', function () { hsl.l = parseFloat(light.value); renderDisc(); emit(true); });
    hexIn.addEventListener('change', function () {
      var v = hexIn.value.trim();
      if (/^#?[0-9a-fA-F]{6}$/.test(v)) {
        if (v[0] !== '#') v = '#' + v;
        hsl = hexToHsl(v); light.value = hsl.l; renderDisc(); placeMarker(); emit(true);
      }
    });

    renderDisc(); placeMarker();
    hexIn.value = initialHex.toUpperCase();
    marker.style.background = initialHex;
  }

  // ---- helpers -------------------------------------------------------
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function hexToRgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function mixHex(hexA, hexB, t) {
    var a = hexA.replace('#', ''), b = hexB.replace('#', '');
    if (a.length === 3) a = a[0] + a[0] + a[1] + a[1] + a[2] + a[2];
    if (b.length === 3) b = b[0] + b[0] + b[1] + b[1] + b[2] + b[2];
    var na = parseInt(a, 16), nb = parseInt(b, 16), out = '#';
    for (var i = 16; i >= 0; i -= 8) {
      var v = Math.round(((na >> i) & 255) * (1 - t) + ((nb >> i) & 255) * t);
      out += ('0' + v.toString(16)).slice(-2);
    }
    return out;
  }
  function hslToRgb(h, s, l) {
    var c = (1 - Math.abs(2 * l - 1)) * s, hp = h / 60, x = c * (1 - Math.abs(hp % 2 - 1)), r, g, b;
    if (hp < 1) { r = c; g = x; b = 0; } else if (hp < 2) { r = x; g = c; b = 0; }
    else if (hp < 3) { r = 0; g = c; b = x; } else if (hp < 4) { r = 0; g = x; b = c; }
    else if (hp < 5) { r = x; g = 0; b = c; } else { r = c; g = 0; b = x; }
    var m = l - c / 2;
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }
  function hslToHex(h, s, l) {
    return '#' + hslToRgb(h, s, l).map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
  }
  function hexToHsl(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min, s = 0, hue = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === r) hue = ((g - b) / d) % 6;
      else if (max === g) hue = (b - r) / d + 2;
      else hue = (r - g) / d + 4;
      hue *= 60; if (hue < 0) hue += 360;
    }
    return { h: hue, s: s, l: l * 100 };
  }

  // ---- wiring ----------------------------------------------------------
  function el(id) { return document.getElementById(id); }

  function exportPng() {
    // the canvas is opaque (black base + accumulated phosphor), save as-is
    var link = document.createElement('a');
    link.download = 'oscillon.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  document.addEventListener('click', function () {
    document.querySelectorAll('.wheel-pop').forEach(function (p) { p.hidden = true; });
  });

  // ---- boot ----------------------------------------------------------
  el('pause').addEventListener('click', togglePause);
  el('clear').addEventListener('click', blank);
  el('export').addEventListener('click', exportPng);
  window.addEventListener('resize', resize);
  renderTabs();
  renderPedals();
  computeColors();
  resize();
  lastT = performance.now();
  requestAnimationFrame(tick);
})();
