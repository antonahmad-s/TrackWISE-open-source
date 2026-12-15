// types/bug.ts
import type { z } from 'zod';
import type { insertBugSchema } from '../../../shared/schema';

export type CreateBugFormData = z.infer<typeof insertBugSchema>;

export interface CustomParameter {
  id: number;
  field: string;
  fieldLabel: string;
  type: 'select' | 'text' | 'textarea' | 'multiselect' | 'number' | 'date' | 'datetime';
  options?: string[];
  minValue?: number;
  maxValue?: number;
  required: number; // 0 or 1
  placeholder?: string;
  helpText?: string;
  order: number;
  isActive: number; // 0 or 1
  isSystemField: number; // 0 or 1
}