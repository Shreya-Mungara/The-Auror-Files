import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: 'https://the-auror-files-backend.onrender.com/:path*',
      },
    ];
  },
};

export default nextConfig;