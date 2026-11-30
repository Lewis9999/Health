/* 資料分析：盤點目前收集與衍生的資料、檢查資料品質，並整理可再提供的分析。
   筆數、期間與品質數字即時計算；「性質」「誰看得到」「用途」「缺口」與分析建議是人工整理的文字，
   改資料結構、權限或功能時要一併修改。三頁都只有數量與資料結構，不顯示個案內容或生理數值。 */
'use strict';

const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
const dateSpan = times => {
  const t = times.filter(Boolean).map(x => x.slice(0, 10)).sort();
  return t.length ? (t[0] === t.at(-1) ? t[0] : `${t[0]}～${t.at(-1)}`) : '—';
};
/** 有權限的頁面才給連結，沒有權限只顯示名稱。 */
const pageLink = p => canOpen(p) ? `<a href="#/${p}">${ROUTES[p].title}</a>` : `<span class="text-muted">${ROUTES[p].title}</span>`;
const SENS = { health: '健康資料', infer: '可推知健康', person: '個人資料', ops: '營運', audit: '稽核' };
const sensTag = k => `<span class="sens sens-${k}">${SENS[k]}</span>`;
/** 圖表的表格版本，預設收合；列印時展開。 */
const tableView = html => `<details class="table-view mt-2"><summary>表格檢視</summary>${html}</details>`;
const okRecords = () => DB.records.filter(r => r.ok);
const PROGRAMS = { worksite: '職場／工地', rehab: '高齡復健', daycare: '長照據點', office: '辦公室' };
/** 參考配對最多的一組「指標×版本×裝置」有幾組。 */
function maxPairs() {
  const n = {};
  DB.references.forEach(p => { const r = DB.records.find(x => x.id === p.record); if (r) { const k = [p.metric, r.algo, r.device].join('|'); n[k] = (n[k] || 0) + 1; } });
  return Math.max(0, ...Object.values(n));
}

/* ---------- 資料盤點 ---------- */
const DATASETS = [
  // 收集：使用者或現場輸入
  { group: '收集', name: '受測者基本資料', from: '建檔、同意管理', n: () => DB.subjects.length, span: () => '—', sens: 'person', who: '依各角色的可視範圍；主管、商品、法遵、系統管理者看不到個人', used: ['consent', 'group'],
    gap: () => '年齡存成固定數字，不會隨時間增加，年齡層門檻與群體分組會逐漸失準，建議改存出生年月。沒有班別欄位，規格 6.8 的班別比較做不到。' },
  { group: '收集', name: '量測同意', from: '同意管理', n: () => DB.consents.length, span: () => dateSpan(DB.consents.map(c => c.time)), sens: 'person', who: '本人、操作員（本場域）、健康管理員', used: ['consent', 'measure'],
    gap: () => `同意研究用途的有 ${DB.consents.filter(c => c.research && !c.revoked).length} 人，欄位已有，還沒有功能使用（FR-75 未做）。沒有「受邀但未同意」的紀錄，算不出同意率。` },
  { group: '收集', name: '量測紀錄（原始數值）', from: '健康量測、機台模式', n: () => okRecords().length, span: () => dateSpan(okRecords().map(r => r.time)), sens: 'health', who: '本人、照護者（指派個案）、職安（所屬單位）、健康管理員', used: ['history', 'list', 'group', 'dashboard', 'alerts'],
    gap: () => `品質只有一個總分，沒有記不合格的原因（光線、晃動）。沒有運動強度與當下狀態（咖啡因、服藥）。快速模式占 ${pct(okRecords().filter(r => r.mode === '快速').length, okRecords().length)}。` },
  { group: '收集', name: '失敗的量測', from: '健康量測（服務中斷）', n: () => DB.records.filter(r => !r.ok).length, span: () => dateSpan(DB.records.filter(r => !r.ok).map(r => r.time)), sens: 'audit', who: '健康管理員、系統管理者', used: ['audit'],
    gap: () => '只記時間、對象、情境與錯誤，沒有記裝置與場域，算不出各裝置的失敗率。' },
  { group: '收集', name: '錄影前引導未合格', from: '健康量測', n: () => '未記錄', span: () => '—', sens: 'ops', who: '—', used: ['measure'],
    gap: () => '引導未合格時按鈕直接停用，沒有留下紀錄，看不出哪個場域常因光線或距離無法量測。' },
  { group: '收集', name: '參考儀器配對', from: '參考儀器配對', n: () => DB.references.length, span: () => dateSpan(DB.references.map(p => DB.records.find(r => r.id === p.record)?.time)), sens: 'health', who: '健康管理員', used: ['reference', 'history'],
    gap: () => `任一組「指標×版本×裝置」最多 ${maxPairs()} 組，誤差判斷需要 ${DB.settings.errorMinPairs} 組。配對沒有記受測者的年齡層與膚色分組（廠商資料 V2 的要求）。` },
  { group: '收集', name: '生活紀錄', from: '生活紀錄', n: () => DB.lifelogs.length, span: () => dateSpan(DB.lifelogs.map(l => l.date)), sens: 'health', who: '僅本人', used: ['lifelog', 'history'],
    gap: () => `${new Set(DB.lifelogs.map(l => l.subject)).size} 人填寫過。運動、用藥、不適是自由文字，難以統計。` },
  { group: '收集', name: '目前不適狀態', from: '生活紀錄', n: () => `${DB.subjects.filter(s => s.symptoms).length} 人開啟`, span: () => '—', sens: 'health', who: '本人；推薦與關懷名單會用到', used: ['recommend', 'daycare'],
    gap: () => '只有目前狀態，沒有開始與結束時間，事後無法知道推薦停了多久。' },
  { group: '收集', name: '環境讀數（WBGT）', from: '職場／工地', n: () => DB.wbgt.length, span: () => dateSpan(DB.wbgt.map(w => w.time)), sens: 'ops', who: '職安、健康管理員', used: ['worksite'],
    gap: () => '只有手動輸入，沒有和量測時間對齊，還算不出高溫日與指標的關聯（規格 6.8）。' },
  { group: '收集', name: '個人化推薦同意與關注主題', from: '推薦頁', n: () => Object.keys(DB.recConsent).length, span: () => dateSpan(Object.values(DB.recConsent).map(c => c.time)), sens: 'infer', who: '本人', used: ['recommend', 'sales'],
    gap: () => '關注主題（例如血壓）本身就透露健康上的關注。' },
  { group: '收集', name: '禁忌問卷', from: '推薦頁', n: () => Object.keys(DB.screening).length, span: () => dateSpan(Object.values(DB.screening).map(q => q.date)), sens: 'health', who: '本人；推薦的安全檢查會用到', used: ['recommend'],
    gap: () => '只保存最新一份，舊答案會被覆蓋，事後查不到當時是依哪份問卷推薦。' },
  { group: '收集', name: '諮詢提問與追問', from: '推薦頁、社區藥局', n: () => DB.consults.length, span: () => dateSpan(DB.consults.map(c => c.time)), sens: 'health', who: '本人、資格有效的營養師／藥師', used: ['consult', 'pharmacy'],
    gap: () => '自由文字。回覆時間只在對話紀錄裡，沒有獨立欄位，回覆時效要另外解析。' },
  { group: '收集', name: '不良反應與客訴', from: '不良反應頁', n: () => DB.adverse.length, span: () => dateSpan(DB.adverse.map(a => a.time)), sens: 'infer', who: '回報人；商品、營養師／藥師、法遵', used: ['adverse', 'sales'],
    gap: () => '沒有批號、嚴重程度與症狀分類，無法依批號找出集中發生的問題。' },
  { group: '收集', name: '訂單與付款通知', from: '自建購物、金流', n: () => DB.orders.length + DB.payEvents.length, span: () => dateSpan([...DB.orders, ...DB.payEvents].map(o => o.time)), sens: 'person', who: '買方本人；商品人員（看不到生理數值）', used: ['orders', 'sales'],
    gap: () => '外部電商的瀏覽與回購資料拿不到，銷售分析標示為缺漏。' },
  { group: '收集', name: '知識助理提問', from: '作業助理、衛教問答', n: () => DB.aiLog.length, span: () => dateSpan(DB.aiLog.map(l => l.time)), sens: 'infer', who: '可開啟知識文件頁的人（畫面上會遮蔽姓名等個資）', used: ['assistant', 'kb'],
    gap: () => '提問原文完整保存，只在顯示時遮蔽；遮蔽規則只涵蓋示範姓名與固定格式。回饋只有「有幫助／回報錯誤」。' },
  { group: '收集', name: '家屬授權與家屬通知', from: '長照據點', n: () => Object.keys(DB.family).length + DB.familyMsgs.length, span: () => dateSpan(DB.familyMsgs.map(m => m.time)), sens: 'person', who: '據點照護者、健康管理員', used: ['daycare'],
    gap: () => '通知只含報到次數，不含數值（符合設計）。授權沒有記錄書面依據的日期與版本。' },

  // 衍生：系統計算產生
  { group: '衍生', name: '逐項判定與門檻版本', from: '量測時依當時門檻計算', n: () => okRecords().reduce((s, r) => s + Object.values(r.values || {}).filter(v => ['正常', '注意', '警示'].includes(v.judge)).length, 0) + ' 項', span: () => dateSpan(okRecords().map(r => r.time)), sens: 'health', who: '同量測紀錄', used: ['list', 'history', 'alerts', 'recommend', 'daycare'],
    gap: () => '保存了當時使用的門檻版本，改門檻不會改寫歷史判定，可以追溯。' },
  { group: '衍生', name: '警示事件與處置歷程', from: '超過警示門檻且品質合格', n: () => DB.alerts.length, span: () => dateSpan(DB.alerts.map(a => a.time)), sens: 'health', who: '照護者、職安、健康管理員', used: ['alerts', 'flows'],
    gap: () => '結案時間與處理方式只寫在歷程文字裡，沒有獨立欄位；要算處理時效、逾時率、「判定為量測干擾」的比例，都得先解析文字。' },
  { group: '衍生', name: '站內通知與電子郵件', from: '警示、同步失敗', n: () => DB.notifications.length + DB.mails.length, span: () => dateSpan([...DB.notifications, ...DB.mails].map(n => n.time)), sens: 'audit', who: '收件人；郵件紀錄為健康管理員', used: ['alerts'],
    gap: () => '內容不含數值（符合 FR-42）。沒有已讀時間，不知道通知多久後才被看到。' },
  { group: '衍生', name: '基準線、期間彙總與群體分布', from: '開啟頁面時即時計算', n: () => '不保存', span: () => '—', sens: 'health', who: '依各頁權限；群體只有彙總', used: ['history', 'group', 'dashboard'],
    gap: () => '沒有保存，無法重現某一天畫面上顯示的數字。規格第 7 節的每日彙總表（HealthStatDaily）還沒做。' },
  { group: '衍生', name: '關懷名單', from: '開啟長照據點頁時計算', n: () => '不保存', span: () => '—', sens: 'infer', who: '據點照護者', used: ['daycare'],
    gap: () => '沒有記錄「被列入、是否關心、結果」，無法檢討規則有沒有用。' },
  { group: '衍生', name: '推薦評估紀錄', from: '開啟推薦頁時的安全檢查結果', n: () => DB.recLog.length, span: () => dateSpan(DB.recLog.map(l => l.time)), sens: 'infer', who: '系統保存；商品人員只看抑制比例', used: ['recommend', 'sales'],
    gap: () => '未推薦的原因以文字串接保存，內容等同健康狀況（禁忌、症狀、未結案警示）。撤回推薦同意時會刪除（符合 FR-82），其餘保存期限未定（NFR-07）。' },
  { group: '衍生', name: '紅旗提示紀錄', from: '諮詢含緊急關鍵字', n: () => DB.redFlagLog.length, span: () => dateSpan(DB.redFlagLog.map(l => l.time)), sens: 'infer', who: '健康管理員、系統管理者', used: ['audit'],
    gap: () => '不記內容與命中的詞，但「誰在何時看到緊急提示」本身就能推知狀況。' },
  { group: '衍生', name: '查不到答案的提問', from: '知識助理查無結果', n: () => DB.unanswered.length, span: () => dateSpan(DB.unanswered.map(u => u.time)), sens: 'ops', who: '可開啟知識文件頁的人', used: ['kb'],
    gap: () => '已去識別再保存（FR-117），但規則只涵蓋示範姓名與固定格式。沒有分類，不知道缺哪一類文件。' },

  // 稽核與營運
  { group: '稽核與營運', name: '查閱他人健康資料紀錄', from: '開啟他人資料時自動記錄', n: () => DB.accessLog.length, span: () => dateSpan(DB.accessLog.map(a => a.time)), sens: 'audit', who: '健康管理員、系統管理者', used: ['audit'],
    gap: () => '只有清單，沒有異常查閱提醒（例如短時間查很多人）。紀錄內容如「警示 A…」也能推知健康狀況。' },
  { group: '稽核與營運', name: '匯出紀錄', from: '每次匯出 CSV', n: () => DB.exportLog.length, span: () => dateSpan(DB.exportLog.map(a => a.time)), sens: 'audit', who: '健康管理員、系統管理者', used: ['audit'],
    gap: () => '有筆數與名稱，沒有記匯出的篩選條件。' },
  { group: '稽核與營運', name: '被拒絕的量測請求', from: '伺服器端檢查（模擬）', n: () => DB.blocked.length, span: () => dateSpan(DB.blocked.map(a => a.time)), sens: 'audit', who: '健康管理員、系統管理者', used: ['audit'],
    gap: () => '只記操作人與原因，沒有受測者與裝置，看不出哪個場域常在未同意時嘗試量測。' },
  { group: '稽核與營運', name: '商品審核歷程', from: '商品與規則審核', n: () => DB.products.reduce((s, p) => s + p.reviews.length, 0) + DB.rules.reduce((s, r) => s + r.reviews.length, 0), span: () => dateSpan(DB.products.flatMap(p => p.reviews.map(r => r.time))), sens: 'ops', who: '商品、營養師／藥師、法遵', used: ['products', 'rules', 'sales'],
    gap: () => '退回原因是文字，可以算退審率，但分不出常見的退回類型。' },
  { group: '稽核與營運', name: '外部電商同步紀錄', from: '上架、下架同步', n: () => DB.syncLog.length, span: () => dateSpan(DB.syncLog.map(l => l.time)), sens: 'ops', who: '商品人員', used: ['channels'],
    gap: () => '有成功或失敗，沒有記從下架到平台實際下架的時間。' }
];

function dataFindings() {
  const recs = okRecords(), old = recs.filter(r => r.algo === 'sim-1.0');
  const firstNew = recs.filter(r => r.algo !== 'sim-1.0').map(r => r.time).sort()[0];
  const ctx = Object.entries(PROGRAMS).map(([k, label]) => {
    const list = [...new Set(recs.filter(r => subjectById(r.subject)?.program === k).map(r => r.context))];
    return list.length ? `${label}：${list.join('、')}` : '';
  }).filter(Boolean).join('；');
  const people = new Set(DB.lifelogs.map(l => l.subject)).size;
  return [
    ['長期趨勢在演算法改版處斷開', `${pct(old.length, recs.length)} 的量測是舊版 sim-1.0，${firstNew ? firstNew.slice(0, 10) + ' 起' : '之後'}改為 sim-1.1。跨版本不能接成同一條趨勢。影片在量測後就刪除，無法用新版重算，只能請廠商提供兩版的對照驗證。`],
    ['誤差判斷還不能用', `參考配對共 ${DB.references.length} 組，任一組「指標×版本×裝置」最多 ${maxPairs()} 組，需要 ${DB.settings.errorMinPairs} 組。趨勢頁的差異目前只能標「尚無法判斷」。場域驗證是其他分析的前提。`],
    ['情境和場景綁在一起', `${ctx}。不同場景的人量測情境不同，場景間的差異和情境的差異分不開，群體比較只能在同一場景、同一情境內做。`],
    ['只有快速模式', `${pct(recs.filter(r => r.mode === '快速').length, recs.length)} 的量測是快速模式（約 10 秒）。HRV 等需要較長秒數的指標沒有資料（規格 3.1），要分析這類指標得先安排完整模式量測。`],
    ['自填資料很少', `生活紀錄 ${people} 人、${DB.lifelogs.length} 筆，欄位多是自由文字；不適狀態沒有起訖時間。只適合本人對照，不能做群體分析或找關聯。`],
    ['衍生資料比看起來敏感', `推薦評估紀錄（${DB.recLog.length} 筆）的未推薦原因、紅旗提示紀錄、查閱紀錄都能推知健康狀況，但被當成系統紀錄，保存期限也還沒訂（NFR-07）。`],
    ['有幾項會影響分析的資料沒有記', '失敗量測的裝置、品質不合格的原因、錄影前引導未合格的次數、運動強度、警示結案時間、禁忌問卷的舊版本、不適狀態的起訖。年齡存成固定數字，會過期。「分析規劃」頁多數「先補資料」的項目要先補這些。']
  ];
}

route('datamap', {
  title: '資料盤點', icon: 'database', roles: ['hadmin', 'sysadmin', 'legal'], stage: '1～4', fr: '規格 6.8、7、NFR-05、07',
  render(el) {
    const groups = ['收集', '衍生', '稽核與營運'];
    const groupNote = { 收集: '使用者或現場輸入', 衍生: '系統計算產生', 稽核與營運: '操作與流程留下的紀錄' };
    const recs = okRecords();
    const body = groups.map(g => `<tr class="data-group"><th colspan="5" scope="colgroup">${g}資料<small>${groupNote[g]}</small></th></tr>` +
      DATASETS.filter(d => d.group === g).map(d => `<tr><th scope="row">${d.name}<small>${d.from}</small></th>
        <td class="text-nowrap">${esc(d.n())}<small class="d-block text-muted">${d.span()}</small></td>
        <td>${sensTag(d.sens)}<small class="d-block text-muted mt-1">${d.who}</small></td>
        <td>${d.used.map(pageLink).join('、')}</td><td class="small">${d.gap()}</td></tr>`).join('')).join('');
    el.innerHTML = `${pageNote('只列筆數與資料結構，<strong>不含個案內容</strong>。', '筆數與期間依目前雛型資料即時計算；「性質」「誰看得到」「缺口與觀察」是依程式整理的文字，資料結構或權限改了要一併修改。保存期限（NFR-07）尚未訂定，所以沒有列。')}
      <div class="row">${[['收集資料', DATASETS.filter(d => d.group === '收集').length + ' 項'], ['衍生資料', DATASETS.filter(d => d.group === '衍生').length + ' 項'], ['量測紀錄', `${recs.length} 筆`], ['有量測的受測者', `${new Set(recs.map(r => r.subject)).size} 人`]]
        .map(([t, v]) => `<div class="col-6 col-md-3">${card('', `<div class="small text-muted">${t}</div><div class="stat">${v}</div>`)}</div>`).join('')}</div>
      ${card('盤點重點', `<ol class="finding-list mb-0">${dataFindings().map(([t, x]) => `<li><strong>${t}</strong><p>${x}</p></li>`).join('')}</ol>`)}
      ${card('資料清單', `<div class="table-responsive"><table class="table align-middle mb-0 data-map"><thead><tr><th scope="col">資料</th><th scope="col">筆數／期間</th><th scope="col">性質與誰看得到</th><th scope="col">目前用在</th><th scope="col">缺口與觀察</th></tr></thead><tbody>${body}</tbody></table></div>
        <p class="small text-muted mt-2 mb-0">性質：「健康資料」是生理數值或健康狀況本身；「可推知健康」是本身不是健康資料，但能推出健康狀況。</p>`,
        '<button class="btn btn-sm btn-outline-secondary no-print" data-act="printPage">列印／PDF</button>')}`;
  }
});

/* ---------- 資料品質 ---------- */
/** 單一情境、版本、裝置下，近 30 天心率是否達趨勢最低資料量（FR-71）。 */
function trendReady(sid) {
  const groups = {};
  recordsOf(sid).filter(r => dayDiff(DB.today, r.time) < 30 && countable(r, 'HR')).forEach(r => (groups[compareKey(r)] ??= []).push(r));
  return Object.values(groups).some(enoughForTrend);
}

route('dataquality', {
  title: '資料品質', icon: 'clipboard-check', roles: ['hadmin', 'sysadmin'], stage: '0～2', fr: '規格 6.8 資料可用的前提、FR-12～14、71',
  render(el) {
    const min = DB.settings.minQuality, recs = okRecords(), failed = DB.records.filter(r => !r.ok);
    const poor = rs => rs.filter(r => r.quality < min).length;
    const poorCell = rs => rs.length ? `${poor(rs)}（${pct(poor(rs), rs.length)}）` : '—';

    const byDevice = DB.devices.map(d => {
      const rs = recs.filter(r => r.device === d.id);
      return [d.id, esc(d.site), d.active ? '啟用' : '停用', rs.length, poorCell(rs), rs.length ? stats(rs.map(r => r.quality)).median : '—', d.lastUsed || rs.map(r => r.time).sort().at(-1) || '—'];
    });

    const hours = {};
    recs.forEach(r => (hours[r.time.slice(11, 13)] ??= []).push(r));
    const byHour = Object.keys(hours).sort().map(h => [`${h} 時`, hours[h].length, poorCell(hours[h])]);

    const kind = reason => reason.startsWith('量測長度不足') ? 'short' : reason === '訊號品質不足' ? 'poor' : 'none';
    const byMetric = DB.metrics.filter(m => m.enabled).map(m => {
      const vs = recs.map(r => r.values?.[m.code]).filter(Boolean);
      const missing = vs.filter(v => v.value == null), count = k => missing.filter(v => kind(v.reason || '') === k).length;
      return vs.length ? [esc(m.name), vs.length, `${vs.length - missing.length}（${pct(vs.length - missing.length, vs.length)}）`, count('poor'), count('short'), count('none')] : null;
    }).filter(Boolean);

    const contexts = [...new Set(recs.map(r => r.context))], sites = [...new Set(recs.map(r => r.site))];
    const coverage = sites.map(s => [esc(s), ...contexts.map(c => recs.filter(r => r.site === s && r.context === c).length || '—')]);

    // 逐週的演算法版本：看得出改版的時間點
    const weekOf = t => { const d = new Date(t.slice(0, 10) + 'T00:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const weeks = [...new Set(recs.map(r => weekOf(r.time)))].sort(), algos = [...new Set(recs.map(r => r.algo))].sort();
    const weekCount = (w, a) => recs.filter(r => weekOf(r.time) === w && r.algo === a).length;
    const byAlgo = weeks.map(w => [`${w.slice(5).replace('-', '/')} 當週`, ...algos.map(a => weekCount(w, a) || '—')]);

    const used = [...new Set(recs.filter(r => r.algo === 'sim-1.1').map(r => r.device))].sort();
    const pairs = DB.metrics.filter(m => m.vendorNow === '有').map(m => [esc(m.name), ...used.map(dev => `${errorBand(m.code, 'sim-1.1', dev).n}／${DB.settings.errorMinPairs}`)]);

    const ready = Object.entries(PROGRAMS).map(([k, label]) => {
      const people = DB.subjects.filter(s => s.program === k && activeConsent(s.id));
      const active = people.filter(s => recordsOf(s.id).some(r => dayDiff(DB.today, r.time) < 30));
      const ok = people.filter(s => trendReady(s.id));
      return people.length ? [label, people.length, active.length, `${ok.length}（${pct(ok.length, people.length)}）`] : null;
    }).filter(Boolean);
    const consented = DB.subjects.filter(s => activeConsent(s.id)), readyAll = consented.filter(s => trendReady(s.id)).length;

    el.innerHTML = `${pageNote('只看數量與品質，<strong>不含生理數值</strong>。', `品質不合格指整體品質低於 ${min} 分（系統設定）。這頁回答「資料夠不夠、可不可信」，不回答健康狀況。失敗的量測沒有記裝置，所以不在裝置表中。`)}
      <div class="row">${[['量測次數（含失敗）', recs.length + failed.length], ['品質不合格', pct(poor(recs), recs.length)], ['失敗次數', failed.length], ['可做個人趨勢', `${pct(readyAll, consented.length)}`]]
        .map(([t, v]) => `<div class="col-6 col-md-3">${card('', `<div class="small text-muted">${t}</div><div class="stat">${v}</div>`)}</div>`).join('')}</div>
      <div class="row"><div class="col-xl-6">${card('依場景：可做個人趨勢的人數比例', `<div class="chart-box chart-sm"><canvas id="qReady"></canvas></div>
          ${tableView(table(['場景', '有效同意', '近 30 天有量測', '達最低資料量'], ready))}<p class="small text-muted mt-2 mb-0">以心率、近 30 天、同一情境／版本／裝置計算，最低資料量為 ${DB.settings.trendMinDays} 天 ${DB.settings.trendMinCount} 次有效量測（FR-71，暫定）。高齡復健的量測分散在 4 種情境與 2 個版本，單一組別不容易湊滿。</p>`)}</div>
        <div class="col-xl-6">${card('依時段：品質不合格比例', `<div class="chart-box chart-sm"><canvas id="qHour"></canvas></div>
          ${tableView(table(['時段', '量測次數', '品質不合格'], byHour))}<p class="small text-muted mt-2 mb-0">量測集中在白天上班時段，日內變化與早晚差異（規格 6.8）目前看不出來。</p>`)}</div></div>
      ${card('演算法版本：每週量測次數', `<div class="chart-box chart-sm"><canvas id="qAlgo"></canvas></div>
        ${tableView(table(['週', ...algos], byAlgo))}<p class="small text-muted mt-2 mb-0">改版前後的數值不接成同一條趨勢；改版那一週以前的資料，個人趨勢預設不會出現。</p>`)}
      ${card('依裝置', table(['裝置', '場域', '狀態', '量測次數', '品質不合格', '品質中位數', '最後使用'], byDevice) + (failed.length ? `<p class="small text-muted mt-2 mb-0">另有 ${failed.length} 次失敗的量測沒有記裝置，無法歸屬。</p>` : ''))}
      ${card('依指標：有數值與無法估測的原因', table(['指標', '應有結果', '有數值', '品質不足', '秒數不足', '服務未回傳'], byMetric) + '<p class="small text-muted mt-2 mb-0">「實驗中」指標啟用後也會列在這裡。</p>')}
      ${card('情境 × 場域（量測次數）', table(['場域', ...contexts.map(esc)], coverage) + '<p class="small text-muted mt-2 mb-0">每個場域只出現少數情境，跨場域比較時情境無法拉齊。</p>')}
      ${card('場域驗證進度：參考配對數（sim-1.1）', table(['指標', ...used], pairs) + `<p class="small text-muted mt-2 mb-0">每組達 ${DB.settings.errorMinPairs} 組（示範值）才做誤差判斷，見「參考儀器配對」。</p>`)}`;

    const readyPct = ready.map(r => +r[3].match(/（(\d+)%）/)[1]);
    chart('qReady', { type: 'bar', data: { labels: ready.map(r => r[0]), datasets: [{ label: '達最低資料量', data: readyPct, backgroundColor: SERIES[0] }] },
      options: { indexAxis: 'y', layout: { padding: { right: 40 } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `達最低資料量 ${c.raw}%（${ready[c.dataIndex][3].split('（')[0]}／${ready[c.dataIndex][1]} 人）` } } },
        scales: { x: { min: 0, max: 100, ticks: { callback: v => v + '%' } }, y: { grid: { display: false } } } }, plugins: [tipLabels(v => v + '%')] });
    const hourKeys = Object.keys(hours).sort(), hourPct = hourKeys.map(h => Math.round(poor(hours[h]) / hours[h].length * 100)), top = Math.max(...hourPct);
    chart('qHour', { type: 'bar', data: { labels: hourKeys.map(h => h + ' 時'), datasets: [{ label: '品質不合格比例', data: hourPct, backgroundColor: SERIES[0] }] },
      options: { layout: { padding: { top: 18 } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `品質不合格 ${c.raw}%（${poor(hours[hourKeys[c.dataIndex]])}／${hours[hourKeys[c.dataIndex]].length} 次）` } } },
        scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } }, x: { grid: { display: false } } } }, plugins: [tipLabels(v => v === top ? `最高 ${v}%` : '')] });
    chart('qAlgo', { type: 'bar', data: { labels: weeks.map(w => w.slice(5).replace('-', '/')), datasets: algos.map((a, i) => ({ label: a, data: weeks.map(w => weekCount(w, a)), backgroundColor: seriesColor(i), borderColor: CHART_SURFACE, borderWidth: 2 })) },
      options: { plugins: { legend: { labels: { usePointStyle: true, pointStyle: 'rect' } }, tooltip: { callbacks: { title: items => items[0].label + ' 當週' } } },
        scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } } });
  }
});

/* ---------- 分析規劃 ---------- */
const ANALYSIS_PLAN = [
  { data: '量測紀錄（個人）', now: ['history'], more: '日內與星期變化、血壓早晚差異、血氧連續偏低的次數、運動後回到基準所需時間',
    need: () => { const h = okRecords().map(r => +r.time.slice(11, 13)); return `需要不同時段都有量測（目前集中在 ${Math.min(...h)}～${Math.max(...h)} 時）；恢復時間需要運動後多個時間點；都要先通過場域驗證。`; },
    add: '量測排程與提醒（固定時段）、運動後 5 分鐘與 10 分鐘的追蹤量測、每日彙總表（可重算、可追溯）' },
  { data: '量測紀錄（群體）', now: ['group', 'dashboard'], more: '場域或班別差異、各年齡層分布、偏高比例的逐月變化、衛教活動前後參與者的變化',
    need: () => '只在同一場景、同一情境內比較；篩選維度增加後，「相減推出個人」的檢查要跟著擴充（目前只查單位、年齡、性別）；自願量測的人不代表全體。',
    add: '群體逐月趨勢與場域比較、篩選組合的差分保護、班別欄位' },
  { data: '參考儀器配對', now: ['reference', 'history'], more: '依年齡層、膚色、光線條件分組的誤差；各裝置的偏差比較',
    need: () => `每組至少 ${DB.settings.errorMinPairs} 組（示範值）；驗收誤差標準要在驗證前訂好。`,
    add: '一致性圖（Bland-Altman）、配對時記錄受測者分組、驗證進度追蹤（資料品質頁已列）' },
  { data: '警示與處置', now: ['alerts', 'flows'], more: '處理時間、逾時率、複測後解除的比例、「判定為量測干擾」的比例（誤報參考）、各門檻版本觸發的件數',
    need: () => '結案時間與處理方式要改成獨立欄位；誤報的正式定義要先訂（規格第 10 節階段 2 要求「誤報率可接受」）。',
    add: '警示成效頁；門檻調整前的試算（新門檻套用到過去資料會多出或少掉幾件，不改歷史判定，結果需醫護審核）' },
  { data: '量測同意', now: ['consent'], more: '各場域同意率、撤回率與撤回時間點、同意研究用途的比例',
    need: () => '要有「受邀」紀錄才算得出同意率；結果不能用來評比個人，未同意者不得受到不利對待。',
    add: '同意漏斗（受邀→同意→首次量測→持續量測）、研究資料集名單（FR-75，需核准與紀錄）' },
  { data: '生活紀錄', now: ['history'], more: '本人看自己的對照描述，例如睡得少的日子心率是否較高',
    need: () => '填寫的人很少、欄位多是自由文字；關聯不等於因果；不做群體分析。',
    add: '改成選項（運動類型與分鐘數、咖啡因時間）、填寫提醒、不適狀態加起訖時間' },
  { data: '環境與場景營運', now: ['worksite', 'daycare', 'rehab'], more: '高溫日與休息後量測的群體變化、上工前未量測率、據點報到率與連續缺席、課程出席與前中後量測完成率',
    need: () => 'WBGT 要和量測時間、場域對齊；課程與場次目前是寫死的示範資料；數值不得用於考核或人事決定。',
    add: 'WBGT 感測器匯入、課程與出席資料表、關懷名單的結果回饋' },
  { data: '推薦與商品', now: ['sales'], more: '未推薦原因的分布（彙總）、各規則的覆蓋與抑制比例、依商品與批號的退貨率與不良反應率、文案退審率、同意撤回率',
    need: () => '商品人員只看彙總；不得用量測前後差異宣稱功效（FR-90）；外部電商拿不到的項目要標示缺漏。',
    add: '營運指標改成比率、不良反應加上批號與嚴重程度、未推薦原因改用代碼保存' },
  { data: '諮詢與知識助理', now: ['consult', 'kb'], more: '諮詢回覆時效與追問次數、看到紅旗提示後仍送出的比例、查不到的比率與主題、各文件被引用的次數、被回報錯誤的題目',
    need: () => '提問內容是健康資料，統計只用類別與次數，不看內容。',
    add: '文件引用次數與效期一起看（先更新常用的文件）、查不到的提問分類後交專業人員補寫（FR-117）' },
  { data: '稽核紀錄', now: ['audit'], more: '異常查閱（短時間查很多人、查非指派對象、非上班時段）、匯出頻率、未同意時嘗試量測的次數',
    need: () => '稽核紀錄本身要限制查閱的人。',
    add: '稽核報表與異常提醒（NFR-05、06）、被拒請求補記受測者與裝置' }
];

const PLAN_STEPS = [
  ['現在就能做', '用現有資料，不必改資料結構', ['營運指標改成比率（銷售分析）', '知識助理：查不到的比率、文件引用次數', '稽核：異常查閱提醒', '門檻調整試算（用歷史資料試算，不改判定）', '同意撤回率與研究同意比例（彙總）']],
  ['先補資料欄位', '補上後才算得出來', ['警示結案時間與處理方式欄位 → 處置成效', '失敗量測補裝置、品質不合格原因、引導未合格次數 → 品質分析', '運動強度 → 乳酸與恢復分析', '年齡改存出生年月、加班別欄位', '禁忌問卷與不適狀態保留歷史', '每日彙總表；WBGT 對齊量測時間；課程出席']],
  ['需要驗證或法規確認', '先完成場域驗證、法遵與醫護確認', ['誤差判斷正式啟用（參考配對達標）', '群體趨勢與場域比較（含差分保護）', '研究資料集（FR-75）', '恢復速度等進階指標', '綜合分數（FR-35）']]
];

route('insights', {
  title: '分析規劃', icon: 'signpost-split', roles: ['hadmin', 'sysadmin', 'legal'], stage: '2～4', fr: '規格 6.4、6.8、FR-70～75',
  render(el) {
    el.innerHTML = `${pageNote('這是<strong>建議，尚未決定</strong>。', '依規格 v0.6 第 6.4、6.8、7、8 節與雛型目前的資料結構整理。要排入開發前，需由醫護、法遵與分析人員確認；第三欄的項目另須完成場域驗證。')}
      <div class="row">${PLAN_STEPS.map(([t, sub, items], i) => `<div class="col-lg-4">${card(`${i + 1}. ${t}`, `<p class="small text-muted">${sub}</p><ul class="mb-0">${items.map(x => `<li>${x}</li>`).join('')}</ul>`)}</div>`).join('')}</div>
      ${card('各類資料可再提供的分析', `<div class="table-responsive"><table class="table align-middle mb-0 data-map"><thead><tr><th scope="col">資料</th><th scope="col">已提供</th><th scope="col">可再推衍的分析</th><th scope="col">前提與限制</th><th scope="col">建議加強的功能</th></tr></thead><tbody>
        ${ANALYSIS_PLAN.map(p => `<tr><th scope="row">${p.data}</th><td>${p.now.map(pageLink).join('、')}</td><td class="small">${p.more}</td><td class="small">${p.need()}</td><td class="small">${p.add}</td></tr>`).join('')}</tbody></table></div>`,
        '<button class="btn btn-sm btn-outline-secondary no-print" data-act="printPage">列印／PDF</button>')}
      ${card('不建議做', `<ul class="mb-0">
        <li>綜合健康分數或疾病風險預測：規格要求先有廠商定義與驗證，風險預測僅限研究（FR-35、6.8）。</li>
        <li>用量測前後差異呈現商品或課程效果：FR-90 禁止；異常值之後通常會自然回落，不能當成效果。</li>
        <li>職場量測用於行銷、考核或人事決定。</li>
        <li>把「異常人數」當成業績指標（規格營運指標）。</li>
        <li>用生活紀錄做群體的因果分析：填寫者少、自由文字、自願填寫有偏差。</li>
        <li>主管下鑽到個人，或用多次篩選相減推出個人（FR-33、74）。</li></ul>`)}
      <p class="small text-muted">相關頁面：${['datamap', 'dataquality'].map(pageLink).join('、')}。</p>`;
  }
});
