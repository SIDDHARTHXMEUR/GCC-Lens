import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Edges, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

const labelTextureCache = new Map();

function getLabelTexture(text, darkText = true) {
  const key = `${text}:${darkText ? 'd' : 'l'}`;
  if (labelTextureCache.has(key)) return labelTextureCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = darkText ? '#111A14' : '#EFEBDD';
  ctx.font = '600 34px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  labelTextureCache.set(key, texture);
  return texture;
}

function toWorldCoords(graph) {
  if (!graph || !graph.nodes?.length) {
    return { nodes: [], edges: [], bounds: { span: 10 } };
  }
  const scale = 0.022;
  const cx = (graph.width || 400) / 2;
  const cz = (graph.height || 360) / 2;

  const nodes = graph.nodes.map((n) => {
    const w = Math.max(1.4, (n.width || 110) * scale * 0.72);
    const d = Math.max(0.85, (n.height || 44) * scale * 0.68);
    const h = n.kind === 'block' ? Math.min(1.35, 0.36 + n.instructionCount * 0.1) : 0.28;
    return {
      ...n,
      wx: (n.x - cx) * scale,
      wz: (n.y - cz) * scale,
      boxW: w,
      boxH: h,
      boxD: d
    };
  });

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = graph.edges
    .map((e) => {
      const src = byId.get(e.source);
      const dst = byId.get(e.target);
      if (!src || !dst) return null;
      return { ...e, src, dst };
    })
    .filter(Boolean);

  let maxR = 4;
  for (const n of nodes) {
    maxR = Math.max(maxR, Math.abs(n.wx) + 2, Math.abs(n.wz) + 2);
  }

  return { nodes, edges, bounds: { span: maxR * 2 } };
}

function CameraController({ focusTarget, resetSignal }) {
  const { camera } = useThree();
  const controlsRef = useRef(null);
  const desiredTarget = useRef(new THREE.Vector3(0, 0, 0));

  useEffect(() => {
    if (focusTarget) {
      desiredTarget.current.set(focusTarget.x, focusTarget.y, focusTarget.z);
    }
  }, [focusTarget]);

  useEffect(() => {
    desiredTarget.current.set(0, 0, 0);
    camera.position.set(10, 11, 12);
    camera.zoom = 44;
    camera.updateProjectionMatrix();
  }, [resetSignal, camera]);

  useFrame((_, delta) => {
    if (!controlsRef.current) return;
    const t = Math.min(1, delta * 5);
    controlsRef.current.target.lerp(desiredTarget.current, t);
    controlsRef.current.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      minZoom={14}
      maxZoom={110}
      maxPolarAngle={Math.PI / 2 - 0.08}
    />
  );
}

function BlockMesh({
  node,
  layerY,
  selected,
  connected,
  faded,
  onSelect,
  onHover
}) {
  const texture = useMemo(() => getLabelTexture(node.shortLabel, true), [node.shortLabel]);

  const fill = selected ? '#C6F24E' : connected ? '#DFF78F' : '#EFEBDD';
  const opacity = faded ? 0.26 : 1;

  return (
    <group position={[node.wx, layerY + node.boxH / 2, node.wz]}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect(node);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
          onHover(node, e.clientX, e.clientY);
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
          onHover(null);
        }}
      >
        <boxGeometry args={[node.boxW, node.boxH, node.boxD]} />
        <meshStandardMaterial
          color={fill}
          roughness={0.95}
          metalness={0}
          flatShading
          transparent={faded}
          opacity={opacity}
        />
        <Edges
          scale={1.002}
          threshold={15}
          color={selected ? '#111A14' : '#264532'}
        />
      </mesh>

      <mesh
        position={[0, node.boxH / 2 + 0.015, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[node.boxW * 0.9, node.boxD * 0.65]} />
        <meshBasicMaterial
          map={texture}
          transparent
          opacity={faded ? 0.35 : 0.95}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

function EdgeCurve({ edge, layerY, highlighted, faded }) {
  const { points, arrowPos, arrowQuat } = useMemo(() => {
    const start = new THREE.Vector3(edge.src.wx, layerY + 0.14, edge.src.wz + edge.src.boxD / 2);
    const end = new THREE.Vector3(edge.dst.wx, layerY + 0.14, edge.dst.wz - edge.dst.boxD / 2);

    let curve;
    if (edge.isBackEdge) {
      const sideOffset = (edge.src.wx >= edge.dst.wx ? 1 : -1) * 2.2;
      const mid = new THREE.Vector3(
        (start.x + end.x) / 2 + sideOffset,
        layerY + 0.55,
        (start.z + end.z) / 2
      );
      curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    } else {
      const mid = new THREE.Vector3(
        (start.x + end.x) / 2,
        layerY + 0.18,
        (start.z + end.z) / 2
      );
      curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    }

    const pts = curve.getPoints(edge.isBackEdge ? 24 : 12);
    const tangent = curve.getTangent(0.95).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      tangent
    );
    const tip = pts[pts.length - 1];
    return { points: pts, arrowPos: [tip.x, tip.y, tip.z], arrowQuat: quat };
  }, [edge, layerY]);

  const color = highlighted ? '#C6F24E' : '#EFEBDD';
  const opacity = faded ? 0.22 : highlighted ? 1 : 0.65;

  return (
    <group>
      <Line
        points={points}
        color={color}
        lineWidth={highlighted ? 2.2 : 1.2}
        transparent
        opacity={opacity}
      />
      <mesh position={arrowPos} quaternion={arrowQuat}>
        <coneGeometry args={[0.09, 0.24, 6]} />
        <meshBasicMaterial color={color} transparent opacity={opacity} />
      </mesh>
    </group>
  );
}

export function GraphScene3D({
  graph,
  o0Graph,
  layered,
  selectedBlockKey,
  onSelectBlock,
  onHoverBlock,
  matchedKeys,
  resetSignal
}) {
  const mainWorld = useMemo(() => toWorldCoords(graph), [graph]);
  const o0World = useMemo(() => (layered && o0Graph ? toWorldCoords(o0Graph) : null), [layered, o0Graph]);

  const mainY = layered ? -1.8 : 0;
  const o0Y = 1.8;

  const connectedToSelected = useMemo(() => {
    const set = new Set();
    if (!selectedBlockKey) return set;
    const [layerTag, nodeId] = selectedBlockKey.split('::');
    const targetWorld = layerTag === 'o0' && o0World ? o0World : mainWorld;
    for (const e of targetWorld.edges) {
      if (e.source === nodeId) set.add(`${layerTag}::${e.target}`);
      if (e.target === nodeId) set.add(`${layerTag}::${e.source}`);
    }
    return set;
  }, [selectedBlockKey, mainWorld, o0World]);

  const focusTarget = useMemo(() => {
    if (!selectedBlockKey) return null;
    const [layerTag, nodeId] = selectedBlockKey.split('::');
    const targetWorld = layerTag === 'o0' && o0World ? o0World : mainWorld;
    const node = targetWorld.nodes.find((n) => n.id === nodeId);
    if (!node) return null;
    return { x: node.wx, y: layerTag === 'o0' ? o0Y : mainY, z: node.wz };
  }, [selectedBlockKey, mainWorld, o0World, mainY, o0Y]);

  // Cross-layer connectors when layered mode is active
  const crossConnectors = useMemo(() => {
    if (!layered || !o0World) return [];
    const mainByMatch = new Map();
    for (const n of mainWorld.nodes) {
      mainByMatch.set(n.shortLabel, n);
    }
    const links = [];
    for (const o0Node of o0World.nodes) {
      const target = mainByMatch.get(o0Node.shortLabel);
      if (target) {
        links.push({
          key: `${o0Node.id}-${target.id}`,
          from: [o0Node.wx, o0Y, o0Node.wz],
          to: [target.wx, mainY + target.boxH, target.wz]
        });
      }
    }
    return links;
  }, [layered, o0World, mainWorld, o0Y, mainY]);

  return (
    <Canvas
      orthographic
      camera={{ position: [10, 11, 12], zoom: 44, near: -100, far: 100 }}
      dpr={[1, 2]}
      gl={{ antialias: true }}
      onPointerMissed={() => onSelectBlock(null)}
    >
      <color attach="background" args={['#14301F']} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[10, 15, 10]} intensity={0.45} />

      <CameraController focusTarget={focusTarget} resetSignal={resetSignal} />

      {/* Subtle architectural base plane grid */}
      <gridHelper args={[24, 24, '#244A32', '#1C3C28']} position={[0, mainY - 0.02, 0]} />
      {layered && o0World && (
        <gridHelper args={[24, 24, '#244A32', '#1C3C28']} position={[0, o0Y - 0.02, 0]} />
      )}

      {/* Main / Optimized layer */}
      {mainWorld.nodes.map((node) => {
        const key = `main::${node.id}`;
        return (
          <BlockMesh
            key={key}
            node={node}
            layerY={mainY}
            selected={selectedBlockKey === key}
            connected={connectedToSelected.has(key)}
            faded={false}
            onSelect={(n) => onSelectBlock({ key, layer: 'current', node: n })}
            onHover={onHoverBlock}
          />
        );
      })}

      {mainWorld.edges.map((edge) => {
        const highlighted =
          selectedBlockKey === `main::${edge.source}` ||
          selectedBlockKey === `main::${edge.target}`;
        return (
          <EdgeCurve
            key={`main-e-${edge.id}`}
            edge={edge}
            layerY={mainY}
            highlighted={highlighted}
            faded={false}
          />
        );
      })}

      {/* Upper O0 layer in Layered Optimization View */}
      {layered && o0World && (
        <>
          {o0World.nodes.map((node) => {
            const key = `o0::${node.id}`;
            const existsInOpt = matchedKeys.has(node.shortLabel);
            return (
              <BlockMesh
                key={key}
                node={node}
                layerY={o0Y}
                selected={selectedBlockKey === key}
                connected={connectedToSelected.has(key)}
                faded={!existsInOpt}
                onSelect={(n) => onSelectBlock({ key, layer: 'O0', node: n })}
                onHover={onHoverBlock}
              />
            );
          })}

          {o0World.edges.map((edge) => {
            const highlighted =
              selectedBlockKey === `o0::${edge.source}` ||
              selectedBlockKey === `o0::${edge.target}`;
            return (
              <EdgeCurve
                key={`o0-e-${edge.id}`}
                edge={edge}
                layerY={o0Y}
                highlighted={highlighted}
                faded={false}
              />
            );
          })}

          {crossConnectors.map((link) => (
            <Line
              key={link.key}
              points={[link.from, link.to]}
              color="#EFEBDD"
              lineWidth={0.8}
              transparent
              opacity={0.28}
              dashed
              dashSize={0.18}
              gapSize={0.14}
            />
          ))}
        </>
      )}
    </Canvas>
  );
}
