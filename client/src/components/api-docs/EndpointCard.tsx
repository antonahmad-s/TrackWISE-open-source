import { memo } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Shield } from 'lucide-react';
import { CodeBlock } from '@/components/api-docs/CodeBlock';
import type { ApiEndpoint } from '@/types/api-docs';

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-blue-500',
  POST: 'bg-green-500',
  PUT: 'bg-yellow-500',
  PATCH: 'bg-orange-500',
  DELETE: 'bg-red-500',
};

interface EndpointCardProps {
  endpoint: ApiEndpoint;
}

/**
 * Individual API endpoint card component
 * Displays endpoint method, path, description, and request/response details
 * Memoized to prevent unnecessary re-renders
 */
export const EndpointCard = memo<EndpointCardProps>(
  ({ endpoint }) => {
    return (
      <Card className="border-2">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex-1 min-w-0">
              {/* Method badge and path */}
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <Badge className={METHOD_COLORS[endpoint.method]}>
                  {endpoint.method}
                </Badge>
                <code className="text-sm font-mono bg-muted px-2 py-1 rounded break-all">
                  {endpoint.path}
                </code>
              </div>

              {/* Description */}
              <p className="text-sm text-muted-foreground">
                {endpoint.description}
              </p>
            </div>

            {/* Auth and permission badges */}
            <div className="flex gap-2 flex-wrap">
              {endpoint.auth && (
                <Badge variant="outline" className="whitespace-nowrap">
                  <Shield className="h-3 w-3 mr-1" aria-hidden="true" />
                  Auth Required
                </Badge>
              )}
              {endpoint.permission && (
                <Badge variant="secondary" className="whitespace-nowrap">
                  {endpoint.permission}
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {/* Query Parameters */}
          {endpoint.queryParams && (
            <div>
              <h4 className="font-semibold text-sm mb-2">Query Parameters</h4>
              <CodeBlock code={endpoint.queryParams} language="json" />
            </div>
          )}

          {/* Request Body */}
          {endpoint.request && (
            <div>
              <h4 className="font-semibold text-sm mb-2">Request Body</h4>
              <CodeBlock
                code={endpoint.request}
                language={
                  typeof endpoint.request === 'string' ? 'text' : 'json'
                }
              />
            </div>
          )}

          {/* Response */}
          {endpoint.response && (
            <div>
              <h4 className="font-semibold text-sm mb-2">Response</h4>
              <CodeBlock
                code={endpoint.response}
                language={
                  typeof endpoint.response === 'string' ? 'text' : 'json'
                }
              />
            </div>
          )}
        </CardContent>
      </Card>
    );
  },
  (prevProps, nextProps) => {
    // Only re-render if endpoint path changes (endpoints are immutable)
    return prevProps.endpoint.path === nextProps.endpoint.path;
  }
);

EndpointCard.displayName = 'EndpointCard';
