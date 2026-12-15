import { memo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, CheckCircle, Activity } from 'lucide-react';
import { getSeverityBadge } from '@/types/security';
import type { Incident, ValidIncident } from '@/types/security';

interface RecentIncidentsListProps {
  incidents: Incident[];
  onViewAll: () => void;
  onIncidentClick: (id: number) => void;
}

const IncidentCard = memo<{
  incident: ValidIncident;
  onClick: () => void;
}>(
  ({ incident, onClick }) => {
    return (
      <div
        className="flex items-start gap-3 p-3 rounded-lg border cursor-pointer hover:bg-accent focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label={`View incident: ${incident.type}, severity ${incident.severity}`}
      >
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <Badge variant={getSeverityBadge(incident.severity)}>
              {incident.severity}
            </Badge>
            <span className="text-sm font-medium">{incident.type}</span>
            {incident.status === 'resolved' && (
              <CheckCircle
                className="h-4 w-4 text-green-500"
                aria-label="Resolved"
              />
            )}
            {incident.status === 'active' && (
              <Activity
                className="h-4 w-4 text-orange-500"
                aria-label="Active"
              />
            )}
          </div>
          <p className="text-sm text-muted-foreground line-clamp-2">
            {incident.description}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            <time dateTime={incident.createdAt}>
              {new Date(incident.createdAt).toLocaleString()}
            </time>
          </p>
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.incident.id === next.incident.id &&
    prev.incident.status === next.incident.status
);

IncidentCard.displayName = 'IncidentCard';

export const RecentIncidentsList = memo<RecentIncidentsListProps>(
  ({ incidents, onViewAll, onIncidentClick }) => {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            Recent Security Incidents
          </CardTitle>
          <Button variant="outline" size="sm" onClick={onViewAll}>
            View All
          </Button>
        </CardHeader>
        <CardContent>
          {incidents.length === 0 ? (
            <p className="text-sm text-muted-foreground">No recent incidents</p>
          ) : (
            <div className="space-y-3" role="list">
              {incidents.map((incident) => {
                if (incident._tag === 'invalid') {
                  return (
                    <div
                      key={incident.id}
                      className="p-3 border border-red-500 rounded-lg"
                      role="listitem"
                    >
                      <p className="text-sm text-red-600">
                        Invalid incident data: {incident.errors.join(', ')}
                      </p>
                    </div>
                  );
                }

                return (
                  <IncidentCard
                    key={incident.id}
                    incident={incident}
                    onClick={() => onIncidentClick(incident.id)}
                  />
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }
);

RecentIncidentsList.displayName = 'RecentIncidentsList';
