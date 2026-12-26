/* Smart School — Assessment module: Quizzes (list, scores editor, leaderboard)
   and Question bank (filterable question CRUD that feeds Question paper + Quiz).

   Pattern (same as overview.js):
   - register with screen(key, { title, render })
   - render(holder, params) is async, fills holder.innerHTML, then binds events
   - events are bound to elements inside the holder after each render — no
     global delegation here, so listeners never stack up across re-renders
   - local UI state (active tab, open scores editor, filters) lives in module
     variables so the full-screen re-render that modal() triggers keeps it

   Tables owned here: quizzes, quiz_scores, questions. */

screen('quiz', { title: 'Quizzes', render: renderQuizScreen });
screen('questionbank', { title: 'Question bank', render: renderQuestionBank });

var quizUI = { tab: 'quizzes', scoresFor: '', lbQuiz: '' };
var qbUI = { cls: '', sub: '', chap: '', type: '', search: '' };

/* ---------- small shared helpers ---------- */

function truncText(s, n) {
  s = String(s === null || s === undefined ? '' : s);
  return s.length > n ? esc(s.slice(0, n)) + '…' : esc(s);
}

function classOptions(L) {
  return [{ value: '', label: '— no class —' }].concat(mineFirst(L.classes).map(function (c) {
    return { value: c.id, label: clsName(c) };
  }));
}

function subjectOptions(L) {
  return [{ value: '', label: '— no subject —' }].concat(L.subjects.map(function (s) {
    return { value: s.id, label: s.name };
  }));
}

function qOptionsToList(o) {
  if (Array.isArray(o)) return o;
  try { var p = JSON.parse(String(o || '[]')); return Array.isArray(p) ? p : []; } catch (e) { return []; }
}

function typeTone(t) { return t === 'mcq' ? 'blue' : (t === 'cq' ? 'green' : 'amber'); }

function diffTone(d) {
  return d === 'Easy' ? 'green' : (d === 'Medium' ? 'amber' : (d === 'Hard' ? 'red' : 'gray'));
}

function chaptersFor(chapters, classId, subjectId) {
  return chapters.filter(function (c) {
    return (!classId || c.class_id === classId) && (!subjectId || c.subject_id === subjectId);
  }).sort(function (a, b) { return (a.order_no || 0) - (b.order_no || 0); });
}

function chapterOptions(chs) {
  return [{ value: '', label: '—' }].concat(chs.map(function (c) {
    return { value: c.id, label: (c.order_no ? c.order_no + '. ' : '') + c.title };
  }));
}

function chipRowOf(html) { return '<span class="chip-row">' + html + '</span>'; }

/* =========================================================
   SCREEN 1 — Quizzes  (tabs: Quizzes | Leaderboard)
   ========================================================= */

async function renderQuizScreen(holder) {
  var L = await lookups();
  var quizzes = (await allCached('quizzes')).slice().sort(function (a, b) {
    return String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.title || '').localeCompare(String(a.title || ''));
  });
  var scores = await allCached('quiz_scores');

  // drop stale state
  if (quizUI.scoresFor && !quizzes.some(function (z) { return z.id === quizUI.scoresFor; })) quizUI.scoresFor = '';
  if (quizUI.lbQuiz && !quizzes.some(function (z) { return z.id === quizUI.lbQuiz; })) quizUI.lbQuiz = '';

  var scoredStudents = {};
  scores.forEach(function (s) { if (s.student_id) scoredStudents[s.student_id] = 1; });

  var html = page('Quizzes', 'Quick MCQ tests, per-student scores, and a leaderboard',
    '<button class="btn" data-act="qadd">+ New quiz</button>');

  html += '<div class="stats">' +
    statTile(quizzes.length, 'Quizzes', 'blue') +
    statTile(scores.length, 'Score rows', 'green') +
    statTile(Object.keys(scoredStudents).length, 'Students scored', 'amber') +
    '</div>';

  html += tabsHtml([{ key: 'quizzes', label: 'Quizzes' }, { key: 'leaderboard', label: 'Leaderboard' }], quizUI.tab);

  if (quizUI.tab === 'leaderboard') {
    html += quizLeaderboardHtml(L, quizzes, scores);
  } else {
    html += card('All quizzes', quizTableHtml(L, quizzes, scores));
    html += await quizScoresEditorHtml(L, quizzes, scores);
  }

  holder.innerHTML = html;
  wireQuizEvents(holder, L, quizzes, scores);
}

function quizTableHtml(L, quizzes, scores) {
  var countBy = {};
  scores.forEach(function (s) { countBy[s.quiz_id] = (countBy[s.quiz_id] || 0) + 1; });
  var cols = [
    { label: 'Title', render: function (z) { return '<b>' + esc(z.title) + '</b>'; } },
    { label: 'Class', render: function (z) { return esc(clsName(L.classById[z.class_id]) || '—'); } },
    { label: 'Subject', render: function (z) { return esc((L.subjectById[z.subject_id] || {}).name || '—'); } },
    { label: 'Date', render: function (z) { return z.date ? chip(z.date, 'gray') : '—'; } },
    { label: 'MCQ', align: 'right', render: function (z) { return esc(z.total_mcq || 0); } },
    { label: 'Scores', align: 'right', render: function (z) { return esc(countBy[z.id] || 0); } },
    { label: '', render: function (z) {
        var open = quizUI.scoresFor === z.id;
        return chipRowOf(
          '<button class="btn small ghost" data-act="qedit" data-id="' + esc(z.id) + '">Edit</button>' +
          '<button class="btn small' + (open ? ' ghost' : '') + '" data-act="qscores" data-id="' + esc(z.id) + '">' + (open ? 'Hide scores' : 'Scores') + '</button>' +
          '<button class="btn small ghost" data-act="qdel" data-id="' + esc(z.id) + '">Delete</button>');
      } }
  ];
  return tableHtml(cols, quizzes, { empty: 'No quizzes yet. Click “+ New quiz” to create your first one.' });
}

async function quizScoresEditorHtml(L, quizzes, scores) {
  var quiz = quizzes.filter(function (z) { return z.id === quizUI.scoresFor; })[0];
  if (!quiz) return '';
  var className = clsName(L.classById[quiz.class_id]) || '';
  if (!quiz.class_id) {
    return card('Scores — ' + quiz.title,
      emptyState('This quiz has no class set, so there is no roster to score. Edit the quiz and pick a class first.'));
  }
  var roster = await rosterForClass(quiz.class_id);
  var byStu = {};
  scores.forEach(function (s) { if (s.quiz_id === quiz.id) byStu[s.student_id] = s; });

  var head = '<p class="sub">Roster of ' + esc(className) + '. Type correct / wrong / score for each student, then Save. ' +
    'Saving replaces all scores for this quiz. Blank score = same as correct.</p>';

  var cols = [
    { label: 'Roll', render: function (s) { return esc(s.roll || '—'); } },
    { label: 'Student', render: function (s) { return '<b>' + esc(s.name) + '</b>'; } },
    { label: 'Correct', render: function (s) {
        return '<input type="number" min="0" step="1" data-stu="' + esc(s.id) + '" data-k="correct" value="' + esc((byStu[s.id] || {}).correct != null ? byStu[s.id].correct : '') + '">';
      } },
    { label: 'Wrong', render: function (s) {
        return '<input type="number" min="0" step="1" data-stu="' + esc(s.id) + '" data-k="wrong" value="' + esc((byStu[s.id] || {}).wrong != null ? byStu[s.id].wrong : '') + '">';
      } },
    { label: 'Score' + (quiz.total_mcq ? ' / ' + quiz.total_mcq : ''), render: function (s) {
        return '<input type="number" min="0" step="any" data-stu="' + esc(s.id) + '" data-k="score" value="' + esc((byStu[s.id] || {}).score != null ? byStu[s.id].score : '') + '">';
      } }
  ];
  var actions = chipRowOf(
    '<button class="btn small ghost" data-act="fs-correct">Score = correct</button>' +
    '<button class="btn small ghost" data-act="fs-negative">Score = correct − ¼ × wrong</button>' +
    '<button class="btn small" data-act="qsave">Save scores</button>' +
    '<button class="btn small ghost" data-act="qclose">Close</button>');
  var body = head + (roster.length ? tableHtml(cols, roster, { empty: 'No active students in this class.' }) +
    '<div style="margin-top:10px">' + actions + '</div>' : emptyState('No active students in this class.'));
  return card('Scores — ' + quiz.title, body);
}

function quizLeaderboardHtml(L, quizzes, scores) {
  var pool = quizUI.lbQuiz ? scores.filter(function (s) { return s.quiz_id === quizUI.lbQuiz; }) : scores;
  var agg = {};
  pool.forEach(function (s) {
    if (!s.student_id) return;
    var a = agg[s.student_id] || (agg[s.student_id] = { total: 0, n: 0 });
    a.total += Number(s.score) || 0;
    a.n++;
  });
  var ranked = Object.keys(agg).map(function (id) {
    return { student: L.studentById[id], total: agg[id].total, n: agg[id].n };
  }).filter(function (r) { return r.student; })
    .sort(function (a, b) { return b.total - a.total; });

  var sel = '<label>Quiz</label>' + selectHtml('lb_quiz',
    [{ value: '', label: 'All quizzes (total)' }].concat(quizzes.map(function (z) {
      return { value: z.id, label: z.title + ' · ' + (clsName(L.classById[z.class_id]) || '?') };
    })), quizUI.lbQuiz);
  var scopeLabel = quizUI.lbQuiz
    ? esc(((quizzes.filter(function (z) { return z.id === quizUI.lbQuiz; })[0] || {}).title) || '')
    : 'all quizzes';

  var cols = [
    { label: '#', render: function (r, i) {
        if (i === 0) return chip('1st · Gold', 'amber');
        if (i === 1) return chip('2nd · Silver', 'gray');
        if (i === 2) return chip('3rd · Bronze', 'red');
        return String(i + 1);
      } },
    { label: 'Student', render: function (r) {
        return '<b>' + esc(r.student.name) + '</b>' + (r.student.roll ? ' <span class="sub">' + esc(r.student.roll) + '</span>' : '');
      } },
    { label: 'Class', render: function (r) { return esc(clsName(L.classById[r.student.class_id]) || '—'); } },
    { label: quizUI.lbQuiz ? 'Quiz' : 'Quizzes', align: 'right', render: function (r) {
        return esc(quizUI.lbQuiz ? 1 : r.n);
      } },
    { label: 'Score', align: 'right', render: function (r) { return '<b>' + (Math.round(r.total * 100) / 100) + '</b>'; } }
  ];

  var body = filterBar(sel) +
    '<p class="sub">Ranked by total score across ' + scopeLabel + '.</p>' +
    tableHtml(cols, ranked, { empty: 'No scores yet. Open a quiz under the Quizzes tab and enter scores.' });
  return card('Leaderboard', body);
}

function openQuizModal(L, existing) {
  var qz = existing || { title: '', class_id: '', subject_id: '', date: ymd(), total_mcq: '' };
  var bodyHtml =
    formHtml([
      { name: 'title', label: 'Title' },
      { name: 'date', label: 'Date', type: 'date' },
      { name: 'total_mcq', label: 'Total MCQ', type: 'number' }
    ], qz) +
    '<div class="field"><label>Class</label>' + selectHtml('class_id', classOptions(L), qz.class_id) + '</div>' +
    '<div class="field"><label>Subject</label>' + selectHtml('subject_id', subjectOptions(L), qz.subject_id) + '</div>';

  var fields = [
    { name: 'title' }, { name: 'date' }, { name: 'total_mcq', number: true },
    { name: 'class_id' }, { name: 'subject_id' }
  ];
  modal(existing ? 'Edit quiz' : 'New quiz', bodyHtml, async function (bg) {
    var v = readForm(bg, fields);
    if (!v.title) throw new Error('Quiz title is required.');
    v.total_mcq = Math.max(0, Number(v.total_mcq) || 0);
    if (existing) await updateRow('quizzes', existing.id, v);
    else await insertRow('quizzes', v);
    quizUI.tab = 'quizzes';
  });
}

function wireQuizEvents(holder, L, quizzes, scores) {
  qa('[data-tab]', holder).forEach(function (b) {
    b.onclick = function () { quizUI.tab = b.dataset.tab; render('quiz'); };
  });

  var lbSel = q('[name="lb_quiz"]', holder);
  if (lbSel) lbSel.onchange = function () { quizUI.lbQuiz = lbSel.value; render('quiz'); };

  qa('[data-act]', holder).forEach(function (btn) {
    var act = btn.dataset.act, id = btn.dataset.id;
    var quiz = id ? quizzes.filter(function (z) { return z.id === id; })[0] : null;
    btn.onclick = function () {
      if (act === 'qadd') return openQuizModal(L, null);
      if (act === 'qedit') return openQuizModal(L, quiz);
      if (act === 'qscores') {
        quizUI.scoresFor = quizUI.scoresFor === id ? '' : id;
        return render('quiz');
      }
      if (act === 'qclose') { quizUI.scoresFor = ''; return render('quiz'); }
      if (act === 'qdel' && quiz) {
        return confirmBox('Delete quiz “' + quiz.title + '” and all its scores?', async function () {
          await deleteRow('quizzes', quiz.id);
          await deleteWhere('quiz_scores', function (r) { return r.quiz_id === quiz.id; });
          if (quizUI.scoresFor === quiz.id) quizUI.scoresFor = '';
          if (quizUI.lbQuiz === quiz.id) quizUI.lbQuiz = '';
        });
      }
      if (act === 'fs-correct' || act === 'fs-negative') {
        qa('input[data-k="correct"]', holder).forEach(function (c) {
          var stu = c.dataset.stu;
          var w = q('input[data-k="wrong"][data-stu="' + stu + '"]', holder);
          var sc = q('input[data-k="score"][data-stu="' + stu + '"]', holder);
          if (!sc) return;
          var cv = Number(c.value) || 0, wv = w ? (Number(w.value) || 0) : 0;
          var v = act === 'fs-correct' ? cv : Math.max(0, cv - 0.25 * wv);
          sc.value = Math.round(v * 100) / 100;
        });
        return;
      }
      if (act === 'qsave') {
        var sq = quizzes.filter(function (z) { return z.id === quizUI.scoresFor; })[0];
        if (!sq) return;
        btn.disabled = true; setBusy(true);
        var old = q('.errorbox', holder); if (old) old.remove();
        (async function () {
          try {
            var vals = {};
            qa('input[data-stu]', holder).forEach(function (inp) {
              var m = vals[inp.dataset.stu] || (vals[inp.dataset.stu] = {});
              m[inp.dataset.k] = inp.value.trim();
            });
            var list = [];
            Object.keys(vals).forEach(function (studentId) {
              var v = vals[studentId];
              if (v.correct === '' && v.wrong === '' && v.score === '') return;
              var correct = Math.max(0, Number(v.correct) || 0);
              var wrong = Math.max(0, Number(v.wrong) || 0);
              var score = v.score === '' ? correct : Math.max(0, Number(v.score) || 0);
              list.push({ quiz_id: sq.id, student_id: studentId, correct: correct, wrong: wrong,
                score: Math.round(score * 100) / 100 });
            });
            await deleteWhere('quiz_scores', function (r) { return r.quiz_id === sq.id; });
            await insertMany('quiz_scores', list);
            render('quiz');
          } catch (e2) {
            btn.disabled = false; setBusy(false);
            btn.insertAdjacentHTML('beforebegin',
              '<div class="errorbox">' + esc(e2 && e2.message || e2) + '</div>');
          }
        })();
      }
    };
  });
}

/* =========================================================
   SCREEN 2 — Question bank
   ========================================================= */

async function renderQuestionBank(holder) {
  var L = await lookups();
  var allQ = await allCached('questions');
  var chapters = await allCached('chapters');

  var needle = qbUI.search.toLowerCase();
  var rows = allQ.filter(function (x) {
    if (qbUI.cls && x.class_id !== qbUI.cls) return false;
    if (qbUI.sub && x.subject_id !== qbUI.sub) return false;
    if (qbUI.chap && x.chapter_id !== qbUI.chap) return false;
    if (qbUI.type && x.type !== qbUI.type) return false;
    if (needle && (String(x.body || '') + ' ' + String(x.answer || '')).toLowerCase().indexOf(needle) < 0) return false;
    return true;
  }).sort(function (a, b) { return String(b.created_at || '').localeCompare(String(a.created_at || '')); });

  var html = page('Question bank', 'Questions feed the Question paper and Quiz screens',
    '<button class="btn" data-act="qbadd">+ Add question</button>');

  var chOpts = '<label>Chapter</label>' + selectHtml('f_chap', chapterOptions(chaptersFor(chapters, qbUI.cls, qbUI.sub)), qbUI.chap);
  html += filterBar(
    '<label>Class</label>' + selectHtml('f_cls', classOptions(L), qbUI.cls) +
    '<label>Subject</label>' + selectHtml('f_sub', subjectOptions(L), qbUI.sub) +
    chOpts +
    '<label>Type</label>' + selectHtml('f_type',
      [{ value: '', label: 'All' }, { value: 'mcq', label: 'MCQ' }, { value: 'cq', label: 'CQ' }, { value: 'sq', label: 'SQ' }], qbUI.type) +
    '<label>Search</label><input name="f_search" type="text" placeholder="text or answer…" value="' + esc(qbUI.search) + '">' +
    chip(rows.length === allQ.length ? rows.length + ' questions' : rows.length + ' of ' + allQ.length + ' questions', rows.length ? 'blue' : 'gray')
  );

  var cols = [
    { label: 'Type', render: function (x) { return chip(String(x.type || 'mcq').toUpperCase(), typeTone(x.type)); } },
    { label: 'Level', render: function (x) { return x.difficulty ? chip(x.difficulty, diffTone(x.difficulty)) : '—'; } },
    { label: 'Class', render: function (x) { return esc(clsName(L.classById[x.class_id]) || '—'); } },
    { label: 'Subject', render: function (x) { return esc((L.subjectById[x.subject_id] || {}).name || '—'); } },
    { label: 'Chapter', render: function (x) {
        var ch = x.chapter_id && chapters.filter(function (c) { return c.id === x.chapter_id; })[0];
        return ch ? truncText(ch.title, 24) : '—';
      } },
    { label: 'Question', render: function (x) { return truncText(x.body, 80); } },
    { label: 'Answer', render: function (x) { return x.answer ? '<b>' + truncText(x.answer, 24) + '</b>' : '—'; } },
    { label: '', render: function (x) {
        return chipRowOf(
          '<button class="btn small ghost" data-act="qbedit" data-id="' + esc(x.id) + '">Edit</button>' +
          '<button class="btn small ghost" data-act="qbdel" data-id="' + esc(x.id) + '">Delete</button>');
      } }
  ];
  html += card('Questions', tableHtml(cols, rows, {
    empty: allQ.length ? 'No questions match these filters.' : 'No questions yet. Add one — MCQs feed quizzes, CQ/SQ feed question papers.'
  }));

  holder.innerHTML = html;
  wireQuestionBankEvents(holder, L, allQ, chapters);
}

function wireQuestionBankEvents(holder, L, allQ, chapters) {
  var fns = { f_cls: 'cls', f_sub: 'sub', f_chap: 'chap', f_type: 'type' };
  Object.keys(fns).forEach(function (name) {
    var sel = q('[name="' + name + '"]', holder);
    if (!sel) return;
    sel.onchange = function () {
      qbUI[fns[name]] = sel.value;
      if (name === 'f_cls' || name === 'f_sub') qbUI.chap = ''; // chapter list depends on them
      render('questionbank');
    };
  });
  var search = q('[name="f_search"]', holder);
  if (search) search.onchange = function () { qbUI.search = search.value; render('questionbank'); };

  qa('[data-act]', holder).forEach(function (btn) {
    var act = btn.dataset.act;
    btn.onclick = function () {
      var cur = btn.dataset.id ? allQ.filter(function (x) { return x.id === btn.dataset.id; })[0] : null;
      if (act === 'qbadd') return openQuestionModal(L, chapters, null);
      if (act === 'qbedit' && cur) return openQuestionModal(L, chapters, cur);
      if (act === 'qbdel' && cur) {
        return confirmBox('Delete this question? (“' + String(cur.body || '').slice(0, 60) + '”)', async function () {
          await deleteRow('questions', cur.id);
        });
      }
    };
  });
}

function openQuestionModal(L, chapters, existing) {
  var cur = existing || { type: 'mcq', difficulty: '', body: '', options: [], answer: '', explain: '' };
  var opts = qOptionsToList(cur.options);

  var bodyHtml =
    '<div class="field"><label>Class</label>' + selectHtml('class_id', classOptions(L), cur.class_id) + '</div>' +
    '<div class="field"><label>Subject</label>' + selectHtml('subject_id', subjectOptions(L), cur.subject_id) + '</div>' +
    '<div class="field"><label>Chapter</label>' +
      selectHtml('chapter_id', chapterOptions(chaptersFor(chapters, cur.class_id, cur.subject_id)), cur.chapter_id) + '</div>' +
    '<div class="field"><label>Type</label>' + selectHtml('type',
      [{ value: 'mcq', label: 'MCQ (multiple choice)' }, { value: 'sq', label: 'SQ (short)' }, { value: 'cq', label: 'CQ (long)' }], cur.type) + '</div>' +
    '<div class="field"><label>Difficulty</label>' + selectHtml('difficulty',
      [{ value: '', label: '—' }, 'Easy', 'Medium', 'Hard'], cur.difficulty) + '</div>' +
    '<div class="field"><label>Question body</label><textarea name="body" rows="3">' + esc(cur.body) + '</textarea></div>' +
    '<div class="field" id="qb-opts"' + (cur.type === 'mcq' ? '' : ' style="display:none"') + '><label>Options A–D (leave unused ones blank)</label>' +
      [1, 2, 3, 4].map(function (i) {
        return '<input name="opt' + i + '" placeholder="Option ' + i + '" value="' + esc(opts[i - 1] || '') + '">';
      }).join('') + '</div>' +
    '<div class="field"><label>Answer</label><input name="answer" placeholder="e.g. A, or the full answer text" value="' + esc(cur.answer) + '"></div>' +
    '<div class="field"><label>Explanation</label><textarea name="explain" rows="2">' + esc(cur.explain) + '</textarea></div>';

  var bg = modal(existing ? 'Edit question' : 'New question', bodyHtml, async function () {
    var get = function (n) { var i = q('[name="' + n + '"]', bg); return i ? i.value.trim() : ''; };
    var type = get('type');
    var text = get('body');
    if (!text) throw new Error('Question body is required.');
    var v = {
      class_id: get('class_id'), subject_id: get('subject_id'), chapter_id: get('chapter_id'),
      type: type, difficulty: get('difficulty'), body: text, answer: get('answer'), explain: get('explain'),
      options: []
    };
    if (type === 'mcq') {
      v.options = [1, 2, 3, 4].map(function (i) { return get('opt' + i); }).filter(function (s) { return s !== ''; });
      if (!v.options.length) throw new Error('MCQ needs at least one option (ideally four).');
    }
    if (existing) await updateRow('questions', existing.id, v);
    else await insertRow('questions', v);
  });

  // live behaviour inside the modal: type toggles options, class/subject refresh chapters
  var typeSel = q('[name="type"]', bg);
  var optsBox = q('#qb-opts', bg);
  typeSel.onchange = function () { optsBox.style.display = typeSel.value === 'mcq' ? '' : 'none'; };

  var clsSel = q('[name="class_id"]', bg);
  var subSel = q('[name="subject_id"]', bg);
  var refreshChapters = function () {
    var chapSel = q('[name="chapter_id"]', bg);
    if (!chapSel) return;
    chapSel.outerHTML = '<select name="chapter_id">' + chapterOptions(chaptersFor(chapters, clsSel.value, subSel.value)).map(function (o) {
      return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>';
    }).join('') + '</select>';
  };
  clsSel.onchange = refreshChapters;
  subSel.onchange = refreshChapters;
}

/* Registered screen keys: 'quiz' (Quizzes), 'questionbank' (Question bank) */
