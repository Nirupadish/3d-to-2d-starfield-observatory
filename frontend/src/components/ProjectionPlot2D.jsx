import { useEffect, useRef, useState } from "react";

/**
 * Maps Gaia DR3 real color index (bp_rp) to true approximate star color.
 */
function bpRpToCss(bpRp) {
  const b = Number.isFinite(bpRp) ? Math.max(-0.3, Math.min(3.0, bpRp)) : 0.82;
  if (b < 0.5) {
    const k = (b + 0.3) / 0.8;
    return `rgb(${Math.round(155 + 95 * k)}, ${Math.round(190 + 58 * k)}, 255)`;
  }
  if (b < 1.2) {
    const k = (b - 0.5) / 0.7;
    return `rgb(255, ${Math.round(248 - 22 * k)}, ${Math.round(255 - 85 * k)})`;
  }
  const k = Math.min(1, (b - 1.2) / 1.5);
  return `rgb(255, ${Math.round(226 - 98 * k)}, ${Math.round(170 - 110 * k)})`;
}

/**
 * Intuitive star depth color: Near = bright orange (#ff8a24) -> Far = pure white (#f5f8ff).
 */
export function depthToStarCss(t) {
  const c = Math.max(0, Math.min(1, t));
  if (c < 0.5) {
    const k = c * 2;
    return `rgb(255, ${Math.round(138 + (208 - 138) * k)}, ${Math.round(36 + (148 - 36) * k)})`;
  }
  const k = (c - 0.5) * 2;
  return `rgb(${Math.round(255 - 10 * k)}, ${Math.round(208 + (248 - 208) * k)}, ${Math.round(148 + (255 - 148) * k)})`;
}

/**
 * Telescope / Spaceship Window 2D Sky Renderer.
 * Displays the exact 2D projected coordinates calculated by Python + NumPy (projection.py)
 * from the observer's position inside the starfield.
 */
export default function ProjectionPlot2D({
  xyPoints = [],
  clipStatus = [],
  ids = [],
  names = [],
  depthNorm = [],
  bpRp = [],
  magnitudes = [],
  colorMode = "depth",
  selectedIndex = 0,
  hoveredIndex = null,
  sunPoint = null,
  onSelectIndex,
  onHoverIndex,
  isPerspective = true,
  observerLabel = "Outside Cluster",
  overlay = null,
  height = 460,
}) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const screenPtsRef = useRef([]);
  const [size, setSize] = useState({ width: 560, height });
  const [hoverInfo, setHoverInfo] = useState(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const update = () => {
      const w = Math.floor(el.clientWidth || 560);
      if (w > 20) setSize({ width: w, height });
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = size.width;
    const H = size.height;
    canvas.width = Math.max(1, Math.floor(W * dpr));
    canvas.height = Math.max(1, Math.floor(H * dpr));
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Deep space radial glow background
    const bgGrad = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.62);
    bgGrad.addColorStop(0, "#091224");
    bgGrad.addColorStop(0.6, "#040812");
    bgGrad.addColorStop(1, "#02040a");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Collect visible points (ignore clipped behind-camera points for view fitting)
    const visibleCoords = [];
    const allCoords = [];
    for (let i = 0; i < xyPoints.length; i++) {
      const pt = xyPoints[i];
      if (!pt || pt[0] === null || pt[1] === null) continue;
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      allCoords.push([x, y]);
      if ((clipStatus[i] || "visible") === "visible") {
        visibleCoords.push([x, y]);
      }
    }

    const fitCoords = visibleCoords.length >= 2 ? visibleCoords : allCoords;
    if (fitCoords.length === 0) {
      ctx.fillStyle = "#8b9cbc";
      ctx.font = "13px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No stars in front of the observer — try stepping back!", W / 2, H / 2);
      screenPtsRef.current = [];
      return;
    }

    // Use robust 5th–95th percentile bounds for Perspective when standing between stars
    // so ultra-close flyby stars don't squash the rest of the sky into a tiny dot!
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;

    if (isPerspective && fitCoords.length >= 12) {
      const xs = fitCoords.map((p) => p[0]).sort((a, b) => a - b);
      const ys = fitCoords.map((p) => p[1]).sort((a, b) => a - b);
      const lo = Math.floor(fitCoords.length * 0.05);
      const hi = Math.floor(fitCoords.length * 0.95);
      minX = xs[lo];
      maxX = xs[hi];
      minY = ys[lo];
      maxY = ys[hi];
    } else {
      for (const [x, y] of fitCoords) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const spanX = Math.max(maxX - minX, 1e-4);
    const spanY = Math.max(maxY - minY, 1e-4);
    const dataPerPx = Math.max(spanX / (W * 0.84), spanY / (H * 0.84));

    const toPxX = (x) => W / 2 + (x - cx) / dataPerPx;
    const toPxY = (y) => H / 2 - (y - cy) / dataPerPx;

    // Subtle telescope reticle (circular FOV rings + delicate center crosshair)
    ctx.strokeStyle = "rgba(63, 185, 80, 0.14)";
    ctx.lineWidth = 1;
    const rMax = Math.min(W, H) * 0.44;
    for (const frac of [0.35, 0.7, 1.0]) {
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, rMax * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(W / 2 - 14, H / 2);
    ctx.lineTo(W / 2 + 14, H / 2);
    ctx.moveTo(W / 2, H / 2 - 14);
    ctx.lineTo(W / 2, H / 2 + 14);
    ctx.stroke();

    // Draw glowing stars
    const screenPts = [];
    const baseR = xyPoints.length > 2000 ? 1.8 : xyPoints.length > 200 ? 3.1 : 5.5;

    for (let i = 0; i < xyPoints.length; i++) {
      const pt = xyPoints[i];
      if (!pt || pt[0] === null || pt[1] === null) continue;
      if ((clipStatus[i] || "visible") === "behind_camera") continue;

      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

      const px = toPxX(x);
      const py = toPxY(y);
      if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;

      const t = depthNorm[i] ?? 0.5;
      screenPts.push({ i, px, py, x, y, id: ids[i] || `${i}`, t });

      if (i === selectedIndex) continue;

      const mag = Number.isFinite(magnitudes[i]) ? magnitudes[i] : 14.5;
      // Brighter stars (lower magnitude) appear gently larger in real-color mode
      const magScale = colorMode === "real" ? Math.max(0.65, Math.min(2.1, (19 - mag) / 4.2)) : 1.0;
      const r = (isPerspective ? baseR * (1.75 - 1.15 * t) : baseR) * magScale;
      const haloR = r * 2.7;
      const color = colorMode === "real" ? bpRpToCss(bpRp[i]) : depthToStarCss(t);

      // Soft radial star glow
      const g = ctx.createRadialGradient(px, py, 0, px, py, haloR);
      g.addColorStop(0, color);
      g.addColorStop(0.35, color.replace("rgb(", "rgba(").replace(")", ", 0.55)"));
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Crisp star name label with dark pill backing in Class Demo mode
      if (names && names[i]) {
        const label = names[i];
        ctx.font = "600 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif";
        const tw = ctx.measureText(label).width;
        const lx = Math.round(px);
        const ly = Math.round(py - Math.max(r, 7) - 13);
        ctx.fillStyle = "rgba(4, 8, 18, 0.85)";
        ctx.fillRect(Math.round(lx - tw / 2 - 5), ly - 9, Math.round(tw + 10), 17);
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, lx, ly);
      }
    }

    // Hovered ring
    if (hoveredIndex !== null && hoveredIndex !== selectedIndex) {
      const hp = screenPts.find((p) => p.i === hoveredIndex);
      if (hp) {
        ctx.strokeStyle = "#38f2ff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(hp.px, hp.py, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Glowing red Sun if it is inside the observer's forward view
    if (sunPoint && sunPoint.visible) {
      const sunX = toPxX(sunPoint.x);
      const sunY = toPxY(sunPoint.y);
      if (sunX >= -20 && sunX <= W + 20 && sunY >= -20 && sunY <= H + 20) {
        const sunG = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 22);
        sunG.addColorStop(0, "rgba(255, 69, 58, 1)");
        sunG.addColorStop(0.35, "rgba(255, 59, 48, 0.55)");
        sunG.addColorStop(1, "rgba(255, 59, 48, 0)");
        ctx.fillStyle = sunG;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 22, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#ff3b30";
        ctx.beginPath();
        ctx.arc(sunX, sunY, 5.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#ff857d";
        ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.fillText("SUN", sunX, sunY - 12);
      }
    }

    // Tracked golden star
    const sel = xyPoints[selectedIndex];
    if (sel && sel[0] !== null && sel[1] !== null && clipStatus[selectedIndex] !== "behind_camera") {
      const sx = toPxX(Number(sel[0]));
      const sy = toPxY(Number(sel[1]));
      if (sx >= -10 && sx <= W + 10 && sy >= -10 && sy <= H + 10) {
        const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 18);
        sg.addColorStop(0, "rgba(255, 224, 128, 1)");
        sg.addColorStop(0.4, "rgba(255, 200, 87, 0.5)");
        sg.addColorStop(1, "rgba(255, 200, 87, 0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sx, sy, 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "rgba(255, 200, 87, 0.75)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 11, 0, Math.PI * 2);
        ctx.stroke();

        if (names && names[selectedIndex]) {
          const label = names[selectedIndex];
          ctx.font = "700 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif";
          const tw = ctx.measureText(label).width;
          const lx = Math.round(sx);
          const ly = Math.round(sy - 21);
          ctx.fillStyle = "rgba(4, 8, 18, 0.92)";
          ctx.fillRect(Math.round(lx - tw / 2 - 6), ly - 10, Math.round(tw + 12), 20);
          ctx.strokeStyle = "rgba(255, 200, 87, 0.85)";
          ctx.lineWidth = 1;
          ctx.strokeRect(Math.round(lx - tw / 2 - 6), ly - 10, Math.round(tw + 12), 20);
          ctx.fillStyle = "#ffc857";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, lx, ly);
        }
      }
    }

    // Optional Math Lab 2D geometry overlays (pair line or 3-star triangle)
    if (overlay) {
      const getPx = (idx) => {
        if (!Number.isInteger(idx) || !xyPoints[idx]) return null;
        if (clipStatus[idx] === "behind_camera") return null;
        const p = xyPoints[idx];
        if (p[0] === null || p[1] === null) return null;
        const x = Number(p[0]);
        const y = Number(p[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        return { x: toPxX(x), y: toPxY(y) };
      };

      if (overlay.type === "pair") {
        const a = getPx(overlay.idxA);
        const b = getPx(overlay.idxB);
        if (a && b) {
          ctx.save();
          ctx.strokeStyle = "#38f2ff";
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.setLineDash([]);
          for (const p of [a, b]) {
            ctx.strokeStyle = "#38f2ff";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      if (overlay.type === "triangle") {
        const a = getPx(overlay.idxA);
        const b = getPx(overlay.idxB);
        const c = getPx(overlay.idxC);
        if (a && b && c) {
          ctx.save();
          ctx.fillStyle = "rgba(245, 166, 35, 0.14)";
          ctx.strokeStyle = "#ffcf70";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineTo(c.x, c.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Subtle telescope HUD label
    ctx.fillStyle = "rgba(63, 185, 80, 0.85)";
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`VIEW FROM: ${observerLabel.toUpperCase()}`, 14, 22);

    ctx.fillStyle = "rgba(180, 200, 230, 0.75)";
    ctx.textAlign = "right";
    ctx.fillText(`${screenPts.length} STARS IN VIEW`, W - 14, 22);

    screenPtsRef.current = screenPts;
  }, [xyPoints, clipStatus, ids, names, depthNorm, bpRp, magnitudes, colorMode, selectedIndex, hoveredIndex, sunPoint, isPerspective, observerLabel, overlay, size]);

  const findNearest = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    let best = null;
    let bestDist2 = 169;
    for (const p of screenPtsRef.current) {
      const dx = p.px - mx;
      const dy = p.py - my;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDist2) {
        bestDist2 = d2;
        best = p;
      }
    }
    return best ? { ...best, mx, my } : null;
  };

  return (
    <div
      ref={wrapRef}
      className="plotly-wrap"
      style={{ position: "relative", height, width: "100%" }}
    >
      <canvas
        ref={canvasRef}
        onMouseMove={(e) => {
          const best = findNearest(e);
          setHoverInfo(best);
          if (onHoverIndex) onHoverIndex(best ? best.i : null);
        }}
        onMouseLeave={() => {
          setHoverInfo(null);
          if (onHoverIndex) onHoverIndex(null);
        }}
        onClick={(e) => {
          const best = findNearest(e);
          if (best && onSelectIndex) onSelectIndex(best.i);
        }}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          cursor: hoverInfo ? "pointer" : "crosshair",
        }}
      />
      {hoverInfo && (
        <div
          style={{
            position: "absolute",
            left: Math.min(hoverInfo.mx + 12, Math.max(8, size.width - 190)),
            top: Math.max(8, hoverInfo.my - 54),
            background: "rgba(6, 11, 24, 0.94)",
            border: "1px solid rgba(63, 185, 80, 0.45)",
            borderRadius: 8,
            padding: "0.35rem 0.55rem",
            fontSize: "0.72rem",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            color: "#e6ecf5",
            pointerEvents: "none",
          }}
        >
          <div style={{ color: "#ffc857" }}>Click to track · {hoverInfo.id}</div>
          <div>
            Sky pos: ({hoverInfo.x.toFixed(2)}, {hoverInfo.y.toFixed(2)})
          </div>
        </div>
      )}
    </div>
  );
}
