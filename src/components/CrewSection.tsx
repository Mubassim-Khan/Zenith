import React from 'react';
import { useCrew } from '@/lib/crew';
import { ISS, TIANGONG } from '@/lib/pick';
import { Item, Section, T } from './ui';

const days = (since: number) => Math.max(1, Math.round((Date.now() - since) / 86400e3));

/** Who is aboard the station you are looking at. Nothing at all for other satellites, or when the crew is not known. */
export function CrewSection({ norad }: { norad: number }) {
  const station = norad === ISS || norad === TIANGONG;
  const crew = useCrew(station);
  const list = station ? crew?.stations[norad] : undefined;
  if (!crew || !list?.length) return null;
  const old = Date.now() - crew.at > 3 * 86400e3;
  return (
    <Section label={`${list.length} ${list.length === 1 ? 'person' : 'people'} aboard`}>
      {list.map((p) => (
        <Item key={p.name} icon="person-outline" title={p.name} sub={[p.role, p.agency, p.country].filter(Boolean).join(' · ')}
          trailing={p.since ? <T v="mono" style={{ fontSize: 12 }}>{days(p.since)} {days(p.since) === 1 ? 'day' : 'days'}</T> : undefined} />
      ))}
      <T v="small" style={{ paddingHorizontal: 16, paddingVertical: 10 }}>{old ? `As of ${new Date(crew.at).toLocaleDateString([], { day: 'numeric', month: 'long' })}. ` : ''}Crew data from The Space Devs.</T>
    </Section>
  );
}
