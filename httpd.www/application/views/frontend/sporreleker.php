<?php /* sporreleker.css is linked in <head> (views/frontend/index.php), not here: linked
   half way down the page it made the list "jump" while loading (client, 24 Nov 2026). */
// Categories in the Kategorier menu, and the ones phones/tablets get (Access_model,
// client 19 Dec 2026). Set by Home::sporreleker(); the defaults keep other callers working.
$catalog_types = isset($catalog_types) ? $catalog_types : Access_model::CATALOG_TYPES;
$touch_types   = isset($touch_types) ? $touch_types : Access_model::TOUCH_TYPES;
$touch_hidden  = function($type) use ($touch_types){ return in_array($type, $touch_types, true) ? '' : ' data-touch-hidden="1"'; };
// Phones show an icon per quiz type at the end of each row instead of the Kategorier
// column (client 23 Dec 2026, "Mobile_listing.jpg"): speaker = AudioQuiz, sheet with
// pencil = VanligQuiz, picture = BildeQuiz. Black outlines, coloured by the row text.
$type_svg = function($paths){ return '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'.$paths.'</svg>'; };
$type_icons = array(
	'AudioQuiz'  => $type_svg('<path d="M3 9.5h3.5L11 5.5v13l-4.5-4H3z"/><path d="M14.5 9.2a4 4 0 0 1 0 5.6"/><path d="M17.2 6.6a7.6 7.6 0 0 1 0 10.8"/>'),
	'VanligQuiz' => $type_svg('<path d="M14 21H5V3h9l4 4v3"/><path d="M14 3v4h4"/><path d="M8 9.5h6M8 12.5h5M8 15.5h3"/><path d="M19 12.5l2 2-6 6h-2v-2z"/>'),
	'BildeQuiz'  => $type_svg('<rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M3.5 17.5l5-5 4 4 2.5-2.5 5 5"/>'),
);
?>
<div class="quiz-catalog">
	<div class="quiz-catalog-head">
		<h1>Velkommen til BestefarQuiz</h1>
		<div class="quiz-catalog-head-right">
			<span class="quiz-catalog-count">1 - <?php echo count($quizzes); ?></span>
			<div class="quiz-filter" id="quizFilter">
				<div class="quiz-filter-btn" onclick="document.getElementById('quizFilter').classList.toggle('open')">
					Kategorier <?php echo $quiz_type ? ': '.$quiz_type : ''; ?> ▾
				</div>
				<div class="quiz-filter-menu">
					<a href="<?php echo base_url('home/sporreleker'); ?>" class="<?php echo $quiz_type=='' ? 'active' : ''; ?>">Alle</a>
					<?php foreach($catalog_types as $type){ ?>
					<a href="<?php echo base_url('home/sporreleker?type='.$type); ?>" class="<?php echo $quiz_type==$type ? 'active' : ''; ?>"<?php echo $touch_hidden($type); ?>><?php echo $type; ?></a>
					<?php } ?>
				</div>
			</div>
		</div>
	</div>

<?php if(!empty($access_message)){ /* refused open_quiz, see Home::open_quiz */ ?>
	<p class="quiz-access-message"><?php echo htmlspecialchars($access_message); ?></p>

<?php } ?>
	<!-- Mobile-only header: no filter (phones get AudioQuiz + VanligQuiz via the
	     menu's "Spørreleker"), just the category name and count. Hidden
	     on desktop/tablet by CSS, where the full header above is used instead. -->
	<div class="quiz-mobile-head">
		<span><?php echo htmlspecialchars($quiz_type ?: 'Alle'); ?></span>
		<span class="quiz-mobile-count"><?php echo count($quizzes); ?></span>
	</div>

	<?php
		// Build a sort link that keeps the current category filter and flips direction
		// when you click the column that's already sorted.
		if(!function_exists('quiz_sort_link')){
			function quiz_sort_link($label, $key, $sort, $dir, $quiz_type){
				$next_dir = ($sort == $key && $dir == 'asc') ? 'desc' : 'asc';
				$url = base_url('home/sporreleker?sort='.$key.'&dir='.$next_dir);
				if($quiz_type){ $url .= '&type='.$quiz_type; }
				$arrow = ($sort == $key) ? ($dir == 'asc' ? ' ▲' : ' ▼') : '';
				return '<a href="'.$url.'">'.$label.$arrow.'</a>';
			}
		}
	?>

	<div class="quiz-table-wrap">
	<table class="quiz-table">
		<thead>
			<tr>
				<?php /* Order Dato, Navn, Ant spørsmål, Kategorier (client 23 Dec 2026, "PC_listing_new.jpg"). */ ?>
				<th class="quiz-date-col"><?php echo quiz_sort_link('Dato', 'date', $sort, $dir, $quiz_type); ?></th>
				<th class="quiz-name-col"><?php echo quiz_sort_link('Navn', 'name', $sort, $dir, $quiz_type); ?></th>
				<th class="align-center quiz-count-col"><?php echo quiz_sort_link('Ant spørsmål', 'count', $sort, $dir, $quiz_type); ?></th>
				<th class="quiz-type-col"><?php echo quiz_sort_link('Kategorier', 'category', $sort, $dir, $quiz_type); ?></th>
				<th class="quiz-icons-col"></th>
			</tr>
		</thead>
		<tbody>
			<?php if(!empty($quizzes)){ ?>
				<?php foreach($quizzes as $quiz){
					$quiz_date_fmt = $quiz['date'] ? date('d.m.y', strtotime($quiz['date'])) : '-';
					$quiz_info_text = !empty($quiz['info']) ? $quiz['info'] : 'Ingen info lagt inn for denne quizen ennå.';
					// Only set when access control is switched on (Access_model::annotate_catalog).
					$quiz_locked = isset($quiz['access']) && !$quiz['access']['allowed'];
					$quiz_access_attrs = !isset($quiz['access']) ? '' : ($quiz_locked
						? ' data-locked="1" data-lock-message="'.htmlspecialchars(Access_model::message_for($quiz['access']['reason'])).'"'
						: ' data-start-url="'.htmlspecialchars($quiz['open_url']).'" data-pdf-url="'.htmlspecialchars($quiz['open_url'].'?pdf=1').'"');
				?>
					<tr class="quiz-row" data-id="<?php echo htmlspecialchars($quiz['external_id']); ?>" data-name="<?php echo htmlspecialchars($quiz['name']); ?>" data-date="<?php echo htmlspecialchars($quiz_date_fmt); ?>" data-category="<?php echo htmlspecialchars($quiz['quiz_type']); ?>" data-count="<?php echo (int) $quiz['question_count']; ?>" data-info="<?php echo htmlspecialchars($quiz_info_text); ?>" data-musictype="<?php echo htmlspecialchars(!empty($quiz['music_type']) ? $quiz['music_type'] : ''); ?>"<?php echo $quiz_access_attrs; ?><?php echo $touch_hidden($quiz['quiz_type']); ?>>
						<td class="quiz-date"><?php echo $quiz_date_fmt; ?></td>
						<td class="quiz-name"><?php echo htmlspecialchars($quiz['name']); ?></td>
						<td class="align-center quiz-count"><?php echo (int) $quiz['question_count']; ?></td>
						<td class="quiz-type"><?php echo htmlspecialchars($quiz['quiz_type']); ?></td>
						<td class="quiz-info-cell">
							<?php if(isset($type_icons[$quiz['quiz_type']])){ ?>
							<span class="quiz-type-icon" role="img" aria-label="<?php echo htmlspecialchars($quiz['quiz_type']); ?>" title="<?php echo htmlspecialchars($quiz['quiz_type']); ?>"><?php echo $type_icons[$quiz['quiz_type']]; ?></span>
							<?php } ?>
							<span class="quiz-icons">
								<button type="button" class="quiz-info" onclick="quizInfoToggle(this)">i
									<span class="quiz-info-popup<?php echo empty($quiz['info']) ? ' empty' : ''; ?>">
										<?php echo htmlspecialchars($quiz_info_text); ?>
									</span>
								</button>
								<!-- The client's own supplied document symbol (Symbol.png).
								     PDFs exist for every category (see $pdf_paths below). -->
								<?php if($quiz_locked){ ?>
								<span class="quiz-lock" title="<?php echo htmlspecialchars(Access_model::message_for($quiz['access']['reason'])); ?>">
									<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3H9z"/></svg>
									<span class="quiz-lock-text"><?php echo htmlspecialchars(Access_model::short_label_for($quiz['access']['reason'])); ?></span>
								</span>
								<?php }else{ ?>
								<?php
									$pdf_paths = array('AudioQuiz' => 'forms', 'VanligQuiz' => 'plain-quiz', 'BildeQuiz' => 'image-quiz', 'BilderMusikk' => 'image-music', 'Kryssord' => 'crossword');
								?>
								<?php if(isset($pdf_paths[$quiz['quiz_type']])){ ?>
								<a class="quiz-pdf" href="<?php echo isset($quiz['open_url']) ? htmlspecialchars($quiz['open_url'].'?pdf=1') : 'https://api.bestefar.no/api/'.$pdf_paths[$quiz['quiz_type']].'/pdf/'.urlencode($quiz['external_id']); ?>" target="_blank" rel="noopener" title="Skriv ut quiz">
									<img src="<?php echo base_url('assets/frontend/images/quiz-pdf-icon.png'); ?>" alt="PDF">
								</a>
								<?php }else{ ?>
								<span class="quiz-pdf" title="PDF-nedlasting er ikke klar ennå">
									<img src="<?php echo base_url('assets/frontend/images/quiz-pdf-icon.png'); ?>" alt="PDF">
								</span>
								<?php } ?>
								<!-- Start Quiz on desktop/laptop too, not just the mobile popup -
								     same ?show=<id> player loading. Kryssord: its own player (30 Dec 2026). -->
								<?php
									$player_urls = array(
										'AudioQuiz'    => 'https://bestefar.no/bestefar-audio/index.html?screen=1&show=%s&autostart=1',
										'VanligQuiz'   => 'https://bestefar.no/bestefar-plain/index.html?show=%s',
										'BildeQuiz'    => 'https://bestefar.no/bestefar-image/index.html?show=%s',
										'BilderMusikk' => 'https://bestefar.no/bestefar-imagemusic/index.html?show=%s',
										'Kryssord'     => 'https://bestefar.no/bestefar-crossword/index.html?id=%s',
									);
								?>
								<?php if(isset($player_urls[$quiz['quiz_type']])){ ?>
								<a class="quiz-start" href="<?php echo htmlspecialchars(isset($quiz['open_url']) ? $quiz['open_url'] : sprintf($player_urls[$quiz['quiz_type']], urlencode($quiz['external_id']))); ?>" target="_blank"" rel="noopener" title="Start quiz">
									<img src="<?php echo base_url('assets/frontend/images/playbutton.png'); ?>" alt="Start">
								</a>
								<?php }else{ ?>
								<span class="quiz-start" title="Kommer snart">
									<img src="<?php echo base_url('assets/frontend/images/playbutton.png'); ?>" alt="Start">
								</span>
								<?php } ?>
								<?php } ?>
							</span>
						</td>
					</tr>
				<?php } ?>
			<?php }else{ ?>
				<tr><td colspan="5" class="quiz-empty">Ingen spørreleker funnet.</td></tr>
			<?php } ?>
		</tbody>
	</table>
	</div>
	<!-- 20 quizzes per page, then the next page (client 19 Dec 2026). Filled by
	     sporreleker.js (paginateQuizCatalog); stays hidden with 20 or fewer. -->
	<nav class="quiz-pager" id="quizPager" aria-label="Sider" hidden></nav>

	<!-- Mobile-only: tapping a row opens this with the quiz's info and a print
	     button, since the table itself only shows Dato/Navn on phones. Filled
	     in by JS from the row's data-* attributes - see sporreleker.js.
	     Matches the client's 13 Oct mockup: yellow card, Utgitt meta line,
	     two-line info area, Skriv ut (green) + Start Quiz (red) side by side. -->
	<div class="quiz-mobile-modal" id="quizMobileModal">
		<div class="quiz-mobile-modal-inner">
			<button type="button" class="quiz-mobile-modal-close" onclick="document.getElementById('quizMobileModal').classList.remove('open')">×</button>
			<h2 class="qmm-name"></h2>
			<p class="qmm-meta">Utgitt: <span class="qmm-date"></span> – <span class="qmm-category"></span><span class="qmm-musictype-wrap"> – <span class="qmm-musictype"></span></span> – <span class="qmm-count"></span> spørsmål</p>
			<p class="qmm-info"></p>
			<div class="quiz-mobile-actions">
				<button type="button" class="quiz-mobile-print">Skriv ut</button>
				<button type="button" class="quiz-mobile-start" title="Kommer snart">Start Quiz</button>
			</div>
		</div>
	</div>

	<!-- "Skriv ut" on a PC: the print-out full screen, to read before printing (client 28 Dec
	     2026). Phones and iPad use their own PDF viewer instead. See openQuizPdf() in sporreleker.js. -->
	<div class="quiz-pdf-viewer" id="quizPdfViewer" role="dialog" aria-modal="true" aria-label="Utskrift">
		<div class="quiz-pdf-bar">
			<span class="quiz-pdf-title"></span>
			<button type="button" class="quiz-pdf-print">Skriv ut</button>
			<button type="button" class="quiz-pdf-close" aria-label="Lukk">Lukk &times;</button>
		</div>
		<p class="quiz-pdf-wait">Henter utskriften &hellip;</p>
		<p class="quiz-pdf-error">Kunne ikke vise utskriften. <a href="#" target="_blank" rel="noopener">Åpne den her</a></p>
		<iframe class="quiz-pdf-frame" title="Utskrift" src="about:blank"></iframe>
	</div>
</div>

<!-- The whole list is on the page now: show it once the Agency font is ready, so
     it appears in one go at its final size (the qc-wait script in <head> hid it
     and shows it after 3 s at the latest). Not run for AJAX sort/filter swaps. -->
<script id="qc-ready">
(function(){
	var show = function(){ document.documentElement.classList.remove('qc-wait'); };
	if (document.fonts && document.fonts.load) { document.fonts.load('16px agency_fbregular').then(show, show); } else { show(); }
})();
</script>
<?php /* ?v= = upload time of the file, so browsers fetch a new copy as soon as it changes (see views/frontend/index.php) */ ?>
<script src="<?php echo base_url('assets/frontend/js/sporreleker.js') . '?v=' . (int) @filemtime(FCPATH . 'assets/frontend/js/sporreleker.js'); ?>"></script>
