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
  ios: { contentInset: 'always' },
  plugins: {
    SplashScreen: { launchShowDuration: 1200, backgroundColor: '#4A6A32', showSpinner: false },
    StatusBar: { style: 'DARK' },
  },
};

export default config;
