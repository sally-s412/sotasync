-- HRM Lite: departments, employees, attendance (check-in / check-out), leave requests, work-hour settings.
-- Additive only. Tenant isolation by RLS like every business table. Nothing is deleted: employees leave
-- (status), departments are archived, attendance corrections keep the reason and who made them.
-- No location or photo is stored for attendance: only times and the kind of device (web / mobile).

CREATE TABLE "Department" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("tenantId", "id")
);

CREATE TABLE "Employee" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "memberId" TEXT,
  "fullName" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "jobTitle" TEXT,
  "departmentId" TEXT,
  "managerId" TEXT,
  "startDate" DATE,
  "annualLeaveDays" NUMERIC(5,1) NOT NULL DEFAULT 12,
  "status" TEXT NOT NULL DEFAULT 'active',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("tenantId", "id"),
  UNIQUE ("tenantId", "memberId"),
  FOREIGN KEY ("tenantId", "departmentId") REFERENCES "Department"("tenantId", "id"),
  FOREIGN KEY ("tenantId", "managerId") REFERENCES "Employee"("tenantId", "id")
);
CREATE INDEX "Employee_tenant_name_idx" ON "Employee" ("tenantId", "fullName");

CREATE TABLE "AttendanceRecord" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "workDate" DATE NOT NULL,
  "checkInAt" TIMESTAMP(3),
  "checkOutAt" TIMESTAMP(3),
  "checkInDevice" TEXT,
  "checkOutDevice" TEXT,
  "note" TEXT,
  "adjustedById" TEXT,
  "adjustReason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("tenantId", "employeeId", "workDate"),
  FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id")
);
CREATE INDEX "Attendance_tenant_date_idx" ON "AttendanceRecord" ("tenantId", "workDate" DESC);

CREATE TABLE "LeaveRequest" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "halfDay" BOOLEAN NOT NULL DEFAULT false,
  "days" NUMERIC(5,1) NOT NULL,
  "reason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "decidedById" TEXT,
  "decidedAt" TIMESTAMP(3),
  "decisionNote" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id")
);
CREATE INDEX "Leave_tenant_employee_idx" ON "LeaveRequest" ("tenantId", "employeeId", "startDate" DESC);
CREATE INDEX "Leave_tenant_status_idx" ON "LeaveRequest" ("tenantId", "status", "createdAt" DESC);

CREATE TABLE "HrSettings" (
  "tenantId" TEXT PRIMARY KEY,
  "workStart" TEXT NOT NULL DEFAULT '08:30',
  "workEnd" TEXT NOT NULL DEFAULT '17:30',
  "workDays" INTEGER[] NOT NULL DEFAULT ARRAY[1,2,3,4,5],
  "graceMinutes" INTEGER NOT NULL DEFAULT 5,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['Department', 'Employee', 'AttendanceRecord', 'LeaveRequest', 'HrSettings'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING ("tenantId" = current_setting(''app.tenant_id'', true)) WITH CHECK ("tenantId" = current_setting(''app.tenant_id'', true))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO app_rw', t);
  END LOOP;
END $$;
