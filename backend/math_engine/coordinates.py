"""
Stage 2: Gaia DR3 dataset loading and spherical-to-Cartesian coordinate conversion.

Coordinate convention:
- Reference frame: ICRS (International Celestial Reference System)
- Reference epoch: J2016.0 (Gaia DR3)
- Units:
    RA, Dec in degrees (converted to radians before trigonometry)
    parallax in milliarcseconds (mas)
    distance d in parsecs (pc): d = 1000 / parallax
- Spherical -> 3D Cartesian:
    x = d * cos(dec) * cos(ra)
    y = d * cos(dec) * sin(ra)
    z = d * sin(dec)
"""

from __future__ import annotations

from pathlib import Path
from typing import Dict, List, Literal, Tuple
import numpy as np
import pandas as pd

DatasetMode = Literal["hero", "working", "full"]
CoordinateFrame = Literal["icrs", "galactocentric"]

# Official Hipparcos / Gaia DR3 ICRS (J2000) -> Galactic Cartesian rotation matrix
R_ICRS_TO_GALACTIC = np.array(
    [
        [-0.0548755604162154, -0.8734370902348850, -0.4838350155487132],
        [0.4941094278755837, -0.4448296299600112, 0.7469822444972189],
        [-0.8676661490190047, -0.1980763734312015, 0.4559837761750669],
    ],
    dtype=np.float64,
)

# Sun position in Galactocentric coordinates (pc): ~8.122 kpc from Sgr A* (GRAVITY Collaboration)
SUN_GALACTOCENTRIC_PC = np.array([-8122.0, 0.0, 20.8], dtype=np.float64)


def convert_frame_coordinates(
    points_icrs_xyz: np.ndarray,
    frame: CoordinateFrame = "icrs",
) -> Tuple[np.ndarray, List[float], List[float] | None]:
    """
    Return (star_xyz, sun_xyz, galactic_center_xyz) in the requested real-world frame:
    - 'icrs': Sun/Solar System Barycenter is at (0, 0, 0); galactic_center is None.
    - 'galactocentric': Sgr A* (Galactic Center) is at (0, 0, 0); Sun is at (-8122, 0, 20.8) pc.
    """
    if frame == "galactocentric":
        pts_gal = (R_ICRS_TO_GALACTIC @ points_icrs_xyz.T).T + SUN_GALACTOCENTRIC_PC
        return pts_gal, [float(v) for v in SUN_GALACTOCENTRIC_PC], [0.0, 0.0, 0.0]
    return points_icrs_xyz.copy(), [0.0, 0.0, 0.0], None


def load_gaia_dataframe(csv_path: Path) -> pd.DataFrame:
    """Load the Gaia DR3 CSV and standardize column names."""
    df = pd.read_csv(csv_path)
    df.columns = [c.strip().lower() for c in df.columns]

    numeric_cols = [
        "ra",
        "dec",
        "parallax",
        "parallax_error",
        "parallax_over_error",
        "phot_g_mean_mag",
        "bp_rp",
        "ruwe",
        "visibility_periods_used",
    ]
    for col in numeric_cols:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    df["source_id"] = df["source_id"].astype(str)
    return df


def compute_cartesian_coordinates(df: pd.DataFrame) -> pd.DataFrame:
    """
    Convert spherical (ra, dec, parallax) coordinates to 3D Cartesian (x, y, z).

    Also computes distance uncertainty from parallax_error (first-order error propagation)
    and flags parallax reliability rather than treating inverse-parallax as exact.
    """
    out = df.copy()

    # Keep only rows with finite positive parallax and valid angles
    valid_mask = (
        np.isfinite(out["ra"])
        & np.isfinite(out["dec"])
        & np.isfinite(out["parallax"])
        & (out["parallax"] > 0)
    )
    out = out[valid_mask].copy().reset_index(drop=True)

    # Distance in parsecs and first-order uncertainty: sigma_d = (1000 / p^2) * sigma_p
    parallax = out["parallax"].to_numpy(dtype=np.float64)
    parallax_err = out["parallax_error"].fillna(np.nan).to_numpy(dtype=np.float64)
    distance_pc = 1000.0 / parallax
    distance_error_pc = np.where(
        np.isfinite(parallax_err) & (parallax_err >= 0),
        distance_pc * (parallax_err / parallax),
        np.nan,
    )
    relative_error = np.where(
        np.isfinite(distance_error_pc),
        distance_error_pc / distance_pc,
        np.nan,
    )

    # Convert degrees to radians explicitly
    ra_rad = np.deg2rad(out["ra"].to_numpy(dtype=np.float64))
    dec_rad = np.deg2rad(out["dec"].to_numpy(dtype=np.float64))

    cos_dec = np.cos(dec_rad)
    x = distance_pc * cos_dec * np.cos(ra_rad)
    y = distance_pc * cos_dec * np.sin(ra_rad)
    z = distance_pc * np.sin(dec_rad)

    out["ra_rad"] = ra_rad
    out["dec_rad"] = dec_rad
    out["distance_pc"] = distance_pc
    out["distance_error_pc"] = distance_error_pc
    out["relative_distance_error"] = relative_error
    out["x"] = x
    out["y"] = y
    out["z"] = z

    poe = out["parallax_over_error"].fillna(0.0).to_numpy(dtype=np.float64)
    ruwe = out["ruwe"].fillna(99.0).to_numpy(dtype=np.float64)
    quality = np.where(
        (poe >= 20.0) & (ruwe <= 1.4),
        "high",
        np.where((poe >= 10.0) & (ruwe <= 1.6), "medium", "low"),
    )
    out["quality"] = quality
    return out


def select_subset(
    df: pd.DataFrame,
    mode: DatasetMode = "working",
    min_poe: float = 10.0,
    max_ruwe: float = 1.4,
    max_distance_pc: float | None = 3000.0,
    working_limit: int = 800,
) -> pd.DataFrame:
    """
    Return a dataset subset according to the selected viewing mode:
    - hero: 20 high-quality stars spanning a wide range of distances (ideal for math inspection)
    - working: quality-filtered subset capped for smooth interactive sliders
    - full: all valid stars in the Gaia DR3 file
    """
    if mode == "full":
        return df.copy()

    filtered = df[
        (df["parallax_over_error"].fillna(0.0) >= min_poe)
        & (df["ruwe"].fillna(99.0) <= max_ruwe)
    ]
    if max_distance_pc is not None:
        filtered = filtered[filtered["distance_pc"] <= max_distance_pc]

    if len(filtered) == 0:
        filtered = df.copy()

    if mode == "hero":
        # Pick 20 evenly spaced stars sorted by distance so depth effects are obvious
        pool = filtered[filtered["quality"] == "high"]
        if len(pool) < 20:
            pool = filtered
        pool = pool.sort_values("distance_pc").reset_index(drop=True)
        n_pick = min(20, len(pool))
        indices = np.linspace(0, len(pool) - 1, n_pick, dtype=int)
        return pool.iloc[indices].reset_index(drop=True)

    # Working set: deterministic evenly spaced sample if larger than working_limit
    if len(filtered) > working_limit:
        indices = np.linspace(0, len(filtered) - 1, working_limit, dtype=int)
        return filtered.iloc[indices].reset_index(drop=True)
    return filtered.reset_index(drop=True)


def compute_spatial_summary(points_xyz: np.ndarray) -> Dict[str, object]:
    """Compute centroid, min/max bounds, and radius of a (N, 3) star array."""
    if points_xyz.shape[0] == 0:
        return {
            "count": 0,
            "centroid": [0.0, 0.0, 0.0],
            "min": [0.0, 0.0, 0.0],
            "max": [0.0, 0.0, 0.0],
            "radius": 1.0,
        }
    centroid = np.mean(points_xyz, axis=0)
    min_xyz = np.min(points_xyz, axis=0)
    max_xyz = np.max(points_xyz, axis=0)
    diffs = points_xyz - centroid
    radius = float(np.max(np.linalg.norm(diffs, axis=1))) if points_xyz.shape[0] > 0 else 1.0
    return {
        "count": int(points_xyz.shape[0]),
        "centroid": [float(v) for v in centroid],
        "min": [float(v) for v in min_xyz],
        "max": [float(v) for v in max_xyz],
        "radius": max(radius, 1.0),
    }


def single_star_conversion_details(row: pd.Series) -> Dict[str, object]:
    """Return exact intermediate trig terms for one star's spherical -> Cartesian conversion."""
    ra_deg = float(row["ra"])
    dec_deg = float(row["dec"])
    ra_rad = float(row["ra_rad"])
    dec_rad = float(row["dec_rad"])
    d = float(row["distance_pc"])
    return {
        "source_id": str(row["source_id"]),
        "ra_deg": ra_deg,
        "dec_deg": dec_deg,
        "ra_rad": ra_rad,
        "dec_rad": dec_rad,
        "parallax_mas": float(row["parallax"]),
        "parallax_error_mas": float(row["parallax_error"]) if np.isfinite(row["parallax_error"]) else None,
        "parallax_over_error": float(row["parallax_over_error"]) if np.isfinite(row["parallax_over_error"]) else None,
        "ruwe": float(row["ruwe"]) if np.isfinite(row["ruwe"]) else None,
        "visibility_periods_used": int(row["visibility_periods_used"]) if np.isfinite(row["visibility_periods_used"]) else None,
        "phot_g_mean_mag": float(row["phot_g_mean_mag"]) if np.isfinite(row["phot_g_mean_mag"]) else None,
        "bp_rp": float(row["bp_rp"]) if np.isfinite(row["bp_rp"]) else None,
        "distance_pc": d,
        "distance_error_pc": float(row["distance_error_pc"]) if np.isfinite(row["distance_error_pc"]) else None,
        "relative_distance_error": float(row["relative_distance_error"]) if np.isfinite(row["relative_distance_error"]) else None,
        "quality": str(row["quality"]),
        "cos_dec": float(np.cos(dec_rad)),
        "sin_dec": float(np.sin(dec_rad)),
        "cos_ra": float(np.cos(ra_rad)),
        "sin_ra": float(np.sin(ra_rad)),
        "cartesian": [float(row["x"]), float(row["y"]), float(row["z"])],
        "homogeneous": [float(row["x"]), float(row["y"]), float(row["z"]), 1.0],
    }


def dataframe_to_points(df: pd.DataFrame) -> np.ndarray:
    """Return an (N, 3) float64 NumPy array of [x, y, z] coordinates."""
    return df[["x", "y", "z"]].to_numpy(dtype=np.float64)


def points_to_homogeneous(points_xyz: np.ndarray) -> np.ndarray:
    """Lift (N, 3) Cartesian points to (N, 4) homogeneous vectors [x, y, z, 1]."""
    ones = np.ones((points_xyz.shape[0], 1), dtype=np.float64)
    return np.hstack([points_xyz, ones])


def get_dataset_arrays(
    df: pd.DataFrame,
) -> Tuple[np.ndarray, List[str], List[float], List[str]]:
    """Extract coordinates, source IDs, G magnitudes, and quality labels."""
    xyz = dataframe_to_points(df)
    ids = df["source_id"].astype(str).tolist()
    mags = df["phot_g_mean_mag"].fillna(15.0).astype(float).tolist()
    qualities = df["quality"].astype(str).tolist()
    return xyz, ids, mags, qualities
