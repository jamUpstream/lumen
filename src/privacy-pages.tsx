import type { PropsWithChildren } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import type { Destination } from './chat-overlays';
import { offlineModels } from './models';
import { useLumen } from './state';
import { useToast } from './toast-state';
import { Label, Row, type IconName } from './ui';

type LegalPage = 'privacy-policy' | 'terms' | 'model-licenses';

export const legalPages: readonly { page: LegalPage; title: string; icon: IconName }[] = [
  { page: 'privacy-policy', title: 'Privacy policy', icon: 'lock' },
  { page: 'terms', title: 'Terms', icon: 'file' },
  { page: 'model-licenses', title: 'Model licenses', icon: 'list' },
];

const providers = [
  { label: 'Groq', privacy: 'https://console.groq.com/docs/your-data', terms: 'https://console.groq.com/docs/legal' },
  { label: 'OpenRouter', privacy: 'https://openrouter.ai/privacy', terms: 'https://openrouter.ai/terms' },
  { label: 'Google Gemini', privacy: 'https://ai.google.dev/gemini-api/terms', terms: 'https://ai.google.dev/gemini-api/terms' },
  { label: 'Cloudflare', privacy: 'https://developers.cloudflare.com/workers-ai/platform/data-usage/', terms: 'https://www.cloudflare.com/terms/' },
];

const modelCards = {
  compact: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct',
  light: 'https://huggingface.co/Qwen/Qwen3-0.6B',
  standard: 'https://huggingface.co/Qwen/Qwen3-1.7B',
  advanced: 'https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507',
};

function Section({ title, children }: PropsWithChildren<{ title: string }>) {
  return <View style={styles.section}>
    <Label kind="strong" accessibilityRole="header">{title}</Label>
    {children}
  </View>;
}

function Links({ children }: PropsWithChildren) {
  const { colors } = useLumen();
  return <View style={[styles.links, { backgroundColor: colors.card }]}>{children}</View>;
}

function Source({ label, url, divider }: { label: string; url: string; divider?: boolean }) {
  const showToast = useToast();
  return <Row icon="external" label={label} divider={divider}
    onPress={() => { void Linking.openURL(url).catch(() => showToast('Could not open this link.', 'error')); }} />;
}

export function PrivacyOverview({ go }: { go: (destination: Destination) => void }) {
  return <>
    <Section title="On your device">
      <Label muted>Regular chats, drafts, projects, and memory files are stored on your device or in this browser. In Offline only, a downloaded model processes chat on your phone.</Label>
    </Section>
    <Section title="Online providers">
      <Label muted>Online features send the information needed for your request to a connected provider. A chat request can include recent messages, relevant memories, instructions, and attachments. In Auto, Lumen may try another connected provider.</Label>
      <Links><Row icon="key" label="Manage provider connections" onPress={() => go('byok')} /></Links>
    </Section>
    <Section title="Incognito">
      <Label muted>Incognito chats stay out of history, search, and saved memory. Lumen asks before using an online chat provider in Incognito. The provider’s data policies apply when you continue online.</Label>
    </Section>
    <Section title="Your controls">
      <Label muted>Manage memories separately from chats, review your microphone settings, or use Reset app in Settings to clear Lumen’s local data.</Label>
      <Links>
        <Row icon="spark" label="Memory settings" onPress={() => go('capabilities')} divider />
        <Row icon="mic" label="Voice and dictation" onPress={() => go('voice')} />
      </Links>
    </Section>
    <Section title="Policies and licenses">
      <Links>
        {legalPages.map(({ page, title, icon }, index) => <Row key={page} icon={icon} label={title}
          onPress={() => go(page)} divider={index < legalPages.length - 1} />)}
      </Links>
    </Section>
  </>;
}

export function PrivacyPolicy() {
  return <>
    <Label muted>This policy describes what Lumen stores and what it shares when you use its features.</Label>
    <Section title="Local storage">
      <Label muted>Lumen stores regular chat history, drafts and their attachments, projects, memories, generated images, skills, your profile, and settings locally. Model usage stores request metadata locally and skips Incognito. On Android, API keys are stored in the device’s secure storage. On the web, keys are kept in memory and cleared when you reload the app.</Label>
    </Section>
    <Section title="Online chat and attachments">
      <Label muted>Groq, Google Gemini, or OpenRouter may receive your prompt, relevant chat context, saved memories, and response or project instructions. A provider can summarize older messages to keep long chats working. When you send an attachment online, a provider may receive the photo or text extracted from the file. Provider policies govern how they handle that data.</Label>
    </Section>
    <Section title="Voice, images, and downloads">
      <Label muted>Device dictation uses your configured speech recognition service. Gemini dictation sends your recording to Google when selected. Image generation sends the prompt and any reference image to Cloudflare Workers AI. In the web app, Lumen forwards Cloudflare requests through its server with the credentials needed to run them.</Label>
      <Label muted>Downloading an offline model or importing a skill from a link connects to the corresponding file host.</Label>
    </Section>
    <Section title="Incognito">
      <Label muted>Lumen keeps Incognito chats, drafts, and summaries out of local history and skips saved memories. If you approve an online request, the provider still receives the information needed to answer it. Files you explicitly save or share can persist outside the session.</Label>
    </Section>
    <Section title="Deleting information">
      <Label muted>Delete chats, memory files, and images individually, or use Reset app to clear Lumen’s local data and saved keys. Saved memories can remain after their source chat is deleted. Files exported from Lumen and data already sent to providers are managed separately. Revoke a key in the provider’s dashboard if you also want to disable it there.</Label>
    </Section>
    <Section title="Provider data policies">
      <Links>{providers.map(({ label, privacy }, index) => <Source key={label} label={label} url={privacy} divider={index < providers.length - 1} />)}</Links>
    </Section>
  </>;
}

export function TermsPage() {
  return <>
    <Label muted>These terms describe using the Lumen preview and connecting your own accounts.</Label>
    <Section title="Provider accounts and API keys">
      <Label muted>Use accounts and API keys you’re authorized to use. Each provider sets its own terms, prices, and limits. Usage sent with your key may count against your quota or incur charges on your provider account.</Label>
    </Section>
    <Section title="Content and generated replies">
      <Label muted>Only send content you have the right to use and share with the selected provider. Use Lumen and connected services lawfully. Review generated text, images, and code for accuracy, permissions, and suitability before using or sharing them.</Label>
    </Section>
    <Section title="Preview availability">
      <Label muted>Features and model availability can change during the preview. Keep a copy of work you need outside Lumen before resetting the app or clearing browser data.</Label>
    </Section>
    <Section title="Provider terms">
      <Links>{providers.map(({ label, terms }, index) => <Source key={label} label={label} url={terms} divider={index < providers.length - 1} />)}</Links>
    </Section>
  </>;
}

export function ModelLicenses() {
  return <>
    <Section title="Downloaded models">
      <Label muted>These models use Apache License 2.0. Lumen downloads GGUF builds for on-device chat.</Label>
      <Links>
        {offlineModels.map(({ id, name }) => <Source key={id} label={name} url={modelCards[id]} divider />)}
        <Source label="Apache License 2.0" url="https://www.apache.org/licenses/LICENSE-2.0.html" />
      </Links>
    </Section>
    <Section title="Hosted models">
      <Label muted>Hosted services have their own terms in addition to any license for the underlying model. OpenRouter can route requests to different models. Check the active model’s listing for its terms.</Label>
      <Links>
        <Source label="Groq model catalog" url="https://console.groq.com/docs/models" divider />
        <Source label="OpenRouter model catalog" url="https://openrouter.ai/models" divider />
        <Source label="Gemini API terms" url="https://ai.google.dev/gemini-api/terms" divider />
        <Source label="Cloudflare Workers AI models" url="https://developers.cloudflare.com/workers-ai/models/" />
      </Links>
    </Section>
    <Section title="Hosted models with open weights">
      <Label muted>The publishers list these model weights under Apache License 2.0. Requests through Groq or Cloudflare also follow those services’ terms.</Label>
      <Links>
        <Source label="OpenAI GPT-OSS 20B" url="https://huggingface.co/openai/gpt-oss-20b" divider />
        <Source label="OpenAI GPT-OSS 120B" url="https://huggingface.co/openai/gpt-oss-120b" divider />
        <Source label="Black Forest Labs FLUX.1 Schnell" url="https://huggingface.co/black-forest-labs/FLUX.1-schnell" divider />
        <Source label="Black Forest Labs FLUX.2 Klein 4B" url="https://huggingface.co/black-forest-labs/FLUX.2-klein-4B" />
      </Links>
    </Section>
  </>;
}

const styles = StyleSheet.create({
  section: { gap: 8, marginTop: 6 },
  links: { marginTop: 4, borderRadius: 12, overflow: 'hidden' },
});
