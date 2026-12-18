import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { router } from 'expo-router';
import { ENV } from '../constants/env';
import {
  apiClient,
  checkBackendHealth,
  clearAuthToken,
  getAuthToken,
  resolveUserAvatarUrl,
  setAuthToken,
  setUnauthorizedHandler,
} from '../services/apiClient';
import { logoutCurrentDeviceSession } from '../services/userWorkspaceApi';
import { unregisterDevicePushNotifications } from '../services/pushNotifications';
import { recordNonFatalError, telemetry } from '../services/firebaseTelemetry';
import {
  getStoredAuthToken,
  getStoredPendingShareId,
  getStoredUser,
  setStoredUser,
} from '../services/secureStorage';

const hasWebGoogleAuth = Platform.OS === 'web' && Boolean(ENV.googleClientId);

function getNativeGoogleSignin():
  | typeof import('@react-native-google-signin/google-signin')
  | null {
  if (Platform.OS === 'web') return null;
  const hasNativeModule = Boolean(
    NativeModules.RNGoogleSignin || TurboModuleRegistry.get('RNGoogleSignin')
  );
  if (!hasNativeModule) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
  } catch {
    return null;
  }
}

function getNativeAppleAuth():
  | typeof import('expo-apple-authentication')
  | null {
  if (Platform.OS !== 'ios') return null;
  if (!requireOptionalNativeModule('ExpoAppleAuthentication')) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-apple-authentication') as typeof import('expo-apple-authentication');
  } catch {
    return null;
  }
}

export interface AuthUser {
  id?: string;
  _id?: string;
  name: string;
  email: string;
  role?: string;
  plan?: string;
  avatar?: string;
  personalizations?: {
    saveHistory?: boolean;
    [key: string]: unknown;
  };
}

interface AuthResponse {
  id?: string;
  _id?: string;
  name?: string;
  email?: string;
  role?: string;
  plan?: string;
  avatar?: string;
  personalizations?: AuthUser['personalizations'];
  token?: string;
  accessToken?: string;
  access_token?: string;
  resetToken?: string;
  user?: AuthUser;
  data?: {
    id?: string;
    _id?: string;
    name?: string;
    email?: string;
    role?: string;
    plan?: string;
    avatar?: string;
    personalizations?: AuthUser['personalizations'];
    token?: string;
    resetToken?: string;
    user?: AuthUser;
  };
  message?: string;
  msg?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    gender?: string;
    role?: string;
  }) => Promise<{ requiresVerification: boolean; message?: string }>;
  verifyEmailOtp: (email: string, code: string) => Promise<void>;
  resendEmailOtp: (email: string) => Promise<string>;
  forgotPassword: (email: string) => Promise<string>;
  resetPasswordWithOtp: (payload: {
    email: string;
    otp: string;
    newPassword: string;
  }) => Promise<string>;
  googleLogin: (
    token: string,
    profileHint?: {
      name?: string;
      email?: string;
      avatar?: string;
      idToken?: string;
    }
  ) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  googleLoading: boolean;
  signInWithApple: () => Promise<void>;
  appleLoading: boolean;
  logout: () => void;
  updateLocalUser: (patch: Partial<AuthUser>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function extractAuthResult(res: AuthResponse, fallbackEmail?: string) {
  const token =
    res.token ||
    res.accessToken ||
    res.access_token ||
    res.data?.token ||
    null;
  const nestedUser = res.user || res.data?.user;
  const topLevelSource =
    res.name || res.email || res.id || res._id
      ? res
      : res.data &&
          (res.data.name || res.data.email || res.data.id || res.data._id)
        ? res.data
        : null;
  const rawUser = nestedUser || topLevelSource;
  const resolvedName =
    typeof rawUser?.name === 'string' && rawUser.name.trim()
      ? rawUser.name.trim()
      : fallbackEmail?.split('@')[0] || 'User';
  const user: AuthUser | null = rawUser
    ? {
        id: rawUser.id || rawUser._id,
        _id: rawUser._id,
        name: resolvedName,
        email: rawUser.email || fallbackEmail || '',
        role: rawUser.role,
        plan: rawUser.plan,
        avatar: resolveUserAvatarUrl(rawUser.avatar) ?? undefined,
        personalizations: rawUser.personalizations,
      }
    : fallbackEmail
      ? {
          name: fallbackEmail.split('@')[0],
          email: fallbackEmail,
        }
      : null;
  return { token, user };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const wasAuthenticatedRef = useRef(false);

  useEffect(() => {
    wasAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      const shouldRedirect = wasAuthenticatedRef.current;
      setUser(null);
      setIsAuthenticated(false);
      if (shouldRedirect) {
        router.replace('/login');
      }
    });

    (async () => {
      try {
        const [storedToken, storedUser] = await Promise.all([
          getStoredAuthToken(),
          getStoredUser<AuthUser>(),
        ]);

        if (storedToken) {
          setAuthToken(storedToken);
          try {
            const { data } = await apiClient.get<AuthUser | { user?: AuthUser }>(
              '/auth/me'
            );
            const me =
              typeof data === 'object' && data !== null && 'user' in data && data.user
                ? data.user
                : (data as AuthUser);
            if (me && (me.email || me.name || me.id || me._id)) {
              const normalizedMe: AuthUser = {
                ...me,
                id: me.id || me._id,
                name: me.name || me.email?.split('@')[0] || 'User',
                email: me.email || '',
              };
              setUser(normalizedMe);
              void setStoredUser(normalizedMe);
              setIsAuthenticated(true);
            } else {
              clearAuthToken();
              setUser(null);
              setIsAuthenticated(false);
            }
          } catch {
            clearAuthToken();
            setUser(null);
            setIsAuthenticated(false);
          }
        } else {
          void setStoredUser(null);
          setUser(null);
          setIsAuthenticated(false);
        }

        try {
          await checkBackendHealth();
        } catch {
          // Non-blocking startup health check
        }
      } finally {
        setIsBootstrapping(false);
      }
    })();

    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  const login = async (email: string, password: string) => {
    clearAuthToken();
    setUser(null);
    setIsAuthenticated(false);
    const cleanEmail = email.trim().toLowerCase();
    const { data } = await apiClient.post<AuthResponse>('/auth/login', {
      email: cleanEmail,
      password,
    });
    const result = extractAuthResult(data, cleanEmail);
    if (result.token) {
      setAuthToken(result.token);
    }
    const nextUser: AuthUser = result.user || {
      name: cleanEmail.split('@')[0] || 'User',
      email: cleanEmail,
    };
    setUser(nextUser);
    void setStoredUser(nextUser);
    setIsAuthenticated(true);
    telemetry.trackLogin('email');
  };

  const signup = async (payload: {
    name: string;
    email: string;
    password: string;
    gender?: string;
    role?: string;
  }) => {
    clearAuthToken();
    setUser(null);
    setIsAuthenticated(false);
    const cleanEmail = payload.email.trim().toLowerCase();
    const { data } = await apiClient.post<AuthResponse>('/auth/signup', {
      ...payload,
      email: cleanEmail,
    });
    const result = extractAuthResult(data, cleanEmail);

    if (result.token) {
      setAuthToken(result.token);
      const nextUser: AuthUser = {
        ...(result.user || {}),
        name: payload.name,
        email: cleanEmail,
      };
      setUser(nextUser);
      void setStoredUser(nextUser);
      setIsAuthenticated(true);
      telemetry.trackSignUp('email');
      return { requiresVerification: false, message: data?.message };
    }

    return {
      requiresVerification: true,
      message:
        data?.message ||
        data?.msg ||
        `Verification code sent to ${cleanEmail}.`,
    };
  };

  const verifyEmailOtp = async (email: string, code: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const { data } = await apiClient.post<AuthResponse>('/email_varification', {
      email: cleanEmail,
      code: code.trim(),
    });
    const result = extractAuthResult(data, cleanEmail);
    if (result.token) {
      setAuthToken(result.token);
    }
    const nextUser: AuthUser = result.user || {
      name: cleanEmail.split('@')[0] || 'User',
      email: cleanEmail,
    };
    setUser(nextUser);
    void setStoredUser(nextUser);
    setIsAuthenticated(true);
    telemetry.trackSignUp('email');
  };

  const resendEmailOtp = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const { data } = await apiClient.post<{ message?: string; msg?: string }>(
      '/email_varification/resend',
      { email: cleanEmail }
    );
    return data?.message || data?.msg || `Verification code resent to ${cleanEmail}.`;
  };

  const forgotPassword = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const { data } = await apiClient.post<{ message?: string }>(
      '/auth/forgot-password',
      { email: cleanEmail }
    );
    return (
      data?.message || `Password reset instructions / OTP sent to ${cleanEmail}.`
    );
  };

  const resetPasswordWithOtp = async (payload: {
    email: string;
    otp: string;
    newPassword: string;
  }) => {
    const cleanEmail = payload.email.trim().toLowerCase();
    let verifyData: AuthResponse;
    try {
      const res = await apiClient.post<AuthResponse>('/auth/verify-reset-otp', {
        email: cleanEmail,
        otp: payload.otp.trim(),
        newPassword: payload.newPassword,
      });
      verifyData = res.data;
    } catch (err) {
      console.warn('[ResetPassword] /auth/verify-reset-otp failed:', err);
      throw err;
    }

    const resetToken =
      verifyData?.resetToken ||
      verifyData?.token ||
      verifyData?.data?.resetToken ||
      verifyData?.data?.token;

    if (resetToken) {
      try {
        const { data: resetData } = await apiClient.post<{ message?: string }>(
          `/auth/reset-password/${encodeURIComponent(resetToken)}`,
          {
            newPassword: payload.newPassword,
            password: payload.newPassword,
            confirmPassword: payload.newPassword,
          }
        );
        return resetData?.message || 'Password updated successfully.';
      } catch (err) {
        console.warn('[ResetPassword] /auth/reset-password/:token failed:', err);
        throw err;
      }
    }

    return verifyData?.message || 'Password updated successfully.';
  };

  const googleLogin = async (
    token: string,
    profileHint?: {
      name?: string;
      email?: string;
      avatar?: string;
      idToken?: string;
    }
  ) => {
    clearAuthToken();
    setUser(null);
    setIsAuthenticated(false);
    let data: AuthResponse;
    if (profileHint?.idToken) {
      try {
        const res = await apiClient.post<AuthResponse>('/auth/google', {
          token: profileHint.idToken,
          id_token: profileHint.idToken,
          idToken: profileHint.idToken,
          ...(token && token !== profileHint.idToken ? { access_token: token } : {}),
        });
        data = res.data;
      } catch (idTokenErr) {
        if (token && token !== profileHint.idToken) {
          const fallbackRes = await apiClient.post<AuthResponse>('/auth/google', {
            access_token: token,
          });
          data = fallbackRes.data;
        } else {
          throw idTokenErr;
        }
      }
    } else {
      const res = await apiClient.post<AuthResponse>('/auth/google', {
        access_token: token,
      });
      data = res.data;
    }
    const result = extractAuthResult(data, profileHint?.email);
    if (result.token) {
      setAuthToken(result.token);
    }
    const resolvedUser: AuthUser | null = result.user
      ? {
          ...result.user,
          name: result.user.name || profileHint?.name || 'User',
          email: result.user.email || profileHint?.email || '',
          avatar: result.user.avatar || profileHint?.avatar,
        }
      : profileHint?.name || profileHint?.email
        ? {
            name: profileHint.name || profileHint.email?.split('@')[0] || 'User',
            email: profileHint.email || '',
            avatar: profileHint.avatar,
          }
        : null;

    if (resolvedUser) {
      setUser(resolvedUser);
      void setStoredUser(resolvedUser);
    }
    setIsAuthenticated(true);
    telemetry.trackLogin('google');
  };

  const logout = () => {
    telemetry.trackLogout();
    const activeToken = getAuthToken();
    void logoutCurrentDeviceSession(activeToken);
    void unregisterDevicePushNotifications();
    clearAuthToken();
    void setStoredUser(null);
    setUser(null);
    setIsAuthenticated(false);
    const nativeGoogle = getNativeGoogleSignin();
    if (nativeGoogle) {
      void nativeGoogle.GoogleSignin.signOut().catch(() => {});
    }
  };

  const updateLocalUser = useCallback((patch: Partial<AuthUser>) => {
    setUser((prev) => {
      const next = prev
        ? { ...prev, ...patch }
        : { name: patch.name || 'Guest', email: patch.email || '' };
      void setStoredUser(next);
      return next;
    });
  }, []);

  const configureNativeGoogle = () => {
    const nativeGoogle = getNativeGoogleSignin();
    if (nativeGoogle && ENV.googleClientId) {
      nativeGoogle.GoogleSignin.configure({
        webClientId: ENV.googleClientId,
        ...(ENV.googleIosClientId ? { iosClientId: ENV.googleIosClientId } : {}),
      });
    }
    return nativeGoogle;
  };

  useEffect(() => {
    configureNativeGoogle();
  }, []);

  let webGoogleRequest: unknown = null;
  let webGoogleResponse: unknown = null;
  let webGooglePromptAsync: (() => Promise<unknown>) | null = null;

  if (hasWebGoogleAuth) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Google = require('expo-auth-session/providers/google') as typeof import('expo-auth-session/providers/google');
    const webClientId = ENV.googleClientId || undefined;

    // eslint-disable-next-line react-hooks/rules-of-hooks
    const [req, res, prompt] = Google.useAuthRequest({
      webClientId,
    });
    webGoogleRequest = req;
    webGoogleResponse = res;
    webGooglePromptAsync = prompt;
  }

  useEffect(() => {
    const currentRes = webGoogleResponse as {
      type?: string;
      authentication?: { accessToken?: string; idToken?: string };
      error?: { message?: string };
    } | null;
    if (!currentRes) return;

    if (currentRes.type === 'success') {
      const accessToken = currentRes.authentication?.accessToken;
      const idToken = currentRes.authentication?.idToken;
      const token = idToken || accessToken;

      if (!token) {
        Alert.alert('Google Sign-In', 'No token returned by Google.');
        return;
      }

      (async () => {
        try {
          setGoogleLoading(true);
          let profileHint:
            | {
                name?: string;
                email?: string;
                avatar?: string;
                idToken?: string;
              }
            | undefined = idToken ? { idToken } : undefined;
          if (accessToken) {
            try {
              const infoRes = await fetch(
                'https://www.googleapis.com/oauth2/v3/userinfo',
                { headers: { Authorization: `Bearer ${accessToken}` } }
              );
              if (infoRes.ok) {
                const info = (await infoRes.json()) as {
                  name?: string;
                  email?: string;
                  picture?: string;
                };
                profileHint = {
                  name: info.name,
                  email: info.email,
                  avatar: info.picture,
                  idToken,
                };
              }
            } catch {
              // Optional profile hint fetch
            }
          }
          await googleLogin(accessToken || token, profileHint);
          const pendingShareId = await getStoredPendingShareId();
          if (pendingShareId) {
            router.replace({ pathname: '/', params: { shareId: pendingShareId } });
          } else {
            router.replace({ pathname: '/', params: { newChat: String(Date.now()) } });
          }
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Google authentication failed.';
          console.warn('[GoogleAuth] Backend verification failed:', {
            hasIdToken: Boolean(idToken),
            hasAccessToken: Boolean(accessToken),
            error: msg,
          });
          Alert.alert('Google Sign-In Error', msg);
        } finally {
          setGoogleLoading(false);
        }
      })();
    } else if (currentRes.type === 'error') {
      Alert.alert(
        'Google Sign-In Error',
        currentRes.error?.message || 'Unable to complete Google Sign-In.'
      );
    }
  }, [webGoogleResponse]);

  const signInWithGoogle = async () => {
    if (!ENV.googleClientId) {
      Alert.alert(
        'Google Sign-In',
        'GOOGLE_WEB_CLIENT_ID is not configured in .env.'
      );
      return;
    }

    if (Platform.OS === 'web') {
      if (!hasWebGoogleAuth || !webGoogleRequest || !webGooglePromptAsync) {
        Alert.alert(
          'Google Sign-In',
          'Google OAuth is still initializing on web. Please try again.'
        );
        return;
      }
      await webGooglePromptAsync();
      return;
    }

    const nativeGoogle = configureNativeGoogle();
    if (!nativeGoogle) {
      Alert.alert(
        'Rebuild Required',
        'Native Google Sign-In requires a new APK/IPA build with @react-native-google-signin/google-signin.'
      );
      return;
    }

    const { GoogleSignin, isErrorWithCode, statusCodes } = nativeGoogle;
    try {
      setGoogleLoading(true);
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();

      if (response.type !== 'success') {
        return;
      }

      const { idToken: signInIdToken, user: gUser } = response.data;
      let accessToken: string | undefined;
      let tokenIdFromGetTokens: string | undefined;
      try {
        const tokens = await GoogleSignin.getTokens();
        accessToken = tokens.accessToken;
        tokenIdFromGetTokens = tokens.idToken;
      } catch {
        // Optional access token
      }

      const idToken = signInIdToken || tokenIdFromGetTokens;
      const token = idToken || accessToken;
      if (!token) {
        Alert.alert('Google Sign-In', 'No token returned by Google.');
        return;
      }

      await googleLogin(accessToken || token, {
        name: gUser.name ?? undefined,
        email: gUser.email,
        avatar: gUser.photo ?? undefined,
        idToken: idToken ?? undefined,
      });
      const pendingShareId = await getStoredPendingShareId();
      if (pendingShareId) {
        router.replace({ pathname: '/', params: { shareId: pendingShareId } });
      } else {
        router.replace({ pathname: '/', params: { newChat: String(Date.now()) } });
      }
    } catch (err) {
      if (isErrorWithCode(err)) {
        if (err.code === statusCodes.SIGN_IN_CANCELLED) {
          return;
        }
        if (err.code === statusCodes.IN_PROGRESS) {
          return;
        }
        if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
          Alert.alert(
            'Google Play Services',
            'Google Play Services is not available or outdated on this device.'
          );
          return;
        }
        if (err.code === '10') {
          Alert.alert(
            'Google Sign-In Configuration Error (Code 10)',
            'Google Cloud Console mein Android OAuth Client (package: com.uwo.aisa) aur APK signing SHA-1 fingerprint registered nahi hai.'
          );
          return;
        }
      }
      const msg =
        err instanceof Error ? err.message : 'Google authentication failed.';
      console.warn('[NativeGoogleAuth] Sign-In failed:', msg, err);
      Alert.alert('Google Sign-In Error', msg);
    } finally {
      setGoogleLoading(false);
    }
  };

  const signInWithApple = async () => {
    if (Platform.OS !== 'ios') return;

    const AppleAuth = getNativeAppleAuth();
    if (!AppleAuth || !(await AppleAuth.isAvailableAsync().catch(() => false))) {
      Alert.alert(
        'Apple Sign-In',
        'Sign in with Apple requires an updated iOS build with Apple Authentication enabled.'
      );
      return;
    }

    try {
      setAppleLoading(true);
      const credential = await AppleAuth.signInAsync({
        requestedScopes: [
          AppleAuth.AppleAuthenticationScope.FULL_NAME,
          AppleAuth.AppleAuthenticationScope.EMAIL,
        ],
      });

      if (!credential.identityToken) {
        Alert.alert('Apple Sign-In', 'No identity token returned by Apple.');
        return;
      }

      clearAuthToken();
      setUser(null);
      setIsAuthenticated(false);

      const { data } = await apiClient.post<AuthResponse>('/auth/apple', {
        identityToken: credential.identityToken,
        fullName: credential.fullName,
        email: credential.email || undefined,
        user: credential.user,
      });

      const result = extractAuthResult(data, credential.email || undefined);
      if (result.token) {
        setAuthToken(result.token);
      }

      const given = credential.fullName?.givenName?.trim() || '';
      const family = credential.fullName?.familyName?.trim() || '';
      const fallbackAppleName = [given, family].filter(Boolean).join(' ').trim();

      const resolvedUser: AuthUser | null = result.user
        ? {
            ...result.user,
            name: result.user.name || fallbackAppleName || 'Apple User',
            email: result.user.email || credential.email || '',
          }
        : {
            name: fallbackAppleName || credential.email?.split('@')[0] || 'Apple User',
            email: credential.email || '',
          };

      if (resolvedUser) {
        setUser(resolvedUser);
        void setStoredUser(resolvedUser);
      }
      setIsAuthenticated(true);
      telemetry.trackLogin('apple');

      const pendingShareId = await getStoredPendingShareId();
      if (pendingShareId) {
        router.replace({ pathname: '/', params: { shareId: pendingShareId } });
      } else {
        router.replace({ pathname: '/', params: { newChat: String(Date.now()) } });
      }
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'ERR_REQUEST_CANCELED' || code === 'ERR_CANCELED') {
        return;
      }
      const msg =
        err instanceof Error ? err.message : 'Apple Sign-In failed. Please try again.';
      console.warn('[NativeAppleAuth] Sign-In failed:', msg, err);
      recordNonFatalError(err, 'auth.apple_signin');
      Alert.alert('Apple Sign-In Error', msg);
    } finally {
      setAppleLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isBootstrapping,
        login,
        signup,
        verifyEmailOtp,
        resendEmailOtp,
        forgotPassword,
        resetPasswordWithOtp,
        googleLogin,
        signInWithGoogle,
        googleLoading,
        signInWithApple,
        appleLoading,
        logout,
        updateLocalUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
