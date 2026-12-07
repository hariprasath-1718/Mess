/**
 * Heisenberg Restaurant — Main Application Script
 * ---------------------------------------------------------------------------
 * Handles theme toggling, specials carousel, interactive menu filtering,
 * localStorage cart persistence, checkout billing, Razorpay Test Mode flow,
 * invoice generation (PDF + Print), gallery lightbox, reviews slider,
 * and table reservation validation.
 */

(function () {
  "use strict";

  const CFG = window.RESTAURANT_CONFIG;
  const CATEGORIES = window.MENU_CATEGORIES || [];
  const MENU_ITEMS = window.MENU_ITEMS || [];
  const SPECIAL_OFFERS = window.SPECIAL_OFFERS || [];
  const GALLERY_ITEMS = window.GALLERY_ITEMS || [];
  const REVIEWS = window.REVIEWS_DATA || [];

  const STORAGE_KEYS = {
    CART: "heisenberg_restaurant_cart_v1",
    THEME: "heisenberg_restaurant_theme_v1",
  };

  // =========================================================================
  // Application State
  // =========================================================================
  const state = {
    activeCategory: "All",
    searchQuery: "",
    dietFilter: "all", // 'all' | 'veg' | 'non-veg' | 'bestseller'
    sortBy: "featured",
    pendingCardQty: {}, // Local +/- quantity selector before adding to cart
    cart: loadCartFromStorage(),
    specialsIndex: 0,
    reviewsIndex: 0,
    galleryFilter: "All",
    filteredGallery: [...GALLERY_ITEMS],
    lightboxIndex: 0,
    lastOrder: null,
  };

  function defaultCartState() {
    return {
      items: [], // [{ id, qty }]
      orderType: "delivery", // 'delivery' | 'takeaway' | 'dine-in'
      instructions: "",
      couponCode: "",
      tableNo: "",
      address: {
        line: "",
        area: "",
        pincode: "",
      },
    };
  }

  function loadCartFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CART);
      if (!raw) return defaultCartState();
      const parsed = JSON.parse(raw);
      return {
        ...defaultCartState(),
        ...parsed,
        address: {
          ...defaultCartState().address,
          ...(parsed.address || {}),
        },
        items: Array.isArray(parsed.items)
          ? parsed.items.filter((it) => MENU_ITEMS.some((m) => m.id === it.id && it.qty > 0))
          : [],
      };
    } catch {
      return defaultCartState();
    }
  }

  function saveCartToStorage() {
    try {
      localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify(state.cart));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }

  // =========================================================================
  // Utility Helpers
  // =========================================================================
  function formatCurrency(amount) {
    const val = Number(amount || 0);
    return (
      CFG.currency.symbol +
      val.toLocaleString(CFG.currency.locale, {
        minimumFractionDigits: val % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
      })
    );
  }

  function formatCurrencyFixed(amount) {
    const val = Number(amount || 0);
    return (
      CFG.currency.symbol +
      val.toLocaleString(CFG.currency.locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(8px)";
      toast.style.transition = "all 0.25s ease";
      setTimeout(() => toast.remove(), 260);
    }, 2800);
  }

  function getMenuItem(id) {
    return MENU_ITEMS.find((item) => item.id === id);
  }

  function getCartQty(id) {
    const found = state.cart.items.find((it) => it.id === id);
    return found ? found.qty : 0;
  }

  function getSpiceLabel(level) {
    if (level === 3) return "🌶️🌶️🌶️ Hot";
    if (level === 2) return "🌶️🌶️ Medium";
    return "🌶️ Mild";
  }

  // =========================================================================
  // Billing & Coupon Calculation Engine
  // =========================================================================
  function computeBillSummary() {
    const detailedItems = state.cart.items
      .map((cartItem) => {
        const product = getMenuItem(cartItem.id);
        if (!product) return null;
        return {
          ...product,
          qty: cartItem.qty,
          lineTotal: product.price * cartItem.qty,
        };
      })
      .filter(Boolean);

    const subtotal = detailedItems.reduce((sum, item) => sum + item.lineTotal, 0);
    const totalCount = detailedItems.reduce((sum, item) => sum + item.qty, 0);

    // Evaluate coupon validity
    let appliedCoupon = null;
    let discount = 0;
    const code = (state.cart.couponCode || "").trim().toUpperCase();
    if (code && CFG.coupons[code]) {
      const rule = CFG.coupons[code];
      if (subtotal >= rule.minOrder) {
        appliedCoupon = rule;
        if (rule.type === "percent") {
          discount = Math.min((subtotal * rule.value) / 100, rule.maxDiscount);
        } else {
          discount = Math.min(rule.value, subtotal);
        }
        discount = Math.round(discount * 100) / 100;
      }
    }

    const taxableAmount = Math.max(0, subtotal - discount);
    const cgst = Math.round(taxableAmount * CFG.billing.cgstRate * 100) / 100;
    const sgst = Math.round(taxableAmount * CFG.billing.sgstRate * 100) / 100;
    const gstTotal = Math.round((cgst + sgst) * 100) / 100;

    let deliveryCharge = 0;
    if (state.cart.orderType === "delivery" && subtotal > 0) {
      deliveryCharge = subtotal >= CFG.billing.freeDeliveryAbove ? 0 : CFG.billing.deliveryFee;
    }

    const grandTotal = Math.round((taxableAmount + gstTotal + deliveryCharge) * 100) / 100;

    return {
      items: detailedItems,
      totalCount,
      subtotal,
      appliedCoupon,
      discount,
      taxableAmount,
      cgst,
      sgst,
      gstTotal,
      deliveryCharge,
      grandTotal,
    };
  }

  // =========================================================================
  // Theme (Dark / Light Mode)
  // =========================================================================
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    const prefersDark =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const initial = saved || (prefersDark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", initial);

    const toggleBtn = document.getElementById("theme-toggle");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        const current = document.documentElement.getAttribute("data-theme");
        const next = current === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem(STORAGE_KEYS.THEME, next);
      });
    }
  }

  // =========================================================================
  // Header, Mobile Nav & Scroll Animations
  // =========================================================================
  function initNavigationAndAnimations() {
    const header = document.getElementById("site-header");
    const mobileBtn = document.getElementById("mobile-menu-toggle");
    const nav = document.getElementById("primary-nav");

    window.addEventListener(
      "scroll",
      () => {
        if (header) {
          header.classList.toggle("is-scrolled", window.scrollY > 12);
        }
      },
      { passive: true }
    );

    if (mobileBtn && nav) {
      mobileBtn.addEventListener("click", () => {
        const isOpen = nav.classList.toggle("open");
        mobileBtn.setAttribute("aria-expanded", String(isOpen));
      });

      nav.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => {
          nav.classList.remove("open");
          mobileBtn.setAttribute("aria-expanded", "false");
        });
      });
    }

    // Scroll reveal for .fade-in elements
    const fadeEls = document.querySelectorAll(".fade-in");
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
      );
      fadeEls.forEach((el) => observer.observe(el));
    } else {
      fadeEls.forEach((el) => el.classList.add("is-visible"));
    }

    // Current year in footer
    const yearEl = document.getElementById("current-year");
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  }

  // =========================================================================
  // Specials Carousel
  // =========================================================================
  function initSpecialsCarousel() {
    const track = document.getElementById("specials-track");
    const dotsWrap = document.getElementById("specials-dots");
    const prevBtn = document.getElementById("specials-prev");
    const nextBtn = document.getElementById("specials-next");
    if (!track || !dotsWrap) return;

    track.innerHTML = SPECIAL_OFFERS.map(
      (offer) => `
      <div class="special-slide">
        <article class="special-card">
          <div class="special-media">
            <img src="${escapeHtml(offer.image)}" alt="${escapeHtml(offer.title)}" loading="lazy" />
            <span class="special-tag">${escapeHtml(offer.tag)}</span>
          </div>
          <div class="special-body">
            <span class="special-badge">${escapeHtml(offer.badge)}</span>
            <h3>${escapeHtml(offer.title)}</h3>
            <p class="special-subtitle">${escapeHtml(offer.subtitle)}</p>
            <p class="special-desc">${escapeHtml(offer.description)}</p>
            <div class="special-actions">
              <button type="button" class="btn btn-primary" data-special-order="${escapeHtml(offer.menuItemId)}" data-special-coupon="${escapeHtml(offer.couponCode)}">
                Order &amp; Apply ${escapeHtml(offer.couponCode)}
              </button>
              <a href="#menu" class="btn btn-secondary">Explore Menu</a>
            </div>
          </div>
        </article>
      </div>
    `
    ).join("");

    dotsWrap.innerHTML = SPECIAL_OFFERS.map(
      (_, idx) => `
      <button type="button" class="carousel-dot ${idx === 0 ? "active" : ""}" data-special-dot="${idx}" aria-label="Show special ${idx + 1}"></button>
    `
    ).join("");

    function goToSlide(idx) {
      const total = SPECIAL_OFFERS.length;
      state.specialsIndex = ((idx % total) + total) % total;
      track.style.transform = `translateX(-${state.specialsIndex * 100}%)`;
      dotsWrap.querySelectorAll(".carousel-dot").forEach((dot, i) => {
        dot.classList.toggle("active", i === state.specialsIndex);
      });
    }

    if (prevBtn) prevBtn.addEventListener("click", () => goToSlide(state.specialsIndex - 1));
    if (nextBtn) nextBtn.addEventListener("click", () => goToSlide(state.specialsIndex + 1));

    dotsWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-special-dot]");
      if (btn) goToSlide(Number(btn.dataset.specialDot));
    });

    track.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-special-order]");
      if (!btn) return;
      const itemId = btn.dataset.specialOrder;
      const coupon = btn.dataset.specialCoupon;
      addToCart(itemId, 1);
      if (coupon) {
        state.cart.couponCode = coupon;
        saveCartToStorage();
      }
      renderAllCartViews();
      openCartDrawer();
      showToast(`Added special dish & saved code ${coupon}!`);
    });

    // Gentle auto-rotation
    let timer = setInterval(() => goToSlide(state.specialsIndex + 1), 6500);
    const carouselEl = track.closest(".specials-carousel");
    if (carouselEl) {
      carouselEl.addEventListener("mouseenter", () => clearInterval(timer));
      carouselEl.addEventListener("mouseleave", () => {
        clearInterval(timer);
        timer = setInterval(() => goToSlide(state.specialsIndex + 1), 6500);
      });
    }
  }

  // =========================================================================
  // Interactive Menu Rendering & Controls
  // =========================================================================
  function renderMenuTabs() {
    const tabsEl = document.getElementById("menu-tabs");
    if (!tabsEl) return;

    const allTabs = ["All", ...CATEGORIES];
    tabsEl.innerHTML = allTabs
      .map((cat) => {
        const count =
          cat === "All"
            ? MENU_ITEMS.length
            : MENU_ITEMS.filter((item) => item.category === cat).length;
        const isActive = state.activeCategory === cat;
        return `
        <button
          type="button"
          class="menu-tab ${isActive ? "active" : ""}"
          role="tab"
          aria-selected="${isActive}"
          data-category="${escapeHtml(cat)}"
        >
          <span>${escapeHtml(cat)}</span>
          <span class="tab-count">${count}</span>
        </button>
      `;
      })
      .join("");
  }

  function getFilteredAndSortedMenu() {
    const query = state.searchQuery.trim().toLowerCase();

    const filtered = MENU_ITEMS.filter((item) => {
      if (state.activeCategory !== "All" && item.category !== state.activeCategory) {
        return false;
      }
      if (state.dietFilter === "veg" && !item.isVeg) return false;
      if (state.dietFilter === "non-veg" && item.isVeg) return false;
      if (state.dietFilter === "bestseller" && !item.bestseller) return false;

      if (query) {
        const hay = `${item.name} ${item.description} ${item.category}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    if (state.sortBy === "price-asc") {
      sorted.sort((a, b) => a.price - b.price);
    } else if (state.sortBy === "price-desc") {
      sorted.sort((a, b) => b.price - a.price);
    } else if (state.sortBy === "rating-desc") {
      sorted.sort((a, b) => b.rating - a.rating || b.reviewsCount - a.reviewsCount);
    } else {
      // Featured: bestsellers first
      sorted.sort((a, b) => Number(b.bestseller) - Number(a.bestseller));
    }
    return sorted;
  }

  function renderMenuGrid() {
    const grid = document.getElementById("menu-grid");
    const countEl = document.getElementById("menu-results-count");
    if (!grid) return;

    const items = getFilteredAndSortedMenu();
    if (countEl) {
      countEl.textContent = `Showing ${items.length} ${items.length === 1 ? "dish" : "dishes"}${
        state.activeCategory !== "All" ? ` in ${state.activeCategory}` : ""
      }`;
    }

    if (items.length === 0) {
      grid.innerHTML = `
        <div class="empty-menu-state">
          <h3>No dishes match your filters</h3>
          <p>Try clearing your search or switching back to All dishes.</p>
          <button type="button" class="btn btn-secondary" id="reset-menu-filters-btn">Reset Filters</button>
        </div>
      `;
      const resetBtn = document.getElementById("reset-menu-filters-btn");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          state.activeCategory = "All";
          state.searchQuery = "";
          state.dietFilter = "all";
          state.sortBy = "featured";
          const searchInput = document.getElementById("menu-search");
          const sortSelect = document.getElementById("menu-sort");
          if (searchInput) searchInput.value = "";
          if (sortSelect) sortSelect.value = "featured";
          document.querySelectorAll("[data-filter]").forEach((p) => {
            p.classList.toggle("active", p.dataset.filter === "all");
          });
          renderMenuTabs();
          renderMenuGrid();
        });
      }
      return;
    }

    grid.innerHTML = items
      .map((item) => {
        const inCartQty = getCartQty(item.id);
        const displayQty = inCartQty > 0 ? inCartQty : state.pendingCardQty[item.id] || 1;
        const vegClass = item.isVeg ? "veg" : "nonveg";
        const vegLabel = item.isVeg ? "Veg" : "Non-Veg";

        return `
        <article class="dish-card" data-dish-id="${escapeHtml(item.id)}">
          <div class="dish-media">
            <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.alt)}" loading="lazy" />
            ${item.bestseller ? `<span class="dish-bestseller">★ Bestseller</span>` : ""}
            <span class="dish-rating-badge" aria-label="Rated ${item.rating} out of 5">
              ${item.rating.toFixed(1)} ★ (${item.reviewsCount})
            </span>
          </div>

          <div class="dish-body">
            <div class="dish-meta-top">
              <span class="diet-indicator">
                <span class="fssai-mark ${vegClass}" title="${vegLabel}" aria-label="${vegLabel}"></span>
                ${vegLabel}
              </span>
              <span class="spice-badge">${getSpiceLabel(item.spiceLevel)}</span>
            </div>

            <h3 class="dish-title">${escapeHtml(item.name)}</h3>
            <p class="dish-desc">${escapeHtml(item.description)}</p>

            <div class="dish-footer">
              <span class="dish-price">${formatCurrency(item.price)}</span>
              <div class="dish-card-controls">
                <div class="qty-stepper" aria-label="Quantity for ${escapeHtml(item.name)}">
                  <button type="button" data-card-dec="${escapeHtml(item.id)}" aria-label="Decrease quantity of ${escapeHtml(item.name)}">−</button>
                  <span data-card-qty="${escapeHtml(item.id)}">${displayQty}</span>
                  <button type="button" data-card-inc="${escapeHtml(item.id)}" aria-label="Increase quantity of ${escapeHtml(item.name)}">+</button>
                </div>
                <button
                  type="button"
                  class="btn ${inCartQty > 0 ? "btn-secondary" : "btn-primary"} btn-sm"
                  data-add-cart="${escapeHtml(item.id)}"
                >
                  ${inCartQty > 0 ? `In Cart (${inCartQty})` : "Add to Cart"}
                </button>
              </div>
            </div>
          </div>
        </article>
      `;
      })
      .join("");
  }

  function initMenuControls() {
    renderMenuTabs();
    renderMenuGrid();

    const tabsEl = document.getElementById("menu-tabs");
    const searchInput = document.getElementById("menu-search");
    const sortSelect = document.getElementById("menu-sort");
    const gridEl = document.getElementById("menu-grid");

    if (tabsEl) {
      tabsEl.addEventListener("click", (e) => {
        const tab = e.target.closest("[data-category]");
        if (!tab) return;
        state.activeCategory = tab.dataset.category;
        renderMenuTabs();
        renderMenuGrid();
      });
    }

    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value;
        renderMenuGrid();
      });
    }

    document.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.dietFilter = btn.dataset.filter;
        document.querySelectorAll("[data-filter]").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });
        renderMenuGrid();
      });
    });

    if (sortSelect) {
      sortSelect.addEventListener("change", (e) => {
        state.sortBy = e.target.value;
        renderMenuGrid();
      });
    }

    // Inline coupon button in menu header
    document.querySelectorAll("[data-coupon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.dataset.coupon;
        state.cart.couponCode = code;
        saveCartToStorage();
        renderAllCartViews();
        showToast(`Coupon ${code} saved for your order!`);
      });
    });

    // Dish Card +/- & Add to Cart delegation
    if (gridEl) {
      gridEl.addEventListener("click", (e) => {
        const incBtn = e.target.closest("[data-card-inc]");
        const decBtn = e.target.closest("[data-card-dec]");
        const addBtn = e.target.closest("[data-add-cart]");

        if (incBtn) {
          const id = incBtn.dataset.cardInc;
          const inCart = getCartQty(id);
          if (inCart > 0) {
            updateCartItemQty(id, inCart + 1);
          } else {
            state.pendingCardQty[id] = Math.min(20, (state.pendingCardQty[id] || 1) + 1);
            renderMenuGrid();
          }
          return;
        }

        if (decBtn) {
          const id = decBtn.dataset.cardDec;
          const inCart = getCartQty(id);
          if (inCart > 0) {
            updateCartItemQty(id, inCart - 1);
          } else {
            state.pendingCardQty[id] = Math.max(1, (state.pendingCardQty[id] || 1) - 1);
            renderMenuGrid();
          }
          return;
        }

        if (addBtn) {
          const id = addBtn.dataset.addCart;
          const item = getMenuItem(id);
          const inCart = getCartQty(id);
          if (inCart > 0) {
            openCartDrawer();
          } else {
            const qtyToAdd = state.pendingCardQty[id] || 1;
            addToCart(id, qtyToAdd);
            state.pendingCardQty[id] = 1;
            showToast(`Added ${qtyToAdd} × ${item.name} to cart`);
          }
        }
      });
    }
  }

  // =========================================================================
  // Cart Operations & Drawer UI
  // =========================================================================
  function addToCart(id, qty = 1) {
    const existing = state.cart.items.find((it) => it.id === id);
    if (existing) {
      existing.qty += qty;
    } else {
      state.cart.items.push({ id, qty });
    }
    saveCartToStorage();
    renderAllCartViews();
  }

  function updateCartItemQty(id, newQty) {
    if (newQty <= 0) {
      state.cart.items = state.cart.items.filter((it) => it.id !== id);
    } else {
      const existing = state.cart.items.find((it) => it.id === id);
      if (existing) existing.qty = newQty;
    }
    saveCartToStorage();
    renderAllCartViews();
  }

  function renderAllCartViews() {
    const bill = computeBillSummary();

    // Update Navbar Badge & Mobile Floating Cart Bar
    const navBadge = document.getElementById("nav-cart-badge");
    const mobileBar = document.getElementById("mobile-cart-bar");
    const mobileCount = document.getElementById("mobile-cart-count");
    const mobileTotal = document.getElementById("mobile-cart-total");

    if (navBadge) navBadge.textContent = String(bill.totalCount);
    if (mobileBar) {
      mobileBar.hidden = bill.totalCount === 0;
      if (mobileCount) {
        mobileCount.textContent = `${bill.totalCount} ${bill.totalCount === 1 ? "item" : "items"}`;
      }
      if (mobileTotal) {
        mobileTotal.textContent = formatCurrencyFixed(bill.grandTotal);
      }
    }

    // Update Menu Card states
    renderMenuGrid();

    // Update Cart Drawer Body
    const drawerCount = document.getElementById("cart-drawer-count");
    const emptyState = document.getElementById("empty-cart-state");
    const activeContent = document.getElementById("active-cart-content");
    const drawerFooter = document.getElementById("cart-drawer-footer");
    const itemsList = document.getElementById("cart-items-list");
    const summaryMini = document.getElementById("cart-summary-mini");

    if (drawerCount) {
      drawerCount.textContent = `${bill.totalCount} ${bill.totalCount === 1 ? "item" : "items"} in cart`;
    }

    const isEmpty = bill.items.length === 0;
    if (emptyState) emptyState.hidden = !isEmpty;
    if (activeContent) activeContent.hidden = isEmpty;
    if (drawerFooter) drawerFooter.hidden = isEmpty;

    if (!isEmpty && itemsList) {
      itemsList.innerHTML = bill.items
        .map(
          (item) => `
        <div class="cart-item-row">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" />
          <div>
            <div class="cart-item-title">
              <span class="fssai-mark ${item.isVeg ? "veg" : "nonveg"}"></span>
              <span>${escapeHtml(item.name)}</span>
            </div>
            <div class="cart-item-price">${formatCurrency(item.price)} × ${item.qty} = <strong>${formatCurrency(item.lineTotal)}</strong></div>
          </div>
          <div class="cart-item-actions">
            <div class="qty-stepper">
              <button type="button" data-cart-dec="${escapeHtml(item.id)}" aria-label="Decrease ${escapeHtml(item.name)}">−</button>
              <span>${item.qty}</span>
              <button type="button" data-cart-inc="${escapeHtml(item.id)}" aria-label="Increase ${escapeHtml(item.name)}">+</button>
            </div>
            <button type="button" class="remove-item-btn" data-cart-remove="${escapeHtml(item.id)}">Remove</button>
          </div>
        </div>
      `
        )
        .join("");
    }

    // Sync Order Type UI & Inputs
    document.querySelectorAll(".order-type-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.orderType === state.cart.orderType);
    });
    const deliveryFields = document.getElementById("delivery-address-fields");
    const dineinFields = document.getElementById("dinein-table-fields");
    const takeawayFields = document.getElementById("takeaway-info-fields");
    if (deliveryFields) deliveryFields.hidden = state.cart.orderType !== "delivery";
    if (dineinFields) dineinFields.hidden = state.cart.orderType !== "dine-in";
    if (takeawayFields) takeawayFields.hidden = state.cart.orderType !== "takeaway";

    // Coupon feedback
    const couponInput = document.getElementById("coupon-input");
    const couponFeedback = document.getElementById("coupon-feedback");
    if (couponInput && couponInput.value.toUpperCase() !== state.cart.couponCode) {
      couponInput.value = state.cart.couponCode || "";
    }
    if (couponFeedback) {
      const code = (state.cart.couponCode || "").trim().toUpperCase();
      if (!code) {
        couponFeedback.textContent = "";
        couponFeedback.className = "coupon-feedback";
      } else if (bill.appliedCoupon) {
        couponFeedback.textContent = `✓ ${code} applied — you save ${formatCurrencyFixed(bill.discount)}!`;
        couponFeedback.className = "coupon-feedback ok";
      } else if (CFG.coupons[code]) {
        couponFeedback.textContent = `Add ${formatCurrency(CFG.coupons[code].minOrder - bill.subtotal)} more to use ${code}.`;
        couponFeedback.className = "coupon-feedback err";
      } else {
        couponFeedback.textContent = `Invalid code "${code}". Try WELCOME10 or FEAST150.`;
        couponFeedback.className = "coupon-feedback err";
      }
    }

    // Cart Drawer Mini Summary
    if (summaryMini && !isEmpty) {
      summaryMini.innerHTML = `
        <div class="summary-line"><span>Subtotal</span><span>${formatCurrencyFixed(bill.subtotal)}</span></div>
        ${
          bill.discount > 0
            ? `<div class="summary-line discount"><span>Discount (${escapeHtml(bill.appliedCoupon.code)})</span><span>−${formatCurrencyFixed(bill.discount)}</span></div>`
            : ""
        }
        <div class="summary-line"><span>GST (5%)</span><span>${formatCurrencyFixed(bill.gstTotal)}</span></div>
        ${
          state.cart.orderType === "delivery"
            ? `<div class="summary-line"><span>Delivery Charge</span><span>${
                bill.deliveryCharge === 0 ? "FREE" : formatCurrencyFixed(bill.deliveryCharge)
              }</span></div>`
            : ""
        }
        <div class="summary-line total"><span>Estimated Total</span><span>${formatCurrencyFixed(bill.grandTotal)}</span></div>
      `;
    }
  }

  function openCartDrawer() {
    const drawer = document.getElementById("cart-drawer");
    const backdrop = document.getElementById("cart-backdrop");
    const trigger = document.getElementById("open-cart-btn");
    if (drawer && backdrop) {
      drawer.hidden = false;
      backdrop.hidden = false;
      if (trigger) trigger.setAttribute("aria-expanded", "true");
      document.body.style.overflow = "hidden";
    }
  }

  function closeCartDrawer() {
    const drawer = document.getElementById("cart-drawer");
    const backdrop = document.getElementById("cart-backdrop");
    const trigger = document.getElementById("open-cart-btn");
    if (drawer && backdrop) {
      drawer.hidden = true;
      backdrop.hidden = true;
      if (trigger) trigger.setAttribute("aria-expanded", "false");
      document.body.style.overflow = "";
    }
  }

  function initCartDrawer() {
    const openBtn = document.getElementById("open-cart-btn");
    const mobileOpenBtn = document.getElementById("mobile-open-cart-btn");
    const closeBtn = document.getElementById("close-cart-btn");
    const backdrop = document.getElementById("cart-backdrop");
    const browseBtn = document.getElementById("browse-menu-btn");
    const itemsList = document.getElementById("cart-items-list");
    const clearBtn = document.getElementById("clear-cart-btn");
    const proceedBtn = document.getElementById("proceed-checkout-btn");

    // Pre-populate persisted inputs
    const addrLine = document.getElementById("cart-address-line");
    const addrArea = document.getElementById("cart-address-area");
    const addrPin = document.getElementById("cart-address-pincode");
    const tableNo = document.getElementById("cart-table-no");
    const instr = document.getElementById("cart-instructions");

    if (addrLine) addrLine.value = state.cart.address.line || "";
    if (addrArea) addrArea.value = state.cart.address.area || "";
    if (addrPin) addrPin.value = state.cart.address.pincode || "";
    if (tableNo) tableNo.value = state.cart.tableNo || "";
    if (instr) instr.value = state.cart.instructions || "";

    [
      [addrLine, (v) => (state.cart.address.line = v)],
      [addrArea, (v) => (state.cart.address.area = v)],
      [addrPin, (v) => (state.cart.address.pincode = v)],
      [tableNo, (v) => (state.cart.tableNo = v)],
      [instr, (v) => (state.cart.instructions = v)],
    ].forEach(([el, setter]) => {
      if (!el) return;
      el.addEventListener("input", (e) => {
        setter(e.target.value);
        saveCartToStorage();
      });
    });

    if (openBtn) openBtn.addEventListener("click", openCartDrawer);
    if (mobileOpenBtn) mobileOpenBtn.addEventListener("click", openCartDrawer);
    if (closeBtn) closeBtn.addEventListener("click", closeCartDrawer);
    if (backdrop) backdrop.addEventListener("click", closeCartDrawer);
    if (browseBtn) {
      browseBtn.addEventListener("click", () => {
        closeCartDrawer();
        document.getElementById("menu")?.scrollIntoView({ behavior: "smooth" });
      });
    }

    // Order type buttons
    document.querySelectorAll(".order-type-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cart.orderType = btn.dataset.orderType;
        saveCartToStorage();
        renderAllCartViews();
      });
    });

    // Cart item qty & remove
    if (itemsList) {
      itemsList.addEventListener("click", (e) => {
        const inc = e.target.closest("[data-cart-inc]");
        const dec = e.target.closest("[data-cart-dec]");
        const rem = e.target.closest("[data-cart-remove]");
        if (inc) {
          const id = inc.dataset.cartInc;
          updateCartItemQty(id, getCartQty(id) + 1);
        } else if (dec) {
          const id = dec.dataset.cartDec;
          updateCartItemQty(id, getCartQty(id) - 1);
        } else if (rem) {
          const id = rem.dataset.cartRemove;
          updateCartItemQty(id, 0);
          showToast("Item removed from cart");
        }
      });
    }

    // Coupon apply
    const applyCouponBtn = document.getElementById("apply-coupon-btn");
    const couponInput = document.getElementById("coupon-input");
    if (applyCouponBtn && couponInput) {
      applyCouponBtn.addEventListener("click", () => {
        state.cart.couponCode = couponInput.value.trim().toUpperCase();
        saveCartToStorage();
        renderAllCartViews();
      });
    }
    document.querySelectorAll("[data-apply-coupon]").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.cart.couponCode = chip.dataset.applyCoupon;
        saveCartToStorage();
        renderAllCartViews();
      });
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        state.cart.items = [];
        state.cart.couponCode = "";
        saveCartToStorage();
        renderAllCartViews();
        showToast("Cart cleared");
      });
    }

    if (proceedBtn) {
      proceedBtn.addEventListener("click", () => {
        closeCartDrawer();
        openCheckoutModal();
      });
    }

    renderAllCartViews();
  }

  // =========================================================================
  // Checkout, Payment (Razorpay Test Mode / Simulator) & Tax Invoice
  // =========================================================================
  function openCheckoutModal() {
    const modal = document.getElementById("checkout-modal");
    const formView = document.getElementById("checkout-form-view");
    const failView = document.getElementById("payment-failure-view");
    const successView = document.getElementById("payment-success-view");
    const subtitle = document.getElementById("checkout-step-subtitle");

    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = "hidden";

    if (formView) formView.hidden = false;
    if (failView) failView.hidden = true;
    if (successView) successView.hidden = true;
    if (subtitle) subtitle.textContent = "Complete your details and choose a payment method";

    // Sync delivery address from cart drawer into checkout fields
    const isDelivery = state.cart.orderType === "delivery";
    const delBlock = document.getElementById("chk-delivery-block");
    if (delBlock) delBlock.hidden = !isDelivery;

    const chkAddr = document.getElementById("chk-address");
    const chkArea = document.getElementById("chk-area");
    const chkPin = document.getElementById("chk-pincode");
    if (chkAddr && !chkAddr.value) chkAddr.value = state.cart.address.line || "";
    if (chkArea && !chkArea.value) chkArea.value = state.cart.address.area || "";
    if (chkPin && !chkPin.value) chkPin.value = state.cart.address.pincode || "";

    renderCheckoutBillSummary();
  }

  function closeCheckoutModal() {
    const modal = document.getElementById("checkout-modal");
    if (modal) {
      modal.hidden = true;
      document.body.style.overflow = "";
    }
  }

  function renderCheckoutBillSummary() {
    const bill = computeBillSummary();
    const badge = document.getElementById("chk-order-type-badge");
    const tbody = document.getElementById("chk-bill-items");
    const totalsEl = document.getElementById("chk-bill-totals");

    if (badge) {
      const labels = { delivery: "Home Delivery", takeaway: "Takeaway", "dine-in": "Dine-in" };
      badge.textContent = labels[state.cart.orderType] || "Order";
    }

    if (tbody) {
      tbody.innerHTML = bill.items
        .map(
          (item) => `
        <tr>
          <td>${escapeHtml(item.name)}</td>
          <td class="num">${item.qty}</td>
          <td class="num">${formatCurrencyFixed(item.lineTotal)}</td>
        </tr>
      `
        )
        .join("");
    }

    if (totalsEl) {
      totalsEl.innerHTML = `
        <div class="summary-line"><span>Subtotal</span><span>${formatCurrencyFixed(bill.subtotal)}</span></div>
        ${
          bill.discount > 0
            ? `<div class="summary-line discount"><span>Coupon (${escapeHtml(bill.appliedCoupon.code)})</span><span>−${formatCurrencyFixed(bill.discount)}</span></div>`
            : ""
        }
        <div class="summary-line"><span>CGST (2.5%)</span><span>${formatCurrencyFixed(bill.cgst)}</span></div>
        <div class="summary-line"><span>SGST (2.5%)</span><span>${formatCurrencyFixed(bill.sgst)}</span></div>
        <div class="summary-line"><span>Total GST (5%)</span><span>${formatCurrencyFixed(bill.gstTotal)}</span></div>
        ${
          state.cart.orderType === "delivery"
            ? `<div class="summary-line"><span>Delivery Charge</span><span>${
                bill.deliveryCharge === 0 ? "FREE" : formatCurrencyFixed(bill.deliveryCharge)
              }</span></div>`
            : ""
        }
        <div class="summary-line total"><span>Grand Total</span><span>${formatCurrencyFixed(bill.grandTotal)}</span></div>
      `;
    }
  }

  function validateCheckoutForm() {
    let valid = true;
    const setErr = (id, msg) => {
      const el = document.getElementById(id);
      if (el) el.textContent = msg;
      if (msg) valid = false;
    };

    const name = document.getElementById("chk-name")?.value.trim() || "";
    const phone = document.getElementById("chk-phone")?.value.trim() || "";
    const email = document.getElementById("chk-email")?.value.trim() || "";

    setErr("err-chk-name", name.length < 2 ? "Please enter your full name." : "");
    setErr("err-chk-phone", !/^\d{10}$/.test(phone) ? "Enter a valid 10-digit mobile number." : "");
    setErr(
      "err-chk-email",
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "Enter a valid email address." : ""
    );

    let address = null;
    if (state.cart.orderType === "delivery") {
      const line = document.getElementById("chk-address")?.value.trim() || "";
      const area = document.getElementById("chk-area")?.value.trim() || "";
      const pincode = document.getElementById("chk-pincode")?.value.trim() || "";

      setErr("err-chk-address", line.length < 5 ? "Enter street/building details." : "");
      setErr("err-chk-area", area.length < 2 ? "Enter locality/area." : "");
      setErr("err-chk-pincode", !/^\d{6}$/.test(pincode) ? "Enter 6-digit pincode." : "");

      if (valid) {
        state.cart.address = { line, area, pincode };
        saveCartToStorage();
        address = `${line}, ${area} - ${pincode}`;
      }
    }

    if (!valid) return null;

    const method =
      document.querySelector('input[name="paymentMethod"]:checked')?.value || "UPI";

    return { name, phone, email, address, method };
  }

  function buildOrderRecord(customer, bill, paymentInfo) {
    const now = new Date();
    const orderNum = String(Math.floor(1000 + Math.random() * 9000));
    const orderId = `HR-${now.getFullYear()}-${orderNum}`;
    return {
      orderId,
      createdAt: now,
      dateTimeStr: now.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      orderType: state.cart.orderType,
      tableNo: state.cart.tableNo,
      instructions: state.cart.instructions,
      eta: CFG.billing.prepTimeMins[state.cart.orderType] || "30–40 mins",
      customer,
      bill,
      payment: paymentInfo,
    };
  }

  function showPaymentFailure(reason) {
    document.getElementById("checkout-form-view").hidden = true;
    document.getElementById("payment-success-view").hidden = true;
    document.getElementById("payment-failure-view").hidden = false;
    document.getElementById("checkout-step-subtitle").textContent = "Payment could not be completed";
    const reasonEl = document.getElementById("payment-failure-reason");
    if (reasonEl && reason) reasonEl.textContent = reason;
  }

  function finalizeOrderSuccess(customer, bill, paymentInfo) {
    const order = buildOrderRecord(customer, bill, paymentInfo);
    state.lastOrder = order;

    // Clear cart items after successful order placement
    state.cart.items = [];
    state.cart.couponCode = "";
    saveCartToStorage();
    renderAllCartViews();

    document.getElementById("checkout-form-view").hidden = true;
    document.getElementById("payment-failure-view").hidden = true;
    document.getElementById("payment-success-view").hidden = false;
    document.getElementById("checkout-step-subtitle").textContent =
      "Order placed! Download or print your GST invoice below.";

    const etaLabelEl = document.getElementById("conf-eta-label");
    const etaTimeEl = document.getElementById("conf-eta-time");
    const confIdEl = document.getElementById("conf-order-id");
    if (etaLabelEl) {
      etaLabelEl.textContent = order.orderType === "delivery" ? "delivery" : "preparation";
    }
    if (etaTimeEl) etaTimeEl.textContent = order.eta;
    if (confIdEl) confIdEl.textContent = order.orderId;

    renderInvoicePaper(order);
    showToast(`Order ${order.orderId} confirmed!`);
  }

  function renderInvoicePaper(order) {
    const paper = document.getElementById("invoice-paper");
    if (!paper) return;
    const isPaid = order.payment.status === "PAID";
    const typeLabels = {
      delivery: "Home Delivery",
      takeaway: "Takeaway Pickup",
      "dine-in": `Dine-in${order.tableNo ? ` (Table ${order.tableNo})` : ""}`,
    };

    paper.innerHTML = `
      <div class="invoice-top">
        <div class="invoice-brand">
          <h3>${escapeHtml(CFG.brand.name)}</h3>
          <p>${escapeHtml(CFG.brand.address)}</p>
          <p>Phone: ${escapeHtml(CFG.brand.phone)} | Email: ${escapeHtml(CFG.brand.email)}</p>
          <p><strong>GSTIN:</strong> ${escapeHtml(CFG.brand.gstin)} | <strong>FSSAI:</strong> ${escapeHtml(CFG.brand.fssai)}</p>
        </div>
        <div class="invoice-meta">
          <p><strong>TAX INVOICE</strong></p>
          <p><strong>Order ID:</strong> ${escapeHtml(order.orderId)}</p>
          <p><strong>Date:</strong> ${escapeHtml(order.dateTimeStr)}</p>
          <p><strong>Order Type:</strong> ${escapeHtml(typeLabels[order.orderType] || order.orderType)}</p>
        </div>
      </div>

      <div class="invoice-parties">
        <div>
          <h4>Billed To</h4>
          <p><strong>${escapeHtml(order.customer.name)}</strong></p>
          <p>Phone: ${escapeHtml(order.customer.phone)}</p>
          <p>Email: ${escapeHtml(order.customer.email)}</p>
          ${order.customer.address ? `<p>Address: ${escapeHtml(order.customer.address)}</p>` : ""}
          ${order.instructions ? `<p><em>Note: ${escapeHtml(order.instructions)}</em></p>` : ""}
        </div>
        <div>
          <h4>Payment Details</h4>
          <p><strong>Method:</strong> ${escapeHtml(order.payment.method)}</p>
          <p><strong>Transaction ID:</strong> ${escapeHtml(order.payment.transactionId)}</p>
          <p><strong>Status:</strong> <span class="payment-status-tag ${isPaid ? "" : "pending"}">${escapeHtml(order.payment.status)}</span></p>
          <p><strong>Est. Time:</strong> ${escapeHtml(order.eta)}</p>
        </div>
      </div>

      <table class="invoice-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Item Description</th>
            <th class="num">Qty</th>
            <th class="num">Rate</th>
            <th class="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${order.bill.items
            .map(
              (it, idx) => `
            <tr>
              <td>${idx + 1}</td>
              <td>${escapeHtml(it.name)}</td>
              <td class="num">${it.qty}</td>
              <td class="num">${formatCurrencyFixed(it.price)}</td>
              <td class="num">${formatCurrencyFixed(it.lineTotal)}</td>
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>

      <div class="invoice-totals-box">
        <div class="summary-line"><span>Subtotal</span><span>${formatCurrencyFixed(order.bill.subtotal)}</span></div>
        ${
          order.bill.discount > 0
            ? `<div class="summary-line"><span>Discount (${escapeHtml(order.bill.appliedCoupon.code)})</span><span>−${formatCurrencyFixed(order.bill.discount)}</span></div>`
            : ""
        }
        <div class="summary-line"><span>Taxable Value</span><span>${formatCurrencyFixed(order.bill.taxableAmount)}</span></div>
        <div class="summary-line"><span>CGST @ 2.5%</span><span>${formatCurrencyFixed(order.bill.cgst)}</span></div>
        <div class="summary-line"><span>SGST @ 2.5%</span><span>${formatCurrencyFixed(order.bill.sgst)}</span></div>
        ${
          order.orderType === "delivery"
            ? `<div class="summary-line"><span>Delivery Charge</span><span>${
                order.bill.deliveryCharge === 0 ? "FREE" : formatCurrencyFixed(order.bill.deliveryCharge)
              }</span></div>`
            : ""
        }
        <div class="summary-line grand"><span>Grand Total</span><span>${formatCurrencyFixed(order.bill.grandTotal)}</span></div>
      </div>

      <div class="invoice-footer-note">
        <p>Thank you for dining with ${escapeHtml(CFG.brand.name)}! This is a computer-generated GST invoice.</p>
      </div>
    `;
  }

  function downloadInvoicePdf() {
    const order = state.lastOrder;
    if (!order) return;

    if (!window.jspdf || !window.jspdf.jsPDF) {
      showToast("Opening print dialog to save as PDF...");
      window.print();
      return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    let y = 48;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(184, 74, 39);
    doc.text(CFG.brand.name, 42, y);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(75, 64, 58);
    y += 16;
    doc.text(CFG.brand.address, 42, y);
    y += 13;
    doc.text(`Phone: ${CFG.brand.phone}  |  GSTIN: ${CFG.brand.gstin}`, 42, y);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(31, 23, 20);
    doc.text("TAX INVOICE", 553, 48, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(`Order ID: ${order.orderId}`, 553, 64, { align: "right" });
    doc.text(`Date: ${order.dateTimeStr}`, 553, 77, { align: "right" });

    y += 14;
    doc.setDrawColor(31, 23, 20);
    doc.setLineWidth(1.2);
    doc.line(42, y, 553, y);

    y += 20;
    doc.setFont("helvetica", "bold");
    doc.text("Billed To:", 42, y);
    doc.text("Payment Info:", 320, y);

    doc.setFont("helvetica", "normal");
    y += 14;
    doc.text(order.customer.name, 42, y);
    doc.text(`Method: ${order.payment.method}`, 320, y);
    y += 13;
    doc.text(`Phone: ${order.customer.phone}`, 42, y);
    doc.text(`Txn ID: ${order.payment.transactionId}`, 320, y);
    y += 13;
    doc.text(`Email: ${order.customer.email}`, 42, y);
    doc.text(`Status: ${order.payment.status}`, 320, y);
    if (order.customer.address) {
      y += 13;
      const addrLines = doc.splitTextToSize(`Address: ${order.customer.address}`, 250);
      doc.text(addrLines, 42, y);
      y += (addrLines.length - 1) * 12;
    }

    y += 24;
    doc.setFillColor(250, 246, 240);
    doc.rect(42, y - 12, 511, 20, "F");
    doc.setFont("helvetica", "bold");
    doc.text("Item", 48, y + 2);
    doc.text("Qty", 350, y + 2, { align: "right" });
    doc.text("Rate (INR)", 445, y + 2, { align: "right" });
    doc.text("Amount (INR)", 547, y + 2, { align: "right" });

    y += 18;
    doc.setFont("helvetica", "normal");
    order.bill.items.forEach((it) => {
      doc.text(it.name, 48, y);
      doc.text(String(it.qty), 350, y, { align: "right" });
      doc.text(it.price.toFixed(2), 445, y, { align: "right" });
      doc.text(it.lineTotal.toFixed(2), 547, y, { align: "right" });
      y += 16;
    });

    y += 8;
    doc.setDrawColor(212, 194, 173);
    doc.setLineWidth(0.7);
    doc.line(320, y, 553, y);
    y += 16;

    const addTotalRow = (label, val, bold = false) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(bold ? 11 : 9.5);
      doc.text(label, 340, y);
      doc.text(`INR ${val.toFixed(2)}`, 547, y, { align: "right" });
      y += bold ? 18 : 14;
    };

    addTotalRow("Subtotal", order.bill.subtotal);
    if (order.bill.discount > 0) {
      addTotalRow(`Discount (${order.bill.appliedCoupon.code})`, -order.bill.discount);
    }
    addTotalRow("CGST (2.5%)", order.bill.cgst);
    addTotalRow("SGST (2.5%)", order.bill.sgst);
    if (order.orderType === "delivery") {
      addTotalRow("Delivery Charge", order.bill.deliveryCharge);
    }
    doc.line(320, y - 6, 553, y - 6);
    y += 6;
    addTotalRow("Grand Total", order.bill.grandTotal, true);

    y += 18;
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(107, 94, 86);
    doc.text(
      `Thank you for ordering from ${CFG.brand.name}! Estimated time: ${order.eta}.`,
      297,
      y,
      { align: "center" }
    );

    doc.save(`Heisenberg-Restaurant-Invoice-${order.orderId}.pdf`);
    showToast("Invoice PDF downloaded!");
  }

  function launchRazorpayOrSimulator(customer, bill) {
    // If a live Razorpay test key is configured in config.js, launch Razorpay SDK
    if (CFG.payment.razorpayKeyId && typeof window.Razorpay === "function") {
      const options = {
        key: CFG.payment.razorpayKeyId,
        amount: Math.round(bill.grandTotal * 100), // in paise
        currency: "INR",
        name: CFG.payment.merchantName,
        description: "Heisenberg Restaurant Food Order",
        prefill: {
          name: customer.name,
          email: customer.email,
          contact: customer.phone,
        },
        theme: { color: CFG.payment.themeColor },
        handler: function (response) {
          finalizeOrderSuccess(customer, bill, {
            method: `${customer.method} (Razorpay Test)`,
            transactionId: response.razorpay_payment_id || `rzp_test_${Date.now()}`,
            status: "PAID",
          });
        },
        modal: {
          ondismiss: function () {
            showPaymentFailure("Payment window was closed before completion.");
          },
        },
      };
      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (resp) => {
        showPaymentFailure(resp.error?.description || "Payment declined by test gateway.");
      });
      rzp.open();
      return;
    }

    // Otherwise open built-in Interactive Razorpay Test Mode Simulator
    const simModal = document.getElementById("razorpay-sim-modal");
    const simMethod = document.getElementById("rzp-sim-method-label");
    const simAmount = document.getElementById("rzp-sim-amount");
    if (!simModal) return;

    if (simMethod) simMethod.textContent = `Paying via ${customer.method}`;
    if (simAmount) simAmount.textContent = formatCurrencyFixed(bill.grandTotal);
    simModal.hidden = false;

    const successBtn = document.getElementById("rzp-sim-success-btn");
    const failBtn = document.getElementById("rzp-sim-fail-btn");
    const cancelBtn = document.getElementById("rzp-sim-cancel");

    const cleanup = () => {
      simModal.hidden = true;
      successBtn.onclick = null;
      failBtn.onclick = null;
      cancelBtn.onclick = null;
    };

    successBtn.onclick = () => {
      cleanup();
      const randTxn = Math.random().toString(36).substring(2, 10).toUpperCase();
      finalizeOrderSuccess(customer, bill, {
        method: `${customer.method} (Razorpay Test)`,
        transactionId: `pay_test_${randTxn}`,
        status: "PAID",
      });
    };

    failBtn.onclick = () => {
      cleanup();
      showPaymentFailure(
        `Simulated ${customer.method} authorization failure in Razorpay Test Mode. No funds were charged.`
      );
    };

    cancelBtn.onclick = () => {
      cleanup();
      showPaymentFailure("Payment cancelled by user in Test Mode.");
    };
  }

  function initCheckout() {
    const closeBtn = document.getElementById("close-checkout-btn");
    const form = document.getElementById("checkout-form");
    const retryBtn = document.getElementById("retry-payment-btn");
    const changeMethodBtn = document.getElementById("change-method-btn");
    const printBtn = document.getElementById("print-bill-btn");
    const pdfBtn = document.getElementById("download-pdf-btn");
    const backBtn = document.getElementById("back-to-menu-btn");

    if (closeBtn) closeBtn.addEventListener("click", closeCheckoutModal);

    // Payment method radio switching
    document.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        document.querySelectorAll(".payment-option").forEach((opt) => {
          opt.classList.toggle("active", opt.contains(radio));
        });
        ["UPI", "Card", "NetBanking", "COD"].forEach((key) => {
          const panel = document.getElementById(`subpanel-${key}`);
          if (panel) panel.hidden = radio.value !== key;
        });
        const placeBtn = document.getElementById("place-order-btn");
        if (placeBtn) {
          placeBtn.textContent =
            radio.value === "COD" ? "Place Order (Cash on Delivery)" : "Pay & Place Order";
        }
      });
    });

    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const bill = computeBillSummary();
        if (bill.items.length === 0) {
          showToast("Your cart is empty.");
          closeCheckoutModal();
          return;
        }
        const customer = validateCheckoutForm();
        if (!customer) return;

        if (customer.method === "COD") {
          const codId = Math.floor(100000 + Math.random() * 900000);
          finalizeOrderSuccess(customer, bill, {
            method: "Cash on Delivery",
            transactionId: `COD-${codId}`,
            status: "CASH ON DELIVERY (PENDING)",
          });
        } else {
          launchRazorpayOrSimulator(customer, bill);
        }
      });
    }

    const backToForm = () => {
      document.getElementById("payment-failure-view").hidden = true;
      document.getElementById("checkout-form-view").hidden = false;
      document.getElementById("checkout-step-subtitle").textContent =
        "Complete your details and choose a payment method";
    };

    if (retryBtn) {
      retryBtn.addEventListener("click", () => {
        backToForm();
        const customer = validateCheckoutForm();
        const bill = computeBillSummary();
        if (customer && bill.items.length > 0 && customer.method !== "COD") {
          launchRazorpayOrSimulator(customer, bill);
        }
      });
    }

    if (changeMethodBtn) changeMethodBtn.addEventListener("click", backToForm);
    if (printBtn) printBtn.addEventListener("click", () => window.print());
    if (pdfBtn) pdfBtn.addEventListener("click", downloadInvoicePdf);
    if (backBtn) {
      backBtn.addEventListener("click", () => {
        closeCheckoutModal();
        document.getElementById("menu")?.scrollIntoView({ behavior: "smooth" });
      });
    }
  }

  // =========================================================================
  // Gallery & Lightbox
  // =========================================================================
  function renderGallery() {
    const grid = document.getElementById("gallery-grid");
    if (!grid) return;

    state.filteredGallery =
      state.galleryFilter === "All"
        ? GALLERY_ITEMS
        : GALLERY_ITEMS.filter((g) => g.category === state.galleryFilter);

    grid.innerHTML = state.filteredGallery
      .map(
        (item, idx) => `
      <button type="button" class="gallery-item" data-gallery-idx="${idx}" aria-label="View ${escapeHtml(item.title)} in lightbox">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy" />
        <div class="gallery-caption-overlay">
          <span>${escapeHtml(item.category)}</span>
          <strong>${escapeHtml(item.title)}</strong>
        </div>
      </button>
    `
      )
      .join("");
  }

  function openLightbox(idx) {
    const modal = document.getElementById("lightbox-modal");
    if (!modal || state.filteredGallery.length === 0) return;
    const total = state.filteredGallery.length;
    state.lightboxIndex = ((idx % total) + total) % total;
    const item = state.filteredGallery[state.lightboxIndex];

    document.getElementById("lightbox-img").src = item.image;
    document.getElementById("lightbox-img").alt = item.title;
    document.getElementById("lightbox-title").textContent = item.title;
    document.getElementById("lightbox-caption").textContent = item.caption;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    const modal = document.getElementById("lightbox-modal");
    if (modal) {
      modal.hidden = true;
      document.body.style.overflow = "";
    }
  }

  function initGallery() {
    renderGallery();

    document.querySelectorAll("[data-gallery-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.galleryFilter = btn.dataset.galleryFilter;
        document.querySelectorAll("[data-gallery-filter]").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });
        renderGallery();
      });
    });

    const grid = document.getElementById("gallery-grid");
    if (grid) {
      grid.addEventListener("click", (e) => {
        const card = e.target.closest("[data-gallery-idx]");
        if (card) openLightbox(Number(card.dataset.galleryIdx));
      });
    }

    document.getElementById("lightbox-close")?.addEventListener("click", closeLightbox);
    document
      .getElementById("lightbox-prev")
      ?.addEventListener("click", () => openLightbox(state.lightboxIndex - 1));
    document
      .getElementById("lightbox-next")
      ?.addEventListener("click", () => openLightbox(state.lightboxIndex + 1));

    document.getElementById("lightbox-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "lightbox-modal") closeLightbox();
    });
  }

  // =========================================================================
  // Customer Reviews Slider
  // =========================================================================
  function initReviewsSlider() {
    const track = document.getElementById("reviews-track");
    const dotsWrap = document.getElementById("reviews-dots");
    const prevBtn = document.getElementById("reviews-prev");
    const nextBtn = document.getElementById("reviews-next");
    if (!track || !dotsWrap) return;

    track.innerHTML = REVIEWS.map(
      (rev) => `
      <div class="review-slide">
        <article class="review-card">
          <div class="review-stars" aria-label="${rev.rating} out of 5 stars">
            ${"★".repeat(rev.rating)}${"☆".repeat(5 - rev.rating)}
          </div>
          <blockquote class="review-quote">“${escapeHtml(rev.quote)}”</blockquote>
          <div class="review-author">${escapeHtml(rev.name)}</div>
          <div class="review-meta">${escapeHtml(rev.role)} • ${escapeHtml(rev.date)}</div>
          <span class="review-dish-pill">Ordered: ${escapeHtml(rev.dish)}</span>
        </article>
      </div>
    `
    ).join("");

    dotsWrap.innerHTML = REVIEWS.map(
      (_, idx) => `
      <button type="button" class="carousel-dot ${idx === 0 ? "active" : ""}" data-rev-dot="${idx}" aria-label="Show review ${idx + 1}"></button>
    `
    ).join("");

    function goToReview(idx) {
      const total = REVIEWS.length;
      state.reviewsIndex = ((idx % total) + total) % total;
      track.style.transform = `translateX(-${state.reviewsIndex * 100}%)`;
      dotsWrap.querySelectorAll(".carousel-dot").forEach((dot, i) => {
        dot.classList.toggle("active", i === state.reviewsIndex);
      });
    }

    prevBtn?.addEventListener("click", () => goToReview(state.reviewsIndex - 1));
    nextBtn?.addEventListener("click", () => goToReview(state.reviewsIndex + 1));
    dotsWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rev-dot]");
      if (btn) goToReview(Number(btn.dataset.revDot));
    });
  }

  // =========================================================================
  // Table Reservation Form & Validation
  // =========================================================================
  function initReservationForm() {
    const form = document.getElementById("reservation-form");
    const successBox = document.getElementById("reservation-success");
    const newBtn = document.getElementById("new-reservation-btn");
    const dateInput = document.getElementById("res-date");

    if (dateInput) {
      const todayIso = new Date().toISOString().split("T")[0];
      dateInput.min = todayIso;
      dateInput.value = todayIso;
    }

    if (!form) return;

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      let isValid = true;
      const setErr = (id, msg) => {
        const el = document.getElementById(id);
        if (el) el.textContent = msg;
        if (msg) isValid = false;
      };

      const name = document.getElementById("res-name")?.value.trim() || "";
      const phone = document.getElementById("res-phone")?.value.trim() || "";
      const date = document.getElementById("res-date")?.value || "";
      const time = document.getElementById("res-time")?.value || "";
      const guests = Number(document.getElementById("res-guests")?.value || 0);

      setErr("err-res-name", name.length < 2 ? "Please enter your name." : "");
      setErr("err-res-phone", !/^\d{10}$/.test(phone) ? "Enter a valid 10-digit mobile number." : "");

      const todayStr = new Date().toISOString().split("T")[0];
      setErr("err-res-date", !date || date < todayStr ? "Choose today or a future date." : "");
      setErr("err-res-time", !time ? "Please select a dining slot." : "");
      setErr(
        "err-res-guests",
        guests < 1 || guests > 20 ? "Guests must be between 1 and 20." : ""
      );

      if (!isValid) return;

      const refId = `HR-TBL-${Math.floor(1000 + Math.random() * 9000)}`;
      const summary = document.getElementById("reservation-summary-text");
      const refEl = document.getElementById("reservation-ref-id");
      if (summary) {
        summary.textContent = `Thank you, ${name}! Your table for ${guests} ${
          guests === 1 ? "guest" : "guests"
        } is confirmed for ${date} at ${time}.`;
      }
      if (refEl) refEl.textContent = refId;

      form.hidden = true;
      if (successBox) successBox.hidden = false;
      showToast(`Table reserved (${refId})`);
    });

    if (newBtn) {
      newBtn.addEventListener("click", () => {
        form.reset();
        if (dateInput) dateInput.value = new Date().toISOString().split("T")[0];
        form.hidden = false;
        if (successBox) successBox.hidden = true;
      });
    }
  }

  // =========================================================================
  // Global Keyboard Shortcuts (Accessibility)
  // =========================================================================
  function initKeyboardAccessibility() {
    document.addEventListener("keydown", (e) => {
      const lightbox = document.getElementById("lightbox-modal");
      const cartDrawer = document.getElementById("cart-drawer");
      const checkoutModal = document.getElementById("checkout-modal");
      const rzpSim = document.getElementById("razorpay-sim-modal");

      if (e.key === "Escape") {
        if (lightbox && !lightbox.hidden) closeLightbox();
        else if (rzpSim && !rzpSim.hidden) rzpSim.hidden = true;
        else if (checkoutModal && !checkoutModal.hidden) closeCheckoutModal();
        else if (cartDrawer && !cartDrawer.hidden) closeCartDrawer();
      } else if (lightbox && !lightbox.hidden) {
        if (e.key === "ArrowLeft") openLightbox(state.lightboxIndex - 1);
        if (e.key === "ArrowRight") openLightbox(state.lightboxIndex + 1);
      }
    });
  }

  // =========================================================================
  // Boot Application
  // =========================================================================
  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initNavigationAndAnimations();
    initSpecialsCarousel();
    initMenuControls();
    initCartDrawer();
    initCheckout();
    initGallery();
    initReviewsSlider();
    initReservationForm();
    initKeyboardAccessibility();
  });
})();
