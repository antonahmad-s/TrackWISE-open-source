/**
 * Custom Field Rendering Unit Tests
 * Tests the renderCustomFieldValue utility function for security and correctness
 */

import { renderCustomFieldValue } from '../../client/src/lib/utils';

describe('renderCustomFieldValue', () => {
  describe('Basic Functionality', () => {
    test('should render string values correctly', () => {
      const customFields = { testField: 'hello world' };
      expect(renderCustomFieldValue(customFields, 'testField')).toBe(
        'hello world'
      );
    });

    test('should render number values correctly', () => {
      const customFields = { testField: 42 };
      expect(renderCustomFieldValue(customFields, 'testField')).toBe('42');
    });

    test('should render boolean values as Yes/No', () => {
      const customFields = { boolField: true, falseField: false };
      expect(renderCustomFieldValue(customFields, 'boolField')).toBe('Yes');
      expect(renderCustomFieldValue(customFields, 'falseField')).toBe('No');
    });

    test('should render array values joined by comma', () => {
      const customFields = { arrayField: ['item1', 'item2', 'item3'] };
      expect(renderCustomFieldValue(customFields, 'arrayField')).toBe(
        'item1, item2, item3'
      );
    });

    test('should render empty array as dash', () => {
      const customFields = { emptyArray: [] };
      expect(renderCustomFieldValue(customFields, 'emptyArray')).toBe('—');
    });

    test('should render null/undefined values as dash', () => {
      const customFields = {
        nullField: null,
        undefinedField: undefined,
        emptyString: '',
      };
      expect(renderCustomFieldValue(customFields, 'nullField')).toBe('—');
      expect(renderCustomFieldValue(customFields, 'undefinedField')).toBe('—');
      expect(renderCustomFieldValue(customFields, 'emptyString')).toBe('—');
    });

    test('should render non-existent fields as dash', () => {
      const customFields = { existingField: 'value' };
      expect(renderCustomFieldValue(customFields, 'nonExistentField')).toBe(
        '—'
      );
    });
  });

  describe('JSON Parsing (API Format)', () => {
    test('should parse valid JSON string correctly', () => {
      const jsonString = '{"testField": "parsed value"}';
      expect(renderCustomFieldValue(jsonString, 'testField', true)).toBe(
        'parsed value'
      );
    });

    test('should handle invalid JSON gracefully', () => {
      const invalidJson = '{"invalid": json}';
      expect(renderCustomFieldValue(invalidJson, 'testField', true)).toBe('—');
    });

    test('should handle empty JSON string', () => {
      const emptyJson = '{}';
      expect(renderCustomFieldValue(emptyJson, 'testField', true)).toBe('—');
    });

    test('should handle null JSON string', () => {
      expect(renderCustomFieldValue(null, 'testField', true)).toBe('—');
    });

    test('should handle undefined JSON string', () => {
      expect(renderCustomFieldValue(undefined, 'testField', true)).toBe('—');
    });

    test('should use object directly when not in API format', () => {
      const customFields = { testField: 'direct value' };
      expect(renderCustomFieldValue(customFields, 'testField', false)).toBe(
        'direct value'
      );
    });
  });

  describe('Array Handling', () => {
    test('should handle arrays with mixed types', () => {
      const customFields = { mixedArray: ['string', 42, true, null, ''] };
      expect(renderCustomFieldValue(customFields, 'mixedArray')).toBe(
        'string, 42, Yes'
      );
    });

    test('should handle arrays with objects', () => {
      const customFields = { objectArray: [{}, 'valid'] };
      expect(renderCustomFieldValue(customFields, 'objectArray')).toBe(
        '[Object], valid'
      );
    });

    test('should filter out null/empty values in arrays', () => {
      const customFields = { filteredArray: ['valid', null, '', 'also valid'] };
      expect(renderCustomFieldValue(customFields, 'filteredArray')).toBe(
        'valid, also valid'
      );
    });

    test('should handle array with only null/empty values', () => {
      const customFields = { nullArray: [null, '', undefined] };
      expect(renderCustomFieldValue(customFields, 'nullArray')).toBe('—');
    });
  });

  describe('Object Handling', () => {
    test('should render objects as [Object]', () => {
      const customFields = { objectField: { key: 'value' } };
      expect(renderCustomFieldValue(customFields, 'objectField')).toBe(
        '[Object]'
      );
    });

    test('should render Date objects as [Object]', () => {
      const customFields = { dateField: new Date() };
      expect(renderCustomFieldValue(customFields, 'dateField')).toBe(
        '[Object]'
      );
    });
  });

  describe('Function and Symbol Handling', () => {
    test('should render functions as [Function]', () => {
      const customFields = { funcField: () => 'test' };
      expect(renderCustomFieldValue(customFields, 'funcField')).toBe(
        '[Function]'
      );
    });

    test('should render symbols as [Function]', () => {
      const customFields = { symbolField: Symbol('test') };
      expect(renderCustomFieldValue(customFields, 'symbolField')).toBe(
        '[Function]'
      );
    });
  });

  describe('Edge Cases and Error Handling', () => {
    test('should handle invalid field names', () => {
      const customFields = { validField: 'value' };
      expect(renderCustomFieldValue(customFields, '')).toBe('—');
      expect(renderCustomFieldValue(customFields, null as any)).toBe('—');
      expect(renderCustomFieldValue(customFields, undefined as any)).toBe('—');
      expect(renderCustomFieldValue(customFields, 123 as any)).toBe('—');
    });

    test('should handle zero values correctly', () => {
      const customFields = { zeroField: 0, falseField: false };
      expect(renderCustomFieldValue(customFields, 'zeroField')).toBe('0');
      expect(renderCustomFieldValue(customFields, 'falseField')).toBe('No');
    });

    test('should handle whitespace-only strings', () => {
      const customFields = { spaceField: '   ', tabField: '\t\n' };
      expect(renderCustomFieldValue(customFields, 'spaceField')).toBe('—');
      expect(renderCustomFieldValue(customFields, 'tabField')).toBe('—');
    });

    test('should handle very long strings', () => {
      const longString = 'a'.repeat(10000);
      const customFields = { longField: longString };
      expect(renderCustomFieldValue(customFields, 'longField')).toBe(
        longString
      );
    });

    test('should handle special characters', () => {
      const customFields = {
        specialField: 'Hello <script>alert("xss")</script> World',
      };
      expect(renderCustomFieldValue(customFields, 'specialField')).toBe(
        'Hello <script>alert("xss")</script> World'
      );
    });

    test('should handle Unicode characters', () => {
      const customFields = { unicodeField: '🚀 Hello 世界 🌍' };
      expect(renderCustomFieldValue(customFields, 'unicodeField')).toBe(
        '🚀 Hello 世界 🌍'
      );
    });
  });

  describe('Security Tests', () => {
    test('should handle prototype pollution attempts', () => {
      const maliciousJson = '{"__proto__": {"polluted": true}}';
      const result = renderCustomFieldValue(maliciousJson, 'polluted', true);
      expect(result).toBe('—'); // Should not find polluted property
    });

    test('should handle deeply nested JSON without issues', () => {
      const deepJson = JSON.stringify({
        field: 'value',
        nested: { deep: { value: 'nested' } },
      });
      expect(renderCustomFieldValue(deepJson, 'field', true)).toBe('value');
      expect(renderCustomFieldValue(deepJson, 'nested', true)).toBe('[Object]');
    });

    test('should handle circular references in objects (not JSON)', () => {
      const circular: any = { self: null };
      circular.self = circular;
      const customFields = { circularField: circular };
      expect(renderCustomFieldValue(customFields, 'circularField')).toBe(
        '[Object]'
      );
    });

    test('should handle extremely large JSON strings', () => {
      const largeJson = JSON.stringify({ field: 'x'.repeat(100000) });
      expect(renderCustomFieldValue(largeJson, 'field', true)).toBe(
        'x'.repeat(100000)
      );
    });
  });

  describe('Type Coercion Edge Cases', () => {
    test('should handle NaN values', () => {
      const customFields = { nanField: NaN };
      expect(renderCustomFieldValue(customFields, 'nanField')).toBe('NaN');
    });

    test('should handle Infinity values', () => {
      const customFields = { infField: Infinity, negInfField: -Infinity };
      expect(renderCustomFieldValue(customFields, 'infField')).toBe('Infinity');
      expect(renderCustomFieldValue(customFields, 'negInfField')).toBe(
        '-Infinity'
      );
    });

    test('should handle BigInt values', () => {
      const customFields = { bigIntField: BigInt('12345678901234567890') };
      expect(renderCustomFieldValue(customFields, 'bigIntField')).toBe(
        '12345678901234567890'
      );
    });

    test('should handle RegExp objects', () => {
      const customFields = { regexField: /test/gi };
      expect(renderCustomFieldValue(customFields, 'regexField')).toBe(
        '[Object]'
      );
    });
  });

  describe('API Format Toggle', () => {
    test('should parse JSON when isApiFormat is true', () => {
      const jsonString = '{"field": "value"}';
      expect(renderCustomFieldValue(jsonString, 'field', true)).toBe('value');
    });

    test('should not parse JSON when isApiFormat is false', () => {
      const jsonString = '{"field": "value"}';
      expect(renderCustomFieldValue(jsonString, 'field', false)).toBe('—'); // jsonString is not an object
    });

    test('should handle object input regardless of isApiFormat', () => {
      const customFields = { field: 'value' };
      expect(renderCustomFieldValue(customFields, 'field', true)).toBe('value');
      expect(renderCustomFieldValue(customFields, 'field', false)).toBe(
        'value'
      );
    });
  });

  describe('Error Recovery', () => {
    test('should recover from JSON parse errors', () => {
      const invalidJson = '{"unclosed": "object"';
      expect(renderCustomFieldValue(invalidJson, 'anyField', true)).toBe('—');
    });

    test('should handle malformed JSON with special characters', () => {
      const malformedJson = '{"field": "value with "quotes" inside"}';
      expect(renderCustomFieldValue(malformedJson, 'field', true)).toBe('—');
    });

    test('should handle JSON with comments (non-standard)', () => {
      const jsonWithComments = '{"field": "value"} // comment';
      expect(renderCustomFieldValue(jsonWithComments, 'field', true)).toBe('—');
    });
  });
});
