import * as ImagePicker from "expo-image-picker";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "../icons";
import { useStore } from "../store";
import { radius, theme, type } from "../theme";
import { Body, GhostButton, TopBar, Working } from "../ui";

const tips = ["One person, full length", "Standing, facing the camera", "Photos never leave this device"];

export function AddScreen() {
  const { ingest, busy, progress, setScreen } = useStore();

  const take = async (library: boolean) => {
    if (!library) {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return;
    }
    const result = library
      ? await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsMultipleSelection: true,
          quality: 0.9,
        })
      : await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (result.canceled || !result.assets?.length) return;
    await ingest(
      result.assets.map((asset) => ({
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
      })),
    );
  };

  return (
    <View style={styles.screen}>
      <TopBar title="Add pieces" onBack={() => setScreen("closet")} />
      <Pressable
        onPress={() => void take(true)}
        disabled={busy}
        accessibilityRole="button"
        style={[styles.drop, busy ? styles.dropBusy : null]}
      >
        <View style={styles.dropIcon}>
          <Icon name="image" size={26} />
        </View>
        <Text style={styles.dropTitle}>{busy ? "Reading your photo" : "Choose an outfit photo"}</Text>
        <Body style={styles.center}>
          {busy ? "This takes a few seconds the first time." : "Every piece you are wearing becomes its own card."}
        </Body>
      </Pressable>
      {busy ? <Working label={progress || "Looking at the photo"} /> : null}
      {Platform.OS === "web" || busy ? null : (
        <GhostButton label="Take a photo" icon="image" onPress={() => void take(false)} />
      )}
      <View style={styles.tips}>
        {tips.map((tip) => (
          <View key={tip} style={styles.tip}>
            <Icon name="check" size={16} color={theme.mute} />
            <Text style={styles.tipText}>{tip}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 18,
  },
  drop: {
    minHeight: 300,
    borderRadius: radius.card,
    backgroundColor: theme.card,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "rgba(28,28,30,0.22)",
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 10,
  },
  dropBusy: { opacity: 0.7 },
  dropIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.tile,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  dropTitle: { fontFamily: type.sansSemi, fontSize: 18, color: theme.ink, textAlign: "center" },
  center: { textAlign: "center" } as never,
  tips: { gap: 10, marginTop: 4 },
  tip: { flexDirection: "row", alignItems: "center", gap: 10 },
  tipText: { fontFamily: type.sans, fontSize: 14, color: theme.mute },
});
