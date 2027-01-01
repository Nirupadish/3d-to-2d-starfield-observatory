import { useEffect, useState } from "react";
import ProjectionPlot2D from "./ProjectionPlot2D.jsx";

function fmt(n, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  return Number(n).toFixed(digits);
}

const LAB_TABS = [
  { id: "distance", label: "1 · Distance & Angle" },
  { id: "parallax", label: "2 · Parallax Orbit" },
  { id: "triangle", label: "3 · 3-Star Triangle" },
  { id: "compare", label: "4 · Persp vs Ortho" },
  { id: "rotation", label: "5 · Rotation Check" },
];

/**
 * Modular, Endurance-styled Math Lab hosting all 5 interactive mathematical applications.
 * Keeps the main Observatory completely clean when collapsed.
 */
export default function MathLabPanel({
  mode,
  pipeline,
  depthNorm,
  sunPoint2D,
  selectedIndex,
  hoveredIndex,
  onSelectIndex,
  onHoverIndex,
  observerLabel,
  activeTab,
  onTabChange,
  pairIds,
  setPairIds,
  triIds,
  setTriIds,
  parallaxActive,
  setParallaxActive,
  parallaxAmp,
  setParallaxAmp,
  parallaxPhase,
}) {
  const starIds = pipeline?.ids || [];
  const starOptions = starIds.slice(0, 40);

  const [distData, setDistData] = useState(null);
  const [triData, setTriData] = useState(null);
  const [rotDeg, setRotDeg] = useState([25, 40, 15]);
  const [rotData, setRotData] = useState(null);

  // 1. Two-star Distance & Angle (Dot Product)
  useEffect(() => {
    if (activeTab !== "distance") return;
    fetch("/api/math-lab/distance-angle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        star_a_id: pairIds[0],
        star_b_id: pairIds[1],
      }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setDistData)
      .catch(() => {});
  }, [activeTab, mode, pairIds]);

  // 3. Three-star Constellation Triangle (Cross Product)
  useEffect(() => {
    if (activeTab !== "triangle") return;
    fetch("/api/math-lab/triangle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        star_a_id: triIds[0],
        star_b_id: triIds[1],
        star_c_id: triIds[2],
      }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setTriData)
      .catch(() => {});
  }, [activeTab, mode, triIds]);

  // 5. Rotation Matrix Determinant & Distance-Preservation Check
  useEffect(() => {
    if (activeTab !== "rotation") return;
    const t = setTimeout(() => {
      fetch("/api/math-lab/rotation-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          star_a_id: pairIds[0],
          star_b_id: pairIds[1],
          rotate_deg: rotDeg,
        }),
      })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(setRotData)
        .catch(() => {});
    }, 50);
    return () => clearTimeout(t);
  }, [activeTab, mode, pairIds, rotDeg]);

  // Dual sun points for Persp vs Ortho side-by-side comparison
  const sunBoth = (() => {
    const V = pipeline?.camera?.view_matrix;
    const sun = pipeline?.sun_xyz || [0, 0, 0];
    const f = pipeline?.projection?.parameters?.focal_length ?? 1.6;
    if (!V) return { persp: null, ortho: null };
    const [sx, sy, sz] = sun;
    const xCam = V[0][0] * sx + V[0][1] * sy + V[0][2] * sz + V[0][3];
    const yCam = V[1][0] * sx + V[1][1] * sy + V[1][2] * sz + V[1][3];
    const zCam = V[2][0] * sx + V[2][1] * sy + V[2][2] * sz + V[2][3];
    const depth = -zCam;
    if (depth <= 1) return { persp: { visible: false, x: 0, y: 0 }, ortho: { visible: false, x: 0, y: 0 } };
    return {
      persp: { visible: true, x: (f * xCam) / depth, y: (f * yCam) / depth },
      ortho: { visible: true, x: xCam, y: yCam },
    };
  })();

  const renderSelect = (label, value, onChange) => (
    <label className="lab-select-wrap">
      <span>{label}</span>
      <select className="star-select" value={value || ""} onChange={(e) => onChange(e.target.value)}>
        {starOptions.map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className="math-lab-panel">
      <div className="lab-header">
        <div>
          <h2>✦ Interactive Math Applications</h2>
          <p className="lab-sub">
            All 5 tools run live on the Python + NumPy engine using true astronomical coordinates.
          </p>
        </div>
        <div className="lab-tabs" role="tablist" aria-label="Math Lab tools">
          {LAB_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={`star-pill ${activeTab === t.id ? "active" : ""}`}
              onClick={() => onTabChange(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ---------- 1. Distance & Angle (Vectors + Dot Product) ---------- */}
      {activeTab === "distance" && (
        <div className="lab-body">
          <div className="lab-controls-row">
            {renderSelect("Star A", pairIds[0] || distData?.star_a?.name, (v) =>
              setPairIds([v, pairIds[1] || distData?.star_b?.name])
            )}
            {renderSelect("Star B", pairIds[1] || distData?.star_b?.name, (v) =>
              setPairIds([pairIds[0] || distData?.star_a?.name, v])
            )}
            <span className="lab-hint-chip">Cyan line shown live in both 3D &amp; 2D ↑</span>
          </div>

          {distData && (
            <div className="lab-grid-3">
              <div className="step-card">
                <div className="step-num">True 3D Distance</div>
                <div className="lab-big-val">{fmt(distData.distance_pc, 2)} pc</div>
                <div className="step-values">
                  ≈ <strong>{fmt(distData.distance_ly, 1)} light-years</strong>
                </div>
                <div className="step-formula">‖B − A‖ = √(Δx² + Δy² + Δz²)</div>
                <div className="say-box">
                  “Even if two stars look close in 2D, this gives their real separation in 3D space.”
                </div>
              </div>

              <div className="step-card">
                <div className="step-num">Sky Angle (Dot Product)</div>
                <div className="lab-big-val">{fmt(distData.angle_deg, 2)}°</div>
                <div className="step-values">
                  cos(θ) = {fmt(distData.cos_theta, 4)} · {fmt(distData.angle_rad, 4)} rad
                </div>
                <div className="step-formula">cos(θ) = (A · B) / (‖A‖ · ‖B‖)</div>
                <div className="say-box">
                  “The dot product measures the exact angle between two stars from our Sun.”
                </div>
              </div>

              <div className="step-card">
                <div className="step-num">True Star Distances</div>
                <div className="step-values">
                  <strong>{distData.star_a.name}:</strong> {fmt(distData.star_a.distance_from_sun_pc, 2)} pc
                  <br />
                  <strong>{distData.star_b.name}:</strong> {fmt(distData.star_b.distance_from_sun_pc, 2)} pc
                </div>
                <div className="step-formula">
                  Δ = ({fmt(distData.difference_vector[0], 1)}, {fmt(distData.difference_vector[1], 1)},{" "}
                  {fmt(distData.difference_vector[2], 1)}) pc
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- 2. Earth-Orbit Parallax Simulator ---------- */}
      {activeTab === "parallax" && (
        <div className="lab-body">
          <div className="lab-controls-row">
            <button
              type="button"
              className={`ghost-btn ${parallaxActive ? "math-active" : ""}`}
              onClick={() => setParallaxActive((p) => !p)}
            >
              {parallaxActive ? "⏸ Stop Earth Orbit" : "▶ Start Earth Orbit Parallax"}
            </button>
            <label className="lab-slider-inline">
              <span>Orbit Baseline</span>
              <input
                type="range"
                min="30"
                max="260"
                step="10"
                value={parallaxAmp}
                onChange={(e) => setParallaxAmp(Number(e.target.value))}
              />
              <span className="mono gold-text">{parallaxAmp} pc</span>
            </label>
          </div>

          <div className="lab-grid-2">
            <div className="step-card">
              <div className="step-num">Live Orbit Offset</div>
              <div className="lab-big-val">
                {parallaxActive ? `${Math.sin(parallaxPhase) >= 0 ? "+" : ""}${fmt(Math.sin(parallaxPhase) * parallaxAmp, 0)} pc` : "Paused"}
              </div>
              <div className="step-note">
                Watch the <strong>2D Sky View</strong> above while Earth slides left ↔ right:
                nearby stars (*Proxima*, *Sirius*) swing noticeably across the sky, while distant
                supergiants (*Betelgeuse*, *Deneb*) barely move!
              </div>
            </div>

            <div className="step-card">
              <div className="step-num">Why Parallax Gives Distance</div>
              <div className="step-formula">
                d (parsecs) = 1000 / parallax (mas)
              </div>
              <div className="step-values">
                1 AU baseline creates a tiny angular shift <strong>p</strong>. Larger shift = closer
                star. Smaller shift = farther star.
              </div>
              <div className="say-box">
                “Hold a thumb near your face and blink left/right — that exact triangle is how Gaia
                maps the Milky Way!”
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------- 3. 3-Star Constellation Triangle (Cross Product) ---------- */}
      {activeTab === "triangle" && (
        <div className="lab-body">
          <div className="lab-controls-row">
            {renderSelect("Star A", triIds[0] || triData?.stars?.[0]?.name, (v) =>
              setTriIds([v, triIds[1] || triData?.stars?.[1]?.name, triIds[2] || triData?.stars?.[2]?.name])
            )}
            {renderSelect("Star B", triIds[1] || triData?.stars?.[1]?.name, (v) =>
              setTriIds([triIds[0] || triData?.stars?.[0]?.name, v, triIds[2] || triData?.stars?.[2]?.name])
            )}
            {renderSelect("Star C", triIds[2] || triData?.stars?.[2]?.name, (v) =>
              setTriIds([triIds[0] || triData?.stars?.[0]?.name, triIds[1] || triData?.stars?.[1]?.name, v])
            )}
            <span className="lab-hint-chip">Amber triangle + green normal shown live in 3D ↑</span>
          </div>

          {triData && (
            <div className="lab-grid-3">
              <div className="step-card">
                <div className="step-num">Triangle Area (Cross Product)</div>
                <div className="lab-big-val">{fmt(triData.area_pc2, 1)} pc²</div>
                <div className="step-values">
                  ≈ <strong>{fmt(triData.area_ly2, 0)} ly²</strong>
                </div>
                <div className="step-formula">Area = ½ · ‖(B − A) × (C − A)‖</div>
              </div>

              <div className="step-card">
                <div className="step-num">Unit Normal Vector n̂</div>
                <div className="step-formula">
                  n̂ = (u × v) / ‖u × v‖
                  <br />({fmt(triData.unit_normal[0], 3)}, {fmt(triData.unit_normal[1], 3)},{" "}
                  {fmt(triData.unit_normal[2], 3)})
                </div>
                <div className="step-note">
                  Shown as the bright <strong>green arrow</strong> sticking straight out of the 3D
                  triangle plane.
                </div>
              </div>

              <div className="step-card">
                <div className="step-num">Side Lengths (True 3D)</div>
                <div className="step-values">
                  AB: <strong>{fmt(triData.sides_pc.ab, 1)} pc</strong>
                  <br />
                  BC: <strong>{fmt(triData.sides_pc.bc, 1)} pc</strong>
                  <br />
                  CA: <strong>{fmt(triData.sides_pc.ca, 1)} pc</strong>
                </div>
                <div className="say-box">
                  “Change observer angle — the constellation shape changes because it is only a 2D
                  projection!”
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- 4. Side-by-Side Perspective vs Orthographic ---------- */}
      {activeTab === "compare" && (
        <div className="lab-body">
          <div className="lab-compare-grid">
            <div className="lab-compare-card">
              <div className="panel-head">
                <span className="panel-title">Perspective (x&apos; = f·x / depth)</span>
                <span className="panel-sub">Real human / telescope view</span>
              </div>
              <ProjectionPlot2D
                xyPoints={pipeline?.projection?.perspective?.raw_xy || []}
                clipStatus={pipeline?.projection?.perspective?.clip_status || []}
                ids={starIds}
                names={pipeline?.names || []}
                depthNorm={depthNorm}
                bpRp={pipeline?.bp_rp || []}
                magnitudes={pipeline?.magnitudes || []}
                colorMode="real"
                selectedIndex={selectedIndex}
                hoveredIndex={hoveredIndex}
                sunPoint={sunBoth.persp || sunPoint2D}
                onSelectIndex={onSelectIndex}
                onHoverIndex={onHoverIndex}
                isPerspective={true}
                observerLabel={`${observerLabel} · PERSP`}
                height={340}
              />
            </div>

            <div className="lab-compare-card">
              <div className="panel-head">
                <span className="panel-title">Orthographic (x&apos; = x, y&apos; = y)</span>
                <span className="panel-sub">Flat — depth completely dropped</span>
              </div>
              <ProjectionPlot2D
                xyPoints={pipeline?.projection?.orthographic?.raw_xy || []}
                clipStatus={pipeline?.projection?.orthographic?.clip_status || []}
                ids={starIds}
                names={pipeline?.names || []}
                depthNorm={depthNorm}
                bpRp={pipeline?.bp_rp || []}
                magnitudes={pipeline?.magnitudes || []}
                colorMode="real"
                selectedIndex={selectedIndex}
                hoveredIndex={hoveredIndex}
                sunPoint={sunBoth.ortho || sunPoint2D}
                onSelectIndex={onSelectIndex}
                onHoverIndex={onHoverIndex}
                isPerspective={false}
                observerLabel={`${observerLabel} · ORTHO`}
                height={340}
              />
            </div>
          </div>
          <div className="say-box" style={{ marginTop: "0.4rem" }}>
            “Left divides by depth so near stars spread wider and far stars shrink. Right simply
            drops z — proving projection loses 3D depth.”
          </div>
        </div>
      )}

      {/* ---------- 5. Rotation Matrix Determinant & Distance Check ---------- */}
      {activeTab === "rotation" && (
        <div className="lab-body">
          <div className="lab-controls-row">
            {["Rx", "Ry", "Rz"].map((ax, i) => (
              <label key={ax} className="lab-slider-inline">
                <span>{ax}</span>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  value={rotDeg[i]}
                  onChange={(e) => {
                    const next = [...rotDeg];
                    next[i] = Number(e.target.value);
                    setRotDeg(next);
                  }}
                />
                <span className="mono gold-text">{rotDeg[i]}°</span>
              </label>
            ))}
          </div>

          {rotData && (
            <div className="lab-grid-3">
              <div className="step-card">
                <div className="step-num">3×3 Rotation Matrix R</div>
                <div className="lab-matrix-3x3">
                  {rotData.matrix_3x3.flatMap((row, r) =>
                    row.map((val, c) => <div key={`${r}-${c}`}>{fmt(val, 3)}</div>)
                  )}
                </div>
                <div className="step-note">R = Rz({rotDeg[2]}°) · Ry({rotDeg[1]}°) · Rx({rotDeg[0]}°)</div>
              </div>

              <div className="step-card">
                <div className="step-num">Volume &amp; Orthonormality</div>
                <div className="lab-big-val">
                  det(R) = {fmt(rotData.determinant, 6)}{" "}
                  <span className="lab-badge-ok">{rotData.is_volume_preserving ? "PASS" : "FAIL"}</span>
                </div>
                <div className="step-formula">
                  ‖RᵀR − I‖ = {rotData.orthogonality_error.toExponential(2)}
                </div>
                <div className="step-note">
                  Determinant = +1 proves rotation never stretches, squashes, or mirrors space.
                </div>
              </div>

              <div className="step-card">
                <div className="step-num">Distance Preservation Check</div>
                <div className="step-values">
                  Before: <strong>{fmt(rotData.distance_before_pc, 4)} pc</strong>
                  <br />
                  After: &nbsp;<strong>{fmt(rotData.distance_after_pc, 4)} pc</strong>
                  <br />
                  Diff: &nbsp;&nbsp;<code>{rotData.distance_error_pc.toExponential(2)}</code>{" "}
                  <span className="lab-badge-ok">
                    {rotData.is_distance_preserved ? "EXACT" : "DIFF"}
                  </span>
                </div>
                <div className="say-box">
                  “Rotating {rotData.star_a} and {rotData.star_b} moves their coordinates, yet the
                  distance between them never changes!”
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
