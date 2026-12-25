import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.vaayu.music',
  appName: 'Vaayu Music',
  webDir: 'dist',
  backgroundColor: '#04060A',
  android: {
    allowMixedContent: true,
    backgroundColor: '#04060A',
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#04060A',
    },
  },
};

export default config;
