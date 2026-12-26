(() => {
  'use strict';
  const root = new URL('../', document.currentScript.src);
  const page = document.body.dataset.page;
  const url = path => new URL(path, root).href;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const asset = path => {
    if (typeof path !== 'string' || !path) return '';
    try {
      const parsed = new URL(path, root);
      return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : '';
    } catch { return ''; }
  };
  const phoneLink = (phone, className = 'contact-phone') => {
    const text = String(phone || '').trim();
    if (!/^\+?[0-9() .-]+$/.test(text) || text.replace(/\D/g, '').length < 7) return '';
    return `<a class="${className}" href="tel:${esc(text.replace(/[^+0-9]/g, ''))}"><span class="phone-label">전화</span> ${esc(text)}</a>`;
  };
  const projectUrl = project => url(`work/${encodeURIComponent(project.id)}/`);
  let state;

  function youtubeId(value) {
    if (!value || typeof value !== 'string') return null;
    const valid = id => /^[a-zA-Z0-9_-]{11}$/.test(id || '') ? id : null;
    if (valid(value)) return value;
    try {
      const link = new URL(value);
      if (!['http:', 'https:'].includes(link.protocol)) return null;
      const host = link.hostname.toLowerCase().replace(/^www\./, '');
      if (host === 'youtu.be') return valid(link.pathname.split('/')[1]);
      if (!['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) return null;
      const parts = link.pathname.split('/').filter(Boolean);
      if (['embed', 'shorts', 'live'].includes(parts[0])) return valid(parts[1]);
      return valid(link.searchParams.get('v'));
    } catch { return null; }
  }

  function renderChrome(profile = { name: 'HONGIK KIM', draft: true }) {
    const nav = [{ key: 'home', path: '', label: '메인' }, { key: 'gallery', path: 'gallery/', label: '갤러리' }, { key: 'about', path: 'about/', label: '소개 · 연락처' }];
    const navHtml = nav.map(item => `<a href="${url(item.path)}"${page === item.key || (page === 'project' && item.key === 'gallery') ? ' aria-current="page"' : ''}>${item.label}</a>`).join('');
    document.querySelector('#site-header').innerHTML = `<header class="site-header page-shell"><a class="brand" href="${url('')}" aria-label="${esc(profile.name)} 메인"><span class="monogram" aria-hidden="true">hk<span>.</span></span><span class="brand-name">${esc(profile.name)}<small>MOTION &amp; 3D</small></span></a><nav class="desktop-nav" aria-label="주 메뉴">${navHtml}</nav><a class="header-contact" href="${url('about/#contact')}">연락하기 <span aria-hidden="true">↗</span></a><button class="menu-toggle" type="button" aria-expanded="false" aria-controls="mobile-nav" aria-label="메뉴 열기"><span></span><span></span></button></header><nav id="mobile-nav" class="mobile-nav" aria-label="모바일 메뉴" hidden>${navHtml}</nav>${profile.draft ? '<div class="draft-label page-shell">DRAFT PORTFOLIO <span>실제 작업물 등록 전 · 샘플 이미지 포함</span></div>' : ''}`;
    document.querySelector('#site-footer').innerHTML = `<footer class="site-footer page-shell"><div class="footer-top"><a class="footer-name" href="${url('')}">${esc(profile.name)}<span class="accent">.</span></a><p>VIDEO / MOTION / 3D</p><a class="footer-contact" href="${url('about/#contact')}">소개 &amp; 연락처 <span aria-hidden="true">↗</span></a></div><div class="footer-bottom"><span>Copyright © 2026 김홍익. All rights reserved.</span><a class="footer-email" href="mailto:jopokleo@gmail.com">jopokleo@gmail.com</a><a class="footer-admin-entry" href="${url('admin/')}" aria-label="관리자 화면 열기" title="관리자"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg></a><a href="#" class="back-top">Back to top ↑</a></div></footer>`;
    const toggle = document.querySelector('.menu-toggle');
    const mobileNav = document.querySelector('#mobile-nav');
    const closeMenu = () => { mobileNav.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', '메뉴 열기'); };
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
      mobileNav.hidden = !open;
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !mobileNav.hidden) { closeMenu(); toggle.focus(); } });
    document.querySelector('.back-top')?.addEventListener('click', event => { event.preventDefault(); window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); document.querySelector('.brand').focus({ preventScroll: true }); });
  }

  function categoryLabels(project) { return project.categories.map(id => state.categories.find(item => item.id === id)?.label).filter(Boolean); }

  function card(project, index) {
    const preview = project.thumbnail || (project.cover.startsWith('/media/') ? project.cover + '?thumb=640' : project.cover);
    return `<article class="work-card"><a class="card-link" href="${projectUrl(project)}" aria-label="${esc(project.title)} 상세 보기${project.sample ? ' — 샘플' : ''}"><div class="card-image"><img src="${esc(asset(preview))}" data-original="${esc(asset(project.cover))}" alt="${esc(project.coverAlt || project.title)}" width="1672" height="941" loading="lazy" decoding="async">${project.sample ? '<span class="sample-badge">샘플 이미지</span>' : ''}</div><div class="card-caption"><h3>${esc(project.title)}</h3><div class="card-meta"><span>${esc(categoryLabels(project).join(' / '))}</span>${project.year ? `<span>${esc(project.year)}</span>` : ''}</div>${project.subtitle ? `<p>${esc(project.subtitle)}</p>` : ''}</div><span class="card-arrow" aria-hidden="true">↗</span></a></article>`;
  }

  function renderHome() {
    const profile = state.profile;
    const eyebrow = document.querySelector('.hero-copy .eyebrow');
    eyebrow.textContent = profile.heroEyebrow;
    eyebrow.hidden = !profile.heroEyebrow.trim();
    const disciplines = document.querySelector('.hero-disciplines');
    const labels = profile.heroDisciplines.map(label => label.trim()).filter(Boolean);
    disciplines.innerHTML = labels.map(label => `<span>${esc(label)}</span>`).join('');
    disciplines.hidden = labels.length === 0;
    const heroButton = document.querySelector('#hero-play-link');
    heroButton.innerHTML = `<span class="showreel-icon" aria-hidden="true">▶</span><span>${esc(profile.heroButtonLabel)}</span>`;
    heroButton.hidden = !profile.heroButtonLabel.trim();
    const videoId = youtubeId(profile.heroYoutubeUrl);
    const videoSection = document.querySelector('#hero-video');
    if (videoId && videoSection) {
      const params = new URLSearchParams({autoplay:matchMedia('(prefers-reduced-motion: reduce)').matches?'0':'1',mute:'0',enablejsapi:'1',origin:location.origin,loop:'1',playlist:videoId,playsinline:'1',controls:'1',rel:'0',hl:'ko'});
      videoSection.innerHTML = `<div class="hero-video-player"><iframe src="https://www.youtube-nocookie.com/embed/${videoId}?${esc(params.toString())}" title="대표 포트폴리오 영상" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><div class="hero-video-caption"><span>FEATURED FILM</span><a href="https://www.youtube.com/watch?v=${videoId}" target="_blank" rel="noopener noreferrer">유튜브에서 보기 ↗</a></div>`;
      videoSection.hidden = false;
      const iframe = videoSection.querySelector('iframe');
      const auto = params.get('autoplay') === '1';
      function attachPlayer() {
        if (!auto || !iframe.isConnected || !window.YT?.Player) return;
        let started = false;
        let retried = false;
        function startMuted(player) {
          if (started || retried || !iframe.isConnected || player.getPlayerState() === 1) return;
          retried = true;
          player.mute();
          player.playVideo();
        }
        new window.YT.Player(iframe, {events:{
          onReady({target}) {
            if (retried || started || target.getPlayerState() === 1) return;
            target.unMute();
            if (target.getVolume() === 0) target.setVolume(70);
            target.playVideo();
            // Some browsers leave a blocked player cued without firing an event.
            setTimeout(() => {
              if (!started && !retried && iframe.isConnected && [-1, 5].includes(target.getPlayerState())) startMuted(target);
            }, 2500);
          },
          onAutoplayBlocked({target}) { startMuted(target); },
          onStateChange({data}) { if (data === 1) started = true; }
        }});
      }
      if (auto && window.YT?.Player) attachPlayer();
      else if (auto) {
        const previous = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => { previous?.(); attachPlayer(); };
        const api = document.createElement('script');
        api.src = 'https://www.youtube.com/iframe_api';
        api.onerror = () => {
          if (!iframe.isConnected || window.YT?.Player) return;
          params.set('mute','1');
          params.delete('enablejsapi');
          iframe.src = 'https://www.youtube-nocookie.com/embed/' + videoId + '?' + params;
        };
        document.head.appendChild(api);
      }
      document.querySelector('#hero-work').hidden = true;
      const playLink = document.querySelector('#hero-play-link');
      playLink.href = 'https://www.youtube.com/watch?v=' + videoId;
      playLink.target = '_blank';
      playLink.rel = 'noopener noreferrer';

    }
    if (state.profile.heroTitle1 !== undefined) document.querySelector('#hero-title').innerHTML = `${esc(state.profile.heroTitle1)}<br><span>${esc(state.profile.heroTitle2)}</span>`;
    if (state.profile.heroDescription !== undefined) document.querySelector('.hero-description').textContent = state.profile.heroDescription;
    const featured = state.projects.filter(project => project.featured);
    const items = (featured.length ? featured : state.projects).slice(0, 3);
    const hero = items[0];
    if (!videoId) document.querySelector('#hero-work').innerHTML = hero ? `<a class="hero-frame" href="${projectUrl(hero)}" aria-label="${esc(hero.title)} 상세 보기"><img src="${esc(asset(hero.cover))}" alt="${esc(hero.coverAlt || hero.title)}" width="1672" height="941" fetchpriority="high"><div class="hero-frame-top"><span>FEATURED VISUAL / 01</span><span class="hero-arrow" aria-hidden="true">↗</span></div><div class="hero-frame-bottom"><div><span class="hero-project-type">${esc(categoryLabels(hero).join(' / '))}</span><h2>${esc(hero.subtitle || hero.title)}</h2></div>${hero.sample ? '<span class="sample-badge">샘플 이미지 · 실제 작업물 아님</span>' : ''}</div></a><div class="hero-footnote"><span>VISUAL STORYTELLING</span><span>01 — ${String(state.projects.length).padStart(2, '0')}</span></div>` : '<div class="empty-state"><p>첫 작업을 준비하고 있습니다.</p></div>';
    const filters = document.querySelector('#home-filters');
    filters.innerHTML = state.categories.map(c => `<button type="button" class="filter-button" data-category="${esc(c.id)}" aria-pressed="false">${c.parentId ? '↳ ' : ''}${esc(c.label)}</button>`).join('');
    const renderSelection = id => {
      const matches = state.projects.filter(p => id === 'all' || p.categories.some(c => c === id || state.categories.find(category => category.id === c)?.parentId === id));
      const ordered = [...matches].sort((a,b) => Number(b.featured) - Number(a.featured));
      filters.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.category === id)));
      document.querySelector('#selected-work').innerHTML = ordered.length ? ordered.slice(0,6).map(card).join('') : '<div class="empty-state"><p>이 카테고리의 작업을 준비하고 있습니다.</p></div>';
      document.querySelector('#home-work-count').textContent = `${Math.min(ordered.length,6)} / ${ordered.length}개 작업`;
    };
    filters.addEventListener('click', event => {const button = event.target.closest('button[data-category]'); if(button) renderSelection(button.dataset.category);});
    renderSelection('all');
    document.querySelector('#home-tools').innerHTML = state.profile.tools.map(tool => `<li>${esc(tool)}</li>`).join('');
    document.querySelector('#home-contact-role').textContent = state.profile.role;
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.profile.email || '') ? state.profile.email : '';
    document.querySelector('#home-contact').innerHTML = (email ? `<a class="contact-pill" href="mailto:${esc(encodeURIComponent(email))}">연락하기 <span aria-hidden="true">↗</span></a><p class="home-email">${esc(email)}</p>` : `<a class="contact-pill" href="${url('about/#contact')}">연락하기 <span aria-hidden="true">↗</span></a>`) + phoneLink(state.profile.phone);

  }

  function renderGallery() {
    const matches = (project, id) => id === 'all' || project.categories.some(category => category === id || state.categories.find(c => c.id === category)?.parentId === id);
    const requested = new URL(window.location.href).searchParams.get('category') || 'all';
    let active = state.categories.some(item => item.id === requested) ? requested : 'all';
    const filters = document.querySelector('#category-filters');
    filters.innerHTML = state.categories.map(category => `<button type="button" class="filter-button" data-category="${esc(category.id)}" aria-pressed="false">${category.parentId?'↳ ':''}${esc(category.label)} <span>${state.projects.filter(project => matches(project,category.id)).length}</span></button>`).join('');
    const grid = document.querySelector('#gallery-work');
    const count = document.querySelector('#work-count');
    count.setAttribute('aria-live','polite');
    const controls = document.createElement('div');
    controls.style.cssText='text-align:center;margin-top:36px';
    const more = document.createElement('button');
    more.className='solid-link';
    more.type='button';
    more.setAttribute('aria-controls','gallery-work');
    controls.append(more);
    grid.after(controls);
    let results = [], shown = 0;
    function appendPage() {
      const batch = results.slice(shown, shown + 12);
      grid.insertAdjacentHTML('beforeend', batch.map(card).join(''));
      shown += batch.length;
      controls.hidden = shown >= results.length;
      more.textContent = '작품 더 보기 (' + shown + ' / ' + results.length + ')';
      count.textContent = (shown < results.length ? shown + ' / ' : '') + results.length + '개 작업';
    }
    more.addEventListener('click', () => {
      const first = shown;
      appendPage();
      grid.children[first]?.querySelector('a')?.focus({preventScroll:true});
    });
    const applyFilter = (id, push = false) => {
      active = state.categories.some(item => item.id === id) ? id : 'all';
      filters.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.category === active)));
      const projects = state.projects.filter(project => matches(project,active));
      results = projects; shown = 0;
      grid.innerHTML = projects.length ? '' : '<div class="empty-state"><p>이 카테고리의 작업을 준비하고 있습니다.</p></div>';
      appendPage();
      document.querySelector('#sample-note').hidden = !projects.some(project => project.sample);
      if (push) { const next = new URL(window.location.href); if (active === 'all') next.searchParams.delete('category'); else next.searchParams.set('category', active); history.pushState({}, '', next); }
    };
    filters.addEventListener('click', event => { const button = event.target.closest('button[data-category]'); if (button) applyFilter(button.dataset.category, true); });
    window.addEventListener('popstate', () => applyFilter(new URL(window.location.href).searchParams.get('category') || 'all'));
    applyFilter(active);
  }

  function renderAbout() {
    const { profile } = state;
    const careerText = document.querySelector('#career-content');
    const careerToggle = document.querySelector('#career-toggle');
    const details = (profile.careerDetails || '').trim();
    careerText.textContent = details || '경력 및 이력기술사항은 준비 중입니다.';
    careerText.classList.toggle('is-empty', !details);
    let expanded = false;
    const syncCareerToggle = () => {
      const lineHeight = parseFloat(getComputedStyle(careerText).lineHeight);
      const overflows = careerText.scrollHeight > lineHeight * 5 + 1;
      careerToggle.hidden = !details || (!expanded && !overflows);
    };
    careerToggle.addEventListener('click', () => {
      expanded = !expanded;
      careerText.classList.toggle('is-collapsed', !expanded);
      careerToggle.setAttribute('aria-expanded', String(expanded));
      careerToggle.innerHTML = expanded ? '접기 <span aria-hidden="true">↑</span>' : '전체 보기 <span aria-hidden="true">↓</span>';
      syncCareerToggle();
      if (!expanded) {
        const bounds = careerToggle.getBoundingClientRect();
        if (bounds.top < 0 || bounds.bottom > window.innerHeight) careerToggle.scrollIntoView({block:'nearest'});
      }
    });
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(syncCareerToggle);
      observer.observe(careerText);
      window.addEventListener('pagehide', () => observer.disconnect(), {once:true});
    } else {
      window.addEventListener('resize', syncCareerToggle);
    }
    if (document.fonts) document.fonts.ready.then(syncCareerToggle);
    syncCareerToggle();
    document.querySelector('#about-content').innerHTML = `<div class="about-identity"><p class="eyebrow">HELLO, I'M</p><h2>${esc(profile.name)}</h2><p>${esc(profile.role)}</p></div><div class="about-copy"><h2>이야기를 이해하고,<br>장면으로 표현합니다.</h2><p>${esc(profile.bio)}</p><div class="tools-block"><h3>사용 도구</h3><div class="tool-list">${(profile.tools || []).map(tool => `<span>${esc(tool)}</span>`).join('')}</div></div>${profile.draft ? '<p class="draft-note">경력과 자기소개는 최종 확인 전입니다.</p>' : ''}</div>`;
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email || '') ? profile.email : '';
    const resume = asset(profile.resumeUrl);
    document.querySelector('#contact-content').innerHTML = `${email ? `<a class="email-link" href="mailto:${esc(encodeURIComponent(email))}">${esc(email)} <span aria-hidden="true">↗</span></a>` : '<p class="contact-pending">이메일 주소 등록 전</p>'}${phoneLink(profile.phone)}${resume ? `<a class="text-link resume-link" href="${esc(resume)}" target="_blank" rel="noopener noreferrer">이력서 보기 ↗</a>` : ''}`;
  }

  function addMyboxHelp(container, viewer) {
    const help = document.createElement('div');
    help.className = 'video-help';
    help.innerHTML = '<p>폴더만 열리면 영상 주소를 복사해 브라우저의 시크릿 창에서 열어 보세요.</p><button type="button" style="color:var(--text);white-space:nowrap;text-decoration:underline;cursor:pointer">영상 주소 복사</button>';
    const copy = help.querySelector('button');
    copy.setAttribute('aria-live', 'polite');
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(viewer);
        copy.textContent = '주소 복사 완료';
      } catch {
        let field = help.querySelector('textarea');
        if (!field) {
          field = document.createElement('textarea');
          field.readOnly = true;
          field.setAttribute('aria-label', 'MYBOX 영상 주소');
          field.value = viewer;
          field.style.cssText = 'width:100%;min-height:6rem;overflow-wrap:anywhere';
          help.append(field);
        }
        copy.textContent = '주소 직접 복사';
        field.focus();
        field.select();
      }
    });
    container.querySelector('#video-container').after(help);
  }

  function renderProject() {
    const id = document.body.dataset.projectId;
    const project = state.projects.find(item => item.id === id);
    const container = document.querySelector('#project-content');
    if (!project) { container.innerHTML = `<div class="empty-state"><h1>작품을 찾을 수 없습니다.</h1><a class="text-link" href="${url('gallery/')}">갤러리로 돌아가기 ↗</a></div>`; return; }
    const videoId = youtubeId(project.youtubeUrl);
    const invalidVideo = project.youtubeUrl && !videoId;
    let viewer = '';
    try {
      const u = new URL(project.youtubeUrl);
      if (u.origin === 'https://mybox.naver.com' && !u.username && !u.password &&
          /^\/share\/list\/viewer\/[\w=-]+\/?$/.test(u.pathname) && u.searchParams.get('shareKey')?.trim()) viewer = u.href;
    } catch { /* Empty address or bare YouTube ID. */ }
    const videoHtml = viewer ? `<a class="video-poster" style="display:block" href="${esc(viewer)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(project.title)} 네이버 MYBOX에서 보기 (새 창)"><img src="${esc(asset(project.cover))}" alt="${esc(project.coverAlt || project.title)}" width="1672" height="941"><span class="play-circle" aria-hidden="true">▶</span><span class="video-action-label">영상 보기 ↗<span>NAVER MYBOX</span></span></a>` : videoId ? `<button class="video-poster" type="button" id="load-video" aria-label="${esc(project.title)} 유튜브 영상 재생"><img src="${esc(asset(project.cover))}" alt="${esc(project.coverAlt || project.title)}" width="1672" height="941"><span class="play-circle" aria-hidden="true">▶</span><span class="video-action-label">영상 재생<span>YouTube</span></span></button>` : `<div class="video-placeholder"><img src="${esc(asset(project.cover))}" alt="${esc(project.coverAlt || project.title)}" width="1672" height="941"><div class="video-placeholder-caption"><span>${invalidVideo ? '영상 주소 확인 필요' : '영상 등록 전'}</span><p>${invalidVideo ? '영상 주소를 확인해 주세요.' : ''}</p></div></div>`;
    const intro = (project.summary || '').trim();
    const bodyText = project.overview || '';
    const description = bodyText.trim().replace(/\s+/g,' ').startsWith(intro.replace(/\s+/g,' ')) ? bodyText : [intro,bodyText].filter(Boolean).join('\n\n');
    const hasInfo = description || project.roles?.length || project.tools?.length || project.year;
    const images = Array.isArray(project.images) ? project.images.filter(item => asset(item.src)) : [];
    const next = state.projects[(state.projects.indexOf(project) + 1) % state.projects.length];
    container.innerHTML = `<a class="breadcrumb" href="${url('gallery/')}"><span aria-hidden="true">←</span> 전체 작업</a><header class="project-heading"><p class="eyebrow">${esc(categoryLabels(project).join(' / '))}${project.year ? ' · ' + esc(project.year) : ''}</p><h1>${esc(project.title)}</h1><p>${esc(project.subtitle || '')}</p></header>${project.sample ? '<p class="project-sample-notice">샘플 프로젝트입니다. 아래 AI 생성 이미지는 실제 작업물이 아닙니다.</p>' : ''}<div id="video-container" class="video-container">${videoHtml}</div>${videoId ? `<div class="video-help"><p>재생이 제한되면 유튜브에서 확인해 주세요.</p><a href="https://www.youtube.com/watch?v=${videoId}" target="_blank" rel="noopener noreferrer">유튜브에서 보기 ↗</a></div>` : ''}<section class="project-info"><div class="project-overview"><p class="eyebrow">PROJECT OVERVIEW</p><h2>프로젝트 소개</h2><p style="white-space:pre-line">${esc(description)}</p></div><dl class="project-specs"><div><dt>담당 업무</dt><dd>${(project.roles || []).map(esc).join('<br>') || '—'}</dd></div><div><dt>사용 도구</dt><dd>${(project.tools || []).map(esc).join('<br>') || '—'}</dd></div><div><dt>제작 연도</dt><dd>${project.year ? esc(project.year) : '등록 전'}</dd></div></dl></section>${project.process?.length ? `<section class="process-section"><p class="eyebrow">BEHIND THE SCENES</p>${project.process.map(item => `<div class="process-row"><h2>${esc(item.title)}</h2><p>${esc(item.text)}</p></div>`).join('')}</section>` : ''}${images.length ? `<section class="project-stills" aria-label="작업 이미지">${images.map(item => `<figure><img src="${esc(asset(item.src))}" alt="${esc(item.alt || project.title)}" loading="lazy" decoding="async" width="1672" height="941">${item.caption ? `<figcaption>${esc(item.caption)}</figcaption>` : ''}</figure>`).join('')}</section>` : ''}<nav class="project-navigation" aria-label="작품 탐색"><a href="${url('gallery/')}">갤러리로 돌아가기</a>${next && next.id !== project.id ? `<a class="next-project" href="${projectUrl(next)}"><span>다음 작업</span>${esc(next.title)} <span aria-hidden="true">↗</span></a>` : ''}</nav>`;
    if (viewer) addMyboxHelp(container, viewer);
    if (!hasInfo) container.querySelector('.project-info')?.remove();
    if (!project.youtubeUrl) container.querySelector('.video-placeholder-caption')?.remove();
    document.querySelector('#load-video')?.addEventListener('click', () => {
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1`;
      frame.title = `${project.title} — YouTube 영상`;
      frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      document.querySelector('#video-container').replaceChildren(frame);
      frame.focus();
    });
  }

  function errorState() {
    const target = document.querySelector('#selected-work, #gallery-work, #about-content, #project-content');
    if (!target) return;
    target.innerHTML = '<div class="empty-state" role="alert"><h2>작품 정보를 불러오지 못했습니다.</h2><p>잠시 후 다시 시도해 주세요.</p><button class="solid-link" id="retry-load" type="button">다시 불러오기</button></div>';
    document.querySelector('#retry-load')?.addEventListener('click', () => window.location.reload());
  }

  document.addEventListener('error', event => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.dataset.original) {
      const original = img.dataset.original;
      delete img.dataset.original;
      if (img.src !== original) img.src = original;
    }
  }, true);
  renderChrome();
  fetch(url('api/portfolio'), { cache: 'no-store' }).then(response => { if (!response.ok) throw new Error('Content unavailable'); return response.json(); }).then(data => {
    if (!data.profile || !Array.isArray(data.projects) || !Array.isArray(data.categories)) throw new Error('Invalid content');
    state = data;
    renderChrome(state.profile);
    if (page === 'home') renderHome();
    else if (page === 'gallery') renderGallery();
    else if (page === 'about') renderAbout();
    else if (page === 'project') renderProject();
  }).catch(errorState);
})();
