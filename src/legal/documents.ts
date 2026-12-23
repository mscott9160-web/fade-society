// Generated from docs/legal by scripts/legal-documents.mjs. Don't edit by hand.
import type { LegalBlock } from "./types";

export const legalDocuments: Record<"privacy" | "terms", LegalBlock[]> = {
  privacy: [
    { kind: "h1", text: "Fade Society Privacy Policy" },
    { kind: "p", text: "**Effective date:** [date of launch]" },
    {
      kind: "p",
      text: "Fade Society helps people find a barber, book appointments and message their barber. This policy explains what we collect, why, who we share it with, and the choices you have. We wrote it in plain language. If something is unclear, email us at [privacy contact email].",
    },
    {
      kind: "p",
      text: '"Fade Society", "we" and "us" mean [legal name of the business], [mailing address].',
    },
    { kind: "h2", text: "The short version" },
    {
      kind: "item",
      depth: 0,
      text: "We collect what the app needs to book appointments and let you talk to your barber. Nothing more.",
    },
    {
      kind: "item",
      depth: 0,
      text: "We don't sell your information, show ads, or use tracking or advertising tools.",
    },
    {
      kind: "item",
      depth: 0,
      text: "Barbers you book with see your name, your appointments and the messages you send them.",
    },
    {
      kind: "item",
      depth: 0,
      text: "You can delete your account at any time from **Settings → Delete account** in the app, or at [web address]/delete-account.",
    },
    { kind: "h2", text: "What we collect" },
    { kind: "p", text: "**Your account**" },
    {
      kind: "item",
      depth: 0,
      text: "Email address and password. Your password is stored scrambled (hashed) by our sign-in provider, and we can't read it.",
    },
    { kind: "item", depth: 0, text: "The name you choose to show." },
    { kind: "p", text: "**Appointments**" },
    {
      kind: "item",
      depth: 0,
      text: "The barber, service, time and status of each appointment (requested, confirmed, completed, cancelled).",
    },
    { kind: "item", depth: 0, text: "A short booking reference." },
    { kind: "p", text: "**Messages**" },
    {
      kind: "item",
      depth: 0,
      text: "Messages between you and a barber, and when they were sent and read.",
    },
    { kind: "p", text: "**Reviews**" },
    {
      kind: "item",
      depth: 0,
      text: 'The stars and comment you leave after a visit. Reviews are shown to other signed-in people with your first name and last initial (for example "Jamie R.").',
    },
    { kind: "p", text: "**Safety**" },
    {
      kind: "item",
      depth: 0,
      text: "If you report a message, person or review, we keep the report, the reason you gave, and a copy of what you reported.",
    },
    {
      kind: "item",
      depth: 0,
      text: "If you block someone, we keep that so they can't message you.",
    },
    { kind: "p", text: "**Reminders**" },
    {
      kind: "item",
      depth: 0,
      text: "If you turn on appointment reminders on a phone, a notification token for that phone. It lets us send reminders to that phone only.",
    },
    {
      kind: "item",
      depth: 0,
      text: "Whether you want reminders. If you have them on, we send reminder emails to your account email.",
    },
    { kind: "p", text: "**Barber applications** (barbers only)" },
    {
      kind: "item",
      depth: 0,
      text: "Your shop's name and address, a phone number, services and prices, and anything else you choose to tell us. Examples are a specialty, an Instagram or portfolio link, or a note. We use the phone number only to check your application, and clients never see it.",
    },
    { kind: "p", text: "**On your device**" },
    {
      kind: "item",
      depth: 0,
      text: "Your sign-in session, so you stay signed in, and the notification token if you turned on reminders. Signing out removes them from the device.",
    },
    { kind: "p", text: "**Records of important actions**" },
    {
      kind: "item",
      depth: 0,
      text: "A record when someone books, cancels, reports, or applies to be a barber, so we can investigate problems and abuse.",
    },
    { kind: "p", text: "**Crash reports**" },
    {
      kind: "item",
      depth: 0,
      text: "If the app crashes, a short technical report: the error, the screen's code location, your phone type (iOS, Android or web), the app version, and your account if you were signed in. Email addresses and long numbers are removed before it is sent. We use it only to fix the app.",
    },
    { kind: "p", text: "**What we don't collect**" },
    {
      kind: "item",
      depth: 0,
      text: "Your location, contacts, photos or payment details. Fade Society doesn't take payments, and you pay your barber directly.",
    },
    {
      kind: "item",
      depth: 0,
      text: "Analytics, advertising IDs or tracking across other apps and websites.",
    },
    { kind: "h2", text: "How we use it" },
    {
      kind: "item",
      depth: 0,
      text: "To run the service: create your account, show barbers and open times, book and change appointments, deliver messages, and show reviews.",
    },
    {
      kind: "item",
      depth: 0,
      text: "To send what you asked for: appointment reminders and password reset codes.",
    },
    {
      kind: "item",
      depth: 0,
      text: "To keep people safe: review reports, act on abuse, and check barbers before they can be listed.",
    },
    { kind: "item", depth: 0, text: "To fix problems and keep the service secure." },
    {
      kind: "p",
      text: "We don't use your information for advertising, and we don't make automated decisions about you that have legal or similarly significant effects.",
    },
    { kind: "h2", text: "Who sees your information" },
    {
      kind: "p",
      text: "**Barbers you book with** see your display name, your appointments with them, the messages you send them, and your reviews of them. **Clients who book with a barber** see that barber's name, shop, services, open times, reviews and replies.",
    },
    {
      kind: "p",
      text: "**Other signed-in people** can see reviews, with your first name and last initial.",
    },
    {
      kind: "p",
      text: "**Service providers** that run parts of Fade Society for us, only to provide the service and under their own privacy and security commitments:",
    },
    { kind: "row", cells: ["Provider", "What they do", "What they handle"], header: true },
    {
      kind: "row",
      cells: ["Supabase", "Database, sign-in and server functions", "Everything above"],
      header: false,
    },
    {
      kind: "row",
      cells: [
        "Expo (650 Industries)",
        "Delivers phone notifications to Apple and Google",
        "Notification tokens and reminder text",
      ],
      header: false,
    },
    {
      kind: "row",
      cells: [
        "Apple and Google",
        "Deliver notifications to your phone",
        "Notification tokens and reminder text",
      ],
      header: false,
    },
    {
      kind: "row",
      cells: ["[Resend]", "Sends reminder emails", "Your email address and reminder text"],
      header: false,
    },
    {
      kind: "row",
      cells: ["[web host]", "Hosts the web version of the app", "Standard web request information"],
      header: false,
    },
    {
      kind: "p",
      text: "**When the law requires it,** or to protect someone's safety, we may share information with authorities. We'll tell you unless we're not allowed to.",
    },
    {
      kind: "p",
      text: "**If Fade Society is sold or merged,** your information may move to the new owner. This policy would still apply to it unless you agree otherwise.",
    },
    {
      kind: "p",
      text: "We don't sell or rent your personal information, and we don't share it for advertising.",
    },
    { kind: "h2", text: "How long we keep it" },
    {
      kind: "item",
      depth: 0,
      text: "**While you have an account,** we keep your information so the app works.",
    },
    { kind: "item", depth: 0, text: "**When you delete your account:**" },
    {
      kind: "item",
      depth: 1,
      text: "your sign-in, profile, messages, conversations, reviews, blocks, reminder settings, notification tokens and barber application are deleted straight away;",
    },
    { kind: "item", depth: 1, text: "upcoming appointments are cancelled;" },
    {
      kind: "item",
      depth: 1,
      text: 'past appointments stay so the shop has a record of the visit, shown as "Deleted client" and with nothing that identifies you;',
    },
    {
      kind: "item",
      depth: 1,
      text: "reports stay so we can act on abuse, with your name removed;",
    },
    { kind: "item", depth: 1, text: "crash reports stay, no longer linked to you." },
    { kind: "item", depth: 0, text: "**Crash reports** are deleted after 90 days." },
    {
      kind: "item",
      depth: 0,
      text: "**Backups** of the database may keep deleted information for up to [number] days before it is overwritten.",
    },
    { kind: "h2", text: "Your choices and rights" },
    {
      kind: "item",
      depth: 0,
      text: "**See** your appointments, messages and reviews in the app, and turn reminders on or off. To change your name, email [support email].",
    },
    {
      kind: "item",
      depth: 0,
      text: "**Delete your account** in the app or at [web address]/delete-account.",
    },
    {
      kind: "item",
      depth: 0,
      text: "**Turn off reminders** in Settings, or turn off notifications for Fade Society in your phone's settings.",
    },
    {
      kind: "item",
      depth: 0,
      text: "**Ask us** for a copy of your information, to correct it, or to delete it, by emailing [privacy contact email]. We'll reply within 30 days. We may need to confirm it's really you.",
    },
    {
      kind: "p",
      text: "Some US states, including California, give residents specific rights over their personal information. We give these rights to everyone, wherever they live. We don't sell or share personal information for advertising, so there is nothing to opt out of.",
    },
    { kind: "h2", text: "Children" },
    {
      kind: "p",
      text: "Fade Society is not for children under 13, and we don't knowingly collect information from them. People under [18] need a parent or guardian's permission to use it. A parent can book for their child from their own account. If you think a child under 13 has given us information, email [privacy contact email] and we'll delete it.",
    },
    { kind: "h2", text: "Security" },
    {
      kind: "p",
      text: "Information is sent over encrypted connections. Access is limited by database rules, so people can only reach their own data, and only a few team members can reach the database. No service is perfectly secure. If a breach affects your information, we'll tell you and the authorities as the law requires.",
    },
    { kind: "h2", text: "Where your information is stored" },
    {
      kind: "p",
      text: "Fade Society is run from the United States, and your information is stored in [region of the database, for example the United States]. If you use it from elsewhere, your information is processed in the United States.",
    },
    { kind: "h2", text: "Changes to this policy" },
    {
      kind: "p",
      text: "If we change this policy in a way that matters, we'll tell you in the app or by email before the change takes effect. The effective date at the top shows the latest version.",
    },
    { kind: "h2", text: "Contact" },
    { kind: "p", text: "[legal name of the business] [mailing address] [privacy contact email]" },
  ],
  terms: [
    { kind: "h1", text: "Fade Society Terms of Service" },
    { kind: "p", text: "**Effective date:** [date of launch]" },
    {
      kind: "p",
      text: 'These terms are an agreement between you and [legal name of the business] ("Fade Society", "we", "us") about your use of the Fade Society app and website. By creating an account or using Fade Society, you agree to them. If you don\'t agree, please don\'t use it.',
    },
    { kind: "h2", text: "1. What Fade Society is" },
    {
      kind: "p",
      text: "Fade Society helps people find barbers, book appointments and message them. **Barbers are independent.** They are not our employees or agents, and we don't provide haircuts or any other service a barber offers. Your agreement for a cut is with your barber. We aren't part of it and aren't responsible for it, including its quality, safety, price or timing.",
    },
    {
      kind: "p",
      text: "Fade Society doesn't take payments. You pay your barber directly, on their terms.",
    },
    { kind: "h2", text: "2. Your account" },
    {
      kind: "item",
      depth: 0,
      text: "You must be at least 13. If you're under [18], you need a parent or guardian's permission.",
    },
    {
      kind: "item",
      depth: 0,
      text: "Give accurate information, keep your password private, and tell us at [support email] if you think someone else has used your account.",
    },
    { kind: "item", depth: 0, text: "You are responsible for what happens on your account." },
    {
      kind: "item",
      depth: 0,
      text: "One person per account. Don't create accounts for others without their permission. A parent can book for their child from their own account.",
    },
    { kind: "h2", text: "3. Booking, changing and cancelling" },
    {
      kind: "item",
      depth: 0,
      text: "When you request a time, it's held for you. The barber may confirm or decline it.",
    },
    {
      kind: "item",
      depth: 0,
      text: "Each barber sets their own cancellation policy, and the app shows it when you book. You agree to follow the policy of the barber you book with.",
    },
    {
      kind: "item",
      depth: 0,
      text: "Please cancel in the app if you can't make it, so the time can go to someone else.",
    },
    {
      kind: "item",
      depth: 0,
      text: "Open times and prices come from barbers. We try to keep them accurate but can't promise they are.",
    },
    { kind: "h2", text: "4. Barbers" },
    { kind: "p", text: "If you list yourself as a barber, you also agree that:" },
    {
      kind: "item",
      depth: 0,
      text: "the information in your application and profile is true, and you keep it up to date;",
    },
    {
      kind: "item",
      depth: 0,
      text: "you hold every licence and permit your state and city require, and you follow the laws that apply to your work, including health and safety rules;",
    },
    {
      kind: "item",
      depth: 0,
      text: "you set your own prices, hours and policies, and you honour the appointments you confirm;",
    },
    {
      kind: "item",
      depth: 0,
      text: "we may check your application by phone and against public records, and we decide whether to list you;",
    },
    {
      kind: "item",
      depth: 0,
      text: "you may reply to reviews, but you can't remove or change them. You can report a review that breaks these terms.",
    },
    { kind: "h2", text: "5. Reviews and messages" },
    {
      kind: "p",
      text: "Reviews and messages must be honest and respectful. You may not post anything that:",
    },
    {
      kind: "item",
      depth: 0,
      text: "is false or misleading, or a review of a visit that didn't happen;",
    },
    { kind: "item", depth: 0, text: "harasses, threatens, or is hateful toward anyone;" },
    { kind: "item", depth: 0, text: "is sexual, violent or otherwise inappropriate;" },
    { kind: "item", depth: 0, text: "shares someone else's private information;" },
    { kind: "item", depth: 0, text: "is spam or advertises something unrelated;" },
    { kind: "item", depth: 0, text: "breaks the law or someone else's rights." },
    {
      kind: "p",
      text: "You own what you write. You give us permission to store, show and send it as needed to run Fade Society: for example, showing your review on a barber's page. This permission ends when you delete it or your account, except for copies kept as explained in our Privacy Policy.",
    },
    {
      kind: "p",
      text: "We may remove content or hide reviews that break these terms. We review reports, usually within [24 hours]. You can block anyone you've talked with.",
    },
    { kind: "h2", text: "6. Things you must not do" },
    {
      kind: "item",
      depth: 0,
      text: "Use Fade Society for anything illegal, or to harm, deceive or impersonate anyone.",
    },
    {
      kind: "item",
      depth: 0,
      text: "Book times you don't intend to keep, or book to block a barber's schedule.",
    },
    {
      kind: "item",
      depth: 0,
      text: "Try to get into accounts or data that aren't yours, or interfere with the service. Examples are overloading it or getting around its security.",
    },
    { kind: "item", depth: 0, text: "Copy, scrape, or resell the service or its data." },
    { kind: "h2", text: "7. Ending your use" },
    {
      kind: "p",
      text: "You can delete your account at any time in **Settings → Delete account**. We may suspend or close an account that breaks these terms or puts others at risk. Where it's safe and fair, we'll tell you why first. Sections 5 (the permission for content kept as the Privacy Policy explains), 8, 9, 10 and 11 still apply after an account is closed.",
    },
    { kind: "h2", text: '8. The service is provided "as is"' },
    {
      kind: "p",
      text: 'We work to keep Fade Society running and accurate, but we provide it "as is" and "as available". We don\'t promise it will always be available, free of errors, or that any barber or appointment will meet your expectations. As far as the law allows, we disclaim all warranties not stated in these terms.',
    },
    { kind: "h2", text: "9. Limits on our responsibility" },
    { kind: "p", text: "As far as the law allows:" },
    {
      kind: "item",
      depth: 0,
      text: "we aren't responsible for what barbers or clients do, including services, injuries, property damage, no-shows or disputes between you;",
    },
    {
      kind: "item",
      depth: 0,
      text: "we aren't liable for indirect, incidental or consequential losses, such as lost income;",
    },
    {
      kind: "item",
      depth: 0,
      text: "our total liability to you for any claim about Fade Society is limited to the greater of US $50 or what you paid us in the 12 months before the claim. Fade Society is free for clients today.",
    },
    { kind: "p", text: "Some places don't allow these limits, so they may not all apply to you." },
    { kind: "h2", text: "10. Disputes" },
    {
      kind: "p",
      text: "Please contact us first at [support email]. Most problems can be sorted out quickly.",
    },
    {
      kind: "p",
      text: "If we can't resolve it, these terms are governed by the laws of [state], without regard to its conflict-of-law rules. Disputes go to the state or federal courts in [county, state], unless the law where you live gives you the right to bring them elsewhere. [Decide with a lawyer whether to add arbitration and a class-action waiver. This draft has neither.]",
    },
    { kind: "h2", text: "11. Changes" },
    {
      kind: "p",
      text: "We may update these terms. If a change matters, we'll tell you in the app or by email before it takes effect. If you keep using Fade Society after that, you accept the new terms.",
    },
    { kind: "h2", text: "12. Contact" },
    { kind: "p", text: "[legal name of the business] [mailing address] [support email]" },
    {
      kind: "p",
      text: "The App Store and Google Play have their own terms for downloading apps. Apple and Google aren't responsible for Fade Society or these terms.",
    },
  ],
};
