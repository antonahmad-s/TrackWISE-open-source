// ============================================
// SECURE LOGGER UTILITY
// ============================================

const isDevelopment = import.meta.env.MODE === 'development';
const isProduction = import.meta.env.MODE === 'production';

// Mask sensitive data in logs
const maskSensitiveData = (data: any): any => {
  if (!isDevelopment && typeof data === 'object' && data !== null) {
    const masked = { ...data };

    // Mask UUIDs (format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)
    Object.keys(masked).forEach((key) => {
      if (typeof masked[key] === 'string') {
        // UUID pattern
        if (
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            masked[key]
          )
        ) {
          masked[key] = '****-****-****-****';
        }
        // Token-like strings (long alphanumeric)
        else if (
          masked[key].length > 50 &&
          /^[a-zA-Z0-9+/=.-]+$/.test(masked[key])
        ) {
          masked[key] = '[REDACTED]';
        }
      }
    });

    return masked;
  }
  return data;
};

// Secure logger that only logs in development
export const logger = {
  log: (...args: any[]) => {
    if (isDevelopment) {
      console.log(...args.map(maskSensitiveData));
    }
  },

  info: (...args: any[]) => {
    if (isDevelopment) {
      console.info(...args.map(maskSensitiveData));
    }
  },

  warn: (...args: any[]) => {
    if (isDevelopment) {
      console.warn(...args.map(maskSensitiveData));
    }
  },

  error: (...args: any[]) => {
    // Keep errors in production for debugging critical issues
    console.error(...args.map(maskSensitiveData));
  },

  debug: (...args: any[]) => {
    if (isDevelopment) {
      console.debug(...args.map(maskSensitiveData));
    }
  },

  // Special method for API logging with sensitive data masking
  apiLog: (message: string, data?: any) => {
    if (isDevelopment) {
      const safeData = data ? maskSensitiveData(data) : undefined;
      console.log(message, safeData);
    }
  },

  // Method to disable all console methods in production
  disableInProduction: () => {
    if (isProduction) {
      // Keep error and warn for critical issues, but silence others
      console.log = () => {};
      console.info = () => {};
      console.debug = () => {};
      // Keep console.error and console.warn for production debugging
    }
  },
};

// Auto-disable console logs in production on module load
logger.disableInProduction();
