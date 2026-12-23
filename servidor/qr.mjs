// Código QR sin dependencias, para que el celular abra la dirección de la compu con la cámara en vez de escribirla.
// Lo justo: modo de bytes, corrección M, versiones 1 a 10 (hasta 213 letras). qr(texto) -> matriz de true/false; svg(texto) -> dibujo.
const BLOQUES = [null, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27], [18, 4, 31], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]];   // por versión: bytes de corrección por bloque, y cuántos bloques de cuántos datos
const ALINEA = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
function correccion(datos, n) {      // Reed-Solomon: el resto de dividir entre el polinomio generador de grado n
  let g = [1];
  for (let i = 0; i < n; i++) { const s = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { s[j] ^= g[j]; s[j + 1] ^= mul(g[j], EXP[i]); } g = s; }
  const r = new Array(n).fill(0);
  for (const d of datos) { const f = d ^ r.shift(); r.push(0); for (let j = 0; j < n; j++) r[j] ^= mul(g[j + 1], f); }
  return r;
}
const bch = (v, gen, bits) => { let r = v << bits; const alto = Math.floor(Math.log2(gen)); for (let i = Math.floor(Math.log2(r || 1)); i >= alto; i--) if (r >> i & 1) r ^= gen << (i - alto); return r; };

export function qr(texto) {
  const dat = [...Buffer.from(String(texto), 'utf8')];
  let v = 1; const cabe = k => BLOQUES[k].slice(1).reduce((s, x, i, a) => i % 2 ? s : s + x * a[i + 1], 0) - (k < 10 ? 2 : 3);
  while (v <= 10 && cabe(v) < dat.length) v++;
  if (v > 10) throw new Error('texto demasiado largo para el QR');
  const B = BLOQUES[v], ec = B[0], grupos = []; for (let i = 1; i < B.length; i += 2) for (let k = 0; k < B[i]; k++) grupos.push(B[i + 1]);
  const total = grupos.reduce((a, b) => a + b, 0);
  // los bits: modo (0100), largo, los bytes, el final y el relleno
  const bits = []; const pon = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); };
  pon(4, 4); pon(dat.length, v < 10 ? 8 : 16); for (const d of dat) pon(d, 8);
  pon(0, Math.min(4, total * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; cw.length < total; i++) cw.push(i % 2 ? 0x11 : 0xec);
  // bloques con su corrección, entrelazados
  const bd = [], be = []; let p = 0; for (const n of grupos) { const d = cw.slice(p, p + n); p += n; bd.push(d); be.push(correccion(d, ec)); }
  const fin = []; for (let i = 0; i < Math.max(...grupos); i++) for (const d of bd) if (i < d.length) fin.push(d[i]);
  for (let i = 0; i < ec; i++) for (const e of be) fin.push(e[i]);
  // la matriz: primero lo fijo
  const N = 17 + 4 * v, M = Array.from({ length: N }, () => new Array(N).fill(false)), F = Array.from({ length: N }, () => new Array(N).fill(false));
  const fija = (y, x, on) => { if (y >= 0 && y < N && x >= 0 && x < N) { M[y][x] = !!on; F[y][x] = true; } };
  const ojo = (y0, x0) => { for (let y = -1; y <= 7; y++) for (let x = -1; x <= 7; x++) fija(y0 + y, x0 + x, y >= 0 && y <= 6 && x >= 0 && x <= 6 && (y === 0 || y === 6 || x === 0 || x === 6 || (y >= 2 && y <= 4 && x >= 2 && x <= 4))); };
  ojo(0, 0); ojo(0, N - 7); ojo(N - 7, 0);
  for (let i = 8; i < N - 8; i++) { fija(6, i, i % 2 === 0); fija(i, 6, i % 2 === 0); }
  const A = ALINEA[v]; for (const y of A) for (const x of A) { if ((y === 6 && x === 6) || (y === 6 && x === N - 7) || (y === N - 7 && x === 6)) continue; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) fija(y + a, x + b, Math.max(Math.abs(a), Math.abs(b)) !== 1); }
  for (let i = 0; i < 9; i++) { if (!F[8][i]) fija(8, i, false); if (!F[i][8]) fija(i, 8, false); }      // donde va el formato
  for (let i = 0; i < 8; i++) fija(8, N - 1 - i, false);
  for (let i = 0; i < 7; i++) fija(N - 1 - i, 8, false);
  fija(N - 8, 8, true);                                                                                     // el punto que siempre va oscuro
  if (v >= 7) { const vi = v << 12 | bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const on = vi >> i & 1; fija(Math.floor(i / 3), N - 11 + i % 3, on); fija(N - 11 + i % 3, Math.floor(i / 3), on); } }
  // los datos, en zigzag desde abajo a la derecha
  const todos = []; for (const c of fin) for (let i = 7; i >= 0; i--) todos.push(c >> i & 1);
  let k = 0, sube = true;
  for (let x = N - 1; x > 0; x -= 2) { if (x === 6) x--; for (let i = 0; i < N; i++) { const y = sube ? N - 1 - i : i; for (const xx of [x, x - 1]) if (!F[y][xx]) { M[y][xx] = !!todos[k++]; } } sube = !sube; }
  // la máscara que deje el dibujo más fácil de leer
  const MASC = [(y, x) => (y + x) % 2 === 0, (y) => y % 2 === 0, (y, x) => x % 3 === 0, (y, x) => (y + x) % 3 === 0, (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (y, x) => y * x % 2 + y * x % 3 === 0, (y, x) => (y * x % 2 + y * x % 3) % 2 === 0, (y, x) => ((y + x) % 2 + y * x % 3) % 2 === 0];
  const con = m => {
    const R = M.map((f, y) => f.map((c, x) => F[y][x] ? c : c !== MASC[m](y, x)));
    const fmt = (m << 10 | bch(m, 0x537, 10)) ^ 0x5412;      // nivel M = 00
    for (let i = 0; i < 15; i++) {
      const on = !!(fmt >> i & 1);
      if (i < 6) R[i][8] = on; else if (i < 8) R[i + 1][8] = on; else R[N - 15 + i][8] = on;
      if (i < 8) R[8][N - 1 - i] = on; else if (i < 9) R[8][15 - i] = on; else R[8][14 - i] = on;
    }
    return R;
  };
  const castigo = R => {
    let s = 0;
    for (let t = 0; t < 2; t++) for (let a = 0; a < N; a++) { let c = 1; for (let b = 1; b <= N; b++) { const p = t ? R[b - 1][a] : R[a][b - 1], q = b < N ? (t ? R[b][a] : R[a][b]) : null; if (q === p) c++; else { if (c >= 5) s += c - 2; c = 1; } } }
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) if (R[y][x] === R[y][x + 1] && R[y][x] === R[y + 1][x] && R[y][x] === R[y + 1][x + 1]) s += 3;
    const pat = [[1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1]];
    for (let t = 0; t < 2; t++) for (let a = 0; a < N; a++) for (let b = 0; b + 11 <= N; b++) for (const pp of pat) if (pp.every((z, i) => (t ? R[b + i][a] : R[a][b + i]) === !!z)) s += 40;
    const osc = R.flat().filter(Boolean).length; s += Math.floor(Math.abs(osc * 20 - N * N * 10) / (N * N)) * 10;
    return s;
  };
  let mejor = null, min = Infinity; for (let m = 0; m < 8; m++) { const R = con(m), c = castigo(R); if (c < min) { min = c; mejor = R; } }
  return mejor;
}

export function svg(texto, { modulo = 8, margen = 4 } = {}) {
  const M = qr(texto), N = M.length, T = (N + margen * 2) * modulo;
  let d = ''; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (M[y][x]) d += `M${(x + margen) * modulo} ${(y + margen) * modulo}h${modulo}v${modulo}h-${modulo}z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T} ${T}" width="${T}" height="${T}" shape-rendering="crispEdges" role="img" aria-label="Código QR"><rect width="${T}" height="${T}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
