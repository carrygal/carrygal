import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // Invitation links carry secret tokens in the path; never leak them to third parties.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  agentRules: false,
  serverExternalPackages: ["sharp", "pdfkit", "postgres", "nodemailer"],
  // Fonts embedded in PDF exports (read from disk at runtime).
  outputFileTracingIncludes: { "/api/events/[eventId]/export/seating": ["./assets/fonts/**"] },
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
    agentUpgrade: false,
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker must always be revalidated so updates reach installed apps.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] },
    ];
  },
};

export default nextConfig;
