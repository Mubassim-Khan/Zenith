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
import { LaunchIntro } from '@/components/Logo';
import { AstroProvider } from '@/hooks/astro';
import { TrackerProvider } from '@/hooks/tracker';
import { configureNotifications } from '@/lib/reminders';
import { hydrateSettings, useSettings } from '@/store/settings';
import { PALETTES, ThemeProvider, useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
// web-only dev noise from a dependency forwarding `collapsable={false}` to the DOM
LogBox.ignoreLogs(['Received `false` for a non-boolean attribute']);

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
  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  useEffect(() => {
    if (ready && introDone && !settings.onboarded && path !== '/onboarding') router.replace('/onboarding');
  }, [ready, introDone, settings.onboarded, path, router]);
  const finishIntro = useCallback(() => setIntroDone(true), []);

  if (!ready) return <View style={{ flex: 1, backgroundColor: PALETTES.night.bg }} />;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <TrackerProvider>
            <AstroProvider>
              <Shell />
              {!introDone ? <LaunchIntro onDone={finishIntro} /> : null}
            </AstroProvider>
          </TrackerProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
