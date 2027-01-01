import MatrixDisplay from "../components/MatrixDisplay.jsx";

function fmtVec(vec, digits = 3) {
  if (!vec) return "—";
  return `(${vec
    .map((v) => (v === null || v === undefined || !Number.isFinite(v) ? "NaN" : v.toFixed(digits)))
    .join(", ")})`;
}

export default function MathTraceTab({ pipeline }) {
  const star = pipeline?.selected_star;
  const trace = star?.trace;
  const matrices = pipeline?.transforms?.matrices;
  const cam = pipeline?.camera;
  const proj = pipeline?.projection;

  if (!star || !trace) {
    return (
      <div className="card">
        <h2>Math Trace</h2>
        <p>Waiting for pipeline results from the Python + NumPy engine…</p>
      </div>
    );
  }

  return (
    <>
      <div className="card">
        <h2>Persistent Mathematical Trace — Star {star.source_id}</h2>
        <p>
          Every value below is produced live by the Python + NumPy backend engine following{" "}
          <code>{pipeline.transforms.formula}</code> with pivot mode{" "}
          <strong>{pipeline.transforms.pivot_mode}</strong>.
        </p>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Stage</th>
                <th>Coordinates</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Original</strong></td>
                <td className="mono">{fmtVec(trace.original, 3)}</td>
                <td>Homogeneous [x, y, z, 1]ᵀ in Gaia ICRS (pc)</td>
              </tr>
              <tr>
                <td><strong>After scaling</strong></td>
                <td className="mono">{fmtVec(trace.after_scaling, 3)}</td>
                <td>{pipeline.transforms.scaling_formula}</td>
              </tr>
              <tr>
                <td><strong>After rotation</strong></td>
                <td className="mono">{fmtVec(trace.after_rotation, 3)}</td>
                <td>{pipeline.transforms.rotation_formula}</td>
              </tr>
              <tr>
                <td><strong>After translation</strong></td>
                <td className="mono">{fmtVec(trace.after_translation, 3)}</td>
                <td>4×4 affine matrix T(tx, ty, tz)</td>
              </tr>
              <tr>
                <td><strong>Camera coordinates</strong></td>
                <td className="mono">{fmtVec(trace.camera_coordinates, 3)}</td>
                <td>V · P_world (depth = -z_cam = {(-trace.camera_coordinates[2]).toFixed(2)} pc)</td>
              </tr>
              <tr>
                <td><strong>Projected 2D (Orthographic)</strong></td>
                <td className="mono">{fmtVec(trace.ortho_projected_2d, 3)}</td>
                <td>
                  Linear, discards depth{" "}
                  <span
                    className={`badge ${trace.ortho_clip_status === "visible" ? "ok" : "err"}`}
                  >
                    {trace.ortho_clip_status}
                  </span>
                </td>
              </tr>
              <tr>
                <td><strong>Screen coordinates (Ortho)</strong></td>
                <td className="mono">{fmtVec(trace.ortho_screen_px, 1)} px</td>
                <td>NDC {fmtVec(trace.ortho_ndc, 3)} → Viewport pixels</td>
              </tr>
              <tr>
                <td><strong>Projected 2D (Perspective)</strong></td>
                <td className="mono">{fmtVec(trace.persp_projected_2d, 4)}</td>
                <td>
                  x&apos;=f·x/(-z), y&apos;=f·y/(-z){" "}
                  <span
                    className={`badge ${trace.persp_clip_status === "visible" ? "ok" : "err"}`}
                  >
                    {trace.persp_clip_status}
                  </span>
                </td>
              </tr>
              <tr>
                <td><strong>Screen coordinates (Perspective)</strong></td>
                <td className="mono">{fmtVec(trace.persp_screen_px, 1)} px</td>
                <td>NDC {fmtVec(trace.persp_ndc, 3)} → Viewport pixels</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {matrices && cam && proj && (
        <div className="card">
          <h3>Complete Matrix Stack Used at Every Stage</h3>
          <div className="matrix-grid-container">
            <MatrixDisplay title="Composite Model M" matrix={matrices.composite} digits={2} />
            <MatrixDisplay title="View Matrix V" matrix={cam.view_matrix} digits={2} />
            <MatrixDisplay title="Ortho 2×3" matrix={proj.matrices.ortho_2x3} digits={1} />
            <MatrixDisplay title="Perspective 4×4" matrix={proj.matrices.perspective_4x4} digits={3} />
          </div>
        </div>
      )}
    </>
  );
}
