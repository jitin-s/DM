// DevilMotion Ad Engine Configuration
// Set ADS_ENABLED to true to enable advertising.
export const ADS_ENABLED = true;

// Adsterra Smartlink (Direct Link) - High CTR, attractive conversion triggers
export const ADSTERRA_SMARTLINK = "https://araplhn.org/4/7ea7959f2e2fd21bb3a079343ba7a03f";

export const AD_CONFIG = {
  // Monetag (DISABLED by user request)
  monetag: {
    enabled: false,
    directLink: "",
    vignetteZone: "",
    popunderZone: "",
    pushZone: "",
  },
  // Adsterra (ACTIVE - clean banners, smartlinks & dismissible popups; Popunder disabled)
  adsterra: {
    enabled: true,
    popunderEnabled: false, // Disabled: prevents opening unwanted new tabs on random screen clicks
    smartlink: ADSTERRA_SMARTLINK,
    popunderScript: "",
    socialBarScript: "https://bauval.org/14/08f428f8ca2952fb932467bef2db4a47",
    nativeBanner: {
      containerId: "container-16be909fc62f62037ec1196397278a57",
      script: "https://bauval.org/21/16be909fc62f62037ec1196397278a57",
    },
    banner300x250: {
      key: "68b1b298ad50cf3bdfa7afb13018d1df",
      script: "https://bauval.org/22/68b1b298ad50cf3bdfa7afb13018d1df",
      width: 300,
      height: 250,
    },
  },
};



