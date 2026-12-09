import { Stack } from 'expo-router';

import { ManageTagsScreen } from '@/features/tags/screens/manage-tags-screen';

export default function TagsRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Manage Tags' }} />
      <ManageTagsScreen />
    </>
  );
}
