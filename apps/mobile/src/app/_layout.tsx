import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { useColorScheme } from "react-native";

import { AuthProvider, useAuth } from "@/lib/auth";
import { ApiProvider } from "@/lib/queries";

SplashScreen.preventAutoHideAsync();

/** Send signed-out users to /sign-in and signed-in users away from it. */
function AuthGate() {
  const { status } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (status === "loading") return;
    SplashScreen.hideAsync();
    const onSignIn = segments[0] === "sign-in";
    if (status === "signedOut" && !onSignIn) router.replace("/sign-in");
    if (status === "signedIn" && onSignIn) router.replace("/");
  }, [status, segments, router]);

  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: "Cookbook" }} />
      <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      <Stack.Screen name="recipe/[id]" options={{ title: "" }} />
      <Stack.Screen name="recipe/edit" options={{ title: "Recipe", presentation: "modal" }} />
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <ThemeProvider value={scheme === "dark" ? DarkTheme : DefaultTheme}>
      <AuthProvider>
        <ApiProvider>
          <AuthGate />
        </ApiProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
