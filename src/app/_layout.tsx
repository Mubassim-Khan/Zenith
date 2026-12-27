import { GeistMono_400Regular } from '@expo-google-fonts/geist-mono/400Regular';
import { GeistMono_500Medium } from '@expo-google-fonts/geist-mono/500Medium';
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular';
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif/400Regular';
import { InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif/400Regular_Italic';
import { useFonts } from 'expo-font';
import { Stack, usePathname, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { LogBox, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BRAND, LaunchIntro, type LaunchStage } from '@/components/Logo';
import { ThemeTransitionProvider } from '@/components/ThemeTransition';
import { UpdateGate } from '@/components/UpdatePrompt';
import { markReady, useBoot } from '@/lib/boot';
import { AstroProvider } from '@/hooks/astro';
import { ConditionsProvider } from '@/hooks/conditions';
import { AlertSync } from '@/hooks/useAlertSync';
import { Dimmer } from '@/components/Dimmer';
import '@/lib/background';
import { Broken } from '@/components/Broken';
import { reportSpeed, sendReports, watchForCrashes } from '@/lib/report';
import { TrackerProvider, useTracker } from '@/hooks/tracker';
import { configureNotifications } from '@/lib/reminders';
import { hydrateSettings, useSettings } from '@/store/settings';
import { ThemeProvider, useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
watchForCrashes();
/** what a screen that fails to draw is replaced with */
export { Broken as ErrorBoundary };
// web-only dev noise from a dependency forwarding `collapsable={false}` to the DOM
LogBox.ignoreLogs(['Received `false` for a non-boolean attribute']);

/** The launch animation, kept on screen until the data behind it has loaded (see LaunchIntro for the time limits). */
function Boot({ onDone }: { onDone: () => void }) {
  const t = useTracker();
  const b = useBoot();
  const settings = useSettings();
  // data loaded AND the Sky tab ready behind the animation (before onboarding it is not mounted yet)
  const ready = t.bootReady && (!settings.onboarded || b.sky);
  // what is still being waited on, in the order it usually finishes
  const stage: LaunchStage | undefined = !settings.onboarded ? undefined
    : t.locStatus === 'loading' ? { label: 'Finding where you are' }
    : t.satStatus === 'loading' ? { label: 'Downloading satellite orbits', progress: t.satSync.total ? t.satSync.done / t.satSync.total : undefined }
    : t.observer && t.passProgress < 1 ? { label: 'Predicting passes overhead', progress: t.passProgress }
    : t.observer && settings.planesOn && t.planeStatus === 'loading' ? { label: 'Listening for aircraft' }
    : { label: 'Drawing your sky' };
  return <LaunchIntro ready={ready} onDone={onDone} stage={stage} />;
}

function Shell() {
  const { c, dark } = useTheme();
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="ar" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const settings = useSettings();
  const [hydrated, setHydrated] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular, Geist_500Medium, Geist_600SemiBold, GeistMono_400Regular, GeistMono_500Medium,
    InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic,
  });
  const router = useRouter();
  const path = usePathname();
  const ready = hydrated && (fontsLoaded || !!fontError);

  useEffect(() => { hydrateSettings().then(() => setHydrated(true)); configureNotifications(); }, []);
  useEffect(() => { if (introDone) { reportSpeed('launch'); const h = setTimeout(sendReports, 15_000); return () => clearTimeout(h); } }, [introDone]);
  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  useEffect(() => {
    if (ready && introDone && !settings.onboarded && path !== '/onboarding') router.replace('/onboarding');
  }, [ready, introDone, settings.onboarded, path, router]);
  const finishIntro = useCallback(() => { markReady('introDone'); setIntroDone(true); }, []);

  // same orange as the native splash and the launch animation, so nothing flashes while fonts and settings load
  if (!ready) return <View style={{ flex: 1, backgroundColor: BRAND }} />;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <TrackerProvider>
            <AstroProvider>
              <ConditionsProvider>
              <ThemeTransitionProvider>
              <Shell />
              {!introDone ? <Boot onDone={finishIntro} /> : null}
              <UpdateGate enabled={introDone && settings.onboarded} />
              <AlertSync enabled={introDone && settings.onboarded} />
              <Dimmer />
              </ThemeTransitionProvider>
              </ConditionsProvider>
            </AstroProvider>
          </TrackerProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
