import type {NextConfig} from 'next';

const isCfStaticExport = process.env.CF_STATIC_EXPORT === '1';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
    tsconfigPath: isCfStaticExport ? 'tsconfig.cf.json' : 'tsconfig.json',
  },
  serverExternalPackages: ['node:sqlite'],
  images: isCfStaticExport
    ? { unoptimized: true }
    : {
        remotePatterns: [
          {
            protocol: 'https',
            hostname: 'picsum.photos',
            port: '',
            pathname: '/**',
          },
        ],
      },
  output: isCfStaticExport ? 'export' : 'standalone',
  distDir: isCfStaticExport ? '.next-cf' : '.next',
  transpilePackages: ['motion'],
  webpack: (config, {dev}) => {
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;
