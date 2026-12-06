// GENERE par scripts/build-locales.js depuis config/markets.json - ne pas modifier a la main.
export type IntervalKey = "pronos" | "month";
export type PriceRow = { unitAmount: number; envKey: string; legacyEnvKey: string | null; priceId: string | null };
export const PRO_INTERVALS: IntervalKey[] = ["pronos","month"];
export const PRO_DEFAULT_INTERVAL: IntervalKey = "month";
export const PRO_PRICES: Record<string, { currency: string; intervals: Partial<Record<IntervalKey, PriceRow>> }> = {
  "fr": {
    "currency": "EUR",
    "intervals": {
      "pronos": {
        "unitAmount": 695,
        "envKey": "STRIPE_PRICE_ID_FR_PRONOS",
        "legacyEnvKey": null,
        "priceId": "price_1UjgrhCz0CerLuxw7qmh4Dc6"
      },
      "month": {
        "unitAmount": 995,
        "envKey": "STRIPE_PRICE_ID_FR_COMBINES",
        "legacyEnvKey": null,
        "priceId": "price_1UjgseCz0CerLuxwNVmNSdRy"
      }
    }
  },
  "gb": {
    "currency": "GBP",
    "intervals": {
      "pronos": {
        "unitAmount": 695,
        "envKey": "STRIPE_PRICE_ID_GB_PRONOS",
        "legacyEnvKey": null,
        "priceId": "price_1UjgrzCz0CerLuxwnAsa4k1Q"
      },
      "month": {
        "unitAmount": 995,
        "envKey": "STRIPE_PRICE_ID_GB_COMBINES",
        "legacyEnvKey": null,
        "priceId": "price_1UjgsnCz0CerLuxwH1Y9TNMf"
      }
    }
  },
  "mx": {
    "currency": "MXN",
    "intervals": {
      "pronos": {
        "unitAmount": 13900,
        "envKey": "STRIPE_PRICE_ID_MX_PRONOS",
        "legacyEnvKey": null,
        "priceId": "price_1UjgsJCz0CerLuxwF11Ig4BN"
      },
      "month": {
        "unitAmount": 19900,
        "envKey": "STRIPE_PRICE_ID_MX_COMBINES",
        "legacyEnvKey": null,
        "priceId": "price_1Ujgt9Cz0CerLuxwtQ4IeZbd"
      }
    }
  },
  "za": {
    "currency": "ZAR",
    "intervals": {
      "pronos": {
        "unitAmount": 13900,
        "envKey": "STRIPE_PRICE_ID_ZA_PRONOS",
        "legacyEnvKey": null,
        "priceId": "price_1UjgsUCz0CerLuxwPcLGj8tJ"
      },
      "month": {
        "unitAmount": 19900,
        "envKey": "STRIPE_PRICE_ID_ZA_COMBINES",
        "legacyEnvKey": null,
        "priceId": "price_1UjgtJCz0CerLuxwaOmTsy5f"
      }
    }
  },
  "us": {
    "currency": "USD",
    "intervals": {
      "pronos": {
        "unitAmount": 695,
        "envKey": "STRIPE_PRICE_ID_US_PRONOS",
        "legacyEnvKey": null,
        "priceId": "price_1UjgsBCz0CerLuxwWPP1DOme"
      },
      "month": {
        "unitAmount": 995,
        "envKey": "STRIPE_PRICE_ID_US_COMBINES",
        "legacyEnvKey": null,
        "priceId": "price_1UjgszCz0CerLuxwfTdevg3w"
      }
    }
  }
};
