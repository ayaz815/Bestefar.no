<?php
 
//push Notification 

	class Admin_model extends CI_Model{
		function __construct() {			
			parent::__construct();
			$this->load->database();
			$this->output->set_header('Pragma: no-cache');
			$this->load->helper('date');
		}
		
		function admin_login_varify(){
			$username= $this->input->post('username');
			$password= $this->input->post('password');
			
			// Same rules as customer logins (user_password_helper): hashed or old
			// plain-text password; a plain-text one is replaced by a hash on login,
			// but only once the column can hold one (2026-11-23_admin_password_up.sql).
			$this->load->helper('user_password');
			$rows = $this->db->get_where('admin', array('username'=>$username))->result();
			$picked = user_password_pick_login($rows, $password);
			if(!$picked['row']){
			  return false;
			}
			if($picked['new_hash'] && $this->admin_password_column_ready()){
			  $this->db->where('admin_id', $picked['row']->admin_id)->update('admin', array('password'=>$picked['new_hash']));
			}
			return $picked['row'];
		}
		
		// TRUE once admin.password is wide enough for a hash (was varchar(55), a hash is 60).
		function admin_password_column_ready(){
			static $ready = null;
			if($ready === null){
			  $column = $this->db->query("SHOW COLUMNS FROM `admin` LIKE 'password'")->row_array();
			  $ready = $column && preg_match('/^(?:var)?char\((\d+)\)/i', $column['Type'], $m) ? (int) $m[1] >= 60 : ($column && stripos($column['Type'], 'text') !== false);
			}
			return $ready;
		}
		
		function user_login_varify(){
			$username= $this->input->post('email');
			$password= $this->input->post('password');
			
			$this->load->helper('user_password');
			$rows = $this->db->get_where('users', array('email'=>$username))->result();
			$picked = user_password_pick_login($rows, $password);
			if($picked['row']){
			  if($picked['new_hash']){
			    // Old plain-text password: store a hash now that we know it is right.
			    $this->db->where('users_id', $picked['row']->users_id)->update('users', array('password'=>$picked['new_hash']));
			  }
			  return $picked['row'];
			}else{ 
			  return false;
			}	
		}
		
		function activate_me($id){
		    $save_data['email_varified'] = 1;
			$this->db->where('users_id' , $id);
			$this->db->update('users' , $save_data); 
		}
		
		function get_total_rows($table){
		    $this->db->select();
			$this->db->from($table);
			$query = $this->db->get(); 
			return $query->num_rows();
		}
		
		
		function get_data_desc($table){
		    $this->db->select();
			$this->db->from($table);
		    $this->db->order_by($table.'_id','DESC');
			$query = $this->db->get(); 
			return $query->result_array();
		}
		
		function get_data_desc_active($table){
		    $this->db->select();
			$this->db->from($table);
			$this->db->where("status","Active");
		    $this->db->order_by($table.'_id','DESC');
			$query = $this->db->get(); 
			return $query->result_array();
		}
		
		function get_data_asc($table){
		    $this->db->select();
			$this->db->from($table);
		    $this->db->order_by($table.'_id','ASC');
			$query = $this->db->get(); 
			return $query->result_array();
		}
		
		
		function get_data_orderwise($table,$order){
		    $this->db->select();
			$this->db->from($table);
			$this->db->where("status","Active");
		    $this->db->order_by($order,'DESC');
			$query = $this->db->get(); 
			return $query->result_array();
		}
		
		function get_data_id($table, $id){
		    $this->db->select();
			$this->db->from($table);
			$this->db->where($table.'_id',$id);
			$query = $this->db->get(); 
			return $query;
		}
		
		function get_data_conditions($table, $conditions){ 
		    $this->db->select();
			$this->db->from($table);
			$this->db->where($conditions);
			$query = $this->db->get(); 
			return $query;
		}
		
		function get_data_conditions_orderwise($table, $conditions, $order){ 
		    $this->db->select();
			$this->db->from($table);
			$this->db->order_by($order,'ASC');
			$this->db->where($conditions);
			$query = $this->db->get(); 
			return $query;
		}
		
		function get_tc($table, $id, $coloumn){
		    // If id is a JSON array, extract the first value
		    if(is_string($id) && substr(trim($id),0,1) === '['){
		        $decoded = json_decode($id, true);
		        $id = (!empty($decoded) && is_array($decoded)) ? $decoded[0] : $id;
		    }
		    $this->db->select();
			$this->db->from($table);
			$this->db->where($table.'_id', $id);
			$query = $this->db->get();
			$row = $query->row();
			return ($row && isset($row->$coloumn)) ? $row->$coloumn : '';
		}
		
		function delete_data($table, $id){
			$this->db->where($table.'_id', $id);
			$this->db->delete($table);
		}
		
		function get_row_id($table, $id){
		    $this->db->select();
			$this->db->from($table);
			$this->db->where($table.'_id',$id);
			$query = $this->db->get()->row(); 
			return $query;
		}
		
		function get_row_id_active($table, $id){
		    
		    $this->db->select();
			$this->db->from($table);
			$this->db->where($table.'_id',$id);
			if(isset($_SESSION['users_id'])){
			    $status = array('Active', 'Draft');    
			}else{
			    $status = array('Active');
			}
            $this->db->where_in('status', $status);
			$query = $this->db->get()->row(); 
			return $query;
		}
		
		function get_array_id($table, $id){
		    $this->db->select();
			$this->db->from($table);
			$this->db->where($table.'_id',$id);
			$query = $this->db->get()->result_array(); 
			return $query;
		}
		
 		function update_admin_profile(){
		    $save_data['name'] = $this->input->post('name');
			$save_data['phone'] = $this->input->post('phone');
			$save_data['email'] = $this->input->post('email');
			$save_data['username'] = $this->input->post('username');
			// Empty box = keep the current password. A new one is stored as a hash
			// once the column can hold one.
			$password = (string) $this->input->post('password');
			if($password !== ''){
				$this->load->helper('user_password');
				$save_data['password'] = $this->admin_password_column_ready() ? user_password_hash($password) : $password;
			}
			$save_data['address'] = $this->input->post('address');
			if(!empty($_FILES['user_image']['name'])){
				$file_name = 'admin_'.$this->session->userdata('admin_id').'.jpg';
				$path_to_file = 'uploads/admin/'.$file_name;
				move_uploaded_file($_FILES['user_image']['tmp_name'], $path_to_file);
				$save_data['user_image'] = $file_name;
			}
			$this->db->where('admin_id' , $this->session->userdata('admin_id'));
			$this->db->update('admin' , $save_data); 
			$this->session->set_userdata('name',$save_data['name']);
		}
		
		
		function update_system_setting(){
		    $save_data['system_name'] = $this->input->post('system_name');
			$save_data['address'] = $this->input->post('address');
			$save_data['phone'] = $this->input->post('phone');
			$save_data['email'] = $this->input->post('email');
			if(!empty($_FILES['system_image']['name'])){
				//$file_name = time() . '-' .$_FILES['system_image']['name'];
				$file_name = 'system_image.jpg';
				$path_to_file = 'uploads/admin/'.$file_name;
				move_uploaded_file($_FILES['system_image']['tmp_name'], $path_to_file);
				$save_data['system_image'] = $file_name;
			}
			$this->db->where('system_setting_id' , $this->input->post('system_setting_id'));
			$this->db->update('system_setting' , $save_data); 
		}
		
		
		function add_new_show(){
		    
			//echo $device = $this->input->post('device'); 
			if($this->input->post('pc')){
				$save_data['is_pc'] = 'Yes';
			}if($this->input->post('mobile')){
				$save_data['is_mobile'] = 'Yes';
			}if($this->input->post('live')){
				$save_data['is_live'] = 'Yes';
			}
			//if($device)
		    $save_data['name'] = $this->input->post('name');
			$save_data['categories_id'] = $this->input->post('categories_id');
			$save_data['sub_categories_id'] = $this->input->post('sub_categories_id');
			$save_data['access'] = $this->input->post('access');
			$save_data['status'] = 'Active';
			$save_data['date'] = date('Y-m-d H:i:s');
			$save_data['description'] = $this->input->post('description');
			//$save_data['link'] = $this->input->post('link');
			/* --- Start 1-- */
			$folder_name = time() . '_f';
			mkdir("uploads/admin/shows/folder/".$folder_name); 
			mkdir("uploads/admin/shows/folder/".$folder_name."/data");
			 /* --- End 1 -- */
			if(!empty($_FILES['image']['name'])){
				$file_name = time() . '-' .$_FILES['image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/image/'.$file_name;
				move_uploaded_file($_FILES['image']['tmp_name'], $path_to_file);
				$save_data['image'] = $file_name;
			}if(!empty($_FILES['pdf']['name'])){
				$file_name = time() . '-' .$_FILES['pdf']['name'];
				 $file_name = $file_name ; 
				$path_to_file = 'uploads/admin/shows/pdf/'.$file_name;
				move_uploaded_file($_FILES['pdf']['tmp_name'], $path_to_file);
				$save_data['pdf'] = $file_name; 
			}
			/* --- Start 2-- */
			if(!empty($_FILES['html']['name'])){
				//$file_name = time() . '-' .$_FILES['html']['name'];
				$file_name = $_FILES['html']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/folder/'.$folder_name.'/'.$file_name;
				move_uploaded_file($_FILES['html']['tmp_name'], $path_to_file);
				$save_data['html'] = $file_name; 
			}if(!empty($_FILES['folder']['name'])){
				
				foreach($_FILES['folder']['name'] as $i => $name)
				{
					$path_to_file = 'uploads/admin/shows/folder/'.$folder_name."/data/".$name;
					if(strlen($_FILES['folder']['name'][$i]) > 1){
						move_uploaded_file($_FILES['folder']['tmp_name'][$i],$path_to_file);
					}
				}
				$save_data['folder'] = $folder_name; 
			} 
			/* --- End 2-- */
			$this->db->insert('shows' , $save_data);  
		}
		
		
		function shows_update(){
			//echo $device = $this->input->post('device'); 
			if($this->input->post('pc')){ $save_data['is_pc'] = 'Yes'; }else{ $save_data['is_pc'] = 'No'; }
			if($this->input->post('mobile')){ $save_data['is_mobile'] = 'Yes'; }else{ $save_data['is_mobile'] = 'No'; }
			if($this->input->post('live')){ $save_data['is_live'] = 'Yes'; }else{ $save_data['is_live'] = 'No'; }
			
			//if($device)
		    $save_data['name'] = $this->input->post('name');
			$save_data['categories_id'] = $this->input->post('categories_id');
			$save_data['sub_categories_id'] = $this->input->post('sub_categories_id');
			$save_data['access'] = $this->input->post('access');
			//$save_data['status'] = 'Active';
			//$save_data['date'] = date('Y-m-d H:i:s');
			$save_data['description'] = $this->input->post('description');
			$save_data['link'] = $this->input->post('link');
			/* --- Start 1-- */
			$folder_name = time() . '_f';
			mkdir("uploads/admin/shows/folder/".$folder_name); 
			mkdir("uploads/admin/shows/folder/".$folder_name."/data");
			 /* --- End 1-- */
			if(!empty($_FILES['image']['name'])){
				$file_name = time() . '-' .$_FILES['image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/image/'.$file_name;
				move_uploaded_file($_FILES['image']['tmp_name'], $path_to_file);
				$save_data['image'] = $file_name;
			}if(!empty($_FILES['pdf']['name'])){
				$file_name = time() . '-' .$_FILES['pdf']['name'];
				 $file_name = $file_name ; 
				$path_to_file = 'uploads/admin/shows/pdf/'.$file_name;
				move_uploaded_file($_FILES['pdf']['tmp_name'], $path_to_file);
				$save_data['pdf'] = $file_name; 
			}
			/* --- Start 2-- */
			if(!empty($_FILES['html']['name'])){
				//$file_name = time() . '-' .$_FILES['html']['name'];
				$file_name = $_FILES['html']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/folder/'.$folder_name.'/'.$file_name;
				move_uploaded_file($_FILES['html']['tmp_name'], $path_to_file);
				$save_data['html'] = $file_name; 
			}/* if(!empty($_FILES['folder']['name'])){
				
				foreach($_FILES['folder']['name'] as $i => $name)
				{
					$path_to_file = 'uploads/admin/shows/folder/'.$folder_name."/data/".$name;
					if(strlen($_FILES['folder']['name'][$i]) > 1){
						move_uploaded_file($_FILES['folder']['tmp_name'][$i],$path_to_file);
					}
				}
				$save_data['folder'] = $folder_name; 
			} */
			/* --- End 2-- */
			$this->db->where('shows_id' , $this->input->post('shows_id'));
			$this->db->update('shows' , $save_data);  
		}
		
    	function update_show_folder() {
    	$shows_data = $this->get_data_id('shows',$this->input->post('shows_id'));
    	$shows_data = $shows_data->result_array();
    	
        $folder_name = time() . '_f';
        $base_path = "uploads/admin/shows/folder/" . $folder_name;
        // $data_path = $base_path . "/data";
        $zip_path = $base_path . "/zip";
        // $delete_folder = "uploads/admin/shows/folder/".$shows_data[0]['folder'];
        // $this->delete_folder($delete_folder);
        
      
        // Create necessary directories
        // if (!mkdir($base_path, 0777, true) || !mkdir($data_path, 0777, true) || !mkdir($zip_path, 0777, true)) {
        //     error_log("Failed to create directories.");
        //     die("Failed to create directories.");
        // }
        
        if (!mkdir($base_path, 0777, true) || !mkdir($zip_path, 0777, true)) {
            error_log("Failed to create directories.");
            die("Failed to create directories.");
        }
        
    
        // Initialize save_data array
        $save_data = [];
    
        // Handle HTML file upload
        if (!empty($_FILES['html']['name'])) {
            $file_name = basename($_FILES['html']['name']);
            $path_to_file = $base_path . '/' . $file_name;
    
            if (move_uploaded_file($_FILES['html']['tmp_name'], $path_to_file)) {
                $save_data['html'] = $file_name;
            } else {
                error_log("Failed to upload HTML file.");
                echo "Failed to upload HTML file.<br>";
            }
        }
        
        
    
        // Handle folder files upload
        if (!empty($_FILES['folder']['name'][0])) {
            
            foreach ($_FILES['folder']['name'] as $i => $name) {
                
                // if (strlen($name) > 1) {
                    $path_to_file = $zip_path . '/' . basename($name);
    
                //     // Log the file type
                    $file_type = mime_content_type($_FILES['folder']['tmp_name'][$i]);
                //     error_log("Attempting to upload file: $name with MIME type: $file_type");
    
                    if (move_uploaded_file($_FILES['folder']['tmp_name'][$i], $path_to_file)) {
                        echo "Uploaded: " . $name . "<br>";
                    } else {
                        error_log("Failed to upload file: " . $name);
                        echo "Failed to upload file: " . $name . "<br>";
                    }
                // }
            }
            $save_data['folder'] = $folder_name;
        }
        
        $this->extract_zip($path_to_file, $base_path);
        $this->delete_folder($zip_path);
        // Update the database
        $this->db->where('shows_id', $this->input->post('shows_id'));
        if (!$this->db->update('shows', $save_data)) {
            error_log("Failed to update the database.");
            die("Failed to update the database.");
        }
    
        echo "Files uploaded and database updated successfully.";
    }

    function extract_zip($path_to_file, $base_path)
    {
        
        $zipFilePath = $path_to_file;
        $extractToPath = $base_path;
        if (file_exists($zipFilePath)) {

            $zip = new ZipArchive;

            if ($zip->open($zipFilePath) === TRUE) {

                $zip->extractTo($extractToPath);
                $zip->close();

                echo 'ZIP file extracted successfully.';
            } else {
                echo 'Failed to open the ZIP file.';
            }
        } else {
            echo 'ZIP file does not exist.';
        }
    }
    
    function delete_folder($folder_path)
    {
        // Check if the folder exists
        if (is_dir($folder_path)) {
        
            // Get all files and folders inside the directory
            $files = array_diff(scandir($folder_path), array('.', '..'));
        
            // Loop through each item in the directory
            foreach ($files as $file) {
                $file_path = $folder_path . '/' . $file;
        
                // If it's a directory, delete recursively
                if (is_dir($file_path)) {
                    delete_folder($file_path); // Recursive call
                } else {
                    // It's a file, so delete it
                    if (!unlink($file_path)) {
                        echo "Failed to delete file: $file_path";
                        return false;
                    }
                }
            }
        
            // Once all files/subdirectories are deleted, remove the main directory
            if (!rmdir($folder_path)) {
                echo "Failed to remove directory: $folder_path";
                return false;
            }
        
            echo "Folder deleted successfully!";
            return true;
        } else {
            echo "Folder does not exist: $folder_path";
            return false;
        }
    }

		
		
		function add_new_fake_show(){
			//echo $device = $this->input->post('device'); 
			if($this->input->post('pc')){
				$save_data['is_pc'] = 'Yes';
			}if($this->input->post('mobile')){
				$save_data['is_mobile'] = 'Yes';
			}if($this->input->post('live')){
				$save_data['is_live'] = 'Yes';
			}
			//if($device)
		    $save_data['name'] = $this->input->post('name');
			$save_data['categories_id'] = $this->input->post('categories_id');
			$save_data['sub_categories_id'] = $this->input->post('sub_categories_id');
		//	$save_data['access'] = $this->input->post('access');
			$save_data['date'] = date('Y-m-d H:i:s');
			$save_data['description'] = $this->input->post('description');
			
			if(!empty($_FILES['image']['name'])){
				$file_name = time() . '-' .$_FILES['image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/image/'.$file_name;
				move_uploaded_file($_FILES['image']['tmp_name'], $path_to_file);
				$save_data['image'] = $file_name;
			}
		
			$this->db->insert('fake_shows' , $save_data);  
		}
		
		function fake_shows_update(){
			//echo $device = $this->input->post('device'); 
			if($this->input->post('pc')){ $save_data['is_pc'] = 'Yes'; }else{ $save_data['is_pc'] = 'No'; }
			if($this->input->post('mobile')){ $save_data['is_mobile'] = 'Yes'; }else{ $save_data['is_mobile'] = 'No'; }
			if($this->input->post('live')){ $save_data['is_live'] = 'Yes'; }else{ $save_data['is_live'] = 'No'; }
			
			//if($device)
		    $save_data['name'] = $this->input->post('name');
			$save_data['categories_id'] = $this->input->post('categories_id');
			$save_data['sub_categories_id'] = $this->input->post('sub_categories_id');
			$save_data['access'] = $this->input->post('access');
			//$save_data['status'] = 'Active';
			//$save_data['date'] = date('Y-m-d H:i:s');
			$save_data['description'] = $this->input->post('description');
			if(!empty($_FILES['image']['name'])){
				$file_name = time() . '-' .$_FILES['image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/image/'.$file_name;
				move_uploaded_file($_FILES['image']['tmp_name'], $path_to_file);
				$save_data['image'] = $file_name;
			}
			$this->db->where('fake_shows_id' , $this->input->post('fake_shows_id'));
			$this->db->update('fake_shows' , $save_data);  
		}
		
		
		function add_new_blog(){
			if($this->input->post('home_page')){ $save_data['home_page'] = '1'; }else{ $save_data['home_page'] = '0'; }
			if($this->input->post('category_list')){ $save_data['category_list'] = '1'; }else{ $save_data['category_list'] = '0'; }
			
		    $save_data['title'] = $this->input->post('title');
			
			//$save_data['description'] = $this->input->post('description');
			$save_data['status'] = $this->input->post('status');
			$save_data['description'] = str_replace("ckeditor/uploads/",base_url()."assets/admin/ckeditor/uploads/",$this->input->post('description'));
			$save_data['writer'] = $this->input->post('writer');
			$save_data['background_color'] = $this->input->post('background_color');
			$save_data['categories_id'] = json_encode($this->input->post('categories_id'));
			$save_data['sub_categories_id'] = json_encode($this->input->post('sub_categories_id'));
			$save_data['main_categories_id'] = $this->input->post('main_categories_id');
			$save_data['caption'] = $this->input->post('caption');
			$save_data['date'] = date('Y-m-d H:i:s');
			if($this->input->post('author_date') == 'on'){
			    $save_data['author_date'] = 1;
			}else{
			    $save_data['author_date'] = 0;
			}
			if(!empty($_FILES['f_image']['name'])){
				$file_name = time() . '-' .$_FILES['f_image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/blogs/'.$file_name;
				move_uploaded_file($_FILES['f_image']['tmp_name'], $path_to_file);
				$save_data['f_image'] = $file_name;
			}if(!empty($_FILES['c_image']['name'])){
				$file_name = time() . '-' .$_FILES['c_image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/blogs/'.$file_name;
				move_uploaded_file($_FILES['c_image']['tmp_name'], $path_to_file);
				$save_data['c_image'] = $file_name; 
				$save_data['cover_url'] = $this->input->post('cover_url');
			}
			if(!empty($_FILES['v_image'])){
			    foreach($_FILES['v_image']['name'] as $k=>$files){
			  
			        $file_name = time() . '-' .$files;
    				$file_name = $file_name ;
    				$path_to_file = 'uploads/admin/blogs/'.$file_name;
    				move_uploaded_file($_FILES['v_image']['tmp_name'][$k], $path_to_file);
    				$save_v_images[] = $file_name; 
			    }
				$save_data['v_image'] = json_encode($save_v_images); 
			}
			//$this->db->where('system_setting_id' , $this->input->post('system_setting_id'));
			$this->db->insert('blogs' , $save_data);  
		}
		
		
		function blogs_update(){
			if($this->input->post('home_page')){ $save_data['home_page'] = '1'; }else{ $save_data['home_page'] = '0'; }
			if($this->input->post('category_list')){ $save_data['category_list'] = '1'; }else{ $save_data['category_list'] = '0'; }
		
		    $save_data['status'] = $this->input->post('status');
		    $save_data['title'] = $this->input->post('title');
		    $save_data['caption'] = $this->input->post('caption');
			$stest = str_replace(base_url()."assets/admin/c","c",$this->input->post('description'));
			$save_data['description'] = str_replace("ckeditor/uploads/",base_url()."assets/admin/ckeditor/uploads/",$stest);
			$save_data['writer'] = $this->input->post('writer');
			$save_data['background_color'] = $this->input->post('background_color');
			$save_data['categories_id'] = json_encode($this->input->post('categories_id'));
			$save_data['sub_categories_id'] = json_encode($this->input->post('sub_categories_id'));
			$save_data['cover_url'] = $this->input->post('cover_url');
			if($this->input->post('author_date') == 'on'){
			    $save_data['author_date'] = 1;
			}else{
			    $save_data['author_date'] = 0;
			}
			
		
			$save_v_images = array();
			//$save_data['date'] = date('Y-m-d H:i:s');
			if(!empty($_FILES['f_image']['name'])){
				$file_name = time() . '-' .$_FILES['f_image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/blogs/'.$file_name;
				move_uploaded_file($_FILES['f_image']['tmp_name'], $path_to_file);
				$save_data['f_image'] = $file_name;
			}if(!empty($_FILES['c_image']['name'])){
				$file_name = time() . '-' .$_FILES['c_image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/blogs/'.$file_name;
				move_uploaded_file($_FILES['c_image']['tmp_name'], $path_to_file);
				$save_data['c_image'] = $file_name; 
				
			}
			if(!empty($_FILES['v_image']['name'][0])){
			    
			    foreach($_FILES['v_image']['name'] as $k=>$files){
			  
			        $file_name = time() . '-' .$files;
    				$file_name = $file_name ;
    				$path_to_file = 'uploads/admin/blogs/'.$file_name;
    				move_uploaded_file($_FILES['v_image']['tmp_name'][$k], $path_to_file);
    				$save_v_images[] = $file_name; 
			    }
				$save_data['v_image'] = json_encode($save_v_images); 
			}
			$this->db->where('blogs_id' , $this->input->post('blogs_id'));
			$this->db->update('blogs' , $save_data);  
			
			if($save_data['home_page'] == '1'){
				$save_data2['home_page'] = '0';
				$this->db->where('blogs_id !=' , $this->input->post('blogs_id'));
				$this->db->update('blogs' , $save_data2);
			}
		}
		
		function main_category_update(){
			$save_data['name'] = $this->input->post('name');
			$this->db->where('main_categories_id' , $this->input->post('main_categories_id'));
			$this->db->update('main_categories' , $save_data); 
		}
		
		function add_new_category(){
			$save_data['name'] = $this->input->post('name');
			if(!empty($_FILES['f_image']['name'])){
				$file_name = time() . '-' .$_FILES['f_image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/image/'.$file_name;
				move_uploaded_file($_FILES['f_image']['tmp_name'], $path_to_file);
				$save_data['image'] = $file_name;
			}
			$save_data['main_categories_id'] = $this->input->post('main_categories_id');
			$save_data['date'] = date('Y-m-d H:i:s');
			$this->db->insert('categories' , $save_data); 
		}
		
		function category_update(){
		    
			$save_data['name'] = $this->input->post('name');
			$save_data['main_categories_id'] = $this->input->post('main_categories_id');
			if(!empty($_FILES['f_image']['name'])){
			   
			    $old_image = $this->input->post('old_image');
				$file_name = time() . '-' .$_FILES['f_image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/image/'.$file_name;
				$deleted_to_file = 'uploads/admin/shows/image/'.$old_image;
				if (file_exists($deleted_to_file)) {
			        unlink($deleted_to_file);
			    }
		
				move_uploaded_file($_FILES['f_image']['tmp_name'], $path_to_file);
				$save_data['image'] = $file_name;
			}
			//$save_data['date'] = date('Y-m-d H:i:s');
			$this->db->where('categories_id' , $this->input->post('categories_id'));
			$this->db->update('categories' , $save_data); 
		}
		
		function add_new_sub_category(){
			$save_data['name'] = $this->input->post('name');
			$save_data['main_categories_id'] = $this->input->post('main_categories_id');
			if(!empty($_FILES['f_image']['name'])){
				$file_name = time() . '-' .$_FILES['f_image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/image/'.$file_name;
				move_uploaded_file($_FILES['f_image']['tmp_name'], $path_to_file);
				$save_data['image'] = $file_name;
			}
			$save_data['categories_id'] = $this->input->post('categories_id');
			$save_data['date'] = date('Y-m-d H:i:s');
			$this->db->insert('sub_categories' , $save_data); 
		}
		
		function sub_category_update(){
			$save_data['name'] = $this->input->post('name');
			$save_data['categories_id'] = $this->input->post('categories_id');
			if(!empty($_FILES['f_image']['name'])){
			   
			    $old_image = $this->input->post('old_image');
				$file_name = time() . '-' .$_FILES['f_image']['name'];
				$file_name = $file_name ;
				$path_to_file = 'uploads/admin/shows/image/'.$file_name;
				$deleted_to_file = 'uploads/admin/shows/image/'.$old_image;
				if (file_exists($deleted_to_file)) {
			        unlink($deleted_to_file);
			    }
		
				move_uploaded_file($_FILES['f_image']['tmp_name'], $path_to_file);
				$save_data['image'] = $file_name;
			}
			//$save_data['date'] = date('Y-m-d H:i:s');
			$this->db->where('sub_categories_id' , $this->input->post('sub_categories_id'));
			$this->db->update('sub_categories' , $save_data); 
		}
		function update_user_access(){
			$extras =$this->input->post('shows_id');
			$users_id =$this->input->post('users_id');
			if(isset($extras)){
				foreach($extras as $extra){
					$exist = $this->Admin_model->get_data_conditions('shows_extra', ' users_id='.$users_id.' AND shows_id='.$extra)->num_rows();
					if($exist ==0 ){
						$save_show['users_id'] = $this->input->post('users_id');
						$save_show['shows_id'] = $extra;
						$this->db->insert('shows_extra' , $save_show); 
					}
					
				}
			}else{
			    $this->db->where('users_id', $users_id);
			    $this->db->delete('shows_extra');
			}
			if($this->input->post('status') == 'Active'){
			    $save_data['membership_start_data'] = date('Y-m-d H:i:s');
			}
			
			$save_data['key_person'] = $this->input->post('key_person');
			$save_data['blog_id'] = json_encode($this->input->post('blogs_id'));
			//$save_data['membership'] = $this->input->post('membership');
			$save_data['notes'] = $this->input->post('notes');
			$save_data['status'] = $this->input->post('status');
			$this->db->where('users_id' , $this->input->post('users_id'));
			$this->db->update('users' , $save_data); 
			
		}
		
		// Active addresses from the admin "Admin emails" page.
		function admin_email_addresses(){
			$rows = $this->db->select('email')->get_where('admin_emails', array('status' => '1'))->result_array();
			return array_column($rows, 'email');
		}

		// Sends one HTML e-mail with the SMTP settings in config/email.php.
		// The client got no order e-mail (19 Dec 2026) and nothing was logged (log_threshold
		// is 0). So when SMTP fails, the error goes to application/logs/email-<date>.php and
		// the e-mail is sent once more with PHP mail(), which is how the site's e-mails went
		// out (and arrived) until 23 Nov 2026. A failed send is never shown to the visitor:
		// the caller has already saved its data.
		function send_site_email($to, $subject, $html){
			$this->load->library('email');
			// The site shows PHP errors (index.php, development). A warning from a failed send
			// (fsockopen, "Sendmail exited ...") printed before redirect() would stop the
			// thank-you page, so none is shown while sending; the error goes to the log below.
			$display = ini_set('display_errors', '0');
			$sent = $this->compose_and_send($to, $subject, $html);
			if(!$sent){
				$protocol = $this->email->protocol;
				$error = $this->email->print_debugger(array());
				$outcome = 'not sent';
				if($protocol === 'smtp'){
					$this->email->initialize(array('protocol' => 'mail'));
					$sent = $this->compose_and_send($to, $subject, $html);
					$outcome = $sent ? 'sent with PHP mail() instead' : 'PHP mail() failed too: ' . $this->email->print_debugger(array());
					$this->email->initialize(array('protocol' => $protocol));
				}
				$this->log_email_failure($subject, $protocol, $error, $outcome);
			}
			if($display !== FALSE){
				ini_set('display_errors', $display);
			}
			return $sent;
		}

		private function compose_and_send($to, $subject, $html){
			$this->email->clear();
			$this->email->from('support@bestefar.no', 'Bestefar.no');
			$this->email->to($to);
			$this->email->subject($subject);
			$this->email->message($html);
			return (bool) $this->email->send(FALSE);
		}

		// One line per failed send in application/logs/email-YYYY-MM-DD.php (not reachable from
		// the web: application/.htaccess and the exit line at the top). Never writes the SMTP password.
		private function log_email_failure($subject, $protocol, $error, $outcome){
			$text = preg_replace('/\s+/', ' ', trim(strip_tags(str_replace(array('<br />', '</pre>'), ' ', $error . ' -> ' . $outcome))));
			$pass = (string) $this->email->smtp_pass;
			if($pass !== ''){
				$text = str_replace(array($pass, base64_encode($pass)), '***', $text);
			}
			$file = APPPATH . 'logs/email-' . date('Y-m-d') . '.php';
			$head = is_file($file) ? '' : "<?php defined('BASEPATH') OR exit('No direct script access allowed'); ?>\n";
			@file_put_contents($file, $head . date('Y-m-d H:i:s') . ' "' . $subject . '" ' . $protocol . ' failed: ' . $text . "\n", FILE_APPEND | LOCK_EX);
			log_message('error', 'E-mail "' . $subject . '" ' . $protocol . ' failed: ' . $text);
		}

		function add_new_user(){
			$exist = $this->db->get_where('users', array('email'=>$this->input->post('email')))->num_rows();
			if($exist == 0){
				$save_data['institute'] = $this->input->post('institute');
				$save_data['address'] = $this->input->post('address');
				$save_data['postal1'] = $this->input->post('postal1');
				$save_data['postal2'] = $this->input->post('postal2');
				$save_data['web'] = $this->input->post('web');
				$save_data['projector'] = $this->input->post('projector');
				$save_data['amplifier_speakers'] = $this->input->post('amplifier_speakers');
				$save_data['fname'] = $this->input->post('fname');
				$save_data['lname'] = $this->input->post('lname');
				$save_data['phone'] = $this->input->post('phone');
				$save_data['mobile'] = $this->input->post('mobile');
				//$save_data['position'] = $this->input->post('position');
				$save_data['email'] = $this->input->post('email');
				$this->load->helper('user_password');
				$save_data['password'] = user_password_hash($this->input->post('password'));
				$save_data['status'] = 'Inactive';
				$save_data['date'] = date('Y-m-d H:i:s');
				$this->db->insert('users' , $save_data); 

				$message = 'Hei, og..
                <br>
                            takk for registreringen din.
                            <br>
                            Du vil høre fra oss når vi har åpnet tilgangen til
                            <br>
                            demonstrasjonene.
                            <br>
                            <br>
                            <br>
                            Med vennlig hilsen
                            <br>
                            <img src="https://bestefar.no/assets/frontend/images/logo/logo_3000-300x101.png" width="140px" height="47px"/>
                            <br>
                            <a href="https://bestefar.no/">www.bestefar.no</a>';
				$this->send_site_email($this->input->post('email'), 'Bekreftelse på registrering', $message);

				$user_emails = $this->admin_email_addresses();
				if($user_emails){
					$email_body = 'Ny bruker er registrert på Bestefar.no<br><br><br>';
					$email_body .= '<strong>Institusjon/forening:</strong>  ' . htmlspecialchars($this->input->post('institute')) . '<br>'; 
					$email_body .= '<strong>Poststed:</strong>  ' . htmlspecialchars($this->input->post('postal1')) . ' ' . htmlspecialchars($this->input->post('postal2')) . '<br>';
					$email_body .= '<strong>Kontaktperson:</strong>  ' . htmlspecialchars($this->input->post('fname')) . ' ' . htmlspecialchars($this->input->post('lname')) . '<br>'; 
					$this->send_site_email($user_emails, 'NY REGISTRERING', $email_body);
				}
				return 'success';
			}else{
				return 'already_exist'; 
			}
		}
		
		function register_user(){
			$exist = $this->db->get_where('users', array('email'=>$this->input->post('email')))->num_rows();
			// An email that is already registered is never touched (it used to be overwritten).
			if($exist > 0){
				return 'already_exist';
			}
			$this->load->helper('user_password');
		    $save_data['firstname'] = $this->input->post('name');
		    $save_data['email'] = $this->input->post('email');
		    $save_data['password'] = user_password_hash($this->input->post('password'));
		    $save_data['status'] = 'Active';
		    $save_data['date'] = date('Y-m-d H:i:s');
			$this->db->insert('users' , $save_data); 
			return 'success';
		}
		
		function blog_publish_unpublish($id){
		    $blog = $this->db->where('blogs_id',$id)->get("blogs")->row_array();
		    $status = $blog['status'] ==  'Draft' ? 'Active' : 'Draft';  
		    $this->db->where('blogs_id',$id)->update("blogs",['status'=>$status]);
		}
		
		function blog_paid($id){
		    $blog = $this->db->where('blogs_id',$id)->get("blogs")->row_array();
		    $status = $blog['paid'] ==  0 ? 1 : 0;
		    $this->db->where('blogs_id',$id)->update("blogs",['paid'=>$status]);
		}

		// --- Quizzes (Spørreleker catalog) ---
		//
		// The real quiz content (AudioQuiz, VanligQuiz, BildeQuiz, BilderMusikk and
		// the Kryssord crosswords) lives on the separate
		// api.bestefar.no backend, not in this database. These functions call
		// that API and normalise its responses into one shape the catalog
		// page can sort and filter, the same way it would a local table.

		private $quiz_api_base = 'https://api.bestefar.no/api';

		private function fetch_json($url){
			$ch = curl_init($url);
			curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
			curl_setopt($ch, CURLOPT_TIMEOUT, 8);
			curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
			$response = curl_exec($ch);
			$ok = ($response !== false && curl_getinfo($ch, CURLINFO_HTTP_CODE) == 200);
			curl_close($ch);
			if(!$ok){ return null; }
			$data = json_decode($response, true);
			return is_array($data) ? $data : null;
		}

		// Drafts stay off the public list until the author ticks "publish" in
		// the generator. Quizzes saved before that flag existed have no
		// isPublic value and stay visible, hence !== false.
		private function only_public($items){
			return array_values(array_filter($items, function($item){
				return !isset($item['isPublic']) || $item['isPublic'] !== false;
			}));
		}

		// The show lists come in two shapes: full (every screen included) or, once
		// the backend's ACCESS_ENFORCE is on, trimmed to catalog fields with
		// numberOfScreens / musicType instead of the screens themselves.
		public static function catalog_question_count($show, $screens_key){
			if(isset($show['numberOfScreens'])){
				return (int) $show['numberOfScreens'];
			}
			return isset($show[$screens_key]) ? count($show[$screens_key]) : 0;
		}

		public static function catalog_music_type($show){
			if(isset($show['musicType'])){
				return trim($show['musicType']);
			}
			return isset($show['quizForms'][0]['firmNaming']) ? trim($show['quizForms'][0]['firmNaming']) : '';
		}

		// Who may open the show (see Access_model). Missing = restricted.
		private function access_tier($show){
			return !empty($show['accessTier']) ? $show['accessTier'] : 'restricted';
		}

		// AudioQuiz has no created/updated date on the API at all. So the
		// catalog date is "the first time our app noticed this quiz exists" -
		// stable once recorded, stored locally, never fabricated per request.
		private function get_or_record_first_seen($external_id){
			$row = $this->db->get_where('quiz_first_seen', array(
				'quiz_type'   => 'AudioQuiz',
				'external_id' => $external_id,
			))->row();
			if($row){
				return $row->first_seen;
			}
			$now = date('Y-m-d H:i:s');
			$this->db->insert('quiz_first_seen', array(
				'quiz_type'   => 'AudioQuiz',
				'external_id' => $external_id,
				'first_seen'  => $now,
			));
			return $now;
		}

		private function fetch_audio_quizzes(){
			$data = $this->fetch_json($this->quiz_api_base.'/forms/get-all');
			$shows = ($data && isset($data['shows'])) ? $this->only_public($data['shows']) : array();
			return array_map(function($show){
				// Info is editable in the generator app itself (top-level
				// quizInfo on the quiz, not per-screen). There is no separate
				// Musician field - the client already has "Artist Name" per
				// question, which is now shown in the quiz player itself
				// (bestefar-audio/data/screens/show.html's answer section)
				// instead of being duplicated here. The local quiz_info table
				// lookup in get_quizzes_catalog() still overrides this below
				// if an admin ever fills it in through that separate path.
				$info = isset($show['quizInfo']) ? trim($show['quizInfo']) : '';
				// "Music Type" (firmNaming: Music/Saying/Sound) is set per
				// question in the generator but kept consistent across a
				// quiz in practice - page 1's value is used as the quiz's
				// overall type for the mobile popup's meta line.
				// Norwegian labels confirmed by the client (8 Nov 2026:
				// "Saying" is "Stemme").
				$firm_naming_labels = array(
					'Music'  => 'Musikk',
					'Saying' => 'Stemme',
					'Sound'  => 'Lyd',
				);
				$raw_music_type = self::catalog_music_type($show);
				$music_type = isset($firm_naming_labels[$raw_music_type]) ? $firm_naming_labels[$raw_music_type] : $raw_music_type;
				return array(
					'quiz_type'      => 'AudioQuiz',
					'external_id'    => $show['id'],
					'name'           => isset($show['quizName']) ? $show['quizName'] : '',
					'question_count' => self::catalog_question_count($show, 'quizForms'),
					'date'           => $this->get_or_record_first_seen($show['id']),
					'info'           => $info,
					'music_type'     => $music_type,
					'tier'           => $this->access_tier($show),
				);
			}, $shows);
		}

		private function fetch_image_quizzes(){
			$data = $this->fetch_json($this->quiz_api_base.'/image-quiz/get-all-image-quizzes');
			$shows = ($data && isset($data['shows'])) ? $this->only_public($data['shows']) : array();
			return array_map(function($show){
				return array(
					'quiz_type'      => 'BildeQuiz',
					'external_id'    => $show['id'],
					'name'           => isset($show['quizName']) ? $show['quizName'] : '',
					'question_count' => self::catalog_question_count($show, 'quizForms'),
					'date'           => isset($show['createdAt']) ? $show['createdAt'] : '',
					'info'           => '',
					'tier'           => $this->access_tier($show),
				);
			}, $shows);
		}

		private function fetch_image_music_quizzes(){
			$data = $this->fetch_json($this->quiz_api_base.'/image-music/get-all-image-music-shows');
			$shows = ($data && isset($data['shows'])) ? $this->only_public($data['shows']) : array();
			return array_map(function($show){
				return array(
					'quiz_type'      => 'BilderMusikk',
					'external_id'    => $show['id'],
					'name'           => isset($show['quizName']) ? $show['quizName'] : '',
					'question_count' => self::catalog_question_count($show, 'screens'),
					'date'           => isset($show['createdAt']) ? $show['createdAt'] : '',
					'info'           => '',
					'tier'           => $this->access_tier($show),
				);
			}, $shows);
		}

		// Vanlig Quiz (PlainQuiz, client 3 Dec 2026): text-only questions from the generator.
		private function fetch_plain_quizzes(){
			$data = $this->fetch_json($this->quiz_api_base.'/plain-quiz/get-all-plain-quizzes');
			$shows = ($data && isset($data['shows'])) ? $this->only_public($data['shows']) : array();
			return array_map(function($show){
				return array(
					'quiz_type'      => 'VanligQuiz',
					'external_id'    => $show['id'],
					'name'           => isset($show['quizName']) ? $show['quizName'] : '',
					'question_count' => self::catalog_question_count($show, 'quizForms'),
					'date'           => isset($show['createdAt']) ? $show['createdAt'] : '',
					'info'           => isset($show['quizInfo']) ? trim($show['quizInfo']) : '',
					'tier'           => $this->access_tier($show),
				);
			}, $shows);
		}

		// Crosswords. Category "Kryssord"; it was called "TekstQuiz" until the client
		// asked for "Kryssord all over" (10 Dec 2026).
		private function fetch_crosswords(){
			$data = $this->fetch_json($this->quiz_api_base.'/crossword/all');
			$items = ($data && isset($data['data'])) ? $this->only_public($data['data']) : array();
			return array_map(function($item){
				return array(
					'quiz_type'      => 'Kryssord',
					'external_id'    => $item['id'],
					'name'           => isset($item['quizName']) ? $item['quizName'] : '',
					'question_count' => isset($item['totalWords']) ? (int) $item['totalWords'] : 0,
					'date'           => isset($item['createdAt']) ? $item['createdAt'] : '',
					'info'           => '',
				);
			}, $items);
		}

		// The (i) popup text per quiz - not available from any generator or the
		// live API yet, so it's kept here and looked up by quiz_type+external_id.
		function get_quiz_info($quiz_type, $external_id){
			$row = $this->db->get_where('quiz_info', array(
				'quiz_type'   => $quiz_type,
				'external_id' => $external_id,
			))->row();
			return $row ? $row->info : '';
		}

		function get_quiz_info_map($quiz_type){
			$rows = $this->db->select('external_id, info')
				->where('quiz_type', $quiz_type)
				->get('quiz_info')
				->result_array();
			$map = array();
			foreach($rows as $row){
				$map[$row['external_id']] = $row['info'];
			}
			return $map;
		}

		function save_quiz_info($quiz_type, $external_id, $info){
			$existing = $this->db->get_where('quiz_info', array(
				'quiz_type'   => $quiz_type,
				'external_id' => $external_id,
			))->row();
			$data = array(
				'info'       => $info,
				'updated_at' => date('Y-m-d H:i:s'),
			);
			if($existing){
				$this->db->where('quiz_info_id', $existing->quiz_info_id);
				$this->db->update('quiz_info', $data);
			}else{
				$data['quiz_type']   = $quiz_type;
				$data['external_id'] = $external_id;
				$this->db->insert('quiz_info', $data);
			}
		}

		// Catalog listing for the public "Spørreleker" page: sortable by date, name,
		// category or question count, optionally filtered to one quiz_type
		// ('AudioQuiz', 'VanligQuiz', 'BildeQuiz', 'Kryssord', 'BilderMusikk').
		function get_quizzes_catalog($quiz_type = '', $sort = '', $dir = 'desc'){
			$fetchers = array(
				'AudioQuiz'    => 'fetch_audio_quizzes',
				'VanligQuiz'   => 'fetch_plain_quizzes',
				'BildeQuiz'    => 'fetch_image_quizzes',
				'BilderMusikk' => 'fetch_image_music_quizzes',
				'Kryssord'     => 'fetch_crosswords',
			);

			// One type, a list of types (the quiz list: Access_model::CATALOG_TYPES), or '' for all.
			$types_to_fetch = is_array($quiz_type) ? $quiz_type : ($quiz_type ? array($quiz_type) : array_keys($fetchers));
			$quizzes = array();
			foreach($types_to_fetch as $type){
				if(isset($fetchers[$type])){
					$type_quizzes = $this->{$fetchers[$type]}();
					// The local quiz_info table only overrides when an admin has
					// actually typed something into it - a row that exists but is
					// blank (left over from before the generator had its own Info
					// field) must NOT blank out real info coming from the API.
					$info_map = $this->get_quiz_info_map($type);
					foreach($type_quizzes as &$quiz){
						if(!empty($info_map[$quiz['external_id']])){
							$quiz['info'] = $info_map[$quiz['external_id']];
						}
					}
					unset($quiz);
					$quizzes = array_merge($quizzes, $type_quizzes);
				}
			}

			$columns = array(
				'date'     => 'date',
				'category' => 'quiz_type',
				'name'     => 'name',
				'count'    => 'question_count',
			);
			$sort_key = isset($columns[$sort]) ? $columns[$sort] : 'date';
			$sort_dir = (strtolower($dir) == 'asc') ? 1 : -1;

			// Rows with a tied sort value (e.g. two quizzes on the same date)
			// used to fall back to whatever order the live API happened to
			// return them in, which isn't guaranteed stable between requests -
			// that's what was making rows swap position on reload ("jumping").
			// Breaking ties on name makes the order fully deterministic.
			usort($quizzes, function($a, $b) use ($sort_key, $sort_dir){
				if($a[$sort_key] == $b[$sort_key]){
					return strcasecmp($a['name'], $b['name']);
				}
				return ($a[$sort_key] < $b[$sort_key] ? -1 : 1) * $sort_dir;
			});

			return $quizzes;
		}



		function get_data_orderwise_unpublished($table,$order){
		    $this->db->select();
			$this->db->from($table);
			$this->db->where("status","Draft");
		    $this->db->order_by($order,'ASC');
			$query = $this->db->get(); 
			return $query->result_array();
		}
		
		function get_data_desc_preview($table){
		    $this->db->select();
			$this->db->from($table);
			$this->db->where("status","Draft");
		    $this->db->order_by($table.'_id','DESC');
			$query = $this->db->get(); 
			return $query->result_array();
		}
		function get_row_id_preview($table, $id){
		    $this->db->select();
			$this->db->from($table);
			$this->db->where($table.'_id',$id);
			$this->db->where('status','Draft');
			$query = $this->db->get()->row(); 
			return $query;
		}
		
		function add_new_admin_email(){
			$save_data['email'] = $this->input->post('email');
			$save_data['status'] = $this->input->post('status');
			$save_data['created_at'] = date('Y-m-d H:i:s');
			$this->db->insert('admin_emails' , $save_data); 
		}
		
		function update_admin_email(){
		    
		    $save_data['email'] = $this->input->post('email');
			$save_data['status'] = $this->input->post('status');
			$save_data['created_at'] = date('Y-m-d H:i:s');
			$this->db->where('admin_emails_id' , $this->input->post('admin_emails_id'));
			$this->db->update('admin_emails' , $save_data); 
		}
	}
?>