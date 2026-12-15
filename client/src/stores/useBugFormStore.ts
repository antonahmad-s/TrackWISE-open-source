// stores/useBugFormStore.ts
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { CreateBugFormData } from '@/types/bug';

interface BugFormState {
  // Form data
  formData: Partial<CreateBugFormData>;

  // Step management
  currentStep: number;
  completedSteps: Set<number>;

  // Validation state
  stepErrors: Map<number, string[]>;

  // File management
  files: File[];

  // UI state
  isSubmitting: boolean;

  // Actions
  setFormData: (data: Partial<CreateBugFormData>) => void;
  updateField: <K extends keyof CreateBugFormData>(
    field: K,
    value: CreateBugFormData[K]
  ) => void;

  setCurrentStep: (step: number) => void;
  markStepComplete: (step: number) => void;
  markStepIncomplete: (step: number) => void;

  setStepErrors: (step: number, errors: string[]) => void;
  clearStepErrors: (step: number) => void;

  addFile: (file: File) => void;
  removeFile: (index: number) => void;
  setFiles: (files: File[]) => void;

  setIsSubmitting: (isSubmitting: boolean) => void;

  reset: () => void;
}

const initialState = {
  formData: {},
  currentStep: 0,
  completedSteps: new Set<number>(),
  stepErrors: new Map<number, string[]>(),
  files: [],
  isSubmitting: false,
};

export const useBugFormStore = create<BugFormState>()(
  devtools(
    (set) => ({
      ...initialState,

      setFormData: (data) =>
        set(
          (state) => ({
            formData: { ...state.formData, ...data },
          }),
          false,
          'setFormData'
        ),

      updateField: (field, value) =>
        set(
          (state) => ({
            formData: { ...state.formData, [field]: value },
          }),
          false,
          `updateField/${field}`
        ),

      setCurrentStep: (step) =>
        set({ currentStep: step }, false, 'setCurrentStep'),

      markStepComplete: (step) =>
        set(
          (state) => ({
            completedSteps: new Set([...state.completedSteps, step]),
          }),
          false,
          'markStepComplete'
        ),

      markStepIncomplete: (step) =>
        set(
          (state) => {
            const newCompleted = new Set(state.completedSteps);
            newCompleted.delete(step);
            return { completedSteps: newCompleted };
          },
          false,
          'markStepIncomplete'
        ),

      setStepErrors: (step, errors) =>
        set(
          (state) => {
            const newErrors = new Map(state.stepErrors);
            newErrors.set(step, errors);
            return { stepErrors: newErrors };
          },
          false,
          'setStepErrors'
        ),

      clearStepErrors: (step) =>
        set(
          (state) => {
            const newErrors = new Map(state.stepErrors);
            newErrors.delete(step);
            return { stepErrors: newErrors };
          },
          false,
          'clearStepErrors'
        ),

      addFile: (file) =>
        set(
          (state) => ({
            files: [...state.files, file],
          }),
          false,
          'addFile'
        ),

      removeFile: (index) =>
        set(
          (state) => ({
            files: state.files.filter((_, i) => i !== index),
          }),
          false,
          'removeFile'
        ),

      setFiles: (files) => set({ files }, false, 'setFiles'),

      setIsSubmitting: (isSubmitting) =>
        set({ isSubmitting }, false, 'setIsSubmitting'),

      reset: () => set(initialState, false, 'reset'),
    }),
    {
      name: 'bug-form-store',
      enabled: import.meta.env.DEV,
    }
  )
);

// ✅ PHASE 5: Optimized selectors to prevent unnecessary re-renders
// Use these selectors in components that only need specific pieces of state

/**
 * Select only the current step number
 * Prevents re-renders when other state changes
 */
export const useCurrentStep = () =>
  useBugFormStore((state) => state.currentStep);

/**
 * Select only the files array
 */
export const useFiles = () => useBugFormStore((state) => state.files);

/**
 * Select only the isSubmitting flag
 */
export const useIsSubmitting = () =>
  useBugFormStore((state) => state.isSubmitting);

/**
 * Select only step-related actions
 * Use this to avoid subscribing to state changes
 */
export const useStepActions = () =>
  useBugFormStore((state) => ({
    setCurrentStep: state.setCurrentStep,
    markStepComplete: state.markStepComplete,
    markStepIncomplete: state.markStepIncomplete,
  }));

/**
 * Select only file-related actions
 */
export const useFileActions = () =>
  useBugFormStore((state) => ({
    addFile: state.addFile,
    removeFile: state.removeFile,
    setFiles: state.setFiles,
  }));

/**
 * Select validation state for a specific step
 * Memoized to prevent unnecessary re-renders
 */
export const useStepValidation = (stepIndex: number) =>
  useBugFormStore((state) => ({
    isComplete: state.completedSteps.has(stepIndex),
    errors: state.stepErrors.get(stepIndex) || [],
  }));
