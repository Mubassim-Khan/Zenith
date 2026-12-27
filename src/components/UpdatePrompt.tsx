import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { File } from 'expo-file-system';
import { Button, Row } from '@/components/ui';
import {
  autoCheck, CURRENT_VERSION, downloadUpdate, fmtMB, installUpdate, skipUpdate, snoozeUpdate, type UpdateInfo,
} from '@/lib/updater';
import { F, radius, space, useTheme } from '@/theme';

type Phase = 'idle' | 'downloading' | 'ready' | 'error';

/**
 * "A new version is available" sheet: Download & install, Remind me later (24 h), or Skip this version.
 * Downloading shows progress; when the file is complete Android's installer opens and installs it over this app.
 */
export function UpdatePrompt({ info, onClose }: { info: UpdateInfo; onClose: () => void }) {
  const { c } = useTheme();
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const file = useRef<File | null>(null);
  const canInstall = Platform.OS === 'android';

  const install = useCallback(async () => {
    if (!file.current) return;
    try {
      await installUpdate(file.current);
      // the installer replaces this app, so reaching here means the user came back without installing
      setMessage('If Android asked for permission, allow installs from Zenith in the settings screen, then tap Install again.');
    } catch (e: any) {
      setMessage(e?.message ?? 'Could not open the installer.');
    }
  }, []);

  const start = useCallback(async () => {
    setPhase('downloading'); setProgress(0); setMessage(null);
    try {
      file.current = await downloadUpdate(info, setProgress);
      setPhase('ready');
      await install();
    } catch (e: any) {
      setPhase('error'); setMessage(e?.message ?? 'The download failed.');
    }
  }, [info, install]);

  const busy = phase === 'downloading';
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }} statusBarTranslucent>
      <View style={styles.scrim}>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.lineStrong }]}>
          <Row gap={10} style={{ alignItems: 'center' }}>
            <View style={[styles.badge, { backgroundColor: c.accent }]}><Ionicons name="arrow-down" size={20} color={c.onAccent} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.serif, fontSize: 24, color: c.text }}>Update available</Text>
              <Text style={{ fontFamily: F.mono, fontSize: 11.5, color: c.text3 }}>
                Version {info.version} · {info.sizeBytes ? fmtMB(info.sizeBytes) : 'APK'} · you have {CURRENT_VERSION || 'a dev build'}
              </Text>
            </View>
          </Row>

          {info.notes ? (
            <ScrollView style={{ maxHeight: 130, marginTop: space.md }} showsVerticalScrollIndicator={false}>
              <Text style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 19, color: c.text2 }}>{info.notes}</Text>
            </ScrollView>
          ) : null}

          {phase === 'downloading' || phase === 'ready' ? (
            <View style={{ marginTop: space.md, gap: 6 }}>
              <View style={[styles.track, { backgroundColor: c.line }]}>
                <View style={{ width: `${Math.round((phase === 'ready' ? 1 : progress) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
              </View>
              <Text style={{ fontFamily: F.mono, fontSize: 11.5, color: c.text3 }}>
                {phase === 'ready' ? 'Downloaded. Opening the installer…' : `Downloading… ${Math.round(progress * 100)}%`}
              </Text>
            </View>
          ) : null}

          {message ? <Text style={{ fontFamily: F.sans, fontSize: 13, color: phase === 'error' ? c.bad : c.text2, marginTop: space.md }}>{message}</Text> : null}
          {!canInstall ? <Text style={{ fontFamily: F.sans, fontSize: 13, color: c.text2, marginTop: space.md }}>Updates install only on Android.</Text> : null}

          <View style={{ marginTop: space.lg, gap: 10 }}>
            {phase === 'ready'
              ? <Button title="Install" icon="download-outline" onPress={install} />
              : <Button title={phase === 'error' ? 'Try again' : 'Download & install'} icon="download-outline" onPress={start} loading={busy} disabled={!canInstall} />}
            <Row gap={10}>
              <Button title="Remind me later" kind="secondary" small disabled={busy} style={{ flex: 1 }} onPress={() => { snoozeUpdate(info.build); onClose(); }} />
              <Button title="Skip this version" kind="ghost" small disabled={busy} style={{ flex: 1 }} onPress={() => { skipUpdate(info.build); onClose(); }} />
            </Row>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Mounted once at the root: checks on launch and when the app comes back to the foreground, and shows the prompt. */
export function UpdateGate({ enabled }: { enabled: boolean }) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const shown = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const run = () => { if (!shown.current) autoCheck().then((i) => { if (i && !shown.current) { shown.current = true; setInfo(i); } }).catch(() => {}); };
    const t = setTimeout(run, 1200); // let the first screen settle before interrupting
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') run(); });
    return () => { clearTimeout(t); sub.remove(); };
  }, [enabled]);

  return info ? <UpdatePrompt info={info} onClose={() => { shown.current = false; setInfo(null); }} /> : null;
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  card: { width: '100%', maxWidth: 420, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
});
