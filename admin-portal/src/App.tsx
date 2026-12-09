import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import './App.css';

const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');
type Section = 'overview' | 'announcements' | 'events' | 'members' | 'moderation' | 'notifications' | 'releases';
type Announcement = { id: string; title: string; body: string; imageUrl?: string; targetAudience: string; state: string; pinned: boolean; priority: string; publishedAt?: string };
type EventItem = { id: string; title: string; description: string; venue?: string; startsAt: string; capacity?: number; categoryId?: string; state: string; _count: { registrations: number } };
type EventCategory = { id: string; name: string; _count: { events: number } };
type Member = { id: string; username: string; email: string; status: string; createdAt: string; profile?: { displayName: string; course?: string }; roles: { role: string }[] };
type AndroidRelease = { downloadUrl: string; fileName: string; sizeBytes: number; updatedAt: string } | null;

type AdminIconName = 'overview' | 'announcements' | 'events' | 'members' | 'moderation' | 'notifications' | 'releases' | 'pending' | 'reports' | 'signout';

const sections: { key: Section; label: string; icon: AdminIconName }[] = [
  { key: 'overview', label: 'Overview', icon: 'overview' },
  { key: 'announcements', label: 'Announcements', icon: 'announcements' },
  { key: 'events', label: 'Events', icon: 'events' },
  { key: 'members', label: 'Members', icon: 'members' },
  { key: 'moderation', label: 'Moderation', icon: 'moderation' },
  { key: 'notifications', label: 'Notifications', icon: 'notifications' },
  { key: 'releases', label: 'App releases', icon: 'releases' },
];

function AdminSvgIcon({ name }: { name: AdminIconName }) {
  const strokeProps = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      {name === 'overview' ? (
        <path {...strokeProps} d="m3.5 10 8.5-6.5 8.5 6.5V20a1 1 0 0 1-1 1h-5.5v-6h-4v6H4.5a1 1 0 0 1-1-1v-10Z" />
      ) : name === 'announcements' ? (
        <>
          <path {...strokeProps} d="M6 3.5h8l4 4V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" />
          <path {...strokeProps} d="M14 3.5v4h4M8 12h8M8 16h8" />
        </>
      ) : name === 'events' ? (
        <>
          <rect {...strokeProps} x="3.5" y="5" width="17" height="16" rx="2" />
          <path {...strokeProps} d="M7.5 3v4M16.5 3v4M3.5 9.5h17M8 13h2M14 13h2M8 16.5h2M14 16.5h2" />
        </>
      ) : name === 'members' ? (
        <>
          <circle {...strokeProps} cx="9" cy="8" r="3" />
          <circle {...strokeProps} cx="17.25" cy="9" r="2.25" />
          <path {...strokeProps} d="M3 20a6 6 0 0 1 12 0M15.5 14.5a5 5 0 0 1 5.5 5.5" />
        </>
      ) : name === 'moderation' || name === 'reports' ? (
        <>
          <path {...strokeProps} d="M5 21V4m0 1h13l-2.5 4L18 13H5" />
          {name === 'reports' ? <path {...strokeProps} d="M12 7v3m0 3h.01" /> : null}
        </>
      ) : name === 'notifications' ? (
        <>
          <path {...strokeProps} d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" />
        </>
      ) : name === 'pending' ? (
        <>
          <circle {...strokeProps} cx="12" cy="12" r="9" />
          <path {...strokeProps} d="M12 7v5l3 2" />
        </>
      ) : name === 'releases' ? (
        <>
          <path {...strokeProps} d="M12 3.5 20 8v8l-8 4.5L4 16V8l8-4.5Z" />
          <path {...strokeProps} d="m4.5 8.3 7.5 4.2 7.5-4.2M12 12.5v8" />
        </>
      ) : (
        <>
          <path {...strokeProps} d="M10 17l5-5-5-5M15 12H3" />
          <path {...strokeProps} d="M13 4h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" />
        </>
      )}
    </svg>
  );
}

function App() {
  const [token, setToken] = useState('');
  const [roles, setRoles] = useState<string[]>([]);
  const [section, setSection] = useState<Section>('overview');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dashboard, setDashboard] = useState<Record<string, number> | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [reports, setReports] = useState<{ users: any[]; posts: any[] }>({ users: [], posts: [] });
  const [androidRelease, setAndroidRelease] = useState<AndroidRelease>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [apkInputKey, setApkInputKey] = useState(0);
  const [announcementForm, setAnnouncementForm] = useState({ title: '', body: '', imageUrl: '', priority: 'NORMAL', targetAudience: 'ALL', scheduledAt: '' });
  const [editingAnnouncementId, setEditingAnnouncementId] = useState('');
  const [eventForm, setEventForm] = useState({ title: '', description: '', venue: '', startsAt: '', capacity: '', categoryId: '' });
  const [editingEventId, setEditingEventId] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [broadcastForm, setBroadcastForm] = useState({ title: '', body: '', audience: 'ALL' });

  const request = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const headers = new Headers(init.headers);
    if (!(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`${apiBase}${path}`, {
      ...init,
      headers,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401) setToken('');
      const message = payload?.message;
      throw new Error(Array.isArray(message) ? message.join(', ') : message || `Request failed (${response.status})`);
    }
    return payload as T;
  }, [token]);

  const loadSection = useCallback(async (next = section) => {
    if (!token) return;
    setError('');
    try {
      if (next === 'overview') setDashboard(await request('/admin/dashboard'));
      if (next === 'announcements') setAnnouncements(await request('/admin/announcements'));
      if (next === 'events') {
        const [eventRows, categoryRows] = await Promise.all([
          request<EventItem[]>('/admin/events'),
          request<EventCategory[]>('/admin/event-categories'),
        ]);
        setEvents(eventRows);
        setCategories(categoryRows);
      }
      if (next === 'members') setMembers(await request('/admin/users'));
      if (next === 'moderation') setReports(await request('/admin/reports'));
      if (next === 'releases') setAndroidRelease(await request<AndroidRelease>('/admin/releases/android'));
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to load this section.');
    }
  }, [request, section, token]);

  // Loading this view synchronizes the UI with the authenticated API.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void loadSection(); }, [loadSection]);

  async function submit(event: FormEvent, action: () => Promise<unknown>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await action(); }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Action failed.'); }
    finally { setBusy(false); }
  }

  async function login(event: FormEvent) {
    await submit(event, async () => {
      const response = await fetch(`${apiBase}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.message || `Sign in failed (${response.status})`);
      if (!body.roles?.some((role: string) => ['ADMIN', 'SUPER_ADMIN'].includes(role))) {
        throw new Error('This account does not have administration access.');
      }
      setRoles(body.roles);
      setToken(body.accessToken);
      setPassword('');
    });
  }

  async function createAnnouncement(event: FormEvent) {
    await submit(event, async () => {
      const { scheduledAt, ...content } = announcementForm;
      const savedContent = { ...content, imageUrl: content.imageUrl || null };
      const item = await request<Announcement & { id: string }>(
        editingAnnouncementId ? `/admin/announcements/${editingAnnouncementId}` : '/admin/announcements',
        { method: editingAnnouncementId ? 'PATCH' : 'POST', body: JSON.stringify(savedContent) },
      );
      if (scheduledAt && !editingAnnouncementId) {
        await request(`/admin/announcements/${item.id}/publish`, {
          method: 'POST',
          body: JSON.stringify({ scheduledAt: new Date(scheduledAt).toISOString() }),
        });
      }
      setAnnouncementForm({ title: '', body: '', imageUrl: '', priority: 'NORMAL', targetAudience: 'ALL', scheduledAt: '' });
      setEditingAnnouncementId('');
      await loadSection('announcements');
    });
  }

  async function uploadAnnouncementImage(file: File) {
    setBusy(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const result = await request<{ imageUrl: string }>('/admin/announcements/image', {
        method: 'POST',
        body: formData,
      });
      setAnnouncementForm(current => ({ ...current, imageUrl: result.imageUrl }));
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Unable to upload the announcement image.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadAndroidRelease(event: FormEvent) {
    await submit(event, async () => {
      if (!apkFile) throw new Error('Choose an APK file to upload.');
      const formData = new FormData();
      formData.append('file', apkFile);
      const release = await request<NonNullable<AndroidRelease>>('/admin/releases/android', {
        method: 'POST',
        body: formData,
      });
      setAndroidRelease(release);
      setApkFile(null);
      setApkInputKey(current => current + 1);
    });
  }

  function resolveImageUrl(url: string) {
    try {
      const apiRoot = new URL(apiBase, window.location.origin);
      return new URL(url, apiRoot).toString();
    } catch {
      return '';
    }
  }

  async function createEvent(event: FormEvent) {
    await submit(event, async () => {
      await request(editingEventId ? `/admin/events/${editingEventId}` : '/admin/events', {
        method: editingEventId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...eventForm,
          startsAt: new Date(eventForm.startsAt).toISOString(),
          capacity: eventForm.capacity ? Number(eventForm.capacity) : undefined,
          categoryId: eventForm.categoryId || undefined,
        }),
      });
      setEventForm({ title: '', description: '', venue: '', startsAt: '', capacity: '', categoryId: '' });
      setEditingEventId('');
      await loadSection('events');
    });
  }

  async function action(path: string, method = 'POST', body?: unknown) {
    setError('');
    try {
      await request(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      await loadSection();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Action failed.');
    }
  }

  if (!token) {
    return (
      <main className="login-shell">
        <form className="login-card" onSubmit={login}>
          <img className="brand-logo login-logo" src="/ekusa-logo.png" alt="EKUSA logo" />
          <p className="eyebrow">EKUSA ADMINISTRATION</p>
          <h1>Welcome back</h1>
          <p className="muted">Sign in with an authorised EKUSA administrator account.</p>
          {error && <div className="notice error">{error}</div>}
          <label>Email address<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          <button className="primary full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in securely'}</button>
          <p className="fine-print">Access is controlled by backend-assigned roles. Portal state cannot grant administrator access.</p>
        </form>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><img className="brand-logo" src="/ekusa-logo.png" alt="EKUSA logo" /><div><b>EKUSA</b><span>Admin portal</span></div></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav>
          {sections.map(item => (
            <button key={item.key} className={`nav-item ${section === item.key ? 'selected' : ''}`} onClick={() => setSection(item.key)}>
              <span className="nav-icon"><AdminSvgIcon name={item.icon} /></span>{item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="admin-chip"><span className="online-dot" /><span><b>Administrator</b><small>Protected workspace</small></span></div>
          <button className="nav-item signout" onClick={() => { setToken(''); setRoles([]); setDashboard(null); }}>
            <span className="nav-icon"><AdminSvgIcon name="signout" /></span><span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div><p className="eyebrow">EKUSA / ADMIN</p><h1>{sections.find(s => s.key === section)?.label}</h1></div>
          <div className="topbar-right"><span className="secure-label"><span className="online-dot" /> Connected to API</span><button className="avatar">EK</button></div>
        </header>
        <section className="content">
          {error && <div className="notice error">{error}</div>}
          {section === 'overview' && <Overview data={dashboard} />}
          {section === 'announcements' && (
            <>
              <div className="page-intro"><div><h2>Official announcements</h2><p>Create and publish updates for the student community.</p></div></div>
              <form className="panel compose" onSubmit={createAnnouncement}>
                <h3>{editingAnnouncementId ? 'Edit announcement' : 'Create announcement'}</h3>
                <div className="form-grid">
                  <label className="wide">Title<input value={announcementForm.title} maxLength={160} onChange={e => setAnnouncementForm({ ...announcementForm, title: e.target.value })} required /></label>
                  <label>Priority<select value={announcementForm.priority} onChange={e => setAnnouncementForm({ ...announcementForm, priority: e.target.value })}><option>NORMAL</option><option>IMPORTANT</option><option>URGENT</option></select></label>
                  <label>Audience<select value={announcementForm.targetAudience} onChange={e => setAnnouncementForm({ ...announcementForm, targetAudience: e.target.value })}><option value="ALL">All verified members</option><option value="STUDENT">Students</option><option value="MODERATOR">Moderators</option><option value="ADMIN">Administrators</option></select></label>
                  <label className="wide">Upload image (optional)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = '';
                    if (file) void uploadAnnouncementImage(file);
                  }} /><small>JPEG, PNG, or WebP, up to 5 MB.</small></label>
                  {announcementForm.imageUrl && <div className="wide announcement-image-preview">
                    <img src={resolveImageUrl(announcementForm.imageUrl)} alt="Announcement preview" />
                    <button type="button" className="subtle" disabled={busy} onClick={() => setAnnouncementForm(current => ({ ...current, imageUrl: '' }))}>Remove image</button>
                  </div>}
                  <label className="wide">Image URL (optional)<input type="url" value={announcementForm.imageUrl} onChange={e => setAnnouncementForm({ ...announcementForm, imageUrl: e.target.value })} /></label>
                  <label className="wide">Message<textarea rows={4} value={announcementForm.body} onChange={e => setAnnouncementForm({ ...announcementForm, body: e.target.value })} required /></label>
                  {!editingAnnouncementId && <label>Schedule publication (optional)<input type="datetime-local" value={announcementForm.scheduledAt} onChange={e => setAnnouncementForm({ ...announcementForm, scheduledAt: e.target.value })} /></label>}
                </div>
                <button className="primary" disabled={busy}>{editingAnnouncementId ? 'Save changes' : announcementForm.scheduledAt ? 'Schedule announcement' : 'Save draft'}</button>
                {editingAnnouncementId && <button type="button" className="subtle cancel-edit" onClick={() => {
                  setEditingAnnouncementId('');
                  setAnnouncementForm({ title: '', body: '', imageUrl: '', priority: 'NORMAL', targetAudience: 'ALL', scheduledAt: '' });
                }}>Cancel</button>}
              </form>
              <div className="panel"><div className="panel-heading"><h3>Recent announcements</h3><button className="subtle" onClick={() => void loadSection()}>Refresh</button></div>
                <div className="table-wrap"><table><thead><tr><th>Title</th><th>Priority</th><th>Status</th><th>Published</th><th>Actions</th></tr></thead><tbody>
                  {announcements.map(item => <tr key={item.id}><td><b>{item.title}</b><small>{item.pinned ? 'Pinned' : ' '}</small></td><td>{item.priority}</td><td><Status value={item.state} /></td><td>{item.publishedAt ? new Date(item.publishedAt).toLocaleDateString() : '—'}</td><td className="actions">
                    {item.state !== 'ARCHIVED' && <button className="tiny" onClick={() => {
                      setEditingAnnouncementId(item.id);
                      setAnnouncementForm({ title: item.title, body: item.body, imageUrl: item.imageUrl || '', priority: item.priority, targetAudience: item.targetAudience || 'ALL', scheduledAt: '' });
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}>Edit</button>}
                    {item.state !== 'PUBLISHED' && item.state !== 'ARCHIVED' && <button className="tiny primary" onClick={() => void action(`/admin/announcements/${item.id}/publish`)}>Publish</button>}
                    {!item.pinned && item.state !== 'ARCHIVED' && <button className="tiny" onClick={() => void action(`/admin/announcements/${item.id}`, 'PATCH', { pinned: true })}>Pin</button>}
                    {item.pinned && item.state !== 'ARCHIVED' && <button className="tiny" onClick={() => void action(`/admin/announcements/${item.id}`, 'PATCH', { pinned: false })}>Unpin</button>}
                    {item.state !== 'ARCHIVED' && <button className="tiny" onClick={() => void action(`/admin/announcements/${item.id}/archive`)}>Archive</button>}
                    {item.state === 'DRAFT' && <button className="tiny danger-button" onClick={() => void action(`/admin/announcements/${item.id}`, 'DELETE')}>Delete</button>}
                  </td></tr>)}
                  {!announcements.length && <EmptyRow colSpan={5} text="No announcements found." />}
                </tbody></table></div>
              </div>
            </>
          )}
          {section === 'events' && (
            <>
              <div className="page-intro"><div><h2>Events</h2><p>Publish campus events and manage registration.</p></div></div>
              <form className="panel compose" onSubmit={createEvent}>
                <h3>{editingEventId ? 'Edit event' : 'Create event'}</h3>
                <div className="form-grid">
                  <label>Event title<input value={eventForm.title} onChange={e => setEventForm({ ...eventForm, title: e.target.value })} required /></label>
                  <label>Venue<input value={eventForm.venue} onChange={e => setEventForm({ ...eventForm, venue: e.target.value })} /></label>
                  <label>Starts at<input type="datetime-local" value={eventForm.startsAt} onChange={e => setEventForm({ ...eventForm, startsAt: e.target.value })} required /></label>
                  <label>Capacity<input type="number" min="1" value={eventForm.capacity} onChange={e => setEventForm({ ...eventForm, capacity: e.target.value })} /></label>
                  <label>Category<select value={eventForm.categoryId} onChange={e => setEventForm({ ...eventForm, categoryId: e.target.value })}><option value="">No category</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                  <label className="wide">Description<textarea rows={3} value={eventForm.description} onChange={e => setEventForm({ ...eventForm, description: e.target.value })} required /></label>
                </div>
                <button className="primary" disabled={busy}>{editingEventId ? 'Save event changes' : 'Save event draft'}</button>
                {editingEventId && <button type="button" className="subtle cancel-edit" onClick={() => {
                  setEditingEventId('');
                  setEventForm({ title: '', description: '', venue: '', startsAt: '', capacity: '', categoryId: '' });
                }}>Cancel</button>}
              </form>
              <form className="panel compose" onSubmit={(event) => submit(event, async () => {
                await request('/admin/event-categories', { method: 'POST', body: JSON.stringify({ name: categoryName }) });
                setCategoryName('');
                await loadSection('events');
              })}>
                <div className="panel-heading"><div><h3>Event categories</h3><p>Manage the categories used to organize events.</p></div></div>
                <div className="category-list">
                  {categories.map(category => <div className="category-chip" key={category.id}>
                    <span>{category.name} <small>{category._count.events} events</small></span>
                    <button type="button" className="category-remove" onClick={() => void action(`/admin/event-categories/${category.id}`, 'DELETE')} aria-label={`Delete ${category.name}`}>×</button>
                  </div>)}
                  {!categories.length && <span className="muted">No categories yet.</span>}
                </div>
                <div className="category-add"><input value={categoryName} onChange={e => setCategoryName(e.target.value)} placeholder="New category name" required /><button className="primary" disabled={busy}>Add category</button></div>
              </form>
              <div className="panel"><div className="panel-heading"><h3>Event schedule</h3><button className="subtle" onClick={() => void loadSection()}>Refresh</button></div>
                <div className="table-wrap"><table><thead><tr><th>Event</th><th>Date</th><th>Venue</th><th>Registered</th><th>Status</th><th>Actions</th></tr></thead><tbody>
                  {events.map(item => <tr key={item.id}><td><b>{item.title}</b></td><td>{new Date(item.startsAt).toLocaleString()}</td><td>{item.venue || '—'}</td><td>{item._count?.registrations ?? 0}</td><td><Status value={item.state} /></td><td className="actions">
                    {item.state !== 'CANCELLED' && item.state !== 'ARCHIVED' && <button className="tiny" onClick={() => void request<EventItem>(`/admin/events/${item.id}`).then(full => {
                      setEditingEventId(item.id);
                      setEventForm({
                        title: full.title,
                        description: full.description,
                        venue: full.venue || '',
                        startsAt: new Date(full.startsAt).toISOString().slice(0, 16),
                        capacity: full.capacity ? String(full.capacity) : '',
                        categoryId: full.categoryId || '',
                      });
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }).catch(issue => setError(issue instanceof Error ? issue.message : 'Unable to load event.'))}>Edit</button>}
                    {item.state === 'DRAFT' && <button className="tiny primary" onClick={() => void action(`/admin/events/${item.id}/state`, 'PATCH', { state: 'PUBLISHED' })}>Publish</button>}
                    {item.state === 'PUBLISHED' && <button className="tiny danger-button" onClick={() => void action(`/admin/events/${item.id}/state`, 'PATCH', { state: 'CANCELLED' })}>Cancel</button>}
                    <button className="tiny" onClick={() => void request<any[]>(`/admin/events/${item.id}/registrations`).then(rows => alert(`${rows.length} event registrations`)).catch(e => setError(e.message))}>Registrations</button>
                  </td></tr>)}
                  {!events.length && <EmptyRow colSpan={6} text="No events found." />}
                </tbody></table></div>
              </div>
            </>
          )}
          {section === 'members' && <div className="panel"><div className="panel-heading"><div><h3>Members</h3><p>Verify membership and manage account status.</p></div><button className="subtle" onClick={() => void loadSection()}>Refresh</button></div>
            <div className="table-wrap"><table><thead><tr><th>Student</th><th>Username</th><th>Course</th><th>Roles</th><th>Status</th><th>Actions</th></tr></thead><tbody>
              {members.map(item => <tr key={item.id}><td><b>{item.profile?.displayName || item.email}</b><small>{item.email}</small></td><td>@{item.username}</td><td>{item.profile?.course || '—'}</td><td>{item.roles.map(r => r.role).join(', ')}</td><td><Status value={item.status} /></td><td className="actions">
                {item.status === 'PENDING' && <button className="tiny primary" onClick={() => void action(`/admin/users/${item.id}/membership`, 'PATCH', { status: 'VERIFIED' })}>Verify</button>}
                {item.status !== 'SUSPENDED' && <button className="tiny danger-button" onClick={() => void action(`/admin/users/${item.id}/membership`, 'PATCH', { status: 'SUSPENDED' })}>Suspend</button>}
                {item.status === 'SUSPENDED' && <button className="tiny" onClick={() => void action(`/admin/users/${item.id}/membership`, 'PATCH', { status: 'VERIFIED' })}>Reinstate</button>}
                {roles.includes('SUPER_ADMIN') && !item.roles.some(role => role.role === 'ADMIN') && <button className="tiny" onClick={() => void action(`/admin/users/${item.id}/roles`, 'POST', { role: 'ADMIN' })}>Make admin</button>}
                {roles.includes('SUPER_ADMIN') && item.roles.some(role => role.role === 'ADMIN') && <button className="tiny danger-button" onClick={() => void action(`/admin/users/${item.id}/roles/ADMIN`, 'DELETE')}>Remove admin</button>}
              </td></tr>)}
              {!members.length && <EmptyRow colSpan={6} text="No members found." />}
            </tbody></table></div>
          </div>}
          {section === 'moderation' && <div className="panel"><div className="panel-heading"><div><h3>Open reports</h3><p>Review student and forum reports.</p></div><button className="subtle" onClick={() => void loadSection()}>Refresh</button></div>
            <div className="report-list">
              {reports.users.map(report => <article className="report" key={report.id}><div><Status value="USER REPORT" /><h4>@{report.reportedUser.username}</h4><p>{report.reason}</p><small>Reported by @{report.reporter.username} · {new Date(report.createdAt).toLocaleString()}</small></div><button className="tiny primary" onClick={() => void action(`/admin/reports/user/${report.id}/resolve`)}>Resolve</button></article>)}
              {reports.posts.map(report => <article className="report" key={report.id}><div><Status value="FORUM REPORT" /><h4>{report.post.title}</h4><p>{report.reason}</p><small>{report.post.body}</small></div><div className="actions"><button className="tiny danger-button" onClick={() => void action(`/admin/forum/posts/${report.post.id}/remove`)}>Remove post</button><button className="tiny primary" onClick={() => void action(`/admin/reports/post/${report.id}/resolve`)}>Resolve</button></div></article>)}
              {!reports.users.length && !reports.posts.length && <p className="empty">No open reports. You’re all caught up.</p>}
            </div>
          </div>}
          {section === 'notifications' && <form className="panel compose" onSubmit={(event) => submit(event, async () => {
            const result = await request<{ queued: number }>('/admin/notifications/broadcast', { method: 'POST', body: JSON.stringify(broadcastForm) });
            alert(`Created ${result.queued} in-app notifications.`);
            setBroadcastForm({ title: '', body: '', audience: 'ALL' });
          })}>
            <h3>Administrative broadcast</h3><p className="muted">Creates persistent in-app notifications for verified members. Device push delivery is not enabled yet.</p>
            <div className="form-grid">
              <label>Title<input maxLength={120} value={broadcastForm.title} onChange={e => setBroadcastForm({ ...broadcastForm, title: e.target.value })} required /></label>
              <label>Audience<select value={broadcastForm.audience} onChange={e => setBroadcastForm({ ...broadcastForm, audience: e.target.value })}><option value="ALL">All verified members</option><option value="ADMIN">Administrators</option><option value="MODERATOR">Moderators</option></select></label>
              <label className="wide">Message<textarea rows={4} maxLength={1000} value={broadcastForm.body} onChange={e => setBroadcastForm({ ...broadcastForm, body: e.target.value })} required /></label>
            </div>
            <button className="primary" disabled={busy}>Create broadcast</button>
          </form>}
          {section === 'releases' && (
            <>
              <div className="page-intro"><div><h2>Android app release</h2><p>Upload an APK to replace the public latest-build download.</p></div></div>
              <form className="panel compose" onSubmit={uploadAndroidRelease}>
                <h3>Publish latest APK</h3>
                <p className="muted">The stable download link is updated when the upload finishes. Only APK files up to 200 MB are accepted.</p>
                <div className="form-grid">
                  <label className="wide">APK file
                    <input key={apkInputKey} type="file" accept=".apk,application/vnd.android.package-archive" disabled={busy} onChange={event => setApkFile(event.currentTarget.files?.[0] || null)} required />
                    <small>Upload a signed APK. The API stores it in the dedicated Cloudflare R2 releases bucket and replaces the latest build; credentials stay server-side.</small>
                  </label>
                </div>
                <button className="primary" disabled={busy || !apkFile}>{busy ? 'Uploading…' : 'Upload latest APK'}</button>
              </form>
              <div className="panel">
                <div className="panel-heading"><div><h3>Current public build</h3><p>Visitors download this file from the static website.</p></div><button className="subtle" onClick={() => void loadSection('releases')}>Refresh</button></div>
                {androidRelease ? (
                  <div className="release-current">
                    <div><b>{androidRelease.fileName}</b><small>{(androidRelease.sizeBytes / 1024 / 1024).toFixed(1)} MB · Updated {new Date(androidRelease.updatedAt).toLocaleString()}</small></div>
                    <a className="subtle" href={androidRelease.downloadUrl} target="_blank" rel="noreferrer">Test download</a>
                  </div>
                ) : <p className="muted">No APK has been uploaded yet.</p>}
              </div>
              <div className="notice">APK uploads use the separate public-read Cloudflare R2 releases bucket. Configure the S3_*_RELEASES settings in the API and the website’s VITE_ANDROID_APK_URL before publishing.</div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function Overview({ data }: { data: Record<string, number> | null }) {
  const cards: { label: string; value: number | undefined; icon: AdminIconName }[] = [
    { label: 'Members', value: data?.members, icon: 'members' },
    { label: 'Pending verification', value: data?.pendingMemberships, icon: 'pending' },
    { label: 'Published announcements', value: data?.publishedAnnouncements, icon: 'announcements' },
    { label: 'Upcoming events', value: data?.upcomingEvents, icon: 'events' },
    { label: 'Open reports', value: data?.openReports, icon: 'reports' },
  ];
  return <><div className="page-intro"><div><h2>Good to see you</h2><p>Here’s the current EKUSA community snapshot.</p></div><span className="live-pill"><span className="online-dot" /> LIVE</span></div>
    <div className="stats-grid">{cards.map(({ label, value, icon }) => <article className="stat-card" key={label}><div className="stat-top"><span>{label}</span><b><AdminSvgIcon name={icon} /></b></div><strong>{value ?? '—'}</strong><small>Live from EKUSA API</small></article>)}</div>
    <div className="welcome-panel"><div><span className="eyebrow">EKUSA ADMINISTRATION</span><h2>Growing Into Greatness as a Team.</h2><p>Use the sidebar to publish updates, manage events, verify members and review reports.</p></div><img className="welcome-logo" src="/ekusa-logo.png" alt="EKUSA — Growing Into Greatness as a Team" /></div>
  </>;
}

function Status({ value }: { value: string }) {
  const className = value.toLowerCase().replaceAll('_', '-');
  return <span className={`status ${className}`}>{value.replaceAll('_', ' ')}</span>;
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return <tr><td className="empty-cell" colSpan={colSpan}>{text}</td></tr>;
}

export default App;
