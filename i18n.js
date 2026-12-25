/* Cheaper Brothers — Full-site Client-Side Internationalization (EN / FR / JA / ZH)
   - Preserves original English copy losslessly via WeakMap so switching back to EN is exact.
   - Injects a minimalist globe switcher (EN / FR / JA / ZH) into the shared header bar.
   - Keeps <select> option values in English so submitted quote requests stay readable.
   - Dynamically loads distinct premium CJK fonts on demand:
     * JA: Shippori Mincho + Zen Kaku Gothic New
     * ZH: Noto Serif SC + Noto Sans SC */
(() => {
  'use strict';

  const STORAGE_KEY = 'cb_lang';
  const SUPPORTED = [
    { code: 'en', htmlLang: 'en', label: 'EN', native: 'English' },
    { code: 'fr', htmlLang: 'fr', label: 'FR', native: 'Français' },
    { code: 'ja', htmlLang: 'ja', label: 'JA', native: '日本語' },
    { code: 'zh', htmlLang: 'zh-CN', label: '中文', native: '简体中文' }
  ];
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'SVG', 'PATH', 'CANVAS', 'TEXTAREA']);
  const ATTRS = ['placeholder', 'aria-label', 'title'];

  const origText = new WeakMap();
  const origAttrs = new WeakMap(); // element -> { attrName: origValue }
  let currentLang = detectInitialLang();
  let observer = null;
  let applying = false;
  let pendingTimer = null;
  let jaFontsLoaded = false;
  let zhFontsLoaded = false;

  function normalizeLangCode(code) {
    const c = String(code || '').toLowerCase();
    if (c === 'zh-cn' || c === 'zh-hans' || c === 'cn' || c === 'zh') return 'zh';
    if (SUPPORTED.some(l => l.code === c)) return c;
    return null;
  }

  function detectInitialLang() {
    try {
      const p = normalizeLangCode(new URLSearchParams(window.location.search).get('lang'));
      if (p) {
        localStorage.setItem(STORAGE_KEY, p);
        return p;
      }
      const saved = normalizeLangCode(localStorage.getItem(STORAGE_KEY));
      if (saved) return saved;
    } catch {}
    return 'en';
  }

  function norm(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function ensureJaFonts() {
    if (jaFontsLoaded) return;
    jaFontsLoaded = true;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;600;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap';
    document.head.appendChild(link);
  }

  function ensureZhFonts() {
    if (zhFontsLoaded) return;
    zhFontsLoaded = true;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@500;600;700&family=Noto+Sans+SC:wght@400;500;700&display=swap';
    document.head.appendChild(link);
  }

  function translatePattern(rawTrimmed, lang) {
    const dict = window.CB_I18N && window.CB_I18N[lang];
    if (!dict) return null;

    // 1. Direct exact / normalized dictionary lookup
    if (Object.prototype.hasOwnProperty.call(dict, rawTrimmed)) return dict[rawTrimmed];

    // 2. Dynamic numeric / templated UI patterns (prices, counts, drawer totals, search, modal)
    let m;

    if ((m = rawTrimmed.match(/^From (\$\d[\d,]*(?:\.\d{2})?) USD$/))) {
      if (lang === 'fr') return `À partir de ${m[1]} US`;
      if (lang === 'ja') return `${m[1]} USD〜`;
      if (lang === 'zh') return `${m[1]} USD 起`;
    }
    if ((m = rawTrimmed.match(/^From (\$\d[\d,]*(?:\.\d{2})?)$/))) {
      if (lang === 'fr') return `À partir de ${m[1]}`;
      if (lang === 'ja') return `${m[1]}〜`;
      if (lang === 'zh') return `${m[1]} 起`;
    }
    if ((m = rawTrimmed.match(/^VIEW ALL (\d+) WORKS →$/i))) {
      if (lang === 'fr') return `VOIR LES ${m[1]} RÉALISATIONS →`;
      if (lang === 'ja') return `全 ${m[1]} 件の実例を見る →`;
      if (lang === 'zh') return `查看全部 ${m[1]} 个案例 →`;
    }
    if ((m = rawTrimmed.match(/^(\d+)\s+items?$/i))) {
      if (lang === 'fr') return `${m[1]} article${Number(m[1]) === 1 ? '' : 's'}`;
      if (lang === 'ja') return `${m[1]} 件`;
      if (lang === 'zh') return `共 ${m[1]} 款`;
    }
    if ((m = rawTrimmed.match(/^(\d+)\s+matches?\s+for\s+"(.+)"$/))) {
      if (lang === 'fr') return `${m[1]} résultat${Number(m[1]) === 1 ? '' : 's'} pour « ${m[2]} »`;
      if (lang === 'ja') return `「${m[2]}」の検索結果：${m[1]} 件`;
      if (lang === 'zh') return `“${m[2]}” 共找到 ${m[1]} 款结果`;
    }
    if ((m = rawTrimmed.match(/^No matches for "(.+)"$/))) {
      if (lang === 'fr') return `Aucun résultat pour « ${m[1]} »`;
      if (lang === 'ja') return `「${m[1]}」に一致する商品はありません`;
      if (lang === 'zh') return `未找到与 “${m[1]}” 匹配的产品`;
    }
    if ((m = rawTrimmed.match(/^No products matched "(.+)"\.$/))) {
      if (lang === 'fr') return `Aucun produit trouvé pour « ${m[1]} ».`;
      if (lang === 'ja') return `「${m[1]}」に一致する商品が見つかりません。`;
      if (lang === 'zh') return `没有找到与 “${m[1]}” 相关的产品。`;
    }
    if ((m = rawTrimmed.match(/^View all (\d+) in grid ↓$/))) {
      if (lang === 'fr') return `Voir les ${m[1]} dans la grille ↓`;
      if (lang === 'ja') return `全 ${m[1]} 件を一覧で見る ↓`;
      if (lang === 'zh') return `在列表中查看全部 ${m[1]} 款 ↓`;
    }
    if ((m = rawTrimmed.match(/^View All (\d+) Items$/))) {
      if (lang === 'fr') return `Voir les ${m[1]} articles`;
      if (lang === 'ja') return `全 ${m[1]} 件を表示`;
      if (lang === 'zh') return `查看全部 ${m[1]} 款产品`;
    }
    if ((m = rawTrimmed.match(/^Request Custom Quote for "(.+)" →$/))) {
      if (lang === 'fr') return `Demander un devis pour « ${m[1]} » →`;
      if (lang === 'ja') return `「${m[1]}」のカスタム見積を依頼 →`;
      if (lang === 'zh') return `为 “${m[1]}” 提交定制询价 →`;
    }
    if ((m = rawTrimmed.match(/^Qty\s*×\s*(\d+)$/))) {
      if (lang === 'fr') return `Qté × ${m[1]}`;
      if (lang === 'ja') return `数量 × ${m[1]}`;
      if (lang === 'zh') return `数量 × ${m[1]}`;
    }
    if ((m = rawTrimmed.match(/^EST\. TOTAL \((\d+) ITEMS?\)$/))) {
      if (lang === 'fr') return `TOTAL EST. (${m[1]} ARTICLE${Number(m[1]) === 1 ? '' : 'S'})`;
      if (lang === 'ja') return `概算合計（${m[1]} 点）`;
      if (lang === 'zh') return `预估合计（${m[1]} 项）`;
    }
    if ((m = rawTrimmed.match(/^EST\. TOTAL \((\d+) PRICED \+ (\d+) QUOTE\)$/))) {
      if (lang === 'fr') return `TOTAL EST. (${m[1]} ESTIMÉ + ${m[2]} DEVIS)`;
      if (lang === 'ja') return `概算合計（見積済 ${m[1]} + 要見積 ${m[2]}）`;
      if (lang === 'zh') return `预估合计（已估价 ${m[1]} + 待报价 ${m[2]}）`;
    }
    if ((m = rawTrimmed.match(/^(\d+)\s+items?\s*·\s*Custom Quote$/))) {
      if (lang === 'fr') return `${m[1]} article${Number(m[1]) === 1 ? '' : 's'} · Devis sur mesure`;
      if (lang === 'ja') return `${m[1]} 件 · 個別見積`;
      if (lang === 'zh') return `${m[1]} 项 · 定制报价`;
    }
    if ((m = rawTrimmed.match(/^Width \(in · ([^)]+)\)$/))) {
      if (lang === 'fr') return `Largeur (po · ${m[1].replace('sheet', 'feuille')})`;
      if (lang === 'ja') return `幅（インチ · ${m[1].replace('sheet', '原板')}）`;
      if (lang === 'zh') return `宽度（英寸 · ${m[1].replace('sheet', '整板')}）`;
    }
    if ((m = rawTrimmed.match(/^Height \(in · ([^)]+)\)$/))) {
      if (lang === 'fr') return `Hauteur (po · ${m[1].replace('sheet', 'feuille')})`;
      if (lang === 'ja') return `高さ（インチ · ${m[1].replace('sheet', '原板')}）`;
      if (lang === 'zh') return `高度（英寸 · ${m[1].replace('sheet', '整板')}）`;
    }
    if ((m = rawTrimmed.match(/^Selected Size: (.+)$/))) {
      if (lang === 'fr') return `Format sélectionné : ${m[1]}`;
      if (lang === 'ja') return `選択サイズ：${m[1]}`;
      if (lang === 'zh') return `已选尺寸：${m[1]}`;
    }
    if ((m = rawTrimmed.match(/^(\d+) pc\(s\) — (.+)$/))) {
      if (lang === 'fr') return `${m[1]} ex. — ${m[2]}`;
      if (lang === 'ja') return `${m[1]} 点 — ${m[2]}`;
      if (lang === 'zh') return `${m[1]} 件 — ${m[2]}`;
    }
    if ((m = rawTrimmed.match(/^Locked (.+) est\. — submit below to confirm today$/))) {
      if (lang === 'fr') return `Estimation ${m[1]} bloquée — envoyez ci-dessous aujourd'hui`;
      if (lang === 'ja') return `概算 ${m[1]} を確保 — 下のフォームから本日中に確定`;
      if (lang === 'zh') return `已锁定 ${m[1]} 预估价 — 请在下方提交以确认本日报价`;
    }
    if ((m = rawTrimmed.match(/^Saved (.+) \((\d+) in Quote List\)$/))) {
      const pname = dict[m[1]] || m[1];
      if (lang === 'fr') return `${pname} ajouté (${m[2]} dans le devis)`;
      if (lang === 'ja') return `${pname} を保存しました（リスト内 ${m[2]} 件）`;
      if (lang === 'zh') return `已保存 ${pname}（询价清单共 ${m[2]} 项）`;
    }
    if ((m = rawTrimmed.match(/^Added (.+) — finish below to request your quote$/))) {
      const pname = dict[m[1]] || m[1];
      if (lang === 'fr') return `${pname} ajouté — complétez ci-dessous`;
      if (lang === 'ja') return `${pname} を追加 — 下から見積をご依頼ください`;
      if (lang === 'zh') return `已添加 ${pname} — 请在下方完善信息提交报价`;
    }
    if ((m = rawTrimmed.match(/^(.+?) — select specs$/))) {
      const pname = dict[m[1]] || m[1];
      if (lang === 'fr') return `${pname} — choisir les options`;
      if (lang === 'ja') return `${pname} — 仕様を選択`;
      if (lang === 'zh') return `${pname} — 选择规格`;
    }
    if ((m = rawTrimmed.match(/^(\d+)\s*[—–-]\s*(.+)$/))) {
      if (Object.prototype.hasOwnProperty.call(dict, m[2])) {
        return `${m[1]} — ${dict[m[2]]}`;
      }
    }
    if ((m = rawTrimmed.match(/^(.+?)\s*·\s*From (\$\d[\d,]*(?:\.\d{2})?) USD(?:\s*·\s*(.+))?$/))) {
      const c1 = dict[m[1]] || m[1];
      const pStr = lang === 'fr' ? `À partir de ${m[2]} US` : (lang === 'zh' ? `${m[2]} USD 起` : `${m[2]} USD〜`);
      const c3 = m[3] ? (dict[m[3]] || m[3]) : '';
      return [c1, pStr, c3].filter(Boolean).join(' · ');
    }
    if ((m = rawTrimmed.match(/^(.+?)\s*·\s*(Custom quote|Custom Quote)(?:\s*·\s*(.+))?$/))) {
      const c1 = dict[m[1]] || m[1];
      const c2 = dict[m[2]] || m[2];
      const c3 = m[3] ? (dict[m[3]] || m[3]) : '';
      return [c1, c2, c3].filter(Boolean).join(' · ');
    }
    if (rawTrimmed.includes(' · ') && lang !== 'en') {
      const parts = rawTrimmed.split(' · ');
      let changed = false;
      const out = parts.map(part => {
        if (Object.prototype.hasOwnProperty.call(dict, part)) {
          changed = true;
          return dict[part];
        }
        const sub = part.match(/^Incl\. (\$\d[\d.,]*) studio setup$/);
        if (sub) {
          changed = true;
          if (lang === 'fr') return `Frais de studio ${sub[1]} inclus`;
          if (lang === 'zh') return `含 ${sub[1]} 制版与处理费`;
          return `制作セットアップ費 ${sub[1]} 込`;
        }
        const sq = part.match(/^([\d.]+) sq ft( min)?$/);
        if (sq) {
          changed = true;
          if (lang === 'fr') return `${sq[1]} pi²${sq[2] ? ' min.' : ''}`;
          if (lang === 'zh') return `${sq[1]} 平方英尺${sq[2] ? '（最低计费）' : ''}`;
          return `${sq[1]} sq ft${sq[2] ? '（最小）' : ''}`;
        }
        return part;
      });
      if (changed) return out.join(' · ');
    }
    if ((m = rawTrimmed.match(/^Exceeds (.+?) — check Oversized or confirm exact multi-sheet count on quote\. Base shown per (.+?)\.$/))) {
      if (lang === 'fr') return `Dépasse le format ${m[1]} — voir Grands formats ou confirmer le nombre exact de feuilles au devis. Tarif de base par ${m[2]}.`;
      if (lang === 'ja') return `${m[1]} を超えています — 大判パネルをご確認いただくか、お見積時に必要枚数をご案内します（基準：${m[2]}）。`;
      if (lang === 'zh') return `超出 ${m[1]} 规格 — 请查看超大尺寸板块，或提交询价由我们核算整板数量（当前按每张 ${m[2]} 基准估算）。`;
    }
    if ((m = rawTrimmed.match(/^1 × (.+?) \((\$\d[\d.,]*) \+ (\$\d[\d.,]*) setup\)$/))) {
      if (lang === 'fr') return `1 × ${m[1]} (${m[2]} + ${m[3]} mise en route)`;
      if (lang === 'ja') return `1 × ${m[1]}（${m[2]} + 設定費 ${m[3]}）`;
      if (lang === 'zh') return `1 × ${m[1]}（${m[2]} + 处理费 ${m[3]}）`;
    }
    if ((m = rawTrimmed.match(/^(\d+) × (.+?) \((\$\d[\d.,]*)\/pack\) · Final qty, stock & shipping confirmed on quote\.$/))) {
      if (lang === 'fr') return `${m[1]} × ${m[2]} (${m[3]}/lot) · Quantité, papier et livraison confirmés au devis.`;
      if (lang === 'ja') return `${m[1]} × ${m[2]}（${m[3]}/セット）· 最終数量・用紙・送料はお見積時に確定します。`;
      if (lang === 'zh') return `${m[1]} × ${m[2]}（${m[3]}/份）· 最终数量、纸张与运费将在报价时确认。`;
    }
    if ((m = rawTrimmed.match(/^Note:\s*(.+)$/))) {
      if (lang === 'fr') return `Note : ${m[1]}`;
      if (lang === 'ja') return `メモ：${m[1]}`;
      if (lang === 'zh') return `备注：${m[1]}`;
    }

    // 3. Compound sentences (e.g., modalDesc = short + " " + fromNote)
    if (rawTrimmed.includes('. ')) {
      const sents = rawTrimmed.split(/(?<=\.)\s+(?=[A-Z0-9])/);
      if (sents.length > 1) {
        let hit = false;
        const out = sents.map(s => {
          if (Object.prototype.hasOwnProperty.call(dict, s)) {
            hit = true;
            return dict[s];
          }
          const st = s.match(/^Starts at (\$\d[\d,]*(?:\.\d{2})?) USD(.+)$/);
          if (st) {
            hit = true;
            if (lang === 'fr') return `À partir de ${st[1]} US${st[2]}`;
            if (lang === 'ja') return `${st[1]} USD〜${st[2]}`;
            if (lang === 'zh') return `${st[1]} USD 起${st[2]}`;
          }
          return s;
        });
        if (hit) return out.join(' ');
      }
    }

    return null;
  }

  function shouldSkipNode(node) {
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.closest('.cb-header-logo, .cb-lang-switcher, [data-no-i18n], script, style, svg')) return true;
    return false;
  }

  function applyTextNode(node, lang) {
    if (shouldSkipNode(node)) return;
    const raw = node.nodeValue;
    if (!raw || !raw.trim()) return;

    if (!origText.has(node)) {
      // Only snapshot while it's still English OR first-seen initial load before translation
      origText.set(node, raw);
    }
    const base = origText.get(node);
    const trimmed = norm(base);
    if (!trimmed) return;

    if (lang === 'en') {
      if (node.nodeValue !== base) node.nodeValue = base;
      return;
    }

    const translated = translatePattern(trimmed, lang);
    if (translated && translated !== trimmed) {
      const lead = base.match(/^\s*/)[0];
      const trail = base.match(/\s*$/)[0];
      const nextVal = lead + translated + trail;
      if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
    } else if (node.nodeValue !== base) {
      // Restore base if dictionary doesn't match anymore
      node.nodeValue = base;
    }
  }

  function applyElementAttrs(el, lang) {
    if (el.nodeType !== 1 || el.closest('.cb-lang-switcher, [data-no-i18n]')) return;
    let map = origAttrs.get(el);
    ATTRS.forEach(attr => {
      if (!el.hasAttribute(attr)) return;
      if (!map) {
        map = {};
        origAttrs.set(el, map);
      }
      if (!(attr in map)) {
        map[attr] = el.getAttribute(attr);
      }
      const base = map[attr];
      const trimmed = norm(base);
      if (!trimmed) return;
      if (lang === 'en') {
        if (el.getAttribute(attr) !== base) el.setAttribute(attr, base);
      } else {
        const translated = translatePattern(trimmed, lang);
        const nextVal = translated || base;
        if (el.getAttribute(attr) !== nextVal) el.setAttribute(attr, nextVal);
      }
    });
  }

  function translateSubtree(root, lang) {
    if (!root) return;
    // Translate document <title> once when scanning document
    if (root === document || root === document.body) {
      const titleEl = document.querySelector('title');
      if (titleEl && titleEl.firstChild) applyTextNode(titleEl.firstChild, lang);
    }

    const baseRoot = root === document ? document.body : root;
    if (!baseRoot) return;

    const walker = document.createTreeWalker(baseRoot, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node;
    if (baseRoot.nodeType === 1) applyElementAttrs(baseRoot, lang);
    while ((node = walker.nextNode())) {
      if (node.nodeType === 3) {
        applyTextNode(node, lang);
      } else if (node.nodeType === 1) {
        applyElementAttrs(node, lang);
      }
    }
  }

  function updateSwitcherUI(lang) {
    const info = SUPPORTED.find(l => l.code === lang) || SUPPORTED[0];
    document.querySelectorAll('.cb-lang-btn-label').forEach(el => {
      el.textContent = info.label;
    });
    document.querySelectorAll('.cb-lang-option').forEach(btn => {
      btn.setAttribute('aria-checked', String(btn.dataset.lang === lang));
    });
  }

  function setLang(lang, opts = {}) {
    const clean = normalizeLangCode(lang) || 'en';
    const info = SUPPORTED.find(l => l.code === clean) || SUPPORTED[0];
    currentLang = clean;
    document.documentElement.lang = info.htmlLang;
    if (clean === 'ja') ensureJaFonts();
    if (clean === 'zh') ensureZhFonts();

    if (opts.persist !== false) {
      try { localStorage.setItem(STORAGE_KEY, clean); } catch {}
    }

    applying = true;
    try {
      translateSubtree(document, lang);
      updateSwitcherUI(lang);
      if (observer) observer.takeRecords();
    } finally {
      applying = false;
    }

    document.dispatchEvent(new CustomEvent('cb:langchange', { detail: { lang } }));
  }

  function injectSwitcher() {
    const inner = document.querySelector('.cb-site-header .cb-header-inner');
    if (!inner || inner.querySelector('.cb-lang-switcher')) return;

    const wrap = document.createElement('div');
    wrap.className = 'cb-lang-switcher';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cb-lang-btn';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Language');

    btn.innerHTML = [
      '<svg class="cb-lang-globe" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
      '<circle cx="12" cy="12" r="9.5"></circle>',
      '<path d="M2.5 12h19"></path>',
      '<path d="M12 2.5a14.5 14.5 0 0 1 0 19a14.5 14.5 0 0 1 0-19Z"></path>',
      '</svg>',
      '<span class="cb-lang-btn-label">EN</span>',
      '<svg class="cb-lang-caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
      '<path d="M4 6l4 4 4-4"></path>',
      '</svg>'
    ].join('');

    const menu = document.createElement('div');
    menu.className = 'cb-lang-menu';
    menu.setAttribute('role', 'menu');

    SUPPORTED.forEach(item => {
      const opt = document.createElement('button');
      opt.type = 'button';
      opt.className = 'cb-lang-option';
      opt.setAttribute('role', 'menuitemradio');
      opt.setAttribute('aria-checked', String(item.code === currentLang));
      opt.dataset.lang = item.code;
      opt.innerHTML = `<span class="cb-lang-option-main"><span class="cb-lang-code">${item.label}</span><span>${item.native}</span></span><span class="cb-lang-check" aria-hidden="true">✓</span>`;
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        setLang(item.code);
        closeMenu();
      });
      menu.appendChild(opt);
    });

    const closeMenu = () => {
      menu.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
    };
    const toggleMenu = (e) => {
      e.stopPropagation();
      const willOpen = !menu.classList.contains('open');
      menu.classList.toggle('open', willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
    };

    btn.addEventListener('click', toggleMenu);
    document.addEventListener('click', (e) => {
      if (!wrap.contains(e.target)) closeMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.classList.contains('open')) {
        closeMenu();
        btn.focus();
      }
    });

    wrap.append(btn, menu);
    const hamburger = inner.querySelector('#hamburger');
    if (hamburger) inner.insertBefore(wrap, hamburger);
    else inner.appendChild(wrap);
  }

  function startObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver((mutations) => {
      if (applying) return;
      mutations.forEach(mut => {
        if (mut.type === 'characterData' && mut.target && !shouldSkipNode(mut.target)) {
          const val = mut.target.nodeValue;
          if (val && val.trim()) origText.set(mut.target, val);
        } else if (mut.type === 'childList') {
          mut.addedNodes.forEach(n => {
            if (n.nodeType === 3 && !origText.has(n) && !shouldSkipNode(n) && n.nodeValue && n.nodeValue.trim()) {
              origText.set(n, n.nodeValue);
            }
          });
        }
      });

      if (currentLang === 'en') return;

      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => {
        if (applying || currentLang === 'en') return;
        applying = true;
        try {
          translateSubtree(document.body, currentLang);
          if (observer) observer.takeRecords();
        } finally {
          applying = false;
        }
      }, 24);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  function boot() {
    injectSwitcher();
    // Snapshot initial English nodes & apply saved/URL language
    if (currentLang !== 'en') {
      setLang(currentLang, { persist: false });
    } else {
      updateSwitcherUI('en');
      translateSubtree(document, 'en');
    }
    startObserver();
  }

  window.CB_SET_LANG = setLang;
  window.CB_GET_LANG = () => currentLang;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
