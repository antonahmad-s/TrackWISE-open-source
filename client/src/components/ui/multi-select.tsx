import { useState, useEffect } from 'react';
import { Badge } from '@/components/ui/badge';
import { X } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface MultiSelectProps {
  options: string[];
  value?: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function MultiSelect({
  options,
  value = [],
  onChange,
  placeholder = 'Select items',
  disabled = false,
}: MultiSelectProps) {
  const [selectedValues, setSelectedValues] = useState<string[]>(value || []);

  // Sync with external value changes
  useEffect(() => {
    setSelectedValues(value || []);
  }, [value]);

  const handleSelect = (option: string) => {
    if (!selectedValues.includes(option)) {
      const newValues = [...selectedValues, option];
      setSelectedValues(newValues);
      onChange(newValues);
    }
  };

  const handleRemove = (option: string) => {
    const newValues = selectedValues.filter((v) => v !== option);
    setSelectedValues(newValues);
    onChange(newValues);
  };

  const availableOptions = options.filter(
    (opt) => !selectedValues.includes(opt)
  );

  return (
    <div className="space-y-2">
      <Select
        onValueChange={handleSelect}
        disabled={disabled || availableOptions.length === 0}
      >
        <SelectTrigger>
          <SelectValue
            placeholder={
              availableOptions.length === 0
                ? 'All options selected'
                : placeholder
            }
          />
        </SelectTrigger>
        <SelectContent>
          {availableOptions.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {selectedValues.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedValues.map((val) => (
            <Badge key={val} variant="secondary" className="pr-1">
              {val}
              <button
                type="button"
                onClick={() => handleRemove(val)}
                disabled={disabled}
                className="ml-2 hover:text-destructive focus:outline-none disabled:opacity-50"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
