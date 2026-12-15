// config/bugFormSteps.ts
import type { Step } from '@/components/ui/stepper';
import type { CreateBugFormData } from '@/types/bug';

export interface StepConfig extends Step {
  fields: (keyof CreateBugFormData)[];
  component: string; // Component identifier for rendering
}

export const BUG_FORM_STEPS: StepConfig[] = [
  {
    id: 'basic',
    title: 'Basic Info',
    description: 'Title and description',
    fields: ['title', 'description'],
    component: 'BasicInformationCard',
  },
  {
    id: 'classification',
    title: 'Classification',
    description: 'Priority and severity',
    fields: ['priority', 'severity', 'environment'],
    component: 'ClassificationCard',
  },
  {
    id: 'details',
    title: 'Details',
    description: 'Project and assignment',
    fields: ['projectName', 'service', 'serviceType'],
    component: 'ProjectDetailsCard',
  },
  {
    id: 'attachments',
    title: 'Attachments',
    description: 'Files and screenshots',
    fields: [],
    component: 'AttachmentsCard',
  },
];