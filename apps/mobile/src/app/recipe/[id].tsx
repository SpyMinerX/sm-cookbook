import { formatIngredient, scaleQuantity } from "@sm/shared";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { Stars } from "@/components/stars";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useRecipe, useRecipeMutations } from "@/lib/queries";

export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const router = useRouter();
  const { data: recipe, isLoading, error } = useRecipe(id);
  const m = useRecipeMutations(id);
  const [servings, setServings] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  if (isLoading) return <ActivityIndicator style={{ marginTop: Spacing.six }} />;
  if (!recipe) {
    return (
      <ThemedText style={{ padding: Spacing.four }}>
        {error ? `Couldn't load this recipe: ${error.message}` : "Recipe not found."}
      </ThemedText>
    );
  }

  const target = servings ?? recipe.servings ?? 1;
  const factor = recipe.servings ? target / recipe.servings : 1;
  const time = (label: string, min: number | null) => (min ? `${label} ${min} min` : null);

  const confirmDelete = () =>
    Alert.alert("Delete recipe?", "This also deletes its notes.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => m.remove.mutate(undefined, { onSuccess: () => router.back() }),
      },
    ]);

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              hitSlop={8}
              onPress={() => router.push({ pathname: "/recipe/edit", params: { id: recipe.id } })}
            >
              <ThemedText type="linkPrimary">Edit</ThemedText>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {recipe.thumbnailUrl ? (
          <Image source={recipe.thumbnailUrl} style={styles.hero} contentFit="cover" />
        ) : null}
        <ThemedText type="subtitle">{recipe.title}</ThemedText>
        {recipe.sourceUrl ? (
          <Pressable onPress={() => WebBrowser.openBrowserAsync(recipe.sourceUrl as string)}>
            <ThemedText type="linkPrimary">
              {recipe.sourceAuthor ? `By ${recipe.sourceAuthor} · ` : ""}View original post
            </ThemedText>
          </Pressable>
        ) : null}
        {recipe.status === "needs_review" ? (
          <ThemedText style={styles.warn}>
            Imported automatically. Check the amounts, then tap Edit to correct anything.
          </ThemedText>
        ) : null}
        <Stars value={recipe.rating} size={30} onChange={(r) => m.rate.mutate(r)} />
        <ThemedText themeColor="textSecondary">
          {[time("Prep", recipe.prepMin), time("Cook", recipe.cookMin), time("Total", recipe.totalMin)]
            .filter(Boolean)
            .join("  ·  ")}
        </ThemedText>
        {recipe.description ? <ThemedText>{recipe.description}</ThemedText> : null}

        <View style={styles.sectionHead}>
          <ThemedText type="smallBold">Ingredients</ThemedText>
          {recipe.servings ? (
            <View style={styles.stepper}>
              <Pressable hitSlop={8} onPress={() => setServings(Math.max(1, target - 1))}>
                <ThemedText type="subtitle">−</ThemedText>
              </Pressable>
              <ThemedText>{target} servings</ThemedText>
              <Pressable hitSlop={8} onPress={() => setServings(target + 1)}>
                <ThemedText type="subtitle">+</ThemedText>
              </Pressable>
            </View>
          ) : null}
        </View>
        {recipe.ingredients.map((ing) => (
          <Pressable
            key={ing.id}
            onPress={() => setChecked((c) => ({ ...c, [ing.id]: !c[ing.id] }))}
            style={styles.row}
          >
            <ThemedText>{checked[ing.id] ? "☑" : "☐"}</ThemedText>
            <ThemedText
              style={[styles.flex, checked[ing.id] && styles.struck]}
              themeColor={checked[ing.id] ? "textSecondary" : "text"}
            >
              {formatIngredient(
                { ...ing, quantity: scaleQuantity(ing.quantity, recipe.servings, target) },
                1,
              )}
            </ThemedText>
          </Pressable>
        ))}

        <ThemedText type="smallBold" style={styles.sectionHead}>
          Steps
        </ThemedText>
        {recipe.steps.map((s, i) => (
          <View key={s.id} style={styles.row}>
            <ThemedText type="smallBold">{i + 1}.</ThemedText>
            <ThemedText style={styles.flex}>
              {s.text}
              {s.timerSec ? `  ⏱ ${Math.round(s.timerSec / 60)} min` : ""}
            </ThemedText>
          </View>
        ))}

        <ThemedText type="smallBold" style={styles.sectionHead}>
          Notes
        </ThemedText>
        {recipe.notes.map((n) => (
          <View key={n.id} style={[styles.note, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText>{n.body}</ThemedText>
            <View style={styles.noteFoot}>
              <ThemedText type="small" themeColor="textSecondary">
                {new Date(n.createdAt).toLocaleDateString()}
              </ThemedText>
              <Pressable hitSlop={8} onPress={() => m.deleteNote.mutate(n.id)}>
                <ThemedText type="small" themeColor="textSecondary">
                  Delete
                </ThemedText>
              </Pressable>
            </View>
          </View>
        ))}
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Add a note (tweaks, who liked it…)"
          placeholderTextColor={theme.textSecondary}
          multiline
          style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
        />
        <Pressable
          disabled={!note.trim() || m.addNote.isPending}
          onPress={() => m.addNote.mutate(note.trim(), { onSuccess: () => setNote("") })}
          style={[styles.button, !note.trim() && { opacity: 0.4 }]}
        >
          <ThemedText style={styles.buttonText}>Save note</ThemedText>
        </Pressable>

        <Pressable onPress={confirmDelete} style={{ marginTop: Spacing.four }}>
          <ThemedText style={styles.warn}>Delete recipe</ThemedText>
        </Pressable>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six },
  hero: { height: 220, borderRadius: 16, marginBottom: Spacing.two },
  sectionHead: {
    marginTop: Spacing.three,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  stepper: { flexDirection: "row", alignItems: "center", gap: Spacing.three },
  row: { flexDirection: "row", gap: Spacing.two, alignItems: "flex-start" },
  flex: { flex: 1 },
  struck: { textDecorationLine: "line-through" },
  note: { borderRadius: 12, padding: Spacing.three, gap: Spacing.two },
  noteFoot: { flexDirection: "row", justifyContent: "space-between" },
  input: { borderRadius: 12, padding: Spacing.three, minHeight: 64, fontSize: 16 },
  button: { backgroundColor: "#3c87f7", borderRadius: 12, padding: Spacing.three, alignItems: "center" },
  buttonText: { color: "#fff", fontWeight: "700" },
  warn: { color: "#d33" },
});
