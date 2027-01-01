/**
 * Renders a mathematical matrix with bracket styling and explicit dimensions.
 */
export default function MatrixDisplay({ title, matrix, subtitle, digits = 3, compact = false }) {
  if (!matrix || !Array.isArray(matrix) || matrix.length === 0) {
    return null;
  }
  const rows = matrix.length;
  const cols = Array.isArray(matrix[0]) ? matrix[0].length : 0;

  return (
    <div className={`matrix-card ${compact ? "compact" : ""}`}>
      <div className="matrix-header">
        <span className="matrix-title">{title}</span>
        <span className="matrix-dim">
          {rows}×{cols}
        </span>
      </div>
      {subtitle && <div className="matrix-subtitle">{subtitle}</div>}
      <div className="matrix-wrap">
        <div
          className="matrix-grid"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {matrix.flatMap((row, rIdx) =>
            row.map((val, cIdx) => {
              const num = Number(val);
              const display = Number.isFinite(num)
                ? Math.abs(num) < 1e-9
                  ? "0"
                  : Math.abs(num) >= 1000
                  ? num.toFixed(1)
                  : num.toFixed(digits)
                : "NaN";
              return (
                <div key={`${rIdx}-${cIdx}`} className="matrix-cell">
                  {display}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
