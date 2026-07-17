import type { NextConfig } from 'next';

// Validate environment variables at build/startup time. Importing this here
// means an invalid env fails the build instead of surfacing at runtime.
import './src/env';

const nextConfig: NextConfig = {
  reactStrictMode: true,
};

export default nextConfig;
