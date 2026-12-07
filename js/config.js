/**
 * Heisenberg Restaurant — Global Configuration
 * ---------------------------------------------------------------------------
 * Edit restaurant details, tax rates, coupon codes, and Razorpay keys here.
 */

window.RESTAURANT_CONFIG = {
  brand: {
    name: "Heisenberg Restaurant",
    tagline: "Heritage South Indian & Coastal Craft Kitchen",
    city: "Bengaluru",
    established: 2016,
    phone: "+91 80 4123 7890",
    whatsapp: "+91 98450 67210",
    email: "hello@heisenbergrestaurant.in",
    address: "42, 12th Main Road, HAL 2nd Stage, Indiranagar, Bengaluru, Karnataka 560038",
    gstin: "29AAACK8429L1Z5",
    fssai: "11223344000567",
    hours: [
      { days: "Mon – Thu", time: "11:30 AM – 11:00 PM" },
      { days: "Fri – Sun", time: "11:30 AM – 11:45 PM" },
    ],
    mapEmbedUrl:
      "https://www.google.com/maps?q=12th+Main+Road+Indiranagar+Bengaluru+560038&output=embed",
    socials: {
      instagram: "https://instagram.com",
      facebook: "https://facebook.com",
      youtube: "https://youtube.com",
    },
  },

  currency: {
    symbol: "₹",
    locale: "en-IN",
  },

  billing: {
    gstRate: 0.05, // 5% GST (2.5% CGST + 2.5% SGST)
    cgstRate: 0.025,
    sgstRate: 0.025,
    deliveryFee: 49,
    freeDeliveryAbove: 799,
    prepTimeMins: {
      "dine-in": "20–25 mins",
      takeaway: "15–20 mins",
      delivery: "35–45 mins",
    },
  },

  // Supported promotional coupon codes
  coupons: {
    WELCOME10: {
      code: "WELCOME10",
      type: "percent",
      value: 10,
      minOrder: 299,
      maxDiscount: 300,
      description: "10% off on orders above ₹299 (up to ₹300)",
    },
    FEAST150: {
      code: "FEAST150",
      type: "flat",
      value: 150,
      minOrder: 899,
      maxDiscount: 150,
      description: "Flat ₹150 off on orders above ₹899",
    },
    SPICE20: {
      code: "SPICE20",
      type: "percent",
      value: 20,
      minOrder: 1200,
      maxDiscount: 350,
      description: "20% off on orders above ₹1,200 (up to ₹350)",
    },
  },

  /**
   * Payment Configuration (Razorpay TEST Mode)
   * -------------------------------------------------------------------------
   * To enable live Razorpay Checkout UI in test mode, replace `razorpayKeyId`
   * below with your own `rzp_test_XXXXXXXXXXXXXX` key from Razorpay Dashboard.
   * When left empty (""), the app launches the built-in Interactive Razorpay
   * Test Mode Simulator so you can test both Payment Success and Failure flows
   * locally without external API keys.
   */
  payment: {
    razorpayKeyId: "", // e.g. "rzp_test_1DP5mmOlF5G5ag"
    merchantName: "Heisenberg Restaurant Hospitality Pvt. Ltd.",
    themeColor: "#B84A27",
  },
};
