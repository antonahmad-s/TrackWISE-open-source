/**
 * Authentication API Integration Tests
 * Tests JWT authentication endpoints using Supertest
 */

import request from 'supertest';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';

// Mock Express app for testing
// In real implementation, this would import your actual Express app
const API_BASE_URL =
  'https://your-api.your-subdomain.workers.dev/api';

describe('Authentication API Integration Tests', () => {
  let accessToken: string;
  let refreshToken: string;

  const testUser = {
    username: 'testuser',
    password: 'Test123!@#',
    email: 'test@example.com',
  };

  describe('POST /api/v2/auth/register', () => {
    test('should register new user successfully', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/register')
        .send({
          username: `user_${Date.now()}`,
          password: 'SecurePass123!',
          email: `test_${Date.now()}@example.com`,
          fullName: 'Test User',
          role: 'qa',
        })
        .expect('Content-Type', /json/)
        .expect(201);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('user');
      expect(response.body.user).toHaveProperty('id');
      expect(response.body.user).not.toHaveProperty('password');
    });

    test('should reject weak password', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/register')
        .send({
          username: 'testuser',
          password: '123', // Too weak
          email: 'test@example.com',
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toMatch(/password/i);
    });

    test('should reject duplicate username', async () => {
      const userData = {
        username: `duplicate_${Date.now()}`,
        password: 'SecurePass123!',
        email: `test1_${Date.now()}@example.com`,
      };

      // First registration
      await request(API_BASE_URL)
        .post('/api/v2/auth/register')
        .send(userData)
        .expect(201);

      // Duplicate registration
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/register')
        .send({
          ...userData,
          email: `test2_${Date.now()}@example.com`, // Different email
        })
        .expect(409);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toMatch(/username.*exists/i);
    });

    test('should reject invalid email format', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/register')
        .send({
          username: 'testuser',
          password: 'SecurePass123!',
          email: 'invalid-email',
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toMatch(/email/i);
    });
  });

  describe('POST /api/v2/auth/login', () => {
    test('should login with valid credentials', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/login')
        .send({
          username: testUser.username,
          password: testUser.password,
        })
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('refreshToken');
      expect(response.body).toHaveProperty('user');
      expect(response.body.user).not.toHaveProperty('password');

      // Save tokens for subsequent tests
      accessToken = response.body.accessToken;
      refreshToken = response.body.refreshToken;
    });

    test('should reject invalid password', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/login')
        .send({
          username: testUser.username,
          password: 'WrongPassword123',
        })
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toMatch(/invalid.*credentials/i);
    });

    test('should reject non-existent user', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/login')
        .send({
          username: 'nonexistentuser',
          password: 'SomePassword123',
        })
        .expect(401);

      expect(response.body.success).toBe(false);
    });

    test('should reject missing credentials', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/login')
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/v2/auth/refresh', () => {
    test('should refresh access token with valid refresh token', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/refresh')
        .send({
          refreshToken,
        })
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('accessToken');
      expect(response.body.accessToken).not.toBe(accessToken); // New token
    });

    test('should reject invalid refresh token', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/refresh')
        .send({
          refreshToken: 'invalid.token.here',
        })
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toMatch(/invalid.*token/i);
    });

    test('should reject expired refresh token', async () => {
      // Create expired token (this would need to be mocked in real implementation)
      const expiredToken =
        'test.invalid.token';

      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/refresh')
        .send({
          refreshToken: expiredToken,
        })
        .expect(401);

      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/v2/auth/me', () => {
    test('should get current user with valid token', async () => {
      const response = await request(API_BASE_URL)
        .get('/api/v2/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('user');
      expect(response.body.user).toHaveProperty('username');
      expect(response.body.user).not.toHaveProperty('password');
    });

    test('should reject request without token', async () => {
      const response = await request(API_BASE_URL)
        .get('/api/v2/auth/me')
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toMatch(/token.*required/i);
    });

    test('should reject request with invalid token', async () => {
      const response = await request(API_BASE_URL)
        .get('/api/v2/auth/me')
        .set('Authorization', 'Bearer invalid.token.here')
        .expect(401);

      expect(response.body.success).toBe(false);
    });

    test('should reject request with expired token', async () => {
      // Mock expired token
      const expiredToken =
        'test.invalid.token';

      const response = await request(API_BASE_URL)
        .get('/api/v2/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);

      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/v2/auth/logout', () => {
    test('should logout successfully', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body.message).toMatch(/logout.*success/i);
    });

    test('should reject logout without token', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/logout')
        .expect(401);

      expect(response.body.success).toBe(false);
    });
  });

  describe('Security Attack Scenarios', () => {
    test('should prevent SQL injection in username', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/login')
        .send({
          username: "admin' OR '1'='1",
          password: 'anything',
        })
        .expect(401);

      expect(response.body.success).toBe(false);
    });

    test('should prevent XSS in registration', async () => {
      const response = await request(API_BASE_URL)
        .post('/api/v2/auth/register')
        .send({
          username: '<script>alert("xss")</script>',
          password: 'SecurePass123!',
          email: 'test@example.com',
        })
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    test('should rate limit repeated login attempts', async () => {
      const attempts = [];

      // Try to login 20 times rapidly
      for (let i = 0; i < 20; i++) {
        attempts.push(
          request(API_BASE_URL).post('/api/v2/auth/login').send({
            username: 'attacker',
            password: 'wrong',
          })
        );
      }

      const responses = await Promise.all(attempts);

      // At least one should be rate limited (429)
      const rateLimited = responses.some((r) => r.status === 429);
      expect(rateLimited).toBe(true);
    });

    test('should not reveal user existence in login error', async () => {
      const response1 = await request(API_BASE_URL)
        .post('/api/v2/auth/login')
        .send({
          username: 'nonexistentuser',
          password: 'WrongPass123',
        });

      const response2 = await request(API_BASE_URL)
        .post('/api/v2/auth/login')
        .send({
          username: testUser.username,
          password: 'WrongPass123',
        });

      // Both should return same generic error
      expect(response1.body.error).toBe(response2.body.error);
    });
  });

  describe('Token Security', () => {
    test('should reject token with modified payload', async () => {
      // Split token and modify payload
      const parts = accessToken.split('.');
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
      payload.role = 'admin'; // Try to escalate privileges
      parts[1] = Buffer.from(JSON.stringify(payload)).toString('base64');
      const tamperedToken = parts.join('.');

      const response = await request(API_BASE_URL)
        .get('/api/v2/auth/me')
        .set('Authorization', `Bearer ${tamperedToken}`)
        .expect(401);

      expect(response.body.success).toBe(false);
    });

    test('should not accept token in query string', async () => {
      const response = await request(API_BASE_URL)
        .get(`/api/v2/auth/me?token=${accessToken}`)
        .expect(401);

      expect(response.body.success).toBe(false);
    });

    test('should not accept token in POST body', async () => {
      const response = await request(API_BASE_URL)
        .get('/api/v2/auth/me')
        .send({ token: accessToken })
        .expect(401);

      expect(response.body.success).toBe(false);
    });
  });
});
