/* JS Step 앱 본체: 라우팅, 렌더링, 퀴즈 채점, 진도 저장 */
(function () {
  'use strict';

  // ───────────────────────── 데이터 ─────────────────────────
  const COURSE = window.COURSE;
  const PART = COURSE.parts[0];
  const CHAPTERS = [];             // 평탄화된 챕터 목록
  PART.sections.forEach(sec => sec.chapters.forEach(([id, title]) => CHAPTERS.push({ id, title, section: sec })));
  const byId = Object.fromEntries(CHAPTERS.map((c, i) => [c.id, Object.assign(c, { index: i })]));
  const cache = {};

  // 챕터 파일은 tools/build-chapters.js 로 인코딩되어 있다(정답이 바로 눈에 띄지 않게 하는 난독화일 뿐 보안 장치는 아님).
  const PACK_KEY = new TextEncoder().encode('jsstep:v1:9f3c');
  function unpack(b64) {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) ^ PACK_KEY[i % PACK_KEY.length];
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  window.JSI = {
    chapter(def) { cache[def.id] = def; },               // 인코딩 전 원본 형식(검수용)
    pack(id, data) { try { cache[id] = unpack(data); } catch (e) { console.error('챕터 해독 실패', id, e); } }
  };

  // 실패하면 캐시를 피해 한 번 더 시도한다. 그래도 없으면 null (화면에서 '불러오지 못함' 안내).
  function loadChapter(id, retried) {
    if (cache[id]) return Promise.resolve(cache[id]);
    return new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = 'data/chapters/' + id + '.js' + (retried ? '?r=' + Date.now() : '');
      const fail = () => { s.remove(); if (!retried) loadChapter(id, true).then(resolve); else resolve(null); };
      s.onload = () => cache[id] ? resolve(cache[id]) : fail();
      s.onerror = fail;
      document.body.appendChild(s);
    });
  }

  // ───────────────────────── 진도 저장 (프로필별 localStorage) ─────────────────────────
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('저장 공간에 기록하지 못했습니다: ' + e.message); } }
  };
  let profile = LS.get('jsstep.current', null);
  let progress = null;
  function progressKey() { return 'jsstep.progress.' + profile; }
  // 진도 변조 감지: 저장할 때 서명을 같이 남기고, 읽을 때 맞는지 확인한다.
  // 키가 앱 코드 안에 있으므로 작정하고 고치면 막을 수 없다. 손으로 JSON을 고치는 정도의 장난을 막는 용도.
  const SIG_SALT = 'jsstep-sig:4b7e1d';
  function sign(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57; const t = SIG_SALT + str;
    for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
  function emptyProgress() { return { chapters: {}, last: null }; }
  function loadProgress() {
    const key = progressKey();
    let raw = null; try { raw = localStorage.getItem(key); } catch (e) { /* 저장소 접근 불가 */ }
    if (!raw) { progress = emptyProgress(); return; }
    const sig = LS.get(key + '.sig', null);
    try { progress = JSON.parse(raw); } catch (e) { progress = emptyProgress(); return; }
    if (sig === null) { LS.set(key + '.sig', sign(raw)); return; } // 서명 도입 전 기록: 한 번만 그대로 인정하고 서명한다
    if (sig !== sign(raw)) {
      try { localStorage.setItem(key + '.tampered.' + Date.now(), raw); } catch (e) { /* 무시 */ }
      progress = emptyProgress(); saveProgress();
      setTimeout(() => toast('진도 기록이 앱 밖에서 바뀐 것 같아 처음부터 다시 시작합니다.'), 300);
    }
  }
  function saveProgress() {
    const raw = JSON.stringify(progress);
    try { localStorage.setItem(progressKey(), raw); localStorage.setItem(progressKey() + '.sig', JSON.stringify(sign(raw))); }
    catch (e) { toast('저장 공간에 기록하지 못했습니다: ' + e.message); }
    renderTopProgress();
  }
  function chState(id) { return progress.chapters[id] || (progress.chapters[id] = { quiz: {}, done: false, visited: false }); }
  function profiles() { return LS.get('jsstep.profiles', []); }

  // ───────────────────────── 유틸 ─────────────────────────
  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function toast(msg) {
    const t = el('<div class="toast">' + esc(msg) + '</div>');
    document.body.appendChild(t); setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
  }
  function shuffle(a, seed) {
    a = a.slice(); let s = seed || 7;
    for (let i = a.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor(s / 233280 * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // 인라인 마크다운: `code`, **bold**
  function inline(s) {
    // 코드 조각을 먼저 빼 두어야 코드 안의 ** 같은 기호가 굵게 처리되지 않는다
    const codes = [];
    return esc(s)
      .replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; })
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\u0000(\d+)\u0000/g, (m, i) => '<code>' + codes[+i] + '</code>');
  }
  // 블록 마크다운: 문단, 목록, 표, 코드블록, ### 제목
  function md(src) {
    if (!src) return '';
    const lines = String(src).replace(/^\n+|\s+$/g, '').split('\n');
    let out = '', i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (/^```/.test(line)) {
        const buf = []; i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++; out += codeBlock(buf.join('\n')); continue;
      }
      if (/^#{2,4}\s/.test(line)) { out += '<h4>' + inline(line.replace(/^#+\s/, '')) + '</h4>'; i++; continue; }
      if (/^\|/.test(line)) {
        const rows = [];
        while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
        const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        out += '<table class="md-table"><thead><tr>' + cells(rows[0]).map(c => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>' +
          rows.slice(2).map(r => '<tr>' + cells(r).map(c => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
        continue;
      }
      if (/^\s*[-*]\s/.test(line) || /^\s*\d+\.\s/.test(line)) {
        const ordered = /^\s*\d+\.\s/.test(line);
        const items = [];
        while (i < lines.length && (/^\s*[-*]\s/.test(lines[i]) || /^\s*\d+\.\s/.test(lines[i]))) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s/, ''));
        out += (ordered ? '<ol>' : '<ul>') + items.map(x => '<li>' + inline(x) + '</li>').join('') + (ordered ? '</ol>' : '</ul>');
        continue;
      }
      if (!line.trim()) { i++; continue; }
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^(```|\||#{2,4}\s|\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])) buf.push(lines[i++]);
      out += '<p>' + inline(buf.join(' ')) + '</p>';
    }
    return out;
  }
  function highlight(code) {
    const node = document.createElement('pre');
    node.className = 'cm-s-default code-pre';
    if (window.CodeMirror && CodeMirror.runMode) CodeMirror.runMode(code, 'javascript', node); else node.textContent = code;
    return node.outerHTML;
  }
  function codeBlock(code, extraBtn) {
    return '<div class="code-block">' + highlight(code) + (extraBtn || '') + '</div>';
  }

  // ───────────────────────── 상단바, 목차 ─────────────────────────
  function chapterStatus(id) {
    const st = progress.chapters[id];
    if (st && st.done) return 'done';
    if (!isUnlocked(id)) return 'locked';
    if (!st) return 'todo';
    return st.visited ? 'doing' : 'todo';
  }
  // 잠금: 바로 앞 Step을 끝내야 다음 Step이 열린다.
  // index.html?preview 로 열면 잠금 해제(검수용). 공개 배포 주소에서는 동작하지 않고, 내 컴퓨터에서 파일로 열 때만 켜진다.
  const PREVIEW = /[?&]preview\b/.test(location.search) && (location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname));
  function isUnlocked(id) {
    if (PREVIEW) return true;
    const i = byId[id].index;
    if (i === 0) return true;
    const prev = progress.chapters[CHAPTERS[i - 1].id];
    return !!(prev && prev.done) || !!(progress.chapters[id] && progress.chapters[id].done);
  }

  // ───────────────────────── 성취도와 스티커 ─────────────────────────
  // 문항 점수(사용자 결정): 1번 만에 맞히면 100, 2번째 60, 3번째 이후 20
  const SCORE_BY_TRY = [100, 60, 20];
  function questionScore(r) { return r && r.solvedIn ? SCORE_BY_TRY[Math.min(r.solvedIn, 3) - 1] : 0; }
  function chapterScore(ch, st) {
    const n = (ch.quiz || []).length; if (!n) return 100;
    let sum = 0; for (let i = 0; i < n; i++) sum += questionScore(st.quiz[i]);
    return Math.round(sum / n);
  }
  function stickersFor(score) { return score >= 80 ? 3 : score >= 50 ? 2 : score >= 30 ? 1 : 0; }
  function totalStickers() { return Object.values(progress.chapters).reduce((a, s) => a + (s.stickers || 0), 0); }
  // 칭찬스티커: 빨간 "참 잘했어요" 도장(12/9 시안 A 확정). tiny는 글자 없이 별만.
  const STAR = '<path d="M100 40 l7.6 15.4 17 2.5 -12.3 12 2.9 16.9 -15.2-8 -15.2 8 2.9-16.9 -12.3-12 17-2.5z" fill="#e03131"/>';
  function stickerHtml(cls) {
    const tiny = /\btiny\b/.test(cls || '');
    const body = tiny
      ? '<circle cx="100" cy="100" r="90" fill="#fff5f5" stroke="#e03131" stroke-width="14"/><g transform="translate(-100 -34) scale(2)">' + STAR + '</g>'
      : '<g transform="rotate(-8 100 100)"><circle cx="100" cy="100" r="92" fill="#fff5f5"/><circle cx="100" cy="100" r="88" fill="none" stroke="#e03131" stroke-width="7"/>' +
        '<circle cx="100" cy="100" r="74" fill="none" stroke="#e03131" stroke-width="2.5"/>' + STAR +
        '<text x="100" y="122" text-anchor="middle" font-weight="900" font-size="27" fill="#e03131" letter-spacing="-1">참 잘했어요</text>' +
        '<text x="100" y="150" text-anchor="middle" font-weight="600" font-size="13" fill="#e03131" letter-spacing="2" font-family="JetBrains Mono, monospace">JS STEP</text></g>';
    return '<span class="sticker ' + (cls || '') + '"><svg viewBox="0 0 200 200" aria-label="참 잘했어요 스티커">' + body + '</svg></span>';
  }

  function celebrate(ch, st) {
    const n = st.stickers;
    const msg = n === 3 ? '완벽해요. 이 Step은 확실히 내 것이에요.' : n === 2 ? '좋아요. 헷갈렸던 문제만 다시 보면 완벽해요.' : n === 1 ? '끝까지 해냈어요. 틀린 문제의 해설을 한 번 더 읽어 보세요.' : '완료했어요. 이 Step은 복습을 추천해요.';
    const meta = byId[ch.id], next = CHAPTERS[meta.index + 1];
    showModal('<div class="celebrate"><div class="sticker-row">' + [0, 1, 2].map(i => i < n ? stickerHtml('pop d' + i) : '<span class="sticker empty"></span>').join('') + '</div>' +
      '<h2>Step 완료 🎉</h2><p class="big-score">성취도 <b>' + st.score + '%</b> · 스티커 ' + n + '개</p><p class="muted">' + msg + '</p>' +
      '<table class="mini-table"><tr><th>문항</th>' + ch.quiz.map((_, i) => '<td>' + (i + 1) + '</td>').join('') + '</tr><tr><th>맞힌 시도</th>' + ch.quiz.map((_, i) => { const s = st.quiz[i].solvedIn; return '<td class="t' + Math.min(s, 3) + '">' + s + '회</td>'; }).join('') + '</tr></table>' +
      '<div class="modal-foot"><button class="btn ghost" id="stayBtn">닫기</button>' + (next ? '<a class="btn primary" id="nextStepBtn" href="#/c/' + next.id + '">다음 Step 열기 →</a>' : '<a class="btn primary" href="#/stats">학습 리포트 보기</a>') + '</div></div>',
      (card) => { card.querySelector('#stayBtn').onclick = hideModal; const nb = card.querySelector('#nextStepBtn'); if (nb) nb.onclick = hideModal; });
  }
  function renderTopProgress() {
    if (!progress) return;
    const done = CHAPTERS.filter(c => chapterStatus(c.id) === 'done').length;
    const pct = Math.round(done / CHAPTERS.length * 100);
    $('#topProgress .bar span').style.width = pct + '%';
    $('#topProgress em').textContent = pct + '%';
    $('#profileBtn').textContent = profile ? profile.slice(0, 1) : '?';
    $('#profileBtn').title = (profile || '') + ' — 학습자 변경 / 진도 백업';
  }
  function renderToc(currentId) {
    const icon = { done: '✓', doing: '◐', todo: '', locked: '🔒' };
    $('#tocBody').innerHTML = PART.sections.map(sec => {
      const done = sec.chapters.filter(([id]) => chapterStatus(id) === 'done').length;
      return '<div class="toc-sec"><div class="toc-sec-title"><span>' + sec.no + '. ' + esc(sec.title) + '</span><small>' + done + '/' + sec.chapters.length + '</small></div>' +
        sec.chapters.map(([id, title]) => { const s = chapterStatus(id), stk = (progress.chapters[id] || {}).stickers; return '<' + (s === 'locked' ? 'span' : 'a href="#/c/' + id + '"') + ' class="toc-item ' + s + (id === currentId ? ' current' : '') + '"><i>' + icon[s] + '</i><span class="toc-t">' + esc(title) + '</span>' + (s === 'done' ? '<b class="toc-stk">' + '★'.repeat(stk || 0) + '</b>' : '') + '</' + (s === 'locked' ? 'span' : 'a') + '>'; }).join('') + '</div>';
    }).join('');
  }
  function openToc() { renderToc(currentChapterId); document.body.classList.add('toc-open'); const cur = $('.toc-item.current'); if (cur) cur.scrollIntoView({ block: 'center' }); }
  function closeToc() { document.body.classList.remove('toc-open'); }
  $('#tocBtn').onclick = openToc; $('#tocClose').onclick = closeToc; $('#scrim').onclick = closeToc;

  // ───────────────────────── 모달 (프로필) ─────────────────────────
  function showModal(html, onMount) {
    $('#modalCard').innerHTML = html; $('#modal').hidden = false; onMount && onMount($('#modalCard'));
  }
  function hideModal() { $('#modal').hidden = true; }

  function profileModal(force) {
    const list = profiles();
    showModal(
      '<h2>반가워요 👋</h2><p class="muted">이름을 정하면 진도가 이 브라우저에 저장돼요.</p>' +
      '<div class="profile-list">' + list.map(p => '<button class="profile-pick" data-p="' + esc(p) + '"><span>' + esc(p.slice(0, 1)) + '</span>' + esc(p) + '</button>').join('') + '</div>' +
      '<form class="profile-new"><input name="n" maxlength="12" placeholder="이름 입력" required><button class="btn primary">시작</button></form>' +
      (profile ? '<hr><div class="backup"><strong>진도 백업</strong><p class="muted">브라우저 데이터를 지우면 진도도 사라져요. 가끔 파일로 저장해 두세요.</p>' +
        '<button class="btn subtle" id="exportBtn">파일로 내보내기</button> <label class="btn subtle">파일 불러오기<input type="file" id="importInput" accept=".json" hidden></label></div>' +
        '<hr><div class="backup"><strong>친구 진도 보기</strong><p class="muted">친구가 내보낸 진도 파일을 읽기 전용으로 봐요. 내 진도는 바뀌지 않아요.</p><a class="btn subtle" href="#/viewer" id="viewerLink">진도 파일 열어 보기</a></div>' : '') +
      (force ? '' : '<div class="modal-foot"><button class="btn ghost" id="modalClose">닫기</button></div>'),
      (card) => {
        card.querySelectorAll('.profile-pick').forEach(b => b.onclick = () => setProfile(b.dataset.p));
        const vl = card.querySelector('#viewerLink'); if (vl) vl.onclick = () => hideModal();
        card.querySelector('.profile-new').onsubmit = (e) => {
          e.preventDefault(); const n = e.target.n.value.trim(); if (!n) return;
          const l = profiles(); if (!l.includes(n)) { l.push(n); LS.set('jsstep.profiles', l); }
          setProfile(n);
        };
        const c = card.querySelector('#modalClose'); if (c) c.onclick = hideModal;
        const ex = card.querySelector('#exportBtn');
        if (ex) ex.onclick = () => {
          const blob = new Blob([JSON.stringify({ app: 'jsstep', profile, progress, sig: sign(JSON.stringify(progress)), exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' });
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jsstep-' + profile + '.json'; a.click();
        };
        const im = card.querySelector('#importInput');
        if (im) im.onchange = () => {
          const f = im.files[0]; if (!f) return;
          f.text().then(t => {
            const d = JSON.parse(t);
            if (d.app !== 'jsstep' || !d.progress) throw new Error('형식이 다릅니다');
            if (!d.sig || d.sig !== sign(JSON.stringify(d.progress))) throw new Error('파일 내용이 바뀌었거나 예전 버전에서 내보낸 파일입니다');
            progress = d.progress; saveProgress(); hideModal(); toast('진도를 불러왔습니다.'); route();
          }).catch(e => toast('불러오기 실패: ' + e.message));
        };
      });
  }
  function setProfile(p) {
    profile = p; LS.set('jsstep.current', p); loadProgress(); hideModal(); renderTopProgress(); route();
  }
  $('#profileBtn').onclick = () => profileModal(false);

  // ───────────────────────── 홈 (MIT OCW 스타일 코스 페이지) ─────────────────────────
  function renderHome() {
    currentChapterId = null;
    $('#crumbs').innerHTML = '';
    document.body.className = 'page-home';
    const done = CHAPTERS.filter(c => chapterStatus(c.id) === 'done').length;
    const next = (progress.last && byId[progress.last] && chapterStatus(progress.last) !== 'done') ? byId[progress.last] : CHAPTERS.find(c => chapterStatus(c.id) !== 'done') || CHAPTERS[0];
    let solved = 0;
    Object.values(progress.chapters).forEach(st => Object.values(st.quiz || {}).forEach(q => { if (q.correct) solved++; }));
    $('#app').innerHTML =
      '<section class="course-hero"><div class="wrap">' +
        '<div class="hero-text"><div class="eyebrow">JavaScript Core · Part 1</div><h1>자바스크립트,<br>원리부터 제대로.</h1>' +
        '<p>읽고, 직접 돌려 보고, 문제로 확인하세요. Step마다 <b>개념 → 작동 원리 → 실습 → 퀴즈</b>로 이어집니다.</p>' +
        '<a class="btn primary big" href="#/c/' + next.id + '">' + (done || progress.last ? '이어서 학습하기' : '지금 시작하기') + '</a>' +
        '<span class="hero-next">다음 Step · ' + next.section.no + '장 ' + esc(next.title) + '</span></div>' +
        '<div class="hero-card"><div class="ring" style="--p:' + (done / CHAPTERS.length * 100) + '"><b>' + done + '</b><small>/ ' + CHAPTERS.length + ' Step</small></div>' +
        '<dl><div><dt>학습자</dt><dd>' + esc(profile) + '</dd></div><div><dt>맞힌 문제</dt><dd>' + solved + '문항</dd></div><div><dt>받은 스티커</dt><dd class="stk-count">' + stickerHtml('tiny') + ' × ' + totalStickers() + '</dd></div></dl><div class="hero-links"><a class="btn subtle small" href="#/stats">학습 리포트</a><a class="btn subtle small" href="#/review">오답 노트</a></div></div>' +
      '</div></section>' +
      '<div class="wrap course-body">' +
        '<aside class="course-info"><h3>About</h3><dl>' +
          '<dt>범위</dt><dd>' + esc(PART.title) + ' (14개 장, ' + CHAPTERS.length + '개 Step)</dd>' +
          '<dt>문제 유형</dt><dd>작동 원리, 결과 예상, 빈칸 채우기, 코드 작성, 버그 찾기, 순서 맞추기</dd>' +
          '<dt>스티커 규칙</dt><dd>성취도 80% 이상 3개, 50% 이상 2개, 30% 이상 1개</dd>' +
          '<dt>원문</dt><dd><a href="https://ko.javascript.info/" target="_blank" rel="noopener">ko.javascript.info</a><br><small class="muted">요약과 문제는 원문을 참고해 새로 썼어요. 원문 저작권은 Ilya Kantor와 번역 기여자에게 있습니다.</small></dd>' +
        '</dl></aside>' +
        '<section class="syllabus"><h2>커리큘럼</h2>' +
        PART.sections.map(sec => {
          const d = sec.chapters.filter(([id]) => chapterStatus(id) === 'done').length;
          return '<details class="unit"' + (sec.chapters.some(([id]) => id === next.id) ? ' open' : '') + '><summary><span class="unit-no">' + String(sec.no).padStart(2, '0') + '</span><span class="unit-title">' + esc(sec.title) + '</span>' +
            '<span class="unit-meta"><span class="mini-bar"><span style="width:' + (d / sec.chapters.length * 100) + '%"></span></span>' + d + '/' + sec.chapters.length + '</span></summary><ol class="unit-list">' +
            sec.chapters.map(([id, title], k) => { const s = chapterStatus(id), c = progress.chapters[id] || {}; const inner = '<span class="step-no">' + sec.no + '.' + (k + 1) + '</span>' + esc(title) + '<span class="st">' + (s === 'done' ? '<span class="stars">' + '★'.repeat(c.stickers || 0) + '<em>' + '★'.repeat(3 - (c.stickers || 0)) + '</em></span> ' + c.score + '%' : s === 'doing' ? '진행 중' : s === 'locked' ? '🔒' : '') + '</span>'; return '<li class="' + s + '">' + (s === 'locked' ? '<span class="li-in">' + inner + '</span>' : '<a href="#/c/' + id + '">' + inner + '</a>') + '</li>'; }).join('') +
            '</ol></details>';
        }).join('') + '</section></div>';
  }

  // ───────────────────────── 학습 분석 ─────────────────────────
  // 리포트와 오답 노트는 진도 객체(P)를 받아 HTML을 만든다. 내 진도와 '진도 보기'(친구 파일)가 같이 쓴다.
  // view = { P, name, readonly }  readonly면 문제로 가는 링크와 '다시 풀기' 버튼을 뺀다.
  function isDoneIn(P, id) { return !!(P.chapters[id] && P.chapters[id].done); }
  function idsToLoad(P) { return CHAPTERS.filter(c => P.chapters[c.id] && (P.chapters[c.id].done || Object.keys(P.chapters[c.id].quiz || {}).length)).map(c => c.id); }
  function statsHtml(view) {
    const P = view.P, ro = view.readonly;
    const link = (href, text) => ro ? '<span>' + text + '</span>' : '<a href="' + href + '">' + text + '</a>';
    const doneIds = CHAPTERS.filter(c => isDoneIn(P, c.id)).map(c => c.id);
    const byType = {}, bySec = {}, hard = [];
    CHAPTERS.forEach(c => {
      const st = P.chapters[c.id], ch = cache[c.id];
      if (!st || !ch || !ch.quiz) return;
      ch.quiz.forEach((q, i) => {
        const r = (st.quiz || {})[i]; if (!r || !r.correct) return;
        const t = byType[q.type] || (byType[q.type] = { n: 0, first: 0, tries: 0, score: 0 });
        t.n++; t.tries += r.solvedIn; t.score += questionScore(r); if (r.solvedIn === 1) t.first++;
        const s = bySec[c.section.id] || (bySec[c.section.id] = { sec: c.section, n: 0, score: 0, first: 0 });
        s.n++; s.score += questionScore(r); if (r.solvedIn === 1) s.first++;
        if (r.solvedIn >= 2) hard.push({ c, i, q, r });
      });
    });
    hard.sort((a, b) => b.r.solvedIn - a.r.solvedIn);
    const stickers = Object.values(P.chapters).reduce((a, s) => a + (s.stickers || 0), 0);
    const bar = (v) => '<span class="hbar"><span style="width:' + v + '%;background:' + (v >= 80 ? 'var(--ok)' : v >= 50 ? 'var(--warn)' : 'var(--bad)') + '"></span></span><b>' + v + '%</b>';
    const typeRows = Object.keys(TYPE_LABEL).filter(k => byType[k]).map(k => { const t = byType[k]; return '<tr><td>' + TYPE_LABEL[k] + '</td><td>' + t.n + '</td><td>' + bar(Math.round(t.first / t.n * 100)) + '</td><td>' + (t.tries / t.n).toFixed(1) + '회</td><td>' + bar(Math.round(t.score / t.n)) + '</td></tr>'; }).join('');
    const secRows = PART.sections.filter(s => bySec[s.id]).map(s => { const x = bySec[s.id]; const dn = s.chapters.filter(([id]) => isDoneIn(P, id)).length; return '<tr><td>' + s.no + '. ' + esc(s.title) + '</td><td>' + dn + '/' + s.chapters.length + '</td><td>' + x.n + '</td><td>' + bar(Math.round(x.first / x.n * 100)) + '</td><td>' + bar(Math.round(x.score / x.n)) + '</td></tr>'; }).join('');
    const chRows = doneIds.map(id => ({ c: byId[id], s: P.chapters[id] })).sort((a, b) => a.s.score - b.s.score).slice(0, 8)
      .map(({ c, s }) => '<tr><td>' + link('#/c/' + c.id + '/quiz', c.section.no + '. ' + esc(c.title)) + '</td><td>' + bar(s.score) + '</td><td>' + '★'.repeat(s.stickers) + '<span class="dim">' + '★'.repeat(3 - s.stickers) + '</span></td></tr>').join('');
    const empty = '<p class="muted">아직 데이터가 없습니다. Step을 하나 끝내면 분석이 시작됩니다.</p>';
    return '<div class="stat-cards"><div><b>' + doneIds.length + '</b><span>완료한 Step</span></div><div><b>' + stickers + '</b><span>받은 스티커</span></div>' +
      '<div><b>' + (doneIds.length ? Math.round(doneIds.reduce((a, id) => a + P.chapters[id].score, 0) / doneIds.length) + '%' : '—') + '</b><span>평균 성취도</span></div>' +
      '<div><b>' + hard.length + '</b><span>한 번에 못 맞힌 문항</span></div></div>' +
      '<section><h2>문제 유형별</h2><p class="muted">어떤 사고방식이 약한지 보여줍니다. 성취도는 1번 만에 100점, 2번 60점, 3번 이상 20점으로 계산합니다.</p>' + (typeRows ? '<table class="stat-table"><tr><th>유형</th><th>문항</th><th>첫 시도 정답률</th><th>평균 시도</th><th>성취도</th></tr>' + typeRows + '</table>' : empty) + '</section>' +
      '<section><h2>장별</h2>' + (secRows ? '<table class="stat-table"><tr><th>장</th><th>완료 Step</th><th>문항</th><th>첫 시도 정답률</th><th>성취도</th></tr>' + secRows + '</table>' : empty) + '</section>' +
      '<section><h2>복습 추천 Step <small>성취도 낮은 순</small></h2>' + (chRows ? '<table class="stat-table"><tr><th>Step</th><th>성취도</th><th>스티커</th></tr>' + chRows + '</table>' : empty) + '</section>' +
      (ro ? '' : '<section><h2>여러 번 만에 맞힌 문항 <small><a href="#/review">오답 노트에서 다시 풀기 →</a></small></h2>' + (hard.length ? '<ul class="hard-list">' + hard.slice(0, 20).map(h => '<li><span class="tag t-' + h.q.type + '">' + TYPE_LABEL[h.q.type] + '</span><a href="#/c/' + h.c.id + '/quiz">' + esc(h.c.title) + ' · ' + (h.i + 1) + '번</a><span class="tries">' + h.r.solvedIn + '번 만에</span><div class="hq">' + inline(String(h.q.q).split('\n')[0].slice(0, 90)) + '</div></li>').join('') + '</ul>' : empty) + '</section>');
  }
  function reviewHtml(view) {
    const P = view.P, ro = view.readonly;
    return CHAPTERS.map(c => c.id).filter(id => P.chapters[id] && Object.values(P.chapters[id].quiz || {}).some(r => r.attempts > 1 || !r.correct)).map(id => {
      const st = P.chapters[id], ch = cache[id]; if (!ch) return '';
      const items = (ch.quiz || []).map((q, i) => ({ q, i, r: (st.quiz || {})[i] })).filter(x => x.r && (x.r.attempts > 1 || !x.r.correct));
      if (!items.length) return '';
      return '<section class="review-group"><h2>' + byId[id].section.no + '. ' + esc(byId[id].title) + '</h2><ul class="hard-list">' +
        items.map(x => '<li><span class="tag t-' + x.q.type + '">' + TYPE_LABEL[x.q.type] + '</span><span class="rq">' + (ro ? (x.i + 1) + '번 · ' : '') + inline(String(x.q.q).split('\n')[0].slice(0, 80)) + '</span>' +
          '<span class="tries">' + (x.r.correct ? x.r.solvedIn + '번 만에 정답' : x.r.attempts + '번 시도, 아직 못 맞힘') + '</span>' +
          (ro ? '' : '<a class="btn subtle small" href="#/c/' + id + '/' + (st.done ? 'practice' : 'quiz') + '/' + x.i + '">다시 풀기</a>') + '</li>').join('') + '</ul></section>';
    }).join('');
  }

  async function renderStats() {
    currentChapterId = null;
    document.body.className = 'page-home';
    $('#crumbs').innerHTML = '<a href="#/">코스 홈</a><span>›</span><b>학습 리포트</b>';
    $('#app').innerHTML = '<div class="loading">분석 중…</div>';
    await Promise.all(idsToLoad(progress).map(loadChapter));
    $('#app').innerHTML = '<div class="wrap stats"><h1>학습 리포트 <small>' + esc(profile) + '</small></h1>' + statsHtml({ P: progress }) + '</div>';
  }

  // ───────────────────────── 오답 노트 ─────────────────────────
  async function renderReview() {
    currentChapterId = null;
    document.body.className = 'page-home';
    $('#crumbs').innerHTML = '<a href="#/">코스 홈</a><span>›</span><b>오답 노트</b>';
    $('#app').innerHTML = '<div class="loading">불러오는 중…</div>';
    await Promise.all(idsToLoad(progress).map(loadChapter));
    $('#app').innerHTML = '<div class="wrap stats"><h1>오답 노트 <small>한 번에 못 맞힌 문제만 모았어요</small></h1>' +
      '<p class="muted">완료한 Step의 문제는 연습 모드로 열려서 기록이 바뀌지 않아요.</p>' +
      (reviewHtml({ P: progress }) || '<p class="muted">아직 틀린 문제가 없어요. 잘하고 있어요!</p>') + '</div>';
  }

  // ───────────────────────── 진도 보기 (다른 사람이 내보낸 진도 파일을 읽기 전용으로) ─────────────────────────
  let viewed = null; // { d, check }  새로고침하면 사라진다(내 진도에는 저장하지 않음)
  function checkExport(d) {
    if (!d.sig) return { ok: false, cls: 'warn', text: '서명 없음: 예전 버전에서 내보낸 파일이라 조작 여부를 확인할 수 없어요.' };
    if (d.sig !== sign(JSON.stringify(d.progress))) return { ok: false, cls: 'bad', text: '서명 불일치: 내보낸 뒤 파일 내용이 바뀌었어요. 아래 기록은 믿을 수 없어요.' };
    return { ok: true, cls: 'ok', text: '서명 일치: 앱에서 내보낸 그대로의 기록이에요.' };
  }
  async function renderViewer() {
    currentChapterId = null;
    document.body.className = 'page-home';
    $('#crumbs').innerHTML = '<a href="#/">코스 홈</a><span>›</span><b>진도 보기</b>';
    const pick = '<label class="btn ' + (viewed ? 'subtle small' : 'primary') + '">' + (viewed ? '다른 파일 열기' : '진도 파일 열기') + '<input type="file" id="viewerInput" accept=".json" hidden></label>';
    let html = '<div class="wrap stats"><h1>진도 보기 <small>친구가 내보낸 진도 파일을 읽기 전용으로 봐요</small></h1>';
    if (!viewed) {
      html += '<p class="muted">친구에게 프로필 메뉴의 <b>파일로 내보내기</b>로 받은 JSON 파일을 열어 주세요. 내 진도에는 아무것도 저장되지 않아요.</p>' + pick + '</div>';
      $('#app').innerHTML = html;
    } else {
      $('#app').innerHTML = '<div class="loading">분석 중…</div>';
      const { d, check } = viewed, P = d.progress;
      await Promise.all(idsToLoad(P).map(loadChapter));
      let last = 0; Object.values(P.chapters).forEach(st => Object.values(st.quiz || {}).forEach(r => { if (r.lastAt > last) last = r.lastAt; }));
      const fmt = (t) => t ? new Date(t).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
      const steps = PART.sections.map(sec => '<div class="vw-sec"><h3>' + sec.no + '. ' + esc(sec.title) + ' <small>' + sec.chapters.filter(([id]) => isDoneIn(P, id)).length + '/' + sec.chapters.length + '</small></h3><ul>' +
        sec.chapters.map(([id, title]) => { const c = P.chapters[id] || {}; const n = Object.values(c.quiz || {}).filter(r => r.correct).length, tot = cache[id] && cache[id].quiz ? cache[id].quiz.length : null;
          return '<li class="' + (c.done ? 'done' : c.visited ? 'doing' : '') + '"><span>' + esc(title) + '</span><span class="st">' + (c.done ? '<span class="stars">' + '★'.repeat(c.stickers || 0) + '<em>' + '★'.repeat(3 - (c.stickers || 0)) + '</em></span> ' + c.score + '%' : c.visited ? '진행 중' + (tot ? ' · ' + n + '/' + tot : '') : '') + '</span></li>'; }).join('') + '</ul></div>').join('');
      html += '<div class="vw-head"><div><b class="vw-name">' + esc(d.profile || '이름 없음') + '</b><span class="muted small">내보낸 시각 ' + fmt(Date.parse(d.exportedAt)) + ' · 마지막 풀이 ' + fmt(last) + '</span></div>' + pick + '</div>' +
        '<div class="vw-check ' + check.cls + '">' + (check.ok ? '✓ ' : '⚠ ') + check.text + '</div>' +
        statsHtml({ P, readonly: true }) +
        '<section><h2>오답 노트 <small>한 번에 못 맞힌 문제</small></h2>' + (reviewHtml({ P, readonly: true }) || '<p class="muted">틀린 문제가 없어요.</p>') + '</section>' +
        '<section><h2>Step별 진도</h2><div class="vw-steps">' + steps + '</div></section></div>';
      $('#app').innerHTML = html;
    }
    $('#viewerInput').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(t => {
        const d = JSON.parse(t);
        if (d.app !== 'jsstep' || !d.progress || !d.progress.chapters) throw new Error('JS Step 진도 파일이 아닙니다');
        viewed = { d, check: checkExport(d) }; renderViewer();
      }).catch(err => toast('열기 실패: ' + err.message));
    };
  }

  // ───────────────────────── 학습 화면 (Codecademy 스타일) ─────────────────────────
  let currentChapterId = null;
  let editor = null;
  let editorCtx = null;   // { kind:'example'|'quiz', ... }

  async function renderChapter(id, tab, startIdx) {
    const meta = byId[id];
    if (!meta) { location.hash = '#/'; return; }
    currentChapterId = id;
    document.body.className = 'page-learn';
    $('#crumbs').innerHTML = '<a href="#/">코스 홈</a><span>›</span><span>' + meta.section.no + '. ' + esc(meta.section.title) + '</span><span>›</span><b>' + esc(meta.title) + '</b>';
    $('#app').innerHTML = '<div class="loading">불러오는 중…</div>';
    if (!isUnlocked(id)) {
      const prevC = CHAPTERS[meta.index - 1];
      $('#app').innerHTML = '<div class="locked-page"><div class="lock-icon">🔒</div><h2>아직 잠겨 있어요</h2><p class="muted">바로 앞 Step <b>' + esc(prevC.title) + '</b>의 퀴즈를 모두 맞히면 열려요.</p><a class="btn primary" href="#/c/' + prevC.id + '">앞 Step으로 가기</a> <a class="btn ghost" href="#/">코스 홈</a></div>';
      return;
    }
    const ch = await loadChapter(id);
    if (currentChapterId !== id) return;
    const st = chState(id);
    st.visited = true; progress.last = id; saveProgress();

    const prev = CHAPTERS[meta.index - 1], next = CHAPTERS[meta.index + 1];
    const src = (ch && ch.source) || COURSE.sourceBase + id;
    const quizN = ch && ch.quiz ? ch.quiz.length : 0;

    $('#app').innerHTML =
      '<div class="learn">' +
        '<section class="pane lesson">' +
          '<div class="lesson-head"><div class="lesson-kicker">Step ' + meta.section.no + '.' + (meta.section.chapters.findIndex(c => c[0] === id) + 1) + (ch && ch.minutes ? ' · 약 ' + ch.minutes + '분' : '') + '</div><h1>' + esc(meta.title) + '</h1>' +
          '<div class="tabs"><button data-tab="learn">개념</button><button data-tab="quiz">퀴즈 <span class="count" id="quizCount"></span></button><span class="tab-note" id="tabNote" hidden>🔒 이 문제를 맞히거나 기회를 다 쓰면 개념 탭과 에디터가 열려요</span></div></div>' +
          '<div class="lesson-scroll" id="lessonScroll"></div>' +
        '</section>' +
        '<section class="pane ide">' +
          '<div class="ide-head"><span class="file-tab" id="fileTab">script.js</span><div class="ide-actions"><button class="btn ghost small" id="resetBtn" title="처음 코드로 되돌리기">↺ 초기화</button><button class="btn primary" id="runBtn">▶ 실행 <kbd>Ctrl+Enter</kbd></button><button class="btn primary" id="gradeBtn" hidden>채점하기</button></div></div>' +
          '<div class="editor-wrap" id="editorWrap"></div>' +
          '<div class="console"><div class="console-head"><span>Console</span><button class="link" id="clearBtn">지우기</button></div><div class="console-body" id="consoleBody"><div class="console-hint">실행하면 console.log 결과가 여기에 나와요.</div></div></div>' +
        '</section>' +
      '</div>' +
      '<footer class="stepbar">' +
        (prev ? '<a class="btn ghost" href="#/c/' + prev.id + '">← 이전</a>' : '<span></span>') +
        '<div class="step-dots" id="stepDots"></div>' +
        '<span class="stepbar-right">' + (next ? '<a class="btn ' + (st.done ? 'primary' : 'ghost locked') + '" id="nextBtn" href="#/c/' + next.id + '">' + (st.done ? '다음 Step →' : '🔒 다음 Step') + '</a>' : '<a class="btn primary" href="#/">코스 완주 🎉</a>') + '</span>' +
      '</footer>';

    setupEditor();
    $('#nextBtn') && ($('#nextBtn').onclick = (e) => { if ($('#nextBtn').classList.contains('locked')) { e.preventDefault(); toast('퀴즈를 모두 맞히면 다음 Step이 열려요'); } });
    $('#runBtn').onclick = runEditor;
    $('#clearBtn').onclick = () => { $('#consoleBody').innerHTML = ''; };
    $('#resetBtn').onclick = () => { if (editorCtx && editorCtx.initial !== undefined) { editor.setValue(editorCtx.initial); if (editorCtx.onReset) editorCtx.onReset(); } };

    if (!ch) {
      $('#lessonScroll').innerHTML = '<div class="empty"><h3>Step 내용을 불러오지 못했어요</h3><p>네트워크 문제일 수 있어요. 새로고침(Ctrl+F5) 해 보고, 계속 안 되면 원문을 먼저 읽어 보세요.</p><a class="btn" href="' + src + '" target="_blank" rel="noopener">원문 열기 ↗</a></div>';
      $('.tabs').style.display = 'none';
      setEditor({ kind: 'free', initial: '// 자유롭게 코드를 실행해 보세요\nconsole.log("Hello, JS Step!");' });
      return;
    }

    const tabs = document.querySelectorAll('.tabs button');
    tabs.forEach(b => b.onclick = () => showTab(b.dataset.tab));
    function showTab(t, idx) {
      tabs.forEach(b => b.classList.toggle('on', b.dataset.tab === (t === 'practice' ? 'quiz' : t)));
      $('.learn').classList.toggle('quiz', t !== 'learn');
      setTimeout(() => editor && editor.refresh(), 0);
      if (t === 'learn') renderLearn(ch, src);
      else if (t === 'practice' && st.done) renderQuiz(ch, { quiz: {}, practice: true }, idx || 0);
      else renderQuiz(ch, st, idx || 0);
    }
    updateQuizCount(ch, st);
    showTab(tab || 'learn', startIdx);
  }

  function updateQuizCount(ch, st) {
    if (st.practice) return;
    const n = ch.quiz ? ch.quiz.length : 0;
    const ok = (ch.quiz || []).filter((_, i) => st.quiz[i] && st.quiz[i].correct).length;
    const c = $('#quizCount'); if (c) c.textContent = ok + '/' + n;
    const dots = $('#stepDots');
    if (dots) dots.innerHTML = '<span class="dots-label">퀴즈</span>' + (ch.quiz || []).map((_, i) => '<i class="' + (st.quiz[i] ? (st.quiz[i].correct ? 'ok' : 'bad') : '') + '"></i>').join('');
    if (n && ok === n && !st.done) {
      st.done = true; st.doneAt = Date.now();
      st.score = chapterScore(ch, st); st.stickers = stickersFor(st.score);
      saveProgress();
      const nb = $('#nextBtn'); if (nb) { nb.classList.remove('ghost', 'locked'); nb.classList.add('primary'); nb.textContent = '다음 Step →'; }
      celebrate(ch, st);
    }
  }

  // ── 학습 탭
  function renderLearn(ch, src) {
    setRunLock(false);
    $('#gradeBtn').hidden = true; $('#runBtn').classList.add('primary');
    const box = $('#lessonScroll');
    box.innerHTML =
      (ch.goals ? '<div class="goals"><h3>이번 Step에서 배울 것</h3><ul>' + ch.goals.map(g => '<li>' + inline(g) + '</li>').join('') + '</ul></div>' : '') +
      (ch.terms && ch.terms.length ? '<div class="terms"><h3>처음 보는 용어</h3><dl>' + ch.terms.map(t => '<div><dt>' + inline(t.term) + '</dt><dd>' + inline(t.desc) + '</dd></div>').join('') + '</dl></div>' : '') +
      '<div class="prose">' + md(ch.summary) + '</div>' +
      (ch.mechanism ? '<div class="mechanism"><div class="mech-label">⚙ Under the hood</div><h3>' + inline(ch.mechanism.title || '어떻게 동작할까?') + '</h3><div class="prose">' + md(ch.mechanism.body) + '</div>' +
        (ch.mechanism.diagram ? '<pre class="diagram">' + esc(ch.mechanism.diagram) + '</pre>' : '') + '</div>' : '') +
      (ch.examples || []).map((ex, i) => '<div class="example"><div class="example-head"><h3>예제 ' + (i + 1) + '. ' + inline(ex.title || '') + '</h3><button class="btn subtle small" data-ex="' + i + '">실행해 보기 ▶</button></div>' +
        highlight(ex.code) + (ex.note ? '<p class="note">💡 ' + inline(ex.note) + '</p>' : '') + '</div>').join('') +
      (ch.security ? '<div class="security"><div class="sec-label">🛡 보안 관점</div><h3>' + inline(ch.security.title || '') + '</h3><div class="prose">' + md(ch.security.body) + '</div>' + (ch.security.code ? highlight(ch.security.code) : '') + '</div>' : '') +
      (ch.pitfalls && ch.pitfalls.length ? '<div class="pitfalls"><h3>자주 하는 실수</h3><ul>' + ch.pitfalls.map(p => '<li>' + inline(p) + '</li>').join('') + '</ul></div>' : '') +
      '<div class="lesson-end"><a class="btn subtle" href="' + esc(src) + '" target="_blank" rel="noopener">원문 보기 ↗</a><button class="btn primary" id="goQuiz">퀴즈 풀러 가기</button></div>';
    box.scrollTop = 0;
    box.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => {
      const ex = ch.examples[+b.dataset.ex];
      setEditor({ kind: 'example', initial: ex.code, label: '예제 ' + (+b.dataset.ex + 1), sloppy: ex.sloppy });
      runEditor();
    });
    $('#goQuiz').onclick = () => document.querySelector('.tabs [data-tab=quiz]').click();
    if (ch.examples && ch.examples.length) setEditor({ kind: 'example', initial: ch.examples[0].code, label: '예제 1', sloppy: ch.examples[0].sloppy });
    else setEditor({ kind: 'free', initial: '// 자유롭게 코드를 실행해 보세요\n' });
  }

  // ── 퀴즈 탭
  const TYPE_LABEL = { concept: '작동 원리', predict: '결과 예상', blank: '빈칸 채우기', write: '코드 작성', bug: '버그 찾기', order: '순서 맞추기' };

  function renderQuiz(ch, st, idx) {
    const box = $('#lessonScroll');
    const qs = ch.quiz || [];
    if (!qs.length) { box.innerHTML = '<div class="empty"><p>이 Step에는 퀴즈가 없습니다.</p></div>'; return; }
    const q = qs[idx];
    const rec = st.quiz[idx];
    const banner = st.practice
      ? '<div class="mode-banner practice"><span><b>연습 모드</b> · 기록과 스티커는 바뀌지 않아요</span><button class="btn subtle small" id="modeBtn">내 기록 보기</button></div>'
      : (st.done ? '<div class="mode-banner"><span><b>완료한 Step</b> · 성취도 ' + st.score + '% · 스티커 ' + st.stickers + '개</span><button class="btn subtle small" id="modeBtn">연습 모드로 다시 풀기</button></div>' : '');
    box.innerHTML = banner +
      '<div class="quiz-nav">' + qs.map((x, i) => '<button class="qn ' + (i === idx ? 'cur ' : '') + (st.quiz[i] ? (st.quiz[i].correct ? 'ok' : 'bad') : '') + '" data-i="' + i + '" title="' + TYPE_LABEL[x.type] + '">' + (i + 1) + '</button>').join('') + '</div>' +
      '<div class="qcard"><div class="qtype t-' + q.type + '">' + TYPE_LABEL[q.type] + '</div><div class="qtext">' + md(q.q) + '</div><div id="qbody"></div>' +
      '<div class="qactions"><button class="btn primary" id="checkBtn">' + (q.type === 'write' ? '채점하기' : '제출하기') + '</button><span class="attempts">' + (rec ? '시도 ' + rec.attempts + '회' : '') + '</span></div>' +
      '<div id="feedback"></div></div>' +
      '<div class="quiz-foot">' + (idx > 0 ? '<button class="btn ghost" data-go="' + (idx - 1) + '">← 이전 문제</button>' : '<span></span>') +
      (idx < qs.length - 1 ? '<button class="btn" data-go="' + (idx + 1) + '">다음 문제 →</button>' : '') + '</div>';
    box.scrollTop = 0; $('.learn').scrollTop = 0;
    // 코드 작성 문제는 채점 버튼을 에디터 쪽(실행 옆)에 둔다.
    const isWrite = q.type === 'write';
    $('#gradeBtn').hidden = !isWrite; $('#checkBtn').hidden = isWrite;
    $('#gradeBtn').onclick = () => $('#checkBtn').click();
    $('#runBtn').classList.toggle('primary', !isWrite);
    const mb = $('#modeBtn'); if (mb) mb.onclick = () => renderQuiz(ch, st.practice ? chState(ch.id) : { quiz: {}, practice: true }, 0);
    box.querySelectorAll('.qn').forEach(b => b.onclick = () => renderQuiz(ch, st, +b.dataset.i));
    box.querySelectorAll('[data-go]').forEach(b => b.onclick = () => renderQuiz(ch, st, +b.dataset.go));

    const body = $('#qbody');
    const handler = QUIZ[q.type];
    // 문제 코드 실행 버튼은 정답을 맞히거나 기회를 다 쓴(2번 틀린) 뒤에만 보여 준다.
    tryUnlocked = !!(rec && (rec.correct || rec.attempts >= 2));
    // 오른쪽 에디터 실행도 코드 작성 문제가 아니면 같은 조건으로 잠근다.
    setRunLock(q.type !== 'write' && !tryUnlocked);
    const api = handler.mount(q, body, ch, idx);
    if (rec && rec.correct) showFeedback(true, q, rec, true);

    $('#checkBtn').onclick = async () => {
      const btn = $('#checkBtn'); btn.disabled = true;
      let result;
      try { result = await api.check(); } finally { btn.disabled = false; }
      if (result === null) return; // 미입력
      const r = st.quiz[idx] || { attempts: 0, correct: false };
      if (r.correct) { showFeedback(result.correct, q, r, true, result.detail); return; } // 이미 맞힌 문제는 기록을 바꾸지 않는다
      r.attempts++; r.lastAt = Date.now();
      if (result.correct) { r.correct = true; r.solvedIn = r.attempts; }
      st.quiz[idx] = r; if (!st.practice) saveProgress();
      $('.attempts').textContent = '시도 ' + r.attempts + '회';
      showFeedback(result.correct, q, r, false, result.detail);
      box.querySelector('.qn.cur').className = 'qn cur ' + (r.correct ? 'ok' : 'bad');
      updateQuizCount(ch, st);
    };

    function showFeedback(ok, q, r, restored, detail) {
      // 해설 공개 정책: 1번 틀리면 힌트, 2번 틀리면 해설과 정답 공개.
      const wrongs = r.correct ? r.solvedIn - 1 : r.attempts;
      const reveal = ok || wrongs >= 2;
      if (reveal && !tryUnlocked) { tryUnlocked = true; setRunLock(false); body.querySelectorAll('.try-row').forEach(x => x.hidden = false); body.querySelectorAll('.try-locked').forEach(x => x.remove()); }
      const title = ok ? (restored ? '이미 맞힌 문제예요 · ' + r.solvedIn + '번 만에 정답' : '정답이에요!' + (r.solvedIn > 1 ? ' · ' + r.solvedIn + '번 만에' : ''))
        : (wrongs >= 2 ? '이번에도 아니에요. 해설을 읽고 다시 풀어 보세요' : '아쉬워요. 힌트를 보고 한 번 더 도전해 보세요');
      $('#feedback').innerHTML = '<div class="fb ' + (ok ? 'ok' : 'bad') + '">' +
        '<div class="fb-title">' + title + '</div>' +
        (detail ? '<div class="fb-detail">' + detail + '</div>' : '') +
        (!ok && wrongs === 1 ? '<div class="fb-hint"><b>힌트</b>' + md(q.hint || '문제의 조건과 코드를 한 줄씩 다시 따라가 보세요.') + '</div>' : '') +
        (reveal ? '<div class="fb-explain"><b>해설</b>' + md(q.explain) + '</div>' + (api.revealAnswer ? api.revealAnswer() : '') +
          (!ok ? '<p class="muted small">해설을 본 뒤 맞히면 이 문항은 20점으로 기록됩니다. (1번 만에 100점, 2번 만에 60점)</p>' : '') : '') +
        (ok ? nextHtml() : '') + '</div>';
      const nb = $('#fbNext'); if (nb) nb.onclick = () => renderQuiz(ch, st, +nb.dataset.go);
      if (!restored) $('#feedback').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    // 정답 박스 안의 '다음' 버튼: 다음 문제, 마지막이면 아직 못 맞힌 문제로.
    function nextHtml() {
      let go = idx < qs.length - 1 ? idx + 1 : -1, label = '다음 문제 →';
      if (go < 0) { go = qs.findIndex((_, i) => !(st.quiz[i] && st.quiz[i].correct)); label = '못 맞힌 문제로 →'; }
      if (go < 0) return '';
      return '<div class="fb-next"><button class="btn primary" id="fbNext" data-go="' + go + '">' + label + '</button><span class="muted small"><kbd class="k">Enter</kbd> 로도 넘어가요</span></div>';
    }
  }

  // 문제 유형별 처리기: mount(q, root) -> { check(): Promise<{correct, detail}|null>, revealAnswer?() }
  const QUIZ = {
    concept: { mount: mountChoice },
    predict: {
      mount(q, root, ch, idx) {
        if (!q.input) {
          const api = mountChoice(q, root, ch, idx, true);
          addTryButton(q.code, root, q.sloppy);
          return api;
        }
        root.innerHTML = highlight(q.code) + '<label class="field"><span>출력 결과</span><textarea class="answer-input" rows="' + Math.max(1, String(q.answer).split('\n').length) + '" placeholder="콘솔에 찍히는 그대로 입력"></textarea></label>';
        addTryButton(q.code, root, q.sloppy);
        const norm = s => String(s).trim().split('\n').map(l => l.trim()).join('\n').replace(/^["']|["']$/g, '');
        return {
          async check() {
            const v = root.querySelector('.answer-input').value;
            if (!v.trim()) { toast('답을 입력하세요.'); return null; }
            const accepts = [q.answer].concat(q.accept || []);
            return { correct: accepts.some(a => norm(a) === norm(v)) };
          },
          revealAnswer: () => '<div class="fb-answer"><b>정답</b><pre>' + esc(q.answer) + '</pre></div>'
        };
      }
    },
    blank: {
      mount(q, root) {
        const parts = q.code.split('___');
        let html = '';
        parts.forEach((p, i) => {
          html += esc(p);
          if (i < parts.length - 1) html += '<input class="blank" data-b="' + i + '" spellcheck="false" autocomplete="off" size="' + Math.max(3, (q.answers[i] || '').length + 1) + '">';
        });
        root.innerHTML = '<pre class="code-pre blank-code">' + html + '</pre><div class="row-actions try-row"' + (tryUnlocked ? '' : ' hidden') + '><button class="btn subtle small" id="blankTry">채운 코드 실행해 보기 ▶</button></div>';
        const inputs = [...root.querySelectorAll('input.blank')];
        inputs.forEach(inp => inp.addEventListener('input', () => { inp.size = Math.max(3, inp.value.length + 1); }));
        const filled = (vals) => parts.reduce((acc, p, i) => acc + p + (i < parts.length - 1 ? vals[i] : ''), '');
        root.querySelector('#blankTry').onclick = () => { setEditor({ kind: 'quiz', initial: filled(inputs.map(x => x.value)), label: '빈칸 채우기' }); runEditor(); };
        return {
          async check() {
            const vals = inputs.map(x => x.value.trim());
            if (vals.some(v => !v)) { toast('빈칸을 모두 채우세요.'); return null; }
            const sameText = vals.every((v, i) => v.replace(/\s+/g, '') === String(q.answers[i]).replace(/\s+/g, '') || (q.accept && q.accept[i] && q.accept[i].some(a => a.replace(/\s+/g, '') === v.replace(/\s+/g, ''))));
            if (sameText) return { correct: true };
            // 글자가 달라도 실행 결과가 정답 코드와 같으면 정답으로 인정한다.
            const [mine, ref] = await Promise.all([Runner.run(filled(vals), { timeout: 3000, sloppy: q.sloppy }), Runner.run(filled(q.answers), { timeout: 3000, sloppy: q.sloppy })]);
            const ok = !mine.error && Runner.outputText(mine) === Runner.outputText(ref) && Runner.outputText(ref) !== '';
            return { correct: ok, detail: ok ? '입력한 코드가 정답과 다르지만 실행 결과가 같아서 정답으로 인정했습니다.' : '실행 결과: <code>' + esc(Runner.outputText(mine) || '(출력 없음)') + '</code>' };
          },
          revealAnswer: () => '<div class="fb-answer"><b>정답</b><pre>' + esc(filled(q.answers)) + '</pre></div>'
        };
      }
    },
    write: {
      mount(q, root, ch, idx) {
        const key = ch.id + ':' + idx;
        const saved = (chState(ch.id).code || {})[key];
        root.innerHTML = '<p class="muted small">아래 에디터에 코드를 쓰고 <b>채점하기</b>를 누르세요. <b>실행</b>으로 중간 결과를 확인할 수 있어요. 테스트 ' + q.tests.length + '개를 모두 통과하면 정답이에요.</p>' +
          '<ul class="tests">' + q.tests.map(t => '<li><code>' + esc(t.expr) + '</code> → <code>' + esc(JSON.stringify(t.expected)) + '</code></li>').join('') + '</ul>';
        setEditor({ kind: 'quiz', initial: q.starter || '', value: saved, label: '과제', sloppy: q.sloppy, onChange: (v) => { const s = chState(ch.id); (s.code || (s.code = {}))[key] = v; saveProgressDebounced(); } });
        return {
          async check() {
            const code = editor.getValue();
            consoleWrite([{ kind: 'sys', text: '── 채점 시작 ──' }], true);
            const res = await Runner.run(code, { tests: q.tests, timeout: q.timeout || 4000, sloppy: q.sloppy });
            consoleWrite(res.logs);
            if (!res.testResults) return { correct: false, detail: '코드를 실행하는 중 오류가 났습니다. 아래 출력창을 확인하세요.' + (res.error ? '<br><code>' + esc(res.error) + '</code>' : '') };
            const passed = res.testResults.filter(t => t.pass).length;
            const detail = '<div class="test-result">' + passed + ' / ' + res.testResults.length + ' 통과</div><ul class="tests">' +
              res.testResults.map(t => '<li class="' + (t.pass ? 'pass' : 'fail') + '">' + (t.pass ? '✓' : '✗') + ' <code>' + esc(t.expr) + '</code>' + (t.pass ? '' : ' → 기댓값 <code>' + esc(t.expected) + '</code>, 실제 <code>' + esc(t.got) + '</code>') + '</li>').join('') + '</ul>';
            return { correct: passed === res.testResults.length, detail };
          },
          revealAnswer: () => q.solution ? '<div class="fb-answer"><b>예시 답안</b>' + highlight(q.solution) + '</div>' : ''
        };
      }
    },
    bug: {
      mount(q, root) {
        const lines = q.code.split('\n');
        let sel = -1;
        root.innerHTML = '<div class="bug-lines">' + lines.map((l, i) => '<button class="bug-line" data-l="' + (i + 1) + '"><span class="ln">' + (i + 1) + '</span><code>' + esc(l || ' ') + '</code></button>').join('') + '</div>';
        root.querySelectorAll('.bug-line').forEach(b => b.onclick = () => { root.querySelectorAll('.bug-line').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); sel = +b.dataset.l; });
        addTryButton(q.code, root, q.sloppy);
        return {
          async check() { if (sel < 0) { toast('줄을 하나 고르세요.'); return null; } return { correct: sel === q.answer }; },
          revealAnswer: () => '<div class="fb-answer"><b>정답</b> ' + q.answer + '번째 줄</div>'
        };
      }
    },
    order: {
      mount(q, root, ch, idx) {
        let order = shuffle(q.items.map((_, i) => i), idx + 3);
        if (order.every((v, i) => v === i)) order.reverse();
        const draw = () => {
          root.innerHTML = (q.code ? highlight(q.code) : '') + '<ol class="order-list">' + order.map((v, i) => '<li><span class="ord">' + (i + 1) + '</span><span class="otext">' + inline(q.items[v]) + '</span><span class="obtns"><button data-up="' + i + '" ' + (i === 0 ? 'disabled' : '') + '>▲</button><button data-down="' + i + '" ' + (i === order.length - 1 ? 'disabled' : '') + '>▼</button></span></li>').join('') + '</ol>';
          root.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw(); });
          root.querySelectorAll('[data-down]').forEach(b => b.onclick = () => { const i = +b.dataset.down; [order[i + 1], order[i]] = [order[i], order[i + 1]]; draw(); });
          if (q.code) addTryButton(q.code, root, q.sloppy);
        };
        draw();
        return {
          async check() { return { correct: order.every((v, i) => v === i) }; },
          revealAnswer: () => '<div class="fb-answer"><b>정답 순서</b><ol>' + q.items.map(x => '<li>' + inline(x) + '</li>').join('') + '</ol></div>'
        };
      }
    }
  };

  function mountChoice(q, root, ch, idx, withCode) {
    const order = q.shuffle === false ? q.options.map((_, i) => i) : shuffle(q.options.map((_, i) => i), idx + 11);
    let sel = -1;
    root.innerHTML = (withCode || q.code ? highlight(q.code) : '') + '<div class="choices">' + order.map((oi, k) => {
      const opt = q.options[oi];
      const body = /\n/.test(opt) ? '<pre>' + esc(opt) + '</pre>' : inline(opt);
      return '<button class="choice" data-o="' + oi + '"><span class="key">' + 'ABCDEF'[k] + '</span><span class="ctext">' + body + '</span></button>';
    }).join('') + '</div>';
    root.querySelectorAll('.choice').forEach(b => b.onclick = () => { root.querySelectorAll('.choice').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); sel = +b.dataset.o; });
    return {
      async check() {
        if (sel < 0) { toast('보기를 하나 고르세요.'); return null; }
        root.querySelectorAll('.choice').forEach(b => b.classList.remove('right', 'wrong'));
        const b = root.querySelector('.choice[data-o="' + sel + '"]');
        b.classList.add(sel === q.answer ? 'right' : 'wrong');
        return { correct: sel === q.answer };
      }
    };
  }

  let tryUnlocked = false;
  function addTryButton(code, root, sloppy) {
    if (/^\s*</.test(code)) return; // HTML 코드는 실행기에서 돌릴 수 없다
    if (!tryUnlocked) root.appendChild(el('<p class="muted small try-locked">정답을 맞히거나 기회를 다 쓰면 코드를 직접 실행해 볼 수 있어요.</p>'));
    const b = el('<div class="row-actions try-row"' + (tryUnlocked ? '' : ' hidden') + '><button class="btn subtle small">에디터에서 실행해 보기 ▶</button></div>');
    b.querySelector('button').onclick = () => { setEditor({ kind: 'quiz', initial: code, label: '문제 코드', sloppy }); runEditor(); };
    root.appendChild(b);
  }

  // ───────────────────────── 에디터와 실행 ─────────────────────────
  function setupEditor() {
    editor = CodeMirror($('#editorWrap'), {
      value: '', mode: 'javascript', lineNumbers: true, tabSize: 2, indentUnit: 2,
      matchBrackets: true, autoCloseBrackets: true, lineWrapping: false,
      extraKeys: { 'Ctrl-Enter': runEditor, 'Cmd-Enter': runEditor, Tab: (cm) => cm.replaceSelection('  ') }
    });
    editor.on('change', () => { if (editorCtx && editorCtx.onChange) editorCtx.onChange(editor.getValue()); });
  }
  function setEditor(ctx) {
    editorCtx = null;
    editor.setValue(ctx.value != null ? ctx.value : ctx.initial);
    editorCtx = ctx;
    $('#fileTab').textContent = (ctx.label ? ctx.label + ' — ' : '') + 'script.js';
    setTimeout(() => editor.refresh(), 0);
  }
  let saveTimer = null;
  function saveProgressDebounced() { clearTimeout(saveTimer); saveTimer = setTimeout(saveProgress, 600); }

  function consoleWrite(logs, clear) {
    const body = $('#consoleBody');
    if (clear) body.innerHTML = '';
    logs.forEach(l => body.appendChild(el('<div class="log ' + l.kind + '">' + esc(l.text === '' ? ' ' : l.text) + '</div>')));
    body.scrollTop = body.scrollHeight;
  }
  let running = false, runLock = false;
  const RUN_LABEL = '▶ 실행 <kbd>Ctrl+Enter</kbd>';
  function setRunLock(on) {
    runLock = on; setFocusMode(on);
    const btn = $('#runBtn'); if (!btn || running) return;
    btn.disabled = on;
    btn.innerHTML = on ? '🔒 실행' : RUN_LABEL;
    btn.title = on ? '정답을 맞히거나 기회를 다 쓰면 실행할 수 있어요' : '';
  }
  // 집중 모드: 잠긴 문제를 푸는 동안에는 에디터와 개념 탭을 숨기고 문제만 보여 준다.
  function setFocusMode(on) {
    const learn = $('.learn'); if (!learn) return;
    const was = learn.classList.contains('focus');
    learn.classList.toggle('focus', on);
    const lt = document.querySelector('.tabs [data-tab=learn]');
    if (lt) lt.disabled = on;
    const note = $('#tabNote'); if (note) note.hidden = !on;
    if (was && !on && editor) setTimeout(() => editor.refresh(), 0);
  }
  async function runEditor() {
    if (runLock) { toast('이 문제는 정답을 맞히거나 기회를 다 쓰면 실행할 수 있어요.'); return; }
    if (running) return; running = true;
    const btn = $('#runBtn'); btn.disabled = true; btn.innerHTML = '실행 중…';
    $('#consoleBody').innerHTML = '';
    const res = await Runner.run(editor.getValue(), { onLog: (e) => consoleWrite([e]), sloppy: editorCtx && editorCtx.sloppy });
    if (res.timedOut) consoleWrite(res.logs.slice(-1));
    if (!$('#consoleBody').children.length) consoleWrite([{ kind: 'sys', text: '(출력 없음 — console.log로 값을 찍어 보세요)' }]);
    running = false; setRunLock(runLock);
  }

  // ───────────────────────── 라우터 ─────────────────────────
  function route() {
    closeToc();
    if (!profile || !profiles().includes(profile)) {
      $('#app').innerHTML = '';
      profileModal(true);
      return;
    }
    if (!progress) loadProgress();
    renderTopProgress();
    const h = location.hash.replace(/^#\/?/, '');
    const m = h.match(/^c\/([\w-]+)(?:\/(quiz|practice)(?:\/(\d+))?)?/);
    if (m) renderChapter(m[1], m[2] || 'learn', m[3] ? +m[3] : 0); else if (h === 'stats') renderStats(); else if (h === 'review') renderReview(); else if (h === 'viewer') renderViewer(); else renderHome();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeToc(); });
  // 퀴즈 단축키: 1~6 또는 A~F로 보기 선택(버그 찾기는 줄 번호), Enter로 제출, 맞힌 뒤 Enter로 다음 문제.
  document.addEventListener('keydown', (e) => {
    const qbody = $('#qbody'); if (!qbody || !$('#modal').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, tag = t.tagName;
    if (t.closest && t.closest('.CodeMirror')) return;
    const typing = tag === 'TEXTAREA' || (tag === 'INPUT' && !t.classList.contains('blank'));
    if (e.key === 'Enter' && !e.shiftKey && tag !== 'TEXTAREA' && !(tag === 'BUTTON' && !t.closest('#qbody'))) {
      const next = $('#fbNext'), check = $('#checkBtn');
      if (next) { e.preventDefault(); next.click(); }
      else if (check && !check.hidden && !check.disabled && (tag !== 'INPUT' || t.classList.contains('blank'))) { e.preventDefault(); check.click(); }
      return;
    }
    if (typing || tag === 'INPUT') return;
    let k = -1;
    if (/^[1-9]$/.test(e.key)) k = +e.key - 1; else if (/^[a-fA-F]$/.test(e.key)) k = e.key.toLowerCase().charCodeAt(0) - 97;
    if (k < 0) return;
    const opts = qbody.querySelectorAll('.choice, .bug-line');
    if (opts[k]) { e.preventDefault(); opts[k].click(); opts[k].focus({ preventScroll: true }); }
  });
  route();
})();
