CREATE TRIGGER IF NOT EXISTS album_photos_max_ten
BEFORE INSERT ON media_objects
WHEN NEW.kind = 'album' AND (
  SELECT COUNT(*) FROM media_objects
  WHERE event_id = NEW.event_id
    AND owner_user_id = NEW.owner_user_id
    AND kind = 'album'
    AND deletion_status = 'active'
) >= 10
BEGIN
  SELECT RAISE(ABORT, 'album_photo_limit');
END;
