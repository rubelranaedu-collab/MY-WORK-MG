/* Smart School — Finance module: ledger + budgets.
   Registered screens:
     screen('ledger', ...) — monthly cash book with income/expense/balance stats
     screen('budget', ...) — per-month category budgets vs actual spend + variance
   Uses only helpers from ui.js and functions from data.js. Owns tables:
     ledger   { id, date, kind('income'|'expense'), category, party, amount(number), method, note }
     budgets  { id, month('yyyy-mm'), category, planned(number) }
   Helpers used: financeTotals(month), ymd(), allCached, insertRow, updateRow, deleteRow.
*/

screen('ledger', { title: 'Ledger', render: finRenderLedger });
screen('budget', { title: 'Budgets', render: finRenderBudget });

/* ---- shared local state + tiny formatters (module-private, fin* prefixed) ---- */

var finLedgerState = null;   // { month:'yyyy-mm', kind:''|'income'|'expense' }
var finBudgetState = null;   // { month:'yyyy-mm' }

function finNowMonth() { return ymd().slice(0, 7); }

function finMoney(n) {
  n = Number(n) || 0;
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function finMonthLabel(m) {
  var p = String(m || '').split('-');
  if (p.length < 2) return m || '';
  var names = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  return (names[Number(p[1]) - 1] || p[1]) + ' ' + p[0];
}
// normalise a category for matching budget <-> ledger
function finCatKey(c) { return String(c || '').trim().toLowerCase(); }

/* Local form-body builder. ui.js formHtml() drops the field name for
   select/options fields (it renders <select name="null">), which breaks
   readForm(). This mirrors formHtml but keeps the correct name on selects
   so readForm() reads every field back. */
function finFormBody(fields, data) {
  data = data || {};
  return fields.map(function (f) {
    var v = data[f.name] !== undefined && data[f.name] !== null ? data[f.name] : (f.default !== undefined ? f.default : '');
    var inner;
    if (f.options) {
      inner = '<label>' + esc(f.label) + '</label>' + selectHtml(f.name, f.options, v);
    } else if (f.type === 'textarea') {
      inner = '<label>' + esc(f.label) + '</label><textarea name="' + esc(f.name) + '" rows="3">' + esc(v) + '</textarea>';
    } else {
      inner = '<label>' + esc(f.label) + '</label><input name="' + esc(f.name) + '" type="' + (f.type || 'text') + '" value="' + esc(v) + '"' + (f.step ? ' step="' + f.step + '"' : '') + '>';
    }
    return '<div class="field">' + inner + '</div>';
  }).join('');
}

/* ---- ledger entry modal (add + edit share one form) ---- */
var FIN_LEDGER_FIELDS = [
  { name: 'date', label: 'Date', type: 'date' },
  { name: 'kind', label: 'Kind', options: [{ value: 'income', label: 'Income' }, { value: 'expense', label: 'Expense' }] },
  { name: 'category', label: 'Category' },
  { name: 'party', label: 'Party' },
  { name: 'amount', label: 'Amount', type: 'number', number: true, step: '0.01' },
  { name: 'method', label: 'Method', options: ['Cash', 'Bank transfer', 'Cheque', 'Card', 'Mobile (bKash/Nagad)', 'Other'] },
  { name: 'note', label: 'Note' }
];

function finOpenLedgerModal(entry, defaultDate) {
  var data = entry || { date: defaultDate || ymd(), kind: 'expense', method: 'Cash' };
  modal(entry ? 'Edit entry' : 'Add entry', finFormBody(FIN_LEDGER_FIELDS, data), async function (bg) {
    var v = readForm(bg, FIN_LEDGER_FIELDS);
    if (!v.date) throw new Error('Date is required.');
    if (v.amount === null || isNaN(v.amount)) throw new Error('Amount must be a number.');
    v.amount = Number(v.amount) || 0;
    if (entry) await updateRow('ledger', entry.id, v);
    else await insertRow('ledger', v);
  }, entry ? 'Save' : 'Add');
}

/* ---- budgets modal (add + edit) ---- */
var FIN_BUDGET_FIELDS = [
  { name: 'month', label: 'Month', type: 'month' },
  { name: 'category', label: 'Category' },
  { name: 'planned', label: 'Planned amount', type: 'number', number: true, step: '0.01' }
];

function finOpenBudgetModal(entry, defaultMonth) {
  var data = entry || { month: defaultMonth || finNowMonth() };
  modal(entry ? 'Edit budget' : 'Add budget', finFormBody(FIN_BUDGET_FIELDS, data), async function (bg) {
    var v = readForm(bg, FIN_BUDGET_FIELDS);
    if (!v.month) throw new Error('Month is required.');
    if (!String(v.category || '').trim()) throw new Error('Category is required.');
    if (v.planned === null || isNaN(v.planned)) throw new Error('Planned must be a number.');
    v.planned = Number(v.planned) || 0;
    if (entry) await updateRow('budgets', entry.id, v);
    else await insertRow('budgets', v);
  }, entry ? 'Save' : 'Add');
}

/* ============================ LEDGER ============================ */

async function finRenderLedger(holder, params) {
  if (!finLedgerState) {
    finLedgerState = {
      month: (params && params.month) || finNowMonth(),
      kind: (params && params.kind) || ''
    };
  }
  var st = finLedgerState;
  // allow a fresh navigation to override the stored month
  if (params && params.month && params.month !== st.month) st.month = params.month;
  var month = st.month;

  var totals = await financeTotals(month);
  var all = await allCached('ledger');
  var rows = all.filter(function (l) { return String(l.date || '').slice(0, 7) === month; });
  if (st.kind) rows = rows.filter(function (l) { return l.kind === st.kind; });
  rows.sort(function (a, b) {
    return String(b.date || '').localeCompare(String(a.date || '')) || String(b.id || '').localeCompare(String(a.id || ''));
  });
  var byId = {};
  all.forEach(function (l) { byId[l.id] = l; });

  var actions = '<button class="btn ghost" data-fin-add>+ Add entry</button>';
  var html = page('Ledger', finMonthLabel(month) + ' · ' + totals.count + (totals.count === 1 ? ' entry' : ' entries') + ' this month', actions);

  html += filterBar(
    '<label style="align-self:center">Month</label>' +
    '<input type="month" name="fin-ledger-month" value="' + esc(month) + '">' +
    '<label style="align-self:center">Kind</label>' +
    selectHtml('fin-ledger-kind', [
      { value: '', label: 'All kinds' },
      { value: 'income', label: 'Income' },
      { value: 'expense', label: 'Expense' }
    ], st.kind)
  );

  var balTone = totals.balance >= 0 ? 'green' : 'red';
  html += '<div class="stats">' +
    statTile(finMoney(totals.income), 'Income', 'green') +
    statTile(finMoney(totals.expense), 'Expense', 'red') +
    statTile(finMoney(totals.balance), 'Balance', balTone) +
    '</div>';

  var cols = [
    { label: 'Date', key: 'date' },
    { label: 'Category', render: function (r) { return esc(r.category || '—'); } },
    { label: 'Party', render: function (r) { return esc(r.party || '—'); } },
    { label: 'Kind', render: function (r) { return chip(r.kind === 'income' ? 'Income' : 'Expense', r.kind === 'income' ? 'green' : 'red'); } },
    { label: 'Amount', align: 'right', render: function (r) { return esc(finMoney(r.amount)); } },
    { label: 'Method', render: function (r) { return esc(r.method || '—'); } },
    { label: 'Note', render: function (r) { return esc(r.note || '—'); } },
    {
      label: 'Actions', render: function (r) {
        return '<span class="chip-row">' +
          '<button class="btn small ghost" data-fin-edit="' + esc(r.id) + '">Edit</button>' +
          '<button class="btn small danger" data-fin-del="' + esc(r.id) + '">Delete</button>' +
          '</span>';
      }
    }
  ];

  html += card('Entries', tableHtml(cols, rows, {
    empty: 'No ' + (st.kind ? st.kind : 'ledger') + ' entries for ' + finMonthLabel(month) + '. Use “+ Add entry” to record one.'
  }));

  holder.innerHTML = html;

  /* ---- wiring (direct binding on fresh nodes; re-render replaces holder) ---- */
  var monthInput = q('[name="fin-ledger-month"]', holder);
  if (monthInput) monthInput.onchange = function () {
    st.month = this.value || finNowMonth();
    render('ledger');
  };
  var kindSel = q('[name="fin-ledger-kind"]', holder);
  if (kindSel) kindSel.onchange = function () { st.kind = this.value; render('ledger'); };

  var addBtn = q('[data-fin-add]', holder);
  if (addBtn) addBtn.onclick = function () { finOpenLedgerModal(null, (st.month ? st.month + '-' + String(new Date().getDate()).padStart(2, '0') : ymd())); };

  qa('[data-fin-edit]', holder).forEach(function (b) {
    b.onclick = function () { finOpenLedgerModal(byId[b.dataset.finEdit]); };
  });
  qa('[data-fin-del]', holder).forEach(function (b) {
    b.onclick = function () {
      var row = byId[b.dataset.finDel];
      if (!row) return;
      confirmBox('Delete ' + (row.kind || 'entry') + ' of ' + finMoney(row.amount) + ' on ' + (row.date || '') + '?', async function () {
        await deleteRow('ledger', row.id);
      });
    };
  });
}

/* ============================ BUDGETS ============================ */

async function finRenderBudget(holder, params) {
  if (!finBudgetState) finBudgetState = { month: (params && params.month) || finNowMonth() };
  var st = finBudgetState;
  if (params && params.month && params.month !== st.month) st.month = params.month;
  var month = st.month;

  var budgets = (await allCached('budgets'))
    .filter(function (b) { return String(b.month || '') === month; })
    .sort(function (a, b) { return String(a.category || '').localeCompare(String(b.category || '')); });

  // actual expense per category for this month, taken from the ledger
  var exp = (await allCached('ledger'))
    .filter(function (l) { return String(l.date || '').slice(0, 7) === month && l.kind === 'expense'; });
  var actualByCat = {};
  exp.forEach(function (l) {
    var k = finCatKey(l.category);
    actualByCat[k] = (actualByCat[k] || 0) + (Number(l.amount) || 0);
  });

  var totalPlanned = 0, totalActual = 0;
  budgets.forEach(function (b) {
    b.__actual = actualByCat[finCatKey(b.category)] || 0;
    totalPlanned += Number(b.planned) || 0;
    totalActual += b.__actual;
  });
  var remaining = totalPlanned - totalActual;

  var actions = '<button class="btn ghost" data-fin-badd>+ Add budget</button>';
  var html = page('Budgets', finMonthLabel(month) + ' · ' + budgets.length + (budgets.length === 1 ? ' budget' : ' budgets'), actions);

  html += filterBar(
    '<label style="align-self:center">Month</label>' +
    '<input type="month" name="fin-budget-month" value="' + esc(month) + '">'
  );

  var remTone = remaining >= 0 ? 'green' : 'red';
  html += '<div class="stats">' +
    statTile(finMoney(totalPlanned), 'Total planned', 'blue') +
    statTile(finMoney(totalActual), 'Total actual', 'amber') +
    statTile(finMoney(remaining), 'Remaining', remTone) +
    '</div>';

  if (!budgets.length) {
    html += card('Budgets', emptyState('No budgets set for ' + finMonthLabel(month) + '. Use “+ Add budget” to plan a category’s spend.'));
  } else {
    var cols = [
      { label: 'Category', render: function (r) { return esc(r.category || '—'); } },
      { label: 'Planned', align: 'right', render: function (r) { return esc(finMoney(r.planned)); } },
      { label: 'Actual spend', align: 'right', render: function (r) { return esc(finMoney(r.__actual)); } },
      {
        label: 'Variance', align: 'right', render: function (r) {
          var v = (Number(r.planned) || 0) - (r.__actual || 0);
          if (v >= 0) return chip('+' + finMoney(v) + ' under', 'green');
          return chip('-' + finMoney(Math.abs(v)) + ' over', 'red');
        }
      },
      {
        label: 'Used', render: function (r) {
          var planned = Number(r.planned) || 0;
          var pct = planned > 0 ? (r.__actual / planned) * 100 : (r.__actual > 0 ? 100 : 0);
          return progressBar(pct);
        }
      },
      {
        label: 'Actions', render: function (r) {
          return '<span class="chip-row">' +
            '<button class="btn small ghost" data-fin-bedit="' + esc(r.id) + '">Edit</button>' +
            '<button class="btn small danger" data-fin-bdel="' + esc(r.id) + '">Delete</button>' +
            '</span>';
        }
      }
    ];
    html += card('Category budgets', tableHtml(cols, budgets, {
      empty: 'No budgets for ' + finMonthLabel(month) + '.'
    }));
  }

  holder.innerHTML = html;

  /* ---- wiring ---- */
  var monthInput = q('[name="fin-budget-month"]', holder);
  if (monthInput) monthInput.onchange = function () {
    st.month = this.value || finNowMonth();
    render('budget');
  };

  var bById = {};
  budgets.forEach(function (b) { bById[b.id] = b; });

  var badd = q('[data-fin-badd]', holder);
  if (badd) badd.onclick = function () { finOpenBudgetModal(null, st.month); };

  qa('[data-fin-bedit]', holder).forEach(function (b) {
    b.onclick = function () { finOpenBudgetModal(bById[b.dataset.finBedit]); };
  });
  qa('[data-fin-bdel]', holder).forEach(function (b) {
    b.onclick = function () {
      var row = bById[b.dataset.finBdel];
      if (!row) return;
      confirmBox('Delete the “' + (row.category || '') + '” budget for ' + finMonthLabel(row.month) + '?', async function () {
        await deleteRow('budgets', row.id);
      });
    };
  });
}

/* Registered screen keys in this file:
   - 'ledger'  (title 'Ledger')
   - 'budget'  (title 'Budgets')
*/
