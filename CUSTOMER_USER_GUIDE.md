# TimeOS Web Application — Customer Operations & Workflow Guide

**Welcome to TimeOS.** This guide walks company administrators, HR managers, branch supervisors, and employees through every stage of running daily workforce attendance, worker ID compliance, shift scheduling, leave management, and payroll preparation on the TimeOS web application.

---

## 1. End-to-End Customer Workflow Overview

```mermaid
flowchart LR
    A["1. Workspace Provisioned & Sign In (/login)"] --> B["2. Setup Company, Branches, Geofences & Team (/settings)"]
    B --> C["3. Register Biometric Devices (/devices) or Enable Mobile PWA (/mobile)"]
    C --> D["4. Onboard Workers & Store ID PDFs (/employees)"]
    D --> E["5. Create Rule Policies, Shifts & Rosters (/shifts, /leave-overtime)"]
    E --> F["6. Monitor Live Punches & Approve Exceptions (/live-attendance, /attendance-records)"]
    F --> G["7. Employee Self-Service (/self-service, /mobile)"]
    F --> H["8. Monthly Payroll Prep & Reports (/payroll, /reports)"]
    D --> I["Document Expiry Alerts & AI Insights (/intelligence)"]
```

---

## 2. User Roles & Quick Navigation Tips

| Role | Primary Pages Used | Key Responsibilities |
| :--- | :--- | :--- |
| **Company Admin** | `/settings`, `/devices`, `/employees`, `/shifts`, `/leave-overtime`, `/payroll`, `/reports`, `/integrations` | Full organization configuration, branch setup, device provisioning, user invitations, payroll lock, subscription visibility |
| **Branch Admin / Supervisor** | `/dashboard`, `/live-attendance`, `/attendance-records`, `/shifts`, `/leave-overtime`, `/employees` | Daily attendance monitoring, missed-punch corrections, shift rosters, local approvals (scoped to assigned branches) |
| **HR Manager** | `/employees`, `/leave-overtime`, `/attendance-records`, `/payroll`, `/reports`, `/intelligence` | Worker onboarding, National ID/Passport PDF vault, leave accruals, overtime verification, document expiry tracking, payroll exports |
| **Employee / Worker** | `/self-service`, `/mobile` | Clock IN/OUT via Mobile PWA or biometric terminal, view personal timesheets & shifts, apply leave/OT, raise disputes, view own ID PDFs |

### Navigation Shortcuts Built Into Every Page
- **Company & Branch Filter (Top Header):** Switch active workspace or filter views to **All Accessible Branches** or a single branch.
- **Quick Search (`Cmd + K` / `Ctrl + K`):** Jump directly to any screen (for example type `employees`, `payroll`, `mobile`, or `reports`).
- **Light / Dark Theme Switcher:** Toggle theme preference from the top bar or **Settings -> Profile & Appearance**.

---

## 3. Step-by-Step Setup & Operational Workflow

### Step 1: First-Time Sign-In & Team Access
> **Important:** New company workspaces are provisioned exclusively by TimeOS Platform Administration. Self-service workspace registration is disabled for security.

1. **Primary Company Admin Sign-In (`/login`)**
   - Open `/login`, enter your **Work Email** and **Password** (provided by TimeOS Platform Administration, or set via your welcome password-reset email).
   - Optionally enter your **Organization Slug** to jump straight into a specific workspace if you belong to multiple companies.
   - If you forget your password later, switch to the **Reset** tab on `/login`, enter your email, and follow the link sent to `/reset-password`.
2. **Inviting Managers, HR & Employees (`/settings` -> `Team & Invitations`)**
   - Once signed in, open **Settings -> Team & Invitations**.
   - Under **Invite Team Member**, enter the user's email and choose their role (`company_admin`, `branch_admin`, `hr_manager`, `department_manager`, `employee`, `approver`, `auditor`).
   - Send them the single-use invite token / link (`/accept-invite`). They sign in on `/login`, open `/accept-invite` (or click **Have an Invite?** on `/login`), and paste the token to join your organization.

> **Subscription Period Note:** Your workspace remains active throughout your assigned subscription period. If your subscription period expires without renewal, access is automatically paused until renewed by platform administration. Company admins can check plan quotas anytime in **Settings -> Subscription & Support**.

---

### Step 2: Configure Company Structure, Branches & Sites (`/settings`)
Do this first so every employee, biometric terminal, and shift attaches to the right timezone and site.

1. Open **Settings -> Organization & Structure**:
   - **Organization Settings:** Verify your default **Timezone** (e.g., `Asia/Riyadh`), **Time Format** (`12h` or `24h`), and log **Retention Days**.
   - **Branches:** Add each office, warehouse, or site along with its accurate IANA timezone (crucial for overnight shifts and DST).
   - **Locations:** Add checkpoints/geofences under each branch (enter latitude, longitude, and allowed radius in meters if your team uses Mobile PWA geofenced clock-ins).
   - **Departments & Cost Centers:** Create functional departments and accounting cost centers for filtered reports and payroll grouping.
2. *(Optional)* **Support Access (`/settings` -> `Subscription & Support`):** TimeOS platform engineers cannot inspect or change your company settings unless you explicitly create a time-bounded **Platform Support Access Grant** (`config_read`, `config_write`, or `diagnostics_readonly`).

---

### Step 3: Set Up Time Capture (Biometric Devices & Mobile PWA)

#### Option A: Biometric Terminals (`/devices`)
1. Open **Devices**.
2. Review the **Supported Device Compatibility Matrix** (ZKTeco ADMS PUSH models or TCP site connectors).
3. Click to open **Register Biometric Terminal**, enter the terminal's hardware **Serial Number**, **Name**, **Model**, and assigned **Branch**.
4. Copy the generated per-device credentials into your terminal / gateway setup so heartbeats (`ADMS Gateway`) appear online and punches stream cleanly.
5. Click any terminal row to rotate credentials, inspect heartbeat diagnostics, or queue remote ADMS commands.

#### Option B: Mobile Attendance & Geofencing PWA (`/mobile`)
1. **Admin Site Setup (`/mobile` -> `Sites & Privacy` tab):**
   - Verify authorized GPS geofence locations and employee location assignments, plus coordinate privacy/masking settings.
2. **Employee Usage (`/mobile` -> `Clock IN / OUT`):**
   - Workers open `/mobile` on their phone (installable as a PWA on iOS/Android).
   - Allow GPS location permission when prompted and tap **Clock IN** or **Clock OUT**.
   - **Offline Support:** If internet drops at a remote site, punches are safely stored locally in the **Offline IndexedDB Queue** with their original client timestamp and automatically synced once connectivity returns.

---

### Step 4: Onboard Workers & Store Worker ID PDFs (`/employees`)

1. **Add Workers One-by-One (`Employees` -> `Add Employee`)**
   - Fill in `Employee Code` (matching biometric device user PIN/ID if using ZKTeco terminals), Name, Branch, Department, Position Title, Reporting Manager, Timezone, and Hire Date.
   - *(Optional Onboarding Attachment)* Under **Worker ID Document (Optional PDF)** in the same dialog, select `ID Type` (`National ID / Passport`, `Iqama / Residency`, `Passport`, or `Work Permit`), enter `ID Number` and `ID Expiry`, and attach the worker's `.pdf` scan.
2. **Bulk Onboarding (`Employees` -> `Bulk Import`)**
   - Download the CSV template (`Download Template`), populate your staff roster in Excel (`.xlsx`) or CSV (`.csv`), run **Dry-Run Preview** to validate every row without errors, then click **Commit Import**.
3. **Collect, Store, View & Track Worker ID PDFs (`Docs` button on each worker row)**
   - Click **Docs** on any worker in the directory to open **Employee Documents**.
   - To add a new document: select **Category** (`National ID / Passport`, `Iqama / Residency`, `Passport`, `Work Permit`, `Employment Contract`), enter **Document Title**, **Reference / ID Number**, **Issued** & **Expires** dates, attach a `.pdf` file via **Attach PDF Document**, and click **Save Document**.
   - On any existing document row, you can:
     - Click **Upload PDF** / **Replace PDF** to attach or update the `.pdf` file in private cloud storage.
     - Click **View PDF** to inspect the stored document immediately inside the built-in viewer.
     - Click the **Download** icon to save a local `.pdf` copy.
   - Documents automatically compute expiry badges (`valid`, `expiring_soon` within 30 days, `expired`).

---

### Step 5: Configure Shift Policies, Rosters, Leave & Holidays

1. **Shifts & Work Policies (`/shifts`)**
   - **Rule Engine Policies tab:** Create **Attendance Rule Sets** (`fixed`, `flexible`, `split`, `rotational`) with scheduled start/end times, overnight rules, grace periods, breaks, and rounding rules.
   - **Shifts & Roster tab:** Create reusable **Shift Templates**, define multi-day **Rotational Shift Patterns**, or run **Bulk Assign Crew Roster** across multiple employees and dates at once.
   - **Shift Swaps tab:** Approve or reject manager/employee shift swap requests cleanly with immutable roster history.
2. **Leave, Overtime & Holidays (`/leave-overtime`)**
   - **Leave & Accruals tab:** Seed or create custom **Leave Types** (`Annual`, `Sick`, `Emergency`, `Unpaid`), then run **Execute Leave Accrual** (`Annual Grant` or `Monthly Accrual`) to credit employee balances. Review incoming leave requests.
   - **Overtime & Variance tab:** Define weekday/weekend/holiday **Overtime Rules**, pre-approve overtime requests, and reconcile approved vs. calculated overtime minutes.
   - **Holidays & Notices tab:** Add **Public / Company Holidays** (scoped globally, by branch, or by employee) and publish **Workforce Announcements** to employee portals.

---

### Step 6: Daily Attendance Tracking, Exceptions & Corrections

1. **Real-Time Punches (`/live-attendance`)**
   - Watch incoming biometric terminal and mobile punches in chronological order under **Real-Time Event Feed**. Filter by device, source, or branch.
2. **Calculated Daily Attendance (`/attendance-records`)**
   - **Daily Summaries tab:** Inspect calculated check-in, check-out, local offsets, net worked hours, late minutes, early departure, and overtime per employee per day.
   - **Exceptions tab:** Quickly resolve `missing_in`, `missing_out`, or rapid duplicate alerts (including quick-waive actions where authorized).
   - **Corrections tab:** Record auditable HR adjustments (such as reclassifying a punch direction or adding a missed check-out) **without** overwriting raw immutable punch records.
   - **Recalculate Attendance Period:** Run whenever shift assignments, holidays, or rule sets change retroactively so summaries update cleanly.

---

### Step 7: Employee Self-Service Portal (`/self-service`)
Give workers direct access to reduce manual HR inquiries:
- **Timesheet & Shifts tab:** View monthly net hours, present/late summary, daily calculated logs, and upcoming assigned shifts.
- **Leave & Requests tab:** Check personal leave balances and submit **Apply Leave**, **Request OT**, or **Raise Dispute** requests and track approval status.
- **My IDs & Docs tab:** View and download copies of their own HR-stored National ID, Passport, Iqama, or Work Permit PDFs (**View PDF** / **Download**).
- **Notices & Holidays tab:** Read company/branch announcements and upcoming holidays.

> **Prerequisite:** For an employee user to see personal timesheets, leave balances, and **My IDs & Docs**, make sure their invited user account (`Team & Invitations`) is linked to their employee record (`employeeId`).

---

### Step 8: Month-End Payroll Prep, Analytics, Document Alerts & Reports

1. **Payroll Preparation (`/payroll`)**
   - Configure **Payroll Preparation Policy Rules** (multipliers, deductions, inclusion of approved adjustments).
   - Click to create a period under **Pay Periods** (company-wide or scoped by branch).
   - Click **Calculate** to aggregate payable days, absences, paid/unpaid leave, overtime, and HR adjustments.
   - Review line items, export payroll summaries, and **Lock** the period when finalized to prevent retroactive edits.
2. **Reports & Exports (`/reports`)**
   - Select your date range and branch filter, preview any of the **13 operational & payroll reports** live, optionally generate a deterministic **AI Summary**, and download in **Excel (`.xlsx`)**, **PDF**, or **CSV** (every export records a SHA-256 verification hash in **Generated Export History**).
3. **Workforce Intelligence & Document Expiry (`/intelligence`)**
   - **Analytics & Branches:** Compare branch absenteeism & overtime trends and review shift allocation recommendations.
   - **Anomalies & Alerts:** Review flagged attendance patterns.
   - **Document Expiry:** View upcoming expiring worker IDs/visas across your workforce and trigger **Send Document Reminders**.
   - **AI Assistant:** Ask scoped attendance & absenteeism questions backed by deterministic calculation citations.
4. **Integrations (`/integrations`)**
   - Generate scoped **REST API Keys** (`x-api-key`) for ERP/HRIS sync, register HMAC-SHA256 signed **Webhook Subscriptions**, and manage notification templates & channels.

---

## 4. Quick Operational Checklists

### Day-1 Go-Live Checklist (Company Admin)
- [ ] Sign in to `/login` using provisioned admin credentials and update your profile/timezone in `/settings`.
- [ ] Add all **Branches**, **Locations** (with GPS radius if using mobile clock-in), and **Departments** in `/settings`.
- [ ] Invite HR managers, branch supervisors, and employees under **Team & Invitations** (`/settings`).
- [ ] Register biometric terminals in `/devices` (confirm status shows online) or verify mobile sites in `/mobile`.
- [ ] Import employees and upload their **Worker ID PDFs** (`National ID / Passport`, `Iqama`, `Work Permit`) in `/employees`.
- [ ] Create **Rule Engine Policies**, **Shift Templates**, and assign rosters in `/shifts`.
- [ ] Set **Leave Types**, run initial **Leave Accrual**, and add annual **Holidays** in `/leave-overtime`.

### Daily Routine (HR / Branch Supervisor)
1. Check `/dashboard` and `/live-attendance` for device heartbeats and live check-ins.
2. Review `/attendance-records` -> **Exceptions** to resolve missed punches cleanly.
3. Approve pending leave, overtime, and shift swap requests in `/leave-overtime` and `/shifts`.

### Monthly Closing Routine (HR / Finance)
1. Confirm all attendance exceptions and disputes for the month are resolved in `/attendance-records`.
2. Run **Recalculate Attendance Period** if any late schedule updates occurred.
3. Check `/intelligence` -> **Document Expiry** and renew/replace any expired worker ID PDFs in `/employees`.
4. Open `/payroll` -> **Calculate** the pay period -> verify numbers -> export Excel/PDF reports in `/reports` -> **Lock** the payroll period.

---

## 5. Quick Troubleshooting for Customers

- **Cannot reach service / "Failed to fetch" on Sign-In:** Verify your internet connection, refresh the page, and confirm with your administrator that the API service URL is reachable.
- **Organization suspended / Access blocked:** Your workspace's configured subscription time period has ended or was suspended by TimeOS Platform Administration. Contact your TimeOS vendor/platform administrator to extend/renew your subscription period.
- **Worker sees "No Employee Profile Linked" in Self-Service:** Ask your Company/HR Admin to link that user's organization membership in `/settings` to their employee record in `/employees`.
- **PDF upload rejected:** Ensure the file ends with `.pdf`, is a genuine PDF file (not a renamed `.jpg`/`.png` image), and is `5 MiB` or smaller.
