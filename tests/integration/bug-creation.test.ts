import { describe, test, expect } from 'vitest';
import request from 'supertest';

// Test the deployed Cloudflare Workers backend
const API_BASE_URL =
  'https://your-api.your-subdomain.workers.dev/api';

describe('Bug Creation ServiceType Validation Tests', () => {
  describe('POST /api/bugs - serviceType validation', () => {
    test('should reject bug creation when serviceType is missing', async () => {
      const response = await request(API_BASE_URL)
        .post('/bugs')
        .send({
          title: 'Test Bug',
          description: 'Test description',
          severity: 'high',
          status: 'open',
          // serviceType is intentionally missing
        })
        .expect(400);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toMatch(/serviceType.*required/i);
    });

    test('should accept bug creation with serviceType in body', async () => {
      const response = await request(API_BASE_URL).post('/bugs').send({
        title: 'Test Bug with serviceType',
        description: 'Test description',
        severity: 'high',
        status: 'open',
        serviceType: 'web',
      });

      // Should either succeed (201) or fail due to auth (401/403), but not due to serviceType validation
      expect([201, 401, 403]).toContain(response.status);
      if (response.status === 400) {
        // If it fails with 400, it should NOT be due to serviceType
        expect(response.body.error).not.toMatch(/serviceType.*required/i);
      }
    });

    test('should accept bug creation with service_type in body', async () => {
      const response = await request(API_BASE_URL).post('/bugs').send({
        title: 'Test Bug with service_type',
        description: 'Test description',
        severity: 'high',
        status: 'open',
        service_type: 'mobile',
      });

      // Should either succeed (201) or fail due to auth (401/403), but not due to serviceType validation
      expect([201, 401, 403]).toContain(response.status);
      if (response.status === 400) {
        // If it fails with 400, it should NOT be due to serviceType
        expect(response.body.error).not.toMatch(/serviceType.*required/i);
      }
    });

    test('should accept bug creation with serviceType in customFields', async () => {
      const response = await request(API_BASE_URL)
        .post('/bugs')
        .send({
          title: 'Test Bug with customFields serviceType',
          description: 'Test description',
          severity: 'high',
          status: 'open',
          customFields: {
            serviceType: 'api',
          },
        });

      // Should either succeed (201) or fail due to auth (401/403), but not due to serviceType validation
      expect([201, 401, 403]).toContain(response.status);
      if (response.status === 400) {
        // If it fails with 400, it should NOT be due to serviceType
        expect(response.body.error).not.toMatch(/serviceType.*required/i);
      }
    });
  });
});
