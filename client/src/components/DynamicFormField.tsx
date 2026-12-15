import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MultiSelect } from '@/components/ui/multi-select';

interface DynamicFormFieldProps {
  parameter: any;
  control: any;
}

export function DynamicFormField({
  parameter,
  control,
}: DynamicFormFieldProps) {
  return (
    <FormField
      control={control}
      name={parameter.field}
      render={({ field }) => (
        <FormItem>
          <FormLabel>
            {parameter.fieldLabel}
            {parameter.required === 1 && (
              <span className="text-red-500 ml-1">*</span>
            )}
          </FormLabel>
          <FormControl>
            {parameter.type === 'select' ? (
              <Select onValueChange={field.onChange} value={field.value || ''}>
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      parameter.placeholder || `Select ${parameter.fieldLabel}`
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {parameter.options?.map((option: string) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : parameter.type === 'textarea' ? (
              <Textarea
                placeholder={parameter.placeholder}
                rows={3}
                {...field}
              />
            ) : parameter.type === 'multiselect' ? (
              <MultiSelect
                options={parameter.options || []}
                value={field.value || []}
                onChange={field.onChange}
                placeholder={
                  parameter.placeholder || `Select ${parameter.fieldLabel}`
                }
              />
            ) : parameter.type === 'number' ? (
              <Input
                type="number"
                placeholder={parameter.placeholder}
                min={parameter.minValue ?? undefined}
                max={parameter.maxValue ?? undefined}
                {...field}
                onChange={(e) => {
                  const value = e.target.value;
                  field.onChange(value === '' ? '' : Number(value));
                }}
              />
            ) : parameter.type === 'date' ? (
              <Input
                type="date"
                placeholder={parameter.placeholder}
                min={
                  parameter.minValue
                    ? new Date(parameter.minValue * 1000)
                        .toISOString()
                        .split('T')[0]
                    : undefined
                }
                max={
                  parameter.maxValue
                    ? new Date(parameter.maxValue * 1000)
                        .toISOString()
                        .split('T')[0]
                    : undefined
                }
                {...field}
                value={field.value || ''}
              />
            ) : parameter.type === 'datetime' ? (
              <Input
                type="datetime-local"
                placeholder={parameter.placeholder}
                min={
                  parameter.minValue
                    ? new Date(parameter.minValue * 1000)
                        .toISOString()
                        .slice(0, 16)
                    : undefined
                }
                max={
                  parameter.maxValue
                    ? new Date(parameter.maxValue * 1000)
                        .toISOString()
                        .slice(0, 16)
                    : undefined
                }
                {...field}
                value={field.value || ''}
              />
            ) : (
              <Input placeholder={parameter.placeholder} {...field} />
            )}
          </FormControl>
          {parameter.helpText && (
            <FormDescription>{parameter.helpText}</FormDescription>
          )}
          {parameter.type === 'number' &&
            (parameter.minValue !== null || parameter.maxValue !== null) && (
              <FormDescription className="text-xs text-muted-foreground">
                {parameter.minValue !== null && parameter.maxValue !== null
                  ? `Range: ${parameter.minValue} - ${parameter.maxValue}`
                  : parameter.minValue !== null
                    ? `Minimum: ${parameter.minValue}`
                    : `Maximum: ${parameter.maxValue}`}
              </FormDescription>
            )}
          {(parameter.type === 'date' || parameter.type === 'datetime') &&
            (parameter.minValue !== null || parameter.maxValue !== null) && (
              <FormDescription className="text-xs text-muted-foreground">
                {parameter.minValue !== null && parameter.maxValue !== null
                  ? `Valid range: ${new Date(
                      parameter.minValue * 1000
                    ).toLocaleDateString()} - ${new Date(
                      parameter.maxValue * 1000
                    ).toLocaleDateString()}`
                  : parameter.minValue !== null
                    ? `Earliest: ${new Date(
                        parameter.minValue * 1000
                      ).toLocaleDateString()}`
                    : `Latest: ${new Date(
                        parameter.maxValue * 1000
                      ).toLocaleDateString()}`}
              </FormDescription>
            )}
          <FormMessage className="text-xs" />
        </FormItem>
      )}
    />
  );
}
