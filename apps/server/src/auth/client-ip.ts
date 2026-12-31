import { createClientIp } from "@speicherstadt/auth-security/client-ip";
import { parseNetwork } from "@speicherstadt/auth-security/ip";

/*
 * Client IP for Better Auth's rate limits and sessions. Better Auth reads the client IP from a
 * request header and does not know the peer address of the TCP connection; trusting X-Forwarded-For
 * directly would allow any caller reaching the server to forge a fresh address on every request.
 * Zuwendung therefore strips any incoming CLIENT_IP_HEADER and sets it from the socket peer address,
 * reading X-Forwarded-For only when the peer belongs to ZUWENDUNG_TRUSTED_PROXIES (rightmost entry
 * outside trusted proxies).
 */

/** Internal header set by the HTTP server before handing requests to Hono/Better Auth; never trusted from outside */
export const CLIENT_IP_HEADER = "x-zuwendung-client-ip";

/** Parses ZUWENDUNG_TRUSTED_PROXIES (IP addresses or CIDR networks separated by comma or whitespace); throws on invalid entries */
export const parseProxies = (text: string | undefined): string[] => {
  const entries = (text ?? "").split(/[\s,]+/).filter(Boolean);
  for (const entry of entries) {
    try {
      parseNetwork(entry);
    } catch {
      throw new Error(`ZUWENDUNG_TRUSTED_PROXIES: "${entry}" is not an IP address or CIDR network`);
    }
  }
  return entries;
};

/** Resolves the client IP from the peer address and, only behind trusted proxies, X-Forwarded-For */
export const clientIpResolver = (
  proxies: readonly string[],
): ((headers: Headers, remoteAddress: string | undefined) => string | undefined) => {
  const resolve = createClientIp({ trustedProxies: proxies });
  return (headers, remoteAddress) => resolve(headers, remoteAddress) ?? undefined;
};

/** Strips any caller-supplied CLIENT_IP_HEADER and sets the resolved client IP */
export const withClientIp = (request: Request, ip: string | undefined): Request => {
  const copy = new Request(request);
  copy.headers.delete(CLIENT_IP_HEADER);
  if (ip) copy.headers.set(CLIENT_IP_HEADER, ip);
  return copy;
};
