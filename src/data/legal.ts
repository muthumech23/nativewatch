/**
 * Terms of Use and Privacy Policy text. DRAFT: must be reviewed by a lawyer or school counsel before public launch.
 * Keep each section short: phones show two sections per screen (see LegalPage).
 * Privacy statements must match what the app and server really do. Update them when behaviour changes.
 */
export interface LegalSection {
  title: string;
  body: string;
}

export const TERMS: LegalSection[] = [
  {
    title: '1. About this app',
    body: 'Bioglow NativeWatch is a free community education tool built by Infinite Robotics 96 (FIRST LEGO League team 66080) for Lake County and Cook County, Illinois. By using it you agree to these terms. If you are under 18, use it with a parent or guardian’s permission. Children under 13 may not create an account.',
  },
  {
    title: '2. Information only',
    body: 'Plant identifications come from an automated service (Pl@ntNet) and can be wrong. Invasive plant lists, removal steps and native plant suggestions are general educational information. They are not professional botanical, ecological, legal or medical advice, and we do not promise they are accurate, complete or current.',
  },
  {
    title: '3. Your safety',
    body: 'Handling plants can cause injury, rashes or allergic reactions. Some plants, such as wild parsnip, can burn skin. Wear gloves and long sleeves, never eat or touch a plant you cannot identify, and avoid steep, wet or unsafe ground. You remove or handle plants at your own risk.',
  },
  {
    title: '4. Property and the law',
    body: 'Only remove plants from land you own or have permission to work on. Do not dig up or collect plants in forest preserves, parks or private property without permission. Follow local rules, disposal instructions and product labels. Our invasive list is a community reference, not an official or legal list. Confirm plans with the Lake County Forest Preserves or a licensed professional.',
  },
  {
    title: '5. What you submit',
    body: 'You are responsible for the photos and details you submit. Do not upload anything unlawful, or personal information about other people. You allow us to process your photo, scan result and location to run the service.',
  },
  {
    title: '6. Other services',
    body: 'Plant identification is provided by Pl@ntNet. Invasive plant reports are made on EDDMapS, a separate service with its own account and terms. If you sign in with Google or Apple, their terms also apply. We do not control these services and are not responsible for them.',
  },
  {
    title: '7. Fair use',
    body: 'Do not misuse the app, bypass scan limits, scrape it, or interfere with it. Guests get a limited number of free scans each day. We may limit, suspend or remove access, change features, or stop the service at any time.',
  },
  {
    title: '8. No warranty',
    body: 'The app is provided “as is” and “as available”, without warranties of any kind. We do not promise it will be uninterrupted, error-free or fit for any particular purpose.',
  },
  {
    title: '9. Limit of liability',
    body: 'To the fullest extent the law allows, Infinite Robotics 96, its student members, coaches, mentors, sponsors and volunteers are not liable for any injury, property damage, loss or claim arising from use of, or reliance on, the app or its information. Some places do not allow these limits, so they may not apply to you.',
  },
  {
    title: '10. Changes and contact',
    body: 'We may update these terms. Continued use means you accept the new version. These terms follow the laws of the State of Illinois. Questions? Use the Contact page.',
  },
];

export const PRIVACY: LegalSection[] = [
  {
    title: '1. In short',
    body: 'We collect only what we need to identify plants and to keep a record of invasive plants in Lake and Cook Counties. We do not sell your data and we show no ads.',
  },
  {
    title: '2. What we collect',
    body: 'Account: your name, email and, if you use Google or Apple sign-in, that provider’s ID for you. Saved scans (signed-in only): species, confidence, date, location and whether it matched the invasive list. Guests: a device code and network address, used only to count free scans per day.',
  },
  {
    title: '3. Your photos',
    body: 'When you scan, your photo is sent to Pl@ntNet to identify the plant. We do not store your photos on our servers. Photos you keep in the Field Log stay on your own device.',
  },
  {
    title: '4. Location',
    body: 'We ask for your device location only to place a scan on the map. You can say no and pick a nearby site instead. Exact coordinates are saved only for scans you make while signed in.',
  },
  {
    title: '5. Who receives data',
    body: 'Pl@ntNet receives your photo. Our database and sign-in provider (Supabase) and our hosting and email providers handle data for us. Google or Apple receive a sign-in request if you choose them. EDDMapS receives only what you enter there yourself. We do not sell or rent personal data.',
  },
  {
    title: '6. Cookies and storage',
    body: 'We use one essential cookie to keep you signed in, and your browser or app storage for your Field Log and settings. We use no advertising or tracking cookies. Fonts are served from our own site, not from Google.',
  },
  {
    title: '7. How long we keep it',
    body: 'Account details and saved scans are kept while your account exists. Daily scan counters for guests are short-lived. Server logs and security records are kept only as long as needed to run and protect the service.',
  },
  {
    title: '8. Your choices',
    body: 'You can clear your Field Log at any time. To see, correct or delete your account and saved scans, contact us through the Contact page and we will act on your request. In-app account deletion is coming.',
  },
  {
    title: '9. Children',
    body: 'The app is not directed to children under 13 and we do not knowingly collect their data. Users aged 13 to 17 should have a parent or guardian’s permission. If you think a child has given us data, contact us and we will remove it.',
  },
  {
    title: '10. Changes and contact',
    body: 'We will update this policy when the app changes and show the date at the top. Questions or requests? Use the Contact page.',
  },
];
