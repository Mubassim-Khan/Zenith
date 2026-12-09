import React from 'react';
import { View } from 'react-native';
import { Row, Section, Skeleton, T } from '@/components/ui';
import { fmtDist } from '@/lib/format';
import type { SatDef } from '@/lib/orbit';
import { useSatcat } from '@/lib/satinfo';
import { remindersSupported } from '@/lib/reminders';
import { useSettings } from '@/store/settings';
import { useTheme } from '@/theme';

const fmtLaunch = (d: string) => {
  if (!d) return '—';
  const t = new Date(`${d}T00:00:00Z`);
  if (!Number.isFinite(t.getTime())) return d;
  const years = (Date.now() - t.getTime()) / (365.25 * 864e5);
  return `${t.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })} · ${years < 1 ? `${Math.max(1, Math.round(years * 12))} months` : `${years.toFixed(years < 10 ? 1 : 0)} years`} ago`;
};

/** What the satellite is for, who owns it, where and when it was launched (CelesTrak SATCAT, cached). */
export function SatFacts({ def, purpose, watched }: { def: SatDef; purpose: string; watched: boolean }) {
  const { c } = useTheme();
  const s = useSettings();
  const cat = useSatcat(def.norad);
  const size = cat?.rcsM2 == null ? null : cat.rcsM2 > 1 ? 'Large (over 1 m² radar size)' : cat.rcsM2 > 0.1 ? 'Medium' : 'Small';
  return (
    <Section label="About this satellite">
      <View style={{ padding: 16, gap: 12 }}>
        <T v="body">{purpose}</T>
        {cat === undefined ? (
          <View style={{ gap: 10 }}>
            {[0, 1, 2].map((i) => <Row key={i} style={{ justifyContent: 'space-between' }}><Skeleton width="30%" height={11} /><Skeleton width="45%" height={13} /></Row>)}
          </View>
        ) : cat ? (
          <View style={{ gap: 9 }}>
            <Fact k="Owner / country" v={cat.owner} />
            <Fact k="Launched" v={fmtLaunch(cat.launchDate)} />
            <Fact k="Launch site" v={cat.launchSite} />
            <Fact k="Object" v={cat.objectType} />
            <Fact k="Status" v={cat.status} />
            <Fact k="Int’l designator" v={`${cat.objectId} · NORAD ${def.norad}`} mono />
            {cat.perigeeKm != null && cat.apogeeKm != null ? <Fact k="Orbit height" v={`${fmtDist(cat.perigeeKm, s.units)} – ${fmtDist(cat.apogeeKm, s.units)}${cat.inclination != null ? ` · ${cat.inclination.toFixed(1)}° tilt` : ''}`} /> : null}
            {size ? <Fact k="Size" v={size} /> : null}
          </View>
        ) : <T v="small">Owner and launch details could not be loaded (offline?). NORAD {def.norad}.</T>}
        {watched ? <T v="small" color={c.accent}>{remindersSupported ? `You will be notified ${s.reminderMinutes} min before each of its passes.` : 'Watched: alerts are scheduled in the Android / iOS app.'}</T> : null}
      </View>
    </Section>
  );
}

function Fact({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
      <T v="small">{k}</T>
      <T v={mono ? 'mono' : 'body'} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
    </Row>
  );
}
