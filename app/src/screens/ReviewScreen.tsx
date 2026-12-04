import { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { categories, categoryLabel } from "../copy";
import { useStore } from "../store";
import { theme, type } from "../theme";
import { Label } from "../ui";

export function ReviewScreen() {
  const { drafts, updateDraft, beautifyDraft, confirmReview } = useStore();
  const [index, setIndex] = useState(0);
  const [editing, setEditing] = useState(false);
  const draft = drafts[index] ?? drafts[0];
  if (!draft) {
    return (
      <View style={styles.empty}>
        <Text style={styles.meta}>Nothing found in this photo</Text>
      </View>
    );
  }
  const plate = draft.showing === "studio" ? "#F7F4EF" : "#E4DDD2";
  return (
    <View style={styles.screen}>
      <Label>Review</Label>
      <View style={[styles.frame, { backgroundColor: plate }, draft.selected ? null : styles.dim]}>
        <Image
          source={{ uri: draft.showing === "studio" ? draft.cropUri : draft.originalCropUri }}
          style={styles.image}
          resizeMode="contain"
        />
      </View>
      <View style={styles.metaRow}>
        <Pressable onPress={() => setEditing((value) => !value)}>
          <Text style={styles.category}>{categoryLabel[draft.category]}</Text>
        </Pressable>
        <Pressable onPress={() => updateDraft(draft.id, { selected: !draft.selected })}>
          <Text style={styles.link}>{draft.selected ? "Remove" : "Keep"}</Text>
        </Pressable>
      </View>
      {editing ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.editRow}>
          {categories.map((category) => (
            <Pressable key={category} onPress={() => updateDraft(draft.id, { category })}>
              <Text style={[styles.link, category === draft.category ? styles.on : null]}>
                {categoryLabel[category]}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {draft.notice ? <Text style={styles.notice}>{draft.notice}</Text> : null}
      <View style={styles.metaRow}>
        <Pressable onPress={() => void beautifyDraft(draft.id)}>
          <Text style={styles.link}>Studio shot</Text>
        </Pressable>
        {draft.beautified ? (
          <>
            <Pressable onPress={() => updateDraft(draft.id, { showing: "crop" })}>
              <Text style={styles.link}>Before</Text>
            </Pressable>
            <Pressable onPress={() => updateDraft(draft.id, { showing: "studio" })}>
              <Text style={styles.link}>After</Text>
            </Pressable>
            <Pressable
              onPress={() => updateDraft(draft.id, { showing: "crop", beautified: false, notice: undefined })}
            >
              <Text style={styles.link}>Revert</Text>
            </Pressable>
          </>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.strip}>
        {drafts.map((item, itemIndex) => (
          <Pressable key={item.id} onPress={() => setIndex(itemIndex)}>
            <Image
              source={{ uri: item.thumbUri }}
              style={[styles.thumb, itemIndex === index ? styles.thumbOn : null, item.selected ? null : styles.dim]}
              resizeMode="contain"
            />
          </Pressable>
        ))}
      </ScrollView>
      <Pressable onPress={confirmReview} style={styles.bar}>
        <Text style={styles.barText}>Save to closet</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.bg,
    paddingTop: 24,
  },
  empty: { flex: 1, backgroundColor: theme.bg, padding: 28 },
  frame: {
    flex: 1,
    marginHorizontal: 20,
    marginTop: 12,
  },
  image: { flex: 1 },
  dim: { opacity: 0.35 },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  category: {
    fontFamily: type.sansMed,
    fontSize: 11,
    letterSpacing: 1.8,
    textTransform: "uppercase",
    color: theme.ink,
  },
  link: {
    fontFamily: type.sans,
    fontSize: 13,
    color: theme.mute,
  },
  on: { color: theme.oxblood },
  notice: {
    paddingHorizontal: 24,
    paddingTop: 6,
    fontFamily: type.sans,
    fontSize: 13,
    color: theme.oxblood,
  },
  fixed: { flexGrow: 0, flexShrink: 0 },
  editRow: { paddingHorizontal: 24, gap: 14, paddingTop: 8 },
  strip: { paddingHorizontal: 20, gap: 8, paddingVertical: 14 },
  thumb: {
    width: 48,
    height: 64,
    backgroundColor: theme.paper,
    borderRadius: 2,
  },
  thumbOn: { borderBottomWidth: 1, borderBottomColor: theme.ink },
  bar: {
    backgroundColor: theme.ink,
    alignItems: "center",
    paddingVertical: 18,
  },
  barText: {
    color: "#F3EEE6",
    fontFamily: type.sansMed,
    letterSpacing: 1.8,
    textTransform: "uppercase",
    fontSize: 13,
  },
  meta: { fontFamily: type.sans, color: theme.mute },
});
