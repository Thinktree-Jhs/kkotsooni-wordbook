import {
  GRADES, readStore, writeStore, selectedItems, shuffle, buildExam, gradeExam,
  pickOxDistractor, recordActivity, dueMistakes, aggregatePeriod, summarize, esc,
} from './logic.js';

const app = document.getElementById('app');
let ITEMS = [];
let META = {};
let state = readStore();
let view = 'home';
let toastTimer = null;

function save() {
  if (!writeStore(state)) toast('저장에 실패했어요. 브라우저 저장 공간을 확인해 주세요.');
}
function toast(message) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = message;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3200);
}
function speak(text) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = 0.92;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch { toast('이 기기에서는 발음 듣기를 쓸 수 없어요.'); }
}
const gradeLabel = id => GRADES.find(g => g.id === id)?.label || id;
const scope = () => selectedItems(ITEMS, state.settings.grades);

function header() {
  return `<header class="top">
    <img src="./logo.webp" alt="꽃순이 단어장 부엉이 로고">
    <div><h1>꽃순이 단어장</h1><div class="sub">영어 단어 ${META.count?.toLocaleString() || ''}개 · 오프라인 단어장</div></div>
    <div class="spacer"></div>
    <button class="icon-btn" id="darkBtn" aria-label="다크 모드 전환">${state.settings.dark ? '☀️' : '🌙'}</button>
  </header>`;
}
function tabs() {
  const defs = [['home', '🏠', '홈'], ['card', '🃏', '카드'], ['ox', '⭕', 'OX'], ['exam', '📝', '시험'], ['review', '🔁', '오답'], ['stats', '📊', '통계']];
  return `<nav class="tabs" aria-label="주 메뉴">${defs.map(([id, ic, label]) =>
    `<button data-view="${id}" ${view === id ? 'aria-current="page"' : ''}><span class="ic">${ic}</span>${label}</button>`).join('')}</nav>`;
}
function gradeChips() {
  return `<div class="chips" role="group" aria-label="학습 범위 선택">${GRADES.map(g => {
    const count = ITEMS.filter(i => i.grade === g.id).length;
    return `<button class="chip" data-grade="${g.id}" aria-pressed="${state.settings.grades.includes(g.id)}">${g.label} <span class="small">${count.toLocaleString()}</span></button>`;
  }).join('')}</div>
  <p class="muted small">학년 구분은 CEFR 수준을 기준으로 나눈 자체 배분이며, 교재·교육과정의 공식 목록이 아니에요.</p>`;
}
function render() {
  document.body.classList.toggle('dark', Boolean(state.settings.dark));
  const views = { home: viewHome, card: viewCard, ox: viewOx, exam: viewExam, review: viewReview, stats: viewStats };
  app.innerHTML = `${header()}<main>${views[view]()}</main>${tabs()}`;
  bindCommon();
  ({ card: bindCard, ox: bindOx, exam: bindExam, review: bindReview, stats: bindStats, home: bindHome }[view] || (() => {}))();
}
function bindCommon() {
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { view = b.dataset.view; render(); }));
  document.getElementById('darkBtn').addEventListener('click', () => { state.settings.dark = !state.settings.dark; save(); render(); });
  document.querySelectorAll('[data-grade]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.grade;
    const set = new Set(state.settings.grades);
    set.has(id) ? set.delete(id) : set.add(id);
    if (!set.size) { toast('학습 범위를 하나 이상 골라 주세요.'); return; }
    state.settings.grades = [...set]; save(); render();
  }));
  document.querySelectorAll('[data-speak]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); speak(b.dataset.speak); }));
}
function summaryCards() {
  const s = summarize(state, state.settings.grades);
  return `<div class="card"><h2>오늘의 학습</h2><div class="stats">
    <div><div class="num">${s.studiedToday}</div><div class="lab">오늘 학습</div></div>
    <div><div class="num">${s.due}</div><div class="lab">복습할 오답</div></div>
    <div><div class="num">${s.accuracy}%</div><div class="lab">퀴즈 정답률</div></div>
    <div><div class="num">${s.exams}</div><div class="lab">시험 횟수</div></div>
  </div></div>`;
}
function viewHome() {
  return `${summaryCards()}
  <div class="card"><h2>학습 범위</h2>${gradeChips()}
    <p class="muted">선택한 범위에서 <strong>${scope().length.toLocaleString()}개</strong>를 공부해요.</p>
    <div class="row">
      <button class="btn gold" data-go="card">🃏 플래시카드</button>
      <button class="btn" data-go="exam">📝 시험 보기</button>
    </div>
  </div>
  <div class="card"><h2>데이터</h2>
    <div class="row">
      <button class="btn secondary" id="exportBtn">학습 기록 내보내기</button>
      <button class="btn secondary" id="importBtn">가져오기</button>
      <input type="file" id="importFile" accept="application/json" hidden>
    </div>
    <p class="muted small">기록은 이 브라우저에만 저장돼요. 외부 서버로 전송되지 않습니다.</p>
  </div>
  <footer class="legal card"><h2>저작권 안내</h2>
    <p><strong>© 2026 정홍석. 모든 권리 보유.</strong></p>
    <p>이 앱(코드·디자인·구성)은 저작권자의 허락 없이 상업적으로 사용하거나 복제·재배포할 수 없습니다. 개인 학습용으로 링크를 열어 사용하는 것은 자유롭게 하실 수 있습니다.</p>
    <p>다만 아래 단어 데이터는 각 출처의 라이선스를 따르며, 그 부분은 해당 라이선스 조건이 우선합니다.</p>
    <h2>단어 데이터 출처·라이선스</h2>${META.licenseHtml || ''}</footer>`;
}
function bindHome() {
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { view = b.dataset.go; render(); }));
  document.getElementById('exportBtn')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'kkotsooni-wordbook-backup.json'; a.click();
    URL.revokeObjectURL(a.href);
  });
  const file = document.getElementById('importFile');
  document.getElementById('importBtn')?.addEventListener('click', () => file.click());
  file?.addEventListener('change', async () => {
    try {
      const value = JSON.parse(await file.files[0].text());
      if (!value || typeof value !== 'object' || !value.settings) throw new Error('bad');
      state = { ...state, ...value }; save(); render(); toast('학습 기록을 가져왔어요.');
    } catch { toast('가져오기에 실패했어요. 백업 파일을 확인해 주세요.'); }
  });
}

// ---- 플래시카드 ----
let deck = [], deckIndex = 0, flipped = false;
function newDeck(items) { deck = shuffle(items); deckIndex = 0; flipped = false; }
function viewCard() {
  if (!deck.length) newDeck(scope());
  const item = deck[deckIndex % deck.length];
  if (!item) return `<div class="card"><h2>플래시카드</h2><p>선택한 범위에 단어가 없어요.</p></div>`;
  return `<div class="card"><h2>플래시카드 <span class="badge">${gradeLabel(item.grade)} · ${esc(item.level)}</span></h2>
    <div class="judge-bar" role="group" aria-label="단어 판정">
      <button class="judge again" id="cardAgain">↩ 다시 볼래요</button>
      <button class="judge known" id="cardKnown">✓ 알고 있어요</button>
    </div>
    <div class="flash" id="flashCard" role="button" tabindex="0" aria-label="카드 뒤집기">
      ${flipped
        ? `<div class="ko">${esc(item.ko)}</div><div class="en-row"><span class="pos">${esc(item.en)} · ${esc(item.pos)}</span><button class="speak-btn" data-speak="${esc(item.en)}" aria-label="발음 듣기">🔊</button></div>${item.example ? `<div class="ex">${esc(item.example)}</div>` : ''}`
        : `<div class="en-row"><span class="en">${esc(item.en)}</span><button class="speak-btn" data-speak="${esc(item.en)}" aria-label="발음 듣기">🔊</button></div><div class="pos">${esc(item.pos)} · 눌러서 뜻 보기</div>`}
    </div>
    <div class="row">
      <button class="btn secondary" id="cardNext">다음 →</button>
    </div>
    <p class="muted small">${(deckIndex % deck.length) + 1} / ${deck.length}</p>
  </div>`;
}
function bindCard() {
  const item = deck[deckIndex % deck.length];
  if (!item) return;
  const flip = () => { flipped = !flipped; render(); };
  document.getElementById('flashCard').addEventListener('click', flip);
  document.getElementById('flashCard').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  document.getElementById('cardNext').addEventListener('click', () => { deckIndex++; flipped = false; render(); });
  document.getElementById('cardKnown').addEventListener('click', () => { recordActivity(state, { kind: 'card', item, correct: true }); save(); deckIndex++; flipped = false; render(); });
  document.getElementById('cardAgain').addEventListener('click', () => { recordActivity(state, { kind: 'card', item, correct: false }); save(); deckIndex++; flipped = false; render(); });
}

// ---- OX 퀴즈 ----
let ox = null;
function newOx() {
  const items = scope();
  if (items.length < 2) { ox = null; return; }
  const item = items[Math.floor(Math.random() * items.length)];
  const truth = Math.random() < 0.5;
  const shown = truth ? item : pickOxDistractor(items, item);
  ox = { item, shownKo: shown.ko, truth, answered: null };
}
function viewOx() {
  if (!ox) newOx();
  if (!ox) return `<div class="card"><h2>OX 퀴즈</h2><p>범위를 넓혀 주세요.</p></div>`;
  const { item, shownKo, truth, answered } = ox;
  return `<div class="card"><h2>OX 퀴즈 <span class="badge">${gradeLabel(item.grade)}</span></h2>
    <div class="flash" style="min-height:170px">
      <div class="en">${esc(item.en)}</div>
      <div class="ko">= ${esc(shownKo)}</div>
      <div class="pos">뜻이 맞으면 O, 틀리면 X</div>
    </div>
    ${answered === null
      ? `<div class="ox-btns"><button class="btn good" id="oxO" aria-label="맞다">⭕</button><button class="btn bad" id="oxX" aria-label="틀리다">❌</button></div>`
      : `<p class="${answered ? 'result-ok' : 'result-no'}">${answered ? '정답이에요!' : '아쉬워요.'} ${esc(item.en)} = ${esc(item.ko)}</p>
         <div class="row"><button class="btn secondary" data-speak="${esc(item.en)}">🔊 발음</button><button class="btn gold" id="oxNext">다음 문제</button></div>`}
  </div>`;
}
function bindOx() {
  if (!ox) return;
  const answer = choice => {
    const correct = choice === ox.truth;
    ox.answered = correct;
    recordActivity(state, { kind: 'ox', item: ox.item, correct });
    save(); render();
  };
  document.getElementById('oxO')?.addEventListener('click', () => answer(true));
  document.getElementById('oxX')?.addEventListener('click', () => answer(false));
  document.getElementById('oxNext')?.addEventListener('click', () => { newOx(); render(); });
}

// ---- 시험 ----
let exam = null, examTimer = null;
function serializeExam() {
  if (!exam) { state.examDraft = null; return; }
  state.examDraft = {
    questions: exam.questions.map(q => ({ id: q.id, itemId: q.itemId, direction: q.direction, type: q.type, prompt: q.prompt, answer: q.answer, accepted: q.accepted, choices: q.choices || null })),
    answers: exam.answers, endAt: exam.endAt, grades: [...state.settings.grades], notice: exam.notice,
  };
}
function restoreExam() {
  const draft = state.examDraft;
  if (!draft?.questions?.length) return false;
  exam = { questions: draft.questions, answers: draft.answers || {}, endAt: draft.endAt, notice: draft.notice || '', result: null };
  return true;
}
function viewExam() {
  if (exam?.result) {
    const rows = exam.result;
    const score = rows.filter(r => r.correct).length;
    return `<div class="card"><h2>시험 결과 ${score} / ${rows.length}</h2>
      <table><thead><tr><th>문제</th><th>내 답</th><th>정답</th><th></th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(r.question.prompt)}</td><td>${esc(r.response || '(무응답)')}</td><td>${esc(r.question.answer)}</td><td class="${r.correct ? 'result-ok' : 'result-no'}">${r.correct ? '○' : '✕'}</td></tr>`).join('')}
      </tbody></table>
      <div class="row" style="margin-top:1rem"><button class="btn gold" id="examAgain">새 시험</button><button class="btn secondary" data-go="review">오답 복습</button></div>
    </div>`;
  }
  if (!exam) {
    const hasDraft = Boolean(state.examDraft?.questions?.length);
    return `<div class="card"><h2>시험</h2>${gradeChips()}
      <p class="muted">선택한 범위에서 고유 단어 20문항(객관식 14·주관식 6), 제한시간 15분이에요. 범위가 좁으면 가능한 만큼 줄여 출제하고 알려드려요.</p>
      ${hasDraft ? `<div class="row"><button class="btn gold" id="examResume">하던 시험 이어서 풀기</button><button class="btn secondary" id="examDiscard">버리고 새로 시작</button></div>`
        : `<button class="btn gold" id="examStart" style="width:100%">시험 시작</button>`}
    </div>`;
  }
  const remain = Math.max(0, Math.round((exam.endAt - Date.now()) / 1000));
  return `<div class="card"><h2>시험 <span class="timer" id="examTimer">${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, '0')}</span></h2>
    ${exam.notice ? `<p class="muted">${esc(exam.notice)}</p>` : ''}
    ${exam.questions.map((q, i) => `<div class="q"><div class="prompt">${i + 1}. ${esc(q.prompt)} ${q.direction === 'toKo' ? `<button class="chip" data-speak="${esc(q.prompt)}">🔊</button>` : ''}</div>
      ${q.type === 'choice'
        ? `<div class="choices">${q.choices.map(c => `<button class="choice" data-q="${esc(q.id)}" data-v="${esc(c)}" aria-pressed="${exam.answers[q.id] === c}">${esc(c)}</button>`).join('')}</div>`
        : `<input type="text" data-short="${esc(q.id)}" value="${esc(exam.answers[q.id] || '')}" placeholder="답을 입력하세요" autocomplete="off">`}
    </div>`).join('')}
    <button class="btn gold" id="examSubmit" style="width:100%">제출하기</button>
  </div>`;
}
function startExam() {
  const built = buildExam(scope(), { count: 20, multipleChoiceCount: 14 });
  if (!built.questions.length) { toast('선택한 범위에 단어가 없어요.'); return; }
  exam = { questions: built.questions, answers: {}, endAt: Date.now() + 15 * 60 * 1000, notice: built.notice, result: null };
  serializeExam(); save(); render();
}
function submitExam() {
  if (!exam || exam.result) return;
  clearInterval(examTimer);
  const rows = gradeExam(exam.questions, exam.answers);
  const byId = new Map(ITEMS.map(i => [i.id, i]));
  for (const r of rows) recordActivity(state, { kind: 'exam', item: byId.get(r.question.itemId), correct: r.correct });
  state.attempts.unshift({ at: new Date().toISOString(), score: rows.filter(r => r.correct).length, total: rows.length, grades: [...state.settings.grades] });
  exam.result = rows;
  state.examDraft = null;
  save(); render();
}
function bindExam() {
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { view = b.dataset.go; render(); }));
  document.getElementById('examStart')?.addEventListener('click', startExam);
  document.getElementById('examAgain')?.addEventListener('click', () => { exam = null; render(); });
  document.getElementById('examResume')?.addEventListener('click', () => { restoreExam(); render(); });
  document.getElementById('examDiscard')?.addEventListener('click', () => { state.examDraft = null; save(); startExam(); });
  document.getElementById('examSubmit')?.addEventListener('click', submitExam);
  document.querySelectorAll('.choice').forEach(b => b.addEventListener('click', () => {
    exam.answers[b.dataset.q] = b.dataset.v; serializeExam(); save(); render();
  }));
  document.querySelectorAll('[data-short]').forEach(input => input.addEventListener('input', () => {
    exam.answers[input.dataset.short] = input.value; serializeExam(); save();
  }));
  clearInterval(examTimer);
  if (exam && !exam.result) {
    examTimer = setInterval(() => {
      const el = document.getElementById('examTimer');
      if (!el) { clearInterval(examTimer); return; }
      const remain = Math.max(0, Math.round((exam.endAt - Date.now()) / 1000));
      el.textContent = `${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, '0')}`;
      if (remain <= 0) submitExam();
    }, 500);
  }
}

// ---- 오답 복습 ----
function viewReview() {
  const rows = dueMistakes(state, ITEMS, state.settings.grades);
  return `<div class="card"><h2>오답 복습 <span class="badge">선택 범위 ${rows.length}개</span></h2>${gradeChips()}
    ${rows.length ? `<div class="row"><button class="btn gold" id="reviewCards">오답 카드 학습</button></div>
    <table><thead><tr><th>단어</th><th>뜻</th><th>단계</th><th></th></tr></thead><tbody>
    ${rows.map(r => `<tr><td><strong>${esc(r.item.en)}</strong> <span class="badge">${gradeLabel(r.item.grade)}</span></td>
      <td>${esc(r.item.ko)}</td><td>${r.due ? '지금 복습' : `${(r.stage || 0) + 1}단계`}</td>
      <td><button class="chip" data-del="${r.itemId}">지우기</button></td></tr>`).join('')}
    </tbody></table>` : '<p class="muted">선택한 범위에 오답이 없어요. 잘하고 계세요!</p>'}
  </div>`;
}
function bindReview() {
  document.getElementById('reviewCards')?.addEventListener('click', () => {
    const rows = dueMistakes(state, ITEMS, state.settings.grades);
    newDeck(rows.map(r => r.item)); view = 'card'; render();
  });
  document.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
    delete state.mistakes[b.dataset.del]; save(); render();
  }));
}

// ---- 통계 ----
let statsPeriod = 'week';
function viewStats() {
  const rows = aggregatePeriod(state.activities, statsPeriod, new Date(), state.settings.grades);
  const max = Math.max(1, ...rows.map(r => r.learned));
  return `${summaryCards()}<div class="card"><h2>통계 <span class="badge">선택 범위</span></h2>${gradeChips()}
    <div class="row">
      <button class="btn ${statsPeriod === 'week' ? 'gold' : 'secondary'}" data-period="week">주간</button>
      <button class="btn ${statsPeriod === 'month' ? 'gold' : 'secondary'}" data-period="month">월간</button>
    </div>
    <div class="bars">${rows.map(r => `<div class="bar" style="height:${Math.max(3, r.learned / max * 100)}%" title="${r.key} 학습 ${r.learned} · 정답률 ${r.rate}%"></div>`).join('')}</div>
    <div class="bars-lab">${rows.map(r => `<span>${r.label}</span>`).join('')}</div>
    <p class="muted small">막대는 날짜별 학습량이에요. 시험 ${state.attempts.length}회 응시했어요.</p>
  </div>`;
}
function bindStats() {
  document.querySelectorAll('[data-period]').forEach(b => b.addEventListener('click', () => { statsPeriod = b.dataset.period; render(); }));
}

async function init() {
  try {
    const res = await fetch('./words.json');
    const data = await res.json();
    META = data.meta || {};
    ITEMS = data.items.map((row, index) => ({
      id: index, en: row[0], ko: row[1], pos: row[2], level: row[3], grade: row[4],
      example: row[5] || '', acceptedKo: row[6] || [],
    }));
    META.count = ITEMS.length;
    render();
  } catch {
    app.innerHTML = '<p class="loading">단어장을 불러오지 못했어요. 새로고침해 주세요.</p>';
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}
init();
