ALTER TABLE "MessageReceipt"
ADD COLUMN "viewedAt" TIMESTAMP(3);

ALTER TABLE "MessageAttachment"
ADD COLUMN "viewOnce" BOOLEAN NOT NULL DEFAULT false;
