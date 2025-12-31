import { HttpsProxyAgent } from 'https-proxy-agent';

/**
 * Get proxy configuration from environment variables
 * @returns {Object|null} Proxy configuration object or null if proxy is disabled
 */
export async function getProxyConfig() {
  // Build proxy URL from individual components from process.env
  const protocol = process.env.PROXY_PROTOCOL || 'http'; // Default to http for better compatibility
  const host = process.env.PROXY_HOST;
  const port = process.env.PROXY_PORT;
  const username = process.env.PROXY_USERNAME;
  const password = process.env.PROXY_PASSWORD;

  if (!host || !port) {
    console.log('ℹ No proxy configured (PROXY_HOST or PROXY_PORT missing)');
    return null;
  }

  // Construct proxy URL
  let proxyUrl;
  if (username && password) {
    proxyUrl = `${protocol}://${username}:${password}@${host}:${port}`;
  } else {
    proxyUrl = `${protocol}://${host}:${port}`;
  }

  console.log(`✓ Proxy configured: ${protocol}://${host}:${port}`);
  if (username) {
    console.log(`✓ Proxy authentication: enabled (user: ${username})`);
  }
  
  // Create agent with proper error handling for self-signed certificates
  const agent = new HttpsProxyAgent(proxyUrl, {
    rejectUnauthorized: false, // Allow self-signed certificates
  });
  
  return {
    url: proxyUrl,
    agent,
    config: {
      protocol,
      host,
      port,
      auth: username && password ? { username, password } : null
    }
  };
}

/**
 * Get axios configuration with proxy support
 * @returns {Object} Axios configuration object
 */
export async function getAxiosConfig() {
  const proxyConfig = await getProxyConfig();
  
  if (!proxyConfig) {
    return {};
  }

  return {
    httpAgent: proxyConfig.agent,
    httpsAgent: proxyConfig.agent,
    proxy: false // Disable axios's built-in proxy to use agent instead
  };
}

export default {
  getProxyConfig,
  getAxiosConfig
};

