ALTER TABLE "User" ADD COLUMN "bio" TEXT NOT NULL DEFAULT '';

CREATE TABLE "UserSettings" (
  "userId" TEXT NOT NULL PRIMARY KEY,
  "theme" TEXT NOT NULL DEFAULT 'dark',
  "compact" BOOLEAN NOT NULL DEFAULT false,
  "enterToSend" BOOLEAN NOT NULL DEFAULT true,
  "showPresence" BOOLEAN NOT NULL DEFAULT true,
  "fontSize" TEXT NOT NULL DEFAULT 'medium',
  CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
