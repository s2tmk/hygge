DROP TABLE IF EXISTS event_color_assignments;

ALTER TABLE events DROP COLUMN activity_mode;
ALTER TABLE events DROP COLUMN activity_selected_by;
ALTER TABLE events DROP COLUMN activity_selected_at;
