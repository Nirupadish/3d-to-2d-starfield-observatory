import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/**
 * Generates a soft radial glowing star texture so stars look like real space lights
 * instead of flat square WebGL pixels.
 */
function createStarGlowTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
  grad.addColorStop(0.22, "rgba(235, 246, 255, 0.92)");
  grad.addColorStop(0.5, "rgba(130, 190, 255, 0.35)");
  grad.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Generates an ultra-sharp, mipmap-free floating name label sprite for classroom projectors.
 */
function createTextLabelSprite(text, color = "#ffffff", fontSize = 64) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif`;
  ctx.font = font;
  const metrics = ctx.measureText(text);
  const padX = 28;
  const padY = 18;
  const w = Math.ceil(metrics.width + padX * 2);
  const h = Math.ceil(fontSize + padY * 2);
  canvas.width = w;
  canvas.height = h;

  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  // Crisp dark rounded pill backing with subtle border
  const r = 18;
  ctx.fillStyle = "rgba(4, 8, 18, 0.88)";
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(w - r, 0);
  ctx.quadraticCurveTo(w, 0, w, r);
  ctx.lineTo(w, h - r);
  ctx.quadraticCurveTo(w, h, w - r, h);
  ctx.lineTo(r, h);
  ctx.quadraticCurveTo(0, h, 0, h - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = color === "#ffc857" ? "rgba(255, 200, 87, 0.85)" : "rgba(180, 205, 245, 0.45)";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 10;
  // Scale down from high-res canvas so pixels stay razor-sharp in 3D space
  const scale = 0.28;
  sprite.scale.set(w * scale, h * scale, 1);
  return sprite;
}

/**
 * Maps Gaia DR3 real color index (bp_rp) to true approximate blackbody star RGB [0..1].
 * Hot blue-white (bp_rp <= 0.3) -> White-yellow (0.8, Sun-like) -> Orange (1.5) -> Red dwarf (>= 2.5)
 */
function bpRpToRgb01(bpRp) {
  const b = Number.isFinite(bpRp) ? Math.max(-0.3, Math.min(3.0, bpRp)) : 0.82;
  if (b < 0.5) {
    const k = (b + 0.3) / 0.8;
    return [(155 + 95 * k) / 255, (190 + 58 * k) / 255, 1.0];
  }
  if (b < 1.2) {
    const k = (b - 0.5) / 0.7;
    return [1.0, (248 - 22 * k) / 255, (255 - 85 * k) / 255];
  }
  const k = Math.min(1, (b - 1.2) / 1.5);
  return [1.0, (226 - 98 * k) / 255, (170 - 110 * k) / 255];
}

/**
 * Intuitive star depth color: Near = bright orange (#ff8a24) -> Far = pure white (#f5f8ff).
 */
function depthToStarRgb(t) {
  const c = Math.max(0, Math.min(1, t));
  if (c < 0.5) {
    const k = c * 2;
    return [
      1.0,
      (138 + (208 - 138) * k) / 255,
      (36 + (148 - 36) * k) / 255,
    ];
  }
  const k = (c - 0.5) * 2;
  return [
    (255 - 10 * k) / 255,
    (208 + (248 - 208) * k) / 255,
    (148 + (255 - 148) * k) / 255,
  ];
}

/**
 * Deep-space Three.js starfield renderer showing:
 * - Glowing real Gaia stars (positions computed strictly by Python + NumPy)
 * - Subtle distant background dust stars for cosmic depth
 * - Visible Observer / Telescope beacon + translucent viewing cone right between the stars
 * - Sight-line connecting the Observer to the tracked golden star
 */
export default function StarCanvas3D({
  transformedPoints = [],
  depthNorm = [],
  bpRp = [],
  names = [],
  colorMode = "depth",
  selectedIndex = 0,
  hoveredIndex = null,
  centroid = [0, 0, 0],
  sunPos = [0, 0, 0],
  galacticCenterPos = null,
  cameraInfo = null,
  focalLength = 1.8,
  overlay = null,
  height = 460,
}) {
  const containerRef = useRef(null);
  const stateRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#02040a");

    const viewCam = new THREE.PerspectiveCamera(48, width / height, 1, 80000);
    viewCam.position.set(1400, -1400, 900);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(viewCam, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    const starTexture = createStarGlowTexture();

    // Subtle distant ambient starfield shell so the scene feels like deep space
    const bgCount = 600;
    const bgPos = new Float32Array(bgCount * 3);
    for (let i = 0; i < bgCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 18000 + Math.random() * 8000;
      bgPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      bgPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      bgPos[i * 3 + 2] = r * Math.cos(phi);
    }
    const bgGeo = new THREE.BufferGeometry();
    bgGeo.setAttribute("position", new THREE.BufferAttribute(bgPos, 3));
    const bgMat = new THREE.PointsMaterial({
      color: 0xaec8f5,
      size: 65,
      map: starTexture,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    scene.add(new THREE.Points(bgGeo, bgMat));

    const contentGroup = new THREE.Group();
    scene.add(contentGroup);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, viewCam);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      viewCam.aspect = w / height;
      viewCam.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener("resize", onResize);

    stateRef.current = { scene, viewCam, controls, contentGroup, starTexture, hasFitted: false };

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      starTexture.dispose();
      renderer.dispose();
    };
  }, [height]);

  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    const { contentGroup, viewCam, controls, starTexture } = st;

    while (contentGroup.children.length > 0) {
      const child = contentGroup.children[0];
      contentGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
    }

    // Real Gaia stars as soft glowing sprites
    if (transformedPoints.length > 0) {
      const positions = new Float32Array(transformedPoints.length * 3);
      const colors = new Float32Array(transformedPoints.length * 3);

      for (let i = 0; i < transformedPoints.length; i++) {
        positions[i * 3] = transformedPoints[i][0];
        positions[i * 3 + 1] = transformedPoints[i][1];
        positions[i * 3 + 2] = transformedPoints[i][2];
        const [r, g, b] =
          colorMode === "real"
            ? bpRpToRgb01(bpRp[i])
            : depthToStarRgb(depthNorm[i] ?? 0.5);
        colors[i * 3] = r;
        colors[i * 3 + 1] = g;
        colors[i * 3 + 2] = b;
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));

      const mat = new THREE.PointsMaterial({
        size: transformedPoints.length > 2000 ? 22 : transformedPoints.length > 100 ? 34 : 58,
        map: starTexture,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      contentGroup.add(new THREE.Points(geom, mat));

      // Floating name labels in 3D when viewing the named Class Demo stars
      if (names && names.length === transformedPoints.length) {
        for (let i = 0; i < transformedPoints.length; i++) {
          const nm = names[i];
          if (!nm) continue;
          const isSel = i === selectedIndex;
          const lbl = createTextLabelSprite(nm, isSel ? "#ffc857" : "#f5f8ff", isSel ? 70 : 62);
          lbl.position.set(
            transformedPoints[i][0],
            transformedPoints[i][1],
            transformedPoints[i][2] + 42
          );
          contentGroup.add(lbl);
        }
      }
    }

    // Glowing red Sun at its REAL position in the active frame
    // (0, 0, 0) in ICRS, or (-8122, 0, 20.8) pc in Milky Way Galactocentric!
    const sx = sunPos?.[0] ?? 0;
    const sy = sunPos?.[1] ?? 0;
    const sz = sunPos?.[2] ?? 0;
    const sunGeo = new THREE.SphereGeometry(32, 20, 20);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.position.set(sx, sy, sz);
    contentGroup.add(sunMesh);

    const sunHaloMat = new THREE.SpriteMaterial({
      map: starTexture,
      color: 0xff453a,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sunHalo = new THREE.Sprite(sunHaloMat);
    sunHalo.scale.set(170, 170, 1);
    sunHalo.position.set(sx, sy, sz);
    contentGroup.add(sunHalo);

    const sunLbl = createTextLabelSprite("SUN", "#ff857d", 68);
    sunLbl.position.set(sx, sy, sz + 58);
    contentGroup.add(sunLbl);

    // Optional Sagittarius A* (Galactic Center) marker & line to our Sun in Milky Way mode
    if (galacticCenterPos && galacticCenterPos.length === 3) {
      const gcVec = new THREE.Vector3(...galacticCenterPos);
      const sunVec = new THREE.Vector3(sx, sy, sz);
      const gcGeo = new THREE.SphereGeometry(95, 20, 20);
      const gcMat = new THREE.MeshBasicMaterial({ color: 0xc084fc });
      const gcMesh = new THREE.Mesh(gcGeo, gcMat);
      gcMesh.position.copy(gcVec);
      contentGroup.add(gcMesh);

      const gcHaloMat = new THREE.SpriteMaterial({
        map: starTexture,
        color: 0xc084fc,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const gcHalo = new THREE.Sprite(gcHaloMat);
      gcHalo.scale.set(600, 600, 1);
      gcHalo.position.copy(gcVec);
      contentGroup.add(gcHalo);

      const distLineGeo = new THREE.BufferGeometry().setFromPoints([gcVec, sunVec]);
      const distLineMat = new THREE.LineBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.45,
      });
      contentGroup.add(new THREE.Line(distLineGeo, distLineMat));
    }

    // Observer / Telescope beacon + translucent viewing cone
    let eyeVec = null;
    if (cameraInfo && cameraInfo.eye && cameraInfo.target && cameraInfo.basis) {
      eyeVec = new THREE.Vector3(...cameraInfo.eye);
      const targetVec = new THREE.Vector3(...cameraInfo.target);
      const fwd = new THREE.Vector3(...cameraInfo.forward).normalize();
      const up = new THREE.Vector3(...cameraInfo.basis.v_up).normalize();
      const right = new THREE.Vector3(...cameraInfo.basis.u_right).normalize();

      // Glowing emerald observer marker
      const eyeCoreGeo = new THREE.SphereGeometry(22, 16, 16);
      const eyeCoreMat = new THREE.MeshBasicMaterial({ color: 0x3fb950 });
      const eyeCore = new THREE.Mesh(eyeCoreGeo, eyeCoreMat);
      eyeCore.position.copy(eyeVec);
      contentGroup.add(eyeCore);

      const eyeRingGeo = new THREE.RingGeometry(30, 38, 32);
      const eyeRingMat = new THREE.MeshBasicMaterial({
        color: 0x3fb950,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      });
      const eyeRing = new THREE.Mesh(eyeRingGeo, eyeRingMat);
      eyeRing.position.copy(eyeVec);
      eyeRing.lookAt(targetVec);
      contentGroup.add(eyeRing);

      // Center sight-line from observer forward
      const coneLen = Math.min(Math.max(eyeVec.distanceTo(targetVec), 380), 900);
      const endCenter = eyeVec.clone().add(fwd.clone().multiplyScalar(coneLen));
      const sightGeo = new THREE.BufferGeometry().setFromPoints([eyeVec, endCenter]);
      const sightMat = new THREE.LineBasicMaterial({
        color: 0x3fb950,
        transparent: true,
        opacity: 0.55,
      });
      contentGroup.add(new THREE.Line(sightGeo, sightMat));

      // Translucent rectangular viewing frustum showing where the observer is looking
      const halfH = coneLen / Math.max(focalLength, 0.5) * 0.55;
      const halfW = halfH * 1.25;
      const c1 = endCenter.clone().add(right.clone().multiplyScalar(-halfW)).add(up.clone().multiplyScalar(halfH));
      const c2 = endCenter.clone().add(right.clone().multiplyScalar(halfW)).add(up.clone().multiplyScalar(halfH));
      const c3 = endCenter.clone().add(right.clone().multiplyScalar(halfW)).add(up.clone().multiplyScalar(-halfH));
      const c4 = endCenter.clone().add(right.clone().multiplyScalar(-halfW)).add(up.clone().multiplyScalar(-halfH));

      const frustumPts = [
        eyeVec, c1, eyeVec, c2, eyeVec, c3, eyeVec, c4,
        c1, c2, c2, c3, c3, c4, c4, c1,
      ];
      const fGeo = new THREE.BufferGeometry().setFromPoints(frustumPts);
      const fMat = new THREE.LineBasicMaterial({
        color: 0x3fb950,
        transparent: true,
        opacity: 0.35,
      });
      contentGroup.add(new THREE.LineSegments(fGeo, fMat));
    }

    // Highlight hovered star linked from 2D sky view
    if (hoveredIndex !== null && hoveredIndex !== selectedIndex && transformedPoints[hoveredIndex]) {
      const hp = transformedPoints[hoveredIndex];
      const hGeo = new THREE.SphereGeometry(20, 12, 12);
      const hMat = new THREE.MeshBasicMaterial({ color: 0x38f2ff, wireframe: true });
      const hMesh = new THREE.Mesh(hGeo, hMat);
      hMesh.position.set(hp[0], hp[1], hp[2]);
      contentGroup.add(hMesh);
    }

    // Highlight tracked golden star + sight-line straight from the Observer to it
    const selPt = transformedPoints[selectedIndex];
    if (selPt) {
      const selVec = new THREE.Vector3(selPt[0], selPt[1], selPt[2]);
      const sGeo = new THREE.SphereGeometry(22, 16, 16);
      const sMat = new THREE.MeshBasicMaterial({ color: 0xffc857 });
      const sMesh = new THREE.Mesh(sGeo, sMat);
      sMesh.position.copy(selVec);
      contentGroup.add(sMesh);

      if (eyeVec) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([eyeVec, selVec]);
        const lineMat = new THREE.LineBasicMaterial({
          color: 0xffc857,
          transparent: true,
          opacity: 0.65,
        });
        contentGroup.add(new THREE.Line(lineGeo, lineMat));
      }
    }

    // Optional Math Lab 3D geometry overlays (ONLY drawn when Math Lab tool is active)
    if (overlay && transformedPoints.length > 0) {
      if (
        overlay.type === "pair" &&
        Number.isInteger(overlay.idxA) &&
        Number.isInteger(overlay.idxB) &&
        transformedPoints[overlay.idxA] &&
        transformedPoints[overlay.idxB]
      ) {
        const pA = new THREE.Vector3(...transformedPoints[overlay.idxA]);
        const pB = new THREE.Vector3(...transformedPoints[overlay.idxB]);
        const pairGeo = new THREE.BufferGeometry().setFromPoints([pA, pB]);
        const pairMat = new THREE.LineBasicMaterial({
          color: 0x38f2ff,
          transparent: true,
          opacity: 0.95,
        });
        contentGroup.add(new THREE.Line(pairGeo, pairMat));

        // Highlight both endpoints with crisp cyan rings
        for (const p of [pA, pB]) {
          const ringGeo = new THREE.SphereGeometry(20, 14, 14);
          const ringMat = new THREE.MeshBasicMaterial({
            color: 0x38f2ff,
            wireframe: true,
          });
          const m = new THREE.Mesh(ringGeo, ringMat);
          m.position.copy(p);
          contentGroup.add(m);
        }
      }

      if (
        overlay.type === "triangle" &&
        Number.isInteger(overlay.idxA) &&
        Number.isInteger(overlay.idxB) &&
        Number.isInteger(overlay.idxC) &&
        transformedPoints[overlay.idxA] &&
        transformedPoints[overlay.idxB] &&
        transformedPoints[overlay.idxC]
      ) {
        const pA = new THREE.Vector3(...transformedPoints[overlay.idxA]);
        const pB = new THREE.Vector3(...transformedPoints[overlay.idxB]);
        const pC = new THREE.Vector3(...transformedPoints[overlay.idxC]);

        // Translucent amber triangle face
        const faceGeo = new THREE.BufferGeometry().setFromPoints([pA, pB, pC]);
        faceGeo.computeVertexNormals();
        const faceMat = new THREE.MeshBasicMaterial({
          color: 0xf5a623,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        contentGroup.add(new THREE.Mesh(faceGeo, faceMat));

        // Crisp glowing triangle edges
        const edgeGeo = new THREE.BufferGeometry().setFromPoints([pA, pB, pC, pA]);
        const edgeMat = new THREE.LineBasicMaterial({
          color: 0xffcf70,
          transparent: true,
          opacity: 0.95,
        });
        contentGroup.add(new THREE.Line(edgeGeo, edgeMat));

        // Perpendicular cross-product normal vector arrow from triangle centroid
        const u = pB.clone().sub(pA);
        const v = pC.clone().sub(pA);
        const normal = new THREE.Vector3().crossVectors(u, v);
        if (normal.length() > 1e-6) {
          normal.normalize();
          const triCenter = pA.clone().add(pB).add(pC).divideScalar(3);
          const arrowLen = 190;
          const arrow = new THREE.ArrowHelper(normal, triCenter, arrowLen, 0x69f0ae, 34, 18);
          contentGroup.add(arrow);
        }
      }
    }

    if (!st.hasFitted && transformedPoints.length > 0) {
      const c = new THREE.Vector3(...centroid);
      controls.target.copy(c);
      viewCam.position.set(c.x + 1300, c.y - 1200, c.z + 750);
      controls.update();
      st.hasFitted = true;
    }
  }, [transformedPoints, depthNorm, bpRp, names, colorMode, selectedIndex, hoveredIndex, centroid, sunPos, galacticCenterPos, cameraInfo, focalLength, overlay]);

  return (
    <div className="canvas3d-wrap" style={{ height }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}
