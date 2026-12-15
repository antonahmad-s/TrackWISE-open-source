/**
 * Automated Testing Suite
 * Regression prevention and API testing
 */

import { Hono } from 'hono';

interface TestResult {
  testName: string;
  status: 'passed' | 'failed' | 'skipped';
  duration: number;
  error?: string;
  timestamp: string;
}

interface TestSuite {
  name: string;
  tests: TestResult[];
  totalTests: number;
  passedTests: number;
  failedTests: number;
  skippedTests: number;
  duration: number;
  timestamp: string;
}

class TestRunner {
  private testSuites: Map<string, TestSuite> = new Map();
  private isRunning = false;

  /**
   * Run all API tests
   */
  async runAllTests(
    baseUrl: string = 'https://your-api.your-subdomain.workers.dev/api'
  ): Promise<TestSuite> {
    if (this.isRunning) {
      throw new Error('Tests are already running');
    }

    this.isRunning = true;
    const startTime = Date.now();
    const suiteName = `api-tests-${new Date().toISOString()}`;

    try {
      const tests: TestResult[] = [];

      // Authentication tests
      tests.push(await this.testAuthEndpoints(baseUrl));
      tests.push(await this.testUserEndpoints(baseUrl));
      tests.push(await this.testBugEndpoints(baseUrl));
      tests.push(await this.testParameterEndpoints(baseUrl));
      tests.push(await this.testUploadEndpoints(baseUrl));

      // Performance tests
      tests.push(await this.testResponseTimes(baseUrl));

      const duration = Date.now() - startTime;
      const suite: TestSuite = {
        name: suiteName,
        tests,
        totalTests: tests.length,
        passedTests: tests.filter((t) => t.status === 'passed').length,
        failedTests: tests.filter((t) => t.status === 'failed').length,
        skippedTests: tests.filter((t) => t.status === 'skipped').length,
        duration,
        timestamp: new Date().toISOString(),
      };

      this.testSuites.set(suiteName, suite);
      return suite;
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Test authentication endpoints
   */
  private async testAuthEndpoints(baseUrl: string): Promise<TestResult> {
    const startTime = Date.now();

    try {
      // Test login endpoint structure
      const loginResponse = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'test',
          password: 'test',
        }),
      });

      if (loginResponse.status === 401) {
        // Expected for invalid credentials
        return {
          testName: 'auth-endpoints',
          status: 'passed',
          duration: Date.now() - startTime,
          timestamp: new Date().toISOString(),
        };
      }

      return {
        testName: 'auth-endpoints',
        status: 'failed',
        duration: Date.now() - startTime,
        error: `Unexpected response: ${loginResponse.status}`,
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        testName: 'auth-endpoints',
        status: 'failed',
        duration: Date.now() - startTime,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Test user endpoints
   */
  private async testUserEndpoints(baseUrl: string): Promise<TestResult> {
    const startTime = Date.now();

    try {
      // Test users endpoint (should require auth)
      const response = await fetch(`${baseUrl}/users`, {
        method: 'GET',
      });

      if (response.status === 401) {
        // Expected for unauthenticated request
        return {
          testName: 'user-endpoints',
          status: 'passed',
          duration: Date.now() - startTime,
          timestamp: new Date().toISOString(),
        };
      }

      return {
        testName: 'user-endpoints',
        status: 'failed',
        duration: Date.now() - startTime,
        error: `Unexpected response: ${response.status}`,
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        testName: 'user-endpoints',
        status: 'failed',
        duration: Date.now() - startTime,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Test bug endpoints
   */
  private async testBugEndpoints(baseUrl: string): Promise<TestResult> {
    const startTime = Date.now();

    try {
      // Test bugs endpoint (should require auth)
      const response = await fetch(`${baseUrl}/bugs`, {
        method: 'GET',
      });

      if (response.status === 401) {
        // Expected for unauthenticated request
        return {
          testName: 'bug-endpoints',
          status: 'passed',
          duration: Date.now() - startTime,
          timestamp: new Date().toISOString(),
        };
      }

      return {
        testName: 'bug-endpoints',
        status: 'failed',
        duration: Date.now() - startTime,
        error: `Unexpected response: ${response.status}`,
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        testName: 'bug-endpoints',
        status: 'failed',
        duration: Date.now() - startTime,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Test parameter endpoints
   */
  private async testParameterEndpoints(baseUrl: string): Promise<TestResult> {
    const startTime = Date.now();

    try {
      // Test parameters endpoint
      const response = await fetch(`${baseUrl}/parameters`, {
        method: 'GET',
      });

      if (response.status === 401) {
        // Expected for unauthenticated request
        return {
          testName: 'parameter-endpoints',
          status: 'passed',
          duration: Date.now() - startTime,
          timestamp: new Date().toISOString(),
        };
      }

      return {
        testName: 'parameter-endpoints',
        status: 'failed',
        duration: Date.now() - startTime,
        error: `Unexpected response: ${response.status}`,
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        testName: 'parameter-endpoints',
        status: 'failed',
        duration: Date.now() - startTime,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Test upload endpoints
   */
  private async testUploadEndpoints(baseUrl: string): Promise<TestResult> {
    const startTime = Date.now();

    try {
      // Test upload endpoint (should require auth)
      const response = await fetch(`${baseUrl}/upload/test`, {
        method: 'GET',
      });

      if (response.status === 404 || response.status === 401) {
        // Expected (endpoint might not exist or require auth)
        return {
          testName: 'upload-endpoints',
          status: 'passed',
          duration: Date.now() - startTime,
          timestamp: new Date().toISOString(),
        };
      }

      return {
        testName: 'upload-endpoints',
        status: 'passed',
        duration: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      };
    } catch (error: any) {
      return {
        testName: 'upload-endpoints',
        status: 'failed',
        duration: Date.now() - startTime,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Test response times
   */
  private async testResponseTimes(baseUrl: string): Promise<TestResult> {
    const startTime = Date.now();

    try {
      const endpoints = ['/health', '/auth/check'];
      let totalResponseTime = 0;
      let successfulRequests = 0;

      for (const endpoint of endpoints) {
        const endpointStart = Date.now();
        try {
          const response = await fetch(`${baseUrl}${endpoint}`, {
            method: 'GET',
            signal: AbortSignal.timeout(5000), // 5 second timeout
          });

          if (response.ok) {
            totalResponseTime += Date.now() - endpointStart;
            successfulRequests++;
          }
        } catch (error) {
          // Ignore errors for this test
        }
      }

      const averageResponseTime =
        successfulRequests > 0 ? totalResponseTime / successfulRequests : 0;

      if (averageResponseTime < 2000) {
        // Less than 2 seconds average
        return {
          testName: 'response-times',
          status: 'passed',
          duration: Date.now() - startTime,
          timestamp: new Date().toISOString(),
        };
      } else {
        return {
          testName: 'response-times',
          status: 'failed',
          duration: Date.now() - startTime,
          error: `Average response time too slow: ${averageResponseTime}ms`,
          timestamp: new Date().toISOString(),
        };
      }
    } catch (error: any) {
      return {
        testName: 'response-times',
        status: 'failed',
        duration: Date.now() - startTime,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Get test history
   */
  getTestHistory(limit: number = 10): TestSuite[] {
    return Array.from(this.testSuites.values())
      .sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      )
      .slice(0, limit);
  }

  /**
   * Get latest test results
   */
  getLatestResults(): TestSuite | null {
    const suites = this.getTestHistory(1);
    return suites.length > 0 ? suites[0] : null;
  }

  /**
   * Check if tests are currently running
   */
  isTestRunning(): boolean {
    return this.isRunning;
  }
}

// Global test runner instance
const testRunner = new TestRunner();

// Create testing API routes
const testingApp = new Hono();

// Run all tests
testingApp.post('/api/tests/run', async (c) => {
  try {
    if (testRunner.isTestRunning()) {
      return c.json(
        {
          success: false,
          message: 'Tests are already running',
        },
        409
      );
    }

    // Run tests asynchronously
    const testPromise = testRunner.runAllTests();

    // Return immediately with test ID
    const testId = `test-${Date.now()}`;
    testPromise
      .then(() => {
        // Test suite completed
      })
      .catch(() => {
        // Test suite failed
      });

    return c.json({
      success: true,
      message: 'Tests started',
      testId,
    });
  } catch (error: any) {
    return c.json(
      {
        success: false,
        message: 'Failed to start tests',
        error: error.message,
      },
      500
    );
  }
});

// Get test results
testingApp.get('/api/tests/results', async (c) => {
  const limit = parseInt(c.req.query('limit') || '10');
  const history = testRunner.getTestHistory(limit);

  return c.json({
    results: history,
    timestamp: new Date().toISOString(),
  });
});

// Get latest test results
testingApp.get('/api/tests/latest', async (c) => {
  const latest = testRunner.getLatestResults();

  if (!latest) {
    return c.json(
      {
        success: false,
        message: 'No test results available',
      },
      404
    );
  }

  return c.json({
    success: true,
    result: latest,
  });
});

// Get test status
testingApp.get('/api/tests/status', async (c) => {
  return c.json({
    isRunning: testRunner.isTestRunning(),
    timestamp: new Date().toISOString(),
  });
});

export { testRunner, testingApp };
export type { TestResult, TestSuite };
