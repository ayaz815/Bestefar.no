<?php
	class Home extends CI_Controller{
		
		function __construct() {
			parent::__construct();
			//$this->load->model('App_model');
			$this->load->library('session');   
			$this->load->library('upload');
			
	    }
		
		
		public function index(){
		    $this->db->select('visitors');                  // Select all columns
            $this->db->from('visitors');              // Specify the table
            $this->db->order_by('id', 'DESC');        // Order by 'id' in descending order
            $this->db->limit(1);                      // Limit the result to the last record
            $query = $this->db->get(); 
            $visitor_count = $query->row()->visitors;
            
            if($visitor_count > 0){
                $visitor_count+=1;
            }else{
                $visitor_count = 1;
            }
		    $save_data['visitors'] = 1;
		    $this->db->insert('visitors' , $save_data);
		  //  $this->db->where('id' , 1);
// 			$this->db->update('visitors' , $save_data);
			$data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
			//$data['competitions'] 	= $this->Admin_model->get_data_asc('competitions');
			
			$data['page_title'] = 'Home';
			$data['page_name'] = 'home';
			
			$blogsn = $this->Admin_model->get_data_conditions('blogs', ' home_page=1');
// 			echo "<pre>";
// 			print_r($blogsn);
// 			exit;
			if($blogsn->num_rows() > 0){
				$link = base_url().'home/blog_details/'.$blogsn->row()->blogs_id;
				redirect($link , 'refresh');
			}else{
			    
				$this->load->view('frontend/home');
			}
			
// 			$this->load->view('frontend/home');
		}
		
		public function registration_msg($param=''){
			$data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
			$data['response'] = $param;
			$data['page_title'] = 'Home';
			$data['page_name'] = 'registration_msg';
			$this->load->view('frontend/index',$data);
		}

		// The "Spørreleker" catalog: every real quiz from api.bestefar.no,
		// one sortable, filterable list.
		public function sporreleker(){
			$this->load->model('Access_model');
			if($this->Access_model->enabled() && !$this->Access_model->is_logged_in()){
				redirect('login', 'refresh');
			}

			$quiz_type = $this->input->get('type');
			// Crosswords were the "TekstQuiz" category until 10 Dec 2026 (client: "Call it
			// Kryssord all over"); old links and bookmarks still open the right list.
			if($quiz_type === 'TekstQuiz'){
				$quiz_type = 'Kryssord';
			}
			// A held-back category (client 19 Dec 2026: Kryssord, BilderMusikk), from an
			// old link or bookmark, opens the whole list instead.
			if(!in_array($quiz_type, Access_model::CATALOG_TYPES, true)){
				$quiz_type = '';
			}
			$sort      = $this->input->get('sort') ?: 'date';
			$dir       = ($this->input->get('dir') == 'asc') ? 'asc' : 'desc';

			$quizzes = $this->Admin_model->get_quizzes_catalog($quiz_type ?: Access_model::CATALOG_TYPES, $sort, $dir);

			$data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
			$data['quizzes']        = $this->Access_model->annotate_catalog($quizzes);
			$data['access_message'] = $this->Access_model->refused_message($this->input->get('access'));
			$data['quiz_type']      = $quiz_type;
			$data['catalog_types']  = Access_model::CATALOG_TYPES;
			$data['touch_types']    = Access_model::TOUCH_TYPES;
			$data['sort']           = $sort;
			$data['dir']            = $dir;
			$data['page_title']     = 'Spørreleker';
			$data['page_name']      = 'sporreleker';

			// AJAX filter/sort (see sporreleker.js): return just the table
			// markup, no layout - avoids a full page reload (and the
			// resulting scroll/flash "jump") every time the category or
			// sort column changes.
			if($this->input->is_ajax_request()){
				$this->load->view('frontend/sporreleker', $data);
				return;
			}

			$this->load->view('frontend/index', $data);
		}

		// Start/PDF target when access control is on: checks access again, starts a
		// picked show's 3-day clock on first open, then opens the player (or the PDF
		// with ?pdf=1) with a 12-hour play key.
		public function open_quiz($type = '', $quiz_id = ''){
			$this->load->model('Access_model');
			$target = $this->input->get('pdf') ? 'pdf' : 'player';
			$decision = $this->Access_model->open($type, rawurldecode($quiz_id), $target);
			if($decision['allowed']){
				redirect($decision['target_url']);
			}
			if($decision['reason'] == 'login_required'){
				redirect('login', 'refresh');
			}
			redirect('home/sporreleker?access=' . rawurlencode($decision['reason']));
		}

		// Order form "Bestilling" (Module 7): logged-in customers only, always.
		// GET shows the form, POST saves the order, then redirect (no resubmit on reload).
		public function bestilling($status = ''){
			$this->load->model('Order_model');
			$customer = $this->Order_model->current_customer();
			if(!$customer){
				redirect('login', 'refresh');
			}

			$data['show_choices'] = $this->Order_model->show_choices();
			$data['errors'] = array();
			if($this->input->method() === 'post'){
				$result = $this->Order_model->table_ready()
					? $this->Order_model->place($customer, $this->input->post(), $data['show_choices'])
					: array('ok' => false, 'errors' => array('Bestilling er ikke tilgjengelig ennå. Prøv igjen senere.'));
				if($result['ok']){
					redirect('home/bestilling/sendt');
				}
				$data['errors'] = $result['errors'];
			}

			$data['customer']       = $customer;
			$data['posted']         = $this->input->post() ?: array();
			$data['sent']           = ($status === 'sendt');
			$data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
			$data['page_title']     = 'Bestilling';
			$data['page_name']      = 'bestilling';
			$this->load->view('frontend/index', $data);
		}

    	public function blogs($param1 = '', $param2 = '') {
    	    $users_id = isset($_SESSION['users_id']) ? $_SESSION['users_id'] : null;
    	    $blog_ids = null;
    	    if($users_id){
    	       $user = $user = $this->Admin_model->get_row_id('users',$users_id);
    	       $blog_ids = json_decode($user->blog_id);
    	    }
    	    
    	    $data['param1'] = $param1;
    	    $data['param2'] = $param2;
    	    $blogsn = $this->Admin_model->get_data_conditions('blogs', ' home_page=1');
    	 
    	    if($blogsn->num_rows() > 0 && $param1 == '' && $param1 == ''){
				$link = base_url().'home/blog_details/'.$blogsn->row()->blogs_id;
				redirect($link , 'refresh');
			}else{
            $data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
            if (isset($_SESSION['users_id'])) {
                $status = "(status='Active' OR status='Draft')";
                } else {
                    $status = "(status='Active')";
                }
            
            $data['category']     = [];
            $data['sub_category'] = [];

            if ($param2 > 0) {

                $param2 = intval($param2);

                $this->db->select('*');
                $this->db->from('categories');
                $this->db->where('categories_id',$param1);
                $data['category'] = $this->db->get()->result_array();

                $this->db->select('*');
                $this->db->from('sub_categories');
                $this->db->where('sub_categories_id',$param2);
                $this->db->where('categories_id',$param1);
                $data['sub_category'] = $this->db->get()->result_array();
               
                $this->db->select('*');
                $this->db->from('blogs');
                $this->db->where("JSON_SEARCH(sub_categories_id, 'one', '$param2') IS NOT NULL", null, false);
                $this->db->where($status);
                if($blog_ids != null){
                    $this->db->or_where_in ('blogs_id',$blog_ids);
                }
                $this->db->where('paid',0);
                $data['blogs'] = $this->db->get()->result_array();
                
             
                // $data['blogs'] = $this->Admin_model->get_data_conditions_orderwise(
                //     'blogs', 
                //     "sub_categories_id = " . $param2 . " " . $status, 
                //     'b_order'
                // )->result_array();
            } else {
            // ini_set('display_errors', 1);
            // ini_set('display_startup_errors', 1);
            // error_reporting(E_ALL);
                $param1 = intval($param1); 
                $this->db->select('*');
                $this->db->from('categories');
                $this->db->where('categories_id',$param1);
                $data['category'] = $this->db->get()->result_array();
                //  echo "<pre>";
                // print_r($data['category']);
                // exit;
                $this->db->select('*');
                $this->db->from('blogs');
                $this->db->where("JSON_SEARCH(categories_id, 'one', '$param1') IS NOT NULL", null, false);
                $this->db->where($status);
                if($blog_ids != null){
                    $this->db->or_where_in ('blogs_id',$blog_ids);
                }
                $this->db->where('paid',0);
                $data['blogs'] = $this->db->get()->result_array();
            }
        
            $data['page_title'] = 'Home';
            $data['page_name'] = 'blogs_f';
            $this->load->view('frontend/index', $data);
			}
        }


		public function omideen($param=''){
			$data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
			//$data['response'] = $param;
			$data['blogs'] = $this->Admin_model->get_data_desc('blogs');
			$data['page_title'] = 'Home';
			$data['page_name'] = 'omideen';
			$this->load->view('frontend/index',$data);
		}

		public function blog_details($param=''){
		    $blogsn = $this->Admin_model->get_data_conditions('blogs', ' home_page=1');
		       		
    	    if($blogsn->num_rows() > 0 && $param == ''){
    	        
			    $data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
    			$data['blog'] = $this->Admin_model->get_row_id_active('blogs', $blogsn->row()->blogs_id);
    			
    			//$data['response'] = $param;
    			$data['blogs'] = $this->Admin_model->get_data_desc_active('blogs');
    			$data['page_title'] = 'Home';
    			$data['page_name'] = 'blog_details';
    // 			echo "<pre>"; print_r($data); die;
    			$this->load->view('frontend/index',$data);
                	
			}else{
			    $data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
    			$data['blog'] = $this->Admin_model->get_row_id_active('blogs', $param);
    			
    			//$data['response'] = $param;
    			$data['blogs'] = $this->Admin_model->get_data_desc_active('blogs');
    			$data['page_title'] = 'Home';
    			$data['page_name'] = 'blog_details';
    // 			echo "<pre>"; print_r($data); die;
    			$this->load->view('frontend/index',$data);
			}
			
		}
		 
		public function shows($param1='',$param2=''){
			// Whole numbers only: shows_f.php puts these into its SQL, and a missing or
			// unknown category used to end in a PHP/SQL error page (500).
			$param1 = (int) $param1;
			$param2 = (int) $param2;
			$data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
		    if($param2>0){
		        $this->db->select('image');
    			$this->db->from('sub_categories');
    		    $this->db->where('sub_categories_id',$param2);
    			$query = $this->db->get(); 
    			$data['categories_data'] =  $query->result_array();
		        
		    }else{
		        $this->db->select('image');
    			$this->db->from('categories');
    		    $this->db->where('categories_id',$param1);
    			$query = $this->db->get(); 
    			$data['categories_data'] =  $query->result_array();
		    }
			if(empty($data['categories_data'])){
				show_404();
			}
			
			$data['page_name'] = 'shows';
			$data['param1'] = $param1;
			$data['param2'] = $param2;
			$data['page_title'] = 'Home';
			$data['page_name'] = 'shows_f';
			$this->load->view('frontend/index',$data);
		}

		public function show_details($param=''){
		  //  $this->load->library('user_agent');
		  //  if($_SESSION['approval_status'] == 1){
		  //      $data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
    // 			//$data['response'] = $param;
    // 			$data['show'] = $this->Admin_model->get_row_id('shows', $param);
    // 			$data['page_title'] = 'Home';
    // 			$data['page_name'] = 'show_details';
    // 			$this->load->view('frontend/index',$data);
		  //  }else{
		        
		  //      $this->db->select('*');
    // 			$this->db->from('shows');
    // 			$conditions = 'shows_id='.$param;
    // 			$conditions .= ' AND access="Info"';
    // 			$this->db->where($conditions);
    // 			$shows  = $this->db->get()->result_array();
    		    
    // 			if($shows){
    // 			    $data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
    //     			//$data['response'] = $param;
    //     			$data['show'] = $this->Admin_model->get_row_id('shows', $param);
    //     			$data['page_title'] = 'Home';
    //     			$data['page_name'] = 'show_details';
    // 			    $this->load->view('frontend/index',$data);
    			    
    // 			}else{
    // 			     redirect($this->agent->referrer());
    // 			}
		  //  }
		  
	        $data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
			//$data['response'] = $param;
			$data['show'] = $this->Admin_model->get_row_id('shows', $param);
			$data['page_title'] = 'Home';
			$data['page_name'] = 'show_details';
			$this->load->view('frontend/index',$data);
			
		    
		}
		 
		public function show_details_2($param=''){
			$data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
			//$data['response'] = $param;
			$data['show'] = $this->Admin_model->get_row_id('fake_shows', $param);
			$data['page_title'] = 'Home';
			$data['page_name'] = 'fake_show_details';
			$this->load->view('frontend/index',$data);
		}
		 
		public function yellow($param=''){
			$data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
			$data['page_title'] = 'Home';
			$data['page_name'] = 'yellow';
			$this->load->view('frontend/index',$data);
		}
		 
		public function blue($param=''){
			$data['system_setting'] = $this->Admin_model->get_row_id('system_setting', 1);
			$data['page_title'] = 'Home';
			$data['page_name'] = 'blue';
			$this->load->view('frontend/index',$data);
		}
		 
		
		
		public function check(){
		 exit;
		}
		
	

		
		
	}
?>