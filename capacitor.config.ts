import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Native app shell. CAP_DEV=1 (set by the dev npm scripts) lets the app call a plain-http server on this Mac;
 * store builds leave it off and require an https API.
 * App id: must match the identifiers registered in your Apple Developer and Google Play accounts.
 */
const dev = process.env.CAP_DEV === '1';

const config: CapacitorConfig = {
  appId: process.env.APP_ID || 'org.infiniterobotics96.nativewatch',
  appName: 'NativeWatch',
  webDir: 'dist',
  server: {
    androidScheme: dev ? 'http' : 'https',
    cleartext: dev,
  },
  // The web page handles the notch and home bar itself (safe-area-inset in src/index.css); 'always' would add them twice.
  ios: { contentInset: 'never' },
  plugins: {
    SplashScreen: { launchShowDuration: 1200, backgroundColor: '#4A6A32', showSpinner: false },
    StatusBar: { style: 'LIGHT' }, // dark icons on our light background
    // Only Google and Apple sign-in are used. Off = the Facebook SDK is not bundled.
    SocialLogin: { providers: { google: true, apple: true, facebook: false, twitter: false } },
  },
};

export default config;
