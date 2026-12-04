import * as ImagePicker from "expo-image-picker";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { theme, type } from "../theme";
import { useStore } from "../store";
import { Label, Title } from "../ui";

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
      <Pressable onPress={() => setScreen("closet")} hitSlop={10}>
        <Label>Back</Label>
      </Pressable>
      <Title>New photo</Title>
      <Text style={styles.note}>An outfit photo, full length. Each piece becomes its own card.</Text>
      <View style={styles.actions}>
        {Platform.OS === "web" ? null : (
          <Pressable onPress={() => void take(false)} disabled={busy}>
            <Text style={styles.action}>Camera</Text>
          </Pressable>
        )}
        <Pressable onPress={() => void take(true)} disabled={busy}>
          <Text style={styles.action}>{Platform.OS === "web" ? "Choose a photo" : "Library"}</Text>
        </Pressable>
      </View>
      {busy ? <Text style={styles.note}>{progress || "Looking at the photo"}</Text> : null}
      <View style={styles.rule} />
    </View>
  );
}

export function Thumb({ uri, size = 72 }: { uri: string; size?: number }) {
  return <Image source={{ uri }} style={{ width: size, height: size * 1.25, backgroundColor: theme.paper }} resizeMode="contain" />;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.bg,
    paddingHorizontal: 28,
    paddingTop: 28,
    paddingBottom: 88,
    gap: 16,
  },
  note: {
    fontFamily: type.sans,
    fontSize: 15,
    color: theme.mute,
  },
  actions: {
    marginTop: 28,
    gap: 18,
  },
  action: {
    fontFamily: type.serif,
    fontSize: 36,
    color: theme.ink,
  },
  rule: {
    marginTop: "auto",
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.rule,
  },
});
