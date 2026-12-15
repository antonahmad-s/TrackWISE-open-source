import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api';

/**
 * Custom hook to fetch and process custom parameters
 * Returns custom parameters and a dynamic schema that includes custom fields
 */
export function useCustomParameters(baseSchema: z.ZodObject<any>) {
  // Fetch custom parameters with caching for better performance
  const { data: parametersData, isLoading } = useQuery({
    queryKey: ['bug-parameters'],
    queryFn: () => api.getParameters(),
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes (was 0 - causing performance issues!)
    refetchOnMount: false, // Don't refetch on every mount (use cache)
    refetchOnWindowFocus: false, // Don't refetch on window focus (use cache)
  });

  // Filter custom parameters (non-system fields) - special case for serviceType
  const customParameters = useMemo(() => {
    if (!parametersData?.data) return [];
    return parametersData.data
      .filter((param: any) => {
        const isActive = param.isActive === 1 || param.isActive === true;
        const isSystem =
          param.isSystemField === 1 || param.isSystemField === true;
        return isActive && (!isSystem || param.field === 'serviceType');
      })
      .sort((a: any, b: any) => a.order - b.order);
  }, [parametersData]);

  // Create dynamic schema with custom fields
  const dynamicSchema = useMemo(() => {
    const schemaFields: any = {
      ...baseSchema.shape,
    };

    // Add custom parameter validations
    customParameters.forEach((param: any) => {
      if (param.type === 'select') {
        schemaFields[param.field] =
          param.required === 1
            ? z.string().min(1, `${param.fieldLabel} is required`)
            : z.string().optional();
      } else if (param.type === 'multiselect') {
        schemaFields[param.field] =
          param.required === 1
            ? z.array(z.string()).min(1, `${param.fieldLabel} is required`)
            : z.array(z.string()).optional();
      } else if (param.type === 'textarea') {
        schemaFields[param.field] =
          param.required === 1
            ? z.string().min(1, `${param.fieldLabel} is required`)
            : z.string().optional();
      } else if (param.type === 'number') {
        // Number field with min/max validation
        // Accept strings from inputs and coerce to number using preprocess
        let baseNumber = z.number({
          invalid_type_error: `${param.fieldLabel} must be a number`,
        });

        // Add min/max constraints if defined
        if (param.minValue !== null && param.minValue !== undefined) {
          baseNumber = baseNumber.min(
            param.minValue,
            `${param.fieldLabel} must be at least ${param.minValue}`
          );
        }
        if (param.maxValue !== null && param.maxValue !== undefined) {
          baseNumber = baseNumber.max(
            param.maxValue,
            `${param.fieldLabel} must be at most ${param.maxValue}`
          );
        }

        const numberSchema = z.preprocess((val) => {
          // Convert empty string to undefined so optional required logic works
          if (val === '' || val === null || val === undefined) return val;
          // If value comes as a string (from input), coerce to number
          if (typeof val === 'string') {
            const trimmed = val.trim();
            if (trimmed === '') return undefined;
            const n = Number(trimmed);
            return Number.isNaN(n) ? val : n;
          }
          return val;
        }, baseNumber);

        schemaFields[param.field] =
          param.required === 1 ? numberSchema : numberSchema.optional();
      } else if (param.type === 'date' || param.type === 'datetime') {
        // Date/datetime field with range validation
        const minDate = param.minValue ? new Date(param.minValue * 1000) : null;
        const maxDate = param.maxValue ? new Date(param.maxValue * 1000) : null;

        let dateSchema = z.string().refine(
          (val) => {
            if (!val) return param.required !== 1; // Allow empty if not required
            const date = new Date(val);
            if (isNaN(date.getTime())) return false; // Invalid date

            // Check min date constraint
            if (minDate && date < minDate) return false;

            // Check max date constraint
            if (maxDate && date > maxDate) return false;

            return true;
          },
          (val) => {
            if (!val && param.required === 1) {
              return { message: `${param.fieldLabel} is required` };
            }
            const date = new Date(val);
            if (isNaN(date.getTime())) {
              return { message: `${param.fieldLabel} must be a valid date` };
            }
            if (minDate && date < minDate) {
              return {
                message: `${
                  param.fieldLabel
                } must be on or after ${minDate.toLocaleDateString()}`,
              };
            }
            if (maxDate && date > maxDate) {
              return {
                message: `${
                  param.fieldLabel
                } must be on or before ${maxDate.toLocaleDateString()}`,
              };
            }
            return { message: `${param.fieldLabel} is invalid` };
          }
        );

        schemaFields[param.field] =
          param.required === 1 ? dateSchema : dateSchema.optional();
      } else {
        schemaFields[param.field] =
          param.required === 1
            ? z.string().min(1, `${param.fieldLabel} is required`)
            : z.string().optional();
      }
    });

    return z.object(schemaFields);
  }, [customParameters, baseSchema]);

  return {
    customParameters,
    dynamicSchema,
    isLoading,
  };
}
