export default {
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{ source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }];
  },
  output: 'standalone',
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || '',
  experimental: { serverActions: { bodySizeLimit: '8mb' } }
};
