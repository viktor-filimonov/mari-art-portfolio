import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Podium } from "../Podium";
import { useStore } from "../store";
import { theme, type } from "../theme";
import { Label, Title } from "../ui";

export function AvatarCreateScreen() {
  const { saveAvatar, setScreen, avatar, busy, progress } = useStore();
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
        <Label>Back</Label>
      </Pressable>
      <Title>Your figure</Title>
      <Text style={styles.note}>One full-length photo, standing, facing the camera.</Text>
      <Podium previewUri={uri ?? undefined} worn={[]} />
      <View style={styles.actions}>
        {Platform.OS === "web" ? null : (
          <Pressable onPress={() => void pick(false)} disabled={busy}>
            <Text style={styles.action}>Camera</Text>
          </Pressable>
        )}
        <Pressable onPress={() => void pick(true)} disabled={busy}>
          <Text style={styles.action}>{Platform.OS === "web" ? "Choose a photo" : "Library"}</Text>
        </Pressable>
      </View>
      {busy ? <Text style={styles.note}>{progress || "Working on the photo"}</Text> : null}
      <Pressable
        style={[styles.bar, uri && !busy ? null : styles.off]}
        onPress={() => {
          if (uri && !busy) void saveAvatar(uri);
        }}
      >
        <Text style={styles.barText}>Use this photo</Text>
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
