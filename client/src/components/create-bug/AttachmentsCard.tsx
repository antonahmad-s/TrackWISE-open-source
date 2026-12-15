import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Upload, X } from 'lucide-react';

interface AttachmentsCardProps {
  files: File[];
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveFile: (index: number) => void;
}

export function AttachmentsCard({
  files,
  onFileChange,
  onRemoveFile,
}: AttachmentsCardProps) {
  return (
    <Card className="relative">
      <CardHeader>
        <CardTitle>Attachments (Optional)</CardTitle>
        <CardDescription>
          Upload screenshots, logs, or related files (max 10MB each). You can
          skip this step and submit the bug report directly.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-4">
          <Input
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.pdf,.txt,.log,.csv,.xlsx,.xls,.doc,.docx,.mp4,.mov,.avi,.webm"
            onChange={(e) => {
              // Prevent form submission when file is selected
              e.stopPropagation();
              onFileChange(e);
            }}
            onKeyDown={(e) => {
              // Prevent Enter key from submitting form
              if (e.key === 'Enter') {
                e.preventDefault();
              }
            }}
            className="flex-1"
          />
        </div>

        {files.length > 0 && (
          <div className="space-y-2">
            {files.map((file, index) => (
              <div
                key={index}
                className="flex items-center justify-between p-3 bg-muted rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <Upload className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">{file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {(file.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onRemoveFile(index)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
