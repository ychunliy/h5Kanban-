import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.js';
import { allowsOrigin } from './origin.js';
const sign = (data: string) => createHmac('sha256', config.secret).update(data).digest('base64url');
export function equal(a: string, b: string) {
  const aa = Buffer.from(a),
    bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}
export function makeSession() {
  const expires = String(Date.now() + 8 * 60 * 60 * 1000);
  return `${expires}.${sign(expires)}`;
}
export function isErpBridge(req: Request) {
  const bridgeKey = req.headers['x-erp-service-key'];
  return (
    config.erpKey.length >= 32 && typeof bridgeKey === 'string' && equal(bridgeKey, config.erpKey)
  );
}
export function requestOperator(req: Request) {
  if (!isErpBridge(req)) return config.username;
  const encoded = req.headers['x-erp-operator'];
  if (typeof encoded !== 'string') return 'ERP 管理员';
  try {
    return decodeURIComponent(encoded).trim().slice(0, 100) || 'ERP 管理员';
  } catch {
    return 'ERP 管理员';
  }
}
export function isAdmin(req: Request) {
  if (isErpBridge(req)) return true;
  if (!config.secret || !config.password) return false;
  const cookie = req.headers.cookie
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith('grx_session='))
    ?.slice(12);
  if (!cookie) return false;
  const [expires, signature] = cookie.split('.');
  return !!signature && Number(expires) > Date.now() && equal(sign(expires), signature);
}
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!isAdmin(req)) {
    res.status(401).json({ message: '请先登录素材管理' });
    return;
  }
  next();
}
export function protectOrigin(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  if (req.headers.origin && !allowsOrigin(req.headers.origin, config)) {
    res.status(403).json({ message: '请求来源未被允许，请检查 PUBLIC_ORIGIN 配置' });
    return;
  }
  if (req.headers['x-requested-with'] !== 'GRXMedia') {
    res.status(403).json({ message: '请求缺少安全标识' });
    return;
  }
  next();
}
