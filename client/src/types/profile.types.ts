import { z } from 'zod';

// ✅ SOLUSI: Role sebagai string biasa, validasi dari server
export const UserSchema = z.object({
  id: z.string().uuid(),
  username: z.string().min(3).max(30),
  email: z.string().email(),
  fullName: z.string().nullable(),
  role: z.string(), // ✅ Terima role apa saja dari backend
  roleLabel: z.string().optional(), // ✅ Backend mengirim label
  roleColor: z.string().optional(), // ✅ Backend mengirim warna
  profilePicture: z.string().url().nullable().optional(),
  createdAt: z.string().datetime(),
  telegramUsername: z.string().nullable().optional(),
  telegramUserId: z.string().nullable().optional(),
  telegramChatId: z.string().nullable().optional(),
  telegramNotificationsEnabled: z.number().optional(),
});

export const BugSchema = z.object({
  id: z.string().uuid(),
  bugNumber: z.number().int().positive(),
  title: z.string().min(1).max(200),
  projectName: z.string().min(1),
  status: z.string(),
});

// Validation schemas for mutations
export const ProfileUpdateSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  email: z.string().email().optional(),
});

export const PasswordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Password must contain uppercase letter')
      .regex(/[a-z]/, 'Password must contain lowercase letter')
      .regex(/[0-9]/, 'Password must contain number'),
    confirmPassword: z.string().min(1, 'Please confirm password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

export const ImageUploadSchema = z.object({
  file: z
    .instanceof(File)
    .refine((file) => file.size <= 5 * 1024 * 1024, 'Max size is 5MB')
    .refine(
      (file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type),
      'Only .jpg, .png, .webp formats are supported'
    ),
});

export type User = z.infer<typeof UserSchema>;
export type Bug = z.infer<typeof BugSchema>;
export type ProfileUpdate = z.infer<typeof ProfileUpdateSchema>;
export type PasswordChange = z.infer<typeof PasswordChangeSchema>;
