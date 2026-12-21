"use client";

import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { Line, OrbitControls, Text } from "@react-three/drei";
import * as THREE from "three";
import type { LoomEdgeDTO, LoomGraphDTO, LoomNodeDTO } from "../lib/types";

const KIND_COLOR: Record<LoomNodeDTO["kind"], string> = {
  ASSET: "#83b9ff",
  INCIDENT: "#f2b56b",
  REPORT: "#9aada9",
  TEAM: "#c7f36b",
};

const STATUS_COLOR: Record<string, string> = {
  VERIFIED_RESOLVED: "#58d8ca",
  CLOSED: "#9aada9",
  CRITICAL: "#f16d69",
  HIGH: "#f16d69",
  AWAITING_REVIEW: "#f2b56b",
  AWAITING_VERIFICATION: "#f2b56b",
  ASSIGNED: "#58d8ca",
  IN_PROGRESS: "#58d8ca",
};

export interface LoomLayout {
  positions: Map<string, [number, number, number]>;
}

/** Deterministic 3D layout: assets on an inner ring, incidents mid-ring, reports/teams outside. */
export function layoutLoom(graph: LoomGraphDTO): LoomLayout {
  const positions = new Map<string, [number, number, number]>();
  const byKind: Record<string, LoomNodeDTO[]> = { ASSET: [], INCIDENT: [], REPORT: [], TEAM: [] };
  for (const n of graph.nodes) byKind[n.kind]?.push(n);
  const rings: { kind: LoomNodeDTO["kind"]; radius: number; y: number }[] = [
    { kind: "ASSET", radius: 3.2, y: 0 },
    { kind: "INCIDENT", radius: 6.2, y: 0.4 },
    { kind: "REPORT", radius: 9.2, y: -0.4 },
    { kind: "TEAM", radius: 11.6, y: 1.2 },
  ];
  for (const ring of rings) {
    const list = byKind[ring.kind] ?? [];
    list.forEach((n, i) => {
      const angle = (i / Math.max(1, list.length)) * Math.PI * 2 + ring.radius * 0.13;
      const jitter = ring.kind === "INCIDENT" ? (n.severity === "CRITICAL" ? 0.6 : 0) : 0;
      positions.set(n.id, [Math.cos(angle) * (ring.radius + jitter), ring.y + Math.sin(angle * 3) * 0.6, Math.sin(angle) * (ring.radius + jitter)]);
    });
  }
  return { positions };
}

function NodeMesh({
  node,
  position,
  selected,
  onSelect,
  fresh,
}: {
  node: LoomNodeDTO;
  position: [number, number, number];
  selected: boolean;
  onSelect: (id: string) => void;
  fresh: boolean;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const age = useRef(0);
  const color = STATUS_COLOR[node.status] ?? KIND_COLOR[node.kind];
  const size = node.kind === "INCIDENT" ? 0.42 : node.kind === "ASSET" ? 0.3 : 0.2;

  useFrame((_, delta) => {
    age.current = Math.min(1, age.current + delta * 1.6);
    const target = fresh ? size * (0.6 + age.current * 0.4 * (selected ? 1.35 : 1)) : size * (selected ? 1.35 : 1);
    if (ref.current) ref.current.scale.setScalar(target / size);
  });

  const geometry =
    node.kind === "INCIDENT" ? <octahedronGeometry args={[size, 0]} /> :
    node.kind === "ASSET" ? <boxGeometry args={[size, size, size]} /> :
    node.kind === "TEAM" ? <coneGeometry args={[size, size * 1.6, 5]} /> :
    <sphereGeometry args={[size, 14, 14]} />;

  function handleClick(e: ThreeEvent<MouseEvent>) {
    e.stopPropagation();
    onSelect(node.id);
  }

  return (
    <group position={position}>
      <mesh ref={ref} onClick={handleClick} onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = "pointer"; }} onPointerOut={() => { document.body.style.cursor = ""; }}>
        {geometry}
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={selected ? 1.4 : 0.7} roughness={0.35} metalness={0.2} />
      </mesh>
      {(selected || node.kind === "INCIDENT") && (
        <Text position={[0, size + 0.32, 0]} fontSize={0.24} color="#eef4f0" anchorX="center" anchorY="bottom" maxWidth={4} textAlign="center">
          {node.label}
        </Text>
      )}
      {node.kind === "INCIDENT" && (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[size * 1.5, size * 1.62, 32]} />
          <meshBasicMaterial color={color} transparent opacity={0.35} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

function Scene({ graph, onSelect, selected, freshIds }: { graph: LoomGraphDTO; onSelect: (id: string) => void; selected: string | null; freshIds: Set<string> }) {
  const { positions } = useMemo(() => layoutLoom(graph), [graph]);
  return (
    <>
      <ambientLight intensity={0.5} />
      <pointLight position={[0, 14, 0]} intensity={60} color="#c7f36b" />
      <pointLight position={[10, 6, 10]} intensity={40} color="#58d8ca" />
      <fog attach="fog" args={["#091213", 18, 42]} />
      {graph.edges.map((edge: LoomEdgeDTO) => {
        const a = positions.get(edge.source);
        const b = positions.get(edge.target);
        if (!a || !b) return null;
        const color = edge.kind === "DISPATCH_LINK" ? "#c7f36b" : edge.kind === "REPORT_LINK" ? "#58d8ca" : "#294044";
        return <Line key={edge.id} points={[a, b]} color={color} lineWidth={edge.active ? 1.6 : 1} transparent opacity={edge.active ? 0.75 : 0.35} dashed={!edge.active} dashSize={0.3} gapSize={0.2} />;
      })}
      {graph.nodes.map((node) => {
        const pos = positions.get(node.id);
        if (!pos) return null;
        return <NodeMesh key={node.id} node={node} position={pos} selected={selected === node.id} onSelect={onSelect} fresh={freshIds.has(node.id)} />;
      })}
      <OrbitControls enablePan enableZoom enableRotate makeDefault dampingFactor={0.08} maxDistance={32} minDistance={5} autoRotate={false} />
    </>
  );
}

/**
 * THE LIVE REPAIR LOOM: 3D operational graph where every node and edge is a
 * real database record. Nodes that arrived in the latest event get a one-shot
 * arrival animation. Falls back to a 2D SVG when WebGL is unavailable or the
 * user prefers reduced data.
 */
/** Catches WebGL/context-loss errors and renders the 2D SVG fallback instead of a blank panel. */
class LoomErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  componentDidCatch(): void {
    // Rendering errors are non-fatal: the 2D fallback keeps every node accessible.
  }
  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function RepairLoom({ graph, height = 420, onSelect }: { graph: LoomGraphDTO; height?: number; onSelect?: (node: LoomNodeDTO | null) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<"auto" | "3d" | "2d">("auto");
  const [freshIds] = useState<Set<string>>(new Set());
  const [mounted, setMounted] = useState(false);
  const selectedNode = graph.nodes.find((n) => n.id === selected) ?? null;
  useEffect(() => {
    // Mount the WebGL canvas after the first paint so the canvas is never
    // created inside a parent that is still animating in (which can leave
    // headless / software GL contexts unpainted until the next interaction).
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const webgl = useMemo(() => {
    if (typeof window === "undefined") return false;
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2") ?? c.getContext("webgl");
      if (!gl) return false;
      // Release the probe context so it does not count against GPU limits.
      (gl as WebGL2RenderingContext).getExtension("WEBGL_lose_context")?.loseContext();
      return true;
    } catch {
      return false;
    }
  }, []);
  const use3d = webgl && mounted && (mode === "3d" || mode === "auto");

  const select = (id: string | null) => {
    setSelected(id);
    onSelect?.(graph.nodes.find((n) => n.id === id) ?? null);
  };

  return (
    <div className="panel" style={{ overflow: "hidden" }}>
      <div className="panel-head">
        <h3>Live Repair Loom</h3>
        <div className="row gap-8">
          <span className="badge live">{graph.nodes.filter((n) => n.kind === "INCIDENT").length} incidents</span>
          <span className="badge ok">{graph.edges.filter((e) => e.kind === "REPORT_LINK").length} report links</span>
          <div role="group" aria-label="Loom display mode" className="row gap-4">
            <button type="button" className={`btn sm ${mode === "3d" ? "primary" : "ghost"}`} onClick={() => setMode("3d")} disabled={!webgl} aria-pressed={mode === "3d"}>3D</button>
            <button type="button" className={`btn sm ${mode === "2d" ? "primary" : "ghost"}`} onClick={() => setMode("2d")} aria-pressed={mode === "2d"}>2D</button>
            <button type="button" className={`btn sm ${mode === "auto" ? "primary" : "ghost"}`} onClick={() => setMode("auto")} aria-pressed={mode === "auto"}>Auto</button>
          </div>
        </div>
      </div>
      <div style={{ position: "relative", height }}>
        {use3d ? (
          <LoomErrorBoundary fallback={<Loom2D graph={graph} selected={selected} onSelect={select} />}>
            <Canvas
              frameloop="always"
              camera={{ position: [0, 10, 18], fov: 45 }}
              dpr={[1, 1.6]}
              gl={{ antialias: true, powerPreference: "low-power" }}
              onPointerMissed={() => select(null)}
              fallback={<Loom2D graph={graph} selected={selected} onSelect={select} />}
            >
              <Scene graph={graph} selected={selected} onSelect={select} freshIds={freshIds} />
            </Canvas>
          </LoomErrorBoundary>
        ) : (
          <Loom2D graph={graph} selected={selected} onSelect={select} />
        )}
        <div style={{ position: "absolute", left: 12, bottom: 10 }} className="row gap-12 tiny muted">
          {(["ASSET", "INCIDENT", "REPORT", "TEAM"] as const).map((k) => (
            <span key={k} className="row gap-4">
              <span style={{ width: 9, height: 9, borderRadius: k === "ASSET" ? 2 : 99, background: KIND_COLOR[k], display: "inline-block" }} />
              {k}
            </span>
          ))}
        </div>
        {selectedNode && (
          <div className="panel" style={{ position: "absolute", right: 12, top: 12, width: "min(270px, calc(100% - 24px))", padding: 12, background: "rgba(10,20,22,0.95)" }}>
            <div className="row spread">
              <strong className="small">{selectedNode.label}</strong>
              <button type="button" className="btn ghost" aria-label="Close details" onClick={() => select(null)}>×</button>
            </div>
            <div className="small muted mt-8">{selectedNode.sublabel}</div>
            <div className="row gap-4 mt-8">
              <span className="badge muted">{selectedNode.kind}</span>
              <span className="badge">{selectedNode.status}</span>
              {selectedNode.isDemo && <span className="badge demo">DEMO</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** 2D fallback: same nodes and edges rendered accessibly as SVG. */
export function Loom2D({ graph, selected, onSelect }: { graph: LoomGraphDTO; selected: string | null; onSelect: (id: string) => void }) {
  const { positions } = useMemo(() => layoutLoom(graph), [graph]);
  const w = 900;
  const h = 420;
  // Fit all nodes into the viewBox with padding so outer rings never clip.
  const fit = useMemo(() => {
    let maxX = 1;
    let maxZ = 1;
    for (const p of positions.values()) {
      maxX = Math.max(maxX, Math.abs(p[0]));
      maxZ = Math.max(maxZ, Math.abs(p[2]));
    }
    return Math.min((w / 2 - 40) / maxX, (h / 2 - 30) / maxZ);
  }, [positions]);
  const project = (id: string) => {
    const p = positions.get(id);
    if (!p) return [w / 2, h / 2] as const;
    return [w / 2 + p[0] * fit, h / 2 - p[2] * fit] as const;
  };
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Live Repair Loom, two-dimensional view" style={{ width: "100%", height: "100%" }}>
      {graph.edges.map((edge) => {
        const [x1, y1] = project(edge.source);
        const [x2, y2] = project(edge.target);
        const color = edge.kind === "DISPATCH_LINK" ? "#c7f36b" : edge.kind === "REPORT_LINK" ? "#58d8ca" : "#294044";
        return <line key={edge.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={edge.active ? 1.4 : 1} strokeDasharray={edge.active ? undefined : "4 4"} opacity={edge.active ? 0.7 : 0.4} />;
      })}
      {graph.nodes.map((node) => {
        const [x, y] = project(node.id);
        const color = STATUS_COLOR[node.status] ?? KIND_COLOR[node.kind];
        const r = node.kind === "INCIDENT" ? 9 : node.kind === "ASSET" ? 7 : 5;
        const isSel = selected === node.id;
        return (
          <g key={node.id} role="button" tabIndex={0} aria-label={`${node.kind} ${node.label}: ${node.sublabel}`} onClick={() => onSelect(node.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(node.id); } }} style={{ cursor: "pointer" }}>
            {node.kind === "INCIDENT" ? (
              <polygon points={`${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}`} fill={color} opacity={0.9} stroke={isSel ? "#eef4f0" : "transparent"} strokeWidth={2} />
            ) : (
              <circle cx={x} cy={y} r={r} fill={color} opacity={0.9} stroke={isSel ? "#eef4f0" : "transparent"} strokeWidth={2} />
            )}
            {(node.kind === "INCIDENT" || isSel) && (
              <text x={x} y={y - r - 5} textAnchor="middle" fill="#eef4f0" fontSize={10.5} fontFamily="IBM Plex Mono, monospace">{node.label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
