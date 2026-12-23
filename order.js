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
  let quoteList = loadList();

  const els = {
    catTabs: document.getElementById('catTabs'),
    searchInput: document.getElementById('shopSearch'),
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

  function renderTabs() {
    els.catTabs.innerHTML = '';
    catalog.categories.forEach(cat => {
      const count = cat.id === 'all'
        ? catalog.products.length
        : catalog.products.filter(p => p.category === cat.id).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cat-tab' + (cat.id === activeCategory ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(cat.id === activeCategory));
      btn.textContent = `${cat.label} (${count})`;
      btn.addEventListener('click', () => {
        activeCategory = cat.id;
        renderTabs();
        renderGrid();
      });
      els.catTabs.appendChild(btn);
    });
  }

  function filteredProducts() {
    const q = searchQuery.trim().toLowerCase();
    return catalog.products.filter(p => {
      const catOk = activeCategory === 'all' || p.category === activeCategory;
      if (!catOk) return false;
      if (!q) return true;
      const fieldText = (p.fields || [])
        .map(f => `${f.label} ${(f.choices || []).join(' ')}`)
        .join(' ')
        .toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.short.toLowerCase().includes(q) ||
        (p.specTag || '').toLowerCase().includes(q) ||
        fieldText.includes(q) ||
        getCategoryLabel(p.category).toLowerCase().includes(q)
      );
    });
  }

  function renderGrid() {
    const items = filteredProducts();
    els.resultsCount.textContent = `SHOWING ${items.length} OF ${catalog.products.length} PRODUCTS`;
    els.grid.innerHTML = '';

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No matching products found. Try clearing your search or selecting All Products.';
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
      title.textContent = p.name;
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

  function openConfigurator(p) {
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
    qtyLbl.textContent = 'Quantity';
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
    els.searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderGrid();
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
        if (els.drawerBackdrop.classList.contains('open')) closeDrawer();
      }
    });
  }

  async function init() {
    updateBadges();
    bindEvents();
    try {
      const res = await fetch('data/shop-catalog.json?v=3');
      if (!res.ok) throw new Error('Catalog load failed');
      catalog = await res.json();
      const paramCat = (new URLSearchParams(window.location.search).get('category') || '').toLowerCase();
      if (catalog.categories.some(c => c.id === paramCat)) activeCategory = paramCat;
      renderTabs();
      renderGrid();
    } catch {
      els.resultsCount.textContent = 'UNABLE TO LOAD CATALOG';
      els.grid.innerHTML = '<div class="empty-state">Unable to load products right now. Please refresh or call (917) 860-6506.</div>';
    }
  }

  init();
})();
