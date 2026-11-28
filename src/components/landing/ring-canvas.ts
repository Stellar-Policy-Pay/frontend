export type Geometry = ReturnType<typeof geometryFor>;
const top = -Math.PI / 2;

export function geometryFor(width: number, height: number) {
  const mobile = width < 860;
  const radius = width * (mobile ? 1.52 : 1.45);
  const cx = width * (mobile ? 0.5 : 0.7);
  const cy = height * (mobile ? 0.64 : 0.41) + radius;
  const rail = radius - Math.min(radius * 0.24, height * 0.17);
  const step = (width * (mobile ? 0.83 : 0.41)) / rail;
  const arc = Math.asin(Math.min(0.97, Math.max(cx, width - cx) / rail)) + 0.09;
  return { width, height, radius, cx, cy, rail, step, arc };
}

function prepare(canvas: HTMLCanvasElement, { width, height }: Geometry) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext("2d");
  context?.setTransform(ratio, 0, 0, ratio, 0, 0);
  return context;
}

export function drawDisc(canvas: HTMLCanvasElement, geometry: Geometry) {
  const ctx = prepare(canvas, geometry);
  if (!ctx) return;
  const { cx, cy, radius, arc } = geometry;
  const surface = ctx.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius);
  surface.addColorStop(0, "#0d1017");
  surface.addColorStop(0.76, "#111318");
  surface.addColorStop(0.97, "#191d27");
  surface.addColorStop(1, "#222632");
  ctx.shadowColor = "rgba(61,123,255,.31)";
  ctx.shadowBlur = 85;
  ctx.shadowOffsetY = -21;
  ctx.fillStyle = surface;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, top - arc, top + arc);
  ctx.lineTo(cx, cy);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  for (let r = radius - 3; r > radius * 0.65; r -= 4.5) {
    const alpha = r > radius - 18 ? 0.12 : 0.033 + (Math.sin(r) + 1) * 0.007;
    ctx.strokeStyle = `rgba(230,236,255,${alpha})`;
    ctx.beginPath();
    ctx.arc(cx, cy, r, top - arc, top + arc);
    ctx.stroke();
  }
  const light = ctx.createLinearGradient(0, 0, geometry.width, 0);
  light.addColorStop(0, "transparent");
  light.addColorStop(0.67, "#9dbeff");
  light.addColorStop(1, "transparent");
  ctx.strokeStyle = light;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, top - arc, top + arc);
  ctx.stroke();
}

function radial(ctx: CanvasRenderingContext2D, g: Geometry, angle: number, r1: number, r2: number) {
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  ctx.moveTo(g.cx + x * r1, g.cy + y * r1);
  ctx.lineTo(g.cx + x * r2, g.cy + y * r2);
}

function engrave(ctx: CanvasRenderingContext2D, g: Geometry, rotation: number, r: number, phrase: string, color: string, size: number) {
  const glyphs = [...phrase];
  const advance = size * 0.77 / r;
  const first = Math.floor((-g.arc - rotation) / advance);
  const last = Math.ceil((g.arc - rotation) / advance);
  ctx.font = `600 ${size}px "Barlow Condensed", sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let n = first; n <= last; n++) {
    const angle = top + n * advance + rotation;
    ctx.save();
    ctx.translate(g.cx + r * Math.cos(angle), g.cy + r * Math.sin(angle));
    ctx.rotate(angle - top);
    ctx.fillText(glyphs[(n % glyphs.length + glyphs.length) % glyphs.length], 0, 0);
    ctx.restore();
  }
}

export function createRingPainter(canvas: HTMLCanvasElement, g: Geometry) {
  const ctx = prepare(canvas, g);
  if (!ctx) return () => {};
  return (rotation: number) => {
    ctx.clearRect(0, 0, g.width, g.height);
    const teeth = 4.8 / g.radius;
    const count = Math.ceil(g.arc / teeth) + 1;
    const offset = rotation % teeth;
    ctx.beginPath();
    for (let n = -count; n <= count; n++) {
      radial(ctx, g, top + offset + n * teeth, g.radius - 2, g.radius - 15);
    }
    ctx.strokeStyle = "#333743";
    ctx.stroke();
    const degree = Math.PI / 180;
    ctx.beginPath();
    for (let n = Math.floor((-g.arc - rotation) / degree); n * degree + rotation < g.arc; n++) {
      radial(ctx, g, top + rotation + n * degree, g.radius - 22, g.radius - (n % 5 === 0 ? 36 : 28));
    }
    ctx.strokeStyle = "rgba(217,229,255,.23)";
    ctx.stroke();
    engrave(ctx, g, rotation, g.radius - 51, " STELLAR POLICY PAY · SOROBAN · GENLAYER · CIRCLE USDC · ", "rgba(230,238,255,.36)", Math.max(12, g.width * 0.0105));
    engrave(ctx, g, rotation, g.radius - 78, " 01 / VAULT · 02 / FUND · 03 / LIMIT · 04 / REVIEW · 05 / SETTLE · 06 / RECEIPT · ", "rgba(122,164,255,.54)", Math.max(9, g.width * 0.008));
  };
}
