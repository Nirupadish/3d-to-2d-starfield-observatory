"""
Stage 7, 8 & 9: Orthographic projection, Perspective projection, Clipping, and Viewport transform.

Consistent right-handed camera-space sign convention:
- Camera looks down -Z_cam.
- A star in front of the camera has z_cam < 0, so positive depth = -z_cam.

Orthographic projection:
- Basic 2x3 matrix:
    [[1, 0, 0],
     [0, 1, 0]]
- Matching 4x4 homogeneous form (discards z):
    [[1, 0, 0, 0],
     [0, 1, 0, 0],
     [0, 0, 0, 0],
     [0, 0, 0, 1]]
- Linear in camera coordinates; objects at different depths can overlap.

Perspective projection:
- Basic equations (consistent sign convention with depth = -z_cam):
    x' = f * x_cam / (-z_cam)
    y' = f * y_cam / (-z_cam)
- Nonlinear in ordinary Cartesian coordinates because of division by depth (-z_cam).
- Uses an explicit 4x4 projective matrix with clip-space w_clip = -z_cam before perspective division.

Clipping & Viewport:
- Viewing volume bounded by near plane, far plane, and field of view (|ndc_x| <= 1, |ndc_y| <= 1).
- NDC [-1, 1] x [-1, 1] mapped to pixel coordinates [0, width] x [0, height].
"""

from __future__ import annotations

from typing import Dict, List
import numpy as np


def orthographic_matrix_2x3() -> np.ndarray:
    return np.array(
        [
            [1.0, 0.0, 0.0],
            [0.0, 1.0, 0.0],
        ],
        dtype=np.float64,
    )


def orthographic_matrix_4x4() -> np.ndarray:
    return np.array(
        [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.0, 0.0, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )


def orthographic_ndc_matrix(
    left: float,
    right: float,
    bottom: float,
    top: float,
    near: float,
    far: float,
) -> np.ndarray:
    """Standard 4x4 orthographic normalization matrix mapping viewing box to NDC [-1, 1]^3."""
    return np.array(
        [
            [2.0 / (right - left), 0.0, 0.0, -(right + left) / (right - left)],
            [0.0, 2.0 / (top - bottom), 0.0, -(top + bottom) / (top - bottom)],
            [0.0, 0.0, -2.0 / (far - near), -(far + near) / (far - near)],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )


def perspective_matrix_4x4(
    focal_length: float,
    aspect: float,
    near: float,
    far: float,
) -> np.ndarray:
    """
    Explicit 4x4 perspective projection matrix for a right-handed camera looking down -Z_cam.
    With focal_length f = 1 / tan(fov_y / 2) (or scaled explicitly by user slider):
      x_clip = (f / aspect) * x_cam
      y_clip = f * y_cam
      w_clip = -z_cam
    After perspective division (x_clip / w_clip, y_clip / w_clip):
      x_ndc = (f / aspect) * x_cam / (-z_cam)
      y_ndc = f * y_cam / (-z_cam)
    """
    return np.array(
        [
            [focal_length / aspect, 0.0, 0.0, 0.0],
            [0.0, focal_length, 0.0, 0.0],
            [0.0, 0.0, -(far + near) / (far - near), -(2.0 * far * near) / (far - near)],
            [0.0, 0.0, -1.0, 0.0],
        ],
        dtype=np.float64,
    )


def ndc_to_viewport(
    ndc_xy: np.ndarray,
    width: int,
    height: int,
) -> np.ndarray:
    """
    Map NDC coordinates in [-1, 1] x [-1, 1] to 2D screen pixels:
      px = (ndc_x + 1) * 0.5 * width
      py = (1 - ndc_y) * 0.5 * height   (top-left screen origin)
    """
    px = (ndc_xy[:, 0] + 1.0) * 0.5 * float(width)
    py = (1.0 - ndc_xy[:, 1]) * 0.5 * float(height)
    return np.column_stack([px, py])


def project_camera_points(
    points_cam_h: np.ndarray,
    focal_length: float = 1.8,
    near: float = 10.0,
    far: float = 5000.0,
    ortho_half_size: float = 400.0,
    viewport_width: int = 800,
    viewport_height: int = 600,
) -> Dict[str, object]:
    """
    Project (N, 4) camera-space points using BOTH orthographic and perspective
    projection, perform clipping checks against near/far/FOV, and compute
    viewport pixel coordinates.
    """
    aspect = float(viewport_width) / max(float(viewport_height), 1.0)
    x_cam = points_cam_h[:, 0]
    y_cam = points_cam_h[:, 1]
    z_cam = points_cam_h[:, 2]
    depth = -z_cam  # positive for objects in front of camera

    # --- 1. Orthographic Projection ---
    ortho_2x3 = orthographic_matrix_2x3()
    ortho_4x4 = orthographic_matrix_4x4()
    ortho_raw_xy = (ortho_2x3 @ points_cam_h[:, :3].T).T

    ortho_half_w = max(ortho_half_size * aspect, 1e-6)
    ortho_half_h = max(ortho_half_size, 1e-6)
    ortho_ndc_mat = orthographic_ndc_matrix(
        -ortho_half_w, ortho_half_w, -ortho_half_h, ortho_half_h, near, far
    )
    ortho_ndc_h = (ortho_ndc_mat @ points_cam_h.T).T
    ortho_ndc_xy = ortho_ndc_h[:, :2]
    ortho_px = ndc_to_viewport(ortho_ndc_xy, viewport_width, viewport_height)

    ortho_clip_reasons: List[str] = []
    for i in range(points_cam_h.shape[0]):
        if depth[i] <= 0:
            ortho_clip_reasons.append("behind_camera")
        elif depth[i] < near:
            ortho_clip_reasons.append("near_plane")
        elif depth[i] > far:
            ortho_clip_reasons.append("far_plane")
        elif abs(ortho_ndc_xy[i, 0]) > 1.0 or abs(ortho_ndc_xy[i, 1]) > 1.0:
            ortho_clip_reasons.append("outside_fov")
        else:
            ortho_clip_reasons.append("visible")

    # --- 2. Perspective Projection ---
    persp_4x4 = perspective_matrix_4x4(focal_length, aspect, near, far)
    clip_h = (persp_4x4 @ points_cam_h.T).T  # w_clip = -z_cam

    # Safe division for points behind/at camera plane
    safe_depth = np.where(np.abs(depth) > 1e-6, depth, np.nan)
    persp_raw_x = focal_length * x_cam / safe_depth
    persp_raw_y = focal_length * y_cam / safe_depth
    persp_raw_xy = np.column_stack([persp_raw_x, persp_raw_y])

    safe_w = np.where(np.abs(clip_h[:, 3]) > 1e-6, clip_h[:, 3], np.nan)
    persp_ndc_xy = np.column_stack([clip_h[:, 0] / safe_w, clip_h[:, 1] / safe_w])
    persp_px = ndc_to_viewport(persp_ndc_xy, viewport_width, viewport_height)

    fov_y_deg = float(np.rad2deg(2.0 * np.arctan(1.0 / max(focal_length, 1e-6))))
    fov_x_deg = float(np.rad2deg(2.0 * np.arctan(aspect / max(focal_length, 1e-6))))

    persp_clip_reasons: List[str] = []
    for i in range(points_cam_h.shape[0]):
        if depth[i] <= 0 or not np.isfinite(persp_ndc_xy[i, 0]):
            persp_clip_reasons.append("behind_camera")
        elif depth[i] < near:
            persp_clip_reasons.append("near_plane")
        elif depth[i] > far:
            persp_clip_reasons.append("far_plane")
        elif abs(persp_ndc_xy[i, 0]) > 1.0 or abs(persp_ndc_xy[i, 1]) > 1.0:
            persp_clip_reasons.append("outside_fov")
        else:
            persp_clip_reasons.append("visible")

    def _safe_xy(arr: np.ndarray) -> List[List[float | None]]:
        return [
            [
                float(row[0]) if np.isfinite(row[0]) else None,
                float(row[1]) if np.isfinite(row[1]) else None,
            ]
            for row in arr
        ]

    return {
        "parameters": {
            "focal_length": float(focal_length),
            "near": float(near),
            "far": float(far),
            "ortho_half_size": float(ortho_half_size),
            "viewport_width": int(viewport_width),
            "viewport_height": int(viewport_height),
            "aspect": float(aspect),
            "fov_y_deg": fov_y_deg,
            "fov_x_deg": fov_x_deg,
        },
        "matrices": {
            "ortho_2x3": [[float(v) for v in r] for r in ortho_2x3],
            "ortho_4x4": [[float(v) for v in r] for r in ortho_4x4],
            "ortho_ndc_4x4": [[float(v) for v in r] for r in ortho_ndc_mat],
            "perspective_4x4": [[float(v) for v in r] for r in persp_4x4],
        },
        "orthographic": {
            "raw_xy": _safe_xy(ortho_raw_xy),
            "ndc_xy": _safe_xy(ortho_ndc_xy),
            "screen_px": _safe_xy(ortho_px),
            "clip_status": ortho_clip_reasons,
            "visible_count": int(sum(1 for c in ortho_clip_reasons if c == "visible")),
        },
        "perspective": {
            "raw_xy": _safe_xy(persp_raw_xy),
            "ndc_xy": _safe_xy(persp_ndc_xy),
            "screen_px": _safe_xy(persp_px),
            "clip_status": persp_clip_reasons,
            "visible_count": int(sum(1 for c in persp_clip_reasons if c == "visible")),
        },
    }
