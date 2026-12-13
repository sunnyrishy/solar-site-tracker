import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { BlockState, Lens } from '../lib/blocks';
import { idx } from '../lib/format';

/* Layout of the site in scene units. One block is a 5 MWac tile. */
const PITCH = 4.2;
const TILE = 3.7;
const ROWS = 12;
const ROW_LEN = 3.1;
const ROW_PITCH = 0.27;
const TILE_H = 0.12;

export const TILE_COLORS = {
  none: '#CDD6DA',
  good: '#97D3C8',
  watch: '#F3CF76',
  behind: '#EE8BA9',
} as const;

const PROGRESS_LOW = new THREE.Color('#D3DCE0');
const PROGRESS_HIGH = new THREE.Color('#4F78B8');

const blockPos = (col: number, row: number) => ({ x: (col - 3.5) * PITCH, z: (row - 2) * PITCH });

export interface SiteProgress {
  fence: number;
  substation: number;
  gentie: number;
}

interface SceneProps {
  states: BlockState[];
  lens: Lens;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  site: SiteProgress;
  transformerLate: boolean;
  intro: boolean;
}

function tileColor(s: BlockState, lens: Lens): THREE.Color {
  if (lens === 'progress') {
    const started = s.pv > 1 || s.ev > 1;
    if (!started) return new THREE.Color(TILE_COLORS.none);
    return PROGRESS_LOW.clone().lerp(PROGRESS_HIGH, Math.min(1, s.progress));
  }
  return new THREE.Color(TILE_COLORS[s.status]);
}

/** The physical build: pile lines, then torque tubes, then modules, one row at a time. */
function Rows({ states }: { states: BlockState[] }) {
  const piles = useRef<THREE.InstancedMesh>(null);
  const tubes = useRef<THREE.InstancedMesh>(null);
  const modules = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((t) => t.invalidate);
  const max = states.length * ROWS;

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const fill = (
      mesh: THREE.InstancedMesh | null,
      pick: (s: BlockState) => number,
      y: number,
      tilt: number,
    ) => {
      if (!mesh) return;
      let n = 0;
      for (const s of states) {
        const { x, z } = blockPos(s.info.col, s.info.row);
        const total = pick(s) * ROWS;
        const full = Math.floor(total + 1e-6);
        const part = total - full;
        for (let i = 0; i < ROWS; i++) {
          let frac = 0;
          if (i < full) frac = 1;
          else if (i === full && part > 0.05) frac = part;
          if (frac === 0) continue;
          dummy.position.set(x + (i - (ROWS - 1) / 2) * ROW_PITCH, y, z - ROW_LEN / 2 + (ROW_LEN * frac) / 2);
          dummy.rotation.set(0, 0, tilt);
          dummy.scale.set(1, 1, frac);
          dummy.updateMatrix();
          mesh.setMatrixAt(n++, dummy.matrix);
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    };
    fill(piles.current, (s) => s.piling, TILE_H + 0.07, 0);
    fill(tubes.current, (s) => s.trackers, TILE_H + 0.17, 0);
    fill(modules.current, (s) => s.modules, TILE_H + 0.21, 0.32);
    invalidate();
  }, [states, invalidate]);

  return (
    <>
      <instancedMesh ref={piles} args={[undefined, undefined, max]} frustumCulled={false}>
        <boxGeometry args={[0.05, 0.14, ROW_LEN]} />
        <meshStandardMaterial color="#6B7A84" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={tubes} args={[undefined, undefined, max]} frustumCulled={false}>
        <boxGeometry args={[0.05, 0.05, ROW_LEN]} />
        <meshStandardMaterial color="#AEBCC4" roughness={0.5} metalness={0.3} />
      </instancedMesh>
      <instancedMesh ref={modules} args={[undefined, undefined, max]} frustumCulled={false}>
        <boxGeometry args={[0.21, 0.02, ROW_LEN]} />
        <meshStandardMaterial color="#22457C" roughness={0.35} metalness={0.25} />
      </instancedMesh>
    </>
  );
}

function Tile({
  s,
  lens,
  selected,
  hovered,
  onSelect,
  onHover,
}: {
  s: BlockState;
  lens: Lens;
  selected: boolean;
  hovered: boolean;
  onSelect: (id: number | null) => void;
  onHover: (id: number | null) => void;
}) {
  const { x, z } = blockPos(s.info.col, s.info.row);
  const color = useMemo(() => tileColor(s, lens), [s, lens]);
  const edges = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(TILE + 0.12, 0.7, TILE + 0.12)),
    [],
  );
  return (
    <group position={[x, 0, z]}>
      <mesh
        position={[0, TILE_H / 2, 0]}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(s.info.id);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = '';
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta > 4) return; // that was a drag, not a click
          onSelect(selected ? null : s.info.id);
        }}
      >
        <boxGeometry args={[TILE, TILE_H, TILE]} />
        <meshStandardMaterial color={color} roughness={0.95} />
      </mesh>
      {(selected || hovered) && (
        <lineSegments geometry={edges} position={[0, 0.3, 0]}>
          <lineBasicMaterial color={selected ? '#15222C' : '#586873'} />
        </lineSegments>
      )}
      <Html
        position={[-TILE / 2 + 0.1, TILE_H + 0.02, TILE / 2 - 0.1]}
        center={false}
        style={{ pointerEvents: 'none' }}
        zIndexRange={[5, 0]}
      >
        <span className={`tag${selected ? ' tag-on' : ''}`}>{s.info.name}</span>
      </Html>
      {hovered && (
        <Html position={[0, 1.2, 0]} center style={{ pointerEvents: 'none' }} zIndexRange={[20, 10]}>
          <span className="tip">
            {s.info.name}: schedule {idx(s.spi)}, cost {idx(s.cpi)}
          </span>
        </Html>
      )}
    </group>
  );
}

const SUB_X = 20;

function Substation({ pct, late }: { pct: number; late: boolean }) {
  const pad = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(4.6, 0.02, 3.8)), []);
  return (
    <group position={[SUB_X, 0, 0]}>
      <lineSegments geometry={pad} position={[0, 0.02, 0]}>
        <lineBasicMaterial color="#586873" />
      </lineSegments>
      {pct > 0.05 && (
        <mesh position={[0, 0.05, 0]}>
          <boxGeometry args={[4.6, 0.1, 3.8]} />
          <meshStandardMaterial color="#C4CDD2" roughness={1} />
        </mesh>
      )}
      {pct > 0.35 && (
        <mesh position={[1.4, 0.4, -1.1]}>
          <boxGeometry args={[1.1, 0.7, 0.8]} />
          <meshStandardMaterial color="#8E9BA3" roughness={0.8} />
        </mesh>
      )}
      {pct > 0.45 &&
        [-0.4, 0.5, 1.4].map((dz) => (
          <group key={dz} position={[-0.6, 0.1, dz]}>
            <mesh position={[0, 0.35, 0]}>
              <boxGeometry args={[0.1, 0.7, 0.1]} />
              <meshStandardMaterial color="#6B7A84" />
            </mesh>
            <mesh position={[0.9, 0.35, 0]}>
              <boxGeometry args={[0.1, 0.7, 0.1]} />
              <meshStandardMaterial color="#6B7A84" />
            </mesh>
            <mesh position={[0.45, 0.72, 0]}>
              <boxGeometry args={[1.0, 0.06, 0.08]} />
              <meshStandardMaterial color="#6B7A84" />
            </mesh>
          </group>
        ))}
      {/* the transformer pad stays empty until the unit arrives */}
      <group position={[-1.5, 0, -0.9]}>
        <mesh position={[0, 0.08, 0]}>
          <boxGeometry args={[1.5, 0.06, 1.3]} />
          <meshStandardMaterial color={late ? '#F4B6C9' : '#AEB9BF'} roughness={1} />
        </mesh>
        {pct > 0.7 && (
          <mesh position={[0, 0.5, 0]}>
            <boxGeometry args={[1.2, 0.8, 1.0]} />
            <meshStandardMaterial color="#4E5D68" roughness={0.6} />
          </mesh>
        )}
        {late && pct <= 0.7 && (
          <>
            <mesh position={[0.55, 0.65, 0.5]}>
              <cylinderGeometry args={[0.025, 0.025, 1.2, 8]} />
              <meshStandardMaterial color="#15222C" />
            </mesh>
            <mesh position={[0.85, 1.08, 0.5]}>
              <boxGeometry args={[0.6, 0.32, 0.02]} />
              <meshStandardMaterial color="#E2336B" />
            </mesh>
            <Html position={[0, 1.7, 0.5]} center style={{ pointerEvents: 'none' }} zIndexRange={[15, 5]}>
              <span className="flag">Main transformer is late</span>
            </Html>
          </>
        )}
      </group>
    </group>
  );
}

function GenTie({ pct }: { pct: number }) {
  const poles = 6;
  const built = Math.round(pct * poles);
  const pts = useMemo(
    () => Array.from({ length: poles }, (_, i) => new THREE.Vector3(SUB_X + 4 + i * 3.2, 1.45, 1.6)),
    [],
  );
  return (
    <group>
      {pts.slice(0, built).map((p, i) => (
        <group key={i} position={[p.x, 0, p.z]}>
          <mesh position={[0, 0.75, 0]}>
            <cylinderGeometry args={[0.05, 0.07, 1.5, 8]} />
            <meshStandardMaterial color="#6B7A84" />
          </mesh>
          <mesh position={[0, 1.42, 0]}>
            <boxGeometry args={[0.08, 0.06, 0.9]} />
            <meshStandardMaterial color="#6B7A84" />
          </mesh>
        </group>
      ))}
      {built > 1 && <Line points={pts.slice(0, built)} color="#15222C" lineWidth={1} />}
    </group>
  );
}

function Fence({ pct }: { pct: number }) {
  const { solid, dashed } = useMemo(() => {
    const x0 = -17.4;
    const x1 = 24.2;
    const z0 = -11;
    const z1 = 11;
    const corners = [
      new THREE.Vector3(x0, 0.05, z0),
      new THREE.Vector3(x1, 0.05, z0),
      new THREE.Vector3(x1, 0.05, z1),
      new THREE.Vector3(x0, 0.05, z1),
      new THREE.Vector3(x0, 0.05, z0),
    ];
    const lens: number[] = [];
    let total = 0;
    for (let i = 0; i < 4; i++) {
      const l = corners[i].distanceTo(corners[i + 1]);
      lens.push(l);
      total += l;
    }
    let remain = Math.max(0, Math.min(1, pct)) * total;
    const solidPts: THREE.Vector3[] = [corners[0]];
    for (let i = 0; i < 4 && remain > 0; i++) {
      const take = Math.min(remain, lens[i]);
      solidPts.push(corners[i].clone().lerp(corners[i + 1], take / lens[i]));
      remain -= take;
    }
    return { solid: solidPts, dashed: corners };
  }, [pct]);
  return (
    <>
      <Line points={dashed} color="#8A9AA3" lineWidth={1} dashed dashSize={0.5} gapSize={0.4} />
      {solid.length > 1 && <Line points={solid} color="#15222C" lineWidth={1.6} />}
    </>
  );
}

/** One short camera move on load, then the scene sits still until someone touches it. */
function Intro({ enabled }: { enabled: boolean }) {
  const { camera, invalidate, size } = useThree();
  const t0 = useRef<number | null>(null);
  const done = useRef(!enabled);
  const look = useMemo(() => new THREE.Vector3(3.5, 0, 1.5), []);
  const from = useRef(new THREE.Vector3());
  const to = useRef(new THREE.Vector3());

  // Narrow screens need the camera further back to fit the same site.
  // Runs once: a later resize should not yank the camera away from where someone put it.
  useLayoutEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const k = Math.min(2.2, Math.max(1, 1.5 / aspect));
    const rest = new THREE.Vector3(21, 32, 42).sub(look);
    const far = new THREE.Vector3(46, 52, 66).sub(look);
    to.current.copy(look).addScaledVector(rest, k);
    from.current.copy(look).addScaledVector(far, k);
    camera.position.copy(enabled ? from.current : to.current);
    camera.lookAt(look);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((state) => {
    if (done.current) return;
    if (t0.current == null) t0.current = state.clock.elapsedTime;
    const t = Math.min(1, (state.clock.elapsedTime - t0.current) / 2.2);
    const e = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(from.current, to.current, e);
    camera.lookAt(look);
    if (t < 1) invalidate();
    else done.current = true;
  });
  return null;
}

export default function Scene({
  states,
  lens,
  selectedId,
  onSelect,
  site,
  transformerLate,
  intro,
}: SceneProps) {
  const [hover, setHover] = useState<number | null>(null);
  return (
    <Canvas
      frameloop="demand"
      flat
      dpr={[1, 2]}
      camera={{ fov: 30, near: 0.5, far: 400, position: [21, 32, 42] }}
      onPointerMissed={() => onSelect(null)}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
    >
      <color attach="background" args={['#E7ECEE']} />
      <hemisphereLight args={['#FFFFFF', '#9FB0B8', 1.15]} />
      <directionalLight position={[14, 22, 10]} intensity={1.5} />

      <group position={[3, 0, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
          <planeGeometry args={[150, 90]} />
          <meshStandardMaterial color="#DBE3E6" roughness={1} />
        </mesh>
        <gridHelper args={[150, 75, '#C2CED3', '#CFD9DD']} position={[0, 0.002, 0]} />
      </group>

      {states.map((s) => (
        <Tile
          key={s.info.id}
          s={s}
          lens={lens}
          selected={selectedId === s.info.id}
          hovered={hover === s.info.id}
          onSelect={onSelect}
          onHover={setHover}
        />
      ))}
      <Rows states={states} />
      <Fence pct={site.fence} />
      <Substation pct={site.substation} late={transformerLate} />
      <GenTie pct={site.gentie} />

      <OrbitControls
        makeDefault
        target={[3.5, 0, 1.5]}
        minDistance={14}
        maxDistance={140}
        maxPolarAngle={1.32}
        enableDamping
        dampingFactor={0.12}
      />
      <Intro enabled={intro} />
    </Canvas>
  );
}
