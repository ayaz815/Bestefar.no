<?php
// Test harness for the Christmas look (Dec 2026), outside CodeIgniter.
//   php christmas_harness.php <application dir> at <ISO time>       -> "1"/"0" from the real bf_christmas_on()
//   php christmas_harness.php <application dir> now                 -> "true"/"false", real clock
//   php christmas_harness.php <application dir> view <head|navigation> <on|off>
//        renders theme/<view>.php with the look forced on or off
//   php christmas_harness.php <application dir> greeting <site|admin> <on|off> '<session JSON>'
//        renders views/christmas_greeting.php (holiday card) with that login session
define('BASEPATH', 'test');
$app = rtrim($argv[1], '/');
date_default_timezone_set('America/Los_Angeles'); // as config.php on the live site

if ($argv[2] === 'at' || $argv[2] === 'now') {
	require $app . '/helpers/christmas_helper.php';
	echo $argv[2] === 'at'
		? (bf_christmas_on(new DateTimeImmutable($argv[3])) ? '1' : '0')
		: var_export(bf_christmas_on(), true);
	exit;
}

$GLOBALS['bf_force'] = $argv[4] === 'on'; // view <name> <on|off> and greeting <area> <on|off>
// Defined before the helper loads, so the helper's own (function_exists guard) is skipped.
// Inside an if: a top-level function would exist from the start, also in the "at" mode above.
if (true) { function bf_christmas_on($now = null) { return $GLOBALS['bf_force']; } }
function base_url($path = '') { return 'https://bestefar.no/' . ltrim($path, '/'); }

class FakeResult { function result_array() { return array(); } function num_rows() { return 0; } function row() { return null; } }
class FakeModel { function get_tc() { return 'Navn'; } function __call($m, $a) { return new FakeResult(); } }
class FakeSession {
	public $data;
	function __construct($data) { $this->data = $data; }
	function userdata($k) { return isset($this->data[$k]) ? $this->data[$k] : null; }
}
class FakeLoader {
	public $app;
	function helper($name) { require_once $this->app . '/helpers/' . $name . '_helper.php'; }
}
class ViewContext {
	public $load;
	public $Admin_model;
	public $session;
	function __construct($app, $session = array()) { $this->load = new FakeLoader(); $this->load->app = $app; $this->Admin_model = new FakeModel(); $this->session = new FakeSession($session); }
	function render($file, $vars = array()) { extract($vars); ob_start(); include $file; return ob_get_clean(); }
}
if ($argv[2] === 'greeting') {
	$ctx = new ViewContext($app, json_decode(isset($argv[5]) ? $argv[5] : '{}', true));
	echo $ctx->render($app . '/views/christmas_greeting.php', array('bf_area' => $argv[3]));
	exit;
}
echo (new ViewContext($app))->render($app . '/views/frontend/theme/' . $argv[3] . '.php');
