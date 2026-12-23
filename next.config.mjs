/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Serverless-friendly: keep deps external (mongodb works on Vercel Node runtime).
  serverExternalPackages: ['mongodb'],
};

export default nextConfig;
