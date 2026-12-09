import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Animated,
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  Platform,
  Linking,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { Socket } from 'socket.io-client';
import { useFonts } from 'expo-font';
import { BlurView } from 'expo-blur';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import * as Network from 'expo-network';
import * as ImagePicker from 'expo-image-picker';
import { ApiError, api, resolveApiAssetUrl } from './src/api/client';
import { AuthProvider, useAuth } from './src/auth/AuthProvider';
import type { UserProfile } from './src/auth/types';
import { readThemePreference, writeThemePreference } from './src/theme/themeStore';
import {
  DEFAULT_CHAT_APPEARANCE,
  deleteSavedWallpaper,
  readChatAppearance,
  saveWallpaper,
  writeChatAppearance,
} from './src/chat/appearanceStore';
import type { BubbleStyle, ChatAppearance, ChatColorPalette, ChatTheme, ChatWallpaperStyle } from './src/chat/appearanceStore';
import { registerOfflineBackgroundSync, syncOfflineData } from './src/offline/sync';
import { cacheMessageImage, readCachedMessageImage } from './src/chat/messageImageCache';

const EKUSA_LOGO = Platform.OS === 'web'
  ? require('./assets/ekusa-logo.svg')
  : require('./assets/ekusa-logo.png');
const EKUSA_LOADING = Platform.OS === 'web' ? require('./assets/loading.svg') : null;
const IconFontContext = createContext(false);
const SettingsNavigationContext = createContext<() => void>(() => {});
const MessagingSocketContext = createContext<{
  socket: Socket | null;
  error: string;
  presenceByUser: Record<string, PresenceState>;
}>({ socket: null, error: '', presenceByUser: {} });
type AppearanceSectionId = 'bubbleStyle' | 'chatTheme' | 'customColors' | 'wallpapers' | 'ownWallpaper' | 'wallpaperDimming';

function openSocialProfile(platform: 'instagram' | 'tiktok', handle: string) {
  const username = handle.replace(/^@/, '');
  const url = platform === 'instagram'
    ? `https://www.instagram.com/${encodeURIComponent(username)}/`
    : `https://www.tiktok.com/@${encodeURIComponent(username)}`;
  void Linking.openURL(url).catch(issue => {
    console.error(`Unable to open ${platform} profile:`, issue);
  });
}

const iconFallbacks: Record<string, string> = {
  'home-variant-outline': '⌂',
  'calendar-month-outline': '▦',
  'account-circle-outline': '♙',
  'account-group-outline': '♧',
  check: '✓',
  'palette-outline': '◉',
  'check-circle': '✓',
  'image-off-outline': '▧',
  'image-plus-outline': '⊕',
  'image-multiple-outline': '▦',
  'eye-outline': '◉',
  'eye-off-outline': '⊘',
  'emoticon-outline': '☺',
  send: '➤',
  magnify: '⌕',
  close: '×',
};

function AppIcon({
  name,
  size,
  color,
  accessibilityElementsHidden,
  importantForAccessibility,
}: React.ComponentProps<typeof MaterialCommunityIcons>) {
  const fontLoaded = useContext(IconFontContext);
  if (fontLoaded) {
    return (
      <MaterialCommunityIcons
        name={name}
        size={size}
        color={color}
        accessibilityElementsHidden={accessibilityElementsHidden}
        importantForAccessibility={importantForAccessibility}
      />
    );
  }
  return (
    <Text
      accessibilityElementsHidden={accessibilityElementsHidden}
      importantForAccessibility={importantForAccessibility}
      style={{ color, fontSize: size, lineHeight: size, textAlign: 'center' }}
    >
      {iconFallbacks[name] || '•'}
    </Text>
  );
}

function PaperclipIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ViewOnceIcon({ size, active }: { size: number; active: boolean }) {
  const color = active ? '#FFFFFF' : '#7DD3FC';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx={12}
        cy={12}
        r={9}
        fill={active ? '#0284C7' : 'transparent'}
        stroke={color}
        strokeWidth={1.6}
      />
      <Path
        d="M10.7 8.5 13 7v10m-2.5 0h5"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ChatAppearanceIcon() {
  return (
    <View style={styles.threadThemeIcon} accessibilityElementsHidden importantForAccessibility="no">
      <Svg width={34} height={34} viewBox="0 0 48 48" fill="none">
        <Path
          d="M24 5C13.5 5 5 13.2 5 23.5S13.5 43 24 43h2.5a5.2 5.2 0 0 0 3.4-9.1 2.7 2.7 0 0 1 1.8-4.7h2.2c5.4 0 9.1-3.4 9.1-8.2C43 12 34.5 5 24 5Z"
          fill="none"
          stroke="#0284C7"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        <Circle cx={15.5} cy={20} r={2.6} fill="#0284C7" />
        <Circle cx={21} cy={13.5} r={2.6} fill="#38BDF8" />
        <Circle cx={29} cy={14.5} r={2.6} fill="#0EA5E9" />
        <Circle cx={35} cy={20} r={2.6} fill="#7DD3FC" />
      </Svg>
    </View>
  );
}

const lightColors = {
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

const darkColors: typeof lightColors = {
  primary: '#38BDF8',
  deep: '#7DD3FC',
  pale: '#123047',
  background: '#0B1220',
  white: '#FFFFFF',
  text: '#F1F5F9',
  secondary: '#B0C0D0',
  muted: '#8293A5',
  border: '#293548',
  success: '#4ADE80',
  error: '#F87171',
};

let colors = lightColors;

type Tab = 'Home' | 'Messages' | 'Events' | 'Profile' | 'Connect' | 'Settings';

const tabs: Tab[] = ['Home', 'Messages', 'Events', 'Connect', 'Profile'];

function TabSvgIcon({ name, color, size }: { name: Tab; color: string; size: number }) {
  const lineProps = {
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {name === 'Home' ? (
        <Path {...lineProps} d="M3.5 10.25 12 3.5l8.5 6.75V20a1 1 0 0 1-1 1h-5.75v-6.25h-3.5V21H4.5a1 1 0 0 1-1-1V10.25Z" />
      ) : name === 'Messages' ? (
        <>
          <Path {...lineProps} d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v9a2.5 2.5 0 0 1-2.5 2.5H9l-5 4V5.5Z" />
          <Path {...lineProps} d="M8 8.5h8M8 12h5" />
        </>
      ) : name === 'Events' ? (
        <>
          <Rect {...lineProps} x={3.5} y={5} width={17} height={16} rx={2} />
          <Path {...lineProps} d="M7.5 3v4M16.5 3v4M3.5 9.5h17M8 13h2M14 13h2M8 16.5h2M14 16.5h2" />
        </>
      ) : name === 'Profile' ? (
        <>
          <Circle {...lineProps} cx={12} cy={8} r={3.25} />
          <Path {...lineProps} d="M4.5 20a7.5 7.5 0 0 1 15 0" />
        </>
      ) : name === 'Connect' ? (
        <>
          <Circle {...lineProps} cx={9} cy={8} r={3} />
          <Circle {...lineProps} cx={17.25} cy={9} r={2.25} />
          <Path {...lineProps} d="M3 20a6 6 0 0 1 12 0M15.5 14.5a5 5 0 0 1 5.5 5.5" />
        </>
      ) : (
        <>
          <Circle {...lineProps} cx={12} cy={12} r={3} />
          <Path {...lineProps} d="m19.4 15 .1.1 1.1.9-1.6 2.8-1.4-.6a7.8 7.8 0 0 1-1.5.9l-.2 1.5h-3.2l-.2-1.5a7.8 7.8 0 0 1-1.5-.9l-1.4.6L8 16l1.1-.9A7 7 0 0 1 9 13.5l-1.2-.8 1.6-2.8 1.4.6a7.8 7.8 0 0 1 1.5-.9l.2-1.5h3.2l.2 1.5a7.8 7.8 0 0 1 1.5.9l1.4-.6 1.6 2.8-1.1.8a7 7 0 0 1-.5 1.5Z" />
        </>
      )}
    </Svg>
  );
}

type SocialUiIconName = 'forum' | 'message' | 'events' | 'discover' | 'new-chat' | 'add' | 'clock' | 'star';

function SocialUiIcon({ name, color, size }: { name: SocialUiIconName; color: string; size: number }) {
  const lineProps = {
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {name === 'forum' ? (
        <>
          <Path {...lineProps} d="M5 4.5h14A2.5 2.5 0 0 1 21.5 7v8a2.5 2.5 0 0 1-2.5 2.5h-8l-5.5 3.5v-3.5H5A2.5 2.5 0 0 1 2.5 15V7A2.5 2.5 0 0 1 5 4.5Z" />
          <Path {...lineProps} d="M7.5 9h9M7.5 13h6" />
        </>
      ) : name === 'message' ? (
        <>
          <Path {...lineProps} d="M5 4.5h14A2.5 2.5 0 0 1 21.5 7v8a2.5 2.5 0 0 1-2.5 2.5h-8l-5.5 3.5v-3.5H5A2.5 2.5 0 0 1 2.5 15V7A2.5 2.5 0 0 1 5 4.5Z" />
          <Path {...lineProps} d="M7.5 9.5h9M7.5 13.5h6" />
        </>
      ) : name === 'events' ? (
        <>
          <Rect {...lineProps} x={3.5} y={5} width={17} height={16} rx={2} />
          <Path {...lineProps} d="M7.5 3v4M16.5 3v4M3.5 9.5h17M8 13h2M14 13h2M8 16.5h2M14 16.5h2" />
        </>
      ) : name === 'discover' ? (
        <Path {...lineProps} d="m12 2.5 2.2 6.3 6.3 2.2-6.3 2.2-2.2 6.3-2.2-6.3-6.3-2.2 6.3-2.2L12 2.5Z" />
      ) : name === 'new-chat' ? (
        <>
          <Path {...lineProps} d="M5 4.5h14A2.5 2.5 0 0 1 21.5 7v8a2.5 2.5 0 0 1-2.5 2.5h-8l-5.5 3.5v-3.5H5A2.5 2.5 0 0 1 2.5 15V7A2.5 2.5 0 0 1 5 4.5Z" />
          <Path {...lineProps} d="M12 8.5v6M9 11.5h6" />
        </>
      ) : name === 'clock' ? (
        <>
          <Circle {...lineProps} cx={12} cy={12} r={9} />
          <Path {...lineProps} d="M12 7v5l3 2" />
        </>
      ) : name === 'star' ? (
        <Path {...lineProps} d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />
      ) : (
        <Path {...lineProps} d="M12 5v14M5 12h14" />
      )}
    </Svg>
  );
}

const chatThemes: Record<ChatTheme, { label: string; colors: ChatColorPalette }> = {
  ocean: {
    label: 'Ocean',
    colors: { canvas: '#F5FAFE', outgoing: '#0284C7', outgoingText: '#FFFFFF', outgoingBorder: '#0284C7', outgoingMeta: '#D8E6EC', incoming: '#FFFFFF', incomingText: '#102A43', incomingBorder: '#DCEBF5', incomingMeta: '#72869A' },
  },
  sunset: {
    label: 'Sunset',
    colors: { canvas: '#FFF8F3', outgoing: '#E76F51', outgoingText: '#FFFFFF', outgoingBorder: '#E76F51', outgoingMeta: '#FFF0EA', incoming: '#FFF1EA', incomingText: '#4A2A21', incomingBorder: '#F5D7CA', incomingMeta: '#86675D' },
  },
  mint: {
    label: 'Mint',
    colors: { canvas: '#F0FDFA', outgoing: '#0F766E', outgoingText: '#FFFFFF', outgoingBorder: '#0F766E', outgoingMeta: '#D5F5EF', incoming: '#ECFDF5', incomingText: '#134E4A', incomingBorder: '#CDEFE8', incomingMeta: '#5D817A' },
  },
  lavender: {
    label: 'Lavender',
    colors: { canvas: '#FAF8FF', outgoing: '#7C3AED', outgoingText: '#FFFFFF', outgoingBorder: '#7C3AED', outgoingMeta: '#EEE8FF', incoming: '#F5F3FF', incomingText: '#35245B', incomingBorder: '#E4DCF8', incomingMeta: '#766A91' },
  },
};

const bubbleStyles: { id: BubbleStyle; label: string; description: string }[] = [
  { id: 'rounded', label: 'Rounded', description: 'Soft corners with a chat tail' },
  { id: 'cloud', label: 'Cloud', description: 'Fully rounded, playful bubbles' },
  { id: 'sharp', label: 'Classic', description: 'Compact corners with a chat tail' },
  { id: 'whatsapp', label: 'WhatsApp', description: 'A subtle corner tail on each side' },
  { id: 'pill', label: 'Pill', description: 'Smooth, capsule-shaped bubbles' },
  { id: 'square', label: 'Soft square', description: 'Crisp corners with a small tail' },
];

const chatColorControls: { key: keyof ChatColorPalette; label: string }[] = [
  { key: 'canvas', label: 'Chat background' },
  { key: 'outgoing', label: 'Bubble' },
  { key: 'outgoingText', label: 'Text' },
  { key: 'outgoingBorder', label: 'Outline' },
  { key: 'outgoingMeta', label: 'Time and status' },
  { key: 'incoming', label: 'Bubble' },
  { key: 'incomingText', label: 'Text' },
  { key: 'incomingBorder', label: 'Outline' },
  { key: 'incomingMeta', label: 'Time and status' },
];

const chatColorOptions = [
  { label: 'White', value: '#FFFFFF' },
  { label: 'Cloud', value: '#E2E8F0' },
  { label: 'Slate', value: '#64748B' },
  { label: 'Charcoal', value: '#1F2937' },
  { label: 'Black', value: '#111827' },
  { label: 'Cream', value: '#FFF7ED' },
  { label: 'Rose', value: '#FDA4AF' },
  { label: 'Pink', value: '#EC4899' },
  { label: 'Red', value: '#EF4444' },
  { label: 'Coral', value: '#F97316' },
  { label: 'Orange', value: '#FB923C' },
  { label: 'Amber', value: '#F59E0B' },
  { label: 'Yellow', value: '#FDE047' },
  { label: 'Lime', value: '#84CC16' },
  { label: 'Green', value: '#22C55E' },
  { label: 'Mint', value: '#6EE7B7' },
  { label: 'Teal', value: '#14B8A6' },
  { label: 'Cyan', value: '#06B6D4' },
  { label: 'Sky', value: '#38BDF8' },
  { label: 'Blue', value: '#3B82F6' },
  { label: 'Navy', value: '#1E3A8A' },
  { label: 'Indigo', value: '#6366F1' },
  { label: 'Violet', value: '#8B5CF6' },
  { label: 'Purple', value: '#A855F7' },
  { label: 'Lavender', value: '#C4B5FD' },
];

const chatWallpaperOptions: { id: ChatWallpaperStyle; label: string; source?: number }[] = [
  { id: 'wallpaper-01', label: 'Football', source: require('./assets/chat-wallpapers/wallpaper-01.png') },
  { id: 'wallpaper-02', label: 'Champions', source: require('./assets/chat-wallpapers/wallpaper-02.png') },
  { id: 'wallpaper-03', label: 'Floral portrait', source: require('./assets/chat-wallpapers/wallpaper-03.png') },
  { id: 'wallpaper-04', label: 'Cherry blossoms', source: require('./assets/chat-wallpapers/wallpaper-04.png') },
  { id: 'wallpaper-05', label: 'Illustration', source: require('./assets/chat-wallpapers/wallpaper-05.png') },
  { id: 'wallpaper-06', label: 'Love', source: require('./assets/chat-wallpapers/wallpaper-06.png') },
  { id: 'wallpaper-07', label: 'Starlight', source: require('./assets/chat-wallpapers/wallpaper-07.png') },
  { id: 'wallpaper-08', label: 'Classic black', source: require('./assets/chat-wallpapers/wallpaper-08.png') },
  { id: 'wallpaper-09', label: 'Classic cinema', source: require('./assets/chat-wallpapers/wallpaper-09.png') },
  { id: 'wallpaper-10', label: 'Desert rocks', source: require('./assets/chat-wallpapers/wallpaper-10.png') },
  { id: 'wallpaper-11', label: 'Mountain lake', source: require('./assets/chat-wallpapers/wallpaper-11.png') },
  { id: 'wallpaper-12', label: 'Lantern night', source: require('./assets/chat-wallpapers/wallpaper-12.png') },
  { id: 'wallpaper-13', label: 'Forest mountains', source: require('./assets/chat-wallpapers/wallpaper-13.png') },
  { id: 'wallpaper-14', label: 'Coastal road', source: require('./assets/chat-wallpapers/wallpaper-14.png') },
  { id: 'wallpaper-15', label: 'Tropical lake', source: require('./assets/chat-wallpapers/wallpaper-15.png') },
  { id: 'doodle', label: 'EKUSA doodles', source: require('./assets/chat-wallpapers/ekusa-doodles.png') },
  { id: 'none', label: 'No wallpaper' },
];

function paletteFor(appearance: ChatAppearance): ChatColorPalette {
  return {
    ...chatThemes[appearance.theme].colors,
    ...(appearance.customPalette || {}),
  };
}

function bubbleShapeFor(style: BubbleStyle, mine = true): ViewStyle {
  if (style === 'cloud') return { borderRadius: 24 };
  if (style === 'pill') return { borderRadius: 28 };
  if (style === 'sharp') {
    return { borderRadius: 9, borderBottomRightRadius: mine ? 3 : 9, borderBottomLeftRadius: mine ? 9 : 3 };
  }
  if (style === 'square') {
    return { borderRadius: 12, borderBottomRightRadius: mine ? 4 : 12, borderBottomLeftRadius: mine ? 12 : 4 };
  }
  if (style === 'whatsapp') {
    return { borderRadius: 18, borderBottomRightRadius: mine ? 5 : 18, borderBottomLeftRadius: mine ? 18 : 5 };
  }
  return { borderRadius: 18, borderBottomRightRadius: 5, borderBottomLeftRadius: 5 };
}

function KeyboardAvoidingScreen({
  children,
  style,
}: React.PropsWithChildren<{ style: StyleProp<ViewStyle> }>) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SafeAreaView style={style}>{children}</SafeAreaView>
    </KeyboardAvoidingView>
  );
}

function AuthScreen() {
  const { login, register, startupError } = useAuth();
  const { height, width } = useWindowDimensions();
  const compact = width < 760;
  const containerWidth = Math.max(280, Math.min(width - 32, 768));
  const panelWidth = containerWidth / 2;
  const slideProgress = useRef(new Animated.Value(0)).current;
  const compactFormProgress = useRef(new Animated.Value(1)).current;
  const compactFormTranslate = compactFormProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [6, 0],
  });
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const modeRef = useRef<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [course, setCourse] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(startupError);
  const [registrationMessage, setRegistrationMessage] = useState('');

  function changeMode(nextMode: 'login' | 'register') {
    if (nextMode === modeRef.current) return;
    modeRef.current = nextMode;
    Keyboard.dismiss();
    setError('');
    slideProgress.stopAnimation();
    if (compact) {
      slideProgress.setValue(nextMode === 'register' ? 1 : 0);
      compactFormProgress.stopAnimation();
      Animated.timing(compactFormProgress, {
        toValue: 0,
        duration: 100,
        useNativeDriver: Platform.OS !== 'web',
      }).start(({ finished }) => {
        if (!finished) return;
        setMode(nextMode);
        compactFormProgress.setValue(0);
        Animated.timing(compactFormProgress, {
          toValue: 1,
          duration: 160,
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      });
      return;
    }

    setMode(nextMode);
    Animated.timing(slideProgress, {
      toValue: nextMode === 'register' ? 1 : 0,
      duration: 360,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }

  async function submit(submitMode: 'login' | 'register') {
    setError('');
    setBusy(true);
    try {
      if (submitMode === 'login') {
        await login(loginUsername.trim(), password);
        setPassword('');
        return;
      }
      if (password.length < 8 || !/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]+$/.test(password)) {
        throw new Error('Use at least 8 characters with letters and numbers only, including at least one of each.');
      }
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
      changeMode('login');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to continue. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const signInTranslate = slideProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, panelWidth],
  });
  const signUpTranslate = signInTranslate;
  const overlayTranslate = slideProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -panelWidth],
  });
  const overlayContentTranslate = slideProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, panelWidth],
  });

  function renderForm(formMode: 'login' | 'register') {
    const isLogin = formMode === 'login';
    return (
      <ScrollView
        style={styles.authTemplateFormScroll}
        contentContainerStyle={styles.authTemplateFormContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.authTemplateFormTitle}>{isLogin ? 'Sign in' : 'Create account'}</Text>
        <Text style={styles.authTemplateFormHint}>
          {isLogin ? 'Use your EKUSA account to continue.' : 'Join the EKUSA student community.'}
        </Text>
        {isLogin && registrationMessage ? (
          <View style={styles.pendingNotice}>
            <Text style={styles.pendingTitle}>Account created</Text>
            <Text style={styles.pendingCopy}>{registrationMessage}</Text>
          </View>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={styles.formError}>{error}</Text> : null}
        {!isLogin ? (
          <>
            <TextInput
              accessibilityLabel="Display name"
              autoCapitalize="words"
              onChangeText={setDisplayName}
              placeholder="Name"
              placeholderTextColor="#555555"
              style={styles.authTemplateInput}
              value={displayName}
            />
            <TextInput
              accessibilityLabel="Username"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setUsername}
              placeholder="Username"
              placeholderTextColor="#555555"
              style={styles.authTemplateInput}
              value={username}
            />
          </>
        ) : null}
        <TextInput
          accessibilityLabel={isLogin ? 'Username' : 'Email address'}
          autoCapitalize="none"
          autoComplete={isLogin ? 'username' : 'email'}
          autoCorrect={false}
          importantForAutofill={isLogin ? 'yes' : 'auto'}
          keyboardType={isLogin ? 'default' : 'email-address'}
          onChangeText={isLogin ? setLoginUsername : setEmail}
          placeholder={isLogin ? 'Username' : 'Email'}
          placeholderTextColor="#555555"
          style={styles.authTemplateInput}
          textContentType={isLogin ? 'username' : 'emailAddress'}
          value={isLogin ? loginUsername : email}
        />
        {!isLogin ? (
          <TextInput
            accessibilityLabel="Course (optional)"
            autoCapitalize="words"
            onChangeText={setCourse}
            placeholder="Course (optional)"
            placeholderTextColor="#555555"
            style={styles.authTemplateInput}
            value={course}
          />
        ) : null}
        <TextInput
          accessibilityLabel="Password"
          autoCapitalize="none"
          autoComplete={isLogin ? 'current-password' : 'new-password'}
          importantForAutofill="yes"
          onChangeText={setPassword}
          placeholder={isLogin ? 'Password' : 'Password (8+ letters and numbers)'}
          placeholderTextColor="#555555"
          secureTextEntry
          style={styles.authTemplateInput}
          textContentType={isLogin ? 'password' : 'newPassword'}
          value={password}
        />
        {!isLogin ? (
          <TextInput
            accessibilityLabel="Confirm password"
            autoCapitalize="none"
            autoComplete="new-password"
            onChangeText={setConfirmPassword}
            placeholder="Confirm password"
            placeholderTextColor="#555555"
            secureTextEntry
            style={styles.authTemplateInput}
            textContentType="newPassword"
            value={confirmPassword}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void submit(formMode)}
          style={[styles.authTemplateButton, busy && styles.buttonDisabled]}
        >
          {busy
            ? <ActivityIndicator color={colors.white} />
            : <Text style={styles.authTemplateButtonText}>{isLogin ? 'Sign in' : 'Sign up'}</Text>}
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView style={styles.authKeyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.authTemplatePage, { minHeight: height }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {compact ? (
            <View style={[
              styles.authTemplateContainer,
              styles.authTemplateCompactContainer,
              { width: containerWidth, minHeight: Math.max(560, height - 48) },
            ]}>
              <Animated.View style={[styles.authTemplateMobileBanner, { opacity: compactFormProgress }]}>
                <Image source={EKUSA_LOGO} style={styles.authTemplateLogo} resizeMode="contain" accessibilityLabel="EKUSA logo" />
                <Text style={styles.authTemplateOverlayTitle}>
                  {mode === 'login' ? 'Hello, Friend!' : 'Welcome Back!'}
                </Text>
                <Text style={styles.authTemplateOverlayCopy}>
                  {mode === 'login'
                    ? 'Create an account to join the EKUSA community.'
                    : 'Sign in to continue with your EKUSA account.'}
                </Text>
              </Animated.View>
              <Animated.View
                style={[
                  styles.authTemplateCompactForm,
                  { opacity: compactFormProgress, transform: [{ translateY: compactFormTranslate }] },
                ]}
              >
                {renderForm(mode)}
              </Animated.View>
              <Animated.View style={[styles.authTemplateCompactSwitch, { opacity: compactFormProgress }]}>
                <Text style={styles.authTemplateSwitchCopy}>
                  {mode === 'login' ? 'New to EKUSA?' : 'Already have an account?'}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => changeMode(mode === 'login' ? 'register' : 'login')}
                  style={styles.authTemplateCompactSwitchButton}
                >
                  <Text style={styles.authTemplateCompactSwitchButtonText}>
                    {mode === 'login' ? 'Sign up' : 'Sign in'}
                  </Text>
                </Pressable>
              </Animated.View>
              <Text style={styles.authTemplateFootnote}>Membership access is managed by EKUSA administrators.</Text>
            </View>
          ) : (
            <View style={[styles.authTemplateContainer, { width: containerWidth, height: 480 }]}>
              <Animated.View
                pointerEvents={mode === 'login' ? 'auto' : 'none'}
                style={[
                  styles.authTemplateFormContainer,
                  {
                    left: 0,
                    width: panelWidth,
                    zIndex: mode === 'login' ? 2 : 1,
                    transform: [{ translateX: signInTranslate }],
                  },
                ]}
              >
                {renderForm('login')}
              </Animated.View>
              <Animated.View
                pointerEvents={mode === 'register' ? 'auto' : 'none'}
                style={[
                  styles.authTemplateFormContainer,
                  {
                    left: 0,
                    width: panelWidth,
                    zIndex: mode === 'register' ? 5 : 1,
                    opacity: slideProgress,
                    transform: [{ translateX: signUpTranslate }],
                  },
                ]}
              >
                {renderForm('register')}
              </Animated.View>
              <Animated.View
                pointerEvents="box-none"
                style={[
                  styles.authTemplateOverlayContainer,
                  {
                    left: panelWidth,
                    width: panelWidth,
                    transform: [{ translateX: overlayTranslate }],
                  },
                ]}
              >
                <Animated.View
                  style={[
                    styles.authTemplateOverlay,
                    {
                      left: -panelWidth,
                      width: containerWidth,
                      transform: [{ translateX: overlayContentTranslate }],
                    },
                  ]}
                >
                  <Svg
                    width={containerWidth}
                    height={480}
                    style={StyleSheet.absoluteFill}
                    viewBox={`0 0 ${containerWidth} 480`}
                    preserveAspectRatio="none"
                  >
                    <Defs>
                      <LinearGradient id="ekusaAuthGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                        <Stop offset="0%" stopColor="#0369A1" />
                        <Stop offset="100%" stopColor="#075985" />
                      </LinearGradient>
                    </Defs>
                    <Rect width={containerWidth} height={480} fill="url(#ekusaAuthGradient)" />
                  </Svg>
                  <View style={[styles.authTemplateOverlayPanel, { left: 0, width: panelWidth }]}>
                    <Text style={styles.authTemplateOverlayTitle}>Welcome Back!</Text>
                    <Text style={styles.authTemplateOverlayCopy}>
                      Sign in to stay connected with your EKUSA community.
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => changeMode('login')}
                      style={styles.authTemplateGhostButton}
                    >
                      <Text style={styles.authTemplateGhostButtonText}>Sign in</Text>
                    </Pressable>
                  </View>
                  <View style={[styles.authTemplateOverlayPanel, { right: 0, width: panelWidth }]}>
                    <Text style={styles.authTemplateOverlayTitle}>Hello, Friend!</Text>
                    <Text style={styles.authTemplateOverlayCopy}>
                      Enter your details and start your EKUSA journey.
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => changeMode('register')}
                      style={styles.authTemplateGhostButton}
                    >
                      <Text style={styles.authTemplateGhostButtonText}>Sign up</Text>
                    </Pressable>
                  </View>
                </Animated.View>
              </Animated.View>
            </View>
          )}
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

function Avatar({
  size = 44,
  name = 'N',
  uri,
  story = false,
  storyViewed = false,
}: {
  size?: number;
  name?: string;
  uri?: string | null;
  story?: boolean;
  storyViewed?: boolean;
}) {
  const imageUri = resolveApiAssetUrl(uri);
  const content = (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {imageUri
        ? <Image source={{ uri: imageUri }} style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]} resizeMode="cover" />
        : <Text style={{ color: colors.deep, fontWeight: '800', fontSize: size * 0.38 }}>{name[0]}</Text>}
    </View>
  );
  if (!story) return content;
  return (
    <View style={[styles.storyAvatarRing, {
      width: size + 8,
      height: size + 8,
      borderRadius: (size + 8) / 2,
      borderColor: storyViewed ? '#94A3B8' : '#E1306C',
    }]}>
      <View style={styles.storyAvatarGap}>{content}</View>
    </View>
  );
}

function AppLoadingScreen({ message }: { message: string }) {
  return (
    <View style={styles.statusScreen}>
      {EKUSA_LOADING ? (
        <Image
          source={EKUSA_LOADING}
          style={styles.loadingArtwork}
          resizeMode="contain"
          accessibilityLabel="EKUSA App loading"
        />
      ) : (
        <>
          <ActivityIndicator color={colors.deep} size="large" />
          <Text style={styles.statusCopy}>{message}</Text>
        </>
      )}
    </View>
  );
}

function ScreenHeader({
  title,
  subtitle,
  avatarUri,
  notification = false,
  unreadCount = 0,
  onMessagesPress,
  showSettingsButton = true,
}: {
  title: string;
  subtitle?: string;
  avatarUri?: string | null;
  notification?: boolean;
  unreadCount?: number;
  onMessagesPress?: () => void;
  showSettingsButton?: boolean;
}) {
  const onSettingsPress = useContext(SettingsNavigationContext);
  return (
    <View style={styles.screenHeader}>
      <View style={styles.headerBrand}>
        <Image source={EKUSA_LOGO} style={styles.headerLogo} resizeMode="contain" accessibilityLabel="EKUSA logo" />
        <View>
          <Text style={styles.brandText}>EKUSA</Text>
          {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
        </View>
      </View>
      {notification || showSettingsButton ? (
        <View style={styles.headerActions}>
          {notification ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={unreadCount ? `${unreadCount} unread messages` : 'Messages'}
                onPress={onMessagesPress}
                style={styles.iconButton}
              >
                <SocialUiIcon name="message" size={21} color={colors.text} />
                {unreadCount > 0 ? (
                  <View style={styles.notificationBadge}>
                    <Text style={styles.notificationBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                  </View>
                ) : null}
              </Pressable>
              <Avatar size={42} name={title} uri={avatarUri} />
            </>
          ) : null}
          {showSettingsButton ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={onSettingsPress}
              style={styles.iconButton}
            >
              <TabSvgIcon name="Settings" size={21} color={colors.text} />
            </Pressable>
          ) : null}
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
  avatarUrl,
  unreadCount,
}: {
  setTab: (tab: Tab) => void;
  displayName: string;
  avatarUrl: string | null;
  unreadCount: number;
}) {
  const [home, setHome] = useState<any>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    api.request<any>('/home')
      .then(setHome)
      .catch(issue => setLoadError(issue instanceof Error ? issue.message : 'Unable to load the home feed.'));
  }, []);

  const quickActions: { icon: SocialUiIconName; label: string; tab: Tab }[] = [
    { icon: 'forum', label: 'Forum', tab: 'Messages' },
    { icon: 'events', label: 'Events', tab: 'Events' },
    { icon: 'discover', label: 'Discover', tab: 'Connect' },
    { icon: 'new-chat', label: 'New chat', tab: 'Messages' },
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <ScreenHeader
        title={displayName}
        subtitle={`Welcome, ${displayName}`}
        avatarUri={avatarUrl}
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
        {quickActions.map(({ icon, label, tab }) => (
        <Pressable key={label} style={({ pressed }) => [styles.quickAction, pressed && styles.quickActionPressed]} onPress={() => setTab(tab)}>
          <View style={styles.quickIcon}><SocialUiIcon name={icon} size={22} color={colors.white} /></View>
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
  lastMessage: { text: string | null; createdAt: string; attachments?: { viewOnce: boolean }[] } | null;
  unreadCount: number;
};

type SocialUser = {
  id: string;
  username: string;
  profile: {
    displayName: string;
    bio?: string | null;
    instagramHandle?: string | null;
    tiktokHandle?: string | null;
    avatarUrl: string | null;
    course?: string | null;
    academicYear?: string | null;
  } | null;
  followerCount?: number;
  followingCount?: number;
  isFollowing: boolean;
  isFollowedBy: boolean;
  isFriend: boolean;
};

type SocialStatus = {
  id: string;
  text: string | null;
  imageUrl?: string | null;
  createdAt: string;
  expiresAt: string;
  viewedByMe: boolean;
  viewerCount?: number;
  author: {
    id: string;
    username: string;
    profile: { displayName: string; avatarUrl: string | null } | null;
  };
};

type SocialPostComment = {
  id: string;
  text: string;
  createdAt: string;
  author: {
    id: string;
    username: string;
    profile: { displayName: string; avatarUrl: string | null } | null;
  };
};

type SocialPost = {
  id: string;
  caption: string | null;
  createdAt: string;
  author: {
    id: string;
    username: string;
    profile: { displayName: string; avatarUrl: string | null } | null;
  };
  images: { id: string; imageUrl: string; position: number }[];
  comments: SocialPostComment[];
  likedByMe: boolean;
  likeCount: number;
  commentCount: number;
  viewerCount: number;
};

type SocialSummary = { followerCount: number; followingCount: number };

async function appendImageAsset(
  formData: FormData,
  fieldName: string,
  asset: ImagePicker.ImagePickerAsset,
  fallbackName: string,
) {
  const fileName = (asset.fileName || fallbackName).toLowerCase();
  const inferredMimeType = asset.mimeType
    || asset.file?.type
    || (fileName.endsWith('.png') ? 'image/png' : fileName.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
  if (Platform.OS === 'web') {
    let imageBlob: Blob;
    if (asset.file) {
      imageBlob = asset.file.type ? asset.file : new Blob([asset.file], { type: inferredMimeType });
    } else {
      const response = await fetch(asset.uri);
      if (!response.ok) throw new Error('Unable to read the selected image.');
      const selectedBlob = await response.blob();
      imageBlob = selectedBlob.type ? selectedBlob : new Blob([selectedBlob], { type: inferredMimeType });
    }
    formData.append(fieldName, imageBlob, asset.file?.name || fallbackName);
    return;
  }
  const nativeFormData = formData as FormData & {
    append(name: string, value: { uri: string; name: string; type: string }): void;
  };
  nativeFormData.append(fieldName, {
    uri: asset.uri,
    name: asset.fileName || fallbackName,
    type: inferredMimeType,
  });
}

function SocialPostGrid({
  posts,
  onSelect,
  emptyText = 'Your photo posts will appear here.',
}: {
  posts: SocialPost[];
  onSelect: (postId: string) => void;
  emptyText?: string;
}) {
  if (!posts.length) {
    return <Text style={styles.profileSectionMeta}>{emptyText}</Text>;
  }
  return (
    <View style={styles.socialPostGrid}>
      {posts.map(post => {
        const imageUri = resolveApiAssetUrl(post.images[0]?.imageUrl);
        return (
          <Pressable key={post.id} accessibilityRole="button" accessibilityLabel="Open photo post" onPress={() => onSelect(post.id)} style={styles.socialPostGridTile}>
            {imageUri ? <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
            {post.images.length > 1 ? (
              <View style={styles.socialPostMultiImageBadge}>
                <AppIcon name="image-multiple-outline" size={16} color={colors.white} />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function SocialPostViewerModal({
  postId,
  onClose,
}: {
  postId: string | null;
  onClose: () => void;
}) {
  const [post, setPost] = useState<SocialPost | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);

  async function loadPost(id: string) {
    const result = await api.request<SocialPost>(`/social/posts/${id}`);
    setPost(result);
    setImageIndex(0);
    const viewed = await api.request<{ viewerCount: number }>(`/social/posts/${id}/view`, { method: 'POST' });
    setPost(current => current?.id === id ? { ...current, viewerCount: viewed.viewerCount } : current);
  }

  useEffect(() => {
    let active = true;
    if (!postId) {
      setPost(null);
      return () => { active = false; };
    }
    setLoading(true);
    setError('');
    void api.request<SocialPost>(`/social/posts/${postId}`).then(async result => {
      if (!active) return;
      setPost(result);
      setImageIndex(0);
      const viewed = await api.request<{ viewerCount: number }>(`/social/posts/${postId}/view`, { method: 'POST' });
      if (active) setPost(current => current?.id === postId ? { ...current, viewerCount: viewed.viewerCount } : current);
    }).catch(issue => {
      if (active) setError(issue instanceof Error ? issue.message : 'Unable to load this post.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [postId]);

  async function toggleLike() {
    if (!post || busy) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api.request<SocialPost>(`/social/posts/${post.id}/like`, {
        method: post.likedByMe ? 'DELETE' : 'POST',
      });
      setPost(updated);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to update your like.');
    } finally {
      setBusy(false);
    }
  }

  async function submitComment() {
    if (!post || !comment.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.request(`/social/posts/${post.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ text: comment.trim() }),
      });
      setComment('');
      await loadPost(post.id);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to add your comment.');
    } finally {
      setBusy(false);
    }
  }

  const image = post?.images[imageIndex];
  const imageUri = resolveApiAssetUrl(image?.imageUrl);
  const authorName = post?.author.profile?.displayName || post?.author.username || '';

  return (
    <Modal visible={Boolean(postId)} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingScreen style={styles.modalScreen}>
        <View style={styles.modalHeader}>
          <View>
            <Text style={styles.modalTitle}>Photo post</Text>
            {post ? <Text style={styles.modalSubtitle}>@{post.author.username}</Text> : null}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close post" onPress={onClose} style={styles.modalClose}><Text style={styles.modalCloseText}>×</Text></Pressable>
        </View>
        {loading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
        {post ? (
          <ScrollView contentContainerStyle={styles.postViewerContent} keyboardShouldPersistTaps="handled">
            <View style={styles.postViewerImageFrame}>
              {imageUri ? <Image source={{ uri: imageUri }} style={styles.postViewerImage} resizeMode="cover" /> : null}
              {post.images.length > 1 ? (
                <View style={styles.postViewerCarouselControls}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Previous image" disabled={imageIndex === 0} onPress={() => setImageIndex(current => current - 1)} style={styles.postViewerCarouselButton}><Text style={styles.postViewerCarouselText}>‹</Text></Pressable>
                  <Text style={styles.postViewerImageCount}>{imageIndex + 1}/{post.images.length}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Next image" disabled={imageIndex >= post.images.length - 1} onPress={() => setImageIndex(current => current + 1)} style={styles.postViewerCarouselButton}><Text style={styles.postViewerCarouselText}>›</Text></Pressable>
                </View>
              ) : null}
            </View>
            <View style={styles.postViewerActions}>
              <Pressable accessibilityRole="button" onPress={() => void toggleLike()} style={styles.postViewerAction}>
                <Text style={[styles.postViewerLikeIcon, post.likedByMe && styles.postViewerLiked]}>♥</Text>
                <Text style={styles.postViewerActionText}>{post.likeCount} likes</Text>
              </Pressable>
              <Text style={styles.postViewerActionText}>◉ {post.viewerCount} views</Text>
              <Text style={styles.postViewerActionText}>▢ {post.commentCount} comments</Text>
            </View>
            {post.caption ? <Text style={styles.postViewerCaption}><Text style={styles.postViewerCaptionName}>{authorName} </Text>{post.caption}</Text> : null}
            <View style={styles.postViewerComments}>
              {post.comments.map(item => (
                <Text key={item.id} style={styles.postViewerComment}>
                  <Text style={styles.postViewerCaptionName}>{item.author.profile?.displayName || item.author.username} </Text>{item.text}
                </Text>
              ))}
            </View>
            <View style={styles.postCommentComposer}>
              <TextInput value={comment} onChangeText={setComment} placeholder="Add a comment…" placeholderTextColor={colors.muted} maxLength={1000} style={styles.postCommentInput} />
              <Pressable accessibilityRole="button" disabled={!comment.trim() || busy} onPress={() => void submitComment()} style={styles.postCommentButton}>
                <Text style={styles.postCommentButtonText}>{busy ? '…' : 'Post'}</Text>
              </Pressable>
            </View>
          </ScrollView>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
      </KeyboardAvoidingScreen>
    </Modal>
  );
}

function MemberProfileModal({
  userId,
  onClose,
  onMessage,
  onChanged,
}: {
  userId: string | null;
  onClose: () => void;
  onMessage: (person: ConversationPerson) => void;
  onChanged?: () => void;
}) {
  const [person, setPerson] = useState<SocialUser | null>(null);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!userId) {
      setPerson(null);
      setPosts([]);
      return () => { active = false; };
    }
    setLoading(true);
    setError('');
    void Promise.all([
      api.request<SocialUser>(`/social/users/${userId}`),
      api.request<SocialPost[]>(`/social/users/${userId}/posts`),
    ]).then(([result, userPosts]) => {
      if (active) {
        setPerson(result);
        setPosts(userPosts);
      }
    }).catch(issue => {
      if (active) setError(issue instanceof Error ? issue.message : 'Unable to load this profile.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [userId]);

  async function toggleFollow() {
    if (!person || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.request(`/social/follow/${person.id}`, { method: person.isFollowing ? 'DELETE' : 'POST' });
      setPerson(await api.request<SocialUser>(`/social/users/${person.id}`));
      onChanged?.();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to update your following list.');
    } finally {
      setBusy(false);
    }
  }

  function startMessage() {
    if (!person) return;
    const recipient: ConversationPerson = {
      id: person.id,
      username: person.username,
      profile: person.profile
        ? {
            displayName: person.profile.displayName,
            course: person.profile.course || null,
            academicYear: person.profile.academicYear || null,
            avatarUrl: person.profile.avatarUrl,
          }
        : null,
    };
    onClose();
    onMessage(recipient);
  }

  return (
    <Modal visible={Boolean(userId)} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modalScreen}>
        <View style={[styles.modalHeader, styles.publicProfileHeader]}>
          <View>
            <Text style={[styles.modalTitle, styles.publicProfileHeaderTitle]} numberOfLines={1}>{person ? `@${person.username}` : 'Member profile'}</Text>
            <Text style={[styles.modalSubtitle, styles.publicProfileHeaderSubtitle]}>EKUSA community</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close profile" onPress={onClose} style={styles.modalClose}><Text style={styles.modalCloseText}>×</Text></Pressable>
        </View>
        {loading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
        {person ? (
          <ScrollView contentContainerStyle={styles.publicProfileContent}>
            <View style={styles.publicProfileCard}>
              <View style={styles.publicProfileSummary}>
                <View style={styles.publicProfileAvatar}>
                  <View style={styles.publicProfileAvatarRing}>
                    <Avatar size={90} name={person.profile?.displayName || person.username} uri={person.profile?.avatarUrl} />
                  </View>
                </View>
                <View style={styles.publicProfileStats}>
                  <View style={styles.publicProfileStat}>
                    <Text style={styles.publicProfileStatValue}>{person.followerCount ?? 0}</Text>
                    <Text style={styles.publicProfileStatLabel}>{person.followerCount === 1 ? 'follower' : 'followers'}</Text>
                  </View>
                  <View style={styles.publicProfileStatDivider} />
                  <View style={styles.publicProfileStat}>
                    <Text style={styles.publicProfileStatValue}>{person.followingCount ?? 0}</Text>
                    <Text style={styles.publicProfileStatLabel}>following</Text>
                  </View>
                </View>
              </View>
              <View style={styles.publicProfileIdentity}>
                <Text style={styles.publicProfileName}>{person.profile?.displayName || person.username}</Text>
                {person.profile?.course || person.profile?.academicYear ? (
                  <Text style={styles.publicProfileHandle}>
                    {[person.profile.course, person.profile.academicYear].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}
                {person.profile?.bio ? <Text style={styles.publicProfileBio}>{person.profile.bio}</Text> : null}
                {person.profile?.instagramHandle || person.profile?.tiktokHandle ? (
                  <View style={styles.socialLinks}>
                    {person.profile.instagramHandle ? (
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => openSocialProfile('instagram', person.profile!.instagramHandle!)}
                        style={styles.socialLinkButton}
                      >
                        <Text style={styles.socialLinkText}>Instagram · @{person.profile.instagramHandle.replace(/^@/, '')}</Text>
                      </Pressable>
                    ) : null}
                    {person.profile.tiktokHandle ? (
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => openSocialProfile('tiktok', person.profile!.tiktokHandle!)}
                        style={styles.socialLinkButton}
                      >
                        <Text style={styles.socialLinkText}>TikTok · @{person.profile.tiktokHandle.replace(/^@/, '')}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                {person.isFriend ? (
                  <View style={styles.friendBadge}>
                    <SocialUiIcon name="star" size={13} color={colors.deep} />
                    <Text style={styles.friendBadgeText}>Friends</Text>
                  </View>
                ) : person.isFollowedBy ? (
                  <Text style={styles.followsYouLabel}>Follows you</Text>
                ) : null}
              </View>
              <View style={styles.publicProfileActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void toggleFollow()}
                  style={[styles.profileActionButton, person.isFollowing && styles.followButtonFollowing]}
                >
                  <Text style={[styles.profileActionButtonText, person.isFollowing && styles.followButtonFollowingText]}>
                    {busy ? 'Please wait…' : person.isFollowing ? 'Following' : 'Follow'}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={startMessage} style={[styles.profileActionButton, styles.profileActionPrimary]}>
                  <Text style={[styles.profileActionButtonText, styles.profileActionPrimaryText]}>Message</Text>
                </Pressable>
              </View>
            </View>
            <View style={styles.publicProfileGalleryCard}>
              <View style={styles.publicProfileGalleryHeader}>
                <View>
                  <Text style={styles.publicProfileGalleryTitle}>Photo posts</Text>
                  <Text style={styles.publicProfileGallerySubtitle}>{posts.length} photo posts</Text>
                </View>
                <AppIcon name="image-multiple-outline" size={22} color={colors.deep} />
              </View>
              {loading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
              <SocialPostGrid posts={posts} onSelect={setSelectedPostId} emptyText="No photo posts yet." />
            </View>
          </ScrollView>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
      </SafeAreaView>
      <SocialPostViewerModal postId={selectedPostId} onClose={() => setSelectedPostId(null)} />
    </Modal>
  );
}

function StoryViewerCard({
  story,
  onClose,
  onViewProfile,
  showProfileLink,
  showViewerCount,
}: {
  story: SocialStatus;
  onClose: () => void;
  onViewProfile: () => void;
  showProfileLink: boolean;
  showViewerCount: boolean;
}) {
  const name = story.author.profile?.displayName || story.author.username;
  const timestamp = new Date(story.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  return (
    <View style={styles.storyViewerCard}>
      <View pointerEvents="none" style={styles.storyGlowBlue} />
      <View pointerEvents="none" style={styles.storyGlowViolet} />
      <View pointerEvents="none" style={styles.storyGlowMint} />
      <View style={styles.storyViewerHeader}>
        <Pressable accessibilityRole="button" onPress={onViewProfile} style={styles.storyViewerByline}>
          <Avatar size={44} name={name} uri={story.author.profile?.avatarUrl} story storyViewed={story.viewedByMe} />
          <View style={styles.storyViewerNameBlock}>
            <Text style={styles.storyViewerName}>{name}</Text>
            <Text style={styles.storyViewerMeta}>@{story.author.username} · {timestamp}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Close status" onPress={onClose} style={styles.storyViewerClose}>
          <Text style={styles.storyViewerCloseText}>×</Text>
        </Pressable>
      </View>
      <View style={styles.storyArtworkLabel}>
        <View style={styles.storyArtworkAccent} />
        <Text style={styles.storyArtworkEyebrow}>EKUSA · STATUS</Text>
      </View>
      {story.imageUrl ? (
        <Image source={{ uri: resolveApiAssetUrl(story.imageUrl) || undefined }} style={styles.storyViewerImage} resizeMode="contain" />
      ) : null}
      {story.text ? (
        <ScrollView style={styles.storyViewerMessageScroll} showsVerticalScrollIndicator={false}>
          <Text style={styles.storyViewerText}>{story.text}</Text>
        </ScrollView>
      ) : null}
      <View style={styles.storyViewerFooter}>
        <Text style={styles.storyViewerMeta}>{showViewerCount ? `${story.viewerCount || 0} views · ` : ''}{story.imageUrl ? 'PHOTO' : 'TEXT'} · 24 HOURS</Text>
        {showProfileLink ? (
          <Pressable accessibilityRole="button" onPress={onViewProfile}>
            <Text style={styles.storyViewProfileText}>View profile ↗</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

type ThreadMessage = {
  id: string;
  conversationId?: string;
  senderId: string;
  text: string | null;
  createdAt: string;
  sender?: { id: string; username: string; profile: { displayName: string } | null };
  receipts?: { userId: string; deliveredAt: string | null; readAt: string | null; viewedAt?: string | null }[];
  attachments?: {
    id: string;
    mimeType: string;
    sizeBytes: number;
    viewOnce: boolean;
    viewedByMe: boolean;
  }[];
  deliveryState?: 'sending';
};

type PresenceState = {
  online: boolean;
  lastSeenAt: string | null;
};

function mergeMessageReceipt(
  message: ThreadMessage,
  userId: string,
  update: Partial<{ deliveredAt: string | null; readAt: string | null }>,
): ThreadMessage {
  const receipts = message.receipts || [];
  const existing = receipts.find(receipt => receipt.userId === userId);
  const nextReceipt = {
    userId,
    deliveredAt: update.deliveredAt ?? existing?.deliveredAt ?? null,
    readAt: update.readAt ?? existing?.readAt ?? null,
  };
  return {
    ...message,
    receipts: existing
      ? receipts.map(receipt => receipt.userId === userId ? nextReceipt : receipt)
      : [...receipts, nextReceipt],
  };
}

function bytesToImageDataUri(bytes: Uint8Array, mimeType: string) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
    throw new Error('The server returned an unsupported image format.');
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const chunks: string[] = [];
  const chunkSize = 3 * 8192;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const end = Math.min(offset + chunkSize, bytes.length);
    let encoded = '';
    for (let index = offset; index < end; index += 3) {
      const first = bytes[index];
      const second = bytes[index + 1];
      const third = bytes[index + 2];
      encoded += alphabet[first >> 2];
      encoded += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
      encoded += second === undefined ? '=' : alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)];
      encoded += third === undefined ? '=' : alphabet[third & 63];
    }
    chunks.push(encoded);
  }
  return `data:${mimeType};base64,${chunks.join('')}`;
}

function ChatMessageAttachment({
  userId,
  conversationId,
  attachment,
  isMine,
  onViewOnceOpened,
}: {
  userId: string;
  conversationId: string;
  attachment: NonNullable<ThreadMessage['attachments']>[number];
  isMine: boolean;
  onViewOnceOpened: () => void;
}) {
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [viewOnceUri, setViewOnceUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openingViewOnce, setOpeningViewOnce] = useState(false);
  const [imageError, setImageError] = useState('');

  useEffect(() => {
    if (attachment.viewOnce) return;
    let active = true;
    let dispose: (() => void) | undefined;
    async function loadImage() {
      setLoading(true);
      setImageError('');
      try {
        let cached: { uri: string; dispose?: () => void } | null = null;
        try {
          cached = await readCachedMessageImage(userId, attachment.id);
        } catch {
          if (active) setImageError('This image could not be checked in local storage.');
        }
        if (cached) {
          if (active) {
            dispose = cached.dispose;
            setImageUri(cached.uri);
          } else {
            cached.dispose?.();
          }
          return;
        }

        const downloaded = await api.downloadAsset(
          `/conversations/${conversationId}/attachments/${attachment.id}`,
        );
        if (!active) return;
        try {
          const saved = await cacheMessageImage(userId, attachment.id, downloaded.bytes, downloaded.contentType);
          if (active) {
            dispose = saved.dispose;
            setImageUri(saved.uri);
          } else {
            saved.dispose?.();
          }
        } catch {
          setImageUri(bytesToImageDataUri(downloaded.bytes, downloaded.contentType));
          setImageError('This image could not be saved for offline viewing.');
        }
      } catch (issue) {
        if (active) setImageError(issue instanceof Error ? issue.message : 'Unable to load this image.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadImage();
    return () => {
      active = false;
      dispose?.();
    };
  }, [attachment.id, attachment.viewOnce, conversationId, userId]);

  async function openViewOnceImage() {
    if (isMine || attachment.viewedByMe || openingViewOnce) return;
    setOpeningViewOnce(true);
    setImageError('');
    try {
      const downloaded = await api.downloadAsset(
        `/conversations/${conversationId}/attachments/${attachment.id}`,
      );
      if (!downloaded.viewOnceConsumed) throw new Error('This image could not be opened.');
      setViewOnceUri(bytesToImageDataUri(downloaded.bytes, downloaded.contentType));
      onViewOnceOpened();
    } catch (issue) {
      if (issue instanceof ApiError && issue.status === 410) onViewOnceOpened();
      setImageError(issue instanceof Error ? issue.message : 'Unable to open this image.');
    } finally {
      setOpeningViewOnce(false);
    }
  }

  if (attachment.viewOnce) {
    return (
      <View style={styles.chatAttachmentContainer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isMine ? 'View-once image sent' : attachment.viewedByMe ? 'View-once image already opened' : 'Open view-once image'}
          disabled={isMine || attachment.viewedByMe || openingViewOnce}
          onPress={() => void openViewOnceImage()}
          style={styles.viewOnceMessageButton}
        >
          <AppIcon name={attachment.viewedByMe ? 'eye-off-outline' : 'image-outline'} size={20} color="#7DD3FC" />
          <Text style={styles.viewOnceMessageText}>
            {openingViewOnce ? 'Opening…' : isMine ? 'View-once image sent' : attachment.viewedByMe ? 'Photo already opened' : 'Open photo once'}
          </Text>
        </Pressable>
        {imageError ? <Text style={styles.chatAttachmentError}>{imageError}</Text> : null}
        <Modal
          visible={Boolean(viewOnceUri)}
          transparent
          animationType="fade"
          onRequestClose={() => setViewOnceUri(null)}
        >
          <View style={styles.viewOnceViewer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close view-once image"
              onPress={() => setViewOnceUri(null)}
              style={styles.viewOnceClose}
            >
              <AppIcon name="close" size={24} color="#FFFFFF" />
            </Pressable>
            {viewOnceUri ? <Image source={{ uri: viewOnceUri }} style={styles.viewOnceImage} resizeMode="contain" /> : null}
            <Text style={styles.viewOnceViewerLabel}>View once · close to finish viewing</Text>
          </View>
        </Modal>
      </View>
    );
  }

  return (
    <View style={styles.chatAttachmentContainer}>
      {imageUri ? <Image source={{ uri: imageUri }} style={styles.chatAttachmentImage} resizeMode="cover" /> : null}
      {loading && !imageUri ? <ActivityIndicator color="#7DD3FC" /> : null}
      {imageError ? <Text style={styles.chatAttachmentError}>{imageError}</Text> : null}
    </View>
  );
}

function formatPresence(presence?: PresenceState): string {
  if (presence?.online) return 'Online';
  if (!presence?.lastSeenAt) return 'Offline';
  const elapsed = Math.max(0, Date.now() - new Date(presence.lastSeenAt).getTime());
  if (elapsed < 60_000) return 'Last seen just now';
  if (elapsed < 60 * 60_000) return `Last seen ${Math.floor(elapsed / 60_000)}m ago`;
  if (elapsed < 24 * 60 * 60_000) return `Last seen ${Math.floor(elapsed / (60 * 60_000))}h ago`;
  return `Last seen ${new Date(presence.lastSeenAt).toLocaleDateString()}`;
}

function MessageDeliveryStatus({ message, color }: { message: ThreadMessage; color: string }) {
  const receipts = message.receipts || [];
  const isRead = receipts.length > 0 && receipts.every(receipt => receipt.readAt);
  const isDelivered = receipts.length > 0 && receipts.every(receipt => receipt.deliveredAt);
  const label = message.deliveryState === 'sending'
    ? 'Sending'
    : isRead
      ? 'Read'
      : isDelivered
        ? 'Delivered'
        : 'Sent';
  if (message.deliveryState === 'sending') {
    return (
      <View accessibilityRole="text" accessibilityLabel={label} style={styles.messageStatus}>
        <SocialUiIcon name="clock" size={14} color={color} />
      </View>
    );
  }
  const tickColor = isRead ? '#38BDF8' : color;
  return (
    <View accessibilityRole="text" accessibilityLabel={label} style={styles.messageStatus}>
        <Svg width={isDelivered || isRead ? 20 : 12} height={14} viewBox={isDelivered || isRead ? '0 0 20 14' : '0 0 12 14'}>
          <Path d="m1 7 3 3 6-7" fill="none" stroke={tickColor} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
          {isDelivered || isRead
            ? <Path d="m7 7 3 3 6-7" fill="none" stroke={tickColor} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
            : null}
        </Svg>
    </View>
  );
}

function ProfileDetailsModal({
  visible,
  profile,
  onClose,
  onSaved,
}: {
  visible: boolean;
  profile: UserProfile['profile'];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [bio, setBio] = useState('');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [tiktokHandle, setTiktokHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setBio(profile?.bio || '');
    setInstagramHandle(profile?.instagramHandle || '');
    setTiktokHandle(profile?.tiktokHandle || '');
    setError('');
  }, [visible, profile]);

  async function saveProfileDetails() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api.request('/profiles/me', {
        method: 'PATCH',
        body: JSON.stringify({
          bio: bio.trim(),
          instagramHandle: instagramHandle.trim().replace(/^@/, ''),
          tiktokHandle: tiktokHandle.trim().replace(/^@/, ''),
        }),
      });
      await onSaved();
      onClose();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to save your profile details.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingScreen style={styles.modalScreen}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>Edit bio and links</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close profile editor" onPress={onClose} style={styles.modalClose}>
            <Text style={styles.modalCloseText}>×</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.profileEditorContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.profileEditorLabel}>Bio</Text>
          <TextInput
            accessibilityLabel="Bio"
            editable={!busy}
            maxLength={500}
            multiline
            onChangeText={setBio}
            placeholder="Tell people a little about yourself"
            placeholderTextColor={colors.muted}
            style={[styles.profileEditorInput, styles.profileEditorBioInput]}
            textAlignVertical="top"
            value={bio}
          />
          <Text style={styles.profileEditorCount}>{bio.length}/500</Text>
          <Text style={styles.profileEditorLabel}>Instagram username</Text>
          <TextInput
            accessibilityLabel="Instagram username"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            maxLength={31}
            onChangeText={setInstagramHandle}
            placeholder="@username"
            placeholderTextColor={colors.muted}
            style={styles.profileEditorInput}
            value={instagramHandle}
          />
          <Text style={styles.profileEditorHint}>Add your username, not the full link.</Text>
          <Text style={styles.profileEditorLabel}>TikTok username</Text>
          <TextInput
            accessibilityLabel="TikTok username"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            maxLength={31}
            onChangeText={setTiktokHandle}
            placeholder="@username"
            placeholderTextColor={colors.muted}
            style={styles.profileEditorInput}
            value={tiktokHandle}
          />
          {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void saveProfileDetails()}
            style={[styles.authSubmit, busy && styles.buttonDisabled]}
          >
            <Text style={styles.authSubmitText}>{busy ? 'Saving…' : 'Save profile'}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingScreen>
    </Modal>
  );
}

function MessagesScreen({
  isTabActive,
  currentUserId,
  onUnreadCountChange,
  startConversationWith,
  onConversationRequestHandled,
}: {
  isTabActive: boolean;
  currentUserId: string;
  onUnreadCountChange: React.Dispatch<React.SetStateAction<number>>;
  startConversationWith: ConversationPerson | null;
  onConversationRequestHandled: React.Dispatch<React.SetStateAction<ConversationPerson | null>>;
}) {
  const { socket, error: socketError, presenceByUser } = useContext(MessagingSocketContext);
  const [inner, setInner] = useState<'Inbox' | 'Forum' | 'Announcements'>('Inbox');
  const [search, setSearch] = useState('');
  const [messages, setMessages] = useState<ConversationItem[]>([]);
  const [typingUsers, setTypingUsers] = useState<Set<string>>(() => new Set());
  const [socketConnected, setSocketConnected] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [loadingInbox, setLoadingInbox] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [people, setPeople] = useState<ConversationPerson[]>([]);
  const [peopleSearch, setPeopleSearch] = useState('');
  const [loadingPeople, setLoadingPeople] = useState(false);
  const [startingWith, setStartingWith] = useState('');
  const [pickerError, setPickerError] = useState('');
  const [thread, setThread] = useState<{ id: string; person: ConversationPerson } | null>(null);
  const [threadMessages, setThreadMessages] = useState<ThreadMessage[]>([]);
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');
  const [threadText, setThreadText] = useState('');
  const [pendingImage, setPendingImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [viewOnce, setViewOnce] = useState(false);
  const [imagePreviewOpen, setImagePreviewOpen] = useState(false);
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [threadSettingsOpen, setThreadSettingsOpen] = useState(false);
  const [expandedAppearanceSections, setExpandedAppearanceSections] = useState<Set<AppearanceSectionId>>(() => new Set());
  const [threadAppearance, setThreadAppearance] = useState<ChatAppearance>(DEFAULT_CHAT_APPEARANCE);
  const [appearanceBusy, setAppearanceBusy] = useState(false);
  const [appearanceError, setAppearanceError] = useState('');
  const [colorDrafts, setColorDrafts] = useState<ChatColorPalette>(() => paletteFor(DEFAULT_CHAT_APPEARANCE));
  const [colorPickerKey, setColorPickerKey] = useState<keyof ChatColorPalette | null>(null);
  const peopleRequestId = useRef(0);
  const threadMessagesRef = useRef<ThreadMessage[]>([]);
  const typingStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingConversationId = useRef<string | null>(null);

  function updateThreadMessages(update: (current: ThreadMessage[]) => ThreadMessage[]) {
    const next = update(threadMessagesRef.current);
    threadMessagesRef.current = next;
    setThreadMessages(next);
    return next;
  }

  function applyConversationRead(conversationId: string, userId: string, readAt: string) {
    updateThreadMessages(current => current.map(message => (
      message.conversationId === conversationId && message.senderId !== userId
        ? mergeMessageReceipt(message, userId, { deliveredAt: readAt, readAt })
        : message
    )));
  }

  function stopTyping() {
    if (typingStopTimer.current) clearTimeout(typingStopTimer.current);
    typingStopTimer.current = null;
    const conversationId = typingConversationId.current;
    if (conversationId) socket?.emit('typing.stop', { conversationId });
    typingConversationId.current = null;
  }

  function updateThreadText(value: string) {
    setThreadText(value);
    if (!thread || !socket?.connected) return;
    const conversationId = thread.id;
    if (value.trim()) {
      if (typingConversationId.current !== conversationId) {
        typingConversationId.current = conversationId;
        socket.emit('typing.start', { conversationId });
      }
      if (typingStopTimer.current) clearTimeout(typingStopTimer.current);
      typingStopTimer.current = setTimeout(() => {
        if (typingConversationId.current === conversationId) stopTyping();
      }, 1200);
    } else {
      stopTyping();
    }
  }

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

  useEffect(() => {
    void loadInbox();
  }, []);

  const loadInboxRef = useRef(loadInbox);
  useEffect(() => {
    loadInboxRef.current = loadInbox;
  });

  useEffect(() => {
    if (!socket) {
      setSocketConnected(false);
      return;
    }

    const handleConnect = () => setSocketConnected(true);
    const handleDisconnect = () => setSocketConnected(false);
    const handleTypingStarted = (payload: { conversationId: string; userId: string }) => {
      if (payload.userId === currentUserId) return;
      setTypingUsers(current => new Set(current).add(`${payload.conversationId}:${payload.userId}`));
    };
    const handleTypingStopped = (payload: { conversationId: string; userId: string }) => {
      setTypingUsers(current => {
        const next = new Set(current);
        next.delete(`${payload.conversationId}:${payload.userId}`);
        return next;
      });
    };
    const handleDelivered = (payload: { messageId: string; userId: string; deliveredAt: string }) => {
      updateThreadMessages(current => current.map(message => (
        message.id === payload.messageId
          ? mergeMessageReceipt(message, payload.userId, { deliveredAt: payload.deliveredAt })
          : message
      )));
    };
    const handleMessageRead = (payload: { messageId: string; userId: string; readAt: string }) => {
      updateThreadMessages(current => current.map(message => (
        message.id === payload.messageId
          ? mergeMessageReceipt(message, payload.userId, { deliveredAt: payload.readAt, readAt: payload.readAt })
          : message
      )));
    };
    const handleConversationRead = (payload: { conversationId: string; userId: string; readAt: string }) => {
      applyConversationRead(payload.conversationId, payload.userId, payload.readAt);
    };
    const handleMessageReceived = (message: ThreadMessage) => {
      if (!message?.id || !message.conversationId) return;
      if (thread?.id === message.conversationId) {
        updateThreadMessages(current => current.some(existing => existing.id === message.id)
          ? current.map(existing => existing.id === message.id
            ? { ...message, receipts: message.receipts ?? existing.receipts }
            : existing)
          : [...current, message]);
        if (message.senderId !== currentUserId && isTabActive) {
          void api.request(`/conversations/${message.conversationId}/read`, { method: 'POST' }).then(() => {
            applyConversationRead(message.conversationId!, currentUserId, new Date().toISOString());
          }).catch(issue => {
            setThreadError(issue instanceof Error ? issue.message : 'Unable to mark the new message as read.');
          });
        }
      }
      void loadInboxRef.current();
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('typing.started', handleTypingStarted);
    socket.on('typing.stopped', handleTypingStopped);
    socket.on('message.received', handleMessageReceived);
    socket.on('message.delivered', handleDelivered);
    socket.on('message.read', handleMessageRead);
    socket.on('conversation.read', handleConversationRead);
    if (socket.connected) handleConnect();

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('typing.started', handleTypingStarted);
      socket.off('typing.stopped', handleTypingStopped);
      socket.off('message.received', handleMessageReceived);
      socket.off('message.delivered', handleDelivered);
      socket.off('message.read', handleMessageRead);
      socket.off('conversation.read', handleConversationRead);
      setSocketConnected(false);
    };
  }, [socket, currentUserId, thread?.id, isTabActive]);

  useEffect(() => {
    if (socket && socketConnected && thread) {
      socket.emit('conversation.join', { conversationId: thread.id });
    }
  }, [socket, socketConnected, thread?.id]);

  useEffect(() => {
    const conversationId = thread?.id;
    return () => {
      if (typingStopTimer.current) clearTimeout(typingStopTimer.current);
      typingStopTimer.current = null;
      if (conversationId && typingConversationId.current === conversationId) {
        socket?.emit('typing.stop', { conversationId });
        typingConversationId.current = null;
      }
    };
  }, [socket, thread?.id]);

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
    setThreadSearchOpen(false);
    setThreadSearchQuery('');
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
      setPendingImage(null);
      setViewOnce(false);
      setThread({ id: conversation.id, person });
      setThreadSettingsOpen(false);
      setThreadAppearance(appearance);
      setColorDrafts(paletteFor(appearance));
      setAppearanceError(appearanceLoadError);
      setThreadError('');
      const initialMessages = await api.request<ThreadMessage[]>(`/conversations/${conversation.id}/messages`);
      updateThreadMessages(() => initialMessages);
      await api.request(`/conversations/${conversation.id}/read`, { method: 'POST' });
      applyConversationRead(conversation.id, currentUserId, new Date().toISOString());
      await loadInbox();
    } catch (issue) {
      const message = issue instanceof Error ? issue.message : 'Unable to start this conversation.';
      if (pickerOpen) setPickerError(message);
      else setLoadError(message);
    } finally {
      setStartingWith('');
    }
  }

  useEffect(() => {
    if (!startConversationWith) return;
    void openThread(startConversationWith).finally(() => onConversationRequestHandled(null));
  }, [startConversationWith, onConversationRequestHandled]);

  useEffect(() => {
    if (!thread || !isTabActive) return;
    let active = true;
    let refreshing = false;
    const refreshMessages = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const remoteMessages = await api.request<ThreadMessage[]>(`/conversations/${thread.id}/messages`);
        if (!active) return;
        const remoteIds = new Set(remoteMessages.map(message => message.id));
        updateThreadMessages(current => [
          ...remoteMessages,
          ...current.filter(message => message.deliveryState === 'sending' && !remoteIds.has(message.id)),
        ]);
        setThreadError('');
      } catch (issue) {
        if (active) {
          setThreadError(issue instanceof Error ? issue.message : 'Unable to refresh message status.');
        }
      } finally {
        refreshing = false;
      }
    };
    const interval = setInterval(() => void refreshMessages(), 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [thread?.id, isTabActive]);

  async function updateThreadAppearance(update: Partial<ChatAppearance>) {
    if (!thread || appearanceBusy) return;
    const updated = { ...threadAppearance, ...update };
    setAppearanceBusy(true);
    setAppearanceError('');
    try {
      await writeChatAppearance(currentUserId, thread.id, updated);
      setThreadAppearance(updated);
      if (update.theme !== undefined || update.customPalette !== undefined) {
        setColorDrafts(paletteFor(updated));
      }
    } catch (issue) {
      setAppearanceError(issue instanceof Error ? issue.message : 'Unable to save this chat appearance.');
    } finally {
      setAppearanceBusy(false);
    }
  }

  function toggleAppearanceSection(section: AppearanceSectionId) {
    setExpandedAppearanceSections(current => {
      const next = new Set(current);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  }

  function renderAppearanceSectionHeader(section: AppearanceSectionId, title: string) {
    const expanded = expandedAppearanceSections.has(section);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => toggleAppearanceSection(section)}
        style={styles.appearanceSectionHeader}
      >
        <Text style={styles.appearanceSectionTitle}>{title}</Text>
        <AppIcon name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.secondary} />
      </Pressable>
    );
  }

  function updateColorDraft(key: keyof ChatColorPalette, value: string) {
    setColorDrafts(current => ({ ...current, [key]: value }));
    setColorPickerKey(null);
  }

  async function applyCustomPalette() {
    await updateThreadAppearance({ customPalette: { ...colorDrafts } });
  }

  function resetCustomPalette() {
    setColorDrafts(chatThemes[threadAppearance.theme].colors);
    setColorPickerKey(null);
    void updateThreadAppearance({ customPalette: null });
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

  async function chooseMessageImage() {
    if (threadBusy) return;
    setThreadError('');
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) throw new Error('Allow photo access to attach an image.');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (!result.canceled) {
        setPendingImage(result.assets[0]);
        setViewOnce(false);
        setImagePreviewOpen(false);
      }
    } catch (issue) {
      setThreadError(issue instanceof Error ? issue.message : 'Unable to select an image.');
    }
  }

  function markAttachmentViewed(messageId: string, attachmentId: string) {
    if (!thread) return;
    const updatedMessages = updateThreadMessages(current => current.map(message => (
      message.id === messageId
        ? {
            ...message,
            attachments: message.attachments?.map(attachment => (
              attachment.id === attachmentId ? { ...attachment, viewedByMe: true } : attachment
            )),
          }
        : message
    )));
    void api.persistResponse(`/conversations/${thread.id}/messages`, updatedMessages);
  }

  async function sendThreadMessage() {
    const text = threadText.trim();
    const imageToSend = pendingImage;
    const sendViewOnce = viewOnce && Boolean(imageToSend);
    if (!thread || (!text && !imageToSend) || threadBusy) return;
    stopTyping();
    const optimisticId = imageToSend ? null : `pending-${Date.now()}`;
    if (optimisticId) {
      updateThreadMessages(current => [...current, {
        id: optimisticId,
        senderId: currentUserId,
        text,
        createdAt: new Date().toISOString(),
        deliveryState: 'sending',
      }]);
    }
    setThreadBusy(true);
    setThreadError('');
    try {
      let body: FormData | string;
      if (imageToSend) {
        const formData = new FormData();
        formData.append('conversationId', thread.id);
        if (text) formData.append('text', text);
        formData.append('viewOnce', String(sendViewOnce));
        await appendImageAsset(formData, 'file', imageToSend, 'message-image.jpg');
        body = formData;
      } else {
        body = JSON.stringify({ conversationId: thread.id, text });
      }
      const sent = await api.request<ThreadMessage>('/messages', {
        method: 'POST',
        body,
      }, imageToSend ? { timeoutMs: 60_000 } : {});
      const updatedMessages = updateThreadMessages(current => {
        const existing = current.find(message => message.id === sent.id);
        return [
          ...current.filter(message => message.id !== optimisticId && message.id !== sent.id),
          { ...sent, receipts: sent.receipts ?? existing?.receipts },
        ];
      });
      await api.persistResponse(`/conversations/${thread.id}/messages`, updatedMessages);
      setThreadText(current => current.trim() === text ? '' : current);
      setPendingImage(current => current === imageToSend ? null : current);
      setViewOnce(false);
      setImagePreviewOpen(false);
      void loadInbox();
    } catch (issue) {
      if (optimisticId) updateThreadMessages(current => current.filter(message => message.id !== optimisticId));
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
  const activeChatTheme = paletteFor(threadAppearance);
  const activeThreadPresence = thread ? presenceByUser[thread.person.id] : undefined;
  const activeThreadTyping = Boolean(thread && typingUsers.has(`${thread.id}:${thread.person.id}`));
  const activeWallpaperOption = chatWallpaperOptions.find(option => option.id === threadAppearance.wallpaperStyle);
  const activeWallpaperSource = threadAppearance.wallpaperStyle === 'photo'
    ? threadAppearance.wallpaperUri ? { uri: threadAppearance.wallpaperUri } : null
    : activeWallpaperOption?.source ?? null;
  const normalizedThreadSearch = threadSearchQuery.trim().toLowerCase();
  const visibleThreadMessages = [...threadMessages]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .filter(message => !normalizedThreadSearch || (message.text || '').toLowerCase().includes(normalizedThreadSearch));
  const renderColorControl = ({ key, label }: { key: keyof ChatColorPalette; label: string }) => (
    <View key={key} style={styles.chatColorField}>
      <Text style={styles.chatColorLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Choose ${label.toLowerCase()} color`}
        accessibilityState={{ expanded: colorPickerKey === key, disabled: appearanceBusy }}
        disabled={appearanceBusy}
        onPress={() => setColorPickerKey(current => current === key ? null : key)}
        style={styles.chatColorChoice}
      >
        <View style={[styles.chatColorPreview, { backgroundColor: colorDrafts[key] }]} />
        <Text style={styles.chatColorChoiceText}>
          {chatColorOptions.find(option => option.value === colorDrafts[key])?.label ?? 'Custom'}
        </Text>
        <AppIcon name={colorPickerKey === key ? 'chevron-up' : 'chevron-down'} size={16} color={colors.secondary} />
      </Pressable>
      {colorPickerKey === key ? (
        <View style={styles.chatColorOptions}>
          {chatColorOptions.map(option => (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: colorDrafts[key] === option.value, disabled: appearanceBusy }}
              disabled={appearanceBusy}
              onPress={() => updateColorDraft(key, option.value)}
              style={[
                styles.chatColorOption,
                colorDrafts[key] === option.value && styles.chatColorOptionSelected,
              ]}
            >
              <View style={[styles.chatColorOptionSwatch, { backgroundColor: option.value }]} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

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
          {socketError ? <Text accessibilityRole="alert" style={styles.inlineError}>Live updates unavailable: {socketError}</Text> : null}
          <ScrollView contentContainerStyle={[styles.listContent, styles.inboxListContent]}>
            {loadingInbox ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
            {!loadingInbox && visibleConversations.length ? visibleConversations.map(conversation => {
              const person = otherParticipant(conversation);
              if (!person) return null;
              const presence = presenceByUser[person.id];
              const isTyping = typingUsers.has(`${conversation.id}:${person.id}`);
              return (
                <View key={conversation.id} style={styles.conversationRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`View ${displayPerson(person)}'s profile`}
                    onPress={() => setSelectedProfileId(person.id)}
                    style={styles.conversationAvatar}
                  >
                    <Avatar
                      name={displayPerson(person)}
                      size={50}
                      uri={person.profile?.avatarUrl}
                    />
                    {conversation.unreadCount > 0 ? (
                      <View style={styles.avatarUnreadBadge}>
                        <Text style={styles.avatarUnreadBadgeText}>{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Open chat with ${displayPerson(person)}`}
                    onPress={() => void openThread(person)}
                    style={styles.conversationSummary}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={styles.rowTitle}>{displayPerson(person)}</Text>
                      <Text style={styles.cardMeta}>{conversation.lastMessage ? new Date(conversation.lastMessage.createdAt).toLocaleDateString() : ''}</Text>
                    </View>
                    <View
                      accessibilityRole="text"
                      accessibilityLabel={isTyping ? 'Typing' : formatPresence(presence)}
                      style={[styles.presenceDot, (presence?.online || isTyping) && styles.presenceDotOnline]}
                    />
                    <Text numberOfLines={1} style={[styles.cardBody, isTyping && styles.typingPresenceText]}>
                      {isTyping
                        ? 'Typing…'
                        : conversation.lastMessage?.text
                          || (conversation.lastMessage?.attachments?.length
                            ? conversation.lastMessage.attachments.some(attachment => attachment.viewOnce) ? 'View-once photo' : 'Photo'
                            : 'Start a conversation')}
                    </Text>
                  </Pressable>
                </View>
              );
            }) : null}
            {!loadingInbox && !visibleConversations.length && !loadError ? (
              <View style={styles.emptyState}>
                <View style={styles.emptyIcon}><SocialUiIcon name="forum" size={30} color={colors.deep} /></View>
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
            <SocialUiIcon name="add" size={19} color={colors.white} />
            <Text style={styles.newConversationLabel}>New message</Text>
          </Pressable>
        </>
      ) : inner === 'Forum' ? (
        <ForumSection />
      ) : <AnnouncementsSection />}
      <Modal visible={pickerOpen} animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <KeyboardAvoidingScreen style={styles.modalScreen}>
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
          <ScrollView contentContainerStyle={[styles.listContent, styles.seamlessListContent]} keyboardShouldPersistTaps="handled">
            {!loadingPeople && people.map(person => (
              <Pressable
                key={person.id}
                accessibilityRole="button"
                disabled={Boolean(startingWith)}
                onPress={() => void openThread(person)}
                style={styles.conversationRow}
              >
                <Avatar
                  name={displayPerson(person)}
                  size={48}
                  uri={person.profile?.avatarUrl}
                />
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
        </KeyboardAvoidingScreen>
      </Modal>
      <MemberProfileModal
        userId={selectedProfileId}
        onClose={() => setSelectedProfileId(null)}
        onMessage={person => {
          setSelectedProfileId(null);
          void openThread(person);
        }}
      />
      <Modal
        visible={Boolean(thread)}
        animationType="slide"
        onRequestClose={() => {
          setThread(null);
          setPendingImage(null);
          setViewOnce(false);
          setThreadSearchOpen(false);
          setThreadSearchQuery('');
        }}
      >
        <KeyboardAvoidingScreen style={styles.modalScreen}>
          <View style={styles.threadModalHeader}>
            <View style={styles.threadHeading}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to messages"
                onPress={() => {
                  setThread(null);
                  setPendingImage(null);
                  setViewOnce(false);
                  setThreadSearchOpen(false);
                  setThreadSearchQuery('');
                }}
                style={styles.threadHeaderButton}
              >
                <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
                  <Path d="M19 12H5m7 7-7-7 7-7" stroke="#F8FAFC" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
              </Pressable>
              <Avatar
                name={thread ? displayPerson(thread.person) : 'E'}
                size={42}
                uri={thread?.person.profile?.avatarUrl}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (!thread) return;
                  const personId = thread.person.id;
                  setThread(null);
                  setPendingImage(null);
                  setViewOnce(false);
                  setSelectedProfileId(personId);
                }}
                style={styles.threadHeadingText}
              >
                <Text style={[styles.modalTitle, styles.threadHeaderTitle]} numberOfLines={1}>{thread ? displayPerson(thread.person) : ''}</Text>
                <View style={styles.threadPresence}>
                  <View style={[styles.presenceDot, styles.threadPresenceDot, activeThreadPresence?.online && styles.presenceDotOnline]} />
                  <Text style={[styles.modalSubtitle, styles.threadPresenceText, activeThreadTyping && styles.threadTypingPresenceText]}>
                    {activeThreadTyping ? 'Typing…' : formatPresence(activeThreadPresence)}
                  </Text>
                </View>
              </Pressable>
            </View>
            <View style={styles.threadHeaderActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={threadSearchOpen ? 'Close message search' : 'Search messages'}
                accessibilityState={{ selected: threadSearchOpen }}
                onPress={() => {
                  const opening = !threadSearchOpen;
                  setThreadSearchOpen(opening);
                  if (opening) {
                    setThreadSettingsOpen(false);
                    setExpandedAppearanceSections(new Set());
                  } else {
                    setThreadSearchQuery('');
                  }
                }}
                style={[styles.threadHeaderButton, threadSearchOpen && styles.threadHeaderButtonActive]}
              >
                <AppIcon name={threadSearchOpen ? 'close' : 'magnify'} size={threadSearchOpen ? 23 : 35} color={colors.deep} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={threadSettingsOpen ? 'Close chat appearance settings' : 'Customize chat appearance'}
                onPress={() => {
                  const opening = !threadSettingsOpen;
                  setThreadSettingsOpen(opening);
                  setExpandedAppearanceSections(new Set());
                  if (opening) {
                    setThreadSearchOpen(false);
                    setThreadSearchQuery('');
                  }
                  setAppearanceError('');
                }}
                style={[styles.threadHeaderButton, threadSettingsOpen && styles.threadHeaderButtonActive]}
              >
                {threadSettingsOpen ? (
                  <AppIcon name="check" size={21} color="#FFFFFF" />
                ) : (
                  <ChatAppearanceIcon />
                )}
              </Pressable>
            </View>
          </View>
          {threadSearchOpen && !threadSettingsOpen ? (
            <View style={styles.threadSearchBar}>
              <AppIcon name="magnify" size={19} color="#7DD3FC" />
              <TextInput
                accessibilityLabel="Search messages"
                value={threadSearchQuery}
                onChangeText={setThreadSearchQuery}
                placeholder="Search in this conversation"
                placeholderTextColor="#CBD5E1"
                autoCapitalize="none"
                returnKeyType="search"
                style={styles.threadSearchInput}
              />
              {normalizedThreadSearch ? (
                <>
                  <Text style={styles.threadSearchCount}>{visibleThreadMessages.length} found</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Clear message search" onPress={() => setThreadSearchQuery('')} style={styles.threadSearchClear}>
                    <AppIcon name="close" size={16} color="#F8FAFC" />
                  </Pressable>
                </>
              ) : null}
            </View>
          ) : null}
          {threadSettingsOpen ? (
            <ScrollView contentContainerStyle={styles.appearancePanel}>
              <Text style={styles.appearanceTitle}>Chat appearance</Text>
              <Text style={styles.appearanceDescription}>These choices apply only to this conversation and stay on this device.</Text>
              {appearanceError ? <Text accessibilityRole="alert" style={styles.inlineError}>{appearanceError}</Text> : null}
              {renderAppearanceSectionHeader('bubbleStyle', 'Bubble style')}
              {expandedAppearanceSections.has('bubbleStyle') ? bubbleStyles.map(option => (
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
                  {threadAppearance.bubbleStyle === option.id ? <AppIcon name="check-circle" size={20} color={colors.deep} /> : null}
                </Pressable>
              )) : null}
              {renderAppearanceSectionHeader('chatTheme', 'Chat theme')}
              {expandedAppearanceSections.has('chatTheme') ? (
                <View style={styles.chatThemeGrid}>
                  {(Object.keys(chatThemes) as ChatTheme[]).map(theme => (
                    <Pressable
                      key={theme}
                      accessibilityRole="button"
                      accessibilityLabel={`${chatThemes[theme].label} theme`}
                      accessibilityState={{ selected: threadAppearance.theme === theme, disabled: appearanceBusy }}
                      disabled={appearanceBusy}
                      onPress={() => void updateThreadAppearance({ theme, customPalette: null })}
                      style={[styles.chatThemeOption, threadAppearance.theme === theme && !threadAppearance.customPalette && styles.appearanceOptionSelected]}
                    >
                      <View style={styles.chatThemeSwatches}>
                        <View style={[styles.chatThemeSwatch, { backgroundColor: chatThemes[theme].colors.outgoing }]} />
                        <View style={[styles.chatThemeSwatch, styles.chatThemeIncomingSwatch, { backgroundColor: chatThemes[theme].colors.incoming }]} />
                      </View>
                      <Text style={styles.appearanceOptionTitle}>{chatThemes[theme].label}</Text>
                      {threadAppearance.theme === theme && !threadAppearance.customPalette ? <AppIcon name="check-circle" size={17} color={colors.deep} /> : null}
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {renderAppearanceSectionHeader('customColors', 'Custom colors')}
              {expandedAppearanceSections.has('customColors') ? (
                <>
                  <Text style={styles.appearanceDescription}>Tap a color setting to choose a new shade from the palette.</Text>
                  <View style={styles.chatColorGrid}>
                    {chatColorControls.filter(control => control.key === 'canvas').map(renderColorControl)}
                  </View>
                  <Text style={styles.chatColorGroupTitle}>Your messages</Text>
                  <View style={styles.chatColorGrid}>
                    {chatColorControls.filter(control => control.key.startsWith('outgoing')).map(renderColorControl)}
                  </View>
                  <Text style={styles.chatColorGroupTitle}>Their messages</Text>
                  <View style={styles.chatColorGrid}>
                    {chatColorControls.filter(control => control.key.startsWith('incoming')).map(renderColorControl)}
                  </View>
                  <View style={styles.chatPaletteActions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={appearanceBusy}
                      onPress={resetCustomPalette}
                      style={[styles.chatPaletteReset, appearanceBusy && styles.buttonDisabled]}
                    >
                      <Text style={styles.chatPaletteResetText}>Reset to preset</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={appearanceBusy}
                      onPress={() => void applyCustomPalette()}
                      style={[styles.chatPaletteApply, appearanceBusy && styles.buttonDisabled]}
                    >
                      <Text style={styles.chatPaletteApplyText}>{appearanceBusy ? 'Saving…' : 'Apply colors'}</Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
              {renderAppearanceSectionHeader('wallpapers', 'Default wallpapers')}
              {expandedAppearanceSections.has('wallpapers') ? (
                <>
                  <Text style={styles.appearanceDescription}>Choose a built-in wallpaper for this chat, or turn the wallpaper off.</Text>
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
                            <AppIcon name="image-off-outline" size={24} color={colors.muted} />
                          </View>
                        )}
                        <View style={styles.wallpaperOptionFooter}>
                          <Text style={styles.appearanceOptionTitle}>{option.label}</Text>
                          {threadAppearance.wallpaperStyle === option.id ? <AppIcon name="check-circle" size={18} color={colors.deep} /> : null}
                        </View>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}
              {renderAppearanceSectionHeader('ownWallpaper', 'Your own wallpaper')}
              {expandedAppearanceSections.has('ownWallpaper') ? (
                <>
                  <Text style={styles.appearanceDescription}>Optional. A selected photo is saved in this app on your device and is not uploaded.</Text>
                  <View style={styles.wallpaperActions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={appearanceBusy}
                      onPress={() => void chooseThreadWallpaper()}
                      style={[styles.wallpaperButton, appearanceBusy && styles.buttonDisabled]}
                    >
                      <AppIcon name="image-plus-outline" size={19} color={colors.deep} />
                      <Text style={styles.wallpaperButtonText}>{appearanceBusy ? 'Saving…' : threadAppearance.wallpaperStyle === 'photo' ? 'Change photo' : 'Choose photo'}</Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
              {threadAppearance.wallpaperStyle !== 'none' ? (
                <>
                  {renderAppearanceSectionHeader('wallpaperDimming', 'Wallpaper dimming')}
                  {expandedAppearanceSections.has('wallpaperDimming') ? (
                    <>
                      <Text style={styles.appearanceDescription}>Keep the wallpaper vivid, or darken it to make messages stand out.</Text>
                      <View style={styles.wallpaperDimmerOptions}>
                        {[0, 0.15, 0.3, 0.45, 0.6].map(amount => {
                          const percentage = Math.round(amount * 100);
                          return (
                            <Pressable
                              key={amount}
                              accessibilityRole="button"
                              accessibilityLabel={`Wallpaper dimming ${percentage} percent`}
                              accessibilityState={{ selected: threadAppearance.wallpaperDim === amount, disabled: appearanceBusy }}
                              disabled={appearanceBusy}
                              onPress={() => void updateThreadAppearance({ wallpaperDim: amount })}
                              style={[styles.wallpaperDimmerOption, threadAppearance.wallpaperDim === amount && styles.appearanceOptionSelected]}
                            >
                              <Text style={styles.wallpaperDimmerOptionText}>{percentage}%</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </>
                  ) : null}
                </>
              ) : null}
            </ScrollView>
          ) : (
            <>
              {threadError ? <Text accessibilityRole="alert" style={styles.inlineError}>{threadError}</Text> : null}
              {socketError ? <Text accessibilityRole="alert" style={styles.inlineError}>Live updates unavailable: {socketError}</Text> : null}
              <View style={[styles.threadCanvas, { backgroundColor: activeChatTheme.canvas }]}>
                {activeWallpaperSource ? (
                  <Image source={activeWallpaperSource} style={[StyleSheet.absoluteFill, styles.threadWallpaperImage]} resizeMode="cover" />
                ) : null}
                {activeWallpaperSource && threadAppearance.wallpaperDim > 0 ? (
                  <View pointerEvents="none" style={[styles.wallpaperDimmerOverlay, { backgroundColor: `rgba(0,0,0,${threadAppearance.wallpaperDim})` }]} />
                ) : null}
                <View style={styles.threadContent}>
                  <ScrollView
                    style={styles.threadMessageList}
                    contentContainerStyle={[styles.threadMessages, normalizedThreadSearch && styles.threadSearchResults]}
                    keyboardShouldPersistTaps="handled"
                  >
                    {visibleThreadMessages.length ? visibleThreadMessages.map(message => {
                      const mine = message.senderId === currentUserId;
                      return (
                        <View
                          key={message.id}
                          style={[
                            styles.messageBubble,
                            bubbleShapeFor(threadAppearance.bubbleStyle, mine),
                            mine
                              ? { alignSelf: 'flex-end', backgroundColor: activeChatTheme.outgoing, borderWidth: 1, borderColor: activeChatTheme.outgoingBorder }
                              : { alignSelf: 'flex-start', backgroundColor: activeChatTheme.incoming, borderWidth: 1, borderColor: activeChatTheme.incomingBorder },
                          ]}
                        >
                          {thread ? message.attachments?.map(attachment => (
                            <ChatMessageAttachment
                              key={attachment.id}
                              userId={currentUserId}
                              conversationId={thread.id}
                              attachment={attachment}
                              isMine={mine}
                              onViewOnceOpened={() => markAttachmentViewed(message.id, attachment.id)}
                            />
                          )) : null}
                          {message.text ? (
                            <Text style={[styles.messageText, { color: mine ? activeChatTheme.outgoingText : activeChatTheme.incomingText }]}>
                              {message.text}
                            </Text>
                          ) : null}
                          <View style={styles.messageMeta}>
                            <Text style={[styles.messageTime, { color: mine ? activeChatTheme.outgoingMeta : activeChatTheme.incomingMeta }]}>
                              {new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                            </Text>
                            {mine ? <MessageDeliveryStatus message={message} color={activeChatTheme.outgoingMeta} /> : null}
                          </View>
                        </View>
                      );
                    }) : normalizedThreadSearch ? (
                      <View style={styles.emptyState}>
                        <Text style={styles.emptyTitle}>No matching messages</Text>
                        <Text style={styles.emptySubtitle}>Try another word or phrase.</Text>
                      </View>
                    ) : (
                      <View style={styles.emptyState}>
                        <Text style={styles.emptyTitle}>Say hello</Text>
                        <Text style={styles.emptySubtitle}>Your conversation starts with your first message.</Text>
                      </View>
                    )}
                  </ScrollView>
                  <View style={styles.threadComposerDock}>
                    {pendingImage ? (
                      <Modal
                        visible={imagePreviewOpen}
                        transparent
                        animationType="fade"
                        onRequestClose={() => setImagePreviewOpen(false)}
                      >
                        <KeyboardAvoidingView
                          style={{ flex: 1 }}
                          behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
                        >
                          <View style={styles.fullscreenAttachmentViewer}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="Close image preview"
                              onPress={() => setImagePreviewOpen(false)}
                              style={styles.fullscreenAttachmentClose}
                            >
                              <AppIcon name="close" size={22} color="#FFFFFF" />
                            </Pressable>
                            <Image
                              accessibilityLabel={pendingImage.fileName || 'Selected image'}
                              source={{ uri: pendingImage.uri }}
                              style={styles.fullscreenAttachmentImage}
                              resizeMode="contain"
                            />
                            <View style={styles.fullscreenAttachmentFooter}>
                              <Text style={styles.fullscreenAttachmentLabel} numberOfLines={1}>
                                {pendingImage.fileName || 'Image preview'}
                              </Text>
                              {threadError ? (
                                <Text accessibilityRole="alert" style={styles.fullscreenAttachmentError}>
                                  {threadError}
                                </Text>
                              ) : null}
                              <View style={styles.fullscreenAttachmentComposerRow}>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={viewOnce ? 'Turn off view once' : 'Send image with view once'}
                                  accessibilityState={{ selected: viewOnce, disabled: threadBusy }}
                                  disabled={threadBusy}
                                  onPress={() => setViewOnce(current => !current)}
                                  style={[styles.viewOnceToggle, viewOnce && styles.viewOnceToggleSelected]}
                                >
                                  <ViewOnceIcon size={22} active={viewOnce} />
                                </Pressable>
                                <View style={styles.fullscreenCaptionPill}>
                                  <TextInput
                                    value={threadText}
                                    onChangeText={updateThreadText}
                                    placeholder="Add a caption…"
                                    placeholderTextColor="#94A3B8"
                                    style={styles.fullscreenCaptionInput}
                                    multiline
                                    maxLength={4000}
                                  />
                                </View>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel="Send image"
                                  accessibilityState={{ disabled: threadBusy || (!threadText.trim() && !pendingImage) }}
                                  disabled={threadBusy || (!threadText.trim() && !pendingImage)}
                                  onPress={() => void sendThreadMessage()}
                                  style={[
                                    styles.fullscreenSendButton,
                                    (threadBusy || (!threadText.trim() && !pendingImage)) && styles.threadSendButtonDisabled,
                                  ]}
                                >
                                  {threadBusy
                                    ? <ActivityIndicator color="#FFFFFF" />
                                    : <AppIcon name="send" size={20} color="#FFFFFF" />}
                                </Pressable>
                              </View>
                            </View>
                          </View>
                        </KeyboardAvoidingView>
                      </Modal>
                    ) : null}
                    <View style={styles.threadComposerRow}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Attach an image"
                        disabled={threadBusy}
                        onPress={() => void chooseMessageImage()}
                        style={styles.threadAttachButton}
                      >
                        <PaperclipIcon size={21} color="#7DD3FC" />
                      </Pressable>
                      <View style={[styles.threadComposerPill, pendingImage && styles.threadComposerPillWithAttachment]}>
                        {pendingImage ? (
                          <View style={styles.pendingMessageImage}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="Preview attached image full screen"
                              accessibilityHint="Opens a full-screen image preview."
                              onPress={() => setImagePreviewOpen(true)}
                              style={styles.pendingMessageImagePreviewButton}
                            >
                              <Image
                                source={{ uri: pendingImage.uri }}
                                style={styles.pendingMessageImagePreview}
                                resizeMode="cover"
                              />
                            </Pressable>
                            <Text style={styles.pendingMessageImageName} numberOfLines={1}>
                              {pendingImage.fileName || 'Image attached'}
                            </Text>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="Remove attached image"
                              disabled={threadBusy}
                              onPress={() => {
                                setPendingImage(null);
                                setViewOnce(false);
                                setImagePreviewOpen(false);
                              }}
                              style={styles.removePendingImage}
                            >
                              <AppIcon name="close" size={18} color="#FFFFFF" />
                            </Pressable>
                          </View>
                        ) : null}
                        <View style={styles.threadComposerInputRow}>
                          <AppIcon name="emoticon-outline" size={20} color="#C6D0D5" accessibilityElementsHidden importantForAccessibility="no" />
                          <TextInput
                            value={threadText}
                            onChangeText={updateThreadText}
                            placeholder="Write a message…"
                            placeholderTextColor="#AAB6BA"
                            style={styles.threadComposerInput}
                            multiline
                            maxLength={4000}
                          />
                        </View>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Send message"
                        disabled={threadBusy || (!threadText.trim() && !pendingImage)}
                        onPress={() => void sendThreadMessage()}
                        style={[styles.threadSendButton, (threadBusy || (!threadText.trim() && !pendingImage)) && styles.threadSendButtonDisabled]}
                      >
                        {threadBusy
                          ? <ActivityIndicator color="#FFFFFF" />
                          : <AppIcon name="send" size={23} color="#FFFFFF" />}
                      </Pressable>
                    </View>
                  </View>
                </View>
              </View>
            </>
          )}
        </KeyboardAvoidingScreen>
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
          <View style={styles.postButton}>
            <SocialUiIcon name="add" size={15} color={colors.white} />
            <Text style={{ color: colors.white, fontWeight: '800' }}>Post</Text>
          </View>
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
            <View style={styles.emptyIcon}><SocialUiIcon name="forum" size={30} color={colors.deep} /></View>
            <Text style={styles.emptyTitle}>No discussions yet</Text>
            <Text style={styles.emptySubtitle}>Be the first to share something with EKUSA.</Text>
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={createOpen} animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <KeyboardAvoidingScreen style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View><Text style={styles.modalTitle}>Start a discussion</Text><Text style={styles.modalSubtitle}>Share a question, idea or update</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setCreateOpen(false)} style={styles.modalClose}><Text style={styles.modalCloseText}>×</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.forumForm} keyboardShouldPersistTaps="handled">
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
        </KeyboardAvoidingScreen>
      </Modal>

      <Modal visible={Boolean(activePost)} animationType="slide" onRequestClose={() => setActivePost(null)}>
        <KeyboardAvoidingScreen style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View><Text style={styles.modalTitle}>Discussion</Text><Text style={styles.modalSubtitle}>Replies from the EKUSA community</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close discussion" onPress={() => setActivePost(null)} style={styles.modalClose}><Text style={styles.modalCloseText}>×</Text></Pressable>
          </View>
          {activePost ? (
            <ScrollView contentContainerStyle={styles.forumList} keyboardShouldPersistTaps="handled">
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
          <View style={styles.messageComposer}>
            <TextInput value={commentText} onChangeText={setCommentText} placeholder="Write a reply…" placeholderTextColor={colors.muted} style={styles.composerInput} multiline maxLength={2000} />
            <Pressable accessibilityRole="button" accessibilityLabel="Send reply" disabled={sendingComment || !commentText.trim()} onPress={() => void submitComment()} style={[styles.sendButton, (sendingComment || !commentText.trim()) && styles.buttonDisabled]}>
              {sendingComment ? <ActivityIndicator color={colors.white} /> : <Text style={styles.sendButtonText}>➤</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingScreen>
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
            <View style={styles.emptyIcon}><SocialUiIcon name="events" size={30} color={colors.deep} /></View>
            <Text style={styles.emptyTitle}>{emptyMessages[filter].title}</Text>
            <Text style={styles.emptySubtitle}>{emptyMessages[filter].subtitle}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function ConnectGlassBackdrop({ intensity = 34 }: { intensity?: number }) {
  return (
    <>
      <BlurView
        pointerEvents="none"
        tint={darkThemeActive ? 'dark' : 'light'}
        intensity={intensity}
        blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
        style={styles.connectGlassBlur}
      />
      <View pointerEvents="none" style={styles.connectGlassTint} />
      <View pointerEvents="none" style={styles.connectGlassHighlight} />
    </>
  );
}

function ProfileScreen({
  profile,
  onMessageUser,
  mode = 'profile',
}: {
  profile: UserProfile;
  onMessageUser: (person: ConversationPerson) => void;
  mode?: 'profile' | 'connect';
}) {
  const { logout, reloadProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [socialSummary, setSocialSummary] = useState<SocialSummary>({ followerCount: 0, followingCount: 0 });
  const [socialLoading, setSocialLoading] = useState(false);
  const [stories, setStories] = useState<SocialStatus[]>([]);
  const [discoverUsers, setDiscoverUsers] = useState<SocialUser[]>([]);
  const [discoverSearch, setDiscoverSearch] = useState('');
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [networkOpen, setNetworkOpen] = useState(false);
  const [networkKind, setNetworkKind] = useState<'followers' | 'following'>('followers');
  const [networkUsers, setNetworkUsers] = useState<SocialUser[]>([]);
  const [networkLoading, setNetworkLoading] = useState(false);
  const [busyFollowId, setBusyFollowId] = useState('');
  const [statusComposerOpen, setStatusComposerOpen] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [statusImageAsset, setStatusImageAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [viewingStory, setViewingStory] = useState<SocialStatus | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [postComposerOpen, setPostComposerOpen] = useState(false);
  const [postCaption, setPostCaption] = useState('');
  const [postImageAssets, setPostImageAssets] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [postBusy, setPostBusy] = useState(false);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const discoverRequestId = useRef(0);
  const displayName = profile.profile?.displayName || profile.username;
  const course = profile.profile?.course || 'EKUSA member';
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('');

  async function refreshSocial() {
    setSocialLoading(true);
    try {
      const [summary, activeStories, activePosts] = await Promise.all([
        api.request<SocialSummary>('/social/me'),
        api.request<SocialStatus[]>('/social/stories'),
        api.request<SocialPost[]>('/social/feed'),
      ]);
      setSocialSummary(summary);
      setStories(activeStories);
      setPosts(activePosts);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to load the social feed.');
    } finally {
      setSocialLoading(false);
    }
  }

  async function loadDiscover(search = '') {
    const requestId = ++discoverRequestId.current;
    setDiscoverLoading(true);
    try {
      const suffix = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const users = await api.request<SocialUser[]>(`/social/discover${suffix}`);
      if (requestId === discoverRequestId.current) setDiscoverUsers(users);
    } catch (issue) {
      if (requestId === discoverRequestId.current) {
        setError(issue instanceof Error ? issue.message : 'Unable to find EKUSA members.');
      }
    } finally {
      if (requestId === discoverRequestId.current) setDiscoverLoading(false);
    }
  }

  useEffect(() => {
    if (mode !== 'connect') return;
    void refreshSocial();
    void loadDiscover();
  }, [mode]);

  const latestStories = Array.from(stories.reduce((latest, story) => {
    if (!latest.has(story.author.id)) latest.set(story.author.id, story);
    return latest;
  }, new Map<string, SocialStatus>()).values());

  function storyViewedForUser(userId: string) {
    const userStories = stories.filter(story => story.author.id === userId);
    return userStories.length > 0 && userStories.every(story => story.viewedByMe);
  }

  async function showStatus(story: SocialStatus) {
    setViewingStory({ ...story, viewedByMe: true });
    setStories(current => current.map(item => item.id === story.id ? { ...item, viewedByMe: true } : item));
    if (story.viewedByMe) return;
    try {
      const result = await api.request<{ viewerCount: number }>(`/social/stories/${story.id}/view`, { method: 'POST' });
      setViewingStory(current => current?.id === story.id ? { ...current, viewerCount: result.viewerCount } : current);
      setStories(current => current.map(item => item.id === story.id ? { ...item, viewerCount: result.viewerCount } : item));
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to save that you viewed this status.');
      setViewingStory(current => current?.id === story.id ? story : current);
      setStories(current => current.map(item => item.id === story.id ? { ...item, viewedByMe: false } : item));
    }
  }

  async function showNetwork(kind: 'followers' | 'following') {
    setNetworkKind(kind);
    setNetworkOpen(true);
    setNetworkLoading(true);
    try {
      setNetworkUsers(await api.request<SocialUser[]>(`/social/${kind}`));
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : `Unable to load ${kind}.`);
    } finally {
      setNetworkLoading(false);
    }
  }

  async function toggleFollow(user: SocialUser) {
    if (busyFollowId) return;
    setBusyFollowId(user.id);
    setError('');
    try {
      await api.request(`/social/follow/${user.id}`, { method: user.isFollowing ? 'DELETE' : 'POST' });
      await Promise.all([refreshSocial(), loadDiscover(discoverSearch)]);
      if (networkOpen) setNetworkUsers(await api.request<SocialUser[]>(`/social/${networkKind}`));
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to update your following list.');
    } finally {
      setBusyFollowId('');
    }
  }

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
      const tasks: Promise<unknown>[] = [reloadProfile()];
      if (mode === 'connect') tasks.push(refreshSocial(), loadDiscover(discoverSearch));
      await Promise.all(tasks);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to refresh your profile.');
    } finally {
      setBusy(false);
    }
  }

  async function shareStatus() {
    const text = statusText.trim();
    if ((!text && !statusImageAsset) || statusBusy) return;
    setStatusBusy(true);
    setError('');
    try {
      if (statusImageAsset) {
        const formData = new FormData();
        await appendImageAsset(formData, 'file', statusImageAsset, 'status-image');
        if (text) formData.append('text', text);
        await api.request<SocialStatus>('/social/stories/image', { method: 'POST', body: formData });
      } else {
        await api.request<SocialStatus>('/social/stories', {
          method: 'POST',
          body: JSON.stringify({ text }),
        });
      }
      setStatusText('');
      setStatusImageAsset(null);
      setStatusComposerOpen(false);
      await refreshSocial();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to share your status.');
    } finally {
      setStatusBusy(false);
    }
  }

  async function chooseStatusImage() {
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) throw new Error('Allow photo access to choose a status image.');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (!result.canceled) setStatusImageAsset(result.assets[0]);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to select a status image.');
    }
  }

  async function choosePostImages() {
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) throw new Error('Allow photo access to choose post images.');
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: 3,
        quality: 0.85,
      });
      if (!result.canceled) setPostImageAssets(result.assets.slice(0, 3));
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to select post images.');
    }
  }

  async function publishPost() {
    if (!postImageAssets.length || postBusy) return;
    setPostBusy(true);
    setError('');
    try {
      const formData = new FormData();
      for (const asset of postImageAssets) {
        await appendImageAsset(formData, 'images', asset, 'social-post-image');
      }
      if (postCaption.trim()) formData.append('caption', postCaption.trim());
      await api.request<SocialPost>('/social/posts', { method: 'POST', body: formData });
      setPostCaption('');
      setPostImageAssets([]);
      setPostComposerOpen(false);
      await refreshSocial();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to share your photo post.');
    } finally {
      setPostBusy(false);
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
    <>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.socialProfileContent, mode === 'connect' && styles.connectContent]}
      >
        {mode === 'connect' ? (
          <>
            <ScreenHeader title="Connect" subtitle="Your EKUSA social hub" />
            <View style={styles.connectHero}>
              <View pointerEvents="none" style={styles.connectHeroGlowTop} />
              <View pointerEvents="none" style={styles.connectHeroGlowBottom} />
              <ConnectGlassBackdrop intensity={42} />
              <View style={styles.connectHeroMark}>
                <AppIcon name="account-group-outline" size={24} color={colors.deep} />
                <Text style={styles.connectHeroEyebrow}>EKUSA SOCIAL</Text>
              </View>
              <Text style={styles.connectHeroTitle}>Your campus, a little closer.</Text>
              <Text style={styles.connectHeroDescription}>Share a moment, see what members are posting, and find your people.</Text>
              <View style={styles.connectHeroActions}>
                <Pressable accessibilityRole="button" onPress={() => setPostComposerOpen(true)} style={styles.connectPrimaryAction}>
                  <View style={styles.connectActionLabel}>
                    <SocialUiIcon name="add" size={15} color={colors.white} />
                    <Text style={styles.connectPrimaryActionText}>Create post</Text>
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setStatusComposerOpen(true)} style={styles.connectSecondaryAction}>
                  <Text style={styles.connectSecondaryActionText}>Share status</Text>
                </Pressable>
              </View>
              <View style={styles.connectStats}>
                <Pressable accessibilityRole="button" onPress={() => void showNetwork('followers')} style={styles.connectStat}>
                  <Text style={styles.connectStatValue}>{socialSummary.followerCount}</Text>
                  <Text style={styles.connectStatLabel}>followers</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => void showNetwork('following')} style={styles.connectStat}>
                  <Text style={styles.connectStatValue}>{socialSummary.followingCount}</Text>
                  <Text style={styles.connectStatLabel}>following</Text>
                </Pressable>
              </View>
            </View>
            {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
            <View style={styles.connectSectionCard}>
              <ConnectGlassBackdrop />
              <View style={styles.profileSectionHeader}>
                <View>
                  <Text style={styles.profileSectionTitle}>Status updates</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => setStatusComposerOpen(true)} style={styles.connectSmallAction}>
                  <View style={styles.connectActionLabel}>
                    <SocialUiIcon name="add" size={13} color={colors.deep} />
                    <Text style={styles.connectSmallActionText}>Status</Text>
                  </View>
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storyRail}>
                <Pressable accessibilityRole="button" onPress={() => {
                  const ownStory = latestStories.find(story => story.author.id === profile.id);
                  if (ownStory) void showStatus(ownStory);
                  else setStatusComposerOpen(true);
                }} style={styles.storyTile}>
                  <View style={styles.storyTileAvatar}>
                    <Avatar
                      size={54}
                      name={initials || displayName}
                      uri={profile.profile?.avatarUrl}
                      story={stories.some(story => story.author.id === profile.id)}
                      storyViewed={storyViewedForUser(profile.id)}
                    />
                    {!stories.some(story => story.author.id === profile.id) ? (
                      <View style={styles.storyAddBadge}><SocialUiIcon name="add" size={12} color={colors.white} /></View>
                    ) : null}
                  </View>
                  <Text numberOfLines={1} style={styles.storyTileLabel}>Your status</Text>
                </Pressable>
                {latestStories.filter(story => story.author.id !== profile.id).map(story => (
                  <Pressable key={story.id} accessibilityRole="button" onPress={() => void showStatus(story)} style={styles.storyTile}>
                    <View style={styles.storyTileAvatar}>
                      <Avatar size={54} name={story.author.profile?.displayName || story.author.username} uri={story.author.profile?.avatarUrl} story storyViewed={storyViewedForUser(story.author.id)} />
                    </View>
                    <Text numberOfLines={1} style={styles.storyTileLabel}>{story.author.profile?.displayName || story.author.username}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {socialLoading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
              {!socialLoading && !latestStories.length ? <Text style={styles.connectEmptyHint}>Follow members to see their status updates here.</Text> : null}
            </View>

            <View style={styles.connectSectionCard}>
              <ConnectGlassBackdrop />
              <View style={styles.profileSectionHeader}>
                <View>
                  <Text style={styles.profileSectionTitle}>Community posts</Text>
                  <Text style={styles.connectSectionSubtitle}>Moments shared by EKUSA members</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => setPostComposerOpen(true)} style={styles.connectSmallAction}>
                  <View style={styles.connectActionLabel}>
                    <SocialUiIcon name="add" size={13} color={colors.deep} />
                    <Text style={styles.connectSmallActionText}>Post</Text>
                  </View>
                </Pressable>
              </View>
              {socialLoading ? (
                <ActivityIndicator color={colors.deep} style={styles.inboxLoader} />
              ) : posts.length ? (
                <SocialPostGrid posts={posts} onSelect={setSelectedPostId} />
              ) : (
                <Text style={styles.connectEmptyHint}>No posts yet. Be the first to share a photo.</Text>
              )}
            </View>

            <View style={styles.connectSectionCard}>
              <ConnectGlassBackdrop />
              <View style={styles.profileSectionHeader}>
                <View>
                  <Text style={styles.profileSectionTitle}>Discover people</Text>
                  <Text style={styles.connectSectionSubtitle}>Meet more of the EKUSA community</Text>
                </View>
              </View>
              <View style={[styles.searchBox, styles.discoverSearchBox]}>
                <Text style={styles.searchIcon}>⌕</Text>
                <TextInput
                  value={discoverSearch}
                  onChangeText={value => {
                    setDiscoverSearch(value);
                    void loadDiscover(value);
                  }}
                  placeholder="Search name, username or course"
                  placeholderTextColor={colors.muted}
                  style={styles.searchInput}
                  autoCapitalize="none"
                />
              </View>
              {discoverLoading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
              {!discoverLoading && discoverUsers.map(user => (
                <View key={user.id} style={[styles.discoverPersonRow, styles.connectDiscoverPersonRow]}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`View ${user.profile?.displayName || user.username}'s profile`} onPress={() => setSelectedProfileId(user.id)} style={styles.discoverPersonIdentity}>
                    <Avatar size={44} name={user.profile?.displayName || user.username} uri={user.profile?.avatarUrl} />
                    <View style={styles.discoverPersonInfo}>
                      <Text style={styles.rowTitle}>{user.profile?.displayName || user.username}</Text>
                      <Text numberOfLines={1} style={styles.cardMeta}>@{user.username}{user.profile?.course ? ` · ${user.profile.course}` : ''}</Text>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={Boolean(busyFollowId) || user.isFriend}
                    onPress={() => void toggleFollow(user)}
                    style={[styles.followButton, styles.connectFollowButton, user.isFollowing && styles.followButtonFollowing, user.isFriend && styles.friendButton]}
                  >
                    <Text style={[styles.followButtonText, user.isFollowing && styles.followButtonFollowingText, user.isFriend && styles.friendButtonText]}>
                      {busyFollowId === user.id ? '…' : user.isFriend ? 'Friends' : user.isFollowing ? 'Following' : user.isFollowedBy ? 'Follow back' : 'Follow'}
                    </Text>
                  </Pressable>
                </View>
              ))}
              {!discoverLoading && !discoverUsers.length ? <Text style={styles.profileSectionMeta}>No members found. Try another search.</Text> : null}
            </View>
          </>
        ) : (
          <>
            <View style={styles.instagramProfileHeader}>
              <Text style={styles.instagramHandle}>@{profile.username}</Text>
              <View style={styles.profileHeaderActions}>
                <Pressable accessibilityRole="button" accessibilityLabel="Refresh profile" onPress={() => void refresh()} style={styles.profileHeaderAction}>
                  <Text style={styles.profileHeaderActionText}>↻</Text>
                </Pressable>
              </View>
            </View>
            <View style={styles.instagramProfileSummary}>
              <Avatar size={80} name={initials || displayName} uri={profile.profile?.avatarUrl} />
              <View style={styles.profileIdentity}>
                <Text style={styles.profileIdentityName}>{displayName}</Text>
                <Text style={styles.profileIdentityMeta}>{course} · @{profile.username}</Text>
              </View>
            </View>
            <View style={styles.profileIdentity}>
              {profile.profile?.bio ? <Text style={styles.profileIdentityBio}>{profile.profile.bio}</Text> : null}
              {profile.profile?.instagramHandle || profile.profile?.tiktokHandle ? (
                <View style={styles.socialLinks}>
                  {profile.profile.instagramHandle ? (
                    <Pressable accessibilityRole="link" onPress={() => openSocialProfile('instagram', profile.profile!.instagramHandle!)} style={styles.socialLinkButton}>
                      <Text style={styles.socialLinkText}>Instagram · @{profile.profile.instagramHandle.replace(/^@/, '')}</Text>
                    </Pressable>
                  ) : null}
                  {profile.profile.tiktokHandle ? (
                    <Pressable accessibilityRole="link" onPress={() => openSocialProfile('tiktok', profile.profile!.tiktokHandle!)} style={styles.socialLinkButton}>
                      <Text style={styles.socialLinkText}>TikTok · @{profile.profile.tiktokHandle.replace(/^@/, '')}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              <Text style={styles.profileIdentityMeta}>{profile.email}</Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => setProfileEditorOpen(true)} style={styles.editProfileDetailsButton}>
              <Text style={styles.editProfileDetailsText}>Edit bio and social links</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void changeProfilePicture()} style={[styles.profileActionButton, styles.profilePhotoButton]}>
              <Text style={styles.profileActionButtonText}>{busy ? 'Please wait…' : 'Edit profile photo'}</Text>
            </Pressable>
            <View style={styles.profileSectionHeader}>
              <Text style={styles.profileSectionTitle}>Account</Text>
            </View>
            {[
              ['Interests', profile.profile?.interests?.length ? profile.profile.interests.join(', ') : 'No interests added'],
              ['Discoverability', profile.profile?.isDiscoverable ? 'Your profile can be discovered' : 'Your profile is hidden'],
              ['Membership', profile.status === 'VERIFIED' ? 'Verified member' : 'Membership pending'],
            ].map(([title, subtitle]) => (
              <View key={title} style={styles.profileInfoRow}>
                <Text style={styles.profileInfoTitle}>{title}</Text>
                <Text style={styles.profileInfoSubtitle}>{subtitle}</Text>
              </View>
            ))}
            {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void signOut()} style={styles.signOutButton}>
              <Text style={styles.signOutText}>{busy ? 'Please wait…' : 'Sign out'}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <Modal visible={statusComposerOpen} animationType="slide" onRequestClose={() => setStatusComposerOpen(false)}>
        <KeyboardAvoidingScreen style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View><Text style={styles.modalTitle}>Share a status</Text><Text style={styles.modalSubtitle}>Photo or text · expires after 24 hours</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setStatusComposerOpen(false)} style={styles.modalClose}><Text style={styles.modalCloseText}>×</Text></Pressable>
          </View>
          <ScrollView
            contentContainerStyle={styles.statusComposerContent}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
          >
            {statusImageAsset ? (
              <View style={styles.statusImagePreviewFrame}>
                <Image source={{ uri: statusImageAsset.uri }} style={styles.statusImagePreview} resizeMode="cover" />
                <Pressable accessibilityRole="button" accessibilityLabel="Remove status image" onPress={() => setStatusImageAsset(null)} style={styles.previewRemoveButton}>
                  <Text style={styles.previewRemoveText}>×</Text>
                </Pressable>
              </View>
            ) : null}
            <Pressable accessibilityRole="button" onPress={() => void chooseStatusImage()} style={styles.imagePickerButton}>
              <PaperclipIcon size={19} color={colors.deep} />
              <Text style={styles.imagePickerButtonText}>{statusImageAsset ? 'Change photo' : 'Add a photo'}</Text>
            </Pressable>
            <TextInput
              value={statusText}
              onChangeText={setStatusText}
              placeholder="What would you like to share?"
              placeholderTextColor={colors.muted}
              style={styles.statusComposerInput}
              multiline
              maxLength={500}
            />
            <Text style={styles.statusCharacterCount}>{statusText.length}/500</Text>
            <Pressable accessibilityRole="button" disabled={(!statusText.trim() && !statusImageAsset) || statusBusy} onPress={() => void shareStatus()} style={[styles.authSubmit, ((!statusText.trim() && !statusImageAsset) || statusBusy) && styles.buttonDisabled]}>
              <Text style={styles.authSubmitText}>{statusBusy ? 'Sharing…' : 'Share status'}</Text>
            </Pressable>
            {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
          </ScrollView>
        </KeyboardAvoidingScreen>
      </Modal>

      <Modal visible={postComposerOpen} animationType="slide" onRequestClose={() => setPostComposerOpen(false)}>
        <KeyboardAvoidingScreen style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View><Text style={styles.modalTitle}>Create a photo post</Text><Text style={styles.modalSubtitle}>Share up to 3 images with everyone on EKUSA</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setPostComposerOpen(false)} style={styles.modalClose}><Text style={styles.modalCloseText}>×</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.postComposerContent} keyboardShouldPersistTaps="handled">
            {postImageAssets.length ? (
              <View style={styles.postPreviewRow}>
                {postImageAssets.map((asset, index) => (
                  <View key={`${asset.uri}-${index}`} style={styles.postPreviewFrame}>
                    <Image source={{ uri: asset.uri }} style={styles.postPreviewImage} resizeMode="cover" />
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove image ${index + 1}`} onPress={() => setPostImageAssets(current => current.filter((_, itemIndex) => itemIndex !== index))} style={styles.previewRemoveButton}>
                      <Text style={styles.previewRemoveText}>×</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
            <Pressable accessibilityRole="button" onPress={() => void choosePostImages()} style={styles.imagePickerButton}>
              <AppIcon name="image-multiple-outline" size={19} color={colors.deep} />
              <Text style={styles.imagePickerButtonText}>{postImageAssets.length ? 'Choose different photos' : 'Choose up to 3 photos'}</Text>
            </Pressable>
            <TextInput
              value={postCaption}
              onChangeText={setPostCaption}
              placeholder="Write a caption…"
              placeholderTextColor={colors.muted}
              style={styles.postCaptionInput}
              multiline
              maxLength={2200}
            />
            <Text style={styles.statusCharacterCount}>{postCaption.length}/2200</Text>
            <Pressable accessibilityRole="button" disabled={!postImageAssets.length || postBusy} onPress={() => void publishPost()} style={[styles.authSubmit, (!postImageAssets.length || postBusy) && styles.buttonDisabled]}>
              <Text style={styles.authSubmitText}>{postBusy ? 'Posting…' : 'Share post'}</Text>
            </Pressable>
            {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
          </ScrollView>
        </KeyboardAvoidingScreen>
      </Modal>

      <SocialPostViewerModal postId={selectedPostId} onClose={() => setSelectedPostId(null)} />

      <Modal visible={Boolean(viewingStory)} animationType="fade" transparent onRequestClose={() => setViewingStory(null)}>
        <View style={styles.storyViewerBackdrop}>
          {viewingStory ? (
            <StoryViewerCard
              story={viewingStory}
              onClose={() => setViewingStory(null)}
              showProfileLink={viewingStory.author.id !== profile.id}
              showViewerCount={viewingStory.author.id === profile.id}
              onViewProfile={() => {
                const authorId = viewingStory.author.id;
                setViewingStory(null);
                if (authorId !== profile.id) setSelectedProfileId(authorId);
              }}
            />
          ) : null}
        </View>
      </Modal>

      <Modal visible={networkOpen} animationType="slide" onRequestClose={() => setNetworkOpen(false)}>
        <SafeAreaView style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <View><Text style={styles.modalTitle}>{networkKind === 'followers' ? 'Followers' : 'Following'}</Text><Text style={styles.modalSubtitle}>Your EKUSA community</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setNetworkOpen(false)} style={styles.modalClose}><Text style={styles.modalCloseText}>×</Text></Pressable>
          </View>
          {networkLoading ? <ActivityIndicator color={colors.deep} style={styles.inboxLoader} /> : null}
          <ScrollView contentContainerStyle={styles.listContent}>
            {networkUsers.map(user => (
              <View key={user.id} style={styles.discoverPersonRow}>
                <Pressable accessibilityRole="button" accessibilityLabel={`View ${user.profile?.displayName || user.username}'s profile`} onPress={() => setSelectedProfileId(user.id)} style={styles.discoverPersonIdentity}>
                  <Avatar
                    size={44}
                    name={user.profile?.displayName || user.username}
                    uri={user.profile?.avatarUrl}
                    story={stories.some(story => story.author.id === user.id)}
                    storyViewed={storyViewedForUser(user.id)}
                  />
                  <View style={styles.discoverPersonInfo}>
                    <Text style={styles.rowTitle}>{user.profile?.displayName || user.username}</Text>
                    <Text style={styles.cardMeta}>@{user.username}</Text>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={Boolean(busyFollowId) || user.isFriend}
                  onPress={() => void toggleFollow(user)}
                  style={[styles.followButton, user.isFollowing && styles.followButtonFollowing, user.isFriend && styles.friendButton]}
                >
                  <Text style={[styles.followButtonText, user.isFollowing && styles.followButtonFollowingText, user.isFriend && styles.friendButtonText]}>
                    {busyFollowId === user.id ? '…' : user.isFriend ? 'Friends' : user.isFollowing ? 'Following' : user.isFollowedBy ? 'Follow back' : 'Follow'}
                  </Text>
                </Pressable>
              </View>
            ))}
            {!networkLoading && !networkUsers.length ? <Text style={styles.profileSectionMeta}>No {networkKind} yet.</Text> : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <MemberProfileModal
        userId={selectedProfileId}
        onClose={() => setSelectedProfileId(null)}
        onMessage={onMessageUser}
        onChanged={() => {
          void refreshSocial();
          void loadDiscover(discoverSearch);
          if (networkOpen) void showNetwork(networkKind);
        }}
      />
      <ProfileDetailsModal
        visible={profileEditorOpen}
        profile={profile.profile}
        onClose={() => setProfileEditorOpen(false)}
        onSaved={reloadProfile}
      />
    </>
  );
}

function ConnectScreen({
  profile,
  onMessageUser,
}: {
  profile: UserProfile;
  onMessageUser: (person: ConversationPerson) => void;
}) {
  return <ProfileScreen profile={profile} onMessageUser={onMessageUser} mode="connect" />;
}

function SettingsScreen({
  darkMode,
  disabled,
  error,
  onDarkModeChange,
}: {
  darkMode: boolean;
  disabled: boolean;
  error: string;
  onDarkModeChange: (enabled: boolean) => void;
}) {
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Settings" subtitle="Personalize EKUSA" showSettingsButton={false} />
      <ScrollView contentContainerStyle={styles.settingsContent}>
        <View style={styles.settingsCard}>
          <View style={styles.settingsRow}>
            <View style={styles.settingsText}>
              <Text style={styles.settingsTitle}>Dark mode</Text>
              <Text style={styles.settingsDescription}>Use a darker appearance throughout the app.</Text>
            </View>
            <Switch
              accessibilityLabel="Dark mode"
              disabled={disabled}
              onValueChange={onDarkModeChange}
              thumbColor={darkMode ? colors.deep : '#F4F3F4'}
              trackColor={{ false: colors.border, true: colors.deep }}
              value={darkMode}
            />
          </View>
          {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
        </View>
      </ScrollView>
    </View>
  );
}

function AuthenticatedApp() {
  const { initializing, startupError, session, profile } = useAuth();
  const [tab, setCurrentTab] = useState<Tab>('Home');
  const [mountedTabs, setMountedTabs] = useState<Set<Tab>>(() => new Set(['Home']));
  const [offline, setOffline] = useState(api.isOffline);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingMessageTarget, setPendingMessageTarget] = useState<ConversationPerson | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [themeReady, setThemeReady] = useState(false);
  const [themeBusy, setThemeBusy] = useState(false);
  const [themeError, setThemeError] = useState('');
  const [liveSocket, setLiveSocket] = useState<Socket | null>(null);
  const [liveSocketError, setLiveSocketError] = useState('');
  const [presenceByUser, setPresenceByUser] = useState<Record<string, PresenceState>>({});
  const [sessionRevision, setSessionRevision] = useState(0);

  const setTab = useCallback((nextTab: Tab) => {
    setMountedTabs(current => {
      if (current.has(nextTab)) return current;
      const next = new Set(current);
      next.add(nextTab);
      return next;
    });
    setCurrentTab(nextTab);
  }, []);

  useEffect(() => api.subscribeToConnectivity(setOffline), []);
  useEffect(() => api.subscribeToSession(() => setSessionRevision(revision => revision + 1)), []);

  useEffect(() => {
    setPresenceByUser({});
    if (!profile || profile.status !== 'VERIFIED' || !session) {
      setLiveSocket(null);
      return;
    }

    let socket: Socket;
    try {
      socket = api.createMessagingSocket();
    } catch (issue) {
      setLiveSocketError(issue instanceof Error ? issue.message : 'Unable to start live messaging.');
      return;
    }

    setLiveSocket(socket);
    setLiveSocketError('');
    const handleConnect = () => {
      setLiveSocketError('');
      void api.request<ConversationItem[]>('/conversations').then(conversations => {
        conversations.forEach(conversation => socket.emit('conversation.join', { conversationId: conversation.id }));
      }).catch(issue => {
        setLiveSocketError(issue instanceof Error ? issue.message : 'Unable to load live message conversations.');
      });
    };
    const handleConnectError = (issue: Error) => {
      setLiveSocketError(issue.message || 'Live messaging is temporarily unavailable.');
    };
    const handlePresenceSnapshot = (payload: { users: { userId: string; online: boolean; lastSeenAt: string | null }[] }) => {
      setPresenceByUser(current => ({
        ...current,
        ...Object.fromEntries(payload.users.map(user => [user.userId, { online: user.online, lastSeenAt: user.lastSeenAt }])),
      }));
    };
    const handlePresenceUpdate = (payload: { userId: string; online: boolean; lastSeenAt: string | null }) => {
      setPresenceByUser(current => ({
        ...current,
        [payload.userId]: { online: payload.online, lastSeenAt: payload.lastSeenAt },
      }));
    };
    const handleMessageReceived = (message: { id: string; senderId: string }) => {
      if (message.id && message.senderId !== profile.id) {
        socket.emit('message.delivered', { messageId: message.id });
      }
    };
    socket.on('connect', handleConnect);
    socket.on('connect_error', handleConnectError);
    socket.on('presence.snapshot', handlePresenceSnapshot);
    socket.on('presence.updated', handlePresenceUpdate);
    socket.on('message.received', handleMessageReceived);
    socket.connect();
    return () => {
      socket.off('connect', handleConnect);
      socket.off('connect_error', handleConnectError);
      socket.off('presence.snapshot', handlePresenceSnapshot);
      socket.off('presence.updated', handlePresenceUpdate);
      socket.off('message.received', handleMessageReceived);
      socket.disconnect();
      setLiveSocket(current => current === socket ? null : current);
    };
  }, [profile?.id, profile?.status, sessionRevision, Boolean(session)]);

  useEffect(() => {
    let active = true;
    void readThemePreference().then(theme => {
      if (!active) return;
      setAppTheme(theme);
      setDarkMode(theme === 'dark');
    }).catch(issue => {
      if (active) setThemeError(issue instanceof Error ? issue.message : 'Unable to load your theme preference.');
    }).finally(() => {
      if (active) setThemeReady(true);
    });
    return () => { active = false; };
  }, []);

  async function changeDarkMode(enabled: boolean) {
    if (themeBusy || !themeReady) return;
    const previous = darkMode;
    const next = enabled ? 'dark' : 'light';
    setThemeBusy(true);
    setThemeError('');
    setDarkMode(enabled);
    setAppTheme(next);
    try {
      await writeThemePreference(next);
    } catch (issue) {
      setDarkMode(previous);
      setAppTheme(previous ? 'dark' : 'light');
      setThemeError(issue instanceof Error ? issue.message : 'Unable to save your theme preference.');
    } finally {
      setThemeBusy(false);
    }
  }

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
        <StatusBar barStyle={darkMode ? 'light-content' : 'dark-content'} />
        <AppLoadingScreen message="Loading your EKUSA account…" />
      </SafeAreaView>
    );
  }
  if (session && startupError) return <StartupScreen />;
  if (!session) return <AuthScreen />;
  if (!profile) {
    return (
      <SafeAreaView style={styles.app}>
        <StatusBar barStyle="dark-content" />
        <AppLoadingScreen message="Loading your profile…" />
      </SafeAreaView>
    );
  }
  if (profile.status !== 'VERIFIED') return <PendingMembershipScreen profile={profile} />;

  return (
    <KeyboardAvoidingScreen style={styles.app}>
      <MessagingSocketContext.Provider value={{ socket: liveSocket, error: liveSocketError, presenceByUser }}>
        <SettingsNavigationContext.Provider value={() => setTab('Settings')}>
        <StatusBar barStyle={darkMode ? 'light-content' : 'dark-content'} />
        {offline ? (
          <View accessibilityRole="alert" style={styles.offlineBanner}>
            <Text style={styles.offlineBannerText}>Offline mode · showing saved information where available</Text>
          </View>
        ) : null}
        {Array.from(mountedTabs, mountedTab => {
          const active = tab === mountedTab;
          return (
            <View
              key={mountedTab}
              pointerEvents={active ? 'auto' : 'none'}
              style={{ flex: 1, display: active ? 'flex' : 'none' }}
            >
              {mountedTab === 'Home' ? (
                <HomeScreen setTab={setTab} displayName={profile.profile?.displayName || profile.username} avatarUrl={profile.profile?.avatarUrl ?? null} unreadCount={unreadCount} />
              ) : null}
              {mountedTab === 'Messages' ? (
                <MessagesScreen
                  isTabActive={active}
                  currentUserId={profile.id}
                  onUnreadCountChange={setUnreadCount}
                  startConversationWith={pendingMessageTarget}
                  onConversationRequestHandled={setPendingMessageTarget}
                />
              ) : null}
              {mountedTab === 'Events' ? <EventsScreen /> : null}
              {mountedTab === 'Profile' ? (
                <ProfileScreen
                  profile={profile}
                  onMessageUser={person => {
                    setPendingMessageTarget(person);
                    setTab('Messages');
                  }}
                />
              ) : null}
              {mountedTab === 'Connect' ? (
                <ConnectScreen
                  profile={profile}
                  onMessageUser={person => {
                    setPendingMessageTarget(person);
                    setTab('Messages');
                  }}
                />
              ) : null}
              {mountedTab === 'Settings' ? (
                <SettingsScreen
                  darkMode={darkMode}
                  disabled={!themeReady || themeBusy}
                  error={themeError}
                  onDarkModeChange={enabled => void changeDarkMode(enabled)}
                />
              ) : null}
            </View>
          );
        })}
        <View style={styles.tabBar}>
          {tabs.map(name => {
            const active = tab === name;
            return (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityLabel={name === 'Messages' && unreadCount ? `${name}, ${unreadCount} unread` : name}
                accessibilityState={{ selected: active }}
                style={styles.tabItem}
                onPress={() => setTab(name)}
              >
                {active && <View style={styles.activeIndicator} />}
                <View style={styles.tabIconWrap}>
                  <TabSvgIcon name={name} size={23} color={active ? colors.deep : colors.muted} />
                  {name === 'Messages' && unreadCount > 0 ? (
                    <View style={styles.tabUnreadBadge}>
                      <Text style={styles.tabUnreadBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
        </SettingsNavigationContext.Provider>
      </MessagingSocketContext.Provider>
    </KeyboardAvoidingScreen>
  );
}

export default function App() {
  const [nativeIconFontLoaded, iconFontError] = useFonts(
    Platform.OS === 'web' ? {} : MaterialCommunityIcons.font,
  );
  const iconFontLoaded = Platform.OS !== 'web' && nativeIconFontLoaded;

  useEffect(() => {
    if (iconFontError) {
      console.error('Unable to load MaterialCommunity icons; displaying text fallbacks instead.', iconFontError);
    }
  }, [iconFontError]);

  return (
    <IconFontContext.Provider value={iconFontLoaded}>
      <AuthProvider>
        <AuthenticatedApp />
      </AuthProvider>
    </IconFontContext.Provider>
  );
}

let darkThemeActive = false;

function createStyles() {
  const definitions = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
  authKeyboard: { flex: 1 },
  authTemplatePage: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 24, backgroundColor: colors.background },
  authTemplateContainer: {
    position: 'relative',
    overflow: 'hidden',
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    maxWidth: 768,
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  authTemplateCompactContainer: { paddingBottom: 18 },
  authTemplateFormContainer: { position: 'absolute', top: 0, height: '100%', overflow: 'hidden', backgroundColor: '#FFFFFF' },
  authTemplateFormScroll: { flex: 1 },
  authTemplateFormContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 26, paddingVertical: 20 },
  authTemplateFormTitle: { color: '#222222', fontSize: 24, fontWeight: '800', textAlign: 'center' },
  authTemplateFormHint: { color: '#666666', fontSize: 12, textAlign: 'center', marginTop: 7, marginBottom: 9 },
  authTemplateInput: { width: '100%', minHeight: 42, borderWidth: 0, borderRadius: 0, backgroundColor: '#EEEEEE', color: '#222222', paddingHorizontal: 14, marginTop: 8, fontSize: 13 },
  authTemplateButton: { minHeight: 42, borderRadius: 22, borderWidth: 1, borderColor: '#0369A1', backgroundColor: '#0369A1', alignItems: 'center', justifyContent: 'center', marginTop: 16, paddingHorizontal: 38 },
  authTemplateButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  authTemplateOverlayContainer: { position: 'absolute', top: 0, height: '100%', overflow: 'hidden', zIndex: 100 },
  authTemplateOverlay: { position: 'absolute', top: 0, left: 0, height: '100%', justifyContent: 'center' },
  authTemplateOverlayPanel: { position: 'absolute', top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  authTemplateOverlayTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '800', textAlign: 'center' },
  authTemplateOverlayCopy: { color: '#FFFFFF', fontSize: 13, fontWeight: '300', lineHeight: 20, letterSpacing: 0.4, textAlign: 'center', marginTop: 14, marginBottom: 24 },
  authTemplateGhostButton: { minHeight: 40, minWidth: 116, borderRadius: 22, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  authTemplateGhostButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  authTemplateCompactSwitchButton: { minHeight: 34, minWidth: 92, borderRadius: 17, borderWidth: 1, borderColor: '#0369A1', backgroundColor: '#0369A1', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  authTemplateCompactSwitchButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  authTemplateMobileBanner: { minHeight: 190, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0369A1', paddingHorizontal: 22, paddingVertical: 20 },
  authTemplateLogo: { width: 56, height: 56, marginBottom: 6 },
  authTemplateCompactForm: { flex: 1, minHeight: 340 },
  authTemplateCompactSwitch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  authTemplateSwitchCopy: { color: '#555555', fontSize: 13 },
  authTemplateFootnote: { color: '#595959', fontSize: 11, textAlign: 'center', marginTop: 14, paddingHorizontal: 10 },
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
  loadingArtwork: { width: 260, height: 260 },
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
  storyAvatarRing: { borderWidth: 2, borderColor: '#E1306C', padding: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  storyAvatarGap: { alignItems: 'center', justifyContent: 'center' },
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
  quickAction: { flex: 1, height: 88, backgroundColor: '#F0F9FF', borderRadius: 16, borderWidth: 1, borderColor: '#BAE6FD', alignItems: 'center', justifyContent: 'center', shadowColor: colors.deep, shadowOpacity: 0.08, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  quickActionPressed: { backgroundColor: '#DDF3FF', borderColor: colors.primary, transform: [{ scale: 0.98 }] },
  quickIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: colors.deep, alignItems: 'center', justifyContent: 'center', marginBottom: 7 },
  quickLabel: { color: colors.deep, fontSize: 11, fontWeight: '800' },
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
  inboxListContent: { paddingHorizontal: 0, paddingTop: 8, paddingBottom: 94, gap: 0 },
  seamlessListContent: { paddingHorizontal: 0, paddingTop: 8, gap: 0 },
  inboxLoader: { marginTop: 20 },
  newConversationButton: { position: 'absolute', right: 20, bottom: 18, minHeight: 54, borderRadius: 27, paddingHorizontal: 18, backgroundColor: colors.deep, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, elevation: 5, shadowColor: '#102A43', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  newConversationLabel: { color: colors.white, fontSize: 13, fontWeight: '800' },
  modalScreen: { flex: 1, backgroundColor: colors.background },
  modalHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border },
  threadModalHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, backgroundColor: '#1E293B', borderBottomWidth: 1, borderBottomColor: '#334155', shadowColor: '#0F172A', shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  publicProfileHeader: { backgroundColor: '#1E293B', borderBottomColor: '#334155', shadowColor: '#0F172A', shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  threadHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  threadHeaderButton: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  threadHeaderButtonActive: { opacity: 0.72 },
  threadThemeIcon: { width: 34, height: 34, borderRadius: 7, backgroundColor: 'transparent' },
  threadSearchBar: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, marginHorizontal: 16, marginTop: 10, marginBottom: 8, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: '#475569', backgroundColor: '#334155' },
  threadSearchInput: { flex: 1, minWidth: 0, minHeight: 42, color: '#F8FAFC', paddingVertical: 8, fontSize: 14 },
  threadSearchCount: { color: '#CBD5E1', fontSize: 11, fontWeight: '700' },
  threadSearchClear: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#475569' },
  modalTitle: { color: colors.text, fontSize: 19, fontWeight: '900' },
  publicProfileHeaderTitle: { color: colors.white },
  publicProfileHeaderSubtitle: { color: '#CBD5E1' },
  threadHeaderTitle: { color: colors.white },
  modalSubtitle: { color: colors.secondary, fontSize: 12, marginTop: 4 },
  threadPresence: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  threadPresenceDot: { backgroundColor: '#94A3B8' },
  threadPresenceText: { color: '#CBD5E1' },
  threadTypingPresenceText: { color: '#7DD3FC', fontWeight: '800' },
  presenceDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.muted },
  presenceDotOnline: { backgroundColor: '#22C55E' },
  typingPresenceText: { color: colors.deep, fontWeight: '800' },
  modalClose: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  modalCloseText: { color: colors.secondary, fontSize: 28, lineHeight: 32 },
  threadHeading: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  threadHeadingText: { flex: 1, minWidth: 0, marginLeft: 12 },
  threadCanvas: { flex: 1, overflow: 'hidden', position: 'relative' },
  threadWallpaperImage: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' },
  wallpaperDimmerOverlay: { ...StyleSheet.absoluteFill, backgroundColor: '#000000' },
  threadContent: { flex: 1 },
  threadMessageList: { flex: 1 },
  threadMessages: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 16, paddingVertical: 18, gap: 10 },
  threadSearchResults: { justifyContent: 'flex-start' },
  messageBubble: { maxWidth: '84%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  messageText: { color: colors.text, fontSize: 14, lineHeight: 20 },
  messageTextMine: { color: colors.white },
  chatAttachmentContainer: { marginBottom: 4, maxWidth: 240 },
  chatAttachmentImage: { width: 220, height: 180, borderRadius: 12, backgroundColor: '#0F172A' },
  chatAttachmentError: { color: '#FCA5A5', fontSize: 11, marginTop: 4 },
  viewOnceMessageButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, borderRadius: 12, backgroundColor: 'rgba(15,23,42,0.22)' },
  viewOnceMessageText: { color: '#E0F2FE', fontSize: 13, fontWeight: '700' },
  viewOnceViewer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: 'rgba(2,6,23,0.98)' },
  viewOnceClose: { position: 'absolute', top: 44, right: 20, zIndex: 1, width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: '#1E293B' },
  viewOnceImage: { width: '100%', height: '82%' },
  viewOnceViewerLabel: { color: '#CBD5E1', fontSize: 12, marginTop: 8 },
  messageMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5, marginTop: 5 },
  messageTime: { color: colors.muted, fontSize: 10, textAlign: 'right' },
  messageStatus: { minWidth: 12, minHeight: 14, alignItems: 'center', justifyContent: 'center' },
  messageTimeMine: { color: '#D8F1FF' },
  messageComposer: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.border },
  threadComposerDock: { gap: 8, marginHorizontal: 14, marginTop: 8, marginBottom: 12, backgroundColor: 'transparent' },
  threadComposerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  threadAttachButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, borderWidth: 1, borderColor: '#334155', backgroundColor: '#0F172A' },
  threadComposerPill: { minHeight: 48, flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, paddingRight: 12, borderRadius: 24, backgroundColor: '#000000' },
  threadComposerPillWithAttachment: { flexDirection: 'column', alignItems: 'stretch', gap: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 20 },
  threadComposerInputRow: { minHeight: 40, flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  pendingMessageImage: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: '#1F2937' },
  pendingMessageImagePreviewButton: { width: 52, height: 52, borderRadius: 12, overflow: 'hidden', backgroundColor: '#0F172A' },
  pendingMessageImagePreview: { width: 52, height: 52, borderRadius: 12, backgroundColor: '#0F172A' },
  pendingMessageImageName: { minWidth: 0, flex: 1, color: '#F1F5F9', fontSize: 12, fontWeight: '600' },
  viewOnceToggle: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, borderWidth: 1, borderColor: '#475569', backgroundColor: '#0F172A' },
  viewOnceToggleSelected: { backgroundColor: '#0284C7', borderColor: '#38BDF8' },
  removePendingImage: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, borderWidth: 1, borderColor: '#334155', backgroundColor: '#0F172A' },
  fullscreenAttachmentViewer: { flex: 1, paddingHorizontal: 14, paddingTop: 54, paddingBottom: 16, backgroundColor: 'rgba(2,6,23,0.96)' },
  fullscreenAttachmentClose: { position: 'absolute', top: 44, right: 20, zIndex: 1, width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: '#1E293B' },
  fullscreenAttachmentImage: { flex: 1, width: '100%', minHeight: 0 },
  fullscreenAttachmentFooter: { gap: 8, paddingTop: 8, paddingBottom: 4 },
  fullscreenAttachmentLabel: { color: '#CBD5E1', fontSize: 12, textAlign: 'center' },
  fullscreenAttachmentError: { color: '#FCA5A5', fontSize: 12, textAlign: 'center' },
  fullscreenAttachmentComposerRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  fullscreenCaptionPill: { minHeight: 48, flex: 1, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 24, backgroundColor: '#1E293B' },
  fullscreenCaptionInput: { minHeight: 40, maxHeight: 96, color: '#FFFFFF', paddingVertical: 6, fontSize: 16 },
  fullscreenSendButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: '#0284C7' },
  threadComposerInput: { flex: 1, minHeight: 40, maxHeight: 108, color: '#FFFFFF', paddingVertical: 6, fontSize: 16, textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  threadSendButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000' },
  threadSendButtonDisabled: { opacity: 0.78 },
  composerInput: { flex: 1, minHeight: 46, maxHeight: 120, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, color: colors.text, fontSize: 14 },
  sendButton: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.deep },
  sendButtonText: { color: colors.white, fontSize: 19, fontWeight: '800' },
  appearancePanel: { padding: 20, paddingBottom: 36 },
  appearanceTitle: { color: colors.text, fontSize: 22, fontWeight: '900' },
  appearanceDescription: { color: colors.secondary, fontSize: 13, lineHeight: 19, marginTop: 6 },
  appearanceSectionHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  appearanceSectionTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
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
  chatColorGroupTitle: { color: colors.text, fontSize: 13, fontWeight: '800', marginTop: 14, marginBottom: 8 },
  chatColorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chatColorField: { flexGrow: 1, flexBasis: '47%', minWidth: 132, padding: 9, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  chatColorLabel: { color: colors.secondary, fontSize: 10, fontWeight: '700', marginBottom: 6 },
  chatColorChoice: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 7 },
  chatColorChoiceText: { flex: 1, color: colors.text, fontSize: 12, fontWeight: '700' },
  chatColorPreview: { width: 24, height: 24, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(16,42,67,0.2)' },
  chatColorOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 8 },
  chatColorOption: { width: 25, height: 25, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: 'transparent' },
  chatColorOptionSelected: { borderColor: colors.deep, backgroundColor: '#E0F2FE' },
  chatColorOptionSwatch: { width: 17, height: 17, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(16,42,67,0.15)' },
  chatPaletteActions: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 14 },
  chatPaletteReset: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  chatPaletteResetText: { color: colors.secondary, fontSize: 11, fontWeight: '800' },
  chatPaletteApply: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.deep },
  chatPaletteApplyText: { color: colors.white, fontSize: 12, fontWeight: '800' },
  wallpaperActions: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 },
  wallpaperDimmerOptions: { flexDirection: 'row', gap: 8 },
  wallpaperDimmerOption: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  wallpaperDimmerOptionText: { color: colors.deep, fontSize: 13, fontWeight: '800' },
  wallpaperButton: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.pale, borderRadius: 13, paddingHorizontal: 15 },
  wallpaperButtonText: { color: colors.deep, fontSize: 13, fontWeight: '800' },
  wallpaperGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  wallpaperOption: { flexGrow: 1, flexBasis: '46%', minWidth: 140, overflow: 'hidden', borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  wallpaperPreview: { width: '100%', height: 118, backgroundColor: colors.background },
  noWallpaperPreview: { width: '100%', height: 118, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  wallpaperOptionFooter: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  conversationRow: { height: 76, backgroundColor: 'transparent', paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center' },
  conversationAvatar: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center' },
  conversationSummary: { flex: 1, marginLeft: 12, justifyContent: 'center' },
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
  postButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.deep, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 8 },
  filterRow: { height: 52, flexDirection: 'row', paddingHorizontal: 20, gap: 8 },
  filterChip: { height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  filterChipActive: { backgroundColor: colors.deep, borderColor: colors.deep },
  filterText: { color: colors.secondary, fontSize: 12, fontWeight: '700' },
  filterTextActive: { color: colors.white },
  eventListCard: { height: 164, backgroundColor: colors.white, borderRadius: 18, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', flexDirection: 'row' },
  registerPill: { alignSelf: 'flex-start', marginTop: 14, backgroundColor: colors.pale, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  registerText: { color: colors.deep, fontSize: 11, fontWeight: '800' },
  profileCard: { minHeight: 270, borderRadius: 24, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingVertical: 20, marginBottom: 12 },
  socialProfileContent: { paddingHorizontal: 20, paddingBottom: 36 },
  connectContent: { paddingHorizontal: 0, paddingBottom: 36 },
  connectGlassBlur: { ...StyleSheet.absoluteFill },
  connectGlassTint: { ...StyleSheet.absoluteFill, backgroundColor: darkThemeActive ? 'rgba(11,18,32,0.12)' : 'rgba(255,255,255,0.16)' },
  connectGlassHighlight: { position: 'absolute', top: 0, left: 22, right: 22, height: 1, backgroundColor: darkThemeActive ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.92)' },
  connectHero: {
    position: 'relative',
    marginHorizontal: 16,
    marginTop: 6,
    padding: 20,
    borderRadius: 24,
    backgroundColor: darkThemeActive ? 'rgba(18,48,71,0.74)' : 'rgba(255,255,255,0.58)',
    borderWidth: 1,
    borderColor: darkThemeActive ? 'rgba(125,211,252,0.3)' : 'rgba(255,255,255,0.9)',
    overflow: 'hidden',
    shadowColor: colors.deep,
    shadowOpacity: darkThemeActive ? 0.2 : 0.08,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 9 },
    elevation: 3,
  },
  connectHeroGlowTop: { position: 'absolute', top: -98, right: -66, width: 230, height: 230, borderRadius: 115, backgroundColor: darkThemeActive ? 'rgba(56,189,248,0.22)' : 'rgba(56,189,248,0.24)' },
  connectHeroGlowBottom: { position: 'absolute', bottom: -96, left: -72, width: 200, height: 200, borderRadius: 100, backgroundColor: darkThemeActive ? 'rgba(14,165,233,0.18)' : 'rgba(14,165,233,0.14)' },
  connectHeroMark: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  connectHeroEyebrow: { color: colors.deep, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  connectHeroTitle: { color: colors.text, fontSize: 24, lineHeight: 30, fontWeight: '900', marginTop: 18 },
  connectHeroDescription: { color: colors.secondary, fontSize: 13, lineHeight: 19, marginTop: 7 },
  connectHeroActions: { flexDirection: 'row', gap: 9, marginTop: 18 },
  connectPrimaryAction: { minHeight: 42, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 10, backgroundColor: colors.deep },
  connectPrimaryActionText: { color: colors.white, fontSize: 12, fontWeight: '900' },
  connectActionLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  connectSecondaryAction: { minHeight: 42, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 10, borderWidth: 1, borderColor: darkThemeActive ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.9)', backgroundColor: darkThemeActive ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.42)' },
  connectSecondaryActionText: { color: colors.deep, fontSize: 12, fontWeight: '900' },
  connectStats: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, marginTop: 18, paddingTop: 12 },
  connectStat: { flex: 1, alignItems: 'center' },
  connectStatValue: { color: colors.text, fontSize: 16, fontWeight: '900' },
  connectStatLabel: { color: colors.secondary, fontSize: 10, marginTop: 2 },
  connectSectionCard: {
    position: 'relative',
    marginHorizontal: 16,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderRadius: 20,
    backgroundColor: darkThemeActive ? 'rgba(15,27,43,0.78)' : 'rgba(255,255,255,0.68)',
    borderWidth: 1,
    borderColor: darkThemeActive ? 'rgba(125,211,252,0.18)' : 'rgba(255,255,255,0.9)',
    overflow: 'hidden',
    shadowColor: colors.deep,
    shadowOpacity: darkThemeActive ? 0.16 : 0.055,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  connectSectionSubtitle: { color: colors.muted, fontSize: 10, marginTop: 3 },
  connectSmallAction: { minHeight: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: darkThemeActive ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.86)', backgroundColor: darkThemeActive ? 'rgba(125,211,252,0.12)' : 'rgba(224,242,254,0.62)' },
  connectSmallActionText: { color: colors.deep, fontSize: 11, fontWeight: '900' },
  connectEmptyHint: { color: colors.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center', paddingVertical: 20, paddingHorizontal: 12 },
  instagramProfileHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  instagramHandle: { color: colors.text, fontSize: 19, fontWeight: '900' },
  profileHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  profileHeaderAction: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  profileHeaderActionText: { color: colors.text, fontSize: 23, lineHeight: 26, fontWeight: '700' },
  instagramProfileSummary: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  profileStats: { flex: 1, flexDirection: 'row', justifyContent: 'space-around', marginLeft: 10 },
  profileStat: { minWidth: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  profileStatValue: { color: colors.text, fontSize: 17, fontWeight: '900' },
  profileStatLabel: { color: colors.secondary, fontSize: 10, marginTop: 2 },
  profileIdentity: { marginTop: 4 },
  profileIdentityName: { color: colors.text, fontSize: 15, fontWeight: '900' },
  profileIdentityMeta: { color: colors.secondary, fontSize: 12, marginTop: 3 },
  profileIdentityBio: { color: colors.text, fontSize: 13, lineHeight: 19, marginTop: 5 },
  socialLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  socialLinkButton: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 16, backgroundColor: colors.pale },
  socialLinkText: { color: colors.deep, fontSize: 12, fontWeight: '800' },
  editProfileDetailsButton: { minHeight: 42, justifyContent: 'center', alignItems: 'center', marginTop: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  editProfileDetailsText: { color: colors.deep, fontSize: 13, fontWeight: '800' },
  profileEditorContent: { padding: 20, paddingBottom: 36 },
  profileEditorLabel: { color: colors.text, fontSize: 14, fontWeight: '800', marginTop: 16, marginBottom: 7 },
  profileEditorInput: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.white, color: colors.text, paddingHorizontal: 13, fontSize: 14 },
  profileEditorBioInput: { minHeight: 130, paddingVertical: 12 },
  profileEditorCount: { color: colors.muted, fontSize: 11, textAlign: 'right', marginTop: 5 },
  profileEditorHint: { color: colors.muted, fontSize: 11, marginTop: 5 },
  profileActionsRow: { flexDirection: 'row', gap: 8, marginTop: 15 },
  profileActionButton: { flex: 1, height: 40, borderRadius: 11, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  profilePhotoButton: { alignSelf: 'stretch', marginTop: 14 },
  profileActionButtonText: { color: colors.text, fontSize: 12, fontWeight: '800' },
  profileActionPrimary: { backgroundColor: colors.deep, borderColor: colors.deep },
  profileActionPrimaryText: { color: colors.white },
  profileSectionHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  profileSectionTitle: { color: colors.text, fontSize: 15, fontWeight: '900' },
  profileSectionMeta: { color: colors.muted, fontSize: 11, flexShrink: 1, textAlign: 'right' },
  newPostButton: { backgroundColor: colors.pale, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
  newPostButtonText: { color: colors.deep, fontSize: 12, fontWeight: '800' },
  socialPostGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 5 },
  socialPostGridTile: { width: '32%', aspectRatio: 1, borderRadius: 8, backgroundColor: colors.pale, overflow: 'hidden', marginBottom: 3 },
  socialPostMultiImageBadge: { position: 'absolute', top: 7, right: 7, width: 25, height: 25, borderRadius: 13, backgroundColor: 'rgba(16,42,67,0.68)', alignItems: 'center', justifyContent: 'center' },
  postViewerContent: { padding: 16, paddingBottom: 32 },
  postViewerImageFrame: { width: '100%', aspectRatio: 1, maxHeight: 480, borderRadius: 16, overflow: 'hidden', backgroundColor: '#0B1220', alignSelf: 'center' },
  postViewerImage: { width: '100%', height: '100%' },
  postViewerCarouselControls: { position: 'absolute', left: 10, right: 10, top: '45%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  postViewerCarouselButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(16,42,67,0.7)', alignItems: 'center', justifyContent: 'center' },
  postViewerCarouselText: { color: colors.white, fontSize: 27, lineHeight: 30 },
  postViewerImageCount: { color: colors.white, backgroundColor: 'rgba(16,42,67,0.7)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, fontSize: 11, fontWeight: '800' },
  postViewerActions: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  postViewerAction: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  postViewerLikeIcon: { color: colors.secondary, fontSize: 20 },
  postViewerLiked: { color: colors.error },
  postViewerActionText: { color: colors.secondary, fontSize: 11, fontWeight: '700' },
  postViewerCaption: { color: colors.text, fontSize: 13, lineHeight: 20, marginBottom: 10 },
  postViewerCaptionName: { color: colors.text, fontWeight: '900' },
  postViewerComments: { gap: 8, paddingVertical: 8 },
  postViewerComment: { color: colors.secondary, fontSize: 12, lineHeight: 18 },
  postCommentComposer: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, marginTop: 8 },
  postCommentInput: { flex: 1, color: colors.text, fontSize: 13, paddingVertical: 10 },
  postCommentButton: { paddingHorizontal: 10, paddingVertical: 8 },
  postCommentButtonText: { color: colors.deep, fontSize: 12, fontWeight: '900' },
  storyRail: { gap: 12, paddingVertical: 6, paddingRight: 20 },
  storyTile: { width: 72, alignItems: 'center', gap: 6 },
  storyTileAvatar: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  storyTileLabel: { maxWidth: 72, color: colors.secondary, fontSize: 10, textAlign: 'center' },
  storyAddBadge: { position: 'absolute', right: 0, bottom: 0, width: 21, height: 21, borderRadius: 11, borderWidth: 2, borderColor: colors.white, backgroundColor: colors.deep, alignItems: 'center', justifyContent: 'center' },
  discoverSearchBox: { marginHorizontal: 0, marginTop: 0, marginBottom: 8, borderColor: darkThemeActive ? 'rgba(125,211,252,0.2)' : 'rgba(255,255,255,0.9)', backgroundColor: darkThemeActive ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.5)' },
  discoverPersonRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 8, marginTop: 7, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  connectDiscoverPersonRow: { borderColor: darkThemeActive ? 'rgba(125,211,252,0.15)' : 'rgba(255,255,255,0.88)', backgroundColor: darkThemeActive ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.48)' },
  discoverPersonIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  discoverPersonInfo: { flex: 1, marginLeft: 10 },
  followButton: { minWidth: 82, height: 34, borderRadius: 9, backgroundColor: colors.deep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9 },
  connectFollowButton: { borderWidth: 1, borderColor: darkThemeActive ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.52)' },
  followButtonText: { color: colors.white, fontSize: 11, fontWeight: '800' },
  followButtonFollowing: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  followButtonFollowingText: { color: colors.text },
  friendButton: { backgroundColor: '#E0F2FE', borderColor: '#7DD3FC' },
  friendButtonText: { color: colors.deep },
  profileInfoRow: { minHeight: 54, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.border },
  profileInfoTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  profileInfoSubtitle: { color: colors.secondary, fontSize: 11, marginTop: 3 },
  statusComposerContent: { flex: 1, padding: 20 },
  imagePickerButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, marginBottom: 12 },
  imagePickerButtonText: { color: colors.deep, fontSize: 13, fontWeight: '800' },
  statusImagePreviewFrame: { height: 220, marginBottom: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.pale, position: 'relative' },
  statusImagePreview: { width: '100%', height: '100%' },
  previewRemoveButton: { position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(16,42,67,0.78)', alignItems: 'center', justifyContent: 'center' },
  previewRemoveText: { color: colors.white, fontSize: 22, lineHeight: 25 },
  statusComposerInput: { minHeight: 190, borderRadius: 18, padding: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: 17, lineHeight: 24, textAlignVertical: 'top' },
  statusCharacterCount: { color: colors.muted, fontSize: 11, textAlign: 'right', marginTop: 8 },
  postComposerContent: { padding: 20, paddingBottom: 36 },
  postPreviewRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  postPreviewFrame: { flex: 1, aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.pale, position: 'relative' },
  postPreviewImage: { width: '100%', height: '100%' },
  postCaptionInput: { minHeight: 130, borderRadius: 14, padding: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: 15, lineHeight: 21, textAlignVertical: 'top' },
  storyViewerBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(16, 42, 67, 0.76)', padding: 20 },
  storyViewerCard: { width: '100%', maxWidth: 460, maxHeight: '85%', minHeight: 360, borderRadius: 26, backgroundColor: '#071526', padding: 22, justifyContent: 'space-between', overflow: 'hidden', borderWidth: 1, borderColor: '#17466A' },
  storyGlowBlue: { position: 'absolute', top: -85, right: -85, width: 220, height: 220, borderRadius: 110, backgroundColor: '#0EA5E9', opacity: 0.28 },
  storyGlowViolet: { position: 'absolute', bottom: -115, left: -90, width: 260, height: 260, borderRadius: 130, backgroundColor: '#7C3AED', opacity: 0.22 },
  storyGlowMint: { position: 'absolute', top: 118, right: 24, width: 54, height: 4, borderRadius: 2, backgroundColor: '#A3E635', opacity: 0.9 },
  storyViewerHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 1 },
  storyViewerByline: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  storyViewerNameBlock: { flex: 1 },
  storyViewerName: { color: colors.white, fontSize: 14, fontWeight: '800' },
  storyViewerMeta: { color: '#A9C1D4', fontSize: 11, marginTop: 3 },
  storyViewerClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  storyViewerCloseText: { color: colors.white, fontSize: 25, lineHeight: 28 },
  storyArtworkLabel: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 28 },
  storyArtworkAccent: { width: 27, height: 3, borderRadius: 2, backgroundColor: '#A3E635' },
  storyArtworkEyebrow: { color: '#BAE6FD', fontSize: 10, fontWeight: '900', letterSpacing: 1.6 },
  storyViewerMessageScroll: { flexShrink: 1, maxHeight: 250, marginTop: 16 },
  storyViewerText: { color: colors.white, fontSize: 27, lineHeight: 36, fontWeight: '800', textAlign: 'left', paddingVertical: 8 },
  storyViewerImage: { width: '100%', height: 320, maxHeight: '55%', marginTop: 18, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)' },
  storyViewerFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 18 },
  storyViewProfileText: { color: '#7DD3FC', fontSize: 12, fontWeight: '800' },
  publicProfileContent: { flexGrow: 1, alignItems: 'stretch', gap: 14, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 36, backgroundColor: colors.background },
  publicProfileCard: { padding: 18, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, shadowColor: '#102A43', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  publicProfileSummary: { minHeight: 112, flexDirection: 'row', alignItems: 'center' },
  publicProfileAvatar: { width: 112, justifyContent: 'center' },
  publicProfileAvatarRing: { width: 102, height: 102, borderRadius: 51, borderWidth: 3, borderColor: '#E1306C', padding: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  publicProfileStats: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  publicProfileStat: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  publicProfileStatDivider: { width: 1, height: 36, backgroundColor: colors.border },
  publicProfileStatValue: { color: colors.text, fontSize: 19, fontWeight: '800' },
  publicProfileStatLabel: { color: colors.secondary, fontSize: 11, marginTop: 3 },
  publicProfileIdentity: { alignItems: 'flex-start', marginTop: 14 },
  publicProfileName: { color: colors.text, fontSize: 16, fontWeight: '900' },
  publicProfileHandle: { color: colors.secondary, fontSize: 12, marginTop: 4 },
  publicProfileBio: { color: colors.text, fontSize: 14, lineHeight: 21, marginTop: 7, maxWidth: '100%' },
  publicProfileActions: { width: '100%', flexDirection: 'row', gap: 8, marginTop: 18 },
  publicProfileGalleryCard: { padding: 18, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, shadowColor: '#102A43', shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  publicProfileGalleryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  publicProfileGalleryTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  publicProfileGallerySubtitle: { color: colors.secondary, fontSize: 11, marginTop: 4 },
  publicProfileGalleryEmpty: { minHeight: 170, alignItems: 'center', justifyContent: 'center', marginTop: 14, padding: 18, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  publicProfileGalleryIcon: { width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 12, backgroundColor: colors.pale },
  publicProfileGalleryEmptyTitle: { color: colors.text, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  publicProfileGalleryEmptyText: { maxWidth: 250, color: colors.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  friendBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#E0F2FE', borderRadius: 14, paddingHorizontal: 13, paddingVertical: 7, marginTop: 16 },
  friendBadgeText: { color: colors.deep, fontSize: 12, fontWeight: '900' },
  followsYouLabel: { color: colors.secondary, fontSize: 12, fontWeight: '700', marginTop: 14 },
  profilePictureButton: { backgroundColor: colors.pale, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, marginTop: 8 },
  profilePictureButtonText: { color: colors.deep, fontSize: 11, fontWeight: '800' },
  profileName: { color: colors.text, fontSize: 21, fontWeight: '900', marginTop: 10 },
  profileHandle: { color: colors.secondary, fontSize: 13, marginTop: 4 },
  settingRow: { height: 72, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border, marginTop: 8, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  settingIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  settingTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  chevron: { color: colors.muted, fontSize: 26 },
  settingsContent: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  settingsCard: { padding: 18, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  settingsRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  settingsText: { flex: 1 },
  settingsTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  settingsDescription: { color: colors.secondary, fontSize: 13, lineHeight: 19, marginTop: 4 },
  tabBar: { height: 76, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', paddingTop: 8, paddingBottom: 8, shadowColor: '#102A43', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: -3 }, elevation: 8 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', position: 'relative', gap: 2 },
  activeIndicator: { position: 'absolute', top: -9, width: 34, height: 3, borderRadius: 2, backgroundColor: colors.primary },
  tabIconWrap: { width: 30, height: 28, alignItems: 'center', justifyContent: 'center' },
  tabUnreadBadge: { position: 'absolute', top: -3, right: -5, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.error, borderWidth: 1.5, borderColor: colors.white, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  tabUnreadBadgeText: { color: colors.white, fontSize: 8, lineHeight: 10, fontWeight: '900' },
  tabLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', marginTop: 3 },
  tabLabelActive: { color: colors.deep },
  });

  if (!darkThemeActive) return StyleSheet.create(definitions);

  const themedDefinitions = Object.fromEntries(
    Object.entries(definitions).map(([name, style]) => {
      const themedStyle: Record<string, unknown> = {};
      for (const [property, value] of Object.entries(style)) {
        themedStyle[property] = typeof value === 'string'
          ? darkThemeStyleColor(value, property)
          : value;
      }
      return [name, themedStyle];
    }),
  );
  return StyleSheet.create(themedDefinitions as typeof definitions);
}

function darkThemeStyleColor(value: string, property: string): string {
  if (!value.startsWith('#') || !/^#[\da-f]{6}$/i.test(value)) return value;
  const red = parseInt(value.slice(1, 3), 16) / 255;
  const green = parseInt(value.slice(3, 5), 16) / 255;
  const blue = parseInt(value.slice(5, 7), 16) / 255;
  const brightness = (Math.max(red, green, blue) + Math.min(red, green, blue)) / 2;
  const saturation = Math.max(red, green, blue) - Math.min(red, green, blue);

  if (property === 'color' && brightness < 0.42) return '#CBD5E1';
  if (property === 'shadowColor') return '#000000';
  if (property.toLowerCase().includes('border') && brightness > 0.58 && saturation < 0.5) return '#334155';
  if (property.toLowerCase().includes('background') && brightness > 0.76 && saturation < 0.48) {
    return brightness > 0.94 ? '#111827' : '#182235';
  }
  return value;
}

let styles = createStyles();

function setAppTheme(theme: 'light' | 'dark') {
  darkThemeActive = theme === 'dark';
  colors = darkThemeActive ? darkColors : lightColors;
  styles = createStyles();
}
