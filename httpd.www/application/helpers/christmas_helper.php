<?php
defined('BASEPATH') OR define('BASEPATH', 'standalone'); // lets tests load this file without CodeIgniter

// Christmas look on the public site (Dec 2026): Santa hat on the logo, bow on the key,
// light snow in the black header. On for 5 days, 24-28 Dec 2026 Oslo time, then it
// switches itself off - nothing has to be uploaded to remove it.
// Used by views/frontend/theme/head.php (christmas.css) and navigation.php (pictures).

if (!function_exists('bf_christmas_on')) {
	function bf_christmas_on($now = null) {
		$oslo = new DateTimeZone('Europe/Oslo');
		$now = $now ? $now : new DateTimeImmutable('now', $oslo);
		return $now >= new DateTimeImmutable('2026-12-24 00:00:00', $oslo)
			&& $now < new DateTimeImmutable('2026-12-29 00:00:00', $oslo);
	}
}
