import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Shared workspace packages are consumed from TypeScript source.
  transpilePackages: ["@smart-cricket/types", "@smart-cricket/cricket-engine"],
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: true },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
  // Notification deep links emitted by the API use these short paths.
  async redirects() {
    return [
      { source: "/play", destination: "/discovery", permanent: false },
        { source: "/smart-play", destination: "/discovery", permanent: false },
      { source: "/play/posts/:id", destination: "/discovery/:id", permanent: false },
      { source: "/play/challenges/:id", destination: "/discovery?tab=challenges", permanent: false },
      { source: "/venues/:id/bookings", destination: "/venues/:id?tab=manage", permanent: false },
      { source: "/sponsorship/opportunities", destination: "/sponsorship", permanent: false },
      // Settings and admin are single pages with tabs; notification deep links use section paths.
      { source: "/settings/profile", destination: "/settings?tab=profile", permanent: false },
      { source: "/settings/roles", destination: "/settings?tab=roles", permanent: false },
      { source: "/settings/security", destination: "/settings?tab=security", permanent: false },
      { source: "/settings/account", destination: "/settings?tab=account", permanent: false },
      { source: "/settings/analyst", destination: "/analysts/me", permanent: false },
      { source: "/settings/sponsor", destination: "/sponsorship/profile", permanent: false },
      { source: "/settings/official", destination: "/officials/me", permanent: false },
      { source: "/admin/:section(overview|users|verification|reports|disputes|audit)", destination: "/admin?tab=:section", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
