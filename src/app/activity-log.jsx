import { Stack } from 'expo-router';

import { ActivityLogScreen } from '@/features/activity-log/screens/activity-log-screen';

export default function ActivityLogRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Activity Log' }} />
      <ActivityLogScreen />
    </>
  );
}
