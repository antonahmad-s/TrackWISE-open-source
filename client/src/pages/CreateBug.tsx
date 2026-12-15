import { useEffect, useMemo, Suspense, lazy } from 'react';
import { useLocation } from 'wouter';
import { useForm, FormProvider } from 'react-hook-form';
import type { FieldErrors, Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/lib/permissions';
import { useCustomParameters } from '@/hooks/useCustomParameters';
import { useToast } from '@/hooks/use-toast';
import { useBugFormData } from '@/hooks/useBugFormData';
import { useBugFormSubmission } from '@/hooks/useBugFormSubmission';
import { useBugFormStore } from '@/stores/useBugFormStore';
import { useBugFormValidation } from '@/hooks/useBugFormValidation';
import { useFormShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useScreenReaderAnnouncement } from '@/components/create-bug/FormAccessibility';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { BUG_FORM_STEPS } from '@/config/bugFormSteps';
import { createBugSchema } from '@/schemas/bugSchema';
import type { CreateBugFormData, CustomParameter } from '@/types/bug';
import {
  UnauthorizedView,
  LoadingView,
  ErrorView,
} from '@/components/create-bug/FormStates';
import { BugFormContent } from '@/components/create-bug/BugFormContent';

// ✅ PHASE 5: Lazy load BugFormContent for better performance
// const BugFormContent = lazy(() =>
//   import('@/components/create-bug/BugFormContent').then((module) => ({
//     default: module.BugFormContent,
//   }))
// );

export default function CreateBug() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  // ✅ Zustand store for form state
  const {
    currentStep,
    files,
    isSubmitting,
    setCurrentStep,
    setFiles,
    addFile,
    removeFile,
    setIsSubmitting,
    reset,
  } = useBugFormStore();

  // ✅ Permission check
  const canCreate = hasPermission(user, 'create');

  // ✅ Consolidated data fetching
  const { options, users, isLoading, error } = useBugFormData();

  // ✅ Dynamic schema with custom parameters
  const {
    dynamicSchema,
    isLoading: isLoadingParameters,
    customParameters,
  } = useCustomParameters(createBugSchema);

  // ✅ Dynamic default values including custom fields
  const defaultValues = useMemo(() => {
    const baseDefaults = {
      title: '',
      description: '',
      stepsToReproduce: '',
      expectedBehavior: '',
      actualBehavior: '',
      priority: '',
      severity: '',
      environment: '',
      projectName: '',
      service: '',
      assigneeId: '',
      tags: [],
      status: 'Open',
    };

    // Add defaults for custom parameters
    const customDefaults: Record<string, unknown> = {};
    customParameters.forEach((param: CustomParameter) => {
      if (param.type === 'multiselect') {
        customDefaults[param.field] = [];
      } else if (param.type === 'number') {
        customDefaults[param.field] = '';
      } else {
        customDefaults[param.field] = '';
      }
    });

    return { ...baseDefaults, ...customDefaults };
  }, [customParameters]);

  // ✅ Form initialization with memoized schema
  const resolver = useMemo(
    () => zodResolver(dynamicSchema) as unknown as Resolver<CreateBugFormData>,
    [dynamicSchema]
  );

  const form = useForm<CreateBugFormData>({
    resolver,
    mode: 'onChange', // ✅ PHASE 1: Real-time validation
    defaultValues,
  });

  // ✅ Step-by-step validation hook
  const { validateStep, processFormErrors } = useBugFormValidation(form);

  // ✅ PHASE 4: Accessibility - Screen reader announcements
  const currentStepTitle = BUG_FORM_STEPS[currentStep]?.title || '';
  useScreenReaderAnnouncement(
    `Step ${currentStep + 1} of ${BUG_FORM_STEPS.length}: ${currentStepTitle}`,
    true
  );

  // ✅ Reset form when defaultValues change
  useEffect(() => {
    form.reset(defaultValues);
  }, [defaultValues, form]);

  // ✅ Cleanup on unmount
  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset]);

  // ✅ Form submission handler
  const createBugMutation = useBugFormSubmission({
    files,
    onSuccess: (bugId) => {
      reset();
      setLocation(`/bugs/${bugId}`);
    },
  });

  const onSubmit = async (formData: CreateBugFormData) => {
    setIsSubmitting(true);
    createBugMutation.mutate(
      { formData, options },
      {
        onSettled: () => setIsSubmitting(false),
      }
    );
  };

  // ✅ Enhanced error handler with step mapping
  const onInvalid = (errors: FieldErrors<CreateBugFormData>) => {
    console.log('🔴 Validation Errors:', errors);
    console.log('📝 Form Values:', form.getValues());

    // Process errors and map to steps
    processFormErrors(errors);

    const firstField = Object.keys(errors)[0] as
      keyof CreateBugFormData | undefined;
    const firstErrorMessage = firstField
      ? errors[firstField]?.message || 'The form is incomplete'
      : 'The form is incomplete';

    toast({
      title: 'Validation Error',
      description: firstErrorMessage,
      variant: 'destructive',
    });

    // Navigate to the first error step
    if (firstField) {
      const errorStep = BUG_FORM_STEPS.findIndex((step) =>
        step.fields.includes(firstField)
      );
      if (errorStep !== -1) {
        setCurrentStep(errorStep);
        // Focus after navigation
        setTimeout(() => form.setFocus(firstField), 100);
      }
    }
  };

  // ✅ Step navigation with validation
  const handleNext = async () => {
    const isStepValid = await validateStep(currentStep);

    if (!isStepValid) {
      toast({
        title: 'Please fix errors',
        description: 'Complete all required fields before continuing',
        variant: 'destructive',
      });
      return;
    }

    if (currentStep < BUG_FORM_STEPS.length - 1) {
      setCurrentStep(currentStep + 1);
    }
  };

  const handlePrevious = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  // ✅ PHASE 4: Keyboard shortcuts for navigation
  useFormShortcuts({
    onNext: handleNext,
    onPrevious: handlePrevious,
    onSubmit: () => form.handleSubmit(onSubmit, onInvalid)(),
    canGoNext: currentStep < BUG_FORM_STEPS.length - 1,
    canGoPrevious: currentStep > 0,
  });

  // ✅ Early returns for edge cases
  if (!canCreate) {
    return <UnauthorizedView onBack={() => setLocation('/bugs')} />;
  }

  if (isLoading || isLoadingParameters) {
    return <LoadingView />;
  }

  if (error) {
    return <ErrorView error={error} onRetry={() => {}} />;
  }

  // ✅ Main render with ErrorBoundary
  return (
    <ErrorBoundary onReset={reset}>
      <div className="max-w-4xl mx-auto py-10 px-4">
        <FormProvider {...form}>
          <BugFormContent
            steps={BUG_FORM_STEPS}
            currentStep={currentStep}
            options={options}
            users={users}
            customParameters={customParameters || []}
            files={files}
            isSubmitting={isSubmitting || createBugMutation.isPending}
            onStepChange={setCurrentStep}
            onNext={handleNext}
            onPrevious={handlePrevious}
            onSubmit={form.handleSubmit(onSubmit, onInvalid)}
            onFileChange={setFiles}
            onRemoveFile={removeFile}
            onBack={() => setLocation('/bugs')}
          />
        </FormProvider>
      </div>
    </ErrorBoundary>
  );
}
