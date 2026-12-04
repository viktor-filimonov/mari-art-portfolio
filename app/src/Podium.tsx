import { useEffect, useRef, type ComponentRef } from "react";
import { Animated, Easing, Image, Platform, StyleSheet, View } from "react-native";
import { theme } from "./theme";
import type { Avatar, Box, Category, Item, Slots } from "./types";

const TURN_MS = 18000;
const FIGURE_W = 230;
const FIGURE_H = 500;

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
function frameFor(item: Item, avatar?: Pick<Avatar, "size" | "slots"> | null) {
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
  onMeasure,
}: {
  avatar?: Avatar | null;
  /** A photo not yet cut out, shown as is. */
  previewUri?: string;
  worn: Item[];
  onMeasure?: (box: { x: number; y: number; w: number; h: number }) => void;
}) {
  const backUri = avatar?.backUri;
  const turning = Boolean(backUri);
  useTurntableCss(turning);
  const host = useRef<ComponentRef<typeof View>>(null);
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

  const measure = () => {
    host.current?.measureInWindow((x: number, y: number, w: number, h: number) =>
      onMeasure?.({ x, y, w, h }),
    );
  };

  // Under a tried-on top, skirt or dress the figure wears a plain slip.
  const covered = worn.some((item) => item.category !== "shoes" && item.category !== "bag" && item.category !== "accessory");
  const bodyUri = previewUri ?? (covered ? (avatar?.baseUri ?? avatar?.cutoutUri) : avatar?.cutoutUri);
  const ordered = [...worn].sort((a, b) => layer[a.category] - layer[b.category]);

  const figure = (
    <View style={styles.figure} nativeID={web && turning ? "podium-turn" : undefined} testID="podium-figure">
      <View style={styles.layer} nativeID={web && turning ? "podium-front" : undefined}>
        {bodyUri ? (
          <Image source={{ uri: bodyUri }} style={styles.photo} resizeMode="contain" />
        ) : (
          <Mannequin />
        )}
        {ordered.map((item) => (
          <Image
            key={item.id}
            source={{ uri: item.cropUri }}
            style={[styles.worn, frameFor(item, avatar)]}
            resizeMode="contain"
          />
        ))}
      </View>
      {backUri ? (
        <View
          style={[styles.backLayer, web ? null : styles.hiddenBack]}
          nativeID={web ? "podium-back" : undefined}
          pointerEvents="none"
        >
          <Image source={{ uri: backUri }} style={styles.photo} resizeMode="contain" />
        </View>
      ) : null}
    </View>
  );

  return (
    <View ref={host} onLayout={measure} style={styles.stage}>
      {web || !turning ? (
        figure
      ) : (
        <Animated.View style={{ transform: [{ scaleX }] }}>
          <Animated.View style={{ opacity: frontOpacity }}>{figure}</Animated.View>
        </Animated.View>
      )}
      {!web && backUri ? (
        <Animated.View pointerEvents="none" style={[styles.nativeBack, { opacity: backOpacity, transform: [{ scaleX }] }]}>
          <Image source={{ uri: backUri }} style={styles.photo} resizeMode="contain" />
        </Animated.View>
      ) : null}
      <View style={styles.disc}>
        <View style={styles.shadow} />
      </View>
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

const FORM = "#D2CBC0";

const styles = StyleSheet.create({
  stage: {
    alignItems: "center",
    justifyContent: "flex-end",
    minHeight: 520,
  },
  figure: {
    width: FIGURE_W,
    height: FIGURE_H,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  layer: {
    width: FIGURE_W,
    height: FIGURE_H,
  },
  backLayer: {
    position: "absolute",
    left: 0,
    top: 0,
    width: FIGURE_W,
    height: FIGURE_H,
  },
  hiddenBack: { opacity: 0 },
  nativeBack: {
    position: "absolute",
    top: 0,
    width: FIGURE_W,
    height: FIGURE_H,
  },
  photo: {
    width: FIGURE_W,
    height: FIGURE_H,
  },
  worn: {
    position: "absolute",
  },
  form: { width: FIGURE_W, height: FIGURE_H, alignItems: "center", justifyContent: "flex-end" },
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
  disc: {
    marginTop: -8,
    width: 210,
    height: 28,
    borderRadius: 105,
    backgroundColor: theme.disc,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(22,19,17,0.08)",
  },
  shadow: {
    width: 120,
    height: 12,
    borderRadius: 60,
    backgroundColor: "rgba(22,19,17,0.28)",
  },
});
