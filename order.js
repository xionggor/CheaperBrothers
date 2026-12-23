/* Cheaper Brothers — Spec-Gathering Quote Request Catalog Engine */
(() => {
  'use strict';

  const QUOTE_ENDPOINT = 'https://cheaper-quotes.cheaperbrothersnyc.workers.dev';
  const QUOTE_LIST_KEY = 'cb_quote_list_v1';

  let catalog = null;
  let activeCategory = 'all';
  let searchQuery = '';
  let activeProduct = null;
  let currentSummaryText = '';
  let currentQty = 1;
  let popupActiveIdx = -1;
  let popupMatches = [];
  let quoteList = loadList();

  const els = {
    catTabs: document.getElementById('catTabs'),
    heroSearchWrap: document.getElementById('heroSearchWrap'),
    heroSearch: document.getElementById('heroSearch'),
    heroSearchClear: document.getElementById('heroSearchClear'),
    heroSearchBtn: document.getElementById('heroSearchBtn'),
    searchPopup: document.getElementById('searchPopup'),
    quickChips: document.querySelectorAll('.quick-chip'),
    searchInput: document.getElementById('shopSearch'),
    clearSearchInline: document.getElementById('clearSearchInline'),
    catalogSection: document.getElementById('catalogSection'),
    resultsCount: document.getElementById('resultsCount'),
    grid: document.getElementById('catalogGrid'),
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
    modalSpecSummary: document.getElementById('cfgSpecSummary'),
    modalQuoteNowBtn: document.getElementById('cfgQuoteNowBtn'),
    modalAddKeepBtn: document.getElementById('cfgAddKeepBtn'),
    // Drawer
    drawerBackdrop: document.getElementById('cartBackdrop'),
    drawerClose: document.getElementById('cartClose'),
    freightWarning: document.getElementById('freightWarning'),
    cartItems: document.getElementById('cartItems'),
    cartSummary: document.getElementById('cartSummary'),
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

    // Every whitespace token must match either normalized text or compacted text (handles "tshirt", "trifold", "rollup", etc.)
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
    if (els.searchInput && els.searchInput.value !== next) els.searchInput.value = next;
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
      ? `${popupMatches.length} matching product${popupMatches.length === 1 ? '' : 's'} for "${q}"`
      : `No exact matches for "${q}"`;
    const escHint = document.createElement('span');
    escHint.textContent = 'ESC to close';
    header.append(countSpan, escHint);
    els.searchPopup.appendChild(header);

    if (!popupMatches.length) {
      const empty = document.createElement('div');
      empty.className = 'search-popup-empty';
      empty.textContent = 'We can still make it! Try a broader keyword (like "sign", "vinyl", "card", "box", "shirt") or send us a custom request.';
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
        meta.textContent = `${getCategoryLabel(p.category)} · ${p.specTag || 'Custom Specs'}`;
        info.append(name, meta);

        const cta = document.createElement('span');
        cta.className = 'search-popup-cta';
        cta.textContent = 'Select Specs →';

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
      footer.textContent = `Show all ${popupMatches.length} matching product${popupMatches.length === 1 ? '' : 's'} in grid ↓`;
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
      const count = cat.id === 'all'
        ? catalog.products.length
        : catalog.products.filter(p => p.category === cat.id).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = isSearching ? cat.id === 'all' : cat.id === activeCategory;
      btn.className = 'cat-tab' + (isActive ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(isActive));
      btn.textContent = `${cat.label} (${count})`;
      btn.addEventListener('click', () => {
        activeCategory = cat.id;
        // Switching to a category clears active keyword search so the user sees the category cleanly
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
    if (q) {
      // Cross-category keyword search so users never miss a product because another tab was selected
      return getSearchMatches(q);
    }
    return catalog.products.filter(p => activeCategory === 'all' || p.category === activeCategory);
  }

  function renderGrid() {
    const q = searchQuery.trim();
    const items = filteredProducts();
    els.resultsCount.textContent = q
      ? `SHOWING ${items.length} MATCH${items.length === 1 ? '' : 'ES'} FOR "${q.toUpperCase()}" ACROSS ${catalog.products.length} PRODUCTS`
      : `SHOWING ${items.length} OF ${catalog.products.length} PRODUCTS`;
    els.grid.innerHTML = '';

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const msg = document.createElement('p');
      msg.textContent = `No products matched "${q}". Try a shorter keyword or send us a custom print request.`;
      const actions = document.createElement('div');
      actions.className = 'empty-actions';

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'shop-card-btn';
      clearBtn.textContent = 'Show All 54 Products';
      clearBtn.addEventListener('click', () => {
        activeCategory = 'all';
        setQuery('', { showPopup: false });
        hideSearchPopup();
      });

      const customBtn = document.createElement('button');
      customBtn.type = 'button';
      customBtn.className = 'cfg-secondary-btn';
      customBtn.style.width = 'auto';
      customBtn.textContent = `Request Custom Quote for "${q}" →`;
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

      const media = document.createElement('div');
      media.className = 'shop-card-media';
      const img = document.createElement('img');
      img.src = p.image;
      img.alt = p.name;
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);
      media.addEventListener('click', () => openConfigurator(p));

      if (p.tag) {
        const tag = document.createElement('span');
        tag.className = 'shop-card-tag';
        tag.textContent = p.tag;
        media.appendChild(tag);
      }

      const body = document.createElement('div');
      body.className = 'shop-card-body';

      const cat = document.createElement('span');
      cat.className = 'shop-card-cat';
      cat.textContent = getCategoryLabel(p.category) + (p.shippingType === 'freight' ? ' · Freight Quoted' : '');

      const title = document.createElement('h3');
      title.className = 'shop-card-title';
      appendHighlighted(title, p.name, q);
      title.addEventListener('click', () => openConfigurator(p));

      const desc = document.createElement('p');
      desc.className = 'shop-card-desc';
      desc.textContent = p.short;

      const footer = document.createElement('div');
      footer.className = 'shop-card-footer';

      const spec = document.createElement('span');
      spec.className = 'shop-card-spec';
      spec.textContent = p.specTag || 'Custom Specs';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shop-card-btn';
      btn.textContent = p.type === 'custom_quote' ? 'Describe Job →' : 'Select Specs →';
      btn.addEventListener('click', () => openConfigurator(p));

      footer.append(spec, btn);
      body.append(cat, title, desc, footer);
      card.append(media, body);
      els.grid.appendChild(card);
    });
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
    els.modalCat.textContent = getCategoryLabel(p.category) + (p.shippingType === 'freight' ? ' · Freight Quoted Separately' : '');
    els.modalTitle.textContent = p.name;
    els.modalDesc.textContent = p.short;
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

    const refreshSummary = () => {
      const parts = [];
      if (p.type === 'custom_size') {
        const minW = p.minW || 1;
        const minH = p.minH || 1;
        const maxW = p.maxW || 1800;
        const maxH = p.maxH || 7200;
        const w = Math.max(minW, Math.min(maxW, Number(state.w) || p.defaultW || 24));
        const h = Math.max(minH, Math.min(maxH, Number(state.h) || p.defaultH || 36));
        const dimStr = formatDimensions(w, h);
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
    };

    if (p.type === 'custom_size') {
      const sizeGroup = document.createElement('div');
      sizeGroup.className = 'cfg-group';
      const row = document.createElement('div');
      row.className = 'cfg-row';

      const wWrap = document.createElement('div');
      wWrap.className = 'cfg-group';
      const wLbl = document.createElement('label');
      wLbl.className = 'cfg-label';
      wLbl.htmlFor = 'cfgW';
      wLbl.textContent = `Width (in · ${p.minW || 1}–${p.maxW || 1800})`;
      const wIn = document.createElement('input');
      wIn.id = 'cfgW';
      wIn.type = 'number';
      wIn.min = String(p.minW || 1);
      wIn.max = String(p.maxW || 1800);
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
      hLbl.textContent = `Height (in · ${p.minH || 1}–${p.maxH || 7200})`;
      const hIn = document.createElement('input');
      hIn.id = 'cfgH';
      hIn.type = 'number';
      hIn.min = String(p.minH || 1);
      hIn.max = String(p.maxH || 7200);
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

    // Dynamic spec fields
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

    // Quantity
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

    // Notes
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

    // Informational callouts (size note, nesting note, freight note)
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
  }

  function addItemFromModal(openDrawerAfter) {
    if (!activeProduct) return;
    const productName = activeProduct.name;
    const productId = activeProduct.id;
    const shippingType = activeProduct.shippingType || 'parcel';
    const spec = currentSummaryText;
    const qty = Math.max(1, currentQty || 1);
    const note = (document.getElementById('cfgNote')?.value || '').trim();

    quoteList.push({
      uid: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      productId,
      name: productName,
      spec,
      note,
      qty,
      shippingType
    });

    saveList();
    closeConfigurator();
    renderList();

    if (openDrawerAfter) {
      showToast(`Added ${productName} — finish below to request your quote`);
      openDrawer();
    } else {
      showToast(`Added ${productName} (${quoteList.length} in Quote List)`);
    }
  }

  function updateBadges() {
    const count = quoteList.length;
    els.cartBadges.forEach(b => { b.textContent = String(count); });
  }

  function updateItemQty(uid, delta) {
    const item = quoteList.find(i => i.uid === uid);
    if (!item) return;
    item.qty = Math.max(1, Math.min(5000, item.qty + delta));
    saveList();
    renderList();
  }

  function removeItem(uid) {
    quoteList = quoteList.filter(i => i.uid !== uid);
    saveList();
    renderList();
  }

  function renderList() {
    const hasFreight = quoteList.some(i => i.shippingType === 'freight');
    const totalUnits = quoteList.reduce((sum, i) => sum + (parseInt(i.qty, 10) || 1), 0);

    els.cartSummary.textContent = quoteList.length
      ? `${quoteList.length} item${quoteList.length === 1 ? '' : 's'} · ${totalUnits} unit${totalUnits === 1 ? '' : 's'}`
      : '0 items';

    if (els.freightWarning) {
      els.freightWarning.style.display = hasFreight ? 'block' : 'none';
    }

    els.cartItems.innerHTML = '';

    if (!quoteList.length) {
      const empty = document.createElement('p');
      empty.style.fontSize = '0.88rem';
      empty.style.color = '#86868b';
      empty.textContent = 'Your quote list is empty. Select any product to pick exact sizes, materials, and finishing, then send your specs to us in one click.';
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
      const qtyTag = document.createElement('span');
      qtyTag.className = 'cart-item-qty-tag';
      qtyTag.textContent = `Qty × ${item.qty}`;
      top.append(name, qtyTag);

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
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    els.drawerBackdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  async function submitQuoteRequest(e) {
    e.preventDefault();
    if (!quoteList.length) return;

    const hasFreight = quoteList.some(i => i.shippingType === 'freight');
    const lines = quoteList.map((item, idx) =>
      `${idx + 1}. ${item.name} — Qty: ${item.qty}\n   Specs: ${item.spec || 'Standard'}${item.note ? `\n   Item Notes: ${item.note}` : ''}`
    ).join('\n\n');

    const name = document.getElementById('ordName').value.trim();
    const email = document.getElementById('ordEmail').value.trim();
    const phone = document.getElementById('ordPhone').value.trim();
    const address = document.getElementById('ordAddress').value.trim();
    const artwork = document.getElementById('ordArtwork').value;
    const nycInstall = document.getElementById('ordNycInstall').checked;
    const extraNotes = document.getElementById('ordNotes').value.trim();

    const message = [
      `CATALOG QUOTE REQUEST (${quoteList.length} item${quoteList.length === 1 ? '' : 's'})`,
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
    // Prominent hero search bar + live popup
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
    els.heroSearchBtn?.addEventListener('click', () => {
      hideSearchPopup();
      els.catalogSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    els.quickChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const kw = chip.dataset.keyword || chip.textContent.trim();
        setQuery(kw, { showPopup: true });
        els.heroSearch?.focus();
      });
    });

    // Sync sticky toolbar filter input
    els.searchInput?.addEventListener('input', (e) => {
      setQuery(e.target.value, { showPopup: false });
      hideSearchPopup();
    });
    els.clearSearchInline?.addEventListener('click', () => {
      setQuery('', { showPopup: false });
      hideSearchPopup();
    });

    // Close popup when clicking outside hero search wrapper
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
      const res = await fetch('data/shop-catalog.json?v=4');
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
      els.resultsCount.textContent = 'UNABLE TO LOAD CATALOG';
      els.grid.innerHTML = '<div class="empty-state">Unable to load products right now. Please refresh or call (917) 860-6506.</div>';
    }
  }

  init();
})();
