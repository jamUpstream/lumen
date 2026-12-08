import { Redirect } from 'expo-router';

export default function Instructions() {
  return <Redirect href={{ pathname: '/profile', params: { editor: 'instructions' } }} />;
}
