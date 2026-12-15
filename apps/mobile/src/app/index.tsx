import type { RecipeFilters } from "@sm/shared";
import { Stack, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { RecipeCard } from "@/components/recipe-card";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useAuth } from "@/lib/auth";
import { useRecipes } from "@/lib/queries";

const SORTS: Array<{ key: NonNullable<RecipeFilters["sort"]>; label: string }> = [
  { key: "recent", label: "Newest" },
  { key: "rating", label: "Top rated" },
  { key: "time", label: "Quickest" },
  { key: "title", label: "A–Z" },
];

export default function Library() {
  const theme = useTheme();
  const router = useRouter();
  const { signOut } = useAuth();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<NonNullable<RecipeFilters["sort"]>>("recent");
  const [minRating, setMinRating] = useState<number | undefined>();

  // Debounce typing so we don't query on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  const { data, isLoading, isRefetching, refetch, error } = useRecipes({
    q: q || undefined,
    sort: q && sort === "recent" ? undefined : sort,
    minRating,
    limit: 100,
  });

  return (
    <ThemedView style={styles.root}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push("/recipe/edit")} hitSlop={8}>
              <ThemedText type="linkPrimary">Add</ThemedText>
            </Pressable>
          ),
          headerLeft: () => (
            <Pressable onPress={signOut} hitSlop={8}>
              <ThemedText type="link" themeColor="textSecondary">
                Sign out
              </ThemedText>
            </Pressable>
          ),
        }}
      />
      <View style={styles.controls}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Search recipes, ingredients, notes"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
        />
        <View style={styles.chips}>
          {SORTS.map((s) => (
            <Chip key={s.key} label={s.label} active={sort === s.key} onPress={() => setSort(s.key)} />
          ))}
          <Chip
            label="4★ & up"
            active={minRating === 4}
            onPress={() => setMinRating(minRating === 4 ? undefined : 4)}
          />
        </View>
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: Spacing.five }} />
      ) : (
        <FlatList
          data={data?.items ?? []}
          keyExtractor={(r) => r.id}
          renderItem={({ item }) => <RecipeCard recipe={item} />}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
          ListEmptyComponent={
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              {error
                ? `Couldn't load recipes: ${error.message}`
                : q || minRating
                  ? "No recipes match."
                  : "No recipes yet. Tap Add to create one."}
            </ThemedText>
          }
        />
      )}
    </ThemedView>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.chip, { backgroundColor: active ? "#3c87f7" : theme.backgroundElement }]}
    >
      <ThemedText type="small" style={{ color: active ? "#fff" : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  controls: { padding: Spacing.three, gap: Spacing.two },
  input: { borderRadius: 12, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2, fontSize: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.two },
  chip: { borderRadius: 16, paddingHorizontal: Spacing.three - 2, paddingVertical: Spacing.one + 2 },
  list: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.six },
  empty: { textAlign: "center", marginTop: Spacing.five },
});
