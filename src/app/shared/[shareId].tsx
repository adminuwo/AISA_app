import { useEffect } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View, ActivityIndicator } from 'react-native';

export default function SharedChatRedirect() {
  const { shareId } = useLocalSearchParams<{ shareId: string }>();
  const router = useRouter();

  useEffect(() => {
    if (shareId) {
      router.replace({ pathname: '/', params: { shareId: String(shareId) } });
    } else {
      router.replace('/');
    }
  }, [shareId, router]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator size="large" color="#6D28D9" />
    </View>
  );
}

