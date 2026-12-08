const apkUrl = import.meta.env.VITE_ANDROID_APK_URL?.trim() || '/downloads/ekusa-latest.apk';

const features = [
  {
    number: '01',
    title: 'Stay in the know',
    description: 'Get official EKUSA announcements and keep important campus updates close at hand.',
    icon: '✳',
    tone: 'mint',
  },
  {
    number: '02',
    title: 'Show up together',
    description: 'Explore upcoming events, see the details, and find your next reason to come together.',
    icon: '↗',
    tone: 'peach',
  },
  {
    number: '03',
    title: 'Keep the conversation going',
    description: 'Message members, join community discussions, and stay connected beyond campus.',
    icon: '•••',
    tone: 'lavender',
  },
  {
    number: '04',
    title: 'Find your people',
    description: 'Discover members, follow their updates, and share moments with the EKUSA community.',
    icon: '◎',
    tone: 'yellow',
  },
];

function BrandMark({ small = false }) {
  return (
    <span className={`brand-mark${small ? ' brand-mark-small' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 48 48" fill="none">
        <path d="M24 3.5 44.5 15v18L24 44.5 3.5 33V15L24 3.5Z" fill="currentColor" />
        <path d="M30.8 15.5h-9.2c-4.9 0-8.1 3.5-8.1 8.5s3.2 8.5 8.1 8.5h9.2v-5.3h-8.6c-1.6 0-2.6-.7-3-1.9h11.3v-4.9H19.2c.4-1.2 1.4-1.9 3-1.9h8.6v-3Z" fill="#F8F7F1" />
      </svg>
    </span>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4.2 10h11.6m-4.8-4.8 4.8 4.8-4.8 4.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DownloadLink({ className = '' }) {
  return apkUrl ? (
    <a className={`button button-primary ${className}`} href={apkUrl}>
      Get the Android app <ArrowIcon />
    </a>
  ) : (
    <a className={`button button-primary ${className}`} href="#download">
      Explore the app <ArrowIcon />
    </a>
  );
}

function App() {
  return (
    <>
      <header className="site-header">
        <a className="brand" href="#top" aria-label="EKUSA home">
          <BrandMark />
          <span>EKUSA</span>
        </a>
        <nav className="site-nav" aria-label="Main navigation">
          <a href="#about">About</a>
          <a href="#features">What you can do</a>
          <a href="#download">Get the app</a>
        </nav>
        <DownloadLink className="header-download" />
      </header>

      <main id="top">
        <section className="hero section-wrap">
          <div className="hero-copy">
            <p className="eyebrow"><span className="eyebrow-dot" /> THE EKUSA COMMUNITY</p>
            <h1>Campus life,<br />closer <span>together.</span></h1>
            <p className="hero-description">
              One home for the people, moments, and happenings that make EKUSA feel like your community.
            </p>
            <div className="hero-actions">
              <DownloadLink />
              <a className="text-link" href="#features">Take a look around <span>↓</span></a>
            </div>
            <div className="hero-note">
              <span className="note-avatar">E</span>
              <span>Made for EKUSA members<br /><b>Growing into greatness as a team.</b></span>
            </div>
          </div>
          <div className="hero-art" aria-label="Illustration of the EKUSA community app">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="sun-shape" />
            <div className="sparkle sparkle-one">✳</div>
            <div className="sparkle sparkle-two">✦</div>
            <div className="phone">
              <div className="phone-camera" />
              <div className="phone-topline"><BrandMark small /><span>ekusa</span><i>•••</i></div>
              <div className="phone-welcome"><small>YOUR COMMUNITY</small><b>Growing into<br />greatness.</b></div>
              <div className="phone-event"><span className="event-date">FRI<br /><b>24</b></span><span><small>UP NEXT</small><b>Welcome week<br />meet-up</b></span><span className="event-arrow">↗</span></div>
              <div className="phone-section"><b>Community moments</b><span>See all</span></div>
              <div className="phone-photos"><span className="photo photo-one">✿</span><span className="photo photo-two">✷</span><span className="photo photo-three">✦</span></div>
              <div className="phone-nav"><span>⌂</span><span>◷</span><span className="nav-active">◎</span><span>◌</span></div>
            </div>
            <div className="floating-card floating-message"><span className="message-icon">↗</span><span><small>A LITTLE CLOSER</small><b>Good conversations<br />start here.</b></span></div>
            <div className="floating-card floating-community"><span className="community-avatars"><i>E</i><i>K</i><i>+</i></span><span><b>One community</b><small>Many ways to connect</small></span></div>
          </div>
          <a className="scroll-cue" href="#about"><span /> SCROLL TO EXPLORE</a>
        </section>

        <section className="intro-section" id="about">
          <div className="section-wrap intro-grid">
            <p className="eyebrow"><span className="eyebrow-dot" /> A PLACE TO BELONG</p>
            <div>
              <h2>More than an app.<br /><span>Your campus, in sync.</span></h2>
              <p>EKUSA brings the everyday parts of student life into one friendly space—so it’s easier to stay informed, join in, and feel part of what’s happening.</p>
            </div>
            <div className="intro-stamp"><BrandMark /><span>EKUSA<br />COMMUNITY</span></div>
          </div>
        </section>

        <section className="features-section section-wrap" id="features">
          <div className="section-heading">
            <div><p className="eyebrow"><span className="eyebrow-dot" /> ALL THE GOOD STUFF</p><h2>Make room for<br /><span>what matters.</span></h2></div>
            <p>From the latest update to a new familiar face, the little things add up to a stronger community.</p>
          </div>
          <div className="feature-grid">
            {features.map(feature => (
              <article className="feature-card" key={feature.number}>
                <div className={`feature-icon ${feature.tone}`}><span>{feature.icon}</span><small>{feature.number}</small></div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
                <span className="feature-line" />
              </article>
            ))}
          </div>
        </section>

        <section className="connect-section">
          <div className="section-wrap connect-grid">
            <div className="connect-art" aria-hidden="true">
              <div className="connect-circle circle-back" />
              <div className="connect-circle circle-front" />
              <div className="connect-bubble bubble-top">hey, EKUSA <span>✦</span></div>
              <div className="connect-bubble bubble-bottom"><span>✳</span> good to see you</div>
              <div className="connect-letters"><span>E</span><span>K</span><span>U</span><span>S</span><span>A</span></div>
            </div>
            <div className="connect-copy">
              <p className="eyebrow"><span className="eyebrow-dot" /> THE LITTLE THINGS</p>
              <h2>There’s always<br />a way to <span>connect.</span></h2>
              <p>Share a quick status that disappears after 24 hours, post a few photos from your day, or discover members you haven’t met yet.</p>
              <a className="text-link" href="#download">Find your people <ArrowIcon /></a>
            </div>
          </div>
        </section>

        <section className="download-section section-wrap" id="download">
          <div className="download-panel">
            <div className="download-copy">
              <p className="eyebrow"><span className="eyebrow-dot" /> YOUR COMMUNITY, ON THE GO</p>
              <h2>Take EKUSA<br /><span>with you.</span></h2>
              <p>Get the Android app and stay close to the people and updates that make campus feel like home.</p>
              {apkUrl ? (
                <a className="button button-light" href={apkUrl} download>
                  Download for Android <ArrowIcon />
                </a>
              ) : (
                <p className="download-unavailable">The latest Android download will appear here when it is published.</p>
              )}
              <small className="version-note">EKUSA for Android · Version 2.0.0</small>
            </div>
            <div className="download-art" aria-hidden="true">
              <div className="download-orbit" />
              <div className="download-disc"><BrandMark /><span>EKUSA</span><small>GROWING TOGETHER</small></div>
              <span className="download-spark">✳</span>
              <span className="download-star">✦</span>
            </div>
          </div>
          <p className="download-footnote">The EKUSA website is informational. App features require the EKUSA Android app and an authorised member account.</p>
        </section>
      </main>

      <footer className="site-footer">
        <a className="brand footer-brand" href="#top"><BrandMark small /><span>EKUSA</span></a>
        <span>Growing into greatness as a team.</span>
        <a href="#top">Back to top ↑</a>
        <small>© {new Date().getFullYear()} EKUSA</small>
      </footer>
    </>
  );
}

export default App;
