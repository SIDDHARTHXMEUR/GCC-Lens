import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Architectural Three.js 3D structures for execution state:
 * - Call Stack Tower: stacked extruded blocks for active function frames
 * - Matrix / Array Prisms: 3D bars / 4x4 heightmap for arrays and matrices
 */
export function Execution3DScene({
  mode,
  callStack = [],
  arrayData = null,
  arrayName = '',
  comparedIndices = [],
  swappedIndices = [],
  highlight2DCell = null,
  optNote = ''
}) {
  const mountRef = useRef(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setWebglFailed(true);
      return undefined;
    }

    const width = container.clientWidth || 560;
    const height = 240;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x0f2b21, 1);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const ambient = new THREE.AmbientLight(0xffffff, 0.88);
    const dirLight = new THREE.DirectionalLight(0xf7f4ea, 0.55);
    dirLight.position.set(10, 18, 12);
    scene.add(ambient, dirLight);

    const aspect = width / height;
    const frustum = mode === 'callstack' ? Math.max(7.5, callStack.length * 1.6 + 2) : 8.2;
    const camera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      100
    );
    camera.position.set(9, 8, 9);
    const targetY = mode === 'callstack' ? Math.max(1, callStack.length * 0.45) : 0.8;
    camera.lookAt(0, targetY, 0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, targetY, 0);
    controls.update();

    const disposables = [];

    // Subtle ground wireframe plate
    const floorGeo = new THREE.PlaneGeometry(8, 8);
    const floorEdgeGeo = new THREE.EdgesGeometry(floorGeo);
    const floorEdgeMat = new THREE.LineBasicMaterial({
      color: 0xf1ede0,
      transparent: true,
      opacity: 0.2
    });
    const floor = new THREE.LineSegments(floorEdgeGeo, floorEdgeMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    disposables.push(floorGeo, floorEdgeGeo, floorEdgeMat);

    if (mode === 'callstack') {
      const frames = callStack.length > 0 ? callStack : ['main()'];
      frames.forEach((_, idx) => {
        const isTop = idx === frames.length - 1;
        const w = Math.max(2.2, 4.6 - idx * 0.28);
        const h = 0.82;
        const d = Math.max(1.8, 3.4 - idx * 0.2);

        const geo = new THREE.BoxGeometry(w, h, d);
        const mat = new THREE.MeshLambertMaterial({
          color: isTop ? 0xcdf25a : idx === 0 ? 0xdde3d0 : 0xf7f4ea
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, 0.45 + idx * 0.96, 0);
        scene.add(mesh);

        const edgeGeo = new THREE.EdgesGeometry(geo);
        const edgeMat = new THREE.LineBasicMaterial({ color: 0x0f2b21 });
        mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));
        disposables.push(geo, mat, edgeGeo, edgeMat);
      });
    } else if (mode === 'matrix' && Array.isArray(arrayData) && Array.isArray(arrayData[0])) {
      const rows = arrayData.length;
      const cols = arrayData[0].length;
      const flat = arrayData.flat();
      const maxVal = Math.max(1, ...flat.map((v) => Math.abs(v)));

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const val = arrayData[r][c] || 0;
          const isHot = highlight2DCell?.r === r && highlight2DCell?.c === c;
          const h = Math.max(0.28, (Math.abs(val) / maxVal) * 2.8);
          const geo = new THREE.BoxGeometry(1.1, h, 1.1);
          const mat = new THREE.MeshLambertMaterial({
            color: isHot ? 0xcdf25a : val > 0 ? 0xf7f4ea : 0x204d3c
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set((c - (cols - 1) / 2) * 1.35, h / 2, (r - (rows - 1) / 2) * 1.35);
          scene.add(mesh);

          const edgeGeo = new THREE.EdgesGeometry(geo);
          const edgeMat = new THREE.LineBasicMaterial({ color: isHot ? 0x111a14 : 0x0f2b21 });
          mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));
          disposables.push(geo, mat, edgeGeo, edgeMat);
        }
      }
    } else if (mode === 'array' && Array.isArray(arrayData)) {
      const n = arrayData.length;
      const maxVal = Math.max(1, ...arrayData.map((v) => Math.abs(v)));
      arrayData.forEach((val, idx) => {
        const isCompared = comparedIndices.includes(idx);
        const isSwapped = swappedIndices.includes(idx);
        const h = Math.max(0.45, (Math.abs(val) / maxVal) * 3.4);
        const geo = new THREE.BoxGeometry(1.0, h, 1.0);
        const mat = new THREE.MeshLambertMaterial({
          color: isSwapped ? 0xcdf25a : isCompared ? 0xdde3d0 : 0xf7f4ea
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set((idx - (n - 1) / 2) * 1.35, h / 2, 0);
        scene.add(mesh);

        const edgeGeo = new THREE.EdgesGeometry(geo);
        const edgeMat = new THREE.LineBasicMaterial({
          color: isCompared ? 0xcdf25a : 0x0f2b21
        });
        mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));
        disposables.push(geo, mat, edgeGeo, edgeMat);
      });
    }

    const handleResize = () => {
      if (!container) return;
      const nextW = container.clientWidth || 560;
      const nextAspect = nextW / height;
      camera.left = (-frustum * nextAspect) / 2;
      camera.right = (frustum * nextAspect) / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, height);
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      for (const item of disposables) item.dispose?.();
      renderer.dispose();
    };
  }, [mode, callStack, arrayData, comparedIndices, swappedIndices, highlight2DCell]);

  if (webglFailed) return null;

  const framesLabel =
    mode === 'callstack'
      ? `${callStack.length} active stack ${callStack.length === 1 ? 'frame' : 'frames'}`
      : mode === 'matrix'
        ? `3D Matrix · ${arrayName}[][]`
        : `3D Bars · ${arrayName}[]`;

  return (
    <div className="tile-cream overflow-hidden p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="mono-label text-[#55635A]">
            {mode === 'callstack' ? '3D Call Stack Tower' : framesLabel}
          </span>
          <span className="tag-chip border hairline-cream bg-[#DDE3D0] text-[#0F2B21]">
            {mode === 'callstack' ? framesLabel : 'Drag to orbit'}
          </span>
        </div>
        {optNote && <span className="font-mono text-[11px] text-[#55635A]">{optNote}</span>}
      </div>

      <div className="relative overflow-hidden rounded-[10px] bg-[#0F2B21]">
        <div ref={mountRef} className="h-[240px] w-full" aria-label={framesLabel} />
        {mode === 'callstack' && callStack.length > 0 && (
          <div className="pointer-events-none absolute right-3 top-3 flex flex-col-reverse gap-1">
            {callStack.map((fn, idx) => (
              <span
                key={`${fn}-${idx}`}
                className={`rounded-[6px] px-2 py-0.5 font-mono text-[11px] ${
                  idx === callStack.length - 1
                    ? 'bg-[#CDF25A] text-[#111A14]'
                    : 'bg-[#0F2B21]/90 text-[#F1EDE0]/85 border border-[#F1EDE0]/20'
                }`}
              >
                {fn}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
