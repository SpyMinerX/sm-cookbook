import type { RecipeSummary } from "@sm/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Stars } from "./stars";
import { ThemedText } from "./themed-text";

export function RecipeCard({ recipe }: { recipe: RecipeSummary }) {
  const theme = useTheme();
  return (
    <Link href={{ pathname: "/recipe/[id]", params: { id: recipe.id } }} asChild>
      <Pressable style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
        {recipe.thumbnailUrl ? (
          <Image source={recipe.thumbnailUrl} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, { backgroundColor: theme.backgroundSelected }]} />
        )}
        <View style={styles.body}>
          <ThemedText type="smallBold" numberOfLines={2}>
            {recipe.title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {[recipe.totalMin ? `${recipe.totalMin} min` : null, recipe.sourceAuthor]
              .filter(Boolean)
              .join(" · ")}
          </ThemedText>
          {recipe.rating ? <Stars value={recipe.rating} size={14} /> : null}
          {recipe.status !== "ready" ? (
            <ThemedText type="small" themeColor="textSecondary">
              {recipe.status === "processing"
                ? "Importing…"
                : recipe.status === "needs_review"
                  ? "Needs review"
                  : "Import failed"}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", borderRadius: 14, overflow: "hidden" },
  thumb: { width: 88, height: 88 },
  body: { flex: 1, padding: Spacing.two, gap: Spacing.one, justifyContent: "center" },
});
