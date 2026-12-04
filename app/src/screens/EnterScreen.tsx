import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { theme, type } from "../theme";
import { useStore } from "../store";
import { Label, Title } from "../ui";

export function EnterScreen() {
  const { enter } = useStore();
  const [email, setEmail] = useState("");
  return (
    <View style={styles.screen}>
      <Label>Wardrobe</Label>
      <Title>Yours.</Title>
      <Text style={styles.line}>One closet. No shop window.</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        placeholderTextColor={theme.mute}
        autoCapitalize="none"
        keyboardType="email-address"
        style={styles.input}
      />
      <Pressable onPress={() => enter(email)} style={styles.bar} accessibilityRole="button">
        <Text style={styles.barText}>Enter</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.bg,
    paddingHorizontal: 28,
    paddingTop: 72,
    justifyContent: "flex-end",
    paddingBottom: 36,
    gap: 14,
  },
  line: {
    fontFamily: type.serif,
    fontSize: 28,
    color: theme.ink,
    marginBottom: 24,
  },
  input: {
    fontFamily: type.sans,
    fontSize: 16,
    color: theme.ink,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.ink,
    paddingVertical: 12,
  },
  bar: {
    marginTop: 18,
    backgroundColor: theme.ink,
    alignItems: "center",
    paddingVertical: 16,
  },
  barText: {
    fontFamily: type.sansMed,
    color: "#F3EEE6",
    letterSpacing: 1.6,
    textTransform: "uppercase",
    fontSize: 13,
  },
});
