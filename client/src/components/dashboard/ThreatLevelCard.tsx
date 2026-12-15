import { memo, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { getSeverityBadge } from '@/types/security';
import type { IncidentSeverity } from '@/types/security';

interface ThreatLevelCardProps {
  threatLevel: {
    level: IncidentSeverity;
    score: number;
    description: string;
  };
}

const ThreatLevelCircle = memo<{ score: number; level: string }>(
  ({ score, level }) => {
    const radius = 40;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference * (1 - score / 100);

    const colorMap = {
      critical: 'text-red-500',
      high: 'text-orange-500',
      medium: 'text-yellow-500',
      low: 'text-green-500',
    };

    return (
      <div
        className="relative w-24 h-24"
        role="img"
        aria-label={`Threat level ${level}, score ${score} out of 100`}
      >
        <svg className="transform -rotate-90 w-24 h-24">
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke="currentColor"
            strokeWidth="8"
            fill="transparent"
            className="text-gray-200"
          />
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke="currentColor"
            strokeWidth="8"
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={
              colorMap[level as keyof typeof colorMap] || 'text-gray-500'
            }
          />
        </svg>
      </div>
    );
  }
);

ThreatLevelCircle.displayName = 'ThreatLevelCircle';

export const ThreatLevelCard = memo<ThreatLevelCardProps>(({ threatLevel }) => {
  return (
    <Card className="border-2">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Current Threat Level</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <Badge
                variant={getSeverityBadge(threatLevel.level)}
                className="text-lg px-4 py-1"
              >
                {threatLevel.level.toUpperCase()}
              </Badge>
              <span
                className="text-2xl font-bold"
                aria-label={`Threat score ${threatLevel.score} out of 100`}
              >
                {threatLevel.score}/100
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {threatLevel.description}
            </p>
          </div>
          <ThreatLevelCircle
            score={threatLevel.score}
            level={threatLevel.level}
          />
        </div>
      </CardContent>
    </Card>
  );
});

ThreatLevelCard.displayName = 'ThreatLevelCard';
