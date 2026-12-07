import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.meulotv.iptv',
  appName: 'MEULO TV',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
