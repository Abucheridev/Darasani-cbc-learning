import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.darasani.learning",
  appName: "Darasani",
  webDir: "dist",
  android: {
    allowMixedContent: false,
  },
};

export default config;
