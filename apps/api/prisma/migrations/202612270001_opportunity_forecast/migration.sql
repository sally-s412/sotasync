-- Opportunity forecast: an optional probability override (null = the stage's default) and why a deal was lost.
-- Additive only; existing rows keep null in every new column.
ALTER TABLE "Opportunity" ADD COLUMN "probability" INTEGER;
ALTER TABLE "Opportunity" ADD COLUMN "lostReason" TEXT;
ALTER TABLE "Opportunity" ADD COLUMN "lostNote" TEXT;
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_probability_check" CHECK ("probability" IS NULL OR ("probability" >= 0 AND "probability" <= 100));
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_lostReason_check" CHECK ("lostReason" IS NULL OR "lostReason" IN ('price','competitor','no_budget','no_decision','timing','other'));
