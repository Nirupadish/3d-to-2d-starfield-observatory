import { useEffect, useMemo, useRef, useState } from "react";
import LandingPage from "./components/LandingPage.jsx";
import MathLabPanel from "./components/MathLabPanel.jsx";
import ProjectionPlot2D from "./components/ProjectionPlot2D.jsx";
import StarCanvas3D from "./components/StarCanvas3D.jsx";

function fmt(n, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  return Number(n).toFixed(digits);
}

const OBSERVER_PRESETS = [
  { id: "outside", label: "Outside Cluster" },
  { id: "inside", label: "Between Stars" },
  { id: "edge", label: "Side Edge" },
  { id: "sun", label: "From Sun (Origin)" },
];

export default function App() {
  const fileInputRef = useRef(null);

  const [entered, setEntered] = useState(false); // Cinematic landing screen first
  const [mode, setMode] = useState("demo"); // demo (10 named) | hero (20) | working (800) | full (All)
  const [viewLayout, setViewLayout] = useState("both"); // both | 3d | 2d
  const [frame, setFrame] = useState("icrs"); // icrs (Sun at 0,0,0) | galactocentric (Sgr A* at 0,0,0)
  const [colorMode, setColorMode] = useState("real"); // real (Gaia bp_rp + mag) | depth (orange -> white)
  const [projectionType, setProjectionType] = useState("perspective");
  const [observerPreset, setObserverPreset] = useState("outside"); // Clean classroom view of all 10 stars!
  const [orbitAngle, setOrbitAngle] = useState(0); // rotate observer around look direction
  const [distanceOffset, setDistanceOffset] = useState(0); // step forward / backward
  const [focalLength, setFocalLength] = useState(1.6);
  const [isSpinning, setIsSpinning] = useState(false);
  const [showMath, setShowMath] = useState(true);

  // Interactive Math Lab (5 applications — collapsed cleanly by default)
  const [showMathLab, setShowMathLab] = useState(false);
  const [mathLabTab, setMathLabTab] = useState("distance");
  const [pairIds, setPairIds] = useState(["Sirius", "Betelgeuse"]);
  const [triIds, setTriIds] = useState(["Sirius", "Betelgeuse", "Rigel"]);
  const [parallaxActive, setParallaxActive] = useState(false);
  const [parallaxAmp, setParallaxAmp] = useState(120);
  const [parallaxPhase, setParallaxPhase] = useState(0);

  const [selectedStarId, setSelectedStarId] = useState(null);
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const [datasetName, setDatasetName] = useState("gaia_dr3_stars.csv");
  const [totalStars, setTotalStars] = useState(null);
  const [apiStatus, setApiStatus] = useState("checking");
  const [uploadMsg, setUploadMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [clusterInfo, setClusterInfo] = useState(null); // centroid + radius from backend
  const [pipeline, setPipeline] = useState(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setViewLayout("both");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => {
        setApiStatus("ok");
        setDatasetName(d.dataset_name || "gaia_dr3_stars.csv");
        setTotalStars(d.valid_stars);
      })
      .catch(() => setApiStatus("err"));
  }, []);

  // Load dataset centroid & radius so observer presets place the telescope meaningfully
  useEffect(() => {
    fetch(`/api/dataset?mode=${mode}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (d?.summary) setClusterInfo(d.summary);
      })
      .catch(() => {});
  }, [mode, datasetName]);

  // Compute exact observer eye & target coordinates relative to the star cloud & real Sun
  const observerCoords = useMemo(() => {
    const activeSummary = pipeline?.summary_transformed || clusterInfo;
    if (!activeSummary) return { eye: null, target: null };
    const [cx, cy, cz] = activeSummary.centroid;
    const sunX = pipeline?.sun_xyz?.[0] ?? (frame === "galactocentric" ? -8122 : 0);
    const sunY = pipeline?.sun_xyz?.[1] ?? 0;
    const sunZ = pipeline?.sun_xyz?.[2] ?? (frame === "galactocentric" ? 20.8 : 0);
    const R = Math.max(activeSummary.radius || 400, 120);
    const rad = (orbitAngle * Math.PI) / 180;

    if (observerPreset === "sun") {
      // Observing from our red Sun's real position in the active frame!
      const dx = cx - sunX;
      const dy = cy - sunY;
      const dz = cz - sunZ;
      const len = Math.hypot(dx, dy, dz) || 1;
      const push = distanceOffset * 2.5;
      return {
        eye: [sunX + (dx / len) * push, sunY + (dy / len) * push, sunZ + (dz / len) * push],
        target: [
          cx + Math.sin(rad) * R * 0.45,
          cy - Math.sin(rad) * R * 0.45,
          cz,
        ],
      };
    }

    if (observerPreset === "inside") {
      // Place observer RIGHT INSIDE the middle of the star cluster looking outward through the stars!
      const eyeDist = Math.max(-R * 0.25, distanceOffset * 2);
      const eyeX = cx + Math.cos(rad) * eyeDist;
      const eyeY = cy + Math.sin(rad) * eyeDist;
      const eyeZ = cz;
      // Look forward outward across the rest of the stars
      return {
        eye: [eyeX, eyeY, eyeZ],
        target: [
          eyeX + Math.cos(rad) * R * 0.9,
          eyeY + Math.sin(rad) * R * 0.9,
          eyeZ + 40,
        ],
      };
    }

    if (observerPreset === "edge") {
      const dist = Math.max(R * 0.5, R * 1.15 + distanceOffset * 2);
      return {
        eye: [cx + Math.cos(rad) * dist, cy + Math.sin(rad) * dist, cz + R * 0.15],
        target: [cx, cy, cz],
      };
    }

    // "outside" default
    const dist = Math.max(R * 0.4, R * 1.75 + distanceOffset * 2.5);
    return {
      eye: [cx + Math.cos(rad + 0.6) * dist, cy + Math.sin(rad + 0.6) * dist, cz + R * 0.55],
      target: [cx, cy, cz],
    };
  }, [clusterInfo, pipeline?.summary_transformed, pipeline?.sun_xyz, frame, observerPreset, orbitAngle, distanceOffset]);

  // Smooth orbit spin around / inside the starfield
  useEffect(() => {
    if (!isSpinning) return;
    const id = setInterval(() => {
      setOrbitAngle((a) => (a + 2 > 180 ? -180 : a + 2));
    }, 85);
    return () => clearInterval(id);
  }, [isSpinning]);

  // Smooth Earth-orbit parallax baseline oscillation (when Parallax Orbit tool is active)
  useEffect(() => {
    if (!parallaxActive) return;
    const id = setInterval(() => {
      setParallaxPhase((p) => p + 0.08);
    }, 65);
    return () => clearInterval(id);
  }, [parallaxActive]);

  // Apply gentle lateral Earth-orbit shift perpendicular to look vector when parallaxActive
  const effectiveObserver = useMemo(() => {
    if (!parallaxActive || !observerCoords.eye || !observerCoords.target) {
      return observerCoords;
    }
    const [ex, ey, ez] = observerCoords.eye;
    const [tx, ty, tz] = observerCoords.target;
    const fx = tx - ex;
    const fy = ty - ey;
    const flen = Math.hypot(fx, fy) || 1;
    // Perpendicular right vector in horizontal plane
    const rx = -fy / flen;
    const ry = fx / flen;
    const shift = Math.sin(parallaxPhase) * parallaxAmp;
    return {
      eye: [ex + rx * shift, ey + ry * shift, ez],
      target: [tx, ty, tz],
    };
  }, [observerCoords, parallaxActive, parallaxPhase, parallaxAmp]);

  // Run the explicit Python + NumPy 3D -> 2D projection from the observer's spot
  // Uses AbortController so fast slider drags / smooth orbits never suffer stale flickering!
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode,
          frame,
          selected_star_id: selectedStarId,
          scale: [1, 1, 1],
          rotate_deg: [0, 0, 0],
          translate: [0, 0, 0],
          order: ["S", "R", "T"],
          pivot_mode: "centroid",
          camera_eye: effectiveObserver.eye,
          camera_target: effectiveObserver.target,
          focal_length: focalLength,
          near: 5,
          far: 25000,
          ortho_half_size: 420,
          viewport_width: 800,
          viewport_height: 540,
        }),
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((data) => {
          setPipeline(data);
          setApiStatus("ok");
          if (!selectedStarId && data.selected_star?.source_id) {
            setSelectedStarId(data.selected_star.source_id);
          }
        })
        .catch((err) => {
          if (err?.name !== "AbortError") setApiStatus("err");
        });
    }, mode === "full" ? 120 : 40);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mode, frame, effectiveObserver.eye, effectiveObserver.target, focalLength, selectedStarId]);

  // Depth coloring [0 = near observer, 1 = far from observer]
  const depthNorm = useMemo(() => {
    const camPts = pipeline?.camera_xyz;
    if (!camPts || camPts.length === 0) return [];
    const depths = camPts.map((p) => -p[2]).filter((d) => d > 0 && Number.isFinite(d));
    const minD = depths.length ? Math.min(...depths) : 0;
    const maxD = depths.length ? Math.max(...depths) : 1;
    const span = Math.max(maxD - minD, 1e-6);
    return camPts.map((p) => Math.max(0, Math.min(1, (-p[2] - minD) / span)));
  }, [pipeline?.camera_xyz]);

  // Project the red Sun using its REAL position in the active frame and backend view matrix V
  const sunPoint2D = useMemo(() => {
    const V = pipeline?.camera?.view_matrix;
    const sun = pipeline?.sun_xyz || [0, 0, 0];
    if (!V) return null;
    const [sx, sy, sz] = sun;
    const xCam = V[0][0] * sx + V[0][1] * sy + V[0][2] * sz + V[0][3];
    const yCam = V[1][0] * sx + V[1][1] * sy + V[1][2] * sz + V[1][3];
    const zCam = V[2][0] * sx + V[2][1] * sy + V[2][2] * sz + V[2][3];
    const depth = -zCam;
    if (depth <= 1) return { visible: false, x: 0, y: 0 };
    if (projectionType === "perspective") {
      return { visible: true, x: (focalLength * xCam) / depth, y: (focalLength * yCam) / depth };
    }
    return { visible: true, x: xCam, y: yCam };
  }, [pipeline?.camera?.view_matrix, pipeline?.sun_xyz, projectionType, focalLength]);

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    setUploadMsg("Uploading…");

    try {
      const csvText = await file.text();
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, csv_text: csvText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");

      setDatasetName(data.dataset_name);
      setTotalStars(data.valid_stars);
      setSelectedStarId(null);
      setUploadMsg("");
    } catch (err) {
      setUploadMsg("");
      setErrorMsg(err.message);
    } finally {
      event.target.value = "";
    }
  };

  const handleReset = () => {
    setIsSpinning(false);
    setParallaxActive(false);
    setParallaxPhase(0);
    setObserverPreset("inside");
    setOrbitAngle(0);
    setDistanceOffset(0);
    setFocalLength(1.6);
    setErrorMsg("");
  };

  // Compute optional 3D/2D overlay only when Math Lab is open on Distance or Triangle tab
  const activeOverlay = useMemo(() => {
    if (!showMathLab || !pipeline?.ids) return null;
    const ids = pipeline.ids;
    if (mathLabTab === "distance") {
      const idxA = ids.indexOf(pairIds[0]);
      const idxB = ids.indexOf(pairIds[1]);
      if (idxA >= 0 && idxB >= 0) return { type: "pair", idxA, idxB };
    }
    if (mathLabTab === "triangle") {
      const idxA = ids.indexOf(triIds[0]);
      const idxB = ids.indexOf(triIds[1]);
      const idxC = ids.indexOf(triIds[2]);
      if (idxA >= 0 && idxB >= 0 && idxC >= 0) return { type: "triangle", idxA, idxB, idxC };
    }
    return null;
  }, [showMathLab, mathLabTab, pairIds, triIds, pipeline?.ids]);

  const isPersp = projectionType === "perspective";
  const proj2D = isPersp ? pipeline?.projection?.perspective : pipeline?.projection?.orthographic;
  const star = pipeline?.selected_star;
  const conv = star?.conversion;
  const trace = star?.trace;
  const trackedDepth = trace ? -trace.camera_coordinates[2] : null;
  const currentPresetLabel =
    OBSERVER_PRESETS.find((p) => p.id === observerPreset)?.label || "Between Stars";

  if (!entered) {
    return <LandingPage onEnter={() => setEntered(true)} />;
  }

  return (
    <div className="app">
      {/* ---------- Clean Space Observatory Header ---------- */}
      <header className="header">
        <div className="title-block">
          <div style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}>
            <button
              type="button"
              className="expand-btn"
              onClick={() => setEntered(false)}
              title="Back to intro screen"
            >
              ← Intro
            </button>
            <h1>3D → 2D Starfield Observatory</h1>
          </div>
          <p>
            The <strong style={{ color: "#3fb950" }}>green observer</strong> shows where you are
            standing between the stars — the right view is the sky you see.
          </p>
        </div>

        <div className="header-actions">
          <div className="dataset-pill">
            <span className={`dot ${apiStatus === "ok" ? "ok" : apiStatus === "err" ? "err" : ""}`} />
            {datasetName}
            {totalStars !== null ? ` · ${totalStars.toLocaleString()} stars` : ""}
          </div>

          <div className="seg-group" role="group" aria-label="View layout">
            {[
              { id: "both", label: "Both" },
              { id: "3d", label: "3D Full" },
              { id: "2d", label: "2D Full" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`seg-btn green ${viewLayout === opt.id ? "active" : ""}`}
                onClick={() => setViewLayout(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="seg-group" role="group" aria-label="Coordinate frame">
            {[
              { id: "icrs", label: "Sun = (0,0,0)" },
              { id: "galactocentric", label: "Milky Way" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`seg-btn ${frame === opt.id ? "active" : ""}`}
                onClick={() => setFrame(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="seg-group" role="group" aria-label="Star coloring">
            {[
              { id: "real", label: "Real Color" },
              { id: "depth", label: "Depth Color" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`seg-btn ${colorMode === opt.id ? "active" : ""}`}
                onClick={() => setColorMode(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="seg-group" role="group" aria-label="Star sample size">
            {[
              { id: "demo", label: "Class Demo (10)" },
              { id: "hero", label: "20" },
              { id: "working", label: "800" },
              { id: "full", label: "All" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`seg-btn ${mode === opt.id ? "active" : ""}`}
                onClick={() => {
                  setSelectedStarId(null);
                  setMode(opt.id);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: "none" }}
            onChange={handleUpload}
          />
          <button
            type="button"
            className="upload-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            {uploadMsg || "Upload CSV"}
          </button>
        </div>
      </header>

      {errorMsg && <div className="error-banner">{errorMsg}</div>}

      {/* ---------- Side-by-Side or Full-Screen 3D / 2D ---------- */}
      <main className={`stage ${viewLayout !== "both" ? "single" : ""}`}>
        {viewLayout !== "2d" && (
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">3D Starfield &amp; Observer Position</span>
              <div className="panel-head-right">
                <span className="panel-sub">Drag to fly around</span>
                <button
                  type="button"
                  className={`expand-btn ${viewLayout === "3d" ? "active" : ""}`}
                  onClick={() => setViewLayout(viewLayout === "3d" ? "both" : "3d")}
                >
                  {viewLayout === "3d" ? "⤡ Exit Full" : "⤢ Full Screen"}
                </button>
              </div>
            </div>
            <StarCanvas3D
              key={`${frame}-${viewLayout}-${mode}`}
              transformedPoints={pipeline?.transformed_xyz || []}
              depthNorm={depthNorm}
              bpRp={pipeline?.bp_rp || []}
              names={pipeline?.names || []}
              colorMode={colorMode}
              selectedIndex={star?.index || 0}
              hoveredIndex={hoveredIndex}
              centroid={pipeline?.summary_transformed?.centroid || [0, 0, 0]}
              sunPos={pipeline?.sun_xyz || [0, 0, 0]}
              galacticCenterPos={pipeline?.galactic_center_xyz || null}
              cameraInfo={pipeline?.camera}
              focalLength={focalLength}
              overlay={activeOverlay}
              height={viewLayout === "3d" ? 640 : 460}
            />
            <div className="hint-row">
              <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                {colorMode === "real" ? "Hot" : "Near"}
                <span
                  style={{
                    width: 82,
                    height: 8,
                    borderRadius: 999,
                    background:
                      colorMode === "real"
                        ? "linear-gradient(90deg, #9bbfff, #fff8ee, #ff994a)"
                        : "linear-gradient(90deg, #ff8a24, #ffd094, #f5f8ff)",
                  }}
                />
                {colorMode === "real" ? "Cool" : "Far"}
              </span>
              <span>
                <span className="legend-dot" style={{ background: "#ff3b30" }} />
                {frame === "galactocentric" ? "Sun (-8122, 0, 21 pc)" : "Sun (0, 0, 0)"}
              </span>
              {frame === "galactocentric" && (
                <span>
                  <span className="legend-dot" style={{ background: "#c084fc" }} />
                  Galactic Center (0, 0, 0)
                </span>
              )}
              <span>
                <span className="legend-dot" style={{ background: "#3fb950" }} />
                Observer ({currentPresetLabel})
              </span>
              <span>
                <span className="legend-dot" style={{ background: "#ffc857" }} />
                Tracked Star Sight-Line
              </span>
            </div>
          </section>
        )}

        {viewLayout === "both" && (
          <div className="stage-arrow" aria-hidden="true">
            →
          </div>
        )}

        {viewLayout !== "3d" && (
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">
                2D Sky View ({isPersp ? "Perspective" : "Orthographic"})
              </span>
              <div className="panel-head-right">
                <span className="panel-sub">Click any star to track</span>
                <button
                  type="button"
                  className={`expand-btn ${viewLayout === "2d" ? "active" : ""}`}
                  onClick={() => setViewLayout(viewLayout === "2d" ? "both" : "2d")}
                >
                  {viewLayout === "2d" ? "⤡ Exit Full" : "⤢ Full Screen"}
                </button>
              </div>
            </div>
            <ProjectionPlot2D
              xyPoints={proj2D?.raw_xy || []}
              clipStatus={proj2D?.clip_status || []}
              ids={pipeline?.ids || []}
              names={pipeline?.names || []}
              depthNorm={depthNorm}
              bpRp={pipeline?.bp_rp || []}
              magnitudes={pipeline?.magnitudes || []}
              colorMode={colorMode}
              selectedIndex={star?.index || 0}
              hoveredIndex={hoveredIndex}
              sunPoint={sunPoint2D}
              onSelectIndex={(idx) => {
                const id = pipeline?.ids?.[idx];
                if (id) setSelectedStarId(id);
              }}
              onHoverIndex={setHoveredIndex}
              isPerspective={isPersp}
              observerLabel={currentPresetLabel}
              overlay={activeOverlay}
              height={viewLayout === "2d" ? 640 : 460}
            />
            <div className="hint-row">
              <span>
                {isPersp
                  ? "Stars closer to the green observer shine larger & spread across your sky."
                  : "Orthographic flattens depth so near and far stars stay the same size."}
              </span>
            </div>
          </section>
        )}
      </main>

      {/* ---------- Intuitive Observer Controls ---------- */}
      <section className="controls-bar">
        <div className="seg-group" role="group" aria-label="Observer location">
          {OBSERVER_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`seg-btn green ${observerPreset === preset.id ? "active" : ""}`}
              onClick={() => {
                setDistanceOffset(0);
                setObserverPreset(preset.id);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="sliders-wrap">
          <label className="slider-item">
            <div className="slider-label">
              <strong>Look Around</strong>
              <span>{orbitAngle}°</span>
            </div>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={orbitAngle}
              onChange={(e) => {
                setIsSpinning(false);
                setOrbitAngle(Number(e.target.value));
              }}
            />
          </label>

          <label className="slider-item">
            <div className="slider-label">
              <strong>Move In / Out</strong>
              <span>{distanceOffset > 0 ? `+${distanceOffset}` : distanceOffset}</span>
            </div>
            <input
              type="range"
              min="-200"
              max="200"
              step="5"
              value={distanceOffset}
              onChange={(e) => setDistanceOffset(Number(e.target.value))}
            />
          </label>

          <label className={`slider-item ${!isPersp ? "disabled" : ""}`}>
            <div className="slider-label">
              <strong>Zoom (Lens f)</strong>
              <span>{focalLength.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0.4"
              max="4.5"
              step="0.05"
              value={focalLength}
              onChange={(e) => setFocalLength(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="ctrl-buttons">
          <div className="seg-group" role="group" aria-label="Projection mode">
            <button
              type="button"
              className={`seg-btn green ${isPersp ? "active" : ""}`}
              onClick={() => setProjectionType("perspective")}
            >
              Persp
            </button>
            <button
              type="button"
              className={`seg-btn ${!isPersp ? "active" : ""}`}
              onClick={() => setProjectionType("orthographic")}
            >
              Ortho
            </button>
          </div>
          <button
            type="button"
            className={`ghost-btn ${isSpinning ? "math-active" : ""}`}
            onClick={() => setIsSpinning((s) => !s)}
          >
            {isSpinning ? "⏸ Pause" : "▶ Look Around"}
          </button>
          <button type="button" className="ghost-btn" onClick={handleReset}>
            Reset
          </button>
          <button
            type="button"
            className={`ghost-btn ${showMath ? "math-active" : ""}`}
            onClick={() => setShowMath((s) => !s)}
          >
            {showMath ? "Hide Math" : "Show Math"}
          </button>
          <button
            type="button"
            className={`ghost-btn ${showMathLab ? "math-active" : ""}`}
            onClick={() => setShowMathLab((s) => !s)}
          >
            {showMathLab ? "Close Lab" : "✦ Math Lab"}
          </button>
        </div>
      </section>

      {/* ---------- Collapsible Interactive Math Lab (All 5 Applications) ---------- */}
      {showMathLab && (
        <MathLabPanel
          mode={mode}
          pipeline={pipeline}
          depthNorm={depthNorm}
          sunPoint2D={sunPoint2D}
          selectedIndex={star?.index || 0}
          hoveredIndex={hoveredIndex}
          onSelectIndex={(idx) => {
            const id = pipeline?.ids?.[idx];
            if (id) setSelectedStarId(id);
          }}
          onHoverIndex={setHoveredIndex}
          observerLabel={currentPresetLabel}
          activeTab={mathLabTab}
          onTabChange={setMathLabTab}
          pairIds={pairIds}
          setPairIds={setPairIds}
          triIds={triIds}
          setTriIds={setTriIds}
          parallaxActive={parallaxActive}
          setParallaxActive={setParallaxActive}
          parallaxAmp={parallaxAmp}
          setParallaxAmp={setParallaxAmp}
          parallaxPhase={parallaxPhase}
        />
      )}

      {/* ---------- Presentation-Ready 4-Step Math Walkthrough ---------- */}
      {showMath && star && conv && trace && (
        <section className="math-drawer">
          <div className="math-head">
            <div>
              <h2>
                Class Presentation Math — Tracking:{" "}
                <span style={{ color: "#fff" }}>{star.source_id}</span>
              </h2>
              {mode === "demo" && pipeline?.notes?.[star.index] && (
                <div style={{ fontSize: "0.78rem", color: "var(--muted)", marginTop: "0.2rem" }}>
                  {pipeline.notes[star.index]} · True distance from Sun:{" "}
                  <strong style={{ color: "#cfe0fc" }}>{fmt(conv.distance_pc, 2)} pc</strong>{" "}
                  <span style={{ fontSize: "0.72rem" }}>
                    (3D positions use gentle log-scale distance so close &amp; far stars both show clearly)
                  </span>
                </div>
              )}
            </div>
            {mode !== "demo" && (
              <label style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                Tracked star:{" "}
                <select
                  className="star-select"
                  value={star.source_id}
                  onChange={(e) => setSelectedStarId(e.target.value)}
                >
                  {(pipeline?.ids || []).slice(0, 40).map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {mode === "demo" && pipeline?.names?.length > 0 && (
            <div className="star-pills">
              {pipeline.names.map((nm) => (
                <button
                  key={nm}
                  type="button"
                  className={`star-pill ${star.source_id === nm ? "active" : ""}`}
                  onClick={() => setSelectedStarId(nm)}
                >
                  {nm}
                </button>
              ))}
            </div>
          )}

          <div className="math-steps">
            <div className="step-card">
              <div className="step-num">Step 1 · Raw Star Data</div>
              <h3>Measure Angle &amp; Parallax</h3>
              <div className="step-formula">
                RA &nbsp;&nbsp;= {fmt(conv.ra_deg, 2)}° ({fmt(conv.ra_rad, 3)} rad)
                <br />
                Dec &nbsp;= {fmt(conv.dec_deg, 2)}° ({fmt(conv.dec_rad, 3)} rad)
                <br />
                Parallax = {fmt(conv.parallax_mas, 2)} mas
                <br />
                <strong>d = 1000 / {fmt(conv.parallax_mas, 2)} = {fmt(conv.distance_pc, 2)} pc</strong>
              </div>
              <div className="say-box">
                “Smaller parallax means the star is farther away from our Sun.”
              </div>
            </div>

            <div className="step-card">
              <div className="step-num">Step 2 · 3D Coordinates</div>
              <h3>Spherical → Cartesian (x, y, z)</h3>
              <div className="step-formula">
                x = d·cos(Dec)·cos(RA)
                <br />
                y = d·cos(Dec)·sin(RA)
                <br />
                z = d·sin(Dec)
              </div>
              <div className="step-values">
                <strong>
                  (
                  {mode === "demo" && pipeline?.true_xyz?.[star.index]
                    ? `${fmt(pipeline.true_xyz[star.index][0], 1)}, ${fmt(pipeline.true_xyz[star.index][1], 1)}, ${fmt(pipeline.true_xyz[star.index][2], 1)}`
                    : `${fmt(trace.original[0], 1)}, ${fmt(trace.original[1], 1)}, ${fmt(trace.original[2], 1)}`}
                  ) pc
                </strong>
              </div>
              <div className="say-box">
                “Trigonometry turns the star&apos;s direction and distance into a 3D point in space.”
              </div>
            </div>

            <div className="step-card">
              <div className="step-num">Step 3 · Observer View</div>
              <h3>Shift to Our Camera (V × P)</h3>
              <div className="step-formula">
                P_cam = V × P_world
              </div>
              <div className="step-values">
                Left / Right: {fmt(trace.camera_coordinates[0], 1)}
                <br />
                Up / Down: {fmt(trace.camera_coordinates[1], 1)}
                <br />
                <strong>Depth ahead: {fmt(trackedDepth, 1)}</strong>
              </div>
              <div className="say-box">
                “Matrix V moves the whole sky so the green observer is looking straight ahead.”
              </div>
            </div>

            <div className="step-card">
              <div className="step-num">Step 4 · 3D → 2D Screen</div>
              <h3>{isPersp ? "Perspective Projection" : "Orthographic Projection"}</h3>
              <div className="step-formula">
                {isPersp ? (
                  <>
                    x&apos; = f · x / depth &nbsp;(f = {focalLength.toFixed(2)})
                    <br />
                    y&apos; = f · y / depth
                  </>
                ) : (
                  <>
                    x&apos; = x &nbsp;(ignore depth)
                    <br />
                    y&apos; = y
                  </>
                )}
              </div>
              <div className="step-values">
                <strong>
                  2D: ({fmt(isPersp ? trace.persp_projected_2d?.[0] : trace.ortho_projected_2d?.[0], 3)},{" "}
                  {fmt(isPersp ? trace.persp_projected_2d?.[1] : trace.ortho_projected_2d?.[1], 3)})
                </strong>
              </div>
              <div className="say-box">
                {isPersp
                  ? "“Dividing by depth makes distant stars shrink toward the center — just like our eyes!”"
                  : "“Dropping depth flattens every star straight onto the plane with no perspective.”"}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
