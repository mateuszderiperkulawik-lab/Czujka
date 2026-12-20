import { qrMatrix } from './qr-gen.js';
import { _ } from './lib.js';
export function qr(text, svg) {
  const m = qrMatrix(text), n = m.length; let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${x} ${y}h1v1h-1z`;
  return svg('svg', { viewBox: `0 0 ${n} ${n}`, role: 'img', 'aria-label': _('Kod QR kanału powiadomień'), 'shape-rendering': 'crispEdges' }, svg('path', { d, fill: '#000' }));
}
