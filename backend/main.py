"""
Mapping the Universe: 3D-to-2D Astronomical Visualization Using Linear Transformations
FastAPI backend connecting the React UI to the explicit Python + NumPy math engine.
"""

from __future__ import annotations

from io import StringIO
from pathlib import Path
from typing import List, Literal, Optional, Tuple
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from math_engine.applications import (
    compute_distance_and_angle,
    compute_rotation_invariance,
    compute_triangle_cross_product,
)
from math_engine.camera import build_view_matrix
from math_engine.demo_stars import build_demo_dataframe
from math_engine.coordinates import (
    compute_cartesian_coordinates,
    compute_spatial_summary,
    convert_frame_coordinates,
    dataframe_to_points,
    get_dataset_arrays,
    load_gaia_dataframe,
    points_to_homogeneous,
    select_subset,
    single_star_conversion_details,
)
from math_engine.linearity import run_linearity_checker
from math_engine.projection import project_camera_points
from math_engine.transforms import (
    apply_matrix,
    build_model_transform,
    trace_star_model_stages,
)

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_FILE = BASE_DIR / "gaia_dr3_stars.csv"

app = FastAPI(
    title="3D -> 2D Astronomical Linear Algebra Lab API",
    description=(
        "Explicit Python + NumPy mathematical engine for transforming Gaia DR3 "
        "astronomical coordinates from ICRS 3D space to 2D viewport coordinates."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load and convert the Gaia DR3 catalog once on startup for snappy interactive updates
_GAIA_DF = None
_DEMO_DF = None
_RAW_ROW_COUNT = 0
_DATASET_NAME = DATA_FILE.name


def get_demo_df():
    global _DEMO_DF
    if _DEMO_DF is None:
        _DEMO_DF = build_demo_dataframe()
    return _DEMO_DF


def get_gaia_df():
    global _GAIA_DF, _RAW_ROW_COUNT, _DATASET_NAME
    if _GAIA_DF is None:
        if not DATA_FILE.is_file():
            raise HTTPException(status_code=500, detail=f"Dataset not found: {DATA_FILE}")
        raw_df = load_gaia_dataframe(DATA_FILE)
        _RAW_ROW_COUNT = len(raw_df)
        _GAIA_DF = compute_cartesian_coordinates(raw_df)
        _DATASET_NAME = DATA_FILE.name
    return _GAIA_DF


class UploadCsvRequest(BaseModel):
    filename: str = "uploaded_stars.csv"
    csv_text: str


@app.post("/api/upload")
def upload_csv(req: UploadCsvRequest):
    """
    Accept a user-uploaded star CSV (expects ra, dec, parallax columns; optional source_id, etc.),
    convert spherical -> 3D Cartesian via NumPy, and activate it for 3D -> 2D projection.
    """
    global _GAIA_DF, _RAW_ROW_COUNT, _DATASET_NAME
    try:
        raw_df = pd.read_csv(StringIO(req.csv_text))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse CSV: {exc}")

    raw_df.columns = [c.strip().lower() for c in raw_df.columns]
    required = {"ra", "dec", "parallax"}
    missing = required - set(raw_df.columns)
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"CSV is missing required column(s): {', '.join(sorted(missing))}. Needed: ra, dec, parallax.",
        )

    if "source_id" not in raw_df.columns:
        raw_df["source_id"] = [f"star_{i + 1}" for i in range(len(raw_df))]
    for opt in ["parallax_error", "parallax_over_error", "phot_g_mean_mag", "bp_rp", "ruwe", "visibility_periods_used"]:
        if opt not in raw_df.columns:
            raw_df[opt] = np.nan

    for col in ["ra", "dec", "parallax", "parallax_error", "parallax_over_error", "phot_g_mean_mag", "bp_rp", "ruwe", "visibility_periods_used"]:
        raw_df[col] = pd.to_numeric(raw_df[col], errors="coerce")
    raw_df["source_id"] = raw_df["source_id"].astype(str)

    converted = compute_cartesian_coordinates(raw_df)
    if len(converted) == 0:
        raise HTTPException(
            status_code=400,
            detail="No valid stars found (need finite ra, dec, and positive parallax > 0).",
        )

    _RAW_ROW_COUNT = len(raw_df)
    _GAIA_DF = converted
    _DATASET_NAME = req.filename or "uploaded_stars.csv"

    return {
        "status": "ok",
        "dataset_name": _DATASET_NAME,
        "raw_rows": _RAW_ROW_COUNT,
        "valid_stars": len(_GAIA_DF),
    }


@app.post("/api/reset-dataset")
def reset_dataset():
    """Reload the default Gaia DR3 dataset."""
    global _GAIA_DF, _RAW_ROW_COUNT, _DATASET_NAME
    _GAIA_DF = None
    df = get_gaia_df()
    return {
        "status": "ok",
        "dataset_name": _DATASET_NAME,
        "raw_rows": _RAW_ROW_COUNT,
        "valid_stars": len(df),
    }


class PipelineRequest(BaseModel):
    mode: Literal["demo", "hero", "working", "full"] = "demo"
    frame: Literal["icrs", "galactocentric"] = "icrs"
    min_poe: float = 10.0
    max_ruwe: float = 1.4
    max_distance_pc: Optional[float] = 2500.0
    working_limit: int = Field(default=800, ge=50, le=3000)

    selected_star_id: Optional[str] = None

    # Model transformation parameters
    scale: Tuple[float, float, float] = (1.0, 1.0, 1.0)
    rotate_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    translate: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    order: List[str] = Field(default_factory=lambda: ["S", "R", "T"])
    pivot_mode: Literal["origin", "centroid"] = "centroid"

    # Camera parameters (in parsecs, matching Gaia DR3 ICRS space)
    camera_eye: Optional[Tuple[float, float, float]] = None
    camera_target: Optional[Tuple[float, float, float]] = None
    camera_up: Tuple[float, float, float] = (0.0, 0.0, 1.0)

    # Projection & Viewport parameters
    focal_length: float = Field(default=1.8, gt=0.05, le=20.0)
    near: float = Field(default=10.0, gt=0.01)
    far: float = Field(default=5000.0, gt=1.0)
    ortho_half_size: float = Field(default=400.0, gt=1.0)
    viewport_width: int = Field(default=800, ge=100, le=3840)
    viewport_height: int = Field(default=540, ge=100, le=2160)


class LinearityRequest(BaseModel):
    mode: Literal["hero", "working", "full"] = "hero"
    star_a_id: Optional[str] = None
    star_b_id: Optional[str] = None
    scalar_k: float = 2.0
    scale: Tuple[float, float, float] = (1.5, 0.8, 1.2)
    rotate_deg: Tuple[float, float, float] = (15.0, 25.0, 35.0)
    translate: Tuple[float, float, float] = (120.0, -60.0, 80.0)


@app.get("/api/health")
def health_check():
    """Verify the backend service and Gaia DR3 dataset status."""
    exists = DATA_FILE.is_file()
    valid_count = 0
    if exists:
        df = get_gaia_df()
        valid_count = len(df)
    return {
        "status": "ok",
        "stage": "complete",
        "engine": "Python + NumPy",
        "dataset_path": str(DATA_FILE),
        "dataset_name": _DATASET_NAME,
        "dataset_exists": exists,
        "raw_rows": _RAW_ROW_COUNT,
        "valid_stars": valid_count,
        "reference_frame": "ICRS",
        "reference_epoch": "J2016.0",
        "modules": [
            "coordinates",
            "transforms",
            "linearity",
            "camera",
            "projection",
        ],
    }


@app.get("/api/dataset")
def get_dataset(
    mode: Literal["demo", "hero", "working", "full"] = Query(default="demo"),
    min_poe: float = Query(default=10.0),
    max_ruwe: float = Query(default=1.4),
    max_distance_pc: Optional[float] = Query(default=2500.0),
    working_limit: int = Query(default=800, ge=50, le=3000),
    selected_star_id: Optional[str] = Query(default=None),
):
    """Return dataset sample, spatial summary, and selected star conversion details."""
    if mode == "demo":
        df = get_demo_df()
        subset = df.copy()
    else:
        df = get_gaia_df()
        subset = select_subset(
            df,
            mode=mode,
            min_poe=min_poe,
            max_ruwe=max_ruwe,
            max_distance_pc=max_distance_pc,
            working_limit=working_limit,
        )
    xyz = dataframe_to_points(subset)
    summary = compute_spatial_summary(xyz)

    # Pick selected star (or default to first row)
    if selected_star_id and (subset["source_id"] == selected_star_id).any():
        selected_row = subset[subset["source_id"] == selected_star_id].iloc[0]
    else:
        selected_row = subset.iloc[0]

    # Sample table for Data & Vectors tab (up to 25 rows for readability)
    sample_rows = subset.head(25)
    sample_records = [
        {
            "source_id": str(r["source_id"]),
            "ra": round(float(r["ra"]), 5),
            "dec": round(float(r["dec"]), 5),
            "parallax": round(float(r["parallax"]), 4),
            "parallax_error": round(float(r["parallax_error"]), 4) if np.isfinite(r["parallax_error"]) else None,
            "parallax_over_error": round(float(r["parallax_over_error"]), 2) if np.isfinite(r["parallax_over_error"]) else None,
            "ruwe": round(float(r["ruwe"]), 3) if np.isfinite(r["ruwe"]) else None,
            "visibility_periods_used": int(r["visibility_periods_used"]) if np.isfinite(r["visibility_periods_used"]) else None,
            "phot_g_mean_mag": round(float(r["phot_g_mean_mag"]), 3) if np.isfinite(r["phot_g_mean_mag"]) else None,
            "bp_rp": round(float(r["bp_rp"]), 3) if np.isfinite(r["bp_rp"]) else None,
            "distance_pc": round(float(r["distance_pc"]), 2),
            "distance_error_pc": round(float(r["distance_error_pc"]), 2) if np.isfinite(r["distance_error_pc"]) else None,
            "quality": str(r["quality"]),
            "x": round(float(r["x"]), 2),
            "y": round(float(r["y"]), 2),
            "z": round(float(r["z"]), 2),
        }
        for _, r in sample_rows.iterrows()
    ]

    return {
        "mode": mode,
        "reference_frame": "ICRS",
        "reference_epoch": "J2016.0",
        "total_catalog_stars": len(df),
        "summary": summary,
        "quality_counts": {
            "high": int((subset["quality"] == "high").sum()),
            "medium": int((subset["quality"] == "medium").sum()),
            "low": int((subset["quality"] == "low").sum()),
        },
        "sample": sample_records,
        "selected_star": single_star_conversion_details(selected_row),
    }


@app.post("/api/pipeline")
def run_pipeline(req: PipelineRequest):
    """
    Execute the complete 3D -> 2D mathematical pipeline explicitly in NumPy:
      1. Gaia DR3 (ra, dec, parallax) -> 3D Cartesian (x, y, z) -> homogeneous (x, y, z, 1)
      2. Model transform (S, R, T) with origin or centroid pivot
      3. World-to-camera viewing matrix
      4. Orthographic & Perspective projection, clipping, and viewport mapping
      5. Full step-by-step Math Trace for the selected star
    """
    if req.mode == "demo":
        subset = get_demo_df().copy()
    else:
        df = get_gaia_df()
        subset = select_subset(
            df,
            mode=req.mode,
            min_poe=req.min_poe,
            max_ruwe=req.max_ruwe,
            max_distance_pc=req.max_distance_pc,
            working_limit=req.working_limit,
        )
    orig_icrs_xyz, ids, mags, qualities = get_dataset_arrays(subset)
    orig_xyz, sun_xyz, galactic_center_xyz = convert_frame_coordinates(orig_icrs_xyz, frame=req.frame)
    summary = compute_spatial_summary(orig_xyz)
    centroid_tuple = tuple(summary["centroid"])  # type: ignore[arg-type]

    orig_h = points_to_homogeneous(orig_xyz)

    # Stage 4-5: Model transformations
    model_info = build_model_transform(
        scale=req.scale,
        rotate_deg=req.rotate_deg,
        translate=req.translate,
        order=req.order,
        pivot_mode=req.pivot_mode,
        centroid=centroid_tuple,
    )
    trans_h = apply_matrix(model_info["composite"], orig_h)  # type: ignore[arg-type]
    trans_xyz = trans_h[:, :3]
    trans_summary = compute_spatial_summary(trans_xyz)

    # Default camera placed cleanly looking at the star cloud centroid
    radius = max(float(trans_summary["radius"]), 50.0)
    cx, cy, cz = trans_summary["centroid"]  # type: ignore[misc]
    default_eye = (cx + radius * 1.4, cy - radius * 1.6, cz + radius * 0.6)
    eye = req.camera_eye if req.camera_eye is not None else default_eye
    target = req.camera_target if req.camera_target is not None else (cx, cy, cz)

    # Stage 6: World-to-camera transformation
    cam_info = build_view_matrix(eye=eye, target=target, up_hint=req.camera_up)
    cam_h = apply_matrix(cam_info["view_matrix"], trans_h)  # type: ignore[arg-type]

    # Stage 7-9: Projection, clipping, viewport
    # Ensure far plane automatically covers the star cloud from the current camera distance
    cam_dist = float(np.linalg.norm(np.array(eye, dtype=np.float64) - np.array(target, dtype=np.float64)))
    auto_far = max(req.far, cam_dist + radius * 2.5, req.near + 100.0)
    safe_far = auto_far
    proj_info = project_camera_points(
        cam_h,
        focal_length=req.focal_length,
        near=req.near,
        far=safe_far,
        ortho_half_size=req.ortho_half_size,
        viewport_width=req.viewport_width,
        viewport_height=req.viewport_height,
    )

    # Selected star Math Trace
    if req.selected_star_id and req.selected_star_id in ids:
        sel_idx = ids.index(req.selected_star_id)
    else:
        sel_idx = 0

    star_trace_model = trace_star_model_stages(orig_h[sel_idx], model_info)
    selected_row = subset.iloc[sel_idx]

    return {
        "mode": req.mode,
        "frame": req.frame,
        "sun_xyz": sun_xyz,
        "galactic_center_xyz": galactic_center_xyz,
        "count": len(ids),
        "ids": ids,
        "names": ids if req.mode == "demo" else [],
        "notes": subset["note"].tolist() if (req.mode == "demo" and "note" in subset.columns) else [],
        "true_xyz": (
            subset[["true_x", "true_y", "true_z"]].to_numpy(dtype=np.float64).tolist()
            if (req.mode == "demo" and "true_x" in subset.columns)
            else []
        ),
        "magnitudes": mags,
        "bp_rp": [float(v) if np.isfinite(v) else 0.82 for v in subset["bp_rp"].to_numpy()],
        "qualities": qualities,
        "distances_pc": [float(v) for v in subset["distance_pc"].to_numpy()],
        "original_xyz": orig_xyz.tolist(),
        "transformed_xyz": trans_xyz.tolist(),
        "camera_xyz": cam_h[:, :3].tolist(),
        "summary_original": summary,
        "summary_transformed": trans_summary,
        "transforms": {
            "order_applied": model_info["order_applied"],
            "pivot_mode": model_info["pivot_mode"],
            "centroid": model_info["centroid"],
            "formula": model_info["formula"],
            "rotation_formula": model_info["rotation_formula"],
            "scaling_formula": model_info["scaling_formula"],
            "matrices": model_info["matrices_json"],
        },
        "camera": {
            "eye": cam_info["eye"],
            "target": cam_info["target"],
            "up_hint": cam_info["up_hint"],
            "forward": cam_info["forward"],
            "basis": cam_info["basis"],
            "view_matrix": cam_info["view_matrix_json"],
            "R_view": cam_info["R_view_json"],
            "T_neg_eye": cam_info["T_neg_eye_json"],
            "sign_convention": cam_info["sign_convention"],
        },
        "projection": proj_info,
        "selected_star": {
            "index": sel_idx,
            "source_id": ids[sel_idx],
            "conversion": single_star_conversion_details(selected_row),
            "trace": {
                "original": star_trace_model["original"],
                "after_scaling": star_trace_model["after_scaling"],
                "after_rotation": star_trace_model["after_rotation"],
                "after_translation": star_trace_model["after_translation"],
                "final_world": star_trace_model["final_world"],
                "camera_coordinates": [float(v) for v in cam_h[sel_idx]],
                "ortho_projected_2d": proj_info["orthographic"]["raw_xy"][sel_idx],
                "ortho_ndc": proj_info["orthographic"]["ndc_xy"][sel_idx],
                "ortho_screen_px": proj_info["orthographic"]["screen_px"][sel_idx],
                "ortho_clip_status": proj_info["orthographic"]["clip_status"][sel_idx],
                "persp_projected_2d": proj_info["perspective"]["raw_xy"][sel_idx],
                "persp_ndc": proj_info["perspective"]["ndc_xy"][sel_idx],
                "persp_screen_px": proj_info["perspective"]["screen_px"][sel_idx],
                "persp_clip_status": proj_info["perspective"]["clip_status"][sel_idx],
            },
        },
    }


@app.post("/api/linearity")
def check_linearity(req: LinearityRequest):
    """Run the R^3 Cartesian vs R^4 Homogeneous Linearity Checker on two real Gaia stars."""
    df = get_gaia_df()
    subset = select_subset(df, mode=req.mode)
    if len(subset) < 2:
        raise HTTPException(status_code=400, detail="Need at least 2 stars for linearity check.")

    if req.star_a_id and (subset["source_id"] == req.star_a_id).any():
        row_a = subset[subset["source_id"] == req.star_a_id].iloc[0]
    else:
        row_a = subset.iloc[0]

    if req.star_b_id and (subset["source_id"] == req.star_b_id).any():
        row_b = subset[subset["source_id"] == req.star_b_id].iloc[0]
    else:
        row_b = subset.iloc[min(5, len(subset) - 1)]

    result = run_linearity_checker(
        point_a=[float(row_a["x"]), float(row_a["y"]), float(row_a["z"])],
        point_b=[float(row_b["x"]), float(row_b["y"]), float(row_b["z"])],
        scalar_k=req.scalar_k,
        scale=list(req.scale),
        rotate_deg=list(req.rotate_deg),
        translate=list(req.translate),
    )
    result["star_a_id"] = str(row_a["source_id"])
    result["star_b_id"] = str(row_b["source_id"])
    result["available_stars"] = [
        {"source_id": str(r["source_id"]), "distance_pc": round(float(r["distance_pc"]), 1)}
        for _, r in subset.head(25).iterrows()
    ]
    return result


# ---------- Math Lab Applications (Distance/Angle, Cross-Product Triangle, Rotation Check) ----------

class StarPairRequest(BaseModel):
    mode: Literal["demo", "hero", "working", "full"] = "demo"
    star_a_id: Optional[str] = None
    star_b_id: Optional[str] = None


class StarTriangleRequest(BaseModel):
    mode: Literal["demo", "hero", "working", "full"] = "demo"
    star_a_id: Optional[str] = None
    star_b_id: Optional[str] = None
    star_c_id: Optional[str] = None


class RotationCheckRequest(BaseModel):
    mode: Literal["demo", "hero", "working", "full"] = "demo"
    star_a_id: Optional[str] = None
    star_b_id: Optional[str] = None
    rotate_deg: Tuple[float, float, float] = (25.0, 40.0, 15.0)


def _get_subset_for_mode(mode: str):
    if mode == "demo":
        return get_demo_df().copy()
    return select_subset(get_gaia_df(), mode=mode)  # type: ignore[arg-type]


def _get_true_xyz_row(row) -> List[float]:
    if "true_x" in row.index and np.isfinite(row["true_x"]):
        return [float(row["true_x"]), float(row["true_y"]), float(row["true_z"])]
    return [float(row["x"]), float(row["y"]), float(row["z"])]


def _pick_row(subset, star_id: Optional[str], fallback_idx: int):
    if star_id and (subset["source_id"] == star_id).any():
        return subset[subset["source_id"] == star_id].iloc[0]
    safe_idx = min(fallback_idx, len(subset) - 1)
    return subset.iloc[safe_idx]


@app.post("/api/math-lab/distance-angle")
def math_lab_distance_angle(req: StarPairRequest):
    """Compute true 3D Euclidean distance and dot-product sky angle between two stars."""
    subset = _get_subset_for_mode(req.mode)
    if len(subset) < 2:
        raise HTTPException(status_code=400, detail="Need at least 2 stars.")
    row_a = _pick_row(subset, req.star_a_id, 2 if req.mode == "demo" else 0)
    row_b = _pick_row(subset, req.star_b_id, 7 if req.mode == "demo" else 1)
    return compute_distance_and_angle(
        _get_true_xyz_row(row_a),
        _get_true_xyz_row(row_b),
        str(row_a["source_id"]),
        str(row_b["source_id"]),
    )


@app.post("/api/math-lab/triangle")
def math_lab_triangle(req: StarTriangleRequest):
    """Compute 3-star constellation triangle area & normal vector via cross product."""
    subset = _get_subset_for_mode(req.mode)
    if len(subset) < 3:
        raise HTTPException(status_code=400, detail="Need at least 3 stars.")
    row_a = _pick_row(subset, req.star_a_id, 2 if req.mode == "demo" else 0)
    row_b = _pick_row(subset, req.star_b_id, 7 if req.mode == "demo" else 1)
    row_c = _pick_row(subset, req.star_c_id, 8 if req.mode == "demo" else 2)
    return compute_triangle_cross_product(
        _get_true_xyz_row(row_a),
        _get_true_xyz_row(row_b),
        _get_true_xyz_row(row_c),
        str(row_a["source_id"]),
        str(row_b["source_id"]),
        str(row_c["source_id"]),
    )


@app.post("/api/math-lab/rotation-check")
def math_lab_rotation_check(req: RotationCheckRequest):
    """Verify det(R) = +1, R^T R = I, and exact distance preservation under rotation."""
    subset = _get_subset_for_mode(req.mode)
    if len(subset) < 2:
        raise HTTPException(status_code=400, detail="Need at least 2 stars.")
    row_a = _pick_row(subset, req.star_a_id, 2 if req.mode == "demo" else 0)
    row_b = _pick_row(subset, req.star_b_id, 7 if req.mode == "demo" else 1)
    return compute_rotation_invariance(
        _get_true_xyz_row(row_a),
        _get_true_xyz_row(row_b),
        str(row_a["source_id"]),
        str(row_b["source_id"]),
        req.rotate_deg,
    )
