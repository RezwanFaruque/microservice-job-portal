# Job Portal Admin API Documentation

Use this document to connect the admin panel frontend to the backend.

The admin UI currently lives at:

- `/admin/login`
- `/admin`
- `/admin/jobs`
- `/admin/users`
- `/admin/applications`

Admin APIs are split across two microservices.

| Service | Base URL | Responsibility |
|---|---|---|
| User service | `http://localhost:5000/api/admin` | Login, admin accounts, users, user dashboard |
| Job service | `http://localhost:5001/api/admin` | Jobs, categories, applications, employers, job dashboard |

Suggested frontend env values:

```env
NEXT_PUBLIC_USER_API_URL=http://localhost:5000/api/users
NEXT_PUBLIC_JOB_API_URL=http://localhost:5001/api/jobs
NEXT_PUBLIC_USER_ADMIN_API_URL=http://localhost:5000/api/admin
NEXT_PUBLIC_JOB_ADMIN_API_URL=http://localhost:5001/api/admin
```

CORS is already enabled for `http://localhost:3000`.

---

## Authentication

### Default local admin

```json
{
  "email": "admin@jobportal.com",
  "password": "Admin@12345"
}
```

This seeded account has `role: "superadmin"`.

### Token usage

Login returns a JWT. Store it separately from the normal user token, for example `admin_auth_token`.

Send it on every protected request:

```http
Authorization: Bearer <admin_token>
Content-Type: application/json
```

Do not reuse the normal user token. User tokens are rejected by admin routes.

### Roles

| Role | Access |
|---|---|
| `admin` | Dashboard, users, jobs, categories, applications, employers |
| `superadmin` | Everything `admin` can do, plus admin account management |

### Common auth errors

```json
{ "message": "Unauthorized: No token provided" }
```

Status: `401`

```json
{ "message": "Unauthorized: Invalid token" }
```

Status: `401`

```json
{ "message": "Forbidden: Admin access required" }
```

Status: `403`

```json
{ "message": "Forbidden: Superadmin access required" }
```

Status: `403`

```json
{ "message": "Admin account is inactive" }
```

Status: `403`

### Common list query params

Most list endpoints accept:

| Param | Type | Default | Notes |
|---|---|---|---|
| `page` | number | `1` | Positive integer |
| `limit` | number | `10` | Between 1 and 100 |
| `search` | string | | Case-insensitive search |

Invalid pagination returns:

```json
{
  "success": false,
  "message": "Page must be a positive integer and limit must be between 1 and 100"
}
```

Status: `400`

---

## Frontend page mapping

| Admin page | APIs to call |
|---|---|
| Login | `POST /api/admin/login` on user service |
| Overview | `GET /api/admin/dashboard` on both services |
| Users table | `GET /api/admin/users` |
| User actions | get, create, update, status, password reset, delete, resume |
| Jobs table | `GET /api/admin/jobs` |
| Job actions | get, create, update, status, delete |
| Applications table | `GET /api/admin/applications` |
| Application actions | get, status update, resume download, delete |
| Categories | `GET/POST/PATCH/DELETE /api/admin/categories` |
| Job create form employer picker | `GET /api/admin/employers` |
| Sign out | `POST /api/admin/logout`, then clear stored admin token |

Overview cards:

- Total jobs → job dashboard `data.totalJobs`
- Registered users → user dashboard `data.totalUsers`
- Applications → job dashboard `data.totalApplications`
- Pending review → job dashboard `data.pendingReview`
- Recent jobs → job dashboard `data.recentJobs`
- New users → user dashboard `data.recentUsers`

---

## 1. Auth and profile

### POST `/api/admin/login`

Service: user service  
Auth: none

Payload:

```json
{
  "email": "admin@jobportal.com",
  "password": "Admin@12345"
}
```

Success `200`:

```json
{
  "message": "Login successful",
  "token": "<jwt>",
  "admin": {
    "adminId": "6b1c33d08ba3569fe88ddbfc",
    "userName": "Admin",
    "email": "admin@jobportal.com",
    "role": "superadmin",
    "userType": "admin"
  }
}
```

Errors:

```json
{ "message": "Email and password are required" }
```

Status: `400`

```json
{ "message": "Admin not found" }
```

Status: `400`

```json
{ "message": "Invalid password" }
```

Status: `400`

```json
{ "message": "Admin account is inactive" }
```

Status: `403`

---

### POST `/api/admin/logout`

Service: user service  
Auth: admin token  
Payload: none

Success `200`:

```json
{
  "success": true,
  "message": "Logout successful"
}
```

The backend does not invalidate JWTs. The frontend should delete the stored admin token and redirect to `/admin/login`.

---

### GET `/api/admin/details`

Service: user service  
Auth: admin token

Success `200`:

```json
{
  "message": "Admin details fetched successfully!",
  "admin": {
    "_id": "6b1c33d08ba3569fe88ddbfc",
    "userName": "Admin",
    "email": "admin@jobportal.com",
    "role": "superadmin",
    "isActive": true,
    "lastLoginAt": "2026-12-11T17:33:27.635Z",
    "createdAt": "2026-12-11T17:33:04.256Z",
    "updatedAt": "2026-12-11T17:33:27.636Z"
  }
}
```

---

### PATCH `/api/admin/profile`

Service: user service  
Auth: admin token

Payload, one or both fields:

```json
{
  "userName": "Admin",
  "email": "admin@jobportal.com"
}
```

Success `200`:

```json
{
  "message": "Admin profile updated successfully",
  "admin": {
    "_id": "6b1c33d08ba3569fe88ddbfc",
    "userName": "Admin",
    "email": "admin@jobportal.com",
    "role": "superadmin",
    "isActive": true
  }
}
```

Errors:

```json
{ "message": "Provide userName or email to update" }
```

Status: `400`

```json
{ "message": "Email is already in use" }
```

Status: `409`

---

### PATCH `/api/admin/change-password`

Service: user service  
Auth: admin token

Payload:

```json
{
  "currentPassword": "Admin@12345",
  "newPassword": "Admin@67890"
}
```

Success `200`:

```json
{
  "message": "Password changed successfully"
}
```

Errors:

```json
{ "message": "Current password and new password are required" }
```

Status: `400`

```json
{ "message": "New password must be at least 6 characters" }
```

Status: `400`

```json
{ "message": "Current password is incorrect" }
```

Status: `400`

```json
{ "message": "New password must be different from the current password" }
```

Status: `400`

---

## 2. Dashboard

### GET `/api/admin/dashboard`

Service: user service  
Auth: admin token

Success `200`:

```json
{
  "status": "success",
  "message": "User dashboard stats fetched successfully",
  "data": {
    "totalUsers": 5,
    "jobSeekers": 4,
    "employers": 1,
    "activeUsers": 5,
    "inactiveUsers": 0,
    "recentUsers": [
      {
        "_id": "6a36aedfa55c72b9917e683c",
        "userName": "tanny tanny",
        "email": "tannytannima@gmail.com",
        "userType": "job_seeker",
        "createdAt": "2026-06-20T15:16:47.391Z",
        "isActive": true,
        "status": "active"
      }
    ]
  }
}
```

---

### GET `/api/admin/dashboard`

Service: job service  
Auth: admin token

Success `200`:

```json
{
  "status": "success",
  "message": "Job dashboard stats fetched successfully",
  "data": {
    "totalJobs": 5,
    "activeJobs": 5,
    "pendingJobs": 0,
    "inactiveJobs": 0,
    "closedJobs": 0,
    "rejectedJobs": 0,
    "totalApplications": 4,
    "pendingReview": 4,
    "reviewedApplications": 0,
    "shortlistedApplications": 0,
    "rejectedApplications": 0,
    "hiredApplications": 0,
    "totalCategories": 1,
    "activeCategories": 1,
    "recentJobs": [],
    "recentApplications": []
  }
}
```

---

## 3. Admin accounts

These routes require a `superadmin` token.

### GET `/api/admin/admins`

Service: user service  
Auth: superadmin token

Query params:

| Param | Values |
|---|---|
| `page` | number |
| `limit` | number |
| `search` | name or email |
| `role` | `admin` or `superadmin` |
| `isActive` | `true` or `false` |

Success `200`:

```json
{
  "status": "success",
  "message": "Admins fetched successfully",
  "data": {
    "total": 1,
    "page": 1,
    "limit": 10,
    "totalPages": 1,
    "admins": [
      {
        "_id": "6b1c33d08ba3569fe88ddbfc",
        "userName": "Admin",
        "email": "admin@jobportal.com",
        "role": "superadmin",
        "isActive": true,
        "createdAt": "2026-12-11T17:33:04.256Z",
        "updatedAt": "2026-12-11T17:33:27.636Z"
      }
    ]
  }
}
```

---

### POST `/api/admin/admins`

Service: user service  
Auth: superadmin token

Payload:

```json
{
  "userName": "Ops Admin",
  "email": "ops.admin@jobportal.com",
  "password": "Admin@12345",
  "role": "admin"
}
```

`role` is optional and defaults to `admin`. Allowed values: `admin`, `superadmin`.

Success `201`:

```json
{
  "message": "Admin created successfully",
  "admin": {
    "_id": "...",
    "userName": "Ops Admin",
    "email": "ops.admin@jobportal.com",
    "role": "admin",
    "isActive": true,
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

Errors:

```json
{ "message": "userName, email and password are required" }
```

Status: `400`

```json
{ "message": "Admin already exists" }
```

Status: `400`

```json
{ "message": "Password must be at least 6 characters" }
```

Status: `400`

---

### GET `/api/admin/admins/:id`

Service: user service  
Auth: superadmin token

Success `200`:

```json
{
  "message": "Admin details fetched successfully!",
  "admin": {
    "_id": "...",
    "userName": "Ops Admin",
    "email": "ops.admin@jobportal.com",
    "role": "admin",
    "isActive": true
  }
}
```

---

### PATCH `/api/admin/admins/:id`

Service: user service  
Auth: superadmin token

Payload, at least one field:

```json
{
  "userName": "Ops Admin Updated",
  "email": "ops.admin@jobportal.com",
  "role": "admin"
}
```

Success `200`:

```json
{
  "message": "Admin updated successfully",
  "admin": {
    "_id": "...",
    "userName": "Ops Admin Updated",
    "email": "ops.admin@jobportal.com",
    "role": "admin",
    "isActive": true
  }
}
```

---

### PATCH `/api/admin/admins/:id/status`

Service: user service  
Auth: superadmin token

Payload:

```json
{
  "isActive": false
}
```

Success `200`:

```json
{
  "message": "Admin deactivated successfully",
  "admin": {
    "_id": "...",
    "userName": "Ops Admin Updated",
    "email": "ops.admin@jobportal.com",
    "role": "admin",
    "isActive": false
  }
}
```

Use `"isActive": true` to activate. Message becomes `"Admin activated successfully"`.

---

### PATCH `/api/admin/admins/:id/password`

Service: user service  
Auth: superadmin token

Payload:

```json
{
  "newPassword": "Admin@67890"
}
```

Success `200`:

```json
{
  "message": "Admin password reset successfully"
}
```

---

### DELETE `/api/admin/admins/:id`

Service: user service  
Auth: superadmin token

Success `200`:

```json
{
  "message": "Admin deleted successfully"
}
```

The current admin cannot delete their own account. The last active superadmin cannot be deleted, deactivated, or demoted.

---

## 4. Users

### GET `/api/admin/users`

Service: user service  
Auth: admin token

Query params:

| Param | Values |
|---|---|
| `page` | number |
| `limit` | number |
| `search` | name, email, or company name |
| `userType` | `job_seeker` or `employer` |
| `status` | `active` or `inactive` |

Success `200`:

```json
{
  "status": "success",
  "message": "Users fetched successfully",
  "data": {
    "total": 5,
    "page": 1,
    "limit": 10,
    "totalPages": 1,
    "users": [
      {
        "_id": "6a36aedfa55c72b9917e683c",
        "userName": "tanny tanny",
        "email": "tannytannima@gmail.com",
        "userType": "job_seeker",
        "createdAt": "2026-06-20T15:16:47.391Z",
        "about": "I am full stack engineer with 7 years of experiecne",
        "jobCategory": ["IT/Telecommunication"],
        "skills": ["PHP", "Laravel"],
        "profilePicture": "/uploads/profile-pictures/284a8b8c-2dbe-4cc4-b772-7311a3b36d48.png",
        "isActive": true,
        "status": "active"
      }
    ]
  }
}
```

Users table columns map as:

| Column | Field |
|---|---|
| NAME | `userName` |
| EMAIL | `email` |
| ACCOUNT TYPE | `userType` |
| JOINED | `createdAt` |
| STATUS | `status` |
| ACTIONS | view / edit / activate / deactivate / delete |

Profile pictures are served from `http://localhost:5000` + `profilePicture`.

---

### GET `/api/admin/users/:id`

Service: user service  
Auth: admin token

Success `200`:

```json
{
  "message": "User details fetched successfully!",
  "user": {
    "_id": "6a36aedfa55c72b9917e683c",
    "userName": "tanny tanny",
    "email": "tannytannima@gmail.com",
    "userType": "job_seeker",
    "isActive": true,
    "status": "active",
    "resume": {
      "_id": "...",
      "user": "6a36aedfa55c72b9917e683c",
      "file": {
        "originalName": "Application For Senior Software Engineer.pdf",
        "storageName": "684a8c2c-4eb0-4c2c-86a9-b6cf4448dcfa.pdf",
        "mimeType": "application/pdf",
        "size": 501866
      },
      "sections": []
    }
  }
}
```

`resume` is `null` when the user has no uploaded resume.

---

### POST `/api/admin/users`

Service: user service  
Auth: admin token

Job seeker payload:

```json
{
  "userName": "Admin Test User",
  "email": "admintest.user@example.com",
  "password": "Secret123",
  "userType": "job_seeker",
  "about": "Created by admin",
  "skills": ["React"],
  "jobCategory": ["IT/Telecommunication"]
}
```

Employer payload:

```json
{
  "userName": "Acme HR",
  "email": "hr@acme.com",
  "password": "Secret123",
  "userType": "employer",
  "company": {
    "name": "Acme",
    "location": "Dhaka",
    "website": "https://acme.com",
    "description": "Software company",
    "industry": "IT"
  }
}
```

Success `201`:

```json
{
  "message": "User created successfully",
  "user": {
    "_id": "...",
    "userName": "Admin Test User",
    "email": "admintest.user@example.com",
    "userType": "job_seeker",
    "isActive": true,
    "status": "active"
  }
}
```

Errors:

```json
{ "message": "userName, email, password and userType are required" }
```

Status: `400`

```json
{ "message": "User already exists" }
```

Status: `400`

```json
{ "message": "Company information is required for employers" }
```

Status: `400`

---

### PATCH `/api/admin/users/:id`

Service: user service  
Auth: admin token

Payload, at least one field:

```json
{
  "userName": "Updated Name",
  "email": "updated@example.com",
  "userType": "job_seeker",
  "about": "Updated by admin",
  "skills": ["Node.js", "React"],
  "jobCategory": ["IT/Telecommunication"],
  "company": {
    "name": "Acme",
    "location": "Dhaka"
  }
}
```

Success `200`:

```json
{
  "message": "User updated successfully",
  "user": {
    "_id": "...",
    "userName": "Updated Name",
    "email": "updated@example.com",
    "userType": "job_seeker",
    "isActive": true,
    "status": "active"
  }
}
```

---

### PATCH `/api/admin/users/:id/status`

Service: user service  
Auth: admin token

Payload:

```json
{
  "isActive": false
}
```

Success `200`:

```json
{
  "message": "User deactivated successfully",
  "user": {
    "_id": "...",
    "isActive": false,
    "status": "inactive"
  }
}
```

Use `"isActive": true` to activate. Deactivated users cannot log in.

---

### PATCH `/api/admin/users/:id/password`

Service: user service  
Auth: admin token

Payload:

```json
{
  "newPassword": "Secret456"
}
```

Success `200`:

```json
{
  "message": "User password reset successfully"
}
```

---

### DELETE `/api/admin/users/:id`

Service: user service  
Auth: admin token

Success `200`:

```json
{
  "message": "User deleted successfully"
}
```

This also removes the user's resume record/file and profile picture when present.

---

### GET `/api/admin/users/:id/resume`

Service: user service  
Auth: admin token

Success `200`:

```json
{
  "message": "Resume fetched successfully",
  "resume": {
    "_id": "...",
    "user": "...",
    "file": {
      "originalName": "resume.pdf",
      "storageName": "....pdf",
      "mimeType": "application/pdf",
      "size": 501866
    },
    "sections": []
  }
}
```

Missing resume `404`:

```json
{
  "message": "Resume not found"
}
```

---

### GET `/api/admin/users/:id/resume/file`

Service: user service  
Auth: admin token

Success: file download (`Content-Disposition: attachment`).

Fetch this as a blob, not JSON.

---

## 5. Jobs

Job status values:

```text
pending | active | inactive | closed | rejected
```

Job type values:

```text
full-time | part-time | contract | remote | internship | freelance | training
```

Seniority values:

```text
student-level | entry-level | mid-level | senior-level
```

Jobs that are not `active` are hidden from the public job list and public job details.

### GET `/api/admin/jobs`

Service: job service  
Auth: admin token

Query params:

| Param | Values |
|---|---|
| `page` | number |
| `limit` | number |
| `search` | title, description, or location |
| `status` | job status |
| `jobType` | job type |
| `category` | category ObjectId |
| `location` | string |
| `seniorityLevel` | seniority value |

Success `200`:

```json
{
  "status": "success",
  "message": "Jobs fetched successfully",
  "data": {
    "total": 5,
    "page": 1,
    "limit": 10,
    "totalPages": 1,
    "jobs": [
      {
        "_id": "6a4bdbe8bbc237a06fea002a",
        "title": "Manager, Pre- Sales (Redhat, Oracle)",
        "description": "...",
        "vacancy": 3,
        "category": {
          "_id": "69591db5e6dee11984cf7a9a",
          "name": "IT/Telecommunication"
        },
        "location": "Dhaka",
        "salaryRange": "...",
        "jobType": "full-time",
        "status": "active",
        "applicationCount": 1,
        "postedBy": {
          "_id": "68f144765bad1cf8ec54b79d",
          "userId": "68f144762e7b272754b82c30",
          "userName": "Rezwan company",
          "email": "companythree@example.com",
          "userType": "employer",
          "company": {
            "name": "Test company 3"
          }
        },
        "createdAt": "...",
        "updatedAt": "..."
      }
    ]
  }
}
```

Jobs table columns map as:

| Column | Field |
|---|---|
| JOB TITLE | `title` |
| EMPLOYER | `postedBy.company.name` or `postedBy.userName` |
| LOCATION | `location` |
| STATUS | `status` |
| POSTED | `createdAt` |
| ACTIONS | view / edit / status / delete |

---

### GET `/api/admin/jobs/:id`

Service: job service  
Auth: admin token

Success `200`:

```json
{
  "status": "success",
  "message": "Job details found!",
  "data": {
    "_id": "...",
    "title": "Software Engineer",
    "description": "...",
    "vacancy": 4,
    "location": "Dhaka",
    "jobType": "full-time",
    "status": "active",
    "applicationCount": 1,
    "category": {
      "_id": "...",
      "name": "IT/Telecommunication",
      "description": "...",
      "isActive": true
    },
    "postedBy": {},
    "applications": []
  }
}
```

---

### POST `/api/admin/jobs`

Service: job service  
Auth: admin token

Payload:

```json
{
  "title": "Admin Test Job",
  "description": "Temporary job created by admin",
  "vacancy": 2,
  "category": "69591db5e6dee11984cf7a9a",
  "location": "Dhaka",
  "salaryRange": "50k-70k",
  "jobType": "full-time",
  "seniorityLevel": "mid-level",
  "postedBy": "68f144762e7b272754b82c30",
  "applicationDeadline": "2026-12-31",
  "status": "pending"
}
```

Required: `title`, `description`, `vacancy`, `category`, `location`, `jobType`, `postedBy`.

`postedBy` can be the employer user ID or the employer UserCache `_id`. Use `userId` or `_id` from `GET /api/admin/employers`.

`status` defaults to `active`.

Success `201`:

```json
{
  "status": "success",
  "message": "Job posted successfully",
  "data": {
    "_id": "...",
    "title": "Admin Test Job",
    "status": "pending",
    "postedBy": "68f144765bad1cf8ec54b79d"
  }
}
```

---

### PATCH `/api/admin/jobs/:id`

Service: job service  
Auth: admin token

Payload, at least one field:

```json
{
  "title": "Admin Test Job Updated",
  "description": "...",
  "vacancy": 3,
  "category": "69591db5e6dee11984cf7a9a",
  "location": "Dhaka",
  "salaryRange": "50k-70k",
  "jobType": "full-time",
  "seniorityLevel": "mid-level",
  "postedBy": "68f144762e7b272754b82c30",
  "applicationDeadline": "2026-12-31",
  "status": "active"
}
```

Success `200`:

```json
{
  "status": "success",
  "message": "Job updated successfully",
  "data": {
    "_id": "...",
    "title": "Admin Test Job Updated",
    "vacancy": 3
  }
}
```

---

### PATCH `/api/admin/jobs/:id/status`

Service: job service  
Auth: admin token

Payload:

```json
{
  "status": "active"
}
```

Success `200`:

```json
{
  "status": "success",
  "message": "Job status updated successfully",
  "data": {
    "_id": "...",
    "status": "active"
  }
}
```

---

### DELETE `/api/admin/jobs/:id`

Service: job service  
Auth: admin token

Success `200`:

```json
{
  "status": "success",
  "message": "Job deleted successfully"
}
```

This also deletes related applications, application resume files, and saved-job records.

---

## 6. Categories

### GET `/api/admin/categories`

Service: job service  
Auth: admin token

Query params:

| Param | Values |
|---|---|
| `search` | name or description |
| `isActive` | `true` or `false` |

Success `200`:

```json
{
  "status": "success",
  "message": "Job category found",
  "data": [
    {
      "_id": "69591db5e6dee11984cf7a9a",
      "name": "IT/Telecommunication",
      "description": "Information Technology and Telecommunication",
      "isActive": true,
      "createdAt": "2026-01-03T13:46:29.454Z",
      "jobCount": 5
    }
  ]
}
```

---

### GET `/api/admin/categories/:id`

Service: job service  
Auth: admin token

Success `200`:

```json
{
  "status": "success",
  "message": "Job category found",
  "data": {
    "_id": "69591db5e6dee11984cf7a9a",
    "name": "IT/Telecommunication",
    "description": "Information Technology and Telecommunication",
    "isActive": true,
    "jobCount": 5
  }
}
```

---

### POST `/api/admin/categories`

Service: job service  
Auth: admin token

Payload:

```json
{
  "name": "Design",
  "description": "UI/UX and product design roles",
  "isActive": true
}
```

Success `201`:

```json
{
  "status": "success",
  "message": "Job Category created successfully",
  "data": {
    "_id": "...",
    "name": "Design",
    "description": "UI/UX and product design roles",
    "isActive": true
  }
}
```

Duplicate name `409`:

```json
{
  "success": false,
  "message": "Category name already exists"
}
```

---

### PATCH `/api/admin/categories/:id`

Service: job service  
Auth: admin token

Payload, at least one field:

```json
{
  "name": "Design",
  "description": "Updated description",
  "isActive": true
}
```

Success `200`:

```json
{
  "status": "success",
  "message": "Job category updated successfully",
  "data": {
    "_id": "...",
    "name": "Design",
    "description": "Updated description",
    "isActive": true
  }
}
```

---

### PATCH `/api/admin/categories/:id/status`

Service: job service  
Auth: admin token

Payload:

```json
{
  "isActive": false
}
```

Success `200`:

```json
{
  "status": "success",
  "message": "Job category deactivated successfully",
  "data": {
    "_id": "...",
    "isActive": false
  }
}
```

---

### DELETE `/api/admin/categories/:id`

Service: job service  
Auth: admin token

Success `200`:

```json
{
  "status": "success",
  "message": "Job category deleted successfully"
}
```

If jobs still use the category, status `409`:

```json
{
  "success": false,
  "message": "Cannot delete a category that is assigned to existing jobs"
}
```

---

## 7. Applications

Application status values:

```text
pending | reviewed | shortlisted | rejected | hired
```

New applications default to `pending`.

### GET `/api/admin/applications`

Service: job service  
Auth: admin token

Query params:

| Param | Values |
|---|---|
| `page` | number |
| `limit` | number |
| `search` | candidate name, email, phone, or location |
| `status` | application status |
| `job` | job ObjectId |
| `employer` | employer UserCache ObjectId |
| `userId` | applicant user ObjectId |

Success `200`:

```json
{
  "status": "success",
  "message": "Applications fetched successfully",
  "data": {
    "total": 4,
    "page": 1,
    "limit": 10,
    "totalPages": 1,
    "applications": [
      {
        "_id": "6a4be46245b48cace307b838",
        "firstName": "tanny",
        "lastName": "tanny",
        "email": "tannytannima@gmail.com",
        "phone": "0171961999",
        "location": "Dhaka",
        "coverLetter": "This is test",
        "resume": "uploads/resumes/1783358562507-Application_for_software_developer.pdf",
        "resumeUrl": "/uploads/resumes/1783358562507-Application_for_software_developer.pdf",
        "status": "pending",
        "job": {
          "_id": "69591dd1e6dee11984cf7a9d",
          "title": "Software Engineer",
          "location": "Dhaka",
          "jobType": "full-time"
        },
        "employer": {
          "_id": "68f144765bad1cf8ec54b79d",
          "userName": "Rezwan company",
          "email": "companythree@example.com",
          "company": {
            "name": "Test company 3"
          }
        },
        "appliedBy": {
          "userId": "6a36aedfa55c72b9917e683c",
          "userName": "tanny tanny",
          "email": "tannytannima@gmail.com",
          "userType": "job_seeker"
        },
        "createdAt": "2026-07-06T17:22:42.515Z"
      }
    ]
  }
}
```

Applications table columns map as:

| Column | Field |
|---|---|
| CANDIDATE | `firstName` + `lastName` |
| JOB | `job.title` |
| EMPLOYER | `employer.company.name` or `employer.userName` |
| APPLIED | `createdAt` |
| STATUS | `status` |
| ACTIONS | view / status / resume / delete |

Public resume URLs, if used, are `http://localhost:5001` + `resumeUrl`. Prefer the authenticated download endpoint.

---

### GET `/api/admin/applications/:id`

Service: job service  
Auth: admin token

Success `200`:

```json
{
  "status": "success",
  "message": "Application details found!",
  "data": {
    "_id": "6a4be46245b48cace307b838",
    "firstName": "tanny",
    "lastName": "tanny",
    "email": "tannytannima@gmail.com",
    "phone": "0171961999",
    "location": "Dhaka",
    "coverLetter": "This is test",
    "resume": "uploads/resumes/1783358562507-Application_for_software_developer.pdf",
    "resumeUrl": "/uploads/resumes/1783358562507-Application_for_software_developer.pdf",
    "status": "pending",
    "job": {},
    "employer": {},
    "appliedBy": {},
    "userId": "6a36aedfa55c72b9917e683c",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

---

### PATCH `/api/admin/applications/:id/status`

Service: job service  
Auth: admin token

Payload:

```json
{
  "status": "shortlisted"
}
```

Success `200`:

```json
{
  "status": "success",
  "message": "Application status updated successfully",
  "data": {
    "_id": "6a4be46245b48cace307b838",
    "status": "shortlisted"
  }
}
```

---

### GET `/api/admin/applications/:id/resume`

Service: job service  
Auth: admin token

Success: file download.

Fetch this as a blob, not JSON.

---

### DELETE `/api/admin/applications/:id`

Service: job service  
Auth: admin token

Success `200`:

```json
{
  "status": "success",
  "message": "Application deleted successfully"
}
```

---

## 8. Employers

### GET `/api/admin/employers`

Service: job service  
Auth: admin token

Query params: `page`, `limit`, `search`

Success `200`:

```json
{
  "status": "success",
  "message": "Employers fetched successfully",
  "data": {
    "total": 1,
    "page": 1,
    "limit": 10,
    "totalPages": 1,
    "employers": [
      {
        "_id": "68f144765bad1cf8ec54b79d",
        "userId": "68f144762e7b272754b82c30",
        "userName": "Rezwan company",
        "email": "companythree@example.com",
        "userType": "employer",
        "company": {
          "name": "Test company 3",
          "location": "dhaka",
          "website": "https://bdjobs.com/",
          "description": "This is test description",
          "industry": "IT"
        }
      }
    ]
  }
}
```

---

## Endpoint summary

| Method | Endpoint | Service | Auth | Purpose |
|---|---|---|---|---|
| POST | `/api/admin/login` | 5000 | No | Admin login |
| POST | `/api/admin/logout` | 5000 | Admin | Logout |
| GET | `/api/admin/details` | 5000 | Admin | Current admin |
| PATCH | `/api/admin/profile` | 5000 | Admin | Update own profile |
| PATCH | `/api/admin/change-password` | 5000 | Admin | Change own password |
| GET | `/api/admin/dashboard` | 5000 | Admin | User metrics |
| GET | `/api/admin/dashboard` | 5001 | Admin | Job/application metrics |
| GET | `/api/admin/admins` | 5000 | Superadmin | List admins |
| POST | `/api/admin/admins` | 5000 | Superadmin | Create admin |
| GET | `/api/admin/admins/:id` | 5000 | Superadmin | Admin detail |
| PATCH | `/api/admin/admins/:id` | 5000 | Superadmin | Update admin |
| PATCH | `/api/admin/admins/:id/status` | 5000 | Superadmin | Activate/deactivate admin |
| PATCH | `/api/admin/admins/:id/password` | 5000 | Superadmin | Reset admin password |
| DELETE | `/api/admin/admins/:id` | 5000 | Superadmin | Delete admin |
| GET | `/api/admin/users` | 5000 | Admin | List users |
| POST | `/api/admin/users` | 5000 | Admin | Create user |
| GET | `/api/admin/users/:id` | 5000 | Admin | User detail |
| PATCH | `/api/admin/users/:id` | 5000 | Admin | Update user |
| PATCH | `/api/admin/users/:id/status` | 5000 | Admin | Activate/deactivate user |
| PATCH | `/api/admin/users/:id/password` | 5000 | Admin | Reset user password |
| DELETE | `/api/admin/users/:id` | 5000 | Admin | Delete user |
| GET | `/api/admin/users/:id/resume` | 5000 | Admin | User resume metadata |
| GET | `/api/admin/users/:id/resume/file` | 5000 | Admin | Download user resume |
| GET | `/api/admin/jobs` | 5001 | Admin | List jobs |
| POST | `/api/admin/jobs` | 5001 | Admin | Create job |
| GET | `/api/admin/jobs/:id` | 5001 | Admin | Job detail |
| PATCH | `/api/admin/jobs/:id` | 5001 | Admin | Update job |
| PATCH | `/api/admin/jobs/:id/status` | 5001 | Admin | Update job status |
| DELETE | `/api/admin/jobs/:id` | 5001 | Admin | Delete job |
| GET | `/api/admin/categories` | 5001 | Admin | List categories |
| POST | `/api/admin/categories` | 5001 | Admin | Create category |
| GET | `/api/admin/categories/:id` | 5001 | Admin | Category detail |
| PATCH | `/api/admin/categories/:id` | 5001 | Admin | Update category |
| PATCH | `/api/admin/categories/:id/status` | 5001 | Admin | Activate/deactivate category |
| DELETE | `/api/admin/categories/:id` | 5001 | Admin | Delete category |
| GET | `/api/admin/applications` | 5001 | Admin | List applications |
| GET | `/api/admin/applications/:id` | 5001 | Admin | Application detail |
| PATCH | `/api/admin/applications/:id/status` | 5001 | Admin | Update application status |
| GET | `/api/admin/applications/:id/resume` | 5001 | Admin | Download application resume |
| DELETE | `/api/admin/applications/:id` | 5001 | Admin | Delete application |
| GET | `/api/admin/employers` | 5001 | Admin | Employer picker for job create |

---

## Suggested frontend client notes

1. Create a dedicated admin API client. Do not send the user `auth_token`.
2. After login, save `token`, `admin.role`, and `admin.adminId`.
3. Redirect unauthenticated admin pages to `/admin/login`.
4. On `401`, clear the admin token and redirect to login.
5. Hide admin-account management unless `role === "superadmin"`.
6. Call both dashboard endpoints for the overview page.
7. Use query params for table search, filters, and pagination.
8. Download resume endpoints as blobs with the Authorization header.

Example login call:

```ts
const res = await fetch("http://localhost:5000/api/admin/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    email: "admin@jobportal.com",
    password: "Admin@12345",
  }),
});

const data = await res.json();
localStorage.setItem("admin_auth_token", data.token);
```

Example authenticated list call:

```ts
const token = localStorage.getItem("admin_auth_token");

const res = await fetch(
  "http://localhost:5000/api/admin/users?page=1&limit=10&search=tanny&status=active",
  {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  }
);

const data = await res.json();
```
