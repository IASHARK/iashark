// GENERE par scripts/build-locales.js depuis config/markets.json - ne pas modifier a la main.
export type IntervalKey = "week" | "month" | "year";
export type PriceMode = "payment" | "subscription";
export type PriceRow = { unitAmount: number; envKey: string; legacyEnvKey: string | null; priceId: string | null; open: boolean; mode: PriceMode };
export const PRO_INTERVALS: IntervalKey[] = ["week","month","year"];
export const PRO_DEFAULT_INTERVAL: IntervalKey = "month";
export const PRO_PRICES: Record<string, { currency: string; intervals: Partial<Record<IntervalKey, PriceRow>> }> = {
  "fr": {
    "currency": "EUR",
    "intervals": {
      "week": {
        "unitAmount": 499,
        "envKey": "STRIPE_PRICE_ID_FR_WEEK_ONCE",
        "legacyEnvKey": null,
        "priceId": null,
        "open": true,
        "mode": "payment"
      },
      "month": {
        "unitAmount": 1499,
        "envKey": "STRIPE_PRICE_ID_FR_MONTH",
        "legacyEnvKey": "STRIPE_PRICE_ID",
        "priceId": "price_1UUSrtCz0CerLuxwBRfjYjZB",
        "open": true,
        "mode": "subscription"
      },
      "year": {
        "unitAmount": 9900,
        "envKey": "STRIPE_PRICE_ID_FR_YEAR",
        "legacyEnvKey": null,
        "priceId": "price_1UUSruCz0CerLuxwdaafXZTc",
        "open": false,
        "mode": "subscription"
      }
    }
  },
  "gb": {
    "currency": "GBP",
    "intervals": {
      "week": {
        "unitAmount": 499,
        "envKey": "STRIPE_PRICE_ID_GB_WEEK_ONCE",
        "legacyEnvKey": null,
        "priceId": null,
        "open": false,
        "mode": "payment"
      },
      "month": {
        "unitAmount": 1499,
        "envKey": "STRIPE_PRICE_ID_GB_MONTH",
        "legacyEnvKey": null,
        "priceId": "price_1UHPIRCz0CerLuxwwMv0zpmY",
        "open": true,
        "mode": "subscription"
      },
      "year": {
        "unitAmount": 14900,
        "envKey": "STRIPE_PRICE_ID_GB_YEAR",
        "legacyEnvKey": null,
        "priceId": null,
        "open": false,
        "mode": "subscription"
      }
    }
  },
  "mx": {
    "currency": "MXN",
    "intervals": {
      "week": {
        "unitAmount": 6900,
        "envKey": "STRIPE_PRICE_ID_MX_WEEK_ONCE",
        "legacyEnvKey": null,
        "priceId": null,
        "open": true,
        "mode": "payment"
      },
      "month": {
        "unitAmount": 19900,
        "envKey": "STRIPE_PRICE_ID_MX_MONTH",
        "legacyEnvKey": null,
        "priceId": "price_1UHPKtCz0CerLuxwQHegdC33",
        "open": true,
        "mode": "subscription"
      },
      "year": {
        "unitAmount": 199000,
        "envKey": "STRIPE_PRICE_ID_MX_YEAR",
        "legacyEnvKey": null,
        "priceId": "price_1UHPKvCz0CerLuxwMfX8KdmC",
        "open": false,
        "mode": "subscription"
      }
    }
  },
  "za": {
    "currency": "ZAR",
    "intervals": {
      "week": {
        "unitAmount": 6900,
        "envKey": "STRIPE_PRICE_ID_ZA_WEEK_ONCE",
        "legacyEnvKey": null,
        "priceId": null,
        "open": true,
        "mode": "payment"
      },
      "month": {
        "unitAmount": 19900,
        "envKey": "STRIPE_PRICE_ID_ZA_MONTH",
        "legacyEnvKey": null,
        "priceId": "price_1UHPKxCz0CerLuxw9cieICvO",
        "open": true,
        "mode": "subscription"
      }
    }
  },
  "us": {
    "currency": "USD",
    "intervals": {
      "week": {
        "unitAmount": 499,
        "envKey": "STRIPE_PRICE_ID_US_WEEK_ONCE",
        "legacyEnvKey": null,
        "priceId": null,
        "open": true,
        "mode": "payment"
      },
      "month": {
        "unitAmount": 1999,
        "envKey": "STRIPE_PRICE_ID_US_MONTH",
        "legacyEnvKey": null,
        "priceId": "price_1UHPIGCz0CerLuxwjBlGekGk",
        "open": true,
        "mode": "subscription"
      }
    }
  }
};
