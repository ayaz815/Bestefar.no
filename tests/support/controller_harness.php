<?php
// Test harness: runs a real website controller outside CodeIgniter with fake
// session / router / database. JSON scenario on stdin, JSON out (also when the
// controller exits early, via the shutdown function).
//   php controller_harness.php <application dir> <action>
//   actions:
//     ajax   {method, admin_login}      -> is the Ajax controller allowed to run that method?
//     shows  {param1, param2, rows}     -> what Home::shows does with those URL segments
//     sporreleker {get}                 -> which category Home::sporreleker asks the catalog for
define('BASEPATH', 'test');
$app = $argv[1];
$action = $argv[2];
$in = json_decode(file_get_contents('php://stdin'), true);
$out = array('status' => 200, 'exited' => false, 'constructed' => false);

register_shutdown_function(function () {
	global $out;
	$out['echo'] = ob_get_level() ? ob_get_clean() : '';
	echo json_encode($out);
});
ob_start();

class Show404 extends Exception {}
function show_404() { throw new Show404('404'); }
function base_url($path = '') { return 'http://test/' . $path; }
function redirect($to) { global $out; $out['redirect'] = $to; throw new Exception('redirect'); }
function set_status_header($code) { global $out; $out['status'] = $code; }

class FakeQuery {
	private $rows;
	function __construct($rows) { $this->rows = $rows; }
	function result_array() { return $this->rows; }
}
class FakeDb {
	public $where = array(), $rows = array();
	function select($c) { return $this; }
	function from($t) { $this->from = $t; return $this; }
	function where($k, $v) { $this->where[] = array($this->from, $k, $v); return $this; }
	function get() { return new FakeQuery($this->rows); }
}
class FakeSession {
	public $data = array();
	function userdata($k) { return isset($this->data[$k]) ? $this->data[$k] : null; }
}
class FakeRouter {
	public $method = 'index';
	function fetch_method() { return $this->method; }
}
class FakeOutput { function set_status_header($code) { set_status_header($code); } }
class FakeLoader {
	public $views = array();
	function library($n) {}
	function model($n) {}
	function view($name, $data = array()) { $this->views[] = array('name' => $name, 'data' => $data); }
}
class FakeAdminModel {
	public $catalog_args = null;
	function get_row_id($t, $id) { return array(); }
	function get_quizzes_catalog($type, $sort, $dir) { $this->catalog_args = array($type, $sort, $dir); return array(); }
}
class FakeInput {
	public $get = array();
	function get($k) { return isset($this->get[$k]) ? $this->get[$k] : null; }
	function is_ajax_request() { return false; }
}
// The real Access_model class, for its constants (CATALOG_TYPES, TOUCH_TYPES); the
// controller's $this->Access_model is the fake below.
if (!class_exists('CI_Model')) { class CI_Model {} }
require_once $app . '/models/Access_model.php';
class FakeAccessModel {
	function enabled() { return false; }
	function is_logged_in() { return false; }
	function annotate_catalog($q) { return $q; }
	function refused_message($r) { return ''; }
}
class CI_Controller {
	public $db, $session, $router, $output, $load, $Admin_model, $input, $Access_model;
	function __construct() {
		global $deps;
		foreach ($deps as $k => $v) { $this->$k = $v; }
	}
}

$deps = array(
	'db' => new FakeDb(), 'session' => new FakeSession(), 'router' => new FakeRouter(),
	'output' => new FakeOutput(), 'load' => new FakeLoader(), 'Admin_model' => new FakeAdminModel(),
	'input' => new FakeInput(), 'Access_model' => new FakeAccessModel(),
);

if ($action === 'ajax') {
	$deps['router']->method = $in['method'];
	if (!empty($in['admin_login'])) { $deps['session']->data['admin_login'] = $in['admin_login']; }
	require $app . '/controllers/Ajax.php';
	$out['exited'] = true; // stays true only if the constructor stops the request
	new Ajax();
	$out['exited'] = false;
	$out['constructed'] = true;
} elseif ($action === 'shows') {
	$deps['db']->rows = $in['rows'];
	require $app . '/controllers/Home.php';
	$home = new Home();
	try {
		$home->shows($in['param1'], $in['param2']);
		$view = end($deps['load']->views);
		$out['view'] = $view['name'];
		$out['param1'] = $view['data']['param1'];
		$out['param2'] = $view['data']['param2'];
	} catch (Show404 $e) {
		$out['status'] = 404;
	}
	$out['where'] = $deps['db']->where;
} elseif ($action === 'sporreleker') {
	$deps['input']->get = isset($in['get']) ? $in['get'] : array();
	require $app . '/controllers/Home.php';
	$home = new Home();
	$home->sporreleker();
	$view = end($deps['load']->views);
	$out['catalog_args'] = $deps['Admin_model']->catalog_args;
	$out['view'] = $view['name'];
	$out['quiz_type'] = $view['data']['quiz_type'];
	$out['touch_types'] = isset($view['data']['touch_types']) ? $view['data']['touch_types'] : null;
}
