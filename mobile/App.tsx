import React, { useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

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
type IconName = '⌂' | '◫' | '◷' | '○' | '✦';

const tabs: { name: Tab; icon: IconName }[] = [
  { name: 'Home', icon: '⌂' },
  { name: 'Messages', icon: '◫' },
  { name: 'Events', icon: '◷' },
  { name: 'Profile', icon: '○' },
  { name: 'Connect', icon: '✦' },
];

const apiBase = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

function Avatar({ size = 44, name = 'N' }: { size?: number; name?: string }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={{ color: colors.deep, fontWeight: '800', fontSize: size * 0.38 }}>{name[0]}</Text>
    </View>
  );
}

function ScreenHeader({ title, subtitle, notification = false }: { title: string; subtitle?: string; notification?: boolean }) {
  return (
    <View style={styles.screenHeader}>
      <View>
        <Text style={styles.brandText}>EKUSA</Text>
        {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
      </View>
      {notification ? (
        <View style={styles.headerActions}>
          <Pressable style={styles.iconButton}><Text style={styles.iconButtonText}>♢</Text><View style={styles.badgeDot} /></Pressable>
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

function HomeScreen({ setTab }: { setTab: (tab: Tab) => void }) {
  const [home, setHome] = useState<any>(null);

  useEffect(() => {
    fetch(`${apiBase}/home`).then(r => r.json()).then(setHome).catch(() => setHome({ announcements: [], events: [], discussions: [] }));
  }, []);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <ScreenHeader title="Neema" subtitle="Good morning, Neema" notification />
      <View style={styles.welcomeCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.welcomeEyebrow}>EKUSA COMMUNITY</Text>
          <Text style={styles.welcomeTitle}>Growing Into{'\n'}Greatness as a Team.</Text>
          <Text style={styles.welcomeCaption}>Your campus community, all in one place.</Text>
        </View>
        <View style={styles.welcomeOrb}><Text style={{ fontSize: 38 }}>✦</Text></View>
      </View>

      <SectionHeader title="Announcements" action="View all" />
      {home?.announcements?.length ? home.announcements.map((a: any) => (
        <Pressable key={a.id} style={styles.announcementCard} onPress={() => setTab('Messages')}>
          <View style={styles.announcementRail} />
          <View style={{ flex: 1 }}>
            <View style={styles.inline}>
              <Text style={styles.officialBadge}>EKUSA OFFICIAL</Text>
              <Text style={styles.cardMeta}>{a.publishedAt ? new Date(a.publishedAt).toLocaleDateString() : ''}</Text>
            </View>
            <Text style={styles.cardTitle}>{a.title}</Text>
            <Text numberOfLines={2} style={styles.cardBody}>{a.body}</Text>
          </View>
        </Pressable>
      )) : <View style={styles.emptyCard}><Text style={styles.emptyText}>No announcements yet</Text></View>}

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

function MessagesScreen() {
  const [inner, setInner] = useState<'Inbox' | 'Forum' | 'Announcements'>('Inbox');
  const [search, setSearch] = useState('');
  const [messages, setMessages] = useState<any[]>([]);

  useEffect(() => {
    fetch(`${apiBase}/conversations`).then(r => r.json()).then(d => setMessages(Array.isArray(d) ? d : d.data || [])).catch(() => setMessages([]));
  }, []);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Messages" subtitle="Stay connected" />
      <View style={styles.segment}>
        {(['Inbox', 'Forum', 'Announcements'] as const).map(item => (
          <Pressable key={item} style={[styles.segmentItem, inner === item && styles.segmentActive]} onPress={() => setInner(item)}>
            <Text style={[styles.segmentText, inner === item && styles.segmentTextActive]}>{item}</Text>
          </Pressable>
        ))}
      </View>
      {inner === 'Inbox' ? (
        <>
          <View style={styles.searchBox}><Text style={styles.searchIcon}>⌕</Text><TextInput value={search} onChangeText={setSearch} placeholder="Search conversations" placeholderTextColor={colors.muted} style={styles.searchInput} /></View>
          <ScrollView contentContainerStyle={styles.listContent}>
            {messages.length ? messages.map((c: any) => (
              <Pressable key={c.id} style={styles.conversationRow}>
                <Avatar name={c.name || 'E'} size={50} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={styles.rowBetween}><Text style={styles.rowTitle}>{c.name}</Text><Text style={styles.cardMeta}>Now</Text></View>
                  <Text numberOfLines={1} style={styles.cardBody}>{c.preview || 'Start a conversation'}</Text>
                </View>
              </Pressable>
            )) : <View style={styles.emptyState}><View style={styles.emptyIcon}><Text style={{ fontSize: 30 }}>◫</Text></View><Text style={styles.emptyTitle}>No conversations yet</Text><Text style={styles.emptySubtitle}>Discover a student to start chatting.</Text></View>}
          </ScrollView>
        </>
      ) : inner === 'Forum' ? (
        <ScrollView contentContainerStyle={styles.listContent}>
          <Pressable style={styles.createPost}><Text style={{ color: colors.secondary }}>Share something with EKUSA…</Text><View style={styles.postButton}><Text style={{ color: colors.white, fontWeight: '800' }}>Post</Text></View></Pressable>
          <View style={styles.emptyState}><View style={styles.emptyIcon}><Text style={{ fontSize: 30 }}>◫</Text></View><Text style={styles.emptyTitle}>The forum is quiet</Text><Text style={styles.emptySubtitle}>Be the first to start a discussion.</Text></View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.listContent}>
          <View style={styles.emptyState}><View style={styles.emptyIcon}><Text style={{ fontSize: 30 }}>♢</Text></View><Text style={styles.emptyTitle}>All caught up</Text><Text style={styles.emptySubtitle}>Official EKUSA updates will appear here.</Text></View>
        </ScrollView>
      )}
    </View>
  );
}

function EventsScreen() {
  const [events, setEvents] = useState<any[]>([]);
  const [filter, setFilter] = useState('Upcoming');

  useEffect(() => {
    fetch(`${apiBase}/events`).then(r => r.json()).then(d => setEvents(Array.isArray(d) ? d : d.data || [])).catch(() => setEvents([]));
  }, []);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Events" subtitle="What’s happening" />
      <View style={styles.filterRow}>
        {['Upcoming', 'Happening soon', 'Past'].map(item => (
          <Pressable key={item} onPress={() => setFilter(item)} style={[styles.filterChip, filter === item && styles.filterChipActive]}><Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item}</Text></Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.listContent}>
        {events.length ? events.map(event => (
          <Pressable key={event.id} style={styles.eventListCard}>
            <View style={styles.eventPosterLarge}><Text style={styles.eventPosterText}>{event.title[0]}</Text></View>
            <View style={{ flex: 1, padding: 14 }}>
              <Text style={styles.eventDate}>{event.startsAt ? new Date(event.startsAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : 'TBA'}</Text>
              <Text style={styles.cardTitle}>{event.title}</Text>
              <Text style={styles.cardMeta}>⌖ {event.venue || 'Venue TBA'}</Text>
              <View style={styles.registerPill}><Text style={styles.registerText}>View event</Text></View>
            </View>
          </Pressable>
        )) : <View style={styles.emptyState}><View style={styles.emptyIcon}><Text style={{ fontSize: 30 }}>◷</Text></View><Text style={styles.emptyTitle}>No upcoming events</Text><Text style={styles.emptySubtitle}>New EKUSA events will appear here.</Text></View>}
      </ScrollView>
    </View>
  );
}

function ProfileScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scrollContent}>
      <ScreenHeader title="Profile" subtitle="My EKUSA" />
      <View style={styles.profileCard}>
        <Avatar size={82} name="Neema" />
        <Text style={styles.profileName}>Neema Njeri</Text>
        <Text style={styles.profileHandle}>@neema • Computer Science</Text>
        <View style={styles.memberPill}><View style={styles.memberDot} /><Text style={styles.memberText}>Verified EKUSA member</Text></View>
      </View>
      {[
        ['○', 'Edit profile', 'Personal details and bio'],
        ['◈', 'Privacy', 'Visibility and blocking'],
        ['♢', 'Notifications', 'Alerts and quiet hours'],
        ['⌘', 'Account security', 'Password and sessions'],
      ].map(([icon, title, subtitle]) => (
        <Pressable key={title} style={styles.settingRow}>
          <View style={styles.settingIcon}><Text style={{ color: colors.deep, fontSize: 17 }}>{icon}</Text></View>
          <View style={{ flex: 1 }}><Text style={styles.settingTitle}>{title}</Text><Text style={styles.cardMeta}>{subtitle}</Text></View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ))}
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

export default function App() {
  const [tab, setTab] = useState<Tab>('Home');

  return (
    <SafeAreaView style={styles.app}>
      <StatusBar barStyle="dark-content" />
      {tab === 'Home' && <HomeScreen setTab={setTab} />}
      {tab === 'Messages' && <MessagesScreen />}
      {tab === 'Events' && <EventsScreen />}
      {tab === 'Profile' && <ProfileScreen />}
      {tab === 'Connect' && <ConnectScreen />}
      <View style={styles.tabBar}>
        {tabs.map(item => {
          const active = tab === item.name;
          return (
            <Pressable key={item.name} style={styles.tabItem} onPress={() => setTab(item.name)}>
              {active && <View style={styles.activeIndicator} />}
              <Text style={[styles.tabIcon, active && styles.tabIconActive]}>{item.icon}</Text>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
  screen: { flex: 1, backgroundColor: colors.background },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24 },
  screenHeader: { height: 82, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 8 },
  brandText: { color: colors.deep, fontSize: 22, letterSpacing: 2, fontWeight: '900' },
  headerSubtitle: { color: colors.secondary, fontSize: 13, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  iconButtonText: { color: colors.text, fontSize: 18 },
  badgeDot: { position: 'absolute', top: 9, right: 9, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary, borderWidth: 1, borderColor: colors.white },
  avatar: { backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.white },
  welcomeCard: { minHeight: 166, marginTop: 4, borderRadius: 24, padding: 24, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  welcomeEyebrow: { color: colors.white, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginBottom: 8 },
  welcomeTitle: { color: colors.white, fontSize: 27, lineHeight: 32, fontWeight: '900' },
  welcomeCaption: { color: '#EAF8FF', fontSize: 12, marginTop: 8 },
  welcomeOrb: { width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  sectionHeader: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  sectionAction: { color: colors.deep, fontSize: 13, fontWeight: '700' },
  announcementCard: { minHeight: 112, backgroundColor: colors.white, borderRadius: 18, padding: 16, flexDirection: 'row', borderWidth: 1, borderColor: colors.border, marginBottom: 8 },
  announcementRail: { width: 4, height: '82%', borderRadius: 2, backgroundColor: colors.primary, marginRight: 12 },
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
  segmentActive: { backgroundColor: colors.white, shadowColor: '#102A43', shadowOpacity: 0.08, shadowRadius: 6, elevation: 2 },
  segmentText: { color: colors.secondary, fontSize: 12, fontWeight: '700' },
  segmentTextActive: { color: colors.deep },
  searchBox: { height: 48, marginHorizontal: 20, marginTop: 12, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  searchIcon: { color: colors.muted, fontSize: 20, marginRight: 8 },
  searchInput: { flex: 1, color: colors.text },
  listContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 10 },
  conversationRow: { height: 78, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' },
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
  profileCard: { height: 240, borderRadius: 24, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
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
  tabBar: { height: 76, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', paddingTop: 8, paddingBottom: 8 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  activeIndicator: { position: 'absolute', top: -9, width: 34, height: 3, borderRadius: 2, backgroundColor: colors.primary },
  tabIcon: { color: colors.muted, fontSize: 20, lineHeight: 24 },
  tabIconActive: { color: colors.deep },
  tabLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', marginTop: 3 },
  tabLabelActive: { color: colors.deep },
});
