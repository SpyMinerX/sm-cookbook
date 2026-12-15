import { Pressable, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Spacing } from "@/constants/theme";
import { useAuth } from "@/lib/auth";

export default function SignIn() {
  const { signIn, error, status } = useAuth();
  return (
    <ThemedView style={styles.root}>
      <SafeAreaView style={styles.safe}>
        <ThemedText type="title">SM Cookbook</ThemedText>
        <ThemedText themeColor="textSecondary">
          Share any recipe reel. Keep it as a real recipe.
        </ThemedText>
        <Pressable
          accessibilityRole="button"
          onPress={signIn}
          disabled={status === "loading"}
          style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}
        >
          <ThemedText style={styles.buttonText}>Sign in</ThemedText>
        </Pressable>
        {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, justifyContent: "center", padding: Spacing.four, gap: Spacing.three },
  button: {
    backgroundColor: "#3c87f7",
    borderRadius: 12,
    paddingVertical: Spacing.three,
    alignItems: "center",
    marginTop: Spacing.three,
  },
  buttonText: { color: "#fff", fontWeight: "700" },
  error: { color: "#d33" },
});
