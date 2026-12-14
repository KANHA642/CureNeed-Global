ALTER TABLE requests ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE projects ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE users ADD COLUMN role_revision INTEGER NOT NULL DEFAULT 0;
