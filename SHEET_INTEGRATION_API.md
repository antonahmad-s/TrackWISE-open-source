# TrackWise Sheet Integration API Documentation

## Overview

This document provides complete API documentation for integrating Google Sheets with TrackWise bug tracking system. The integration allows you to create and update bugs directly from Google Sheets.

---

## Base URL

```
https://your-api.your-subdomain.workers.dev
```

---

## Authentication

All requests require authentication using one of the following methods:

### Option 1: Sheet Token (Recommended)

```http
x-sheet-token: YOUR_SHEET_SYNC_TOKEN
```

### Option 2: Alternative Headers

```http
x-trackwise-sheet-token: YOUR_SHEET_SYNC_TOKEN
```

or

```http
x-trackwise-integration-token: YOUR_SHEET_SYNC_TOKEN
```

> **Note:** Contact your TrackWise administrator to obtain the `SHEET_SYNC_TOKEN`.

---

## Endpoints

### 1. Create Bugs from Sheet

**Endpoint:** `POST /api/integrations/sheets/bugs`

**Description:** Creates one or more bugs from Google Sheets data.

#### Request Headers

```http
Content-Type: application/json
x-sheet-token: YOUR_SHEET_SYNC_TOKEN
```

#### Request Body

The request body should be an array of bug objects:

```json
[
  {
    "externalId": "sheet-row-123",
    "title": "Bug title",
    "description": "Bug description",
    "projectName": "Project Name",
    "service": "BE",
    "serviceType": "admin-panel",
    "reporterEmail": "reporter@example.com",
    "assigneeEmail": "assignee@example.com",
    "priority": "high",
    "severity": "major",
    "environment": "staging",
    "status": "new",
    "browser": "Chrome",
    "version": "1.0.0",
    "sprint": "14",
    "stepsToReproduce": "1. Step one\n2. Step two",
    "expectedBehavior": "Expected result",
    "actualBehavior": "Actual result",
    "tags": ["tag1", "tag2"]
  }
]
```

#### Field Descriptions

| Field              | Type   | Required    | Description                                                                                                                                                                                   |
| ------------------ | ------ | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `externalId`       | string | Recommended | Unique identifier from your sheet (e.g., row ID). Used as bug number (displayed as BUG-{externalId}) and for tracking/updates. If numeric, will be used directly as bug number.               |
| `title`            | string | **Yes**     | Bug title                                                                                                                                                                                     |
| `description`      | string | **Yes**     | Bug description                                                                                                                                                                               |
| `projectName`      | string | **Yes**     | Project name                                                                                                                                                                                  |
| `service`          | string | **Yes**     | Service name (e.g., "BE", "FE", "Mobile")                                                                                                                                                     |
| `serviceType`      | string | No          | Service type (e.g., "web-app", "admin-panel")                                                                                                                                                               |
| `reporterEmail`    | string | Recommended | Reporter's email, username, or full name. Will be matched to user database by full_name. Falls back to default QA user if not found.                                                          |
| `assigneeEmail`    | string | No          | Assignee's email, username, or full name. Will be matched to user database by full_name. Bug will be unassigned if not found.                                                                 |
| `priority`         | string | No          | Priority level: `low`, `medium`, `high`, `critical` (default: `medium`)                                                                                                                       |
| `severity`         | string | No          | Severity level: `minor`, `major`, `critical`, `blocker` (default: `minor`)                                                                                                                    |
| `environment`      | string | No          | Environment: `development`, `staging`, `production` (default: `staging`)                                                                                                                      |
| `status`           | string | No          | Status: `new`, `in-progress`, `resolved`, `closed` (default: `new`)                                                                                                                           |
| `browser`          | string | No          | Browser name (e.g., "Chrome", "Firefox")                                                                                                                                                      |
| `version`          | string | No          | Version number                                                                                                                                                                                |
| `sprint`           | string | No          | Sprint number or name                                                                                                                                                                         |
| `stepsToReproduce` | string | No          | Steps to reproduce the bug                                                                                                                                                                    |
| `expectedBehavior` | string | No          | Expected behavior                                                                                                                                                                             |
| `actualBehavior`   | string | No          | Actual behavior                                                                                                                                                                               |
| `tags`             | array  | No          | Array of tags                                                                                                                                                                                 |
| `attachment`       | string | No          | Attachment links or text. Multiple links can be comma/semicolon separated. Links (http/https) will be clickable in Bug Detail page. Aliases: `attachments`, `attachmentLink`, `links`, `link` |

#### Response

**Success Response (200 OK):**

```json
{
  "success": true,
  "created": 1,
  "skipped": 0,
  "failed": 0,
  "total": 1,
  "results": [
    {
      "index": 0,
      "success": true,
      "externalId": "sheet-row-123",
      "data": {
        "id": "bug-uuid-here",
        "bugNumber": 1234,
        "title": "Bug title",
        "description": "Bug description",
        "status": "new",
        "priority": "high",
        "severity": "major",
        "environment": "staging",
        "projectName": "Project Name",
        "service": "BE",
        "browser": "Chrome",
        "version": "1.0.0",
        "customFields": {
          "serviceType": "admin-panel",
          "sprint": "14",
          "sheetRowId": "sheet-row-123"
        },
        "reporter": {
          "id": "user-id",
          "username": "reporter",
          "email": "reporter@example.com",
          "fullName": "Reporter Name"
        },
        "assignee": {
          "id": "user-id",
          "username": "assignee",
          "email": "assignee@example.com",
          "fullName": "Assignee Name"
        },
        "createdAt": "2025-11-28T03:00:00.000Z",
        "updatedAt": "2025-11-28T03:00:00.000Z"
      }
    }
  ]
}
```

**Error Response (400 Bad Request):**

```json
{
  "success": false,
  "message": "No rows provided or invalid format"
}
```

**Error Response (401 Unauthorized):**

```json
{
  "success": false,
  "message": "Unauthorized: Invalid or missing sheet token"
}
```

---

### 2. Update Bugs from Sheet

**Endpoint:** `PATCH /api/integrations/sheets/bugs`

**Description:** Updates existing bugs using their `sheetRowId` identifier.

#### Request Headers

```http
Content-Type: application/json
x-sheet-token: YOUR_SHEET_SYNC_TOKEN
```

#### Request Body

The request body should be an array of update objects:

```json
[
  {
    "sheetRowId": "sheet-row-123",
    "status": "in-progress",
    "priority": "critical",
    "assigneeEmail": "new-assignee@example.com",
    "sprint": "15"
  }
]
```

#### Field Descriptions

| Field           | Type   | Required | Description                                                                 |
| --------------- | ------ | -------- | --------------------------------------------------------------------------- |
| `sheetRowId`    | string | **Yes**  | The external ID used when creating the bug (matches `externalId` from POST) |
| `status`        | string | No       | New status value                                                            |
| `priority`      | string | No       | New priority value                                                          |
| `severity`      | string | No       | New severity value                                                          |
| `environment`   | string | No       | New environment value                                                       |
| `assigneeEmail` | string | No       | New assignee email                                                          |
| `reporterEmail` | string | No       | New reporter email                                                          |
| `title`         | string | No       | New title                                                                   |
| `description`   | string | No       | New description                                                             |
| `service`       | string | No       | New service                                                                 |
| `serviceType`   | string | No       | New service type                                                            |
| `sprint`        | string | No       | New sprint                                                                  |
| `browser`       | string | No       | New browser                                                                 |
| `version`       | string | No       | New version                                                                 |
| `projectName`   | string | No       | New project name                                                            |

> **Note:** Only include fields you want to update. Omitted fields will remain unchanged.

#### Response

**Success Response (200 OK):**

```json
{
  "success": true,
  "updated": 1,
  "failed": 0,
  "total": 1,
  "results": [
    {
      "index": 0,
      "success": true,
      "sheetRowId": "sheet-row-123",
      "bugId": "bug-uuid-here",
      "data": {
        "id": "bug-uuid-here",
        "bugNumber": 1234,
        "title": "Bug title",
        "status": "in-progress",
        "priority": "critical",
        "customFields": {
          "serviceType": "admin-panel",
          "sprint": "15",
          "sheetRowId": "sheet-row-123"
        },
        "assignee": {
          "id": "user-id",
          "username": "new-assignee",
          "email": "new-assignee@example.com",
          "fullName": "New Assignee Name"
        },
        "updatedAt": "2025-11-28T03:05:00.000Z"
      }
    }
  ]
}
```

**Error Response (Bug Not Found):**

```json
{
  "success": true,
  "updated": 0,
  "failed": 1,
  "total": 1,
  "results": [
    {
      "index": 0,
      "success": false,
      "sheetRowId": "sheet-row-999",
      "message": "Bug not found with sheetRowId: sheet-row-999"
    }
  ]
}
```

---

## Notifications

When bugs are created or updated via the sheet integration:

### Bug Created

- **Recipient:** Reporter (based on `reporterEmail`)
- **Type:** In-app notification, Email, Telegram (if configured)
- **Message:** "New bug created from sheet: {bug title}"

### Bug Assigned

- **Recipient:** Assignee (based on `assigneeEmail`)
- **Type:** In-app notification, Email, Telegram (if configured)
- **Message:** "You have been assigned to bug: {bug title} by {reporter name}"

---

## Best Practices

1. **Use externalId:** Always include `externalId` when creating bugs to enable future updates.

2. **Email Resolution:** Use valid email addresses for `reporterEmail` and `assigneeEmail` that exist in TrackWise system.

3. **Batch Operations:** You can send multiple bugs in a single request (up to 100 recommended).

4. **Error Handling:** Check the `results` array for individual bug creation/update status.

5. **Field Validation:** Ensure field values match the allowed values (e.g., status, priority).

---

## Example: Google Apps Script Integration

```javascript
function syncBugsToTrackWise() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const data = sheet.getDataRange().getValues();

  // Skip header row
  const bugs = data.slice(1).map((row, index) => ({
    externalId: `sheet-${index + 2}`, // Row number
    title: row[0],
    description: row[1],
    projectName: row[2],
    service: row[3],
    serviceType: row[4],
    reporterEmail: row[5],
    assigneeEmail: row[6],
    priority: row[7],
    severity: row[8],
    environment: row[9],
    sprint: row[10],
  }));

  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-sheet-token': 'YOUR_SHEET_SYNC_TOKEN',
    },
    payload: JSON.stringify(bugs),
  };

  const response = UrlFetchApp.fetch(
    'https://your-api.your-subdomain.workers.dev/api/integrations/sheets/bugs',
    options
  );

  const result = JSON.parse(response.getContentText());
  Logger.log(`Created: ${result.created}, Failed: ${result.failed}`);
}
```

---

## Support

For questions or issues with the API integration, please contact:

- **Email:** support@example.com
- **Documentation:** https://github.com/antonahmad-s/TrackWISE-open-source

---

## Changelog

### Version 1.1.0 (2025-11-28)

- Added sprint field support in customFields
- Added notification support for bug creation and assignment
- Improved email-based user resolution
- Added PATCH endpoint for bug updates

### Version 1.0.0

- Initial release
- POST endpoint for bug creation
- Sheet token authentication
