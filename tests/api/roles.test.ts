/**
 * Roles API Test Suite
 *
 * Tests for CRUD operations on roles endpoints
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// Mock data
const mockSuperadminToken = 'mock-superadmin-token';
const mockAdminToken = 'mock-admin-token';
const mockUserToken = 'mock-user-token';

// Use base URL without /api suffix to avoid double /api/api paths
const API_URL = process.env.TEST_API_URL || 'http://localhost:5000';

describe('Roles API - POST /api/roles', () => {
  describe('Happy Path', () => {
    it('should create role as superadmin', async () => {
      const roleData = {
        name: 'Project Manager',
        description: 'Manages projects and teams',
        permissions: ['view_bugs', 'create_bugs', 'edit_bugs'],
      };

      const response = await fetch(`${API_URL}/api/roles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
        body: JSON.stringify(roleData),
      });

      const data = await response.json();

      expect(response.status).toBe(201);
      expect(data.success).toBe(true);
      expect(data.data.name).toBe('Project Manager');
      expect(data.data.permissions).toEqual([
        'view_bugs',
        'create_bugs',
        'edit_bugs',
      ]);
    });
  });

  describe('Authorization', () => {
    it('should return 401 without token', async () => {
      const response = await fetch(`${API_URL}/api/roles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Test', permissions: [] }),
      });

      expect(response.status).toBe(401);
    });

    it('should return 403 for admin user', async () => {
      const response = await fetch(`${API_URL}/api/roles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockAdminToken}`,
        },
        body: JSON.stringify({ name: 'Test', permissions: [] }),
      });

      expect(response.status).toBe(403);
    });

    it('should return 403 for regular user', async () => {
      const response = await fetch(`${API_URL}/api/roles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockUserToken}`,
        },
        body: JSON.stringify({ name: 'Test', permissions: [] }),
      });

      expect(response.status).toBe(403);
    });
  });

  describe('Validation', () => {
    it('should return 400 for missing name', async () => {
      const response = await fetch(`${API_URL}/api/roles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
        body: JSON.stringify({ permissions: [] }),
      });

      const data = await response.json();
      expect(response.status).toBe(400);
      expect(data.message).toContain('name');
    });

    it('should return 400 for empty name', async () => {
      const response = await fetch(`${API_URL}/api/roles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
        body: JSON.stringify({ name: '   ', permissions: [] }),
      });

      expect(response.status).toBe(400);
    });

    it('should return 400 for invalid permissions type', async () => {
      const response = await fetch(`${API_URL}/api/roles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
        body: JSON.stringify({ name: 'Test', permissions: 'not-an-array' }),
      });

      const data = await response.json();
      expect(response.status).toBe(400);
      expect(data.message).toContain('array');
    });

    it('should return 409 for duplicate name', async () => {
      // This test assumes 'Admin' role already exists
      const response = await fetch(`${API_URL}/api/roles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
        body: JSON.stringify({ name: 'Admin', permissions: [] }),
      });

      expect(response.status).toBe(409);
    });
  });
});

describe('Roles API - PUT /api/roles/:id', () => {
  let testRoleId: string;

  beforeAll(async () => {
    // Create a test role
    const response = await fetch(`${API_URL}/api/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mockSuperadminToken}`,
      },
      body: JSON.stringify({
        name: 'Test Role for Update',
        permissions: [],
      }),
    });
    const data = await response.json();
    testRoleId = data.data.id;
  });

  afterAll(async () => {
    // Clean up test role
    if (testRoleId) {
      await fetch(`${API_URL}/api/roles/${testRoleId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
      });
    }
  });

  describe('Happy Path', () => {
    it('should update role successfully', async () => {
      const updates = {
        name: 'Updated Test Role',
        description: 'Updated description',
        permissions: ['view_bugs'],
      };

      const response = await fetch(`${API_URL}/api/roles/${testRoleId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
        body: JSON.stringify(updates),
      });

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.name).toBe('Updated Test Role');
    });

    it('should allow partial updates', async () => {
      const response = await fetch(`${API_URL}/api/roles/${testRoleId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
        body: JSON.stringify({ description: 'Only description updated' }),
      });

      expect(response.status).toBe(200);
    });
  });

  describe('System Role Protection', () => {
    it('should prevent updating system role', async () => {
      // Get admin role ID (system role)
      const rolesResponse = await fetch(`${API_URL}/api/roles`, {
        headers: { Authorization: `Bearer ${mockSuperadminToken}` },
      });
      const rolesData = await rolesResponse.json();
      const adminRole = rolesData.data.find((r: any) => r.name === 'admin');

      const response = await fetch(`${API_URL}/api/roles/${adminRole.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
        body: JSON.stringify({ name: 'Hacked Admin' }),
      });

      expect(response.status).toBe(403);
    });
  });
});

describe('Roles API - DELETE /api/roles/:id', () => {
  let testRoleId: string;

  beforeAll(async () => {
    // Create a test role
    const response = await fetch(`${API_URL}/api/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mockSuperadminToken}`,
      },
      body: JSON.stringify({
        name: 'Test Role for Delete',
        permissions: [],
      }),
    });
    const data = await response.json();
    testRoleId = data.data.id;
  });

  describe('Happy Path', () => {
    it('should delete unused role', async () => {
      const response = await fetch(`${API_URL}/api/roles/${testRoleId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
      });

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
    });
  });

  describe('System Role Protection', () => {
    it('should prevent deleting system roles', async () => {
      // Get admin role ID
      const rolesResponse = await fetch(`${API_URL}/api/roles`, {
        headers: { Authorization: `Bearer ${mockSuperadminToken}` },
      });
      const rolesData = await rolesResponse.json();
      const systemRole = rolesData.data.find((r: any) =>
        ['admin', 'superadmin', 'developer', 'tester'].includes(r.name)
      );

      const response = await fetch(`${API_URL}/api/roles/${systemRole.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${mockSuperadminToken}`,
        },
      });

      expect(response.status).toBe(403);
    });
  });

  describe('Error Cases', () => {
    it('should return 404 for non-existent role', async () => {
      const response = await fetch(
        `${API_URL}/api/roles/00000000-0000-0000-0000-000000000000`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${mockSuperadminToken}`,
          },
        }
      );

      expect(response.status).toBe(404);
    });
  });
});

describe('Roles API - Rate Limiting', () => {
  it('should rate limit excessive requests', async () => {
    // Make many requests quickly
    const requests = Array(100)
      .fill(null)
      .map(() =>
        fetch(`${API_URL}/api/roles`, {
          headers: { Authorization: `Bearer ${mockSuperadminToken}` },
        })
      );

    const responses = await Promise.all(requests);
    const rateLimitedResponses = responses.filter((r) => r.status === 429);

    // Should have at least some rate-limited responses
    expect(rateLimitedResponses.length).toBeGreaterThan(0);
  }, 30000); // 30s timeout
});
