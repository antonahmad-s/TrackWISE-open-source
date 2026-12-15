import { useFormContext } from 'react-hook-form';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';

export function BasicInformationCard() {
  const { control } = useFormContext();

  return (
    <Card className="relative">
      <CardHeader>
        <CardTitle>Basic Information</CardTitle>
        <CardDescription>
          Provide a clear title and description of the bug
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <FormField
          control={control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-sm font-medium">
                Title <span className="text-destructive">*</span>
              </FormLabel>
              <FormControl>
                <Input placeholder="Brief description of the bug" {...field} />
              </FormControl>
              <FormMessage className="text-xs" />
            </FormItem>
          )}
        />

        <FormField
          control={control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-sm font-medium">
                Description <span className="text-destructive">*</span>
              </FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Detailed description of the issue..."
                  rows={4}
                  {...field}
                />
              </FormControl>
              <FormDescription className="text-xs">
                Explain what happened and what you expected to happen
              </FormDescription>
              <FormMessage className="text-xs" />
            </FormItem>
          )}
        />

        <FormField
          control={control}
          name="stepsToReproduce"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-sm font-medium">
                Steps to Reproduce
              </FormLabel>
              <FormControl>
                <Textarea
                  placeholder="1. Go to...&#10;2. Click on...&#10;3. See error"
                  rows={4}
                  {...field}
                />
              </FormControl>
              <FormDescription className="text-xs">
                List the steps to reproduce this bug
              </FormDescription>
              <FormMessage className="text-xs" />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={control}
            name="expectedBehavior"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  Expected Behavior
                </FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="What should happen..."
                    rows={3}
                    {...field}
                  />
                </FormControl>
                <FormMessage className="text-xs" />
              </FormItem>
            )}
          />

          <FormField
            control={control}
            name="actualBehavior"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  Actual Behavior
                </FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="What actually happens..."
                    rows={3}
                    {...field}
                  />
                </FormControl>
                <FormMessage className="text-xs" />
              </FormItem>
            )}
          />
        </div>
      </CardContent>
    </Card>
  );
}
