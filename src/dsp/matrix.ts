/**
 * Matrix utilities for linear state-space discretization
 * Solving: (I - (T/2)*A) * x[n] = (I + (T/2)*A) * x[n-1] + (T/2)*b * (u[n] + u[n-1])
 */

export type Matrix = number[][];
export type Vector = number[];

/** Creates an N x N identity matrix */
export function eye(n: number): Matrix {
  const I: Matrix = [];
  for (let i = 0; i < n; i++) {
    const row = new Array(n).fill(0);
    row[i] = 1;
    I.push(row);
  }
  return I;
}

/** Matrix multiplication: A (m x k) * B (k x n) = C (m x n) */
export function matMul(A: Matrix, B: Matrix): Matrix {
  const m = A.length;
  const k = A[0].length;
  const n = B[0].length;
  const C: Matrix = [];
  for (let i = 0; i < m; i++) {
    const row = new Array(n).fill(0);
    for (let j = 0; j < n; j++) {
      let sum = 0;
      for (let p = 0; p < k; p++) {
        sum += A[i][p] * B[p][j];
      }
      row[j] = sum;
    }
    C.push(row);
  }
  return C;
}

/** Matrix times vector: A (m x n) * v (n) = result (m) */
export function matVecMul(A: Matrix, v: Vector): Vector {
  const m = A.length;
  const n = v.length;
  const res = new Array(m).fill(0);
  for (let i = 0; i < m; i++) {
    let sum = 0;
    for (let j = 0; j < n; j++) {
      sum += A[i][j] * v[j];
    }
    res[i] = sum;
  }
  return res;
}

/** Matrix scalar multiplication: s * A */
export function matScale(A: Matrix, s: number): Matrix {
  return A.map(row => row.map(val => val * s));
}

/** Matrix addition: A + B */
export function matAdd(A: Matrix, B: Matrix): Matrix {
  return A.map((row, i) => row.map((val, j) => val + B[i][j]));
}

/** Matrix subtraction: A - B */
export function matSub(A: Matrix, B: Matrix): Matrix {
  return A.map((row, i) => row.map((val, j) => val - B[i][j]));
}

/** Vector dot product */
export function dot(u: Vector, v: Vector): number {
  let s = 0;
  for (let i = 0; i < u.length; i++) {
    s += u[i] * v[i];
  }
  return s;
}

/** Gaussian elimination with partial pivoting to invert N x N matrix */
export function invertMatrix(A: Matrix): Matrix {
  const n = A.length;
  // Augment with identity
  const aug: number[][] = [];
  for (let i = 0; i < n; i++) {
    aug[i] = [...A[i], ...eye(n)[i]];
  }

  for (let col = 0; col < n; col++) {
    // Find pivot
    let maxRow = col;
    let maxVal = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(aug[r][col]);
      if (v > maxVal) {
        maxVal = v;
        maxRow = r;
      }
    }

    if (maxVal < 1e-15) {
      // Near-singular, add regularizer
      aug[col][col] += 1e-12;
    }

    if (maxRow !== col) {
      const temp = aug[col];
      aug[col] = aug[maxRow];
      aug[maxRow] = temp;
    }

    const pivot = aug[col][col];
    for (let c = 0; c < 2 * n; c++) {
      aug[col][c] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r !== col) {
        const factor = aug[r][col];
        for (let c = 0; c < 2 * n; c++) {
          aug[r][c] -= factor * aug[col][c];
        }
      }
    }
  }

  // Extract right half
  const inv: Matrix = [];
  for (let i = 0; i < n; i++) {
    inv.push(aug[i].slice(n));
  }
  return inv;
}

/**
 * Discretizes continuous-time state-space (A, b, c, d)
 * via Trapezoidal (Bilinear) Integration:
 *
 * x[n] = Ad * x[n-1] + bd * (u[n] + u[n-1])
 * y[n] = c^T * x[n] + d * u[n]
 *
 * where:
 * Ad = (I - (T/2)*A)^(-1) * (I + (T/2)*A)
 * bd = (I - (T/2)*A)^(-1) * ((T/2)*b)
 */
export interface DiscreteStateSpace {
  Ad: Matrix;
  bd: Vector;
  c: Vector;
  d: number;
  dim: number;
}

export function discretizeTrapezoidal(
  A: Matrix,
  b: Vector,
  c: Vector,
  d: number,
  fs: number
): DiscreteStateSpace {
  const dim = A.length;
  const T = 1.0 / fs;
  const halfT = 0.5 * T;

  const I = eye(dim);
  const halfTA = matScale(A, halfT);

  const M1 = matSub(I, halfTA); // I - (T/2)*A
  const M2 = matAdd(I, halfTA); // I + (T/2)*A

  const M1_inv = invertMatrix(M1);

  const Ad = matMul(M1_inv, M2);

  // bd = M1_inv * (halfT * b)
  const halfTb = b.map(val => val * halfT);
  const bd = matVecMul(M1_inv, halfTb);

  return {
    Ad,
    bd,
    c: [...c],
    d,
    dim
  };
}
