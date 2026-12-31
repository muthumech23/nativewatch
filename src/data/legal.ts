/**
 * Terms of Use and Privacy Policy text. Written with AI help and checked against the code; no lawyer has reviewed it.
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
    body: 'NativeWatch is a free, non-commercial student project. It was made by Infinite Robotics 96 (team 66080), a team of middle school students, for a FIRST LEGO League season, to help people in Lake and Cook Counties, Illinois learn about invasive plants. By using it you agree to these terms. If you do not agree, please do not use it.',
  },
  {
    title: '2. For education only',
    body: 'Everything in this app is for learning and general information only. It is not professional botanical, environmental, legal, medical or safety advice, and it does not replace an expert. Check with your county forest preserve district or a licensed professional before you act on anything you read here.',
  },
  {
    title: '3. Who may use it',
    body: 'If you are under 18, use the app only with the permission of a parent or guardian, who agrees to these terms for you. Children under 13 may not create an account or send us messages, and should use the app only together with a parent, guardian or teacher.',
  },
  {
    title: '4. It can be wrong',
    body: 'Plant names come from an automated service (Pl@ntNet) and are suggestions, not certainties. Our plant lists, removal steps and native plant ideas were put together by students and volunteers, partly with AI tools, from public sources. They may contain mistakes or be out of date. Always confirm a plant with an expert before you touch, remove or report it.',
  },
  {
    title: '5. Your safety',
    body: 'Never eat, taste, burn or use a plant as medicine because of this app. Some plants cause rashes, burns, poisoning or allergic reactions. Wear gloves and long sleeves, keep away from roads, water and steep ground, and do not use the app while moving or driving. Children should handle plants or tools only with an adult. You take part at your own risk. In an emergency call 911. For poisoning call 1-800-222-1222.',
  },
  {
    title: '6. Property and the law',
    body: 'Only remove plants from land you own or have permission to work on. Do not dig up or collect plants in forest preserves, parks or on private property without permission. Follow local rules, disposal instructions and product labels. Leave herbicides to licensed professionals. Our list is a community reference, not an official or legal list.',
  },
  {
    title: '7. What you submit',
    body: 'Take photos of plants, not people. Do not upload anything unlawful or personal information about other people. You allow us to process your photo, scan result and location to run the service.',
  },
  {
    title: '8. Other services and names',
    body: 'We use Pl@ntNet to identify plants and link to EDDMapS for reports. Google and Apple sign-in are optional. Each has its own terms, and we do not control them. FIRST, LEGO, FIRST LEGO League, Pl@ntNet, EDDMapS, Google and Apple are names or trademarks of their owners. This app is independent. None of them, and no county, forest preserve district or school, sponsors, endorses or is responsible for it.',
  },
  {
    title: '9. Fair use',
    body: 'Do not misuse the app, bypass scan limits, scrape it, or interfere with it. Guests get a limited number of free scans each day. We may limit or remove access, change features, or stop the service at any time.',
  },
  {
    title: '10. No warranty',
    body: 'The app is free and provided “as is” and “as available”, without warranties of any kind, including accuracy, safety or fitness for a particular purpose. We do not promise it will be uninterrupted or error-free.',
  },
  {
    title: '11. Limit of liability',
    body: 'To the fullest extent the law allows, Infinite Robotics 96, its students, their families, coaches, mentors, sponsors, volunteers and the publisher of this app are not liable for any injury, illness, property damage, fine, loss or claim that comes from using the app or relying on its information. Some places do not allow these limits, so they may not fully apply to you.',
  },
  {
    title: '12. Changes and contact',
    body: 'We may update these terms and will show the new date at the top. If you keep using the app after a change, you accept it. The laws of the State of Illinois apply. If one part cannot be enforced, the rest still applies. Questions? Use the Contact page.',
  },
];

export const PRIVACY: LegalSection[] = [
  {
    title: '1. In short',
    body: 'This is a free student education project. We collect only what the app needs to work and to learn where invasive plants grow in Lake and Cook Counties. We show no ads, do not track you, and never sell your data.',
  },
  {
    title: '2. What we collect',
    body: 'Account: your name, email and, if you use Google or Apple sign-in, that provider’s ID for you. Saved scans (signed in only): species, confidence, date, location and whether it matched the invasive list. Guests: a random device code and network address, used to count free scans and prevent misuse. Contact form: your name, email and message.',
  },
  {
    title: '3. Your photos',
    body: 'When you scan, a smaller copy of your photo is sent through our server to Pl@ntNet to identify the plant. Hidden details in the photo file, such as where it was taken, are removed first. We do not store your photos on our server. Small copies in your Field Log stay on your own device.',
  },
  {
    title: '4. Location',
    body: 'We use your location to show where a plant was found. You can say no and pick a nearby site instead. Coordinates are sent to us and saved only when you scan while signed in. If you prefer not to share a place such as your home, scan as a guest or pick a nearby site.',
  },
  {
    title: '5. Who can see it',
    body: 'Our volunteer admins can see saved scans with the account name, date and location, to follow where invasive plants grow. We do not publish them. Other users cannot see your scans.',
  },
  {
    title: '6. Who receives data',
    body: 'Pl@ntNet receives the photo. Supabase (database and sign-in), Render (hosting) and our email provider handle data for us. Google or Apple are involved only if you sign in with them. EDDMapS receives only what you enter there yourself. We may share data if the law requires it. Data is processed in the United States and, for Pl@ntNet, in Europe.',
  },
  {
    title: '7. Storage on your device',
    body: 'We use your browser or app storage to keep you signed in and to hold your Field Log and settings. We use no advertising or tracking cookies.',
  },
  {
    title: '8. How long we keep it',
    body: 'Account details and saved scans are kept until you delete your account. Guest scan counters are removed within a few days. Contact messages and security records are kept only as long as we need them to answer you and protect the service, and you can ask us to delete them.',
  },
  {
    title: '9. Your choices',
    body: 'You can clear your Field Log at any time. You can delete your account and saved scans yourself: open Menu, then Account, then Delete. To see or correct your data, or if you cannot sign in, use the Contact page.',
  },
  {
    title: '10. Children',
    body: 'The app is for a general audience and is not directed to children under 13. They may not create an account or send us messages, and we do not knowingly collect their personal information. Users aged 13 to 17 need a parent or guardian’s permission. Parents: if you think your child gave us information, use the Contact page and we will delete it.',
  },
  {
    title: '11. Safety of your data',
    body: 'Data is encrypted while it travels, and access is limited to the people who run the app. No system is perfectly secure, so please do not send us sensitive information.',
  },
  {
    title: '12. Changes and contact',
    body: 'We will update this policy when the app changes and show the date at the top. Questions or requests? Use the Contact page.',
  },
];
