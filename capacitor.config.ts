import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cashflow.app',
  appName: 'Cashflow',
  webDir: 'dist',
  plugins: {
    CapacitorUpdater: {
      autoUpdate: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_cashflow',
      iconColor: '#10b981',
    },
  },
};

export default config;
