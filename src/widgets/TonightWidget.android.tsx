/**
 * The Tonight widget: the same answer as the Tonight screen. The function marked 'widget' is compiled into its own bundle and
 * runs without the app, so everything it uses must be inside it or arrive as props.
 */
import { Box, Column, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { TonightWidgetProps } from './types';

const Tonight = (props: TonightWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme !== 'light';
  const ink = dark ? '#EDE9E1' : '#1C1A17', soft = dark ? '#A9A39A' : '#5C5851', bg = dark ? '#171613' : '#FFFFFF';
  const tone = props.level === 'go' ? (dark ? '#7FC49B' : '#2F8A57') : props.level === 'skip' ? (dark ? '#E5735F' : '#C24B3A') : dark ? '#E5AE4C' : '#8F5C08';
  return (
    <Box modifiers={[fillMaxSize(), background(bg), cornerRadius(20), openURL('zenith:///'), paddingAll(14)]}>
      <Column modifiers={[fillMaxWidth()]}>
        <Text color={tone} maxLines={1} style={{ fontSize: 20, fontWeight: 'bold' }}>{props.title}</Text>
        <Text color={soft} maxLines={1} style={{ fontSize: 13 }}>{props.line}</Text>
        {props.next ? <Text color={ink} maxLines={1} style={{ fontSize: 13 }}>{props.next}</Text> : null}
        <Spacer modifiers={[height(4)]} />
        <Text color={soft} maxLines={1} style={{ fontSize: 11 }}>{props.updated}</Text>
      </Column>
    </Box>
  );
};

const widget = createWidget('TonightWidget', Tonight, { level: 'none', title: 'Tonight', line: 'Open the app once to load your sky', next: '', updated: '' });
export default widget;

export function updateTonightWidget(p: TonightWidgetProps) {
  try { widget.updateSnapshot(p); } catch { /* Expo Go and older builds have no widget */ }
}
