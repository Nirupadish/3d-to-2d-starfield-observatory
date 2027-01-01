"""
Linearity Checker: Tests additivity and homogeneity in R^3 (Cartesian) vs R^4 (Homogeneous).

Properties tested for any transformation T and vectors A, B, scalar k:
1. Additivity:  T(A + B) = T(A) + T(B)
2. Homogeneity: T(k * A) = k * T(A)

Key academic insight:
- Rotation and Scaling are strictly linear in BOTH R^3 and R^4.
- Translation is NOT linear in R^3 Cartesian coordinates because:
    T(A + B) = A + B + t   !=   (A + t) + (B + t) = A + B + 2t
    T(k * A) = kA + t      !=   k(A + t) = kA + kt
- In R^4 homogeneous coordinates, a 4x4 matrix M acts LINEARLY on 4-vectors:
    P_A = [x_A, y_A, z_A, 1]^T,  P_B = [x_B, y_B, z_B, 1]^T
    P_A + P_B = [x_A + x_B, y_A + y_B, z_A + z_B, 2]^T   (note w = 2!)
    k * P_A   = [k*x_A, k*y_A, k*z_A, k]^T               (note w = k!)
  Because M @ (P_A + P_B) = M @ P_A + M @ P_B holds identically when w is preserved,
  affine transformations become linear matrix operations in R^4 homogeneous space.
"""

from __future__ import annotations

from typing import Callable, Dict, List
import numpy as np

from .transforms import rotation_x_matrix, rotation_y_matrix, rotation_z_matrix, scaling_matrix, translation_matrix


def _check_pair(
    lhs: np.ndarray,
    rhs: np.ndarray,
    tol: float = 1e-6,
) -> Dict[str, object]:
    diff = float(np.linalg.norm(lhs - rhs))
    return {
        "lhs": [float(v) for v in lhs],
        "rhs": [float(v) for v in rhs],
        "norm_difference": diff,
        "passes": bool(diff <= tol),
    }


def _evaluate_operation(
    name: str,
    classification: str,
    fn_r3: Callable[[np.ndarray], np.ndarray],
    mat_r4: np.ndarray,
    a3: np.ndarray,
    b3: np.ndarray,
    k: float,
    explanation: str,
) -> Dict[str, object]:
    # R^3 Cartesian test
    r3_add = _check_pair(fn_r3(a3 + b3), fn_r3(a3) + fn_r3(b3))
    r3_hom = _check_pair(fn_r3(k * a3), k * fn_r3(a3))

    # R^4 Homogeneous test (preserving w properly: w(A+B)=2, w(kA)=k)
    a4 = np.array([a3[0], a3[1], a3[2], 1.0], dtype=np.float64)
    b4 = np.array([b3[0], b3[1], b3[2], 1.0], dtype=np.float64)

    r4_add_lhs = mat_r4 @ (a4 + b4)
    r4_add_rhs = (mat_r4 @ a4) + (mat_r4 @ b4)
    r4_add = _check_pair(r4_add_lhs, r4_add_rhs)

    r4_hom_lhs = mat_r4 @ (k * a4)
    r4_hom_rhs = k * (mat_r4 @ a4)
    r4_hom = _check_pair(r4_hom_lhs, r4_hom_rhs)

    return {
        "name": name,
        "classification": classification,
        "explanation": explanation,
        "matrix_4x4": [[float(v) for v in row] for row in mat_r4],
        "r3_cartesian": {
            "additivity": r3_add,
            "homogeneity": r3_hom,
            "is_linear": bool(r3_add["passes"] and r3_hom["passes"]),
        },
        "r4_homogeneous": {
            "input_sum_w": float((a4 + b4)[3]),
            "input_scaled_w": float((k * a4)[3]),
            "additivity": r4_add,
            "homogeneity": r4_hom,
            "is_linear": bool(r4_add["passes"] and r4_hom["passes"]),
        },
    }


def run_linearity_checker(
    point_a: List[float],
    point_b: List[float],
    scalar_k: float = 2.0,
    scale: List[float] = (1.5, 0.8, 1.2),
    rotate_deg: List[float] = (15.0, 25.0, 35.0),
    translate: List[float] = (100.0, -50.0, 75.0),
) -> Dict[str, object]:
    """Run additivity and homogeneity tests on two real stars A and B."""
    a3 = np.array(point_a[:3], dtype=np.float64)
    b3 = np.array(point_b[:3], dtype=np.float64)
    k = float(scalar_k)

    S4 = scaling_matrix(scale[0], scale[1], scale[2])
    S3 = S4[:3, :3]

    R4 = rotation_z_matrix(rotate_deg[2]) @ rotation_y_matrix(rotate_deg[1]) @ rotation_x_matrix(rotate_deg[0])
    R3 = R4[:3, :3]

    t_vec = np.array(translate[:3], dtype=np.float64)
    T4 = translation_matrix(t_vec[0], t_vec[1], t_vec[2])

    operations = [
        _evaluate_operation(
            name="Scaling",
            classification="Linear",
            fn_r3=lambda v: S3 @ v,
            mat_r4=S4,
            a3=a3,
            b3=b3,
            k=k,
            explanation="Scaling multiplies each axis by a constant factor; it preserves the origin and satisfies both linearity axioms in R³ and R⁴.",
        ),
        _evaluate_operation(
            name="Rotation",
            classification="Linear",
            fn_r3=lambda v: R3 @ v,
            mat_r4=R4,
            a3=a3,
            b3=b3,
            k=k,
            explanation="Rotation around the origin preserves lengths and angles, fixes the origin, and satisfies both linearity axioms in R³ and R⁴.",
        ),
        _evaluate_operation(
            name="Translation",
            classification="Affine (nonlinear in R³, linear in R⁴)",
            fn_r3=lambda v: v + t_vec,
            mat_r4=T4,
            a3=a3,
            b3=b3,
            k=k,
            explanation=(
                "In R³, translation shifts the origin so T(A+B) = A+B+t ≠ A+B+2t and T(kA) = kA+t ≠ kA+kt. "
                "In R⁴ homogeneous coordinates, preserving w (w=2 for A+B and w=k for kA) makes the 4×4 matrix multiplication strictly linear."
            ),
        ),
    ]

    return {
        "inputs": {
            "A_r3": [float(v) for v in a3],
            "B_r3": [float(v) for v in b3],
            "A_r4": [float(a3[0]), float(a3[1]), float(a3[2]), 1.0],
            "B_r4": [float(b3[0]), float(b3[1]), float(b3[2]), 1.0],
            "k": k,
            "scale": [float(v) for v in scale],
            "rotate_deg": [float(v) for v in rotate_deg],
            "translate": [float(v) for v in t_vec],
        },
        "note": (
            "Homogeneous coordinates are a mathematical representation, not a 4th physical spatial dimension. "
            "For affine matrices, testing M(A+B) = M(A)+M(B) requires keeping w = w_A + w_B = 2 (do not re-normalize w to 1 before comparing)."
        ),
        "operations": operations,
    }
