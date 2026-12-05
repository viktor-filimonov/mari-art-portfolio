import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { categories, categoryLabel, categoryPlural } from "../copy";
import { Icon, type IconName } from "../icons";
import { keep, recall } from "../keep";
import { putOn } from "../looks";
import { useStore } from "../store";
import { radius, shadow, theme, type } from "../theme";
import type { Category, Item } from "../types";
import { Tabs } from "../ui";
import { clearWhite } from "../vision";
import { DressMe } from "./DressMe";
import { LookPreview } from "./LookPreview";

/**
 * Canvas: a board to lay pieces out on, the way a mood board is made. Pieces from the closet,
 * pictures from elsewhere and a line of text are moved, scaled, turned and stacked; the closet
 * pieces on the board can be put on the figure straight from here.
 */

/** The board in its own units; it is shown scaled to fit. 4:5, the shape of a post. */
const BW = 1000;
const BH = 1250;
const SNAP = 12;

type El = {
  id: string;
  kind: "image" | "text";
  /** A closet piece: what is put on the figure. */
  itemId?: string;
  uri?: string;
  text?: string;
  color?: string;
  /** Centre, width and height over width, in board units; turn in degrees. */
  x: number;
  y: number;
  w: number;
  ratio: number;
  rot: number;
  flip?: boolean;
};

type Board = { id: string; name: string; bg: string; els: El[]; updatedAt: number };

const BACKDROPS = ["#F4F4F2", "#FFFFFF", "#EFE6DA", "#E3E6EA", "#E9E1E4", "#1C1C1E"];
const INKS = ["#1C1C1E", "#9A3B3B", "#FAFAF9", "#8C8A86"];

/** How wide a piece lands on the board, by what it is. */
const landing: Record<Category, number> = {
  dress: 420,
  outerwear: 400,
  top: 360,
  bottom: 340,
  shoes: 260,
  bag: 280,
  accessory: 200,
};

const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const isWeb = Platform.OS === "web";
/** Web-only props and styles React Native's types do not know. */
const data = (values: Record<string, string>) => ({ dataSet: values }) as object;
const web = (style: object) => style as object;

function sizeOf(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => Image.getSize(uri, (width, height) => resolve({ width, height }), () => resolve({ width: 1, height: 1 })));
}

/** Text is one line, its size set by the box: about half a letter's height per letter across. */
const textRatio = (text: string) => 1 / (0.5 * Math.max(3, text.length));
const fontOf = (el: El) => el.w * el.ratio * 0.78;

const newBoard = (name: string): Board => ({ id: uid("board"), name, bg: BACKDROPS[0], els: [], updatedAt: Date.now() });

type Gesture = {
  mode: "move" | "scale" | "rotate" | "pinch";
  id: string;
  start: El;
  before: El[];
  px: number;
  py: number;
  /** For scale and rotate: distance and angle from the centre at the start. */
  d0: number;
  a0: number;
  moved: boolean;
};

export function BoardScreen() {
  const { items, openShot } = useStore();
  const [mode, setMode] = useState<"dress" | "canvas" | "boards">("canvas");
  const { width, height } = useWindowDimensions();
  const wide = width >= 980;

  // Boards are kept on this device, like the rest of the closet.
  const [boards, setBoards] = useState<Board[]>([]);
  const [currentId, setCurrentId] = useState("");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    void recall<{ boards: Board[]; current: string }>("boards").then((kept) => {
      if (!live) return;
      const list = kept?.boards?.length ? kept.boards : [newBoard("My board")];
      setBoards(list);
      setCurrentId(list.some((entry) => entry.id === kept?.current) ? kept!.current : list[0].id);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => void keep("boards", { boards, current: currentId }), 500);
    return () => clearTimeout(timer);
  }, [loaded, boards, currentId]);

  const board = boards.find((entry) => entry.id === currentId) ?? boards[0];
  const els = board?.els ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const [dropping, setDropping] = useState<string | null>(null);
  const [guides, setGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });
  const chosen = els.find((el) => el.id === selected) ?? null;

  // Undo and redo, per board, for this visit.
  const past = useRef<Record<string, El[][]>>({});
  const future = useRef<Record<string, El[][]>>({});
  const [, bump] = useState(0);
  const patchBoard = useCallback(
    (patch: Partial<Board>) =>
      setBoards((current) => current.map((entry) => (entry.id === currentId ? { ...entry, ...patch, updatedAt: Date.now() } : entry))),
    [currentId],
  );
  const commit = useCallback(
    (next: El[], before: El[] = els) => {
      (past.current[currentId] ??= []).push(before);
      if (past.current[currentId].length > 80) past.current[currentId].shift();
      future.current[currentId] = [];
      patchBoard({ els: next });
      bump((n) => n + 1);
    },
    [els, currentId, patchBoard],
  );
  const undo = () => {
    const previous = past.current[currentId]?.pop();
    if (!previous) return;
    (future.current[currentId] ??= []).push(els);
    patchBoard({ els: previous });
    bump((n) => n + 1);
  };
  const redo = () => {
    const next = future.current[currentId]?.pop();
    if (!next) return;
    (past.current[currentId] ??= []).push(els);
    patchBoard({ els: next });
    bump((n) => n + 1);
  };
  const canUndo = Boolean(past.current[currentId]?.length);
  const canRedo = Boolean(future.current[currentId]?.length);

  // Adding: each new piece lands a little below and right of the last, so none hides another.
  const landed = useRef(0);
  const place = (el: Omit<El, "x" | "y">) => {
    const step = (landed.current++ % 6) * 36;
    const added: El = { ...el, x: BW / 2 - 90 + step, y: BH / 2 - 110 + step } as El;
    commit([...els, added]);
    setSelected(added.id);
  };
  const addItem = async (item: Item) => {
    const size = await sizeOf(item.cropUri);
    place({ id: uid("el"), kind: "image", itemId: item.id, uri: item.cropUri, w: landing[item.category], ratio: size.height / size.width, rot: 0 });
  };
  const addPicture = async (uri: string) => {
    const cut = await clearWhite(uri, true);
    const size = await sizeOf(cut);
    place({ id: uid("el"), kind: "image", uri: cut, w: 300, ratio: size.height / size.width, rot: 0 });
  };
  const addText = () => {
    const text = "Date night";
    place({ id: uid("el"), kind: "text", text, color: board.bg === "#1C1C1E" ? INKS[2] : INKS[0], w: 520, ratio: textRatio(text), rot: 0 });
  };
  const upload = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    if (!result.canceled && result.assets[0]) await addPicture(result.assets[0].uri);
  };

  const change = (id: string, patch: Partial<El>) => commit(els.map((el) => (el.id === id ? { ...el, ...patch } : el)));
  const remove = (id: string) => {
    commit(els.filter((el) => el.id !== id));
    setSelected(null);
  };
  const duplicate = (id: string) => {
    const el = els.find((entry) => entry.id === id);
    if (!el) return;
    const copy = { ...el, id: uid("el"), x: el.x + 40, y: el.y + 40 };
    commit([...els, copy]);
    setSelected(copy.id);
  };
  const restack = (id: string, up: boolean) => {
    const at = els.findIndex((el) => el.id === id);
    const to = up ? at + 1 : at - 1;
    if (at < 0 || to < 0 || to >= els.length) return;
    const next = [...els];
    [next[at], next[to]] = [next[to], next[at]];
    commit(next);
  };
  const setText = (id: string, text: string) => {
    const el = els.find((entry) => entry.id === id);
    if (!el) return;
    // The letters keep their size: the box grows or shrinks around them.
    const font = fontOf(el);
    const ratio = textRatio(text);
    patchBoard({ els: els.map((entry) => (entry.id === id ? { ...entry, text, ratio, w: font / 0.78 / ratio } : entry)) });
  };

  // The board on screen: its scale, and the gestures on it.
  const [area, setArea] = useState({ w: 0, h: 0 });
  const onArea = (event: LayoutChangeEvent) => setArea({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height });
  const scale = area.w && area.h ? Math.min(area.w / BW, area.h / BH) : 0;
  const boardRef = useRef<unknown>(null);
  const live = useRef({ els, scale, selected, commit });
  live.current = { els, scale, selected, commit };

  useEffect(() => {
    const node = boardRef.current as unknown as HTMLElement | null;
    if (!isWeb || !node?.addEventListener) return;
    node.style.touchAction = "none";
    node.style.userSelect = "none";
    const pointers = new Map<number, { x: number; y: number }>();
    let gesture: Gesture | null = null;
    const at = (event: PointerEvent) => {
      const rect = node.getBoundingClientRect();
      const s = live.current.scale || 1;
      return { x: (event.clientX - rect.left) / s, y: (event.clientY - rect.top) / s };
    };
    const set = (id: string, patch: Partial<El>) =>
      setBoards((current) =>
        current.map((entry) =>
          entry.id === currentId ? { ...entry, els: entry.els.map((el) => (el.id === id ? { ...el, ...patch } : el)) } : entry,
        ),
      );
    const pinchOf = () => {
      const [a, b] = [...pointers.values()];
      return { d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x) };
    };
    const down = (event: PointerEvent) => {
      const point = at(event);
      pointers.set(event.pointerId, point);
      const target = event.target as HTMLElement;
      // A second finger on the chosen piece: pinch to scale and turn it.
      if (pointers.size === 2 && gesture) {
        const el = live.current.els.find((entry) => entry.id === gesture!.id);
        if (!el) return;
        const pinch = pinchOf();
        gesture = { ...gesture, mode: "pinch", start: el, d0: pinch.d, a0: pinch.a };
        return;
      }
      const handle = target.closest?.("[data-handle]") as HTMLElement | null;
      const hit = target.closest?.("[data-el]") as HTMLElement | null;
      const id = handle?.dataset.id ?? hit?.dataset.el;
      if (!id) {
        if (target.closest?.("[data-board]")) setSelected(null);
        return;
      }
      const el = live.current.els.find((entry) => entry.id === id);
      if (!el) return;
      event.preventDefault();
      node.setPointerCapture?.(event.pointerId);
      setSelected(id);
      const mode = (handle?.dataset.handle as Gesture["mode"]) ?? "move";
      gesture = {
        mode,
        id,
        start: el,
        before: live.current.els,
        px: point.x,
        py: point.y,
        d0: Math.max(1, Math.hypot(point.x - el.x, point.y - el.y)),
        a0: Math.atan2(point.y - el.y, point.x - el.x),
        moved: false,
      };
    };
    const move = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) return;
      const point = at(event);
      pointers.set(event.pointerId, point);
      if (!gesture) return;
      const { start } = gesture;
      gesture.moved = true;
      if (gesture.mode === "move") {
        let x = start.x + point.x - gesture.px;
        let y = start.y + point.y - gesture.py;
        const v = Math.abs(x - BW / 2) < SNAP;
        const h = Math.abs(y - BH / 2) < SNAP;
        if (v) x = BW / 2;
        if (h) y = BH / 2;
        setGuides((current) => (current.v === v && current.h === h ? current : { v, h }));
        set(gesture.id, { x, y });
      } else if (gesture.mode === "scale") {
        const d = Math.hypot(point.x - start.x, point.y - start.y);
        set(gesture.id, { w: clamp((start.w * d) / gesture.d0, 40, 2400) });
      } else if (gesture.mode === "rotate") {
        let rot = start.rot + ((Math.atan2(point.y - start.y, point.x - start.x) - gesture.a0) * 180) / Math.PI;
        rot = ((rot % 360) + 540) % 360 - 180;
        for (const snap of [-180, -90, 0, 90, 180]) if (Math.abs(rot - snap) < 5) rot = snap;
        set(gesture.id, { rot });
      } else if (gesture.mode === "pinch" && pointers.size === 2) {
        const pinch = pinchOf();
        set(gesture.id, {
          w: clamp((start.w * pinch.d) / Math.max(1, gesture.d0), 40, 2400),
          rot: start.rot + ((pinch.a - gesture.a0) * 180) / Math.PI,
        });
      }
    };
    const up = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (!gesture) return;
      if (gesture.mode === "pinch" && pointers.size === 1) {
        // One finger left on: carry on moving from where it is.
        const el = live.current.els.find((entry) => entry.id === gesture!.id);
        const [rest] = [...pointers.values()];
        if (el && rest) gesture = { ...gesture, mode: "move", start: el, px: rest.x, py: rest.y };
        return;
      }
      if (pointers.size) return;
      const done = gesture;
      gesture = null;
      setGuides({ v: false, h: false });
      if (done.moved) live.current.commit(live.current.els, done.before);
    };
    // A trackpad pinch (or ctrl and the wheel) scales the chosen piece.
    const wheel = (event: WheelEvent) => {
      const id = live.current.selected;
      if (!event.ctrlKey || !id) return;
      event.preventDefault();
      const el = live.current.els.find((entry) => entry.id === id);
      if (el) set(id, { w: clamp(el.w * Math.exp(-event.deltaY / 200), 40, 2400) });
    };
    node.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    node.addEventListener("wheel", wheel, { passive: false });
    return () => {
      node.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      node.removeEventListener("wheel", wheel);
    };
  }, [currentId, loaded, mode, scale > 0]);

  // Keys: delete, duplicate, undo and redo, nudge with the arrows, Escape lets go.
  useEffect(() => {
    if (!isWeb) return;
    const key = (event: KeyboardEvent) => {
      const typing = (event.target as HTMLElement)?.closest?.("input, textarea, [contenteditable]");
      if (typing) return;
      const command = event.metaKey || event.ctrlKey;
      if (command && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (!selected) return;
      if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        remove(selected);
      } else if (command && event.key.toLowerCase() === "d") {
        event.preventDefault();
        duplicate(selected);
      } else if (event.key === "Escape") setSelected(null);
      else if (event.key.startsWith("Arrow")) {
        event.preventDefault();
        const step = event.shiftKey ? 40 : 8;
        const el = els.find((entry) => entry.id === selected);
        if (!el) return;
        const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        change(selected, { x: el.x + dx, y: el.y + dy });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // A picture pasted anywhere on this screen lands on the board.
  useEffect(() => {
    if (!isWeb || typeof document === "undefined") return;
    const paste = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((entry) => entry.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === "string" && void addPicture(reader.result);
      reader.readAsDataURL(file);
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  });

  // What is on the board from the closet, as the figure would wear it: a later piece wins.
  const worn = useMemo(
    () =>
      els
        .map((el) => (el.itemId ? items.find((item) => item.id === el.itemId) : undefined))
        .filter((item): item is Item => item != null)
        .reduce(putOn, [] as Item[]),
    [els, items],
  );
  const [sheet, setSheet] = useState(false);

  // From Dress Me: the chosen pieces laid out on a new board, the way a flat lay is.
  const toCanvas = async (pieces: Item[]) => {
    const spots: Record<Category, [number, number]> = {
      outerwear: [330, 360],
      top: [330, 380],
      dress: [360, 600],
      bottom: [330, 860],
      shoes: [720, 1020],
      bag: [730, 430],
      accessory: [760, 170],
    };
    const laid: El[] = [];
    for (const item of pieces) {
      const size = await sizeOf(item.cropUri);
      const [x, y] = spots[item.category];
      laid.push({ id: uid("el"), kind: "image", itemId: item.id, uri: item.cropUri, x, y, w: landing[item.category], ratio: size.height / size.width, rot: 0 });
    }
    const made = { ...newBoard(`Look ${boards.length + 1}`), els: laid };
    setBoards((current) => [...current, made]);
    setCurrentId(made.id);
    setSelected(null);
    setMode("canvas");
  };

  const exportImage = async () => {
    if (!isWeb || !board) return;
    const canvas = document.createElement("canvas");
    canvas.width = BW;
    canvas.height = BH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = board.bg;
    ctx.fillRect(0, 0, BW, BH);
    for (const el of board.els) {
      ctx.save();
      ctx.translate(el.x, el.y);
      ctx.rotate((el.rot * Math.PI) / 180);
      const h = el.w * el.ratio;
      if (el.kind === "text") {
        ctx.fillStyle = el.color ?? INKS[0];
        ctx.font = `500 ${fontOf(el)}px ${type.serif}, serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(el.text ?? "", 0, 0);
      } else if (el.uri) {
        const picture = new window.Image();
        picture.crossOrigin = "anonymous";
        picture.src = el.uri;
        await picture.decode().catch(() => undefined);
        if (el.flip) ctx.scale(-1, 1);
        const fit = Math.min(el.w / picture.naturalWidth, h / picture.naturalHeight) || 1;
        const dw = picture.naturalWidth * fit;
        const dh = picture.naturalHeight * fit;
        ctx.drawImage(picture, -dw / 2, -dh / 2, dw, dh);
      }
      ctx.restore();
    }
    const link = document.createElement("a");
    link.download = `${board.name.replace(/[^\w -]+/g, "").trim() || "board"}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  // The closet beside the board.
  const [category, setCategory] = useState<Category | "all">("all");
  const tabs = useMemo(
    () => [
      { id: "all" as const, label: "All" },
      ...categories.filter((entry) => items.some((item) => item.category === entry)).map((entry) => ({ id: entry, label: categoryPlural[entry] })),
    ],
    [items],
  );
  const shelf = items.filter((item) => category === "all" || item.category === category);
  const onBoard = new Set(els.map((el) => el.itemId).filter(Boolean));

  if (!loaded || !board) return <View style={styles.screen} />;

  const s = scale;
  const dark = board.bg === "#1C1C1E";
  const boardView = (
    <View style={[styles.area, styles.areaWide]} onLayout={onArea}>
      {s ? (
        <View
          ref={boardRef as never}
          {...data({ board: "1" })}
          style={[styles.board, { width: BW * s, height: BH * s, backgroundColor: board.bg }]}
        >
          {els.map((el) => {
            const h = el.w * el.ratio;
            const on = el.id === selected;
            return (
              <View
                key={el.id}
                {...data({ el: el.id })}
                style={[
                  styles.el,
                  {
                    left: (el.x - el.w / 2) * s,
                    top: (el.y - h / 2) * s,
                    width: el.w * s,
                    height: h * s,
                    transform: [{ rotate: `${el.rot}deg` }],
                  },
                ]}
              >
                {el.kind === "text" ? (
                  <Text numberOfLines={1} style={[styles.elText, { fontSize: fontOf(el) * s, lineHeight: h * s, color: el.color }]}>
                    {el.text}
                  </Text>
                ) : (
                  <Image
                    source={{ uri: el.uri }}
                    resizeMode="contain"
                    style={[styles.elImage, el.flip ? { transform: [{ scaleX: -1 }] } : null] as never}
                  />
                )}
                {on ? (
                  <View pointerEvents="box-none" style={styles.frame}>
                    {(["tl", "tr", "bl", "br"] as const).map((corner) => (
                      <View
                        key={corner}
                        {...data({ handle: "scale", id: el.id })}
                        style={[
                          styles.handle,
                          corner[0] === "t" ? { top: -7 } : { bottom: -7 },
                          corner[1] === "l" ? { left: -7 } : { right: -7 },
                        ]}
                      />
                    ))}
                    <View style={styles.stem} />
                    <View {...data({ handle: "rotate", id: el.id })} style={styles.rotor}>
                      <Icon name="turn" size={13} />
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
          {guides.v ? <View pointerEvents="none" style={[styles.guideV, { left: (BW / 2) * s }]} /> : null}
          {guides.h ? <View pointerEvents="none" style={[styles.guideH, { top: (BH / 2) * s }]} /> : null}
          {els.length === 0 ? (
            <View pointerEvents="none" style={styles.blank}>
              <Icon name="board" size={30} color={dark ? "#77767A" : theme.mute} />
              <Text style={[styles.blankTitle, dark ? { color: theme.onInk } : null]}>Lay out a look</Text>
              <Text style={styles.blankText}>
                {wide
                  ? "Tap pieces on the left to add them. Drag to move, pull a corner to scale, the dot to turn. Paste any picture."
                  : "Tap a piece in your closet below to add it. Drag to move it, pull a corner to scale, the dot to turn, or pinch with two fingers."}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  const tool = (icon: IconName, label: string, onPress: () => void, disabled = false) => (
    <Pressable
      key={label}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={(({ hovered }: { hovered?: boolean }) => [styles.tool, hovered && !disabled ? styles.toolHover : null, disabled ? styles.toolOff : null]) as never}
    >
      <Icon name={icon} size={19} />
      {wide ? <Text style={styles.toolText}>{label}</Text> : null}
    </Pressable>
  );
  const divider = (id: string) => <View key={id} style={styles.toolRule} />;

  const toolbar = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.toolbarWrap}>
      <View style={styles.toolbar}>
        {chosen ? (
          <>
            {chosen.kind === "text" ? (
              <>
                <TextInput
                  value={chosen.text}
                  onChangeText={(text) => setText(chosen.id, text)}
                  onBlur={() => commit(els)}
                  style={styles.textField}
                  placeholder="Text"
                  placeholderTextColor={theme.mute}
                />
                {INKS.map((ink) => (
                  <Pressable
                    key={ink}
                    onPress={() => change(chosen.id, { color: ink })}
                    accessibilityLabel="Text colour"
                    style={[styles.swatch, { backgroundColor: ink }, chosen.color === ink ? styles.swatchOn : null]}
                  />
                ))}
                {divider("t")}
              </>
            ) : null}
            {tool("up", "Forward", () => restack(chosen.id, true), els[els.length - 1]?.id === chosen.id)}
            {tool("down", "Back", () => restack(chosen.id, false), els[0]?.id === chosen.id)}
            {chosen.kind === "image" ? tool("flip", "Flip", () => change(chosen.id, { flip: !chosen.flip })) : null}
            {tool("copy", "Duplicate", () => duplicate(chosen.id))}
            {chosen.kind === "image" && !chosen.itemId && chosen.uri
              ? tool("hanger", "Add to closet", () => {
                  const uri = chosen.uri!;
                  void sizeOf(uri).then((size) => openShot({ uri, ...size }));
                })
              : null}
            {divider("d")}
            {tool("trash", "Delete", () => remove(chosen.id))}
            {tool("check", "Done", () => setSelected(null))}
          </>
        ) : (
          <>
            {tool("text", "Text", addText)}
            {tool("upload", "Picture", () => void upload())}
            {divider("a")}
            {BACKDROPS.map((bg) => (
              <Pressable
                key={bg}
                onPress={() => patchBoard({ bg })}
                accessibilityLabel="Background"
                style={[styles.swatch, { backgroundColor: bg }, board.bg === bg ? styles.swatchOn : null]}
              />
            ))}
            {divider("b")}
            {tool("undo", "Undo", undo, !canUndo)}
            {tool("redo", "Redo", redo, !canRedo)}
            {isWeb ? tool("download", "Save image", () => void exportImage(), els.length === 0) : null}
          </>
        )}
      </View>
    </ScrollView>
  );

  const newOne = () => {
    const made = newBoard(`Board ${boards.length + 1}`);
    setBoards((current) => [...current, made]);
    setCurrentId(made.id);
    setSelected(null);
    setMode("canvas");
  };
  const dropBoard = (id: string) => {
    const rest = boards.filter((entry) => entry.id !== id);
    const list = rest.length ? rest : [newBoard("My board")];
    setBoards(list);
    if (id === currentId) setCurrentId(list[0].id);
    setSelected(null);
  };

  const boardsRow = (
    <View style={styles.boardsRow}>
      <TextInput value={board.name} onChangeText={(name) => patchBoard({ name })} style={styles.name} accessibilityLabel="Board name" />
      <View style={styles.boardsEnd}>
        <Pressable onPress={newOne} style={styles.boardChip} accessibilityLabel="New board">
          <Icon name="plus" size={15} />
          <Text style={styles.boardChipText}>New</Text>
        </Pressable>
        <Pressable onPress={() => setMode("boards")} style={styles.boardChip} accessibilityLabel="All boards">
          <Icon name="board" size={15} />
          <Text style={styles.boardChipText}>{boards.length}</Text>
        </Pressable>
      </View>
    </View>
  );

  const shelfCard = (item: Item, size: number) => (
    <Pressable key={item.id} onPress={() => void addItem(item)} accessibilityLabel={`Add ${categoryLabel[item.category]}`} style={styles.shelfItem}>
      {(({ hovered }: { hovered?: boolean }) => (
        <View style={[styles.shelfTile, { width: size, height: size * 1.18 }, hovered ? styles.shelfHover : null]}>
          <Image source={{ uri: item.thumbUri }} style={styles.shelfImage as never} resizeMode="contain" />
          {onBoard.has(item.id) ? <View style={styles.shelfDot} /> : null}
          {hovered ? (
            <View style={styles.shelfAdd}>
              <Icon name="plus" size={14} color={theme.onInk} />
            </View>
          ) : null}
        </View>
      )) as never}
    </Pressable>
  );

  const preview = (
    <LookPreview
      worn={worn}
      name={board.name}
      watching={mode === "canvas" && (wide || sheet)}
      figureHeight={wide ? Math.min(330, Math.max(220, height - 520)) : 360}
    />
  );

  const segment = (
    <View style={styles.segment}>
      {(
        [
          ["dress", "Dress Me"],
          ["canvas", "Canvas"],
          ["boards", "Moodboards"],
        ] as const
      ).map(([id, label]) => {
        const on = mode === id;
        return (
          <Pressable key={id} onPress={() => setMode(id)} style={styles.segTab} accessibilityRole="tab" aria-selected={on}>
            <Text style={[styles.segText, on ? styles.segTextOn : null]}>{label}</Text>
            <View style={[styles.segRule, on ? styles.segRuleOn : null]} />
          </Pressable>
        );
      })}
    </View>
  );

  // Moodboards: every board, as it looks.
  const cardW = wide ? 220 : Math.floor((width - 16 * 2 - 12) / 2);
  const moodboards = (
    <ScrollView contentContainerStyle={styles.gallery} showsVerticalScrollIndicator={false}>
      <Pressable onPress={newOne} style={[styles.newCard, { width: cardW, height: cardW * 1.25 }]} accessibilityLabel="New board">
        <View style={styles.newDot}>
          <Icon name="plus" size={24} color={theme.onInk} />
        </View>
        <Text style={styles.cardName}>New board</Text>
      </Pressable>
      {[...boards]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((entry) => (
          <View key={entry.id} style={{ width: cardW }}>
            <Pressable
              onPress={() => {
                setCurrentId(entry.id);
                setSelected(null);
                setMode("canvas");
              }}
              accessibilityLabel={`Open ${entry.name}`}
            >
              <BoardArt board={entry} scale={cardW / BW} />
            </Pressable>
            <View style={styles.cardFoot}>
              <View style={styles.cardText}>
                <Text numberOfLines={1} style={styles.cardName}>
                  {entry.name || "Untitled"}
                </Text>
                <Text style={styles.quiet}>
                  {entry.els.length === 1 ? "1 thing" : `${entry.els.length} things`} · {new Date(entry.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                </Text>
              </View>
              <Pressable
                onPress={() => (dropping === entry.id ? dropBoard(entry.id) : setDropping(entry.id))}
                style={[styles.cardDrop, dropping === entry.id ? styles.cardDropOn : null]}
                accessibilityLabel={dropping === entry.id ? "Tap again to delete" : "Delete board"}
              >
                <Icon name="trash" size={15} color={dropping === entry.id ? theme.onInk : theme.mute} />
              </Pressable>
            </View>
          </View>
        ))}
    </ScrollView>
  );

  let body: ReactNode;
  if (mode === "dress") body = <DressMe wide={wide} onToCanvas={(pieces) => void toCanvas(pieces)} />;
  else if (mode === "boards") body = moodboards;
  else if (wide) {
    body = (
      <View style={styles.wide}>
        <View style={styles.side}>
          <Text style={styles.sideTitle}>Your closet</Text>
          <Tabs items={tabs} value={category} onChange={setCategory} />
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.shelfGrid}>
            {shelf.map((item) => shelfCard(item, 92))}
          </ScrollView>
        </View>
        <View style={styles.centre}>
          {boardsRow}
          {toolbar}
          {boardView}
        </View>
        <ScrollView style={styles.right} showsVerticalScrollIndicator={false}>
          {preview}
        </ScrollView>
      </View>
    );
  } else {
    body = (
      <>
        {/* On a phone the board fits the screen, with the closet always in reach below it. */}
        <View style={styles.phoneHead}>{boardsRow}</View>
        {toolbar}
        <View style={styles.phoneBoard}>
          {boardView}
          {worn.length ? (
            <Pressable onPress={() => setSheet(true)} style={styles.fab} accessibilityRole="button">
              <Icon name="user" size={18} color={theme.onInk} />
              <Text style={styles.fabText}>Try on</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.tray}>
          <View style={styles.trayTabs}>
            <Tabs items={tabs} value={category} onChange={setCategory} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.shelfStrip}>
            {shelf.map((item) => shelfCard(item, 58))}
          </ScrollView>
        </View>
        <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
          <Pressable style={styles.veil} onPress={() => setSheet(false)}>
            <Pressable style={styles.sheet} onPress={() => undefined}>
              <View style={styles.grabber} />
              {preview}
            </Pressable>
          </Pressable>
        </Modal>
      </>
    );
  }

  return (
    <View style={styles.screen}>
      {segment}
      <View style={styles.screen}>{body}</View>
    </View>
  );
}

/** A board as it looks, small and still: for the Moodboards grid. */
function BoardArt({ board, scale: s }: { board: Board; scale: number }) {
  return (
    <View pointerEvents="none" style={[styles.art, { width: BW * s, height: BH * s, backgroundColor: board.bg }]}>
      {board.els.length === 0 ? <Text style={styles.artEmpty}>Empty</Text> : null}
      {board.els.map((el) => {
        const h = el.w * el.ratio;
        return (
          <View
            key={el.id}
            style={[styles.el, { left: (el.x - el.w / 2) * s, top: (el.y - h / 2) * s, width: el.w * s, height: h * s, transform: [{ rotate: `${el.rot}deg` }] }]}
          >
            {el.kind === "text" ? (
              <Text numberOfLines={1} style={[styles.elText, { fontSize: fontOf(el) * s, lineHeight: h * s, color: el.color }]}>
                {el.text}
              </Text>
            ) : (
              <Image source={{ uri: el.uri }} resizeMode="contain" style={[styles.elImage, el.flip ? { transform: [{ scaleX: -1 }] } : null] as never} />
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fixed: { flexGrow: 0, flexShrink: 0 },
  narrow: { paddingTop: 14, paddingBottom: 110, gap: 12 },
  pad: { paddingHorizontal: 16 },
  title: { fontFamily: type.sansSemi, fontSize: 22, color: theme.ink },
  quiet: { fontFamily: type.sans, fontSize: 13, color: theme.mute, lineHeight: 18 },

  wide: { flex: 1, flexDirection: "row", gap: 18, padding: 20 },
  sideTitle: { fontFamily: type.sansSemi, fontSize: 15, color: theme.ink },
  boardsEnd: { marginLeft: "auto", flexDirection: "row", gap: 6 },
  segment: {
    flexDirection: "row",
    backgroundColor: theme.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.line,
    boxShadow: "0 6px 16px rgba(28,28,30,0.04)",
    zIndex: 2,
  },
  segTab: { flex: 1, alignItems: "center", paddingTop: 13 },
  segText: { fontFamily: type.sansMed, fontSize: 16, color: theme.mute, paddingBottom: 10 },
  segTextOn: { fontFamily: type.sansSemi, color: theme.ink },
  segRule: { height: 2.5, width: "100%", maxWidth: 220, backgroundColor: "transparent" },
  segRuleOn: { backgroundColor: theme.ink },
  gallery: { flexDirection: "row", flexWrap: "wrap", gap: 12, padding: 16, paddingBottom: 40 },
  art: { position: "relative", overflow: "hidden", borderRadius: 14, boxShadow: "0 1px 2px rgba(28,28,30,0.06), 0 8px 20px rgba(28,28,30,0.08)" },
  artEmpty: { position: "absolute", top: "46%", left: 0, right: 0, textAlign: "center", fontFamily: type.serif, fontSize: 20, color: theme.mute },
  newCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "rgba(28,28,30,0.18)",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  newDot: { width: 54, height: 54, borderRadius: 27, backgroundColor: theme.ink, alignItems: "center", justifyContent: "center" },
  cardFoot: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, paddingHorizontal: 2 },
  cardText: { flex: 1, gap: 2 },
  cardName: { fontFamily: type.sansSemi, fontSize: 14, color: theme.ink },
  cardDrop: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  cardDropOn: { backgroundColor: theme.warn },
  side: {
    width: 236,
    gap: 14,
    backgroundColor: theme.card,
    borderRadius: radius.card,
    padding: 18,
    boxShadow: shadow.card,
  },
  centre: { flex: 1, gap: 12, minWidth: 0 },
  right: {
    width: 290,
    flexGrow: 0,
    backgroundColor: theme.card,
    borderRadius: radius.card,
    boxShadow: shadow.card,
  },

  area: { width: "100%", alignItems: "center", justifyContent: "flex-start" },
  areaWide: { flex: 1 },
  phoneHead: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 2 },
  phoneBoard: { flex: 1, paddingHorizontal: 12, paddingVertical: 8 },
  tray: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 6,
    paddingBottom: 12,
    gap: 6,
    boxShadow: "0 -8px 24px rgba(28,28,30,0.06)",
  },
  trayTabs: { paddingHorizontal: 16 },
  board: {
    position: "relative",
    overflow: "hidden",
    borderRadius: 18,
    boxShadow: "0 1px 2px rgba(28,28,30,0.06), 0 18px 40px rgba(28,28,30,0.10)",
  } as object,
  el: { position: "absolute", cursor: "grab" } as object,
  elImage: { width: "100%", height: "100%" },
  elText: { width: "100%", textAlign: "center", fontFamily: type.serif },
  frame: {
    position: "absolute",
    left: -4,
    top: -4,
    right: -4,
    bottom: -4,
    borderWidth: 1.5,
    borderColor: theme.ink,
    borderRadius: 4,
  },
  handle: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: theme.card,
    borderWidth: 1.5,
    borderColor: theme.ink,
    cursor: "nwse-resize",
  } as object,
  stem: { position: "absolute", top: -22, left: "50%", width: 1.5, height: 18, marginLeft: -0.75, backgroundColor: theme.ink },
  rotor: {
    position: "absolute",
    top: -42,
    left: "50%",
    marginLeft: -13,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.card,
    borderWidth: 1.5,
    borderColor: theme.ink,
    alignItems: "center",
    justifyContent: "center",
    cursor: "grab",
  } as object,
  guideV: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: "#D0487A" },
  guideH: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: "#D0487A" },
  blank: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 8, padding: 40 },
  blankTitle: { fontFamily: type.serif, fontSize: 30, color: theme.ink },
  blankText: { fontFamily: type.sans, fontSize: 13, color: theme.mute, textAlign: "center", maxWidth: 300, lineHeight: 19 },

  toolbarWrap: { paddingHorizontal: 16, flexGrow: 1, justifyContent: "center" },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    padding: 5,
    backgroundColor: theme.card,
    borderRadius: radius.pill,
    boxShadow: shadow.float,
  },
  tool: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 10, borderRadius: radius.pill },
  toolHover: { backgroundColor: theme.tile },
  toolOff: { opacity: 0.3 },
  toolText: { fontFamily: type.sansMed, fontSize: 13, color: theme.ink },
  toolRule: { width: 1, height: 20, backgroundColor: theme.line, marginHorizontal: 6 },
  swatch: { width: 22, height: 22, borderRadius: 11, marginHorizontal: 3, borderWidth: 1, borderColor: "rgba(28,28,30,0.14)" },
  swatchOn: { borderWidth: 2, borderColor: theme.ink, transform: [{ scale: 1.12 }] },
  textField: {
    width: 150,
    height: 34,
    paddingHorizontal: 12,
    marginRight: 6,
    borderRadius: radius.pill,
    backgroundColor: theme.tile,
    fontFamily: type.sans,
    fontSize: 14,
    color: theme.ink,
    outlineStyle: "none",
  } as object,

  boardsRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: {
    fontFamily: type.serif,
    fontSize: 26,
    color: theme.ink,
    minWidth: 120,
    maxWidth: 260,
    paddingVertical: 2,
    outlineStyle: "none",
  } as object,
  boardChips: { gap: 6, alignItems: "center" },
  boardChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.line,
  },
  boardChipOn: { backgroundColor: theme.ink, borderColor: theme.ink },
  boardChipText: { fontFamily: type.sansMed, fontSize: 12, color: theme.ink, maxWidth: 120 },
  boardChipTextOn: { color: theme.onInk },
  boardDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: "rgba(28,28,30,0.2)" },

  shelfGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 12 },
  shelfStrip: { gap: 10, paddingHorizontal: 16 },
  shelfItem: { cursor: "pointer" } as object,
  shelfTile: { borderRadius: radius.tile, backgroundColor: theme.tile, padding: 8, overflow: "hidden" },
  shelfHover: { backgroundColor: "#E8E6E3" },
  shelfImage: { width: "100%", height: "100%" },
  shelfDot: { position: "absolute", top: 8, left: 8, width: 7, height: 7, borderRadius: 4, backgroundColor: theme.ink },
  shelfAdd: {
    position: "absolute",
    right: 6,
    bottom: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.ink,
    alignItems: "center",
    justifyContent: "center",
  },

  preview: { padding: 18, gap: 12 },
  previewHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  figure: { alignItems: "center", paddingVertical: 4 },
  figureNote: { position: "absolute", top: 6, left: 0, right: 0, alignItems: "center" },
  wornRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },

  fab: {
    position: "absolute",
    right: 18,
    bottom: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 48,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
    backgroundColor: theme.ink,
    boxShadow: "0 10px 24px rgba(28,28,30,0.25)",
  },
  fabText: { fontFamily: type.sansSemi, fontSize: 14, color: theme.onInk },
  fabReady: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#7BC67E" },
  veil: { flex: 1, backgroundColor: "rgba(28,28,30,0.35)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingBottom: 18,
    maxHeight: "92%",
  },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(28,28,30,0.15)" },
});
