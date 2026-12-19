<?php
// Test harness: runs Order_model and the shared mailer (Admin_model::send_site_email)
// outside CodeIgniter with fake session / database / e-mail. JSON scenario on stdin, JSON out.
//   php order_harness.php <application dir> <action>
//   actions: place, customer, for_customer, mail, admin_login, admin_profile
define('BASEPATH', 'test');
$app = $argv[1];
$action = $argv[2];
$in = json_decode(file_get_contents('php://stdin'), true);
// The mailer writes failed sends to APPPATH/logs: a temp folder given by the test.
define('APPPATH', isset($in['apppath']) ? rtrim($in['apppath'], '/') . '/' : sys_get_temp_dir() . '/');
$logged = array();

function base_url($path = '') { return 'https://bestefar.no/' . $path; }
function log_message($level, $msg) { global $logged; $logged[] = $level . ': ' . $msg; }
function show_error($msg) { throw new Exception('show_error: ' . $msg); }

class FakeQuery {
	private $rows;
	function __construct($rows) { $this->rows = array_values($rows); }
	function row_array() { return $this->rows ? $this->rows[0] : null; }
	function row() { return $this->rows ? (object) $this->rows[0] : null; }
	function num_rows() { return count($this->rows); }
	function result_array() { return $this->rows; }
	function result() { return array_map(function ($r) { return (object) $r; }, $this->rows); }
}
class FakeDb {
	public $tables, $inserts = array(), $updates = array(), $order = null, $pending = array(), $from = null;
	function __construct($tables) { $this->tables = $tables; }
	function where($k, $v) { $this->pending[$k] = $v; return $this; }
	// Query-builder style used by older code: from()->where()->get().
	function from($table) { $this->from = $table; return $this; }
	function get() { $q = $this->get_where($this->from, $this->pending); $this->pending = array(); return $q; }
	function update($table, $data) { $this->updates[] = array('table' => $table, 'where' => $this->pending, 'data' => $data); $this->pending = array(); return true; }
	// Only used for SHOW COLUMNS: the scenario's "columns" rows.
	function query($sql) { global $in; return new FakeQuery(isset($in['columns']) ? $in['columns'] : array()); }
	function select($cols = "*") { return $this; }
	function order_by($col, $dir) { $this->order = array($col, $dir); return $this; }
	function get_where($table, $cond) {
		$rows = array_filter(isset($this->tables[$table]) ? $this->tables[$table] : array(), function ($r) use ($cond) {
			foreach ($cond as $k => $v) { if ((string) $r[$k] !== (string) $v) return false; }
			return true;
		});
		if ($this->order) {
			list($col, $dir) = $this->order;
			usort($rows, function ($a, $b) use ($col, $dir) { return strcmp($a[$col], $b[$col]) * ($dir === 'DESC' ? -1 : 1); });
			$this->order = null;
		}
		return new FakeQuery($rows);
	}
	function insert($table, $data) { $this->inserts[] = array('table' => $table, 'data' => $data); return true; }
	function table_exists($table) { return isset($this->tables[$table]); }
}
class FakeEmail {
	// $fail: every send fails; $fail_protocols: sends with these protocols fail (e.g. only 'smtp').
	public $sent = array(), $fail = false, $fail_protocols = array(), $current = array(), $loads = 0;
	public $protocol = 'smtp', $smtp_pass = 'Pw-secret1', $protocols_tried = array(), $display_at_send = array();
	function initialize($config) { foreach ($config as $k => $v) $this->$k = $v; $this->clear(); }
	function clear() { $this->current = array(); }
	function from($a, $n) { $this->current['from'] = $a; }
	function to($to) { $this->current['to'] = $to; }
	function subject($s) { $this->current['subject'] = $s; }
	function message($m) { $this->current['message'] = $m; }
	function send($auto_clear = TRUE) {
		$this->protocols_tried[] = $this->protocol;
		$this->display_at_send[] = ini_get('display_errors'); // a real failed send warns here
		if ($this->fail || in_array($this->protocol, $this->fail_protocols, true)) return false;
		$this->sent[] = $this->current + array('protocol' => $this->protocol);
		return true;
	}
	// Like CodeIgniter's debugger: may echo what was sent, so the test can check the password is hidden.
	function print_debugger($include = array()) { return $this->protocol . ' refused<br />AUTH ' . base64_encode($this->smtp_pass) . ' ' . $this->smtp_pass; }
}
class FakeLoader {
	function database() {}
	function helper($name) { global $app; if ($name === 'date') return; require_once $app . '/helpers/' . $name . '_helper.php'; }
	function library($name, $config = null) { CI_Model::$deps['email']->loads++; }
	function model($name) {}
}
class FakeOutput { function set_header($h) {} }
class FakeSession {
	public $data;
	function userdata($k) { return isset($this->data[$k]) ? $this->data[$k] : null; }
	function set_userdata($k, $v) { $this->data[$k] = $v; }
}
class FakeInput {
	public $data;
	function post($k = null) { return $k === null ? $this->data : (isset($this->data[$k]) ? $this->data[$k] : null); }
}
class CI_Model {
	public static $deps;
	function __construct() {}
	function __get($k) { return self::$deps[$k]; }
}
class Access_model {
	const QUIZ_TYPES = array('AudioQuiz' => 'audio', 'VanligQuiz' => 'plain', 'BildeQuiz' => 'image', 'BilderMusikk' => 'imagemusic');
	const CATALOG_TYPES = array('AudioQuiz', 'VanligQuiz', 'BildeQuiz');
}

ini_set('display_errors', '1'); // like the site (index.php, development)
$db = new FakeDb(isset($in['tables']) ? $in['tables'] : array());
$email = new FakeEmail(); $email->fail = !empty($in['mail_fails']);
if (!empty($in['smtp_fails'])) $email->fail_protocols = array('smtp');
$session = new FakeSession(); $session->data = isset($in['session']) ? $in['session'] : array();
$input = new FakeInput(); $input->data = isset($in['post']) ? $in['post'] : array();
CI_Model::$deps = array('input' => $input, 'db' => $db, 'load' => new FakeLoader(), 'session' => $session, 'email' => $email, 'output' => new FakeOutput());

// The real Admin_model, with the catalog read from the scenario instead of the quiz API.
require $app . '/models/Admin_model.php';
class TestAdminModel extends Admin_model {
	function get_quizzes_catalog($quiz_type = '', $sort = '', $dir = 'desc') { global $in, $catalog_args; $catalog_args = func_get_args(); return isset($in['catalog']) ? $in['catalog'] : array(); }
}
$admin = new TestAdminModel();
CI_Model::$deps['Admin_model'] = $admin;

require $app . '/models/Order_model.php';
$orders = new Order_model();

$out = array();
try {
	if ($action === 'place') {
		$choices = $orders->show_choices();
		$out['choices'] = $choices;
		$out['catalog_args'] = $catalog_args;
		$out['result'] = $orders->place($in['customer'], $in['post'], $choices);
	} elseif ($action === 'customer') {
		$out['customer'] = $orders->current_customer();
	} elseif ($action === 'for_customer') {
		$out['orders'] = $orders->for_customer($in['users_id']);
	} elseif ($action === 'mail') {
		$out['result'] = $admin->send_site_email($in['to'], $in['subject'], $in['html']);
	} elseif ($action === 'admin_login') {
		$row = $admin->admin_login_varify();
		$out['result'] = $row ? (array) $row : false;
	} elseif ($action === 'admin_profile') {
		$admin->update_admin_profile();
	}
} catch (Exception $ex) {
	$out['exception'] = $ex->getMessage();
}
$out['inserts'] = $db->inserts;
$out['updates'] = $db->updates;
$out['sent'] = $email->sent;
$out['protocols_tried'] = $email->protocols_tried;
$out['protocol_after'] = $email->protocol;
$out['display_at_send'] = $email->display_at_send;
$out['display_after'] = ini_get('display_errors');
$out['library_loads'] = $email->loads;
$out['logged'] = $logged;
echo json_encode($out);
