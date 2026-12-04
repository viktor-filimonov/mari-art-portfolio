import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Icon } from "../icons";
import { Podium } from "../Podium";
import { useStore } from "../store";
import { theme, type } from "../theme";
import { Card, GhostButton, PrimaryButton, TopBar, Working } from "../ui";

const tips = ["Full length, head to shoes", "Standing straight, facing the camera", "Plain background if you can"];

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
    <ScrollView style={styles.scroll} contentContainerStyle={styles.screen}>
      <TopBar title="Your figure" onBack={() => setScreen(avatar ? "tryon" : "closet")} />
      <View style={styles.stage}>
        <Podium previewUri={uri ?? undefined} worn={[]} height={360} />
      </View>
      <Card style={styles.card}>
        <Text style={styles.cardTitle}>One photo of you</Text>
        {tips.map((tip) => (
          <View key={tip} style={styles.tip}>
            <Icon name="check" size={16} color={theme.mute} />
            <Text style={styles.tipText}>{tip}</Text>
          </View>
        ))}
      </Card>
      {busy ? <Working label={progress || "Working on the photo"} /> : null}
      <View style={styles.actions}>
        <GhostButton
          label={uri ? "Choose another photo" : "Choose a photo"}
          icon="image"
          disabled={busy}
          onPress={() => void pick(true)}
        />
        {Platform.OS === "web" ? null : (
          <GhostButton label="Take a photo" disabled={busy} onPress={() => void pick(false)} />
        )}
        <PrimaryButton
          label="Use this photo"
          disabled={!uri || busy}
          onPress={() => {
            if (uri && !busy) void saveAvatar(uri);
          }}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  screen: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 18,
  },
  stage: { alignItems: "center", paddingTop: 4 },
  card: { gap: 10 },
  cardTitle: { fontFamily: type.sansSemi, fontSize: 16, color: theme.ink, marginBottom: 2 },
  tip: { flexDirection: "row", alignItems: "center", gap: 10 },
  tipText: { fontFamily: type.sans, fontSize: 14, color: theme.mute },
  actions: { gap: 10, marginTop: "auto" },
});
