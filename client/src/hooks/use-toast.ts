import { toast as sonnerToast } from 'sonner';

type ToastVariant = 'default' | 'destructive';

interface ToastOptions {
  title?: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
}

function toast({
  title,
  description,
  variant = 'default',
  duration = 5000,
}: ToastOptions) {
  if (variant === 'destructive') {
    sonnerToast.error(title || 'Error', {
      description,
      duration,
    });
  } else {
    sonnerToast.success(title || 'Success', {
      description,
      duration,
    });
  }
}

export function useToast() {
  return {
    toast,
  };
}
