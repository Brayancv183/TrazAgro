// Store builds (EAS profile "production") must talk to the real server over HTTPS only:
// the build fails without an https:// EXPO_PUBLIC_API_URL, and plain HTTP is turned off.
// Test builds ("preview", the APK) keep HTTP so a phone can reach a computer on the same Wi-Fi.
// Set the address once with:  eas env:create --environment production --name EXPO_PUBLIC_API_URL --value https://...
module.exports = ({ config }) => {
  const store = process.env.EAS_BUILD_PROFILE === "production";
  const url = process.env.EXPO_PUBLIC_API_URL ?? "";
  if (store && !/^https:\/\/[^/]+/.test(url)) {
    throw new Error(`La versión de tienda necesita EXPO_PUBLIC_API_URL con https:// (llegó "${url}")`);
  }
  const plugins = (config.plugins ?? []).map((p) =>
    Array.isArray(p) && p[0] === "expo-build-properties"
      ? ["expo-build-properties", { ...p[1], android: { ...p[1]?.android, usesCleartextTraffic: !store } }]
      : p,
  );
  return { ...config, plugins };
};
