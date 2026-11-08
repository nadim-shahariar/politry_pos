/** Local desktop mode is enabled only by the launcher, which binds to loopback. */
export function loginTransport(req: Request): { allowed: boolean; secureCookie: boolean } {
  if (process.env.NODE_ENV !== 'production') return { allowed: true, secureCookie: false };
  const address = new URL(req.headers.get('origin') || req.url);
  if (address.protocol === 'https:') return { allowed: true, secureCookie: true };
  const requestAddress = new URL(req.url);
  const loopback = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  const local = process.env.LOCAL_CLIENT_MODE === '1' && address.protocol === 'http:' &&
    loopback(address.hostname) && loopback(requestAddress.hostname) &&
    address.host === (req.headers.get('host') || requestAddress.host);
  return { allowed: local, secureCookie: !local };
}
