import type { NextConfig } from 'next';

const apiOrigin = process.env.API_SERVER_ORIGIN ?? 'http://localhost:3001';

const nextConfig: NextConfig = {
  async rewrites() {
    // The standalone API server is only for local development. On Vercel,
    // /api routes are handled by this Next.js app; proxying to localhost makes
    // Vercel reject the request with DNS_HOSTNAME_RESOLVED_PRIVATE.
    if (process.env.NODE_ENV !== 'development') return [];

    return [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }];
  },
};

export default nextConfig;
