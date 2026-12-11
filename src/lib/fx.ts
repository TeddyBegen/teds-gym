// Small, dependency-free "juice": confetti, haptics and a motion switch.

export function motionEnabled(): boolean {
  if (document.documentElement.dataset.motion === 'off') return false;
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Time for a success pulse (.btn.confirmed) to play before moving on; none when motion is off. Under 400 ms. */
export function confirmPause(): Promise<void> {
  return new Promise((r) => setTimeout(r, motionEnabled() ? 320 : 0));
}

/** Short buzz on Android; iOS Safari has no vibration API, so it's a no-op there. */
export function haptic(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

const COLORS = ['#ff7a1a', '#ffffff', '#f5b041', '#5ee7ff', '#ff6bd6', '#8b7bff'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
  life: number;
  circle: boolean;
}

/**
 * Fire a confetti burst. `origin` is in viewport pixels (defaults to top-centre).
 * `power` scales particle count and speed: 0.5 for a small pop, 1 for a PR, 2 for finishing a workout.
 */
export function confetti(opts: { x?: number; y?: number; power?: number; spread?: number } = {}) {
  if (!motionEnabled()) return;
  const power = opts.power ?? 1;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-canvas';
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.remove();
  ctx.scale(dpr, dpr);

  const ox = opts.x ?? innerWidth / 2;
  const oy = opts.y ?? innerHeight * 0.35;
  const spread = opts.spread ?? Math.PI * 2;
  const count = Math.round(70 * power);
  const parts: Particle[] = Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * spread;
    const speed = (4 + Math.random() * 7) * Math.sqrt(power);
    return {
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      w: 5 + Math.random() * 6,
      h: 8 + Math.random() * 8,
      color: COLORS[(Math.random() * COLORS.length) | 0],
      life: 1,
      circle: Math.random() < 0.25,
    };
  });

  let last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(2, (now - last) / 16.67);
    last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = 0;
    for (const p of parts) {
      if (p.life <= 0) continue;
      p.vy += 0.25 * dt;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.life -= 0.008 * dt;
      if (p.y > innerHeight + 20) p.life = 0;
      if (p.life <= 0) continue;
      alive++;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.circle) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Fake 3D flutter by squashing the width over time.
        ctx.scale(Math.cos(p.rot * 3), 1);
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }
    if (alive) requestAnimationFrame(tick);
    else canvas.remove();
  };
  requestAnimationFrame(tick);
}

/** Confetti from the centre of an element. */
export function confettiFrom(el: Element | null | undefined, power = 0.6) {
  if (!el) return confetti({ power });
  const r = el.getBoundingClientRect();
  confetti({ x: r.left + r.width / 2, y: r.top + r.height / 2, power, spread: Math.PI * 1.2 });
}
