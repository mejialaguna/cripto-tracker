import type { NextConfig } from 'next';

// Validate environment variables at build/startup time. Importing this here
// means an invalid env fails the build instead of surfacing at runtime.
import './src/env';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // `next dev` would write rules for coding agents into AGENTS.md. Upgrade
  // reminders stay on for their security warnings, so git ignores that file.
  agentRules: false,
};

export default nextConfig;
