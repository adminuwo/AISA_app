const { withGradleProperties } = require("expo/config-plugins");

/**
 * Expo Config Plugin to override org.gradle.jvmargs in gradle.properties
 */
module.exports = function withGradleJvmArgs(config, options = {}) {
  return withGradleProperties(config, (config) => {
    const xmx = options.xmx || "4096m";
    const maxMetaspace = options.maxMetaspace || "1024m";
    const jvmArgsValue = `-Xmx${xmx} -XX:MaxMetaspaceSize=${maxMetaspace} -XX:+HeapDumpOnOutOfMemoryError`;

    const properties = config.modResults;

    const setOrAddProp = (key, value) => {
      const existing = properties.find((p) => p.key === key);
      if (existing) {
        existing.value = value;
      } else {
        properties.push({ type: "property", key, value });
      }
    };

    setOrAddProp("org.gradle.jvmargs", jvmArgsValue);

    return config;
  });
};
