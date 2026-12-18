import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { Box, Eye, Flame, Maximize2, Rotate3d } from 'lucide-react';
import type { EvaluatedRenderItem } from '../../cad/geometryEngine';
import type { PrintabilityAnalysis, PrinterBedProfile } from '../../cad/types';

export type GizmoMode = 'select' | 'translate' | 'rotate';

interface CadViewport3DProps {
  renderItems: EvaluatedRenderItem[];
  overhangGeometry: THREE.BufferGeometry | null;
  showOverhangs: boolean;
  onToggleOverhangs: () => void;
  printer: PrinterBedProfile;
  analysis: PrintabilityAnalysis;
  selectedFeatureIds: string[];
  gizmoMode: GizmoMode;
  snapGridMm: number;
  onSelectFeatures: (ids: string[], additive: boolean) => void;
  onTransformDelta: (
    featureIds: string[],
    delta: { dx: number; dy: number; dz: number; drx: number; dry: number; drz: number }
  ) => void;
}

export function CadViewport3D({
  renderItems,
  overhangGeometry,
  showOverhangs,
  onToggleOverhangs,
  printer,
  analysis,
  selectedFeatureIds,
  gizmoMode,
  snapGridMm,
  onSelectFeatures,
  onTransformDelta,
}: CadViewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [xray, setXray] = useState(false);

  // Refs to imperative Three.js scene objects
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const gizmoAnchorRef = useRef<THREE.Object3D | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);
  const bedGroupRef = useRef<THREE.Group | null>(null);
  const overhangGroupRef = useRef<THREE.Group | null>(null);

  const selectedIdsRef = useRef<string[]>(selectedFeatureIds);
  selectedIdsRef.current = selectedFeatureIds;
  const onSelectRef = useRef(onSelectFeatures);
  onSelectRef.current = onSelectFeatures;
  const onTransformDeltaRef = useRef(onTransformDelta);
  onTransformDeltaRef.current = onTransformDelta;

  const dragStartRef = useRef<{
    pos: THREE.Vector3;
    rot: THREE.Euler;
    featureIds: string[];
  } | null>(null);

  // 1. Initialize Three.js WebGL scene, lights, OrbitControls & TransformControls once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#13110F');
    sceneRef.current = scene;

    const w = Math.max(300, container.clientWidth);
    const h = Math.max(300, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 4000);
    camera.position.set(170, 140, 185);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio three-point workshop lighting
    const hemi = new THREE.HemisphereLight('#FFF7ED', '#292524', 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFFFFF', 1.45);
    keyLight.position.set(180, 280, 160);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 900;
    const d = 220;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#FDE68A', 0.55);
    rimLight.position.set(-160, 120, -180);
    scene.add(rimLight);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.target.set(0, 16, 0);
    orbit.maxPolarAngle = Math.PI * 0.495;
    orbit.minDistance = 20;
    orbit.maxDistance = 1100;
    orbitRef.current = orbit;

    const bedGroup = new THREE.Group();
    const meshGroup = new THREE.Group();
    const overhangGroup = new THREE.Group();
    const gizmoAnchor = new THREE.Object3D();
    scene.add(bedGroup, meshGroup, overhangGroup, gizmoAnchor);
    bedGroupRef.current = bedGroup;
    meshGroupRef.current = meshGroup;
    overhangGroupRef.current = overhangGroup;
    gizmoAnchorRef.current = gizmoAnchor;

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.8);
    scene.add(transform.getHelper());
    transformRef.current = transform;

    transform.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      orbit.enabled = !dragging;
      if (dragging) {
        dragStartRef.current = {
          pos: gizmoAnchor.position.clone(),
          rot: gizmoAnchor.rotation.clone(),
          featureIds: [...selectedIdsRef.current],
        };
      } else if (dragStartRef.current && dragStartRef.current.featureIds.length > 0) {
        const start = dragStartRef.current;
        const dx = Math.round((gizmoAnchor.position.x - start.pos.x) * 100) / 100;
        const dy = Math.round((gizmoAnchor.position.y - start.pos.y) * 100) / 100;
        const dz = Math.round((gizmoAnchor.position.z - start.pos.z) * 100) / 100;
        const drx = Math.round(((gizmoAnchor.rotation.x - start.rot.x) * 180) / Math.PI);
        const dry = Math.round(((gizmoAnchor.rotation.y - start.rot.y) * 180) / Math.PI);
        const drz = Math.round(((gizmoAnchor.rotation.z - start.rot.z) * 180) / Math.PI);
        if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01 || Math.abs(dz) > 0.01 || drx || dry || drz) {
          onTransformDeltaRef.current(start.featureIds, { dx, dy, dz, drx, dry, drz });
        }
        dragStartRef.current = null;
      }
    });

    // Raycast click-to-select (ignoring drag gestures)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      if (transform.dragging) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(meshGroup.children, false);
      if (hits.length > 0) {
        const featureIds = (hits[0].object.userData.featureIds as string[]) || [];
        if (featureIds.length > 0) {
          onSelectRef.current(featureIds, e.shiftKey);
          return;
        }
      }
      if (!e.shiftKey) {
        onSelectRef.current([], false);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const ro = new ResizeObserver(() => {
      const nw = Math.max(240, container.clientWidth);
      const nh = Math.max(240, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      orbit.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transform.dispose();
      orbit.dispose();
      renderer.dispose();
    };
  }, []);

  // 2. Rebuild Layerling Printer Build Plate whenever printer profile or bed-fit changes
  useEffect(() => {
    const bedGroup = bedGroupRef.current;
    if (!bedGroup) return;
    while (bedGroup.children.length > 0) {
      const child = bedGroup.children[0];
      bedGroup.remove(child);
      if ('geometry' in child && child.geometry instanceof THREE.BufferGeometry) {
        child.geometry.dispose();
      }
      if ('material' in child) {
        const mat = (child as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      }
    }

    const bx = printer.bedX;
    const by = printer.bedY;
    const bz = printer.buildZ;

    // Dark PEI textured build plate surface
    const plateGeo = new THREE.PlaneGeometry(bx, by);
    plateGeo.rotateX(-Math.PI / 2);
    const plateMat = new THREE.MeshStandardMaterial({
      color: '#1E1A17',
      roughness: 0.85,
      metalness: 0.15,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.receiveShadow = true;
    plate.position.y = -0.05;
    bedGroup.add(plate);

    // 10mm millimeter engineering grid across the exact printer bed
    const gridLines: number[] = [];
    const halfX = bx / 2;
    const halfY = by / 2;
    for (let x = -Math.floor(halfX / 10) * 10; x <= halfX; x += 10) {
      gridLines.push(x, 0.02, -halfY, x, 0.02, halfY);
    }
    for (let z = -Math.floor(halfY / 10) * 10; z <= halfY; z += 10) {
      gridLines.push(-halfX, 0.02, z, halfX, 0.02, z);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridLines, 3));
    const gridMat = new THREE.LineBasicMaterial({ color: '#3F362E', transparent: true, opacity: 0.85 });
    bedGroup.add(new THREE.LineSegments(gridGeo, gridMat));

    // Bold bed perimeter frame (amber when fitting, red when overflowing!)
    const borderPts = [
      new THREE.Vector3(-halfX, 0.12, -halfY),
      new THREE.Vector3(halfX, 0.12, -halfY),
      new THREE.Vector3(halfX, 0.12, halfY),
      new THREE.Vector3(-halfX, 0.12, halfY),
      new THREE.Vector3(-halfX, 0.12, -halfY),
    ];
    const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
    const borderMat = new THREE.LineBasicMaterial({
      color: analysis.fitsBed ? '#F59E0B' : '#EF4444',
    });
    bedGroup.add(new THREE.Line(borderGeo, borderMat));

    // Subtle vertical build-volume bounding wireframe cage
    const cageGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(bx, bz, by));
    const cageMat = new THREE.LineBasicMaterial({
      color: analysis.fitsBed ? '#57534E' : '#EF4444',
      transparent: true,
      opacity: 0.22,
    });
    const cage = new THREE.LineSegments(cageGeo, cageMat);
    cage.position.y = bz / 2;
    bedGroup.add(cage);

    // X (Red) and Y-Depth (Teal) origin center crosshairs
    const xGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-halfX, 0.08, 0),
      new THREE.Vector3(halfX, 0.08, 0),
    ]);
    bedGroup.add(
      new THREE.Line(xGeo, new THREE.LineBasicMaterial({ color: '#EF4444', transparent: true, opacity: 0.45 }))
    );
    const zGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.08, -halfY),
      new THREE.Vector3(0, 0.08, halfY),
    ]);
    bedGroup.add(
      new THREE.Line(zGeo, new THREE.LineBasicMaterial({ color: '#14B8A6', transparent: true, opacity: 0.45 }))
    );
  }, [printer, analysis.fitsBed]);

  // 3. Rebuild Scene Meshes whenever evaluated CAD items, selection, wireframe, or xray changes
  useEffect(() => {
    const meshGroup = meshGroupRef.current;
    const transform = transformRef.current;
    const gizmoAnchor = gizmoAnchorRef.current;
    if (!meshGroup || !transform || !gizmoAnchor) return;

    while (meshGroup.children.length > 0) {
      const child = meshGroup.children[0];
      meshGroup.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
        // Edge overlays have cloned geometry
        if (child.userData.disposeGeo) child.geometry.dispose();
      }
    }

    const selSet = new Set(selectedFeatureIds);
    const selBox = new THREE.Box3();
    let hasSelBox = false;

    for (const item of renderItems) {
      const isSelected = item.featureIds.some((id) => selSet.has(id));
      const mat = item.isHolePreview
        ? new THREE.MeshStandardMaterial({
            color: '#EF4444',
            transparent: true,
            opacity: isSelected ? 0.42 : 0.28,
            roughness: 0.4,
            depthWrite: false,
          })
        : new THREE.MeshStandardMaterial({
            color: item.color,
            roughness: 0.42,
            metalness: 0.12,
            wireframe,
            transparent: xray,
            opacity: xray ? 0.42 : 1,
            emissive: isSelected ? new THREE.Color('#B45309') : new THREE.Color('#000000'),
            emissiveIntensity: isSelected ? 0.25 : 0,
          });

      const mesh = new THREE.Mesh(item.geometry, mat);
      mesh.castShadow = !item.isHolePreview;
      mesh.receiveShadow = !item.isHolePreview;
      mesh.userData = { featureIds: item.featureIds, label: item.label };
      meshGroup.add(mesh);

      // Subtle CAD edge lines on selected parts or holes
      if (isSelected || item.isHolePreview) {
        const edgesGeo = new THREE.EdgesGeometry(item.geometry, 26);
        const edgesMat = new THREE.LineBasicMaterial({
          color: item.isHolePreview ? '#FCA5A5' : '#FBBF24',
          transparent: true,
          opacity: isSelected ? 0.9 : 0.55,
        });
        const lines = new THREE.LineSegments(edgesGeo, edgesMat);
        lines.userData = { disposeGeo: true };
        meshGroup.add(lines);
      }

      if (isSelected) {
        item.geometry.computeBoundingBox();
        if (item.geometry.boundingBox) {
          selBox.union(item.geometry.boundingBox);
          hasSelBox = true;
        }
      }
    }

    // Attach TransformControls gizmo to selection center when Move or Rotate mode is active
    if (hasSelBox && gizmoMode !== 'select') {
      const center = new THREE.Vector3();
      selBox.getCenter(center);
      gizmoAnchor.position.copy(center);
      gizmoAnchor.rotation.set(0, 0, 0);
      transform.setMode(gizmoMode);
      transform.setTranslationSnap(snapGridMm > 0 ? snapGridMm : null);
      transform.setRotationSnap((15 * Math.PI) / 180);
      transform.attach(gizmoAnchor);
    } else {
      transform.detach();
    }
  }, [renderItems, selectedFeatureIds, gizmoMode, snapGridMm, wireframe, xray]);

  // 4. Rebuild Layerling Overhang Heatmap Overlay Mesh
  useEffect(() => {
    const group = overhangGroupRef.current;
    if (!group) return;
    while (group.children.length > 0) {
      const c = group.children[0];
      group.remove(c);
      if (c instanceof THREE.Mesh) {
        if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
        else c.material.dispose();
      }
    }
    if (showOverhangs && overhangGeometry) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#EF4444',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      });
      const overlay = new THREE.Mesh(overhangGeometry, mat);
      group.add(overlay);
    }
  }, [showOverhangs, overhangGeometry]);

  // Tinkercad-style Camera Presets
  const setCameraPreset = (preset: 'iso' | 'top' | 'front' | 'right' | 'fit') => {
    const cam = cameraRef.current;
    const orbit = orbitRef.current;
    if (!cam || !orbit) return;
    const maxDim = Math.max(90, ...analysis.sizeMm, printer.bedX * 0.45);
    const cx = (analysis.boundsMin[0] + analysis.boundsMax[0]) / 2 || 0;
    const cy = Math.max(10, (analysis.boundsMin[2] + analysis.boundsMax[2]) / 2 || 15);
    const cz = (analysis.boundsMin[1] + analysis.boundsMax[1]) / 2 || 0;

    if (preset === 'fit' || preset === 'iso') {
      orbit.target.set(cx, cy, cz);
      cam.position.set(cx + maxDim * 1.15, cy + maxDim * 0.95, cz + maxDim * 1.25);
    } else if (preset === 'top') {
      orbit.target.set(cx, 0, cz);
      cam.position.set(cx, maxDim * 1.9, cz + 0.01);
    } else if (preset === 'front') {
      orbit.target.set(cx, cy, cz);
      cam.position.set(cx, cy, cz + maxDim * 1.8);
    } else if (preset === 'right') {
      orbit.target.set(cx, cy, cz);
      cam.position.set(cx + maxDim * 1.8, cy, cz);
    }
    orbit.update();
  };

  return (
    <div className="relative h-full w-full min-h-[460px] overflow-hidden rounded-2xl border border-[#3E352E] bg-[#13110F]">
      {/* WebGL Mount */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Top-Left Tinkercad ViewCube Camera Presets */}
      <div className="pointer-events-auto absolute left-3 top-3 flex flex-wrap items-center gap-1 rounded-xl border border-white/15 bg-[#1A1614]/90 p-1 backdrop-blur-xs">
        {(
          [
            { id: 'iso', label: 'Iso' },
            { id: 'top', label: 'Top' },
            { id: 'front', label: 'Front' },
            { id: 'right', label: 'Right' },
            { id: 'fit', label: 'Fit' },
          ] as const
        ).map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => setCameraPreset(v.id)}
            className="rounded-lg px-2 py-1 font-mono-tech text-[10px] font-bold text-stone-200 hover:bg-amber-500 hover:text-stone-950 transition-colors cursor-pointer"
          >
            {v.label}
          </button>
        ))}
      </div>

      {/* Top-Right Display Toggles (Overhang Check, X-Ray, Wireframe) */}
      <div className="pointer-events-auto absolute right-3 top-3 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleOverhangs}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold backdrop-blur-xs transition-colors cursor-pointer ${
            showOverhangs
              ? 'border-red-500 bg-red-600 text-white shadow-sm'
              : 'border-white/15 bg-[#1A1614]/90 text-stone-200 hover:border-red-400'
          }`}
          title="Highlight steep downward overhangs that may need 3D printing supports"
        >
          <Flame className="h-3.5 w-3.5" />
          Overhangs ({analysis.overhangAreaPct.toFixed(1)}%)
        </button>
        <button
          type="button"
          onClick={() => setXray((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold backdrop-blur-xs transition-colors cursor-pointer ${
            xray
              ? 'border-teal-400 bg-teal-600 text-white'
              : 'border-white/15 bg-[#1A1614]/90 text-stone-200 hover:border-teal-400'
          }`}
          title="Toggle X-Ray translucent view to inspect internal bosses & channels"
        >
          <Eye className="h-3.5 w-3.5" />
          X-Ray
        </button>
        <button
          type="button"
          onClick={() => setWireframe((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold backdrop-blur-xs transition-colors cursor-pointer ${
            wireframe
              ? 'border-amber-400 bg-amber-500 text-stone-950'
              : 'border-white/15 bg-[#1A1614]/90 text-stone-200 hover:border-amber-400'
          }`}
          title="Toggle mesh wireframe overlay"
        >
          <Box className="h-3.5 w-3.5" />
          Mesh
        </button>
      </div>

      {/* Bottom-Left Printer Plate + Live Bounding Box HUD */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-[#1A1614]/90 px-3 py-1.5 text-[11px] text-stone-200 backdrop-blur-xs">
        <span className="inline-flex items-center gap-1 font-bold text-amber-300">
          <Maximize2 className="h-3 w-3" />
          {analysis.sizeMm[0].toFixed(1)} × {analysis.sizeMm[1].toFixed(1)} × {analysis.sizeMm[2].toFixed(1)} mm
        </span>
        <span className="text-stone-500">|</span>
        <span className="font-mono-tech text-[10px] text-stone-300">
          Bed: {printer.name} ({printer.bedX}×{printer.bedY}×{printer.buildZ})
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            analysis.fitsBed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-600 text-white'
          }`}
        >
          {analysis.fitsBed ? 'Fits Bed' : 'Exceeds Bed'}
        </span>
      </div>

      {/* Bottom-Right Controls Hint */}
      <div className="pointer-events-none absolute bottom-3 right-3 hidden sm:flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1614]/85 px-2.5 py-1 text-[10px] text-stone-400">
        <Rotate3d className="h-3 w-3 text-amber-400" />
        Drag: Orbit • Right-Drag: Pan • Scroll: Zoom • Shift+Click: Multi-Select
      </div>
    </div>
  );
}
