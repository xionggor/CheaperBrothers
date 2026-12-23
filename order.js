/* Cheaper Brothers — Interactive Online Order Engine */
(() => {
  'use strict';

  const ORDER_ENDPOINT = 'https://cheaper-quotes.cheaperbrothersnyc.workers.dev';
  const CART_KEY = 'cb_online_order_cart_v2';

  let catalog = null;
  let activeCategory = 'all';
  let searchQuery = '';
  let activeProduct = null;
  let cart = loadCart();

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
    modalMeta: document.getElementById('cfgPriceMeta'),
    modalTotal: document.getElementById('cfgPriceTotal'),
    modalAddBtn: document.getElementById('cfgAddBtn'),
    // Drawer
    drawerBackdrop: document.getElementById('cartBackdrop'),
    drawerClose: document.getElementById('cartClose'),
    shippingMsg: document.getElementById('shippingMsg'),
    shippingFill: document.getElementById('shippingFill'),
    cartItems: document.getElementById('cartItems'),
    cartSubtotal: document.getElementById('cartSubtotal'),
    checkoutForm: document.getElementById('orderCheckoutForm'),
    submitBtn: document.getElementById('submitOrderBtn')
  };

  function money(n) {
    return '$' + Number(n || 0).toLocaleString('en-US', {
      minimumFractionDigits: n % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    });
  }

  function loadCart() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
    updateCartBadges();
  }

  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => els.toast.classList.remove('show'), 2400);
  }

  function getCategoryLabel(id) {
    const found = catalog?.categories?.find(c => c.id === id);
    return found ? found.label : id;
  }

  function startingPrice(p) {
    if (p.type === 'quote') return 'Custom Quote';
    if (p.type === 'fixed') {
      const minVar = Math.min(...p.variants.map(v => v.price));
      return `From ${money(minVar + (p.baseFee || 0))}`;
    }
    if (p.type === 'sqft') {
      return `From ${money(p.minSubtotal + (p.baseFee || 0))}`;
    }
    return 'Get Quote';
  }

  function computeLineItemTotal(p, state) {
    if (p.type === 'quote') return 0;
    const qty = Math.max(1, parseInt(state.qty, 10) || 1);
    const fee = p.baseFee || 0;

    if (p.type === 'fixed') {
      const variant = p.variants[state.variantIdx] || p.variants[0];
      return {
        unitTotal: variant.price,
        lineTotal: Math.round((variant.price * qty + fee) * 100) / 100,
        spec: variant.label
      };
    }

    const minW = p.minW || 4;
    const minH = p.minH || 4;
    const w = Math.max(minW, Math.min(p.maxW || 1200, Number(state.w) || p.defaultW));
    const h = Math.max(minH, Math.min(p.maxH || 7200, Number(state.h) || p.defaultH));
    const rawSqft = (w * h) / 144;
    const sqft = Math.max(p.minSqFt || 0, rawSqft);
    const mat = p.materials[state.matIdx] || p.materials[0];
    const opt = p.options[state.optIdx] || p.options[0];

    let unit = Math.max(sqft * mat.rate, p.minSubtotal || 0);
    if (opt.multiplier) unit *= opt.multiplier;
    if (opt.addPerSqFt) unit += sqft * opt.addPerSqFt;
    if (opt.addFlat) unit += opt.addFlat;

    unit = Math.round(unit * 100) / 100;
    const lineTotal = Math.round((unit * qty + fee) * 100) / 100;
    return {
      sqft: Math.round(sqft * 100) / 100,
      unitTotal: unit,
      lineTotal,
      spec: `${w}" × ${h}" (${(Math.round(sqft * 10) / 10)} sq ft billed) · ${mat.label} · ${opt.label}`
    };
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
      return (
        p.name.toLowerCase().includes(q) ||
        p.short.toLowerCase().includes(q) ||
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
      cat.textContent = getCategoryLabel(p.category) + (p.shippingType === 'freight' ? ' · Freight Separately' : '');

      const title = document.createElement('h3');
      title.className = 'shop-card-title';
      title.textContent = p.name;

      const desc = document.createElement('p');
      desc.className = 'shop-card-desc';
      desc.textContent = p.short;

      const footer = document.createElement('div');
      footer.className = 'shop-card-footer';

      const price = document.createElement('span');
      price.className = 'shop-card-price';
      price.textContent = startingPrice(p);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shop-card-btn';
      btn.textContent = p.type === 'quote' ? 'Request Quote →' : 'Configure →';
      btn.addEventListener('click', () => {
        if (p.type === 'quote') {
          window.location.href = 'contact.html?service=other';
        } else {
          openConfigurator(p);
        }
      });

      footer.append(price, btn);
      body.append(cat, title, desc, footer);
      card.append(media, body);
      els.grid.appendChild(card);
    });
  }

  function openConfigurator(p) {
    activeProduct = p;
    els.modalImg.src = p.image;
    els.modalImg.alt = p.name;
    els.modalCat.textContent = getCategoryLabel(p.category);
    els.modalTitle.textContent = p.name;
    els.modalDesc.textContent = p.short;
    els.modalFields.innerHTML = '';

    const state = {
      w: p.defaultW || 24,
      h: p.defaultH || 36,
      matIdx: 0,
      optIdx: 0,
      variantIdx: 0,
      qty: 1
    };

    const refreshPrice = () => {
      const calc = computeLineItemTotal(p, state);
      els.modalTotal.textContent = money(calc.lineTotal);
      const freightNote = p.shippingType === 'freight' ? ' · Shipping quoted separately' : '';
      if (p.type === 'sqft') {
        els.modalMeta.textContent = `${calc.sqft} sq ft · ${state.qty} pc(s) · Proof included${freightNote}`;
      } else {
        els.modalMeta.textContent = `${state.qty} unit(s) · Proof included${freightNote}`;
      }
      els.modalAddBtn.dataset.calcSpec = calc.spec;
      els.modalAddBtn.dataset.calcTotal = String(calc.lineTotal);
      els.modalAddBtn.dataset.calcQty = String(state.qty);
    };

    if (p.type === 'sqft') {
      const sizeGroup = document.createElement('div');
      sizeGroup.className = 'cfg-group';
      const row = document.createElement('div');
      row.className = 'cfg-row';

      const wWrap = document.createElement('div');
      wWrap.className = 'cfg-group';
      const wLbl = document.createElement('label');
      wLbl.className = 'cfg-label';
      wLbl.htmlFor = 'cfgW';
      wLbl.textContent = 'Width (inches)';
      const wIn = document.createElement('input');
      wIn.id = 'cfgW';
      wIn.type = 'number';
      wIn.min = String(p.minW || 4);
      wIn.max = String(p.maxW || 1200);
      wIn.value = String(state.w);
      wIn.className = 'cfg-control';
      wIn.addEventListener('input', () => { state.w = wIn.value; refreshPrice(); });
      wWrap.append(wLbl, wIn);

      const hWrap = document.createElement('div');
      hWrap.className = 'cfg-group';
      const hLbl = document.createElement('label');
      hLbl.className = 'cfg-label';
      hLbl.htmlFor = 'cfgH';
      hLbl.textContent = 'Height (inches)';
      const hIn = document.createElement('input');
      hIn.id = 'cfgH';
      hIn.type = 'number';
      hIn.min = String(p.minH || 4);
      hIn.max = String(p.maxH || 7200);
      hIn.value = String(state.h);
      hIn.className = 'cfg-control';
      hIn.addEventListener('input', () => { state.h = hIn.value; refreshPrice(); });
      hWrap.append(hLbl, hIn);

      row.append(wWrap, hWrap);
      sizeGroup.appendChild(row);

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
            refreshPrice();
          });
          presetRow.appendChild(chip);
        });
        sizeGroup.appendChild(presetRow);
      }
      els.modalFields.appendChild(sizeGroup);

      // Material
      const matGroup = document.createElement('div');
      matGroup.className = 'cfg-group';
      const matLbl = document.createElement('label');
      matLbl.className = 'cfg-label';
      matLbl.htmlFor = 'cfgMat';
      matLbl.textContent = 'Material';
      const matSel = document.createElement('select');
      matSel.id = 'cfgMat';
      matSel.className = 'cfg-control';
      p.materials.forEach((m, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = m.label;
        matSel.appendChild(opt);
      });
      matSel.addEventListener('change', () => { state.matIdx = Number(matSel.value); refreshPrice(); });
      matGroup.append(matLbl, matSel);
      els.modalFields.appendChild(matGroup);

      // Option / Finishing
      const optGroup = document.createElement('div');
      optGroup.className = 'cfg-group';
      const optLbl = document.createElement('label');
      optLbl.className = 'cfg-label';
      optLbl.htmlFor = 'cfgOpt';
      optLbl.textContent = 'Finishing / Sides';
      const optSel = document.createElement('select');
      optSel.id = 'cfgOpt';
      optSel.className = 'cfg-control';
      p.options.forEach((o, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = o.label;
        optSel.appendChild(opt);
      });
      optSel.addEventListener('change', () => { state.optIdx = Number(optSel.value); refreshPrice(); });
      optGroup.append(optLbl, optSel);
      els.modalFields.appendChild(optGroup);
    } else if (p.type === 'fixed') {
      const varGroup = document.createElement('div');
      varGroup.className = 'cfg-group';
      const varLbl = document.createElement('label');
      varLbl.className = 'cfg-label';
      varLbl.htmlFor = 'cfgVar';
      varLbl.textContent = 'Size / Package';
      const varSel = document.createElement('select');
      varSel.id = 'cfgVar';
      varSel.className = 'cfg-control';
      p.variants.forEach((v, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = `${v.label} — ${money(v.price + (p.baseFee || 0))}`;
        varSel.appendChild(opt);
      });
      varSel.addEventListener('change', () => { state.variantIdx = Number(varSel.value); refreshPrice(); });
      varGroup.append(varLbl, varSel);
      els.modalFields.appendChild(varGroup);
    }

    // Quantity
    const qtyGroup = document.createElement('div');
    qtyGroup.className = 'cfg-group';
    const qtyLbl = document.createElement('label');
    qtyLbl.className = 'cfg-label';
    qtyLbl.htmlFor = 'cfgQty';
    qtyLbl.textContent = p.shippingType === 'freight' && p.type === 'fixed' ? 'Number of Sheets' : 'Quantity';
    const qtyIn = document.createElement('input');
    qtyIn.id = 'cfgQty';
    qtyIn.type = 'number';
    qtyIn.min = '1';
    qtyIn.max = '5000';
    qtyIn.value = '1';
    qtyIn.className = 'cfg-control';
    qtyIn.addEventListener('input', () => {
      state.qty = Math.max(1, Math.min(5000, parseInt(qtyIn.value, 10) || 1));
      refreshPrice();
    });
    qtyGroup.append(qtyLbl, qtyIn);
    els.modalFields.appendChild(qtyGroup);

    // Optional artwork / nesting note
    const noteGroup = document.createElement('div');
    noteGroup.className = 'cfg-group';
    const noteLbl = document.createElement('label');
    noteLbl.className = 'cfg-label';
    noteLbl.htmlFor = 'cfgNote';
    noteLbl.textContent = p.noteHint ? 'Cut Sizes / Nesting Notes (Optional)' : 'Item Notes (Optional)';
    const noteIn = document.createElement('input');
    noteIn.id = 'cfgNote';
    noteIn.type = 'text';
    noteIn.placeholder = p.noteHint || 'e.g., grommets every 2 ft, rush date, matching colors';
    noteIn.className = 'cfg-control';
    noteGroup.append(noteLbl, noteIn);
    els.modalFields.appendChild(noteGroup);

    if (p.noteHint || p.shippingType === 'freight') {
      const hint = document.createElement('div');
      hint.className = 'checkout-note';
      hint.textContent = (p.noteHint ? p.noteHint + ' ' : '') + (p.shippingType === 'freight' ? 'Rigid/oversized sheets ship via quoted carrier — shipping is calculated separately and excluded from free parcel shipping.' : '');
      els.modalFields.appendChild(hint);
    }

    refreshPrice();
    els.modalBackdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeConfigurator() {
    els.modalBackdrop.classList.remove('open');
    document.body.style.overflow = '';
    activeProduct = null;
  }

  function addToCart() {
    if (!activeProduct) return;
    const total = Number(els.modalAddBtn.dataset.calcTotal) || 0;
    const spec = els.modalAddBtn.dataset.calcSpec || '';
    const qty = Math.max(1, parseInt(els.modalAddBtn.dataset.calcQty, 10) || 1);
    const note = (document.getElementById('cfgNote')?.value || '').trim();

    cart.push({
      uid: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      productId: activeProduct.id,
      name: activeProduct.name,
      spec,
      note,
      qty,
      shippingType: activeProduct.shippingType || 'parcel',
      baseLine: total,
      baseQty: qty,
      lineTotal: total
    });

    saveCart();
    closeConfigurator();
    renderCart();
    showToast(`Added ${activeProduct.name} to order`);
    openCart();
  }

  function updateCartBadges() {
    const count = cart.length;
    els.cartBadges.forEach(b => { b.textContent = String(count); });
  }

  function getSubtotal() {
    return Math.round(cart.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0) * 100) / 100;
  }

  function updateItemQty(uid, delta) {
    const item = cart.find(i => i.uid === uid);
    if (!item) return;
    const nextQty = Math.max(1, item.qty + delta);
    // Preserve flat $10 line fee by scaling only the variable portion
    const product = catalog?.products?.find(p => p.id === item.productId);
    const fee = product?.baseFee || 0;
    const variablePerUnit = item.baseQty > 0 ? Math.max(0, item.baseLine - fee) / item.baseQty : 0;
    item.qty = nextQty;
    item.lineTotal = Math.round((variablePerUnit * nextQty + fee) * 100) / 100;
    saveCart();
    renderCart();
  }

  function removeItem(uid) {
    cart = cart.filter(i => i.uid !== uid);
    saveCart();
    renderCart();
  }

  function renderCart() {
    const subtotal = getSubtotal();
    const threshold = catalog?.freeShippingThreshold || 400;
    const hasFreight = cart.some(i => i.shippingType === 'freight');
    const pct = hasFreight ? 100 : Math.min(100, Math.round((subtotal / threshold) * 100));

    if (hasFreight) {
      els.shippingMsg.textContent = 'Rigid/oversized sheets in bag: shipping & freight quoted separately on invoice (not free parcel shipping).';
      els.shippingFill.style.background = '#f4c754';
    } else if (subtotal >= threshold) {
      els.shippingMsg.textContent = 'Unlocked: FREE standard U.S. parcel shipping on this order.';
      els.shippingFill.style.background = '#00c78b';
    } else {
      els.shippingMsg.textContent = `Add ${money(Math.round((threshold - subtotal) * 100) / 100)} more for free U.S. parcel shipping.`;
      els.shippingFill.style.background = '#00c78b';
    }
    els.shippingFill.style.width = `${pct}%`;
    els.cartSubtotal.textContent = money(subtotal);
    els.cartItems.innerHTML = '';

    if (!cart.length) {
      const empty = document.createElement('p');
      empty.style.fontSize = '0.88rem';
      empty.style.color = '#86868b';
      empty.textContent = 'Your order bag is empty. Configure any product to see instant pricing and add it here.';
      els.cartItems.appendChild(empty);
      els.checkoutForm.style.display = 'none';
      els.submitBtn.disabled = true;
      return;
    }

    els.checkoutForm.style.display = 'flex';
    els.submitBtn.disabled = false;

    cart.forEach(item => {
      const card = document.createElement('div');
      card.className = 'cart-item';

      const top = document.createElement('div');
      top.className = 'cart-item-top';
      const name = document.createElement('span');
      name.className = 'cart-item-name';
      name.textContent = item.name;
      const price = document.createElement('span');
      price.className = 'cart-item-price';
      price.textContent = money(item.lineTotal);
      top.append(name, price);

      const spec = document.createElement('div');
      spec.className = 'cart-item-spec';
      spec.textContent = item.spec + (item.note ? ` · Note: ${item.note}` : '');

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

  function openCart() {
    renderCart();
    els.drawerBackdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeCart() {
    els.drawerBackdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  async function submitOrder(e) {
    e.preventDefault();
    if (!cart.length) return;

    const subtotal = getSubtotal();
    const hasFreight = cart.some(i => i.shippingType === 'freight');
    const freeShip = !hasFreight && subtotal >= (catalog?.freeShippingThreshold || 400);
    const shippingLine = hasFreight
      ? 'Shipping: Rigid/oversized sheet freight quoted separately (NOT free parcel shipping)'
      : (freeShip ? 'FREE U.S. standard parcel shipping (Order over $400)' : 'Standard U.S. parcel shipping quoted on invoice');
    const lines = cart.map((item, idx) =>
      `${idx + 1}. ${item.name} × ${item.qty} — ${money(item.lineTotal)}\n   Specs: ${item.spec}${item.note ? `\n   Note: ${item.note}` : ''}`
    ).join('\n\n');

    const name = document.getElementById('ordName').value.trim();
    const email = document.getElementById('ordEmail').value.trim();
    const phone = document.getElementById('ordPhone').value.trim();
    const address = document.getElementById('ordAddress').value.trim();
    const artwork = document.getElementById('ordArtwork').value;
    const nycInstall = document.getElementById('ordNycInstall').checked;
    const extraNotes = document.getElementById('ordNotes').value.trim();

    const message = [
      `ONLINE ORDER SUMMARY (Subtotal: ${money(subtotal)})`,
      shippingLine,
      `NYC Installation Requested: ${nycInstall ? 'YES (quote separately)' : 'No'}`,
      `Artwork Status: ${artwork}`,
      `Delivery Address: ${address || '(not provided)'}`,
      '',
      'ITEMS:',
      lines,
      extraNotes ? `\nAdditional Notes:\n${extraNotes}` : ''
    ].join('\n');

    const originalLabel = els.submitBtn.textContent;
    els.submitBtn.textContent = 'Submitting Order...';
    els.submitBtn.disabled = true;

    try {
      const res = await fetch(ORDER_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service: `Online Order (${money(subtotal)} · ${cart.length} item${cart.length === 1 ? '' : 's'})`,
          name,
          email,
          phone,
          message
        })
      });
      if (res.ok) {
        cart = [];
        saveCart();
        window.location.href = 'thank-you.html';
      } else {
        alert('Could not submit your order right now. Please try again or email info@cheaperbrothers.com.');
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
    els.modalAddBtn.addEventListener('click', addToCart);

    els.openCartBtns.forEach(btn => btn.addEventListener('click', openCart));
    els.drawerClose.addEventListener('click', closeCart);
    els.drawerBackdrop.addEventListener('click', (e) => {
      if (e.target === els.drawerBackdrop) closeCart();
    });
    els.checkoutForm.addEventListener('submit', submitOrder);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (els.modalBackdrop.classList.contains('open')) closeConfigurator();
        if (els.drawerBackdrop.classList.contains('open')) closeCart();
      }
    });
  }

  async function init() {
    updateCartBadges();
    bindEvents();
    try {
      const res = await fetch('data/shop-catalog.json?v=2');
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
