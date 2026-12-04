import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Podium } from "../Podium";
import { useStore } from "../store";
import { theme, type } from "../theme";
import { Label, Title } from "../ui";

export function AvatarCreateScreen() {
  const { saveAvatar, setScreen, avatar } = useStore();
  const [uri, setUri] = useState<string | null>(null);

  const pick = async (library: boolean) => {
    if (!library) {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return;
    }
    const result = library
      ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 })
      : await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (result.canceled || !result.assets?.[0]) return;
    setUri(result.assets[0].uri);
  };

  return (
    <View style={styles.screen}>
      <Pressable onPress={() => setScreen(avatar ? "tryon" : "closet")}>
        <Label>Назад</Label>
      </Pressable>
      <Title>Аватар</Title>
      <Text style={styles.note}>Один кадр в полный рост.</Text>
      <Podium cutoutUri={uri ?? undefined} worn={[]} />
      <View style={styles.actions}>
        <Pressable onPress={() => void pick(false)}>
          <Text style={styles.action}>Снять</Text>
        </Pressable>
        <Pressable onPress={() => void pick(true)}>
          <Text style={styles.action}>Из галереи</Text>
        </Pressable>
      </View>
      <Pressable
        style={[styles.bar, uri ? null : styles.off]}
        onPress={() => {
          if (uri) void saveAvatar(uri);
        }}
      >
        <Text style={styles.barText}>Оставить</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.studio, padding: 24, gap: 8 },
  note: { fontFamily: type.sans, color: theme.mute, fontSize: 15 },
  actions: { flexDirection: "row", gap: 22 },
  action: { fontFamily: type.serif, fontSize: 28, color: theme.ink },
  bar: { marginTop: "auto", backgroundColor: theme.ink, alignItems: "center", paddingVertical: 16 },
  off: { opacity: 0.35 },
  barText: {
    color: "#F3EEE6",
    fontFamily: type.sansMed,
    letterSpacing: 1.6,
    textTransform: "uppercase",
  },
});
