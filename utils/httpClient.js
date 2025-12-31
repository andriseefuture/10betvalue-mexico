import axios from 'axios';
import { getAxiosConfig } from '../config/proxy.js';

/**
 * Initialize axios instance with proxy configuration
 */
let httpClientInstance = null;
let initPromise = null;

async function initializeHttpClient() {
  if (httpClientInstance) {
    return httpClientInstance;
  }
  
  if (initPromise) {
    return initPromise;
  }
  
  initPromise = (async () => {
    const config = await getAxiosConfig();
    httpClientInstance = axios.create({
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36'
      },
      // Connection pooling for better performance
      maxRedirects: 5,
      maxContentLength: 50 * 1024 * 1024, // 50MB
      // Keep-Alive for connection reuse
      httpAgent: new (await import('http')).Agent({ 
        keepAlive: true,
        keepAliveMsecs: 30000,
        maxSockets: 50,
        maxFreeSockets: 10,
        timeout: 30000
      }),
      httpsAgent: new (await import('https')).Agent({ 
        keepAlive: true,
        keepAliveMsecs: 30000,
        maxSockets: 50,
        maxFreeSockets: 10,
        timeout: 30000,
        rejectUnauthorized: false
      }),
      ...config
    });
    
    // Request interceptor
    httpClientInstance.interceptors.request.use(
      (config) => {
        return config;
      },
      (error) => {
        console.error('[HTTP] Request error:', error.message);
        return Promise.reject(error);
      }
    );

    // Response interceptor
    httpClientInstance.interceptors.response.use(
      (response) => {
        return response;
      },
      (error) => {
        if (error.response) {
          console.error(`[HTTP] ${error.response.status} ${error.config.url}`);
        } else if (error.request) {
          console.error('[HTTP] No response received:', error.message);
        } else {
          console.error('[HTTP] Error:', error.message);
        }
        return Promise.reject(error);
      }
    );
    
    return httpClientInstance;
  })();
  
  return initPromise;
}

/**
 * Get the httpClient instance (lazy initialization)
 */
async function getHttpClient() {
  return await initializeHttpClient();
}

// Known axios HTTP methods
const AXIOS_HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'request'];

// Create a proxy object that forwards method calls to the initialized client
// This allows the httpClient to be used like a normal axios instance
// while initializing asynchronously in the background
const httpClient = new Proxy({}, {
  get(target, prop) {
    // Convert prop to string for comparison (handles Symbols)
    const propName = String(prop);
    
    // Check if it's a known HTTP method
    const isHttpMethod = AXIOS_HTTP_METHODS.includes(propName);
    
    if (isHttpMethod) {
      // Return an async function that initializes the client and calls the method
      return async function(...args) {
        const client = await getHttpClient();
        return client[prop](...args);
      };
    }
    
    // For other properties, return a promise that resolves to the property
    // Note: This means properties will need to be awaited, but most code only uses methods
    return (async () => {
      const client = await getHttpClient();
      return client[prop];
    })();
  }
});

export default httpClient;

