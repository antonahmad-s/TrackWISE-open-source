// server/services/cdn.ts - CDN Service for static asset optimization
export class CDNService {
  private static instance: CDNService;
  private cdnUrl: string;

  constructor() {
    // Use Cloudflare's global CDN
    this.cdnUrl = 'https://cdn.cloudflare.com';
  }

  static getInstance(): CDNService {
    if (!CDNService.instance) {
      CDNService.instance = new CDNService();
    }
    return CDNService.instance;
  }

  /**
   * Get CDN headers for static assets
   */
  getCDNHeaders(contentType: string = 'text/plain') {
    const headers: Record<string, string> = {
      // Cache control for static assets
      'Cache-Control': 'public, max-age=31536000, immutable',
      // CDN-specific headers
      'CDN-Cache-Control': 'max-age=31536000',
      'Cloudflare-CDN-Cache-Control': 'max-age=31536000',
      // Compression
      'Accept-Encoding': 'gzip, deflate, br',
      // Content type
      'Content-Type': contentType,
      // CORS for CDN assets
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    };

    return headers;
  }

  /**
   * Get optimized headers for different asset types
   */
  getAssetHeaders(assetType: string): Record<string, string> {
    const baseHeaders = this.getCDNHeaders();

    switch (assetType.toLowerCase()) {
      case 'js':
      case 'javascript':
        return {
          ...baseHeaders,
          'Content-Type': 'application/javascript',
          'X-Content-Type-Options': 'nosniff',
        };

      case 'css':
        return {
          ...baseHeaders,
          'Content-Type': 'text/css',
          'X-Content-Type-Options': 'nosniff',
        };

      case 'image':
      case 'png':
      case 'jpg':
      case 'jpeg':
      case 'gif':
      case 'webp':
      case 'svg':
        return {
          ...baseHeaders,
          'Content-Type': `image/${assetType === 'jpg' ? 'jpeg' : assetType}`,
          'Cache-Control':
            'public, max-age=86400, stale-while-revalidate=604800',
        };

      case 'font':
      case 'woff':
      case 'woff2':
      case 'ttf':
      case 'eot':
        return {
          ...baseHeaders,
          'Content-Type': `font/${assetType}`,
          'Access-Control-Allow-Origin': '*', // Required for web fonts
        };

      default:
        return baseHeaders;
    }
  }

  /**
   * Get CDN URL for an asset
   */
  getCDNUrl(assetPath: string): string {
    // For Cloudflare Workers, assets are served directly
    // In production, this could be configured to use a CDN domain
    return assetPath;
  }

  /**
   * Optimize response for CDN delivery
   */
  optimizeForCDN(response: Response, assetType?: string): Response {
    const headers = assetType
      ? this.getAssetHeaders(assetType)
      : this.getCDNHeaders();

    // Clone the response and add CDN headers
    const optimizedResponse = new Response(response.body, response);

    Object.entries(headers).forEach(([key, value]) => {
      optimizedResponse.headers.set(key, value);
    });

    return optimizedResponse;
  }

  /**
   * Check if request should be served from CDN
   */
  shouldServeFromCDN(request: Request): boolean {
    const url = new URL(request.url);
    const pathname = url.pathname;

    // Serve static assets from CDN
    return (
      pathname.match(
        /\.(js|css|png|jpg|jpeg|gif|webp|svg|woff|woff2|ttf|eot)$/i
      ) !== null
    );
  }

  /**
   * Get cache key for CDN caching
   */
  getCacheKey(request: Request): string {
    const url = new URL(request.url);
    // Include query parameters that affect the response
    return `${request.method}:${url.pathname}${url.search}`;
  }
}

export const cdnService = CDNService.getInstance();
