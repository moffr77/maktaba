/* ============================================================
   السبورة - محرّك رسم على سبورة + شرح صوتي عربي
   ملف واحد، من غير أي باك-إند ومن غير أي طلب نت.
   ============================================================ */
(function () {
  'use strict';

  /* ------------------------------ إعدادات ------------------------------ */
  var CFG = {
    padX: 0.055,
    padY: 0.035,
    titleZone: 0.115,
    minStepMs: 2400,
    wordMs: 360,
    drawShare: 0.55,
    labelDelay: 0.45,
    maxExtraSpeechMs: 12000,
    audioPadMs: 450
  };

  var COLORS = {
    chalk: '#f2f6ef',
    warm: '#ffdf8a',
    sky: '#9ad4ff',
    green: '#a9edc0',
    pink: '#ffb8cd',
    dim: 'rgba(242,246,239,0.55)'
  };

  var AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

  /* ------------------------------ حالة ------------------------------ */
  var state = {
    script: null,
    steps: [],
    total: 0,
    elapsed: 0,
    playing: false,
    speed: 1,
    muted: false,
    curStep: -1,
    lastTs: 0,
    timer: 0,
    guardUntil: 0,
    audit: null,
    staticMode: false,
    mirror: true,
    W: 800,
    H: 500
  };

  var canvas, ctx, frameEl, fillEl, captionEl, stepLabelEl, timeLabelEl,
      playBtn, stepListEl, badgeEl, scriptSelect, muteChk, speedSelect, seekBar;

  /* ------------------------------ أدوات ------------------------------ */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function arNum(n) { return String(n).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; }); }
  function fmtTime(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    return arNum(Math.floor(s / 60)) + ':' + arNum(('0' + (s % 60)).slice(-2));
  }
  function color(c) {
    if (!c) return COLORS.chalk;
    return COLORS[c] || c;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------ هندسة الإطار ------------------------------ */
  function plot(W, H) {
    var top = H * CFG.titleZone;
    var padX = W * CFG.padX;
    var padY = H * CFG.padY;
    var w = W - padX * 2;
    var h = H - top - padY * 2;
    return { x: padX, y: top + padY, w: w, h: h, u: Math.min(w, h), W: W, H: H };
  }
  // تحويل الإحداثيات (0..1) لبكسلات. لو المرآة شغالة، x=0 يبقى على أقصى اليمين
  function px(P, xy) {
    var fx = state.mirror ? 1 - xy[0] : xy[0];
    return [P.x + fx * P.w, P.y + xy[1] * P.h];
  }
  function ptOf(P, v) {
    if (!v) return [0, 0];
    if (Array.isArray(v)) return px(P, v);
    return px(P, [v.x || 0, v.y || 0]);
  }

  /* ------------------------------ خلفية السبورة ------------------------------ */
  var noiseTile = null;
  function getNoise() {
    if (noiseTile) return noiseTile;
    var c = document.createElement('canvas');
    c.width = 180; c.height = 180;
    var nctx = c.getContext('2d');
    var rnd = mulberry32(99);
    for (var i = 0; i < 2600; i++) {
      var a = rnd() * 0.06;
      nctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
      nctx.fillRect(rnd() * 180, rnd() * 180, 1, 1);
    }
    noiseTile = c;
    return c;
  }

  function drawBoard(g, W, H) {
    var lg = g.createLinearGradient(0, 0, W, H);
    lg.addColorStop(0, '#153429');
    lg.addColorStop(0.45, '#113027');
    lg.addColorStop(1, '#0b2019');
    g.fillStyle = lg;
    g.fillRect(0, 0, W, H);

    // توهج خفيف في النص
    var rg = g.createRadialGradient(W * 0.5, H * 0.42, H * 0.1, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    rg.addColorStop(0, 'rgba(120,200,165,0.16)');
    rg.addColorStop(1, 'rgba(0,0,0,0.42)');
    g.fillStyle = rg;
    g.fillRect(0, 0, W, H);

    // حبيبات الطباشير
    g.save();
    g.globalAlpha = 0.5;
    var pat = g.createPattern(getNoise(), 'repeat');
    g.fillStyle = pat;
    g.fillRect(0, 0, W, H);
    g.restore();

    // خطوط مسح خفيفة
    g.save();
    g.globalAlpha = 0.05;
    g.strokeStyle = '#dff5e6';
    g.lineWidth = H * 0.05;
    for (var i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(W * (0.05 + i * 0.32), H);
      g.quadraticCurveTo(W * (0.2 + i * 0.3), H * 0.5, W * (0.35 + i * 0.3), H * 0.02);
      g.stroke();
    }
    g.restore();
  }

  function drawTitle(g, P) {
    var t = state.script ? (state.script.title || state.script.lesson || '') : '';
    if (!t) return;
    var size = Math.min(P.W * 0.042, P.H * 0.075);
    g.save();
    g.font = '700 ' + size + 'px Cairo, "Noto Sans Arabic", "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.direction = 'rtl';
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = size * 0.35;
    g.fillStyle = 'rgba(242,246,239,0.94)';
    g.fillText(t, P.W / 2, P.H * 0.062);
    var w = g.measureText(t).width;
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(242,246,239,0.30)';
    g.lineWidth = Math.max(1, size * 0.055);
    g.beginPath();
    g.moveTo(P.W / 2 - w / 2, P.H * 0.062 + size * 0.72);
    g.quadraticCurveTo(P.W / 2, P.H * 0.062 + size * 0.92, P.W / 2 + w / 2, P.H * 0.062 + size * 0.72);
    g.stroke();
    g.restore();
  }

  /* ------------------------------ رسم العناصر ------------------------------ */
  function jitter(pts, seed, amt) {
    var rnd = mulberry32(seed * 7919 + 13);
    return pts.map(function (p) {
      return [p[0] + (rnd() - 0.5) * amt, p[1] + (rnd() - 0.5) * amt];
    });
  }

  function strokePartial(g, pts, t) {
    var total = 0, i, seg = [];
    for (i = 1; i < pts.length; i++) {
      var d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      seg.push(d); total += d;
    }
    if (total <= 0) return;
    var remain = total * clamp(t, 0, 1);
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (i = 1; i < pts.length; i++) {
      if (remain <= 0) break;
      var f = Math.min(1, remain / (seg[i - 1] || 1e-6));
      g.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f,
               pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f);
      remain -= seg[i - 1];
    }
    g.stroke();
  }

  function chalkStroke(g, pts, t, col, width, seed) {
    if (!pts || pts.length < 2 || t <= 0) return;
    var w = Math.max(1, width);
    g.save();
    g.strokeStyle = col;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.globalAlpha = 0.95;
    g.lineWidth = w;
    strokePartial(g, pts, t);
    g.globalAlpha = 0.20;
    g.lineWidth = w * 2.3;
    strokePartial(g, jitter(pts, seed || 1, w * 0.9), t);
    g.restore();
  }

  function arrowHead(g, a, b, size, col, t) {
    var s = size * clamp((t - 0.8) / 0.2, 0, 1);
    if (s < 1) return;
    var ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    g.save();
    g.strokeStyle = col;
    g.lineWidth = Math.max(1.6, size * 0.22);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(b[0] - Math.cos(ang - 0.45) * s, b[1] - Math.sin(ang - 0.45) * s);
    g.lineTo(b[0], b[1]);
    g.lineTo(b[0] - Math.cos(ang + 0.45) * s, b[1] - Math.sin(ang + 0.45) * s);
    g.stroke();
    g.restore();
  }

  // Catmull-Rom -> نقاط أكتر لنفس المنحنى
  function smooth(pts, steps) {
    if (pts.length < 3) return pts.slice();
    var out = [], i, j;
    var p = [pts[0]].concat(pts, [pts[pts.length - 1]]);
    for (i = 1; i < p.length - 2; i++) {
      for (j = 0; j < steps; j++) {
        var t = j / steps, t2 = t * t, t3 = t2 * t;
        var p0 = p[i - 1], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2];
        out.push([
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function bbox(pts) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(function (p) {
      if (p[0] < x0) x0 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0];
      if (p[1] > y1) y1 = p[1];
    });
    return [x0, y0, x1, y1];
  }

  var _lastBox = null;
  var labelBoxes = [];   // مستطيلات الليبلز المرسومة في الفريم، عشان نمنع التراكب
  var elementBoxes = []; // الأشكال المرسومة في الفريم، عشان الليبل يتجنّبها

  // بنسجّل صندوق الشكل النهائي (مش المتحرك) عشان الليبل يفضل ثابت
  function registerObstacle(P, el) {
    if (!el || !el.op) return;
    var pad = Math.max(4, P.u * 0.008);
    var b = null, hole = null, bb;
    if (el.op === 'circle') {
      var c = px(P, [el.cx || 0, el.cy || 0]), r = (el.r || 0.05) * P.u;
      b = [c[0] - r - pad, c[1] - r - pad, c[0] + r + pad, c[1] + r + pad];
      var ri = r - pad * 3;
      if (ri > 34) hole = [c[0] - ri, c[1] - ri, c[0] + ri, c[1] + ri];
    } else if (el.op === 'rect') {
      var p0 = el.from ? ptOf(P, el.from) : px(P, [el.x || 0, el.y || 0]);
      var p1 = el.to ? ptOf(P, el.to) : px(P, [(el.x || 0) + (el.w || 0.2), (el.y || 0) + (el.h || 0.2)]);
      var rx0 = Math.min(p0[0], p1[0]), rx1 = Math.max(p0[0], p1[0]);
      var ry0 = Math.min(p0[1], p1[1]), ry1 = Math.max(p0[1], p1[1]);
      b = [rx0 - pad, ry0 - pad, rx1 + pad, ry1 + pad];
      if (rx1 - rx0 > 90 && ry1 - ry0 > 40) hole = [rx0 + pad * 2, ry0 + pad * 2, rx1 - pad * 2, ry1 - pad * 2];
    } else if (el.op === 'line' || el.op === 'arrow') {
      var la = el.from ? ptOf(P, el.from) : px(P, [el.x1 || 0, el.y1 || 0]);
      var lb = el.to ? ptOf(P, el.to) : px(P, [el.x2 || 0, el.y2 || 0]);
      bb = bbox([la, lb]);
      b = [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad];
    } else if (el.op === 'path') {
      var raw = (el.points || []).map(function (p) { return px(P, p); });
      if (!raw.length) return;
      if (el.closed) raw = raw.concat([raw[0]]);
      var pts2 = el.smooth ? smooth(raw, 12) : raw;
      bb = bbox(pts2);
      b = [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad];
      if (el.closed && bb[2] - bb[0] > 90 && bb[3] - bb[1] > 40)
        hole = [bb[0] + pad * 2, bb[1] + pad * 2, bb[2] - pad * 2, bb[3] - pad * 2];
    } else if (el.op === 'wave') {
      var wa, wb;
      if (el.from && el.to) { wa = ptOf(P, el.from); wb = ptOf(P, el.to); }
      else {
        var wx = el.x || 0, wy = el.y || 0, ww = el.w || 0.4, wh = el.h || 0.1;
        wa = px(P, [wx, wy + wh / 2]); wb = px(P, [wx + ww, wy + wh / 2]);
      }
      var amp = (el.amp || (el.h ? el.h * 0.28 : 0.012)) * P.u;
      b = [Math.min(wa[0], wb[0]) - pad, Math.min(wa[1], wb[1]) - amp - pad,
           Math.max(wa[0], wb[0]) + pad, Math.max(wa[1], wb[1]) + amp + pad];
    }
    if (b) elementBoxes.push({ b: b, hole: hole, el: el });
  }

  function elHits(b, owner) {
    for (var i = 0; i < elementBoxes.length; i++) {
      var o = elementBoxes[i];
      if (owner && o.el === owner) continue;
      var t = o.b;
      if (!(b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue;
      if (o.hole) {
        var h = o.hole;
        if (b[0] >= h[0] && b[2] <= h[2] && b[1] >= h[1] && b[3] <= h[3]) continue;
      }
      return true;
    }
    return false;
  }

  function lblBox(x, y, maxW, blockH, align) {
    var x0 = align === 'center' ? x - maxW / 2 : (align === 'right' ? x - maxW : x);
    return [x0, y - blockH / 2, x0 + maxW, y + blockH / 2];
  }
  function lblHits(b) {
    for (var i = 0; i < labelBoxes.length; i++) {
      var o = labelBoxes[i];
      if (b[0] < o[2] + 4 && b[2] > o[0] - 4 && b[1] < o[3] + 4 && b[3] > o[1] - 4) return true;
    }
    return false;
  }
  function fitIn(x, y, maxW, blockH, align, P) {
    var L = P.x + 6, R = P.x + P.w - 6, T = P.y + 4, B = P.y + P.h - 4;
    var cx = (L + R) / 2, cy = (T + B) / 2;
    if (align === 'center') x = (R - L > maxW) ? clamp(x, L + maxW / 2, R - maxW / 2) : cx;
    else if (align === 'right') x = (R - L > maxW) ? clamp(x, L + maxW, R) : cx;
    else x = (R - L > maxW) ? clamp(x, L, R - maxW) : cx;
    y = (B - T > blockH) ? clamp(y, T + blockH / 2, B - blockH / 2) : cy;
    return [x, y];
  }
  // لو المكان مشغول، نزحزح لأقرب مكان فاضي (تحت/فوق/جنب)
  // لو المكان مشغول (ليبل تاني أو شكل مرسوم)، نزحزحه لأقرب مكان فاضي — ٤ محاولات
  function placeLabel(x, y, maxW, blockH, align, P, avoid, owner) {
    var f = fitIn(x, y, maxW, blockH, align, P);
    x = f[0]; y = f[1];
    function free(bx, by) {
      var b = lblBox(bx, by, maxW, blockH, align);
      return !lblHits(b) && !elHits(b, owner);
    }
    if (!avoid || free(x, y)) return [x, y];
    var stepY = blockH + 10, stepX = Math.min(maxW * 0.55, P.w * 0.1) + 12;
    var tries = [[0, stepY], [0, -stepY], [stepX, 0], [-stepX, 0]];
    for (var i = 0; i < tries.length; i++) {
      var c = fitIn(x + tries[i][0], y + tries[i][1], maxW, blockH, align, P);
      if (free(c[0], c[1])) return c;
    }
    return [x, y];
  }
  function auditBox(kind, box) {
    _lastBox = box;
    if (state.audit) state.audit.push({ kind: kind, box: box });
  }

  /* الليبل: افتراضياً على يمين العنصر (زي القراءة العربية)،
     وممكن نغيّرها بـ labelSide: left | right | top | bottom،
     أو نحدّد مكانها بالظبط بـ labelAt: [x, y] */
  function drawLabel(g, P, el, lt, anchor) {
    var t = clamp((lt - CFG.labelDelay) / (1 - CFG.labelDelay), 0, 1);
    if (t <= 0 || !el.label) return;
    var e = easeOutCubic(t);
    var size = Math.min((el.labelSize || 0.042) * P.u, P.w * 0.028);
    var lines = String(el.label).split('\n');
    var lh = size * 1.3;
    g.save();
    g.font = '600 ' + size + 'px Cairo, "Noto Sans Arabic", "Segoe UI", sans-serif';
    g.textBaseline = 'middle';
    g.direction = 'rtl';
    var maxW = 0;
    lines.forEach(function (l) { maxW = Math.max(maxW, g.measureText(l).width); });
    var blockH = lines.length * lh;
    var box = _lastBox || [anchor[0], anchor[1], anchor[0], anchor[1]];
    var gap = Math.max(8, P.u * 0.024);
    var side = el.labelSide || 'right';
    var ax, ay, align;

    // لو العنصر كبير والليبل يدخل جواه، نكتبه في النص (زي وعاء أو دايرة)
    if (!el.labelAt && !el.labelSide && (el.op === 'rect' || el.op === 'circle')) {
      var bw = box[2] - box[0], bh = box[3] - box[1];
      if (bw > maxW + 16 && bh > blockH + 12) side = 'inside';
    }

    if (el.labelAt) {
      var p = px(P, el.labelAt);
      ax = p[0]; ay = p[1]; align = 'center';
    } else if (side === 'inside') {
      ax = (box[0] + box[2]) / 2;
      ay = (box[1] + box[3]) / 2;
      align = 'center';
    } else {
      if (side === 'right' || side === 'left') {
        ay = (box[1] + box[3]) / 2;
        if (side === 'right') {
          ax = box[2] + gap + maxW;   // الكتلة تبدأ من حدّ العنصر اليمين
          align = 'right';
          if (ax > P.W - 4) side = 'left';
        }
        if (side === 'left') {
          ax = box[0] - gap;
          align = 'right';
          if (ax - maxW < 4) side = 'top';
        }
      }
      if (side === 'top' || side === 'bottom') {
        align = 'center';
        ax = (box[0] + box[2]) / 2;
        ay = side === 'top' ? (box[1] - gap - blockH / 2) : (box[3] + gap + blockH / 2);
      }
    }

    var placed = placeLabel(ax, ay, maxW, blockH, align, P, !el.labelAt, el);
    ax = placed[0]; ay = placed[1];
    labelBoxes.push(lblBox(ax, ay, maxW, blockH, align));

    g.globalAlpha = e;
    g.shadowColor = 'rgba(0,0,0,0.85)';
    g.shadowBlur = size * 0.45;
    g.fillStyle = color(el.labelColor || el.color);
    g.textAlign = align;
    var startY = ay - blockH / 2 + lh / 2 + (1 - e) * size * 0.5;
    lines.forEach(function (l, i) { g.fillText(l, ax, startY + i * lh); });
    g.restore();

    var bx0 = align === 'center' ? ax - maxW / 2 : (align === 'right' ? ax - maxW : ax);
    var bx1 = align === 'center' ? ax + maxW / 2 : (align === 'right' ? ax : ax + maxW);
    auditBox('label:' + (el.label || ''), [bx0, ay - blockH / 2, bx1, ay + blockH / 2]);
    if (state.audit && !el.labelAt) {
      state.audit.push({ kind: 'labelSide', box: [bx0, box[2], 0, 0] });
    }
  }

  function drawElement(g, P, el, t, idx) {
    if (!el || !el.op) return;
    var col = color(el.color);
    var width = (el.width || 2.4);
    var lw = Math.max(1, width * (P.u / 500));
    var lwAbs = Math.max(1.2, width * Math.max(0.6, P.u / 420));
    var anchor = [P.W / 2, P.H / 2];

    if (el.op === 'circle') {
      var c = px(P, [el.cx || 0, el.cy || 0]);
      var r = (el.r || 0.05) * P.u;
      var s = easeOutBack(clamp(t / 0.85, 0, 1));
      var rr = Math.max(0.4, r * s);
      g.save();
      if (el.fill) {
        g.globalAlpha = 0.10 * clamp(t * 1.6, 0, 1);
        g.fillStyle = col;
        g.beginPath(); g.arc(c[0], c[1], rr, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 0.95;
      g.strokeStyle = col;
      g.lineWidth = lwAbs;
      g.beginPath(); g.arc(c[0], c[1], rr, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 0.18;
      g.lineWidth = lwAbs * 2.2;
      g.beginPath(); g.arc(c[0], c[1], rr, 0, Math.PI * 2); g.stroke();
      g.restore();
      anchor = [c[0], c[1] - rr];
      auditBox('circle', [c[0] - rr - lwAbs, c[1] - rr - lwAbs, c[0] + rr + lwAbs, c[1] + rr + lwAbs]);
    }

    else if (el.op === 'line' || el.op === 'arrow') {
      var a = el.from ? ptOf(P, el.from) : px(P, [el.x1 || 0, el.y1 || 0]);
      var b = el.to ? ptOf(P, el.to) : px(P, [el.x2 || 0, el.y2 || 0]);
      chalkStroke(g, [a, b], t, col, lwAbs, idx + 1);
      if (el.op === 'arrow') arrowHead(g, a, b, Math.max(9, P.u * 0.038), col, t);
      anchor = [(a[0] + b[0]) / 2, Math.min(a[1], b[1])];
      auditBox(el.op, bbox([a, b]));
    }

    else if (el.op === 'rect') {
      var p0 = el.from ? ptOf(P, el.from) : px(P, [el.x || 0, el.y || 0]);
      var p1 = el.to ? ptOf(P, el.to) : px(P, [(el.x || 0) + (el.w || 0.2), (el.y || 0) + (el.h || 0.2)]);
      var pts = [[p0[0], p0[1]], [p1[0], p0[1]], [p1[0], p1[1]], [p0[0], p1[1]], [p0[0], p0[1]]];
      if (el.fill) {
        g.save();
        g.globalAlpha = 0.08 * clamp(t * 1.5, 0, 1);
        g.fillStyle = col;
        g.fillRect(Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.abs(p1[0] - p0[0]), Math.abs(p1[1] - p0[1]));
        g.restore();
      }
      chalkStroke(g, pts, t, col, lwAbs, idx + 1);
      anchor = [(p0[0] + p1[0]) / 2, Math.min(p0[1], p1[1])];
      auditBox('rect', bbox(pts));
    }

    else if (el.op === 'path') {
      var raw = (el.points || []).map(function (p) { return px(P, p); });
      if (el.closed && raw.length) raw = raw.concat([raw[0]]);
      var pts2 = el.smooth ? smooth(raw, 12) : raw;
      if (el.closed) pts2 = pts2.concat([pts2[0]]);
      chalkStroke(g, pts2, t, col, lwAbs, idx + 1);
      if (el.arrowEnd && pts2.length > 1) {
        arrowHead(g, pts2[Math.max(0, pts2.length - 4)], pts2[pts2.length - 1], Math.max(9, P.u * 0.036), col, t);
      }
      var bb = bbox(pts2);
      anchor = [(bb[0] + bb[2]) / 2, bb[1]];
      auditBox('path', bb);
    }

    else if (el.op === 'wave') {
      var wa, wb;
      if (el.from && el.to) { wa = ptOf(P, el.from); wb = ptOf(P, el.to); }
      else {
        var wx = el.x || 0, wy = el.y || 0, ww = el.w || 0.4, wh = el.h || 0.1;
        wa = px(P, [wx, wy + wh / 2]); wb = px(P, [wx + ww, wy + wh / 2]);
      }
      var amp = (el.amp || (el.h ? el.h * 0.28 : 0.012)) * P.u;
      var cyc = el.cycles || 3;
      var N = 90, wp = [];
      var dx = wb[0] - wa[0], dy = wb[1] - wa[1];
      var len = Math.hypot(dx, dy) || 1;
      var nx = -dy / len, ny = dx / len;
      for (var i2 = 0; i2 <= N; i2++) {
        var u = i2 / N;
        var off = Math.sin(u * Math.PI * 2 * cyc) * amp * Math.sin(u * Math.PI);
        wp.push([wa[0] + dx * u + nx * off, wa[1] + dy * u + ny * off]);
      }
      chalkStroke(g, wp, t, col, lwAbs, idx + 1);
      anchor = [(wa[0] + wb[0]) / 2, Math.min(wa[1], wb[1]) - amp];
      auditBox('wave', bbox(wp));
    }

    else if (el.op === 'text') {
      var tp = px(P, [el.x || 0, el.y || 0]);
      var size = (el.size || 0.045) * P.u;
      // بعض السكربتات بتحط الكلام في label بدل text
      var content = (el.text !== undefined && el.text !== null) ? el.text : (el.label || '');
      var lines = String(content).split('\n');
      var lh = size * 1.28;
      var e2 = easeOutCubic(clamp(t, 0, 1));
      g.save();
      g.font = '600 ' + size + 'px Cairo, "Noto Sans Arabic", "Segoe UI", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.direction = 'rtl';
      g.globalAlpha = e2;
      g.fillStyle = col;
      g.shadowColor = 'rgba(0,0,0,0.7)';
      g.shadowBlur = size * 0.4;
      var maxW2 = 0;
      lines.forEach(function (l) { maxW2 = Math.max(maxW2, g.measureText(l).width); });
      var blockH2 = lines.length * lh;
      var pl = placeLabel(tp[0], tp[1], maxW2, blockH2, 'center', P, true, el);
      var tx = pl[0], ty = pl[1];
      var top = ty - blockH2 / 2 + lh / 2 + (1 - e2) * size * 0.35;
      lines.forEach(function (l, i3) { g.fillText(l, tx, top + i3 * lh); });
      g.restore();
      anchor = [tx, ty - blockH2 / 2];
      var tb = lblBox(tx, ty, maxW2, blockH2, 'center');
      auditBox('text', tb);
      labelBoxes.push(tb);
    }

    if (el.op === 'text' && (el.text === undefined || el.text === null)) return;
    drawLabel(g, P, el, t, anchor);
  }

  /* ------------------------------ الرسم الكامل ------------------------------ */
  function paint(g, W, H, elapsed) {
    state.W = W; state.H = H;
    g.setTransform(g.__dpr || 1, 0, 0, g.__dpr || 1, 0, 0);
    g.clearRect(0, 0, W, H);
    drawBoard(g, W, H);
    var P = plot(W, H);
    drawTitle(g, P);

    var t = clamp(elapsed, 0, state.total);
    labelBoxes.length = 0;
    elementBoxes.length = 0;
    // نسجّل الأشكال الظاهرة الأول، عشان أي ليبل في الفريم يعرف يتجنّبها
    for (var i0 = 0; i0 < state.steps.length; i0++) {
      var st0 = state.steps[i0];
      if (t < st0.start) break;
      var se0 = Math.min(t, st0.end) - st0.start;
      for (var k0 = 0; k0 < st0.items.length; k0++) {
        var it0 = st0.items[k0];
        if (clamp((se0 - it0.start) / it0.dur, 0, 1) > 0.2) registerObstacle(P, it0.el);
      }
    }
    var idx = 0;
    for (var i = 0; i < state.steps.length; i++) {
      var st = state.steps[i];
      if (t < st.start) break;
      var se = Math.min(t, st.end) - st.start;
      var full = t >= st.end;
      for (var k = 0; k < st.items.length; k++) {
        var item = st.items[k];
        var p = full ? 1 : clamp((se - item.start) / item.dur, 0, 1);
        if (p > 0) drawElement(g, P, item.el, p, idx++);
      }
    }
  }

  /* ------------------------------ التايم لاين ------------------------------ */
  function buildTimeline(script) {
    var t = 0;
    var steps = (script.steps || []).map(function (s, i) {
      var draw = (s.draw || []).filter(Boolean);
      var n = draw.length;
      var words = (String(s.say || '').trim().match(/\S+/g) || []).length;
      var speechEst = 800 + words * CFG.wordMs;
      var animNeed = n ? 520 + n * 430 : 600;
      var dur = Math.max(Number(s.duration) || 0, CFG.minStepMs, animNeed + 700, speechEst,
                       (Number(s._audioMs) || 0) + CFG.audioPadMs);
      var drawWin = dur * CFG.drawShare;
      var per = n ? Math.min(1200, Math.max(480, (drawWin / n) * 0.95)) : 0;
      var stagger = n > 1 ? Math.max(0, (drawWin - per) / (n - 1)) : 0;
      var items = draw.map(function (el, k) {
        return { el: el, start: k * stagger, dur: per };
      });
      var step = {
        index: i, n: s.n || (i + 1), say: s.say || '', draw: draw, items: items,
        start: t, dur: dur, end: t + dur
      };
      t += dur;
      return step;
    });
    return { steps: steps, total: t };
  }

  /* ------------------------------ الصوت ------------------------------ */
  var speech = {
    synth: ('speechSynthesis' in window) ? window.speechSynthesis : null,
    voices: [],
    busy: false,
    utt: null,
    refresh: function () {
      this.voices = this.synth ? this.synth.getVoices() : [];
      updateVoiceBadge();
    },
    pick: function () {
      var vs = this.voices || [];
      for (var i = 0; i < vs.length; i++) if (/^ar[-_]EG/i.test(vs[i].lang)) return vs[i];
      for (var j = 0; j < vs.length; j++) if (/^ar/i.test(vs[j].lang)) return vs[j];
      return null;
    },
    say: function (text) {
      if (!this.synth || !text) return false;
      try { this.synth.cancel(); } catch (e) {}
      var u = new SpeechSynthesisUtterance(text);
      var v = this.pick();
      if (v) u.voice = v;
      u.lang = v ? v.lang : 'ar-EG';
      u.rate = clamp(0.95 * state.speed, 0.5, 2);
      u.pitch = 1;
      var self = this;
      u.onstart = function () { self.busy = true; updateVoiceBadge(); };
      u.onend = function () { self.busy = false; updateVoiceBadge(); };
      u.onerror = function () { self.busy = false; updateVoiceBadge(); };
      this.utt = u;
      this.busy = true;
      this.synth.speak(u);
      updateVoiceBadge();
      return true;
    },
    cancel: function () {
      if (this.synth) { try { this.synth.cancel(); } catch (e) {} }
      this.busy = false;
      updateVoiceBadge();
    },
    pause: function () { if (this.synth) { try { this.synth.pause(); } catch (e) {} } },
    resume: function () { if (this.synth) { try { this.synth.resume(); } catch (e) {} } }
  };

  /* ------------------------ الصوت المسجّل (mp3) ------------------------
     لو السكربت فيه audioDir أو الخطوة فيها audio، الملفات بتتحمّل الأول
     ومدتها بتدخل في حساب مدة الخطوة، فالصوت ما بيتقطعش. */
  var audio = {
    els: {}, durs: {}, cur: -1, loading: false,
    reset: function () {
      this.stop();
      this.els = {}; this.durs = {}; this.cur = -1; this.loading = false;
    },
    count: function () { return Object.keys(this.els).length; },
    srcFor: function (script, st, i) {
      if (st && st.audio) return st.audio;
      if (script && script.audioDir) {
        return String(script.audioDir).replace(/\/+$/, '') + '/' + (st.n || (i + 1)) + '.mp3';
      }
      return null;
    },
    preload: function (script, cb) {
      var steps = (script && script.steps) || [];
      var self = this, pending = 0, done = false;
      function finish() { if (!done) { done = true; cb(); } }
      steps.forEach(function (st, i) {
        var src = self.srcFor(script, st, i);
        if (!src) return;
        // مدة معلنة في السكربت (audioMs) بتغلب القياس — أسرع وثابت
        var declared = Number(st.audioMs) || (script.audioMs && Number(script.audioMs[st.n])) || 0;
        var a = new Audio();
        a.preload = 'auto';
        if (declared) {
          self.els[i] = a;
          st._audioMs = declared;
          self.durs[i] = declared;
        } else {
          pending++;
          a.addEventListener('loadedmetadata', function () {
            self.els[i] = a;   // بنسجّله بس لو الملف موجود فعلاً
            self.durs[i] = isFinite(a.duration) ? a.duration * 1000 : 0;
            st._audioMs = self.durs[i];
            if (--pending <= 0) finish();
          }, { once: true });
          a.addEventListener('error', function () { if (--pending <= 0) finish(); }, { once: true });
        }
        a.src = src;
      });
      if (!pending) { finish(); return; }
      setTimeout(finish, 4000);
    },
    play: function (i, offsetMs) {
      this.stop();
      var a = this.els[i];
      if (!a) return;
      this.cur = i;
      try { a.currentTime = Math.max(0, (offsetMs || 0) / 1000); } catch (e) {}
      var pr = a.play();
      if (pr && pr.catch) pr.catch(function () {});
    },
    pause: function () { var a = this.els[this.cur]; if (a) { try { a.pause(); } catch (e) {} } },
    resume: function () {
      var a = this.els[this.cur];
      if (!a) return;
      var pr = a.play(); if (pr && pr.catch) pr.catch(function () {});
    },
    stop: function () {
      var a = this.els[this.cur];
      if (a) { try { a.pause(); a.currentTime = 0; } catch (e) {} }
      this.cur = -1;
    }
  };

  function updateVoiceBadge() {
    if (!badgeEl) return;
    if (!speech.synth) { badgeEl.textContent = 'الصوت مش مدعوم - الشرح مكتوب'; badgeEl.className = 'board-badge warn'; return; }
    if (state.muted) { badgeEl.textContent = 'الصوت مقفول'; badgeEl.className = 'board-badge warn'; return; }
    if (audio.count() > 0) {
      badgeEl.textContent = 'الصوت: Charon (مسجّل)';
      badgeEl.className = 'board-badge live';
      return;
    }
    var v = speech.pick();
    if (!v) { badgeEl.textContent = 'مفيش صوت عربي على الجهاز - الشرح مكتوب'; badgeEl.className = 'board-badge warn'; return; }
    badgeEl.textContent = 'الصوت: ' + (v.name || v.lang) + (speech.busy ? ' - بيتكلم' : '');
    badgeEl.className = 'board-badge' + (speech.busy ? ' live' : '');
  }

  /* ------------------------------ التشغيل ------------------------------ */
  function stepAt(t) {
    for (var i = state.steps.length - 1; i >= 0; i--) {
      if (t >= state.steps[i].start - 0.001) return i;
    }
    return 0;
  }

  function enterStep(i) {
    if (i === state.curStep) return;
    state.curStep = i;
    var st = state.steps[i];
    if (!st) return;
    setCaption(st.say);
    highlightStep(i);
    updateStepLabel();
    state.guardUntil = Date.now() + st.dur + CFG.maxExtraSpeechMs;
    if (!state.muted && !state.staticMode) {
      if (audio.els[i]) audio.play(i, 0);
      else speech.say(st.say);
    }
  }

  function setCaption(text) {
    if (!captionEl) return;
    captionEl.textContent = text || '';
    captionEl.classList.remove('pop');
    if (state.staticMode) return;
    void captionEl.offsetWidth;
    captionEl.classList.add('pop');
  }

  function highlightStep(i) {
    if (!stepListEl) return;
    Array.prototype.forEach.call(stepListEl.children, function (li, k) {
      li.classList.toggle('active', k === i);
      li.classList.toggle('done', k < i);
    });
  }

  function updateStepLabel() {
    if (!stepLabelEl) return;
    var total = state.steps.length || 1;
    stepLabelEl.textContent = 'الخطوة ' + arNum((state.curStep < 0 ? 0 : state.curStep) + 1) + ' من ' + arNum(total);
  }

  function updateProgress() {
    if (!fillEl) return;
    var p = state.total > 0 ? clamp(state.elapsed / state.total, 0, 1) : 0;
    fillEl.style.width = (p * 100).toFixed(2) + '%';
    if (timeLabelEl) timeLabelEl.textContent = fmtTime(state.elapsed) + ' / ' + fmtTime(state.total);
    document.body.dataset.elapsed = String(Math.round(state.elapsed));
    document.body.dataset.playing = state.playing ? '1' : '0';
  }

  // التشغيل بمؤقّت (16ms ~ 60 لقطة/ثانية) - أضمن من rAF في كل الحالات
  function schedule() {
    unschedule();
    state.timer = setTimeout(function () { frame(performance.now()); }, 16);
  }
  function unschedule() {
    if (state.timer) { clearTimeout(state.timer); state.timer = 0; }
  }

  function frame(ts) {
    if (!state.playing) return;
    if (!state.lastTs) state.lastTs = ts;
    var dt = (ts - state.lastTs) * state.speed;
    state.lastTs = ts;
    if (dt > 300) dt = 300;
    state.elapsed += dt;

    var i = stepAt(state.elapsed);
    if (i !== state.curStep) enterStep(i);

    var st = state.steps[i];
    if (st && state.elapsed >= st.end) {
      var speaking = speech.busy && !state.muted && Date.now() < state.guardUntil;
      if (speaking) state.elapsed = st.end;
    }

    if (state.elapsed >= state.total) {
      state.elapsed = state.total;
      stop();
      paint(ctx, state.W, state.H, state.total);
      updateProgress();
      setPlayLabel();
      return;
    }

    paint(ctx, state.W, state.H, state.elapsed);
    updateProgress();
    schedule();
  }

  function play() {
    if (state.staticMode) state.staticMode = false;
    if (state.elapsed >= state.total - 1) {
      state.elapsed = 0;
      state.curStep = -1;
    }
    state.playing = true;
    state.lastTs = 0;
    setPlayLabel();
    if (state.curStep < 0) enterStep(stepAt(state.elapsed));
    else if (!state.muted) {
      var stp = state.steps[state.curStep];
      if (audio.els[state.curStep]) audio.play(state.curStep, state.elapsed - stp.start);
      else { speech.cancel(); speech.say(stp.say); }
    }
    schedule();
  }

  function pause() {
    state.playing = false;
    unschedule();
    speech.cancel();
    audio.pause();
    setPlayLabel();
  }

  function stop() {
    state.playing = false;
    unschedule();
    audio.stop();
    setPlayLabel();
  }

  function togglePlay() {
    if (state.playing) pause(); else play();
  }

  function setPlayLabel() {
    if (!playBtn) return;
    playBtn.innerHTML = state.playing ? '<span class="ico">⏸</span> إيقاف' : '<span class="ico">▶</span> تشغيل';
    playBtn.classList.toggle('playing', state.playing);
  }

  function replay() {
    pause();
    speech.cancel();
    state.elapsed = 0;
    state.curStep = -1;
    paint(ctx, state.W, state.H, 0);
    updateProgress();
    updateStepLabel();
    highlightStep(-1);
    setCaption(state.steps.length ? state.steps[0].say : '');
    play();
  }

  function seekTo(ms, speak) {
    var wasPlaying = state.playing;
    stop();
    speech.cancel();
    state.elapsed = clamp(ms, 0, state.total);
    state.curStep = -1;
    paint(ctx, state.W, state.H, state.elapsed);
    updateProgress();
    var i = stepAt(state.elapsed);
    state.curStep = i;
    setCaption(state.steps[i] ? state.steps[i].say : '');
    highlightStep(i);
    updateStepLabel();
    if (speak && wasPlaying) {
      state.playing = true; state.lastTs = 0; state.guardUntil = Date.now() + 20000;
      if (!state.muted) {
        var stq = state.steps[i];
        if (audio.els[i]) audio.play(i, state.elapsed - stq.start);
        else speech.say(stq.say);
      }
      schedule();
    }
  }

  function jumpStep(dir) {
    var i = clamp(state.curStep + dir, 0, state.steps.length - 1);
    seekTo(state.steps[i].start + 1, state.playing);
  }

  /* ------------------------------ التصدير ------------------------------ */
  function renderOffscreen(w) {
    var ratio = state.H / state.W || 0.625;
    var W = Math.round(w);
    var H = Math.round(w * ratio);
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    g.__dpr = 1;
    paint(g, W, H, state.elapsed);
    return c;
  }

  function download(blobOrUrl, filename) {
    var a = document.createElement('a');
    a.href = (typeof blobOrUrl === 'string') ? blobOrUrl : URL.createObjectURL(blobOrUrl);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (typeof blobOrUrl !== 'string') URL.revokeObjectURL(a.href);
      a.remove();
    }, 400);
  }

  function slug() {
    var t = (state.script && state.script.title) || 'board';
    return t.replace(/\s+/g, '-');
  }

  function exportPng() {
    var c = renderOffscreen(2400);
    download(c.toDataURL('image/png'), slug() + '.png');
    flash('اتصدّرت PNG');
  }

  function dataUrlToBytes(url) {
    var bin = atob(url.split(',')[1]);
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  function makePdf(jpegBytes, iw, ih, pw, ph) {
    var enc = new TextEncoder();
    var chunks = [], len = 0;
    function push(b) {
      var u = (typeof b === 'string') ? enc.encode(b) : b;
      chunks.push(u); len += u.length;
    }
    var off = [];
    function start(n) { off[n] = len; push(n + ' 0 obj\n'); }
    function end() { push('endobj\n'); }

    push('%PDF-1.4\n');
    start(1); push('<< /Type /Catalog /Pages 2 0 R >>\n'); end();
    start(2); push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\n'); end();
    start(3);
    push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] ' +
         '/Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\n');
    end();
    var content = 'q\n' + pw + ' 0 0 ' + ph + ' 0 0 cm\n/Im0 Do\nQ\n';
    start(4);
    push('<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream\n');
    end();
    start(5);
    push('<< /Type /XObject /Subtype /Image /Width ' + iw + ' /Height ' + ih +
         ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
         jpegBytes.length + ' >>\nstream\n');
    push(jpegBytes);
    push('\nendstream\n');
    end();

    var xrefStart = len;
    var xref = 'xref\n0 6\n0000000000 65535 f \n';
    for (var i = 1; i <= 5; i++) xref += ('0000000000' + off[i]).slice(-10) + ' 00000 n \n';
    push(xref);
    push('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n');
    return new Blob(chunks, { type: 'application/pdf' });
  }

  function buildPdfBlob(width) {
    var c = renderOffscreen(width);
    var url = c.toDataURL('image/jpeg', 0.92);
    var bytes = dataUrlToBytes(url);
    // صفحة A4 بالعرض بنسبة الصورة
    var pw = 842, ph = Math.round(842 * (c.height / c.width));
    if (ph > 595) { ph = 595; pw = Math.round(595 * (c.width / c.height)); }
    return { blob: makePdf(bytes, c.width, c.height, pw, ph), w: c.width, h: c.height };
  }

  function exportPdf() {
    var r = buildPdfBlob(2000);
    download(r.blob, slug() + '.pdf');
    flash('اتصدّرت PDF');
  }

  var flashTimer = 0;
  function flash(msg) {
    if (!badgeEl) return;
    var old = badgeEl.textContent;
    badgeEl.textContent = msg;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { badgeEl.textContent = old; updateVoiceBadge(); }, 2200);
  }

  /* ------------------------------ تحميل سكربت ------------------------------ */
  function loadScript(script, opts) {
    opts = opts || {};
    stop();
    speech.cancel();
    audio.reset();
    audio.preload(script, function () { applyScript(script, opts); });
  }

  function applyScript(script, opts) {
    state.script = script;
    var tl = buildTimeline(script);
    state.steps = tl.steps;
    state.total = tl.total;
    state.elapsed = 0;
    state.curStep = -1;
    state.staticMode = !!opts.static;
    renderStepList();
    paint(ctx, state.W, state.H, 0);
    updateProgress();
    updateStepLabel();
    highlightStep(-1);
    setCaption(state.steps.length ? state.steps[0].say : '');
    setPlayLabel();
    updateVoiceBadge();
  }

  function renderStepList() {
    if (!stepListEl) return;
    stepListEl.innerHTML = '';
    state.steps.forEach(function (st, i) {
      var li = document.createElement('li');
      li.className = 'step';
      li.innerHTML = '<span class="num">' + arNum(st.n) + '</span><span class="txt"></span>';
      li.querySelector('.txt').textContent = st.say;
      li.addEventListener('click', function () { seekTo(st.start + 1, state.playing); });
      stepListEl.appendChild(li);
    });
  }

  /* قاعدة المحتوى: ٨ عناصر مرسومة كحد أقصى للسبورة الواحدة.
     الأمثلة الجاهزة معلّمة demo:true فهي مستثناة (سبورات استعراض). */
  var MAX_ELEMENTS = 8;
  function countElements(obj) {
    var n = 0;
    (obj.steps || []).forEach(function (s) { n += (s.draw || []).filter(Boolean).length; });
    return n;
  }

  function validateScript(obj) {
    var errs = [];
    if (Array.isArray(obj)) return [];
    if (!obj || typeof obj !== 'object') return ['السكربت لازم يكون كائن JSON'];
    if (!Array.isArray(obj.steps) || !obj.steps.length) errs.push('لازم يكون فيه خطوات steps');
    var total = countElements(obj);
    if (!obj.demo && total > MAX_ELEMENTS) {
      errs.push('السكربت فيه ' + total + ' عنصر مرسوم، والحد الأقصى ' + MAX_ELEMENTS +
        ' عناصر للسبورة الواحدة. قلّل العناصر (أو دمج المتقارب منها) وسيب التفاصيل للشرح.');
    }
    (obj.steps || []).forEach(function (s, i) {
      if (!Array.isArray(s.draw)) errs.push('الخطوة ' + (i + 1) + ': draw لازم تكون مصفوفة');
      (s.draw || []).forEach(function (el, k) {
        var ok = ['circle', 'line', 'arrow', 'rect', 'path', 'text', 'wave'];
        if (ok.indexOf(el.op) < 0) errs.push('الخطوة ' + (i + 1) + ' عنصر ' + (k + 1) + ': op مش معروف (' + el.op + ')');
        if (el.op === 'circle' && (typeof el.cx !== 'number' || typeof el.cy !== 'number' || typeof el.r !== 'number')) {
          errs.push('الخطوة ' + (i + 1) + ' عنصر ' + (k + 1) + ': الدايرة محتاجة cx, cy, r');
        }
      });
    });
    return errs;
  }

  /* ------------------------------ المقاس ------------------------------ */
  function resize() {
    if (!canvas || !frameEl) return;
    var rect = frameEl.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var W = Math.max(320, Math.round(rect.width));
    var H = Math.max(220, Math.round(rect.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.__dpr = dpr;
    paint(ctx, W, H, state.elapsed);
  }

  /* ------------------------------ الاختبار الذاتي ------------------------------ */
  function runSelftest() {
    var out = [];
    var ok = true;
    out.push('dir=' + document.documentElement.dir);
    out.push('lang=' + document.documentElement.lang);
    out.push('fontCairo=' + (document.fonts && document.fonts.check('16px Cairo') ? 'yes' : 'no'));
    out.push('speech=' + (('speechSynthesis' in window) ? 'yes' : 'no'));
    out.push('voices=' + (speech.voices || []).length);

    var W = state.W, H = state.H;
    out.push('canvas=' + W + 'x' + H);

    window.CHALK_EXAMPLES.forEach(function (sc) {
      [true, false].forEach(function (mir) {
        state.mirror = mir;
        loadScript(sc, { static: true });
        state.audit = [];
        paint(ctx, W, H, state.total);
        var boxes = state.audit.slice();
        var bad = boxes.filter(function (b) {
          if (b.kind === 'labelSide') return false;
          return b.box[0] < -1 || b.box[1] < -1 || b.box[2] > W + 1 || b.box[3] > H + 1;
        });
        var sideBad = boxes.filter(function (b) { return b.kind === 'labelSide' && b.box[0] < b.box[1] - 1; });
        out.push('script=' + sc.id + ' mirror=' + mir + ' steps=' + sc.steps.length +
                 ' boxes=' + boxes.length + ' overflow=' + bad.length + ' labelNotRight=' + sideBad.length);
        bad.forEach(function (b) {
          ok = false;
          out.push('  FAIL ' + b.kind + ' box=' + b.box.map(function (v) { return Math.round(v); }).join(','));
        });
        sideBad.forEach(function (b) {
          ok = false;
          out.push('  FAIL labelSide labelX=' + Math.round(b.box[0]) + ' elemRight=' + Math.round(b.box[1]));
        });
        state.audit = null;
      });
    });
    state.mirror = true;

    // تحقق مسار تحميل سكربت من برّه (نفس المسار اللي بيستخدمه اللصق والملف)
    try {
      var ext = { title: 'اختبار تحميل', steps: [{ n: 1, say: 'سكربت خارجي', draw: [
        { op: 'rect', from: [0.2, 0.3], to: [0.8, 0.7], label: 'سكربت برّه' },
        { op: 'arrow', from: [0.5, 0.8], to: [0.5, 0.45], label: 'سهم' }
      ] }] };
      var extErrs = window.chalkboard.loadText(JSON.stringify(ext));
      out.push('externalLoad=' + (extErrs.length ? 'FAIL ' + extErrs.join(';') : 'ok steps=' + state.steps.length));
      // قاعدة الـ٨ عناصر: سكربت فيه ٩ لازم يترفض، وواحد فيه ٨ يعدي
      var nine = { title: 'cap', steps: [{ draw: [] }] };
      for (var z = 0; z < 9; z++) nine.steps[0].draw.push({ op: 'text', x: 0.5, y: 0.5, text: 'x' });
      var capErrs = validateScript(nine);
      var eight = { title: 'cap8', steps: [{ draw: [] }] };
      for (var z2 = 0; z2 < 8; z2++) eight.steps[0].draw.push({ op: 'text', x: 0.5, y: 0.5, text: 'x' });
      var capOk = validateScript(eight);
      out.push('cap8=' + (capErrs.length ? 'rejects9' : 'FAIL-no-reject') + '/' + (capOk.length ? 'FAIL-8' : 'accepts8'));
      if (!capErrs.length || capOk.length) ok = false;
      if (extErrs.length) ok = false;
    } catch (e) {
      out.push('externalLoad=EXC ' + e.message);
      ok = false;
    }

    // تحقق تصدير PDF
    try {
      loadScript(window.CHALK_EXAMPLES[0], { static: true });
      var r = buildPdfBlob(700);
      out.push('pdfBytes=' + r.blob.size);
      var reader = new FileReader();
      reader.onload = function () {
        var b64 = String(reader.result).split(',')[1] || '';
        var pre = document.createElement('pre');
        pre.id = 'pdf-b64';
        pre.style.display = 'none';
        pre.textContent = b64;
        document.body.appendChild(pre);
        finish();
      };
      reader.readAsDataURL(r.blob);
    } catch (e) {
      out.push('pdfError=' + e.message);
      finish();
    }

    function finish() {
      out.push('result=' + (ok ? 'PASS' : 'FAIL'));
      var pre = document.createElement('pre');
      pre.id = 'selftest-out';
      pre.textContent = out.join('\n');
      document.body.appendChild(pre);
      document.title = 'SELFTEST ' + (ok ? 'PASS' : 'FAIL');
    }
  }

  /* ------------------------------ التهيئة ------------------------------ */
  function init() {
    canvas = document.getElementById('board');
    ctx = canvas.getContext('2d');
    ctx.__dpr = 1;
    frameEl = document.getElementById('frame');
    fillEl = document.getElementById('fill');
    captionEl = document.getElementById('caption');
    stepLabelEl = document.getElementById('stepLabel');
    timeLabelEl = document.getElementById('timeLabel');
    playBtn = document.getElementById('btnPlay');
    stepListEl = document.getElementById('stepList');
    badgeEl = document.getElementById('badge');
    scriptSelect = document.getElementById('scriptSelect');
    muteChk = document.getElementById('muteChk');
    speedSelect = document.getElementById('speedSelect');
    seekBar = document.getElementById('seekBar');

    // قائمة الدروس
    window.CHALK_EXAMPLES.forEach(function (sc, i) {
      var o = document.createElement('option');
      o.value = String(i);
      o.textContent = scriptName(sc, i);
      scriptSelect.appendChild(o);
    });

    var q = new URLSearchParams(location.search);
    var startIdx = 0;
    if (q.has('script')) {
      var v = q.get('script');
      var found = window.CHALK_EXAMPLES.findIndex(function (s) { return s.id === v; });
      startIdx = found >= 0 ? found : (parseInt(v, 10) || 0);
    }
    scriptSelect.value = String(startIdx);

    loadScript(window.CHALK_EXAMPLES[startIdx], { static: true });

    // أحداث
    playBtn.addEventListener('click', togglePlay);
    document.getElementById('btnReplay').addEventListener('click', replay);
    document.getElementById('btnPrev').addEventListener('click', function () { jumpStep(-1); });
    document.getElementById('btnNext').addEventListener('click', function () { jumpStep(1); });
    document.getElementById('btnPng').addEventListener('click', exportPng);
    document.getElementById('btnPdf').addEventListener('click', exportPdf);
    scriptSelect.addEventListener('change', function () {
      loadScript(window.CHALK_EXAMPLES[+scriptSelect.value], { static: true });
      setCaption(state.steps.length ? state.steps[0].say : '');
    });
    muteChk.addEventListener('change', function () {
      state.muted = !muteChk.checked;
      if (state.muted) speech.cancel();
      updateVoiceBadge();
    });
    state.muted = !muteChk.checked;
    speedSelect.addEventListener('change', function () {
      state.speed = parseFloat(speedSelect.value) || 1;
    });
    seekBar.addEventListener('click', function (e) {
      var r = seekBar.getBoundingClientRect();
      var f = clamp((r.right - e.clientX) / r.width, 0, 1);
      seekTo(f * state.total, false);
    });

    // لوحات
    var pasteModal = document.getElementById('pasteModal');
    var helpModal = document.getElementById('helpModal');
    document.getElementById('btnPaste').addEventListener('click', function () { pasteModal.hidden = false; });
    document.getElementById('btnHelp').addEventListener('click', function () { helpModal.hidden = false; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (b) {
      b.addEventListener('click', function () { b.closest('.modal').hidden = true; });
    });

    /* ------- تحميل سكربت من برّه: ملف JSON / لصق / سحب وإفلات ------- */
    var fileInput = document.getElementById('fileInput');
    var errEl = document.getElementById('pasteErr');

    function scriptName(obj, idx) {
      return obj.title || obj.lesson || ('سكربت ' + arNum(idx + 1));
    }

    function addScript(obj, note) {
      // ملف فيه أكتر من درس (مصفوفة) بيتحمّل كله مرة واحدة
      if (Array.isArray(obj)) {
        var errsAll = [];
        obj.forEach(function (one) {
          var e = addScript(one);
          if (e.length) errsAll = errsAll.concat(e);
        });
        return errsAll;
      }
      var errs = validateScript(obj);
      if (errs.length) return errs;
      var idx = window.CHALK_EXAMPLES.length;
      if (!obj.title && !obj.lesson) obj.title = scriptName(obj, idx);
      window.CHALK_EXAMPLES.push(obj);
      var o = document.createElement('option');
      o.value = String(idx);
      o.textContent = scriptName(obj, idx);
      scriptSelect.appendChild(o);
      scriptSelect.value = String(idx);
      loadScript(obj, { static: true });
      flash(note || ('اتحمّل: ' + scriptName(obj, idx)));
      return [];
    }

    function loadText(raw) {
      var obj;
      try { obj = JSON.parse(raw); } catch (e) { return ['JSON غلط: ' + e.message]; }
      return addScript(obj);
    }

    function readFile(f) {
      var r = new FileReader();
      r.onload = function () {
        var errs = loadText(String(r.result));
        if (errs.length) { pasteModal.hidden = false; errEl.textContent = errs.slice(0, 4).join(' • '); }
      };
      r.readAsText(f, 'utf-8');
    }

    // مقبض بسيط لو حبيت تحمّل سكربت من كود تاني
    window.chalkboard = {
      loadScript: function (obj) { return addScript(obj); },
      loadText: loadText,
      state: state,
      audio: audio,          // للتشخيص: عدد الملفات المحمّلة وحالة التشغيل
      audioInfo: function () {
        var i = audio.cur, a = audio.els[i];
        return {
          loaded: audio.count(), cur: i,
          paused: a ? a.paused : null,
          time: a ? Number(a.currentTime.toFixed(2)) : null,
          dur: a && isFinite(a.duration) ? Number(a.duration.toFixed(2)) : null
        };
      }
    };

    document.getElementById('btnFile').addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (f) readFile(f);
      fileInput.value = '';
    });

    document.getElementById('btnLoadJson').addEventListener('click', function () {
      var errs = loadText(document.getElementById('jsonInput').value.trim());
      if (errs.length) { errEl.textContent = errs.slice(0, 4).join(' • '); return; }
      errEl.textContent = '';
      pasteModal.hidden = true;
    });

    // سحب وإفلات ملف JSON على السبورة
    var stage = document.getElementById('stage');
    var drop = document.getElementById('dropZone');
    ['dragenter', 'dragover'].forEach(function (ev) {
      stage.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('on'); });
    });
    stage.addEventListener('dragleave', function (e) {
      if (e.relatedTarget && stage.contains(e.relatedTarget)) return;
      drop.classList.remove('on');
    });
    stage.addEventListener('drop', function (e) {
      e.preventDefault();
      drop.classList.remove('on');
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) readFile(f);
    });

    // فتح لوحة على طول (للمراجعة والتصوير): ?open=help أو ?open=paste
    if (q.get('open') === 'help') helpModal.hidden = false;
    if (q.get('open') === 'paste') pasteModal.hidden = false;

    // المرآة الأفقية: اتجاه الرسم عربي (من اليمين)
    var mirrorChk = document.getElementById('mirrorChk');
    if (q.get('mirror') === '0') mirrorChk.checked = false;
    state.mirror = mirrorChk.checked;
    mirrorChk.addEventListener('change', function () {
      state.mirror = mirrorChk.checked;
      paint(ctx, state.W, state.H, state.elapsed);
    });

    // كيبورد
    document.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      if (e.code === 'ArrowLeft') { e.preventDefault(); jumpStep(1); }
      if (e.code === 'ArrowRight') { e.preventDefault(); jumpStep(-1); }
    });

    window.addEventListener('resize', resize);
    if (window.ResizeObserver) new ResizeObserver(resize).observe(frameEl);
    resize();

    // أصوات
    if (speech.synth) {
      speech.refresh();
      speech.synth.addEventListener('voiceschanged', function () { speech.refresh(); });
    }
    updateVoiceBadge();
    setPlayLabel();

    var afterFonts = function () {
      resize();
      // وضع الثبات للتصوير: ?p=0.5 أو ?frame=end
      var still = q.has('p') || q.has('frame');
      if (still) {
        var f = q.has('frame') ? (q.get('frame') === 'end' ? 1 : parseFloat(q.get('frame')) || 1) : parseFloat(q.get('p'));
        state.elapsed = clamp(f, 0, 1) * state.total;
        state.staticMode = true;
        var i = stepAt(state.elapsed);
        state.curStep = i;
        setCaption(state.steps[i] ? state.steps[i].say : '');
        highlightStep(i);
        updateStepLabel();
        paint(ctx, state.W, state.H, state.elapsed);
        updateProgress();
      }
      if (q.get('play') === '1') play();
      if (q.get('selftest') === '1') setTimeout(runSelftest, 120);
    };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(afterFonts);
    else setTimeout(afterFonts, 200);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
