/** @type {import('next').NextConfig} */
export default {
  // The Agent Vault SDK drives a remote browser over a websocket; keep it out of the bundle.
  serverExternalPackages: ["@agentvault/playwright", "playwright-core", "ws"],
};
