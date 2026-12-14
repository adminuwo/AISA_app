const { withAndroidManifest, withGradleProperties } = require("expo/config-plugins");

/**
 * Expo Config Plugin to ensure broad compatibility with all supported Amazon Fire Tablets
 * and general Android tablets by:
 * 1. Adding explicit <supports-screens> for small, normal, large, and xlarge screens.
 * 2. Explicitly marking all optional hardware features (telephony, GPS, camera autofocus, biometrics, etc.)
 *    with android:required="false" so tablets without phone-only or specialized sensors are never excluded.
 * 3. Ensuring multi-architecture support (armeabi-v7a, arm64-v8a, x86, x86_64) in gradle.properties.
 */
module.exports = function withTabletCompatibility(config) {
  // 1. Android Manifest adjustments
  config = withAndroidManifest(config, (config) => {
    const androidManifest = config.modResults.manifest;

    // Explicitly add <supports-screens>
    androidManifest["supports-screens"] = [
      {
        $: {
          "android:smallScreens": "true",
          "android:normalScreens": "true",
          "android:largeScreens": "true",
          "android:xlargeScreens": "true",
          "android:anyDensity": "true",
          "android:resizeable": "true",
        },
      },
    ];

    if (!androidManifest["uses-feature"]) {
      androidManifest["uses-feature"] = [];
    }

    const optionalFeatures = [
      "android.hardware.telephony",
      "android.hardware.camera",
      "android.hardware.camera.autofocus",
      "android.hardware.camera.front",
      "android.hardware.camera.any",
      "android.hardware.camera.flash",
      "android.hardware.microphone",
      "android.hardware.location",
      "android.hardware.location.gps",
      "android.hardware.location.network",
      "android.hardware.fingerprint",
      "android.hardware.biometrics",
      "android.hardware.bluetooth",
      "android.hardware.bluetooth_le",
      "android.hardware.wifi",
      "android.hardware.touchscreen",
      "android.hardware.touchscreen.multitouch",
      "android.hardware.sensor.accelerometer",
      "android.hardware.sensor.compass",
      "android.hardware.sensor.gyroscope",
      "android.hardware.sensor.barometer",
      "android.hardware.nfc",
      "android.hardware.screen.landscape",
      "android.hardware.screen.portrait",
    ];

    // Remove any previous duplicate definitions of these features
    const remainingFeatures = androidManifest["uses-feature"].filter((f) => {
      const name = f.$ && f.$["android:name"];
      return !optionalFeatures.includes(name);
    });

    // Add all with android:required="false"
    const featureEntries = optionalFeatures.map((name) => ({
      $: {
        "android:name": name,
        "android:required": "false",
      },
    }));

    androidManifest["uses-feature"] = [...remainingFeatures, ...featureEntries];

    return config;
  });

  // 2. Gradle Properties adjustments for ABIs
  config = withGradleProperties(config, (config) => {
    const properties = config.modResults;
    const archProp = properties.find((p) => p.key === "reactNativeArchitectures");
    const desiredArchs = "armeabi-v7a,arm64-v8a,x86,x86_64";

    if (archProp) {
      archProp.value = desiredArchs;
    } else {
      properties.push({
        type: "property",
        key: "reactNativeArchitectures",
        value: desiredArchs,
      });
    }

    return config;
  });

  return config;
};
