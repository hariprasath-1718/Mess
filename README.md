# Heisenberg Restaurant — Heritage South Indian & Coastal Craft Kitchen

A complete, responsive, mobile-first restaurant website built with semantic **HTML5**, **CSS3** (custom properties, CSS Grid/Flexbox, light/dark mode, print stylesheet), and modular **Vanilla JavaScript** — featuring an interactive filterable menu, persistent shopping cart, GST billing, Razorpay Test Mode integration, and downloadable PDF invoices.

---

## Folder Structure

```text
/
├── index.html          # Main semantic HTML document (SEO + Open Graph + accessibility)
├── css/
│   └── styles.css      # Design system, light/dark themes, responsive layout, @media print CSS
├── js/
│   ├── config.js       # Brand profile, GST/delivery rules, coupons, Razorpay configuration
│   ├── menu-data.js    # Menu categories, 32 dishes, Chef's specials, gallery, customer reviews
│   └── app.js          # Interactive menu, cart drawer, checkout, payment flow, PDF/Print invoice
├── images/             # High-resolution local food, interior, and chef photography
└── README.md           # Setup, customization, and payment configuration guide
```

---

## Quick Start (Run Locally)

Because this project uses zero build tools, you can serve it directly with Python, Node, or any static file server:

### Option 1: Python (Recommended)
```bash
python -m http.server 8080
```
Open **http://localhost:8080** in your browser.

### Option 2: Node.js
```bash
npx serve . -p 8080
```

### Option 3: VS Code Live Server
Open `index.html` and click **Go Live**.

---

## How to Customize

### 1. Edit Menu Items, Prices & Images
Open `js/menu-data.js`:
- **`MENU_CATEGORIES`**: Add or reorder category tabs (`Starters`, `Main Course`, `Biryani`, `Breads`, `Desserts`, `Beverages`).
- **`MENU_ITEMS`**: Each dish is a plain object:
  ```js
  {
    id: "st-1",
    name: "Kundapur Chicken Ghee Roast",
    category: "Starters",
    description: "Succulent boneless chicken slow-roasted in pure A2 cow ghee...",
    price: 365,            // Price in INR (₹)
    isVeg: false,          // true = Veg (green dot), false = Non-Veg (red triangle)
    spiceLevel: 3,         // 1 = Mild, 2 = Medium, 3 = Hot
    rating: 4.9,
    reviewsCount: 342,
    bestseller: true,
    image: "images/starter-chicken.jpg",
    alt: "Kundapur Chicken Ghee Roast in a hammered copper bowl"
  }
  ```
- **`SPECIAL_OFFERS`**, **`GALLERY_ITEMS`**, and **`REVIEWS_DATA`** are also in `js/menu-data.js`.

### 2. Edit Restaurant Info, Coupons & Tax Rates
Open `js/config.js`:
- Update `brand` (name, address, phone, email, GSTIN, FSSAI, opening hours, Google Maps embed URL).
- Update `billing` (`cgstRate`, `sgstRate`, `deliveryFee`, `freeDeliveryAbove`).
- Add or edit promotional coupon codes under `coupons` (`WELCOME10`, `FEAST150`, `SPICE20`).

### 3. Adding Real Razorpay Keys (TEST or LIVE)
1. Sign in to the [Razorpay Dashboard](https://dashboard.razorpay.com/) and switch to **Test Mode** (or Live Mode for production).
2. Navigate to **Account & Settings → API Keys → Generate Key**.
3. Copy your **Key ID** (e.g., `rzp_test_1DP5mmOlF5G5ag`).
4. Open `js/config.js` and paste it into `payment.razorpayKeyId`:
   ```js
   payment: {
     razorpayKeyId: "rzp_test_YOUR_KEY_HERE",
     merchantName: "Heisenberg Restaurant Hospitality Pvt. Ltd.",
     themeColor: "#B84A27",
   }
   ```
5. **Note on Production Security**: For live production payments, create Razorpay Orders (`order_id`) on a backend server using your Key Secret and verify the `razorpay_signature` server-side via webhook or verification endpoint before fulfilling the order.

When `razorpayKeyId` is left blank (`""`), the checkout launches the built-in **Interactive Razorpay Test Mode Simulator** so you can test both **Payment Success** and **Payment Failure** flows locally with zero setup.

---

## Features Implemented

- **Hero, About Us, Specials Carousel, Gallery Lightbox, Reviews Slider, Reservation Form, Contact & Map**
- **Interactive Menu**: Category tabs (`All`, `Starters`, `Main Course`, `Biryani`, `Breads`, `Desserts`, `Beverages`), search bar, Veg/Non-Veg/Bestseller filters, price/rating sorting, quantity `+/-` steppers on every card
- **Cart Drawer (`localStorage` persisted)**: Dine-in / Takeaway / Home Delivery selector, conditional delivery address fields, special instructions, coupon validation
- **Checkout & Billing**: Customer form validation, itemized bill summary with 5% GST (`2.5% CGST + 2.5% SGST`), UPI / Card / Net Banking / COD options, Razorpay Test Mode flow with success & failure screens
- **Invoice & Export**: Tax invoice with Order ID, timestamp, itemized breakdown, payment status, **Download Invoice as PDF** (`jsPDF`), and **Print Bill** (`@media print` CSS)
- **UX & Accessibility**: Warm terracotta/gold theme, Dark/Light mode toggle, semantic HTML landmarks, keyboard support (`Escape`, arrow keys in lightbox), mobile-first responsive layout
