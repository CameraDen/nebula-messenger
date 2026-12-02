ALTER TABLE "Message" ADD COLUMN "bodyEncoding" TEXT NOT NULL DEFAULT 'plain';
CREATE TABLE "MessageBookmark" (
  "userId" TEXT NOT NULL,
  "messageId" INTEGER NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId", "messageId"),
  CONSTRAINT "MessageBookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MessageBookmark_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
