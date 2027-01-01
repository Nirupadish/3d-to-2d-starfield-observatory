import { useEffect, useRef, useState } from "react";

/**
 * Pure 3D Moving Deep-Space Landing Page.
 * Renders a 60fps perspective 3D starfield with soft glowing stars, subtle cosmic
 * nebula haze, delicate drifting parallax connections, and a warp transition into
 * the live 3D -> 2D Starfield Observatory.
 *
 * Pure presentation layer — zero math/dataset/projection code touched.
 */
export default function LandingPage({ onEnter }) {
  const canvasRef = useRef(null);
  const warpingRef = useRef(false);
  const [isWarping, setIsWarping] = useState(false);

  const triggerEnter = () => {
    if (warpingRef.current) return;
    warpingRef.current = true;
    setIsWarping(true);
    window.setTimeout(() => {
      onEnter();
    }, 620);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        triggerEnter();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = window.innerWidth;
    let H = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(W * dpr));
      canvas.height = Math.max(1, Math.floor(H * dpr));
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    // Smooth camera banking parallax following the mouse
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    const onMove = (e) => {
      mouse.tx = (e.clientX / Math.max(W, 1) - 0.5) * 2;
      mouse.ty = (e.clientY / Math.max(H, 1) - 0.5) * 2;
    };
    window.addEventListener("mousemove", onMove, { passive: true });

    // Layered 3D starfield spanning a wide cosmic volume
    const STAR_COUNT = 900;
    const DEPTH = 1800;
    const makeStar = (randomZ = true) => {
      const tintPick = Math.random();
      let color = "255, 250, 240"; // pure starlight white
      if (tintPick < 0.30) color = "170, 210, 255"; // hot blue-white
      else if (tintPick > 0.72) color = "255, 206, 138"; // warm amber-gold
      else if (tintPick > 0.60) color = "255, 178, 128"; // soft orange star
      return {
        x: (Math.random() - 0.5) * 2800,
        y: (Math.random() - 0.5) * 1900,
        z: randomZ ? Math.random() * DEPTH + 1 : DEPTH,
        pz: DEPTH,
        color,
        baseSize: 0.8 + Math.random() * 2.0,
        twinkleOffset: Math.random() * Math.PI * 2,
      };
    };

    const stars = Array.from({ length: STAR_COUNT }, () => makeStar(true));

    // Distant slow drifting nebula clouds (subtle depth atmosphere, zero black hole)
    const nebulae = [
      { x: 0.22, y: 0.30, r: 0.42, color: "58, 102, 188", alpha: 0.085, drift: 0.00018 },
      { x: 0.78, y: 0.68, r: 0.46, color: "212, 132, 42", alpha: 0.075, drift: 0.00015 },
      { x: 0.62, y: 0.24, r: 0.32, color: "120, 88, 180", alpha: 0.055, drift: 0.00021 },
      { x: 0.35, y: 0.78, r: 0.34, color: "62, 132, 170", alpha: 0.05, drift: 0.00017 },
    ];

    let warpFactor = 1.0;
    let rafId = 0;

    const render = (time) => {
      rafId = requestAnimationFrame(render);

      mouse.x += (mouse.tx - mouse.x) * 0.04;
      mouse.y += (mouse.ty - mouse.y) * 0.04;

      if (warpingRef.current) {
        warpFactor = Math.min(warpFactor * 1.15 + 0.4, 38);
      } else {
        warpFactor = 1.0;
      }

      // Deep space background with subtle warp trails on exit
      ctx.fillStyle = warpingRef.current ? "rgba(2, 4, 10, 0.26)" : "#02040a";
      ctx.fillRect(0, 0, W, H);

      // Gentle drifting cosmic nebula washes
      if (!warpingRef.current) {
        for (const n of nebulae) {
          const nx = W * (n.x + Math.sin(time * n.drift) * 0.03) - mouse.x * 16;
          const ny = H * (n.y + Math.cos(time * n.drift * 1.2) * 0.025) - mouse.y * 12;
          const nr = Math.max(W, H) * n.r;
          const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
          g.addColorStop(0, `rgba(${n.color}, ${n.alpha})`);
          g.addColorStop(0.5, `rgba(${n.color}, ${n.alpha * 0.35})`);
          g.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(nx, ny, nr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const cx = W * 0.5 - mouse.x * 55;
      const cy = H * 0.5 - mouse.y * 38;
      const fov = Math.min(W, H) * 0.68;
      const speed = prefersReduced ? 0 : 2.15 * warpFactor;

      // Subtle gentle 3D roll while flying through space
      const roll = prefersReduced ? 0 : Math.sin(time * 0.00018) * 0.035;
      const cosR = Math.cos(roll);
      const sinR = Math.sin(roll);

      // Track nearby bright stars for delicate 3D constellation links
      const linkCandidates = [];

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.pz = s.z;
        s.z -= speed;
        if (s.z <= 3) {
          Object.assign(s, makeStar(false));
          continue;
        }

        // Apply subtle camera roll in XY plane
        const rx = s.x * cosR - s.y * sinR;
        const ry = s.x * sinR + s.y * cosR;

        const sx = cx + (rx / s.z) * fov;
        const sy = cy + (ry / s.z) * fov;
        if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;

        const life = 1 - s.z / DEPTH;
        const twinkle = 0.85 + Math.sin(time * 0.002 + s.twinkleOffset) * 0.15;
        const alpha = Math.min(1, life * 1.35 * twinkle);

        if (warpFactor > 2.0) {
          // Hyper-drive streak transition into the observatory
          const prx = s.x * cosR - s.y * sinR;
          const pry = s.x * sinR + s.y * cosR;
          const px = cx + (prx / s.pz) * fov;
          const py = cy + (pry / s.pz) * fov;
          ctx.strokeStyle = `rgba(${s.color}, ${alpha})`;
          ctx.lineWidth = Math.max(0.7, s.baseSize * life * 1.5);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        } else {
          const r = Math.max(0.45, s.baseSize * (0.35 + life * 1.45));

          // Soft volumetric halo for closer stars
          if (life > 0.62) {
            const haloR = r * 4.2;
            const hg = ctx.createRadialGradient(sx, sy, 0, sx, sy, haloR);
            hg.addColorStop(0, `rgba(${s.color}, ${alpha * 0.55})`);
            hg.addColorStop(0.4, `rgba(${s.color}, ${alpha * 0.16})`);
            hg.addColorStop(1, "rgba(0, 0, 0, 0)");
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = `rgba(${s.color}, ${alpha})`;
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();

          if (life > 0.52 && linkCandidates.length < 55) {
            linkCandidates.push({ x: sx, y: sy, a: alpha });
          }
        }
      }

      // Delicate translucent constellation links between nearby foreground stars
      if (warpFactor <= 2.0 && linkCandidates.length > 1) {
        const maxDist = Math.min(W, H) * 0.17;
        const maxDist2 = maxDist * maxDist;
        ctx.lineWidth = 0.7;
        for (let i = 0; i < linkCandidates.length; i++) {
          const a = linkCandidates[i];
          for (let j = i + 1; j < linkCandidates.length; j++) {
            const b = linkCandidates[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < maxDist2) {
              const fade = (1 - Math.sqrt(d2) / maxDist) * 0.14;
              ctx.strokeStyle = `rgba(255, 224, 170, ${fade})`;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }
      }
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <div className={`landing-shell ${isWarping ? "warping" : ""}`}>
      <canvas ref={canvasRef} className="landing-canvas" aria-hidden="true" />
      <div className="landing-vignette" aria-hidden="true" />

      <div className="landing-content">
        <div className="landing-eyebrow">
          <span className="landing-eyebrow-dot" />
          GAIA DR3 · LINEAR ALGEBRA OBSERVATORY
        </div>

        <h1 className="landing-title">
          <span className="landing-title-top">3D → 2D</span>
          <span className="landing-title-main">Starfield</span>
        </h1>

        <p className="landing-desc">
          Explore real stars in 3D space and watch linear transformations project them onto a 2D
          sky.
        </p>

        <button type="button" className="landing-cta" onClick={triggerEnter}>
          <span className="landing-cta-sheen" aria-hidden="true" />
          <span>Enter Observatory</span>
          <span className="landing-cta-arrow" aria-hidden="true">
            →
          </span>
        </button>
      </div>

      <footer className="landing-footer">
        <span>ICRS · J2016.0</span>
        <span className="landing-sep">·</span>
        <span>PERSPECTIVE &amp; ORTHOGRAPHIC</span>
        <span className="landing-sep">·</span>
        <span>PRESS ENTER TO LAUNCH</span>
      </footer>
    </div>
  );
}
