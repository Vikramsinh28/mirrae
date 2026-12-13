import { withSentryConfig } from '@sentry/nextjs';
/** @type {import('next').NextConfig} */

const nextConfig = {
  // Development only: lets a tunnel (Cloudflare, ngrok, or hosts named in ALLOWED_DEV_ORIGINS, comma separated) load the dev server
  allowedDevOrigins: ['*.trycloudflare.com', '*.ngrok-free.app', ...(process.env.ALLOWED_DEV_ORIGINS?.split(',').map(host => host.trim()).filter(Boolean) ?? [])],
  devIndicators: { position: 'bottom-right' },
  transpilePackages: ['@prisma/adapter-pg', '@prisma/client', 'prisma'],

  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'img.clerk.com',
      },
      {
        protocol: 'https',
        hostname: 'images.clerk.dev',
      },
      {
        protocol: 'https',
        hostname: process.env.NEXT_PUBLIC_S3_PUBLIC_BASE_URL
          ? (process.env.NEXT_PUBLIC_S3_PUBLIC_BASE_URL.split('//')[1] ??
            process.env.NEXT_PUBLIC_S3_PUBLIC_BASE_URL)
          : 'placeholder.s3.amazonaws.com',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
    ],
  },

  // Enable SSG/SSR optimizations
  experimental: {
    optimizePackageImports: ['framer-motion'],
  },

  // Custom headers for static content caching
  async headers() {
    return [
      {
        // Security headers for every page and API answer except /shopify, which must be framable by Shopify (rule below).
        // A frame-ancestors rule for /shopify and one here would both apply and the stricter one would win.
        source: '/:path((?!shopify$).*)',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        ],
      },
      {
        // The embedded Shopify admin page runs in an iframe inside the Shopify admin: allow Shopify, and only Shopify, to frame it
        source: '/shopify',
        headers: [
          { key: 'Content-Security-Policy', value: 'frame-ancestors https://admin.shopify.com https://*.myshopify.com;' },
        ],
      },
      {
        // Apply cache headers to static pages
        source: '/(privacy|terms)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable', // 1 year cache
          },
        ],
      },
      {
        // Apply cache headers to static assets
        source: '/images/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // Apply shorter cache for landing page (SSR)
        source: '/',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, s-maxage=86400', // 1 hour browser, 24 hours CDN
          },
        ],
      },
    ];
  },

  // Optimize builds for static content
  output: 'standalone',

  // Enable compression
  compress: true,

  // PoweredBy header removal for security
  poweredByHeader: false,
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://www.npmjs.com/package/@sentry/webpack-plugin#options

  org: 'advant-xi',

  project: 'mirrae',

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // side errors will fail.
  tunnelRoute: '/monitoring',

  // Automatically tree-shake Sentry logger statements to reduce bundle size
  disableLogger: true,

  // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
  // See the following for more information:
  // https://docs.sentry.io/product/crons/
  // https://vercel.com/docs/cron-jobs
  automaticVercelMonitors: true,

  // Disable the default Sentry webpack plugins since we're using instrumentation
  disableServerWebpackPlugin: true,
  disableClientWebpackPlugin: true,
});
