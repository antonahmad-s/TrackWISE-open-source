/**
 * Type definitions for API documentation
 * Ensures type safety throughout the API docs component
 */

import type { LucideIcon } from 'lucide-react';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiEndpoint {
  method: HttpMethod;
  path: string;
  description: string;
  auth: boolean;
  permission?: string;
  queryParams?: Record<string, string>;
  request?: Record<string, unknown> | string;
  response?: Record<string, unknown> | string;
}

export interface ApiSection {
  id: string;
  title: string;
  icon: LucideIcon; // Type-safe icon component (replaces any)
  color: string;
  bgColor: string;
  endpoints: ApiEndpoint[];
}

export interface ApiStats {
  totalEndpoints: number;
  totalSections: number;
  authType: string;
  baseUrl: string;
}

export interface DataTypeSchema {
  [key: string]: string;
}

export interface ErrorExample {
  success: boolean;
  message: string;
  errors?: Record<string, string>;
  error?: string;
}
