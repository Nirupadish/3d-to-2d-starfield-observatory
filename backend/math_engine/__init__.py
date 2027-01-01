"""
Explicit NumPy mathematical engine for 3D-to-2D astronomical visualization.

Conventions used throughout all modules:
- Column vectors: P = [x, y, z, 1]^T
- Rightmost matrix is applied first: P' = T @ Rz @ Ry @ Rx @ S @ P
- Coordinate frame: Gaia DR3 ICRS, reference epoch J2016.0
"""
