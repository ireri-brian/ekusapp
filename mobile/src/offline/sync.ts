import { Platform } from 'react-native';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { api } from '../api/client';

const BACKGROUND_SYNC_TASK = 'ekusa-offline-content-sync';

export async function syncOfflineData() {
  const [, , , , , conversations] = await Promise.all([
    api.request('/profiles/me'),
    api.request('/home'),
    api.request('/announcements'),
    api.request('/events'),
    api.request('/forum/posts'),
    api.request<Array<{ id: string; unreadCount: number }>>('/conversations'),
  ]);
  await Promise.all(
    conversations.map(conversation => api.request(`/conversations/${conversation.id}/messages`)),
  );
  return conversations.reduce((total, conversation) => total + (conversation.unreadCount || 0), 0);
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
    try {
      const session = await api.restoreSession();
      if (!session) return BackgroundTask.BackgroundTaskResult.Success;
      await syncOfflineData();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (error) {
      console.error('Background offline sync failed:', error);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function registerOfflineBackgroundSync(): Promise<void> {
  if (Platform.OS === 'web') return;
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) {
    console.warn('Background content refresh is unavailable on this device.');
    return;
  }
  const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
  if (!registered) {
    await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, { minimumInterval: 60 });
  }
}
