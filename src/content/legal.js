// client/src/content/legal.js
// Draft legal text for Tobbihub. Have a lawyer review it before relying on it.
// {operator} and {email} are filled from the Admin "Support and legal" card.

export const LEGAL_UPDATED = "December 2026";

export const fill = (text, cfg = {}) =>
  text
    .replaceAll("{operator}", cfg.operatorName || "the Tobbihub team")
    .replaceAll("{email}", cfg.contactEmail || "the contact address shown in the app");

export const LEGAL = {
  terms: {
    title: "Terms of Use",
    sections: [
      {
        h: "1. About Tobbihub",
        p: [
          "Tobbihub is a movie and TV discovery and streaming app and website operated by {operator}. By using Tobbihub you agree to these Terms. If you do not agree, please stop using it.",
        ],
      },
      {
        h: "2. What Tobbihub does",
        p: [
          "Tobbihub helps you find movies and TV shows and play them through third-party sources. We do not host or upload video files, and we do not control those sources. Availability and quality vary and can change at any time.",
          "Some titles, especially new cinema releases, may only be available as camera-recorded (CAM) copies. Any quality label we show is an estimate, not a promise.",
        ],
      },
      {
        h: "3. Using Tobbihub",
        p: [
          "Use Tobbihub for personal, non-commercial purposes only. Do not copy or scrape the service, interfere with how it works, try to access accounts or data that are not yours, or use it for anything unlawful. You are responsible for making sure your use is lawful where you live.",
        ],
      },
      {
        h: "4. Accounts and community content",
        p: [
          "If you create an account, keep your login details safe. You are responsible for activity under your account. Comments and ratings you post must be lawful and respectful. We may remove content or restrict accounts that break these Terms.",
        ],
      },
      {
        h: "5. Downloads",
        p: [
          "Where available, downloads are saved on your own device for personal offline viewing. You are responsible for your device storage and data costs, and for having the right to download and watch the content. We cannot guarantee that a download will finish, play, or match the quality you expect.",
        ],
      },
      {
        h: "6. Support and donations",
        p: [
          "Tobbihub may link to a Buy Me a Coffee page. Support is voluntary, is handled by that third-party service under its own terms, and does not give you extra rights or guaranteed features. Please contact that service for payment issues.",
        ],
      },
      {
        h: "7. Notifications",
        p: [
          "If you allow notifications, we may send announcements and updates. You can turn them off at any time in your phone settings.",
        ],
      },
      {
        h: "8. Disclaimer",
        p: [
          "Tobbihub is provided “as is” and “as available”. We do not promise that it will be uninterrupted or error-free, or that any title will be available.",
        ],
      },
      {
        h: "9. Limitation of liability",
        p: [
          "To the fullest extent allowed by law, {operator} is not liable for indirect or consequential loss, or for loss arising from third-party sources, links or content, or from your use of the service.",
        ],
      },
      {
        h: "10. Changes",
        p: [
          "We may update these Terms. The date at the top shows the latest version. Continuing to use Tobbihub after a change means you accept it.",
        ],
      },
      {
        h: "11. Contact",
        p: ["Questions about these Terms: {email}."],
      },
    ],
  },

  privacy: {
    title: "Privacy Policy",
    sections: [
      {
        h: "1. What we collect",
        p: [
          "Account details if you register, such as your name, email address and a protected form of your password.",
          "Things you do in the service, such as comments, ratings and your watchlist.",
          "Anonymous usage statistics, such as app opens and plays, and a push notification token if you allow notifications.",
          "Technical data our servers receive with every request, such as IP address, device type and request logs.",
          "Information kept only on your device, such as downloads, continue-watching, recent searches and settings. We do not receive this unless stated above.",
        ],
      },
      {
        h: "2. How we use it",
        p: [
          "To run Tobbihub, keep your account and watchlist working, send announcements you have allowed, understand how the service is used, keep it secure, and fix problems.",
        ],
      },
      {
        h: "3. Notifications",
        p: [
          "If you allow notifications, your device’s push token is stored on our server so we can send you announcements. Turning notifications off in your phone settings stops them. You can also email us to have a token removed.",
        ],
      },
      {
        h: "4. Third parties",
        p: [
          "We use TMDB for movie and TV information, and hosting, push-notification and database providers to run the service. Video players and sources load from third-party sites, which may collect their own data under their own policies. We do not control them.",
        ],
      },
      {
        h: "5. Retention and security",
        p: [
          "We keep data only as long as needed to run the service or meet legal duties. We use reasonable safeguards, but no system is completely secure.",
        ],
      },
      {
        h: "6. Your choices",
        p: [
          "You can clear app data on your device at any time. To access, correct or delete your account data or comments, email {email}.",
        ],
      },
      {
        h: "7. Children",
        p: [
          "Tobbihub is not directed at children under 13, and we do not knowingly collect their personal data.",
        ],
      },
      {
        h: "8. Applicable law",
        p: [
          "We aim to handle personal data in line with the laws that apply to us, including the Nigeria Data Protection Act 2023.",
        ],
      },
      {
        h: "9. Changes",
        p: [
          "We may update this policy. The date at the top shows the latest version.",
        ],
      },
      {
        h: "10. Contact",
        p: ["Privacy questions: {email}."],
      },
    ],
  },

  copyright: {
    title: "Copyright and Takedown",
    sections: [
      {
        h: "1. Our position",
        p: [
          "Tobbihub does not host or upload video files. Playback comes from third-party sources. We respect the rights of copyright owners and respond to valid notices.",
        ],
      },
      {
        h: "2. How to report content",
        p: [
          "To report content you believe infringes your copyright, email {email} with:",
          "(a) your name and contact details;",
          "(b) the work you say is infringed;",
          "(c) the title and page link in Tobbihub where it appears;",
          "(d) a statement that you believe in good faith the use is not authorised by the copyright owner, its agent or the law;",
          "(e) a statement that your information is accurate and that you are the owner or authorised to act for the owner;",
          "(f) your typed or written signature.",
        ],
      },
      {
        h: "3. What we do",
        p: [
          "We review complete notices promptly. Where a notice is valid, we may remove the title or link, disable access to it, and tell affected users. We may restrict the accounts of repeat infringers.",
        ],
      },
      {
        h: "4. Counter-notice",
        p: [
          "If you believe content was removed by mistake, email {email} with the title and link, why you believe it was a mistake, and your contact details. We will review it.",
        ],
      },
      {
        h: "5. False claims",
        p: ["Knowingly false notices may have legal consequences."],
      },
      {
        h: "6. Contact",
        p: ["Copyright notices: {email}."],
      },
    ],
  },
};
