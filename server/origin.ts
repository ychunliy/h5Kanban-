export interface OriginSettings {
  production: boolean;
  origin: string;
  erpOrigin: string;
  port: number;
  extraOrigins: string[];
}
const loopbackNames = new Set(['localhost', '127.0.0.1', '[::1]']);
export function allowsOrigin(value: string, settings: OriginSettings): boolean {
  let incoming: URL;
  try {
    incoming = new URL(value);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(incoming.protocol) || incoming.origin !== value) return false;
  const origins = [settings.origin, settings.erpOrigin, ...settings.extraOrigins];
  if (!settings.production) origins.push(`http://127.0.0.1:${settings.port}`);
  return origins.some((value) => {
    let allowed: URL;
    try {
      allowed = new URL(value);
    } catch {
      return false;
    }
    if (incoming.origin === allowed.origin) return true;
    return (
      !settings.production &&
      loopbackNames.has(incoming.hostname) &&
      loopbackNames.has(allowed.hostname) &&
      incoming.protocol === allowed.protocol &&
      incoming.port === allowed.port
    );
  });
}
