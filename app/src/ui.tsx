import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { theme, type } from "./theme";

export function Rise({ children }: { children: ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const shift = useRef(new Animated.Value(8)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(shift, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, shift]);
  return <Animated.View style={{ opacity, transform: [{ translateY: shift }] }}>{children}</Animated.View>;
}

export function Label({ children, light }: { children: string; light?: boolean }) {
  return <Text style={[styles.label, light ? styles.light : null]}>{children}</Text>;
}

export function Title({ children }: { children: string }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function BlackBar({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.bar} accessibilityRole="button">
      <Text style={styles.barText}>{label}</Text>
    </Pressable>
  );
}

export function TextChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.chip} accessibilityRole="button">
      <Text style={[styles.chipText, active ? styles.chipOn : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: {
    fontFamily: type.sansMed,
    fontSize: 11,
    letterSpacing: 1.8,
    textTransform: "uppercase",
    color: theme.mute,
  },
  light: { color: "#F3EEE6" },
  title: {
    fontFamily: type.serif,
    fontSize: 42,
    lineHeight: 46,
    color: theme.ink,
    letterSpacing: -0.4,
  },
  bar: {
    backgroundColor: theme.ink,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
  },
  barText: {
    fontFamily: type.sansMed,
    color: "#F3EEE6",
    fontSize: 13,
    letterSpacing: 1.6,
    textTransform: "uppercase",
  },
  chip: {
    paddingVertical: 8,
    paddingRight: 18,
  },
  chipText: {
    fontFamily: type.sans,
    fontSize: 14,
    color: theme.mute,
  },
  chipOn: {
    color: theme.oxblood,
    borderBottomWidth: 1,
    borderBottomColor: theme.oxblood,
  },
});
