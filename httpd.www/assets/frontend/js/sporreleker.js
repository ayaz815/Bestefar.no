// Quiz types that have a PDF, and the api.bestefar.no route segment serving it.
var QUIZ_PDF_PATH = {AudioQuiz: 'forms', VanligQuiz: 'plain-quiz', BildeQuiz: 'image-quiz', BilderMusikk: 'image-music', Kryssord: 'crossword'};
function quizPdfUrl(category, id){
	return 'https://api.bestefar.no/api/' + QUIZ_PDF_PATH[category] + '/pdf/' + encodeURIComponent(id);
}

// Phones and tablets (iPad): touch screen without a mouse. They list only the
// categories the server did not mark data-touch-hidden (client 19 Dec 2026:
// AudioQuiz + VanligQuiz). Same test as the @media rule in sporreleker.css.
function quizTouchDevice(){
	return !!(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
}

// 20 quizzes per page, then the next page (client 19 Dec 2026). Shows page
// `page` of the rows this device lists, updates the "1 - 20" count and the
// pager buttons. Run on load and after every AJAX sort/filter swap (page 1).
var QUIZ_PAGE_SIZE = 20;
function paginateQuizCatalog(page){
	var table = document.querySelector('.quiz-table');
	if(!table){ return; }
	var touch = quizTouchDevice();
	var rows = Array.prototype.filter.call(table.querySelectorAll('tbody .quiz-row'), function(row){
		return !(touch && row.hasAttribute('data-touch-hidden'));
	});
	var pages = Math.max(1, Math.ceil(rows.length / QUIZ_PAGE_SIZE));
	page = Math.min(Math.max(1, page || 1), pages);
	var first = (page - 1) * QUIZ_PAGE_SIZE;
	var last = Math.min(first + QUIZ_PAGE_SIZE, rows.length);
	rows.forEach(function(row, i){ row.classList.toggle('qc-off', i < first || i >= last); });
	table.classList.add('qc-paged');

	var count = document.querySelector('.quiz-catalog-count');
	if(count){ count.textContent = rows.length ? (first + 1) + ' - ' + last : '0'; }
	var mobileCount = document.querySelector('.quiz-mobile-count');
	if(mobileCount){ mobileCount.textContent = rows.length; }

	// Every row of this list is hidden on this device: say so, like the server does.
	var body = table.querySelector('tbody');
	var empty = table.querySelector('.quiz-empty-touch');
	if(!rows.length && table.querySelector('.quiz-row') && !empty && body){
		empty = document.createElement('tr');
		empty.className = 'quiz-empty-touch';
		empty.innerHTML = '<td colspan="5" class="quiz-empty">Ingen spørreleker funnet.</td>';
		body.appendChild(empty);
	}

	var pager = document.getElementById('quizPager');
	if(!pager){ return; }
	pager.innerHTML = '';
	pager.hidden = pages < 2;
	if(pages < 2){ return; }
	var button = function(label, target, title){
		var b = document.createElement('button');
		b.type = 'button';
		b.textContent = label;
		if(title){ b.setAttribute('aria-label', title); }
		if(target === page && label === String(page)){
			b.className = 'active';
			b.setAttribute('aria-current', 'page');
		}else if(target < 1 || target > pages){
			b.disabled = true;
		}else{
			b.addEventListener('click', function(){
				paginateQuizCatalog(target);
				var top = document.querySelector('.quiz-catalog');
				if(top && top.scrollIntoView){ top.scrollIntoView({ block: 'start' }); }
			});
		}
		pager.appendChild(b);
	};
	button('‹', page - 1, 'Forrige side');
	for(var p = 1; p <= pages; p++){ button(String(p), p); }
	button('›', page + 1, 'Neste side');
}

function quizInfoToggle(btn){
	var wasOpen = btn.classList.contains('open');
	document.querySelectorAll('.quiz-info.open').forEach(function(el){ el.classList.remove('open'); });
	if(!wasOpen){ btn.classList.add('open'); }
}
document.addEventListener('click', function(e){
	if(!e.target.closest('.quiz-info')){
		document.querySelectorAll('.quiz-info.open').forEach(function(el){ el.classList.remove('open'); });
	}
	if(!e.target.closest('#quizFilter')){
		var f = document.getElementById('quizFilter');
		if(f){ f.classList.remove('open'); }
	}
});

// Wires up the mobile row-tap popup and the filter dropdown toggle. Called
// once on load and again after every AJAX swap (see loadQuizCatalog below),
// since those replace the whole .quiz-catalog markup with fresh elements
// that have no listeners on them yet.
function initQuizCatalogInteractions(){
	// Mobile only: the table shows just Dato/Navn there, so tapping a row opens
	// a popup with the rest (Kategorier, Ant spørsmål, info, a print button) -
	// filled from the row's own data-* attributes, no extra request needed.
	document.querySelectorAll('.quiz-row').forEach(function(row){
		row.addEventListener('click', function(){
			if(window.innerWidth > 767){ return; }
			// Only quiz types with a player and/or a PDF get the popup.
			var playerUrls = {
				AudioQuiz: 'https://bestefar.no/bestefar-audio/index.html?screen=1&show={id}&autostart=1',
				VanligQuiz: 'https://bestefar.no/bestefar-plain/index.html?show={id}',
				BildeQuiz: 'https://bestefar.no/bestefar-image/index.html?show={id}',
				BilderMusikk: 'https://bestefar.no/bestefar-imagemusic/index.html?show={id}',
				Kryssord: 'https://bestefar.no/bestefar-crossword/index.html?id={id}'
			};
			// With access control on, the row says where Start goes (data-start-url)
			// or that it is locked (data-locked + data-lock-message).
			var locked = row.dataset.locked === '1';
			var playerUrl = locked ? null : (row.dataset.startUrl || playerUrls[row.dataset.category]);
			var pdfPath = locked ? null : QUIZ_PDF_PATH[row.dataset.category];
			if(!playerUrl && !pdfPath && !locked){ return; }
			var modal = document.getElementById('quizMobileModal');
			if(!modal){ return; }
			modal.querySelector('.qmm-name').textContent = row.dataset.name || '';
			modal.querySelector('.qmm-date').textContent = row.dataset.date || '';
			modal.querySelector('.qmm-category').textContent = row.dataset.category || '';
			modal.querySelector('.qmm-count').textContent = row.dataset.count || '';
			modal.querySelector('.qmm-info').textContent = locked ? row.dataset.lockMessage : (row.dataset.info || '');
			// Music Type (Musikk/Talemåte/Lyd) only applies to AudioQuiz - the
			// wrap span is hidden entirely for other categories instead of
			// showing an empty " – " gap.
			var musicType = row.dataset.musictype || '';
			modal.querySelector('.qmm-musictype').textContent = musicType;
			modal.querySelector('.qmm-musictype-wrap').style.display = musicType ? '' : 'none';
			var quizId = row.dataset.id || '';

			// Skriv ut: types with a server-generated PDF (see QUIZ_PDF_PATH) show it
			// full screen first (openQuizPdf); the button is hidden for the rest.
			var printBtn = modal.querySelector('.quiz-mobile-print');
			if(printBtn){
				printBtn.style.display = pdfPath ? '' : 'none';
				printBtn.onclick = pdfPath ? function(){
					openQuizPdf(row.dataset.pdfUrl || quizPdfUrl(row.dataset.category, quizId), row.dataset.name);
				} : null;
			}

			// Start Quiz: the live player already supports loading any quiz by
			// ID via ?show=<id> (used by the generator's own Preview and share
			// buttons), so this reuses that instead of needing a new endpoint.
			var startBtn = modal.querySelector('.quiz-mobile-start');
			if(startBtn){
				startBtn.style.display = playerUrl ? '' : 'none';
				startBtn.onclick = playerUrl ? function(){
					window.location.href = playerUrl.replace('{id}', encodeURIComponent(quizId));
				} : null;
			}

			modal.classList.add('open');
		});
	});
	var quizMobileModal = document.getElementById('quizMobileModal');
	if(quizMobileModal){
		quizMobileModal.addEventListener('click', function(e){
			if(e.target === quizMobileModal){ quizMobileModal.classList.remove('open'); }
		});
	}
}

// AJAX filter/sort - clicking a category or a column header used to be a
// plain link, so every change reloaded the whole page: header, nav, footer
// all flashed and the scroll position reset, which read as the table
// "jumping". This fetches just the table markup (the controller returns the
// partial view for an X-Requested-With: XMLHttpRequest request - see
// Home::sporreleker()) and fades it in in place instead, updating the URL
// with pushState so filters/sorting stay bookmarkable and back/forward work.
function loadQuizCatalog(url, pushState){
	var container = document.querySelector('.quiz-catalog');
	if(!container){ window.location.href = url; return; }

	fetch(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } })
		.then(function(res){
			if(!res.ok){ throw new Error('Request failed: ' + res.status); }
			return res.text();
		})
		.then(function(html){
			container.style.opacity = '0';
			setTimeout(function(){
				var wrapper = document.createElement('div');
				wrapper.innerHTML = html;
				var newContainer = wrapper.querySelector('.quiz-catalog');
				if(newContainer){
					container.replaceWith(newContainer);
					newContainer.style.opacity = '0';
					requestAnimationFrame(function(){
						newContainer.style.opacity = '1';
					});
					initQuizCatalogInteractions();
					bindQuizCatalogLinks();
					paginateQuizCatalog(1);
				}
				if(pushState !== false){
					history.pushState({ quizCatalog: true }, '', url);
				}
			}, 150);
		})
		.catch(function(){
			// Fetch failed for any reason (offline, server error) - fall back
			// to a normal navigation rather than silently doing nothing.
			window.location.href = url;
		});
}

// Intercepts clicks on the filter dropdown links and the column sort
// headers (both plain <a href> elements rendered by the PHP view) and
// routes them through loadQuizCatalog() instead of a full navigation.
function bindQuizCatalogLinks(){
	document.querySelectorAll('.quiz-filter-menu a, .quiz-table thead a').forEach(function(a){
		a.addEventListener('click', function(e){
			e.preventDefault();
			loadQuizCatalog(a.getAttribute('href'));
		});
	});
}

document.querySelector('.quiz-catalog').style.transition = 'opacity 0.15s ease';
initQuizCatalogInteractions();
bindQuizCatalogLinks();
paginateQuizCatalog(1);

window.addEventListener('popstate', function(){
	loadQuizCatalog(window.location.href, false);
});

// "Skriv ut" shows the print-out first (client 28 Dec 2026: "have the print out sheets up
// in full screen (on phone and laptop) when clicking on Skriv ut ... to be able to read them
// before printing"). Phones and iPad: the PDF opens in the device's own full-screen PDF
// viewer (Share -> Skriv ut there). PC: a full-screen viewer on this page, #quizPdfViewer in
// sporreleker.php, with "Skriv ut" (the browser's print dialog) and "Lukk".
function quizIsMobileDevice(){
	return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
		(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

var quizPdfView = {token: 0, blobUrl: null};

function openQuizPdf(url, name){
	var viewer = document.getElementById('quizPdfViewer');
	if(quizIsMobileDevice() || !viewer){
		// Inside the click itself, so no popup blocker stops it.
		if(!window.open(url, '_blank')){ window.location.href = url; }
		return;
	}
	var token = ++quizPdfView.token;
	viewer.querySelector('.quiz-pdf-title').textContent = name || '';
	viewer.querySelector('.quiz-pdf-error a').href = url;
	viewer.classList.remove('failed');
	viewer.classList.add('open', 'loading');
	document.documentElement.classList.add('quiz-pdf-open');
	// Also inside the click: browsers only allow full screen right after a click.
	if(viewer.requestFullscreen && !document.fullscreenElement){
		var asked = viewer.requestFullscreen();
		if(asked && asked.catch){ asked.catch(function(){}); }
	}
	fetch(url).then(function(r){
		if(!r.ok){ throw new Error('pdf ' + r.status); }
		return r.blob();
	}).then(function(blob){
		if(token !== quizPdfView.token){ return; } // closed, or another quiz opened meanwhile
		quizPdfView.blobUrl = URL.createObjectURL(blob.type === 'application/pdf' ? blob : new Blob([blob], {type: 'application/pdf'}));
		viewer.querySelector('.quiz-pdf-frame').src = quizPdfView.blobUrl + '#view=FitH';
		viewer.classList.remove('loading');
	}).catch(function(){
		if(token !== quizPdfView.token){ return; }
		viewer.classList.remove('loading');
		viewer.classList.add('failed');
	});
}

function closeQuizPdf(){
	var viewer = document.getElementById('quizPdfViewer');
	quizPdfView.token++;
	if(viewer){
		viewer.classList.remove('open', 'loading', 'failed');
		viewer.querySelector('.quiz-pdf-frame').src = 'about:blank';
		if(document.fullscreenElement === viewer && document.exitFullscreen){
			var left = document.exitFullscreen();
			if(left && left.catch){ left.catch(function(){}); }
		}
	}
	document.documentElement.classList.remove('quiz-pdf-open');
	if(quizPdfView.blobUrl){ URL.revokeObjectURL(quizPdfView.blobUrl); quizPdfView.blobUrl = null; }
}

function printOpenQuizPdf(){
	var viewer = document.getElementById('quizPdfViewer');
	if(!viewer || !quizPdfView.blobUrl){ return; }
	try{
		var win = viewer.querySelector('.quiz-pdf-frame').contentWindow;
		win.focus();
		win.print();
	}catch(e){
		window.open(quizPdfView.blobUrl, '_blank');
	}
}

// Table PDF icon, the popup's "Skriv ut" and the viewer's own buttons. The icon's href
// stays as the no-JS fallback.
document.addEventListener('click', function(e){
	var t = e.target;
	if(!t || !t.closest){ return; }
	var a = t.closest('a.quiz-pdf');
	var row = a && a.closest('.quiz-row');
	if(row && row.dataset.id){
		e.preventDefault();
		e.stopPropagation();
		openQuizPdf(a.href, row.dataset.name);
		return;
	}
	if(t.closest('.quiz-pdf-close')){ closeQuizPdf(); return; }
	if(t.closest('.quiz-pdf-print')){ printOpenQuizPdf(); }
}, true);

document.addEventListener('keydown', function(e){
	var viewer = document.getElementById('quizPdfViewer');
	if(e.key === 'Escape' && viewer && viewer.classList.contains('open')){ closeQuizPdf(); }
});

// Leaving full screen (Esc, or the browser's own button) closes the viewer too.
document.addEventListener('fullscreenchange', function(){
	var viewer = document.getElementById('quizPdfViewer');
	if(!document.fullscreenElement && viewer && viewer.classList.contains('open')){ closeQuizPdf(); }
});
