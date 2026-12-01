ALTER TABLE "Conversation" ADD COLUMN "title" TEXT;
ALTER TABLE "Message" ADD COLUMN "format" TEXT NOT NULL DEFAULT 'plain';
