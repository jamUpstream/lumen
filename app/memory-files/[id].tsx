import { useLocalSearchParams } from 'expo-router';
import { MemoryPage } from '../../src/memory-page';

export default function MemoryFile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MemoryPage key={id} fileId={id} />;
}
