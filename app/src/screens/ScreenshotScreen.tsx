import { useEffect, useMemo, useRef, useState } from "react";
import { Image, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { colorLabel, colorSwatch } from "../copy";
import { useStore, type ShotPiece } from "../store";
import { radius, theme, type } from "../theme";
import type { ColorName, Region } from "../types";
import { Chip, GhostButton, PrimaryButton, Thumb, TopBar, Working } from "../ui";
import { cropRegion } from "../vision";

const kinds: { kind: ShotPiece["kind"]; category: ShotPiece["category"]; label: string }[] = [
  { kind: "top", category: "top", label: "Top" },
  { kind: "dress", category: "dress", label: "Dress" },
  { kind: "skirt", category: "bottom", label: "Skirt" },
  { kind: "pants", category: "bottom", label: "Trousers" },
  { kind: "jacket", category: "outerwear", label: "Jacket" },
  { kind: "shoes", category: "shoes", label: "Shoes" },
  { kind: "bag", category: "bag", label: "Bag" },
];
const colors = Object.keys(colorLabel) as ColorName[];

/** Smallest box, as a share of the screenshot's side. */
const MIN = 0.06;
/** How close to a corner a touch grabs it, in points. */
const GRAB = 30;

type Drag = { mode: "move"; start: Region } | { mode: "corner"; fx: number; fy: number; mx: number; my: number };

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

/** A box from a fixed corner to a moving one, kept inside the image and not too small. */
function spanned(fx: number, fy: number, mx: number, my: number): Region {
  let x2 = clamp(mx);
  let y2 = clamp(my);
  if (Math.abs(x2 - fx) < MIN) x2 = clamp(fx + (x2 >= fx ? MIN : -MIN));
  if (Math.abs(y2 - fy) < MIN) y2 = clamp(fy + (y2 >= fy ? MIN : -MIN));
  return { x: Math.min(fx, x2), y: Math.min(fy, y2), w: Math.abs(x2 - fx), h: Math.abs(y2 - fy) };
}

/**
 * A screenshot from a shop or a post: draw a box round one piece, say what it
 * is, and it goes to review to be redrawn on its own. Several pieces can come
 * from one screenshot.
 */
export function ScreenshotScreen() {
  const { shot, addShotPieces, setScreen, busy, progress } = useStore();
  const tall = shot ? shot.height > shot.width * 1.6 : false;
  // Phone screenshots usually have the product in the upper middle, under the shop's header.
  const [region, setRegion] = useState<Region>(tall ? { x: 0.08, y: 0.14, w: 0.84, h: 0.5 } : { x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  const [settled, setSettled] = useState(0);
  const [kind, setKind] = useState<(typeof kinds)[number] | null>(null);
  const [color, setColor] = useState<ColorName | null>(null);
  const [picked, setPicked] = useState(false);
  const [pieces, setPieces] = useState<ShotPiece[]>([]);
  const [working, setWorking] = useState(false);
  const [area, setArea] = useState({ w: 0, h: 0 });

  const aspect = shot && shot.width && shot.height ? shot.width / shot.height : 0.5;
  const shown = useMemo(() => {
    if (!area.w || !area.h) return { w: 0, h: 0 };
    const w = Math.min(area.w, area.h * aspect);
    return { w, h: w / aspect };
  }, [area, aspect]);

  const regionRef = useRef(region);
  regionRef.current = region;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const drag = useRef<Drag | null>(null);
  const overlay = useRef<unknown>(null);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          const { w, h } = shownRef.current;
          if (!w || !h) return;
          // On the web, measure against the overlay itself: locationX there can be relative to another element.
          const node = overlay.current as unknown as { getBoundingClientRect?: () => DOMRect } | null;
          const rect = node?.getBoundingClientRect?.();
          const native = event.nativeEvent as typeof event.nativeEvent & { clientX?: number; clientY?: number };
          const touch = native.touches?.[0] as { clientX?: number; clientY?: number } | undefined;
          const clientX = touch?.clientX ?? native.clientX;
          const clientY = touch?.clientY ?? native.clientY;
          const px = rect && clientX != null ? (clientX - rect.left) / w : event.nativeEvent.locationX / w;
          const py = rect && clientY != null ? (clientY - rect.top) / h : event.nativeEvent.locationY / h;
          const r = regionRef.current;
          const corners: [number, number, number, number][] = [
            [r.x, r.y, r.x + r.w, r.y + r.h],
            [r.x + r.w, r.y, r.x, r.y + r.h],
            [r.x, r.y + r.h, r.x + r.w, r.y],
            [r.x + r.w, r.y + r.h, r.x, r.y],
          ];
          const grabbed = corners.find(([cx, cy]) => Math.abs(cx - px) * w < GRAB && Math.abs(cy - py) * h < GRAB);
          if (grabbed) {
            drag.current = { mode: "corner", mx: grabbed[0], my: grabbed[1], fx: grabbed[2], fy: grabbed[3] };
          } else if (px > r.x && px < r.x + r.w && py > r.y && py < r.y + r.h) {
            drag.current = { mode: "move", start: r };
          } else {
            // A touch outside the box starts a new one there.
            drag.current = { mode: "corner", fx: px, fy: py, mx: px, my: py };
          }
        },
        onPanResponderMove: (_event, gesture) => {
          const { w, h } = shownRef.current;
          const current = drag.current;
          if (!current || !w || !h) return;
          const dx = gesture.dx / w;
          const dy = gesture.dy / h;
          if (current.mode === "move") {
            const { start } = current;
            setRegion({ ...start, x: clamp(start.x + dx, 0, 1 - start.w), y: clamp(start.y + dy, 0, 1 - start.h) });
          } else {
            setRegion(spanned(current.fx, current.fy, current.mx + dx, current.my + dy));
          }
        },
        onPanResponderRelease: () => {
          drag.current = null;
          setSettled((count) => count + 1);
        },
        onPanResponderTerminate: () => {
          drag.current = null;
          setSettled((count) => count + 1);
        },
      }),
    [],
  );

  // Guess the colour from the middle of the box each time it settles, until the person picks one.
  useEffect(() => {
    if (!shot || picked) return;
    let live = true;
    void cropRegion(shot.uri, regionRef.current, shot).then((crop) => {
      if (live && crop) setColor(crop.color);
    });
    return () => {
      live = false;
    };
  }, [shot, settled, picked]);

  if (!shot) {
    return (
      <View style={styles.screen}>
        <TopBar title="From a screenshot" onBack={() => setScreen("add")} />
        <Text style={styles.hint}>Choose a screenshot first.</Text>
      </View>
    );
  }

  const current = async (): Promise<ShotPiece | null> => {
    if (!kind) return null;
    const crop = await cropRegion(shot.uri, region, shot);
    if (!crop) return null;
    return { uri: crop.uri, kind: kind.kind, category: kind.category, color: color ?? crop.color };
  };

  const addAnother = async () => {
    setWorking(true);
    try {
      const piece = await current();
      if (piece) setPieces((list) => [...list, piece]);
      setKind(null);
      setPicked(false);
    } finally {
      setWorking(false);
    }
  };

  const finish = async () => {
    setWorking(true);
    try {
      const piece = await current();
      await addShotPieces(piece ? [...pieces, piece] : pieces);
    } finally {
      setWorking(false);
    }
  };

  const total = pieces.length + (kind ? 1 : 0);
  const boxStyle = {
    left: region.x * shown.w,
    top: region.y * shown.h,
    width: region.w * shown.w,
    height: region.h * shown.h,
  };

  return (
    <View style={styles.screen}>
      <TopBar
        title="From a screenshot"
        onBack={() => setScreen("add")}
        right={pieces.length ? <Text style={styles.meta}>{pieces.length === 1 ? "1 piece" : `${pieces.length} pieces`}</Text> : null}
      />
      <Text style={styles.hint}>Draw a box round one piece, then say what it is.</Text>
      <View style={styles.area} onLayout={(event) => setArea({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height })}>
        {shown.w ? (
          <View style={{ width: shown.w, height: shown.h }}>
            <Image source={{ uri: shot.uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
            <View ref={overlay as never} style={[StyleSheet.absoluteFill, styles.touch]} {...responder.panHandlers}>
              <View pointerEvents="none" style={[styles.shade, { left: 0, top: 0, right: 0, height: boxStyle.top }]} />
              <View
                pointerEvents="none"
                style={[styles.shade, { left: 0, top: boxStyle.top + boxStyle.height, right: 0, bottom: 0 }]}
              />
              <View pointerEvents="none" style={[styles.shade, { left: 0, top: boxStyle.top, width: boxStyle.left, height: boxStyle.height }]} />
              <View
                pointerEvents="none"
                style={[
                  styles.shade,
                  { left: boxStyle.left + boxStyle.width, top: boxStyle.top, right: 0, height: boxStyle.height },
                ]}
              />
              <View pointerEvents="none" style={[styles.box, boxStyle]}>
                <View style={[styles.handle, styles.nw]} />
                <View style={[styles.handle, styles.ne]} />
                <View style={[styles.handle, styles.sw]} />
                <View style={[styles.handle, styles.se]} />
              </View>
            </View>
          </View>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.row}>
        {kinds.map((option) => (
          <Chip key={option.kind} label={option.label} active={kind?.kind === option.kind} onPress={() => setKind(option)} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.row}>
        {/* The guessed or picked colour first, so it is in view. */}
        {(color ? [color, ...colors.filter((name) => name !== color)] : colors).map((name) => (
          <Chip
            key={name}
            label={colorLabel[name]}
            dot={colorSwatch[name]}
            active={color === name}
            onPress={() => {
              setColor(name);
              setPicked(true);
            }}
          />
        ))}
      </ScrollView>
      {pieces.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.row}>
          {pieces.map((piece, at) => (
            <Pressable
              key={`${at}-${piece.uri.length}`}
              accessibilityRole="button"
              accessibilityLabel="Remove this piece"
              onPress={() => setPieces((list) => list.filter((_, index) => index !== at))}
            >
              <Thumb uri={piece.uri} size={48} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {busy || working ? <Working label={progress || "Cutting out the piece"} /> : null}
      <View style={styles.buttons}>
        <GhostButton label="Add another piece" icon="plus" onPress={() => void addAnother()} disabled={!kind || working || busy} />
        <PrimaryButton
          label={total > 1 ? `Draw ${total} pieces` : "Draw this piece"}
          icon="sparkle"
          onPress={() => void finish()}
          disabled={!total || working || busy}
        />
      </View>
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
    gap: 12,
  },
  hint: { fontFamily: type.sans, fontSize: 14, color: theme.mute },
  meta: { fontFamily: type.sans, fontSize: 14, color: theme.mute },
  area: {
    flex: 1,
    minHeight: 240,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.card,
    backgroundColor: theme.tile,
    overflow: "hidden",
  },
  // Keeps the page from scrolling or selecting while the box is dragged.
  touch: { touchAction: "none", userSelect: "none", cursor: "crosshair" } as never,
  shade: { position: "absolute", backgroundColor: "rgba(28,28,30,0.45)" },
  box: { position: "absolute", borderWidth: 2, borderColor: theme.onInk },
  handle: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: theme.onInk,
    borderWidth: 2,
    borderColor: theme.ink,
  },
  nw: { left: -9, top: -9 },
  ne: { right: -9, top: -9 },
  sw: { left: -9, bottom: -9 },
  se: { right: -9, bottom: -9 },
  row: { gap: 8, paddingRight: 8 },
  buttons: { gap: 10 },
});
