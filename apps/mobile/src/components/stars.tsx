import { Pressable, StyleSheet, Text, View } from "react-native";

/** 1-5 star display. Pass onChange to make it tappable; tapping the current rating clears it. */
export function Stars({
  value,
  onChange,
  size = 20,
}: {
  value: number | null;
  onChange?: (next: number | null) => void;
  size?: number;
}) {
  return (
    <View style={styles.row} accessibilityLabel={value ? `${value} out of 5 stars` : "Not rated"}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = (
          <Text style={{ fontSize: size, color: value && n <= value ? "#f5a623" : "#9a9a9a" }}>
            {value && n <= value ? "★" : "☆"}
          </Text>
        );
        return onChange ? (
          <Pressable
            key={n}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Rate ${n}`}
            onPress={() => onChange(value === n ? null : n)}
          >
            {star}
          </Pressable>
        ) : (
          <View key={n}>{star}</View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", gap: 2 } });
