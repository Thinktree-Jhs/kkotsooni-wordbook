// 꽃순이 단어장 핵심 로직 (브라우저·Node 공용)
export const STORE_KEY = 'mannung-ggambbagi.v1';
export const GRADES = [
  { id: 'm1', label: '중1', cefr: 'A1' },
  { id: 'm2', label: '중2', cefr: 'A2' },
  { id: 'm3', label: '중3', cefr: 'B1' },
  { id: 'h1', label: '고1', cefr: 'B1+' },
  { id: 'h2', label: '고2', cefr: 'B2' },
  { id: 'h3', label: '고3', cefr: 'C1·C2' },
  { id: 'life', label: '생활영어', cefr: '표현' },
];
// SRS 단계별 복습 간격(일). 틀리면 0단계로, 맞히면 한 단계씩 올라간다.
export const SRS_INTERVALS = [0, 1, 3, 7, 14, 30, 60];

export function freshStore() {
  return {
    settings: { grades: GRADES.map(g => g.id), dark: false },
    activities: [], mistakes: {}, attempts: [], known: [], examDraft: null,
  };
}
export function readStore(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(STORE_KEY);
    if (!raw) return freshStore();
    const value = JSON.parse(raw);
    const base = freshStore();
    return {
      ...base, ...value,
      settings: { ...base.settings, ...(value.settings || {}) },
      mistakes: value.mistakes || {}, activities: value.activities || [],
      attempts: value.attempts || [], known: value.known || [],
      examDraft: value.examDraft || null,
    };
  } catch { return freshStore(); }
}
export function writeStore(state, storage = globalThis.localStorage) {
  try { storage?.setItem(STORE_KEY, JSON.stringify(state)); return true; } catch { return false; }
}
export function selectedItems(items, grades) { return items.filter(item => grades.includes(item.grade)); }
export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
// 주관식 정규화: 둥근 따옴표·물결표·구두점·공백 차이를 흡수한다.
export function normalizeAnswer(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[‘’‚‛`´]/g, "'")
    .replace(/[“”„«»]/g, '"')
    .replace(/[~～∼]/g, '')
    .trim().toLocaleLowerCase()
    .replace(/[.,!?;:'"()[\]{}<>·…-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
// 복수 뜻("원인, 야기하다" / "A; B" / "A/B")을 허용 정답 목록으로 펼친다.
export function expandAccepted(value) {
  const out = new Set();
  const raw = String(value ?? '').trim();
  if (!raw) return [];
  out.add(raw);
  for (const part of raw.split(/[,;/·]/)) {
    const p = part.trim().replace(/^~+/, '').trim();
    if (p) out.add(p);
  }
  return [...out];
}
const answerKeys = (item, direction) => direction === 'toKo'
  ? [...expandAccepted(item.ko), ...(item.acceptedKo || []).flatMap(expandAccepted)]
  : [...expandAccepted(item.en), ...(item.acceptedEn || []).flatMap(expandAccepted)];
const displayedAnswer = (item, direction) => direction === 'toKo' ? item.ko : item.en;

// 시험 출제: 고유 단어 기준(한 단어는 한 문항만). 재료가 부족하면 축소 출제하고 안내 정보를 함께 반환.
export function buildExam(items, { count = 20, multipleChoiceCount = 14, random = Math.random } = {}) {
  const unique = [...new Map(items.map(item => [item.id, item])).values()];
  const picked = shuffle(unique, random).slice(0, Math.min(count, unique.length));
  const questions = picked.map((item, index) => {
    const direction = random() < 0.5 ? 'toKo' : 'toEn';
    const type = index < Math.min(multipleChoiceCount, picked.length) ? 'choice' : 'short';
    const question = {
      id: `${item.id}:${direction}`, itemId: item.id, direction, type,
      prompt: direction === 'toKo' ? item.en : item.ko,
      answer: displayedAnswer(item, direction), accepted: answerKeys(item, direction),
    };
    if (type === 'choice') {
      const correctValue = displayedAnswer(item, direction);
      const distractors = [...new Set(unique.filter(c => c.id !== item.id)
        .map(c => direction === 'toKo' ? c.ko : c.en)
        .filter(v => normalizeAnswer(v) !== normalizeAnswer(correctValue)))];
      question.choices = shuffle([correctValue, ...shuffle(distractors, random).slice(0, 3)], random);
    }
    return question;
  });
  return {
    questions,
    requested: count,
    actual: questions.length,
    reduced: questions.length < count,
    notice: questions.length < count
      ? `선택한 범위에서 만들 수 있는 고유 문항이 ${questions.length}개라 ${questions.length}문항으로 줄여 출제했어요.`
      : '',
  };
}
export function gradeQuestion(question, response) {
  const normalized = normalizeAnswer(response);
  if (!normalized) return false;
  if (question.type === 'choice') return normalized === normalizeAnswer(question.answer);
  return question.accepted.some(answer => normalizeAnswer(answer) === normalized);
}
export function gradeExam(questions, answers = {}) {
  return questions.map(question => ({ question, response: answers[question.id] ?? '', correct: gradeQuestion(question, answers[question.id]) }));
}
// OX 오답 보기: 범위 안에서 무작위로 뽑는다(첫 항목 고정 금지).
export function pickOxDistractor(items, item, random = Math.random) {
  const pool = items.filter(c => c.id !== item.id && normalizeAnswer(c.ko) !== normalizeAnswer(item.ko));
  if (!pool.length) return null;
  return pool[Math.floor(random() * pool.length)];
}

export function nextReviewAt(stage, now = new Date()) {
  const days = SRS_INTERVALS[Math.min(stage, SRS_INTERVALS.length - 1)];
  const d = new Date(now); d.setDate(d.getDate() + days);
  return d.toISOString();
}
// 학습 기록 + SRS: 틀리면 오답 등록(0단계), 맞히면 단계 상승. 최고 단계에서 맞혀야 오답에서 졸업한다.
export function recordActivity(state, { kind, item, correct, mode = kind, detail = null, now = new Date() }) {
  const timestamp = now.toISOString();
  state.activities.unshift({ at: timestamp, kind, correct: Boolean(correct), itemId: item?.id ?? null, grade: item?.grade ?? null });
  if (item) {
    const existing = state.mistakes[item.id];
    if (correct) {
      state.known = [...new Set([...(state.known || []), item.id])];
      if (existing) {
        const stage = (existing.stage || 0) + 1;
        if (stage >= SRS_INTERVALS.length - 1) delete state.mistakes[item.id];
        else state.mistakes[item.id] = { ...existing, stage, lastSeen: timestamp, lastMode: mode, nextReview: nextReviewAt(stage, now) };
      }
    } else {
      state.mistakes[item.id] = {
        itemId: item.id, grade: item.grade,
        wrongCount: (existing?.wrongCount || 0) + 1,
        stage: 0, lastSeen: timestamp, lastMode: mode,
        detail: detail || existing?.detail || null,
        nextReview: nextReviewAt(0, now),
      };
    }
  }
  if (state.activities.length > 5000) state.activities.length = 5000;
  return state;
}
export function dueMistakes(state, items, grades, now = new Date()) {
  const byId = new Map(items.map(i => [i.id, i]));
  return Object.values(state.mistakes)
    .filter(m => { const item = byId.get(m.itemId); return item && grades.includes(item.grade); })
    .sort((a, b) => String(a.nextReview || '').localeCompare(String(b.nextReview || '')))
    .map(m => ({ ...m, item: byId.get(m.itemId), due: !m.nextReview || new Date(m.nextReview) <= now }));
}
function startOfDay(date) { const d = new Date(date); d.setHours(0, 0, 0, 0); return d; }
export function periodDays(period = 'week', now = new Date()) {
  const today = startOfDay(now);
  if (period === 'month') {
    return Array.from({ length: 30 }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - (29 - i)); return d; });
  }
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d; });
}
const dayKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
// 통계는 선택 범위로 분리한다.
export function aggregatePeriod(activities, period = 'week', now = new Date(), grades = null) {
  const rows = grades ? activities.filter(a => !a.grade || grades.includes(a.grade)) : activities;
  return periodDays(period, now).map(date => {
    const key = dayKey(date);
    const day = rows.filter(a => dayKey(new Date(a.at)) === key);
    const quizzes = day.filter(a => ['ox', 'exam'].includes(a.kind));
    const correct = quizzes.filter(a => a.correct).length;
    return {
      key, label: period === 'month' ? String(date.getDate()) : ['월', '화', '수', '목', '금', '토', '일'][(date.getDay() + 6) % 7],
      learned: day.length, quizzes: quizzes.length, correct,
      rate: quizzes.length ? Math.round(correct / quizzes.length * 100) : 0,
    };
  });
}
export function summarize(state, grades = null, now = new Date()) {
  const inScope = a => !grades || !a.grade || grades.includes(a.grade);
  const today = now.toDateString();
  const todayRows = state.activities.filter(a => inScope(a) && new Date(a.at).toDateString() === today);
  const quizzes = state.activities.filter(a => inScope(a) && ['ox', 'exam'].includes(a.kind));
  const mistakes = Object.values(state.mistakes).filter(m => !grades || !m.grade || grades.includes(m.grade));
  return {
    studiedToday: todayRows.length,
    mistakes: mistakes.length,
    due: mistakes.filter(m => !m.nextReview || new Date(m.nextReview) <= now).length,
    accuracy: quizzes.length ? Math.round(quizzes.filter(a => a.correct).length / quizzes.length * 100) : 0,
    exams: state.attempts.filter(a => !grades || !a.grades || a.grades.some(g => grades.includes(g))).length,
  };
}
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
