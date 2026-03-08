// ---------------------------------------------------------------------------
// asteroid-meshes.js — Low-poly rock mesh generation for 3D asteroid rendering
// Generates distorted icosahedra with flat normals and barycentric coordinates
// ---------------------------------------------------------------------------

const PHI = (1 + Math.sqrt(5)) / 2;

// Base icosahedron: 12 vertices, 20 faces
const ICO_VERTS = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
];

const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

function normalize(v) {
  const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  if (len < 1e-8) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

// Simple seeded hash noise for consistent distortion per variant
function hashNoise(seed, x, y, z) {
  let h = seed * 374761393 + x * 668265263 + y * 2654435761 + z * 1013904223;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h & 0x7fffffff) / 0x7fffffff) * 2 - 1; // -1 to 1
}

/**
 * Generate a single distorted icosahedron mesh.
 * Returns a Float32Array with 9 floats per vertex (pos3 + normal3 + bary3),
 * 3 vertices per face, 20 faces = 60 vertices = 540 floats.
 */
function generateSingleMesh(seed, distortionAmount = 0.25) {
  // Normalize base icosahedron vertices to unit sphere
  const baseVerts = ICO_VERTS.map((v) => normalize(v));

  // Distort each vertex radially
  const distorted = baseVerts.map((v, i) => {
    const noise = hashNoise(seed, i * 7, i * 13, i * 19);
    const scale = 1.0 + noise * distortionAmount;
    return [v[0] * scale, v[1] * scale, v[2] * scale];
  });

  const FLOATS_PER_VERTEX = 9; // pos3 + normal3 + bary3
  const data = new Float32Array(ICO_FACES.length * 3 * FLOATS_PER_VERTEX);
  const baryCoords = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  let offset = 0;
  for (const face of ICO_FACES) {
    const v0 = distorted[face[0]];
    const v1 = distorted[face[1]];
    const v2 = distorted[face[2]];

    // Flat normal for this face
    const normal = normalize(cross(sub(v1, v0), sub(v2, v0)));

    // Emit 3 vertices with shared face normal and unique barycentric coords
    const verts = [v0, v1, v2];
    for (let i = 0; i < 3; i++) {
      data[offset++] = verts[i][0];
      data[offset++] = verts[i][1];
      data[offset++] = verts[i][2];
      data[offset++] = normal[0];
      data[offset++] = normal[1];
      data[offset++] = normal[2];
      data[offset++] = baryCoords[i][0];
      data[offset++] = baryCoords[i][1];
      data[offset++] = baryCoords[i][2];
    }
  }

  return data;
}

/**
 * Generate multiple mesh variants for visual variety.
 * @param {number} variants - number of unique mesh shapes (default 5)
 * @param {number} distortion - amount of radial distortion (default 0.25)
 * @returns {{ meshes: Float32Array[], vertexCount: number }}
 */
export function generateAsteroidMeshes(variants = 5, distortion = 0.25) {
  const meshes = [];
  for (let i = 0; i < variants; i++) {
    meshes.push(generateSingleMesh(i * 7919 + 42, distortion));
  }
  return {
    meshes,
    vertexCount: ICO_FACES.length * 3, // 60 vertices per mesh
  };
}
