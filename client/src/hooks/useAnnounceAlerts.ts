import { useEffect, useRef } from 'react';

interface Alert {
  id: number;
  message?: string;
  severity?: string;
  acknowledged?: boolean;
  createdAt?: string;
}

/**
 * Announces new security alerts to screen readers
 * Implements WCAG 2.2 SC 4.1.3 (Status Messages)
 */
export function useAnnounceAlerts(alerts: Alert[]) {
  const previousCountRef = useRef(0);

  useEffect(() => {
    const unacknowledgedAlerts = alerts.filter((a) => !a.acknowledged);
    const newAlertCount = unacknowledgedAlerts.length;
    const previousCount = previousCountRef.current;

    if (newAlertCount > previousCount) {
      const newAlerts = newAlertCount - previousCount;
      // Check for critical alerts
      const hasCritical = unacknowledgedAlerts.some(
        (a) => a.severity === 'critical'
      );

      if (hasCritical) {
        announceToScreenReader(
          `Critical security alert: ${newAlerts} new alert${
            newAlerts > 1 ? 's' : ''
          } require immediate attention`,
          'assertive'
        );
      } else {
        announceToScreenReader(
          `${newAlerts} new security alert${newAlerts > 1 ? 's' : ''}`,
          'polite'
        );
      }
    }

    previousCountRef.current = newAlertCount;
  }, [alerts]);
}

/**
 * Creates a temporary ARIA live region to announce messages to screen readers
 */
function announceToScreenReader(
  message: string,
  priority: 'polite' | 'assertive' = 'polite'
) {
  // Check if we're in a browser environment
  if (typeof document === 'undefined') return;

  const announcement = document.createElement('div');
  announcement.setAttribute('role', 'status');
  announcement.setAttribute('aria-live', priority);
  announcement.setAttribute('aria-atomic', 'true');
  announcement.className = 'sr-only';
  announcement.style.cssText = `
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  `;
  announcement.textContent = message;

  document.body.appendChild(announcement);

  // Remove after announcement has been read
  setTimeout(() => {
    if (announcement.parentNode) {
      document.body.removeChild(announcement);
    }
  }, 1000);
}

export default useAnnounceAlerts;
