"""
Stage 4 & 5: Explicit 4x4 homogeneous transformation matrices.

Conventions:
- Column-vector convention: P = [x, y, z, 1]^T
- Matrix multiplication applies the rightmost matrix FIRST:
    P' = M_composite @ P
- Rotation modes:
    - origin:   R rotates around the world ICRS origin (0, 0, 0)
    - centroid: T(c) @ R @ T(-c) rotates around the star cloud centroid c
"""

from __future__ import annotations

from typing import Dict, List, Literal, Sequence, Tuple
import numpy as np

RotationMode = Literal["origin", "centroid"]


def identity_4x4() -> np.ndarray:
    return np.eye(4, dtype=np.float64)


def scaling_matrix(sx: float, sy: float, sz: float) -> np.ndarray:
    """4x4 homogeneous scaling matrix S(sx, sy, sz)."""
    return np.array(
        [
            [sx, 0.0, 0.0, 0.0],
            [0.0, sy, 0.0, 0.0],
            [0.0, 0.0, sz, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )


def rotation_x_matrix(angle_deg: float) -> np.ndarray:
    """4x4 rotation matrix about the X-axis (right-handed)."""
    theta = np.deg2rad(angle_deg)
    c, s = np.cos(theta), np.sin(theta)
    return np.array(
        [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, c, -s, 0.0],
            [0.0, s, c, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )


def rotation_y_matrix(angle_deg: float) -> np.ndarray:
    """4x4 rotation matrix about the Y-axis (right-handed)."""
    theta = np.deg2rad(angle_deg)
    c, s = np.cos(theta), np.sin(theta)
    return np.array(
        [
            [c, 0.0, s, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [-s, 0.0, c, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )


def rotation_z_matrix(angle_deg: float) -> np.ndarray:
    """4x4 rotation matrix about the Z-axis (right-handed)."""
    theta = np.deg2rad(angle_deg)
    c, s = np.cos(theta), np.sin(theta)
    return np.array(
        [
            [c, -s, 0.0, 0.0],
            [s, c, 0.0, 0.0],
            [0.0, 0.0, 1.0, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )


def translation_matrix(tx: float, ty: float, tz: float) -> np.ndarray:
    """4x4 homogeneous translation matrix T(tx, ty, tz)."""
    return np.array(
        [
            [1.0, 0.0, 0.0, tx],
            [0.0, 1.0, 0.0, ty],
            [0.0, 0.0, 1.0, tz],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )


def apply_matrix(matrix_4x4: np.ndarray, points_h: np.ndarray) -> np.ndarray:
    """
    Apply a 4x4 matrix to (N, 4) row-stored homogeneous points using
    column-vector convention: P' = M @ P.
    """
    return (matrix_4x4 @ points_h.T).T


def _matrix_to_list(m: np.ndarray) -> List[List[float]]:
    return [[float(v) for v in row] for row in m]


def build_model_transform(
    scale: Tuple[float, float, float] = (1.0, 1.0, 1.0),
    rotate_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    translate: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    order: Sequence[str] = ("S", "R", "T"),
    pivot_mode: RotationMode = "centroid",
    centroid: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> Dict[str, object]:
    """
    Build all individual and combined 4x4 transformation matrices.

    `order` specifies the sequence in which operations are APPLIED to P:
      e.g. ("S", "R", "T") means apply S first, then R, then T:
           P' = T @ R @ S @ P
    """
    sx, sy, sz = scale
    rx, ry, rz = rotate_deg
    tx, ty, tz = translate
    cx, cy, cz = centroid

    S = scaling_matrix(sx, sy, sz)
    Rx = rotation_x_matrix(rx)
    Ry = rotation_y_matrix(ry)
    Rz = rotation_z_matrix(rz)
    R_raw = Rz @ Ry @ Rx
    T = translation_matrix(tx, ty, tz)

    T_to_origin = translation_matrix(-cx, -cy, -cz)
    T_back = translation_matrix(cx, cy, cz)

    if pivot_mode == "centroid":
        R_effective = T_back @ R_raw @ T_to_origin
        S_effective = T_back @ S @ T_to_origin
        r_formula = "T(c) @ Rz @ Ry @ Rx @ T(-c)"
        s_formula = "T(c) @ S @ T(-c)"
    else:
        R_effective = R_raw
        S_effective = S
        r_formula = "Rz @ Ry @ Rx"
        s_formula = "S"

    ops_map = {
        "S": S_effective,
        "R": R_effective,
        "T": T,
    }

    normalized_order = [op.upper() for op in order if op.upper() in ops_map]
    if not normalized_order:
        normalized_order = ["S", "R", "T"]

    composite = identity_4x4()
    for op in normalized_order:
        composite = ops_map[op] @ composite

    formula_left_to_right = " @ ".join(reversed(normalized_order)) + " @ P"

    return {
        "order_applied": normalized_order,
        "pivot_mode": pivot_mode,
        "centroid": [float(cx), float(cy), float(cz)],
        "formula": f"P' = {formula_left_to_right}",
        "rotation_formula": r_formula,
        "scaling_formula": s_formula,
        "S": S,
        "S_effective": S_effective,
        "Rx": Rx,
        "Ry": Ry,
        "Rz": Rz,
        "R_raw": R_raw,
        "R_effective": R_effective,
        "T": T,
        "T_neg_c": T_to_origin,
        "T_pos_c": T_back,
        "composite": composite,
        "matrices_json": {
            "S": _matrix_to_list(S),
            "Rx": _matrix_to_list(Rx),
            "Ry": _matrix_to_list(Ry),
            "Rz": _matrix_to_list(Rz),
            "R_raw": _matrix_to_list(R_raw),
            "R_effective": _matrix_to_list(R_effective),
            "S_effective": _matrix_to_list(S_effective),
            "T": _matrix_to_list(T),
            "composite": _matrix_to_list(composite),
        },
    }


def trace_star_model_stages(
    star_h: np.ndarray,
    model_info: Dict[str, object],
) -> Dict[str, List[float]]:
    """
    Compute step-by-step coordinates for one homogeneous star vector P = [x, y, z, 1]
    following the exact configured matrix order.
    """
    p = star_h.astype(np.float64).reshape(4)
    order: List[str] = model_info["order_applied"]  # type: ignore[assignment]
    ops_map = {
        "S": model_info["S_effective"],
        "R": model_info["R_effective"],
        "T": model_info["T"],
    }

    trace = {
        "original": [float(v) for v in p],
    }

    current = p.copy()
    for op in order:
        current = ops_map[op] @ current  # type: ignore[operator]
        if op == "S":
            trace["after_scaling"] = [float(v) for v in current]
        elif op == "R":
            trace["after_rotation"] = [float(v) for v in current]
        elif op == "T":
            trace["after_translation"] = [float(v) for v in current]

    # Ensure every key exists even if an order omits one
    trace.setdefault("after_scaling", trace["original"])
    trace.setdefault("after_rotation", trace["after_scaling"])
    trace.setdefault("after_translation", trace["after_rotation"])
    trace["final_world"] = [float(v) for v in current]
    return trace
