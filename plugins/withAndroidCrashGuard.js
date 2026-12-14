const { withMainApplication } = require("expo/config-plugins");

/**
 * Expo Config Plugin to inject a safe uncaught exception handler into MainApplication.kt.
 * Safely guards background threads and logs unexpected crashes without blocking the Main Looper.
 */
module.exports = function withAndroidCrashGuard(config) {
  return withMainApplication(config, (config) => {
    let contents = config.modResults.contents;

    // Check if crash guard is already present
    if (contents.includes("AISA_CRASH_GUARD") && !contents.includes("AISA_CRASH_SHIELD")) {
      return config;
    }

    // Clean up older looper hack if present
    if (contents.includes("AISA_CRASH_SHIELD") || contents.includes("Looper.loop()")) {
      const guardStart = contents.indexOf("// 1. Bulletproof Main Looper crash shield");
      if (guardStart !== -1) {
        const nextMarker = contents.indexOf("DefaultNewArchitectureEntryPoint", guardStart);
        if (nextMarker !== -1) {
          contents = contents.substring(0, guardStart) + contents.substring(nextMarker);
        }
      }
    }

    const guardCode = `
    // Universal Uncaught Exception Handler: protects against non-fatal background crashes without blocking the Main Looper
    val defaultHandler = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
      try {
        val msg = throwable.message ?: ""
        android.util.Log.e("AISA_CRASH_GUARD", "Uncaught exception on thread \${thread.name}: \$msg", throwable)

        // Pass catastrophic OOM to OS
        if (throwable is OutOfMemoryError) {
          defaultHandler?.uncaughtException(thread, throwable)
          return@setDefaultUncaughtExceptionHandler
        }

        // Suppress Android framework-level SurfaceControl/SplashScreen crashes on Android 12-16
        val stack = android.util.Log.getStackTraceString(throwable)
        if (stack.contains("SurfaceControl") || stack.contains("checkNotReleased") || stack.contains("SplashScreenView")) {
          android.util.Log.w("AISA_CRASH_GUARD", "Suppressed Android framework SurfaceControl/SplashScreen crash on thread \${thread.name}")
          return@setDefaultUncaughtExceptionHandler
        }

        // Suppress non-fatal background SDK crashes
        if (!thread.name.equals("main", ignoreCase = true) && thread != android.os.Looper.getMainLooper().thread) {
          android.util.Log.w("AISA_CRASH_GUARD", "Suppressed non-fatal crash on background thread \${thread.name}")
          return@setDefaultUncaughtExceptionHandler
        }
      } catch (e: Throwable) {
        android.util.Log.e("AISA_CRASH_GUARD", "Crash handler notice: \${e.message}", e)
      }
      defaultHandler?.uncaughtException(thread, throwable)
    }
`;

    // Inject right after super.onCreate() in MainApplication.kt
    if (!contents.includes("AISA_CRASH_GUARD") && contents.includes("super.onCreate()")) {
      contents = contents.replace(
        "super.onCreate()",
        `super.onCreate()\n${guardCode}`
      );
    }

    config.modResults.contents = contents;
    return config;
  });
};
