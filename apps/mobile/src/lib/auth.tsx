import {
  type DiscoveryDocument,
  ResponseType,
  TokenResponse,
  type TokenResponseConfig,
  exchangeCodeAsync,
  makeRedirectUri,
  revokeAsync,
  useAuthRequest,
  useAutoDiscovery,
} from "expo-auth-session";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { config } from "./config";

WebBrowser.maybeCompleteAuthSession();

const TOKEN_KEY = "sm-cookbook.tokens";

interface AuthState {
  status: "loading" | "signedOut" | "signedIn";
  /** Start the Identity Manager login in the system browser. */
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  /** A valid access token, refreshed when it is about to expire. Null when signed out. */
  getAccessToken: () => Promise<string | null>;
  error: string | null;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const discovery = useAutoDiscovery(config.oidcIssuer);
  const redirectUri = makeRedirectUri({ scheme: config.scheme, path: "auth" });
  const [request, response, promptAsync] = useAuthRequest(
    {
      clientId: config.oidcClientId,
      redirectUri,
      scopes: ["openid", "profile", "email", "offline_access"],
      responseType: ResponseType.Code,
      usePKCE: true,
    },
    discovery,
  );

  const [status, setStatus] = useState<AuthState["status"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const tokens = useRef<TokenResponse | null>(null);
  const refreshing = useRef<Promise<TokenResponse | null> | null>(null);

  const persist = useCallback(async (t: TokenResponse | null) => {
    tokens.current = t;
    if (t) await SecureStore.setItemAsync(TOKEN_KEY, JSON.stringify(t.getRequestConfig()));
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
    setStatus(t ? "signedIn" : "signedOut");
  }, []);

  // Restore a saved session on launch.
  useEffect(() => {
    SecureStore.getItemAsync(TOKEN_KEY)
      .then((raw) => {
        if (!raw) return setStatus("signedOut");
        tokens.current = new TokenResponse(JSON.parse(raw) as TokenResponseConfig);
        setStatus("signedIn");
      })
      .catch(() => setStatus("signedOut"));
  }, []);

  // Finish the login once the browser returns an authorization code.
  useEffect(() => {
    if (!response || !discovery || !request) return;
    if (response.type === "error") setError(response.error?.message ?? "Sign-in failed");
    if (response.type !== "success") return;
    exchangeCodeAsync(
      {
        clientId: config.oidcClientId,
        code: response.params.code ?? "",
        redirectUri,
        extraParams: request.codeVerifier ? { code_verifier: request.codeVerifier } : {},
      },
      discovery,
    )
      .then((t) => persist(t))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Sign-in failed"));
  }, [response, discovery, request, redirectUri, persist]);

  const getAccessToken = useCallback(async () => {
    const current = tokens.current;
    if (!current) return null;
    if (!current.shouldRefresh()) return current.accessToken;
    if (!discovery) return current.accessToken;
    // Share one refresh between concurrent requests.
    refreshing.current ??= current
      .refreshAsync({ clientId: config.oidcClientId }, discovery as DiscoveryDocument)
      .then(async (next) => {
        await persist(next);
        return next;
      })
      .catch(async () => {
        await persist(null); // refresh token rejected: back to the sign-in screen
        return null;
      })
      .finally(() => {
        refreshing.current = null;
      });
    return (await refreshing.current)?.accessToken ?? null;
  }, [discovery, persist]);

  const signIn = useCallback(async () => {
    setError(null);
    await promptAsync();
  }, [promptAsync]);

  const signOut = useCallback(async () => {
    const t = tokens.current;
    if (t?.refreshToken && discovery?.revocationEndpoint) {
      await revokeAsync(
        { clientId: config.oidcClientId, token: t.refreshToken },
        discovery,
      ).catch(() => undefined);
    }
    await persist(null);
  }, [discovery, persist]);

  const value = useMemo(
    () => ({ status, signIn, signOut, getAccessToken, error }),
    [status, signIn, signOut, getAccessToken, error],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
