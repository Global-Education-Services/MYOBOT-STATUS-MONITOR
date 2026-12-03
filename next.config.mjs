/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  experimental: {
    serverComponentsExternalPackages: ['pdfkit', 'bcryptjs', 'bullmq', 'ioredis'],
  },
};

export default nextConfig;
