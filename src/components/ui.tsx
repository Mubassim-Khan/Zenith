import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React from 'react';
import {
  ActivityIndicator, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextProps, TextStyle, View, ViewStyle,
} from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass, Squish } from './glass';
import { alpha, F, radius, space, useTheme, type Palette } from '@/theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const tap = () => { if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {}); };

// ------------------------------------------------------------------ type
type Variant = 'display' | 'title' | 'serif' | 'heading' | 'body' | 'small' | 'label' | 'mono' | 'num';
export function T({ v = 'body', color, style, ...p }: TextProps & { v?: Variant; color?: string }) {
  const { c } = useTheme();
  const base: Record<Variant, TextStyle> = {
    display: { fontFamily: F.serif, fontSize: 44, lineHeight: 48, letterSpacing: -0.6, color: c.text },
    title: { fontFamily: F.serif, fontSize: 34, lineHeight: 38, letterSpacing: -0.4, color: c.text },
    serif: { fontFamily: F.serif, fontSize: 24, lineHeight: 28, color: c.text },
    heading: { fontFamily: F.sansSemi, fontSize: 16, lineHeight: 21, letterSpacing: -0.15, color: c.text },
    body: { fontFamily: F.sans, fontSize: 15, lineHeight: 22, color: c.text2 },
    small: { fontFamily: F.sans, fontSize: 13, lineHeight: 18, color: c.text3 },
    label: { fontFamily: F.monoMedium, fontSize: 11, lineHeight: 15, letterSpacing: 0.7, textTransform: 'uppercase', color: c.text3 },
    mono: { fontFamily: F.mono, fontSize: 14, lineHeight: 19, color: c.text, fontVariant: ['tabular-nums'] },
    num: { fontFamily: F.serif, fontSize: 30, lineHeight: 34, color: c.text, fontVariant: ['tabular-nums'] },
  };
  // big system text sizes scale the words but never past 1.4x, so rows and cards do not break
  return <Text maxFontSizeMultiplier={1.4} {...p} style={[base[v], color ? { color } : null, style]} />;
}

// ------------------------------------------------------------------ layout
export const MAX_CONTENT = 720;
export function Screen({ children, scroll = true, style, bottomPad = 120, padTop = true }: {
  children: React.ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle>; bottomPad?: number; padTop?: boolean;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  // on tablets and wide windows the content stays a readable column in the middle instead of stretching edge to edge
  const inner = { paddingTop: padTop ? insets.top + space.sm : 0, paddingHorizontal: space.lg, width: '100%' as const, maxWidth: MAX_CONTENT, alignSelf: 'center' as const };
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: c.bg }, inner, style]}>{children}</View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={[inner, { paddingBottom: bottomPad, gap: space.xl }, style]} showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  );
}

/** Large editorial header: serif title, optional eyebrow and right-hand actions. */
export function Header({ title, eyebrow, sub, right }: { title: string; eyebrow?: string; sub?: string; right?: React.ReactNode }) {
  return (
    <View style={{ gap: 6, paddingTop: space.sm }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          {eyebrow ? <T v="label">{eyebrow}</T> : null}
          <T v="title" numberOfLines={1} adjustsFontSizeToFit>{title}</T>
        </View>
        {right ? <Row gap={8}>{right}</Row> : null}
      </Row>
      {sub ? <T v="body">{sub}</T> : null}
    </View>
  );
}

export function Row({ children, style, gap = space.md }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

/** A labelled group of rows separated by hairlines (Vercel-style list). */
export function Section({ label, action, onAction, children, flush }: { label?: string; action?: string; onAction?: () => void; children: React.ReactNode; flush?: boolean }) {
  const { c } = useTheme();
  const kids = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: space.sm }}>
      {label ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="label">{label}</T>
          {action ? <Pressable onPress={onAction} hitSlop={10}><T v="label" color={c.accent}>{action} →</T></Pressable> : null}
        </Row>
      ) : null}
      <View style={flush ? null : { borderWidth: StyleSheet.hairlineWidth, borderColor: c.lineStrong, borderRadius: radius.md, backgroundColor: c.surface, overflow: 'hidden' }}>
        {kids.map((k, i) => (
          <View key={i} style={i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null}>{k}</View>
        ))}
      </View>
    </View>
  );
}

/** A list row. `loading` swaps the chevron for a spinner and ignores taps until the work is done; `icon` draws a tinted tile. */
export function Item({ title, sub, leading, trailing, onPress, titleColor, chevron = !!onPress, loading, icon, iconColor }: {
  title: string; sub?: string; leading?: React.ReactNode; trailing?: React.ReactNode; onPress?: () => void; titleColor?: string; chevron?: boolean;
  loading?: boolean; icon?: IconName; iconColor?: string;
}) {
  const { c } = useTheme();
  const tint = iconColor ?? c.accent;
  const body = (
    <Row style={{ paddingHorizontal: space.lg, paddingVertical: 13 }} gap={space.md}>
      {icon ? (
        <View style={{ width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(tint, 0.12), borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(tint, 0.35) }}>
          <Ionicons name={icon} size={17} color={tint} />
        </View>
      ) : leading}
      <View style={{ flex: 1, gap: 1 }}>
        <T v="heading" numberOfLines={1} color={titleColor} style={{ fontSize: 15 }}>{title}</T>
        {sub ? <T v="small" numberOfLines={3}>{sub}</T> : null}
      </View>
      {trailing}
      {loading ? <ActivityIndicator size="small" color={c.text2} /> : chevron ? <Ionicons name="chevron-forward" size={15} color={c.text3} /> : null}
    </Row>
  );
  if (!onPress) return body;
  return (
    <Pressable disabled={loading} accessibilityRole="button" accessibilityLabel={[title, sub].filter(Boolean).join('. ')} onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ backgroundColor: pressed ? c.surface2 : 'transparent' })}>
      {body}
    </Pressable>
  );
}

export function Card({ children, style, onPress, tone }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; tone?: string }) {
  const { c } = useTheme();
  const box = <View style={[{ backgroundColor: c.surface, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: tone ?? c.lineStrong, padding: space.lg }, style]}>{children}</View>;
  if (!onPress) return box;
  return <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>{box}</Pressable>;
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginLeft: inset }} />;
}

// ------------------------------------------------------------------ atoms
export function Tag({ label, color, solid, icon }: { label: string; color?: string; solid?: boolean; icon?: IconName }) {
  const { c } = useTheme();
  const col = color ?? c.text2;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.xs, borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(col, 0.5), backgroundColor: solid ? col : alpha(col, 0.08) }}>
      {icon ? <Ionicons name={icon} size={11} color={solid ? c.bg : col} /> : null}
      <Text style={{ fontFamily: F.monoMedium, fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: solid ? c.bg : col }}>{label}</Text>
    </View>
  );
}

export function Dot({ color, size = 7 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />;
}

export function Button({ title, onPress, icon, kind = 'primary', loading, disabled, style, small, big }: {
  title: string; onPress: () => void; icon?: IconName; kind?: 'primary' | 'secondary' | 'accent' | 'ghost' | 'danger' | 'glass'; loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; small?: boolean;
  /** outdoors: a tall target for cold or gloved hands */
  big?: boolean;
}) {
  const { c } = useTheme();
  const glass = kind === 'glass';
  const bg = { primary: c.invert, secondary: c.surface, accent: c.accent, ghost: 'transparent', danger: 'transparent', glass: 'transparent' }[kind];
  const fg = { primary: c.onInvert, secondary: c.text, accent: c.onAccent, ghost: c.text, danger: c.bad, glass: '#F2EEE6' }[kind];
  const border = kind === 'secondary' ? c.lineStrong : kind === 'danger' ? alpha(c.bad, 0.5) : 'transparent';
  const inner = (
    <>
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Ionicons name={icon} size={small ? 15 : 17} color={fg} /> : null}
      <Text style={{ fontFamily: F.sansSemi, fontSize: big ? 17 : small ? 13.5 : 15, color: fg, letterSpacing: -0.1 }}>{title}</Text>
    </>
  );
  const pad = { paddingVertical: big ? 20 : small ? 9 : 13, paddingHorizontal: small ? 14 : 18, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 8 };
  return (
    <Squish disabled={disabled || loading} onPress={() => { tap(); onPress(); }} scaleTo={0.95} style={[{ opacity: disabled ? 0.4 : 1 }, style]}>
      {glass ? (
        <Glass scheme="dark" interactive radius={radius.pill} style={pad}>{inner}</Glass>
      ) : (
        <View style={[pad, { backgroundColor: bg, borderColor: border, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm }]}>{inner}</View>
      )}
    </Squish>
  );
}

/** The gear at the top right of Tonight and Almanac (Settings is not a tab, so the camera can sit in the middle of the bar). */
export function SettingsButton() {
  return <IconButton name="settings-outline" label="Settings" onPress={() => { tap(); router.push('/settings'); }} />;
}

export function IconButton({ name, onPress, active, size = 38, label }: { name: IconName; onPress: () => void; active?: boolean; size?: number; label?: string }) {
  const { c } = useTheme();
  return (
    <Squish accessibilityLabel={label} onPress={() => { tap(); onPress(); }} hitSlop={6} scaleTo={0.88}>
      <Glass radius={size / 2} interactive tint={active ? c.accentSoft : undefined} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', borderWidth: active ? 1 : 0, borderColor: c.accent }}>
        <Ionicons name={name} size={size * 0.46} color={active ? c.accent : c.text} />
      </Glass>
    </Squish>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress: () => void; icon?: IconName }) {
  const { c } = useTheme();
  return (
    <Squish onPress={() => { tap(); onPress(); }} scaleTo={0.92}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: active ? c.text : c.lineStrong, backgroundColor: active ? c.invert : 'transparent' }}>
      {icon ? <Ionicons name={icon} size={13} color={active ? c.onInvert : c.text2} /> : null}
      <Text style={{ fontFamily: F.sansMedium, fontSize: 13, color: active ? c.onInvert : c.text2 }}>{label}</Text>
    </Squish>
  );
}

/** Underlined tabs (editorial). */
export function Tabs<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  const { c } = useTheme();
  const [lay, setLay] = React.useState<Record<string, { x: number; w: number }>>({});
  const x = useSharedValue(0), w = useSharedValue(0), seen = React.useRef(false);
  const cur = lay[value];
  React.useEffect(() => {
    if (!cur) return;
    if (!seen.current) { x.value = cur.x; w.value = cur.w; seen.current = true; return; }
    x.value = withTiming(cur.x, { duration: 220, easing: Easing.out(Easing.cubic) });
    w.value = withTiming(cur.w, { duration: 220, easing: Easing.out(Easing.cubic) });
  }, [cur?.x, cur?.w]); // eslint-disable-line react-hooks/exhaustive-deps
  const bar = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], width: w.value }));
  return (
    <View style={{ flexDirection: 'row', gap: space.xl, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => { if (!on) tap(); onChange(o.value); }} style={{ paddingVertical: 10 }}
            onLayout={(e) => { const { x: lx, width } = e.nativeEvent.layout; setLay((p) => (p[o.value]?.x === lx && p[o.value]?.w === width ? p : { ...p, [o.value]: { x: lx, w: width } })); }}>
            <Text style={{ fontFamily: on ? F.sansSemi : F.sans, fontSize: 14.5, color: on ? c.text : c.text3 }}>{o.label}</Text>
          </Pressable>
        );
      })}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, bottom: -StyleSheet.hairlineWidth, height: 2, borderRadius: 1, backgroundColor: c.accent }, bar]} />
    </View>
  );
}

/**
 * Segmented control. The selected "pill" slides between options (a spring on the UI thread) instead of jumping, and the
 * labels cross-fade their weight/colour as it passes. The pill moves the moment you tap, before the app re-renders.
 */
export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string; icon?: IconName }[]; onChange: (v: V) => void }) {
  const { c } = useTheme();
  const n = options.length;
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const [w, setW] = React.useState(0);
  const pos = useSharedValue(idx); // pill position in option units
  const placed = React.useRef(false);
  React.useEffect(() => {
    if (!w) return;
    if (!placed.current) { pos.set(idx); placed.current = true; return; }
    pos.set(withSpring(idx, SEG_SPRING));
  }, [idx, w, pos]);
  const slot = w ? (w - SEG_PAD * 2 - SEG_GAP * (n - 1)) / n : 0;
  const pill = useAnimatedStyle(() => ({ width: slot, transform: [{ translateX: SEG_PAD + pos.value * (slot + SEG_GAP) }] }));
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', padding: SEG_PAD, gap: SEG_GAP, borderRadius: radius.sm, backgroundColor: c.surface2, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }}>
      {w ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: SEG_PAD, bottom: SEG_PAD, left: 0, borderRadius: radius.xs + 2, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.lineStrong }, pill]} />
      ) : null}
      {options.map((o, i) => (
        <SegLabel key={o.value} pos={pos} i={i} label={o.label} icon={o.icon} c={c}
          onPress={() => { if (i !== idx) { tap(); pos.set(withSpring(i, SEG_SPRING)); onChange(o.value); } }} />
      ))}
    </View>
  );
}
const SEG_PAD = 3, SEG_GAP = 3;
const SEG_SPRING = { damping: 22, stiffness: 260, mass: 0.7 };

function SegLabel({ pos, i, label, icon, c, onPress }: { pos: SharedValue<number>; i: number; label: string; icon?: IconName; c: Palette; onPress: () => void }) {
  // two stacked copies (idle / selected) whose opacity follows how close the pill is, so the text changes with the slide
  const on = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.abs(pos.value - i)) }));
  const off = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.abs(pos.value - i)) }));
  const row = (sel: boolean) => (
    <>
      {icon ? <Ionicons name={icon} size={14} color={sel ? c.text : c.text3} /> : null}
      <Text numberOfLines={1} style={{ fontFamily: sel ? F.sansSemi : F.sansMedium, fontSize: 13, color: sel ? c.text : c.text3 }}>{label}</Text>
    </>
  );
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ flex: 1, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[segStyles.layer, off]}>{row(false)}</Animated.View>
      <Animated.View style={[segStyles.row, on]}>{row(true)}</Animated.View>
    </Pressable>
  );
}
const segStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
});

export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  const { c } = useTheme();
  const [on, setOn] = React.useState(value);
  const [seen, setSeen] = React.useState(value);
  if (seen !== value) { setSeen(value); setOn(value); } // the owner changed it (e.g. "Reset all settings")
  const p = useSharedValue(value ? 1 : 0);
  React.useEffect(() => { p.value = withTiming(on ? 1 : 0, { duration: 190, easing: Easing.out(Easing.cubic) }); }, [on, p]);
  const W = 52, H = 32, PAD = 4, KNOB_ON = 24, KNOB_OFF = 18, BW = StyleSheet.hairlineWidth;
  const track = useAnimatedStyle(() => ({ opacity: p.value }));
  const knob = useAnimatedStyle(() => {
    const size = KNOB_OFF + (KNOB_ON - KNOB_OFF) * p.value;
    const travel = W - PAD * 2 - KNOB_ON;
    return {
      width: size, height: size, borderRadius: size / 2,
      transform: [{ translateX: PAD - BW + (KNOB_ON - size) / 2 + travel * p.value }, { translateY: (H - size) / 2 - BW }],
    };
  });
  const offMark = useAnimatedStyle(() => ({ opacity: 1 - p.value }));
  const onMark = useAnimatedStyle(() => ({ opacity: p.value }));
  return (
    <Pressable disabled={disabled} hitSlop={8} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on, disabled }}
      onPress={() => { tap(); const v = !on; setOn(v); onChange(v); }}
      style={{ width: W, height: H, borderRadius: H / 2, borderWidth: StyleSheet.hairlineWidth, borderColor: on ? c.accent : c.lineStrong, backgroundColor: c.surface2, opacity: disabled ? 0.45 : 1, overflow: 'hidden' }}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.accent }, track]} />
      <Animated.View style={[{ position: 'absolute', backgroundColor: on ? '#FFFFFF' : c.text3, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 }, knob]}>
        <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, offMark]}>
          <View style={{ width: 6, height: 6, borderRadius: 3, borderWidth: 1.5, borderColor: c.surface2 }} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, onMark]}>
          <View style={{ width: 2, height: 9, borderRadius: 1, backgroundColor: c.accent }} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

/** Key figure: mono label over a value. `serif` for hero numbers. */
export function Stat({ label, value, unit, color, serif }: { label: string; value: string; unit?: string; color?: string; serif?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, gap: 4, minWidth: 90 }}>
      <T v="label">{label}</T>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: serif ? F.serif : F.mono, fontSize: serif ? 26 : 16, color: color ?? c.text, fontVariant: ['tabular-nums'] }}>
        {value}{unit ? <Text style={{ fontFamily: F.mono, fontSize: 11, color: c.text3 }}> {unit}</Text> : null}
      </Text>
    </View>
  );
}

/** A grid of stats with hairline dividers. */
export function StatGrid({ items, cols = 2 }: { items: { label: string; value: string; unit?: string; color?: string }[]; cols?: number }) {
  const { c } = useTheme();
  const rows: typeof items[] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return (
    <View style={{ borderWidth: StyleSheet.hairlineWidth, borderColor: c.lineStrong, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.surface }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.line }}>
          {r.map((it, j) => (
            <View key={j} style={{ flex: 1, padding: space.md, borderLeftWidth: j ? StyleSheet.hairlineWidth : 0, borderLeftColor: c.line }}>
              <Stat {...it} />
            </View>
          ))}
          {r.length < cols ? <View style={{ flex: cols - r.length }} /> : null}
        </View>
      ))}
    </View>
  );
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xl, gap: space.sm }}>
      <Ionicons name={icon} size={26} color={c.text3} />
      <T v="serif" style={{ marginTop: space.xs, textAlign: 'center' }}>{title}</T>
      <T v="body" style={{ textAlign: 'center', maxWidth: 300 }}>{body}</T>
      {action}
    </View>
  );
}

// ------------------------------------------------------------------ skeletons
/** One shared shimmer clock, so every skeleton on screen sweeps in step instead of flickering independently. */
function useShimmer() {
  const p = useSharedValue(0);
  React.useEffect(() => {
    p.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1, false);
  }, [p]);
  return p;
}

/** A placeholder block with a soft light sweep. Shapes mimic the content that is loading, so the page does not jump. */
export function Skeleton({ width = '100%', height = 14, r = 6, style }: { width?: number | `${number}%`; height?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const { c, dark } = useTheme();
  const p = useShimmer();
  const [w, setW] = React.useState(0);
  const sweep = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(p.value, [0, 1], [-w, w]) }] }));
  const shine = dark ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.75)';
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ width, height, borderRadius: r, backgroundColor: c.surface2, overflow: 'hidden' }, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, sweep]}>
        <LinearGradient colors={['transparent', shine, 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}

/** Skeleton for a list row (tile + two lines), matching Item's layout. */
export function SkeletonItem({ tile = true }: { tile?: boolean }) {
  return (
    <Row style={{ paddingHorizontal: space.lg, paddingVertical: 13 }} gap={space.md}>
      {tile ? <Skeleton width={34} height={34} r={10} /> : null}
      <View style={{ flex: 1, gap: 7 }}>
        <Skeleton width="55%" height={13} />
        <Skeleton width="80%" height={10} />
      </View>
    </Row>
  );
}

/** Skeleton for a stat grid / card: a few label + value pairs. */
export function SkeletonCard({ lines = 3, height }: { lines?: number; height?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, padding: space.lg, gap: 10, minHeight: height }}>
      <Skeleton width="35%" height={10} />
      <Skeleton width="70%" height={22} r={8} />
      {Array.from({ length: Math.max(0, lines - 2) }, (_, i) => <Skeleton key={i} width={`${85 - i * 15}%` as `${number}%`} height={11} />)}
    </View>
  );
}

/** Skeleton for a detail page: title, a body line, then a stat grid. */
export function SkeletonPage() {
  return (
    <View style={{ gap: space.lg }}>
      <Skeleton width={90} height={20} r={6} />
      <Skeleton width="70%" height={40} r={10} />
      <Skeleton width="90%" height={12} />
      <Row gap={space.md} style={{ alignItems: 'stretch' }}><View style={{ flex: 1 }}><SkeletonCard /></View><View style={{ flex: 1 }}><SkeletonCard /></View></Row>
      <Skeleton height={220} r={radius.md} />
    </View>
  );
}

/** A loading state: a small spinner and what is happening, over skeleton rows shaped like the list that is coming. */
export function Loading({ label, rows = 3, tile = true }: { label: string; rows?: number; tile?: boolean }) {
  const { c } = useTheme();
  return (
    <View>
      <Row gap={space.sm} style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: rows ? 2 : space.md }}>
        <ActivityIndicator size="small" color={c.text3} />
        <T v="small">{label}</T>
      </Row>
      {Array.from({ length: rows }, (_, i) => <SkeletonItem key={i} tile={tile} />)}
    </View>
  );
}

export function BackBar({ title, right }: { title?: string; right?: React.ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Row style={{ justifyContent: 'space-between', paddingTop: insets.top + 4, paddingHorizontal: space.lg, paddingBottom: space.sm }}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} hitSlop={12} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        <Ionicons name="chevron-back" size={20} color={c.text} />
        <T v="body" color={c.text}>{title ?? 'Back'}</T>
      </Pressable>
      {right}
    </Row>
  );
}

/** Thin horizontal meter (0–1). */
export function Meter({ value, color }: { value: number; color?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ height: 3, backgroundColor: c.line, borderRadius: 2, overflow: 'hidden' }}>
      <View style={{ height: 3, width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: color ?? c.accent }} />
    </View>
  );
}
