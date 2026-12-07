-- Rolls back 2026-12-07_plain_quiz_up.sql. Deletes the Vanlig Quiz tick and any picked
-- Vanlig Quiz shows (the enum cannot shrink while such rows exist). Back up first.
DELETE FROM `user_show_grants` WHERE `quiz_type` = 'plain';
ALTER TABLE `user_show_grants`
  MODIFY `quiz_type` enum('audio','image','imagemusic') NOT NULL;
ALTER TABLE `users` DROP COLUMN `allow_plain`;
