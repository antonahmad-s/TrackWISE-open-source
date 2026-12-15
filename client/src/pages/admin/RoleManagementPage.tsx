import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { RoleManagement } from '@/components/RoleManagement';
import { Shield } from 'lucide-react';

export default function RoleManagementPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-blue-100 dark:bg-blue-900/20 rounded-lg">
          <Shield className="h-6 w-6 text-blue-600 dark:text-blue-400" />
        </div>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Role Management</h1>
          <p className="text-muted-foreground">
            Manage user roles and their permissions
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Advanced Role Configuration</CardTitle>
          <CardDescription>
            Create, edit, and delete custom roles. System roles (superadmin,
            admin, pm, qa, be, fe, mobile) cannot be modified.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RoleManagement />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Permission Categories</CardTitle>
          <CardDescription>
            Overview of available permission categories and their scope
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Bug Management</h3>
              <p className="text-sm text-muted-foreground">
                View, create, edit, delete bugs, manage assignments, and change
                status
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Comments</h3>
              <p className="text-sm text-muted-foreground">
                Create and delete comments on bug reports
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Attachments</h3>
              <p className="text-sm text-muted-foreground">
                Upload and delete file attachments on bugs
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Users & Roles</h3>
              <p className="text-sm text-muted-foreground">
                Manage user accounts, roles, and permissions
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Settings</h3>
              <p className="text-sm text-muted-foreground">
                Configure system parameters, services, environments, and
                priorities
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Security</h3>
              <p className="text-sm text-muted-foreground">
                Access security dashboard, audit logs, and incidents
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Notifications</h3>
              <p className="text-sm text-muted-foreground">
                Configure notification settings and templates
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Telegram</h3>
              <p className="text-sm text-muted-foreground">
                Manage Telegram integration and bot configuration
              </p>
            </div>
            <div className="p-4 border rounded-lg">
              <h3 className="font-semibold mb-2">Email</h3>
              <p className="text-sm text-muted-foreground">
                Configure email settings, templates, and providers
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
