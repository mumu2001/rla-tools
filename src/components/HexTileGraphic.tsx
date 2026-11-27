import React from 'react';
import { COMPANY_MAP } from '../data/companies';
import { TILE_COLOR_META } from '../data/trackTiles';
import type { ResolvedHex } from '../engine/board';
import { buildPortArcPath, edgeMidpoint, hexVertices } from '../engine/hex';
import type { CompanyId, TrackSegmentDef } from '../types/game';

interface HexTileGraphicProps {
  hex: ResolvedHex;
  cx: number;
  cy: number;
  radius: number;
  tokensMap: Record<string, CompanyId[]>;
  selected?: boolean;
  highlightedSegments?: Map<string, string>;
  highlightedStops?: Map<string, { color: string; skipped?: boolean }>;
  onClick?: () => void;
}

function getEndpointXY(
  ep: TrackSegmentDef['a'],
  nodes: ResolvedHex['nodes'],
  radius: number
): { x: number; y: number } {
  if (ep.type === 'port') {
    return edgeMidpoint(ep.edge, radius);
  }
  const nd = nodes.find((n) => n.id === ep.nodeId);
  if (!nd) return { x: 0, y: 0 };
  return { x: nd.x * radius, y: nd.y * radius };
}

function getTerrainFill(hex: ResolvedHex): string {
  if (hex.tileDef) {
    return TILE_COLOR_META[hex.tileDef.color].fill;
  }
  if (hex.base.preprintedColor) {
    return TILE_COLOR_META[hex.base.preprintedColor].fill;
  }
  switch (hex.base.terrain) {
    case 'plain':
      return '#e6d8c3';
    case 'hill':
      return '#d9c6a5';
    case 'mountain':
      return '#e2d5c1';
    case 'water':
      return hex.base.feature === 'port' ? '#7ba7cc' : '#6c9ec7';
    case 'offboard':
      return '#c62828';
    case 'blackBorder':
      return 'url(#black-border-pattern)';
    case 'void':
      return '#0f172a';
  }
}

function rotatePoint(x: number, y: number, rotation: number): { x: number; y: number } {
  const rad = (rotation * 60 * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: x * cos - y * sin,
    y: x * sin + y * cos,
  };
}

export const HexTileGraphic: React.FC<HexTileGraphicProps> = ({
  hex,
  cx,
  cy,
  radius,
  tokensMap,
  selected = false,
  highlightedSegments,
  highlightedStops,
  onClick,
}) => {
  const verts = hexVertices(0, 0, radius);
  const polyPoints = verts.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ');
  const fill = getTerrainFill(hex);

  return (
    <g
      transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`}
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : 'default' }}
    >
      {/* Base Hex Polygon */}
      <polygon
        points={polyPoints}
        fill={fill}
        stroke={selected ? '#06b6d4' : '#475569'}
        strokeWidth={selected ? 3.5 : 1.3}
      />

      {/* Mountain Contours (40) */}
      {!hex.tileDef && hex.base.terrain === 'mountain' && (
        <g pointerEvents="none" opacity={0.7}>
          <polygon
            points="-26,-6 -10,-24 16,-22 28,2 14,24 -18,20"
            fill="none"
            stroke="#452719"
            strokeWidth={1.6}
          />
          <polygon
            points="-19,-4 -6,-17 11,-15 20,1 9,16 -12,13"
            fill="none"
            stroke="#452719"
            strokeWidth={1.3}
          />
          <polygon
            points="-11,-2 -3,-10 7,-9 12,1 5,9 -7,7"
            fill="none"
            stroke="#452719"
            strokeWidth={1.1}
          />
          {!hex.base.minorHome && (
            <text y={4} textAnchor="middle" fontSize={12} fontWeight={800} fill="#991b1b">
              40
            </text>
          )}
        </g>
      )}

      {/* PORT Harbor Anchor Emblem & Shared Revenue Badge (#7 / PORT-G / NP-B) */}
      {((hex.base.feature === 'port' && hex.base.terrain === 'plain') ||
        hex.tileDef?.specialFor === 'port') && (() => {
        const emRot = hex.laidTile?.rotation ?? hex.base.rotation;
        const isTwoSlotPort = hex.tileDef?.specialFor === 'port' && hex.nodes.some((n) => n.slots >= 2);
        const anchorPos = isTwoSlotPort
          ? rotatePoint(-0.22 * radius, -0.55 * radius, emRot)
          : rotatePoint(-0.34 * radius, -0.2 * radius, emRot);
        const revPos = isTwoSlotPort
          ? rotatePoint(0.22 * radius, -0.55 * radius, emRot)
          : rotatePoint(0.28 * radius, -0.3 * radius, emRot);
        const portVal = hex.nodes.find((n) => n.kind === 'city')?.totalValue ?? 30;
        return (
          <g pointerEvents="none">
            <g transform={`translate(${anchorPos.x.toFixed(1)}, ${anchorPos.y.toFixed(1)})`}>
              <circle r={9.5} fill="#7ba7cc" stroke="#1e3a5f" strokeWidth={1.6} />
              {/* Vector Anchor */}
              <circle cx={0} cy={-4.2} r={1.5} fill="none" stroke="#0f172a" strokeWidth={1.3} />
              <line x1={0} y1={-2.7} x2={0} y2={5} stroke="#0f172a" strokeWidth={1.5} strokeLinecap="round" />
              <line x1={-3} y1={-1} x2={3} y2={-1} stroke="#0f172a" strokeWidth={1.3} strokeLinecap="round" />
              <path
                d="M -4.5 1.5 A 4.8 4.8 0 0 0 4.5 1.5"
                fill="none"
                stroke="#0f172a"
                strokeWidth={1.5}
                strokeLinecap="round"
              />
            </g>
            <g transform={`translate(${revPos.x.toFixed(1)}, ${revPos.y.toFixed(1)})`}>
              <circle r={10} fill="#0f172a" stroke="#ffffff" strokeWidth={1.4} />
              <text y={3.5} textAnchor="middle" fontSize={10} fontWeight={800} fill="#fde047">
                {portVal}
              </text>
            </g>
          </g>
        );
      })()}

      {/* MINING Crossed Pickaxes Emblem (#2 / EM-G / EM-B / EM-GY) */}
      {(hex.base.feature === 'mine' || hex.tileDef?.specialFor === 'mine') && (() => {
        const pos = rotatePoint(0.44 * radius, -0.22 * radius, hex.laidTile?.rotation ?? hex.base.rotation);
        return (
          <g transform={`translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`} pointerEvents="none">
            <circle r={10.5} fill="#fef3c7" stroke="#451a03" strokeWidth={1.6} />
            {/* Vector Crossed Pickaxes */}
            <line x1={-4.5} y1={4.5} x2={4.5} y2={-4.5} stroke="#451a03" strokeWidth={1.6} strokeLinecap="round" />
            <line x1={4.5} y1={4.5} x2={-4.5} y2={-4.5} stroke="#451a03" strokeWidth={1.6} strokeLinecap="round" />
            <path d="M 1.2 -5.8 Q 4.5 -4.5 5.8 -1.2" fill="none" stroke="#451a03" strokeWidth={1.8} strokeLinecap="round" />
            <path d="M -5.8 -1.2 Q -4.5 -4.5 -1.2 -5.8" fill="none" stroke="#451a03" strokeWidth={1.8} strokeLinecap="round" />
          </g>
        );
      })()}

      {/* Track Segments (clipped cleanly inside hex boundary, no white casing) */}
      <g clipPath="url(#hex-tile-clip)" pointerEvents="none">
        {hex.segments.map((seg, idx) => {
          const pA = getEndpointXY(seg.a, hex.nodes, radius);
          const pB = getEndpointXY(seg.b, hex.nodes, radius);
          const segKey = `${hex.base.key}:${idx}`;
          const routeColor = highlightedSegments?.get(segKey);

          if (hex.base.terrain === 'offboard' && !routeColor) {
            const portEp = seg.a.type === 'port' ? seg.a : seg.b.type === 'port' ? seg.b : null;
            if (portEp) {
              const v1 = verts[portEp.edge];
              const v2 = verts[(portEp.edge + 1) % 6];
              const mid = edgeMidpoint(portEp.edge, radius);
              const tip = { x: mid.x * 0.42, y: mid.y * 0.42 };
              const b1 = {
                x: mid.x + (v1.x - mid.x) * 0.22,
                y: mid.y + (v1.y - mid.y) * 0.22,
              };
              const b2 = {
                x: mid.x + (v2.x - mid.x) * 0.22,
                y: mid.y + (v2.y - mid.y) * 0.22,
              };
              return (
                <polygon
                  key={idx}
                  points={`${b1.x.toFixed(1)},${b1.y.toFixed(1)} ${b2.x.toFixed(1)},${b2.y.toFixed(1)} ${tip.x.toFixed(1)},${tip.y.toFixed(1)}`}
                  fill="#0f172a"
                />
              );
            }
          }

          const d =
            seg.a.type === 'port' && seg.b.type === 'port'
              ? buildPortArcPath(seg.a.edge, seg.b.edge, pA, pB, radius)
              : `M ${pA.x.toFixed(1)} ${pA.y.toFixed(1)} L ${pB.x.toFixed(1)} ${pB.y.toFixed(1)}`;

          return (
            <path
              key={idx}
              d={d}
              fill="none"
              stroke={routeColor ?? '#1e293b'}
              strokeWidth={routeColor ? 7 : 5}
              strokeLinecap="butt"
            />
          );
        })}
      </g>

      {/* Explicit Black Border Edges */}
      {hex.base.blackBorderEdges.map((edge) => {
        const v1 = verts[edge];
        const v2 = verts[(edge + 1) % 6];
        return (
          <line
            key={`bb-${edge}`}
            x1={v1.x}
            y1={v1.y}
            x2={v2.x}
            y2={v2.y}
            stroke="#020617"
            strokeWidth={5.5}
            strokeLinecap="round"
            pointerEvents="none"
          />
        );
      })}

      {/* Nodes: Towns, Cities, Offboard */}
      {hex.nodes.map((nd) => {
        const nx = nd.x * radius;
        const ny = nd.y * radius;
        const nKey = `${hex.base.key}:${nd.id}`;
        const toks = tokensMap[nKey] ?? [];
        const stopMark = highlightedStops?.get(nKey);

        if (nd.kind === 'junction') {
          return <circle key={nd.id} cx={nx} cy={ny} r={4} fill="#1e293b" pointerEvents="none" />;
        }

        if (nd.kind === 'town') {
          return (
            <g key={nd.id} transform={`translate(${nx}, ${ny})`} pointerEvents="none">
              <circle
                r={10}
                fill={stopMark ? stopMark.color : '#ffffff'}
                stroke="#0f172a"
                strokeWidth={2.5}
              />
              <text
                y={3.5}
                textAnchor="middle"
                fontSize={10}
                fontWeight={800}
                fill={stopMark ? '#ffffff' : '#0f172a'}
              >
                {nd.totalValue}
              </text>
              {nd.suburbBonus > 0 && (
                <g transform="translate(13, -12)">
                  <rect x={-11} y={-7} width={22} height={14} rx={4} fill="#db2777" />
                  <text y={3} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#fff">
                    +10
                  </text>
                </g>
              )}
            </g>
          );
        }

        if (nd.kind === 'offboard') {
          if (!stopMark) return null;
          return (
            <g key={nd.id} transform={`translate(${nx}, ${ny})`} pointerEvents="none">
              <circle r={6.5} fill={stopMark.color} stroke="#ffffff" strokeWidth={2} />
            </g>
          );
        }

        // City Node (1 to 4 slots)
        const slots = Math.max(1, nd.slots);
        const cityNodes = hex.nodes.filter((n) => n.kind === 'city');
        const isMultiCityHex = cityNodes.length > 1;
        const isMineHex = hex.base.feature === 'mine' || hex.tileDef?.specialFor === 'mine';
        const isVerticalPortCity = hex.tileDef?.specialFor === 'port' && slots === 2;
        const shrinkMultiCity = isMultiCityHex && slots >= 2 && !isVerticalPortCity && !isMineHex;
        const slotRadius =
          slots >= 4 || shrinkMultiCity
            ? 7.5
            : slots === 3
              ? 8.2
              : slots === 2
                ? 10
                : 11;
        const slotSpacing = slots >= 4 || shrinkMultiCity ? 16 : 21;
        const triCenters: [number, number][] = [
          [0, -10.4],
          [-9.0, 5.2],
          [9.0, 5.2],
        ];
        const cols = isVerticalPortCity ? 1 : slots <= 2 ? slots : 2;
        const rows = isVerticalPortCity ? 2 : Math.ceil(slots / 2);
        const slotOrientRot =
          isVerticalPortCity || (isMineHex && slots === 2)
            ? (hex.laidTile?.rotation ?? hex.base.rotation)
            : 0;
        const isSharedPortTile =
          (hex.base.feature === 'port' && hex.base.terrain === 'plain') ||
          hex.tileDef?.specialFor === 'port';
        const showExternalBadge = nd.totalValue > 0 && !isSharedPortTile;

        // Vertex-slot allocator for center-city badges so they never collide with tracks, city box, or each other
        const activePorts = new Set<number>();
        for (const seg of hex.segments) {
          if (seg.a.type === 'port') activePorts.add(seg.a.edge);
          if (seg.b.type === 'port') activePorts.add(seg.b.edge);
        }

        const vertexOrder = [3, 0, 2, 4, 1, 5];
        const sortedVertices = [...vertexOrder].sort((a, b) => {
          const aFree = !activePorts.has((a + 5) % 6) && !activePorts.has(a);
          const bFree = !activePorts.has((b + 5) % 6) && !activePorts.has(b);
          if (aFree !== bFree) return aFree ? -1 : 1;
          return vertexOrder.indexOf(a) - vertexOrder.indexOf(b);
        });

        const getVertexBadgePos = (vIdx: number): { x: number; y: number } => {
          const angleRad = ((-90 + 60 * vIdx) * Math.PI) / 180;
          const dist =
            slots >= 3 ? (vIdx === 0 || vIdx === 3 ? 33 : 36) : 32;
          return {
            x: Number((dist * Math.cos(angleRad)).toFixed(1)),
            y: Number((dist * Math.sin(angleRad)).toFixed(1)),
          };
        };

        let nextSlotCursor = 0;
        const takeBadgePos = () => getVertexBadgePos(sortedVertices[nextSlotCursor++ % 6]);

        let revBadgePos = showExternalBadge ? takeBadgePos() : { x: 0, y: 0 };
        if (isMineHex && showExternalBadge) {
          const emRot = hex.laidTile?.rotation ?? hex.base.rotation;
          revBadgePos =
            nd.id === 'c2'
              ? rotatePoint(-0.44 * radius, 0, emRot)
              : rotatePoint(0, 0.45 * radius, emRot);
        } else if (isMultiCityHex && !isSharedPortTile) {
          const other = cityNodes.find((n) => n.id !== nd.id);
          if (other) {
            const dx = other.x - nd.x;
            const dy = other.y - nd.y;
            const len = Math.hypot(dx, dy) || 1;
            let px = -dy / len;
            let py = dx / len;
            if (nd.x * px + nd.y * py > 0) {
              px = -px;
              py = -py;
            }
            revBadgePos = {
              x: Number((px * 21).toFixed(1)),
              y: Number((py * 21).toFixed(1)),
            };
          }
        }

        const stopBadgePos = stopMark?.skipped ? takeBadgePos() : null;
        const showExternalCapitalBadge = nd.isCapital && (Boolean(hex.tileDef) || Boolean(toks[0]));
        const capitalBadgePos = showExternalCapitalBadge ? takeBadgePos() : null;
        const suburbBadgePos = nd.suburbBonus > 0 ? takeBadgePos() : null;

        return (
          <g key={nd.id} transform={`translate(${nx}, ${ny})`} pointerEvents="none">
            {slots === 3 && (() => {
              const triPts = triCenters.map(([x, y]) => `${x},${y}`).join(' ');
              return (
                <>
                  {stopMark && (
                    <polygon
                      points={triPts}
                      fill="none"
                      stroke={stopMark.color}
                      strokeWidth={2 * (slotRadius + 3.8)}
                      strokeLinejoin="round"
                    />
                  )}
                  <polygon
                    points={triPts}
                    fill="#0f172a"
                    stroke="#0f172a"
                    strokeWidth={2 * (slotRadius + 2)}
                    strokeLinejoin="round"
                  />
                </>
              );
            })()}
            {slots > 1 && slots !== 3 && (() => {
              const boxW = (cols - 1) * slotSpacing + slotRadius * 2 + 4;
              const boxH = (rows - 1) * slotSpacing + slotRadius * 2 + 4;
              return (
                <rect
                  x={-boxW / 2}
                  y={-boxH / 2}
                  width={boxW}
                  height={boxH}
                  rx={rows === 1 ? boxH / 2 : cols === 1 ? boxW / 2 : 9.5}
                  transform={slotOrientRot ? `rotate(${slotOrientRot * 60})` : undefined}
                  fill="#0f172a"
                  stroke={stopMark ? stopMark.color : 'none'}
                  strokeWidth={stopMark ? 2.5 : 0}
                />
              );
            })()}

            {Array.from({ length: slots }).map((_, sIdx) => {
              const col = sIdx % cols;
              const row = Math.floor(sIdx / cols);
              const [rawSx, rawSy] =
                slots === 3
                  ? triCenters[sIdx]
                  : [(col - (cols - 1) / 2) * slotSpacing, (row - (rows - 1) / 2) * slotSpacing];
              const rotSlot = slotOrientRot ? rotatePoint(rawSx, rawSy, slotOrientRot) : { x: rawSx, y: rawSy };
              const sx = rotSlot.x;
              const sy = rotSlot.y;
              const tokId = toks[sIdx];
              const comp = tokId ? COMPANY_MAP[tokId] : undefined;
              const renderCapitalInSlot = nd.isCapital && !hex.tileDef && !comp && sIdx === 0;

              return (
                <g key={sIdx} transform={`translate(${sx}, ${sy})`}>
                  <circle
                    r={slotRadius}
                    fill={comp ? comp.color : renderCapitalInSlot ? '#0f172a' : '#ffffff'}
                    stroke={slots === 1 ? (stopMark ? stopMark.color : '#0f172a') : 'none'}
                    strokeWidth={slots === 1 ? (stopMark ? 3.5 : 2) : 0}
                  />
                  {renderCapitalInSlot && (
                    <>
                      <circle
                        r={slotRadius - 1.8}
                        fill="none"
                        stroke="#e6d8c3"
                        strokeWidth={1.1}
                      />
                      <text y={3.8} textAnchor="middle" fontSize={11.5} fontWeight={900} fill="#ffffff">
                        ★
                      </text>
                    </>
                  )}
                  {comp ? (
                    <text
                      y={
                        comp.kind === 'major'
                          ? slots >= 3 || shrinkMultiCity
                            ? 3.8
                            : 4.8
                          : 3.5
                      }
                      textAnchor="middle"
                      fontSize={
                        comp.kind === 'major'
                          ? slots >= 3 || shrinkMultiCity
                            ? 10.5
                            : 13.5
                          : slots >= 3 || shrinkMultiCity
                            ? 7.5
                            : 9
                      }
                      fontWeight={comp.kind === 'major' ? 900 : 800}
                      fill={comp.textColor}
                      stroke={comp.kind === 'major' ? comp.textColor : 'none'}
                      strokeWidth={comp.kind === 'major' ? 0.45 : 0}
                      paintOrder="stroke"
                    >
                      {comp.id}
                    </text>
                  ) : null}
                </g>
              );
            })}

            {showExternalBadge && (
              <g transform={`translate(${revBadgePos.x}, ${revBadgePos.y})`}>
                <circle r={9} fill="#0f172a" stroke="#ffffff" strokeWidth={1.3} />
                <text y={3.3} textAnchor="middle" fontSize={9.2} fontWeight={800} fill="#fde047">
                  {nd.totalValue}
                </text>
              </g>
            )}

            {capitalBadgePos && (
              <g transform={`translate(${capitalBadgePos.x}, ${capitalBadgePos.y})`}>
                <circle r={8.5} fill="#0f172a" stroke="#ffffff" strokeWidth={1.3} />
                <text y={3.3} textAnchor="middle" fontSize={9.5} fontWeight={900} fill="#ffffff">
                  ★
                </text>
              </g>
            )}

            {suburbBadgePos && (
              <g transform={`translate(${suburbBadgePos.x}, ${suburbBadgePos.y})`}>
                <circle r={9} fill="#db2777" stroke="#ffffff" strokeWidth={1.2} />
                <text y={3} textAnchor="middle" fontSize={7.5} fontWeight={800} fill="#ffffff">
                  +{nd.suburbBonus}
                </text>
              </g>
            )}

            {stopBadgePos && stopMark?.skipped && (
              <g transform={`translate(${stopBadgePos.x}, ${stopBadgePos.y})`}>
                <circle r={9.5} fill="#64748b" stroke="#ffffff" strokeWidth={1.8} />
                <text y={3.3} textAnchor="middle" fontSize={9} fontWeight={800} fill="#ffffff">
                  通過
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Selection Ring */}
      {selected && (
        <polygon
          points={polyPoints}
          fill="none"
          stroke="#06b6d4"
          strokeWidth={4}
          strokeDasharray="6 4"
          pointerEvents="none"
        />
      )}
    </g>
  );
};
