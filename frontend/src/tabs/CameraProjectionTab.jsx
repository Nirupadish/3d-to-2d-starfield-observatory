import MatrixDisplay from "../components/MatrixDisplay.jsx";
import ProjectionPlot2D from "../components/ProjectionPlot2D.jsx";
import StarCanvas3D from "../components/StarCanvas3D.jsx";

export default function CameraProjectionTab({ params, setParams, pipeline }) {
  const proj = pipeline?.projection;
  const cam = pipeline?.camera;
  const ids = pipeline?.ids || [];
  const selIdx = pipeline?.selected_star?.index || 0;

  return (
    <>
      <div className="two-col">
        <div className="card">
          <h2>3D Scene with Camera Basis &amp; Viewing Ray</h2>
          <p>
            The green octahedron marks the camera eye and viewing ray computed in{" "}
            <code>camera.py</code> (right-handed basis looking down <code>-Z_cam</code>). Red ={" "}
            <code>u</code> (right), Green = <code>v</code> (up), Blue = <code>n</code> (back).
          </p>
          <StarCanvas3D
            originalPoints={pipeline?.original_xyz || []}
            transformedPoints={pipeline?.transformed_xyz || []}
            selectedIndex={selIdx}
            showOriginal={false}
            showTransformed={true}
            showVector={false}
            centroid={pipeline?.summary_transformed?.centroid || [0, 0, 0]}
            cameraInfo={cam}
            showCameraFrustum={true}
            height={360}
          />
        </div>

        <div className="card">
          <h2>Projection &amp; Viewing Volume Controls</h2>
          <div className="slider-row">
            <span>Focal f</span>
            <input
              type="range"
              min="0.4"
              max="5.0"
              step="0.05"
              value={params.focal_length}
              onChange={(e) =>
                setParams((p) => ({ ...p, focal_length: Number(e.target.value) }))
              }
            />
            <span className="slider-val">{params.focal_length.toFixed(2)}</span>
          </div>

          <div className="slider-row">
            <span>Ortho size</span>
            <input
              type="range"
              min="50"
              max="1500"
              step="25"
              value={params.ortho_half_size}
              onChange={(e) =>
                setParams((p) => ({ ...p, ortho_half_size: Number(e.target.value) }))
              }
            />
            <span className="slider-val">{params.ortho_half_size} pc</span>
          </div>

          <div className="slider-row">
            <span>Near plane</span>
            <input
              type="range"
              min="1"
              max="1000"
              step="10"
              value={params.near}
              onChange={(e) => setParams((p) => ({ ...p, near: Number(e.target.value) }))}
            />
            <span className="slider-val">{params.near} pc</span>
          </div>

          <div className="slider-row">
            <span>Far plane</span>
            <input
              type="range"
              min="500"
              max="8000"
              step="100"
              value={params.far}
              onChange={(e) => setParams((p) => ({ ...p, far: Number(e.target.value) }))}
            />
            <span className="slider-val">{params.far} pc</span>
          </div>

          <div className="meta-grid" style={{ marginTop: "0.85rem" }}>
            <div className="meta-box">
              <div className="meta-label">Vertical / Horiz FOV</div>
              <div className="meta-value">
                {proj ? `${proj.parameters.fov_y_deg.toFixed(1)}° / ${proj.parameters.fov_x_deg.toFixed(1)}°` : "—"}
              </div>
            </div>
            <div className="meta-box">
              <div className="meta-label">Viewport Pixels</div>
              <div className="meta-value">
                {params.viewport_width} × {params.viewport_height} px
              </div>
            </div>
            <div className="meta-box">
              <div className="meta-label">Ortho Visible</div>
              <div className="meta-value">
                {proj ? `${proj.orthographic.visible_count} / ${pipeline?.count}` : "—"}
              </div>
            </div>
            <div className="meta-box">
              <div className="meta-label">Perspective Visible</div>
              <div className="meta-value">
                {proj ? `${proj.perspective.visible_count} / ${pipeline?.count}` : "—"}
              </div>
            </div>
          </div>

          <div className="formula-box" style={{ marginTop: "0.75rem", marginBottom: 0 }}>
            Orthographic (linear): &nbsp;x&apos; = x_cam, &nbsp;y&apos; = y_cam
            <br />
            Perspective (nonlinear): x&apos; = f · x_cam / (-z_cam), &nbsp;y&apos; = f · y_cam / (-z_cam)
          </div>
        </div>
      </div>

      <div className="equal-two-col">
        <div className="card">
          <ProjectionPlot2D
            title="Orthographic Projection (Depth Discarded)"
            xyPoints={proj?.orthographic?.raw_xy || []}
            clipStatus={proj?.orthographic?.clip_status || []}
            ids={ids}
            selectedIndex={selIdx}
            xLabel="x_cam (pc)"
            yLabel="y_cam (pc)"
            accentColor="#58a6ff"
          />
        </div>
        <div className="card">
          <ProjectionPlot2D
            title={`Perspective Projection (f = ${params.focal_length.toFixed(2)})`}
            xyPoints={proj?.perspective?.raw_xy || []}
            clipStatus={proj?.perspective?.clip_status || []}
            ids={ids}
            selectedIndex={selIdx}
            xLabel="x' = f·x/(-z)"
            yLabel="y' = f·y/(-z)"
            accentColor="#3fb950"
          />
        </div>
      </div>

      {cam && proj && (
        <div className="card">
          <h3>Camera &amp; Projection Matrices</h3>
          <div className="matrix-grid-container">
            <MatrixDisplay title="View Matrix V (World → Cam)" matrix={cam.view_matrix} digits={2} />
            <MatrixDisplay title="Orthographic Matrix" matrix={proj.matrices.ortho_2x3} digits={1} />
            <MatrixDisplay
              title="Orthographic (Homogeneous)"
              matrix={proj.matrices.ortho_4x4}
              digits={1}
            />
            <MatrixDisplay
              title="Perspective Matrix (Clip Space)"
              matrix={proj.matrices.perspective_4x4}
              digits={3}
            />
          </div>
        </div>
      )}
    </>
  );
}
