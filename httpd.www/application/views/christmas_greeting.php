<?php
// Holiday greeting card, 24-28 Dec 2026 (same days as the Christmas look, helpers/christmas_helper.php).
// A small card in the bottom corner, once a day per browser; it never covers the page.
//   $bf_area = 'site'  (bestefar.no, from theme/script.php): Norwegian, with the first name when logged in
//   $bf_area = 'admin' (admin panel, from admin/theme/script.php): a personal note to Per Olav
$this->load->helper('christmas');
$bf_admin = isset($bf_area) && $bf_area === 'admin';
// The admin login page loads the same admin/theme/script.php: greet only after the login.
if (bf_christmas_on() && (!$bf_admin || $this->session->userdata('admin_login') == '1')) {
	$bf_user = !$bf_admin && $this->session->userdata('user_login') == '1';
	if ($bf_admin) {
		$bf_title = 'Welcome back, Per Olav!';
		$bf_body = 'Thank you for a great year with Bestefar.no. Wishing you and your family a peaceful holiday and a happy new year.';
		$bf_sign = 'Ayaz';
		$bf_who = 'admin';
	} elseif ($bf_user) {
		$bf_title = 'Hei, ' . htmlspecialchars(trim((string) $this->session->userdata('name')), ENT_QUOTES, 'UTF-8') . '!';
		$bf_body = 'Takk for at du bruker Bestefar.no. Vi ønsker deg en fin høytid og et godt nytt år!';
		$bf_sign = '';
		$bf_who = 'u' . (int) $this->session->userdata('users_id');
	} else {
		$bf_title = 'Velkommen til Bestefar.no!';
		$bf_body = 'Vi ønsker deg en fin høytid og et godt nytt år!';
		$bf_sign = '';
		$bf_who = 'gjest';
	}
	$bf_day = (new DateTime('now', new DateTimeZone('Europe/Oslo')))->format('Y-m-d');
?>
<div class="bf-hilsen" id="bf-hilsen" role="status" aria-live="polite" hidden data-key="bf-hilsen-<?php echo $bf_day . '-' . $bf_who; ?>">
	<svg class="bf-hilsen__flake" viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><?php foreach (array(0, 60, 120, 180, 240, 300) as $bf_deg) { ?><path transform="rotate(<?php echo $bf_deg; ?> 12 12)" d="M12 12V2.5M9.4 4.4 12 7l2.6-2.6"/><?php } ?></svg>
	<div class="bf-hilsen__text">
		<p class="bf-hilsen__title"><?php echo $bf_title; ?></p>
		<p class="bf-hilsen__body"><?php echo $bf_body; ?></p>
		<?php if ($bf_sign !== '') { ?><p class="bf-hilsen__sign">&ndash; <?php echo $bf_sign; ?></p><?php } ?>
	</div>
	<button type="button" class="bf-hilsen__close" aria-label="<?php echo $bf_admin ? 'Close' : 'Lukk'; ?>">&times;</button>
</div>
<style>
.bf-hilsen { position: fixed; right: 20px; bottom: 20px; z-index: 99999; box-sizing: border-box; width: 360px; max-width: calc(100vw - 32px);
	display: flex; gap: 14px; align-items: flex-start; padding: 18px 46px 18px 18px; border: 1px solid rgba(255, 194, 0, .55); border-radius: 14px;
	background: linear-gradient(135deg, #1b1b1b, #000); color: #f4f4f4; box-shadow: 0 14px 36px rgba(0, 0, 0, .35); text-align: left;
	opacity: 0; transform: translateY(24px); transition: opacity .5s ease, transform .5s ease; }
.bf-hilsen[hidden] { display: none; }
.bf-hilsen--in { opacity: 1; transform: none; }
.bf-hilsen__flake { flex: 0 0 auto; margin-top: 2px; fill: none; stroke: #ffc200; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; animation: bf-hilsen-turn 14s linear infinite; }
.bf-hilsen__text p { margin: 0; padding: 0; }
.bf-hilsen .bf-hilsen__title { color: #ffc200; font-size: 18px; font-weight: 700; line-height: 1.3; margin-bottom: 4px; }
.bf-hilsen .bf-hilsen__body { font-size: 15px; line-height: 1.45; color: #f4f4f4; }
.bf-hilsen .bf-hilsen__sign { font-size: 15px; font-style: italic; color: #ffc200; margin-top: 6px; }
.bf-hilsen__close { position: absolute; top: 4px; right: 4px; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%;
	background: transparent; color: #bbb; font-size: 26px; line-height: 40px; cursor: pointer; }
.bf-hilsen__close:hover, .bf-hilsen__close:focus-visible { color: #ffc200; background: rgba(255, 255, 255, .08); outline: none; }
@keyframes bf-hilsen-turn { to { transform: rotate(360deg); } }
@media (max-width: 600px) { .bf-hilsen { left: 16px; right: 16px; bottom: 16px; width: auto; max-width: none; } }
@media (prefers-reduced-motion: reduce) { .bf-hilsen { transition: none; } .bf-hilsen__flake { animation: none; } }
</style>
<script>
(function () {
	var card = document.getElementById('bf-hilsen');
	if (!card) return;
	var key = card.getAttribute('data-key');
	try { if (localStorage.getItem(key) === '1') { card.parentNode.removeChild(card); return; } } catch (e) {}
	function close() {
		card.classList.remove('bf-hilsen--in');
		setTimeout(function () { if (card.parentNode) card.parentNode.removeChild(card); }, 500);
	}
	card.querySelector('.bf-hilsen__close').addEventListener('click', close);
	setTimeout(function () {
		try { localStorage.setItem(key, '1'); } catch (e) {} // once a day; this greeting is the only one shown today
		card.hidden = false;
		card.offsetWidth; // start the slide-in from the hidden position
		card.classList.add('bf-hilsen--in');
		setTimeout(close, 20000);
	}, 800);
})();
</script>
<?php } ?>
