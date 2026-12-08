import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useLumen } from '../src/state';
import { interfaceFonts, interfaceType, responseFonts, responseType } from '../src/theme';
import { Action, AppBarTitle, Frame, Header, Icon, IconButton, Label, PageScroll, useCollapsingTitle } from '../src/ui';

export default function FontSettings() {
  const router = useRouter();
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const { colors, preferences, update, select } = useLumen();
  const { measureTitle, collapseStyle, onScroll } = useCollapsingTitle();
  const forResponse = kind === 'response';
  const options = forResponse
    ? responseFonts.map((font) => ({
        name: font, active: font === preferences.responseFont, sample: responseType(font, preferences.interfaceFont),
        apply: () => update({ responseFont: font }),
      }))
    : interfaceFonts.map((font) => ({
        name: font, active: font === preferences.interfaceFont, sample: interfaceType(font),
        apply: () => update({ interfaceFont: font }),
      }));
  const title = forResponse ? 'Response font' : 'Font style';

  return (
    <Frame header={(
      <Header>
        <IconButton icon="back" label="Back" onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace({ pathname: '/[screen]', params: { screen: 'settings' } });
        }} />
        <AppBarTitle collapseStyle={collapseStyle}>{title}</AppBarTitle>
      </Header>
    )}>
      <PageScroll onScroll={onScroll}>
        <Label kind="title" accessibilityRole="header" onLayout={measureTitle}>{title}</Label>
        <Label muted>{forResponse ? 'Set the typeface for Lumen’s replies.' : 'Set the typeface for the app interface.'}</Label>
        <View style={styles.options}>
          {options.map(({ name, active, sample, apply }) => (
            <Action key={name} label={name} selected={active} onPress={() => {
              if (!active) {
                void apply();
                select();
              }
            }} style={[styles.option, {
              backgroundColor: active ? colors.soft : colors.card,
              borderColor: active ? colors.accent : colors.line,
            }]}>
              <View style={styles.copy}>
                <Label kind="strong">{name}</Label>
                <Label style={[styles.sample, sample]}>A little clarity goes a long way.</Label>
              </View>
              {active && <Icon name="check" size={20} color={colors.accentText} />}
            </Action>
          ))}
        </View>
      </PageScroll>
    </Frame>
  );
}

const styles = StyleSheet.create({
  options: { gap: 9 },
  option: { flexDirection: 'row', gap: 10, padding: 14, borderWidth: 1, borderRadius: 9 },
  copy: { flex: 1, gap: 4 },
  sample: { fontSize: 17, lineHeight: 25 },
});
