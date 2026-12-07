-- Vanlig Quiz (PlainQuiz, client 3 Dec 2026): the 4th "Allow to open" tick, and picked
-- shows (user_show_grants) may be a Vanlig Quiz. Run once, after a database backup and
-- after 2026-11-04_access_control_up.sql. A second run stops at "Duplicate column name".
ALTER TABLE `users`
  ADD COLUMN `allow_plain` tinyint(1) NOT NULL DEFAULT 0 AFTER `allow_imagemusic`;
ALTER TABLE `user_show_grants`
  MODIFY `quiz_type` enum('audio','image','imagemusic','plain') NOT NULL;
