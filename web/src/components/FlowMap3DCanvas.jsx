import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const SCALE = 0.045;
const LAYER_GAP_Y = 7.5;

function toWorldCoord(graph, x, y, layerY) {
  const cx = (graph.width || 440) / 2;
  const cz = (graph.height || 380) / 2;
  return new THREE.Vector3((x - cx) * SCALE, layerY, (y - cz) * SCALE);
}

function buildLayerMeshes({
  scene,
  graph,
  layerTag,
  layerY,
  selectedBlockKey,
  dotNodeId,
  survivingTitlesSet,
  pickables
}) {
  if (!graph || !graph.nodes?.length) return [];
  const disposables = [];
  const nodePosMap = new Map();

  // Subtle horizontal reference plate for this layer
  const plateW = Math.max(14, (graph.width || 400) * SCALE + 2.5);
  const plateD = Math.max(12, (graph.height || 360) * SCALE + 2.5);
  const plateGeo = new THREE.PlaneGeometry(plateW, plateD);
  const plateEdgesGeo = new THREE.EdgesGeometry(plateGeo);
  const plateEdgesMat = new THREE.LineBasicMaterial({
    color: layerY > 0 ? 0xf1ede0 : 0xcdf25a,
    transparent: true,
    opacity: 0.22
  });
  const plateLine = new THREE.LineSegments(plateEdgesGeo, plateEdgesMat);
  plateLine.rotation.x = -Math.PI / 2;
  plateLine.position.y = layerY - 0.15;
  scene.add(plateLine);
  disposables.push(plateGeo, plateEdgesGeo, plateEdgesMat);

  for (const node of graph.nodes) {
    const key = `${layerTag}::${node.id}`;
    const isSelected = selectedBlockKey === key;
    const isDot = dotNodeId === node.id;
    const isGhost =
      Boolean(survivingTitlesSet) &&
      node.kind === 'block' &&
      !survivingTitlesSet.has(node.plainTitle);

    const w = Math.max(2.6, (node.width || 160) * SCALE);
    const d = Math.max(1.5, (node.height || 54) * SCALE);
    const h = node.kind === 'block' ? Math.min(2.6, 0.55 + (node.instructionCount || 1) * 0.18) : 0.48;

    const pos = toWorldCoord(graph, node.x, node.y, layerY + h / 2);
    nodePosMap.set(node.id, { pos, w, d, h, node });

    const boxGeo = new THREE.BoxGeometry(w, h, d);
    const fillHex = isSelected
      ? 0xcdf25a
      : isDot
        ? 0xe8f59d
        : isGhost
          ? 0x1b4233
          : node.kind === 'entry' || node.kind === 'exit'
            ? 0xdde3d0
            : 0xf7f4ea;

    const boxMat = new THREE.MeshLambertMaterial({
      color: fillHex,
      transparent: isGhost,
      opacity: isGhost ? 0.38 : 1
    });

    const mesh = new THREE.Mesh(boxGeo, boxMat);
    mesh.position.copy(pos);
    mesh.userData = { block: { key, layer: layerTag, node }, isGhost };
    scene.add(mesh);
    pickables.push(mesh);

    const edgesGeo = new THREE.EdgesGeometry(boxGeo);
    const edgesMat = new THREE.LineBasicMaterial({
      color: isSelected ? 0x111a14 : isGhost ? 0xc9573b : 0x0f2b21,
      transparent: isGhost,
      opacity: isGhost ? 0.75 : 1
    });
    const edgeWire = new THREE.LineSegments(edgesGeo, edgesMat);
    mesh.add(edgeWire);

    disposables.push(boxGeo, boxMat, edgesGeo, edgesMat);
  }

  // Build 3D edge tubes + arrowheads
  for (const edge of graph.edges) {
    const src = nodePosMap.get(edge.source);
    const dst = nodePosMap.get(edge.target);
    if (!src || !dst) continue;

    const isBack = Boolean(edge.isBackEdge);
    const pStart = new THREE.Vector3(src.pos.x, layerY + 0.35, src.pos.z + src.d / 2);
    const pEnd = new THREE.Vector3(dst.pos.x, layerY + 0.35, dst.pos.z - dst.d / 2);

    let curve;
    if (isBack) {
      const arcX = Math.max(src.pos.x, dst.pos.x) + 3.2;
      const midY = layerY + 2.4;
      const midZ = (src.pos.z + dst.pos.z) / 2;
      curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(src.pos.x + src.w / 2, layerY + 0.4, src.pos.z),
        new THREE.Vector3(arcX, midY, midZ),
        new THREE.Vector3(dst.pos.x + dst.w / 2, layerY + 0.4, dst.pos.z)
      ]);
    } else {
      const ctrl = new THREE.Vector3(
        (pStart.x + pEnd.x) / 2,
        layerY + 0.5,
        (pStart.z + pEnd.z) / 2
      );
      curve = new THREE.CatmullRomCurve3([pStart, ctrl, pEnd]);
    }

    const tubeGeo = new THREE.TubeGeometry(curve, isBack ? 24 : 10, isBack ? 0.08 : 0.055, 6, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: isBack ? 0xcdf25a : 0xf1ede0,
      transparent: true,
      opacity: isBack ? 0.95 : 0.72
    });
    const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    scene.add(tubeMesh);
    disposables.push(tubeGeo, tubeMat);

    // Arrowhead cone at curve end
    const tip = curve.getPointAt(0.95);
    const tangent = curve.getTangentAt(0.95).normalize();
    const coneGeo = new THREE.ConeGeometry(0.18, 0.45, 8);
    const coneMat = new THREE.MeshBasicMaterial({ color: isBack ? 0xcdf25a : 0xf1ede0 });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.copy(tip);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    scene.add(cone);
    disposables.push(coneGeo, coneMat);
  }

  return { disposables, nodePosMap };
}

export function FlowMap3DCanvas({
  o0Graph,
  optGraph,
  optTag,
  selectedBlockKey,
  onSelectBlock,
  o0Dot,
  optDot,
  showDualLayer
}) {
  const mountRef = useRef(null);
  const labelLayerRef = useRef(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState(null);
  const [camPreset, setCamPreset] = useState('iso');
  const controlsRef = useRef(null);
  const cameraRef = useRef(null);
  const dotMeshUpperRef = useRef(null);
  const dotMeshLowerRef = useRef(null);
  const upperPosMapRef = useRef(new Map());
  const lowerPosMapRef = useRef(new Map());

  const onSelectRef = useRef(onSelectBlock);
  onSelectRef.current = onSelectBlock;

  const isDual = Boolean(showDualLayer && o0Graph && optGraph && !o0Graph.tooLarge && !optGraph.tooLarge);
  const primaryGraph = o0Graph || optGraph;

  const removedCount = useMemo(() => {
    if (!isDual) return 0;
    return Math.max(0, o0Graph.nodes.length - optGraph.nodes.length);
  }, [isDual, o0Graph, optGraph]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !primaryGraph || primaryGraph.tooLarge) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setWebglFailed(true);
      return undefined;
    }

    const width = container.clientWidth || 720;
    const height = 460;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x0f2b21, 1);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Flat architectural directional lighting (no bloom/glow/fog)
    const ambient = new THREE.AmbientLight(0xffffff, 0.88);
    const dirLight = new THREE.DirectionalLight(0xf7f4ea, 0.55);
    dirLight.position.set(16, 28, 18);
    scene.add(ambient, dirLight);

    const aspect = width / height;
    const frustum = isDual ? 20.5 : 14.5;
    const camera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      200
    );
    camera.position.set(16, isDual ? 15 : 17, 17);
    camera.lookAt(0, isDual ? 0.4 : 0, 0);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, isDual ? 0.4 : 0, 0);
    controls.minZoom = 0.6;
    controls.maxZoom = 2.6;
    controls.update();
    controlsRef.current = controls;

    const pickables = [];
    const allDisposables = [];

    if (isDual) {
      const survivingTitles = new Set(optGraph.nodes.map((n) => n.plainTitle));
      const upper = buildLayerMeshes({
        scene,
        graph: o0Graph,
        layerTag: 'O0',
        layerY: LAYER_GAP_Y / 2,
        selectedBlockKey,
        dotNodeId: o0Dot?.id,
        survivingTitlesSet: survivingTitles,
        pickables
      });
      const lower = buildLayerMeshes({
        scene,
        graph: optGraph,
        layerTag: optTag,
        layerY: -LAYER_GAP_Y / 2,
        selectedBlockKey,
        dotNodeId: optDot?.id,
        survivingTitlesSet: null,
        pickables
      });
      upperPosMapRef.current = upper.nodePosMap || new Map();
      lowerPosMapRef.current = lower.nodePosMap || new Map();
      allDisposables.push(...upper.disposables, ...lower.disposables);

      // Vertical connector rods between matching block roles across layers
      const connMat = new THREE.LineDashedMaterial({
        color: 0xcdf25a,
        dashSize: 0.35,
        gapSize: 0.25,
        transparent: true,
        opacity: 0.55
      });
      allDisposables.push(connMat);

      for (const lEntry of lower.nodePosMap.values()) {
        const matchUpper = Array.from(upper.nodePosMap.values()).find(
          (u) => u.node.plainTitle === lEntry.node.plainTitle
        );
        if (matchUpper) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(matchUpper.pos.x, LAYER_GAP_Y / 2 - 0.1, matchUpper.pos.z),
            new THREE.Vector3(lEntry.pos.x, -LAYER_GAP_Y / 2 + lEntry.h, lEntry.pos.z)
          ]);
          const line = new THREE.Line(lineGeo, connMat);
          line.computeLineDistances();
          scene.add(line);
          allDisposables.push(lineGeo);
        }
      }
    } else {
      const layerTag = optTag || 'O0';
      const single = buildLayerMeshes({
        scene,
        graph: primaryGraph,
        layerTag,
        layerY: 0,
        selectedBlockKey,
        dotNodeId: (o0Dot || optDot)?.id,
        survivingTitlesSet: null,
        pickables
      });
      upperPosMapRef.current = single.nodePosMap || new Map();
      lowerPosMapRef.current = new Map();
      allDisposables.push(...single.disposables);
    }

    // Animated traveler spheres
    const dotGeo = new THREE.SphereGeometry(0.32, 16, 16);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xcdf25a });
    const upperDotMesh = new THREE.Mesh(dotGeo, dotMat);
    upperDotMesh.visible = false;
    scene.add(upperDotMesh);
    dotMeshUpperRef.current = upperDotMesh;

    const lowerDotMesh = new THREE.Mesh(dotGeo, dotMat);
    lowerDotMesh.visible = false;
    scene.add(lowerDotMesh);
    dotMeshLowerRef.current = lowerDotMesh;
    allDisposables.push(dotGeo, dotMat);

    // Picking & Hover tooltips via Raycaster
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = null;

    const updatePointer = (evt) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((evt.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((evt.clientY - rect.top) / rect.height) * 2 + 1;
      return { x: evt.clientX - rect.left, y: evt.clientY - rect.top };
    };

    const handlePointerDown = (evt) => {
      pointerDownPos = { x: evt.clientX, y: evt.clientY };
    };

    const handlePointerMove = (evt) => {
      const local = updatePointer(evt);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      if (hits.length > 0) {
        const blk = hits[0].object.userData?.block;
        renderer.domElement.style.cursor = 'pointer';
        if (blk) {
          setHoveredInfo({
            x: local.x,
            y: local.y,
            title: blk.node.plainTitle,
            sub: `${blk.node.shortLabel} · -${blk.layer}`
          });
        }
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredInfo(null);
      }
    };

    const handlePointerUp = (evt) => {
      if (!pointerDownPos) return;
      const dist = Math.hypot(evt.clientX - pointerDownPos.x, evt.clientY - pointerDownPos.y);
      pointerDownPos = null;
      if (dist > 6) return; // Was an orbit drag
      updatePointer(evt);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      if (hits.length > 0 && hits[0].object.userData?.block) {
        onSelectRef.current?.(hits[0].object.userData.block);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleResize = () => {
      if (!container) return;
      const nextW = container.clientWidth || 720;
      const nextAspect = nextW / height;
      camera.left = (-frustum * nextAspect) / 2;
      camera.right = (frustum * nextAspect) / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, height);
    };
    window.addEventListener('resize', handleResize);

    // Build crisp screen-projected HTML label elements inside labelLayerRef
    const labelContainer = labelLayerRef.current;
    const labelItems = [];
    if (labelContainer) {
      labelContainer.innerHTML = '';
      for (const mesh of pickables) {
        const blk = mesh.userData?.block;
        if (!blk) continue;
        const el = document.createElement('span');
        el.textContent = blk.node.plainTitle;
        el.className = `pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
          mesh.userData.isGhost
            ? 'bg-[#0F2B21]/85 text-[#F1EDE0]/60 border border-[#C9573B]/50'
            : 'bg-[#0F2B21]/90 text-[#F1EDE0] border border-[#F1EDE0]/20'
        }`;
        labelContainer.appendChild(el);
        labelItems.push({ el, mesh });
      }
    }

    const tempVec = new THREE.Vector3();
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
      if (labelContainer && labelItems.length) {
        const cw = renderer.domElement.clientWidth || width;
        const ch = height;
        for (const item of labelItems) {
          tempVec.copy(item.mesh.position);
          tempVec.y += (item.mesh.geometry?.parameters?.height || 1) / 2 + 0.4;
          tempVec.project(camera);
          const sx = (tempVec.x * 0.5 + 0.5) * cw;
          const sy = (-tempVec.y * 0.5 + 0.5) * ch;
          item.el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)`;
        }
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      if (labelContainer) labelContainer.innerHTML = '';
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      for (const item of allDisposables) {
        item.dispose?.();
      }
      renderer.dispose();
    };
    // Rebuild scene only when structural graphs or selection change
  }, [primaryGraph, o0Graph, optGraph, optTag, isDual, selectedBlockKey]);

  // Smoothly update animated 3D spheres without rebuilding scene geometry
  useEffect(() => {
    const upperMesh = dotMeshUpperRef.current;
    if (upperMesh) {
      const targetEntry = o0Dot?.id ? upperPosMapRef.current.get(o0Dot.id) : null;
      if (targetEntry) {
        upperMesh.visible = true;
        upperMesh.position.set(
          targetEntry.pos.x,
          targetEntry.pos.y + targetEntry.h / 2 + 0.45,
          targetEntry.pos.z
        );
      } else {
        upperMesh.visible = false;
      }
    }

    const lowerMesh = dotMeshLowerRef.current;
    if (lowerMesh) {
      const targetEntry = optDot?.id ? lowerPosMapRef.current.get(optDot.id) : null;
      if (targetEntry && isDual) {
        lowerMesh.visible = true;
        lowerMesh.position.set(
          targetEntry.pos.x,
          targetEntry.pos.y + targetEntry.h / 2 + 0.45,
          targetEntry.pos.z
        );
      } else {
        lowerMesh.visible = false;
      }
    }
  }, [o0Dot, optDot, isDual]);

  function applyCameraPreset(preset) {
    setCamPreset(preset);
    const cam = cameraRef.current;
    const ctrls = controlsRef.current;
    if (!cam || !ctrls) return;
    if (preset === 'top') {
      cam.position.set(0.01, 26, 0.01);
    } else if (preset === 'side') {
      cam.position.set(24, isDual ? 2.5 : 4, 0.01);
    } else {
      cam.position.set(16, isDual ? 15 : 17, 17);
    }
    ctrls.target.set(0, isDual ? 0.4 : 0, 0);
    ctrls.update();
  }

  if (webglFailed) {
    return (
      <div className="tile-cream p-8 text-center">
        <p className="font-serif text-xl text-[#111A14]">
          3D WebGL is unavailable in this browser session.
        </p>
        <p className="mt-1 font-sans text-sm text-[#55635A]">
          Switch back to &ldquo;2D Flat&rdquo; above for the crisp SVG control-flow view.
        </p>
      </div>
    );
  }

  if (!primaryGraph || primaryGraph.tooLarge) {
    return (
      <div className="tile-cream p-8 text-center">
        <p className="font-serif text-xl text-[#111A14]">
          3D Model supports functions up to 40 blocks.
        </p>
      </div>
    );
  }

  return (
    <div className="tile-cream space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="mono-label text-[#55635A]">
            {isDual ? `3D Layers · -O0 (top) vs -${optTag} (bottom)` : '3D Architectural Flow'}
          </span>
          {isDual && (
            <span className="tag-chip border hairline-cream bg-[#DDE3D0] text-[#0F2B21]">
              {removedCount > 0 ? `${removedCount} steps removed` : `${optGraph.nodes.length} steps`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          {[
            { id: 'iso', label: 'Iso' },
            { id: 'top', label: 'Top' },
            { id: 'side', label: 'Layers' }
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyCameraPreset(p.id)}
              className={`rounded-[8px] border px-2.5 py-1 transition-colors ${
                camPreset === p.id
                  ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                  : 'hairline-cream bg-[#F1EDE0] text-[#111A14] hover:bg-[#DDE3D0]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative overflow-hidden rounded-[12px] bg-[#0F2B21]">
        <div ref={mountRef} className="h-[460px] w-full" aria-label="Interactive 3D control flow canvas" />
        <div ref={labelLayerRef} className="pointer-events-none absolute inset-0 overflow-hidden" />

        {hoveredInfo && (
          <div
            style={{
              left: `${Math.min(Math.max(12, hoveredInfo.x + 12), 540)}px`,
              top: `${Math.max(12, hoveredInfo.y - 38)}px`
            }}
            className="pointer-events-none absolute z-10 rounded-[8px] border border-[#CDF25A] bg-[#0F2B21]/95 px-2.5 py-1 font-mono text-xs text-[#F1EDE0]"
          >
            <span className="font-semibold text-[#CDF25A]">{hoveredInfo.title}</span>{' '}
            <span className="text-[#F1EDE0]/75">({hoveredInfo.sub})</span>
          </div>
        )}

        <div className="pointer-events-none absolute bottom-3 left-3 rounded-[8px] border border-[#F1EDE0]/20 bg-[#0F2B21]/90 px-3 py-1.5 font-mono text-[11px] text-[#F1EDE0]/80">
          Drag to orbit · Scroll to zoom · Click any 3D block to inspect
        </div>
      </div>
    </div>
  );
}
