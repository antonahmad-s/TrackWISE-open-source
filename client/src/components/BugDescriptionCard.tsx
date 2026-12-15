import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

interface BugDescriptionCardProps {
  bug: any;
  isEditing: boolean;
  editForm: any;
  setEditForm: (form: any) => void;
  onSave: () => void;
  onCancel: () => void;
  statusOptions: string[];
  priorityOptions: string[];
  severityOptions: string[];
  environmentOptions: string[];
  serviceOptions: string[];
  serviceTypeOptions: string[];
  sprintOptions: string[];
  users: any[];
}

export const BugDescriptionCard = ({
  bug,
  isEditing,
  editForm,
  setEditForm,
  onSave,
  onCancel,
  statusOptions,
  priorityOptions,
  severityOptions,
  environmentOptions,
  serviceOptions,
  serviceTypeOptions,
  sprintOptions,
  users,
}: BugDescriptionCardProps) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Description</CardTitle>
      </CardHeader>
      <CardContent>
        {isEditing ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Status</label>
                <Select
                  value={editForm.status}
                  onValueChange={(value) =>
                    setEditForm({ ...editForm, status: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {statusOptions.map((status) => (
                      <SelectItem key={status} value={status}>
                        {status.replace('_', ' ').toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Priority</label>
                <Select
                  value={editForm.priority}
                  onValueChange={(value) =>
                    setEditForm({ ...editForm, priority: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {priorityOptions.map((priority) => (
                      <SelectItem key={priority} value={priority}>
                        {priority.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Severity</label>
                <Select
                  value={editForm.severity}
                  onValueChange={(value) =>
                    setEditForm({ ...editForm, severity: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {severityOptions.map((severity) => (
                      <SelectItem key={severity} value={severity}>
                        {severity.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Assignee</label>
                <Select
                  value={editForm.assigneeId || 'none'}
                  onValueChange={(value) =>
                    setEditForm({
                      ...editForm,
                      assigneeId: value === 'none' ? '' : value,
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {users.map((u: any) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.fullName || u.username}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Service</label>
                <Select
                  value={editForm.service || 'none'}
                  onValueChange={(value) =>
                    setEditForm({
                      ...editForm,
                      service: value === 'none' ? '' : value,
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select service" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not set</SelectItem>
                    {serviceOptions.map((service) => (
                      <SelectItem key={service} value={service}>
                        {service}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Environment</label>
                <Select
                  value={editForm.environment || 'none'}
                  onValueChange={(value) =>
                    setEditForm({
                      ...editForm,
                      environment: value === 'none' ? '' : value,
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select environment" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not set</SelectItem>
                    {environmentOptions.map((env) => (
                      <SelectItem key={env} value={env}>
                        {env}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Service Type</label>
                <Select
                  value={editForm.serviceType || 'none'}
                  onValueChange={(value) => {
                    const newValue = value === 'none' ? '' : value;
                    setEditForm({
                      ...editForm,
                      serviceType: newValue,
                      customFields: {
                        ...editForm.customFields,
                        serviceType: newValue,
                      },
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select service type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not set</SelectItem>
                    {serviceTypeOptions.map((serviceType) => (
                      <SelectItem key={serviceType} value={serviceType}>
                        {serviceType}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Sprint</label>
                <Select
                  value={editForm.sprint || 'none'}
                  onValueChange={(value) => {
                    const newValue = value === 'none' ? '' : value;
                    setEditForm({
                      ...editForm,
                      sprint: newValue,
                      customFields: {
                        ...editForm.customFields,
                        sprint: newValue,
                      },
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select sprint" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not set</SelectItem>
                    {sprintOptions.map((sprint) => (
                      <SelectItem key={sprint} value={sprint}>
                        {sprint}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-4">
              <Button variant="outline" onClick={onCancel}>
                Cancel
              </Button>
              <Button onClick={onSave}>Save Changes</Button>
            </div>
          </div>
        ) : (
          <div className="prose dark:prose-invert max-w-none">
            <div className="whitespace-pre-wrap">{bug.description}</div>
            {bug.stepsToReproduce && (
              <>
                <h3 className="text-lg font-semibold mt-4 mb-2">
                  Steps to Reproduce
                </h3>
                <div className="whitespace-pre-wrap">
                  {bug.stepsToReproduce}
                </div>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
