import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { type PropsWithChildren, useCallback, useState } from 'react';
import { Keyboard, type LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import appConfig from '../app.json';
import { ChatOverlay, type Destination } from '../src/chat-overlays';
import { ChatSearch } from '../src/chat-search';
import { CloudflareConnection } from '../src/cloudflare-connection';
import { useDrawerSwipe } from '../src/drawer-swipe';
import { isOnlineProvider, onlineProviderNames, type OnlineProvider } from '../src/groq';
import { OnlineConnection, ProviderConnections, type KeyProvider } from '../src/online-connection';
import { KeyboardViewport } from '../src/keyboard';
import { ImageGallery } from '../src/image-gallery';
import { ModelRoutingOptions } from '../src/model-preference-options';
import { ModelUsagePage } from '../src/model-usage-page';
import { ModelDownloadAlerts, ModelManager, ReplyAlerts } from '../src/offline-model-manager';
import { Overlay, type OverlayKind } from '../src/overlay';
import { legalPages, ModelLicenses, PrivacyOverview, PrivacyPolicy, TermsPage } from '../src/privacy-pages';
import { ProjectPage } from '../src/project-page';
import { RemovalConfirmation } from '../src/removal-confirmation';
import { SkillsLibrary } from '../src/skill-library';
import { useLumen } from '../src/state';
import { accents, palette, themeModes } from '../src/theme';
import { useToast } from '../src/toast-state';
import { VoiceSettings } from '../src/voice-settings';
import { Action, AppBarTitle, Frame, Header, IconButton, Label, Notice, PageScroll, Pill, Row, SheetHeader, ToggleRow, useCollapsingTitle } from '../src/ui';

const titles: Record<Destination, string> = {
  settings: 'Settings', search: 'Search', models: 'Offline models', projects: 'Projects',
  images: 'Images', voice: 'Voice and dictation', byok: 'Bring your own key', online: 'Groq connection', notifications: 'Notifications', privacy: 'Privacy',
  'privacy-policy': 'Privacy policy', terms: 'Terms', 'model-licenses': 'Model licenses', 'model-usage': 'Model usage',
  capabilities: 'Capabilities', skills: 'Skills', openrouter: 'OpenRouter connection', gemini: 'Gemini connection', cloudflare: 'Cloudflare connection',
};
const providerDestinations: Record<KeyProvider, Destination> = { groq: 'online', openrouter: 'openrouter', gemini: 'gemini', cloudflare: 'cloudflare' };
export default function Screen() {
  const { screen, project: projectId } = useLocalSearchParams<{ screen: Destination; project?: string }>();
  const router = useRouter();
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors, selectChat, projects } = useLumen();
  const [overlay, setOverlay] = useState<OverlayKind | 'routing' | null>(null);
  const { scrollY, measureTitle, collapseStyle, onScroll } = useCollapsingTitle();
  const sectionBounds = useSharedValue<Record<string, { y: number; height: number }>>({});
  const isSettings = screen === 'settings';
  const isProjects = screen === 'projects';
  const project = isProjects ? projects.find(({ id }) => id === projectId) : undefined;
  const hasMenu = isSettings || (isProjects && !project);
  const allowsDrawer = hasMenu || screen === 'images' || screen === 'models';
  const openDrawer = useCallback(() => setOverlay((current) => current ?? 'drawer'), []);
  const closeDrawer = useCallback(() => setOverlay((current) => current === 'drawer' ? null : current), []);
  const drawer = useDrawerSwipe({
    width, top: insets.top + 58, bottom: height - insets.bottom - 12,
    enabled: focused && allowsDrawer && (!overlay || overlay === 'drawer'),
    open: openDrawer, close: closeDrawer,
  });
  const title = project?.name ?? titles[screen] ?? 'Unavailable';
  const provider = screen === 'online' ? 'groq' : isOnlineProvider(screen) ? screen : undefined;

  const sectionClip = useAnimatedStyle(() => {
    const offset = scrollY.get();
    let radius = 0;
    for (const { y, height } of Object.values(sectionBounds.get())) {
      if (offset <= y || offset >= y + height) continue;
      radius = 14 * Math.min(1, (offset - y) / 9, (y + height - offset) / 14);
      break;
    }
    return { borderTopLeftRadius: radius, borderTopRightRadius: radius };
  });

  function trackSection(name: string, { nativeEvent: { layout: { y, height } } }: LayoutChangeEvent) {
    sectionBounds.set((previous) => ({ ...previous, [name]: { y, height } }));
  }

  function back() {
    if (router.canGoBack()) router.back();
    else if (isProjects && projectId) router.replace('/projects');
    else if (screen === 'skills') router.replace('/capabilities');
    else router.replace('/');
  }

  function go(destination: Destination) {
    Keyboard.dismiss();
    if (screen !== destination) router.push({ pathname: '/[screen]', params: { screen: destination } });
  }

  function openChat(id: string | null, newProjectId?: string) {
    Keyboard.dismiss();
    selectChat(id, false, newProjectId);
    router.dismissTo('/');
  }

  if (screen === 'search') return <ChatSearch close={back} open={openChat} />;

  const page = (
    <Frame header={(
      <Header>
        <IconButton icon={hasMenu ? 'menu' : 'back'} label={hasMenu ? 'Open menu' : 'Back'} onPress={hasMenu ? drawer.reveal : back} />
        <AppBarTitle collapseStyle={collapseStyle}>{title}</AppBarTitle>
        {isSettings && <IconButton icon="info" label="About Lumen" onPress={() => setOverlay('info')} />}
      </Header>
    )}>
      <Animated.View style={[styles.fill, isSettings && [styles.settingsViewport, sectionClip]]}>
        <PageScroll onScroll={onScroll} contentContainerStyle={[isSettings && styles.settingsContent, isProjects && styles.projectContent]}>
          {!isProjects && <Label kind="title" accessibilityRole="header" style={styles.pageTitle} onLayout={measureTitle}>{title}</Label>}
          {isSettings && <Settings go={go} onModelRouting={() => setOverlay('routing')} trackSection={trackSection} />}
          {screen === 'capabilities' && <Capabilities openSkills={() => go('skills')} trackSection={trackSection} />}
          {screen === 'skills' && <SkillsLibrary />}
          {screen === 'models' && <ModelManager />}
          {isProjects && <ProjectPage project={project} openChat={openChat} onDeleted={back} onTitleLayout={measureTitle}
            openProject={(id) => router.push({ pathname: '/[screen]', params: { screen: 'projects', project: id } })} />}
          {screen === 'images' && <ImageGallery openChat={() => openChat(null)} openConnection={() => go('cloudflare')} />}
          {provider && <OnlineConnection provider={provider} />}
          {screen === 'cloudflare' && <CloudflareConnection />}
          {screen === 'byok' && <ProviderConnections onSelect={(choice) => go(providerDestinations[choice])} />}
          {screen === 'notifications' && <><ReplyAlerts /><ModelDownloadAlerts /></>}
          {screen === 'privacy' && <PrivacyOverview go={go} />}
          {screen === 'privacy-policy' && <PrivacyPolicy />}
          {screen === 'terms' && <TermsPage />}
          {screen === 'model-licenses' && <ModelLicenses />}
          {screen === 'model-usage' && <ModelUsagePage />}
          {screen === 'voice' && <VoiceSettings />}
          {!screen || !(screen in titles) ? <Notice icon="info">This screen is unavailable.</Notice> : null}
        </PageScroll>
      </Animated.View>
    </Frame>
  );

  return (
    <View style={[styles.fill, { backgroundColor: colors.bar }]}>
      <KeyboardViewport enabled={!!provider || screen === 'cloudflare'}>
        {allowsDrawer ? <GestureDetector gesture={drawer.gesture} touchAction="pan-y" userSelect="auto" enableContextMenu>
          <View collapsable={false} style={styles.fill}
            accessibilityElementsHidden={overlay === 'drawer'} importantForAccessibility={overlay === 'drawer' ? 'no-hide-descendants' : 'auto'}>
            {page}
          </View>
        </GestureDetector> : page}
      </KeyboardViewport>
      {overlay === 'info' && <SettingsInfo close={() => setOverlay(null)} go={go} />}
      {overlay === 'routing' && <Overlay kind="sheet" scrollableSheet compactSheet onClose={() => setOverlay(null)}
        sheetHeader={(close) => <SheetHeader title="Model routing" closeLabel="Close model routing" onClose={() => close()} />}>
        {(close) => <ModelRoutingOptions onDone={() => close()} testID="model-routing-sheet-list" />}
      </Overlay>}
      {overlay && overlay !== 'info' && overlay !== 'routing' && <ChatOverlay
        kind={overlay}
        drawerProgress={overlay === 'drawer' ? drawer.progress : undefined}
        onClose={() => setOverlay(null)}
        go={go}
        newChat={() => openChat(null)}
        openThread={openChat}
        current={screen}
      />}
    </View>
  );
}

function SettingsInfo({ close, go }: { close: () => void; go: (destination: Destination) => void }) {
  return (
    <Overlay kind="info" onClose={close}>
      {(dismiss) => (
        <>
          <Label kind="strong" accessibilityRole="header" style={styles.infoTitle}>Lumen {appConfig.expo.version}</Label>
          {legalPages.map(({ page, title, icon }, index) => <Row key={page} icon={icon} label={title} rounded
            onPress={() => dismiss(() => go(page))} divider={index < legalPages.length - 1} />)}
        </>
      )}
    </Overlay>
  );
}

function Group({ title, onLayout, children }: PropsWithChildren<{ title: string; onLayout: (event: LayoutChangeEvent) => void }>) {
  const { colors } = useLumen();
  return (
    <>
      <Label muted kind="small" accessibilityRole="header" style={styles.groupTitle}>{title}</Label>
      <View onLayout={onLayout} style={[styles.card, { backgroundColor: colors.card }]}>{children}</View>
    </>
  );
}

function Capabilities({ openSkills, trackSection }: { openSkills: () => void; trackSection: (name: string, event: LayoutChangeEvent) => void }) {
  const router = useRouter();
  const { colors, preferences, update } = useLumen();
  return (
    <>
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <Row icon="spark" label="Skills" onPress={openSkills} />
      </View>
      <Group title="Memory" onLayout={(event) => trackSection('Memory', event)}>
        <ToggleRow label="Generate memory from chats" description="Learn useful details as you chat and use them in related conversations. Incognito skips memory."
          value={preferences.generateMemory} onValueChange={(generateMemory) => {
            void update({ generateMemory }, 'Could not save the memory setting.');
          }} divider />
        <Row icon="file" label="Memory files" onPress={() => router.push('/memory-files')} />
      </Group>
    </>
  );
}

function Settings({ go, onModelRouting, trackSection }: {
  go: (destination: Destination) => void;
  onModelRouting: () => void;
  trackSection: (name: string, event: LayoutChangeEvent) => void;
}) {
  const router = useRouter();
  const { colors, displayName, preferences, update, select, onlineKeys, imageConnection, localModels, resetApp } = useLumen();
  const [resetStep, setResetStep] = useState<'review' | 'final' | null>(null);
  const [resetting, setResetting] = useState(false);
  const showToast = useToast();
  const finalResetStep = resetStep === 'final';

  async function reset(close: (after?: () => void) => void) {
    if (!finalResetStep || resetting) return;
    setResetting(true);
    try {
      await resetApp();
      close(() => {
        router.dismissTo('/');
        showToast('Lumen has been reset.', 'success');
      });
    } catch (error) {
      showToast(error instanceof Error && error.message.startsWith('Stop the on-device')
        ? error.message : 'Could not finish resetting Lumen. Try again.', 'error');
    } finally {
      setResetting(false);
    }
  }

  return (
    <>
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <Row icon="user" label="Profile" detail={displayName} onPress={() => router.push('/profile')} />
      </View>
      <View style={[styles.getModel, { backgroundColor: colors.soft }]}>
        <View style={styles.fill}>
          <Label kind="strong">Use Lumen anywhere</Label>
          <Label muted kind="small">Find a model for your phone.</Label>
        </View>
        <Pill label="Get a model" onPress={() => go('models')} />
      </View>
      <Group title="Preferences" onLayout={(event) => trackSection('Preferences', event)}>
        <Row icon="bell" label="Notifications" onPress={() => go('notifications')} divider />
        <Row icon="lock" label="Privacy" onPress={() => go('privacy')} divider />
        <Row icon="spark" label="Capabilities" onPress={() => go('capabilities')} divider />
        <Row icon="key" label="Bring your own key" onPress={() => go('byok')}
          detail={`${onlineProviderNames.filter((provider) => onlineKeys[provider]).length + Number(!!imageConnection)} connected`} />
      </Group>
      <Group title="App" onLayout={(event) => trackSection('App', event)}>
        <Row icon="download" label="Offline models" detail={localModels.ready ? Object.values(localModels.entries).filter((entry) => entry?.status === 'ready').length + ' ready' : undefined} onPress={() => go('models')} divider />
        <Row icon="route" label="Model routing" detail={preferences.mode} onPress={onModelRouting} divider />
        <Row icon="usage" label="Model usage" onPress={() => go('model-usage')} divider />
        <Row icon="mic" label="Voice and dictation" onPress={() => go('voice')} divider />
        <ToggleRow icon="phone" label="Haptic feedback" value={preferences.haptics} onValueChange={(haptics) => {
          void update({ haptics });
        }} divider />
      </Group>
      <Group title="Appearance" onLayout={(event) => trackSection('Appearance', event)}>
        <View style={styles.appearance}>
          <Label>Color mode</Label>
          <View style={styles.options}>
            {themeModes.map((theme) => {
              const selected = theme === preferences.theme;
              return (
                <Action key={theme} label={theme} selected={selected} containerStyle={styles.option} style={styles.themeTile} onPress={() => {
                  if (selected) return;
                  void update({ theme });
                  select();
                }}>
                  <ThemeSample theme={theme} selected={selected} />
                  <Label kind="small" style={selected && { color: colors.accentText }}>{theme}</Label>
                  <View style={[styles.modeIndicator, selected && { backgroundColor: colors.accent }]} />
                </Action>
              );
            })}
          </View>
          <Label>Accent</Label>
          <View style={styles.options}>
            {accents.map((accent) => {
              const selected = preferences.accent === accent;
              return (
                <Action key={accent} label={accent} selected={selected} containerStyle={styles.option} onPress={() => {
                  if (selected) return;
                  void update({ accent });
                  select();
                }} style={[styles.accentTile, { backgroundColor: selected ? colors.soft : colors.card, borderColor: selected ? colors.accent : colors.line }]}>
                  <View style={[styles.swatch, { backgroundColor: palette(colors.dark, accent).accent }]} />
                  <Label kind="small" style={styles.accentLabel}>{accent}</Label>
                </Action>
              );
            })}
          </View>
        </View>
        <Row label="Font style" icon="font" detail={preferences.interfaceFont} divider
          onPress={() => router.push({ pathname: '/fonts', params: { kind: 'interface' } })} />
        <Row label="Response font" icon="chat" detail={preferences.responseFont}
          onPress={() => router.push({ pathname: '/fonts', params: { kind: 'response' } })} />
      </Group>
      <Group title="Danger zone" onLayout={(event) => trackSection('Danger zone', event)}>
        <Row label="Reset app" icon="trash" destructive onPress={() => setResetStep('review')} />
      </Group>
      {resetStep && <Overlay kind="dialog" preventDismiss={resetting} onClose={() => setResetStep(null)}>
        {(close) => <RemovalConfirmation
          title={finalResetStep ? 'Permanently reset Lumen?' : 'Reset Lumen?'}
          description={finalResetStep
            ? 'This is your final confirmation. Your local data will be erased and Lumen will return to setup.'
            : 'Resetting erases local chats, drafts, memories, skills, saved API keys, downloaded models, and settings.'}
          confirmLabel={finalResetStep ? 'Confirm reset app' : 'Continue to confirm reset'}
          confirmText={resetting ? 'Resetting…' : finalResetStep ? 'Reset app' : 'Continue'} busy={resetting}
          onCancel={() => close()} onConfirm={() => {
            if (finalResetStep) void reset(close);
            else setResetStep('final');
          }} />}
      </Overlay>}
    </>
  );
}

function ThemeSample({ theme, selected }: { theme: (typeof themeModes)[number]; selected: boolean }) {
  const { colors, preferences } = useLumen();
  const light = palette(false, preferences.accent);
  const dark = palette(true, preferences.accent);
  const sample = theme === 'Light' ? light : dark;
  return (
    <View style={[styles.sample, { borderColor: selected ? colors.accent : colors.line }]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 62" preserveAspectRatio="none" aria-hidden>
        <Rect width={100} height={62} fill={sample.panel} />
        {theme === 'System' && <Path d="M0 0H82L20 62H0Z" fill={light.panel} />}
      </Svg>
      <View style={[styles.sampleDot, { backgroundColor: sample.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  settingsViewport: { marginHorizontal: 14, overflow: 'hidden' },
  settingsContent: { paddingHorizontal: 0, paddingTop: 7, gap: 10 },
  pageTitle: { marginBottom: 4 },
  projectContent: { flexGrow: 1 },
  groupTitle: { marginTop: 10, marginLeft: 12 },
  getModel: { padding: 11, borderRadius: 10, alignItems: 'center', flexDirection: 'row', gap: 9 },
  card: { borderRadius: 10, overflow: 'hidden' },
  appearance: { padding: 13, gap: 11 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { flexGrow: 1, flexBasis: 70 },
  themeTile: { gap: 4 },
  sample: { borderWidth: 1, borderRadius: 10, overflow: 'hidden', width: '100%', height: 62 },
  sampleDot: { position: 'absolute', bottom: 9, right: 9, width: 11, height: 11, borderRadius: 6 },
  modeIndicator: { width: 22, height: 3, borderRadius: 2 },
  accentTile: { paddingHorizontal: 6, borderRadius: 22, borderWidth: 1, flexDirection: 'row', gap: 6 },
  accentLabel: { flexShrink: 1 },
  swatch: { width: 16, height: 16, borderRadius: 8 },
  infoTitle: { paddingHorizontal: 10, paddingVertical: 8 },
});
