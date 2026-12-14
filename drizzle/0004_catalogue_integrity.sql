ALTER TABLE services ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE courses ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE lessons ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;--> statement-breakpoint
CREATE TABLE catalogue_creation_receipts (
    operation_id TEXT PRIMARY KEY NOT NULL,
    actor_id TEXT NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    parent_id TEXT NOT NULL DEFAULT '',
    record_id TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    created TEXT NOT NULL
);
