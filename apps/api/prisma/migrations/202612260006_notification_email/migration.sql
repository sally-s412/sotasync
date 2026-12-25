-- Email notifications: each member can turn them off. On by default; a member with no row keeps the default.
-- Additive only.
ALTER TABLE "NotificationState" ADD COLUMN "emailEnabled" BOOLEAN NOT NULL DEFAULT true;
-- Notification emails about leave requests live in the same outbox: widen the allowed related-record types.
-- (Widening only; every existing row still satisfies the new check.)
ALTER TABLE "EmailMessage" DROP CONSTRAINT IF EXISTS "EmailMessage_entityType_check";
ALTER TABLE "EmailMessage" ADD CONSTRAINT "EmailMessage_entityType_check" CHECK ("entityType" IN ('customer','ticket','quotation','invoice','leave-request'));
