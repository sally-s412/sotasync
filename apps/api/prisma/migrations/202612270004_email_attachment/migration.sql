-- One PDF attachment per outgoing email (a quotation or a payment request), snapshotted when the email is queued so
-- a later edit of the record cannot change what is sent. Additive, nullable; existing rows are untouched.
ALTER TABLE "EmailMessage" ADD COLUMN "attachmentName" TEXT;
ALTER TABLE "EmailMessage" ADD COLUMN "attachment" BYTEA;
ALTER TABLE "EmailMessage" ADD CONSTRAINT "EmailMessage_attachment_size_check" CHECK ("attachment" IS NULL OR octet_length("attachment") <= 5242880);
