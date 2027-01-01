"""
Additional explicit Python + NumPy mathematical applications for the 3D Starfield Observatory:
1. Two-Star Vector Distance & Angular Separation (Euclidean norm + Dot Product)
2. Three-Star Constellation Triangle Area & Normal Vector (Cross Product)
3. Rotation Matrix Invariance Check (det(R) = +1, R^T @ R = I, distance preservation)

All calculations operate on the TRUE astronomical ICRS Cartesian coordinates
when available (e.g. true_x/y/z in Class Demo mode) so every number presented
to the class is scientifically authentic.
"""

from __future__ import annotations

from typing import Dict, List, Tuple
import numpy as np

from .transforms import rotation_x_matrix, rotation_y_matrix, rotation_z_matrix

PC_TO_LIGHT_YEARS = 3.26156


def compute_distance_and_angle(
    a_xyz: List[float],
    b_xyz: List[float],
    name_a: str,
    name_b: str,
) -> Dict[str, object]:
    """Compute true 3D Euclidean distance and dot-product angular separation from the Sun."""
    a = np.array(a_xyz, dtype=np.float64)
    b = np.array(b_xyz, dtype=np.float64)
    diff = b - a

    dist_pc = float(np.linalg.norm(diff))
    norm_a = float(np.linalg.norm(a))
    norm_b = float(np.linalg.norm(b))
    dot_ab = float(np.dot(a, b))

    denom = max(norm_a * norm_b, 1e-12)
    cos_theta = float(np.clip(dot_ab / denom, -1.0, 1.0))
    theta_rad = float(np.arccos(cos_theta))
    theta_deg = float(np.rad2deg(theta_rad))

    return {
        "star_a": {"name": name_a, "xyz": [float(v) for v in a], "distance_from_sun_pc": norm_a},
        "star_b": {"name": name_b, "xyz": [float(v) for v in b], "distance_from_sun_pc": norm_b},
        "difference_vector": [float(v) for v in diff],
        "distance_pc": dist_pc,
        "distance_ly": dist_pc * PC_TO_LIGHT_YEARS,
        "dot_product": dot_ab,
        "cos_theta": cos_theta,
        "angle_rad": theta_rad,
        "angle_deg": theta_deg,
    }


def compute_triangle_cross_product(
    a_xyz: List[float],
    b_xyz: List[float],
    c_xyz: List[float],
    name_a: str,
    name_b: str,
    name_c: str,
) -> Dict[str, object]:
    """
    Form a 3D triangle from three stars A, B, C and compute:
      u = B - A,  v = C - A
      cross = u x v
      area = 0.5 * ||u x v||
      unit_normal = cross / ||cross||
    """
    a = np.array(a_xyz, dtype=np.float64)
    b = np.array(b_xyz, dtype=np.float64)
    c = np.array(c_xyz, dtype=np.float64)

    u = b - a
    v = c - a
    cross = np.cross(u, v)
    cross_norm = float(np.linalg.norm(cross))
    area_pc2 = 0.5 * cross_norm
    area_ly2 = area_pc2 * (PC_TO_LIGHT_YEARS ** 2)

    if cross_norm > 1e-12:
        unit_normal = cross / cross_norm
    else:
        unit_normal = np.array([0.0, 0.0, 0.0], dtype=np.float64)

    centroid = (a + b + c) / 3.0

    side_ab = float(np.linalg.norm(b - a))
    side_bc = float(np.linalg.norm(c - b))
    side_ca = float(np.linalg.norm(a - c))

    return {
        "stars": [
            {"name": name_a, "xyz": [float(x) for x in a]},
            {"name": name_b, "xyz": [float(x) for x in b]},
            {"name": name_c, "xyz": [float(x) for x in c]},
        ],
        "vector_u": [float(x) for x in u],
        "vector_v": [float(x) for x in v],
        "cross_product": [float(x) for x in cross],
        "cross_magnitude": cross_norm,
        "unit_normal": [float(x) for x in unit_normal],
        "centroid": [float(x) for x in centroid],
        "area_pc2": area_pc2,
        "area_ly2": area_ly2,
        "sides_pc": {"ab": side_ab, "bc": side_bc, "ca": side_ca},
        "collinear": bool(cross_norm <= 1e-9),
    }


def compute_rotation_invariance(
    a_xyz: List[float],
    b_xyz: List[float],
    name_a: str,
    name_b: str,
    rotate_deg: Tuple[float, float, float],
) -> Dict[str, object]:
    """
    Build the exact 3x3 rotation matrix R = Rz @ Ry @ Rx and prove numerically that:
      1. det(R) = +1 (preserves volume and handedness — no reflection/scaling)
      2. R^T @ R = I (columns/rows are orthonormal)
      3. ||R(A) - R(B)|| == ||A - B|| (rigid motion preserves distances between stars)
    """
    rx, ry, rz = rotate_deg
    R4 = rotation_z_matrix(rz) @ rotation_y_matrix(ry) @ rotation_x_matrix(rx)
    R3 = R4[:3, :3]

    det_r = float(np.linalg.det(R3))
    orth_error = float(np.linalg.norm((R3.T @ R3) - np.eye(3)))

    a = np.array(a_xyz, dtype=np.float64)
    b = np.array(b_xyz, dtype=np.float64)
    a_rot = R3 @ a
    b_rot = R3 @ b

    dist_before = float(np.linalg.norm(b - a))
    dist_after = float(np.linalg.norm(b_rot - a_rot))
    dist_diff = abs(dist_after - dist_before)

    norm_a_before = float(np.linalg.norm(a))
    norm_a_after = float(np.linalg.norm(a_rot))

    return {
        "rotate_deg": [float(rx), float(ry), float(rz)],
        "matrix_3x3": [[float(v) for v in row] for row in R3],
        "rtr_matrix": [[float(v) for v in row] for row in (R3.T @ R3)],
        "determinant": det_r,
        "is_volume_preserving": bool(abs(det_r - 1.0) < 1e-6),
        "orthogonality_error": orth_error,
        "is_orthogonal": bool(orth_error < 1e-6),
        "star_a": name_a,
        "star_b": name_b,
        "a_before": [float(v) for v in a],
        "a_after": [float(v) for v in a_rot],
        "b_before": [float(v) for v in b],
        "b_after": [float(v) for v in b_rot],
        "norm_a_before_pc": norm_a_before,
        "norm_a_after_pc": norm_a_after,
        "distance_before_pc": dist_before,
        "distance_after_pc": dist_after,
        "distance_error_pc": dist_diff,
        "is_distance_preserved": bool(dist_diff < 1e-6),
    }
