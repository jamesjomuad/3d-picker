import { Stack, useLocalSearchParams } from 'expo-router';

import { ActivityLogScreen } from '@/features/activity-log/screens/activity-log-screen';

function readString(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export default function ActivityLogRoute() {
  const params = useLocalSearchParams();
  const subjectId = readString(params.subjectId);
  const digits = readString(params.digits);

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: digits ? `Activity · ${digits}` : 'Activity Log',
        }}
      />
      <ActivityLogScreen subjectId={subjectId} />
    </>
  );
}
