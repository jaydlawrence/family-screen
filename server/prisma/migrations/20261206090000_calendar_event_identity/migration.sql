BEGIN;

CREATE TABLE "new_CalendarEvent" (
    "publicId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "start" DATETIME NOT NULL,
    "end" DATETIME NOT NULL,
    "isAllDay" BOOLEAN NOT NULL DEFAULT false,
    "location" TEXT,
    "calendarId" TEXT NOT NULL,
    "color" TEXT,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("calendarId", "id")
);

-- Older syncs sent trimmed calendar IDs to Google but cached the raw config.
-- The trim characters match the JavaScript whitespace set used by sync.
INSERT INTO "new_CalendarEvent" (
    "publicId", "id", "title", "description", "start", "end", "isAllDay", "location", "calendarId", "color", "updatedAt"
)
SELECT
    -- Backfill v4 UUIDs without deriving them from provider identifiers.
    lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) ||
        '-4' || substr(hex(randomblob(2)), 2) ||
        '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) ||
        '-' || hex(randomblob(6))),
    "id", "title", "description", "start", "end", "isAllDay", "location",
    trim("calendarId", char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196,
                           8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279)),
    "color", "updatedAt"
FROM "CalendarEvent";

DROP TABLE "CalendarEvent";
ALTER TABLE "new_CalendarEvent" RENAME TO "CalendarEvent";

CREATE UNIQUE INDEX "CalendarEvent_publicId_key" ON "CalendarEvent"("publicId");

COMMIT;
