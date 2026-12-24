
<script src="<?php echo base_url(); ?>assets/frontend/js/frontend.js?ver=1.6.22" id="hfe-frontend-js-js"></script>
 
<script src="<?php echo base_url(); ?>assets/frontend/js/webpack.runtime.min.js?ver=3.18.2" id="elementor-webpack-runtime-js"></script>
<script src="<?php echo base_url(); ?>assets/frontend/js/frontend-modules.min.js?ver=3.18.2" id="elementor-frontend-modules-js"></script>
 
  <script src="<?php echo base_url(); ?>assets/frontend/js/core.min.js?ver=1.13.2" id="jquery-ui-core-js"></script>
<script id="elementor-frontend-js-before">
var elementorFrontendConfig = {"environmentMode":{"edit":false,"wpPreview":false,"isScriptDebug":false},"i18n":{"shareOnFacebook":"Share on Facebook","shareOnTwitter":"Share on Twitter","pinIt":"Pin it","download":"Download","downloadImage":"Download image","fullscreen":"Fullscreen","zoom":"Zoom","share":"Share","playVideo":"Play Video","previous":"Previous","next":"Next","close":"Close","a11yCarouselWrapperAriaLabel":"Carousel | Horizontal scrolling: Arrow Left & Right","a11yCarouselPrevSlideMessage":"Previous slide","a11yCarouselNextSlideMessage":"Next slide","a11yCarouselFirstSlideMessage":"This is the first slide","a11yCarouselLastSlideMessage":"This is the last slide","a11yCarouselPaginationBulletMessage":"Go to slide"},"is_rtl":false,"breakpoints":{"xs":0,"sm":480,"md":768,"lg":1025,"xl":1440,"xxl":1600},"responsive":{"breakpoints":{"mobile":{"label":"Mobile Portrait","value":767,"default_value":767,"direction":"max","is_enabled":true},"mobile_extra":{"label":"Mobile Landscape","value":880,"default_value":880,"direction":"max","is_enabled":false},"tablet":{"label":"Tablet Portrait","value":1024,"default_value":1024,"direction":"max","is_enabled":true},"tablet_extra":{"label":"Tablet Landscape","value":1200,"default_value":1200,"direction":"max","is_enabled":false},"laptop":{"label":"Laptop","value":1366,"default_value":1366,"direction":"max","is_enabled":false},"widescreen":{"label":"Widescreen","value":2400,"default_value":2400,"direction":"min","is_enabled":false}}},"version":"3.18.2","is_static":false,"experimentalFeatures":{"e_dom_optimization":true,"e_optimized_assets_loading":true,"e_optimized_css_loading":true,"e_font_icon_svg":true,"additional_custom_breakpoints":true,"e_swiper_latest":true,"theme_builder_v2":true,"block_editor_assets_optimize":true,"landing-pages":true,"e_image_loading_optimization":true,"e_global_styleguide":true,"page-transitions":true,"notes":true,"form-submissions":true,"e_scroll_snap":true},"urls":{"assets":"https:\/\/bestefar.saadsohail.com\/wp-content\/plugins\/elementor\/assets\/"},"swiperClass":"swiper","settings":{"page":[],"editorPreferences":[]},"kit":{"active_breakpoints":["viewport_mobile","viewport_tablet"],"global_image_lightbox":"yes","lightbox_enable_counter":"yes","lightbox_enable_fullscreen":"yes","lightbox_enable_zoom":"yes","lightbox_enable_share":"yes","lightbox_title_src":"title","lightbox_description_src":"description"},"post":{"id":392,"title":"Superdatamaskiner%20skal%20beregne%20vaksineeffekt%20-%20Bestefar","excerpt":"","featuredImage":false}};
</script>
<script src="<?php echo base_url(); ?>assets/frontend/js/frontend.min.js?ver=3.18.2" id="elementor-frontend-js"></script>
    
<script>
 $(document).ready(function(){
    // Touching the key closes the menu (≡). On an iPad a tap is also a hover.
    $(".dropdown .elementor-widget-container a").hover(close_nav_menu)
     if (window.matchMedia('(min-width: 100px) and (max-width: 1179px)').matches) {
             $("#nav_bar").css('display', 'none');
         }
  })
 // Closes the menu (≡) completely: our .menu-open and the theme's own classes
 // together, so the next tap on ≡ opens it again (before, each place reset only
 // one of them and on iPad the menu stopped opening, client 26 Nov 2026).
 function close_nav_menu(){
     $('nav.hfe-nav-menu__layout-horizontal').removeClass('menu-open menu-is-active');
     $('.hfe-nav-menu__toggle').removeClass('hfe-active-menu hfe-active-menu-full-width');
     }
 function hide_dropdown(){
     close_nav_menu();
     }

     function give_margin(){
         var mobileNav = $('nav.hfe-nav-menu__layout-horizontal');
         mobileNav.toggleClass('menu-open');
     }
</script>
<?php $this->load->view('christmas_greeting', array('bf_area' => 'site')); // holiday greeting 24-28 Dec 2026 ?>
