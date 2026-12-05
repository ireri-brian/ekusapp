import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Network from 'expo-network';
import * as ImagePicker from 'expo-image-picker';
import { api, resolveApiAssetUrl } from './src/api/client';
import { AuthProvider, useAuth } from './src/auth/AuthProvider';
import type { UserProfile } from './src/auth/types';
import {
  DEFAULT_CHAT_APPEARANCE,
  deleteSavedWallpaper,
  readChatAppearance,
  saveWallpaper,
  writeChatAppearance,
} from './src/chat/appearanceStore';
import type { BubbleStyle, ChatAppearance, ChatTheme, ChatWallpaperStyle } from './src/chat/appearanceStore';
import { registerOfflineBackgroundSync, syncOfflineData } from './src/offline/sync';

const EKUSA_LOGO = require('./assets/ekusa-logo.png');

const colors = {
  primary: '#38BDF8',
  deep: '#0284C7',
  pale: '#E0F2FE',
  background: '#F5FAFE',
  white: '#FFFFFF',
  text: '#102A43',
  secondary: '#58758B',
  muted: '#91A7B8',
  border: '#DCEBF5',
  success: '#16A34A',
  error: '#DC2626',
};

type Tab = 'Home' | 'Messages' | 'Events' | 'Profile' | 'Connect';
type TabIconName = 'home-variant-outline' | 'message-text-outline' | 'calendar-month-outline' | 'account-circle-outline' | 'account-group-outline';

const tabs: { name: Tab; icon: TabIconName }[] = [
  { name: 'Home', icon: 'home-variant-outline' },
  { name: 'Messages', icon: 'message-text-outline' },
  { name: 'Events', icon: 'calendar-month-outline' },
  { name: 'Profile', icon: 'account-circle-outline' },
  { name: 'Connect', icon: 'account-group-outline' },
];

const chatThemes: Record<ChatTheme, {
  label: string;
  canvas: string;
  outgoing: string;
  incoming: string;
  outgoingText: string;
  incomingText: string;
  incomingBorder: string;
}> = {
  ocean: { label: 'Ocean', canvas: '#F5FAFE', outgoing: '#0284C7', incoming: '#FFFFFF', outgoingText: '#FFFFFF', incomingText: '#102A43', incomingBorder: '#DCEBF5' },
  sunset: { label: 'Sunset', canvas: '#FFF8F3', outgoing: '#E76F51', incoming: '#FFF1EA', outgoingText: '#FFFFFF', incomingText: '#4A2A21', incomingBorder: '#F5D7CA' },
  mint: { label: 'Mint', canvas: '#F0FDFA', outgoing: '#0F766E', incoming: '#ECFDF5', outgoingText: '#FFFFFF', incomingText: '#134E4A', incomingBorder: '#CDEFE8' },
  lavender: { label: 'Lavender', canvas: '#FAF8FF', outgoing: '#7C3AED', incoming: '#F5F3FF', outgoingText: '#FFFFFF', incomingText: '#35245B', incomingBorder: '#E4DCF8' },
};

const bubbleStyles: { id: BubbleStyle; label: string; description: string }[] = [
  { id: 'rounded', label: 'Rounded', description: 'Soft corners with a chat tail' },
  { id: 'cloud', label: 'Cloud', description: 'Fully rounded, playful bubbles' },
  { id: 'sharp', label: 'Classic', description: 'Compact corners with a chat tail' },
];

const chatWallpaperOptions: { id: ChatWallpaperStyle; label: string; source?: number }[] = [
  { id: 'pastel', label: 'Pastel sea life', source: require('./assets/chat-wallpapers/pastel-sea-life.png') },
  { id: 'doodle', label: 'EKUSA doodles', source: require('./assets/chat-wallpapers/ekusa-doodles.png') },
  { id: 'none', label: 'No wallpaper' },
];

function bubbleShapeFor(style: BubbleStyle): ViewStyle {
  if (style === 'cloud') return { borderRadius: 24 };
  if (style === 'sharp') return { borderRadius: 9, borderBottomRightRadius: 3, borderBottomLeftRadius: 3 };
  return { borderRadius: 18, borderBottomRightRadius: 5, borderBottomLeftRadius: 5 };
}

function AuthScreen() {
  const { login, register, startupError } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [course, setCourse] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(startupError);
  const [registrationMessage, setRegistrationMessage] = useState('');

  async function submit() {
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
        setPassword('');
        return;
      }
      if (password.length < 12) throw new Error('Use a password with at least 12 characters.');
      if (password !== confirmPassword) throw new Error('The passwords do not match.');
      setRegistrationMessage(await register({
        email: email.trim(),
        username: username.trim(),
        password,
        displayName: displayName.trim(),
        ...(course.trim() ? { course: course.trim() } : {}),
      }));
      setPassword('');
      setConfirmPassword('');
      setMode('login');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to continue. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView style={styles.authKeyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.authBrand}>
            <Image source={EKUSA_LOGO} style={styles.authLogo} resizeMode="contain" accessibilityLabel="EKUSA logo" />
            <Text style={styles.brandText}>EKUSA</Text>
            <Text style={styles.authSubtitle}>Your campus community, together.</Text>
          </View>
          <View style={styles.authCard}>
            <Text style={styles.authTitle}>{mode === 'login' ? 'Welcome back' : 'Join EKUSA'}</Text>
            <Text style={styles.authDescription}>
              {mode === 'login'
                ? 'Sign in to continue to your community.'
                : 'Create your account and start using the EKUSA community.'}
            </Text>
            {registrationMessage ? (
              <View style={styles.pendingNotice}>
                <Text style={styles.pendingTitle}>Account created</Text>
                <Text style={styles.pendingCopy}>{registrationMessage}</Text>
              </View>
            ) : null}
            {error ? <Text accessibilityRole="alert" style={styles.formError}>{error}</Text> : null}
            {mode === 'register' ? (
              <>
                <TextInput
                  accessibilityLabel="Display name"
                  autoCapitalize="words"
                  onChangeText={setDisplayName}
                  placeholder="Your name"
                  placeholderTextColor={colors.muted}
                  style={styles.authInput}
                  value={displayName}
                />
                <TextInput
                  accessibilityLabel="Username"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={setUsername}
                  placeholder="Username"
                  placeholderTextColor={colors.muted}
                  style={styles.authInput}
                  value={username}
                />
              </>
            ) : null}
            <TextInput
              accessibilityLabel="Email address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              keyboardType="email-address"
              onChangeText={setEmail}
              placeholder="Email address"
              placeholderTextColor={colors.muted}
              style={styles.authInput}
              textContentType="emailAddress"
              value={email}
            />
            {mode === 'register' ? (
              <TextInput
                accessibilityLabel="Course (optional)"
                autoCapitalize="words"
                onChangeText={setCourse}
                placeholder="Course (optional)"
                placeholderTextColor={colors.muted}
                style={styles.authInput}
                value={course}
              />
            ) : null}
            <TextInput
              accessibilityLabel="Password"
              autoCapitalize="none"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              onChangeText={setPassword}
              placeholder="Password (12+ characters)"
              placeholderTextColor={colors.muted}
              secureTextEntry
              style={styles.authInput}
              textContentType={mode === 'login' ? 'password' : 'newPassword'}
              value={password}
            />
            {mode === 'register' ? (
              <TextInput
                accessibilityLabel="Confirm password"
                autoCapitalize="none"
                autoComplete="new-password"
                onChangeText={setConfirmPassword}
                placeholder="Confirm password"
                placeholderTextColor={colors.muted}
                secureTextEntry
                style={styles.authInput}
                textContentType="newPassword"
                value={confirmPassword}
              />
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void submit()}
              style={[styles.authSubmit, busy && styles.buttonDisabled]}
            >
              {busy
                ? <ActivityIndicator color={colors.white} />
                : <Text style={styles.authSubmitText}>{mode === 'login' ? 'Sign in' : 'Create account'}</Text>}
            </Pressable>
            <View style={styles.authSwitchRow}>
              <Text style={styles.authSwitchText}>{mode === 'login' ? 'New to EKUSA?' : 'Already registered?'}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  setError('');
                  setMode(mode === 'login' ? 'register' : 'login');
                }}
              >
                <Text style={styles.authSwitchAction}>{mode === 'login' ? ' Create account' : ' Sign in'}</Text>
              </Pressable>
            </View>
          </View>
          <Text style={styles.authFootnote}>Membership access is managed by EKUSA administrators.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function StartupScreen() {
  const { startupError, retryInitialization, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function retry() {
    setBusy(true);
    setError('');
    try {
      await retryInitialization();
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError('');
    try {
      await logout();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not sign out from the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.statusScreen}>
        <Text style={styles.authTitle}>Could not restore your sign-in</Text>
        <Text style={styles.statusCopy}>{error || startupError}</Text>
        <Pressable disabled={busy} onPress={() => void retry()} style={styles.authSubmit}>
          <Text style={styles.authSubmitText}>{busy ? 'Please wait…' : 'Try again'}</Text>
        </Pressable>
        <Pressable disabled={busy} onPress={() => void signOut()} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Sign out</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function PendingMembershipScreen({ profile }: { profile: UserProfile }) {
  const { logout } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    setError('');
    try {
      await logout();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not sign out from the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.statusScreen}>
        <View style={styles.pendingIcon}><Text style={styles.pendingIconText}>…</Text></View>
        <Text style={styles.authTitle}>
          {profile.status === 'PENDING' ? 'Membership under review' : 'Account access suspended'}
        </Text>
        <Text style={styles.statusCopy}>
          {profile.status === 'PENDING'
            ? `Hi ${profile.profile?.displayName || profile.username}. Your account is waiting for EKUSA administrator approval. You can sign in again after your membership is verified.`
            : 'This account cannot access the student app. Please contact EKUSA administration if you believe this is a mistake.'}
        </Text>
        {error ? <Text accessibilityRole="alert" style={styles.formError}>{error}</Text> : null}
        <Pressable disabled={busy} onPress={() => void signOut()} style={styles.authSubmit}>
          <Text style={styles.authSubmitText}>{busy ? 'Signing out…' : 'Sign out'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function Avatar({ size = 44, name = 'N', uri }: { size?: number; name?: string; uri?: string | null }) {
  const imageUri = resolveApiAssetUrl(uri);
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {imageUri
        ? <Image source={{ uri: imageUri }} style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]} resizeMode="cover" />
        : <Text style={{ color: colors.deep, fontWeight: '800', fontSize: size * 0.38 }}>{name[0]}</Text>}
    </View>
  );
}

function ScreenHeader({
  title,
  subtitle,
  notification = false,
  unreadCount = 0,
  onMessagesPress,
}: {
  title: string;
  subtitle?: string;
  notification?: boolean;
  unreadCount?: number;
  onMessagesPress?: () => void;
}) {
  return (
    <View style={styles.screenHeader}>
      <View style={styles.headerBrand}>
        <Image source={EKUSA_LOGO} style={styles.headerLogo} resizeMode="contain" accessibilityLabel="EKUSA logo" />
        <View>
          <Text style={styles.brandText}>EKUSA</Text>
          {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
        </View>
      </View>
      {notification ? (
        <View style={styles.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unreadCount ? `${unreadCount} unread messages` : 'Messages'}
            onPress={onMessagesPress}
            style={styles.iconButton}
          >
            <MaterialCommunityIcons name="message-text-outline" size={21} color={colors.text} />
            {unreadCount > 0 ? (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
              </View>
            ) : null}
          </Pressable>
          <Avatar size={42} name={title} />
        </View>
      ) : null}
    </View>
  );
}

function SectionHeader({ title, action }: { title: string; action?: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? <Pressable><Text style={styles.sectionAction}>{action} ›</Text></Pressable> : null}
    </View>
  );
}

function HomeScreen({
  setTab,
  displayName,
  unreadCount,
}: {
  setTab: (tab: Tab) => void;
  displayName: string;
  unreadCount: number;
}) {
  const [home, setHome] = useState<any>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    api.request<any>('/home')
      .then(setHome)
      .catch(issue => setLoadError(issue instanceof Error ? issue.message : 'Unable to load the home feed.'));
  }, []);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <ScreenHeader
        title={displayName}
        subtitle={`Welcome, ${displayName}`}
        notification
        unreadCount={unreadCount}
        onMessagesPress={() => setTab('Messages')}
      />
      <View style={styles.welcomeCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.welcomeEyebrow}>EKUSA COMMUNITY</Text>
          <Text style={styles.welcomeTitle}>Growing Into{'\n'}Greatness as a Team.</Text>
          <Text style={styles.welcomeCaption}>Your campus community, all in one place.</Text>
        </View>
        <Image source={EKUSA_LOGO} style={styles.welcomeLogo} resizeMode="contain" accessibilityLabel="EKUSA logo" />
      </View>

      {loadError ? <Text accessibilityRole="alert" style={styles.inlineError}>{loadError}</Text> : null}
      <SectionHeader title="Announcements" action="View all" />
      {home?.announcements?.length ? home.announcements.map((a: any) => {
        const imageUri = resolveApiAssetUrl(a.imageUrl);
        return (
          <Pressable key={a.id} style={styles.announcementCard} onPress={() => setTab('Messages')}>
            <View style={styles.announcementRail} />
            <View style={styles.announcementContent}>
              {imageUri ? <Image source={{ uri: imageUri }} style={styles.announcementImage} resizeMode="cover" /> : null}
              <View style={styles.inline}>
                <Text style={styles.officialBadge}>EKUSA OFFICIAL</Text>
                <Text style={styles.cardMeta}>{a.publishedAt ? new Date(a.publishedAt).toLocaleDateString() : ''}</Text>
              </View>
              <Text style={styles.cardTitle}>{a.title}</Text>
              <Text numberOfLines={2} style={styles.cardBody}>{a.body}</Text>
            </View>
          </Pressable>
        );
      }) : <View style={styles.emptyCard}><Text style={styles.emptyText}>No announcements yet</Text></View>}

      <SectionHeader title="Upcoming events" action="See all" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalList}>
        {(home?.events || []).map((event: any) => (
          <Pressable key={event.id} style={styles.eventCard} onPress={() => setTab('Events')}>
            <View style={styles.eventPoster}><Text style={styles.eventPosterText}>{event.title[0]}</Text></View>
            <View style={styles.eventInfo}>
              <Text style={styles.eventDate}>{event.startsAt ? new Date(event.startsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : 'TBA'}</Text>
              <Text numberOfLines={1} style={styles.cardTitle}>{event.title}</Text>
              <Text numberOfLines={1} style={styles.cardMeta}>⌖ {event.venue || 'Venue TBA'}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>

      <SectionHeader title="Quick actions" />
      <View style={styles.quickGrid}>
        {[
          ['◫', 'Forum', 'Messages'],
          ['◷', 'Events', 'Events'],
          ['✦', 'Discover', 'Connect'],
          ['＋', 'New chat', 'Messages'],
        ].map(([icon, label, tab]) => (
          <Pressable key={label} style={styles.quickAction} onPress={() => setTab(tab as Tab)}>
            <View style={styles.quickIcon}><Text style={{ color: colors.deep, fontSize: 20 }}>{icon}</Text></View>
            <Text style={styles.quickLabel}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

type ConversationPerson = {
  id: string;
  username: string;
  profile: { displayName: string; course: string | null; academicYear: string | null; avatarUrl: string | null } | null;
};

type ConversationItem = {
  id: string;
  participants: ConversationPerson[];
  lastMessage: { text: string; createdAt: string } | null;
  unreadCount: number;
};

type ThreadMessage = {
  id: string;
  senderId: string;
  text: string;
  createdAt: string;
  sender?: { id: string; username: string; profile: { displayName: string } | null };
};

function MessagesScreen({
  currentUserId,
  onUnreadCountChange,
}: {
  currentUserId: string;
  onUnreadCountChange: React.Dispatch<React.SetStateAction<number>>;
}) {
  const [inner, setInner] = useState<'Inbox' | 'Forum' | 'Announcements'>('Inbox');
  const [search, setSearch] = useState('');
  const [messages, setMessages] = useState<ConversationItem[]>([]);
  const [loadError, setLoadError] = useState('');
  const [loadingInbox, setLoadingInbox] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [people, setPeople] = useState<ConversationPerson[]>([]);
  const [peopleSearch, setPeopleSearch] = useState('');
  const [loadingPeople, setLoadingPeople] = useState(false);
  const [startingWith, setStartingWith] = useState('');
  const [pickerError, setPickerError] = useState('');
  const [thread, setThread] = useState<{ id: string; person: ConversationPerson } | null>(null);
  const [threadMessages, setThreadMessages] = useState<ThreadMessage[]>([]);
  const [threadText, setThreadText] = useState('');
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [threadSettingsOpen, setThreadSettingsOpen] = useState(false);
  const [threadAppearance, setThreadAppearance] = useState<ChatAppearance>(DEFAULT_CHAT_APPEARANCE);
  const [appearanceBusy, setAppearanceBusy] = useState(false);
  const [appearanceError, setAppearanceError] = useState('');
  const peopleRequestId = useRef(0);

  async function loadInbox() {
    setLoadError('');
    setLoadingInbox(true);
    try {
      const rows = await api.request<ConversationItem[]>('/conversations');
      setMessages(rows);
      onUnreadCountChange(rows.reduce((total, conversation) => total + conversation.unreadCount, 0));
    } catch (issue) {
      setLoadError(issue instanceof Error ? issue.message : 'Unable to load conversations.');
    } finally {
      setLoadingInbox(false);
    }
  }

  useEffect(() => { void loadInbox(); }, []);

  async function loadPeople(query = '') {
    const requestId = ++peopleRequestId.current;
    setLoadingPeople(true);
    setPickerError('');
    try {
      const suffix = query.trim() ? `?search=${encodeURIComponent(query.trim())}` : '';
      const rows = await api.request<ConversationPerson[]>(`/conversation-recipients${suffix}`);
      if (requestId === peopleRequestId.current) setPeople(rows);
    } catch (issue) {
      if (requestId === peopleRequestId.current) {
        setPickerError(issue instanceof Error ? issue.message : 'Unable to load available students.');
      }
    } finally {
      if (requestId === peopleRequestId.current) setLoadingPeople(false);
    }
  }

  async function showPeoplePicker() {
    setPeopleSearch('');
    setPickerOpen(true);
    await loadPeople();
  }

  async function openThread(person: ConversationPerson) {
    setStartingWith(person.id);
    setPickerError('');
    try {
      const conversation = await api.request<{ id: string }>('/conversations', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: person.id }),
      });
      let appearance = DEFAULT_CHAT_APPEARANCE;
      let appearanceLoadError = '';
      try {
        appearance = await readChatAppearance(currentUserId, conversation.id);
      } catch (issue) {
        appearanceLoadError = issue instanceof Error ? issue.message : 'Unable to load this chat appearance.';
      }
      setPickerOpen(false);
      setThread({ id: conversation.id, person });
      setThreadSettingsOpen(false);
      setThreadAppearance(appearance);
      setAppearanceError(appearanceLoadError);
      setThreadError('');
      setThreadMessages(await api.request<ThreadMessage[]>(`/conversations/${conversation.id}/messages`));
      await api.request(`/conversations/${conversation.id}/read`, { method: 'POST' });
      await loadInbox();
    } catch (issue) {
      setPickerError(issue instanceof Error ? issue.message : 'Unable to start this conversation.');
    } finally {
      setStartingWith('');
    }
  }

  async function updateThreadAppearance(update: Partial<ChatAppearance>) {
    if (!thread || appearanceBusy) return;
    const updated = { ...threadAppearance, ...update };
    setAppearanceBusy(true);
    setAppearanceError('');
    try {
      await writeChatAppearance(currentUserId, thread.id, updated);
      setThreadAppearance(updated);
    } catch (issue) {
      setAppearanceError(issue instanceof Error ? issue.message : 'Unable to save this chat appearance.');
    } finally {
      setAppearanceBusy(false);
    }
  }

  async function chooseThreadWallpaper() {
    if (!thread || appearanceBusy) return;
    setAppearanceBusy(true);
    setAppearanceError('');
    let savedUri: string | null = null;
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          throw new Error('Allow photo access to choose a chat wallpaper. Your photo is saved only on this device.');
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        base64: Platform.OS === 'web',
      });
      if (result.canceled) return;
      savedUri = await saveWallpaper(currentUserId, thread.id, result.assets[0]);
      const previousWallpaperUri = threadAppearance.wallpaperUri;
      const updated = { ...threadAppearance, wallpaperStyle: 'photo' as const, wallpaperUri: savedUri };
      await writeChatAppearance(currentUserId, thread.id, updated);
      setThreadAppearance(updated);
      savedUri = null;
      try {
        deleteSavedWallpaper(previousWallpaperUri);
      } catch {
        setAppearanceError('Wallpaper saved, but the previous wallpaper could not be removed from this device.');
      }
    } catch (issue) {
      let message = issue instanceof Error ? issue.message : 'Unable to save the selected wallpaper.';
      try {
        deleteSavedWallpaper(savedUri);
      } catch {
        message += ' The temporary image file could not be removed.';
      }
      setAppearanceError(message);
    } finally {
      setAppearanceBusy(false);
    }
  }

  async function updateThreadWallpaperStyle(wallpaperStyle: ChatWallpaperStyle) {
    if (!thread || appearanceBusy || wallpaperStyle === 'photo') return;
    setAppearanceBusy(true);
    setAppearanceError('');
    try {
      await writeChatAppearance(currentUserId, thread.id, { ...threadAppearance, wallpaperStyle, wallpaperUri: null });
      const previousWallpaperUri = threadAppearance.wallpaperUri;
      setThreadAppearance(current => ({ ...current, wallpaperStyle, wallpaperUri: null }));
      try {
        deleteSavedWallpaper(previousWallpaperUri);
      } catch {
        setAppearanceError('Wallpaper changed, but its saved photo could not be deleted from this device.');
      }
    } catch (issue) {
      setAppearanceError(issue instanceof Error ? issue.message : 'Unable to save this wallpaper choice.');
    } finally {
      setAppearanceBusy(false);
    }
  }

  async function sendThreadMessage() {
    const text = threadText.trim();
    if (!thread || !text || threadBusy) return;
    setThreadBusy(true);
    setThreadError('');
    try {
      const sent = await api.request<ThreadMessage>('/messages', {
        method: 'POST',
        body: JSON.stringify({ conversationId: thread.id, text }),
      });
      const updatedMessages = [...threadMessages, sent];
      setThreadMessages(updatedMessages);
      await api.persistResponse(`/conversations/${thread.id}/messages`, updatedMessages);
      setThreadText('');
      await loadInbox();
    } catch (issue) {
      setThreadError(issue instanceof Error ? issue.message : 'Unable to send your message.');
    } finally {
      setThreadBusy(false);
    }
  }

  function displayPerson(person: ConversationPerson) {
    return person.profile?.displayName || person.username;
  }

  function otherParticipant(conversation: ConversationItem) {
    return conversation.participants.find(person => person.id !== currentUserId) || conversation.participants[0];
  }

  const visibleConversations = messages.filter(conversation => {
    const person = otherParticipant(conversation);
    const name = person ? `${displayPerson(person)} ${person.username}` : '';
    return name.toLowerCase().includes(search.trim().toLowerCase());
  });
  const inboxUnreadCount = messages.reduce((total, conversation) => total + conversation.unreadCount, 0);
  const activeChatTheme = chatThemes[threadAppearance.theme];
  const bubbleShape = bubbleShapeFor(threadAppearance.bubbleStyle);
  const activeWallpaperOption = chatWallpaperOptions.find(option => option.id === threadAppearance.wallpaperStyle);
  const activeWallpaperSource = threadAppearance.wallpaperStyle === 'photo'
    ? threadAppearance.wallpaperUri ? { uri: threadAppearance.wallpaperUri } : null
    : activeWallpaperOption?.source ?? null;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Messages" subtitle="Stay connected" />
      <View style={styles.segment}>
        {(['Inbox', 'Forum', 'Announcements'] as const).map(item => (
          <Pressable key={item} style={[styles.segmentItem, inner === item && styles.segmentActive]} onPress={() => setInner(item)}>
            <View style={styles.segmentLabelRow}>
              <Text style={[styles.segmentText, inner === item && styles.segmentTextActive]}>{item}</Text>
              {item === 'Inbox' && inboxUnreadCount > 0 ? (
                <View style={styles.segmentUnreadBadge}>
                  <Text style={styles.segmentUnreadBadgeText}>
                    {inboxUnreadCount > 99 ? '99+' : inboxUnreadCount}
                  </Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        ))}
      </View>
      {inner === 'Inbox' ? (
        <>
          <View style={styles.searchBox}><Text style={styles.searchIcon}>⌕</Text><TextInput value={search} onChangeText={setSearch} placeholder="Search conversations" placeholderTextColor={colors.muted} style={styles.searchInput} /></View>
          {loadError ? <Text accessibilityRole="alert" style={styles.inlineError}>{loadError}</Text> : null}
          <ScrollView contentContainerStyle={[styles.listContent, styles.inboxListContent]}>
            {loadingInbox ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
            {!loadingInbox && visibleConversations.length ? visibleConversations.map(conversation => {
              const person = otherParticipant(conversation);
              if (!person) return null;
              return (
                <Pressable key={conversation.id} style={styles.conversationRow} onPress={() => void openThread(person)}>
                  <View style={styles.conversationAvatar}>
                    <Avatar name={displayPerson(person)} size={50} uri={person.profile?.avatarUrl} />
                    {conversation.unreadCount > 0 ? (
                      <View style={styles.avatarUnreadBadge}>
                        <Text style={styles.avatarUnreadBadgeText}>{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.rowTitle}>{displayPerson(person)}</Text>
                      <Text style={styles.cardMeta}>{conversation.lastMessage ? new Date(conversation.lastMessage.createdAt).toLocaleDateString() : ''}</Text>
                    </View>
                    <Text numberOfLines={1} style={styles.cardBody}>{conversation.lastMessage?.text || 'Start a conversation'}</Text>
                  </View>
                </Pressable>
              );
            }) : null}
            {!loadingInbox && !visibleConversations.length && !loadError ? (
              <View style={styles.emptyState}>
                <View style={styles.emptyIcon}><Text style={{ fontSize: 30 }}>◫</Text></View>
                <Text style={styles.emptyTitle}>{search ? 'No matching conversations' : 'No conversations yet'}</Text>
                <Text style={styles.emptySubtitle}>{search ? 'Try another name or username.' : 'Tap the button below to message a student.'}</Text>
              </View>
            ) : null}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start a conversation"
            onPress={() => void showPeoplePicker()}
            style={styles.newConversationButton}
          >
            <Text style={styles.newConversationIcon}>＋</Text>
            <Text style={styles.newConversationLabel}>New message</Text>
          </Pressable>
        </>
      ) : inner === 'Forum' ? (
        <ForumSection />
      ) : <AnnouncementsSection />}
      <Modal visible={pickerOpen} animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <SafeAreaView style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>New conversation</Text>
              <Text style={styles.modalSubtitle}>Choose an EKUSA student to message</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setPickerOpen(false)} style={styles.modalClose}>
              <Text style={styles.modalCloseText}>×</Text>
            </Pressable>
          </View>
          <View style={styles.searchBox}>
            <Text style={styles.searchIcon}>⌕</Text>
            <TextInput
              value={peopleSearch}
              onChangeText={value => {
                setPeopleSearch(value);
                void loadPeople(value);
              }}
              placeholder="Search name, username or course"
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
              autoCapitalize="none"
            />
          </View>
          {pickerError ? <Text accessibilityRole="alert" style={styles.inlineError}>{pickerError}</Text> : null}
          {loadingPeople ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
          <ScrollView contentContainerStyle={styles.listContent}>
            {!loadingPeople && people.map(person => (
              <Pressable
                key={person.id}
                accessibilityRole="button"
                disabled={Boolean(startingWith)}
                onPress={() => void openThread(person)}
                style={styles.conversationRow}
              >
                <Avatar name={displayPerson(person)} size={48} uri={person.profile?.avatarUrl} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.rowTitle}>{displayPerson(person)}</Text>
                  <Text style={styles.cardMeta}>
                    {[person.profile?.course, person.profile?.academicYear, `@${person.username}`].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                {startingWith === person.id
                  ? <ActivityIndicator color={colors.deep} />
                  : <Text style={styles.chevron}>›</Text>}
              </Pressable>
            ))}
            {!loadingPeople && !people.length && !pickerError ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>No students found</Text>
                <Text style={styles.emptySubtitle}>Try a different search.</Text>
              </View>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <Modal visible={Boolean(thread)} animationType="slide" onRequestClose={() => setThread(null)}>
        <SafeAreaView style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View style={styles.threadHeading}>
              <Avatar name={thread ? displayPerson(thread.person) : 'E'} size={42} uri={thread?.person.profile?.avatarUrl} />
              <View style={styles.threadHeadingText}>
                <Text style={styles.modalTitle}>{thread ? displayPerson(thread.person) : ''}</Text>
                <Text style={styles.modalSubtitle}>@{thread?.person.username}</Text>
              </View>
            </View>
            <View style={styles.threadHeaderActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={threadSettingsOpen ? 'Close chat appearance settings' : 'Customize chat appearance'}
                onPress={() => {
                  setThreadSettingsOpen(open => !open);
                  setAppearanceError('');
                }}
                style={styles.modalClose}
              >
                <MaterialCommunityIcons name={threadSettingsOpen ? 'check' : 'palette-outline'} size={21} color={colors.deep} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Close conversation" onPress={() => setThread(null)} style={styles.modalClose}>
                <Text style={styles.modalCloseText}>×</Text>
              </Pressable>
            </View>
          </View>
          {threadSettingsOpen ? (
            <ScrollView contentContainerStyle={styles.appearancePanel}>
              <Text style={styles.appearanceTitle}>Chat appearance</Text>
              <Text style={styles.appearanceDescription}>These choices apply only to this conversation and stay on this device.</Text>
              {appearanceError ? <Text accessibilityRole="alert" style={styles.inlineError}>{appearanceError}</Text> : null}
              <Text style={styles.appearanceSectionTitle}>Bubble style</Text>
              {bubbleStyles.map(option => (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: threadAppearance.bubbleStyle === option.id, disabled: appearanceBusy }}
                  disabled={appearanceBusy}
                  onPress={() => void updateThreadAppearance({ bubbleStyle: option.id })}
                  style={[styles.bubbleStyleOption, threadAppearance.bubbleStyle === option.id && styles.appearanceOptionSelected]}
                >
                  <View style={[styles.bubbleStylePreview, bubbleShapeFor(option.id), { backgroundColor: activeChatTheme.outgoing }]} />
                  <View style={styles.appearanceOptionText}>
                    <Text style={styles.appearanceOptionTitle}>{option.label}</Text>
                    <Text style={styles.appearanceOptionDescription}>{option.description}</Text>
                  </View>
                  {threadAppearance.bubbleStyle === option.id ? <MaterialCommunityIcons name="check-circle" size={20} color={colors.deep} /> : null}
                </Pressable>
              ))}
              <Text style={styles.appearanceSectionTitle}>Chat theme</Text>
              <View style={styles.chatThemeGrid}>
                {(Object.keys(chatThemes) as ChatTheme[]).map(theme => (
                  <Pressable
                    key={theme}
                    accessibilityRole="button"
                    accessibilityLabel={`${chatThemes[theme].label} theme`}
                    accessibilityState={{ selected: threadAppearance.theme === theme, disabled: appearanceBusy }}
                    disabled={appearanceBusy}
                    onPress={() => void updateThreadAppearance({ theme })}
                    style={[styles.chatThemeOption, threadAppearance.theme === theme && styles.appearanceOptionSelected]}
                  >
                    <View style={styles.chatThemeSwatches}>
                      <View style={[styles.chatThemeSwatch, { backgroundColor: chatThemes[theme].outgoing }]} />
                      <View style={[styles.chatThemeSwatch, styles.chatThemeIncomingSwatch, { backgroundColor: chatThemes[theme].incoming }]} />
                    </View>
                    <Text style={styles.appearanceOptionTitle}>{chatThemes[theme].label}</Text>
                    {threadAppearance.theme === theme ? <MaterialCommunityIcons name="check-circle" size={17} color={colors.deep} /> : null}
                  </Pressable>
                ))}
              </View>
              <Text style={styles.appearanceSectionTitle}>Default wallpapers</Text>
              <Text style={styles.appearanceDescription}>New chats start with the pastel pattern. Choose either built-in style, or turn the wallpaper off for this chat.</Text>
              <View style={styles.wallpaperGrid}>
                {chatWallpaperOptions.map(option => (
                  <Pressable
                    key={option.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: threadAppearance.wallpaperStyle === option.id, disabled: appearanceBusy }}
                    disabled={appearanceBusy}
                    onPress={() => void updateThreadWallpaperStyle(option.id)}
                    style={[styles.wallpaperOption, threadAppearance.wallpaperStyle === option.id && styles.appearanceOptionSelected]}
                  >
                    {option.source ? (
                      <Image source={option.source} style={styles.wallpaperPreview} resizeMode="cover" />
                    ) : (
                      <View style={styles.noWallpaperPreview}>
                        <MaterialCommunityIcons name="image-off-outline" size={24} color={colors.muted} />
                      </View>
                    )}
                    <View style={styles.wallpaperOptionFooter}>
                      <Text style={styles.appearanceOptionTitle}>{option.label}</Text>
                      {threadAppearance.wallpaperStyle === option.id ? <MaterialCommunityIcons name="check-circle" size={18} color={colors.deep} /> : null}
                    </View>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.appearanceSectionTitle}>Your own wallpaper</Text>
              <Text style={styles.appearanceDescription}>Optional. A selected photo is saved in this app on your device and is not uploaded.</Text>
              <View style={styles.wallpaperActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={appearanceBusy}
                  onPress={() => void chooseThreadWallpaper()}
                  style={[styles.wallpaperButton, appearanceBusy && styles.buttonDisabled]}
                >
                  <MaterialCommunityIcons name="image-plus-outline" size={19} color={colors.deep} />
                  <Text style={styles.wallpaperButtonText}>{appearanceBusy ? 'Saving…' : threadAppearance.wallpaperStyle === 'photo' ? 'Change photo' : 'Choose photo'}</Text>
                </Pressable>
              </View>
            </ScrollView>
          ) : (
            <>
              {threadError ? <Text accessibilityRole="alert" style={styles.inlineError}>{threadError}</Text> : null}
              <View style={[styles.threadCanvas, { backgroundColor: activeChatTheme.canvas }]}>
                {activeWallpaperSource ? (
                  <Image source={activeWallpaperSource} style={[StyleSheet.absoluteFill, styles.threadWallpaperImage]} resizeMode="cover" />
                ) : null}
                {activeWallpaperSource ? <View pointerEvents="none" style={styles.wallpaperScrim} /> : null}
                <ScrollView contentContainerStyle={styles.threadMessages}>
                  {threadMessages.length ? [...threadMessages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(message => {
                    const mine = message.senderId === currentUserId;
                    return (
                      <View
                        key={message.id}
                        style={[
                          styles.messageBubble,
                          bubbleShape,
                          mine
                            ? { alignSelf: 'flex-end', backgroundColor: activeChatTheme.outgoing }
                            : { alignSelf: 'flex-start', backgroundColor: activeChatTheme.incoming, borderWidth: 1, borderColor: activeChatTheme.incomingBorder },
                          threadAppearance.bubbleStyle === 'sharp' && mine ? { borderColor: 'rgba(255,255,255,0.65)', borderWidth: 1 } : null,
                        ]}
                      >
                        <Text style={[styles.messageText, { color: mine ? activeChatTheme.outgoingText : activeChatTheme.incomingText }]}>{message.text}</Text>
                        <Text style={[styles.messageTime, { color: mine ? '#EAF8FF' : colors.muted }]}>
                          {new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                        </Text>
                      </View>
                    );
                  }) : (
                    <View style={styles.emptyState}>
                      <Text style={styles.emptyTitle}>Say hello</Text>
                      <Text style={styles.emptySubtitle}>Your conversation starts with your first message.</Text>
                    </View>
                  )}
                </ScrollView>
              </View>
              <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <View style={styles.threadComposerDock}>
                  <View style={styles.threadComposerPill}>
                    <MaterialCommunityIcons name="emoticon-outline" size={23} color="#C6D0D5" accessibilityElementsHidden importantForAccessibility="no" />
                    <TextInput
                      value={threadText}
                      onChangeText={setThreadText}
                      placeholder="Write a message…"
                      placeholderTextColor="#AAB6BA"
                      style={styles.threadComposerInput}
                      multiline
                      maxLength={4000}
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Send message"
                    disabled={threadBusy || !threadText.trim()}
                    onPress={() => void sendThreadMessage()}
                    style={[styles.threadSendButton, (threadBusy || !threadText.trim()) && styles.threadSendButtonDisabled]}
                  >
                    {threadBusy
                      ? <ActivityIndicator color="#172126" />
                      : <MaterialCommunityIcons name="send" size={23} color="#172126" />}
                  </Pressable>
                </View>
              </KeyboardAvoidingView>
            </>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

type AnnouncementItem = {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  publishedAt: string | null;
};

function AnnouncementsSection() {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadAnnouncements() {
    setError('');
    setLoading(true);
    try {
      setAnnouncements(await api.request<AnnouncementItem[]>('/announcements'));
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadAnnouncements(); }, []);

  return (
    <ScrollView contentContainerStyle={styles.listContent}>
      {error ? (
        <View>
          <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text>
          <Pressable onPress={() => void loadAnnouncements()} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
      {loading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
      {!loading && announcements.map(announcement => {
        const imageUri = resolveApiAssetUrl(announcement.imageUrl);
        return (
          <View key={announcement.id} style={styles.announcementCard}>
            <View style={styles.announcementRail} />
            <View style={styles.announcementContent}>
              {imageUri ? <Image source={{ uri: imageUri }} style={styles.announcementImage} resizeMode="cover" /> : null}
              <View style={styles.inline}>
                <Text style={styles.officialBadge}>EKUSA OFFICIAL</Text>
                <Text style={styles.cardMeta}>
                  {announcement.publishedAt ? new Date(announcement.publishedAt).toLocaleDateString() : ''}
                </Text>
              </View>
              <Text style={styles.cardTitle}>{announcement.title}</Text>
              <Text style={styles.cardBody}>{announcement.body}</Text>
            </View>
          </View>
        );
      })}
      {!loading && !error && !announcements.length ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}><Text style={{ fontSize: 30 }}>♢</Text></View>
          <Text style={styles.emptyTitle}>No announcements yet</Text>
          <Text style={styles.emptySubtitle}>Official EKUSA updates will appear here.</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

type ForumAuthor = {
  id: string;
  username: string;
  profile: { displayName: string | null; avatarUrl: string | null } | null;
};

type ForumPostItem = {
  id: string;
  title: string;
  body: string;
  category: string;
  createdAt: string;
  author: ForumAuthor;
  _count: { comments: number; reactions: number };
  reactions: { id: string }[];
};

type ForumCommentItem = {
  id: string;
  body: string;
  createdAt: string;
  author: ForumAuthor;
};

const forumCategories = ['All', 'General', 'Academic', 'Events', 'Opportunities'] as const;

function ForumSection() {
  const [posts, setPosts] = useState<ForumPostItem[]>([]);
  const [category, setCategory] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postCategory, setPostCategory] = useState<string>('General');
  const [publishing, setPublishing] = useState(false);
  const [formError, setFormError] = useState('');
  const [activePost, setActivePost] = useState<ForumPostItem | null>(null);
  const [comments, setComments] = useState<ForumCommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState('');
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const [reactionBusy, setReactionBusy] = useState<Set<string>>(new Set());

  async function loadPosts(selectedCategory = category) {
    setLoadError('');
    setLoading(true);
    try {
      const suffix = selectedCategory === 'All' ? '' : `?category=${encodeURIComponent(selectedCategory)}`;
      setPosts(await api.request<ForumPostItem[]>(`/forum/posts${suffix}`));
    } catch (issue) {
      setLoadError(issue instanceof Error ? issue.message : 'Unable to load forum discussions.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadPosts(category); }, [category]);

  async function publishPost() {
    setFormError('');
    const title = postTitle.trim();
    const body = postBody.trim();
    if (title.length < 3) {
      setFormError('Add a title with at least 3 characters.');
      return;
    }
    if (!body) {
      setFormError('Write something before publishing.');
      return;
    }
    setPublishing(true);
    try {
      await api.request<ForumPostItem>('/forum/posts', {
        method: 'POST',
        body: JSON.stringify({ title, body, category: postCategory }),
      });
      setPostTitle('');
      setPostBody('');
      setPostCategory('General');
      setCreateOpen(false);
      if (category !== 'All' && category !== postCategory) setCategory('All');
      else await loadPosts(category);
    } catch (issue) {
      setFormError(issue instanceof Error ? issue.message : 'Unable to publish your discussion.');
    } finally {
      setPublishing(false);
    }
  }

  async function openPost(post: ForumPostItem) {
    setActivePost(post);
    setComments([]);
    setCommentsError('');
    setCommentsLoading(true);
    try {
      setComments(await api.request<ForumCommentItem[]>(`/forum/posts/${post.id}/comments`));
    } catch (issue) {
      setCommentsError(issue instanceof Error ? issue.message : 'Unable to load replies.');
    } finally {
      setCommentsLoading(false);
    }
  }

  async function submitComment() {
    const body = commentText.trim();
    if (!activePost || !body || sendingComment) return;
    setSendingComment(true);
    setCommentsError('');
    try {
      const comment = await api.request<ForumCommentItem>(`/forum/posts/${activePost.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
      setComments(current => [...current, comment]);
      setCommentText('');
      setActivePost(current => current ? {
        ...current,
        _count: { ...current._count, comments: current._count.comments + 1 },
      } : current);
      await loadPosts(category);
    } catch (issue) {
      setCommentsError(issue instanceof Error ? issue.message : 'Unable to add your reply.');
    } finally {
      setSendingComment(false);
    }
  }

  async function toggleLike(post: ForumPostItem) {
    if (reactionBusy.has(post.id)) return;
    setReactionBusy(current => new Set(current).add(post.id));
    setLoadError('');
    try {
      const result = await api.request<{ liked: boolean }>(`/forum/posts/${post.id}/reaction`, { method: 'POST' });
      setPosts(current => current.map(item => item.id === post.id ? {
        ...item,
        reactions: result.liked ? [{ id: 'current-user' }] : [],
        _count: { ...item._count, reactions: Math.max(0, item._count.reactions + (result.liked ? 1 : -1)) },
      } : item));
      setActivePost(current => current?.id === post.id ? {
        ...current,
        reactions: result.liked ? [{ id: 'current-user' }] : [],
        _count: { ...current._count, reactions: Math.max(0, current._count.reactions + (result.liked ? 1 : -1)) },
      } : current);
    } catch (issue) {
      setLoadError(issue instanceof Error ? issue.message : 'Unable to update your reaction.');
    } finally {
      setReactionBusy(current => {
        const next = new Set(current);
        next.delete(post.id);
        return next;
      });
    }
  }

  function displayAuthor(author: ForumAuthor) {
    return author.profile?.displayName || author.username;
  }

  return (
    <View style={styles.forumContainer}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.forumFilters}>
        {forumCategories.map(item => (
          <Pressable key={item} onPress={() => setCategory(item)} style={[styles.filterChip, category === item && styles.filterChipActive]}>
            <Text style={[styles.filterText, category === item && styles.filterTextActive]}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={styles.forumList}>
        <Pressable accessibilityRole="button" onPress={() => { setFormError(''); setCreateOpen(true); }} style={styles.createPost}>
          <Text style={styles.createPostPrompt}>Start a discussion…</Text>
          <View style={styles.postButton}><Text style={{ color: colors.white, fontWeight: '800' }}>＋ Post</Text></View>
        </Pressable>
        {loadError ? (
          <View>
            <Text accessibilityRole="alert" style={styles.inlineError}>{loadError}</Text>
            <Pressable onPress={() => void loadPosts()} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Try again</Text></Pressable>
          </View>
        ) : null}
        {loading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
        {!loading && !loadError && posts.map(post => {
          const liked = post.reactions.length > 0;
          return (
            <View key={post.id} style={styles.forumPostCard}>
              <View style={styles.forumPostHeader}>
                <Avatar name={displayAuthor(post.author)} size={40} uri={post.author.profile?.avatarUrl} />
                <View style={styles.forumAuthorInfo}>
                  <Text style={styles.rowTitle}>{displayAuthor(post.author)}</Text>
                  <Text style={styles.cardMeta}>@{post.author.username} · {new Date(post.createdAt).toLocaleDateString()}</Text>
                </View>
                <View style={styles.forumCategory}><Text style={styles.forumCategoryText}>{post.category || 'General'}</Text></View>
              </View>
              <Text style={styles.forumPostTitle}>{post.title}</Text>
              <Text style={styles.forumPostBody}>{post.body}</Text>
              <View style={styles.forumActions}>
                <Pressable accessibilityRole="button" accessibilityLabel={liked ? 'Unlike post' : 'Like post'} disabled={reactionBusy.has(post.id)} onPress={() => void toggleLike(post)} style={styles.forumAction}>
                  <Text style={[styles.forumActionText, liked && styles.forumActionLiked]}>{liked ? '♥' : '♡'} {post._count.reactions}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => void openPost(post)} style={styles.forumAction}>
                  <Text style={styles.forumActionText}>◌ {post._count.comments} replies</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
        {!loading && !loadError && posts.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}><Text style={{ fontSize: 30 }}>◫</Text></View>
            <Text style={styles.emptyTitle}>No discussions yet</Text>
            <Text style={styles.emptySubtitle}>Be the first to share something with EKUSA.</Text>
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={createOpen} animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <SafeAreaView style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View><Text style={styles.modalTitle}>Start a discussion</Text><Text style={styles.modalSubtitle}>Share a question, idea or update</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setCreateOpen(false)} style={styles.modalClose}><Text style={styles.modalCloseText}>×</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.forumForm}>
            {formError ? <Text accessibilityRole="alert" style={styles.inlineError}>{formError}</Text> : null}
            <Text style={styles.formLabel}>Category</Text>
            <View style={styles.forumCategoryOptions}>
              {forumCategories.slice(1).map(item => (
                <Pressable key={item} onPress={() => setPostCategory(item)} style={[styles.filterChip, postCategory === item && styles.filterChipActive]}>
                  <Text style={[styles.filterText, postCategory === item && styles.filterTextActive]}>{item}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput value={postTitle} onChangeText={setPostTitle} placeholder="Discussion title" placeholderTextColor={colors.muted} maxLength={120} style={styles.forumInput} />
            <TextInput value={postBody} onChangeText={setPostBody} placeholder="What would you like to discuss?" placeholderTextColor={colors.muted} maxLength={4000} multiline textAlignVertical="top" style={[styles.forumInput, styles.forumBodyInput]} />
            <Pressable accessibilityRole="button" disabled={publishing} onPress={() => void publishPost()} style={[styles.authSubmit, publishing && styles.buttonDisabled]}>
              {publishing ? <ActivityIndicator color={colors.white} /> : <Text style={styles.authSubmitText}>Publish discussion</Text>}
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal visible={Boolean(activePost)} animationType="slide" onRequestClose={() => setActivePost(null)}>
        <SafeAreaView style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View><Text style={styles.modalTitle}>Discussion</Text><Text style={styles.modalSubtitle}>Replies from the EKUSA community</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close discussion" onPress={() => setActivePost(null)} style={styles.modalClose}><Text style={styles.modalCloseText}>×</Text></Pressable>
          </View>
          {activePost ? (
            <ScrollView contentContainerStyle={styles.forumList}>
              <View style={styles.forumPostCard}>
                <View style={styles.forumPostHeader}>
                  <Avatar name={displayAuthor(activePost.author)} size={40} uri={activePost.author.profile?.avatarUrl} />
                  <View style={styles.forumAuthorInfo}>
                    <Text style={styles.rowTitle}>{displayAuthor(activePost.author)}</Text>
                    <Text style={styles.cardMeta}>@{activePost.author.username} · {new Date(activePost.createdAt).toLocaleDateString()}</Text>
                  </View>
                </View>
                <Text style={styles.forumPostTitle}>{activePost.title}</Text>
                <Text style={styles.forumPostBody}>{activePost.body}</Text>
              </View>
              <Text style={styles.sectionTitle}>Replies ({activePost._count.comments})</Text>
              {commentsError ? <Text accessibilityRole="alert" style={styles.inlineError}>{commentsError}</Text> : null}
              {commentsLoading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
              {!commentsLoading && comments.map(comment => (
                <View key={comment.id} style={styles.forumComment}>
                  <View style={styles.forumCommentHeader}>
                    <Text style={styles.rowTitle}>{displayAuthor(comment.author)}</Text>
                    <Text style={styles.cardMeta}>{new Date(comment.createdAt).toLocaleDateString()}</Text>
                  </View>
                  <Text style={styles.forumPostBody}>{comment.body}</Text>
                </View>
              ))}
              {!commentsLoading && !comments.length && !commentsError ? <Text style={styles.emptyText}>No replies yet. Start the conversation.</Text> : null}
            </ScrollView>
          ) : null}
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.messageComposer}>
              <TextInput value={commentText} onChangeText={setCommentText} placeholder="Write a reply…" placeholderTextColor={colors.muted} style={styles.composerInput} multiline maxLength={2000} />
              <Pressable accessibilityRole="button" accessibilityLabel="Send reply" disabled={sendingComment || !commentText.trim()} onPress={() => void submitComment()} style={[styles.sendButton, (sendingComment || !commentText.trim()) && styles.buttonDisabled]}>
                {sendingComment ? <ActivityIndicator color={colors.white} /> : <Text style={styles.sendButtonText}>➤</Text>}
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

type EventItem = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  venue: string | null;
};

type EventFilter = 'Upcoming' | 'Happening soon' | 'Past';
const HAPPENING_SOON_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function EventsScreen() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [filter, setFilter] = useState<EventFilter>('Upcoming');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());

  async function loadEvents() {
    setLoadError('');
    setLoading(true);
    try {
      setEvents(await api.request<EventItem[]>('/events'));
    } catch (issue) {
      setLoadError(issue instanceof Error ? issue.message : 'Unable to load events.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadEvents(); }, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const visibleEvents = events
    .filter(event => {
      const start = new Date(event.startsAt).getTime();
      const end = event.endsAt ? new Date(event.endsAt).getTime() : start;
      if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
      if (filter === 'Past') return end < now;
      if (filter === 'Happening soon') {
        return end >= now && start <= now + HAPPENING_SOON_WINDOW_MS;
      }
      return start > now + HAPPENING_SOON_WINDOW_MS;
    })
    .sort((a, b) => {
      const startA = new Date(a.startsAt).getTime();
      const startB = new Date(b.startsAt).getTime();
      return filter === 'Past' ? startB - startA : startA - startB;
    });

  const emptyMessages: Record<EventFilter, { title: string; subtitle: string }> = {
    Upcoming: { title: 'No upcoming events', subtitle: 'Events more than a week away will appear here.' },
    'Happening soon': { title: 'Nothing happening soon', subtitle: 'Events starting within the next 7 days will appear here.' },
    Past: { title: 'No past events', subtitle: 'Events that have already ended will appear here.' },
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Events" subtitle="What’s happening" />
      <View style={styles.filterRow}>
        {(['Upcoming', 'Happening soon', 'Past'] as const).map(item => (
          <Pressable key={item} onPress={() => setFilter(item)} style={[styles.filterChip, filter === item && styles.filterChipActive]}><Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item}</Text></Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.listContent}>
        {loadError ? <Text accessibilityRole="alert" style={styles.inlineError}>{loadError}</Text> : null}
        {loadError ? <Pressable onPress={() => void loadEvents()} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Try again</Text></Pressable> : null}
        {loading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
        {!loading && visibleEvents.length ? visibleEvents.map(event => (
          <Pressable key={event.id} style={styles.eventListCard}>
            <View style={styles.eventPosterLarge}><Text style={styles.eventPosterText}>{event.title?.[0] || 'E'}</Text></View>
            <View style={{ flex: 1, padding: 14 }}>
              <Text style={styles.eventDate}>
                {new Date(event.startsAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                {' · '}
                {new Date(event.startsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </Text>
              <Text style={styles.cardTitle}>{event.title}</Text>
              <Text style={styles.cardMeta}>⌖ {event.venue || 'Venue TBA'}</Text>
              <View style={styles.registerPill}><Text style={styles.registerText}>View event</Text></View>
            </View>
          </Pressable>
        )) : null}
        {!loading && !loadError && visibleEvents.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}><Text style={{ fontSize: 30 }}>◷</Text></View>
            <Text style={styles.emptyTitle}>{emptyMessages[filter].title}</Text>
            <Text style={styles.emptySubtitle}>{emptyMessages[filter].subtitle}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function ProfileScreen({ profile }: { profile: UserProfile }) {
  const { logout, reloadProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const displayName = profile.profile?.displayName || profile.username;
  const course = profile.profile?.course || 'EKUSA member';
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('');

  async function changeProfilePicture() {
    setBusy(true);
    setError('');
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) throw new Error('Allow photo access to choose a profile picture.');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (result.canceled) return;

      const asset = result.assets[0];
      const formData = new FormData();
      if (Platform.OS === 'web') {
        let imageBlob: Blob;
        if (asset.file) {
          imageBlob = asset.file;
        } else {
          const response = await fetch(asset.uri);
          if (!response.ok) throw new Error('Unable to read the selected image.');
          imageBlob = await response.blob();
        }
        formData.append('file', imageBlob, asset.file?.name || 'profile-picture');
      } else {
        const nativeFormData = formData as FormData & {
          append(name: string, value: { uri: string; name: string; type: string }): void;
        };
        nativeFormData.append('file', {
          uri: asset.uri,
          name: 'profile-picture',
          type: asset.mimeType || 'image/jpeg',
        });
      }
      await api.request('/profiles/me/avatar', { method: 'POST', body: formData });
      await reloadProfile();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to update your profile picture.');
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setBusy(true);
    setError('');
    try {
      await reloadProfile();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to refresh your profile.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError('');
    try {
      await logout();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Signed out locally, but the server could not be reached.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scrollContent}>
      <ScreenHeader title={displayName} subtitle="My EKUSA" />
      <View style={styles.profileCard}>
        <Avatar size={82} name={initials || displayName} uri={profile.profile?.avatarUrl} />
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void changeProfilePicture()} style={styles.profilePictureButton}>
          <Text style={styles.profilePictureButtonText}>{busy ? 'Please wait…' : 'Change profile picture'}</Text>
        </Pressable>
        <Text style={styles.profileName}>{displayName}</Text>
        <Text style={styles.profileHandle}>@{profile.username} · {course}</Text>
        <Text style={styles.profileEmail}>{profile.email}</Text>
        <View style={styles.memberPill}><View style={styles.memberDot} /><Text style={styles.memberText}>Verified EKUSA member</Text></View>
      </View>
      {profile.profile?.bio ? <Text style={styles.profileBio}>{profile.profile.bio}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
      <Pressable disabled={busy} onPress={() => void refresh()} style={styles.secondaryButton}>
        <Text style={styles.secondaryButtonText}>{busy ? 'Please wait…' : 'Refresh profile'}</Text>
      </Pressable>
      {[
        ['○', 'Interests', profile.profile?.interests?.length ? profile.profile.interests.join(', ') : 'No interests added'],
        ['◈', 'Discoverability', profile.profile?.isDiscoverable ? 'Your profile can be discovered' : 'Your profile is hidden'],
        ['♢', 'Membership', profile.status === 'VERIFIED' ? 'Verified member' : 'Membership pending'],
        ['⌘', 'Account', profile.email],
      ].map(([icon, title, subtitle]) => (
        <Pressable key={title} style={styles.settingRow}>
          <View style={styles.settingIcon}><Text style={{ color: colors.deep, fontSize: 17 }}>{icon}</Text></View>
          <View style={{ flex: 1 }}><Text style={styles.settingTitle}>{title}</Text><Text style={styles.cardMeta}>{subtitle}</Text></View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ))}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void signOut()} style={styles.signOutButton}>
        <Text style={styles.signOutText}>{busy ? 'Please wait…' : 'Sign out'}</Text>
      </Pressable>
    </ScrollView>
  );
}

function ConnectScreen() {
  const [current, setCurrent] = useState(0);
  const profiles = [
    { name: 'Brian Mwangi', department: 'Information Technology', year: 'Year 3', bio: 'Building useful things and looking for teammates for the next innovation challenge.', interests: ['Technology', 'Startups', 'Football'], goal: 'Finding project partners' },
    { name: 'Faith Wanjiku', department: 'Civil Engineering', year: 'Year 2', bio: 'Campus explorer, design enthusiast and always open to good conversations.', interests: ['Design', 'Campus life', 'Travel'], goal: 'Making friends' },
  ];
  const profile = profiles[current % profiles.length];

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Connect" subtitle="Discover EKUSA students" />
      <View style={styles.connectContent}>
        <View style={styles.profileCardConnect}>
          <View style={styles.connectPhoto}><Text style={styles.connectInitial}>{profile.name[0]}</Text></View>
          <View style={styles.connectDetails}>
            <Text style={styles.profileName}>{profile.name}</Text>
            <Text style={styles.profileHandle}>{profile.department} · {profile.year}</Text>
            <Text style={styles.connectBio}>{profile.bio}</Text>
            <View style={styles.chips}>
              {profile.interests.map(i => <View key={i} style={styles.interestChip}><Text style={styles.interestText}>{i}</Text></View>)}
            </View>
            <View style={styles.goalPill}><Text style={styles.goalText}>✦ {profile.goal}</Text></View>
          </View>
        </View>
        <View style={styles.connectActions}>
          <Pressable style={[styles.connectButton, styles.passButton]} onPress={() => setCurrent(v => v + 1)}><Text style={styles.passText}>×</Text></Pressable>
          <Pressable style={[styles.connectButton, styles.likeButton]} onPress={() => setCurrent(v => v + 1)}><Text style={styles.likeText}>♥</Text></Pressable>
        </View>
      </View>
    </View>
  );
}

function AuthenticatedApp() {
  const { initializing, startupError, session, profile } = useAuth();
  const [tab, setTab] = useState<Tab>('Home');
  const [offline, setOffline] = useState(api.isOffline);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => api.subscribeToConnectivity(setOffline), []);

  useEffect(() => {
    if (!profile) return;
    void registerOfflineBackgroundSync().catch(error => {
      console.error('Unable to schedule background content refresh:', error);
    });
    let syncInFlight: Promise<void> | null = null;
    const sync = () => {
      if (syncInFlight) return;
      syncInFlight = syncOfflineData().then(setUnreadCount).catch(error => {
        console.warn('Content refresh will retry when a connection is available:', error);
      }).finally(() => {
        syncInFlight = null;
      });
    };
    sync();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') sync();
    });
    const networkSubscription = Network.addNetworkStateListener(({ isConnected, isInternetReachable }) => {
      const online = isConnected !== false && isInternetReachable !== false;
      api.reportConnectivity(!online);
      if (online) sync();
    });
    return () => {
      subscription.remove();
      networkSubscription.remove();
    };
  }, [profile?.id]);

  if (initializing) {
    return (
      <SafeAreaView style={styles.app}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.statusScreen}>
          <ActivityIndicator color={colors.deep} size="large" />
          <Text style={styles.statusCopy}>Loading your EKUSA account…</Text>
        </View>
      </SafeAreaView>
    );
  }
  if (session && startupError) return <StartupScreen />;
  if (!session) return <AuthScreen />;
  if (!profile) {
    return (
      <SafeAreaView style={styles.app}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.statusScreen}>
          <ActivityIndicator color={colors.deep} size="large" />
          <Text style={styles.statusCopy}>Loading your profile…</Text>
        </View>
      </SafeAreaView>
    );
  }
  if (profile.status !== 'VERIFIED') return <PendingMembershipScreen profile={profile} />;

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar barStyle="dark-content" />
      {offline ? (
        <View accessibilityRole="alert" style={styles.offlineBanner}>
          <Text style={styles.offlineBannerText}>Offline mode · showing saved information where available</Text>
        </View>
      ) : null}
      {tab === 'Home' && <HomeScreen setTab={setTab} displayName={profile.profile?.displayName || profile.username} unreadCount={unreadCount} />}
      {tab === 'Messages' && <MessagesScreen currentUserId={profile.id} onUnreadCountChange={setUnreadCount} />}
      {tab === 'Events' && <EventsScreen />}
      {tab === 'Profile' && <ProfileScreen profile={profile} />}
      {tab === 'Connect' && <ConnectScreen />}
      <View style={styles.tabBar}>
        {tabs.map(item => {
          const active = tab === item.name;
          return (
            <Pressable
              key={item.name}
              accessibilityRole="button"
              accessibilityLabel={item.name === 'Messages' && unreadCount ? `${item.name}, ${unreadCount} unread` : item.name}
              accessibilityState={{ selected: active }}
              style={styles.tabItem}
              onPress={() => setTab(item.name)}
            >
              {active && <View style={styles.activeIndicator} />}
              <View style={styles.tabIconWrap}>
                <MaterialCommunityIcons name={item.icon} size={23} color={active ? colors.deep : colors.muted} />
                {item.name === 'Messages' && unreadCount > 0 ? (
                  <View style={styles.tabUnreadBadge}>
                    <Text style={styles.tabUnreadBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AuthenticatedApp />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
  authKeyboard: { flex: 1 },
  authScroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 28 },
  authBrand: { alignItems: 'center', marginBottom: 24 },
  authLogo: { width: 132, height: 132, marginBottom: 8 },
  authSubtitle: { color: colors.secondary, fontSize: 14, marginTop: 6 },
  authCard: { backgroundColor: colors.white, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 22 },
  authTitle: { color: colors.text, fontSize: 24, fontWeight: '900', textAlign: 'center' },
  authDescription: { color: colors.secondary, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 8, marginBottom: 18 },
  authInput: { minHeight: 50, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 13, backgroundColor: '#FBFDFF', paddingHorizontal: 14, marginTop: 10, fontSize: 15 },
  authSubmit: { minHeight: 50, borderRadius: 14, backgroundColor: colors.deep, alignItems: 'center', justifyContent: 'center', marginTop: 16, paddingHorizontal: 16 },
  authSubmitText: { color: colors.white, fontSize: 15, fontWeight: '800' },
  buttonDisabled: { opacity: 0.65 },
  authSwitchRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 18 },
  authSwitchText: { color: colors.secondary, fontSize: 13 },
  authSwitchAction: { color: colors.deep, fontSize: 13, fontWeight: '800' },
  authFootnote: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 20 },
  formError: { color: colors.error, backgroundColor: '#FEF2F2', borderRadius: 10, padding: 11, marginTop: 10, fontSize: 13, lineHeight: 18 },
  pendingNotice: { backgroundColor: '#F0FDF4', borderRadius: 12, padding: 12, marginBottom: 8 },
  pendingTitle: { color: '#166534', fontWeight: '800', fontSize: 14 },
  pendingCopy: { color: '#166534', fontSize: 13, lineHeight: 18, marginTop: 4 },
  statusScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  statusCopy: { color: colors.secondary, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 12 },
  offlineBanner: { backgroundColor: '#FEF3C7', paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center' },
  offlineBannerText: { color: '#92400E', fontSize: 11, fontWeight: '700', textAlign: 'center' },
  pendingIcon: { width: 66, height: 66, borderRadius: 33, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  pendingIconText: { color: '#92400E', fontSize: 30, fontWeight: '900' },
  secondaryButton: { minHeight: 46, borderRadius: 13, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 10, paddingHorizontal: 16, backgroundColor: colors.white },
  secondaryButtonText: { color: colors.deep, fontWeight: '800', fontSize: 14 },
  inlineError: { color: colors.error, backgroundColor: '#FEF2F2', borderRadius: 10, padding: 10, marginBottom: 8, fontSize: 13 },
  profileEmail: { color: colors.muted, fontSize: 12, marginTop: 5 },
  profileBio: { color: colors.secondary, fontSize: 14, lineHeight: 20, paddingHorizontal: 8, paddingVertical: 12 },
  signOutButton: { minHeight: 50, borderRadius: 14, backgroundColor: '#FEF2F2', alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  signOutText: { color: colors.error, fontSize: 14, fontWeight: '800' },
  screen: { flex: 1, backgroundColor: colors.background },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24 },
  screenHeader: { height: 82, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 8 },
  headerBrand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  headerLogo: { width: 42, height: 42 },
  brandText: { color: colors.deep, fontSize: 22, letterSpacing: 2, fontWeight: '900' },
  headerSubtitle: { color: colors.secondary, fontSize: 13, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  notificationBadge: { position: 'absolute', top: -3, right: -4, minWidth: 17, height: 17, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.white },
  notificationBadgeText: { color: colors.white, fontSize: 9, lineHeight: 12, fontWeight: '900' },
  avatar: { backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.white },
  welcomeCard: { minHeight: 166, marginTop: 4, borderRadius: 24, padding: 24, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  welcomeEyebrow: { color: colors.white, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginBottom: 8 },
  welcomeTitle: { color: colors.white, fontSize: 27, lineHeight: 32, fontWeight: '900' },
  welcomeCaption: { color: '#EAF8FF', fontSize: 12, marginTop: 8 },
  welcomeLogo: { width: 108, height: 108, marginRight: -12 },
  sectionHeader: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  sectionAction: { color: colors.deep, fontSize: 13, fontWeight: '700' },
  announcementCard: { minHeight: 112, backgroundColor: colors.white, borderRadius: 18, padding: 16, flexDirection: 'row', borderWidth: 1, borderColor: colors.border, marginBottom: 8 },
  announcementRail: { width: 4, height: '82%', borderRadius: 2, backgroundColor: colors.primary, marginRight: 12 },
  announcementContent: { flex: 1 },
  announcementImage: { width: '100%', height: 150, borderRadius: 12, marginBottom: 12, backgroundColor: colors.pale },
  inline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  officialBadge: { color: colors.deep, backgroundColor: colors.pale, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
  cardMeta: { color: colors.muted, fontSize: 12 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800', marginTop: 8 },
  cardBody: { color: colors.secondary, fontSize: 13, lineHeight: 19, marginTop: 4 },
  horizontalList: { gap: 12, paddingRight: 20 },
  eventCard: { width: 220, height: 190, backgroundColor: colors.white, borderRadius: 18, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  eventPoster: { height: 112, backgroundColor: '#BAE6FD', alignItems: 'center', justifyContent: 'center' },
  eventPosterLarge: { width: 112, backgroundColor: '#BAE6FD', alignItems: 'center', justifyContent: 'center' },
  eventPosterText: { color: colors.deep, fontSize: 38, fontWeight: '900' },
  eventInfo: { padding: 12 },
  eventDate: { color: colors.deep, fontSize: 11, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5 },
  quickGrid: { flexDirection: 'row', gap: 8 },
  quickAction: { flex: 1, height: 88, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  quickIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  quickLabel: { color: colors.text, fontSize: 11, fontWeight: '700' },
  segment: { marginHorizontal: 20, height: 44, backgroundColor: '#EAF4FB', borderRadius: 12, flexDirection: 'row', padding: 4 },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  segmentLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  segmentUnreadBadge: { minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center' },
  segmentUnreadBadgeText: { color: colors.white, fontSize: 9, lineHeight: 11, fontWeight: '900' },
  segmentActive: { backgroundColor: colors.white, shadowColor: '#102A43', shadowOpacity: 0.08, shadowRadius: 6, elevation: 2 },
  segmentText: { color: colors.secondary, fontSize: 12, fontWeight: '700' },
  segmentTextActive: { color: colors.deep },
  searchBox: { height: 48, marginHorizontal: 20, marginTop: 12, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  searchIcon: { color: colors.muted, fontSize: 20, marginRight: 8 },
  searchInput: { flex: 1, color: colors.text },
  listContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 10 },
  forumContainer: { flex: 1 },
  forumFilters: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4, gap: 8 },
  forumList: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28, gap: 10 },
  forumPostCard: { backgroundColor: colors.white, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 15 },
  forumPostHeader: { flexDirection: 'row', alignItems: 'center' },
  forumAuthorInfo: { flex: 1, marginLeft: 10 },
  forumCategory: { backgroundColor: colors.pale, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, marginLeft: 6 },
  forumCategoryText: { color: colors.deep, fontSize: 10, fontWeight: '800' },
  forumPostTitle: { color: colors.text, fontSize: 17, fontWeight: '900', marginTop: 14 },
  forumPostBody: { color: colors.secondary, fontSize: 14, lineHeight: 21, marginTop: 7 },
  forumActions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, marginTop: 14, paddingTop: 10, gap: 20 },
  forumAction: { paddingVertical: 5, paddingRight: 6 },
  forumActionText: { color: colors.secondary, fontSize: 13, fontWeight: '700' },
  forumActionLiked: { color: colors.error },
  createPostPrompt: { color: colors.secondary, flex: 1 },
  forumForm: { paddingHorizontal: 20, paddingVertical: 18 },
  formLabel: { color: colors.text, fontSize: 13, fontWeight: '800', marginBottom: 8 },
  forumCategoryOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  forumInput: { minHeight: 52, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 13, backgroundColor: colors.white, paddingHorizontal: 14, marginTop: 10, fontSize: 15 },
  forumBodyInput: { minHeight: 180, paddingVertical: 14 },
  forumComment: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 13 },
  forumCommentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inboxListContent: { paddingBottom: 94 },
  inboxLoader: { marginTop: 20 },
  newConversationButton: { position: 'absolute', right: 20, bottom: 18, minHeight: 54, borderRadius: 27, paddingHorizontal: 18, backgroundColor: colors.deep, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, elevation: 5, shadowColor: '#102A43', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  newConversationIcon: { color: colors.white, fontSize: 24, fontWeight: '500', lineHeight: 28 },
  newConversationLabel: { color: colors.white, fontSize: 13, fontWeight: '800' },
  modalScreen: { flex: 1, backgroundColor: colors.background },
  modalHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.border },
  threadHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modalTitle: { color: colors.text, fontSize: 19, fontWeight: '900' },
  modalSubtitle: { color: colors.secondary, fontSize: 12, marginTop: 4 },
  modalClose: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  modalCloseText: { color: colors.secondary, fontSize: 28, lineHeight: 32 },
  threadHeading: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  threadHeadingText: { marginLeft: 12 },
  threadCanvas: { flex: 1, overflow: 'hidden' },
  threadWallpaperImage: { opacity: 0.84 },
  wallpaperScrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(255,255,255,0.28)' },
  threadMessages: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 16, paddingVertical: 18, gap: 10 },
  messageBubble: { maxWidth: '84%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  messageText: { color: colors.text, fontSize: 14, lineHeight: 20 },
  messageTextMine: { color: colors.white },
  messageTime: { color: colors.muted, fontSize: 10, textAlign: 'right', marginTop: 5 },
  messageTimeMine: { color: '#D8F1FF' },
  messageComposer: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.border },
  threadComposerDock: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 14, marginTop: 8, marginBottom: 12 },
  threadComposerPill: { minHeight: 58, flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 14, borderRadius: 30, backgroundColor: '#1F292E', elevation: 5, shadowColor: '#102A43', shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  threadComposerInput: { flex: 1, minHeight: 48, maxHeight: 120, color: colors.white, paddingVertical: 12, fontSize: 16 },
  threadSendButton: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FDE047', elevation: 5, shadowColor: '#102A43', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  threadSendButtonDisabled: { opacity: 0.78 },
  composerInput: { flex: 1, minHeight: 46, maxHeight: 120, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, color: colors.text, fontSize: 14 },
  sendButton: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.deep },
  sendButtonText: { color: colors.white, fontSize: 19, fontWeight: '800' },
  appearancePanel: { padding: 20, paddingBottom: 36 },
  appearanceTitle: { color: colors.text, fontSize: 22, fontWeight: '900' },
  appearanceDescription: { color: colors.secondary, fontSize: 13, lineHeight: 19, marginTop: 6 },
  appearanceSectionTitle: { color: colors.text, fontSize: 15, fontWeight: '800', marginTop: 24, marginBottom: 10 },
  bubbleStyleOption: { minHeight: 70, flexDirection: 'row', alignItems: 'center', padding: 12, marginBottom: 8, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  bubbleStylePreview: { width: 42, height: 28, marginRight: 12 },
  appearanceOptionSelected: { borderColor: colors.deep, backgroundColor: '#F0F9FF' },
  appearanceOptionText: { flex: 1 },
  appearanceOptionTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
  appearanceOptionDescription: { color: colors.secondary, fontSize: 11, marginTop: 3 },
  chatThemeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chatThemeOption: { flexGrow: 1, flexBasis: '47%', minHeight: 74, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 8 },
  chatThemeSwatches: { flexDirection: 'row', alignItems: 'center' },
  chatThemeSwatch: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: 'rgba(16,42,67,0.12)' },
  chatThemeIncomingSwatch: { marginLeft: -7, marginTop: 10 },
  wallpaperActions: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 },
  wallpaperButton: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.pale, borderRadius: 13, paddingHorizontal: 15 },
  wallpaperButtonText: { color: colors.deep, fontSize: 13, fontWeight: '800' },
  wallpaperGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  wallpaperOption: { flexGrow: 1, flexBasis: '46%', minWidth: 140, overflow: 'hidden', borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  wallpaperPreview: { width: '100%', height: 118, backgroundColor: colors.background },
  noWallpaperPreview: { width: '100%', height: 118, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  wallpaperOptionFooter: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  conversationRow: { height: 78, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' },
  conversationAvatar: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  avatarUnreadBadge: { position: 'absolute', top: -1, right: -1, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.error, borderWidth: 1.5, borderColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  avatarUnreadBadgeText: { color: colors.white, fontSize: 9, lineHeight: 11, fontWeight: '900' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  emptyCard: { height: 92, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: colors.secondary },
  emptyState: { height: 330, alignItems: 'center', justifyContent: 'center' },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  emptySubtitle: { color: colors.secondary, fontSize: 13, marginTop: 6 },
  createPost: { height: 64, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  postButton: { backgroundColor: colors.deep, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 8 },
  filterRow: { height: 52, flexDirection: 'row', paddingHorizontal: 20, gap: 8 },
  filterChip: { height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  filterChipActive: { backgroundColor: colors.deep, borderColor: colors.deep },
  filterText: { color: colors.secondary, fontSize: 12, fontWeight: '700' },
  filterTextActive: { color: colors.white },
  eventListCard: { height: 164, backgroundColor: colors.white, borderRadius: 18, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', flexDirection: 'row' },
  registerPill: { alignSelf: 'flex-start', marginTop: 14, backgroundColor: colors.pale, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  registerText: { color: colors.deep, fontSize: 11, fontWeight: '800' },
  profileCard: { minHeight: 270, borderRadius: 24, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingVertical: 20, marginBottom: 12 },
  profilePictureButton: { backgroundColor: colors.pale, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, marginTop: 8 },
  profilePictureButtonText: { color: colors.deep, fontSize: 11, fontWeight: '800' },
  profileName: { color: colors.text, fontSize: 21, fontWeight: '900', marginTop: 10 },
  profileHandle: { color: colors.secondary, fontSize: 13, marginTop: 4 },
  memberPill: { height: 32, borderRadius: 16, backgroundColor: '#DCFCE7', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, marginTop: 12 },
  memberDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success, marginRight: 7 },
  memberText: { color: '#166534', fontSize: 11, fontWeight: '800' },
  settingRow: { height: 72, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border, marginTop: 8, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  settingIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  settingTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  chevron: { color: colors.muted, fontSize: 26 },
  connectContent: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, paddingBottom: 24 },
  profileCardConnect: { height: 470, backgroundColor: colors.white, borderRadius: 28, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  connectPhoto: { height: 250, backgroundColor: '#BAE6FD', alignItems: 'center', justifyContent: 'center' },
  connectInitial: { color: colors.deep, fontSize: 82, fontWeight: '900' },
  connectDetails: { flex: 1, padding: 18 },
  connectBio: { color: colors.secondary, fontSize: 13, lineHeight: 19, marginTop: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  interestChip: { backgroundColor: colors.pale, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 6 },
  interestText: { color: colors.deep, fontSize: 11, fontWeight: '700' },
  goalPill: { alignSelf: 'flex-start', marginTop: 12, backgroundColor: '#EAFBF1', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  goalText: { color: '#166534', fontSize: 11, fontWeight: '800' },
  connectActions: { height: 82, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28 },
  connectButton: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  passButton: {},
  likeButton: { backgroundColor: colors.deep, borderColor: colors.deep },
  passText: { color: colors.secondary, fontSize: 34, lineHeight: 38 },
  likeText: { color: colors.white, fontSize: 22 },
  tabBar: { height: 76, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', paddingTop: 8, paddingBottom: 8, shadowColor: '#102A43', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: -3 }, elevation: 8 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', position: 'relative', gap: 2 },
  activeIndicator: { position: 'absolute', top: -9, width: 34, height: 3, borderRadius: 2, backgroundColor: colors.primary },
  tabIconWrap: { width: 30, height: 28, alignItems: 'center', justifyContent: 'center' },
  tabUnreadBadge: { position: 'absolute', top: -3, right: -5, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.error, borderWidth: 1.5, borderColor: colors.white, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  tabUnreadBadgeText: { color: colors.white, fontSize: 8, lineHeight: 10, fontWeight: '900' },
  tabLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', marginTop: 3 },
  tabLabelActive: { color: colors.deep },
});
