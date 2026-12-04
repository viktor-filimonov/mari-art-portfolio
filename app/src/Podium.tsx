import { useEffect, useRef } from "react";
import { Animated, Easing, Image, Platform, StyleSheet, View } from "react-native";
import { shadow } from "./theme";
import type { Avatar, Box, Category, Item, Slots } from "./types";

const TURN_MS = 18000;
/** Figure box is this many times narrower than tall. */
const ASPECT = 0.46;
const BASE_H = 500;

// The turn needs a back view. With a single photo the figure stands still.
const TURN_CSS = `
#podium-turn { animation: podium-scale ${TURN_MS}ms linear infinite; transform-origin: 50% 72%; }
@keyframes podium-scale {
  0% { transform: scaleX(1); }
  25% { transform: scaleX(0.045); }
  50% { transform: scaleX(1); }
  75% { transform: scaleX(0.045); }
  100% { transform: scaleX(1); }
}
#podium-front { animation: podium-front ${TURN_MS}ms linear infinite; }
@keyframes podium-front {
  0%, 16% { opacity: 1; }
  30%, 70% { opacity: 0; }
  84%, 100% { opacity: 1; }
}
#podium-back { opacity: 0; animation: podium-back ${TURN_MS}ms linear infinite; }
@keyframes podium-back {
  0%, 16% { opacity: 0; }
  30%, 70% { opacity: 1; }
  84%, 100% { opacity: 0; }
}
`;

function useTurntableCss(on: boolean) {
  useEffect(() => {
    if (!on || Platform.OS !== "web" || typeof document === "undefined") return;
    const node = document.createElement("style");
    node.setAttribute("data-podium", "1");
    node.textContent = TURN_CSS;
    document.head.appendChild(node);
    return () => node.remove();
  }, [on]);
}

type SlotName = keyof Slots;

// Where pieces sit on a standing figure when the photo was not parsed.
const fallback: Record<SlotName, Box> = {
  top: { x: 0.18, y: 0.2, w: 0.64, h: 0.26 },
  bottom: { x: 0.2, y: 0.44, w: 0.6, h: 0.26 },
  dress: { x: 0.18, y: 0.2, w: 0.64, h: 0.5 },
  shoes: { x: 0.26, y: 0.88, w: 0.48, h: 0.12 },
  bag: { x: 0.0, y: 0.44, w: 0.3, h: 0.2 },
};

function slotOf(category: Category): SlotName {
  if (category === "dress") return "dress";
  if (category === "bottom") return "bottom";
  if (category === "shoes") return "shoes";
  if (category === "bag" || category === "accessory") return "bag";
  return "top";
}

const layer: Record<Category, number> = {
  shoes: 1,
  bottom: 2,
  dress: 3,
  top: 4,
  outerwear: 5,
  bag: 6,
  accessory: 7,
};

/** Rectangle for a worn piece inside the figure box, in px. */
function frameFor(item: Item, FIGURE_H: number, avatar?: Pick<Avatar, "size" | "slots"> | null) {
  const FIGURE_W = FIGURE_H * ASPECT;
  const size = avatar?.size ?? { w: FIGURE_W, h: FIGURE_H };
  const scale = Math.min(FIGURE_W / size.w, FIGURE_H / size.h);
  const dw = size.w * scale;
  const dh = size.h * scale;
  const ox = (FIGURE_W - dw) / 2;
  const oy = (FIGURE_H - dh) / 2;
  const name = slotOf(item.category);
  const box = avatar?.slots?.[name] ?? fallback[name];
  const slot = { x: ox + box.x * dw, y: oy + box.y * dh, w: box.w * dw, h: box.h * dh };
  if (!item.fit) return { left: slot.x, top: slot.y, width: slot.w, height: slot.h };
  // Cut from an outfit photo: keep its true size against the body.
  const grow = name === "shoes" || name === "bag" ? 1 : 1.06;
  const width = item.fit.w * dh * grow;
  const height = item.fit.h * dh * grow;
  const left = slot.x + slot.w / 2 - width / 2;
  if (name === "shoes") return { left, top: slot.y + slot.h - height, width, height };
  if (name === "bag") return { left, top: slot.y + slot.h / 2 - height / 2, width, height };
  return { left, top: slot.y - dh * 0.008, width, height };
}

export function Podium({
  avatar,
  previewUri,
  worn,
  height = BASE_H,
}: {
  avatar?: Avatar | null;
  /** A photo not yet cut out, shown as is. */
  previewUri?: string;
  worn: Item[];
  /** Height of the figure in px; the podium is drawn below it. */
  height?: number;
}) {
  const FIGURE_H = Math.round(height);
  const FIGURE_W = Math.round(FIGURE_H * ASPECT);
  const box = { width: FIGURE_W, height: FIGURE_H };
  const discW = Math.round(FIGURE_W * 1.5);
  const discH = Math.round(discW * 0.24);
  const backUri = avatar?.backUri;
  const turning = Boolean(backUri);
  useTurntableCss(turning);
  const turn = useRef(new Animated.Value(0)).current;
  const web = Platform.OS === "web";

  useEffect(() => {
    if (web || !turning) return;
    const anim = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: TURN_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [turn, web, turning]);

  const scaleX = turn.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [1, 0.045, 1, 0.045, 1],
  });
  const frontOpacity = turn.interpolate({
    inputRange: [0, 0.16, 0.3, 0.7, 0.84, 1],
    outputRange: [1, 1, 0, 0, 1, 1],
  });
  const backOpacity = turn.interpolate({
    inputRange: [0, 0.16, 0.3, 0.7, 0.84, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });

  // Under a tried-on top, skirt or dress the figure wears a plain slip.
  const covered = worn.some((item) => item.category !== "shoes" && item.category !== "bag" && item.category !== "accessory");
  const bodyUri = previewUri ?? (covered ? (avatar?.baseUri ?? avatar?.cutoutUri) : avatar?.cutoutUri);
  const ordered = [...worn].sort((a, b) => layer[a.category] - layer[b.category]);

  const figure = (
    <View style={[styles.figure, box]} nativeID={web && turning ? "podium-turn" : undefined} testID="podium-figure">
      <View style={box} nativeID={web && turning ? "podium-front" : undefined}>
        {bodyUri ? (
          <Image source={{ uri: bodyUri }} style={box} resizeMode="contain" />
        ) : (
          <View style={[styles.formHost, box]}>
            <View style={{ transform: [{ scale: FIGURE_H / BASE_H }], transformOrigin: "50% 100%" }}>
              <Mannequin />
            </View>
          </View>
        )}
        {ordered.map((item) => (
          <Image
            key={item.id}
            source={{ uri: item.fit && item.beautified ? item.originalCropUri : item.cropUri }}
            style={[styles.worn, frameFor(item, FIGURE_H, avatar)]}
            resizeMode="contain"
          />
        ))}
      </View>
      {backUri ? (
        <View
          style={[styles.backLayer, box, web ? null : styles.hiddenBack]}
          nativeID={web ? "podium-back" : undefined}
          pointerEvents="none"
        >
          <Image source={{ uri: backUri }} style={box} resizeMode="contain" />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.stage, { height: FIGURE_H + Math.round(discH * 0.55) }]}>
      <View style={[styles.disc, { width: discW, height: discH }]} />
      <View style={[styles.contact, { width: FIGURE_W * 0.62, height: discH * 0.26, bottom: discH * 0.42 }]} />
      {web || !turning ? (
        figure
      ) : (
        <Animated.View style={{ transform: [{ scaleX }] }}>
          <Animated.View style={{ opacity: frontOpacity }}>{figure}</Animated.View>
        </Animated.View>
      )}
      {!web && backUri ? (
        <Animated.View pointerEvents="none" style={[styles.nativeBack, box, { opacity: backOpacity, transform: [{ scaleX }] }]}>
          <Image source={{ uri: backUri }} style={box} resizeMode="contain" />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** A quiet dress form, shown until there is a photo. */
function Mannequin() {
  return (
    <View style={styles.form}>
      <View style={styles.formHead} />
      <View style={styles.formNeck} />
      <View style={styles.formTorso} />
      <View style={styles.formLegs}>
        <View style={styles.formLeg} />
        <View style={styles.formLeg} />
      </View>
    </View>
  );
}

const FORM = "#DCD9D4";

const styles = StyleSheet.create({
  stage: { alignItems: "center", justifyContent: "flex-start" },
  figure: { alignItems: "center", justifyContent: "flex-end" },
  backLayer: { position: "absolute", left: 0, top: 0 },
  hiddenBack: { opacity: 0 },
  nativeBack: { position: "absolute", top: 0 },
  worn: { position: "absolute" },
  formHost: { alignItems: "center", justifyContent: "flex-end" },
  form: { width: 230, height: BASE_H, alignItems: "center", justifyContent: "flex-end" },
  formHead: { width: 54, height: 66, borderRadius: 27, backgroundColor: FORM },
  formNeck: { width: 20, height: 16, backgroundColor: FORM, marginTop: -2 },
  formTorso: {
    width: 112,
    height: 190,
    backgroundColor: FORM,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    marginTop: -2,
  },
  formLegs: { flexDirection: "row", gap: 10, marginTop: -14 },
  formLeg: { width: 40, height: 232, backgroundColor: FORM, borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
  // A low white plinth; the figure stands on its middle.
  disc: {
    position: "absolute",
    bottom: 0,
    borderRadius: "50%",
    backgroundColor: "#FFFFFF",
    boxShadow: `${shadow.card}, inset 0 -6px 10px rgba(28,28,30,0.05)`,
  },
  contact: {
    position: "absolute",
    borderRadius: 999,
    backgroundColor: "rgba(28,28,30,0.13)",
    filter: "blur(6px)",
  } as never,
});
