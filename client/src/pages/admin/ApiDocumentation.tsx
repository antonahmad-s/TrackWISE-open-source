import { useMemo } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Code, Search, Filter } from 'lucide-react';
import {
  API_SECTIONS,
  DATA_TYPES,
  ERROR_EXAMPLES,
} from '@/config/apiEndpoints';
import { useApiSearch } from '@/hooks/useApiSearch';
import { EndpointCard } from '@/components/api-docs/EndpointCard';
import { CodeBlock } from '@/components/api-docs/CodeBlock';
import type { ApiStats } from '@/types/api-docs';

function ErrorFallback({ error }: { error: Error }) {
  return (
    <Card className="border-red-500">
      <CardContent className="p-6">
        <p className="text-red-600">Error: {error.message}</p>
      </CardContent>
    </Card>
  );
}

export default function ApiDocumentation() {
  const {
    searchQuery,
    setSearchQuery,
    methodFilter,
    setMethodFilter,
    authFilter,
    setAuthFilter,
    filteredSections,
    totalResults,
  } = useApiSearch(API_SECTIONS);

  // Calculate stats (memoized)
  const stats: ApiStats = useMemo(() => {
    const totalEndpoints = API_SECTIONS.reduce(
      (sum, section) => sum + section.endpoints.length,
      0
    );

    return {
      totalEndpoints,
      totalSections: API_SECTIONS.length,
      authType: 'Session-based',
      baseUrl: window.location.host,
    };
  }, []);

  const isFiltered =
    searchQuery || methodFilter !== 'all' || authFilter !== 'all';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="p-2 bg-indigo-100 dark:bg-indigo-900/20 rounded-lg">
          <Code
            className="h-6 w-6 text-indigo-600 dark:text-indigo-400"
            aria-hidden="true"
          />
        </div>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            API Documentation
          </h1>
          <p className="text-muted-foreground">
            Complete reference for all TrackWISE API endpoints
          </p>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              Total Endpoints
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalEndpoints}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              API Categories
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalSections}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              Authentication
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.authType}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Base URL</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-sm font-mono">{stats.baseUrl}</div>
          </CardContent>
        </Card>
      </div>

      {/* Search & Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Filter className="h-5 w-5" aria-hidden="true" />
            Search & Filter
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            {/* Search Input */}
            <div className="space-y-2">
              <label htmlFor="search" className="text-sm font-medium">
                Search
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="search"
                  placeholder="Search endpoints..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                  maxLength={100}
                />
              </div>
            </div>

            {/* Method Filter */}
            <div className="space-y-2">
              <label htmlFor="method" className="text-sm font-medium">
                HTTP Method
              </label>
              <Select value={methodFilter} onValueChange={setMethodFilter}>
                <SelectTrigger id="method">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Methods</SelectItem>
                  <SelectItem value="GET">GET</SelectItem>
                  <SelectItem value="POST">POST</SelectItem>
                  <SelectItem value="PUT">PUT</SelectItem>
                  <SelectItem value="PATCH">PATCH</SelectItem>
                  <SelectItem value="DELETE">DELETE</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Auth Filter */}
            <div className="space-y-2">
              <label htmlFor="auth" className="text-sm font-medium">
                Authentication
              </label>
              <Select value={authFilter} onValueChange={setAuthFilter}>
                <SelectTrigger id="auth">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Endpoints</SelectItem>
                  <SelectItem value="auth">Authenticated Only</SelectItem>
                  <SelectItem value="public">Public Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Results count */}
          {isFiltered && (
            <div
              className="mt-3 text-sm text-muted-foreground"
              role="status"
              aria-live="polite"
            >
              Found {totalResults} endpoint{totalResults !== 1 ? 's' : ''}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabs for API Categories */}
      <Tabs
        defaultValue={
          (isFiltered ? filteredSections[0]?.id : API_SECTIONS[0]?.id) ||
          'authentication'
        }
        className="space-y-4"
      >
        <TabsList className="flex-wrap h-auto">
          {(isFiltered ? filteredSections : API_SECTIONS).map((section) => (
            <TabsTrigger key={section.id} value={section.id} className="gap-2">
              <section.icon className="h-4 w-4" aria-hidden="true" />
              {section.title}
              {isFiltered && (
                <span className="ml-1 text-xs opacity-60">
                  ({section.endpoints.length})
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>

        {(isFiltered ? filteredSections : API_SECTIONS).map((section) => (
          <TabsContent key={section.id} value={section.id}>
            <Card>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className={`p-2 ${section.bgColor} rounded-lg`}>
                    <section.icon
                      className={`h-5 w-5 ${section.color}`}
                      aria-hidden="true"
                    />
                  </div>
                  <div>
                    <CardTitle>{section.title}</CardTitle>
                    <CardDescription>
                      {section.endpoints.length} endpoint
                      {section.endpoints.length !== 1 ? 's' : ''} available
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[600px] pr-4">
                  <div className="space-y-4">
                    {section.endpoints.map((endpoint, idx) => (
                      <EndpointCard
                        key={`${endpoint.path}-${idx}`}
                        endpoint={endpoint}
                      />
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>

      {/* Common Data Types */}
      <Card>
        <CardHeader>
          <CardTitle>Common Data Types</CardTitle>
          <CardDescription>
            Standard data structures used across the API
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            {Object.entries(DATA_TYPES).map(([name, schema]) => (
              <div key={name}>
                <h4 className="font-semibold mb-2 capitalize">{name} Object</h4>
                <CodeBlock code={schema} language="json" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Error Responses */}
      <Card>
        <CardHeader>
          <CardTitle>Error Responses</CardTitle>
          <CardDescription>Standard error response format</CardDescription>
        </CardHeader>
        <CardContent>
          <CodeBlock
            code={Object.entries(ERROR_EXAMPLES)
              .map(
                ([code, example]) =>
                  `// HTTP ${code}\n${JSON.stringify(example, null, 2)}`
              )
              .join('\n\n')}
            language="json"
          />
        </CardContent>
      </Card>
    </div>
  );
}
