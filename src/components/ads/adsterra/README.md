# Adsterra Ads Integration for DevilMotion

This folder contains all isolated and modular components for **Adsterra** advertising on DevilMotion (`https://devilmotion.live`).

> **Status**: Popunder (click-anywhere new-tab redirects) **DISABLED** per user request.
> Active ads are clean, non-hijacking banners, Smartlink CTAs, Social Bar, and **Dismissible On-Page Popups with a Cut (`X`) option**.

---

## Ad Formats & User-Friendly Cut (`X`) Controls

1. **On-Page Popup Ad Modal (`AdsterraPopupModal.tsx`)**:
   - Centered responsive popup modal displaying the Adsterra 300x250 creative + VIP 4K Smartlink CTA.
   - Features a prominent **Cut (`X`)** button, **Close & Continue** link, Escape key support, and backdrop click-to-dismiss.
   - Never hijacks random screen clicks.

2. **Floating Corner / Bottom Popup Ad (`AdsterraFloatingPopup.tsx`)**:
   - Responsive floating banner card (`bottom-3 left-3 right-3` on mobile, `bottom-5 right-5` on desktop).
   - Features an always-visible **Cut (`X`)** button in the top-right corner.

3. **Medium Rectangle 300x250 (`AdsterraBanner300x250.tsx`)**:
   - Isolated `srcDoc` iframe with **Cut (`X`)** close button in the card header.

4. **Native Banner (`AdsterraNativeBanner.tsx`)**:
   - In-stream native recommendations with **Cut (`X`)** close button in the card header.

5. **VIP 4K Smartlink Banners & Buttons (`AdsterraSmartlinkButton.tsx`)**:
   - Interactive `VIP 4K` triggers with **Cut (`X`)** close button on banner variants.

6. **Social Bar**:
   - Loaded in `index.html` within `<body>`.

7. **Popunder**:
   - **Disabled & removed** from `index.html` and `adsConfig.ts`.
