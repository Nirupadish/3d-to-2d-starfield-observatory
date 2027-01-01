# 3D → 2D Starfield Observatory

**Live Demo:** [https://3d-to-2d-starfield-observatory.vercel.app](https://3d-to-2d-starfield-observatory.vercel.app)

An interactive space visualization and linear algebra project demonstrating how **3D astronomical star coordinates** are transformed and projected onto a **2D sky plane** using explicit **Python + NumPy** mathematics.

## Key Features

- **Cinematic 3D Deep-Space Landing Page** — 60fps moving 3D starfield with warp transition into the live observatory.
- **Class Demo (10 Named Stars)** — Famous real stars (*Proxima Centauri, Alpha Centauri, Sirius, Vega, Arcturus, Aldebaran, Polaris, Betelgeuse, Rigel, Deneb*) placed around the red **Sun** in their real sky directions with crisp 3D & 2D labels.
- **Real Gaia DR3 Dataset Support** — Pre-loaded with 10,000 real stars (`gaia_dr3_stars.csv`, ICRS J2016.0) with real temperature colors (`bp_rp`), apparent brightness (`phot_g_mean_mag`), and custom **Upload CSV** support (`ra`, `dec`, `parallax`).
- **Movable Observer & Coordinate Frames** — Place the observer *Outside Cluster*, *Between Stars*, at the *Side Edge*, or *From Sun (Origin)*; toggle between **Sun = (0,0,0)** *(ICRS)* and **Milky Way** *(Galactocentric, Sgr A\* at `(0,0,0)` and Sun at `(-8122, 0, +20.8) pc`)*.
- **Full-Screen Focus Views** — Switch seamlessly between **`Both`**, **`3D Full`**, and **`2D Full`** views.
- **Presentation-Ready 4-Step Math Walkthrough** — Live calculation trace for the tracked star (*Raw Star Data → 3D Cartesian → Observer View `V × P` → Perspective / Orthographic 2D Projection*).
- **Interactive `✦ Math Lab` (5 Applications):**
  1. **Distance & Angle** — True 3D Euclidean distance (`pc` / `ly`) & dot-product angular separation with live 3D/2D cyan line.
  2. **Parallax Orbit** — Animated Earth-orbit baseline showing close stars shift against distant stars.
  3. **3-Star Triangle** — Cross-product area, side lengths, & unit normal vector arrow in 3D.
  4. **Persp vs Ortho** — Side-by-side dual 2D sky view comparing both projections simultaneously.
  5. **Rotation Check** — Live 3×3 matrix verifying `det(R) = +1`, `RᵀR = I`, and exact distance preservation.

## Tech Stack

- **Math Engine & API:** Python, NumPy, Pandas, FastAPI, Uvicorn
- **Frontend:** React, Vite, Three.js (display-only 3D rendering), HTML5 2D Canvas (crisp 2D sky projection & landing starfield)

## Project Structure

```text
├── backend/
│   ├── main.py                       # FastAPI endpoints (/api/health, /dataset, /pipeline, /upload, /linearity, /math-lab/*)
│   ├── requirements.txt
│   └── math_engine/
│       ├── coordinates.py            # Gaia DR3 loading, spherical -> Cartesian, ICRS -> Galactocentric
│       ├── demo_stars.py             # 10 named presentation stars (real RA/Dec/parallax/bp_rp)
│       ├── transforms.py             # Explicit 4x4 homogeneous S, Rx, Ry, Rz, T & centroid pivot
│       ├── linearity.py              # R^3 vs R^4 linearity checker
│       ├── camera.py                 # Right-handed camera basis & 4x4 view matrix
│       ├── projection.py             # Orthographic, Perspective, clipping & viewport mapping
│       └── applications.py           # Distance/angle, triangle cross product & rotation invariance
├── frontend/
│   ├── index.html
│   └── src/
│       ├── App.jsx
│       ├── index.css
│       └── components/
│           ├── LandingPage.jsx       # Pure 3D moving deep-space intro
│           ├── StarCanvas3D.jsx      # Three.js deep-space renderer & observer cone
│           ├── ProjectionPlot2D.jsx  # Crisp HTML5 2D telescope sky canvas
│           └── MathLabPanel.jsx      # All 5 interactive Math Lab tools
├── gaia_dr3_stars.csv                # Real Gaia DR3 catalog (10,000 stars)
└── README.md
```

## How to Run Locally

**1. Start the Backend (FastAPI):**
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

**2. Start the Frontend (React + Vite):**
```bash
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser.
