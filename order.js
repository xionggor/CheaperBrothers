/* Cheaper Brothers — Minimal Gallery Order & Quote Engine */
(() => {
  'use strict';

  const QUOTE_ENDPOINT = 'https://cheaper-quotes.cheaperbrothersnyc.workers.dev';
  const QUOTE_LIST_KEY = 'cb_quote_list_v1';

  // Concise tab labels so all 10 tabs sit cleanly on one desktop row with zero clipping
  const SHORT_TAB_LABELS = {
    all: 'All',
    banners: 'Banners',
    adhesive: 'Vinyl',
    rigid: 'Rigid Signs',
    oversized: 'Oversized',
    marketing: 'Marketing',
    stickers: 'Stickers',
    packaging: 'Packaging',
    apparel: 'Apparel',
    misc: 'Hardware'
  };

  let catalog = null;
  let activeCategory = 'all';
  let searchQuery = '';
  let activeProduct = null;
  let currentSummaryText = '';
  let currentQty = 1;
  let currentEstimate = null;
  let popupActiveIdx = -1;
  let popupMatches = [];
  let quoteList = loadList();

  const els = {
    catTabs: document.getElementById('catTabs'),
    heroSearchWrap: document.getElementById('heroSearchWrap'),
    heroSearch: document.getElementById('heroSearch'),
    heroSearchClear: document.getElementById('heroSearchClear'),
    searchPopup: document.getElementById('searchPopup'),
    clearSearchInline: document.getElementById('clearSearchInline'),
    catalogSection: document.getElementById('catalogSection'),
    resultsCount: document.getElementById('resultsCount'),
    grid: document.getElementById('catalogGrid'),
    quoteListBtn: document.getElementById('quoteListBtn'),
    cartBadges: document.querySelectorAll('[data-cart-count]'),
    openCartBtns: document.querySelectorAll('[data-open-cart]'),
    toast: document.getElementById('shopToast'),
    // Modal
    modalBackdrop: document.getElementById('configBackdrop'),
    modalClose: document.getElementById('configClose'),
    modalImg: document.getElementById('cfgImg'),
    modalCat: document.getElementById('cfgCat'),
    modalTitle: document.getElementById('cfgTitle'),
    modalDesc: document.getElementById('cfgDesc'),
    modalFields: document.getElementById('cfgFields'),
    modalEstimateBox: document.getElementById('cfgEstimateBox'),
    modalEstEyebrow: document.getElementById('cfgEstEyebrow'),
    modalEstBadge: document.getElementById('cfgEstBadge'),
    modalEstPrice: document.getElementById('cfgEstPrice'),
    modalEstUsd: document.getElementById('cfgEstUsd'),
    modalEstMeta: document.getElementById('cfgEstMeta'),
    modalSpecSummary: document.getElementById('cfgSpecSummary'),
    modalEstUrgency: document.getElementById('cfgEstUrgency'),
    modalQuoteNowBtn: document.getElementById('cfgQuoteNowBtn'),
    modalAddKeepBtn: document.getElementById('cfgAddKeepBtn'),
    // Drawer
    drawerBackdrop: document.getElementById('cartBackdrop'),
    drawerClose: document.getElementById('cartClose'),
    freightWarning: document.getElementById('freightWarning'),
    cartItems: document.getElementById('cartItems'),
    cartSummaryLabel: document.getElementById('cartSummaryLabel'),
    cartSummary: document.getElementById('cartSummary'),
    cartEstNote: document.getElementById('cartEstNote'),
    quoteForm: document.getElementById('orderQuoteForm'),
    submitBtn: document.getElementById('submitOrderBtn')
  };

  function loadList() {
    try {
      const raw = localStorage.getItem(QUOTE_LIST_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveList() {
    try { localStorage.setItem(QUOTE_LIST_KEY, JSON.stringify(quoteList)); } catch {}
    updateBadges();
  }

  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => els.toast.classList.remove('show'), 2600);
  }

  function getCategoryLabel(id) {
    const found = catalog?.categories?.find(c => c.id === id);
    return found ? found.label : id;
  }

  function normalize(str) {
    return (str || '').toLowerCase().replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function compact(str) {
    return (str || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function productSearchText(p) {
    const fieldText = (p.fields || [])
      .map(f => `${f.label} ${(f.choices || []).join(' ')}`)
      .join(' ');
    const kwText = (p.keywords || []).join(' ');
    return {
      nameNorm: normalize(p.name),
      nameCompact: compact(p.name),
      catNorm: normalize(getCategoryLabel(p.category)),
      kwNorm: normalize(kwText),
      kwCompact: compact(kwText),
      allNorm: normalize(`${p.name} ${p.short} ${p.specTag || ''} ${getCategoryLabel(p.category)} ${kwText} ${fieldText}`),
      allCompact: compact(`${p.name} ${p.short} ${p.specTag || ''} ${getCategoryLabel(p.category)} ${kwText} ${fieldText}`)
    };
  }

  function scoreProduct(p, rawQuery) {
    const qNorm = normalize(rawQuery);
    if (!qNorm) return 1;
    const tokens = qNorm.split(' ').filter(Boolean);
    const qCompact = compact(rawQuery);
    const idx = productSearchText(p);

    const allTokensHit = tokens.every(tok => {
      const tc = compact(tok);
      return idx.allNorm.includes(tok) || (tc && idx.allCompact.includes(tc));
    });
    if (!allTokensHit && !(qCompact.length >= 2 && idx.allCompact.includes(qCompact))) {
      return 0;
    }

    let score = 10;
    if (idx.nameNorm === qNorm) score += 100;
    else if (idx.nameNorm.startsWith(qNorm)) score += 70;
    else if (idx.nameNorm.includes(qNorm) || (qCompact && idx.nameCompact.includes(qCompact))) score += 50;
    if (idx.kwNorm.includes(qNorm) || (qCompact && idx.kwCompact.includes(qCompact))) score += 30;
    if (idx.catNorm.includes(qNorm)) score += 15;
    tokens.forEach(tok => {
      if (idx.nameNorm.includes(tok)) score += 12;
      if (idx.kwNorm.includes(tok)) score += 6;
    });
    return score;
  }

  function getSearchMatches(rawQuery) {
    if (!catalog?.products) return [];
    const q = (rawQuery || '').trim();
    if (!q) return catalog.products.slice();
    return catalog.products
      .map(p => ({ product: p, score: scoreProduct(p, q) }))
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(item => item.product);
  }

  function appendHighlighted(parent, text, rawQuery) {
    const q = (rawQuery || '').trim();
    if (!q) {
      parent.textContent = text;
      return;
    }
    const tokens = q.split(/[\s-]+/).filter(t => t.length >= 1)
      .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!tokens.length) {
      parent.textContent = text;
      return;
    }
    const re = new RegExp(`(${tokens.join('|')})`, 'ig');
    let last = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      const mark = document.createElement('mark');
      mark.className = 'search-hl';
      mark.textContent = m[0];
      parent.appendChild(mark);
      last = m.index + m[0].length;
      if (m[0].length === 0) re.lastIndex++;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  function setQuery(next, options = {}) {
    searchQuery = next;
    if (els.heroSearch && els.heroSearch.value !== next) els.heroSearch.value = next;
    if (els.heroSearchClear) els.heroSearchClear.hidden = !next.trim();
    if (els.clearSearchInline) els.clearSearchInline.hidden = !next.trim();
    renderTabs();
    renderGrid();
    if (options.showPopup) renderSearchPopup();
  }

  function hideSearchPopup() {
    if (!els.searchPopup) return;
    els.searchPopup.hidden = true;
    els.heroSearch?.setAttribute('aria-expanded', 'false');
    popupActiveIdx = -1;
  }

  function updatePopupActive() {
    const rows = els.searchPopup.querySelectorAll('.search-popup-item');
    rows.forEach((row, idx) => {
      const active = idx === popupActiveIdx;
      row.classList.toggle('is-active', active);
      row.setAttribute('aria-selected', String(active));
      if (active) row.scrollIntoView({ block: 'nearest' });
    });
  }

  function renderSearchPopup() {
    if (!els.searchPopup || !catalog) return;
    const q = searchQuery.trim();
    if (!q) {
      hideSearchPopup();
      return;
    }

    popupMatches = getSearchMatches(q);
    popupActiveIdx = -1;
    els.searchPopup.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'search-popup-header';
    const countSpan = document.createElement('span');
    countSpan.textContent = popupMatches.length
      ? `${popupMatches.length} match${popupMatches.length === 1 ? '' : 'es'} for "${q}"`
      : `No matches for "${q}"`;
    const escHint = document.createElement('span');
    escHint.textContent = 'ESC';
    header.append(countSpan, escHint);
    els.searchPopup.appendChild(header);

    if (!popupMatches.length) {
      const empty = document.createElement('div');
      empty.className = 'search-popup-empty';
      empty.textContent = 'Try a broader keyword (banner, vinyl, card, sticker, box, shirt) or send a custom request.';
      els.searchPopup.appendChild(empty);

      const customBtn = document.createElement('button');
      customBtn.type = 'button';
      customBtn.className = 'search-popup-footer';
      customBtn.textContent = `Request Custom Quote for "${q}" →`;
      customBtn.addEventListener('click', () => {
        hideSearchPopup();
        const customItem = catalog.products.find(p => p.id === 'custom-specialty');
        if (customItem) openConfigurator(customItem, `Looking for: ${q}`);
      });
      els.searchPopup.appendChild(customBtn);
    } else {
      const list = document.createElement('div');
      list.className = 'search-popup-list';

      popupMatches.forEach((p, idx) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'search-popup-item';
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', 'false');

        const thumb = document.createElement('img');
        thumb.className = 'search-popup-thumb';
        thumb.src = p.image;
        thumb.alt = p.name;
        thumb.loading = 'lazy';

        const info = document.createElement('span');
        info.className = 'search-popup-info';
        const name = document.createElement('span');
        name.className = 'search-popup-name';
        appendHighlighted(name, p.name, q);

        const meta = document.createElement('span');
        meta.className = 'search-popup-meta';
        meta.textContent = `${getCategoryLabel(p.category)} · ${p.fromPrice || 'Custom quote'}`;
        info.append(name, meta);

        const cta = document.createElement('span');
        cta.className = 'search-popup-cta';
        cta.textContent = 'Specs →';

        row.append(thumb, info, cta);
        row.addEventListener('mouseenter', () => {
          popupActiveIdx = idx;
          updatePopupActive();
        });
        row.addEventListener('click', () => {
          hideSearchPopup();
          openConfigurator(p);
        });
        list.appendChild(row);
      });

      els.searchPopup.appendChild(list);

      const footer = document.createElement('button');
      footer.type = 'button';
      footer.className = 'search-popup-footer';
      footer.textContent = `View all ${popupMatches.length} in grid ↓`;
      footer.addEventListener('click', () => {
        hideSearchPopup();
        els.catalogSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      els.searchPopup.appendChild(footer);
    }

    els.searchPopup.hidden = false;
    els.heroSearch?.setAttribute('aria-expanded', 'true');
  }

  function renderTabs() {
    if (!catalog) return;
    const isSearching = Boolean(searchQuery.trim());
    els.catTabs.innerHTML = '';
    catalog.categories.forEach(cat => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = isSearching ? cat.id === 'all' : cat.id === activeCategory;
      btn.className = 'cat-tab' + (isActive ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(isActive));
      btn.textContent = SHORT_TAB_LABELS[cat.id] || cat.label;
      btn.title = cat.label;
      btn.addEventListener('click', () => {
        activeCategory = cat.id;
        if (searchQuery.trim()) {
          setQuery('', { showPopup: false });
          hideSearchPopup();
        } else {
          renderTabs();
          renderGrid();
        }
      });
      els.catTabs.appendChild(btn);
    });
  }

  function filteredProducts() {
    const q = searchQuery.trim();
    if (q) return getSearchMatches(q);
    return catalog.products.filter(p => activeCategory === 'all' || p.category === activeCategory);
  }

  function renderGrid() {
    const q = searchQuery.trim();
    const items = filteredProducts();
    els.resultsCount.textContent = `${items.length} item${items.length === 1 ? '' : 's'}`;
    els.grid.innerHTML = '';

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const msg = document.createElement('p');
      msg.textContent = `No products matched "${q}".`;
      const actions = document.createElement('div');
      actions.className = 'empty-actions';

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'cfg-add-btn';
      clearBtn.style.width = 'auto';
      clearBtn.textContent = `View All ${catalog.products.length} Items`;
      clearBtn.addEventListener('click', () => {
        activeCategory = 'all';
        setQuery('', { showPopup: false });
        hideSearchPopup();
      });

      const customBtn = document.createElement('button');
      customBtn.type = 'button';
      customBtn.className = 'cfg-secondary-btn';
      customBtn.style.width = 'auto';
      customBtn.textContent = `Request Custom Quote →`;
      customBtn.addEventListener('click', () => {
        const customItem = catalog.products.find(p => p.id === 'custom-specialty');
        if (customItem) openConfigurator(customItem, `Looking for: ${q}`);
      });

      actions.append(clearBtn, customBtn);
      empty.append(msg, actions);
      els.grid.appendChild(empty);
      return;
    }

    items.forEach(p => {
      const card = document.createElement('article');
      card.className = 'shop-card';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', `${p.name} — select specs`);
      card.addEventListener('click', () => openConfigurator(p));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openConfigurator(p);
        }
      });

      const media = document.createElement('div');
      media.className = 'shop-card-media';
      const img = document.createElement('img');
      img.src = p.image;
      img.alt = p.name;
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);

      // Keep gallery ultra-calm: show ONLY Best Seller badge (strictly decals & banners)
      if (p.tag === 'Best Seller') {
        const tag = document.createElement('span');
        tag.className = 'shop-card-tag';
        tag.textContent = 'Best Seller';
        media.appendChild(tag);
      }

      const info = document.createElement('div');
      info.className = 'shop-card-info';

      const title = document.createElement('h3');
      title.className = 'shop-card-title';
      appendHighlighted(title, p.name, q);

      const sub = document.createElement('p');
      sub.className = 'shop-card-sub' + (p.fromPrice ? '' : ' is-quote');
      const specText = document.createElement('span');
      specText.className = 'spec-text';
      specText.textContent = p.fromPrice || 'Custom quote';
      const hoverCta = document.createElement('span');
      hoverCta.className = 'hover-cta';
      hoverCta.textContent = p.type === 'custom_quote' ? 'Describe job →' : 'Select specs →';
      sub.append(specText, hoverCta);

      info.append(title, sub);
      card.append(media, info);
      els.grid.appendChild(card);
    });
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function money(n) {
    return '$' + Number(n).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function computeEstimate(p, state, clampedW, clampedH) {
    const est = p.estimate;
    const qty = Math.max(1, parseInt(state.qty, 10) || 1);

    if (!est || est.mode === 'quote') {
      return {
        mode: 'quote',
        amount: null,
        unit: null,
        baseFee: 0,
        isApprox: false,
        warn: false,
        eyebrow: 'Custom Project',
        badge: '2-Hour Quote',
        label: 'Custom Quote',
        meta: est?.note || 'Fast written quote within 2 hours (9am–5pm ET).',
        urgency: 'Share your size & qty — no payment needed to request today.'
      };
    }

    if (est.mode === 'sqft') {
      const w = clampedW;
      const h = clampedH;
      const rawSqFt = (w * h) / 144;
      const minSqFt = Number(est.minSqFt || 1);
      const billableSqFt = Math.max(minSqFt, rawSqFt);
      const selectedRateVal = est.rateField ? state.selections[est.rateField] : '';
      const rate = (est.rateMap && Object.prototype.hasOwnProperty.call(est.rateMap, selectedRateVal))
        ? Number(est.rateMap[selectedRateVal])
        : Number(est.defaultRate || 0);
      let unit = Math.max(billableSqFt * rate, Number(est.minSubtotal || 0));
      const appliedMods = [];

      (est.modifiers || []).forEach(mod => {
        const val = state.selections[mod.field] || '';
        const hit = mod.matchEquals
          ? val === mod.matchEquals
          : (mod.matchIncludes ? val.includes(mod.matchIncludes) : false);
        if (!hit) return;
        if (mod.multiplier) unit *= Number(mod.multiplier);
        if (mod.addPerSqFt) unit += billableSqFt * Number(mod.addPerSqFt);
        if (mod.label) appliedMods.push(mod.label);
      });

      unit = round2(unit);
      const baseFee = Number(est.baseFee || 0);
      const amount = round2(unit * qty + baseFee);
      const metaParts = [`${round2(billableSqFt)} sq ft${rawSqFt < minSqFt ? ' min' : ''}`];
      if (appliedMods.length) metaParts.push(appliedMods.join(', '));
      if (qty > 1) {
        metaParts.push(`${money(unit)}/ea × ${qty}${baseFee ? ` + ${money(baseFee)} handling` : ''}`);
      } else if (baseFee) {
        metaParts.push(`Incl. ${money(baseFee)} studio setup`);
      }
      if (est.note) metaParts.push(est.note);

      return {
        mode: 'sqft',
        amount,
        unit,
        baseFee,
        isApprox: false,
        warn: false,
        eyebrow: 'Estimated Price Today',
        badge: 'Direct Studio Rate',
        label: money(amount),
        meta: metaParts.join(' · '),
        urgency: 'No payment yet — submit today to lock in this estimate before materials adjust.'
      };
    }

    if (est.mode === 'sheet') {
      const w = clampedW;
      const h = clampedH;
      const maxW = Number(est.sheetMaxW || 48);
      const maxH = Number(est.sheetMaxH || 96);
      const fits = (w <= maxW && h <= maxH) || (w <= maxH && h <= maxW);
      const unit = round2(Number(est.sheetPrice || 0));
      const baseFee = Number(est.baseFee || 0);
      const amount = round2(unit * qty + baseFee);
      const sheetLabel = est.sheetLabel || `${maxW}" × ${maxH}" full sheet`;

      if (fits) {
        const prefix = qty > 1
          ? `${money(unit)}/sheet × ${qty}${baseFee ? ` + ${money(baseFee)} handling` : ''}`
          : `1 × ${sheetLabel} (${money(unit)}${baseFee ? ` + ${money(baseFee)} setup` : ''})`;
        return {
          mode: 'sheet',
          amount,
          unit,
          baseFee,
          isApprox: false,
          warn: false,
          eyebrow: 'Estimated Price Today',
          badge: 'Full Sheet Rate',
          label: money(amount),
          meta: est.note ? `${prefix} · ${est.note}` : prefix,
          urgency: 'No payment yet — submit today to lock in this sheet rate & confirm cut nesting.'
        };
      }

      return {
        mode: 'sheet',
        amount,
        unit,
        baseFee,
        isApprox: true,
        warn: true,
        eyebrow: 'Starting Estimate Today',
        badge: 'Confirm Sheet Count',
        label: `From ${money(amount)}`,
        meta: `Exceeds ${sheetLabel} — check Oversized or confirm exact multi-sheet count on quote. Base shown per ${maxW}" × ${maxH}" sheet.`,
        urgency: 'No payment yet — submit specs today for exact multi-sheet pricing & freight.'
      };
    }

    if (est.mode === 'variant') {
      const selVal = est.unitField ? state.selections[est.unitField] : '';
      const hasPrice = est.priceMap && Object.prototype.hasOwnProperty.call(est.priceMap, selVal);
      const anyCustomSize = est.unpricedFallback && Object.values(state.selections).some(v => /custom size/i.test(v || ''));

      if (est.unpricedFallback && (!hasPrice || anyCustomSize)) {
        return {
          mode: 'quote',
          amount: null,
          unit: null,
          baseFee: 0,
          isApprox: false,
          warn: false,
          eyebrow: 'Custom Option',
          badge: '2-Hour Quote',
          label: 'Custom Quote',
          meta: est.note || 'Custom configuration — we will confirm exact pricing within 2 hours.',
          urgency: 'No payment yet — submit specs today and we will lock in your best rate.'
        };
      }

      const unit = round2(hasPrice ? Number(est.priceMap[selVal]) : Number(est.defaultPrice || 0));
      const baseFee = Number(est.baseFee || 0);
      const amount = round2(unit * qty + baseFee);
      const metaParts = [];
      if (qty > 1) {
        metaParts.push(`${money(unit)}/ea × ${qty}${baseFee ? ` + ${money(baseFee)} handling` : ''}`);
      } else if (baseFee) {
        metaParts.push(`Incl. ${money(baseFee)} studio setup`);
      }
      if (est.note) metaParts.push(est.note);

      return {
        mode: 'variant',
        amount,
        unit,
        baseFee,
        isApprox: false,
        warn: false,
        eyebrow: 'Estimated Price Today',
        badge: 'Direct Studio Rate',
        label: money(amount),
        meta: metaParts.join(' · '),
        urgency: 'No payment yet — submit today to lock in this estimate before materials adjust.'
      };
    }

    if (est.mode === 'starting') {
      const unit = round2(Number(est.packPrice || 0));
      const amount = round2(unit * qty);
      const meta = qty > 1
        ? `${qty} × ${est.packLabel || 'starting pack'} (${money(unit)}/pack) · Final qty, stock & shipping confirmed on quote.`
        : (est.note || 'Starting pack estimate — final qty, stock & shipping confirmed on quote.');
      return {
        mode: 'starting',
        amount,
        unit,
        baseFee: 0,
        isApprox: true,
        warn: false,
        eyebrow: 'Estimated Price Today',
        badge: 'Starting Pack Est.',
        label: `~${money(amount)}`,
        meta,
        urgency: 'No payment yet — submit today to lock in this rate and confirm bulk breaks.'
      };
    }

    return {
      mode: 'quote',
      amount: null,
      unit: null,
      baseFee: 0,
      isApprox: false,
      warn: false,
      eyebrow: 'Custom Project',
      badge: '2-Hour Quote',
      label: 'Custom Quote',
      meta: 'Fast written quote within 2 hours (9am–5pm ET).',
      urgency: 'No payment yet — submit today to lock in pricing.'
    };
  }

  function formatDimensions(w, h) {
    const wf = Math.round((w / 12) * 10) / 10;
    const hf = Math.round((h / 12) * 10) / 10;
    const sqft = Math.round(((w * h) / 144) * 100) / 100;
    return `${w}" × ${h}" (${wf} ft × ${hf} ft · ${sqft} sq ft)`;
  }

  function openConfigurator(p, prefillNote = '') {
    activeProduct = p;
    els.modalImg.src = p.image;
    els.modalImg.alt = p.name;
    els.modalCat.textContent = [
      getCategoryLabel(p.category),
      p.fromPrice || 'Custom quote',
      p.shippingType === 'freight' ? 'Freight Quoted Separately' : ''
    ].filter(Boolean).join(' · ');
    els.modalTitle.textContent = p.name;
    els.modalDesc.textContent = p.fromNote ? `${p.short} ${p.fromNote}` : p.short;
    els.modalFields.innerHTML = '';

    const state = {
      w: p.defaultW || 24,
      h: p.defaultH || 36,
      customSizeText: '',
      qty: 1,
      selections: {}
    };
    (p.fields || []).forEach(f => {
      state.selections[f.id] = f.choices[0] || '';
    });

    let dimReadout = null;
    let lastEstKey = '';

    const refreshSummary = () => {
      const parts = [];
      let clampedW = p.defaultW || 24;
      let clampedH = p.defaultH || 36;

      if (p.type === 'custom_size') {
        const minW = p.minW || 1;
        const minH = p.minH || 1;
        const isSheet = p.estimate?.mode === 'sheet';
        const maxW = isSheet ? 1800 : (p.maxW || 1800);
        const maxH = isSheet ? 7200 : (p.maxH || 7200);
        clampedW = Math.max(minW, Math.min(maxW, Number(state.w) || p.defaultW || 24));
        clampedH = Math.max(minH, Math.min(maxH, Number(state.h) || p.defaultH || 36));
        const dimStr = formatDimensions(clampedW, clampedH);
        parts.push(dimStr);
        if (dimReadout) dimReadout.textContent = `Selected Size: ${dimStr}`;
      } else if (p.type === 'custom_quote' && state.customSizeText.trim()) {
        parts.push(`Size: ${state.customSizeText.trim()}`);
      }

      (p.fields || []).forEach(f => {
        if (state.selections[f.id]) parts.push(state.selections[f.id]);
      });

      const qty = Math.max(1, parseInt(state.qty, 10) || 1);
      currentQty = qty;
      currentSummaryText = parts.join(' · ');
      els.modalSpecSummary.textContent = `${qty} pc(s) — ${currentSummaryText || 'Standard configuration'}`;

      const est = computeEstimate(p, state, clampedW, clampedH);
      currentEstimate = est;
      const isCustom = est.amount === null;

      if (els.modalEstEyebrow) els.modalEstEyebrow.textContent = est.eyebrow;
      if (els.modalEstBadge) {
        els.modalEstBadge.textContent = est.badge;
        els.modalEstBadge.classList.toggle('is-custom', isCustom);
      }
      if (els.modalEstPrice) {
        els.modalEstPrice.textContent = est.label;
        els.modalEstPrice.classList.toggle('is-custom', isCustom);
      }
      if (els.modalEstUsd) els.modalEstUsd.style.display = isCustom ? 'none' : 'inline';
      if (els.modalEstMeta) {
        els.modalEstMeta.textContent = est.meta;
        els.modalEstMeta.classList.toggle('is-warn', Boolean(est.warn));
      }
      if (els.modalEstUrgency) els.modalEstUrgency.textContent = est.urgency;

      if (els.modalQuoteNowBtn) {
        els.modalQuoteNowBtn.textContent = isCustom ? 'Request Quote Today →' : 'Lock In This Price Today →';
      }
      if (els.modalAddKeepBtn) {
        els.modalAddKeepBtn.textContent = isCustom ? '+ Add & Keep Browsing' : '+ Save Estimate & Keep Browsing';
      }

      const estKey = `${est.label}|${est.warn}`;
      if (lastEstKey && estKey !== lastEstKey && els.modalEstimateBox) {
        els.modalEstimateBox.classList.remove('is-bump');
        void els.modalEstimateBox.offsetWidth;
        els.modalEstimateBox.classList.add('is-bump');
        clearTimeout(refreshSummary._bumpTimer);
        refreshSummary._bumpTimer = setTimeout(() => {
          els.modalEstimateBox?.classList.remove('is-bump');
        }, 220);
      }
      lastEstKey = estKey;
    };

    if (p.type === 'custom_size') {
      const sizeGroup = document.createElement('div');
      sizeGroup.className = 'cfg-group';
      const row = document.createElement('div');
      row.className = 'cfg-row';

      const isSheetProduct = p.estimate?.mode === 'sheet';
      const wWrap = document.createElement('div');
      wWrap.className = 'cfg-group';
      const wLbl = document.createElement('label');
      wLbl.className = 'cfg-label';
      wLbl.htmlFor = 'cfgW';
      wLbl.textContent = isSheetProduct
        ? `Width (in · ${p.maxW || 48}" sheet)`
        : `Width (in · ${p.minW || 1}–${p.maxW || 1800})`;
      const wIn = document.createElement('input');
      wIn.id = 'cfgW';
      wIn.type = 'number';
      wIn.min = String(p.minW || 1);
      wIn.max = String(isSheetProduct ? 1800 : (p.maxW || 1800));
      wIn.step = 'any';
      wIn.value = String(state.w);
      wIn.className = 'cfg-control';
      wIn.addEventListener('input', () => { state.w = wIn.value; refreshSummary(); });
      wWrap.append(wLbl, wIn);

      const hWrap = document.createElement('div');
      hWrap.className = 'cfg-group';
      const hLbl = document.createElement('label');
      hLbl.className = 'cfg-label';
      hLbl.htmlFor = 'cfgH';
      hLbl.textContent = isSheetProduct
        ? `Height (in · ${p.maxH || 96}" sheet)`
        : `Height (in · ${p.minH || 1}–${p.maxH || 7200})`;
      const hIn = document.createElement('input');
      hIn.id = 'cfgH';
      hIn.type = 'number';
      hIn.min = String(p.minH || 1);
      hIn.max = String(isSheetProduct ? 7200 : (p.maxH || 7200));
      hIn.step = 'any';
      hIn.value = String(state.h);
      hIn.className = 'cfg-control';
      hIn.addEventListener('input', () => { state.h = hIn.value; refreshSummary(); });
      hWrap.append(hLbl, hIn);

      row.append(wWrap, hWrap);
      sizeGroup.appendChild(row);

      dimReadout = document.createElement('div');
      dimReadout.className = 'dim-readout';
      sizeGroup.appendChild(dimReadout);

      if (p.presets?.length) {
        const presetRow = document.createElement('div');
        presetRow.className = 'preset-row';
        p.presets.forEach(([pw, ph]) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'preset-chip';
          chip.textContent = `${pw}" × ${ph}"`;
          chip.addEventListener('click', () => {
            state.w = pw; state.h = ph;
            wIn.value = String(pw); hIn.value = String(ph);
            refreshSummary();
          });
          presetRow.appendChild(chip);
        });
        sizeGroup.appendChild(presetRow);
      }
      els.modalFields.appendChild(sizeGroup);
    } else if (p.type === 'custom_quote') {
      const dimGroup = document.createElement('div');
      dimGroup.className = 'cfg-group';
      const dimLbl = document.createElement('label');
      dimLbl.className = 'cfg-label';
      dimLbl.htmlFor = 'cfgCustomDim';
      dimLbl.textContent = 'Approximate Size / Dimensions (Optional)';
      const dimIn = document.createElement('input');
      dimIn.id = 'cfgCustomDim';
      dimIn.type = 'text';
      dimIn.className = 'cfg-control';
      dimIn.placeholder = 'e.g., 10 ft wide storefront sign, or 36" × 24" die-cut logo';
      dimIn.addEventListener('input', () => { state.customSizeText = dimIn.value; refreshSummary(); });
      dimGroup.append(dimLbl, dimIn);
      els.modalFields.appendChild(dimGroup);
    }

    (p.fields || []).forEach((f, idx) => {
      const fGroup = document.createElement('div');
      fGroup.className = 'cfg-group';
      const fLbl = document.createElement('label');
      fLbl.className = 'cfg-label';
      const fid = `cfgField_${idx}`;
      fLbl.htmlFor = fid;
      fLbl.textContent = f.label;
      const sel = document.createElement('select');
      sel.id = fid;
      sel.className = 'cfg-control';
      f.choices.forEach(choice => {
        const opt = document.createElement('option');
        opt.value = choice;
        opt.textContent = choice;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', () => {
        state.selections[f.id] = sel.value;
        refreshSummary();
      });
      fGroup.append(fLbl, sel);
      els.modalFields.appendChild(fGroup);
    });

    const qtyGroup = document.createElement('div');
    qtyGroup.className = 'cfg-group';
    const qtyLbl = document.createElement('label');
    qtyLbl.className = 'cfg-label';
    qtyLbl.htmlFor = 'cfgQty';
    qtyLbl.textContent = 'Quantity / Sets';
    const qtyIn = document.createElement('input');
    qtyIn.id = 'cfgQty';
    qtyIn.type = 'number';
    qtyIn.min = '1';
    qtyIn.max = '5000';
    qtyIn.value = '1';
    qtyIn.className = 'cfg-control';
    qtyIn.addEventListener('input', () => {
      state.qty = Math.max(1, Math.min(5000, parseInt(qtyIn.value, 10) || 1));
      refreshSummary();
    });
    qtyGroup.append(qtyLbl, qtyIn);
    els.modalFields.appendChild(qtyGroup);

    const noteGroup = document.createElement('div');
    noteGroup.className = 'cfg-group';
    const noteLbl = document.createElement('label');
    noteLbl.className = 'cfg-label';
    noteLbl.htmlFor = 'cfgNote';
    noteLbl.textContent = p.nestingNote ? 'Extra Cut Sizes / Nesting Notes (Optional)' : 'Item Notes / Special Requests (Optional)';
    const noteIn = document.createElement('input');
    noteIn.id = 'cfgNote';
    noteIn.type = 'text';
    noteIn.placeholder = p.noteHint || 'e.g., deadline, Pantone color match, special cutting';
    if (prefillNote) noteIn.value = prefillNote;
    noteIn.className = 'cfg-control';
    noteGroup.append(noteLbl, noteIn);
    els.modalFields.appendChild(noteGroup);

    const callouts = [p.sizeNote, p.nestingNote].filter(Boolean);
    if (p.shippingType === 'freight') {
      callouts.push('Rigid/oversized sheets ship via quoted freight carrier — delivery cost is included clearly in your estimate.');
    }
    if (callouts.length) {
      const hint = document.createElement('div');
      hint.className = 'checkout-note';
      hint.textContent = callouts.join(' ');
      els.modalFields.appendChild(hint);
    }

    refreshSummary();
    els.modalBackdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeConfigurator() {
    els.modalBackdrop.classList.remove('open');
    document.body.style.overflow = '';
    activeProduct = null;
    currentEstimate = null;
  }

  function addItemFromModal(openDrawerAfter) {
    if (!activeProduct) return;
    const productName = activeProduct.name;
    const productId = activeProduct.id;
    const shippingType = activeProduct.shippingType || 'parcel';
    const spec = currentSummaryText;
    const qty = Math.max(1, currentQty || 1);
    const note = (document.getElementById('cfgNote')?.value || '').trim();
    const estSnap = currentEstimate || {
      mode: 'quote',
      amount: null,
      unit: null,
      baseFee: 0,
      isApprox: false,
      warn: false,
      label: 'Custom Quote'
    };

    quoteList.push({
      uid: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      productId,
      name: productName,
      spec,
      note,
      qty,
      shippingType,
      estMode: estSnap.mode,
      estUnit: estSnap.unit,
      estBaseFee: estSnap.baseFee,
      estAmount: estSnap.amount,
      estIsApprox: Boolean(estSnap.isApprox),
      estWarn: Boolean(estSnap.warn),
      estLabel: estSnap.label
    });

    saveList();
    closeConfigurator();
    renderList();

    if (openDrawerAfter) {
      showToast(estSnap.amount !== null
        ? `Locked ${estSnap.label} est. — submit below to confirm today`
        : `Added ${productName} — finish below to request your quote`);
      openDrawer();
    } else {
      showToast(`Saved ${productName} (${quoteList.length} in Quote List)`);
    }
  }

  function updateBadges() {
    const count = quoteList.length;
    els.cartBadges.forEach(b => { b.textContent = String(count); });
    if (els.quoteListBtn) {
      els.quoteListBtn.classList.toggle('has-items', count > 0);
    }
  }

  function updateItemQty(uid, delta) {
    const item = quoteList.find(i => i.uid === uid);
    if (!item) return;
    item.qty = Math.max(1, Math.min(5000, item.qty + delta));
    if (typeof item.estUnit === 'number' && Number.isFinite(item.estUnit)) {
      item.estAmount = round2(item.estUnit * item.qty + Number(item.estBaseFee || 0));
      const prefix = item.estWarn ? 'From ' : (item.estMode === 'starting' ? '~' : '');
      item.estLabel = `${prefix}${money(item.estAmount)}`;
    }
    saveList();
    renderList();
  }

  function removeItem(uid) {
    quoteList = quoteList.filter(i => i.uid !== uid);
    saveList();
    renderList();
  }

  function summarizeListEstimate() {
    let pricedTotal = 0;
    let pricedCount = 0;
    let customCount = 0;
    let hasApprox = false;
    quoteList.forEach(item => {
      if (typeof item.estAmount === 'number' && Number.isFinite(item.estAmount)) {
        pricedTotal += item.estAmount;
        pricedCount++;
        if (item.estIsApprox || item.estWarn) hasApprox = true;
      } else {
        customCount++;
      }
    });
    return {
      pricedTotal: round2(pricedTotal),
      pricedCount,
      customCount,
      hasApprox
    };
  }

  function renderList() {
    const hasFreight = quoteList.some(i => i.shippingType === 'freight');
    const summary = summarizeListEstimate();

    if (!quoteList.length) {
      if (els.cartSummaryLabel) els.cartSummaryLabel.textContent = 'QUOTE LIST';
      els.cartSummary.textContent = '0 items';
      if (els.cartEstNote) els.cartEstNote.style.display = 'none';
      els.submitBtn.textContent = 'Lock In Estimate Today →';
    } else if (summary.pricedCount && summary.customCount) {
      if (els.cartSummaryLabel) {
        els.cartSummaryLabel.textContent = `EST. TOTAL (${summary.pricedCount} PRICED + ${summary.customCount} QUOTE)`;
      }
      els.cartSummary.textContent = `${money(summary.pricedTotal)}+`;
      if (els.cartEstNote) els.cartEstNote.style.display = 'block';
      els.submitBtn.textContent = 'Lock In Estimate Today →';
    } else if (summary.pricedCount) {
      if (els.cartSummaryLabel) {
        els.cartSummaryLabel.textContent = `EST. TOTAL (${quoteList.length} ITEM${quoteList.length === 1 ? '' : 'S'})`;
      }
      els.cartSummary.textContent = `${summary.hasApprox ? '~' : ''}${money(summary.pricedTotal)}`;
      if (els.cartEstNote) els.cartEstNote.style.display = 'block';
      els.submitBtn.textContent = 'Lock In Estimate Today →';
    } else {
      if (els.cartSummaryLabel) els.cartSummaryLabel.textContent = 'QUOTE LIST';
      els.cartSummary.textContent = `${quoteList.length} item${quoteList.length === 1 ? '' : 's'} · Custom Quote`;
      if (els.cartEstNote) els.cartEstNote.style.display = 'none';
      els.submitBtn.textContent = 'Send Quote Request →';
    }

    if (els.freightWarning) {
      els.freightWarning.style.display = hasFreight ? 'block' : 'none';
    }

    els.cartItems.innerHTML = '';

    if (!quoteList.length) {
      const empty = document.createElement('p');
      empty.style.fontSize = '0.88rem';
      empty.style.color = '#86868b';
      empty.textContent = 'Your quote list is empty. Click any product to see your live estimate and pick exact sizes, materials, and finishing.';
      els.cartItems.appendChild(empty);
      els.quoteForm.style.display = 'none';
      els.submitBtn.disabled = true;
      return;
    }

    els.quoteForm.style.display = 'flex';
    els.submitBtn.disabled = false;

    quoteList.forEach(item => {
      const card = document.createElement('div');
      card.className = 'cart-item';

      const top = document.createElement('div');
      top.className = 'cart-item-top';
      const name = document.createElement('span');
      name.className = 'cart-item-name';
      name.textContent = item.name;

      const tags = document.createElement('div');
      tags.className = 'cart-item-tags';
      const hasEst = typeof item.estAmount === 'number' && Number.isFinite(item.estAmount);
      const priceTag = document.createElement('span');
      priceTag.className = 'cart-item-price' + (hasEst ? '' : ' is-custom');
      priceTag.textContent = hasEst ? (item.estLabel || money(item.estAmount)) : 'Custom quote';
      const qtyTag = document.createElement('span');
      qtyTag.className = 'cart-item-qty-tag';
      qtyTag.textContent = `Qty × ${item.qty}`;
      tags.append(priceTag, qtyTag);
      top.append(name, tags);

      const spec = document.createElement('div');
      spec.className = 'cart-item-spec';
      spec.textContent = (item.spec || 'Standard specs') + (item.note ? ` · Note: ${item.note}` : '');

      const actions = document.createElement('div');
      actions.className = 'cart-item-actions';

      const qtyBox = document.createElement('div');
      qtyBox.className = 'qty-mini';
      const minus = document.createElement('button');
      minus.type = 'button';
      minus.textContent = '−';
      minus.setAttribute('aria-label', 'Decrease quantity');
      minus.addEventListener('click', () => updateItemQty(item.uid, -1));
      const qtyTxt = document.createElement('span');
      qtyTxt.textContent = String(item.qty);
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.textContent = '+';
      plus.setAttribute('aria-label', 'Increase quantity');
      plus.addEventListener('click', () => updateItemQty(item.uid, 1));
      qtyBox.append(minus, qtyTxt, plus);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'cart-remove';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => removeItem(item.uid));

      actions.append(qtyBox, remove);
      card.append(top, spec, actions);
      els.cartItems.appendChild(card);
    });
  }

  function openDrawer() {
    renderList();
    els.drawerBackdrop.classList.add('open');
    els.toast?.classList.add('in-drawer');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    els.drawerBackdrop.classList.remove('open');
    els.toast?.classList.remove('in-drawer');
    document.body.style.overflow = '';
  }

  async function submitQuoteRequest(e) {
    e.preventDefault();
    if (!quoteList.length) return;

    const hasFreight = quoteList.some(i => i.shippingType === 'freight');
    const summary = summarizeListEstimate();
    const lines = quoteList.map((item, idx) => {
      const estText = (typeof item.estAmount === 'number' && Number.isFinite(item.estAmount))
        ? (item.estLabel || money(item.estAmount))
        : 'Custom Quote';
      return `${idx + 1}. ${item.name} — Qty: ${item.qty}\n   Est. Price Shown Today: ${estText}\n   Specs: ${item.spec || 'Standard'}${item.note ? `\n   Item Notes: ${item.note}` : ''}`;
    }).join('\n\n');

    const estLine = summary.pricedCount
      ? `Estimated Subtotal (excl. shipping/freight & tax): ${summary.hasApprox ? '~' : ''}${money(summary.pricedTotal)}${summary.customCount ? ` + ${summary.customCount} custom quote item(s)` : ''}`
      : 'Estimated Subtotal: Custom Quote (pending review)';

    const name = document.getElementById('ordName').value.trim();
    const email = document.getElementById('ordEmail').value.trim();
    const phone = document.getElementById('ordPhone').value.trim();
    const address = document.getElementById('ordAddress').value.trim();
    const artwork = document.getElementById('ordArtwork').value;
    const nycInstall = document.getElementById('ordNycInstall').checked;
    const extraNotes = document.getElementById('ordNotes').value.trim();

    const message = [
      `PRICE-LOCK QUOTE REQUEST (${quoteList.length} item${quoteList.length === 1 ? '' : 's'})`,
      estLine,
      hasFreight ? 'Shipping Note: Includes rigid/oversized sheet(s) — quote freight carrier.' : 'Shipping Note: Standard parcel delivery.',
      `NYC Installation Requested: ${nycInstall ? 'YES (quote separately)' : 'No'}`,
      `Artwork Status: ${artwork}`,
      `Delivery Address: ${address || '(not provided)'}`,
      '',
      'REQUESTED ITEMS & SPECS:',
      lines,
      extraNotes ? `\nAdditional Notes:\n${extraNotes}` : ''
    ].join('\n');

    const originalLabel = els.submitBtn.textContent;
    els.submitBtn.textContent = 'Sending Request...';
    els.submitBtn.disabled = true;

    try {
      const res = await fetch(QUOTE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service: `Catalog Quote Request (${quoteList.length} item${quoteList.length === 1 ? '' : 's'})`,
          name,
          email,
          phone,
          message
        })
      });
      if (res.ok) {
        quoteList = [];
        saveList();
        window.location.href = 'thank-you.html';
      } else {
        alert('Could not send your quote request right now. Please try again or email info@cheaperbrothers.com.');
      }
    } catch {
      alert('Network error. Please check your connection and try again.');
    } finally {
      els.submitBtn.textContent = originalLabel;
      els.submitBtn.disabled = false;
    }
  }

  function bindEvents() {
    els.heroSearch?.addEventListener('input', (e) => {
      setQuery(e.target.value, { showPopup: true });
    });
    els.heroSearch?.addEventListener('focus', () => {
      if (searchQuery.trim()) renderSearchPopup();
    });
    els.heroSearch?.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && !els.searchPopup.hidden && popupMatches.length) {
        e.preventDefault();
        popupActiveIdx = (popupActiveIdx + 1) % popupMatches.length;
        updatePopupActive();
      } else if (e.key === 'ArrowUp' && !els.searchPopup.hidden && popupMatches.length) {
        e.preventDefault();
        popupActiveIdx = (popupActiveIdx - 1 + popupMatches.length) % popupMatches.length;
        updatePopupActive();
      } else if (e.key === 'Enter') {
        if (!els.searchPopup.hidden && popupActiveIdx >= 0 && popupMatches[popupActiveIdx]) {
          e.preventDefault();
          const chosen = popupMatches[popupActiveIdx];
          hideSearchPopup();
          openConfigurator(chosen);
        } else {
          hideSearchPopup();
          els.catalogSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } else if (e.key === 'Escape') {
        hideSearchPopup();
      }
    });
    els.heroSearchClear?.addEventListener('click', () => {
      setQuery('', { showPopup: false });
      hideSearchPopup();
      els.heroSearch?.focus();
    });
    els.clearSearchInline?.addEventListener('click', () => {
      setQuery('', { showPopup: false });
      hideSearchPopup();
    });

    document.addEventListener('click', (e) => {
      if (els.heroSearchWrap && !els.heroSearchWrap.contains(e.target)) {
        hideSearchPopup();
      }
    });

    els.modalClose.addEventListener('click', closeConfigurator);
    els.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === els.modalBackdrop) closeConfigurator();
    });
    els.modalQuoteNowBtn.addEventListener('click', () => addItemFromModal(true));
    els.modalAddKeepBtn.addEventListener('click', () => addItemFromModal(false));

    els.openCartBtns.forEach(btn => btn.addEventListener('click', openDrawer));
    els.drawerClose.addEventListener('click', closeDrawer);
    els.drawerBackdrop.addEventListener('click', (e) => {
      if (e.target === els.drawerBackdrop) closeDrawer();
    });
    els.quoteForm.addEventListener('submit', submitQuoteRequest);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (els.modalBackdrop.classList.contains('open')) closeConfigurator();
        else if (els.drawerBackdrop.classList.contains('open')) closeDrawer();
        else if (!els.searchPopup.hidden) hideSearchPopup();
      }
    });
  }

  async function init() {
    updateBadges();
    bindEvents();
    try {
      const res = await fetch('data/shop-catalog.json?v=10');
      if (!res.ok) throw new Error('Catalog load failed');
      catalog = await res.json();
      const params = new URLSearchParams(window.location.search);
      const paramCat = (params.get('category') || '').toLowerCase();
      if (catalog.categories.some(c => c.id === paramCat)) activeCategory = paramCat;
      const paramQ = params.get('q') || '';
      if (paramQ) {
        setQuery(paramQ, { showPopup: false });
      } else {
        renderTabs();
        renderGrid();
      }
    } catch {
      els.resultsCount.textContent = 'Unavailable';
      els.grid.innerHTML = '<div class="empty-state">Unable to load products right now. Please refresh or call (917) 860-6506.</div>';
    }
  }

  init();
})();
