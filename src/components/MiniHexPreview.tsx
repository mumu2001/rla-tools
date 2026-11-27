import React from 'react';
import { COMPANY_MAP } from '../data/companies';
import { TILE_COLOR_META } from '../data/trackTiles';
import {
  buildPortArcPath,
  edgeMidpoint,
  getTriHexWorldCoords,
  hexToPixel,
  hexVertices,
  rotateEdgeCW,
} from '../engine/hex';
import type { TrackTileDef, TriHexModuleDef } from '../types/game';

interface TrackTilePreviewProps {
  tile: TrackTileDef;
  rotation?: number;
  size?: number;
}

export const TrackTilePreview: React.FC<TrackTilePreviewProps> = ({
  tile,
  rotation = 0,
  size = 56,
}) => {
  const r = 24;
  const verts = hexVertices(0, 0, r);
  const poly = verts.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ');
  const meta = TILE_COLOR_META[tile.color];

  const rotatePt = (x: number, y: number) => {
    const rad = (rotation * 60 * Math.PI) / 180;
    return {
      x: x * Math.cos(rad) - y * Math.sin(rad),
      y: x * Math.sin(rad) + y * Math.cos(rad),
    };
  };

  const getXY = (ep: TrackTileDef['segments'][number]['a']) => {
    if (ep.type === 'port') {
      return edgeMidpoint(rotateEdgeCW(ep.edge, rotation), r);
    }
    const nd = tile.nodes.find((n) => n.id === ep.nodeId);
    if (!nd) return { x: 0, y: 0 };
    const rotNd = rotatePt(nd.x * r, nd.y * r);
    return { x: rotNd.x, y: rotNd.y };
  };

  const clipId = `mini-hex-clip-${tile.id}`;
  return (
    <svg width={size} height={size} viewBox="-28 -28 56 56">
      <defs>
        <clipPath id={clipId}>
          <polygon points={poly} />
        </clipPath>
      </defs>
      <polygon points={poly} fill={meta.fill} stroke={meta.stroke} strokeWidth={1.8} />
      <g clipPath={`url(#${clipId})`}>
        {tile.segments.map((seg, i) => {
          const a = getXY(seg.a);
          const b = getXY(seg.b);
          const d =
            seg.a.type === 'port' && seg.b.type === 'port'
              ? buildPortArcPath(
                  rotateEdgeCW(seg.a.edge, rotation),
                  rotateEdgeCW(seg.b.edge, rotation),
                  a,
                  b,
                  r
                )
              : `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
          return (
            <path
              key={i}
              d={d}
              fill="none"
              stroke="#1e293b"
              strokeWidth={3.2}
              strokeLinecap="butt"
            />
          );
        })}
      </g>
      {tile.nodes.map((nd) => {
        const pt = rotatePt(nd.x * r, nd.y * r);
        if (nd.kind === 'junction') {
          return <circle key={nd.id} cx={pt.x} cy={pt.y} r={2.5} fill="#1e293b" />;
        }
        if (nd.kind === 'town') {
          return (
            <circle
              key={nd.id}
              cx={pt.x}
              cy={pt.y}
              r={5}
              fill="#fff"
              stroke="#0f172a"
              strokeWidth={1.8}
            />
          );
        }
        const slots = nd.slots ?? 1;
        const isMultiCity = tile.nodes.filter((n) => n.kind === 'city').length > 1;
        if (slots === 3) {
          const pts: [number, number][] = [
            [pt.x, pt.y - 5.0],
            [pt.x - 4.3, pt.y + 2.5],
            [pt.x + 4.3, pt.y + 2.5],
          ];
          const polyPts = pts.map(([x, y]) => `${x},${y}`).join(' ');
          return (
            <g key={nd.id}>
              <polygon
                points={polyPts}
                fill="#0f172a"
                stroke="#0f172a"
                strokeWidth={10.4}
                strokeLinejoin="round"
              />
              {pts.map(([x, y], idx) => (
                <circle key={idx} cx={x} cy={y} r={3.8} fill="#fff" />
              ))}
            </g>
          );
        }
        if (slots >= 4) {
          return (
            <g key={nd.id}>
              <rect x={pt.x - 9.5} y={pt.y - 9.5} width={19} height={19} rx={5.5} fill="#0f172a" />
              <circle cx={pt.x - 4.2} cy={pt.y - 4.2} r={3.5} fill="#fff" />
              <circle cx={pt.x + 4.2} cy={pt.y - 4.2} r={3.5} fill="#fff" />
              <circle cx={pt.x - 4.2} cy={pt.y + 4.2} r={3.5} fill="#fff" />
              <circle cx={pt.x + 4.2} cy={pt.y + 4.2} r={3.5} fill="#fff" />
            </g>
          );
        }
        if (slots === 2) {
          if (tile.specialFor === 'mine') {
            const leftOff = rotatePt(-5.5, 0);
            const rightOff = rotatePt(5.5, 0);
            return (
              <g key={nd.id}>
                <rect
                  x={pt.x - 12}
                  y={pt.y - 6.5}
                  width={24}
                  height={13}
                  rx={6.5}
                  transform={rotation ? `rotate(${rotation * 60} ${pt.x} ${pt.y})` : undefined}
                  fill="#0f172a"
                />
                <circle cx={pt.x + leftOff.x} cy={pt.y + leftOff.y} r={5} fill="#fff" />
                <circle cx={pt.x + rightOff.x} cy={pt.y + rightOff.y} r={5} fill="#fff" />
              </g>
            );
          }
          if (tile.specialFor === 'port') {
            const topOff = rotatePt(0, -5.1);
            const botOff = rotatePt(0, 5.1);
            return (
              <g key={nd.id}>
                <rect
                  x={pt.x - 5.9}
                  y={pt.y - 11}
                  width={11.8}
                  height={22}
                  rx={5.9}
                  transform={rotation ? `rotate(${rotation * 60} ${pt.x} ${pt.y})` : undefined}
                  fill="#0f172a"
                />
                <circle cx={pt.x + topOff.x} cy={pt.y + topOff.y} r={4.7} fill="#fff" />
                <circle cx={pt.x + botOff.x} cy={pt.y + botOff.y} r={4.7} fill="#fff" />
              </g>
            );
          }
          if (isMultiCity) {
            return (
              <g key={nd.id}>
                <rect x={pt.x - 8} y={pt.y - 4.5} width={16} height={9} rx={4.5} fill="#0f172a" />
                <circle cx={pt.x - 3.7} cy={pt.y} r={3.3} fill="#fff" />
                <circle cx={pt.x + 3.7} cy={pt.y} r={3.3} fill="#fff" />
              </g>
            );
          }
          return (
            <g key={nd.id}>
              <rect
                x={pt.x - 12}
                y={pt.y - 6.5}
                width={24}
                height={13}
                rx={6.5}
                fill="#0f172a"
              />
              <circle cx={pt.x - 5.5} cy={pt.y} r={5} fill="#fff" />
              <circle cx={pt.x + 5.5} cy={pt.y} r={5} fill="#fff" />
            </g>
          );
        }
        return (
          <circle
            key={nd.id}
            cx={pt.x}
            cy={pt.y}
            r={6.2}
            fill="#fff"
            stroke="#0f172a"
            strokeWidth={1.8}
          />
        );
      })}
      {tile.specialFor === 'capital' && (
        <g pointerEvents="none">
          <circle cx={0} cy={-15.5} r={5.4} fill="#0f172a" />
          <text x={0} y={-13} textAnchor="middle" fontSize={6.5} fontWeight={900} fill="#ffffff">
            {tile.color === 'yellow' ? 40 : tile.color === 'green' ? 50 : tile.color === 'purple' ? 60 : 70}
          </text>
          <circle cx={0} cy={15.5} r={5.2} fill="#0f172a" />
          <text x={0} y={18} textAnchor="middle" fontSize={7} fontWeight={900} fill="#ffffff">
            ★
          </text>
        </g>
      )}
      {tile.specialFor === 'mine' && (() => {
        const pos = rotatePt(0.45 * r, -0.23 * r);
        return (
          <g transform={`translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`} pointerEvents="none">
            <circle r={4.6} fill="#fef3c7" stroke="#451a03" strokeWidth={1.2} />
            <line x1={-2.2} y1={2.2} x2={2.2} y2={-2.2} stroke="#451a03" strokeWidth={1.2} />
            <line x1={2.2} y1={2.2} x2={-2.2} y2={-2.2} stroke="#451a03" strokeWidth={1.2} />
          </g>
        );
      })()}
      {tile.specialFor === 'port' && (() => {
        const isTwoSlotPort = tile.nodes.some((n) => (n.slots ?? 1) >= 2);
        const pos = isTwoSlotPort ? rotatePt(-0.22 * r, -0.55 * r) : rotatePt(-0.34 * r, -0.25 * r);
        const revPos = isTwoSlotPort ? rotatePt(0.22 * r, -0.55 * r) : rotatePt(0.32 * r, -0.3 * r);
        const val = typeof tile.nodes[0]?.value === 'number' ? tile.nodes[0].value : 60;
        return (
          <g pointerEvents="none">
            <circle cx={pos.x} cy={pos.y} r={4.5} fill="#7ba7cc" stroke="#1e3a5f" strokeWidth={1.2} />
            <circle cx={revPos.x} cy={revPos.y} r={4.8} fill="#0f172a" />
            <text x={revPos.x} y={revPos.y + 2} textAnchor="middle" fontSize={5.8} fontWeight={900} fill="#fff">
              {val}
            </text>
          </g>
        );
      })()}
    </svg>
  );
};

interface TriHexPreviewProps {
  moduleDef: TriHexModuleDef;
  rotation?: number;
  size?: number;
}

const TERRAIN_COLORS: Record<string, string> = {
  plain: '#e6d8c3',
  hill: '#d9c6a5',
  mountain: '#cabba3',
  water: '#6c9ec7',
  offboard: '#c62828',
  blackBorder: '#18181b',
  void: '#0f172a',
};

export const TriHexPreview: React.FC<TriHexPreviewProps> = ({
  moduleDef,
  rotation = 0,
  size = 68,
}) => {
  const r = 14;
  const coords = getTriHexWorldCoords(0, 0, rotation, moduleDef.cells.length);
  const centers = coords.map((c) => hexToPixel(c.q, c.r, r));
  const avgX = centers.reduce((s, p) => s + p.x, 0) / centers.length;
  const avgY = centers.reduce((s, p) => s + p.y, 0) / centers.length;

  return (
    <svg width={size} height={size} viewBox="-34 -34 68 68">
      <g transform={`translate(${(-avgX).toFixed(1)}, ${(-avgY).toFixed(1)})`}>
        {coords.map((_, i) => {
          const cell = moduleDef.cells[i];
          const pt = centers[i];
          const verts = hexVertices(pt.x, pt.y, r);
          const poly = verts.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ');
          const cellFill = cell.preprintedColor
            ? TILE_COLOR_META[cell.preprintedColor].fill
            : TERRAIN_COLORS[cell.terrain] ?? '#f3efe0';
          return (
            <g key={i}>
              <polygon
                points={poly}
                fill={cellFill}
                stroke="#475569"
                strokeWidth={1}
              />
              {cell.blackBorderEdges.map((edge) => {
                const rotEdge = rotateEdgeCW(edge, rotation);
                const v1 = verts[rotEdge];
                const v2 = verts[(rotEdge + 1) % 6];
                return (
                  <line
                    key={edge}
                    x1={v1.x}
                    y1={v1.y}
                    x2={v2.x}
                    y2={v2.y}
                    stroke="#020617"
                    strokeWidth={2.5}
                  />
                );
              })}
              {cell.minorHome ? (
                <g>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={6.2}
                    fill={COMPANY_MAP[cell.minorHome].color}
                    stroke="#0f172a"
                    strokeWidth={1.2}
                  />
                  <text
                    x={pt.x}
                    y={pt.y + 2}
                    textAnchor="middle"
                    fontSize={5.2}
                    fontWeight={800}
                    fill={COMPANY_MAP[cell.minorHome].textColor}
                  >
                    {cell.minorHome}
                  </text>
                </g>
              ) : (
                (cell.feature === 'city' ||
                  cell.feature === 'capital' ||
                  cell.feature === 'mine' ||
                  cell.feature === 'port') && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={4.5}
                    fill="#ffffff"
                    stroke="#0f172a"
                    strokeWidth={1.3}
                  />
                )
              )}
              {cell.feature === 'town' && (
                <circle cx={pt.x} cy={pt.y} r={3} fill="#0f172a" />
              )}
              {cell.feature === 'offboard' && (
                <rect x={pt.x - 5} y={pt.y - 4} width={10} height={8} rx={2} fill="#f59e0b" />
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
};

export const CapitalTilePreview: React.FC<{ size?: number }> = ({ size = 56 }) => {
  const r = 24;
  const verts = hexVertices(0, 0, r);
  const poly = verts.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ');
  return (
    <svg width={size} height={size} viewBox="-28 -28 56 56">
      <polygon points={poly} fill="#e6d8c3" stroke="#475569" strokeWidth={1.6} />
      <circle cx={0} cy={0} r={10} fill="#0f172a" />
      <circle cx={0} cy={0} r={8.5} fill="none" stroke="#e6d8c3" strokeWidth={1} />
      <text x={0} y={3.8} textAnchor="middle" fontSize={11.5} fontWeight={900} fill="#ffffff">
        ★
      </text>
    </svg>
  );
};
