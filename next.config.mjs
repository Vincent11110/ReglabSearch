export default {
  devIndicators: false,
  allowedDevOrigins: ['127.0.0.1'],
  agentRules: false,
  experimental: {agentUpgrade: false},
  poweredByHeader: false,
  serverExternalPackages: ['pg'],
  logging: { incomingRequests: false },
  async headers() {
    return [{source:'/:path*', headers:[
      {key:'Cache-Control', value:'private, no-store'},
      {key:'X-Content-Type-Options', value:'nosniff'},
      {key:'X-Frame-Options', value:'DENY'},
      {key:'Referrer-Policy', value:'no-referrer'}
    ]}]
  }
}
