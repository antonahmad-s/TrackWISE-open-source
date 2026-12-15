// components/create-bug/BugFormContent.tsx
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Stepper,
  StepperHeader,
  StepperContent,
  StepperActions,
} from '@/components/ui/stepper';
import {
  BugFormHeader,
  BasicInformationCard,
  ClassificationCard,
  ProjectDetailsCard,
  AttachmentsCard,
} from '@/components/create-bug';
import { KeyboardShortcutsHelp } from '@/components/create-bug/FormAccessibility';
import { useBugFormStore } from '@/stores/useBugFormStore';
import type { StepConfig } from '@/config/bugFormSteps';
import type { User, CustomParameter } from '@/types';

interface BugFormContentProps {
  steps: StepConfig[];
  currentStep: number;
  options: {
    priority: string[];
    severity: string[];
    environment: string[];
    projectName: string[];
    service: string[];
  };
  users: User[];
  customParameters: CustomParameter[];
  files: File[];
  isSubmitting: boolean;
  onStepChange: (step: number) => void;
  onNext: () => void;
  onPrevious: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onFileChange: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
  onBack: () => void;
}

export function BugFormContent({
  steps,
  currentStep,
  options,
  users,
  customParameters,
  files,
  isSubmitting,
  onStepChange,
  onNext,
  onPrevious,
  onSubmit,
  onFileChange,
  onRemoveFile,
  onBack,
}: BugFormContentProps) {
  // Get validation state from Zustand store
  const { completedSteps, stepErrors } = useBugFormStore();

  return (
    <>
      <BugFormHeader onBack={onBack} />

      <form
        onSubmit={(e) => {
          // CRITICAL: Block ALL automatic form submissions
          // Form should ONLY submit via explicit button click
          e.preventDefault();
          e.stopPropagation();
        }}
        className="mt-8"
        encType="multipart/form-data"
      >
        <Stepper
          steps={steps}
          currentStep={currentStep}
          onStepChange={onStepChange}
          completedSteps={completedSteps}
          stepErrors={stepErrors}
        >
          <StepperHeader className="mb-8" />

          <StepperContent>
            {currentStep === 0 && <BasicInformationCard />}

            {currentStep === 1 && (
              <ClassificationCard
                priorityOptions={options.priority}
                severityOptions={options.severity}
                environmentOptions={options.environment}
              />
            )}

            {currentStep === 2 && (
              <ProjectDetailsCard
                projectNameOptions={options.projectName}
                serviceOptions={options.service}
                users={users}
                customParameters={customParameters}
              />
            )}

            {currentStep === 3 && (
              <AttachmentsCard
                files={files}
                onFileChange={(e) => {
                  if (e.target.files) {
                    onFileChange(Array.from(e.target.files));
                  }
                }}
                onRemoveFile={onRemoveFile}
              />
            )}
          </StepperContent>

          <StepperActions>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={onPrevious}
                disabled={currentStep === 0}
                aria-label="Go to previous step"
                aria-disabled={currentStep === 0}
              >
                <ChevronLeft className="h-4 w-4 mr-2" aria-hidden="true" />
                Previous
              </Button>
              <KeyboardShortcutsHelp />
            </div>

            <div className="flex gap-2">
              {currentStep < steps.length - 1 ? (
                <Button
                  type="button"
                  onClick={onNext}
                  aria-label={`Go to next step: ${
                    steps[currentStep + 1]?.title
                  }`}
                >
                  Next
                  <ChevronRight className="h-4 w-4 ml-2" aria-hidden="true" />
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    disabled={isSubmitting}
                    aria-label="Create bug report"
                    aria-busy={isSubmitting}
                    onClick={(e) => {
                      e.preventDefault();
                      onSubmit(e);
                    }}
                  >
                    {isSubmitting ? 'Creating...' : 'Create Bug Report'}
                  </Button>
                </>
              )}
            </div>
          </StepperActions>
        </Stepper>
      </form>
    </>
  );
}
