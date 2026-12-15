import { type RecipeInput, parseQuantity } from "@sm/shared";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, TextInput } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useRecipe, useRecipeMutations } from "@/lib/queries";

/**
 * Create (no id) or edit (id param) a recipe. Ingredients and steps are edited as plain text,
 * one per line: "1 1/2 cup flour" and a step per line. Lines starting with a quantity are parsed.
 */
export default function EditRecipe() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const theme = useTheme();
  const router = useRouter();
  const { data: existing } = useRecipe(id);
  const { save } = useRecipeMutations(id);

  const [title, setTitle] = useState("");
  const [servings, setServings] = useState("");
  const [prep, setPrep] = useState("");
  const [cook, setCook] = useState("");
  const [tags, setTags] = useState("");
  const [ingredients, setIngredients] = useState("");
  const [steps, setSteps] = useState("");

  useEffect(() => {
    if (!existing) return;
    setTitle(existing.title);
    setServings(existing.servings?.toString() ?? "");
    setPrep(existing.prepMin?.toString() ?? "");
    setCook(existing.cookMin?.toString() ?? "");
    setTags(existing.tags.join(", "));
    setIngredients(
      existing.ingredients
        .map((i) => i.rawText ?? [i.quantity, i.unit, i.item].filter(Boolean).join(" "))
        .join("\n"),
    );
    setSteps(existing.steps.map((s) => s.text).join("\n"));
  }, [existing]);

  const onSave = () => {
    if (!title.trim()) return Alert.alert("Title required");
    const num = (s: string) => (s.trim() && Number.isFinite(Number(s)) ? Math.round(Number(s)) : null);
    const input: RecipeInput = {
      title,
      servings: num(servings),
      prepMin: num(prep),
      cookMin: num(cook),
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      sourceUrl: existing?.sourceUrl ?? null,
      sourceAuthor: existing?.sourceAuthor ?? null,
      description: existing?.description ?? null,
      cuisine: existing?.cuisine ?? null,
      totalMin: null,
      ingredients: lines(ingredients).map(parseIngredientLine),
      steps: lines(steps).map((text) => ({ text })),
    };
    save.mutate(input, {
      onSuccess: () => router.back(),
      onError: (e) => Alert.alert("Couldn't save", e.message),
    });
  };

  const field = [styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }];
  const ph = theme.textSecondary;

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: id ? "Edit recipe" : "New recipe",
          headerRight: () => (
            <Pressable onPress={onSave} disabled={save.isPending} hitSlop={8}>
              <ThemedText type="linkPrimary">Save</ThemedText>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextInput style={field} value={title} onChangeText={setTitle} placeholder="Title" placeholderTextColor={ph} />
        <TextInput style={field} value={servings} onChangeText={setServings} placeholder="Servings" placeholderTextColor={ph} keyboardType="number-pad" />
        <TextInput style={field} value={prep} onChangeText={setPrep} placeholder="Prep (min)" placeholderTextColor={ph} keyboardType="number-pad" />
        <TextInput style={field} value={cook} onChangeText={setCook} placeholder="Cook (min)" placeholderTextColor={ph} keyboardType="number-pad" />
        <TextInput style={field} value={tags} onChangeText={setTags} placeholder="Tags, comma separated" placeholderTextColor={ph} autoCapitalize="none" />
        <ThemedText type="smallBold">Ingredients (one per line)</ThemedText>
        <TextInput style={[...field, styles.multi]} value={ingredients} onChangeText={setIngredients} multiline placeholder={"200 g spaghetti\n3 clove garlic"} placeholderTextColor={ph} />
        <ThemedText type="smallBold">Steps (one per line)</ThemedText>
        <TextInput style={[...field, styles.multi]} value={steps} onChangeText={setSteps} multiline placeholder={"Boil the pasta\nMake the sauce"} placeholderTextColor={ph} />
      </ScrollView>
    </ThemedView>
  );
}

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

/** "1 1/2 cup flour" -> { quantity: 1.5, unit: "cup", item: "flour" }; falls back to the raw text. */
export function parseIngredientLine(line: string): NonNullable<RecipeInput["ingredients"]>[number] {
  const m = line.match(/^((?:\d+\s+)?\d+\/\d+|\d+(?:[.,]\d+)?\s?[¼½¾⅓⅔⅛]?|[¼½¾⅓⅔⅛])\s*(.*)$/);
  const quantity = m?.[1] ? parseQuantity(m[1]) : null;
  if (!m || quantity === null || !m[2]) return { item: line, rawText: line };
  const rest = m[2].trim();
  const unit = rest.match(
    /^(g|kg|ml|l|oz|lb|lbs|cups?|tbsp|tsp|tablespoons?|teaspoons?|cloves?|pinch|cans?|slices?)\b\.?\s+(.+)$/i,
  );
  return unit?.[1] && unit[2]
    ? { quantity, unit: unit[1].toLowerCase(), item: unit[2], rawText: line }
    : { quantity, item: rest, rawText: line };
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six },
  input: { borderRadius: 12, padding: Spacing.three, fontSize: 16 },
  multi: { minHeight: 140, textAlignVertical: "top" },
});
