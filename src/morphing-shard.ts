import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

type Point3 = [number, number, number];

export interface MorphingShard {
  geometry: THREE.BufferGeometry;
  edges: THREE.EdgesGeometry;
  update: (time: number, speed: number, amount: number, pulse: number) => void;
}

function mapVerticesToPoints(geometry: THREE.BufferGeometry, points: THREE.Vector3[]): Uint8Array {
  const position = geometry.getAttribute('position');
  const sources = new Uint8Array(position.count);
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    let nearest = 0;
    let nearestDistance = Infinity;
    points.forEach((point, index) => {
      const distance = vertex.distanceToSquared(point);
      if (distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
    });
    sources[i] = nearest;
  }
  return sources;
}

export function buildMorphingShard(coordinates: Point3[], seed: number): MorphingShard {
  const points = coordinates.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const geometry = new ConvexGeometry(points);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 0.12;

  const edges = new THREE.EdgesGeometry(geometry, 8);
  edges.computeBoundingSphere();
  if (edges.boundingSphere) edges.boundingSphere.radius += 0.12;

  const vertexSources = mapVerticesToPoints(geometry, points);
  const edgeSources = mapVerticesToPoints(edges, points);
  const basePoints = points.map((point) => point.clone());
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const edgePosition = edges.getAttribute('position') as THREE.BufferAttribute;
  position.setUsage(THREE.DynamicDrawUsage);
  edgePosition.setUsage(THREE.DynamicDrawUsage);
  (geometry.getAttribute('normal') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  const offset = new THREE.Vector3();
  const phase = seed * 1.618;

  const update: MorphingShard['update'] = (time, speed, amount, pulse) => {
    const t = time * speed;
    points.forEach((point, index) => {
      const localPhase = phase + index * 2.399;
      const breath = 1 + Math.sin(t * 0.61 + localPhase) * amount * 2.8;
      point.copy(basePoints[index]).multiplyScalar(breath);
      offset.set(
        amount * (Math.sin(t * 0.93 + localPhase) + Math.sin(t * 1.71 - localPhase * 0.7) * 0.35),
        amount * (Math.cos(t * 0.77 + localPhase * 1.13) + Math.sin(t * 1.37 + localPhase) * 0.3),
        amount * 1.3 * (Math.sin(t * 0.67 - localPhase * 0.91) + Math.cos(t * 1.51 + localPhase) * 0.25),
      );
      offset.addScaledVector(basePoints[index], Math.sin(t * 6.7 + localPhase) * pulse * amount * 0.45);
      point.add(offset);
    });

    for (let i = 0; i < position.count; i++) {
      const point = points[vertexSources[i]];
      position.setXYZ(i, point.x, point.y, point.z);
    }
    for (let i = 0; i < edgePosition.count; i++) {
      const point = points[edgeSources[i]];
      edgePosition.setXYZ(i, point.x, point.y, point.z);
    }
    position.needsUpdate = true;
    edgePosition.needsUpdate = true;
    geometry.computeVertexNormals();
  };

  return { geometry, edges, update };
}
