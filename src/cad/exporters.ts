/**
 * BenchCraft CAD Studio — Real Browser Exporters (Binary STL, 3MF, OBJ, 2D Laser SVG) & STL Importer.
 * Automatically converts Three.js Y-up coordinates into standard 3D-printing Z-up millimeters!
 */

import * as THREE from 'three';
import { strToU8, zipSync } from 'fflate';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Converts Three.js Y-up BufferGeometry into 3D-printer Z-up coordinates:
 * (x, y_up, z_depth) -> (x, -z_depth, y_up) preserving right-handed winding!
 */
function toPrinterZUpPositions(geom: THREE.BufferGeometry): Float32Array {
  const nonIdx = geom.index ? geom.toNonIndexed() : geom;
  const pos = nonIdx.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    out[i * 3] = pos.getX(i);
    out[i * 3 + 1] = -pos.getZ(i);
    out[i * 3 + 2] = pos.getY(i);
  }
  if (nonIdx !== geom) nonIdx.dispose();
  return out;
}

export function exportBinarySTL(geom: THREE.BufferGeometry, baseName: string): void {
  const verts = toPrinterZUpPositions(geom);
  const triCount = Math.floor(verts.length / 9);
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);

  // 80-byte ASCII header
  const header = 'BenchCraft CAD Studio Binary STL (units: mm, Z-up)';
  for (let i = 0; i < header.length && i < 80; i++) {
    view.setUint8(i, header.charCodeAt(i));
  }
  view.setUint32(80, triCount, true);

  let offset = 84;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    a.set(verts[base], verts[base + 1], verts[base + 2]);
    b.set(verts[base + 3], verts[base + 4], verts[base + 5]);
    c.set(verts[base + 6], verts[base + 7], verts[base + 8]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();

    view.setFloat32(offset, n.x, true); offset += 4;
    view.setFloat32(offset, n.y, true); offset += 4;
    view.setFloat32(offset, n.z, true); offset += 4;

    view.setFloat32(offset, a.x, true); offset += 4;
    view.setFloat32(offset, a.y, true); offset += 4;
    view.setFloat32(offset, a.z, true); offset += 4;

    view.setFloat32(offset, b.x, true); offset += 4;
    view.setFloat32(offset, b.y, true); offset += 4;
    view.setFloat32(offset, b.z, true); offset += 4;

    view.setFloat32(offset, c.x, true); offset += 4;
    view.setFloat32(offset, c.y, true); offset += 4;
    view.setFloat32(offset, c.z, true); offset += 4;

    view.setUint16(offset, 0, true); offset += 2;
  }

  triggerDownload(
    new Blob([buffer], { type: 'application/octet-stream' }),
    `${baseName.replace(/[^a-z0-9-_]+/gi, '_')}.stl`
  );
}

/**
 * Exports a genuine, slicer-compatible .3mf ZIP package (OrcaSlicer / Bambu Studio / PrusaSlicer / Cura).
 */
export function export3MF(geom: THREE.BufferGeometry, baseName: string): void {
  const verts = toPrinterZUpPositions(geom);
  const triCount = Math.floor(verts.length / 9);

  // Deduplicate vertices to keep 3MF crisp and lightweight
  const vertMap = new Map<string, number>();
  const uniqueVerts: string[] = [];
  const triangles: string[] = [];

  const getIdx = (x: number, y: number, z: number): number => {
    const rx = Math.round(x * 1000) / 1000;
    const ry = Math.round(y * 1000) / 1000;
    const rz = Math.round(z * 1000) / 1000;
    const key = `${rx},${ry},${rz}`;
    const existing = vertMap.get(key);
    if (existing !== undefined) return existing;
    const idx = uniqueVerts.length;
    vertMap.set(key, idx);
    uniqueVerts.push(`        <vertex x="${rx}" y="${ry}" z="${rz}" />`);
    return idx;
  };

  for (let t = 0; t < triCount; t++) {
    const b = t * 9;
    const v1 = getIdx(verts[b], verts[b + 1], verts[b + 2]);
    const v2 = getIdx(verts[b + 3], verts[b + 4], verts[b + 5]);
    const v3 = getIdx(verts[b + 6], verts[b + 7], verts[b + 8]);
    if (v1 !== v2 && v2 !== v3 && v1 !== v3) {
      triangles.push(`        <triangle v1="${v1}" v2="${v2}" v3="${v3}" />`);
    }
  }

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>`;

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Application">BenchCraft CAD Studio (benchcraft.cloud/cad)</metadata>
  <metadata name="Title">${baseName.replace(/[<>&"]/g, '')}</metadata>
  <resources>
    <object id="1" type="model">
      <mesh>
        <vertices>
${uniqueVerts.join('\n')}
        </vertices>
        <triangles>
${triangles.join('\n')}
        </triangles>
      </mesh>
    </object>
  </resources>
  <build>
    <item objectid="1" />
  </build>
</model>`;

  const zipped = zipSync({
    '[Content_Types].xml': strToU8(contentTypesXml),
    '_rels/.rels': strToU8(relsXml),
    '3D/3dmodel.model': strToU8(modelXml),
  });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);

  triggerDownload(
    new Blob([copy], { type: 'model/3mf' }),
    `${baseName.replace(/[^a-z0-9-_]+/gi, '_')}.3mf`
  );
}

export function exportOBJ(geom: THREE.BufferGeometry, baseName: string): void {
  const verts = toPrinterZUpPositions(geom);
  const triCount = Math.floor(verts.length / 9);
  const lines: string[] = [
    '# BenchCraft CAD Studio Wavefront OBJ (units: mm, Z-up)',
    `o ${baseName.replace(/[^a-z0-9-_]+/gi, '_')}`,
  ];
  for (let i = 0; i < verts.length; i += 3) {
    lines.push(
      `v ${verts[i].toFixed(4)} ${verts[i + 1].toFixed(4)} ${verts[i + 2].toFixed(4)}`
    );
  }
  for (let t = 0; t < triCount; t++) {
    const a = t * 3 + 1;
    lines.push(`f ${a} ${a + 1} ${a + 2}`);
  }
  triggerDownload(
    new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
    `${baseName.replace(/[^a-z0-9-_]+/gi, '_')}.obj`
  );
}

/**
 * Exports a 1:1 millimeter Top-Down 2D Laser/CNC SVG projection of the model's silhouette/horizontal faces.
 */
export function exportTopDownSVG(geom: THREE.BufferGeometry, baseName: string): void {
  const nonIdx = geom.index ? geom.toNonIndexed() : geom;
  const pos = nonIdx.getAttribute('position') as THREE.BufferAttribute;
  nonIdx.computeBoundingBox();
  const bb = nonIdx.boundingBox || new THREE.Box3();
  const pad = 4;
  const minX = bb.min.x - pad;
  const minZ = bb.min.z - pad;
  const w = Math.max(10, bb.max.x - bb.min.x + pad * 2);
  const h = Math.max(10, bb.max.z - bb.min.z + pad * 2);

  // Extract boundary edges of upward-facing horizontal triangles for crisp laser/CNC outlines
  const edgeCounts = new Map<string, { x1: number; y1: number; x2: number; y2: number; count: number }>();
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  const addEdge = (p1: THREE.Vector3, p2: THREE.Vector3) => {
    const ax = Math.round(p1.x * 100) / 100;
    const ay = Math.round(p1.z * 100) / 100;
    const bx = Math.round(p2.x * 100) / 100;
    const by = Math.round(p2.z * 100) / 100;
    if (ax === bx && ay === by) return;
    const k1 = `${ax},${ay}`;
    const k2 = `${bx},${by}`;
    const key = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
    const prev = edgeCounts.get(key);
    if (prev) prev.count++;
    else edgeCounts.set(key, { x1: ax, y1: ay, x2: bx, y2: by, count: 1 });
  };

  const triCount = Math.floor(pos.count / 3);
  for (let t = 0; t < triCount; t++) {
    vA.fromBufferAttribute(pos, t * 3);
    vB.fromBufferAttribute(pos, t * 3 + 1);
    vC.fromBufferAttribute(pos, t * 3 + 2);
    ab.subVectors(vB, vA);
    ac.subVectors(vC, vA);
    n.crossVectors(ab, ac).normalize();
    if (n.y > 0.85) {
      addEdge(vA, vB);
      addEdge(vB, vC);
      addEdge(vC, vA);
    }
  }
  if (nonIdx !== geom) nonIdx.dispose();

  const lineEls: string[] = [];
  for (const e of edgeCounts.values()) {
    if (e.count === 1) {
      lineEls.push(
        `  <line x1="${(e.x1 - minX).toFixed(2)}" y1="${(e.y1 - minZ).toFixed(2)}" x2="${(e.x2 - minX).toFixed(2)}" y2="${(e.y2 - minZ).toFixed(2)}" />`
      );
    }
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(2)}mm" height="${h.toFixed(2)}mm" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}">
  <!-- BenchCraft CAD Studio 1:1 mm Top-Down Laser/CNC Projection -->
  <g stroke="#B45309" stroke-width="0.2" fill="none" stroke-linecap="round">
${lineEls.join('\n')}
  </g>
</svg>`;

  triggerDownload(
    new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
    `${baseName.replace(/[^a-z0-9-_]+/gi, '_')}_laser.svg`
  );
}

/**
 * Parses a user-uploaded Binary or ASCII STL file into centered, bed-grounded Three.js Y-up vertex positions.
 */
export async function parseSTLFile(file: File): Promise<{ name: string; positions: number[] }> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  let positions: number[] = [];

  // Heuristic: binary STL has exact byte length 84 + 50 * triCount
  const expectedTriCount = buf.byteLength >= 84 ? view.getUint32(80, true) : 0;
  const isBinary =
    buf.byteLength >= 84 &&
    expectedTriCount > 0 &&
    84 + expectedTriCount * 50 === buf.byteLength;

  if (isBinary) {
    const capped = Math.min(expectedTriCount, 120000);
    positions = new Array(capped * 9);
    let outIdx = 0;
    let offset = 84;
    for (let t = 0; t < capped; t++) {
      offset += 12; // skip normal
      for (let v = 0; v < 3; v++) {
        const x = view.getFloat32(offset, true); offset += 4;
        const yStl = view.getFloat32(offset, true); offset += 4;
        const zStl = view.getFloat32(offset, true); offset += 4;
        // Convert Z-up STL -> Y-up Three.js: (x, z_up, -y_depth)
        positions[outIdx++] = x;
        positions[outIdx++] = zStl;
        positions[outIdx++] = -yStl;
      }
      offset += 2; // attribute byte count
    }
  } else {
    const text = new TextDecoder().decode(bytes);
    const re = /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const x = Number(m[1]);
      const yStl = Number(m[2]);
      const zStl = Number(m[3]);
      positions.push(x, zStl, -yStl);
      if (positions.length >= 120000 * 9) break;
    }
  }

  if (positions.length < 9) {
    throw new Error('Could not parse any 3D triangles from this STL file.');
  }

  // Center X/Z around 0 and ground bottom at Y = 0
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i] < minX) minX = positions[i];
    if (positions[i] > maxX) maxX = positions[i];
    if (positions[i + 1] < minY) minY = positions[i + 1];
    if (positions[i + 2] < minZ) minZ = positions[i + 2];
    if (positions[i + 2] > maxZ) maxZ = positions[i + 2];
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] -= cx;
    positions[i + 1] -= minY;
    positions[i + 2] -= cz;
  }

  return {
    name: file.name.replace(/\.stl$/i, '').slice(0, 48) || 'Imported Mesh',
    positions,
  };
}
