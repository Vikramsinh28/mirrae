export const siteConfig = {
  name: 'Mirrae',
  url: process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
  description:
    'Virtual try-on for online fashion stores. Shoppers upload one photo and see themselves in your product in about 30 seconds.',
  // Link-preview picture (built by scripts/make-og-image.mjs); the relative url resolves against metadataBase
  ogImage: { url: '/og-image.jpg', width: 1200, height: 630, alt: 'Mirrae: virtual try-on for online fashion stores' },
  // The public Shopify App Store listing (live since 2026-12-14)
  shopifyAppUrl: 'https://apps.shopify.com/mirrae',
  baseLinks: {
    // Public routes
    landing: '/',

    // App routes
    home: '/app',
    try: '/app/try',
    shops: '/app/shops',
    blogs: '/app/blogs',
    categories: '/app/categories',
    packages: '/app/packages',
    files: '/app/files',
    creditHistory: '/app/credit-history',

    // Settings routes
    settings: {
      users: '/app/settings/users',
      general: '/app/settings/general',
      billing: '/app/settings/billing',
    },

    // Admin routes
    admin: {
      dashboard: '/app/admin',
      users: '/app/admin/users',
      shops: '/app/admin/shops',
      growth: '/app/admin/growth',
      outbox: '/app/admin/growth/outbox',
    },

    // Other routes
    onboarding: '/onboarding',
    privacy: '/privacy-policy',
    terms: '/terms-of-services',
  },
  sitemap: {
    // URL priorities for sitemap generation
    priorities: {
      high: 1.0, // Landing page
      medium: 0.8, // Important pages (privacy, terms, main app)
      low: 0.6, // Secondary pages (settings, etc.)
    },
    changeFrequencies: {
      daily: 'daily' as const,
      weekly: 'weekly' as const,
      monthly: 'monthly' as const,
      yearly: 'yearly' as const,
    },
  },
};

export type SiteConfigType = typeof siteConfig;
