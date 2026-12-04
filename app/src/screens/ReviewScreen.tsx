import { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { categories, categoryLabel, colorLabel } from "../copy";
import { useStore } from "../store";
import { radius, theme, type } from "../theme";
import { Chip, IconButton, PrimaryButton, Thumb, TopBar } from "../ui";

export function ReviewScreen() {
  const { drafts, updateDraft, beautifyDraft, confirmReview, discardReview } = useStore();
  const [index, setIndex] = useState(0);
  const draft = drafts[index] ?? drafts[0];
  if (!draft) {
    return (
      <View style={styles.screen}>
        <TopBar title="Review" onBack={discardReview} />
        <Text style={styles.meta}>Nothing found in this photo. Try one where the whole outfit is in view.</Text>
      </View>
    );
  }
  const kept = drafts.filter((item) => item.selected).length;
  return (
    <View style={styles.screen}>
      <TopBar
        title="Review"
        onBack={discardReview}
        right={<Text style={styles.meta}>{`${kept} of ${drafts.length} kept`}</Text>}
      />
      <View style={[styles.frame, draft.showing === "studio" ? styles.frameStudio : null]}>
        <Image
          source={{ uri: draft.showing === "studio" ? draft.cropUri : draft.originalCropUri }}
          style={[styles.image, draft.selected ? null : styles.dim]}
          resizeMode="contain"
        />
        <View style={styles.keep}>
          <IconButton
            icon={draft.selected ? "check" : "plus"}
            label={draft.selected ? "Leave this piece out" : "Keep this piece"}
            active={draft.selected}
            onPress={() => updateDraft(draft.id, { selected: !draft.selected })}
          />
        </View>
      </View>
      <View style={styles.nameRow}>
        <Text style={styles.name}>{categoryLabel[draft.category]}</Text>
        <Text style={styles.meta}>{colorLabel[draft.colors[0]]}</Text>
      </View>
      {draft.notice ? <Text style={styles.notice}>{draft.notice}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.row}>
        {categories.map((category) => (
          <Chip
            key={category}
            label={categoryLabel[category]}
            active={category === draft.category}
            onPress={() => updateDraft(draft.id, { category })}
          />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.row}>
        {draft.beautified ? (
          <>
            <Chip label="Cutout" active={draft.showing === "crop"} onPress={() => updateDraft(draft.id, { showing: "crop" })} />
            <Chip label="Studio" active={draft.showing === "studio"} onPress={() => updateDraft(draft.id, { showing: "studio" })} />
            <Chip
              label="Undo studio"
              onPress={() => updateDraft(draft.id, { showing: "crop", beautified: false, notice: undefined })}
            />
          </>
        ) : (
          <Chip label="Make a studio shot" onPress={() => void beautifyDraft(draft.id)} />
        )}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.row}>
        {drafts.map((item, itemIndex) => (
          <Pressable key={item.id} onPress={() => setIndex(itemIndex)} style={item.selected ? null : styles.dim}>
            <Thumb uri={item.thumbUri} size={58} on={itemIndex === index} />
          </Pressable>
        ))}
      </ScrollView>
      <PrimaryButton
        label={kept === 1 ? "Save 1 piece to closet" : `Save ${kept} pieces to closet`}
        onPress={confirmReview}
        disabled={kept === 0}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fixed: { flexGrow: 0, flexShrink: 0 },
  screen: {
    flex: 1,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 24,
    gap: 14,
  },
  frame: {
    flex: 1,
    minHeight: 220,
    borderRadius: radius.card,
    backgroundColor: theme.tile,
    padding: 22,
  },
  frameStudio: { backgroundColor: "#F7F4EF", padding: 0, overflow: "hidden" },
  image: { flex: 1 },
  keep: { position: "absolute", top: 14, right: 14 },
  dim: { opacity: 0.35 },
  nameRow: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  name: {
    fontFamily: type.sansSemi,
    fontSize: 13,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: theme.ink,
  },
  meta: { fontFamily: type.sans, fontSize: 14, color: theme.mute },
  notice: { fontFamily: type.sans, fontSize: 13, color: theme.warn },
  row: { gap: 8, paddingRight: 8 },
});
