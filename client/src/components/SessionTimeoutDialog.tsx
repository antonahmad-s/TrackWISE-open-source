import React, { useRef } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

interface SessionTimeoutDialogProps {
  open: boolean;
  countdown: number;
  onStay: () => void;
  onLogout: () => void;
  fullName?: string | null;
  username?: string;
}

export function SessionTimeoutDialog({
  open,
  countdown,
  onStay,
  onLogout,
  fullName,
  username,
}: SessionTimeoutDialogProps) {
  const displayName = (fullName && fullName.trim()) || username || 'there';

  const ignoreNextCloseRef = useRef(false);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && open) {
          if (ignoreNextCloseRef.current) {
            ignoreNextCloseRef.current = false;
            return;
          }
          onStay();
        }
      }}
    >
      <AlertDialogContent
        className="max-w-md"
        data-testid="dialog-session-timeout"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Are you still there?</AlertDialogTitle>
          <AlertDialogDescription>
            {`Hi ${displayName}, you've been inactive for a while. For security, you'll be logged out in ${countdown} second${
              countdown === 1 ? '' : 's'
            } unless you stay signed in.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              ignoreNextCloseRef.current = true;
              onStay();
            }}
            data-testid="button-session-continue"
            autoFocus
          >
            Stay Logged In
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              ignoreNextCloseRef.current = true;
              onLogout();
            }}
            data-testid="button-session-logout"
          >
            Log Out Now
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
