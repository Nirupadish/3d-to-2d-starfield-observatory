import StarCanvas3D from "../components/StarCanvas3D.jsx";

export default function DataVectorsTab({ dataset, pipeline, selectedStarId, onSelectStar }) {
  const star = dataset?.selected_star;
  const summary = dataset?.summary;

  return (
    <>
      <div className="two-col">
        <div className="card">
          <h2>3D ICRS Star Distribution &amp; Position Vector</h2>
          <p>
            Real Gaia DR3 coordinates (<strong>{dataset?.reference_frame || "ICRS"}</strong>, epoch{" "}
            <strong>{dataset?.reference_epoch || "J2016.0"}</strong>) converted explicitly by{" "}
            <code>coordinates.py</code>. Click any row below to inspect its position vector from the
            origin.
          </p>
          <StarCanvas3D
            originalPoints={pipeline?.original_xyz || []}
            transformedPoints={[]}
            selectedIndex={pipeline?.selected_star?.index || 0}
            showOriginal={true}
            showTransformed={false}
            showVector={true}
            centroid={summary?.centroid || [0, 0, 0]}
            height={380}
          />
          <div className="legend-row">
            <span>
              <span className="legend-dot" style={{ background: "#6b82a8" }} />
              Gaia DR3 Stars ({summary?.count ?? 0})
            </span>
            <span>
              <span className="legend-dot" style={{ background: "#ffc857" }} />
              Selected Star &amp; Position Vector r = [x, y, z]ᵀ
            </span>
            <span>
              <span className="legend-dot" style={{ background: "#d29922" }} />
              Centroid
            </span>
          </div>
        </div>

        <div className="card">
          <h2>Selected Star Conversion</h2>
          {star ? (
            <>
              <div className="formula-box">
                d = 1000 / {star.parallax_mas.toFixed(4)} = {star.distance_pc.toFixed(2)} pc{" "}
                {star.distance_error_pc !== null
                  ? `± ${star.distance_error_pc.toFixed(2)} pc`
                  : ""}
              </div>
              <div className="meta-grid">
                <div className="meta-box">
                  <div className="meta-label">SOURCE_ID</div>
                  <div className="meta-value">{star.source_id}</div>
                </div>
                <div className="meta-box">
                  <div className="meta-label">Quality / RUWE</div>
                  <div className="meta-value">
                    <span
                      className={`badge ${
                        star.quality === "high"
                          ? "ok"
                          : star.quality === "medium"
                          ? "warn"
                          : "err"
                      }`}
                    >
                      {star.quality}
                    </span>{" "}
                    {star.ruwe?.toFixed(3) ?? "—"}
                  </div>
                </div>
                <div className="meta-box">
                  <div className="meta-label">RA (deg → rad)</div>
                  <div className="meta-value">
                    {star.ra_deg.toFixed(4)}° → {star.ra_rad.toFixed(5)}
                  </div>
                </div>
                <div className="meta-box">
                  <div className="meta-label">Dec (deg → rad)</div>
                  <div className="meta-value">
                    {star.dec_deg.toFixed(4)}° → {star.dec_rad.toFixed(5)}
                  </div>
                </div>
                <div className="meta-box">
                  <div className="meta-label">Parallax / Error (S/N)</div>
                  <div className="meta-value">
                    {star.parallax_mas.toFixed(4)} ± {star.parallax_error_mas?.toFixed(4) ?? "—"}{" "}
                    ({star.parallax_over_error?.toFixed(1) ?? "—"})
                  </div>
                </div>
                <div className="meta-box">
                  <div className="meta-label">G Mag / BP-RP</div>
                  <div className="meta-value">
                    {star.phot_g_mean_mag?.toFixed(2) ?? "—"} / {star.bp_rp?.toFixed(2) ?? "—"}
                  </div>
                </div>
              </div>

              <div className="formula-box" style={{ marginTop: "0.75rem", marginBottom: 0 }}>
                x = d·cos(Dec)·cos(RA) = {star.cartesian[0].toFixed(2)} pc
                <br />
                y = d·cos(Dec)·sin(RA) = {star.cartesian[1].toFixed(2)} pc
                <br />
                z = d·sin(Dec)&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;= {star.cartesian[2].toFixed(2)} pc
                <br />
                P = [{star.homogeneous.map((v) => v.toFixed(2)).join(", ")}]ᵀ
              </div>
              <p style={{ marginTop: "0.65rem", marginBottom: 0, fontSize: "0.78rem" }}>
                Note: Inverse-parallax distance (<code>d = 1000 / ϖ</code>) is an estimate; first-order
                uncertainty scales with <code>parallax_error / parallax</code>.
              </p>
            </>
          ) : (
            <p>Loading star data from FastAPI backend…</p>
          )}
        </div>
      </div>

      <div className="card">
        <h3>
          Gaia DR3 Sample Table (click a star to select globally) — Showing{" "}
          {dataset?.sample?.length ?? 0} of {summary?.count ?? 0} active stars (
          {dataset?.total_catalog_stars ?? 0} total valid)
        </h3>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>SOURCE_ID</th>
                <th>RA (°)</th>
                <th>Dec (°)</th>
                <th>Parallax (mas)</th>
                <th>d (pc) ± σ</th>
                <th>S/N</th>
                <th>RUWE</th>
                <th>Quality</th>
                <th>x (pc)</th>
                <th>y (pc)</th>
                <th>z (pc)</th>
              </tr>
            </thead>
            <tbody>
              {(dataset?.sample || []).map((row) => (
                <tr
                  key={row.source_id}
                  className={row.source_id === selectedStarId ? "selected" : ""}
                  onClick={() => onSelectStar(row.source_id)}
                >
                  <td className="mono">{row.source_id}</td>
                  <td className="mono">{row.ra}</td>
                  <td className="mono">{row.dec}</td>
                  <td className="mono">{row.parallax}</td>
                  <td className="mono">
                    {row.distance_pc} ± {row.distance_error_pc ?? "—"}
                  </td>
                  <td className="mono">{row.parallax_over_error ?? "—"}</td>
                  <td className="mono">{row.ruwe ?? "—"}</td>
                  <td>
                    <span
                      className={`badge ${
                        row.quality === "high"
                          ? "ok"
                          : row.quality === "medium"
                          ? "warn"
                          : "err"
                      }`}
                    >
                      {row.quality}
                    </span>
                  </td>
                  <td className="mono">{row.x}</td>
                  <td className="mono">{row.y}</td>
                  <td className="mono">{row.z}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
