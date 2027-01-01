"""
Stage 6: Explicit camera coordinate system and world-to-camera transformation.

Right-handed camera convention:
- Camera sits at `eye` looking toward `target`.
- Forward viewing direction: forward = normalize(target - eye)
- Camera +Z axis points BACKWARD (opposite viewing direction): n = -forward = normalize(eye - target)
- Camera +X axis (right): u = normalize(cross(up_hint, n))
- Camera +Y axis (true up): v = cross(n, u)
- Therefore, visible points in front of the camera have NEGATIVE z_cam (depth = -z_cam > 0).
"""

from __future__ import annotations

from typing import Dict, List, Tuple
import numpy as np


def _normalize(v: np.ndarray, fallback: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(v))
    if norm < 1e-12:
        return fallback.copy()
    return v / norm


def build_view_matrix(
    eye: Tuple[float, float, float],
    target: Tuple[float, float, float],
    up_hint: Tuple[float, float, float] = (0.0, 0.0, 1.0),
) -> Dict[str, object]:
    """Build the right-handed camera basis (u, v, n) and 4x4 world-to-camera matrix V."""
    eye_v = np.array(eye, dtype=np.float64)
    target_v = np.array(target, dtype=np.float64)
    up_v = np.array(up_hint, dtype=np.float64)

    n = _normalize(eye_v - target_v, np.array([0.0, 0.0, 1.0], dtype=np.float64))
    forward = -n

    # Handle collinear up vector cleanly
    if abs(float(np.dot(_normalize(up_v, np.array([0.0, 0.0, 1.0])), n))) > 0.999:
        up_v = np.array([0.0, 1.0, 0.0], dtype=np.float64)

    u = _normalize(np.cross(up_v, n), np.array([1.0, 0.0, 0.0], dtype=np.float64))
    v = np.cross(n, u)

    # Rotation matrix aligning world axes to camera axes (rows = u, v, n)
    R_view = np.eye(4, dtype=np.float64)
    R_view[0, :3] = u
    R_view[1, :3] = v
    R_view[2, :3] = n

    # Translation shifting world origin to camera eye
    T_eye = np.eye(4, dtype=np.float64)
    T_eye[:3, 3] = -eye_v

    view_matrix = R_view @ T_eye

    return {
        "eye": [float(x) for x in eye_v],
        "target": [float(x) for x in target_v],
        "up_hint": [float(x) for x in up_v],
        "forward": [float(x) for x in forward],
        "basis": {
            "u_right": [float(x) for x in u],
            "v_up": [float(x) for x in v],
            "n_back": [float(x) for x in n],
        },
        "view_matrix": view_matrix,
        "view_matrix_json": [[float(x) for x in row] for row in view_matrix],
        "R_view_json": [[float(x) for x in row] for row in R_view],
        "T_neg_eye_json": [[float(x) for x in row] for row in T_eye],
        "sign_convention": "Right-handed camera looking along -Z_cam (depth = -z_cam > 0).",
    }
