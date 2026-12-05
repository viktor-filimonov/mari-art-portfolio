import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "../icons";
import { useStore } from "../store";
import { radius, theme, type } from "../theme";
import { Body, GhostButton, TopBar, Working } from "../ui";

const tips = ["One person, full length", "Standing, facing the camera", "Photos never leave this device"];

/** The size of an image the picker did not measure, such as a pasted one. */
function sizeOf(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => Image.getSize(uri, (width, height) => resolve({ width, height }), () => resolve({ width: 0, height: 0 })));
}

/** On the web, whether this browser lets a button read an image from the clipboard. */
const canPaste = Platform.OS === "web" && typeof navigator !== "undefined" && typeof navigator.clipboard?.read === "function";

export function AddScreen() {
  const { ingest, busy, progress, setScreen, openShot } = useStore();
  const [pasteNote, setPasteNote] = useState("");

  const openImage = async (uri: string, width?: number, height?: number) => {
    const size = width && height ? { width, height } : await sizeOf(uri);
    openShot({ uri, ...size });
  };

  const pickScreenshot = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    await openImage(asset.uri, asset.width, asset.height);
  };

  const pasteScreenshot = async () => {
    try {
      for (const entry of await navigator.clipboard.read()) {
        const kind = entry.types.find((name) => name.startsWith("image/"));
        if (kind) {
          await openImage(URL.createObjectURL(await entry.getType(kind)));
          return;
        }
      }
      setPasteNote("No picture on the clipboard. Copy a screenshot first.");
    } catch {
      setPasteNote("The browser did not allow pasting. Choose the screenshot instead.");
    }
  };

  // On a computer, a screenshot pasted anywhere on this screen opens straight away.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const onPaste = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      void openImage(URL.createObjectURL(file));
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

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
      {busy ? null : (
        <Pressable onPress={() => void pickScreenshot()} accessibilityRole="button" style={styles.shot}>
          <View style={styles.shotIcon}>
            <Icon name="bag" size={22} />
          </View>
          <View style={styles.shotText}>
            <Text style={styles.shotTitle}>From a screenshot</Text>
            <Text style={styles.shotBody}>A piece from a shop or a post: box it, and it is drawn on its own.</Text>
          </View>
          <Icon name="chevron" size={18} color={theme.mute} />
        </Pressable>
      )}
      {canPaste && !busy ? (
        <GhostButton label="Paste a screenshot" icon="image" onPress={() => void pasteScreenshot()} />
      ) : null}
      {pasteNote ? <Text style={styles.note}>{pasteNote}</Text> : null}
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
    minHeight: 220,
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
  shot: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: radius.card,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.line,
  },
  shotIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.tile,
    alignItems: "center",
    justifyContent: "center",
  },
  shotText: { flex: 1, gap: 2 },
  shotTitle: { fontFamily: type.sansSemi, fontSize: 16, color: theme.ink },
  shotBody: { fontFamily: type.sans, fontSize: 13, color: theme.mute },
  note: { fontFamily: type.sans, fontSize: 13, color: theme.warn, textAlign: "center" },
  tips: { gap: 10, marginTop: 4 },
  tip: { flexDirection: "row", alignItems: "center", gap: 10 },
  tipText: { fontFamily: type.sans, fontSize: 14, color: theme.mute },
});
