import { useEffect, useMemo, useState } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ShieldCheck,
  Terminal,
  ListChecks,
  Paperclip,
  Plus,
  Trash2,
  Save,
  ShieldAlert,
  ArrowUp,
  ArrowDown,
  ChevronsUpDown,
} from 'lucide-react';
import { DataTablePagination } from '@/components/DataTablePagination';
import { cn } from '@/lib/utils';

interface TemplateVariable {
  key: string;
  sampleValue: string;
  required?: boolean;
}

interface NotificationSettingsState {
  integration: {
    sendingDomain: string;
    spfAligned: boolean;
    dkimAligned: boolean;
    dmarcPolicy: 'none' | 'quarantine' | 'reject';
    subjectTemplate: string;
  };
  template: {
    variables: TemplateVariable[];
    newVariableKey: string;
    newVariableSample: string;
  };
  content: {
    includeBugId: boolean;
    includeStatusChange: boolean;
    includeAssignee: boolean;
    includeReporter: boolean;
    includePriority: boolean;
    includeSeverity: boolean;
    ctaLabel: string;
    ctaUrlTemplate: string;
    emailBodyTemplate: string;
  };
  attachments: {
    enableAttachments: boolean;
    maxSizeMb: number;
  };
}

const defaultState: NotificationSettingsState = {
  integration: {
    sendingDomain: 'bugs.example.com',
    spfAligned: true,
    dkimAligned: true,
    dmarcPolicy: 'quarantine',
    subjectTemplate: 'Status {{change}} - {{priority}} - {{title}}',
  },
  template: {
    variables: [
      { key: 'bug_id', sampleValue: 'BUG-1042', required: true },
      {
        key: 'status_change',
        sampleValue: 'In Progress → Resolved',
        required: true,
      },
      { key: 'assignee_name', sampleValue: 'Jane Smith', required: true },
      { key: 'reporter_name', sampleValue: 'Anton Ahmad', required: true },
      { key: 'priority', sampleValue: 'Critical', required: true },
      { key: 'severity', sampleValue: 'High', required: true },
    ],
    newVariableKey: '',
    newVariableSample: '',
  },
  content: {
    includeBugId: true,
    includeStatusChange: true,
    includeAssignee: true,
    includeReporter: true,
    includePriority: true,
    includeSeverity: true,
    ctaLabel: 'Click Here to View Bug #{{bug_id}}',
    ctaUrlTemplate: '{{system_base_url}}/bug/{{bug_id}}',
    emailBodyTemplate:
      'Hello {{assignee_name}},\n\nThe status of ticket {{bug_id}} has changed to {{status_change}}.\nPriority: {{priority}}, severity: {{severity}}.\nReporter: {{reporter_name}}.\n\nPlease review the details here:\n{{cta_label}} ({{cta_url}})\n\nThank you,\nTrackWISE Notifications',
  },
  attachments: {
    enableAttachments: true,
    maxSizeMb: 15,
  },
};

type SortDirection = 'asc' | 'desc';
type VariableSortKey = 'key' | 'sampleValue' | 'required';

function isValidSnakeCase(value: string) {
  return /^[a-z][a-z0-9_]*$/.test(value);
}

export function NotificationSettings() {
  const { toast } = useToast();
  const [settings, setSettings] =
    useState<NotificationSettingsState>(defaultState);
  const [sortConfig, setSortConfig] = useState<{
    key: VariableSortKey;
    direction: SortDirection;
  }>({ key: 'key', direction: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const subjectPreview = useMemo(() => {
    return settings.integration.subjectTemplate
      .replace('{{change}}', 'Resolved')
      .replace('{{priority}}', 'High')
      .replace('{{title}}', 'API returns 500 on PUT /users');
  }, [settings.integration.subjectTemplate]);

  const ctaPreview = useMemo(
    () =>
      settings.content.ctaUrlTemplate.replace(
        '{{system_base_url}}/bug/{{bug_id}}',
        'https://bugs.example.com/bug/BUG-1042'
      ),
    [settings.content.ctaUrlTemplate]
  );

  const sortedVariables = useMemo(() => {
    const variables = [...settings.template.variables];
    const directionMultiplier = sortConfig.direction === 'asc' ? 1 : -1;

    const compareStrings = (a: string, b: string) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }) *
      directionMultiplier;

    const compareBooleans = (a: boolean, b: boolean) =>
      ((a ? 1 : 0) - (b ? 1 : 0)) * directionMultiplier;

    variables.sort((a, b) => {
      switch (sortConfig.key) {
        case 'sampleValue':
          return compareStrings(a.sampleValue, b.sampleValue);
        case 'required':
          return compareBooleans(Boolean(a.required), Boolean(b.required));
        case 'key':
        default:
          return compareStrings(a.key, b.key);
      }
    });

    return variables;
  }, [settings.template.variables, sortConfig]);

  const paginatedVariables = useMemo(() => {
    const startIndex = (page - 1) * pageSize;
    return sortedVariables.slice(startIndex, startIndex + pageSize);
  }, [sortedVariables, page, pageSize]);

  useEffect(() => {
    const totalPages = Math.max(
      1,
      Math.ceil(sortedVariables.length / pageSize)
    );
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [sortedVariables.length, pageSize, page]);

  const toggleSort = (key: VariableSortKey) => {
    setSortConfig((previous) => {
      if (previous.key === key) {
        return {
          key,
          direction: previous.direction === 'asc' ? 'desc' : 'asc',
        };
      }
      return { key, direction: 'asc' };
    });
  };

  const renderSortIcon = (key: VariableSortKey) => {
    if (sortConfig.key !== key) {
      return <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />;
    }

    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="h-4 w-4 text-foreground" />
    ) : (
      <ArrowDown className="h-4 w-4 text-foreground" />
    );
  };

  const renderSortableHeader = (
    label: string,
    key: VariableSortKey,
    options?: { className?: string; align?: 'left' | 'right' | 'center' }
  ) => (
    <TableHead
      className={cn('whitespace-nowrap', options?.className)}
      key={key}
    >
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className={cn(
          'group flex w-full items-center gap-1 text-xs font-semibold text-muted-foreground transition hover:text-foreground sm:text-sm',
          options?.align === 'right'
            ? 'justify-end text-right'
            : options?.align === 'center'
            ? 'justify-center text-center'
            : 'justify-start text-left'
        )}
      >
        {options?.align === 'right' ? (
          <>
            {renderSortIcon(key)}
            <span className="truncate">{label}</span>
          </>
        ) : (
          <>
            <span className="truncate">{label}</span>
            {renderSortIcon(key)}
          </>
        )}
      </button>
    </TableHead>
  );

  const handleAddVariable = () => {
    const { newVariableKey, newVariableSample } = settings.template;

    if (!newVariableKey.trim()) {
      toast({
        title: 'Variable name required',
        description:
          'Please supply a snake_case name for the template variable.',
        variant: 'destructive',
      });
      return;
    }

    if (!isValidSnakeCase(newVariableKey.trim())) {
      toast({
        title: 'Invalid variable name',
        description:
          'Variable keys must use snake_case (lowercase letters, numbers, underscores).',
        variant: 'destructive',
      });
      return;
    }

    if (
      settings.template.variables.some(
        (variable) => variable.key === newVariableKey.trim()
      )
    ) {
      toast({
        title: 'Duplicate variable',
        description:
          'That template variable already exists. Please choose another name.',
        variant: 'destructive',
      });
      return;
    }

    setSettings((prev) => ({
      ...prev,
      template: {
        ...prev.template,
        variables: [
          ...prev.template.variables,
          {
            key: newVariableKey.trim(),
            sampleValue: newVariableSample.trim() || 'Sample value',
            required: false,
          },
        ],
        newVariableKey: '',
        newVariableSample: '',
      },
    }));

    toast({
      title: 'Variable added',
      description: 'The dynamic template variable has been registered.',
    });
  };

  const handleRemoveVariable = (key: string) => {
    setSettings((prev) => ({
      ...prev,
      template: {
        ...prev.template,
        variables: prev.template.variables.filter(
          (variable) => variable.key !== key
        ),
      },
    }));
  };

  const handleSave = () => {
    const { subjectTemplate } = settings.integration;
    if (
      subjectTemplate.trim() !== 'Status {{change}} - {{priority}} - {{title}}'
    ) {
      toast({
        title: 'Subject template locked',
        description:
          'Subject lines must follow the required format: Status {{change}} - {{priority}} - {{title}}.',
        variant: 'destructive',
      });
      return;
    }

    const requiredContent = [
      settings.content.includeBugId,
      settings.content.includeStatusChange,
      settings.content.includeAssignee,
      settings.content.includeReporter,
      settings.content.includePriority,
      settings.content.includeSeverity,
    ];

    if (requiredContent.some((value) => !value)) {
      toast({
        title: 'Mandatory content missing',
        description:
          'All mandatory content items (Bug ID, status change, assignee, reporter, priority, severity) must remain enabled.',
        variant: 'destructive',
      });
      return;
    }

    if (
      !settings.content.ctaUrlTemplate.includes(
        '{{system_base_url}}/bug/{{bug_id}}'
      )
    ) {
      toast({
        title: 'CTA template invalid',
        description:
          'The CTA URL template must contain {{system_base_url}}/bug/{{bug_id}}.',
        variant: 'destructive',
      });
      return;
    }

    if (settings.attachments.maxSizeMb <= 0) {
      toast({
        title: 'Invalid attachment size',
        description: 'Maximum attachment size must be greater than zero.',
        variant: 'destructive',
      });
      return;
    }

    toast({
      title: 'Notification settings saved',
      description:
        'Email automation parameters have been updated successfully.',
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5" />
              Integration Setup & Deliverability
            </CardTitle>
            <CardDescription>
              Configure authentication and subject formatting to keep
              transactional emails inbox-ready.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                settings.integration.spfAligned ? 'default' : 'destructive'
              }
            >
              SPF {settings.integration.spfAligned ? 'Aligned' : 'Missing'}
            </Badge>
            <Badge
              variant={
                settings.integration.dkimAligned ? 'default' : 'destructive'
              }
            >
              DKIM {settings.integration.dkimAligned ? 'Aligned' : 'Missing'}
            </Badge>
            <Badge>DMARC Policy: {settings.integration.dmarcPolicy}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sending-domain">Sending Domain</Label>
              <Input
                id="sending-domain"
                value={settings.integration.sendingDomain}
                onChange={(event) =>
                  setSettings((prev) => ({
                    ...prev,
                    integration: {
                      ...prev.integration,
                      sendingDomain: event.target.value,
                    },
                  }))
                }
                placeholder="bugs.example.com"
              />
              <p className="text-xs text-muted-foreground">
                Use a dedicated subdomain authenticated via SPF, DKIM, and DMARC
                for higher deliverability.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="subject-template">Subject Line Template</Label>
              <Input
                id="subject-template"
                value={settings.integration.subjectTemplate}
                onChange={(event) =>
                  setSettings((prev) => ({
                    ...prev,
                    integration: {
                      ...prev.integration,
                      subjectTemplate: event.target.value,
                    },
                  }))
                }
              />
              <p className="text-xs text-muted-foreground">
                Required format:{' '}
                <code>
                  Status {'{{change}}'} - {'{{priority}}'} - {'{{title}}'}
                </code>
              </p>
              <p className="rounded bg-muted px-3 py-2 text-xs font-medium">
                Preview: {subjectPreview}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap">
            <div className="flex items-center gap-2">
              <Switch
                id="spf-toggle"
                checked={settings.integration.spfAligned}
                onCheckedChange={(checked) =>
                  setSettings((prev) => ({
                    ...prev,
                    integration: { ...prev.integration, spfAligned: checked },
                  }))
                }
              />
              <Label htmlFor="spf-toggle">SPF Aligned</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="dkim-toggle"
                checked={settings.integration.dkimAligned}
                onCheckedChange={(checked) =>
                  setSettings((prev) => ({
                    ...prev,
                    integration: { ...prev.integration, dkimAligned: checked },
                  }))
                }
              />
              <Label htmlFor="dkim-toggle">DKIM Aligned</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="dmarc-policy">DMARC Policy</Label>
              <select
                id="dmarc-policy"
                value={settings.integration.dmarcPolicy}
                onChange={(event) =>
                  setSettings((prev) => ({
                    ...prev,
                    integration: {
                      ...prev.integration,
                      dmarcPolicy: event.target
                        .value as NotificationSettingsState['integration']['dmarcPolicy'],
                    },
                  }))
                }
                className="flex h-10 w-[180px] rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
              >
                <option value="none">none</option>
                <option value="quarantine">quarantine</option>
                <option value="reject">reject</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <Terminal className="h-5 w-5" />
              Dynamic Template Variables
            </CardTitle>
            <CardDescription>
              Maintain consistent snake_case variable names for the templating
              engine.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto rounded-md border">
            <Table className="min-w-[560px]">
              <TableHeader>
                <TableRow>
                  {renderSortableHeader('Variable Key', 'key')}
                  {renderSortableHeader('Sample Value', 'sampleValue')}
                  {renderSortableHeader('Required', 'required', {
                    align: 'center',
                    className: 'text-center',
                  })}
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedVariables.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="text-center text-muted-foreground"
                    >
                      No template variables defined yet
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedVariables.map((variable) => (
                    <TableRow key={variable.key}>
                      <TableCell>
                        <code className="rounded bg-muted px-2 py-1 text-xs">
                          {variable.key}
                        </code>
                      </TableCell>
                      <TableCell>{variable.sampleValue}</TableCell>
                      <TableCell className="text-center">
                        {variable.required ? (
                          <Badge className="bg-emerald-500">Required</Badge>
                        ) : (
                          <Badge variant="outline">Optional</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {!variable.required && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleRemoveVariable(variable.key)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <DataTablePagination
            page={page}
            pageSize={pageSize}
            totalItems={sortedVariables.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />

          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="new-variable">Add Variable (snake_case)</Label>
              <Input
                id="new-variable"
                value={settings.template.newVariableKey}
                onChange={(event) =>
                  setSettings((prev) => ({
                    ...prev,
                    template: {
                      ...prev.template,
                      newVariableKey: event.target.value,
                    },
                  }))
                }
                placeholder="e.g., new_status_color"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-variable-sample">Sample Value</Label>
              <Input
                id="new-variable-sample"
                value={settings.template.newVariableSample}
                onChange={(event) =>
                  setSettings((prev) => ({
                    ...prev,
                    template: {
                      ...prev.template,
                      newVariableSample: event.target.value,
                    },
                  }))
                }
                placeholder="Optional example"
              />
            </div>
            <Button className="sm:ml-2" onClick={handleAddVariable}>
              <Plus className="mr-2 h-4 w-4" /> Add Variable
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <ListChecks className="h-5 w-5" />
              Mandatory Content & CTA
            </CardTitle>
            <CardDescription>
              Ensure every notification carries the required context and a
              direct link back to the bug.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              {[
                {
                  id: 'bug-id',
                  label: 'Include Bug ID',
                  key: 'includeBugId' as const,
                },
                {
                  id: 'status-change',
                  label: 'Include Status Change',
                  key: 'includeStatusChange' as const,
                },
                {
                  id: 'assignee',
                  label: 'Include Assignee',
                  key: 'includeAssignee' as const,
                },
                {
                  id: 'reporter',
                  label: 'Include Reporter',
                  key: 'includeReporter' as const,
                },
                {
                  id: 'priority',
                  label: 'Include Priority',
                  key: 'includePriority' as const,
                },
                {
                  id: 'severity',
                  label: 'Include Severity',
                  key: 'includeSeverity' as const,
                },
              ].map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between"
                >
                  <Label htmlFor={item.id} className="text-sm">
                    {item.label}
                  </Label>
                  <Switch id={item.id} checked disabled />
                </div>
              ))}
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <div className="flex items-center gap-2 font-medium">
                  <ShieldAlert className="h-4 w-4" />
                  Mandatory parameters are enforced and cannot be disabled.
                </div>
              </div>
            </div>
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="cta-label">CTA Label</Label>
                <Input
                  id="cta-label"
                  value={settings.content.ctaLabel}
                  onChange={(event) =>
                    setSettings((prev) => ({
                      ...prev,
                      content: {
                        ...prev.content,
                        ctaLabel: event.target.value,
                      },
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cta-url">CTA URL Template</Label>
                <Input
                  id="cta-url"
                  value={settings.content.ctaUrlTemplate}
                  onChange={(event) =>
                    setSettings((prev) => ({
                      ...prev,
                      content: {
                        ...prev.content,
                        ctaUrlTemplate: event.target.value,
                      },
                    }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Must include{' '}
                  <code>{'{{system_base_url}}/bug/{{bug_id}}'}</code>
                </p>
                <p className="rounded bg-muted px-3 py-2 text-xs font-medium">
                  Preview: {ctaPreview}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="email-body">Email Body Template</Label>
                <Textarea
                  id="email-body"
                  rows={8}
                  value={settings.content.emailBodyTemplate}
                  onChange={(event) =>
                    setSettings((prev) => ({
                      ...prev,
                      content: {
                        ...prev.content,
                        emailBodyTemplate: event.target.value,
                      },
                    }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Use registered variables to personalise the message. Line
                  breaks will be respected in the outbound email.
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <Paperclip className="h-5 w-5" />
              Attachment Policy
            </CardTitle>
            <CardDescription>
              Control whether notifications support attachments and enforce file
              size limits.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap">
            <div className="flex items-center gap-2">
              <Switch
                id="attachments-toggle"
                checked={settings.attachments.enableAttachments}
                onCheckedChange={(checked) =>
                  setSettings((prev) => ({
                    ...prev,
                    attachments: {
                      ...prev.attachments,
                      enableAttachments: checked,
                    },
                  }))
                }
              />
              <Label htmlFor="attachments-toggle">Enable attachments</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="max-size">Maximum File Size (MB)</Label>
              <Input
                id="max-size"
                type="number"
                min={1}
                step={1}
                className="w-32"
                value={settings.attachments.maxSizeMb}
                onChange={(event) =>
                  setSettings((prev) => ({
                    ...prev,
                    attachments: {
                      ...prev.attachments,
                      maxSizeMb: Number(event.target.value),
                    },
                  }))
                }
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Define the maximum attachment payload accepted by the email service.
            We recommend keeping this under 20 MB to comply with most clients.
          </p>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button className="gap-2" onClick={handleSave}>
          <Save className="h-4 w-4" /> Save Notification Settings
        </Button>
      </div>
    </div>
  );
}
