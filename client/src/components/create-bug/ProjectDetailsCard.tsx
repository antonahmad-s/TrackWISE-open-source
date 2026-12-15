import { useFormContext } from 'react-hook-form';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { DynamicFormField } from '@/components/DynamicFormField';
import type { User, CustomParameter } from '@/types';

interface ProjectDetailsCardProps {
  projectNameOptions: string[];
  serviceOptions: string[];
  users: User[];
  customParameters: CustomParameter[];
}

const formatLabel = (value: string) =>
  value
    .split(/[_\s]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

export function ProjectDetailsCard({
  projectNameOptions,
  serviceOptions,
  users,
  customParameters,
}: ProjectDetailsCardProps) {
  const { control } = useFormContext();

  return (
    <Card className="relative">
      <CardHeader>
        <CardTitle>Project Details & Additional Information</CardTitle>
        <CardDescription>
          Specify project information, service, and additional details
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          {/* Project Name (Required) */}
          <FormField
            control={control}
            name="projectName"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  Project Name <span className="text-destructive">*</span>
                </FormLabel>
                <Select
                  disabled={projectNameOptions.length === 0}
                  onValueChange={(value) => field.onChange(value.trim())}
                  value={field.value ?? ''}
                  required
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select project" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {projectNameOptions.length === 0 ? (
                      <SelectItem value="__no-project" disabled>
                        No projects available
                      </SelectItem>
                    ) : (
                      projectNameOptions.map((option) => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <FormMessage className="text-xs" />
              </FormItem>
            )}
          />

          {/* Service (Required) */}
          <FormField
            control={control}
            name="service"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  Service <span className="text-destructive">*</span>
                </FormLabel>
                <Select
                  disabled={serviceOptions.length === 0}
                  onValueChange={(value) => field.onChange(value.trim())}
                  value={field.value ?? ''}
                  required
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select service" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {serviceOptions.length === 0 ? (
                      <SelectItem value="__no-service" disabled>
                        No services available
                      </SelectItem>
                    ) : (
                      serviceOptions.map((option) => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <FormMessage className="text-xs" />
              </FormItem>
            )}
          />

          {/* Assignee */}
          <FormField
            control={control}
            name="assigneeId"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">Assign To</FormLabel>
                <Select
                  onValueChange={(value) =>
                    field.onChange(value === 'unassigned' ? null : value)
                  }
                  value={
                    field.value === null || field.value === ''
                      ? 'unassigned'
                      : field.value
                  }
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select assignee" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                    {users.map((user) => (
                      <SelectItem key={user.id} value={user.id}>
                        {(user.fullName || user.username) +
                          ' - ' +
                          (user.role ? user.role.toUpperCase() : 'UNKNOWN')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage className="text-xs" />
              </FormItem>
            )}
          />

          {/* Custom Parameters */}
          {customParameters.map((param) => (
            <DynamicFormField
              key={param.field}
              parameter={param}
              control={control}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
