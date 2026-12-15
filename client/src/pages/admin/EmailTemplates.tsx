import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import {
  Mail,
  Plus,
  Edit,
  Trash2,
  TestTube,
  Copy,
  FileCode,
  Eye,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useLocation } from 'wouter';

interface EmailTemplate {
  id: number;
  name: string;
  subject: string;
  body: string;
  type: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const TEMPLATE_VARIABLES = [
  { var: '{{recipientName}}', desc: 'Recipient full name' },
  { var: '{{bugId}}', desc: 'Bug ID number' },
  { var: '{{bugTitle}}', desc: 'Bug title' },
  { var: '{{priority}}', desc: 'Bug priority' },
  { var: '{{severity}}', desc: 'Bug severity' },
  { var: '{{status}}', desc: 'Bug status' },
  { var: '{{assignedTo}}', desc: 'Assigned user name' },
  { var: '{{reportedBy}}', desc: 'Reporter name' },
  { var: '{{actionUrl}}', desc: 'Action button URL' },
  { var: '{{actionText}}', desc: 'Action button text' },
  { var: '{{commentText}}', desc: 'Comment content' },
  { var: '{{emailSubject}}', desc: 'Email subject line' },
];

export default function EmailTemplates() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [editDialog, setEditDialog] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [testDialog, setTestDialog] = useState(false);
  const [previewDialog, setPreviewDialog] = useState(false);
  const [currentTemplate, setCurrentTemplate] = useState<EmailTemplate | null>(
    null
  );
  const [testEmail, setTestEmail] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    subject: '',
    body: '',
    type: 'notification',
    isActive: true,
  });

  useEffect(() => {
    loadTemplates();
  }, []);

  async function loadTemplates() {
    setLoading(true);
    try {
      const response = await api.getEmailTemplates();
      if (response.success) {
        setTemplates(response.data);
      }
    } catch (err) {
      console.error('Failed to load templates:', err);
    } finally {
      setLoading(false);
    }
  }

  function openCreateDialog() {
    setCurrentTemplate(null);
    setFormData({
      name: '',
      subject: '',
      body: '',
      type: 'notification',
      isActive: true,
    });
    setEditDialog(true);
  }

  function openEditDialog(template: EmailTemplate) {
    setCurrentTemplate(template);
    setFormData({
      name: template.name,
      subject: template.subject,
      body: template.body,
      type: template.type,
      isActive: template.isActive,
    });
    setEditDialog(true);
  }

  async function handleSave() {
    try {
      const response = currentTemplate
        ? await api.updateEmailTemplate(currentTemplate.id, formData)
        : await api.createEmailTemplate(formData);

      if (response.success) {
        toast({
          title: currentTemplate ? 'Template updated' : 'Template created',
          description: 'Email template saved successfully',
        });
        setEditDialog(false);
        loadTemplates();
      } else {
        toast({
          title: 'Save failed',
          description: Array.isArray(response.errors)
            ? response.errors.join(', ')
            : 'Failed to save template',
          variant: 'destructive',
        });
      }
    } catch (_err) {
      toast({
        title: 'Network error',
        description: 'Failed to connect to server',
        variant: 'destructive',
      });
    }
  }

  async function handleDelete() {
    if (!currentTemplate) return;

    try {
      const response = await api.deleteEmailTemplate(currentTemplate.id);
      if (response.success) {
        toast({
          title: 'Template deleted',
          description: 'Email template removed successfully',
        });
        setDeleteDialog(false);
        loadTemplates();
      } else {
        toast({
          title: 'Delete failed',
          description: Array.isArray(response.errors)
            ? response.errors.join(', ')
            : 'Failed to delete template',
          variant: 'destructive',
        });
      }
    } catch (_err) {
      toast({
        title: 'Network error',
        description: 'Failed to connect to server',
        variant: 'destructive',
      });
    }
  }

  async function handleTest() {
    if (!currentTemplate || !testEmail) return;

    try {
      const response = await api.testEmailTemplate(currentTemplate.id, {
        email: testEmail,
      });

      if (response.success) {
        toast({
          title: 'Test email sent',
          description: `Check ${testEmail} for the test email`,
        });
        setTestDialog(false);
        setTestEmail('');
      } else {
        toast({
          title: 'Send failed',
          description: Array.isArray(response.errors)
            ? response.errors.join(', ')
            : 'Failed to send test email',
          variant: 'destructive',
        });
      }
    } catch (_err) {
      toast({
        title: 'Network error',
        description: 'Failed to connect to server',
        variant: 'destructive',
      });
    }
  }

  function insertVariable(variable: string) {
    setFormData((prev) => ({
      ...prev,
      body: prev.body + variable,
    }));
  }

  function duplicateTemplate(template: EmailTemplate) {
    setCurrentTemplate(null);
    setFormData({
      name: `${template.name} (Copy)`,
      subject: template.subject,
      body: template.body,
      type: template.type,
      isActive: false,
    });
    setEditDialog(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Mail className="h-8 w-8" />
            Email Templates
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage email notification templates
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => navigate('/admin/security')} variant="outline">
            Back to Dashboard
          </Button>
          <Button onClick={openCreateDialog} className="gap-2">
            <Plus className="h-4 w-4" />
            New Template
          </Button>
        </div>
      </div>

      {/* Templates List */}
      {loading ? (
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Loading templates...</p>
        </div>
      ) : templates.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Mail className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
            <p className="text-muted-foreground">No email templates found</p>
            <Button onClick={openCreateDialog} className="mt-4 gap-2">
              <Plus className="h-4 w-4" />
              Create First Template
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {templates.map((template) => (
            <Card key={template.id}>
              <CardContent className="p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="font-semibold text-lg">{template.name}</h3>
                      <Badge
                        variant={template.isActive ? 'default' : 'secondary'}
                      >
                        {template.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                      <Badge variant="outline">{template.type}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground mb-2">
                      <strong>Subject:</strong> {template.subject}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Last updated:{' '}
                      {new Date(template.updatedAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCurrentTemplate(template);
                        setPreviewDialog(true);
                      }}
                      className="gap-2"
                    >
                      <Eye className="h-4 w-4" />
                      Preview
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCurrentTemplate(template);
                        setTestDialog(true);
                      }}
                      className="gap-2"
                    >
                      <TestTube className="h-4 w-4" />
                      Test
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => duplicateTemplate(template)}
                      className="gap-2"
                    >
                      <Copy className="h-4 w-4" />
                      Duplicate
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openEditDialog(template)}
                      className="gap-2"
                    >
                      <Edit className="h-4 w-4" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setCurrentTemplate(template);
                        setDeleteDialog(true);
                      }}
                      className="gap-2"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create/Edit Dialog */}
      <Dialog open={editDialog} onOpenChange={setEditDialog}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {currentTemplate ? 'Edit Template' : 'Create Template'}
            </DialogTitle>
            <DialogDescription>
              Use variables like {'{'}
              {'{'}recipientName{'}'} {'}'} in your template
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="name">Template Name</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g., Bug Assignment Notification"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="type">Template Type</Label>
              <Select
                value={formData.type}
                onValueChange={(value) =>
                  setFormData((prev) => ({ ...prev, type: value }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="notification">Notification</SelectItem>
                  <SelectItem value="welcome">Welcome</SelectItem>
                  <SelectItem value="alert">Alert</SelectItem>
                  <SelectItem value="report">Report</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="subject">Email Subject</Label>
              <Input
                id="subject"
                value={formData.subject}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, subject: e.target.value }))
                }
                placeholder="e.g., Bug #{'{'}bugId{'}'} assigned to you"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="body">Email Body (HTML)</Label>
              <Textarea
                id="body"
                value={formData.body}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, body: e.target.value }))
                }
                placeholder="Enter HTML template..."
                rows={12}
                className="font-mono text-sm"
              />
            </div>

            {/* Variable Helper */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <FileCode className="h-4 w-4" />
                  Available Variables
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2">
                  {TEMPLATE_VARIABLES.map((v) => (
                    <Button
                      key={v.var}
                      size="sm"
                      variant="outline"
                      onClick={() => insertVariable(v.var)}
                      className="justify-start text-xs"
                    >
                      <code className="mr-2">{v.var}</code>
                      <span className="text-muted-foreground">{v.desc}</span>
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="isActive"
                checked={formData.isActive}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    isActive: e.target.checked,
                  }))
                }
                className="rounded"
              />
              <Label htmlFor="isActive">Template is active</Label>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave}>
              {currentTemplate ? 'Update' : 'Create'} Template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={deleteDialog} onOpenChange={setDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Template</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete "{currentTemplate?.name}"? This
              action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialog(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Delete Template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Test Email Dialog */}
      <Dialog open={testDialog} onOpenChange={setTestDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send Test Email</DialogTitle>
            <DialogDescription>
              Send a test email using "{currentTemplate?.name}" template
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="testEmail">Recipient Email</Label>
              <Input
                id="testEmail"
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="test@example.com"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTestDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleTest} disabled={!testEmail}>
              Send Test Email
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Preview Dialog */}
      <Dialog open={previewDialog} onOpenChange={setPreviewDialog}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Template Preview</DialogTitle>
            <DialogDescription>
              Preview of "{currentTemplate?.name}"
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Subject:</Label>
              <p className="text-sm mt-1 p-2 bg-muted rounded">
                {currentTemplate?.subject}
              </p>
            </div>
            <div>
              <Label>Body (HTML):</Label>
              <pre className="text-xs mt-1 p-4 bg-muted rounded overflow-x-auto">
                {currentTemplate?.body}
              </pre>
            </div>
            <div>
              <Label>Rendered Preview:</Label>
              <div
                className="mt-1 p-4 border rounded"
                dangerouslySetInnerHTML={{
                  __html: currentTemplate?.body || '',
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => setPreviewDialog(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
