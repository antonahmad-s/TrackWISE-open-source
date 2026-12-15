import * as React from 'react';
import { Check, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Step {
  id: string;
  title: string;
  description?: string;
}

interface StepperContextValue {
  steps: Step[];
  currentStep: number;
  setCurrentStep: (step: number) => void;
  isStepComplete: (stepIndex: number) => boolean;
  hasStepError: (stepIndex: number) => boolean;
  canGoToStep: (stepIndex: number) => boolean;
}

const StepperContext = React.createContext<StepperContextValue | undefined>(
  undefined
);

function useStepper() {
  const context = React.useContext(StepperContext);
  if (!context) {
    throw new Error('useStepper must be used within a Stepper');
  }
  return context;
}

interface StepperProps {
  steps: Step[];
  currentStep: number;
  onStepChange?: (step: number) => void;
  children: React.ReactNode;
  className?: string;
  completedSteps?: Set<number>;
  stepErrors?: Map<number, string[]>;
}

function Stepper({
  steps,
  currentStep,
  onStepChange,
  children,
  className,
  completedSteps = new Set(),
  stepErrors = new Map(),
}: StepperProps) {
  const setCurrentStep = React.useCallback(
    (step: number) => {
      if (step >= 0 && step < steps.length) {
        onStepChange?.(step);
      }
    },
    [steps.length, onStepChange]
  );

  const isStepComplete = React.useCallback(
    (stepIndex: number) => completedSteps.has(stepIndex),
    [completedSteps]
  );

  const hasStepError = React.useCallback(
    (stepIndex: number) => {
      const errors = stepErrors.get(stepIndex);
      return !!errors && errors.length > 0;
    },
    [stepErrors]
  );

  const canGoToStep = React.useCallback(
    (stepIndex: number) => stepIndex <= currentStep,
    [currentStep]
  );

  const value = React.useMemo(
    () => ({
      steps,
      currentStep,
      setCurrentStep,
      isStepComplete,
      hasStepError,
      canGoToStep,
    }),
    [
      steps,
      currentStep,
      setCurrentStep,
      isStepComplete,
      hasStepError,
      canGoToStep,
    ]
  );

  return (
    <StepperContext.Provider value={value}>
      <div className={cn('w-full', className)}>{children}</div>
    </StepperContext.Provider>
  );
}

interface StepperHeaderProps {
  className?: string;
}

function StepperHeader({ className }: StepperHeaderProps) {
  const {
    steps,
    currentStep,
    setCurrentStep,
    isStepComplete,
    hasStepError,
    canGoToStep,
  } = useStepper();

  return (
    <div
      className={cn('relative', className)}
      aria-label="Progress"
      role="navigation"
    >
      {/* Desktop horizontal stepper */}
      <div className="hidden sm:block">
        <ol className="flex items-center justify-between">
          {steps.map((step, index) => {
            const isComplete = isStepComplete(index);
            const isCurrent = index === currentStep;
            const hasError = hasStepError(index);
            const isClickable = canGoToStep(index);

            return (
              <li
                key={step.id}
                className={cn(
                  'relative flex-1',
                  index !== steps.length - 1 && 'pr-8'
                )}
              >
                {/* Connecting line */}
                {index !== steps.length - 1 && (
                  <div
                    className={cn(
                      'absolute top-5 left-[calc(50%+16px)] right-[-16px] h-0.5',
                      'transition-colors duration-300',
                      isComplete
                        ? 'bg-primary'
                        : hasError
                        ? 'bg-destructive/30'
                        : 'bg-muted'
                    )}
                    aria-hidden="true"
                  />
                )}

                {/* Step indicator */}
                <button
                  type="button"
                  onClick={() => isClickable && setCurrentStep(index)}
                  disabled={!isClickable}
                  className={cn(
                    'group relative flex flex-col items-center',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-lg p-2',
                    'transition-all duration-200',
                    !isClickable && 'cursor-not-allowed opacity-50'
                  )}
                  aria-current={isCurrent ? 'step' : undefined}
                  aria-label={`${step.title}${
                    isComplete
                      ? ' (completed)'
                      : hasError
                      ? ' (has errors)'
                      : isCurrent
                      ? ' (current)'
                      : ''
                  }`}
                >
                  <div
                    className={cn(
                      'flex h-10 w-10 items-center justify-center rounded-full border-2',
                      'transition-all duration-300 mb-2',
                      isComplete &&
                        !hasError &&
                        'border-primary bg-primary text-primary-foreground',
                      hasError &&
                        'border-destructive bg-destructive/10 text-destructive',
                      isCurrent &&
                        !isComplete &&
                        !hasError &&
                        'border-primary bg-background',
                      !isCurrent &&
                        !isComplete &&
                        !hasError &&
                        'border-muted bg-background text-muted-foreground',
                      isClickable &&
                        'group-hover:border-primary/80 group-hover:scale-105'
                    )}
                  >
                    {isComplete && !hasError ? (
                      <Check className="h-5 w-5" aria-hidden="true" />
                    ) : hasError ? (
                      <AlertCircle className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <span className="text-sm font-semibold">{index + 1}</span>
                    )}
                  </div>

                  <div className="text-center">
                    <div
                      className={cn(
                        'text-sm font-medium transition-colors',
                        isCurrent && 'text-foreground',
                        hasError && 'text-destructive',
                        !isCurrent && !hasError && 'text-muted-foreground'
                      )}
                    >
                      {step.title}
                    </div>
                    {step.description && (
                      <div className="text-xs text-muted-foreground mt-1 max-w-[120px]">
                        {step.description}
                      </div>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Mobile vertical stepper - compact */}
      <div className="sm:hidden">
        <div className="flex items-center justify-between px-4 py-2 border rounded-lg bg-card">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full border-2',
                'border-primary bg-primary text-primary-foreground text-sm font-semibold'
              )}
            >
              {currentStep + 1}
            </div>
            <div>
              <div className="text-sm font-medium">
                {steps[currentStep].title}
              </div>
              <div className="text-xs text-muted-foreground">
                Step {currentStep + 1} of {steps.length}
              </div>
            </div>
          </div>
          <div className="text-xs text-muted-foreground">
            {Math.round(((currentStep + 1) / steps.length) * 100)}%
          </div>
        </div>
      </div>
    </div>
  );
}

interface StepperContentProps {
  children: React.ReactNode;
  className?: string;
}

function StepperContent({ children, className }: StepperContentProps) {
  return (
    <div className={cn('mt-8', className)} role="region" aria-live="polite">
      {children}
    </div>
  );
}

interface StepperActionsProps {
  children: React.ReactNode;
  className?: string;
}

function StepperActions({ children, className }: StepperActionsProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 pt-6 border-t',
        className
      )}
    >
      {children}
    </div>
  );
}

export { Stepper, StepperHeader, StepperContent, StepperActions, useStepper };
export type { Step };
