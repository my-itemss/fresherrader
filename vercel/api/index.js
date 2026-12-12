import page from './_page.js';
import { guard } from './_lib.js';

export default function handler(req, res) {
  if (!guard(req, res)) return;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.setHeader('cache-control', 'private, no-cache');
  res.end(page);
}
