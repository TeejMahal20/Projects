// ---------------------------------------------------------------------------
// Minimal dependency-free linear algebra. Just enough for the SoV engine:
// matrix/vector products, least squares via normal equations with Tikhonov
// fallback, cosine similarity, and numerical rank by Gaussian elimination.
// Kept tiny and pure so it is trivially testable.
// ---------------------------------------------------------------------------

export type Vec = number[];
export type Mat = number[][]; // row-major: M[r][c]

export function zeros(n: number): Vec {
  return new Array(n).fill(0);
}

export function dot(a: Vec, b: Vec): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function norm(a: Vec): number {
  return Math.sqrt(dot(a, a));
}

export function scale(a: Vec, k: number): Vec {
  return a.map((x) => x * k);
}

export function sub(a: Vec, b: Vec): Vec {
  return a.map((x, i) => x - b[i]);
}

/** Matrix (m x n) times vector (n) -> vector (m). */
export function matVec(M: Mat, v: Vec): Vec {
  return M.map((row) => dot(row, v));
}

export function transpose(M: Mat): Mat {
  if (M.length === 0) return [];
  const rows = M.length;
  const cols = M[0].length;
  const T: Mat = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) T[c][r] = M[r][c];
  return T;
}

export function matMul(A: Mat, B: Mat): Mat {
  const n = B.length;
  const p = B[0]?.length ?? 0;
  return A.map((row) => {
    const out = new Array(p).fill(0);
    for (let k = 0; k < n; k++) {
      const a = row[k];
      if (a === 0) continue;
      for (let j = 0; j < p; j++) out[j] += a * B[k][j];
    }
    return out;
  });
}

/**
 * Cosine similarity of two vectors in [-1, 1]. Returns 0 if either is ~zero.
 * Used to compare fault signatures: |cos| ~ 1 means the two patterns point the
 * same direction in measurement space and are hard to tell apart.
 */
export function cosine(a: Vec, b: Vec): number {
  const na = norm(a);
  const nb = norm(b);
  if (na < 1e-12 || nb < 1e-12) return 0;
  return dot(a, b) / (na * nb);
}

/**
 * Solve a small symmetric positive-(semi)definite system (A x = b) by
 * Gauss-Jordan elimination with partial pivoting. Returns null if singular.
 */
function solveSPD(A: Mat, b: Vec): Vec | null {
  const n = A.length;
  // Augmented matrix.
  const M: Mat = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    // Partial pivot.
    let piv = col;
    for (let r = col + 1; r < n; r++)
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-12) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

/**
 * Least-squares solve of A x ~= b (A is m x n) via the normal equations
 * (A^T A + lambda I) x = A^T b. A small ridge term lambda keeps the solve
 * stable when columns are collinear (i.e. when faults are nearly aliased) so
 * the caller still gets a sensible, finite answer instead of a blow-up.
 */
export function leastSquares(A: Mat, b: Vec, lambda = 1e-9): Vec {
  if (A.length === 0 || A[0].length === 0) return [];
  const At = transpose(A);
  const AtA = matMul(At, A);
  for (let i = 0; i < AtA.length; i++) AtA[i][i] += lambda;
  const Atb = matVec(At, b);
  const x = solveSPD(AtA, Atb);
  return x ?? zeros(A[0].length);
}

/**
 * Numerical rank of a matrix by Gaussian elimination with a relative pivot
 * tolerance. Used to detect when a set of fault signatures is rank-deficient
 * (some faults not independently identifiable from the available sensors).
 */
export function rank(M: Mat, tol = 1e-9): number {
  if (M.length === 0 || M[0].length === 0) return 0;
  // Work on a copy.
  const A = M.map((row) => [...row]);
  const rows = A.length;
  const cols = A[0].length;
  let maxAbs = 0;
  for (const row of A) for (const v of row) maxAbs = Math.max(maxAbs, Math.abs(v));
  const eps = tol * Math.max(1, maxAbs);
  let r = 0;
  for (let c = 0; c < cols && r < rows; c++) {
    let piv = r;
    for (let i = r + 1; i < rows; i++)
      if (Math.abs(A[i][c]) > Math.abs(A[piv][c])) piv = i;
    if (Math.abs(A[piv][c]) <= eps) continue;
    [A[r], A[piv]] = [A[piv], A[r]];
    const d = A[r][c];
    for (let j = c; j < cols; j++) A[r][j] /= d;
    for (let i = 0; i < rows; i++) {
      if (i === r) continue;
      const f = A[i][c];
      if (f === 0) continue;
      for (let j = c; j < cols; j++) A[i][j] -= f * A[r][j];
    }
    r++;
  }
  return r;
}
