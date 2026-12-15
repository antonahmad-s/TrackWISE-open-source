import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Upload,
  FileText,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Shield,
  TrendingUp,
  Users,
  HardDrive,
} from 'lucide-react';
import { useLocation } from 'wouter';
import { useToast } from '@/hooks/use-toast';

interface UploadStats {
  totalUploads: number;
  totalSize: number;
  uploadsToday: number;
  sizeToday: number;
  malwareDetected: number;
  averageFileSize: number;
  topUploaders: Array<{
    userId: number;
    userName: string;
    uploadCount: number;
  }>;
  fileTypeDistribution: Array<{
    type: string;
    count: number;
    totalSize: number;
  }>;
}

interface UploadHistory {
  id: number;
  fileName: string;
  fileSize: number;
  fileType: string;
  userId: number;
  userName: string;
  uploadedAt: string;
  scanStatus: 'pending' | 'clean' | 'infected' | 'error';
  scanResult?: string;
}

export default function FileUploadMonitoring() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<UploadStats | null>(null);
  const [history, setHistory] = useState<UploadHistory[]>([]);
  const [userFilter, setUserFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  useEffect(() => {
    loadData();
  }, [userFilter, statusFilter]);

  async function loadData() {
    setLoading(true);
    try {
      const [statsResponse, historyResponse] = await Promise.all([
        api.getUploadStats(),
        api.getUploadHistory({ limit: 50 }),
      ]);

      if (statsResponse.success) {
        setStats(statsResponse.data);
      }

      if (historyResponse.success) {
        setHistory(historyResponse.data);
      }
    } catch (_err) {
      console.error('Failed to load upload data:', _err);
    } finally {
      setLoading(false);
    }
  }

  async function scanFile(fileId: number) {
    try {
      const response = await api.scanUploadForMalware(fileId);
      if (response.success) {
        toast({
          title: 'Scan initiated',
          description: 'File malware scan started',
        });
        loadData();
      } else {
        toast({
          title: 'Scan failed',
          description: Array.isArray(response.errors)
            ? response.errors.join(', ')
            : 'Failed to scan file',
          variant: 'destructive',
        });
      }
    } catch (err) {
      toast({
        title: 'Network error',
        description: 'Failed to connect to server',
        variant: 'destructive',
      });
    }
  }

  function formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
  }

  const getScanBadge = (status: string) => {
    switch (status) {
      case 'clean':
        return (
          <Badge variant="secondary" className="gap-1">
            <CheckCircle className="h-3 w-3" /> Clean
          </Badge>
        );
      case 'infected':
        return (
          <Badge variant="destructive" className="gap-1">
            <XCircle className="h-3 w-3" /> Infected
          </Badge>
        );
      case 'pending':
        return <Badge variant="outline">Pending</Badge>;
      case 'error':
        return <Badge variant="destructive">Error</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const filteredHistory = history.filter((upload) => {
    if (statusFilter !== 'all' && upload.scanStatus !== statusFilter)
      return false;
    // Add user filter logic when implemented
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Upload className="h-8 w-8" />
            File Upload Monitoring
          </h1>
          <p className="text-muted-foreground mt-1">
            Track file uploads and malware scans
          </p>
        </div>
        <Button onClick={() => navigate('/admin/security')} variant="outline">
          Back to Dashboard
        </Button>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <FileText className="h-4 w-4" />
                Total Uploads
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalUploads}</div>
              <p className="text-xs text-muted-foreground">
                {formatFileSize(stats.totalSize)} total
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <TrendingUp className="h-4 w-4" />
                Today's Uploads
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.uploadsToday}</div>
              <p className="text-xs text-muted-foreground">
                {formatFileSize(stats.sizeToday)} uploaded
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-500" />
                Malware Detected
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">
                {stats.malwareDetected}
              </div>
              <p className="text-xs text-muted-foreground">
                Total threats found
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <HardDrive className="h-4 w-4" />
                Avg File Size
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {formatFileSize(stats.averageFileSize)}
              </div>
              <p className="text-xs text-muted-foreground">Per upload</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Top Uploaders */}
      {stats?.topUploaders && stats.topUploaders.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Top Uploaders
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {stats.topUploaders.map((uploader, index) => (
                <div
                  key={uploader.userId}
                  className="flex items-center justify-between p-3 rounded-lg border"
                >
                  <div className="flex items-center gap-3">
                    <Badge variant="outline">#{index + 1}</Badge>
                    <span className="font-medium">{uploader.userName}</span>
                  </div>
                  <Badge>{uploader.uploadCount} uploads</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* File Type Distribution */}
      {stats?.fileTypeDistribution && stats.fileTypeDistribution.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              File Type Distribution
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {stats.fileTypeDistribution.map((fileType) => (
                <div
                  key={fileType.type}
                  className="flex items-center justify-between p-3 rounded-lg border"
                >
                  <div className="flex items-center gap-3">
                    <code className="px-2 py-1 bg-muted rounded text-sm">
                      {fileType.type}
                    </code>
                  </div>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <span>{fileType.count} files</span>
                    <span>{formatFileSize(fileType.totalSize)}</span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Upload History */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Recent Uploads
            </CardTitle>
            <div className="flex gap-2">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="clean">Clean</SelectItem>
                  <SelectItem value="infected">Infected</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="error">Error</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <p className="text-muted-foreground">Loading upload history...</p>
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="text-center py-12">
              <Upload className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
              <p className="text-muted-foreground">No uploads found</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredHistory.map((upload) => (
                <div
                  key={upload.id}
                  className="flex items-center justify-between p-4 rounded-lg border"
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <FileText className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{upload.fileName}</span>
                      {getScanBadge(upload.scanStatus)}
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span>{formatFileSize(upload.fileSize)}</span>
                      <span>{upload.fileType}</span>
                      <span>by {upload.userName}</span>
                      <span>
                        {new Date(upload.uploadedAt).toLocaleString()}
                      </span>
                    </div>
                    {upload.scanResult && (
                      <p className="text-xs text-red-600 mt-1">
                        {upload.scanResult}
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2">
                    {upload.scanStatus === 'pending' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => scanFile(upload.id)}
                        className="gap-2"
                      >
                        <Shield className="h-4 w-4" />
                        Scan Now
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
