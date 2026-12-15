// hooks/useBugFormValidation.ts
import { useCallback } from 'react';
import { UseFormReturn, FieldErrors } from 'react-hook-form';
import { useBugFormStore } from '@/stores/useBugFormStore';
import { BUG_FORM_STEPS } from '@/config/bugFormSteps';
import type { CreateBugFormData } from '@/types/bug';

export function useBugFormValidation(form: UseFormReturn<CreateBugFormData>) {
  const {
    setStepErrors,
    clearStepErrors,
    markStepComplete,
    markStepIncomplete,
  } = useBugFormStore();

  /**
   * Validate a specific step's fields
   * @param stepIndex - Index of the step to validate
   * @returns Promise<boolean> - True if step is valid
   */
  const validateStep = useCallback(
    async (stepIndex: number): Promise<boolean> => {
      const step = BUG_FORM_STEPS[stepIndex];
      if (!step || step.fields.length === 0) {
        // Steps without validation fields (like attachments) are always valid
        clearStepErrors(stepIndex);
        markStepComplete(stepIndex);
        return true;
      }

      // Trigger validation for this step's fields
      const isValid = await form.trigger(step.fields);

      if (isValid) {
        clearStepErrors(stepIndex);
        markStepComplete(stepIndex);
      } else {
        // Collect error messages for this step
        const errors = step.fields
          .map((field) => {
            const error = form.formState.errors[field];
            return error?.message;
          })
          .filter((msg): msg is string => !!msg);

        setStepErrors(stepIndex, errors);
        markStepIncomplete(stepIndex);
      }

      return isValid;
    },
    [form, setStepErrors, clearStepErrors, markStepComplete, markStepIncomplete]
  );

  /**
   * Validate all previous steps before the current one
   * Useful to ensure data integrity before submission
   */
  const validateAllPreviousSteps = useCallback(
    async (currentStepIndex: number): Promise<boolean> => {
      const validations = await Promise.all(
        Array.from({ length: currentStepIndex }, (_, i) => validateStep(i))
      );
      return validations.every((isValid) => isValid);
    },
    [validateStep]
  );

  /**
   * Validate all steps in the form
   * Used before final submission
   */
  const validateAllSteps = useCallback(async (): Promise<boolean> => {
    const validations = await Promise.all(
      BUG_FORM_STEPS.map((_, index) => validateStep(index))
    );
    return validations.every((isValid) => isValid);
  }, [validateStep]);

  /**
   * Get errors for a specific step
   */
  const getStepErrors = useCallback((stepIndex: number): string[] => {
    const { stepErrors } = useBugFormStore.getState();
    return stepErrors.get(stepIndex) || [];
  }, []);

  /**
   * Process form errors and map them to steps
   * Useful for form-level error handling
   */
  const processFormErrors = useCallback(
    (errors: FieldErrors<CreateBugFormData>) => {
      // Clear all step errors first
      BUG_FORM_STEPS.forEach((_, index) => clearStepErrors(index));

      // Map errors to their respective steps
      BUG_FORM_STEPS.forEach((step, stepIndex) => {
        const stepFieldErrors = step.fields
          .map((field) => {
            const error = errors[field];
            return error?.message;
          })
          .filter((msg): msg is string => !!msg);

        if (stepFieldErrors.length > 0) {
          setStepErrors(stepIndex, stepFieldErrors);
          markStepIncomplete(stepIndex);
        }
      });
    },
    [setStepErrors, clearStepErrors, markStepIncomplete]
  );

  return {
    validateStep,
    validateAllPreviousSteps,
    validateAllSteps,
    getStepErrors,
    processFormErrors,
  };
}
