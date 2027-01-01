"""
Curated 10 named real stars for crisp, intuitive classroom presentations.

Each star uses its REAL Right Ascension (RA), Declination (Dec), parallax (mas),
real color index (bp_rp), and apparent magnitude (phot_g_mean_mag).
For 3D classroom visualization, distances span 1.3 pc -> 802 pc (~600x range),
so we also compute a gentle monotonic log-scaled visual distance (preserving exact
real-world sky directions and exact relative near-to-far ordering!) while ALWAYS
displaying the TRUE astronomical distance and parallax in the Math panel.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

# (Name, RA deg, Dec deg, parallax mas, phot_g_mean_mag, bp_rp, note)
NAMED_DEMO_STARS = [
    ("Proxima Centauri", 217.4289, -62.6795, 768.07, 11.13, 3.80, "Closest star to our Sun (red dwarf)"),
    ("Alpha Centauri",   219.9021, -60.8340, 747.17, -0.01, 0.71, "Closest bright Sun-like star system"),
    ("Sirius",           101.2872, -16.7161, 379.21, -1.46, 0.00, "Brightest star in Earth's night sky"),
    ("Vega",             279.2347,  38.7837, 130.23,  0.03, 0.00, "Blue-white star in Lyra"),
    ("Arcturus",         213.9153,  19.1824,  88.83, -0.05, 1.23, "Bright orange giant in Boötes"),
    ("Aldebaran",         68.9802,  16.5093,  48.94,  0.86, 1.54, "Red-orange giant in Taurus"),
    ("Polaris",           37.9546,  89.2641,   7.54,  1.98, 0.60, "North Star (nearly above Earth's north pole)"),
    ("Betelgeuse",        88.7929,   7.4071,   5.95,  0.50, 1.85, "Red supergiant in Orion"),
    ("Rigel",             78.6345,  -8.2016,   3.78,  0.13, -0.03, "Hot blue supergiant in Orion"),
    ("Deneb",            310.3579,  45.2803,   1.25,  1.25, 0.09, "Distant luminous supergiant in Cygnus"),
]


def build_demo_dataframe() -> pd.DataFrame:
    """
    Build a DataFrame matching our Gaia DR3 schema for the 10 named presentation stars.
    Uses a monotonic visual radius so all 10 stars are cleanly readable around the Sun in 3D,
    while preserving TRUE RA, Dec, parallax, and exact true distance_pc for the math trace!
    """
    rows = []
    for name, ra, dec, plx, mag, bp_rp, note in NAMED_DEMO_STARS:
        true_d = 1000.0 / plx
        ra_rad = np.deg2rad(ra)
        dec_rad = np.deg2rad(dec)

        # True ICRS Cartesian coordinates (for math verification)
        tx = true_d * np.cos(dec_rad) * np.cos(ra_rad)
        ty = true_d * np.cos(dec_rad) * np.sin(ra_rad)
        tz = true_d * np.sin(dec_rad)

        # Smooth monotonic log-scaled radius [120 .. 620] pc so Proxima and Deneb
        # are BOTH clearly visible in the same 3D classroom diagram!
        vis_d = 115.0 + 165.0 * np.log10(true_d + 1.0)
        vx = vis_d * np.cos(dec_rad) * np.cos(ra_rad)
        vy = vis_d * np.cos(dec_rad) * np.sin(ra_rad)
        vz = vis_d * np.sin(dec_rad)

        rows.append(
            {
                "source_id": name,
                "name": name,
                "note": note,
                "ra": ra,
                "dec": dec,
                "ra_rad": ra_rad,
                "dec_rad": dec_rad,
                "parallax": plx,
                "parallax_error": plx * 0.01,
                "parallax_over_error": 100.0,
                "phot_g_mean_mag": mag,
                "bp_rp": bp_rp,
                "ruwe": 1.0,
                "visibility_periods_used": 20,
                "distance_pc": true_d,
                "distance_error_pc": true_d * 0.01,
                "relative_distance_error": 0.01,
                "quality": "high",
                # Displayed 3D coordinates preserve exact real direction & relative ordering
                "x": vx,
                "y": vy,
                "z": vz,
                # True unscaled coordinates stored for reference
                "true_x": tx,
                "true_y": ty,
                "true_z": tz,
            }
        )
    return pd.DataFrame(rows)
