import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
import { UNSUBSCRIBE_PATHNAME, getUnsubscribeCsp } from "./src/unsubscribe-csp.mjs";

const SPACETIME_RUNTIME_DATA_FILES = [
  "../../data/snapshots/live-outlooks.json",
  "../../packages/spacetime/data/live_matchday_v3_snapshot.json",
  "../../packages/spacetime/data/model_motor_a.json",
  "../../packages/spacetime/data/model_multisport.json",
  "../../packages/spacetime/data/model_nfl.json",
  "../../packages/spacetime/data/candidate_registry_v6_0.json",
  "../../packages/spacetime/data/model_club_goals_v5_0_candidate.json",
  "../../packages/spacetime/data/model_epistemic_conformal_v5_1_candidate.json",
  "../../packages/spacetime/data/model_hierarchical_props_v5_0_candidate.json",
  "../../packages/spacetime/data/model_inplay_early_payout_v5_0_candidate.json",
  "../../packages/spacetime/data/model_intl_goals_v5_0_candidate.json",
  "../../packages/spacetime/data/model_multisport_v6_0_candidate.json",
  "../../packages/spacetime/data/model_officials_freeze_v6_0_candidate.json",
  "../../packages/spacetime/data/model_props_v6_0_candidate.json",
  "../../packages/spacetime/data/model_soccer_57_v6_0_candidate.json",
  "../../packages/spacetime/data/model_soccer_micro_v5_0_candidate.json",
  "../../packages/spacetime/data/model_v5_2_live_feedback_candidate.json",
  "../../packages/spacetime/data/sgp_copula_v5_0_candidate.json",
];

const STATIC_ASSET_CACHE_CONTROL = "public, max-age=604800, stale-while-revalidate=2592000";
const EARLY_HINTS_LINK_HEADER =
  "</fonts/InterVariable-latin.woff2>; rel=preload; as=font; type=font/woff2; crossorigin";
const EARLY_HINTS_SOURCES = [
  "/",
  "/resultados",
  "/motores",
  "/verificacion",
  "/precio",
  "/login",
  "/signup",
  "/blog",
  "/blog/categoria/:categoria",
  "/blog/:slug",
  "/legal/:path*",
  "/app",
  "/app/:path*",
];

function extractHttpsOrigins(rawValues) {
  const origins = new Set();
  for (const raw of rawValues) {
    if (!raw) continue;
    for (const part of String(raw).split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "https:") origins.add(parsed.origin);
      } catch (err) {
        void err;
      }
    }
  }
  return [...origins];
}

function buildSecurityHeaders(isDev) {
  const captchaDisabled = process.env.PITCHLAB_CAPTCHA_PROVIDER?.trim().toLowerCase() === "none";
  const turnstileOrigin = captchaDisabled ? "" : " https://challenges.cloudflare.com";

  const scriptSrc = isDev
    ? `script-src 'self' 'unsafe-inline' 'unsafe-eval'${turnstileOrigin}`
    : `script-src 'self' 'unsafe-inline'${turnstileOrigin}`;
  const connectSrc = isDev
    ? `connect-src 'self' ws: wss:${turnstileOrigin}`
    : `connect-src 'self'${turnstileOrigin}`;

  const extraMediaOrigins = extractHttpsOrigins([
    process.env.PITCHLAB_MEDIA_ORIGINS,
    process.env.AVATAR_PUBLIC_BASE_URL,
    process.env.S3_AVATAR_PUBLIC_BASE_URL,
    process.env.S3_AVATAR_ENDPOINT,
    process.env.GCS_AVATAR_PUBLIC_BASE_URL,
  ]);
  const baseImgSources = [
    "'self'",
    "data:",
    "blob:",
    "https://sports.bzzoiro.com",
    "https://a.espncdn.com",
    "https://*.blob.vercel-storage.com",
    "https://storage.googleapis.com",
    ...extraMediaOrigins,
  ];
  const imgSrc = `img-src ${[...new Set(baseImgSources)].join(" ")}`;
  const frameSrc = captchaDisabled ? "frame-src 'none'" : "frame-src https://challenges.cloudflare.com";

  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    imgSrc,
    "font-src 'self' data:",
    connectSrc,
    frameSrc,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");

  return [
    ...(!isDev
      ? [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ]
      : []),
    {
      key: "Cross-Origin-Opener-Policy",
      value: "same-origin-allow-popups",
    },
    {
      key: "X-Content-Type-Options",
      value: "nosniff",
    },
    {
      key: "X-Frame-Options",
      value: "DENY",
    },
    {
      key: "Referrer-Policy",
      value: "strict-origin-when-cross-origin",
    },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    },
    {
      key: "Content-Security-Policy",
      value: csp,
    },
  ];
}

const baseConfig = {
  poweredByHeader: false,
  compress: true,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  transpilePackages: [
    "@pitchlab/tokens",
    "@pitchlab/contracts",
    "@pitchlab/db",
    "@pitchlab/emails",
    "@pitchlab/ingest",
    "@pitchlab/sports-assets",
    "@pitchlab/spacetime",
    "@pitchlab/ui",
  ],
  eslint: {
    ignoreDuringBuilds: true,
  },
  outputFileTracingIncludes: {
    "/blog": ["./content/blog/**/*"],
    "/blog/[slug]": ["./content/blog/**/*"],
    "/blog/[slug]/opengraph-image": ["./content/blog/**/*"],
    "/blog/categoria/[categoria]": ["./content/blog/**/*"],
    "/blog/rss.xml": ["./content/blog/**/*"],
    "/sitemap.xml": ["./content/blog/**/*"],
    "/": SPACETIME_RUNTIME_DATA_FILES,
    "/resultados": SPACETIME_RUNTIME_DATA_FILES,
    "/precio": SPACETIME_RUNTIME_DATA_FILES,
    "/login": SPACETIME_RUNTIME_DATA_FILES,
    "/signup": SPACETIME_RUNTIME_DATA_FILES,
    "/onboarding": SPACETIME_RUNTIME_DATA_FILES,
    "/p/**": SPACETIME_RUNTIME_DATA_FILES,
    "/app": SPACETIME_RUNTIME_DATA_FILES,
    "/app/**": SPACETIME_RUNTIME_DATA_FILES,
    "/api/**": SPACETIME_RUNTIME_DATA_FILES,
  },
  outputFileTracingExcludes: {
    "*": [
      "../../data/snapshots/**/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "../../data/snapshots/*/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "../../data/history/**",
      "../../.local/**",
      "./data/snapshots/**/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "./data/history/**",
      "**/data/snapshots/**/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "**/data/snapshots/*/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "**/data/history/**",
      "**/.local/**",
      ".local/**",
    ],
    "/**": [
      "../../data/snapshots/**/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "../../data/snapshots/*/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "data/snapshots/**/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "data/snapshots/*/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "**/data/snapshots/**/20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].json",
      "**/data/history/**",
      "../../data/history/**",
      "**/.local/**",
      "../../.local/**",
      ".local/**",
    ],
  },
  ...(process.env.PITCHLAB_STANDALONE === "1" ? { output: "standalone" } : {}),
  experimental: {
    optimizePackageImports: [
      "@pitchlab/ui",
      "@pitchlab/contracts",
      "@pitchlab/sports-assets",
    ],
  },
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias || {}),
      ".js": [".ts", ".tsx", ".js", ".jsx"],
    };
    return config;
  },
};

export default function config(phase) {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;
  const securityHeaders = buildSecurityHeaders(isDev);
  const nextConfig = {
    ...baseConfig,
    ...(isDev ? { onDemandEntries: { maxInactiveAge: 60 * 60 * 1000, pagesBufferLength: 50 } } : {}),
    async headers() {
      const unsubscribeCsp = await getUnsubscribeCsp();
      return [
        {
          source: "/:path*",
          headers: securityHeaders,
        },
        {
          source: UNSUBSCRIBE_PATHNAME,
          headers: [
            { key: "Content-Security-Policy", value: unsubscribeCsp },
            { key: "Referrer-Policy", value: "no-referrer" },
          ],
        },
        {
          source: "/sw.js",
          headers: [
            { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
            { key: "Service-Worker-Allowed", value: "/" },
          ],
        },
        {
          source: "/manifest.webmanifest",
          headers: [
            { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
            { key: "Cache-Control", value: "public, max-age=3600" },
          ],
        },
        {
          source: "/brand/:path*",
          headers: [
            { key: "Cache-Control", value: STATIC_ASSET_CACHE_CONTROL },
          ],
        },
        {
          source: "/icons/:path*",
          headers: [
            { key: "Cache-Control", value: STATIC_ASSET_CACHE_CONTROL },
          ],
        },
        {
          source: "/icons-dark/:path*",
          headers: [
            { key: "Cache-Control", value: STATIC_ASSET_CACHE_CONTROL },
          ],
        },
        {
          source: "/fonts/:path*",
          headers: [
            { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
          ],
        },
        ...(!isDev
          ? [
              {
                source: "/",
                headers: [
                  { key: "Cache-Control", value: "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" },
                ],
              },
              {
                source: "/resultados",
                headers: [
                  { key: "Cache-Control", value: "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" },
                ],
              },
              {
                source: "/verificacion",
                headers: [
                  { key: "Cache-Control", value: "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" },
                ],
              },
              {
                source: "/blog",
                headers: [
                  { key: "Cache-Control", value: "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" },
                ],
              },
              {
                source: "/blog/categoria/:categoria",
                headers: [
                  { key: "Cache-Control", value: "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" },
                ],
              },
              {
                source: "/blog/:slug",
                headers: [
                  { key: "Cache-Control", value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
                ],
              },
              {
                source: "/motores",
                headers: [
                  { key: "Cache-Control", value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
                ],
              },
              {
                source: "/legal/:path*",
                headers: [
                  { key: "Cache-Control", value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
                ],
              },
              {
                source: "/offline",
                headers: [
                  { key: "Cache-Control", value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
                ],
              },
            ]
          : []),
        ...(!isDev && process.env.PITCHLAB_EARLY_HINTS === "1"
          ? EARLY_HINTS_SOURCES.map((source) => ({
              source,
              headers: [{ key: "Link", value: EARLY_HINTS_LINK_HEADER }],
            }))
          : []),
      ];
    },
  };

  if (process.env.PITCHLAB_DIST_DIR) {
    return { ...nextConfig, distDir: process.env.PITCHLAB_DIST_DIR };
  }
  if (isDev && process.env.PITCHLAB_DEV_3232 === "1") {
    return {
      ...nextConfig,
      distDir: ".turbo/next-3232",
      typescript: { tsconfigPath: ".turbo/tsconfig-3232.json" },
    };
  }
  return nextConfig;
}
