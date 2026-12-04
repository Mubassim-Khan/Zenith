/**
 * Glass surfaces and fluid press feedback.
 *  - iOS 26+: Apple's native Liquid Glass (expo-glass-effect).
 *  - iOS < 26 and web: real backdrop blur (expo-blur) + a frosted tint.
 *  - Android: translucent frosted fallback (true blur there needs every screen wrapped in a BlurTargetView).
 * Every variant adds the same specular top sheen and light edge, so it reads as glass everywhere.
 */
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Platform, Pressable, StyleProp, StyleSheet, View, ViewStyle, type PressableProps } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { PALETTES, useTheme } from '@/theme';

const safe = (f: () => boolean) => { try { return f(); } catch { return false; } };
export const LIQUID_GLASS = Platform.OS === 'ios' && safe(isGlassEffectAPIAvailable) && safe(isLiquidGlassAvailable);
const CAN_BLUR = Platform.OS === 'ios' || Platform.OS === 'web';
/** the same colour with its alpha scaled (rgba() strings only) */
const thin = (rgba: string, k: number) => rgba.replace(/rgba\(([^,]+),([^,]+),([^,]+),\s*([\d.]+)\)/, (_m, r, g, b, a) => `rgba(${r},${g},${b},${(Number(a) * k).toFixed(3)})`);

export function Glass({ children, style, radius = 20, strong, interactive, scheme, tint, pointerEvents, vivid }: {
  children?: React.ReactNode; style?: StyleProp<ViewStyle>; radius?: number; strong?: boolean; interactive?: boolean;
  /** clearer, deeper glass (the tab bar): more blur, less tint, a bright rim on top and a soft glow along the bottom */
  vivid?: boolean;
  /** force the material (e.g. 'dark' over the night sky even in Day theme) */
  scheme?: 'dark' | 'light'; tint?: string; pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
}) {
  const theme = useTheme();
  const c = scheme === 'dark' ? (theme.mode === 'red' ? PALETTES.red : PALETTES.night) : scheme === 'light' ? PALETTES.day : theme.c;
  const dark = scheme ? scheme === 'dark' : theme.dark;
  const wash = CAN_BLUR || LIQUID_GLASS ? (vivid ? thin(c.glass, 0.6) : c.glass) : dark ? (vivid ? 'rgba(24,22,19,0.74)' : 'rgba(24,22,19,0.84)') : vivid ? 'rgba(250,248,244,0.8)' : 'rgba(250,248,244,0.9)';
  // every layer carries its own radius: Chrome ignores the parent's rounded clip for backdrop-filter once a transform runs
  const fill = [StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' as const }];
  return (
    <View pointerEvents={pointerEvents} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      {LIQUID_GLASS ? (
        <GlassView style={fill} glassEffectStyle={strong ? 'regular' : 'clear'} colorScheme={dark ? 'dark' : 'light'} tintColor={tint} isInteractive={interactive} />
      ) : CAN_BLUR ? (
        <BlurView style={fill} intensity={vivid ? 100 : strong ? 70 : 45} tint={dark ? (vivid ? 'systemChromeMaterialDark' : 'dark') : vivid ? 'systemChromeMaterialLight' : 'light'} />
      ) : null}
      {!LIQUID_GLASS ? <View pointerEvents="none" style={[fill, { backgroundColor: tint ?? wash }]} /> : null}
      {!LIQUID_GLASS ? (
        <LinearGradient pointerEvents="none" colors={[c.glassSheen, 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={[fill, { bottom: '50%', borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }]} />
      ) : null}
      {vivid && !LIQUID_GLASS ? (
        <>
          {/* light caught along the bottom edge, as in a thick pane */}
          <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0)', dark ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.5)']} start={{ x: 0, y: 0.55 }} end={{ x: 0, y: 1 }} style={fill} />
          {/* bright rim on the top edge, fading out toward the sides */}
          <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0)', dark ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.95)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            style={{ position: 'absolute', top: 0, left: radius * 0.6, right: radius * 0.6, height: StyleSheet.hairlineWidth * 2 }} />
        </>
      ) : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth * (vivid ? 2 : 1.5), borderColor: c.glassEdge }]} />
      {children}
    </View>
  );
}

const APressable = Animated.createAnimatedComponent(Pressable);

/**
 * Pressable with fluid feedback: squishes on press, lifts slightly on hover (web/iPad pointer).
 */
export function Squish({ children, style, scaleTo = 0.94, onPressIn, onPressOut, onHoverIn, onHoverOut, ...rest }: PressableProps & { style?: StyleProp<ViewStyle>; scaleTo?: number; children?: React.ReactNode }) {
  const s = useSharedValue(1);
  const lift = useSharedValue(0);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value + lift.value * 0.03 }] }));
  return (
    <APressable
      {...rest}
      // timed, not sprung: a spring overshoots on release, which reads as a jiggle/bounce on every tap
      onPressIn={(e) => { s.value = withTiming(scaleTo, { duration: 70, easing: Easing.out(Easing.quad) }); onPressIn?.(e); }}
      onPressOut={(e) => { s.value = withTiming(1, { duration: 120, easing: Easing.out(Easing.cubic) }); onPressOut?.(e); }}
      onHoverIn={(e) => { lift.value = withTiming(1, { duration: 120 }); onHoverIn?.(e); }}
      onHoverOut={(e) => { lift.value = withTiming(0, { duration: 120 }); onHoverOut?.(e); }}
      style={[style, anim]}>
      {children}
    </APressable>
  );
}

/** Round glass icon button used over the sky, map and camera. */
export function GlassIcon({ children, onPress, size = 40, active, accent, label, scheme = 'dark' }: {
  children: React.ReactNode; onPress: () => void; size?: number; active?: boolean; accent?: string; label?: string; scheme?: 'dark' | 'light';
}) {
  return (
    <Squish onPress={onPress} accessibilityLabel={label} hitSlop={6} scaleTo={0.88}>
      <Glass radius={size / 2} scheme={scheme} interactive tint={active && accent ? accent + '33' : undefined} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', borderWidth: active && accent ? 1 : 0, borderColor: accent }}>
        {children}
      </Glass>
    </Squish>
  );
}
