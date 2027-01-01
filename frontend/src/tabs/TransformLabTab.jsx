import MatrixDisplay from "../components/MatrixDisplay.jsx";
import StarCanvas3D from "../components/StarCanvas3D.jsx";

const ORDER_PRESETS = [
  { label: "S → R → T  (T·R·S·P)", value: ["S", "R", "T"] },
  { label: "R → S → T  (T·S·R·P)", value: ["R", "S", "T"] },
  { label: "T → R → S  (S·R·T·P)", value: ["T", "R", "S"] },
];

export default function TransformLabTab({
  params,
  setParams,
  resetTransforms,
  pipeline,
  linearity,
  onRunLinearity,
}) {
  const matrices = pipeline?.transforms?.matrices;
  const orderKey = params.order.join(",");

  const updateTuple = (field, idx, val) => {
    const next = [...params[field]];
    next[idx] = Number(val);
    setParams((prev) => ({ ...prev, [field]: next }));
  };

  return (
    <>
      <div className="two-col">
        <div className="card">
          <h2>Before vs After 3D Transformation</h2>
          <p>
            Original star cloud (ghost) compared with the transformed star cloud computed by{" "}
            <code>transforms.py</code>. Toggle between rotating around the ICRS origin or around the
            star cluster centroid (<code>T(c)·R·T(-c)</code>).
          </p>
          <StarCanvas3D
            originalPoints={pipeline?.original_xyz || []}
            transformedPoints={pipeline?.transformed_xyz || []}
            selectedIndex={pipeline?.selected_star?.index || 0}
            showOriginal={true}
            showTransformed={true}
            showVector={true}
            centroid={pipeline?.summary_transformed?.centroid || [0, 0, 0]}
            height={420}
          />
          <div className="legend-row">
            <span>
              <span className="legend-dot" style={{ background: "#6b82a8" }} />
              Original (Ghost)
            </span>
            <span>
              <span className="legend-dot" style={{ background: "#58a6ff" }} />
              Transformed (Active)
            </span>
            <span>
              <span className="legend-dot" style={{ background: "#ffc857" }} />
              Selected Star
            </span>
            <span>
              <span className="legend-dot" style={{ background: "#d29922" }} />
              Centroid
            </span>
          </div>
        </div>

        <div className="card">
          <h2>Transformation Controls</h2>
          <div className="formula-box">
            {pipeline?.transforms?.formula || "P' = T @ R @ S @ P"}
            <br />
            <span style={{ color: "var(--text-muted)" }}>
              Pivot ({params.pivot_mode}): {pipeline?.transforms?.rotation_formula}
            </span>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className={`chip-btn ${params.pivot_mode === "centroid" ? "active" : ""}`}
              onClick={() => setParams((p) => ({ ...p, pivot_mode: "centroid" }))}
            >
              Centroid-centered: T(c)·R·T(-c)
            </button>
            <button
              type="button"
              className={`chip-btn ${params.pivot_mode === "origin" ? "active" : ""}`}
              onClick={() => setParams((p) => ({ ...p, pivot_mode: "origin" }))}
            >
              Origin-centered: R·P
            </button>
            <button type="button" className="chip-btn reset" onClick={resetTransforms}>
              Reset
            </button>
          </div>

          <h3>Multiplication Order (rightmost applied first)</h3>
          <div className="btn-row">
            {ORDER_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className={`chip-btn ${orderKey === preset.value.join(",") ? "active" : ""}`}
                onClick={() => setParams((p) => ({ ...p, order: preset.value }))}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <h3>Rotation (degrees)</h3>
          {["Rx", "Ry", "Rz"].map((axis, idx) => (
            <div className="slider-row" key={axis}>
              <span>{axis}</span>
              <input
                type="range"
                min="-180"
                max="180"
                step="1"
                value={params.rotate_deg[idx]}
                onChange={(e) => updateTuple("rotate_deg", idx, e.target.value)}
              />
              <span className="slider-val">{params.rotate_deg[idx]}°</span>
            </div>
          ))}

          <h3>Scaling</h3>
          {["Sx", "Sy", "Sz"].map((axis, idx) => (
            <div className="slider-row" key={axis}>
              <span>{axis}</span>
              <input
                type="range"
                min="0.2"
                max="2.5"
                step="0.05"
                value={params.scale[idx]}
                onChange={(e) => updateTuple("scale", idx, e.target.value)}
              />
              <span className="slider-val">{params.scale[idx].toFixed(2)}</span>
            </div>
          ))}

          <h3>Translation (pc)</h3>
          {["Tx", "Ty", "Tz"].map((axis, idx) => (
            <div className="slider-row" key={axis}>
              <span>{axis}</span>
              <input
                type="range"
                min="-500"
                max="500"
                step="10"
                value={params.translate[idx]}
                onChange={(e) => updateTuple("translate", idx, e.target.value)}
              />
              <span className="slider-val">{params.translate[idx]}</span>
            </div>
          ))}
        </div>
      </div>

      {matrices && (
        <div className="card">
          <h3>Active 4×4 Homogeneous Matrices</h3>
          <div className="matrix-grid-container">
            <MatrixDisplay title="Composite Model Matrix" matrix={matrices.composite} digits={2} />
            <MatrixDisplay title="Scaling S" matrix={matrices.S} digits={2} />
            <MatrixDisplay
              title="Rotation (Raw Rz·Ry·Rx)"
              matrix={matrices.R_raw}
              digits={3}
            />
            <MatrixDisplay title="Translation T" matrix={matrices.T} digits={1} />
          </div>
        </div>
      )}

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
          <div>
            <h2>Linearity Checker: R³ Cartesian vs R⁴ Homogeneous</h2>
            <p style={{ marginBottom: "0.5rem" }}>
              Tests <code>T(A + B) = T(A) + T(B)</code> and <code>T(kA) = kT(A)</code> on two real
              Gaia DR3 stars while properly preserving the homogeneous coordinate <code>w</code>{" "}
              (<code>w = 2</code> for <code>A + B</code>, <code>w = k</code> for <code>kA</code>).
            </p>
          </div>
          <button type="button" className="chip-btn active" onClick={onRunLinearity}>
            Re-run Linearity Test
          </button>
        </div>

        {linearity && (
          <>
            <div className="formula-box">
              Star A: {linearity.star_a_id} &nbsp;|&nbsp; Star B: {linearity.star_b_id} &nbsp;|&nbsp;
              Scalar k = {linearity.inputs.k}
              <br />
              <span style={{ color: "var(--text-muted)" }}>{linearity.note}</span>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Operation</th>
                    <th>Classification</th>
                    <th>R³ Additivity</th>
                    <th>R³ Homogeneity</th>
                    <th>R⁴ Additivity (w=2)</th>
                    <th>R⁴ Homogeneity (w=k)</th>
                  </tr>
                </thead>
                <tbody>
                  {linearity.operations.map((op) => (
                    <tr key={op.name}>
                      <td>
                        <strong>{op.name}</strong>
                      </td>
                      <td>{op.classification}</td>
                      <td>
                        <span className={`badge ${op.r3_cartesian.additivity.passes ? "ok" : "err"}`}>
                          {op.r3_cartesian.additivity.passes ? "PASS" : "FAIL"}
                        </span>{" "}
                        <span className="mono">
                          Δ={op.r3_cartesian.additivity.norm_difference.toExponential(1)}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${op.r3_cartesian.homogeneity.passes ? "ok" : "err"}`}>
                          {op.r3_cartesian.homogeneity.passes ? "PASS" : "FAIL"}
                        </span>{" "}
                        <span className="mono">
                          Δ={op.r3_cartesian.homogeneity.norm_difference.toExponential(1)}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${op.r4_homogeneous.additivity.passes ? "ok" : "err"}`}>
                          {op.r4_homogeneous.additivity.passes ? "PASS" : "FAIL"}
                        </span>{" "}
                        <span className="mono">
                          Δ={op.r4_homogeneous.additivity.norm_difference.toExponential(1)}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${op.r4_homogeneous.homogeneity.passes ? "ok" : "err"}`}>
                          {op.r4_homogeneous.homogeneity.passes ? "PASS" : "FAIL"}
                        </span>{" "}
                        <span className="mono">
                          Δ={op.r4_homogeneous.homogeneity.norm_difference.toExponential(1)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
