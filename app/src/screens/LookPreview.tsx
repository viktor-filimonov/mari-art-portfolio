import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { categoryLabel, todayISO } from "../copy";
import { drawnPieces, lookKey } from "../looks";
import { Podium } from "../Podium";
import { useStore } from "../store";
import { theme, type } from "../theme";
import type { Item } from "../types";
import { Eyebrow, GhostButton, PrimaryButton, Thumb, Working } from "../ui";
import { serverAvailable } from "../vision";

/**
 * The figure in the pieces chosen on Dress Me or laid on the canvas, drawn once the choice
 * settles (while `watching`), with the way on to Try on and to Looks.
 */
export function LookPreview({ worn, name, watching, figureHeight }: { worn: Item[]; name: string; watching: boolean; figureHeight: number }) {
  const { avatar, looks, drawingLooks, drawLook, setWearNext, setScreen, saveOutfit } = useStore();
  const drawnMode = Boolean(avatar?.drawn) && serverAvailable();
  const key = lookKey(avatar ?? null, worn);
  const look = worn.length ? looks[key] : undefined;
  const drawing = Boolean(drawingLooks[key]);

  // While the next look is drawn, the last one stays on the figure.
  const [lastLook, setLastLook] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (look) setLastLook(look);
    else if (!worn.length) setLastLook(undefined);
  }, [look, worn.length]);

  useEffect(() => {
    if (!watching || !drawnMode || !worn.length || look || drawing) return;
    const timer = setTimeout(() => void drawLook(worn), 800);
    return () => clearTimeout(timer);
    // drawLook and worn follow key; listing them would restart the wait on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watching, drawnMode, key, look, drawing]);

  const [savedKey, setSavedKey] = useState("");
  const saved = Boolean(worn.length) && savedKey === key;

  return (
    <View style={styles.preview}>
      <View style={styles.head}>
        <Eyebrow>On you</Eyebrow>
        <Text style={styles.quiet}>{worn.length === 1 ? "1 piece" : `${worn.length} pieces`}</Text>
      </View>
      {avatar ? (
        <View style={styles.figure}>
          <Podium avatar={avatar} worn={[]} previewUri={look ?? (drawing ? lastLook : undefined)} height={figureHeight} />
          {drawing ? (
            <View style={styles.note}>
              <Working label="Dressing your figure" />
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={styles.quiet}>Make your figure first, then the pieces you choose are put on it here.</Text>
      )}
      {worn.length ? (
        <View style={styles.wornRow}>
          {worn.map((item) => (
            <Thumb key={item.id} uri={item.thumbUri} size={34} />
          ))}
        </View>
      ) : avatar ? (
        <Text style={styles.quiet}>Choose pieces to see them on you.</Text>
      ) : null}
      {worn.length > 3 && drawnMode ? (
        <Text style={styles.quiet}>
          The figure wears three at a time: {drawnPieces(worn).map((item) => categoryLabel[item.category].toLowerCase()).join(", ")}.
        </Text>
      ) : null}
      {!avatar ? (
        <PrimaryButton label="Make my figure" icon="user" onPress={() => setScreen("avatar")} />
      ) : (
        <>
          <PrimaryButton
            label="Open in Try on"
            icon="user"
            onPress={() => {
              setWearNext(worn.map((item) => item.id));
              setScreen("tryon");
            }}
            disabled={!worn.length}
          />
          <GhostButton
            label={saved ? "Saved to Looks" : "Save as a look"}
            icon={saved ? "check" : "bookmark"}
            onPress={() => {
              saveOutfit({ itemIds: worn.map((item) => item.id), wornDate: todayISO(), occasion: name, photoUri: avatar.cutoutUri, avatarId: avatar.id });
              setSavedKey(key);
            }}
            disabled={!worn.length || saved}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { padding: 18, gap: 12 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  quiet: { fontFamily: type.sans, fontSize: 13, color: theme.mute, lineHeight: 18 },
  figure: { alignItems: "center", paddingVertical: 4 },
  note: { position: "absolute", top: 6, left: 0, right: 0, alignItems: "center" },
  wornRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
});
