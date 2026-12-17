# AISA™ — App Store & Play Store Review Notes (`v1.0.15`)

Use this checklist and copy-paste review guide when submitting **`AISA™`** (`com.uwo.aisa`, App Store ID `6779135418`, `v1.0.15`, iOS `buildNumber: 62`, Android `versionCode: 148`).

---

## 1. Demo Account Credentials (Fill in App Store Connect / Play Console)

Create a dedicated non-admin test account on `https://aisa24.com/signup` before submitting (do **not** commit real passwords to Git):

- **Email:** `<reviewer-demo-email@aisa24.com>`
- **Password:** `<strong-demo-password>`
- **Plan:** `Free` (so reviewers can test upgrading to `Plus` / `Pro` via Sandbox IAP)

---

## 2. Copy-Paste Notes for Apple App Review

```text
Thank you for reviewing AISA™ v1.0.15.

1. Sign-In & Guest Access:
- You may test AI chat as a guest (up to 4 free messages) or sign in using:
  - Email/Password (demo account provided in the Sign-In Information section above)
  - Sign in with Apple (native AuthenticationServices)
  - Sign in with Google

2. Auto-Renewable Subscriptions (StoreKit / Apple In-App Purchase):
- Open the sidebar drawer → "Upgrade Plan" (or tap Plans from Profile).
- Four approved auto-renewable subscriptions are available via native StoreKit:
  • AISA™ Plus (Monthly) — Product ID: aisa_creator
  • AISA™ Plus (Yearly) — Product ID: aisa_creator_yearly
  • AISA™ Pro (Monthly) — Product ID: Aisa_Startup
  • AISA™ Pro (Yearly) — Product ID: aisa_startup_yearly
- Purchases are verified server-side against Apple's receipt verification service before activating benefits.
- Tap "Restore App Store Purchases" at the bottom of the Plans screen to restore active subscriptions.
- Terms of Use (EULA) and Privacy Policy links are provided directly on the Plans screen and in Profile → Privacy & Terms.

3. Account Deletion (Guideline 5.1.1(v)):
- Sign in → open Profile → scroll to "Delete Account" to permanently delete the account, chat history, reminders, tasks, notifications, and uploaded media from cloud storage.

4. Permissions Used:
- Camera & Photo Library: Capture or pick images/documents for AI chat analysis and update profile avatar.
- Photo Library Add Only: Save generated or shared media from chats to Photos.
- Microphone & Speech Recognition: Dictate messages and use Live Voice conversation mode.
```

---

## 3. Pre-Submission Checklist (iOS)

- [ ] Demo email/password verified working on `https://aisa24.com` and in TestFlight build `62`.
- [ ] All 4 subscriptions (`aisa_creator`, `aisa_creator_yearly`, `Aisa_Startup`, `aisa_startup_yearly`) verified **Approved** in App Store Connect.
- [ ] `aisa_voice_topup` hidden on iOS for `v1.0.15` (confirmed in `src/app/plans.tsx` & `src/services/appleIapService.ts`).
- [ ] Privacy Policy (`https://aisa24.com/privacy`) and Terms of Use (`https://aisa24.com/terms`) live and reachable.
- [ ] App Privacy nutrition labels in App Store Connect match actual data collection (Email, Name, User Content / Chat & Media, Identifiers).
