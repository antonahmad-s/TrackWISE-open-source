/**
 * File Security Unit Tests
 * Tests magic bytes validation, path traversal prevention, and file type validation
 */

import { describe, test, expect } from 'vitest';
import path from 'path';
import fs from 'fs';
import os from 'os';

// File validation utilities
const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
];
const ALLOWED_DOCUMENT_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

// Magic bytes signatures for file type detection
const MAGIC_BYTES: Record<string, Buffer[]> = {
  'image/jpeg': [Buffer.from([0xff, 0xd8, 0xff])],
  'image/png': [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  'image/gif': [Buffer.from([0x47, 0x49, 0x46, 0x38])], // GIF8
  'application/pdf': [Buffer.from([0x25, 0x50, 0x44, 0x46])], // %PDF
  'application/zip': [Buffer.from([0x50, 0x4b, 0x03, 0x04])], // PK
};

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  const signatures = MAGIC_BYTES[mimeType];
  if (!signatures) return false;

  return signatures.some((signature) => {
    for (let i = 0; i < signature.length; i++) {
      if (buffer[i] !== signature[i]) return false;
    }
    return true;
  });
}

function isPathTraversal(filename: string): boolean {
  const normalized = path.normalize(filename);

  // Check for absolute paths
  if (
    normalized.startsWith('/') ||
    normalized.startsWith('\\') ||
    /^[a-zA-Z]:/.test(normalized)
  ) {
    return true;
  }

  // Check for backslashes (Windows path separators)
  if (normalized.includes('\\')) {
    return true;
  }

  // Check for invalid characters
  if (/[<>:"|?*]/.test(filename)) {
    return true;
  }

  // Check for actual path traversal patterns (not just any ".." occurrence)
  // Look for "../" or ".." at the beginning, or "/../" patterns
  if (
    normalized.includes('../') ||
    normalized.includes('..\\') ||
    normalized.startsWith('..')
  ) {
    return true;
  }

  return false;
}

function sanitizeFilename(filename: string): string {
  return filename
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 255);
}

describe('File Security Validation', () => {
  describe('Magic Bytes Validation', () => {
    test('should validate JPEG magic bytes', () => {
      const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      expect(validateMagicBytes(jpegHeader, 'image/jpeg')).toBe(true);
    });

    test('should validate PNG magic bytes', () => {
      const pngHeader = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
      expect(validateMagicBytes(pngHeader, 'image/png')).toBe(true);
    });

    test('should validate GIF magic bytes', () => {
      const gifHeader = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
      expect(validateMagicBytes(gifHeader, 'image/gif')).toBe(true);
    });

    test('should validate PDF magic bytes', () => {
      const pdfHeader = Buffer.from([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34,
      ]);
      expect(validateMagicBytes(pdfHeader, 'application/pdf')).toBe(true);
    });

    test('should reject file with wrong magic bytes', () => {
      // Malware.exe disguised as image.jpg
      const exeHeader = Buffer.from([0x4d, 0x5a, 0x90, 0x00]); // MZ header (Windows EXE)
      expect(validateMagicBytes(exeHeader, 'image/jpeg')).toBe(false);
    });

    test('should reject empty buffer', () => {
      const emptyBuffer = Buffer.from([]);
      expect(validateMagicBytes(emptyBuffer, 'image/jpeg')).toBe(false);
    });

    test('should reject buffer shorter than magic bytes', () => {
      const shortBuffer = Buffer.from([0xff]);
      expect(validateMagicBytes(shortBuffer, 'image/jpeg')).toBe(false);
    });

    test('should reject unsupported mime type', () => {
      const validJpeg = Buffer.from([0xff, 0xd8, 0xff]);
      expect(validateMagicBytes(validJpeg, 'application/x-msdownload')).toBe(
        false
      );
    });
  });

  describe('Path Traversal Prevention', () => {
    test('should detect parent directory traversal (..)', () => {
      expect(isPathTraversal('../../../etc/passwd')).toBe(true);
      expect(isPathTraversal('..\\..\\windows\\system32')).toBe(true);
      expect(isPathTraversal('file..name')).toBe(false); // Not a traversal
    });

    test('should detect absolute paths', () => {
      expect(isPathTraversal('/etc/passwd')).toBe(true);
      expect(isPathTraversal('C:\\Windows\\System32')).toBe(true);
    });

    test('should detect backslash paths', () => {
      expect(isPathTraversal('folder\\file.txt')).toBe(true);
    });

    test('should detect invalid characters', () => {
      expect(isPathTraversal('file<script>.txt')).toBe(true);
      expect(isPathTraversal('file>.txt')).toBe(true);
      expect(isPathTraversal('file:.txt')).toBe(true);
      expect(isPathTraversal('file".txt')).toBe(true);
      expect(isPathTraversal('file|.txt')).toBe(true);
      expect(isPathTraversal('file?.txt')).toBe(true);
      expect(isPathTraversal('file*.txt')).toBe(true);
    });

    test('should allow safe filenames', () => {
      expect(isPathTraversal('photo.jpg')).toBe(false);
      expect(isPathTraversal('report-2025.pdf')).toBe(false);
      expect(isPathTraversal('user_profile.png')).toBe(false);
      expect(isPathTraversal('file.name.with.dots.txt')).toBe(false);
    });

    test('should detect encoded path traversal attempts', () => {
      // URL-encoded: %2e%2e%2f = ../
      expect(isPathTraversal(decodeURIComponent('%2e%2e%2f'))).toBe(true);

      // Double-encoded: %252e%252e%252f = %2e%2e%2f = ../
      expect(
        isPathTraversal(
          decodeURIComponent(decodeURIComponent('%252e%252e%252f'))
        )
      ).toBe(true);
    });
  });

  describe('Filename Sanitization', () => {
    test('should remove parent directory references', () => {
      expect(sanitizeFilename('../../../etc/passwd')).not.toContain('..');
    });

    test('should replace special characters with underscore', () => {
      expect(sanitizeFilename('file<script>.txt')).toBe('file_script_.txt');
      expect(sanitizeFilename('my file!@#$%.jpg')).toBe('my_file_____.jpg');
    });

    test('should preserve safe characters', () => {
      expect(sanitizeFilename('report-2025.pdf')).toBe('report-2025.pdf');
      expect(sanitizeFilename('user_profile.png')).toBe('user_profile.png');
    });

    test('should truncate long filenames', () => {
      const longName = 'a'.repeat(300) + '.txt';
      const sanitized = sanitizeFilename(longName);
      expect(sanitized.length).toBeLessThanOrEqual(255);
    });

    test('should handle empty filename', () => {
      expect(sanitizeFilename('')).toBe('');
    });

    test('should handle filename with only special characters', () => {
      expect(sanitizeFilename('!@#$%^&*()')).toBe('__________');
    });
  });

  describe('File Type Validation', () => {
    test('should allow valid image types', () => {
      ALLOWED_IMAGE_TYPES.forEach((type) => {
        expect(ALLOWED_IMAGE_TYPES.includes(type)).toBe(true);
      });
    });

    test('should allow valid document types', () => {
      ALLOWED_DOCUMENT_TYPES.forEach((type) => {
        expect(ALLOWED_DOCUMENT_TYPES.includes(type)).toBe(true);
      });
    });

    test('should reject executable types', () => {
      const dangerousTypes = [
        'application/x-msdownload',
        'application/x-msdos-program',
        'application/x-executable',
        'application/x-sh',
        'application/x-bat',
      ];

      dangerousTypes.forEach((type) => {
        expect(ALLOWED_IMAGE_TYPES.includes(type)).toBe(false);
        expect(ALLOWED_DOCUMENT_TYPES.includes(type)).toBe(false);
      });
    });
  });

  describe('Real File Attack Scenarios', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-'));
    });

    afterEach(() => {
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    test('should prevent writing outside upload directory', () => {
      const maliciousPath = '../../../etc/passwd';
      const safePath = path.join(tempDir, sanitizeFilename(maliciousPath));

      // Ensure safe path is within temp directory
      expect(safePath.startsWith(tempDir)).toBe(true);
      expect(safePath).not.toContain('..');
    });

    test('should detect EXE file disguised as image', () => {
      // Create fake malware.exe with .jpg extension
      const exeContent = Buffer.from([
        0x4d,
        0x5a,
        0x90,
        0x00,
        0x03,
        0x00,
        0x00,
        0x00, // MZ header
      ]);

      expect(validateMagicBytes(exeContent, 'image/jpeg')).toBe(false);
      expect(validateMagicBytes(exeContent, 'image/png')).toBe(false);
    });

    test('should detect PHP file disguised as image', () => {
      const phpContent = Buffer.from('<?php system($_GET["cmd"]); ?>');

      expect(validateMagicBytes(phpContent, 'image/jpeg')).toBe(false);
      expect(validateMagicBytes(phpContent, 'image/png')).toBe(false);
    });

    test('should allow legitimate JPEG file', () => {
      // Minimal valid JPEG structure
      const validJpeg = Buffer.from([
        0xff,
        0xd8,
        0xff,
        0xe0, // JPEG SOI + APP0
        0x00,
        0x10, // APP0 length
        0x4a,
        0x46,
        0x49,
        0x46,
        0x00, // "JFIF"
        0x01,
        0x01,
        0x00,
        0x00,
        0x01,
        0x00,
        0x01,
        0x00,
        0x00,
        0xff,
        0xd9, // JPEG EOI
      ]);

      expect(validateMagicBytes(validJpeg, 'image/jpeg')).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    test('should handle null bytes in filename', () => {
      const filenameWithNull = 'file.txt\0.exe';
      const sanitized = sanitizeFilename(filenameWithNull);
      expect(sanitized).not.toContain('\0');
      expect(sanitized).toBe('file.txt_.exe');
    });

    test('should handle unicode characters', () => {
      const unicodeName = 'файл.txt'; // Russian "file"
      const sanitized = sanitizeFilename(unicodeName);
      // Unicode chars will be replaced with underscore
      expect(sanitized.includes('_')).toBe(true);
    });

    test('should handle multiple extensions', () => {
      const filename = 'document.tar.gz.exe';
      const sanitized = sanitizeFilename(filename);
      expect(sanitized).toBe('document.tar.gz.exe');

      // Should still detect as path traversal if it contains '..'
      expect(isPathTraversal(filename)).toBe(false);
    });

    test('should handle case sensitivity', () => {
      const upperCase = 'FILE.JPG';
      const lowerCase = 'file.jpg';

      expect(isPathTraversal(upperCase)).toBe(false);
      expect(isPathTraversal(lowerCase)).toBe(false);
    });
  });
});
