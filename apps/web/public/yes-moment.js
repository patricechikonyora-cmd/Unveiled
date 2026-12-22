// The moment after "Yes, I would love to". A soft beam searches while the answer is really being saved. Then:
//   both said yes  -> a second light answers, the two drift together and become the ruby heart;
//   only you so far -> your own light becomes the purple waiting heart. It never suggests an answer that isn't there.
// The picture is a pure function of time, so it looks the same at any frame rate. No libraries, no images.

const TAU = Math.PI * 2;
const FIRST = 1.1, TURN = 1.7;          // the beam passes the other light at 1.1 s, then once every 1.7 s
/** When the search can end, given that the answer was saved `t` seconds in. */
export const foundAt = (t) => FIRST + Math.max(0, Math.ceil((t - FIRST + 0.05) / TURN)) * TURN;
/** Seconds from the end of the search until the heart forms. */
export const meetAfter = (both) => (both ? 1.15 : 0.35);

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const easeOut = (k) => 1 - (1 - clamp(k)) ** 4;
const HEART = 'M55 96C45 87 7 62 7 34C7 9 38 3 55 25C73 3 103 9 103 34C103 62 65 87 55 96Z';

// A small seeded generator keeps the dust in the same place every time.
function random(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

/** A soft round glow, drawn once and reused. */
function glowSprite(r, g, b) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  const grad = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  // Falls off like light does, rather than in a straight line, so there is no visible edge.
  for (let i = 0; i <= 16; i++) { const k = i / 16; grad.addColorStop(k, `rgba(${r},${g},${b},${((1 - k) ** 3.2).toFixed(4)})`); }
  x.fillStyle = grad; x.fillRect(0, 0, 256, 256);
  return c;
}
/** Fine grain hides colour banding in the dark gradients. */
function grainPattern(ctx) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); const d = x.createImageData(128, 128); const rnd = random(77);
  for (let i = 0; i < d.data.length; i += 4) { const v = rnd() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 11; }
  x.putImageData(d, 0, 0);
  return ctx.createPattern(c, 'repeat');
}

export function createScene(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const violet = glowSprite(168, 96, 236); const lilac = glowSprite(226, 190, 255); const rose = glowSprite(255, 92, 140); const white = glowSprite(255, 244, 252);
  const grain = grainPattern(ctx);
  const heart = new Path2D(HEART);
  const rnd = random(20261);
  const dust = Array.from({ length: 170 }, () => ({ a: rnd() * TAU, d: 0.06 + 0.94 * Math.sqrt(rnd()), z: 0.35 + rnd() * 0.65, p: rnd() * TAU }));
  let w = 0, hgt = 0, dpr = 1;

  /** `sharpness` is lowered on phones that cannot draw full resolution smoothly. The picture is soft, so it barely shows. */
  let sharpness = 2;
  function resize(limit = sharpness) {
    sharpness = limit;
    dpr = Math.min(devicePixelRatio || 1, sharpness);
    w = canvas.clientWidth; hgt = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr);
  }
  const glow = (sprite, x, y, r, alpha) => { if (alpha <= 0.003) return; ctx.globalAlpha = Math.min(1, alpha); ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; };

  /** A swell of light with no hard edge on either side. */
  function wave(x, y, r, width, rgb, alpha) {
    if (alpha <= 0.004 || r < 1) return;
    const inner = Math.max(0, r - width), outer = r + width * 0.35;
    const g = ctx.createRadialGradient(x, y, inner, x, y, outer);
    for (let i = 0; i <= 12; i++) {
      const k = i / 12, peak = 0.74, u = k < peak ? k / peak : (1 - k) / (1 - peak);
      g.addColorStop(k, `rgba(${rgb},${(alpha * u ** 2.6).toFixed(4)})`);
    }
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, outer, 0, TAU); ctx.arc(x, y, inner, 0, TAU, true); ctx.fill();
  }

  /** found: when the search ends (Infinity while the answer is still saving). both: the other person said yes too. */
  function draw(t, found = Infinity, both = false) {
    if (!w) resize();
    const FOUND = found, MEET = found + meetAfter(both), since = t - found;
    const m = Math.min(w, hgt * 0.62);
    const cx = w / 2, cy = hgt * 0.4;                  // where they meet
    const far = Math.hypot(w, hgt) * 0.62;
    const met = smooth(MEET - 0.12, MEET + 0.5, t);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;

    // Night: the welcome screen's plum, lit from where the story is.
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, far * 1.15);
    bg.addColorStop(0, '#4b1560'); bg.addColorStop(0.42, '#2d0a3c'); bg.addColorStop(1, '#130319');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hgt);
    ctx.globalCompositeOperation = 'lighter';
    glow(violet, w * (0.18 + 0.04 * Math.sin(t * 0.5)), hgt * 0.2, m * 1.15, 0.24);
    glow(violet, w * 0.92, hgt * (0.74 + 0.02 * Math.sin(t * 0.6)), m * 1.25, 0.2);
    glow(both ? rose : violet, cx, cy, m * 1.5, 0.22 * met);

    // The two lights. Yours waits at the centre; theirs is out at the upper right until the beam finds it.
    const ang = -0.95, dist = m * 0.47;
    const tx = cx + Math.cos(ang) * dist, ty = cy + Math.sin(ang) * dist;
    const go = both ? smooth(0.2, meetAfter(true), since) : 0;
    const orbit = (k, side) => {                        // a shared, closing arc
      const r = (side > 0 ? dist : 0) * (1 - k) ** 1.15 + m * 0.13 * Math.sin(Math.PI * k);
      const a = ang + (side > 0 ? 0 : Math.PI) + k * k * 3.1;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    };

    // The search: a slow veil of light turning around you, with no edge or outline.
    const beam = ang + ((t - FIRST) / TURN) * TAU;
    const search = smooth(0.1, 0.5, t) * (1 - smooth(FOUND, FOUND + 0.55, t));
    if (search > 0 && ctx.createConicGradient) {
      const veil = ctx.createConicGradient(beam, cx, cy);   // the bright edge sits at the end of the turn
      for (let i = 0; i <= 20; i++) { const k = i / 20; const u = k < 0.93 ? (k / 0.93) ** 7 : (1 - (k - 0.93) / 0.07) ** 1.6; veil.addColorStop(k, `rgba(212,164,255,${(0.2 * search * u).toFixed(4)})`); }
      ctx.fillStyle = veil; ctx.beginPath(); ctx.arc(cx, cy, far * 1.3, 0, TAU); ctx.fill();
    }

    // Dust, catching the light as the beam or a wave goes by.
    const beats = [0, 0.98, 1.96].map((b) => MEET + 0.1 + b);
    for (const d of dust) {
      const drift = d.a + t * 0.018 * d.z;
      let r = d.d * far * 1.05;
      let lit = 0;
      if (search > 0) { const lag = (((beam - drift) % TAU) + TAU) % TAU; lit += search * Math.exp(-lag * 1.9); }
      for (const b of beats) { const front = (t - b) * far * 0.72; if (front > 0) { const k = Math.exp(-(((r - front) / (m * 0.09)) ** 2)) * clamp(1 - front / (far * 1.25)); lit += k * 0.9; r += k * 7; } }
      const x = cx + Math.cos(drift) * r, y = cy + Math.sin(drift) * r;
      if (x < -10 || y < -10 || x > w + 10 || y > hgt + 10) continue;
      const tw = 0.13 + 0.1 * Math.sin(t * 1.4 + d.p);
      glow(met > 0.4 && both ? rose : lilac, x, y, (2.2 + 5 * lit) * d.z * 1.5, (tw + lit * 0.75) * d.z);
      ctx.globalAlpha = clamp((tw * 1.5 + lit) * d.z); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, (0.55 + 0.5 * lit) * d.z, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    }

    // Your calls going out, then their answer coming back.
    const lights = 1 - smooth(MEET - 0.05, MEET + 0.22, t);
    for (let s = 0.1; s < Math.min(t, FOUND); s += TURN / 2) { const k = (t - s) / 1.7; if (k < 1) wave(cx, cy, easeOut(k * 0.6) * m * 0.85, m * 0.3, '206,158,255', 0.17 * smooth(0, 0.15, k) * (1 - k) ** 1.4); }
    if (both) { const k = since / 1.3; if (k > 0 && k < 1) wave(tx, ty, easeOut(k * 0.7) * m * 0.62, m * 0.26, '255,130,180', 0.3 * smooth(0, 0.12, k) * (1 - k) ** 1.4); }

    if (lights > 0) {
      for (const [side, sprite] of both ? [[-1, lilac], [1, rose]] : [[-1, lilac]]) {
        const seen = side > 0 ? smooth(FOUND - 0.03, FOUND + 0.22, t) : smooth(0.05, 0.5, t);
        if (seen <= 0) continue;
        // A tapering trail along the path just travelled.
        for (let i = 26; i > 0; i--) {
          const k = go - i * 0.0095; if (k <= 0 || go <= 0) continue;
          const [x, y] = orbit(k, side); const f = 1 - i / 27;
          glow(sprite, x, y, m * 0.045 * f + 1.5, 0.3 * f * lights * smooth(0, 0.12, go));
        }
        const [x, y] = orbit(go, side);
        const flare = side > 0 ? Math.exp(-Math.max(0, t - FOUND) * 4.5) : 0;
        const pulse = 1 + 0.1 * Math.sin(t * 5 + side);
        glow(sprite, x, y, m * (0.2 + 0.26 * flare) * pulse, 0.62 * seen * lights);
        glow(white, x, y, m * (0.055 + 0.05 * flare), 0.95 * seen * lights);
      }
    }

    // They meet.
    if (t > MEET - 0.12) {
      const s = t - MEET;
      glow(white, cx, cy, m * (0.2 + 0.5 * easeOut((s + 0.12) / 0.6)), 0.6 * smooth(-0.12, 0.02, s) * (1 - smooth(0.04, 0.75, s)));
      for (const b of beats) { const k = (t - b) / 1.75; if (k > 0 && k < 1) wave(cx, cy, m * 0.12 + k * far * 1.1, m * 0.5, both ? '255,120,175' : '196,140,255', 0.2 * smooth(0.02, 0.28, k) * (1 - k) ** 1.5); }
      const grow = smooth(0, 0.18, s) * (1 + 0.16 * Math.exp(-s * 5) * Math.sin(s * 9));
      let beat = 0;
      for (const b of beats) for (const [off, amp] of [[0, 0.055], [0.2, 0.03]]) { const u = t - b - off; if (u > 0) beat += amp * Math.exp(-u * 7.5) * Math.sin(Math.min(u * 13, Math.PI)); }
      const size = m * 0.33 * grow * (0.86 + 0.14 * easeOut(s / 0.7)) * (1 + beat);
      if (size > 1) {
        glow(both ? rose : violet, cx, cy, size * (1.7 + beat * 4), 0.42 * grow);
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.translate(cx, cy); ctx.scale(size / 96, size / 96); ctx.translate(-55, -52);
        ctx.globalAlpha = smooth(0, 0.2, s);
        // The app's own heart: ruby when it is mutual, purple while you wait. Lit softly from the upper left.
        const [c0, c1, c2, c3, c4] = both ? ['#ff9db6', '#f0416f', '#cf0f48', '#8f0637', '#52022a'] : ['#ead0ff', '#b679ee', '#8640c6', '#552089', '#2f0f55'];
        const body = ctx.createRadialGradient(34, 22, 2, 48, 42, 68);
        body.addColorStop(0, c0); body.addColorStop(0.24, c1); body.addColorStop(0.56, c2); body.addColorStop(0.84, c3); body.addColorStop(1, c4);
        ctx.fillStyle = body; ctx.fill(heart);
        ctx.save(); ctx.clip(heart);
        const soft = both ? '255,150,185' : '216,176,255';
        const bounce = ctx.createRadialGradient(74, 76, 0, 74, 76, 38);
        bounce.addColorStop(0, `rgba(${soft},.3)`); bounce.addColorStop(1, `rgba(${soft},0)`);
        ctx.fillStyle = bounce; ctx.fillRect(0, 0, 110, 110);
        // A fine lit rim: strongest where the light falls, gone on the far side.
        const rim = ctx.createLinearGradient(14, 8, 84, 92);
        rim.addColorStop(0, 'rgba(255,240,246,.75)'); rim.addColorStop(0.4, 'rgba(255,240,246,.08)'); rim.addColorStop(0.75, `rgba(${soft},.05)`); rim.addColorStop(1, `rgba(${soft},.5)`);
        ctx.lineWidth = 2.4; ctx.strokeStyle = rim; ctx.stroke(heart);
        ctx.translate(30, 24); ctx.rotate(-0.7); ctx.scale(1, 0.5);
        const sheen = ctx.createRadialGradient(0, 0, 0, 0, 0, 19);
        sheen.addColorStop(0, 'rgba(255,255,255,.62)'); sheen.addColorStop(0.45, 'rgba(255,255,255,.2)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sheen; ctx.fillRect(-20, -20, 40, 40);
        ctx.restore();
        ctx.restore();
      }
    }

    // Settle the edges and the area under the words.
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    const vig = ctx.createRadialGradient(cx, cy, far * 0.45, cx, cy, far * 1.2);
    vig.addColorStop(0, 'rgba(14,2,20,0)'); vig.addColorStop(1, 'rgba(14,2,20,.6)');
    ctx.fillStyle = vig; ctx.fillRect(0, 0, w, hgt);
    if (grain) { ctx.fillStyle = grain; ctx.fillRect(0, 0, w, hgt); }
  }
  return { draw, resize };
}
